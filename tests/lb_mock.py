#!/usr/bin/env python3
"""LB-002/LB-003/LB-004 用的本地 mock 排行榜 + 游玩人次 API（纯标准库；仅测试与截图用，不参与线上）。

行为与 duel_server 的 /fish-evolve/api/{leaderboard,plays} 对齐（GET/POST/OPTIONS + CORS），数据在内存里：
  GET  leaderboard -> {ok, entries(按 score 前 50), byLen(按 len 前 50), total, ts, you?}
  POST leaderboard -> 按归一化昵称归并（同名只留最高分一条；同 id 更高分覆盖；返回 updated/renamed/reason/note/entry/rank/total）
  GET  plays       -> {ok, plays, today, players, days, ts}（样例 12,480 / 56 / 3,421 / 142）
  POST plays {id?} -> 同 id 当天只计一次（匿名每次计 1）；返回 {ok, plays, today, players, days, counted, ts}
LbMock(merge_names=False) 可模拟旧的「只按 id 去重」后端（原样返回同名多条，供 LB-005 前端防御性归并测试）。
自带 6 条样例数据；记录收到的 POST（供前端探针断言）。可当脚本直接跑：
  python3 tests/lb_mock.py --port 8965 [--seed 0]
"""
import argparse
import json
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CORS = (("Access-Control-Allow-Origin", "*"), ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type"), ("Access-Control-Max-Age", "86400"))

PLAYS_PATH = "/fish-evolve/api/plays"
PLAYS_SEED = {"plays": 12480, "today": 56, "players": 3421, "days": 142}

SAMPLE = [
    {"id": "sample-0001", "name": "深海旅人#0412", "score": 24680, "stage": 9, "stageName": "阶段2 · 中型鱼", "fish": "翱翔蓑鲉", "len": 3.94, "bestCombo": 9, "ts": 1797900001},
    {"id": "sample-0002", "name": "珊瑚游侠#7788", "score": 18240, "stage": 7, "stageName": "阶段2 · 中型鱼", "fish": "花斑拟鳞鲀", "len": 3.02, "bestCombo": 7, "ts": 1797900002},
    {"id": "sample-0003", "name": "潮汐观测员#1024", "score": 13560, "stage": 6, "stageName": "阶段1 · 小型鱼", "fish": "蓝唐王鱼", "len": 2.71, "bestCombo": 11, "ts": 1797900003},
    {"id": "sample-0004", "name": "月光信使#3366", "score": 9870, "stage": 5, "stageName": "阶段1 · 小型鱼", "fish": "黄尾笛鲷", "len": 2.42, "bestCombo": 6, "ts": 1797900004},
    {"id": "sample-0005", "name": "沉船潜行者#5566", "score": 6540, "stage": 4, "stageName": "阶段1 · 小型鱼", "fish": "新月锦鱼", "len": 2.28, "bestCombo": 4, "ts": 1797900005},
    {"id": "sample-0006", "name": "星砂拾贝人#8899", "score": 3210, "stage": 8, "stageName": "阶段2 · 中型鱼", "fish": "青点鹦嘴鱼", "len": 4.20, "bestCombo": 3, "ts": 1797900006},
]


def _name_key(name):
    """昵称归一化（与线上 lb_name_key 同口径）：压缩空白 + trim + 大小写不敏感。"""
    return re.sub(r"\s+", " ", str(name or "")).strip().casefold()


def _rank_key(e):
    return (-e["score"], e["ts"], e["id"])


def _dedupe(entries):
    """按归一化昵称归并：同一昵称只保留最高分的一条（同分取更早 ts、再按 id），保持首次出现顺序。"""
    best, order = {}, []
    for e in entries:
        k = _name_key(e["name"])
        cur = best.get(k)
        if cur is None:
            best[k] = e
            order.append(k)
        elif _rank_key(e) < _rank_key(cur):
            best[k] = e
    return [best[k] for k in order]


class LbMock:
    def __init__(self, seed=True, port=0, plays_seed=None, merge_names=True):
        self.entries = [dict(e) for e in SAMPLE] if seed else []
        self.posts = []
        self.lock = threading.Lock()
        self.requests = []
        self.merge_names = merge_names   # False = 模拟旧的「只按 id 去重」后端（LB-005 前端防御性归并测试用）
        self.srv = None
        self.port = port
        self._t = None
        # ---- 游玩人次（与排行榜完全独立的内存计数）----
        if plays_seed is not None:
            self.plays = dict(plays_seed)
        elif seed:
            self.plays = dict(PLAYS_SEED)
        else:
            self.plays = {"plays": 0, "today": 0, "players": 0, "days": 0}
        self.play_ids = set()       # 当天已计过人次的 id
        self.play_posts = []        # 收到的 POST /plays 请求体
        self.play_gets = 0          # 收到的 GET /plays 次数

    # ---- 数据（与线上 API 同一套排序/名次口径）----
    def _ents(self):
        return _dedupe(self.entries) if self.merge_names else self.entries

    def _sorted(self, key):
        return sorted(self._ents(), key=lambda e: (-e[key], e["ts"], e["id"]))

    def _rank(self, ent):
        me = (-ent["score"], ent["ts"], ent["id"])
        return 1 + sum(1 for e in self._ents() if (-e["score"], e["ts"], e["id"]) < me)

    def get(self, pid=""):
        with self.lock:
            ents = self._ents()
            by_score = [dict(e) for e in sorted(ents, key=_rank_key)[:50]]
            by_len = [dict(e) for e in self._sorted("len")[:50]]
            out = {"ok": True, "entries": by_score, "byLen": by_len, "total": len(ents), "ts": int(time.time())}
            if pid:
                mine = next((e for e in ents if e["id"] == pid), None)
                if mine:
                    out["you"] = {"rank": self._rank(mine), "entry": dict(mine)}
            return out

    def post(self, body):
        pid = str(body.get("id") or "")
        if len(pid) < 6:
            return 400, {"ok": False, "error": "id 不合法"}
        name = str(body.get("name") or "").strip()[:16]
        if not name:
            return 400, {"ok": False, "error": "昵称不能为空"}
        try:
            score = int(float(body.get("score")))
        except Exception:
            return 400, {"ok": False, "error": "score 不合法"}
        with self.lock:
            fresh = {"id": pid, "name": name, "score": score, "stage": int(body.get("stage") or 0),
                     "stageName": str(body.get("stageName") or "")[:24], "fish": str(body.get("fish") or "")[:24],
                     "len": round(float(body.get("len") or 0), 2), "bestCombo": int(body.get("bestCombo") or 0),
                     "ts": int(time.time())}
            updated, renamed, reason, note = False, False, "", ""
            key = _name_key(name)
            if self.merge_names:
                # 与 duel_server.lb_post 同口径：按归一化昵称归并，同名只留最高分一条
                ents = _dedupe(self.entries)
                cur = next((e for e in ents if e["id"] == pid), None)
                target = next((e for e in ents if e["id"] != pid and _name_key(e["name"]) == key), None)
                if cur is None:
                    if target is None:
                        ents.append(fresh)
                        inst, updated = fresh, True
                    elif score > target["score"]:
                        ents[ents.index(target)] = fresh
                        inst, updated = fresh, True
                        reason, note = "same_name_merged", f"同名已有 {target['score']} 分，本次 {score} 分更高：只保留最高分"
                    else:
                        inst = target
                        reason, note = "same_name_occupied", f"同名已有 {target['score']} 分，本次 {score} 分未超过：不新增记录"
                elif score > cur["score"]:
                    if target is not None and score <= target["score"]:
                        cur.update(dict(fresh, name=cur["name"]))
                        inst, updated = cur, True
                        reason, note = "name_taken", f"昵称「{name}」已被 {target['score']} 分的记录占用：未改名，保留原名「{cur['name']}」"
                    else:
                        if target is not None:
                            ents.remove(target)
                            reason, note = "same_name_merged", f"昵称「{name}」原 {target['score']} 分记录被本次 {score} 分合并"
                        renamed = name != cur["name"]
                        cur.update(fresh)
                        inst, updated = cur, True
                else:
                    inst = cur
                    if key == _name_key(cur["name"]):
                        if name != cur["name"]:
                            cur["name"] = name
                            renamed = True
                    elif target is not None:
                        reason, note = "name_taken", f"昵称「{name}」已被 {target['score']} 分的记录占用：未改名，保留原名「{cur['name']}」"
                    else:
                        cur["name"] = name
                        renamed = True
                self.entries = _dedupe(ents)
            else:
                cur = next((e for e in self.entries if e["id"] == pid), None)
                if cur is None:
                    self.entries.append(fresh)
                    cur, updated = fresh, True
                elif score > cur["score"]:
                    cur.update(fresh)
                    updated = True
                inst = cur
            self.posts.append({"body": dict(body), "updated": updated, "reason": reason})
            return 200, {"ok": True, "updated": updated, "renamed": renamed, "entry": dict(inst),
                         "rank": self._rank(inst), "total": len(self._ents()), "reason": reason, "note": note}

    # ---- 游玩人次（与线上 API 同一口径：plays/today/players/days；同 id 同天只计一次）----
    def get_plays(self):
        with self.lock:
            self.play_gets += 1
            return dict({"ok": True}, **self.plays, ts=int(time.time()))

    def post_plays(self, body):
        pid = body.get("id")
        if pid is None or pid == "":
            pid = ""
        elif not isinstance(pid, str) or len(pid) < 6 or len(pid) > 64:
            return 400, {"ok": False, "error": "id 不合法"}
        with self.lock:
            self.play_posts.append({"body": dict(body)})
            counted = False
            if pid:
                if pid not in self.play_ids:
                    self.play_ids.add(pid)
                    counted = True
            else:
                counted = True
            if counted:
                self.plays["plays"] += 1
                self.plays["today"] += 1
                if pid:
                    self.plays["players"] += 1
                self.plays["days"] = max(1, self.plays["days"])
            return 200, dict({"ok": True}, **self.plays, counted=counted, ts=int(time.time()))

    # ---- HTTP ----
    def start(self):
        mock = self

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):
                pass

            def _send(self, code, data):
                raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.send_header("Cache-Control", "no-store")
                for k, v in CORS:
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(raw)

            def do_OPTIONS(self):
                mock.requests.append(("OPTIONS", self.path))
                self.send_response(204)
                for k, v in CORS:
                    self.send_header(k, v)
                self.send_header("Content-Length", "0")
                self.end_headers()

            def do_GET(self):
                mock.requests.append(("GET", self.path))
                if self.path.split("?")[0] == PLAYS_PATH:
                    return self._send(200, mock.get_plays())
                pid = ""
                if "id=" in self.path:
                    pid = self.path.split("id=", 1)[1].split("&", 1)[0]
                self._send(200, mock.get(pid))

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                try:
                    body = json.loads(self.rfile.read(n) or b"{}")
                except Exception:
                    return self._send(400, {"ok": False, "error": "bad json"})
                mock.requests.append(("POST", self.path))
                if self.path.split("?")[0] == PLAYS_PATH:
                    code, data = mock.post_plays(body if isinstance(body, dict) else {})
                    return self._send(code, data)
                code, data = mock.post(body)
                self._send(code, data)

        self.srv = ThreadingHTTPServer(("127.0.0.1", self.port), H)
        self.srv.daemon_threads = True
        self.port = self.srv.server_address[1]
        self._t = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self._t.start()
        return self.url

    @property
    def url(self):
        return f"http://127.0.0.1:{self.port}/fish-evolve/api/leaderboard"

    @property
    def plays_url(self):
        return f"http://127.0.0.1:{self.port}{PLAYS_PATH}"

    def stop(self):
        if self.srv:
            try:
                self.srv.shutdown()
                self.srv.server_close()
            except Exception:
                pass
            self.srv = None


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8965)
    ap.add_argument("--no-seed", action="store_true")
    a = ap.parse_args()
    m = LbMock(seed=not a.no_seed, port=a.port)
    print("mock leaderboard:", m.start(), flush=True)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        m.stop()
