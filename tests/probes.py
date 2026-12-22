#!/usr/bin/env python3
"""probes.py —— 统一测试集的浏览器探针（复用 tools/f1_regression.py 的 Browser / CDP 封装）。

五个探针：
  mobile_core   390×844 ?q=medium：HUD 防重叠 / 相机自适应取景 / 贴地保护 / 吃鱼镜头稳定 / 图鉴阈值翻转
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
  E.startGame(); await sleep(500);
  const want = ['沙丁鱼','小丑鱼','大白鲨','虎鲸','海月水母','龙胆石斑鱼','宽吻海豚'];
  const read = () => {
    E.openCodex();
    const cards = Array.from(document.querySelectorAll('#codex .cx-fish')).map(e => ({
      name: ((e.querySelector('.fn span') || {}).textContent || '').trim(),
      label: ((e.querySelector('.fm span') || {}).textContent || '').trim()
    }));
    E.closeCodex();
    const pick = {}; for (const c of cards) if (want.includes(c.name)) pick[c.name] = c.label;
    return {n: cards.length, pick};
  };
  const s0 = read();
  for (let i=0;i<8;i++){ E.evolve(); await sleep(80); }
  await sleep(400);
  const s8 = read();
  return JSON.stringify({len0: 1.6, s0, len8: +P.len.toFixed(2), s8});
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
        # 5) 图鉴阈值翻转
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


PROBES = {"mobile_core": mobile_core, "desktop_core": desktop_core, "hud_matrix": hud_matrix, "shaft_black": shaft_black, "glb_ingame": glb_ingame}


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
