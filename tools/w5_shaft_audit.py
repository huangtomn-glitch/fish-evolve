#!/usr/bin/env python3
"""w5_shaft_audit.py —— 逐条光柱「在常规机位屏幕内的贡献」审计（w5 光柱可见性专项）。

同一帧状态（不推进时间）下：先全部隐藏光柱 → 基准截图；再逐条（renderOrder===4 的子节点：光柱面片 / 落沙光斑）
单独显示 → 截图；统计每条光柱单独造成的提亮像素占比、平均提亮、最大提亮、屏幕包围盒。
→ 判断「常规第三人称机位屏幕里是否有 3–5 条清晰但柔和的束」，并给出每条束的屏幕占比/亮度。

用法：python3 tools/w5_shaft_audit.py [--base URL] [--views reef,wreck] [--devices desktop,mobile] [--out w5_shaft_audit.json]
输出：shots2/w5_shaft_audit.json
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

# 逐条审计：在浏览器内把 WebGL 画布缩到 640×400 的 2D canvas 上读回亮度，做 on/off 差
JS_AUDIT = r"""(() => {
  const E = window.__evo, c = document.querySelector('canvas');
  const g = E.reefWater.group, sh = [];
  for (const x of g.children) if (x.renderOrder === 4) sh.push(x);
  const W = 640, H = 400;
  const t = document.createElement('canvas'); t.width = W; t.height = H;
  const x2 = t.getContext('2d', { willReadFrequently: true });
  const drawAll = () => { E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); };
  const lum = () => {
    x2.drawImage(c, 0, 0, W, H);
    const d = x2.getImageData(0, 0, W, H).data, L = new Float32Array(W * H);
    for (let i = 0, k = 0; i < d.length; i += 4, k++) L[k] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return L;
  };
  for (const s of sh) s.visible = false;
  drawAll(); const base = lum();
  const out = [];
  for (let i = 0; i < sh.length; i++) {
    const s = sh[i];
    s.visible = true; drawAll(); const on = lum(); s.visible = false;
    let cnt = 0, sum = 0, mx = 0, x0 = W, x1 = -1, y0 = H, y1 = -1, sumPos = 0, cntPos = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x, d = on[k] - base[k];
      if (d >= 3) { cnt++; sum += d; if (d > mx) mx = d; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (d > 0) { sumPos += d; cntPos++; }
    }
    const geo = s.geometry && s.geometry.parameters ? s.geometry.parameters : {};
    out.push({ i: i, pool: s.userData.pool ? 1 : 0, hero: s.userData.hero || 0,
      pct: +(cnt / (W * H) * 100).toFixed(2), meanD: +(sum / (W * H)).toFixed(3), maxD: +mx.toFixed(1),
      bbox: (x1 >= 0) ? [x0 / W, y0 / H, x1 / W, y1 / H].map(v => +v.toFixed(2)) : null,
      w: geo.width !== undefined ? +(+geo.width).toFixed(1) : null, h: geo.height !== undefined ? +(+geo.height).toFixed(1) : null,
      pos: s.position.toArray().map(v => +v.toFixed(1)), rz: +s.rotation.z.toFixed(2), ry: +s.rotation.y.toFixed(2), rw: +(s.rotation.x).toFixed(2),
      pw: +((s.userData.basePower || 0)).toFixed(2) });
  }
  for (const s of sh) s.visible = true;
  drawAll(); const allOn = lum();
  let aCnt = 0, aSum = 0, aMax = 0;
  for (let k = 0; k < W * H; k++) { const d = allOn[k] - base[k]; if (d >= 3) aCnt++; aSum += d; if (d > aMax) aMax = d; }
  const q = E.qualityInfo();
  return JSON.stringify({ n: sh.length, tier: q.tier, all: { pct: +(aCnt / (W * H) * 100).toFixed(2), meanD: +(aSum / (W * H)).toFixed(3), maxD: +aMax.toFixed(1) }, list: out });
})()"""

VIEWS = {
    "reef":  dict(px=0.0,  pz=-5.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-1.5708, pitch=0.17,  dist=1.25),
    "wreck": dict(px=29.0, pz=45.0,  y="E.env.seabedY(P.x, P.z) + 2.6", yaw=-2.30,   pitch=0.14,  dist=1.45),
}
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("W5_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--views", default="reef,wreck")
    ap.add_argument("--devices", default="desktop,mobile")
    ap.add_argument("--out", default="w5_shaft_audit.json")
    a = ap.parse_args()
    res = {}
    for dev in a.devices.split(","):
        w, h, q = DEVICES[dev]
        b = Browser(w, h, f"w5aud-{dev}")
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
                r = await b.ev(JS_AUDIT)
                d = r if isinstance(r, dict) else json.loads(r)
                if isinstance(d, dict) and '__jsErr' in d:
                    print("JS ERROR:", d['__jsErr'], flush=True); raise SystemExit(1)
                res[f"{dev}/{view}"] = d
                print(f"== {dev}/{view} tier={d['tier']} n={d['n']} all={d['all']}", flush=True)
                for s in d["list"]:
                    print("   ", json.dumps(s, ensure_ascii=False), flush=True)
        finally:
            await b.close()
    res["errors"] = []
    json.dump(res, open(os.path.join(OUT, a.out), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())
