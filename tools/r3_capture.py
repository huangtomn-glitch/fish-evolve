#!/usr/bin/env python3
"""r3_capture.py —— 活石大规模替换（旧低模大石/石柱 → Blender 高模活石）验收采集（真实 index.html，CDP headless + ANGLE Metal）。

用法（仓库根目录）:
  python3 tools/r3_capture.py --tag before --root /path/to/before-worktree
  python3 tools/r3_capture.py --tag after  --root .

每个设备（桌面 1280×800 ?q=high / 手机 390×844 ?q=medium）拍 4 个机位：
  reef   核心珊瑚礁（出生点礁盘，同 r2/w4 机位）
  garden 珊瑚花园（108,-54）
  wreck  沉船区（29,45 朝沉船看）
  open   开阔水域（62,22 俯瞰沙地，同 w4）
存 shots2/r3_<tag>_<device>_<view>.png；JSON 写 shots2/r3_<tag>_<device>.json
   （帧率 5 采样、envGlb 状态、新活石 plan/贴地余量/尺度分布、旧低模大石与石柱的隐藏计数、solids 数量、报错）。
"""
import argparse, asyncio, json, os, statistics, sys, threading, functools, http.server, socketserver

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT_DIR = os.path.join(os.path.dirname(HERE), "shots2")

VIEWS = {
    "reef":   dict(px=0.0,   pz=-5.0,  y="floor+2.6", yaw=-1.5708, pitch=0.17, dist=1.25),
    "garden": dict(px=108.0, pz=-54.0, y="floor+3.9", yaw=1.5708, pitch=0.17, dist=0.55),   # 花园圆心上方（避开中心礁石顶；未解锁区心=软边界退化点不弹走）；短臂 +x 侧朝 -x 看花园（cam.dist 0.55 → ~2.4m，避开 114m 处远景山脊剪影内壁）
    "wreck":  dict(px=33.0,  pz=40.0,  y="floor+2.6", yaw=-2.68,   pitch=0.14, dist=1.45),   # 在远景剪影环内、船头左前方看沉船：船体 + 船头两侧新活石同框
    "open":   dict(px=62.0,  pz=22.0,  y="fixed:19.5", yaw=0.75,   pitch=-0.27, dist=1.30),
}
DECOR = {
    "reef":   [("clown", 1.0, -3.5, 1.0, -8.0), ("tang", 1.0, 3.0, 1.6, -9.5), ("sardine", 0.8, -1.5, 2.6, -10.5),
               ("sardine", 0.8, 0.5, 2.9, -11.5), ("sardine", 0.8, 2.0, 2.5, -10.0), ("butterfly", 0.9, 4.5, 0.6, -7.0)],
    "garden": [("clown", 1.0, 104.5, 1.2, -57.0), ("tang", 1.0, 111.0, 1.8, -51.5), ("butterfly", 0.9, 106.0, 0.8, -50.0),
               ("sardine", 0.8, 109.5, 2.6, -58.0), ("sardine", 0.8, 110.5, 2.9, -57.0), ("sardine", 0.8, 111.0, 2.4, -58.5)],
    "wreck":  [("sardine", 0.8, 33.0, 1.2, 48.0), ("sardine", 0.8, 34.5, 1.6, 47.0), ("sardine", 0.8, 35.5, 1.1, 48.6),
               ("yellowtail", 1.0, 37.0, 2.4, 50.0), ("butterfly", 0.9, 31.0, 2.0, 44.0)],
    "open":   [("sardine", 0.8, 60.0, 0.6, 21.0), ("sardine", 0.8, 61.2, 1.0, 22.4), ("sardine", 0.8, 62.5, 0.4, 21.8),
               ("sardine", 0.8, 61.8, 1.4, 20.6), ("manta", 1.0, 67.0, 2.0, 26.0)],
}


def js_shot(view):
    v = VIEWS[view]
    yexpr = "E.env.seabedY(P.x, P.z) + 2.6" if v["y"] == "floor+2.6" else ("E.env.seabedY(P.x, P.z) + " + v["y"].split("+")[1] if v["y"].startswith("floor+") else v["y"].split(":")[1])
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
    depth: E.depthEnv(), fish: (E.fishSys.list || []).length, started: E.game.started, over: !!E.game.over });
})()""".replace("%PX%", str(v["px"])).replace("%PZ%", str(v["pz"])).replace("%Y%", yexpr) \
        .replace("%YAW%", str(v["yaw"])).replace("%PITCH%", str(v["pitch"])).replace("%DIST%", str(v["dist"])) \
        .replace("%DEC%", json.dumps(DECOR[view]))


JS_INFO = r"""JSON.stringify((() => {
  const e = window.__envGlb || {};
  const out = { envGlb: { enabled: e.enabled, base: e.base, lite: e.lite, fallback: e.fallback, ready: e.ready, failed: e.failed, total: e.total,
      instances: e.instances, plan: e.plan, rockPlan: e.rockPlan, hiddenProc: e.hiddenProc, procBig: e.procBig, procBigHidden: e.procBigHidden, procBigShrunk: e.procBigShrunk,
      procRockTotal: e.procRockTotal, procRockHidden: e.procRockHidden, procRockSmall: e.procRockSmall, glbRockByGroup: e.glbRockByGroup, glbRockHiddenOld: e.glbRockHiddenOld,
      state: e.state, dir: e.dir, ms: e.ms, err: e.err, wreckOk: e.wreckOk } };
  try {
    const Z = window.__zones, S = window.__evo.scene;
    const plan = (Z.rockPlan || []);
    out.rockPlan = plan.map(r => ({ kind: r.kind, grp: r.grp, zone: r.zone, x: r.x, y: r.y, z: r.z, sc: r.sc, sy: r.sy, gap: r.gap, top: +(r.top || 0).toFixed(2), w: r.w || 0, h: r.h || 0, wd: r.wd || 0, dd: r.dd || 0, r: r.r || 0 }));
    out.rockGapN = plan.length;
    out.rockGapMax = plan.length ? Math.max.apply(null, plan.map(r => r.gap)) : null;
    out.rockGapMin = plan.length ? Math.min.apply(null, plan.map(r => r.gap)) : null;
    out.rockKinds = {};
    plan.forEach(r => { out.rockKinds[r.kind] = (out.rockKinds[r.kind] || 0) + 1; });
    out.rockGroups = {};
    plan.forEach(r => { out.rockGroups[r.grp || '?'] = (out.rockGroups[r.grp || '?'] || 0) + 1; });
    out.rockScMin = plan.length ? Math.min.apply(null, plan.map(r => r.sc)) : null;
    out.rockScMax = plan.length ? Math.max.apply(null, plan.map(r => r.sc)) : null;
    out.hiddenProcRocks = (Z.hiddenProcRocks || []).length;
    out.glbPlan = Z.glbPlan || 0;
    out.zones = (Z.zones || []).map(z => ({ name: z.name, x: z.x, z: z.z, r: z.r }));
    // 旧低模岩石实例（flora_rock 材质的 InstancedMesh）：总数 / 隐藏(缩 0) / 仍可见大石(≥1.2) / 可见小石
    let rockInst = 0, rockHidden = 0, rockVisBig = 0, rockVisSmall = 0, otherZero = 0;
    const m = new THREE.Matrix4(), s = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion();
    const byZone = {};
    S.traverse(o => {
      if (!o.isInstancedMesh || !o.userData || o.userData.zone === undefined) return;
      const isRock = o.material && o.material.name === 'flora_rock';
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m); m.decompose(p, q, s);
        const sc = Math.max(Math.abs(s.x), Math.abs(s.z));
        if (sc < 1e-3) { if (isRock) rockHidden++; else otherZero++; continue; }
        if (isRock) { rockInst++; if (sc >= 1.2) { rockVisBig++; const zk = 'z' + o.userData.zone; byZone[zk] = (byZone[zk] || 0) + 1; } else rockVisSmall++; }
      }
    });
    out.lowPolyRocks = { instancedVisible: rockInst, instancedHiddenZeroScaled: rockHidden, visibleBig12: rockVisBig, visibleSmall: rockVisSmall, visibleBigByZone: byZone, otherZeroScaled: otherZero };
    // 旧 env.js 合并低模岩石网格（三角数指纹）：12716=核心礁石+8 掩体柱，23040=扩展层 72 礁石丘
    const envRockMeshes = [];
    S.children.forEach((c, i) => {
      if (!c.isMesh || !c.geometry) return;
      const n = c.geometry.index ? c.geometry.index.count / 3 : c.geometry.attributes.position.count / 3;
      if (n === 12716 || n === 23040) envRockMeshes.push({ i: i, tris: n });
    });
    out.legacyEnvRockMeshes = envRockMeshes;
    out.solids = (window.__evo.solids || []).length;
    out.covers = (window.__evo.covers || []).length;
    out.instancesTotal = Z.instances;
  } catch (err) { out.infoErr = String(err && err.message || err); }
  return out;
})())"""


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


async def run_device(tag, device, w, h, q, root, outdir, fps_rounds):
    srv, port = serve(root)
    url = f"http://127.0.0.1:{port}/index.html?q={q}"
    b = Browser(w, h, f"r3-{tag}-{device}")
    res = {"tag": tag, "device": device, "w": w, "h": h, "q": q, "views": {}, "errors": []}
    try:
        await b.start()
        await b.goto(url)
        for _ in range(320):
            ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
            if ok is True:
                break
            await asyncio.sleep(0.25)
        await asyncio.sleep(1.2)
        # 隐藏 HUD：纯 3D 画面对比
        await b.ev("""(() => { const ids = ['hud','hud-tl','hud-tr','me','labels','vignette','hurt','flash','hint','zone-lock','mm-wrap','minimap','zoom-pad','move-pad','btn-dash','btn-stealth','fx','toast','combo-tag','hidden-tag','lock-ring','lock-box','lock-info','crosshair','dmg-layer','buffs','start','over','codex','chain','score','xp-hint','xp-label','xp-next','xp-unlock','evolve','eaten','ver']; for (const id of ids) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } return 1; })()""")
        for view in ("reef", "garden", "wreck", "open"):
            info = await b.ev(js_shot(view))
            await asyncio.sleep(0.5)
            p = os.path.join(outdir, f"r3_{tag}_{device}_{view}.png")
            await b.shot(p)
            res["views"][view] = {"info": info, "file": os.path.basename(p)}
            print(f"[{tag}/{device}] {view} -> {os.path.basename(p)} :: {str(info)[:170]}", flush=True)
        # 帧率：回到核心礁机位采样
        await b.ev(js_shot("reef"))
        await asyncio.sleep(0.4)
        fps = []
        for _ in range(fps_rounds):
            fps.append(await b.ev("window.__evo.measureFps(2200)"))
            await asyncio.sleep(0.25)
        res["fps"] = fps
        res["fpsMedian"] = statistics.median(fps) if fps else None
        res["perf"] = await b.ev("JSON.stringify(Object.assign({}, window.__evo.info, {fps: window.__evo.fps(), q: window.__evo.qualityInfo()}))")
        res["info"] = await b.ev(JS_INFO)
        res["consoleErrors"] = list(b.console_errors)
        res["jsErrors"] = list(b.errs)
        pe = await b.ev("JSON.stringify(window.__errs || [])")
        res["pageErrors"] = pe if not isinstance(pe, str) else json.loads(pe)
        res["errors"] = res["consoleErrors"] + res["jsErrors"] + res["pageErrors"]
    finally:
        await b.close()
        srv.shutdown()
    with open(os.path.join(outdir, f"r3_{tag}_{device}.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    return res


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="after")
    ap.add_argument("--root", default=os.path.dirname(HERE))
    ap.add_argument("--outdir", default=OUT_DIR)
    ap.add_argument("--only", default="")
    ap.add_argument("--fps-rounds", type=int, default=5)
    a = ap.parse_args()
    os.makedirs(a.outdir, exist_ok=True)
    root = os.path.abspath(a.root)
    for device, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        if a.only and a.only != device:
            continue
        r = await run_device(a.tag, device, w, h, q, root, a.outdir, a.fps_rounds)
        print(f"[{a.tag}/{device}] fps={r.get('fps')} median={r.get('fpsMedian')} errors={r['errors'] or 'none'}", flush=True)
        print(f"[{a.tag}/{device}] envGlb={json.dumps((r.get('info') or {}).get('envGlb'), ensure_ascii=False)}", flush=True)
        print(f"[{a.tag}/{device}] lowPoly={json.dumps((r.get('info') or {}).get('lowPolyRocks'), ensure_ascii=False)} legacy={json.dumps((r.get('info') or {}).get('legacyEnvRockMeshes'))} solids={(r.get('info') or {}).get('solids')}", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
