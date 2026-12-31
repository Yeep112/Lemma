"""Windows 免安裝版（tools/make_portable.py）。這裡用假的 Python zip；真的那一份在雲端的 Windows 上做、真的打開。"""
import hashlib
import importlib.util
import io
import os
import unittest
import zipfile

from tests.helpers import ROOT, tmpdir

spec = importlib.util.spec_from_file_location("make_portable", os.path.join(ROOT, "tools", "make_portable.py"))
mp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mp)


def fake_python() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("pythonw.exe", b"MZ")
        z.writestr("python312._pth", "python312.zip\r\n.\r\n\r\n#import site\r\n")
    return buf.getvalue()


class PortableTest(unittest.TestCase):
    def setUp(self):
        self.out = tmpdir(self, "dist")
        self.zip = mp.build(fake_python(), self.out)

    def test_what_is_inside(self):
        with zipfile.ZipFile(self.zip) as z:
            names = z.namelist()
            self.assertTrue(all(n.startswith("Lemma/") for n in names))
            for want in ("Lemma/Lemma.bat", "Lemma/Lemma.pyw", "Lemma/python/pythonw.exe", "Lemma/lemma/app.py", "Lemma/lemma/yeep_core/netlock.py", "Lemma/docs/vendor/pdfjs/cmaps/UniGB-UCS2-H.bcmap", "Lemma/docs/index.html",
                         "Lemma/docs/demo.js", "Lemma/assets/lemma.ico", "Lemma/release.json", "Lemma/yeep.json", "Lemma/LICENSE", "Lemma/請先看這裡.txt"):
                self.assertIn(want, names)
            self.assertEqual([n for n in names if "/tools/" in n], ["Lemma/tools/lock.py"])      # 只有設定防火牆要用的
            for bad in ("tests", ".git", "收更新", "worklog", "CLAUDE", "__pycache__", ".jsonl"):
                self.assertFalse([n for n in names if bad in n], bad)
            self.assertEqual(z.read("Lemma/python/python312._pth").split(), [b"python312.zip", b".", b"#import", b"site", b".."])
            with open(os.path.join(ROOT, "開啟 Lemma.bat"), "rb") as f:
                self.assertEqual(z.read("Lemma/Lemma.bat"), f.read())
            self.assertIn("v" + mp.version(), z.read("Lemma/請先看這裡.txt").decode("utf-8-sig"))
        self.assertEqual(os.listdir(self.out), [mp.NAME])

    def test_the_download_is_checked(self):
        self.assertTrue(mp.URL.startswith("https://www.python.org/ftp/python/" + mp.PYTHON + "/"))
        self.assertRegex(mp.SHA256, r"^[0-9a-f]{64}$")
        with self.assertRaises(ValueError):
            mp.checked(b"something else")
        self.assertEqual(mp.checked(b"x", hashlib.sha256(b"x").hexdigest()), b"x")

    def test_bats_use_the_python_that_comes_along_first(self):
        for name in ("開啟 Lemma.bat", "安裝捷徑.bat", "設定防火牆.bat"):
            with open(os.path.join(ROOT, name), "rb") as f:
                raw = f.read()
            text = raw.decode("ascii")
            self.assertLess(text.index(r"%~dp0python\python"), text.index("where py"))
            self.assertIn(b"\r\n", raw)

    def test_release_is_only_made_after_publishing(self):
        with open(os.path.join(ROOT, ".github", "workflows", "release.yml"), encoding="utf-8") as f:
            text = f.read()
        self.assertRegex(text, r"branches: \[main\]")
        self.assertIn("if: github.ref == 'refs/heads/main'", text)
        self.assertIn(mp.NAME, text)
        with open(os.path.join(ROOT, "README.md"), encoding="utf-8") as f:
            self.assertIn("releases/latest/download/" + mp.NAME, f.read())


if __name__ == "__main__":
    unittest.main()
