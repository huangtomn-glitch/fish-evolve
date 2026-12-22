#!/usr/bin/env python3
"""Perf probe for fish-evolve startup. Records paint/LCP, clickable, glb milestones, click->playable, bytes, heap.

usage: perf_probe.py URL [--cpu 4] [--net 1.6Mbps/150] [--wait 45] [--out file.json] [--fresh 1]
"""
import argparse, asyncio, json, os, subprocess, sys, time, urllib.request

CHROME = os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
)
ap = argparse.ArgumentParser()
ap.add_argument("url")
ap.add_argument("--cpu", type=int, default=1)
ap.add_argument("--net", default="")
ap.add_argument("--wait", type=float, default=45.0)
ap.add_argument("--w", type=int, default=390); ap.add_argument("--h", type=int, default=844)
ap.add_argument("--out", default="")
ap.add_argument("--tag", default="p")
ap.add_argument("--keep_cache", type=int, default=0)
ap.add_argument("--desktop", type=int, default=0)
a = ap.parse_args()

EXTRA = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]
prof = os.environ.get("TMPDIR", "/tmp") + f"/perf-probe-{a.tag}"
subprocess.run(["pkill", "-f", f"user-data-dir={prof}"], capture_output=True)
subprocess.run(["rm", "-rf", prof], capture_output=True)
proc = subprocess.Popen([
    CHROME, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--metrics-recording-only",
    "--password-store=basic", "--use-mock-keychain", f"--user-data-dir={prof}",
    f"--window-size={a.w},{a.h}", "--hide-scrollbars", "--headless=new", "about:blank",
] + EXTRA, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

import websockets

INIT = r"""
window.__p = { t0: performance.now(), fcp: null, lcp: null, lcpEl: '', long: 0, longMax: 0, longN: 0, cls: 0 };
try {
  new PerformanceObserver(function (l) { for (var e of l.getEntries()) { if (e.name === 'first-contentful-paint' && window.__p.fcp == null) window.__p.fcp = e.startTime; } }).observe({ type: 'paint', buffered: true });
  new PerformanceObserver(function (l) { var es = l.getEntries(); var e = es[es.length - 1]; if (e) { window.__p.lcp = e.startTime; var el = e.element; window.__p.lcpEl = el ? ((el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').slice(0,2).join('.') : '')) : (e.url || ''); } }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(function (l) { for (var e of l.getEntries()) { window.__p.longN++; window.__p.long += e.duration; if (e.duration > window.__p.longMax) window.__p.longMax = e.duration; } }).observe({ type: 'longtask', buffered: true });
} catch (e) {}
window.__errs = [];
addEventListener('error', function (e) { window.__errs.push(String(e.message) + ' @' + e.lineno + ':' + e.colno); });
addEventListener('unhandledrejection', function (e) { window.__errs.push('rej: ' + String(e.reason && (e.reason.message || e.reason))); });
"""

async def main():
    tabs = None; port = None
    for _ in range(200):
        try:
            port = open(prof + "/DevToolsActivePort").read().split()[0]
            tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read()); break
        except Exception:
            await asyncio.sleep(0.25)
    page = [t for t in tabs if t["type"] == "page"][0]
    async with websockets.connect(page["webSocketDebuggerUrl"], max_size=200_000_000) as ws:
        mid = 0
        async def call(method, **params):
            nonlocal mid
            mid += 1; my = mid
            await ws.send(json.dumps({"id": my, "method": method, "params": params}))
            while True:
                m = json.loads(await ws.recv())
                if m.get("id") == my:
                    if "error" in m: raise RuntimeError(m["error"])
                    return m["result"]
        async def ev(expr):
            r = await call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
            return r.get("result", {}).get("value", r.get("result", {}).get("description"))
        await call("Page.enable"); await call("Runtime.enable"); await call("Network.enable")
        await call("Page.addScriptToEvaluateOnNewDocument", source=INIT)
        if a.desktop:
            await call("Emulation.setDeviceMetricsOverride", width=a.w, height=a.h, deviceScaleFactor=1, mobile=False)
        else:
            await call("Emulation.setDeviceMetricsOverride", width=a.w, height=a.h, deviceScaleFactor=2, mobile=True)
            await call("Emulation.setTouchEmulationEnabled", enabled=True)
        if not a.keep_cache:
            await call("Network.setCacheDisabled", cacheDisabled=True)
        if a.cpu > 1:
            await call("Emulation.setCPUThrottlingRate", rate=a.cpu)
        if a.net:
            mbps, lat = a.net.split("/"); mbps = mbps.replace("Mbps", "")
            await call("Network.emulateNetworkConditions", offline=False, latency=float(lat),
                       downloadThroughput=float(mbps) * 1000 * 1000 / 8, uploadThroughput=float(mbps) * 1000 * 1000 / 8)

        POLL = r"""(() => {
          const P = window.__p || {}, T = window.__perfT || null;
          const b = document.getElementById('btn-start');
          const st = document.getElementById('start');
          const vis = !!(st && st.getClientRects().length && getComputedStyle(st).display !== 'none');
          return JSON.stringify({
            now: performance.now(),
            dcl: document.readyState,
            vis: vis,
            btn: !!b, disabled: b ? b.disabled : null,
            label: b ? (b.querySelector('.cta-t') || b).textContent : '',
            evo: !!window.__evo,
            started: !!(window.__evo && window.__evo.game && window.__evo.game.started),
            gt: window.__evo && window.__evo.game ? +(window.__evo.game.time || 0).toFixed(2) : 0,
            gR: window.__glbReady | 0, gF: window.__glbFailed | 0, gT: window.__glbTotal || 0,
            eR: (window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed)) | 0, eOk: (window.__envGlb && window.__envGlb.ready) | 0,
            zones: !!window.__zones,
            glbLite: window.__glbLite, glbBase: window.__glbBase, envBase: window.__envGlb && window.__envGlb.base,
            T: T
          });
        })()"""

        t0 = time.time()
        await call("Page.navigate", url=a.url)
        marks = {"nav": 0.0}
        click_t = None
        poll_s = 0.012
        last = None
        while time.time() - t0 < a.wait:
            raw = await ev(POLL)
            try:
                s = json.loads(raw)
            except Exception:
                await asyncio.sleep(poll_s); continue
            elapsed = time.time() - t0
            last = s
            if "fcp" not in marks:
                f = await ev("JSON.stringify({fcp: (window.__p||{}).fcp, lcp: (window.__p||{}).lcp, lcpEl: (window.__p||{}).lcpEl, now: performance.now()})")
                try:
                    ff = json.loads(f)
                    if ff.get("fcp") is not None: marks["fcp"] = round(ff["fcp"] / 1000, 3)
                    if ff.get("lcp") is not None: marks["lcp"] = round(ff["lcp"] / 1000, 3); marks["lcpEl"] = ff.get("lcpEl")
                except Exception: pass
            if "startDom" not in marks and s["btn"] and s["vis"]:
                marks["startDom"] = round(elapsed, 3)
            if "clickable" not in marks and s["btn"] and s["disabled"] is False:
                marks["clickable"] = round(elapsed, 3)
                await ev("(() => { const b = document.getElementById('btn-start'); if (b) b.click(); })()")
                click_t = time.time()
            if click_t is not None and "started" not in marks and s["started"]:
                marks["started"] = round(time.time() - t0, 3)
                marks["clickToStart"] = round(time.time() - click_t, 3)
            if click_t is not None and "playing" not in marks and s["started"] and s["gt"] > 0.05:
                marks["playing"] = round(time.time() - t0, 3)
                marks["clickToPlay"] = round(time.time() - click_t, 3)
            if "glb1" not in marks and s["gR"] >= 1: marks["glb1"] = round(elapsed, 3)
            if "glb10" not in marks and s["gR"] >= 10: marks["glb10"] = round(elapsed, 3)
            if "glb34" not in marks and (s["gR"] + s["gF"]) >= 34: marks["glb34"] = round(elapsed, 3); marks["glbFailed"] = s["gF"]
            if "env14" not in marks and s["eR"] >= 14: marks["env14"] = round(elapsed, 3); marks["envFailed"] = 14 - s["eOk"]
            if "zones" not in marks and s["zones"]: marks["zones"] = round(elapsed, 3)
            if s["T"] and "perfT" not in marks:
                marks["perfT"] = s["T"]
            if all(k in marks for k in ("fcp", "clickable", "started", "glb1", "glb10", "glb34", "env14", "zones")):
                # run a bit longer so bytes/loop settle
                if "playing" in marks and elapsed > marks["playing"] + 1.5:
                    break
            await asyncio.sleep(poll_s)

        final = await ev(r"""(() => {
          const res = performance.getEntriesByType('resource').map(r => ({ n: r.name.replace(/^.*\//, ''), p: r.name.replace(/^https?:\/\/[^/]+\//, ''), d: Math.round(r.duration), start: Math.round(r.startTime), size: r.encodedBodySize, dec: r.decodedBodySize }));
          const nav = performance.getEntriesByType('navigation')[0] || {};
          const by = {}; let tot = 0, totDec = 0;
          for (const r of res) { const k = /\.glb(\?|$)/.test(r.p) ? (/assets\/fish/.test(r.p) ? 'fish_glb' : 'env_glb') : (/\.js(\?|$)/.test(r.p) ? 'js' : (/\/index\.html/.test(r.p) ? 'html' : 'other')); by[k] = (by[k] || 0) + r.size; tot += r.size; totDec += r.dec; }
          const P = window.__p || {};
          return JSON.stringify({
            resources: res, count: res.length, bytes: tot, decoded: totDec, by,
            nav: { ttfb: Math.round(nav.responseStart - nav.startTime), dcl: Math.round(nav.domContentLoadedEventEnd - nav.startTime), load: Math.round(nav.loadEventEnd - nav.startTime), html: nav.transferSize },
            paint: { fcp: P.fcp, lcp: P.lcp, lcpEl: P.lcpEl, longN: P.longN, longMs: Math.round(P.long || 0), longMax: Math.round(P.longMax || 0) },
            heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
            perfT: window.__perfT || null,
            errs: window.__errs || [], glbFailed: window.__glbFailed, glbReady: window.__glbReady, glbBase: window.__glbBase, glbLite: window.__glbLite, glbUrls: (window.__glbUrls||[]).length,
            env: window.__envGlb ? { ready: window.__envGlb.ready, failed: window.__envGlb.failed, base: window.__envGlb.base, ms: window.__envGlb.ms, fallback: window.__envGlb.fallback } : null,
            bootT: window.__bootT ? { t0: Math.round(window.__bootT.t0), marks: Object.fromEntries(Object.entries(window.__bootT.marks).map(([k, v]) => [k, Math.round(v)])) } : null,
            userAgent: navigator.userAgent,
          });
        })()""")
        res = json.loads(final)
        out = {"url": a.url, "cpu": a.cpu, "net": a.net, "marks": marks, "final": res, "last": last}
        print(json.dumps({k: v for k, v in out.items() if k != "final"}, ensure_ascii=False))
        print(json.dumps({k: v for k, v in res.items() if k not in ("resources",)}, ensure_ascii=False))
        if a.out:
            with open(a.out, "w") as f: json.dump(out, f, ensure_ascii=False, indent=1)
    proc.kill()

asyncio.run(main())
