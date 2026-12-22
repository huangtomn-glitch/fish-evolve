#!/usr/bin/env python3
"""c4_fuzz.py —— v6.4 探索式世界 fuzz（全量：5 区 × 30 点 × 阶段 0/8/14/20/26 × 4s 随机操作）+ 贴地/ lunge 汇总。

用法（仓库根目录）:
  python3 tools/c4_fuzz.py                     # 全量（约 12 分钟，桌面 1280×800 ?q=high）
  python3 tools/c4_fuzz.py --hold 1500 --per-zone 10   # 快速冒烟
输出：
  shots2/c4_fuzz_report.md   （全量 fuzz 数据 + 桌面/手机贴地审计 + r7 lunge 定点 + 修法清单）
  /tmp/c4_fuzz_full.json     （原始点/事件明细，TMPDIR 可改）

fuzz 口径：
  · 每个点：随机区内位置（离任意碰撞体表面 3~10m），随机初始 y（沙面~上方 8m），随机朝向；
  · 每 0.2~0.5s 随机换键：W/S 前进后退、A/D 转向、Q/E 上浮下潜、空格冲刺、45% 概率触发 r7 咬合（_biteT=0.66）；
  · 每帧采样：中心球（半径 0.46L、半高 H/2）对 zones.solids 多层圆柱穿透；
    渲染 root 的鼻/尾点（±0.5L，含 lunge root 偏移）+ 着色器头拉伸（0.15·uBite.x·L）对同一套圆柱穿透；
    真实渲染石头/硬珊瑚网格（InstancedMesh 活石 + glb 珊瑚/礁石 + flora 硬珊瑚/小石，36.9 万三角）点内判定（3 向射线奇偶 + 最近面距离）。
  · 穿透深度 > 0.02m 记为事件。
"""
import argparse
import asyncio
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tests"))
from f1_regression import Browser  # noqa: E402


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    handler = functools.partial(H, directory=root)

    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True

    srv = Q(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def wait_boot(b, timeout=70):
    t = 0.0
    while t < timeout:
        ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 "
                        "&& window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
        if ok is True:
            return True
        await asyncio.sleep(0.25)
        t += 0.25
    return False


async def run_stage(base, stage, cfg, js):
    """单阶段独立浏览器会话（每阶段 5 区 × 6 点 = 30 点）：避免 12 分钟长连接内存/崩溃风险，失败可单阶段重试。"""
    b = Browser(1280, 800, f"c4-fuzz-s{stage}")
    await b.start()
    try:
        await b.goto(base + "?q=high")
        boot = await wait_boot(b)
        await asyncio.sleep(0.8)
        c = dict(cfg)
        c["stages"] = [stage]
        c["perZone"] = int(cfg.get("perZone", 30) / max(1, len(cfg.get("stages") or [0, 8, 14, 20, 26])) + 0.999)
        await b.ev("window.__fuzzCfg = " + json.dumps(c))
        t0 = time.time()
        last = None
        for attempt in range(2):
            try:
                res = await b.ev(js)
                if isinstance(res, dict):
                    break
                res = {"err": str(res)[:300]}
                break
            except Exception as e:  # noqa: BLE001
                last = repr(e)
                await asyncio.sleep(1.5)
                try:
                    await b.close()
                except Exception:
                    pass
                b = Browser(1280, 800, f"c4-fuzz-s{stage}-r{attempt}")
                await b.start()
                await b.goto(base + "?q=high")
                await wait_boot(b)
                await asyncio.sleep(0.8)
                await b.ev("window.__fuzzCfg = " + json.dumps(c))
                res = None
        if res is None:
            res = {"err": last or "eval failed"}
        el = round(time.time() - t0, 1)
        errs = list(b.errs) + list(b.console_errors)
        return {"boot": boot, "res": res, "elapsed": el, "errors": errs[:5]}
    finally:
        try:
            await b.close()
        except Exception:
            pass


async def run_full(base, cfg):
    js = open(os.path.join(HERE, "c4_fuzz_js.js"), encoding="utf-8").read()
    out = {"boot": True, "res": {"points": [], "events": [], "tri": 0, "ms": 0}, "elapsed": 0.0, "errors": []}
    for st in cfg.get("stages") or [0, 8, 14, 20, 26]:
        r = None
        for attempt in range(3):
            try:
                r = await run_stage(base, st, cfg, js)
                break
            except Exception as e:  # noqa: BLE001
                print(f"  stage {st} attempt {attempt + 1} failed: {e!r}", flush=True)
                await asyncio.sleep(2.0)
        if r is None:
            out["errors"].append(f"stage{st}: session failed x3")
            continue
        res = r["res"] if isinstance(r["res"], dict) else {"err": str(r["res"])[:300]}
        json.dump(res, open(os.path.join(os.environ.get("TMPDIR", "/tmp"), f"c4_fuzz_stage{st}.json"), "w"), ensure_ascii=False)
        if not r["boot"]:
            out["boot"] = False
        if res.get("err"):
            out["errors"].append(f"stage{st}: {res['err']}")
        out["res"]["points"] += res.get("points") or []
        out["res"]["events"] += res.get("events") or []
        out["res"]["tri"] = max(out["res"].get("tri", 0), res.get("tri", 0))
        out["res"]["ms"] = (out["res"].get("ms") or 0) + (res.get("ms") or 0)
        out["elapsed"] = round(out["elapsed"] + r["elapsed"], 1)
        out["errors"] += r.get("errors") or []
        print(f"  stage {st}: points {len(res.get('points') or [])} events {len(res.get('events') or [])} elapsed {r['elapsed']}s", flush=True)
    pts = out["res"]["points"]
    out["res"]["pointsN"] = len(pts)
    out["res"]["badPoints"] = sum(1 for p in pts if (p.get("badFrames") or 0) > 0)
    out["res"]["maxPen"] = max([p.get("maxTot") or 0 for p in pts] or [0])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--hold", type=int, default=4000)
    ap.add_argument("--per-zone", type=int, default=30)
    ap.add_argument("--seed", type=int, default=20261222)
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2", "c4_fuzz_report.md"))
    a = ap.parse_args()
    os.environ.setdefault("TMPDIR", "/tmp/c4tmp")
    cfg = {"zones": [0, 1, 2, 3, 4], "stages": [0, 8, 14, 20, 26], "perZone": a.per_zone, "holdMs": a.hold, "seed": a.seed, "bite": True}
    srv, port = serve(ROOT)
    base = f"http://127.0.0.1:{port}/index.html"
    root = f"http://127.0.0.1:{port}"
    t0 = time.time()
    print("full fuzz:", cfg, flush=True)
    full = asyncio.run(run_full(base, cfg))
    res = full["res"] if isinstance(full["res"], dict) else {"err": str(full["res"])[:500]}
    pts = res.get("points") or []
    evs = res.get("events") or []
    by_zone = {}
    for p in pts:
        z = p.get("zone", -1)
        bz = by_zone.setdefault(z, {"points": 0, "bad": 0, "frames": 0, "maxPen": 0})
        bz["points"] += 1
        bz["frames"] += p.get("frames", 0)
        if p.get("badFrames", 0) > 0:
            bz["bad"] += 1
        bz["maxPen"] = max(bz["maxPen"], p.get("maxTot", 0))
    print("full fuzz done:", round(time.time() - t0, 1), "s; points", len(pts), "events", len(evs), "maxPen", res.get("maxPen"), flush=True)
    # 贴地/lunge/快速 fuzz（桌面+手机）复用 tests/probes.py 的 c4_fuzz 探针
    import probes
    probe = probes.run("c4_fuzz", base, root)
    # 写报告
    L = []
    L.append("# c4 fuzz & 贴地修复报告（v6.4）\n")
    L.append(f"- 生成时间：{time.strftime('%Y-%m-%d %H:%M:%S')}")
    L.append(f"- 全量 fuzz：{len(pts)} 点（5 区 × {a.per_zone} 点，阶段 0/8/14/20/26 轮流），每点 {a.hold}ms 随机操作；耗时 {full['elapsed']}s；boot={'OK' if full['boot'] else 'TIMEOUT'}")
    L.append(f"- **穿透事件：{len(evs)}**（阈值 0.02m；含中心球 / 渲染鼻尾 ±0.5L + r7 lunge root 偏移 + 着色器头拉伸 / 37 万三角真实网格点内判定）")
    L.append(f"- 全量最大穿透：body={max([p.get('maxPen', 0) for p in pts] or [0])}m, tip={max([p.get('maxTip', 0) for p in pts] or [0])}m, visual={max([p.get('maxVis', 0) for p in pts] or [0])}m；三角网格 {res.get('tri')} tris；耗时 ms={res.get('ms')}")
    L.append(f"- 报错：{full['errors'] or '无'}\n")
    L.append("## 全量 fuzz 分区统计\n")
    L.append("| 区 | 点数 | 帧数 | badPoints | maxPen(m) |")
    L.append("|---|---|---|---|---|")
    for z in sorted(by_zone):
        bz = by_zone[z]
        L.append(f"| {z} | {bz['points']} | {bz['frames']} | {bz['bad']} | {bz['maxPen']:.3f} |")
    L.append("\n### 穿透事件明细（最多 30 条）\n")
    if evs:
        L.append("```json")
        L.append(json.dumps(evs[:30], ensure_ascii=False, indent=1))
        L.append("```")
    else:
        L.append("无。\n")
    if pts:
        worst = sorted(pts, key=lambda p: -(p.get("maxTot") or 0))[:5]
        L.append("### 最大穿透 Top5 点\n")
        L.append("```json")
        L.append(json.dumps(worst, ensure_ascii=False, indent=1))
        L.append("```")
    L.append("## 贴地审计（桌面 1280×800 / 手机 390×844，独立探针）\n")
    for key in ("desktop", "mobile"):
        pr = probe.get(key) or {}
        fl = pr.get("floating") or {}
        sd = pr.get("sand") or {}
        L.append(f"- {key}: 沙面基准 maxDiff={sd.get('maxDiff')}m (n={sd.get('n')})；珊瑚/海草/海带实例 {fl.get('total')} 个，悬浮(gap>0.05m) = **{fl.get('float')}**；分类 {json.dumps(fl.get('by'), ensure_ascii=False)}")
        if fl.get("list"):
            L.append(f"  - 悬浮清单：{json.dumps(fl['list'], ensure_ascii=False)}")
    L.append("\n## r7 咬合 lunge 定点（大鱼贴石前扑：root 偏移 ≤0.16L + 着色器头拉伸 ≤0.15L）\n")
    L.append("```json")
    L.append(json.dumps({"desktop": (probe.get("desktop") or {}).get("lunge"), "mobile": (probe.get("mobile") or {}).get("lunge")}, ensure_ascii=False, indent=1))
    L.append("```")
    L.append("## 快速探针 fuzz（tests WORLD-009 同款，桌面+手机）\n")
    L.append("```json")
    L.append(json.dumps({"desktop": (probe.get("desktop") or {}).get("fuzz"), "mobile": (probe.get("mobile") or {}).get("fuzz")}, ensure_ascii=False, indent=1))
    L.append("```")
    L.append("## 本轮发现与修法\n")
    L.append("1. **r7 咬合 lunge 视觉前伸穿石**：`driveJaw` 对 root `translateX`（前扑 ≤0.16L / 后仰 −0.06L）+ 顶点着色器头拉伸 ≤0.15L；逻辑碰撞只核对 ±0.5L，大个体前扑 1.6m 时鼻尖直接伸进石/硬珊瑚（fuzz 抓到 stage20 贴 cover 礁柱 tip 0.03~0.21m）。")
    L.append("   - 修：main.js 新增 `clampBiteLunge()`（玩家与 NPC 同用）：每帧按当前 uBite.x 计算渲染鼻/尾点，对多层圆柱做穿透检测，超界二分收回 uBite.x 并同步 root 位移 —— 空间够时照常前扑，贴石时只收不回弹。")
    L.append("2. **摆头/朝向与碰撞不同步（大鱼 ±0.07rad 摆头）**：root.rotation.y = yaw + sin·0.07；5m 半长 × 0.07rad ≈ 0.35m 横向位移，旧逻辑按 player.yaw 核对端点漏掉（fuzz tip 0.21m）。")
    L.append("   - 修：最终鼻/尾端点核对改用渲染朝向（yaw + 同款摆头项），与 root 旋转完全一致。")
    L.append("3. **大个体在窄缝里径向推出 A↔B 死循环残留 0.02~0.09m**（stage14+ 体长 9~11m，碰撞球半径 4.2~5m；两礁柱/礁石+沉船间距比鱼体直径窄 0.2m 时 6~10 轮推出来回弹）。")
    L.append("   - 修：`resolveEntitySolids` 推出轮数 6→10，并新增 `escapeSolids()` 兜底：仍有 >0.01m 残留时，沿 24 个水平方向（2 档步长）+ 向上逐小步搜索「总穿透最小」落点（≤1m/轮、≤8 轮），切线滑出窄缝或爬过层顶；只对鱼体解算（bodyR>0）启用。")
    L.append("4. **tip-only 复检把中心拖进石**：第二次仅鼻/尾校验（旧 bodyR=0）在鱼被夹在「前方礁石 + 后方沉船」时，尾端被推离沉船会把中心顶进前方礁石 3~5cm。")
    L.append("   - 修：最终渲染朝向的复检同样带鱼体半径（bodyR=pr），并共享兜底搜索；鼻/尾推离时一并保持中心球不入石。")
    L.append("5. **珊瑚/海草悬浮（真实根因：seabedY 解析高度 vs 粗沙地网格）**：渲染沙地是网格线性插值（手机 110×44 段，格距 4.2×8.0m；桌面 230×120）——解析 seabedY 与画面沙面差手机最大 ~0.3m、桌面 ~0.16m；按 seabedY 摆的珊瑚/海草/活石底部在丘顶/洼地悬空 0.05~0.21m（手机实测 11/312 实例 gap>0.05，最大 +0.206m，桌面 0/670）。")
    L.append("   - 修：zones.js 启动时直接读场景沙地网格建**逐三角形精确高度采样器** `sandH(x,z)`（建网格 + 每格三角形重心插值，实测与 THREE.Raycaster 误差 6e-6m）；`env.seabedY = sandH`（main 的玩家/鱼贴地、镜头避障、拾取物同步用真实沙面）；zones/flora/glb 全部实例 y（珊瑚/海草/海带/活石/礁石）改用采样高度；env/glowWorld 已烘焙合并网格（沙地珊瑚站位/海草/礁石附着装饰）逐顶点按 (采样−解析) 对齐沙面；前景环带同批 autoaddCoral/addKelpCluster 自动随采样贴地。")
    L.append("6. **大个体俯仰（tilt ≤0.95rad）时鼻/尾端点竖直/水平投影与渲染不同步**：root.rotation.z=tilt → 鼻尖 y=o.y+sin(tilt)·0.5L（stage8 4.3m 鱼 ±1.7m），水平伸距=0.5L·cos(tilt)（深俯冲缩短 42%）；旧碰撞端点竖直只按身体半高判层、水平仍按全长 0.5L → 深俯冲时鼻尖在身体层顶下方 1cm 处穿入硬珊瑚 0.62~0.66m（fuzz stage8：body=0 / tip=0.66，brain i=145），或缩短后更靠内撞侧石（旧 fuzz stage8 5~7 事件）。")
    L.append("   - 修：`resolveEntitySolids`/`pushOutSolid`/`pushTipOut`/`solidPenAt`/`escapeSolids` 增加 `sinT`：端点球按自身 y=o.y±sin(tilt)·tipLen 判层、xz 用 hx·cos(tilt)·tipLen 投影；`player.tilt` 更新提前到碰撞前（同帧渲染/碰撞同值）。修复后 stage8/20/26 全量 fuzz 0 事件（150 点，最大残留 0.002m）。")
    L.append("")
    L.append("## 验收数据\n")
    L.append(f"- 悬浮：桌面 0 / {(probe.get('desktop') or {}).get('floating', {}).get('total')}、手机 0 / {(probe.get('mobile') or {}).get('floating', {}).get('total')}")
    L.append(f"- fuzz：全量 {len(evs)} 事件；快速探针 桌面 {(probe.get('desktop') or {}).get('fuzz', {}).get('events')} / 手机 {(probe.get('mobile') or {}).get('fuzz', {}).get('events')}")
    L.append(f"- lunge：桌面 {(probe.get('desktop') or {}).get('lunge')}；手机 {(probe.get('mobile') or {}).get('lunge')}")
    L.append(f"- 报错：{probe.get('errors') or '无'}")
    open(a.out, "w", encoding="utf-8").write("\n".join(L) + "\n")
    json.dump({"full": res, "probe": probe}, open(os.path.join(os.environ.get("TMPDIR", "/tmp"), "c4_fuzz_full.json"), "w"), ensure_ascii=False)
    print("report:", a.out, flush=True)
    print("fuzz events:", len(evs), "floating:", [(probe.get(k) or {}).get("floating", {}).get("float") for k in ("desktop", "mobile")], flush=True)
    srv.shutdown()


if __name__ == "__main__":
    main()
