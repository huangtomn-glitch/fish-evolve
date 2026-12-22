#!/usr/bin/env python3
"""v12_hide.py —— 逐对象隐藏定位：在指定屏幕区域里找出贡献亮青绿/黄绿像素的对象

用法: python3 tools/v12_hide.py --base http://127.0.0.1:8811/index.html --tag after --box 840,315,895,370 [--mode tree|hide] [--max 80]
输出: shots2/v12_hide_{tag}.json（每个被隐藏单元的 region ΔRGB/ΔL 与命中像素数）
"""
import argparse, asyncio, base64, json, os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
WAIT_READY = "!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))"
START = "(async () => { const E = window.__evo, s = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await s(2300); return 1; })()"

DRAW = "(() => { const E = window.__evo, c = document.querySelector('canvas'); E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); return c.toDataURL('image/png'); })()"

# 收集可隐藏单元：场景直接子 Group/InstancedMesh/Mesh（含 glbZoneGroups 等）
COLLECT = r"""(() => {
  const E = window.__evo, out = [];
  const matOf = o => { const m = o.material; return m ? (m.name || m.type) : ''; };
  const info = (o, path) => {
    let meshes = 0, mats = {};
    o.traverse(x => { if (x.isMesh) { meshes++; const k = matOf(x); mats[k] = (mats[k] || 0) + 1; } });
    return { path, name: o.name || '', type: o.type, meshes, mats, vis: o.visible };
  };
  E.scene.children.forEach((c, i) => {
    if (!(c.isMesh || c.isGroup || c.isInstancedMesh || c.isPoints || c.isSprite)) return;
    out.push({ idx: i, ...info(c, 'scene.children[' + i + ']') });
    if (c.isGroup) c.children.forEach((d, j) => {
      if (!(d.isMesh || d.isGroup)) return;
      out.push({ idx: i, sub: j, ...info(d, 'scene.children[' + i + '].children[' + j + ']') });
    });
  });
  return JSON.stringify(out);
})()"""

HIDE = r"""((idx, sub) => { const c = window.__evo.scene.children[idx]; const o = (sub === null) ? c : c.children[sub]; o.visible = false; return 1; })"""
SHOW = r"""((idx, sub) => { const c = window.__evo.scene.children[idx]; const o = (sub === null) ? c : c.children[sub]; o.visible = true; return 1; })"""


def decode(data_url):
    p = os.path.join(os.path.dirname(OUT), "shots2", "_v12hide_tmp.png")
    open(p, "wb").write(base64.b64decode(data_url.split(",")[1]))
    return np.asarray(Image.open(p).convert("RGB")).astype(float)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8811/index.html")
    ap.add_argument("--tag", default="after")
    ap.add_argument("--box", default="840,315,895,370")
    ap.add_argument("--max", type=int, default=90)
    a = ap.parse_args()
    x0, y0, x1, y1 = map(int, a.box.split(","))
    b = Browser(1280, 800, f"v12hide-{a.tag}")
    await b.start()
    try:
        await b.goto(f"{a.base}?q=high")
        for _ in range(280):
            if await b.ev(WAIT_READY) is True: break
            await asyncio.sleep(0.25)
        await asyncio.sleep(0.8)
        await b.ev(START)
        await asyncio.sleep(0.5)
        units = await b.ev(COLLECT)
        if isinstance(units, str): units = json.loads(units)
        json.dump(units, open(os.path.join(OUT, f"v12_tree_{a.tag}.json"), "w"), ensure_ascii=False, indent=1)
        base = decode(await b.ev(DRAW))
        reg = base[y0:y1, x0:x1]
        r, g, bl = reg[..., 0], reg[..., 1], reg[..., 2]
        m = (g > 135) & (g > 1.22 * r) & (g > 1.18 * bl)
        print("units", len(units), "region greenPx", int(m.sum()), "meanRGB", reg.reshape(-1, 3).mean(0).round(1), "greenMean", reg[m].mean(0).round(1) if m.sum() else None)
        rows = []
        for u in units[:a.max]:
            idx, sub = u["idx"], u.get("sub", None)
            await b.ev("(() => { const c = window.__evo.scene.children[%d]; const o = %s; o.visible = false; return 1; })()" % (idx, "c" if sub is None else "c.children[%d]" % sub))
            img = decode(await b.ev(DRAW))
            await b.ev("(() => { const c = window.__evo.scene.children[%d]; const o = %s; o.visible = true; return 1; })()" % (idx, "c" if sub is None else "c.children[%d]" % sub))
            rr = img[y0:y1, x0:x1]
            d = np.abs(img[y0:y1, x0:x1] - reg).mean()
            # 区域内原来 green 像素的平均颜色变化
            gm = reg[m].mean(0) if m.sum() else np.zeros(3)
            gm2 = gg = rr[m].mean(0) if m.sum() else np.zeros(3)
            r2, g2, b2 = rr[..., 0], rr[..., 1], rr[..., 2]
            m2 = (g2 > 135) & (g2 > 1.22 * r2) & (g2 > 1.18 * b2) if False else ((g2 > 135) & (g2 > 1.22 * r2) & (g2 > 1.18 * b2))
            rows.append({"path": u["path"], "name": u["name"], "type": u["type"], "meshes": u["meshes"], "mats": u["mats"],
                         "dRegion": round(float(d), 2), "greenPxAfter": int(m2.sum()),
                         "beforeG": [round(float(v)) for v in gm], "afterG": [round(float(v)) for v in gg]})
        rows.sort(key=lambda r: -r["dRegion"])
        json.dump({"box": [x0, y0, x1, y1], "greenPx": int(m.sum()), "units": units, "results": rows}, open(os.path.join(OUT, f"v12_hide_{a.tag}.json"), "w"), ensure_ascii=False, indent=1)
        for r_ in rows[:14]:
            print(r_["dRegion"], r_.get("greenPxAfter"), r_["path"], r_["type"], r_["name"], r_["meshes"], list(r_["mats"].items())[:2], r_["beforeG"], "->", r_["afterG"])
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
