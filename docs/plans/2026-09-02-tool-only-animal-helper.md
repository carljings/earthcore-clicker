# Tool-Only Digging and Animal Helper Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 禁止点击空地直接产土，加入会寻找和使用场上工具的原创岩獾助手，并让连续草坪随进度打开中央方格泥坑、最终在坑内显露砖石。

**Architecture:** 所有主动挖土先通过工具场命中解析；空地返回无目标，键盘和持续挖土按钮映射到第一把工具。岩獾作为第六类 `WorkerId` 接入现有购买、存档、自动产能和贡献统计，并在 Canvas 中拥有独立寻路与动作。

**Tech Stack:** TypeScript、Canvas 2D、Vitest、Vite。

---

### Task 1: Tool-only input

- Modify: `src/render/tool-yard.ts`
- Modify: `src/render/tool-yard.test.ts`
- Modify: `src/render/scene.ts`
- Modify: `src/main.ts`

1. 写失败测试：空地没有挖掘目标、工具中心返回工具、无坐标时映射第一把工具。
2. 所有主动挖土通过 `resolveDigTarget()`；未命中工具立即返回，不增加泥土和连击。
3. Space与持续挖土按钮继续操作第一把已拥有工具。

### Task 2: Rock badger helper

- Modify: `src/game/types.ts`
- Modify: `src/game/content.ts`
- Modify: `src/game/state.ts`
- Modify: `src/game/math.ts`
- Modify: `src/game/math.test.ts`
- Modify: `src/game/save.test.ts`

1. 增加 `badger` 工人类型和存档默认值，升级为V5。
2. 岩獾基础自动破岩为 5.2 力/秒，受自动技能、工头、遗迹和现场指令影响。
3. 旧存档缺少岩獾字段时安全补零。

### Task 3: Animal UI and animation

- Modify: `src/ui/upgrades.ts`
- Modify: `src/style.css`
- Modify: `src/render/scene.ts`

1. 工人商店增加岩獾助手，第二层解锁。
2. 现场调度增加动物贡献行和清晰的动物标记。
3. Canvas绘制原创岩獾：低矮身体、浅色面纹、尾巴和工具敲击动作；它会轮流寻找场上工具。

### Task 4: Progressive square ground

- Modify: `src/render/scene.ts`
- Add: `src/render/ground-grid.test.ts`

1. 开局使用无格线的连续草坪、大片色斑和稀疏草纹。
2. 中段让中央泥坑按方格向外扩张，后段只在坑内逐格显露砖石，外围保留草地。
3. 方格之间只使用泥土色细接缝，避免全场棋盘格，并保留工具、掉落物、工人的可读性。

### Task 5: Verify, deploy, and push

1. 自动化验证空地点击无效、工具点击有效、岩獾产能和V5迁移。
2. 桌面和移动端检查方格演变、动物卡片、贡献行与场上动作。
3. 设计检测阻塞项为零。
4. 发布、线上复测并提交GitHub。
