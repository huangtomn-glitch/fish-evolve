#!/usr/bin/env python3
"""n2_jitter.py —— NPC 游动“一抖一抖”量化采样（真实 index.html 主循环，CDP + ANGLE Metal）。

输出每帧 root.position / root.rotation / visYaw / yawV / pitchV / bankV / laneY / speed 轨迹，
并在 Python 侧计算二阶差分（加速度抖动 |Δv|/帧）、yaw 角加速度与旋转反号次数、贴石帧占比。

用法（仓库根目录起 http 服务：python3 -m http.server 8933 --bind 127.0.0.1）:
  TMPDIR=/tmp/n2tmp python3 tools/n2_jitter.py --out shots2/n2_before.json
  TMPDIR=/tmp/n2tmp python3 tools/n2_jitter.py --mobile --out shots2/n2_before_mobile.json
  TMPDIR=/tmp/n2tmp python3 tools/n2_jitter.py --scenarios calm,school,opencruise,openturn,reefcruise,reefturn,floor,lowfps14

场景：
  calm       鱼相距 >9m、玩家安全期 → 纯 IDLE 巡航（上方 16m 离开礁石区）
  school     6 条沙丁鱼群 SCHOOLING（群拉力 + 鱼鱼分离 + 摆头）
  opencruise 5 沙丁 + clown/tuna/shark/dolphin/manta 在 y≈16 开阔水域巡航（无礁石）
  openturn   同上但朝玩家游 → 触发 prey FLEE / 掠食者 ALERT→HUNT→ATTACK 大角度转向
  reefcruise/reefturn 玩家开局礁石区（y≈2.4）原场景：贴石滑面/掉头压力
  floor      贴海床巡游（y≈贴地下限）→ 贴地收幅/不插沙
  lowfps14   开阔水域巡航 + rAF 节流（~6fps）→ 低帧率验证
"""
import argparse, asyncio, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from n1_check import Browser, wait_ready  # noqa: E402

HARNESS = r"""
(function () {
  if (window.__N2) return 'already';
  const E = window.__evo, FS = E.fishSys, P = E.player;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const r4 = v => Math.round(v * 10000) / 10000;
  function clearAll() { for (const f of FS.list.slice()) if (f !== P.f) FS.remove(f); }
  async function run(spec, secs, opts) {
    opts = opts || {};
    const py = opts.py === undefined ? 2.4 : opts.py;
    clearAll();
    E.game.spawnT = 1e9; E.game.predT = 1e9; E.game.eventT = 1e9; E.game.pickupT = 1e9;
    E.game.safeT = opts.safe === false ? 0 : 1e9;
    P.alive = true; P.hp = P.maxHp = 1e9; P.stealth = false;
    P.x = 0; P.y = py; P.z = 0; P.vx = P.vy = P.vz = 0; P.yaw = 0; P.dir = 1;
    const fish = [];
    for (let i = 0; i < spec.length; i++) {
      const s = spec[i];
      const f = FS.spawn(s.kind, { x: s.x, y: s.y === undefined ? py : s.y, z: s.z === undefined ? 0 : s.z, dir: s.dir || 1, scale: s.scale || 1 });
      if (!f) continue;
      f._spd = f.baseSpeed; f._chasing = false; f._restT = 0; f._hunt = null; f._homeX = f.x; f._homeZ = f.z;
      if (s.y !== undefined) { f.laneY = f.y = s.y; }
      if (s.z !== undefined) { f.laneZ = f.z = s.z; }
      if (s.laneY !== undefined) { f.laneY = s.laneY; f.y = s.laneY; }
      if (s.speed !== undefined) { f.speed = f.baseSpeed = f._spd = s.speed; }
      f._lyPrev = f.y;
      fish.push({ id: i, kind: s.kind, f: f });
    }
    await sleep(opts.settle === undefined ? 450 : opts.settle);
    const rec = []; let on = true;
    const orig = FS.update;
    FS.update = function (t, dt) {
      if (opts.pin !== false) { P.x = 0; P.y = py; P.z = 0; P.vx = P.vy = P.vz = 0; }
      orig(t, dt);
      if (!on) return;
      const now = performance.now();
      for (let i = 0; i < fish.length; i++) {
        const o = fish[i], f = o.f;
        if (f.state !== 'swim' || !f.root) continue;
        let nearS = 0;
        for (let si = 0; si < E.solids.length; si++) {
          const s = E.solids[si];
          if (f.y > s.top - 0.1) continue;
          const sdx = f.x - s.x, sdz = f.z - s.z, srr = s.r + f.len * (f.scale || 1) * 0.3;
          if (sdx * sdx + sdz * sdz < srr * srr * 1.06) { nearS = 1; break; }
        }
        rec.push([o.id, Math.round(now * 10) / 10, r4(t), r4(dt), r4(f.x), r4(f.y), r4(f.z),
          r4(f.root.rotation.x), r4(f.root.rotation.y), r4(f.root.rotation.z),
          r4(f.visYaw || 0), r4(f.yawV || 0), r4(f.pitchV || 0), r4(f.bankV || 0),
          r4(f.laneY), r4(f.laneZ), r4(f.speed), f.dir || 0, f.ai || '', f._lodTier || 0, nearS, r4(f.len * (f.scale || 1))]);
      }
    };
    await sleep(secs * 1000);
    on = false; FS.update = orig;
    return JSON.stringify({ kinds: fish.map(o => o.kind), rec: rec, solids: E.solids.map(s => [s.x, s.z, s.r, s.top]) });
  }
  // 受控固定步长（停 rAF，手推 FS.update(t, dt)）：测 60fps / 14fps 下 fish.js 姿态核心；每 flipEvery 秒翻转全部 dir 模拟掉头
  async function runFixed(spec, secs, dt, flipEvery, opts) {
    opts = opts || {};
    const py = opts.py === undefined ? 16 : opts.py;
    const origRAF = window.requestAnimationFrame;
    window.requestAnimationFrame = function () { return 0; };
    await sleep(120);
    clearAll();
    P.alive = true; P.hp = P.maxHp = 1e9; P.x = 0; P.y = py; P.z = 0; P.vx = P.vy = P.vz = 0;
    const fish = [];
    for (let i = 0; i < spec.length; i++) {
      const s = spec[i];
      const f = FS.spawn(s.kind, { x: s.x, y: s.y === undefined ? py : s.y, z: s.z === undefined ? 0 : s.z, dir: s.dir || 1, scale: s.scale || 1 });
      if (!f) continue;
      f._spd = f.baseSpeed; f._chasing = false; f._restT = 0;
      f.laneY = f.y = s.y === undefined ? py : s.y; f.laneZ = f.z = s.z === undefined ? 0 : s.z;
      f._lyPrev = f.y;
      fish.push({ id: i, kind: s.kind, f: f });
    }
    const rec = []; let t = 200; const N = Math.round(secs / dt), fe = flipEvery > 0 ? Math.round(flipEvery / dt) : 0;
    for (let i = 0; i < N; i++) {
      t += dt;
      if (fe > 0 && i > 0 && i % fe === 0) for (const o of fish) { o.f.dir = -o.f.dir; o.f._dirCd = 0; }
      FS.update(t, dt);
      for (const o of fish) {
        const f = o.f;
        if (f.state !== 'swim' || !f.root) continue;
        rec.push([o.id, Math.round(i * dt * 1000), r4(t), r4(dt), r4(f.x), r4(f.y), r4(f.z),
          r4(f.root.rotation.x), r4(f.root.rotation.y), r4(f.root.rotation.z),
          r4(f.visYaw || 0), r4(f.yawV || 0), r4(f.pitchV || 0), r4(f.bankV || 0),
          r4(f.laneY), r4(f.laneZ), r4(f.speed), f.dir || 0, 'CTRL', 0, 0, r4(f.len * (f.scale || 1))]);
      }
    }
    window.requestAnimationFrame = origRAF;
    return JSON.stringify({ kinds: fish.map(o => o.kind), rec: rec, solids: [] });
  }
  function throttle(ms) {
    if (window.__N2._thr) return 'already';
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = function (cb) { return setTimeout(function () { orig(cb); }, ms); };
    window.__N2._thr = true; return 'ok';
  }
  window.__N2 = { run: run, runFixed: runFixed, clearAll: clearAll, throttle: throttle };
  return 'ok';
})()
"""

# ---------- 场景定义 ----------
def school(y0, dir_=1, x0=5.0):
    return [{"kind": "sardine", "x": x0 + i * 0.8, "y": y0 + (i % 3) * 0.2 - 0.2, "z": (i % 4) * 0.9 - 1.3, "dir": dir_} for i in range(5)]

# 开阔水域（y≈16 > 所有礁石 top 14.7 → 无礁石碰撞）：纯 IDLE 巡航
CALM = [
    {"kind": "tuna", "x": 4, "y": 17.0, "z": -32, "dir": 1},
    {"kind": "manta", "x": 4, "y": 15.5, "z": -13, "dir": 1},
    {"kind": "dolphin", "x": 4, "y": 18.0, "z": 6, "dir": 1},
    {"kind": "shark", "x": 4, "y": 16.0, "z": 25, "dir": 1},
    {"kind": "clown", "x": 20, "y": 17.0, "z": 6, "dir": 1},
]
SCHOOL = [{"kind": "sardine", "x": 20.0 + i * 0.8, "y": 16.4 + (i % 3) * 0.2, "z": -2.0 + (i % 4) * 1.2, "dir": 1} for i in range(6)]
OPEN_CRUISE = school(16.0, 1, 6.0) + [
    {"kind": "clown", "x": 6.0, "y": 17.6, "z": 2.0, "dir": 1},
    {"kind": "tuna", "x": 9.0, "y": 15.8, "z": -2.0, "dir": 1},
    {"kind": "shark", "x": 11.0, "y": 16.0, "z": 2.8, "dir": 1},
    {"kind": "dolphin", "x": 10.0, "y": 17.5, "z": -3.0, "dir": 1},
    {"kind": "manta", "x": 12.0, "y": 15.5, "z": 0.5, "dir": 1},
]
OPEN_TURN = school(16.0, -1, 4.0) + [
    {"kind": "clown", "x": 6.0, "y": 17.6, "z": 2.0, "dir": -1},
    {"kind": "tuna", "x": 9.0, "y": 15.8, "z": -2.0, "dir": -1},
    {"kind": "shark", "x": 12.0, "y": 16.0, "z": 2.8, "dir": -1},
    {"kind": "dolphin", "x": 11.0, "y": 17.5, "z": -3.0, "dir": -1},
    {"kind": "manta", "x": 13.0, "y": 15.5, "z": 0.5, "dir": -1},
]
# 开局礁石区（y≈2.4）：贴石滑面/掉头压力
REEF_CRUISE = [
    {"kind": "sardine", "x": 5.0, "y": 2.2, "z": 0.0, "dir": 1},
    {"kind": "sardine", "x": 5.8, "y": 2.3, "z": 0.5, "dir": 1},
    {"kind": "sardine", "x": 6.6, "y": 2.1, "z": -0.4, "dir": 1},
    {"kind": "sardine", "x": 7.4, "y": 2.4, "z": -1.0, "dir": 1},
    {"kind": "sardine", "x": 8.2, "y": 2.0, "z": -0.2, "dir": 1},
    {"kind": "clown", "x": 3.0, "y": 4.2, "z": 2.0, "dir": 1},
    {"kind": "tuna", "x": 9.0, "y": 3.4, "z": -2.5, "dir": 1},
    {"kind": "shark", "x": 13.0, "y": 2.2, "z": -3.0, "dir": 1},
    {"kind": "dolphin", "x": 11.0, "y": 5.0, "z": -4.5, "dir": 1},
    {"kind": "manta", "x": 12.5, "y": 1.6, "z": 0.5, "dir": 1},
]
REEF_TURN = [
    {"kind": "sardine", "x": 4.0, "y": 2.2, "z": 0.0, "dir": -1},
    {"kind": "sardine", "x": 4.8, "y": 2.3, "z": 0.5, "dir": -1},
    {"kind": "sardine", "x": 5.6, "y": 2.1, "z": -0.4, "dir": -1},
    {"kind": "sardine", "x": 6.4, "y": 2.4, "z": -1.0, "dir": -1},
    {"kind": "sardine", "x": 7.2, "y": 2.0, "z": -0.2, "dir": -1},
    {"kind": "clown", "x": 3.0, "y": 4.2, "z": 2.0, "dir": -1},
    {"kind": "tuna", "x": 9.0, "y": 3.4, "z": -2.5, "dir": -1},
    {"kind": "shark", "x": 13.0, "y": 2.2, "z": -3.0, "dir": -1},
    {"kind": "dolphin", "x": 11.0, "y": 5.0, "z": -4.5, "dir": -1},
    {"kind": "manta", "x": 13.5, "y": 1.6, "z": 0.5, "dir": -1},
]
FLOOR = [
    {"kind": "clown", "x": 2.5, "y": 0.4, "z": -1.5, "dir": 1, "laneY": 0.05},
    {"kind": "sardine", "x": 3.0, "y": 0.4, "z": -2.0, "dir": 1, "laneY": 0.05},
    {"kind": "sardine", "x": 3.6, "y": 0.4, "z": -2.6, "dir": 1, "laneY": 0.05},
    {"kind": "tuna", "x": 5.5, "y": 0.8, "z": -3.5, "dir": 1, "laneY": 0.45},
    {"kind": "shark", "x": 7.0, "y": 0.8, "z": -4.5, "dir": 1, "laneY": 0.45},
]
SCEN = {
    "calm": {"spec": CALM, "secs": 6.0, "opts": {"safe": True, "py": 16}},
    "school": {"spec": SCHOOL, "secs": 6.0, "opts": {"safe": True, "py": 16}},
    "opencruise": {"spec": OPEN_CRUISE, "secs": 6.0, "opts": {"safe": True, "py": 16}},
    "openturn": {"spec": OPEN_TURN, "secs": 6.0, "opts": {"safe": False, "py": 16}},
    "reefcruise": {"spec": REEF_CRUISE, "secs": 6.0, "opts": {"safe": True, "py": 2.4}},
    "reefturn": {"spec": REEF_TURN, "secs": 6.0, "opts": {"safe": False, "py": 2.4}},
    "floor": {"spec": FLOOR, "secs": 6.0, "opts": {"safe": True, "py": 2.4}},
    "lowfps14": {"spec": OPEN_CRUISE, "secs": 6.0, "opts": {"safe": True, "py": 16}, "throttle": 63},
    "fix60": {"fixed": 1 / 60, "spec": OPEN_CRUISE, "secs": 4.0, "flipEvery": 0.6, "opts": {"py": 16}},
    "fix14": {"fixed": 1 / 14, "spec": OPEN_CRUISE, "secs": 4.0, "flipEvery": 0.6, "opts": {"py": 16}},
}


def unwrap(arr):
    out = []
    off = 0.0
    prev = arr[0] if arr else 0.0
    out.append(prev)
    for v in arr[1:]:
        d = v + off - prev
        while d > math.pi:
            off -= 2 * math.pi
            d -= 2 * math.pi
        while d < -math.pi:
            off += 2 * math.pi
            d += 2 * math.pi
        prev = v + off
        out.append(prev)
    return out


def pct(arr, p):
    if not arr:
        return 0.0
    s = sorted(arr)
    return s[min(len(s) - 1, int(p * (len(s) - 1) + 0.5))]


def fish_metrics(rows, kind):
    # [id, now, t, dt, x, y, z, rx, ry, rz, visYaw, yawV, pitchV, bankV, laneY, laneZ, speed, dir, ai, lod, nearS, len]
    rows = sorted(rows, key=lambda r: r[1])
    n = len(rows)
    if n < 20:
        return None
    dt = [r[3] for r in rows]
    now = [r[1] / 1000.0 for r in rows]
    dur = max(1e-3, now[-1] - now[0])
    gdur = max(1e-3, rows[-1][2] - rows[0][2])   # 游戏时间（dt 累加）→ 反号/秒 与帧率无关
    x = [r[4] for r in rows]
    y = [r[5] for r in rows]
    z = [r[6] for r in rows]
    rx = [r[7] for r in rows]
    ry = unwrap([r[8] for r in rows])
    rz = [r[9] for r in rows]
    visYaw = unwrap([r[10] for r in rows])
    yawV = [r[11] for r in rows]
    laneY = [r[14] for r in rows]

    vx = [(x[i] - x[i - 1]) / max(1e-4, dt[i]) for i in range(1, n)]
    vy = [(y[i] - y[i - 1]) / max(1e-4, dt[i]) for i in range(1, n)]
    vz = [(z[i] - z[i - 1]) / max(1e-4, dt[i]) for i in range(1, n)]
    dv = []
    dv_clean = []
    acc = []
    for i in range(1, len(vx)):
        dvv = math.sqrt((vx[i] - vx[i - 1]) ** 2 + (vy[i] - vy[i - 1]) ** 2 + (vz[i] - vz[i - 1]) ** 2)
        dv.append(dvv)
        acc.append(dvv / max(1e-4, dt[i + 1]))
        near = rows[i][20] or rows[i + 1][20] or (rows[i + 2][20] if i + 2 < n else 0)
        if not near:
            dv_clean.append(dvv)
    d2 = [math.sqrt((x[i + 1] - 2 * x[i] + x[i - 1]) ** 2 + (y[i + 1] - 2 * y[i] + y[i - 1]) ** 2 + (z[i + 1] - 2 * z[i] + z[i - 1]) ** 2)
          for i in range(1, n - 1)]
    d2y = [abs(y[i + 1] - 2 * y[i] + y[i - 1]) for i in range(1, n - 1)]
    dly = [abs(laneY[i] - laneY[i - 1]) for i in range(1, n)]

    # 急动度（加速度变化率）|Δa|/帧 → 与速度曲线是否连续、有无折角
    ax = [(vx[i] - vx[i - 1]) / max(1e-4, dt[i + 1]) for i in range(1, len(vx))]
    ay = [(vy[i] - vy[i - 1]) / max(1e-4, dt[i + 1]) for i in range(1, len(vx))]
    az = [(vz[i] - vz[i - 1]) / max(1e-4, dt[i + 1]) for i in range(1, len(vx))]
    jerk = [math.sqrt((ax[i] - ax[i - 1]) ** 2 + (ay[i] - ay[i - 1]) ** 2 + (az[i] - az[i - 1]) ** 2) for i in range(1, len(ax))]

    om = [(ry[i] - ry[i - 1]) / max(1e-4, dt[i]) for i in range(1, n)]
    al = [(om[i] - om[i - 1]) / max(1e-4, dt[i]) for i in range(1, len(om))]
    yaw_step = [abs(ry[i] - ry[i - 1]) for i in range(1, n)]
    yrev = 0
    yrev_amp = 0.0
    for i in range(1, len(om)):
        if om[i - 1] * om[i] < 0 and max(abs(om[i - 1]), abs(om[i])) > 0.08:
            yrev += 1
            yrev_amp = max(yrev_amp, min(abs(om[i - 1]), abs(om[i])))
    yvrev = 0
    for i in range(1, n):
        a, b = yawV[i - 1], yawV[i]
        if a * b < 0 and max(abs(a), abs(b)) > 0.05:
            yvrev += 1

    def osc(series, thr):
        d = [series[i] - series[i - 1] for i in range(1, len(series))]
        step = [abs(v) for v in d]
        rev = 0
        zero = 0
        for i in range(1, len(d)):
            if d[i - 1] * d[i] < 0 and max(abs(d[i - 1]), abs(d[i])) > thr:
                rev += 1
            if series[i - 1] * series[i] < 0 and max(abs(series[i - 1]), abs(series[i])) > thr * 3:
                zero += 1
        return step, rev, zero
    rstep, rrev, rzero = osc(rx, 0.0008)
    pstep, prev_, pzero = osc(rz, 0.0008)

    return {
        "kind": kind, "n": n, "dur": round(dur, 2), "fps": round((n - 1) / dur, 1),
        "meanDv": sum(dv) / len(dv), "p95Dv": pct(dv, 0.95), "medDv": pct(dv, 0.5),
        "maxDv": max(dv), "p99Dv": pct(dv, 0.99), "meanJerk": (sum(jerk) / len(jerk)) if jerk else 0.0,
        "meanDvClean": sum(dv_clean) / len(dv_clean) if dv_clean else 0.0,
        "meanAcc": sum(acc) / len(acc), "p95Acc": pct(acc, 0.95),
        "meanD2": sum(d2) / len(d2), "p95D2": pct(d2, 0.95),
        "meanD2y": sum(d2y) / len(d2y), "p95D2y": pct(d2y, 0.95),
        "meanDly": sum(dly) / len(dly), "maxDly": max(dly),
        "yawStepMean": sum(yaw_step) / len(yaw_step), "yawStepMax": max(yaw_step),
        "yawRevPerS": yrev / gdur, "yawRev": yrev, "yawRevAmp": yrev_amp,
        "yawAlphaMean": sum(abs(v) for v in al) / len(al), "yawAlphaP95": pct([abs(v) for v in al], 0.95),
        "yawVRevPerS": yvrev / gdur,
        "rollStepMean": sum(rstep) / len(rstep), "rollRevPerS": rrev / gdur, "rollZeroPerS": rzero / gdur,
        "pitchStepMean": sum(pstep) / len(pstep), "pitchRevPerS": prev_ / gdur, "pitchZeroPerS": pzero / gdur,
    }


KEYS = ["meanDv", "meanDvClean", "p95Dv", "medDv", "maxDv", "p99Dv", "meanAcc", "meanJerk", "meanD2", "meanD2y",
        "yawStepMean", "yawStepMax", "yawRevPerS", "yawAlphaMean", "yawVRevPerS", "rollStepMean", "rollRevPerS",
        "rollZeroPerS", "pitchStepMean", "pitchRevPerS"]


def summarize(rec, kinds):
    by = {}
    for r in rec:
        by.setdefault(r[0], []).append(r)
    out = []
    for fid, rows in sorted(by.items()):
        m = fish_metrics(rows, kinds[fid] if fid < len(kinds) else "?")
        if m:
            out.append(m)
    agg = {}
    if out:
        for k in KEYS:
            agg[k] = sum(m[k] for m in out) / len(out)
        agg["fps"] = sum(m["fps"] for m in out) / len(out)
        agg["nFish"] = len(out)
        agg["med"] = {k: sorted(m[k] for m in out)[len(out) // 2] for k in KEYS}
    return out, agg


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8933/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2", "n2_jitter.json"))
    ap.add_argument("--scenarios", default="calm,school,opencruise,openturn,reefcruise,reefturn,floor,lowfps14")
    ap.add_argument("--mobile", action="store_true")
    ap.add_argument("--no-save-rec", action="store_true")
    ap.add_argument("--throttle-all", action="store_true", help="所有场景先节流 rAF（dt 恒 0.05 → before/after 帧率无关的公平对比）")
    ap.add_argument("--reps", type=int, default=1, help="每个场景重复次数（不同随机相位/速度/行为）→ 降噪")
    a = ap.parse_args()
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    w, h = (390, 844) if a.mobile else (1440, 900)
    tag = "m" if a.mobile else "d"
    url = a.url
    if a.mobile and "lite" not in url:
        url += ("&" if "?" in url else "?") + "lite=1"
    rep = {"view": [w, h], "mobile": a.mobile, "url": url, "scen": {}, "errors": []}
    b = Browser(w, h, tag="n2" + tag)
    await b.start()
    try:
        await b.goto(url)
        rep["glb"] = await wait_ready(b)
        if await b.ev("!!window.__evo") is not True:
            raise SystemExit("game did not boot: " + str(await b.ev("window.__errs")))
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(0.8)
        await b.ev(HARNESS)
        if a.throttle_all:
            await b.ev("window.__N2.throttle(30)")
            await asyncio.sleep(1.0)
        for name in [s for s in a.scenarios.split(",") if s]:
            sc = SCEN[name]
            if sc.get("throttle") and not a.throttle_all:
                await b.ev(f"window.__N2.throttle({sc['throttle']})")
                await asyncio.sleep(1.0)
            all_per, rep_aggs = [], []
            rec0 = None; kinds0 = None; solids0 = None
            rec_all = []; kinds_all = []
            for _ri in range(max(1, a.reps)):
                if sc.get("fixed"):
                    res = await b.evj(f"window.__N2.runFixed({json.dumps(sc['spec'])}, {sc['secs']}, {sc['fixed']}, {sc.get('flipEvery', 0)}, {json.dumps(sc['opts'])})")
                else:
                    res = await b.evj(f"window.__N2.run({json.dumps(sc['spec'])}, {sc['secs']}, {json.dumps(sc['opts'])})")
                per, agg = summarize(res["rec"], res["kinds"])
                all_per += per; rep_aggs.append(agg)
                if _ri == 0:
                    rec0 = res["rec"]; kinds0 = res["kinds"]; solids0 = res.get("solids")
                if not a.no_save_rec:
                    off = _ri * 100
                    for row in res["rec"]:
                        rr = list(row); rr[0] = rr[0] + off
                        rec_all.append(rr)
                    kinds_all += res["kinds"]
            per = all_per
            agg = {}
            if per:
                for k in KEYS:
                    agg[k] = sum(m[k] for m in per) / len(per)
                agg["fps"] = sum(m["fps"] for m in per) / len(per)
                agg["nFish"] = len(per)
                agg["med"] = {k: sorted(m[k] for m in per)[len(per) // 2] for k in KEYS}
            rep["scen"][name] = {"agg": agg, "per": per, "kinds": kinds0, "solids": solids0}
            print("==", name, "nFish", agg.get("nFish"), "fps", round(agg.get("fps", 0), 1))
            for k in KEYS:
                print(f"   {k:14s} mean={agg.get(k, 0):.5f} median={agg.get('med', {}).get(k, 0):.5f}")
            for m in per:
                print(f"   - {m['kind']:8s} fps={m['fps']:.1f} meanDv={m['meanDv']:.4f} medDv={m['medDv']:.4f} "
                      f"meanD2y={m['meanD2y']:.5f} yawRev/s={m['yawRevPerS']:.2f} yawStepMax={m['yawStepMax']:.3f} "
                      f"rollRev/s={m['rollRevPerS']:.2f} pitchRev/s={m['pitchRevPerS']:.2f} yawVRev/s={m['yawVRevPerS']:.2f}")
            if not a.no_save_rec:
                rep["scen"][name]["rec"] = rec0
                rep["scen"][name]["rec_all"] = rec_all
                rep["scen"][name]["kinds_all"] = kinds_all
            if sc.get("throttle") and not a.throttle_all:
                await b.goto(url)
                rep["glb2"] = await wait_ready(b)
                await b.ev("window.__evo.startGame()")
                await asyncio.sleep(0.8)
                await b.ev(HARNESS)
        rep["errors"] = {"browser": list(b.errs), "page": await b.evj("JSON.stringify(window.__errs||[])")}
        print("errors:", rep["errors"])
    finally:
        await b.close()
    json.dump(rep, open(a.out, "w"), ensure_ascii=False)
    print("saved", a.out)


if __name__ == "__main__":
    asyncio.run(main())
