#!/usr/bin/env python3
"""r6_species_shots.py —— r6 物种重做的游戏内 before/after 对照实拍（真实 index.html，侧视 45°）。

流程：打开 index.html?lite=0（1024 全量贴图，桌面 1280×800）+ 等 34 种 glb 到货 →
startGame 后停主循环，套 tools/s2_check.py 的 HARNESS：逐条 place(kind) 生成目标鱼、隐藏玩家鱼，
相机绕目标鱼中心转 45°（前侧 3/4，fov 40，鱼宽占屏 ~80%），H.render 出帧，截图 shots2/r6_<kind>_<tag>.png。
同时打印每条鱼在 glb 模板里的 bbox 高/长（tpl.size.y / tpl.size.x，按游戏实际归一化的那套数据）。

用法: ~/venvs/agent-stack/bin/python tools/r6_species_shots.py --kinds grouper,golden --tag before
"""
import argparse
import asyncio
import base64
import json
import os
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from s2_check import HARNESS  # noqa: E402

CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
GPU_FLAGS = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]

PROBE = r"""
(function (kind) {
  const H = window.__S2, E = window.__evo, C = E.camera, f = H.target;
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  C.fov = 40; C.aspect = aspect; C.updateProjectionMatrix();
  const th = Math.tan(20 * Math.PI / 180) * aspect, tv = Math.tan(20 * Math.PI / 180);
  // 取目标鱼世界包围盒（高体鱼如翻车鲀/刺盖鱼按高度取景，避免上下出框）
  f.root.updateMatrixWorld(true);
  let sz = null;
  try { const bb = new THREE.Box3().setFromObject(f.root); sz = bb.getSize(new THREE.Vector3()); } catch (e) {}
  const Lx = Math.max(f.len, sz ? sz.x : 0), Ly = sz ? sz.y : 0;
  const d = Math.max((Lx * 0.5 / 0.80) / th, (Ly * 0.5 / 0.78) / tv);
  const cy = 2;
  const az = 0.72;   // 前 45° 侧视（与 s2 H.cam 的 az 约定一致）
  C.position.set(f.x + Math.sin(az) * d, cy + 0.10 * d, Math.cos(az) * d);
  C.lookAt(f.x, cy, 0); C.updateMatrixWorld(true);
  H.render(10);
  const mk = H.sil(26);
  const im = H._img, m = H._mask, W = im.width, Hh = im.height, dd = im.data;
  let n = 0, r = 0, g = 0, b = 0, s = 0, dark = 0, sat = 0;
  const NC = 6, NR = 4, grid = [];
  for (let i = 0; i < NC * NR; i++) grid.push({ n: 0, r: 0, g: 0, b: 0 });
  const bw = Math.max(1, mk.x1 - mk.x0 + 1), bh = Math.max(1, mk.y1 - mk.y0 + 1);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    if (!m[y * W + x]) continue;
    const k = (y * W + x) * 4, R = dd[k], G = dd[k + 1], B = dd[k + 2], l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    n++; r += R; g += G; b += B; s += l; if (l < 14) dark++;
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B); sat += (mx - mn) / Math.max(1, mx);
    const cx = Math.min(NC - 1, Math.max(0, Math.floor((x - mk.x0) / bw * NC)));
    const cy = Math.min(NR - 1, Math.max(0, Math.floor((y - mk.y0) / bh * NR)));
    const cc = grid[cy * NC + cx]; cc.n++; cc.r += R; cc.g += G; cc.b += B;
  }
  const g2 = grid.map(c => c.n ? [Math.round(c.r / c.n), Math.round(c.g / c.n), Math.round(c.b / c.n), Math.round(100 * c.n / (n / (NC * NR)))] : null);
  return JSON.stringify({ kind: kind, len: +f.len.toFixed(3), glb: !!f.glb,
    size: sz ? [+sz.x.toFixed(3), +sz.y.toFixed(3), +sz.z.toFixed(3)] : null,
    sil: { px: mk.cnt, w: bw, h: bh, aspect: +(bh / bw).toFixed(3) },
    px: { rgb: [Math.round(r / Math.max(1, n)), Math.round(g / Math.max(1, n)), Math.round(b / Math.max(1, n))],
          meanL: +(s / Math.max(1, n)).toFixed(1), darkFrac: +(dark / Math.max(1, n)).toFixed(3), sat: +(sat / Math.max(1, n)).toFixed(3) },
    grid: g2 });
})(KIND)
"""


class Browser:
    def __init__(self, w, h, tag="r6"):
        self.w, self.h, self.tag = w, h, tag
        self.prof = os.environ.get("TMPDIR", "/tmp") + "/r6-species-profile-" + tag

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
        ] + GPU_FLAGS, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        tabs = port = None
        for _ in range(160):
            try:
                port = open(prof + "/DevToolsActivePort").read().split()[0]
                tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read()); break
            except Exception:
                await asyncio.sleep(0.25)
        if not tabs:
            raise RuntimeError("chrome debug port never opened")
        page = [t for t in tabs if t["type"] == "page"][0]
        self.ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=200_000_000)
        self.mid, self.errs = 0, []
        await self.call("Runtime.enable"); await self.call("Page.enable")
        await self.call("Emulation.setDeviceMetricsOverride", width=self.w, height=self.h, deviceScaleFactor=1, mobile=False)
        await self.call("Page.addScriptToEvaluateOnNewDocument",
                        source="window.__errs=[];addEventListener('error',function(e){window.__errs.push(String(e.message)+' @'+e.lineno)});")

    async def goto(self, url):
        await self.call("Page.navigate", url=url)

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
                e = str(m["params"].get("exceptionDetails", {}).get("exception", {}).get("description", "?")).split("\n")[0]
                if e not in self.errs:
                    self.errs.append(e[:400])
            if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                e = "console.error: " + " ".join(str(x.get("value", x.get("description")))[:160] for x in m["params"]["args"])
                if e not in self.errs:
                    self.errs.append(e)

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
        try:
            await self.ws.close()
        except Exception:
            pass
        if getattr(self, "proc", None):
            self.proc.terminate()
            try:
                self.proc.wait(5)
            except Exception:
                self.proc.kill()


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kinds", required=True)
    ap.add_argument("--tag", default="after")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--url", default="http://127.0.0.1:8932/index.html?lite=0")
    ap.add_argument("--w", type=int, default=1280)
    ap.add_argument("--h", type=int, default=800)
    a = ap.parse_args()
    kinds = [k for k in a.kinds.split(",") if k]
    b = Browser(a.w, a.h, a.tag)
    await b.start()
    try:
        await b.goto(a.url)
        t0 = time.time()
        while time.time() - t0 < 120:
            if await b.ev("!!(window.__evo && window.__glbReady + window.__glbFailed >= 34)") is True:
                break
            await asyncio.sleep(0.4)
        print("glb:", await b.ev("JSON.stringify({ready:window.__glbReady,failed:window.__glbFailed,base:window.__glbBase,lite:window.__glbLite})"), flush=True)
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(0.6)
        await b.ev(HARNESS)
        await asyncio.sleep(0.2)
        await b.ev("(() => { for (const id of ['hud','me','labels','vignette','hurt','flash','hint','zone-lock','mm-wrap','zoom-pad','move-pad','btn-dash','btn-stealth','fx','toast','combo-tag','hidden-tag']) { const e=document.getElementById(id); if(e) e.style.display='none'; } })()")
        rows = []
        for k in kinds:
            r = await b.ev(f"window.__S2.place('{k}')")
            if isinstance(r, str) and r.startswith("JSERR"):
                print(k, "ERR", r); continue
            res = await b.ev(PROBE.replace("KIND", json.dumps(k)))
            d = json.loads(res) if isinstance(res, str) and res.startswith("{") else {"kind": k, "err": str(res)}
            d["shot"] = os.path.join(a.out, f"r6_{k}_{a.tag}.png")
            await b.ev("window.__S2.render(10)")
            await b.shot(d["shot"])
            rows.append(d)
            print(" ", k, json.dumps({kk: d.get(kk) for kk in ("sil", "px", "grid", "err")}, ensure_ascii=False), flush=True)
        print("errs:", b.errs or "none")
        print("rows:", json.dumps(rows, ensure_ascii=False))
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
