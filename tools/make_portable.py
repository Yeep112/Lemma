"""做 Windows 免安裝版：下載一個檔、解壓縮、雙擊就開，不用先裝 Python。

  python tools/make_portable.py [--out dist] [--python-zip 已經下載的檔]     做 dist/Lemma-Windows.zip
  python tools/make_portable.py --check dist/Lemma-Windows.zip            （Windows）解開來真的跑一次

做法：python.org 官方的「嵌入式」Python 原封不動放在 python/，旁邊是 Lemma 自己的檔。沒有打包成自己的 .exe：
官方的 python.exe 有 Python Software Foundation 的數位簽章，自己做的 .exe 沒有，反而容易被 Windows 擋下來。
下載的檔一定比對 SHA-256（換版本時 PYTHON 和 SHA256 一起改），雲端另外驗數位簽章（.github/workflows/）。
只有做安裝檔的時候（雲端）會連 python.org；Lemma 本身照舊不連任何網站。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PYTHON = "3.12.10"
SHA256 = "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3"
URL = f"https://www.python.org/ftp/python/{PYTHON}/python-{PYTHON}-embed-amd64.zip"
NAME = "Lemma-Windows.zip"
KEEP = ("lemma", "docs", "assets", "Lemma.pyw", "release.json", "yeep.json", "README.md", "LICENSE", "安裝捷徑.bat", "設定防火牆.bat", "tools/lock.py")
SKIP = ("docs/worklog.md",)
FIRST = """Lemma v{version}（Windows 免安裝版）

1. 把整個 Lemma 資料夾放到你想放的地方（例如 D:\\Lemma）。不要直接在壓縮檔裡面打開。
2. 雙擊 Lemma.bat。Windows 第一次可能會問要不要執行：按「其他資訊」→「仍要執行」。
3. 想要桌面圖示：雙擊「安裝捷徑.bat」。
4. 想讓 Windows 擋住 Lemma 往外的連線：雙擊「設定防火牆.bat」（只要一次，會問你是否允許）。

你的書和筆記存在 %LOCALAPPDATA%\\Lemma，不在這個資料夾裡，所以更新時整個資料夾換掉也不會不見。
不用了：刪掉這個資料夾就好；連書和筆記也要刪，再刪 %LOCALAPPDATA%\\Lemma。
裡面的 python 資料夾是 python.org 官方的 Python {python}，只給 Lemma 用，不會動到你電腦上別的 Python。
"""


def version(root=ROOT) -> str:
    return json.loads((Path(root) / "release.json").read_text(encoding="utf-8"))["version"]


def program_files(root=ROOT) -> list:
    """要放進去的檔（相對路徑、用 /）。測試、開發工具、收更新都不放。"""
    root, out = Path(root), []
    for name in KEEP:
        p = root / name
        for f in sorted(p.rglob("*")) if p.is_dir() else [p]:
            rel = f.relative_to(root).as_posix()
            if f.is_file() and "__pycache__" not in rel and rel not in SKIP:
                out.append(rel)
    return out


def fetch(url=URL, sha256=SHA256) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as r:
        return checked(r.read(), sha256)


def checked(data: bytes, sha256=SHA256) -> bytes:
    got = hashlib.sha256(data).hexdigest()
    if got != sha256:
        raise ValueError(f"下載的 Python 和預期的不一樣，不能用（SHA-256 {got}）")
    return data


def build(python_zip: bytes, out, root=ROOT) -> Path:
    """python_zip：嵌入式 Python 的內容。回傳做好的 zip。"""
    out, root = Path(out), Path(root)
    out.mkdir(parents=True, exist_ok=True)
    made, tmp = out / NAME, out / (NAME + ".tmp")
    base = out / "embed.tmp"
    base.write_bytes(python_zip)
    try:
        with zipfile.ZipFile(base) as src, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for info in src.infolist():
                data = src.read(info)
                if re.match(r"^python\d+\._pth$", info.filename):      # 嵌入式的 Python 只看這個檔列的位置：加上一層＝Lemma 的資料夾
                    data = data.rstrip() + b"\r\n..\r\n"
                z.writestr("Lemma/python/" + info.filename, data)
            for rel in program_files(root):
                z.write(root / rel, "Lemma/" + rel)
            z.write(root / "開啟 Lemma.bat", "Lemma/Lemma.bat")
            first = FIRST.format(version=version(root), python=PYTHON).replace("\n", "\r\n")
            z.writestr("Lemma/請先看這裡.txt", b"\xef\xbb\xbf" + first.encode("utf-8"))
        os.replace(tmp, made)
    finally:
        for p in (base, tmp):
            if p.exists():
                p.unlink()
    return made


def check(path) -> int:
    """（Windows）解到有空白和中文的資料夾，用裡面的 Python 跑自我檢查，再真的雙擊一次 Lemma.bat。"""
    tmp = Path(tempfile.mkdtemp(prefix="lemma-portable-"))
    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON")}
    home = tmp / "home"
    env.update(LEMMA_HOME=str(home), YEEPHUB_STATUS_DIR=str(tmp / "status"), YEEP_MSG_DIR=str(tmp / "inbox"), LEMMA_TAILSCALE="", LEMMA_RUN_VALUE="off",
               PATH=os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32"))          # 當作這台電腦沒有 Python
    pid = 0
    try:
        with zipfile.ZipFile(path) as z:
            z.extractall(tmp / "我的 軟體")
        app = tmp / "我的 軟體" / "Lemma"
        r = subprocess.run([str(app / "python" / "python.exe"), "-X", "utf8", "-m", "lemma", "--selftest"], cwd=str(app), env=env)
        if r.returncode:
            return 1
        subprocess.run(["cmd", "/c", str(app / "Lemma.bat")], cwd=str(tmp), env=env, timeout=60, stdin=subprocess.DEVNULL)
        end = time.time() + 40
        while time.time() < end and not (home / "run.json").exists():
            time.sleep(0.5)
        run = json.loads((home / "run.json").read_text(encoding="utf-8"))
        pid = run["pid"]
        req = urllib.request.Request(f"http://127.0.0.1:{run['port']}/api/ping", headers={"X-Lemma-Key": run["key"]})
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=10) as got:
            pong = json.loads(got.read().decode("utf-8"))
        print("✓ 雙擊 Lemma.bat 打得開：", pong)
        return 0 if pong.get("version") == version() else 1
    finally:
        if pid:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(2)
        shutil.rmtree(tmp, ignore_errors=True)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="做 Lemma 的 Windows 免安裝版")
    p.add_argument("--out", default="dist")
    p.add_argument("--python-zip")
    p.add_argument("--check")
    a = p.parse_args(argv)
    if a.check:
        return check(a.check)
    made = build(checked(Path(a.python_zip).read_bytes()) if a.python_zip else fetch(), a.out)
    print(f"✓ {made}（{made.stat().st_size / 1048576:.1f} MB，Lemma v{version()}，Python {PYTHON}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
