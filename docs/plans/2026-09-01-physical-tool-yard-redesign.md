# Physical Tool Yard Redesign Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 将当前仪表盘式挖土页重做为以实体工具和工人协作为核心的可玩土地场，同时保留旧存档与既有数值内容。

**Architecture:** 数值与存档继续由 `game/` 负责；`DrillScene` 维护不持久化的工具姿态、命中区域、工人移动和粒子反馈；`game-view` 负责紧凑资源条、窄侧栏和覆盖层。购买仍修改原 `GameState`，场景根据等级稳定生成对应数量的实体。

**Tech Stack:** TypeScript、Canvas 2D、原生 DOM/CSS、Vitest、Vite。

---

### Task 1: 固化实体工具交互合同

**Files:**
- Modify: `src/render/scene.ts`
- Modify: `src/main.ts`
- Test: `src/game/simulation.test.ts`

1. 定义场上工具实例、工具类型、稳定位置和独立翻转状态。
2. 让 `scene.hit(point)` 优先命中最近工具，返回工具倍率并触发独立动画。
3. 将工具倍率传给 `manualDrill`，保留原伤害、掉落和连击路径。
4. 验证点击勺子、铲子、地质镐都能增加泥土并破坏地块。

### Task 2: 实现工人寻找并使用工具的可见循环

**Files:**
- Modify: `src/render/scene.ts`

1. 为搬运工生成稳定角色实例和移动相位。
2. 让角色在等待、走向工具、触发翻转、离开之间循环。
3. 自动伤害仍由 `advanceTime` 结算，Canvas 动画只表现同一生产过程，避免双重加成。
4. 限制屏幕实体数并合并高等级表现，保证后期帧率。

### Task 3: 重做首屏信息架构

**Files:**
- Modify: `src/ui/game-view.ts`
- Modify: `src/ui/hud.ts`
- Modify: `src/ui/upgrades.ts`
- Modify: `src/style.css`

1. 土地占据桌面首屏主体，泥土和每秒产量固定在左上。
2. 商店变为右侧窄栏，工具/工人是首要标签。
3. 技能树、背包、目标和设置改为按需覆盖层或折叠区域。
4. 购买卡显示“场上数量”和下一次收益，购买后立刻看到新实体落地。
5. 移动端采用底部标签栏和全宽土地，触控目标至少 44px。

### Task 4: 完成原创视觉与动效

**Files:**
- Modify: `src/render/scene.ts`
- Modify: `src/style.css`

1. 使用原创暖土、草地、木框和纸卡视觉，移除后台仪表盘气质。
2. 为工具加入悬停抬升、点击翻转、落地挤压、阴影和泥块喷射。
3. 为购买、稀有掉落、宝箱和下潜提供不同强度的反馈。
4. 在减少动画模式下降低位移和粒子数量但保留状态变化。

### Task 5: 验证与视觉验收

**Files:**
- Test: `src/game/*.test.ts`
- Verify: `src/main.ts`
- Verify: `src/style.css`

1. 运行 `npm test`，期望全部通过。
2. 运行 `npm run build`，期望 TypeScript 与 Vite 构建成功。
3. 在桌面和移动视口分别验证购买工具、点击工具、工人自动使用、资源同步和面板切换。
4. 检查控制台错误、布局溢出、减少动画和旧存档加载。
5. 仅在用户明确要求时提交 Git；本轮保留现有未提交工作。
