#!/usr/bin/env python3
"""v10_shots.py —— 「第一眼惊艳」开局实拍驱动（封装 ~/agent-lab/fuyu-qingting/tools/shot.py）

用法:
  python3 tools/v10_shots.py --tag before            # 拍 before：桌面 1280×800 ?q=high / 手机 390×844 ?q=medium
  python3 tools/v10_shots.py --tag after --device desktop
  python3 tools/v10_shots.py --tag after --q low     # 低画质档冒烟
环境（脚本自动设置）：TMPDIR=/tmp/v10tmp、SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization"
服务：仓库根目录已由 `python3 -m http.server 8811` 托管（127.0.0.1:8811），可用 V10_BASE 覆盖。
输出：shots2/v10_{tag}_{device}_{suffix}.png + .json（相机/画质/报错）
"""
import argparse, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOT = os.path.expanduser("~/agent-lab/fuyu-qingting/tools/shot.py")
BASE = os.environ.get("V10_BASE", "http://127.0.0.1:8811/index.html")
OUT = os.path.join(ROOT, "shots2")
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}

# 真实开局：与玩家点「开始进化」一致（startGame → 不干预相机/位置，等 2.3s 让镜头与鱼群自然落位）
JS_OPEN = r"""(() => { const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => {
    if (!E.game.started) { E.startGame(); }
    await sleep(2300);
    const Q = E.qualityInfo(), cam = E.cam, P = E.player, d = E.depthEnv();
    return JSON.stringify({ started: E.game.started, stage: P.stage, kind: P.f && P.f.kind,
      x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2),
      pitch: +cam.pitch.toFixed(2), yaw: +cam.yaw.toFixed(3), dist: +cam.dist.toFixed(2), foY: +cam.foY.toFixed(2),
      camPos: E.camera.position.toArray().map(v => +v.toFixed(2)),
      tier: Q.tier, uRays: Q.uRays, uSat: Q.uSat, uCaust: Q.uCaust, shafts: Q.shafts, shaftsVisible: Q.shaftsVisible,
      water: Q.water && Q.water.grid, depth: d, fish: (E.fishSys.list || []).length });
  })(); })()"""


def shot_one(tag, device, suffix="", q=None):
    w, h, q0 = DEVICES[device]
    q = q or q0
    out = os.path.join(OUT, f"v10_{tag}_{device}{('_' + suffix) if suffix else ''}.png")
    env = dict(os.environ, TMPDIR="/tmp/v10tmp", SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization")
    cmd = [sys.executable, SHOT, f"{BASE}?q={q}", out, "--w", str(w), "--h", str(h), "--wait", "15000", "--wait2", "3300", "--js", JS_OPEN]
    p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=150)
    txt = (p.stdout or "") + (p.stderr or "")
    rec = {"tag": tag, "device": device, "q": q, "file": os.path.basename(out), "rc": p.returncode, "log": txt.strip()[-1600:]}
    open(out.replace(".png", ".json"), "w").write(json.dumps(rec, ensure_ascii=False, indent=1))
    print(f"[v10/{tag}/{device}/{q}] rc={p.returncode} {txt.strip()[-520:]}", flush=True)
    return rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--device", default=None)
    ap.add_argument("--q", default=None)
    ap.add_argument("--suffix", default="")
    a = ap.parse_args()
    devs = [a.device] if a.device else ["desktop", "mobile"]
    for d in devs:
        shot_one(a.tag, d, suffix=a.suffix, q=a.q)


if __name__ == "__main__":
    main()
