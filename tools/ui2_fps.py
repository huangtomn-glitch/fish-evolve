#!/usr/bin/env python3
"""ui2_fps.py —— v5.9 高级感 UI 的帧率 A/B 对比（同 v12_fps：交替采样；A=改前 root、B=改后 root）

用法: python3 tools/ui2_fps.py --rootA /tmp/ui2_before --rootB . --rounds 2（B 机位含 HUD 毛玻璃/渐变条/按钮高光）
输出: shots2/ui2_fps.json（desktop 1280×800 ?q=high / mobile 390×844 ?q=medium，5×2.2s 采样 × rounds）
"""
import argparse, asyncio, os, sys, json, statistics, threading, functools, http.server, socketserver

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root):
    h = functools.partial(Quiet, directory=root)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def one(root, w, h, q, tag):
    srv, port = serve(root)
    b = Browser(w, h, f"v12fps-{tag}-{w}")
    try:
        await b.start()
        await b.goto(f"http://127.0.0.1:{port}/index.html?q={q}")
        for _ in range(240):
            if await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.lite ? 11 : 14))") is True:
                break
            await asyncio.sleep(0.25)
        await asyncio.sleep(1.0)
        # 真实开局（不干预相机）：与 v12_shots.py 同一机位
        await b.ev("(async () => { const E = window.__evo, s = (ms) => new Promise(r => setTimeout(r, ms)); if (!E.game.started) E.startGame(); await s(1500); return 1; })()")
        await asyncio.sleep(1.0)
        out = []
        for _ in range(5):
            out.append(await b.ev("window.__evo.measureFps(2200)"))
            await asyncio.sleep(0.25)
        return out
    finally:
        await b.close()
        srv.shutdown()


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rootA", required=True)
    ap.add_argument("--rootB", required=True)
    ap.add_argument("--rounds", type=int, default=2)
    a = ap.parse_args()
    res = {}
    for dev, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        A, B = [], []
        for r in range(a.rounds):
            A += await one(a.rootA, w, h, q, f"{dev}-A{r}")
            B += await one(a.rootB, w, h, q, f"{dev}-B{r}")
        res[dev] = {"before": A, "after": B, "medianBefore": statistics.median(A), "medianAfter": statistics.median(B),
                    "meanBefore": round(statistics.mean(A), 2), "meanAfter": round(statistics.mean(B), 2)}
        res[dev]["deltaMeanPct"] = round((res[dev]["meanAfter"] / res[dev]["meanBefore"] - 1) * 100, 1)
        print(dev, json.dumps(res[dev]), flush=True)
    json.dump(res, open(os.path.join(os.path.dirname(HERE), "shots2", "ui2_fps.json"), "w"), indent=1)


if __name__ == "__main__":
    asyncio.run(main())
