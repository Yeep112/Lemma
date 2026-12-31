"""資料（lemma/store.py）：整理、合併、存檔、圖、書、備份。和畫面（docs/core.js）用同一組例子比。"""
import io
import json
import os
import unittest

from lemma import store as S
from tests.helpers import JPG, PNG, ROOT, book, card, pdf, tmpdir


class RulesTest(unittest.TestCase):
    def test_same_rules_as_the_page(self):
        with open(os.path.join(ROOT, "tests", "fixtures", "parity.json"), encoding="utf-8") as f:
            p = json.load(f)
        for i, x in enumerate(p["clean"]):
            self.assertEqual(S.clean(x["raw"]), x["want"], i)
        got = {}
        for step in p["merge"]["steps"]:
            S.merge(got, step, p["merge"]["now"])
        self.assertEqual(sorted(got.values(), key=lambda it: it["id"]), p["merge"]["want"])

    def test_same_number_of_reviews_as_the_page(self):
        """Yeep Hub 卡片上的「今天複習幾題」和畫面排的一樣（考試多排的也算）。"""
        with open(os.path.join(ROOT, "tests", "fixtures", "parity.json"), encoding="utf-8") as f:
            for q in json.load(f)["queue"]:
                s = S.Store("nowhere", "pc-test", clock=lambda: 4e9)
                S.merge(s.map, q["items"], 4e12)
                self.assertEqual(s.stats(q["today"])["due"], len(q["want"]), q["today"])

    def test_two_devices_changed_the_same_card(self):
        have = {card(1)["id"]: S.clean(card(1, "電腦改的", u=50, by="pc", text="甲"))}
        mine = card(1, "手機改的", u=60, by="ph", text="乙")
        both = S.spares(have, [mine], {mine["id"]: "10|pc"}, 99, "pc")
        self.assertEqual([(x["of"], x["text"], x["u"]) for x in both], [(mine["id"], "甲", 99)])
        self.assertIn("同時改的另一版", both[0]["title"])
        self.assertEqual(S.spares(have, [mine], {mine["id"]: "50|pc"}, 99, "pc"), [])                      # 手機是從最新的改的：不是同時改
        self.assertEqual(S.spares(have, [dict(mine, title="電腦改的", text="甲", rv=1)], {mine["id"]: "10|pc"}, 99, "pc"), [])      # 字一樣，不用多一份


class StoreTest(unittest.TestCase):
    def setUp(self):
        self.dir = tmpdir(self)
        self.s = S.Store(self.dir, "pc-test").load()

    def again(self):
        return S.Store(self.dir, "pc-test").load()

    def test_save_and_read_back(self):
        self.assertEqual(len(self.s.put([card(1), book(1), {"id": "x"}])), 2)
        self.s.put([card(1, "改過", u=2000)])
        self.assertEqual(self.s.put([card(1, "舊的", u=1500)]), [])
        self.assertEqual({it["title"] for it in self.again().all()}, {"改過", "書"})
        self.assertEqual([it["title"] for it in self.s.since(1)], ["改過"])

    def test_a_half_written_line_costs_only_that_line(self):
        self.s.put([card(1)])
        with open(self.s.own_path, "ab") as f:
            f.write(b'{"id": "card0000')
        s = self.again()
        s.put([card(2)])
        self.assertEqual(len(self.again().all()), 2)

    def test_long_files_are_tidied_without_losing_anything(self):
        for u in range(1, 260):
            self.s.put([card(1, f"第 {u} 版", u=u)])
        self.s.put([card(2)])
        s = self.again()
        with open(s.own_path, encoding="utf-8") as f:
            self.assertEqual(sum(1 for _ in f), 3)
        self.assertEqual({it["title"] for it in self.again().all()}, {"第 259 版", "題目"})

    def test_pictures(self):
        self.assertTrue(self.s.put_pic("pic000000001", PNG))
        self.assertTrue(self.s.put_pic("pic000000002", JPG))
        self.assertTrue(self.s.pic_path("pic000000001").endswith(".png"))
        self.assertTrue(self.s.put_pic("pic000000001", JPG))                 # 已經有的不動
        with open(self.s.pic_path("pic000000001"), "rb") as f:
            self.assertEqual(f.read(), PNG)
        for pid, data in (("../../evil0", PNG), ("pic000000003", b"<svg>"), ("pic000000003", PNG + b"0" * S.MAX_PIC), (None, PNG)):
            self.assertFalse(self.s.put_pic(pid, data))
        self.assertEqual(self.s.pic_path("../lemma-pc"), "")

    def test_books(self):
        data = pdf(300000)
        got = self.s.save_book(io.BytesIO(data), len(data))
        self.assertEqual((len(got["id"]), got["same"]), (32, False))
        self.assertTrue(self.s.save_book(io.BytesIO(data), len(data))["same"])
        with open(self.s.book_path(got["id"]), "rb") as f:
            self.assertEqual(f.read(), data)
        for raw, size in ((b"MZ not a pdf" * 200, 2400), (b"", 0), (data[:1000], 5000), (data, S.MAX_BOOK + 1)):
            with self.assertRaises(S.Bad):
                self.s.save_book(io.BytesIO(raw), size)
        self.assertEqual(os.listdir(os.path.join(self.dir, "books")), [got["id"] + ".pdf"])          # 沒收成的不留下
        with open(os.path.join(self.dir, "books", "in-abc.tmp"), "wb") as f:                        # 放到一半被關掉的：下次打開清掉
            f.write(b"x")
        self.again()
        self.assertEqual(os.listdir(os.path.join(self.dir, "books")), [got["id"] + ".pdf"])
        self.s.put([dict(book(1), id=got["id"])])
        self.assertFalse(self.s.drop_book(got["id"]))                                               # 還在書架上：不能刪
        self.s.put([{"id": got["id"], "t": "book", "u": 9000, "by": "pc-test", "x": 1}])
        self.assertTrue(self.s.drop_book(got["id"]))
        self.assertFalse(self.s.drop_book("../../x"))

    def test_numbers_for_the_card(self):
        day = "2036-01-02"
        self.s.put([book(1), card(1), card(2, solved=day, rv=1), card(3, steps=[{"say": "a"}]), card(4, kind="eq", rv=1), card(5, rv=1, solved=day), card(6, x=1),
                    {"id": "r" + card(2)["id"], "t": "rev", "u": 5, "by": "p", "card": card(2)["id"], "due": day}, {"id": "r" + card(5)["id"], "t": "rev", "u": 5, "by": "p", "card": card(5)["id"], "due": "2036-02-01"}])
        self.assertEqual(self.s.stats(day), {"due": 2, "wait": 1, "solved": 2, "books": 1})

    def test_daily_backup_keeps_the_last_few(self):
        out = os.path.join(self.dir, "backup")
        self.assertEqual(S.backup(self.s, out), "")                          # 還沒有東西
        self.s.put([card(1)])
        for d in range(10, 20):
            self.assertTrue(S.backup(self.s, out, today=f"203601{d}"))
        self.assertEqual(S.backup(self.s, out, today="20360119"), "")
        self.assertEqual(len(os.listdir(out)), 7)


if __name__ == "__main__":
    unittest.main()
