# Worker Personality and Skill Tree Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 用可辨识的工人行为、实时贡献、连接式技能树和主动现场指令，提高中期惊喜与决策密度。

**Architecture:** 沿用现有 `GameState.boosts` 承载主动指令效果，不增加新货币或存档字段。商店继续复用购买规则，但技能分支用连接节点呈现，工人贡献从当前状态实时派生。Canvas 为五类工人增加独立原创动作。

**Tech Stack:** TypeScript、Canvas 2D、DOM/CSS、Vitest、Vite。

---

### Task 1: Active field commands

**Files:**
- Modify: `src/game/types.ts`
- Modify: `src/game/content.ts`
- Modify: `src/game/actions.ts`
- Create: `src/game/commands.test.ts`

**Steps:**
1. 写失败测试：工人未解锁不能释放、泥土不足不能释放、成功后扣除泥土并写入对应 boost、激活期间不能重复购买。
2. 增加三项指令：全员冲刺、集中运土、精密勘探；成本随地层增长。
3. 运行指令测试，预期全部通过。

### Task 2: Connected skill branches and crew ledger

**Files:**
- Modify: `src/ui/upgrades.ts`
- Modify: `src/ui/game-view.ts`
- Modify: `src/main.ts`
- Modify: `src/style.css`

**Steps:**
1. 将技能列表改成手动、自动、勘探三条连接分支；未满足前置的节点仍可见并显示要求。
2. 工人页增加实时贡献账板，分别说明自动破岩、泥土收益、寻宝/售价、工具强化和容器概率。
3. 增加三项现场指令按钮，显示未解锁、成本、激活剩余秒数和可释放状态。
4. 保持桌面窄工具棚与移动端单列都能阅读。

### Task 3: Five distinct worker performances

**Files:**
- Modify: `src/render/scene.ts`

**Steps:**
1. 搬运工继续往返工具并敲击。
2. 推车工增加推车角色、土堆和轮子弹跳。
3. 寻宝工拿探测器扫描并留下小旗。
4. 工头拿夹板巡场、指挥其他工具。
5. 仓库管理员在场边整理木箱和样本。
6. 减少动画模式保留角色位置与身份，去除摆动。

### Task 4: Verify, deploy, and push

1. 运行新增测试、全量测试和生产构建。
2. 运行 Impeccable detector，阻塞项必须为零。
3. 桌面和390px移动端检查技能树、工人页、指令状态与Canvas角色。
4. 发布新的静态 release，线上复测控制台与日志。
5. 提交并推送 `carljings/earthcore-clicker`。
