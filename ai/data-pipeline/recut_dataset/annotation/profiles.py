"""Versioned annotation profiles, deterministic prompt fingerprinting, and configurable provenance."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..core.hashing import canonical_hash, hash_bytes_sha256
from ..core.schemas import validate_semver
from .contracts import PromptCompilerConfig

PROMPT_FINGERPRINT_POLICY_VERSION = "canonical_utf8_lf_v1"
LEGACY_PROMPT_FINGERPRINT_POLICY_VERSION = "legacy_raw_with_line_ending_compat_v1"
DEFAULT_PRODUCTION_PLAN_FILENAME = "phase_04c_production_annotation_plan.json"
DEFAULT_SNAPSHOT_ID = "m2_extended_560_exact"
LEGACY_PILOT_AGENT = "sol"

_AGENT_ID_RE = re.compile(r"^[a-z0-9][a-z0-9._:-]{0,63}$")
_BATCH_ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")


class ReleaseGateError(ValueError):
    """Raised when an operation is blocked by an unresolved release gate."""


class PromptFingerprint(BaseModel):
    """Deterministic prompt content digest and normalization metadata."""

    model_config = ConfigDict(extra="forbid")

    prompt_path: str
    policy_version: str
    encoding: str = "utf-8"
    line_ending_normalization: Literal["lf", "raw_with_legacy_compat"] = "lf"
    bom_stripped: bool = False
    canonical_sha256: str
    raw_sha256: str
    resolved_sha256: str
    match_mode: str = "canonical_lf"
    byte_length_raw: int = Field(ge=0)
    byte_length_canonical: int = Field(ge=0)


def canonicalize_prompt_bytes(raw: bytes) -> tuple[bytes, bool]:
    """Normalize prompt text to canonical UTF-8 with LF newlines without altering semantic text."""
    bom_stripped = raw.startswith(b"\xef\xbb\xbf")
    body = raw[3:] if bom_stripped else raw
    text = body.decode("utf-8", errors="strict")
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    return normalized.encode("utf-8"), bom_stripped


def compute_canonical_prompt_fingerprint(path: Path) -> PromptFingerprint:
    """Compute a cross-platform canonical SHA-256 fingerprint for a prompt file."""
    raw = path.read_bytes()
    canonical, bom_stripped = canonicalize_prompt_bytes(raw)
    canonical_sha = hash_bytes_sha256(canonical)
    raw_sha = hash_bytes_sha256(raw)
    return PromptFingerprint(
        prompt_path=path.as_posix(),
        policy_version=PROMPT_FINGERPRINT_POLICY_VERSION,
        encoding="utf-8",
        line_ending_normalization="lf",
        bom_stripped=bom_stripped,
        canonical_sha256=canonical_sha,
        raw_sha256=raw_sha,
        resolved_sha256=canonical_sha,
        match_mode="canonical_lf",
        byte_length_raw=len(raw),
        byte_length_canonical=len(canonical),
    )


def resolve_legacy_pilot_prompt_fingerprint(
    path: Path,
    recorded_prompt_hashes: set[str] | None = None,
) -> PromptFingerprint:
    """Preserve historical pilot task addressability across pure line-ending transformations.

    Only exact line-ending-only variants (LF, CRLF, or LF body with trailing CRLF EOF)
    can match a historical manifest digest. Any semantic prompt edit produces a new digest.
    """
    raw = path.read_bytes()
    canonical, bom_stripped = canonicalize_prompt_bytes(raw)
    canonical_sha = hash_bytes_sha256(canonical)
    raw_sha = hash_bytes_sha256(raw)

    resolved_sha = raw_sha
    match_mode = "raw_bytes"

    if recorded_prompt_hashes and len(recorded_prompt_hashes) == 1:
        recorded_sha = next(iter(recorded_prompt_hashes))
        lf_body = raw[3:] if bom_stripped else raw
        lf_body = lf_body.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
        variants = (
            ("raw_exact", raw),
            ("legacy_lf_compat", lf_body),
            ("legacy_crlf_compat", lf_body.replace(b"\n", b"\r\n")),
            (
                "legacy_lf_with_eof_crlf_compat",
                (lf_body[:-1] + b"\r\n") if lf_body.endswith(b"\n") else (lf_body + b"\r\n"),
            ),
        )
        for mode, candidate in variants:
            digest = hash_bytes_sha256(candidate)
            if digest == recorded_sha:
                resolved_sha = digest
                match_mode = mode
                break
        else:
            match_mode = "unmatched_content_changed"

    return PromptFingerprint(
        prompt_path=path.as_posix(),
        policy_version=LEGACY_PROMPT_FINGERPRINT_POLICY_VERSION,
        encoding="utf-8",
        line_ending_normalization="raw_with_legacy_compat",
        bom_stripped=bom_stripped,
        canonical_sha256=canonical_sha,
        raw_sha256=raw_sha,
        resolved_sha256=resolved_sha,
        match_mode=match_mode,
        byte_length_raw=len(raw),
        byte_length_canonical=len(canonical),
    )


def _validate_token(value: str, field_name: str, *, max_len: int = 128) -> str:
    cleaned = value.strip()
    if not cleaned or len(cleaned) > max_len or any(ord(ch) < 32 for ch in cleaned):
        raise ValueError(f"Invalid {field_name}: must be a non-empty printable string (max {max_len} chars)")
    return cleaned


class ExecutionProvenance(BaseModel):
    """Agent-agnostic execution provenance metadata attached to imported observations."""

    model_config = ConfigDict(extra="forbid")

    execution_agent_id: str | None = None
    execution_provider: str = "unknown"
    model_identifier: str = "unknown"
    model_revision: str = "unknown"

    @field_validator("execution_agent_id")
    @classmethod
    def _check_agent_id(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().lower()
        if not _AGENT_ID_RE.match(normalized):
            raise ValueError(
                f"Invalid execution_agent_id {value!r}: expected lowercase identifier matching ^[a-z0-9][a-z0-9._:-]{{0,63}}$"
            )
        return normalized

    @field_validator("execution_provider")
    @classmethod
    def _check_provider(cls, value: str) -> str:
        return _validate_token(value, "execution_provider", max_len=64)

    @field_validator("model_identifier")
    @classmethod
    def _check_model(cls, value: str) -> str:
        return _validate_token(value, "model_identifier", max_len=128)

    @field_validator("model_revision")
    @classmethod
    def _check_revision(cls, value: str) -> str:
        return _validate_token(value, "model_revision", max_len=128)


def merge_execution_provenance(
    runtime: ExecutionProvenance | None,
    submitted: ExecutionProvenance | None,
    *,
    default_agent_id: str | None,
    require_explicit_agent: bool,
) -> ExecutionProvenance:
    """Resolve and validate provenance from runtime options and submission envelope.

    - Disagreements between explicit runtime and submission provenance are rejected.
    - Unavailable provider/model/revision remain 'unknown' and are never inferred from agent ID.
    - Production profiles require an explicit non-'unknown' execution_agent_id to prevent
      accidental attribution to historical agents.
    """
    rt = runtime or ExecutionProvenance()
    sub = submitted or ExecutionProvenance()

    # Check agent consistency
    if rt.execution_agent_id and sub.execution_agent_id and rt.execution_agent_id != sub.execution_agent_id:
        raise ValueError(
            f"Provenance mismatch for execution_agent_id: runtime={rt.execution_agent_id!r} "
            f"!= submission={sub.execution_agent_id!r}"
        )
    agent_id = sub.execution_agent_id or rt.execution_agent_id or default_agent_id
    if require_explicit_agent and (not agent_id or agent_id == "unknown"):
        raise ValueError(
            "Production observation import requires an explicit non-unknown execution_agent_id "
            "(pass --agent or include execution_provenance.execution_agent_id in the submission)."
        )

    def _merge_field(name: str, rt_val: str, sub_val: str) -> str:
        if rt_val != "unknown" and sub_val != "unknown" and rt_val != sub_val:
            raise ValueError(f"Provenance mismatch for {name}: runtime={rt_val!r} != submission={sub_val!r}")
        return sub_val if sub_val != "unknown" else rt_val

    return ExecutionProvenance(
        execution_agent_id=agent_id,
        execution_provider=_merge_field("execution_provider", rt.execution_provider, sub.execution_provider),
        model_identifier=_merge_field("model_identifier", rt.model_identifier, sub.model_identifier),
        model_revision=_merge_field("model_revision", rt.model_revision, sub.model_revision),
    )


def compute_compiler_fingerprint(config: PromptCompilerConfig) -> str:
    """Compute a deterministic fingerprint of compiler template version and settings."""
    return canonical_hash(
        {
            "compiler_component": "TrainingInstructionCompiler",
            "config": config.model_dump(mode="json"),
        }
    )


class AnnotationProfile(BaseModel):
    """Explicit, versioned profile governing task export, fingerprinting, compiler, and persistence."""

    model_config = ConfigDict(extra="forbid")

    profile_id: Literal["legacy_pilot_v1", "production_v2"]
    mode: Literal["pilot", "production"]
    batch_id: str
    snapshot_id: str = DEFAULT_SNAPSHOT_ID
    plan_filename: str | None = None
    workspace_rel_dir: str
    task_manifest_name: str
    report_prefix: str
    prompt_filename: str
    prompt_version: str
    prompt_fingerprint_policy: str
    taxonomy_version: str = "1.0.0"
    schema_version: str = "1.0.0"
    compiler_template_version: str | None = None
    cache_stage_version: str
    require_explicit_agent: bool = False
    enforce_release_gate: bool = False
    default_agent_id: str | None = None

    @field_validator("prompt_version", "taxonomy_version", "schema_version", "cache_stage_version")
    @classmethod
    def _check_semvers(cls, v: str) -> str:
        return validate_semver(v)

    @field_validator("compiler_template_version")
    @classmethod
    def _check_compiler_semver(cls, v: str | None) -> str | None:
        return None if v is None else validate_semver(v)

    @field_validator("batch_id")
    @classmethod
    def _check_batch_id(cls, v: str) -> str:
        if not _BATCH_ID_RE.match(v):
            raise ValueError(f"Invalid batch_id: {v!r}")
        return v

    def metadata_summary(self, *, effective_compiler_config: PromptCompilerConfig) -> dict[str, Any]:
        return {
            "annotation_profile_id": self.profile_id,
            "mode": self.mode,
            "batch_id": self.batch_id,
            "snapshot_id": self.snapshot_id,
            "plan_filename": self.plan_filename,
            "workspace_rel_dir": self.workspace_rel_dir,
            "prompt_filename": self.prompt_filename,
            "prompt_version": self.prompt_version,
            "prompt_fingerprint_policy": self.prompt_fingerprint_policy,
            "taxonomy_version": self.taxonomy_version,
            "schema_version": self.schema_version,
            "compiler_version": effective_compiler_config.template_version,
            "compiler_fingerprint": compute_compiler_fingerprint(effective_compiler_config),
            "cache_stage_version": self.cache_stage_version,
            "require_explicit_agent": self.require_explicit_agent,
            "enforce_release_gate": self.enforce_release_gate,
        }


def resolve_annotation_profile(
    profile_id: str = "legacy_pilot_v1",
    *,
    batch_id: str | None = None,
    compiler_version: str | None = None,
    plan_filename: str = DEFAULT_PRODUCTION_PLAN_FILENAME,
) -> AnnotationProfile:
    """Resolve an explicit versioned annotation profile."""
    if profile_id == "legacy_pilot_v1":
        if batch_id and batch_id != "pilot_v001":
            raise ValueError("legacy_pilot_v1 only supports batch_id='pilot_v001'")
        return AnnotationProfile(
            profile_id="legacy_pilot_v1",
            mode="pilot",
            batch_id="pilot_v001",
            snapshot_id=DEFAULT_SNAPSHOT_ID,
            plan_filename=None,
            workspace_rel_dir="pilot_v001",
            task_manifest_name="pilot_task_manifest.jsonl",
            report_prefix="phase_04b_agent",
            prompt_filename="agent_annotation_v1.md",
            prompt_version="1.0.0",
            prompt_fingerprint_policy=LEGACY_PROMPT_FINGERPRINT_POLICY_VERSION,
            taxonomy_version="1.0.0",
            schema_version="1.0.0",
            compiler_template_version=compiler_version,
            cache_stage_version="1.0.0",
            require_explicit_agent=False,
            enforce_release_gate=False,
            default_agent_id=LEGACY_PILOT_AGENT,
        )

    if profile_id == "production_v2":
        if not batch_id:
            raise ValueError("production_v2 requires an explicit batch_id (e.g. '04d-batch-01')")
        if not _BATCH_ID_RE.match(batch_id):
            raise ValueError(f"Invalid production batch_id: {batch_id!r}")
        normalized_prefix = batch_id.replace("-", "_")
        if not normalized_prefix.startswith("phase_"):
            report_prefix = f"phase_{normalized_prefix}" if normalized_prefix.startswith("04d_") else f"phase_04d_{normalized_prefix}"
        else:
            report_prefix = normalized_prefix
        return AnnotationProfile(
            profile_id="production_v2",
            mode="production",
            batch_id=batch_id,
            snapshot_id=DEFAULT_SNAPSHOT_ID,
            plan_filename=plan_filename,
            workspace_rel_dir=f"production/{batch_id}",
            task_manifest_name="task_manifest.jsonl",
            report_prefix=report_prefix,
            prompt_filename="agent_annotation_v2.md",
            prompt_version="2.0.0",
            prompt_fingerprint_policy=PROMPT_FINGERPRINT_POLICY_VERSION,
            taxonomy_version="1.0.0",
            schema_version="1.0.0",
            compiler_template_version=compiler_version or "3.0.0",
            cache_stage_version="2.0.0",
            require_explicit_agent=True,
            enforce_release_gate=True,
            default_agent_id=None,
        )

    raise ValueError(f"Unsupported annotation profile_id: {profile_id!r}. Supported: 'legacy_pilot_v1', 'production_v2'")
