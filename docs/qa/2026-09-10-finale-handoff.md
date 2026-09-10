# 终局与下一轮的真实操作衔接

本轮沿用 10B 实际消费通关、内核收益和 V8 存档规则，修复已复现的界面卡点。未调整经济或重新给体验打分。

## 复现与修复

1. 从技能详情真实支付 10B 后，技能树仍盖住完成页，键盘焦点也留在失效节点。旧终局测试主动关闭技能树，遗漏了此路径。现在同一局刚完成时自动退出技能树，显示完成卡并聚焦可见的研究入口。收起后，后续渲染不会重弹或抢焦点。
2. 手机从研究开启下一轮后，仍停留在收藏页下方，场地在视口之外、焦点落到 body。现在新周目回到挖土场、选中工具页，保留研究和收藏；返回场地后再显示本次地核数据奖励，避免提示被导航清掉。
3. 余额 79.5 / 价格 80、余额 10B−0.5 / 终技价格 10B，均曾显示“还差 0”但禁止购买。现在面板、技能详情、悬浮说明和无障碍名称一致显示 `<1`，仍按真实余额判断资格、扣款。
4. 交叉审查发现，新增通关跳转会把“导入已完成档”也当作现场胜利，焦点落到存档抽屉背后的完成按钮。已限定为同一运行中的状态变化；导入完成档保留抽屉、结果和原键盘焦点。

## 验证边界

最终构建为 `index-DjVzVgV_.js`，SHA-256 `e2fa826c90368c7d07ac108e4c7c26e58b687bff699a00f6f7c29278c0bd4e0c`；CSS 仍为 `index-Ct4xNEOQ.css`。

- `npm test`：65 个文件、679 项通过；生产构建及 diff 空白检查通过。
- 新增 3 条跨会话状态测试：两套规则的旧档恢复、八小时离线、保存重载、迁移码导入和后续离线不重复结算；提前付费终技经离线挖通后才完成；下一轮重置本轮资产并保留永久进度。
- 浏览器验收使用隔离合成存档、真实界面操作，禁止会员 API 写入，不读取真实用户存档。测试不会代替产品关闭技能树或滚动救援通关入口；下一轮奖励提示与实际数据增量对账。
- 本轮没有重新跑从零完整经济流程，因为游戏运行逻辑未改。上一轮真实支付 10B 的完整证据见[终技修复报告](./2026-09-09-final-skill-victory.md)；本轮重点验证此前漏掉的通关展示、下一轮和导入衔接。
- 本机 Chromium 对旧候选的开局、后期样本各做五秒帧间隔采样，均约 60 FPS，未出现超过 50ms 的帧；仅为本机短时诊断，不推断所有设备性能，因此没有盲改渲染算法。

复现命令（预览端口 4187）：

```sh
npm test
npm run build
QA_EXPECT_JS=index-DjVzVgV_.js QA_ENGINE=chromium node scripts/qa-continuation-ui.cjs
QA_EXPECT_JS=index-DjVzVgV_.js QA_ENGINE=chromium node scripts/qa-completion-import.cjs
QA_EXPECT_JS=index-DjVzVgV_.js QA_ENGINE=chromium node scripts/qa-finale-browser.cjs
```

三个脚本分别以 `QA_ENGINE=webkit` 和 `QA_ENGINE=firefox` 重复，使用各自的 `QA_OUTPUT`。最终本地验收共 **72/72**：三浏览器新路径 24 项、原终局边界 33 项、完成档导入 6 项、存档完整性 9 项。全部使用上述最终 JS，页面错误为 0；收集控制台错误的两套界面套件也均为 0。见[完整汇总](./2026-09-10-finale-handoff/summary.json)、[手机通关落点](./2026-09-10-finale-handoff/mobile-completion.png)、[横屏新周目与奖励提示](./2026-09-10-finale-handoff/landscape-next-run.png)。

游戏运行源码散列与上一轮 10B 验收完全一致，见[经济未改动证明](./2026-09-10-finale-handoff/economy-unchanged.json)。

## 发布

已原子发布为 `20260910_021910`，产品提交 `f42d2ba1161aee4b723aac423271a049357e3b81`。8 个静态文件和无参数首页的公网散列全部匹配，HTML no-cache、散列资源 immutable。当前及回滚版 `20260909_144002` 的8个文件均校验完好；未改变会员后台、其他站点或用户存档。见[发布记录](./2026-09-10-finale-handoff/release.json)、[公网核验](./2026-09-10-finale-handoff/http-verification.json)。

正式 HTTPS 三浏览器体验回归24/24、完成档导入6/6，共 **30/30** 通过，无页面错误；体验套件控制台错误也为0。实际加载最终 JS，使用隔离存档且阻止 API 写入。见[线上汇总](./2026-09-10-finale-handoff/live-summary.json)。
