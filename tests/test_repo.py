"""整個 repo 的固定規則：Python 3.9 能跑、只用標準函式庫、文字檔 UTF-8、版本號一致、
畫面連不到別的網站、離線要用的檔都在、複製來的共用程式沒被直接改、你的資料不會進 repo。"""
import ast
import importlib.util
import json
import os
import re
import subprocess
import shutil
import sys
import unittest

from lemma import server
from lemma.yeep_core import vendor
from tests.helpers import ROOT

SKIP_DIRS = {".git", "__pycache__", "node_modules", "shots", ".venv"}
TEXT_EXT = {".py", ".pyw", ".js", ".css", ".html", ".json", ".md", ".txt", ".yml", ".webmanifest", ".bat", ".command", ""}
STDLIB = set(getattr(sys, "stdlib_module_names", ())) or None
OPTIONAL = {"tools/make_icons.py": {"PIL"}}                 # 只有重做圖示時才用得到（圖示已經在 repo 裡）
ALLOWED_URLS = {"http://www.w3.org/2000/svg"}               # 畫面的檔案裡只能出現這些網址（SVG 的命名空間，不是連線）


def files(exts=None, under=""):
    out = []
    for base, dirs, names in os.walk(os.path.join(ROOT, under)):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for n in names:
            if exts is None or os.path.splitext(n)[1].lower() in exts:
                out.append(os.path.join(base, n))
    return sorted(out)


def rel(path):
    return os.path.relpath(path, ROOT).replace(os.sep, "/")


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def python_files():
    return [p for p in files({".py", ".pyw"})]


class PythonTest(unittest.TestCase):
    def test_runs_on_python_39(self):
        """量測電腦是 Python 3.9：語法不能用更新的（match、X | Y 的型別要靠 from __future__ import annotations）。"""
        for path in python_files():
            src = read(rel(path))
            try:
                tree = ast.parse(src, filename=path, feature_version=(3, 9))
            except SyntaxError as e:
                self.fail(f"{rel(path)}：Python 3.9 讀不懂（{e}）")
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "zip":
                    self.assertFalse([k for k in node.keywords if k.arg == "strict"], f"{rel(path)}：zip(strict=) 是 3.10 才有")
                if isinstance(node, ast.Import):
                    self.assertFalse([a for a in node.names if a.name == "tomllib"], f"{rel(path)}：tomllib 是 3.11 才有")

    @unittest.skipUnless(STDLIB, "這個 Python 沒有 sys.stdlib_module_names（3.9）：雲端的 3.12 會檢查")
    def test_only_the_standard_library(self):
        own = {"lemma", "tests", "receivemark", "prepush", "make_portable", "lock"}
        for path in python_files():
            r = rel(path)
            tree = ast.parse(read(r))
            optional = {id(n) for t in ast.walk(tree) if isinstance(t, ast.Try) for b in t.body for n in ast.walk(b)}
            for node in ast.walk(tree):
                names = []
                if isinstance(node, ast.Import):
                    names = [a.name.split(".")[0] for a in node.names]
                elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                    names = [node.module.split(".")[0]]
                for name in names:
                    if name in own or name in STDLIB or name in OPTIONAL.get(r, ()) or id(node) in optional:
                        continue
                    self.fail(f"{r} 用了標準函式庫以外的 {name}：Lemma 不裝任何套件")

    def test_text_files_are_opened_as_utf8(self):
        """Windows 預設是 cp950：開文字檔沒寫 encoding 就會在使用者電腦壞掉。"""
        for path in python_files():
            r = rel(path)
            if r.startswith("lemma/yeep_core/"):
                continue                                        # 複製來的（yeep-core 自己的測試會檢查）
            for node in ast.walk(ast.parse(read(r))):
                if not (isinstance(node, ast.Call) and getattr(node.func, "id", "") == "open"):
                    continue
                mode = node.args[1] if len(node.args) > 1 else next((k.value for k in node.keywords if k.arg == "mode"), None)
                binary = isinstance(mode, ast.Constant) and "b" in str(mode.value)
                if not binary:
                    self.assertTrue([k for k in node.keywords if k.arg == "encoding"], f"{r}:{node.lineno} open() 要寫 encoding=\"utf-8\"")

    def test_every_module_imports_on_its_own(self):
        code = ("import importlib, sys; sys.path.insert(0, sys.argv[1]);"
                "[importlib.import_module(m) for m in sys.argv[2:]]")
        mods = ["lemma." + os.path.splitext(n)[0] for n in sorted(os.listdir(os.path.join(ROOT, "lemma")))
                if n.endswith(".py") and n not in ("__init__.py", "__main__.py")]
        mods += ["lemma.yeep_core." + n[:-3] for n in sorted(os.listdir(os.path.join(ROOT, "lemma", "yeep_core")))
                 if n.endswith(".py") and n != "__init__.py"]
        for m in mods:
            p = subprocess.run([sys.executable, "-I", "-c", code, ROOT, m], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            self.assertEqual(p.returncode, 0, f"{m}：{p.stdout.decode('utf-8', 'replace')[-400:]}")

    def test_shared_code_copied_from_yeep_core_was_not_edited_here(self):
        folder = os.path.join(ROOT, "lemma", "yeep_core")
        self.assertEqual(vendor.verify(folder), [], "複製來的共用程式不能直接改：先改 Yeep112/yeep-core，再用它的 tools/vendor.py 重新複製")
        self.assertTrue(vendor.read_manifest(folder)["version"])


class TextTest(unittest.TestCase):
    def test_all_text_is_utf8_without_bom(self):
        for path in files(TEXT_EXT):
            with open(path, "rb") as f:
                raw = f.read()
            self.assertFalse(raw.startswith(b"\xef\xbb\xbf"), f"{rel(path)} 有 BOM")
            try:
                raw.decode("utf-8")
            except UnicodeDecodeError:
                self.fail(f"{rel(path)} 不是 UTF-8")

    def test_bat_files_are_ascii_with_crlf(self):
        """bat 裡有中文、或換行不是 CRLF，在中文 Windows 的 cmd 會讀錯。"""
        bats = files({".bat"})
        self.assertEqual(sorted(os.path.basename(b) for b in bats), sorted(["安裝捷徑.bat", "收更新.bat", "設定防火牆.bat", "開啟 Lemma.bat"]))
        for path in bats:
            with open(path, "rb") as f:
                raw = f.read()
            raw.decode("ascii")
            self.assertNotIn(b"\n", raw.replace(b"\r\n", b""), rel(path))
            self.assertIn(b"\r\n", raw)
            self.assertIn(b"chcp 65001", raw)

    def test_mac_launchers_use_lf(self):
        for name in ("Lemma.command", "收更新.command"):
            with open(os.path.join(ROOT, name), "rb") as f:
                raw = f.read()
            self.assertTrue(raw.startswith(b"#!/bin/bash\n"), name)
            self.assertNotIn(b"\r", raw, name)

    @unittest.skipUnless(shutil.which("git") and os.path.isdir(os.path.join(ROOT, ".git")), "不是 git 資料夾")
    def test_mac_launchers_are_executable_in_git(self):
        p = subprocess.run(["git", "-c", "core.quotepath=off", "ls-files", "-s", "--", "*.command"], cwd=ROOT, stdout=subprocess.PIPE)
        lines = p.stdout.decode("utf-8", "replace").splitlines()
        if not lines:
            self.skipTest("還沒 commit")
        for line in lines:
            self.assertTrue(line.startswith("100755"), line)


class VersionTest(unittest.TestCase):
    def test_same_version_everywhere(self):
        release = json.loads(read("release.json"))
        v = release["version"]
        self.assertRegex(v, r"^\d+\.\d+\.\d+$")
        self.assertEqual(re.search(r'LEMMA_VERSION = "([^"]+)"', read("docs/version.js")).group(1), v)
        self.assertEqual(re.search(r'var VERSION = "([^"]+)"', read("docs/sw.js")).group(1), v)
        from lemma import __version__
        self.assertEqual(__version__, v)

    def test_whats_new_comes_from_the_release_notes(self):
        spec = importlib.util.spec_from_file_location("gen_news", os.path.join(ROOT, "tools", "gen_news.py"))
        gen = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(gen)
        self.assertEqual(read("docs/version.js"), gen.version_js(json.loads(read("release.json"))), "跑 python tools/gen_news.py")

    def test_release_notes_are_there(self):
        release = json.loads(read("release.json"))
        self.assertEqual(release["repo"], "Yeep112/Lemma")
        self.assertEqual(release["branch"], "main")
        self.assertRegex(release["date"], r"^\d{4}-\d{2}-\d{2}$")
        self.assertTrue(release["notes"] and all(isinstance(n, str) and n.strip() for n in release["notes"]))
        self.assertTrue(f"## v{release['version']}" in read("docs/worklog.md"), "docs/worklog.md 還沒寫這一版")

    def test_yeep_json_points_at_real_files(self):
        y = json.loads(read("yeep.json"))
        self.assertEqual((y["yeep"], y["id"], y["name"], y["repo"]), (1, "lemma", "Lemma", "Yeep112/Lemma"))
        self.assertRegex(y["color"], r"^#[0-9a-f]{6}$")
        for name in y["launch"] + [y["icon"], y["version"]["file"]] + [a["open"] for a in y["actions"] if "open" in a]:
            self.assertNotIn("..", name)
            self.assertTrue(os.path.isfile(os.path.join(ROOT, name)), name)
        self.assertEqual(json.loads(read(y["version"]["file"]))[y["version"]["json"]], json.loads(read("release.json"))["version"])
        for a in y["actions"]:
            if "url" in a:
                self.assertTrue(a["url"].startswith("https://"), a)

    def test_docs_other_chats_need_are_in_the_repo(self):
        for name in ("README.md", "CLAUDE.md", "AGENTS.md", "LICENSE", "發佈與更新.md", "docs/隱私.md", "docs/worklog.md", ".github/workflows/test.yml"):
            self.assertTrue(os.path.isfile(os.path.join(ROOT, name)), name)
        self.assertIn("docs/worklog.md", read("CLAUDE.md"))
        self.assertIn("CLAUDE.md", read("AGENTS.md"))


class PageTest(unittest.TestCase):
    """畫面（docs/）：電腦和手機用同一份。"""

    def test_page_cannot_reach_any_other_site(self):
        html = read("docs/index.html")
        csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html).group(1)
        rules = dict((p.strip().split(" ", 1) + [""])[:2] for p in csp.split(";"))
        self.assertEqual(rules["default-src"], "'self'")
        self.assertEqual(rules["connect-src"], "'self'")
        self.assertEqual(rules["script-src"], "'self'")
        self.assertEqual(rules["style-src"], "'self'")
        self.assertEqual(rules["form-action"], "'none'")
        self.assertEqual(rules["object-src"], "'none'")
        self.assertEqual(rules["img-src"], "'self' data: blob:")
        self.assertNotIn("unsafe", csp)
        self.assertNotIn("*", csp)
        self.assertIn('translate="no"', html)                    # 瀏覽器的翻譯會把頁面上的字送到翻譯服務
        self.assertIn('<meta name="google" content="notranslate">', html)

    def test_no_outside_addresses_in_the_page_files(self):
        for path in files({".js", ".mjs", ".css", ".html", ".webmanifest"}, "docs"):
            if "/vendor/" in rel(path).replace(os.sep, "/"):
                continue                                        # 別人的程式庫：照原樣放、用指紋管（test_vendored_library_is_untouched），連不連得出去由 CSP 和 e2e 管
            for url in re.findall(r"""(?:https?:)?//[A-Za-z0-9][^\s"'`)<>]*""", read(rel(path))):
                if url.startswith("//") and not re.match(r"//[\w-]+\.[\w.-]+", url):
                    continue                                    # 註解的 //
                self.assertIn(url, ALLOWED_URLS, f"{rel(path)} 裡有外面的網址 {url}")

    def test_page_never_builds_html_from_text(self):
        """題目、筆記、AI 的回答一律當純文字放進畫面（匯入別人給的備份檔、貼進來的回答也不會被當成程式）。"""
        for name in sorted(n for n in os.listdir(os.path.join(ROOT, "docs")) if n.endswith((".js", ".mjs"))):
            src = read("docs/" + name)
            for bad in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "new Function"):
                self.assertNotIn(bad, src, f"docs/{name} 用了 {bad}")
        self.assertNotIn(" style=", read("docs/index.html"))
        self.assertNotIn("<script>", read("docs/index.html"))

    def test_offline_cache_lists_every_file_the_page_loads(self):
        sw = read("docs/sw.js")
        cached = set(re.findall(r'"([^"]+)"', sw[sw.index("var FILES"):sw.index("];")]))
        html = read("docs/index.html")
        needed = set(re.findall(r'(?:src|href)="([^"#][^"]*)"', html)) | {"index.html", "./"}
        manifest = json.loads(read("docs/manifest.webmanifest"))
        needed |= {i["src"] for i in manifest["icons"]}
        cached |= set(re.findall(r'"([^"]+)"', sw[sw.index("var VENDOR = "):sw.index("];", sw.index("var VENDOR = "))]))
        self.assertEqual(needed - cached, set(), "離線時會少這些檔")
        for name in cached - {"./"}:
            self.assertTrue(os.path.isfile(os.path.join(ROOT, "docs", name)), name)
        self.assertNotIn("sw.js", cached)

    def test_vendored_library_is_untouched(self):
        """docs/vendor/ 放別人的程式庫（pdf.js、KaTeX）：照原樣、每個檔的 SHA-256 記在 _vendor.json；多一個檔、改一個字都不行。"""
        import hashlib
        base = os.path.join(ROOT, "docs", "vendor")
        meta = json.loads(read("docs/vendor/_vendor.json"))
        found = sorted(os.path.relpath(os.path.join(b, n), base).replace(os.sep, "/") for b, _d, names in os.walk(base) for n in names)
        self.assertEqual(found, sorted(["_vendor.json"] + list(meta["sha256"])), "docs/vendor 裡多了或少了檔")
        for name, want in meta["sha256"].items():
            with open(os.path.join(base, name), "rb") as f:
                self.assertEqual(hashlib.sha256(f.read()).hexdigest(), want, f"docs/vendor/{name} 和記下來的指紋不一樣（不能直接改別人的程式庫）")
        self.assertEqual((meta["pdfjs"]["license"], meta["katex"]["license"]), ("Apache-2.0", "MIT"))
        sw = read("docs/sw.js")
        self.assertIn('var VENDOR_CACHE = "lemma-vendor-pdfjs-%s-katex-%s"' % (meta["pdfjs"]["version"], meta["katex"]["version"]), sw, "換了版本，sw.js 的 VENDOR_CACHE 要跟著換（不然手機留著舊的）")
        listed = set(re.findall(r'"([^"]+)"', sw[sw.index("var VENDOR = "):sw.index("];", sw.index("var VENDOR = "))]))
        for name in listed:
            self.assertTrue(os.path.isfile(os.path.join(ROOT, "docs", name)), name)
        self.assertLessEqual({"vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs", "vendor/katex/katex.min.js", "vendor/katex/katex.min.css", "fonts/tallomi-round.woff"}, listed)
        page = read("docs/pdf.mjs")
        for keep in ("isEvalSupported: false", "useWasm: false", "enableXfa: false", "disableAutoFetch: true"):
            self.assertIn(keep, page, "pdf.mjs 少了 " + keep)
        self.assertNotIn("pdf.mjs", read("docs/index.html"))       # 打開書才載入，平常打開不載
        self.assertIn(".mjs", server.TYPES)
        self.assertIn("SIL OPEN FONT LICENSE", read("docs/fonts/LICENSE.txt"))

    def test_manifest_makes_it_installable(self):
        m = json.loads(read("docs/manifest.webmanifest"))
        self.assertEqual((m["name"], m["display"], m["start_url"], m["scope"]), ("Lemma", "standalone", "./", "./"))
        self.assertEqual(sorted(i["sizes"] for i in m["icons"]), ["192x192", "512x512", "512x512"])
        self.assertTrue(any(i["purpose"] == "maskable" for i in m["icons"]))

    def test_pc_server_serves_every_kind_of_file_the_page_needs(self):
        html = read("docs/index.html")
        for name in re.findall(r'(?:src|href)="([^"#][^"]*)"', html):
            self.assertIn(os.path.splitext(name)[1], server.TYPES, name)
        self.assertEqual(server.BLOCKED, ("sw.js",))

    def test_github_pages_serves_the_folder_as_is(self):
        self.assertTrue(os.path.isfile(os.path.join(ROOT, "docs", ".nojekyll")))

    def test_the_twenty_things_are_all_answered(self):
        """給別人用之前的 20 件事：一項一列，只有「有」「不適用」，每一項都寫了在哪裡或為什麼。"""
        rows = re.findall(r"^\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*$", read("docs/上線檢查.md"), re.M)
        self.assertEqual([int(n) for n, *_ in rows], list(range(1, 21)))
        for n, name, state, why in rows:
            self.assertIn(state, ("有", "不適用"), name)
            self.assertGreater(len(why), 5, name)

    def test_every_colour_choice_is_readable(self):
        """每種顏色、深淺：字和底的對比至少 4.5（說明的小字、按鈕、每一種漫畫格子的底色都算）。"""
        css = read("docs/style.css")
        rules = {}
        for sel, body in re.findall(r"^:root(\[[^\]]+\])? \{(.*?)\}", css, re.S | re.M):
            rules[sel] = dict(re.findall(r"(--[\w-]+): (#[0-9a-f]{6})", body))
        self.assertEqual(len(rules), 6)                         # 櫻花（預設）＋四種＋夜空

        def light(c):
            v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            v = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in v]
            return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]

        looks = {sel: dict(rules[""], **c) for sel, c in rules.items()}
        for sel in list(rules):
            if "tone" in sel:                                   # 夜空配其他顏色：後寫的贏（一樣的優先順序）
                looks[sel + "＋夜空"] = dict(rules[""], **dict(rules[sel], **rules['[data-theme="dark"]']))
        for name, c in looks.items():
            pairs = [("--ink", b) for b in ("--bg", "--card", "--soft", "--pop", "--mint", "--sky", "--rose")] + [("--sub", b) for b in ("--bg", "--card", "--soft", "--mint", "--sky", "--rose")]
            pairs += [("--hot", "--card"), ("--hot", "--soft"), ("--on-hot", "--hot"), ("--card", "--ink"), ("--bad", "--card"), ("--ok", "--card")]
            for fg, bg in pairs:
                a, b = sorted((light(c[fg]), light(c[bg])), reverse=True)
                self.assertGreaterEqual((a + .05) / (b + .05), 4.5, f"{name or '櫻花'}：{fg} 在 {bg} 上")

    def test_phone_address_comes_from_yeep_json(self):
        from lemma import paths
        self.assertEqual(paths.phone_url(), "https://yeep112.github.io/Lemma/")

    def test_caret_goes_to_the_end_of_every_text_box(self):
        self.assertIn('"focusin"', read("docs/ui.js"))         # 真的行為在 tests/e2e.js 量


class PrivacyTest(unittest.TestCase):
    def test_the_browser_never_gets_to_send_what_is_typed(self):
        """雲端拼字、寫作建議、翻譯：整頁關掉，任何一格都不能自己打開（真的錄連線在 tools/net_audit.js，雲端的 Windows 用 Edge 跑）。"""
        tag = re.search(r"<html[^>]*>", read("docs/index.html")).group(0)
        for want in ('translate="no"', 'spellcheck="false"', 'writingsuggestions="false"'):
            self.assertIn(want, tag)
        self.assertIn('if (tag === "textarea" || tag === "input") { el.setAttribute("spellcheck", "false"); el.setAttribute("writingsuggestions", "false"); }', read("docs/ui.js"))
        from lemma import window
        self.assertIn("--proxy-server=http://127.0.0.1:9", window.FLAGS)      # 整個視窗連不出去
        for name in os.listdir(os.path.join(ROOT, "docs")):
            if name.endswith((".js", ".html")):
                self.assertIsNone(re.search(r"""(spellcheck|writingsuggestions)["']?\s*[:=]\s*["']?true""", read("docs/" + name), re.I), name)
        self.assertIn("tools/net_audit.js", read(".github/workflows/test.yml"))

    def test_no_personal_data_can_be_committed(self):
        ignore = read(".gitignore")
        for pattern in ("*.pdf", "lemma-*.jsonl", "lemma-backup-*", "/data/", "/backup/", "/books/", "/pics/", "settings.json", "owner_profile.json", "*.db"):
            self.assertIn(pattern, ignore)
        for path in files():
            name = os.path.basename(path)
            self.assertFalse(re.match(r"lemma-.*\.jsonl$", name) or name.startswith("lemma-backup-") or name.endswith(".db") or (name.endswith(".pdf") and rel(path) != "docs/demo.pdf"), rel(path))

    def test_data_never_lives_in_the_program_folder(self):
        from lemma import paths
        keep = os.environ.pop("LEMMA_HOME", None)
        try:
            home = os.path.abspath(paths.home())
        finally:
            if keep is not None:
                os.environ["LEMMA_HOME"] = keep
        self.assertFalse(home.startswith(os.path.abspath(ROOT) + os.sep), "更新程式時程式資料夾會被換掉，資料不能放裡面")

    def test_python_side_never_goes_online(self):
        """電腦版的程式不連任何網站（收更新 tools/receive.py 是擁有者發佈用的，另外算）。"""
        for path in files({".py", ".pyw"}, "lemma"):
            r = rel(path)
            if r.startswith("lemma/yeep_core/"):
                continue
            src = read(r)
            if r in ("lemma/tailnet.py", "lemma/phone.py"):  # 手機同步：只有 Tailscale 自己的同意頁、和這台電腦自己的名字
                src = src.replace("https://login\\.tailscale\\.com/", "").replace("https://{host}:{PORT}/", "")
                self.assertNotRegex(src, r"""["']funnel["']""", r)    # 絕不對整個網路公開
            self.assertNotRegex(src, r"https?://(?!127\.0\.0\.1)", r)
            if r not in ("lemma/app.py", "lemma/mcp.py"):       # 這兩個只用 urllib 連 127.0.0.1（問開著的那一個 Lemma）
                self.assertNotIn("urllib.request", src, r)
                self.assertNotIn("http.client", src, r)
            self.assertNotIn("ghauth", src, r)


if __name__ == "__main__":
    unittest.main()
