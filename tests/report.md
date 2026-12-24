# fish-evolve 统一测试报告

- 时间：2026-12-25 04:01:35；分支 `fish/cam2` @ `9a8be9f`
- 运行：`tests/run_tests.py --fast`（选择 --fast）
- 耗时：**1790.3s**；基础 URL：`http://127.0.0.1:50023/index.html`
- 汇总：**46 用例** — PASS **45** · FAIL **1** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| ai | 1 | 1 | 0 | 0 | 0 |
| asset | 1 | 1 | 0 | 0 | 0 |
| boot | 2 | 2 | 0 | 0 | 0 |
| combat | 2 | 2 | 0 | 0 | 0 |
| evolve | 1 | 1 | 0 | 0 | 0 |
| gameplay | 6 | 6 | 0 | 0 | 0 |
| goals | 2 | 2 | 0 | 0 | 0 |
| leaderboard | 4 | 4 | 0 | 0 | 0 |
| quality | 2 | 2 | 0 | 0 | 0 |
| static | 16 | 16 | 0 | 0 | 0 |
| stats | 1 | 1 | 0 | 0 | 0 |
| ui | 1 | 1 | 0 | 0 | 0 |
| world | 7 | 6 | 1 | 0 | 0 |

## 当前失败项（FAIL）

- **WORLD-008** 探针岩石/硬质珊瑚碰撞不穿模（r3+v5.10+v6.1）：穷举可见石头+硬质珊瑚覆盖 + stage0/14/20 撞石撞珊瑚 + 鼻/尾端点 + dash 防隧穿 + 手机（world/browser）— 穷举审计 262 块（活石 80/glb 礁石 14/flora 中石 1/glb 硬质珊瑚 22/flora 硬质珊瑚 145）：无碰撞石头=0；s0 stage0 len=1.6m rb=0.74 hh=0.31：8 块/4 种/24 次，最大穿透=0m，最小间隙=1m；s14 stage14 len=9.08m rb=4.18 hh=5.91：12 块/6 种/24 次，最大穿透=0m，最小间隙=4.26m；flora 2 向 maxPen=0m；coral 2 向 maxPen=0m；硬质珊瑚 20 次/7 类/stage [0, 14, 20]：maxPen=0m，鼻尾端点=0m，minGap=0.96m；原地转身 ×3（stage14/20 硬质珊瑚+活石）：鼻/尾端点=0；dash ×12（s0/s14/s20 水平+斜俯冲+硬质珊瑚）maxPen=0 鼻尾端点=0 子步=19；push0 live=0 coral=0 flora=0 glbcoral=0 floracoral=0；俯冲落顶 maxPen=0 minAbove=0.01；掠食者 reef_rock_c fl=2.16 穿透=0m 状态=['undefined', 'ALERT', 'HUNT'] 位移=1.91m 最近=8.03m/9.47m；glb 礁石 14/14 有分层碰撞；glb 硬质珊瑚 22/22 有分层碰撞；手机审计 128 块（活石 37/礁石 8/flora 1/glb 硬质珊瑚 10/flora 硬质珊瑚 72）无碰撞=0；手机 390×844：6 次/2 块，最大穿透=0m，最小间隙=0.96m，glb 礁石 8/8；fps=13.8 | FAIL: 掠食者鼻/尾端点穿石 maxTip=0.46

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 自动重试（抖动）

- **AI-001** f1 桌面 NPC 互食：npcEat>0 / badTargets=0 / 玩家不被误吞 / 拒绝 npcEat(player) — PASS（[retry#1 通过(抖动)] 5/5 子项; ✔ npcEat=8 (游戏内 10.08s / 墙钟 18.5s) kinds={'parrot>grouper': 1, 'parrot>shrimp': 1, 'sardine>grouper': 1, 'sardine>octopus': 1, 'parrot>…）

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-001 | static | high | auto | **PASS** | 0.34 | 18/18 node --check OK（9 root + 9 min） |
| STATIC-002 | static | high | auto | **PASS** | 0.0 | fish 38/38, fish_m 38/38, GLB_KINDS 38; 合计 87.8MB → 35.0MB (-60.1%) |
| STATIC-003 | static | high | auto | **PASS** | 0.0 | env 14/14, env_m 14/14; env_m 合计 7.84MB (<8.5MB), 源 37.49MB |
| STATIC-004 | static | high | auto | **PASS** | 0.06 | 38/38 OK, 0 FAIL; tris 1314..5880; rc=0 |
| STATIC-005 | static | high | auto | **PASS** | 0.03 | 14/14 OK, 0 CHECK; rc=0 |
| STATIC-006 | static | high | auto | **PASS** | 1.11 | rc=0; 最大 hammerhead.glb 1.27 MB；最小 gardeneel.glb 0.40 MB / 校验通过：38 个 |
| STATIC-007 | static | high | auto | **PASS** | 0.34 | rc=0; 合计 14 个: 39.31 MB -> 8.22 MB  (-79.1%) / env_m 目录 .glb 总大小: 8.22 MB（目标 < 8.50 MB） / 校验通过：14 个 |
| STATIC-008 | static | high | auto | **PASS** | 1.41 | 9/9 min 与源重压逐字节一致 |
| STATIC-009 | static | medium | auto | **PASS** | 0.03 | SPECIES 38/38, zh 唯一 38, 26 个规范化改名 (26); species_audit rc=0 (38 species) |
| STATIC-010 | static | medium | auto | **PASS** | 0.0 | hammerhead z/x=0.407; shrimp(y,z)=[0.325, 0.696]; triggerfish y/x=0.73 z/x=0.272; jelly tris=4096; OK |
| STATIC-011 | static | high | auto | **PASS** | 0.0 | fetch()+loader.parse()+有界并发(优先 2/其余 3)+fish_xs→fish_m→fish 三级回退+boot 解析闸门+perfT 均在 |
| STATIC-012 | static | medium | auto | **PASS** | 0.0 | script 7 个均存在; 锚点 13 个; 无图鉴/路线/解锁能力剧透; ？？？仅下一形态 |
| STATIC-013 | static | medium | auto | **PASS** | 0.0 | 18 个文件（9 源 + 8 min）全部字面量 smoothstep 满足 edge0 < edge1 |
| STATIC-014 | static | medium | auto | **PASS** | 0.0 | 逆映射/6 波/Snell 天空/SSS 均在 |
| STATIC-015 | static | low | auto | **PASS** | 0.0 | PRED_EDIBLE_K=1.02 vs UI predThr=1.02 |
| STATIC-016 | static | high | auto | **PASS** | 0.88 | rc=0; fish_xs 38/38 合计 12.0MB（fish_m 35.0MB, -66%）; 最大 shark.glb 0.54 MB；最小 manta.glb 0.11 MB / 校验通过：38 个 |
| BOOT-001 | boot | high | browser | **PASS** | 83.39 | 7/7 子项; ✔ 启动等待 1.61s; ✔ __glbReady=38 failed=0 base=assets/fish_m/ lite=True; ✔ __envGlb 14/14 ok failed=0 base=env state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 'r... |
| BOOT-002 | boot | high | browser | **PASS** | 83.39 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextHidden=True noCodex=True noUnlock=True xpNext=下一形态：？？？; ✔ 开局 HUD 不剧透: nextName(小丑鱼)=False unlock=False arrow=False btnCodex=False; ✔ hud=True startHidden=True; ✔ 玩家 glb=... |
| QUALITY-001 | quality | high | browser | **PASS** | 83.39 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[768, 480] rays=0 dof=0.35 shafts=10/28 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[1024, 640] rays=0.1 dof=0.6 shafts=17/28 water=64/2/2 exp=(64, 2, 2); ✔ high: tier=high pr=1 db=[1280, 800] rays=0.2 dof=... |
| EVOLVE-001 | evolve | high | browser | **PASS** | 83.39 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态不剧透=？？？（bad=[]）; ✔ HUD/横幅/toast 无下一形态名与能力预告（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[]... |
| COMBAT-001 | combat | high | browser | **PASS** | 83.39 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.061 → max 0.805 → min 0.067（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.039 → max 0.842; ✔ 零报错 cdp=[] consol... |
| WORLD-001 | world | high | browser | **PASS** | 83.39 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-002 | world | high | browser | **PASS** | 83.39 | 10/10 子项; ✔ stage1 初始 5 区全部开放: allUnlocked=True needAll0=True stageMap=[('沉船沙地', 0), ('海藻森林', 0), ('珊瑚花园', 0), ('深海岩廊', 0), ('核心珊瑚礁', 0)]; ✔ 初始无 #zone-lock 提示: show=False text=''; ✔ stage1 放入海藻森林 → 可进入(无软边界): dist=43.66 r=50 inside=True nearLocked=None; ✔ 无... |
| AI-001 | ai | high | browser | **PASS** | 83.39 | [retry#1 通过(抖动)] 5/5 子项; ✔ npcEat=8 (游戏内 10.08s / 墙钟 18.5s) kinds={'parrot>grouper': 1, 'parrot>shrimp': 1, 'sardine>grouper': 1, 'sardine>octopus': 1, 'parrot>snapper': 1, 'sardine>parrot': 1, 'grouper>octopus': 1, 'octopus>mahi': 1}; ✔ badTargets=0 npcHun... |
| UI-001 | ui | medium | browser | **PASS** | 83.39 | 7/7 子项; ✔ 图鉴/路线 DOM 已移除: btnCodex=False codex=False chain=False startChain=False; ✔ 图鉴接口已移除: cxFish=0 apis=[]; ✔ 开始页不剧透路线: []; ✔ 开局 HUD: xpNext=下一形态：？？？ xpLabel=进化 0 / 4 xpHint=还差 4 次捕食（4 经验）可进化 xpUnlock='' noUnlock=True noNextName=True; ✔ 进化后: xpNext=下一形态：... |
| COMBAT-003 | combat | high | browser | **PASS** | 14.2 | stills 6 种仅头端差分; near.max=0.97; eat=0.97→0.035; afterEat=0.047; bite.predMax=0.855; npcEat.max=0.869; indep=True; checks 6/6 |
| ASSET-001 | asset | high | browser | **PASS** | 5.84 | 8/8 行; 鳍/尾像素达标 |
| WORLD-008 | world | high | browser | **FAIL** | 214.52 | 穷举审计 262 块（活石 80/glb 礁石 14/flora 中石 1/glb 硬质珊瑚 22/flora 硬质珊瑚 145）：无碰撞石头=0；s0 stage0 len=1.6m rb=0.74 hh=0.31：8 块/4 种/24 次，最大穿透=0m，最小间隙=1m；s14 stage14 len=9.08m rb=4.18 hh=5.91：12 块/6 种/24 次，最大穿透=0m，最小间隙=4.26m；flora 2 向 maxPen=0m；coral 2 向 maxPen=0m；硬质珊瑚 20 ... |
| WORLD-009 | world | high | browser | **PASS** | 54.53 | desktop: 沙面基准误差=0m; 贴地 670 实例悬浮=0; fuzz 20 点/187 帧事件=0 maxPen=0.002；视觉网格 fuzz 10 点/423276 三角事件=0；lunge maxTip=0.002 maxBody=0；mobile: 沙面基准误差=0m; 贴地 312 实例悬浮=0; fuzz 10 点/66 帧事件=0 maxPen=0；视觉网格 fuzz 10 点/201354 三角事件=0；lunge maxTip=0.002 maxBody=0 |
| WORLD-012 | world | high | browser | **PASS** | 6.72 | desktop: 实例 670（glb 29 / fg 60 / flora 581；kelp 339；coral 7 类齐）底部9点 maxGap 最大=-0.009m，悬浮(>0.06)=0；seat 下压 269/670 实例 maxSink=0.6m overflow=1；mobile: 实例 312（glb 14 / fg 18 / flora 280；kelp 158；coral 7 类齐）底部9点 maxGap 最大=-0.02m，悬浮(>0.06)=0；seat 下压 113/312 实例 m... |
| WORLD-010 | world | high | browser | **PASS** | 134.42 | desktop: 279 块全量（视觉 262+沉船 17；单层保守 262、vBad=0）逐块 27900 路径 PASS 279/279 maxBody=0.0001 maxTip=0.0081 子步=31422；真实网格 786 点/0 命中；相机 25 点/400 帧入柱=0m 遮挡=0m 离沙=1.87m；mobile: 145 块全量（视觉 128+沉船 17；单层保守 128、vBad=0）逐块 5800 路径 PASS 145/145 maxBody=0 maxTip=0.0003 子步=60... |
| WORLD-011 | world | high | browser | **PASS** | 763.48 | desktop: 硬网格 1195 块/476147 三角 {'envcoral': 774, 'far': 38, 'crystal': 120, 'rock': 95, 'hcor': 167, 'wreck': 1}；实游 15 点（['canyon', 'coral', 'core', 'kelp', 'wreck'] 区，阶段 [0, 10, 20]，到点 8/15，6128 帧/73428 点检）；命中 鱼=0 相机=0 遮挡=0；最小间隙 鱼=0.9878 相机=1.8507 离沙=4.2095... |
| LB-001 | leaderboard | high | auto | **PASS** | 0.15 | 20/20 子项通过；公网写入/读回=True；OPTIONS 预检 204 + CORS: status=204 methods=GET, POST, OPTIONS headers=Content-Type；并发 10 写：全部 200、文件仍为合法 JSON、10 条都在、无残留 tmp: 200=10/10 dur=0.01s json_entries=15 all_there=True tmp_left=[]；限流：同 IP 10s 内 ≤5 次（第 6 次 429 + Retry-After）: ... |
| LB-002 | leaderboard | high | browser | **PASS** | 74.75 | desktop: 登记卡→存「深海测试员#2026」(uuid)→刷新不再弹→开始页排行榜可开→HUD 昵称(游戏内无 #btn-lb)→改名卡 Esc→结算 榜位#6/共7人→POST 1 次(含 OPTIONS 预检)→排行榜 7 行(meIdx 5；体长榜#1=星砂拾贝人 meIdx 6)→切回得分榜→刷新→关闭/结算入口重开/Esc；HUD 重叠=0、scrollW≤vw；mobile: 登记卡→存「深海测试员#2026」(uuid)→刷新不再弹→开始页排行榜可开→HUD 昵称(游戏内无 #btn-l... |
| LB-003 | leaderboard | high | browser | **PASS** | 74.75 | mobile: 离线(fetch 拒绝)→仍能开局→HUD 标「离线」(游戏内无 #btn-lb)→结算「离线·已存本机·历史最高 2,468」→结算入口开本机榜 1 行(自己高亮/标注离线/体长榜可切)→零报错；desktop: 离线(fetch 拒绝)→仍能开局→HUD 标「离线」(游戏内无 #btn-lb)→结算「离线·已存本机·历史最高 2,468」→结算入口开本机榜 1 行(自己高亮/标注离线/体长榜可切)→零报错 |
| LB-004 | leaderboard | high | browser | **PASS** | 74.75 | desktop: 开始页「🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56」→登记→开局 POST 1 次 {{id}}→数字 12,480→12,481/3,422/57→排行榜头部同文→刷新再 GET→再来一次再 POST（同 id 不重计）→面板 7 行 0 重叠、scrollW≤vw；mobile: 开始页「🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56」→登记→开局 POST 1 次 {{id}}→数字 12,480→12,481/3,422/57→... |
| PL-001 | stats | high | auto | **PASS** | 0.2 | 21/21 子项通过；公网写入/读回=True；同 id 同日幂等：counted=false，plays/today/players 不变: status=200 counted=False plays=7 today=2 players=5；跨日：同 id 昨日已玩 → 今日再计一次（today 3→4、plays 5→6、players 仍 1、days 仍 2）: GET before={'ok': True, 'plays': 5, 'today': 3, 'players': 1, 'days':... |
| GP-001 | gameplay | high | browser | **PASS** | 75.54 | desktop: 墨汁 3.37s 探测×0.25 半透明 opacity=0.3 体力Δ4.2 隐蔽叠加保持0.25→到期 opacity=1/senseK=1；磁力 5.87s 吸引 1.68m 连吞 2 条 combo×2；活力 冲刺耗体0/cd=0.9（平时 1.8）；巨力 thrK 0.92→1.45 吞 1.3×=True；HUD 4 图标计时=True 上限 8；mobile: 墨汁 3.37s 探测×0.25 半透明 opacity=0.3 体力Δ3.2 隐蔽叠加保持0.25→到期 opaci... |
| GP-002 | gameplay | high | browser | **PASS** | 75.54 | desktop: 预警 phase=warn type=chest lead=2；风暴 44 条（可吃=True）dA=0.82 移到 5.92m；潮 3 只 dists=[22.7, 25, 20.4]；洋流 顺/逆×1.38/0.62 漂移 1.69m 箭头=True rot=rotate(162deg)；宝箱 zone=核心珊瑚礁 贴沙Δ0.12 开启 +509分 +1经验 盖=-1.14 结束后 active=False；mobile: 预警 phase=warn type=tide lead=6；风... |
| GP-003 | gameplay | high | browser | **PASS** | 75.54 | desktop: 1.5× 掠食者 dash 撞击 → 眩晕 1.75s（停追=True 速度 0.01 AI=IDLE 反击=0）→ 到期恢复 rest=0.45；小鱼 stun=0 被吃=1；2.5× stunN=0；撞礁石柱 stun=0 间隙=0.11；mobile: 1.5× 掠食者 dash 撞击 → 眩晕 1.75s（停追=True 速度 0.01 AI=IDLE 反击=0）→ 到期恢复 rest=0.5；小鱼 stun=0 被吃=1；2.5× stunN=0；撞礁石柱 stun=0 间隙=0.01 |
| GP-004 | goals | high | browser | **PASS** | 86.85 | desktop: 今日 3 任务 ['dodge2', 'combo5', 'big1']（同日 plan 稳定/跨日变化）；刷新稳定；甩掉掠食者×2 → dodge2+sneak2 完成 (+1150 分 / +2 经验)；mobile: 今日 3 任务 ['dodge2', 'combo5', 'big1']（同日 plan 稳定/跨日变化）；刷新稳定；甩掉掠食者×2 → dodge2+sneak2 完成 (+1150 分 / +2 经验)；desktop 全量：跨日重置(旧 2020-01-01 → 今... |
| GP-005 | goals | high | browser | **PASS** | 86.85 | desktop: 开始页「🏅 成就 0/16」→ 面板 16 项 / 已解锁 0 / 16 / 视口内 / 无横向滚动；Esc 关闭；开局今日任务 展开、HUD 10 块 0 重叠；#hud 内无成就按钮；mobile: 开始页「🏅 成就 0/16」→ 面板 16 项 / 已解锁 0 / 16 / 视口内 / 无横向滚动；Esc 关闭；开局今日任务 折叠、HUD 10 块 0 重叠；#hud 内无成就按钮；desktop 全量：吃 10 条→「大快朵颐」横幅 2.4s 后自动收起；形态 5→stage5+cl... |
| GP-006 | gameplay | high | browser | **PASS** | 54.71 | desktop: 巨兽 深海巨兽·大白鲨 体长 13.32m（×1.8）HP 8/8；距离 10.7→4.8m 速度 ×1.08（冲撞 ×1.75）；冲刺命中 8→7（血条 87.5%）；击杀 +3000 分 +3 经验 金色粒子 36 震动=True；冲撞扣 52（20% of 260）；巨力吞杀 +3000 吃=1；每局第 3 次 canSchedule=False；自动 3s 预警→出现；45s 到期「🌊 深海巨兽离去了」；互斥 tideForce=None/bossSched=False；mobile... |
| GP-007 | gameplay | high | browser | **PASS** | 45.38 | desktop: 开始页 chips=['⚔ 经典', '🦈 生存', '⏱ 限时 90s'] 默认经典；点生存→刷新仍选中；生存 安全期 2s / 掠食者间隔 [2.333, 3.611]→观测 2.38s / 得分 20→30（进化 +300）/ 掠食者潮 tide×3 30s / 事件间隔 129.3s；经典 安全期 5s / 掠食者 5.2s / 得分 20（进化 +200）/ 无倒计时；限时 倒计时 90s→时间到！ 得分 4,321 最佳 4,321 存档 {'classic': 220, 'su... |
| GP-008 | gameplay | high | browser | **PASS** | 76.64 | desktop: glb 38/38；剑鱼 chase=True 速 2.93→7.63；灯笼 群 6 发光 K 0→1 core 0.42→0.97；座头鲸 8.5m 巡游=True；花园鳗 15 条 rise 0.68→0.05→0.98；boids 离群 [3.86, 3.86]→[0.25, 0.71] 分离 0→0.46 回头=True；群惊 近 2→全群 12/12 重聚 0.45→0.34；群猎 orca ×2 同追=True（无同伴对照 0）；珊瑚花园花园鳗 13 · 岩廊灯笼鱼 6；mobi... |
| GP-009 | quality | high | browser | **PASS** | 94.37 | desktop: 拖拽 0.0026 rad/px（旧 0.006，−57%）200px→-0.52rad；阻尼 首帧0.351/4帧到90%；60帧二阶差 0.02488 vs 硬跟 0.096（0.259×）；follow 1s↺ 相机/鱼=0.742（滞后 1.441，追平 0.73s）；循环 follow→fp→orbit→follow…；过渡 切FP 0.3s/7帧 步长比 0.248 FOV 44→72；FP 相机在鱼头 误差 0m 朝向误差 0rad FOV 72 隐藏自身=True 准星=Tr... |
