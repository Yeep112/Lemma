"""電腦版的資料：書架、筆記、題目、複習存在一個資料夾裡。

    lemma-<這台的代號>.jsonl      這台電腦改過的項目，一行一個 JSON，只往後加
    books/<代號>.pdf              書的原檔；代號是內容的 SHA-256 前 32 碼，同一本放兩次也只存一份。程式不會自己刪
    pics/<代號>.png、.jpg          從書上框下來的圖、自己選的封面。內容寫了就不改

看到的 = 全部的行合起來：同一個 id 留最後改的那一版（u 大的；一樣大比 by）。刪除也是一行（x = 1）。
欄位的規則只寫在 docs/spec.js，畫面（docs/core.js）和這裡讀同一份；tests/test_store.py 拿同一組資料兩邊比。

  Store(folder, device).load()   讀檔
  put(items)                     合併，換上去的那幾項加到檔案後面；回傳換上去的
  since(rev) / all()             給畫面：第 rev 次以後變的、全部
  stats(today)                   今天要複習幾題、幾題待解（給 Yeep Hub 的卡片；只有數字）
  backup(store, folder)          每天第一次打開時抄一份（留最近幾份）

檔案壞了一行（斷電寫到一半）：那一行略過，其他照讀。只用標準函式庫；Python 3.9 可以跑。
"""
from __future__ import annotations

import datetime
import glob
import hashlib
import json
import math
import os
import re
import secrets
import shutil
import threading
import time

from . import ROOT

PREFIX, SUFFIX = "lemma-", ".jsonl"
PICS, BOOKS = "pics", "books"
MAX_PIC, MAX_BOOK, CHUNK = 8 * 1024 * 1024, 500 * 1024 * 1024, 1024 * 1024
MAX_BY, DAY_MS = 40, 86400000
_ID = re.compile(r"^[a-z0-9]{8,40}\Z")
_YMD = re.compile(r"^\d{4}-\d{2}-\d{2}\Z")
KINDS = {b"\x89PNG\r\n\x1a\n": ".png", b"\xff\xd8\xff": ".jpg"}


class Bad(ValueError):
    """這個檔不能收；訊息直接給使用者看。"""


def read_spec(root=ROOT) -> dict:
    with open(os.path.join(root, "docs", "spec.js"), encoding="utf-8") as f:
        text = f.read()
    return json.loads(text[text.index("= {") + 2:text.rindex("}") + 1])


SPEC = read_spec()
FORMAT = SPEC["format"]


def new_id() -> str:
    return secrets.token_hex(12)


def is_id(v) -> bool:
    return isinstance(v, str) and bool(_ID.match(v))


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _text(v, n) -> str:
    return v.replace("\x00", "")[:n] if isinstance(v, str) else ""


def _days(a, b) -> int:
    return (datetime.date(*map(int, b.split("-"))) - datetime.date(*map(int, a.split("-")))).days


def is_day(v) -> bool:
    if not (isinstance(v, str) and _YMD.match(v)):
        return False
    try:
        time.strptime(v, "%Y-%m-%d")
    except ValueError:
        return False
    return True


def _round(v, k):
    out = math.floor(v * k + 0.5) / k
    return int(out) if out == int(out) else out


def field(rule, v):
    """一個欄位照規則整理；不對、空的 → None（那個欄位就不留）。和 core.js 的 field 一樣。"""
    kind = rule[0]
    if kind == "s":
        return _text(v, rule[1]) or None
    if kind == "i":
        return int(v) if _num(v) and v == int(v) and rule[1] <= v <= rule[2] else None
    if kind == "f":
        if not (_num(v) and rule[1] <= v <= rule[2]):
            return None
        return _round(v, 10 ** (rule[3] if len(rule) > 3 else 4))
    if kind == "n":
        return v if _num(v) and abs(v) < 1e300 else None
    if kind == "lf":
        if not (isinstance(v, list) and 0 < len(v) <= rule[1] and all(_num(x) and rule[2] <= x <= rule[3] for x in v)):
            return None
        return [_round(x, 100000) for x in v]
    if kind == "b":
        return 1 if v is True or (_num(v) and v == 1) else None
    if kind == "d":
        return v if is_day(v) else None
    if kind == "id":
        return v if is_id(v) else None
    if kind == "e":
        return v if isinstance(v, str) and v in rule[1] else None
    if kind == "r":
        if not (isinstance(v, list) and len(v) == 4):
            return None
        got = [field(["f", 0, 1], x) for x in v]
        return got if None not in got and got[2] > 0 and got[3] > 0 else None
    if kind == "ls":
        got = [_text(x, rule[2]) for x in v] if isinstance(v, list) else []
        return [x for x in got if x.strip()][:rule[1]] or None
    if kind == "lo":
        got = []
        for one in v if isinstance(v, list) else []:
            row = {k: field(r, one.get(k)) for k, r in rule[2].items()} if isinstance(one, dict) else {}
            row = {k: x for k, x in row.items() if x is not None}
            if row:
                got.append(row)
        return got[:rule[1]] or None
    raise ValueError(kind)


def clean(raw):
    """檔案裡、畫面送來的一個項目 → 整理好的 dict；看不懂的回 None。"""
    if not isinstance(raw, dict):
        return None
    spec = SPEC["types"].get(raw.get("t")) if isinstance(raw.get("t"), str) else None
    u = raw.get("u")
    if not is_id(raw.get("id")) or spec is None or not (_num(u) and 0 < u < 1e15):
        return None
    c = raw.get("c")
    out = {"id": raw["id"], "t": raw["t"], "u": int(u), "c": int(c) if _num(c) and 0 < c < 1e15 else int(u), "by": _text(raw.get("by"), MAX_BY)}
    if raw.get("x"):
        out["x"] = 1
        return out
    for name, rule in spec["has"].items():
        got = field(rule, raw.get(name))
        if got is not None:
            out[name] = got
    return None if any(n not in out for n in spec["need"]) else out


def newer(a, b) -> bool:
    """a 該不該取代 b（b 可以是 None）。"""
    if b is None:
        return True
    return a["u"] > b["u"] if a["u"] != b["u"] else a["by"] > b["by"]


def ver(it) -> str:
    return f"{it['u']}|{it['by']}"


def merge(target, incoming, now_ms) -> list:
    """併進 target（id → 項目），回傳真的換上去的。時鐘快了一天以上的拉回現在。"""
    applied = []
    for raw in incoming or []:
        it = clean(raw)
        if it is None:
            continue
        if it["u"] > now_ms + DAY_MS:
            it["u"] = now_ms
        if newer(it, target.get(it["id"])):
            target[it["id"]] = it
            applied.append(it)
    return applied


SAME = ("title", "text", "tex", "my", "known", "assume", "steps", "ans", "anstex", "checks", "asks", "curves")


def words(it) -> str:
    """人寫的字（拿來看兩邊是不是真的改得不一樣）。"""
    return "" if it.get("x") or it["t"] != "card" else json.dumps([it.get(k) for k in SAME], ensure_ascii=False)


def spare_id(lost) -> str:
    return hashlib.sha256(f"{lost['id']}:{ver(lost)}".encode("utf-8")).hexdigest()[:20]


def spares(have, items, base, now_ms, device) -> list:
    """手機和電腦都從同一版改了同一張卡、字不一樣 → 沒被留下的那一版做成副本，字不會不見。
    base：手機上次看到電腦那邊是哪一版（id → "時間|誰改的"）；沒有就照平常合併。"""
    out = []
    for raw in items:
        new = clean(raw)
        cur = have.get(new["id"]) if new else None
        seen = base.get(new["id"]) if new else None
        if not cur or not isinstance(seen, str) or seen == ver(cur) or ver(new) == ver(cur):
            continue
        lost, kept = (cur, new) if newer(new, cur) else (new, cur)
        if not words(lost) or words(lost) == words(kept) or spare_id(lost) in have:
            continue
        one = dict(lost, id=spare_id(lost), of=lost["id"], u=now_ms, by=device, title=(lost.get("title") or "")[:180] + "（同時改的另一版）")
        out.append(one)
    return out


def read_lines(path) -> list:
    out = []
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            for line in f:
                try:
                    data = json.loads(line) if line.strip() else None
                except ValueError:
                    continue
                if isinstance(data, dict) and "id" in data:
                    out.append(data)
    except OSError:
        pass
    return out


def _dump(it) -> str:
    return json.dumps(it, ensure_ascii=False, separators=(",", ":")) + "\n"


def _sig(path):
    try:
        st = os.stat(path)
        return st.st_mtime_ns, st.st_size
    except OSError:
        return None


def _sync(f):
    f.flush()
    try:
        os.fsync(f.fileno())
    except OSError:
        pass


class Store:
    def __init__(self, folder, device, clock=time.time):
        self.folder, self.device, self.clock = str(folder), str(device), clock
        self.map, self.revs, self.rev = {}, {}, 0
        self.epoch = secrets.token_hex(6)            # 這一次打開的代號：換了，手機就知道 rev 要重新算
        self._lock = threading.RLock()
        self._seen = {}                              # 別台的檔上次讀到哪（大小、時間）：變了才重讀

    @property
    def own_path(self) -> str:
        return os.path.join(self.folder, PREFIX + self.device + SUFFIX)

    def _now(self) -> int:
        return int(self.clock() * 1000)

    def _take(self, items) -> list:
        applied = merge(self.map, items, self._now())
        if applied:
            self.rev += 1
            for it in applied:
                self.revs[it["id"]] = self.rev
        return applied

    def load(self):
        with self._lock:
            os.makedirs(self.folder, exist_ok=True)
            for path in sorted(glob.glob(os.path.join(glob.escape(self.folder), PREFIX + "*" + SUFFIX))):
                self._seen[path] = _sig(path)
                rows = read_lines(path)
                self._take(rows)
                if path == self.own_path and len(rows) > 2 * len(self.map) + 200:
                    self._compact()
            for left in glob.glob(os.path.join(glob.escape(self.folder), BOOKS, "in-*.tmp")):      # 上次放書放到一半就被關掉留下的
                try:
                    os.remove(left)
                except OSError:
                    pass
        return self

    def refresh(self) -> list:
        """資料夾放在會同步的地方、另一台電腦也在用：別台的檔變了就重讀。回傳因此變了的。"""
        out = []
        with self._lock:
            for path in glob.glob(os.path.join(glob.escape(self.folder), PREFIX + "*" + SUFFIX)):
                if path != self.own_path and _sig(path) != self._seen.get(path):
                    self._seen[path] = _sig(path)
                    out += self._take(read_lines(path))
        return out

    def files(self) -> list:
        """書和圖：[(資料夾, 檔名, 大小)]"""
        out = []
        for name in (BOOKS, PICS):
            try:
                with os.scandir(os.path.join(self.folder, name)) as rows:
                    out += [(name, e.name, e.stat().st_size) for e in rows if e.is_file() and not e.name.endswith(".tmp")]
            except OSError:
                pass
        return out

    def copy_files(self, folder, tell=lambda done: None):
        """換資料夾第一步：書和圖抄過去（已經有的跳過；寫到一半失敗不會留下半個檔）。"""
        done = 0
        for name, one, size in self.files():
            dst = os.path.join(folder, name, one)
            if not (os.path.isfile(dst) and os.path.getsize(dst) == size):
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                tmp = os.path.join(os.path.dirname(dst), "in-" + secrets.token_hex(6) + ".tmp")
                try:
                    shutil.copyfile(os.path.join(self.folder, name, one), tmp)
                    os.replace(tmp, dst)
                finally:
                    if os.path.exists(tmp):
                        os.remove(tmp)
            done += size
            tell(done)

    def move_to(self, folder) -> "Store":
        """第二步：紀錄寫到新的地方（那裡本來有的合在一起），回傳新的 Store。舊的資料夾不動；失敗就照舊用舊的。"""
        with self._lock:
            self.copy_files(folder)                           # 抄的時候剛好新增的
            new = Store(folder, self.device, self.clock).load()
            new.put(list(self.map.values()))
            return new

    def _compact(self):
        """同一項改了很多次：只留最後一版。寫好暫存檔再換名，寫到一半斷電也不會少東西。"""
        tmp = self.own_path + ".tmp"
        with open(tmp, "w", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps({"lemma": FORMAT, "device": self.device}) + "\n")
            for it in sorted(self.map.values(), key=lambda x: (x["u"], x["id"])):
                f.write(_dump(it))
            _sync(f)
        os.replace(tmp, self.own_path)

    def _append(self, items):
        os.makedirs(self.folder, exist_ok=True)
        path, head = self.own_path, ""
        if not os.path.exists(path):
            head = json.dumps({"lemma": FORMAT, "device": self.device}) + "\n"
        else:
            with open(path, "rb") as f:
                f.seek(0, os.SEEK_END)
                if f.tell():
                    f.seek(-1, os.SEEK_END)
                    head = "" if f.read(1) == b"\n" else "\n"      # 上次寫到一半斷掉：先補換行，新的才不會黏在壞掉的那行後面
        with open(path, "a", encoding="utf-8", newline="\n") as f:
            f.write(head + "".join(_dump(it) for it in items))
            _sync(f)

    def put(self, items) -> list:
        with self._lock:
            applied = self._take(items)
            if applied:
                self._append(applied)
            return applied

    def all(self) -> list:
        with self._lock:
            return list(self.map.values())

    def since(self, rev) -> list:
        with self._lock:
            return [self.map[i] for i, r in self.revs.items() if r > rev]

    def live(self, kind) -> list:
        return [it for it in self.all() if it["t"] == kind and not it.get("x")]

    def cram(self, exam, cards, revs, today) -> set:
        """為一場考試今天多排哪幾張（和 core.js 的 cram 一樣；tests/fixtures/parity.json 有同一組例子）。"""
        left = _days(today, exam["date"])
        if not 1 <= left <= 30:
            return set()
        weak, done = [], 0
        for i, c in cards.items():
            r = revs.get(i)
            if not c.get("rv") or not r or not r.get("s") or not r.get("last") or (exam.get("subjs") and c.get("subj", "ot") not in exam["subjs"]):
                continue
            done += r["last"] == today
            then = math.pow(1 + 19 / 81 * max(0, _days(r["last"], exam["date"])) / r["s"], -0.5)
            if r["due"] >= exam["date"] and then < 0.95:
                weak.append((then, c["c"], i))
        return {i for _, _, i in sorted(weak)[:max(0, math.ceil((len(weak) + done) / left) - done)]}

    def stats(self, today) -> dict:
        cards = {it["id"]: it for it in self.live("card")}
        revs = {r["card"]: r for r in self.live("rev") if r["id"] == "r" + r["card"]}
        due = {i for i, c in cards.items() if c.get("rv") and (i not in revs or revs[i]["due"] <= today)}
        for e in self.live("exam"):
            due |= self.cram(e, cards, revs, today)
        return {"due": len(due), "wait": sum(1 for c in cards.values() if c["kind"] == "q" and not c.get("steps") and not c.get("solved")),
                "solved": sum(1 for c in cards.values() if c.get("solved")), "books": len(self.live("book"))}

    # ------------------------------------------------------------ 圖
    def pic_path(self, pid) -> str:
        """圖在哪；代號不對、沒有這張 → ""（不會跑出 pics 資料夾）。"""
        for ext in (".png", ".jpg") if is_id(pid) else ():
            full = os.path.join(self.folder, PICS, pid + ext)
            if os.path.isfile(full):
                return full
        return ""

    def put_pic(self, pid, data: bytes) -> bool:
        ext = next((e for sig, e in KINDS.items() if data.startswith(sig)), "")
        if not is_id(pid) or not ext or len(data) > MAX_PIC:
            return False
        if self.pic_path(pid):
            return True
        folder = os.path.join(self.folder, PICS)
        os.makedirs(folder, exist_ok=True)
        full = os.path.join(folder, pid + ext)
        with open(full + ".tmp", "wb") as f:
            f.write(data)
        os.replace(full + ".tmp", full)
        return True

    # ------------------------------------------------------------ 書
    def book_path(self, bid) -> str:
        full = os.path.join(self.folder, BOOKS, bid + ".pdf") if is_id(bid) else ""
        return full if full and os.path.isfile(full) else ""

    def save_book(self, stream, size) -> dict:
        """收一本書（邊收邊存，不整個放進記憶體）→ {"id", "size", "same": 本來就有}。"""
        if size <= 0:
            raise Bad("這個檔是空的。")
        if size > MAX_BOOK:
            raise Bad("這個檔超過 500 MB，放不下。可以先把它拆成幾個部分。")
        folder = os.path.join(self.folder, BOOKS)
        os.makedirs(folder, exist_ok=True)
        tmp, digest, left, first = os.path.join(folder, "in-" + secrets.token_hex(6) + ".tmp"), hashlib.sha256(), size, b""
        try:
            with open(tmp, "wb") as f:
                while left:
                    part = stream.read(min(CHUNK, left))
                    if not part:
                        raise Bad("檔案傳到一半斷了，再放一次就好。")
                    if len(first) < 1024:
                        first += part[:1024]
                    digest.update(part)
                    f.write(part)
                    left -= len(part)
            if b"%PDF-" not in first[:1024]:
                raise Bad("這不是 PDF。目前只收 PDF 的書和論文。")
            bid = digest.hexdigest()[:32]
            same = bool(self.book_path(bid))
            if not same:
                os.replace(tmp, os.path.join(folder, bid + ".pdf"))
            return {"id": bid, "size": size, "same": same}
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)

    def drop_book(self, bid) -> bool:
        """刪掉書的原檔：只有這本已經從書架拿掉、而且使用者按了「連檔案一起刪」才會叫。"""
        it = self.map.get(bid)
        full = self.book_path(bid)
        if not full or (it and not it.get("x")):
            return False
        os.remove(full)
        return True

    def space(self) -> dict:
        rows = self.files()
        return {name: {"count": sum(1 for r in rows if r[0] == name), "bytes": sum(r[2] for r in rows if r[0] == name)} for name in (BOOKS, PICS)}


def backup(store, folder, keep=7, today=None) -> str:
    """每天第一次：把紀錄檔抄一份到 folder（書和圖不抄：內容不會變，也太大）。回傳抄到哪（沒抄 → ""）。"""
    src = store.own_path
    dst = os.path.join(folder, f"{PREFIX}{store.device}-{today or time.strftime('%Y%m%d')}{SUFFIX}")
    if not os.path.isfile(src) or os.path.exists(dst):
        return ""
    os.makedirs(folder, exist_ok=True)
    shutil.copyfile(src, dst)
    for old in sorted(glob.glob(os.path.join(glob.escape(str(folder)), f"{PREFIX}{store.device}-*{SUFFIX}")))[:-keep]:
        try:
            os.remove(old)
        except OSError:
            pass
    return dst
