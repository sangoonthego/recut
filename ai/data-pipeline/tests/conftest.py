"""Pytest configuration and Drive-D isolated temporary directory fixture for IDEP tests."""

from __future__ import annotations

from pathlib import Path
import tempfile
from typing import Iterator

import pytest

_TESTS_DIR = Path(__file__).resolve().parent
# Authorized gitignored project-local output root on Drive D (never falls back to Drive C).
_TEST_TMP_BASE = (_TESTS_DIR.parent / "outputs" / "_pytest_tmp").resolve()


@pytest.fixture
def tmp_path() -> Iterator[Path]:
    """Provide an isolated, auto-cleaned temporary directory on Drive D."""
    _TEST_TMP_BASE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="idep_", dir=str(_TEST_TMP_BASE)) as td:
        yield Path(td)
