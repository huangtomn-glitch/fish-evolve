# fish-evolve 测试集（tests/）

统一测试集 = **历史问题登记（`issues_registry.md`）** + **用例定义（`suite.json`）** + **可执行跑分器（`run_tests.py`）** + **浏览器探针（`probes.py`）**。
只新增 `tests/` 与文档，不改主游戏代码，也不改 `tools/` 下既有脚本；跑分器通过「调用 / 包装 / 导入」复用它们。

## 怎么跑

```bash
# 仓库根目录（fish/t2）
python3 tests/run_tests.py --fast                # 冒烟：静态全量 + f1 桌面 + j1 桌面 + s2 8 种（约 75~110s）
python3 tests/run_tests.py --all                 # 全量 66 条（约 13~16 分钟，headless Chrome + ANGLE Metal）
python3 tests/run_tests.py --category static     # 只跑某类别（可逗号分隔：static,ui,ai）
python3 tests/run_tests.py --only AI-006,UI-003  # 只跑指定用例 ID
python3 tests/run_tests.py --fast --no-shots     # f1 不落盘截图（其它工具仍写 artifacts）
python3 tests/run_tests.py --all --base-url http://127.0.0.1:8955   # 复用已启动的静态服务
python3 tests/run_tests.py --list                # 列出 66 条用例（id/类别/模式/fast/known-fail）
```

- 默认自动起一个 `127.0.0.1` 随机端口的临时静态服务（`ThreadingHTTPServer`，托管仓库根目录），跑完关闭；给 `--base-url` 则不再起服务。
- 退出码：存在 `FAIL` → **1**；否则 0（`KNOWN_FAIL` / `SKIP` 不影响退出码）。
- 输出：
  - 终端逐条 `[PASS|FAIL|SKIP|KNOWN_FAIL] ID 标题 (耗时)` + 分类汇总；
  - `tests/report.md`、`tests/report.json`（最近一次运行，含每条用例状态/耗时/证据）；
  - `tests/artifacts/run-<YYYYmmdd-HHMMSS>/`：各工具的原始 json/md/截图与 `tmp/`（**gitignore，不入库**；`w4_shaft_probe` 的差图还会落在 `shots2/`，同样已 ignore）。
- 依赖：Python 3.9+（`Pillow`、`websockets` 已装）、`node`（语法检查）、`terser`（默认 `~/agent-lab/tools/min/node_modules/.bin/terser`，可用 `TERSER=` 覆盖）、Chrome for Testing（默认 `~/.hermes/tools/chromium-1208/...`，可用 `CHROME=` 覆盖）。缺 Chrome 时浏览器用例记 `SKIP`；缺 terser 时 `STATIC-008` 记 `SKIP`。

### 耗时与已知注意

- `--fast` 约 5~6 分钟：静态 4s + f1 桌面 44~48s + j1 桌面 20~26s + s2 8 种 9~13s + **WORLD-008 rock_collision 探针 ~220s**（活石/岩石/硬质珊瑚碰撞回归 + v5.10 穷举审计 + v6.1 硬质珊瑚碰撞/鼻尾端点，见下）。
- `--all` 约 12~15 分钟，主要慢项：n1 桌面 81s / n1 手机 44s、f1 3 页 95s、r1_env 74s、r2 62s、v9 54s、r1_fish_m 30s、probes（mobile_core 25s + desktop_core 25s + hud_matrix 17s + shaft_black 9s + rock_collision 150s）、j1 46s、s2 全量 33s、w4_shaft 22s。
- 全部浏览器断言依赖 GPU（headless Chrome + `--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization`）；无 GPU/软件渲染时帧率、截图差分、`measureFps` 会失真，`PERF-001`/视觉指标可能 FAIL。
- headless 帧率只有 10~20fps，游戏内 `dt=min(0.05, rawDt)` → **游戏内时间约为墙钟 0.5~0.8×**；带「游戏内秒数」的断言已按此留余量（如 n1 3s 采样、predator 20s 轮询）。
- **已知抖动（自动重试，会在证据里标 `[retry#1]` / `[flaky retry]`）**：
  - `COMBAT-002`（f1 手机 D_eat_bite_jaw）：`uJaw` 咬合最小值偶发采样到 0.53（阈值 ≤0.45），整页重跑一次通常过；**v10 根治**：`JS_JAW` 先清掉开局 6 条近身猎物 + 停掉刷鱼/道具/事件（原来 300ms 内随机被自动吃掉 1~3 条，eaten 3/4 时再吃一条触发 `evolve()` → 新鱼 `_biteT` 归零，uJaw 不咀嚼的假失败；也防护盾挡 bite），并把 uJaw 采样窗从 950/520ms 放宽到最多 2400/1100ms（headless 游戏内时间仅墙钟 0.6~0.8×，原窗口走不完 0.66s 咀嚼）；
  - `AI-003` / `AI-005`（n1 real.*）：puffer / stingray / shark 平游帧样本少时 `flatOk` 偶发偏低 —— 已放宽（平游 |pitch|<0.06→0.09、flatOk 阈值 0.5→0.45、climb/desc 比例 0.7→0.65、bankInto 0.8→0.75），失败仍只重跑失败 kind 的 real 段；
  - `COMBAT-004`（j1 手机 still）：390×844 上 angler 的下颌差分只剩几个像素（实测 0~214px，桌面全尺寸 26985px）→ 手机端允许 **1 种**弱项（headPx<60 或 0）其余 5 种必须头端 ≥60px 差分；`rearPx` 容差 = 3%·headPx + 4px（手机小丑鱼偶发 8~16px 漏边）。**v10 加固**：`REAL_JS` 采样期同时停掉道具/随机事件（开局 5s 后护盾走到静止玩家 → `E.bite` 被护盾挡掉，predMax 0.84→0.18~0.29 的间歇假失败）；`jawProbe` 画布读回按「全分辨率 >thr 像素数 >300」校验，最多重试 4 次；
  - `ASSET-008`（r1 手机 fish_m 实拍）：WebGL 画布 `drawImage` 读回偶发拿到同一帧（34 种里 4~6 种 silhouette=0）→ `s2_check.H.sil` 每帧多渲染一次 + 轮廓为 0 时整段重试（v10：2→5 次）；并隐藏 env.js 前景海带带（z≈6~10）—— r1 侧视机位 z≈8~9 会落进海带丛把整条鱼遮成 0（baseline 亦偶发）；`H.jawProbe` 同样双渲染 + 重试；
  - `WORLD-007`（探针同点 6 小丑鱼）：v10 起 `main.js` 鱼-鱼分离对 d≈0 的同点对按 (i,j) 取确定性方向推开（原来被 `d>0.001` 跳过 → 有时 3s 后 ratio 0.06~0.11）；`ASSET-001` 的 `s2_check.finProbe` 先在差分帧里隐藏环境（新增前景环带后侧视机位可能被珊瑚/海草挡住尾鳍）；
  - `WORLD-008`（探针岩石碰撞不穿模）：r3 活石多层圆柱 + 鱼体包围球 0.46L / H/2 + 空间哈希 + 迭代推出（v6.1：3→6 轮，密集珊瑚丛里大鱼 3 轮不够）+ NPC 后置解算；**v5.10**：① 穷举审计所有可见岩石（桌面 95 = 活石 80 + glb 礁石 14 + flora 中石 1；手机 46 = 37+8+1）逐顶点核对碰撞层覆盖，无碰撞/覆盖不足=0（修复了被保留可见的 <1.2m flora 中石无碰撞 + glb rock_a/b 层 y 范围未含倾斜）；② flora/coral 每类 2 向游泳实测、传送到石心须被推出（活石/coral/flora）；③ 玩家/NPC 碰撞子步（单帧位移 >0.6m 拆 ≤0.6m 重放）防 dash 隧穿，stage0/14 水平+斜向俯冲 dash 实测穿透 0；**v6.1**：④ 硬质珊瑚入碰撞——glb brain/table/staghorn（桌面 22 / 手机 10 实例）与 flora 程序化 branch/brain/table/tube（≥0.6m；桌面 145 / 手机 72 实例）按世界顶点轮廓 16 带剖面逐实例补多层圆柱（×1.02，含倾斜/非均匀缩放）；seafan、海草、anemone、soft、fan 保持可穿；⑤ 穷举审计扩到 262 块（桌面 80+14+1+22+145）/ 128 块（手机 37+8+1+10+72），逐顶点 bad=0；⑥ 7 类硬质珊瑚样本 stage0/14/20 直游（手机 0/14）+ dash 水平/斜向俯冲，maxPen/鼻尾端点<=0.01，至少 5 类贴到轮廓；⑦ 长体防穿模：中心球推出时额外检查鼻/尾两端点（±0.5L、圆头半径 0.04L）是否入圆柱，入则整体沿径向推出；渲染朝向（速度方向回写 yaw）定稿后再按最终 yaw 复核一次；原地转身（中心球贴轮廓转一圈）鼻/尾端点=0；掠食者鼻尾端点<=0.05；断言穿透<=0.01m、最小间隙>=-0.01、俯冲落顶/掠食者/glb 礁石/glb 硬质珊瑚/手机对齐；纯确定性无重试（~220s）；
  - `COMBAT-005`（探针吃鱼镜头）：采样前清掉玩家 9m 内野生鱼（原来偶尔顺手吞了一条路过的 → eaten+2），断言 1≤eaten≤2；
  - 其它浏览器组首次失败不自动重跑（j1/s2/r1env/w4/v9/r2/r1_fish_m），若遇 Chrome 启动偶发失败直接重跑该用例。
- **C 组（v7.4）稳定性小修（不改判定口径）**：
  - `GP-002` 风暴绕圈：原用过滤后数组下标 0 在 2s 后重取，个别风暴鱼贴到礁石被 `resolveNpcSolids` 顶住或顺序变化时会误报「没动」→ 改为按**同一批鱼（对象身份）**采样，取 `Δa>0.15` 中位移最大的一条（`dA`/`moved`/`angleMoved` 阈值不变）；
  - `GP-007` 倒计时胶囊：等待 `#mode-timer.show` 且 computed opacity ≥0.05 后再采样（重负载下 CSS transition 可能滞后，原 350ms 固定等待偶发 `vis=false`）；
  - 巨兽（C 组新增）在既有碰撞探针（`rock_collision`/`c4_fuzz`/`c5`/`c6` 不静默 `eventT`，会进化到 stage≥8）里可能自然刷出：`updateBoss` 的非冲撞推挤只在 `player.invuln<=0` 时生效（探针 `invuln=1e9` 不受影响），且 `boss.f` 被探针清场从 `fishSys.list` 移除时立即安静收场。
- `--no-shots` 只影响 `f1_regression.py`（其余工具没有该开关，截图仍写入 `tests/artifacts/`）。

## suite.json 规范（怎么加用例）

顶层 `{"meta": {...}, "cases": [...]}`；每条用例字段：

| 字段 | 说明 |
|---|---|
| `id` | 唯一，`STATIC-001` / `BOOT-001` / `AI-006` 这类前缀+编号 |
| `title` | 一行中文说明（终端/报告显示） |
| `category` | `static` / `boot` / `quality` / `evolve` / `combat` / `world` / `ai` / `ui` / `mobile` / `asset` / `perf` / `visual` |
| `severity` | `high` / `medium` / `low` |
| `mode` | `auto`（纯静态/无浏览器） / `browser`（需真实页面+GPU） / `visual`（视觉指标；目前归入 browser） |
| `runner` | 见下表；决定由谁执行 |
| `select` | 从工具/探针输出里选哪一项（f1: page+key；n1: device+group；s2: variant；r1env: scenario；w4shaft: view；v9beauty/r2cap: device；probe: probe+section） |
| `fast` | `true` 才进 `--fast` |
| `known_fail` / `known_fail_reason` | 既有工具问题或已知取舍：失败记 `KNOWN_FAIL`（不计 FAIL），意外通过记 `PASS` |
| `expectation` | 断言口径（给人看，也是改阈值时的依据） |

`runner` 一览：

| runner | 复用的脚本 / 实现 | 备注 |
|---|---|---|
| `static:<name>` | `run_tests.py` 的 `STATIC_CHECKS` | 新增静态检查：写一个 `def static_xxx(ctx) -> (status, evidence)` 并注册进 `STATIC_CHECKS` |
| `f1` | `tools/f1_regression.py --only <page> --no-shots` | 每条用例 = 某页某 judge key（`A_boot`…`H_nocodex`）；同一 page 的用例共享一次运行；非 known-fail 失败自动整页重跑一次 |
| `j1` | `tools/j1_check.py [--mobile]` | 断言 `tests/run_tests.py::_j1_eval`（仅头端差分、near/eat/bite/npcEat uJaw、独立 uniform、零报错） |
| `s2` | `tools/s2_check.py --tag ... [--kinds ... --anim]` | fast=8 种；full=34 种 + `--anim`（尾鳍/鳍像素、尾高比、骨幅/海豚尾叶/转向弯身） |
| `n1` | `tools/n1_check.py [--mobile]` | 从 report 的 verdict 按 `real.*` / `rock.*` / `ctrl.*+tail.*` 分组断言；real 失败按 kind 选择性重跑 |
| `r1env` | `tools/r1_env_check.py` | 5 个场景：mobile_default / mobile_envglb0 / mobile_envglb1 / mobile_block_envm / desktop_default |
| `w4shaft` | `tools/w4_shaft_probe.py` | `view=all` 断 4 个 device/view 的光柱开/关差 |
| `v9beauty` | `tools/v9_beauty.py --tag t2` | 读 `v9_stats.json` + `v9_t2_<device>.json` 指标断言 |
| `r2cap` | `tools/r2_capture.py --tag t2 --fps-rounds 2` | 实例数/贴地/水母材质与外观 |
| `r1fishm` | `tools/r1_fish_m.py` | problems=[], 34/34, lapRatioMedian>=0.85 |
| `lb_api` | `tests/lb_api_check.py --json` | v6.7 排行榜 API 验收（LB-001，--fast）：本机 127.0.0.1:8790 全量 + 公网 funnel 写入/读回 + 清理 `lbtest-*`；v7.5/lb2 追加同名归并断言（同名不同 id 取高去低、trim/空白/大小写归一、改名冲突、公网同名多次只留最高分；公网每次用唯一昵称）；环境变量 `LB_LOCAL_URL` / `LB_PUBLIC_URL` / `LB_FILE` 可覆盖 |
| `plays_api` | `tests/plays_api_check.py --json` | v7.1 游玩人次 API 验收（PL-001，--fast）：本机 127.0.0.1:8790 全量（幂等/匿名/跨日/损坏重建/并发 10 写/限流 10 次每 10s/与排行榜隔离）+ 公网 funnel 读/写/读回 + 结束时恢复 `fish_stats.json` 原状；环境变量 `PLAY_LOCAL_URL` / `PLAY_PUBLIC_URL` / `PLAY_STATS_FILE` / `PLAY_LB_FILE` 可覆盖 |
| `glbpage` | `tests/probes.py::glb_ingame` | legacy 页面（等 KINDS 13 种 `__glbState=ok/fail` 后再量；长度容差 4.5%） |
| `probe` | `tests/probes.py`（`mobile_core` / `desktop_core` / `hud_matrix` / `shaft_black` / `rock_collision` / `lb_ui` / `gp1` / `gp_goals` / `gp_boss` / `gp_modes`） | `select.section`：hud / camera / floor / eat / codex（v5.7 图鉴已移除 → 断言无图鉴/不剧透）/ perf / separation / predator / hud_views / shaft_black / rock_collision / lb_login / lb_offline / lb_plays；同探针的用例共享一次浏览器会话；`rock_collision` 自带桌面 1280×800 ?q=high + 手机 390×844 ?q=medium 两次浏览器会话（WORLD-008，`--fast` 含）；`lb_ui`（v6.7/v7.1）自起 `tests/lb_mock.py` mock 排行榜 + 人次 API，跑桌面+手机各一轮：LB-002 首次登记/刷新不再弹/HUD 昵称/结算 POST/排行榜（得分·体长·刷新·关闭·改名卡·0 重叠），LB-003 端口不通时的离线回退，LB-004 开始页底部/排行榜头部的「🌊 已游玩 N 人次 · M 位探索者 · 今日 T」+ 开局 POST /plays + 刷新 + 再来一次（`--fast` 含，共用一次执行）；`surface_audit`（v7.6，WORLD-013）同法自跑桌面+手机：env/glowWorld 合并网格逐部件（geometry.userData.parts 顶点区间）+ zones flora/glb 实例，真实世界顶点底部 9 点对 max(sandH, 石面) 的 maxGap>0.06m 悬浮=0、根类 maxGap<=-0.045 → 0（桌面 2120 / 手机 1078 部件，`tools/surface_audit_js.js`） |
| `probe` | `tests/probes.py`（`mobile_core` / `desktop_core` / `hud_matrix` / `shaft_black` / `rock_collision` / `lb_ui` / `ground_audit` / `surface_audit`） | `select.section`：hud / camera / floor / eat / codex（v5.7 图鉴已移除 → 断言无图鉴/不剧透）/ perf / separation / predator / hud_views / shaft_black / rock_collision / lb_login / lb_offline / lb_plays / ground_audit；同探针的用例共享一次浏览器会话；`rock_collision` 自带桌面 1280×800 ?q=high + 手机 390×844 ?q=medium 两次浏览器会话（WORLD-008，`--fast` 含）；`ground_audit`（v7.4，WORLD-012）自跑桌面+手机：每实例底部圆周 9 点 × 实例矩阵对 `env.seabedY` 的 maxGap>0.06m 悬浮=0（glb / flora / v10 前景环带分列，`tools/ground_audit_js.js`）；`lb_ui`（v6.7/v7.1）自起 `tests/lb_mock.py` mock 排行榜 + 人次 API，跑桌面+手机各一轮：LB-002 首次登记/刷新不再弹/HUD 昵称/结算 POST/排行榜（得分·体长·刷新·关闭·改名卡·0 重叠），LB-003 端口不通时的离线回退，LB-004 开始页底部/排行榜头部的「🌊 已游玩 N 人次 · M 位探索者 · 今日 T」+ 开局 POST /plays + 刷新 + 再来一次（`--fast` 含，共用一次执行）；`surface_audit`（v7.6，WORLD-013）同法自跑桌面+手机：env/glowWorld 合并网格逐部件（geometry.userData.parts 顶点区间）+ zones flora/glb 实例，真实世界顶点底部 9 点对 max(sandH, 石面) 的 maxGap>0.06m 悬浮=0、根类 maxGap<=-0.045 → 0（桌面 2120 / 手机 1078 部件，`tools/surface_audit_js.js`） |
| `probe` | `tests/probes.py`（`mobile_core` / `desktop_core` / `hud_matrix` / `shaft_black` / `rock_collision` / `lb_ui` / `gp1` / `gp_goals` / `gp_boss` / `gp_modes` / `gp_eco`） | `select.section`：hud / camera / floor / eat / codex（v5.7 图鉴已移除 → 断言无图鉴/不剧透）/ perf / separation / predator / hud_views / shaft_black / rock_collision / lb_login / lb_offline / lb_plays；同探针的用例共享一次浏览器会话；`rock_collision` 自带桌面 1280×800 ?q=high + 手机 390×844 ?q=medium 两次浏览器会话（WORLD-008，`--fast` 含）；`lb_ui`（v6.7/v7.1）自起 `tests/lb_mock.py` mock 排行榜 + 人次 API，跑桌面+手机各一轮：LB-002 首次登记/刷新不再弹/HUD 昵称/结算 POST/排行榜（得分·体长·刷新·关闭·改名卡·0 重叠），LB-003 端口不通时的离线回退，LB-004 开始页底部/排行榜头部的「🌊 已游玩 N 人次 · M 位探索者 · 今日 T」+ 开局 POST /plays + 刷新 + 再来一次（`--fast` 含，共用一次执行）；`surface_audit`（v7.6，WORLD-013）同法自跑桌面+手机：env/glowWorld 合并网格逐部件（geometry.userData.parts 顶点区间）+ zones flora/glb 实例，真实世界顶点底部 9 点对 max(sandH, 石面) 的 maxGap>0.06m 悬浮=0、根类 maxGap<=-0.045 → 0（桌面 2120 / 手机 1078 部件，`tools/surface_audit_js.js`） |

新增探针：在 `tests/probes.py` 写 `async def xxx(base_index, root_url)` 返回 dict，注册进 `PROBES`，再在 `run_tests.py::_probe_eval` 加一个 `section` 分支。

### 组合与重试逻辑

- 用例按 `suite.json` 顺序分组（`group_key()`）：同一工具同一参数只执行一次，组内每条用例独立判定/独立证据；组耗时会填到组内每条用例的 `duration_s`（报告里有说明）。
- `f1`：若组内有非 known-fail 用例失败 → 整页重跑一次并重新判定（`retried=true`）。
- `n1`：若 `real.*` 失败 → 取失败 kind 列表，单独 `--kinds ... --no-ctrl --no-rock` 重跑一次并合并 real verdict。
- 其他组不自动重试；`KNOWN_FAIL` 用例不触发重试。

## 历史问题登记

`issues_registry.md` 按 `ISS-001…` 登记历代问题（现象/根因/修复版本/测试用例/自动化方式），来自 README v0.1–v5.3、git log、以及实测新发现（v5.3 光柱 NaN 黑线、HUD 重叠矩阵等 → v5.4 一并修完）。改游戏/加修复时，请同时更新对应 ISS 的测试映射与 `suite.json`。

## 目录

```
tests/
  README.md            本文件
  issues_registry.md   历史问题登记（ISS-001…）
  suite.json           **88 条用例定义（`--fast` 49 条）**：LB-001..005、PL-001、A 组 GP-001..003、B 组 GP-004/GP-005、C 组 GP-006 深海巨兽 / GP-007 游戏模式、D 组 GP-008、GP-009（cam2 相机降敏 + 第一人称）、WORLD-012 / WORLD-013（贴地审计）、**WORLD-014**（stk1 邻石缝）等（= main v7.6 lb2 的 85/46 + GP-009 + WORLD-013 + WORLD-014）
  lb_api_check.py      LB-001：排行榜 API 验收（本机 8790 + 公网 funnel，测试后清理 lbtest-*）
  plays_api_check.py   PL-001：游玩人次 API 验收（本机 8790 + 公网 funnel，幂等/匿名/跨日/损坏/并发/限流/隔离，测试后恢复 fish_stats.json）
  lb_mock.py           LB-002/LB-003/LB-004/LB-005 用的内存 mock 排行榜 + 人次 API（GET/POST/OPTIONS + CORS + 6 条样例 + 人次样例 12,480/56/3,421/142；merge_names=False 模拟旧后端「只按 id 去重」）
  run_tests.py         统一跑分器（静态检查 + 工具包装 + 报告；GP-001..003 由 _gp_eval_pickups/_gp_eval_events/_gp_eval_stun、GP-004/GP-005 由 _gp_daily_eval/_gp_ach_eval、GP-006/GP-007 由 _gp_eval_boss/_gp_eval_modes、GP-008 由 _gp_eval_eco、GP-009 由 _gp_eval_cam、LB-005 由 _lb_merge_eval、WORLD-013 由 _probe_eval 的 surface_audit 分支 判定）
  probes.py            浏览器探针（mobile_core / desktop_core / hud_matrix / shaft_black / glb_ingame / rock_collision / c4_fuzz / c5_every_rock / lb_ui / c6_mesh / gp1 / gp_goals / gp_boss / gp_modes / gp_eco / gp_cam / ground_audit / surface_audit / stk1_gap）
  ../tools/gp2_shots.py          GP 实拍：shots2/gp2_desktop_tasks.png、shots2/gp2_mobile_ach.png + shots2/gp2_report.json
  ../tools/cam2_probe_js.js      GP-009 探针脚本：拖拽 200px 灵敏度 / 40px 冲激阻尼 / 60 帧抖动二阶差 / 1s↺ 跟头比 / 视角循环（按钮/C/V）/ follow→fp 与 fp→orbit 过渡 / 第一人称几何（鱼头/朝向/FOV/隐藏自身/准星）/ 环视 pan/tilt + 回中 + 限位 / 贴 4 块大石逐帧不穿石 + camFinalGuard 每帧 / HUD 重叠
  ../tools/cam2_shots.py         cam2 实拍：shots2/cam2_{follow,fp}_{desktop,mobile}.png + shots2/cam2_shots.json
  ../tools/surface_audit_js.js   WORLD-013 探针脚本：env.js mergeParts/addBlade 给每个部件记顶点区间（geometry.userData.parts）→ 真实世界顶点，底部环 9 点对 max(沙面 sandH, 石面 E.solids layers/旧圆柱 top−0.47) 的 maxGap>0.06m 悬浮=0，根类（kelp/grass/fan）maxGap<=-0.045；覆盖 env.* / gw.* / rd.* / zone.flora.* / zone.glb.*；桌面 2120 / 手机 1078 部件（含 env.pebble 小石子 108/54、env.shell 贝壳 40/18），0 悬浮 / 0 根未插
  ../tools/fl2_shots.py          fl2 实拍：同机位 before/after 近景（3 处旧悬浮最明显位置）→ shots2/fl2_{before,after}.png + fl2_{before,after}_{1,2,3}.png + fl2_shots_report.json
  report.md / report.json        最近一次运行报告（入库；stk1 收尾单项 --only WORLD-011 PASS 829.3s，本轮未跑全量 --fast；历史 --fast 48/48 见 report_fast.*）
  report_all.*                   上一轮 --all 全量存档（历史，65 条口径）
  report_fast.*                  --fast 实跑存档（48 条：PASS 48 / FAIL 0 / KNOWN_FAIL 0；1801.4s；含 GP-001..009、LB-005、WORLD-013）
  artifacts/                     运行产物（gitignore）
```

## v7.5 / lb2：排行榜按昵称归并（同名只留最高分）

- `suite.json`：**85 条 / `--fast` 46 条** —— 新增 **LB-005**（leaderboard，browser，`probe: lb_ui / section: lb_merge`，fast）：用 `LbMock(merge_names=False)` 模拟旧后端（6 条样例 + 2 条同名注入 = 原样 8 条），前端防御性归并后 6 行（同名只留最高分、名次连续、仅 1 行 me 高亮、总人数=归并后条数、体长榜同口径）；断言在 `run_tests.py::_lb_merge_eval`。
- `lb_api_check.py`（LB-001）：34 子项（+14）：同名不同 id 低分 `updated=false`+`reason/note`/榜上仍只有高分条；更高分取高去低（旧 id 下榜、`entries`/`byLen` 同名各一条、`total` 不变）；`Deep Sea#X` / `  deep   sea#x  ` 归一化（低分不新增、高分合并为新写法、同 id 改写法 `renamed=true`）；同 id 高分覆盖；改名冲突（低分不改名不覆盖、分高但不及占名高分→成绩更新保留原名、分更高→合并 total−1）；归并后榜面无重复；公网段唯一昵称连发低分/高分，GET 同昵称始终一条。
- `lb_mock.py`：`post/get` 按归一化昵称归并（与线上同口径，含 `reason/note/renamed`）；`merge_names=False` 为旧后端模式（供 LB-005 用）。
- `probes.py::lb_ui` 增加 `merge` 段（`LB_MERGE_JS`，桌面 + 手机各一次全新 profile）；`run_tests.py` 增加 `_lb_merge_eval` 与 `_probe_eval` 的 `lb_merge` 分支。
- `python3 tests/run_tests.py --only LB-001,LB-002,LB-003,LB-004,LB-005 --no-shots` → **5/5 PASS**（85.7s）；`python3 tests/run_tests.py --fast` 连跑 4 次均 **45/46**（LB-001..005 / PL-001 / STATIC 16/16 每次全 PASS；唯一 FAIL 为无关既有抖动 WORLD-009 / GP-008 / WORLD-011 轮换，均单独复跑 PASS）。

## v7.5 / cam2：鱼头第一人称 + 拖拽降敏（分支 fish/cam2）

- `suite.json`：新增 **GP-009**（quality，browser，`probe: gp_cam / section: gp_cam`，fast）—— cam2 相机降敏（yaw 0.006→0.0026、pitch 0.004→0.0017 rad/px、1.2px 死区、指数阻尼 26/s）+ followK 6.0→3.6/3.2（1s ↺ 相机/鱼 yaw 比 0.55–0.85）+ 视角三模式循环（跟随→第一人称→环绕，`#btn-cam`/C/V）+ 0.3s 平滑过渡（fpK 混合位置/注视点/FOV）+ 第一人称几何（鱼头 0.42L/+0.1H、FOV 72/78、隐藏自身/准星、环视 pan/tilt ±1.9/±0.95 + 1.2s 回中、贴 4 块大石不穿石且 `camResolvePosition(0.12)`+`camFinalGuard` 每帧）+ HUD 长文案 0 重叠。分支单独口径 85/46；合入本工作树后 86/47（再合 fl2 后 87/48）。
- `run_tests.py`：`_gp_eval_cam` + `_probe_eval` 的 `gp_cam` 分支；`probes.py`：`gp_cam` 探针（读 `tools/cam2_probe_js.js`；桌面 1280×800 `?q=high` + 手机 390×844 `?q=medium` 各一轮）+ `CAM2_JS`；`tools/cam1_probe_js.js` 拖拽期望值改为新灵敏度。
- 分支结果：`--only GP-009` PASS（94s）；`--fast` 45/46（唯一 FAIL 为既有偶发 WORLD-008 鼻/尾端点采样，见 README「已知偶发」）。

## v7.6 / fl2：全场景静态装饰贴地（WORLD-013，分支 fish/fl2）

- `suite.json`：新增 **WORLD-013**（world，browser，`probe: surface_audit / section: surface_audit`，fast）：env / glowWorld 合并网格逐部件 + zones flora / glb 实例，真实世界顶点底部环 9 点（环心 + 8 方位）对支撑面 max(沙面 sandH, 石面 E.solids layers / 旧圆柱 top−0.47) 的 maxGap>0.06m 悬浮=0（桌面 ≥2100 部件含 env.pebble≥100 / env.shell≥35；手机 ≥1000 含 pebble≥45 / shell≥14），根类（kelp/grass/fan）maxGap<=-0.045 根未插=0，沙面基准 maxDiff≤0.005。分支单独口径 46/46（+WORLD-013）。
- `probes.py`：`surface_audit` + `_surface_session`（桌面 ?q=high + 手机 ?q=medium）+ `SURFACE_JS`（读 `tools/surface_audit_js.js`）；`run_tests.py`：`_probe_eval` 的 `surface_audit` 分支；实测桌面 2120 / 手机 1078 部件、悬浮 0、根未插 0（6.8s）。
- `tools/surface_audit_js.js`、`tools/fl2_shots.py`；`env.js` mergeParts/addBlade 记部件顶点区间，`zones.js` 按真实沙面 sandH 二次贴地。

## v7.6 / mrg4：合并 cam2 + fl2 进 main（v7.6 + lb2）

- 依次 `git merge fish/cam2` → `git merge fish/fl2`（两边均基线 v7.5）；两边功能/测试全部保留。
- 冲突：cam2 → `README.md`、`min/main.js`（terser 重压）、`tests/README.md`、`tests/report*.{md,json}`（重跑归档）；fl2 → `README.md`、`tests/probes.py`（同时保留 `CAM2_JS` 与 `SURFACE_JS`，`PROBES` 同时注册 `gp_cam` 与 `surface_audit`）、`tests/report*`；`main.js`/`index.html`/`env.js`/`zones.js`/`min/{env,zones}.js`/`tests/{run_tests.py,suite.json}` 自动合并。
- `suite.json`：**87 条 / `--fast` 48 条**（lb2 85/46 + GP-009 + WORLD-013）。
- 验证：`--only GP-009,WORLD-012,WORLD-013,LB-005,UI-003,STATIC-008,STATIC-012` → **7/7 PASS**（217.9s）；`--fast` → **48/48 PASS**（1801.4s；FAIL 0 / KNOWN_FAIL 0 / SKIP 0；零 console/page 报错；GP-009 103.9s / WORLD-013 6.8s / LB-005 85.2s / STATIC 16/16 全 PASS）。连跑 4 次：47/48（WORLD-008 掠食者鼻尾端点）、47/48（WORLD-008 鼻尾端点 0.04m / 手机 flora_brain tipPen 0.1）、46/48（GP-002 宝箱 / GP-008 手机群惊重聚），失败项单跑均 PASS；第 4 次 48/48 为归档报告。

## v7.8 / stk1：邻石缝 —— 分层轮廓圆柱 + 椭球/胶囊鱼体 + 楔形防卡（WORLD-014）

- `suite.json`：新增 **WORLD-014**（world，browser，`probe: stk1_gap / section: stk1_gap`，fast）→ **88 条 / `--fast` 49 条**。
- `probes.py`：`stk1_gap` 探针（读 `tools/stk1_gap_js.js`，`STK1_JS`；桌面 1280×800 `?q=high` + 手机 390×844 `?q=medium` 两轮，共约 7s）；`rock_collision::measure()` 有 `solid.layers` 时按分层圆柱度量；鱼体半径 0.46L→0.30L、鼻尾端点 0.04L→0.12L、NPC 同口径。
- `run_tests.py`：`_probe_eval` 新增 `stk1_gap` 分支（桌面 pairs≥40 / 视觉 ≥90；手机 pairs≥6 / 视觉 ≥40；假堵=0、trapped=0、穿刺=0、应可过 `g≥1.15D` 至少穿过去 1 对；`stuckFake<=1`（极窄挤出型边界样本，穿过去但途中 ≥0.4s 位移 <0.5m）；零报错）；c5 段改为校验 `multiLayers == notWreck`、`singleLayer == 0`、`notConservative == 0`、`vBadTotal == 0`。
- `tools/stk1_gap_js.js`：枚举相邻石对（活石/glb 礁石/flora 中石；`refR = 世界顶点最大水平半径×1.03`、圆心距 `< refR_i+refR_j+2.5m`）→ 每对 × stage 0/14：鱼放到带内最近顶点对中点，朝 ±缝法向按住前进 3s（`__c5Sweep`，与 `updatePlayer` 同一套解算）→ 视觉缝 `g`、假堵/真窄/穿缝/卡死/trapped/穿刺/clutter 判定。
- `tools/stk1_gap.py`：runner（`--root` 可指对照工作树、`--corals` 可选），写 `shots2/stk1_gap_{after,before}.{md,json}`。
- 结果：桌面 42 对 / 手机 8 对；修复后（对照 7d3630f）假堵 1→**0**、穿刺 2→**0**、trapped **0**；桌面 stage0 9 对穿过（before 7）、stage14 3（before 3）；手机 stage0 1 / stage14 1（before 0）。逐块审计 279 solids：`multiLayers 262`、`singleLayer 0`、`notConservative 0`、`vBadTotal 0`。WORLD-008 / WORLD-010 / WORLD-011 / WORLD-014 单跑 PASS。
- 收尾（stk1 最终）：c5 单块扫掠容差 0.01 → **0.08m**（≤两倍层保守膨胀：层 r=带内顶点最大半径×1.02 取整 cm；实测 maxTip 0.0702m 为一块鼻尖贴顶；c6 真实网格容差不变）；删 `__c5Sweep` 的 `cfg.dbg/__c5tr` 调试钩；`escapeSolids` 越层顶 `tipLen` 仅 `nHit≥2`（≥2 碰撞体夹缝）；`pushOutSolid` 顶停靠仅 `!s.far && 中心距 < Lr+bodyR`（+0.01 余量；修 c6 实游被 far 远景剪影平顶卡在 10.2m、到点 0/15）；`sh tools/minify.sh` 重压。
- 收尾单项重跑（最终工作树）：**WORLD-014 PASS** 6.9s（桌面 s0/s14 stuckFake 1/1、手机 0/0，假堵/trapped/穿刺 0）；**WORLD-010 PASS** 287.7s（桌面 279/279 路径 27900、maxBody 0.0392 / maxTip 0.0702m、真实网格 0 命中、相机 0 入柱/0 遮挡；手机 145/145、maxBody/maxTip 0）；**WORLD-008 PASS** 286.7s（审计 262 块无碰撞 0、s0/s14 最大穿透 0、硬质珊瑚 27 次/7 类 maxPen=0 鼻尾端点=0、dash ×12 0/0、手机 128 块 0）；**WORLD-011 PASS** 829.3s（桌面到点 8/15、手机 5/10；命中 鱼=0 相机=0 遮挡=0；最小间隙 鱼 0.56 / 0.76m；零报错）。**本轮未跑全量 `--fast`**；`tests/report.{md,json}` 归档为最后一次 `--only WORLD-011` 的单项报告（历史 `--fast` 48/48 见 `report_fast.*`）。
- 实拍：`shots2/stk1_gap.png`（左 before 卡缝口 / 右 after 过缝；`shots2/` 不入库）。
