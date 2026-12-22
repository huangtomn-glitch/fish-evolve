#!/usr/bin/env python3
"""ui2_probe.py —— 高级感 UI（v5.9）开始页 + HUD 重叠矩阵探针。

只读 index.html（真实页面），4 个视口（390×844 / 360×640 / 844×390 / 1280×800）：
  1) 开始页（未点按钮）：封面各块 rect / 是否出屏 / 横向滚动 / 按钮可点与文案 / 标题字体与溢出；
  2) 游戏内 HUD：复用 tests/probes.py 的 HUD_JS（同时点亮 隐蔽条+锁区条+连击+警告条+4 位分数+锁定条）与 HUD_JS_HINT，
     输出逐块 rect、两两重叠、出屏、--tl-b；
  3) --shots DIR：落盘 start_{w}x{h}.png / hud_{w}x{h}.png（可选）。

用法：python3 tools/ui2_probe.py [--base http://127.0.0.1:8765/index.html] [--out shots2/ui2_probe.json] [--shots shots2]
      不传 --base 时自起静态服务（与 tests/run_tests.py 相同方式）。
"""
import argparse
import asyncio
import json
import os
import sys
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
sys.path.insert(0, os.path.join(ROOT, "tools"))

from probes import HUD_JS, HUD_JS_HINT, HUD_VIEWS, _errs, _wait_boot  # noqa: E402
from f1_regression import Browser  # noqa: E402

START_JS = r"""(() => {
  const q = (s) => document.querySelector(s);
  const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return {x:+r.x.toFixed(1),y:+r.y.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)}; };
  const vw = innerWidth, vh = innerHeight;
  const startEl = document.getElementById('start');
  const btn = document.getElementById('btn-start');
  const scs = getComputedStyle(startEl), bcs = btn ? getComputedStyle(btn) : null;
  const en = q('#start .ct-en'), zh = q('#start .ct-zh'), tips = q('#start .cover-tips');
  const blocks = {};
  for (const sel of ['#start .cover-kicker','#start .cover-title','#start .ct-en','#start .ct-zh','#start .cover-rule',
                     '#start .cover-desc','#start .cover-cta','#start .cover-tips','#start .cover-ver']) blocks[sel.replace('#start ','')] = R(q(sel));
  const outOfView = Object.entries(blocks).filter(([k, v]) => v && (v.x < -0.5 || v.y < -0.5 || v.x + v.w > vw + 0.5 || v.y + v.h > vh + 0.5)).map(([k]) => k);
  const br = btn ? btn.getBoundingClientRect() : null;
  const hitEl = br ? document.elementFromPoint(Math.min(vw - 2, Math.max(2, br.x + br.width / 2)), Math.min(vh - 2, Math.max(2, br.y + br.height / 2))) : null;
  const hit = hitEl ? (hitEl.closest('#btn-start') ? 'btn-start' : (hitEl.id || hitEl.tagName)) : null;
  return JSON.stringify({
    vw, vh, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
    start: { display: scs.display, backdrop: scs.backdropFilter || scs.webkitBackdropFilter || '', bg: (scs.backgroundImage || '').slice(0, 160), bgColor: scs.backgroundColor },
    btn: R(btn), btnText: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : null, btnDisabled: btn ? btn.disabled : null,
    btnHit: hit, btnStyle: bcs ? { color: bcs.color, radius: bcs.borderRadius, fontSize: bcs.fontSize, opacity: bcs.opacity, bg: (bcs.backgroundImage || '').slice(0, 80), transform: bcs.transform } : null,
    enFont: en ? getComputedStyle(en).fontFamily : null, enSize: en ? getComputedStyle(en).fontSize : null, zhSize: zh ? getComputedStyle(zh).fontSize : null,
    enOverflow: en ? +(en.scrollWidth - en.clientWidth).toFixed(1) : null, tipsOverflow: tips ? +(tips.scrollWidth - tips.clientWidth).toFixed(1) : null,
    blocks, outOfView,
    startTextHasArrow: (document.getElementById('start').innerText || '').indexOf('\u2192') >= 0,
  });
})()"""


async def probe_view(base_index, w, h, shots_dir):
    b = Browser(w, h, f"ui2-probe-{w}x{h}")
    out = {"view": [w, h], "errors": []}
    await b.start()
    try:
        await b.goto(base_index + "?q=high")
        out["boot"] = await _wait_boot(b)
        await asyncio.sleep(2.6)                      # 等开始页入场动画（≤1.2s）收尾
        out["start"] = await b.ev(START_JS)
        if shots_dir:
            await b.shot(os.path.join(shots_dir, f"ui2_probe_start_{w}x{h}.png"))
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(1.3)                      # 等 HUD 入场动画（≤0.6s）收尾
        if shots_dir:
            await b.shot(os.path.join(shots_dir, f"ui2_probe_hud_{w}x{h}.png"))
        out["hud_toast"] = await b.ev(HUD_JS)
        out["hud_hint"] = await b.ev(HUD_JS_HINT)
        out["errors"] = _errs(b)
    finally:
        await b.close()
    return out


def _summary(view):
    s = view["hud_toast"] or {}
    ov = [o for o in (s.get("overlaps") or [])]
    oov = s.get("outOfView") or []
    st = view.get("start") or {}
    return {"view": view["view"], "boot": view.get("boot"),
            "startOutOfView": st.get("outOfView"), "btn": st.get("btn"), "btnText": st.get("btnText"),
            "btnHit": st.get("btnHit"), "enOverflow": st.get("enOverflow"), "tipsOverflow": st.get("tipsOverflow"),
            "scrollW": st.get("scrollW"),
            "tlB": s.get("tlB"), "hudOverlaps": [[o[0], o[1], o[2], o[3], o[4], o[5]] for o in ov],
            "hudOutOfView": oov, "blocks": list((s.get("out") or {}).keys()), "errors": view.get("errors")}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None)
    ap.add_argument("--out", default=None)
    ap.add_argument("--shots", default=None)
    a = ap.parse_args()
    srv = None
    base = a.base
    if not base:
        import http.server
        import socketserver

        class Quiet(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args, **kw):
                super().__init__(*args, directory=ROOT, **kw)

            def log_message(self, *args):
                pass

        srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Quiet)
        srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    root_url = base.rsplit("/index.html", 1)[0]
    shots = a.shots
    if shots:
        os.makedirs(shots, exist_ok=True)
    t0 = time.time()
    views = []
    for (w, h) in HUD_VIEWS:
        try:
            v = await probe_view(base, w, h, shots)
        except Exception as e:  # noqa: BLE001
            v = {"view": [w, h], "boot": False, "errors": [f"probe exception: {e!r}"], "start": {}, "hud_toast": {}, "hud_hint": {}}
        views.append(v)
        sm = _summary(v)
        print(f"[{w}x{h}] boot={sm['boot']} startOut={sm['startOutOfView']} btn={sm['btn']} text={sm['btnText']!r} hit={sm['btnHit']} "
              f"enOv={sm['enOverflow']} tipsOv={sm['tipsOverflow']} scrollW={sm['scrollW']} tlB={sm['tlB']} "
              f"hudOverlaps={sm['hudOverlaps']} hudOut={sm['hudOutOfView']} errors={sm['errors']}")
    res = {"base": base, "root": root_url, "when": time.strftime("%Y-%m-%d %H:%M:%S"), "dur": round(time.time() - t0, 1),
           "views": views, "summary": [_summary(v) for v in views]}
    if a.out:
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        open(a.out, "w").write(json.dumps(res, ensure_ascii=False, indent=1))
        print("saved:", a.out)
    if srv:
        srv.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
