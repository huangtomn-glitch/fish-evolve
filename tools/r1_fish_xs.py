#!/usr/bin/env python3
"""r1_fish_xs.py —— 手机默认档 fish_xs（256×256 JPEG，?lite=xs）34 种游戏内实拍 + 与 ?lite=0（1024 全量）对拍。

用途：v6.1 启动优化把手机默认鱼资产换成 assets/fish_xs（256 JPEG，~11.3MB；原 fish_m 512 PNG ~32.8MB）。
本探针在真实 index.html 里逐条 spawn / 渲染 / 截图（复用 tools/r1_fish_m.py 的 collect / PROBE / compose）：
  1. 390×844 + ?lite=xs：断言 34/34 glb、贴图 image 均为 256×256、noMap=0、轮廓足够大、无暗块；
     统计轮廓内平均 RGB / 亮度 / 梯度 / Laplacian 清晰度，并拍 4 列拼图 shots2/r1_fish_xs_all.png；
  2. 同机位 ?lite=0（1024 PNG 全量）对拍：清晰度比（Laplacian 方差 xs/full）、平均 RGB 差、暗块差；
  3. 报告 shots2（或 --out）下 r1_fish_xs_report.json，summary.problems 为空即通过。

用法: ~/venvs/agent-stack/bin/python tools/r1_fish_xs.py [--url http://127.0.0.1:8932/index.html] [--out shots2]
"""
import argparse, asyncio, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from r1_fish_m import collect, compose  # noqa: E402


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8932/index.html")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    a = ap.parse_args()
    os.makedirs(os.path.join(a.out, "r1_fish_xs"), exist_ok=True)
    os.makedirs(os.path.join(a.out, "r1_fish_xs_full"), exist_ok=True)
    xs = await collect(a.url + "?lite=xs", 390, 844, "fishx", os.path.join(a.out, "r1_fish_xs"), "r1_fish_xs_")
    print("[xs] glb:", json.dumps(xs["glb"], ensure_ascii=False), "errs:", xs["errs"] or "none", flush=True)
    full = await collect(a.url + "?lite=0", 390, 844, "fishxf", os.path.join(a.out, "r1_fish_xs_full"), "r1_fish_xs_f_")
    print("[full] glb:", json.dumps(full["glb"], ensure_ascii=False), "errs:", full["errs"] or "none", flush=True)

    fu = {r["kind"]: r for r in full["rows"]}
    cmp, problems = [], []
    for r in xs["rows"]:
        k = r.get("kind")
        px = r.get("px") or {}
        f = fu.get(k, {})
        fpx = f.get("px") or {}
        if r.get("err"):
            problems.append((k, "err:" + str(r["err"])[:80]))
            continue
        if px.get("n", 0) < 80:
            problems.append((k, f"silhouette too small {px.get('n')}"))
        if px.get("darkFrac", 0) > 0.08:
            problems.append((k, f"dark block frac {px.get('darkFrac')}"))
        if r.get("noMap", 0) > 0:
            problems.append((k, f"{r['noMap']} opaque materials without map"))
        for m in r.get("mats", []):
            if m["tex"] and max(m["tex"]) != 256:
                problems.append((k, f"tex {m['m']} {m['tex']} != 256"))
        if fpx:
            rgb = px.get("rgb") or [0, 0, 0]
            frgb = fpx.get("rgb") or [0, 0, 0]
            cmp.append({
                "kind": k,
                "xsLap": px.get("lapVar"), "fullLap": fpx.get("lapVar"),
                "lapRatio": round(px.get("lapVar", 0) / max(1e-6, fpx.get("lapVar", 1)), 2),
                "xsGrad": px.get("grad"), "fullGrad": fpx.get("grad"),
                "gradRatio": round(px.get("grad", 0) / max(1e-6, fpx.get("grad", 1)), 2),
                "rgbDiff": sum(abs(x - y) for x, y in zip(rgb, frgb)),
                "darkDiff": round(px.get("darkFrac", 0) - fpx.get("darkFrac", 0), 3),
                "xsTex": sorted(set(tuple(m["tex"]) for m in r.get("mats", []) if m["tex"])),
                "fullTex": sorted(set(tuple(m["tex"]) for m in f.get("mats", []) if m["tex"])),
            })
    lap = sorted(c["lapRatio"] for c in cmp)
    grad = sorted(c["gradRatio"] for c in cmp)
    rgbs = sorted(c["rgbDiff"] for c in cmp)
    med = lambda arr: arr[len(arr) // 2] if arr else None
    summary = {
        "xsKinds": len(xs["rows"]), "fullKinds": len(full["rows"]),
        "xsErrs": xs["errs"], "fullErrs": full["errs"],
        "xsBase": xs["glb"].get("base"), "fullBase": full["glb"].get("base"),
        "lapRatioMedian": med(lap), "lapRatioMin": lap[0] if lap else None, "lapRatioMax": lap[-1] if lap else None,
        "gradRatioMedian": med(grad), "rgbDiffMedian": med(rgbs), "rgbDiffMax": rgbs[-1] if rgbs else None,
        "texSizes": sorted(set(tuple(m["tex"]) for r in xs["rows"] for m in r.get("mats", []) if m.get("tex"))),
    }
    sheet = os.path.join(a.out, "r1_fish_xs_all.png")
    compose(xs["rows"], sheet)
    rep = {"xs": xs, "full": full, "compare": cmp, "problems": problems, "sheet": sheet, "summary": summary}
    json.dump(rep, open(os.path.join(a.out, "r1_fish_xs_report.json"), "w"), ensure_ascii=False, indent=1)
    print("summary:", json.dumps(summary, ensure_ascii=False))
    print("problems:", json.dumps(problems, ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main())
