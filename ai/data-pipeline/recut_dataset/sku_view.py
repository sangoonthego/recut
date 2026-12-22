"""Persistent display IDs and read-only image views for the serum acquisition corpus."""

from __future__ import annotations

import argparse
import errno
import hashlib
import html
import json
import os
import re
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from .core.cache import atomic_write_bytes
from .core.registry import ExecutionLock

EXTENSIONS = {"image/jpeg": ("jpg", "JPEG"), "image/png": ("png", "PNG"), "image/webp": ("webp", "WEBP")}
SHA256 = re.compile(r"[a-f0-9]{64}")
CREATIVE_ROLES = {
    "potential_artistic", "potential_campaign", "creative_candidate", "lifestyle_candidate",
    "human_cameo_candidate", "texture_candidate",
}
FALLBACK_ERRORS = {errno.EXDEV, errno.EPERM, errno.EACCES, errno.ENOSYS, errno.ENOTSUP}


@dataclass(frozen=True)
class ViewAsset:
    asset_id: str
    sha256: str
    media_type: str
    path: Path
    provenance: dict

    @property
    def extension(self) -> str:
        return EXTENSIONS[self.media_type][0]


def read_jsonl(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def write_if_changed(path: Path, payload: bytes) -> None:
    if path.is_symlink() or path.resolve() != path:
        raise ValueError(f"Refusing to write through a link: {path}")
    if not path.is_file() or path.read_bytes() != payload:
        atomic_write_bytes(path, payload)


def write_json(path: Path, data: dict) -> None:
    write_if_changed(path, (json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode())


def assign_slots(database: Path, inventory: dict[str, list[str]]) -> dict[str, tuple[str, dict[str, int]]]:
    """Allocate only missing IDs and image slots. Retain inactive assignments indefinitely."""
    if not inventory:
        raise ValueError("Refusing to allocate from an empty inventory")
    ddl = """
        CREATE TABLE IF NOT EXISTS sku_display (
            number INTEGER PRIMARY KEY AUTOINCREMENT,
            canonical_sku_id TEXT NOT NULL UNIQUE,
            CHECK(number BETWEEN 1 AND 999999)
        );
        CREATE TABLE IF NOT EXISTS image_slot (
            sku_number INTEGER NOT NULL REFERENCES sku_display(number),
            content_sha256 TEXT NOT NULL,
            position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 999),
            PRIMARY KEY (sku_number, content_sha256),
            UNIQUE (sku_number, position)
        );
    """
    assigned = {}
    with closing(sqlite3.connect(database, timeout=30)) as connection:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.executescript(ddl)
        with connection:
            connection.execute("BEGIN IMMEDIATE")
            existing = dict(connection.execute("SELECT canonical_sku_id, number FROM sku_display"))
            for sku in sorted(inventory):
                number = existing.get(sku)
                if number is None:
                    number = connection.execute("INSERT INTO sku_display(canonical_sku_id) VALUES (?)", (sku,)).lastrowid
                slots = dict(connection.execute(
                    "SELECT content_sha256, position FROM image_slot WHERE sku_number = ?", (number,),
                ))
                position = max(slots.values(), default=0)
                for sha256 in inventory[sku]:
                    if sha256 in slots:
                        continue
                    position += 1
                    connection.execute("INSERT INTO image_slot VALUES (?, ?, ?)", (number, sha256, position))
                    slots[sha256] = position
                assigned[sku] = f"serum_{number:06}", {key: slots[key] for key in inventory[sku]}
    return assigned


def resolve_catalog(storage: Path, assets: list[dict], *, verify_images: bool) -> dict[str, ViewAsset]:
    database = (storage / "registry/dataset_registry.sqlite").resolve()
    by_hash = defaultdict(list)
    with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as connection:
        connection.row_factory = sqlite3.Row
        for row in connection.execute(
            "SELECT a.asset_id, a.content_sha256, a.media_type, a.file_size_bytes, a.width, a.height, "
            "c.canonical_storage_path FROM assets a JOIN content_objects c USING(content_sha256) ORDER BY a.asset_id"
        ):
            by_hash[row["content_sha256"]].append(row)
    result = {}
    for image in assets:
        alias, digest = image["asset_id"], image["sha256"]
        if alias in result or not SHA256.fullmatch(digest) or not by_hash[digest]:
            raise ValueError(f"Duplicate manifest alias or unresolved canonical asset: {alias}")
        candidates = by_hash[digest]
        preferred = [alias, *image.get("canonical_asset_ids", ())]
        order = {name: index for index, name in enumerate(preferred)}
        entry = min(candidates, key=lambda row: (order.get(row["asset_id"], len(order)), row["asset_id"]))
        bronze = storage / "bronze"
        path = (storage / entry["canonical_storage_path"]).resolve()
        if (not path.is_relative_to(bronze) or not path.is_file() or entry["media_type"] not in EXTENSIONS
                or path.stat().st_size != entry["file_size_bytes"]
                or not image.get("original_image_url") or not image.get("source_product_page")):
            raise ValueError(f"Invalid canonical location, format or provenance: {alias}")
        if verify_images:
            with path.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                    raise ValueError(f"Canonical SHA-256 mismatch: {alias}")
            with Image.open(path) as decoded:
                decoded.load()
                if decoded.format != EXTENSIONS[entry["media_type"]][1] or decoded.size != (entry["width"], entry["height"]):
                    raise ValueError(f"Canonical format or dimension mismatch: {alias}")
        result[alias] = ViewAsset(entry["asset_id"], digest, entry["media_type"], path, image)
    return result


def expose_asset(destination: Path, source: Path) -> str:
    """Create a same-volume hardlink or return a manifest-only presentation mode."""
    if destination.is_symlink():
        raise ValueError(f"Refusing a symlink in the SKU view: {destination}")
    if destination.exists():
        if not destination.is_file() or not os.path.samefile(destination, source):
            raise ValueError(f"Existing view entry does not resolve to the canonical asset: {destination}")
        return "hardlink"
    try:
        destination.hardlink_to(source)
    except FileExistsError:
        if destination.is_symlink() or not os.path.samefile(destination, source):
            raise ValueError(f"Conflicting view entry: {destination}") from None
    except OSError as exc:
        if exc.errno in FALLBACK_ERRORS or getattr(exc, "winerror", None) in {1, 5, 17, 50, 1314}:
            return "manifest"
        raise
    return "hardlink"


def lookup_products(storage: Path) -> dict[str, sqlite3.Row]:
    database = storage / "registry/dataset_registry.sqlite"
    with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as connection:
        connection.row_factory = sqlite3.Row
        return {row["sku_id"]: row for row in connection.execute(
            "SELECT sku_id, category, brand, product_name, product_family_id FROM products"
        )}


def view_roles(campaign: Path, assets: dict[str, ViewAsset]) -> dict[str, tuple[str, str]]:
    role_index = {}
    for name in ("codex_acquisition_v1", "gemini_acquisition_v1"):
        manifest = campaign.parents[1] / name / "manifests/assets.jsonl"
        if not manifest.is_file():
            continue
        for row in read_jsonl(manifest):
            source_id = f"{name}:{row.get('asset_id')}"
            if row.get("semantic_role") in {"human_cameo", "texture"}:
                role = f"{row['semantic_role']}_candidate"
                role_index[source_id] = (role, f"{name} historical semantic_role")
            elif row.get("reference_view") == "texture":
                role_index[source_id] = ("texture_candidate", f"{name} historical reference_view")
    roles = {}
    for alias, asset in assets.items():
        image = asset.provenance
        if alias in role_index:
            roles[alias] = role_index[alias]
        else:
            role = image.get("role") or "unknown"
            evidence = image.get("role_evidence") or (
                "Historical acquisition role" if str(image.get("source", "")).startswith("historical:") else "Source catalogue metadata"
            )
            roles[alias] = (role, evidence)
    return roles


def materialize_product(folder: Path, sku: dict, canonical: sqlite3.Row, assets: dict[str, ViewAsset],
                        assignment: tuple[str, dict[str, int]], roles: dict[str, tuple[str, str]]) -> dict:
    display, slots = assignment
    if folder.resolve() != folder:
        raise ValueError(f"View folder is redirected: {folder}")
    folder.mkdir(exist_ok=True)
    pictures = []
    product_ids = set(sku["product_image_asset_ids"])
    creative_ids = set(sku["potential_creative_image_asset_ids"])
    declared_aliases = set(sku["image_asset_ids"])
    for alias in sorted(declared_aliases, key=lambda value: slots[assets[value].sha256]):
        a = assets[alias]
        role, evidence = roles[alias]
        filename = f"img_{slots[a.sha256]:03}.{a.extension}"
        presentation = expose_asset(folder / filename, a.path)
        is_creative = alias in creative_ids or role in CREATIVE_ROLES
        pictures.append({
            "filename": filename,
            "presentation": presentation,
            "canonical_asset_id": a.asset_id,
            "acquisition_asset_id": alias,
            "canonical_path": str(a.path),
            "sha256": a.sha256,
            "media_type": a.media_type,
            "role": role,
            "role_evidence": evidence,
            "reference_candidate": alias in product_ids,
            "creative_candidate": is_creative,
            "original_filename": a.provenance.get("original_filename"),
            "original_url": a.provenance["original_image_url"],
            "source_product_page": a.provenance["source_product_page"],
            "metadata_rights": a.provenance.get("declared_license"),
            "width": a.provenance["width"],
            "height": a.provenance["height"],
            "quality_flags": a.provenance.get("image_quality_limitations", []),
        })
    data = {
        "sequential_sku_id": display,
        "canonical_sku_id": canonical["sku_id"],
        "product_family_id": canonical["product_family_id"],
        "unified_product_family_id": sku["product_family_id"],
        "brand": sku["brand"],
        "product_name": sku["canonical_product_name"],
        "category": sku["category"],
        "serum_subtype": sku["serum_subtype"],
        "volume": sku.get("volume"),
        "manufacturer_sku": sku.get("manufacturer_sku"),
        "gtins": sku.get("gtins", []),
        "source_references": sku["product_page_urls"],
        "acquisition_status": sku["acquisition_status"],
        "rights_status": sku["source_rights_status"],
        "pair_status": "not_processed",
        "images": pictures,
    }
    write_json(folder / "product.json", data)
    if any(img["presentation"] == "manifest" for img in pictures):
        render_fallback(folder, pictures)
    return data


def render_fallback(folder: Path, pictures: list[dict]) -> None:
    links = []
    for img in pictures:
        target = img["filename"] if img["presentation"] == "hardlink" else Path(img["canonical_path"]).as_uri()
        links.append(f'<li><a href="{html.escape(target, quote=True)}">{html.escape(img["filename"])}</a></li>')
    document = '<!doctype html><meta charset="utf-8"><title>Canonical product images</title><ul>' + "".join(links) + "</ul>"
    write_if_changed(folder / "images.html", document.encode())


def build_index(view: Path, products: list[dict]) -> None:
    cards = []
    for product in products:
        sku = product["sequential_sku_id"]
        name = html.escape(product["brand"] + " · " + product["product_name"])
        target = "images.html" if any(x["presentation"] == "manifest" for x in product["images"]) else "product.json"
        n = len(product["images"])
        if target == "product.json":
            first = html.escape(product["images"][0]["filename"], quote=True)
            picture_link = f' · <a href="{sku}/{first}">ảnh</a>'
        else:
            picture_link = f' · <a href="{sku}/product.json">metadata</a>'
        cards.append(f'<li><a href="{sku}/{target}">{sku}</a>{picture_link} · {name} · {n}</li>')
    top = ('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
           '<title>ReCut Serum · SKU index</title><style>body{font:16px/1.6 system-ui;margin:36px auto;padding:0 16px;max-width:880px}'
           'input{font:inherit;width:min(100%,480px)}li{overflow-wrap:anywhere}</style><h1>ReCut Serum</h1><p>Ảnh trong SKU view liên kết tới dữ liệu gốc. Chỉ mở để xem.</p>'
           '<label>Tìm SKU hoặc sản phẩm <input id="q" type="search"></label><ul id="items">')
    tail = ('</ul><script>document.querySelector("#q").addEventListener("input",e=>{'
            'const q=e.target.value.toLowerCase();for(const item of document.querySelectorAll("#items li"))'
            'item.hidden=!item.textContent.toLowerCase().includes(q)})</script></html>')
    write_if_changed(view / "index.html", (top + "".join(cards) + tail).encode())


def summarize(products: list[dict], artifacts: dict[str, ViewAsset]) -> dict:
    n = len(products)
    coverage = Counter()
    presentations = Counter()
    for p in products:
        images = p["images"]
        roles = {i["role"] for i in images}
        if "packshot" in roles:
            coverage["recorded_verified_packshots"] += 1
        if "alternative_view" in roles:
            coverage["alternative_view"] += 1
        creative_hashes = {i["sha256"] for i in images if i["creative_candidate"]}
        reference_hashes = {i["sha256"] for i in images if i["reference_candidate"]}
        if creative_hashes:
            coverage["potential_creative"] += 1
        else:
            coverage["product_only"] += 1
        if any(ref != creative for ref in reference_hashes for creative in creative_hashes):
            coverage["potential_pairable"] += 1
        for role in ("human_cameo_candidate", "texture_candidate"):
            if role in roles:
                coverage[role] += 1
        presentations.update(i["presentation"] for i in images)
        coverage["unclassified_image_bindings"] += sum(
            i["role"] in {"unknown", "catalog_alternate_unverified", "catalog_label_view_unverified"} for i in images
        )
        coverage["very_low_resolution_bindings"] += sum(min(i["width"], i["height"]) < 256 for i in images)
    return {
        "sku_count": n,
        "sequential_ids": n,
        "organized_active_folders": n,
        "unique_brands": len({p["brand"].casefold() for p in products}),
        "unified_product_families": len({p["unified_product_family_id"] for p in products}),
        "unique_images": len({a.sha256 for a in artifacts.values()}),
        "image_bindings": sum(len(p["images"]) for p in products),
        "images_per_sku_distribution": dict(sorted(Counter(len(p["images"]) for p in products).items())),
        "orphan_images": 0,
        "unresolved_associations": 0,
        "source_provenance_rate": 1.0,
        "canonical_resolution_rate": 1.0,
        "image_payload_bytes_added_by_view": 0,
        "presentation_modes": dict(presentations),
        "coverage": dict(coverage),
        "potential_pairable_rate": coverage["potential_pairable"] / n,
    }


def synchronize(campaign: Path, storage: Path, *, verify_images: bool = False) -> dict:
    campaign, storage = campaign.resolve(strict=True), storage.resolve(strict=True)
    view = campaign / "sku_view"
    if view.resolve() != view:
        raise ValueError(f"View root is redirected: {view}")
    view.mkdir(exist_ok=True)
    database = campaign / "sku_view_assignments.sqlite"
    if database.resolve() != database:
        raise ValueError("Sequential assignment database is redirected")
    with ExecutionLock(campaign / ".serum_acquisition.lock", operation="serum_sku_view"):
        records = read_jsonl(campaign / "sku_registry.jsonl")
        assets = resolve_catalog(storage, read_jsonl(campaign / "image_manifest.jsonl"), verify_images=verify_images)
        canonical = lookup_products(storage)
        inventory = {}
        aliases = set()
        for sku in records:
            key, refs = sku["canonical_sku_id"], sku["image_asset_ids"]
            known = canonical.get(key)
            if key in inventory or known is None or known["category"] != "serum" or sku["category"] != "serum":
                raise ValueError(f"Duplicate or non-serum canonical SKU: {key}")
            digests = [assets[alias].sha256 for alias in refs]
            product_image_ids = set(sku["product_image_asset_ids"])
            creative_image_ids = set(sku["potential_creative_image_asset_ids"])
            if (not product_image_ids or not (product_image_ids | creative_image_ids) <= set(refs)
                    or len(digests) != len(set(digests))):
                raise ValueError(f"Invalid product-image membership: {key}")
            inventory[key] = digests
            aliases.update(refs)
        if aliases != assets.keys():
            raise ValueError("Image manifest contains orphaned aliases")
        assignments = assign_slots(database, inventory)
        role_index = view_roles(campaign, assets)
        output = sorted(
            (materialize_product(view / assignments[p["canonical_sku_id"]][0], p, canonical[p["canonical_sku_id"]],
                                 assets, assignments[p["canonical_sku_id"]], role_index) for p in records),
            key=lambda row: row["sequential_sku_id"],
        )
        mapping = [
            {"sequential_sku_id": p["sequential_sku_id"], "canonical_sku_id": p["canonical_sku_id"],
             "product_family_id": p["product_family_id"], "unified_product_family_id": p["unified_product_family_id"],
             "images": [{"filename": i["filename"], "canonical_asset_id": i["canonical_asset_id"], "sha256": i["sha256"]}
                        for i in p["images"]]}
            for p in output
        ]
        build_index(view, output)
        write_if_changed(campaign / "sku_display_mapping.jsonl",
                         "".join(json.dumps(p, ensure_ascii=False, sort_keys=True) + "\n" for p in mapping).encode())
        summary = summarize(output, assets)
        summary["bronze_verified_by_decode_and_sha256"] = verify_images
        summary["view_metadata_bytes"] = sum(p.stat().st_size for p in view.rglob("*.json")) + (view / "index.html").stat().st_size
        summary["assignment_db_bytes"] = database.stat().st_size
        write_json(campaign / "sku_view_validation.json", summary)
        return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--campaign", required=True, type=Path)
    parser.add_argument("--storage-root", required=True, type=Path)
    parser.add_argument("--verify-images", action="store_true")
    args = parser.parse_args()
    print(json.dumps(synchronize(args.campaign, args.storage_root, verify_images=args.verify_images), ensure_ascii=False))


if __name__ == "__main__":
    main()

