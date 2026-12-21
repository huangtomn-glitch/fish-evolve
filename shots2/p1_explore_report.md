# p1 探索式实测报告 —— fish-evolve v5.2（`fish/p1`，基线 `f98e292` / origin/main）

> 做法：不开画面「看代码猜」，而是用 headless Chrome（ANGLE Metal）打开真实 `index.html`，像 QA 一样从点「开始」玩到第 26 形态：
> 真实鼠标点按钮、真实键盘按键（W/A/D/Q/E 移动、空格冲刺、H 隐蔽）、自动驾驶找饵捕食，配合 `__evo` 调试接口做定点动作（强制进化、`__evo.eat`/`__evo.bite`、传送进各区），
> 同时每 0.5s 采样一次（位置/速度/旋转/HP/阶段/模型 kind/鱼群/掠食者/UI rects/fps/内存）+ 每段截图做 PIL 像素统计。
> 全部原始数据在 `shots2/p1_playtest.json`，本轮脚本 `tools/p1_playtest.py`（可原样复跑）。

## 0. 结论一览

| 项目 | 结果 |
|---|---|
| 跑的轮次 / 场景 | 最终数据 **1 轮 = 2 场景**（桌面 1280×800 `?q=high`、手机 390×844 `?q=medium&lite=1` dpr=2）；此前另有 5 轮完整/半完整运行用于校准误报、修脚本（详见 §4.3） |
| 游玩段 / 采样 / 动作 / 截图 / audit | 16 段（桌面 10 + 手机 6）· **576 次 0.5s 采样** · 97 个脚本动作 · **52 张截图** · 28 次 `__evo.audit()` |
| 玩到的形态 | 桌面 0→1→2（自然进化）→ 3/6/9/12/15/18/21/26（强制）；手机 0→1（自然）→ 2/8/14/20（强制） |
| **硬 bug（崩溃 / NaN / 卡死 / 模型错 / 越界 / HP 归零不重生）** | **0 个** |
| 自动监控报出的问题 | 桌面 2 条（medium 1 / minor 1）、手机 8 条（medium 3 / minor 5），全部是 **UI 重叠/贴边** + 1 个 **只在死亡帧出现的 API 读数 bug** |
| 中等（用户可见，可复现） | **3 条**：手机竖屏隐蔽条压住 zone-lock / combo-tag；手机横屏 HUD 压住方向键；手机竖屏 4 位分数后左上/右上 HUD 相叠 |
| 轻微 | 5 条：桌面 zone-lock×combo-tag、桌面 hint×hidden-tag 3px 贴边、`playerMinY()` 死亡后回退分支公式 bug、手机 hidden-tag×toast 贴边、2 张传送后截图的「亮度突变」为误报 |
| 控制台 / 页面报错 | 全程 **0** 个 `console.error`、**0** 个 `pageerror`/`window.onerror`（两场景一致） |

---

## 1. 环境与复跑

```bash
cd /Users/owl/agent-lab/fish-evolve-wt/p1
python3 tools/p1_playtest.py              # 自起 http.server（随机空闲端口，脚本退出即关）
# 或指向已有服务：
python3 tools/p1_playtest.py --base http://127.0.0.1:8790/index.html
# 冒烟（8s 自由 + 6s 阶段 + 只玩 1 个阶段）：
python3 tools/p1_playtest.py --only mobile --fast --screens /tmp/p1smoke --out-json /tmp/p1smoke/x.json --out-md /tmp/p1smoke/x.md
```

- 机器：macOS 27.2.1（arm64），Chrome for Testing（`~/.hermes/tools/chromium-1208`），`--headless=new --use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization`。
- **画面基线**：这台机器 headless 下桌面 `?q=high` 1280×800 只有 **~10–16 fps**（`shots2/w4_fps.json` 的基线 10.8 fps @1440×900），所以 fps 只做「相对同场景基线大幅下降」判定；帧率低 → `dt` 被钳在 0.05，**游戏内时间约是墙钟的 0.5–0.65 倍**（本轮桌面 60s 自由段 = 31.5 游戏秒）。本报告「每阶段玩 16s（手机 12s）」都是墙钟。
- **踩到的 headless 坑（写脚本的人注意）**：`Input.dispatchKeyEvent` 如果带 `nativeVirtualKeyCode`，macOS headless 下会让 `document.hidden=true` → `requestAnimationFrame` 停摆（游戏时间冻结、`PERF.win` 定格，看起来像「卡死」）。改成不带 native 的 `rawKeyDown/keyUp` 后页面照常收到 `e.key`、`hidden=false`；`Page.bringToFront` 能把已经 hidden 的页面唤醒。脚本里有兜底。
- 另一坑：本轮第 3 次完整运行时 Chrome 在手机场景 st14 断连（`ConnectionClosedError`），脚本现在会自动重跑该场景一次；最终数据这一轮无异常。

---

## 2. 这一轮跑了什么

| | 桌面 1280×800 `?q=high`（dpr 1） | 手机 390×844 `?q=medium&lite=1`（dpr 2, touch 模拟） |
|---|---|---|
| boot | 3.9s；`__glbReady=34` `__glbFailed=0`；`__envGlb 11/11`，instances 65；5 区；tier=high，pr 1.0，db 1280×800 | 2.8s；34/0；11/11，instances 37；5 区；lite=true，tier=medium，pr 1.08，db 421×911 |
| 开局 | 真实点击「开始」命中 `btn-start`（命中元素=按钮）；1.5s 后 `started=true` | 同上（touch 模拟下 click 正常） |
| 自由游玩 | **60s**（31.5 游戏秒）：自动找饵 + 真实按键；空格冲刺 / H 隐蔽+关闭 / 强制吃 1 次 / 自然进化（吃满 xp）/ 被咬 1 次 / 2 张截图 | **25s**（14.2 游戏秒）：同套动作 |
| 强制进化阶段 | **3, 6, 9, 12, 15, 18, 21, 26**，每阶段 16s（7.5–10.2 游戏秒） | **2, 8, 14, 20**，每阶段 12s（5.7–6.2 游戏秒） |
| 每阶段固定动作 | 冲刺(空格) → H 开 → 2.6s 后 H 关 → eat（偶数段）→ bite（st06/12/18/26）→ 图鉴（st06/12/18/26，真实点 📖 / ✕）→ 传送进区（st06 海藻森林 / st12 珊瑚花园 / st18 深海岩廊 / st26 核心珊瑚礁）→ 末截图 | 冲刺 → 隐蔽 → eat（偶数段）→ bite（st08/20）→ 图鉴（st02/14）→ 进区（st08 珊瑚花园 / st14 深海岩廊 / st20 海藻森林）；st02 在**隐蔽亮着时**去未解锁的海藻森林边界；最后横屏 844×390 |
| 未解锁海域 | st03 去珊瑚花园（需第 7 形态）→ 被软边界推回 `dist=47.5 = r+1.5`，`🔒 珊瑚花园 · 此海域需进化到第 7 形态解锁` | st02 去海藻森林（需第 4 形态）→ `dist=51.5 = r+1.5`，`🔒 海藻森林 …` |
| 死亡 / 重开 | st26 用 `__evo.bite` 把 HP 从 7 打到 0 → 结算面板 1.2s 出现（oScore 5,680 / 远古·红笛鲷 / 吞 16）→ 真实点击「再来一次」→ alive、hp 100、stage 0 → 再玩 4s | st20 同上 → 1.5s 出现（4,509 / 远古·沙丁鱼）→ 重开 OK → 再玩 3s（含隐蔽体力耗尽）→ 横屏检查 |
| 采样/动作/截图/audit | 407 / 60 / 31 / 18 | 169 / 37 / 21 / 10 |
| 结束时的 fps / 内存 | 中位 13.7（7.7–24），JS 堆 67→73MB 峰值、结束 53.5MB | 中位 14.1（10.6–30），峰值 74MB、结束 32.8MB |

**每阶段都验证了**：进阶段后 5s 内 HUD 名 == `STAGES[stage].name`、`player.f.kind == STAGES[stage].kind`、`xp-next` == 下一形态名（每 0.5s 采样里的 `chk`）、`__evo.audit()` allOk（20 形态 20/20；≥21 阶段 23/23；26 阶段 28/28）。
阶段实际时长（秒，墙钟/游戏内）：free 60/31.5、st03 16/8.5、st06 16/8.9、st09 16/8.9、st12 16/9.1、st15 16/9.6、st18 16/10.2、st21 16/9.1、st26 16/9.6、after_restart 4/2.7；手机 free 25/14.2、st02 12/6.2、st08 12/5.7、st14 12/6.2、st20 12/6.0、after_restart 3/1.5。

---

## 3. 发现的问题（人工复核后的清单）

> 证据里的采样编号是 `p1_playtest.json` 里 `samples[i]`（`i` 字段），rects 是 `getBoundingClientRect()` 的 `[left, top, right, bottom]`（CSS px）。

### 中等（3 条）

#### M1. 手机竖屏：隐蔽提示条（2 行）压住「未解锁海域」条 / 「连击」标签 / toast
- 现象：手机上 `#hidden-tag` 文案带地形/倍率/被察觉距离，390px 宽必折成 **2 行（59px 高）**；而 `#zone-lock` 的 `top` 固定 `calc(var(--tl-b) + 108px)`，`#combo-tag` 在 `top:42%`，`#toast` 在 `+8px` —— 2 行的隐蔽条会盖在它们上面。
- 证据（本轮手机采样）：
  - st02 `i=64,65`：`hidden-tag [98,333,293,392]` × `zone-lock [98,369,293,412]` → 重叠 **4485px² / 53%**（zone-lock 显示「🔒 海藻森林 · 此海域需进化到第 4 形态解锁」，玩家正好贴着海藻森林边界并开着隐蔽）。截图 `shots2/p1_mob_st02_locked_kelp.png`。
  - st14 `i=111`：`hidden-tag [98,303,293,362]` × `combo-tag [147,327,243,382]` → 重叠 **3360px² / 64%**（连击标签基本被盖住）。同采样还有 `toast [98,239,293,302]` 与 hidden-tag 顶边 1px 贴边。
  - 另两轮里还见过 `hidden-tag × toast` 5–7%（贴边 3–6px，本轮 3 次采样）。
- 复现：手机 390×844 → 进入未解锁海域边界（出现 🔒 条）或连吃 2 条以上（出现连击标签）时按 H 开隐蔽（或躲进礁石出现「掩体中」也会 1 行）。
- 建议（只给位置，不改主代码）：`index.html` 手机 `@media` 段里 `#hidden-tag { top: calc(var(--tl-b) + 72px); white-space: normal; max-width: 92vw; }` 与其后 `#zone-lock { top: calc(var(--tl-b) + 108px); }`、`#combo-tag { top: 42%; }`、`#toast { top: calc(var(--tl-b) + 8px); }`。最省事：手机上 `#hidden-tag` 改回单行省略（`white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 92vw`），或把 `#zone-lock` 下移到 `+140px`、`#combo-tag` 移到 `top: 50%`。

#### M2. 手机横屏 844×390：左上 HUD 卡压住方向键（move-pad）
- 现象：横屏 390px 高时仍用桌面断点样式，`#hud-tl` 高 226px（14,12→314,238），`#move-pad` 在 (12,161→182,272) → 重叠 **12936px² = move-pad 的 69%**，方向键上半部分被信息卡盖住（信息卡 `pointer-events:none`，按钮还能点，但视觉上重叠、标题/连击链与方向键糊在一起）。
- 证据：`samples[167]`（vw=844,vh=390）`hud-tl [14,12,314,238]` × `move-pad [12,161,182,272]`；横向其它控件都还在屏内（`zoom-pad [756,114,830,282]`、`btn-dash [746,288,828,370]`、`btn-stealth [666,300,730,364]`）。截图 `shots2/p1_mob_landscape.png`。
- 复现：390×844 进游戏后转横屏（或直接横屏打开）。
- 建议：加 `@media (orientation: landscape) and (max-height: 500px)`：`#hud-tl { width: min(250px, 44vw); }` 并隐藏 `#chain / #xp-hint / #xp-unlock`；或把 `#move-pad` 的 `bottom` 下移 / 改到左下角小尺寸。

#### M3. 手机竖屏 390px：分数变宽后右上角胶囊与左上 HUD 卡相叠
- 现象：`#hud-tr` 里的 `#p-score` 是 `条已吞下 N · 得分 N` 的 flex，分到 4 位数后整体变宽、左缘左移；`#hud-tl` 右缘固定 ~248px。实测：分数 498 → `hud-tr [250,12,376,56]`（不叠）；3,000 → `[239,…]`（叠 9px）；4,509 → `[232,…]`（叠 16px）。本轮共 **77 个采样**叠上（最高 704px² ≈ 11%，触发的是首个 220px²/4% 的 minor 记录；另一轮 13% 被判 medium）。
- 证据：`samples[78..154]`（st08–st20）共 77 个采样叠上；最大 `samples[145]`（st20，score 4,431）：`hud-tl [14,12,248,254]` × `hud-tr [232,12,376,56]` = 16px×44 = 704px²（hud-tr 的 11%）。截图 `shots2/p1_mob_st20_end.png`。
- 建议：`#hud-tl { width: min(300px, 56vw) }`（现在 62vw=242px，右缘 248 刚好压过去），或 ≤420px 时隐藏 `#p-score .m-hide`（文字换成图标）、给 `#hud-tr` 加 `max-width` 并缩 `#p-score` 字号。

### 轻微（5 条）

#### L1. 桌面 1280×800：`#zone-lock` 与 `#combo-tag` 重叠（58%）
- `samples[52..55]`（free，stage 0）：`zone-lock [496,220,784,252]` × `combo-tag [592,213,688,268]` → **3072px² / 58%**。stagger：`#zone-lock top:27.5%`（220px）而 `#combo-tag top:30%`（中心 240px）。触发条件：贴近未解锁海域边界（🔒 条亮着）且连吃。
- 建议：`#combo-tag { top: 36% }` 或 `#zone-lock { top: 24.5% }`（与 `#hidden-tag` 保持 10px 间距）。

#### L2. 桌面：`#hint` 与 `#hidden-tag` 3px 贴边（9%）
- `samples[399..404]`（after_restart）：`hint [327,152,953,187]` × `hidden-tag [550,184,730,216]` → 540px²，只是 hint 盒底与 hidden-tag 盒顶差 3px（文字基线未压）。重开游戏后 hint 重新出现、若此时已在掩体中就会同时亮。轻微。

#### L3. `playerMinY()` 在 `player.f == null`（死亡/结算帧）时把 scale 乘了两次 —— 只影响 `__evo.playerMinY` 读数
- 代码：`main.js:1066-1071`
  ```js
  function playerMinY(x, z) {
    const f = player.f, st = STAGES[player.stage];
    const h = (f && f.parts && f.parts.H) ? f.parts.H : player.len * 0.4;  // ← player.len 已含 scale
    const sc = (f && f.scale) || (st && st.scale) || 1;                    // ← 又乘一次
    return env.seabedY(x, z) + h * 0.5 * sc + 0.15;
  }
  ```
- 实测（手机采样 `i=154`，刚被咬死、`over=1`、`player.f=null`、stage 20 远古·沙丁鱼 len=10.12）：`__evo.playerMinY(-113.75, 29.21)` 返回 **7.87**，而同一坐标真实 `env.seabedY≈-7.4`（存活时 `pmin=-5.31` 量级），`player.y=-0.93` → 于是任何按 `y < pmin-1` 做的越界监控都会在死亡帧误报「穿地」。我用 20 次 `evolve()` 复现：`before pmin=-5.31`（f 存在）→ `after pmin=8.48`（f=null）。
- 影响：存活游玩时 `f` 一定存在（`updatePlayer` 只在 `alive` 时跑、`makePlayerFish` 先 spawn 再取 pmin），**不影响手感/碰撞**；受影响的是死亡到重开之间对 `__evo.playerMinY()` 的调用（自动化脚本、调试）。本轮监控已改为把这种情况记成 `pmin_after_death_api (minor)`。
- 建议：`const h = f && f.parts && f.parts.H ? f.parts.H : (player.len * 0.4) / ((f && f.scale) || (st && st.scale) || 1);` 或 f=null 时直接用 `SPECIES[st.kind].len * 0.4`。

#### L4. 手机：2 行 `hidden-tag` 与 `toast` 底部贴边 4–6px
- `samples[63]`：`toast [98,273,293,336]` × `hidden-tag [98,333,293,392]` → 390px² / 3%（本轮 3 次采样；另一轮 7%）。与 M1 同源（hidden-tag 2 行变高）。单行化后自动消失。

#### L5. 误报说明：2 条 `pixel_jump`（Δmean 48.5 / 55.3）
- `p1_mob_st02_locked_kelp.png`（上一张是进化后同场景 121.0 → 传送进深海藻林后 72.5）、`p1_mob_st08_zone_coral.png`（130.6 → 75.3）——都是「传送换区」导致的场景亮度变化，非画面异常。脚本后续版本已把 `zone/locked` 截图排除出亮度突变判定。

### 硬 bug（0 条）
本轮没有任何崩溃 / NaN·Inf / 卡死 / 模型错 / 越界 / HP 归零不重生。前几轮出现过的 hard 级自动报警全部是**脚本判定错误**，已在脚本里修正（见 §4.3）：
- `bite_no_damage`（HP 620→620、invuln=0.9）：玩家身上有护盾道具，`bitePlayer` 走「护盾挡一次」分支（`invuln=0.9`、不扣血）——按设计。已改为记录 `skipped=shield` 并校验 `shieldT` 确实减少。
- `stealth_no_effect / stealth_stuck_on`：隐蔽期间自动驾驶还在啃咬 → `eatFish()` 按设计「主动啃咬，隐蔽解除」；或玩家躲在礁石后 `hidden` 为真。已改为测试隐蔽时暂停自动驾驶 + 用 toast 文案区分自动解除。
- `player_below_floor`（死亡帧）：即 L3 的 `playerMinY` 回退分支。
- `stuck_zero_speed`：在未解锁海域软边界上朝区域内直推 → 速度 0 是设计（会显示 🔒 提示、可沿边滑行）。已加 `_nearLocked` 例外。

---

## 4. 自动监控记录与人工复核

### 4.1 最终一轮 JSON 里原样保留的 issues
| 场景 | 严重度 | code | 次数 | 说明 |
|---|---|---|---|---|
| desktop | medium | ui_overlap | 4 | zone-lock × combo-tag 3072px² 58%（stage 0, free）→ L1 |
| desktop | minor | ui_overlap | 6 | hint × hidden-tag 540px² 9%（after_restart）→ L2 |
| mobile | medium | ui_overlap | 1 | hidden-tag × combo-tag 3360px² 64%（st14）→ M1 |
| mobile | medium | ui_overlap | 2 | hidden-tag × zone-lock 4485px² 53%（st02）→ M1 |
| mobile | medium | ui_overlap | 1 | hud-tl × move-pad 12936px² 69%（横屏 844×390）→ M2 |
| mobile | minor | ui_overlap | 77 | hud-tl × hud-tr 220px² 4%（st08–st20）→ M3 |
| mobile | minor | ui_overlap | 3 | hidden-tag × toast 390px² 3%（st02）→ L4 |
| mobile | minor | pmin_after_death_api | 1 | 死亡帧 `__evo.playerMinY` 读数错 → L3 |
| mobile | minor | pixel_jump | 2 | 传送换区截图亮度变化 → L5（误报） |

### 4.2 监控覆盖的规则（每 0.5s 采样 + 0.25s 自动驾驶 tick）
- 报错：CDP `Runtime.exceptionThrown` / `console.error` / `window.onerror`（`shot.py` 同款注入）。
- NaN/Inf：`player.x/y/z/vx/vy/vz/yaw/tilt/len/hp/stamina/dashT/xp/score`、`player.f` 的 pos/rotation/scale、**鱼群全体**（`fishSys.list` 每条鱼的 x/y/z/scale 与 `root.rotation/scale`）。
- 越界：`|x|>180×1.05`、`|z|>128×1.05`、`y>46`、`y>WORLD.yMax+1`、`y<playerMinY-1`（存活帧）、`y<playerMinY-0.02`（陷入沙面）、连续 2 采样落在礁石碰撞柱芯 0.8r 内；鱼 `|x|>halfW+45`、`y>yMax+4`、`y<seabedY-5`。
- 卡死：按住 W 且 `speed<0.06` 连续 3s（排除未解锁海域软边界）。
- AI：掠食者 `_chasing && _chaseT > 8.6`（代码上限 `PRED_CHASE_T=8.0`）；`HP<=0 但 alive=1`；`alive=0 && over=0` 持续 4s；`over=1 && alive=1`。
- UI：`p-stage/p-form/hptext/sttext/xp-label/xp-next/zone-cur/eaten/score` 为空；body 出现 `undefined/NaN/[object`；`?`/`？` 计数；`scrollWidth>clientWidth` 溢出（14 个元素）；12 个 HUD 元素两两 rect 相交（阈值 24px²，按占较小元素比例定级 <12% minor / ≥12% medium）；元素出屏。
- 阶段/模型：HUD 名 vs `STAGES[stage].name`、`player.f.kind` vs `STAGES[stage].kind`、`xp-next` vs 下一形态名（0.5s 采样 + audit）。
- 性能：`fps<min(8, 基线×0.5)` 连续 4 采样；全程 fps 分段中位数下降 >40%；JS 堆首末 >1.6× 且 +80MB。
- 像素：截图 mean<8 全黑 / >245 全白 / std<3 纯色 / 相邻（排除图鉴、结算、开局、进化闪光、传送）亮度突变 >45。
- 动作级断言：冲刺扣 25 体力且 `dashCd>0.5`；隐蔽 `on=true`、10/s 耗体力、再按 H 翻转、体力耗尽自动解除且不为负；`__evo.eat` eaten+1；`__evo.bite` HP 降 22 且 `_jawSoft=0.4`；图鉴 34 卡 / 无横向溢出 / 关按钮与面板在视口内 / 点 ✕ 真关闭；进区 `zone-cur` 与 `zoneAt` 一致；未解锁区推回 `dist≥r+1.5`；死亡→结算→再来一次→回到 stage 0 HP 满。

### 4.3 前几轮被排除的假阳性 / 脚本修正（过程记录）
| 轮次 | 自动报警 | 人工复核 | 处理 |
|---|---|---|---|
| 1（冒烟） | `sample_js_error`×53、`start_click_failed`、`audit_ui_fail`、`death_flow_broken`、`restart_broken` | 探针没装上 + 键盘 `nativeVirtualKeyCode` 让页面 hidden、rAF 停摆（游戏时间冻结） | 修脚本：装探针、`rawKeyDown`、`bringToFront` 兜底、死亡/进化改轮询 |
| 2 | `bite_no_damage`×2（hard） | 玩家带护盾，`bitePlayer` 护盾分支 | 记录 `shield0`，护盾场景 `skipped=shield` |
| 2 | `stealth_no_effect`、`stealth_stuck_on`×2 | 隐蔽期间自动驾驶继续啃咬/被咬 → 设计内自动解除；off 时又把隐蔽打开了 | 测隐蔽时暂停自动驾驶；off 改成「翻转」语义 + toast 归因 |
| 3 | `player_below_floor`（hard） | 死亡帧 `playerMinY` 回退分支重复乘 scale（L3） | 单独记 `pmin_after_death_api` |
| 3 | `hud-tl × hud-tr` 3–13% | 真实 UI 重叠（M3），后续轮持续出现 | 保留（按比例定级） |
| 4 | `ConnectionClosedError`（手机 st14，Chrome 断连）、`scenario_exception` | 环境/资源问题，可复现性未定（前/后轮都正常） | 脚本加重跑一次 + `pkill` 残留 Chrome |
| 冒烟（最终脚本） | `stuck_zero_speed`（st02，x=-56.5,z=36） | 未解锁海域软边界上朝内直推（设计：可沿边滑行 + 🔒 提示） | 加 `_nearLocked` 例外 |

---

## 5. 通过项清单（实测数值）

| 检查 | 实测 |
|---|---|
| 开局 | `__glbReady=34/34`、`__glbFailed=0`、`__envGlb 11/11`（桌面 65 实例 / 手机 37）、`__zones` 5 区、`audit 20/20 allOk`、页面文本 0 个 `?/？`、tier/pr/db 与 `?q=` 一致、viewport 1280×800 / 390×844 |
| 真实点击 | 开始 / 图鉴 📖 / 图鉴 ✕ / 再来一次 四次点击都命中 `elementFromPoint =` 目标按钮（桌面 640,565.8 / 535；手机 195,625.5 / 549） |
| 自然进化 | 桌面 free 段 0→1（自动驾驶 + `__evo.eat` 攒满 4 条）→2（`evolve_natural` 再吃 5 条，xp 满 → `eatFish→evolve()`；HUD 立即「鞍斑蝴蝶鱼」）；手机 0→1（吃 2 条，「小丑鱼」） |
| 强制进化 | 桌面 8 次（3/6/9/12/15/18/21/26：n=1/3/3/3/3/3/3/5），手机 4 次（2/8/14/20：n=1/6/6/6）；每次 0.2s 内 HUD 名+glb kind 同步；`audit` 20/20 → 23/23（stage 21+）→ 28/28（stage 26+），mismatches=[] |
| 阶段/模型一致 | 576 个采样里 `HUD 名 == STAGES[stage].name` 且 `player.f.kind == STAGES[stage].kind` 全部成立（含 0–26 每个阶段）；`xp-next` 全部等于「下一形态：X」 |
| 捕食 | 自动驾驶自然吃到的：桌面 16 条/局（max）、手机 11 条/局；`__evo.eat` 12 次全部 eaten+1；`__evo.bite` 8 次全部有效（hp−22、`_jawSoft=0.4`、`invuln=1.1`；本轮无护盾道具，前几轮有 2 次 `skipped=shield`） |
| 自然被咬 | 桌面 19 次、手机 6 次 HP 自然下降（掠食者追逐→咬中跑通） |
| 掠食者追击上限 | `max _chaseT`：桌面 **7.93s**、手机 **1.88s**（上限 8.0s）——未见过度追击 |
| 冲刺（真实空格） | 桌面 10 次 + 手机 6 次：体力 100→75、`dashCd≈1.60–1.75`、`dashT>0` |
| 隐蔽（真实 H） | 开启 14 次（桌面 9 + 手机 5）全部 `on=true`，`drain ≈ 10.0/s`（9.99–10.01）；再按 H 关闭（手机 5/5；桌面 6/9，另 3 次在 1.55s 内被「啃咬/被咬」按设计自动解除，脚本按翻转语义再关）；`stealth_deplete`：体力 1.2 开启 → 耗尽自动解除（`on=0`，体力 9.8–10.2 回升，不为负） |
| 海域 | 未解锁：st03→珊瑚花园 `dist=47.5`（r+1.5）、st02→海藻森林 `dist=51.5`，均显示 🔒 条；解锁后：海藻森林/珊瑚花园/深海岩廊/核心珊瑚礁 4 区 `zoneAt` 与 `zone-cur` 完全一致（深岩廊传送后漂到 7.87m 仍在 r=60 内） |
| 图鉴 | 桌面 4 次 + 手机 2 次：34 卡、4 列/2 列、`overflowX=0`、面板 (280,48,1000,752)/(12,42,378,802) 在视口内、✕ 在视口内、`?` 计数 0；标签随体型翻转（st06 可吃13/看个体11/危险10 → st26 可吃29/不可吃2/看个体1/危险2）；点 ✕ 后 `isCodexOpen=false` + `hidden` |
| 死亡/重生 | HP 7→0（`__evo.bite`）：`alive=false`、`started=false`、结算面板 1.2s（桌面）/1.5s（手机）出现且 oScore/oForm/oEaten 非空；点「再来一次」→ `alive=true hp=100 stage=0 overHidden=true`；再玩 4s/3s 正常（含 `__evo.eat`/冲刺/隐蔽耗尽） |
| 帧率 | 桌面 7.7–24（中位 13.7，基线 12），手机 10.6–30（中位 14.1，基线 14.5）；无 `fps_low`（<min(8, 基线/2) 连续 4 次）；无分段下降 |
| 内存 | JS 堆：桌面 66.9→峰值 73.0→结束 53.5MB；手机 74.4→74.4→32.8MB；采样期无单调增长（`mem_growth` 未触发） |
| 像素 | 52 张截图全部非全黑/全白/纯色：mean 37–166、std 15–57、uniq 127–558、dark(<8) 0%、bright(>247) 0–2%（st02 截图里的白字/闪光） |
| 生态 | 自由+各阶段累计 `__eco`：桌面 npcEat 21 / npcHunts 180 / npcFlee 106 / **badTargets 0**；手机 12 / 59 / 46 / **0** |
| 控制台 | `cdp=[]`、`consoleErrors=[]`、`pageErrors=[]`（两场景 576 采样全程）；仅有 2 条既有 warning（three.js `build/three.js` deprecated；`sigmaRadians 0.05 is too large`） |

---

## 6. 截图清单与目检

52 张（`shots2/p1_{desk,mob}_*.png`，均为真实 1280×800 / 780×1688（dpr 2）/ 1688×780（横屏））：
- 桌面（31）：`00_start_screen` `01_started` `02_free_mid` `03_free_end` `st03` `st03_locked_coral` `st03_end` `st06` `st06_codex` `st06_zone_kelp` `st06_end` `st09` `st09_end` `st12` `st12_codex` `st12_zone_coral` `st12_end` `st15` `st15_end` `st18` `st18_codex` `st18_zone_canyon` `st18_end` `st21` `st21_end` `st26` `st26_codex` `st26_zone_core` `st26_end` `over` `restart`
- 手机（21）：`00_start_screen` `01_started` `02_free_mid` `03_free_end` `st02` `st02_locked_kelp` `st02_codex` `st02_end` `st08` `st08_zone_coral` `st08_end` `st14` `st14_codex` `st14_zone_canyon` `st14_end` `st20` `st20_zone_kelp` `st20_end` `over` `restart` `landscape`

目检（本会话无法看图，用 luminance ASCII 缩略图 + PIL 统计核对构图，摘 4 张）：

`p1_desk_00_start_screen.png`（mean 46.2, std 24.7）— 标题 + 阶段链 + 居中按钮都在；`p1_desk_st12.png`（138.4/37.7）— HUD 左上三栏 + 场景；`p1_mob_landscape.png`（105.9/47.7，1688×780）— 左上信息卡明显盖住左下方向盘（M2）；`p1_mob_st02_locked_kelp.png`（72.5/27.9）— 中部两条横幅叠在一起（M1）。

```
p1_desk_01_started.png                      p1_desk_st12.png
-:-:-:::::::::::::------=-=-==---:::::::-::-  -::-::::::::::::::--========---------::::::::::::-
::--::::::::......:=============-----::-:---  ::--::::::::......:=========-----::::::-----
-:::::::.::..::.:::--------=======---------   ::---------------::==========----==-===-------=====
::::::::::::::::::--======+=====+++===---==    -:---------=====--:==========:-:-----:::-:---=======
-----+=--=========+++==-=====++=====-==----    -:::::.::.:::::::::=============++++==========----
++===+=-=======+++*++==-=++++****+=====----    -----===================++++===++++++++===========-
==+====++++=++*#++****+=+****+=========----    -------==================+++++++++++++++++++========
----+==+#*====+==+++=++++--=**##***#*++=---    ----+==+*+++**###***#**###********+++++++++++++++===
+::--==**+==*********++++=--+***++###***-::    *+++++++++++++*********#*###*******************+++++
*:::-=-+---**************+==+====*#**=++=-:    ***+***+*********#**##*####*##*############***##****
*-::---+--=****++***####*+**+++++*##=-=+**=    +---===+--=*#******#######***-==+##%%%@@%#######****
+-::::--::::-+++++++**+**+-===++++====+*#+--    +--====+-==*#***###**##*##**+=+==*#%%#@@%%######**#*
=====  (HUD 卡 + 场景鱼群，非空非纯色)          ====  (st12 大魣阶段，场景与 HUD 正常)

p1_mob_landscape.png (1688×780)               p1_mob_st02_locked_kelp.png (780×1688)
-:::::::::::::::::::::::::::--------------    --:..-------------========-----------------:..:------
-::-::--..::...::...........:-------------    .....:::::..::::::..:::::::.:.:...:..:---------------
-::--------===-------------.:------===-----    ::::::::::::::::::::::::----------===--::::::--------
:.:----::::::::......::..:::.-=====----++++    .......:::::::::::::..:::::-:=--=:-::-::-:-:-:::--:---
+:.-::--+---.:-.:..........:-=-----::-#####    .....::::::::::...::..::..:::--:-:::.:::::--:-::..:.:
+:.:::-----:....::---:::-:::+#*=====++######    :.........::::::::::-----------:::::::::::::::------:
+-::::-:::::....::::::::::::*#####*+#######    ................................................................
*---:--:----.:-:=+++=====---+%##%*-=###%##*    :::::::::::::::.......::--=====--:::::::....::::-----
*+=--------::---=++++====---*####*-+#**###*    ..........................::::--=+++++==--::::::.:-:-
*=:::::.:::::::::::=+=====-+####+=:+#++*###    .......::....:::::=-:::::....:::.::==++++*++=----:::.
*-......::--:::....:=======+*###*=:+#****#*    :::...::.....:::::--::::::...:::...::--==++**+++==-:::
(左：hud-tl 卡 14..314×12..238 盖住 move-pad 12..182×161..272 → M2)
(右：hidden-tag 98..293×333..392 与 zone-lock 98..293×369..412 叠 23px → M1)
```

---

## 7. 没覆盖到的 / 局限（别把「没报」当「没问题」）

- 镜头的拖动/缩放/环绕（`camDrag`、双指 pinch、`btn-cam`/`zoom-pad`）、声音、`m` 静音、`c` 视角切换、`shield/frenzy` 道具的主动触发、`?q=low`、手机 `?q=high&lite=1`、横屏下的实际游玩（只测了 HUD 几何）没有专门覆盖；`__evo.pickups/spawnPickup` 只被动碰到（护盾 2 次）。
- 触屏手势（双指转视角/划动游动）没模拟，手机场景用 CDP touch 模拟下的 mouse click 点按钮 + 真实键盘。
- 抓拍里的 fps/内存只代表 **headless + ANGLE Metal**；真机帧率见 `shots2/w4_fps.json`。低帧率（8–24）下自然游玩只推进得动少量捕食（自由段单局 1–4 条），所以「自然进化」是用 `evolve_natural`（真实 `__evo.eat` 攒满 xp）覆盖的，不是纯自动游玩概率。
- 本轮自然死亡 0 次（自动驾驶残血会逃），死亡流程是靠 `__evo.bite` 定点打死的。
- 前 4 轮里 Chrome 断连 1 次（st14）、后来未复现；若复跑遇到，脚本会自动重跑该场景一次。
- 没有改任何主代码；报告只给位置与建议。

---

## 8. 产物

| 文件 | 内容 |
|---|---|
| `tools/p1_playtest.py` | 可复跑脚本：`--base/--only/--fast/--screens/--out-json/--out-md/--no-shots`；输出 `shots2/p1_playtest.json`（含每采样、每动作、audit、问题、截图统计）与 `shots2/p1_playtest.md`（自动摘要） |
| `shots2/p1_playtest.json` | 本轮原始数据（576 采样 / 97 动作 / 52 截图统计 / 28 audit / issues） |
| `shots2/p1_playtest.md` | 自动摘要（上表的机器版） |
| `shots2/p1_*.png` | 52 张截图（桌面 31 + 手机 21） |
| `shots2/p1_explore_report.md` | 本报告 |
