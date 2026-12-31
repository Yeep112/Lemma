"""電腦版的小伺服器（lemma/server.py）和手機同步（lemma/phone.py）：誰進得來、拿得到什麼。"""
import http.client
import json
import os
import re
import unittest
from unittest import mock

from lemma import hub, paths, phone, server, tailnet
from lemma.store import Store
from tests.helpers import PNG, ROOT, book, card, pdf, rmtree, tmpdir


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tmpdir(self)
        p = mock.patch.object(paths, "save_settings", lambda data: None)
        p.start()
        self.addCleanup(p.stop)
        self.state = server.State(Store(self.dir, "pc-test").load(), {}, open_folder=lambda path: True)
        self.srv = server.serve(self.state, poll=0.05)
        self.addCleanup(lambda: (self.srv.shutdown(), self.srv.server_close()))
        self.port = self.srv.server_address[1]

    def ask(self, method, path, body=None, head=None, key=True, port=None, host=None):
        c = http.client.HTTPConnection("127.0.0.1", port or self.port, timeout=10)
        self.addCleanup(c.close)
        h = dict(head or {})
        if key:
            h["X-Lemma-Key"] = self.state.key
        if host:
            h["Host"] = host
        data = json.dumps(body).encode("utf-8") if isinstance(body, (dict, list)) else body
        c.request(method, path, body=data, headers=h)
        r = c.getresponse()
        raw = r.read()
        self.head = dict(r.getheaders())
        try:
            return r.status, json.loads(raw.decode("utf-8"))
        except ValueError:
            return r.status, raw


class ServerTest(Base):
    def test_nothing_without_the_key(self):
        self.state.store.put([card(1)])
        for m, p in (("GET", "/api/items"), ("GET", "/api/changes?rev=0"), ("GET", "/api/pic?id=pic000000001"), ("GET", "/api/book?id=" + "a" * 32), ("GET", "/api/space"), ("GET", "/api/phone"), ("GET", "/"),
                     ("POST", "/api/put"), ("POST", "/api/book"), ("POST", "/api/pic"), ("POST", "/api/phone"), ("POST", "/api/raise")):
            self.assertEqual(self.ask(m, p, {} if m == "POST" else None, key=False)[0], 403, p)
            self.assertEqual(self.ask(m, p, {} if m == "POST" else None, host="evil.example")[0], 403, p)
        self.assertEqual(self.ask("GET", "/api/items", head={"X-Lemma-Key": "wrong"}, key=False)[0], 403)
        self.assertEqual(self.ask("GET", "/", head={"Cookie": "lk=" + self.state.key}, key=False)[0], 200)

    def test_only_page_files_are_served(self):
        for name in ("/app.js", "/style.css", "/pdf.mjs", "/vendor/katex/fonts/KaTeX_Main-Regular.woff2", "/vendor/pdfjs/cmaps/UniGB-UCS2-H.bcmap", "/demo.pdf"):
            self.assertEqual(self.ask("GET", name, key=False)[0], 200, name)
        for name in ("/sw.js", "/worklog.md", "/../release.json", "/%2e%2e/lemma/app.py", "/..%5crelease.json", "/C:/x.js", "/vendor/_vendor.json", "/nope.js"):
            self.assertEqual(self.ask("GET", name)[0], 404, name)

    def test_put_and_read(self):
        code, got = self.ask("POST", "/api/put", {"items": [card(1, "甲"), {"junk": 1}]})
        self.assertEqual((code, got), (200, {"rev": 1, "applied": 1}))
        self.assertEqual(self.ask("GET", "/api/items")[1]["items"][0]["title"], "甲")
        self.assertEqual(self.ask("GET", "/api/changes?rev=1")[1]["items"], [])
        self.assertEqual(self.ask("GET", "/api/changes?rev=x")[1]["items"][0]["title"], "甲")
        for bad in ({"items": "x"}, {}, b"not json", b"[1]"):
            self.assertEqual(self.ask("POST", "/api/put", bad)[0], 400)

    def test_a_book_can_be_read_in_pieces(self):
        data = pdf(50000) + bytes(range(256))
        code, got = self.ask("POST", "/api/book", data)
        self.assertEqual(code, 200)
        url = "/api/book?id=" + got["id"]
        self.assertEqual(self.ask("GET", url)[1], data)
        self.assertEqual(self.head["Accept-Ranges"], "bytes")
        for rng, want in (("bytes=0-4", data[:5]), ("bytes=50000-", data[50000:]), ("bytes=-10", data[-10:]), ("bytes=50250-99999999", data[50250:])):
            self.assertEqual(self.ask("GET", url, head={"Range": rng}), (206, want), rng)
        self.assertEqual(self.head["Content-Range"], f"bytes 50250-{len(data) - 1}/{len(data)}")
        self.assertEqual(self.ask("GET", url, head={"Range": "bytes=999999-"})[0], 416)
        self.assertEqual(self.ask("GET", url, head={"Range": "items=1-2"})[0], 200)
        code, got = self.ask("POST", "/api/book", b"MZ" * 900)
        self.assertEqual(code, 400)
        self.assertIn("不是 PDF", got["say"])

    def test_pictures(self):
        self.assertEqual(self.ask("POST", "/api/pic", PNG, {"X-Lemma-Id": "pic000000001"})[0], 200)
        self.assertEqual(self.ask("GET", "/api/pic?id=pic000000001")[1], PNG)
        self.assertEqual(self.head["Content-Type"], "image/png")
        self.assertEqual(self.ask("POST", "/api/pic", b"<svg/>", {"X-Lemma-Id": "pic000000002"})[0], 400)
        self.assertEqual(self.ask("GET", "/api/pic?id=../x")[0], 404)

    def test_preferences_have_limits(self):
        self.assertEqual(self.ask("POST", "/api/prefs", {"k": "tone", "v": "mint"})[0], 200)
        for bad in ({"k": "../x", "v": "1"}, {"k": "tone", "v": 5}, {"k": "tone", "v": "x" * 201}):
            self.assertEqual(self.ask("POST", "/api/prefs", bad)[0], 400)
        for i in range(100):
            self.ask("POST", "/api/prefs", {"k": f"k{i}", "v": "1"})
        self.assertEqual(len(self.state.ui()), server.MAX_PREFS)

    def test_windows_come_and_go(self):
        self.ask("POST", "/api/alive", {"w": "a"})
        self.ask("POST", "/api/alive", {"w": "b"})
        self.ask("POST", "/api/bye", {"w": "a"})
        self.ask("POST", "/api/alive", {"w": "a"})                            # 晚一步才到的：不算還開著
        self.assertEqual(list(self.state.windows), ["b"])

    def test_hub_card_has_numbers_only(self):
        self.state.store.put([card(1, "祕密題目"), book(1, "祕密書名"), card(2, "x", solved="2036-01-01", rv=1)])
        path = hub.write_status(self.state.store, "2036-01-02")
        with open(path, encoding="utf-8") as f:
            text = f.read()
        self.assertNotIn("祕密", text)
        self.assertEqual([(i["label"], i["value"]) for i in json.loads(text)["items"]], [("今天複習", "1 題"), ("待解", "1 題"), ("解完", "1 題")])


class FolderTest(Base):
    """換資料夾（使用者 2026-12-31 兩次同意）。"""

    def setUp(self):
        super().setUp()
        self.saved = {}
        p = mock.patch.object(paths, "save_settings", lambda d: self.saved.update(d=dict(d)))
        p.start()
        self.addCleanup(p.stop)
        self.new = os.path.join(self.dir, "..", os.path.basename(self.dir) + "-new", "Lemma")
        self.addCleanup(rmtree, os.path.dirname(self.new))
        self.state.pick = lambda: self.new

    def do(self, what):
        return self.ask("POST", "/api/folder", {"do": what})[1]

    def test_moving(self):
        data = pdf(200000)
        bid = self.ask("POST", "/api/book", data)[1]["id"]
        self.state.store.put([dict(book(1), id=bid), card(1, "甲")])
        self.state.store.put_pic("pic000000001", PNG)
        self.assertIn("再選一次", self.do("move")["say"])                     # 沒有選過就不能搬
        look = self.do("pick")
        self.assertEqual((look["folder"], look["has"], look["bytes"]), (os.path.abspath(self.new), False, len(data) + len(PNG)))
        self.assertNotIn("data_dir", self.state.settings)                    # 只選了：還沒搬
        got = self.do("move")
        self.assertEqual((got["info"]["dataDir"], got["info"]["dataDirIsDefault"], self.saved["d"]["data_dir"]), (os.path.abspath(self.new), False, os.path.abspath(self.new)))
        self.assertEqual(self.ask("GET", "/api/book?id=" + bid)[1], data)
        self.ask("POST", "/api/put", {"items": [card(2, "搬完才加的")]})
        self.assertEqual({i["title"] for i in Store(self.new, "pc-test").load().all()}, {"書", "甲", "搬完才加的"})
        self.assertEqual({i["title"] for i in Store(self.dir, "pc-test").load().all()}, {"書", "甲"})      # 原本那一份還在，不再動它
        self.assertEqual(self.ask("GET", "/api/folder")[1], {})

    def test_two_computers_in_one_folder(self):
        other = Store(self.new, "pc-other").load()
        other.put([card(5, "另一台的")])
        self.assertTrue(self.do("pick")["has"])
        self.state.store.put([card(1, "這一台的")])
        self.do("move")
        self.assertEqual({i["title"] for i in self.state.store.all()}, {"這一台的", "另一台的"})
        rev = self.state.store.rev
        other.put([card(6, "另一台剛寫的")])
        self.assertEqual([i["title"] for i in self.ask("GET", f"/api/changes?rev={rev}")[1]["items"]], ["另一台剛寫的"])

    def test_places_that_are_refused(self):
        os.makedirs(self.new)
        with open(os.path.join(self.new, "是一個檔"), "w", encoding="utf-8"):
            pass
        for folder, why in ((os.path.join(ROOT, "docs"), "程式的資料夾"), (ROOT, "程式的資料夾"), (self.dir, "現在就是"), (os.path.join(self.dir, "books"), "裡面"), (os.path.join(self.new, "是一個檔", "x"), "不能")):
            self.state.store.put([card(1)])
            self.state.pick = lambda f=folder: f
            self.assertIn(why, self.do("pick").get("say", ""), folder)
            self.assertIn("再選一次", self.do("move")["say"])
        for answer, want in ((None, {"say": "跳不出選資料夾的視窗。"}), ("", {})):
            self.state.pick = lambda a=answer: a
            self.assertEqual(self.do("pick"), want)
        self.state.pick = lambda: self.new
        with mock.patch.object(server.shutil, "disk_usage", lambda p: mock.Mock(free=5)):
            self.assertIn("空間", self.do("pick")["say"])

    def test_a_failed_move_changes_nothing(self):
        self.state.store.put([card(1, "甲")])
        self.do("pick")
        with mock.patch.object(Store, "move_to", side_effect=OSError(28, "滿了")):
            self.assertIn("什麼都沒少", self.do("move")["say"])
        self.assertEqual((self.state.store.folder, self.state.moving), (self.dir, {}))

    def test_a_missing_folder_is_not_an_empty_shelf(self):
        self.state.missing = True
        self.state.settings["data_dir"] = self.new
        self.state.store = Store(self.new, "pc-test")
        for p in ("/api/put", "/api/book", "/api/pic"):
            self.assertEqual(self.ask("POST", p, {"items": [card(1)]})[0], 503)
        self.assertTrue(self.ask("GET", "/api/items")[1]["info"]["missing"])
        self.assertEqual((self.do("retry"), os.path.exists(self.new)), ({"ok": False}, False))      # 不會自己建一個空的
        Store(self.new, "pc-test").load().put([card(1, "找到了")])
        self.assertEqual((self.do("retry"), [i["title"] for i in self.state.store.all()]), ({"ok": True}, ["找到了"]))


class PhoneTest(Base):
    def setUp(self):
        super().setUp()
        self.now = [1000.0]

        class Net:
            on, asked = False, []

            def turn_on(self, port):
                self.on = True
                return {"url": "https://pc.example.ts.net:8445/"}

            def turn_off(self, port):
                self.on = False
                return True
        self.net = Net()
        env = mock.patch.dict(os.environ, {"LEMMA_PHONE_PORT": "0"})
        env.start()
        self.addCleanup(env.stop)
        self.ph = self.state.phone = phone.Phone(self.state, self.net, clock=lambda: self.now[0])
        self.addCleanup(self.ph.stop)

    def on(self):
        self.ask("POST", "/api/phone", {"do": "on"})
        self.pp = self.ph.port()

    def sync(self, path, body=None, token="", head=None, method="POST"):
        return self.ask(method, path, body, dict(head or {}, **({"X-Lemma-Phone": token} if token else {})), key=False, port=self.pp)

    def pair(self):
        code = self.ask("POST", "/api/phone", {"do": "code"})[1]["code"]
        self.now[0] += 5
        return self.sync("/sync/pair", {"code": code[:4] + " " + code[4:], "name": "測試手機"}, "pair")[1]["token"]

    def test_off_until_asked_and_nothing_without_pairing(self):
        self.assertIsNone(self.ph.srv)
        self.on()
        self.state.store.put([card(1), book(1)])
        self.assertEqual(self.sync("/app.js", method="GET")[0], 200)          # 畫面的檔：和公開網站一樣，裡面沒有資料
        code, html = self.sync("/", method="GET")
        self.assertIn(b'name="lemma-sync" content="1"', html)
        self.assertNotIn(self.state.key.encode(), html)
        for m, p in (("POST", "/sync/run"), ("POST", "/sync/have"), ("POST", "/sync/pic"), ("GET", "/sync/pic?id=pic000000001"), ("GET", "/sync/book?id=" + "a" * 32)):
            self.assertEqual(self.sync(p, {} if m == "POST" else None, "x" * 30, method=m)[0], 403, p)
        self.assertEqual(self.sync("/api/items", method="GET", head={"X-Lemma-Key": self.state.key})[0], 404)      # 電腦視窗用的，從這裡進不來
        self.assertEqual(self.ask("GET", "/app.js", key=False, port=self.pp, host="evil.example")[0], 403)

    def test_pairing_code_is_short_lived_and_cannot_be_guessed(self):
        self.on()
        self.ask("POST", "/api/phone", {"do": "code"})
        for i in range(5):
            self.now[0] += 2
            self.assertEqual(self.sync("/sync/pair", {"code": "00000000"}, "pair")[0], 400)
        self.assertEqual(self.ask("GET", "/api/phone")[1]["code"], "")
        code = self.ask("POST", "/api/phone", {"do": "code"})[1]["code"]
        self.now[0] += phone.CODE_TTL + 1
        self.assertEqual(self.sync("/sync/pair", {"code": code}, "pair")[0], 400)
        self.assertEqual(self.sync("/sync/pair", {"code": code})[0], 403)      # 沒帶自訂標頭（別的網頁）

    def test_syncing_both_ways(self):
        self.on()
        token = self.pair()
        self.assertNotIn(token, json.dumps(self.state.settings))              # 只存雜湊值
        self.state.store.put([card(1, "電腦的")])
        got = self.sync("/sync/run", {"epoch": "", "rev": 0, "items": [card(2, "手機的")]}, token)[1]
        self.assertTrue(got["full"])
        self.assertEqual({i["title"] for i in got["items"]}, {"電腦的", "手機的"})
        again = self.sync("/sync/run", {"epoch": got["epoch"], "rev": got["rev"], "items": []}, token)[1]
        self.assertEqual((again["full"], again["items"]), (False, []))
        self.assertEqual(self.sync("/sync/have", {"pics": ["pic000000001", "../x"]}, token)[1], {"missing": ["pic000000001"]})
        self.assertEqual(self.sync("/sync/pic", PNG, token, {"X-Lemma-Id": "pic000000001"})[0], 200)
        self.assertEqual(self.sync("/sync/pic?id=pic000000001", None, token, method="GET")[1], PNG)
        self.assertEqual(self.sync("/sync/run", {"items": "x"}, token)[0], 400)
        did = self.ask("GET", "/api/phone")[1]["devices"][0]["id"]
        self.ask("POST", "/api/phone", {"do": "remove", "id": did})
        self.assertEqual(self.sync("/sync/run", {"items": []}, token)[0], 403)

    def test_only_books_still_on_the_shelf(self):
        self.on()
        token, data = self.pair(), pdf(9000)
        bid = self.ask("POST", "/api/book", data)[1]["id"]
        self.assertEqual(self.sync("/sync/book?id=" + bid, None, token, method="GET")[0], 404)      # 檔案在，但不在書架上
        self.state.store.put([dict(book(1), id=bid)])
        self.assertEqual(self.sync("/sync/book?id=" + bid, None, token, method="GET")[1], data)

    def test_turning_it_off_really_closes_it(self):
        self.on()
        self.ask("POST", "/api/phone", {"do": "off"})
        self.assertFalse(self.net.on)
        with self.assertRaises(OSError):
            self.sync("/app.js", method="GET")

    def test_never_opens_to_the_whole_internet(self):
        with open(tailnet.__file__, encoding="utf-8") as f:
            self.assertIsNone(re.search(r"""["']funnel["']""", f.read()))
        self.assertEqual(tailnet.PORT, 8445)                                   # Tallomi 8443、Daybook 8444


if __name__ == "__main__":
    unittest.main()
