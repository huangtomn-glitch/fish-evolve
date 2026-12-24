#!/usr/bin/env python3
"""c4_ground.py —— v7.4 严格贴地验收实拍：前景环带珊瑚底部 vs 沙面特写（desktop 1280×800 ?q=high / mobile 390×844 ?q=medium）。

用法（仓库根目录）:
  python3 tools/c4_ground.py          # 拍 shots2/fl1_ground_desktop.png + shots2/fl1_ground_mobile.png
取景：开局后从窗口内选择 v10 前景环带里最大的一株 brain/table 珊瑚（就地表 seatY 已按底部 9 点 maxGap 下压），
      把玩家放到它与出生点之间 3.5m 处俯视其底部与沙面交界；低机位（pitch 0.10 / userDist 0.62）。
环境：TMPDIR=/tmp/fl1tmp、SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization"。
"""
import functools
import http.server
import os
import socketserver
import subprocess
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOT = os.path.expanduser("~/agent-lab/fuyu-qingting/tools/shot.py")
OUT = os.path.join(ROOT, "shots2")

JS = r"""(() => { const E = window.__evo, P = E.player, Z = window.__zones, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => {
    if (!E.game.started) E.startGame();
    await sleep(700);
    P.invuln = 1e9;
    const cs = (Z && Z.flora && Z.flora.coral) || [];
    let best = null, bs = -1;
    for (const c of cs) {
      const r2 = c.x * c.x + c.z * c.z;
      if (r2 < 64 || r2 > 484) continue;
      if (c.kind !== 'brain' && c.kind !== 'table') continue;
      const sc = c.r + (c.fg ? 10 : 0);           // 优先 v10 前景环带
      if (sc > bs) { bs = sc; best = c; }
    }
    if (!best) best = { x: 8, z: -10, r: 1.5 };
    const L = Math.hypot(best.x, best.z) || 1, ux = best.x / L, uz = best.z / L;
    const d = best.r * 0.85 + 2.3;                // 站在珊瑚靠出生点一侧
    const px = best.x - ux * d, pz = best.z - uz * d;
    P.x = px; P.z = pz; P.y = E.playerMinY(px, pz) + 0.05; P.vx = P.vy = P.vz = 0;
    P.yaw = Math.atan2(-(best.z - pz), best.x - px);
    E.cam.pitch = 0.10; E.cam.userDist = 0.62; E.cam.manualT = -9;
    await sleep(1400);
    return JSON.stringify({ target: [ +best.x.toFixed(1), +best.z.toFixed(1) ], kind: best.kind || '?', fg: !!best.fg, r: +(+best.r).toFixed(2),
      player: [ +P.x.toFixed(1), +P.y.toFixed(2), +P.z.toFixed(1) ], cam: E.camera.position.toArray().map(v => +v.toFixed(1)) });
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
    out = os.path.join(OUT, f"fl1_ground_{name}.png")
    env = dict(os.environ, TMPDIR="/tmp/fl1tmp", SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization")
    cmd = [sys.executable, SHOT, f"http://127.0.0.1:{port}/index.html?q={q}", out, "--w", str(w), "--h", str(h),
           "--wait", "14000", "--wait2", "1800", "--js", JS]
    p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=160)
    print(f"[c4_ground/{name}] rc={p.returncode} {(p.stdout or '').strip()[-800:]} {(p.stderr or '')[-300:]}", flush=True)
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
