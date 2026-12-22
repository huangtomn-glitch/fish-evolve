#!/usr/bin/env python3
"""v12_shafts.py —— 开局机位光柱投影/遮挡审计（v12）

对 reefwater.group 里 renderOrder=4 的每条 hero 斜束 / 光斑：
  · 束轴线（底→顶）取 25 个采样点，project 到屏幕坐标；统计落在屏幕中段（x,y ∈ 屏 1/3~2/3）的采样点
  · 每个采样点从相机做 raycast（忽略加色面片）判断是否被岩石/珊瑚/鱼等实体遮挡
  · FWHM（世界 m，按当前着色器剖面 exp(-x²·k) × 双边缘窗 估算）
  · 光斑：投影到屏幕 + 遮挡判定
输出: shots2/v12_shafts_{tag}.json
用法: python3 tools/v12_shafts.py --base http://127.0.0.1:8811/index.html --tag after [--dev desktop]
"""
import argparse, asyncio, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEV = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}
WAIT_READY = "!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))"
START = "(async () => { const E = window.__evo, s = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await s(2300); return 1; })()"

AUDIT = r"""(() => {
  const E = window.__evo, cam = E.camera, W = innerWidth, H = innerHeight;
  const g = E.reefWater.group, out = { W, H, camPos: cam.position.toArray().map(v => +v.toFixed(2)), shafts: [], pools: [], heroCount: 0 };
  const rc = new THREE.Raycaster(); const v3 = new THREE.Vector3();
  const roots = E.scene.children.filter(c => { try { rc.intersectObject(c, true); return true; } catch (e) { return false; } });
  const proj = (p) => { const v = p.clone().project(cam); return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H, v.z]; };
  const occluded = (worldPt) => {          // 从相机到该点的射线是否先撞到实体（忽略加色光柱/光斑）
    const dir = worldPt.clone().sub(cam.position); const dist = dir.length(); dir.normalize();
    rc.set(cam.position, dir); rc.far = dist - 0.15;
    const hs = rc.intersectObjects(roots, true);
    for (const h of hs) {
      if (!h.object.visible) continue;
      const m = h.object.material || {};
      if (m.blending === THREE.AdditiveBlending) continue;
      if (h.object === E.player.f || (h.object.parent && /fish/i.test(h.object.name || ''))) continue;
      return { d: +h.distance.toFixed(2), obj: h.object.name || h.object.type, mat: m.name || m.type || '' };
    }
    return null;
  };
  let idx = 0;
  for (const ch of g.children) {
    if (ch.renderOrder !== 4) continue;
    const m = ch.material, ud = ch.userData;
    if (ud.pool) {
      const c = ch.position.clone(); const s = proj(c);
      out.pools.push({ i: idx, pos: c.toArray().map(v => +v.toFixed(2)), power: +ud.basePower.toFixed(2), screen: [+s[0].toFixed(0), +s[1].toFixed(0), +s[2].toFixed(3)],
        inFrame: s[2] < 1 && s[0] >= 0 && s[0] <= W && s[1] >= 0 && s[1] <= H, occl: occluded(c),
        inMid: s[0] >= W / 3 && s[0] <= 2 * W / 3 && s[1] >= H / 3 && s[1] <= 2 * H / 3 });
    } else {
      const geo = ch.geometry.parameters || {};
      const h = geo.height || 0; const wworld = geo.width || 0;
      ch.updateMatrixWorld(true);
      const pts = [];
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;                  // 0=底(沙面) → 1=顶(水面)
        const lp = new THREE.Vector3(0, -h / 2 + h * t, 0).applyMatrix4(ch.matrixWorld);
        const s = proj(lp); const oc = occluded(lp);
        pts.push({ t: +t.toFixed(2), world: lp.toArray().map(v => +v.toFixed(2)), scr: [+s[0].toFixed(0), +s[1].toFixed(0)], z: +s[2].toFixed(3),
                   inFrame: s[2] < 1 && s[0] >= 0 && s[0] <= W && s[1] >= 0 && s[1] <= H,
                   inMid: s[2] < 1 && s[0] >= W / 3 && s[0] <= 2 * W / 3 && s[1] >= H / 3 && s[1] <= 2 * H / 3, occ: oc });
      }
      const inFrame = pts.filter(p => p.inFrame), inMid = pts.filter(p => p.inMid);
      const inMidUnocc = inMid.filter(p => !p.occ);
      // 束体解析 FWHM（world m）：exp(-(u)^2*k)，u∈[-.5,.5] → σ = w/(2√k)，FWHM_fit = 2√ln2 σ；边缘窗在 |u|>0.30 起收
      const k = ud.hero ? 9.5 : 7.5;
      const fwhmGauss = 2.3548 * wworld / Math.sqrt(2 * k);   // exp(-k·u²),u=x/w → σ=w/√(2k), FWHM=2.355σ=0.540·w (k=9.5)
      const visT = inMidUnocc.map(p => p.t);
      out.shafts.push({ i: idx, hero: ud.hero || 0, w: wworld, h: h, power: +(ud.basePower || 0).toFixed(2), fwhmGauss: +fwhmGauss.toFixed(2),
        center: ch.position.toArray().map(v => +v.toFixed(2)), rotY: +(ch.rotation.y).toFixed(2), rotZ: +(ch.rotation.z).toFixed(2),
        top: pts[24].world, bottom: pts[0].world,
        nInFrame: inFrame.length, nInMid: inMid.length, nMidUnocc: inMidUnocc.length,
        nMidUnoccFrame: inMidUnocc.filter(p => p.inFrame).length,
        visPRange: visT.length ? [Math.min(...visT), Math.max(...visT)] : null,
        midUnoccScr: inMidUnocc.slice(0, 12).map(p => ({ t: p.t, scr: p.scr })),
        occlObj: inMid.filter(p => p.occ).slice(0, 3).map(p => p.occ) });
      if (ud.hero) out.heroCount++;
    }
    idx++;
  }
  return JSON.stringify(out);
})()"""


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8811/index.html")
    ap.add_argument("--tag", default="after")
    ap.add_argument("--dev", default="desktop")
    a = ap.parse_args()
    w, h, q = DEV[a.dev]
    b = Browser(w, h, f"v12shaft-{a.tag}-{a.dev}")
    await b.start()
    try:
        await b.goto(f"{a.base}?q={q}")
        for _ in range(280):
            if await b.ev(WAIT_READY) is True: break
            await asyncio.sleep(0.25)
        await asyncio.sleep(0.8)
        await b.ev(START)
        await asyncio.sleep(0.5)
        r = await b.ev(AUDIT)
        if isinstance(r, str): r = json.loads(r)
        if not isinstance(r, dict) or "camPos" not in r:
            print("AUDIT ERR", r); return
        json.dump(r, open(os.path.join(OUT, f"v12_shafts_{a.tag}_{a.dev}.json"), "w"), ensure_ascii=False, indent=1)
        print("cam", r["camPos"], "shafts", len(r["shafts"]), "heroes", r["heroCount"], "pools", len(r["pools"]))
        for s in r["shafts"]:
            if s["hero"]:
                print("HERO", s["i"], "w", s["w"], "h", s["h"], "pw", s["power"], "FWHM~", s["fwhmGauss"], "top", s["top"], "bottom", s["bottom"],
                      "inMid", s["nInMid"], "unocc", s["nMidUnocc"], "visT", s["visPRange"], "occl", s["occlObj"][:1])
        for p in r["pools"]:
            if p["power"] > 0.2:
                print("POOL", p["i"], "pos", p["pos"], "pw", p["power"], "screen", p["screen"], "inFrame", p["inFrame"], "inMid", p["inMid"], "occl", p["occl"])
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
