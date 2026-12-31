"""Claude 的連線（lemma/ai.py、lemma/mcp.py）：給得出去的只有使用者同意的那幾樣。

做法：把記號放進每一個不該出去的地方，再拿每一個工具、配上每一張卡的代號都叫一遍，記號一個都不能出現。加了新工具會自動一起測。
"""
import json
import os
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock

from lemma import ai, mcp, paths
from tests.helpers import PNG, ROOT, book, card, pdf
from tests.test_server import Base

GOOD = {"assumptions": ["只跟 x 有關"], "steps": [{"say": "通解", "tex": "$$B=C e^{-x/L}$$", "source": "London 方程式"}, {"say": "代入邊界"}], "answer_tex": "B_0e^{-x/L}", "answer_expr": "B0*exp(-x/L)",
        "checks": ["邊界：B0*exp(-0/L) = B0"], "known": ["B(0)=B0"]}
SOLVED = dict(GOOD, question="超導體佔滿 $x>0$，求 $B(x)$。", subject="sc", title="半無限超導體", followups=[{"question": "為什麼不發散？", "answer": "不然能量無限大"}])


class AIBase(Base):
    mode = "all"

    def setUp(self):
        super().setUp()
        home = mock.patch.dict(os.environ, {"LEMMA_HOME": os.path.join(self.dir, "home"), "YEEP_CLAUDE_CONFIG": os.path.join(self.dir, "claude.json")})
        home.start()
        self.addCleanup(home.stop)
        self.ai = self.state.ai = ai.AI(self.state)
        self.ai.port = self.port
        self.addCleanup(self.ai.stop)
        self.ai.do("mode", self.mode)

    def tool(self, name, **args):
        return mcp.call(name, args)

    def text(self, got):
        return "\n".join(c.get("text", "") for c in got["content"])

    def row(self, got):
        return json.loads(got["content"][-1]["text"])

    def cards(self):
        return [c for c in self.state.store.all() if c["t"] == "card"]


class PrivacyTest(AIBase):
    def fill(self):
        """每一種不能給的都放一個記號（祕密…）；圖的內容也各不相同。"""
        st = self.state.store
        self.bid = st.save_book(__import__("io").BytesIO(pdf(3000, b"S")), 3000)["id"]
        self.pics = {}
        for n in range(1, 10):
            self.pics[n] = PNG + bytes([n]) * 9
            st.put_pic(f"pic{n:09d}", self.pics[n])
        st.put([dict(book(1, "可以看的書名", author="祕密作者"), id=self.bid), book(2, "祕密書名：沒有題目的那一本"),
                card(1, "", text="題目一", book=self.bid, page=12, pic="pic000000001", my="祕密我的答案", assume=["祕密我改過的假設"], more=[{"page": 13, "pic": "pic000000009"}]),
                card(2, "祕密解過的題目", text="祕密", steps=[{"say": "祕密步驟"}], solved="2036-01-01", pic="pic000000002", my="祕密", ai=1),
                card(3, "祕密解題中", steps=[{"say": "祕密步驟"}], pic="pic000000003", asks=[{"q": "祕密追問"}]),
                card(4, "祕密沒勾的筆記", kind="note", text="祕密", pic="pic000000004", book="book" + "0" * 27 + "2"), card(5, "勾了的筆記", kind="note", text="可以看", ai=1, pic="pic000000005", my="祕密", xname="祕密", curves=[{"name": "祕密曲線", "p": [0.1, 0.2]}]),
                card(6, "祕密沒勾的公式", kind="eq", tex="祕密", pic="pic000000006"), card(7, "甲式", kind="eq", tex="a=b", pic="pic000000007"), card(8, "勾了、沒有 LaTeX", kind="eq", ai=1, pic="pic000000008"),
                card(9, "推導題", to=card(7)["id"], **{"from": card(8)["id"]}), card(10, "祕密刪掉的", x=1), card(11, "祕密另一版", of=card(1)["id"], text="祕密"),
                {"id": "subj00000001", "t": "subj", "u": 5, "by": "p", "name": "祕密科目"}, {"id": "exam00000001", "t": "exam", "u": 5, "by": "p", "name": "祕密考試", "date": "2036-01-01"},
                {"id": "topic0000001", "t": "topic", "u": 5, "by": "p", "name": "祕密主題"}])
        self.state.settings["ui"] = {"face": "祕密偏好"}
        self.state.settings["phone"] = {"devices": [{"name": "祕密手機"}]}

    def everything(self):
        out = []
        for t in ai.TOOLS:
            for n in range(0, 13):
                out.append((t["name"], n, self.tool(t["name"], **({"id": card(n)["id"]} if n else {}))))
            for odd in (self.bid, "subj00000001", "../../settings", None, 5, ["x"], {"a": 1}):
                out.append((t["name"], odd, self.tool(t["name"], id=odd)))
        return out

    def test_only_what_the_user_agreed_to(self):
        self.fill()
        ok_pics = {1, 5, 7, 8, 9}
        import base64
        seen = set()
        for name, n, got in self.everything():
            raw = json.dumps(got, ensure_ascii=False)
            for bad in ("祕密", self.dir, "settings.json", self.bid, self.state.key, "jsonl", "Daybook", "Tallomi"):
                self.assertNotIn(bad, raw, (name, n))
            for c in got["content"]:
                if c["type"] == "image":
                    which = [k for k, v in self.pics.items() if v == base64.b64decode(c["data"])]
                    self.assertTrue(which and which[0] in ok_pics, (name, n, which))
                    seen.add(which[0])
        self.assertEqual(seen, ok_pics)                          # 該給的真的有給
        q = self.row(self.tool("list_questions"))["questions"]
        self.assertEqual(q, [{"id": card(1)["id"], "question": "題目一", "book": "可以看的書名", "page": 12}, {"id": card(9)["id"], "question": "推導題"}])
        self.assertEqual([x["title"] for x in self.row(self.tool("list_notes"))["notes"]], ["勾了的筆記", "勾了、沒有 LaTeX"])
        # 不能分辨「沒有」和「不給看」
        self.assertEqual(self.text(self.tool("get_question", id=card(2)["id"])), self.text(self.tool("get_question", id="nothing00000")))
        self.assertEqual(self.text(self.tool("get_picture", id=card(4)["id"])), self.text(self.tool("get_picture", id="nothing00000")))

    def test_receive_only_shows_nothing_at_all(self):
        self.fill()
        self.ai.do("mode", "in")
        for name, n, got in self.everything():
            tool = next(t for t in ai.TOOLS if t["name"] == name)
            self.assertTrue(got["isError"], (name, n))            # 沒有內容的存不進去；其他的一律不行
            if not tool.get("open"):
                self.assertIn("只收解好的題目", self.text(got))
        self.assertNotIn("可以看", json.dumps([g for _, _, g in self.everything()], ensure_ascii=False).replace("改成也可以看", ""))
        self.assertFalse(self.tool("save_solution", **SOLVED)["isError"])

    def test_the_two_keys_do_not_open_each_other(self):
        self.fill()
        run = {"op": "call", "tool": "list_questions"}
        self.assertEqual(self.ask("POST", "/ai/run", run, {"X-Lemma-AI": self.ai.token}, key=False)[0], 200)
        for head, key in (({}, False), ({"X-Lemma-AI": "x"}, False), ({}, True), ({"X-Lemma-AI": self.state.key}, True)):
            self.assertEqual(self.ask("POST", "/ai/run", run, head, key=key)[0], 403)
        self.assertEqual(self.ask("POST", "/ai/run", run, {"X-Lemma-AI": self.ai.token}, key=False, host="evil.example")[0], 403)
        for p in ("/api/items", "/api/ai", "/api/book?id=" + self.bid, "/"):
            self.assertEqual(self.ask("GET", p, head={"X-Lemma-Key": self.ai.token, "X-Lemma-AI": self.ai.token, "Cookie": "lk=" + self.ai.token}, key=False)[0], 403, p)
        self.assertEqual(self.ask("GET", "/ai/run", head={"X-Lemma-AI": self.ai.token}, key=False)[0], 404)

    def test_the_log_shows_what_was_read_but_keeps_no_titles(self):
        self.fill()
        self.tool("get_question", id=card(1)["id"])
        got = self.ask("GET", "/api/ai")[1]
        self.assertEqual([(r["do"], r.get("id")) for r in got["log"]], [("get_question", card(1)["id"])])
        self.assertNotIn("題目一", json.dumps(self.state.settings["ai"], ensure_ascii=False))
        for _ in range(ai.LOG_KEEP + 9):
            self.tool("list_notes")
        self.assertEqual(len(self.ask("GET", "/api/ai")[1]["log"]), ai.LOG_KEEP)
        self.assertEqual(self.ask("POST", "/api/ai", {"do": "forget"})[1]["log"], [])


class WriteTest(AIBase):
    def test_answering_a_waiting_question(self):
        self.state.store.put([card(1, text="求 B", my="我的", rv=1)])
        got = self.tool("submit_answer", id=card(1)["id"], **GOOD)
        self.assertFalse(got["isError"], got)
        c = self.state.store.map[card(1)["id"]]
        self.assertEqual((c["steps"][0], c["ans"], c["assume"], c["my"], c["by_ai"]), ({"say": "通解", "tex": "B=C e^{-x/L}", "src": "London 方程式"}, "B0*exp(-x/L)", ["只跟 x 有關"], "我的", 1))
        self.assertFalse(c.get("ok") or c.get("solved"))                     # 假設要使用者看；解完要使用者說
        for again in range(ai.MAX_AGAIN):                                    # 它剛放的、使用者還沒動過：檢查沒過可以重交幾次
            self.assertFalse(self.tool("submit_answer", id=card(1)["id"], **GOOD)["isError"], again)
        self.assertTrue(self.tool("submit_answer", id=card(1)["id"], **GOOD)["isError"])
        self.state.store.put([card(4, text="w")])
        self.tool("submit_answer", id=card(4)["id"], **GOOD)
        now = self.state.store.map[card(4)["id"]]
        self.assertTrue(self.state.store.put([dict(now, u=now["u"] + 1, ok=1)]))
        self.assertTrue(self.tool("submit_answer", id=card(4)["id"], **GOOD)["isError"])      # 使用者看過假設了：不能再蓋掉
        self.state.store.put([card(2, text="x")])
        for bad in ({}, {"steps": []}, {"steps": "x"}, {"steps": [{}, 5]}):
            self.assertTrue(self.tool("submit_answer", id=card(2)["id"], **bad)["isError"])
        self.assertNotIn("steps", self.state.store.map[card(2)["id"]])

    def test_it_hears_which_of_its_own_checks_failed(self):
        """使用者 2026-12-31 兩次同意：只有它剛放的那一題、它自己寫的那幾條。"""
        self.state.store.put([card(1, text="求 B", my="祕密"), card(2, text="別題")])
        self.assertIn("還沒算", self.text(self.tool("submit_answer", id=card(2)["id"], **GOOD)))      # 沒有視窗開著：老實說還沒算
        self.state.windows["w"] = 1

        def page():
            for _ in range(200):
                got = self.ask("POST", "/api/alive", {"w": "w"})[1]["judge"]
                if got:
                    break
                time.sleep(0.02)
            seen.append(got)
            row = {"check": got[0]["checks"][0], "result": "bad", "why": "左邊 1、右邊 2"}
            for body in ({"id": card(2)["id"], "u": got[0]["u"], "rows": [row]}, {"id": card(1)["id"], "u": 5, "rows": [row]}, {"id": card(1)["id"], "u": got[0]["u"], "rows": "x"}, {"id": ["x"]}):
                self.assertFalse(self.ask("POST", "/api/ai-checked", body)[1]["ok"])
            seen.append(self.ask("POST", "/api/ai-checked", {"id": card(1)["id"], "u": got[0]["u"], "rows": [dict(row, secret="祕密"), {"result": "祕密"}, 5]})[1])
        seen = []
        t = threading.Thread(target=page)
        t.start()
        got = self.row(self.tool("submit_answer", id=card(1)["id"], **GOOD))
        t.join()
        self.assertEqual([(x["id"], x["checks"]) for x in seen[0]], [(card(1)["id"], GOOD["checks"])])
        self.assertEqual((seen[1], got["checks"]), ({"ok": True}, [{"check": GOOD["checks"][0], "result": "bad", "why": "左邊 1、右邊 2"}]))
        self.assertIn("再交一次", got["say"])
        self.assertEqual(self.ai.to_check(), [])
        with mock.patch.object(ai, "JUDGE_S", 0.05):
            self.assertIn("還沒有算出來", self.text(self.tool("submit_answer", id=card(1)["id"], **GOOD)))
        self.assertEqual(self.ask("POST", "/api/ai-checked", {"id": card(1)["id"]}, key=False)[0], 403)

    def test_edited_assumptions_only_when_asked_to_solve_again(self):
        self.state.store.put([card(1, text="a", assume=["我改的"]), card(2, text="b", assume=["我改的"], redo=1)])
        self.assertNotIn("我改的", self.text(self.tool("get_question", id=card(1)["id"])))
        self.assertIn('"assumptions_from_user": ["我改的"]', self.text(self.tool("get_question", id=card(2)["id"])))
        self.tool("submit_answer", id=card(2)["id"], **GOOD)
        self.assertNotIn("redo", self.state.store.map[card(2)["id"]])

    def test_a_solution_from_any_conversation(self):
        self.state.store.put([book(1, "Introduction to Superconductivity")])
        got = self.row(self.tool("save_solution", source_book="introduction to superconductivity", page=8, **SOLVED))
        c = self.state.store.map[got["id"]]
        self.assertEqual((c["kind"], c["subj"], c["title"], c["chat"], c["book"], c["page"], c["asks"]), ("q", "sc", "半無限超導體", 1, book(1)["id"], 8, [{"q": "為什麼不發散？", "a": "不然能量無限大"}]))
        self.assertNotIn("src", c)
        self.assertFalse(c.get("solved") or c.get("ok"))
        self.assertEqual(self.row(self.tool("save_solution", **SOLVED))["id"], got["id"])            # 重試、存兩次：還是一題
        self.assertEqual(len(self.cards()), 1)
        self.assertTrue(self.state.store.put([dict(self.state.store.map[got["id"]], u=self.state.store.map[got["id"]]["u"] + 1, ok=1, my="我的")]))
        self.tool("save_solution", **dict(SOLVED, id=got["id"], followups=[{"question": "a", "answer": "b"}, {"question": "c", "answer": "d"}]))
        c = self.state.store.map[got["id"]]
        self.assertEqual((len(c["asks"]), c["ok"], c["my"], c["book"]), (2, 1, "我的", book(1)["id"]))      # 補充：他看過的假設、寫的答案還在
        self.tool("save_solution", **dict(SOLVED, id=got["id"], assumptions=["換了"]))
        self.assertNotIn("ok", self.state.store.map[got["id"]])                                      # 假設換了：要再看一次

    def test_it_cannot_touch_anything_else(self):
        mine = [card(1, "我的題目", text="x", steps=[{"say": "我的"}], solved="2036-01-01"), card(2, "我的筆記", kind="note", text="y", ai=1), card(3, "待解", text="z"), card(4, "刪掉的", x=1)]
        self.state.store.put(mine)
        done = self.row(self.tool("save_solution", **SOLVED))["id"]
        self.assertTrue(self.state.store.put([dict(self.state.store.map[done], u=self.state.store.map[done]["u"] + 1, solved="2036-01-02")]))
        before = {k: v for k, v in self.state.store.map.items()}
        for i in [m["id"] for m in mine] + [done]:
            self.assertFalse(self.tool("save_solution", **dict(SOLVED, id=i, question="換掉它"))["isError"])
            self.assertFalse(self.tool("add_note", id=i, title="換掉", text="換掉")["isError"])
        for k, v in before.items():
            self.assertEqual(self.state.store.map[k], v)

    def test_notes_and_formulas(self):
        self.state.store.put([card(1, "式", kind="eq", ai=1, subj="sc"), card(2, "式", kind="eq", ai=1, tex="a=b"), card(3, "沒勾", kind="eq")])
        self.assertFalse(self.tool("submit_tex", id=card(1)["id"], tex="$$x=1$$")["isError"])
        self.assertEqual(self.state.store.map[card(1)["id"]]["tex"], "x=1")
        for i in (1, 2, 3):
            self.assertTrue(self.tool("submit_tex", id=card(i)["id"], tex="y")["isError"])
        got = self.row(self.tool("add_note", title="統整", text="$a$ 和 $b$", id=card(1)["id"]))
        self.assertEqual({k: self.state.store.map[got["id"]].get(k) for k in ("kind", "subj", "by_ai", "ai")}, {"kind": "note", "subj": "sc", "by_ai": 1, "ai": None})
        self.assertTrue(self.tool("add_note", title="空的", text=" ")["isError"])

    def test_there_is_a_limit(self):
        self.ai.writes = ai.MAX_WRITES
        self.assertIn("太多", self.text(self.tool("add_note", title="a", text="b")))


class SwitchTest(AIBase):
    mode = "off"

    def test_off_by_default_and_off_means_nothing_is_there(self):
        self.assertEqual(ai.AI(self.state).mode, "off")
        self.assertFalse(os.path.exists(ai.info_path()) or os.path.exists(ai.inbox()))
        for t in ai.TOOLS:
            self.assertIn("打開 Lemma", self.text(self.tool(t["name"], **SOLVED)))
        self.assertEqual(self.ask("POST", "/ai/run", {"op": "list"}, {"X-Lemma-AI": ""}, key=False)[0], 403)
        self.ask("POST", "/api/ai", {"do": "mode", "mode": "nope"})
        self.assertEqual(self.ai.mode, "off")

    def test_saved_while_lemma_is_closed(self):
        self.ask("POST", "/api/ai", {"do": "mode", "mode": "in"})
        self.ai.stop()                                           # Lemma 關掉
        first = self.row(self.tool("save_solution", **SOLVED))
        self.assertIn("收件夾", first["say"])
        self.assertEqual(self.row(self.tool("save_solution", **dict(SOLVED, id=first["id"], title="改過的名字")))["id"], first["id"])
        self.tool("add_note", title="筆記", text="內容")
        self.assertIn("打開 Lemma", self.text(self.tool("list_questions")))      # 要看的：沒開就是沒有
        with open(os.path.join(ai.inbox(), "zz-broken.json"), "w", encoding="utf-8") as f:
            f.write("{")
        with open(os.path.join(ai.inbox(), "zz-other.json"), "w", encoding="utf-8") as f:
            json.dump({"tool": "submit_answer", "args": {}}, f)
        self.assertEqual(self.cards(), [])
        self.ai.start(self.port)
        self.assertEqual({(c["title"], c["id"] == first["id"]) for c in self.cards()}, {("改過的名字", True), ("筆記", False)})
        self.assertEqual(os.listdir(ai.inbox()), [])
        self.ask("POST", "/api/ai", {"do": "mode", "mode": "off"})
        self.assertFalse(os.path.exists(ai.inbox()) or os.path.exists(ai.info_path()))

    def test_the_inbox_keeps_its_order_when_the_clock_stands_still(self):
        self.ask("POST", "/api/ai", {"do": "mode", "mode": "in"})
        self.ai.stop()
        with mock.patch.object(ai.time, "time_ns", return_value=1_800_000_000_000_000_000):      # Windows：同一格時鐘裡存了好幾次
            first = self.row(self.tool("save_solution", **SOLVED))
            for i in range(12):
                self.tool("save_solution", **dict(SOLVED, id=first["id"], title=f"第 {i} 次"))
        self.ai.start(self.port)
        self.assertEqual([c["title"] for c in self.cards()], ["第 11 次"])

    def test_the_inbox_waits_when_the_disk_is_not_there(self):
        self.ask("POST", "/api/ai", {"do": "mode", "mode": "in"})
        self.ai.stop()
        self.tool("save_solution", **SOLVED)
        with mock.patch.object(self.state.store, "put", side_effect=OSError("no")):
            self.ai.start(self.port)
        self.assertEqual(len(os.listdir(ai.inbox())), 1)
        self.ai.start(self.port)
        self.assertEqual(len(self.cards()), 1)

    def test_adding_to_claude_touches_only_our_entry(self):
        path = os.environ["YEEP_CLAUDE_CONFIG"]
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"preferences": {"a": 1}, "mcpServers": {"other": {"command": "x"}}}, f)
        with mock.patch.object(ai.mcpconfig, "claude_running", lambda: True):
            self.assertIn("結束", self.ask("POST", "/api/ai", {"do": "add"})[1]["say"])
        self.assertFalse(self.ai.info()["added"])
        with mock.patch.object(ai.mcpconfig, "claude_running", lambda: False):
            got = self.ask("POST", "/api/ai", {"do": "add"})[1]
        self.assertEqual((got["added"], got["say"]), (True, ""))
        data = paths.read_json(path)
        self.assertEqual((data["preferences"], data["mcpServers"]["other"]), ({"a": 1}, {"command": "x"}))
        self.assertEqual(sorted(data["mcpServers"]), ["lemma", "other"])


class ProgramTest(AIBase):
    def test_the_real_program_talks_to_claude(self):
        """照 Claude Desktop 設定裡的那一行真的開起來，走一輪。"""
        self.state.store.put([card(1, "", text="求 B")])
        cmd = ai.command()
        lines = [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}}, {"jsonrpc": "2.0", "method": "notifications/initialized"}, {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                 {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "list_questions", "arguments": {}}}, {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "save_solution", "arguments": SOLVED}},
                 {"jsonrpc": "2.0", "id": 5, "method": "nope"}, "垃圾", [1]]
        raw = b"".join((x if isinstance(x, str) else json.dumps(x, ensure_ascii=False)).encode("utf-8") + b"\n" for x in lines)
        for exe in [cmd["command"]] + ([os.path.join(os.path.dirname(sys.executable), "pythonw.exe")] if os.name == "nt" else []):      # 使用者的電腦上跑 Lemma 的是 pythonw
            if not os.path.isfile(exe):
                continue
            p = subprocess.run([exe] + cmd["args"], input=raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=dict(os.environ, **cmd["env"]), cwd=self.dir, timeout=60)
            self.assertEqual((p.returncode, p.stderr), (0, b""))
            got = [json.loads(x.decode("utf-8")) for x in p.stdout.splitlines()]
            self.assertEqual([g.get("id") for g in got], [1, 2, 3, 4, 5, None])
            self.assertEqual(got[0]["result"]["serverInfo"]["name"], "lemma")
            self.assertEqual([t["name"] for t in got[1]["result"]["tools"]], [t["name"] for t in ai.TOOLS])
            self.assertIn("求 B", json.dumps(got[2], ensure_ascii=False))
            self.assertIn("存進 Lemma", json.dumps(got[3], ensure_ascii=False))
        self.assertEqual(len(self.cards()), 2)

    def test_tools_say_honestly_what_they_do(self):
        for t in ai.specs():
            self.assertEqual(t["inputSchema"]["additionalProperties"], False)
            self.assertLessEqual(set(t["inputSchema"]["required"]), set(t["inputSchema"]["properties"]))
            self.assertEqual(t["annotations"]["readOnlyHint"], t["name"].startswith(("list_", "get_")))
        self.assertIn("eps0", ai.HOWTO)
        self.assertIn("他沒有說就不要翻", mcp.ABOUT)                      # 過去的對話：使用者自己說了才去翻（2026-12-31 兩次同意的範圍）
        self.assertFalse(os.path.exists(os.path.join(ROOT, "lemma", "ai.json")))


if __name__ == "__main__":
    unittest.main()
