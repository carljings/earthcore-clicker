# Detector summary — opened after Assessment A completion

设计 A 完成通知到达后才读取原始 detector 输出，独立浏览器报告保持原样。

一次静态扫描目标为 `src/ui/game-view.ts`、`src/ui/hud.ts`、`src/style.css`。全部 270 条输出都位于 style.css，按注册表 severity 分类为 advisory：颜色 184、圆角 44、字号 42。**非 advisory severity 项为 0**。不存在本次需要额外升级为阻塞的问题。

输出的 270 条和退出码 2 不代表 270 个已经证实的界面缺陷。此安装版本的 registry 为三类规则设置 `severity: advisory`，但未设置独立的 `advisory: true`；CLI 的 advisory 分组仅检查后一字段，导致将这些 advisory-severity 规则按失败计数。此差异经只读查看 scanner 源码确认，未修改 scanner，未重跑。

这些提示反映声明式 DESIGN.md frontmatter 与实际 CSS 值未完全对应。例如 6px 圆角被规则标出，而 DESIGN.md 正文将普通控件圆角写为通常 4–8px。12px 辅助字号也被反复标出，需要结合真实可读性判断。没有据此批量修改颜色、圆角或字号，避免扩大本轮交互范围。

原始输出见 `detector-reserved.txt`，结构化计数见 `detector-summary.json`。这份静态扫描没有推翻 Assessment B 的三项浏览器发现，也不作为浏览器几何和计时证据。
