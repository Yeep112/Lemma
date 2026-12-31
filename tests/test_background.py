"""主程式什麼時候結束、留在背景（lemma/app.py、tray.py、autostart.py）。視窗、小圖示、時間都是假的。"""
import os
import sys
import time
import unittest
from unittest import mock

from lemma import ai, app, autostart, mcp, paths, server, tray
from lemma.store import Store
from tests.helpers import tmpdir


class FakeTray:
    made = []

    def __init__(self, callback, icon_path=None):
        self.callback, self.stopped = callback, False
        FakeTray.made.append(self)

    @staticmethod
    def supported():
        return True

    def start(self):
        return True

    def stop(self):
        self.stopped = True


class RunTest(unittest.TestCase):
    def setUp(self):
        env = mock.patch.dict(os.environ, {"LEMMA_HOME": os.path.join(tmpdir(self), "home"), "LEMMA_PHONE_PORT": "0"})
        env.start()
        self.addCleanup(env.stop)
        FakeTray.made = []

    def run_app(self, settings, script, background=True, limit=400):
        """script：第幾圈做什麼（拿到 state）。時間每問一次就過 5 秒。→ (跑了幾圈, 開了幾次視窗, 重開幾次)"""
        paths.save_settings(dict({"device": "pc-test"}, **settings))
        clock, ticks, opened, again, states = [time.mktime((2036, 3, 12, 10, 0, 0, 0, 0, -1))], [0], [], [], []
        real = app.State

        def make(*a, **k):
            states.append(real(*a, **k))
            return states[-1]

        def now():
            clock[0] += 5
            return clock[0]

        def sleep(_):
            ticks[0] += 1
            if ticks[0] in script:
                script[ticks[0]](states[0])
            if ticks[0] > limit:
                raise KeyboardInterrupt
        with mock.patch.object(app, "State", make), mock.patch.object(app.time, "time", side_effect=now):
            app.start(background=background, opener=lambda *a: opened.append(a), sleep=sleep, tray=FakeTray, restart=lambda: again.append(1))
        return ticks[0], len(opened), len(again)

    STAY = {"stay": True, "phone": {"on": True}}

    def test_nothing_stays_unless_asked(self):
        self.assertEqual(self.run_app({}, {}), (0, 0, 0))                                   # 登入時自動開：沒有打開那個設定就直接結束
        self.assertLess(self.run_app({}, {}, background=False)[0], 60)                      # 視窗一直沒開起來 → 自己結束
        self.assertLess(self.run_app({"stay": True}, {}, background=False)[0], 60)           # 手機同步關著：留著沒有用
        self.assertEqual(FakeTray.made, [])

    def test_stays_until_told_to_quit(self):
        quit_ = lambda s: FakeTray.made[0].callback("quit")                                 # noqa: E731
        self.assertEqual(self.run_app(self.STAY, {3: lambda s: FakeTray.made[0].callback("show"), 200: quit_}), (200, 1, 0))
        self.assertTrue(FakeTray.made[0].stopped)
        self.assertFalse(os.path.exists(app.run_path()))

    def test_closing_the_window_keeps_the_phone_but_not_the_reading(self):
        seen = {}

        def look(name):
            def do(s):
                seen[name] = [mcp.call("list_questions", {})["isError"], mcp.call("add_note", {"title": name, "text": "a"})["isError"], s.phone.srv is not None]
            return do

        def opened(s):
            s.windows["w"], s.last_alive = app.time.time(), app.time.time()

        def closed(s):
            s.windows.clear()
            s.bye = app.time.time()
        self.run_app(dict(self.STAY, ai={"mode": "all"}), {2: opened, 5: look("開著"), 6: closed, 10: look("關掉"), 12: lambda s: FakeTray.made[0].callback("quit")}, background=False)
        self.assertEqual(seen, {"開著": [False, False, True], "關掉": [True, False, True]})      # 沒有視窗：Claude 只能存，不能看
        self.assertFalse(os.path.exists(ai.info_path()))

    def test_a_new_version_restarts_it(self):
        with mock.patch.object(app.NewVersion, "ready", lambda self, now: True):
            self.assertEqual(self.run_app(self.STAY, {})[2], 1)
            self.assertEqual(self.run_app(self.STAY, {n: lambda s: s.windows.update(w=app.time.time()) for n in range(1, 60)}, limit=50)[2], 0)      # 有視窗開著：不打斷

    def test_backs_up_when_a_day_passes(self):
        days, real = iter(["20360312"] + ["20360313"] * 9999), time.strftime
        with mock.patch.object(app.time, "strftime", side_effect=lambda f, *a: next(days) if f == "%Y%m%d" and not a else real(f, *a)), mock.patch.object(app, "backup") as b:
            self.run_app(self.STAY, {40: lambda s: FakeTray.made[0].callback("quit")})
        self.assertEqual(b.call_count, 2)

    def test_new_version_waits_a_minute(self):
        root = tmpdir(self)
        n = app.NewVersion(root, "0.1.0")
        for v, at, want in (("0.1.0", 0, False), ("0.2.0", 10, False), ("0.2.0", 60, False), ("0.2.0", 71, True)):
            paths.write_json(os.path.join(root, "release.json"), {"version": v})
            self.assertIs(n.ready(at), want)


    def test_a_missing_folder_is_never_recreated_empty(self):
        gone = os.path.join(paths.home(), "..", "gone")
        seen = []
        self.run_app({"data_dir": gone}, {2: lambda s: seen.append((s.missing, s.info()["missing"]))}, background=False)
        self.assertEqual((seen, os.path.exists(gone)), ([(True, True)], False))


class SignInTest(unittest.TestCase):
    def test_follows_the_switches(self):
        class Auto:
            on = 0

            def supported(self):
                return True

            def command(self):
                return "新的"

            def current(self):
                return self.on

            def enable(self):
                self.on = "新的"

            def disable(self):
                self.on = 0
        with mock.patch.object(paths, "save_settings", lambda d: None):
            st = server.State(Store(tmpdir(self), "pc-test").load(), {"phone": {"on": True}})
            st.auto, st.phone = Auto(), mock.Mock(on=True)
            st.set_stay(True)
            self.assertEqual((st.stay, st.auto.on), (True, "新的"))
            st.phone.on = False                                 # 手機同步關掉：也不留了
            st.sync_autostart()
            self.assertEqual((st.stay, st.auto.on), (False, 0))
        self.assertFalse(autostart.supported())                 # 測試不碰真的登錄檔
        self.assertTrue(autostart.command("D:\\Lemma", "C:\\py\\python.exe").endswith('Lemma.pyw" --background'))

    def test_menu(self):
        self.assertEqual({i for i, _ in tray.menu_items() if i}, set(tray.ACTIONS))

    @unittest.skipUnless(sys.platform.startswith("win"), "只在 Windows")
    def test_real_icon_and_real_registry(self):
        t = tray.Tray(lambda a: None, icon_path=app.taskbar.icon_path())
        try:
            self.assertTrue(t.start(), t.error)
        finally:
            t.stop()
        self.assertFalse(t._thread.is_alive())
        with mock.patch.dict(os.environ, {"LEMMA_RUN_VALUE": "Lemma-test"}):
            try:
                self.assertTrue(autostart.enable())
                self.assertEqual(autostart.current(), autostart.command())
            finally:
                self.assertTrue(autostart.disable())
            self.assertIsNone(autostart.current())


if __name__ == "__main__":
    unittest.main()
