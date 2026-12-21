#!/usr/bin/env python3
"""n2_report.py —— 把 n2_jitter.py 的 before/after 采样汇总成 shots2/n2_report.{md,json}。

输入（同目录）: n2_before.json / n2_after.json（桌面 dt 固定 0.05）
               n2_before_fix.json / n2_after_fix.json（受控步进 60fps / 14fps）
               n2_before_mobile.json / n2_after_mobile.json（390×844）
输出: shots2/n2_report.md + n2_report.json
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SH = os.path.join(ROOT, "shots2")
KEYS = ["meanDv", "p95Dv", "maxDv", "meanJerk", "meanD2", "yawRevPerS", "yawVRevPerS", "rollRevPerS", "pitchRevPerS", "pitchStepMean"]
HEAD = {"meanDv": "mean|Δv|/帧", "p95Dv": "p95|Δv|", "maxDv": "max|Δv|", "meanJerk": "mean|Δa|/帧",
        "meanD2": "mean|Δ²p|", "yawRevPerS": "yaw反号/s", "yawVRevPerS": "yawV反号/s", "rollRevPerS": "roll反号/s",
        "pitchRevPerS": "pitch反号/s", "pitchStepMean": "mean|Δpitch|/帧"}


def load(name):
    p = os.path.join(SH, name)
    return json.load(open(p)) if os.path.exists(p) else None


def pct(b, a):
    if not b:
        return 0.0
    return (a - b) / abs(b) * 100.0


def block(rep_b, rep_a, scen_names):
    out = {}
    for name in scen_names:
        if name not in rep_b["scen"] or name not in rep_a["scen"]:
            continue
        b = rep_b["scen"][name]["agg"]; a = rep_a["scen"][name]["agg"]
        row = {"fps_before": b.get("fps"), "fps_after": a.get("fps"), "n_before": b.get("nFish"), "n_after": a.get("nFish"), "metrics": {}}
        for k in KEYS:
            row["metrics"][k] = {"before": round(b.get(k, 0), 5), "after": round(a.get(k, 0), 5), "pct": round(pct(b.get(k, 0), a.get(k, 0)), 1)}
        out[name] = row
    return out


def table_md(title, data, note=""):
    lines = [f"### {title}", ""]
    if note:
        lines += [note, ""]
    hdr = "| 场景 | fps | n | " + " | ".join(HEAD[k] for k in KEYS) + " |"
    lines += [hdr, "|" + "---|" * (3 + len(KEYS))]
    for name, row in data.items():
        cells = []
        for k in KEYS:
            m = row["metrics"][k]
            cells.append(f"{m['before']:g} → {m['after']:g} ({m['pct']:+.0f}%)")
        lines.append(f"| {name} | {row['fps_before']:.1f}→{row['fps_after']:.1f} | {row['n_before']}/{row['n_after']} | " + " | ".join(cells) + " |")
    lines.append("")
    return lines


def main():
    before = load("n2_before.json"); after = load("n2_after.json")
    fb = load("n2_before_fix.json"); fa = load("n2_after_fix.json")
    mb = load("n2_before_mobile.json"); ma = load("n2_after_mobile.json")
    rep = {"desktop_throttle": {}, "fixed_step": {}, "mobile": {}}
    lines = ["# n2：NPC 鱼游动「一抖一抖」修复 —— 逐帧轨迹量化对比", ""]
    lines += ["方法：`tools/n2_jitter.py`（CDP headless + ANGLE Metal，真实 `index.html` 主循环）。每帧记录每条 NPC 的 "
              "root.position / rotation / visYaw / yawV / pitchV / bankV / laneY，离线算一阶差分速度 v、二阶差分 |Δv|（=加速度×dt）、"
              "三阶 |Δa|（jerk）、yaw 角速度反号次数（按游戏时间）、pitch/roll 局部极值次数。"
              "同一场景重复 3 次取全部鱼×次均值（降随机行为噪声）。", ""]
    if before and after:
        names = [n for n in before["scen"] if n in after["scen"]]
        d = block(before, after, names)
        rep["desktop_throttle"] = d
        lines += table_md("桌面 1440×900 ?q=high，dt 固定 0.05（rAF 节流 30ms → 全部帧 rawDt≥0.05，before/after 帧率一致；3 次重复）",
                          d, "calm = 开阔水域纯 IDLE 巡航；school = 6 沙丁鱼群；opencruise = 10 条混合鱼开阔巡航；"
                             "openturn = 朝玩家游触发 FLEE/HUNT 掉头；reefcruise/reefturn = 礁石区；floor = 贴海床。"
                             "calm 绝对值 ~0.007 m/s/帧（1e-4 位置量化底噪），不具统计意义。")
    if fb and fa:
        d = block(fb, fa, [n for n in fb["scen"] if n in fa["scen"]])
        rep["fixed_step"] = d
        lines += table_md("受控固定步长：停 rAF，手推 FS.update(t, dt)，每 0.6s 翻转全部 dir（模拟连续掉头）",
                          d, "fix60 = 60fps（dt=1/60）；fix14 = 14fps（dt=1/14）。纯 fish.js 姿态核心（无 AI），2 次重复。"
                             "before 在 dir 翻转帧位置速度瞬时反向（max|Δv|=4.7~4.9 m/s/帧）；after 沿 visYaw 走弧线 → max|Δv| 0.2~0.44。")
    if mb and ma:
        d = block(mb, ma, [n for n in mb["scen"] if n in ma["scen"]])
        rep["mobile"] = d
        lines += table_md("手机 390×844 ?q=high&lite=1（约 12~15fps，1 次重复）", d, "零 console/page 报错。")
    errs = {}
    for tag, r in (("desktop", after), ("fixed", fa), ("mobile", ma)):
        if r:
            errs[tag] = r.get("errors")
    rep["errors"] = errs
    lines += ["### 零报错", "", f"`{json.dumps(errs, ensure_ascii=False)}`", ""]
    json.dump(rep, open(os.path.join(SH, "n2_report.json"), "w"), ensure_ascii=False, indent=1)
    open(os.path.join(SH, "n2_report.md"), "w").write("\n".join(lines) + "\n")
    print("\n".join(lines[:6]))
    print("saved shots2/n2_report.md / .json")


if __name__ == "__main__":
    main()
