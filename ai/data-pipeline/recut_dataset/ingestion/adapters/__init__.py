"""Source-specific adapters translating external acquisition formats into canonical inputs."""

from .base import AdapterError, SourceAdapter, normalize_media_type, resolve_safe_relative_file
from .codex import CodexSnapshotAdapter, compute_codex_live_vs_snapshot_delta
from .colab import ColabBundleAdapter
from .manual import ManualDatasetAdapter

__all__ = [
    "AdapterError",
    "CodexSnapshotAdapter",
    "ColabBundleAdapter",
    "ManualDatasetAdapter",
    "SourceAdapter",
    "compute_codex_live_vs_snapshot_delta",
    "normalize_media_type",
    "resolve_safe_relative_file",
]

