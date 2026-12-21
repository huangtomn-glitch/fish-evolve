#!/usr/bin/env python3
"""w5_shots.py —— 「清澈透亮 + 可见丁达尔光」专项 before/after 截图驱动（封装 ~/agent-lab/fuyu-qingting/tools/shot.py）

用法:
  python3 tools/w5_shots.py --tag before           # 拍 before 6 张
  python3 tools/w5_shots.py --tag after            # 拍 after 6 张
  python3 tools/w5_shots.py --tag after --device desktop --view reef
环境（由脚本自动设置）：TMPDIR=/tmp/w5tmp、SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization"
服务：要求 w4 根目录已由 `python3 -m http.server 8811` 托管（127.0.0.1:8811）。
输出：shots2/w5_{tag}_{device}_{view}.png + shots2/w5_{tag}_{device}_{view}.json（机位/画质/报错）
"""
import argparse, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOT = os.path.expanduser("~/agent-lab/fuyu-qingting/tools/shot.py")
BASE = os.environ.get("W5_BASE", "http://127.0.0.1:8811/index.html")
OUT = os.path.join(ROOT, "shots2")

VIEWS = {
    "reef":  dict(px=0.0,  pz=-5.0,  y="floor+2.6", yaw=-1.5708, pitch=0.17,  dist=1.25),
    "wreck": dict(px=29.0, pz=45.0,  y="floor+2.6", yaw=-2.30,   pitch=0.14,  dist=1.45),
    "open":  dict(px=62.0, pz=22.0,  y="fixed:19.5", yaw=0.75,   pitch=-0.27, dist=1.30),
}
DECOR = {
    "reef":  [("clown", 1.0, -3.5, 1.0, -8.0), ("tang", 1.0, 3.0, 1.6, -9.5), ("sardine", 0.8, -1.5, 2.6, -10.5),
              ("sardine", 0.8, 0.5, 2.9, -11.5), ("sardine", 0.8, 2.0, 2.5, -10.0), ("butterfly", 0.9, 4.5, 0.6, -7.0)],
    "wreck": [("sardine", 0.8, 33.0, 1.2, 48.0), ("sardine", 0.8, 34.5, 1.6, 47.0), ("sardine", 0.8, 35.5, 1.1, 48.6),
              ("yellowtail", 1.0, 37.0, 2.4, 50.0), ("butterfly", 0.9, 31.0, 2.0, 44.0)],
    "open":  [("sardine", 0.8, 60.0, 0.6, 21.0), ("sardine", 0.8, 61.2, 1.0, 22.4), ("sardine", 0.8, 62.5, 0.4, 21.8),
              ("sardine", 0.8, 61.8, 1.4, 20.6), ("manta", 1.0, 67.0, 2.0, 26.0)],
}
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}


def js_shot(view):
    v = VIEWS[view]
    yexpr = ("E.env.seabedY(P.x, P.z) + 2.6" if v["y"].startswith("floor") else v["y"].split(":")[1])
    return ("""(() => { const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => {
    if (!E.game.started) { E.startGame(); await sleep(500); }
    P.invuln = 1e9; P.hp = P.maxHp || P.hp;
    P.x = %PX%; P.z = %PZ%; P.y = %Y%;
    P.vx = 0; P.vy = 0; P.vz = 0;
    cam.mode = 'orbit'; cam.yaw = %YAW%; cam.pitch = %PITCH%; cam.userDist = %DIST%;
    cam.lx = P.x; cam.ly = P.y; cam.lz = P.z;
    const dec = %DEC%;
    for (const d of dec) { const f = E.spawnAt(d[0], d[1], d[2], %Y% + d[3], 1, d[4]); if (f) { f._spd = 0.15 * (f.baseSpeed || 1); } }
    await sleep(2600);
    const Q = E.qualityInfo();
    return JSON.stringify({ x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2),
      cam: E.camera.position.toArray().map(v => +v.toFixed(2)), tier: Q.tier, depth: E.depthEnv(),
      fish: (E.fishSys.list || []).length, shafts: Q.shafts, shaftsVisible: Q.shaftsVisible,
      uRays: Q.uRays, uSat: Q.uSat, uCaust: Q.uCaust, water: Q.water && Q.water.grid });
  })(); })()""").replace("%PX%", str(v["px"])).replace("%PZ%", str(v["pz"])).replace("%Y%", yexpr) \
        .replace("%YAW%", str(v["yaw"])).replace("%PITCH%", str(v["pitch"])).replace("%DIST%", str(v["dist"])) \
        .replace("%DEC%", json.dumps(DECOR[view]))


def shot_one(tag, device, view, suffix="", extra="", hide_shafts=False):
    w, h, q = DEVICES[device]
    out = os.path.join(OUT, f"w5_{tag}_{device}_{view}{suffix}.png")
    env = dict(os.environ, TMPDIR="/tmp/w5tmp", SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization")
    js = js_shot(view) + extra
    if hide_shafts:
        js += ".then(() => { const g = window.__evo.reefWater && window.__evo.reefWater.group; if (g) for (const c of g.children) if (c.renderOrder === 4) c.visible = false; return 1; })"
    cmd = [sys.executable, SHOT, f"{BASE}?q={q}", out, "--w", str(w), "--h", str(h), "--wait", "15000", "--wait2", "3400", "--js", js]
    p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=120)
    txt = (p.stdout or "") + (p.stderr or "")
    rec = {"tag": tag, "device": device, "view": view, "file": os.path.basename(out), "rc": p.returncode, "log": txt.strip()[-1200:]}
    open(out.replace(".png", ".json"), "w").write(json.dumps(rec, ensure_ascii=False, indent=1))
    print(f"[w5/{tag}/{device}/{view}] rc={p.returncode} {txt.strip()[-420:]}", flush=True)
    return rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--device", default=None)
    ap.add_argument("--view", default=None)
    ap.add_argument("--suffix", default="")
    ap.add_argument("--hide-shafts", action="store_true")
    ap.add_argument("--js-extra", default="")
    a = ap.parse_args()
    devs = [a.device] if a.device else ["desktop", "mobile"]
    views = [a.view] if a.view else ["reef", "wreck", "open"]
    for d in devs:
        for v in views:
            shot_one(a.tag, d, v, a.suffix, extra=a.js_extra, hide_shafts=a.hide_shafts)


if __name__ == "__main__":
    main()
