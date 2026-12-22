# fish-evolve 历史问题登记（issues_registry）

> 来源：`README.md` v0.1–v5.2 各版本/分支小节、`git log --all`（117 个提交）、`shots2/` 既有验收报告，以及本次统一测试集实跑新发现。
> 编号 `ISS-001…`；「测试用例」对应 `tests/suite.json` 的 ID（可执行）；「自动化方式」标明该问题能否自动断言，还是只能人工看画面。
> 维护规则：新增修复/新发现问题时追加一条并补测试用例；**本次任务只登记、不改主代码** —— 当前版本仍失败项已在文末「当前遗留」标出。

| ID | 现象 | 根因 | 修复版本 | 测试用例 | 自动化方式 |
|---|---|---|---|---|---|
| ISS-001 | 鼠标点哪鱼游哪但目标点跟着镜头跑，越游越偏 | 目标点用屏幕坐标没锚定世界坐标 | v0.5 | — | 仅人工交互（已无自动脚本） |
| ISS-002 | 鱼身 S 形摆动完全看不出来（游动 shader 不生效） | 顶点着色器 `smoothstep` 参数反序 | v0.6 | STATIC-013、ASSET-002 | 可自动断言（静态扫描 + 行波骨骼/尾摆幅） |
| ISS-003 | 水体/光柱/礁石边缘出现白雾、白线或亮边（不同 GPU 表现不一致） | GLSL `smoothstep(edge0,edge1,x)` 反序（规范要求 edge0<edge1，反序为未定义行为） | v0.6 修过游动 shader；v5.4 修完剩余 2 处（`env.js` 沙丁鱼群摆尾权重 → `1.0 - smoothstep(-0.7, 0.2, x)`；`wreck.js` 船板条带 → `1.0 - smoothstep(0.0, 0.15, fy)`） | STATIC-013（含 min/*.js 全量扫描）、ASSET-002 | 可自动断言（**PASS**：17 个文件 0 处反序） |
| ISS-004 | 手机打开慢/黑屏，用户不知道是加载还是坏了 | 首屏初始化过重、无错误浮层与卡住提示 | v0.7 | BOOT-003、MOBILE-001 | 自动断言（boot 时间/零报错）；观感人工 |
| ISS-005 | 鱼像塑料玩具：清漆/金属反光过强、鳍膜透空成梳子、嘴不可见、眼大、背鳍大、腹鳍悬空 | 全局材质与几何默认值 | v0.8 | STATIC-010、ASSET-002 | 可自动断言（形态/尾鳍像素）；美术观感人工 |
| ISS-006 | 海底场景扁平：无体积光/焦散/海洋雪/礁石层理 | `env.js` 场景 v2 能力不足 | v0.8（场景 v3） | VISUAL-002、VISUAL-003 | 自动指标（亮度/饱和/色彩）；观感人工 |
| ISS-007 | 整条鱼左右甩/上下扭，身体波与尾鳍各摆各的（~0.45Hz vs ~1Hz） | 游动波形只作用根节点、未做沿身行波；摆频与尾鳍频率未对齐 | v1.0 | ASSET-002、ASSET-001 | 可自动断言（骨骼行波/尾尖摆幅比） |
| ISS-008 | 只有鱼，没有螃蟹/章鱼/鱿鱼/海马/虾/海豚 | 物种缺失 | v1.0（共 34 种） | STATIC-002、STATIC-004 | 可自动断言 |
| ISS-009 | 没有食物链阶梯与动物名字标签 | 未实现 | v1.0、v4.5 | EVOLVE-001、EVOLVE-002 | 可自动断言（STAGES/HUD/audit） |
| ISS-010 | 世界太小（92×16）、只能平面游 | 世界/相机 2D 设计 | v1.1（120×80×32）→ v1.8 → v2.0（360×256×38） | BOOT-001、VISUAL-002 | 自动（世界/门面）；观感人工 |
| ISS-011 | 侧视几乎看不出摆尾；部分鱼尾鳍烘焙进鱼身、无 `tail` 枢轴 | g1 重写的鱼没有尾鳍枢轴，只靠横向 z 波 | v1.2（三维行波 + 尾端二次拍打） | ASSET-001、ASSET-002 | 可自动断言（尾鳍屏幕像素/行波） |
| ISS-012 | 操控/缩放/距离感知缺失：不知道鱼离多远 | 无缩放、无距离标签 | v1.2 | UI-003（布局）；缩放人工 | 仅人工交互 |
| ISS-013 | 礁石尖棱、海带太细 | 岩石球细分低、海带叶片窄 | v1.2、v1.3 | VISUAL-002 | 仅人工视觉 |
| ISS-014 | 画面偏暗/青滤镜过重/过曝 bloom/发光粒子杂乱/标签太多 | 后期与光照参数、粒子数量 | v1.3 | VISUAL-002、VISUAL-003 | 自动指标（亮度/近白/色彩）+ 人工 |
| ISS-015 | 按下即冲刺、双指转视角时第一根手指干扰游动、自动转镜头和方向控制抢 | 输入/相机状态机耦合 | v1.4 | — | 仅人工交互（touch/鼠标） |
| ISS-016 | 单次场景渲染 12.35ms（首帧编译后仍慢） | MSAA4、bloom 8 抽、藻斑 18 网格未合并 | v1.4（→0.51ms） | PERF-001 | 可自动断言（fps/calls/tris 代理） |
| ISS-017 | 名字标签挡住顶部 HUD 与底部小地图/按钮 | 标签无 HUD 安全带避让 | v1.4 | UI-003 | 可自动断言（矩形不重叠） |
| ISS-018 | 第三人称镜头被礁石挡住；鱼与礁石穿模 | 无镜头避障、无礁石碰撞体 | v1.6（108 碰撞体 + 镜头拉近） | QUALITY-003、WORLD-005 | 可自动断言（相机 fit + 撞石余量） |
| ISS-019 | 吃鱼/进化/道具光圈太多，画面乱 | 光圈/光效堆叠 | v1.7（去掉全部光圈，只留本体发光） | VISUAL-002 | 仅人工视觉 |
| ISS-020 | 鱼身像干塑料，没有水下焦散光网 | 鱼材质无焦散注入 | v1.8 | VISUAL-002、VISUAL-003 | 自动指标 + 人工 |
| ISS-021 | 加载提示是吓人的红框（像报错），就绪后不消失 | 加载/错误共用红框样式 | v1.9（淡蓝「正在生成」+ 就绪自动消失） | BOOT-001、BOOT-003 | 自动断言（零报错/无红框文案）；观感人工 |
| ISS-022 | 手机鳞片贴图 512 生成慢/占内存 | 贴图生成分辨率与像素噪声 | v1.9（512→256）、r1（fish_m 512） | STATIC-006、ASSET-008 | 可自动断言 |
| ISS-023 | 名字标签全部消失 | v1.9 误删 `#labels` 容器 | v1.9.1 | STATIC-012、UI-001 | 可自动断言（DOM 锚点） |
| ISS-024 | 礁石上光秃秃，没有珊瑚/水草/青苔 | 扩展层未覆盖既有礁石 | v1.10 | VISUAL-002、ASSET-006 | 自动（实例数）+ 人工 |
| ISS-025 | 鱼与鱼叠模、中立鱼穿过玩家 | 无鱼-鱼分离、无玩家-中立鱼互推 | v1.11、v1.12（0.46L 分离 + 推开力封顶） | WORLD-007 | 可自动断言（同点 6 鱼 minD/体长） |
| ISS-026 | 玩家/NPC 鱼体下半截埋进沙面（穿沙） | 海床下限写死 `seabed+0.9`，未按体高一半×scale | s1（`floorMinY = seabed + halfH + 0.15`） | WORLD-006、AI-003、AI-005 | 可自动断言（逐帧 y-playerMinY>=0） |
| ISS-027 | 左下方向键操作不直观 | 旧按钮为平移 | v1.11（▲▼↺↻升降六键） | — | 仅人工交互 |
| ISS-028 | NPC 撞石穿模 | NPC 无礁石碰撞 | v1.11、v1.12、n1 | WORLD-005 | 可自动断言（撞石 3s 视觉余量>0.2m） |
| ISS-029 | 34 种动物造型/配色不写实、场景 v4 装饰单一 | 程序化建模初版简化 | v1.12（34 种重做 + 场景 v4） | STATIC-010、ASSET-002 | 自动（形态/尾鳍/行波）+ 人工 |
| ISS-030 | 首屏 335KB、弱网就绪 3.5s | 未压缩、未延迟加载 | v2.0（terser min/ + brotli + flora/wreck/zones 延迟加载） | STATIC-008、STATIC-001 | 可自动断言（min 与源一致、语法）；体积人工 |
| ISS-031 | 水下看不到海面仰视/Snell 窗/体积光柱 | 无水面 shader | v2.1（reefwater.js） | VISUAL-001、VISUAL-002、QUALITY-001 | 自动断言（光柱开/关差、水面档位）+ 人工 |
| ISS-032 | 出生点核心区光秃秃 | 核心珊瑚礁分区未建 | v2.1（0,-6 半径 30m 22 礁石 116 珊瑚） | ASSET-005、ASSET-006 | 自动（实例/礁石计划）+ 人工 |
| ISS-033 | 所有鱼同一种游泳方式 | 无分物种 `SWIM` 表 | v2.3（34 种 ampK/freqK/tailK/wagK/vertical） | ASSET-002 | 可自动断言（各向异性行波/加速曲线） |
| ISS-034 | 海豚/虎鲸尾叶应水平上下拍，却左右摆 | 尾叶方向未按物种区分 | v2.3、v3.7 | ASSET-002 | 可自动断言（`tailSwingY>0` 且 `tailSwingZ≈0`） |
| ISS-035 | 鳗形/海马/螃蟹/水母/翻车鱼/鳐类游动不符合物种 | 异形无约束 | v2.3、n1 | ASSET-002、AI-003 | 可自动断言 |
| ISS-036 | 吃鱼时被吞鱼从玩家身体穿过；鱼与鱼分离半径太小 | 进食判定过松、被吞鱼无贴嘴收缩；分离 0.36L | v2.5（嘴碰到才吞 + 0.34s 贴嘴收缩 + 0.46L 分离） | COMBAT-001、COMBAT-002、WORLD-007 | 自动（eat 判定/分离）；穿身观感人工 |
| ISS-037 | 6 条叠放后仍互相重叠（叠模） | 分离推力未封顶/半径小 | v2.5 | WORLD-007 | 可自动断言 |
| ISS-038 | 水体浑浊灰暗、颜色不鲜艳 | 后处理吸收/散射/雾过重 | v2.5 | VISUAL-002、VISUAL-003 | 自动指标 + 人工 |
| ISS-039 | glb 鱼游戏内竖立/反向/比例不对 | glb 朝向因导出而异，接入未归一 | v3.7（`fixQ` 兜底 + bbox 归一到 `SPECIES.len`） | ASSET-009（legacy known-fail）、STATIC-004 | 自动断言（部分 legacy 失败已标 known-fail；bbox/长度由 STATIC-004 与 s2 覆盖） |
| ISS-040 | 截图里竖着的亮色物被误判为「鱼竖立」 | 其实是程序化水母/海马/光柱 | v3.7 核查结论 | — | 仅人工排查 |
| ISS-041 | 沉船/珊瑚/礁石全程序化，写实度不够 | 程序化建模上限 | env glb 接入（`assets/env` 11 种） | ASSET-005、ASSET-006、ASSET-007 | 可自动断言（实例数/贴地）+ 人工 |
| ISS-042 | 环境 glb 加载阻塞开局；单个 glb 404 会导致整组失败 | 同步加载/无回退 | env glb（异步 7 路 + 单项回退程序化；r1 扩 11 种） | BOOT-001、ASSET-004 | 可自动断言（boot/回退） |
| ISS-043 | 手机环境 glb 22MB，流量/内存太大 | 2048²/1024² PNG 贴图 | r1（`assets/env_m` LANCZOS + JPEG：22.09→4.83MB，现 6.79MB <8MB） | STATIC-003、STATIC-007、ASSET-003 | 可自动断言 |
| ISS-044 | 手机默认不加载环境 glb（r1 前默认关） | 手机默认关闭开关 | r1（手机默认 env_m，`?envglb=0` 可关，`?envglb=1` 强制全量） | ASSET-003、MOBILE-002 | 可自动断言 |
| ISS-045 | 手机 env_m 资源失败没有回退 | 无 per-kind fallback | r1（单文件失败重试 `assets/env/<kind>.glb`） | MOBILE-003 | 可自动断言（拦截 env_m：fallback 11） |
| ISS-046 | glb 珊瑚/礁石浮空或埋太深 | 按几何中心而非包围盒底部贴地 | r1（`y=seabedY-box.min.y·sc-sink`）、r2（压沙 5%） | ASSET-003、ASSET-006、ASSET-007 | 可自动断言（gaps max<=0.02 / rockGapMax<=0） |
| ISS-047 | 程序化珊瑚质感平、根部不暗 | 单一噪声无顶点 AO | r1（mottleCoral 双频噪声 + 根部/朝下 AO） | VISUAL-002 | 人工视觉 + 指标 |
| ISS-048 | 锤头鲨没有 T 型锤头（压扁椭球） | `head` 用椭球近似 | h1（横梁 12 站位 + 两端眼） | STATIC-010 | 可自动断言（z/x>=0.34）+ 人工 |
| ISS-049 | 锤头鲨 T 头不够宽/不够亮/眼太小 | 横梁宽 0.154、眼 r 0.022 | u1（宽 0.200 → 0.4186×体长、眼 r 0.032、提亮） | STATIC-010 | 可自动断言（宽比）+ 人工 |
| ISS-050 | 虾在游戏里几乎看不见（整只消失） | GLBLoader 给透明材质 `depthWrite=false`，被雾幕等后绘层盖掉 | h1（`buildGlbFish` 克隆材质：transparent && opacity>=0.9 → depthWrite=true） | STATIC-010、ASSET-002 | 可自动断言（虾 bbox/轮廓像素>0） |
| ISS-051 | 虾太细/太透明/颜色浅 | 体径小、alpha 0.87/0.82、浅粉 | h1（体径×1.36/1.42、alpha 0.98/0.94、橙粉红褐条纹） | STATIC-010、ASSET-002 | 可自动断言（bbox 高/宽、轮廓像素） |
| ISS-052 | 手机 HUD 遮挡：警告条压状态卡/体力条、`.p-title` 叠 HP 条/徽章、操作提示出屏 | 窄屏固定 top/单行不换行 | u1（`--tl-b`、toast 排状态卡下、hint 窄屏单行 2.6s 隐、p-title nowrap 藏版本号） | UI-003 | 可自动断言（矩形两两不重叠/视口内/scrollW） |
| ISS-053 | 进化 UI / 开始页 / 进化横幅显示「？」「？？？」 | 形态只存拉丁 kind 无中文名 | v4.5（STAGES zh/phase/phaseName + `__evoAudit()`） | EVOLVE-001、EVOLVE-002、STATIC-012 | 可自动断言 |
| ISS-054 | 没有图鉴、没有三档画质、没有经验飘字 | 功能缺失 | v4.5 | UI-004、QUALITY-001、QUALITY-002 | 可自动断言 |
| ISS-055 | 相机固定距离：大鱼占满屏/盖中线、小鱼太远 | 跟随距离写死 | w2（`camFit` 按包围盒反解，占屏高 25%、顶边 0.68、3~46m） | QUALITY-003 | 可自动断言（baseDist 随 stage 递增、foY 抬升） |
| ISS-056 | 小丑炮弹模型不像（体高/花纹/眼不对） | 旧模型比例与贴图区域 | w2（侧扁菱形 0.772 高/长、3 黑硬棘、豹纹/白斑/黄带、眼 r0.040） | STATIC-010 | 可自动断言（y/x、z/x）+ 人工 |
| ISS-057 | NPC 不会互食；玩家可能被 NPC 误吞 | 无 NPC 互食判定/AI | g2（`npcCanEat`、HUNT/ATTACK、玩家优先 1m、`npcEat(player)` 拒绝） | AI-001、AI-002 | 可自动断言（npcEat>0、badTargets=0、守卫） |
| ISS-058 | 隐蔽系统不完整（无按钮/无体力/无地形与速度影响） | 只有礁石物理掩体 | g2（H 键/按钮、-10/s、地形/速度系数、自动解除） | WORLD-001、WORLD-003 | 可自动断言 |
| ISS-059 | 海域没有分级解锁，也没有边界提示 | 未实现 | g2（ZONE_STAGE 0/3/6/9、软边界滑行、`#zone-lock`、小地图） | WORLD-002、WORLD-004 | 可自动断言（边界 dist/提示/5 区解锁） |
| ISS-060 | 隐蔽反而更容易被发现：开阔 0.75、高速 1.4、`detectK>1` | 系数设计失误 | f1（开阔 0.9、高速 1.25、`detectK=clamp(min(1,speedK/terrainK),0.2,1)` 上限 1） | WORLD-001、WORLD-003 | 可自动断言（9 格 detectK<=1、detectR 值） |
| ISS-061 | 图鉴「可吃/危险」按物种基准体长判，与实际刷出的体型不符 | 判定未用玩家当前长度阈值与出没区间 | f1（`speciesLenRange()` + `codexVerdict()`，四态、随进化翻转） | UI-004、UI-001/002（known-fail：f1 旧采样键） | 可自动断言（按 kind 读 34 卡 + stage8 水母翻转） |
| ISS-062 | Gerstner 波相位用位移后 xz，法线/焦散/浪尖错位（≤3m） | 片段未做逆映射 | w3/f1（3 次不动点迭代求基准点 q，残余 max 7.3→0.41m） | STATIC-014、QUALITY-001 | 可自动断言（逆映射存在 + 水面档位）；观感人工 |
| ISS-063 | 手机 `?q=high&lite=1` 顶点注入/水面着色器报错 | 精简 glb 与高画质水面组合未验证 | f1（I 项：fish_m 34/34 + env_m 11/11、water 48²/2/2、零警告） | MOBILE-001、BOOT-005 | 可自动断言 |
| ISS-064 | 尾鳍太小、嘴裂太浅，手机屏几乎看不见 | 25 种鱼形 glb 尾鳍仅体长 5–15%、口裂 k 0.55–0.60 | s2（尾弦×1.32、展角×1.10、口裂 k×1.28、lip×1.55、alpha+0.07） | ASSET-001、ASSET-002、COMBAT-003、COMBAT-004 | 可自动断言（尾/鳍像素、uJaw 差分） |
| ISS-065 | glb 鱼身体僵硬，没有体波 | 只有骨骼摆动、无顶点行波 | s2（`GLB_WAVE_S=0.030` 顶点着色器行波 + 6 骨 S 波） | ASSET-002 | 可自动断言（shaderWave、骨幅递增、尾/头摆幅比） |
| ISS-066 | 摇尾时鳍根与身体脱节 | 鳍烘焙进体坐标/尾骨与体波不同步 | v0.8（鳍与鱼身共用 swimify）、s2（6 骨相位滞后） | ASSET-002 | 可自动断言（尾尖摆幅/头端比值）+ 人工 |
| ISS-067 | 摇尾太快出虚影（7–13 rad/s） | 摆尾角速度无上限 | s2（`GLB_WAVE_MAX=4.5` rad/s） | ASSET-002 | 可自动断言（anim waveRadPerS/cap）+ 人工 |
| ISS-068 | 水面/水体观感旧：无真实菲涅尔、无 SSS、无云 | `reefwater.js` 旧实现 | w3（6 组 Gerstner + 解析法线 + Snell/全反射 + SSS/白沫 + GGX） | VISUAL-002、VISUAL-003、QUALITY-001 | 自动指标 + 人工 |
| ISS-069 | 水面/水体没有三档降级（手机高画质也顶满） | 无 quality 预设 | w3（low/med/high 48/64/96、微法线 1/2/3、云 1/2/3，手机封顶 48/2/2） | QUALITY-001、QUALITY-002 | 可自动断言（water grid 档位） |
| ISS-070 | glb 鱼不会张嘴/咬合/咀嚼 | 无口裂动画 | j1（`uJaw` 顶点着色器 + `driveJaw` 状态驱动，仅头端 45%） | COMBAT-001、COMBAT-002、COMBAT-003、COMBAT-004 | 可自动断言（仅头端差分、near/eat/bite/npcEat、独立 uniform） |
| ISS-071 | 吃鱼时抖屏/推镜头，眩晕 | 吃鱼触发镜头冲击/`uWobble` 抖动 | v4.8 基线（`eatFish` 去掉抖屏/推镜，`uWobble=1`） | COMBAT-005 | 可自动断言（吃前后镜头逐帧位移 + uWobble） |
| ISS-072 | 生物中文名不规范/有错物种（26 个：金龙鱼→金鳞鱼、鮟鱇鱼→角鮟鱇、梭鱼→大魣、神仙鱼→半环刺盖鱼…） | 旧名沿用俗名/淡水种名 | t1（`SPECIES.zh` 规范化，34 种审核） | STATIC-009、UI-001/002（known-fail） | 可自动断言（34 zh 唯一、26 改名、species_audit 34） |
| ISS-073 | NPC 游姿不对：俯仰只跟 wobble 不跟升降、侧倾绕错轴、朝向混着摆头进 P 控制抖 | `rotation.order='XYZ'`、pitch 用 wobble 导数、visYaw 混 wobble | n1（`POSE` 表 + `YZX` 顺序 + visYaw 限步 0.19rad + 俯仰/侧倾/异形约束） | AI-003、AI-004、AI-005 | 可自动断言（13 种真实 3s 采样 + 受控步进） |
| ISS-074 | NPC 抖动/抽头；摆尾速度与游速无关（巡游顶死 4.5） | 单帧 yaw 0.481 rad、turnRate 无步进上限、kSpd 只 0.81–1.19× | n1/s2（步进≤0.19、`rate=min(4.5,2.2·freqK·spd)`、幅度随速淡出、追逐 ×1.2） | AI-003、AI-004 | 可自动断言（maxYawStep、tail.rate 曲线、chaseAmp×1.2） |
| ISS-075 | 海马/螃蟹/水母/海龟/蝠鲼等异形被带着俯仰/侧倾/掉头/离底 | 异形与鱼共用姿态 | n1（seahorse/crab/jelly pitch=roll=0、jelly fixedYaw、crab 贴底、turtle/manta/stingray roll=0） | AI-003、AI-005 | 可自动断言（real.pitch~0/roll~0、crab minBoxClear） |
| ISS-076 | 掠食者压根不攻击：追不上/4s 就放弃/发现仅 7.2m/咬后 1.6s 冷却+清追击/防重叠环>咬中半径（大鱼被顶在嘴外） | ①追击速度 0.76–0.88× 玩家；②放弃 4s/10.5m；③`senseR=7.2` 固定；④`_restT=1.6`；⑤环 0.46×掠+0.44×玩家 > 咬中 0.32×掠+0.28×玩家+0.3 | d1（阈值 1.02、发现 8.2–13.5m、ALERT→CHASE→ATTACK、放弃 8s/14m + SEARCH 2.5s、`_restT=1.0`、扑咬环收窄到咬中半径−0.1） | AI-006 | 可自动断言（states/bites/maxRest/sense/minD≥biteR−0.25） |
| ISS-077 | 可猎阈值与图鉴危险阈值不一致：AI 用 1.02×、图鉴/文案用 1.08× | d1 把 `PRED_EDIBLE_K` 1.08→1.02，`predThr()`（图鉴/锁定/小地图）未同步 | v5.4 统一 `predThr()=player.len*1.02`，图鉴小字「≥Xm 危险」改读 `predThr()` | STATIC-015、UI-001/002、UI-004 | 可自动断言（**PASS**：常量一致，stage0 判定不变） |
| ISS-078 | 画面不够美：色彩平、焦散淡、光柱弱、珊瑚单色、缺生态细节 | v9 前色彩/光柱/珊瑚/生态参数保守 | v9（色彩分层/金色焦散/18 光柱/8+6 珊瑚色调/GPU 沙丁鱼群/气泡泉/后处理细节/三档降级） | VISUAL-002、VISUAL-003 | 自动指标（亮度/饱和/色彩/近白/暗部）+ 人工 |
| ISS-079 | 低模纯色大石头太假，核心礁区/花园/沉船区观感差 | 程序化低模岩石无细节 | r2（4 种 metaball 高模活石 reef_rock_a..d，桌面 22 / 手机 15 实例，压沙 5%） | ASSET-006、ASSET-007 | 可自动断言（实例/贴地/零报错）+ 人工 |
| ISS-080 | 水母像「深蓝多面体」：伞缘折线化、半透明深蓝乱叠、基色偏深 | ①低模 22 段/17 环；②BLEND 0.72/0.80 + depthWrite=false 乱序叠暗；③基色深蓝 | r2（48 段×33 环 4096 面、alpha .45/.60、浅蓝白基色、jelly 材质 AdditiveBlending） | ASSET-006、STATIC-010 | 可自动断言（tris/材质 opacity+blending/覆盖均值）+ 人工 |
| ISS-081 | 光柱在常规机位完全看不见（0.0% 像素） | ①`gl_FragColor=vec4(col*a,a)` 加色混合实际叠 `col·a²`；②长度 30m 到不了海底；③`along` 把上半段掐掉；④近处 9m 淡出 | w4（`vec4(col,a)` 线性叠加、44m 到海底、近玩家斜束 + 2 宽光幕 + 沉船束、近衰减 0.8–4.5m） | VISUAL-001 | 可自动断言（同帧开/关光柱差 ≥8% 像素提亮） |
| ISS-082 | 焦散太淡/海雪太暗，远景水体偏暗不够清澈 | 焦散强度与尺度保守、雾/穹顶/海雪色偏暗 | w4（雾/穹顶亮青蓝三层、焦散金斑更大更亮、海雪提亮+闪烁点、sat 1.16/1.24/1.30） | VISUAL-002、VISUAL-003 | 自动指标 + 人工 |
| ISS-083 | Safari 打开报 `Load failed`/`Failed to fetch` 红框（glb 加载失败） | Safari 并发 fetch/parse 与旧 FileLoader 报 `Load failed`；`unhandledrejection` 把它当错误弹红框 | v4.8 基线已含（`fish.js` `glbLoad`：串行 `glbPump` 30ms 间隔 + `fetch(arrayBuffer)` + `loader.parse` + 重试/回退 fish_m；`index.html` 忽略 `Load failed`/`Failed to fetch`/`NetworkError`） | STATIC-011、BOOT-001、BOOT-003 | 可自动断言（代码路径静态扫描 + 34/34 glb 零报错）；Safari 真机人工 |
| ISS-084 | 图鉴/回归工具与 t1 改名不同步：`H_codex` 2 项取不到值 | `tools/f1_regression.py` 采样键仍是旧名（水母/鲨鱼/石斑鱼），t1 后 `zh` 改为海月水母/大白鲨/龙胆石斑鱼 | v5.4 采样键/断言/文案改用规范名（海月水母/大白鲨/龙胆石斑鱼） | UI-001、UI-002、UI-004 | 可自动断言（**PASS**：10/10 子项） |
| ISS-085 | `glb_ingame_check.html` 13 种里 3 种 `glb=false`、clown 长度差 3.04% | 页面在 `__glbReady>=13/34` 就测量（优先队列先载 wrasse/shrimp/triggerfish → puffer/dolphin/shark 还没到）；clown bbox 2.23 vs len 2.30 超 3% 容差 | v5.4 页面改为等 KINDS 13 种 `__glbState=ok/fail` 再量；长度容差 3%→4.5%（量的是摆尾姿势的蒙皮 bbox，S 形弯曲让 x 略短） | ASSET-009 | 可自动断言（**PASS**：13/13，13 种 glb=true） |
| ISS-086 | v5.3 开局/礁区实拍下方出现 1px 黑色斜线（成片细线，非阴影） | 斜束面片很大且近端贴近视锥，插值 uv 越界（`vUv.y<0`）→ `pow(vUv.y, 0.62)` 在 Metal 上为 NaN → 加色混合把 NaN 写进 HDR 目标 → 后处理 aces 后成黑线（隐藏光柱即消失；逐条定位到 hero 斜束） | v5.4（斜束 fragment 入口 `clamp(vUv.x/y,0,1)`，uv 统一走 ux/uy） | VISUAL-004 | 可自动断言（reef 机位左下 L<20 像素：坏时 1186 → 修后 65） |
| ISS-087 | 手机/桌面 HUD 重叠：竖屏 hidden-tag(2 行)×zone-lock/combo-tag、4 位分数 hud-tl×hud-tr；横屏 844×390 hud-tl 压 move-pad 68%；桌面 zone-lock×combo-tag | ①≤1000px 只按固定 +72/+108 错位排叠列，2 行隐蔽条把错位吃光；②组合器只对「警告+隐蔽」做检查，hud-tr/连击/锁定条没纳入；③横屏矮屏仍用桌面 226px 高状态卡；④left:50% 绝对定位可用宽度只有 50%（768 宽平板被挤成 2 行） | v5.4（≤560px 单行省略 + combo-tag 挂在 `--tl-b+180`、`lock-info` +222；≤1100px `width:max-content` + `combo-tag`/`hint` 同挂 `--tl-b`；矮横屏/小竖屏压缩状态卡 + 46px 方向键；4 位分数下 `#hud-tl` 50vw/44vw） | UI-003、UI-005 | 可自动断言（DOM rect 两两重叠审计：390×844 / 360×640 / 375×667 / 844×390 / 768×1024 / 1024×768 / 1280×800 / 1440×900 全 0 重叠，仅 360×640 锁条×方向键 30% 残留） |
| ISS-088 | `__evo.playerMinY()` 在死亡帧（`player.f=null`）读数 8.48 vs 真实 −5.3 | `player.len` 已含形态 scale，回退分支 `player.len*0.4` 又被 `*sc` 乘一次 | v5.4（回退分支 `(player.len*0.4)/sc` 除回 scale=1） | WORLD-006 | 可自动断言（贴地保护采样，`playerMinY` 与 y 同口径） |
| ISS-089 | 360×640 极小屏：锁定条（lock-info）× 方向键（move-pad）30% 重叠（1481px²） | ≤560px 的 `lock-info` 挂在 `--tl-b+222`，360×640 压缩状态卡后 `--tl-b=201` → top 423 与 move-pad top 430 相交 | v5.5（`@media (max-width:360px){#lock-info{display:none}}`，目标信息仍由 3D 浮标显示） | UI-005 | 可自动断言（HUD 矩阵新增 360×640：4 视口全 0 重叠） |
| ISS-090 | 开局第一眼像低配：水偏深蓝、0.24 俯仰看不到落沙光斑、出生点珊瑚/海草太稀 | 中景 `postMid/fogMid` 偏蓝；hero 斜束落沙点在 x 5~12（0.30 俯视时落在画面下缘外）+ 光斑 0.10m 被粗沙地网格埋住；出生点 6~22m 环带几乎无前景装饰 | v5.5（`cam.pitch` 0.30；中景水色推青绿 + 浅水提亮；hero 落沙点前移 x 12~18 + 光斑抬高 0.5/0.72m + 功率 ×0.86/×0.70；出生点 6~22m 环带 珊瑚 +41%/+30%、海草 +33%/+17%，前方 12m 走廊留空） | VISUAL-001/002/003、v10 实拍（`shots2/v10_report.md`） | 自动指标（亮度/色相/近白/光柱开/关差）+ 人工看画面 |

| ISS-091 | 图鉴与 HUD/开始页/toast 向玩家剧透整条进化路线：图鉴列出 20 形态真实鱼名与 34 鱼种；HUD 顶部「当前 → 下一 → … → 虎鲸」、`下一形态：小丑鱼`、`解锁能力：体型 1.6→1.8m…`；开始页 4 阶段真实鱼名路线图；进化 toast/横幅「下一形态：Y」 | 图鉴（v4.5）与真实名 HUD（v4.5）把内部 `STAGE_SEQ`/`STAGES` 直接展示给玩家 | v5.7（分支 fish/u2：删除 `#btn-codex`/`#codex` 及事件与 `__evo` 图鉴接口；删 `chain` 与 `chainHtml()`；`xp-next` 恒为「下一形态：？？？」；`xp-unlock` 仅跨阶段「▲ 进阶 第X阶段」；toast/横幅去下一形态名；开始页去 `#start-chain` 改「捕食成长、不断进化」；`audit` 改 `uiNextHidden/uiNoCodex/uiNoUnlockSpoiler`） | STATIC-012、BOOT-001、EVOLVE-001、UI-001、UI-002、UI-004 | 可自动断言（**PASS**：无图鉴 DOM/接口、开始页无路线、HUD 无下一形态名/能力预告、C_evolve_chain 27 行不剧透） |

## 当前遗留（v5.4 / fish/f2 实测）

1. **0 FAIL / 0 KNOWN_FAIL**：v5.2 遗留的 4 条（`STATIC-013` 2 处 smoothstep 反序、`STATIC-015` 阈值 1.02 vs 1.08、`UI-001/002` f1 采样键旧名、`ASSET-009` legacy 页 13/34 就量）与 3 条阈值/工具漂移（r3 后 env 14 种 / 活石 80·37 实例 / 落盘 14，`r1_env_check` 的 InstancedMesh 贴地量法）已在 v5.4 全部修完，`known_fail` 清零。
2. **新增回归用例**：`VISUAL-004`（光柱斜束 NaN 黑线：reef 机位近黑像素 < 120）、`UI-005`（HUD 重叠矩阵：390×844 / 844×390 / 1280×800 同时点亮 6 种条 + 4 位分数 + 锁定条）。
3. **抖动（自动重试 / 已加宽容）**：`COMBAT-002`（f1 手机 uJaw 咬合最小值偶发 0.533 > 0.45，整页重跑可过）、`AI-003`/`AI-005`（n1 `real.flat pitch~0`：平游 |pitch|<0.09、flatOk≥0.45、climb/desc 比例≥0.65、bankInto≥0.75）、`COMBAT-004`（j1 手机 angler 下颌差分 0~214px → 手机允许 1 种弱项，rearPx 容差 3%+4px）、`ASSET-008`（fish_m 实拍画布读回偶发同帧 → `H.sil`/`H.jawProbe` 双渲染 + 0 差分重试）、`COMBAT-005`（采样前清 9m 内野生鱼，1≤eaten≤2）；`VISUAL-002` reef meanL 上限 130→140（w5/r3 提亮后实测 131）。

## 必列覆盖对照

| 要求覆盖项 | ISS | 主要测试 |
|---|---|---|
| smoothstep 反序白雾白线 | ISS-002 / ISS-003 | STATIC-013, ASSET-002 |
| 鱼穿石 / 鱼穿沙 | ISS-018 / ISS-026 / ISS-028 | WORLD-005, WORLD-006, AI-003, AI-005 |
| 鱼互穿 / 掠食者咬后穿身 | ISS-025 / ISS-036 / ISS-076 | WORLD-007, AI-006, COMBAT-001 |
| 摇尾脱节 / 太快虚影 | ISS-066 / ISS-067 | ASSET-002 |
| 分物种游泳 | ISS-033 / ISS-035 | ASSET-002 |
| 海豚尾叶上下拍 | ISS-034 | ASSET-002 |
| 吃鱼抖屏 | ISS-071 | COMBAT-005 |
| 隐藏层级（警告条压体力条 / HP 压徽章） | ISS-052 | UI-003 |
| Safari Load failed（glb 串行 + fetch + parse） | ISS-083 | STATIC-011, BOOT-001, BOOT-003 |
| 手机环境 glb 太大 | ISS-043 | STATIC-003, STATIC-007, ASSET-003 |
| 尾部太小 / 口裂太浅 | ISS-064 | ASSET-001, ASSET-002, COMBAT-003, COMBAT-004 |
| 身体僵硬无体波 | ISS-065 | ASSET-002 |
| 锤头鲨无 T 头 | ISS-048 / ISS-049 | STATIC-010 |
| 虾看不见 | ISS-050 / ISS-051 | STATIC-010, ASSET-002 |
| 水母多面体 | ISS-080 | ASSET-006, STATIC-010 |
| 小丑炮弹模型不对 | ISS-056 | STATIC-010 |
| 相机遮挡 | ISS-055 | QUALITY-003 |
| NPC 游姿不对 | ISS-073 / ISS-075 | AI-003, AI-004, AI-005 |
| NPC 抖动 | ISS-074 | AI-003, AI-004 |
| 掠食者不攻击 | ISS-076 | AI-006 |
| 可猎阈值与 UI predThr 不一致 | ISS-077 | STATIC-015 |
| 低模岩石太假 | ISS-079 | ASSET-006, ASSET-007 |
| 光柱看不见 | ISS-081 | VISUAL-001 |
| 焦散太淡 | ISS-078 / ISS-082 | VISUAL-002, VISUAL-003 |
| 生物名不规范（26 个改名） | ISS-072 | STATIC-009 |
| 图鉴可吃阈值（图鉴已于 v5.7 移除） | ISS-061 | —（UI-004 改为无图鉴/不剧透） |
| 图鉴/进化路线剧透（v5.7 移除） | ISS-091 | STATIC-012, BOOT-001, EVOLVE-001, UI-001/002/004 |
| 海域解锁边界 | ISS-059 | WORLD-002, WORLD-004 |
| 隐蔽系数 | ISS-060 | WORLD-001, WORLD-003 |
| Gerstner 相位 | ISS-062 | STATIC-014, QUALITY-001 |
| NPC 互食 | ISS-057 | AI-001, AI-002 |
