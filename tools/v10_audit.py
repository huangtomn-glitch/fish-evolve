#!/usr/bin/env python3
"""v10_audit.py —— 开局状态逐条光柱屏幕贡献审计（每条单独显示 vs 全关，同一帧）

用法: python3 tools/v10_audit.py --tag after
输出: shots2/v10_shaft_audit_{tag}.json
"""
import argparse, asyncio, base64, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}

# 同一帧：全关 → 逐条只开一个 → 全关，返回每条的截图（PNG dataURL）
AUDIT_JS = r"""(() => {
  const E = window.__evo, c = document.querySelector('canvas');
  const g = E.reefWater.group; const sh = []; for (const x of g.children) if (x.renderOrder === 4) sh.push(x);
  const vis0 = sh.map(x => x.visible);
  const drawAll = () => { E.renderer.setRenderTarget(E.post.rt); E.renderer.render(E.scene, E.camera); E.renderer.setRenderTarget(null); E.renderer.render(E.post.scene2, E.post.cam2); };
  for (const s of sh) s.visible = false; drawAll(); const off = c.toDataURL('image/png');
  const items = [];
  for (let i = 0; i < sh.length; i++) {
    const s = sh[i]; s.visible = true; drawAll();
    items.push({ i: i, pool: !!s.userData.pool, hero: s.userData.hero || 0, on: c.toDataURL('image/png') });
    s.visible = false;
  }
  for (let i = 0; i < sh.length; i++) sh[i].visible = vis0[i]; drawAll();
  return JSON.stringify({ off: off, items: items });
})()"""


def diff_pct(on_path, off_path, need=3):
    from PIL import Image
    ia = Image.open(on_path).convert("L"); ib = Image.open(off_path).convert("L")
    W, H = ia.size; pa = ia.load(); pb = ib.load()
    n = big = 0; sm = 0.0; mx = 0; x0, y0, x1, y1 = W, H, 0, 0
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            d = pa[x, y] - pb[x, y]; n += 1; sm += d
            if d > mx: mx = d
            if d >= need:
                big += 1
                if x < x0: x0 = x
                if x > x1: x1 = x
                if y < y0: y0 = y
                if y > y1: y1 = y
    return {"pct": round(big / n * 100, 2), "dL": round(sm / n, 3), "max": mx,
            "bbox": [round(x0 / W, 2), round(y0 / H, 2), round(x1 / W, 2), round(y1 / H, 2)] if big else None}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("V10_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--tag", default="after")
    ap.add_argument("--devices", default="desktop,mobile")
    a = ap.parse_args()
    res = {"tag": a.tag}
    for dev in a.devices.split(","):
        w, h, q = DEVICES[dev]
        b = Browser(w, h, f"v10audit-{a.tag}-{dev}")
        await b.start()
        try:
            await b.goto(f"{a.base}?q={q}")
            for _ in range(240):
                if await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))") is True:
                    break
                await asyncio.sleep(0.25)
            await asyncio.sleep(1.0)
            await b.ev("(async () => { const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await sleep(2300); return 1; })()")
            data = await b.ev(AUDIT_JS)
            fo = os.path.join(OUT, f"_v10audit_{a.tag}_{dev}_off.png")
            open(fo, "wb").write(base64.b64decode(data["off"].split(",")[1]))
            rows = []
            for it in data["items"]:
                fp = os.path.join(OUT, f"_v10audit_{a.tag}_{dev}_{it['i']}_on.png")
                open(fp, "wb").write(base64.b64decode(it["on"].split(",")[1]))
                st = diff_pct(fp, fo)
                st.update({"i": it["i"], "pool": it["pool"], "hero": it["hero"]})
                rows.append(st); os.remove(fp)
            os.remove(fo)
            rows.sort(key=lambda r: -r["pct"])
            res[dev] = rows
            print(dev, "active:", [(r["i"], "pool" if r["pool"] else ("hero" if r["hero"] else "shaft"), r["pct"], r["max"]) for r in rows if r["pct"] >= 0.3], flush=True)
        finally:
            await b.close()
    json.dump(res, open(os.path.join(OUT, f"v10_shaft_audit_{a.tag}.json"), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())
