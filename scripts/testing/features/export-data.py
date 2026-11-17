"""Export new feature companions using the existing CS workbook format/helpers."""
import importlib.util
from io import BytesIO
import json
import re
import sys
from pathlib import Path
from openpyxl import load_workbook

REPO = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("cs_export", REPO / "scripts/testing/creative-setup/export-data.py")
cs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cs)


def typed_enums(rule):
    """The frozen Product schema uses string enums without an explicit type."""
    result = dict(rule)
    if "type" not in result and "enum" in result and all(isinstance(value, str) for value in result["enum"]):
        result["type"] = "string"
    if "properties" in result:
        result["properties"] = {key: typed_enums(value) for key, value in result["properties"].items()}
    if "items" in result:
        result["items"] = typed_enums(result["items"])
    return result


def export(workbook_path, feature, profile="smoke"):
    if feature not in ("PI", "CA", "CV") or profile not in ("smoke", "normal", "higher-load"):
        raise ValueError("Unknown feature/profile")
    # A rejected streaming row can retain its XML iterator in a traceback.
    # Reading the small companion into memory releases the Windows file handle.
    workbook = load_workbook(BytesIO(Path(workbook_path).read_bytes()), read_only=True, data_only=False, keep_links=False)
    try:
        if set(workbook.sheetnames) != set(cs.HEADERS):
            raise ValueError("Use the existing four-sheet companion format")
        cases = list(cs.records(workbook, "Cases"))
        if sorted(c["caseId"] for c in cases) != [f"{feature}-{n:02}" for n in range(1, 16)]:
            raise ValueError("Every canonical feature case must occur exactly once")
        for case in cases:
            for field in ["description", "preconditions", "procedure", "expectedResult", "type"]:
                if not isinstance(case[field], str) or not case[field].strip():
                    raise ValueError("Incomplete canonical case")
            cs.numeric(case["sourceRow"], 1, 1000, "sourceRow")
        scenarios = list(cs.records(workbook, "Scenarios"))
        if sorted(s["caseId"] for s in scenarios) != sorted(c["caseId"] for c in cases):
            raise ValueError("Scenario case mapping is incomplete")
        if len({s["scenarioId"] for s in scenarios}) != 15:
            raise ValueError("Duplicate scenario")
        data = {}
        for row in cs.records(workbook, "Data"):
            group, field, kind, value = row.values()
            if group not in ("fixture", "base", "edited", "capabilities", "metadata") or not isinstance(field, str):
                raise ValueError("Unknown input group")
            if any(word in field.lower() for word in ("password", "token", "secret", "api_key")):
                raise ValueError("Credentials are prohibited in companion data")
            if field in data.setdefault(group, {}):
                raise ValueError("Duplicate input")
            if kind == "json":
                value = json.loads(value)
            elif kind == "number":
                value = cs.numeric(value, 0, 10000, field)
            elif kind != "string" or not isinstance(value, str) or not value.strip():
                raise ValueError("Invalid literal input")
            data[group][field] = value
        fixture = data.get("fixture", {})
        if set(fixture) != {"name", "brand", "description"} or any(not isinstance(v, str) or not v.strip() for v in fixture.values()):
            raise ValueError("Complete literal product fixture required")
        schema = json.loads((REPO / "contracts/schemas/foundation.json").read_text(encoding="utf-8"))["$defs"]
        if feature == "PI":
            for group in ("base", "edited"):
                cs.validate_payload(data.get(group), typed_enums(schema["ProductInput"]))
        if feature == "CA":
            cs.validate_payload(data.get("base"), schema["CreativeSetupInput"])
            cs.numeric(data.get("capabilities", {}).get("selectionIndex"), 0, 2, "selectionIndex")
        if feature == "CV" and not isinstance(data.get("base", {}).get("plan"), dict):
            raise ValueError("Controlled-plan fixture required")
        metadata = data.get("metadata", {})
        if metadata.get("feature") != feature or not re.fullmatch(r"[a-f0-9]{64}", metadata.get("academicSha256", "")):
            raise ValueError("Canonical source provenance required")
        data.setdefault("edited", {})
        data.setdefault("capabilities", {})
        workloads = list(cs.records(workbook, "Workloads"))
        for workload in workloads:
            if workload["warmups"] != 0 or workload["samples"] != 0:
                raise ValueError("API profiles use duration/VUs with zero measured warmups/samples; nonzero warmups/samples are unsupported")
            if workload["caseId"] not in {c["caseId"] for c in cases}:
                raise ValueError("Workload references an unknown case")
            if workload["operation"] != ("product-save" if feature == "PI" else "angle-read") or feature == "CV":
                raise ValueError("No real public CV performance endpoint is available")
            for field, low, high in [("vus", 1, 5), ("durationSeconds", 1, 30), ("p95Ms", 1, 10000)]:
                cs.numeric(workload[field], low, high, field)
            cs.numeric(workload["pauseSeconds"], 0.05, 2, "pauseSeconds", False)
            cs.numeric(workload["maxErrorRate"], 0, 1, "maxErrorRate", False)
        selected = [w for w in workloads if w["scenarioId"] == feature.lower() + "-" + profile]
        if feature != "CV" and len(selected) != 1:
            raise ValueError("Exactly one selected bounded workload required")
        if feature == "CV" and workloads:
            raise ValueError("CV performance must remain unavailable")
        return {"feature": feature, "profile": profile, "width": 1440, "height": 900,
                "suite": {"cases": cases, "scenarios": scenarios, "data": data, "workloads": selected}}
    finally:
        workbook.close()


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit("Use workbook.xlsx feature profile absolute-output.json")
    output = Path(sys.argv[4])
    if not output.is_absolute() or output.exists():
        raise SystemExit("A new absolute output is required")
    with output.open("x", encoding="utf-8") as stream:
        json.dump(export(sys.argv[1], sys.argv[2], sys.argv[3]), stream, ensure_ascii=False, indent=2)
