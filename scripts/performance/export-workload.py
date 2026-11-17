"""Export the two CS-13 input sheets as deterministic UTF-8 JSON."""

import argparse
import json
import math
import re
import sys
from pathlib import Path
from zipfile import BadZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

TARGET = "http://127.0.0.1:4313"
SCENARIO_COLUMNS = (
    "scenarioId", "operation", "requestRef", "targetUrl", "expectedStatus",
    "vus", "durationSeconds", "pauseSeconds", "p95Ms", "maxErrorRate", "businessCaseId",
)
REQUEST_COLUMNS = ("requestRef", "platform", "objective", "durationSeconds", "aspectRatio", "language", "tone")


def rows(workbook, sheet_name, columns):
    sheet = workbook[sheet_name]
    sheet.reset_dimensions()  # Read actual cells even if the declared used range is stale.
    iterator = sheet.iter_rows()
    headers = [cell.value for cell in next(iterator, ())]
    while headers and headers[-1] is None:
        headers.pop()
    if headers != list(columns):
        raise ValueError(f"{sheet_name}: expected columns {', '.join(columns)} in row 1")
    for number, cells in enumerate(iterator, start=2):
        if all(cell.value is None for cell in cells):
            continue
        label = f"{sheet_name} row {number}"
        if any(cell.data_type in ("f", "e") for cell in cells):
            raise ValueError(f"{label}: use literal values in every input cell")
        values = [cell.value for cell in cells]
        if any(value is not None for value in values[len(columns):]):
            raise ValueError(f"{label}: data outside expected columns")
        record = dict(zip(columns, values, strict=False))
        if len(record) != len(columns) or any(
            value is None or isinstance(value, str) and not value.strip()
            for value in record.values()
        ):
            raise ValueError(f"{label}: all fields are required")
        yield label, record


def numeric(value, low, high, label, integer=False):
    if (type(value) not in (int, float) or not math.isfinite(value)
            or not low <= value <= high or integer and int(value) != value):
        kind = "an integer" if integer else "a number"
        raise ValueError(f"{label}: expected {kind} from {low} to {high}")
    return int(value) if integer else value


def key(value, seen, label):
    if not isinstance(value, str) or not re.fullmatch(r"[a-z][a-z0-9-]{0,31}", value):
        raise ValueError(f"{label}: expected a lowercase identifier")
    if value in seen:
        raise ValueError(f"{label}: duplicate identifier")
    return value


def export(workbook_path):
    schema_path = Path(__file__).resolve().parents[2] / "contracts/schemas/foundation.json"
    schema = json.loads(schema_path.read_text(encoding="utf-8"))["$defs"]["CreativeSetupInput"]
    workbook = load_workbook(workbook_path, read_only=True, keep_links=False)
    try:
        requests = {}
        for label, request in rows(workbook, "Requests", REQUEST_COLUMNS):
            ref = key(request.pop("requestRef"), requests, label)
            for name, value in request.items():
                field = schema["properties"][name]
                if name == "durationSeconds":
                    request[name] = numeric(value, field["minimum"], field["maximum"], f"{label} {name}", True)
                elif "enum" in field:
                    if value not in field["enum"]:
                        raise ValueError(f"{label} {name}: expected a CreativeSetupInput enum value")
                elif (not isinstance(value, str) or value != value.strip()
                      or not field["minLength"] <= len(value) <= field["maxLength"]):
                    raise ValueError(f"{label} {name}: expected trimmed text within contract limits")
            requests[ref] = request

        scenarios = {}
        for label, scenario in rows(workbook, "Scenarios", SCENARIO_COLUMNS):
            identifier = key(scenario["scenarioId"], scenarios, label)
            if scenario["targetUrl"] != TARGET:
                raise ValueError(f"{label} targetUrl: use {TARGET}")
            if (scenario["operation"], scenario["expectedStatus"], scenario["businessCaseId"]) != (
                "creative-setup-save", 200, "CS-13"
            ):
                raise ValueError(f"{label}: expected creative-setup-save, HTTP 200 and CS-13")
            ref = scenario["requestRef"]
            if not isinstance(ref, str) or ref not in requests:
                raise ValueError(f"{label} requestRef: expected a reference from Requests")
            for name, low, high, integer in (
                ("vus", 1, 10, True),
                ("durationSeconds", 1, 120, True),
                ("pauseSeconds", 0.1, 10, False),
                ("p95Ms", 1, 10000, True),
                ("maxErrorRate", 0, 1, False),
            ):
                scenario[name] = numeric(scenario[name], low, high, f"{label} {name}", integer)
            scenarios[identifier] = scenario
        if not scenarios:
            raise ValueError("Scenarios: at least one workload is required")
        return {"scenarios": scenarios, "requests": requests}
    finally:
        workbook.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("output", type=Path, help="Path to a new JSON file")
    args = parser.parse_args()
    try:
        data = export(args.workbook)
        result = json.dumps(data, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False)
        with args.output.open("x", encoding="utf-8", newline="\n") as file:
            file.write(result + "\n")
    except (BadZipFile, InvalidFileException, KeyError, ValueError, OSError) as error:
        print(f"Export failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
