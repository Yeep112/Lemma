"""電腦版的小伺服器：把 docs/ 的畫面和資料交給「這台電腦上 Lemma 自己的視窗」，別人連不到。

安全（和 Daybook 同一套）：
  ‧ 只聽 127.0.0.1。每次打開產生一組通行碼：開頁面要帶（網址的 k，之後存成 cookie），/api 每個請求都要帶 X-Lemma-Key 標頭；
    別的網頁加不了這個標頭，知道埠號也讀不到、改不了。
  ‧ 檢查 Host 一定是 127.0.0.1／localhost（擋 DNS rebinding）。
  ‧ 只給 docs/ 裡畫面用的幾種檔，不能用 ../ 讀別的檔；sw.js 不給（電腦版不留離線快取）。
  ‧ 這個程式自己不連任何網站；電腦上的路徑不會出現在回答裡（只有「資料放在哪」給自己的視窗看）。

  GET  /api/items               全部項目、第幾版（rev）、這台的代號、info
  GET  /api/changes?rev=N       第 N 次以後變的；Yeep Hub 有沒有要它去哪一頁
  POST /api/put {items}         存
  GET／POST /api/pic            框下來的圖（內容就是圖檔，代號在 X-Lemma-Id）
  GET／POST /api/book           書的原檔（可以只拿一段：幾百頁的書不用整本讀進來）
  POST /api/book-drop {id}      刪掉已經從書架拿掉的書的原檔（使用者按了才有）
  GET  /api/space               書和圖佔多少
  GET／POST /api/phone {do}     手機同步的設定（phone.py）
  POST /api/stay {on}           關掉視窗以後留在背景（手機隨時能同步）
  POST /api/prefs {k, v}        外觀這類偏好（settings.json 的 ui）
  GET／POST /api/folder {do}    換資料夾：pick 選、default 原本的位置、move 搬過去
  POST /api/ai-checked          Claude 剛放的解答，畫面算好的檢查結果（ai.py 在等）
  POST /api/open-folder         打開放資料的資料夾
  POST /api/alive、/api/bye     視窗還在、視窗要關了
  POST /api/raise               第二次點圖示：請已經開著的那一個把視窗叫出來
  GET／POST /api/ai {do}        Claude 連線的設定（ai.py）
  POST /ai/run                  Claude 的小程式（mcp.py）用的：金鑰是另外一把，只叫得到 ai.py 的工具
  GET  /api/ping
"""
from __future__ import annotations

import hmac
import json
import os
import re
import secrets
import shutil
import socketserver
import subprocess
import sys
import threading
import time
from html import escape
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

from . import ROOT, __version__, hub, lock, paths
from .store import CHUNK, MAX_BOOK, MAX_PIC, Bad, Store

DOCS = os.path.join(ROOT, "docs")
PLACEHOLDER, UI_PLACEHOLDER = "__LEMMA_PC__", "__LEMMA_UI__"
UI_KEY = re.compile(r"^[a-z][a-z0-9-]{0,23}\Z")
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".png": "image/png", ".woff": "font/woff", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json; charset=utf-8", ".pdf": "application/pdf",
         ".bcmap": "application/octet-stream", ".pfb": "application/octet-stream", ".ttf": "font/ttf"}
BLOCKED = ("sw.js",)
MAX_BODY, MAX_ITEMS, MAX_PREFS = 16 * 1024 * 1024, 20000, 60
LINGER_BYTES = 64 * 1024 * 1024
_RANGE = re.compile(r"^bytes=(\d{0,15})-(\d{0,15})\Z")


PICK_CODE = (
    "import sys, tkinter, tkinter.filedialog\n"
    "r = tkinter.Tk(); r.withdraw()\n"
    "try:\n    r.attributes('-topmost', True)\nexcept Exception:\n    pass\n"
    "p = tkinter.filedialog.askdirectory(title='選 Lemma 放資料的資料夾', mustexist=False, parent=r)\n"
    "open(sys.argv[1], 'w', encoding='utf-8').write(p or '')\n")
PICK_PS = ("Add-Type -AssemblyName System.Windows.Forms;"
           "$d = New-Object System.Windows.Forms.FolderBrowserDialog;"
           "$d.Description = 'Lemma'; $d.ShowNewFolderButton = $true;"
           "$o = New-Object System.Windows.Forms.Form; $o.TopMost = $true;"
           "$p = ''; if ($d.ShowDialog($o) -eq 'OK') { $p = $d.SelectedPath };"
           "[IO.File]::WriteAllText($env:LEMMA_PICK, $p)")


def pick_folder(timeout=900, code=PICK_CODE, ps=PICK_PS):
    """跳出選資料夾的視窗（另一個小程序跑，才不會卡住伺服器；沒有 tkinter 就用 Windows 自己的）。回傳路徑；取消 → ""；跳不出來 → None。
    結果寫在一個小檔裡再讀回來（用 pythonw 開的時候子程序沒有標準輸出可以用）。"""
    answer = os.path.join(paths.home(), "pick.tmp")
    try:
        os.makedirs(paths.home(), exist_ok=True)
        quiet = dict(stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL, timeout=timeout,
                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        r = subprocess.run([sys.executable, "-c", code, answer], **quiet)
        if r.returncode != 0 and sys.platform.startswith("win"):
            r = subprocess.run(["powershell", "-NoProfile", "-STA", "-Command", ps], env=dict(os.environ, LEMMA_PICK=answer), **quiet)
        if r.returncode != 0:
            return None
        with open(answer, encoding="utf-8") as f:
            return f.read().strip()
    except (OSError, subprocess.SubprocessError):
        return None
    finally:
        try:
            os.remove(answer)
        except OSError:
            pass


LOST = "找不到放書的資料夾，現在不能存。請看電腦上 Lemma 的畫面。"


class State:
    """伺服器和主程式共用的狀態。"""

    def __init__(self, store: Store, settings: dict, key=None, open_folder=None, pick=None):
        self.store, self.settings = store, settings
        self.key = key or secrets.token_urlsafe(24)
        self.started = time.time()
        self.last_alive = self.bye = 0.0
        self.gone, self.windows = {}, {}
        self.raise_window = False
        self.go = {}
        self.lock = threading.RLock()
        self.on_change = None                # 資料變了以後叫（寫 Yeep Hub 卡片的數字）
        self.on_focus = None                 # 視窗回到前面時叫，回傳 Yeep Hub 要它去哪（dict）
        self.phone = None                    # 手機同步（phone.Phone；app.py 接上）
        self.ai = None                       # Claude 的連線（ai.AI；app.py 接上）
        self.auto = None                     # 登入時自動啟動（autostart；app.py 接上）
        self.alone = False                   # 留在背景、沒有視窗開著
        self.open_folder = open_folder or open_folder_window
        self.pick = pick or pick_folder
        self.missing = False                 # 選的資料夾不見了：什麼都不能存（app.py 打開時看）
        self.chosen = ""                     # 剛選的資料夾：只搬得到這一個
        self.moving = {}                     # 搬到哪了 {"done", "total"}

    def info(self) -> dict:
        return {"version": __version__, "device": self.store.device, "dataDir": self.store.folder, "place": paths.place(self.store.folder),
                "lock": lock.status(), "hubTheme": hub.theme(), "phoneOn": bool(self.phone and self.phone.on), "ai": self.ai.mode if self.ai else "off",
                "canStay": bool(self.auto and self.auto.supported()), "stay": self.stay, "missing": self.missing,
                "dataDirIsDefault": _same_path(self.store.folder, paths.default_data_dir())}

    def ui(self) -> dict:
        """外觀這類偏好。電腦版每次打開的埠不一樣，瀏覽器會當成新的網站、記不住，所以存在 settings.json。"""
        got = self.settings.get("ui")
        return {k: v for k, v in got.items() if isinstance(k, str) and UI_KEY.match(k) and isinstance(v, str)} if isinstance(got, dict) else {}

    def set_ui(self, key, value) -> bool:
        if not (isinstance(key, str) and UI_KEY.match(key) and isinstance(value, str) and len(value) <= (40000 if key == "draft" else 200)):
            return False
        with self.lock:
            cur = self.ui()
            if key not in cur and len(cur) >= MAX_PREFS:
                return False
            cur[key] = value
            self.settings["ui"] = cur
            paths.save_settings(self.settings)
        return True

    @property
    def stay(self) -> bool:
        """關掉視窗以後留在背景：使用者打開了，而且手機同步開著（不然留著沒有用）。"""
        return bool(self.settings.get("stay")) and bool(self.phone and self.phone.on)

    def set_stay(self, on):
        with self.lock:
            self.settings["stay"] = bool(on)
            paths.save_settings(self.settings)
        self.sync_autostart()

    def sync_autostart(self):
        """要留在背景 → 登入 Windows 時自動打開（指令舊了就換新）；不用 → 拿掉。使用者在工作管理員關掉的是另一個記號，不會被打開。"""
        if self.auto is None or not self.auto.supported():
            return
        if not self.stay:
            self.auto.disable()
        elif self.auto.current() != self.auto.command():
            self.auto.enable()

    # ------------------------------------------------------------ 換資料夾（使用者 2026-12-31 兩次同意）
    def folder(self, what) -> dict:
        """pick 選一個、default 原本的位置：只看、還沒搬，畫面先說清楚。move：搬到剛剛那一個。retry、forget：資料夾不見了時。"""
        if what in ("pick", "default"):
            got = self.pick() if what == "pick" else paths.default_data_dir()
            if got is None:
                return {"say": "跳不出選資料夾的視窗。"}
            return self._look(os.path.abspath(os.path.expanduser(got))) if got else {}
        if what == "move":
            return self._move()
        if what == "retry" and self.missing and os.path.isdir(self.store.folder):
            self.store.load()
            self.missing = False
        if what == "forget" and self.missing:
            with self.lock:
                self.settings.pop("data_dir", None)
                paths.save_settings(self.settings)
                self.store = Store(paths.default_data_dir(), self.store.device).load()
                self.missing = False
        return {"ok": not self.missing}

    def _look(self, folder) -> dict:
        self.chosen = ""
        if _inside(folder, ROOT):
            return {"say": "不能放在 Lemma 程式的資料夾裡：更新時那裡面的東西會被換掉。請選別的。"}
        if _same_path(folder, self.store.folder):
            return {"say": "現在就是放在這裡。"}
        if _inside(folder, self.store.folder):
            return {"say": "這個資料夾在現在的資料夾裡面。請選外面的。"}
        try:
            os.makedirs(folder, exist_ok=True)
            probe = os.path.join(folder, ".lemma-write-test")
            with open(probe, "w", encoding="utf-8") as f:
                f.write("ok")
            os.remove(probe)
            free = shutil.disk_usage(folder).free
            has = any(n.startswith("lemma-") and n.endswith(".jsonl") for n in os.listdir(folder))
        except OSError as e:
            return {"say": f"這個資料夾不能寫入（{e.strerror or e}）。請選別的。"}
        size = sum(r[2] for r in self.store.files())
        if size * 1.02 + 10 * CHUNK > free:
            return {"say": "那裡的空間不夠放全部的書。"}
        self.chosen = folder
        return {"folder": folder, "place": paths.place(folder), "has": has, "bytes": size, "free": free}

    def _move(self) -> dict:
        folder, self.chosen = self.chosen, ""
        if not folder or self.moving or self.missing:
            return {"say": "請再選一次資料夾。"}
        self.moving = {"done": 0, "total": sum(r[2] for r in self.store.files())}
        try:
            self.store.copy_files(folder, lambda n: self.moving.update(done=n))      # 書很大：抄的時候照樣能用
            with self.lock:                                   # 換過去的那一下先不收新的
                self.store = self.store.move_to(folder)
                if _same_path(folder, paths.default_data_dir()):
                    self.settings.pop("data_dir", None)
                else:
                    self.settings["data_dir"] = folder
                paths.save_settings(self.settings)
        except OSError as e:
            return {"say": f"沒有搬成（{e.strerror or e}），還是用原本的資料夾，什麼都沒少。"}
        finally:
            self.moving = {}
        self.changed()
        return {"info": self.info(), "rev": self.store.rev}

    def changed(self):
        if self.on_change:
            try:
                self.on_change()
            except Exception:  # noqa: BLE001 — 給卡片看的，壞了不能影響存檔
                pass


def _same_path(a, b) -> bool:
    return os.path.normcase(os.path.abspath(a)) == os.path.normcase(os.path.abspath(b))


def _inside(a, b) -> bool:
    return (os.path.normcase(os.path.abspath(a)) + os.sep).startswith(os.path.normcase(os.path.abspath(b)) + os.sep)


def open_folder_window(path) -> bool:
    """用這台電腦平常的程式打開使用者自己的資料夾。"""
    try:
        os.makedirs(path, exist_ok=True)
        if sys.platform.startswith("win"):
            os.startfile(path)  # noqa: S606
        else:
            subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", path])
        return True
    except Exception:  # noqa: BLE001
        return False


class Handler(BaseHTTPRequestHandler):
    server_version = "Lemma"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    blocked = BLOCKED

    def log_message(self, *args):                       # 不印、不記：網址裡有通行碼
        pass

    @property
    def st(self) -> State:
        return self.server.state

    # -------------------------------------------------------- 回應
    def _head(self, code, ctype, size, extra=None):
        if code >= 400:
            self.close_connection = True                 # 被擋下來的請求可能還有沒讀的內容：這條連線不要再用
        self.send_response(code)
        if code >= 400:
            self.send_header("Connection", "close")
        for k, v in (("Content-Type", ctype), ("Content-Length", str(size)), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                     ("Referrer-Policy", "no-referrer"), ("Cross-Origin-Resource-Policy", "same-origin"), ("X-Frame-Options", "DENY"), *(extra or {}).items()):
            self.send_header(k, v)
        self.end_headers()

    def _send(self, code, body, ctype="text/plain; charset=utf-8", extra=None):
        body = body.encode("utf-8") if isinstance(body, str) else body
        self._head(code, ctype, len(body), extra)
        if self.command != "HEAD":
            self.wfile.write(body)
        if code >= 400:
            self._linger()

    def _linger(self):
        """上傳到一半就被拒絕：先說「我這邊講完了」，把剩下的讀掉（有上限、有時限）再關；不然 Windows 會把連線重設，對方連原因都收不到。"""
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except (ValueError, TypeError, AttributeError):
            n = 0
        if n <= 0 or self.command != "POST":
            return
        try:
            self.wfile.flush()
            self.connection.shutdown(1)
            self.connection.settimeout(0.3)
            got, end = 0, time.monotonic() + 3.0
            while got < LINGER_BYTES and time.monotonic() < end:
                part = self.connection.recv(65536)
                if not part:
                    break
                got += len(part)
        except OSError:
            pass

    def _json(self, data, code=200):
        self._send(code, json.dumps(data, ensure_ascii=False, separators=(",", ":")), "application/json; charset=utf-8")

    def _file(self, full, ctype):
        """一個檔的內容，邊讀邊送。認得 Range（只拿一段）：pdf.js 翻到哪一頁才讀那一頁的部分。"""
        try:
            f = open(full, "rb") if full else None
        except OSError:
            f = None
        if f is None:
            return self._json({"error": "none"}, 404)
        with f:
            size = os.fstat(f.fileno()).st_size
            first, last, code, extra = 0, size - 1, 200, {"Accept-Ranges": "bytes"}
            m = _RANGE.match(self.headers.get("Range", ""))
            if m and (m.group(1) or m.group(2)) and size:
                if m.group(1):
                    first, last = int(m.group(1)), min(int(m.group(2) or size - 1), size - 1)
                else:
                    first = max(0, size - int(m.group(2)))
                if first > last:
                    return self._send(416, "", extra={"Content-Range": f"bytes */{size}"})
                code, extra["Content-Range"] = 206, f"bytes {first}-{last}/{size}"
            left = max(0, last - first + 1)
            self._head(code, ctype, left, extra)
            if self.command == "HEAD":
                return None
            f.seek(first)
            while left:
                part = f.read(min(CHUNK, left))
                if not part:
                    self.close_connection = True             # 送到一半檔變短了：斷掉，收的人會當作沒拿完
                    break
                self.wfile.write(part)
                left -= len(part)
        return None

    # -------------------------------------------------------- 檢查
    def _host_ok(self) -> bool:
        port = self.server.server_address[1]
        return self.headers.get("Host", "") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def _same(self, given) -> bool:
        return isinstance(given, str) and hmac.compare_digest(given.encode("utf-8"), self.st.key.encode("utf-8"))

    def _key_ok(self) -> bool:
        return self._same(self.headers.get("X-Lemma-Key", ""))

    def _cookie_key(self) -> str:
        try:
            c = SimpleCookie(self.headers.get("Cookie", ""))
            return c["lk"].value if "lk" in c else ""
        except Exception:  # noqa: BLE001
            return ""

    # -------------------------------------------------------- GET
    def do_GET(self):  # noqa: N802
        if not self._host_ok():
            return self._send(403, "forbidden")
        url = urlsplit(self.path)
        path, query = unquote(url.path), parse_qs(url.query)
        if path.startswith("/api/"):
            return self._api_get(path, query)
        if path in ("/", "/index.html"):
            return self._index(query)
        return self._static(path)

    do_HEAD = do_GET  # noqa: N815

    def _index(self, query):
        if not self._same((query.get("k") or [""])[0] or self._cookie_key()):
            return self._send(403, "<!doctype html><meta charset=utf-8><title>Lemma</title><p>請從 Lemma 的圖示打開。這一頁不能直接用網址開。</p>", TYPES[".html"])
        try:
            with open(os.path.join(DOCS, "index.html"), encoding="utf-8") as f:
                html = f.read()
        except OSError:
            return self._send(500, "找不到 docs/index.html：Lemma 的資料夾不完整，請重新下載或更新。")
        html = html.replace(PLACEHOLDER, self.st.key).replace(UI_PLACEHOLDER, escape(json.dumps(self.st.ui(), ensure_ascii=False), quote=True))
        return self._send(200, html, TYPES[".html"], {"Set-Cookie": f"lk={self.st.key}; Path=/; HttpOnly; SameSite=Strict"})

    def _static(self, path):
        rel = path.lstrip("/")
        ext = os.path.splitext(rel)[1].lower()
        base = os.path.realpath(DOCS)
        if "\x00" in rel or "\\" in rel or ":" in rel or ext not in TYPES or rel in self.blocked:
            return self._send(404, "not found")
        full = os.path.realpath(os.path.join(base, rel))
        if not full.startswith(base + os.sep) or not os.path.isfile(full):
            return self._send(404, "not found")
        with open(full, "rb") as f:
            return self._send(200, f.read(), TYPES[ext])

    def _pic(self, pid):
        full = self.st.store.pic_path(pid)
        return self._file(full, "image/png" if full.endswith(".png") else "image/jpeg")

    def _api_get(self, path, query):
        if not self._key_ok():
            return self._json({"error": "key"}, 403)
        st, one = self.st, (query.get("id") or [""])[0]
        if path == "/api/items":
            st.last_alive = time.time()
            with st.lock:
                return self._json({"items": st.store.all(), "rev": st.store.rev, "device": st.store.device, "info": st.info()})
        if path == "/api/changes":
            rev = (query.get("rev") or ["0"])[0]
            st.last_alive = time.time()
            if not st.missing and not st.moving and st.store.refresh():      # 另一台電腦改的（同一個同步資料夾）
                st.changed()
            with st.lock:
                go, st.go = st.go, {}
                if st.on_focus:
                    try:
                        go = st.on_focus() or go
                    except Exception:  # noqa: BLE001
                        pass
                return self._json({"items": st.store.since(int(rev) if rev.isdigit() else 0), "rev": st.store.rev, "info": st.info(), "go": go or None})
        if path == "/api/pic":
            return self._pic(one)
        if path == "/api/book":
            return self._file(st.store.book_path(one), TYPES[".pdf"])
        if path == "/api/space":
            return self._json(st.store.space())
        if path == "/api/phone":
            return self._json(st.phone.info() if st.phone else {})
        if path == "/api/ai":
            return self._json(st.ai.info() if st.ai else {})
        if path == "/api/folder":
            return self._json(st.moving)
        if path == "/api/ping":
            return self._json({"app": "lemma", "version": __version__})
        return self._json({"error": "not found"}, 404)

    # -------------------------------------------------------- POST
    def _size(self) -> int:
        try:
            return int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return -1

    def _body(self, limit):
        """請求的 JSON（一定是 dict）；太大、看不懂 → 已經回了錯誤，回傳 None。"""
        n = self._size()
        if n < 0 or n > limit:
            return self._json({"error": "too large"}, 413)
        raw = self.rfile.read(n) if n else b""
        try:
            body = json.loads(raw.decode("utf-8")) if raw.strip() else {}
        except (ValueError, UnicodeDecodeError):
            body = None
        return body if isinstance(body, dict) else self._json({"error": "bad json"}, 400)

    def _take_book(self):
        n = self._size()
        if n > MAX_BOOK:
            return self._json({"error": "large", "say": "這個檔超過 500 MB，放不下。"}, 413)
        try:
            return self._json(self.st.store.save_book(self.rfile, n))
        except Bad as e:
            return self._json({"error": "book", "say": str(e)}, 400)
        except OSError as e:
            return self._json({"error": "disk", "say": f"存不進資料夾：{e.strerror or e}"}, 500)

    def _take_pic(self):
        n = self._size()
        if n <= 0 or n > MAX_PIC:
            return self._json({"error": "pic", "say": "這張圖太大了（一張最多 8 MB）。"}, 413)
        try:
            ok = self.st.store.put_pic(self.headers.get("X-Lemma-Id", ""), self.rfile.read(n))
        except OSError as e:
            return self._json({"error": "disk", "say": f"存不進資料夾：{e.strerror or e}"}, 500)
        return self._json({}) if ok else self._json({"error": "pic", "say": "這張圖讀不了（只收 PNG、JPEG）。"}, 400)

    def _ai(self):
        """Claude 那一頭：它的金鑰（ai.json）開不了 /api，畫面的通行碼也叫不動這裡。"""
        ai = self.st.ai
        if not (ai and ai.token and secrets.compare_digest(self.headers.get("X-Lemma-AI", "").encode("utf-8", "replace"), ai.token.encode("ascii"))):
            return self._json({"ok": False, "error": "key"}, 403)
        body = self._body(4 * 1024 * 1024)
        return None if body is None else self._json(ai.run(body))

    def do_POST(self):  # noqa: N802
        if not self._host_ok():
            return self._send(403, "forbidden")
        path, st = urlsplit(self.path).path, self.st
        if path == "/ai/run":
            return self._ai()
        if not self._key_ok():
            return self._json({"error": "key"}, 403)
        if st.missing and path in ("/api/book", "/api/pic", "/api/put", "/api/book-drop"):
            return self._json({"error": "missing", "say": LOST}, 503)
        if path == "/api/book":
            return self._take_book()
        if path == "/api/pic":
            return self._take_pic()
        body = self._body(MAX_BODY)
        if body is None:
            return None
        if path == "/api/put":
            items = body.get("items")
            if not isinstance(items, list) or len(items) > MAX_ITEMS:
                return self._json({"error": "items"}, 400)
            try:
                with st.lock:
                    applied, rev = st.store.put(items), st.store.rev
            except OSError as e:
                return self._json({"error": "disk", "say": f"寫不進資料夾：{e.strerror or e}"}, 500)
            if applied:
                st.changed()
            return self._json({"rev": rev, "applied": len(applied)})
        if path == "/api/prefs":
            return self._json({}) if st.set_ui(body.get("k"), body.get("v")) else self._json({"error": "prefs"}, 400)
        if path == "/api/book-drop":
            try:
                return self._json({"ok": st.store.drop_book(body.get("id"))})
            except OSError as e:
                return self._json({"error": "disk", "say": f"刪不掉：{e.strerror or e}"}, 500)
        if path == "/api/phone":
            got = st.phone.do(body.get("do"), body.get("id")) if st.phone else {}
            if body.get("do") in ("on", "off"):
                st.sync_autostart()
            return self._json(got)
        if path == "/api/folder":
            return self._json(st.folder(body.get("do")))
        if path == "/api/ai-checked":
            return self._json({"ok": bool(st.ai and st.ai.checked(body))})
        if path == "/api/stay":
            st.set_stay(body.get("on"))
            return self._json({"stay": st.stay})
        if path == "/api/ai":
            return self._json(st.ai.do(body.get("do"), body.get("mode")) if st.ai else {})
        if path == "/api/open-folder":
            return self._json({"ok": bool(st.open_folder(st.store.folder))})
        if path == "/api/raise":
            st.raise_window = True
            return self._json({})
        win = body.get("w")
        win = win[:24] if isinstance(win, str) and win else "w"
        if path == "/api/alive":
            with st.lock:
                if time.time() - st.gone.get(win, 0) >= 3:      # 和「要關了」同時送出、晚一步才處理到的：不算還開著
                    st.last_alive = time.time()
                    if len(st.windows) < 50 or win in st.windows:
                        st.windows[win] = st.last_alive
            return self._json({"rev": st.store.rev, "judge": st.ai.to_check() if st.ai else []})            # 手機剛同步進來的：畫面看到數字變大就來拿
        if path == "/api/bye":
            with st.lock:
                st.windows.pop(win, None)
                st.bye = time.time()
                st.gone = {win: st.bye}
            return self._json({})
        return self._json({"error": "not found"}, 404)


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        """不要查「127.0.0.1 叫什麼名字」：內建的做法會去問 DNS，有的電腦一問就卡半分鐘。"""
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = "127.0.0.1", self.server_address[1]

    def handle_error(self, request, client_address):     # 視窗關掉時連線斷掉是正常的：不印一大串
        pass


def serve(state: State, port=0, poll=0.5) -> ThreadingHTTPServer:
    """開始聽 127.0.0.1（port = 0：系統挑一個空的埠）。回傳伺服器；已經在背景跑了。"""
    srv = Server(("127.0.0.1", port), Handler)
    srv.state = state
    threading.Thread(target=srv.serve_forever, args=(poll,), name="lemma-server", daemon=True).start()
    return srv
