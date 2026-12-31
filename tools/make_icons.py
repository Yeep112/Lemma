"""畫 Lemma 的圖示（一本打開的書，上面有張笑臉，和書架上的小角色同一家）。只有要改圖示時才需要跑，要 Pillow：

    python tools/make_icons.py

產生 docs/icons/（手機主畫面、網頁）和 assets/（Windows 捷徑的 .ico、Yeep Hub 卡片的 .png）。
圖是這支程式自己畫的，沒有用別人的圖。平常執行 Lemma 不需要 Pillow。
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INK = (43, 36, 64, 255)
ROSE = (251, 200, 217, 255)
PAPER = (255, 255, 255, 255)
YELLOW = (255, 216, 90, 255)
BLUSH = (255, 157, 184, 255)
S = 1024                    # 先畫大張再縮小，邊緣才平滑


def page(side):
    """一邊的書頁（side：-1 左、1 右）：上下緣是彎的。"""
    import math
    cx, w, top, bottom, bend = 512, 316, 330, 742, 46
    up = [(cx + side * w * t / 24, top - bend * math.sin(math.pi * t / 24)) for t in range(25)]
    down = [(cx + side * w * t / 24, bottom - bend * math.sin(math.pi * t / 24)) for t in range(24, -1, -1)]
    return up + down


def draw(full_bleed):
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if full_bleed:
        d.rectangle([0, 0, S, S], fill=ROSE)
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.225), fill=ROSE)
    def curve(points, width=30, close=False):
        pts = points + points[:2] if close else points
        d.line(pts, fill=INK, width=width, joint="curve")
        for x, y in pts:
            d.ellipse([x - width / 2, y - width / 2, x + width / 2, y + width / 2], fill=INK)
    ribbon = [(676, 262), (752, 250), (752, 420), (714, 386), (676, 420)]                  # 書籤
    for side in (-1, 1):
        d.polygon(page(side), fill=PAPER)
        curve(page(side), close=True)
    d.polygon(ribbon, fill=YELLOW)
    curve(ribbon, 24, close=True)
    for x in (392, 632):                                                                  # 眼睛、腮紅
        d.ellipse([x - 30, 486, x + 30, 572], fill=INK)
        d.ellipse([x + 2, 500, x + 24, 524], fill=PAPER)
    for x in (320, 704):
        d.ellipse([x - 36, 584, x + 36, 624], fill=BLUSH)
    d.rectangle([497, 596, 527, 640], fill=PAPER)
    curve([(472, 588), (486, 610), (512, 620), (538, 610), (552, 588)], 22)
    return img


def main():
    try:
        from PIL import Image
    except ImportError:
        print("要先安裝 Pillow：python -m pip install pillow")
        return 1
    icons = os.path.join(ROOT, "docs", "icons")
    assets = os.path.join(ROOT, "assets")
    os.makedirs(icons, exist_ok=True)
    os.makedirs(assets, exist_ok=True)
    rounded, bleed = draw(False), draw(True)

    def save(img, size, path, opaque=False):
        out = img.resize((size, size), Image.LANCZOS)
        if opaque:
            out = out.convert("RGB")
        out.save(path, optimize=False)

    save(rounded, 64, os.path.join(icons, "favicon.png"))
    save(rounded, 192, os.path.join(icons, "icon-192.png"))
    save(rounded, 512, os.path.join(icons, "icon-512.png"))
    save(bleed, 512, os.path.join(icons, "icon-maskable-512.png"), opaque=True)
    save(bleed, 180, os.path.join(icons, "apple-touch-icon.png"), opaque=True)
    save(rounded, 256, os.path.join(assets, "lemma.png"))
    rounded.resize((256, 256), Image.LANCZOS).save(os.path.join(assets, "lemma.ico"),
                                                    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("圖示已產生：docs/icons、assets")
    return 0


if __name__ == "__main__":
    sys.exit(main())
