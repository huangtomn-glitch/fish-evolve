#!/usr/bin/env python3
"""v9_fps.py —— 桌面/手机 帧率 A/B 对比（交替采样，降低机器噪声）；用法: python3 v9_fps.py --rootA ... --rootB ..."""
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
    b = Browser(w, h, f"w4fps-{tag}-{w}")
    try:
        await b.start()
        await b.goto(f"http://127.0.0.1:{port}/index.html?q={q}")
        for _ in range(240):
            if await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))") is True:
                break
            await asyncio.sleep(0.25)
        await asyncio.sleep(1.0)
        await b.ev("""(async () => { const E = window.__evo, P = E.player, cam = E.cam, s = (ms) => new Promise(r => setTimeout(r, ms));
          E.startGame(); await s(400); P.invuln = 1e9; P.x = 0; P.z = -5; P.y = E.env.seabedY(0, -5) + 2.6; P.vx = P.vy = P.vz = 0;
          cam.mode = 'orbit'; cam.yaw = -1.5708; cam.pitch = 0.17; cam.userDist = 1.25; cam.lx = P.x; cam.ly = P.y; cam.lz = P.z; return 1; })()""")
        await asyncio.sleep(2.5)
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
    ap.add_argument("--rootA", required=True)   # before
    ap.add_argument("--rootB", required=True)   # after
    ap.add_argument("--rounds", type=int, default=2)
    a = ap.parse_args()
    res = {}
    for dev, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        A, B = [], []
        for r in range(a.rounds):
            A += await one(a.rootA, w, h, q, f"{dev}-A{r}")
            B += await one(a.rootB, w, h, q, f"{dev}-B{r}")
        res[dev] = {"before": A, "after": B, "medianBefore": statistics.median(A), "medianAfter": statistics.median(B),
                    "meanBefore": round(statistics.mean(A), 1), "meanAfter": round(statistics.mean(B), 1)}
        res[dev]["deltaMeanPct"] = round((res[dev]["meanAfter"] / res[dev]["meanBefore"] - 1) * 100, 1)
        print(dev, json.dumps(res[dev]), flush=True)
    json.dump(res, open(os.path.join(os.path.dirname(HERE), "shots2", "r3_fps.json"), "w"), indent=1)


if __name__ == "__main__":
    asyncio.run(main())
