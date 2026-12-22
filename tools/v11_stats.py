#!/usr/bin/env python3
"""v11_stats.py —— 汇总 v11 before/after 指标 → shots2/v11_stats.json + shots2/v11_report.md

输入（均由本目录脚本产出）:
  shots2/v11_{before,after}_{desktop,mobile}.png      tools/v11_shots.py（真实开局）
  shots2/v11_shaft_{before,after}.json                tools/v11_probe.py（同帧光柱开/关差分 + 斜条连通域）
  shots2/v11_fps.json                                 tools/v11_fps.py（开局帧率 A/B）
  shots2/v11_albedo_{before,after}_{desktop,mobile}.json  tools/v11_albedo.py（仅珊瑚网格的反照率色相分布）
输出: shots2/v11_stats.json, shots2/v11_report.md
"""
import json, os, sys, colorsys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from v9_beauty import img_stats  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVS = ("desktop", "mobile")
BINS = [(0, 20, "red"), (20, 40, "orange"), (40, 70, "yellow"), (70, 160, "green"), (160, 200, "cyan"),
        (200, 260, "blue"), (260, 300, "purple"), (300, 345, "magenta"), (345, 360, "red2")]


def load(fn, default=None):
    p = os.path.join(OUT, fn)
    if os.path.exists(p):
        try:
            return json.load(open(p))
        except Exception:
            return default
    return default


def hue_hist(a):
    """饱和像素色相分布(%)：sat>0.28 且 max>70（2px 步长）。"""
    sub = a[::2, ::2].reshape(-1, 3)
    mx = sub.max(1); mn = sub.min(1); sat = (mx - mn) / np.maximum(mx, 1)
    s = sub[(sat > 0.28) & (mx > 70)][::3]
    if len(s) == 0:
        return {}
    hs = np.array([colorsys.rgb_to_hsv(*(v / 255.0))[0] * 360 for v in s])
    tot = max(1, len(hs))
    return {nm: round(float(((hs >= lo) & (hs < hi)).sum()) / tot * 100, 1) for lo, hi, nm in BINS}


def green_blobs(a, min_px=300):
    """荧光绿连通域（g>120 且 g>1.35r 且 g>1.3b）：总数/面积/像「柱子」的竖长矩形域数。"""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = (g > 120) & (g > r * 1.35) & (g > b * 1.3)
    H, W = m.shape
    seen = np.zeros_like(m, bool)
    ys, xs = np.nonzero(m)
    comps = []
    for y0, x0 in zip(ys, xs):
        if seen[y0, x0]:
            continue
        stack = [(y0, x0)]; seen[y0, x0] = True; pts = []
        while stack:
            y, x = stack.pop(); pts.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True; stack.append((yy, xx))
        if len(pts) >= min_px:
            p = np.array(pts)
            y0_, x0_ = p.min(0); y1_, x1_ = p.max(0)
            w_ = x1_ - x0_ + 1; h_ = y1_ - y0_ + 1
            fill = len(pts) / (w_ * h_)
            mean_g = float(a[p[:, 0], p[:, 1], 1].mean())
            comps.append({"px": len(pts), "bbox": [int(x0_), int(y0_), int(x1_), int(y1_)],
                          "aspect": round(h_ / max(1, w_), 2), "fill": round(fill, 2), "meanG": round(mean_g),
                          "pillar": bool(h_ / max(1, w_) >= 1.6 and fill >= 0.2),
                          "brightPillar": bool(h_ / max(1, w_) >= 1.6 and fill >= 0.2 and mean_g >= 160)})
    comps.sort(key=lambda c: -c["px"])
    return {"greenPx": int(m.sum()), "pct": round(float(m.mean() * 100), 2), "nComp300": len(comps),
            "nPillar": sum(1 for c in comps if c["pillar"]),
            "nBrightPillar": sum(1 for c in comps if c["brightPillar"]),
            "brightPillarPx": sum(c["px"] for c in comps if c["brightPillar"]),
            "nBright": sum(1 for c in comps if c["meanG"] >= 160),
            "brightPx": sum(c["px"] for c in comps if c["meanG"] >= 160),
            "top": comps[:6]}


def img_metrics(path):
    a = np.asarray(Image.open(path).convert("RGB")).astype(float)
    H = a.shape[0]
    st = img_stats(path)
    st["hueFull"] = hue_hist(a)
    st["hueLow"] = hue_hist(a[H // 2:])
    st["coolCyanGreenFull"] = round(st["hueFull"].get("green", 0) + st["hueFull"].get("cyan", 0), 1)
    st["coolCyanGreenLow"] = round(st["hueLow"].get("green", 0) + st["hueLow"].get("cyan", 0), 1)
    st["warmFull"] = round(sum(st["hueFull"].get(k, 0) for k in ("red", "red2", "orange", "yellow")), 1)
    st["violetFull"] = round(st["hueFull"].get("purple", 0) + st["hueFull"].get("magenta", 0), 1)
    st["greenBlobs"] = green_blobs(a)
    return st


def main():
    res = {"images": {}, "shaft": {}, "fps": load("v11_fps.json", {}), "albedo": {}}
    for tag in ("before", "after"):
        for d in DEVS:
            p = os.path.join(OUT, f"v11_{tag}_{d}.png")
            if os.path.exists(p):
                res["images"][f"{tag}_{d}"] = img_metrics(p)
        s = load(f"v11_shaft_{tag}.json", {})
        res["shaft"][tag] = {k: v for k, v in (s or {}).items() if k in DEVS}
        for d in DEVS:
            al = load(f"v11_albedo_{tag}_{d}.json")
            if al:
                res["albedo"][f"{tag}_{d}"] = al
    json.dump(res, open(os.path.join(OUT, "v11_stats.json"), "w"), ensure_ascii=False, indent=1)

    L = []
    A = L.append
    A("# v11 实拍指标（before = HEAD d9fc973 / after = fish/v11）\n")
    A("采集：`tools/v11_shots.py`（真实开局，不干预相机/位置）；桌面 1280×800 `?q=high` / 手机 390×844 `?q=medium`；全部零 console/page 报错。\n")
    A("## 1. 画面指标（`tools/v11_stats.py`）\n")
    A("| 组 | meanL | stdL | sat | colorfulness | 近白% | 暗部<16% | meanRGB |")
    A("|---|---|---|---|---|---|---|---|")
    for k in ("before_desktop", "after_desktop", "before_mobile", "after_mobile"):
        if k not in res["images"]:
            continue
        s = res["images"][k]
        A(f"| {k.replace('_', '/')} | {s['meanL']} | {s['stdL']} | {s['sat']} | {s['colorfulness']} | {s['nearWhite']*100:.2f} | {s['dark16']*100:.2f} | "
          f"({s['meanRGB'][0]:.0f},{s['meanRGB'][1]:.0f},{s['meanRGB'][2]:.0f}) |")
    A("")
    A("## 2. 色相分布（饱和像素 sat>0.28 且 max>70；%）+ 青绿占比\n")
    A("| 组 | 区域 | red | orange | yellow | green | cyan | blue | purple | magenta | 青绿%(green+cyan) |")
    A("|---|---|---|---|---|---|---|---|---|---|---|")
    for k in ("before_desktop", "after_desktop", "before_mobile", "after_mobile"):
        if k not in res["images"]:
            continue
        s = res["images"][k]
        for reg, key in (("全帧", "hueFull"), ("下半屏", "hueLow")):
            h = s[key]
            A(f"| {k.replace('_', '/')} | {reg} | {h.get('red',0)+h.get('red2',0):.1f} | {h.get('orange',0):.1f} | {h.get('yellow',0):.1f} | "
              f"{h.get('green',0):.1f} | {h.get('cyan',0):.1f} | {h.get('blue',0):.1f} | {h.get('purple',0):.1f} | {h.get('magenta',0):.1f} | "
              f"**{s['coolCyanGreenFull' if key=='hueFull' else 'coolCyanGreenLow']:.1f}** |")
    A("")
    A("## 3. 荧光绿方块柱（`green_blobs`：g>120 且 g>1.35r 且 g>1.3b 的连通域 ≥300px）\n")
    A("| 组 | 绿色像素% | 连通域(≥300px) | 亮绿域(meanG≥160) | 亮绿像素 | 竖长「柱」域(a≥1.6,fill≥0.2) | 亮绿柱域 | 最大域(px, bbox, 高宽比, 填充率, meanG) |")
    A("|---|---|---|---|---|---|---|---|")
    for k in ("before_desktop", "after_desktop", "before_mobile", "after_mobile"):
        if k not in res["images"]:
            continue
        g = res["images"][k]["greenBlobs"]
        top = g["top"][0] if g["top"] else None
        t = f"{top['px']}, {top['bbox']}, {top['aspect']}, {top['fill']}, {top['meanG']}" if top else "-"
        A(f"| {k.replace('_', '/')} | {g['pct']} | {g['nComp300']} | {g['nBright']} | {g['brightPx']} | {g['nPillar']} | {g['nBrightPillar']} | {t} |")
    A("")
    A("## 4. 光柱同帧开/关差分（`tools/v11_probe.py`）\n")
    A("| 组 | 提亮像素% (ΔL≥3) | 均值ΔL | 峰值ΔL | hero3 净贡献占比 | 斜条数（主轴20–70°, 伸长≥1.5, ≥0.1%屏） |")
    A("|---|---|---|---|---|---|")
    for tag in ("before", "after"):
        for d in DEVS:
            s = res["shaft"].get(tag, {}).get(d)
            if not s:
                continue
            A(f"| {tag}/{d} | {s['pctPixelsGt3']} | {s['meanDeltaL']} | {s['maxDeltaL']} | {s.get('heroShare','-')} | {s.get('stripeCount','-')} |")
    A("")
    if res["albedo"]:
        A("## 5. 珊瑚反照率色相分布（仅珊瑚网格 × MeshBasic，无光照/后处理；按屏幕像素面积）\n")
        A("| 组 | 珊瑚像素占屏% | red | orange | yellow | green | cyan | blue | purple | magenta | 青绿% |")
        A("|---|---|---|---|---|---|---|---|---|---|---|")
        for k in ("before_desktop", "after_desktop", "before_mobile", "after_mobile"):
            al = res["albedo"].get(k)
            if not al:
                continue
            h = al["hue"]
            A(f"| {k.replace('_', '/')} | {al['coverPct']} | {h.get('red',0)+h.get('red2',0):.1f} | {h.get('orange',0):.1f} | {h.get('yellow',0):.1f} | {h.get('green',0):.1f} | "
              f"{h.get('cyan',0):.1f} | {h.get('blue',0):.1f} | {h.get('purple',0):.1f} | {h.get('magenta',0):.1f} | **{h.get('green',0)+h.get('cyan',0):.1f}** |")
        A("")
    tints = {}
    for tag in ("before", "after"):
        for d in DEVS:
            t = load(f"v11_tints_{tag}_{d}.json")
            if t:
                tints[f"{tag}_{d}"] = t
    if tints:
        A("## 5b. zones.js flora 珊瑚实例 tint 色板分布（`tools/v11_tints.py`，数据层）\n")
        A("| 组 | 实例数 | red | orange | yellow | green | cyan | blue | purple | magenta | 冷色%(green+cyan) |")
        A("|---|---|---|---|---|---|---|---|---|---|---|")
        for k in ("before_desktop", "after_desktop", "before_mobile", "after_mobile"):
            t = tints.get(k)
            if not t:
                continue
            h = t["byHue"]
            A(f"| {k.replace('_', '/')} | {t['n']} | {h.get('red',0)} | {h.get('orange',0)} | {h.get('yellow',0)} | {h.get('green',0)} | {h.get('cyan',0)} | "
              f"{h.get('blue',0)} | {h.get('purple',0)} | {h.get('magenta',0)} | **{t['coolPct']}** |")
        A("")
    if res["fps"]:
        A("## 6. 帧率（`tools/v11_fps.py`，开局机位，交替采样 5×2.2s × rounds）\n")
        A("| 设备 | before 均值 | after 均值 | Δ% |")
        A("|---|---|---|---|")
        for d in DEVS:
            f_ = res["fps"].get(d)
            if f_:
                A(f"| {d} | {f_['meanBefore']} | {f_['meanAfter']} | **{f_['deltaMeanPct']:+.1f}%** |")
        A("")
    A("图：`shots2/v11_{before,after}_{desktop,mobile}.png`；同帧差图 `v11_shaftdiff_{before,after}_{desktop,mobile}.png`（ΔL×8）与 `..._hero.png`（仅 hero3）；"
      "逐条/分项数据见 `v11_shaft_{before,after}.json`、`v11_stats.json`。\n")
    open(os.path.join(OUT, "v11_report.md"), "w").write("\n".join(L))
    print("wrote shots2/v11_report.md, v11_stats.json")


if __name__ == "__main__":
    main()
