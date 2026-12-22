#!/usr/bin/env python3
"""v11_tints.py —— zones.js 前景/五区 flora 珊瑚实例 tint 的色板分布（数据层，不看渲染）

用法: python3 tools/v11_tints.py --tag after --base http://127.0.0.1:8811/index.html
输出: shots2/v11_tints_{tag}_{device}.json  {n, byHue:{red,orange,...}, distinct:{hex:count}}
"""
import argparse, asyncio, colorsys, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVS = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}

JS = r"""(() => { const E = window.__evo, T = window.THREE, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => { if (!E.game.started) E.startGame(); await sleep(2000);
    const z = E.scene.getObjectByName('zones'); const h = {}; let n = 0; const c = new T.Color();
    z.traverse(o => { if (!o.isInstancedMesh || !/flora_coral/.test(o.material && o.material.name || '')) return;
      for (let i = 0; i < o.count; i++) { o.getColorAt(i, c); const k = c.getHexString(); h[k] = (h[k] || 0) + 1; n++; } });
    return JSON.stringify({ n: n, colors: h }); })(); })()"""

BINS = [("red", 345, 360), ("red", 0, 20), ("orange", 20, 40), ("yellow", 40, 70), ("green", 70, 160),
        ("cyan", 160, 200), ("blue", 200, 260), ("purple", 260, 300), ("magenta", 300, 345)]


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--base", default="http://127.0.0.1:8811/index.html")
    a = ap.parse_args()
    for dev, (w, h, q) in DEVS.items():
        b = Browser(w, h, f"v11tints-{a.tag}-{dev}")
        await b.start()
        try:
            await b.goto(f"{a.base}?q={q}")
            await asyncio.sleep(13.0)
            r = await b.ev(JS)
            d = json.loads(r) if isinstance(r, str) else r
            by = {}
            for hex_, cnt in d["colors"].items():
                rr, gg, bb = [int(hex_[i:i + 2], 16) / 255 for i in (0, 2, 4)]
                hh = colorsys.rgb_to_hsv(rr, gg, bb)[0] * 360
                for nm, lo, hi in BINS:
                    if lo <= hh < hi:
                        by[nm] = by.get(nm, 0) + cnt; break
            out = {"n": d["n"], "byHue": by, "distinct": d["colors"],
                   "coolPct": round((by.get("green", 0) + by.get("cyan", 0)) / max(1, d["n"]) * 100, 1)}
            json.dump(out, open(os.path.join(OUT, f"v11_tints_{a.tag}_{dev}.json"), "w"), ensure_ascii=False, indent=1)
            print(dev, a.tag, out["n"], out["byHue"], "cool%", out["coolPct"], flush=True)
        finally:
            await b.close()


if __name__ == "__main__":
    asyncio.run(main())
