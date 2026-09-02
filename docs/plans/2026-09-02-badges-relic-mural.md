# Badges and Relic Mural Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 通过一次性徽章奖励和跨周目的七层遗迹壁画，为每层增加持续期待和永久收藏目标。

**Architecture:** `GameState` 升级到 V4，新增徽章和遗迹拼片集合，并扩展指令使用统计。遗迹在当前层低概率提前发现、清层保底；徽章从现有进度派生并只奖励一次。收藏页渲染完整徽章墙和七块壁画，主场景仅在首次发现时显示短暂档案横幅。

**Tech Stack:** TypeScript、Canvas/DOM/CSS、Vitest、Vite。

---

### Task 1: V4 state and migration

**Files:**
- Modify: `src/game/types.ts`
- Modify: `src/game/content.ts`
- Modify: `src/game/state.ts`
- Modify: `src/game/save.test.ts`

**Steps:**
1. 先写 V3 存档迁移测试，要求徽章、遗迹和指令统计安全补零。
2. 新增 8 枚徽章定义和 7 块地层遗迹定义。
3. 升级状态版本并过滤未知 ID，确保老云存档仍可读取。

### Task 2: Progression rules and permanent bonuses

**Files:**
- Modify: `src/game/actions.ts`
- Modify: `src/game/simulation.ts`
- Modify: `src/game/math.ts`
- Create: `src/game/progression.test.ts`

**Steps:**
1. 写失败测试：低概率发现、同层不重复、清层保底、徽章只奖励一次、威望后拼片保留。
2. 实现遗迹发现与保底逻辑。
3. 实现徽章判定和一次性泥土/宝箱/地核数据奖励。
4. 按拼片数量提供小幅手动、自动和泥土永久加成。

### Task 3: Archive wall and discovery celebration

**Files:**
- Modify: `src/ui/upgrades.ts`
- Modify: `src/ui/game-view.ts`
- Modify: `src/main.ts`
- Modify: `src/style.css`

**Steps:**
1. 收藏页新增 8 格徽章墙、7块遗迹壁画和永久加成说明。
2. 新徽章或遗迹首次出现时显示“档案入库”横幅；多项同时补发时合并提示。
3. 空缺状态保留轮廓与条件，但不泄露隐藏遗迹名称。
4. 减少动画模式取消位移，只保留清晰的出现与状态变化。

### Task 4: Verify, deploy, and push

1. 运行迁移/进度测试、全量测试和生产构建。
2. 运行设计检测，阻塞项为零。
3. 桌面和移动端验证徽章墙、遗迹壁画、横幅和老存档迁移。
4. 发布静态 release，线上复测后提交 GitHub。
