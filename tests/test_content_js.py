import subprocess
import unittest
from pathlib import Path


class ContentJsRegressionTest(unittest.TestCase):
    def test_composer_and_french_send_button_regression(self):
        root = Path(__file__).resolve().parents[1]
        result = subprocess.run(
            [
                "node",
                str(root / "tests" / "content_js_regression.js"),
                str(root / "browser-extension" / "content.js"),
            ],
            capture_output=True,
            text=True,
            timeout=15,
        )
        self.assertEqual(result.returncode, 0, result.stderr or result.stdout)


if __name__ == "__main__":
    unittest.main()
