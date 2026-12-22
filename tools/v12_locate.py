#!/usr/bin/env python3
"""v12_locate.py —— 定位开局画面里「石柱上方荧光青绿方块」到底来自哪个对象

流程：真实开局 → 画布截图 → 找亮青绿/黄绿连通域 → 对每个域中心/若干采样点做 raycaster 命中测试
（列出前几个命中对象：材质名/几何名/实例号/命中点/距离/顶点色或实例色）
用法: python3 tools/v12_locate.py --base http://127.0.0.1:8811/index.html --tag after [--dev desktop]
输出: shots2/v12_locate_{tag}_{dev}.json (+ 截图 _v12loc_{tag}_{dev}.png)
"""
import argparse, asyncio, base64, json, os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEV = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}

WAIT_READY = "!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))"
START = "(async () => { const E = window.__evo, s = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await s(2300); return 1; })()"

RAY_JS = r"""
((pts) => {
  const E = window.__evo, W = innerWidth, H = innerHeight;
  const rc = new THREE.Raycaster();
  const out = [];
  for (const [sx, sy] of pts) {
    rc.setFromCamera(new THREE.Vector2(sx / W * 2 - 1, -(sy / H * 2 - 1)), E.camera);
    rc.far = 400;
    const hits = rc.intersectObjects(E.scene.children, true).filter(h => h.object.visible && !(h.object.material && h.object.material.blending === THREE.AdditiveBlending));
    out.push(hits.slice(0, 4).map(h => {
      const o = h.object, m = o.material || {};
      let col = null;
      try {
        if (h.instanceId !== undefined && o.isInstancedMesh && o.instanceColor) {
          const c = new THREE.Color(); o.getColorAt(h.instanceId, c); col = '#' + c.getHexString();
        } else if (m.color) col = '#' + m.color.getHexString();
      } catch (e) {}
      return { d: +h.distance.toFixed(2), obj: o.name || '(unnamed)', type: o.type, mat: m.name || m.type || '', col,
               inst: h.instanceId, uv: h.uv ? [+h.uv.x.toFixed(4), +h.uv.y.toFixed(4)] : null, pt: h.point.toArray().map(v => +v.toFixed(2)),
               geo: o.geometry && o.geometry.type, params: o.geometry && o.geometry.parameters ? JSON.parse(JSON.stringify(o.geometry.parameters)) : null };
    }));
  }
  return JSON.stringify(out);
})(%s)
"""


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8811/index.html")
    ap.add_argument("--tag", default="after")
    ap.add_argument("--dev", default="desktop")
    a = ap.parse_args()
    w, h, q = DEV[a.dev]
    b = Browser(w, h, f"v12loc-{a.tag}-{a.dev}")
    await b.start()
    try:
        await b.goto(f"{a.base}?q={q}")
        for _ in range(280):
            if await b.ev(WAIT_READY) is True: break
            await asyncio.sleep(0.25)
        await asyncio.sleep(0.8)
        await b.ev(START)
        await asyncio.sleep(0.6)
        png = await b.ev("(() => { const E = window.__evo, c = document.querySelector('canvas'); E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); return c.toDataURL('image/png'); })()")
        shot = os.path.join(OUT, f"_v12loc_{a.tag}_{a.dev}.png")
        open(shot, "wb").write(base64.b64decode(png.split(",")[1]))
        arr = np.asarray(Image.open(shot).convert("RGB")).astype(float)
        r, g, bl = arr[..., 0], arr[..., 1], arr[..., 2]
        # 亮青绿/黄绿：g 明显高于 r 和 b，且 g 亮度高（荧光感）
        m = (g > 135) & (g > 1.22 * r) & (g > 1.18 * bl)
        H, W = m.shape
        seen = np.zeros_like(m, bool)
        ys, xs = np.nonzero(m)
        comps = []
        for y0, x0 in zip(ys, xs):
            if seen[y0, x0]: continue
            st = [(y0, x0)]; seen[y0, x0] = True; pts = []
            while st:
                y, x = st.pop(); pts.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True; st.append((yy, xx))
            if len(pts) >= 60:
                p = np.array(pts); y0_, x0_ = p.min(0); y1_, x1_ = p.max(0)
                comps.append({"px": len(pts), "bbox": [int(x0_), int(y0_), int(x1_), int(y1_)],
                              "cx": float(p[:, 1].mean()), "cy": float(p[:, 0].mean()),
                              "meanRGB": [round(float(arr[p[:, 0], p[:, 1], k].mean())) for k in range(3)]})
        comps.sort(key=lambda c: -c["px"])
        comps = comps[:14]
        pts = []
        for c in comps:
            x0, y0, x1, y1 = c["bbox"]
            pts += [[round(c["cx"]), round(c["cy"])], [(x0 + x1) // 2, (y0 + y1) // 2],
                    [x0 + (x1 - x0) // 4, y0 + (y1 - y0) // 4], [x0 + (x1 - x0) * 3 // 4, y0 + (y1 - y0) * 3 // 4]]
        hits = await b.ev(RAY_JS % json.dumps(pts))
        hits = json.loads(hits) if isinstance(hits, str) else hits
        for i, c in enumerate(comps):
            c["samples"] = [{"sx": pts[4 * i + k][0], "sy": pts[4 * i + k][1], "hits": hits[4 * i + k]} for k in range(4)]
        # 额外：画面中心大石/石柱命中
        extra = [[W // 2, int(H * 0.55)], [W // 2, int(H * 0.62)], [W // 2, int(H * 0.40)]]
        eh = await b.ev(RAY_JS % json.dumps(extra))
        eh = json.loads(eh) if isinstance(eh, str) else eh
        st = await b.ev("JSON.stringify({pitch:+__evo.cam.pitch.toFixed(2),cam:__evo.camera.position.toArray().map(v=>+v.toFixed(2)),player:[+__evo.player.x.toFixed(2),+__evo.player.y.toFixed(2),+__evo.player.z.toFixed(2)],fov:__evo.camera.fov})")
        res = {"tag": a.tag, "dev": a.dev, "state": st, "comps": comps, "centerHits": [{"sx": extra[k][0], "sy": extra[k][1], "hits": eh[k]} for k in range(3)], "errors": []}
        json.dump(res, open(os.path.join(OUT, f"v12_locate_{a.tag}_{a.dev}.json"), "w"), ensure_ascii=False, indent=1)
        print(json.dumps({"state": st, "nComp": len(comps)}))
        for c in comps:
            top = c["samples"][0]["hits"][0] if c["samples"][0]["hits"] else None
            print(c["px"], c["bbox"], c["meanRGB"], "->", top)
        for k in range(3):
            print("CENTER", extra[k], eh[k][:2])
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
