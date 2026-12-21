#!/usr/bin/env python3
"""v9_beauty.py —— 海底画面「美丽度」专项的前后对比采集 + 指标统计（真实 index.html，CDP headless + ANGLE Metal）

用法（仓库根目录）:
  python3 tools/v9_beauty.py --tag before --root /path/to/HEAD-worktree
  python3 tools/v9_beauty.py --tag after  --root .

每个 (before/after, 桌面 1280×800 ?q=high / 手机 390×844 ?q=medium) 拍 3 个机位：
  reef  = 核心珊瑚礁（出生点礁盘，第三人称）
  wreck = 沉船区（沙地沉船，朝沉船看）
  open  = 开阔水域仰视（贴近水面、镜头自下向上看水面/光柱）
并记录 3s rAF 帧率、三档 qualityInfo、控制台/页面报错。
输出：
  shots2/v9_{tag}_{device}_{view}.png
  shots2/v9_{tag}_{device}.json （机位、帧率、报错、qualityInfo）
  shots2/v9_stats.json（全部图片指标，供 v9_report.md 汇总）
"""
import argparse, asyncio, json, os, sys, threading, functools, http.server, socketserver, math, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT_DIR = os.path.join(os.path.dirname(HERE), "shots2")

# 机位：px/pz 玩家位置；y 用 "floor+2.4" 或固定值；yaw/pitch/userDist 给轨道相机
VIEWS = {
    "reef":  dict(name="核心珊瑚礁", px=0.0,  pz=-5.0, y="floor+2.6", yaw=-1.5708, pitch=0.17, dist=1.25),
    "wreck": dict(name="沉船区",     px=29.0, pz=45.0, y="floor+2.6", yaw=-2.30,   pitch=0.14, dist=1.45),
    "open":  dict(name="开阔水域仰视", px=62.0, pz=22.0, y="fixed:19.5", yaw=0.75, pitch=-0.27,  dist=1.30),
}
# 机位里的确定性点缀（before/after 相同，避免随机刷鱼造成差异）：[kind, scale, x, y偏移, z]
DECOR = {
    "reef":  [("clown", 1.0, -3.5, 1.0, -8.0), ("tang", 1.0, 3.0, 1.6, -9.5), ("sardine", 0.8, -1.5, 2.6, -10.5),
              ("sardine", 0.8, 0.5, 2.9, -11.5), ("sardine", 0.8, 2.0, 2.5, -10.0), ("butterfly", 0.9, 4.5, 0.6, -7.0)],
    "wreck": [("sardine", 0.8, 33.0, 1.2, 48.0), ("sardine", 0.8, 34.5, 1.6, 47.0), ("sardine", 0.8, 35.5, 1.1, 48.6),
              ("yellowtail", 1.0, 37.0, 2.4, 50.0), ("butterfly", 0.9, 31.0, 2.0, 44.0)],
    "open":  [("sardine", 0.8, 60.0, 0.6, 21.0), ("sardine", 0.8, 61.2, 1.0, 22.4), ("sardine", 0.8, 62.5, 0.4, 21.8),
              ("sardine", 0.8, 61.8, 1.4, 20.6), ("manta", 1.0, 67.0, 2.0, 26.0)],
}


def js_shot(view, decor):
    v = VIEWS[view]
    yexpr = ("E.env.seabedY(P.x, P.z) + 2.6" if v["y"].startswith("floor") else v["y"].split(":")[1])
    dec = json.dumps(decor)
    return r"""(async () => {
  const E = window.__evo, P = E.player, cam = E.cam, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp || P.hp;
  P.x = %PX%; P.z = %PZ%; P.y = %Y%;
  P.vx = 0; P.vy = 0; P.vz = 0;
  cam.mode = 'orbit'; cam.yaw = %YAW%; cam.pitch = %PITCH%; cam.userDist = %DIST%;
  cam.lx = P.x; cam.ly = P.y; cam.lz = P.z;
  const dec = %DEC%;
  for (const d of dec) { const f = E.spawnAt(d[0], d[1], d[2], %Y% + d[3], 1, d[4]); if (f) { f._spd = 0.15 * (f.baseSpeed || 1); } }
  await sleep(2600);
  return JSON.stringify({ x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2),
    cam: E.camera.position.toArray().map(v => +v.toFixed(2)), tier: E.qualityInfo().tier,
    depth: E.depthEnv(), fish: (E.fishSys.list || []).length });
})()""".replace("%PX%", str(v["px"])).replace("%PZ%", str(v["pz"])).replace("%Y%", yexpr) \
        .replace("%YAW%", str(v["yaw"])).replace("%PITCH%", str(v["pitch"])).replace("%DIST%", str(v["dist"])) \
        .replace("%DEC%", dec)


def rgb_to_hsv(r, g, b):
    mx, mn = max(r, g, b), min(r, g, b)
    d = mx - mn
    s = 0.0 if mx == 0 else d / mx
    if d == 0:
        h = 0.0
    elif mx == r:
        h = ((g - b) / d) % 6
    elif mx == g:
        h = (b - r) / d + 2
    else:
        h = (r - g) / d + 4
    return h * 60.0, s, mx / 255.0


def img_stats(path):
    from PIL import Image
    im = Image.open(path).convert("RGB")
    W, H = im.size
    px = im.load()
    n = 0
    sr = sg = sb = sl = sl2 = 0.0
    sat = 0.0
    colf = 0.0
    near_white = bright = dark = 0
    warm = green = cyan = blue = purple = 0
    # 2px 步长足够稳定，也快
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            r, g, b = px[x, y]
            L = 0.2126 * r + 0.7152 * g + 0.0722 * b
            sr += r; sg += g; sb += b; sl += L; sl2 += L * L; n += 1
            mx, mn = max(r, g, b), min(r, g, b)
            sat += (mx - mn) / max(1, mx)
            colf += math.sqrt((r - g) ** 2 * 0.5 + (b - (r + g) * 0.5) ** 2)
            if mn >= 235:
                near_white += 1
            if L >= 240:
                bright += 1
            if L < 16:
                dark += 1
            if mx - mn >= 34 and mx >= 60:
                h, s, v = rgb_to_hsv(r, g, b)
                if h < 60 or h >= 330:
                    warm += 1
                elif h < 160:
                    green += 1
                elif h < 200:
                    cyan += 1
                elif h < 265:
                    blue += 1
                else:
                    purple += 1
    m = sl / n
    std = math.sqrt(max(0.0, sl2 / n - m * m))
    return {
        "size": [W, H],
        "meanRGB": [round(sr / n, 1), round(sg / n, 1), round(sb / n, 1)],
        "meanL": round(m, 1), "stdL": round(std, 1),
        "sat": round(sat / n, 3),
        "colorfulness": round(colf / n, 2),
        "nearWhite": round(near_white / n, 4), "bright240": round(bright / n, 4), "dark16": round(dark / n, 4),
        "hueWarm": round(warm / n, 3), "hueGreen": round(green / n, 3), "hueCyan": round(cyan / n, 3),
        "hueBlue": round(blue / n, 3), "huePurple": round(purple / n, 3),
    }


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root):
    h = functools.partial(Quiet, directory=root)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


async def run_device(tag, device, w, h, q, root, outdir):
    srv, port = serve(root)
    url = f"http://127.0.0.1:{port}/index.html?q={q}"
    b = Browser(w, h, f"v9-{tag}-{device}")
    res = {"tag": tag, "device": device, "url": url, "views": {}, "errors": []}
    try:
        await b.start()
        await b.goto(url)
        for _ in range(240):
            ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 7))")
            if ok is True:
                break
            await asyncio.sleep(0.25)
        await asyncio.sleep(1.0)
        boot = await b.ev("JSON.stringify({evo: !!window.__evo, glb: window.__glbReady, glbF: window.__glbFailed, envR: window.__envGlb && window.__envGlb.ready, envF: window.__envGlb && window.__envGlb.failed, q: window.__evo && window.__evo.qualityInfo()})")
        res["boot"] = boot
        res["fpsTiers"] = {}
        for view in ("reef", "wreck", "open"):
            info = await b.ev(js_shot(view, DECOR[view]))
            await asyncio.sleep(0.4)
            path = os.path.join(outdir, f"v9_{tag}_{device}_{view}.png")
            await b.shot(path)
            res["views"][view] = {"name": VIEWS[view]["name"], "info": info, "file": os.path.basename(path)}
            print(f"[{tag}/{device}] {view} -> {path} :: {str(info)[:260]}", flush=True)
            if view == "reef":
                await asyncio.sleep(0.6)
                fps = [await b.ev("window.__evo.measureFps(2200)") for _ in range(4)]
                res["fps"] = fps
                res["fpsMedian"] = sorted(fps)[len(fps) // 2]
                res["perf"] = await b.ev("JSON.stringify(Object.assign({}, window.__evo.info, {fps: window.__evo.fps(), q: window.__evo.qualityInfo()}))")
                print(f"[{tag}/{device}] fps={fps} median={res['fpsMedian']} perf={str(res['perf'])[:300]}", flush=True)
        # ?q 三档切换无报错
        tiers = {}
        for t in ("low", "medium", "high"):
            r = await b.ev(f"(() => {{ const q = window.__evo.setQuality('{t}', 'v9'); const bt = q.beauty || {{}}; return JSON.stringify({{tier: q.tier, pr: q.pixelRatio, rays: q.uRays, dof: q.uDof, water: q.water && q.water.grid, sat: q.uSat, ca: q.uCA, caust: q.uCaust, fish: bt.fish, fishMax: bt.fishMax, bub: bt.bubbles, bubMax: bt.bubblesMax, shafts: q.shafts, shaftsVisible: q.shaftsVisible}}); }})()")
            tiers[t] = r
            await asyncio.sleep(0.35)
        await b.ev(f"window.__evo.setQuality('{q}', 'v9'); 1")
        res["tiers"] = tiers
        res["consoleErrors"] = b.console_errors
        res["jsErrors"] = b.errs
        res["pageErrors"] = await b.ev("JSON.stringify(window.__errs || [])")
        res["errors"] = b.console_errors + b.errs + (json.loads(res["pageErrors"]) if isinstance(res["pageErrors"], str) else [])
    finally:
        await b.close()
        srv.shutdown()
    with open(os.path.join(outdir, f"v9_{tag}_{device}.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    return res


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--root", default=os.path.dirname(HERE))
    ap.add_argument("--outdir", default=OUT_DIR)
    ap.add_argument("--only", default="")
    ap.add_argument("--stats-only", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.outdir, exist_ok=True)
    root = os.path.abspath(a.root)
    stats_path = os.path.join(a.outdir, "v9_stats.json")
    stats = {}
    if os.path.exists(stats_path):
        try:
            stats = json.load(open(stats_path))
        except Exception:
            stats = {}
    if not a.stats_only:
        for device, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
            if a.only and a.only != device:
                continue
            await run_device(a.tag, device, w, h, q, root, a.outdir)
    for device in ("desktop", "mobile"):
        for view in VIEWS:
            fn = f"v9_{a.tag}_{device}_{view}.png"
            fp = os.path.join(a.outdir, fn)
            if os.path.exists(fp):
                stats[fn] = img_stats(fp)
    json.dump(stats, open(stats_path, "w"), ensure_ascii=False, indent=1)
    print("stats ->", stats_path)


if __name__ == "__main__":
    asyncio.run(main())
