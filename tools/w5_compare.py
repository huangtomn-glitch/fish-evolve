#!/usr/bin/env python3
"""w5_compare.py —— 生成 w5 前后对比图（before | after 并排）与沙地焦散 ROI 对比图。

输出（shots2/）：
  w5_cmp_{device}_{view}.png      before | after（1280×800 或 390×844，含顶部标签条）
  w5_cmp_sand_{device}.png        桌面 reef 沙地 ROI（含焦散）before | after 放大 2×
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "shots2")
LABELS = {"reef": "reef 核心珊瑚礁 (第三人称)", "wreck": "wreck 沉船区", "open": "open 开阔水域仰视"}


def labelled(im, text):
    bar = 28
    out = Image.new("RGB", (im.width, im.height + bar), (18, 26, 34))
    out.paste(im, (0, bar))
    d = ImageDraw.Draw(out)
    d.text((8, 8), text, fill=(235, 240, 240))
    return out


def main():
    made = []
    for dev in ("desktop", "mobile"):
        for v in ("reef", "wreck", "open"):
            fb = os.path.join(OUT, f"w5_before_{dev}_{v}.png")
            fa = os.path.join(OUT, f"w5_after_{dev}_{v}.png")
            if not (os.path.exists(fb) and os.path.exists(fa)):
                continue
            b = labelled(Image.open(fb).convert("RGB"), f"BEFORE  {dev}/{v}")
            a = labelled(Image.open(fa).convert("RGB"), f"AFTER (fish/w5)  {dev}/{v}")
            W = b.width + a.width + 8
            canvas = Image.new("RGB", (W, max(b.height, a.height)), (8, 10, 12))
            canvas.paste(b, (0, 0)); canvas.paste(a, (b.width + 8, 0))
            out = os.path.join(OUT, f"w5_cmp_{dev}_{v}.png")
            canvas.save(out); made.append(out)
    # 沙地焦散 ROI 对比（桌面 reef 下半部 1/2，放大 2×）
    fb, fa = os.path.join(OUT, "w5_before_desktop_reef.png"), os.path.join(OUT, "w5_after_desktop_reef.png")
    if os.path.exists(fb) and os.path.exists(fa):
        box = (0.12, 0.62, 0.62, 0.99)
        crops = []
        for f, tag in ((fb, "BEFORE sand+caustics"), (fa, "AFTER sand+caustics (fish/w5)")):
            im = Image.open(f).convert("RGB"); W, H = im.size
            c = im.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))
            c = c.resize((c.width * 2, c.height * 2), getattr(Image, 'LANCZOS', None) or Image.Resampling.LANCZOS)
            crops.append(labelled(c, tag))
        canvas = Image.new("RGB", (crops[0].width + crops[1].width + 8, crops[0].height), (8, 10, 12))
        canvas.paste(crops[0], (0, 0)); canvas.paste(crops[1], (crops[0].width + 8, 0))
        out = os.path.join(OUT, "w5_cmp_sand_desktop.png")
        canvas.save(out); made.append(out)
    for m in made:
        print("saved", m)


if __name__ == "__main__":
    main()
