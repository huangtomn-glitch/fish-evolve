#!/usr/bin/env python3
"""w5_sand_vis.py —— 机位「沙地可见图」探针：在相机周围按极坐标采样沙面点，投影到屏幕并 raycast 判遮挡，
列出屏幕内且未被遮挡的沙面点（给光柱落点/焦散可见区选址用）。

用法：python3 tools/w5_sand_vis.py [--base URL] [--view wreck] [--device desktop]
"""
import argparse, asyncio, json, os, sys, math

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
  await sleep(2200);
  return 1;
})()"""

JS_MAP = r"""( (rMin, rMax, nR, nA) => {
  const E = window.__evo, cam = E.camera, T = window.THREE;
  cam.updateMatrixWorld();
  const v = new T.Vector3(), rc = new T.Raycaster(), out = [];
  const cp = cam.position.clone();
  const meshes = [];
  E.scene.traverse(o => { if (o.isMesh && o.visible && !(o.material && o.material.transparent)) meshes.push(o); });   // 透明面片（水面/光柱/光斑）不参与遮挡判定
  for (let ri = 0; ri < nR; ri++) {
    const rad = rMin + (rMax - rMin) * (ri + 0.5) / nR;
    for (let ai = 0; ai < nA; ai++) {
      const ang = ai / nA * Math.PI * 2;
      const x = cp.x + Math.cos(ang) * rad, z = cp.z + Math.sin(ang) * rad;
      const y = E.env.seabedY(x, z) + 0.25;
      v.set(x, y, z).project(cam);
      if (v.x < -0.98 || v.x > 0.98 || v.y < -0.98 || v.y > 0.98 || v.z > 1 || v.z < -1) continue;
      const dir = new T.Vector3(x, y, z).sub(cp); const dist = dir.length(); dir.normalize();
      rc.set(cp, dir); rc.far = dist - 0.4;
      const hit = rc.intersectObjects(meshes, false);
      if (hit.length > 0) continue;
      out.push({ x: +x.toFixed(1), z: +z.toFixed(1), r: +rad.toFixed(1), sx: +((v.x * 0.5 + 0.5)).toFixed(2), sy: +((-v.y * 0.5 + 0.5)).toFixed(2) });
    }
  }
  return JSON.stringify({ cam: cp.toArray().map(a => +a.toFixed(1)), n: out.length, pts: out });
})(2.0, 16.0, 14, 36)"""

VIEWS = {
    "reef":  dict(px=0.0,  pz=-5.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-1.5708, pitch=0.17,  dist=1.25),
    "wreck": dict(px=29.0, pz=45.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-2.30,   pitch=0.14,  dist=1.45),
}
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("W5_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--view", default="wreck")
    ap.add_argument("--device", default="desktop")
    ap.add_argument("--out", default="w5_sand_vis.json")
    a = ap.parse_args()
    w, h, q = DEVICES[a.device]
    b = Browser(w, h, f"w5map-{a.device}")
    await b.start()
    try:
        await b.goto(f"{a.base}?q={q}")
        for _ in range(240):
            if await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= 7)") is True:
                break
            await asyncio.sleep(0.25)
        await asyncio.sleep(1.0)
        v = VIEWS[a.view]
        js = JS_VIEW.replace("%PX%", str(v["px"])).replace("%PZ%", str(v["pz"])).replace("%Y%", v["y"]) \
            .replace("%YAW%", str(v["yaw"])).replace("%PITCH%", str(v["pitch"])).replace("%DIST%", str(v["dist"]))
        await b.ev(js)
        r = await b.ev(JS_MAP)
        d = r if isinstance(r, dict) else json.loads(r)
        pts = d["pts"]
        print("cam", d["cam"], "visible sand pts", d["n"])
        # 按屏幕 3x3 分区列出代表点
        for gy in range(3):
            for gx in range(3):
                sel = [p for p in pts if int(p["sx"] * 3) == gx and int(p["sy"] * 3) == gy]
                sel.sort(key=lambda p: p["r"])
                print(f"  cell({gx},{gy}) n={len(sel)}:", " ".join(f"({p['x']},{p['z']} r{p['r']} s{p['sx']},{p['sy']})" for p in sel[:6]))
        json.dump(d, open(os.path.join(OUT, a.out), "w"), indent=1)
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
