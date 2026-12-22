#!/usr/bin/env python3
"""v11_albedo.py —— 仅珊瑚网格的「反照率」色相分布（MeshBasic + vertexColors/instanceColor，无光照、无雾、无后处理）

目的：把「珊瑚调色板本身」和「水下光照/后处理偏色」分开量 —— 直接看调色板在开局画面内的色相构成。

用法:
  python3 tools/v11_albedo.py --tag before --base http://127.0.0.1:8812/index.html
  python3 tools/v11_albedo.py --tag after  --base http://127.0.0.1:8811/index.html
输出:
  shots2/v11_albedo_{tag}_{device}.png   （珊瑚反照率隔离图：背景可辨，仅珊瑚像素有色）
  shots2/v11_albedo_{tag}_{device}.json  （coverPct / hue 分布 / meanRGB / meanSat）
"""
import argparse, asyncio, base64, colorsys, json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVS = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}
BINS = [(0, 20, "red"), (20, 40, "orange"), (40, 70, "yellow"), (70, 160, "green"), (160, 200, "cyan"),
        (200, 260, "blue"), (260, 300, "purple"), (300, 345, "magenta"), (345, 360, "red2")]

ISO_JS = r"""(() => { const E = window.__evo, T3 = window.THREE, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => { try {
    if (!E.game.started) E.startGame();
    await sleep(2300);
    const scene = E.scene;
    const keep = new Set();
    const zw = scene.getObjectByName('zones');
    if (zw) zw.traverse(o => { if (o.isInstancedMesh && /flora_coral/.test(o.material && o.material.name || '')) keep.add(o); });
    for (const o of scene.children) if (o.isMesh && o.material && o.material.vertexColors && !o.material.map && o.material.roughness === 0.74) keep.add(o);
    const r0 = window.requestAnimationFrame; window.requestAnimationFrame = () => 0;
    await sleep(200);
    scene.traverse(o => { if ((o.isMesh || o.isPoints) && !keep.has(o)) o.visible = false; });
    scene.traverse(o => { if (o.isLight) o.visible = false; });
    scene.overrideMaterial = new T3.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    E.renderer.setClearColor(0x000000, 1); E.renderer.setRenderTarget(null); E.renderer.render(scene, E.camera);
    const url = E.renderer.domElement.toDataURL('image/png');
    scene.overrideMaterial = null; window.requestAnimationFrame = r0;
    return url;
  } catch (e) { return 'ERR ' + (e && e.stack || e); } })(); })()"""


def analyse(png):
    a = np.asarray(Image.open(png).convert("RGB")).astype(float)
    bg = a[2, 2].copy()
    # 背景（清屏色）与其抗锯齿近似：通道差很小的都算背景
    d = np.abs(a - bg).sum(2)
    mask = d > 14
    s = a[mask]
    if len(s) == 0:
        return {"coverPct": 0.0, "hue": {}}
    hs = np.array([colorsys.rgb_to_hsv(*(v / 255.0))[0] * 360 for v in s[::3]])
    tot = max(1, len(hs))
    hue = {nm: round(float(((hs >= lo) & (hs < hi)).sum()) / tot * 100, 1) for lo, hi, nm in BINS}
    mx = s.max(1); mn = s.min(1); sat = (mx - mn) / np.maximum(mx, 1)
    return {"coverPct": round(float(mask.mean() * 100), 2), "hue": hue,
            "coolPct": round(hue.get("green", 0) + hue.get("cyan", 0), 1),
            "meanRGB": [round(float(v), 0) for v in s.mean(0)], "meanSat": round(float(sat.mean()), 2),
            "bg": [int(v) for v in bg]}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--base", default="http://127.0.0.1:8811/index.html")
    ap.add_argument("--device", default=None)
    a = ap.parse_args()
    for dev in ([a.device] if a.device else list(DEVS)):
        w, h, q = DEVS[dev]
        b = Browser(w, h, f"v11albedo-{a.tag}-{dev}")
        await b.start()
        try:
            await b.goto(f"{a.base}?q={q}")
            await asyncio.sleep(13.0)
            r = await b.ev(ISO_JS)
            if not (isinstance(r, str) and r.startswith("data:")):
                print(dev, "ERR", str(r)[:300]); continue
            png = os.path.join(OUT, f"v11_albedo_{a.tag}_{dev}.png")
            open(png, "wb").write(base64.b64decode(r.split(",")[1]))
            st = analyse(png)
            st["tag"] = a.tag; st["device"] = dev; st["q"] = q
            st["errors"] = list(b.errs)[:3] + list(b.console_errors)[:3]
            json.dump(st, open(os.path.join(OUT, f"v11_albedo_{a.tag}_{dev}.json"), "w"), ensure_ascii=False, indent=1)
            print(dev, st["coverPct"], st["hue"], "cool", st["coolPct"], "errs", st["errors"] or "none", flush=True)
        finally:
            await b.close()


if __name__ == "__main__":
    asyncio.run(main())
