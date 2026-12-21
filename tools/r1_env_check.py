#!/usr/bin/env python3
"""r1_env_check.py —— 手机版环境 glb（assets/env_m）验收 + 沉船/珊瑚手机实拍。

场景（全部在真实 index.html 里跑）：
  mobile  390×844 默认          → 期望 base=env_m、14/14 ok（r3 起；r2 时 11/11）、37 活石+珊瑚实例以实际 envGlb 为准、0 报错；拍 wreck / coral 两张图
  mobile  ?envglb=0             → 期望 enabled=false、全部 off、无 env 资源请求
  mobile  ?envglb=1             → 期望 base=env（全量强制）
  mobile  block env_m           → 期望 env_m 失败后自动回退 assets/env，fallback=7、7/7 ok
  desktop 1440×900 默认         → 期望 base=env、14/14 ok（r3 起）、实例以实际 envGlb 为准
另附：全部 envglb 实例「包围盒底部 - 沙面」gap 统计（贴地校验）、资源加载耗时、每实例位置。

用法（仓库根目录已起 http 服务 8932）:
  python3 tools/r1_env_check.py [--out shots2] [--url http://127.0.0.1:8932/index.html]
"""
import argparse, asyncio, base64, json, os, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")

HARNESS = r"""
(function () {
  if (window.__R1) return 'already';
  const E = window.__evo, R = E.renderer, C = E.camera, S = E.scene, P = E.post;
  window.requestAnimationFrame = function () { return 0; };
  const H = window.__R1 = {};
  H.render = function (t) {
    t = t === undefined ? 12 : t;
    const pu = P.mat.uniforms;
    pu.uTime.value = t; pu.uWobble.value = 1; pu.uNear.value = C.near; pu.uFar.value = C.far;
    C.updateMatrixWorld(true);
    pu.uProjInv.value.copy(C.projectionMatrixInverse); pu.uCamWorld.value.copy(C.matrixWorld);
    R.setRenderTarget(P.rt); R.render(S, C); R.setRenderTarget(null);
    R.render(P.scene2, P.cam2);
  };
  H.look = function (px, py, pz, tx, ty, tz, fov) {
    C.fov = fov || 58; C.aspect = window.innerWidth / Math.max(1, window.innerHeight); C.updateProjectionMatrix();
    C.position.set(px, py, pz); C.lookAt(tx, ty, tz); C.updateMatrixWorld(true);
    if (window.__zones && window.__zones.update) window.__zones.update(12, 0.016, C);   // 按相机位置做分区可见裁剪
    H.render(12);
  };
  // 全部 envglb 实例包围盒底 - 沙面 gap（世界坐标）；InstancedMesh（r3 起 7 种活石走 InstancedMesh）按「逐个实例」量：
  // setFromObject(InstancedMesh) 给的是整批实例的并集 bbox，会拿最深处的沙面去比最浅的石头 → 假浮空
  H.gaps = function () {
    const env = E.env; if (!window.__zones) return { err: 'no zones' };
    S.updateMatrixWorld(true);
    const out = {}; let n = 0;
    const push = (k, gap) => { (out[k] = out[k] || []).push(+gap.toFixed(3)); n++; };
    const walk = (o) => {
      if (o.userData && o.userData.envGlb) {
        const k = o.userData.envGlb;
        if (o.isInstancedMesh) {
          o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox, m = new THREE.Matrix4(), wm = new THREE.Matrix4(), pos = new THREE.Vector3(), b = new THREE.Box3();
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m);
            const e = m.elements, sc = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
            if (sc < 1e-4) continue;                       // 隐藏实例（旧低模大石缩 0）不算
            wm.multiplyMatrices(o.matrixWorld, m);
            b.copy(bb).applyMatrix4(wm); pos.setFromMatrixPosition(wm);
            push(k, b.min.y - env.seabedY(pos.x, pos.z));
          }
        } else {
          const b = new THREE.Box3().setFromObject(o);
          push(k, b.min.y - env.seabedY(o.position.x, o.position.z));
        }
      }
      for (const c of o.children) walk(c);
    };
    S.traverse(o => { if (o.name === 'wreckGlb' || o.name === 'glbCoralGarden' || o.name === 'glbCoreReef') walk(o); });
    return { n: n, gaps: out };
  };
  H.grab = function () {
    const cv = R.domElement, c = document.createElement('canvas');
    c.width = cv.width; c.height = cv.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(cv, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  };
  // 目标物体可见/隐藏帧差 → 屏幕覆盖像素（证明截图里确实有 wreckGlb / glbCoral* 子组）
  H.cover = function (names) {
    H.render(12); const a = H.grab();
    const hid = [];
    S.traverse(o => { if (names.indexOf(o.name) >= 0 && o.visible) { o.visible = false; hid.push(o); } });
    H.render(12); const b = H.grab();
    for (const o of hid) o.visible = true;
    H.render(12);
    const W = a.width, Hh = a.height, d = a.data, e = b.data;
    let cnt = 0, x0 = W, x1 = -1, y0 = Hh, y1 = -1;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const df = Math.abs(d[k] - e[k]) + Math.abs(d[k + 1] - e[k + 1]) + Math.abs(d[k + 2] - e[k + 2]);
      if (df > 18) { cnt++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    return { px: cnt, frac: +(cnt / (W * Hh)).toFixed(3), box: [x0, y0, x1, y1], W: W, H: Hh, hidden: hid.length };
  };
  return 'ok';
})()
"""


class Browser:
    def __init__(self, w, h, tag="r1"):
        self.w, self.h, self.tag = w, h, tag
        self.prof = os.environ.get("TMPDIR", "/tmp") + "/r1-env-profile-" + tag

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
        ], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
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
        await self.call("Runtime.enable"); await self.call("Page.enable"); await self.call("Network.enable")
        await self.call("Emulation.setDeviceMetricsOverride", width=self.w, height=self.h, deviceScaleFactor=1, mobile=False)
        await self.call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[];addEventListener('error',function(e){window.__errs.push(String(e.message)+' @'+e.filename+':'+e.lineno)});")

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
            return "JSERR: " + str(r["exceptionDetails"].get("exception", {}).get("description", "?"))[:500]
        v = r["result"].get("value", r["result"].get("description"))
        return json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else v

    async def shot(self, path):
        s = await self.call("Page.captureScreenshot", format="png")
        open(path, "wb").write(base64.b64decode(s["data"]))

    async def close(self):
        try: await self.ws.close()
        except Exception: pass
        if getattr(self, "proc", None):
            self.proc.terminate()
            try: self.proc.wait(5)
            except Exception: self.proc.kill()


INFO_JS = r"""JSON.stringify((() => {
  const e = window.__envGlb || {}, b = window.__bootT || { marks: {} };
  const res = performance.getEntriesByType('resource').filter(r => /assets\/env(_m)?\//.test(r.name)).map(r => ({ n: r.name.split('/').pop(), path: r.name.includes('env_m') ? 'env_m' : 'env', start: Math.round(r.startTime), dur: Math.round(r.duration), size: r.transferSize || r.encodedBodySize || 0, proto: r.nextHopProtocol || '' }));
  return {
    href: location.search, iw: innerWidth, ih: innerHeight,
    ua: navigator.userAgent,
    mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 600,
    envGlb: { enabled: e.enabled, base: e.base, lite: e.lite, fallback: e.fallback, ready: e.ready, failed: e.failed, total: e.total, instances: e.instances, plan: e.plan, ms: e.ms, state: e.state, dir: e.dir, wreckOk: e.wreckOk, wreckFallback: e.wreckFallback, tier: e.tier, shadows: e.shadows, err: e.err },
    fish: { ready: window.__glbReady, failed: window.__glbFailed, lite: window.__glbLite, base: window.__glbBase },
    zones: !!window.__zones, zonesT: Math.round(b.marks.zones || 0), bootT: +(performance.now()).toFixed(0),
    envRes: res,
    envResTotal: { files: res.length, bytes: res.reduce((s, r) => s + (r.size || 0), 0), firstStart: res.length ? Math.min(...res.map(r => r.start)) : -1, lastEnd: res.length ? Math.max(...res.map(r => r.start + r.dur)) : -1 },
  };
})())"""


async def run_scenario(url, w, h, tag, wait_env=45, block=None, harness=False, shots=None, out_dir="shots2"):
    b = Browser(w, h, tag)
    await b.start()
    try:
        if block:
            await b.call("Network.setBlockedURLs", urls=block)
        await b.goto(url)
        t0 = time.time()
        ok = False
        while time.time() - t0 < wait_env:
            v = await b.ev("!!(window.__evo && window.__zones && window.__envGlb && (__envGlb.ready + __envGlb.failed >= (__envGlb.total || 7)))")
            if v is True: break
            await asyncio.sleep(0.3)
        info = json.loads(await b.ev(INFO_JS))
        time.sleep(1.2)   # 让 env 资源计时稳定
        info = json.loads(await b.ev(INFO_JS))
        res = {"tag": tag, "info": info, "errs": list(b.errs)}
        if harness:
            await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.6)
            await b.ev(HARNESS); await asyncio.sleep(0.2)
            # glb 实例包围盒底 - 沙面 gap
            res["gaps"] = json.loads(await b.ev("JSON.stringify(window.__R1.gaps())"))
            # 贴地/浮空校验后拍两张手机图（隐藏 HUD，纯 3D 画面走游戏后处理管线）
            await b.ev("(() => { for (const id of ['hud','me','labels','vignette','hurt','flash','hint','zone-lock','mm-wrap','zoom-pad','move-pad','btn-dash','btn-stealth','fx','toast','combo-tag','hidden-tag']) { const e=document.getElementById(id); if(e) e.style.display='none'; } })()")
            sbw = await b.ev("JSON.stringify({w: window.__evo.env.seabedY(40,54), c: window.__evo.env.seabedY(0,-6), cg: window.__evo.env.seabedY(108,-54)})")
            sb = json.loads(sbw)
            shots = shots or []
            if "wreck" in shots:
                js = f"window.__R1.look(40-5, {sb['w']}+16, 54+48, 40, {sb['w']}+3.6, 54, 58)"
                await b.ev(js); await asyncio.sleep(0.4)
                p = os.path.join(out_dir, "r1_wreck_mobile.png"); await b.shot(p); res.setdefault("shots", []).append(p)
                res["wreckCover"] = json.loads(await b.ev("JSON.stringify(window.__R1.cover(['wreckGlb']))"))
            if "coral" in shots:
                # 核心珊瑚礁东北侧两株 env_m 脑珊瑚（planItems (10.35,11.13)/(5.5,9.64)）近景：glb 珊瑚占屏 ~38%
                js = "window.__R1.look(16.01, -4.04, 16.79, 10.3, -6.7, 11.1, 58)"
                await b.ev(js); await asyncio.sleep(0.4)
                p = os.path.join(out_dir, "r1_coral_mobile.png"); await b.shot(p); res.setdefault("shots", []).append(p)
                res["coralCover"] = json.loads(await b.ev("JSON.stringify(window.__R1.cover(['glbCoralGarden','glbCoreReef']))"))
            res["errs"] = list(b.errs)
        return res
    finally:
        await b.close()


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8932/index.html")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--report", default=os.path.join(ROOT, "shots2", "r1_env_report.json"))
    ap.add_argument("--only", default="", help="只跑指定场景（逗号分隔：mobile_default,mobile_envglb0,mobile_envglb1,mobile_block_envm,desktop_default）")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    url = a.url
    results = {}
    only = [x.strip() for x in a.only.split(",") if x.strip()]
    def want(k): return (not only) or k in only
    if want("mobile_default"):
        results["mobile_default"] = await run_scenario(url, 390, 844, "mob", harness=True, shots=["wreck", "coral"], out_dir=a.out)
        print("[mobile_default]", json.dumps(results["mobile_default"]["info"]["envGlb"], ensure_ascii=False), flush=True)
        print("  wreckCover:", json.dumps(results["mobile_default"].get("wreckCover")), "| coralCover:", json.dumps(results["mobile_default"].get("coralCover")), flush=True)
    if want("mobile_envglb0"):
        results["mobile_envglb0"] = await run_scenario(url + "?envglb=0", 390, 844, "mob0")
        print("[mobile_envglb0]", json.dumps(results["mobile_envglb0"]["info"]["envGlb"], ensure_ascii=False), flush=True)
    if want("mobile_envglb1"):
        results["mobile_envglb1"] = await run_scenario(url + "?envglb=1", 390, 844, "mob1", wait_env=90)
        print("[mobile_envglb1]", json.dumps(results["mobile_envglb1"]["info"]["envGlb"], ensure_ascii=False), flush=True)
    if want("mobile_block_envm"):
        results["mobile_block_envm"] = await run_scenario(url, 390, 844, "mobfb", block=["*assets/env_m/*"], wait_env=60)
        print("[mobile_block_envm]", json.dumps(results["mobile_block_envm"]["info"]["envGlb"], ensure_ascii=False), flush=True)
    if want("desktop_default"):
        results["desktop_default"] = await run_scenario(url, 1440, 900, "desk")
        print("[desktop_default]", json.dumps(results["desktop_default"]["info"]["envGlb"], ensure_ascii=False), flush=True)
    for k, v in results.items():
        print(k, "errs:", v["errs"] or "none", "| envRes:", json.dumps(v["info"]["envResTotal"]), flush=True)
        if k == "mobile_default":
            print("  wreck/coral seabed & res:", json.dumps(v["info"]["envRes"], ensure_ascii=False), flush=True)
            print("  gaps:", json.dumps(v.get("gaps"), ensure_ascii=False), flush=True)
    json.dump(results, open(a.report, "w"), ensure_ascii=False, indent=1)
    print("report:", a.report)


if __name__ == "__main__":
    asyncio.run(main())
