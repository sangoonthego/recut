"""Validate the companion Excel data and export one run-specific configuration."""
import hashlib
import json
import math
import re
import sys
from pathlib import Path
from openpyxl import load_workbook

CASE_IDS = [f"CS-{number:02}" for number in range(1, 16)]
HEADERS = {
    "Cases": ["caseId", "description", "preconditions", "procedure", "expectedResult", "type", "sourceRow"],
    "Scenarios": ["scenarioId", "caseId", "inputRef", "fixtureRef", "expectedStatus", "classification"],
    "Data": ["inputRef", "field", "type", "value"],
    "Workloads": ["scenarioId", "caseId", "operation", "warmups", "samples", "vus", "durationSeconds", "pauseSeconds", "p95Ms", "maxErrorRate"],
}


def records(workbook, name):
    sheet = workbook[name]
    sheet.reset_dimensions()
    iterator = sheet.iter_rows()
    header = [cell.value for cell in next(iterator, ())]
    while header and header[-1] is None:
        header.pop()
    if header != HEADERS[name]:
        raise ValueError(f"{name}: unexpected columns")
    for number, cells in enumerate(iterator, 2):
        if all(cell.value is None for cell in cells):
            continue
        if any(cell.data_type in ("f", "e") for cell in cells):
            raise ValueError(f"{name} row {number}: literal input values required")
        if any(cell.value is not None for cell in cells[len(header):]):
            raise ValueError(f"{name} row {number}: unexpected extra column")
        yield dict(zip(header, [cell.value for cell in cells], strict=False))


def numeric(value, low, high, label, integer=True):
    if type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high or integer and int(value) != value:
        raise ValueError(f"{label}: invalid bounded number")
    return int(value) if integer else value


def validate_value(value, rule, label):
    kind = rule["type"]
    if "enum" in rule and value not in rule["enum"]:
        raise ValueError(f"{label}: invalid enum")
    if kind == "object":
        if not isinstance(value, dict) or any(key not in value for key in rule.get("required", [])):
            raise ValueError(f"{label}: missing object fields")
        properties = rule.get("properties", {})
        if rule.get("additionalProperties") is False and set(value) - set(properties):
            raise ValueError(f"{label}: unknown object fields")
        for key, item in value.items():
            if key in properties:
                validate_value(item, properties[key], label + "." + key)
    elif kind == "array":
        if not isinstance(value, list) or not rule.get("minItems", 0) <= len(value) <= rule.get("maxItems", 10000):
            raise ValueError(f"{label}: invalid array")
        for item in value:
            validate_value(item, rule["items"], label)
    elif kind == "string":
        if not isinstance(value, str) or not rule.get("minLength", 0) <= len(value) <= rule.get("maxLength", 10000):
            raise ValueError(f"{label}: invalid string")
    elif kind == "integer":
        numeric(value, rule.get("minimum", -1000000), rule.get("maximum", 1000000), label)


def validate_payload(payload, schema):
    validate_value(payload, schema, "Payload")


def export(workbook_path):
    repo = Path(__file__).resolve().parents[3]
    schema = json.loads((repo / "contracts/schemas/foundation.json").read_text(encoding="utf-8"))["$defs"]["CreativeSetupInput"]
    workbook = load_workbook(workbook_path, read_only=True, data_only=False, keep_links=False)
    try:
        if set(workbook.sheetnames) != set(HEADERS):
            raise ValueError("Expected Cases, Scenarios, Data and Workloads sheets")
        cases = list(records(workbook, "Cases"))
        if sorted(case["caseId"] for case in cases) != CASE_IDS:
            raise ValueError("Need every CS-01 through CS-15 exactly once")
        for case in cases:
            if any(not isinstance(case[key], str) or not case[key].strip() for key in HEADERS["Cases"][:-1]):
                raise ValueError("Canonical case text is incomplete")
            if case["type"] not in ["FUNCTIONAL", "VALIDATION", "SECURITY", "RELIABILITY", "PERFORMANCE", "MIXED"]:
                raise ValueError("Unknown test classification")
        scenarios = list(records(workbook, "Scenarios"))
        if sorted(s["caseId"] for s in scenarios) != CASE_IDS or len({s["scenarioId"] for s in scenarios}) != 15:
            raise ValueError("One unique scenario per canonical case is required")
        data = {}
        allowed_groups = {"base", "edited", "tabA", "tabB", "fixture", "invalid", "limits", "security", "capabilities", "network", "metadata"}
        for row in records(workbook, "Data"):
            ref, key, kind, value = row.values()
            if ref not in allowed_groups or not isinstance(key, str) or key.lower() in {"token", "password", "authorization", "secret"}:
                raise ValueError("Unknown data reference or credential field")
            if key in data.setdefault(ref, {}):
                raise ValueError("Duplicate input field")
            if kind == "number":
                value = numeric(value, 0, 30000, key, False)
            elif kind == "json":
                value = json.loads(value)
            elif kind == "string" and value is None:
                value = ""
            elif kind != "string" or not isinstance(value, str):
                raise ValueError("Invalid literal input type")
            data[ref][key] = value
        if set(data) != allowed_groups:
            raise ValueError("Missing input reference")
        exact_fields = {
            "tabA": {"cta", "notes"}, "tabB": {"cta", "notes"},
            "fixture": {"name", "brand", "description", "angleIndex"},
            "invalid": {"enumValue", "durationBelow", "durationAbove", "omittedFields"},
            "limits": {"maxNotes", "oversizedNotes", "character"}, "security": {"injection", "script"},
            "capabilities": {"language", "voice", "platform", "aspectRatio"},
            "network": {"timeoutHoldMs", "timeoutWaitMs"}, "metadata": {"workbook", "sheet", "sha256"},
        }
        for ref, fields in exact_fields.items():
            if set(data[ref]) != fields:
                raise ValueError(f"{ref}: missing or unknown input fields")
        for key in ["name", "brand", "description"]:
            if not isinstance(data["fixture"][key], str) or not data["fixture"][key].strip():
                raise ValueError("Fixture text required")
        numeric(data["fixture"]["angleIndex"], 0, 2, "angleIndex")
        if not isinstance(data["limits"]["character"], str) or len(data["limits"]["character"]) != 1:
            raise ValueError("Boundary character must have length one")
        for ref in ["base", "edited"]:
            validate_payload(data[ref], schema)
            if set(data[ref]) != {"platform", "objective", "durationSeconds", "aspectRatio", "language", "tone", "cta", "notes"}:
                raise ValueError("UI/k6 payload input blocks support the eight scalar Setup fields only")
            if data[ref]["language"] != "vi" or data[ref]["durationSeconds"] not in [15, 30, 45] or data[ref]["tone"] not in ["Chuyên nghiệp", "Luxury", "Thân thiện", "Clinical", "Năng động", "Tối giản"]:
                raise ValueError("Input is not selectable in the current Setup UI; use a dedicated API capability scenario")
        for ref in ["tabA", "tabB"]:
            validate_payload({**data["base"], **data[ref]}, schema)
        capabilities = data["capabilities"]
        validate_payload({**data["base"], "platform": capabilities["platform"], "aspectRatio": capabilities["aspectRatio"]}, schema)
        validate_payload({**data["base"], "language": capabilities["language"], "voiceConfig": {"voice": capabilities["voice"]}}, schema)
        if data["limits"]["maxNotes"] != schema["properties"]["notes"]["maxLength"] or data["limits"]["oversizedNotes"] != data["limits"]["maxNotes"] + 1:
            raise ValueError("Notes boundary must match the frozen contract")
        if sorted(data["invalid"]["omittedFields"]) != sorted(schema["required"]):
            raise ValueError("Required-field cases must cover the frozen contract")
        if data["invalid"]["enumValue"] in schema["properties"]["platform"]["enum"] or data["invalid"]["durationBelow"] >= 5 or data["invalid"]["durationAbove"] <= 300:
            raise ValueError("Negative inputs must actually violate the contract")
        numeric(data["network"]["timeoutHoldMs"], 16000, 25000, "timeoutHoldMs")
        numeric(data["network"]["timeoutWaitMs"], data["network"]["timeoutHoldMs"], 30000, "timeoutWaitMs")
        for scenario in scenarios:
            if not re.fullmatch(r"[a-z][a-z0-9-]+", scenario["scenarioId"]) or scenario["inputRef"] not in data:
                raise ValueError("Invalid scenario reference")
            if scenario["classification"] not in ["valid", "invalid", "mixed", "unsupported"] or not scenario["fixtureRef"]:
                raise ValueError("Missing fixture or input classification")
            numeric(scenario["expectedStatus"], 200, 504, "expectedStatus")
            expected_status = {"CS-03": 422, "CS-06": 404, "CS-08": 422}.get(scenario["caseId"], 200)
            if scenario["expectedStatus"] != expected_status:
                raise ValueError("Scenario expected status must match the frozen operation")
            inputs = ["base", "base", "invalid", "edited", "base", "security", "edited", "limits", "capabilities", "capabilities", "base", "base", "base", "base", "tabA"]
            fixtures = ["approved-profile", "approved-profile", "saved-draft", "approved-setup", "approved-setup", "two-identities", "selected-angle", "saved-draft", "approved-profile", "approved-profile", "approved-profile", "approved-profile", "approved-profile", "saved-draft", "two-tabs"]
            index = CASE_IDS.index(scenario["caseId"])
            if scenario["inputRef"] != inputs[index] or scenario["fixtureRef"] != fixtures[index]:
                raise ValueError("Scenario binding is not implemented by the reviewed case procedure")
        workloads = list(records(workbook, "Workloads"))
        operations = {"initial-load", "reload", "browser-save", "api-save", "offline-recovery", "timeout-recovery", "concurrent-save"}
        if {w["operation"] for w in workloads} != operations or len(workloads) != len(operations):
            raise ValueError("Expected one bounded workload per supported performance operation")
        if len({w["scenarioId"] for w in workloads}) != len(workloads):
            raise ValueError("Duplicate performance scenario")
        for workload in workloads:
            if workload["caseId"] not in CASE_IDS:
                raise ValueError("Unknown performance case")
            operation_cases = {"initial-load": "CS-01", "reload": "CS-05", "browser-save": "CS-13", "api-save": "CS-13",
                "offline-recovery": "CS-14", "timeout-recovery": "CS-14", "concurrent-save": "CS-15"}
            if workload["caseId"] != operation_cases[workload["operation"]]:
                raise ValueError("Performance operation has a mismatched canonical case")
            for key, low, high, integer in [("warmups", 0, 5, True), ("samples", 1, 30, True), ("vus", 1, 3, True),
                ("durationSeconds", 1, 15, True), ("pauseSeconds", .1, 2, False), ("p95Ms", 1, 10000, True), ("maxErrorRate", 0, 1, False)]:
                if workload.get(key) is not None:
                    workload[key] = numeric(workload[key], low, high, key, integer)
            if workload["caseId"] != "CS-13" and workload.get("p95Ms") is not None:
                raise ValueError("No performance SLA is defined for this non-CS13 operation")
            if workload["operation"] != "api-save" and workload.get("samples") is None:
                raise ValueError("Measured sample count required")
            if workload["operation"] != "browser-save" and workload.get("warmups") != 0:
                raise ValueError("This operation has no explicit warmup implementation")
        browser = next(w for w in workloads if w["operation"] == "browser-save")
        api = next(w for w in workloads if w["operation"] == "api-save")
        for key in ["samples", "warmups", "p95Ms"]:
            if browser.get(key) is None:
                raise ValueError("Incomplete browser workload")
        for key in ["vus", "durationSeconds", "pauseSeconds", "p95Ms", "maxErrorRate"]:
            if api.get(key) is None:
                raise ValueError("Incomplete API workload")
        api_scenario = {"scenarioId": api["scenarioId"], "operation": "creative-setup-save", "requestRef": "base",
            "targetUrl": "http://127.0.0.1:4313", "expectedStatus": 200, "businessCaseId": "CS-13",
            **{key: api[key] for key in ["vus", "durationSeconds", "pauseSeconds", "p95Ms", "maxErrorRate"]}}
        browser_inputs = [f"{data['base']['cta']} {index + 1:02}".strip() for index in range(browser["warmups"] + browser["samples"])]
        for cta in browser_inputs:
            validate_payload({**data["base"], "cta": cta}, schema)
        return {"scenario": browser["scenarioId"], "businessCase": "CS-13", "warmups": browser["warmups"], "samples": browser["samples"],
            "expectedStatus": 200, "thresholdMs": browser["p95Ms"], "width": 1440, "height": 900, "browser": "chrome",
            "inputs": browser_inputs,
            "requests": {"base": data["base"]}, "scenarios": {api["scenarioId"]: api_scenario},
            "suite": {"cases": sorted(cases, key=lambda case: case["caseId"]), "scenarios": scenarios,
                "data": data, "workloads": [{k: v for k, v in w.items() if v is not None} for w in workloads]},
            "sourceWorkbookSha256": hashlib.sha256(Path(workbook_path).read_bytes()).hexdigest()}
    finally:
        workbook.close()


if __name__ == "__main__":
    try:
        config = export(Path(sys.argv[1]))
        with Path(sys.argv[2]).open("x", encoding="utf-8") as output:
            json.dump(config, output, ensure_ascii=False, indent=2)
    except (ValueError, KeyError, TypeError, OSError) as error:
        print(f"Excel data rejected: {error}", file=sys.stderr)
        sys.exit(2)
