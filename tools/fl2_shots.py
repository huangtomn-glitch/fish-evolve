#!/usr/bin/env python3
"""fl2_shots.py —— v7.6 悬浮物贴地 before/after 近景实拍（WORLD-013 留档）。

对 3 处旧版悬浮最明显的位置拍同机位近景（同一 target / yaw / 相机距离）：
  1) (37.2, -43.5)  rd.coral  —— 旧：挂在远海剪影圆柱上，底离沙 10.6m（开阔水域正上方悬空）
  2) (-30.2, -22.1) rd.moss   —— 旧：挂在核心礁石椭球侧面，底离沙 2.0m（礁石旁悬空苔藓片）
  3) (57.7, -5.2)   rd.grass  —— 旧：挂在硬珊瑚圆柱上，底离沙 1.0m（珊瑚站上方悬空海草）

用法:
  python3 tools/fl2_shots.py --tag after
  python3 tools/fl2_shots.py --root /tmp/fl2before --tag before     # 旧版（HEAD=v7.5）快照目录
输出 shots2/fl2_{tag}_{1,2,3}.png + shots2/fl2_{tag}.png（3 格拼图）+ shots2/fl2_shots_report.json
"""
import argparse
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
SHOT = os.path.join(HERE, "shot.py")
OUT = os.path.join(ROOT, "shots2")

# (名称, 目标 x, 目标 y(旧版悬浮物中心), 目标 z, 相机 yaw)
# y = 旧版悬浮物中心高度（旧探针 cGap + 高度/2；沙面高度在工具里按 env.seabedY 复核）
SPOTS = [
    ("1_rd_coral_open", 37.20, 5.00, -43.53, 0.55),
    ("2_rd_moss_rock", -30.18, -4.90, -22.13, -0.75),
    ("3_rd_grass_coral", 57.70, -5.30, -5.15, 0.35),
]

JS = r"""(() => { const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => {
    if (!E.game.started) { E.startGame(); await sleep(650); }
    E.game.spawnT = 1e9; E.game.predT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.safeT = 0;
    const T = [__TX__, __TY__, __TZ__], yaw = __YAW__;          // yaw = 相机方位（相机在 target + (sin,cos)*dist 一侧看向目标）
    const px = T[0] - Math.sin(yaw) * 2.6, pz = T[2] - Math.cos(yaw) * 2.6, py = T[1] - 0.9;
    const pyaw = Math.atan2(-(T[2] - pz), T[0] - px);          // 鱼头朝目标（跟随相机自动摆到鱼尾后方 → 视线 = 鱼→目标）
    clearInterval(window.__fl2pin);
    window.__fl2pin = setInterval(() => {
      P.x = px; P.z = pz; P.y = py; P.vx = P.vy = P.vz = 0; P.yaw = pyaw; P.invuln = 1e9; P.dir = 1;
      cam.pitch = 0.05; cam.userDist = 0.72; cam.manualT = -9;
    }, 16);
    await sleep(1900);
    const v = new THREE.Vector3(); E.camera.getWorldDirection(v);
    const dx = T[0] - E.camera.position.x, dy = T[1] - E.camera.position.y, dz = T[2] - E.camera.position.z, dl = Math.hypot(dx, dy, dz);
    return JSON.stringify({ target: T, cam: E.camera.position.toArray().map(x => +x.toFixed(2)), dist: +dl.toFixed(2),
      angDeg: +(Math.acos(Math.max(-1, Math.min(1, (v.x * dx + v.y * dy + v.z * dz) / dl))) * 180 / Math.PI).toFixed(1),
      sand: +E.env.seabedY(T[0], T[2]).toFixed(2), errs: (window.__errs || []).slice(0, 3) });
  })(); })()"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root):
    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
        daemon_threads = True
    srv = Q(("127.0.0.1", 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=ROOT)
    ap.add_argument("--tag", default="after")
    ap.add_argument("--w", type=int, default=1280)
    ap.add_argument("--h", type=int, default=800)
    ap.add_argument("--q", default="high")
    a = ap.parse_args()
    srv, port = serve(a.root)
    report = []
    try:
        for i, (nm, tx, ty, tz, yaw) in enumerate(SPOTS):
            out = os.path.join(OUT, f"fl2_{a.tag}_{i + 1}.png")
            js = JS.replace("__TX__", str(tx)).replace("__TY__", str(ty)).replace("__TZ__", str(tz)).replace("__YAW__", str(yaw))
            env = dict(os.environ, TMPDIR="/tmp/fl2tmp", SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization")
            cmd = [sys.executable, SHOT, f"http://127.0.0.1:{port}/index.html?q={a.q}", out, "--w", str(a.w), "--h", str(a.h),
                   "--wait", "15000", "--wait2", "1500", "--js", js]
            p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=200)
            tail = (p.stdout or "").strip().splitlines()
            jsline = next((l for l in tail if l.startswith("js1:")), "")
            rec = {"spot": nm, "file": os.path.basename(out), "rc": p.returncode, "js": jsline[5:][:600]}
            report.append(rec)
            print(f"[fl2_shots/{a.tag}] {nm} rc={p.returncode} {jsline[:260]}", flush=True)
    finally:
        srv.shutdown()
    # 3 格拼图（纵向）
    try:
        from PIL import Image, ImageDraw
        ims = [Image.open(os.path.join(OUT, r["file"])) for r in report]
        w, h = ims[0].size
        m = Image.new("RGB", (w, h * len(ims)), (8, 12, 18))
        dr = ImageDraw.Draw(m)
        for i, im in enumerate(ims):
            m.paste(im, (0, i * h))
            dr.text((8, i * h + 6), f"{a.tag.upper()}  [{i + 1}] {SPOTS[i][0]}  target=({SPOTS[i][1]:.1f},{SPOTS[i][2]:.2f},{SPOTS[i][3]:.1f})", fill=(255, 240, 150))
        mp = os.path.join(OUT, f"fl2_{a.tag}.png")
        m.save(mp)
        report.append({"montage": os.path.basename(mp)})
    except Exception as e:
        print("montage skip:", e)
    jsn = os.path.join(OUT, "fl2_shots_report.json")
    old = {}
    if os.path.exists(jsn):
        try:
            old = json.load(open(jsn, encoding="utf-8"))
        except Exception:
            old = {}
    old[a.tag] = report
    old["spots"] = [{"name": sp[0], "target": [sp[1], sp[2], sp[3]], "yaw": sp[4]} for sp in SPOTS]
    json.dump(old, open(jsn, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
