from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import errno
import hashlib
import json
import os
from pathlib import Path
import sqlite3
from unittest.mock import patch

from PIL import Image
import pytest

from recut_dataset.sku_view import assign_slots, expose_asset, synchronize


def test_sequential_ids_and_image_slots_are_stable_on_resume(tmp_path):
    registry = tmp_path / "assignments.sqlite"
    first = assign_slots(registry, {"source:b": ["sha2", "sha1"], "source:a": ["sha3"]})
    assert first == {
        "source:a": ("serum_000001", {"sha3": 1}),
        "source:b": ("serum_000002", {"sha2": 1, "sha1": 2}),
    }

    updated = assign_slots(registry, {"source:b": ["sha1", "sha4"], "source:0": ["sha5"]})
    assert updated == {
        "source:0": ("serum_000003", {"sha5": 1}),
        "source:b": ("serum_000002", {"sha1": 2, "sha4": 3}),
    }
    restored = assign_slots(registry, {"source:a": ["sha3"], "source:b": ["sha4", "sha2"]})
    assert restored["source:a"] == first["source:a"]
    assert restored["source:b"] == ("serum_000002", {"sha4": 3, "sha2": 1})


def test_concurrent_allocation_reserves_unique_ids(tmp_path):
    registry = tmp_path / "assignments.sqlite"
    def allocate(i):
        inventory = {"same": ["initial"], f"other-{i}": [f"photo-{i}"]}
        ids = assign_slots(registry, inventory)
        return ids["same"][0], ids[f"other-{i}"][0]

    with ThreadPoolExecutor(max_workers=5) as workers:
        results = list(workers.map(allocate, range(10)))
    assert len({item[0] for item in results}) == 1
    assert len({item[1] for item in results}) == 10
    assert set(int(number.rsplit("_", 1)[-1]) for pair in results for number in pair) == set(range(1, 12))


def test_unavailable_hardlink_never_copies_img(tmp_path):
    source, destination = tmp_path / "original.jpg", tmp_path / "img_001.jpg"
    source.write_bytes(b"original bytes")
    with patch.object(Path, "hardlink_to", side_effect=OSError(errno.EXDEV, "Cross-volume link")):
        assert expose_asset(destination, source) == "manifest"
    assert not destination.exists()
    assert source.read_bytes() == b"original bytes"

    destination.write_bytes(b"existing user file")
    with pytest.raises(ValueError, match="Existing view entry"):
        expose_asset(destination, source)
    assert destination.read_bytes() == b"existing user file"


def test_end_to_end_view_resolves_canonical_assets_and_keeps_unchanged_metadata(tmp_path):
    campaign, storage = tmp_path / "out" / "acquisition" / "campaign", tmp_path / "store"
    campaign.mkdir(parents=True)
    (storage / "registry").mkdir(parents=True)
    bronze = storage / "bronze"
    bronze.mkdir()
    hero, pack = bronze / "content-hero", bronze / "content-pack"
    Image.new("RGB", (16, 18), "teal").save(hero, format="PNG")
    Image.new("RGB", (20, 18), "orange").save(pack, format="JPEG")
    assets = []
    db = storage / "registry/dataset_registry.sqlite"
    with closing(sqlite3.connect(db)) as connection, connection:
        connection.executescript("""
            CREATE TABLE products (sku_id TEXT, category TEXT, brand TEXT, product_name TEXT, product_family_id TEXT);
            CREATE TABLE assets (asset_id TEXT, content_sha256 TEXT, media_type TEXT, file_size_bytes INTEGER,
                width INTEGER, height INTEGER);
            CREATE TABLE content_objects (content_sha256 TEXT, canonical_storage_path TEXT);
            INSERT INTO products VALUES ('canonical:one', 'serum', 'Sample', 'Face Serum', 'family:one');
        """)
        for code, path, kind, role, w, h in (
            ("pack", pack, "image/jpeg", "packshot", 20, 18),
            ("hero", hero, "image/png", "creative_candidate", 16, 18),
        ):
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            connection.execute("INSERT INTO assets VALUES(?,?,?,?,?,?)",
                               (f"canonical:{code}", digest, kind, path.stat().st_size, w, h))
            connection.execute("INSERT INTO content_objects VALUES(?,?)", (digest, f"bronze/{path.name}"))
            assets.append({
                "asset_id": code, "sha256": digest, "media_type": kind, "role": role,
                "original_image_url": f"https://example.test/{code}", "source_product_page": "https://example.test/product",
                "width": w, "height": h,
            })
    row = {
        "canonical_sku_id": "canonical:one", "sku_id": "internal-one", "product_family_id": "group-one",
        "brand": "Sample", "canonical_product_name": "Face Serum", "category": "serum", "serum_subtype": "hydrating",
        "product_page_urls": ["https://example.test/product"], "acquisition_status": "verified_persisted",
        "source_rights_status": "unverified", "image_asset_ids": ["pack", "hero"],
        "product_image_asset_ids": ["pack"], "potential_creative_image_asset_ids": ["hero"],
    }
    def save_inputs():
        (campaign / "image_manifest.jsonl").write_text("".join(json.dumps(asset) + "\n" for asset in assets), encoding="utf-8")
        (campaign / "sku_registry.jsonl").write_text(json.dumps(row) + "\n", encoding="utf-8")

    save_inputs()
    summary = synchronize(campaign, storage, verify_images=True)
    assert summary["potential_pairable_rate"] == 1.0
    assert summary["image_payload_bytes_added_by_view"] == 0
    folder = campaign / "sku_view/serum_000001"
    assert os.path.samefile(folder / "img_001.jpg", pack)
    assert os.path.samefile(folder / "img_002.png", hero)
    initial = (folder / "product.json").stat().st_mtime_ns

    row["image_asset_ids"].reverse()
    save_inputs()
    synchronize(campaign, storage)
    assert (folder / "product.json").stat().st_mtime_ns == initial
    projection = json.loads((folder / "product.json").read_text(encoding="utf-8"))
    assert projection["images"][0]["canonical_asset_id"] == "canonical:pack"
    assert projection["pair_status"] == "not_processed"

