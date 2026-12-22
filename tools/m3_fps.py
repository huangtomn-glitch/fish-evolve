#!/usr/bin/env python3
"""m3_fps.py —— 桌面 high 帧率对照（真实 index.html，1280×800 ?q=high；3×2s measureFps 取中位）。
用法: python3 tools/m3_fps.py --tag new   （仓库根目录起 http 服务 :8811）
"""
import argparse, asyncio, json, os, statistics, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import m3_check as M


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8811/index.html?q=high")
    ap.add_argument("--tag", default="new")
    ap.add_argument("--out", default=os.path.join(M.ROOT, "shots2"))
    a = ap.parse_args()
    b = M.Browser(1280, 800, tag="fps-" + a.tag)
    await b.start()
    try:
        await b.goto(a.url)
        await M.wait_ready(b)
        await b.ev("window.__evo.startGame(); 'ok'")
        await asyncio.sleep(2.5)
        vals = []
        for _ in range(3):
            v = await b.ev("window.__evo.measureFps(2000).then(v => v)")
            try: vals.append(float(v))
            except Exception: pass
        rec = {"tag": a.tag, "fps": vals, "median": round(statistics.median(vals), 1) if vals else None,
               "errs": await b.ev("JSON.stringify(window.__errs)"), "jsErrs": b.errs}
        out = os.path.join(a.out, f"m3_fps_{a.tag}.json")
        json.dump(rec, open(out, "w"), ensure_ascii=False)
        print(json.dumps(rec, ensure_ascii=False))
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
