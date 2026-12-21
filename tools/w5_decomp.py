#!/usr/bin/env python3
"""w5_decomp.py —— w5 画面分解：同一帧里逐项关闭（光柱 / 后期焦散 / 屏幕光柱 uRays / 饱和度）
量出各层对 meanL / sat / colorfulness / nearWhite 的贡献，给「不过曝、不洗白」调参用。

用法：python3 tools/w5_decomp.py [--base URL] [--views reef,wreck,open] [--devices desktop]
输出：shots2/w5_decomp.json
"""
import argparse, asyncio, json, os, sys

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

JS_DECOMP = r"""(async () => {
  const E = window.__evo, c = document.querySelector('canvas');
  const W = 640, H = 400;
  const t = document.createElement('canvas'); t.width = W; t.height = H;
  const x2 = t.getContext('2d', { willReadFrequently: true });
  const drawAll = () => { E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); };
  const stats = () => {
    x2.drawImage(c, 0, 0, W, H);
    const d = x2.getImageData(0, 0, W, H).data;
    let L = 0, R = 0, G = 0, B = 0, nw = 0, n = 0, satS = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      L += 0.2126 * r + 0.7152 * g + 0.0722 * b; R += r; G += g; B += b; n++;
      if (Math.min(r, g, b) >= 235) nw++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b); satS += mx > 0 ? (mx - mn) / mx : 0;
    }
    return { meanL: +(L / n).toFixed(2), rgb: [Math.round(R / n), Math.round(G / n), Math.round(B / n)], sat: +(satS / n).toFixed(4), nearWhite: +(nw / n * 100).toFixed(3) };
  };
  const g = E.reefWater.group, sh = [];
  for (const x of g.children) if (x.renderOrder === 4) sh.push(x);
  const pu = E.post.mat.uniforms;
  const setSh = (v) => { for (const s of sh) s.visible = v; };
  const out = {};
  const step = (name, fn, undo) => { fn(); drawAll(); out[name] = stats(); undo(); };
  const baseSat = pu.uSat.value, baseCaust = pu.uCaust.value, baseRays = pu.uRays.value;
  drawAll(); out.all = stats();
  step('noShafts', () => setSh(false), () => setSh(true));
  step('noPostCaust', () => { pu.uCaust.value = 0; }, () => { pu.uCaust.value = baseCaust; });
  step('noShafts_noCaust', () => { setSh(false); pu.uCaust.value = 0; }, () => { setSh(true); pu.uCaust.value = baseCaust; });
  step('noRays', () => { pu.uRays.value = 0; }, () => { pu.uRays.value = baseRays; });
  step('noSat', () => { pu.uSat.value = 1.0; }, () => { pu.uSat.value = baseSat; });
  step('allOff', () => { setSh(false); pu.uCaust.value = 0; pu.uRays.value = 0; }, () => { setSh(true); pu.uCaust.value = baseCaust; pu.uRays.value = baseRays; });
  drawAll();
  return JSON.stringify(out);
})()"""

VIEWS = {
    "reef":  dict(px=0.0,  pz=-5.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-1.5708, pitch=0.17,  dist=1.25),
    "wreck": dict(px=29.0, pz=45.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-2.30,   pitch=0.14,  dist=1.45),
    "open":  dict(px=62.0, pz=22.0,  y="19.5", yaw=0.75, pitch=-0.27, dist=1.30),
}
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("W5_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--views", default="reef,wreck,open")
    ap.add_argument("--devices", default="desktop")
    ap.add_argument("--out", default="w5_decomp.json")
    a = ap.parse_args()
    res = {}
    for dev in a.devices.split(","):
        w, h, q = DEVICES[dev]
        b = Browser(w, h, f"w5dec-{dev}")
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
                r = await b.ev(JS_DECOMP)
                d = r if isinstance(r, dict) else json.loads(r)
                res[f"{dev}/{view}"] = d
                print(f"== {dev}/{view}")
                for k, s in d.items():
                    print(f"   {k:18s} meanL={s['meanL']:7.2f} sat={s['sat']:.4f} nw={s['nearWhite']:.3f}% rgb={s['rgb']}")
        finally:
            await b.close()
    json.dump(res, open(os.path.join(OUT, a.out), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())
