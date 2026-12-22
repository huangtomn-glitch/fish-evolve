#!/usr/bin/env python3
"""probes.py —— 统一测试集的浏览器探针（复用 tools/f1_regression.py 的 Browser / CDP 封装）。

五个探针：
  mobile_core   390×844 ?q=medium：HUD 防重叠 / 相机自适应取景 / 贴地保护 / 吃鱼镜头稳定 / 无图鉴·不剧透
  desktop_core  1280×800 ?q=high：帧率与 DrawCall / 同点 6 鱼分离 / 掠食者主动猎杀
  hud_matrix    390×844 / 844×390 / 1280×800：强制同时点亮 隐蔽条+锁区条+连击+警告条+4 位分数+锁定条 → 逐对 rect 重叠审计
  shaft_black   reef 机位数 1px 近黑像素：光柱斜束 pow(负 uv)=NaN 黑线回归（v5.3: 1186 → 修后 ~64）
  glb_ingame    tools/glb_ingame_check.html：glb 鱼游戏内朝向/比例页（等 13 种真的加载完再量）

只读游戏状态 + 调用已暴露的调试接口（__evo.*），不修改游戏代码。
由 tests/run_tests.py 以 `asyncio.run(probes.run(name, base_index, root_url))` 调用。
"""
import asyncio
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

from f1_regression import Browser  # noqa: E402


async def _wait_boot(b, lite=False, timeout_s=70.0):
    t = 0.0
    while t < timeout_s:
        ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 "
                        "&& window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
        if ok is True:
            return True
        await asyncio.sleep(0.25)
        t += 0.25
    return False


def _errs(b):
    errs = list(b.errs)
    for e in b.console_errors:
        if e not in errs:
            errs.append(e)
    return errs[:8]


# --------------------------------------------------------------------------- mobile core
HUD_FORCE = r"""
  const E = window.__evo, $ = (id) => document.getElementById(id), sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(650); }
  // 1) 真实内容：4 位分数 + 已吞 12 + 护盾/狂暴两枚徽章（把右上胶囊与状态卡撑到最宽）
  try { E.player.score = 5680; E.player.eaten = 12; } catch (e) {}
  $('eaten').textContent = '12'; $('score').textContent = '5,680';
  const bf = $('buffs'); if (bf) bf.innerHTML = '<span class="buff">🛡 6.0s</span><span class="buff">⚡ 6.0s</span>';
  await sleep(260);   // 让 updateHUD + ResizeObserver 把 --tl-b 写成撑高后的状态卡底边
  // 2) 同一帧里同时点亮：隐蔽条（长文案）/ 锁区条 / 连击标签 / 警告条（或提示条）/ 锁定目标条；随即量 rect
  const show = (el) => { if (el) { el.style.transition = 'none'; el.style.opacity = '1'; el.classList.add('show'); } };
  const ht = $('hidden-tag'); ht.textContent = '🫥 隐蔽中 · 体力 -10/s · 约 26s · 海藻 ×0.8 · 被察觉约 9.2m'; show(ht);
  const zl = $('zone-lock'); zl.textContent = '🔒 珊瑚花园 · 此海域需进化到第 7 形态解锁'; show(zl);
  const ct = $('combo-tag'); ct.innerHTML = '连吃 ×6<small>得分 ×1.75</small>'; show(ct);
  const t = $('toast'); t.textContent = '🫥 隐蔽：每秒 -10 体力 · 海藻/珊瑚礁更隐蔽 · 静止/低速最隐蔽，高速在开阔水域会暴露'; show(t);
  if (window.__auditHint) t.style.display = 'none';   // 真实游戏里 toast() 会收起 hint，二者不会同时显示
  const h = $('hint'); if (h) h.style.display = window.__auditHint ? '' : 'none';
  const li = $('lock-info'); li.textContent = '🎯 龙胆石斑鱼 · 12.4m · 危险'; li.style.transition = 'none'; li.style.opacity = '1'; li.classList.add('show');
  const ids = ['hud-tl', 'hud-tr', 'hidden-tag', 'zone-lock', 'combo-tag', 'toast', 'hint', 'lock-info',
               'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap'];
  const out = {};
  for (const id of ids) {
    const e = $(id); if (!e) continue;
    const cs = getComputedStyle(e), r = e.getBoundingClientRect(); const txt = (e.textContent || '').trim();
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05 || r.width < 2 || r.height < 2) continue;
    if (['toast', 'hidden-tag', 'zone-lock', 'lock-info'].includes(id) && !txt) continue;
    out[id] = { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), txt: txt.slice(0, 18) };
  }
  const keys = Object.keys(out), overlaps = [], outOfView = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = out[keys[i]], b = out[keys[j]], ea = $(keys[i]), eb = $(keys[j]);
    if (ea.contains(eb) || eb.contains(ea)) continue;
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 1 && oy > 1) overlaps.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1), Math.round(ox * oy),
      Math.round(ox * oy / Math.min(a.w * a.h, b.w * b.h) * 100)]);
  }
  const vw = innerWidth, vh = innerHeight;
  for (const k of keys) { const a = out[k]; if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > vw + 0.5 || a.y + a.h > vh + 0.5) outOfView.push(k); }
  return JSON.stringify({ vw, vh, tlB: getComputedStyle(document.documentElement).getPropertyValue('--tl-b'), out, overlaps, outOfView, scrollW: document.documentElement.scrollWidth });
"""

HUD_JS = r"""(async () => {""" + HUD_FORCE + r"""})()"""

HUD_JS_HINT = r"""(async () => { window.__auditHint = true; const r = await (""" + HUD_JS + r"""); window.__auditHint = false; return r; })()"""

CAM_JS = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(650);
  const rec = () => ({stage: P.stage, kind: P.f && P.f.kind, len: +P.len.toFixed(2),
    baseDist: +(E.cam.baseDist||0).toFixed(2), dist: +E.cam.dist.toFixed(2), foY: +E.cam.foY.toFixed(2)});
  const out = {s0: rec()};
  for (let i=0;i<8;i++){ E.evolve(); await sleep(90); }
  await sleep(750); out.s8 = rec();
  for (let i=0;i<6;i++){ E.evolve(); await sleep(90); }
  await sleep(750); out.s14 = rec();
  return JSON.stringify(out);
})()"""

FLOOR_JS = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(450);
  P.invuln = 1e9;
  const probe = async (holdMs) => {
    window.dispatchEvent(new KeyboardEvent('keydown', {key:'e', code:'KeyE'}));
    let minGap = 1e9, maxGap = -1e9, n = 0, last = null;
    const t0 = performance.now();
    while (performance.now() - t0 < holdMs) {
      await sleep(120);
      const gap = P.y - E.playerMinY();
      if (gap < minGap) minGap = gap; if (gap > maxGap) maxGap = gap;
      n++; last = gap;
    }
    window.dispatchEvent(new KeyboardEvent('keyup', {key:'e', code:'KeyE'}));
    await sleep(120);
    return {minGap:+minGap.toFixed(3), maxGap:+maxGap.toFixed(3), last:+last.toFixed(3), n,
            y:+P.y.toFixed(2), floor:+E.playerMinY().toFixed(2)};
  };
  const out = {stage0: await probe(3600), kind0: P.f && P.f.kind, floorFn0: typeof E.playerMinY};
  for (let i=0;i<14;i++){ E.evolve(); await sleep(80); }
  await sleep(350);
  out.stage14 = await probe(3600); out.kind14 = P.f && P.f.kind; out.len14 = +P.len.toFixed(2);
  return JSON.stringify(out);
})()"""

EAT_JS = r"""(async () => {
  const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(600);
  P.invuln = 1e9; P.x = 0; P.z = -5; P.y = E.env.seabedY(0,-5) + 2.6; P.vx=P.vy=P.vz=0;
  cam.mode = 'orbit'; cam.yaw = -1.5708; cam.pitch = 0.17; cam.userDist = 1.25; cam.lx=P.x; cam.ly=P.y; cam.lz=P.z;
  await sleep(1300);
  const sample = async (ms) => {
    const arr = []; let stop = false;
    const tick = () => { arr.push([E.camera.position.x, E.camera.position.y, E.camera.position.z]); if (!stop) requestAnimationFrame(tick); };
    requestAnimationFrame(tick); await sleep(ms); stop = true; return arr;
  };
  const step = (arr) => { let m = 0; for (let i=1;i<arr.length;i++){ const d = Math.hypot(arr[i][0]-arr[i-1][0], arr[i][1]-arr[i-1][1], arr[i][2]-arr[i-1][2]); if (d > m) m = d; } return m; };
  const base = await sample(450);
  // 清掉玩家 9m 内的野生鱼：否则采样窗口里「顺手吞了一条路过的鱼」会让 eaten +2（COMBAT-005 偶发 FAIL）
  for (const o of E.fishSys.list.slice()) { if (o !== P.f && Math.hypot(o.x - P.x, o.z - P.z) < 9) E.fishSys.remove(o); }
  const eaten0 = P.eaten;
  const f = E.spawnAt('sardine', 1.0, P.x + 0.8, P.y, -1, P.z);
  const before = E.camera.position.clone();
  E.eat(f);
  const eat = await sample(900);
  let disp = 0; for (const a of eat) { const d = Math.hypot(a[0]-before.x, a[1]-before.y, a[2]-before.z); if (d > disp) disp = d; }
  return JSON.stringify({nBase: base.length, nEat: eat.length, baseStep: +step(base).toFixed(4),
    eatStep: +step(eat).toFixed(4), eatDisp: +disp.toFixed(4), eaten: P.eaten - eaten0,
    uWobble: E.post.mat.uniforms.uWobble.value, chomp: P.chomp});
})()"""

CODEX_JS = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const startTxt = document.getElementById('start').innerText;
  await E.startGame(); await sleep(420);
  const dom = { btnCodex: !!document.getElementById('btn-codex'), panel: !!document.getElementById('codex'), chain: !!document.getElementById('chain'),
    startChain: !!document.getElementById('start-chain'), cxFish: document.querySelectorAll('.cx-fish').length,
    apis: ['openCodex','closeCodex','toggleCodex','isCodexOpen','renderCodex'].filter(k => typeof E[k] !== 'undefined'),
    startRoute: ['小丑鱼','鲸鲨','大白鲨','虎鲸','→'].filter(w => startTxt.indexOf(w) >= 0) };
  const hud = () => ({ xpNext: document.getElementById('xp-next').textContent, xpLabel: document.getElementById('xp-label').textContent,
    xpHint: document.getElementById('xp-hint').textContent, xpUnlock: document.getElementById('xp-unlock').textContent,
    noUnlock: document.getElementById('hud').innerText.indexOf('解锁能力') < 0,
    noNextName: document.getElementById('hud').innerText.indexOf(E.audit().ui.nextName) < 0 });
  const h0 = hud();
  E.evolve(); await sleep(140);
  const a1 = E.audit(); const toast = document.getElementById('toast').textContent; const evSub = document.getElementById('ev-sub').textContent;
  const h1 = { xpNext: document.getElementById('xp-next').textContent, toast, evSub,
    noNextInToast: toast.indexOf('下一形态') < 0 && toast.indexOf(a1.ui.nextName.slice(3)) < 0 && toast.indexOf('解锁能力') < 0,
    noUnlockInEv: evSub.indexOf('下一形态') < 0 && evSub.indexOf('解锁能力') < 0 };
  await sleep(200);
  const a = E.audit();
  return JSON.stringify({dom, h0, h1, audit: {allOk: a.allOk, uiNextHidden: a.ui.uiNextHidden, uiNoCodex: a.ui.uiNoCodex, uiNoUnlockSpoiler: a.ui.uiNoUnlockSpoiler},
    len8: +P.len.toFixed(2)});
})()"""


async def mobile_core(base_index, root_url):
    b = Browser(390, 844, "t2-mob-core")
    out = {"probe": "mobile_core", "view": [390, 844]}
    await b.start()
    try:
        await b.goto(base_index + "?q=medium")
        out["boot"] = await _wait_boot(b)
        await asyncio.sleep(0.4)
        # 1) HUD 不重叠（触发 toast + hidden-tag）
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(0.5)
        await b.ev("window.__evo.setStealth(true)")
        await asyncio.sleep(0.3)
        out["hud"] = await b.ev(HUD_JS)
        await b.ev("window.__evo.setStealth(false)")
        # 2) 相机自适应
        out["camera"] = await b.ev(CAM_JS)
        # 3) 贴地保护
        out["floor"] = await b.ev(FLOOR_JS)
        # 4) 吃鱼镜头稳定
        out["eat"] = await b.ev(EAT_JS)
        # 5) 无图鉴 / 不剧透（图鉴已移除）
        out["codex"] = await b.ev(CODEX_JS)
        out["errors"] = _errs(b)
    finally:
        await b.close()
    return out


# --------------------------------------------------------------------------- desktop core
PERF_JS = r"""(async () => {
  const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(1800);
  const fps1 = await E.measureFps(2200);
  const fps2 = await E.measureFps(2200);
  const q = E.qualityInfo(), info = E.countCalls();
  return JSON.stringify({fps: [fps1, fps2],
    q: {tier: q.tier, shafts: q.shafts, shaftsVisible: q.shaftsVisible, water: q.water && q.water.grid,
        uRays: q.uRays, uSat: q.uSat, uCaust: q.uCaust}, info});
})()"""

SEP_JS = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(500);
  P.invuln = 1e9; P.x = 40; P.z = -30; P.y = E.env.seabedY(40,-30) + 4; P.vx=P.vy=P.vz=0;
  const fs = [];
  for (let i=0;i<6;i++) { const f = E.spawnAt('clown', 1.0, 40, P.y, 1, -30); if (f) fs.push(f); }
  const snap = () => { let mn = 1e9; for (let i=0;i<fs.length;i++) for (let j=i+1;j<fs.length;j++) {
    const d = Math.hypot(fs[i].x-fs[j].x, fs[i].y-fs[j].y, fs[i].z-fs[j].z); if (d < mn) mn = d; } return mn; };
  const d0 = snap();
  await sleep(3000);
  const d1 = snap();
  const avgLen = fs.reduce((s,f)=>s+f.len*f.scale,0)/Math.max(1,fs.length);
  return JSON.stringify({n: fs.length, len: +avgLen.toFixed(2), d0: +d0.toFixed(2), d1: +d1.toFixed(2),
    ratio: +(d1/avgLen).toFixed(2), alive: fs.filter(f => f.root && f.root.parent).length});
})()"""

PRED_JS = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(500);
  P.invuln = 0; P.hp = P.maxHp;
  E.game.safeT = 0;
  P.x = 40; P.z = -30; P.y = E.env.seabedY(40, -30) + 3.0; P.vx=P.vy=P.vz=0;
  const sc = P.len * 1.35 / 2.4;
  const f = E.spawnAt('lionfish', sc, P.x + 6, P.y, -1, P.z);
  const fl = f.len * f.scale;
  const biteR = 0.32 * fl + 0.28 * P.len + 0.3;
  const hp0 = P.hp, out = {hp0, fl: +fl.toFixed(2), biteR: +biteR.toFixed(2), states: [], bites: 0, minD: 99, maxRest: 0};
  let lastHp = hp0;
  for (let i=0;i<40;i++) {
    await sleep(500);
    const d = Math.hypot(f.x - P.x, f.z - P.z);
    if (d < out.minD) out.minD = d;
    if (P.hp < lastHp) { out.bites++; lastHp = P.hp; }
    const pi = E.predInfo(f);
    if (pi) { out.states.push(pi.ai); if (pi.restT > out.maxRest) out.maxRest = pi.restT; }
    if (P.hp <= 0) break;
  }
  out.hp = P.hp; out.alive = P.alive;
  out.uniqueStates = Array.from(new Set(out.states));
  out.minD = +out.minD.toFixed(2);
  out.maxRest = +out.maxRest.toFixed(2);
  out.sense = E.predSenseRange();
  out.finalInfo = E.predInfo(f);
  return JSON.stringify(out);
})()"""


async def desktop_core(base_index, root_url):
    b = Browser(1280, 800, "t2-desk-core")
    out = {"probe": "desktop_core", "view": [1280, 800]}
    await b.start()
    try:
        await b.goto(base_index + "?q=high")
        out["boot"] = await _wait_boot(b)
        await asyncio.sleep(0.4)
        out["perf"] = await b.ev(PERF_JS)
        out["separation"] = await b.ev(SEP_JS)
        out["predator"] = await b.ev(PRED_JS)
        out["errors"] = _errs(b)
    finally:
        await b.close()
    return out


# --------------------------------------------------------------------------- light-shaft NaN black-line regression
SHAFT_VIEW_JS = r"""(async () => {
  const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp || P.hp;
  P.x = 0; P.z = -5; P.y = E.env.seabedY(P.x, P.z) + 2.6; P.vx = P.vy = P.vz = 0;
  cam.mode = 'orbit'; cam.yaw = -1.5708; cam.pitch = 0.17; cam.userDist = 1.25; cam.lx = P.x; cam.ly = P.y; cam.lz = P.z;
  await sleep(2600);   // 等相机 lerp 到位（与 tools/w5_shots.py 的 reef 机位同口径）
  return JSON.stringify({cam: E.camera.position.toArray().map(v => +v.toFixed(2)), d: +cam.dist.toFixed(2), q: E.qualityInfo().tier});
})()"""


async def shaft_black(base_index, root_url):
    """v5.3 光柱黑线回归：reef 机位（w5 实拍同机位）数画面左下 1px 近黑像素（L<20）。
    根因：斜束面片近端 uv 插值越界（vUv.y<0）→ pow(负数,0.62)=NaN → 加色写入 HDR 目标 → 后处理 NaN → 成片 1px 黑色斜线。
    v5.3 实测 1186 个；修好（fragment 入口 clamp uv）后只剩 HUD 文字 ~64 个。"""
    b = Browser(1280, 800, "t2-shaftblack")
    out = {"probe": "shaft_black"}
    await b.start()
    try:
        await b.goto(base_index + "?q=high")
        out["boot"] = await _wait_boot(b)
        await asyncio.sleep(0.4)
        out["view"] = await b.ev(SHAFT_VIEW_JS)
        await asyncio.sleep(0.5)
        png = os.path.join(os.environ.get("TMPDIR", "/tmp"), "shaft_black_probe.png")
        await b.shot(png)
        from PIL import Image
        im = Image.open(png).convert("RGB")
        W, H = im.size
        px = im.load()
        n = tot = 0
        for y in range(300, min(780, H)):
            for x in range(150, min(700, W)):
                r, g, bl = px[x, y]
                tot += 1
                if 0.2126 * r + 0.7152 * g + 0.0722 * bl < 20:
                    n += 1
        out["black"] = n
        out["blackPct"] = round(n / max(1, tot) * 100, 2)
        out["errors"] = _errs(b)
    finally:
        await b.close()
    return out


# --------------------------------------------------------------------------- HUD overlap matrix (portrait / landscape / desktop)
HUD_VIEWS = [(390, 844), (360, 640), (844, 390), (1280, 800)]


async def hud_matrix(base_index, root_url):
    out = {"probe": "hud_matrix", "views": [], "errors": []}
    for (w, h) in HUD_VIEWS:
        b = Browser(w, h, f"t2-hudmat-{w}x{h}")
        await b.start()
        try:
            await b.goto(base_index + "?q=high")
            ok = await _wait_boot(b)
            await asyncio.sleep(0.4)
            v = {"view": [w, h], "boot": ok}
            v["toast"] = await b.ev(HUD_JS)
            v["hint"] = await b.ev(HUD_JS_HINT)
            v["errors"] = _errs(b)
            for e in v["errors"]:
                out["errors"].append(f"{w}x{h}: {e}")
            out["views"].append(v)
        finally:
            await b.close()
    return out


# --------------------------------------------------------------------------- glb in-game page (legacy)
async def glb_ingame(base_index, root_url):
    b = Browser(1440, 900, "t2-glbpage")
    out = {"probe": "glb_ingame"}
    await b.start()
    try:
        await b.goto(root_url + "/tools/glb_ingame_check.html#t=0.5")
        for _ in range(200):
            if await b.ev("!!(window.__check && window.__check.ready)") is True:
                break
            await asyncio.sleep(0.25)
        out["check"] = await b.ev("JSON.stringify(window.__check)")
        out["atReady"] = await b.ev("JSON.stringify({ready: window.__glbReady, failed: window.__glbFailed, states: window.__glbState || {}})")
        for _ in range(200):
            if await b.ev("(window.__glbReady + window.__glbFailed) >= 34") is True:
                break
            await asyncio.sleep(0.25)
        out["atFull"] = await b.ev("JSON.stringify({ready: window.__glbReady, failed: window.__glbFailed, states: window.__glbState || {}})")
        out["errors"] = _errs(b)
    finally:
        await b.close()
    return out


# --------------------------------------------------------------------------- r3 live-rock collision regression
# 活石碰撞不穿模（r3 回归）：真实 index.html ?q=high。采集 InstancedMesh 活石实例（reef_rock_a..g）的视觉轮廓
# （网格顶点逐高度带最大水平半径 = 视觉 bbox/profile），把玩家鱼体按「半径 len×0.46、半高 parts.H×scale/2」的包围球
# 从多方向直线游向各区活石 1.5~1.8s，采样穿透深度；并验证俯冲落顶、掠食者追猎、glb 珊瑚礁石（rock_a/rock_b）碰撞、
# 手机 390×844 两块活石。全部穿透深度须为 0（<=0.01m 容差）。
ROCK_INIT_JS = r"""(async () => {
  const E = window.__evo, P = E.player, Z = window.__zones, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp;
  // ---------- 1) 采集活石实例 + 每块视觉剖面（顶点逐高度带最大水平半径，24 细带） ----------
  const T = THREE, kindData = {}, insts = [];
  E.scene.traverse(o => {
    if (!(o.isInstancedMesh && o.userData && typeof o.userData.envGlb === 'string' && o.userData.envGlb.indexOf('reef_rock_') === 0)) return;
    const kind = o.userData.envGlb, geo = o.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    if (!kindData[kind]) {
      const pa = geo.attributes.position, NB = 24, span = Math.max(1e-6, bb.max.y - bb.min.y);
      const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, bands = new Array(NB).fill(0);
      for (let i = 0; i < pa.count; i++) {
        let bi = Math.floor((pa.getY(i) - bb.min.y) / span * NB); bi = bi < 0 ? 0 : bi >= NB ? NB - 1 : bi;
        const r = Math.hypot(pa.getX(i) - cx, pa.getZ(i) - cz); if (r > bands[bi]) bands[bi] = r;
      }
      for (let b = 0; b < NB; b++) if (!bands[b]) bands[b] = Math.max(b ? bands[b - 1] : 0, b + 1 < NB ? bands[b + 1] : 0);
      kindData[kind] = { bb: { min: bb.min.clone(), max: bb.max.clone() }, cx, cz, bands, nb: NB, span };
    }
    const kd = kindData[kind], m = new T.Matrix4(), pos = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m); m.decompose(pos, q, sc);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = 0; k < 8; k++) {
        const v = new T.Vector3(k & 1 ? kd.bb.max.x : kd.bb.min.x, k & 2 ? kd.bb.max.y : kd.bb.min.y, k & 4 ? kd.bb.max.z : kd.bb.min.z).applyMatrix4(m);
        if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y; if (v.z < z0) z0 = v.z; if (v.z > z1) z1 = v.z;
      }
      const c0 = new T.Vector3(kd.cx, 0, kd.cz).applyMatrix4(m), slices = [];
      for (let bi = 0; bi < kd.nb; bi++) {
        if (kd.bands[bi] <= 0) continue;
        const la = kd.bb.min.y + kd.span * bi / kd.nb, lb = kd.bb.min.y + kd.span * (bi + 1) / kd.nb;
        const pa2 = new T.Vector3(kd.cx, la, kd.cz).applyMatrix4(m), pb2 = new T.Vector3(kd.cx, lb, kd.cz).applyMatrix4(m);
        slices.push({ y0: Math.min(pa2.y, pb2.y), y1: Math.max(pa2.y, pb2.y), r: kd.bands[bi] * sc.x });
      }
      let maxR = 0; for (const s of slices) if (s.r > maxR) maxR = s.r;
      insts.push({ kind, zone: o.userData.zone, cx: c0.x, cz: c0.z, x0, x1, y0, y1, z0, z1, maxR, slices, x: pos.x, z: pos.z });
    }
  });
  const rocks = [];
  for (const pl of Z.rockPlan) {
    let best = null, bd = 1e9;
    for (const r of insts) { if (r.kind !== pl.kind) continue; const d = Math.hypot(r.x - pl.x, r.z - pl.z); if (d < bd) { bd = d; best = r; } }
    if (!best || bd > 0.2) continue;
    // solid（多层圆柱）对应条目
    let solid = null;
    for (const s of E.solids) if (Math.abs(s.x - best.x) < 0.4 && Math.abs(s.z - best.z) < 0.4) { solid = s; break; }
    rocks.push({ grp: pl.grp, kind: pl.kind, zone: pl.zone, sc: pl.sc, cx: best.cx, cz: best.cz, y0: best.y0, y1: best.y1,
      x0: best.x0, x1: best.x1, z0: best.z0, z1: best.z1, maxR: best.maxR, slices: best.slices, solid });
  }
  const body = () => {
    const f = P.f, H = (f && f.parts && f.parts.H) ? f.parts.H * (f.scale || 1) : P.len * 0.4;
    return { rb: P.len * 0.46, hh: H * 0.5 };
  };
  const measure = (rk, x, y, z, rb, hh) => {
    let pen = 0, aabbPen = 0, dmin = 1e9;
    const yOv = Math.min(y + hh, rk.y1) - Math.max(y - hh, rk.y0);
    for (const s of rk.slices) {
      if (y - hh >= s.y1 || y + hh <= s.y0) continue;
      const d = Math.hypot(x - rk.cx, z - rk.cz);
      const p = s.r + rb - d; if (p > pen) pen = p;
      if (d - s.r < dmin) dmin = d - s.r;
    }
    if (yOv > 0) {   // 鱼体包围球（半径 rb）× 石头世界 bbox：点-AABB 距离 < rb 记穿透深度
      const qx = Math.max(rk.x0 - x, 0, x - rk.x1), qz = Math.max(rk.z0 - z, 0, z - rk.z1);
      const dbox = Math.hypot(qx, qz);
      if (dbox < rb) aabbPen = Math.min(rb - dbox, yOv);
    }
    return { pen, aabbPen, dmin };
  };
  const body2 = () => body();
  async function swim(rk, ang, holdMs) {
    const b = body();
    P.xp = 0;   // 防止撞石途中误食路过鱼触发进化（改变体型使方向/阶段对比失效）
    const startD = rk.maxR + b.rb + 1.2;
    const sx = rk.cx + Math.cos(ang) * startD, sz = rk.cz + Math.sin(ang) * startD;
    P.x = sx; P.z = sz; P.y = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.45, E.playerMinY(sx, sz) + 0.05);
    P.vx = P.vy = P.vz = 0;
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    await sleep(100);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW' }));
    const t0 = performance.now();
    let maxPen = 0, maxAabb = 0, minGap = 1e9, n = 0;
    while (performance.now() - t0 < holdMs) {
      P.yaw = Math.atan2(-(rk.cz - P.z), rk.cx - P.x); P.vy = 0;
      await sleep(60);
      const m = measure(rk, P.x, P.y, P.z, b.rb, b.hh);
      if (m.pen > maxPen) maxPen = m.pen;
      if (m.aabbPen > maxAabb) maxAabb = m.aabbPen;
      if (m.dmin < minGap) minGap = m.dmin;
      n++;
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    const endD = Math.hypot(P.x - rk.cx, P.z - rk.cz);
    return { maxPen: +maxPen.toFixed(2), aabb: +maxAabb.toFixed(2), minGap: +minGap.toFixed(2), endD: +endD.toFixed(2), n };
  }
  function pick(grp, n) {
    const rows = rocks.map((r, i) => ({ i, r })).filter(o => o.r.grp === grp).sort((a, b) => b.r.sc - a.r.sc);
    const out = [], kinds = new Set();
    for (const o of rows) { if (out.length >= n) break; if (kinds.has(o.r.kind)) continue; out.push(o.i); kinds.add(o.r.kind); }
    for (const o of rows) { if (out.length >= n) break; if (out.indexOf(o.i) < 0) out.push(o.i); }
    return out;
  }
  window.__rcp = { rocks, body, measure, swim, pick, E, P };
  return JSON.stringify({ rocks: rocks.length, kinds: Array.from(new Set(rocks.map(r => r.kind))).length,
    withLayers: rocks.filter(r => r.solid && r.solid.layers && r.solid.layers.length).length,
    groups: rocks.reduce((m, r) => { m[r.grp] = (m[r.grp] || 0) + 1; return m; }, {}) });
})()"""

ROCK_DESKTOP_JS = r"""(async () => {
  const R = window.__rcp, rocks = R.rocks, body = R.body, measure = R.measure, swim = R.swim, pick = R.pick, E = R.E, P = R.P;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { rocks: rocks.length, ms: {}, groups: {}, stageRuns: {}, pred: null, glbRocks: {}, errors: [] };
  // ---------- 2) 各形态玩家直线撞石 ----------
  const plan0 = [...pick('core', 3), ...pick('wreck', 3), ...pick('open', 2)];
  const plan14 = [...pick('core', 3), ...pick('garden', 3), ...pick('wreck', 2), ...pick('open', 2), ...pick('canyon', 2)];
  const runStage = async (idx, dirs, hold, key) => {
    P.invuln = 1e9; P.vx = P.vy = P.vz = 0;
    const b = body(), runs = [];
    for (const i of idx) for (const a of dirs) {
      const r = await swim(rocks[i], a, hold);
      runs.push({ i, grp: rocks[i].grp, kind: rocks[i].kind, sc: rocks[i].sc, dir: +a.toFixed(2), ...r });
    }
    out.stageRuns[key] = { stage: P.stage, len: +P.len.toFixed(2), rb: +b.rb.toFixed(2), hh: +b.hh.toFixed(2), rocks: idx, runs };
  };
  E.startGame(); await sleep(350); P.invuln = 1e9; P.xp = 0;
  await runStage(plan0, [0, 2.0944, 4.1888], 1500, 's0');
  // ---------- 2b) 掠食者追猎穿石（stage0 小个体，玩家在石后 +x，掠食者在 -x） ----------
  {
    E.startGame(); await sleep(350); P.invuln = 1e9; P.xp = 0;
    const b = body();
    const cand = rocks.map((r, i) => ({ i, r })).filter(o => (o.r.grp === 'core' || o.r.grp === 'wreck') && o.r.maxR < 3.6);
    if (cand.length) {
      const chosen = cand[0], rk = chosen.r;
      const px = rk.cx + rk.maxR + b.rb + 0.8, pz = rk.cz, py = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.45, E.playerMinY(px, pz) + 0.05);
      P.x = px; P.z = pz; P.y = py; P.vx = P.vy = P.vz = 0;
      const flTarget = P.len * 1.35, sp = E.fishSys.SPECIES.lionfish, sc = flTarget / sp.len;
      const fx = rk.cx - rk.maxR - b.rb - 0.8 - flTarget * 0.46;
      for (const o of E.fishSys.list.slice()) if (o !== P.f && Math.hypot(o.x - P.x, o.z - P.z) < 40) E.fishSys.remove(o);
      const f = E.spawnAt('lionfish', sc, fx, py, 1, pz);
      E.game.safeT = 0; E.game.predT = 999;
      const fr = flTarget * 0.46, fhh = ((f.parts && f.parts.H) || flTarget * 0.4) * 0.5 * sc;
      const t0 = performance.now(), f0 = { x: f.x, z: f.z };
      let seen = {}, minD = 1e9, moved = 0, maxPen = 0, n = 0, diag = [];
      const startD = Math.hypot(f.x - P.x, f.z - P.z);
      while (performance.now() - t0 < 6000) {
        await sleep(80);
        const pi = E.predInfo(f); if (pi) seen[pi.ai] = 1;
        const dnow = Math.hypot(f.x - P.x, f.y - P.y, f.z - P.z);
        minD = Math.min(minD, Math.hypot(f.x - P.x, f.z - P.z));
        moved = Math.max(moved, Math.hypot(f.x - f0.x, f.z - f0.z));
        const m = measure(rk, f.x, f.y, f.z, fr, fhh);
        if (m.pen > maxPen) maxPen = m.pen;
        if (n % 10 === 0 || n === 1) diag.push([pi && pi.ai, +dnow.toFixed(2), P.hidden ? 1 : 0, +E.game.safeT.toFixed(2), +(f._restT || 0).toFixed(2), f._hunt ? 1 : 0, +(P.len).toFixed(2), f.state, f.ai, +f.x.toFixed(1), +f.y.toFixed(1), +f.z.toFixed(1), f.dir]);
        n++;
      }
      E.fishSys.remove(f);
      out.pred = { rock: chosen.i, grp: rk.grp, kind: rk.kind, maxR: +rk.maxR.toFixed(2), fl: +flTarget.toFixed(2), rb: +fr.toFixed(2), hh: +fhh.toFixed(2),
        maxPen: +maxPen.toFixed(2), states: Object.keys(seen), minD: +minD.toFixed(2), startD: +startD.toFixed(2), moved: +moved.toFixed(2), n, diag };
    }
  }
  E.startGame(); await sleep(350); P.invuln = 1e9; P.xp = 0;
  while (P.stage < 14) { E.evolve(); await sleep(60); }
  await runStage(plan14, [0, 3.1416], 1800, 's14');
  // ---------- 3) 俯冲落顶（stage14 高柱/平顶各 1 块）＋ 侧面不可穿 ----------
  {
    const cand = rocks.map((r, i) => ({ i, r })).filter(o => o.r.grp === 'canyon' && o.r.kind === 'reef_rock_g');
    if (cand.length) {
      const rk = cand[0].r, b = body();
      P.x = rk.cx; P.z = rk.cz; P.y = rk.y1 + b.hh + 1.2; P.vx = P.vy = P.vz = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE' }));
      const t0 = performance.now(); let maxPen = 0, minAbove = 1e9;
      while (performance.now() - t0 < 1400) {
        await sleep(60);
        const m = measure(rk, P.x, P.y, P.z, b.rb, b.hh);
        maxPen = Math.max(maxPen, m.pen);
        minAbove = Math.min(minAbove, (P.y - b.hh) - rk.y1);
      }
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'e', code: 'KeyE' }));
      out.dive = { rock: cand[0].i, maxPen: +maxPen.toFixed(2), minAbove: +minAbove.toFixed(2), y: +P.y.toFixed(2), top: +rk.y1.toFixed(2), hh: +b.hh.toFixed(2) };
    }
  }
  // ---------- 4) glb 珊瑚礁石（rock_a/rock_b）碰撞存在性 ----------
  {
    let n = 0, ok = 0;
    E.scene.traverse(o => {
      if (o.userData && (o.userData.envGlb === 'rock_a' || o.userData.envGlb === 'rock_b')) {
        n++;
        const p = o.position;
        for (const s of E.solids) if (Math.abs(s.x - p.x) < 0.6 && Math.abs(s.z - p.z) < 0.6 && s.layers && s.layers.length) { ok++; break; }
      }
    });
    out.glbRocks = { n, withLayers: ok };
  }
  out.fps = await E.measureFps(1400);
  out.errors = (window.__errs || []).slice(0, 4);
  return JSON.stringify(out);

})()"""

ROCK_MOBILE_JS = r"""(async () => {
  const R = window.__rcp, rocks = R.rocks, body = R.body, measure = R.measure, swim = R.swim, pick = R.pick, E = R.E, P = R.P;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { stageRuns: {}, glbRocks: {} };
  const runStage = async (idx, dirs, hold, key) => {
    P.invuln = 1e9; P.vx = P.vy = P.vz = 0;
    const b = body(), runs = [];
    for (const i of idx) for (const a of dirs) {
      const r = await swim(rocks[i], a, hold);
      runs.push({ i, grp: rocks[i].grp, kind: rocks[i].kind, sc: rocks[i].sc, dir: +a.toFixed(2), ...r });
    }
    out.stageRuns[key] = { stage: P.stage, len: +P.len.toFixed(2), rb: +b.rb.toFixed(2), hh: +b.hh.toFixed(2), rocks: idx, runs };
  };
  await runStage([...pick('core', 1), ...pick('wreck', 1)], [0, 2.0944], 1400, 's0');
  P.xp = 0;
  while (P.stage < 14) { E.evolve(); await sleep(60); }
  await runStage([...pick('core', 1), ...pick('garden', 1)], [0], 1600, 's14');
  {
    let n = 0, ok = 0;
    E.scene.traverse(o => {
      if (o.userData && (o.userData.envGlb === 'rock_a' || o.userData.envGlb === 'rock_b')) {
        n++;
        const p = o.position;
        for (const s of E.solids) if (Math.abs(s.x - p.x) < 0.6 && Math.abs(s.z - p.z) < 0.6 && s.layers && s.layers.length) { ok++; break; }
      }
    });
    out.glbRocks = { n, withLayers: ok };
  }
  out.fps = await E.measureFps(1200);
  out.errors = (window.__errs || []).slice(0, 4);
  return JSON.stringify(out);
})()"""


async def rock_collision(base_index, root_url):
    out = {"probe": "rock_collision", "errors": []}
    b = Browser(1280, 800, "t2-rockcol")
    await b.start()
    try:
        await b.goto(base_index + "?q=high")
        out["boot"] = await _wait_boot(b)
        await asyncio.sleep(0.5)
        init = await b.ev(ROCK_INIT_JS)
        out["init"] = init if isinstance(init, dict) else {"err": str(init)[:300]}
        if isinstance(init, dict) and init.get("rocks", 0) > 0:
            d = await b.ev(ROCK_DESKTOP_JS)
            out["desktop"] = d if isinstance(d, dict) else {"err": str(d)[:400]}
        out["errors"] += _errs(b)
    finally:
        await b.close()
    b2 = Browser(390, 844, "t2-rockcol-m")
    await b2.start()
    try:
        await b2.goto(base_index + "?q=medium")
        out["m_boot"] = await _wait_boot(b2)
        await asyncio.sleep(0.5)
        init2 = await b2.ev(ROCK_INIT_JS)
        out["m_init"] = init2 if isinstance(init2, dict) else {"err": str(init2)[:300]}
        if isinstance(init2, dict) and init2.get("rocks", 0) > 0:
            m = await b2.ev(ROCK_MOBILE_JS)
            out["mobile"] = m if isinstance(m, dict) else {"err": str(m)[:400]}
        out["errors"] += ["[mobile] " + e for e in _errs(b2)]
    finally:
        await b2.close()
    return out


PROBES = {"mobile_core": mobile_core, "rock_collision": rock_collision, "desktop_core": desktop_core, "hud_matrix": hud_matrix, "shaft_black": shaft_black, "glb_ingame": glb_ingame}


async def _run(name, base_index, root_url):
    return await PROBES[name](base_index, root_url)


def run(name, base_index, root_url):
    return asyncio.run(_run(name, base_index, root_url))


if __name__ == "__main__":
    # 自测：python3 tests/probes.py <base_index> [mobile_core|desktop_core|glb_ingame]
    idx = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8790/index.html"
    nm = sys.argv[2] if len(sys.argv) > 2 else "mobile_core"
    root = idx.rsplit("/index.html", 1)[0]
    print(json.dumps(run(nm, idx, root), ensure_ascii=False, indent=1)[:4000])
