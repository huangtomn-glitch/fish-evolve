#!/usr/bin/env python3
"""f1_regression.py —— v4.7 全量回归（真实 index.html，Chrome for Testing headless + ANGLE Metal，CDP）

用法（仓库根目录起 http 服务，如 `python3 -m http.server 8797 --bind 127.0.0.1`）:
  python3 tools/f1_regression.py --base http://127.0.0.1:8797/index.html
  python3 tools/f1_regression.py --base http://127.0.0.1:8797/index.html --tag f1 --screens shots2

逐项（桌面 1280×800 = ?q=high；手机 390×844 = ?q=medium；另加手机 ?q=high&lite=1 顶点注入/水面着色器编译）:
  A 开局：零报错、__glbReady=34、__envGlb 14/14 ok、__evoAudit() 全过、页面文本无「？」
  B 三档画质 q=low/medium/high 切换：无报错、qualityInfo 有值、水面网格/微法线/云层档位正确（手机封顶 48²/2/2）
  C 进化链：stage 0→26 逐个 evolve：HUD 当前形态名与 STAGES 一致、下一形态恒为？？？、模型 kind 与 UI 名一致、无报错、toast/横幅不泄露下一形态名
  D 捕食/被咬/张嘴：__evo.eat（+1 经验/分数、_biteT=0.66、uJaw 升到 ~0.9 再咬合）、__evo.bite（扣血、_jawSoft、掠食者 _biteT、uJaw 上升）
  E 隐蔽：开关、体力 -10/s、地形/速度 → 探测距离（开阔 ×0.9、高速 ×1.25、detectK≤1）、HUD 提示、被咬/啃咬自动解除
  F 海域解锁：stage1 推向海藻森林被挡+提示；stage10 进入深海岩廊
  G NPC 互食：10s 游戏时间内 npcEat>0、badTargets=0、玩家 alive/state=player、npcEat(player.f) 拒绝
  H 无图鉴/不剧透：无图鉴按钮/面板/接口、无路线条、下一形态=？？？、无解锁能力预告、toast/横幅不出现下一形态名
  I 顶点注入/水面着色器：?q=high&lite=1（手机 390×844，assets/fish_m + env_m，水面 high 封顶 48²/2/2）零警告/零报错
输出 shots2/f1_regression.json + shots2/f1_regression.md（逐项 PASS/FAIL）
"""
import argparse, asyncio, base64, json, os, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
EXTRA = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]
STAGE_SEQ = ['sardine', 'clown', 'butterfly', 'tang', 'wrasse', 'yellowtail', 'snapper', 'triggerfish', 'parrot', 'lionfish',
             'grouper', 'mahi', 'barracuda', 'tuna', 'sunfish', 'manta', 'hammerhead', 'whaleshark', 'shark', 'orca']


class Browser:
    def __init__(self, w, h, tag):
        self.w, self.h, self.tag = w, h, tag
        self.prof = os.environ.get("TMPDIR", "/tmp") + f"/f1-regr-profile-{tag}"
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
        tabs = port = None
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
        await self.call("Emulation.setDeviceMetricsOverride", width=self.w, height=self.h, deviceScaleFactor=1, mobile=False)

    async def call(self, method, **params):
        self.mid += 1
        mid = self.mid
        await self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            m = json.loads(await self.ws.recv())
            if m.get("id") == mid:
                if "error" in m:
                    raise RuntimeError(m["error"])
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
        open(path, "wb").write(base64.b64decode(s["data"]))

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


JS_BOOT = r"""(() => {
  const E = window.__evo; const q = E.qualityInfo(); const a = E.audit(); const tb = document.body.innerText;
  return JSON.stringify({ glbReady: window.__glbReady, glbFailed: window.__glbFailed, lite: window.__glbLite, glbBase: window.__glbBase,
    env: { ready: window.__envGlb.ready, failed: window.__envGlb.failed, total: window.__envGlb.total, state: window.__envGlb.state,
      base: window.__envGlb.base, lite: window.__envGlb.lite, fallback: window.__envGlb.fallback, instances: window.__envGlb.instances, wreckOk: window.__envGlb.wreckOk },
    zones: !!window.__zones, zoneN: window.__zones ? window.__zones.zones.length : 0,
    q: { tier: q.tier, source: q.source, pr: q.pixelRatio, db: q.drawingBuffer, water: q.water, rays: q.uRays, dof: q.uDof, shafts: q.shafts, shv: q.shaftsVisible, particles: q.envParticles, pd: q.envParticlesDrawn, viewport: q.viewport },
    audit: { preset: a.preset, total: a.total, ok: a.ok, allOk: a.allOk, presetOk: a.presetOk, presetAllOk: a.presetAllOk, mismatches: a.mismatches,
      uiNextHidden: a.ui.uiNextHidden, uiNoCodex: a.ui.uiNoCodex, noUnlockSpoiler: a.ui.uiNoUnlockSpoiler },
    dom: { btnCodex: !!document.getElementById('btn-codex'), codex: !!document.getElementById('codex'), chain: !!document.getElementById('chain'), startChain: !!document.getElementById('start-chain') },
    nextNameLeak: tb.indexOf(a.ui.nextName) >= 0, routeLeak: ['鲸鲨', '大白鲨', '虎鲸', '大魣', '→'].filter(w => tb.indexOf(w) >= 0),
    qm: (tb.match(/[?？]/g) || []).length, viewport: [innerWidth, innerHeight], aspect: +(innerWidth / innerHeight).toFixed(3), ua: navigator.userAgent.slice(0, 60) }); })()"""

JS_START = r"""(async () => {
  const E = window.__evo; E.startGame(); await new Promise(r => setTimeout(r, 1300));
  const a = E.audit(); const hudTxt = document.getElementById('hud').innerText;
  return JSON.stringify({ started: E.game.started, alive: E.player.alive, stage: E.player.stage, len: +E.player.len.toFixed(2),
    pStage: document.getElementById('p-stage').textContent,
    auditUi: { stage: a.ui.playerStage, name: a.ui.playerStageName, kind: a.ui.playerModelKind, nameOk: a.ui.uiNameMatchesStage, modelOk: a.ui.uiModelMatchesStage,
      nextHidden: a.ui.uiNextHidden, noCodex: a.ui.uiNoCodex, noUnlock: a.ui.uiNoUnlockSpoiler, pForm: a.ui.pForm, xpLabel: a.ui.xpLabel, xpNext: a.ui.xpNext },
    nextName: a.ui.nextName,
    leak: { nextName: hudTxt.indexOf(a.ui.nextName) >= 0, unlock: hudTxt.indexOf('解锁能力') >= 0, arrow: hudTxt.indexOf('→') >= 0, btnCodex: !!document.getElementById('btn-codex') },
    qm: (document.body.innerText.match(/[?？]/g) || []).length,
    hudVisible: !document.getElementById('hud').classList.contains('hidden'), startHidden: document.getElementById('start').classList.contains('hidden'),
    hint: document.getElementById('hint').textContent.slice(0, 60), fishN: E.fishSys.list.length,
    player: { glb: !!(E.player.f && E.player.f.glb), jaw: !!(E.player.f && E.player.f.jaw), skin: E.player.f ? E.player.f.kind : null } }); })()"""

JS_QUALITY = r"""(async () => {
  const E = window.__evo; const out = []; const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (const t of ['low', 'medium', 'high']) {
    E.setQuality(t); await sleep(500); const q = E.qualityInfo();
    out.push({ want: t, tier: q.tier, source: q.source, pr: +q.pixelRatio.toFixed(2), db: q.drawingBuffer, rays: q.uRays, dof: q.uDof, shafts: q.shafts, shv: q.shaftsVisible, particles: q.envParticles, pd: q.envParticlesDrawn, rt: q.rtSize, water: q.water });
  }
  return JSON.stringify(out); })()"""

JS_EVOLVE = r"""(async () => {
  const E = window.__evo; const sleep = ms => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(260);
  const rows = [];
  const hudTxt = () => (document.getElementById('hud').classList.contains('hidden') ? '' : document.getElementById('hud').innerText)
    + (document.getElementById('toast').classList.contains('show') ? '\n' + document.getElementById('toast').textContent : '')
    + (document.getElementById('evolve').classList.contains('hidden') ? '' : '\n' + document.getElementById('evolve').innerText);
  for (let n = 0; n < 27; n++) {
    await sleep(160);
    const a = E.audit(); const st = E.STAGES[E.player.stage]; const nxt = E.STAGES[E.player.stage + 1]; const ht = hudTxt();
    rows.push({ stage: E.player.stage, kind: st.kind, zh: st.zh, name: st.name, expName: (n >= 20 ? '远古·' : '') + st.zh, len: +E.player.len.toFixed(3), stageLen: +st.len.toFixed(3),
      uiStage: a.ui.pStage, uiNameOk: a.ui.uiNameMatchesStage, uiModelOk: a.ui.uiModelMatchesStage, uiNextHidden: a.ui.uiNextHidden, uiNoCodex: a.ui.uiNoCodex,
      uiNoUnlock: a.ui.uiNoUnlockSpoiler, modelKind: a.ui.playerModelKind,
      nextName: a.ui.nextName, xpNext: a.ui.xpNext, xpUnlock: a.ui.xpUnlock, leakNext: ht.indexOf(a.ui.nextName) >= 0, leakUnlock: ht.indexOf('解锁能力') >= 0,
      modelGlb: !!(E.player.f && E.player.f.glb), modelState: E.player.f ? E.player.f.state : null });
    E.evolve();
  }
  await sleep(200); E.startGame(); await sleep(260);
  return JSON.stringify(rows); })()"""

JS_JAW = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = ms => new Promise(r => setTimeout(r, ms));
  E.startGame();
  // v10：清掉开局 6 条近身猎物 + 停掉刷鱼/道具/事件 —— 原来 300ms 内随机被自动吃掉 1~3 条，
  //      eaten 3/4 时这一步再吃一条会触发 evolve()（新鱼 _biteT 归零 → uJaw 不咀嚼的假失败）；
  //      同时也避免这 0.6s 内刷出护盾挡掉后面的 E.bite
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9;
  await sleep(300);
  if (P.f) P.f._biteT = 0; await sleep(280);
  const jaw0 = P.f && P.f.jaw ? +P.f.jaw.value.toFixed(3) : null;
  const prey = E.spawnAt('shrimp', 1, P.x + 2.4, P.y, 1, P.z);
  await sleep(120);
  const before = { eaten: P.eaten, xp: P.xp, score: P.score, need: P.need, len: P.len };
  const eatRet = E.eat(prey, prey.len * prey.scale);
  const justAfter = { biteT: +(P.f._biteT || 0).toFixed(3), eaten: P.eaten, xp: P.xp, score: P.score };
  // v10：采样窗 950ms→最多 2400ms（headless 游戏内时间只有墙钟 0.6~0.8×，950ms 内 0.66s 咀嚼窗口走不完 →
  //      jaw 只落到 0.55 左右就判 FAIL）；见到 max≥0.6 且 min≤0.4 即可提前结束
  const ps = []; const t0 = performance.now(); let pmax = -1, pmin = 9;
  while (performance.now() - t0 < 2400) {
    const v = P.f && P.f.jaw ? +P.f.jaw.value.toFixed(3) : -1; ps.push(v);
    if (v > pmax) pmax = v; if (v < pmin) pmin = v;
    if (ps.length > 8 && pmax >= 0.6 && pmin <= 0.4) break;
    await sleep(40);
  }
  // ---- bite ----
  await sleep(150); P.invuln = 0; const hp0 = P.hp; const wasStealth = P.stealth;
  const pred = E.spawnAt('shark', 1, P.x - 3.2, P.y, 1, P.z);
  if (pred) pred._biteT = 0; await sleep(160);
  const predJaw0 = pred && pred.jaw ? +pred.jaw.value.toFixed(3) : null;
  const predBiteT0 = pred ? +(pred._biteT || 0).toFixed(3) : null;
  const biteRet = E.bite(pred, pred.len * pred.scale);
  const afterBite = { hp: P.hp, hp0, jawSoft: +(P.f._jawSoft || 0).toFixed(3), predBiteT: pred ? +(pred._biteT || 0).toFixed(3) : null, predJawUniform: !!(pred && pred.jaw), invuln: +(P.invuln || 0).toFixed(2) };
  const qs = []; const t1 = performance.now(); let qmax = -1;
  while (performance.now() - t1 < 1100) { const v = pred && pred.jaw ? +pred.jaw.value.toFixed(3) : -1; qs.push(v); if (v > qmax) qmax = v; if (qmax >= 0.78 && qs.length > 6) break; await sleep(40); }   // v10：520ms→最多 1100ms（同咀嚼窗口受游戏内时间 0.6~0.8× 拖慢）
  const pj = []; const t2 = performance.now();
  while (performance.now() - t2 < 360) { pj.push(P.f && P.f.jaw ? +P.f.jaw.value.toFixed(3) : -1); await sleep(40); }
  return JSON.stringify({ jaw0, before, justAfter, eatRet, playerJawSamples: ps, playerJawMax: Math.max.apply(null, ps), playerJawMin: Math.min.apply(null, ps),
    predJaw0, predBiteT0, biteRet, afterBite, predJawSamples: qs, predJawMax: Math.max.apply(null, qs), playerJawSoftSamples: pj, playerJawSoftMax: Math.max.apply(null, pj), wasStealth }); })()"""

JS_STEALTH = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = ms => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(300);
  // 清场：开局 6 条近身猎物可能被自动吃掉（吃鱼会「主动啃咬」解除隐蔽）→ 先移除所有 NPC，避免污染隐蔽实验
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  await sleep(80); P.stamina = 100;
  const spots = {};
  for (let d = 3; d < 160 && !(spots.open && spots.coral && spots.kelp); d += 1.5) {
    for (let a = 0; a < 6.283; a += 0.25) {
      const x = Math.cos(a) * d, z = Math.sin(a) * d; const tr = E.stealthTerrainAt(x, z);
      if (spots[tr.kind]) continue;
      const zn = E.zoneAt(x, z); if (zn && !E.zoneUnlocked(zn)) continue;
      spots[tr.kind] = { x: +x.toFixed(2), z: +z.toFixed(2), terrainK: tr.k };
    }
  }
  const probe = (spot, speedRatio, dash) => {
    P.x = spot.x; P.z = spot.z; P.vx = P.vz = P.vy = 0; P.dashT = dash ? 0.2 : 0;
    const st = E.STAGES[P.stage]; if (speedRatio > 0) P.vx = st.speed * speedRatio;
    E.refreshStealthInfo(true); const h = E.hideInfo(); P.vx = P.vz = P.vy = 0; P.dashT = 0; return h;
  };
  const onRet = E.setStealth(true); await sleep(80);
  const matrix = {};
  for (const k of ['open', 'coral', 'kelp']) matrix[k] = { low: probe(spots[k], 0, false), mid: probe(spots[k], 0.5, false), high: probe(spots[k], 0.8, false) };
  P.x = spots.open.x; P.z = spots.open.z; P.vx = P.vz = P.vy = 0; P.dashT = 0; E.refreshStealthInfo(true); await sleep(320);
  const tag = { text: document.getElementById('hidden-tag').textContent, show: document.getElementById('hidden-tag').classList.contains('show'), btnOn: document.getElementById('btn-stealth').classList.contains('on') };
  const s0 = { stamina: P.stamina, t: E.game.time }; await sleep(1500); const s1 = { stamina: P.stamina, t: E.game.time };
  const drain = { dStamina: +(s0.stamina - s1.stamina).toFixed(2), dT: +(s1.t - s0.t).toFixed(3), rate: +((s0.stamina - s1.stamina) / Math.max(1e-3, s1.t - s0.t)).toFixed(2), stillOn: P.stealth };
  // 被咬自动解除
  P.invuln = 0; const hp0 = P.hp; const pred = E.spawnAt('shark', 1, P.x - 3.2, P.y, 1, P.z); await sleep(120);
  E.bite(pred, pred.len * pred.scale); await sleep(60);
  const afterBite = { on: P.stealth, hp: P.hp, hp0, btnOn: document.getElementById('btn-stealth').classList.contains('on'), detectK: +(P.stealthDetect || 1).toFixed(3) };
  // 啃咬自动解除
  P.invuln = 3; P.stamina = 100; E.setStealth(true); await sleep(80); const on2 = P.stealth;
  const prey = E.spawnAt('shrimp', 1, P.x + 2.6, P.y, 1, P.z); await sleep(100); E.eat(prey, prey.len * prey.scale);
  const afterEat = { on2: on2, on: P.stealth };
  const offRet = E.setStealth(false); await sleep(60);
  const off = { on: P.stealth, detectK: +(P.stealthDetect || 1).toFixed(3) };
  return JSON.stringify({ spots, onRet, matrix, tag, drain, afterBite, afterEat, offRet, off }); })()"""

JS_ZONES = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = ms => new Promise(r => setTimeout(r, ms));
  const zs = window.__zones.zones; const kz = zs.find(z => z.kind === 'kelp'), cz = zs.find(z => z.kind === 'canyon');
  const zl = document.getElementById('zone-lock'), zc = document.getElementById('zone-cur');
  E.startGame(); await sleep(240); E.evolve(); await sleep(240);
  const st1 = P.stage;
  // rls1：全部海域初始开放 —— stage 1 时 5 区 unlocked、need=0、锁定提示为空
  const zones0 = E.zoneState();
  const atStart = { stage: st1, allUnlocked: zones0.every(z => z.unlocked), needAll0: zones0.every(z => z.need === 0),
    zones: zones0.map(z => ({ n: z.name, need: z.need, unlocked: z.unlocked })),
    stageMap: zs.map(z => ({ n: z.name, need: E.ZONE_STAGE[z.kind] })), lockShow: zl.classList.contains('show'), lockText: zl.textContent };
  // stage 1 直接放进海藻森林圈内（旧限制：stage<3 会被软边界推到 r+1.5 外）
  P.x = kz.x + kz.r * 0.85; P.z = kz.z - kz.r * 0.2; P.vx = P.vz = P.vy = 0; await sleep(800);
  const r1 = Math.hypot(P.x - kz.x, P.z - kz.z);
  const kelpBlocked = { stage: st1, dist: +r1.toFixed(2), r: kz.r, needForm: E.zoneNeed(kz) + 1, inside: r1 < kz.r, nearLocked: P._nearLocked ? P._nearLocked.name : null,
    lockText: zl.textContent, lockShow: zl.classList.contains('show'), cur: zc.textContent, unlocked: E.zoneUnlocked(kz), alive: P.alive, zoneAt: (E.zoneAt(P.x, P.z) || {}).name || null };
  E.setTarget(kz.x, P.y, kz.z); await sleep(1400);
  const r2 = Math.hypot(P.x - kz.x, P.z - kz.z);
  kelpBlocked.pushDist = +r2.toFixed(2); kelpBlocked.pushAlive = P.alive; kelpBlocked.pushInside = r2 < kz.r; kelpBlocked.pushLockShow = zl.classList.contains('show');
  // stage 1 直接放进深海岩廊圆心（旧限制：stage<9 会被推出）
  P.x = cz.x; P.z = cz.z; P.vx = P.vz = P.vy = 0; await sleep(800);
  const rc = Math.hypot(P.x - cz.x, P.z - cz.z);
  const canyon = { stage: P.stage, dist: +rc.toFixed(2), r: cz.r, inside: rc < cz.r, cur: zc.textContent, lockShow: zl.classList.contains('show'), zoneAt: (E.zoneAt(P.x, P.z) || {}).name || null,
    unlocked: zs.map(z => ({ n: z.name, u: E.zoneUnlocked(z), needForm: E.zoneNeed(z) + 1 })), alive: P.alive,
    hudLockEmoji: (document.getElementById('hud').textContent || '').indexOf('🔒') >= 0 };
  E.startGame(); await sleep(200);
  return JSON.stringify({ atStart, kelpBlocked, canyon }); })()"""

JS_NPC = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = ms => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(320);
  const t0 = E.game.time, w0 = performance.now();
  while (E.game.time - t0 < 10 && performance.now() - w0 < 70000) { if (P.alive && P.hp < 70) P.hp = 100; await sleep(200); }
  let eco = JSON.parse(JSON.stringify(E.npcEatInfo())); let waited = +(E.game.time - t0).toFixed(2);
  while (eco.npcEat === 0 && waited < 28 && performance.now() - w0 < 140000) { await sleep(1000); if (P.alive && P.hp < 70) P.hp = 100; eco = JSON.parse(JSON.stringify(E.npcEatInfo())); waited = +(E.game.time - t0).toFixed(2); }
  const res = { waitedGameS: waited, wallS: Math.round((performance.now() - w0) / 100) / 10, eco, playerAlive: P.alive, playerState: P.f ? P.f.state : null, playerStage: P.stage, fishN: E.fishSys.list.length };
  const preds = E.fishSys.list.filter(f => f.state === 'swim' && f !== P.f && f.len * f.scale > P.len * 1.2);
  const pred = preds[0] || E.spawnAt('shark', 1, P.x + 8, P.y, 1, P.z);
  const bad0 = E.npcEatInfo().badTargets;
  res.guardRet = E.npcEat(P.f, pred); res.guardBadDelta = E.npcEatInfo().badTargets - bad0; res.playerStateAfter = P.f ? P.f.state : null; res.playerAliveAfter = P.alive;
  return JSON.stringify(res); })()"""

JS_NOCODEX = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = ms => new Promise(r => setTimeout(r, ms));
  const startTxt = document.getElementById('start').innerText;
  const dom = {
    btnCodex: !!document.getElementById('btn-codex'), codex: !!document.getElementById('codex'),
    chain: !!document.getElementById('chain'), startChain: !!document.getElementById('start-chain'),
    cxFish: document.querySelectorAll('.cx-fish').length,
    apis: ['openCodex', 'closeCodex', 'toggleCodex', 'isCodexOpen', 'renderCodex'].filter(k => typeof E[k] !== 'undefined'),
    startRoute: ['小丑鱼', '鲸鲨', '大白鲨', '虎鲸', '大魣', '→'].filter(w => startTxt.indexOf(w) >= 0),
  };
  // Esc / C 按键不再有图鉴绑定，且不得报错（C 仍是切视角）
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }));
  E.startGame(); await sleep(420);
  const hud = () => ({
    xpNext: document.getElementById('xp-next').textContent,
    xpLabel: document.getElementById('xp-label').textContent,
    xpHint: document.getElementById('xp-hint').textContent,
    xpUnlock: document.getElementById('xp-unlock').textContent,
    chain: !!document.getElementById('chain'), btnCodex: !!document.getElementById('btn-codex'),
    noUnlock: document.getElementById('hud').innerText.indexOf('解锁能力') < 0,
    noNextName: document.getElementById('hud').innerText.indexOf(E.audit().ui.nextName) < 0,
  });
  const h0 = hud();
  E.evolve(); await sleep(140);
  const a1 = E.audit();
  const evSub = document.getElementById('ev-sub').textContent, toastTxt = document.getElementById('toast').textContent;
  const h1 = { xpNext: document.getElementById('xp-next').textContent, xpLabel: document.getElementById('xp-label').textContent, evSub, evName: document.getElementById('ev-name').textContent, toast: toastTxt,
    noNextInToast: toastTxt.indexOf('下一形态') < 0 && toastTxt.indexOf('解锁能力') < 0,
    noNextNameInToast: toastTxt.indexOf(a1.ui.nextName) < 0 && toastTxt.indexOf(a1.ui.nextName.slice(3)) < 0,
    noUnlockInEv: evSub.indexOf('下一形态') < 0 && evSub.indexOf('解锁能力') < 0 && evSub.indexOf('→') < 0 };
  await sleep(220);
  const a = E.audit();
  return JSON.stringify({ dom, h0, h1, audit: { allOk: a.allOk, uiNextHidden: a.ui.uiNextHidden, uiNoCodex: a.ui.uiNoCodex, uiNoUnlockSpoiler: a.ui.uiNoUnlockSpoiler, xpNext: a.ui.xpNext, xpUnlock: a.ui.xpUnlock, xpLabel: a.ui.xpLabel, xpHint: a.ui.xpHint } });
})()"""

JS_LITE = r"""(async () => {
  const E = window.__evo, P = E.player, sleep = ms => new Promise(r => setTimeout(r, ms));
  E.startGame(); await sleep(900);
  const q = E.qualityInfo();
  const ov = { btnCodex: !!document.getElementById('btn-codex'), panel: !!document.getElementById('codex'), chain: !!document.getElementById('chain'), cxFish: document.querySelectorAll('.cx-fish').length };
  // 顶点注入现状：玩家鱼 uJaw uniform + 体波（waveU.vert）+ NPC glb 鱼
  const npcWave = E.fishSys.list.filter(f => f.glb && f.glb.wave).length;
  return JSON.stringify({ lite: window.__glbLite, glbBase: window.__glbBase, glbReady: window.__glbReady, glbFailed: window.__glbFailed,
    env: { ready: window.__envGlb.ready, failed: window.__envGlb.failed, total: window.__envGlb.total, base: window.__envGlb.base, lite: window.__envGlb.lite, state: window.__envGlb.state },
    q: { tier: q.tier, pr: q.pixelRatio, db: q.drawingBuffer, rays: q.uRays, water: q.water, shafts: q.shafts, shv: q.shaftsVisible },
    programs: E.renderer.info.programs ? E.renderer.info.programs.length : -1,
    playerJaw: !!(P.f && P.f.jaw), playerWave: !!(P.f && P.f.glb && P.f.glb.wave), npcGlbWave: npcWave, npcN: E.fishSys.list.length,
    nocodex: ov, auditAllOk: E.audit().allOk, auditUiNextHidden: E.audit().ui.uiNextHidden }); })()"""


async def wait_boot(b, timeout=90):
    t0 = time.time()
    while time.time() - t0 < timeout:
        r = await b.ev("JSON.stringify({evo:!!window.__evo, glb:window.__glbReady, glbF:window.__glbFailed, zones:!!window.__zones, envR:window.__envGlb&&window.__envGlb.ready, envF:window.__envGlb&&window.__envGlb.failed, envT:window.__envGlb&&window.__envGlb.total})")
        if isinstance(r, dict) and r.get("evo") and (r.get("glb", 0) + r.get("glbF", 0) >= 34) and r.get("zones") and (r.get("envR", 0) + r.get("envF", 0) >= (r.get("envT") or 7)):
            return round(time.time() - t0, 2)
        await asyncio.sleep(0.3)
    return -1


async def run_suite(base, w, h, tag, q, screens_dir=None, is_lite=False):
    b = Browser(w, h, tag)
    await b.start()
    res = {"viewport": [w, h], "query": q, "tag": tag}
    try:
        url = base + ("?" + q if q else "")
        await b.goto(url)
        res["bootWaitS"] = await wait_boot(b)
        res["boot"] = await b.ev(JS_BOOT)
        if is_lite:
            res["lite"] = await b.ev(JS_LITE)
            if screens_dir:
                await b.shot(os.path.join(screens_dir, "f1_mobile_high_lite.png"))
        else:
            res["start"] = await b.ev(JS_START)
            if screens_dir:
                await b.shot(os.path.join(screens_dir, f"f1_{tag}_start.png"))
            res["quality"] = await b.ev(JS_QUALITY)
            res["evolve"] = await b.ev(JS_EVOLVE)
            res["jaw"] = await b.ev(JS_JAW)
            res["stealth"] = await b.ev(JS_STEALTH)
            res["zones"] = await b.ev(JS_ZONES)
            res["npc"] = await b.ev(JS_NPC)
            res["nocodex"] = await b.ev(JS_NOCODEX)
        res["errors"] = {"cdp": b.errs[:], "consoleErrors": b.console_errors[:], "consoleWarnings": b.console_warnings[:], "pageErrors": await b.ev("JSON.stringify(window.__errs || [])")}
    except Exception as e:
        res["exception"] = repr(e)[:500]
        res["errors"] = {"cdp": b.errs[:], "consoleErrors": b.console_errors[:], "consoleWarnings": b.console_warnings[:], "pageErrors": []}
    finally:
        await b.close()
    return res


# ---------------------------------------------------------------- 判定
import re as _re
_SHADER_WARN_RE = _re.compile(r"(?i)shader|webglprogram|gl_error|gl invalid|webgl|compile|link(ing)? error|uniform|varying")


def bad_warnings(e):
    return [w for w in (e.get("consoleWarnings") or []) if _SHADER_WARN_RE.search(w)]


def chk(cond, msg):
    return (bool(cond), msg)


def judge(d):
    """返回 {key: {pass, items:[(ok,msg)]}}"""
    out = {}
    e = d.get("errors", {})
    errs_ok = (not e.get("cdp")) and (not e.get("consoleErrors")) and (not e.get("pageErrors"))
    errs_msg = f"cdp={e.get('cdp')} consoleErrors={len(e.get('consoleErrors', []))} pageErrors={e.get('pageErrors')} warnings={len(e.get('consoleWarnings', []))}"

    boot = d.get("boot") or {}
    env = boot.get("env") or {}
    aud = boot.get("audit") or {}
    items = [
        chk(d.get("bootWaitS", -1) > 0, f"启动等待 {d.get('bootWaitS')}s"),
        chk(boot.get("glbReady") == 34 and boot.get("glbFailed") == 0, f"__glbReady={boot.get('glbReady')} failed={boot.get('glbFailed')} base={boot.get('glbBase')} lite={boot.get('lite')}"),
        chk(env.get("ready") == 14 and env.get("failed") == 0 and env.get("total") == 14 and all(v == "ok" for v in (env.get("state") or {}).values()), f"__envGlb {env.get('ready')}/{env.get('total')} ok failed={env.get('failed')} base={env.get('base')} state={env.get('state')}"),
        chk(boot.get("zoneN") == 5, f"zones={boot.get('zoneN')}"),
        chk(aud.get("allOk") and aud.get("presetAllOk") and aud.get("mismatches") == [] and aud.get("uiNextHidden") and aud.get("uiNoCodex") and aud.get("noUnlockSpoiler"),
            f"audit ok={aud.get('ok')}/{aud.get('total')} presetOk={aud.get('presetOk')}/{aud.get('preset')} mismatches={aud.get('mismatches')} uiNextHidden={aud.get('uiNextHidden')} uiNoCodex={aud.get('uiNoCodex')} noUnlockSpoiler={aud.get('noUnlockSpoiler')}"),
        chk(boot.get("nextNameLeak") is False and (boot.get("routeLeak") or []) == [] and not any((boot.get("dom") or {}).values()),
            f"不剧透: nextNameLeak={boot.get('nextNameLeak')} routeLeak={boot.get('routeLeak')} dom={boot.get('dom')}"),
        chk(errs_ok, "零报错 " + errs_msg),
    ]
    out["A_boot"] = items

    if "lite" in d:
        L = d["lite"] or {}
        q = L.get("q") or {}
        w = q.get("water") or {}
        items = [
            chk(L.get("lite") is True and str(L.get("glbBase", "")).endswith("fish_m/"), f"lite={L.get('lite')} glbBase={L.get('glbBase')} glbReady={L.get('glbReady')} failed={L.get('glbFailed')}"),
            chk((L.get("env") or {}).get("base") == "env_m" and (L.get("env") or {}).get("ready") == 14, f"env base={(L.get('env') or {}).get('base')} ready={(L.get('env') or {}).get('ready')}/14 state={(L.get('env') or {}).get('state')}"),
            chk(q.get("tier") == "high" and w.get("tier") == "high" and w.get("grid") == 48 and w.get("micro") == 2 and w.get("cloud") == 2 and w.get("mobile") is True,
                f"?q=high&lite=1 quality tier={q.get('tier')} water={w} db={q.get('db')}"),
            chk(L.get("playerJaw") and L.get("playerWave") and L.get("npcGlbWave", 0) > 0, f"顶点注入: playerJaw={L.get('playerJaw')} playerWave={L.get('playerWave')} npcGlbWave={L.get('npcGlbWave')}/{L.get('npcN')} programs={L.get('programs')}"),
            chk((L.get("nocodex") or {}).get("btnCodex") is False and (L.get("nocodex") or {}).get("panel") is False and (L.get("nocodex") or {}).get("chain") is False and (L.get("nocodex") or {}).get("cxFish") == 0, f"lite 无图鉴/路线: {L.get('nocodex')}"),
            chk(L.get("auditAllOk") is True and L.get("auditUiNextHidden") is True, f"auditAllOk={L.get('auditAllOk')} uiNextHidden={L.get('auditUiNextHidden')}"),
            chk(errs_ok and not bad_warnings(e), "零报错/零着色器警告 " + errs_msg + " badWarnings=" + str(bad_warnings(e))),
        ]
        out["I_lite_high_vertex"] = items
        return out

    st = d.get("start") or {}
    au = st.get("auditUi") or {}
    lk = st.get("leak") or {}
    items = [
        chk(st.get("started") and st.get("alive") and st.get("stage") == 0, f"started={st.get('started')} alive={st.get('alive')} stage={st.get('stage')} pStage={st.get('pStage')}"),
        chk(au.get("nameOk") and au.get("modelOk") and au.get("nextHidden") and au.get("noCodex") and au.get("noUnlock"), f"ui nameOk={au.get('nameOk')} modelOk={au.get('modelOk')} nextHidden={au.get('nextHidden')} noCodex={au.get('noCodex')} noUnlock={au.get('noUnlock')} xpNext={au.get('xpNext')}"),
        chk(not lk.get("nextName") and not lk.get("unlock") and not lk.get("arrow") and not lk.get("btnCodex"), f"开局 HUD 不剧透: nextName({st.get('nextName')})={lk.get('nextName')} unlock={lk.get('unlock')} arrow={lk.get('arrow')} btnCodex={lk.get('btnCodex')}"),
        chk(st.get("hudVisible") and st.get("startHidden"), f"hud={st.get('hudVisible')} startHidden={st.get('startHidden')}"),
        chk((st.get("player") or {}).get("glb") and (st.get("player") or {}).get("jaw"), f"玩家 glb={st.get('player')}"),
        chk(errs_ok, "零报错 " + errs_msg),
    ]
    out["A_start"] = items

    qt = d.get("quality") or []
    items = []
    exp_by_tag = {"desktop": {"low": (48, 1, 1), "medium": (64, 2, 2), "high": (96, 3, 3)}, "mobile": {"low": (48, 1, 1), "medium": (48, 2, 2), "high": (48, 2, 2)}}
    kind = "mobile" if d["viewport"][0] < 500 else "desktop"
    for row in qt:
        w = row.get("water") or {}
        eg = exp_by_tag[kind].get(row.get("want"))
        okw = (w.get("tier") == row.get("want")) and (eg is None or (w.get("grid"), w.get("micro"), w.get("cloud")) == eg)
        items.append(chk(row.get("tier") == row.get("want") and okw and row.get("rays") is not None and row.get("pr", 0) > 0,
                         f"{row.get('want')}: tier={row.get('tier')} pr={row.get('pr')} db={row.get('db')} rays={row.get('rays')} dof={row.get('dof')} shafts={row.get('shv')}/{row.get('shafts')} water={w.get('grid')}/{w.get('micro')}/{w.get('cloud')} exp={eg}"))
    items.append(chk(len(qt) == 3, f"三档切换 {len(qt)}/3"))
    items.append(chk(errs_ok, "零报错 " + errs_msg))
    out["B_quality"] = items

    rows = d.get("evolve") or []
    if not isinstance(rows, list):
        rows = []
    bad_name, bad_kind, bad_next, bad_model, bad_leak, bad_len = [], [], [], [], [], []
    for i, r in enumerate(rows):
        expk = STAGE_SEQ[i % 20]
        if r.get("kind") != expk:
            bad_kind.append(i)
        if r.get("name") != r.get("expName") or not r.get("uiNameOk") or r.get("uiStage") != r.get("name"):
            bad_name.append(i)
        if (not r.get("uiNextHidden")) or r.get("xpNext") != "下一形态：？？？" or r.get("uiNoCodex") is not True:
            bad_next.append(i)
        if r.get("leakNext") or r.get("leakUnlock") or r.get("uiNoUnlock") is not True or (r.get("xpUnlock") or "").find("解锁能力") >= 0:
            bad_leak.append((i, r.get("nextName"), r.get("xpUnlock")))
        if (not r.get("uiModelOk")) or r.get("modelKind") != r.get("kind") or r.get("modelState") != "player" or not r.get("modelGlb"):
            bad_model.append(i)
        if abs((r.get("len") or 0) - (r.get("stageLen") or 0)) > 0.06:
            bad_len.append((i, r.get("len"), r.get("stageLen")))
    items = [
        chk(len(rows) == 27 and [r.get("stage") for r in rows] == list(range(27)), f"stage 0→26 共 {len(rows)} 行"),
        chk(not bad_kind, f"kind 与 STAGE_SEQ 一致（bad={bad_kind[:8]}）"),
        chk(not bad_name, f"HUD 当前形态名=STAGES 名（bad={bad_name[:8]}）"),
        chk(not bad_next, f"HUD 下一形态不剧透=？？？（bad={bad_next[:8]}）"),
        chk(not bad_leak, f"HUD/横幅/toast 无下一形态名与能力预告（bad={bad_leak[:4]}）"),
        chk(not bad_model, f"模型 kind=UI 名 kind（bad={bad_model[:8]}）"),
        chk(not bad_len, f"player.len=STAGES.len（bad={bad_len[:5]}）"),
        chk(errs_ok, "零报错 " + errs_msg),
    ]
    out["C_evolve_chain"] = items

    j = d.get("jaw") or {}
    ab = j.get("afterBite") or {}
    items = [
        chk(j.get("justAfter", {}).get("eaten", 0) - j.get("before", {}).get("eaten", 0) == 1 and j.get("justAfter", {}).get("xp", 0) - j.get("before", {}).get("xp", 0) == 1 and j.get("justAfter", {}).get("score", 0) > j.get("before", {}).get("score", 0),
            f"eat: eaten {j.get('before', {}).get('eaten')}→{j.get('justAfter', {}).get('eaten')} xp {j.get('before', {}).get('xp')}→{j.get('justAfter', {}).get('xp')} score +{j.get('justAfter', {}).get('score', 0) - j.get('before', {}).get('score', 0)}"),
        chk((j.get("justAfter", {}).get("biteT") or 0) >= 0.5, f"eat 后 _biteT={j.get('justAfter', {}).get('biteT')}"),
        chk((j.get("playerJawMax") or 0) >= 0.7 and (j.get("playerJawMin") or 9) <= 0.45, f"进食 uJaw: 静息 {j.get('jaw0')} → max {j.get('playerJawMax')} → min {j.get('playerJawMin')}（张口→咬合）"),
        chk(ab.get("hp", 99) < ab.get("hp0", 0), f"bite: hp {ab.get('hp0')}→{ab.get('hp')} invuln={ab.get('invuln')}"),
        chk((ab.get("jawSoft") or 0) >= 0.3 and (ab.get("predBiteT") or 0) >= 0.5, f"bite: 玩家 _jawSoft={ab.get('jawSoft')} 掠食者 _biteT={ab.get('predBiteT')} predJawUniform={ab.get('predJawUniform')}"),
        chk((j.get("predJawMax") or 0) >= 0.7, f"掠食者 uJaw: {j.get('predJaw0')} → max {j.get('predJawMax')}"),
        chk(errs_ok, "零报错 " + errs_msg),
    ]
    out["D_eat_bite_jaw"] = items

    s = d.get("stealth") or {}
    mx = s.get("matrix") or {}
    def h(k, sp):
        return ((mx.get(k) or {}).get(sp) or {})
    items = [
        chk(s.get("onRet") is True, f"setStealth(true) → {s.get('onRet')}"),
        chk(round(h("open", "low").get("terrainK", 0), 3) == 0.9 and round(h("open", "low").get("speedK", 0), 3) == 0.75 and round(h("open", "high").get("speedK", 0), 3) == 1.25,
            f"系数: open terrainK={h('open', 'low').get('terrainK')} speedK low/mid/high={h('open', 'low').get('speedK')}/{h('open', 'mid').get('speedK')}/{h('open', 'high').get('speedK')}"),
        chk(h("kelp", "low").get("detectK", 9) <= 1 and h("coral", "low").get("detectK", 9) <= 1 and h("open", "low").get("detectK", 9) < 1, f"低速 detectK kelp/coral/open={h('kelp', 'low').get('detectK')}/{h('coral', 'low').get('detectK')}/{h('open', 'low').get('detectK')}（全部 <1，隐蔽比不隐蔽更难被发现）"),
        chk(all(h(k, sp).get("detectK", 9) <= 1.0001 for k in ("kelp", "coral", "open") for sp in ("low", "mid", "high")), f"全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: " + ", ".join(f"{k}/{sp}={h(k, sp).get('detectK')}" for k in ("kelp", "coral", "open") for sp in ("low", "mid", "high"))),
        chk(abs(h("open", "low").get("detectR", 0) - 6.0) < 0.05 and abs(h("open", "mid").get("detectR", 0) - 7.2) < 0.05 and abs(h("open", "high").get("detectR", 0) - 7.2) < 0.05,
            f"开阔 detectR low/mid/high={h('open', 'low').get('detectR')}/{h('open', 'mid').get('detectR')}/{h('open', 'high').get('detectR')} m"),
        chk(abs(h("kelp", "low").get("detectR", 0) - 3.0) < 0.05 and abs(h("kelp", "mid").get("detectR", 0) - 4.0) < 0.05 and abs(h("kelp", "high").get("detectR", 0) - 5.0) < 0.05,
            f"海藻 detectR={h('kelp', 'low').get('detectR')}/{h('kelp', 'mid').get('detectR')}/{h('kelp', 'high').get('detectR')} m"),
        chk(abs(h("coral", "low").get("detectR", 0) - 3.86) < 0.05 and abs(h("coral", "mid").get("detectR", 0) - 5.14) < 0.05 and abs(h("coral", "high").get("detectR", 0) - 6.43) < 0.05,
            f"珊瑚 detectR={h('coral', 'low').get('detectR')}/{h('coral', 'mid').get('detectR')}/{h('coral', 'high').get('detectR')} m"),
        chk(9.0 <= (s.get("drain") or {}).get("rate", 0) <= 11.0 and (s.get("drain") or {}).get("dT", 0) >= 0.5, f"体力 drain: {s.get('drain')}"),
        chk((s.get("tag") or {}).get("show") and (s.get("tag") or {}).get("btnOn") and "开阔水域 ×0.9" in (s.get("tag") or {}).get("text", "") and "被察觉约" in (s.get("tag") or {}).get("text", ""),
            f"HUD: {s.get('tag', {}).get('text')}"),
        chk((s.get("afterBite") or {}).get("on") is False and (s.get("afterBite") or {}).get("hp", 99) < (s.get("afterBite") or {}).get("hp0", 0) and not (s.get("afterBite") or {}).get("btnOn"), f"被咬自动解除: {s.get('afterBite')}"),
        chk((s.get("afterEat") or {}).get("on2") is True and (s.get("afterEat") or {}).get("on") is False, f"啃咬自动解除: {s.get('afterEat')}"),
        chk((s.get("off") or {}).get("on") is False and (s.get("off") or {}).get("detectK") == 1, f"关闭恢复 detectK=1: {s.get('off')}"),
        chk(errs_ok, "零报错 " + errs_msg),
    ]
    out["E_stealth"] = items

    z = d.get("zones") or {}
    kb = z.get("kelpBlocked") or {}
    cy = z.get("canyon") or {}
    at0 = z.get("atStart") or {}
    items = [
        chk(at0.get("stage") == 1 and at0.get("allUnlocked") is True and at0.get("needAll0") is True
            and all((s.get("need") == 0) for s in (at0.get("stageMap") or [])) and len(at0.get("stageMap") or []) == 5,
            f"stage1 初始 5 区全部开放: allUnlocked={at0.get('allUnlocked')} needAll0={at0.get('needAll0')} stageMap={[(s.get('n'), s.get('need')) for s in (at0.get('stageMap') or [])]}"),
        chk(at0.get("lockShow") is False and not str(at0.get("lockText") or "").strip(), f"初始无 #zone-lock 提示: show={at0.get('lockShow')} text={at0.get('lockText')!r}"),
        chk(kb.get("stage") == 1 and kb.get("inside") is True and kb.get("dist", 99) < kb.get("r", 0) and kb.get("nearLocked") is None,
            f"stage1 放入海藻森林 → 可进入(无软边界): dist={kb.get('dist')} r={kb.get('r')} inside={kb.get('inside')} nearLocked={kb.get('nearLocked')}"),
        chk(kb.get("lockShow") is False and not str(kb.get("lockText") or "").strip() and "🔒" not in str(kb.get("lockText") or ""),
            f"无锁定提示/无🔒: lockShow={kb.get('lockShow')} text={kb.get('lockText')!r}"),
        chk(kb.get("unlocked") is True and kb.get("alive") is True and "海藻森林" in str(kb.get("cur")) and kb.get("zoneAt") == "海藻森林",
            f"unlocked={kb.get('unlocked')} alive={kb.get('alive')} cur={kb.get('cur')} zoneAt={kb.get('zoneAt')}"),
        chk(kb.get("pushInside") is True and kb.get("pushAlive") is True and kb.get("pushLockShow") is False,
            f"向海藻森林圆心游 1.4s 仍可进: pushDist={kb.get('pushDist')} pushInside={kb.get('pushInside')} pushAlive={kb.get('pushAlive')} pushLockShow={kb.get('pushLockShow')}"),
        chk(cy.get("stage") == 1 and cy.get("inside") is True and cy.get("zoneAt") == "深海岩廊",
            f"stage1 深海岩廊(旧需 stage9): stage={cy.get('stage')} dist={cy.get('dist')} r={cy.get('r')} inside={cy.get('inside')} zoneAt={cy.get('zoneAt')}"),
        chk("深海岩廊" in str(cy.get("cur")) and cy.get("lockShow") is False and cy.get("hudLockEmoji") is False,
            f"cur={cy.get('cur')} lockShow={cy.get('lockShow')} hudLockEmoji={cy.get('hudLockEmoji')}"),
        chk(all(u.get("u") for u in cy.get("unlocked", [])) and len(cy.get("unlocked", [])) == 5
            and all(u.get("needForm") == 1 for u in cy.get("unlocked", [])), f"5 区全解锁(needForm=1): {[(u.get('n'), u.get('u'), u.get('needForm')) for u in cy.get('unlocked', [])]}"),
        chk(errs_ok, "零报错 " + errs_msg),
    ]
    out["F_zone_unlock"] = items

    n = d.get("npc") or {}
    eco = n.get("eco") or {}
    items = [
        chk(n.get("waitedGameS", 0) >= 10 and eco.get("npcEat", 0) > 0, f"npcEat={eco.get('npcEat')} (游戏内 {n.get('waitedGameS')}s / 墙钟 {n.get('wallS')}s) kinds={eco.get('npcEatKinds')}"),
        chk(eco.get("badTargets") == 0, f"badTargets={eco.get('badTargets')} npcHunts={eco.get('npcHunts')} npcFlee={eco.get('npcFlee')}"),
        chk(n.get("playerAlive") is True and n.get("playerState") == "player" and n.get("playerStage") == 0, f"玩家未被误吞: alive={n.get('playerAlive')} state={n.get('playerState')} stage={n.get('playerStage')} fishN={n.get('fishN')}"),
        chk(n.get("guardRet") is False and n.get("guardBadDelta") == 1 and n.get("playerStateAfter") == "player" and n.get("playerAliveAfter") is True, f"npcEat(player.f) 拒绝: ret={n.get('guardRet')} badDelta={n.get('guardBadDelta')} stateAfter={n.get('playerStateAfter')}"),
        chk(errs_ok, "零报错 " + errs_msg),
    ]
    out["G_npc_eco"] = items

    c = d.get("nocodex") or {}
    dom = c.get("dom") or {}
    h0 = c.get("h0") or {}
    h1 = c.get("h1") or {}
    au = c.get("audit") or {}
    items = [
        chk(dom.get("btnCodex") is False and dom.get("codex") is False and dom.get("chain") is False and dom.get("startChain") is False,
            f"图鉴/路线 DOM 已移除: btnCodex={dom.get('btnCodex')} codex={dom.get('codex')} chain={dom.get('chain')} startChain={dom.get('startChain')}"),
        chk(dom.get("cxFish") == 0 and (dom.get("apis") or []) == [], f"图鉴接口已移除: cxFish={dom.get('cxFish')} apis={dom.get('apis')}"),
        chk((dom.get("startRoute") or []) == [], f"开始页不剧透路线: {dom.get('startRoute')}"),
        chk(h0.get("xpNext") == "下一形态：？？？" and "可进化" in (h0.get("xpHint") or "") and (h0.get("xpLabel") or "").startswith("进化 ") and h0.get("noUnlock") and h0.get("noNextName"),
            f"开局 HUD: xpNext={h0.get('xpNext')} xpLabel={h0.get('xpLabel')} xpHint={h0.get('xpHint')} xpUnlock={h0.get('xpUnlock')!r} noUnlock={h0.get('noUnlock')} noNextName={h0.get('noNextName')}"),
        chk(h1.get("xpNext") == "下一形态：？？？" and h1.get("noNextInToast") and h1.get("noNextNameInToast") and h1.get("noUnlockInEv"),
            f"进化后: xpNext={h1.get('xpNext')} evName={h1.get('evName')} evSub={h1.get('evSub')} toast={h1.get('toast')} noNextInToast={h1.get('noNextInToast')} noNextNameInToast={h1.get('noNextNameInToast')} noUnlockInEv={h1.get('noUnlockInEv')}"),
        chk(au.get("allOk") and au.get("uiNextHidden") and au.get("uiNoCodex") and au.get("uiNoUnlockSpoiler") and au.get("xpNext") == "下一形态：？？？",
            f"audit: allOk={au.get('allOk')} uiNextHidden={au.get('uiNextHidden')} uiNoCodex={au.get('uiNoCodex')} uiNoUnlockSpoiler={au.get('uiNoUnlockSpoiler')} xpNext={au.get('xpNext')} xpLabel={au.get('xpLabel')} xpUnlock={au.get('xpUnlock')!r}"),
        chk(errs_ok and not bad_warnings(e), "零报错/零着色器警告 " + errs_msg + " badWarnings=" + str(bad_warnings(e))),
    ]
    out["H_nocodex"] = items
    return out


def fmt_items(items):
    return items


def build_md(results, meta):
    lines = []
    lines.append("# f1 回归报告：v4.7 全量回归 + 收尾小修（桌面 1280×800 / 手机 390×844 / 手机 ?q=high&lite=1）\n")
    lines.append(f"- 脚本：`tools/f1_regression.py`（真实 `index.html`，Chrome for Testing headless + ANGLE Metal，CDP；`?use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization`）")
    lines.append(f"- 数据：`shots2/f1_regression.json`（本报告所有数值都由脚本实测写入该 JSON）")
    lines.append(f"- 运行时间：{meta.get('when')}；页面：桌面 `?q=high`、手机 `?q=medium`、手机 `?q=high&lite=1`；基线 commit：`{meta.get('commit')}`\n")
    ok_all = True
    npass = nfail = 0
    for page_key, page_label in (("desktop", "桌面 1280×800（?q=high）"), ("mobile", "手机 390×844（?q=medium）"), ("mobile_lite", "手机 390×844（?q=high&lite=1）")):
        pr = results.get(page_key)
        if not pr:
            continue
        lines.append(f"## {page_label}\n")
        er = pr.get("errors") or {}
        lines.append(f"- 页面：`{pr.get('query')}`；boot 等待 {pr.get('bootWaitS')}s；CDP errors/consoleErrors/pageErrors = {len(er.get('cdp', []))}/{len(er.get('consoleErrors', []))}/{len(er.get('pageErrors', []))}；console warnings（既有/良性）= {er.get('consoleWarnings')}")
        lines.append("")
        lines.append("| 项 | 结果 | 明细 |")
        lines.append("|---|---|---|")
        for key, items in pr["judge"].items():
            ok = all(i[0] for i in items)
            npass += sum(1 for i in items if i[0]); nfail += sum(1 for i in items if not i[0])
            if not ok:
                ok_all = False
            lines.append(f"| {key} | {'**PASS**' if ok else '**FAIL**'} | " + "<br>".join(("✔ " if i[0] else "✘ ") + str(i[1]).replace("|", "/") for i in items) + " |")
        lines.append("")
    lines.append(f"**汇总：{'全部 PASS' if ok_all else '存在 FAIL'}（子项 {npass} 通过 / {nfail} 失败）**\n")
    return "\n".join(lines)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8797/index.html")
    ap.add_argument("--tag", default="f1")
    ap.add_argument("--screens", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--out-json", default=os.path.join(ROOT, "shots2", "f1_regression.json"))
    ap.add_argument("--out-md", default=os.path.join(ROOT, "shots2", "f1_regression.md"))
    ap.add_argument("--no-shots", action="store_true")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    screens = None if a.no_shots else a.screens
    os.makedirs(os.path.dirname(a.out_json), exist_ok=True)

    results, judged = {}, {}
    plan = [
        ("desktop", 1280, 800, "desk", "q=high", False),
        ("mobile", 390, 844, "mob", "q=medium", False),
        ("mobile_lite", 390, 844, "lite", "q=high&lite=1", True),
    ]
    for key, w, h, tag, q, lite in plan:
        if a.only and key not in a.only.split(","):
            continue
        t0 = time.time()
        r = await run_suite(a.base, w, h, tag, q, screens, lite)
        judged[key] = {k: v for k, v in [(k2, [(bool(x[0]), x[1]) for x in v]) for k2, v in judge(r).items()]}
        r["judge"] = judged[key]
        r["elapsedS"] = round(time.time() - t0, 1)
        results[key] = r
        print(f"[{key}] {r['elapsedS']}s -> " + ", ".join(f"{k}={'PASS' if all(x[0] for x in v) else 'FAIL'}" for k, v in judged[key].items()), flush=True)
        for k, v in judged[key].items():
            for ok, msg in v:
                if not ok:
                    print(f"   FAIL {k}: {msg}", flush=True)

    try:
        commit = subprocess.check_output(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        commit = "?"
    meta = {"when": time.strftime("%Y-%m-%d %H:%M:%S"), "commit": commit, "base": a.base}
    dump = {"meta": meta, "results": results}
    with open(a.out_json, "w") as f:
        json.dump(dump, f, ensure_ascii=False, indent=1)
    md = build_md(results, meta)
    with open(a.out_md, "w") as f:
        f.write(md)
    print("saved:", a.out_json, a.out_md)
    bad = any(not all(x[0] for x in v) for p in results.values() for v in p["judge"].values())
    sys.exit(0 if not bad else 1)


if __name__ == "__main__":
    asyncio.run(main())
