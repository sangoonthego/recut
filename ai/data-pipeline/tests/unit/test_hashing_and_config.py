"""Unit tests for streaming content hashing, fingerprints, and configuration loading."""

from __future__ import annotations

from pathlib import Path
import pytest
import yaml

from recut_dataset.core.config import ConfigError, load_pipeline_config
from recut_dataset.core.hashing import (
    AnnotationFingerprintContext,
    canonical_hash,
    canonical_serialize,
    compute_stage_fingerprint,
    hash_file_sha256,
)
from recut_dataset.core.fixtures import create_fixture_png


def test_file_hashing_content_addressable_and_streaming(tmp_path: Path) -> None:
    p1 = create_fixture_png(tmp_path / "dir_a" / "first_name.png", width=64, height=64, seed_index=5)
    p2 = tmp_path / "dir_b" / "renamed_copy.png"
    p2.parent.mkdir(parents=True, exist_ok=True)
    p2.write_bytes(p1.read_bytes())

    h1 = hash_file_sha256(p1)
    h2 = hash_file_sha256(p2)
    h1_small_chunk = hash_file_sha256(p1, chunk_size=64)

    assert h1 == h2 == h1_small_chunk
    assert len(h1) == 64

    # Modifying file content changes digest
    p3 = create_fixture_png(tmp_path / "dir_b" / "modified.png", width=64, height=64, seed_index=6)
    assert hash_file_sha256(p3) != h1

    # Missing file and directory produce explicit errors
    with pytest.raises(FileNotFoundError):
        hash_file_sha256(tmp_path / "does_not_exist.png")
    with pytest.raises(IsADirectoryError):
        hash_file_sha256(tmp_path)


def test_canonical_serialization_determinism_and_order_semantics() -> None:
    a = {"b": 2, "a": [1, 2, 3], "nested": {"z": True, "y": None}}
    b = {"nested": {"y": None, "z": True}, "a": [1, 2, 3], "b": 2}
    assert canonical_serialize(a) == canonical_serialize(b)
    assert canonical_hash(a) == canonical_hash(b)

    # Array ordering is preserved (semantically meaningful)
    c = {"b": 2, "a": [3, 2, 1], "nested": {"z": True, "y": None}}
    assert canonical_hash(a) != canonical_hash(c)

    # Sets and NaN rejected to prevent silent nondeterminism
    with pytest.raises(TypeError):
        canonical_serialize({"bad": {1, 2}})
    with pytest.raises(ValueError):
        canonical_serialize({"nan": float("nan")})


def test_stage_fingerprint_engine_sensitivity_and_reference_order() -> None:
    sha1, sha2, sha_tgt, sha_prompt = "1" * 64, "2" * 64, "3" * 64, "4" * 64

    fp_base = compute_stage_fingerprint(
        stage_name="annotate_pair",
        stage_version="1.0.0",
        output_schema_version="1.0.0",
        input_content_hashes=[sha1, sha2],
        stage_config={"temperature": 0.0, "max_tokens": 512},
        annotation_context=AnnotationFingerprintContext(
            ordered_reference_hashes=[sha1, sha2],
            target_image_hash=sha_tgt,
            provider="gemini",
            model_identifier="gemini-2.5-flash",
            model_revision="2026-09",
            prompt_template_hash=sha_prompt,
            response_schema_version="1.0.0",
            generation_config={"temperature": 0.0},
        ),
    )

    # Dict key order in stage_config does not change fingerprint
    fp_same = compute_stage_fingerprint(
        stage_name="annotate_pair",
        stage_version="1.0.0",
        output_schema_version="1.0.0",
        input_content_hashes=[sha1, sha2],
        stage_config={"max_tokens": 512, "temperature": 0.0},
        annotation_context=AnnotationFingerprintContext(
            ordered_reference_hashes=[sha1, sha2],
            target_image_hash=sha_tgt,
            provider="gemini",
            model_identifier="gemini-2.5-flash",
            model_revision="2026-09",
            prompt_template_hash=sha_prompt,
            response_schema_version="1.0.0",
            generation_config={"temperature": 0.0},
        ),
    )
    assert fp_base == fp_same

    # Reference order swap MUST change fingerprint
    fp_reordered = compute_stage_fingerprint(
        stage_name="annotate_pair",
        stage_version="1.0.0",
        output_schema_version="1.0.0",
        input_content_hashes=[sha2, sha1],
        stage_config={"temperature": 0.0, "max_tokens": 512},
        annotation_context=AnnotationFingerprintContext(
            ordered_reference_hashes=[sha2, sha1],
            target_image_hash=sha_tgt,
            provider="gemini",
            model_identifier="gemini-2.5-flash",
            model_revision="2026-09",
            prompt_template_hash=sha_prompt,
            response_schema_version="1.0.0",
            generation_config={"temperature": 0.0},
        ),
    )
    assert fp_reordered != fp_base

    # Model revision change MUST change fingerprint
    fp_rev = compute_stage_fingerprint(
        stage_name="annotate_pair",
        stage_version="1.0.0",
        output_schema_version="1.0.0",
        input_content_hashes=[sha1, sha2],
        stage_config={"temperature": 0.0, "max_tokens": 512},
        annotation_context=AnnotationFingerprintContext(
            ordered_reference_hashes=[sha1, sha2],
            target_image_hash=sha_tgt,
            provider="gemini",
            model_identifier="gemini-2.5-flash",
            model_revision="2026-10",
            prompt_template_hash=sha_prompt,
            response_schema_version="1.0.0",
            generation_config={"temperature": 0.0},
        ),
    )
    assert fp_rev != fp_base


def test_config_precedence_secret_ban_and_path_safety(tmp_path: Path) -> None:
    cfg_file = tmp_path / "pipeline.yaml"
    cfg_file.write_text(
        yaml.safe_dump(
            {
                "pipeline_version": "0.1.0",
                "schema_version": "1.0.0",
                "execution_mode": "fixture_smoke",
                "storage": {"root": str(tmp_path / "from_yaml")},
                "logging": {"level": "WARNING"},
            }
        ),
        encoding="utf-8",
    )

    # Env overrides YAML; explicit override wins over env
    cfg_env = load_pipeline_config(
        cfg_file,
        env={
            "RECUT_IDEP_STORAGE_ROOT": str(tmp_path / "from_env"),
            "RECUT_IDEP_LOG_LEVEL": "DEBUG",
        },
    )
    assert cfg_env.resolve_storage_root() == (tmp_path / "from_env").resolve()
    assert cfg_env.logging.level == "DEBUG"

    cfg_cli = load_pipeline_config(
        cfg_file,
        storage_root_override=tmp_path / "from_cli",
        env={"RECUT_IDEP_STORAGE_ROOT": str(tmp_path / "from_env")},
    )
    assert cfg_cli.resolve_storage_root() == (tmp_path / "from_cli").resolve()

    # Reject secret keys in YAML
    secret_cfg = tmp_path / "secret.yaml"
    secret_cfg.write_text(
        yaml.safe_dump({"stages": {"future_vlm": {"openai_api_key": "sk-forbidden"}}}),
        encoding="utf-8",
    )
    with pytest.raises(ConfigError, match="forbidden"):
        load_pipeline_config(secret_cfg)

    # Reject .recut-data storage path
    with pytest.raises(ConfigError, match=".recut-data"):
        load_pipeline_config(cfg_file, storage_root_override=tmp_path / ".recut-data" / "store")

    # Reject protected raw acquisition path
    with pytest.raises(ConfigError, match="protected"):
        load_pipeline_config(cfg_file, storage_root_override=tmp_path / "codex_acquisition_v1")
