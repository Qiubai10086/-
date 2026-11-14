"""Post-build negative checks against the actual D4 pair; no phone or signing."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import zipfile

spec = importlib.util.spec_from_file_location("package_check", "scripts/check-android-test-package.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)
AAPT = Path(".local/tools/android-sdk/build-tools/36.0.0/aapt2.exe")
CLEAN = Path(".local/artifacts/android-preflight/s4-final-unsigned.apk")
TEST = Path(".local/artifacts/android-preflight/s4-test-unsigned.apk")

class PackageBoundaryTest(unittest.TestCase):
    def test_actual_pair_has_expected_flags_assets_and_dex(self):
        self.assertTrue(check.check_apk(CLEAN, False, AAPT)["passed"])
        self.assertTrue(check.check_apk(TEST, True, AAPT)["passed"])

    def test_test_apk_cannot_pass_as_clean(self):
        with self.assertRaisesRegex(ValueError, "S4_TEST_TOOLS"):
            check.check_apk(TEST, False, AAPT)

    def test_clean_apk_cannot_pass_as_fixture(self):
        with self.assertRaisesRegex(ValueError, "S4_TEST_TOOLS"):
            check.check_apk(CLEAN, True, AAPT)

    def test_clean_flag_does_not_hide_a_leaked_test_asset(self):
        with tempfile.TemporaryDirectory(dir=".local/tmp", prefix="d4-apk-check-") as folder:
            path = Path(folder) / "leaked-test-asset.apk"
            with zipfile.ZipFile(CLEAN) as source, zipfile.ZipFile(path, "w") as target:
                for entry in source.infolist():
                    target.writestr(entry, source.read(entry))
                target.writestr("assets/public/leftover-test.mjs", "globalThis.__s4={};")
            with self.assertRaisesRegex(ValueError, "leaked"):
                check.check_apk(path, False, AAPT)

    def test_manifest_debuggable_is_rejected_even_with_clean_flag(self):
        result = SimpleNamespace(stdout=f"package: name='{check.PACKAGE}'\napplication-debuggable\n")
        with patch.object(check.subprocess, "run", return_value=result):
            with self.assertRaisesRegex(ValueError, "debuggable"):
                check.check_apk(CLEAN, False, AAPT)

if __name__ == "__main__":
    unittest.main()
