#!/usr/bin/env python3
"""p1_playtest.py —— 探索式实测（像 QA 一样把 fish-evolve 真实 index.html 玩一遍）

用法（脚本会自己起一个本地静态服务，也可 --base 指向已有服务）:
  python3 tools/p1_playtest.py                      # 桌面 1280x800 ?q=high + 手机 390x844 ?q=medium&lite=1
  python3 tools/p1_playtest.py --base http://127.0.0.1:8790/index.html
  python3 tools/p1_playtest.py --only desktop --fast   # 冒烟
输出: shots2/p1_playtest.json（全部采样/动作/问题），截图 shots2/p1_<tag>_*.png

流程（每个场景）:
  boot → 真实点击「开始」→ 自由游玩（自动寻饵/躲掠食者，用真实按键 W/A/D/Q/E）
  → 依次强制进化到目标阶段，每阶段玩 15~20s：冲刺(空格)/隐蔽(H)/强制吃(__evo.eat)/被咬(__evo.bite)
    /开图鉴(真实点击 📖)/进海域(传送+区域软边界校验)
  → 死亡与「再来一次」重开校验
监控（每 0.5s 采样，0.25s 自动驾驶 tick）:
  控制台/页面报错；player/鱼 NaN/Inf；坐标越界（WORLD 半宽 ±5%、y>46、y<floor-1、陷入石头/沙面）；
  静止卡死（按键前进 3s 内速度≈0）；掠食者追击超时(_chaseT > 8.0s 上限)；HP 归零不重生/不死；
  UI 空白/NaN 文本/问号/溢出/元素重叠/出屏；阶段名 vs 当前 glb kind 不一致；fps/内存趋势；
  截图 PIL 像素统计（全黑/全白/低方差/相邻帧亮度突变）。
"""
import argparse
import asyncio
import base64
import io
import json
import math
import os
import random
import re
import socket
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
EXTRA = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]
SEV = {"hard": 0, "medium": 1, "minor": 2}


# ───────────────────────────── browser (CDP) ─────────────────────────────
class Browser:
    def __init__(self, w, h, tag, mobile=False, dpr=1):
        self.w, self.h, self.tag, self.mobile, self.dpr = w, h, tag, mobile, dpr
        self.prof = os.environ.get("TMPDIR", "/tmp") + f"/p1-play-profile-{tag}"
        self.console_errors, self.console_warnings = [], []
        self.proc = None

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
        tabs = None
        for _ in range(200):
            try:
                port = open(prof + "/DevToolsActivePort").read().split()[0]
                tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read())
                break
            except Exception:
                await asyncio.sleep(0.25)
        if not tabs:
            raise RuntimeError("chrome debug port never opened")
        page = [t for t in tabs if t["type"] == "page"][0]
        self.ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=200_000_000)
        self.mid, self.errs = 0, []
        await self.call("Runtime.enable")
        await self.call("Page.enable")
        await self.call("Page.addScriptToEvaluateOnNewDocument", source=(
            "window.__errs=[]; window.__warns=[]; addEventListener('error', function(e){ window.__errs.push(String(e.message)+' @'+e.lineno+':'+e.colno); });"
            "var _ce=console.error; console.error=function(){ try{window.__errs.push('console.error: '+Array.prototype.map.call(arguments,String).join(' '));}catch(_){} return _ce.apply(console,arguments); };"))
        kw = dict(width=self.w, height=self.h, deviceScaleFactor=self.dpr, mobile=self.mobile)
        if self.mobile:
            kw.update(screenWidth=self.w, screenHeight=self.h)
        await self.call("Emulation.setDeviceMetricsOverride", **kw)
        if self.mobile:
            await self.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)

    async def call(self, method, **params):
        self.mid += 1
        mid = self.mid
        await self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            m = json.loads(await self.ws.recv())
            if m.get("id") == mid:
                if "error" in m:
                    raise RuntimeError(str(m["error"])[:400])
                return m["result"]
            if m.get("method") == "Runtime.exceptionThrown":
                ed = m["params"].get("exceptionDetails", {})
                e = str(ed.get("exception", {}).get("description", ed.get("text", "?"))).split("\n")[0]
                if e not in self.errs:
                    self.errs.append(e[:500])
            if m.get("method") == "Runtime.consoleAPICalled":
                args = " ".join(str(x.get("value", x.get("description")))[:400] for x in m["params"].get("args", []))
                if m["params"]["type"] == "error":
                    if args not in self.console_errors:
                        self.console_errors.append(args[:700])
                elif m["params"]["type"] in ("warning", "warn"):
                    if args not in self.console_warnings:
                        self.console_warnings.append(args[:700])

    async def ev(self, expr):
        r = await self.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in r:
            return {"__jsErr": str(r["exceptionDetails"].get("exception", {}).get("description", "?"))[:800]}
        v = r["result"].get("value", r["result"].get("description"))
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return v
        return v

    async def goto(self, url):
        await self.call("Page.navigate", url=url)

    async def shot(self, path):
        s = await self.call("Page.captureScreenshot", format="png")
        data = base64.b64decode(s["data"])
        open(path, "wb").write(data)
        return data

    async def key(self, k, down):
        # 注意：macOS headless 下带 nativeVirtualKeyCode 的 keyDown 会让页面 document.hidden=true（rAF 停摆，游戏变成 ~0fps 卡死）——
        # 实测（见报告「测试环境」）只有不带 nativeVirtualKeyCode 的 rawKeyDown / keyUp 才安全且页面照样收到 e.key。
        if k == " ":
            key, code, vk = " ", "Space", 32
        else:
            key, code, vk = k, "Key" + k.upper(), ord(k.upper())
        await self.call("Input.dispatchKeyEvent", type="rawKeyDown" if down else "keyUp", key=key, code=code, windowsVirtualKeyCode=vk)

    async def click(self, sel):
        js = ("(() => { const e = document.querySelector(%s); if (!e) return JSON.stringify({ok:false,why:'missing'});"
              " const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;"
              " const hit = document.elementFromPoint(x, y);"
              " return JSON.stringify({ok: r.width > 1 && r.height > 1, x: x, y: y, hit: hit ? (hit.id || hit.tagName) : null,"
              " inside: e.contains(hit), r: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]}); })()") % json.dumps(sel)
        r = await self.ev(js)
        if not isinstance(r, dict) or not r.get("ok"):
            return {"ok": False, "info": r}
        x, y = r["x"], r["y"]
        await self.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)
        await self.call("Input.dispatchMouseEvent", type="mousePressed", x=x, y=y, button="left", buttons=1, clickCount=1)
        await asyncio.sleep(0.06)
        await self.call("Input.dispatchMouseEvent", type="mouseReleased", x=x, y=y, button="left", buttons=0, clickCount=1)
        await asyncio.sleep(0.05)
        return {"ok": True, "x": round(x, 1), "y": round(y, 1), "hit": r.get("hit"), "inside": r.get("inside"), "rect": r.get("r")}

    async def close(self):
        try:
            await self.ws.close()
        except Exception:
            pass
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(5)
            except Exception:
                self.proc.kill()
        subprocess.run(["pkill", "-f", f"user-data-dir={self.prof}"], capture_output=True)


# ───────────────────────────── 页面内探针 ─────────────────────────────
JS_INSTALL = r"""(function () {
  var E = window.__evo, W = E.WORLD;
  var sv = function (v) { return (typeof v === 'number' && isFinite(v)) ? v : null; };
  window.__p1light = function () {
    var P = E.player, thr = E.preyThr(), l = E.fishSys.list, best = null, bd = 1e9, i, g, d;
    for (i = 0; i < l.length; i++) {
      g = l[i]; if (g.state !== 'swim' || g === P.f) continue;
      if (g.len * g.scale > thr * 0.98) continue;
      d = Math.hypot(g.x - P.x, g.y - P.y, g.z - P.z); if (d < bd) { bd = d; best = g; }
    }
    var over = document.getElementById('over');
    var th = null, td = 1e9;
    for (i = 0; i < l.length; i++) {
      g = l[i]; if (g === P.f || g.state !== 'swim' || !(g.len * g.scale > P.len * 1.02)) continue;
      d = Math.hypot(g.x - P.x, g.y - P.y, g.z - P.z); if (d < td) { td = d; th = g; }
    }
    return JSON.stringify({ x: P.x, y: P.y, z: P.z, yaw: P.yaw, alive: P.alive, started: E.game.started,
      over: over ? !over.classList.contains('hidden') : false, stage: P.stage, codex: E.isCodexOpen(), hp: P.hp, maxHp: P.maxHp,
      px: best ? best.x : null, py: best ? best.y : null, pz: best ? best.z : null, pd: best ? bd : null,
      pk: best ? best.kind : null, thr: thr,
      tx: th ? th.x : null, ty: th ? th.y : null, tz: th ? th.z : null, td: th ? td : null });
  };
  window.__p1sample = function () {
    var P = E.player, f = P.f, list = E.fishSys.list, i, g;
    var r = function (v) { return (typeof v === 'number' && isFinite(v)) ? Math.round(v * 1000) / 1000 : null; };
    var fishN = list.length, fishBad = 0, fishRotBad = 0, fishFar = 0, fishLow = 0, fishHi = 0, badKinds = [];
    for (i = 0; i < list.length; i++) {
      g = list[i];
      var bad = !isFinite(g.x) || !isFinite(g.y) || !isFinite(g.z) || !isFinite(g.scale === undefined ? 1 : g.scale);
      if (bad) { fishBad++; if (badKinds.length < 4 && badKinds.indexOf(g.kind) < 0) badKinds.push(g.kind); }
      var ro = g.root ? g.root.rotation : null, sc = g.root ? g.root.scale : null;
      if (ro && (!isFinite(ro.x) || !isFinite(ro.y) || !isFinite(ro.z))) fishRotBad++;
      if (sc && (!isFinite(sc.x) || !isFinite(sc.y) || !isFinite(sc.z))) fishRotBad++;
      if (isFinite(g.x) && isFinite(g.z) && (Math.abs(g.x) > W.halfW + 45 || Math.abs(g.z) > W.halfD + 45)) fishFar++;
      if (isFinite(g.y)) { if (g.y < E.env.seabedY(g.x, g.z) - 5) fishLow++; if (g.y > W.yMax + 4) fishHi++; }
    }
    var preds = [];
    for (i = 0; i < list.length && preds.length < 4; i++) {
      g = list[i]; if (g === f || g.state !== 'swim') continue;
      if (!(g.len * g.scale > P.len * 1.02)) continue;
      preds.push({ k: g.kind, ch: g._chasing ? 1 : 0, ct: r(g._chaseT || 0), at: r(g._alertT || 0), rt: r(g._restT || 0),
        d: r(Math.hypot(g.x - P.x, g.y - P.y, g.z - P.z)), sz: r(g.len * g.scale) });
    }
    var pBad = [];
    ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'tilt', 'len', 'hp', 'stamina', 'dashT', 'xp', 'score'].forEach(function (k) { if (!isFinite(P[k])) pBad.push(k); });
    var p = { x: sv(P.x), y: sv(P.y), z: sv(P.z), vx: sv(P.vx), vy: sv(P.vy), vz: sv(P.vz), yaw: sv(P.yaw), tilt: sv(P.tilt), len: sv(P.len),
      hp: sv(P.hp), maxHp: sv(P.maxHp), stage: P.stage, alive: P.alive ? 1 : 0, stealth: P.stealth ? 1 : 0, hidden: P.hidden ? 1 : 0,
      stamina: sv(P.stamina), dashT: sv(P.dashT), dashCd: sv(P.dashCd), invuln: sv(P.invuln), eaten: P.eaten, xp: sv(P.xp), need: sv(P.need),
      score: sv(P.score), pmin: sv(E.playerMinY(P.x, P.z)), spd: r(Math.hypot(P.vx, P.vy, P.vz)) };
    var pf = null, pfBad = [];
    if (f) {
      var fr = f.root ? f.root.rotation : null, fs = f.root ? f.root.scale : null;
      pf = { k: f.kind, st: f.state, x: sv(f.x), y: sv(f.y), z: sv(f.z), xr: fr ? sv(fr.x) : null, yr: fr ? sv(fr.y) : null, zr: fr ? sv(fr.z) : null,
        sx: fs ? sv(fs.x) : null, sy: fs ? sv(fs.y) : null, sz: fs ? sv(fs.z) : null, sc: sv(f.scale), glb: f.glb ? 1 : 0, jaw: f.jaw ? r(f.jaw.value) : null };
      ['x', 'y', 'z', 'xr', 'yr', 'zr', 'sx', 'sy', 'sz', 'sc'].forEach(function (k) { if (pf[k] === null) pfBad.push(k); });
    }
    var insol = 0;
    for (i = 0; i < E.solids.length; i++) { var so = E.solids[i]; if (P.y < so.top - 0.2 && Math.hypot(P.x - so.x, P.z - so.z) < so.r * 0.8) insol++; }
    var gid = function (id) { return document.getElementById(id); };
    var tx = function (id) { var e = gid(id); return e ? (e.textContent || '') : null; };
    var bodyT = typeof document.body.innerText === 'string' ? document.body.innerText : '';
    var qm = (bodyT.match(/[\u003f\uff1f]/g) || []).length;
    var bw = [];
    if (bodyT.indexOf('undefined') >= 0) bw.push('undefined');
    if (bodyT.indexOf('NaN') >= 0) bw.push('NaN');
    if (bodyT.indexOf('[object') >= 0) bw.push('[object');
    var ui = { stage: tx('p-stage'), form: tx('p-form'), chain: tx('chain'), hp: tx('hptext'), st: tx('sttext'), xpL: tx('xp-label'), xpN: tx('xp-next'),
      xpH: tx('xp-hint'), xpU: tx('xp-unlock'), zoneCur: tx('zone-cur'), score: tx('score'), eaten: tx('eaten'), hiddenTag: tx('hidden-tag'),
      zoneLock: tx('zone-lock'), lockInfo: tx('lock-info'), toast: tx('toast'), buffs: tx('buffs'), combo: tx('combo-tag') };
    var ovf = {};
    ['p-stage', 'p-form', 'chain', 'zone-cur', 'xp-next', 'xp-unlock', 'xp-hint', 'xp-label', 'lock-info', 'hidden-tag', 'zone-lock', 'toast', 'combo-tag', 'p-score'].forEach(function (id) {
      var e = gid(id); if (!e) return; var o = e.scrollWidth - e.clientWidth; if (o > 1) ovf[id] = o;
    });
    var rects = {};
    ['hud-tl', 'hud-tr', 'hint', 'hidden-tag', 'zone-lock', 'zoom-pad', 'move-pad', 'btn-dash', 'btn-stealth', 'lock-info', 'combo-tag', 'toast'].forEach(function (id) {
      var e = gid(id); if (!e) return; var cs = getComputedStyle(e), rc = e.getBoundingClientRect();
      var vis = cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.08 && rc.width > 1 && rc.height > 1 && !e.classList.contains('hidden');
      if (vis) rects[id] = [Math.round(rc.left), Math.round(rc.top), Math.round(rc.right), Math.round(rc.bottom)];
    });
    var st = E.STAGES[P.stage] || {}, nxt = E.STAGES[P.stage + 1];
    var chk = { nameOk: ui.stage === st.name, kindOk: !!f && f.kind === st.kind, kind: f ? f.kind : null, stName: st.name, stKind: st.kind,
      nextOk: nxt ? ui.xpN === '\u4e0b\u4e00\u5f62\u6001\uff1a' + nxt.name : null, nextName: nxt ? nxt.name : null };
    var mem = -1; try { if (performance.memory) mem = performance.memory.usedJSHeapSize; } catch (e) {}
    var q = E.qualityInfo();
    var eco = window.__eco || {};
    return JSON.stringify({ t: r(performance.now() / 1000), gt: r(E.game.time), started: E.game.started ? 1 : 0,
      over: gid('over') && !gid('over').classList.contains('hidden') ? 1 : 0, codex: E.isCodexOpen() ? 1 : 0,
      fps: sv(E.fps()), mem: mem, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, tier: q.tier, pr: q.pixelRatio, hid: document.hidden ? 1 : 0,
      p: p, pBad: pBad, pf: pf, pfBad: pfBad, fishN: fishN, fishBad: fishBad, fishRotBad: fishRotBad, fishFar: fishFar, fishLow: fishLow, fishHi: fishHi,
      badKinds: badKinds, preds: preds, insol: insol, ui: ui, qm: qm, bw: bw, ovf: ovf, rects: rects, chk: chk, hide: E.hideInfo(),
      pstate: E.pointerState(), eco: { npcEat: eco.npcEat | 0, hunts: eco.npcHunts | 0, flee: eco.npcFlee | 0, bad: eco.badTargets | 0 },
      nl: (P._nearLocked ? P._nearLocked.name : null),
      zone: (function () { var z = E.zoneAt(P.x, P.z); return z ? z.name : null; })(), safeT: E.safeT() });
  };
  window.__p1codex = function () {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.cx-fish'));
    var labels = {}; cards.forEach(function (c) { var sp = c.querySelector('.fm span'); var t = sp ? sp.textContent : '?'; labels[t] = (labels[t] || 0) + 1; });
    var b = document.getElementById('codex-body'), panel = document.querySelector('.codex-panel').getBoundingClientRect(), cb = document.getElementById('codex-close').getBoundingClientRect();
    var grid = document.querySelector('.cx-fish-grid'), el = document.getElementById('codex');
    var vis = cards.filter(function (c) { var rc = c.getBoundingClientRect(); return rc.width > 4 && rc.height > 4; }).length;
    return JSON.stringify({ open: E.isCodexOpen(), hidden: el.classList.contains('hidden'), cards: cards.length, cardsVisible: vis, labels: labels,
      chips: document.querySelectorAll('.cx-chip').length, zones: document.querySelectorAll('.cx-zone').length,
      overflowX: b.scrollWidth - b.clientWidth, scroll: [b.scrollHeight, b.clientHeight],
      panel: [panel.left, panel.top, panel.right, panel.bottom].map(Math.round),
      panelInView: panel.left >= -1 && panel.top >= -1 && panel.right <= innerWidth + 1 && panel.bottom <= innerHeight + 1,
      close: [cb.left, cb.top, cb.right, cb.bottom].map(Math.round),
      closeInView: cb.left >= 0 && cb.top >= 0 && cb.right <= innerWidth && cb.bottom <= innerHeight,
      cols: getComputedStyle(grid).gridTemplateColumns.split(' ').length, sub: document.getElementById('codex-sub').textContent,
      qm: (el.innerText.match(/[\u003f\uff1f]/g) || []).length, bodyQm: (document.body.innerText.match(/[\u003f\uff1f]/g) || []).length });
  };
  window.__p1zones = function () {
    var P = E.player;
    return JSON.stringify(E.zoneList().map(function (zn) { return { name: zn.name, kind: zn.kind, x: zn.x, z: zn.z, r: zn.r, need: E.zoneNeed(zn), unlocked: !!E.zoneUnlocked(zn), dist: +Math.hypot(P.x - zn.x, P.z - zn.z).toFixed(2) }; }));
  };
  window.__p1 = true;
})()"""

JS_BOOT = r"""JSON.stringify((() => { const E = window.__evo; const q = E.qualityInfo(); const a = E.audit(); const tb = document.body.innerText || '';
  const sb = document.getElementById('btn-start');
  return { glbReady: window.__glbReady, glbFailed: window.__glbFailed, lite: window.__glbLite, envReady: window.__envGlb && window.__envGlb.ready,
    envFailed: window.__envGlb && window.__envGlb.failed, envTotal: window.__envGlb && window.__envGlb.total, envInstances: window.__envGlb && window.__envGlb.instances,
    zones: window.__zones ? window.__zones.zones.length : 0, tier: q.tier, source: q.source, pr: q.pixelRatio, db: q.drawingBuffer, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
    audit: { ok: a.ok, total: a.total, allOk: a.allOk, presetOk: a.presetOk, presetAllOk: a.presetAllOk, mismatches: a.mismatches, uiNameOk: a.ui.uiNameMatchesStage, uiModelOk: a.ui.uiModelMatchesStage, noQm: a.ui.noQuestionMarks, chain: a.ui.chain },
    qm: (tb.match(/[\u003f\uff1f]/g) || []).length, startBtn: sb ? { disabled: sb.disabled, text: sb.textContent } : null,
    bodyCls: document.getElementById('start').className, hudCls: document.getElementById('hud').className,
    hasMemory: !!(performance.memory), ua: navigator.userAgent.slice(0, 80) }; })())"""

JS_WAIT = "JSON.stringify({evo:!!window.__evo, p1:!!window.__p1, glb:(window.__glbReady||0)+(window.__glbFailed||0), zones:!!window.__zones, envR:(window.__envGlb&&window.__envGlb.ready)||0, envF:(window.__envGlb&&window.__envGlb.failed)||0, envT:(window.__envGlb&&window.__envGlb.total)||0, startDisabled: (function(){const b=document.getElementById('btn-start'); return b? b.disabled : true;})()})"

JS_AUDIT = "JSON.stringify(window.__evo.audit())"


# ───────────────────────────── 小工具 ─────────────────────────────
def free_port(start=8801):
    for p in range(start, start + 60):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", p))
            s.close()
            return p
        except OSError:
            s.close()
    raise RuntimeError("no free port")


class Server:
    def __init__(self):
        self.port = free_port()
        self.proc = None

    def start(self):
        self.proc = subprocess.Popen([sys.executable, "-m", "http.server", str(self.port), "--bind", "127.0.0.1", "--directory", ROOT],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}/index.html", timeout=1).read(16)
                return self
            except Exception:
                time.sleep(0.15)
        return self

    def stop(self):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(3)
            except Exception:
                self.proc.kill()


def img_stats(png_bytes):
    try:
        from PIL import Image
        import numpy as np
    except Exception:
        return None
    im = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    w, h = im.size
    a = np.asarray(im.resize((192, 120), Image.BILINEAR)).astype(np.float32)
    lum = a[:, :, 0] * 0.2126 + a[:, :, 1] * 0.7152 + a[:, :, 2] * 0.0722
    q = (a // 16).astype(np.int32)
    uniq = len(np.unique(q[:, :, 0] * 256 + q[:, :, 1] * 16 + q[:, :, 2]))
    return {"w": w, "h": h, "mean": round(float(lum.mean()), 1), "std": round(float(lum.std()), 1), "uniq": int(uniq),
            "dark": round(float((lum < 8).mean()), 3), "bright": round(float((lum > 247).mean()), 3)}


def ascii_thumb(png_bytes, cols=64, rows=20):
    try:
        from PIL import Image
        import numpy as np
    except Exception:
        return ""
    im = Image.open(io.BytesIO(png_bytes)).convert("L").resize((cols, rows), Image.BILINEAR)
    a = np.asarray(im).astype(np.float32) / 255.0
    ramp = " .:-=+*#%@"
    x = np.clip((a - 0.04) / 0.92, 0, 0.999)
    return "\n".join("".join(ramp[int(v * 10)] for v in row) for row in x)


def rect_overlap(a, b):
    x = min(a[2], b[2]) - max(a[0], b[0])
    y = min(a[3], b[3]) - max(a[1], b[1])
    return max(0, x) * max(0, y)


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


# ───────────────────────────── 记录 / 检查 ─────────────────────────────
class Tracker:
    def __init__(self, b, key, screens, tag, w, h, no_shots=False):
        self.b, self.key, self.screens, self.tag, self.w, self.h, self.no_shots = b, key, screens, tag, w, h, no_shots
        self.t0 = time.time()
        self.samples, self.phases, self.shots, self.actions = [], [], [], []
        self.issues = {}
        self.keys = set()
        self.move_intent = False
        self.cur_phase = None
        self.stuck_n = 0
        self.stuck_start = None
        self.lowfps_n = 0
        self.prev_shot_mean = None
        self.prev_shot_label = ""
        self.fishfar_n = 0
        self.insol_n = 0
        self.hp_zero_n = 0
        self.pred_long = {}
        self.audits = []
        self.fps_base = None
        self.last_over_tries = 0
        self.attrs = {}
        self.suspend_until = 0.0

    # ---- 问题登记（按 code+key 去重，记录次数与首末样本）----
    def issue(self, code, sev, msg, key="", idx=None, data=None):
        k = code + "|" + str(key)
        it = self.issues.get(k)
        if it is None:
            it = {"code": code, "sev": sev, "msg": msg, "key": str(key), "count": 0, "first": idx, "last": idx, "phase": self.cur_phase, "data": data}
            self.issues[k] = it
        elif SEV[sev] < SEV[it["sev"]]:
            # 同一问题后续出现更严重级别 → 升级（保留最早的 data，message 换成更严重的那条）
            it["sev"] = sev
            it["msg"] = msg
            if data is not None:
                it["data"] = data
        it["count"] += 1
        it["last"] = idx
        if data is not None and it.get("data") is None:
            it["data"] = data
        return it

    def issue_list(self):
        out = []
        for it in self.issues.values():
            out.append({k: it[k] for k in ("code", "sev", "msg", "key", "count", "first", "last", "phase", "data")})
        out.sort(key=lambda x: (SEV[x["sev"]], x["code"], x["key"]))
        return out

    # ---- 按键 ----
    async def set_keys(self, want):
        want = set(want)
        for k in sorted(self.keys - want):
            await self.b.key(k, False)
        for k in sorted(want - self.keys):
            await self.b.key(k, True)
        self.keys = want

    async def tap(self, k, hold=0.07):
        await self.b.key(k, True)
        await asyncio.sleep(hold)
        await self.b.key(k, False)

    # ---- 截图 ----
    async def shot(self, label, ascii_=False):
        if self.no_shots or not self.screens:
            return None
        fn = f"p1_{self.tag}_{label}.png"
        path = os.path.join(self.screens, fn)
        data = await self.b.shot(path)
        st = img_stats(data)
        rec = {"file": fn, "label": label, "phase": self.cur_phase, "at": round(time.time() - self.t0, 1), "stats": st}
        if st:
            self.check_pixels(rec)
        if ascii_:
            rec["ascii"] = ascii_thumb(data)
        self.shots.append(rec)
        return rec

    def check_pixels(self, rec):
        st = rec["stats"]
        if not st:
            return
        if st["mean"] < 8:
            self.issue("pixel_black", "hard", f"截图全黑 {rec['file']} mean={st['mean']}", rec["file"], data=st)
        elif st["mean"] > 245:
            self.issue("pixel_white", "hard", f"截图全白 {rec['file']} mean={st['mean']}", rec["file"], data=st)
        elif st["std"] < 3:
            self.issue("pixel_flat", "medium", f"截图近乎纯色 {rec['file']} mean={st['mean']} std={st['std']}", rec["file"], data=st)
        _jump_skip = ("codex", "over", "start", "restart", "natural_death", "landscape", "zone", "locked")
        if self.prev_shot_mean is not None and not re.match(r"^st\d+$", rec["label"]) and not any(k in rec["label"] for k in _jump_skip) and not any(k in self.prev_shot_label for k in _jump_skip):
            d = abs(st["mean"] - self.prev_shot_mean)
            if d > 45:
                self.issue("pixel_jump", "minor", f"相邻截图亮度突变 {rec['file']} Δmean={d:.1f}", rec["file"], data={"prev": self.prev_shot_mean, "cur": st["mean"]})
        self.prev_shot_mean = st["mean"]
        self.prev_shot_label = rec["label"]

    # ---- 采样 ----
    async def sample(self):
        s = await self.b.ev("window.__p1sample()")
        if not isinstance(s, dict) or "__jsErr" in s:
            self.issue("sample_js_error", "hard", f"采样 JS 异常: {s}", idx=len(self.samples), data=s if isinstance(s, dict) else None)
            return None
        s["i"] = len(self.samples)
        s["ph"] = self.cur_phase
        s["tt"] = round(time.time() - self.t0, 2)
        self.samples.append(s)
        self.check(s)
        return s

    def check(self, s):
        idx, P, W = s["i"], s["p"], {"halfW": 180, "halfD": 128, "yMax": 30}
        # ---- NaN / Inf ----
        if s.get("pBad"):
            self.issue("player_nonfinite", "hard", f"player 非有限值: {s['pBad']} @stage{s['p']['stage']}", ",".join(sorted(s["pBad"])), idx, data={"p": P})
        if s.get("pfBad"):
            self.issue("player_model_nonfinite", "hard", f"player.f 模型非有限值: {s['pfBad']}", ",".join(sorted(s["pfBad"])), idx, data={"pf": s["pf"]})
        if s.get("fishBad"):
            self.issue("fish_nonfinite", "hard", f"鱼 pos/scale 非有限: {s['fishBad']} 条 kinds={s.get('badKinds')}", idx=idx, data={"n": s["fishBad"], "kinds": s.get("badKinds")})
        if s.get("fishRotBad"):
            self.issue("fish_rot_nonfinite", "hard", f"鱼 rotation/scale 非有限: {s['fishRotBad']} 条", idx=idx, data={"n": s["fishRotBad"]})
        # ---- 坐标越界（玩家）----
        if P["x"] is not None and abs(P["x"]) > W["halfW"] * 1.05:
            self.issue("player_x_oob", "hard", f"player.x={P['x']} 超出 WORLD.halfW*1.05={W['halfW'] * 1.05}", idx=idx, data={"p": P})
        if P["z"] is not None and abs(P["z"]) > W["halfD"] * 1.05:
            self.issue("player_z_oob", "hard", f"player.z={P['z']} 超出 WORLD.halfD*1.05={W['halfD'] * 1.05}", idx=idx, data={"p": P})
        if P["y"] is not None:
            if P["y"] > 46:
                self.issue("player_y_gt46", "hard", f"player.y={P['y']} > 46", idx=idx, data={"p": P})
            if P["y"] > W["yMax"] + 1:
                self.issue("player_above_ymax", "hard", f"player.y={P['y']} > WORLD.yMax+1", idx=idx, data={"p": P})
            if P["pmin"] is not None and P["y"] < P["pmin"] - 1:
                if not P["alive"] or s["over"]:
                    # 死亡后 player.f=null：playerMinY() 的回退分支用 player.len*0.4（已含 scale）又乘了 st.scale → 返回值远高于真实沙面。
                    # 存活时 f 存在、公式正确；该分支只影响死亡/结算期间 __evo.playerMinY 的读数（自动化/调试接口）→ 轻微
                    self.issue("pmin_after_death_api", "minor", f"死亡后(player.f=null) __evo.playerMinY 返回 {P['pmin']:.2f}（真实沙面约 {P['pmin'] - 15:.1f}），y={P['y']:.2f}；playerMinY 回退分支把 player.len(已含 scale) 又乘了一次 st.scale [main.js:1066-1071]", idx=idx, data={"p": P})
                else:
                    self.issue("player_below_floor", "hard", f"player.y={P['y']} 低于地面-1 (pmin={P['pmin']})", idx=idx, data={"p": P})
            elif P["pmin"] is not None and P["y"] < P["pmin"] - 0.02:
                self.issue("player_in_floor", "medium", f"player.y={P['y']} 陷入沙面/石面 {P['pmin'] - P['y']:.2f}m", idx=idx, data={"p": P})
        if s.get("insol"):
            self.insol_n += 1
            if self.insol_n >= 2:
                self.issue("player_in_solid", "medium", f"player 位于礁石碰撞体内部 (x={P['x']:.1f}, z={P['z']:.1f}, y={P['y']:.1f}, insol={s['insol']})", idx=idx, data={"p": P})
        else:
            self.insol_n = 0
        # ---- 鱼越界 ----
        if s.get("fishFar"):
            self.fishfar_n += 1
            if self.fishfar_n >= 3:
                self.issue("fish_oob", "medium", f"鱼超出世界边界+45m: {s['fishFar']} 条", idx=idx, data={"n": s["fishFar"]})
        else:
            self.fishfar_n = 0
        if s.get("fishLow") or s.get("fishHi"):
            self.issue("fish_y_range", "medium", f"鱼 y 越界: low={s.get('fishLow')} hi={s.get('fishHi')}", idx=idx, data={"low": s.get("fishLow"), "hi": s.get("fishHi")})
        # ---- 静止卡死 ----
        # 注：贴近未解锁海域软边界（player._nearLocked）时朝区域内直推会速度为 0，是设计（可沿边滑行/有 🔒 提示）→ 不算卡死
        if s["started"] and P["alive"] and not s["over"] and not s["codex"] and self.move_intent and not s.get("nl") and P["spd"] is not None and P["spd"] < 0.06:
            self.stuck_n += 1
            if self.stuck_n == 1:
                self.stuck_start = idx
            if self.stuck_n >= 6:  # 3s @0.5s
                self.issue("stuck_zero_speed", "medium", f"按住前进 3s 速度仍≈0 (x={P['x']:.1f}, z={P['z']:.1f}, y={P['y']:.1f}, pmin={P['pmin']})", idx=idx, data={"p": P})
        else:
            self.stuck_n = 0
        # ---- AI 掠食者 ----
        for pr in (s.get("preds") or []):
            if pr.get("ch") and is_num(pr.get("ct")) and pr["ct"] > 8.6:
                k = pr["k"]
                self.pred_long[k] = self.pred_long.get(k, 0) + 1
                self.issue("pred_chase_over_cap", "medium", f"掠食者追击 _chaseT={pr['ct']}s > 上限 8.0s ({pr['k']} d={pr['d']})", k, idx, data=pr)
        # ---- HP / 死亡 ----
        if P["alive"] and is_num(P["hp"]) and P["hp"] <= 0:
            self.hp_zero_n += 1
            if self.hp_zero_n >= 2:
                self.issue("hp_zero_alive", "hard", f"HP={P['hp']} 但 player.alive 仍为 true", idx=idx, data={"p": P})
        else:
            self.hp_zero_n = 0
        if s["started"] and not P["alive"] and not s["over"] and is_num(P["hp"]) and P["hp"] <= 0:
            self.issue("dead_without_over", "medium", f"player 死亡(HP={P['hp']}) 但 over 面板未出现 (alive=0 started=1 over=0)", idx=idx, data={"p": P})
        if s["over"] and P["alive"]:
            self.issue("over_while_alive", "medium", "over 面板显示但 player.alive=true", idx=idx)
        # ---- UI ----
        ui = s.get("ui") or {}
        for fid in ("stage", "form", "hp", "st", "xpL", "xpN", "zoneCur", "eaten", "score"):
            v = ui.get(fid)
            if v is None or str(v).strip() == "":
                self.issue("ui_blank", "medium", f"UI 文本为空: {fid}={v!r} @stage{s['p']['stage']}", fid, idx, data={"ui": {k: ui.get(k) for k in ("stage", "form", "hp", "st", "xpL", "xpN", "zoneCur", "eaten", "score")}})
        if "undefined" in ui.get("xpU", "") or "NaN" in ui.get("xpU", ""):
            self.issue("ui_bad_text", "medium", f"xp-unlock 含异常文本: {ui.get('xpU')}", "xpU", idx)
        if s.get("bw"):
            self.issue("ui_bad_body_text", "medium", f"body 文本含 {s['bw']}", ",".join(s["bw"]), idx, data={"stage": ui.get("stage"), "form": ui.get("form")})
        if s.get("qm"):
            self.issue("ui_question_mark", "medium", f"body 文本含 {s['qm']} 个 ?/？", idx=idx, data={"stage": ui.get("stage"), "zoneCur": ui.get("zoneCur"), "lockInfo": ui.get("lockInfo")})
        for oid, o in (s.get("ovf") or {}).items():
            self.issue("ui_overflow", "medium", f"元素文本溢出 {oid} +{o}px @stage{s['p']['stage']}", oid, idx, data={"overflow": o, "text": (ui.get(oid) or "")[:120]})
        chk = s.get("chk") or {}
        if s["started"] and chk.get("nameOk") is False:
            self.issue("stage_ui_mismatch", "hard", f"HUD 名 {ui.get('stage')!r} != STAGES[{s['p']['stage']}].name {chk.get('stName')!r}", idx=idx, data=chk)
        if s["started"] and chk.get("kindOk") is False:
            self.issue("stage_model_mismatch", "hard", f"HUD/阶段模型不匹配: player.f.kind={chk.get('kind')} != STAGES[{s['p']['stage']}].kind={chk.get('stKind')} (HUD={chk.get('stName')})", idx=idx, data=chk)
        if s["started"] and chk.get("nextOk") is False:
            self.issue("next_name_mismatch", "medium", f"xp-next 与下一形态不符: ui={ui.get('xpN')!r} next={chk.get('nextName')!r}", idx=idx, data=chk)
        # UI 重叠 / 出屏
        rects = s.get("rects") or {}
        ids = list(rects.keys())
        for i in range(len(ids)):
            for j in range(i + 1, len(ids)):
                a, b = ids[i], ids[j]
                ov = rect_overlap(rects[a], rects[b])
                if ov > 24:
                    area_min = min((rects[a][2] - rects[a][0]) * (rects[a][3] - rects[a][1]), (rects[b][2] - rects[b][0]) * (rects[b][3] - rects[b][1])) or 1
                    frac = ov / area_min
                    sev = "medium" if frac > 0.12 else "minor"
                    self.issue("ui_overlap", sev, f"HUD 重叠: {a} × {b} = {ov}px²（占较小元素 {frac * 100:.0f}%）stage={s['p']['stage']}", f"{a}|{b}", idx, data={"a": rects[a], "b": rects[b], "stage": s["p"]["stage"], "frac": round(frac, 3)})
        for rid, r in rects.items():
            if r[0] < -1 or r[1] < -1 or r[2] > s["vw"] + 1 or r[3] > s["vh"] + 1:
                self.issue("ui_offscreen", "medium", f"HUD 元素出屏: {rid} rect={r} viewport={s['vw']}x{s['vh']}", rid, idx, data={"rect": r, "viewport": [s["vw"], s["vh"]]})
        # ---- 页面可见性（hidden 时 rAF 停摆 → 游戏时间冻结，属环境/阻塞问题）----
        if s.get("hid"):
            self.issue("page_hidden", "medium", f"document.hidden=1，rAF 停摆（gt={s.get('gt')}）", idx=idx, data={"gt": s.get("gt"), "phase": self.cur_phase})
        # ---- fps（这台机器 headless+ANGLE Metal 的基线本身只有 ~10-13fps，见 shots2/w4_fps.json；只报「相对基线大幅下降」）----
        fps = s.get("fps")
        if is_num(fps):
            base = self.fps_base if self.fps_base else 11.0
            if fps < min(8.0, base * 0.5):
                self.lowfps_n += 1
                if self.lowfps_n >= 4:
                    self.issue("fps_low", "medium", f"持续低帧率 fps={fps}（本场景基线 {base:.1f}）stage{s['p']['stage']} tier={s.get('tier')}", idx=idx, data={"fps": fps, "base": base})
            else:
                self.lowfps_n = 0

    # ---- 阶段级检查 ----
    async def audit(self, label):
        a = await self.b.ev(JS_AUDIT)
        if not isinstance(a, dict) or "__jsErr" in a:
            self.issue("audit_js_error", "hard", f"audit() 异常: {a}", label, data=None)
            return None
        rec = {"label": label, "phase": self.cur_phase, "preset": a.get("preset"), "total": a.get("total"), "ok": a.get("ok"), "allOk": a.get("allOk"),
               "presetOk": a.get("presetOk"), "presetAllOk": a.get("presetAllOk"), "mismatches": a.get("mismatches"), "ui": a.get("ui")}
        self.audits.append(rec)
        if not a.get("allOk"):
            self.issue("audit_fail", "medium", f"audit() allOk=false ok={a.get('ok')}/{a.get('total')} mismatches={a.get('mismatches')} @{label}", label, data=rec)
        u = a.get("ui") or {}
        if u.get("uiNameMatchesStage") is False or u.get("uiModelMatchesStage") is False or u.get("uiNextMatchesNext") is False:
            self.issue("audit_ui_fail", "hard", f"audit().ui 不匹配 @{label}: name={u.get('uiNameMatchesStage')} model={u.get('uiModelMatchesStage')} next={u.get('uiNextMatchesNext')}", label, data=u)
        return rec

    def phase_summary(self, ph):
        ss = [s for s in self.samples if s.get("ph") == ph["id"]]
        fps = [s["fps"] for s in ss if is_num(s.get("fps"))]
        if fps:
            fs = sorted(fps)
            ph["fpsMedian"] = round(fs[len(fs) // 2], 1)
            ph["fpsMin"] = round(min(fs), 1)
        mem = [s["mem"] for s in ss if is_num(s.get("mem")) and s["mem"] > 0]
        if mem:
            ph["memMB"] = [round(mem[0] / 1048576, 1), round(mem[-1] / 1048576, 1)]
        st = [s["p"]["stage"] for s in ss]
        if st:
            ph["stageMin"], ph["stageMax"] = min(st), max(st)
        ph["fishN"] = [min(s["fishN"] for s in ss), max(s["fishN"] for s in ss)] if ss else None
        if is_num(ph.get("gt0")) and is_num(ph.get("gt1")):
            ph["gameSecs"] = round(ph["gt1"] - ph["gt0"], 1)
        return ph


# ───────────────────────────── 自动驾驶（真实按键）─────────────────────────────
async def auto_tick(tr, t_start, seed):
    if time.time() < tr.suspend_until:
        await tr.set_keys(set())
        tr.move_intent = False
        return None
    l = await tr.b.ev("window.__p1light()")
    if not isinstance(l, dict) or "__jsErr" in l:
        await tr.set_keys(set())
        return None
    tr.move_intent = False
    if l.get("over") or not l.get("alive") or not l.get("started") or l.get("codex"):
        await tr.set_keys(set())
        return l
    if l.get("px") is not None and l.get("pd") is not None and 0.4 < l["pd"] < 42:
        gx, gy, gz = l["px"], l["py"], l["pz"]
    elif is_num(l.get("hp")) and is_num(l.get("maxHp")) and l["hp"] < l["maxHp"] * 0.45 and l.get("tx") is not None and is_num(l.get("td")) and l["td"] < 30:
        # 残血 + 掠食者接近 → 掉头逃（真实玩家行为；避免测试中途自然死亡打断阶段）
        dx0, dy0, dz0 = l["x"] - l["tx"], l["y"] - l["ty"], l["z"] - l["tz"]
        dl = math.sqrt(dx0 * dx0 + dz0 * dz0) or 1.0
        gx, gy, gz = l["x"] + dx0 / dl * 22, max(1.2, min(26.0, l["y"] + 2.0)), l["z"] + dz0 / dl * 22
    else:
        a = (time.time() - t_start) * 0.35 + seed
        gx, gy, gz = l["x"] + math.cos(a) * 12, max(1.2, min(26.0, l["y"] + math.sin(a * 0.7) * 2.0)), l["z"] + math.sin(a) * 12
    dx, dy, dz = gx - l["x"], gy - l["y"], gz - l["z"]
    dist = math.sqrt(dx * dx + dy * dy + dz * dz)
    want = set()
    if dist > 0.6:
        des = math.atan2(-dz, dx)
        err = (des - l["yaw"] + math.pi) % (2 * math.pi) - math.pi
        want.add("w")
        if err > 0.22:
            want.add("a")
        elif err < -0.22:
            want.add("d")
        if abs(err) < 0.9:
            if dy > 1.0:
                want.add("q")
            elif dy < -1.0:
                want.add("e")
    await tr.set_keys(want)
    tr.move_intent = "w" in want
    return l


async def play(tr, pid, seconds, plan=None, seed=0.0):
    """跑一段游玩：0.25s 自动驾驶 tick，0.5s 采样，按 plan 在指定秒数触发脚本动作。"""
    plan = plan or {}
    b = tr.b
    ph = {"id": pid, "at": round(time.time() - tr.t0, 1), "seconds": seconds, "events": [], "stageMin": None, "stageMax": None,
          "gt0": None, "gt1": None, "deaths": 0}
    tr.phases.append(ph)
    tr.cur_phase = pid
    evs = sorted(plan.get("events", []), key=lambda e: e[1])
    done = set()
    t0 = time.time()
    next_tick = 0.0
    next_sample = 0.0
    idx_e = 0
    dead_n = 0
    revived_gt = -99
    while True:
        el = time.time() - t0
        if el >= seconds:
            break
        while idx_e < len(evs) and el >= evs[idx_e][1]:
            name = evs[idx_e][0]
            idx_e += 1
            if name in done:
                continue
            done.add(name)
            await run_event(tr, ph, name, plan)
        if el >= next_tick:
            next_tick = el + 0.25
            await auto_tick(tr, t0, seed)
        if el >= next_sample:
            next_sample = el + 0.5
            s = await tr.sample()
            if s and s.get("hid"):
                # 兜底：页面被判定 hidden（rAF 停摆）→ bringToFront 唤醒（实测有效）
                try:
                    await b.call("Page.bringToFront")
                except Exception:
                    pass
            if s:
                if ph["gt0"] is None:
                    ph["gt0"] = s["gt"]
                ph["gt1"] = s["gt"]
                if s["over"] and s["gt"] - revived_gt > 3.0 and not plan.get("no_revive"):
                    # 自然死亡：结算面板出现 → 真实点击「再来一次」继续玩（QA 记为 natural_death，不算 bug）
                    ph["deaths"] += 1
                    rec = {"ev": "natural_death", "at": round(time.time() - tr.t0, 1), "phase": pid, "stage": s["p"]["stage"], "gt": s["gt"], "eaten": s["p"]["eaten"]}
                    await tr.shot(f"{pid}_natural_death")
                    clk = await b.click("#btn-again")
                    await asyncio.sleep(1.0)
                    rec["click"] = clk
                    s2 = await tr.sample()
                    rec["after"] = {"alive": s2["p"]["alive"] if s2 else None, "started": s2["started"] if s2 else None, "stage": s2["p"]["stage"] if s2 else None}
                    tr.actions.append(rec)
                    ph["events"].append(rec)
                    revived_gt = s["gt"]
                    dead_n = 0
                    await tr.set_keys(set())
                elif s["started"] and not s["p"]["alive"] and not s["over"]:
                    dead_n += 1
                    if dead_n >= 8:
                        tr.issue("dead_without_over_4s", "medium", f"死亡(HP={s['p']['hp']})后 4s 内结算面板未出现 (gt={s['gt']} stage={s['p']['stage']})", idx=s["i"], data={"p": s["p"]})
                else:
                    dead_n = 0
        await asyncio.sleep(0.03)
    await tr.set_keys(set())
    tr.move_intent = False
    tr.phase_summary(ph)
    tr.cur_phase = None
    return ph


async def run_event(tr, ph, name, plan):
    b = tr.b
    rec = {"ev": name, "at": round(time.time() - tr.t0, 1), "phase": ph["id"]}
    if name == "dash":
        before = await tr.sample()
        await tr.tap(" ", 0.08)
        await asyncio.sleep(0.16)
        after = await tr.sample()
        rec.update({"dashCd0": before["p"]["dashCd"] if before else None, "dashCd1": after["p"]["dashCd"] if after else None,
                    "dashT1": after["p"]["dashT"] if after else None, "stamina0": before["p"]["stamina"] if before else None,
                    "stamina1": after["p"]["stamina"] if after else None})
        if before and after and (before["p"]["dashCd"] or 0) > 0.05:
            rec["skipped"] = "cooldown"
        elif before and after:
            ok_cd = (after["p"]["dashCd"] or 0) > 0.5
            ok_st = (before["p"]["stamina"] - after["p"]["stamina"]) > 10
            rec["ok"] = bool(ok_cd and ok_st)
            if not ok_cd:
                tr.issue("dash_no_effect", "medium", f"按空格后 dashCd 仍为 {after['p']['dashCd']} (stamina {before['p']['stamina']}→{after['p']['stamina']})", idx=after["i"], data=rec)
            if not ok_st and (before["p"]["stamina"] or 0) >= 20:
                tr.issue("dash_no_cost", "medium", f"冲刺未扣体力 {before['p']['stamina']}→{after['p']['stamina']}", idx=after["i"], data=rec)
    elif name == "stealth_on":
        # 测试隐蔽期间暂停自动驾驶（否则自动啃咬会按设计「主动啃咬，隐蔽解除」，且吃鱼/被咬都会解除隐蔽 → 假阳性）
        tr.suspend_until = time.time() + 2.6
        await tr.set_keys(set())
        b4 = await tr.sample()
        await tr.tap("h", 0.07)
        await asyncio.sleep(0.5)
        mid = await tr.sample()
        rec.update({"was": b4["hide"]["on"] if b4 else None, "on": mid["hide"]["on"] if mid else None, "inCover": mid["hide"]["inCover"] if mid else None,
                    "stamina0": mid["p"]["stamina"] if mid else None, "gt0": mid["gt"] if mid else None,
                    "detectR": mid["hide"]["detectR"] if mid else None, "terrain": mid["hide"]["terrain"] if mid else None,
                    "toast": (mid["ui"].get("toast") or "")[:70] if mid else None})
        if mid and not mid["hide"]["on"]:
            toast_t = mid["ui"].get("toast") or ""
            if (mid["p"]["stamina"] or 0) < 20:
                rec["skipped"] = "low stamina"
            elif "解除" in toast_t or mid["hide"]["inCover"]:
                rec["note"] = "auto-cancelled: " + (toast_t[:40] or ("cover" if mid["hide"]["inCover"] else "?"))
            else:
                tr.issue("stealth_no_effect", "medium", f"按 H 后 hideInfo.on={mid['hide']['on']} (stamina={mid['p']['stamina']} toast={toast_t[:40]!r})", idx=mid["i"], data=rec)
        # ~2s 后看体力消耗
        await asyncio.sleep(1.55)
        late = await tr.sample()
        if mid and late:
            dgt = late["gt"] - mid["gt"]
            rec.update({"stamina1": late["p"]["stamina"], "gt1": late["gt"], "drainRate": round((mid["p"]["stamina"] - late["p"]["stamina"]) / max(1e-3, dgt), 2),
                        "stillOn": late["hide"]["on"], "tag": (late["ui"].get("hiddenTag") or "")[:60]})
            if mid["hide"]["on"] and late["hide"]["on"] and rec["drainRate"] < 6:
                tr.issue("stealth_drain_low", "minor", f"隐蔽体力消耗 {rec['drainRate']}/s < 10/s (gt {mid['gt']}→{late['gt']})", idx=late["i"], data=rec)
    elif name == "stealth_off":
        b4 = await tr.sample()
        await tr.tap("h", 0.07)
        await asyncio.sleep(0.45)
        after = await tr.sample()
        rec.update({"before": b4["hide"]["on"] if b4 else None, "on": after["hide"]["on"] if after else None})
        if b4 and after:
            # 再按一次 H 应该翻转（之前若已被「啃咬/被咬/体力耗尽」解除，这一下会重新打开，不算 bug）
            if after["hide"]["on"] == b4["hide"]["on"]:
                tr.issue("stealth_toggle_failed", "medium", f"再按 H 后隐蔽状态未翻转: before={b4['hide']['on']} after={after['hide']['on']}", idx=after["i"], data=rec)
            elif after["hide"]["on"]:
                # 本来已经关了（被自动解除），这一下又开了 → 记下原因，再关掉
                rec["note"] = "was auto-cancelled before; re-enabled then disabled again"
                await tr.tap("h", 0.07)
                await asyncio.sleep(0.4)
                s3 = await tr.sample()
                rec["on_after_retry"] = s3["hide"]["on"] if s3 else None
                if s3 and s3["hide"]["on"]:
                    tr.issue("stealth_off_failed", "medium", "第三次按 H 仍未关闭隐蔽", idx=s3["i"], data=rec)
    elif name == "eat":
        before = await tr.sample()
        r = await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; const st0 = P.stage;"
                       " const prey = E.spawnAt('shrimp', 1, P.x + 2.2, P.y, 1, P.z); const b = { eaten: P.eaten, xp: P.xp, stage: st0, need: P.need };"
                       " const ret = E.eat(prey, prey.len * prey.scale); return { b: b, ret: ret, eaten: P.eaten, xp: P.xp, stage: P.stage, stealth: P.stealth }; })())")
        await asyncio.sleep(0.35)
        after = await tr.sample()
        rec["js"] = r
        if isinstance(r, dict) and "eaten" in r:
            rec["ok"] = (r["eaten"] == r["b"]["eaten"] + 1)
            if not rec["ok"]:
                tr.issue("eat_no_effect", "hard", f"__evo.eat 后 eaten 未 +1: {r['b']['eaten']}→{r['eaten']}", idx=after["i"] if after else None, data=rec)
            if r["xp"] != 0 and r["stage"] != r["b"]["stage"]:
                pass
        else:
            tr.issue("eat_js_error", "hard", f"__evo.eat JS 异常: {r}", data=rec)
        if after and after["ui"].get("eaten") is not None:
            rec["hudEaten"] = after["ui"]["eaten"]
    elif name == "bite":
        before = await tr.sample()
        r = await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; P.invuln = 0; const hp0 = P.hp, st0 = P.stage, sh0 = P.shieldT || 0;"
                       " const pred = E.spawnAt('shark', 1, P.x - 3.0, P.y, 1, P.z); if (!pred) return { err: 'no pred' }; pred._biteT = 0;"
                       " const ret = E.bite(pred, Math.min(20, pred.len * pred.scale)); return { hp0: hp0, hp: P.hp, ret: ret, invuln: P.invuln, alive: P.alive, stealth: P.stealth, stage: P.stage, shield0: sh0, shield1: P.shieldT || 0, jawSoft: P.f ? (P.f._jawSoft || 0) : null }; })())")
        await asyncio.sleep(0.35)
        after = await tr.sample()
        rec["js"] = r
        if isinstance(r, dict) and "hp" in r:
            if (r.get("shield0") or 0) > 0.05:
                # 玩家身上有护盾道具：bitePlayer 走「护盾挡一次」分支（invuln=0.9、不扣血）→ 不是 bug
                rec["skipped"] = "shield"
                rec["shieldBroke"] = (r.get("shield1") or 0) < (r.get("shield0") or 0)
                if not rec["shieldBroke"]:
                    tr.issue("shield_not_consumed", "medium", f"护盾存在时被咬 shieldT 未减少: {r.get('shield0')}→{r.get('shield1')}", idx=after["i"] if after else None, data=rec)
            else:
                rec["ok"] = r["hp"] < r["hp0"]
                if not rec["ok"]:
                    tr.issue("bite_no_damage", "hard", f"__evo.bite 后 HP 未下降: {r['hp0']}→{r['hp']} (invuln={r['invuln']} shield0={r.get('shield0')})", idx=after["i"] if after else None, data=rec)
                elif r["hp"] > 0 and not (r.get("jawSoft") or 0) > 0.1:
                    tr.issue("bite_no_jaw_feedback", "minor", f"被咬后玩家 _jawSoft={r.get('jawSoft')}", idx=after["i"] if after else None, data=rec)
                if r["hp"] <= 0:
                    rec["note"] = "bite killed player (hp<=0)"
        else:
            tr.issue("bite_js_error", "hard", f"__evo.bite JS 异常: {r}", data=rec)
        if before and before["p"]["hp"] is not None and before["p"]["hp"] > 0 and r.get("hp", 1) > 0 and before["p"]["hp"] <= 0:
            pass
    elif name == "codex":
        await tr.set_keys(set())
        clk = await b.click("#btn-codex")
        await asyncio.sleep(0.55)
        snap = await b.ev("window.__p1codex()")
        rec["open"] = {"click": clk, "snap": snap}
        if not isinstance(snap, dict) or "__jsErr" in snap:
            tr.issue("codex_js_error", "hard", f"图鉴快照异常: {snap}", idx=len(tr.samples) - 1, data=rec)
        else:
            rec["ok"] = bool(snap.get("open") and not snap.get("hidden") and snap.get("cards") == 34 and snap.get("qm") == 0 and snap.get("overflowX", 1) <= 0 and snap.get("closeInView") and snap.get("panelInView"))
            if not clk.get("ok") or not (clk.get("inside") or clk.get("hit") == "btn-codex"):
                tr.issue("codex_click_miss", "medium", f"点击 📖 图鉴按钮未命中: {clk}", "open", idx=len(tr.samples) - 1, data=clk)
            if snap.get("cards") != 34:
                tr.issue("codex_cards", "medium", f"图鉴卡数 {snap.get('cards')} != 34", idx=len(tr.samples) - 1, data={"cards": snap.get("cards")})
            if snap.get("overflowX", 0) > 0:
                tr.issue("codex_overflow_x", "medium", f"图鉴横向溢出 +{snap['overflowX']}px", idx=len(tr.samples) - 1, data=snap)
            if snap.get("qm") or snap.get("bodyQm"):
                tr.issue("codex_question_mark", "medium", f"图鉴文本含问号 qm={snap.get('qm')} bodyQm={snap.get('bodyQm')}", idx=len(tr.samples) - 1, data={"qm": snap.get("qm")})
            if not snap.get("closeInView"):
                tr.issue("codex_close_offscreen", "medium", f"图鉴关闭按钮出屏: {snap.get('close')} viewport={tr.w}x{tr.h}", idx=len(tr.samples) - 1, data={"close": snap.get("close")})
            if not snap.get("panelInView"):
                tr.issue("codex_panel_offscreen", "medium", f"图鉴面板出屏: {snap.get('panel')} viewport={tr.w}x{tr.h}", idx=len(tr.samples) - 1, data={"panel": snap.get("panel")})
        await tr.shot(f"{ph['id']}_codex") if plan.get("codex_shot") else None
        clk2 = await b.click("#codex-close")
        await asyncio.sleep(0.45)
        closed = await b.ev("JSON.stringify({open: window.__evo.isCodexOpen(), hidden: document.getElementById('codex').classList.contains('hidden')})")
        rec["close"] = {"click": clk2, "state": closed}
        if not (isinstance(closed, dict) and closed.get("open") is False and closed.get("hidden") is True):
            tr.issue("codex_not_closed", "medium", f"点击 ✕ 后图鉴未关闭: {closed} click={clk2}", idx=len(tr.samples) - 1, data=rec)
    elif name.startswith("zone:"):
        kind = name.split(":", 1)[1]
        zl = await b.ev("window.__p1zones()")
        z = next((x for x in zl if x["kind"] == kind), None) if isinstance(zl, list) else None
        if not z:
            rec["err"] = "zone not found"
        else:
            await tr.set_keys(set())
            r = await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; P.x = %s; P.z = %s; P.vx = P.vy = P.vz = 0; return { x: P.x, z: P.z, stage: P.stage, unlocked: E.zoneUnlocked(E.zoneAt(P.x, P.z)) }; })())" % (z["x"], z["z"]))
            await asyncio.sleep(1.1)
            s = await tr.sample()
            rec.update({"zone": z["name"], "need": z["need"], "stage": s["p"]["stage"] if s else None,
                        "zoneCur": s["ui"].get("zoneCur") if s else None, "zoneAt": s.get("zone") if s else None,
                        "dist": round(math.hypot(s["p"]["x"] - z["x"], s["p"]["z"] - z["z"]), 2) if s else None, "r": z["r"],
                        "zoneLock": (s["ui"].get("zoneLock") or "")[:60] if s else None})
            if z["need"] <= (s["p"]["stage"] if s else 99):
                ok = bool(s and s.get("zone") == z["name"] and z["name"] in (s["ui"].get("zoneCur") or ""))
                rec["ok"] = ok
                if not ok:
                    tr.issue("zone_cur_mismatch", "medium", f"传送进 {z['name']} 后 zone-cur/zoneAt 不符: zoneAt={s.get('zone') if s else None} cur={s['ui'].get('zoneCur') if s else None}", kind, idx=s["i"] if s else None, data=rec)
            else:
                tr.issue("zone_unlock_logic", "medium", f"{z['name']} need={z['need']} > stage={s['p']['stage'] if s else None} 但被当作已解锁传送", kind, data=rec)
            if plan.get("zone_shot"):
                await tr.shot(f"{ph['id']}_zone_{kind}")
    elif name.startswith("locked:"):
        kind = name.split(":", 1)[1]
        zl = await b.ev("window.__p1zones()")
        z = next((x for x in zl if x["kind"] == kind), None) if isinstance(zl, list) else None
        if not z:
            rec["err"] = "zone not found"
        else:
            await tr.set_keys(set())
            # 注意：传送点要偏离圆心（x + 0.5r），否则恰好落在圆心时软边界 ux=0 不会把玩家推出去（真实游玩是从外侧靠近，不会正好落在圆心）
            await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; P.x = %s; P.z = %s; P.vx = P.vy = P.vz = 0; return 1; })())" % (z["x"] + z["r"] * 0.5, z["z"]))
            await asyncio.sleep(1.1)
            s = await tr.sample()
            inside = bool(s and math.hypot(s["p"]["x"] - z["x"], s["p"]["z"] - z["z"]) < z["r"] - 0.5)
            rec.update({"zone": z["name"], "need": z["need"], "stage": s["p"]["stage"] if s else None, "inside": inside,
                        "dist": round(math.hypot(s["p"]["x"] - z["x"], s["p"]["z"] - z["z"]), 2) if s else None, "r": z["r"],
                        "zoneLock": (s["ui"].get("zoneLock") or "")[:70] if s else None, "alive": s["p"]["alive"] if s else None})
            rec["ok"] = not inside
            if inside:
                tr.issue("locked_zone_entered", "medium", f"stage={rec['stage']} 进入未解锁海域 {z['name']}(need={z['need']}): dist={rec['dist']} r={z['r']}", kind, idx=s["i"] if s else None, data=rec)
            if plan.get("locked_shot"):
                await tr.shot(f"{ph['id']}_locked_{kind}")
    elif name == "evolve_natural":
        # 用真实吃鱼路径（__evo.eat → xp 攒满 → eatFish 内部调用 evolve()）触发一次「自然进化」
        r = await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; const st0 = P.stage, n0 = P.eaten; let n = 0;"
                       " while (P.xp < P.need && n < 30) { const prey = E.spawnAt('shrimp', 1, P.x + 2.2, P.y, 1, P.z); if (!prey) break; E.eat(prey, prey.len * prey.scale); n++; if (P.stage > st0) break; }"
                       " return { st0: st0, st: P.stage, n: n, xp: P.xp, need: P.need, name: E.STAGES[P.stage].name, eaten0: n0, eaten: P.eaten }; })())")
        await asyncio.sleep(0.6)
        s = await tr.sample()
        rec.update({"js": r, "stage": s["p"]["stage"] if s else None, "hud": (s["ui"].get("stage") if s else None), "hudNameOk": (s.get("chk") or {}).get("nameOk") if s else None})
        if isinstance(r, dict):
            rec["ok"] = r.get("st", 0) > r.get("st0", 0)
            if not rec["ok"] and (r.get("xp") or 0) < (r.get("need") or 999):
                tr.issue("natural_evolve_not_triggered", "medium", f"吃满经验后未进化: {r}", idx=s["i"] if s else None, data=rec)
            elif not rec["ok"]:
                tr.issue("natural_evolve_not_triggered", "hard", f"xp>=need 但阶段未变（eatFish 内部 evolve 未触发）: {r}", idx=s["i"] if s else None, data=rec)
        else:
            tr.issue("evolve_natural_js_error", "hard", f"evolve_natural JS 异常: {r}", data=rec)
    elif name == "stealth_deplete":
        r = await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; if (P.stealth) E.setStealth(false); P.stamina = 1.2; const ret = E.setStealth(true); return { ret: ret, st: P.stamina, stealth: P.stealth }; })())")
        await asyncio.sleep(1.4)
        s = await tr.sample()
        rec.update({"js": r, "on": s["p"]["stealth"] if s else None, "stamina": s["p"]["stamina"] if s else None,
                    "btnOn": None, "tag": (s["ui"].get("hiddenTag") or "")[:50] if s else None})
        if s and s["p"]["stealth"] and (s["p"]["stamina"] or 0) <= 0.05:
            tr.issue("stealth_zero_stamina_on", "medium", f"体力=0 仍处于隐蔽状态: stamina={s['p']['stamina']}", idx=s["i"], data=rec)
        if s and is_num(s["p"]["stamina"]) and s["p"]["stamina"] < -0.01:
            tr.issue("stamina_negative", "medium", f"体力为负: {s['p']['stamina']}", idx=s["i"], data=rec)
        if s and not s["p"]["stealth"] and (s["p"]["stamina"] or 0) > 1.0:
            rec["ok"] = True
    elif name.startswith("shot:"):
        rec["shot"] = await tr.shot(name.split(":", 1)[1], ascii_=bool(plan.get("ascii")))
    elif name == "release":
        await tr.set_keys(set())
    tr.actions.append(rec)
    ph["events"].append(rec)
    return rec


# ───────────────────────────── 场景 ─────────────────────────────
async def wait_boot(b, timeout=150):
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout:
        r = await b.ev(JS_WAIT)
        last = r
        if isinstance(r, dict) and r.get("evo") and r.get("zones") and (r.get("glb") or 0) + 0 >= 34 and (r.get("envT") or 0) > 0 and (r.get("envR", 0) + r.get("envF", 0)) >= r.get("envT", 0) and r.get("startDisabled") is False:
            return round(time.time() - t0, 2), r
        await asyncio.sleep(0.4)
    return None, last


async def run_scenario(base, cfg, screens, no_shots):
    tag, w, h, query = cfg["tag"], cfg["w"], cfg["h"], cfg["query"]
    b = Browser(w, h, tag, mobile=cfg.get("mobile", False), dpr=cfg.get("dpr", 1))
    tr = Tracker(b, cfg["key"], screens, tag, w, h, no_shots)
    res = {"key": cfg["key"], "tag": tag, "viewport": [w, h], "query": query, "mobile": cfg.get("mobile", False), "dpr": cfg.get("dpr", 1), "startedAt": time.strftime("%Y-%m-%d %H:%M:%S")}
    t0 = time.time()
    try:
        await b.start()
        url = base + query
        res["url"] = url
        await b.goto(url)
        boot_s, last = await wait_boot(b)
        res["bootWaitS"] = boot_s
        if boot_s is None:
            tr.issue("boot_timeout", "hard", f"页面 150s 内未完成 boot: last={last}")
        await asyncio.sleep(0.8)
        await b.ev(JS_INSTALL)
        ins = await b.ev("!!(window.__p1sample && window.__p1light && window.__p1codex && window.__p1zones && window.__p1)")
        if ins is not True:
            tr.issue("probe_install_failed", "hard", f"页面内探针安装失败: {ins}")
        info = await b.ev(JS_BOOT)
        res["boot"] = info
        if not isinstance(info, dict):
            tr.issue("boot_info_error", "hard", f"boot 信息读取失败: {info}")
            info = {}
        if info.get("glbFailed"):
            tr.issue("glb_failed", "medium", f"__glbFailed={info.get('glbFailed')} glbReady={info.get('glbReady')}")
        if info.get("envFailed"):
            tr.issue("env_glb_failed", "medium", f"__envGlb.failed={info.get('envFailed')}/{info.get('envTotal')}")
        a0 = info.get("audit") or {}
        if not a0.get("allOk"):
            tr.issue("boot_audit_fail", "medium", f"boot audit allOk=false: {a0}", data=a0)
        if info.get("qm"):
            tr.issue("boot_question_mark", "medium", f"开局页面文本含 {info['qm']} 个问号")
        if info.get("viewport") != [w, h]:
            tr.issue("viewport_mismatch", "medium", f"viewport {info.get('viewport')} != 请求的 {[w, h]} (dpr={info.get('dpr')})")
        await tr.shot("00_start_screen", ascii_=True)
        # 开局悬浮层自身重叠/出屏
        s0 = await tr.sample()
        if s0 and s0["started"]:
            tr.issue("auto_started", "minor", "未点开始就已 started=true")
        # ── 真实点击「开始」 ──
        clk = await b.click("#btn-start")
        res["startClick"] = clk
        await asyncio.sleep(1.5)
        s1 = await tr.sample()
        if not s1 or not s1["started"]:
            tr.issue("start_click_failed", "hard", f"点击开始按钮后未开始: click={clk} started={s1['started'] if s1 else None}", data=clk)
        await tr.shot("01_started", ascii_=True)
        # ── 自由游玩 ──
        F = cfg["free"]
        plans_free = {"events": [
            ["dash", round(F * 0.10, 2)],
            ["stealth_on", round(F * 0.20, 2)], ["stealth_off", round(F * 0.20 + 3.0, 2)],
            ["shot:02_free_mid", round(F * 0.5, 2)],
            ["eat", round(F * 0.58, 2)], ["evolve_natural", round(F * 0.65, 2)], ["bite", round(F * 0.82, 2)],
            ["shot:03_free_end", round(F - 0.4, 2)]]}
        ph_free = await play(tr, "free", F, plans_free, seed=0.3)
        # 场景基线帧率 = 自由游玩段中位数（这台机器 headless 的基线 ~10-13fps）
        ffps = sorted(s["fps"] for s in tr.samples if s.get("ph") == "free" and is_num(s.get("fps")))
        tr.fps_base = ffps[len(ffps) // 2] if ffps else None
        await tr.audit("free_end")
        # ── 强制进化 + 阶段游玩 ──
        P = cfg["phase"]
        for i, target in enumerate(cfg["stages"]):
            ev = await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; let n = 0; while (P.stage < %d && n < 40) { E.evolve(); n++; } return { n: n, stage: P.stage, name: E.STAGES[P.stage].name }; })())" % target)
            pid = "st%02d" % target
            # 等 HUD/模型跟上（低帧率环境帧间隔可达 100ms+），最多 5s
            settle = None
            st_js = None
            for _ in range(25):
                await asyncio.sleep(0.2)
                st_js = await b.ev("JSON.stringify({stage: window.__evo.player.stage, hud: document.getElementById('p-stage').textContent, name: window.__evo.STAGES[window.__evo.player.stage].name, kind: window.__evo.player.f ? window.__evo.player.f.kind : null, sk: window.__evo.STAGES[window.__evo.player.stage].kind})")
                if isinstance(st_js, dict) and st_js.get("hud") == st_js.get("name") and st_js.get("kind") == st_js.get("sk"):
                    settle = round((_ + 1) * 0.2, 1)
                    break
            ev_rec = {"phase": pid, "evolve": ev, "settleS": settle}
            if not isinstance(ev, dict) or ev.get("stage", 0) < target:
                tr.issue("evolve_target_failed", "hard", f"强制进化未到 stage {target}: {ev}", pid)
            if settle is None:
                tr.issue("hud_stale_after_evolve", "medium", f"evolve 后 5s 内 HUD 名/模型未跟上阶段 {target}: {st_js}", pid, data=ev_rec)
            res.setdefault("evolves", []).append(ev_rec)
            await tr.audit(pid + "_evolve")
            await tr.shot(pid, ascii_=True)
            evs = [["dash", round(P * 0.075, 2)], ["stealth_on", round(P * 0.15, 2)], ["stealth_off", round(P * 0.325, 2)]]
            if i % 2 == 0 or cfg.get("every_phase_eat"):
                evs.append(["eat", round(P * 0.40, 2)])
            if i in cfg.get("bite_stages", []):
                evs.append(["bite", round(P * 0.5125, 2)])
            if i in cfg.get("codex_stages", []):
                evs.append(["codex", round(P * 0.60, 2)])
            zk = cfg.get("zone_map", {}).get(i)
            if zk:
                evs.append(["zone:" + zk, round(P * 0.7125, 2)])
            lk = cfg.get("locked_map", {}).get(i)
            lks = cfg.get("lock_during_stealth", {}).get(i)
            if lk:
                evs.append(["locked:" + lk, round(P * 0.8125, 2)])
            if lks:
                # 在隐蔽提示条（手机 2 行）还亮着的时候触发未解锁海域提示 → 检验两者是否重叠
                evs.append(["locked:" + lks, round(P * 0.205, 2)])
            evs.append(["shot:" + pid + "_end", round(P - 0.4, 2)])
            await play(tr, pid, P, {"events": evs, "codex_shot": i in cfg.get("codex_stages", []), "zone_shot": bool(zk), "locked_shot": bool(lks), "ascii": True}, seed=1.7 * i + 0.11)
            await tr.audit(pid + "_end")
        # ── 死亡 / 重开 ──
        res["ecoEnd"] = await b.ev("JSON.stringify(Object.assign({}, window.__eco))")
        d = await b.ev("JSON.stringify((() => { const E = window.__evo, P = E.player; P.invuln = 0; P.hp = Math.min(P.hp, 7); const hp0 = P.hp;"
                       " P.stealth = false; const pred = E.spawnAt('shark', 1, P.x - 2.6, P.y, 1, P.z); if (!pred) return { err: 'no pred' };"
                       " E.bite(pred, 20); return { hp0: hp0, hp: P.hp, alive: P.alive, overT: E.game.overT, stage: P.stage, gt: E.game.time }; })())")
        over_state, waited = None, 0.0
        for k in range(40):  # 最多等 12s（低帧率下 overT 0.8 游戏秒可能要走 2s+ 墙钟）
            await asyncio.sleep(0.3)
            waited = round((k + 1) * 0.3, 1)
            st = await b.ev("JSON.stringify({alive: window.__evo.player.alive, hp: window.__evo.player.hp, started: window.__evo.game.started, overHidden: document.getElementById('over').classList.contains('hidden'), oScore: document.getElementById('o-score').textContent, oForm: document.getElementById('o-form').textContent, oEaten: document.getElementById('o-eaten').textContent, overT: +window.__evo.game.overT.toFixed(2), gt: +window.__evo.game.time.toFixed(2)})")
            if isinstance(st, dict) and st.get("overHidden") is False:
                over_state = st
                break
        await tr.sample()
        res["death"] = {"bite": d, "after": over_state, "waitedS": waited}
        if not over_state:
            tr.issue("death_over_timeout", "hard", f"HP 归零后 12s 内结算面板未出现: bite={d} waited={waited}s", data=res["death"])
        else:
            if not (over_state.get("alive") is False and over_state.get("started") is False):
                tr.issue("death_flow_broken", "hard", f"结算面板出现但状态异常: {over_state} bite={d}", data=res["death"])
            if not (over_state.get("oScore") or "").strip() or not (over_state.get("oForm") or "").strip():
                tr.issue("over_blank_text", "medium", f"结算面板空白: {over_state}", data=over_state)
        await tr.shot("over", ascii_=True)
        clk2 = await b.click("#btn-again")
        await asyncio.sleep(1.4)
        sr = await tr.sample()
        again = await b.ev("JSON.stringify({alive: window.__evo.player.alive, hp: window.__evo.player.hp, maxHp: window.__evo.player.maxHp, stage: window.__evo.player.stage, started: window.__evo.game.started, overHidden: document.getElementById('over').classList.contains('hidden')})")
        res["restart"] = {"click": clk2, "state": again}
        if not (isinstance(again, dict) and again.get("alive") and again.get("started") and again.get("hp") == again.get("maxHp") and again.get("stage") == 0 and again.get("overHidden")):
            tr.issue("restart_broken", "hard", f"点「再来一次」后状态异常: {again} click={clk2}", data=res["restart"])
        await tr.shot("restart", ascii_=False)
        # 重开后再玩 4s，确认可继续
        await play(tr, "after_restart", cfg.get("restart_secs", 4.0), {"events": [["eat", 1.0], ["dash", 1.8], ["stealth_deplete", 2.6]]}, seed=0.1)
        await tr.audit("after_restart")
        # ── 手机横屏（旋转）检查 ──
        if cfg.get("rotate_check"):
            rr = await b.ev("JSON.stringify({w: innerWidth, h: innerHeight, dpr: devicePixelRatio})")
            await b.call("Emulation.setDeviceMetricsOverride", width=h, height=w, deviceScaleFactor=cfg.get("dpr", 1), mobile=True, screenWidth=h, screenHeight=w)
            await asyncio.sleep(1.2)
            await tr.set_keys(set())
            sl = await tr.sample()
            await tr.shot("landscape", ascii_=False)
            res["landscape"] = {"before": rr, "after": {"w": sl["vw"], "h": sl["vh"], "rects": sl.get("rects"), "ovf": sl.get("ovf")} if sl else None}
            if sl and (sl["vw"] != h or sl["vh"] != w):
                tr.issue("rotate_viewport", "minor", f"旋转后 viewport={sl['vw']}x{sl['vh']}，期望 {h}x{w}", data=res["landscape"])
            await b.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=cfg.get("dpr", 1), mobile=True, screenWidth=w, screenHeight=h)
            await asyncio.sleep(1.0)
            await tr.set_keys(set())
            sr2 = await tr.sample()
            res["landscape"]["restored"] = {"w": sr2["vw"], "h": sr2["vh"]} if sr2 else None
    except Exception as e:
        import traceback
        tr.issue("scenario_exception", "hard", f"脚本异常: {type(e).__name__}: {e}", data={"tb": traceback.format_exc()[-1200:]})
        res["exception"] = traceback.format_exc()[-2000:]
    finally:
        try:
            res["errors"] = {"cdp": list(b.errs), "consoleErrors": list(b.console_errors), "consoleWarnings": list(b.console_warnings)[:20],
                             "pageErrors": await b.ev("JSON.stringify(window.__errs || [])")}
        except Exception:
            res["errors"] = {"cdp": list(b.errs), "consoleErrors": list(b.console_errors), "consoleWarnings": list(b.console_warnings)[:20]}
        await b.close()
    errs = res.get("errors") or {}
    for e in errs.get("cdp", []):
        tr.issue("page_error_cdp", "hard", f"页面异常: {e}", e[:80])
    for e in errs.get("consoleErrors", []):
        tr.issue("console_error", "medium", f"console.error: {e}", e[:80])
    for e in (errs.get("pageErrors") or []) if isinstance(errs.get("pageErrors"), list) else []:
        tr.issue("page_error_window", "hard", f"window error: {e}", str(e)[:80])
    # ── 汇总 ──
    final_checks(tr)
    res["elapsedS"] = round(time.time() - t0, 1)
    res["phases"] = tr.phases
    res["samples"] = tr.samples
    res["shots"] = tr.shots
    res["actions"] = tr.actions
    res["audits"] = tr.audits
    res["issues"] = tr.issue_list()
    res["summary"] = summarize(tr, cfg)
    res["summary"]["ecoEnd"] = res.get("ecoEnd")
    return res


def final_checks(tr):
    """整段游玩的趋势类检查：帧率持续下降 / 内存增长 / 生态异常 / 阶段进度。"""
    ss = tr.samples
    if not ss:
        return
    play_ss = [s for s in ss if s.get("started")]
    # fps：前半 vs 后半（只比较 stage >= 0 的游玩尾段）
    fps = [(s["i"], s["fps"]) for s in play_ss if is_num(s.get("fps")) and s["fps"] > 0]
    if len(fps) >= 20 and tr.fps_base:
        half = len(fps) // 2
        a = sorted(v for _, v in fps[:half]); b = sorted(v for _, v in fps[half:])
        ma, mb = a[len(a) // 2], b[len(b) // 2]
        if mb < ma * 0.6 and ma - mb > 3.0:
            tr.issue("fps_decline", "medium", f"帧率持续下降：前半中位 {ma:.1f} → 后半中位 {mb:.1f}（基线 {tr.fps_base:.1f}）", data={"a": ma, "b": mb})
    # 内存：首末 + 峰值
    mem = [(s["i"], s["mem"]) for s in play_ss if is_num(s.get("mem")) and s["mem"] > 0]
    if len(mem) >= 10:
        first, last, peak = mem[0][1], mem[-1][1], max(v for _, v in mem)
        if last > first * 1.6 and (last - first) > 80 * 1048576:
            tr.issue("mem_growth", "medium", f"JS 堆持续增长：{first / 1048576:.0f}MB → {last / 1048576:.0f}MB（峰值 {peak / 1048576:.0f}MB）", data={"first": first, "last": last})
    # 生态
    eco = (ss[-1].get("eco") or {}) if ss else {}
    if eco.get("bad"):
        tr.issue("eco_bad_targets", "medium", f"__eco.badTargets={eco.get('bad')}（NPC 互食非法目标）")
    # 玩家是否一直没吃到东西（注意 eaten 每局重置，所以看单局最大 eaten / 阶段推进）
    if play_ss:
        max_eaten = max((s["p"].get("eaten") or 0) for s in play_ss)
        levels = sorted(set(s["p"]["stage"] for s in play_ss))
        if len(play_ss) > 80 and max_eaten <= 1 and len(levels) <= 2:
            tr.issue("autopilot_no_progress", "minor", f"自动驾驶 {len(play_ss)} 个采样内单局最多只吃了 {max_eaten} 条、阶段 {levels}（自动驾驶未有效捕食，探索覆盖受限）")
    # 物种/阶段覆盖
    seen = sorted(set(s["p"]["stage"] for s in play_ss))
    if seen:
        tr.attrs["stagesSeen"] = seen


def summarize(tr, cfg):
    ss = tr.samples
    out = {"nSamples": len(ss), "nPhases": len(tr.phases), "nShots": len(tr.shots), "nActions": len(tr.actions), "nAudits": len(tr.audits),
           "nIssues": len(tr.issues), "bySev": {"hard": 0, "medium": 0, "minor": 0},
           "stagesPlayed": sorted(set(s["p"]["stage"] for s in ss if s.get("started"))),
           "maxStage": max([s["p"]["stage"] for s in ss], default=None),
           "eaten": [ss[0]["p"]["eaten"] if ss else None, ss[-1]["p"]["eaten"] if ss else None],
           "xp": [ss[0]["p"]["xp"] if ss else None, ss[-1]["p"]["xp"] if ss else None],
           "naturalEvolveStage": None}
    for it in tr.issues.values():
        out["bySev"][it["sev"]] += 1
    fps_all = [s["fps"] for s in ss if is_num(s.get("fps"))]
    if fps_all:
        fs = sorted(fps_all)
        out["fps"] = {"median": round(fs[len(fs) // 2], 1), "min": round(min(fs), 1), "max": round(max(fs), 1), "p10": round(fs[int(len(fs) * 0.1)], 1), "base": tr.fps_base}
    mem = [s["mem"] for s in ss if is_num(s.get("mem")) and s["mem"] > 0]
    if mem:
        out["memMB"] = {"first": round(mem[0] / 1048576, 1), "max": round(max(mem) / 1048576, 1), "last": round(mem[-1] / 1048576, 1)}
    # 阶段游玩时长（按 phase 统计）
    out["phaseSecs"] = [{"id": p["id"], "secs": p.get("seconds"), "gameSecs": p.get("gameSecs"), "deaths": p.get("deaths"), "n": len([s for s in ss if s.get("ph") == p["id"]]),
                         "stageMin": p.get("stageMin"), "stageMax": p.get("stageMax"), "fpsMedian": p.get("fpsMedian"), "fpsMin": p.get("fpsMin"), "memMB": p.get("memMB")} for p in tr.phases]
    # 像素统计
    if tr.shots:
        means = [s["stats"]["mean"] for s in tr.shots if s.get("stats")]
        if means:
            out["shotMean"] = {"min": min(means), "max": max(means), "first": means[0], "last": means[-1]}
    # 生态
    e0, e1 = (ss[0]["eco"] if ss else {}), (ss[-1]["eco"] if ss else {})
    out["eco"] = {"npcEat": e1.get("npcEat"), "hunts": e1.get("hunts"), "bad": e1.get("bad")}
    # 自然游玩统计：自然掉血次数（被掠食者咬到）、最长追击时间、鱼数上限、单局最多吃鱼数、自然进化
    prev, drops = None, 0
    for s in ss:
        if prev and s.get("started") and s["p"]["alive"] and prev.get("started") and prev["p"]["alive"] and s["ph"] == prev["ph"] and s["p"]["hp"] < prev["p"]["hp"] - 0.5:
            drops += 1
        prev = s
    out["naturalHpDrops"] = drops
    out["maxChaseT"] = round(max([(pr.get("ct") or 0) for s in ss for pr in (s.get("preds") or []) if pr.get("ch")] or [0]), 2)
    out["maxFishN"] = max([s["fishN"] for s in ss] or [0])
    out["maxEatenPerLife"] = max([(s["p"].get("eaten") or 0) for s in ss] or [0])
    out["naturalDeaths"] = sum(p.get("deaths") or 0 for p in tr.phases)
    out["naturalEvolveStage"] = None
    return out


# ───────────────────────────── main ─────────────────────────────
DEFAULT_DESK = {"key": "desktop", "tag": "desk", "w": 1280, "h": 800, "query": "?q=high", "mobile": False, "dpr": 1,
                "stages": [3, 6, 9, 12, 15, 18, 21, 26], "free": 60, "phase": 16,
                "codex_stages": [1, 3, 5, 7], "bite_stages": [1, 3, 5, 7],
                "zone_map": {1: "kelp", 3: "coral", 5: "canyon", 7: "core"}, "locked_map": {}, "lock_during_stealth": {0: "coral"}, "restart_secs": 4.0}
DEFAULT_MOB = {"key": "mobile", "tag": "mob", "w": 390, "h": 844, "query": "?q=medium&lite=1", "mobile": True, "dpr": 2,
               "stages": [2, 8, 14, 20], "free": 25, "phase": 12,
               "codex_stages": [0, 2], "bite_stages": [1, 3],
               "zone_map": {1: "coral", 2: "canyon", 3: "kelp"}, "locked_map": {}, "lock_during_stealth": {0: "kelp"}, "restart_secs": 3.0, "rotate_check": True}


def build_md(dump):
    """把 JSON 压成一份可读摘要（报告正文在 p1_explore_report.md 里手写，这里是自动附带的原始摘要）"""
    L = ["# p1 探索式实测 · 自动摘要", "", f"- 时间：{dump['meta']['when']}；commit：`{dump['meta']['commit']}`；base：`{dump['meta']['base']}`", ""]
    for key, r in dump["scenarios"].items():
        s = r["summary"]
        L.append(f"## {key} — {r['viewport'][0]}×{r['viewport'][1]} `{r['query']}`")
        L.append(f"- boot {r.get('bootWaitS')}s；阶段 {s['nPhases']} 个；采样 {s['nSamples']}；动作 {s['nActions']}；截图 {s['nShots']}；问题 {s['nIssues']}（hard {s['bySev']['hard']} / medium {s['bySev']['medium']} / minor {s['bySev']['minor']}）")
        L.append(f"- 玩到阶段：{s['stagesPlayed']}；fps={s.get('fps')}；mem={s.get('memMB')}；eco={s.get('eco')}")
        L.append("")
        L.append("| 严重度 | code | 次数 | 阶段 | 说明 |")
        L.append("|---|---|---|---|---|")
        for it in r["issues"]:
            L.append(f"| {it['sev']} | {it['code']} | {it['count']} | {it['phase']} | {str(it['msg']).replace('|', '/')} |")
        L.append("")
    return "\n".join(L)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None, help="如 http://127.0.0.1:8790/index.html（默认自起 http.server）")
    ap.add_argument("--only", default="desktop,mobile")
    ap.add_argument("--screens", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--out-json", default=os.path.join(ROOT, "shots2", "p1_playtest.json"))
    ap.add_argument("--out-md", default=os.path.join(ROOT, "shots2", "p1_playtest.md"))
    ap.add_argument("--no-shots", action="store_true")
    ap.add_argument("--fast", action="store_true", help="冒烟：自由 8s / 阶段 6s / 只玩少量阶段")
    a = ap.parse_args()

    srv = None
    base = a.base
    if not base:
        srv = Server().start()
        base = f"http://127.0.0.1:{srv.port}/index.html"
    os.makedirs(a.screens, exist_ok=True)
    os.makedirs(os.path.dirname(a.out_json), exist_ok=True)

    cfgs = []
    for k in a.only.split(","):
        cfg = dict(DEFAULT_DESK if k == "desktop" else DEFAULT_MOB)
        if a.fast:
            cfg["free"] = 8
            cfg["phase"] = 6
            cfg["stages"] = [3] if k == "desktop" else [2]
            cfg["codex_stages"] = [0]
            cfg["bite_stages"] = [0]
            cfg["restart_secs"] = 3.0
        cfgs.append(cfg)

    dump = {"meta": {"when": time.strftime("%Y-%m-%d %H:%M:%S"), "base": base, "fast": a.fast, "args": vars(a)}, "scenarios": {}}
    try:
        for cfg in cfgs:
            r = None
            for attempt in (1, 2):
                print(f"[{cfg['key']}] start {cfg['w']}x{cfg['h']} {cfg['query']} stages={cfg['stages']} free={cfg['free']}s phase={cfg['phase']}s" + ("" if attempt == 1 else " (retry)"), flush=True)
                r = await run_scenario(base, cfg, a.screens, a.no_shots)
                if not r.get("exception") or attempt == 2:
                    break
                print(f"[{cfg['key']}] 浏览器/CDP 异常，重跑本场景一次: {str(r.get('exception'))[-160:]}", flush=True)
            dump["scenarios"][cfg["key"]] = r
            s = r["summary"]
            print(f"[{cfg['key']}] done {r['elapsedS']}s boot={r.get('bootWaitS')}s samples={s['nSamples']} actions={s['nActions']} issues={s['nIssues']} "
                  f"hard={s['bySev']['hard']} medium={s['bySev']['medium']} minor={s['bySev']['minor']} stages={s['stagesPlayed']} fps={s.get('fps')} mem={s.get('memMB')}", flush=True)
            for it in r["issues"]:
                if it["sev"] in ("hard", "medium"):
                    print(f"   [{it['sev']}] {it['code']} x{it['count']} ({it['phase']}): {it['msg'][:180]}", flush=True)
    finally:
        if srv:
            srv.stop()
    try:
        dump["meta"]["commit"] = subprocess.check_output(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        dump["meta"]["commit"] = "?"
    with open(a.out_json, "w") as f:
        json.dump(dump, f, ensure_ascii=False)
    md = build_md(dump)
    with open(a.out_md, "w") as f:
        f.write(md + "\n")
    print("saved:", a.out_json, a.out_md, flush=True)
    hard = any(it["sev"] == "hard" for r in dump["scenarios"].values() for it in r["issues"])
    return 0 if not hard else 2


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
