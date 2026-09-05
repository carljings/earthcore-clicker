# 挖穿地球 · Earthcore Clicker

原创浏览器增量挖掘游戏：从一把勺子开始，购买实体工具、发展挖掘队伍与三条技能路线，发现宝物并抵达地心。

## 运行

使用 Node.js 20.19+ 或 22.12+，从项目根目录执行：

```bash
npm ci
npm run dev
```

打开终端显示地址的 `/earthcore/` 路径。构建与单元测试：

```bash
npm test
npm run build
```

## 当前玩法与界面

- 140 个保存独立耐久的地块，依次经历草坪、泥土、砖层、地幔、挖空；桌面 14×10、手机 10×14，同材质连续绘制。
- 点击已有工具当前所在格挖土；鼠标划过只高亮。按住工具、连续操作按钮或 `Space` 持续翻土，空白地面无效。工具跳离旧落点，耗尽地块上的工具会转移到仍可挖掘的位置。
- 六类工具、九类助手与 48 个技能节点；四类挖掘队伍从当前位置连续追赶工具，实际接触时才结算作业。场景显示数量有上限，拥有数量全额生效。
- 鲜绿像素场地搭配石墨深灰界面、象牙白文字；金色表示可买与收益，薄荷绿表示满级。场地左上保留透明余额，商店独立显示余额和下一目标。
- 技能分支随前置等级生长，支持拖动、缩放、全图和定位当前。等级与价格分两行显示，正常缩放时补偿字号；手机信息区独立占一行。触屏点节点先预览，再按升级按钮；鼠标或键盘可直接购买。`Esc` 返回挖土场。
- 手机常驻挖土、工具、工人、技能、背包五个入口；收藏位于商店标签。控件适配 320px 起的窄屏。
- 42 种原创宝物、四级稀有度、10–43 格堆叠背包。鼠标点击售一件、按住售整叠；触屏与键盘先选中，再通过明确按钮出售。详情显示当前价格，出售立即记账并保留永久收藏。
- 异常宝箱、校准与频谱小游戏、现场指令、五项合同、八枚徽章、七块永久遗迹和三个藏品装配槽提供中后期目标。
- 七层完成后可继续整理收藏与永久研究，再主动重开。声音、音乐与减少动画偏好独立保存，重开不会重置；字体与原创像素素材随站点提供。

当前产品约束见 [PRODUCT.md](./PRODUCT.md)，视觉规范见 [DESIGN.md](./DESIGN.md)，本轮范围见 [重做计划](./docs/plans/2026-09-05-dirt-inspired-rebuild.md)。

## 存档与规则兼容

存档格式为 `SAVE_VERSION=7`。旧存档迁移后当前轮保留 `runRules=1` 经典规则；新开局、重开与下一轮采用 `runRules=2` 深层规则。旧版 V1–V5 缺少逐格状态时按旧进度回填，V6 已有地块状态继续保留。新规则每格前三阶段耐久为 480、64,000、1,200,000，地幔耐久按新版七层总预算计算；所有阶段通过 `getTerrainStageHealth(runRules)` 读取，旧数值不能当作新版耐久。

本地键为 `earthcore-clicker-save-v2` 和 `earthcore-clicker-envelope-v2`。没有 v2 时才读取并迁移 v1，旧键保留；v2 存在后，即使旧页面继续写 v1，也不再以 v1 覆盖当前档。格式版本 V7 与键后缀 v2 分别管理状态和本地存储迁移。

同一浏览器来源仅一个标签运行并保存，另一个标签等待接管。匿名档按浏览器配置隔离；会员云档使用 Token 身份。智能同步阻止旧规则云档自动覆盖已有深层探索，玩家仍可确认“下载云端”或“上传本地”。重开先保存新状态再刷新，离线作业最多结算八小时。

## 可重复本地 QA

浏览器回归使用独立 Chromium 上下文和生成的夹具，不需要真实会员登录。先安装固定版本的 Playwright 浏览器、构建，并在一个终端启动预览；4174 为本轮使用的端口，已有服务占用时先换空闲端口：

```bash
npx playwright install chromium
npm run build
npx vite preview --host 127.0.0.1 --port 4174 --strictPort
```

另一个终端从项目根目录执行。夹具与结果全部进入新建临时目录：

```bash
export QA_OUTPUT="$(mktemp -d /tmp/earthcore-qa.XXXXXX)"
export QA_URL="http://127.0.0.1:4174/earthcore/"
npx esbuild scripts/qa-fixtures.ts --bundle --platform=node --format=cjs --outfile="$QA_OUTPUT/fixtures.cjs"
node "$QA_OUTPUT/fixtures.cjs"
node scripts/qa-experience.cjs
node scripts/qa-edge-cases.cjs
```

查看 `$QA_OUTPUT/full-results.json`、`edge-results.json` 和截图。Playwright 1.59.1 已列入开发依赖；esbuild 随当前锁定的构建依赖安装。`QA_URL` 应指向隔离的本地预览；这些回归包含重开、导入和模拟登录失败流程，不用用户档或真实账号替代测试夹具。

复现每种策略十个固定种子、共 30 次的 ×1 模型测算：

```bash
npx esbuild scripts/qa-pacing.ts --bundle --platform=node --format=cjs --outfile="$QA_OUTPUT/pacing.cjs"
QA_SEEDS=10 QA_PACING_OUTPUT="$QA_OUTPUT/pacing-30-runs.json" node "$QA_OUTPUT/pacing.cjs"
```

上述测算使用源码数值，不访问浏览器。若需复现真实浏览器完整脚本流程，沿用同一临时目录和预览：

```bash
npx esbuild scripts/qa-engine.ts --bundle --platform=node --format=cjs --outfile="$QA_OUTPUT/engine.cjs"
QA_SPEED=4 RUN_LABEL=deep-x4 node scripts/qa-playthrough.cjs
```

完整流程约需十几分钟至更长，结果写入 `$QA_OUTPUT/runtime-playthrough-deep-x4.json`。`QA_SPEED` 支持 1、2、4；脚本操作定时器也随速度调整，不能将 ×4 墙钟时间直接换算为真人 ×1 时长。真实云档账号隔离、上传/下载和发布后状态须另行按授权账号验证；本地回归不证明这些外部状态。

## 2026-09-05 验证与时长

[本轮证据目录](./docs/qa/2026-09-05-rebuild/) 保存了 186 个通过测试、29 组浏览器回归和七组边界检查，浏览器回归未记录问题或页面脚本异常。这些是对应本地版本的结果，后续修改需重新验证。

[30 次固定种子模型](./docs/qa/2026-09-05-rebuild/pacing-30-runs.json) 在 ×1、每策略十个种子下得到：

| 策略 | 点击/秒 | 决策间隔 | 假设自动利用率 | 通关范围 | 中位数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 放松 | 0.8 | 20 秒 | 65% | 84.90–111.03 分钟 | 99.90 分钟 |
| 活跃 | 2 | 10 秒 | 85% | 53.78–71.70 分钟 | 60.92 分钟 |
| 持续操作 | 4.17 | 3 秒 | 100% | 36.03–54.82 分钟 | 46.75 分钟 |

模型的自动利用率是预设预算，不是实际工人路线实测；它支持活跃策略约一小时的设计目标，尚不能证明典型真人会在一小时内完成。

[×4 完整浏览器流程](./docs/qa/2026-09-05-rebuild/runtime-x4.json) 实际运行 975.501 秒，执行 6,228 次点击与 357 次购买，完成七层、挖空全部 140 格，未记录页面错误。它验证脚本策略下的完整运行路径，不代表真人 ×1 体验。另有 [独立短时体验](./docs/qa/2026-09-05-rebuild/independent-playtest.md) 记录观察范围和剩余体验意见；全部七项达到 9.5 仍是目标，不能由测试数量或脚本通关宣称实现。

## 内部视觉参考

[内部参考目录](./docs/references/dirt-clicker/) 保存少量官方截图、预告关键帧、来源与观察笔记，仅用于设计研究，不作为游戏或宣传素材发布。
