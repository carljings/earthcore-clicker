# Game Speed Controls Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 为本地游戏增加可持久化的 `×1 / ×2 / ×4` 作业倍速，同时保持手动点击一次只结算一次。

**Architecture:** 倍速是浏览器本地设置，不进入 `GameState` 和云存档。主循环只把真实帧间隔乘以倍速后交给 `advanceTime` 与 Canvas 场景；UI 使用同一倍率显示实际每秒自动产出。

**Tech Stack:** TypeScript、Canvas 2D、DOM/CSS、Vitest、Vite。

---

### Task 1: 定义倍率边界

**Files:**
- Create: `src/game/speed.ts`
- Test: `src/game/speed.test.ts`

1. 先写测试，确认只接受 `1`、`2`、`4`，无效或缺失值回退到 `1`。
2. 运行目标测试，确认因模块缺失而失败。
3. 实现 `GameSpeed`、`GAME_SPEEDS` 和 `normalizeGameSpeed`。
4. 再次运行目标测试，确认通过。

### Task 2: 接入主循环和本地设置

**Files:**
- Modify: `src/main.ts`

1. 从独立 localStorage key 读取倍速。
2. 在动画帧中把真实 `delta` 乘以倍速，再交给自动生产与场景动画。
3. 切换时只更新本地设置；不修改存档版本和云同步数据。
4. 手动点击和按住点击定时器保持真实输入频率。

### Task 3: 增加紧凑拨档控件

**Files:**
- Modify: `src/ui/game-view.ts`
- Modify: `src/ui/hud.ts`
- Modify: `src/style.css`

1. 在头部加入可键盘操作的 `×1 / ×2 / ×4` 按钮组。
2. 用 `aria-pressed`、选中态和一次短拨档动画表达当前倍率。
3. HUD 的 `/秒` 数字乘以当前倍率，避免界面显示与真实产出不一致。
4. 移动端保持 44px 触控高度，不挤压标题和主场。

### Task 4: 验证

**Files:**
- Verify: `src/main.ts`
- Verify: `src/ui/game-view.ts`
- Verify: `src/style.css`

1. 运行 `npm test`，期望全部通过。
2. 运行 `npm run build`，期望 TypeScript 与 Vite 构建通过。
3. 浏览器验证切换、刷新持久化、自动产出倍率、动画速度和控制台日志。
4. 检查桌面与 `390×844` 移动布局。
5. 不提交 Git，保留当前工作区全部既有改动。
