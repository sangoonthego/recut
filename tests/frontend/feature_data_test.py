import importlib.util
import tempfile
import unittest
import hashlib
from pathlib import Path
from openpyxl import load_workbook

REPO = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("feature_export", REPO / "scripts/testing/features/export-data.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
profile_spec = importlib.util.spec_from_file_location("feature_profiles", REPO / "scripts/testing/features/profiles.py")
profiles = importlib.util.module_from_spec(profile_spec)
profile_spec.loader.exec_module(profiles)
FILES = {"PI": "Product_Information_Test_Data.xlsx", "CA": "Creative_Angle_Test_Data.xlsx", "CV": "Controlled_Variants_Test_Data.xlsx"}


class FeatureData(unittest.TestCase):
    def edit(self, feature, change):
        with tempfile.TemporaryDirectory(prefix="recut-feature-data-") as temp:
            source = REPO / "tests/fixtures/features" / FILES[feature]
            workbook = load_workbook(source, data_only=False, keep_links=False)
            change(workbook)
            target = Path(temp) / "copy.xlsx"
            workbook.save(target)
            workbook.close()
            return module.export(target, feature)

    def test_all15literal_cases_and3bounded_profiles(self):
        for feature, file in FILES.items():
            source = REPO / "tests/fixtures/features" / file
            for profile in ("smoke", "normal", "higher-load"):
                result = module.export(source, feature, profile)
                self.assertEqual(len(result["suite"]["cases"]), 15)
                if feature == "CV": self.assertEqual(result["suite"]["workloads"], [])
                else: self.assertLessEqual(result["suite"]["workloads"][0]["vus"], 5)

    def test_pi_value_change_reaches_payload(self):
        def change(w):
            for row in w["Data"]:
                if row[0].value == "base" and row[1].value == "name": row[3].value = "Changed workbook serum"
        result = self.edit("PI", change)
        self.assertEqual(result["suite"]["data"]["base"]["name"], "Changed workbook serum")

    def test_ca_selection_change_reaches_config(self):
        def change(w):
            for row in w["Data"]:
                if row[1].value == "selectionIndex": row[3].value = 2
        self.assertEqual(self.edit("CA", change)["suite"]["data"]["capabilities"]["selectionIndex"], 2)

    def test_duplicate_case(self):
        with self.assertRaises(ValueError): self.edit("PI", lambda w: w["Cases"].append([cell.value for cell in w["Cases"][2]]))

    def test_incomplete_case(self):
        with self.assertRaises(ValueError): self.edit("CA", lambda w: setattr(w["Cases"]["E2"], "value", None))

    def test_formula_input_rejected(self):
        with self.assertRaises(ValueError): self.edit("PI", lambda w: setattr(w["Data"]["D2"], "value", "=1+1"))

    def test_unknown_group(self):
        with self.assertRaises(ValueError): self.edit("PI", lambda w: setattr(w["Data"]["A2"], "value", "provider"))

    def test_credential_field(self):
        with self.assertRaises(ValueError): self.edit("PI", lambda w: setattr(w["Data"]["B2"], "value", "api_key"))

    def test_out_of_bounds_load(self):
        for field, value in [("G2", 100), ("H2", 3600), ("I2", 0), ("K2", -1)]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.edit("PI", lambda w: setattr(w["Workloads"][field], "value", value))

    def test_unknown_case_workload(self):
        with self.assertRaises(ValueError): self.edit("CA", lambda w: setattr(w["Workloads"]["B2"], "value", "CA-99"))

    def test_cv_has_no_substitute_workload(self):
        with self.assertRaises(ValueError): self.edit("CV", lambda w: w["Workloads"].append(["cv-smoke", "CV-01", "health", 0, 0, 1, 3, .2, 500, 0]))

    def test_unknown_profile(self):
        with self.assertRaises(ValueError): module.export(REPO / "tests/fixtures/features" / FILES["PI"], "PI", "unbounded")

    def test_invalid_selection(self):
        def change(w):
            for row in w["Data"]:
                if row[1].value == "selectionIndex": row[3].value = 3
        with self.assertRaises(ValueError): self.edit("CA", change)

    def test_unsupported_measured_warmups_and_samples(self):
        for field in ("D2", "E2"):
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.edit("PI", lambda w: setattr(w["Workloads"][field], "value", 1))

    def test_cs_extended_copy_preserves_original_and_all_other_cells(self):
        source = REPO / "tests/fixtures/creative-setup/Creative_Setup_Test_Data.xlsx"
        original = source.read_bytes()
        for profile, expected in [("normal", {"vus": 2, "durationSeconds": 10}), ("higher-load", {"vus": 3, "durationSeconds": 15})]:
            with self.subTest(profile=profile), tempfile.TemporaryDirectory(prefix="recut-cs-profile-") as temp:
                target = Path(temp) / "derived.xlsx"
                manifest = profiles.derive(source, profile, target)
                self.assertEqual(manifest["after"], expected)
                self.assertTrue(manifest["otherCellsPreserved"])
                self.assertEqual(manifest["sourceSha256"], hashlib.sha256(original).hexdigest())
                self.assertEqual(source.read_bytes(), original)
                config = profiles.cs.export(target)
                api = next(row for row in config["suite"]["workloads"] if row["operation"] == "api-save")
                self.assertEqual({field: api[field] for field in expected}, expected)

    def test_cs_profile_refuses_overwrite_and_unsupported_profile(self):
        source = REPO / "tests/fixtures/creative-setup/Creative_Setup_Test_Data.xlsx"
        with tempfile.TemporaryDirectory(prefix="recut-cs-profile-negative-") as temp:
            target = Path(temp) / "derived.xlsx"
            with self.assertRaises(ValueError): profiles.derive(source, "unbounded", target)
            target.write_bytes(b"existing evidence")
            with self.assertRaises(ValueError): profiles.derive(source, "normal", target)
            self.assertEqual(target.read_bytes(), b"existing evidence")

    def test_cs_profile_rejects_unimplemented_api_warmups(self):
        source = REPO / "tests/fixtures/creative-setup/Creative_Setup_Test_Data.xlsx"
        with tempfile.TemporaryDirectory(prefix="recut-cs-profile-warmup-") as temp:
            workbook = load_workbook(source, data_only=False, keep_links=False)
            for row in workbook["Workloads"]:
                if row[2].value == "api-save": row[3].value = 1
            copied = Path(temp) / "source.xlsx"
            workbook.save(copied); workbook.close()
            with self.assertRaises(ValueError): profiles.derive(copied, "normal", Path(temp) / "derived.xlsx")


if __name__ == "__main__":
    unittest.main()
