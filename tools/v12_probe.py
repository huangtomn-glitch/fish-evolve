#!/usr/bin/env python3
"""v12_probe.py —— 开局同帧「光柱开/关」差分 + 斜束结构审计（v12）

用法:
  python3 tools/v12_probe.py --tag before --base http://127.0.0.1:8811/index.html
  python3 tools/v12_probe.py --tag after  --base http://127.0.0.1:8811/index.html
输出:
  shots2/v12_shaft_{tag}.json     每个 device：全开/全关/仅 hero3/其余束 的提亮像素% / 平均ΔL / 峰值ΔL
                                  + 差图斜条连通域（面积≥0.04% 屏、主轴倾角）数量与明细
  shots2/v12_shaftdiff_{tag}_{device}.png   ΔL×8 差图（全开 − 全关）
  shots2/v12_shaftdiff_{tag}_{device}_hero.png   hero3 差图
"""
import argparse, asyncio, base64, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}

PAIR_JS = r"""(() => {
  const E = window.__evo, c = document.querySelector('canvas');
  const g = E.reefWater.group; const sh = [];
  for (const x of g.children) if (x.renderOrder === 4) sh.push(x);
  const vis0 = sh.map(x => x.visible);
  const drawAll = () => { E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); };
  const setVis = (fn) => { for (let i = 0; i < sh.length; i++) sh[i].visible = vis0[i] && fn(sh[i]); };
  drawAll();
  setVis(() => false); drawAll(); const off = c.toDataURL('image/png');
  setVis(() => true); drawAll(); const on = c.toDataURL('image/png');
  setVis(s => !!s.userData.hero); drawAll(); const hero = c.toDataURL('image/png');
  setVis(s => !s.userData.hero); drawAll(); const rest = c.toDataURL('image/png');
  setVis(() => true); drawAll();
  const q = E.qualityInfo();
  const heroes = sh.filter(s => s.userData.hero).map(s => s.userData.hero);
  return JSON.stringify({ on: on, off: off, hero: hero, rest: rest, n: sh.length, nHero: heroes.length,
    nPool: sh.filter(s => s.userData.pool).length, tier: q.tier, all: q.shafts, vis: q.shaftsVisible });
})()"""

STATE_JS = r"""(() => { const E = window.__evo, P = E.player, cam = E.cam, Q = E.qualityInfo(), d = E.depthEnv();
  return JSON.stringify({ started: E.game.started, pitch: +cam.pitch.toFixed(2), yaw: +cam.yaw.toFixed(3), dist: +cam.dist.toFixed(2),
    foY: +cam.foY.toFixed(2), camPos: E.camera.position.toArray().map(v => +v.toFixed(2)),
    player: [+P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2)], tier: Q.tier, uRays: Q.uRays, uSat: Q.uSat, uCaust: Q.uCaust,
    shafts: Q.shafts, shaftsVisible: Q.shaftsVisible, fish: (E.fishSys.list || []).length, depth: d }); })()"""


def _lum(path):
    from PIL import Image
    import numpy as np
    a = np.asarray(Image.open(path).convert("RGB")).astype(float)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def _comp_stats(mask, W, H, min_area, thresh_angle=(20.0, 70.0)):
    """BFS 连通域：返回面积/bbox/主轴倾角（度，0=水平，±90=竖直）列表（仅面积≥min_area 的域）。"""
    import numpy as np
    seen = np.zeros_like(mask, bool)
    ys, xs = np.nonzero(mask)
    comps = []
    Hh, Ww = mask.shape
    for y0, x0 in zip(ys, xs):
        if seen[y0, x0]:
            continue
        stack = [(y0, x0)]; seen[y0, x0] = True; pts = []
        while stack:
            y, x = stack.pop(); pts.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < Hh and 0 <= xx < Ww and mask[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True; stack.append((yy, xx))
        if len(pts) < min_area:
            continue
        p = np.array(pts, float); cy, cx = p.mean(0)
        cov = np.cov(np.stack([p[:, 1] - cx, p[:, 0] - cy]))
        w, v = np.linalg.eigh(cov)
        major = v[:, int(np.argmax(w))]
        ang = np.degrees(np.arctan2(major[1], major[0]))   # 图像坐标 y 向下；取 [-90,90]
        if ang > 90: ang -= 180
        if ang < -90: ang += 180
        elong = float(np.sqrt(max(w) / max(1e-6, min(w))))
        comps.append({"areaPct": round(len(pts) / (W * H) * 100, 2),
                      "bbox": [int(p[:, 1].min()), int(p[:, 0].min()), int(p[:, 1].max()), int(p[:, 0].max())],
                      "angleDeg": round(float(ang), 1), "elong": round(elong, 1),
                      "diag": bool(thresh_angle[0] <= abs(ang) <= thresh_angle[1] and elong >= 1.5)})
    comps.sort(key=lambda c: -c["areaPct"])
    return comps


def diff_stats(fa, fb, dd_png=None, stripe=True):
    import numpy as np
    la, lb = _lum(fa), _lum(fb)
    d = la - lb
    H, W = d.shape
    from PIL import Image as _Im
    iy, ix = np.unravel_index(np.argmax(d), d.shape)
    _a = np.asarray(_Im.open(fa).convert("RGB")); _b = np.asarray(_Im.open(fb).convert("RGB"))
    st = {"meanDeltaL": round(float(d.mean()), 2), "pctPixelsGt3": round(float((d >= 3).mean() * 100), 1),
          "maxDeltaL": round(float(d.max()), 1), "pctPixelsGt8": round(float((d >= 8).mean() * 100), 1),
          "maxAt": [int(ix), int(iy)], "maxRgb": [int(v) for v in _a[iy, ix]], "offRgb": [int(v) for v in _b[iy, ix]]}
    if dd_png:
        from PIL import Image
        Image.fromarray(np.clip(d * 8, 0, 255).astype(np.uint8)).save(dd_png)
    if stripe:
        m = d >= 8          # 束亮核（ΔL≥8）：弱尾（3~7）会把相邻两束的晕连成一片，亮核才是「能数出来的斜条」
        # 只在 2x 下采样上找连通域（快）
        m2 = m[::2, ::2]
        comps = _comp_stats(m2, W // 2, H // 2, max(60, int(0.0004 * W * H)))
        st["stripeCount"] = sum(1 for c in comps if c["diag"])
        st["topComps"] = comps[:8]
    return st


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("V11_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--tag", default="after")
    ap.add_argument("--devices", default="desktop,mobile")
    a = ap.parse_args()
    res = {"tag": a.tag}
    for dev in a.devices.split(","):
        w, h, q = DEVICES[dev]
        b = Browser(w, h, f"v12probe-{a.tag}-{dev}")
        await b.start()
        try:
            await b.goto(f"{a.base}?q={q}")
            for _ in range(280):
                ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))")
                if ok is True:
                    break
                await asyncio.sleep(0.25)
            await asyncio.sleep(0.8)
            await b.ev("(async () => { const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await sleep(2300); return 1; })()")
            st = await b.ev(STATE_JS)
            pair = await b.ev(PAIR_JS)
            paths = {}
            for k in ("on", "off", "hero", "rest"):
                p = os.path.join(OUT, f"_v12probe_{a.tag}_{dev}_{k}.png")
                open(p, "wb").write(base64.b64decode(pair[k].split(",")[1]))
                paths[k] = p
            ds = diff_stats(paths["on"], paths["off"], os.path.join(OUT, f"v12_shaftdiff_{a.tag}_{dev}.png"), stripe=True)
            dh = diff_stats(paths["hero"], paths["off"], os.path.join(OUT, f"v12_shaftdiff_{a.tag}_{dev}_hero.png"), stripe=True)
            dr = diff_stats(paths["rest"], paths["off"], stripe=False)
            tot = max(1e-6, ds["meanDeltaL"])
            ds["heroShare"] = round(dh["meanDeltaL"] / tot, 3)         # hero 3 条净贡献 / 全部光柱净贡献
            ds["heroStripeCount"] = dh["stripeCount"]
            ds["hero"] = {k: dh[k] for k in ("meanDeltaL", "pctPixelsGt3", "maxDeltaL", "pctPixelsGt8", "stripeCount", "topComps")}
            ds["rest"] = {k: dr[k] for k in ("meanDeltaL", "pctPixelsGt3", "maxDeltaL", "pctPixelsGt8")}
            ds.update({"shaftsActive": pair["n"], "nHero": pair["nHero"], "nPool": pair["nPool"], "tier": pair["tier"],
                       "shafts": pair["all"], "shaftsVisible": pair["vis"], "state": st})
            for p in paths.values():
                os.remove(p)
            res[dev] = ds
            print(dev, {k: ds[k] for k in ("pctPixelsGt3", "meanDeltaL", "maxDeltaL", "heroShare", "stripeCount", "heroStripeCount")},
                  "n", pair["n"], "hero", pair["nHero"], "state:", {k: st[k] for k in ("pitch", "camPos", "tier", "shaftsVisible")}, flush=True)
            errs = list(b.errs) + list(b.console_errors)
            res.setdefault("errors", []).extend(f"{dev}: {e}" for e in errs[:4])
        finally:
            await b.close()
    json.dump(res, open(os.path.join(OUT, f"v12_shaft_{a.tag}.json"), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())
