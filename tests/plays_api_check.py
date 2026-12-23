#!/usr/bin/env python3
"""PL-001：fish-evolve 游玩人次 API 验收（纯标准库）。

用法:
  python3 tests/plays_api_check.py                  # 默认：本机 8790 + 公网 funnel 都测
  python3 tests/plays_api_check.py --local-only     # 只测本机（离线环境）
  python3 tests/plays_api_check.py --json           # 只输出 JSON（run_tests.py 用）

被测端点（duel_server.py，独立于排行榜 / 账号体系）:
  GET  /fish-evolve/api/plays        -> {ok, plays, today, players, days, ts}
  POST /fish-evolve/api/plays {id?}  -> {ok, plays, today, players, days, counted, ts}
  OPTIONS 同路径（CORS 预检）

口径：plays = 累计人次（每计一次 +1）；today = 服务器本地日期当日人次；
      players = 去重玩家数（按 id；匿名上报不新增）；days = 有记录（>0）的天数。
幂等：同一 id 同一（服务器本地）日期只计一次；无 id 的匿名上报每次计 1。

覆盖：GET+CORS、OPTIONS 204、新 id 计 1、同 id 同日幂等、不同 id 累加、匿名每次计 1、
      非法 id / 非法 JSON 400、跨日同 id 再计（days=2）、文件损坏留档 .broken 并重建、
      并发 10 写不坏 JSON/无残留 tmp、限流 10 次/10s（第 11 次 429 + Retry-After）、
      与排行榜隔离（排行榜端点正常且 fish_leaderboard.json 未被改动）、
      公网 funnel 读+写+读回、结束时把 fish_stats.json 恢复测试前原状。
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

LOCAL_DEFAULT = "http://127.0.0.1:8790/fish-evolve/api/plays"
PUBLIC_DEFAULT = "https://mac-mini.tail6d387b.ts.net/fish-evolve/api/plays"
STATS_FILE_DEFAULT = os.path.expanduser("~/agent-lab/word-duel/server/data/fish_stats.json")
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


def snapshot(path):
    """读文件原始字节快照：返回 (是否存在, bytes|None)。"""
    try:
        with open(path, "rb") as f:
            return True, f.read()
    except FileNotFoundError:
        return False, None
    except Exception:
        return False, None


def atomic_write(path, data):
    """同目录临时文件 + fsync + os.replace（与 duel_server 的写入方式一致）。"""
    d = os.path.dirname(path)
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".playsapicheck.", suffix=".tmp", dir=d)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        try:
            if os.path.exists(tmp):
                os.unlink(tmp)
        except OSError:
            pass


def run(local, public, stats_file, lb_file, local_only=False):
    run_id = time.strftime("%m%d%H%M%S") + "-" + str(os.getpid() % 1000)
    pre = "pltest-" + run_id
    checks = []
    today = time.strftime("%Y-%m-%d")

    def add(name, ok, detail=""):
        checks.append({"name": name, "ok": bool(ok), "detail": str(detail)[:420]})

    def xff(tag):
        # 仅本机回环（127.0.0.1）会被 client_ip() 采信 X-Forwarded-For；用它给每个子用例分配独立限速桶
        return {"X-Forwarded-For": "10.%d.%d.%d" % ((abs(hash(tag)) >> 8) % 200 + 1, (abs(hash(tag)) >> 16) % 250 + 1, len(tag) % 250 + 1)}

    def get_stat(headers=None):
        st, hs, js, _ = req(local, headers=headers)
        return js if isinstance(js, dict) else {}

    existed, snap = snapshot(stats_file)
    broken_path = stats_file + ".broken"
    broken_existed = os.path.exists(broken_path)
    _, lb_snap = snapshot(lb_file)
    pub = {"checked": False}

    try:
        # ---------------- 本机端点 ----------------
        st, hs, js, _ = req(local)
        j = js or {}
        ints_ok = all(isinstance(j.get(k), int) and not isinstance(j.get(k), bool) for k in ("plays", "today", "players", "days"))
        add("GET ok + CORS + 字段齐全（plays/today/players/days 均为整数）",
            st == 200 and j.get("ok") is True and ints_ok and hs.get("access-control-allow-origin") == "*",
            f"status={st} acao={hs.get('access-control-allow-origin')} body={str(js)[:180]}")

        st, hs, js, _ = req(local, "OPTIONS", headers={"Origin": "https://huangtomn-glitch.github.io",
                                                       "Access-Control-Request-Method": "POST",
                                                       "Access-Control-Request-Headers": "content-type"})
        acam = (hs.get("access-control-allow-methods") or "")
        acah = (hs.get("access-control-allow-headers") or "")
        add("OPTIONS 预检 204 + CORS", st == 204 and hs.get("access-control-allow-origin") == "*" and "POST" in acam
            and "content-type" in acah.lower(), f"status={st} methods={acam} headers={acah}")

        # 新 id → counted=true，plays/today/players 各 +1
        s0 = get_stat()
        pa, ta, pla = s0.get("plays", 0), s0.get("today", 0), s0.get("players", 0)
        ida = pre + "-a"
        st, hs, js, _ = req(local, "POST", {"id": ida}, headers=xff("a"))
        j = js or {}
        add("POST 新 id → counted=true，plays/today/players 各 +1",
            st == 200 and j.get("ok") is True and j.get("counted") is True and j.get("plays") == pa + 1
            and j.get("today") == ta + 1 and j.get("players") == pla + 1 and (j.get("days") or 0) >= 1,
            f"status={st} body={str(js)[:220]}")
        st, hs, js2, _ = req(local, headers=xff("g1"))
        j2 = js2 or {}
        add("GET 与 POST 统计一致（plays/today/players/days）",
            st == 200 and all(j2.get(k) == j.get(k) for k in ("plays", "today", "players", "days")),
            f"GET={str(js2)[:180]}")

        # 同 id 同日再 POST → 不重复计
        st, hs, js, _ = req(local, "POST", {"id": ida}, headers=xff("a2"))
        j = js or {}
        add("同 id 同日幂等：counted=false，plays/today/players 不变",
            st == 200 and j.get("ok") is True and j.get("counted") is False and j.get("plays") == pa + 1
            and j.get("today") == ta + 1 and j.get("players") == pla + 1,
            f"status={st} counted={j.get('counted')} plays={j.get('plays')} today={j.get('today')} players={j.get('players')}")

        # 同 id 同日第 3 次仍不重复
        st, hs, js, _ = req(local, "POST", {"id": ida}, headers=xff("a3"))
        j = js or {}
        add("同 id 同日第 3 次仍不重复计", st == 200 and j.get("counted") is False and j.get("plays") == pa + 1,
            f"status={st} counted={j.get('counted')} plays={j.get('plays')}")

        # 不同 id → 累加
        st, hs, js, _ = req(local, "POST", {"id": pre + "-b"}, headers=xff("b"))
        j = js or {}
        add("不同 id 累加：plays/today/players 再各 +1",
            st == 200 and j.get("counted") is True and j.get("plays") == pa + 2 and j.get("today") == ta + 2
            and j.get("players") == pla + 2, f"status={st} body={str(js)[:180]}")

        # 无 id 匿名 → 每次都计 1，不新增玩家
        st1, _, j1, _ = req(local, "POST", {}, headers=xff("anon1"))
        st2, _, j2, _ = req(local, "POST", {}, headers=xff("anon2"))
        j1 = j1 or {}
        j2 = j2 or {}
        add("无 id 匿名上报：每次计 1 人次且不新增玩家",
            st1 == 200 and st2 == 200 and j1.get("counted") is True and j2.get("counted") is True
            and j2.get("plays") == pa + 4 and j2.get("today") == ta + 4 and j2.get("players") == pla + 2,
            f"anon1={str(j1)[:120]} anon2={str(j2)[:120]}")

        # 非法输入
        st, hs, js, _ = req(local, "POST", {"id": "x"}, headers=xff("badid"))
        add("非法 id 被拒 400", st == 400 and (js or {}).get("ok") is False, f"status={st} body={str(js)[:120]}")
        st, hs, js, _ = req(local, "POST", {"id": 12345}, headers=xff("badid2"))
        add("非字符串 id 被拒 400", st == 400 and (js or {}).get("ok") is False, f"status={st} body={str(js)[:120]}")
        st, hs, js, _ = req(local, "POST", "{not json", headers=dict(xff("badj"), **{"Content-Type": "application/json"}), raw=True)
        add("非法 JSON 被拒 400", st == 400 and (js or {}).get("ok") is False, f"status={st} body={str(js)[:120]}")

        # 跨日：把统计文件改成「昨天该 id 玩过 2 次、今天 3 次」，再 POST 同 id → 今日再计 1 次、days 仍 2、players 仍 1
        now = time.time()
        yday_ts = int(now - 86400)
        yday = time.strftime("%Y-%m-%d", time.localtime(yday_ts))
        idd = pre + "-day"
        doc = {"plays": 5, "players": {idd: yday_ts}, "daily": {yday: 2, today: 3}, "updated": yday_ts}
        atomic_write(stats_file, json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        st, hs, jsg, _ = req(local, headers=xff("dayg"))
        jg = jsg or {}
        g_ok = st == 200 and jg.get("plays") == 5 and jg.get("today") == 3 and jg.get("players") == 1 and jg.get("days") == 2
        st, hs, js, _ = req(local, "POST", {"id": idd}, headers=xff("dayp"))
        j = js or {}
        add("跨日：同 id 昨日已玩 → 今日再计一次（today 3→4、plays 5→6、players 仍 1、days 仍 2）",
            g_ok and st == 200 and j.get("counted") is True and j.get("plays") == 6 and j.get("today") == 4
            and j.get("players") == 1 and j.get("days") == 2,
            f"GET before={str(jsg)[:120]} POST after={str(js)[:180]}")

        # 文件损坏：留档 .broken 并从零重建
        if os.path.exists(broken_path) and not broken_existed:
            os.unlink(broken_path)
        atomic_write(stats_file, b"{this is not json")
        st, hs, js, _ = req(local, headers=xff("corruptg"))
        j = js or {}
        ok_c = st == 200 and j.get("ok") is True and j.get("plays") == 0 and j.get("today") == 0 and j.get("players") == 0 and j.get("days") == 0
        bk_ex, bk = snapshot(broken_path)
        add("文件损坏：留档 fish_stats.json.broken 并从零重建（GET 归零、不报错）",
            ok_c and bk_ex and b"not json" in (bk or b""), f"status={st} body={str(js)[:140]} broken={bk_ex}")
        st, hs, js, _ = req(local, "POST", {"id": pre + "-after"}, headers=xff("after"))
        j = js or {}
        add("损坏重建后继续计数（POST → plays 1 / players 1）",
            st == 200 and j.get("counted") is True and j.get("plays") == 1 and j.get("players") == 1,
            f"status={st} body={str(js)[:140]}")

        # 并发 10 写：10 个线程同时 POST 不同 id（各自独立 XFF 桶）
        s0 = get_stat()
        results = [None] * 10

        def worker(i):
            results[i] = req(local, "POST", {"id": pre + "-p%02d" % i}, headers=xff("p%d" % i))

        ths = [threading.Thread(target=worker, args=(i,)) for i in range(10)]
        t0 = time.time()
        for t in ths:
            t.start()
        for t in ths:
            t.join()
        dur = time.time() - t0
        ok_post = sum(1 for r in results if r[0] == 200 and r[2] and r[2].get("ok"))
        counted = sum(1 for r in results if r[2] and r[2].get("counted") is True)
        st, hs, js, _ = req(local, headers=xff("concg"))
        j = js or {}
        tmp_left = [n for n in os.listdir(os.path.dirname(stats_file)) if n.startswith(".fish_stats.")]
        parsed = None
        try:
            with open(stats_file, encoding="utf-8") as f:
                fd = json.load(f)
            parsed = (isinstance(fd, dict) and set(fd.keys()) == {"plays", "players", "daily", "updated"}
                      and len([k for k in (fd.get("players") or {}) if k.startswith(pre + "-p")]) == 10)
        except Exception as ex:  # noqa: BLE001
            parsed = "ERR:" + repr(ex)[:60]
        add("并发 10 写：全部 200 且各计 1 次、文件仍为合法 JSON（4 字段）、10 个 id 都在、无残留 tmp",
            ok_post == 10 and counted == 10 and j.get("plays") == s0.get("plays", 0) + 10
            and j.get("players") == s0.get("players", 0) + 10 and parsed is True and not tmp_left,
            f"200={ok_post}/10 counted={counted} dur={dur:.2f}s delta_plays={j.get('plays', 0) - s0.get('plays', 0)} "
            f"parsed={parsed} tmp_left={tmp_left}")

        # 限流：同 IP 10 秒内 11 次 POST → 第 11 次 429 + Retry-After
        rl_ip = "10.%d.%d.%d" % (200 + (os.getpid() % 50), int(time.time() * 10) % 250, int(time.time() * 1000) % 250)
        codes, rl_headers = [], None
        for i in range(11):
            st, hs, js, _ = req(local, "POST", {"id": pre + "-rl"}, headers={"X-Forwarded-For": rl_ip})
            codes.append(st)
            if st == 429:
                rl_headers = hs
        add("限流：同 IP 10s 内 ≤10 次（第 11 次 429 + Retry-After）",
            codes[:10] == [200] * 10 and codes[10] == 429 and rl_headers and int(rl_headers.get("retry-after") or 0) >= 1,
            f"codes={codes} retry-after={(rl_headers or {}).get('retry-after')}")

        # 与排行榜完全隔离
        lb_local = local.replace("/plays", "/leaderboard")
        st, hs, js, _ = req(lb_local, headers=xff("lbiso"))
        _, lb_now = snapshot(lb_file)
        add("与排行榜隔离：排行榜 GET 正常且 fish_leaderboard.json 未被本测试改动",
            st == 200 and (js or {}).get("ok") is True and lb_snap[1] == lb_now[1],
            f"status={st} lb_total={(js or {}).get('total')} lb_file_unchanged={lb_snap[1] == lb_now[1]}")

        # ---------------- 公网 funnel ----------------
        if not local_only:
            st, hs, js, text = req(public)
            pub["get"] = st
            ok_pub = st == 200 and js and js.get("ok") is True and hs.get("access-control-allow-origin") == "*"
            add("公网 GET 200 + CORS", ok_pub, f"status={st} acao={hs.get('access-control-allow-origin')} body={str(js)[:140]}")
            if ok_pub:
                before = js
                pid = pre + "-pub"
                st, hs, jsp, _ = req(public, "POST", {"id": pid})
                jp = jsp or {}
                ok_w = st == 200 and jp.get("ok") is True and jp.get("counted") is True and jp.get("plays") == before.get("plays", 0) + 1
                add("公网 POST 写入（counted=true、plays+1）", ok_w,
                    f"status={st} counted={jp.get('counted')} before={before.get('plays')} after={jp.get('plays')} err={jp.get('error')}")
                st, hs, jsr, _ = req(public)
                jr = jsr or {}
                add("公网 GET 读回（与 POST 响应一致）",
                    st == 200 and all(jr.get(k) == jp.get(k) for k in ("plays", "today", "players", "days")),
                    f"status={st} GET={str(jsr)[:160]}")
                pub["checked"] = True
            else:
                add("公网 POST 写入（counted=true、plays+1）", False, "公网 GET 不通，跳过写入")
    finally:
        # ---------------- 恢复统计文件原状（真实数据不被测试污染） ----------------
        try:
            if existed:
                atomic_write(stats_file, snap)
            elif os.path.exists(stats_file):
                os.unlink(stats_file)
            if not broken_existed and os.path.exists(broken_path):
                os.unlink(broken_path)
        except Exception:  # noqa: BLE001
            pass

    st, hs, js, _ = req(local)
    j = js if isinstance(js, dict) else {}
    if existed:
        try:
            init = json.loads(snap.decode("utf-8"))
        except Exception:  # noqa: BLE001
            init = {}
        exp = {"plays": init.get("plays", 0), "players": len(init.get("players") or {}),
               "today": (init.get("daily") or {}).get(today, 0),
               "days": sum(1 for v in (init.get("daily") or {}).values() if v > 0)}
        restored = all(j.get(k) == exp[k] for k in exp)
        detail = f"expect={exp} got={ {k: j.get(k) for k in exp} }"
    else:
        restored = st == 200 and j.get("plays") == 0 and j.get("today") == 0 and j.get("players") == 0 and j.get("days") == 0
        detail = f"file_absent→GET={str(js)[:140]}"
    add("清理测试数据：fish_stats.json 恢复测试前原状并复核", restored, detail)

    ok = all(c["ok"] for c in checks)
    return {"ok": ok, "checks": checks, "local": local, "public": public, "pub": pub, "run": run_id}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--local", default=os.environ.get("PLAY_LOCAL_URL", LOCAL_DEFAULT))
    ap.add_argument("--public", default=os.environ.get("PLAY_PUBLIC_URL", PUBLIC_DEFAULT))
    ap.add_argument("--stats-file", default=os.environ.get("PLAY_STATS_FILE", STATS_FILE_DEFAULT))
    ap.add_argument("--lb-file", default=os.environ.get("PLAY_LB_FILE", LB_FILE_DEFAULT))
    ap.add_argument("--local-only", action="store_true")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    res = run(a.local, a.public, a.stats_file, a.lb_file, a.local_only)
    if a.json:
        print(json.dumps(res, ensure_ascii=False))
        return 0 if res["ok"] else 1
    for c in res["checks"]:
        print(("PASS " if c["ok"] else "FAIL ") + c["name"] + " | " + c["detail"])
    print("PL-001:", "PASS" if res["ok"] else "FAIL", "| checks", sum(1 for c in res["checks"] if c["ok"]), "/", len(res["checks"]))
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
