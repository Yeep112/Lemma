"""和 Yeep Hub 接起來的幾件事（格式見 Yeep112/YeepHub 的 docs/integration.md）。Yeep Hub 沒裝也沒關係：這些只是寫／讀幾個小檔。

  write_status(store)   卡片上的即時數據：今天要複習幾題、幾題待解、解完幾題（只有數字，不寫書名、題目：卡片可能在別人看得到的螢幕上）
                        順便寫「開著的是哪一版」（收更新換了檔、視窗還開著舊的時，Yeep Hub 會提醒關掉再打開）
  announce()            打開時說一聲「我認得第幾版的訊息格式」
  take_open()           Yeep Hub 帶著 view 打開 Lemma：只認 VIEWS 那幾頁
  theme()               Yeep Hub 開了「其他軟體跟著 Yeep Hub 的深色／淺色」時的設定（Lemma 的外觀選「跟著系統」時才跟）

全部包在 try 裡：這些壞了不能讓 Lemma 打不開。
"""
from __future__ import annotations

import json
import os
import time

from . import HUB_ID, __version__
from .yeep_core import hubstatus, yeepmsg

VIEWS = ("shelf", "cards", "review")
ACCEPTS = ("view",)


def status_items(stats: dict) -> list:
    rows = [("今天複習", f"{stats['due']} 題", "info") if stats["due"] else ("今天複習", "沒有了", "good")]
    if stats["wait"]:
        rows.append(("待解", f"{stats['wait']} 題"))
    if stats["solved"]:
        rows.append(("解完", f"{stats['solved']} 題"))
    return rows


def write_status(store, today=None, running=True):
    try:
        today = today or time.strftime("%Y-%m-%d")
        data = hubstatus.build(status_items(store.stats(today)))
        if running:
            data["running"] = {"version": __version__, "pid": os.getpid()}
        folder = hubstatus.status_dir()
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, f"{HUB_ID}.json")
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, path)
        return path
    except Exception:  # noqa: BLE001 — 給卡片看的，壞了不能影響 Lemma
        return None


def announce():
    try:
        return yeepmsg.announce(HUB_ID, __version__)
    except Exception:  # noqa: BLE001
        return None


def take_open() -> dict:
    """拿走收件匣裡「帶著資料打開」的訊息，回傳最後一個認得的去處（沒有 → {}）。"""
    go = {}
    try:
        for msg in yeepmsg.take(HUB_ID, kinds=("open",)):
            view = (msg.get("context") or {}).get("view")
            go = {"view": view} if view in VIEWS else go
    except Exception:  # noqa: BLE001
        pass
    return go


def theme():
    """"light"／"dark"；Yeep Hub 沒開共用外觀 → None。"""
    try:
        return yeepmsg.read_prefs().get("theme")
    except Exception:  # noqa: BLE001
        return None
