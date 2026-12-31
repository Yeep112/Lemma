"""測試共用的小工具。暫存資料夾一律用 tmpdir(self)：測試結束就刪（固定規則：測試用的暫存資料用完就刪）。"""
import os
import shutil
import stat
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREFIX = "lemma-test-"


def _writable(func, path, _exc):
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError:
        pass


def rmtree(path):
    """刪資料夾；Windows 上 .git 裡唯讀的檔也刪得掉。"""
    shutil.rmtree(path, onerror=_writable)


def tmpdir(case, name=""):
    path = tempfile.mkdtemp(prefix=PREFIX + (name + "-" if name else ""))
    case.addCleanup(rmtree, path)
    return path


def card(n, title="題目", u=1000, by="pc-test", **kw):
    it = {"id": f"card{n:012d}", "t": "card", "u": u, "c": u, "by": by, "kind": "q", "title": title}
    it.update(kw)
    return it


def book(n, title="書", u=1000, by="pc-test", **kw):
    it = {"id": f"book{n:028d}", "t": "book", "u": u, "c": u, "by": by, "title": title}
    it.update(kw)
    return it


PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 20
JPG = b"\xff\xd8\xff" + b"\0" * 20


def pdf(size=2000, mark=b"A"):
    return b"%PDF-1.5\n" + mark * (size - 9)
