# Earthcore Production Hardening Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 修复线上复测发现的自动产能误导、多标签页重复结算/覆盖、移动端触控尺寸不足和原生确认框问题。

**Architecture:** 游戏启动前先申请单标签页控制权；支持 Web Locks 的浏览器使用独占锁，不支持时使用 localStorage 租约降级。只有持有控制权的标签页加载、模拟并保存游戏；其他标签页显示等待接管页。确认操作统一进入游戏内原生语义 `<dialog>`，并保留当前木工台视觉体系。

**Tech Stack:** TypeScript、Vite、Vitest、Canvas、Web Locks API、localStorage、HTMLDialogElement、CSS。

---

### Task 1: 单标签页控制权

**Files:**
- Create: `src/game/tab-control.ts`
- Create: `src/game/tab-control.test.ts`
- Modify: `src/main.ts`
- Modify: `src/style.css`

**Steps:**
1. 为 storage 租约写失败测试：未占用可获得、有效租约不可抢占、过期租约可接管、释放只删除自己的租约。
2. 实现 Web Locks 优先、localStorage 租约降级的 `acquireTabControl()`。
3. 将游戏启动包装为异步入口；未获得控制权时只渲染等待页，不调用 `loadGame()`、`advanceTime()` 或 `saveGame()`。
4. 副标签定时重试，获得控制权后在当前页启动；主标签退出时释放。
5. 运行 `npm test -- --run src/game/tab-control.test.ts`，预期全部通过。

### Task 2: 澄清自动产能

**Files:**
- Modify: `src/game/content.ts`
- Modify: `src/ui/hud.ts`
- Modify: `src/ui/game-view.ts`

**Steps:**
1. 将搬运工描述改为“自动破岩 +3.6 力/秒”。
2. 将 HUD 的 `/秒` 改为“自动破岩 X 力/秒”，并用提示说明泥土在岩块破坏后批量到账。
3. 将移动端“自动”速览改为“破岩”。
4. 运行现有数值与 UI 构建测试，确保倍率计算不变。

### Task 3: 游戏内确认框和移动触控

**Files:**
- Modify: `src/main.ts`
- Modify: `src/ui/game-view.ts`
- Modify: `src/style.css`

**Steps:**
1. 在游戏壳内增加有标题、说明、取消和确认按钮的 `<dialog>`。
2. 将重开、云端下载、云端上传和迁移码导入全部接入异步确认函数，移除原生 `confirm()`。
3. 确保 Escape/取消不会执行操作，确认按钮具有清晰危险态或主操作态。
4. 在移动断点把迁移、宝箱、商店标签和持续挖土按钮的最小高度提升到 44px。
5. 运行桌面和 390×844 两档浏览器验收，确认无横向溢出、焦点可见、弹窗不遮挡恢复路径。

### Task 4: 全量验证与重新部署

**Files:**
- Verify: `src/**/*.test.ts`
- Verify: `dist/**`
- Deploy: `https://carljings.top/earthcore/`

**Steps:**
1. 运行 `npm test -- --run`，预期全部通过。
2. 运行 `npm run build -- --base=/earthcore/`，预期生产构建成功。
3. 运行 Impeccable detector，对变更目标无阻塞项。
4. 本地浏览器验证主标签运行、副标签等待、关闭主标签后副标签接管、确认框取消/确认、移动触控尺寸。
5. 备份当前线上 release 和 Nginx 状态，以新 release 原子切换静态资源。
6. 在线复验页面、资产、浏览器控制台和服务端日志。
