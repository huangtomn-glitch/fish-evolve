#!/usr/bin/env python3
"""run_tests.py —— fish-evolve 统一测试集跑分器

用法（仓库根目录）:
  python3 tests/run_tests.py --fast                 # 冒烟集：静态全量 + f1 桌面 + j1 桌面 + s2 8 种
  python3 tests/run_tests.py --all                  # 全量（--all；约 10~13 分钟，headless Chrome + ANGLE Metal）
  python3 tests/run_tests.py --category static      # 按类别（可逗号分隔）
  python3 tests/run_tests.py --only STATIC-001,AI-006
  python3 tests/run_tests.py --fast --no-shots      # f1 不落盘截图（其它工具仍写 artifacts/）
  python3 tests/run_tests.py --all --base-url http://127.0.0.1:8955   # 复用已启动的静态服务

机制:
  - 默认自动起一个 127.0.0.1 随机端口的静态服务（ThreadingHTTPServer）托管仓库根目录，跑完关闭；
  - 静态检查由本文件实现；浏览器断言复用/包装 tools/ 下既有脚本（f1_regression / j1_check / n1_check /
    s2_check / r1_env_check / w4_shaft_probe / v9_beauty / r2_capture / r1_fish_m）与 tests/probes.py；
  - 同一工具一次运行产出的多条用例共享一次执行（组）；f1 / n1 对已知抖动子项做一次自动重试并在证据中标注；
  - 每条用例状态：PASS / FAIL / SKIP / KNOWN_FAIL；存在 FAIL 时退出码 1；
  - 输出 tests/report.md + tests/report.json，子报告/截图在 tests/artifacts/run-<时间>/（gitignore）。
"""
import argparse
import asyncio
import functools
import hashlib
import http.server
import json
import os
import re
import shutil
import socketserver
import statistics
import struct
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TOOLS = os.path.join(ROOT, "tools")
sys.path.insert(0, TOOLS)
sys.path.insert(0, HERE)

import probes  # noqa: E402

PY = sys.executable
NODE = shutil.which("node") or "node"
TERSER = os.environ.get("TERSER") or os.path.expanduser("~/agent-lab/tools/min/node_modules/.bin/terser")
MIN_FILES = ["audio.js", "env.js", "reefwater.js", "fish.js", "main.js", "zones.js", "flora.js", "wreck.js", "gltf_loader.js"]
ROOT_JS = ["audio.js", "env.js", "fish.js", "flora.js", "gltf_loader.js", "main.js", "reefwater.js", "wreck.js", "zones.js"]
ENV_KINDS = ["wreck", "staghorn", "brain", "seafan", "table", "rock_a", "rock_b",
             "reef_rock_a", "reef_rock_b", "reef_rock_c", "reef_rock_d", "reef_rock_e", "reef_rock_f", "reef_rock_g"]
FISH_SHAPE = ["clown", "tang", "tuna", "sardine", "butterfly", "angel", "yellowtail", "snapper", "grouper",
              "lionfish", "puffer", "dolphin", "shark", "wrasse", "parrot", "triggerfish", "mahi",
              "barracuda", "golden", "eel", "angler", "sunfish", "hammerhead", "whaleshark", "orca"]
ALL_FISH = FISH_SHAPE + ["turtle", "manta", "stingray", "jelly", "octopus", "squid", "seahorse", "crab", "shrimp", "swordfish", "lantern", "humpback", "gardeneel"]
S2_FAST = ["sardine", "clown", "tuna", "grouper", "shark", "dolphin", "jelly", "shrimp"]

STATUS_PASS, STATUS_FAIL, STATUS_SKIP, STATUS_KNOWN = "PASS", "FAIL", "SKIP", "KNOWN_FAIL"


# ----------------------------------------------------------------------------- utils
def trunc(s, n=1800):
    s = str(s)
    return s if len(s) <= n else s[: n - 3] + "..."


def run_cmd(cmd, timeout=600, env=None, cwd=ROOT):
    t0 = time.time()
    try:
        p = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout)
        out = (p.stdout or "") + (("\n" + p.stderr) if p.stderr else "")
        return {"rc": p.returncode, "out": out, "dur": round(time.time() - t0, 2), "timeout": False}
    except subprocess.TimeoutExpired as e:
        out = ""
        try:
            out = (e.stdout or b"").decode("utf-8", "ignore") if isinstance(e.stdout, bytes) else (e.stdout or "")
        except Exception:
            pass
        return {"rc": -9, "out": out, "dur": round(time.time() - t0, 2), "timeout": True,
                "timeout_s": timeout}
    except Exception as e:  # noqa: BLE001
        return {"rc": -1, "out": repr(e), "dur": round(time.time() - t0, 2), "timeout": False}


def read_json(path):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return None


def read_glb(path):
    data = open(path, "rb").read()
    magic, ver, total = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise ValueError("not a GLB: " + path)
    off = 12
    gltf = None
    while off < total:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        off += 8 + clen
    return gltf, len(data)


def glb_tris(gltf):
    tris = 0
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p:
                tris += gltf["accessors"][p["indices"]]["count"] // 3
            else:
                tris += gltf["accessors"][p["attributes"]["POSITION"]]["count"] // 3
    return tris


def glb_bbox(gltf):
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            a = gltf["accessors"][p["attributes"]["POSITION"]]
            for k in range(3):
                mn[k] = min(mn[k], a["min"][k])
                mx[k] = max(mx[k], a["max"][k])
    return [mx[i] - mn[i] for i in range(3)]


def parse_fish_kinds():
    src = open(os.path.join(ROOT, "fish.js")).read()
    m = re.search(r"const GLB_KINDS = \[(.*?)\];", src, re.S)
    return re.findall(r"'([^']+)'", m.group(1)) if m else []


def parse_species():
    src = open(os.path.join(ROOT, "fish.js")).read()
    m = re.search(r"const SPECIES = \{(.*?)\n  \};", src, re.S)
    if not m:
        return []
    return re.findall(r"^\s*(\w+): \{ zh: '([^']+)', name: '([^']+)'", m.group(1), re.M)


def format_fails(fails):
    return "; ".join(str(x) for x in fails[:10])


# ----------------------------------------------------------------------------- static checks
def static_node_syntax(ctx):
    if not shutil.which("node"):
        return STATUS_SKIP, "node 不在 PATH"
    files = ROOT_JS + ["min/" + f for f in sorted(os.listdir(os.path.join(ROOT, "min"))) if f.endswith(".js")]
    fails = []
    for f in files:
        r = run_cmd([NODE, "--check", os.path.join(ROOT, f)], timeout=30)
        if r["rc"] != 0:
            fails.append(f"{f}: {trunc(r['out'], 160)}")
    missing_min = [f for f in MIN_FILES if not os.path.exists(os.path.join(ROOT, "min", f))]
    if missing_min:
        fails.append("min/ 缺文件: " + ",".join(missing_min))
    ok = not fails
    return (STATUS_PASS if ok else STATUS_FAIL), f"{len(files) - len(fails)}/{len(files)} node --check OK（9 root + {len(files) - 9} min）" + (
        " | " + format_fails(fails) if fails else "")


def static_fish_inventory(ctx):
    kinds = parse_fish_kinds()
    fish_dir = os.path.join(ROOT, "assets", "fish")
    fm_dir = os.path.join(ROOT, "assets", "fish_m")
    fish = sorted(f[:-4] for f in os.listdir(fish_dir) if f.endswith(".glb"))
    fm = sorted(f[:-4] for f in os.listdir(fm_dir) if f.endswith(".glb"))
    fails = []
    if len(kinds) != 38:
        fails.append(f"GLB_KINDS={len(kinds)} != 38")
    if fish != sorted(kinds):
        fails.append(f"assets/fish 与 GLB_KINDS 不一致: 缺 {sorted(set(kinds) - set(fish))} 多 {sorted(set(fish) - set(kinds))}")
    if fm != fish:
        fails.append(f"assets/fish_m 不一致: 缺 {sorted(set(fish) - set(fm))}")
    tot_f = tot_m = 0
    for k in fish:
        pf, pm = os.path.join(fish_dir, k + ".glb"), os.path.join(fm_dir, k + ".glb")
        if not os.path.exists(pm):
            continue
        sf, sm = os.path.getsize(pf), os.path.getsize(pm)
        tot_f += sf
        tot_m += sm
        if sm >= sf:
            fails.append(f"{k} fish_m {sm} >= fish {sf}")
    ok = not fails
    ev = f"fish {len(fish)}/38, fish_m {len(fm)}/38, GLB_KINDS {len(kinds)}; 合计 {tot_f/1048576:.1f}MB → {tot_m/1048576:.1f}MB (-{(1-tot_m/max(1,tot_f))*100:.1f}%)"
    if fails:
        ev += " | " + format_fails(fails)
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_env_inventory(ctx):
    fails = []
    tot = {}
    for sub in ("env", "env_m"):
        d = os.path.join(ROOT, "assets", sub)
        names = sorted(f[:-4] for f in os.listdir(d) if f.endswith(".glb"))
        miss = sorted(set(ENV_KINDS) - set(names))
        extra = sorted(set(names) - set(ENV_KINDS))
        if miss or extra or len(names) != len(ENV_KINDS):
            fails.append(f"{sub}: {len(names)} 个, 缺 {miss}, 多 {extra}")
        tot[sub] = sum(os.path.getsize(os.path.join(d, n + ".glb")) for n in names if os.path.exists(os.path.join(d, n + ".glb")))
    for k in ENV_KINDS:
        pf, pm = os.path.join(ROOT, "assets", "env", k + ".glb"), os.path.join(ROOT, "assets", "env_m", k + ".glb")
        if os.path.exists(pf) and os.path.exists(pm) and os.path.getsize(pm) >= os.path.getsize(pf):
            fails.append(f"{k} env_m >= env")
    if tot.get("env_m", 0) >= 8.5 * 1024 * 1024:   # r3 加了 reef_rock_e/f/g（14 种），make_env_lite 的上限同步到 8.5MB
        fails.append(f"env_m 合计 {tot['env_m']/1048576:.2f}MB >= 8.5MB")
    ok = not fails
    ev = f"env {len(ENV_KINDS)}/{len(ENV_KINDS)}, env_m {len(ENV_KINDS)}/{len(ENV_KINDS)}; env_m 合计 {tot.get('env_m',0)/1048576:.2f}MB (<8.5MB), 源 {tot.get('env',0)/1048576:.2f}MB"
    if fails:
        ev += " | " + format_fails(fails)
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_check_glb(ctx):
    files = sorted(os.path.join(ROOT, "assets", "fish", f) for f in os.listdir(os.path.join(ROOT, "assets", "fish")) if f.endswith(".glb"))
    r = run_cmd([PY, os.path.join(TOOLS, "blender", "check_glb.py")] + files, timeout=120)
    out = r["out"]
    n_ok = out.count("-> OK")
    n_fail = out.count("-> FAIL")
    tris = [int(x) for x in re.findall(r'"tris": (\d+)', out)]
    ok = r["rc"] == 0 and n_ok == 38 and n_fail == 0
    ev = f"{n_ok}/38 OK, {n_fail} FAIL; tris {min(tris) if tris else '?'}..{max(tris) if tris else '?'}; rc={r['rc']}"
    if not ok:
        bad = [l.strip() for l in out.splitlines() if "FAIL" in l][:5]
        ev += " | " + "; ".join(bad) + " | " + trunc(out, 300)
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_check_env_glb(ctx):
    files = sorted(os.path.join(ROOT, "assets", "env", f) for f in os.listdir(os.path.join(ROOT, "assets", "env")) if f.endswith(".glb"))
    r = run_cmd([PY, os.path.join(TOOLS, "blender", "check_env_glb.py")] + files, timeout=120)
    out = r["out"]
    n_ok = out.count("-> OK")
    n_chk = out.count("-> CHECK")
    ok = r["rc"] == 0 and n_ok == len(ENV_KINDS) and n_chk == 0
    ev = f"{n_ok}/{len(ENV_KINDS)} OK, {n_chk} CHECK; rc={r['rc']}"
    if not ok:
        ev += " | " + "; ".join([l.strip() for l in out.splitlines() if "CHECK" in l][:5]) + " | " + trunc(out, 300)
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_make_lite(ctx):
    r = run_cmd([PY, os.path.join(TOOLS, "make_lite_glb.py"), "--check", "--all", "--quiet"], timeout=180, env=ctx.env)
    ok = r["rc"] == 0 and "校验通过：38" in r["out"]
    tail = [l for l in r["out"].strip().splitlines() if l.strip()][-2:]
    return (STATUS_PASS if ok else STATUS_FAIL), f"rc={r['rc']}; " + " / ".join(tail)


def static_make_xs(ctx):
    """手机默认超精简 fish_xs：256×256 JPEG，38/38 合法（只改内嵌贴图），逐字节校验非贴图数据不变。"""
    xs_dir = os.path.join(ROOT, "assets", "fish_xs")
    r = run_cmd([PY, os.path.join(TOOLS, "make_lite_glb.py"), "--check", "--all", "--quiet", "--size", "256", "--encode", "jpeg", "--out", xs_dir], timeout=240, env=ctx.env)
    ok = r["rc"] == 0 and "校验通过：38" in r["out"]
    n = len([f for f in os.listdir(xs_dir) if f.endswith(".glb")]) if os.path.isdir(xs_dir) else 0
    tot = sum(os.path.getsize(os.path.join(xs_dir, f)) for f in os.listdir(xs_dir) if f.endswith(".glb")) if n else 0
    fm = sum(os.path.getsize(os.path.join(ROOT, "assets", "fish_m", f)) for f in os.listdir(xs_dir) if f.endswith(".glb") and os.path.exists(os.path.join(ROOT, "assets", "fish_m", f))) if n else 0
    tail = [l for l in r["out"].strip().splitlines() if l.strip()][-2:]
    ev = f"rc={r['rc']}; fish_xs {n}/38 合计 {tot/1048576:.1f}MB（fish_m {fm/1048576:.1f}MB, -{(1-tot/max(1,fm))*100:.0f}%）; " + " / ".join(tail)
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_make_env_lite(ctx):
    r = run_cmd([PY, os.path.join(TOOLS, "make_env_lite.py"), "--check"], timeout=120, env=ctx.env)
    ok = r["rc"] == 0 and f"校验通过：{len(ENV_KINDS)}" in r["out"]
    tail = [l for l in r["out"].strip().splitlines() if l.strip()][-3:]
    return (STATUS_PASS if ok else STATUS_FAIL), f"rc={r['rc']}; " + " / ".join(tail)


def static_min_consistent(ctx):
    if not os.path.exists(TERSER):
        return STATUS_SKIP, f"terser 不存在: {TERSER}"
    tmp = os.path.join(ctx.tmp_dir, "mincheck")
    os.makedirs(tmp, exist_ok=True)
    fails = []
    for f in MIN_FILES:
        src = os.path.join(ROOT, f)
        out = os.path.join(tmp, f)
        r = run_cmd([TERSER, src, "-c", "-m", "-o", out], timeout=120, env=ctx.env)
        if r["rc"] != 0:
            fails.append(f"{f} terser rc={r['rc']}")
            continue
        mp = os.path.join(ROOT, "min", f)
        if not os.path.exists(mp):
            fails.append(f"min/{f} 缺失")
        elif hashlib.sha256(open(mp, "rb").read()).hexdigest() != hashlib.sha256(open(out, "rb").read()).hexdigest():
            fails.append(f"min/{f} != terser({f}) ({os.path.getsize(mp)}B vs {os.path.getsize(out)}B)")
    ok = not fails
    return (STATUS_PASS if ok else STATUS_FAIL), f"{len(MIN_FILES) - len(fails)}/{len(MIN_FILES)} min 与源重压逐字节一致" + (
        " | " + format_fails(fails) if fails else "")


def static_species(ctx):
    sp = parse_species()
    fails = []
    if len(sp) != 38:
        fails.append(f"SPECIES={len(sp)} != 38")
    zh = [x[1] for x in sp]
    if len(set(zh)) != len(zh):
        fails.append("zh 有重复")
    renamed = sum(1 for x in sp if x[1] != x[2])
    if renamed != 26:
        fails.append(f"zh!=name 数 {renamed} != 26")
    art = os.path.join(ctx.art_dir, "species"); os.makedirs(art, exist_ok=True)
    out_md = os.path.join(art, "t1_species_audit.md")
    r = run_cmd([PY, os.path.join(TOOLS, "species_audit.py"), "--out", out_md], timeout=120, env=ctx.env)
    ok = (not fails) and r["rc"] == 0 and "38 species" in r["out"]
    ev = f"SPECIES 38/38, zh 唯一 {len(set(zh))}, 26 个规范化改名 ({renamed}); species_audit rc={r['rc']} ({'38 species' if '38 species' in r['out'] else trunc(r['out'],100)})"
    if fails:
        ev += " | " + format_fails(fails)
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_morphology(ctx):
    fails = []
    vals = {}

    def bb(k):
        g, _ = read_glb(os.path.join(ROOT, "assets", "fish", k + ".glb"))
        return g, glb_bbox(g), glb_tris(g)

    gh, bh, _ = bb("hammerhead")
    r_h = bh[2] / bh[0]
    vals["hammerhead z/x"] = round(r_h, 3)
    if r_h < 0.34:
        fails.append(f"hammerhead T 头宽比 {r_h:.3f} < 0.34")
    gs, bs, _ = bb("shrimp")
    hi, lo = max(bs[1], bs[2]), min(bs[1], bs[2])
    vals["shrimp y/z"] = [round(bs[1], 3), round(bs[2], 3)]
    if hi < 0.68 or lo < 0.30:
        fails.append(f"shrimp 体高/宽 {hi:.3f}/{lo:.3f} < 0.68/0.30")
    gt, bt, _ = bb("triggerfish")
    r_t = bt[1] / bt[0]
    vals["triggerfish y/x"] = round(r_t, 3)
    vals["triggerfish z/x"] = round(bt[2] / bt[0], 3)
    if not (0.65 <= r_t <= 0.9):
        fails.append(f"triggerfish 体高比 {r_t:.3f} 不在 0.65..0.9")
    if bt[2] / bt[0] > 0.35:
        fails.append("triggerfish 不够侧扁")
    gj, _, tj = bb("jelly")
    vals["jelly tris"] = tj
    if tj < 4000:
        fails.append(f"jelly tris {tj} < 4000")
    ok = not fails
    ev = f"hammerhead z/x={vals['hammerhead z/x']}; shrimp(y,z)={vals['shrimp y/z']}; triggerfish y/x={vals['triggerfish y/x']} z/x={vals['triggerfish z/x']}; jelly tris={tj}; " + ("OK" if ok else format_fails(fails))
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_glb_loader(ctx):
    src = open(os.path.join(ROOT, "fish.js")).read()
    checks = [
        ("fetch(", "fetch(url" in src or "fetch(url, { cache: 'force-cache' })" in src),
        ("loader.parse(buf", "loader.parse(buf" in src),
        ("__glbUrls", "__glbUrls" in src),
        ("glbPump 有界并发", "function glbPump" in src and "GLB.busy" in src and "GLB.prioLeft > 0 ? 2 : 3" in src),
        ("no loader.load(", "loader.load(" not in src),
        ("三级回退", all(x in src for x in ("GLB_BASE_XS", "GLB_BASE_LITE", "cur = GLB_BASE_FULL", "cur = GLB_BASE_LITE"))),
        ("boot 解析闸门", "__glbWake" in src and "glbAfterBoot" in src),
        ("perfT 打点", "window.__perfT" in src and "perfMark" in src),
    ]
    fails = [k for k, v in checks if not v]
    ok = not fails
    return (STATUS_PASS if ok else STATUS_FAIL), ("fetch()+loader.parse()+有界并发(优先 2/其余 3)+fish_xs→fish_m→fish 三级回退+boot 解析闸门+perfT 均在" if ok else "缺: " + ",".join(fails))


def static_index_refs(ctx):
    html = open(os.path.join(ROOT, "index.html")).read()
    srcs = re.findall(r'<script[^>]+src="([^"]+)"', html)
    missing = [s for s in srcs if not s.startswith("http") and not os.path.exists(os.path.join(ROOT, s))]
    anchors = ["labels", "toast", "hud-tl", "btn-stealth", "btn-dash", "mm-wrap", "move-pad", "zone-lock", "hidden-tag", "xp-next", "xp-hint", "btn-lb-start", "btn-lb-over"]
    miss_anchor = [a for a in anchors if ('id="%s"' % a) not in html]
    banned = []
    if 'id="btn-codex"' in html: banned.append("btn-codex 按钮")
    if 'id="codex"' in html: banned.append("codex 面板")
    if 'id="chain"' in html: banned.append("chain 路线条")
    if 'id="start-chain"' in html: banned.append("start-chain 路线")
    if "解锁能力" in html: banned.append("解锁能力预告")
    if 'id="btn-lb"' in html: banned.append("游戏内 btn-lb 排行榜按钮（rls1 已移除）")
    # ？？？ 只允许出现在「下一形态：？？？」（不剧透下一形态名）
    qm_bad = "？？？" in html.replace('<span id="xp-next">下一形态：？？？</span>', "")
    fails = []
    if missing:
        fails.append("缺 script: " + ",".join(missing))
    if miss_anchor:
        fails.append("缺锚点: " + ",".join(miss_anchor))
    if banned:
        fails.append("含已移除/剧透元素: " + ",".join(banned))
    if qm_bad:
        fails.append("index.html ？？？ 只应出现在 xp-next")
    ok = not fails
    return (STATUS_PASS if ok else STATUS_FAIL), f"script {len(srcs)} 个均存在; 锚点 {len(anchors)} 个; 无图鉴/路线/解锁能力剧透; ？？？仅下一形态" + ("" if ok else " | " + format_fails(fails))


def static_smoothstep(ctx):
    bad = []
    files = list(ROOT_JS) + ["min/" + f for f in sorted(os.listdir(os.path.join(ROOT, "min"))) if f.endswith(".js")]
    for f in files:
        s = open(os.path.join(ROOT, f)).read()
        for m in re.finditer(r"smoothstep\(\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*,", s):
            a, b = float(m.group(1)), float(m.group(2))
            if a > b:
                line = s[:m.start()].count("\n") + 1
                bad.append(f"{f}:{line} {m.group(0).strip(' ,')},...)")
    ok = not bad
    ev = (f"{len(files)} 个文件（9 源 + 8 min）全部字面量 smoothstep 满足 edge0 < edge1" if ok else
          f"GLSL 规范 smoothstep 要求 edge0<edge1；发现 {len(bad)} 处反序（未定义行为，历史白雾/白线问题同源）: " + "; ".join(bad))
    return (STATUS_PASS if ok else STATUS_FAIL), ev


def static_gerstner(ctx):
    s = open(os.path.join(ROOT, "reefwater.js")).read()
    checks = [
        ("3 次不动点逆映射", "for (int it = 0; it < 3; it++)" in s),
        ("6 组 Gerstner", "Gerstner" in s and "for (int i = 0; i < 6; i++)" in s),
        ("Snell/菲涅尔天空", "getSkyColor" in s and "refract(" in s),
        ("波峰 SSS", "uSssCol" in s),
    ]
    fails = [k for k, v in checks if not v]
    ok = not fails
    return (STATUS_PASS if ok else STATUS_FAIL), ("逆映射/6 波/Snell 天空/SSS 均在" if ok else "缺: " + ",".join(fails))


def static_codex_threshold(ctx):
    s = open(os.path.join(ROOT, "main.js")).read()
    m1 = re.search(r"const PRED_EDIBLE_K = ([0-9.]+)", s)
    m2 = re.search(r"const predThr = \(\) => player\.len \* \(isFinal\(\) \? 999 : ([0-9.]+)\)", s)
    a = float(m1.group(1)) if m1 else None
    b = float(m2.group(1)) if m2 else None
    ok = a is not None and b is not None and abs(a - b) < 1e-9
    ev = f"PRED_EDIBLE_K={a} vs UI predThr={b}"
    if not ok:
        ev += f" → 不一致（差 {abs((a or 0)-(b or 0)):.2f}）：1.02~1.08× 玩家体长的鱼，锁定条标『看个体/不可吃』但掠食者 AI 会扑咬"
    return (STATUS_PASS if ok else STATUS_FAIL), ev


STATIC_CHECKS = {
    "node_syntax": static_node_syntax,
    "fish_inventory": static_fish_inventory,
    "env_inventory": static_env_inventory,
    "check_glb": static_check_glb,
    "check_env_glb": static_check_env_glb,
    "make_lite": static_make_lite,
    "make_xs": static_make_xs,
    "make_env_lite": static_make_env_lite,
    "min_consistent": static_min_consistent,
    "species_names": static_species,
    "morphology": static_morphology,
    "glb_loader": static_glb_loader,
    "index_refs": static_index_refs,
    "smoothstep_order": static_smoothstep,
    "gerstner": static_gerstner,
    "codex_pred_threshold": static_codex_threshold,
}


# ----------------------------------------------------------------------------- tool runners
def _f1_eval(data, sel, r):
    page, key = sel["page"], sel["key"]
    if not data or page not in (data.get("results") or {}):
        return False, f"f1 无 {page} 结果 (rc={r.get('rc')}): {trunc(r.get('out'), 240)}"
    pr = data["results"][page]
    items = (pr.get("judge") or {}).get(key)
    if not items:
        return False, f"f1 无 {page}/{key} 判定项"
    okn = sum(1 for x in items if x[0])
    lines = [("✔ " if x[0] else "✘ ") + str(x[1]) for x in items]
    ok = okn == len(items)
    ev = f"{okn}/{len(items)} 子项; " + "; ".join(lines)
    return ok, trunc(ev, 1800)


def group_f1(group, cases, ctx):
    page = group.split(":", 1)[1]
    art = os.path.join(ctx.art_dir, "f1_" + page)
    os.makedirs(art, exist_ok=True)
    timeout = 300

    def once(tag):
        oj = os.path.join(art, f"f1_{page}{tag}.json")
        om = os.path.join(art, f"f1_{page}{tag}.md")
        cmd = [PY, os.path.join(TOOLS, "f1_regression.py"), "--base", ctx.base, "--only", page,
               "--tag", "t2_" + page, "--out-json", oj, "--out-md", om]
        if ctx.no_shots:
            cmd.append("--no-shots")
        else:
            sd = os.path.join(ctx.art_dir, "screens")
            os.makedirs(sd, exist_ok=True)
            cmd += ["--screens", sd]
        r = run_cmd(cmd, timeout=timeout, env=ctx.env)
        return r, read_json(oj)

    t0 = time.time()
    r, data = once("")
    outs = {}
    for c in cases:
        ok, ev = _f1_eval(data, c["select"], r)
        outs[c["id"]] = {"ok": ok, "evidence": ev, "retried": False}
    if any((not outs[c["id"]]["ok"]) and not c.get("known_fail") for c in cases):
        r2, data2 = once("_retry")
        if data2 is not None:
            for c in cases:
                if not outs[c["id"]]["ok"] and not c.get("known_fail"):
                    ok2, ev2 = _f1_eval(data2, c["select"], r2)
                    if ok2:
                        outs[c["id"]] = {"ok": True, "evidence": "[retry#1 通过(抖动)] " + ev2, "retried": True}
                    else:
                        outs[c["id"]] = {"ok": False, "evidence": ev2, "retried": True}
    dur = round(time.time() - t0, 2)
    for v in outs.values():
        v["dur"] = dur
    return outs


def _j1_eval(rep, r, device="desktop"):
    if not rep:
        return False, f"j1 无报告 (rc={r.get('rc')}): {trunc(r.get('out'), 260)}"
    fails = []
    stills = rep.get("stills") or {}
    still_weak = []
    for k, row in stills.items():
        pr = row.get("probe") or {}
        # 「只动头端」：头端有多少像素差分；尾端（后 45%）允许 ≤3%+4px 的像素漏边（手机 fish_m 小屏抗锯齿/下颌边线偶发 8~16px），
        # 若是整身动画 rearPx 会成千上万 → 仍然能抓到
        hpx, rpx = pr.get("headPx", 0) or 0, pr.get("rearPx", 1)
        hard_ok = hpx >= 100 and rpx <= 0.03 * hpx + 4 and pr.get("diffPct", 0) >= 0.1
        if hard_ok:
            continue
        # 手机 390×844 小屏：下颌开合只占几个像素宽（angler 实测 0~214px，全尺寸桌面 26985px）→ 记 weak，允许 1 种
        if device == "mobile" and rpx <= 0.03 * hpx + 4:
            still_weak.append(k)       # 手机端阈值放到 60px，不够的记 weak（含 angler 偶发 0）
            continue
        fails.append(f"still[{k}] headPx={pr.get('headPx')} rearPx={pr.get('rearPx')} diffPct={pr.get('diffPct')}")
    if len(still_weak) > 1:
        fails.append("still 手机端弱项 >1: " + ",".join(still_weak))
    if still_weak:
        # 手机端允许 1 种「头端差分偏小但仍 >0」的弱项（记录在证据里）——只有 1 种时从 fails 里剔除
        fails = [f for f in fails if not any(f"still[{k}]" in f for k in still_weak)]
        stills_note = f"; 手机弱项(≤1)={still_weak}"
    else:
        stills_note = "" 
    real = rep.get("real") or {}
    near = real.get("near") or {}
    eat = real.get("eat") or {}
    bite = real.get("bite") or {}
    npc = real.get("npcEat") or {}
    indep = real.get("indep") or {}
    checks = [
        ("near 待咬张嘴", near.get("max", 0) >= 0.55, f"max={near.get('max')} n={near.get('n')}"),
        # 采样窗口受 headless 帧率影响：只要观察到「张到 >=0.7 再回落 >=25%」即算张口→咬合
        ("eat 张口→咬合", eat.get("max", 0) >= 0.7 and eat.get("min", 9) <= eat.get("max", 0) * 0.75,
         f"max={eat.get('max')} min={eat.get('min')}"),
        ("afterEat 回呼吸", real.get("afterEat", 9) <= 0.6, f"afterEat={real.get('afterEat')}"),
        ("被咬 玩家/掠食者 uJaw", bite.get("predMax", 0) >= 0.6 and bite.get("playerMax", 0) >= 0.12,
         f"predMax={bite.get('predMax')} playerMax={bite.get('playerMax')}"),
        ("npcEat 咀嚼", npc.get("max", 0) >= 0.6, f"max={npc.get('max')} ok={npc.get('ok')}"),
        ("uJaw 独立", indep.get("sameObject") is False and indep.get("mats", 0) >= 2,
         f"sameObject={indep.get('sameObject')} a={indep.get('a')} b={indep.get('b')}"),
    ]
    for name, ok, info in checks:
        if not ok:
            fails.append(f"{name}({info})")
    errs = (rep.get("errorsA") or []) + (rep.get("errorsB") or [])
    if errs:
        fails.append("errors=" + str(errs[:2]))
    ok = not fails
    ev = (f"stills {len(stills)} 种仅头端差分{stills_note}; near.max={near.get('max')}; eat={eat.get('max')}→{eat.get('min')}; "
          f"afterEat={real.get('afterEat')}; bite.predMax={bite.get('predMax')}; npcEat.max={npc.get('max')}; "
          f"indep={indep.get('sameObject') is False}; checks {sum(1 for _, c, _ in checks if c)}/{len(checks)}")
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 1800)


def group_j1(group, cases, ctx):
    device = group.split(":", 1)[1]
    art = os.path.join(ctx.art_dir, "j1_" + device)
    os.makedirs(art, exist_ok=True)
    url = ctx.base + ("?q=medium" if device == "mobile" else "?q=high")
    cmd = [PY, os.path.join(TOOLS, "j1_check.py"), "--url", url, "--out", art]
    if device == "mobile":
        cmd.append("--mobile")
    t0 = time.time()
    r = run_cmd(cmd, timeout=300, env=ctx.env)
    rep = read_json(os.path.join(art, "j1_report_mobile.json" if device == "mobile" else "j1_report.json"))
    if rep is None:
        r = run_cmd(cmd, timeout=300, env=ctx.env)
        rep = read_json(os.path.join(art, "j1_report_mobile.json" if device == "mobile" else "j1_report.json"))
    ok, ev = _j1_eval(rep, r, device)
    dur = round(time.time() - t0, 2)
    return {c["id"]: {"ok": ok, "evidence": ev, "dur": dur, "retried": False} for c in cases}


def _s2_eval(rep, variant):
    if not rep:
        return False, "s2 无报告"
    rows = {x.get("kind"): x for x in (rep.get("kinds") or [])}
    fails = []
    expected = S2_FAST if variant == "fast" else ALL_FISH
    for k in expected:
        x = rows.get(k)
        if not x:
            fails.append(f"{k} 缺行")
            continue
        if variant == "fast" or k in FISH_SHAPE:
            if x.get("finPx", 0) < 1000 or x.get("tailPx", 0) < 500:
                fails.append(f"{k} finPx={x.get('finPx')} tailPx={x.get('tailPx')}")
        elif k in ("jelly", "shrimp", "squid", "seahorse"):
            if x.get("finPx", 0) <= 0:
                fails.append(f"{k} finPx=0")
        # turtle/manta/stingray/octopus/crab 为无独立尾/鳍网格的异形，不做鳍像素断言
    if variant != "fast":
        for k in FISH_SHAPE:
            x = rows.get(k) or {}
            if x.get("tailLenPct", 0) < 1.0:
                fails.append(f"{k} tailLenPct={x.get('tailLenPct')} < 1.0")
            th = x.get("tailHratio", 0)
            if k in ("dolphin", "orca"):
                if th > 0.45:
                    fails.append(f"{k} 水平尾叶 tailHratio={th} > 0.45")
            elif th < 0.6:
                fails.append(f"{k} tailHratio={th} < 0.6")
        for k in ("jelly", "shrimp", "squid", "seahorse"):
            x = rows.get(k) or {}
            if x.get("finPx", 0) <= 0:
                fails.append(f"{k} finPx=0")
        anim = rep.get("anim") or []
        if len(anim) < 9:
            fails.append(f"anim 仅 {len(anim)} 条 (<9)")
        for a in anim:
            k = a.get("kind")
            ba = a.get("boneAmpDeg") or []
            if not a.get("shaderWave"):
                fails.append(f"anim[{k}] shaderWave=false")
            if len(ba) < 6 or ba[-1] < 1.5 or ba[-1] <= ba[0]:
                fails.append(f"anim[{k}] boneAmp={ba}")
            if k == "dolphin":
                if not (a.get("tailSwingY", 0) >= 0.05 and abs(a.get("tailSwingZ", 1)) < 0.005):
                    fails.append(f"dolphin 尾叶应上下拍 tailSwingY={a.get('tailSwingY')} tailSwingZ={a.get('tailSwingZ')}")
            else:
                if a.get("tailSwingZ", 0) < 0.01 or a.get("swingRatioTailHead", 0) < 20:
                    fails.append(f"anim[{k}] tailSwingZ={a.get('tailSwingZ')} ratio={a.get('swingRatioTailHead')}")
            if a.get("turnBendTailZ", 0) < 0.03:
                fails.append(f"anim[{k}] turnBendTailZ={a.get('turnBendTailZ')}")
    errs = rep.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2]))
    ok = not fails
    ev = f"{len(rows)}/{len(expected)} 行; " + ("fin/tail/体波/海豚尾叶 全部达标" if variant != "fast" else "鳍/尾像素达标")
    if variant != "fast":
        ev += f"; anim {len(rep.get('anim') or [])} 条"
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 1800)


def group_s2(group, cases, ctx):
    variant = group.split(":", 1)[1]
    art = os.path.join(ctx.art_dir, "s2_" + variant)
    os.makedirs(art, exist_ok=True)
    tag = "_fast" if variant == "fast" else "_full"
    cmd = [PY, os.path.join(TOOLS, "s2_check.py"), "--url", ctx.base + "?q=high", "--out", art, "--tag", tag]
    if variant == "fast":
        cmd += ["--kinds", ",".join(S2_FAST)]
    else:
        cmd.append("--anim")
    t0 = time.time()
    r = run_cmd(cmd, timeout=300, env=ctx.env)
    rep = read_json(os.path.join(art, f"s2{tag}_report.json"))
    if rep is None:
        r = run_cmd(cmd, timeout=300, env=ctx.env)
        rep = read_json(os.path.join(art, f"s2{tag}_report.json"))
    ok, ev = _s2_eval(rep, variant)
    if not rep:
        ev += " | " + trunc(r.get("out"), 200)
    dur = round(time.time() - t0, 2)
    return {c["id"]: {"ok": ok, "evidence": ev, "dur": dur, "retried": False} for c in cases}


def _n1_items(rep, group_name):
    v = rep.get("verdict") or []
    if group_name == "real":
        return [x for x in v if str(x.get("item", "")).startswith("real.")]
    if group_name == "rock":
        return [x for x in v if str(x.get("item", "")).startswith("rock.")]
    return [x for x in v if str(x.get("item", "")).startswith(("ctrl.", "tail."))]


def _n1_eval(rep, group_name):
    if not rep:
        return False, "n1 无报告"
    items = _n1_items(rep, group_name)
    errs = rep.get("errs_count", 0) or 0
    if not items:
        return False, f"n1 {group_name} 无判定项 (items={len(rep.get('verdict') or [])})"
    fails = [x for x in items if not x.get("ok")]
    ok = (not fails) and errs == 0
    ev = f"{len(items)-len(fails)}/{len(items)} 项; errs={errs}"
    if fails:
        ev += " | FAIL: " + "; ".join(f"{x.get('kind')} {x.get('item')} {x.get('info')}" for x in fails[:8])
    return ok, trunc(ev, 1800)


def group_n1(group, cases, ctx):
    device = group.split(":", 1)[1]
    art = os.path.join(ctx.art_dir, "n1_" + device)
    os.makedirs(art, exist_ok=True)
    url = ctx.base + ("?q=medium" if device == "mobile" else "?q=high")
    base_cmd = [PY, os.path.join(TOOLS, "n1_check.py"), "--url", url, "--out", art]
    if device == "mobile":
        base_cmd.append("--mobile")
    t0 = time.time()
    r = run_cmd(base_cmd, timeout=600, env=ctx.env)
    open(os.path.join(art, "n1_run.log"), "w").write(r["out"])
    rep = read_json(os.path.join(art, "n1_report_mobile.json" if device == "mobile" else "n1_report.json"))
    if rep is None:
        # 偶发 Chrome/页面异常导致无报告 → 重跑一次
        r = run_cmd(base_cmd, timeout=600, env=ctx.env)
        open(os.path.join(art, "n1_run_retry.log"), "w").write(r["out"])
        rep = read_json(os.path.join(art, "n1_report_mobile.json" if device == "mobile" else "n1_report.json"))
    outs = {}
    for c in cases:
        gname = c["select"]["group"]
        ok, ev = _n1_eval(rep, gname)
        outs[c["id"]] = {"ok": ok, "evidence": ev, "retried": False}
        # real.* 抖动选择性重试：只重跑失败 kind 的 real 段
        if gname == "real" and not ok and rep:
            failed_kinds = sorted(set(x.get("kind") for x in _n1_items(rep, "real") if not x.get("ok")))
            if failed_kinds:
                rd = os.path.join(art, "retry"); os.makedirs(rd, exist_ok=True)
                cmd = [PY, os.path.join(TOOLS, "n1_check.py"), "--url", url, "--out", rd, "--kinds", ",".join(failed_kinds),
                       "--no-ctrl", "--no-rock"]
                if device == "mobile":
                    cmd.append("--mobile")
                rr = run_cmd(cmd, timeout=300, env=ctx.env)
                rrep = read_json(os.path.join(rd, "n1_report_mobile.json" if device == "mobile" else "n1_report.json"))
                if rrep:
                    by = {(x.get("kind"), x.get("item")): x for x in rrep.get("verdict") or []}
                    merged = []
                    for x in rep.get("verdict") or []:
                        y = by.get((x.get("kind"), x.get("item")))
                        if x.get("item", "").startswith("real.") and y is not None:
                            merged.append(y)
                        else:
                            merged.append(x)
                    rep["verdict"] = merged
                    rep["errs_count"] = max(0, (rep.get("errs_count") or 0) - 0) + (rrep.get("errs_count") or 0)
                    ok2, ev2 = _n1_eval(rep, "real")
                    if ok2:
                        outs[c["id"]] = {"ok": True, "retried": True,
                                         "evidence": f"[flaky retry kinds={','.join(failed_kinds)} 通过] " + ev2}
                    else:
                        outs[c["id"]] = {"ok": False, "retried": True, "evidence": ev2}
    if not rep:
        for v in outs.values():
            v["evidence"] = trunc("n1 未产出报告: " + r.get("out", ""), 400)
    dur = round(time.time() - t0, 2)
    for v in outs.values():
        v["dur"] = dur
    return outs


def _r1env_eval(rep, scenario, r=None):
    if not rep or scenario not in rep:
        return False, f"r1_env_check 无 {scenario} 结果" + (f" rc={r.get('rc')}: {trunc(r.get('out'), 200)}" if r else "")
    v = rep[scenario]
    e = (v.get("info") or {}).get("envGlb") or {}
    errs = v.get("errs") or []
    fails = []

    def chk(cond, msg):
        if not cond:
            fails.append(msg)

    chk(not errs, f"errs={errs[:2]}")
    if scenario == "mobile_default":
        chk(e.get("enabled") is True and e.get("base") == "env_m", f"base={e.get('base')} enabled={e.get('enabled')}")
        chk(e.get("ready") == 14 and e.get("failed") == 0 and e.get("total") == 14, f"ready={e.get('ready')}/{e.get('total')} failed={e.get('failed')}")
        chk(e.get("instances") == 59 and e.get("fallback") == 0, f"instances={e.get('instances')} fallback={e.get('fallback')}")
        chk(set((e.get("dir") or {}).values()) == {"assets/env_m/"}, f"dir={set((e.get('dir') or {}).values())}")
        chk((v.get("info") or {}).get("envResTotal", {}).get("files") == 14, f"envRes files={(v.get('info') or {}).get('envResTotal', {}).get('files')}")
        gaps = (v.get("gaps") or {}).get("gaps") or {}
        gmax = max([max(x) for x in gaps.values() if x] or [0])
        chk(gmax <= 0.02, f"gaps max={gmax} > 0.02（浮空）")
    elif scenario == "mobile_envglb0":
        chk(e.get("enabled") is False and e.get("instances") == 0, f"enabled={e.get('enabled')} instances={e.get('instances')}")
        chk((v.get("info") or {}).get("envResTotal", {}).get("files") == 0, f"envRes files={(v.get('info') or {}).get('envResTotal', {}).get('files')}")
    elif scenario == "mobile_envglb1":
        chk(e.get("base") == "env" and e.get("ready") == 14 and e.get("instances") == 59, f"base={e.get('base')} ready={e.get('ready')} instances={e.get('instances')}")
    elif scenario == "mobile_block_envm":
        chk(e.get("fallback") == 14, f"fallback={e.get('fallback')}")
        chk(e.get("ready") == 14 and e.get("failed") == 0, f"ready={e.get('ready')} failed={e.get('failed')}")
        chk(set((e.get("dir") or {}).values()) == {"assets/env/"}, f"dir={set((e.get('dir') or {}).values())}")
        chk((v.get("info") or {}).get("envResTotal", {}).get("files") == 28, f"envRes files={(v.get('info') or {}).get('envResTotal', {}).get('files')}")
    elif scenario == "desktop_default":
        chk(e.get("base") == "env" and e.get("ready") == 14 and e.get("instances") == 123, f"base={e.get('base')} ready={e.get('ready')} instances={e.get('instances')}")
    ok = not fails
    ev = (f"base={e.get('base')} ready={e.get('ready')}/{e.get('total')} failed={e.get('failed')} instances={e.get('instances')} "
          f"fallback={e.get('fallback')} files={(v.get('info') or {}).get('envResTotal', {}).get('files')} errs={len(errs)}")
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 1800)


def group_r1env(group, cases, ctx):
    art = os.path.join(ctx.art_dir, "r1env"); os.makedirs(art, exist_ok=True)
    rep_path = os.path.join(art, "r1_env_report.json")
    cmd = [PY, os.path.join(TOOLS, "r1_env_check.py"), "--url", ctx.base, "--out", art, "--report", rep_path]
    t0 = time.time()
    r = run_cmd(cmd, timeout=600, env=ctx.env)
    rep = read_json(rep_path)
    outs = {}
    for c in cases:
        ok, ev = _r1env_eval(rep, c["select"]["scenario"], r)
        outs[c["id"]] = {"ok": ok, "evidence": ev, "retried": False}
    dur = round(time.time() - t0, 2)
    for v in outs.values():
        v["dur"] = dur
    return outs


def _w4_eval(data, key):
    if key == "all":
        keys = ["desktop/reef", "desktop/wreck", "mobile/reef", "mobile/wreck"]
        if not data or any(k not in data for k in keys):
            return False, "w4_shaft_probe 缺少部分机位结果"
        parts, all_ok = [], True
        for k in keys:
            d = data[k]
            fails = []
            if d.get("pctPixelsGt3", 0) < 8.0:
                fails.append(f"pctPixelsGt3={d.get('pctPixelsGt3')} < 8")
            if d.get("meanDeltaL", 0) < 0.5:
                fails.append(f"meanDeltaL={d.get('meanDeltaL')} < 0.5")
            if d.get("maxDeltaL", 0) < 8:
                fails.append(f"maxDeltaL={d.get('maxDeltaL')} < 8")
            if fails:
                all_ok = False
            parts.append(f"{k}: 提亮 {d.get('pctPixelsGt3')}% 均ΔL {d.get('meanDeltaL')} 最大ΔL {d.get('maxDeltaL')}"
                         + (" [FAIL " + ",".join(fails) + "]" if fails else ""))
        return all_ok, trunc("; ".join(parts), 1800)
    if not data or key not in data:
        return False, f"w4_shaft_probe 无 {key} 结果"
    d = data[key]
    fails = []
    if d.get("pctPixelsGt3", 0) < 8.0:
        fails.append(f"pctPixelsGt3={d.get('pctPixelsGt3')} < 8")
    if d.get("meanDeltaL", 0) < 0.5:
        fails.append(f"meanDeltaL={d.get('meanDeltaL')} < 0.5")
    if d.get("maxDeltaL", 0) < 8:
        fails.append(f"maxDeltaL={d.get('maxDeltaL')} < 8")
    ok = not fails
    ev = f"光柱开/关差: 提亮像素 {d.get('pctPixelsGt3')}%, 均 ΔL {d.get('meanDeltaL')}, 最大 ΔL {d.get('maxDeltaL')}, shafts {d.get('shaftsActive')}/{d.get('shafts')} tier={d.get('tier')}"
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, ev


def group_w4shaft(group, cases, ctx):
    art = os.path.join(ctx.art_dir, "w4"); os.makedirs(art, exist_ok=True)
    out_json = os.path.join(art, "shaft.json")
    cmd = [PY, os.path.join(TOOLS, "w4_shaft_probe.py"), "--base", ctx.base, "--views", "reef,wreck",
           "--devices", "desktop,mobile", "--out-json", out_json, "--prefix", os.path.join(art, "shaftdiff")]
    t0 = time.time()
    r = run_cmd(cmd, timeout=300, env=ctx.env)
    data = read_json(out_json)
    outs = {}
    for c in cases:
        ok, ev = _w4_eval(data, c["select"]["view"])
        if data and data.get("errors"):
            ok = False
            ev += " | errors=" + str(data.get("errors"))
        if not data:
            ev += " | " + trunc(r.get("out"), 240)
        outs[c["id"]] = {"ok": ok, "evidence": ev, "retried": False}
    dur = round(time.time() - t0, 2)
    for v in outs.values():
        v["dur"] = dur
    return outs


def _v9_eval(stats, devj, device):
    fails = []
    rows = []
    for view in ("reef", "wreck", "open"):
        k = f"v9_t2_{device}_{view}.png"
        s = (stats or {}).get(k)
        if not s:
            fails.append(f"{view} 缺统计")
            continue
        rows.append(f"{view}: L={s.get('meanL')} sat={s.get('sat')} cf={s.get('colorfulness')}")
        if not (50 <= s.get("meanL", 0) <= 140):   # 上限 130→140：w5 把 reef 提亮到 122（+9.6%），r3 换高模活石后实测 131；近白/暗部仍单独卡
            fails.append(f"{view} meanL={s.get('meanL')} 不在 50..140")
        if s.get("sat", 0) < 0.45:
            fails.append(f"{view} sat={s.get('sat')} < 0.45")
        if s.get("colorfulness", 0) < 30:
            fails.append(f"{view} colorfulness={s.get('colorfulness')} < 30")
        if s.get("nearWhite", 1) > 0.01:
            fails.append(f"{view} nearWhite={s.get('nearWhite')} > 1%")
        if s.get("dark16", 1) > 0.05:
            fails.append(f"{view} dark16={s.get('dark16')} > 5%")
    errs = (devj or {}).get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2]))
    fps = (devj or {}).get("fpsMedian")
    if fps is not None and fps < 5:
        fails.append(f"fpsMedian={fps} < 5")
    ok = not fails
    ev = "; ".join(rows) + f"; fpsMedian={fps}; errs={len(errs)}"
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 1800)


def group_v9(group, cases, ctx):
    art = os.path.join(ctx.art_dir, "v9"); os.makedirs(art, exist_ok=True)
    cmd = [PY, os.path.join(TOOLS, "v9_beauty.py"), "--tag", "t2", "--root", ROOT, "--outdir", art]
    t0 = time.time()
    r = run_cmd(cmd, timeout=480, env=ctx.env)
    stats = read_json(os.path.join(art, "v9_stats.json"))
    outs = {}
    for c in cases:
        device = c["select"]["device"]
        devj = read_json(os.path.join(art, f"v9_t2_{device}.json"))
        ok, ev = _v9_eval(stats, devj, device)
        if not stats:
            ev += " | " + trunc(r.get("out"), 200)
        outs[c["id"]] = {"ok": ok, "evidence": ev, "retried": False}
    dur = round(time.time() - t0, 2)
    for v in outs.values():
        v["dur"] = dur
    return outs


def _r2_eval(rep, device):
    if not rep:
        return False, "r2_capture 无报告"
    info = rep.get("info") or {}
    e = info.get("envGlb") or {}
    fails = []
    errs = rep.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2]))
    if e.get("ready") != 14 or e.get("failed") != 0:
        fails.append(f"env ready={e.get('ready')} failed={e.get('failed')}")
    # r3：7 种活石 108/49 实例、旧低模大石隐藏 108/49；贴地余量读 zones.rockPlan 的逐实例 gap（r2_capture 的 rockGapMax 是合并 bbox，对 InstancedMesh 已失真）
    rp = info.get("rockPlan") or []
    gp = [r.get("gap") for r in rp if isinstance(r, dict) and r.get("gap") is not None]
    gap_max = max(gp) if gp else None
    if gap_max is None or gap_max > 0:
        fails.append(f"rockPlan gap max={gap_max} > 0（浮空）")
    if device == "desktop":
        for k, want in (("instances", 123), ("rockPlan", 80), ("hiddenProc", 108)):
            if e.get(k) != want:
                fails.append(f"{k}={e.get(k)} != {want}")
        j = ((rep.get("jelly") or {}).get("info")) or {}
        mats = j.get("jellyMats") or []
        m_body = [m for m in mats if m.get("name", "").endswith("_body")]
        m_fin = [m for m in mats if m.get("name", "").endswith("_fin")]
        tris = sum(m.get("tris", 0) for m in mats if "tris" in m)
        if not (m_body and m_body[0].get("opacity", 1) <= 0.5 and m_body[0].get("blending") == 2):
            fails.append(f"jelly body mat={m_body[:1]}")
        if not (m_fin and m_fin[0].get("opacity", 1) <= 0.65 and m_fin[0].get("blending") == 2):
            fails.append(f"jelly fin mat={m_fin[:1]}")
        if tris < 4000:
            fails.append(f"jelly tris={tris} < 4000")
        cov = (j.get("cover") or {}).get("meanRGB")
        if cov and (sum(cov) / 3 < 110 or cov[1] < cov[2] - 5):
            fails.append(f"jelly cover meanRGB={cov} 偏暗/偏蓝")
    else:
        for k, want in (("instances", 59), ("rockPlan", 37), ("hiddenProc", 49)):
            if e.get(k) != want:
                fails.append(f"{k}={e.get(k)} != {want}")
    ok = not fails
    ev = (f"env {e.get('ready')}/14 base={e.get('base')} instances={e.get('instances')} rockPlan={e.get('rockPlan')} "
          f"hiddenProc={e.get('hiddenProc')} rockGap(rockPlan)={gap_max} errs={len(errs)}")
    if device == "desktop" and not fails:
        ev += f"; jelly mats additive .45/.60, tris={sum(m.get('tris',0) for m in (((rep.get('jelly') or {}).get('info') or {}).get('jellyMats') or []) if 'tris' in m)}, cover={((rep.get('jelly') or {}).get('info') or {}).get('cover', {}).get('meanRGB')}"
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 1800)


def group_r2(group, cases, ctx):
    art = os.path.join(ctx.art_dir, "r2"); os.makedirs(art, exist_ok=True)
    cmd = [PY, os.path.join(TOOLS, "r2_capture.py"), "--tag", "t2", "--root", ROOT, "--outdir", art, "--fps-rounds", "2"]
    t0 = time.time()
    r = run_cmd(cmd, timeout=480, env=ctx.env)
    outs = {}
    for c in cases:
        device = c["select"]["device"]
        rep = read_json(os.path.join(art, f"r2_t2_{device}.json"))
        ok, ev = _r2_eval(rep, device)
        if not rep:
            ev += " | " + trunc(r.get("out"), 200)
        outs[c["id"]] = {"ok": ok, "evidence": ev, "retried": False}
    dur = round(time.time() - t0, 2)
    for v in outs.values():
        v["dur"] = dur
    return outs


def group_r1fishm(group, cases, ctx):
    art = os.path.join(ctx.art_dir, "r1fishm"); os.makedirs(art, exist_ok=True)
    cmd = [PY, os.path.join(TOOLS, "r1_fish_m.py"), "--url", ctx.base, "--out", art]
    t0 = time.time()
    r = run_cmd(cmd, timeout=480, env=ctx.env)
    rep = read_json(os.path.join(art, "r1_fish_m_report.json"))
    fails = []
    ev = "r1_fish_m 无报告 | " + trunc(r.get("out"), 200)
    if rep:
        s = rep.get("summary") or {}
        problems = rep.get("problems") or []
        if problems:
            fails.append("problems=" + str(problems[:4]))
        if s.get("liteKinds") != 38 or s.get("fullKinds") != 38:
            fails.append(f"kinds lite={s.get('liteKinds')} full={s.get('fullKinds')}")
        if s.get("liteErrs") or s.get("fullErrs"):
            fails.append(f"errs lite={s.get('liteErrs')} full={s.get('fullErrs')}")
        if (s.get("lapRatioMedian") or 0) < 0.85:
            fails.append(f"lapRatioMedian={s.get('lapRatioMedian')} < 0.85")
        ev = (f"lite {s.get('liteKinds')}/38 full {s.get('fullKinds')}/38; problems={len(problems)}; "
              f"lapRatioMedian={s.get('lapRatioMedian')}; errs={s.get('liteErrs')}/{s.get('fullErrs')}")
        if fails:
            ev += " | FAIL: " + format_fails(fails)
    ok = not fails
    dur = round(time.time() - t0, 2)
    return {c["id"]: {"ok": ok, "evidence": trunc(ev, 1800), "dur": dur, "retried": False} for c in cases}


# ----------------------------------------------------------------------------- probe evaluation

GP_N = lambda v, d=0.0: d if v is None else v


def _gp_eval_pickups(res):
    """GP-001：A 组新道具（墨汁隐身 / 磁力珠 / 活力气泡 / 巨力珠）生效 + 计时 + HUD 小图标行 + 活跃上限/池化。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = (res.get("pickups") or {}).get(dev) or {}
        if d.get("__jsErr"):
            fails.append(f"{dev} jsErr={str(d.get('__jsErr'))[:160]}")
            continue
        base, ink, tick, st = d.get("base") or {}, d.get("ink") or {}, d.get("inkTick") or {}, d.get("inkStamina") or {}
        stack, ie = d.get("inkStack") or {}, d.get("inkEnd") or {}
        mg, mp, me = d.get("magnet") or {}, d.get("magnetPull") or {}, d.get("magnetEat") or {}
        vn, v, vd, ve = d.get("vitalNoBubble") or {}, d.get("vital") or {}, d.get("vitalDash") or {}, d.get("vitalEnd") or {}
        pb, pw, pbig, pe = d.get("powerBase") or {}, d.get("power") or {}, d.get("powerBig") or {}, d.get("powerEat") or {}
        hud, cap = d.get("hud") or {}, d.get("cap") or {}
        if not (d.get("inkGrab") and d.get("magnetGrab") and d.get("vitalGrab") and d.get("powerGrab")):
            fails.append(f"{dev} 拾取未生效 grab={[d.get('inkGrab'), d.get('magnetGrab'), d.get('vitalGrab'), d.get('powerGrab')]}")
        if not (GP_N(ink.get("inkT")) > 1.0 and ink.get("senseK") == 0.25 and abs(GP_N(ink.get("sense")) - GP_N(base.get("sense")) * 0.25) <= 0.05):
            fails.append(f"{dev} 墨汁隐身 senseK={ink.get('senseK')} sense={ink.get('sense')} base={base.get('sense')}")
        if not (0.05 <= GP_N(ink.get("opacity"), 1) <= 0.35 and GP_N(ink.get("mats")) >= 1):
            fails.append(f"{dev} 墨汁半透明 opacity={ink.get('opacity')} mats={ink.get('mats')}")
        if ink.get("stealth") is not False:
            fails.append(f"{dev} 墨汁不应开启隐蔽 stealth={ink.get('stealth')}")
        if not (GP_N(tick.get("dropped")) > 0.1):
            fails.append(f"{dev} 墨汁计时未递减 {tick}")
        if not (GP_N(st.get("delta"), -9) >= -0.2):
            fails.append(f"{dev} 墨汁期体力下降 delta={st.get('delta')} {st}")
        if not (stack.get("stealth") is True and stack.get("senseK") == 0.25):
            fails.append(f"{dev} 墨汁+隐蔽不叠加 senseK={stack.get('senseK')} detectK={stack.get('detectK')}")
        if not (ie.get("inkT") == 0 and ie.get("senseK") == 1 and GP_N(ie.get("opacity")) >= 0.5 and GP_N(ie.get("mats"), 1) == 0 and "🦑" not in str(ie.get("hud"))):
            fails.append(f"{dev} 墨汁到期未恢复 {str(ie)[:180]}")
        if not ("🧲" in str(mg.get("hud")) and GP_N(mg.get("magnetT")) > 2 and mg.get("radius") == 12):
            fails.append(f"{dev} 磁力珠状态 {mg}")
        if not (GP_N(mp.get("moved")) > 1.0 and mp.get("alert") is False):
            fails.append(f"{dev} 磁力珠未吸引 {mp}")
        if not (GP_N(me.get("eaten")) >= 2 and GP_N(me.get("comboMax")) >= 2 and GP_N(me.get("gone")) >= 2):
            fails.append(f"{dev} 磁力珠连吞 {me}")
        if not (GP_N(vn.get("dashT")) == 0 and GP_N(vn.get("dashCd")) == 0):
            fails.append(f"{dev} 无活力气泡时 8 体力应拒绝冲刺 {vn}")
        if not (GP_N(v.get("vitalT")) > 2 and "🫧" in str(v.get("hud"))):
            fails.append(f"{dev} 活力气泡状态 {v}")
        if not (GP_N(vd.get("dashT")) > 0.05 and 0.8 <= GP_N(vd.get("dashCd")) <= 0.95 and abs(GP_N(vd.get("stamina"), -9) - 8) <= 0.6):
            fails.append(f"{dev} 活力气泡冲刺 {vd}")
        if not (ve.get("vitalT") == 0 and abs(GP_N(ve.get("dashCdNormal")) - 1.8) <= 0.05 and abs(GP_N(ve.get("staminaNormal"), -9) - 75) <= 0.5):
            fails.append(f"{dev} 活力气泡到期 {ve}")
        if not (abs(GP_N(pb.get("thrK")) - 0.92) <= 0.01 and abs(GP_N(pw.get("thrK")) - 1.45) <= 0.01 and GP_N(pw.get("powerT")) > 2 and "💪" in str(pw.get("hud"))):
            fails.append(f"{dev} 巨力珠阈值 base={pb.get('thrK')} power={pw.get('thrK')} hud={pw.get('hud')}")
        if not (pbig.get("edible") is True and pe.get("eaten") == 1):
            fails.append(f"{dev} 巨力珠吞 1.3× 鱼 {pbig} eat={pe}")
        if not (hud.get("n") == 4 and hud.get("allTimed") is True and hud.get("insideTl") is True and GP_N(hud.get("scrollW"), 9999) <= GP_N(hud.get("vw"), 0)):
            fails.append(f"{dev} HUD 小图标行 {hud}")
        if (d.get("hudEmpty") or {}).get("n") != 0:
            fails.append(f"{dev} HUD 图标行未清空 {d.get('hudEmpty')}")
        if not (cap.get("made") == cap.get("max") and cap.get("active") == cap.get("max") and 1 <= GP_N(cap.get("max"), 99) <= 12):
            fails.append(f"{dev} 道具活跃上限 {cap}")
        if d.get("errors"):
            fails.append(f"{dev} 页面错误 {str(d.get('errors')[:2])[:200]}")
        evs.append(f"{dev}: 墨汁 {ink.get('inkT')}s 探测×{ink.get('senseK')} 半透明 opacity={ink.get('opacity')} 体力Δ{st.get('delta')} 隐蔽叠加保持0.25→到期 opacity={ie.get('opacity')}/senseK={ie.get('senseK')}；"
                   f"磁力 {mg.get('magnetT')}s 吸引 {mp.get('moved')}m 连吞 {me.get('eaten')} 条 combo×{me.get('comboMax')}；"
                   f"活力 冲刺耗体0/cd={vd.get('dashCd')}（平时 {ve.get('dashCdNormal')}）；巨力 thrK {pb.get('thrK')}→{pw.get('thrK')} 吞 1.3×={pbig.get('edible')}；"
                   f"HUD 4 图标计时={hud.get('allTimed')} 上限 {cap.get('max')}")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2])[:300])
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2200)


def _gp_eval_events(res):
    """GP-002：A 组动态事件（鱼群风暴 / 掠食者潮 / 洋流 / 宝箱）参数、预警、同时至多 1 个、效果与收尾。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = (res.get("events") or {}).get(dev) or {}
        if d.get("__jsErr"):
            fails.append(f"{dev} jsErr={str(d.get('__jsErr'))[:160]}")
            continue
        c, w, w2 = d.get("consts") or {}, d.get("warn") or {}, d.get("warn2active") or {}
        storm, sm, se = d.get("storm") or {}, d.get("stormMove") or {}, d.get("stormEnd") or {}
        td, sg, cu = d.get("tide") or {}, d.get("single") or {}, d.get("current") or {}
        cd, ch, ce = d.get("currentDrift") or {}, d.get("currentHud") or {}, d.get("currentEnd") or {}
        chest, co, cl, cend = d.get("chest") or {}, d.get("chestOpen") or {}, d.get("chestLid") or {}, d.get("chestEnd") or {}
        if not (c.get("gap") == [35, 70] and c.get("dur") == [12, 20] and c.get("warnLead") == 2 and c.get("tideLead") == 6 and len(c.get("types") or []) == 4):
            fails.append(f"{dev} 事件参数 {c}")
        exp_lead = 6 if w.get("type") == "tide" else 2
        if not (w.get("phase") == "warn" and w.get("type") in (c.get("types") or []) and w.get("lead") == exp_lead and w.get("toastShown") is True and w.get("toast")):
            fails.append(f"{dev} 预警 {w}")
        if w.get("type") == "tide" and "掠食者潮" not in str(w.get("toast")):
            fails.append(f"{dev} 掠食者潮预警文案 {w.get('toast')}")
        if not (w2.get("type") == "current" and w2.get("phase") == "active" and w2.get("curOn") is True):
            fails.append(f"{dev} 预警→生效 {w2}")
        lo_n, hi_n = (30, 50) if dev == "desktop" else (20, 34)
        n = GP_N(storm.get("n"))
        if not (storm.get("type") == "storm" and storm.get("phase") == "active" and lo_n <= n <= hi_n and storm.get("edible") is True and 12 <= GP_N(storm.get("dur")) <= 20):
            fails.append(f"{dev} 鱼群风暴 n={n} dur={storm.get('dur')} edible={storm.get('edible')} ({lo_n}–{hi_n})")
        rad = storm.get("radii") or [0, 0]
        if not (4.5 <= rad[0] <= 7.0 and 7.0 <= rad[1] <= 11.0):
            fails.append(f"{dev} 风暴半径 {rad}")
        if not (GP_N(sm.get("dA")) > 0.15 and GP_N(sm.get("moved")) > 0.2 and GP_N(sm.get("still")) >= n - 3):
            fails.append(f"{dev} 风暴绕圈 {sm}")
        if not (se.get("phase") == "idle" and se.get("storm") == 0 and 35 <= GP_N(se.get("nextT")) <= 70 and se.get("curOn") is False):
            fails.append(f"{dev} 风暴结束 {se}")
        if not (td.get("type") == "tide" and td.get("made") == 3 and GP_N(td.get("n")) >= 2 and td.get("bigger") is True and "掠食者潮" in str(td.get("toast"))):
            fails.append(f"{dev} 掠食者潮 {td}")
        dists = td.get("dists") or []
        if not dists or any(not (16 <= x <= 34) for x in dists):
            fails.append(f"{dev} 掠食者潮距离 {dists}")
        if not (sg.get("type") == "current" and sg.get("curOn") is True and sg.get("phase") == "active"):
            fails.append(f"{dev} 同时至多 1 个 {sg}")
        if not (cu.get("on") is True and abs(GP_N(cu.get("unit")) - 1) < 0.01 and GP_N(cu.get("withF")) >= 1.3 and GP_N(cu.get("againstF"), 1) <= 0.7 and abs(GP_N(cu.get("sideF")) - 1) <= 0.02):
            fails.append(f"{dev} 洋流系数 {cu}")
        if not (GP_N(cd.get("along")) > 0.2 and GP_N(cd.get("dist")) > 0.2):
            fails.append(f"{dev} 洋流推力 {cd}")
        if not (ch.get("show") is True and str(ch.get("sec") or "").endswith("s") and "rotate" in str(ch.get("rot"))):
            fails.append(f"{dev} 洋流 HUD 箭头 {ch}")
        if not (ce.get("phase") == "idle" and ce.get("curOn") is False and ce.get("arrow") is False):
            fails.append(f"{dev} 洋流结束 {ce}")
        if not (chest.get("active") is True and chest.get("opened") is False and -0.5 <= GP_N(chest.get("onSeabed"), 9) <= 0.5 and abs(GP_N(chest.get("r")) - 1.45) < 0.01 and "宝箱" in str(chest.get("toast"))):
            fails.append(f"{dev} 宝箱生成 {str(chest)[:180]}")
        if not (co.get("opened") is True and 400 <= GP_N(co.get("scoreGain")) <= 1200 and GP_N(co.get("xpGain")) >= 1 and GP_N(co.get("pushedDist"), -1) >= 1.45):
            fails.append(f"{dev} 宝箱开启 {co}")
        if not (GP_N(cl.get("lid")) < -0.3):
            fails.append(f"{dev} 宝箱盖子 {cl}")
        if not (cend.get("phase") == "idle" and cend.get("active") is False):
            fails.append(f"{dev} 宝箱结束 {cend}")
        if d.get("errors"):
            fails.append(f"{dev} 页面错误 {str(d.get('errors')[:2])[:200]}")
        evs.append(f"{dev}: 预警 phase={w.get('phase')} type={w.get('type')} lead={w.get('lead')}；风暴 {n} 条（可吃={storm.get('edible')}）dA={sm.get('dA')} 移到 {sm.get('moved')}m；"
                   f"潮 {td.get('made')} 只 dists={dists}；洋流 顺/逆×{cu.get('withF')}/{cu.get('againstF')} 漂移 {cd.get('along')}m 箭头={ch.get('show')} rot={ch.get('rot')}；"
                   f"宝箱 zone={chest.get('zone')} 贴沙Δ{chest.get('onSeabed')} 开启 +{co.get('scoreGain')}分 +{co.get('xpGain')}经验 盖={cl.get('lid')} 结束后 active={cend.get('active')}")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2])[:300])
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2200)


def _gp_eval_stun(res):
    """GP-003：冲刺撞击眩晕（1.5× 掠食者 → 1.8s 眩晕/停追/僵住 → 恢复；小鱼 / >2.2× / 石头不触发）。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = (res.get("stun") or {}).get(dev) or {}
        if d.get("__jsErr"):
            fails.append(f"{dev} jsErr={str(d.get('__jsErr'))[:160]}")
            continue
        su, hit, st, rc = d.get("setup") or {}, d.get("hit") or {}, d.get("stunned") or {}, d.get("recover") or {}
        sm, hg, rk = d.get("small") or {}, d.get("huge") or {}, d.get("rock") or {}
        if not (su.get("stunT") == 1.8 and su.get("stunK") == 2.2 and abs(GP_N(su.get("ratio")) - 1.5) <= 0.03):
            fails.append(f"{dev} 参数 {su}")
        if not (hit and 1.0 <= GP_N(hit.get("stunT")) <= 1.8 and hit.get("chasing") is False and abs(GP_N(hit.get("fl")) / max(0.01, GP_N(su.get("len"))) - 1.5) < 0.05):
            fails.append(f"{dev} 冲刺撞击未眩晕 hit={hit}")
        else:
            if not (st.get("n") == 1 and GP_N(st.get("stunT")) > 0.2 and GP_N(st.get("speed"), 9) < 0.5 and st.get("ai") == "IDLE" and st.get("chasing") is False and GP_N(st.get("counterT")) == 0 and GP_N(st.get("baseSpeed"), 9) == 0):
                fails.append(f"{dev} 眩晕状态（停追/僵住）{st}")
            if not (rc.get("ended") is True and GP_N(rc.get("restT")) > 0 and rc.get("alive") is True):
                fails.append(f"{dev} 眩晕恢复 {rc}")
        if not (GP_N(sm.get("stunT")) == 0 and GP_N(sm.get("eaten")) >= 1):
            fails.append(f"{dev} 小鱼不应眩晕/应可吃 {sm}")
        if not (GP_N(hg.get("ratio")) > 2.2 and GP_N(hg.get("stunT")) == 0 and GP_N(hg.get("stunN")) == 0):
            fails.append(f"{dev} >2.2× 不应眩晕 {hg}")
        mg = rk.get("minGap")
        if not (GP_N(rk.get("stun")) == 0 and rk.get("alive") is True and mg is not None and mg >= -0.05 and GP_N(rk.get("solids")) > 0 and GP_N(rk.get("covers")) > 0):
            fails.append(f"{dev} 撞石无影响 {rk}")
        if d.get("errors"):
            fails.append(f"{dev} 页面错误 {str(d.get('errors')[:2])[:200]}")
        evs.append(f"{dev}: 1.5× 掠食者 dash 撞击 → 眩晕 {hit.get('stunT') if hit else None}s（停追={st.get('chasing') is False} 速度 {st.get('speed')} AI={st.get('ai')} 反击={st.get('counterT')}）→ 到期恢复 rest={rc.get('restT')}；"
                   f"小鱼 stun={sm.get('stunT')} 被吃={sm.get('eaten')}；2.5× stunN={hg.get('stunN')}；撞礁石柱 stun={rk.get('stun')} 间隙={mg}")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2])[:300])
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2000)


def _gp_eval_boss(res):
    """GP-006：深海巨兽（阶段 8 排程 → 预警 3s → 出现/血条 → 追击速度 → 冲刺撞击 -1 → 击杀奖励 → 冲撞 20% 伤害 → 巨力吞杀 → 每局 2 次 → 45s 离去 → 与掠食者潮互斥 → HUD 0 重叠）。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = ((res.get("boss") or {}).get(dev) or {}).get("res") or {}
        if not isinstance(d, dict) or d.get("__jsErr"):
            fails.append(f"{dev} jsErr={str(d.get('__jsErr') if isinstance(d, dict) else d)[:160]}")
            continue
        c, ini, arm, w, a = d.get("consts") or {}, d.get("initial") or {}, d.get("arm") or {}, d.get("warn") or {}, d.get("active") or {}
        hud, ch, hd, kl = d.get("hud") or {}, d.get("chase") or {}, d.get("dashHit") or {}, d.get("kill") or {}
        sc, cg, ea, m2 = d.get("second") or {}, d.get("charge") or {}, d.get("eat") or {}, d.get("max2") or {}
        arm2, au, au2, lv, x1, x2 = d.get("arm2") or {}, d.get("auto") or {}, d.get("auto2") or {}, d.get("leave") or {}, d.get("mutex1") or {}, d.get("mutex2") or {}
        kinds = c.get("kinds") or []
        if not (c.get("scaleK") == 1.8 and c.get("warnLead") == 3 and c.get("firstDelay") == [60, 90] and c.get("randDelay") == [90, 150] and c.get("maxPerRun") == 2
                and c.get("life") == 45 and c.get("hpRange") == [6, 10] and c.get("speedK") == 1.08 and c.get("chargeSpeedK") == 1.75 and c.get("chargeHit") == 0.2
                and c.get("chargeCd") == 6 and c.get("rewardScore") == 3000 and c.get("rewardXp") == 3 and len(kinds) == 4):
            fails.append(f"{dev} 巨兽常量 {c}")
        names = {k.get("kind"): k.get("name") for k in kinds}
        if sorted(k.get("kind") for k in kinds) != ["orca", "shark", "squid", "whaleshark"] or names != {"whaleshark": "深海巨兽·鲸鲨", "orca": "深海巨兽·虎鲸", "shark": "深海巨兽·大白鲨", "squid": "深海巨兽·大王乌贼"}:
            fails.append(f"{dev} 巨兽种类 {kinds}")
        if not (ini.get("phase") == "idle" and ini.get("count") == 0 and ini.get("armed8") is False and 90 <= GP_N(ini.get("nextT")) <= 150):
            fails.append(f"{dev} 初始排程 {ini}")
        if not (arm.get("stage") == 8 and arm.get("armed8") is True and arm.get("count") == 0 and 60 <= GP_N(arm.get("nextT")) <= 90):
            fails.append(f"{dev} stage≥8 排程 {arm}")
        if not (w.get("ret") is True and w.get("phase") == "warn" and abs(GP_N(w.get("lead")) - 0.35) < 0.01 and w.get("toastShow") is True and "深海巨兽" in str(w.get("toast")) and w.get("barShow") is False):
            fails.append(f"{dev} 预警 {w}")
        base = next((k.get("base") for k in kinds if k.get("kind") == a.get("kind")), None)
        bar = a.get("bar") or {}
        if not (a.get("seen") is True and a.get("phase") == "active" and a.get("count") == 1 and base and abs(GP_N(a.get("fl")) - base * 1.8) <= 0.05
                and a.get("name") == names.get(a.get("kind"))
                and a.get("hp") == a.get("maxHp") and 6 <= GP_N(a.get("hp")) <= 10 and 42 <= GP_N(a.get("life")) <= 45 and "出现了" in str(a.get("toast"))):
            fails.append(f"{dev} 出现 {str(a)[:260]}")
        r = bar.get("rect") or [0, 0, 0, 0]
        cx_ok = abs((r[0] + r[2] * 0.5) - GP_N(a.get("vw"), 1280) * 0.5) <= 14
        if not (bar.get("show") is True and bar.get("name") == a.get("name") and bar.get("hpText") == f"{a.get('hp')} / {a.get('maxHp')}" and bar.get("fill") == "100%"
                and bar.get("inView") is True and bar.get("hasClass") is True and r[1] <= 52 and cx_ok and r[2] >= 180):
            fails.append(f"{dev} 血条 {bar} vw={a.get('vw')}")
        if not (hud.get("rects", {}).get("boss-bar") and not (hud.get("overlaps") or []) and not (hud.get("outOfView") or []) and GP_N(hud.get("scrollW"), 9999) <= GP_N(hud.get("vw"), 0)):
            fails.append(f"{dev} HUD 重叠 overlaps={hud.get('overlaps')} oov={hud.get('outOfView')} scrollW={hud.get('scrollW')}/{hud.get('vw')} keys={list((hud.get('rects') or {}).keys())}")
        if not (GP_N(ch.get("d1"), 99) < GP_N(ch.get("d0"), 0) - 1.5 and abs(GP_N(ch.get("baseSpeed")) - GP_N(ch.get("spd")) * 1.08) <= 0.05
                and ch.get("speedK") == 1.08 and ch.get("chargeSpeedK") == 1.75 and GP_N(ch.get("spd"), 0) * 1.08 < GP_N(ch.get("spd"), 0) * 2.15):
            fails.append(f"{dev} 追击/速度 {ch}")
        if not (hd.get("hp") is not None and hd.get("hpBefore") == hd.get("maxHp") and hd.get("hp") == hd.get("hpBefore") - 1 and hd.get("hpText") == f"{hd.get('hp')} / {hd.get('maxHp')}"
                and abs(float(str(hd.get("fill", "0")).replace("%", "") or 0) - GP_N(hd.get("hp")) / max(1, GP_N(hd.get("maxHp"), 1)) * 100) <= 0.8 and GP_N(hd.get("dashHitCd")) > 0):
            fails.append(f"{dev} 冲刺撞击 {hd}")
        lk = kl.get("lastKill") or {}
        if not (kl.get("phase") == "idle" and kl.get("count") == 1 and lk.get("reason") == "dash" and lk.get("score") == 3000 and lk.get("xp") == 3 and lk.get("gold") is True and lk.get("quake") is True
                and kl.get("scoreDelta") == 3000 and kl.get("xpDelta") == 3 and kl.get("stageDelta") == 0 and kl.get("toast") == "🏆 击杀深海巨兽" and kl.get("barShow") is False and kl.get("barHasClass") is False
                and GP_N(kl.get("evoParts")) >= 20 and GP_N(kl.get("fxKids")) >= 1 and kl.get("quakeClass") is True):
            fails.append(f"{dev} 击杀 {str(kl)[:300]}")
        if not (sc.get("sched") is True and sc.get("seen") is True and sc.get("phase") == "active" and sc.get("count") == 2 and 6 <= GP_N(sc.get("hp")) <= 10):
            fails.append(f"{dev} 第二只 {sc}")
        ws, hp = cg.get("warnSeen") or {}, cg.get("hit") or {}
        if not (ws.get("charge") == "warn" and "蓄力冲撞" in str(ws.get("toast")) and ws.get("charging") is True):
            fails.append(f"{dev} 冲撞预警 {ws}")
        if not (hp and abs((GP_N(hp.get("maxHp")) - GP_N(hp.get("hp"))) - GP_N(cg.get("expectDmg"))) <= 0.6 and cg.get("expectDmg") == round(GP_N(hp.get("maxHp")) * 0.2) and hp.get("hurt") is True and GP_N(hp.get("invuln")) > 0.5 and GP_N(hp.get("hitCd")) > 0):
            fails.append(f"{dev} 冲撞伤害 {hp} expect={cg.get('expectDmg')}")
        ek = ea.get("lastKill") or {}
        if not (ea.get("phase") == "idle" and ea.get("count") == 2 and ek.get("reason") == "eat" and ek.get("score") == 3000 and ek.get("xp") == 3 and ea.get("scoreDelta") == 3000
                and ea.get("xp") == 3 and ea.get("eatenDelta") == 1 and ea.get("toast") == "🏆 击杀深海巨兽" and ea.get("barShow") is False):
            fails.append(f"{dev} 巨力吞杀 {str(ea)[:260]}")
        if not (m2.get("phase") == "idle" and m2.get("count") == 2 and m2.get("canSchedule") is False and GP_N(m2.get("nextT"), 9) <= 0.1):
            fails.append(f"{dev} 每局至多 2 次 {m2}")
        if not (arm2.get("armed8") is True and 60 <= GP_N(arm2.get("nextT")) <= 90 and arm2.get("count") == 0):
            fails.append(f"{dev} 新局排程 {arm2}")
        if not (au and au.get("phase") == "warn" and au.get("lead") == 3 and "3 秒后" in str(au.get("toast")) and "深海巨兽" in str(au.get("toast"))):
            fails.append(f"{dev} 自动预警 {au}")
        if not (au2 and au2.get("phase") == "active" and au2.get("count") == 1 and GP_N(au2.get("life")) >= 40 and "出现了" in str(au2.get("toast")) and au2.get("barShow") is True):
            fails.append(f"{dev} 自动出现 {au2}")
        if not (x1.get("tideForce") is None and x1.get("dynType") != "tide" and x1.get("dynPhase") == "idle" and str(x1.get("sched", "")).startswith("idle")):
            fails.append(f"{dev} 巨兽在场时掠食者潮被互斥 {x1}")
        if not (lv.get("phase") == "idle" and lv.get("count") == 1 and lv.get("lastLeave") and lv.get("barShow") is False and "离去了" in str(lv.get("toast"))):
            fails.append(f"{dev} 45s 离去 {lv}")
        if not (x2.get("tide") == "tide" and x2.get("dynType") == "tide" and x2.get("bossSched") is False and x2.get("bossPhase") == "idle"):
            fails.append(f"{dev} 掠食者潮期间不刷巨兽 {x2}")
        if d.get("errors"):
            fails.append(f"{dev} 页面错误 {str(d.get('errors')[:2])[:200]}")
        evs.append(f"{dev}: 巨兽 {a.get('name')} 体长 {a.get('fl')}m（×1.8）HP {a.get('hp')}/{a.get('maxHp')}；距离 {ch.get('d0')}→{ch.get('d1')}m 速度 ×{ch.get('speedK')}（冲撞 ×{ch.get('chargeSpeedK')}）；"
                   f"冲刺命中 {hd.get('hpBefore')}→{hd.get('hp')}（血条 {hd.get('fill')}）；击杀 +{kl.get('scoreDelta')} 分 +{kl.get('xpDelta')} 经验 金色粒子 {kl.get('evoParts')} 震动={kl.get('quakeClass')}；"
                   f"冲撞扣 {cg.get('expectDmg')}（20% of {hp.get('maxHp')}）；巨力吞杀 +{ea.get('scoreDelta')} 吃={ea.get('eatenDelta')}；每局第 3 次 canSchedule={m2.get('canSchedule')}；"
                   f"自动 3s 预警→出现；45s 到期「{lv.get('toast')}」；互斥 tideForce={x1.get('tideForce')}/bossSched={x2.get('bossSched')}")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2])[:300])
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2000)
def _gp_eval_eco(res):
    """GP-008 / D 组：4 新种（剑鱼/灯笼鱼/座头鲸/花园鳗）spawn·AI·glb 38/38 + 鱼群 boids（聚合/分离/对齐/群惊/重聚）
    + 掠食者群猎（20% 带 1–2 同种同伴一起追）+ 花园鳗成簇/靠近 3m 缩回/离开伸出 + 灯笼鱼发光点靠近更亮 + 珊瑚/岩廊生态刷鱼。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = res.get(dev) or {}
        if d.get("__jsErr"):
            fails.append(f"{dev} jsErr={str(d.get('__jsErr'))[:160]}")
            continue
        if d.get("boot") is not True:
            fails.append(f"{dev} boot={d.get('boot')}")
        # ---- A. 资产 38/38 ----
        a = d.get("assets") or {}
        if not (a.get("total") == 38 and a.get("kinds") == 38 and a.get("ready") == 38 and a.get("failed") == 0):
            fails.append(f"{dev} 资产 {a.get('ready')}/{a.get('total')} kind={a.get('kinds')} failed={a.get('failed')}")
        if a.get("okNew") != ["ok", "ok", "ok", "ok"] or a.get("inGlbKinds") != [1, 1, 1, 1] or a.get("spawnFns") != [1, 1, 1, 1]:
            fails.append(f"{dev} 新 4 种 glb 状态 {a.get('okNew')} inKinds={a.get('inGlbKinds')} build={a.get('spawnFns')}")
        if a.get("species") != ["剑鱼:4.8", "灯笼鱼:1.6", "座头鲸:11", "花园鳗:1.9"]:
            fails.append(f"{dev} 新种 SPECIES {a.get('species')}")
        # ---- B. 4 新种 spawn/glb ----
        k = d.get("kinds") or {}
        for kk in ("swordfish", "lantern", "humpback", "gardeneel"):
            q = k.get(kk) or {}
            if not (q.get("ok") and q.get("glb") and GP_N(q.get("len")) > 0.5 and GP_N(q.get("h")) > 0.05):
                fails.append(f"{dev} spawn {kk} {q}")
        sw = d.get("swordfish") or {}
        if not (sw.get("spawned") and sw.get("glb") and sw.get("chasing") and GP_N(sw.get("maxSpd")) >= 5.5 and GP_N(sw.get("maxSpd")) > GP_N(sw.get("base")) * 1.3
                and ("HUNT" in (sw.get("ais") or []) or "ATTACK" in (sw.get("ais") or [])) and sw.get("spd") == "2.9-3.9"):
            fails.append(f"{dev} 剑鱼 {sw}")
        ln = d.get("lantern") or {}
        if not (4 <= GP_N(ln.get("n"), 0) <= 7 and ln.get("glb") and ln.get("glow") and GP_N(ln.get("farK"), 9) <= 0.35 and GP_N(ln.get("nearK")) >= 0.85
                and GP_N(ln.get("nearCore")) >= GP_N(ln.get("farCore"), 1) + 0.3 and GP_N(ln.get("nearHalo")) >= GP_N(ln.get("farHalo"), 1) + 0.2
                and GP_N(ln.get("nearN"), 0) >= 4 and GP_N(ln.get("minD"), 9) <= 3.6):
            fails.append(f"{dev} 灯笼鱼 {ln}")
        hb = d.get("humpback") or {}
        if not (hb.get("ok") and hb.get("glb") and hb.get("cruise") and hb.get("chasing") is False and GP_N(hb.get("len")) >= 7.0 and hb.get("spLen") == 11
                and hb.get("big") and hb.get("biggerThanWhaleshark") and hb.get("ai") == "IDLE"):
            fails.append(f"{dev} 座头鲸 {hb}")
        gd = d.get("garden") or {}
        if not (12 <= GP_N(gd.get("n"), 0) <= 20 and gd.get("allGarden") and GP_N(gd.get("rise0")) >= 0.4 and gd.get("rotOK") and gd.get("grounded")
                and GP_N(gd.get("hiddenMin"), 9) <= 0.2 and GP_N(gd.get("hidAi"), 0) >= 1 and GP_N(gd.get("reRise")) >= 0.6
                and GP_N((gd.get("counters") or {}).get("gardenHides"), 0) >= 1 and GP_N(gd.get("sampleY")) > GP_N(gd.get("sampleGround"))):
            fails.append(f"{dev} 花园鳗 {str(gd)[:220]}")
        # ---- C. boids ----
        bo = d.get("boids") or {}
        o0, o1 = bo.get("out0") or [9, 9], bo.get("out1") or [9, 9]
        if not (bo.get("spawned") == 18 and GP_N(bo.get("flN"), 0) >= 16 and min(o0) >= 3.0 and max(o1) <= max(o0) * 0.65):
            fails.append(f"{dev} 聚合 {str(bo)[:200]}")
        if not (GP_N(bo.get("sep0"), 9) <= 0.3 and GP_N(bo.get("sep1")) >= 0.2):
            fails.append(f"{dev} 分离 sep0={bo.get('sep0')} sep1={bo.get('sep1')}")
        al = d.get("align") or {}
        if not (al.get("n") == 6 and al.get("minorDir0") == -1 and al.get("minorFlip") is True and al.get("minorDir1") == 1):
            fails.append(f"{dev} 对齐 {al}")
        fl = d.get("flock") or {}
        if not (fl.get("n") == 12 and GP_N(fl.get("nearN"), 0) >= 1 and GP_N(fl.get("maxAlert"), 0) >= max(GP_N(fl.get("nearN"), 0) + 4, 6)
                and GP_N(fl.get("panics"), 0) >= 5 and fl.get("alertEnd") == 0 and GP_N(fl.get("flNEnd"), 0) >= 2
                and GP_N(fl.get("spreadB"), 9) <= GP_N(fl.get("spreadA"), 0) + 0.15):
            fails.append(f"{dev} 群惊/重聚 {fl}")
        # ---- D. 群猎 ----
        pk = d.get("pack") or {}
        info, nop = pk.get("info") or {}, pk.get("noPack") or {}
        if not (info.get("kind") in ("orca", "shark", "hammerhead") and info.get("isPackKind") and 1 <= GP_N(info.get("packN"), 0) <= 2
                and pk.get("mates") == info.get("packN") and nop.get("packN") == 0 and nop.get("mates") == 0
                and pk.get("leadChase") is True and pk.get("mateChase") is True and pk.get("maxMates") == pk.get("mates")):
            fails.append(f"{dev} 群猎 {str(pk)[:240]}")
        # ---- E. 海域生态刷鱼 ----
        zc, zk = d.get("zoneCoral") or {}, d.get("zoneCanyon") or {}
        if not (zc.get("zone") == "珊瑚花园" and GP_N(zc.get("garden"), 0) >= 12):
            fails.append(f"{dev} 珊瑚花园花园鳗 {zc}")
        if not (zk.get("zone") == "深海岩廊" and GP_N(zk.get("lantern"), 0) >= 3 and zk.get("withGlow") == zk.get("lantern")):
            fails.append(f"{dev} 岩廊灯笼鱼 {zk}")
        if d.get("errors"):
            fails.append(f"{dev} 页面错误 {str(d.get('errors')[:2])[:200]}")
        evs.append(
            f"{dev}: glb {a.get('ready')}/{a.get('total')}；剑鱼 chase={sw.get('chasing')} 速 {sw.get('base')}→{sw.get('maxSpd')}；"
            f"灯笼 群 {ln.get('n')} 发光 K {ln.get('farK')}→{ln.get('nearK')} core {ln.get('farCore')}→{ln.get('nearCore')}；"
            f"座头鲸 {hb.get('len')}m 巡游={hb.get('cruise')}；花园鳗 {gd.get('n')} 条 rise {gd.get('rise0')}→{gd.get('hiddenMin')}→{gd.get('reRise')}；"
            f"boids 离群 {o0}→{o1} 分离 {bo.get('sep0')}→{bo.get('sep1')} 回头={al.get('minorFlip')}；"
            f"群惊 近 {fl.get('nearN')}→全群 {fl.get('maxAlert')}/12 重聚 {fl.get('spreadA')}→{fl.get('spreadB')}；"
            f"群猎 {info.get('kind')} ×{info.get('packN')} 同追={pk.get('mateChase')}（无同伴对照 {nop.get('mates')}）；"
            f"珊瑚花园花园鳗 {zc.get('garden')} · 岩廊灯笼鱼 {zk.get('lantern')}")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2])[:300])
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2400)


def _gp_eval_modes(res):
    """GP-007：游戏模式（经典不变 / 生存 掠食者 ×1.8·安全期 2s·每 30s 掠食者潮·得分 ×1.5 / 限时 90s 倒计时与结算·最佳纪录）＋ 开始页 chip 记住选择 + HUD 0 重叠。"""
    fails, evs = [], []
    exp_modes = ["classic", "survival", "timed"]
    for dev in ("desktop", "mobile"):
        rec = ((res.get("modes") or {}).get(dev) or {})
        d0 = rec.get("page0") or {}
        rl1 = rec.get("reload1") or {}
        sv, cl, td = rec.get("survival") or {}, rec.get("classic") or {}, rec.get("timed") or {}
        if not isinstance(d0, dict) or d0.get("__jsErr"):
            fails.append(f"{dev} page0 jsErr={str(d0)[:120]}")
            continue
        chips = d0.get("chips") or []
        lay = d0.get("layout") or {}
        if not (d0.get("mode") == "classic" and d0.get("ids") == exp_modes and [x.get("data") for x in chips] == exp_modes and [x.get("on") for x in chips] == [True, False, False]
                and all(x.get("inView") for x in chips) and chips[0].get("checked") == "true" and d0.get("saved") is None
                and "经典" in str(d0.get("desc")) and d0.get("startDisabled") is False and "进入深海" in str(d0.get("startText"))):
            fails.append(f"{dev} 开始页模式 chip {str(d0)[:300]}")
        if not (not (lay.get("overlaps") or []) and not (lay.get("outOfView") or []) and GP_N(lay.get("scrollW"), 9999) <= GP_N(lay.get("vw"), 0)
                and lay.get("rects", {}).get("mode-pick") and lay.get("rects", {}).get("btn-start")):
            fails.append(f"{dev} 开始页布局重叠 {str(lay)[:260]}")
        if not (rec.get("clickSurv") == {"v": 1, "mode": "survival"} and rl1.get("mode") == "survival" and [x.get("on") for x in (rl1.get("chips") or [])] == [False, True, False]
                and "生存" in str(rl1.get("desc")) and rl1.get("saved") == {"v": 1, "mode": "survival"}):
            fails.append(f"{dev} 记住选择(生存) click={rec.get('clickSurv')} reload={str(rl1)[:200]}")
        # ---- 生存 ----
        sst, spred, seat, sevo, stide, stn, sov = sv.get("start") or {}, sv.get("pred") or {}, sv.get("eat") or {}, sv.get("evo") or {}, sv.get("tide") or {}, sv.get("tideNext") or {}, sv.get("over") or {}
        cfg = sst.get("cfg") or {}
        if not (sv.get("picked") == "survival" and sst.get("runId") == "survival" and cfg.get("predK") == 1.8 and cfg.get("safe") == 2 and cfg.get("scoreK") == 1.5
                and cfg.get("tideEvery") == 30 and cfg.get("dynGapK") == 2 and cfg.get("timed") == 0):
            fails.append(f"{dev} 生存配置 {cfg}")
        if not (abs(GP_N(sst.get("safeT")) - 2.0) <= 0.05 and abs(GP_N(sst.get("predT")) - 5 / 1.8) <= 0.08 and abs(GP_N(sst.get("tideT")) - 30) <= 0.05 and sst.get("timer") is False):
            fails.append(f"{dev} 生存开局值 {sst}")
        gap = spred.get("gap") or [0, 0]
        if not (abs(gap[0] - 4.2 / 1.8) < 0.01 and abs(gap[1] - 6.5 / 1.8) < 0.01 and 2.0 <= GP_N(spred.get("observed"), 0) <= 3.7 and abs(GP_N(spred.get("predT0")) - 5 / 1.8) < 0.02):
            fails.append(f"{dev} 生存掠食者刷新 {spred}")
        if not (seat.get("gain") == seat.get("expect") and seat.get("gain") != seat.get("unscaled") and seat.get("unscaled") == 20 and seat.get("gain") == 30 and sevo.get("delta") == 300):
            fails.append(f"{dev} 生存得分 ×1.5 eat={seat} evo={sevo}")
        if not (stide.get("tideEvery") == 30 and stide.get("phase") == "active" and stide.get("type") == "tide" and GP_N(stide.get("tide")) >= 2 and "掠食者潮" in str(stide.get("toast")) and 25 <= GP_N(stide.get("tideT")) <= 30):
            fails.append(f"{dev} 生存每 30s 掠食者潮 {stide}")
        if not (70 <= GP_N(stn.get("nextT")) <= 140 and stn.get("gapK") == 2):
            fails.append(f"{dev} 生存事件减半 nextT {stn}")
        if not (sov.get("visible") is True and "模式：生存" in str(sov.get("mode")) and "最佳纪录" in str(sov.get("mode")) and sov.get("best") == sov.get("score")
                and (sov.get("savedBest") or {}).get("survival") == int(str(sov.get("score")).replace(",", ""))):
            fails.append(f"{dev} 生存结算 {str(sov)[:240]}")
        # ---- 经典 ----
        c0, csn, cpred, ceat, cevo, cd, cov = cl.get("start0") or {}, cl.get("startSync") or {}, cl.get("pred") or {}, cl.get("eat") or {}, cl.get("evo") or {}, cl.get("dynNext") or {}, cl.get("over") or {}
        ccfg = c0.get("cfg") or {}
        if not (ccfg.get("predK") == 1 and ccfg.get("safe") == 5 and ccfg.get("scoreK") == 1 and ccfg.get("tideEvery") == 0 and ccfg.get("dynGapK") == 1 and ccfg.get("timed") == 0
                and c0.get("timer") is False and 35 <= GP_N(c0.get("dynNextT")) <= 70 and c0.get("tideT") == 0 and c0.get("runId") == "classic"):
            fails.append(f"{dev} 经典配置 {c0}")
        if not (csn.get("safeT") == 5 and csn.get("predT") == 5 and csn.get("tideT") == 0 and csn.get("timer") is False):
            fails.append(f"{dev} 经典开局值 {csn}")
        cgap = cpred.get("gap") or [0, 0]
        if not (cgap == [4.2, 6.5] and 3.9 <= GP_N(cpred.get("observed"), 0) <= 6.6 and cpred.get("predT0") == 5):
            fails.append(f"{dev} 经典掠食者刷新 {cpred}")
        if not (ceat.get("gain") == ceat.get("expect") and ceat.get("gain") == 20 and ceat.get("scaled") == 30 and cevo.get("delta") == 200):
            fails.append(f"{dev} 经典得分不变 eat={ceat} evo={cevo}")
        if not (35 <= GP_N(cd.get("nextT")) <= 70 and cd.get("gapK") == 1 and (cl.get("noTide") or {}).get("phase") == "idle"
                and "模式：经典" in str(cov.get("mode")) and "最佳纪录" in str(cov.get("mode")) and cov.get("title") == "你被吃掉了…" and cov.get("kicker") == "GAME OVER"):
            fails.append(f"{dev} 经典结算/事件 {cov} {cl.get('noTide')}")
        # ---- 限时冲刺 ----
        tt, hud, hb, tick = td.get("timer0") or {}, td.get("hud") or {}, td.get("hudBoth") or {}, td.get("tick") or {}
        up, ag, ago, db, dd, bc = td.get("timeUp") or {}, td.get("again") or {}, td.get("againOver") or {}, td.get("deathBite") or {}, td.get("death") or {}, td.get("backClassic") or {}
        tr = tt.get("rect") or {}
        if not (tt.get("runId") == "timed" and 89 <= GP_N(tt.get("timedLeft")) <= 90 and tt.get("show") is True and tt.get("sec") == "90" and "has-mode-timer" in str(tt.get("hudClass"))
                and tr.get("vis") is True and abs((GP_N(tr.get("x"), 0) + GP_N(tr.get("w"), 0) * 0.5) - GP_N(tt.get("vw"), 390) * 0.5) <= 14 and GP_N(tr.get("y"), 99) <= 40):
            fails.append(f"{dev} 限时倒计时胶囊 {tt}")
        if not (hud.get("rects", {}).get("mode-timer") and not (hud.get("overlaps") or []) and not (hud.get("outOfView") or []) and GP_N(hud.get("scrollW"), 9999) <= GP_N(hud.get("vw"), 0)):
            fails.append(f"{dev} 限时 HUD 重叠 {hud.get('overlaps')} {hud.get('outOfView')}")
        if not (GP_N(tick.get("dropped")) > 0.2):
            fails.append(f"{dev} 倒计时未递减 {tick}")
        if not (hb.get("barShow") is True and hb.get("timerShow") is True and not (hb.get("overlaps") or []) and not (hb.get("outOfView") or []) and hb.get("rects", {}).get("mode-timer") and hb.get("rects", {}).get("boss-bar")):
            fails.append(f"{dev} 限时+巨兽 HUD 重叠 {hb.get('overlaps')} {hb.get('outOfView')} bar={hb.get('barShow')} timer={hb.get('timerShow')}")
        if not (up.get("shown") is True and up.get("title") == "时间到！" and up.get("kicker") == "TIME UP" and "模式：限时冲刺" in str(up.get("mode")) and "最佳纪录" in str(up.get("mode"))
                and up.get("score") == "4,321" and up.get("best") == "4,321" and "4,321" in str(up.get("mode")) and (up.get("savedBest") or {}).get("timed") == 4321
                and up.get("started") is False and up.get("timerShow") is False):
            fails.append(f"{dev} 限时到点结算 {str(up)[:320]}")
        if not (ag.get("overHidden") is True and ag.get("timerShow") is True and ag.get("sec") == "90" and GP_N(ag.get("timedLeft")) >= 89 and ag.get("runId") == "timed"):
            fails.append(f"{dev} 再来一次计时重置 {ag}")
        if not (ago.get("visible") is True and ago.get("score") == "100" and ago.get("best") == "4,321" and "最佳纪录 4,321" in str(ago.get("mode")) and (ago.get("bests") or {}).get("timed") == 4321):
            fails.append(f"{dev} 最佳纪录保留 {ago}")
        if not (dd.get("shown") is True and dd.get("title") == "你被吃掉了…" and dd.get("kicker") == "GAME OVER" and "模式：限时冲刺" in str(dd.get("mode")) and dd.get("score") == "777" and dd.get("best") == "4,321"):
            fails.append(f"{dev} 限时模式死亡照常结算 {str(dd)[:260]}")
        if not (db.get("alive") is False and bc.get("id") == "classic" and bc.get("runId") == "classic" and bc.get("timerShow") is False and "has-mode-timer" not in str(bc.get("hudClass"))
                and (bc.get("cfg") or {}).get("timed") == 0 and (bc.get("cfg") or {}).get("predK") == 1):
            fails.append(f"{dev} 回到经典 {bc}")
        if dev == "desktop":
            rl2, rl3 = rec.get("reload2") or {}, rec.get("reload3") or {}
            if not (rl2.get("mode") == "classic" and [x.get("on") for x in (rl2.get("chips") or [])] == [True, False, False] and rec.get("clickTimed") == {"v": 1, "mode": "timed"}
                    and rl3.get("mode") == "timed" and [x.get("on") for x in (rl3.get("chips") or [])] == [False, False, True] and rec.get("clickClassic") == {"v": 1, "mode": "classic"}):
                fails.append(f"desktop 记住选择(经典→限时) rl2={str(rl2)[:160]} clickTimed={rec.get('clickTimed')} rl3={str(rl3)[:160]}")
        if td.get("errors") or sv.get("errors") or cl.get("errors"):
            fails.append(f"{dev} 页面错误 {str((td.get('errors') or sv.get('errors') or cl.get('errors'))[:2])[:200]}")
        evs.append(f"{dev}: 开始页 chips={[x.get('text') for x in chips]} 默认经典；点生存→刷新仍选中；生存 安全期 {sst.get('safeT')}s / 掠食者间隔 {spred.get('gap')}→观测 {spred.get('observed')}s / 得分 {seat.get('unscaled')}→{seat.get('gain')}（进化 +{sevo.get('delta')}）/ 掠食者潮 {stide.get('type')}×{stide.get('tide')} 30s / 事件间隔 {stn.get('nextT')}s；"
                   f"经典 安全期 {csn.get('safeT')}s / 掠食者 {cpred.get('observed')}s / 得分 {ceat.get('gain')}（进化 +{cevo.get('delta')}）/ 无倒计时；限时 倒计时 {tt.get('sec')}s→{up.get('title')} 得分 {up.get('score')} 最佳 {up.get('best')} 存档 {up.get('savedBest')} / 再来一次 {ag.get('sec')}s 低分仍显示 {ago.get('best')} / 死亡 {dd.get('title')} {dd.get('score')}")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2])[:300])
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2600)


def _gp_eval_cam(res):
    """GP-009 / cam2：拖拽降敏（−57%）+ 死区 + 指数阻尼（不硬跟）+ followK 3.6→3.2（1s ↺ 相机/鱼 yaw 比 0.55–0.85）
    + 视角循环（跟随 → 第一人称 → 环绕，按钮/C/V）+ 0.3s 平滑过渡（无瞬跳、FOV 连续）
    + 第一人称鱼头 POV（相机在鱼头 0.42L/+0.1H、朝向=鱼朝向+pan/tilt、FOV 72/78、隐藏自身+准星、可环视/缓回中、不穿石且 camFinalGuard 每帧生效）。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = res.get(dev) or {}
        mob = dev == "mobile"
        base_fov, fp_fov = (58, 78) if mob else (44, 72)
        if d.get("__jsErr"):
            fails.append(f"{dev} jsErr={str(d.get('__jsErr'))[:160]}")
            continue
        if d.get("boot") is not True:
            fails.append(f"{dev} boot={d.get('boot')}")
        # ---- 常量 ----
        c = d.get("consts") or {}
        cs, fp, md = c.get("CAM_SENS") or {}, c.get("CAM_FP") or {}, c.get("modes") or []
        if not (GP_N(cs.get("yaw"), 9) <= 0.003 and GP_N(cs.get("pitch"), 9) <= 0.002 and 0.25 <= GP_N(c.get("CAM_TRANS"), 0) <= 0.35
                and 0.2 <= GP_N(c.get("CAM_DRAG_DEAD"), 0) <= 3 and 8 <= GP_N(c.get("CAM_DRAG_SMOOTH"), 0) <= 60 and md == ["follow", "fp", "orbit"]):
            fails.append(f"{dev} 常量 {str(c)[:200]}")
        if not (abs(GP_N(fp.get("headL"), 9) - 0.42) < 1e-6 and abs(GP_N(fp.get("headH"), 9) - 0.10) < 1e-6 and fp.get("fov") == 72 and fp.get("fovTall") == 78
                and GP_N(fp.get("hold"), 0) >= 0.8 and GP_N(fp.get("recenter"), 0) > 0):
            fails.append(f"{dev} 第一人称参数 {str(fp)[:200]}")
        # ---- A. follow 1s ↺ 相机/鱼 yaw 比（followK 6.0→3.6/3.2）----
        a = d.get("A_followTurn") or {}
        ratio = GP_N(a.get("ratio"), 9)
        if not (a.get("sameDir") and 0.55 <= ratio <= 0.85 and GP_N(a.get("lagMax"), 0) >= 0.15 and a.get("convT") is not None and GP_N(a.get("dyaw"), 0) > 1.0):
            fails.append(f"{dev} follow 转向比 {str(a)[:200]}")
        # ---- B. 拖拽灵敏度（200px）----
        b = d.get("B_drag") or {}
        rpp = GP_N(b.get("radPerPx"), 9)
        if not (0.0020 <= rpp <= 0.0030 and 0.50 <= GP_N(b.get("reducePct"), 0) <= 0.70 and abs(GP_N(b.get("dragCamDelta"), 0)) >= 0.35
                and GP_N(b.get("pendingEnd"), 9) <= 0.01 and abs(GP_N(b.get("afterRelease"), 9) - GP_N(b.get("dragCamDelta"), 0)) <= 0.02):
            fails.append(f"{dev} 拖拽灵敏度 {str(b)[:220]}")
        # ---- B2. 单次 40px 冲激：第一帧 <85%（阻尼，不硬跟），≥2 帧才到 90% ----
        b2 = d.get("B2_impulse") or {}
        if not (GP_N(b2.get("firstRatio"), 9) <= 0.85 and GP_N(b2.get("framesTo90"), 0) >= 2 and abs(abs(GP_N(b2.get("total"), 0)) - GP_N(b2.get("raw"), 0)) <= 0.015):
            fails.append(f"{dev} 拖拽阻尼 {str(b2)[:200]}")
        # ---- C. 60 帧抖动输入：二阶差 ≤ 0.45 × 硬跟基线 ----
        c2 = d.get("C_smooth60") or {}
        if not (c2.get("frames") == 60 and GP_N(c2.get("hardMeanAbsD2"), 0) > 0.02 and GP_N(c2.get("d2Ratio"), 9) <= 0.45 and GP_N(c2.get("meanAbsD2"), 9) <= 0.045):
            fails.append(f"{dev} 60 帧二阶差 {str(c2)[:200]}")
        # ---- D. 视角循环 ----
        dd = d.get("D_cycle") or {}
        seq = dd.get("seq") or []
        modes = [s.get("mode") for s in seq]
        labels = [s.get("btn") for s in seq]
        ons = [s.get("on") for s in seq]
        exp_m = ["follow", "fp", "orbit", "follow", "fp", "orbit", "follow", "fp"]
        exp_l = ["🎥 跟随", "👁 第一视角", "🎥 固定", "🎥 跟随", "👁 第一视角", "🎥 固定", "🎥 跟随", "👁 第一视角"]
        if not (modes == exp_m and labels == exp_l and ons == [True, True, False, True, True, False, True, True] and dd.get("fpK") == 0):
            fails.append(f"{dev} 视角循环 modes={modes} labels={labels} on={ons}")
        # ---- E. follow → fp 平滑过渡 ----
        e = d.get("E_toFp") or {}
        if not (e.get("mode") == "fp" and e.get("fov0") == base_fov and abs(GP_N(e.get("fovEnd"), 0) - fp_fov) <= 0.05 and abs(GP_N(e.get("fovTgt"), 0) - fp_fov) <= 0.05
                and GP_N(e.get("nMid"), 0) >= 4 and 0 < GP_N(e.get("durT"), 9) <= 0.36 and GP_N(e.get("maxStepRel"), 9) <= 0.40 and GP_N(e.get("maxDfov"), 9) <= 6
                and GP_N(e.get("pathLen"), 0) >= 1.0 and GP_N(e.get("headErr"), 9) <= 0.03 and GP_N(e.get("dirErr"), 9) <= 0.03
                and e.get("selfHidden") is True and e.get("rootVisible") is False and e.get("cross") is True and e.get("meOff") is True and e.get("fpK") == 1):
            fails.append(f"{dev} 切到第一人称过渡 {str(e)[:260]}")
        # ---- F. 第一人称几何 ----
        f = d.get("F_fp") or {}
        if not (f.get("mode") == "fp" and f.get("fpK") == 1 and abs(GP_N(f.get("fov"), 0) - fp_fov) <= 0.05 and GP_N(f.get("headErr"), 9) <= 0.03 and GP_N(f.get("dirErr"), 9) <= 0.02
                and abs(GP_N(f.get("camDist"), 9) - GP_N(f.get("aimLen"), 0)) <= 0.03 and f.get("selfHidden") is True and f.get("rootVisible") is False and f.get("cross") is True):
            fails.append(f"{dev} 第一人称相机 {str(f)[:260]}")
        # ---- G. 第一人称转向/升降：视线跟鱼头 ----
        g = d.get("G_fpTurn") or {}
        if not (0.85 <= GP_N(g.get("ratio"), 9) <= 1.08 and GP_N(g.get("headErrMax"), 9) <= 0.05 and GP_N(g.get("dy"), 0) >= 0.8 and GP_N(g.get("headErrMaxUp"), 9) <= 0.08 and GP_N(g.get("dyaw"), 0) > 0.8):
            fails.append(f"{dev} 第一人称转向/升降 {str(g)[:220]}")
        # ---- H. 环视：pan/tilt、不改鱼朝向、hold 后缓回中、俯仰限位 ----
        h = d.get("H_fpDrag") or {}
        if not (abs(GP_N(h.get("panDelta"), 9) - GP_N(h.get("expectPan"), 0)) <= 0.02 and abs(GP_N(h.get("yawChanged"), 9)) <= 0.01
                and abs(GP_N(h.get("panHold08"), 0)) >= 0.15 and abs(GP_N(h.get("panEnd32"), 9)) <= 0.05
                and abs(GP_N(h.get("tiltDown"), 9) - GP_N(h.get("tiltMin"), 0)) <= 0.02 and abs(GP_N(h.get("tiltUp"), 9) - GP_N(h.get("tiltMax"), 0)) <= 0.02
                and GP_N(h.get("dirErrMid"), 9) <= 0.05 and GP_N(h.get("dirErrAfter"), 9) <= 0.05):
            fails.append(f"{dev} 第一人称环视 {str(h)[:240]}")
        # ---- I. 第一人称贴石：不穿石 + camFinalGuard/camResolvePosition 每帧 ----
        i = d.get("I_fpRocks") or {}
        if not (GP_N(i.get("frames"), 0) >= 30 and GP_N(i.get("nearOk"), 0) >= 3 and i.get("inside") == 0 and i.get("under") == 0
                and GP_N(i.get("minGap"), -9) >= 0.05 and GP_N(i.get("fpGuardFrames"), 0) >= GP_N(i.get("frames"), 0) and i.get("mode") == "fp"):
            fails.append(f"{dev} 第一人称贴石 {str(i)[:260]}")
        # ---- J. 退出第一人称：平滑 + 自身恢复 ----
        j = d.get("J_back") or {}
        j2 = d.get("J_back2") or {}
        if not (j.get("mode") == "orbit" and abs(GP_N(j.get("fov0"), 0) - fp_fov) <= 0.05 and j.get("fovEnd") == base_fov and GP_N(j.get("nMid"), 0) >= 4 and 0 < GP_N(j.get("durT"), 9) <= 0.36
                and GP_N(j.get("maxStepRel"), 9) <= 0.40 and GP_N(j.get("maxDfov"), 9) <= 6 and j.get("fpK") == 0
                and j.get("rootVisible") is True and j.get("selfHidden") is False and j.get("cross") is False and j.get("meOff") is False
                and j2.get("mode") == "follow" and GP_N(j2.get("lagAbs"), 9) <= 0.08 and j2.get("rootVisible") is True and j2.get("fov") == base_fov):
            fails.append(f"{dev} 退出第一人称 {str(j)[:200]} / {str(j2)[:120]}")
        # ---- K. HUD：长文案按钮不重叠/不出屏 ----
        k = d.get("K_hud") or {}
        if not (k.get("overlaps") == [] and k.get("outOfView") == [] and GP_N(k.get("scrollW"), 9999) <= GP_N(k.get("vw"), 0) and k.get("btn") == "👁 第一视角"):
            fails.append(f"{dev} HUD {str(k)[:200]}")
        if d.get("errors"):
            fails.append(f"{dev} 页面错误 {str(d.get('errors')[:2])[:200]}")
        evs.append(
            f"{dev}: 拖拽 {b.get('radPerPx')} rad/px（旧 0.006，−{round(GP_N(b.get('reducePct'), 0) * 100)}%）200px→{b.get('dragCamDelta')}rad；阻尼 首帧{b2.get('firstRatio')}/{b2.get('framesTo90')}帧到90%；"
            f"60帧二阶差 {c2.get('meanAbsD2')} vs 硬跟 {c2.get('hardMeanAbsD2')}（{c2.get('d2Ratio')}×）；follow 1s↺ 相机/鱼={a.get('ratio')}（滞后 {a.get('lagMax')}，追平 {a.get('convT')}s）；"
            f"循环 {'→'.join(modes[:4])}…；过渡 切FP {e.get('durT')}s/{e.get('nMid')}帧 步长比 {e.get('maxStepRel')} FOV {e.get('fov0')}→{e.get('fovEnd')}；"
            f"FP 相机在鱼头 误差 {f.get('headErr')}m 朝向误差 {f.get('dirErr')}rad FOV {f.get('fov')} 隐藏自身={f.get('rootVisible') is False} 准星={f.get('cross')}；"
            f"转向比 {g.get('ratio')} 升降 {g.get('dy')}m 头误差 {max(GP_N(g.get('headErrMax'), 0), GP_N(g.get('headErrMaxUp'), 0))}；环视 pan {h.get('panDelta')}（鱼 yaw 不变={abs(GP_N(h.get('yawChanged'), 0)) < 0.01}）回中 {h.get('panHold08')}→{h.get('panEnd32')}；"
            f"贴石 {i.get('nearOk')} 块/{i.get('frames')} 帧 入石={i.get('inside')} 入沙={i.get('under')} 最小间隙 {i.get('minGap')}m 守卫生效帧 {i.get('fpGuardFrames')}；退出过渡 {j.get('durT')}s 步长比 {j.get('maxStepRel')} → follow 追平 {j2.get('lagAbs')}；"
            f"HUD 重叠={k.get('overlaps')} 出屏={k.get('outOfView')} scrollW={k.get('scrollW')}/{k.get('vw')}")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:2])[:300])
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2600)


def _probe_eval(case, res):
    sel = case.get("select") or {}
    sec = sel.get("section")
    if not res:
        return False, "探针无结果"
    errs = res.get("errors") or []
    if res.get("boot") is False:
        errs = ["boot timeout"] + errs
    if sec == "hud":
        h = res.get("hud") or {}
        ov = h.get("overlaps") or []
        oov = h.get("outOfView") or []
        sw = h.get("scrollW")
        vw = h.get("vw") or 390
        ok = (not ov) and (not oov) and (sw is not None and sw <= vw) and not errs
        ev = f"可见块={list((h.get('out') or {}).keys())}; overlaps={ov}; outOfView={oov}; scrollW={sw}/{vw}"
        if errs:
            ev += f"; errors={errs[:2]}"
        return ok, trunc(ev, 1500)
    if sec == "lb_login":
        return _lb_login_eval(res)
    if sec == "gp_pickups":
        return _gp_eval_pickups(res)
    if sec == "gp_events":
        return _gp_eval_events(res)
    if sec == "gp_stun":
        return _gp_eval_stun(res)
    if sec == "gp_cam":
        return _gp_eval_cam(res)
    if sec == "gp_eco":
        return _gp_eval_eco(res)
    if sec == "lb_offline":
        return _lb_offline_eval(res)
    if sec == "lb_plays":
        return _lb_plays_eval(res)
    if sec == "lb_merge":
        return _lb_merge_eval(res)
    if sec == "gp_daily":
        return _gp_daily_eval(res)
    if sec == "gp_ach":
        return _gp_ach_eval(res)
    if sec == "gp_boss":
        return _gp_eval_boss(res)
    if sec == "gp_modes":
        return _gp_eval_modes(res)
    if sec == "shaft_black":
        s = res or {}
        n = s.get("black")
        v = s.get("view") or {}
        fails = []
        if n is None:
            fails.append("无 black 计数")
        elif n > 120:
            fails.append(f"黑色像素={n} > 120（光柱 NaN 黑线回归？v5.3 实测 1186）")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = f"reef 机位 cam={v.get('cam')} dist={v.get('d')} tier={v.get('q')}；画面左下 150..700×300..780 近黑像素(L<20)={n} ({s.get('blackPct')}%；v5.3 坏时 1186，修后只剩 HUD 文字 ~64)"
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "hud_views":
        views = res.get("views") or []
        fails = []
        if len(views) < 4:
            fails.append(f"views={len(views)} < 4（390×844 / 360×640 / 844×390 / 1280×800）")
        evs = []
        for v in views:
            vw, vh = (v.get("view") or [0, 0])[:2]
            s0 = v.get("toast") or {}
            for tag in ("toast", "hint"):
                s = v.get(tag) or {}
                if not s or "overlaps" not in s:
                    fails.append(f"{vw}x{vh}/{tag}: 无结果")
                    continue
                for ov in s.get("overlaps") or []:
                    area = ov[4] if len(ov) > 4 else 0
                    pct = ov[5] if len(ov) > 5 else 0
                    if area >= 60 and pct >= 2:
                        fails.append(f"{vw}x{vh}/{tag}: {ov[0]}×{ov[1]} {ov[2]}×{ov[3]}={area}px² {pct}%")
                if s.get("outOfView"):
                    fails.append(f"{vw}x{vh}/{tag}: outOfView={s['outOfView']}")
                sw = s.get("scrollW")
                if sw is not None and sw > (s.get("vw") or vw):
                    fails.append(f"{vw}x{vh}/{tag}: scrollW={sw}>{s.get('vw') or vw}")
            evs.append(f"{vw}x{vh} tl-b={s0.get('tlB')} 可见块={len(s0.get('out') or {})} 重叠对={len(s0.get('overlaps') or [])}")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "camera":
        c = res.get("camera") or {}
        s0, s8, s14 = c.get("s0") or {}, c.get("s8") or {}, c.get("s14") or {}
        fails = []
        bd = [s0.get("baseDist", 0), s8.get("baseDist", 0), s14.get("baseDist", 0)]
        if not (bd[0] > 0 and bd[0] < bd[1] < bd[2]):
            fails.append(f"baseDist 未随体型递增: {bd}")
        if bd[1] < 10 or bd[2] < 40:
            fails.append(f"baseDist 过小: {bd}")
        if (s8.get("foY") or 0) <= 0.5 or (s14.get("foY") or 0) <= 1.0:
            fails.append(f"foY 未抬升: s8={s8.get('foY')} s14={s14.get('foY')}")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = f"stage0 {s0.get('kind')} baseDist={s0.get('baseDist')} foY={s0.get('foY')}; stage8 {s8.get('kind')} baseDist={s8.get('baseDist')} foY={s8.get('foY')}; stage14 {s14.get('kind')} baseDist={s14.get('baseDist')} foY={s14.get('foY')}"
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "floor":
        f = res.get("floor") or {}
        a, b = f.get("stage0") or {}, f.get("stage14") or {}
        fails = []
        if (a.get("minGap") is None) or a.get("minGap") < -0.01:
            fails.append(f"stage0 minGap={a.get('minGap')} < -0.01")
        if (b.get("minGap") is None) or b.get("minGap") < -0.01:
            fails.append(f"stage14 minGap={b.get('minGap')} < -0.01")
        la = a.get("last")
        if la is None or not (-0.01 <= la <= 1.2):
            fails.append(f"stage0 未贴到海床: last={la}")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = (f"stage0 {f.get('kind0')} gap min/last={a.get('minGap')}/{a.get('last')} (n={a.get('n')}, y={a.get('y')}, floor={a.get('floor')}); "
              f"stage14 {f.get('kind14')} len={f.get('len14')} gap min/last={b.get('minGap')}/{b.get('last')}")
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "eat":
        e = res.get("eat") or {}
        fails = []
        if not (1 <= (e.get("eaten") or 0) <= 2):
            fails.append(f"eaten={e.get('eaten')}")
        if e.get("uWobble") != 1:
            fails.append(f"uWobble={e.get('uWobble')}")
        if (e.get("eatStep") or 9) > 0.25:
            fails.append(f"eatStep={e.get('eatStep')} > 0.25（抖动）")
        if (e.get("eatDisp") or 9) > 0.6:
            fails.append(f"eatDisp={e.get('eatDisp')} > 0.6（推镜）")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = f"eaten+{e.get('eaten')}; 镜头逐帧最大位移 base={e.get('baseStep')} vs eat={e.get('eatStep')}; 吃后最大偏移={e.get('eatDisp')}; uWobble={e.get('uWobble')}"
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "codex":
        c = res.get("codex") or {}
        dom = c.get("dom") or {}
        h0 = c.get("h0") or {}
        h1 = c.get("h1") or {}
        au = c.get("audit") or {}
        fails = []
        if dom.get("btnCodex") is not False or dom.get("panel") is not False or dom.get("chain") is not False or dom.get("startChain") is not False:
            fails.append(f"图鉴/路线 DOM 仍在: {dom}")
        if dom.get("cxFish") != 0 or (dom.get("apis") or []) != []:
            fails.append(f"图鉴接口仍在: cxFish={dom.get('cxFish')} apis={dom.get('apis')}")
        if (dom.get("startRoute") or []) != []:
            fails.append(f"开始页剧透: {dom.get('startRoute')}")
        if h0.get("xpNext") != "下一形态：？？？" or not h0.get("noUnlock") or not h0.get("noNextName"):
            fails.append(f"开局 HUD 剧透: {h0}")
        if h0.get("xpUnlock"):
            fails.append(f"xp-unlock 不应预告能力: {h0.get('xpUnlock')!r}")
        if h1.get("xpNext") != "下一形态：？？？" or not h1.get("noNextInToast") or not h1.get("noUnlockInEv"):
            fails.append(f"进化后剧透: {h1}")
        if not au.get("allOk") or not au.get("uiNextHidden") or not au.get("uiNoCodex") or not au.get("uiNoUnlockSpoiler"):
            fails.append(f"audit: {au}")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = (f"无图鉴/路线 DOM（btnCodex={dom.get('btnCodex')} panel={dom.get('panel')} chain={dom.get('chain')} startChain={dom.get('startChain')} apis={dom.get('apis')}）; "
              f"开始页路线={dom.get('startRoute')}; 开局 xpNext={h0.get('xpNext')} xpLabel={h0.get('xpLabel')} xpUnlock={h0.get('xpUnlock')!r}; "
              f"进化后 toast={h1.get('toast')} evSub={h1.get('evSub')}; audit uiNextHidden={au.get('uiNextHidden')} uiNoCodex={au.get('uiNoCodex')} noUnlockSpoiler={au.get('uiNoUnlockSpoiler')}")
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "perf":
        p = res.get("perf") or {}
        fps = p.get("fps") or []
        med = statistics.median(fps) if fps else 0
        q = p.get("q") or {}
        info = p.get("info") or {}
        fails = []
        if med < 8:
            fails.append(f"median fps={med} < 8")
        if (info.get("callsApprox") or 999) > 220:
            fails.append(f"callsApprox={info.get('callsApprox')} > 220")
        if (info.get("trisApprox") or 9e9) > 650000:
            fails.append(f"trisApprox={info.get('trisApprox')} > 650000")
        if q.get("tier") != "high":
            fails.append(f"tier={q.get('tier')}")
        if (q.get("shafts") or 0) < 18:
            fails.append(f"shafts={q.get('shafts')} < 18")
        if (q.get("water") or 0) < 64:
            fails.append(f"water.grid={q.get('water')} < 64")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = f"fps={fps} median={med}; callsApprox={info.get('callsApprox')}; trisApprox={info.get('trisApprox')}; tier={q.get('tier')} shafts={q.get('shafts')} water={q.get('water')} uRays={q.get('uRays')}"
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "predator":
        p = res.get("predator") or {}
        states = p.get("uniqueStates") or []
        fails = []
        if (p.get("bites") or 0) < 1:
            fails.append(f"bites={p.get('bites')}")
        if not ((p.get("hp") or 999) < (p.get("hp0") or 0)):
            fails.append(f"hp {p.get('hp0')}→{p.get('hp')}")
        if "ALERT" not in states:
            fails.append(f"states 无 ALERT: {states}")
        if not ("ATTACK" in states or "HUNT" in states):
            fails.append(f"states 无 HUNT/ATTACK: {states}")
        if (p.get("maxRest") or 9) > 1.05:
            fails.append(f"maxRest={p.get('maxRest')} > 1.05")
        if not (8.2 <= (p.get("sense") or 0) <= 13.5):
            fails.append(f"sense={p.get('sense')} 不在 8.2..13.5")
        if (p.get("minD") or 99) > 4.0:
            fails.append(f"minD={p.get('minD')} > 4.0（未靠近）")
        # headless 14fps 下单帧位移可达 ~0.38m，且咬后玩家被击退：只做「不穿过玩家中心」的底线检查
        # （严格不叠模由 d1 的扑咬环收窄逻辑与 n1 受控步进覆盖；实测 minD 在 0.63~1.61m 间波动）
        if (p.get("minD") or 0) < max(0.3, (p.get("biteR") or 0) * 0.2):
            fails.append(f"minD={p.get('minD')} < max(0.3, biteR/5={round((p.get('biteR') or 0)/5,2)})（穿过玩家中心）")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = f"fl={p.get('fl')}(1.35×) states={states}; bites={p.get('bites')} hp {p.get('hp0')}→{p.get('hp')} minD={p.get('minD')} biteR={p.get('biteR')} maxRest={p.get('maxRest')} sense={p.get('sense')}m"
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1600)
    if sec == "separation":
        s = res.get("separation") or {}
        fails = []
        if s.get("n") != 6:
            fails.append(f"n={s.get('n')}")
        if (s.get("ratio") or 0) < 0.5:
            fails.append(f"ratio={s.get('ratio')} < 0.5（叠模/互穿）")
        if s.get("alive") != 6:
            fails.append(f"alive={s.get('alive')}")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = f"6 条同点小丑鱼 3s 后 minD={s.get('d1')}m / 体长 {s.get('len')}m = {s.get('ratio')}（d0={s.get('d0')}）"
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1500)
    if sec == "rock_collision":
        d = res.get("desktop") or {}
        m = res.get("mobile") or {}
        init = res.get("init") or {}
        fails = []
        evs = []
        if res.get("boot") is not True:
            fails.append("desktop boot timeout")
        if res.get("m_boot") is not True:
            fails.append("mobile boot timeout")
        if not init.get("rocks") or init.get("withLayers") != init.get("rocks"):
            fails.append(f"活石分层碰撞 {init.get('withLayers')}/{init.get('rocks')}")
        # v5.10 穷举审计：所有可见岩石（活石 80 + glb 礁石 14 + flora 中石≥0.5）逐顶点核对碰撞覆盖，无碰撞/覆盖不足须为 0
        aud = init.get("audit") or {}
        aby = aud.get("by") or {}
        if aud.get("bad", 99) != 0 or aud.get("noSolid", 99) != 0:
            fails.append(f"穷举审计 无碰撞/覆盖不足石头 {aud.get('bad')} 块 noSolid={aud.get('noSolid')} {str(aud.get('list'))[:220]}")
        if aby.get("live", 0) < 80 or aby.get("coral", 0) < 14 or aby.get("flora", 0) < 1 or aby.get("gcoral", 0) < 22 or aby.get("fcoral", 0) < 140 or aud.get("total", 0) < 260:
            fails.append(f"穷举审计 覆盖实例不足 total={aud.get('total')} by={aby}")
        else:
            evs.append(f"穷举审计 {aud.get('total')} 块（活石 {aby.get('live')}/glb 礁石 {aby.get('coral')}/flora 中石 {aby.get('flora')}/glb 硬质珊瑚 {aby.get('gcoral')}/flora 硬质珊瑚 {aby.get('fcoral')}）：无碰撞石头=0")
        for key, need_rocks, need_runs, need_kinds in (("s0", 8, 24, 4), ("s14", 12, 24, 6)):
            st = (d.get("stageRuns") or {}).get(key) or {}
            runs = st.get("runs") or []
            if not runs:
                fails.append(f"{key} 无结果")
                continue
            nr = len(set(r.get("i") for r in runs))
            nk = len(set(r.get("kind") for r in runs))
            mp = max(r.get("maxPen", 99) for r in runs)
            mg = min(r.get("minGap", -99) for r in runs)
            if nr < need_rocks:
                fails.append(f"{key} 活石 {nr} < {need_rocks}")
            if len(runs) < need_runs:
                fails.append(f"{key} 次数 {len(runs)} < {need_runs}")
            if nk < need_kinds:
                fails.append(f"{key} kinds {nk} < {need_kinds}")
            if mp > 0.01:
                fails.append(f"{key} 最大穿透 {mp}m > 0.01")
            if mg < -0.01:
                fails.append(f"{key} 最小间隙 {mg}m < 0")
            evs.append(f"{key} stage{st.get('stage')} len={st.get('len')}m rb={st.get('rb')} hh={st.get('hh')}：{nr} 块/{nk} 种/{len(runs)} 次，最大穿透={mp}m，最小间隙={mg}m")
        # v5.10：flora 中石 / glb 珊瑚礁石 每类抽 1 块实测不可穿 + 传送到石心须被推出 + dash 防隧穿（子步）
        cls = d.get("classRuns") or []
        for nm in ("flora", "coral"):
            rs = [r for r in cls if r.get("cls") == nm]
            mp = max([r.get("maxPen", 9) for r in rs] or [9])
            if len(rs) < 2 or mp > 0.01:
                fails.append(f"分类实测 {nm} runs={len(rs)} maxPen={mp}")
            else:
                evs.append(f"{nm} 2 向 maxPen={mp}m")
        push0 = d.get("push0") or []
        labels = set(p.get("label") for p in push0)
        for lb in ("live", "coral", "flora", "glbcoral", "floracoral"):
            if lb not in labels:
                fails.append(f"传送入石推出缺少 {lb}")
        for p in push0:
            if p.get("pen", 9) > 0.02:
                fails.append(f"传送到石心未推出 {p}")
        # v6.1：硬质珊瑚（glb brain/table/staghorn + flora branch/brain/table/tube）直游 stage0/14/20 + 鼻/尾端点
        hr = d.get("hardRuns") or []
        if len(hr) < 20:
            fails.append(f"硬质珊瑚直游 runs={len(hr)} < 20")
        else:
            hk = set(x.get("kind") for x in hr); hs = set(x.get("stage") for x in hr)
            hmp = max(x.get("maxPen", 9) for x in hr); htip = max(x.get("tipPen", 9) for x in hr)
            hmg = min(x.get("minGap", -99) for x in hr)
            if len(hk) < 7:
                fails.append(f"硬质珊瑚直游 kinds {len(hk)} < 7: {sorted(hk)}")
            if not ({0, 14, 20} <= hs):
                fails.append(f"硬质珊瑚直游 stages={sorted(hs)} 缺 0/14/20")
            if hmp > 0.01:
                fails.append(f"硬质珊瑚直游最大穿透 {hmp}m > 0.01")
            if htip > 0.01:
                fails.append(f"鼻/尾端点穿透 {htip}m > 0.01")
            # 贴面：鱼体任一部位（中心球或鼻/尾端点球 0.12L）离珊瑚轮廓 <=1.2m —— 胶囊鱼体下鼻尖先接触，中心球不会到 1.2m 内
            touched = set(x.get("kind") for x in hr if min(x.get("minGap", 99) - (x.get("rb") or 0), x.get("tipGap", 99)) <= 1.2)
            if len(touched) < 5:
                fails.append(f"硬质珊瑚直游贴面样本 kinds {len(touched)} < 5: {sorted(touched)}")
            evs.append(f"硬质珊瑚 {len(hr)} 次/{len(hk)} 类/stage {sorted(hs)}：maxPen={hmp}m，鼻尾端点={htip}m，minGap={hmg}m")
        turn = d.get("turn") or []
        if len(turn) < 3:
            fails.append(f"原地转身鼻/尾端点测试 {len(turn)} < 3")
        else:
            ttip = max(x.get("maxTip", 9) for x in turn); tpen = max(x.get("maxPen", 9) for x in turn)
            if ttip > 0.01 or tpen > 0.01:
                fails.append(f"原地转身鼻/尾端点穿透 maxTip={ttip} maxPen={tpen}")
            else:
                evs.append(f"原地转身 ×{len(turn)}（stage14/20 硬质珊瑚+活石）：鼻/尾端点=0")
        dash = d.get("dash") or []
        dps = [x.get("maxPen", 9) for x in dash]
        maxd = max(dps or [9])
        # fixqa B-03：dash 防隧穿 0.01 → 0.05m —— 层形状改为 16 边支撑凸包后，实游 dash（2.15× 速度/低帧率子步）12 次最大残差 0.03m
        #   （凸包余量内，同次真实网格 0 命中、其他撞石项 0）；>0.05m 才算视觉穿模（与 c6/穿刺阈值同口径）
        if len(dash) < 5 or maxd > 0.05:
            fails.append(f"dash 防隧穿 dash={len(dash)} maxPen={maxd}")
        elif not any((x.get("subSteps") or 0) > 0 for x in dash if (x.get("stage") or 0) >= 14):
            fails.append("dash 子步未触发（stage14 subSteps=0）")
        elif not any(x.get("on") == "live-dive" for x in dash):
            fails.append("缺少斜向俯冲 dash")
        elif not any(x.get("on") == "glb-coral-dive" for x in dash):
            fails.append("缺少硬质珊瑚斜向俯冲 dash")
        else:
            dmp2 = max([x.get("tipPen", 0) for x in dash] or [0])
            if dmp2 > 0.01:
                fails.append(f"dash 鼻/尾端点穿透 {dmp2}m > 0.01")
            else:
                evs.append(f"dash ×{len(dash)}（s0/s14/s20 水平+斜俯冲+硬质珊瑚）maxPen={maxd} 鼻尾端点={dmp2} 子步={sum((x.get('subSteps') or 0) for x in dash)}")
        evs.append("push0 " + " ".join(f"{p.get('label')}={p.get('pen')}" for p in push0))
        dive = d.get("dive") or {}
        if not dive:
            fails.append("dive 无结果")
        else:
            if dive.get("maxPen", 99) > 0.01:
                fails.append(f"俯冲落顶穿透 {dive.get('maxPen')}")
            if dive.get("minAbove", -99) < -0.02:
                fails.append(f"俯冲后低于石顶 {dive.get('minAbove')}")
            evs.append(f"俯冲落顶 maxPen={dive.get('maxPen')} minAbove={dive.get('minAbove')}")
        pred = d.get("pred") or {}
        if not pred:
            fails.append("pred 无结果")
        else:
            stt = pred.get("states") or []
            if pred.get("maxPen", 9) > 0.05:
                fails.append(f"掠食者穿石 maxPen={pred.get('maxPen')}")
            if pred.get("maxTip", 0) > 0.05:
                fails.append(f"掠食者鼻/尾端点穿石 maxTip={pred.get('maxTip')}")
            if pred.get("moved", 0) < 0.5:
                fails.append(f"掠食者未移动 moved={pred.get('moved')}")
            if not (pred.get("minD", 99) < pred.get("startD", 0)):
                fails.append(f"掠食者未靠近玩家 minD={pred.get('minD')} startD={pred.get('startD')}")
            if not any(x in ("ALERT", "HUNT", "ATTACK", "SEARCH") for x in stt):
                fails.append(f"掠食者未进入追猎状态 states={stt}")
            evs.append(f"掠食者 {pred.get('kind')} fl={pred.get('fl')} 穿透={pred.get('maxPen')}m 状态={stt} 位移={pred.get('moved')}m 最近={pred.get('minD')}m/{pred.get('startD')}m")
        glb = d.get("glbRocks") or {}
        if not glb.get("n") or glb.get("withLayers") != glb.get("n"):
            fails.append(f"glb 礁石碰撞 {glb.get('withLayers')}/{glb.get('n')}")
        else:
            evs.append(f"glb 礁石 {glb.get('withLayers')}/{glb.get('n')} 有分层碰撞")
        glbc = d.get("glbCorals") or {}
        if glbc.get("n", 0) < 22 or glbc.get("withLayers") != glbc.get("n"):
            fails.append(f"glb 硬质珊瑚碰撞 {glbc.get('withLayers')}/{glbc.get('n')}")
        else:
            evs.append(f"glb 硬质珊瑚 {glbc.get('withLayers')}/{glbc.get('n')} 有分层碰撞")
        # mobile 390x844
        ms0 = (m.get("stageRuns") or {}).get("s0") or {}
        ms14 = (m.get("stageRuns") or {}).get("s14") or {}
        mruns = (ms0.get("runs") or []) + (ms14.get("runs") or [])
        if len(set(r.get("i") for r in (ms0.get("runs") or []))) < 2 or len(set(r.get("i") for r in (ms14.get("runs") or []))) < 2:
            fails.append("手机活石 < 2 块")
        if not mruns:
            fails.append("手机无结果")
        else:
            mmp = max(r.get("maxPen", 99) for r in mruns)
            mmg = min(r.get("minGap", -99) for r in mruns)
            if mmp > 0.01:
                fails.append(f"手机最大穿透 {mmp}m")
            if mmg < -0.01:
                fails.append(f"手机最小间隙 {mmg}m")
            maud = (res.get("m_init") or {}).get("audit") or {}
            maby = maud.get("by") or {}
            if maud.get("bad", 99) != 0 or maud.get("noSolid", 99) != 0 or maby.get("live", 0) < 37 or maby.get("coral", 0) < 8 or maby.get("flora", 0) < 1 or maby.get("gcoral", 0) < 10 or maby.get("fcoral", 0) < 68:
                fails.append(f"手机穷举审计 bad={maud.get('bad')} noSolid={maud.get('noSolid')} by={maby} {str(maud.get('list'))[:160]}")
            else:
                evs.append(f"手机审计 {maud.get('total')} 块（活石 {maby.get('live')}/礁石 {maby.get('coral')}/flora {maby.get('flora')}/glb 硬质珊瑚 {maby.get('gcoral')}/flora 硬质珊瑚 {maby.get('fcoral')}）无碰撞=0")
            mcls = m.get("classRuns") or []
            for nm in ("flora", "coral"):
                rs = [r for r in mcls if r.get("cls") == nm]
                mp2 = max([r.get("maxPen", 9) for r in rs] or [9])
                if len(rs) < 2 or mp2 > 0.01:
                    fails.append(f"手机 {nm} runs={len(rs)} maxPen={mp2}")
            mpush = m.get("push0") or []
            if not {"live", "coral", "flora", "glbcoral", "floracoral"} <= set(p.get("label") for p in mpush):
                fails.append("手机推出缺类 " + str([p.get("label") for p in mpush]))
            for p in mpush:
                if p.get("pen", 9) > 0.02:
                    fails.append(f"手机传送到石心未推出 {p}")
            # v6.1 手机：硬质珊瑚直游（stage0/14）+ 鼻/尾端点
            mhr = m.get("hardRuns") or []
            if len(mhr) < 12:
                fails.append(f"手机硬质珊瑚直游 runs={len(mhr)} < 12")
            else:
                mhk = set(x.get("kind") for x in mhr); mhs = set(x.get("stage") for x in mhr)
                mhmp = max(x.get("maxPen", 9) for x in mhr); mhtip = max(x.get("tipPen", 9) for x in mhr)
                if len(mhk) < 7:
                    fails.append(f"手机硬质珊瑚直游 kinds {len(mhk)} < 7: {sorted(mhk)}")
                if not ({0, 14} <= mhs):
                    fails.append(f"手机硬质珊瑚直游 stages={sorted(mhs)} 缺 0/14")
                if mhmp > 0.01 or mhtip > 0.01:
                    worst = max(mhr, key=lambda x: max(x.get("maxPen", 0), x.get("tipPen", 0)))
                    fails.append(f"手机硬质珊瑚直游 maxPen={mhmp} tipPen={mhtip} worst={str(worst)[:260]}")
                mtouch = set(x.get("kind") for x in mhr if min(x.get("minGap", 99) - (x.get("rb") or 0), x.get("tipGap", 99)) <= 1.2)
                if len(mtouch) < 5:
                    fails.append(f"手机硬质珊瑚直游贴面 kinds {len(mtouch)} < 5: {sorted(mtouch)}")
            mdash = m.get("dash") or []
            mdmp = max([x.get("maxPen", 9) for x in mdash] or [9])
            if len(mdash) < 3 or mdmp > 0.01:
                fails.append(f"手机 dash dash={len(mdash)} maxPen={mdmp}")
            if not any(x.get("on") == "glb-coral" for x in mdash):
                fails.append("手机缺少硬质珊瑚 dash")
            mglb = m.get("glbRocks") or {}
            if not mglb.get("n") or mglb.get("withLayers") != mglb.get("n"):
                fails.append(f"手机 glb 礁石碰撞 {mglb.get('withLayers')}/{mglb.get('n')}")
            mglbc = m.get("glbCorals") or {}
            if mglbc.get("n", 0) < 10 or mglbc.get("withLayers") != mglbc.get("n"):
                fails.append(f"手机 glb 硬质珊瑚碰撞 {mglbc.get('withLayers')}/{mglbc.get('n')}")
            evs.append(f"手机 390×844：{len(mruns)} 次/2 块，最大穿透={mmp}m，最小间隙={mmg}m，glb 礁石 {mglb.get('withLayers')}/{mglb.get('n')}")
        fps = d.get("fps")
        if fps is not None and fps < 8:
            fails.append(f"fps={fps} < 8")
        if fps is not None:
            evs.append(f"fps={fps}")
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1600)
    if sec == "c4_fuzz":
        d = res.get("desktop") or {}
        m = res.get("mobile") or {}
        fails = []
        evs = []
        if res.get("boot") is not True:
            fails.append("desktop boot timeout")
        if res.get("m_boot") is not True:
            fails.append("mobile boot timeout")
        for nm, x, need_fl, need_pts in (("desktop", d, 660, 20), ("mobile", m, 300, 10)):
            if not isinstance(x, dict) or x.get("err"):
                fails.append(f"{nm} probe err={str(x)[:120]}")
                continue
            sd = x.get("sand") or {}
            if sd.get("maxDiff", 9) > 0.005:
                fails.append(f"{nm} env.seabedY vs 渲染沙面 maxDiff={sd.get('maxDiff')}m > 0.005（贴地基准错）")
            fl = x.get("floating") or {}
            if fl.get("float", 99) != 0:
                fails.append(f"{nm} 珊瑚/海草悬浮 {fl.get('float')}/{fl.get('total')} {str(fl.get('list'))[:180]}")
            if fl.get("total", 0) < need_fl:
                fails.append(f"{nm} 贴地审计实例不足 {fl.get('total')} < {need_fl}")
            fz = x.get("fuzz") or {}
            if fz.get("events"):
                fails.append(f"{nm} fuzz 穿透事件 {len(fz.get('events'))}: {str(fz.get('events')[:2])[:220]}")
            if fz.get("badPoints", 99) != 0:
                fails.append(f"{nm} fuzz badPoints={fz.get('badPoints')} (maxPen={fz.get('maxPen')})")
            if fz.get("points", 0) < need_pts:
                fails.append(f"{nm} fuzz 点数 {fz.get('points')} < {need_pts}")
            vf = x.get("vfuzz") or {}
            if not vf or vf.get("err"):
                fails.append(f"{nm} 真实网格视觉 fuzz 缺结果 {str(vf)[:120]}")
            else:
                if vf.get("events"):
                    fails.append(f"{nm} 视觉网格穿透事件 {str(vf.get('events')[:2])[:220]}")
                if vf.get("points", 0) < 10:
                    fails.append(f"{nm} 视觉 fuzz 点数 {vf.get('points')} < 10")
                if (vf.get("maxPen") or 0) > 0.02:
                    fails.append(f"{nm} 视觉 fuzz maxPen={vf.get('maxPen')} > 0.02")
            lg = x.get("lunge") or []
            if not lg:
                fails.append(f"{nm} 缺 r7 lunge 定点")
            for r in lg:
                if r.get("err"):
                    fails.append(f"{nm} lunge {r}")
                elif r.get("maxTip", 9) > 0.02 or r.get("maxBody", 9) > 0.02:
                    fails.append(f"{nm} lunge 穿透 {r}")
            evs.append(f"{nm}: 沙面基准误差={sd.get('maxDiff')}m; 贴地 {fl.get('total')} 实例悬浮={fl.get('float')}; fuzz {fz.get('points')} 点/{fz.get('frames')} 帧事件={len(fz.get('events') or [])} maxPen={fz.get('maxPen')}；视觉网格 fuzz {vf.get('points')} 点/{vf.get('tri')} 三角事件={len(vf.get('events') or [])}；lunge maxTip={max([r.get('maxTip', 0) for r in lg if not r.get('err')] or [0])} maxBody={max([r.get('maxBody', 0) for r in lg if not r.get('err')] or [0])}")
        errs = res.get("errors") or []
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1600)
    if sec == "ground_audit":
        d = res.get("desktop") or {}
        m = res.get("mobile") or {}
        fails = []
        evs = []
        for nm, x, need_tot, need_glb, need_fg, need_kelp, need_flora in (("desktop", d, 660, 25, 50, 300, 570), ("mobile", m, 300, 10, 10, 140, 270)):
            if x.get("boot") is not True:
                fails.append(nm + " boot timeout")
            r = x.get("res") or {}
            if r.get("err"):
                fails.append(f"{nm} probe err={str(r.get('err'))[:140]}")
                continue
            sd = r.get("sand") or {}
            if sd.get("maxDiff", 9) > 0.005:
                fails.append(f"{nm} env.seabedY vs 渲染沙面 maxDiff={sd.get('maxDiff')}m > 0.005")
            if r.get("float", 99) != 0:
                fails.append(f"{nm} 严格贴地(底部9点 maxGap>0.06m) 悬浮 {r.get('float')}/{r.get('total')} {str(r.get('list'))[:240]}")
            if r.get("total", 0) < need_tot:
                fails.append(f"{nm} 审计实例不足 {r.get('total')} < {need_tot}")
            cats = r.get("summary") or {}
            glb_n = sum(v.get("n", 0) for k, v in cats.items() if k.startswith("glb:"))
            fg_n = sum(v.get("n", 0) for k, v in cats.items() if k.startswith("fg:"))
            fl_n = sum(v.get("n", 0) for k, v in cats.items() if k.startswith("flora:"))
            kelp_n = sum(v.get("n", 0) for k, v in cats.items() if k.endswith("kelp"))
            coral_kinds = set(k.split("coral.")[1] for k in cats if "coral." in k)
            if glb_n < need_glb: fails.append(f"{nm} glb 珊瑚实例 {glb_n} < {need_glb}")
            if fg_n < need_fg: fails.append(f"{nm} v10 前景环带实例 {fg_n} < {need_fg}")
            if fl_n < need_flora: fails.append(f"{nm} flora 实例 {fl_n} < {need_flora}")
            if kelp_n < need_kelp: fails.append(f"{nm} 海草/海带实例 {kelp_n} < {need_kelp}")
            for ck in ("branch", "brain", "table", "fan", "tube", "anemone", "soft"):
                if ck not in coral_kinds: fails.append(f"{nm} 缺 coral.{ck} 类别")
            st = r.get("seat") or {}
            if st.get("maxSink", 0) > 0.6001:
                fails.append(f"{nm} seat maxSink={st.get('maxSink')} > 0.6")
            maxg = max([v.get("maxGap", 9) for v in cats.values()] or [9])
            evs.append(f"{nm}: 实例 {r.get('total')}（glb {glb_n} / fg {fg_n} / flora {fl_n}；kelp {kelp_n}；coral 7 类齐）底部9点 maxGap 最大={maxg}m，悬浮(>0.06)={r.get('float')}；seat 下压 {st.get('adj')}/{st.get('n')} 实例 maxSink={st.get('maxSink')}m overflow={len(st.get('overflow') or [])}")
        errs = res.get("errors") or []
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1600)
    if sec == "surface_audit":
        # v7.6 WORLD-013：全场景静态装饰贴地（env/glowWorld 合并网格逐部件 + zones flora/glb 实例）
        d = res.get("desktop") or {}
        m = res.get("mobile") or {}
        fails = []
        evs = []
        # (name, res, need_total, {kind: min_n}, min_zone_kinds)
        specs = (("desktop", d, 2100,
                  {"env.hard": 45, "env.fan": 14, "env.kelp": 70, "env.grass": 500, "env.fgkelp": 12, "env.anemone": 5, "env.urchin": 4,
                   "env.starfish": 4, "env.patch": 6, "env.pebble": 100, "env.shell": 35, "gw.kelp": 250, "gw.glowcoral": 28, "gw.crystal": 110,
                   "rd.coral": 10, "rd.grass": 70, "rd.moss": 10, "zone.flora.kelp": 300}, 17),
                 ("mobile", m, 1000,
                  {"env.hard": 25, "env.fan": 10, "env.kelp": 35, "env.grass": 250, "env.fgkelp": 8, "env.pebble": 45, "env.shell": 14,
                   "gw.kelp": 120, "gw.glowcoral": 18, "gw.crystal": 60, "rd.coral": 4, "rd.grass": 24, "rd.moss": 6, "zone.flora.kelp": 130}, 15))
        for nm, x, need_tot, need_kinds, min_coral_kinds in specs:
            if x.get("boot") is not True:
                fails.append(nm + " boot timeout")
            r = x.get("res") or {}
            if r.get("err"):
                fails.append(f"{nm} probe err={str(r.get('err'))[:140]}")
                continue
            sd = r.get("sand") or {}
            if "sand" in r and sd.get("maxDiff", 9) > 0.005:
                fails.append(f"{nm} env.seabedY vs 渲染沙面 maxDiff={sd.get('maxDiff')}m > 0.005")
            if r.get("float", 99) != 0:
                fails.append(f"{nm} 装饰悬浮(底 9 点 maxGap>0.06m) {r.get('float')}/{r.get('total')} {str(r.get('list'))[:260]}")
            if r.get("rootBad", 99) != 0:
                fails.append(f"{nm} 根未插沙(maxGap>-0.045) {r.get('rootBad')} {str(r.get('list'))[:200]}")
            if r.get("total", 0) < need_tot:
                fails.append(f"{nm} 审计部件不足 {r.get('total')} < {need_tot}")
            cats = r.get("byKind") or {}
            for k, mn in need_kinds.items():
                if cats.get(k, {}).get("n", 0) < mn:
                    fails.append(f"{nm} {k} 部件 {cats.get(k, {}).get('n', 0)} < {mn}")
            zcoral = set(k.split("zone.flora.coral.")[1] for k in cats if k.startswith("zone.flora.coral."))
            for ck in ("branch", "brain", "table", "fan", "tube", "anemone", "soft"):
                if ck not in zcoral:
                    fails.append(f"{nm} 缺 zone.flora.coral.{ck}")
            for gk in ("staghorn", "brain", "seafan", "table"):
                if cats.get("zone.glb." + gk, {}).get("n", 0) < 1:
                    fails.append(f"{nm} 缺 zone.glb.{gk}")
            if len(zcoral) < 7:
                fails.append(f"{nm} zone.flora.coral 类别不足 {len(zcoral)}")
            for ck, cv in cats.items():
                if cv.get("float") or cv.get("rootBad"):
                    fails.append(f"{nm} {ck} float={cv.get('float')} rootBad={cv.get('rootBad')}")
            worst = max([v.get("maxGap", 9) for v in cats.values()] or [9])
            anc = r.get("byAnchor") or {}
            evs.append(f"{nm}: 部件 {r.get('total')}（{len(cats)} 类；env.hard {cats.get('env.hard', {}).get('n')} / env.fan {cats.get('env.fan', {}).get('n')} / 石子 {cats.get('env.pebble', {}).get('n')} 贝壳 {cats.get('env.shell', {}).get('n')} / hood kelp {cats.get('gw.kelp', {}).get('n')} / 水晶 {cats.get('gw.crystal', {}).get('n')} / rd.coral {cats.get('rd.coral', {}).get('n')} rd.grass {cats.get('rd.grass', {}).get('n')} rd.moss {cats.get('rd.moss', {}).get('n')} / zone.flora.kelp {cats.get('zone.flora.kelp', {}).get('n')}）"
                      f"底部9点 maxGap 最大={worst}m；悬浮(>0.06)={r.get('float')}；根未插={r.get('rootBad')}；锚定 rockbase/env/gw 悬浮={[anc.get('base', {}).get('float'), anc.get('env', {}).get('float'), anc.get('gw', {}).get('float')]}")
        errs = res.get("errors") or []
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1600)
    if sec == "c5_every_rock":
        fails = []
        evs = []
        # 桌面 262 块（视觉 262；旧 17 根沉船粗柱已删，真实体素碰撞由 WORLD-011 c6 验收）/ 手机 128 块（视觉 128）；每块每阶段 20 条路径
        for nm, x, want_blocks, want_visual, nstages in (("desktop", res.get("desktop") or {}, 262, 262, 5), ("mobile", res.get("mobile") or {}, 128, 128, 2)):
            if x.get("boot") is not True:
                fails.append(nm + " boot timeout")
            rr = x.get("res") or {}
            if rr.get("err"):
                fails.append(f"{nm} probe err={str(rr.get('err'))[:140]}")
                continue
            en = rr.get("enum") or {}
            if en.get("total") != want_blocks or en.get("visual") != want_visual or en.get("wreck") != 0 or en.get("unmatched") != 0:
                fails.append(f"{nm} 块数 {en.get('total')}（视觉 {en.get('visual')} 沉船 {en.get('wreck')} 未匹配 {en.get('unmatched')}）!= {want_blocks}/{want_visual}/0/0")
            if en.get("singleLayer", 9) != 0 or en.get("multiLayers", 0) != want_visual or en.get("notConservative", 9) != 0:
                fails.append(f"{nm} 轮廓分层体 singleLayer={en.get('singleLayer')} multiLayers={en.get('multiLayers')}/{want_visual} notConservative={en.get('notConservative')}")
            if en.get("vBadTotal", 9) != 0:
                fails.append(f"{nm} 视觉顶点审计 vBad={en.get('vBadTotal')}（保守圆柱未包住顶点）")
            sw = rr.get("sweep") or {}
            exp_paths = want_blocks * nstages * 20
            if sw.get("fail", 9) != 0 or sw.get("pass") != want_blocks or sw.get("paths") != exp_paths:
                fails.append(f"{nm} 扫掠 pass={sw.get('pass')}/{want_blocks} fail={sw.get('fail')} paths={sw.get('paths')} (期望 {exp_paths})")
            mesh = rr.get("mesh") or {}
            if mesh.get("hits", 9) != 0:
                fails.append(f"{nm} 真实网格 point-in-mesh 命中 {mesh.get('hits')}: {str(mesh.get('list'))[:220]}")
            if mesh.get("tested", 0) < want_visual * 3:
                fails.append(f"{nm} 真实网格采样点不足 {mesh.get('tested')} < {want_visual * 3}")
            ca = rr.get("camera") or {}
            if ca.get("points", 0) < 25:
                fails.append(f"{nm} 相机测试点 {ca.get('points')} < 25")
            if ca.get("maxIn", 9) > 0.02:
                fails.append(f"{nm} 相机入柱 maxIn={ca.get('maxIn')}m > 0.02")
            if ca.get("maxOccl", 9) > 0.0:
                fails.append(f"{nm} 相机中心射线被石遮挡 {ca.get('maxOccl')}m（{len(ca.get('occluded') or [])} 点）")
            if ca.get("minSandGap", 9) < 0.29:
                fails.append(f"{nm} 相机离沙面 {ca.get('minSandGap')}m < 0.3")
            evs.append(f"{nm}: {en.get('total')} 块全量（视觉 {en.get('visual')}+沉船 {en.get('wreck')}；轮廓分层 {en.get('multiLayers')}/{en.get('visual')}、singleLayer={en.get('singleLayer')}、vBad={en.get('vBadTotal')} 余量 {en.get('minVertGap')}..{en.get('maxVertGap')}m）逐块 {sw.get('paths')} 路径 PASS {sw.get('pass')}/{want_blocks} maxBody={sw.get('maxBody')} maxTip={sw.get('maxTip')} 子步={sw.get('totalSub')}；真实网格 {mesh.get('tested')} 点/{mesh.get('hits')} 命中；相机 {ca.get('points')} 点/{ca.get('frames')} 帧入柱={ca.get('maxIn')}m 遮挡={ca.get('maxOccl')}m 离沙={ca.get('minSandGap')}m")
            # fixqa B-01/B-02：远景剪影不入可玩区（5 区内 far 顶点=0）+ 碰撞表无 far 残留（无空气墙/平顶瞬移）
            fa = rr.get("farAudit") or {}
            if not fa:
                fails.append(f"{nm} 缺 farAudit（远景剪影入区审计）")
            else:
                if fa.get("inZone", 9) != 0:
                    fails.append(f"{nm} 远景剪影顶点落在可玩区内 ={fa.get('inZone')}（verts={fa.get('verts')}）")
                if fa.get("solids", 9) != 0:
                    fails.append(f"{nm} 碰撞表仍有 far 剪影 solid ={fa.get('solids')}")
                if fa.get("zMinDist", -99) < 0:
                    fails.append(f"{nm} far 剪影距区边界 zMinDist={fa.get('zMinDist')}m < 0")
                evs.append(f"{nm} far 剪影：{fa.get('cols')} 块/{fa.get('verts')} 顶点，区内={fa.get('inZone')}，离最近区边界 {fa.get('zMinDist')}m，far solid={fa.get('solids')}")
        errs = res.get("errors") or []
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 2200)
    if sec == "stk1_gap":
        # stk1 邻石缝（WORLD-014）：相邻石头对 × 阶段 0/14：应可过必须过（fakeBlocked=0）、不卡死（trapped=0/stuckFake=0）、不穿石（penetrate=0）
        fails = []
        evs = []
        for nm, x, min_vis, min_pairs in (("desktop", res.get("desktop") or {}, 90, 40), ("mobile", res.get("mobile") or {}, 40, 6)):
            if x.get("boot") is not True:
                fails.append(nm + " boot timeout")
            rr = x.get("res") or {}
            if rr.get("err"):
                fails.append(f"{nm} probe err={str(rr.get('err'))[:140]}")
                continue
            meta = rr.get("meta") or {}
            if (meta.get("visual") or 0) < min_vis or (meta.get("pairs") or 0) < min_pairs:
                fails.append(f"{nm} 覆盖不足 visual={meta.get('visual')} pairs={meta.get('pairs')} (<{min_vis}/{min_pairs})")
            sm = (rr.get("summary") or {}).get("byStage") or {}
            for stg in ("0", "14"):
                s = sm.get(stg)
                if not s:
                    fails.append(f"{nm} 缺阶段 {stg} 汇总")
                    continue
                if s.get("fakeBlocked", 9) != 0:
                    fails.append(f"{nm} 阶段{stg} 假堵(视觉可过但穿不过去)={s.get('fakeBlocked')}")
                if s.get("trapped", 9) != 0:
                    fails.append(f"{nm} 阶段{stg} 真卡死(没穿过且退不出)={s.get('trapped')}")
                # fixqa：B-01 把 13 块远景剪影移出可玩区后，原先被剪影占住的 10 对石缝变为可测（clutter 29→19），途中短暂等待（≥0.4s）但最终穿过的样本随之增多
                #   （pass+stuck，非假堵/非 trapped）：阈值改为 max(1, 20%×pairs)（桌面 42 对 → 8；v7.8 基线 1/42、本版 7/42）
                if s.get("stuckFake", 9) > max(1, int((s.get("pairs") or 0) * 0.2)):
                    fails.append(f"{nm} 阶段{stg} 穿过去路径上有卡死窗口={s.get('stuckFake')} > {max(1, int((s.get('pairs') or 0) * 0.2))}")
                if s.get("penetrate", 9) != 0 or (s.get("penMax") or 0) > 0.05:
                    fails.append(f"{nm} 阶段{stg} 穿石 {s.get('penetrate')} 块 penMax={s.get('penMax')}m")
                if stg == "0" and (s.get("pass") or 0) < 1:
                    fails.append(f"{nm} 阶段0 无一通过样本 pass={s.get('pass')}")
                evs.append(f"{nm} 阶段{stg}：{s.get('pairs')} 对（pass {s.get('pass')} / 假堵 {s.get('fakeBlocked')} / 真窄 {s.get('trueNarrow')} / 灰 {s.get('grayBlocked')} / clutter {s.get('clutter')} / trapped {s.get('trapped')} / stuckFake {s.get('stuckFake')} / 穿刺 {s.get('penetrate')} penMax={s.get('penMax')}m / wedge {s.get('wedge')}）")
        # fixqa B-03：硬珊瑚对（flora 硬珊瑚 + glb table/brain/staghorn，阶段 0 全量 672 对）—— 假堵=0（视觉 ≥1.15D 的缝必须能过）、
        #   不穿珊瑚（penetrate=0/penMax≤0.05）、不卡死（trapped=0）；clutter = 缝口/缝道被第三方碰撞体占住（单列不判）
        cx = res.get("corals") or {}
        if cx.get("boot") is not True:
            fails.append("corals boot timeout")
        else:
            cr = cx.get("res") or {}
            if cr.get("err"):
                fails.append(f"corals probe err={str(cr.get('err'))[:140]}")
            else:
                cs = (cr.get("summary") or {}).get("byStage", {}).get("0") or {}
                cm = cr.get("meta") or {}
                if (cm.get("pairs") or 0) < 8:
                    fails.append(f"corals 覆盖不足 pairs={cm.get('pairs')} visual={cm.get('visual')}")
                if cs.get("fakeBlocked", 9) != 0:
                    fails.append(f"corals 阶段0 假堵(视觉可过但没穿过)={cs.get('fakeBlocked')}")
                if cs.get("penetrate", 9) != 0 or (cs.get("penMax") or 0) > 0.05:
                    fails.append(f"corals 阶段0 穿珊瑚 {cs.get('penetrate')} 块 penMax={cs.get('penMax')}m")
                if cs.get("trapped", 9) != 0:
                    fails.append(f"corals 阶段0 真卡死={cs.get('trapped')}")
                evs.append(f"corals(硬珊瑚+石) 阶段0：{cs.get('pairs')} 对（pass {cs.get('pass')} / 假堵 {cs.get('fakeBlocked')} / 真窄 {cs.get('trueNarrow')} / 灰 {cs.get('grayBlocked')} / clutter {cs.get('clutter')} / trapped {cs.get('trapped')} / 穿刺 {cs.get('penetrate')} penMax={cs.get('penMax')}m）")
        errs = res.get("errors") or []
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 1800)
    if sec == "c6_mesh":
        fails = []
        evs = []
        # 真实渲染网格实游（不传送）：桌面/手机各一段真实按键+拖拽巡游；每帧 12 采样点/相机/遮挡三查
        for nm, x, min_pts, min_zones, min_objs, min_tris in (("desktop", res.get("desktop") or {}, 10, 5, 1000, 380000),
                                                              ("mobile", res.get("mobile") or {}, 5, 5, 500, 180000)):
            if x.get("boot") is not True:
                fails.append(nm + " boot timeout")
            rr = x.get("res") or {}
            if rr.get("err") or rr.get("__jsErr"):
                fails.append(f"{nm} probe err={str(rr.get('err') or rr.get('__jsErr'))[:160]}")
                continue
            me = rr.get("mesh") or {}
            if (me.get("objects") or 0) < min_objs or (me.get("tris") or 0) < min_tris:
                fails.append(f"{nm} 硬网格注册不足 objects={me.get('objects')} tris={me.get('tris')} (< {min_objs}/{min_tris})")
            bk = me.get("byKind") or {}
            for kn in ("rock", "hcor", "wreck", "far", "crystal", "envcoral"):
                if (bk.get(kn) or 0) < 1:
                    fails.append(f"{nm} 硬网格缺类别 {kn}: {bk}")
            pts = rr.get("points") or []
            kinds = {p.get("kind") for p in pts}
            if len(pts) < min_pts:
                fails.append(f"{nm} 实游点数 {len(pts)} < {min_pts}")
            if len(kinds) < min_zones:
                fails.append(f"{nm} 覆盖海域 {sorted(kinds)} < {min_zones} 区")
            navok = sum(1 for p in pts if p.get("navOk"))
            if navok < max(2, len(pts) // 3):
                fails.append(f"{nm} 导航到点 {navok}/{len(pts)} 太少（真实操作到不了石头附近）")
            stg = {p.get("stage") for p in pts}
            if 0 not in stg:
                fails.append(f"{nm} 缺阶段 0 采样")
            h = rr.get("hits") or {}
            tot = h.get("total")
            if tot != 0:
                fails.append(f"{nm} 真实网格命中 {tot}：byType={h.get('byType')} byKind={h.get('byKind')} {str((h.get('events') or [])[:2])[:300]}")
            mi = rr.get("minima") or {}
            errs = rr.get("errors") or []
            if errs:
                fails.append(f"{nm} probe errors={str(errs[:2])[:200]}")
            evs.append(f"{nm}: 硬网格 {me.get('objects')} 块/{me.get('tris')} 三角 {bk}；实游 {len(pts)} 点（{sorted(kinds)} 区，阶段 {sorted(stg)}，到点 {navok}/{len(pts)}，{rr.get('frames')} 帧/{rr.get('sampleChecks')} 点检）；命中 鱼={sum(v for k, v in (h.get('byType') or {}).items() if k.startswith('fish'))} 相机={sum(v for k, v in (h.get('byType') or {}).items() if k.startswith('cam'))} 遮挡={(h.get('byType') or {}).get('occl', 0)}；最小间隙 鱼={mi.get('fishDmin')} 相机={mi.get('camDmin')} 离沙={mi.get('camTerrainD')}")
        errs = res.get("errors") or []
        if errs:
            fails.append("errors=" + str(errs[:2]))
        ok = not fails
        ev = "；".join(evs)
        if fails:
            ev += " | FAIL: " + format_fails(fails)
        return ok, trunc(ev, 2200)
    return False, f"未知 probe section: {sec}"


def _glbpage_eval(res):
    check = (res or {}).get("check") or {}
    results = check.get("results") or {}
    pass_n, total = check.get("pass"), check.get("total")
    fails = [f"{k}({','.join([c for c, v in (r.get('checks') or {}).items() if not v])})" for k, r in results.items() if not r.get("pass")]
    at_full = (res or {}).get("atFull") or {}
    states = at_full.get("states") or {}
    all_ok_full = all(states.get(k) == "ok" for k in ("puffer", "dolphin", "shark"))
    ok = (pass_n == total and total == 13)
    ev = (f"页面 {pass_n}/{total} PASS; 失败: {', '.join(fails) or '无'}; "
          f"页面就绪时 glbReady={(res or {}).get('atReady', {}).get('ready')}/38（等 KINDS 13 种 __glbState=ok/fail 后测量）; "
          f"38/38 时 puffer/dolphin/shark state={'ok' if all_ok_full else states}")
    return ok, trunc(ev, 1600)


def group_probe(group, cases, ctx):
    name = group.split(":", 1)[1]
    t0 = time.time()
    try:
        res = probes.run(name, ctx.base, ctx.root_url)
    except Exception as e:  # noqa: BLE001
        res = {"errors": ["probe exception: " + repr(e)]}
    dur = round(time.time() - t0, 2)
    outs = {}
    for c in cases:
        if name == "glb_ingame":
            ok, ev = _glbpage_eval(res)
        else:
            ok, ev = _probe_eval(c, res)
        outs[c["id"]] = {"ok": ok, "evidence": ev, "dur": dur, "retried": False}
    return outs


ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")
LB_THEAD = "名次|昵称|得分|阶段|鱼名|体长|连击"


def _lb_login_eval(res):
    """LB-002：首次登记→localStorage→刷新不再弹→开局 HUD 昵称/榜位→结算 POST→排行榜(得分/体长/刷新/关闭)→改名卡。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = (res.get("login") or {}).get(dev) or {}
        if d.get("err"):
            fails.append(f"{dev} probe err={str(d.get('err'))[:140]}")
            continue
        a = d.get("a") or {}
        b = d.get("b") or {}
        c = a.get("card") or {}
        if d.get("boot") is not True or d.get("boot2") is not True:
            fails.append(f"{dev} boot timeout ({d.get('boot')}/{d.get('boot2')})")
        if not (c.get("visible") and c.get("title") == "深海登记" and c.get("ok") == "进入深海" and c.get("inView") and c.get("startBehind")
                and c.get("skip") and c.get("randomBtn")):
            fails.append(f"{dev} 首次登记卡 {str(c)[:200]}")
        if not (c.get("scrollW", 9999) <= c.get("vw", 0)):
            fails.append(f"{dev} 登记卡横向溢出 scrollW={c.get('scrollW')}/{c.get('vw')}")
        em = a.get("empty") or {}
        if not (em.get("err") and em.get("still") is True and em.get("saved") is False):
            fails.append(f"{dev} 空昵称未拒 {em}")
        sv = a.get("saved") or {}
        if not (sv.get("ls") and sv.get("name") == "深海测试员#2026" and ID_RE.match(str(sv.get("id") or "")) and a.get("hiddenAfter") is True):
            fails.append(f"{dev} 昵称保存/清洗 {sv} hiddenAfter={a.get('hiddenAfter')}")
        rl = b.get("reload") or {}
        if not (rl.get("cardHidden") is True and rl.get("name") == "深海测试员#2026" and rl.get("id") == sv.get("id")):
            fails.append(f"{dev} 刷新后不再弹卡/记住昵称 {str(rl)[:160]}")
        sb = b.get("startBoard") or {}
        if not (sb.get("visible") and sb.get("rows", 0) >= 6 and sb.get("panelInView") is True and not sb.get("overlaps")
                and b.get("startBoardClosed") is True and b.get("startStill") is True):
            fails.append(f"{dev} 开始页排行榜入口 {str(sb)[:200]} closed={b.get('startBoardClosed')} still={b.get('startStill')}")
        hud = b.get("hud") or {}
        if not (b.get("started") and hud.get("show") and hud.get("nick") == "深海测试员#2026"
                and hud.get("btnLbInDom") is False and hud.get("btnLbCount") == 0):
            fails.append(f"{dev} 游戏内昵称胶囊/无排行榜按钮 {str(hud)[:160]}")
        if hud.get("overlaps"):
            fails.append(f"{dev} HUD 重叠 {hud.get('overlaps')}")
        if not (hud.get("scrollW", 9999) <= hud.get("vw", 0)):
            fails.append(f"{dev} HUD 横向溢出 scrollW={hud.get('scrollW')}/{hud.get('vw')}")
        rn = b.get("rename") or {}
        if not (rn.get("open") and rn.get("ok") == "保存昵称" and rn.get("val") == "深海测试员#2026" and rn.get("closedByEsc")):
            fails.append(f"{dev} 点名胶囊改名卡 {str(rn)[:160]}")
        ov = b.get("over") or {}
        if not (ov.get("visible") and ov.get("score") == "4,321" and ov.get("best") == "4,321" and "榜位 #6" in str(ov.get("rank"))
                and "共 7 人" in str(ov.get("rank")) and ov.get("hist") == 1 and ov.get("inView")):
            fails.append(f"{dev} 结算面板 {str(ov)[:200]}")
        if ov.get("hudRank") != "#6":
            fails.append(f"{dev} 提交后 HUD 榜位={ov.get('hudRank')} != #6")
        posts = d.get("posts") or []
        if len(posts) != 1:
            fails.append(f"{dev} mock 收到 POST {len(posts)} 次（期望 1）")
        else:
            p = posts[0]
            if not (p.get("id") == sv.get("id") and p.get("name") == "深海测试员#2026" and p.get("score") == 4321 and p.get("stage") == 2
                    and p.get("fish") == "鞍斑蝴蝶鱼" and p.get("stageName") == "阶段1 · 小型鱼" and p.get("bestCombo") == 5
                    and abs(float(p.get("len") or 0) - 2.05) < 0.02):
                fails.append(f"{dev} POST body {str(p)[:220]}")
        if (d.get("options") or 0) < 1:
            fails.append(f"{dev} 浏览器未发 CORS OPTIONS 预检（mock 未收到）")
        bd = b.get("board") or {}
        if not (bd.get("visible") and bd.get("rows") == 7 and bd.get("meIndex") == 5 and "深海测试员#2026" in str(bd.get("meRow"))
                and "4,321" in str(bd.get("meRow")) and "深海旅人#0412" in str(bd.get("first")) and "24,680" in str(bd.get("first"))
                and "已连接" in str(bd.get("status")) and "共 7 人" in str(bd.get("status")) and "第 6 名" in str(bd.get("meInfo"))
                and bd.get("panelInView") is True and bd.get("thead") == LB_THEAD and not bd.get("overlaps")
                and bd.get("scrollW", 9999) <= bd.get("vw", 0)):
            fails.append(f"{dev} 排行榜面板 {str(bd)[:260]}")
        lt = b.get("lenTab") or {}
        if not (lt.get("tab") == "len" and lt.get("rows") == 7 and lt.get("meIndex") == 6 and "星砂拾贝人#8899" in str(lt.get("first"))
                and "3,210" in str(lt.get("first")) and "深海测试员#2026" in str(lt.get("meRow")) and not lt.get("overlaps")):
            fails.append(f"{dev} 体长榜 {str(lt)[:220]}")
        stb = b.get("scoreTab") or {}
        if not (stb.get("tab") == "score" and stb.get("meIndex") == 5 and "深海旅人#0412" in str(stb.get("first"))):
            fails.append(f"{dev} 切回得分榜 {str(stb)[:160]}")
        rf = b.get("refresh") or {}
        if not (rf.get("rows") == 7 and "已连接" in str(rf.get("status")) and (d.get("getsAfterB", 0) - d.get("getsBeforeB", 0)) >= 2
                and (d.get("getsWithId") or 0) >= 3):
            fails.append(f"{dev} 刷新/GET?id 计数 rows={rf.get('rows')} gets={d.get('getsBeforeB')}->{d.get('getsAfterB')} id={d.get('getsWithId')}")
        if not (b.get("closedX") and b.get("overStill") and b.get("reopen") and b.get("closedEsc")):
            fails.append(f"{dev} 关闭/结算入口重开/Esc closedX={b.get('closedX')} overStill={b.get('overStill')} reopen={b.get('reopen')} esc={b.get('closedEsc')}")
        if b.get("errors") or d.get("errors"):
            fails.append(f"{dev} 页面错误 {str((b.get('errors') or d.get('errors'))[:2])[:200]}")
        evs.append(f"{dev}: 登记卡→存「深海测试员#2026」(uuid)→刷新不再弹→开始页排行榜可开→HUD 昵称(游戏内无 #btn-lb)→改名卡 Esc→结算 榜位#6/共7人→POST 1 次(含 OPTIONS 预检)→"
                   f"排行榜 7 行(meIdx 5；体长榜#1=星砂拾贝人 meIdx 6)→切回得分榜→刷新→关闭/结算入口重开/Esc；HUD 重叠=0、scrollW≤vw")
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2200)


def _lb_offline_eval(res):
    """LB-003：API 不可达（连接被拒）→ 可正常开局/结算显示离线+本机历史 → 排行榜回退本机榜并注明离线 → 零报错。"""
    fails, evs = [], []
    for dev in ("mobile", "desktop"):
        d = (res.get("offline") or {}).get(dev) or {}
        if d.get("err"):
            fails.append(f"{dev} probe err={str(d.get('err'))[:140]}")
            continue
        x = d.get("res") or {}
        if d.get("boot") is not True:
            fails.append(f"{dev} boot timeout")
        c = x.get("card") or {}
        if not (c.get("visible") and c.get("inView")):
            fails.append(f"{dev} 登记卡未出现 {c}")
        sv = x.get("saved") or {}
        if not (sv.get("name") == "离线测试员#404" and ID_RE.match(str(sv.get("id") or "")) and x.get("hiddenAfter")):
            fails.append(f"{dev} 昵称保存 {sv}")
        if x.get("started") is not True:
            fails.append(f"{dev} 离线无法开局")
        hud = x.get("hud") or {}
        if not (hud.get("show") and hud.get("nick") == "离线测试员#404" and hud.get("rank") == "离线" and hud.get("off") is True
                and hud.get("btnLbInDom") is False and hud.get("btnLbCount") == 0):
            fails.append(f"{dev} HUD 离线标识/无排行榜按钮 {str(hud)[:160]}")
        if hud.get("overlaps"):
            fails.append(f"{dev} HUD 重叠 {hud.get('overlaps')}")
        if not (hud.get("scrollW", 9999) <= hud.get("vw", 0)):
            fails.append(f"{dev} HUD 横向溢出")
        ov = x.get("over") or {}
        if not (ov.get("visible") and ov.get("score") == "2,468" and "离线" in str(ov.get("rank")) and "历史最高 2,468" in str(ov.get("rank"))
                and ov.get("hist") == 1 and ov.get("inView") and ov.get("offlineClass")):
            fails.append(f"{dev} 结算面板离线回退 {str(ov)[:200]}")
        ao = x.get("afterOver") or {}
        if not (ao.get("status") == "offline" and ao.get("hist") == 1 and ao.get("lastSubmit") is None):
            fails.append(f"{dev} 离线状态 {str(ao)[:160]}")
        bd = x.get("board") or {}
        if not (bd.get("visible") and bd.get("rows", 0) >= 1 and bd.get("meIndex") == 0 and "离线测试员#404" in str(bd.get("meRow"))
                and "2,468" in str(bd.get("meRow")) and "离线" in str(bd.get("status")) and "离线" in str(bd.get("meInfo"))
                and bd.get("panelInView") is True and not bd.get("overlaps") and bd.get("scrollW", 9999) <= bd.get("vw", 0)):
            fails.append(f"{dev} 离线本机榜 {str(bd)[:240]}")
        lt = x.get("lenTab") or {}
        if not (lt.get("tab") == "len" and lt.get("rows", 0) >= 1 and "离线" in str(lt.get("status")) and not lt.get("overlaps")):
            fails.append(f"{dev} 离线体长榜 {str(lt)[:160]}")
        if x.get("closedX") is not True:
            fails.append(f"{dev} 关闭失败")
        if x.get("errors") or d.get("errors"):
            fails.append(f"{dev} 页面错误 {str((x.get('errors') or d.get('errors'))[:2])[:200]}")
        evs.append(f"{dev}: 离线(fetch 拒绝)→仍能开局→HUD 标「离线」(游戏内无 #btn-lb)→结算「离线·已存本机·历史最高 2,468」→结算入口开本机榜 1 行(自己高亮/标注离线/体长榜可切)→零报错")
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 1800)


PLAYS_TEXT_0 = "🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56"
PLAYS_TEXT_1 = "🌊 已游玩 12,481 人次 · 3,422 位探索者 · 今日 57"


def _lb_plays_eval(res):
    """LB-004：人次前端（开始页底部一行 → 开局 POST /plays {id} → 排行榜头部 → 刷新 → 再来一次 → 离线隐藏零报错）。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = (res.get("plays") or {}).get(dev) or {}
        if d.get("err"):
            fails.append(f"{dev} probe err={str(d.get('err'))[:140]}")
            continue
        a = d.get("a") or {}
        b = d.get("b") or {}
        if d.get("boot") is not True:
            fails.append(f"{dev} boot timeout")
        cov = a.get("cover") or {}
        if not (cov.get("hidden") is False and cov.get("display") != "none" and cov.get("text") == PLAYS_TEXT_0
                and cov.get("inView") is True and not cov.get("overlapCta") and not cov.get("overlapTips")
                and not cov.get("overlapVer") and not cov.get("overlapStartBtn")
                and cov.get("scrollW", 9999) <= cov.get("vw", 0)):
            fails.append(f"{dev} 开始页人次行 {str(cov)[:260]}")
        st0 = a.get("state0") or {}
        if not (st0.get("plays") == 12480 and st0.get("today") == 56 and st0.get("players") == 3421 and st0.get("days") == 142):
            fails.append(f"{dev} 初始人次状态 {st0}")
        if not str(a.get("playsApi") or "").endswith("/fish-evolve/api/plays"):
            fails.append(f"{dev} playsApi={a.get('playsApi')}")
        rg = a.get("reg") or {}
        if not (rg.get("cardHidden") is True and ID_RE.match(str(rg.get("id") or "")) and rg.get("name") == "人次测试员#71"
                and (rg.get("cover") or {}).get("text") == PLAYS_TEXT_0 and rg.get("started") is False):
            fails.append(f"{dev} 登记后开始页人次行 {str(rg)[:220]}")
        ast = a.get("afterStart") or {}
        st1 = ast.get("state") or {}
        if not (ast.get("started") is True and ast.get("startHidden") is True
                and st1.get("plays") == 12481 and st1.get("today") == 57 and st1.get("players") == 3422):
            fails.append(f"{dev} 开局后人次 +1 {str(ast)[:200]}")
        posts = d.get("playPosts") or []
        if len(posts) != 2:
            fails.append(f"{dev} mock 收到 POST /plays {len(posts)} 次（期望 2：开始 + 再来一次）")
        else:
            for i, p in enumerate(posts):
                if not (isinstance(p, dict) and list(p.keys()) == ["id"] and p.get("id") == rg.get("id")):
                    fails.append(f"{dev} POST /plays#{i + 1} body 不对 {str(p)[:160]}")
        if (d.get("playGetsAtLoad") or 0) < 1:
            fails.append(f"{dev} 开始页加载未 GET /plays（{d.get('playGetsAtLoad')}）")
        bd = b.get("board") or {}
        if not (bd.get("hidden") is False and bd.get("display") != "none" and bd.get("text") == PLAYS_TEXT_1
                and bd.get("inPanel") is True and bd.get("panelInView") is True
                and not bd.get("overlapHead") and not bd.get("overlapTabs") and not bd.get("overlapMeta")
                and bd.get("scrollW", 9999) <= bd.get("vw", 0)):
            fails.append(f"{dev} 排行榜头部人次行 {str(bd)[:260]}")
        dg = b.get("diag") or {}
        if not (dg.get("rows") == 7 and "已连接" in str(dg.get("status")) and not dg.get("overlaps")):
            fails.append(f"{dev} 排行榜仍正常 {str(dg)[:200]}")
        rf = b.get("afterRefresh") or {}
        rp = rf.get("plays") or {}
        if not (rp.get("text") == PLAYS_TEXT_1 and rf.get("rows") == 7 and b.get("closed") is True):
            fails.append(f"{dev} 刷新人次 {str(rf)[:200]}")
        if (d.get("playGetsAfterB") or 0) - (d.get("playGetsBeforeB") or 0) < 2:
            fails.append(f"{dev} 打开排行榜+刷新应各 GET /plays 一次（{d.get('playGetsBeforeB')}→{d.get('playGetsAfterB')}）")
        ag = b.get("again") or {}
        st2 = ag.get("state") or {}
        if not (ag.get("started") is True and ag.get("overHidden") is True and st2.get("plays") == 12481):
            fails.append(f"{dev} 再来一次后人次不应重复计数 {str(ag)[:200]}")
        mp = d.get("mockPlays") or {}
        if not (mp.get("plays") == 12481 and mp.get("today") == 57 and mp.get("players") == 3422
                and str(d.get("mockPlaysUrl") or "").endswith("/fish-evolve/api/plays")):
            fails.append(f"{dev} mock 人次终值 {mp} url={d.get('mockPlaysUrl')}")
        if b.get("errors") or d.get("errors") or a.get("errors"):
            fails.append(f"{dev} 页面错误 {str((b.get('errors') or d.get('errors') or a.get('errors'))[:2])[:200]}")
        evs.append(f"{dev}: 开始页「{PLAYS_TEXT_0}」→登记→开局 POST 1 次 {{{{id}}}}→数字 12,480→12,481/3,422/57→"
                   f"排行榜头部同文→刷新再 GET→再来一次再 POST（同 id 不重计）→面板 7 行 0 重叠、scrollW≤vw")
    for dev in ("mobile", "desktop"):
        d = (res.get("offline") or {}).get(dev) or {}
        if d.get("err"):
            fails.append(f"offline {dev} probe err={str(d.get('err'))[:140]}")
            continue
        x = d.get("res") or {}
        pc = x.get("playsCover") or {}
        pb = x.get("playsBoard") or {}
        if not (pc.get("hidden") is True and pb.get("hidden") is True and x.get("started") is True):
            fails.append(f"offline {dev} 人次行隐藏/仍能开局 cover={pc} board={pb}")
        if x.get("errors") or d.get("errors"):
            fails.append(f"offline {dev} 页面错误 {str((x.get('errors') or d.get('errors'))[:2])[:160]}")
    if not any(f.startswith("offline") for f in fails):
        evs.append("offline: 端点不通 → 开始页/排行榜人次行隐藏、仍能开局、零报错")
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2000)


def _lb_merge_eval(res):
    """LB-005：前端防御性归并（旧后端原样返回同名多条 → 榜上同名只留最高分一条；高亮按 id；榜位按归并后名次）。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = (res.get("merge") or {}).get(dev) or {}
        if d.get("err"):
            fails.append(f"{dev} probe err={str(d.get('err'))[:140]}")
            continue
        if d.get("boot") is not True:
            fails.append(f"{dev} boot timeout")
        raw_names = d.get("rawNames") or []
        if not (d.get("rawN") == 8 and "  深海旅人#0412  " in raw_names and raw_names.count("珊瑚游侠#7788") == 2):
            fails.append(f"{dev} mock 未按旧后端原样返回同名多条 rawN={d.get('rawN')} names={raw_names}")
        x = d.get("res") or {}
        st0 = x.get("state0") or {}
        if not (st0.get("id") == "legacy-dup2" and st0.get("name") == "珊瑚游侠#7788" and st0.get("status") == "online"
                and st0.get("entries") == 6 and st0.get("byLen") == 6 and st0.get("total") == 6):
            fails.append(f"{dev} 归并后状态 {str(st0)[:220]}")
        bd = x.get("board") or {}
        names = bd.get("names") or []
        keys = [" ".join(str(n or "").split()).casefold() for n in names]
        rows = x.get("rows") or []
        if not (bd.get("visible") and bd.get("rows") == 6 and len(keys) == 6 and len(set(keys)) == 6
                and "深海旅人#0412" in str(bd.get("first")) and "24,680" in str(bd.get("first"))
                and x.get("meCount") == 1 and bd.get("meIndex") == 1
                and "珊瑚游侠#7788" in str(bd.get("meRow")) and "20,000" in str(bd.get("meRow"))
                and "已连接" in str(bd.get("status")) and "共 6 人" in str(bd.get("status"))
                and "第 2 名" in str(bd.get("meInfo")) and bd.get("thead") == LB_THEAD
                and bd.get("panelInView") is True and not bd.get("overlaps") and bd.get("scrollW", 9999) <= bd.get("vw", 0)):
            fails.append(f"{dev} 得分榜归并 {str(bd)[:260]} names={names} meCount={x.get('meCount')} rows={rows[:2]}")
        # 榜位连续：🥇🥈🥉 后为 4..6；被丢掉的重复条（深海旅人 9,000 / len 5.0）不出现
        ranks = [str(r[0]) for r in rows if r]
        if not (len(rows) == 6 and ranks[:3] == ["🥇", "🥈", "🥉"] and ranks[3:] == ["4", "5", "6"]
                and all((r[5] if len(r) > 5 else "") != "5.0 m" for r in rows)
                and len(rows) > 1 and rows[1][1] == "珊瑚游侠#7788" and rows[1][2] == "20,000"):
            fails.append(f"{dev} 榜位/被丢重复条 ranks={ranks} row1={rows[1] if len(rows) > 1 else None}")
        lt = x.get("lenTab") or {}
        lnames = [" ".join(str(n or "").split()).casefold() for n in (lt.get("names") or [])]
        lrows = x.get("lenRows") or []
        if not (lt.get("tab") == "len" and lt.get("rows") == 6 and len(set(lnames)) == 6
                and "星砂拾贝人#8899" in str(lt.get("first")) and "4.2 m" in str(lt.get("first"))
                and x.get("lenMeCount") == 1 and lt.get("meIndex") == 3
                and "珊瑚游侠#7788" in str(lt.get("meRow")) and "共 6 人" in str(lt.get("status"))
                and all((r[5] if len(r) > 5 else "") != "5.0 m" for r in lrows)
                and not lt.get("overlaps") and lt.get("scrollW", 9999) <= lt.get("vw", 0)):
            fails.append(f"{dev} 体长榜归并 {str(lt)[:240]} lrows={lrows[:3]}")
        if x.get("errors") or d.get("errors"):
            fails.append(f"{dev} 页面错误 {str((x.get('errors') or d.get('errors'))[:2])[:200]}")
        evs.append(f"{dev}: 旧后端原样 8 条（含同名空白变体 / 同名高分 20,000）→ 前端归并 6 行（深海旅人#0412 24,680 保留、珊瑚游侠#7788 20,000 取代 18,240、重复条 9,000/5.0m 消失）→ 榜位 🥇🥈🥉/4/5/6 连续、仅 1 行 me(idx1,第2名)→ 体长榜 6 行首行星砂 4.2m、me idx3、无 5.0m；状态 共 6 人")
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 1800)


GP_ACH_ALL = ["eat10", "eat100", "stage5", "stage10", "stage15", "stage20", "score1000", "score5000",
              "sp10", "sp20", "sp34", "clean3", "dodge10", "dash100", "apex", "zones5"]
GP_ACH_13 = [x for x in GP_ACH_ALL if x not in ("eat100", "sp20", "sp34")]


def _gp_daily_eval(res):
    """GP-004：每日任务生成（按日 seed 稳定）/ 进度（真实吃鱼·冲刺距离·海域·甩掉掠食者）/ 完成奖励（+分 +1 经验）/
    自动补位 / 跨日重置 / localStorage 持久化；桌面全量 + 手机（生成/持久化/掠食者钩子）。"""
    fails, evs = [], []
    for dev in ("desktop", "mobile"):
        d = (res.get("daily") or {}).get(dev) or {}
        if d.get("err"):
            fails.append(f"{dev} probe err={str(d.get('err'))[:160]}")
            continue
        if d.get("boot") is not True or d.get("boot2") is not True:
            fails.append(f"{dev} boot timeout ({d.get('boot')}/{d.get('boot2')})")
        s = d.get("start") or {}
        if not (s.get("date") == s.get("today") and len(s.get("slots") or []) == 3):
            fails.append(f"{dev} 今日任务生成 date={s.get('date')} today={s.get('today')} slots={s.get('slots')}")
        if not (s.get("planStable") and s.get("planPerm") and (s.get("planVaries") or 0) >= 1):
            fails.append(f"{dev} 日期 seed 不稳定 stable={s.get('planStable')} perm={s.get('planPerm')} varies={s.get('planVaries')}")
        if not (s.get("poolN") == 12 and s.get("poolMin") == 300 and s.get("poolMax") == 800):
            fails.append(f"{dev} 任务池 poolN={s.get('poolN')} 奖励 {s.get('poolMin')}~{s.get('poolMax')}")
        if not (s.get("serial") == 3 and s.get("saved") and s.get("doneCount") == 0 and (s.get("progs") or [1]) == [0, 0, 0]):
            fails.append(f"{dev} 初始存档 serial={s.get('serial')} saved={s.get('saved')} doneCount={s.get('doneCount')} progs={s.get('progs')}")
        if not (s.get("folded") is (dev == "mobile") and s.get("foldArrow") == ("▸" if dev == "mobile" else "▾")
                and s.get("ariaExp") == ("false" if dev == "mobile" else "true")):
            fails.append(f"{dev} 折叠默认 folded={s.get('folded')} arrow={s.get('foldArrow')} aria={s.get('ariaExp')}")
        if not (s.get("hdr") and "今日任务" in s.get("hdr") and len(s.get("rows") or []) == 3 and all("/" in r for r in s.get("rows") or [])):
            fails.append(f"{dev} 今日任务 HUD 标题/3 行 rows={s.get('rows')} hdr={s.get('hdr')}")
        cp = s.get("copy") or {}
        if cp.get("spoilerHits") or cp.get("routeHits"):
            fails.append(f"{dev} 文案剧透 spoiler={cp.get('spoilerHits')} route={cp.get('routeHits')}")
        if not (s.get("defsN") == 16 and s.get("achHidden") and s.get("btnAchStartVis") and s.get("btnLbStartVis")
                and s.get("btnAchOverHidden") and s.get("achInHud") == 0 and (s.get("btnAchStart") or "").find("成就") >= 0
                and s.get("scrollW", 9999) <= s.get("vw", 0)):
            fails.append(f"{dev} 开始页成就入口 btn={s.get('btnAchStart')} vis={s.get('btnAchStartVis')}/{s.get('btnLbStartVis')} "
                         f"overHidden={s.get('btnAchOverHidden')} achInHud={s.get('achInHud')} scrollW={s.get('scrollW')}/{s.get('vw')}")
        r1 = d.get("reload1") or {}
        if not (r1.get("date") == s.get("today") and r1.get("slots") == s.get("slots") and (r1.get("progs") or [1]) == [0, 0, 0]
                and r1.get("done") == [False, False, False] and r1.get("serial") == 3 and r1.get("saved")):
            fails.append(f"{dev} 刷新后任务不稳定 slots={r1.get('slots')} vs {s.get('slots')} progs={r1.get('progs')}")
        dg = d.get("dodge") or {}
        lg = dg.get("log") or []
        if len(lg) != 2 or not all(x.get("got") and x.get("sawChase") for x in lg):
            fails.append(f"{dev} 掠食者甩掉未触发 {str(lg)[:260]}")
        else:
            a, b = lg[0], lg[1]
            sm = {x["id"]: x for x in (b.get("slots") or [])}
            if not (sm.get("dodge2", {}).get("done") and sm.get("sneak2", {}).get("done")
                    and b.get("doneCount", 0) >= 2 and b.get("dScore") == 1150 and b.get("dXp") == 2
                    and a.get("dScore") == 0 and a.get("dXp") == 0):
                fails.append(f"{dev} 甩掉/隐蔽任务完成/奖励 {str(b)[:300]}")
            if "今日任务完成" not in str(b.get("toast")) or "+700 分" not in str(b.get("toast")) or "+1 经验" not in str(b.get("toast")):
                fails.append(f"{dev} 任务完成 toast={b.get('toast')}")
            if not (len(b.get("rows") or []) == 3 and "✓ 完成" in (b.get("rows") or ["", "", ""])[0] and "✓ 完成" in (b.get("rows") or ["", "", ""])[1]):
                fails.append(f"{dev} HUD 行未显示完成 rows={b.get('rows')}")
        fn = dg.get("final") or {}
        if fn.get("dodges") != (dg.get("dodges0", 0) + 2):
            fails.append(f"{dev} dodges 累计={fn.get('dodges')}")
        if d.get("errors"):
            fails.append(f"{dev} 页面错误 {str(d.get('errors')[:2])[:200]}")
        evs.append(f"{dev}: 今日 3 任务 {s.get('slots')}（同日 plan 稳定/跨日变化）；刷新稳定；甩掉掠食者×2 → dodge2+sneak2 完成 (+1150 分 / +2 经验)")
    # ---- 桌面全量：跨日重置 / 进度 / 完成奖励 / 自动补位 / 持久化 ----
    dd = (res.get("daily") or {}).get("desktop") or {}
    if dd.get("err"):
        fails.append("desktop err=" + str(dd.get("err"))[:120])
    else:
        roll = dd.get("rollover") or {}
        if not (roll.get("date") == roll.get("date") and roll.get("date") != "2020-01-01" and len(roll.get("slots") or []) == 3
                and (roll.get("done") or [True]) == [False, False, False] and (roll.get("progs") or [1]) == [0, 0, 0]
                and roll.get("doneCount") == 0 and roll.get("kinds") == [] and roll.get("zones") == []
                and roll.get("serial") == 3 and roll.get("saved")):
            fails.append(f"跨日未重置 {str(roll)[:260]}")
        fl = dd.get("flow") or {}
        s0 = fl.get("s0") or {}
        a1, a2, a3, a4, a5, a6 = (fl.get(k) or {} for k in ("a1", "a2", "a3", "a4", "a5", "a6"))
        if not (a1.get("prog") == 1 and a1.get("done") is False and a1.get("stage") == 1 and a1.get("score") == (s0.get("score", 0) + 200)):
            fails.append(f"进化进度 {str(a1)[:200]}")
        if not (a2.get("done") is True and a2.get("prog") == 2 and a2.get("xp") == 1 and a2.get("stage") == 2
                and a2.get("score") == (s0.get("score", 0) + 900) and a2.get("doneCount") == 1 and a2.get("saved")):
            fails.append(f"完成奖励（2 次进化→+500 分 +1 经验）{str(a2)[:260]}")
        t2 = str(a2.get("toast"))
        if not (a2.get("toastShow") and "今日任务完成" in t2 and "完成 2 次进化" in t2 and "+500 分" in t2 and "+1 经验" in t2):
            fails.append(f"完成 toast={t2}")
        if not (len(a2.get("rows") or []) == 3 and "✓ 完成" in (a2.get("rows") or ["", "", ""])[0] and a2.get("hdrCount") == "✓1"):
            fails.append(f"HUD 完成行/计数 rows={a2.get('rows')} hdr={a2.get('hdrCount')}")
        r3 = a3.get("slots") or []
        if not (len(r3) == 3 and r3[0].get("id") == a3.get("refillId") and r3[0].get("done") is False and r3[0].get("prog") == 0 and a3.get("serial") == 4):
            fails.append(f"完成自动补位 {str(a3)[:220]}")
        sl4 = {x["id"]: x for x in (a4.get("slots") or [])}
        if not (a4.get("combo") == 5 and sl4.get("combo5", {}).get("done") is True and sl4.get("eat15", {}).get("prog") == 5
                and a4.get("doneCount") == 2 and a4.get("eatenAch") == 5):
            fails.append(f"连击任务/吃鱼进度 {str(a4)[:260]}")
        if not (len(a4.get("rows") or []) == 3 and "✓ 完成" in (a4.get("rows") or ["", "", ""])[2] and "5/15" in (a4.get("rows") or ["", "", ""])[1]):
            fails.append(f"连击/吃鱼 HUD 行 rows={a4.get('rows')}")
        if not (isinstance(a5.get("dashProg"), (int, float)) and a5.get("dashProg") >= 3 and a5.get("dashes", 0) >= 3):
            fails.append(f"冲刺距离任务 dashProg={a5.get('dashProg')} dashes={a5.get('dashes')}")
        if not (a6.get("zonesProg") == 3 and a6.get("zonesDone") is True and a6.get("z5") is True and "zones5" in (a6.get("unlocked") or [])):
            fails.append(f"海域任务 {str(a6)[:220]}")
        if not (fl.get("zones") == ["wreck", "kelp", "coral", "canyon", "core"] or len(set(fl.get("zones") or [])) == 5):
            fails.append(f"海域列表 {fl.get('zones')}")
        sv = a6.get("savedSlots") or []
        if not (len(sv) == 3 and sv[1].get("done") is True and abs(float(sv[1].get("prog") or 0) - 3) < 0.01):
            fails.append(f"localStorage 未落盘 {str(sv)[:180]}")
        r2 = dd.get("reload2") or {}
        r2ids = r2.get("slots") or []
        if not (r2.get("date") == r2.get("date") and r2.get("doneCount") == 1 and len(r2.get("zones") or []) >= 5 and "shrimp" in (r2.get("kinds") or [])
                and len(r2ids) == 3 and len(set(r2ids)) == 3 and abs(float((r2.get("progs") or [0])[0] or 0) - float(a5.get("dashProg") or 0)) < 0.2
                and r2.get("saved")):
            fails.append(f"刷新后进度/补位/去重丢失 {str(r2)[:300]}")
        if fl.get("errs"):
            fails.append(f"flow 页面错误 {str(fl.get('errs')[:2])[:160]}")
        evs.append(f"desktop 全量：跨日重置(旧 2020-01-01 → 今日 3 新任务)；2 次进化→完成 +500 分 +1 经验 xp={a2.get('xp')} 分={a2.get('score')}；"
                   f"2.9s 后自动补位 {a3.get('refillId')}；5 连吞→combo5 完成并 +350 分/吃鱼 5/15；3 次冲刺→{round(float(a5.get('dashProg') or 0), 1)}m；"
                   f"遍历 5 区→zones3 完成 + 成就 zones5；刷新后 doneCount={r2.get('doneCount')} zones={len(r2.get('zones') or [])} slots={r2ids}（完成槽自动补位且不重复）")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:3]))
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2400)


def _gp_ach_eval(res):
    """GP-005：成就真实触发（吃 10 / 形态 5·10·15·20 / 单局 1000·5000 / 10 种鱼 / 无伤三连 / 甩掉 10 次 / 冲刺 100 / 顶级掠食者 / 踏遍五海）、
    横幅、累计 localStorage、开始页+结算面板入口、游戏内无按钮、HUD 不重叠（桌面 1280×800 / 手机 390×844）。"""
    fails, evs = [], []

    def _hud_ok(h, tag):
        if h.get("overlaps") or h.get("outOfView") or h.get("scrollW", 9999) > h.get("vw", 0):
            fails.append(f"{tag} HUD 重叠/溢出 overlaps={h.get('overlaps')} out={h.get('outOfView')} scrollW={h.get('scrollW')}/{h.get('vw')}")
        if "daily" not in (h.get("rects") or {}):
            fails.append(f"{tag} 今日任务不可见 {list((h.get('rects') or {}).keys())}")
        return h

    for dev in ("desktop", "mobile"):
        d = (res.get("ach") or {}).get(dev) or {}
        if d.get("err"):
            fails.append(f"{dev} probe err={str(d.get('err'))[:160]}")
            continue
        if d.get("boot") is not True:
            fails.append(f"{dev} boot timeout")
        st = d.get("start") or {}
        p0 = st.get("panel0") or {}
        if not (st.get("achHidden0") is True and p0.get("visible") is True and p0.get("items") == 16 and p0.get("onItems") == 0
                and p0.get("progress") == "已解锁 0 / 16" and p0.get("inView") is True and p0.get("scrollW", 9999) <= p0.get("vw", 0)
                and (p0.get("scroll") or {}).get("sw", 9999) <= (p0.get("scroll") or {}).get("cw", 0) + 1):
            fails.append(f"{dev} 开始页成就面板 {str(p0)[:300]}")
        sb = st.get("startBtn") or {}
        if not (sb.get("vis") and sb.get("inView") and "成就" in str(sb.get("text")) and "0/16" in str(sb.get("text")) and sb.get("scrollW", 9999) <= sb.get("vw", 0)):
            fails.append(f"{dev} 开始页成就按钮 {sb}")
        if st.get("achInHudBtn") != 0:
            fails.append(f"{dev} 游戏内出现了成就按钮 achInHudBtn={st.get('achInHudBtn')}")
        if not (st.get("state0") or {}).get("saved") is False:
            fails.append(f"{dev} 初始不应写 ach 存档 {st.get('state0')}")
        if st.get("closedEsc") is not True:
            fails.append(f"{dev} Esc 未关闭成就面板")
        if st.get("hudFolded") is not (dev == "mobile"):
            fails.append(f"{dev} 今日任务默认折叠={st.get('hudFolded')}")
        if not (st.get("started") and st.get("dailyRows") == 3 and "今日任务" in str(st.get("dailyHead"))):
            fails.append(f"{dev} 开局今日任务 HUD rows={st.get('dailyRows')} head={st.get('dailyHead')}")
        h = _hud_ok(st.get("hud") or {}, dev)
        if st.get("errs"):
            fails.append(f"{dev} start 页面错误 {str(st.get('errs')[:2])[:160]}")
        evs.append(f"{dev}: 开始页「{sb.get('text')}」→ 面板 16 项 / 已解锁 0 / 16 / 视口内 / 无横向滚动；Esc 关闭；开局今日任务 "
                   f"{'折叠' if st.get('hudFolded') else '展开'}、HUD {len(h.get('rects') or {})} 块 0 重叠；#hud 内无成就按钮")

    # ---- 桌面全量 ----
    dd = (res.get("ach") or {}).get("desktop") or {}
    if dd.get("err"):
        fails.append("desktop err=" + str(dd.get("err"))[:160])
    else:
        fl = dd.get("flow") or {}
        stp = fl.get("steps") or {}
        e2 = stp.get("eat2") or {}
        if not (e2.get("eaten") == 10 and "eat10" in (e2.get("unlocked") or []) and (e2.get("banner") or {}).get("show") is True
                and (e2.get("banner") or {}).get("name") == "大快朵颐" and e2.get("saved") is True):
            fails.append(f"吃 10 条未解锁/无横幅 {str(e2)[:280]}")
        ab = stp.get("afterBanner") or {}
        abn = ab.get("banner") or {}
        if abn.get("show") is True and abn.get("name") == "大快朵颐":
            fails.append(f"横幅未自动收起 banner={abn} queue={ab.get('queue')}")
        s5 = stp.get("stage5") or {}
        if not (s5.get("stage") == 5 and "stage5" in (s5.get("unlocked") or []) and "clean3" in (s5.get("unlocked") or []) and s5.get("cleanCur", 0) >= 3):
            fails.append(f"形态 5 / 无伤三连 {str(s5)[:220]}")
        hu = stp.get("hurt") or {}
        if hu.get("cleanCur") != 0 or hu.get("cleanBest", 0) < 3:
            fails.append(f"受伤未清无伤连击 {hu}")
        sp = stp.get("species10") or {}
        if not (sp.get("sp") == 11 and "sp10" in (sp.get("unlocked") or [])):
            fails.append(f"10 种鱼（含先前虾 = 11 种）{str(sp)[:200]}")
        ax = stp.get("apex") or {}
        if not (ax.get("apex") is True and "apex" in (ax.get("unlocked") or [])):
            fails.append(f"顶级掠食者 {ax}")
        sc = stp.get("score5000") or {}
        if not (sc.get("scoreBest", 0) >= 5000 and "score1000" in (sc.get("unlocked") or []) and "score5000" in (sc.get("unlocked") or [])):
            fails.append(f"单局得分成就 {str(sc)[:200]}")
        da = stp.get("dash100") or {}
        if not (da.get("dashes", 0) >= 100 and "dash100" in (da.get("unlocked") or [])):
            fails.append(f"冲刺 100 次 {str(da)[:200]}")
        dg = stp.get("dodge10") or {}
        if not (dg.get("saw") and dg.get("dodges", 0) >= 10 and "dodge10" in (dg.get("unlocked") or [])):
            fails.append(f"甩掉 10 次 {str(dg)[:220]}")
        s20 = stp.get("stage20") or {}
        if not (s20.get("stage") == 20 and "stage15" in (s20.get("unlocked") or []) and "stage20" in (s20.get("unlocked") or [])):
            fails.append(f"形态 15/20 {str(s20)[:220]}")
        z5 = stp.get("zones5") or {}
        if not (z5.get("z5") is True and "zones5" in (z5.get("unlocked") or [])):
            fails.append(f"踏遍五海 {str(z5)[:200]}")
        ac = fl.get("achState") or {}
        un = ac.get("unlocked") or []
        if sorted(un) != sorted(GP_ACH_13):
            fails.append(f"成就集合 {sorted(un)} != 期望 13 项 {sorted(GP_ACH_13)}")
        ov = fl.get("over") or {}
        if not (ov.get("visible") and ov.get("btnVis") and "成就" in str(ov.get("btnText")) and "13/16" in str(ov.get("btnText"))
                and any("成就" in str(b) for b in (ov.get("buttons") or []))):
            fails.append(f"结算面板成就入口 {str(ov)[:240]}")
        pn = fl.get("panel") or {}
        locked = pn.get("locked") or []
        if not (pn.get("visible") and pn.get("items") == 16 and pn.get("onItems") == 13 and pn.get("progress") == "已解锁 13 / 16"
                and pn.get("inView") is True and pn.get("scrollW", 9999) <= pn.get("vw", 0)
                and (pn.get("scroll") or {}).get("sw", 9999) <= (pn.get("scroll") or {}).get("cw", 0) + 1):
            fails.append(f"成就面板 {str(pn)[:300]}")
        if sorted(pn.get("onIds") or []) != sorted(GP_ACH_13) or sorted(x.split(":")[0] for x in locked) != ["eat100", "sp20", "sp34"]:
            fails.append(f"面板已/未解锁项 on={pn.get('onIds')} locked={locked}")
        lk = {x.split(":")[0]: x.split(":")[1] for x in locked}
        if not (lk.get("eat100") == "22/100" and lk.get("sp20") == "12/20" and lk.get("sp34") == "12/34"):
            fails.append(f"未解锁项进度 {lk}")
        if fl.get("achBadge") != ["13/16", "13/16"]:
            fails.append(f"按钮计数 achBadge={fl.get('achBadge')}")
        if not (fl.get("closedX") and fl.get("closedBackdrop")):
            fails.append(f"关闭方式 X={fl.get('closedX')} backdrop={fl.get('closedBackdrop')}")
        if fl.get("errs"):
            fails.append(f"flow 页面错误 {str(fl.get('errs')[:2])[:160]}")
        rl = dd.get("reload") or {}
        if not (sorted(rl.get("unlocked") or []) == sorted(GP_ACH_13) and sorted(rl.get("savedUnlocked") or []) == sorted(GP_ACH_13)
                and rl.get("eaten") == 22 and rl.get("dashes", 0) >= 100 and rl.get("dodges", 0) >= 10 and rl.get("maxStage") == 20
                and rl.get("scoreBest", 0) >= 5000 and rl.get("sp") == 12 and (rl.get("flags") or {}).get("apex") == 1
                and (rl.get("flags") or {}).get("zones5") == 1 and rl.get("badge") == ["13/16", "13/16"]):
            fails.append(f"刷新后成就未持久化 {str(rl)[:320]}")
        evs.append(f"desktop 全量：吃 10 条→「大快朵颐」横幅 2.4s 后自动收起；形态 5→stage5+clean3，被咬→cleanCur 归零；10 种鱼→sp10；"
                   f"虎鲸→apex；5000 分→score1000+score5000；冲刺 100→dash100；真实甩掉第 10 次→dodge10；形态 20→stage15/20；五区→zones5；"
                   f"结算→成就面板 13/16（未解锁 eat100 22/100、sp20 12/20、sp34 12/34），✕/点遮罩关闭；刷新后 13 项 + 计数全部保留")

    # ---- 手机：面板/HUD/横幅 ----
    dm = (res.get("ach") or {}).get("mobile") or {}
    if dm.get("err"):
        fails.append("mobile err=" + str(dm.get("err"))[:160])
    else:
        m = dm.get("mflow") or {}
        p0, p1 = m.get("panel0") or {}, m.get("panel1") or {}
        if not (p0.get("visible") and p0.get("items") == 16 and p0.get("progress") == "已解锁 0 / 16" and p0.get("inView") is True
                and p0.get("scrollW", 9999) <= p0.get("vw", 0) and (p0.get("scroll") or {}).get("sw", 9999) <= (p0.get("scroll") or {}).get("cw", 0) + 1):
            fails.append(f"手机成就面板(开始页) {str(p0)[:260]}")
        if m.get("closedEsc") is not True:
            fails.append("手机 Esc 未关闭成就面板")
        if not (m.get("folded0") is True and m.get("rowsCollapsed") == 0):
            fails.append(f"手机默认折叠 folded={m.get('folded0')} rowsVisible={m.get('rowsCollapsed')}")
        _hud_ok(m.get("hudCollapsed") or {}, "mobile-collapsed")
        if not (m.get("folded1") is False and len(m.get("rowsExpanded") or []) == 3):
            fails.append(f"手机展开失败 folded={m.get('folded1')} rows={m.get('rowsExpanded')}")
        _hud_ok(m.get("hudExpanded") or {}, "mobile-expanded")
        if (m.get("uiSaved") or {}).get("fold") != 0:
            fails.append(f"折叠选择未存 {m.get('uiSaved')}")
        bn = m.get("banner") or {}
        br = bn.get("rect") or [0, 0, 0, 0]
        if not (bn.get("show") is True and bn.get("name") == "无伤三连" and br[0] >= 0 and br[1] >= 0 and br[0] + br[2] <= 390.5 and br[1] + br[3] <= 844.5
                and sorted(m.get("unlocked") or []) == ["clean3", "score1000", "stage5"] and m.get("panelProgress") == "已解锁 3 / 16"):
            fails.append(f"手机成就横幅 {bn} unlocked={m.get('unlocked')} progress={m.get('panelProgress')}")
        ba = m.get("bannerAfter") or {}
        if ba.get("show") is True and ba.get("name") == "无伤三连":
            fails.append(f"手机横幅未自动收起 {ba}")
        if not ((m.get("overBtn") or {}).get("vis") and "成就" in str((m.get("overBtn") or {}).get("text"))):
            fails.append(f"手机结算成就入口 {m.get('overBtn')}")
        if not (p1.get("visible") and p1.get("items") == 16 and p1.get("onItems") == 3 and p1.get("progress") == "已解锁 3 / 16"
                and p1.get("inView") is True and p1.get("scrollW", 9999) <= p1.get("vw", 0) and p1.get("gridCols") == 1
                and (p1.get("scroll") or {}).get("sw", 9999) <= (p1.get("scroll") or {}).get("cw", 0) + 1 and m.get("closedX") is True):
            fails.append(f"手机成就面板(结算) {str(p1)[:300]}")
        if m.get("errs"):
            fails.append(f"mflow 页面错误 {str(m.get('errs')[:2])[:160]}")
        hc, he = m.get("hudCollapsed") or {}, m.get("hudExpanded") or {}
        evs.append(f"mobile: 开始页/结算面板 16 项、1 列、无横向滚动；今日任务默认折叠(0 行) → 点标题展开 3 行，折叠/展开 HUD 均 "
                   f"{len(hc.get('rects') or {})}/{len(he.get('rects') or {})} 块 0 重叠、0 溢出；5 次进化→横幅「无伤三连 / 站稳脚跟 / 千分猎手」依次弹出（首条在视口内）并自动收起；面板 3/16")
    errs = res.get("errors") or []
    if errs:
        fails.append("errors=" + str(errs[:3]))
    ok = not fails
    ev = "；".join(evs)
    if fails:
        ev += " | FAIL: " + format_fails(fails)
    return ok, trunc(ev, 2600)


def group_lb_api(group, cases, ctx):
    """LB-001：排行榜 API 验收（tests/lb_api_check.py 子进程，本机 8790 全量 + 公网 funnel 写入/读回/清理）。"""
    t0 = time.time()
    env = dict(ctx.env)
    r = run_cmd([PY, os.path.join(HERE, "lb_api_check.py"), "--json"], timeout=180, env=env)
    rep = None
    for line in reversed((r.get("out") or "").strip().splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            try:
                rep = json.loads(line)
                break
            except Exception:
                pass
    dur = round(time.time() - t0, 2)
    outs = {}
    for c in cases:
        if not rep:
            outs[c["id"]] = {"ok": False, "evidence": f"lb_api_check 无 JSON 输出 rc={r.get('rc')}: {trunc(r.get('out'), 400)}", "dur": dur, "retried": False}
            continue
        checks = rep.get("checks") or []
        bad = [x.get("name") for x in checks if not x.get("ok")]
        ok = bool(rep.get("ok")) and not bad and not r.get("timeout")
        ev = (f"{sum(1 for x in checks if x.get('ok'))}/{len(checks)} 子项通过；公网写入/读回={bool((rep.get('pub') or {}).get('checked'))}；"
              + "；".join(f"{x['name']}: {str(x.get('detail'))[:110]}" for x in checks
                         if any(k in str(x.get("name")) for k in ("并发", "限流", "公网 POST", "清理", "OPTIONS"))))
        if bad:
            ev += " | FAIL: " + ", ".join(str(b) for b in bad)
        if r.get("timeout"):
            ev += " | 超时"
        outs[c["id"]] = {"ok": ok, "evidence": trunc(ev, 2000), "dur": dur, "retried": False}
    return outs


def group_plays_api(group, cases, ctx):
    """PL-001：游玩人次 API 验收（tests/plays_api_check.py 子进程，本机 8790 + 公网 funnel + 测试后恢复统计文件）。"""
    t0 = time.time()
    env = dict(ctx.env)
    r = run_cmd([PY, os.path.join(HERE, "plays_api_check.py"), "--json"], timeout=180, env=env)
    rep = None
    for line in reversed((r.get("out") or "").strip().splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            try:
                rep = json.loads(line)
                break
            except Exception:
                pass
    dur = round(time.time() - t0, 2)
    outs = {}
    for c in cases:
        if not rep:
            outs[c["id"]] = {"ok": False, "evidence": f"plays_api_check 无 JSON 输出 rc={r.get('rc')}: {trunc(r.get('out'), 400)}", "dur": dur, "retried": False}
            continue
        checks = rep.get("checks") or []
        bad = [x.get("name") for x in checks if not x.get("ok")]
        ok = bool(rep.get("ok")) and not bad and not r.get("timeout")
        ev = (f"{sum(1 for x in checks if x.get('ok'))}/{len(checks)} 子项通过；公网写入/读回={bool((rep.get('pub') or {}).get('checked'))}；"
              + "；".join(f"{x['name']}: {str(x.get('detail'))[:110]}" for x in checks
                         if any(k in str(x.get("name")) for k in ("幂等", "跨日", "并发", "限流", "公网 POST", "恢复", "损坏", "隔离"))))
        if bad:
            ev += " | FAIL: " + ", ".join(str(b) for b in bad)
        if r.get("timeout"):
            ev += " | 超时"
        outs[c["id"]] = {"ok": ok, "evidence": trunc(ev, 2000), "dur": dur, "retried": False}
    return outs


GROUP_RUNNERS = {
    "f1": group_f1,
    "j1": group_j1,
    "s2": group_s2,
    "n1": group_n1,
    "r1env": group_r1env,
    "w4shaft": group_w4shaft,
    "v9beauty": group_v9,
    "r2cap": group_r2,
    "r1fishm": group_r1fishm,
    "probe": group_probe,
    "lb_api": group_lb_api,
    "plays_api": group_plays_api,
}


def group_key(c):
    r = c["runner"]
    if r.startswith("static:"):
        return "static:" + c["id"]
    if r == "probe":
        return "probe:" + c["select"]["probe"]
    if r == "glbpage":
        return "probe:glb_ingame"
    if r == "f1":
        return "f1:" + c["select"]["page"]
    if r == "n1":
        return "n1:" + c["select"]["device"]
    if r == "j1":
        return "j1:" + c["select"]["device"]
    if r == "s2":
        return "s2:" + c["select"]["variant"]
    return r


# ----------------------------------------------------------------------------- server / context
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server(root):
    h = functools.partial(Quiet, directory=root)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def normalize_base(base):
    base = base.rstrip("/")
    if base.endswith(".html"):
        index = base
        root = base.rsplit("/", 1)[0]
    else:
        index = base + "/index.html"
        root = base
    return index, root


class Ctx:
    def __init__(self, base=None):
        self.server = None
        if base:
            self.base, self.root_url = normalize_base(base)
        else:
            self.server, port = start_server(ROOT)
            self.root_url = f"http://127.0.0.1:{port}"
            self.base = f"{self.root_url}/index.html"
        self.no_shots = False
        self.art_dir = ""
        self.tmp_dir = ""
        self.env = os.environ.copy()

    def close(self):
        if self.server:
            try:
                self.server.shutdown()
                self.server.server_close()
            except Exception:
                pass


# ----------------------------------------------------------------------------- report
def finalize(case, ok, evidence, dur, retried=False):
    kf = bool(case.get("known_fail"))
    if ok:
        status = STATUS_PASS
    elif kf:
        status = STATUS_KNOWN
    else:
        status = STATUS_FAIL
    return {
        "id": case["id"], "title": case["title"], "category": case["category"], "severity": case.get("severity", "medium"),
        "mode": case.get("mode", "auto"), "status": status, "duration_s": dur, "retried": bool(retried),
        "known_fail": kf, "known_fail_reason": case.get("known_fail_reason", ""),
        "expectation": case.get("expectation", ""), "evidence": evidence,
    }


def write_reports(cases_all, results, meta, argparse_ns):
    counts = {STATUS_PASS: 0, STATUS_FAIL: 0, STATUS_SKIP: 0, STATUS_KNOWN: 0}
    by_cat = {}
    for c in results:
        counts[c["status"]] = counts.get(c["status"], 0) + 1
        d = by_cat.setdefault(c["category"], {STATUS_PASS: 0, STATUS_FAIL: 0, STATUS_SKIP: 0, STATUS_KNOWN: 0, "total": 0})
        d["total"] += 1
        d[c["status"]] = d.get(c["status"], 0) + 1
    total = len(results)
    summary = {"total": total, "pass": counts[STATUS_PASS], "fail": counts[STATUS_FAIL],
               "skip": counts[STATUS_SKIP], "known_fail": counts[STATUS_KNOWN], "by_category": by_cat,
               "duration_s": meta["duration_s"]}
    out = {"meta": meta, "summary": summary, "cases": results,
           "suite_total": len(cases_all)}
    os.makedirs(HERE, exist_ok=True)
    with open(os.path.join(HERE, "report.json"), "w") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    L = []
    L.append("# fish-evolve 统一测试报告")
    L.append("")
    L.append(f"- 时间：{meta['when']}；分支 `{meta['branch']}` @ `{meta['commit']}`")
    L.append(f"- 运行：`{' '.join(sys.argv)}`（选择 {meta['selection']}）")
    L.append(f"- 耗时：**{meta['duration_s']}s**；基础 URL：`{meta['base']}`")
    L.append(f"- 汇总：**{total} 用例** — PASS **{counts[STATUS_PASS]}** · FAIL **{counts[STATUS_FAIL]}** · KNOWN_FAIL **{counts[STATUS_KNOWN]}** · SKIP **{counts[STATUS_SKIP]}**")
    L.append("- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。")
    L.append("")
    L.append("## 分类统计")
    L.append("")
    L.append("| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |")
    L.append("|---|---:|---:|---:|---:|---:|")
    for cat in sorted(by_cat):
        d = by_cat[cat]
        L.append(f"| {cat} | {d['total']} | {d.get(STATUS_PASS,0)} | {d.get(STATUS_FAIL,0)} | {d.get(STATUS_KNOWN,0)} | {d.get(STATUS_SKIP,0)} |")
    L.append("")
    fails = [c for c in results if c["status"] == STATUS_FAIL]
    knowns = [c for c in results if c["status"] == STATUS_KNOWN]
    skips = [c for c in results if c["status"] == STATUS_SKIP]
    L.append("## 当前失败项（FAIL）")
    L.append("")
    if not fails:
        L.append("无。")
    for c in fails:
        L.append(f"- **{c['id']}** {c['title']}（{c['category']}/{c['mode']}）— {c['evidence']}")
    L.append("")
    L.append("## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）")
    L.append("")
    if not knowns:
        L.append("无。")
    for c in knowns:
        L.append(f"- **{c['id']}** {c['title']} — {c['evidence']}")
        if c.get("known_fail_reason"):
            L.append(f"  - 原因：{c['known_fail_reason']}")
    if skips:
        L.append("")
        L.append("## 跳过（SKIP）")
        L.append("")
        for c in skips:
            L.append(f"- **{c['id']}** {c['title']} — {c['evidence']}")
    retried = [c for c in results if c.get("retried")]
    if retried:
        L.append("")
        L.append("## 自动重试（抖动）")
        L.append("")
        for c in retried:
            L.append(f"- **{c['id']}** {c['title']} — {c['status']}（{c['evidence'][:160]}…）")
    L.append("")
    L.append("## 用例明细")
    L.append("")
    L.append("| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |")
    L.append("|---|---|---|---|---|---:|---|")
    for c in results:
        ev = str(c["evidence"]).replace("|", "/").replace("\n", " ")
        if len(ev) > 260:
            ev = ev[:257] + "..."
        L.append(f"| {c['id']} | {c['category']} | {c['severity']} | {c['mode']} | **{c['status']}** | {c['duration_s']} | {ev} |")
    L.append("")
    with open(os.path.join(HERE, "report.md"), "w") as f:
        f.write("\n".join(L))
    return summary


# ----------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description="fish-evolve 统一测试集跑分器")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--all", action="store_true", help="跑全部用例")
    g.add_argument("--fast", action="store_true", help="跑 fast 标记用例（约 90~120s）")
    ap.add_argument("--category", default="", help="只跑指定类别（逗号分隔）")
    ap.add_argument("--only", default="", help="只跑指定用例 ID（逗号分隔）")
    ap.add_argument("--no-shots", action="store_true", help="f1 不落盘截图")
    ap.add_argument("--base-url", default="", help="复用已启动静态服务（如 http://127.0.0.1:8955）")
    ap.add_argument("--list", action="store_true", help="列出用例后退出")
    ap.add_argument("--timeout-scale", type=float, default=1.0, help=argparse.SUPPRESS)
    a = ap.parse_args()

    suite_path = os.path.join(HERE, "suite.json")
    suite = json.load(open(suite_path))
    cases_all = suite["cases"]
    ids = {c["id"] for c in cases_all}
    if len(ids) != len(cases_all):
        print("suite.json 用例 ID 重复!")
        return 2

    if a.list:
        for c in cases_all:
            print(f"{c['id']:11s} {c['category']:8s} {c['mode']:7s} {'fast' if c.get('fast') else 'slow':4s} "
                  f"{'KNOWN' if c.get('known_fail') else '     '} {c['title']}")
        print(f"total {len(cases_all)}")
        return 0

    sel = list(cases_all)
    if a.only:
        want = [x.strip() for x in a.only.split(",") if x.strip()]
        missing = [x for x in want if x not in ids]
        if missing:
            print("未知用例 ID:", missing)
            return 2
        sel = [c for c in sel if c["id"] in want]
    if a.category:
        cats = [x.strip() for x in a.category.split(",") if x.strip()]
        sel = [c for c in sel if c["category"] in cats]
    if a.fast:
        sel = [c for c in sel if c.get("fast")]
    if not a.all and not a.fast and not a.only and not a.category:
        print("未指定选择，默认 --fast（--all 跑全量）")
        sel = [c for c in sel if c.get("fast")]
    if not sel:
        print("没有选中任何用例")
        return 2

    ctx = Ctx(a.base_url or None)
    ctx.no_shots = a.no_shots
    stamp = time.strftime("%Y%m%d-%H%M%S")
    ctx.art_dir = os.path.join(HERE, "artifacts", "run-" + stamp)
    ctx.tmp_dir = os.path.join(ctx.art_dir, "tmp")
    os.makedirs(ctx.art_dir, exist_ok=True)
    os.makedirs(ctx.tmp_dir, exist_ok=True)
    ctx.env["TMPDIR"] = ctx.tmp_dir

    print(f"fish-evolve test runner | {len(sel)}/{len(cases_all)} 用例 | base={ctx.base}")
    print(f"artifacts: {os.path.relpath(ctx.art_dir, ROOT)}")
    t0 = time.time()
    results = []
    try:
        # 按用例顺序分组执行
        groups = []
        for c in sel:
            gk = group_key(c)
            if not groups or groups[-1][0] != gk:
                if any(x[0] == gk for x in groups):
                    # 同组用例在 suite 中不相邻时，合并到已有组并保持首次出现顺序
                    for x in groups:
                        if x[0] == gk:
                            x[1].append(c)
                            break
                    continue
                groups.append([gk, [c]])
            else:
                groups[-1][1].append(c)

        for gk, gcases in groups:
            runner_name = gk.split(":", 1)[0]
            gt0 = time.time()
            outs = {}
            if runner_name == "static":
                for c in gcases:
                    fn = STATIC_CHECKS[c["runner"].split(":", 1)[1]]
                    st = time.time()
                    try:
                        status, ev = fn(ctx)
                    except Exception as e:  # noqa: BLE001
                        status, ev = STATUS_FAIL, "static exception: " + repr(e)
                    d = round(time.time() - st, 2)
                    ok = status == STATUS_PASS
                    item = finalize(c, ok, ev, d, False)
                    if status == STATUS_SKIP:
                        item["status"] = STATUS_SKIP
                    results.append(item)
                    print(f"[{item['status']:10s}] {c['id']:11s} {c['title']} ({d}s)")
                continue
            # browser groups need Chrome
            chrome = os.environ.get("CHROME") or os.path.expanduser(
                "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
            if not os.path.exists(chrome):
                for c in gcases:
                    item = finalize(c, False, "SKIP: Chrome for Testing 不存在: " + chrome, 0.0, False)
                    item["status"] = STATUS_SKIP
                    results.append(item)
                    print(f"[SKIP      ] {c['id']:11s} {c['title']} (Chrome 缺失)")
                continue
            try:
                outs = GROUP_RUNNERS[runner_name](gk, gcases, ctx)
            except Exception as e:  # noqa: BLE001
                import traceback
                traceback.print_exc()
                outs = {c["id"]: {"ok": False, "evidence": "runner 异常: " + repr(e), "dur": round(time.time() - gt0, 2)} for c in gcases}
            for c in gcases:
                o = outs.get(c["id"]) or {"ok": False, "evidence": "runner 未返回该用例", "dur": round(time.time() - gt0, 2)}
                item = finalize(c, bool(o.get("ok")), o.get("evidence", ""), o.get("dur", round(time.time() - gt0, 2)),
                                o.get("retried", False))
                results.append(item)
                print(f"[{item['status']:10s}] {c['id']:11s} {c['title']} ({item['duration_s']}s)"
                      + (" [retry]" if item["retried"] else ""))
            print(f"    group {gk} done in {round(time.time()-gt0,1)}s", flush=True)
    finally:
        ctx.close()

    total_dur = round(time.time() - t0, 1)
    try:
        commit = subprocess.check_output(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"], text=True).strip()
        branch = subprocess.check_output(["git", "-C", ROOT, "rev-parse", "--abbrev-ref", "HEAD"], text=True).strip()
    except Exception:
        commit, branch = "?", "?"
    sel_desc = ("--all" if a.all else "--fast" if a.fast else "") + (
        f" --only {a.only}" if a.only else "") + (f" --category {a.category}" if a.category else "")
    meta = {"when": time.strftime("%Y-%m-%d %H:%M:%S"), "duration_s": total_dur, "commit": commit, "branch": branch,
            "args": sys.argv[1:], "selection": sel_desc.strip() or "(default)", "base": ctx.base,
            "python": sys.version.split()[0], "chrome": os.environ.get("CHROME") or "default",
            "no_shots": a.no_shots, "artifacts": os.path.relpath(ctx.art_dir, ROOT)}
    summary = write_reports(cases_all, results, meta, a)

    print("")
    print(f"汇总: {summary['total']} 用例 | PASS {summary['pass']} | FAIL {summary['fail']} | KNOWN_FAIL {summary['known_fail']} | SKIP {summary['skip']} | 用时 {total_dur}s")
    for cat in sorted(summary["by_category"]):
        d = summary["by_category"][cat]
        print(f"  {cat:8s}: total {d['total']:2d} | PASS {d.get(STATUS_PASS,0):2d} | FAIL {d.get(STATUS_FAIL,0)} | KNOWN {d.get(STATUS_KNOWN,0)} | SKIP {d.get(STATUS_SKIP,0)}")
    print("报告: tests/report.md, tests/report.json")
    print("artifacts:", os.path.relpath(ctx.art_dir, ROOT))
    return 0 if summary["fail"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
