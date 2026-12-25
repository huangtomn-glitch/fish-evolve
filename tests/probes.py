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

try:
    C4_TOOL_JS = open(os.path.join(ROOT, "tools", "c4_fuzz_js.js"), encoding="utf-8").read()
except Exception:
    C4_TOOL_JS = None
try:
    C5_ROCK_JS = open(os.path.join(ROOT, "tools", "c5_every_rock_js.js"), encoding="utf-8").read()
except Exception:
    C5_ROCK_JS = None
try:
    C6_MESH_JS = open(os.path.join(ROOT, "tools", "c6_mesh_js.js"), encoding="utf-8").read()
except Exception:
    C6_MESH_JS = None
try:
    GROUND_JS = open(os.path.join(ROOT, "tools", "ground_audit_js.js"), encoding="utf-8").read()
except Exception:
    GROUND_JS = None
try:
    CAM2_JS = open(os.path.join(ROOT, "tools", "cam2_probe_js.js"), encoding="utf-8").read()
except Exception:
    CAM2_JS = None
try:
    SURFACE_JS = open(os.path.join(ROOT, "tools", "surface_audit_js.js"), encoding="utf-8").read()
except Exception:
    SURFACE_JS = None
try:
    STK1_JS = open(os.path.join(ROOT, "tools", "stk1_gap_js.js"), encoding="utf-8").read()
except Exception:
    STK1_JS = None


async def _wait_boot(b, lite=False, timeout_s=70.0):
    t = 0.0
    while t < timeout_s:
        ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= (window.__glbTotal || 38) "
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
  // 2) 同一帧里同时点亮：隐蔽条（长文案）/ 连击标签 / 警告条（或提示条）/ 锁定目标条；随即量 rect（rls1：无锁区条/无 #btn-lb）
  const show = (el) => { if (el) { el.style.transition = 'none'; el.style.opacity = '1'; el.classList.add('show'); } };
  const ht = $('hidden-tag'); ht.textContent = '🫥 隐蔽中 · 体力 -10/s · 约 26s · 海藻 ×0.8 · 被察觉约 9.2m'; show(ht);
  const ct = $('combo-tag'); ct.innerHTML = '连吃 ×6<small>得分 ×1.75</small>'; show(ct);
  const t = $('toast'); t.textContent = '🫥 隐蔽：每秒 -10 体力 · 海藻/珊瑚礁更隐蔽 · 静止/低速最隐蔽，高速在开阔水域会暴露'; show(t);
  if (window.__auditHint) t.style.display = 'none';   // 真实游戏里 toast() 会收起 hint，二者不会同时显示
  const h = $('hint'); if (h) h.style.display = window.__auditHint ? '' : 'none';
  { const hm = $('hud-me'); if (hm) { hm.classList.add('show'); $('hud-nick').textContent = '深海旅人#1234'; $('hud-rank').textContent = '#12'; } }
  const li = $('lock-info'); li.textContent = '🎯 龙胆石斑鱼 · 12.4m · 危险'; li.style.transition = 'none'; li.style.opacity = '1'; li.classList.add('show');
  const ids = ['hud-tl', 'hud-tr', 'hud-me', 'hidden-tag', 'combo-tag', 'toast', 'hint', 'lock-info',
               'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap'];
  const out = {};
  for (const id of ids) {
    const e = $(id); if (!e) continue;
    const cs = getComputedStyle(e), r = e.getBoundingClientRect(); const txt = (e.textContent || '').trim();
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05 || r.width < 2 || r.height < 2) continue;
    if (['toast', 'hidden-tag', 'lock-info'].includes(id) && !txt) continue;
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
            if await b.ev("(window.__glbReady + window.__glbFailed) >= (window.__glbTotal || 38)") is True:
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
    return { rb: P.len * 0.30, hh: H * 0.5 };   // stk1：鱼体横向半径 0.30L（椭球/胶囊近似；鼻尾端点 0.12L）
  };
  // fixqa B-03：层支撑凸多边形（16 边 hs）有符号间隙（<0=穿透）；无 hs 回退圆（与 main.js shapeGap 同口径）
  const _HG = (() => { const C = [], S = []; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; C.push(Math.cos(a)); S.push(Math.sin(a)); } return { C: C, S: S }; })();
  const lGap = (L, px, pz, rad) => {
    const dx = px - L.x, dz = pz - L.z;
    if (L.hs) {
      const rr = L.r + rad, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) return Math.sqrt(d2) - rr;   // 包络圆外快速排除（多数调用）
      let b = -1e9; for (let k = 0; k < 16; k++) { const d = dx * _HG.C[k] + dz * _HG.S[k] - L.hs[k]; if (d > b) b = d; }
      return b - rad;
    }
    return Math.sqrt(dx * dx + dz * dz) - L.r - rad;
  };
  const measure = (rk, x, y, z, rb, hh) => {
    let pen = 0, aabbPen = 0, dmin = 1e9;
    const yOv = Math.min(y + hh, rk.y1) - Math.max(y - hh, rk.y0);
    // stk1：碰撞已改为「按真实轮廓分层圆柱（3~6 层）」→ 度量用该块实体自身 layers（存在时），否则退回 16 带视觉剖面 slices
    const src = (rk.solid && rk.solid.layers && rk.solid.layers.length) ? rk.solid.layers : rk.slices;
    for (const s of src) {
      if (y - hh >= s.y1 || y + hh <= s.y0) continue;
      const sx = s.x !== undefined ? s.x : rk.cx, sz = s.z !== undefined ? s.z : rk.cz;
      const g = lGap({ x: sx, z: sz, r: s.r, hs: s.hs }, x, z, rb);
      if (-g > pen) pen = -g;
      if (g < dmin) dmin = g;
    }
    if (yOv > 0) {   // 鱼体包围球（半径 rb）× 石头世界 bbox：点-AABB 距离 < rb 记穿透深度
      const qx = Math.max(rk.x0 - x, 0, x - rk.x1), qz = Math.max(rk.z0 - z, 0, z - rk.z1);
      const dbox = Math.hypot(qx, qz);
      if (dbox < rb) aabbPen = Math.min(rb - dbox, yOv);
    }
    return { pen, aabbPen, dmin };
  };
  const body2 = () => body();
  // v6.4 鼻/尾端点：改为读真实渲染 root 的 ±0.5L 端点（含俯仰 tilt 与摆头；端点球半径 0.04L），
  //   与解析器的端点口径一致。旧版按 P.yaw 全长 + 身体半高竖直范围判定，俯仰/摆头时会量到与画面不符的假穿透。
  const _tv = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
  const tipPen = (yaw, hh) => {
    const f = P.f; if (!f || !f.root || !_tv) return 0;
    const tr = Math.max(0.05, P.len * 0.12);
    const Ll = (f.parts && f.parts.len) || (P.len / (f.scale || 1));
    f.root.updateMatrixWorld(true);
    let mp = 0, mw = null, mg = 1e9;
    for (let sg = -1; sg <= 1; sg += 2) {
      _tv.set(sg * 0.5 * Ll, 0, 0); f.root.localToWorld(_tv);
      const tx = _tv.x, ty = _tv.y, tz = _tv.z;
      for (let si = 0; si < E.solids.length; si++) {
        const s = E.solids[si];
        const Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
        for (let k = 0; k < Ls.length; k++) {
          const q = Ls[k];
          if (ty - tr >= q.y1 || ty + tr <= q.y0) continue;
          const g = lGap(q, tx, tz, tr); if (g < mg) mg = g;
          const p = -g;
          if (p > mp) { mp = p; if (p > 0.01) mw = { sg: sg, si: si, li: k, nL: Ls.length, kind: (s.hardCoral || s.hardFlora || s.live || s.c6 || (s.layers ? 'layers' : 'cyl')), cx: +q.x.toFixed(1), cz: +q.z.toFixed(1), r: +q.r.toFixed(2), ly0: +q.y0.toFixed(1), ly1: +q.y1.toFixed(1), tip: [+tx.toFixed(1), +ty.toFixed(1), +tz.toFixed(1)], d: +Math.hypot(tx - q.x, tz - q.z).toFixed(2), tr: +tr.toFixed(2), px: +P.x.toFixed(1), py: +P.y.toFixed(1), pz: +P.z.toFixed(1), yaw: +(P.yaw || 0).toFixed(2), tilt: +((P.tilt || 0)).toFixed(2) }; }
        }
      }
    }
    if (mw) window.__tipW = mw;
    window.__tipGap = mg;
    return mp;
  };
  async function swim(rk, ang, holdMs, startDist) {
    const b = body();
    P.xp = 0;   // 防止撞石途中误食路过鱼触发进化（改变体型使方向/阶段对比失效）
    const startD = startDist || (rk.maxR + b.rb + 1.2);
    const sx = rk.cx + Math.cos(ang) * startD, sz = rk.cz + Math.sin(ang) * startD;
    P.x = sx; P.z = sz; P.y = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.45, E.playerMinY(sx, sz) + 0.05);
    P.vx = P.vy = P.vz = 0;
    for (const o of E.fishSys.list.slice()) if (o !== P.f && Math.hypot(o.x - P.x, o.z - P.z) < 35) E.fishSys.remove(o);   // c5：探针期间清掉近处鱼，避免误食触发 chomp 拉伸改变鼻/尾端点
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    await sleep(320);   // stk1：>0.22s 让上一段可能吃鱼留下的 player.chomp（root x 最多 +16%）衰减干净再量
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW' }));
    const t0 = performance.now();
    let maxPen = 0, maxAabb = 0, minGap = 1e9, maxTip = 0, minTipGap = 1e9, n = 0;
    window.__tipW = null;
    while (performance.now() - t0 < holdMs) {
      // stk1：每帧清掉近处鱼 —— 撞石途中吃到小鱼会触发 chomp/grow 的 root x 缩放（最多 +29%），渲染鼻尖比碰撞端点远 1.4m，
      //   会被 tipPen 记成「鼻/尾端点穿石」（实测 0.58/0.62 全是这个）；与岩石碰撞无关，探针判碰撞时保持体型不变。
      for (const o of E.fishSys.list.slice()) if (o !== P.f && Math.hypot(o.x - P.x, o.z - P.z) < 35) E.fishSys.remove(o);
      P.chomp = 0; P.grow = 0;   // 同帧内新刷出的鱼可能已被吃掉：进食动画会把 root x 放大（chomp ≤ +16%、grow ≤ +13%）→ 渲染鼻尖外伸 1.4m 被记成穿石
      P.yaw = Math.atan2(-(rk.cz - P.z), rk.cx - P.x); P.vy = 0;
      await new Promise(r => requestAnimationFrame(r));   // 等主循环用新 yaw 解算完一帧再量（headless 帧率低，防采样竞态）
      const m = measure(rk, P.x, P.y, P.z, b.rb, b.hh);
      if (m.pen > maxPen) maxPen = m.pen;
      if (m.aabbPen > maxAabb) maxAabb = m.aabbPen;
      if (m.dmin < minGap) minGap = m.dmin;
      const tp = tipPen(P.yaw, b.hh); if (tp > maxTip) maxTip = tp; if (window.__tipGap !== undefined && window.__tipGap < minTipGap) minTipGap = window.__tipGap;
      n++;
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    const endD = Math.hypot(P.x - rk.cx, P.z - rk.cz);
    return { maxPen: +maxPen.toFixed(2), aabb: +maxAabb.toFixed(2), minGap: +minGap.toFixed(2), tipPen: +maxTip.toFixed(2), tipGap: +Math.min(minTipGap, 999).toFixed(2), endD: +endD.toFixed(2), n, tipW: window.__tipW || undefined };
  }
  function pick(grp, n) {
    const rows = rocks.map((r, i) => ({ i, r })).filter(o => o.r.grp === grp).sort((a, b) => b.r.sc - a.r.sc);
    const out = [], kinds = new Set();
    for (const o of rows) { if (out.length >= n) break; if (kinds.has(o.r.kind)) continue; out.push(o.i); kinds.add(o.r.kind); }
    for (const o of rows) { if (out.length >= n) break; if (out.indexOf(o.i) < 0) out.push(o.i); }
    return out;
  }
  // ---------- 1b) v5.10 穷举审计：所有可见岩石（活石 80/37 + glb 礁石 rock_a/b 14/8 + flora 中石≥0.5）逐顶点核对碰撞覆盖 ----------
  // 逐顶点求「到覆盖该高度的碰撞层圆柱表面的最近距离」；> 0.05m 即无碰撞/覆盖不足（可钻进）。
  const AUD_NB = 16, audItems = [], _av = new T.Vector3(), _am = new T.Matrix4(), _aq = new T.Quaternion(), _as = new T.Vector3();
  function audFlatInst(o, mtx) {
    const pa = o.geometry.attributes.position, n = pa.count, flat = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { _av.fromBufferAttribute(pa, i).applyMatrix4(mtx); flat[i*3] = _av.x; flat[i*3+1] = _av.y; flat[i*3+2] = _av.z; }
    return flat;
  }
  function audFlatGroup(o) {
    const out = []; o.updateMatrixWorld(true);
    o.traverse(m => {
      if (!m.isMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) return;
      const pa = m.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) { _av.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); out.push(_av.x, _av.y, _av.z); }
    });
    return new Float32Array(out);
  }
  E.scene.traverse(o => {
    const eg = o.userData && o.userData.envGlb;
    if (typeof eg === 'string' && eg.indexOf('reef_rock_') === 0 && o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, _am); _am.decompose(_av, _aq, _as);
        if (Math.max(Math.abs(_as.x), Math.abs(_as.y), Math.abs(_as.z)) < 0.05) continue;
        audItems.push({ cls: 'live', kind: eg, zone: o.userData.zone, flat: audFlatInst(o, _am) });
      }
    } else if (o.isInstancedMesh && o.material && o.material.name === 'flora_rock') {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, _am); _am.decompose(_av, _aq, _as);
        if (Math.max(Math.abs(_as.x), Math.abs(_as.y), Math.abs(_as.z)) < 0.05) continue;
        if (Math.max(Math.abs(_as.x), Math.abs(_as.z)) < 0.5) continue;                 // <0.5m 卵石不计
        audItems.push({ cls: 'flora', kind: 'flora_rock', zone: o.userData.zone, sc: +Math.max(_as.x, _as.z).toFixed(2), flat: audFlatInst(o, _am) });
      }
    } else if (o.isInstancedMesh && o.material && /^flora_coral_(branch|brain|table|tube)$/.test(o.material.name || '')) {
      // v6.1：flora 程序化硬质珊瑚（≥0.6m）纳入审计（海草/anemone/soft/fan 保持可穿）
      const kd = o.material.name.slice(12);
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, _am); _am.decompose(_av, _aq, _as);
        if (Math.max(Math.abs(_as.x), Math.abs(_as.y), Math.abs(_as.z)) < 0.05) continue;
        const hs = Math.max(Math.abs(_as.x), Math.abs(_as.z));
        if (hs < 0.6) continue;
        audItems.push({ cls: 'fcoral', kind: 'flora_' + kd, zone: o.userData.zone, sc: +hs.toFixed(2), flat: audFlatInst(o, _am) });
      }
    } else if (eg === 'brain' || eg === 'table' || eg === 'staghorn') {
      // v6.1：glb 硬质珊瑚（桌面 22 / 手机 12）纳入审计
      audItems.push({ cls: 'gcoral', kind: eg, zone: o.userData.zone, sc: +(o.scale ? o.scale.x : 0).toFixed(2), flat: audFlatGroup(o) });
    } else if (eg === 'rock_a' || eg === 'rock_b') {
      audItems.push({ cls: 'coral', kind: eg, zone: o.userData.zone, sc: +(o.scale ? o.scale.x : 0).toFixed(2), flat: audFlatGroup(o) });
    }
  });
  function audLayers(s) { return (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }]; }
  const audBad = [];
  for (const it of audItems) {
    const flat = it.flat, n = flat.length / 3;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, mr = 0;
    for (let i = 0; i < n; i++) { const x = flat[i*3], y = flat[i*3+1], z = flat[i*3+2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let i = 0; i < n; i++) { const r = Math.hypot(flat[i*3] - cx, flat[i*3+2] - cz); if (r > mr) mr = r; }
    let best = null;
    for (let si = 0; si < E.solids.length; si++) {
      const s = E.solids[si], Ls = audLayers(s);
      if (Math.hypot(s.x - cx, s.z - cz) > mr + (s.r || 0) + 2.5) continue;
      let deficit = -1e9;
      for (let i = 0; i < n; i++) {
        const vx = flat[i*3], vy = flat[i*3+1], vz = flat[i*3+2];
        let dmin = 1e9;
        for (let k = 0; k < Ls.length; k++) {
          const L = Ls[k];
          if (vy < L.y0 - 0.06 || vy > L.y1 + 0.06) continue;
          const d = Math.hypot(vx - L.x, vz - L.z) - L.r;
          if (d < dmin) dmin = d;
        }
        if (dmin > deficit) deficit = dmin;
      }
      let lo = 1e9, hi = -1e9; for (const L of Ls) { if (L.y0 < lo) lo = L.y0; if (L.y1 > hi) hi = L.y1; }
      const rec = { si, deficit, topGap: hi - y1, botGap: y0 - lo };
      rec.score = Math.max(deficit, -rec.topGap, -rec.botGap);
      if (!best || rec.score < best.score) best = rec;
    }
    it.deficit = best ? +best.deficit.toFixed(2) : 99;
    it.noSolid = !best;
    it.bad = it.noSolid || best.deficit > 0.05 || best.topGap < -0.05 || best.botGap < -0.05;
    if (it.bad) audBad.push({ cls: it.cls, kind: it.kind, zone: it.zone, x: +cx.toFixed(1), y: +y0.toFixed(1), z: +cz.toFixed(1), sc: it.sc || 0, deficit: it.deficit, noSolid: it.noSolid });
  }
  const audBy = { live: 0, coral: 0, flora: 0, gcoral: 0, fcoral: 0 }; for (const it of audItems) audBy[it.cls] = (audBy[it.cls] || 0) + 1;
  const audit = { total: audItems.length, by: audBy, bad: audBad.length, noSolid: audBad.filter(b => b.noSolid).length, list: audBad.slice(0, 8) };

  // ---------- 1c) 每类代表（flora 中石 / 解锁区 glb coral rock）：本地轮廓剖面 → 世界 slices，供 swim 实测（与生成算法同口径） ----------
  function audProfLocal(flat) {
    const n = flat.length / 3;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { const x = flat[i*3], y = flat[i*3+1], z = flat[i*3+2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, span = Math.max(1e-4, y1 - y0), bands = new Array(AUD_NB).fill(0);
    for (let i = 0; i < n; i++) { let bi = Math.floor((flat[i*3+1] - y0) / span * AUD_NB); bi = bi < 0 ? 0 : bi >= AUD_NB ? AUD_NB - 1 : bi;
      const r = Math.hypot(flat[i*3] - cx, flat[i*3+2] - cz); if (r > bands[bi]) bands[bi] = r; }
    for (let b = 0; b < AUD_NB; b++) if (!bands[b]) bands[b] = Math.max(b ? bands[b-1] : 0, b + 1 < AUD_NB ? bands[b+1] : 0);
    return { cx, cz, y0, y1, span, bands };
  }
  function audRk(flatLocal, mtx, rScale, kind, sc, sliceCtr) {
    const pr = audProfLocal(flatLocal), slices = [];
    for (let bi = 0; bi < AUD_NB; bi++) {
      if (pr.bands[bi] <= 0) continue;
      const la = pr.y0 + pr.span * bi / AUD_NB, lb = pr.y0 + pr.span * (bi + 1) / AUD_NB;
      const a = new T.Vector3(pr.cx, la, pr.cz).applyMatrix4(mtx), b = new T.Vector3(pr.cx, lb, pr.cz).applyMatrix4(mtx);
      const sl = { y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y), r: pr.bands[bi] * rScale };
      if (sliceCtr) { const c = new T.Vector3(pr.cx, (la + lb) / 2, pr.cz).applyMatrix4(mtx); sl.x = c.x; sl.z = c.z; }   // 倾斜层心跟随（与实体多层圆柱同口径）
      slices.push(sl);
    }
    const c = new T.Vector3(pr.cx, 0, pr.cz).applyMatrix4(mtx);
    let maxR = 0, y0 = 1e9, y1 = -1e9; for (const s of slices) { if (s.r > maxR) maxR = s.r; if (s.y0 < y0) y0 = s.y0; if (s.y1 > y1) y1 = s.y1; }
    return { kind, sc, cx: c.x, cz: c.z, y0, y1, maxR, slices };
  }
  const extra = { floraRk: null, coralRk: null, floraSolid: null, coralSolid: null };
  const _coralCands = [];
  E.scene.traverse(o => {
    if (!extra.floraRk && o.isInstancedMesh && o.material && o.material.name === 'flora_rock') {
      for (let i = 0; i < o.count && !extra.floraRk; i++) {
        o.getMatrixAt(i, _am); _am.decompose(_av, _aq, _as);
        if (Math.max(Math.abs(_as.x), Math.abs(_as.y), Math.abs(_as.z)) < 0.05) continue;
        if (Math.max(Math.abs(_as.x), Math.abs(_as.z)) < 0.5) continue;
        const pa = o.geometry.attributes.position, lf = new Float32Array(pa.count * 3);
        for (let k = 0; k < pa.count; k++) { lf[k*3] = pa.getX(k); lf[k*3+1] = pa.getY(k); lf[k*3+2] = pa.getZ(k); }
        extra.floraRk = audRk(lf, _am, Math.max(Math.abs(_as.x), Math.abs(_as.z)), 'flora_rock', +Math.max(Math.abs(_as.x), Math.abs(_as.z)).toFixed(2));
      }
    } else if (o.userData && (o.userData.envGlb === 'rock_a' || o.userData.envGlb === 'rock_b') && (o.userData.zone === 4 || o.userData.zone === 0)) {
      o.updateMatrixWorld(true);
      const inv = o.matrixWorld.clone().invert(), lm = new T.Matrix4(), arr = [];
      o.traverse(m => { if (!m.isMesh || !m.geometry.attributes.position) return; lm.multiplyMatrices(inv, m.matrixWorld);
        const pa = m.geometry.attributes.position;
        for (let k = 0; k < pa.count; k++) { _av.fromBufferAttribute(pa, k).applyMatrix4(lm); arr.push(_av.x, _av.y, _av.z); } });
      const rk = audRk(new Float32Array(arr), o.matrixWorld, o.scale.x, o.userData.envGlb, +o.scale.x.toFixed(2));
      _coralCands.push(rk);
    }
  });
  _coralCands.sort((a, b) => b.maxR - a.maxR);
  if (_coralCands.length) extra.coralRk = _coralCands[0];
  if (extra.coralRk) {
    for (const s of E.solids) if (s.layers && s.layers.length && Math.abs(s.x - extra.coralRk.cx) < 0.8 && Math.abs(s.z - extra.coralRk.cz) < 0.8) { extra.coralSolid = s; break; }
  }
  for (const s of E.solids) if (s.smallKeep) { extra.floraSolid = s; break; }

  // ---------- v6.1 硬质珊瑚样本：glb brain/table/staghorn 各最大 1 个 + flora branch/brain/table/tube 各最大 1 个 ----------
  //   slices 直接用世界顶点按 16 带剖面（与审计同口径；不含任何碰撞余量）→ swim / dash / turn 实测的是真实视觉穿透
  function audRkWorld(flatWorld, kind, sc) {
    const pr = audProfLocal(flatWorld), slices = [];
    for (let bi = 0; bi < AUD_NB; bi++) {
      if (pr.bands[bi] <= 0) continue;
      slices.push({ y0: pr.y0 + pr.span * bi / AUD_NB, y1: pr.y0 + pr.span * (bi + 1) / AUD_NB, r: pr.bands[bi], x: pr.cx, z: pr.cz });
    }
    let maxR = 0; for (const s of slices) if (s.r > maxR) maxR = s.r;
    return { kind, sc, cx: pr.cx, cz: pr.cz, y0: pr.y0, y1: pr.y1, maxR, slices };
  }
  const hard = [], _bestGlb = {}, _bestFlora = {};
  E.scene.traverse(o => {
    const eg = o.userData && o.userData.envGlb;
    if (eg === 'brain' || eg === 'table' || eg === 'staghorn') {
      o.updateMatrixWorld(true);
      const bb = new T.Box3().setFromObject(o), sz = bb.getSize(new T.Vector3()), sp = Math.max(sz.x, sz.z);
      if (!_bestGlb[eg] || sp > _bestGlb[eg].span) _bestGlb[eg] = { o: o, span: sp };
    } else if (o.isInstancedMesh && o.material && /^flora_coral_(branch|brain|table|tube)$/.test(o.material.name || '')) {
      const kd = o.material.name.slice(12);
      if (!_bestFlora[kd]) _bestFlora[kd] = { hs: 0, i: -1, o: null };
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, _am); _am.decompose(_av, _aq, _as);
        if (Math.max(Math.abs(_as.x), Math.abs(_as.y), Math.abs(_as.z)) < 0.05) continue;
        const hs = Math.max(Math.abs(_as.x), Math.abs(_as.z));
        if (hs >= 0.6 && hs > _bestFlora[kd].hs) { _bestFlora[kd].hs = hs; _bestFlora[kd].i = i; _bestFlora[kd].o = o; }
      }
    }
  });
  const _findSolid = (cx, cz) => {
    let best = null, bd = 1e9;
    for (const s of E.solids) {
      if (!s.layers || !s.layers.length) continue;
      for (const L of s.layers) { const d = Math.hypot(L.x - cx, L.z - cz); if (d < bd) { bd = d; best = s; } }
    }
    return bd < 1.5 ? best : null;
  };
  for (const kd of ['brain', 'table', 'staghorn']) {
    const bg = _bestGlb[kd]; if (!bg) continue;
    const o = bg.o;
    const rk = audRkWorld(audFlatGroup(o), 'glb_' + kd, +o.scale.x.toFixed(2));
    rk.cls = 'glbcoral'; rk.zone = o.userData.zone; rk.solid = _findSolid(rk.cx, rk.cz); hard.push(rk);
  }
  for (const kd of ['branch', 'brain', 'table', 'tube']) {
    const bf = _bestFlora[kd]; if (!bf || bf.i < 0) continue;
    const o = bf.o; o.getMatrixAt(bf.i, _am);
    const rk = audRkWorld(audFlatInst(o, _am), 'flora_' + kd, +bf.hs.toFixed(2));
    rk.cls = 'floracoral'; rk.zone = o.userData.zone; rk.solid = _findSolid(rk.cx, rk.cz); hard.push(rk);
  }
  // 每类再给一个「unlocked 区（zone 4 核心礁/出生环带）」样本：stage0 不被锁区推回，可真实撞到
  const hardU = [];
  for (const kd of ['brain', 'table', 'staghorn']) {
    let best = null;
    E.scene.traverse(o => { if (o.userData && o.userData.envGlb === kd && o.userData.zone === 4) {
      o.updateMatrixWorld(true); const bb = new T.Box3().setFromObject(o), sz = bb.getSize(new T.Vector3()), sp = Math.max(sz.x, sz.z);
      if (!best || sp > best.span) best = { o: o, span: sp }; } });
    if (!best) continue;
    const o = best.o, rk = audRkWorld(audFlatGroup(o), 'glb_' + kd, +o.scale.x.toFixed(2));
    rk.cls = 'glbcoral'; rk.zone = 4; rk.solid = _findSolid(rk.cx, rk.cz); hardU.push(rk);
  }
  for (const kd of ['branch', 'brain', 'table', 'tube']) {
    let best = null;
    E.scene.traverse(o => { if (o.isInstancedMesh && o.material && o.material.name === 'flora_coral_' + kd && o.userData.zone === 4) {
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _am); _am.decompose(_av, _aq, _as);
        if (Math.max(Math.abs(_as.x), Math.abs(_as.y), Math.abs(_as.z)) < 0.05) continue;
        const hs = Math.max(Math.abs(_as.x), Math.abs(_as.z));
        if (hs >= 0.6 && (!best || hs > best.hs)) best = { hs: hs, i: i, o: o }; } } });
    if (!best) continue;
    best.o.getMatrixAt(best.i, _am);
    const rk = audRkWorld(audFlatInst(best.o, _am), 'flora_' + kd, +best.hs.toFixed(2));
    rk.cls = 'floracoral'; rk.zone = 4; rk.solid = _findSolid(rk.cx, rk.cz); hardU.push(rk);
  }
  extra.hard = hard; extra.hardU = hardU;
  window.__rcp = { rocks, body, measure, swim, pick, E, P, extra, audit, tipPen, lGap };
  return JSON.stringify({ rocks: rocks.length, kinds: Array.from(new Set(rocks.map(r => r.kind))).length,
    withLayers: rocks.filter(r => r.solid && r.solid.layers && r.solid.layers.length).length,
    groups: rocks.reduce((m, r) => { m[r.grp] = (m[r.grp] || 0) + 1; return m; }, {}),
    audit, extra: { flora: !!extra.floraRk, coral: !!extra.coralRk, coralKind: extra.coralRk ? extra.coralRk.kind : '', coralSolid: !!extra.coralSolid, floraSolid: !!extra.floraSolid,
      hard: hard.length, hardU: hardU.length, hardKinds: hard.map(h => h.kind), hardZones: hard.map(h => h.zone), hardSlices: hard.map(h => h.slices.length), hardSolid: hard.filter(h => h.solid).length, hardUSolid: hardU.filter(h => h.solid).length } });
})()"""

ROCK_DESKTOP_JS = r"""(async () => {
  const R = window.__rcp, rocks = R.rocks, body = R.body, measure = R.measure, swim = R.swim, pick = R.pick, E = R.E, P = R.P, lGap = R.lGap;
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
  // ---------- v5.10：每类实测（传送入石心须被推出）与 dash 撞石防隧穿（子步） ----------
  const pushOutTest = async (label, s) => {
    if (!s) return { label, err: 'no solid' };
    const b = body();
    const Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e8), y1: s.top, r: s.r }];
    let L = Ls[0]; for (const q of Ls) if (q.r > L.r) L = q;
    const x = L.x + 0.01, z = L.z + 0.01;
    const y = Math.min(Math.max((Math.max(L.y0, -1e8) + L.y1) / 2, E.playerMinY(x, z) + b.hh + 0.02), L.y1 + b.hh - 0.05);
    P.x = x; P.z = z; P.y = y; P.vx = P.vy = P.vz = 0;
    await sleep(260);
    let pen = 0;
    for (const q of Ls) {
      if (P.y - b.hh >= q.y1 + 0.01 || P.y + b.hh <= q.y0) continue;
      pen = Math.max(pen, -lGap(q, P.x, P.z, b.rb));
    }
    if (P.y - b.hh >= Ls[Ls.length - 1].y1 - 0.01) pen = 0;      // 停在顶面
    return { label, pen: +Math.max(0, pen).toFixed(2), moved: +Math.hypot(P.x - x, P.z - z).toFixed(2), Lr: +L.r.toFixed(2) };
  };
  const dashRun = async (rk, ang, dive, holdMs) => {
    const b = body(); P.invuln = 1e9; P.xp = 0;
    let startD = rk.maxR + 0.46 * P.len + 2.4;   // stk1：起距按 0.46L 余量（同 freeStart）
    let sx = rk.cx + Math.cos(ang) * startD, sz = rk.cz + Math.sin(ang) * startD;
    let sy = rk.y0 + (rk.y1 - rk.y0) * 0.5;
    if (dive) sy = rk.y1 + b.hh + 1.8;
    // stk1：dash 起点也须整条鱼体胶囊净空（退远直到干净，最多 +20m）——旧版只按中心球退 2.4m，stage20 会把鼻尖塞进邻石
    let gy = Math.max(sy, E.playerMinY(sx, sz) + 0.05);
    for (let t = 0; t < 40 && !capsuleClear(sx, sz, gy, b.hh, -Math.cos(ang), -Math.sin(ang), b.rb); t++) {
      startD += 0.5; sx = rk.cx + Math.cos(ang) * startD; sz = rk.cz + Math.sin(ang) * startD;
      gy = Math.max(sy, E.playerMinY(sx, sz) + 0.05);
    }
    P.x = sx; P.z = sz; P.y = gy;
    P.vx = P.vy = P.vz = 0; P.yaw = Math.atan2(-(rk.cz - P.z), rk.cx - P.x);
    P.stamina = P.maxStamina; P.dashCd = 0; P.dashT = 0;
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'e', code: 'KeyE' }));
    await sleep(320);   // stk1：同上，等 chomp/grow 衰减
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW' }));
    if (dive) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE' }));
    const t0 = performance.now(), ux = Math.cos(ang), uz = Math.sin(ang);
    const sub0 = (window.__solSub ? window.__solSub.n : 0);
    let maxPen = 0, maxAabb = 0, minGap = 1e9, minProj = 1e9, maxTip = 0, dashed = 0, maxSp = 0, n = 0;
    window.__tipW = null;
    while (performance.now() - t0 < holdMs) {
      for (const o of E.fishSys.list.slice()) if (o !== P.f && Math.hypot(o.x - P.x, o.z - P.z) < 35) E.fishSys.remove(o);   // stk1：防撞石途中进食 chomp/grow 拉伸渲染 root，见 swim()
      P.chomp = 0; P.grow = 0;
      if (P.dashCd <= 0 && dashed < 2) { P.stamina = P.maxStamina; E.dash(); dashed++; }
      if (P.dashCd <= 0 && dashed < 2) { P.stamina = P.maxStamina; E.dash(); dashed++; }
      await sleep(40);
      const m = measure(rk, P.x, P.y, P.z, b.rb, b.hh);
      if (m.pen > maxPen) maxPen = m.pen; if (m.aabbPen > maxAabb) maxAabb = m.aabbPen; if (m.dmin < minGap) minGap = m.dmin;
      const tp = R.tipPen(P.yaw, b.hh); if (tp > maxTip) maxTip = tp;
      const proj = (P.x - rk.cx) * ux + (P.z - rk.cz) * uz; if (proj < minProj) minProj = proj;
      maxSp = Math.max(maxSp, Math.hypot(P.vx, P.vy, P.vz)); n++;
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'e', code: 'KeyE' }));
    return { maxPen: +maxPen.toFixed(2), aabb: +maxAabb.toFixed(2), minGap: +minGap.toFixed(2), minProj: +minProj.toFixed(2), tipPen: +maxTip.toFixed(2), dashed, maxSp: +maxSp.toFixed(1), n,
      subSteps: (window.__solSub ? window.__solSub.n : 0) - sub0, tipW: window.__tipW || undefined };
  };
  // v6.1：硬质珊瑚（glb brain/table/staghorn + flora branch/brain/table/tube）直线游向实测 + 鼻/尾端点穿透
  //   起点必须在实体圆柱之外（含 0.35m 余量）→ 大鱼不会被别的珊瑚/礁石从起点直接推走；自动选第一个干净方向
  // stk1：起点净空 = 整条鱼体胶囊（中心 + 肩 0.25/0.5/0.75×半长 + 鼻/尾 ±0.5L 0.12L 球，与 main.js BODY_PROFILE 同口径）
  //   对所有碰撞层圆柱全清（含 0.35m 余量）。旧版只查中心球：stage20 L=10.1m 鱼的「中心干净但鼻尖已在邻石里」也通过 →
  //   探针把鱼直接传送到半重叠态再量 tipPen，测到的是不可达初态的残留（假失败）。
  const capsuleClear = (sx, sz, sy, hh, dx, dz, rb) => {
    const tl = P.len * 0.5, tr = Math.max(0.05, P.len * 0.12);
    const prof = [[0, rb], [0.25, rb * 0.9667], [0.5, rb * 0.8667], [0.75, rb * 0.6667], [1, tr], [-0.25, rb * 0.9667], [-0.5, rb * 0.8667], [-0.75, rb * 0.6667], [-1, tr]];
    for (const s of E.solids) {
      const Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
      for (const L of Ls) {
        if (sy - hh >= L.y1 || sy + hh <= L.y0) continue;
        for (const pr of prof) {
          const px = sx + dx * pr[0] * tl, pz = sz + dz * pr[0] * tl;
          if (lGap({ x: L.x, z: L.z, r: L.r, hs: L.hs }, px, pz, pr[1]) < 0.15) return false;
        }
      }
    }
    return true;
  };
  const freeStart = (rk, a, rb, hh, extra) => {
    // stk1：起距仍按 v7.7 的 0.46L 余量（b.rb 已改 0.30L，直接用会把 stage20 的 10m 鱼放到鼻尖已入邻石处）→ 起距 = maxR + 0.46L + extra
    const sd = rk.maxR + 0.46 * P.len + extra, sx = rk.cx + Math.cos(a) * sd, sz = rk.cz + Math.sin(a) * sd;
    const sy = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.45, E.playerMinY(sx, sz) + 0.05);
    return capsuleClear(sx, sz, sy, hh, -Math.cos(a), -Math.sin(a), rb);   // 鱼头朝石心（与 swim() 的 yaw 一致）
  };
  // 16 个方向 × 3 个起距（1.2/2.2/3.2m 余量）→ 第一个不在任何实体圆柱内的干净起点（大鱼在密集珊瑚丛里需要退远一点）
  const freeStarts = (rk, rb, hh) => {
    const out = [];
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      for (const ex of [1.2, 2.2, 3.2, 4.6, 6.2, 8.2, 10.5]) { if (freeStart(rk, a, rb, hh, ex)) { out.push({ a: a, sd: rk.maxR + 0.46 * P.len + ex }); break; } }
    }
    return out;
  };
  const hardRuns = [], _hardSeen = {};
  const hardSwim = async (items, ndir, hold, tag) => {
    for (const h of items) {
      const bb = body(), seenKey = tag + '|' + h.kind;
      if (_hardSeen[seenKey]) continue;
      const st = freeStarts(h, bb.rb, bb.hh);
      if (!st.length) continue;
      _hardSeen[seenKey] = 1;
      for (let k = 0; k < Math.min(ndir, st.length); k++) {
        const a = st[k].a;
        P.invuln = 1e9; P.xp = 0;
        const r = await swim(h, a, hold, st[k].sd), b2 = body();
        hardRuns.push({ tag, stage: P.stage, cls: h.cls, kind: h.kind, sc: h.sc, maxR: +h.maxR.toFixed(2), rb: +b2.rb.toFixed(2), hh: +b2.hh.toFixed(2), dir: +a.toFixed(2), startD: +st[k].sd.toFixed(2), ...r });
      }
    }
  };
  out.hardRuns = hardRuns;
  // v6.1：原地转身（鼻尖/尾尖扫过石面）—— 大鱼中心球贴着轮廓，鼻/尾 ±0.5L 端点扫一圈须始终在圆柱外
  const turnTip = async (rk, tag, holdMs) => {
    const b = body(); P.invuln = 1e9; P.xp = 0;
    const yy = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.5, 0);
    P.x = rk.cx + rk.maxR + b.rb + 0.03; P.z = rk.cz;
    P.y = Math.max(yy, E.playerMinY(P.x, P.z) + 0.05);
    P.vx = P.vy = P.vz = 0; P.yaw = Math.PI;
    for (const o of E.fishSys.list.slice()) if (o !== P.f && Math.hypot(o.x - P.x, o.z - P.z) < 25) E.fishSys.remove(o);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    await sleep(140);
    const t0 = performance.now(); let maxTip = 0, maxPen = 0, n = 0;
    while (performance.now() - t0 < holdMs) {
      P.yaw += 0.16; P.vy = 0;
      await new Promise(r => requestAnimationFrame(r));   // 等主循环用新 yaw 解算完一帧再量（headless 帧率低）
      const tp = R.tipPen(P.yaw, b.hh); if (tp > maxTip) maxTip = tp;
      const m = measure(rk, P.x, P.y, P.z, b.rb, b.hh); if (m.pen > maxPen) maxPen = m.pen;
      n++;
    }
    return { tag, stage: P.stage, kind: rk.kind, maxTip: +maxTip.toFixed(2), maxPen: +maxPen.toFixed(2), n };
  };
  E.startGame(); await sleep(350); P.invuln = 1e9; P.xp = 0;
  await runStage(plan0, [0, 2.0944, 4.1888], 1500, 's0');
  // ---------- 2a) v5.10 每类抽 1 块（flora 中石 / 解锁区 glb rock_a|b）：游向实测视觉穿透 + 传送到石心须被推出 + stage0 dash ----------
  {
    const ex = R.extra || {}, clsRuns = [];
    if (ex.floraRk) for (const a of [0, 3.1416]) { P.invuln = 1e9; P.xp = 0; clsRuns.push({ cls: 'flora', kind: ex.floraRk.kind, sc: ex.floraRk.sc, dir: a, ...(await swim(ex.floraRk, a, 900)) }); }
    if (ex.coralRk) for (const a of [0, 2.0944]) { P.invuln = 1e9; P.xp = 0; clsRuns.push({ cls: 'coral', kind: ex.coralRk.kind, sc: ex.coralRk.sc, dir: a, ...(await swim(ex.coralRk, a, 1000)) }); }
    out.classRuns = clsRuns;
    out.push0 = [await pushOutTest('live', rocks[plan0[0]].solid), await pushOutTest('coral', ex.coralSolid), await pushOutTest('flora', ex.floraSolid)];
    // v6.1：硬质珊瑚（7 样本：glb 3 + flora 4，取 unlocked 区样本使 stage0 可真实撞到）stage0 两向直游 + 传送到石心须被推出
    const hardAll = ex.hardU || [];
    const gh0 = hardAll.find(h => h.cls === 'glbcoral' && h.kind === 'glb_brain') || hardAll[0];
    const fh0 = hardAll.find(h => h.cls === 'floracoral' && h.kind === 'flora_brain') || hardAll[0];
    out.push0.push(await pushOutTest('glbcoral', gh0 && gh0.solid), await pushOutTest('floracoral', fh0 && fh0.solid));
    await hardSwim(hardAll, 2, 900, 's0');
    const i0 = pick('core', 1)[0], dash = [];
    dash.push({ stage: P.stage, on: 'live', kind: rocks[i0].kind, ang: 0, ...(await dashRun(rocks[i0], 0, false, 1500)) });
    dash.push({ stage: P.stage, on: 'live', kind: rocks[i0].kind, ang: 2.0944, ...(await dashRun(rocks[i0], 2.0944, false, 1500)) });
    if (ex.coralRk) dash.push({ stage: P.stage, on: 'coral', kind: ex.coralRk.kind, ang: 0.7, ...(await dashRun(ex.coralRk, 0.7, false, 1500)) });
    if (gh0) dash.push({ stage: P.stage, on: 'glb-coral', kind: gh0.kind, ang: 0.7, ...(await dashRun(gh0, 0.7, false, 1400)) });
    if (fh0) dash.push({ stage: P.stage, on: 'flora-coral', kind: fh0.kind, ang: 2.0944, ...(await dashRun(fh0, 2.0944, false, 1400)) });
    out.dash = dash;
  }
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
      const fr = flTarget * 0.30 + 0.05, fhh = ((f.parts && f.parts.H) || flTarget * 0.4) * 0.5 * sc;   // stk1：NPC 横向 0.30L+0.05（原 0.46L）
      const t0 = performance.now(), f0 = { x: f.x, z: f.z };
      const fTip = () => {   // v6.1：掠食者鼻/尾端点（±0.5L）对实体圆柱穿透
        const L = f.len * (f.scale || 1), yw = (f.visYaw === undefined ? (f.dir > 0 ? 0 : Math.PI) : f.visYaw);
        const hx = Math.cos(yw), hz = -Math.sin(yw); let mp = 0;
        for (let sg = -1; sg <= 1; sg += 2) {
          const tx = f.x + hx * L * 0.5 * sg, tz = f.z + hz * L * 0.5 * sg;
          for (const s of E.solids) {
            const Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
            for (const q of Ls) { if (f.y - fhh >= q.y1 || f.y + fhh <= q.y0) continue; const p = -lGap(q, tx, tz, 0); if (p > mp) mp = p; }
          }
        }
        return mp;
      };
      let seen = {}, minD = 1e9, moved = 0, maxPen = 0, maxTip = 0, n = 0, diag = [];
      const startD = Math.hypot(f.x - P.x, f.z - P.z);
      while (performance.now() - t0 < 6000) {
        await sleep(80);
        const pi = E.predInfo(f); if (pi) seen[pi.ai] = 1;
        const dnow = Math.hypot(f.x - P.x, f.y - P.y, f.z - P.z);
        minD = Math.min(minD, Math.hypot(f.x - P.x, f.z - P.z));
        moved = Math.max(moved, Math.hypot(f.x - f0.x, f.z - f0.z));
        const m = measure(rk, f.x, f.y, f.z, fr, fhh);
        if (m.pen > maxPen) maxPen = m.pen;
        maxTip = Math.max(maxTip, fTip());
        if (n % 10 === 0 || n === 1) diag.push([pi && pi.ai, +dnow.toFixed(2), P.hidden ? 1 : 0, +E.game.safeT.toFixed(2), +(f._restT || 0).toFixed(2), f._hunt ? 1 : 0, +(P.len).toFixed(2), f.state, f.ai, +f.x.toFixed(1), +f.y.toFixed(1), +f.z.toFixed(1), f.dir]);
        n++;
      }
      E.fishSys.remove(f);
      out.pred = { rock: chosen.i, grp: rk.grp, kind: rk.kind, maxR: +rk.maxR.toFixed(2), fl: +flTarget.toFixed(2), rb: +fr.toFixed(2), hh: +fhh.toFixed(2),
        maxPen: +maxPen.toFixed(2), maxTip: +maxTip.toFixed(2), states: Object.keys(seen), minD: +minD.toFixed(2), startD: +startD.toFixed(2), moved: +moved.toFixed(2), n, diag };
    }
  }
  E.startGame(); await sleep(350); P.invuln = 1e9; P.xp = 0;
  while (P.stage < 14) { E.evolve(); await sleep(60); }
  await runStage(plan14, [0, 3.1416], 1800, 's14');
  // ---------- 3a) v6.1 stage14 硬质珊瑚直游 + 原地转身鼻/尾端点（大鱼 len≈9m，中心球贴轮廓转圈） ----------
  if (R.extra && R.extra.hard) await hardSwim((R.extra.hard || []).concat(R.extra.hardU || []), 1, 3300, 's14');   // stk1：起距按 0.46L 余量后需多游 3~7m 才贴到轮廓（胶囊净空起点）
  {
    const tG = (R.extra.hard || []).find(h => h.cls === 'glbcoral' && h.kind === 'glb_table') || (R.extra.hard || [])[0];
    const tR = rocks[plan14[0]];
    out.turn = [];
    if (tG) out.turn.push(await turnTip(tG, 's14-glbcoral', 2400));
    if (tR) out.turn.push(await turnTip(tR, 's14-live', 2400));
  }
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
  // ---------- 3b) v5.10 stage14 dash 防隧穿：水平 2 向 + 斜向俯冲（大个体 18.5m/s，单帧位移 ~0.9m） ----------
  {
    const dash = out.dash || (out.dash = []);
    const iC = plan14[plan14.length - 1], iK = plan14[0];
    const iDive = (out.dive && out.dive.rock !== undefined) ? out.dive.rock : iC;
    dash.push({ stage: P.stage, on: 'live', kind: rocks[iK].kind, ang: 0, ...(await dashRun(rocks[iK], 0, false, 1600)) });
    dash.push({ stage: P.stage, on: 'live', kind: rocks[iC].kind, ang: 2.0944, ...(await dashRun(rocks[iC], 2.0944, false, 1600)) });
    dash.push({ stage: P.stage, on: 'live-dive', kind: rocks[iDive].kind, ang: 0.5, ...(await dashRun(rocks[iDive], 0.5, true, 1500)) });
    // v6.1：硬质珊瑚 dash（水平 + 斜向俯冲落顶）
    const hT = (R.extra.hard || []).find(h => h.cls === 'glbcoral' && h.kind === 'glb_table') || (R.extra.hard || [])[0];
    const hB = (R.extra.hard || []).find(h => h.cls === 'floracoral' && h.kind === 'flora_brain') || (R.extra.hard || [])[0];
    if (hT) dash.push({ stage: P.stage, on: 'glb-coral-dive', kind: hT.kind, ang: 0.5, ...(await dashRun(hT, 0.5, true, 1500)) });
    if (hB) dash.push({ stage: P.stage, on: 'flora-coral', kind: hB.kind, ang: 0.7, ...(await dashRun(hB, 0.7, false, 1500)) });
  }
  // ---------- 3c) v6.1 stage20 大鱼（len≈10m）：硬质珊瑚直游 + dash + 原地转身鼻/尾端点 ----------
  P.xp = 0;
  while (P.stage < 20) { E.evolve(); await sleep(60); }
  if (R.extra && R.extra.hard) await hardSwim((R.extra.hard || []).concat(R.extra.hardU || []), 1, 3500, 's20');   // stk1：同上（stage20 L≈10m 需多游 3~6.5m）
  {
    const tG = (R.extra.hard || []).find(h => h.cls === 'floracoral' && h.kind === 'flora_table') || (R.extra.hard || [])[0];
    out.turn = out.turn || [];
    if (tG) out.turn.push(await turnTip(tG, 's20-floracoral', 2400));
    const hT2 = (R.extra.hard || []).find(h => h.cls === 'glbcoral' && h.kind === 'glb_brain') || (R.extra.hard || [])[0];
    if (hT2) {
      const dash = out.dash || (out.dash = []);
      dash.push({ stage: P.stage, on: 'glb-coral', kind: hT2.kind, ang: 2.0944, ...(await dashRun(hT2, 2.0944, false, 1500)) });
    }
    const hR = (R.extra.hard || []).slice().sort((a, b) => b.maxR - a.maxR)[0];
    if (hR) { const dash = out.dash || (out.dash = []); dash.push({ stage: P.stage, on: 'flora-coral', kind: hR.kind, ang: 4.1888, ...(await dashRun(hR, 4.1888, false, 1500)) }); }
  }
  // ---------- 4) glb 珊瑚礁石（rock_a/rock_b）碰撞存在性 + v6.1 glb 硬质珊瑚（brain/table/staghorn）碰撞存在性 ----------
  {
    let n = 0, ok = 0, hc = 0, hcOk = 0;
    E.scene.traverse(o => {
      if (o.userData && (o.userData.envGlb === 'rock_a' || o.userData.envGlb === 'rock_b')) {
        n++;
        const p = o.position;
        for (const s of E.solids) if (Math.abs(s.x - p.x) < 0.6 && Math.abs(s.z - p.z) < 0.6 && s.layers && s.layers.length) { ok++; break; }
      } else if (o.userData && (o.userData.envGlb === 'brain' || o.userData.envGlb === 'table' || o.userData.envGlb === 'staghorn')) {
        hc++;
        const p = o.position;
        for (const s of E.solids) if (Math.abs(s.x - p.x) < 0.6 && Math.abs(s.z - p.z) < 0.6 && s.layers && s.layers.length) { hcOk++; break; }
      }
    });
    out.glbRocks = { n, withLayers: ok };
    out.glbCorals = { n: hc, withLayers: hcOk };
  }
  out.fps = await E.measureFps(1400);
  out.errors = (window.__errs || []).slice(0, 4);
  return JSON.stringify(out);

})()"""

ROCK_MOBILE_JS = r"""(async () => {
  const R = window.__rcp, rocks = R.rocks, body = R.body, measure = R.measure, swim = R.swim, pick = R.pick, E = R.E, P = R.P, lGap = R.lGap;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { stageRuns: {}, glbRocks: {}, glbCorals: {}, hardRuns: [] };
  // stk1：起点净空 = 整条鱼体胶囊（中心 + 肩 0.25/0.5/0.75×半长 + 鼻/尾 ±0.5L 0.12L 球，与 main.js BODY_PROFILE 同口径）
  //   对所有碰撞层圆柱全清（含 0.35m 余量）。旧版只查中心球：stage20 L=10.1m 鱼的「中心干净但鼻尖已在邻石里」也通过 →
  //   探针把鱼直接传送到半重叠态再量 tipPen，测到的是不可达初态的残留（假失败）。
  const capsuleClear = (sx, sz, sy, hh, dx, dz, rb) => {
    const tl = P.len * 0.5, tr = Math.max(0.05, P.len * 0.12);
    const prof = [[0, rb], [0.25, rb * 0.9667], [0.5, rb * 0.8667], [0.75, rb * 0.6667], [1, tr], [-0.25, rb * 0.9667], [-0.5, rb * 0.8667], [-0.75, rb * 0.6667], [-1, tr]];
    for (const s of E.solids) {
      const Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
      for (const L of Ls) {
        if (sy - hh >= L.y1 || sy + hh <= L.y0) continue;
        for (const pr of prof) {
          const px = sx + dx * pr[0] * tl, pz = sz + dz * pr[0] * tl;
          if (lGap({ x: L.x, z: L.z, r: L.r, hs: L.hs }, px, pz, pr[1]) < 0.15) return false;
        }
      }
    }
    return true;
  };
  const freeStart = (rk, a, rb, hh, extra) => {
    // stk1：起距仍按 v7.7 的 0.46L 余量（b.rb 已改 0.30L，直接用会把 stage20 的 10m 鱼放到鼻尖已入邻石处）→ 起距 = maxR + 0.46L + extra
    const sd = rk.maxR + 0.46 * P.len + extra, sx = rk.cx + Math.cos(a) * sd, sz = rk.cz + Math.sin(a) * sd;
    const sy = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.45, E.playerMinY(sx, sz) + 0.05);
    return capsuleClear(sx, sz, sy, hh, -Math.cos(a), -Math.sin(a), rb);   // 鱼头朝石心（与 swim() 的 yaw 一致）
  };
  const freeStarts = (rk, rb, hh) => {
    const out = [];
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      for (const ex of [1.2, 2.2, 3.2, 4.6, 6.2, 8.2, 10.5]) { if (freeStart(rk, a, rb, hh, ex)) { out.push({ a: a, sd: rk.maxR + 0.46 * P.len + ex }); break; } }
    }
    return out;
  };
  const _hardSeen = {};
  const hardSwim = async (items, ndir, hold, tag) => {
    for (const h of items) {
      const bb = body(), seenKey = tag + '|' + h.kind;
      if (_hardSeen[seenKey]) continue;
      const st = freeStarts(h, bb.rb, bb.hh);
      if (!st.length) continue;
      _hardSeen[seenKey] = 1;
      for (let k = 0; k < Math.min(ndir, st.length); k++) {
        const a = st[k].a;
        P.invuln = 1e9; P.xp = 0;
        const r = await swim(h, a, hold, st[k].sd), b2 = body();
        out.hardRuns.push({ tag, stage: P.stage, cls: h.cls, kind: h.kind, sc: h.sc, maxR: +h.maxR.toFixed(2), rb: +b2.rb.toFixed(2), hh: +b2.hh.toFixed(2), dir: +a.toFixed(2), startD: +st[k].sd.toFixed(2), ...r });
      }
    }
  };
  const runStage = async (idx, dirs, hold, key) => {
    P.invuln = 1e9; P.vx = P.vy = P.vz = 0;
    const b = body(), runs = [];
    for (const i of idx) for (const a of dirs) {
      const r = await swim(rocks[i], a, hold);
      runs.push({ i, grp: rocks[i].grp, kind: rocks[i].kind, sc: rocks[i].sc, dir: +a.toFixed(2), ...r });
    }
    out.stageRuns[key] = { stage: P.stage, len: +P.len.toFixed(2), rb: +b.rb.toFixed(2), hh: +b.hh.toFixed(2), rocks: idx, runs };
  };
  const pushOutTest = async (label, s) => {
    if (!s) return { label, err: 'no solid' };
    const b = body();
    const Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e8), y1: s.top, r: s.r }];
    let L = Ls[0]; for (const q of Ls) if (q.r > L.r) L = q;
    const x = L.x + 0.01, z = L.z + 0.01;
    const y = Math.min(Math.max((Math.max(L.y0, -1e8) + L.y1) / 2, E.playerMinY(x, z) + b.hh + 0.02), L.y1 + b.hh - 0.05);
    P.x = x; P.z = z; P.y = y; P.vx = P.vy = P.vz = 0;
    await sleep(260);
    let pen = 0;
    for (const q of Ls) {
      if (P.y - b.hh >= q.y1 + 0.01 || P.y + b.hh <= q.y0) continue;
      pen = Math.max(pen, -lGap(q, P.x, P.z, b.rb));
    }
    if (P.y - b.hh >= Ls[Ls.length - 1].y1 - 0.01) pen = 0;
    return { label, pen: +Math.max(0, pen).toFixed(2), moved: +Math.hypot(P.x - x, P.z - z).toFixed(2) };
  };
  const dashRun = async (rk, ang, holdMs) => {
    const b = body(); P.invuln = 1e9; P.xp = 0;
    let startD = rk.maxR + 0.46 * P.len + 2.4;   // stk1：起距按 0.46L 余量（同 freeStart）
    let sx = rk.cx + Math.cos(ang) * startD, sz = rk.cz + Math.sin(ang) * startD;
    let gy = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.5, E.playerMinY(sx, sz) + 0.05);
    for (let t = 0; t < 40 && !capsuleClear(sx, sz, gy, b.hh, -Math.cos(ang), -Math.sin(ang), b.rb); t++) {
      startD += 0.5; sx = rk.cx + Math.cos(ang) * startD; sz = rk.cz + Math.sin(ang) * startD;
      gy = Math.max(rk.y0 + (rk.y1 - rk.y0) * 0.5, E.playerMinY(sx, sz) + 0.05);
    }
    P.x = sx; P.z = sz; P.y = gy;
    P.vx = P.vy = P.vz = 0; P.yaw = Math.atan2(-(rk.cz - P.z), rk.cx - P.x);
    P.stamina = P.maxStamina; P.dashCd = 0; P.dashT = 0;
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    await sleep(320);   // stk1：同上
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW' }));
    const t0 = performance.now(), sub0 = (window.__solSub ? window.__solSub.n : 0);
    let maxPen = 0, maxAabb = 0, dashed = 0, maxSp = 0, n = 0;
    while (performance.now() - t0 < holdMs) {
      for (const o of E.fishSys.list.slice()) if (o !== P.f && Math.hypot(o.x - P.x, o.z - P.z) < 35) E.fishSys.remove(o);   // stk1：防撞石途中进食 chomp/grow 拉伸渲染 root，见 swim()
      P.chomp = 0; P.grow = 0;
      if (P.dashCd <= 0 && dashed < 2) { P.stamina = P.maxStamina; E.dash(); dashed++; }
      if (P.dashCd <= 0 && dashed < 2) { P.stamina = P.maxStamina; E.dash(); dashed++; }
      await sleep(40);
      const m = measure(rk, P.x, P.y, P.z, b.rb, b.hh);
      if (m.pen > maxPen) maxPen = m.pen; if (m.aabbPen > maxAabb) maxAabb = m.aabbPen;
      maxSp = Math.max(maxSp, Math.hypot(P.vx, P.vy, P.vz)); n++;
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
    return { maxPen: +maxPen.toFixed(2), aabb: +maxAabb.toFixed(2), dashed, maxSp: +maxSp.toFixed(1), n, subSteps: (window.__solSub ? window.__solSub.n : 0) - sub0 };
  };
  await runStage([...pick('core', 1), ...pick('wreck', 1)], [0, 2.0944], 1400, 's0');
  // ---------- v5.10 手机：每类抽 1 块实测（flora / glb rock_a|b）+ 传送推出 + stage0 dash ----------
  {
    const ex = R.extra || {}, clsRuns = [];
    if (ex.floraRk) for (const a of [0, 3.1416]) { P.invuln = 1e9; P.xp = 0; clsRuns.push({ cls: 'flora', kind: ex.floraRk.kind, sc: ex.floraRk.sc, dir: a, ...(await swim(ex.floraRk, a, 800)) }); }
    if (ex.coralRk) for (const a of [0, 2.0944]) { P.invuln = 1e9; P.xp = 0; clsRuns.push({ cls: 'coral', kind: ex.coralRk.kind, sc: ex.coralRk.sc, dir: a, ...(await swim(ex.coralRk, a, 900)) }); }
    out.classRuns = clsRuns;
    out.push0 = [await pushOutTest('live', (rocks[pick('core', 1)[0]] || {}).solid), await pushOutTest('coral', ex.coralSolid), await pushOutTest('flora', ex.floraSolid)];
    // v6.1 手机：硬质珊瑚 unlocked 区样本 1 向直游 + 推心 + dash
    const hardAll = ex.hardU || [];
    const gh0 = hardAll.find(h => h.cls === 'glbcoral' && h.kind === 'glb_brain') || hardAll[0];
    const fh0 = hardAll.find(h => h.cls === 'floracoral' && h.kind === 'flora_table') || hardAll[0];
    out.push0.push(await pushOutTest('glbcoral', gh0 && gh0.solid), await pushOutTest('floracoral', fh0 && fh0.solid));
    await hardSwim(hardAll, 1, 800, 's0');
    const i0 = pick('core', 1)[0];
    out.dash = [{ stage: P.stage, on: 'live', kind: rocks[i0].kind, ang: 0, ...(await dashRun(rocks[i0], 0, 1300)) }];
    if (ex.coralRk) out.dash.push({ stage: P.stage, on: 'coral', kind: ex.coralRk.kind, ang: 0.7, ...(await dashRun(ex.coralRk, 0.7, 1300)) });
    if (gh0) out.dash.push({ stage: P.stage, on: 'glb-coral', kind: gh0.kind, ang: 0.7, ...(await dashRun(gh0, 0.7, 1200)) });
  }
  P.xp = 0;
  while (P.stage < 14) { E.evolve(); await sleep(60); }
  await runStage([...pick('core', 1), ...pick('garden', 1)], [0], 1600, 's14');
  {
    // v6.1 stage14 手机：7 类硬质珊瑚样本各 1 向直游（含鼻/尾端点采样）
    const hh = (R.extra.hard || []).concat(R.extra.hardU || []);
    await hardSwim(hh, 1, 2800, 's14');   // stk1：同上
    const i0 = pick('core', 1)[0];
    out.dash.push({ stage: P.stage, on: 'live', kind: rocks[i0].kind, ang: 2.0944, ...(await dashRun(rocks[i0], 2.0944, 1500)) });
    const hD = (R.extra.hardU || [])[0];
    if (hD) out.dash.push({ stage: P.stage, on: 'glb-coral', kind: hD.kind, ang: 0.7, ...(await dashRun(hD, 0.7, 1300)) });
  }
  {
    let n = 0, ok = 0, hc = 0, hcOk = 0;
    E.scene.traverse(o => {
      if (o.userData && (o.userData.envGlb === 'rock_a' || o.userData.envGlb === 'rock_b')) {
        n++;
        const p = o.position;
        for (const s of E.solids) if (Math.abs(s.x - p.x) < 0.6 && Math.abs(s.z - p.z) < 0.6 && s.layers && s.layers.length) { ok++; break; }
      } else if (o.userData && (o.userData.envGlb === 'brain' || o.userData.envGlb === 'table' || o.userData.envGlb === 'staghorn')) {
        hc++;
        const p = o.position;
        for (const s of E.solids) if (Math.abs(s.x - p.x) < 0.6 && Math.abs(s.z - p.z) < 0.6 && s.layers && s.layers.length) { hcOk++; break; }
      }
    });
    out.glbRocks = { n, withLayers: ok };
    out.glbCorals = { n: hc, withLayers: hcOk };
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



C4_FUZZ_JS = r"""(async () => {
  const E = window.__evo, P = E.player, Z = window.__zones, cfg = window.__c4cfg || {};
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp;
  const out = { errors: [], sand: {}, floating: {}, fuzz: {}, lunge: [] };
  const rnd = (() => { let a = (cfg.seed || 20261222) | 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
  // ---------- 1) 渲染沙地网格基准：env.seabedY 必须等于真实沙面（射线对网格） ----------
  let sand = null;
  E.scene.traverse(o => {
    if (sand || !o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    if (o.parent && o.parent.name === 'reefwater') return;
    if (o.geometry.attributes.position.count < 3000) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (bb.max.y < 0 && bb.max.x - bb.min.x > 300 && bb.max.z - bb.min.z > 200) sand = o;
  });
  const sb = (x, z) => E.env.seabedY(x, z);
  {
    const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    let maxd = 0, n = 0;
    for (let i = 0; i < 60; i++) {
      const x = ((i * 37.7) % 320) - 160, z = ((i * 53.1) % 230) - 115;
      rc.set(new THREE.Vector3(x, 20, z), down);
      const h = rc.intersectObject(sand, false);
      if (!h.length) continue;
      const d = Math.abs(sb(x, z) - h[0].point.y); if (d > maxd) maxd = d; n++;
    }
    out.sand = { n: n, maxDiff: +maxd.toFixed(4), hasSampler: typeof window.__sandY === 'function' };
  }
  // ---------- 2) 珊瑚/海草/海带实例贴地审计（zones glb 珊瑚 + flora 全部 InstancedMesh + 前景环带） ----------
  {
    const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
    let total = 0, floatN = 0; const by = {}, list = [];
    const add = (o, kind, cls) => {
      const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox(); const bb = geo.boundingBox;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, _m);
        if (Math.max(Math.abs(_m.elements[0]), Math.abs(_m.elements[5]), Math.abs(_m.elements[10])) < 0.05) continue;
        _m.decompose(_p, _q, _s);
        let y0 = 1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let k = 0; k < 8; k++) {
          _v.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(_m);
          if (_v.y < y0) y0 = _v.y; if (_v.x < x0) x0 = _v.x; if (_v.x > x1) x1 = _v.x; if (_v.z < z0) z0 = _v.z; if (_v.z > z1) z1 = _v.z;
        }
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, gap = +(y0 - sb(cx, cz)).toFixed(3);
        total++; const kk = cls + ':' + kind; by[kk] = (by[kk] || 0) + 1;
        if (gap > 0.05) { floatN++; if (list.length < 12) list.push({ kind: kind, cls: cls, zone: o.userData && o.userData.zone, x: +cx.toFixed(1), z: +cz.toFixed(1), gap: gap }); }
      }
    };
    E.scene.traverse(o => {
      const mn = (o.material && o.material.name) || '';
      if (o.isInstancedMesh && mn === 'flora_kelp') add(o, 'kelp', 'flora');
      else if (o.isInstancedMesh && /^flora_coral_/.test(mn)) add(o, mn.slice(12), 'flora');
      else if (o.userData && (o.userData.envGlb === 'staghorn' || o.userData.envGlb === 'brain' || o.userData.envGlb === 'seafan' || o.userData.envGlb === 'table') && !o.isInstancedMesh) {
        o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o);
        const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, gap = +(bb.min.y - sb(cx, cz)).toFixed(3);
        const kk = 'glb:' + o.userData.envGlb; total++; by[kk] = (by[kk] || 0) + 1;
        if (gap > 0.05) { floatN++; if (list.length < 12) list.push({ kind: o.userData.envGlb, cls: 'glb', zone: o.userData.zone, x: +cx.toFixed(1), z: +cz.toFixed(1), gap: gap }); }
      }
    });
    out.floating = { total: total, float: floatN, by: by, list: list };
  }
  // ---------- 3) 探索式 fuzz：随机传送 5 区（离石 3~10m）+ 随机操作（含升降/转向/冲刺/r7 咬合）+ 每帧精确穿透 ----------
  const solids = E.solids;
  const layersOf = (s) => (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
  // fixqa B-03：层支撑凸多边形（16 边 hs）有符号间隙（<0=穿透）；无 hs 回退圆
  const _HG = (() => { const C = [], S = []; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; C.push(Math.cos(a)); S.push(Math.sin(a)); } return { C: C, S: S }; })();
  const lGap = (L, px, pz, rad) => {
    const dx = px - L.x, dz = pz - L.z;
    if (L.hs) {
      const rr = L.r + rad, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) return Math.sqrt(d2) - rr;   // 包络圆外快速排除（多数调用）
      let b = -1e9; for (let k = 0; k < 16; k++) { const d = dx * _HG.C[k] + dz * _HG.S[k] - L.hs[k]; if (d > b) b = d; }
      return b - rad;
    }
    return Math.sqrt(dx * dx + dz * dz) - L.r - rad;
  };
  const solidPen = (x, y, z, rb, hh) => {
    let mp = 0, who = null;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (Math.abs(s.x - x) > rb + (s.r || 0) + 6 || Math.abs(s.z - z) > rb + (s.r || 0) + 6) continue;
      const Ls = layersOf(s);
      for (let k = 0; k < Ls.length; k++) {
        const L = Ls[k]; if (y - hh >= L.y1 || y + hh <= L.y0) continue;
        const p = -lGap(L, x, z, rb);
        if (p > mp) { mp = p; who = { i: i, hard: s.hardCoral || s.hardFlora || (s.layers && s.layers.length ? 'layers' : 'cyl'), x: +L.x.toFixed(1), z: +L.z.toFixed(1), r: +L.r.toFixed(2) }; }
      }
    }
    return { pen: mp, who: who };
  };
  const bodyDims = () => {
    const f = P.f, sc = (f && f.scale) || 1;
    const H = (f && f.parts && f.parts.H) ? f.parts.H * sc : P.len * 0.4;
    const Lloc = (f && f.parts && f.parts.len) ? f.parts.len : ((f && f.len) || P.len / sc);
    return { rb: P.len * 0.30, hh: H * 0.5, Lloc: Lloc };   // stk1：0.30L 横向半径（原 0.46L 大球）
  };
  const _tv = new THREE.Vector3();
  const tipPen = (d) => {
    const f = P.f; let mp = 0, who = null;
    // root 渲染鼻/尾（含 r7 lunge root 偏移）
    if (f && f.root) {
      const tr = 0.12 * P.len;
      for (const sx of [1, -1]) {
        _tv.set(sx * 0.5 * d.Lloc, 0, 0); f.root.localToWorld(_tv);
        const q = solidPen(_tv.x, _tv.y, _tv.z, tr, tr); if (q.pen > mp) { mp = q.pen; who = q.who; }
      }
      const bu = (f.glb && f.glb.wave && f.glb.wave.bite) ? f.glb.wave.bite.value.x : 0;
      if (Math.abs(bu) > 1e-3) {
        const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(f.root.quaternion);
        const ext = 0.5 * P.len + 0.15 * bu * P.len;   // 着色器头拉伸 ≤0.15·bu·L
        const q = solidPen(f.root.position.x + ax.x * ext, f.root.position.y + ax.y * ext, f.root.position.z + ax.z * ext, tr, tr);
        if (q.pen > mp) { mp = q.pen; who = q.who; }
      }
    }
    return { pen: mp, who: who };
  };
  const solidDist2D = (s, x, z) => { let b = 1e9; for (const L of layersOf(s)) { const d = Math.hypot(x - L.x, z - L.z) - L.r; if (d < b) b = d; } return b; };
  function pickPoint(zn) {
    for (let t = 0; t < 300; t++) {
      const a = rnd() * 6.2832, dd = Math.sqrt(rnd()) * zn.r * 0.95;
      const x = zn.x + Math.cos(a) * dd, z = zn.z + Math.sin(a) * dd;
      if (Math.abs(x) > E.WORLD.halfW - 3 || Math.abs(z) > E.WORLD.halfD - 3) continue;
      let dmin = 1e9;
      for (let i = 0; i < solids.length; i++) { const s = solids[i]; if (Math.abs(s.x - x) > 40 || Math.abs(s.z - z) > 40) continue; const q = solidDist2D(s, x, z); if (q < dmin) dmin = q; }
      if (dmin >= 3 && dmin <= 10) return { x: x, z: z };
    }
    return null;
  }
  const KEYS = ['w', 's', 'a', 'd', 'q', 'e'], held = {};
  const dispatch = (k, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, code: k === ' ' ? 'Space' : 'Key' + k.toUpperCase(), bubbles: true }));
  const releaseAll = () => { for (const k of KEYS) if (held[k]) { dispatch(k, false); held[k] = false; } };
  const clearNearFish = () => { try { const list = E.fishSys.list.slice(); for (const f of list) { if (f === P.f) continue; if (Math.hypot(f.x - P.x, f.z - P.z) < 70) E.fishSys.remove(f); } } catch (e) {} };
  {
    const zones = Z.zones, stages = cfg.stages || [0, 14, 20, 26], zlist = cfg.zones || [0, 1, 2, 3, 4], holdMs = cfg.holdMs || 900;
    const events = []; let pts = 0, maxPen = 0, frames = 0, curStage = -1;
    for (const st of stages) {
      while (P.stage < st) { E.evolve(); await sleep(30); }
      curStage = P.stage;
      for (const zi of zlist) {
        const zn = zones[zi], pt = pickPoint(zn); if (!pt) continue;
        P.xp = 0; clearNearFish();
        P.x = pt.x; P.z = pt.z;
        const floor = E.playerMinY(P.x, P.z);
        P.y = Math.min(E.WORLD.yMax - 2, floor + 0.1 + rnd() * 8);
        P.vx = P.vy = P.vz = 0; P.yaw = rnd() * 6.2832; P.stamina = 100; P.dashT = 0; P.dashCd = 0; P.invuln = 1e9; P.hp = P.maxHp; P.tilt = 0;
        await new Promise(r => requestAnimationFrame(r));
        pts++;
        let pMax = 0, nf = 0, nextKeyT = 0, keyInt = 200 + rnd() * 280, bad = 0;
        const t0 = performance.now();
        let done = false;
        const step = () => {
          if (performance.now() - t0 >= holdMs) { done = true; return; }
          const d = bodyDims();
          const cp = solidPen(P.x, P.y, P.z, d.rb, d.hh), tp = tipPen(d);
          const tot = Math.max(cp.pen, tp.pen);
          nf++; frames++;
          if (tot > pMax) pMax = tot;
          if (tot > 0.02) {
            bad++;
            if (events.length < 30) events.push({ zone: zi, stage: curStage, t: Math.round(performance.now() - t0), x: +P.x.toFixed(1), y: +P.y.toFixed(1), z: +P.z.toFixed(1), body: +cp.pen.toFixed(2), tip: +tp.pen.toFixed(2), who: cp.who || tp.who, keys: Object.keys(held).filter(k => held[k]).join('') });
          }
          const tn = performance.now() - t0;
          if (tn >= nextKeyT) {
            nextKeyT = tn + keyInt; keyInt = 170 + rnd() * 320;
            releaseAll();
            const r = rnd();
            if (r < 0.74) held.w = true;
            if (r > 0.9) held.s = true;
            if (rnd() < 0.42) { if (rnd() < 0.5) held.q = true; else held.e = true; }
            if (rnd() < 0.38) { if (rnd() < 0.5) held.a = true; else held.d = true; }
            for (const k of KEYS) if (held[k]) dispatch(k, true);
            if (rnd() < 0.16) { P.stamina = 100; if (P.dashCd <= 0) { dispatch(' ', true); setTimeout(() => dispatch(' ', false), 40); } }
            if (P.f && rnd() < 0.45) P.f._biteT = 0.66;     // r7 四阶段咬合（预备→lunge→咀嚼→吞下）
            P.invuln = 1e9; P.xp = 0; P.hp = P.maxHp;
            if (rnd() < 0.2) clearNearFish();
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        while (!done) await sleep(25);
        releaseAll();
        if (pMax > maxPen) maxPen = pMax;
        out.fuzz = { points: pts, frames: frames, maxPen: +maxPen.toFixed(3), badPoints: out.fuzz.badPoints || 0, events: events };
        if (bad) out.fuzz.badPoints = (out.fuzz.badPoints || 0) + 1;
      }
    }
    out.fuzz.points = pts; out.fuzz.frames = frames; out.fuzz.maxPen = +maxPen.toFixed(3); out.fuzz.events = events;
  }
  // ---------- 4) r7 lunge 定点测试：大鱼贴石前扑（uBite.x 前伸 ≤0.16L + 着色器头拉伸 ≤0.15L 不得入石） ----------
  {
    const cands = [];
    for (const s of solids) for (const L of layersOf(s)) {
      if (L.r >= 1.0 && (L.y1 - L.y0) >= 1.5 && Math.hypot(L.x, L.z) < 80) cands.push({ s: s, L: L, area: L.r * (L.y1 - L.y0) });
    }
    cands.sort((a, b) => b.area - a.area);
    for (const st of (cfg.lungeStages || [14, 26])) {
      while (P.stage < st) { E.evolve(); await sleep(30); }
      P.xp = 0; P.invuln = 1e9; P.hp = P.maxHp;
      const d = bodyDims(); let rec = null;
      for (const c of cands.slice(0, 14)) {
        const L = c.L;
        for (const ang of [0, 1.57, 3.14, 4.71, 0.8, 2.4, 3.9, 5.5]) {
          const sx = L.x + Math.cos(ang) * (L.r + d.rb + 0.12), sz = L.z + Math.sin(ang) * (L.r + d.rb + 0.12);
          if (Math.abs(sx) > E.WORLD.halfW - 3 || Math.abs(sz) > E.WORLD.halfD - 3) continue;
          const y = Math.max(E.playerMinY(sx, sz), (L.y0 + L.y1) * 0.5);
          if (solidPen(sx, y, sz, d.rb, d.hh).pen > 0.01) continue;
          P.x = sx; P.y = y; P.z = sz; P.vx = P.vy = P.vz = 0;
          P.yaw = Math.atan2(-(L.z - sz), L.x - sx);
          clearNearFish(); releaseAll(); dispatch('w', true);
          await new Promise(r => requestAnimationFrame(r));
          let maxTip = 0, maxBody = 0; const t0 = performance.now();
          if (P.f) P.f._biteT = 0.66;
          while (performance.now() - t0 < 900) {
            if (performance.now() - t0 > 470 && P.f) P.f._biteT = Math.max(P.f._biteT || 0, 0.4);
            await new Promise(r => requestAnimationFrame(r));
            const dd = bodyDims();
            const tp = tipPen(dd).pen, bp = solidPen(P.x, P.y, P.z, dd.rb, dd.hh).pen;
            if (tp > maxTip) maxTip = tp; if (bp > maxBody) maxBody = bp;
          }
          releaseAll();
          rec = { stage: P.stage, len: +P.len.toFixed(2), rb: +d.rb.toFixed(2), hh: +d.hh.toFixed(2), maxTip: +maxTip.toFixed(3), maxBody: +maxBody.toFixed(3), layerR: +L.r.toFixed(2) };
          break;
        }
        if (rec) break;
      }
      out.lunge.push(rec || { stage: P.stage, err: 'no-place' });
    }
  }
  out.errors = (window.__errs || []).slice(0, 6);
  return JSON.stringify(out);
})()"""


# --------------------------------------------------------------------------- v6.4 world fuzz + ground align probe
# 探索式 fuzz：5 区随机点（离石 3~10m）× 阶段 0/14/20/26 × 随机按键/升降/转向/冲刺/r7 咬合，每帧核对
#   鱼体中心球（0.46L / H/2）+ 渲染鼻/尾（root ±0.5L 含 lunge 偏移 + 着色器头拉伸 ≤0.15·uBite.x·L）对 zones.solids 多层圆柱穿透；
# 贴地审计：zones glb 珊瑚 + flora 全部 InstancedMesh（含前景环带）世界包围盒底 vs 真实渲染沙地高度（env.seabedY 采样器，
#   先用射线对沙地网格验证误差 <5mm）；另做 r7 lunge 贴石前扑定点测试（大鱼不得把鼻尖推进石/硬珊瑚）。


async def c4_fuzz(base_index, root_url):
    out = {"probe": "c4_fuzz", "errors": []}
    b = Browser(1280, 800, "c4-fuzz-desk")
    await b.start()
    try:
        await b.goto(base_index + "?q=high")
        out["boot"] = await _wait_boot(b)
        await asyncio.sleep(0.5)
        await b.ev("window.__c4cfg = " + json.dumps({"stages": [0, 14, 20, 26], "zones": [0, 1, 2, 3, 4], "holdMs": 800, "lungeStages": [26], "seed": 20261222}))
        r = await b.ev(C4_FUZZ_JS)
        out["desktop"] = r if isinstance(r, dict) else {"err": str(r)[:500]}
        if C4_TOOL_JS and isinstance(out["desktop"], dict) and not out["desktop"].get("err"):
            await b.ev("window.__fuzzCfg = " + json.dumps({"zones": [0, 1, 2, 3, 4], "stages": [0, 20], "perZone": 2, "holdMs": 600, "seed": 99}))
            v = await b.ev(C4_TOOL_JS)
            if isinstance(v, dict):
                out["desktop"]["vfuzz"] = {"points": v.get("pointsN"), "frames": sum((q.get("frames") or 0) for q in (v.get("points") or [])), "events": (v.get("events") or [])[:4], "maxPen": v.get("maxPen"), "tri": v.get("tri"), "errs": v.get("errs") or []}
            else:
                out["desktop"]["vfuzz"] = {"err": str(v)[:200]}
        out["errors"] += _errs(b)
    finally:
        await b.close()
    b2 = Browser(390, 844, "c4-fuzz-mob")
    await b2.start()
    try:
        await b2.goto(base_index + "?q=medium")
        out["m_boot"] = await _wait_boot(b2)
        await asyncio.sleep(0.5)
        await b2.ev("window.__c4cfg = " + json.dumps({"stages": [0, 20], "zones": [0, 1, 2, 3, 4], "holdMs": 650, "lungeStages": [20], "seed": 7}))
        r2 = await b2.ev(C4_FUZZ_JS)
        out["mobile"] = r2 if isinstance(r2, dict) else {"err": str(r2)[:500]}
        if C4_TOOL_JS and isinstance(out["mobile"], dict) and not out["mobile"].get("err"):
            await b2.ev("window.__fuzzCfg = " + json.dumps({"zones": [0, 1, 2, 3, 4], "stages": [0, 20], "perZone": 2, "holdMs": 500, "seed": 7}))
            v2 = await b2.ev(C4_TOOL_JS)
            if isinstance(v2, dict):
                out["mobile"]["vfuzz"] = {"points": v2.get("pointsN"), "frames": sum((q.get("frames") or 0) for q in (v2.get("points") or [])), "events": (v2.get("events") or [])[:4], "maxPen": v2.get("maxPen"), "tri": v2.get("tri"), "errs": v2.get("errs") or []}
            else:
                out["mobile"]["vfuzz"] = {"err": str(v2)[:200]}
        out["errors"] += ["[mobile] " + e for e in _errs(b2)]
    finally:
        await b2.close()
    return out

# --------------------------------------------------------------------------- c5 every-rock exhaustive
# 逐块全量（不抽样）：桌面 279 / 手机 145 块（视觉石头/硬珊瑚 262/128 + 沉船柱 17）：
#   · 每块一条全高保守圆柱（r = 世界顶点最大水平半径×1.03，底~顶）；
#   · 每块 × 阶段 0/8/14/20/26（手机 0/14）× 8 水平方向（常速+dash dt=0.05 子步）+ 俯冲 + 上浮 + 原地旋转×2；
#     用与 updatePlayer 同一套 resolveEntitySolids 同步扫掠，独立测量中心球/鼻尾端点对该块圆柱穿透（<=0.12m：16 边支撑凸包余量 2%×r+0.02m 与鼻尖窄缝残差；c6 真实网格探针容差不变）；
#   · 每块最接近石面的 3 个采样点对真实渲染三角网格 point-in-mesh（0 命中）；视觉顶点审计包住全部顶点（vBad=0）；
#   · 相机：每区 5 块大石背靠 + 360° 真实 rAF，相机不入任一圆柱、不低于沙面+0.3、屏幕中心射线不命中石内壁。


async def _c5_session(base_index, w, h, q, tag, cfg):
    if not C5_ROCK_JS:
        return {"boot": False, "res": {"err": "c5_every_rock_js.js missing"}, "errors": ["missing c5 js"]}
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base_index + "?q=" + q)
        boot = await _wait_boot(b)
        await asyncio.sleep(0.4)
        await b.ev("window.__c5cfg = " + json.dumps(cfg))
        r = await b.ev(C5_ROCK_JS)
        if not isinstance(r, dict):
            r = {"err": str(r)[:400]}
        return {"boot": boot, "res": r, "errors": _errs(b)}
    finally:
        await b.close()


async def c5_every_rock(base_index, root_url):
    out = {"probe": "c5_every_rock", "errors": []}
    cam_d = {"perZone": 5, "yawSteps": 16, "stages": [0, 8, 14, 20, 26]}
    cam_m = {"perZone": 5, "yawSteps": 16, "stages": [0, 14]}
    ds = await _c5_session(base_index, 1280, 800, "high", "c5-every-ds", {"sweep": True, "stages": [0, 8, 14, 20, 26], "tol": 0.20, "camera": None, "summary": True})
    dc = await _c5_session(base_index, 1280, 800, "high", "c5-every-dc", {"sweep": False, "camera": cam_d, "summary": True})
    ds["res"]["camera"] = (dc.get("res") or {}).get("camera")
    ds["errors"] = (ds.get("errors") or []) + (dc.get("errors") or [])
    out["desktop"] = ds
    ms = await _c5_session(base_index, 390, 844, "medium", "c5-every-ms", {"sweep": True, "stages": [0, 14], "tol": 0.20, "camera": None, "summary": True})
    mc = await _c5_session(base_index, 390, 844, "medium", "c5-every-mc", {"sweep": False, "camera": cam_m, "summary": True})
    ms["res"]["camera"] = (mc.get("res") or {}).get("camera")
    ms["errors"] = (ms.get("errors") or []) + (mc.get("errors") or [])
    out["mobile"] = ms
    out["errors"] = (ds.get("errors") or []) + (ms.get("errors") or [])
    return out


# --------------------------------------------------------------------------- stk1 neighbor-gap probe (WORLD-014)
# 相邻石头对之间「视觉缝够宽就必须能过、不卡、不穿石」：
#   · 石头类视觉块（活石 reef_rock_* / glb 礁石 rock_a,b / flora 中石；桌面 95 块 → 42 对 / 手机 46 块 → 8 对），
#     圆心距 < refR_i + refR_j + 2.5m（refR = 世界顶点最大水平半径×1.03，与构建版本无关）；
#   · 每对 × 阶段 0/14：玩家巡航高度 y 的竖直带内两块顶点最小水平间距 = 视觉缝宽 g；玩家直径 D = 0.6L（0.30L 横向半径）；
#     真窄 g<0.9D；应可过 g≥1.15D；把鱼放到带内最近顶点对中点（缝中间）朝 ±法向按住前进 3s（window.__c5Sweep 同一套解算）；
#     穿缝 = 越过缝线 ≥0.5L 且横向在 ±(g/2+0.15L)；卡死 = 任意 ≥0.4s 窗口位移 <0.5m；trapped = 没穿过且沿来路后退 0.8s 也退不出；
#     穿刺 = 真实视觉鱼体（parts.W/len）对两块 16 带视觉剖面穿透 >0.05m；clutter = 缝口/出口被第三方碰撞体（如 c6 远景剪影大圆柱）占住 → 不计。


async def _stk1_session(base_index, w, h, q, tag, cfg):
    if not STK1_JS:
        return {"boot": False, "res": {"err": "stk1_gap_js.js missing"}, "errors": ["missing stk1 js"]}
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base_index + "?q=" + q)
        boot = await _wait_boot(b)
        await asyncio.sleep(0.5)
        await b.ev("window.__stk1cfg = " + json.dumps(cfg))
        r = await b.ev(STK1_JS)
        if not isinstance(r, dict):
            r = {"err": str(r)[:400]}
        return {"boot": boot, "res": r, "errors": _errs(b)}
    finally:
        await b.close()


async def stk1_gap(base_index, root_url):
    out = {"probe": "stk1_gap", "errors": []}
    d = await _stk1_session(base_index, 1280, 800, "high", "stk1-gap-d", {"stages": [0, 14], "summary": True})
    m = await _stk1_session(base_index, 390, 844, "medium", "stk1-gap-m", {"stages": [0, 14], "summary": True})
    out["desktop"] = d
    out["mobile"] = m
    # fixqa B-03：把硬珊瑚（flora 硬质珊瑚 + glb staghorn/brain/table）也纳入邻石缝（corals=true）——桌面阶段 0 全量（672 对，~4s）：
    #   clutter 判定改为「整条鱼体胶囊在缝口及沿轴 ±0.6L/±1.2L 处对第三方碰撞体的穿透」（旧只查中心球 → 误报假堵）
    try:
        c = await _stk1_session(base_index, 1280, 800, "high", "stk1-gap-corals", {"stages": [0], "summary": True, "corals": True})
    except Exception as e:  # noqa: BLE001
        c = {"boot": False, "res": {"err": "corals session: " + repr(e)}, "errors": [repr(e)]}
    out["corals"] = c
    out["errors"] = (d.get("errors") or []) + (m.get("errors") or []) + (c.get("errors") or [])
    return out


# --------------------------------------------------------------------------- c6 real-mesh walk probe (WORLD-011)
# 以「真实渲染网格」为唯一真相，不用传送、不看 solids：
#   · 现实玩家操作：真实 KeyboardEvent（W/S/A/D/Q/E/空格）+ PointerEvent 按住拖拽（虚拟摇杆/转视角）把鱼游到 5 区各 1~8 个
#     石头/沉船/硬珊瑚附近点（各区按体积取最远间隔的大块；沉船按 3m 体素高点取 3 个 anchor），阶段 0/10/20（stage0 只到已解锁区），
#     到点后 holdMs 随机按键/冲刺/右键拖拽；全程每帧监视。
#   · 鱼体 12 采样点（真实 root.matrixWorld：中心/鼻尾 ±0.5L/背腹 ±0.5H/侧向 ±0.3L/斜向 4 点/背前 1 点）：
#     本帧上一位置连线穿越任一硬三角（segment-triangle）→ fish-cross；最近三角距离 ≤0.012m → fish-touch；
#     3 向射线奇偶（≥2 票）落在闭合块内 → fish-inside（沉船为非闭合结构，用 cross/touch 判据）。
#   · 相机：最近硬三角 <0.2m → cam-near/cam-surface；连续帧穿越三角 → cam-cross；奇偶在内 → cam-inside；低于真实沙面 <0.2m → cam-terrain*。
#   · 相机→玩家中心视线：硬三角首个交点或沙脊（env.seabedY=sandH 真实网格采样器）< 距离-0.08m → occl。
#   · 硬网格集合：dsfHard 标记的 envcoral（env 程序化硬珊瑚）/far（远景剪影石）/crystal（发光晶簇）连通分量 + zones 活石
#     + glb 礁石/硬珊瑚 + flora 硬珊瑚/小石 + wreckGlb 沉船（桌面 1196 块/402,559 三角；手机 595 块/200,479 三角）。
#     软体装饰（海葵/海胆/海星/藻斑/扇珊瑚/软珊瑚/海带/海草/发光海带/水母/鱼/水面/光柱/天空）全部跳过并在 skipped 里计数。


async def _c6_session(base_index, w, h, q, tag, cfg):
    if not C6_MESH_JS:
        return {"boot": False, "res": {"err": "c6_mesh_js.js missing"}, "errors": ["missing c6 js"]}
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base_index + "?q=" + q)
        boot = await _wait_boot(b)
        await asyncio.sleep(0.5)
        await b.ev("window.__c6cfg = " + json.dumps(cfg))
        r = await b.ev(C6_MESH_JS)
        if not isinstance(r, dict):
            r = {"err": str(r)[:400]}
        return {"boot": boot, "res": r, "errors": _errs(b)}
    finally:
        await b.close()


async def c6_mesh(base_index, root_url):
    out = {"probe": "c6_mesh", "errors": []}
    dc = {"perZone": 1, "holdMs": 1200, "stages": [0, 10, 20], "navTimeout": 35000, "seed": 20261223, "doFps": False, "parity": True, "label": "c6-fast-desktop"}
    out["desktop"] = await _c6_session(base_index, 1280, 800, "high", "c6-mesh-d", dc)
    mc = {"perZone": 1, "holdMs": 900, "stages": [0, 20], "navTimeout": 35000, "seed": 7, "doFps": False, "parity": True, "label": "c6-fast-mobile"}
    out["mobile"] = await _c6_session(base_index, 390, 844, "medium", "c6-mesh-m", mc)
    out["errors"] = (out["desktop"].get("errors") or []) + ["[mobile] " + e for e in (out["mobile"].get("errors") or [])]
    return out


# --------------------------------------------------------------------------- v6.7 leaderboard UI (LB-002 登录/面板 · LB-003 离线回退)
LB_API_OFFLINE = "http://127.0.0.1:59987/fish-evolve/api/leaderboard"   # 没人监听的端口：fetch 立刻连接失败

LB_DIAG_FN = r"""
  const __lbRects = (ids) => { const out = {}; for (const id of ids) { const e = document.getElementById(id); if (!e) continue;
      const cs = getComputedStyle(e), r = e.getBoundingClientRect();
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05 || r.width < 2 || r.height < 2) continue;
      out[id] = [+r.x.toFixed(1), +r.y.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)]; } return out; };
  const __lbOverlaps = (o) => { const k = Object.keys(o), res = [];
    for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) {
      const a = o[k[i]], b = o[k[j]], ea = document.getElementById(k[i]), eb = document.getElementById(k[j]);
      if (ea.contains(eb) || eb.contains(ea)) continue;
      const ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
      if (ox > 1 && oy > 1) res.push([k[i], k[j], +ox.toFixed(1), +oy.toFixed(1)]); }
    return res; };
  const __lbDiag = () => {
    const $ = (id) => document.getElementById(id), rows = [...document.querySelectorAll('#lb-body tr')];
    const panel = document.querySelector('.lb-panel').getBoundingClientRect(), sc = $('lb-scroll');
    const me = rows.find((r) => r.classList.contains('me'));
    const hud = __lbRects(['hud-tl', 'hud-tr', 'hud-me', 'hidden-tag', 'combo-tag', 'toast', 'hint', 'lock-info',
                           'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap']);
    return { visible: !$('lb').classList.contains('hidden'),
      tab: $('lb-tab-score').classList.contains('on') ? 'score' : ($('lb-tab-len').classList.contains('on') ? 'len' : '?'),
      rows: rows.length, first: rows[0] ? rows[0].textContent : '', last: rows.length ? rows[rows.length - 1].textContent : '',
      meRow: me ? me.textContent : '', meIndex: rows.indexOf(me), names: rows.map((r) => (r.children[1] ? r.children[1].textContent : '')),
      status: $('lb-status').textContent, meInfo: $('lb-me').textContent,
      panelInView: panel.x >= -0.5 && panel.y >= -0.5 && panel.right <= innerWidth + 0.5 && panel.bottom <= innerHeight + 0.5,
      scroll: { cw: sc.clientWidth, sw: sc.scrollWidth, ch: sc.clientHeight, sh: sc.scrollHeight },
      scrollW: document.documentElement.scrollWidth, vw: innerWidth, hud, overlaps: __lbOverlaps(hud),
      thead: [...document.querySelectorAll('#lb-table thead th')].map((t) => t.textContent).join('|') };
  };
"""

LB_STEP_A = r"""(async () => {
  const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const card = $('name-card'), pr = card.querySelector('.panel').getBoundingClientRect();
  out.card = { visible: !card.classList.contains('hidden'), title: $('name-title').textContent, ok: $('btn-name-ok').textContent,
    kicker: $('name-kicker').textContent, skip: !$('btn-name-skip').classList.contains('hidden'), randomBtn: !!$('btn-name-rand'),
    inView: pr.x >= -0.5 && pr.y >= -0.5 && pr.right <= innerWidth + 0.5 && pr.bottom <= innerHeight + 0.5,
    scrollW: document.documentElement.scrollWidth, vw: innerWidth, startBehind: !$('start').classList.contains('hidden') };
  // 空名 → 前端拒绝（卡片不关、不写 localStorage、有错误提示）
  $('name-input').value = '   '; $('name-input').dispatchEvent(new Event('input', { bubbles: true }));
  $('btn-name-ok').click(); await sleep(80);
  out.empty = { err: $('name-err').textContent, still: !card.classList.contains('hidden'), saved: !!localStorage.getItem('fish_evo.player.v1') };
  // 脏输入 <b>…</b>+零宽空格 → 清洗成纯文本再存
  $('name-input').value = '  <b>深海测试员#2026</b>\u200b  '; $('name-input').dispatchEvent(new Event('input', { bubbles: true }));
  out.count = $('name-count').textContent;
  $('btn-name-ok').click(); await sleep(250);
  const saved = JSON.parse(localStorage.getItem('fish_evo.player.v1') || 'null');
  out.saved = { id: saved && saved.id, name: saved && saved.name, ls: !!saved };
  out.hiddenAfter = card.classList.contains('hidden');
  out.hudPill = { show: $('hud-me').classList.contains('show'), nick: $('hud-nick').textContent, rank: $('hud-rank').textContent };
  return JSON.stringify(out);
})()"""

LB_STEP_B = LB_DIAG_FN + r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const st0 = E.lb.state();
  out.reload = { cardHidden: $('name-card').classList.contains('hidden'), name: st0.name, id: st0.id, hist: st0.hist, api: st0.api };
  // rls1：开始页排行榜入口（#btn-lb-start）可打开；关闭后仍在开始页
  $('btn-lb-start').click(); await sleep(750);
  out.startBoard = __lbDiag();
  $('lb-close').click(); await sleep(160);
  out.startBoardClosed = $('lb').classList.contains('hidden');
  out.startStill = !$('start').classList.contains('hidden');
  // 开始游戏（真实点按钮）
  $('btn-start').click(); await sleep(3300);
  out.started = E.game.started;
  const hudIds = ['hud-tl', 'hud-tr', 'hud-me', 'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap', 'toast', 'hint'];
  const hud = __lbRects(hudIds);
  out.hud = { show: $('hud-me').classList.contains('show'), nick: $('hud-nick').textContent, rank: $('hud-rank').textContent,
    btnLbInDom: !!$('btn-lb'), btnLbCount: document.querySelectorAll('#btn-lb').length,
    rects: hud, overlaps: __lbOverlaps(hud), scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight };
  // 点右上角昵称胶囊 → 改名卡（Esc 关闭）
  $('hud-me').click(); await sleep(180);
  out.rename = { open: !$('name-card').classList.contains('hidden'), title: $('name-title').textContent, ok: $('btn-name-ok').textContent,
    val: $('name-input').value, skipHidden: $('btn-name-skip').classList.contains('hidden') };
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(150);
  out.rename.closedByEsc = $('name-card').classList.contains('hidden');
  // 模拟结算：进化 2 次后设分 → showOver → 自动 POST
  E.player.eaten = 12; E.player.bestCombo = 5; E.evolve(); E.evolve(); await sleep(320);
  E.player.score = 4321; await sleep(160);
  const rec = E.lb.record(); E.showOver(); await sleep(1100);
  const op = document.querySelector('#over .panel').getBoundingClientRect();
  out.over = { visible: !$('over').classList.contains('hidden'), score: $('o-score').textContent, best: $('o-best').textContent,
    rank: $('o-rank').textContent, hist: E.lb.hist().length, hudRank: $('hud-rank').textContent, rec,
    inView: op.x >= -0.5 && op.y >= -0.5 && op.right <= innerWidth + 0.5 && op.bottom <= innerHeight + 0.5,
    scrollW: document.documentElement.scrollWidth, vw: innerWidth };
  // 结算面板 → 排行榜
  $('btn-lb-over').click(); await sleep(850);
  out.board = __lbDiag();
  $('lb-tab-len').click(); await sleep(260);
  out.lenTab = __lbDiag();
  $('lb-tab-score').click(); await sleep(200);
  out.scoreTab = __lbDiag();
  $('lb-refresh').click(); await sleep(800);
  out.refresh = __lbDiag();
  $('lb-close').click(); await sleep(150);
  out.closedX = $('lb').classList.contains('hidden');
  // rls1：游戏内不再有 #btn-lb；从结算面板入口（#btn-lb-over）重开排行榜
  out.overStill = !$('over').classList.contains('hidden');
  $('btn-lb-over').click(); await sleep(600);
  out.reopen = !$('lb').classList.contains('hidden');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(150);
  out.closedEsc = $('lb').classList.contains('hidden');
  out.state = E.lb.state();
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""

LB_OFFLINE_JS = LB_DIAG_FN + r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  out.playsCover = { text: $('cover-plays').textContent, hidden: $('cover-plays').classList.contains('hidden') };
  const card = $('name-card'), pr = card.querySelector('.panel').getBoundingClientRect();
  out.card = { visible: !card.classList.contains('hidden'),
    inView: pr.x >= -0.5 && pr.y >= -0.5 && pr.right <= innerWidth + 0.5 && pr.bottom <= innerHeight + 0.5 };
  $('name-input').value = '离线测试员#404'; $('name-input').dispatchEvent(new Event('input', { bubbles: true }));
  $('btn-name-ok').click(); await sleep(300);
  const saved = JSON.parse(localStorage.getItem('fish_evo.player.v1') || 'null');
  out.saved = { id: saved && saved.id, name: saved && saved.name };
  out.hiddenAfter = card.classList.contains('hidden');
  // 离线也要能开局（API 不可达不阻塞游玩）
  $('btn-start').click(); await sleep(3300);
  out.started = E.game.started;
  const hud = __lbRects(['hud-tl', 'hud-tr', 'hud-me', 'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap', 'toast', 'hint']);
  out.hud = { show: $('hud-me').classList.contains('show'), nick: $('hud-nick').textContent, rank: $('hud-rank').textContent,
    btnLbInDom: !!$('btn-lb'), btnLbCount: document.querySelectorAll('#btn-lb').length,
    off: $('hud-me').classList.contains('off'), rects: hud, overlaps: __lbOverlaps(hud), scrollW: document.documentElement.scrollWidth, vw: innerWidth };
  E.player.eaten = 5; E.player.bestCombo = 3; E.evolve(); await sleep(320);
  for (const f of E.fishSys.list.slice()) if (f !== E.player.f) E.fishSys.remove(f);   // 静默：避免 160ms 内误吞鱼改变分数（与 f1/gp 探针同一约定）
  E.game.spawnT = 1e9; E.game.predT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9;
  E.player.score = 2468; await sleep(160);
  const rec = E.lb.record(); E.showOver(); await sleep(1300);
  out.over = { visible: !$('over').classList.contains('hidden'), score: $('o-score').textContent, best: $('o-best').textContent,
    rank: $('o-rank').textContent, offlineClass: $('o-rank').classList.contains('offline'), hist: E.lb.hist().length, rec,
    inView: (() => { const r = document.querySelector('#over .panel').getBoundingClientRect(); return r.x >= -0.5 && r.y >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; })() };
  out.afterOver = E.lb.state();
  // rls1：游戏内无 #btn-lb；从结算面板 🏆 排行榜入口 → 离线本机榜
  $('btn-lb-over').click(); await sleep(800);
  out.board = __lbDiag();
  out.playsBoard = { text: $('lb-plays').textContent, hidden: $('lb-plays').classList.contains('hidden') };
  $('lb-tab-len').click(); await sleep(250);
  out.lenTab = __lbDiag();
  $('lb-close').click(); await sleep(120);
  out.closedX = $('lb').classList.contains('hidden');
  out.state = E.lb.state();
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""


# --------------------------------------------------------------------------- v7.1 游玩人次（LB-004）
LB_PLAYS_A = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const ov = (a, b) => { const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return (x > 1 && y > 1) ? [+x.toFixed(1), +y.toFixed(1)] : null; };
  const cp = $('cover-plays');
  const scanCover = () => { const r = cp.getBoundingClientRect(), ver = document.querySelector('.cover-ver');
    return { text: cp.textContent, hidden: cp.classList.contains('hidden'), display: getComputedStyle(cp).display,
      rect: [+r.x.toFixed(1), +r.y.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)],
      inView: r.x >= -0.5 && r.y >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      overlapCta: ov(r, document.querySelector('.cover-cta').getBoundingClientRect()),
      overlapTips: ov(r, document.querySelector('.cover-tips').getBoundingClientRect()),
      overlapVer: getComputedStyle(ver).display === 'none' ? null : ov(r, ver.getBoundingClientRect()),
      overlapStartBtn: ov(r, $('btn-start').getBoundingClientRect()),
      scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight }; };
  // ① 开始页加载后（登记卡背后）底部已显示人次一行
  out.cover = scanCover();
  out.state0 = E.lb.plays();
  out.playsApi = E.lb.playsApi();
  out.coverPlaysId = !!cp;
  // ② 登记昵称（触发一次 lbRefresh：GET 榜 + GET 人次）
  const card = $('name-card');
  $('name-input').value = '人次测试员#71'; $('name-input').dispatchEvent(new Event('input', { bubbles: true }));
  $('btn-name-ok').click(); await sleep(600);
  const saved = JSON.parse(localStorage.getItem('fish_evo.player.v1') || 'null');
  out.reg = { cardHidden: card.classList.contains('hidden'), id: saved && saved.id, name: saved && saved.name,
    cover: scanCover(), state: E.lb.plays(), started: E.game.started };
  // ③ 点开始（真实开局）→ 静默 POST 1 次人次；本地数字随之 +1（plays/today/players）
  $('btn-start').click(); await sleep(1600);
  out.afterStart = { started: E.game.started, state: E.lb.plays(), startHidden: $('start').classList.contains('hidden') };
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""

LB_PLAYS_B = LB_DIAG_FN + r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const ov = (a, b) => { const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return (x > 1 && y > 1) ? [+x.toFixed(1), +y.toFixed(1)] : null; };
  // 模拟结算 → 结算面板 → 排行榜（头部应显示同一行人次）
  E.player.eaten = 6; E.player.bestCombo = 4; E.evolve(); await sleep(320);
  E.player.score = 3210; await sleep(160);
  E.showOver(); await sleep(1100);
  $('btn-lb-over').click(); await sleep(1000);
  const scanBoard = () => { const el = $('lb-plays'), r = el.getBoundingClientRect(), pn = document.querySelector('.lb-panel').getBoundingClientRect();
    return { text: el.textContent, hidden: el.classList.contains('hidden'), display: getComputedStyle(el).display,
      rect: [+r.x.toFixed(1), +r.y.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)],
      inPanel: r.x >= pn.x - 0.5 && r.y >= pn.y - 0.5 && r.right <= pn.right + 0.5 && r.bottom <= pn.bottom + 0.5,
      overlapHead: ov(r, document.querySelector('.lb-head').getBoundingClientRect()),
      overlapTabs: ov(r, document.querySelector('.lb-tabs').getBoundingClientRect()),
      overlapMeta: ov(r, document.querySelector('.lb-meta').getBoundingClientRect()),
      panelInView: pn.x >= -0.5 && pn.y >= -0.5 && pn.right <= innerWidth + 0.5 && pn.bottom <= innerHeight + 0.5,
      scrollW: document.documentElement.scrollWidth, vw: innerWidth }; };
  out.board = scanBoard();
  out.diag = __lbDiag();
  out.stateBoard = E.lb.plays();
  // ④ 刷新按钮：同时刷新排行榜与人次（mock 端 play_gets 再 +1）
  $('lb-refresh').click(); await sleep(1000);
  out.afterRefresh = { plays: scanBoard(), state: E.lb.plays(), rows: document.querySelectorAll('#lb-body tr').length };
  $('lb-close').click(); await sleep(200);
  out.closed = $('lb').classList.contains('hidden');
  // ⑤ 「再来一次」也是真正开始一局 → 再 POST 1 次（同 id：后端幂等，不重复计数）
  $('btn-again').click(); await sleep(1600);
  out.again = { started: E.game.started, overHidden: $('over').classList.contains('hidden'), state: E.lb.plays() };
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""


LB_MERGE_JS = LB_DIAG_FN + r"""(async () => {
  // LB-005：mock 以「旧后端」模式原样返回同名多条（含大小写/空白变体）→ 前端防御性归并：同名只留最高分一条
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  out.state0 = E.lb.state();
  $('btn-lb-start').click(); await sleep(900);
  out.board = __lbDiag();
  out.rows = [...document.querySelectorAll('#lb-body tr')].map((r) => [...r.children].map((td) => td.textContent));
  out.meCount = document.querySelectorAll('#lb-body tr.me').length;
  $('lb-tab-len').click(); await sleep(300);
  out.lenTab = __lbDiag();
  out.lenRows = [...document.querySelectorAll('#lb-body tr')].map((r) => [...r.children].map((td) => td.textContent));
  out.lenMeCount = document.querySelectorAll('#lb-body tr.me').length;
  $('lb-close').click(); await sleep(150);
  out.stateAfter = E.lb.state();
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""


async def lb_ui(base_index, root_url):
    """LB-002 / LB-003 / LB-004：mock 排行榜 + 人次 API + 真实页面，验证首次登记→昵称→开局→结算 POST→排行榜（得分/体长/刷新/关闭/改名）
    以及 API 不可达时的离线回退（本机榜 + “离线”标注 + 零报错）。桌面 1280×800 与手机 390×844 各跑一轮。"""
    import urllib.parse
    from lb_mock import LbMock

    out = {"probe": "lb_ui", "login": {}, "offline": {}, "plays": {}, "merge": {}, "errors": []}
    for dev, w, h in (("desktop", 1280, 800), ("mobile", 390, 844)):
        mock = LbMock(seed=True)
        mock.start()
        b = Browser(w, h, f"lb2-login-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            url = base_index + "?q=high&lb=" + urllib.parse.quote(mock.url, safe="")
            await b.goto(url)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["a"] = await b.ev(LB_STEP_A)
            # 刷新页面：已登记则不再弹卡（localStorage 记住）
            await b.goto(url)
            rec["boot2"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["getsBeforeB"] = sum(1 for m, p in mock.requests if m == "GET")
            rec["b"] = await b.ev(LB_STEP_B)
            rec["getsAfterB"] = sum(1 for m, p in mock.requests if m == "GET")
            rec["getsWithId"] = sum(1 for m, p in mock.requests if m == "GET" and "id=" in p)
            rec["options"] = sum(1 for m, p in mock.requests if m == "OPTIONS")
            rec["posts"] = [p["body"] for p in mock.posts]
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
            mock.stop()
        out["login"][dev] = rec
        if rec.get("errors"):
            out["errors"] += [f"login/{dev}: {x}" for x in rec["errors"][:4]]

    for dev, w, h in (("mobile", 390, 844), ("desktop", 1280, 800)):
        b = Browser(w, h, f"lb3-offline-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            url = base_index + "?q=high&lb=" + urllib.parse.quote(LB_API_OFFLINE, safe="")
            await b.goto(url)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["res"] = await b.ev(LB_OFFLINE_JS)
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        out["offline"][dev] = rec
        if rec.get("errors"):
            out["errors"] += [f"offline/{dev}: {x}" for x in rec["errors"][:4]]

    # LB-004：游玩人次（开始页底部一行 + 开局 POST + 排行榜头部 + 刷新 + 再来一次）
    for dev, w, h in (("desktop", 1280, 800), ("mobile", 390, 844)):
        mock = LbMock(seed=True)
        mock.start()
        b = Browser(w, h, f"lb4-plays-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            url = base_index + "?q=high&lb=" + urllib.parse.quote(mock.url, safe="")
            await b.goto(url)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["playGetsAtLoad"] = mock.play_gets
            rec["a"] = await b.ev(LB_PLAYS_A)
            rec["playGetsBeforeB"] = mock.play_gets
            rec["b"] = await b.ev(LB_PLAYS_B)
            rec["playGetsAfterB"] = mock.play_gets
            rec["playPosts"] = [p["body"] for p in mock.play_posts]
            rec["mockPlays"] = dict(mock.plays)
            rec["mockPlaysUrl"] = mock.plays_url
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
            mock.stop()
        out["plays"][dev] = rec
        if rec.get("errors"):
            out["errors"] += [f"plays/{dev}: {x}" for x in rec["errors"][:4]]

    # LB-005：前端防御性归并（旧后端原样返回同名多条 → 榜上同名只留最高分一条；高亮仍按 id；榜位按归并后）
    for dev, w, h in (("desktop", 1280, 800), ("mobile", 390, 844)):
        mock = LbMock(seed=True, merge_names=False)      # 旧后端：只按 id 去重，GET 原样返回同名多条
        mock.entries.extend([
            # 与 seed「深海旅人#0412」同昵称（带多余空白）、分更低 → 应被归并丢弃
            {"id": "legacy-dup1", "name": "  深海旅人#0412  ", "score": 9000, "stage": 3, "stageName": "阶段2 · 中型鱼",
             "fish": "蓝唐王鱼", "len": 5.0, "bestCombo": 4, "ts": 1797900011},
            # 与 seed「珊瑚游侠#7788」同昵称、分更高（20,000 > 18,240）→ 应保留这条，且它正是本机玩家（高亮按 id）
            {"id": "legacy-dup2", "name": "珊瑚游侠#7788", "score": 20000, "stage": 8, "stageName": "阶段2 · 中型鱼",
             "fish": "鲸鲨", "len": 2.5, "bestCombo": 9, "ts": 1797900012},
        ])
        mock.start()
        b = Browser(w, h, f"lb5-merge-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            url = base_index + "?q=high&lb=" + urllib.parse.quote(mock.url, safe="")
            await b.goto(url)
            await b.ev("localStorage.setItem('fish_evo.player.v1', JSON.stringify({id:'legacy-dup2', name:'珊瑚游侠#7788'})); true")
            await b.goto(url)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["res"] = await b.ev(LB_MERGE_JS)
            rec["rawN"] = len(mock.entries)
            rec["rawNames"] = [e["name"] for e in mock.entries]
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
            mock.stop()
        out["merge"][dev] = rec
        if rec.get("errors"):
            out["errors"] += [f"merge/{dev}: {x}" for x in rec["errors"][:4]]
    return out


GP_ECO_JS = r"""(async () => {
  // D 组（GP-008）：4 新种 spawn/AI/glb + 鱼群 boids + 群惊/重聚 + 掠食者群猎 + 花园鳗/灯笼鱼行为 + 海域生态刷鱼
  const E = window.__evo, P = E.player, G = E.game, F = E.fishSys, ECO = E.eco, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { errors: [] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  if (!G.started) { E.startGame(); await sleep(750); }
  G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
  P.invuln = 1e9; P.hp = P.maxHp;
  const clear = () => { for (const f of F.list.slice()) if (f !== P.f) F.remove(f); };
  const arena = (() => { let best = null; for (let k = 0; k < 900; k++) { const ang = k * 2.399963, rr = k === 0 ? 0 : 3 * Math.sqrt(k); const x = Math.round(48 + Math.cos(ang) * rr), z = Math.round(-68 + Math.sin(ang) * rr); if (Math.abs(x) > 92 || Math.abs(z) > 92) continue; let cl = 99; for (const so of E.solids) { const dd = Math.hypot(x - so.x, z - so.z) - so.r; if (dd < cl) cl = dd; } for (const c of E.covers) { const dd = Math.hypot(x - c.x, z - c.z) - c.r; if (dd < cl) cl = dd; } if (cl > 12) { best = { x: x, z: z }; break; } } return best || { x: 48, z: -68 }; })();
  const put = async (x, z, up) => { P.x = x; P.z = z; P.y = E.env.seabedY(x, z) + (up || 4.0); P.vx = P.vy = P.vz = 0; await sleep(240); };
  clear(); await put(arena.x, arena.z, 4.0);

  // ---------- A. 资产 38/38 + 4 新种 SPECIES ----------
  const st = window.__glbState || {};
  const newKinds = ECO.kinds;
  out.assets = { total: window.__glbTotal, kinds: Object.keys(st).length, ready: window.__glbReady, failed: window.__glbFailed,
    okNew: newKinds.map((k) => st[k]), species: newKinds.map((k) => F.SPECIES[k] ? F.SPECIES[k].zh + ':' + F.SPECIES[k].len : null),
    inGlbKinds: newKinds.map((k) => (window.DSF && window.DSF.glbFish && window.DSF.glbFish.kinds.indexOf(k) >= 0) ? 1 : 0),
    spawnFns: newKinds.map((k) => typeof F.SPECIES[k].build === 'function' ? 1 : 0) };

  // ---------- B. 4 新种 spawn + glb + AI ----------
  out.kinds = {};
  for (const k of newKinds) {
    clear();
    const f = F.spawn(k, { x: arena.x + 5, y: P.y + 0.4, z: arena.z, dir: 1, scale: 1 });
    await sleep(220);
    out.kinds[k] = { ok: !!f, glb: !!(f && f.glb), len: f ? +f.len.toFixed(2) : 0, h: f && f.parts ? +(f.parts.H || 0).toFixed(2) : 0, zh: F.SPECIES[k].zh, ai: f && f.ai };
    if (f) F.remove(f);
  }
  // swordfish：掠食性（比玩家大 → ALERT→CHASE）+ 高速
  clear(); await put(arena.x, arena.z, 4.0);
  {
    const scale = (P.len * 1.5) / F.SPECIES.swordfish.len;
    const f = F.spawn('swordfish', { x: P.x + 7, y: P.y, z: P.z, dir: -1, scale: scale });
    let sawChase = false, maxSpd = 0, ais = {};
    if (f) { f._spd = f.baseSpeed; f._chasing = false; f.catchR = 0.5; f.wobA = 0.05; f.wobZ = 0.05; }
    for (let i = 0; i < 24; i++) { await sleep(100); if (!f || !f.root || !f.root.parent) break; if (f._chasing) sawChase = true; if (f.speed > maxSpd) maxSpd = f.speed; ais[f.ai] = 1; }
    out.swordfish = { spawned: !!f, glb: !!(f && f.glb), chasing: sawChase, maxSpd: +maxSpd.toFixed(2), base: f && f._spd ? +f._spd.toFixed(2) : 0, ais: Object.keys(ais), spd: F.SPECIES.swordfish.speed.join('-') };
    clear();
  }
  // lantern：成群 + 发光点（远/近亮度）+ 靠近更亮
  clear(); await put(arena.x, arena.z, 4.0);
  {
    const shoal = ECO.spawnLanternShoal(arena.x + 14, P.y, arena.z, 6);
    await sleep(1000);
    const far = ECO.lantern();
    let tgt = shoal[0], bestd = -1;
    for (const f of shoal) { const dd = Math.hypot(f.x - (arena.x + 14), f.z - arena.z); if (dd > bestd) { bestd = dd; tgt = f; } }
    let maxK = 0, maxCore = 0, maxHalo = 0, minD = 99;
    if (tgt) {
      const ox = tgt.x - (arena.x + 14), oz = tgt.z - arena.z, ol = Math.hypot(ox, oz) || 1;
      P.x = tgt.x + ox / ol * 2.8; P.z = tgt.z + oz / ol * 2.8; P.y = tgt.y; P.vx = P.vy = P.vz = 0;
      for (let i = 0; i < 12; i++) { await sleep(90); const L = ECO.lantern(); for (const q of L) { if (q.glowK > maxK) maxK = q.glowK; if (q.core > maxCore) maxCore = q.core; if (q.halo > maxHalo) maxHalo = q.halo; if (q.d < minD) minD = q.d; } }
    }
    out.lantern = { n: shoal.length, glb: shoal.every((f) => !!f.glb), glow: shoal.every((f) => !!f._glowCore && !!f._glowHalo && !!f._glowMesh),
      farN: far.length, farK: far.length ? Math.max.apply(null, far.map((x) => x.glowK)) : null, farCore: far.length ? Math.max.apply(null, far.map((x) => x.core)) : null, farHalo: far.length ? Math.max.apply(null, far.map((x) => x.halo)) : null,
      nearK: +maxK.toFixed(2), nearCore: +maxCore.toFixed(2), nearHalo: +maxHalo.toFixed(2), minD: +minD.toFixed(2), nearN: ECO.lantern().length };
    clear();
  }
  // humpback：巨兽 + 巡游（_cruise 不追人）
  clear(); await put(arena.x, arena.z, 4.0);
  {
    const f = ECO.spawnHumpback();
    await sleep(1300);
    out.humpback = { ok: !!f, glb: !!(f && f.glb), cruise: !!(f && f._cruise), chasing: !!(f && f._chasing), len: f ? +(f.len * f.scale).toFixed(2) : 0,
      spLen: F.SPECIES.humpback.len, big: !!(f && F.SPECIES.humpback.big), biggerThanWhaleshark: F.SPECIES.humpback.len > F.SPECIES.whaleshark.len, ai: f && f.ai, speed: f ? +f.speed.toFixed(2) : 0 };
    clear();
  }
  // gardeneel：成簇 12–20 + 贴沙直立 + 玩家靠近 3m 缩回 + 离开再伸出
  clear(); await put(arena.x, arena.z, 4.0);
  {
    const made = ECO.spawnGardenCluster(arena.x + 11, arena.z, 15);
    await sleep(1600);
    const g = ECO.garden();
    const r0 = g.length ? Math.min.apply(null, g.map((x) => x.rise)) : 0;
    const rotOK = made.every((f) => Math.abs(f.root.rotation.z - Math.PI / 2) < 0.4 && f.root.rotation.order === 'ZYX');
    const grounded = made.every((f) => { const ex = f.len * f.scale * f._garden.expose * f._garden.rise; return Math.abs(f.y - (f._garden.baseY + ex * 0.5)) < 0.2; });
    const t0 = made[0];
    let minR1 = 9, hidAi = 0;
    if (t0) {
      P.x = t0._garden.baseX - 2.2; P.z = t0._garden.baseZ; P.y = E.env.seabedY(P.x, P.z) + 2.5; P.vx = P.vy = P.vz = 0;
      for (let i = 0; i < 12; i++) { await sleep(90); const gg = ECO.garden(); for (const q of gg) if (q.rise < minR1) minR1 = q.rise; hidAi = gg.filter((x) => x.ai === 'FLEE').length; }
    }
    await put(arena.x, arena.z, 4.0);
    await sleep(1700);
    const g2 = ECO.garden();
    out.garden = { n: made.length, allGarden: made.every((f) => !!f._garden), rise0: +r0.toFixed(2), rotOK, grounded, hiddenMin: +minR1.toFixed(2), hidAi, reRise: g2.length ? +Math.max.apply(null, g2.map((x) => x.rise)).toFixed(2) : null,
      counters: ECO.counters(), sampleY: made.length ? +made[0].y.toFixed(2) : 0, sampleGround: made.length ? +made[0]._garden.baseY.toFixed(2) : 0 };
    clear();
  }

  // ---------- C. 鱼群 boids：聚合（离群者靠拢）+ 分离 + 对齐（少数回头）/ 群惊一起逃 + 重新聚集 ----------
  clear(); await put(arena.x, arena.z, 4.0);
  {
    const cx = arena.x + 15, cz = arena.z, cy = P.y;
    const mk = (k, x, y, z, dir, sc) => { const f = F.spawn(k, { x: x, y: y, z: z, dir: dir, scale: sc }); if (f) { f._spd = f.baseSpeed; f.wobA = 0.02; f.wobZ = 0.02; f.wobF = 0.2; f.speed = f.baseSpeed; f.catchR = 0.3; } return f; };
    const fish = [];
    for (let i = 0; i < 16; i++) { const f = mk('sardine', cx + (i % 4) * 0.9 - 1.4, cy + (Math.floor(i / 4) - 1.5) * 0.6, cz + ((i % 4) - 1.5) * 0.5, 1, 1.25); if (f) fish.push(f); }
    const outl = [];
    for (const dz of [4.3, -4.3]) { const f = mk('sardine', cx + 1, cy, cz + dz, 1, 1.25); if (f) { outl.push(f); fish.push(f); } }
    await sleep(300);
    const flk = ECO.flock();
    const cen = () => { const c = fish.filter((f) => outl.indexOf(f) < 0 && f.root && f.root.parent); return c.length ? c.reduce((s, f) => s + f.laneZ, 0) / c.length : cz; };
    const c0 = cen();
    const o0 = outl.map((f) => +Math.abs(f.laneZ - c0).toFixed(2));
    await sleep(2600);
    const c1 = cen();
    const o1 = outl.map((f) => +Math.abs(f.laneZ - c1).toFixed(2));
    // 分离：4 条同点沙丁鱼 → (y,z) 平均间距被推开
    const close = [];
    for (let i = 0; i < 4; i++) { const f = mk('sardine', arena.x - 2 + i * 0.25, cy, arena.z - 9, 1, 1.25); if (f) close.push(f); }
    if (close.length) { const yy = close[0].laneY, zz = close[0].laneZ; for (const f of close) { f.laneY = yy; f.laneZ = zz; } }
    const pair = () => { let m = 0, c = 0; for (let i = 0; i < close.length; i++) for (let j = i + 1; j < close.length; j++) { m += Math.hypot(close[i].laneY - close[j].laneY, close[i].laneZ - close[j].laneZ); c++; } return c ? +(m / c).toFixed(2) : 0; };
    const sep0 = pair();          // 同点叠放：此刻间距 = 0（同步读取，游戏循环尚未推进）
    await sleep(1150);
    const sep1 = pair();
    out.boids = { spawned: fish.length, flN: flk.flN, n: flk.n, out0: o0, out1: o1, sepN: close.length, sep0: sep0, sep1: sep1 };
    // 对齐：6 条 +x 在前、1 条 −x 落在队尾 → 少数派回头靠拢（dir → +1）
    const ax2 = arena.x - 10;
    const al = [];
    for (let i = 0; i < 6; i++) { const f = mk('sardine', ax2 + i * 0.8, cy, arena.z, 1, 1.25); if (f) al.push(f); }
    const minor = mk('sardine', ax2 - 3.2, cy, arena.z, -1, 1.25);
    const minorDir0 = minor ? minor.dir : 0;
    let minorFlip = false;
    for (let i = 0; i < 14; i++) { await sleep(100); if (minor && minor.dir === 1) { minorFlip = true; break; } }
    out.align = { n: al.length, minorDir0: minorDir0, minorFlip: minorFlip, minorDir1: minor ? minor.dir : 0 };
    // 群惊：6 列 × 2 行（玩家贴在鱼群左端 2.4m → 直接受威胁 2 条），其余同伴级联逃散；离开后重新聚集
    clear(); await put(arena.x, arena.z, 4.0);
    const sh = [];
    const bx = arena.x + 16, bz = arena.z, by = P.y;
    for (let c = 0; c < 6; c++) for (let r = 0; r < 2; r++) {
      const f = F.spawn('sardine', { x: bx + c * 1.0, y: by + (r ? 0.5 : -0.5), z: bz + (r ? 0.9 : -0.9), dir: 1, scale: 1.0 });
      if (f) { f._spd = f.baseSpeed; f.wobA = 0.02; f.wobZ = 0.02; f.wobF = 0.2; f.catchR = 0.3; sh.push(f); }
    }
    await sleep(300);
    let leftC = sh[0], leftX = 1e9;
    for (const f of sh) if (f.x < leftX) { leftX = f.x; leftC = f; }
    const px = leftC.x - 2.2, pz = leftC.z, py = leftC.y;      // 玩家贴到「当前最左一条」左 2.2m（鱼已前游 0.3s，不能再用出生坐标）
    const nearN = sh.filter((f) => Math.hypot(f.x - px, f.y - py, f.z - pz) < 3.2).length;
    const pan0 = window.__eco.flockPanics;
    P.x = px; P.z = pz; P.y = py; P.vx = P.vy = P.vz = 0;
    let maxAlert = 0, maxFlag = 0;
    for (let i = 0; i < 16; i++) { await sleep(100); const q = ECO.flock(); if (q.alertN > maxAlert) maxAlert = q.alertN; if (q.alertFlag > maxFlag) maxFlag = q.alertFlag; }
    await put(arena.x, arena.z, 4.0);
    await sleep(1200);
    const flA = ECO.flock();
    const sd = () => { const al2 = sh.filter((f) => f.root && f.root.parent); const n = Math.max(1, al2.length); const mz = al2.reduce((s, f) => s + f.laneZ, 0) / n; return n ? +(Math.sqrt(al2.reduce((s, f) => s + (f.laneZ - mz) * (f.laneZ - mz), 0) / n)).toFixed(2) : 0; };
    const spA = sd();
    await sleep(3200);
    const flEnd = ECO.flock();
    const spB = sd();
    out.flock = { n: sh.length, nearN: nearN, maxAlert: maxAlert, maxFlag: maxFlag, panics: window.__eco.flockPanics - pan0, alertA: flA.alertN, alertEnd: flEnd.alertN, flNEnd: flEnd.flN, spreadA: spA, spreadB: spB };
    clear();
  }

  // ---------- D. 掠食者群猎：虎鲸/大白鲨/双髻鲨 20% 带 1–2 同伴，一起追 ----------
  clear(); await put(arena.x, arena.z, 4.0);
  {
    while (P.stage < 14) { E.evolve(); await sleep(50); }
    await sleep(500);
    const rnd0 = Math.random;
    // 让 whaleshark 匹配不到（体型改为 99），best 必落在 PACK_KINDS（orca/shark/hammerhead）
    const wl = F.SPECIES.whaleshark.len; F.SPECIES.whaleshark.len = 99;
    Math.random = () => 0.5;                     // ≥ 0.2 → 不带同伴
    clear();
    const pNo = E.spawnPredator();
    await sleep(220);
    const noPack = pNo ? { kind: pNo.kind, packN: pNo._packN || 0, mates: ECO.pack().length, isPackKind: ECO.packKinds.indexOf(pNo.kind) >= 0 } : null;
    Math.random = () => 0.05;                    // < 0.2 → 触发群猎（n = 1 + (0.05<0.5) = 2 条同伴）
    clear();
    const p = E.spawnPredator();
    await sleep(250);
    const mates = ECO.pack();
    const info = p ? { kind: p.kind, packN: p._packN || 0, isPackKind: ECO.packKinds.indexOf(p.kind) >= 0 } : null;
    Math.random = rnd0;
    F.SPECIES.whaleshark.len = wl;
    // 一起追：把玩家放到头鱼 8m 处（安全期/冷却清零；头鱼与同伴保持存活），观察头鱼 _chasing 后同伴一起进入追击
    let leadChase = false, mateChase = false, mateAi = {}, maxMates = 0;
    if (p && p.root && p.root.parent) {
      p._restT = 0; p._chasing = false; p._alertT = 0; p._searchT = 0;
      P.x = p.x + 8; P.z = p.z; P.y = Math.max(p.y, E.env.seabedY(P.x, P.z) + 2.0); P.vx = P.vy = P.vz = 0;
      for (let i = 0; i < 34; i++) {
        await sleep(100);
        if (!p.root || !p.root.parent) break;
        if (p._chasing) leadChase = true;
        const ms = ECO.pack();
        maxMates = Math.max(maxMates, ms.length);
        for (const m of ms) { if (m.chasing) mateChase = true; mateAi[m.ai] = 1; }
      }
    }
    out.pack = { info: info, mates: mates.length, noPack: noPack, prob20: 'random<0.2', leadChase: leadChase, mateChase: mateChase, maxMates: maxMates, mateAis: Object.keys(mateAi), counters: ECO.counters() };
    clear();
  }

  // ---------- E. 海域生态刷鱼：珊瑚花园 → 花园鳗群；深海岩廊 → 灯笼鱼群 ----------
  {
    const zl = (E.zones && E.zones.zones) || (E.env && E.env.zones) || [];
    const zc = zl.find((z) => z.kind === 'coral'), zk = zl.find((z) => z.kind === 'canyon');
    clear();
    if (zc) {
      await put(zc.x, zc.z, 4.5);
      G.spawnT = 0.2; G.safeT = 0; G.gardenT = 0; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9;
      for (let i = 0; i < 30; i++) { await sleep(150); if (ECO.garden().length >= 12) break; }
      out.zoneCoral = { zone: zc.name, garden: ECO.garden().length, counters: ECO.counters(), clamped: Math.abs(P.x) < 200 };
      G.spawnT = 1e9;
    }
    clear();
    if (zk) {
      await put(zk.x, zk.z, 5.0);
      G.spawnT = 0.2; G.safeT = 0; G.lanternT = 0; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9;
      for (let i = 0; i < 30; i++) { await sleep(150); if (ECO.lantern().length >= 3) break; }
      out.zoneCanyon = { zone: zk.name, lantern: ECO.lantern().length, withGlow: ECO.lantern().filter((x) => x.core !== null).length, counters: ECO.counters() };
      G.spawnT = 1e9;
    }
    clear();
  }
  return JSON.stringify(out);
})()"""

GP_PICKUPS_JS = r"""(async () => {
  const E = window.__evo, P = E.player, G = E.game, gp = E.gp, $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const arena = (() => { let best = null; for (let k = 0; k < 900; k++) { const ang = k * 2.399963, rr = k === 0 ? 0 : 3 * Math.sqrt(k); const x = Math.round(48 + Math.cos(ang) * rr), z = Math.round(-68 + Math.sin(ang) * rr); if (Math.abs(x) > 92 || Math.abs(z) > 92) continue; let clear = 99; for (const so of E.solids) { const dd = Math.hypot(x - so.x, z - so.z) - so.r; if (dd < clear) clear = dd; } for (const c of E.covers) { const dd = Math.hypot(x - c.x, z - c.z) - c.r; if (dd < clear) clear = dd; } if (clear > 12) { best = { x: x, z: z }; break; } } return best || { x: 48, z: -68 }; })();
  if (!G.started) { E.startGame(); await sleep(700); }
  G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
  for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
  gp.clearPickups(); gp.endDyn();
  P.invuln = 1e9; P.hp = P.maxHp; P.stamina = P.maxStamina;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 4.0; P.vx = P.vy = P.vz = 0;
  await sleep(350);
  const S = () => gp.state();
  const grab = async (type) => { gp.clearPickups(); const q = gp.spawnPickup(type); if (!q) return false; q.x = P.x; q.z = P.z; q.y = P.y; q.sp.position.set(P.x, P.y, P.z);
    for (let i = 0; i < 30; i++) { await sleep(60); if (gp.pickups.length === 0) { await sleep(80); return true; } q.x = P.x; q.z = P.z; }
    return false; };
  const base = S();
  out.base = { len: base.len, thrK: base.thrK, sense: base.sense, senseK: base.senseK, opacity: base.inkOpacity };
  out.pickupTypes = gp.PICKUP_TYPES.join(',');
  out.pickupMax = gp.PICKUP_MAX;
  // ===== 墨汁隐身（3.5s：探测距离 ×0.25 / 身体半透明 / 不耗体力 / 不与隐蔽叠加） =====
  P.stamina = 50; P.stealth = false;
  out.inkGrab = await grab('ink');
  let s = S();
  out.ink = { inkT: s.inkT, senseK: s.senseK, sense: s.sense, opacity: s.inkOpacity, mats: s.inkMats, stealth: !!P.stealth, stamina: s.stamina, hud: $('gp-buffs').textContent, picks: gp.pickups.length };
  const t0 = s.inkT; await sleep(600); const t1 = S().inkT;
  out.inkTick = { t0: t0, t1: t1, dropped: +(t0 - t1).toFixed(2) };
  const st0 = S().stamina; await sleep(520); const st1 = S().stamina;
  out.inkStamina = { before: st0, after: st1, delta: +(st1 - st0).toFixed(1) };
  E.setStealth(true); await sleep(180);
  out.inkStack = { stealth: !!P.stealth, senseK: S().senseK, detectK: E.hideInfo().detectK };
  E.setStealth(false); await sleep(100);
  P.inkT = 0.2; await sleep(700);
  s = S();
  out.inkEnd = { inkT: s.inkT, senseK: s.senseK, sense: s.sense, opacity: s.inkOpacity, mats: s.inkMats, hud: $('gp-buffs').textContent, toast: $('toast').textContent };
  // ===== 磁力珠（6s：12m 内可吃小鱼游向玩家 / 可一次连吞多条） =====
  gp.clearPickups();
  for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 4.0; P.vx = P.vy = P.vz = 0; P.eaten = 0; P.combo = 0; P.comboT = 0; P.xp = 0;
  const KIND = 'clown', SL = E.fishSys.SPECIES[KIND].len, scPrey = (P.len * 0.5) / SL;
  const freeDir = (r) => { const ks = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8, 9]; for (const k of ks) { const a = k * 0.3, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; let ok = true; for (const so of E.solids) { if (Math.hypot(x - so.x, z - so.z) < so.r + 3.2) { ok = false; break; } } if (ok) return { x: x, z: z, a: a }; } return { x: P.x + r, z: P.z, a: 0 }; };
  const FD = freeDir(7);
  const mk = (r) => E.spawnAt(KIND, scPrey, P.x + Math.cos(FD.a) * r, P.y, Math.cos(FD.a) >= 0 ? -1 : 1, P.z + Math.sin(FD.a) * r);
  const fa = mk(7);
  out.magnetPrey = { fl: +(fa.len * fa.scale).toFixed(2), edible: fa.len * fa.scale <= E.preyThr(), d0: +Math.hypot(fa.x - P.x, fa.y - P.y, fa.z - P.z).toFixed(2) };
  out.magnetGrab = await grab('magnet');
  s = S(); out.magnet = { magnetT: s.magnetT, hud: $('gp-buffs').textContent, radius: gp.magnetR };
  let minD = 99;
  for (let i = 0; i < 16; i++) { await sleep(110); minD = Math.min(minD, Math.hypot(fa.x - P.x, fa.y - P.y, fa.z - P.z)); if (fa.state !== 'swim') break; }
  out.magnetPull = { minD: +minD.toFixed(2), alert: !!fa._alerted, state: fa.state, moved: +(out.magnetPrey.d0 - minD).toFixed(2), dir: fa.dir };
  const fb = mk(2.2), fc = mk(2.8);
  let comboMax = 0;
  for (let i = 0; i < 45; i++) { await sleep(100); comboMax = Math.max(comboMax, P.combo); if ([fa, fb, fc].every((f) => f.state !== 'swim')) break; }
  out.magnetEat = { eaten: P.eaten, comboMax: comboMax, gone: [fa, fb, fc].filter((f) => f.state !== 'swim').length, magnetT: S().magnetT };
  // ===== 活力气泡（6s：冲刺不耗体力、冷却减半 0.9s） =====
  gp.clearPickups();
  for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
  P.magnetT = 0; P.dashCd = 0; P.dashT = 0; P.stamina = 8; P.vx = P.vy = P.vz = 0;
  E.dash(); await sleep(140);
  out.vitalNoBubble = { dashT: +P.dashT.toFixed(2), dashCd: +P.dashCd.toFixed(2), stamina: +P.stamina.toFixed(1) };
  P.dashCd = 0; P.dashT = 0; P.stamina = 8;
  out.vitalGrab = await grab('vital');
  s = S(); out.vital = { vitalT: s.vitalT, hud: $('gp-buffs').textContent };
  P.dashCd = 0; P.dashT = 0; P.stamina = 8;
  E.dash();
  out.vitalDash = { dashT: +P.dashT.toFixed(2), dashCd: +P.dashCd.toFixed(2), stamina: +P.stamina.toFixed(1) };
  P.vitalT = 0.2; await sleep(700); P.stamina = 100; P.dashCd = 0; P.dashT = 0; E.dash();
  out.vitalEnd = { vitalT: S().vitalT, dashCdNormal: +P.dashCd.toFixed(2), staminaNormal: +P.stamina.toFixed(1) };
  // ===== 巨力珠（5s：可吞 1.45× 体长） =====
  gp.clearPickups();
  for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
  P.dashT = 0; P.dashCd = 0; P.stamina = 100; P.comboT = 0; P.combo = 0; P.eaten = 0; P.powerT = 0; P.frenzyT = 0;
  out.powerBase = { thrK: +(E.preyThr() / P.len).toFixed(3) };
  out.powerGrab = await grab('power');
  s = S(); out.power = { powerT: s.powerT, thrK: s.thrK, preyThr: s.preyThr, hud: $('gp-buffs').textContent };
  const big = E.spawnAt(KIND, (P.len * 1.3) / SL, P.x + 2.4, P.y, -1, P.z);
  const flBig = big.len * big.scale;
  out.powerBig = { fl: +flBig.toFixed(2), ratio: +(flBig / P.len).toFixed(2), edible: flBig <= E.preyThr() };
  const e0 = P.eaten; E.eat(big, flBig); out.powerEat = { eaten: P.eaten - e0, xp: P.xp };
  P.powerT = 0;
  // ===== HUD 小图标行（≤4 个，带秒数） + 活跃上限 / 池化 =====
  gp.clearPickups();
  for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
  gp.applyPickupEff('ink'); gp.applyPickupEff('magnet'); gp.applyPickupEff('vital'); gp.applyPickupEff('power');
  await sleep(280);
  const gbs = [...document.querySelectorAll('#gp-buffs .gb')].map((e) => e.textContent.trim());
  const tl = $('hud-tl').getBoundingClientRect(), gbR = $('gp-buffs').getBoundingClientRect();
  out.hud = { n: gbs.length, items: gbs, allTimed: gbs.length === 4 && gbs.every((t) => /[0-9]\.[0-9]s/.test(t)),
    insideTl: gbR.left >= tl.left - 0.5 && gbR.right <= tl.right + 0.5 && gbR.bottom <= tl.bottom + 0.5,
    scrollW: document.documentElement.scrollWidth, vw: innerWidth };
  P.inkT = 0; P.magnetT = 0; P.vitalT = 0; P.powerT = 0; await sleep(280);
  out.hudEmpty = { n: document.querySelectorAll('#gp-buffs .gb').length, text: $('gp-buffs').textContent };
  gp.clearPickups();
  let made = 0; for (let i = 0; i < 20; i++) { if (gp.spawnPickup('ink')) made++; }
  out.cap = { made: made, active: gp.pickups.length, max: gp.PICKUP_MAX };
  gp.clearPickups();
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP_EVENTS_JS = r"""(async () => {
  const E = window.__evo, P = E.player, G = E.game, gp = E.gp, $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const arena = (() => { let best = null; for (let k = 0; k < 900; k++) { const ang = k * 2.399963, rr = k === 0 ? 0 : 3 * Math.sqrt(k); const x = Math.round(48 + Math.cos(ang) * rr), z = Math.round(-68 + Math.sin(ang) * rr); if (Math.abs(x) > 92 || Math.abs(z) > 92) continue; let clear = 99; for (const so of E.solids) { const dd = Math.hypot(x - so.x, z - so.z) - so.r; if (dd < clear) clear = dd; } for (const c of E.covers) { const dd = Math.hypot(x - c.x, z - c.z) - c.r; if (dd < clear) clear = dd; } if (clear > 12) { best = { x: x, z: z }; break; } } return best || { x: 48, z: -68 }; })();
  const clean = async () => {
    gp.clearPickups(); gp.endDyn();
    for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
    G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
    P.inkT = 0; P.magnetT = 0; P.vitalT = 0; P.powerT = 0; P.frenzyT = 0; P.shieldT = 0;
    P.x = 0; P.z = 0; P.y = E.playerMinY(0, 0) + 1.0; P.vx = P.vy = P.vz = 0;   // 开局点（核心礁，最近的可进海域）
    P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0; P.score = 0;
    await sleep(220);
  };
  E.startGame(); await sleep(700);              // 回到开局点（核心礁，附近有解锁海域）
  await clean();
  out.consts = { gap: gp.DYN_GAP, dur: gp.DYN_DUR, warnLead: gp.DYN_WARN_LEAD, tideLead: gp.DYN_TIDE_LEAD, types: gp.DYN_TYPES };
  // (1) 自动排程：nextT 归零 → 进入预警（lead=2，掠食者潮 lead=6）→ toast 预警
  G.eventT = 40; gp.setNext(0.15); await sleep(520);
  const w = gp.dyn();
  G.eventT = 1e9;
  out.warn = { phase: w.phase, type: w.type, lead: w.lead, t: w.t, nextT: w.nextT, toast: $('toast').textContent, toastShown: $('toast').classList.contains('show') };
  gp.endDyn(true); await sleep(120);
  // 预警 → 生效（0.25s 后）
  gp.schedule('current', 0.25); await sleep(700);
  out.warn2active = { type: gp.dyn().type, phase: gp.dyn().phase, curOn: gp.dyn().cur.on };
  gp.endDyn(true); await sleep(150);
  // (2) 鱼群风暴：30–50 条可吃小鱼（手机减量）绕圈
  gp.forceDyn('storm'); await sleep(320);
  const st0 = gp.dyn(), sf0 = gp.stormFish();
  out.storm = { type: st0.type, phase: st0.phase, dur: st0.dur, n: st0.storm, data: st0.data,
    edible: sf0.length ? sf0.every((f) => f.fl <= E.preyThr()) : false,
    radii: sf0.length ? [Math.min(...sf0.map((f) => f.r)), Math.max(...sf0.map((f) => f.r))] : [0, 0] };
  // 稳定性：按「同一批鱼（对象身份）」采样绕圈，取 Δa 最大的一条（不再用过滤数组下标 0 —— 个别鱼贴到礁石被顶住/顺序变化时会被误测成没动）
  const angOf = (f) => Math.atan2(f.z - st0.data.cz, f.x - st0.data.cx);
  const baseStorm = E.fishSys.list.filter((f) => f._storm).map((f) => ({ f: f, a: f._storm.a, x: f.x, z: f.z, ang: angOf(f) }));
  await sleep(2000);
  const sf1 = gp.stormFish();
  let sBest = null;
  for (const b of baseStorm) { const f = b.f; if (f.state !== 'swim' || !f._storm) continue; const dA = Math.abs(f._storm.a - b.a), mv = Math.hypot(f.x - b.x, f.z - b.z);
    if (dA > 0.15 && (!sBest || mv > sBest.moved)) sBest = { dA: +dA.toFixed(2), moved: +mv.toFixed(2), angleMoved: +Math.abs(angOf(f) - b.ang).toFixed(2) }; }
  out.stormMove = { dA: sBest ? sBest.dA : 0, moved: sBest ? sBest.moved : 0, angleMoved: sBest ? sBest.angleMoved : 0, still: sf1.length };
  gp.setDynT(st0.dur - 0.15); await sleep(650);
  out.stormEnd = { phase: gp.dyn().phase, storm: gp.dyn().storm, nextT: gp.dyn().nextT, curOn: gp.dyn().cur.on };
  // (3) 掠食者潮：3 只掠食者 20–30m 外刷出
  gp.forceDyn('tide'); await sleep(70);
  const td = gp.dyn();
  const tf = E.fishSys.list.filter((f) => f._tide);
  out.tide = { type: td.type, n: td.tide, made: td.data ? td.data.n : 0, dists: tf.map((f) => +Math.hypot(f.x - P.x, f.z - P.z).toFixed(1)),
    bigger: tf.length > 0 && tf.every((f) => f.len * f.scale > P.len * 1.02), toast: $('toast').textContent };
  // 至多 1 个同时生效：强制切到洋流 → 掠食者潮结束、洋流生效
  gp.forceDyn('current'); await sleep(240);
  const cd = gp.dyn(), cx = cd.cur.x, cz = cd.cur.z;
  out.single = { type: cd.type, curOn: cd.cur.on, phase: cd.phase };
  // (4) 洋流：持续推力 + 顺流/逆流系数 + HUD 箭头
  out.current = { on: cd.cur.on, x: cx, z: cz, unit: +Math.hypot(cx, cz).toFixed(3), withF: gp.curFactor(cx, cz), againstF: gp.curFactor(-cx, -cz), sideF: gp.curFactor(-cz, cx) };
  // 洋流漂移测点：核心礁（初始解锁海域）内找一块空地，避免未解锁海域软边界把玩家推偏
  let dp = { x: 0, z: 0 };
  for (let k = 0; k < 900; k++) { const ang = k * 2.399963, rr = k === 0 ? 0 : 2 * Math.sqrt(k); const x = Math.round(Math.cos(ang) * rr), z = Math.round(Math.sin(ang) * rr); if (Math.hypot(x, z) > 26) continue; let clear = 99; for (const so of E.solids) { const dd = Math.hypot(x - so.x, z - so.z) - so.r; if (dd < clear) clear = dd; } for (const c of E.covers) { const dd = Math.hypot(x - c.x, z - c.z) - c.r; if (dd < clear) clear = dd; } if (clear > 6) { dp = { x: x, z: z }; break; } }
  P.x = dp.x; P.z = dp.z; P.y = E.env.seabedY(dp.x, dp.z) + 4.5; P.vx = P.vy = P.vz = 0;
  await sleep(200);
  const px0 = P.x, pz0 = P.z;
  await sleep(1600);
  const ddx = P.x - px0, ddz = P.z - pz0;
  out.currentDrift = { dx: +ddx.toFixed(2), dz: +ddz.toFixed(2), along: +(ddx * cx + ddz * cz).toFixed(2), dist: +Math.hypot(ddx, ddz).toFixed(2) };
  const ca = $('cur-arrow');
  out.currentHud = { show: ca && ca.classList.contains('show'), sec: $('cur-arrow-sec') ? $('cur-arrow-sec').textContent : null, rot: $('cur-arrow-ic') ? $('cur-arrow-ic').style.transform : null };
  gp.setDynT(cd.dur - 0.15); await sleep(600);
  out.currentEnd = { phase: gp.dyn().phase, curOn: gp.dyn().cur.on, arrow: $('cur-arrow').classList.contains('show') };
  // (5) 宝箱：静态重物贴沙；碰触开启 → +分数 +1 经验 + 气泡/飘字；到期收起
  await clean();
  gp.forceDyn('chest'); await sleep(320);
  const ch = gp.chest(), sb = E.env.seabedY(ch.x, ch.z);
  out.chest = { type: gp.dyn().type, active: ch.active, opened: ch.opened, zone: ch.zone, x: ch.x, y: ch.y, z: ch.z, onSeabed: +(ch.y - sb).toFixed(2), dist: ch.dist, r: ch.r, lid0: ch.lid, toast: $('toast').textContent };
  const sc0 = P.score, xp0 = P.xp, need0 = P.need, stage0 = P.stage;
  const ncs = [[1.9, 0], [0, 1.9], [-1.9, 0], [0, -1.9], [1.35, 1.35], [-1.35, 1.35], [1.35, -1.35], [-1.35, -1.35]];
  let nc = { x: ch.x + 1.9, z: ch.z };
  for (const o of ncs) { const xx = ch.x + o[0], zz = ch.z + o[1]; let ok = true; for (const so of E.solids) { if (Math.hypot(xx - so.x, zz - so.z) < so.r + 1.1) { ok = false; break; } } if (ok) { nc = { x: xx, z: zz }; break; } }
  P.x = nc.x; P.z = nc.z; P.y = ch.y + 0.9; P.vx = P.vy = P.vz = 0;
  let pushed = -1, openedAt = -1;
  for (let i = 0; i < 70; i++) { await sleep(40); E.setTarget(ch.x, P.y, ch.z); if (gp.chest().opened) { pushed = +Math.hypot(P.x - ch.x, P.z - ch.z).toFixed(2); openedAt = i; break; } }   // 高负载下帧率低：给足 2.8s 且保持朝宝箱（不改变判定口径）
  await sleep(140);
  const ch1 = gp.chest();
  out.chestOpen = { opened: ch1.opened, scoreGain: P.score - sc0, xpGain: (P.stage > stage0 ? 0 : P.xp - xp0), xp: P.xp, need: need0, evolved: P.stage > stage0,
    fx: document.getElementById('fx').children.length, pushedDist: pushed, openedAt: openedAt, r: ch.r };
  await sleep(800);
  const ch2 = gp.chest();
  out.chestLid = { lid: ch2.lid, openT: ch2.openT };
  gp.setDynT(gp.dyn().dur - 0.12); await sleep(550);
  out.chestEnd = { phase: gp.dyn().phase, active: gp.chest().active };
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP_STUN_JS = r"""(async () => {
  const E = window.__evo, P = E.player, G = E.game, gp = E.gp, canvas = document.getElementById('scene');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  const arena = (() => { let best = null; for (let k = 0; k < 900; k++) { const ang = k * 2.399963, rr = k === 0 ? 0 : 3 * Math.sqrt(k); const x = Math.round(48 + Math.cos(ang) * rr), z = Math.round(-68 + Math.sin(ang) * rr); if (Math.abs(x) > 92 || Math.abs(z) > 92) continue; let clear = 99; for (const so of E.solids) { const dd = Math.hypot(x - so.x, z - so.z) - so.r; if (dd < clear) clear = dd; } for (const c of E.covers) { const dd = Math.hypot(x - c.x, z - c.z) - c.r; if (dd < clear) clear = dd; } if (clear > 12) { best = { x: x, z: z }; break; } } return best || { x: 48, z: -68 }; })();
  const release = () => canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 0, bubbles: true, clientX: 0, clientY: 0 }));
  const reset = async () => {
    gp.clearPickups(); gp.endDyn();
    for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
    G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
    P.inkT = 0; P.magnetT = 0; P.vitalT = 0; P.powerT = 0; P.frenzyT = 0; P.shieldT = 0;
    if (P.stealth) E.setStealth(false);
    P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 4.0; P.vx = P.vy = P.vz = 0;
    P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100; P.dashCd = 0; P.dashT = 0; P.xp = 0; P.eaten = 0; P.combo = 0; P.comboT = 0;
    release(); await sleep(220);
  };
  const KIND = 'grouper', SL = E.fishSys.SPECIES[KIND].len;
  const freeDir = (r) => { const ks = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8, 9]; for (const k of ks) { const a = k * 0.3, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; let ok = true; for (const so of E.solids) { if (Math.hypot(x - so.x, z - so.z) < so.r + 3.2) { ok = false; break; } } if (ok) return { x: x, z: z, a: a }; } return { x: P.x + r, z: P.z, a: 0 }; };
  // (1) 1.5× 掠食者：冲刺中贴身（接触半径 0.45×(L鱼+L己) 内）→ 眩晕 1.8s（停追 / 僵住）→ 到期恢复
  await reset();
  const fl1 = P.len * 1.5, touchR = (P.len + fl1) * 0.45;
  const F1 = freeDir(touchR - 0.3);
  const f1 = E.spawnAt(KIND, fl1 / SL, F1.x, P.y, Math.cos(F1.a) >= 0 ? -1 : 1, F1.z);
  out.setup = { len: +P.len.toFixed(2), fl: +(f1.len * f1.scale).toFixed(2), ratio: +(f1.len * f1.scale / P.len).toFixed(2), touchR: +touchR.toFixed(2), stunT: gp.stunT, stunK: gp.stunK };
  P.dashCd = 0; P.dashT = 0; P.stamina = 100; E.dash();
  let hit = null;
  for (let i = 0; i < 20; i++) { await sleep(60); const st = gp.stun(); if (st.length) { hit = st[0]; break; } }
  out.hit = hit;
  if (hit) {
    await sleep(950);
    const st2 = gp.stun();
    out.stunned = { n: st2.length, stunT: st2[0] ? st2[0].stunT : 0, speed: st2[0] ? st2[0].speed : null, ai: st2[0] ? st2[0].ai : null,
      chasing: !!f1._chasing, counterT: +(f1._counterT || 0).toFixed(2), baseSpeed: +f1.baseSpeed.toFixed(2), state: f1.state };
    let ended = false, left = 0;
    for (let i = 0; i < 45; i++) { await sleep(90); if (f1.state !== 'swim' || !(f1._stunT > 0)) { ended = f1.state === 'swim'; break; } left = +(f1._stunT || 0).toFixed(2); }
    out.recover = { ended: ended, restT: +(f1._restT || 0).toFixed(2), hp: P.hp, alive: P.alive, left: left };
  }
  // (2) 小猎物（0.5×）：冲刺撞上不眩晕（照常可吃）
  await reset();
  const F2 = freeDir(0.8);
  const f2 = E.spawnAt('clown', (P.len * 0.5) / E.fishSys.SPECIES.clown.len, F2.x, P.y, Math.cos(F2.a) >= 0 ? -1 : 1, F2.z);
  P.dashCd = 0; P.dashT = 0; P.stamina = 100; E.dash();
  let smallStun = 0;
  for (let i = 0; i < 20; i++) { await sleep(70); smallStun = Math.max(smallStun, f2._stunT || 0); if (f2.state !== 'swim') break; }
  out.small = { fl: +(f2.len * f2.scale).toFixed(2), stunT: smallStun, eaten: P.eaten, state: f2.state };
  // (3) 2.5× 大掠食者：超过 2.2× 上限 → 不眩晕
  await reset();
  const fl3 = P.len * 2.5, touch3 = (P.len + fl3) * 0.45;
  const F3 = freeDir(touch3 - 0.3);
  const f3 = E.spawnAt(KIND, fl3 / SL, F3.x, P.y, Math.cos(F3.a) >= 0 ? -1 : 1, F3.z);
  P.dashCd = 0; P.dashT = 0; P.stamina = 100; E.dash();
  let bigStun = 0, bigN = 0;
  for (let i = 0; i < 22; i++) { await sleep(70); bigStun = Math.max(bigStun, f3._stunT || 0); bigN = Math.max(bigN, f3._stunN || 0); }
  out.huge = { ratio: +((f3.len * f3.scale) / P.len).toFixed(2), stunT: bigStun, stunN: bigN, state: f3.state };
  // (4) 冲刺撞礁石柱（贴身）：不眩晕、不报错、碰撞仍把玩家挡在柱外
  await reset();
  let cov = null, cd = 1e9;
  for (const c of E.covers) { const dd = Math.hypot(c.x - P.x, c.z - P.z) - c.r; if (dd < cd) { cd = dd; cov = c; } }
  P.x = cov.x + cov.r * 0.5 + P.len * 0.46 + 0.15; P.z = cov.z;
  P.y = Math.min(cov.top - 0.9, Math.max(E.env.seabedY(P.x, P.z) + 1.4, E.playerMinY(P.x, P.z) + 0.1)); P.vx = P.vy = P.vz = 0;
  await sleep(220);
  E.setTarget(cov.x, P.y, cov.z); P.dashCd = 0; P.dashT = 0; P.stamina = 100; E.dash();
  let cs = null; for (const so of E.solids) { if (Math.abs(so.x - cov.x) < 0.05 && Math.abs(so.z - cov.z) < 0.05) { cs = so; break; } }
  let rockStun = 0, minGap = 99;
  for (let i = 0; i < 14; i++) { await sleep(80); E.setTarget(cov.x, P.y, cov.z); rockStun = Math.max(rockStun, gp.stun().length); minGap = Math.min(minGap, Math.hypot(P.x - cov.x, P.z - cov.z) - (cs ? cs.r : cov.r * 0.5) - P.len * 0.30); }
  release();
  out.rock = { stun: rockStun, minGap: +minGap.toFixed(2), alive: P.alive, solids: E.solids.length, covers: E.covers.length, y: +P.y.toFixed(2), top: +cov.top.toFixed(2) };
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""


# --------------------------------------------------------------------------- v7.0 B daily tasks / achievements (GP-004 / GP-005)
GP_HELPERS = r"""
  var __gp$ = (id) => document.getElementById(id);
  var __gpRect = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
      vis: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity >= 0.05 && r.width > 2 && r.height > 2 }; };
  var __gpAudit = (ids) => { const out = {}; for (const id of ids) { const r = __gpRect(id); if (r && r.vis) out[id] = r; }
    const keys = Object.keys(out), overlaps = [];
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = out[keys[i]], b = out[keys[j]], ea = __gp$(keys[i]), eb = __gp$(keys[j]);
      if (ea.contains(eb) || eb.contains(ea)) continue;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 1 && oy > 1) overlaps.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1)]); }
    const vw = innerWidth, vh = innerHeight, outOfView = [];
    for (const k of keys) { const a = out[k]; if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > vw + 0.5 || a.y + a.h > vh + 0.5) outOfView.push(k); }
    return { rects: out, overlaps: overlaps, outOfView: outOfView, scrollW: document.documentElement.scrollWidth, vw: vw, vh: vh };
  };
  var __gpAchDiag = () => { const $ = __gp$, items = [...document.querySelectorAll('#ach-grid .ach-item')], pn = document.querySelector('.ach-panel').getBoundingClientRect();
    const sc = document.querySelector('.ach-scroll');
    return { visible: !$('ach').classList.contains('hidden'), progress: $('ach-progress').textContent, items: items.length,
      onItems: items.filter(e => e.classList.contains('on')).length, first: items[0] ? items[0].textContent : '', last: items[items.length - 1] ? items[items.length - 1].textContent : '',
      locked: items.filter(e => !e.classList.contains('on')).map(e => e.getAttribute('data-ach') + ':' + (e.querySelector('.ai-st') ? e.querySelector('.ai-st').textContent : '')),
      onIds: items.filter(e => e.classList.contains('on')).map(e => e.getAttribute('data-ach')),
      panel: [+pn.x.toFixed(1), +pn.y.toFixed(1), +pn.width.toFixed(1), +pn.height.toFixed(1)],
      inView: pn.x >= -0.5 && pn.y >= -0.5 && pn.right <= innerWidth + 0.5 && pn.bottom <= innerHeight + 0.5,
      scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
      scroll: { cw: sc.clientWidth, sw: sc.scrollWidth, ch: sc.clientHeight, sh: sc.scrollHeight },
      gridCols: getComputedStyle($('ach-grid')).gridTemplateColumns.split(' ').length };
  };
  var __gpCopy = () => {
    const E = window.__evo, allow = { '鲸鲨': 1, '大白鲨': 1, '虎鲸': 1 };
    const pool = E.daily.pool(), defs = E.ach.defs();
    const copy = pool.map(t => t.text).join('\n') + '\n' + defs.map(d => d.name + ' ' + d.desc).join('\n');
    const banned = E.STAGES.slice(1, 20).map(s => s.name).filter(n => !allow[n]);
    return { spoilerHits: banned.filter(n => copy.indexOf(n) >= 0), routeHits: ['→', '下一形态', '解锁能力', '路线', '？？？'].filter(w => copy.indexOf(w) >= 0),
      texts: pool.map(t => t.text).concat(defs.map(d => d.name + '：' + d.desc)) };
  };
  var __gpHudIds = ['daily', 'hud-tl', 'hud-tr', 'hud-me', 'btn-lb', 'lock-info', 'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap'];
"""

GP_D_START = GP_HELPERS + r"""(async () => {
  const $ = __gp$, E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(150);
  const st = E.daily.state();
  const p1 = E.daily.plan(), p2 = E.daily.plan(), p3 = E.daily.plan('2026-01-01'), p4 = E.daily.plan('2027-06-15');
  const out = { date: st.date, today: E.daily.today(), slots: st.slots.map(s => s.id), done: st.slots.map(s => s.done), progs: st.slots.map(s => s.prog),
    list: st.list, serial: st.serial, folded: st.folded, doneCount: st.doneCount, kinds: st.kinds, zones: st.zones, saved: !!st.saved,
    poolN: E.daily.pool().length, poolIds: E.daily.pool().map(t => t.id), poolMax: Math.max.apply(null, E.daily.pool().map(t => t.reward)), poolMin: Math.min.apply(null, E.daily.pool().map(t => t.reward)),
    poolXp: E.daily.pool().map(t => t.id).length,
    planStable: p1.join(',') === p2.join(',') && p1.join(',') === st.list.join(',') && st.list.slice(0, 3).join(',') === st.slots.map(s => s.id).join(','),
    planPerm: p1.slice().sort().join(',') === st.list.slice().sort().join(','),
    planVaries: [p3.join(','), p4.join(',')].filter(x => x !== p1.join(',')).length,
    hdr: $('daily-head') ? $('daily-head').textContent.replace(/\s+/g, ' ').trim() : null,
    rows: [...document.querySelectorAll('#daily-list .dl-row')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    foldArrow: $('daily-fold') ? $('daily-fold').textContent : null, ariaExp: $('daily-head') ? $('daily-head').getAttribute('aria-expanded') : null,
    copy: __gpCopy(), defsN: E.ach.defs().length, achHidden: $('ach').classList.contains('hidden'),
    btnAchStart: $('btn-ach-start') ? $('btn-ach-start').textContent.replace(/\s+/g, ' ').trim() : null,
    btnAchStartVis: !!__gpRect('btn-ach-start') && __gpRect('btn-ach-start').vis, btnAchOverHidden: !__gpRect('btn-ach-over') || !__gpRect('btn-ach-over').vis,
    btnLbStartVis: !!__gpRect('btn-lb-start') && __gpRect('btn-lb-start').vis,
    achInHud: [...document.querySelectorAll('#hud button')].filter(b => /成就/.test(b.textContent || '')).length,
    scrollW: document.documentElement.scrollWidth, vw: innerWidth };
  return JSON.stringify(out);
})()"""

GP_D_RELOAD = GP_HELPERS + r"""(() => {
  const $ = __gp$, E = window.__evo;
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  const st = E.daily.state();
  return JSON.stringify({ date: st.date, slots: st.slots.map(s => s.id), progs: st.slots.map(s => s.prog), done: st.slots.map(s => s.done),
    serial: st.serial, doneCount: st.doneCount, kinds: st.kinds, zones: st.zones, list: st.list, saved: !!st.saved, folded: st.folded });
})()"""

GP_D_FLOW = GP_HELPERS + r"""(async () => {
  const $ = __gp$, E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.startGame();
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.predT = 1e9;
  await sleep(350);
  P.invuln = 1e9; P.stamina = 100; P.hp = P.maxHp;
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  const out = {};
  E.daily.setSlots(['evolve2', 'eat15', 'combo5']);
  const list = E.daily.state().list, refillId = list[3];
  const s0 = { score: P.score, xp: P.xp, stage: P.stage };
  E.evolve(); await sleep(120);
  out.a1 = { score: P.score, xp: P.xp, stage: P.stage, prog: E.daily.state().slots[0].prog, done: E.daily.state().slots[0].done, doneCount: E.daily.state().doneCount };
  E.evolve(); await sleep(180);
  out.a2 = { score: P.score, xp: P.xp, stage: P.stage, need: P.need, prog: E.daily.state().slots[0].prog, done: E.daily.state().slots[0].done,
    doneCount: E.daily.state().doneCount, toast: $('toast').textContent, toastShow: $('toast').classList.contains('show'),
    progs: E.daily.state().slots.map(s => s.prog), rows: [...document.querySelectorAll('#daily-list .dl-row')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    hdrCount: $('daily-count').textContent, saved: !!JSON.parse(localStorage.getItem('fish_evo.daily.v1') || 'null') };
  await sleep(2900);
  out.a3 = { slots: E.daily.state().slots.map(s => ({ id: s.id, prog: s.prog, done: s.done })), serial: E.daily.state().serial, refillId: refillId };
  for (let i = 0; i < 5; i++) { const f = E.spawnAt('shrimp', 1, P.x + 2.2, P.y, 1, P.z); if (f) E.eat(f, f.len * f.scale); }
  await sleep(160);
  out.a4 = { combo: P.combo, xp: P.xp, score: P.score, stage: P.stage, need: P.need,
    slots: E.daily.state().slots.map(s => ({ id: s.id, prog: s.prog, done: s.done })), doneCount: E.daily.state().doneCount,
    rows: [...document.querySelectorAll('#daily-list .dl-row')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    eatenAch: E.ach.state().stats.eaten, banner: E.ach.banner() };
  // 冲刺距离（真实按键 + 冲刺）
  E.daily.setSlots(['dash300', 'zones3', 'dodge2']);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', bubbles: true }));
  for (let i = 0; i < 3; i++) { P.dashCd = 0; P.stamina = 100; E.dash(); await sleep(600); }
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW', bubbles: true }));
  await sleep(500);
  out.a5 = { dashProg: E.daily.state().slots[0].prog, dashes: E.ach.state().stats.dashes,
    slots: E.daily.state().slots.map(s => ({ id: s.id, prog: s.prog, done: s.done })) };
  // 形态 9 级后传送遍历 5 个海域（真实 zone 中心；toast/海域条与正式游玩一致）
  for (let i = 0; i < 9; i++) E.evolve();
  await sleep(250);
  const zs = (window.__zones && window.__zones.zones ? window.__zones.zones : []).map(z => ({ kind: z.kind, x: z.x, z: z.z }));
  out.zones = zs.map(z => z.kind);
  for (const z of zs) { P.x = z.x; P.z = z.z; P.y = E.playerMinY(z.x, z.z) + 2.5; await sleep(420); }
  await sleep(350);
  out.a6 = { zonesProg: E.daily.state().slots[1].prog, zonesDone: E.daily.state().slots[1].done, z5: !!E.ach.state().stats.flags.zones5,
    unlocked: Object.keys(E.ach.state().unlocked), stage: P.stage, slots: E.daily.state().slots.map(s => ({ id: s.id, prog: s.prog, done: s.done })),
    savedSlots: (JSON.parse(localStorage.getItem('fish_evo.daily.v1') || 'null') || {}).slots };
  out.s0 = s0; out.errs = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP_D_ROLLOVER = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo;
  localStorage.setItem('fish_evo.daily.v1', JSON.stringify({ v: 1, date: '2020-01-01', list: ['eat15', 'combo5', 'combo8'], serial: 3,
    kinds: ['tang', 'clown'], zones: ['core', 'wreck'], doneCount: 2,
    slots: [{ id: 'eat15', prog: 15, done: true, doneAt: 1 }, { id: 'combo5', prog: 5, done: true, doneAt: 1 }, { id: 'combo8', prog: 2, done: false, doneAt: 0 }] }));
  return JSON.stringify({ staleDate: JSON.parse(localStorage.getItem('fish_evo.daily.v1')).date });
})()"""

GP_D_DODGE = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  E.startGame();
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.predT = 1e9; E.game.safeT = 0;
  await sleep(350);
  P.invuln = 1e9; P.stamina = 100; P.hp = P.maxHp;
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.daily.setSlots(['dodge2', 'sneak2', 'eat15']);
  const out = { dodges0: E.ach.state().stats.dodges, log: [] };
  const waitFor = async (fn, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await sleep(100); if (fn()) return true; } return false; };
  const dist = (a) => Math.hypot(a.x - P.x, a.z - P.z);
  for (let k = 0; k < 2; k++) {
    const sh = E.spawnAt('shark', 1.0, P.x + 6, P.y, 1, P.z);
    const sawChase = await waitFor(() => { const pi = E.predInfo(sh); return pi && pi.chasing; }, 6000);
    const d0 = dist(sh);
    const score0 = P.score, xp0 = P.xp, need0 = P.need;
    E.setStealth(true); P.stamina = 100;
    { const dx = P.x - sh.x, dz = P.z - sh.z, d = Math.hypot(dx, dz) || 1; P.x += dx / d * 17; P.z += dz / d * 17; }
    const t0 = performance.now(); let minD = 999, guard = 0, got = false;
    while (performance.now() - t0 < 6500) {
      await sleep(120);
      let d = dist(sh);
      if (d < 12 && guard++ < 6) { const dx = P.x - sh.x, dz = P.z - sh.z, dd = Math.hypot(dx, dz) || 1; P.x += dx / dd * 5; P.z += dz / dd * 5; P.stamina = 100; }
      d = dist(sh); if (d < minD) minD = d;
      if (E.ach.state().stats.dodges > out.dodges0 + k) { got = true; break; }
    }
    out.log.push({ sawChase: sawChase, d0: +d0.toFixed(1), dMin: +minD.toFixed(1), got: got, dodges: E.ach.state().stats.dodges,
      dScore: P.score - score0, dXp: P.xp - xp0, need0: need0, stage: P.stage, stealth: P.stealth, evoCleanCur: E.ach.state().stats.cleanCur,
      slots: E.daily.state().slots.map(s => ({ id: s.id, prog: s.prog, done: s.done })), doneCount: E.daily.state().doneCount,
      toast: $('toast').textContent, rows: [...document.querySelectorAll('#daily-list .dl-row')].map(e => e.textContent.replace(/\s+/g, ' ').trim()) });
    if (sh) E.fishSys.remove(sh);
    E.setStealth(false);
    await sleep(300);
  }
  out.final = { dodges: E.ach.state().stats.dodges, slots: E.daily.state().slots.map(s => ({ id: s.id, prog: s.prog, done: s.done })),
    doneCount: E.daily.state().doneCount, score: P.score, xp: P.xp, doneTodayAch: E.ach.state().unlocked, errs: window.__errs || [] };
  return JSON.stringify(out);
})()"""

GP_A_START = GP_HELPERS + r"""(async () => {
  const $ = __gp$, E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(150);
  const out = { achHidden0: $('ach').classList.contains('hidden') };
  const bs = $('btn-ach-start'), br = bs.getBoundingClientRect();
  out.startBtn = { vis: __gpRect('btn-ach-start').vis, text: bs.textContent.replace(/\s+/g, ' ').trim(),
    inView: br.x >= -0.5 && br.y >= -0.5 && br.right <= innerWidth + 0.5 && br.bottom <= innerHeight + 0.5, scrollW: document.documentElement.scrollWidth, vw: innerWidth };
  out.achInHudBtn = [...document.querySelectorAll('#hud button')].filter(b => /成就/.test(b.textContent || '')).length;
  bs.click(); await sleep(200);
  out.panel0 = __gpAchDiag();
  out.state0 = { unlocked: Object.keys(E.ach.state().unlocked).length, eaten: E.ach.state().stats.eaten, saved: !!localStorage.getItem('fish_evo.ach.v1') };
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(160);
  out.closedEsc = $('ach').classList.contains('hidden');
  // 开局 + 强制显示昵称胶囊/锁定条，量 HUD（今日任务 + 其它块）不重叠
  $('btn-start').click(); await sleep(300);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.predT = 1e9;
  P.invuln = 1e9;
  await sleep(700);
  const hm = $('hud-me'); if (hm) { hm.classList.add('show'); $('hud-nick').textContent = '深海旅人#1234'; $('hud-rank').textContent = '#12'; }
  const li = $('lock-info'); li.textContent = '🎯 龙胆石斑鱼 · 12.4m · 危险'; li.style.transition = 'none'; li.style.opacity = '1'; li.classList.add('show');
  const ht = $('hint'); if (ht) ht.style.display = 'none';
  await sleep(800);   // 等 hud-me 入场动画（0.58s）走完再量 rect
  out.hudFolded = E.daily.state().folded;
  out.hud = __gpAudit(__gpHudIds);
  out.dailyRows = [...document.querySelectorAll('#daily-list .dl-row')].length;
  out.dailyHead = $('daily-head').textContent.replace(/\s+/g, ' ').trim();
  out.started = E.game.started;
  out.errs = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP_A_FLOW = GP_HELPERS + r"""(async () => {
  const $ = __gp$, E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { steps: {} };
  out.steps.eat = (async () => {
    // 吃 10 条同种虾（真实 eatFish）：第 10 条 → 大快朵颐 解锁 + 横幅
    for (let i = 0; i < 10; i++) { const f = E.spawnAt('shrimp', 1, P.x + 2.2, P.y, 1, P.z); if (f) E.eat(f, f.len * f.scale); }
    await sleep(350);
    return { eaten: E.ach.state().stats.eaten, unlocked: Object.keys(E.ach.state().unlocked), banner: E.ach.banner(),
      bannerName: $('ach-banner-name').textContent, saved: !!JSON.parse(localStorage.getItem('fish_evo.ach.v1') || 'null').unlocked.eat10,
      stage: P.stage, cleanCur: E.ach.state().stats.cleanCur, cleanBest: E.ach.state().stats.cleanBest, score: P.score, xp: P.xp };
  })();
  out.steps.eat2 = await out.steps.eat;
  await sleep(2900);
  out.steps.afterBanner = { banner: E.ach.banner(), queue: E.ach.state().queue };
  // 形态 5（累计 cleanCur 已 ≥3 → clean3 亦解锁）
  for (let i = 0; i < 3; i++) E.evolve();
  await sleep(200);
  out.steps.stage5 = { stage: P.stage, unlocked: Object.keys(E.ach.state().unlocked), cleanCur: E.ach.state().stats.cleanCur };
  // 受伤 → 无伤连击清零
  const sh = E.spawnAt('shark', 1.0, P.x + 3.2, P.y, 1, P.z);
  P.invuln = 0; E.bite(sh, sh.len * sh.scale); await sleep(120);
  out.steps.hurt = { cleanCur: E.ach.state().stats.cleanCur, cleanBest: E.ach.state().stats.cleanBest, hp: P.hp };
  if (sh) E.fishSys.remove(sh);
  P.invuln = 1e9; P.hp = P.maxHp;
  // 尝试 10 种不同的鱼（含 apex 或 之后单独吃）
  const kinds = ['sardine', 'clown', 'tang', 'yellowtail', 'butterfly', 'angel', 'wrasse', 'triggerfish', 'snapper', 'lionfish'];
  for (const k of kinds) { const f = E.spawnAt(k, 0.5, P.x + 2.2, P.y, 1, P.z); if (f) E.eat(f, f.len * f.scale); }
  await sleep(250);
  out.steps.species10 = { sp: Object.keys(E.ach.state().stats.species).length, unlocked: Object.keys(E.ach.state().unlocked), score: P.score, stage: P.stage };
  // apex（大白鲨/鲸鲨/虎鲸之一）
  const orc = E.spawnAt('orca', 1.0, P.x + 3.0, P.y, 1, P.z);
  if (orc) E.eat(orc, orc.len * orc.scale);
  await sleep(200);
  out.steps.apex = { apex: !!E.ach.state().stats.flags.apex, unlocked: Object.keys(E.ach.state().unlocked) };
  // 单局 5000 分
  P.score = 5000;
  { const f = E.spawnAt('shrimp', 1, P.x + 2.2, P.y, 1, P.z); if (f) E.eat(f, f.len * f.scale); }
  await sleep(250);
  out.steps.score5000 = { score: P.score, scoreBest: E.ach.state().stats.scoreBest, unlocked: Object.keys(E.ach.state().unlocked) };
  // 冲刺 100 次
  for (let i = 0; i < 100; i++) { P.dashCd = 0; P.stamina = 100; E.dash(); }
  await sleep(200);
  out.steps.dash100 = { dashes: E.ach.state().stats.dashes, unlocked: Object.keys(E.ach.state().unlocked), banner: E.ach.banner() };
  // 掠食者 10 次：先把计数设为 9，再由一次真实甩掉触发
  E.ach.state().stats.dodges = 9;
  E.game.safeT = 0; P.stamina = 100;
  { const sh2 = E.spawnAt('shark', 1.0, P.x + 6, P.y, 1, P.z);
    const waitFor = async (fn, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await sleep(100); if (fn()) return true; } return false; };
    const saw = await waitFor(() => { const pi = E.predInfo(sh2); return pi && pi.chasing; }, 6000);
    E.setStealth(true);
    { const dx = P.x - sh2.x, dz = P.z - sh2.z, d = Math.hypot(dx, dz) || 1; P.x += dx / d * 17; P.z += dz / d * 17; }
    const t0 = performance.now(); let guard = 0;
    while (performance.now() - t0 < 6500) {
      await sleep(120);
      let d = Math.hypot(sh2.x - P.x, sh2.z - P.z);
      if (d < 12 && guard++ < 6) { const dx = P.x - sh2.x, dz = P.z - sh2.z, dd = Math.hypot(dx, dz) || 1; P.x += dx / dd * 5; P.z += dz / dd * 5; P.stamina = 100; }
      if (E.ach.state().stats.dodges > 9) break;
    }
    if (sh2) E.fishSys.remove(sh2);
    E.setStealth(false);
    out.steps.dodge10 = { saw: saw, dodges: E.ach.state().stats.dodges, unlocked: Object.keys(E.ach.state().unlocked), stealth: false, cleanCur: E.ach.state().stats.cleanCur };
  }
  // 形态 15 / 20
  while (P.stage < 20) E.evolve();
  await sleep(250);
  out.steps.stage20 = { stage: P.stage, name: P.f ? P.f.kind : null, unlocked: Object.keys(E.ach.state().unlocked) };
  // 踏遍五海（一局内到过全部 5 区）
  const zs = (window.__zones && window.__zones.zones ? window.__zones.zones : []).map(z => ({ kind: z.kind, x: z.x, z: z.z }));
  for (const z of zs) { P.x = z.x; P.z = z.z; P.y = E.playerMinY(z.x, z.z) + 2.5; await sleep(420); }
  await sleep(300);
  out.steps.zones5 = { z5: !!E.ach.state().stats.flags.zones5, unlocked: Object.keys(E.ach.state().unlocked), zones: zs.map(z => z.kind) };
  out.achState = { unlocked: Object.keys(E.ach.state().unlocked), stats: { eaten: E.ach.state().stats.eaten, dashes: E.ach.state().stats.dashes, dodges: E.ach.state().stats.dodges,
    cleanBest: E.ach.state().stats.cleanBest, maxStage: E.ach.state().stats.maxStage, scoreBest: E.ach.state().stats.scoreBest, sp: Object.keys(E.ach.state().stats.species).length,
    flags: E.ach.state().stats.flags } };
  E.showOver(); await sleep(300);
  const overBtn = $('btn-ach-over');
  out.over = { visible: !$('over').classList.contains('hidden'), btnVis: !!__gpRect('btn-ach-over') && __gpRect('btn-ach-over').vis, btnText: overBtn ? overBtn.textContent.replace(/\s+/g, ' ').trim() : null,
    buttons: [...document.querySelectorAll('#over button')].map(b => b.textContent.trim()) };
  overBtn.click(); await sleep(250);
  out.panel = __gpAchDiag();
  out.achBadge = [...document.querySelectorAll('.ach-btn-n')].map(e => e.textContent);
  $('ach-close').click(); await sleep(150);
  out.closedX = $('ach').classList.contains('hidden');
  overBtn.click(); await sleep(200);
  const ae = $('ach'); ae.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(150);
  out.closedBackdrop = $('ach').classList.contains('hidden');
  out.errs = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP_A_RELOAD = r"""(() => {
  const $ = (id) => document.getElementById(id), E = window.__evo;
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  const s = E.ach.state(), saved = JSON.parse(localStorage.getItem('fish_evo.ach.v1') || 'null') || {};
  return JSON.stringify({ unlocked: Object.keys(s.unlocked), savedUnlocked: Object.keys(saved.unlocked || {}), eaten: s.stats.eaten, dashes: s.stats.dashes, dodges: s.stats.dodges,
    maxStage: s.stats.maxStage, scoreBest: s.stats.scoreBest, sp: Object.keys(s.stats.species).length, flags: s.stats.flags,
    badge: [...document.querySelectorAll('.ach-btn-n')].map(e => e.textContent) });
})()"""

GP_M_FLOW = GP_HELPERS + r"""(async () => {
  const $ = __gp$, E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(150);
  const out = {};
  $('btn-ach-start').click(); await sleep(250);
  out.panel0 = __gpAchDiag();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(160);
  out.closedEsc = $('ach').classList.contains('hidden');
  $('btn-start').click(); await sleep(300);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.predT = 1e9; P.invuln = 1e9;
  await sleep(700);
  const hm = $('hud-me'); if (hm) { hm.classList.add('show'); $('hud-nick').textContent = '深海旅人#1234'; $('hud-rank').textContent = '#12'; }
  const li = $('lock-info'); li.textContent = '🎯 龙胆石斑鱼 · 12.4m · 危险'; li.style.transition = 'none'; li.style.opacity = '1'; li.classList.add('show');
  const ht = $('hint'); if (ht) ht.style.display = 'none';
  await sleep(800);   // 等 hud-me 入场动画（0.58s）走完再量 rect
  out.folded0 = E.daily.state().folded;
  out.hudCollapsed = __gpAudit(__gpHudIds);
  out.rowsCollapsed = [...document.querySelectorAll('#daily-list .dl-row')].filter(e => e.getBoundingClientRect().height > 2).length;
  $('daily-head').click(); await sleep(300);
  out.folded1 = E.daily.state().folded;
  out.hudExpanded = __gpAudit(__gpHudIds);
  out.rowsExpanded = [...document.querySelectorAll('#daily-list .dl-row')].map(e => e.textContent.replace(/\s+/g, ' ').trim());
  out.headText = $('daily-head').textContent.replace(/\s+/g, ' ').trim();
  // 折叠状态记住（localStorage）：刷新后仍展开
  out.uiSaved = JSON.parse(localStorage.getItem('fish_evo.daily.ui.v1') || 'null');
  // 解锁一个成就 → 横幅在手机视口内 + 不压今日任务（收起后量）
  $('daily-head').click(); await sleep(200);
  for (let i = 0; i < 5; i++) E.evolve();
  await sleep(350);
  out.banner = E.ach.banner();
  out.unlocked = Object.keys(E.ach.state().unlocked);
  out.panelProgress = $('ach-progress').textContent;
  await sleep(2800);
  out.bannerAfter = E.ach.banner();
  E.showOver(); await sleep(300);
  out.overBtn = { vis: !!__gpRect('btn-ach-over') && __gpRect('btn-ach-over').vis, text: $('btn-ach-over').textContent.replace(/\s+/g, ' ').trim() };
  $('btn-ach-over').click(); await sleep(250);
  out.panel1 = __gpAchDiag();
  $('ach-close').click(); await sleep(150);
  out.closedX = $('ach').classList.contains('hidden');
  out.errs = window.__errs || [];
  return JSON.stringify(out);
})()"""


# --------------------------------------------------------------------------- v7.4 C 组：深海巨兽（GP-006）/ 游戏模式（GP-007）
GP3_SHARED = r"""
  var __p3$ = (id) => document.getElementById(id);
  var __p3sleep = (ms) => new Promise(r => setTimeout(r, ms));
  var __p3wait = async (fn, ms, step) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await __p3sleep(step || 80); } return null; };
  var __p3rect = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), vis: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity >= 0.05 && r.width > 2 && r.height > 2 }; };
  var __p3audit = (ids) => { const out = {}; for (const id of ids) { const r = __p3rect(id); if (r && r.vis) out[id] = r; }
    const keys = Object.keys(out), overlaps = [];
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = out[keys[i]], b = out[keys[j]], ea = __p3$(keys[i]), eb = __p3$(keys[j]);
      if (ea.contains(eb) || eb.contains(ea)) continue;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 1 && oy > 1) overlaps.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1)]); }
    const vw = innerWidth, vh = innerHeight, outOfView = [];
    for (const k of keys) { const a = out[k]; if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > vw + 0.5 || a.y + a.h > vh + 0.5) outOfView.push(k); }
    return { rects: out, overlaps: overlaps, outOfView: outOfView, scrollW: document.documentElement.scrollWidth, vw: vw, vh: vh }; };
  var __p3HudIds = ['hud-tl', 'hud-tr', 'hud-me', 'hidden-tag', 'combo-tag', 'toast', 'lock-info', 'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap', 'daily'];
  var __p3showHud = (on) => {
    const $ = __p3$;
    if (on) {
      const hm = $('hud-me'); if (hm) { hm.classList.add('show'); $('hud-nick').textContent = '深海旅人#1234'; $('hud-rank').textContent = '#12'; }
      const ht = $('hidden-tag'); if (ht) { ht.textContent = '🫥 隐蔽中 · 体力 -10/s · 约 26s · 海藻 ×1.8 · 被察觉约 9.2m'; ht.style.transition = 'none'; ht.style.opacity = '1'; ht.classList.add('show'); }
      const ct = $('combo-tag'); if (ct) { ct.innerHTML = '连吃 ×6<small>得分 ×1.75</small>'; ct.style.transition = 'none'; ct.style.opacity = '1'; ct.classList.add('show'); }
      const t = $('toast'); if (t) { t.textContent = '⚠ 深海巨兽蓄力冲撞！快冲刺躲开'; t.style.transition = 'none'; t.style.opacity = '1'; t.classList.add('show'); }
      const h = $('hint'); if (h) h.style.display = 'none';
      const li = $('lock-info'); if (li) { li.textContent = '🎯 龙胆石斑鱼 · 12.4m · 危险'; li.style.transition = 'none'; li.style.opacity = '1'; li.classList.add('show'); }
    } else {
      const ht = $('hidden-tag'); if (ht) ht.classList.remove('show');
      const ct = $('combo-tag'); if (ct) ct.classList.remove('show');
      const li = $('lock-info'); if (li) li.classList.remove('show');
      const t = $('toast'); if (t) { t.style.opacity = ''; t.style.transition = ''; }
    }
  };
  var __p3arena = (E) => { let best = null; for (let k = 0; k < 900; k++) { const ang = k * 2.399963, rr = k === 0 ? 0 : 3 * Math.sqrt(k); const x = Math.round(48 + Math.cos(ang) * rr), z = Math.round(-68 + Math.sin(ang) * rr); if (Math.abs(x) > 92 || Math.abs(z) > 92) continue; let clear = 99; for (const so of E.solids) { const dd = Math.hypot(x - so.x, z - so.z) - so.r; if (dd < clear) clear = dd; } for (const c of E.covers) { const dd = Math.hypot(x - c.x, z - c.z) - c.r; if (dd < clear) clear = dd; } if (clear > 12) { best = { x: x, z: z }; break; } } return best || { x: 48, z: -68 }; };
"""

GP3_BOSS_JS = GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, wait = __p3wait, E = window.__evo, P = E.player, G = E.game, B = E.boss, gp = E.gp;
  const out = {};
  const arena = __p3arena(E);
  const release = () => $('scene').dispatchEvent(new PointerEvent('pointerup', { pointerId: 0, bubbles: true, clientX: 0, clientY: 0 }));
  const clean = async (freezeEvent) => {
    gp.clearPickups(); gp.endDyn(true);
    for (const f of E.fishSys.list.slice()) E.fishSys.remove(f);
    G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; if (freezeEvent) G.eventT = 1e9; G.safeT = 0;
    P.inkT = 0; P.magnetT = 0; P.vitalT = 0; P.powerT = 0; P.frenzyT = 0; P.shieldT = 0;
    P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 5.0; P.vx = P.vy = P.vz = 0;
    P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100; P.dashCd = 0; P.dashT = 0; P.combo = 0; P.comboT = 0;
    release(); await sleep(220);
  };
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(150);
  E.mode.set('classic');
  E.startGame(); await sleep(400);
  await clean(true);
  out.consts = B.consts;
  out.initial = { phase: B.state().phase, nextT: B.state().nextT, count: B.state().count, armed8: B.state().armed8 };
  for (let i = 0; i < 8; i++) { E.evolve(); await sleep(40); }
  await sleep(200);
  P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100;
  out.arm = { stage: P.stage, len: +P.len.toFixed(2), armed8: B.state().armed8, nextT: B.state().nextT, count: B.state().count, phase: B.state().phase, need: P.need, maxHp: P.maxHp };
  // (1) 预警（3s 参数）→ 出现 + 血条
  B.setNextT(999);
  const s0 = B.schedule(0.35);
  await sleep(60);
  out.warn = { ret: s0, phase: B.state().phase, lead: B.state().lead, toast: $('toast').textContent, toastShow: $('toast').classList.contains('show'), barShow: B.state().bar.show };
  const act = await wait(() => { const s = B.state(); return s.phase === 'active' ? s : null; }, 3500, 80);
  await sleep(140);
  const st = B.state();
  out.active = { phase: st.phase, kind: st.kind, name: st.name, fl: st.f && st.f.fl, hp: st.hp, maxHp: st.maxHp, life: st.life, count: st.count, bar: st.bar, toast: $('toast').textContent,
    seen: !!act, vw: innerWidth, vh: innerHeight };
  // HUD 重叠审计：巨兽血条 + 全部 HUD 块（桌面 / 手机）
  __p3showHud(true);
  await sleep(800);
  out.hud = __p3audit(__p3HudIds.concat(['boss-bar']));
  __p3showHud(false);
  B.setChargeCd(999);
  // (2) 追击 + 速度（略快于玩家巡游 ×1.08；慢于冲刺 ×2.15）
  B.placeAhead(12);
  await sleep(140);
  const c0 = B.state(), d0 = Math.hypot(c0.f.x - P.x, c0.f.y - P.y, c0.f.z - P.z);
  await sleep(1500);
  const c1 = B.state(), d1 = Math.hypot(c1.f.x - P.x, c1.f.y - P.y, c1.f.z - P.z);
  out.chase = { d0: +d0.toFixed(2), d1: +d1.toFixed(2), spd: +E.STAGES[P.stage].speed.toFixed(2), baseSpeed: c1.f.baseSpeed, speed: c1.f.speed, speedK: B.consts.speedK, chargeSpeedK: B.consts.chargeSpeedK };
  // (3) 冲刺撞击扣 1 点
  P.dashT = 0; P.dashCd = 0; P.stamina = 100;
  B.placeAhead(5.5); await sleep(60);
  const hpA = B.state().hp; E.dash();
  const hitS = await wait(() => { const s = B.state(); return s.hp < hpA ? s : null; }, 1800, 60);
  out.dashHit = hitS ? { hpBefore: hpA, hp: hitS.hp, maxHp: hitS.maxHp, fill: hitS.bar.fill, hpText: hitS.bar.hpText, dashHitCd: hitS.dashHitCd } : { hpBefore: hpA, phase: B.state().phase };
  // (4) 击杀（余血设为 2 缩短流程；每次命中也走真实 dash 撞击判定）→ +3000 分 +3 经验 + 金色粒子/震动 + toast
  B.setHp(2);
  const sc0 = P.score, xp0 = P.xp, st0 = P.stage;
  let kill = null;
  for (let k = 0; k < 8 && !kill; k++) {
    if (B.state().phase !== 'active') { kill = B.state(); break; }
    P.dashT = 0; P.dashCd = 0; P.stamina = 100; B.placeAhead(5.5); await sleep(120);
    if (B.state().phase !== 'active') { kill = B.state(); break; }
    const hpB = B.state().hp; E.dash();
    const kk = await wait(() => { const s = B.state(); return s.phase !== 'active' ? s : (s.hp < hpB ? { hp: s.hp } : null); }, 1500, 60);
    if (kk && kk.phase === 'idle') kill = kk;
  }
  await sleep(60);
  const ks = kill || B.state();
  out.kill = { phase: ks.phase, count: ks.count, lastKill: ks.lastKill, scoreDelta: P.score - sc0, xp: P.xp, xpDelta: P.xp - xp0, stageDelta: P.stage - st0, toast: $('toast').textContent,
    barShow: ks.bar.show, barHasClass: ks.bar.hasClass, evoParts: E.evoParts.length, fxKids: $('fx').children.length, quakeClass: $('scene').classList.contains('boss-quake') };
  // (5) 第二只：周期性冲撞预警 → 撞到扣 20% 最大生命 → 巨力吞杀
  B.setNextT(999); const sch2 = B.schedule(0.2);
  const a2 = await wait(() => { const s = B.state(); return s.phase === 'active' ? s : null; }, 2500, 80);
  await sleep(100);
  const s2 = B.state();
  out.second = { sched: sch2, seen: !!a2, phase: s2.phase, count: s2.count, hp: s2.hp, maxHp: s2.maxHp, kind: s2.kind };
  P.invuln = 0; P.hp = P.maxHp; P.shieldT = 0; P.stealth = false;
  B.setChargeCd(0.05); B.placeAhead(9);
  let warnSeen = null, hitP = null;
  for (let i = 0; i < 110; i++) {
    await sleep(80); const s = B.state();
    if (!warnSeen && s.charge === 'warn') { await sleep(220); warnSeen = { charge: s.charge, toast: $('toast').textContent, charging: B.state().bar.charging }; }
    if (P.hp < P.maxHp) { hitP = { hp: +P.hp.toFixed(1), maxHp: P.maxHp, invuln: +P.invuln.toFixed(2), hurt: $('hurt').classList.contains('on'), charge: s.charge, hitCd: s.hitCd }; break; }
  }
  out.charge = { warnSeen: warnSeen, hit: hitP, expectDmg: Math.round(P.maxHp * 0.2) };
  P.invuln = 1e9; P.hp = P.maxHp; P.powerT = 8; P.xp = 0;
  const sc2 = P.score, eaten0 = P.eaten;
  B.placeAhead(4);
  await wait(() => B.state().phase !== 'active', 1800, 80);
  await sleep(100);
  out.eat = { phase: B.state().phase, count: B.state().count, lastKill: B.state().lastKill, scoreDelta: P.score - sc2, xp: P.xp, eatenDelta: P.eaten - eaten0, toast: $('toast').textContent, barShow: B.state().bar.show };
  P.powerT = 0;
  // (6) 每局至多 2 次
  B.setNextT(0.05); await sleep(900);
  out.max2 = { nextT: B.state().nextT, count: B.state().count, phase: B.state().phase, canSchedule: B.schedule(0.2) };
  // (7) 新一局：首次进化到 stage≥8 → 60–90s 排程；拨到 0.25 → 3s 预警 → 出现 → 45s 寿命（拨到 0.3）自行离去；与掠食者潮互斥
  E.startGame(); await sleep(350);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.safeT = 0;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 5.0; P.vx = P.vy = P.vz = 0; P.invuln = 1e9; release(); await sleep(200);
  for (let i = 0; i < 8; i++) { E.evolve(); await sleep(35); }
  const arm2 = B.state();
  out.arm2 = { armed8: arm2.armed8, nextT: arm2.nextT, count: arm2.count };
  B.setNextT(0.25);
  out.auto = await wait(() => { const s = B.state(); return s.phase === 'warn' ? { phase: s.phase, lead: s.lead, t: s.t, toast: $('toast').textContent } : null; }, 2500, 80);
  out.auto2 = await wait(() => { const s = B.state(); return s.phase === 'active' ? { phase: s.phase, count: s.count, life: s.life, toast: $('toast').textContent, barShow: B.state().bar.show } : null; }, 9000, 100);
  B.setChargeCd(999);
  out.mutex1 = { tideForce: gp.forceDyn('tide'), dynType: gp.dyn().type, dynPhase: gp.dyn().phase, sched: gp.schedule('tide', 1), phase: gp.dyn().phase };
  B.setLife(0.3);
  await wait(() => { const s = B.state(); return s.phase === 'idle' && s.lastLeave ? s : null; }, 3000, 80);
  await sleep(80);
  out.leave = { phase: B.state().phase, count: B.state().count, lastLeave: B.state().lastLeave, toast: $('toast').textContent, barShow: B.state().bar.show };
  out.mutex2 = { tide: gp.forceDyn('tide'), dynType: gp.dyn().type, bossSched: B.schedule(0.2), bossPhase: B.state().phase };
  gp.endDyn(true);
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP3_MODES_PAGE = GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo;
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(250);
  const chips = [...document.querySelectorAll('#mode-pick .mode-chip')].map(b => { const r = b.getBoundingClientRect();
    return { data: b.getAttribute('data-mode'), on: b.classList.contains('on'), checked: b.getAttribute('aria-checked'), text: b.textContent.trim(),
      rect: [+r.x.toFixed(1), +r.y.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)], inView: r.x >= -0.5 && r.y >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; });
  const lay = __p3audit(['btn-start', 'btn-lb-start', 'btn-ach-start', 'mode-pick', 'mode-desc', 'cover-tips']);
  return JSON.stringify({ mode: E.mode.id(), ids: E.mode.list().map(x => x.id), names: E.mode.list().map(x => x.name), chips: chips, desc: $('mode-desc').textContent,
    saved: E.mode.state().saved, layout: lay, startText: $('btn-start').textContent.trim(), startDisabled: $('btn-start').disabled });
})()"""

GP3_MODES_RELOAD = GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo;
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(250);
  const chips = [...document.querySelectorAll('#mode-pick .mode-chip')].map(b => ({ data: b.getAttribute('data-mode'), on: b.classList.contains('on'), checked: b.getAttribute('aria-checked') }));
  return JSON.stringify({ mode: E.mode.id(), chips: chips, desc: $('mode-desc').textContent, saved: E.mode.state().saved, startDisabled: $('btn-start').disabled, startText: $('btn-start').textContent.trim() });
})()"""

GP3_SURVIVAL_JS = GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo, P = E.player, G = E.game, gp = E.gp;
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(150);
  const out = { picked: E.mode.id() };
  const arena = __p3arena(E);
  $('btn-start').click();                              // 真实按钮 → startGame（同步取值）
  out.start = { safeT: +G.safeT.toFixed(2), predT: +G.predT.toFixed(2), tideT: +G.modeTideT.toFixed(2), cfg: E.mode.cfg(),
    runId: E.mode.state().runId, timer: $('mode-timer').classList.contains('show'), hudClass: $('hud').className, dynNextT: +gp.dyn().nextT.toFixed(2) };
  await sleep(350);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0; P.invuln = 1e9;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 4.5; P.vx = P.vy = P.vz = 0;
  await sleep(220);
  // 掠食者刷新间隔 = rand(4.2, 6.5) / 1.8
  G.predT = 0.05;
  let obs = null; for (let i = 0; i < 45; i++) { await sleep(70); if (G.predT > 0.5) { obs = +G.predT.toFixed(2); break; } }
  out.pred = { gap: E.mode.predGap().map(x => +x.toFixed(3)), observed: obs, predT0: +(5 / 1.8).toFixed(2) };
  // 得分 ×1.5（吃鱼 / 进化）
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  P.powerT = 0; P.frenzyT = 0; P.combo = 0; P.comboT = 0; P.xp = 0; P.score = 0;
  const sh = E.spawnAt('shrimp', (P.len * 0.5) / E.fishSys.SPECIES.shrimp.len, P.x + 2, P.y, 1, P.z);
  const fl = sh.len * sh.scale;
  E.eat(sh, fl);
  out.eat = { fl: +fl.toFixed(2), gain: P.score, expect: Math.round((Math.round(fl * 12) + 10) * 1.5), unscaled: Math.round((Math.round(fl * 12) + 10)) };
  const sc0 = P.score; E.evolve();
  out.evo = { delta: P.score - sc0 };
  // 每 30s 一次掠食者潮 + 其它事件减半（dynGapK 2）
  G.modeTideT = 0.2; await sleep(700);
  out.tide = { tideEvery: E.mode.cfg().tideEvery, phase: gp.dyn().phase, type: gp.dyn().type, tide: gp.dyn().tide, toast: $('toast').textContent, tideT: +G.modeTideT.toFixed(1) };
  gp.endDyn(true); await sleep(120);
  out.tideNext = { nextT: +gp.dyn().nextT.toFixed(1), gapK: E.mode.cfg().dynGapK };
  // 结算：模式名 + 最佳纪录
  E.showOver(); await sleep(160);
  out.over = { visible: !$('over').classList.contains('hidden'), title: $('over-title').textContent, mode: $('o-mode').textContent, best: $('o-best').textContent, score: $('o-score').textContent, bests: E.mode.state().best, savedBest: E.mode.state().savedBest };
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP3_CLASSIC_JS = GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo, P = E.player, G = E.game, gp = E.gp;
  const out = {};
  const arena = __p3arena(E);
  E.mode.set('classic');
  E.startGame(); await sleep(350);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0; P.invuln = 1e9;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 4.5; P.vx = P.vy = P.vz = 0;
  await sleep(220);
  // 经典：开局值、结算口径与旧版完全一致
  out.reload = null;
  out.start0 = { cfg: E.mode.cfg(), runId: E.mode.state().runId, timer: $('mode-timer').classList.contains('show'), hudClass: $('hud').className, gap: E.mode.predGap().map(x => +x.toFixed(3)), dynNextT: +gp.dyn().nextT.toFixed(2), tideT: +G.modeTideT.toFixed(2) };
  // 重开一局取同步开局值（safeT / predT）
  E.startGame();
  out.startSync = { safeT: +G.safeT.toFixed(2), predT: +G.predT.toFixed(2), tideT: +G.modeTideT.toFixed(2), timer: $('mode-timer').classList.contains('show') };
  await sleep(350);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0; P.invuln = 1e9;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 4.5; P.vx = P.vy = P.vz = 0;
  await sleep(220);
  G.predT = 0.05;
  let obs = null; for (let i = 0; i < 45; i++) { await sleep(70); if (G.predT > 0.5) { obs = +G.predT.toFixed(2); break; } }
  out.pred = { gap: E.mode.predGap().map(x => +x.toFixed(3)), observed: obs, predT0: 5 };
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  P.powerT = 0; P.frenzyT = 0; P.combo = 0; P.comboT = 0; P.xp = 0; P.score = 0;
  const sh = E.spawnAt('shrimp', (P.len * 0.5) / E.fishSys.SPECIES.shrimp.len, P.x + 2, P.y, 1, P.z);
  const fl = sh.len * sh.scale;
  E.eat(sh, fl);
  out.eat = { fl: +fl.toFixed(2), gain: P.score, expect: Math.round((Math.round(fl * 12) + 10)), scaled: Math.round((Math.round(fl * 12) + 10) * 1.5) };
  const sc0 = P.score; E.evolve();
  out.evo = { delta: P.score - sc0 };
  gp.endDyn(true); await sleep(120);
  out.dynNext = { nextT: +gp.dyn().nextT.toFixed(1), gapK: E.mode.cfg().dynGapK };
  await sleep(400);
  out.noTide = { phase: gp.dyn().phase, type: gp.dyn().type };
  E.showOver(); await sleep(160);
  out.over = { visible: !$('over').classList.contains('hidden'), title: $('over-title').textContent, kicker: $('over-kicker').textContent, mode: $('o-mode').textContent, best: $('o-best').textContent, score: $('o-score').textContent, savedBest: E.mode.state().savedBest, bests: E.mode.state().best };
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""

GP3_TIMED_JS = GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, wait = __p3wait, E = window.__evo, P = E.player, G = E.game;
  const out = {};
  const arena = __p3arena(E);
  E.mode.set('timed');
  E.startGame();
  await wait(() => { const el = $('mode-timer'); return el && el.classList.contains('show') && +getComputedStyle(el).opacity >= 0.05 ? 1 : 0; }, 2500, 80);   // 等胶囊淡入完成（重负载下 CSS transition 可能滞后）
  await sleep(120);
  const t0 = E.mode.state();
  out.timer0 = { runId: t0.runId, timedLeft: t0.timedLeft, show: $('mode-timer').classList.contains('show'), sec: $('mode-timer-sec').textContent, hudClass: $('hud').className, rect: __p3rect('mode-timer'), vw: innerWidth };
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.predT = 1e9; G.safeT = 0; P.invuln = 1e9;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 4.5; P.vx = P.vy = P.vz = 0;
  await sleep(250);
  // HUD 重叠审计（倒计时胶囊 + 其它 HUD 块）
  __p3showHud(true); await sleep(800);
  out.hud = __p3audit(__p3HudIds.concat(['mode-timer']));
  __p3showHud(false);
  // 倒计时递减
  const s1 = E.mode.state().timedLeft; await sleep(1100); const s2 = E.mode.state().timedLeft;
  out.tick = { s1: s1, s2: s2, dropped: +(s1 - s2).toFixed(2) };
  // 限时 + 巨兽同时显示：HUD 仍不重叠（手机顶部堆叠 84px 让位）
  E.boss.spawnNow(); await sleep(900);
  __p3showHud(true); await sleep(900);
  out.hudBoth = __p3audit(__p3HudIds.concat(['mode-timer', 'boss-bar']));
  out.hudBoth.barShow = E.boss.state().bar.show; out.hudBoth.timerShow = $('mode-timer').classList.contains('show');
  __p3showHud(false);
  E.boss.despawn(true); await sleep(500);
  // 90 秒到点：结算（时间到 + 模式名 + 最佳纪录）
  P.score = 4321; G.time = 89.4;
  const ov = await wait(() => !$('over').classList.contains('hidden') ? 1 : 0, 5000, 100);
  await sleep(140);
  out.timeUp = { shown: !!ov, title: $('over-title').textContent, kicker: $('over-kicker').textContent, mode: $('o-mode').textContent, best: $('o-best').textContent, score: $('o-score').textContent,
    savedBest: E.mode.state().savedBest, bests: E.mode.state().best, started: E.game.started, timerShow: $('mode-timer').classList.contains('show') };
  // 再来一次：计时重置 90 → 低分结束仍显示最佳纪录
  $('btn-again').click(); await sleep(420);
  const t1 = E.mode.state();
  out.again = { overHidden: $('over').classList.contains('hidden'), timerShow: $('mode-timer').classList.contains('show'), sec: $('mode-timer-sec').textContent, timedLeft: t1.timedLeft, runId: t1.runId };
  P.score = 100; E.mode.timedEnd(); await sleep(260);
  out.againOver = { visible: !$('over').classList.contains('hidden'), title: $('over-title').textContent, mode: $('o-mode').textContent, best: $('o-best').textContent, score: $('o-score').textContent, bests: E.mode.state().best };
  // 限时模式死亡照常结算（不是「时间到」）
  $('btn-again').click(); await sleep(380);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.predT = 1e9; G.safeT = 0;
  P.score = 777; P.hp = 5; P.invuln = 0; P.shieldT = 0; P.stealth = false;
  const sha = E.spawnAt('shark', 1.0, P.x + 4, P.y, 1, P.z);
  E.bite(sha, sha.len * sha.scale);
  out.deathBite = { hp: +P.hp.toFixed(1), alive: P.alive };
  const dv = await wait(() => !$('over').classList.contains('hidden') ? 1 : 0, 5000, 100);
  out.death = { shown: !!dv, title: $('over-title').textContent, kicker: $('over-kicker').textContent, mode: $('o-mode').textContent, score: $('o-score').textContent, best: $('o-best').textContent, timerShow: $('mode-timer').classList.contains('show') };
  // 回到经典：倒计时消失、HUD 类清除、配置回到默认
  E.mode.set('classic'); E.startGame(); await sleep(360);
  out.backClassic = { id: E.mode.id(), runId: E.mode.state().runId, timerShow: $('mode-timer').classList.contains('show'), hudClass: $('hud').className, cfg: E.mode.cfg() };
  out.errors = window.__errs || [];
  return JSON.stringify(out);
})()"""


async def gp_boss(base_index, root_url):
    """GP-006：深海巨兽（桌面 1280×800 ?q=high + 手机 390×844 ?q=medium，各全新 profile）。
    阶段 8 排程 → 预警 3s → 出现 + 血条 → 追击速度 → 冲刺撞击 -1 → 击杀奖励 → 第二只冲撞 20% 伤害 → 巨力吞杀 → 每局至多 2 次 → 45s 离去 → 与掠食者潮互斥 → HUD 0 重叠。"""
    import urllib.parse
    off = urllib.parse.quote(LB_API_OFFLINE, safe="")
    out = {"probe": "gp_boss", "boss": {}, "errors": []}
    for dev, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        b = Browser(w, h, f"gp3-boss-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            await b.goto(base_index + "?q=" + q + "&lb=" + off)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.8)
            rec["res"] = await b.ev(GP3_BOSS_JS)
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        out["boss"][dev] = rec
        r = rec.get("res")
        if not isinstance(r, dict) or r.get("__jsErr"):
            out["errors"].append(f"{dev}/boss: " + str((r or {}).get("__jsErr") if isinstance(r, dict) else rec.get("err"))[:220])
        if rec.get("err") or rec.get("boot") is not True:
            out["errors"].append(f"{dev}: boot={rec.get('boot')} err={str(rec.get('err'))[:160]}")
        if rec.get("errors"):
            out["errors"] += [f"{dev}: {str(x)[:160]}" for x in rec["errors"][:4]]
    return out


async def gp_modes(base_index, root_url):
    """GP-007：游戏模式（经典 / 生存 / 限时冲刺 90s）。桌面 + 手机：开始页 3 chip + 记住上次选择（刷新后仍选中）；
    经典与旧版一致；生存 掠食者间隔 ÷1.8 / 安全期 2s / 每 30s 掠食者潮 / 得分 ×1.5 / 事件间隔 ×2；限时 90s 倒计时 + 到点结算 + 最佳纪录 + 死亡照常结算；HUD 0 重叠。"""
    import urllib.parse
    off = urllib.parse.quote(LB_API_OFFLINE, safe="")
    url = base_index + "?q=high&lb=" + off
    out = {"probe": "gp_modes", "modes": {}, "errors": []}
    click_surv = "(document.querySelector('#mode-pick .mode-chip[data-mode=\"survival\"]').click(), JSON.stringify(window.__evo.mode.state().saved))"
    click_classic = "(document.querySelector('#mode-pick .mode-chip[data-mode=\"classic\"]').click(), JSON.stringify(window.__evo.mode.state().saved))"
    click_timed = "(document.querySelector('#mode-pick .mode-chip[data-mode=\"timed\"]').click(), JSON.stringify(window.__evo.mode.state().saved))"
    for dev, w, h in (("desktop", 1280, 800), ("mobile", 390, 844)):
        b = Browser(w, h, f"gp3-modes-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            await b.goto(url)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.8)
            rec["page0"] = await b.ev(GP3_MODES_PAGE)
            rec["clickSurv"] = await b.ev(click_surv)
            await b.goto(url)
            rec["boot2"] = await _wait_boot(b)
            await asyncio.sleep(0.8)
            rec["reload1"] = await b.ev(GP3_MODES_RELOAD)
            rec["survival"] = await b.ev(GP3_SURVIVAL_JS)
            rec["classic"] = await b.ev(GP3_CLASSIC_JS)
            rec["timed"] = await b.ev(GP3_TIMED_JS)
            if dev == "desktop":
                await b.goto(url)
                rec["boot3"] = await _wait_boot(b)
                await asyncio.sleep(0.8)
                rec["reload2"] = await b.ev(GP3_MODES_RELOAD)
                rec["clickTimed"] = await b.ev(click_timed)
                await b.goto(url)
                rec["boot4"] = await _wait_boot(b)
                await asyncio.sleep(0.8)
                rec["reload3"] = await b.ev(GP3_MODES_RELOAD)
                rec["clickClassic"] = await b.ev(click_classic)
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        out["modes"][dev] = rec
        if rec.get("errors"):
            out["errors"] += [f"{dev}: {str(x)[:160]}" for x in rec["errors"][:4]]
        if rec.get("err"):
            out["errors"].append(f"{dev}: err={str(rec.get('err'))[:200]}")
        for k in ("survival", "classic", "timed", "page0", "reload1"):
            v = rec.get(k)
            if not isinstance(v, dict) or v.get("__jsErr"):
                out["errors"].append(f"{dev}/{k}: " + str((v or {}).get("__jsErr") if isinstance(v, dict) else v)[:200])
    return out


async def gp1(base_index, root_url):
    """A 组（GP-001/002/003）：新道具（墨汁隐身 / 磁力珠 / 活力气泡 / 巨力珠）· 动态事件（鱼群风暴 / 掠食者潮 / 洋流 / 宝箱）· 冲刺撞击眩晕。
    桌面 1280×800 ?q=high 与手机 390×844 ?q=medium 各跑一轮（同会话顺序：pickups → events → stun）。"""
    out = {"probe": "gp1", "pickups": {}, "events": {}, "stun": {}, "errors": []}
    for dev, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        b = Browser(w, h, f"gp1-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            await b.goto(base_index + "?q=" + q)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.5)
            rec["pickups"] = await b.ev(GP_PICKUPS_JS)
            rec["events"] = await b.ev(GP_EVENTS_JS)
            rec["stun"] = await b.ev(GP_STUN_JS)
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        for k in ("pickups", "events", "stun"):
            v = rec.get(k)
            out[k][dev] = v if isinstance(v, dict) else {"__jsErr": str(v)[:400] if v is not None else rec.get("err")}
            if isinstance(out[k][dev], dict) and out[k][dev].get("__jsErr"):
                out["errors"].append(f"{dev}/{k}: " + str(out[k][dev]["__jsErr"])[:220])
        if rec.get("err") or rec.get("boot") is not True:
            out["errors"].append(f"{dev}: boot={rec.get('boot')} err={str(rec.get('err'))[:160]}")
        if rec.get("errors"):
            out["errors"] += [f"{dev}: {str(x)[:160]}" for x in rec["errors"][:4]]
    return out


async def gp_eco(base_index, root_url):
    """GP-008 / D 组：4 新种（剑鱼/灯笼鱼/座头鲸/花园鳗）spawn/AI/glb 38/38 + 鱼群 boids（聚合/分离/对齐/群惊/重聚）
    + 掠食者群猎（20% 带 1–2 同伴一起追）+ 花园鳗成簇/靠近缩回 + 灯笼鱼发光点靠近更亮 + 珊瑚/岩廊生态刷鱼。
    桌面 1280×800 ?q=high 与手机 390×844 ?q=medium 各跑一轮（全新 profile）。"""
    out = {"probe": "gp_eco", "desktop": {}, "mobile": {}, "errors": []}
    for dev, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        b = Browser(w, h, f"gp8-eco-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            await b.goto(base_index + "?q=" + q)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.5)
            rec["main"] = await b.ev(GP_ECO_JS)
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        v = rec.get("main")
        d = v if isinstance(v, dict) else {"__jsErr": str(v)[:400] if v is not None else rec.get("err")}
        d["boot"] = rec.get("boot")
        d["errors"] = rec.get("errors") or []
        out[dev] = d
        if d.get("__jsErr"):
            out["errors"].append(f"{dev}: " + str(d["__jsErr"])[:220])
        if rec.get("err") or rec.get("boot") is not True:
            out["errors"].append(f"{dev}: boot={rec.get('boot')} err={str(rec.get('err'))[:160]}")
        if rec.get("errors"):
            out["errors"] += [f"{dev}: {str(x)[:160]}" for x in rec["errors"][:4]]
    return out


async def gp_cam(base_index, root_url):
    """GP-009 / cam2 相机：拖拽降敏 57% + 死区 + 指数阻尼（不硬跟）+ followK 3.6→3.2（1s ↺ 相机/鱼 yaw 比 0.55–0.85）
    + 视角循环（跟随 → 第一人称 → 环绕：按钮 / C / V）+ 0.3s 平滑过渡（无瞬跳、FOV 连续）
    + 第一人称鱼头 POV（相机在鱼头 0.42L/+0.1H、朝向=鱼朝向+pan/tilt、FOV 72/78、隐藏自身 + 准星、可环视/缓回中、不穿石且 camFinalGuard 每帧生效）。
    桌面 1280×800 ?q=high 与手机 390×844 ?q=medium 各跑一轮（全新 profile）。"""
    out = {"probe": "gp_cam", "desktop": {}, "mobile": {}, "errors": []}
    if not CAM2_JS:
        out["errors"].append("tools/cam2_probe_js.js 缺失")
        return out
    for dev, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        b = Browser(w, h, f"gp9-cam-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            await b.goto(base_index + "?q=" + q)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.6)
            rec["main"] = await b.ev("(async () => { window.__camProbeCfg = " + json.dumps({"mobile": dev == "mobile"}) + "; return await (" + CAM2_JS + "); })()")
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        v = rec.get("main")
        d = v if isinstance(v, dict) else {"__jsErr": str(v)[:400] if v is not None else rec.get("err")}
        d["boot"] = rec.get("boot")
        d["errors"] = rec.get("errors") or []
        out[dev] = d
        if d.get("__jsErr"):
            out["errors"].append(f"{dev}: " + str(d["__jsErr"])[:220])
        if rec.get("err") or rec.get("boot") is not True:
            out["errors"].append(f"{dev}: boot={rec.get('boot')} err={str(rec.get('err'))[:160]}")
        if rec.get("errors"):
            out["errors"] += [f"{dev}: {str(x)[:160]}" for x in rec["errors"][:4]]
    return out


async def gp_goals(base_index, root_url):
    """GP-004 / GP-005：每日任务（按日 seed/进度/完成奖励/自动补位/跨日重置/localStorage）与
    成就（真实触发/横幅/累计存档/开始页+结算面板入口/游戏内无按钮/HUD 不重叠）。桌面 1280×800 + 手机 390×844，各用全新 profile。"""
    import urllib.parse
    off = urllib.parse.quote(LB_API_OFFLINE, safe="")
    url = base_index + "?q=high&lb=" + off
    out = {"probe": "gp_goals", "daily": {}, "ach": {}, "errors": []}

    # ---------------- GP-004 每日任务（桌面 + 手机轻量） ----------------
    for dev, w, h in (("desktop", 1280, 800), ("mobile", 390, 844)):
        b = Browser(w, h, f"gp4-daily-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            await b.goto(url)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["start"] = await b.ev(GP_D_START)
            await b.goto(url)
            rec["boot2"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["reload1"] = await b.ev(GP_D_RELOAD)
            if dev == "desktop":
                rec["rolloverPre"] = await b.ev(GP_D_ROLLOVER)
                await b.goto(url)
                rec["boot3"] = await _wait_boot(b)
                await asyncio.sleep(0.9)
                rec["rollover"] = await b.ev(GP_D_RELOAD)
                rec["flow"] = await b.ev(GP_D_FLOW)
                # 刷新：进度/完成数/补位后的槽位都应持久化
                await b.goto(url)
                rec["boot4"] = await _wait_boot(b)
                await asyncio.sleep(0.9)
                rec["reload2"] = await b.ev(GP_D_RELOAD)
            rec["dodge"] = await b.ev(GP_D_DODGE)
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        out["daily"][dev] = rec
        if rec.get("errors"):
            out["errors"] += [f"daily/{dev}: {x}" for x in rec["errors"][:4]]

    # ---------------- GP-005 成就（桌面全量 + 手机面板/HUD/横幅） ----------------
    for dev, w, h in (("desktop", 1280, 800), ("mobile", 390, 844)):
        b = Browser(w, h, f"gp5-ach-{dev}")
        rec = {"err": None}
        try:
            await b.start()
            await b.goto(url)
            rec["boot"] = await _wait_boot(b)
            await asyncio.sleep(0.9)
            rec["start"] = await b.ev(GP_A_START)
            if dev == "desktop":
                rec["flow"] = await b.ev(GP_A_FLOW)
                await b.goto(url)
                rec["boot2"] = await _wait_boot(b)
                await asyncio.sleep(0.9)
                rec["reload"] = await b.ev(GP_A_RELOAD)
            else:
                rec["mflow"] = await b.ev(GP_M_FLOW)
            rec["errors"] = _errs(b)
        except Exception as e:  # noqa: BLE001
            rec["err"] = repr(e)
        finally:
            await b.close()
        out["ach"][dev] = rec
        if rec.get("errors"):
            out["errors"] += [f"ach/{dev}: {x}" for x in rec["errors"][:4]]
    return out


# --------------------------------------------------------------------------- v7.4 strict ground audit (WORLD-012)
# 严格悬浮探针（比 WORLD-009 的 bbox 底中心判定更严）：每个珊瑚/海葵/管海绵/海草实例的底部圆周 9 点
# （环心 + 8 方位，本地底部环 y<=minY+3% 高度 → 乘以实例世界矩阵，含倾斜/非均匀缩放/rotY）分别对 sandH(x,z)：
#   maxGap = max(pointY − sand(x,z))；>0.06m 记悬浮。分类 glb 珊瑚 / flora InstancedMesh / v10 前景环带（单列）；
#   同时返回 zones 摆放期 seatY 统计（adj / maxSink / overflow）。桌面 1280×800 ?q=high + 手机 390×844 ?q=medium。

async def _ground_session(base_index, w, h, q, tag):
    if not GROUND_JS:
        return {"boot": False, "res": {"err": "ground_audit_js.js missing"}, "errors": ["missing ground js"]}
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base_index + "?q=" + q)
        boot = await _wait_boot(b)
        await asyncio.sleep(0.5)
        r = await b.ev(GROUND_JS)
        if not isinstance(r, dict):
            r = {"err": str(r)[:400]}
        return {"boot": boot, "res": r, "errors": _errs(b)}
    finally:
        await b.close()


async def ground_audit(base_index, root_url):
    out = {"probe": "ground_audit", "errors": []}
    d = await _ground_session(base_index, 1280, 800, "high", "ground-desk")
    m = await _ground_session(base_index, 390, 844, "medium", "ground-mob")
    out["desktop"] = d
    out["mobile"] = m
    out["errors"] = (d.get("errors") or []) + ["[mobile] " + e for e in (m.get("errors") or [])]
    return out


# --------------------------------------------------------------------------- v7.6 surface audit (WORLD-013)
# 全场景静态装饰贴地（WORLD-012 之外的 env / glowWorld 合并网格 + zones 实例复核）：
#   env.js mergeParts/addBlade 记录每部件顶点区间（geometry.userData.parts）→ 探针取真实世界顶点：
#   底部环（y<=minY+max(0.012,3%高)）环心+8 方位共 9 点，gap = y − max(sandH, 石面)（石面 = E.solids layers y1 / env 旧圆柱 top−0.47 余量；
#   far 外海剪影/沉船不计；掩体塔顶附生 on=cover 放宽石顶容差）；maxGap>0.06m 记悬浮；
#   根类（海带/海草/海扇 或 rt=1）要求 maxGap<=-0.045（根插入沙面/石面 ≥0.05m）。
#   同时审计 zones flora InstancedMesh（kelp/coral.*）与 glb 珊瑚（zone.* 单列）。桌面 1280×800 ?q=high + 手机 390×844 ?q=medium。

async def _surface_session(base_index, w, h, q, tag):
    if not SURFACE_JS:
        return {"boot": False, "res": {"err": "surface_audit_js.js missing"}, "errors": ["missing surface js"]}
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base_index + "?q=" + q)
        boot = await _wait_boot(b)
        await asyncio.sleep(0.5)
        r = await b.ev(SURFACE_JS)
        if not isinstance(r, dict):
            r = {"err": str(r)[:400]}
        return {"boot": boot, "res": r, "errors": _errs(b)}
    finally:
        await b.close()


async def surface_audit(base_index, root_url):
    out = {"probe": "surface_audit", "errors": []}
    d = await _surface_session(base_index, 1280, 800, "high", "surface-desk")
    m = await _surface_session(base_index, 390, 844, "medium", "surface-mob")
    out["desktop"] = d
    out["mobile"] = m
    out["errors"] = (d.get("errors") or []) + ["[mobile] " + e for e in (m.get("errors") or [])]
    return out


PROBES = {"stk1_gap": stk1_gap, "mobile_core": mobile_core, "rock_collision": rock_collision, "desktop_core": desktop_core, "hud_matrix": hud_matrix, "shaft_black": shaft_black, "glb_ingame": glb_ingame, "c4_fuzz": c4_fuzz, "c5_every_rock": c5_every_rock, "lb_ui": lb_ui, "c6_mesh": c6_mesh, "gp1": gp1, "gp_goals": gp_goals, "gp_boss": gp_boss, "gp_modes": gp_modes, "ground_audit": ground_audit, "surface_audit": surface_audit, "gp_eco": gp_eco, "gp_cam": gp_cam}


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
