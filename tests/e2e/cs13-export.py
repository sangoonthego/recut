"""Read-only Excel browser workload export; never edits the source workbook."""
import json
import sys
from pathlib import Path
from openpyxl import load_workbook

source, target = map(Path, sys.argv[1:])
workbook = load_workbook(source, read_only=True, data_only=False)
try:
    sheet = workbook["Browser"]
    settings = {}
    inputs = []
    for row in sheet.iter_rows():
        if any(c.data_type in ("f", "e") for c in row):
            raise ValueError("Literal input values required")
        key, value = row[0].value, row[1].value if len(row) > 1 else None
        if key is None:
            continue
        if key == "input":
            if not isinstance(value, str) or not value.strip():
                raise ValueError("CTA required")
            inputs.append(value)
        elif key != "Key":
            if key in settings:
                raise ValueError("Duplicate setting")
            settings[key] = value
    for key, low, high in [("warmups", 0, 20), ("samples", 1, 200), ("width", 375, 2560), ("height", 600, 1600), ("thresholdMs", 1, 10000)]:
        if type(settings.get(key)) is not int or not low <= settings[key] <= high:
            raise ValueError("Invalid " + key)
    if settings["businessCase"] != "CS-13" or settings["expectedStatus"] != 200 or settings["browser"] != "chrome":
        raise ValueError("Unsupported workload")
    if len(inputs) != settings["warmups"] + settings["samples"] or len(set(inputs)) != len(inputs):
        raise ValueError("Need one unique input per Save")
    settings["inputs"] = inputs
    with target.open("x", encoding="utf-8") as output:
        json.dump(settings, output, ensure_ascii=False, indent=2)
finally:
    workbook.close()
