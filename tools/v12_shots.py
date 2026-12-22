#!/usr/bin/env python3
"""v12_shots.py —— 开局实拍驱动（before 用 HEAD 冻结 worktree 8812 / after 用当前 8811）

用法:
  python3 tools/v12_shots.py --tag before --base http://127.0.0.1:8812/index.html
  python3 tools/v12_shots.py --tag after  --base http://127.0.0.1:8811/index.html
  python3 tools/v12_shots.py --tag after --device desktop --q low      # 低画质档冒烟
输出: shots2/v12_{tag}_{device}{_suffix}.png + .json（相机/画质/报错）
"""
import argparse, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOT = os.path.expanduser("~/agent-lab/fuyu-qingting/tools/shot.py")
OUT = os.path.join(ROOT, "shots2")
DEVICES = {"desktop": (1280, 800, "high"), "mobile": (390, 844, "medium")}

JS_OPEN = r"""(() => { const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  return (async () => {
    if (!E.game.started) { E.startGame(); }
    await sleep(2300);
    const Q = E.qualityInfo(), cam = E.cam, P = E.player, d = E.depthEnv();
    return JSON.stringify({ started: E.game.started, stage: P.stage, kind: P.f && P.f.kind,
      x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2),
      pitch: +cam.pitch.toFixed(2), yaw: +cam.yaw.toFixed(3), dist: +cam.dist.toFixed(2),
      camPos: E.camera.position.toArray().map(v => +v.toFixed(2)),
      tier: Q.tier, uRays: Q.uRays, uSat: Q.uSat, uCaust: Q.uCaust, shafts: Q.shafts, shaftsVisible: Q.shaftsVisible,
      depth: d, fish: (E.fishSys.list || []).length, fg: window.__envGlb && window.__envGlb.foreground });
  })(); })()"""


def shot_one(tag, device, base, suffix="", q=None):
    w, h, q0 = DEVICES[device]
    q = q or q0
    out = os.path.join(OUT, f"v12_{tag}_{device}{('_' + suffix) if suffix else ''}.png")
    env = dict(os.environ, TMPDIR="/tmp/v12tmp", SHOT_EXTRA="--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization")
    cmd = [sys.executable, SHOT, f"{base}?q={q}", out, "--w", str(w), "--h", str(h), "--wait", "15000", "--wait2", "3300", "--js", JS_OPEN]
    p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=180)
    txt = (p.stdout or "") + (p.stderr or "")
    rec = {"tag": tag, "device": device, "q": q, "base": base, "file": os.path.basename(out), "rc": p.returncode, "log": txt.strip()[-1200:]}
    open(out.replace(".png", ".json"), "w").write(json.dumps(rec, ensure_ascii=False, indent=1))
    print(f"[v12/{tag}/{device}/{q}] rc={p.returncode} {txt.strip()[-420:]}", flush=True)
    return rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--base", default="http://127.0.0.1:8811/index.html")
    ap.add_argument("--device", default=None)
    ap.add_argument("--q", default=None)
    ap.add_argument("--suffix", default="")
    a = ap.parse_args()
    for d in ([a.device] if a.device else ["desktop", "mobile"]):
        shot_one(a.tag, d, a.base, suffix=a.suffix, q=a.q)


if __name__ == "__main__":
    main()
