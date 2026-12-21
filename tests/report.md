# fish-evolve 统一测试报告

- 时间：2026-12-22 02:03:26；分支 `fish/t2` @ `f98e292`
- 运行：`tests/run_tests.py --all`（选择 --all）
- 耗时：**617.0s**；基础 URL：`http://127.0.0.1:49904/index.html`
- 汇总：**63 用例** — PASS **58** · FAIL **1** · KNOWN_FAIL **4** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| ai | 6 | 6 | 0 | 0 | 0 |
| asset | 9 | 8 | 0 | 1 | 0 |
| boot | 5 | 5 | 0 | 0 | 0 |
| combat | 5 | 5 | 0 | 0 | 0 |
| evolve | 2 | 2 | 0 | 0 | 0 |
| mobile | 3 | 3 | 0 | 0 | 0 |
| perf | 1 | 1 | 0 | 0 | 0 |
| quality | 3 | 3 | 0 | 0 | 0 |
| static | 15 | 13 | 1 | 1 | 0 |
| ui | 4 | 2 | 0 | 2 | 0 |
| visual | 3 | 3 | 0 | 0 | 0 |
| world | 7 | 7 | 0 | 0 | 0 |

## 当前失败项（FAIL）

- **STATIC-013** smoothstep 参数顺序扫描（历史反序白雾/白线）（static/auto）— GLSL 规范 smoothstep 要求 edge0<edge1；发现 2 处反序（未定义行为，历史白雾/白线问题同源）: env.js:1579 smoothstep(0.2, -0.7,...); wreck.js:74 smoothstep(0.15, 0.0,...)

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

- **STATIC-015** 图鉴危险阈值与掠食者可猎阈值一致（1.08 vs 1.02） — PRED_EDIBLE_K=1.02 vs 图鉴/UI predThr=1.08 → 不一致（差 0.06）：1.02~1.08× 玩家体长的鱼，图鉴标『看个体/不可吃』但掠食者 AI 会扑咬（d1 已知取舍）
  - 原因：d1 已知取舍：PRED_EDIBLE_K=1.02（掠食者 AI），图鉴/UI predThr=1.08 未同步；1.02~1.08 区间图鉴标『看个体/不可吃』但会被扑咬。
- **UI-001** f1 桌面图鉴：34 卡/标签/布局/开关/阈值翻转（旧采样键失效） — 8/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✘ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 虎鲸=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[280, 48, 1000, 752] close=[943, 63, 983, 103] inView=True/True cols=4; ✔ 列数 cols=4 viewport=[1280, 800]; ✔ 问号 codex=0 body=0; ✔ 关/再开/再关: closed={'isOpen': False, 'hidden': True} reopened=True closed2=True; ✘ 成长后按玩家实际长度阈值翻转: stage=8 len=4.31 水母 None→None 鲨鱼→None 沙丁鱼→可吃; ✔ 零报错/零着色器警告 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 badWarnings=[]
  - 原因：f1_regression.py 图鉴采样键仍是改名前的 水母/鲨鱼/石斑鱼；t1 改名后 zh=海月水母/大白鲨/龙胆石斑鱼 → 两项判定取不到值（工具未同步，非游戏逻辑失败）。阈值翻转另由 UI-004 探针按 kind 验证。
- **UI-002** f1 手机图鉴：2 列不溢出/34 卡/关闭在视口内（同上采样键） — 8/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✘ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 虎鲸=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[12, 42, 378, 802] close=[307, 79, 347, 119] inView=True/True cols=2; ✔ 列数 cols=2 viewport=[390, 844]; ✔ 问号 codex=0 body=0; ✔ 关/再开/再关: closed={'isOpen': False, 'hidden': True} reopened=True closed2=True; ✘ 成长后按玩家实际长度阈值翻转: stage=8 len=4.31 水母 None→None 鲨鱼→None 沙丁鱼→可吃; ✔ 零报错/零着色器警告 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 badWarnings=[]
  - 原因：同 UI-001（f1 采样键未跟 t1 改名）。
- **ASSET-009** glb_ingame_check.html 13 种朝向/比例页（legacy） — 页面 9/13 PASS; 失败: clown(length), puffer(glb,horizontal,axisX,headForward,length), dolphin(glb,horizontal,axisX,headForward,length), shark(glb,horizontal,axisX,headForward,length); 页面就绪时 glbReady=13/34（puffer/dolphin/shark 尚未加载 → glb=false）; 34/34 后三者 state=ok
  - 原因：legacy 页面在 __glbReady>=13/34 时就测量（优先队列先载入 wrasse/shrimp/triggerfish，puffer/dolphin/shark 尚未到货 → glb=false）；等 34/34 后 13 种 glb 全部 ok；本次 clown 长度归一 2.23 vs 2.30 差 3.04% 略超 3% 容差。

## 自动重试（抖动）

- **AI-003** n1 桌面真实主循环 13 种：朝向步进/俯仰跟随/转弯侧倾/不插沙 — PASS（[flaky retry kinds=stingray 通过] 85/85 项; errs=0…）
- **AI-005** n1 手机真实主循环 13 种（fish_m / 390×844） — PASS（[flaky retry kinds=shark 通过] 81/81 项; errs=0…）

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-001 | static | high | auto | **PASS** | 0.32 | 17/17 node --check OK（9 root + 8 min） |
| STATIC-002 | static | high | auto | **PASS** | 0.0 | fish 34/34, fish_m 34/34, GLB_KINDS 34; 合计 77.9MB → 29.8MB (-61.7%) |
| STATIC-003 | static | high | auto | **PASS** | 0.0 | env 11/11, env_m 11/11; env_m 合计 6.47MB (<8MB), 源 30.46MB |
| STATIC-004 | static | high | auto | **PASS** | 0.02 | 34/34 OK, 0 FAIL; tris 1314..5500; rc=0 |
| STATIC-005 | static | high | auto | **PASS** | 0.02 | 11/11 OK, 0 CHECK; rc=0 |
| STATIC-006 | static | high | auto | **PASS** | 0.97 | rc=0; 最大 octopus.glb 1.15 MB；最小 stingray.glb 0.44 MB / 校验通过：34 个 |
| STATIC-007 | static | high | auto | **PASS** | 0.29 | rc=0; 合计 11 个: 31.94 MB -> 6.79 MB  (-78.8%) / env_m 目录 .glb 总大小: 6.79 MB（目标 < 8.00 MB） / 校验通过：11 个 |
| STATIC-008 | static | high | auto | **PASS** | 1.12 | 8/8 min 与源重压逐字节一致 |
| STATIC-009 | static | medium | auto | **PASS** | 0.03 | SPECIES 34/34, zh 唯一 34, 26 个规范化改名 (26); species_audit rc=0 (34 species) |
| STATIC-010 | static | medium | auto | **PASS** | 0.0 | hammerhead z/x=0.407; shrimp(y,z)=[0.325, 0.696]; triggerfish y/x=0.73 z/x=0.272; jelly tris=4096; OK |
| STATIC-011 | static | high | auto | **PASS** | 0.0 | fetch()+loader.parse()+串行队列+fish_m 回退 均在 |
| STATIC-012 | static | medium | auto | **PASS** | 0.0 | script 7 个均存在; 锚点 9 个; 无？？？ |
| STATIC-013 | static | medium | auto | **FAIL** | 0.0 | GLSL 规范 smoothstep 要求 edge0<edge1；发现 2 处反序（未定义行为，历史白雾/白线问题同源）: env.js:1579 smoothstep(0.2, -0.7,...); wreck.js:74 smoothstep(0.15, 0.0,...) |
| STATIC-014 | static | medium | auto | **PASS** | 0.0 | 逆映射/6 波/Snell 天空/SSS 均在 |
| STATIC-015 | static | low | auto | **KNOWN_FAIL** | 0.0 | PRED_EDIBLE_K=1.02 vs 图鉴/UI predThr=1.08 → 不一致（差 0.06）：1.02~1.08× 玩家体长的鱼，图鉴标『看个体/不可吃』但掠食者 AI 会扑咬（d1 已知取舍） |
| BOOT-001 | boot | high | browser | **PASS** | 49.13 | 7/7 子项; ✔ 启动等待 3.77s; ✔ __glbReady=34 failed=0 base=assets/fish/ lite=False; ✔ __envGlb 11/11 ok failed=0 base=env state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 're... |
| BOOT-002 | boot | high | browser | **PASS** | 49.13 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextOk=True noQm=True next=下一形态：小丑鱼; ✔ 页面文本问号 0; ✔ hud=True startHidden=True; ✔ 玩家 glb={'glb': True, 'jaw': True, 'skin': 'sardine'}; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors... |
| QUALITY-001 | quality | high | browser | **PASS** | 49.13 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[768, 480] rays=0 dof=0.35 shafts=7/20 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[1024, 640] rays=0.38 dof=0.6 shafts=12/20 water=64/2/2 exp=(64, 2, 2); ✔ high: tier=high pr=1 db=[1280, 800] rays=0.86 dof... |
| EVOLVE-001 | evolve | high | browser | **PASS** | 49.13 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态名一致（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 无「？」（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 |
| COMBAT-001 | combat | high | browser | **PASS** | 49.13 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.071 → max 0.831 → min 0.076（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.01 → max 0.824; ✔ 零报错 cdp=[] console... |
| WORLD-001 | world | high | browser | **PASS** | 49.13 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-002 | world | high | browser | **PASS** | 49.13 | 8/8 子项; ✔ stage1 放入海藻森林 → dist=51.5 r=50 inside=False; ✔ 提示: lockShow=True text=🔒 海藻森林 · 此海域需进化到第 4 形态解锁 near=海藻森林; ✔ unlocked=False alive=True cur=🌊 当前海域：开阔海域 zoneAt=None; ✔ 向圆心游 1.4s 仍被挡: pushDist=53.82 pushInside=False pushAlive=True pushLockShow=True; ✔... |
| AI-001 | ai | high | browser | **PASS** | 49.13 | 5/5 子项; ✔ npcEat=2 (游戏内 10.05s / 墙钟 19.8s) kinds={'wrasse>seahorse': 1, 'lionfish>tuna': 1}; ✔ badTargets=0 npcHunts=13 npcFlee=8; ✔ 玩家未被误吞: alive=True state=player stage=0 fishN=17; ✔ npcEat(player.f) 拒绝: ret=False badDelta=1 stateAfter=player; ✔ 零报错 cdp=[... |
| UI-001 | ui | medium | browser | **KNOWN_FAIL** | 49.13 | 8/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✘ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 虎鲸=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[280, 48, 1000, 752] close=[943, 63, 983, 103] inView=True/True... |
| BOOT-003 | boot | high | browser | **PASS** | 47.79 | 7/7 子项; ✔ 启动等待 3.04s; ✔ __glbReady=34 failed=0 base=assets/fish_m/ lite=True; ✔ __envGlb 11/11 ok failed=0 base=env_m state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', ... |
| BOOT-004 | boot | high | browser | **PASS** | 47.79 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextOk=True noQm=True next=下一形态：小丑鱼; ✔ 页面文本问号 0; ✔ hud=True startHidden=True; ✔ 玩家 glb={'glb': True, 'jaw': True, 'skin': 'sardine'}; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors... |
| QUALITY-002 | quality | high | browser | **PASS** | 47.79 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[234, 506] rays=0 dof=0.35 shafts=3/9 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[312, 675] rays=0.38 dof=0.6 shafts=5/9 water=48/2/2 exp=(48, 2, 2); ✔ high: tier=high pr=1 db=[390, 844] rays=0.86 dof=1 sh... |
| EVOLVE-002 | evolve | high | browser | **PASS** | 47.79 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态名一致（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 无「？」（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 |
| COMBAT-002 | combat | high | browser | **PASS** | 47.79 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.054 → max 0.828 → min 0.051（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.043 → max 0.813; ✔ 零报错 cdp=[] consol... |
| WORLD-003 | world | high | browser | **PASS** | 47.79 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-004 | world | high | browser | **PASS** | 47.79 | 8/8 子项; ✔ stage1 放入海藻森林 → dist=51.5 r=50 inside=False; ✔ 提示: lockShow=True text=🔒 海藻森林 · 此海域需进化到第 4 形态解锁 near=海藻森林; ✔ unlocked=False alive=True cur=🌊 当前海域：开阔海域 zoneAt=None; ✔ 向圆心游 1.4s 仍被挡: pushDist=52.21 pushInside=False pushAlive=True pushLockShow=True; ✔... |
| AI-002 | ai | high | browser | **PASS** | 47.79 | 5/5 子项; ✔ npcEat=1 (游戏内 10.07s / 墙钟 19.7s) kinds={'sunfish>parrot': 1}; ✔ badTargets=0 npcHunts=16 npcFlee=14; ✔ 玩家未被误吞: alive=True state=player stage=0 fishN=14; ✔ npcEat(player.f) 拒绝: ret=False badDelta=1 stateAfter=player; ✔ 零报错 cdp=[] consoleErrors=0 pa... |
| UI-002 | ui | medium | browser | **KNOWN_FAIL** | 47.79 | 8/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✘ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 虎鲸=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[12, 42, 378, 802] close=[307, 79, 347, 119] inView=True/True c... |
| BOOT-005 | boot | high | browser | **PASS** | 5.63 | 7/7 子项; ✔ 启动等待 3.04s; ✔ __glbReady=34 failed=0 base=assets/fish_m/ lite=True; ✔ __envGlb 11/11 ok failed=0 base=env_m state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', ... |
| MOBILE-001 | mobile | high | browser | **PASS** | 5.63 | 7/7 子项; ✔ lite=True glbBase=assets/fish_m/ glbReady=34 failed=0; ✔ env base=env_m ready=11/11 state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 'reef_rock_b': 'ok', 're... |
| COMBAT-003 | combat | high | browser | **PASS** | 20.45 | stills 6 种仅头端差分; near.max=0.916; eat=0.92→0.429; afterEat=0.067; bite.predMax=0.823; npcEat.max=0.823; indep=True; checks 6/6 |
| COMBAT-004 | combat | high | browser | **PASS** | 21.82 | stills 6 种仅头端差分; near.max=0.915; eat=0.919→0.137; afterEat=0.071; bite.predMax=0.823; npcEat.max=0.837; indep=True; checks 6/6 |
| ASSET-001 | asset | high | browser | **PASS** | 9.26 | 8/8 行; 鳍/尾像素达标 |
| ASSET-002 | asset | high | browser | **PASS** | 21.34 | 34/34 行; fin/tail/体波/海豚尾叶 全部达标; anim 9 条 |
| AI-003 | ai | high | browser | **PASS** | 88.54 | [flaky retry kinds=stingray 通过] 85/85 项; errs=0 |
| AI-004 | ai | high | browser | **PASS** | 88.54 | 182/182 项; errs=0 |
| WORLD-005 | world | high | browser | **PASS** | 88.54 | 50/50 项; errs=0 |
| AI-005 | ai | high | browser | **PASS** | 52.83 | [flaky retry kinds=shark 通过] 81/81 项; errs=0 |
| ASSET-003 | asset | high | browser | **PASS** | 62.72 | base=env_m ready=11/11 failed=0 instances=37 fallback=0 files=11 errs=0 |
| ASSET-004 | asset | medium | browser | **PASS** | 62.72 | base= ready=0/11 failed=0 instances=0 fallback=0 files=0 errs=0 |
| MOBILE-002 | mobile | medium | browser | **PASS** | 62.72 | base=env ready=11/11 failed=0 instances=37 fallback=0 files=11 errs=0 |
| MOBILE-003 | mobile | high | browser | **PASS** | 62.72 | base=env_m ready=11/11 failed=0 instances=37 fallback=11 files=22 errs=0 |
| ASSET-005 | asset | high | browser | **PASS** | 62.72 | base=env ready=11/11 failed=0 instances=65 fallback=0 files=11 errs=0 |
| VISUAL-001 | visual | high | browser | **PASS** | 23.34 | desktop/reef: 提亮 28.0% 均ΔL 3.03 最大ΔL 25; desktop/wreck: 提亮 18.0% 均ΔL 1.05 最大ΔL 37; mobile/reef: 提亮 21.8% 均ΔL 2.22 最大ΔL 20; mobile/wreck: 提亮 21.1% 均ΔL 1.23 最大ΔL 14 |
| VISUAL-002 | visual | medium | browser | **PASS** | 54.92 | reef: L=110.4 sat=0.607 cf=66.72; wreck: L=66.5 sat=0.559 cf=37.78; open: L=109.5 sat=0.658 cf=80.65; fpsMedian=10.2; errs=0 |
| VISUAL-003 | visual | medium | browser | **PASS** | 54.92 | reef: L=112.3 sat=0.592 cf=69.1; wreck: L=73.2 sat=0.589 cf=42.77; open: L=103.4 sat=0.657 cf=73.29; fpsMedian=11.3; errs=0 |
| ASSET-006 | asset | high | browser | **PASS** | 62.84 | env 11/11 base=env instances=65 rockPlan=22 hiddenProc=23 rockGapMax=-0.254 errs=0; jelly mats additive .45/.60, tris=4096, cover=[133, 188, 183] |
| ASSET-007 | asset | high | browser | **PASS** | 62.84 | env 11/11 base=env_m instances=37 rockPlan=15 hiddenProc=16 rockGapMax=-0.226 errs=0 |
| ASSET-008 | asset | medium | browser | **PASS** | 27.69 | lite 34/34 full 34/34; problems=0; lapRatioMedian=1.05; errs=[]/[] |
| ASSET-009 | asset | low | browser | **KNOWN_FAIL** | 4.25 | 页面 9/13 PASS; 失败: clown(length), puffer(glb,horizontal,axisX,headForward,length), dolphin(glb,horizontal,axisX,headForward,length), shark(glb,horizontal,axisX,headForward,length); 页面就绪时 glbReady=13/34（puffer/dolphin/shark 尚未加载 → glb=false）; 34/34 后三者 state=ok |
| UI-003 | ui | high | browser | **PASS** | 24.72 | 可见块=['hud-tl', 'toast', 'hidden-tag', 'btn-stealth', 'btn-dash', 'move-pad', 'zoom-pad', 'mm-wrap', 'titleChildren']; overlaps=[]; outOfView=[]; scrollW=390/390 |
| UI-004 | ui | high | browser | **PASS** | 24.72 | stage0(1.6m): 沙丁鱼=可吃 小丑鱼=可吃 海月水母=危险 大白鲨=危险 龙胆石斑鱼=看个体; stage8(4.31m): 海月水母=可吃 大白鲨=看个体; cards=34 |
| QUALITY-003 | quality | high | browser | **PASS** | 24.72 | stage0 sardine baseDist=5.4 foY=1.54; stage8 parrot baseDist=16.95 foY=4.04; stage14 sunfish baseDist=46 foY=11.58 |
| WORLD-006 | world | high | browser | **PASS** | 24.72 | stage0 sardine gap min/last=0/0 (n=24, y=-7.66, floor=-7.66); stage14 sunfish len=9.08 gap min/last=0/0 |
| COMBAT-005 | combat | medium | browser | **PASS** | 24.72 | eaten+1; 镜头逐帧最大位移 base=0.1134 vs eat=0.0333; 吃后最大偏移=0.1134; uWobble=1 |
| WORLD-007 | world | high | browser | **PASS** | 36.51 | 6 条同点小丑鱼 3s 后 minD=2.06m / 体长 2.3m = 0.9（d0=0） |
| AI-006 | ai | high | browser | **PASS** | 36.51 | fl=2.16(1.35×) states=['ALERT', 'HUNT', 'ATTACK', 'ESCAPE']; bites=8 hp 100→49 minD=1.36 biteR=1.44 maxRest=1 sense=10.28m |
| PERF-001 | perf | medium | browser | **PASS** | 36.51 | fps=[16.6, 14.2] median=15.4; callsApprox=142; trisApprox=370792; tier=high shafts=20 water=96 uRays=0.86 |
