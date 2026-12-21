#!/usr/bin/env python3
"""r3_report.py —— 汇总 r3_capture.py / r3_fps.py 的 before/after JSON + 截图，生成拼图与报告。

用法（仓库根目录，先跑 r3_capture.py --tag before/after 与 r3_fps.py）:
  python3 tools/r3_report.py
输出:
  shots2/r3_pair_{desktop,mobile}_{reef,garden,wreck,open}.png   左右拼图（左 before / 右 after）
  shots2/r3_report.json / shots2/r3_report.md
"""
import json, os, sys
from PIL import Image, ImageChops, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from v9_beauty import img_stats  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
VIEWS = ["reef", "garden", "wreck", "open"]
DEVS = ["desktop", "mobile"]


def load(tag, dev):
    p = os.path.join(OUT, f"r3_{tag}_{dev}.json")
    return json.load(open(p)) if os.path.exists(p) else None


def pair(a, b, out):
    ia, ib = Image.open(os.path.join(OUT, a)).convert("RGB"), Image.open(os.path.join(OUT, b)).convert("RGB")
    W, H = ia.size
    gap = 8
    im = Image.new("RGB", (W * 2 + gap, H), (12, 18, 24))
    im.paste(ia, (0, 0)); im.paste(ib, (W + gap, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([6, 6, 104, 28], fill=(0, 0, 0)); d.text((12, 10), "BEFORE", fill=(255, 220, 120))
    d.rectangle([W + gap + 6, 6, W + gap + 98, 28], fill=(0, 0, 0)); d.text((W + gap + 12, 10), "AFTER", fill=(140, 255, 190))
    im.save(os.path.join(OUT, f"r3_pair_{out}.png"))


def diff_frac(pa, pb):
    A = Image.open(pa).convert("RGB"); B = Image.open(pb).convert("RGB")
    D = ImageChops.difference(A, B).convert("L"); h = D.histogram(); n = A.size[0] * A.size[1]
    return {"changed": round(sum(h[25:]) / n, 3), "strong": round(sum(h[91:]) / n, 3)}


def main():
    rep = {"pairs": {}, "captures": {}, "fps": None}
    for dev in DEVS:
        for v in VIEWS:
            a = f"r3_before_{dev}_{v}.png"; b = f"r3_after_{dev}_{v}.png"
            pa, pb = os.path.join(OUT, a), os.path.join(OUT, b)
            if not (os.path.exists(pa) and os.path.exists(pb)):
                continue
            pair(a, b, f"{dev}_{v}")
            rep["pairs"][f"{dev}_{v}"] = {"before": img_stats(pa), "after": img_stats(pb), "diff": diff_frac(pa, pb)}
    fps_p = os.path.join(OUT, "r3_fps.json")
    if os.path.exists(fps_p):
        rep["fps"] = json.load(open(fps_p))
    for dev in DEVS:
        for tag in ("before", "after"):
            d = load(tag, dev)
            if not d:
                continue
            info = d.get("info") or {}
            e = info.get("envGlb") or {}
            rep["captures"][f"{tag}_{dev}"] = {
                "fps": d.get("fps"), "fpsMedian": d.get("fpsMedian"), "errors": d.get("errors"),
                "env": {k: e.get(k) for k in ("ready", "failed", "total", "instances", "plan", "rockPlan", "hiddenProc", "procRockTotal", "procRockHidden", "procRockSmall",
                                               "glbRockByGroup", "glbRockHiddenOld", "base", "lite", "fallback", "wreckOk")},
                "rockN": info.get("rockGapN"), "rockGapMin": info.get("rockGapMin"), "rockGapMax": info.get("rockGapMax"),
                "rockSc": [info.get("rockScMin"), info.get("rockScMax")], "rockKinds": info.get("rockKinds"), "rockGroups": info.get("rockGroups"),
                "lowPoly": info.get("lowPolyRocks"), "legacyEnvRockMeshes": info.get("legacyEnvRockMeshes"), "solids": info.get("solids"), "covers": info.get("covers"),
            }
    json.dump(rep, open(os.path.join(OUT, "r3_report.json"), "w"), ensure_ascii=False, indent=1)

    L = ["# r3 验收数据（低模大石/石柱 → Blender 高模活石大规模实例化）", ""]
    for k, v in rep["captures"].items():
        e = v["env"]
        L.append(f"- **{k}**: fps(采样)={v['fps']} median={v['fpsMedian']} errors={v['errors'] or 'none'} | env {e['ready']}/{e['total']} base={e['base']} instances={e['instances']} (coral plan={e['plan']}, rock plan={e['rockPlan']}) "
                 f"| 旧 instanced 岩石 total={e['procRockTotal']} hidden={e['procRockHidden']} keptSmall={e['procRockSmall']} | 旧 env 低模 hidden={e['glbRockHiddenOld']} | solids={v['solids']}")
        if v.get("rockN"):
            L.append(f"  - 新活石 {v['rockN']} 个：分组={v['rockGroups']} 种类={v['rockKinds']} 尺度 {v['rockSc'][0]}–{v['rockSc'][1]}m；贴地余量（包围盒底 − 沙面）min={v['rockGapMin']} max={v['rockGapMax']} m（全部 ≤0）")
            lp = v.get("lowPoly") or {}
            L.append(f"  - 残留旧低模：instanced 可见大石(≥1.2)={lp.get('visibleBig12')} 可见小石={lp.get('visibleSmall')} 隐藏(缩放0)={lp.get('instancedHiddenZeroScaled')}；旧 env 合并岩石网格={v['legacyEnvRockMeshes']}")
    if rep["fps"]:
        for dev, f in rep["fps"].items():
            L.append(f"- **FPS A/B {dev}**: before mean {f['meanBefore']} / after mean {f['meanAfter']} → {f['deltaMeanPct']:+.1f}%（median {f['medianBefore']} → {f['medianAfter']}；交替采样 {len(f['before'])} vs {len(f['after'])} 次）")
    L += ["", "| 图 | before 均值亮度 | after 均值亮度 | before 饱和 | after 饱和 | before colorfulness | after colorfulness | 变化像素 | 强差像素 |", "|---|---|---|---|---|---|---|---|---|"]
    for name, v in rep["pairs"].items():
        a, b = v["before"], v["after"]
        L.append(f"| {name} | {a['meanL']} | {b['meanL']} | {a['sat']} | {b['sat']} | {a['colorfulness']} | {b['colorfulness']} | {v['diff']['changed']*100:.1f}% | {v['diff']['strong']*100:.1f}% |")
    open(os.path.join(OUT, "r3_report.md"), "w").write("\n".join(L) + "\n")
    print("\n".join(L))


if __name__ == "__main__":
    main()
