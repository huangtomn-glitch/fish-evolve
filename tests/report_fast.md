# fish-evolve 统一测试报告

- 时间：2026-12-24 15:48:44；分支 `fish/fl1` @ `178d797`
- 运行：`tests/run_tests.py --fast`（选择 --fast）
- 耗时：**1476.2s**；基础 URL：`http://127.0.0.1:56865/index.html`
- 汇总：**42 用例** — PASS **42** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| ai | 1 | 1 | 0 | 0 | 0 |
| asset | 1 | 1 | 0 | 0 | 0 |
| boot | 2 | 2 | 0 | 0 | 0 |
| combat | 2 | 2 | 0 | 0 | 0 |
| evolve | 1 | 1 | 0 | 0 | 0 |
| gameplay | 3 | 3 | 0 | 0 | 0 |
| goals | 2 | 2 | 0 | 0 | 0 |
| leaderboard | 4 | 4 | 0 | 0 | 0 |
| quality | 1 | 1 | 0 | 0 | 0 |
| static | 16 | 16 | 0 | 0 | 0 |
| stats | 1 | 1 | 0 | 0 | 0 |
| ui | 1 | 1 | 0 | 0 | 0 |
| world | 7 | 7 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-001 | static | high | auto | **PASS** | 0.35 | 18/18 node --check OK（9 root + 9 min） |
| STATIC-002 | static | high | auto | **PASS** | 0.0 | fish 34/34, fish_m 34/34, GLB_KINDS 34; 合计 80.0MB → 32.0MB (-60.1%) |
| STATIC-003 | static | high | auto | **PASS** | 0.0 | env 14/14, env_m 14/14; env_m 合计 7.84MB (<8.5MB), 源 37.49MB |
| STATIC-004 | static | high | auto | **PASS** | 0.05 | 34/34 OK, 0 FAIL; tris 1314..5880; rc=0 |
| STATIC-005 | static | high | auto | **PASS** | 0.03 | 14/14 OK, 0 CHECK; rc=0 |
| STATIC-006 | static | high | auto | **PASS** | 1.01 | rc=0; 最大 hammerhead.glb 1.27 MB；最小 stingray.glb 0.41 MB / 校验通过：34 个 |
| STATIC-007 | static | high | auto | **PASS** | 0.36 | rc=0; 合计 14 个: 39.31 MB -> 8.22 MB  (-79.1%) / env_m 目录 .glb 总大小: 8.22 MB（目标 < 8.50 MB） / 校验通过：14 个 |
| STATIC-008 | static | high | auto | **PASS** | 1.62 | 9/9 min 与源重压逐字节一致 |
| STATIC-009 | static | medium | auto | **PASS** | 0.04 | SPECIES 34/34, zh 唯一 34, 26 个规范化改名 (26); species_audit rc=0 (34 species) |
| STATIC-010 | static | medium | auto | **PASS** | 0.0 | hammerhead z/x=0.407; shrimp(y,z)=[0.325, 0.696]; triggerfish y/x=0.73 z/x=0.272; jelly tris=4096; OK |
| STATIC-011 | static | high | auto | **PASS** | 0.0 | fetch()+loader.parse()+有界并发(优先 2/其余 3)+fish_xs→fish_m→fish 三级回退+boot 解析闸门+perfT 均在 |
| STATIC-012 | static | medium | auto | **PASS** | 0.0 | script 7 个均存在; 锚点 13 个; 无图鉴/路线/解锁能力剧透; ？？？仅下一形态 |
| STATIC-013 | static | medium | auto | **PASS** | 0.0 | 18 个文件（9 源 + 8 min）全部字面量 smoothstep 满足 edge0 < edge1 |
| STATIC-014 | static | medium | auto | **PASS** | 0.0 | 逆映射/6 波/Snell 天空/SSS 均在 |
| STATIC-015 | static | low | auto | **PASS** | 0.0 | PRED_EDIBLE_K=1.02 vs UI predThr=1.02 |
| STATIC-016 | static | high | auto | **PASS** | 0.86 | rc=0; fish_xs 34/34 合计 10.9MB（fish_m 32.0MB, -66%）; 最大 shark.glb 0.54 MB；最小 manta.glb 0.11 MB / 校验通过：34 个 |
| BOOT-001 | boot | high | browser | **PASS** | 38.98 | 7/7 子项; ✔ 启动等待 1.61s; ✔ __glbReady=34 failed=0 base=assets/fish_m/ lite=True; ✔ __envGlb 14/14 ok failed=0 base=env state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 'r... |
| BOOT-002 | boot | high | browser | **PASS** | 38.98 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextHidden=True noCodex=True noUnlock=True xpNext=下一形态：？？？; ✔ 开局 HUD 不剧透: nextName(小丑鱼)=False unlock=False arrow=False btnCodex=False; ✔ hud=True startHidden=True; ✔ 玩家 glb=... |
| QUALITY-001 | quality | high | browser | **PASS** | 38.98 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[768, 480] rays=0 dof=0.35 shafts=10/28 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[1024, 640] rays=0.1 dof=0.6 shafts=17/28 water=64/2/2 exp=(64, 2, 2); ✔ high: tier=high pr=1 db=[1280, 800] rays=0.2 dof=... |
| EVOLVE-001 | evolve | high | browser | **PASS** | 38.98 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态不剧透=？？？（bad=[]）; ✔ HUD/横幅/toast 无下一形态名与能力预告（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[]... |
| COMBAT-001 | combat | high | browser | **PASS** | 38.98 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.063 → max 0.925 → min 0.066（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.052 → max 0.747; ✔ 零报错 cdp=[] consol... |
| WORLD-001 | world | high | browser | **PASS** | 38.98 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-002 | world | high | browser | **PASS** | 38.98 | 10/10 子项; ✔ stage1 初始 5 区全部开放: allUnlocked=True needAll0=True stageMap=[('沉船沙地', 0), ('海藻森林', 0), ('珊瑚花园', 0), ('深海岩廊', 0), ('核心珊瑚礁', 0)]; ✔ 初始无 #zone-lock 提示: show=False text=''; ✔ stage1 放入海藻森林 → 可进入(无软边界): dist=43.66 r=50 inside=True nearLocked=None; ✔ 无... |
| AI-001 | ai | high | browser | **PASS** | 38.98 | 5/5 子项; ✔ npcEat=5 (游戏内 10.07s / 墙钟 15.9s) kinds={'yellowtail>snapper': 1, 'octopus>lionfish': 1, 'yellowtail>octopus': 1, 'octopus>barracuda': 1, 'squid>sardine': 1}; ✔ badTargets=0 npcHunts=16 npcFlee=16; ✔ 玩家未被误吞: alive=True state=player stage=0 fishN=12... |
| UI-001 | ui | medium | browser | **PASS** | 38.98 | 7/7 子项; ✔ 图鉴/路线 DOM 已移除: btnCodex=False codex=False chain=False startChain=False; ✔ 图鉴接口已移除: cxFish=0 apis=[]; ✔ 开始页不剧透路线: []; ✔ 开局 HUD: xpNext=下一形态：？？？ xpLabel=进化 0 / 4 xpHint=还差 4 次捕食（4 经验）可进化 xpUnlock='' noUnlock=True noNextName=True; ✔ 进化后: xpNext=下一形态：... |
| COMBAT-003 | combat | high | browser | **PASS** | 14.56 | stills 6 种仅头端差分; near.max=0.97; eat=0.97→0.039; afterEat=0.068; bite.predMax=0.87; npcEat.max=0.869; indep=True; checks 6/6 |
| ASSET-001 | asset | high | browser | **PASS** | 5.42 | 8/8 行; 鳍/尾像素达标 |
| WORLD-008 | world | high | browser | **PASS** | 213.25 | 穷举审计 262 块（活石 80/glb 礁石 14/flora 中石 1/glb 硬质珊瑚 22/flora 硬质珊瑚 145）：无碰撞石头=0；s0 stage0 len=1.6m rb=0.74 hh=0.31：8 块/4 种/24 次，最大穿透=0m，最小间隙=1m；s14 stage14 len=9.08m rb=4.18 hh=5.91：12 块/6 种/24 次，最大穿透=0m，最小间隙=4.26m；flora 2 向 maxPen=0m；coral 2 向 maxPen=0m；硬质珊瑚 20 ... |
| WORLD-009 | world | high | browser | **PASS** | 53.19 | desktop: 沙面基准误差=0m; 贴地 670 实例悬浮=0; fuzz 20 点/196 帧事件=0 maxPen=0.002；视觉网格 fuzz 10 点/423276 三角事件=0；lunge maxTip=0.002 maxBody=0；mobile: 沙面基准误差=0m; 贴地 312 实例悬浮=0; fuzz 10 点/70 帧事件=0 maxPen=0.002；视觉网格 fuzz 10 点/201354 三角事件=0；lunge maxTip=0.002 maxBody=0 |
| WORLD-012 | world | high | browser | **PASS** | 6.82 | desktop: 实例 670（glb 29 / fg 60 / flora 581；kelp 339；coral 7 类齐）底部9点 maxGap 最大=-0.009m，悬浮(>0.06)=0；seat 下压 269/670 实例 maxSink=0.6m overflow=1；mobile: 实例 312（glb 14 / fg 18 / flora 280；kelp 158；coral 7 类齐）底部9点 maxGap 最大=-0.02m，悬浮(>0.06)=0；seat 下压 113/312 实例 m... |
| WORLD-010 | world | high | browser | **PASS** | 130.36 | desktop: 279 块全量（视觉 262+沉船 17；单层保守 262、vBad=0）逐块 27900 路径 PASS 279/279 maxBody=0.0001 maxTip=0.0081 子步=31422；真实网格 786 点/0 命中；相机 25 点/400 帧入柱=0m 遮挡=0m 离沙=1.87m；mobile: 145 块全量（视觉 128+沉船 17；单层保守 128、vBad=0）逐块 5800 路径 PASS 145/145 maxBody=0 maxTip=0.0003 子步=60... |
| WORLD-011 | world | high | browser | **PASS** | 770.91 | desktop: 硬网格 1195 块/476147 三角 {'envcoral': 774, 'far': 38, 'crystal': 120, 'rock': 95, 'hcor': 167, 'wreck': 1}；实游 15 点（['canyon', 'coral', 'core', 'kelp', 'wreck'] 区，阶段 [0, 10, 20]，到点 7/15，6921 帧/82944 点检）；命中 鱼=0 相机=0 遮挡=0；最小间隙 鱼=0.6942 相机=0.7967 离沙=2.6635... |
| LB-001 | leaderboard | high | auto | **PASS** | 0.19 | 20/20 子项通过；公网写入/读回=True；OPTIONS 预检 204 + CORS: status=204 methods=GET, POST, OPTIONS headers=Content-Type；并发 10 写：全部 200、文件仍为合法 JSON、10 条都在、无残留 tmp: 200=10/10 dur=0.01s json_entries=15 all_there=True tmp_left=[]；限流：同 IP 10s 内 ≤5 次（第 6 次 429 + Retry-After）: ... |
| LB-002 | leaderboard | high | browser | **PASS** | 74.32 | desktop: 登记卡→存「深海测试员#2026」(uuid)→刷新不再弹→开始页排行榜可开→HUD 昵称(游戏内无 #btn-lb)→改名卡 Esc→结算 榜位#6/共7人→POST 1 次(含 OPTIONS 预检)→排行榜 7 行(meIdx 5；体长榜#1=星砂拾贝人 meIdx 6)→切回得分榜→刷新→关闭/结算入口重开/Esc；HUD 重叠=0、scrollW≤vw；mobile: 登记卡→存「深海测试员#2026」(uuid)→刷新不再弹→开始页排行榜可开→HUD 昵称(游戏内无 #btn-l... |
| LB-003 | leaderboard | high | browser | **PASS** | 74.32 | mobile: 离线(fetch 拒绝)→仍能开局→HUD 标「离线」(游戏内无 #btn-lb)→结算「离线·已存本机·历史最高 2,468」→结算入口开本机榜 1 行(自己高亮/标注离线/体长榜可切)→零报错；desktop: 离线(fetch 拒绝)→仍能开局→HUD 标「离线」(游戏内无 #btn-lb)→结算「离线·已存本机·历史最高 2,468」→结算入口开本机榜 1 行(自己高亮/标注离线/体长榜可切)→零报错 |
| LB-004 | leaderboard | high | browser | **PASS** | 74.32 | desktop: 开始页「🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56」→登记→开局 POST 1 次 {{id}}→数字 12,480→12,481/3,422/57→排行榜头部同文→刷新再 GET→再来一次再 POST（同 id 不重计）→面板 7 行 0 重叠、scrollW≤vw；mobile: 开始页「🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56」→登记→开局 POST 1 次 {{id}}→数字 12,480→12,481/3,422/57→... |
| PL-001 | stats | high | auto | **PASS** | 0.19 | 21/21 子项通过；公网写入/读回=True；同 id 同日幂等：counted=false，plays/today/players 不变: status=200 counted=False plays=4 today=2 players=4；跨日：同 id 昨日已玩 → 今日再计一次（today 3→4、plays 5→6、players 仍 1、days 仍 2）: GET before={'ok': True, 'plays': 5, 'today': 3, 'players': 1, 'days':... |
| GP-001 | gameplay | high | browser | **PASS** | 75.47 | desktop: 墨汁 3.35s 探测×0.25 半透明 opacity=0.3 体力Δ3.6 隐蔽叠加保持0.25→到期 opacity=1/senseK=1；磁力 5.9s 吸引 2.03m 连吞 3 条 combo×3；活力 冲刺耗体0/cd=0.9（平时 1.8）；巨力 thrK 0.92→1.45 吞 1.3×=True；HUD 4 图标计时=True 上限 8；mobile: 墨汁 3.38s 探测×0.25 半透明 opacity=0.3 体力Δ3.6 隐蔽叠加保持0.25→到期 opacit... |
| GP-002 | gameplay | high | browser | **PASS** | 75.47 | desktop: 预警 phase=warn type=tide lead=6；风暴 44 条（可吃=True）dA=0.85 移到 5.19m；潮 3 只 dists=[28.6, 21.1, 28.2]；洋流 顺/逆×1.38/0.62 漂移 1.57m 箭头=True rot=rotate(0deg)；宝箱 zone=核心珊瑚礁 贴沙Δ0.12 开启 +759分 +1经验 盖=-1.14 结束后 active=False；mobile: 预警 phase=warn type=chest lead=2；风... |
| GP-003 | gameplay | high | browser | **PASS** | 75.47 | desktop: 1.5× 掠食者 dash 撞击 → 眩晕 1.78s（停追=True 速度 0 AI=IDLE 反击=0）→ 到期恢复 rest=0.5；小鱼 stun=0 被吃=1；2.5× stunN=0；撞礁石柱 stun=0 间隙=-0.01；mobile: 1.5× 掠食者 dash 撞击 → 眩晕 1.78s（停追=True 速度 0.01 AI=IDLE 反击=0）→ 到期恢复 rest=0.45；小鱼 stun=0 被吃=1；2.5× stunN=0；撞礁石柱 stun=0 间隙=0.01 |
| GP-004 | goals | high | browser | **PASS** | 87.84 | desktop: 今日 3 任务 ['kinds3', 'alive90', 'big1']（同日 plan 稳定/跨日变化）；刷新稳定；甩掉掠食者×2 → dodge2+sneak2 完成 (+1150 分 / +2 经验)；mobile: 今日 3 任务 ['kinds3', 'alive90', 'big1']（同日 plan 稳定/跨日变化）；刷新稳定；甩掉掠食者×2 → dodge2+sneak2 完成 (+1150 分 / +2 经验)；desktop 全量：跨日重置(旧 2020-01-01 →... |
| GP-005 | goals | high | browser | **PASS** | 87.84 | desktop: 开始页「🏅 成就 0/16」→ 面板 16 项 / 已解锁 0 / 16 / 视口内 / 无横向滚动；Esc 关闭；开局今日任务 展开、HUD 10 块 0 重叠；#hud 内无成就按钮；mobile: 开始页「🏅 成就 0/16」→ 面板 16 项 / 已解锁 0 / 16 / 视口内 / 无横向滚动；Esc 关闭；开局今日任务 折叠、HUD 10 块 0 重叠；#hud 内无成就按钮；desktop 全量：吃 10 条→「大快朵颐」横幅 2.4s 后自动收起；形态 5→stage5+cl... |
