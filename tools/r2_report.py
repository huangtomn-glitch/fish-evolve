#!/usr/bin/env python3
"""r2_report.py —— 汇总 r2_capture.py 的 before/after JSON + 截图，生成拼图与报告。

用法（仓库根目录，先跑 r2_capture.py --tag before/after）:
  python3 tools/r2_report.py
输出:
  shots2/r2_pair_rock_{desktop,mobile}_{reef,garden,wreck}.png   左右拼图（左 before / 右 after）
  shots2/r2_pair_jelly_{desktop,mobile}.png
  shots2/r2_report.json / shots2/r2_report.md
"""
import json, os, sys
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from v9_beauty import img_stats  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
PAIRS = [
    ("rock_desktop_reef", "r2_rock_before.png", "r2_rock_after.png"),
    ("rock_desktop_garden", "r2_rock_before_garden.png", "r2_rock_after_garden.png"),
    ("rock_desktop_wreck", "r2_rock_before_wreck.png", "r2_rock_after_wreck.png"),
    ("rock_mobile_reef", "r2_rock_before_mobile_reef.png", "r2_rock_after_mobile_reef.png"),
    ("rock_mobile_garden", "r2_rock_before_mobile_garden.png", "r2_rock_after_mobile_garden.png"),
    ("rock_mobile_wreck", "r2_rock_before_mobile_wreck.png", "r2_rock_after_mobile_wreck.png"),
    ("jelly_desktop", "r2_jelly_before.png", "r2_jelly_after.png"),
    ("jelly_mobile", "r2_jelly_before_mobile.png", "r2_jelly_after_mobile.png"),
]


def load(tag, dev):
    p = os.path.join(OUT, f"r2_{tag}_{dev}.json")
    return json.load(open(p)) if os.path.exists(p) else None


def pair(a, b, out):
    ia, ib = Image.open(os.path.join(OUT, a)).convert("RGB"), Image.open(os.path.join(OUT, b)).convert("RGB")
    W, H = ia.size
    gap = 8
    im = Image.new("RGB", (W * 2 + gap, H), (12, 18, 24))
    im.paste(ia, (0, 0)); im.paste(ib, (W + gap, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([6, 6, 96, 28], fill=(0, 0, 0)); d.text((12, 10), "BEFORE", fill=(255, 220, 120))
    d.rectangle([W + gap + 6, 6, W + gap + 90, 28], fill=(0, 0, 0)); d.text((W + gap + 12, 10), "AFTER", fill=(140, 255, 190))
    im.save(os.path.join(OUT, f"r2_pair_{out}.png"))


def main():
    rep = {"pairs": {}, "captures": {}, "fps": None, "jelly": {}}
    for name, a, b in PAIRS:
        pa, pb = os.path.join(OUT, a), os.path.join(OUT, b)
        if not (os.path.exists(pa) and os.path.exists(pb)):
            continue
        pair(a, b, name)
        rep["pairs"][name] = {"before": img_stats(pa), "after": img_stats(pb)}
    fps_p = os.path.join(OUT, "r2_fps.json")
    if os.path.exists(fps_p):
        rep["fps"] = json.load(open(fps_p))
    for dev in ("desktop", "mobile"):
        for tag in ("before", "after"):
            d = load(tag, dev)
            if not d:
                continue
            e = (d.get("info") or {}).get("envGlb") or {}
            rep["captures"][f"{tag}_{dev}"] = {
                "fps": d.get("fps"), "fpsMedian": d.get("fpsMedian"), "errors": d.get("errors"),
                "glbBase": (d.get("info") or {}).get("glb", {}).get("base"),
                "env": {k: e.get(k) for k in ("ready", "failed", "total", "instances", "plan", "rockPlan", "hiddenProc", "procBig", "procBigHidden", "procBigShrunk", "base", "lite")},
                "rockGaps": [r["gap"] for r in ((d.get("info") or {}).get("rockGaps") or [])],
                "rockKinds": sorted(set(r["kind"] for r in ((d.get("info") or {}).get("rockGaps") or []))),
                "jelly": (d.get("jelly") or {}).get("info"),
                "jellyCoverShot": (d.get("jelly") or {}).get("coverShot"),
            }
    json.dump(rep, open(os.path.join(OUT, "r2_report.json"), "w"), ensure_ascii=False, indent=1)

    L = ["# r2 验收数据（礁石替换 + 水母外观）", ""]
    for k, v in rep["captures"].items():
        e = v["env"]
        L.append(f"- **{k}**: fps={v['fps']} median={v['fpsMedian']} errors={v['errors'] or 'none'} | env {e['ready']}/{e['total']} base={e['base']} instances={e['instances']} (coral plan={e['plan']}, rock plan={e['rockPlan']}, hidden proc={e['hiddenProc']}, procBig={e['procBig']} hidden={e['procBigHidden']} shrunk={e['procBigShrunk']})")
        if v["rockGaps"]:
            g = v["rockGaps"]
            L.append(f"  - 礁石贴地余量（包围盒底 − 沙面）: n={len(g)} max={max(g):.3f} min={min(g):.3f} m；种类={','.join(v['rockKinds'])}")
        j = v.get("jelly") or {}
        c = (j.get("cover") or {})
        if c:
            L.append(f"  - 水母(运行期): tris={[m.get('tris') for m in j.get('jellyMats', []) if m.get('tris')]} mats={[(m.get('name'), m.get('opacity'), 'blend=%s' % m.get('blending'), 'depthWrite=%s' % m.get('depthWrite')) for m in j.get('jellyMats', []) if m.get('name')]}")
    for k, v in rep["captures"].items():
        c = v.get("jellyCoverShot")
        if c and c.get("px") and c.get("reliable", True):
            L.append(f"  - 水母(截图差分 {k}): px={c['px']} ({c['frac']*100:.1f}%) meanRGB={c['meanRGB']} brightFrac={c['brightFrac']} box={c['box']}")
    if rep["fps"]:
        for dev, f in rep["fps"].items():
            L.append(f"- **FPS A/B {dev}**: before mean {f['meanBefore']} / after mean {f['meanAfter']} → {f['deltaMeanPct']:+.1f}%（median {f['medianBefore']} → {f['medianAfter']}；交替采样 {len(f['before'])} vs {len(f['after'])} 次）")
    L.append("")
    L.append("| 拼图 | before 均值亮度 | after 均值亮度 | before 饱和 | after 饱和 | before colorfulness | after colorfulness |")
    L.append("|---|---|---|---|---|---|---|")
    for name, v in rep["pairs"].items():
        a, b = v["before"], v["after"]
        L.append(f"| {name} | {a['meanL']} | {b['meanL']} | {a['sat']} | {b['sat']} | {a['colorfulness']} | {b['colorfulness']} |")
    open(os.path.join(OUT, "r2_report.md"), "w").write("\n".join(L) + "\n")
    print("\n".join(L))


if __name__ == "__main__":
    main()
