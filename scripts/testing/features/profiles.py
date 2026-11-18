"""Derive opt-in CS API profiles in a new external workbook, preserving originals."""
import hashlib
import importlib.util
from io import BytesIO
import json
from pathlib import Path
import sys
from openpyxl import load_workbook

REPO = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("cs_profile_export", REPO / "scripts/testing/creative-setup/export-data.py")
cs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cs)
PROFILES = {"normal": {"vus": 2, "durationSeconds": 10}, "higher-load": {"vus": 3, "durationSeconds": 15}}


def derive(source, profile, target):
    source, target = Path(source).resolve(), Path(target).resolve()
    if profile not in PROFILES or target.exists() or target.is_relative_to(REPO) or source == target:
        raise ValueError("A supported extended profile and new external target are required")
    original_bytes = source.read_bytes()
    original_hash = hashlib.sha256(original_bytes).hexdigest()
    cs.export(source)
    workbook = load_workbook(BytesIO(original_bytes), data_only=False, keep_links=False)
    try:
        sheet = workbook["Workloads"]
        headers = [cell.value for cell in sheet[1]]
        if headers != cs.HEADERS["Workloads"]:
            raise ValueError("Unexpected protected workbook format")
        operation_column = headers.index("operation") + 1
        matches = [row for row in range(2, sheet.max_row + 1) if sheet.cell(row, operation_column).value == "api-save"]
        if len(matches) != 1:
            raise ValueError("Exactly one existing API workload required")
        row = matches[0]
        if any(sheet.cell(row, headers.index(field) + 1).value not in (None, 0) for field in ("warmups", "samples")):
            raise ValueError("API warmups/samples must be blank or zero for duration-driven CS profiles")
        before = {field: sheet.cell(row, headers.index(field) + 1).value for field in PROFILES[profile]}
        for field, value in PROFILES[profile].items():
            sheet.cell(row, headers.index(field) + 1).value = value
        with target.open("xb") as output:
            workbook.save(output)
    finally:
        workbook.close()
    cs.export(target)
    # Verify every cell outside the two explicitly derived API parameters.
    original = load_workbook(BytesIO(original_bytes), data_only=False, keep_links=False)
    copied = load_workbook(BytesIO(target.read_bytes()), data_only=False, keep_links=False)
    try:
        allowed = {(row, headers.index(field) + 1) for field in PROFILES[profile]}
        for name in original.sheetnames:
            left, right = original[name], copied[name]
            if (left.max_row, left.max_column) != (right.max_row, right.max_column):
                raise ValueError("Unexpected workbook dimensions")
            for cells in left:
                for cell in cells:
                    if name == "Workloads" and (cell.row, cell.column) in allowed:
                        continue
                    if cell.value != right.cell(cell.row, cell.column).value:
                        raise ValueError("Unexpected workbook cell mutation")
    finally:
        original.close()
        copied.close()
    if hashlib.sha256(source.read_bytes()).hexdigest() != original_hash:
        raise ValueError("Source changed during profile derivation")
    manifest = {"profile": profile, "feature": "CS", "source": str(source), "target": str(target),
                "sourceSha256": original_hash, "copiedSha256": hashlib.sha256(target.read_bytes()).hexdigest(),
                "sourceOfSettings": "Explicit bounded CS defaults matching existing PI/CA profiles; operational demo settings",
                "apiRow": row, "before": before, "after": PROFILES[profile], "otherCellsPreserved": True}
    with target.with_suffix(".profile.json").open("x", encoding="utf-8") as output:
        json.dump(manifest, output, ensure_ascii=False, indent=2)
    return manifest


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Use source.xlsx profile new-external-target.xlsx")
    print(json.dumps(derive(*sys.argv[1:]), ensure_ascii=False))
