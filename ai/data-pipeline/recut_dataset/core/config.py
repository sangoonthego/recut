"""Versioned YAML configuration loading, validation, and path resolution for IDEP."""

from __future__ import annotations

import os
from pathlib import Path
import re
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator
import yaml

from .schemas import CANONICAL_SCHEMA_VERSION, validate_semver

DEFAULT_PIPELINE_VERSION = "0.1.0"
PACKAGE_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG_PATH = PACKAGE_ROOT / "configs" / "pipeline.yaml"

_SECRET_KEY_RE = re.compile(
    r"(?i)(api[_-]?key|secret|password|passwd|access[_-]?token|auth[_-]?token|private[_-]?key|bearer|credential)"
)
_PROTECTED_DIR_NAMES = frozenset({"codex_acquisition_v1", "gemini_acquisition_v1", "references"})


class ConfigError(ValueError):
    """Raised on invalid, unsafe, or secret-containing pipeline configuration."""


def _assert_no_secrets(obj: Any, path_prefix: str = "") -> None:
    if isinstance(obj, dict):
        for key, value in obj.items():
            key_str = str(key)
            full_key = f"{path_prefix}.{key_str}" if path_prefix else key_str
            if _SECRET_KEY_RE.search(key_str):
                raise ConfigError(
                    f"Secret-like key {full_key!r} is forbidden in pipeline configuration files"
                )
            _assert_no_secrets(value, full_key)
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            _assert_no_secrets(item, f"{path_prefix}[{idx}]")


class StorageSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    root: str = "outputs/design-generation-d2/dataset_store"
    storage_root_id: str = "recut_d2_dataset_store"
    registry_path: str = "registry/dataset_registry.sqlite"
    cache_dir: str = "cache"
    bronze_dir: str = "bronze"
    silver_dir: str = "silver"
    gold_dir: str = "gold"
    quarantine_dir: str = "quarantine"
    runs_dir: str = "runs"
    reports_dir: str = "reports"


class TaxonomySettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = "configs/annotation_taxonomy.yaml"


class ReliabilitySettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sqlite_busy_timeout_ms: int = Field(default=5000, ge=100, le=60000)
    sqlite_max_retries: int = Field(default=5, ge=0, le=20)
    sqlite_retry_backoff_ms: int = Field(default=50, ge=5, le=5000)
    file_replace_max_retries: int = Field(default=5, ge=0, le=20)
    file_replace_backoff_ms: int = Field(default=40, ge=5, le=5000)
    stage_transient_max_retries: int = Field(default=2, ge=0, le=10)
    stage_retry_backoff_ms: int = Field(default=50, ge=5, le=5000)
    enable_wal: bool = True


class LoggingSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    level: str = "INFO"
    json_format: bool = False

    @field_validator("level")
    @classmethod
    def _check_level(cls, v: str) -> str:
        upper = v.upper()
        if upper not in {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}:
            raise ValueError(f"Unsupported log level: {v!r}")
        return upper


class PipelineConfig(BaseModel):
    """Validated IDEP pipeline configuration."""

    model_config = ConfigDict(extra="forbid")

    pipeline_version: str = DEFAULT_PIPELINE_VERSION
    schema_version: str = CANONICAL_SCHEMA_VERSION
    execution_mode: str = "fixture_smoke"
    storage: StorageSettings = Field(default_factory=StorageSettings)
    taxonomy: TaxonomySettings = Field(default_factory=TaxonomySettings)
    reliability: ReliabilitySettings = Field(default_factory=ReliabilitySettings)
    logging: LoggingSettings = Field(default_factory=LoggingSettings)
    stages: dict[str, dict[str, Any]] = Field(default_factory=dict)

    # Non-serialized runtime metadata set during load
    config_source: str | None = Field(default=None, exclude=True)
    base_dir: Path = Field(default=PACKAGE_ROOT, exclude=True)

    @field_validator("pipeline_version", "schema_version")
    @classmethod
    def _check_semver(cls, v: str) -> str:
        return validate_semver(v)

    @field_validator("execution_mode")
    @classmethod
    def _check_mode(cls, v: str) -> str:
        allowed = {"fixture_smoke", "configured", "dry_run"}
        if v not in allowed:
            raise ValueError(f"execution_mode must be one of {sorted(allowed)}, got {v!r}")
        return v

    def resolve_storage_root(self) -> Path:
        raw = Path(self.storage.root)
        resolved = raw.resolve() if raw.is_absolute() else (self.base_dir / raw).resolve()
        self._assert_safe_storage_path(resolved)
        return resolved

    def resolve_registry_path(self) -> Path:
        root = self.resolve_storage_root()
        rel = Path(self.storage.registry_path)
        resolved = rel.resolve() if rel.is_absolute() else (root / rel).resolve()
        self._assert_safe_storage_path(resolved)
        return resolved

    def resolve_cache_dir(self) -> Path:
        return self._resolve_under_root(self.storage.cache_dir)

    def resolve_runs_dir(self) -> Path:
        return self._resolve_under_root(self.storage.runs_dir)

    def resolve_reports_dir(self) -> Path:
        return self._resolve_under_root(self.storage.reports_dir)

    def resolve_data_dirs(self) -> dict[str, Path]:
        root = self.resolve_storage_root()
        return {
            "root": root,
            "registry_dir": self.resolve_registry_path().parent,
            "bronze": self._resolve_under_root(self.storage.bronze_dir),
            "silver": self._resolve_under_root(self.storage.silver_dir),
            "gold": self._resolve_under_root(self.storage.gold_dir),
            "cache": self._resolve_under_root(self.storage.cache_dir),
            "quarantine": self._resolve_under_root(self.storage.quarantine_dir),
            "runs": self._resolve_under_root(self.storage.runs_dir),
            "reports": self._resolve_under_root(self.storage.reports_dir),
        }

    def resolve_taxonomy_path(self) -> Path:
        raw = Path(self.taxonomy.path)
        return raw.resolve() if raw.is_absolute() else (self.base_dir / raw).resolve()

    def get_stage_config(self, stage_name: str) -> dict[str, Any]:
        """Return an isolated copy of the named stage's configuration."""
        cfg = self.stages.get(stage_name, {})
        return dict(cfg) if isinstance(cfg, dict) else {}

    def _resolve_under_root(self, sub: str) -> Path:
        root = self.resolve_storage_root()
        p = Path(sub)
        resolved = p.resolve() if p.is_absolute() else (root / p).resolve()
        self._assert_safe_storage_path(resolved)
        return resolved

    @staticmethod
    def _assert_safe_storage_path(path: Path) -> None:
        parts_lower = {part.casefold() for part in path.parts}
        if ".recut-data" in parts_lower:
            raise ConfigError(f"Storage path violates permanent .recut-data ban: {path}")
        for protected in _PROTECTED_DIR_NAMES:
            if protected in parts_lower:
                raise ConfigError(
                    f"Storage path must not target protected read-only directory {protected!r}: {path}"
                )


def load_pipeline_config(
    config_path: Path | str | None = None,
    *,
    storage_root_override: Path | str | None = None,
    execution_mode_override: str | None = None,
    log_level_override: str | None = None,
    env: dict[str, str] | None = None,
) -> PipelineConfig:
    """Load and validate pipeline configuration with deterministic precedence.

    Precedence (highest to lowest):
      1. Explicit CLI/programmatic overrides (storage_root_override, execution_mode_override, log_level_override)
      2. Non-secret environment variables (RECUT_IDEP_CONFIG, RECUT_IDEP_STORAGE_ROOT,
         RECUT_IDEP_EXECUTION_MODE, RECUT_IDEP_LOG_LEVEL)
      3. YAML configuration file (explicit path, RECUT_IDEP_CONFIG, or default configs/pipeline.yaml)
      4. Safe Pydantic model defaults
    """
    environ = os.environ if env is None else env
    chosen_path: Path | None = None
    if config_path is not None:
        chosen_path = Path(config_path)
    elif environ.get("RECUT_IDEP_CONFIG"):
        chosen_path = Path(environ["RECUT_IDEP_CONFIG"])
    elif DEFAULT_CONFIG_PATH.is_file():
        chosen_path = DEFAULT_CONFIG_PATH

    raw_data: dict[str, Any] = {}
    base_dir = PACKAGE_ROOT
    config_source: str | None = None

    if chosen_path is not None:
        if not chosen_path.is_file():
            raise ConfigError(f"Configuration file not found: {chosen_path}")
        with chosen_path.open("r", encoding="utf-8") as handle:
            loaded = yaml.safe_load(handle)
        if loaded is None:
            raw_data = {}
        elif not isinstance(loaded, dict):
            raise ConfigError("Pipeline YAML configuration root must be a mapping")
        else:
            raw_data = loaded
        _assert_no_secrets(raw_data)
        config_source = str(chosen_path.resolve())
        resolved_cfg = chosen_path.resolve()
        if resolved_cfg.parent.name == "configs":
            base_dir = resolved_cfg.parent.parent
        else:
            base_dir = PACKAGE_ROOT

    # Apply environment overrides (non-secret whitelisted keys only)
    env_storage_root = environ.get("RECUT_IDEP_STORAGE_ROOT")
    if env_storage_root:
        raw_data.setdefault("storage", {})["root"] = env_storage_root
    env_mode = environ.get("RECUT_IDEP_EXECUTION_MODE")
    if env_mode:
        raw_data["execution_mode"] = env_mode
    env_log_level = environ.get("RECUT_IDEP_LOG_LEVEL")
    if env_log_level:
        raw_data.setdefault("logging", {})["level"] = env_log_level

    # Apply explicit overrides
    if storage_root_override is not None:
        raw_data.setdefault("storage", {})["root"] = str(storage_root_override)
    if execution_mode_override is not None:
        raw_data["execution_mode"] = execution_mode_override
    if log_level_override is not None:
        raw_data.setdefault("logging", {})["level"] = log_level_override

    try:
        cfg = PipelineConfig.model_validate(raw_data)
    except Exception as exc:
        raise ConfigError(f"Invalid pipeline configuration: {exc}") from exc

    cfg.config_source = config_source
    cfg.base_dir = base_dir
    # Eagerly validate resolved storage & registry safety
    cfg.resolve_storage_root()
    cfg.resolve_registry_path()
    return cfg
