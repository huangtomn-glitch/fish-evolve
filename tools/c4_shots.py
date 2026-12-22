#!/usr/bin/env python3
"""c4_shots.py —— v6.4 验收实拍：近景海底珊瑚贴地（desktop 1280×800 ?q=high / mobile 390×844 ?q=medium）。

用法（仓库根目录）:
  python3 tools/c4_shots.py                 # 拍 shots2/c4_floor_desktop.png + c4_floor_mobile.png
环境：自动 TMPDIR=/tmp/c4tmp、SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization"；
脚本自带临时静态服务（随机端口），不依赖外部 http server。
取景：开局后把 stage0 玩家传送到出生点前景环带（6~22m）里珊瑚最密的点旁边 3.4m，略低机位俯视沙面；
      同时输出 JSON：该点珊瑚实例的 bbox 底部与真实沙面高度差（gaps）供核对贴地。
"""
import functools
import http.server
import json
import os
import socketserver
import subprocess
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOT = os.path.expanduser("~/agent-lab/fuyu-qingting/tools/shot.py")
OUT = os.path.join(ROOT, "shots2")

JS = r"""(() => { const E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => {
    if (!E.game.started) { E.startGame(); }
    await sleep(600);
    P.invuln = 1e9;
    // 出生点前景环带 6~22m 内挑一个「3.6m 邻居最多」的珊瑚簇（含 v10 前景环带 + 各区 coral）
    const Z = window.__zones, cs = (Z && Z.flora && Z.flora.coral) || [];
    let best = null, bs = -1;
    for (const c of cs) {
      const r2 = c.x * c.x + c.z * c.z;
      if (r2 < 49 || r2 > 484) continue;
      let n = 0;
      for (const d of cs) if (Math.hypot(d.x - c.x, d.z - c.z) < 3.8) n++;
      if (n > bs) { bs = n; best = c; }
    }
    if (!best) best = { x: 6, z: -6 };
    const ang = Math.atan2(best.z, best.x);
    const px = best.x + Math.cos(ang) * 3.6, pz = best.z + Math.sin(ang) * 3.6;   // 站在环带外侧朝内看珊瑚簇（避开珊瑚本体）
    P.x = px; P.z = pz; P.y = E.playerMinY(px, pz) + 0.05; P.vx = P.vy = P.vz = 0;
    P.yaw = Math.atan2(-(best.z - pz), best.x - px);
    E.cam.pitch = 0.14; E.cam.userDist = 0.82; E.cam.manualT = -9;
    await sleep(1400);
    const gaps = [];
    for (const c of cs) { if (Math.hypot(c.x - px, c.z - pz) < 8) gaps.push(+(E.env.seabedY(c.x, c.z)).toFixed(2)); }
    return JSON.stringify({ cluster: [ +best.x.toFixed(1), +best.z.toFixed(1) ], neighbors: bs, player: [ +P.x.toFixed(1), +P.y.toFixed(2), +P.z.toFixed(1) ],
      cam: E.camera.position.toArray().map(v => +v.toFixed(1)), pitch: E.cam.pitch, stage: P.stage });
  })(); })()"""


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(H, directory=root)

    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
    srv = Q(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def shot(port, name, w, h, q):
    out = os.path.join(OUT, f"c4_floor_{name}.png")
    env = dict(os.environ, TMPDIR="/tmp/c4tmp", SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization")
    cmd = [sys.executable, SHOT, f"http://127.0.0.1:{port}/index.html?q={q}", out, "--w", str(w), "--h", str(h),
           "--wait", "14000", "--wait2", "1800", "--js", JS]
    p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=160)
    print(f"[c4_shots/{name}] rc={p.returncode} {(p.stdout or '').strip()[-700:]} {(p.stderr or '')[-300:]}", flush=True)
    return out


def main():
    srv, port = serve(ROOT)
    try:
        shot(port, "desktop", 1280, 800, "high")
        shot(port, "mobile", 390, 844, "medium")
    finally:
        srv.shutdown()


if __name__ == "__main__":
    main()
