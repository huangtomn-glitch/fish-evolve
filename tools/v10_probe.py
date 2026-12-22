#!/usr/bin/env python3
"""v10_probe.py —— 真实开局（不干预相机/位置）同帧开/关光柱差分 + 状态采样

用法:
  python3 tools/v10_probe.py --tag before --base http://127.0.0.1:8811/index.html
  python3 tools/v10_probe.py --tag after  --base http://127.0.0.1:8811/index.html
输出:
  shots2/v10_shaft_{tag}.json   （每个 device 的提亮像素% / 平均ΔL / 最大ΔL / 分带行列 + 相机/深度状态 + 报错）
  shots2/v10_shaftdiff_{tag}_{device}.png （ΔL×8 差图）
"""
import argparse, asyncio, base64, io, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}

PAIR_JS = r"""(() => {
  const E = window.__evo, c = document.querySelector('canvas');
  const g = E.reefWater.group; const sh = []; for (const x of g.children) if (x.renderOrder === 4 && x.visible) sh.push(x);
  const drawAll = () => { E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); };
  for (const s of sh) s.visible = false; drawAll(); const off = c.toDataURL('image/png');
  for (const s of sh) s.visible = true; drawAll(); const on = c.toDataURL('image/png');
  const q = E.qualityInfo();
  return JSON.stringify({ on: on, off: off, n: sh.length, tier: q.tier, all: q.shafts, vis: q.shaftsVisible });
})()"""

STATE_JS = r"""(() => { const E = window.__evo, P = E.player, cam = E.cam, Q = E.qualityInfo(), d = E.depthEnv();
  return JSON.stringify({ started: E.game.started, pitch: +cam.pitch.toFixed(2), yaw: +cam.yaw.toFixed(3), dist: +cam.dist.toFixed(2),
    foY: +cam.foY.toFixed(2), camPos: E.camera.position.toArray().map(v => +v.toFixed(2)),
    player: [+P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2)], tier: Q.tier, uRays: Q.uRays, uSat: Q.uSat, uCaust: Q.uCaust,
    shafts: Q.shafts, shaftsVisible: Q.shaftsVisible, fish: (E.fishSys.list || []).length, depth: d }); })()"""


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
    return {"meanDeltaL": round(sm / n, 2), "pctPixelsGt3": round(big / n * 100, 1), "maxDeltaL": mx, "rows8": rows, "cols8": cols}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("V10_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--tag", default="after")
    ap.add_argument("--devices", default="desktop,mobile")
    a = ap.parse_args()
    res = {"tag": a.tag}
    for dev in a.devices.split(","):
        w, h, q = DEVICES[dev]
        b = Browser(w, h, f"v10probe-{a.tag}-{dev}")
        await b.start()
        try:
            await b.goto(f"{a.base}?q={q}")
            for _ in range(240):
                if await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))") is True:
                    break
                await asyncio.sleep(0.25)
            await asyncio.sleep(1.0)
            await b.ev("(async () => { const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await sleep(2300); return 1; })()")
            st = await b.ev(STATE_JS)
            pair = await b.ev(PAIR_JS)
            fa = os.path.join(OUT, f"_v10probe_{a.tag}_{dev}_on.png"); fb = os.path.join(OUT, f"_v10probe_{a.tag}_{dev}_off.png")
            open(fa, "wb").write(base64.b64decode(pair["on"].split(",")[1])); open(fb, "wb").write(base64.b64decode(pair["off"].split(",")[1]))
            ds = diff_stats(fa, fb)
            from PIL import Image, ImageChops
            ImageChops.subtract(Image.open(fa).convert("L"), Image.open(fb).convert("L")).point(lambda p: min(255, p * 8)).save(os.path.join(OUT, f"v10_shaftdiff_{a.tag}_{dev}.png"))
            os.remove(fa); os.remove(fb)
            ds.update({"shaftsActive": pair["n"], "tier": pair["tier"], "shafts": pair["all"], "shaftsVisible": pair["vis"], "state": st})
            res[dev] = ds
            print(dev, {k: ds[k] for k in ("pctPixelsGt3", "meanDeltaL", "maxDeltaL")}, "state:", {k: st[k] for k in ("pitch", "camPos", "tier", "shaftsVisible")}, flush=True)
            errs = list(b.errs) + list(b.console_errors)
            res.setdefault("errors", []).extend(f"{dev}: {e}" for e in errs[:4])
        finally:
            await b.close()
    json.dump(res, open(os.path.join(OUT, f"v10_shaft_{a.tag}.json"), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())
