"""Focused reader regressions, with no workbook writes."""
import copy
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("creative_setup_data", ROOT / "scripts/testing/creative-setup/export-data.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
SOURCE = ROOT / "tests/fixtures/creative-setup/Creative_Setup_Test_Data.xlsx"


class Sheet:
    def __init__(self, rows):
        self.rows = rows

    def reset_dimensions(self):
        pass

    def iter_rows(self):
        return iter(self.rows)


class Workbook(dict):
    @property
    def sheetnames(self):
        return list(self)

    def close(self):
        pass


class ExportTests(unittest.TestCase):
    def setUp(self):
        source = load_workbook(SOURCE, read_only=True, data_only=False)
        self.book = Workbook({sheet.title: Sheet([[SimpleNamespace(value=cell.value, data_type=cell.data_type)
            for cell in row] for row in sheet.iter_rows()]) for sheet in source})
        source.close()

    def export(self):
        with patch.object(module, "load_workbook", return_value=self.book):
            return module.export(SOURCE)

    def test_real_excel_parsing_and_all_ids(self):
        data = module.export(SOURCE)
        self.assertEqual([case["caseId"] for case in data["suite"]["cases"]], module.CASE_IDS)
        self.assertEqual(len(data["inputs"]), data["warmups"] + data["samples"])

    def test_formula_rejection(self):
        self.book["Data"].rows[1][3].data_type = "f"
        with self.assertRaisesRegex(ValueError, "literal"):
            self.export()

    def test_missing_and_duplicate_case_ids(self):
        self.book["Cases"].rows[-1][0].value = "CS-01"
        with self.assertRaisesRegex(ValueError, "exactly once"):
            self.export()

    def test_unknown_reference(self):
        self.book["Scenarios"].rows[1][2].value = "missing"
        with self.assertRaisesRegex(ValueError, "reference"):
            self.export()

    def test_known_but_unexecuted_input_reference(self):
        self.book["Scenarios"].rows[2][2].value = "edited"
        with self.assertRaisesRegex(ValueError, "binding"):
            self.export()

    def test_operation_case_mismatch(self):
        self.book["Workloads"].rows[1][1].value = "CS-05"
        with self.assertRaisesRegex(ValueError, "mismatched"):
            self.export()

    def test_derived_browser_cta_length(self):
        for row in self.book["Data"].rows:
            if row[0].value == "base" and row[1].value == "cta":
                row[3].value = "x" * 200
        with self.assertRaisesRegex(ValueError, "string"):
            self.export()

    def test_structured_contract_validation(self):
        schema = json.loads((ROOT / "contracts/schemas/foundation.json").read_text(encoding="utf-8"))["$defs"]["CreativeSetupInput"]
        base = module.export(SOURCE)["requests"]["base"]
        for patch_value in [{"creativeConstraints": "invalid"}, {"creativeConstraints": [42]},
            {"claimSafetyConstraints": [""]}, {"voiceConfig": "invalid"}]:
            with self.subTest(patch_value=patch_value), self.assertRaises(ValueError):
                module.validate_payload({**base, **patch_value}, schema)
        module.validate_payload({**base, "creativeConstraints": ["Valid"], "voiceConfig": {"voice": "arbitrary"}}, schema)

    def test_structured_benchmark_fields_rejected_explicitly(self):
        self.book["Data"].rows.append([SimpleNamespace(value=value, data_type="s") for value in ["base", "voiceConfig", "json", '{"voice":"a"}']])
        with self.assertRaisesRegex(ValueError, "scalar"):
            self.export()

    def test_invalid_valid_payload_enum(self):
        self.book["Data"].rows[1][3].value = "invalid-platform"
        with self.assertRaisesRegex(ValueError, "enum"):
            self.export()

    def test_capability_enums_are_validated_before_browser_selection(self):
        invalid = module.export(SOURCE)["suite"]["data"]["invalid"]["enumValue"]
        original = copy.deepcopy(self.book)
        for field in ["platform", "aspectRatio"]:
            with self.subTest(field=field):
                self.book = copy.deepcopy(original)
                for row in self.book["Data"].rows:
                    if row[0].value == "capabilities" and row[1].value == field:
                        row[3].value = invalid
                with self.assertRaisesRegex(ValueError, "enum"):
                    self.export()

    def test_duplicate_data_key(self):
        self.book["Data"].rows.append(copy.deepcopy(self.book["Data"].rows[1]))
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            self.export()

    def test_out_of_bounds_workload(self):
        self.book["Workloads"].rows[3][4].value = 10000
        with self.assertRaisesRegex(ValueError, "bounded"):
            self.export()


if __name__ == "__main__":
    unittest.main()
