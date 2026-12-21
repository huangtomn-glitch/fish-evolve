#!/usr/bin/env python3
"""Real-GPU headless screenshot driver (CDP).

usage: shot.py URL OUT.png [--w 1440] [--h 900] [--wait 12000] [--js "code"] [--js2 "code"] [--wait2 2500]
  --js runs after first wait; --js2 runs after --wait2; screenshot taken --wait2 after the last js.
Prints GPU renderer string + console errors + basic pixel stats.
"""
import argparse, asyncio, base64, json, os, subprocess, sys, time, urllib.request

CHROME = os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
)

ap = argparse.ArgumentParser()
ap.add_argument("url"); ap.add_argument("out")
ap.add_argument("--w", type=int, default=1440); ap.add_argument("--h", type=int, default=900)
ap.add_argument("--wait", type=int, default=12000); ap.add_argument("--wait2", type=int, default=3000)
ap.add_argument("--js", default=None); ap.add_argument("--js2", default=None)
ap.add_argument("--stats", action="store_true")
a = ap.parse_args()

prof = os.environ.get("TMPDIR", "/tmp") + "/gpu-shot-profile"
subprocess.run(["pkill", "-f", f"user-data-dir={prof}"], capture_output=True)
subprocess.run(["rm", "-rf", prof], capture_output=True)
proc = subprocess.Popen([
    CHROME, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--metrics-recording-only",
    "--password-store=basic", "--use-mock-keychain",
    f"--user-data-dir={prof}", f"--window-size={a.w},{a.h}",
    "--hide-scrollbars", "--force-device-scale-factor=1", "--headless=new", "about:blank",
] + os.environ.get("SHOT_EXTRA", "").split(), stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

import websockets

async def main():
    tabs = None; port = None
    for _ in range(160):
        try:
            port = open(prof + "/DevToolsActivePort").read().split()[0]
            tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read()); break
        except Exception:
            if proc.poll() is not None:
                print("chrome exited:", proc.stderr.read().decode(errors="replace")[-1500:]); sys.exit(2)
            await asyncio.sleep(0.25)
    if not tabs:
        print("chrome debug port never opened"); proc.kill(); sys.exit(2)
    page = [t for t in tabs if t["type"] == "page"][0]
    async with websockets.connect(page["webSocketDebuggerUrl"], max_size=200_000_000) as ws:
        mid = 0; errs = []
        async def call(method, **params):
            nonlocal mid; mid += 1
            await ws.send(json.dumps({"id": mid, "method": method, "params": params}))
            while True:
                m = json.loads(await ws.recv())
                if m.get("id") == mid:
                    if "error" in m: raise RuntimeError(m["error"])
                    return m["result"]
                if m.get("method") == "Runtime.exceptionThrown":
                    ed = m["params"].get("exceptionDetails", m["params"].get("exceptionData", {}))
                    ex = ed.get("exception", {})
                    frames = ed.get("stackTrace", {}).get("callFrames", [])[:3]
                    where = " <- ".join(f"{f.get('functionName') or '<anon>'}:{f.get('lineNumber') + 1 if f.get('lineNumber') is not None else '?'}" for f in frames)
                    msg = str(ex.get("description") or ed.get("text") or "?").split("\n")[0] + "  @ " + where
                    if msg not in errs: errs.append(msg[:700])
                if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                    errs.append("console.error: " + " ".join(str(x.get("value", x.get("description")))[:200] for x in m["params"]["args"]))
        async def ev(expr):
            r = await call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
            return r["result"].get("value", r["result"].get("description"))
        await call("Runtime.enable"); await call("Page.enable")
        await call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[]; addEventListener('error', function(e){ window.__errs.push(String(e.message)+' @'+e.lineno+':'+e.colno); });")
        await call("Emulation.setDeviceMetricsOverride", width=a.w, height=a.h, deviceScaleFactor=1, mobile=False)
        await call("Page.navigate", url=a.url)
        await asyncio.sleep(a.wait / 1000)
        gpu = await ev("(() => { const c=document.createElement('canvas'); const gl=c.getContext('webgl2'); const d=gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()")
        if a.js:
            print("js1:", str(await ev(a.js))[:1500]); await asyncio.sleep(a.wait2 / 1000)
        if a.js2:
            print("js2:", str(await ev(a.js2))[:1500]); await asyncio.sleep(a.wait2 / 1000)
        shot = await call("Page.captureScreenshot", format="png")
        open(a.out, "wb").write(base64.b64decode(shot["data"]))
        print("GPU:", gpu); print("errors:", errs or "none", "| page errors:", await ev("JSON.stringify(window.__errs)") if "none" in str(errs) else "")
        print("saved:", a.out)
        if a.stats:
            print(await ev("(() => { const c=document.querySelector('canvas'); const t=document.createElement('canvas'); t.width=48; t.height=27; const x=t.getContext('2d'); x.drawImage(c,0,0,48,27); const d=x.getImageData(0,0,48,27).data; const ch=' .:-=+*#%@'; const out=[]; for(let j=0;j<27;j++){ let s=''; for(let i=0;i<48;i++){ const k=(j*48+i)*4; const L=(0.2126*d[k]+0.7152*d[k+1]+0.0722*d[k+2])/255; s+=ch[Math.min(9,Math.floor(L*10))]; } out.push(s);} return out.join('\\n'); })()"))

asyncio.run(main())
proc.terminate()
try: proc.wait(5)
except Exception: proc.kill()
