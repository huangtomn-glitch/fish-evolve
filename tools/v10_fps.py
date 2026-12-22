#!/usr/bin/env python3
"""v10_fps.py —— 开局帧率 A/B（桌面 1280×800 ?q=high / 手机 390×844 ?q=medium）

用法: python3 tools/v10_fps.py --tag before --base http://127.0.0.1:8812/index.html
      python3 tools/v10_fps.py --tag after  --base http://127.0.0.1:8811/index.html
输出: shots2/v10_fps_{tag}.json
"""
import argparse, asyncio, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("V10_BASE", "http://127.0.0.1:8811/index.html"))
    ap.add_argument("--tag", default="after")
    ap.add_argument("--devices", default="desktop,mobile")
    a = ap.parse_args()
    res = {"tag": a.tag}
    for dev in a.devices.split(","):
        w, h, q = DEVICES[dev]
        b = Browser(w, h, f"v10fps-{a.tag}-{dev}")
        await b.start()
        try:
            await b.goto(f"{a.base}?q={q}")
            for _ in range(240):
                if await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))") is True:
                    break
                await asyncio.sleep(0.25)
            await asyncio.sleep(1.0)
            await b.ev("(async() => { const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await sleep(2300); return 1; })()")
            fps = [await b.ev("window.__evo.measureFps(2200)") for _ in range(6)]
            info = await b.ev("JSON.stringify(Object.assign({}, window.__evo.info, { q: window.__evo.qualityInfo(), dpr: devicePixelRatio }))")
            fps = [float(x) for x in fps]
            res[dev] = {"fps": fps, "median": round(sorted(fps)[len(fps) // 2], 1), "mean": round(sum(fps) / len(fps), 1), "info": info, "errors": (list(b.errs) + list(b.console_errors))[:4]}
            print(dev, "fps", fps, "median", res[dev]["median"], "calls", info.get("callsApprox") if isinstance(info, dict) else None, "tris", info.get("trisApprox") if isinstance(info, dict) else None, flush=True)
        finally:
            await b.close()
    json.dump(res, open(os.path.join(OUT, f"v10_fps_{a.tag}.json"), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    asyncio.run(main())
