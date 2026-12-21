#!/usr/bin/env python3
"""r1_flora_shot.py —— 桌面 1440×900、?envglb=0&q=high（纯程序化 Flora 珊瑚）拍「珊瑚花园广角 + 近景」，
同时量程序化珊瑚顶点色的斑驳/底部 AO 数值（mottleCoral 改前改后对比用；配合 git stash/还原 flora.js 跑两次）。

用法: python3 tools/r1_flora_shot.py --tag before|after --out shots2
输出: shots2/r1_coral_proc_<tag>.png（广角）、shots2/r1_coral_proc_<tag>_close.png（近景）、shots2/r1_flora_<tag>.json
"""
import argparse, asyncio, json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from r1_env_check import Browser, HARNESS  # noqa: E402

MOTTLE_JS = r"""JSON.stringify((() => {
  const F = DSF.Flora.instance; if (!F) return { err: 'no flora' };
  const out = {};
  for (const k in F.geo.coral) {
    let topS = 0, topN = 0, botS = 0, botN = 0, lum = [], aSwayMax = 0;
    F.geo.coral[k].forEach((g, gi) => {
      const p = g.attributes.position, c = g.attributes.color, n = p.count;
      let minY = 1e9, maxY = -1e9; for (let i = 0; i < n; i++) { const y = p.getY(i); if (y < minY) minY = y; if (y > maxY) maxY = y; }
      const h = Math.max(1e-6, maxY - minY);
      const lums = [];
      for (let i = 0; i < n; i++) {
        const y = p.getY(i); const L = 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
        lums.push(L); if ((y - minY) / h < 0.18) { botS += L; botN++; } else if ((y - minY) / h > 0.5) { topS += L; topN++; }
      }
      const mean = lums.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(lums.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n);
      lum.push({ v: gi, n: n, mean: +mean.toFixed(3), sd: +sd.toFixed(3), minY: +minY.toFixed(2), maxY: +maxY.toFixed(2) });
    });
    const bot = botN ? botS / botN : 0, top = topN ? topS / topN : 0;
    out[k] = { variants: lum, botLum: +bot.toFixed(3), topLum: +top.toFixed(3), botTopRatio: +(bot / Math.max(1e-6, top)).toFixed(3) };
  }
  return out;
})())"""


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--url", default="http://127.0.0.1:8932/index.html?envglb=0&q=high")
    a = ap.parse_args()
    b = Browser(1440, 900, "flora_" + a.tag)
    await b.start()
    try:
        await b.goto(a.url)
        t0 = time.time()
        while time.time() - t0 < 40:
            if await b.ev("!!(window.__evo && window.__zones && window.__envGlb)") is True: break
            await asyncio.sleep(0.3)
        await asyncio.sleep(1.0)
        await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.6)
        await b.ev(HARNESS); await asyncio.sleep(0.2)
        await b.ev("(() => { for (const id of ['hud','me','labels','vignette','hurt','flash','hint','zone-lock','mm-wrap','zoom-pad','move-pad','btn-dash','btn-stealth','fx','toast','combo-tag','hidden-tag']) { const e=document.getElementById(id); if(e) e.style.display='none'; } })()")
        mot = json.loads(await b.ev(MOTTLE_JS))
        info = json.loads(await b.ev("JSON.stringify({env: window.__envGlb && {enabled: __envGlb.enabled, base: window.__envGlb.base, state: __envGlb.state}, fish: [window.__glbReady, window.__glbFailed], flora: (() => { try { const c = DSF.Flora.stats(); return c && { ok: c.ok, bad: c.bad && c.bad.length, tris: c.totalTris, ms: c.msTotal }; } catch (e) { return String(e); } })()})"))
        # 固定机位（由 pick_views 采样选出：方差高、无遮挡）——改前改后逐像素可比
        VIEWS = [
            ("",        "112, 1.16, -30",          "108, -5.94, -57",  44),   # 珊瑚花园广角
            ("_close",  "-1.77, -4.92, -2.16",     "-6.7, -5.76, -7.1", 44),  # 核心珊瑚礁近景（r=2.70 的大珊瑚）
            ("_garden", "67.13, -3.77, -70.64",    "72.4, -5.9, -65.4", 44),  # 珊瑚花园近景（r=2.87）
        ]
        shots = []
        for suf, cam, tgt in [(v[0], v[1], v[2]) for v in VIEWS]:
            fov = [v[3] for v in VIEWS if v[0] == suf][0]
            await b.ev(f"window.__R1.look({cam}, {tgt}, {fov})"); await asyncio.sleep(0.45)
            p = os.path.join(a.out, f"r1_coral_proc_{a.tag}{suf}.png"); await b.shot(p); shots.append(p)
        res = {"tag": a.tag, "info": info, "mottle": mot, "views": VIEWS, "shots": shots, "errs": b.errs}
        json.dump(res, open(os.path.join(a.out, f"r1_flora_{a.tag}.json"), "w"), ensure_ascii=False, indent=1)
        print(json.dumps({"info": info, "errs": b.errs, "shots": shots}, ensure_ascii=False))
        for k, v in mot.items():
            print(f"  {k:<8} bot/top={v['botTopRatio']:.3f} bot={v['botLum']:.3f} top={v['topLum']:.3f} sd={[x['sd'] for x in v['variants']]}")
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
