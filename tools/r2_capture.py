#!/usr/bin/env python3
"""r2_capture.py —— 礁石替换 + 水母外观 验收采集（真实 index.html，CDP headless + ANGLE Metal）。

用法（仓库根目录）:
  python3 tools/r2_capture.py --tag before --root /path/to/before-worktree
  python3 tools/r2_capture.py --tag after  --root .

每个设备（桌面 1280×800 ?q=high / 手机 390×844 ?q=medium）拍：
  reef   核心珊瑚礁（出生点礁盘，同 v9_beauty 机位）
  garden 珊瑚花园（108,-54）
  wreck  沉船区（29,45 朝沉船看）
  jelly  水母近景（固定 1 只 jelly scale 1.6 + 1 只 clown 贴边）
存 shots2/r2_rock_<tag>.png（=桌面 reef）、r2_rock_<tag>_garden.png、r2_rock_<tag>_wreck.png、
   r2_rock_<tag>_mobile.png（手机 reef）、r2_rock_<tag>_mobile_garden.png、
   r2_jelly_<tag>.png / r2_jelly_<tag>_mobile.png；JSON 写 shots2/r2_<tag>.json
   （帧率、envGlb 状态、实例列表、贴地余量、隐藏的旧低模大石、水母材质/面数、报错）。
"""
import argparse, asyncio, json, os, statistics, sys, time, threading, functools, http.server, socketserver

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT_DIR = os.path.join(os.path.dirname(HERE), "shots2")

VIEWS = {
    "reef":   dict(px=0.0,   pz=-5.0,  y="floor+2.6", yaw=-1.5708, pitch=0.17, dist=1.25),
    "garden": dict(px=108.0, pz=-54.0, y="floor+2.8", yaw=-1.5708, pitch=0.15, dist=1.30),
    "wreck":  dict(px=29.0,  pz=45.0,  y="floor+2.6", yaw=-2.30,   pitch=0.14, dist=1.45),
}
DECOR = {
    "reef":   [("clown", 1.0, -3.5, 1.0, -8.0), ("tang", 1.0, 3.0, 1.6, -9.5), ("sardine", 0.8, -1.5, 2.6, -10.5),
               ("sardine", 0.8, 0.5, 2.9, -11.5), ("sardine", 0.8, 2.0, 2.5, -10.0), ("butterfly", 0.9, 4.5, 0.6, -7.0)],
    "garden": [("clown", 1.0, 104.5, 1.2, -57.0), ("tang", 1.0, 111.0, 1.8, -51.5), ("butterfly", 0.9, 106.0, 0.8, -50.0),
               ("sardine", 0.8, 109.5, 2.6, -58.0), ("sardine", 0.8, 110.5, 2.9, -57.0), ("sardine", 0.8, 111.0, 2.4, -58.5)],
    "wreck":  [("sardine", 0.8, 33.0, 1.2, 48.0), ("sardine", 0.8, 34.5, 1.6, 47.0), ("sardine", 0.8, 35.5, 1.1, 48.6),
               ("yellowtail", 1.0, 37.0, 2.4, 50.0), ("butterfly", 0.9, 31.0, 2.0, 44.0)],
}


def js_shot(view):
    v = VIEWS[view]
    yexpr = "E.env.seabedY(P.x, P.z) + 2.6" if v["y"] == "floor+2.6" else "E.env.seabedY(P.x, P.z) + 2.8"
    dec = json.dumps(DECOR[view])
    return r"""(async () => {
  const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp || P.hp;
  P.x = %PX%; P.z = %PZ%; P.y = %Y%;
  P.vx = 0; P.vy = 0; P.vz = 0;
  cam.mode = 'orbit'; cam.yaw = %YAW%; cam.pitch = %PITCH%; cam.userDist = %DIST%;
  cam.lx = P.x; cam.ly = P.y; cam.lz = P.z;
  const dec = %DEC%;
  for (const d of dec) { const f = E.spawnAt(d[0], d[1], d[2], %Y% + d[3], 1, d[4]); if (f) { f._spd = 0.15 * (f.baseSpeed || 1); } }
  await sleep(2600);
  return JSON.stringify({ x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2),
    cam: E.camera.position.toArray().map(v => +v.toFixed(2)), tier: E.qualityInfo().tier,
    depth: E.depthEnv(), fish: (E.fishSys.list || []).length });
})()""".replace("%PX%", str(v["px"])).replace("%PZ%", str(v["pz"])).replace("%Y%", yexpr) \
        .replace("%YAW%", str(v["yaw"])).replace("%PITCH%", str(v["pitch"])).replace("%DIST%", str(v["dist"])).replace("%DEC%", dec)


JS_JELLY_FROZEN = r"""(async () => {
  // 桌面专用：冻结主循环 + 手动走一遍后处理管线渲染特写（同 r1_env_check；手机端冻结后画面不进画布，手机走 LIVE 版）
  const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp || P.hp;
  const sb = E.env.seabedY(30, 0);
  P.x = 16.0; P.z = 0; P.y = sb + 4.6; P.vx = 0; P.vy = 0; P.vz = 0;
  cam.mode = 'orbit'; cam.yaw = -1.5708; cam.pitch = 0.06; cam.userDist = 1.0;
  cam.lx = P.x; cam.ly = P.y; cam.lz = P.z;
  await sleep(200);
  if (!window.__R2) {
    const R = E.renderer, C = E.camera, S = E.scene, Pp = E.post;
    window.requestAnimationFrame = function () { return 0; };
    const H = window.__R2 = {};
    H.render = function (t) {
      const pu = Pp.mat.uniforms;
      pu.uTime.value = t; pu.uWobble.value = 1; pu.uNear.value = C.near; pu.uFar.value = C.far;
      C.updateMatrixWorld(true);
      pu.uProjInv.value.copy(C.projectionMatrixInverse); pu.uCamWorld.value.copy(C.matrixWorld);
      R.setRenderTarget(Pp.rt); R.render(S, C); R.setRenderTarget(null);
      R.render(Pp.scene2, Pp.cam2);
    };
    H.look = function (px, py, pz, tx, ty, tz, fov) {
      C.fov = fov || 50; C.aspect = window.innerWidth / Math.max(1, window.innerHeight); C.updateProjectionMatrix();
      C.position.set(px, py, pz); C.lookAt(tx, ty, tz); C.updateMatrixWorld(true);
      if (window.__zones && window.__zones.update) window.__zones.update(12, 0.016, C);
      H.render(12);
    };
  }
  await sleep(250);   // 让改 rAF 之前已排队的那一帧跑完，之后不再有游戏帧覆盖画布
  // 冻结后再 spawn：水母 (34.4, sb+4.35, 0) scale 1.0（伞径 2.24m / 全长 2.8m）+ 小丑鱼参照
  const jx = 34.4, jy = sb + 4.35, jz = 0;
  const J = E.spawnAt('jelly', 1.0, jx, jy, 1, jz);
  if (J) { J.root.position.set(jx, jy, jz); J.root.updateMatrixWorld(true); }
  const Cf = E.spawnAt('clown', 0.9, 36.0, sb + 4.05, -1, 0.6);
  if (Cf) { Cf.root.position.set(36.0, sb + 4.05, 0.6); Cf.root.updateMatrixWorld(true); }
  const mats = [];
  if (J) { J.root.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) mats.push({ name: m.name, opacity: +(m.opacity !== undefined ? m.opacity : 1).toFixed(3), transparent: !!m.transparent, blending: m.blending, depthWrite: !!m.depthWrite, side: m.side, color: m.color ? '#' + m.color.getHexString() : null }); if (o.geometry && o.geometry.index) mats.push({ tris: o.geometry.index.count / 3 }); } }); }
  const d = 5.4;
  const cx0 = jx - d * 0.72, cy0 = jy + d * 0.16, cz0 = jz + d * 0.68;
  window.__R2.look(cx0, cy0, cz0, jx, jy - d * 0.04, jz, 50);
  let cov = null;
  if (J) {
    const Rr = E.renderer, cv = Rr.domElement, c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height;
    const x2 = c2.getContext('2d', { willReadFrequently: true });
    x2.drawImage(cv, 0, 0); const A = x2.getImageData(0, 0, c2.width, c2.height);
    J.root.visible = false; window.__R2.look(cx0, cy0, cz0, jx, jy - d * 0.04, jz, 50); x2.drawImage(cv, 0, 0); const Bm = x2.getImageData(0, 0, c2.width, c2.height);
    J.root.visible = true; window.__R2.look(cx0, cy0, cz0, jx, jy - d * 0.04, jz, 50);
    const W = A.width, Hh = A.height, da = A.data, db = Bm.data;
    let n = 0, sr = 0, sg = 0, sb2 = 0, xa = W, xb = -1, ya = Hh, yb = -1, bright = 0, maxd = 0;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const dd = Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]);
      if (dd > maxd) maxd = dd;
      if (dd > 14) {
        n++; sr += da[k]; sg += da[k + 1]; sb2 += da[k + 2]; if (da[k] * 0.2126 + da[k + 1] * 0.7152 + da[k + 2] * 0.0722 > 110) bright++;
        if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y;
      }
    }
    cov = { px: n, frac: +(n / (W * Hh)).toFixed(3), box: [xa, ya, xb, yb], meanRGB: n ? [Math.round(sr / n), Math.round(sg / n), Math.round(sb2 / n)] : null, brightFrac: n ? +(bright / n).toFixed(3) : 0, maxDiff: maxd, W: W, H: Hh };
    const Cc = E.camera, b3 = new THREE.Box3().setFromObject(J.root), vs = [];
    for (let k = 0; k < 8; k++) {
      const p = new THREE.Vector3(k & 1 ? b3.max.x : b3.min.x, k & 2 ? b3.max.y : b3.min.y, k & 4 ? b3.max.z : b3.min.z).project(Cc);
      vs.push([Math.round((p.x * 0.5 + 0.5) * W), Math.round((1 - (p.y * 0.5 + 0.5)) * Hh)]);
    }
    cov.proj = [Math.min(...vs.map(v => v[0])), Math.min(...vs.map(v => v[1])), Math.max(...vs.map(v => v[0])), Math.max(...vs.map(v => v[1]))];
    cov.wsize = b3.getSize(new THREE.Vector3()).toArray().map(v => +v.toFixed(2));
  }
  window.__r2HideJelly = function () { if (J) { J.root.visible = false; window.__R2.look(cx0, cy0, cz0, jx, jy - d * 0.04, jz, 50); } return 1; };
  window.__r2ShowJelly = function () { if (J) { J.root.visible = true; window.__R2.look(cx0, cy0, cz0, jx, jy - d * 0.04, jz, 50); } return 1; };
  await sleep(150);
  return JSON.stringify({ jelly: !!J, jp: [jx, jy, jz].map(v => +v.toFixed(2)), jlen: J ? +J.len.toFixed(2) : null, cover: cov,
    jglb: J ? !!J.glb : null, jellyMats: mats, cam: [cx0, cy0, cz0].map(v => +v.toFixed(2)), fish: E.fishSys.list.length, tier: E.qualityInfo().tier });
})()"""

JS_JELLY_LIVE = r"""(async () => {
  // 水母特写：走真实主循环 + 真实后处理（桌面/手机通用；不冻结 rAF——手机端冻结后手动渲染不进画布）
  const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp || P.hp;
  const sb = E.env.seabedY(30, 0);
  const jx = 34.4, jy = sb + 4.35, jz = 0;
  // 水母（scale 1.0：伞径 2.24m / 全长 2.8m）+ 右前方小丑鱼（0.9×）做大小参照
  const J = E.spawnAt('jelly', 1.0, jx, jy, 1, jz);
  const Cf = E.spawnAt('clown', 0.9, jx + 1.7, jy - 0.25, -1, jz + 0.5);
  // 玩家挪到水母位置并隐藏玩家鱼模型：orbit 相机锚在玩家上 → 水母正好居中
  P.x = jx; P.z = jz; P.y = jy; P.vx = P.vy = P.vz = 0;
  if (P.f && P.f.root) P.f.root.visible = false;
  cam.mode = 'orbit'; cam.yaw = -1.5708; cam.pitch = 0.05; cam.userDist = __DIST__;
  cam.lx = P.x; cam.ly = P.y; cam.lz = P.z;
  const pin = () => {                            // 钉住玩家/水母/小丑鱼（防 AI/物理漂移；顺带等相机 lerp 到位）
    P.x = jx; P.y = jy; P.z = jz; P.vx = P.vy = P.vz = 0;
    if (P.f && P.f.root) P.f.root.visible = false;
    if (J) { J.x = jx; J.y = jy; J.z = jz; J.speed = 0; J.laneY = jy; if (J.root) J.root.position.set(jx, jy, jz); }
    if (Cf) { Cf.x = jx + 1.7; Cf.y = jy - 0.25; Cf.z = jz + 0.5; Cf.speed = 0; if (Cf.root) Cf.root.position.set(Cf.x, Cf.y, Cf.z); }
  };
  for (let i = 0; i < 24; i++) { pin(); await sleep(60); }
  window.__r2Pin = setInterval(pin, 16);         // 之后（含 Python 截图等待期间）继续钉住，直到页面关闭
  const mats = [];
  if (J) { J.root.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) mats.push({ name: m.name, opacity: +(m.opacity !== undefined ? m.opacity : 1).toFixed(3), transparent: !!m.transparent, blending: m.blending, depthWrite: !!m.depthWrite, side: m.side, color: m.color ? '#' + m.color.getHexString() : null }); if (o.geometry && o.geometry.index) mats.push({ tris: o.geometry.index.count / 3 }); } }); }
  // 水母屏幕覆盖/像素均值：同机位开关 J.root.visible 画布回读差分（桌面 1:1 有效；手机 pixelRatio 0.8 画布回读恒空白 → px=0，以页面截图为准）
  let cov = null;
  if (J) {
    const Rr = E.renderer, cv = Rr.domElement, c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height;
    const x2 = c2.getContext('2d', { willReadFrequently: true });
    x2.drawImage(cv, 0, 0); const A = x2.getImageData(0, 0, c2.width, c2.height);
    J.root.visible = false; await sleep(180); x2.drawImage(cv, 0, 0); const Bm = x2.getImageData(0, 0, c2.width, c2.height);
    J.root.visible = true; await sleep(160);
    const W = A.width, Hh = A.height, da = A.data, db = Bm.data;
    let n = 0, sr = 0, sg = 0, sb2 = 0, xa = W, xb = -1, ya = Hh, yb = -1, bright = 0, maxd = 0, sumd = 0;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const dd = Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]);
      if (dd > maxd) maxd = dd; sumd += dd;
      if (dd > 14) {
        n++; sr += da[k]; sg += da[k + 1]; sb2 += da[k + 2]; if (da[k] * 0.2126 + da[k + 1] * 0.7152 + da[k + 2] * 0.0722 > 110) bright++;
        if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y;
      }
    }
    cov = { px: n, frac: +(n / (W * Hh)).toFixed(3), box: [xa, ya, xb, yb], meanRGB: n ? [Math.round(sr / n), Math.round(sg / n), Math.round(sb2 / n)] : null, brightFrac: n ? +(bright / n).toFixed(3) : 0, maxDiff: maxd, meanDiff: +(sumd / (W * Hh)).toFixed(2), W: W, H: Hh };
    const Cc = E.camera, b3 = new THREE.Box3().setFromObject(J.root), vs = [];
    for (let k = 0; k < 8; k++) {
      const p = new THREE.Vector3(k & 1 ? b3.max.x : b3.min.x, k & 2 ? b3.max.y : b3.min.y, k & 4 ? b3.max.z : b3.min.z).project(Cc);
      vs.push([Math.round((p.x * 0.5 + 0.5) * W), Math.round((1 - (p.y * 0.5 + 0.5)) * Hh)]);
    }
    cov.proj = [Math.min(...vs.map(v => v[0])), Math.min(...vs.map(v => v[1])), Math.max(...vs.map(v => v[0])), Math.max(...vs.map(v => v[1]))];
    cov.wsize = b3.getSize(new THREE.Vector3()).toArray().map(v => +v.toFixed(2));
    cov.camPos = E.camera.position.toArray().map(v => +v.toFixed(2)); cov.camDist = +cam.dist.toFixed(2);
  }
  window.__r2HideJelly = function () { if (J) J.root.visible = false; return 1; };
  window.__r2ShowJelly = function () { if (J) J.root.visible = true; return 1; };
  const probes = [];
  for (let i = 0; i < 4; i++) { await sleep(140); const v = new THREE.Vector3(jx, jy, jz).project(E.camera); probes.push([+v.x.toFixed(2), +v.y.toFixed(2), +E.camera.position.x.toFixed(2), +E.camera.position.y.toFixed(2), +E.camera.position.z.toFixed(2), +cam.lx.toFixed(2), +cam.dist.toFixed(2), +(J ? J.root.position.x : 0).toFixed(2), +(J ? J.root.position.z : 0).toFixed(2), J ? (J.root.visible ? 1 : 0) : 0]); }
  const ndcV = new THREE.Vector3(jx, jy, jz).project(E.camera);
  return JSON.stringify({ probes: probes, jelly: !!J, jp: [jx, jy, jz], jlen: J ? +J.len.toFixed(2) : null, cover: cov,
    ndc: [+ndcV.x.toFixed(3), +ndcV.y.toFixed(3)], camL: [+cam.lx.toFixed(2), +cam.ly.toFixed(2), +cam.lz.toFixed(2)], camYaw: +cam.yaw.toFixed(3), camMode: cam.mode, camDist: +cam.dist.toFixed(2),
    cpos: E.camera.position.toArray().map(v => +v.toFixed(2)), jroot: J ? J.root.position.toArray().map(v => +v.toFixed(2)) : null, jvis: J ? J.root.visible : null,
    jglb: J ? !!J.glb : null, jellyMats: mats, fish: E.fishSys.list.length, tier: E.qualityInfo().tier });
})()"""

JS_INFO = r"""JSON.stringify((() => {
  const e = window.__envGlb || {};
  const out = { envGlb: { enabled: e.enabled, base: e.base, lite: e.lite, fallback: e.fallback, ready: e.ready, failed: e.failed, total: e.total,
      instances: e.instances, plan: e.plan, rockPlan: e.rockPlan, hiddenProc: e.hiddenProc, procBig: e.procBig, procBigHidden: e.procBigHidden, procBigShrunk: e.procBigShrunk, state: e.state, dir: e.dir, ms: e.ms, err: e.err, wreckOk: e.wreckOk },
    fish: { ready: window.__glbReady, failed: window.__glbFailed, lite: window.__glbLite, base: window.__glbBase } };
  try {
    const Z = window.__zones;
    if (Z) {
      out.rockPlan = (Z.rockPlan || []).map(r => ({ kind: r.kind, zone: r.zone, x: r.x, y: r.y, z: r.z, sc: r.sc, gap: r.gap, replaced: r.replaced }));
      out.hiddenProc = (Z.hiddenProcRocks || []).length;
      out.glbPlan = Z.glbPlan || 0;
      out.zones = (Z.zones || []).map(z => ({ name: z.name, x: z.x, z: z.z, r: z.r }));
      // 贴地余量：遍历 glb 礁石实例（userData.envGlb 以 reef_rock_ 开头）包围盒底 - 沙面
      const S = window.__evo.scene, env = window.__evo.env; S.updateMatrixWorld(true);
      const gaps = [];
      S.traverse(o => {
        if (o.userData && o.userData.envGlb && /^reef_rock_/.test(o.userData.envGlb)) {
          const b = new THREE.Box3().setFromObject(o);
          gaps.push({ kind: o.userData.envGlb, zone: o.userData.zone, x: +o.position.x.toFixed(2), z: +o.position.z.toFixed(2), sc: +o.scale.x.toFixed(2),
            gap: +(b.min.y - env.seabedY(o.position.x, o.position.z)).toFixed(3), top: +(b.max.y - env.seabedY(o.position.x, o.position.z)).toFixed(2),
            w: +(b.max.x - b.min.x).toFixed(2), d: +(b.max.z - b.min.z).toFixed(2) });
        }
      });
      out.rockGaps = gaps; out.rockGapN = gaps.length;
      out.rockGapMax = gaps.length ? Math.max.apply(null, gaps.map(g => g.gap)) : null;
      out.rockGapMin = gaps.length ? Math.min.apply(null, gaps.map(g => g.gap)) : null;
      // glb 实例（含珊瑚/礁石）总数 + 隐藏的旧低模大石（缩放为 0 的实例按 bucket 计数）
      let hidden = 0, rockInst = 0;
      S.traverse(o => {
        if (o.isInstancedMesh && o.userData && o.userData.zone !== undefined) {
          const m = new THREE.Matrix4(), s = new THREE.Vector3();
          for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); s.setFromMatrixScale(m); if (s.x < 1e-4) hidden++; }
        }
      });
      out.zeroScaleInstances = hidden;
      out.solids = (window.__evo.solids || []).length;
    }
  } catch (err) { out.infoErr = String(err && err.message || err); }
  return out;
})())"""


def cover_from_pair(a_path, b_path):
    """同机位有/无水母两张截图 → 覆盖像素 / 均值 RGB / 亮像素占比 / 包围盒。"""
    from PIL import Image
    A = Image.open(a_path).convert("RGB"); Bm = Image.open(b_path).convert("RGB")
    W, H = A.size
    da, db = A.load(), Bm.load()
    n = 0; sr = sg = sb = bright = 0; xa, ya, xb, yb = W, H, -1, -1
    for y in range(H):
        for x in range(W):
            ca = da[x, y]; cb = db[x, y]
            if abs(ca[0] - cb[0]) + abs(ca[1] - cb[1]) + abs(ca[2] - cb[2]) > 18:
                n += 1; sr += ca[0]; sg += ca[1]; sb += ca[2]
                if ca[0] * 0.2126 + ca[1] * 0.7152 + ca[2] * 0.0722 > 110: bright += 1
                if x < xa: xa = x
                if x > xb: xb = x
                if y < ya: ya = y
                if y > yb: yb = y
    return {"px": n, "frac": round(n / float(W * H), 3), "box": [xa, ya, xb, yb], "W": W, "H": H, "reliable": (n / float(W * H)) < 0.2,
            "meanRGB": [round(sr / n), round(sg / n), round(sb / n)] if n else None, "brightFrac": round(bright / float(n), 3) if n else 0}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root):
    h = functools.partial(Quiet, directory=root)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


async def run_device(tag, device, w, h, q, root, outdir, fps_rounds):
    srv, port = serve(root)
    url = f"http://127.0.0.1:{port}/index.html?q={q}"
    b = Browser(w, h, f"r2-{tag}-{device}")
    res = {"tag": tag, "device": device, "w": w, "h": h, "q": q, "views": {}, "errors": []}
    try:
        await b.start()
        await b.goto(url)
        for _ in range(300):
            ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 7))")
            if ok is True:
                break
            await asyncio.sleep(0.25)
        await asyncio.sleep(1.2)
        # 隐藏 HUD：纯 3D 画面对比
        await b.ev("""(() => { const ids = ['hud','me','labels','vignette','hurt','flash','hint','zone-lock','mm-wrap','zoom-pad','move-pad','btn-dash','btn-stealth','fx','toast','combo-tag','hidden-tag','lock-ring','lock-box','lock-info','crosshair','dmg-layer','buffs']; for (const id of ids) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } document.querySelectorAll('.hud,.hud-el,canvas + div').forEach(e => {}); return 1; })()""")
        for view in ("reef", "garden", "wreck"):
            info = await b.ev(js_shot(view))
            await asyncio.sleep(0.5)
            p = os.path.join(outdir, f"r2_rock_{tag}.png" if (device == "desktop" and view == "reef") else f"r2_rock_{tag}_{'' if device == 'desktop' else 'mobile_'}{view}.png")
            await b.shot(p)
            res["views"][view] = {"info": info, "file": os.path.basename(p)}
            print(f"[{tag}/{device}] {view} -> {os.path.basename(p)} :: {str(info)[:200]}", flush=True)
        info = await b.ev(js_shot("reef"))
        await asyncio.sleep(0.4)
        fps = []
        for _ in range(fps_rounds):
            fps.append(await b.ev("window.__evo.measureFps(2200)"))
            await asyncio.sleep(0.25)
        res["fps"] = fps
        res["fpsMedian"] = statistics.median(fps) if fps else None
        info = await b.ev(js_shot("reef"))
        res["perf"] = await b.ev("JSON.stringify(Object.assign({}, window.__evo.info, {fps: window.__evo.fps(), q: window.__evo.qualityInfo()}))")
        # ---- 水母特写：桌面 = 冻结主循环 + 手动后处理渲染；手机 = 真实主循环（玩家移到水母位置并隐藏玩家鱼，orbit 相机以水母为中心）
        ji = await b.ev(JS_JELLY_FROZEN if device == "desktop" else JS_JELLY_LIVE.replace("__DIST__", "1.9"))
        await asyncio.sleep(0.5)
        pj = os.path.join(outdir, f"r2_jelly_{tag}.png" if device == "desktop" else f"r2_jelly_{tag}_mobile.png")
        await b.shot(pj)
        # 页面截图差分（有/无水母，同机位）→ 水母屏幕覆盖/像素均值（桌面/手机同口径）
        cov2 = None
        try:
            await b.ev("window.__r2HideJelly && window.__r2HideJelly()")
            await asyncio.sleep(0.16 if device == "mobile" else 0.40)
            pb = os.path.join(outdir, "_tmp_jelly_no.png")
            await b.shot(pb)
            await b.ev("window.__r2ShowJelly && window.__r2ShowJelly()")
            cov2 = cover_from_pair(pj, pb)
            os.remove(pb)
        except Exception as exc:
            cov2 = {"err": str(exc)}
        res["jelly"] = {"info": ji, "coverShot": cov2, "file": os.path.basename(pj)}
        print(f"[{tag}/{device}] jelly -> {os.path.basename(pj)} :: {str(ji)[:300]}", flush=True)
        res["info"] = await b.ev(JS_INFO)
        res["consoleErrors"] = list(b.console_errors)
        res["jsErrors"] = list(b.errs)
        pe = await b.ev("JSON.stringify(window.__errs || [])")
        res["pageErrors"] = pe if not isinstance(pe, str) else json.loads(pe)
        res["errors"] = res["consoleErrors"] + res["jsErrors"] + res["pageErrors"]
    finally:
        await b.close()
        srv.shutdown()
    with open(os.path.join(outdir, f"r2_{tag}_{device}.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    return res


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--root", default=os.path.dirname(HERE))
    ap.add_argument("--outdir", default=OUT_DIR)
    ap.add_argument("--only", default="")
    ap.add_argument("--fps-rounds", type=int, default=4)
    a = ap.parse_args()
    os.makedirs(a.outdir, exist_ok=True)
    root = os.path.abspath(a.root)
    for device, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        if a.only and a.only != device:
            continue
        r = await run_device(a.tag, device, w, h, q, root, a.outdir, a.fps_rounds)
        print(f"[{a.tag}/{device}] fps={r.get('fps')} median={r.get('fpsMedian')} errors={r['errors'] or 'none'}", flush=True)
        print(f"[{a.tag}/{device}] envGlb={json.dumps((r.get('info') or {}).get('envGlb'), ensure_ascii=False)}", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
