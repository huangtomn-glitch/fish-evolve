# p1 探索式实测 · 自动摘要

- 时间：2026-12-22 01:40:02；commit：`f98e292`；base：`http://127.0.0.1:8802/index.html`

## desktop — 1280×800 `?q=high`
- boot 3.93s；阶段 10 个；采样 407；动作 60；截图 31；问题 2（hard 0 / medium 1 / minor 1）
- 玩到阶段：[0, 1, 2, 3, 6, 9, 12, 15, 18, 21, 26]；fps={'median': 13.7, 'min': 7.7, 'max': 24, 'p10': 10.3, 'base': 12}；mem={'first': 66.9, 'max': 73.0, 'last': 53.5}；eco={'npcEat': 0, 'hunts': 0, 'bad': 0}

| 严重度 | code | 次数 | 阶段 | 说明 |
|---|---|---|---|---|
| medium | ui_overlap | 4 | free | HUD 重叠: zone-lock × combo-tag = 3072px²（占较小元素 58%）stage=0 |
| minor | ui_overlap | 6 | after_restart | HUD 重叠: hint × hidden-tag = 540px²（占较小元素 9%）stage=0 |

## mobile — 390×844 `?q=medium&lite=1`
- boot 2.84s；阶段 6 个；采样 169；动作 37；截图 21；问题 8（hard 0 / medium 3 / minor 5）
- 玩到阶段：[0, 1, 2, 8, 14, 20]；fps={'median': 14.1, 'min': 10.6, 'max': 30, 'p10': 11.6, 'base': 14.5}；mem={'first': 74.4, 'max': 74.4, 'last': 32.8}；eco={'npcEat': 0, 'hunts': 0, 'bad': 0}

| 严重度 | code | 次数 | 阶段 | 说明 |
|---|---|---|---|---|
| medium | ui_overlap | 1 | st14 | HUD 重叠: hidden-tag × combo-tag = 3360px²（占较小元素 64%）stage=14 |
| medium | ui_overlap | 2 | st02 | HUD 重叠: hidden-tag × zone-lock = 4485px²（占较小元素 53%）stage=2 |
| medium | ui_overlap | 1 | None | HUD 重叠: hud-tl × move-pad = 12936px²（占较小元素 69%）stage=0 |
| minor | pixel_jump | 1 | st02 | 相邻截图亮度突变 p1_mob_st02_locked_kelp.png Δmean=48.5 |
| minor | pixel_jump | 1 | st08 | 相邻截图亮度突变 p1_mob_st08_zone_coral.png Δmean=55.3 |
| minor | pmin_after_death_api | 1 | None | 死亡后(player.f=null) __evo.playerMinY 返回 7.87（真实沙面约 -7.1），y=-0.93；playerMinY 回退分支把 player.len(已含 scale) 又乘了一次 st.scale [main.js:1066-1071] |
| minor | ui_overlap | 3 | st02 | HUD 重叠: hidden-tag × toast = 585px²（占较小元素 5%）stage=2 |
| minor | ui_overlap | 77 | st08 | HUD 重叠: hud-tl × hud-tr = 220px²（占较小元素 4%）stage=8 |

