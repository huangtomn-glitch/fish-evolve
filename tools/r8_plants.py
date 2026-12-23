#!/usr/bin/env python3
"""r8_plants.py —— 水下植物/软珊瑚「去几何感」验收：真实 index.html + CDP headless ANGLE Metal。

功能：
  --tag before|after        拍桌面 1280×800 ?q=high 与手机 390×844 ?q=medium 的植物实拍（固定机位，冻结 rAF）
  --metrics                 打印 Flora 几何 tris / 硬边占比 + env 植物统计
  --fps                     开局后 measureFps（2 轮 × 2s）
  --probe                   打印 zone / flora 实例坐标（挑机位用）

用法：python3 tools/r8_plants.py --tag after --metrics --fps
输出：shots2/r8_{before,after_desktop,after_mobile}.png、shots2/r8_<tag>_*.json
"""
import argparse, asyncio, base64, json, os, subprocess, sys, threading, time, urllib.request, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from r1_env_check import Browser, HARNESS  # noqa: E402

CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")

VIEWS = [
    # name, cam(x,y,z), target(x,y,z), fov
    ("", "-113.0, -3.2, 28.0", "-124.5, -4.6, 19.5", 55),          # 主图：海藻森林（海带丛 + 海草）
    ("grass", "5.0, -6.6, 4.0", "2.0, -8.0, -10.0", 50),          # 近景：海草床
    ("garden", "112, 1.16, -30", "108, -5.94, -57", 44),           # 珊瑚花园（管海绵/海葵/软珊瑚）
    ("core", "-1.77, -4.92, -2.16", "-6.7, -5.76, -7.1", 44),      # 核心珊瑚礁近景
]

def preview(path):
    try:
        from PIL import Image
        im = Image.open(path).convert("RGB"); w, h = im.size
        tw, th = 64, 28
        sm = im.resize((tw, th))
        px = list(sm.getdata()); ch = " .:-=+*#%@"; out = []
        for j in range(th):
            row = ""
            for i in range(tw):
                r, g, b = px[j * tw + i]
                row += ch[min(9, int((0.2126 * r + 0.7152 * g + 0.0722 * b) / 256 * 10))]
            out.append(row)
        full = list(im.resize((160, 100)).getdata())
        mr = sum(p[0] for p in full) / len(full); mg = sum(p[1] for p in full) / len(full); mb = sum(p[2] for p in full) / len(full)
        print("PREVIEW", os.path.basename(path), f"mean=({mr:.0f},{mg:.0f},{mb:.0f})")
        print("\n".join(out))
    except Exception as e:
        print("preview err", e)

METRICS_JS = r"""JSON.stringify((() => {
  const F = (window.DSF && DSF.Flora && DSF.Flora.instance) || null;
  if (!F) return { err: 'no flora' };
  function hardFrac(g) {
    const p = g.attributes.position, idx = g.index; if (!idx) return null;
    const n = p.count, fn = new Float32Array((idx.count / 3) * 3);
    const tri = idx.count / 3;
    for (let t = 0; t < tri; t++) {
      const a = idx.getX(t * 3), b = idx.getX(t * 3 + 1), c = idx.getX(t * 3 + 2);
      const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a);
      const ux = p.getX(b) - ax, uy = p.getY(b) - ay, uz = p.getZ(b) - az;
      const vx = p.getX(c) - ax, vy = p.getY(c) - ay, vz = p.getZ(c) - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l;
    }
    const em = new Map();
    for (let t = 0; t < tri; t++) for (let e = 0; e < 3; e++) {
      const a = idx.getX(t * 3 + e), b = idx.getX(t * 3 + (e + 1) % 3);
      const k = a < b ? a * 1e6 + b : b * 1e6 + a;
      const arr = em.get(k); if (arr) arr.push(t); else em.set(k, [t]);
    }
    let tot = 0, hard = 0;
    for (const arr of em.values()) {
      if (arr.length !== 2) continue;
      const a = arr[0] * 3, b = arr[1] * 3;
      const d = fn[a] * fn[b] + fn[a + 1] * fn[b + 1] + fn[a + 2] * fn[b + 2];
      tot++; if (d < 0.90) hard++;
    }
    const nrm = g.attributes.normal; let flip = 0, deg = 0;
    for (let t = 0; t < tri; t++) {
      const a = idx.getX(t * 3), b = idx.getX(t * 3 + 1), c = idx.getX(t * 3 + 2);
      const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a);
      const ux = p.getX(b) - ax, uy = p.getY(b) - ay, uz = p.getZ(b) - az;
      const vx = p.getX(c) - ax, vy = p.getY(c) - ay, vz = p.getZ(c) - az;
      let gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
      const gl = Math.hypot(gx, gy, gz);
      if (gl < 1e-10) { deg++; continue; }
      const nxs = nrm.getX(a) + nrm.getX(b) + nrm.getX(c), nys = nrm.getY(a) + nrm.getY(b) + nrm.getY(c), nzs = nrm.getZ(a) + nrm.getZ(b) + nrm.getZ(c);
      if (gx * nxs + gy * nys + gz * nzs < 0) flip++;
    }
    return { tris: tri, verts: n, hardFrac: +(hard / Math.max(1, tot)).toFixed(3), flip: +(flip / tri).toFixed(3), deg: deg };
  }
  const out = { kelp: [], coral: {} };
  F.geo.kelp.forEach((g, i) => out.kelp.push(hardFrac(g)));
  for (const k in F.geo.coral) out.coral[k] = F.geo.coral[k].map(g => hardFrac(g));
  out.stats = (() => { try { const s = F.stats; return { totalTris: s.totalTris, ms: s.msTotal }; } catch (e) { return String(e); } })();
  out.check = (() => { try { const c = DSF.Flora.stats(); return { ok: c.ok, bad: c.bad && c.bad.length, tris: c.totalTris }; } catch (e) { return String(e); } })();
  out.env = (window.__zones && window.__zones.flora) ? { kelp: __zones.flora.kelp.length, coral: __zones.flora.coral.length, rock: __zones.flora.rock.length } : null;
  return out;
})())"""

COVER_JS = r"""JSON.stringify((() => {
  const H = window.__R1, F = DSF.Flora.instance; if (!H || !F) return { err: 'no harness' };
  H.render(12); const a = H.grab();
  const hidden = [];
  window.__evo.scene.traverse(o => {
    if (!o.material || Array.isArray(o.material)) return;
    if (o.material === F.mat.kelp || o.material === F.mat.coral.tube || o.material === F.mat.coral.anemone || o.material === F.mat.coral.soft) {
      if (o.visible) { o.visible = false; hidden.push(o.material.name || 'x'); }
    }
  });
  H.render(12); const b = H.grab();
  let diff = 0, tot = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    tot++; if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 24) diff++;
  }
  window.__evo.scene.traverse(o => { if (o.material && hidden.includes(o.material.name || 'x')) o.visible = true; });
  H.render(12);
  return { cover: +(diff / tot).toFixed(3), hidden: hidden.length };
})())"""

PROBE_JS = r"""JSON.stringify((() => {
  const Z = window.__zones || {}; const f = Z.flora || {};
  return {
    zones: (Z.zones || []).map(z => ({ x: +z.x.toFixed(1), z: +z.z.toFixed(1), r: +z.r.toFixed(1), name: z.name || z.id || '' })),
    kelp: (f.kelp || []).slice(0, 14).map(k => [+k.x.toFixed(1), +k.z.toFixed(1)]),
    coral: (f.coral || []).slice(0, 14).map(k => [+k.x.toFixed(1), +k.z.toFixed(1), +k.r.toFixed(2)]),
    sb: (() => { const e = window.__evo.env; return { start: +e.seabedY(0, 0).toFixed(2), far: +e.seabedY(0, -14).toFixed(2) }; })(),
  };
})())"""


class S(Browser):
    async def start(self):
        import websockets
        prof = self.prof
        subprocess.run(["pkill", "-f", f"user-data-dir={prof}"], capture_output=True)
        subprocess.run(["rm", "-rf", prof], capture_output=True)
        self.proc = subprocess.Popen([
            CHROME, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
            "--disable-background-networking", "--disable-component-update", "--disable-sync", "--metrics-recording-only",
            "--password-store=basic", "--use-mock-keychain", "--use-angle=metal", "--ignore-gpu-blocklist",
            "--enable-gpu-rasterization", "--enable-unsafe-swiftshader",
            f"--user-data-dir={prof}", f"--window-size={self.w},{self.h}",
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
        await self.call("Runtime.enable"); await self.call("Page.enable")
        await self.call("Emulation.setDeviceMetricsOverride", width=self.w, height=self.h, deviceScaleFactor=1, mobile=False)
        await self.call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[];addEventListener('error',function(e){window.__errs.push(String(e.message)+' @'+e.lineno)});")


async def run(a, mobile):
    w, h = (390, 844) if mobile else (1280, 800)
    q = "medium" if mobile else "high"
    port = 8933
    url = f"http://127.0.0.1:{port}/index.html?q={q}"
    tag = a.tag + ("_mobile" if mobile else "")
    b = S(w, h, "r8plant_" + tag)
    await b.start()
    res = {"tag": tag, "url": url, "w": w, "h": h}
    try:
        await b.goto(url)
        t0 = time.time(); ok = False
        while time.time() - t0 < 45:
            if await b.ev("!!(window.__evo && window.__zones && window.__envGlb && (__envGlb.ready + __envGlb.failed >= (__envGlb.total || 7)))") is True:
                ok = True; break
            await asyncio.sleep(0.3)
        res["ready"] = ok
        await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.8)
        if a.probe:
            print("PROBE", await b.ev(PROBE_JS))
        if a.metrics:
            res["metrics"] = json.loads(await b.ev(METRICS_JS)); print("METRICS", json.dumps(res["metrics"], ensure_ascii=False))
        if a.fps:
            f1 = await b.ev("window.__evo.measureFps(2000)"); f2 = await b.ev("window.__evo.measureFps(2000)")
            res["fps"] = [float(f1), float(f2)]; print("FPS", res["fps"])
            res["info"] = json.loads(await b.ev("JSON.stringify(window.__evo.info)")); print("INFO", json.dumps(res["info"]))
        await b.ev(HARNESS); await asyncio.sleep(0.25)
        await b.ev("(() => { for (const id of ['hud','me','labels','vignette','hurt','flash','hint','zone-lock','mm-wrap','zoom-pad','move-pad','btn-dash','btn-stealth','fx','toast','combo-tag','hidden-tag']) { const e=document.getElementById(id); if(e) e.style.display='none'; } })()")
        os.makedirs(a.out, exist_ok=True)
        shots = []
        # 主图：宽景（按 views 列表）
        for v in VIEWS:
            name, cam, tgt, fov = v[0], v[1], v[2], v[3]
            if a.views and name not in a.views: continue
            if cam == "PENDING": continue
            js = f"window.__R1.look({cam}, {tgt}, {fov})"
            await b.ev(js); await asyncio.sleep(0.4)
            if a.tag == "before":
                p = os.path.join(a.out, "r8_before" + ("_mobile" if mobile else "") + (("_" + name) if name else "") + ".png")
            else:
                p = os.path.join(a.out, "r8_after" + ("_mobile" if mobile else "_desktop") + (("_" + name) if name else "") + ".png")
            await b.shot(p); shots.append(p); print("SHOT", p)
            if a.preview: preview(p)
            if a.cover: print("COVER", name, await b.ev(COVER_JS))
        res["shots"] = shots
        res["errs"] = list(b.errs) + json.loads(await b.ev("JSON.stringify(window.__errs || [])"))
        print("ERRORS", res["errs"] or "none")
        json.dump(res, open(os.path.join(a.out, f"r8_{tag}.json"), "w"), ensure_ascii=False, indent=1)
    finally:
        await b.close()


def serve():
    os.chdir(ROOT)
    hd = functools.partial(SimpleHTTPRequestHandler, directory=ROOT)
    srv = ThreadingHTTPServer(("127.0.0.1", 8933), hd)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--metrics", action="store_true")
    ap.add_argument("--fps", action="store_true")
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--mobile-only", action="store_true")
    ap.add_argument("--desktop-only", action="store_true")
    ap.add_argument("--views", default="")
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--cover", action="store_true")
    a = ap.parse_args()
    srv = serve()
    vs = set(x for x in a.views.split(",") if x)
    if not a.mobile_only:
        await run(a, False)
    if not a.desktop_only:
        await run(a, True)
    srv.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
