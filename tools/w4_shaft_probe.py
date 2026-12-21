#!/usr/bin/env python3
"""w4_shaft_probe.py —— 量化「常规机位下光柱（加色面片）实际可见」：同一帧状态下开/关光柱各截一张（间隔 ~40ms，排除动画干扰），
统计被光柱提亮的像素占比 / 平均提亮 / 最大提亮，并输出差图 shots2/w4_shaftdiff_{device}_{view}.png。

用法：python3 tools/w4_shaft_probe.py [--base http://127.0.0.1:8811/index.html] [--views reef,wreck] [--devices desktop,mobile]
输出：shots2/w4_shaft_vis.json
"""
import argparse, asyncio, json, os, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")

JS_VIEW = r"""(async () => {
  const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp || P.hp;
  P.x = %PX%; P.z = %PZ%; P.y = %Y%;
  P.vx = 0; P.vy = 0; P.vz = 0;
  cam.mode = 'orbit'; cam.yaw = %YAW%; cam.pitch = %PITCH%; cam.userDist = %DIST%;
  cam.lx = P.x; cam.ly = P.y; cam.lz = P.z;
  await sleep(2500);
  return 1;
})()"""

VIEWS = {
    "reef":  dict(px=0.0,  pz=-5.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-1.5708, pitch=0.17,  dist=1.25),
    "wreck": dict(px=29.0, pz=45.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-2.30,   pitch=0.14,  dist=1.45),
    "open":  dict(px=62.0, pz=22.0,  y="19.5", yaw=0.75, pitch=-0.27, dist=1.30),
}
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}


def diff_stats(a, b):
    from PIL import Image
    ia = Image.open(a).convert("L"); ib = Image.open(b).convert("L")
    W, H = ia.size; pa = ia.load(); pb = ib.load()
    n = 0; big = 0; sm = 0.0; mx = 0; rows = [0] * 8; cols = [0] * 8
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            d = pa[x, y] - pb[x, y]; n += 1; sm += d
            if d > mx: mx = d
            if d >= 3:
                big += 1; rows[min(7, y * 8 // H)] += 1; cols[min(7, x * 8 // W)] += 1
    return {"meanDeltaL": round(sm / n, 2), "pctPixelsGt3": round(big / n * 100, 1), "maxDeltaL": mx,
            "rows8": rows, "cols8": cols}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("W4_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--views", default="reef,wreck")
    ap.add_argument("--devices", default="desktop,mobile")
    ap.add_argument("--out-json", default="w4_shaft_vis.json")
    ap.add_argument("--prefix", default="w4_shaftdiff")
    a = ap.parse_args()
    res = {}
    for dev in a.devices.split(","):
        w, h, q = DEVICES[dev]
        b = Browser(w, h, f"w4shaft-{dev}")
        await b.start()
        try:
            await b.goto(f"{a.base}?q={q}")
            for _ in range(240):
                if await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= 7)") is True:
                    break
                await asyncio.sleep(0.25)
            await asyncio.sleep(1.0)
            for view in a.views.split(","):
                v = VIEWS[view]
                js = JS_VIEW.replace("%PX%", str(v["px"])).replace("%PZ%", str(v["pz"])).replace("%Y%", v["y"]) \
                    .replace("%YAW%", str(v["yaw"])).replace("%PITCH%", str(v["pitch"])).replace("%DIST%", str(v["dist"]))
                await b.ev(js)
                pair = await b.ev("""(() => {
  const E = window.__evo, c = document.querySelector('canvas');
  const g = E.reefWater.group; const sh = []; for (const x of g.children) if (x.renderOrder === 4 && x.visible) sh.push(x);   // 只开关当前画质档实际可见的光柱
  const drawAll = () => { E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); };
  for (const s of sh) s.visible = false; drawAll(); const off = c.toDataURL('image/png');
  for (const s of sh) s.visible = true; drawAll(); const on = c.toDataURL('image/png');
  const q = E.qualityInfo();
  return JSON.stringify({ on: on, off: off, n: sh.length, tier: q.tier, all: q.shafts, vis: q.shaftsVisible });
})()""")
                import base64, io
                from PIL import Image, ImageChops
                fa = os.path.join(OUT, f"_w4probe_{dev}_{view}_on.png"); fb = os.path.join(OUT, f"_w4probe_{dev}_{view}_off.png")
                open(fa, "wb").write(base64.b64decode(pair["on"].split(",")[1])); open(fb, "wb").write(base64.b64decode(pair["off"].split(",")[1]))
                st = diff_stats(fa, fb)
                d = ImageChops.subtract(Image.open(fa).convert("L"), Image.open(fb).convert("L"))
                d.point(lambda p: min(255, p * 8)).save(os.path.join(OUT, f"{a.prefix}_{dev}_{view}.png"))
                os.remove(fa); os.remove(fb)
                st["shaftsActive"] = pair["n"]; st["tier"] = pair["tier"]; st["shafts"] = pair["all"]; st["shaftsVisible"] = pair["vis"]
                res[f"{dev}/{view}"] = st
                print(dev, view, {k: st[k] for k in ("meanDeltaL", "pctPixelsGt3", "maxDeltaL", "rows8", "cols8")}, flush=True)
        finally:
            await b.close()
    res["errors"] = []
    json.dump(res, open(os.path.join(OUT, a.out_json), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())
