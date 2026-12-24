#!/usr/bin/env python3
"""LB-001：fish-evolve 排行榜 API 验收（纯标准库）。

用法:
  python3 tests/lb_api_check.py                      # 默认：本机 8790 + 公网 funnel 都测
  python3 tests/lb_api_check.py --local-only         # 只测本机（离线环境）
  python3 tests/lb_api_check.py --json               # 只输出 JSON（run_tests.py 用）

被测端点（duel_server.py，独立于 /api/* 账号体系）:
  GET  /fish-evolve/api/leaderboard[?id=<pid>]    -> {ok, entries[<=50 按 score], byLen[<=50 按 len], total, ts[, you]}
  POST /fish-evolve/api/leaderboard  {id,name,score,stage,stageName?,fish,len,bestCombo?}
  OPTIONS 同路径（CORS 预检）

覆盖：POST→GET、同 id 更高分覆盖、低分/同分不覆盖（仅允许改名）、按归一化昵称归并（同名不同 id 低分不新增、
      更高分取高去低、大小写/空白归一、改名冲突不覆盖高分条/更高分合并）、非法 name 被清洗/拒绝、
      id/score/JSON 非法被拒、并发 10 写不坏 JSON（原子写 + 锁）、限流 5 次/10s、CORS 头、
      公网 funnel 实际写入+读回（同名低分/更高分各一次，只留最高分）、测试数据清理（只删 id 以 lbtest- 开头的条目）。
"""
import argparse
import json
import os
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

LOCAL_DEFAULT = "http://127.0.0.1:8790/fish-evolve/api/leaderboard"
PUBLIC_DEFAULT = "https://mac-mini.tail6d387b.ts.net/fish-evolve/api/leaderboard"
LB_FILE_DEFAULT = os.path.expanduser("~/agent-lab/word-duel/server/data/fish_leaderboard.json")
REQ_TIMEOUT = 8.0


def req(url, method="GET", body=None, headers=None, raw=False, timeout=REQ_TIMEOUT):
    """返回 (status, headers(lowercase dict), parsed_json_or_None, text)。网络错误 status=None。"""
    data = None
    hdrs = dict(headers or {})
    if body is not None:
        if raw:
            data = body if isinstance(body, bytes) else body.encode("utf-8")
        else:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            hdrs.setdefault("Content-Type", "application/json")
    r = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            text = resp.read().decode("utf-8", "replace")
            hs = {k.lower(): v for k, v in resp.headers.items()}
            try:
                js = json.loads(text)
            except Exception:
                js = None
            return resp.status, hs, js, text
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        hs = {k.lower(): v for k, v in (e.headers or {}).items()}
        try:
            js = json.loads(text)
        except Exception:
            js = None
        return e.code, hs, js, text
    except Exception as e:  # noqa: BLE001
        return None, {}, None, repr(e)


def get_entry(api, pid, headers=None):
    st, hs, js, _ = req(api + "?id=" + pid, headers=headers)
    if st != 200 or not js:
        return None, st, hs
    for e in js.get("entries") or []:
        if e.get("id") == pid:
            return e, st, hs
    return None, st, hs


def name_key(raw):
    """测试侧昵称归一化（与后端 lb_name_key 同口径：压缩空白 + trim + 大小写不敏感）。"""
    return " ".join(str(raw or "").split()).casefold()


def clean_test_entries(lb_file, prefix="lbtest-"):
    """从数据文件里删掉测试条目（原子写；服务端每次请求都重新读文件）。返回删除条数。"""
    try:
        with open(lb_file, encoding="utf-8") as f:
            doc = json.load(f)
    except FileNotFoundError:
        return 0
    except Exception:
        return -1
    ents = doc.get("entries") if isinstance(doc, dict) else doc
    if not isinstance(ents, list):
        return -1
    keep = [e for e in ents if not (isinstance(e, dict) and str(e.get("id", "")).startswith(prefix))]
    removed = len(ents) - len(keep)
    if removed:
        payload = json.dumps({"v": 1, "updated": int(time.time()), "entries": keep},
                             ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        fd, tmp = tempfile.mkstemp(prefix=".lbapicheck.", suffix=".tmp", dir=os.path.dirname(lb_file))
        with os.fdopen(fd, "wb") as f:
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, lb_file)
    return removed


def run(local, public, lb_file, local_only=False):
    run_id = time.strftime("%m%d%H%M%S") + "-" + str(os.getpid() % 1000)
    pre = "lbtest-" + run_id
    checks = []

    def add(name, ok, detail=""):
        checks.append({"name": name, "ok": bool(ok), "detail": str(detail)[:400]})

    def xff(tag):
        # 仅本机回环（127.0.0.1）会被 client_ip() 采信 X-Forwarded-For；用它给每个子用例分配独立限速桶
        return {"X-Forwarded-For": "10.%d.%d.%d" % ((abs(hash(tag)) >> 8) % 200 + 1, (abs(hash(tag)) >> 16) % 250 + 1, len(tag) % 250 + 1)}

    # ---------------- 本机端点 ----------------
    api = local
    st, hs, js, text = req(api)
    add("GET ok + CORS", st == 200 and js and js.get("ok") is True and isinstance(js.get("entries"), list)
        and hs.get("access-control-allow-origin") == "*", f"status={st} acao={hs.get('access-control-allow-origin')} total={(js or {}).get('total')}")

    st, hs, js, text = req(api, "OPTIONS", headers={"Origin": "https://huangtomn-glitch.github.io",
                                                    "Access-Control-Request-Method": "POST",
                                                    "Access-Control-Request-Headers": "content-type"})
    acam = (hs.get("access-control-allow-methods") or "")
    acah = (hs.get("access-control-allow-headers") or "")
    add("OPTIONS 预检 204 + CORS", st == 204 and hs.get("access-control-allow-origin") == "*" and "POST" in acam
        and "content-type" in acah.lower(), f"status={st} methods={acam} headers={acah}")

    # POST 新条目 → GET 读回
    a = {"id": pre + "-a", "name": "深海测试员#2026", "score": 4321, "stage": 2, "stageName": "阶段1 · 小型鱼",
         "fish": "鞍斑蝴蝶鱼", "len": 2.04, "bestCombo": 5}
    st, hs, js, _ = req(api, "POST", a, headers=xff("a"))
    e1 = (js or {}).get("entry") or {}
    add("POST 新条目 → 200 updated", st == 200 and js and js.get("ok") is True and js.get("updated") is True
        and e1.get("score") == 4321 and e1.get("name") == a["name"] and isinstance(e1.get("ts"), int) and e1.get("ts") > 0,
        f"status={st} updated={(js or {}).get('updated')} rank={(js or {}).get('rank')} entry={e1}")
    g, _, _ = get_entry(api, a["id"], xff("ga"))
    fields = ("id", "name", "score", "stage", "stageName", "fish", "len", "bestCombo", "ts")
    add("GET 读回字段齐全（9 字段）", g is not None and all(k in g for k in fields) and g.get("score") == 4321
        and abs((g.get("len") or 0) - 2.04) < 1e-6, f"entry={g}")

    # 同 id 更高分 → 覆盖
    b = {"id": a["id"], "name": a["name"], "score": 9000, "stage": 3, "stageName": "阶段2 · 中型鱼",
         "fish": "蓝唐王鱼", "len": 3.1, "bestCombo": 8}
    st, hs, js, _ = req(api, "POST", b, headers=xff("a2"))
    g2, _, _ = get_entry(api, a["id"], xff("gb"))
    add("同 id 更高分覆盖（含阶段/鱼名/体长/连击）", st == 200 and js and js.get("updated") is True and g2 is not None
        and g2.get("score") == 9000 and g2.get("stage") == 3 and g2.get("fish") == "蓝唐王鱼"
        and abs(g2.get("len") - 3.1) < 1e-6 and g2.get("bestCombo") == 8, f"status={st} entry={g2}")

    # 同 id 低分/同分 → 不覆盖
    c = {"id": a["id"], "name": a["name"], "score": 100, "stage": 0, "stageName": "阶段1 · 小型鱼",
         "fish": "沙丁鱼", "len": 1.0, "bestCombo": 1}
    st, hs, js, _ = req(api, "POST", c, headers=xff("a3"))
    g3, _, _ = get_entry(api, a["id"], xff("gc"))
    add("同 id 低分不覆盖", st == 200 and js and js.get("ok") is True and (js.get("updated") is False)
        and g3 is not None and g3.get("score") == 9000 and g3.get("stage") == 3 and g3.get("fish") == "蓝唐王鱼"
        and abs(g3.get("len") - 3.1) < 1e-6, f"status={st} updated={(js or {}).get('updated')} entry={g3}")
    d = dict(c, score=9000)
    st, hs, js, _ = req(api, "POST", d, headers=xff("a4"))
    g4, _, _ = get_entry(api, a["id"], xff("gd"))
    add("同 id 同分不覆盖", st == 200 and js and js.get("updated") is False and g4 and g4.get("stage") == 3
        and g4.get("bestCombo") == 8, f"updated={(js or {}).get('updated')} entry={g4}")

    # 改名（低分请求里带新名字）：成绩不动、名字同步
    rn = dict(c, name="改名<测试>")
    st, hs, js, _ = req(api, "POST", rn, headers=xff("a5"))
    g5, _, _ = get_entry(api, a["id"], xff("ge"))
    add("低分改名：名字同步（去标签）、成绩不动", st == 200 and js and js.get("renamed") is True and g5 and g5.get("name") == "改名"
        and g5.get("score") == 9000, f"renamed={(js or {}).get('renamed')} entry={g5}")

    # ---- 按昵称归并：同一昵称在榜上只保留最高分的一条 ----
    # (1) 同名不同 id：低分不新增（updated=false + reason/note）；更高分取高去低（替换旧条目，total 不变）
    nm = "同名归并#M1"
    st, hs, js, _ = req(api, "POST", {"id": pre + "-m1", "name": nm, "score": 7000, "stage": 2,
                                     "stageName": "阶段1 · 小型鱼", "fish": "沙丁鱼", "len": 2.0, "bestCombo": 2}, headers=xff("m1"))
    add("同名不同 id：首个 id 建档", st == 200 and js and js.get("updated") is True and (js.get("entry") or {}).get("id") == pre + "-m1",
        f"status={st} entry={(js or {}).get('entry')}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-m2", "name": nm, "score": 5000, "len": 1.5}, headers=xff("m2"))
    st2, _, gj, _ = req(api)
    same = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key(nm)]
    total_nm = (gj or {}).get("total")
    add("同名不同 id 低分：不新增（updated=false + reason/note），榜上仍只有 7000 那条",
        st == 200 and js and js.get("updated") is False and js.get("reason") == "same_name_occupied" and js.get("note")
        and (js.get("entry") or {}).get("id") == pre + "-m1" and len(same) == 1 and same[0].get("score") == 7000,
        f"status={st} updated={(js or {}).get('updated')} reason={(js or {}).get('reason')} note={(js or {}).get('note')} same_n={len(same)}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-m3", "name": nm, "score": 8000, "stage": 3,
                                     "stageName": "阶段2 · 中型鱼", "fish": "蓝唐王鱼", "len": 3.3, "bestCombo": 6}, headers=xff("m3"))
    st2, _, gj, _ = req(api)
    same = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key(nm)]
    same_len = [e for e in (gj or {}).get("byLen") or [] if name_key(e.get("name")) == name_key(nm)]
    ids = {e.get("id") for e in (gj or {}).get("entries") or []}
    add("同名不同 id 更高分：取高去低（替换为高分条，旧 id 下榜，entries/byLen 同名仅一条，total 不变）",
        st == 200 and js and js.get("updated") is True and js.get("reason") == "same_name_merged"
        and (js.get("entry") or {}).get("id") == pre + "-m3" and (js.get("entry") or {}).get("score") == 8000
        and len(same) == 1 and same[0].get("id") == pre + "-m3" and same[0].get("score") == 8000
        and len(same_len) == 1 and same_len[0].get("id") == pre + "-m3"
        and pre + "-m1" not in ids and pre + "-m2" not in ids and (gj or {}).get("total") == total_nm,
        f"status={st} updated={(js or {}).get('updated')} reason={(js or {}).get('reason')} entry={(js or {}).get('entry')} same={same} total={total_nm}->{(gj or {}).get('total')}")

    # (2) 同名大小写/空白归一：'Deep Sea#X' 与 '  deep   sea#x  ' 视为同一昵称
    st, hs, js, _ = req(api, "POST", {"id": pre + "-c1", "name": "Deep Sea#X", "score": 6000, "len": 2.2}, headers=xff("c1"))
    add("归一化：大小写混合昵称建档", st == 200 and js and js.get("updated") is True, f"status={st} entry={(js or {}).get('entry')}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-c2", "name": "  deep   sea#x  ", "score": 5000, "len": 2.4}, headers=xff("c2"))
    st2, _, gj, _ = req(api)
    same = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key("Deep Sea#X")]
    add("归一化：大小写/多余空白同名低分 → updated=false 不新增（同名仅一条，保留原写法）",
        st == 200 and js and js.get("updated") is False and js.get("reason") == "same_name_occupied"
        and len(same) == 1 and same[0].get("id") == pre + "-c1" and same[0].get("score") == 6000 and same[0].get("name") == "Deep Sea#X",
        f"status={st} updated={(js or {}).get('updated')} reason={(js or {}).get('reason')} same={same}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-c2", "name": "DEEP  SEA#x", "score": 7000, "len": 2.8}, headers=xff("c2b"))
    st2, _, gj, _ = req(api)
    same = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key("Deep Sea#X")]
    ids = {e.get("id") for e in (gj or {}).get("entries") or []}
    add("归一化：同名（大小写/空白不同）更高分 → 取高去低，合并为一条（新 id/分数/写法）",
        st == 200 and js and js.get("updated") is True and js.get("reason") == "same_name_merged"
        and (js.get("entry") or {}).get("id") == pre + "-c2" and (js.get("entry") or {}).get("score") == 7000
        and len(same) == 1 and same[0].get("id") == pre + "-c2" and same[0].get("score") == 7000
        and same[0].get("name") == "DEEP SEA#x" and pre + "-c1" not in ids,
        f"status={st} updated={(js or {}).get('updated')} reason={(js or {}).get('reason')} same={same}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-c2", "name": "deep sea#x", "score": 6500}, headers=xff("c2c"))
    st2, _, gj, _ = req(api)
    gc2 = next((e for e in (gj or {}).get("entries") or [] if e.get("id") == pre + "-c2"), None)
    same = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key("Deep Sea#X")]
    add("归一化：同 id 仅改大小写/空白写法（低分）→ renamed=true、成绩不动、仍只一条",
        st == 200 and js and js.get("updated") is False and js.get("renamed") is True
        and gc2 and gc2.get("name") == "deep sea#x" and gc2.get("score") == 7000 and len(same) == 1,
        f"status={st} updated={(js or {}).get('updated')} renamed={(js or {}).get('renamed')} entry={gc2} same_n={len(same)}")
    # 同 id 高分覆盖已有（分数与体长一起更新）
    st, hs, js, _ = req(api, "POST", {"id": pre + "-c2", "name": "deep sea#x", "score": 7500, "len": 3.0}, headers=xff("c2d"))
    g75, _, _ = get_entry(api, pre + "-c2", xff("c2e"))
    add("归一化后同 id 更高分覆盖已有（7500 覆盖 7000，连同体长）", st == 200 and js and js.get("updated") is True
        and g75 and g75.get("score") == 7500 and abs((g75.get("len") or 0) - 3.0) < 1e-6, f"status={st} entry={g75}")

    # (3) 改名冲突：新名已被更高分占用 → 不覆盖高分条、保留原名；分数超过时才合并
    req(api, "POST", {"id": pre + "-r1", "name": "冲突甲", "score": 9000, "len": 3.0}, headers=xff("r1"))
    req(api, "POST", {"id": pre + "-r2", "name": "冲突乙", "score": 4000, "len": 2.0}, headers=xff("r2"))
    req(api, "POST", {"id": pre + "-r3", "name": "冲突丙", "score": 3000, "len": 1.8}, headers=xff("r3"))
    st, hs, js, _ = req(api, "POST", {"id": pre + "-r2", "name": "冲突甲", "score": 2500}, headers=xff("r2b"))
    st2, _, gj, _ = req(api)
    ga = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key("冲突甲")]
    gb = next((e for e in (gj or {}).get("entries") or [] if e.get("id") == pre + "-r2"), None)
    add("改名冲突（低分）：新名被更高分占用 → 不改名不覆盖（renamed=false、reason=name_taken、原名/成绩不变、高分条唯一）",
        st == 200 and js and js.get("updated") is False and js.get("renamed") is False and js.get("reason") == "name_taken" and js.get("note")
        and gb and gb.get("name") == "冲突乙" and gb.get("score") == 4000
        and len(ga) == 1 and ga[0].get("id") == pre + "-r1" and ga[0].get("score") == 9000,
        f"status={st} updated={(js or {}).get('updated')} renamed={(js or {}).get('renamed')} reason={(js or {}).get('reason')} r2={gb} 甲={ga}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-r3", "name": "冲突甲", "score": 5000}, headers=xff("r3b"))
    st2, _, gj, _ = req(api)
    ga = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key("冲突甲")]
    gc = next((e for e in (gj or {}).get("entries") or [] if e.get("id") == pre + "-r3"), None)
    add("改名冲突（分高但不及占名高分）：不覆盖 冲突甲(9000)、不改名（保留 冲突丙）但自己成绩更新 5000",
        st == 200 and js and js.get("updated") is True and js.get("renamed") is False and js.get("reason") == "name_taken"
        and gc and gc.get("name") == "冲突丙" and gc.get("score") == 5000
        and len(ga) == 1 and ga[0].get("id") == pre + "-r1" and ga[0].get("score") == 9000,
        f"status={st} updated={(js or {}).get('updated')} renamed={(js or {}).get('renamed')} reason={(js or {}).get('reason')} r3={gc} 甲={ga}")
    total_r = (gj or {}).get("total") or 0
    st, hs, js, _ = req(api, "POST", {"id": pre + "-r2", "name": "冲突甲", "score": 9500, "len": 3.6}, headers=xff("r2c"))
    st2, _, gj, _ = req(api)
    ga = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key("冲突甲")]
    ids = {e.get("id") for e in (gj or {}).get("entries") or []}
    add("改名冲突（分更高）：合并同名高分条（只留 9500 这条，旧高分 id 下榜，total-1）",
        st == 200 and js and js.get("updated") is True and js.get("renamed") is True and js.get("reason") == "same_name_merged"
        and (js.get("entry") or {}).get("id") == pre + "-r2" and (js.get("entry") or {}).get("score") == 9500
        and len(ga) == 1 and ga[0].get("id") == pre + "-r2" and ga[0].get("score") == 9500
        and pre + "-r1" not in ids and pre + "-r2" in ids
        and (gj or {}).get("total") == total_r - 1,
        f"status={st} updated={(js or {}).get('updated')} renamed={(js or {}).get('renamed')} reason={(js or {}).get('reason')} 甲={ga} total={total_r}->{(gj or {}).get('total')}")

    st, hs, gj, _ = req(api)
    ekeys = [name_key(e.get("name")) for e in (gj or {}).get("entries") or []]
    lkeys = [name_key(e.get("name")) for e in (gj or {}).get("byLen") or []]
    add("归并后榜面：entries/byLen 归一化昵称无重复，total 与条数一致",
        len(ekeys) == len(set(ekeys)) and len(lkeys) == len(set(lkeys))
        and ((gj or {}).get("total") == len(ekeys) if len(ekeys) < 50 else (gj or {}).get("total", 0) >= 50),
        f"entries={len(ekeys)} uniq={len(set(ekeys))} byLen={len(lkeys)} uniq={len(set(lkeys))} total={(gj or {}).get('total')}")

    # 非法 name：清洗（去标签/控制符/零宽）与拒绝（空/纯符号）
    dirty = {"id": pre + "-b", "name": "<b>Hi</b>\x07\u200b <script>alert(1)</script>", "score": 1200, "stage": 1,
             "stageName": "<i>阶段1</i>", "fish": "<u>小丑鱼</u>", "len": 2.1, "bestCombo": 3}
    st, hs, js, _ = req(api, "POST", dirty, headers=xff("b"))
    eb = (js or {}).get("entry") or {}
    add("非法 name 清洗（去 HTML/控制符/零宽）", st == 200 and eb.get("name") == "Hi alert(1)" and "<" not in json.dumps(eb, ensure_ascii=False)
        and ">" not in json.dumps(eb, ensure_ascii=False) and "\x07" not in json.dumps(eb) and "\u200b" not in json.dumps(eb, ensure_ascii=False)
        and eb.get("fish") == "小丑鱼", f"status={st} name={eb.get('name')!r} fish={eb.get('fish')!r}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-c", "name": "   <>>  ", "score": 10}, headers=xff("c"))
    add("空/纯符号 name 被拒 400", st == 400 and js and js.get("ok") is False and js.get("error"), f"status={st} body={str(js)[:120]}")
    long_name = "一二三四五六七八九十甲乙丙丁戊己庚辛壬癸"
    st, hs, js, _ = req(api, "POST", {"id": pre + "-d", "name": long_name, "score": 10}, headers=xff("d"))
    en = (js or {}).get("entry") or {}
    add("name 超长截断到 16 字", st == 200 and en.get("name") == long_name[:16] and len(en.get("name") or "") == 16,
        f"len={len(en.get('name') or '')} name={en.get('name')!r}")
    st, hs, js, _ = req(api, "POST", {"id": "x", "name": "短id", "score": 1}, headers=xff("e"))
    add("非法 id 被拒 400", st == 400 and js and js.get("ok") is False, f"status={st}")
    st, hs, js, _ = req(api, "POST", {"id": pre + "-f", "name": "坏分数", "score": "abc"}, headers=xff("f"))
    add("非法 score 被拒 400", st == 400 and js and js.get("ok") is False, f"status={st}")
    st, hs, js, _ = req(api, "POST", "{not json", headers=dict(xff("g"), **{"Content-Type": "application/json"}), raw=True)
    add("非法 JSON 被拒 400", st == 400 and js and js.get("ok") is False, f"status={st}")

    # 并发 10 写：10 个线程同时 POST 不同 id（各自独立 XFF 桶）
    results = [None] * 10

    def worker(i):
        body = {"id": pre + "-p%02d" % i, "name": "并发%02d" % i, "score": 50000 + i, "stage": i % 5,
                "stageName": "阶段%d · 并行" % (i % 4 + 1), "fish": "沙丁鱼", "len": 1.5 + i * 0.1, "bestCombo": i}
        results[i] = req(api, "POST", body, headers=xff("p%d" % i))

    ths = [threading.Thread(target=worker, args=(i,)) for i in range(10)]
    t0 = time.time()
    for t in ths:
        t.start()
    for t in ths:
        t.join()
    dur = time.time() - t0
    ok_post = sum(1 for r in results if r[0] == 200 and r[2] and r[2].get("ok"))
    st, hs, js, _ = req(api + "?id=" + pre + "-p05")
    got_ids = {e.get("id") for e in (js or {}).get("entries") or []}
    parsed = None
    try:
        with open(lb_file, encoding="utf-8") as f:
            doc = json.load(f)
        parsed = len(doc.get("entries") or []) if isinstance(doc, dict) else -1
    except Exception as ex:  # noqa: BLE001
        parsed = "ERR:" + repr(ex)[:60]
    tmp_left = [n for n in os.listdir(os.path.dirname(lb_file)) if n.startswith(".fish_lb.")] if os.path.isdir(os.path.dirname(lb_file)) else []
    all_there = all(pre + "-p%02d" % i in got_ids for i in range(10))
    add("并发 10 写：全部 200、文件仍为合法 JSON、10 条都在、无残留 tmp",
        ok_post == 10 and isinstance(parsed, int) and all_there and not tmp_left,
        f"200={ok_post}/10 dur={dur:.2f}s json_entries={parsed} all_there={all_there} tmp_left={tmp_left}")

    # 限流：同 IP 10 秒内 6 次 POST → 第 6 次 429 + Retry-After
    codes = []
    rl_headers = None
    rl_ip = "10.%d.%d.%d" % (200 + (os.getpid() % 50), int(time.time() * 10) % 250, int(time.time() * 1000) % 250)
    for i in range(6):
        st, hs, js, _ = req(api, "POST", {"id": pre + "-rl", "name": "限流测试", "score": 100 + i}, headers={"X-Forwarded-For": rl_ip})
        codes.append(st)
        if st == 429:
            rl_headers = hs
    add("限流：同 IP 10s 内 ≤5 次（第 6 次 429 + Retry-After）",
        codes[:5] == [200] * 5 and codes[5] == 429 and rl_headers and int(rl_headers.get("retry-after") or 0) >= 1,
        f"codes={codes} retry-after={(rl_headers or {}).get('retry-after')}")

    # ---------------- 公网 funnel ----------------
    pub = {"checked": False}
    if not local_only:
        st, hs, js, text = req(public)
        pub["get"] = st
        ok_pub = st == 200 and js and js.get("ok") is True and hs.get("access-control-allow-origin") == "*"
        add("公网 GET 200 + CORS", ok_pub, f"status={st} acao={hs.get('access-control-allow-origin')} total={(js or {}).get('total')}")
        if ok_pub:
            pid = pre + "-pub"
            pub_name = "公网验收#" + run_id.replace("-", "")[-8:]      # 每次运行唯一昵称（≤16 字），不碰真实同名记录
            body = {"id": pid, "name": pub_name, "score": 24680, "stage": 4, "stageName": "阶段1 · 小型鱼",
                    "fish": "花斑拟鳞鲀", "len": 2.6, "bestCombo": 6}
            st, hs, js, _ = req(public, "POST", body)
            ok_w = st == 200 and js and js.get("ok") is True and (js.get("entry") or {}).get("id") == pid
            add("公网 POST 写入", ok_w, f"status={st} updated={(js or {}).get('updated')} rank={(js or {}).get('rank')} err={(js or {}).get('error')}")
            # 同名第二次（不同 id、低分 24,000）→ updated=false + 说明；GET 该昵称仅一条 = 24,680
            pid2 = pre + "-pub2"
            st2, hs2, js2, _ = req(public, "POST", dict(body, id=pid2, score=24000))
            st3, _, gj, _ = req(public)
            pub_same = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key(pub_name)]
            add("公网 POST 同名低分（不同 id）：updated=false + 说明；GET 该昵称只有一条 24,680",
                st2 == 200 and js2 and js2.get("updated") is False and js2.get("reason") == "same_name_occupied" and js2.get("note")
                and len(pub_same) == 1 and pub_same[0].get("id") == pid and pub_same[0].get("score") == 24680,
                f"status={st2} updated={(js2 or {}).get('updated')} reason={(js2 or {}).get('reason')} same={pub_same}")
            # 同名第三次（不同 id、更高分 25,000）→ 取高去低：GET 该昵称仅一条 25,000（新 id），旧 id 下榜
            pid3 = pre + "-pub3"
            st4, hs4, js4, _ = req(public, "POST", dict(body, id=pid3, score=25000))
            st5, _, gj, _ = req(public)
            pub_same = [e for e in (gj or {}).get("entries") or [] if name_key(e.get("name")) == name_key(pub_name)]
            pub_ids = {e.get("id") for e in (gj or {}).get("entries") or []}
            add("公网 POST 同名高分（不同 id）：取高去低 → GET 该昵称只有一条 25,000（新 id）",
                st4 == 200 and js4 and js4.get("updated") is True and js4.get("reason") == "same_name_merged"
                and len(pub_same) == 1 and pub_same[0].get("id") == pid3 and pub_same[0].get("score") == 25000
                and pid not in pub_ids and pid2 not in pub_ids,
                f"status={st4} updated={(js4 or {}).get('updated')} reason={(js4 or {}).get('reason')} same={pub_same}")
            st, hs, js, _ = req(public + "?id=" + pid3)
            you = (js or {}).get("you") or {}
            hit = any(e.get("id") == pid3 and e.get("score") == 25000 for e in (js or {}).get("entries") or [])
            add("公网 GET 读回自己（entries + you.rank）", st == 200 and hit and you.get("rank", 0) >= 1,
                f"status={st} hit={hit} you_rank={you.get('rank')} total={(js or {}).get('total')}")
            pub["checked"] = True
        else:
            add("公网 POST 写入", False, "公网 GET 不通，跳过写入")

    # ---------------- 清理测试数据 ----------------
    removed = clean_test_entries(lb_file, "lbtest-")
    st, hs, js, _ = req(api)
    leftovers = [e.get("id") for e in (js or {}).get("entries") or [] if str(e.get("id", "")).startswith("lbtest-")]
    add("清理测试数据（lbtest-*）并复核", removed >= 0 and not leftovers, f"removed={removed} leftovers={leftovers[:5]}")

    ok = all(c["ok"] for c in checks)
    return {"ok": ok, "checks": checks, "local": local, "public": public, "pub": pub, "run": run_id}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--local", default=os.environ.get("LB_LOCAL_URL", LOCAL_DEFAULT))
    ap.add_argument("--public", default=os.environ.get("LB_PUBLIC_URL", PUBLIC_DEFAULT))
    ap.add_argument("--lb-file", default=os.environ.get("LB_FILE", LB_FILE_DEFAULT))
    ap.add_argument("--local-only", action="store_true")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    res = run(a.local, a.public, a.lb_file, a.local_only)
    if a.json:
        print(json.dumps(res, ensure_ascii=False))
        return 0 if res["ok"] else 1
    for c in res["checks"]:
        print(("PASS " if c["ok"] else "FAIL ") + c["name"] + " | " + c["detail"])
    print("LB-001:", "PASS" if res["ok"] else "FAIL", "| checks", sum(1 for c in res["checks"] if c["ok"]), "/", len(res["checks"]))
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
