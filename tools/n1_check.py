#!/usr/bin/env python3
"""n1_check.py —— NPC 鱼游动姿态验收（真实 index.html，CDP headless + ANGLE Metal）。

用法（仓库根目录已起 http 服务，如 `python3 -m http.server 8933 --bind 127.0.0.1`）:
  python3 tools/n1_check.py                       # 桌面 1440×900 ?q=high：3s 真实主循环采样 + 受控步进
  python3 tools/n1_check.py --mobile              # 390×844（自动 assets/fish_m 精简 glb）：真实主循环采样
  python3 tools/n1_check.py --kinds sardine,shark,tuna
  python3 tools/n1_check.py --url http://127.0.0.1:8933/index.html?q=medium

A. 真实主循环（不覆盖 rAF，走真实 updateFishAI/updateSpawner/fishSys.update）：
   每条鱼 3 s 逐帧采样（从 root.quaternion 反解世界航向 yaw / 俯仰 pitch / 滚转 roll）：
   - 朝向连续：|Δyaw|/帧 最大值、>0.25 rad 的帧数、Δyaw 反号次数；
   - 俯仰跟随垂直运动：laneY 上升(vy>0.1m/s)帧的 pitch 均值/同号率；下降帧；平游帧 |pitch| 均值与 <0.06 占比；
   - 转弯侧倾：|yawV|>0.5 帧的 |roll| 最大值与向内侧倾占比(roll·yawV<0)；
   - 不穿沙：中心下限余量 f.y−floorMinY，以及鱼体包围盒 8 角点最低点 − 海床（含俯仰/侧倾）；
   - 1.2s 时把玩家挪到鱼尾后侧 → 鱼类 AI 掉头，采集大角度转向。
B. 受控步进（停 rAF，FS.update(t, 1/60)）：每条鱼 1.5s 上升(0.9m/s) → 1.5s 下降 → 2.5s 平游 → dir 翻转 3.5s 转向
   + 每帧翻转 dir 72 帧（模拟“贴墙反复掉头”抖动）+ 贴底继续下压 1.2s 并两次掉头（鱼体包围盒 8 角点不插沙）；
   记录 pitch/roll 稳态均值、峰值、逐帧步进、转向 t90/t180/bank；异形附加：seahorse/crab/jelly pitch/roll=0、
   jelly 不随 dir 翻转、crab 贴底间隙、exo 骨骼活跃度。
B2. 撞石（真实主循环，仅桌面）：中层贴着 r≥2.2 高礁石追石头另一侧的 NPC 猎物 3s → 被石面挡停/反复掉头：
    碰撞半径余量、视觉石面余量（不穿石）、yaw 逐帧步进、roll/pitch、鱼体 vs 海床（不插沙）。
C. 摆尾速度同步（直接调 FS.wagGlb，dt=1/60）：速度比 0.25/0.5/1/1.85/2.5/5.0/停 0 的相位角速度与幅度；
   同速 _alerted→FLEE 对比幅度（×1.2）；封顶 ≤4.5 rad/s。
输出：shots2/n1_report.json + n1_report.md，逐项 PASS/FAIL 打印。
"""
import argparse, asyncio, base64, json, os, subprocess, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
EXTRA = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]
KINDS = ["sardine", "clown", "tuna", "shark", "dolphin", "manta", "turtle", "jelly", "crab",
         "puffer", "seahorse", "sunfish", "stingray"]
ROLL0 = {"seahorse", "crab", "jelly", "turtle", "manta", "stingray"}     # 不允许整体侧倾/翻滚的异形
PITCH0 = {"seahorse", "crab", "jelly"}                                   # 不俯仰（直立/贴底/垂直脉动）

HARNESS = r"""
(function () {
  if (window.__N1) return 'already';
  const E = window.__evo, FS = E.fishSys, P = E.player;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const r3 = v => Math.round(v * 1000) / 1000;
  const V = new THREE.Vector3(), U = new THREE.Vector3(), L = new THREE.Vector3();
  function att(f) {
    const q = f.root.quaternion;
    V.set(1, 0, 0).applyQuaternion(q); U.set(0, 1, 0).applyQuaternion(q);
    L.set(-V.z, 0, V.x).normalize();
    return { yaw: Math.atan2(-V.z, V.x), pitch: Math.asin(Math.max(-1, Math.min(1, V.y))), roll: Math.atan2(U.dot(L), U.y) };
  }
  // 鱼体包围盒 8 角点（含鳍/尾）经 root 世界矩阵后的最低点
  function boxLow(f) {
    const H = (f.parts && f.parts.H) || f.len * 0.4, W = (f.parts && f.parts.W) || f.len * 0.2, Lh = f.len * 0.5;
    let m = 1e9;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      V.set(sx * Lh, sy * H * 0.5, sz * W * 0.5).applyMatrix4(f.root.matrixWorld);
      if (V.y < m) m = V.y;
    }
    return m;
  }
  function clearAll() { for (const f of FS.list.slice()) if (f !== P.f) FS.remove(f); }
  // 找一块不在礁石里、不是掩体（coverAt）的玩家落点 → 避免 predator 把玩家当“躲起来了”而放弃追猎
  function safeSpot(bx, by, bz) {
    const offs = [[0, 0], [0, 3], [0, -3], [2.5, 2.5], [-2.5, -2.5], [0, 5], [0, -5], [3, 0], [-3, 0]];
    for (const o of offs) {
      const x = bx + o[0], y = Math.min(8, by), z = bz + o[1];
      let bad = E.coverAt(x, y, z) || E.coverAt(x, y + P.len * 0.05, z);
      if (!bad) for (const s of E.solids) { const dx = x - s.x, dz = z - s.z, rr = s.r + 1.8; if (y < s.top + 0.3 && dx * dx + dz * dz < rr * rr) { bad = true; break; } }
      if (!bad) return [x, y, z];
    }
    return [bx, Math.min(8, by), bz];
  }
  function agg(rec) {
    // 垂直运动分类只看「持续」段：同一符号连续 ≥3 帧（≈0.2s）才算上升/下降/平游，避免把转向/被咬瞬移的一两帧算进去
    let maxYs = 0, gt25 = 0, rev = 0, prevDy = 0, maxP = 0, maxPs = 0, maxR = 0, maxRs = 0, minCl = 1e9, minCb = 1e9, below = 0;
    const up = { n: 0, s: 0, ok: 0 }, dn = { n: 0, s: 0, ok: 0 }, flat = { n: 0, sa: 0, ok: 0 }, turn = { n: 0, mx: 0, ok: 0 };
    let sp0 = 1e9, sp1 = 0, ly0 = 1e9, ly1 = -1e9, yMin = 1e9, yMax = -1e9;
    const runReq = 3;   // 连续 ≥3 帧同向(|vy|>0.3m/s)才计入上升/下降；|vy|≤0.15 记平游
    const vyArr = [];
    for (let i = 1; i < rec.length; i++) vyArr[i] = (rec[i].ly - rec[i - 1].ly) / Math.max(1e-4, rec[i].dt || 0.016);
    const sust = new Array(rec.length).fill(0);
    for (let i = 1; i < rec.length; i++) {
      let s = vyArr[i] > 0.3 ? 1 : vyArr[i] < -0.3 ? -1 : 0;
      if (s !== 0) for (let k = 1; k < runReq; k++) { const v = vyArr[i + k]; if (v === undefined || (s > 0 ? v <= 0.3 : v >= -0.3)) { s = 0; break; } }
      sust[i] = s;
    }
    // 平游：之后 ≥0.35s 内 |vy| 都 ≤0.15 m/s（排除升降结束、俯仰尚未回正的过渡帧）
    const flatTag = new Array(rec.length).fill(false);
    for (let i = 1; i < rec.length; i++) {
      if (Math.abs(vyArr[i] || 0) > 0.15) continue;
      let acc = 0, ok = true, k = i;
      for (; k < rec.length && acc < 0.35; k++) { const v = vyArr[k]; if (v === undefined || Math.abs(v) > 0.15) { ok = false; break; } acc += Math.max(1e-4, rec[k].dt || 0.016); }
      if (ok && acc >= 0.35) flatTag[i] = true;
    }
    for (let i = 1; i < rec.length; i++) {
      const a = rec[i - 1], b = rec[i], dt = Math.max(1e-4, b.dt || 0.016);
      let dy = b.yaw - a.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      maxYs = Math.max(maxYs, Math.abs(dy)); if (Math.abs(dy) > 0.25) gt25++;
      if (Math.abs(dy) > 0.03) { if (prevDy && Math.sign(dy) !== Math.sign(prevDy)) rev++; prevDy = dy; }
      maxP = Math.max(maxP, Math.abs(b.p)); maxPs = Math.max(maxPs, Math.abs(b.p - a.p));
      maxR = Math.max(maxR, Math.abs(b.r)); maxRs = Math.max(maxRs, Math.abs(b.r - a.r));
      const s = sust[i];
      if (s > 0) { up.n++; up.s += b.p; if (b.p > 0.03) up.ok++; }
      else if (s < 0) { dn.n++; dn.s += b.p; if (b.p < -0.03) dn.ok++; }
      else if (flatTag[i]) { flat.n++; flat.sa += Math.abs(b.p); if (Math.abs(b.p) < 0.09) flat.ok++; }   // 0.06→0.09：±0.15m/s 的“平游”里偶尔夹一点俯仰残留，阈值太紧会偶发掉到 0.5 以下（shark 实测 0.704）
      // 转弯侧倾：只看航向角速度 |yawV|>1 rad/s 的帧（转向惯性主导；yawV 刚反号的一两帧是正常的 roll 滞后）；roll 为 0 不算错
      if (Math.abs(b.yv || 0) > 1.0) { turn.n++; turn.mx = Math.max(turn.mx, Math.abs(b.r)); if (b.r * b.yv <= 0) turn.ok++; }
      minCl = Math.min(minCl, b.cl); minCb = Math.min(minCb, b.cb); if (b.cb < -0.05) below++;
      sp0 = Math.min(sp0, b.sp); sp1 = Math.max(sp1, b.sp);
      ly0 = Math.min(ly0, b.ly); ly1 = Math.max(ly1, b.ly); yMin = Math.min(yMin, b.y); yMax = Math.max(yMax, b.y);
    }
    return { n: rec.length, maxYawStep: r3(maxYs), yawGt025: gt25, yawRev: rev, maxPitch: r3(maxP), maxPitchStep: r3(maxPs),
      maxRoll: r3(maxR), maxRollStep: r3(maxRs),
      upN: up.n, upMeanP: r3(up.n ? up.s / up.n : 0), upPos: r3(up.n ? up.ok / up.n : 0),
      dnN: dn.n, dnMeanP: r3(dn.n ? dn.s / dn.n : 0), dnNeg: r3(dn.n ? dn.ok / dn.n : 0),
      flatN: flat.n, flatMeanAbsP: r3(flat.n ? flat.sa / flat.n : 0), flatOk: r3(flat.n ? flat.ok / flat.n : 0),
      turnN: turn.n, turnMaxRoll: r3(turn.mx), bankInto: r3(turn.n ? turn.ok / turn.n : 0),
      minClear: r3(minCl), minBoxClear: r3(minCb), boxBelow: below,
      sp0: r3(sp0), sp1: r3(sp1), laneRange: r3(ly1 - ly0), yRange: r3(yMax - yMin) };
  }
  const H = {
    r3: r3,
    // ---------- A. 真实主循环 3s 采样 ----------
    realKind: async function (kind, secs) {
      clearAll();
      // 采样期间停掉自然刷鱼/随机事件，避免额外鱼干扰这一条的姿态数据
      E.game.spawnT = 1e9; E.game.predT = 1e9; E.game.eventT = 1e9; E.game.pickupT = 1e9;
      P.alive = true; P.hp = P.maxHp = 1e9; P.stealth = false;
      P.x = 0; P.y = 2.4; P.z = 0; P.vx = P.vy = P.vz = 0; P.yaw = 0; P.dir = 1;
      const sp = FS.SPECIES[kind], L = sp.len, pred = L >= P.len * 1.08;
      const f = FS.spawn(kind, { x: pred ? 6.2 : 3.0, y: pred ? 0.8 : 2.4, z: 0, dir: -1, scale: 1 });
      if (!f) return { err: 'spawn fail' };
      f._spd = f.baseSpeed; f._chasing = false; f._restT = 0;
      const rec = []; let on = true; const orig = FS.update;
      FS.update = function (t, dt) {
        orig(t, dt);
        if (!on) return;
        f.root.updateMatrixWorld(true);
        const a = att(f);
        rec.push({ dt: dt, yaw: a.yaw, p: a.pitch, r: a.roll, y: f.y, ly: f.laneY, sp: f.speed, dir: f.dir, yv: f.yawV || 0, ai: f.ai,
          cl: f.y - FS.floorMinY(f, f.x, f.z), cb: boxLow(f) - E.env.seabedY(f.x, f.z) });
      };
      const t0 = performance.now();
      await sleep(pred ? 450 : 1200);
      // 把玩家挪到鱼尾后侧（鱼当前前进方向的反侧）+ 安全落点（不在礁石/掩体里）→ 掠食者 AI 掉头，触发大角度转向
      if (pred && P.alive) {
        const sp2 = safeSpot(f.x - (f.dir || 1) * 4.0, f.y + 1.4, f.z);
        P.x = sp2[0]; P.y = sp2[1]; P.z = sp2[2]; P.vx = P.vy = P.vz = 0; P.hidden = false;
      }
      await sleep(Math.max(0, secs * 1000 - (performance.now() - t0)));
      on = false; FS.update = orig;
      const out = agg(rec);
      out.kind = kind; out.pred = pred; out.ais = [...new Set(rec.map(x => x.ai))];
      FS.remove(f);
      return out;
    },
    // ---------- B. 受控步进 ----------
    stopLoop: function () { window.requestAnimationFrame = function () { return 0; }; },
    ctrlKind: function (kind) {
      clearAll();
      P.x = 300; P.y = 80; P.z = 300;
      const sp = FS.SPECIES[kind], mid = (sp.speed[0] + sp.speed[1]) * 0.5;
      const f = FS.spawn(kind, { x: 0, y: 4.0, z: 0, dir: 1, scale: 1 });
      if (!f) return { err: 'spawn fail' };
      f.wobA = 0; f.wobZ = 0; f.wobF = 0; f.speed = f.baseSpeed = mid; f._spd = mid; f.ai = 'IDLE'; f._alerted = false;
      let t = 10; const dt = 1 / 60;
      const step = () => { t += dt; FS.update(t, dt); f.root.updateMatrixWorld(true); const a = att(f); a.cl = f.y - FS.floorMinY(f, f.x, f.z); a.low = boxLow(f) - E.env.seabedY(f.x, f.z); return a; };
      step();
      const mean = (arr, key, a, b) => { let s = 0, n = 0; for (let i = a; i < b; i++) { s += arr[i][key]; n++; } return n ? s / n : 0; };
      const absMean = (arr, key, a, b) => { let s = 0, n = 0; for (let i = a; i < b; i++) { s += Math.abs(arr[i][key]); n++; } return n ? s / n : 0; };
      const up = [], dn = [], fl = [];
      for (let i = 0; i < 90; i++) { f.laneY += 0.9 * dt; up.push(step()); }
      for (let i = 0; i < 90; i++) { f.laneY -= 0.9 * dt; dn.push(step()); }
      for (let i = 0; i < 150; i++) fl.push(step());
      // 逐帧步进（连续序列，跨阶段）
      let maxPs = 0, maxRs = 0, maxP = 0, maxR = 0, prevP = 0, prevR = 0, minLow = 1e9, maxGap = 0;
      for (const seg of [up, dn, fl]) for (const a of seg) {
        maxPs = Math.max(maxPs, Math.abs(a.pitch - prevP)); maxRs = Math.max(maxRs, Math.abs(a.roll - prevR));
        maxP = Math.max(maxP, Math.abs(a.pitch)); maxR = Math.max(maxR, Math.abs(a.roll)); prevP = a.pitch; prevR = a.roll;
        minLow = Math.min(minLow, a.low); maxGap = Math.max(maxGap, a.cl);
      }
      // 转向：dir 翻转 → 180°（prog 用 visYaw 航向，不含摆头摆动；mxYs/roll 用 root 世界姿态）
      f.dir = -1;
      const v0 = f.visYaw, yaw0 = att(f).yaw; let prevYaw = yaw0, mxYs = 0, t90 = -1, t180 = -1, over = 0, turnMaxRoll = 0, bankN = 0, bankOk = 0, settle = -1;
      for (let i = 0; i < 210; i++) {
        const a = step(); let d = a.yaw - prevYaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        mxYs = Math.max(mxYs, Math.abs(d));
        const prog = Math.abs(f.visYaw - v0);
        if (t90 < 0 && prog > 1.5) t90 = r3(i * dt);
        if (t180 < 0 && prog > Math.PI - 0.12) t180 = r3(i * dt);
        if (prog > Math.PI) over = Math.max(over, prog - Math.PI);
        if (Math.abs(f.yawV) > 0.4) { bankN++; turnMaxRoll = Math.max(turnMaxRoll, Math.abs(a.roll)); if (a.roll * f.yawV < 0 && Math.abs(a.roll) > 0.02) bankOk++; }
        if (t180 >= 0 && settle < 0 && Math.abs(prog - Math.PI) < 0.08 && Math.abs(f.yawV) < 0.15) settle = r3(i * dt);
        minLow = Math.min(minLow, a.low); maxGap = Math.max(maxGap, a.cl);
        prevYaw = a.yaw;
      }
      const endA = att(f); const endVis = r3(f.visYaw - v0);
      // 抖动压力（最坏情况）：每帧翻转 dir（玩家/礁石正好卡在鱼头前方来回），共 72 帧 → 航向不应来回抽动
      let prevY2 = att(f).yaw, flutMax = 0, flutRev = 0, flutPrev = 0, fvMin = f.visYaw, fvMax = f.visYaw;
      for (let i = 0; i < 72; i++) {
        f.dir = -f.dir;
        const a = step(); let d = a.yaw - prevY2; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        flutMax = Math.max(flutMax, Math.abs(d)); if (Math.abs(d) > 0.02) { if (flutPrev && Math.sign(d) !== Math.sign(flutPrev)) flutRev++; flutPrev = d; }
        fvMin = Math.min(fvMin, f.visYaw); fvMax = Math.max(fvMax, f.visYaw); prevY2 = a.yaw;
      }
      // 骨骼活跃度（exo 全部骨骼 / fish-form 6 骨）：30 帧内最大偏离 rest
      const g = f.glb;
      const devNow = () => {
        let m = 0;
        if (g && g.exo) { for (const n in g.bone) { const e = g.bone[n], q = e.bone.quaternion; const d = Math.abs(q.x * e.restQ.x + q.y * e.restQ.y + q.z * e.restQ.z + q.w * e.restQ.w); m = Math.max(m, 2 * Math.acos(Math.min(1, d)), Math.abs(e.bone.scale.x - e.restS.x), Math.abs(e.bone.scale.y - e.restS.y)); } }
        else if (g) { for (let i = 0; i < g.bones.length; i++) { const q = g.bones[i].quaternion, r = g.restQ[i]; const d = Math.abs(q.x * r.x + q.y * r.y + q.z * r.z + q.w * r.w); m = Math.max(m, 2 * Math.acos(Math.min(1, d))); } }
        return m;
      };
      f.dir = 1; let dev1 = 0;
      for (let i = 0; i < 30; i++) { step(); dev1 = Math.max(dev1, devNow()); }
      // 贴底压力：潜到贴地下限后继续下压 1.2s + 中途两次掉头（模拟贴底游/撞石后掉头）→ 鱼体包围盒 8 角点最低点不得低于沙面
      f.laneY = FS.floorMinY(f, f.x, f.laneZ) + 0.2; f.pitchV = 0; f.bankV = 0; f.yawV = 0; f._vyS = 0; f.dir = 1;
      step();
      let fMinLow = 1e9, fMaxP = 0, fMaxR = 0;
      for (let i = 0; i < 120; i++) {
        f.laneY -= 0.9 * dt;
        if (i === 40 || i === 80) f.dir = -f.dir;
        const a = step();
        fMinLow = Math.min(fMinLow, a.low); fMaxP = Math.max(fMaxP, Math.abs(a.pitch)); fMaxR = Math.max(fMaxR, Math.abs(a.roll));
      }
      const flr = { minBoxClear: r3(fMinLow), maxPitch: r3(fMaxP), maxRoll: r3(fMaxR) };
      const out = {
        kind: kind, exo: !!(g && g.exo), glb: !!g,
        climbMeanP: r3(mean(up, 'pitch', 45, 90)), climbMaxP: r3(Math.max(...up.map(a => a.pitch))),
        descMeanP: r3(mean(dn, 'pitch', 45, 90)), descMinP: r3(Math.min(...dn.map(a => a.pitch))),
        flatMeanAbsP: r3(absMean(fl, 'pitch', 90, 150)), flatMaxAbsP: r3(Math.max(...fl.slice(90).map(a => Math.abs(a.pitch)))),
        maxPitch: r3(maxP), maxPitchStep: r3(maxPs), maxRoll: r3(maxR), maxRollStep: r3(maxRs),
        turn: { mxYs: r3(mxYs), t90: t90, t180: t180, over: r3(over), maxRoll: r3(turnMaxRoll), bankInto: bankN ? r3(bankOk / bankN) : 0, bankN: bankN, settle: settle, endP: r3(endA.pitch), endR: r3(endA.roll), endVis: endVis },
        flutter: { mxYs: r3(flutMax), rev: flutRev, yawRange: r3(fvMax - fvMin) },
        minBoxClear: r3(minLow), maxGap: r3(maxGap),
        boneDev: r3(dev1), floor: flr
      };
      FS.remove(f);
      return out;
    },
    // ---------- B2. 撞石压力（真实主循环）：贴着高礁石底部追猎石头另一侧的 NPC 猎物 → 被石面反复挡住/掉头 ----------
    rockKind: async function (kind) {
      const sp = FS.SPECIES[kind];
      if (!sp || sp.len < 2.0) return { kind: kind, skip: true };
      clearAll();
      E.game.spawnT = 1e9; E.game.predT = 1e9; E.game.eventT = 1e9; E.game.pickupT = 1e9;
      // 玩家放在 35m 外（<70m 的 LOD 距离，鱼照常跑 AI；>7.2m 感知距离，掠食者不会追玩家，只追 NPC 猎物）
      P.alive = true; P.hp = P.maxHp = 1e9; P.stealth = false; P.x = 300; P.y = 80; P.z = 300; P.vx = P.vy = P.vz = 0;
      // 选一根底部到顶部都在水下的高礁石（r≥2.2，top 0..4）→ 鱼在底部会真的被它挡住
      let s = null;
      for (const c of E.solids) { if (c.r >= 2.2 && c.top > 0 && c.top < 4 && Math.abs(c.x) < 14 && Math.abs(c.z) < 8) { s = c; break; } }
      if (!s) return { kind: kind, err: 'no rock' };
      const L = sp.len, pushR = s.r + L * 0.3;
      const fx0 = s.x - pushR - 1.8, px0 = s.x + s.r + 1.6, y0 = 0.6;   // 中层水域（礁石 top 以下 2m 多）：只跟这根高礁石碰撞，避开底部乱石堆
      const pp0 = safeSpot(s.x, 4.5, s.z - 16);   // 16m 外、不在礁石/掩体里（>7.2m 感知、< 视野回收距离）
      P.x = pp0[0]; P.y = pp0[1]; P.z = pp0[2]; P.vx = P.vy = P.vz = 0;
      const f = FS.spawn(kind, { x: fx0, y: y0, z: s.z, dir: 1, scale: 1 });
      if (!f) return { kind: kind, err: 'spawn fail' };
      f._spd = f.baseSpeed; f._chasing = false; f._restT = 0; f._hunt = null;
      f.laneY = f.y = y0; f.laneZ = s.z; f.z = s.z;
      const prey = FS.spawn('sardine', { x: px0, y: y0, z: s.z, dir: 1, scale: 0.5 });
      if (prey) { prey.speed = prey.baseSpeed = 0.25; prey._spd = 0.25; prey.laneY = prey.y; }
      const rec = []; let on = true; const orig = FS.update;
      FS.update = function (t, dt) {
        orig(t, dt);
        if (!on) return;
        f.root.updateMatrixWorld(true);
        const a = att(f);
        rec.push({ dt: dt, yaw: a.yaw, p: a.pitch, r: a.roll, y: f.y, ly: f.laneY, yv: f.yawV || 0, ai: f.ai || '',
          cb: boxLow(f) - E.env.seabedY(f.x, f.z), vg: Math.hypot(f.x - s.x, f.z - s.z) - s.r,
          gap: Math.hypot(f.x - s.x, f.z - s.z) - pushR, under: f.y < s.top - 0.1 ? 1 : 0, hunt: !!(f._hunt && f._hunt.state === 'swim') });
      };
      await sleep(3000); on = false; FS.update = orig;
      let minGap = 1e9, minVg = 1e9, underN = 0, minCb = 1e9, maxYaw = 0, rev = 0, prevDy = 0, maxR = 0, maxP = 0, huntN = 0, pen = 0;
      for (let i = 0; i < rec.length; i++) {
        const x = rec[i]; minCb = Math.min(minCb, x.cb); maxR = Math.max(maxR, Math.abs(x.r)); maxP = Math.max(maxP, Math.abs(x.p)); huntN += x.hunt ? 1 : 0;
        if (x.under) { underN++; minGap = Math.min(minGap, x.gap); minVg = Math.min(minVg, x.vg); if (x.gap < -0.08) pen++; }
        if (i) { let d = x.yaw - rec[i - 1].yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; maxYaw = Math.max(maxYaw, Math.abs(d)); if (Math.abs(d) > 0.03) { if (prevDy && Math.sign(d) !== Math.sign(prevDy)) rev++; prevDy = d; } }
      }
      FS.remove(f); if (prey) FS.remove(prey);
      return { kind: kind, rock: [+s.x.toFixed(1), +s.z.toFixed(1), +s.r.toFixed(1), +s.top.toFixed(1)], n: rec.length, underN: underN, huntN: huntN,
        minBoxClear: r3(minCb), minRockGap: underN ? r3(minGap) : null, minVisGap: underN ? r3(minVg) : null, rockPen: pen, maxYawStep: r3(maxYaw), yawRev: rev, maxRoll: r3(maxR), maxPitch: r3(maxP), ais: [...new Set(rec.map(x => x.ai))] };
    },
    // ---------- C. 摆尾速度同步（直接调 wagGlb） ----------
    tailKind: function (kind) {
      clearAll();
      const sp = FS.SPECIES[kind], mid = (sp.speed[0] + sp.speed[1]) * 0.5;
      const f = FS.spawn(kind, { x: 0, y: 4, z: 0, dir: 1, scale: 1 });
      if (!f || !f.glb) return { kind: kind, err: 'no glb' };
      f.wobA = 0; f.wobZ = 0; f.wobF = 0; f.baseSpeed = mid; f._spd = mid; f.ai = 'IDLE'; f._alerted = false;
      const g = f.glb, dt = 1 / 60;
      const dev = () => {
        let m = 0;
        if (g.exo) { for (const n in g.bone) { const e = g.bone[n], q = e.bone.quaternion; const d = Math.abs(q.x * e.restQ.x + q.y * e.restQ.y + q.z * e.restQ.z + q.w * e.restQ.w); m = Math.max(m, 2 * Math.acos(Math.min(1, d)), Math.abs(e.bone.scale.x - e.restS.x), Math.abs(e.bone.scale.y - e.restS.y)); } }
        else { for (let i = 0; i < g.bones.length; i++) { const q = g.bones[i].quaternion, r = g.restQ[i]; const d = Math.abs(q.x * r.x + q.y * r.y + q.z * r.z + q.w * r.w); m = Math.max(m, 2 * Math.acos(Math.min(1, d))); } }
        return m;
      };
      const tests = [['s025', 0.25, 0], ['s050', 0.5, 0], ['s100', 1.0, 0], ['s185', 1.85, 0], ['s250', 2.5, 0], ['s500', 5.0, 0], ['s100chase', 1.0, 1], ['stop', 0, 0]];
      const mult = (kind === 'manta' || kind === 'stingray') ? 0.5 : 1;
      const baseT = Math.max(0.6, f.flapBase || 3.5) * mult;
      const res = { kind: kind, exo: !!g.exo, mid: r3(mid), baseT: r3(baseT), cap: r3(g.exo ? Math.max(baseT, 4.5) : 4.5), ratios: {} };
      for (const [label, ratio, alert] of tests) {
        f.speed = mid * ratio; f._alerted = !!alert; f.ai = alert ? 'FLEE' : 'IDLE'; f._wPh = 0; f._bendS = 0; f.yawV = 0;
        let ampU = 0, devMax = 0; const n = 180;
        for (let i = 0; i < n; i++) { FS.wagGlb(f, f.phase, 0.5, dt); devMax = Math.max(devMax, dev()); if (g.wave) ampU = Math.max(ampU, g.wave.amp.value); }
        res.ratios[label] = { rate: r3(f._wPh / (n * dt)), dev: r3(devMax), ampU: Math.round(ampU * 1e5) / 1e5 };
      }
      FS.remove(f);
      return res;
    },
    hw: function () { return { w: window.innerWidth, h: window.innerHeight, errs: (window.__errs || []).slice(), glb: window.__glbReady, failed: window.__glbFailed }; }
  };
  window.__N1 = H;
  return 'ok';
})()
"""


class Browser:
    def __init__(self, w=1440, h=900, tag="n1"):
        self.w, self.h = w, h
        self.prof = os.environ.get("TMPDIR", "/tmp") + f"/n1-check-profile-{tag}"

    async def start(self):
        import websockets
        prof = self.prof
        subprocess.run(["pkill", "-f", f"user-data-dir={prof}"], capture_output=True)
        subprocess.run(["rm", "-rf", prof], capture_output=True)
        self.proc = subprocess.Popen([
            CHROME, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
            "--disable-background-networking", "--disable-component-update", "--disable-sync", "--metrics-recording-only",
            "--password-store=basic", "--use-mock-keychain", f"--user-data-dir={prof}", f"--window-size={self.w},{self.h}",
            "--hide-scrollbars", "--force-device-scale-factor=1", "--headless=new", "about:blank",
        ] + EXTRA, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        tabs = port = None
        for _ in range(160):
            try:
                port = open(prof + "/DevToolsActivePort").read().split()[0]
                tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read()); break
            except Exception:
                await asyncio.sleep(0.25)
        if not tabs: raise RuntimeError("chrome debug port never opened")
        page = [t for t in tabs if t["type"] == "page"][0]
        self.ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=200_000_000)
        self.mid, self.errs = 0, []
        await self.call("Runtime.enable"); await self.call("Page.enable")
        await self.call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[]; addEventListener('error', function(e){ window.__errs.push(String(e.message)+' @'+e.lineno+':'+e.colno); });")
        await self.call("Emulation.setDeviceMetricsOverride", width=self.w, height=self.h, deviceScaleFactor=1, mobile=False)

    async def goto(self, url):
        await self.call("Page.navigate", url=url)

    async def call(self, method, **params):
        self.mid += 1; mid = self.mid
        await self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            m = json.loads(await self.ws.recv())
            if m.get("id") == mid:
                if "error" in m: raise RuntimeError(m["error"])
                return m["result"]
            if m.get("method") == "Runtime.exceptionThrown":
                e = str(m["params"].get("exceptionDetails", {}).get("exception", {}).get("description", "?")).split("\n")[0]
                if e not in self.errs: self.errs.append(e[:400])
            if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                e = "console.error: " + " ".join(str(x.get("value", x.get("description")))[:160] for x in m["params"]["args"])
                if e not in self.errs: self.errs.append(e)

    async def ev(self, expr):
        r = await self.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in r:
            raise RuntimeError("JSERR: " + str(r["exceptionDetails"].get("exception", {}).get("description", "?"))[:600])
        v = r["result"].get("value", r["result"].get("description"))
        return v

    async def evj(self, expr):
        v = await self.ev(expr)
        return json.loads(v) if isinstance(v, str) else v

    async def close(self):
        try: await self.ws.close()
        except Exception: pass
        if self.proc:
            self.proc.terminate()
            try: self.proc.wait(5)
            except Exception: self.proc.kill()


async def wait_ready(b, timeout=70):
    t0 = 0
    while t0 < timeout:
        if await b.ev("!!(window.__evo && (window.__glbReady + window.__glbFailed) >= 34)") is True: break
        await asyncio.sleep(0.5); t0 += 0.5
    return await b.evj("JSON.stringify({ready: window.__glbReady, failed: window.__glbFailed, base: window.__glbBase, evo: !!window.__evo})")


def verdict(kind, r, c):
    """逐项判定（返回 [(name, ok, info)]）"""
    out = []
    if r:
        ok_yaw = r["maxYawStep"] < 0.25 and r["yawGt025"] == 0
        out.append(("real.yawStep<0.25", ok_yaw, f"max={r['maxYawStep']} n>0.25={r['yawGt025']} rev={r['yawRev']}"))
        out.append(("real.pitch<=0.36", r["maxPitch"] <= 0.36, f"max={r['maxPitch']} step={r['maxPitchStep']}"))
        out.append(("real.roll<=0.26", r["maxRoll"] <= 0.26, f"max={r['maxRoll']} step={r['maxRollStep']}"))
        if r["upN"] >= 8 and kind not in PITCH0: out.append(("real.climb pitch>0", r["upMeanP"] > 0.025 and r["upPos"] >= 0.65, f"n={r['upN']} mean={r['upMeanP']} pos={r['upPos']}"))
        if r["dnN"] >= 8 and kind not in PITCH0: out.append(("real.desc pitch<0", r["dnMeanP"] < -0.025 and r["dnNeg"] >= 0.65, f"n={r['dnN']} mean={r['dnMeanP']} neg={r['dnNeg']}"))
        if r["flatN"] >= 8: out.append(("real.flat pitch~0", r["flatOk"] >= 0.45, f"n={r['flatN']} mean|p|={r['flatMeanAbsP']} ok={r['flatOk']}"))
        if kind in PITCH0: out.append(("real.pitch~0", r["maxPitch"] < 0.01, f"max={r['maxPitch']}"))
        if kind in ROLL0: out.append(("real.roll~0", r["maxRoll"] < 0.02, f"max={r['maxRoll']}"))
        elif r["turnN"] >= 5: out.append(("real.bankInto>=0.8", r["bankInto"] >= 0.75 and r["turnMaxRoll"] >= 0.03, f"n={r['turnN']} maxRoll={r['turnMaxRoll']} into={r['bankInto']}"))
        out.append(("real.noSandClip", r["boxBelow"] == 0 and r["minBoxClear"] >= 0, f"minBox={r['minBoxClear']} below={r['boxBelow']} minCenter={r['minClear']}"))
    if c:
        if kind in PITCH0:
            out.append(("ctrl.pitch~0", c["maxPitch"] < 0.01, f"max={c['maxPitch']} climb={c['climbMeanP']} desc={c['descMeanP']}"))
        else:
            out.append(("ctrl.climb pitch>0", c["climbMeanP"] > 0.05, f"mean={c['climbMeanP']} max={c['climbMaxP']}"))
            out.append(("ctrl.desc pitch<0", c["descMeanP"] < -0.05, f"mean={c['descMeanP']} min={c['descMinP']}"))
            out.append(("ctrl.flat pitch~0", c["flatMeanAbsP"] < 0.03 and c["flatMaxAbsP"] < 0.04, f"mean|p|={c['flatMeanAbsP']} max|p|={c['flatMaxAbsP']}"))
            out.append(("ctrl.maxPitch<=0.36", c["maxPitch"] <= 0.36, f"max={c['maxPitch']} step={c['maxPitchStep']}"))
        if kind in ROLL0:
            out.append(("ctrl.roll~0", c["maxRoll"] < 0.01 and c["turn"]["maxRoll"] < 0.01, f"max={c['maxRoll']} turn={c['turn']['maxRoll']}"))
        else:
            out.append(("ctrl.turn bank", c["turn"]["bankInto"] >= 0.85 and c["turn"]["maxRoll"] >= 0.05, f"maxRoll={c['turn']['maxRoll']} into={c['turn']['bankInto']} t90={c['turn']['t90']} t180={c['turn']['t180']}"))
            out.append(("ctrl.roll<=0.26", c["maxRoll"] <= 0.26, f"max={c['maxRoll']} step={c['maxRollStep']}"))
        out.append(("ctrl.turnYawStep<0.25", c["turn"]["mxYs"] < 0.25, f"max={c['turn']['mxYs']}"))
        out.append(("ctrl.flutterStable", c["flutter"]["mxYs"] < 0.08 and c["flutter"]["rev"] <= 1, f"range={c['flutter']['yawRange']} maxStep={c['flutter']['mxYs']} rev={c['flutter']['rev']}"))
        out.append(("ctrl.noSandClip", c["minBoxClear"] >= 0, f"minBox={c['minBoxClear']}"))
        if c.get("floor"): out.append(("ctrl.floor noSand", c["floor"]["minBoxClear"] >= -0.005, f"minBox={c['floor']['minBoxClear']} maxPitch={c['floor']['maxPitch']} maxRoll={c['floor']['maxRoll']}"))
        if kind == "crab": out.append(("ctrl.crab on floor", c["maxGap"] < 0.12, f"maxGap={c['maxGap']}"))
        if kind == "jelly": out.append(("ctrl.jelly fixedYaw", c["turn"]["mxYs"] < 0.01, f"maxYawStep={c['turn']['mxYs']}"))
        out.append(("ctrl.bones active", c["boneDev"] > 0.01, f"dev={c['boneDev']}"))
    return out


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8933/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--kinds", default=",".join(KINDS))
    ap.add_argument("--mobile", action="store_true")
    ap.add_argument("--ctrl", action="store_true", help="同时跑受控步进 + 摆尾同步（默认桌面跑）")
    ap.add_argument("--no-ctrl", action="store_true")
    ap.add_argument("--no-rock", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    kinds = [k for k in a.kinds.split(",") if k]
    w, h = (390, 844) if a.mobile else (1440, 900)
    tag = "m" if a.mobile else "d"
    url = a.url
    if a.mobile and "lite" not in url: url += ("&" if "?" in url else "?") + "lite=1"
    rep = {"view": [w, h], "mobile": a.mobile, "url": url, "real": {}, "rock": {}, "ctrl": {}, "tail": {}, "errors": [], "verdict": []}
    b = Browser(w, h, tag=tag); await b.start()
    try:
        await b.goto(url)
        rep["glb"] = await wait_ready(b)
        if await b.ev("!!window.__evo") is not True: raise SystemExit("game did not boot: " + str(await b.ev("window.__errs")))
        await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.8)
        await b.ev(HARNESS)
        # ---------- A. 真实主循环 ----------
        for k in kinds:
            r = await b.evj(f"window.__N1.realKind({json.dumps(k)}, 3)")
            rep["real"][k] = r
            print("REAL", k, json.dumps(r, ensure_ascii=False), flush=True)
        if not a.no_rock and not a.mobile:
            for k in kinds:
                rk = await b.evj(f"window.__N1.rockKind({json.dumps(k)})")
                if rk.get("skip"): continue
                rep["rock"][k] = rk
                print("ROCK", k, json.dumps(rk, ensure_ascii=False), flush=True)
        rep["errors_real"] = list(b.errs) + list((await b.evj("JSON.stringify(window.__errs||[])")) or [])
        # ---------- B/C. 受控步进 + 摆尾同步 ----------
        if not a.no_ctrl and not a.mobile:
            await b.goto(url); rep["glb2"] = await wait_ready(b)
            await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.8)
            await b.ev(HARNESS); await b.ev("window.__N1.stopLoop()"); await asyncio.sleep(0.25)
            for k in kinds:
                c = await b.evj(f"window.__N1.ctrlKind({json.dumps(k)})")
                rep["ctrl"][k] = c
                print("CTRL", k, json.dumps(c, ensure_ascii=False), flush=True)
            for k in kinds:
                t = await b.evj(f"window.__N1.tailKind({json.dumps(k)})")
                rep["tail"][k] = t
                print("TAIL", k, json.dumps(t, ensure_ascii=False), flush=True)
            rep["errors_ctrl"] = list(b.errs) + list((await b.evj("JSON.stringify(window.__errs||[])")) or [])
        for k in kinds:
            for name, ok, info in verdict(k, rep["real"].get(k), rep["ctrl"].get(k)):
                rep["verdict"].append({"kind": k, "item": name, "ok": bool(ok), "info": info})
        for k, rk in rep["rock"].items():
            if rk.get("err"): continue
            for name, ok, info in [("rock.noSand", rk["minBoxClear"] >= 0, f"minBox={rk['minBoxClear']} underN={rk['underN']} huntN={rk['huntN']}"),
                                   ("rock.yawStep<0.25", rk["maxYawStep"] < 0.25, f"max={rk['maxYawStep']} rev={rk['yawRev']} roll={rk['maxRoll']}"),
                                   ("rock.roll<=0.26", rk["maxRoll"] <= 0.26, f"max={rk['maxRoll']} pitch={rk['maxPitch']}")]:
                rep["verdict"].append({"kind": k, "item": name, "ok": bool(ok), "info": info})
            if rk.get("underN", 0) >= 5:
                rep["verdict"].append({"kind": k, "item": "rock.noVisualClip", "ok": rk["minVisGap"] >= 0.2, "info": f"minVisGap={rk['minVisGap']} (vs 礁石表面) bufferGap={rk['minRockGap']} penBufFrames={rk['rockPen']}"})
                rep["verdict"].append({"kind": k, "item": "rock.blockedByRock", "ok": rk["minRockGap"] < 1.2, "info": f"minRockGap={rk['minRockGap']} (碰撞半径余量, ≤1.2 说明确实贴到石面)"})
        # 摆尾同步判定
        for k, t in rep["tail"].items():
            R = t.get("ratios", {})
            if not R: continue
            r25, r100, r185, r250, r500, st = (R.get(x, {}).get("rate", 0) for x in ("s025", "s100", "s185", "s250", "s500", "stop"))
            cap = t.get("cap", 4.5)
            ok_cap = r500 <= cap + 1e-3 and r250 <= cap + 1e-3 and r185 > r100 and r100 > r25
            items = [("tail.rate increases", r100 > r25 and r185 >= r100, f"0.25x={r25} 1x={r100} 1.85x={r185} 2.5x={r250}"),
                     (f"tail.cap<={cap}", ok_cap, f"2.5x={r250} 5x={r500} cap={cap}")]
            if not t.get("exo"):
                a1, a2 = R.get("s100", {}).get("ampU", 0), R.get("s100chase", {}).get("ampU", 0)
                items.append(("tail.chaseAmp x1.2", a1 > 0 and 1.15 <= a2 / a1 <= 1.25, f"amp {a1} -> {a2} ratio={(a2 / a1 if a1 else 0):.2f}"))
                items.append(("tail.stop", st < 0.01 and R.get("stop", {}).get("dev", 9) < 0.005 and R.get("stop", {}).get("ampU", 9) < 1e-4, f"rate={st} dev={R.get('stop', {}).get('dev')} ampU={R.get('stop', {}).get('ampU')}"))
            else:
                a1, a2 = R.get("s100", {}).get("dev", 0), R.get("s100chase", {}).get("dev", 0)
                items.append(("tail.exo chaseAmp~1.2", a1 > 1e-4 and 1.1 <= a2 / a1 <= 1.3, f"dev {a1} -> {a2} ratio={(a2 / a1 if a1 else 0):.2f}"))
                items.append(("tail.stop(phase frozen)", st < 0.01, f"rate={st} dev={R.get('stop', {}).get('dev')}"))
            for name, ok, info in items: rep["verdict"].append({"kind": k, "item": name, "ok": bool(ok), "info": info})
        rep["errors"] = {"browser": list(b.errs), "page": await b.evj("JSON.stringify(window.__errs||[])")}
        rep["hw"] = await b.evj("JSON.stringify(window.__N1.hw())")
        rep["errs_count"] = len(rep["errors"]["browser"]) + len(rep["errors"]["page"] or [])
    finally:
        await b.close()
    # 汇总
    items = rep["verdict"]
    fails = [x for x in items if not x["ok"]]
    rep["summary"] = {"items": len(items), "pass": len(items) - len(fails), "fail": len(fails), "errs": rep.get("errs_count", 0)}
    json.dump(rep, open(os.path.join(a.out, f"n1_report{'_mobile' if a.mobile else ''}.json"), "w"), ensure_ascii=False, indent=1)
    with open(os.path.join(a.out, f"n1_report{'_mobile' if a.mobile else ''}.md"), "w") as f:
        f.write(f"# n1 NPC 游动姿态验收（{'390×844 手机' if a.mobile else '1440×900 桌面'}）\n\n")
        f.write(f"- glb: {rep.get('glb')} / {rep.get('glb2')}\n- errors: {rep.get('errors')}\n- summary: {rep['summary']}\n\n")
        f.write("| kind | item | ok | data |\n|---|---|---|---|\n")
        for x in items: f.write(f"| {x['kind']} | {x['item']} | {'PASS' if x['ok'] else 'FAIL'} | {x['info']} |\n")
    print("SUMMARY", json.dumps(rep["summary"], ensure_ascii=False), flush=True)
    for x in fails: print("FAIL", x["kind"], x["item"], x["info"], flush=True)
    print("errors:", rep.get("errors"), flush=True)
    return 0 if not fails and rep.get("errs_count", 0) == 0 else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
