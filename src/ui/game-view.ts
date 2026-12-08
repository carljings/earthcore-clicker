import { createHud, renderHud, type HudRefs } from "./hud";
import { createSaleFeedback } from "./sale-feedback";
import { DigIncomeMeter } from "./dig-income";
import { commandEffectDescription, commandUnavailableReason } from "./command-effects";
import { createStore, renderStore, type StoreRefs } from "./upgrades";
import { comboFeedbackTier, formatNumber, getStats } from "../game/math";
import { GAME_SPEEDS, type GameSpeed } from "../game/speed";
import { canActivateFieldCommand, fieldCommandCost, fieldCommandDuration } from "../game/actions";
import { FIELD_COMMANDS, WORKERS } from "../game/content";
import { hasWon, isFinaleExtraction } from "../game/finale";
import { finaleGoal } from "./finale-goal";
import { formatShortfall } from "./shortfall";
import { layoutYardTools, toolName } from "../render/tool-yard";
import type { CacheChoice, ContractId, DrillPoint, EventChoice, FieldCommandId, GameState, PurchaseId, ResearchId, SkillId, TreasureId } from "../game/types";

export interface GameViewActions {
  onDrillStart: (point?: DrillPoint) => void; onDrillTool: (id: string) => void; onDrillEnd: () => void; onPurchase: (id: PurchaseId) => void; onResearch: (id: ResearchId) => void;
  onSell: () => void; onSellItem: (id: TreasureId, all?: boolean) => void; onOpenCache: (choice: CacheChoice) => void; onContract: (id: ContractId) => void; onDescend: () => void; onPrestige: () => void; onReducedMotion: (enabled: boolean) => void; onClearSave: () => void;
  onSound: (enabled: boolean) => void;
  onMusic: (enabled: boolean) => void;
  initialMusicEnabled: boolean;
  initialSoundEnabled: boolean;
  initialReducedMotion: boolean;
  initialGameSpeed: GameSpeed;
  onGameSpeedChange: (speed: GameSpeed) => void;
  onResolveEvent: (choice: EventChoice) => void;
  onCalibrate: (score: number) => void;
  onEquip: (id: TreasureId) => void;
  onDecodeEvent: (success: boolean) => void;
  onBeginDecode: () => void;
  onAim: (point?: DrillPoint) => void;
  onCommand: (id: FieldCommandId) => void;
  cloudConfigured: boolean;
  devLoginEnabled: boolean;
  initialCloudUser: string | null;
  onMemberLogin: (mobile: string, password: string) => Promise<string>;
  onDevLogin: (nickname: string) => Promise<string>;
  onMemberLogout: () => Promise<void>;
  onExportSave: () => string | null;
  onImportSave: (code: string) => { ok: boolean; message: string };
  onCloudSync: () => Promise<string>;
  onCloudDownload: () => Promise<string>;
  onCloudUpload: () => Promise<string>;
}

export interface GameView { canvas: HTMLCanvasElement; startExpedition(): void; openDiscovery(kind?: "cache" | "event"): void; setSaveStatus(saved: boolean): void; recordDigIncome(amount: number): void; render(state: GameState): void; toast(message: string): void; animateDirtGain(point: DrillPoint, value: number): void; animateSale(value: number, quantity: number, id?: TreasureId): void; celebrate(kind: "badge" | "relic", title: string, detail: string): void; }

export function createGameView(root: HTMLElement, actions: GameViewActions): GameView {
  root.innerHTML = ""; const shell = document.createElement("main"); shell.className = "station-shell";
  shell.innerHTML = `<header class="masthead"><div class="brand"><span class="brand-mark" aria-hidden="true"></span><div><h1>挖穿地球</h1><p>点工具翻土，助手会接手空闲工具</p></div></div><div class="header-controls"><label class="sound-toggle" title="开关游戏声音"><input type="checkbox" id="sound-enabled" checked /><span>声音</span></label><label class="motion-toggle" title="降低位移和粒子效果"><input type="checkbox" id="reduced-motion" /><span>减少动画</span></label><div class="speed-control" role="group" aria-label="作业速度"><span>速度</span>${GAME_SPEEDS.map((speed) => `<button type="button" data-game-speed="${speed}" aria-pressed="false">×${speed}</button>`).join("")}</div><button type="button" class="save-button">登录/存档</button><button type="button" class="clear-button">重开</button><a class="oss-header-link" href="https://github.com/carljings/earthcore-clicker" target="_blank" rel="noopener noreferrer" title="GitHub 开源仓库 · 欢迎点 Star 支持"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg><span>开源 · Star</span></a></div></header><section class="save-drawer" hidden><div class="save-heading"><b>存档与会员</b><span class="save-status" aria-live="polite"></span></div><p>游戏始终保存在当前浏览器。登录会员账号后，可以在不同浏览器之间同步同一份进度。</p><section class="cloud-account"><div class="account-head"><b data-account-label>未登录</b><button type="button" data-member-logout hidden>退出登录</button></div><form class="member-login-form"><label class="visually-hidden" for="member-mobile">会员手机号</label><input type="tel" id="member-mobile" class="login-mobile" inputmode="numeric" autocomplete="username" maxlength="11" pattern="1[3-9][0-9]{9}" placeholder="会员手机号" required /><label class="visually-hidden" for="member-password">会员密码</label><input type="password" id="member-password" class="login-password" autocomplete="current-password" minlength="4" maxlength="16" placeholder="密码" required /><button type="submit" data-member-login>会员登录</button></form><div class="dev-login-row" hidden><input type="text" class="dev-nickname" maxlength="30" autocomplete="off" aria-label="本地测试昵称或会员 ID" placeholder="本地测试昵称或会员 ID" /><button type="button" data-dev-login>测试登录</button></div><div class="cloud-actions" hidden><button type="button" data-cloud-sync>智能同步</button><button type="button" data-cloud-download>下载云端</button><button type="button" data-cloud-upload>上传本地</button></div><small class="cloud-note"></small></section><details class="migration-tools"><summary>手动迁移码</summary><textarea class="save-code" rows="3" spellcheck="false" placeholder="导出迁移码，或粘贴另一浏览器的迁移码"></textarea><div class="save-actions"><button type="button" data-save-export>导出迁移码</button><button type="button" data-save-import>导入迁移码</button></div></details></section><section class="game-grid"><section class="drill-bay"><canvas class="drill-canvas" aria-label="点击场上工具进行挖土；按 Tab 可选择每一把工具" tabindex="0"></canvas><div class="dirt-flight-layer" aria-hidden="true"></div><div class="milestone-ribbon" aria-live="polite" hidden><span></span><b></b><small></small></div><div class="left-column"></div><div class="scene-label"><i></i> 点工具挖土</div><div class="tool-access-list" aria-label="场上工具快捷操作"></div><div class="mobile-quick"><span>泥土 <b data-quick-dirt>0</b></span><span>背包 <b data-quick-cargo>0</b></span><span>破岩 <b data-quick-auto>0力/s</b></span></div><button type="button" class="drill-instruction">按住当前工具连续翻土 <kbd>SPACE</kbd></button><button type="button" class="descend-button">这层已经挖通 · 前往下一层 <small>留下还能继续寻找物品</small></button></section><div class="right-column"></div></section><dialog class="confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-message"><form method="dialog"><h2 id="confirm-title"></h2><p id="confirm-message"></p><menu><button type="submit" value="cancel" data-confirm-cancel>取消</button><button type="submit" value="confirm" data-confirm-accept>确认</button></menu></form></dialog><footer class="station-footer"><span>所有画面与角色均为原创</span><nav class="station-oss" aria-label="GitHub 开源支持"><a class="station-oss-star" href="https://github.com/carljings/earthcore-clicker" target="_blank" rel="noopener noreferrer" title="github.com/carljings/earthcore-clicker"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 .25a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L8 12.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L.818 6.374a.75.75 0 01.416-1.28l4.21-.611L7.327.668A.75.75 0 018 .25z"/></svg>开源仓库 · 点 Star（earthcore-clicker）</a><a class="station-oss-follow" href="https://github.com/carljings" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>喜欢请点爱心关注 @carljings</a></nav><aside class="feedback-toast" hidden><span class="toast" role="status" aria-live="polite"></span><button type="button" data-dismiss-toast aria-label="关闭提示">关闭</button></aside><span>自动保存已开启</span></footer>`;
  mustFind(shell, ".sound-toggle").insertAdjacentHTML("afterend", `<label class="music-toggle" title="开关背景音乐"><input type="checkbox" id="music-enabled" /><span>音乐</span></label>`);
  root.append(shell);
  const sceneHint = mustFind<HTMLElement>(shell, ".scene-label");
  const storeRefs = createStore(actions.onPurchase, actions.onResearch, actions.onContract, actions.onCommand, actions.onEquip, actions.onSell, actions.onSellItem, actions.onPrestige); const { element: hud, refs: hudRefs } = createHud(storeRefs.openBackpack, actions.onOpenCache, actions.onCalibrate, actions.onResolveEvent, actions.onBeginDecode, actions.onDecodeEvent);
  const saleBalance = document.createElement("span"); saleBalance.className = "backpack-balance"; saleBalance.innerHTML = `泥土 <b data-backpack-dirt>0</b>`; storeRefs.treasureDetails.prepend(saleBalance);
  const backpackDirt = mustFind(saleBalance, "b");
  mustFind(shell, ".left-column").append(hud); mustFind(shell, ".right-column").append(storeRefs.element);
  let incomeMeter = new DigIncomeMeter(), incomeState: GameState | undefined; const incomeLabel = document.createElement("p"); incomeLabel.className = "dig-income"; incomeLabel.title = "最近5秒手动与工人挖掘的实际入账，包含当前倍速；不含售宝、宝箱与云存档变化。"; mustFind(shell, ".left-column").append(incomeLabel);
  const drillBay = mustFind(shell, ".drill-bay"), stageActions = document.createElement("div"); stageActions.className = "stage-actions"; stageActions.setAttribute("aria-label", "现场发现与强化"); stageActions.append(hudRefs.boostStatus, hudRefs.cacheConsole, hudRefs.eventLine);
  const mobileDock = document.createElement("nav"); mobileDock.className = "mobile-dock"; mobileDock.setAttribute("aria-label", "游戏快捷导航");
  const setDockTab = (name: string) => { for (const button of mobileDock.querySelectorAll<HTMLButtonElement>("button")) button.setAttribute("aria-pressed", String(button.dataset.mobileTab === name)); };
  const showField = () => { storeRefs.closeSkillMap(); setDockTab("field"); window.scrollTo({ top: 0, behavior: "auto" }); mustFind<HTMLCanvasElement>(shell, ".drill-canvas").focus({ preventScroll: true }); };
  const continueEvent = document.createElement("button"); continueEvent.type = "button"; continueEvent.className = "event-continue"; continueEvent.dataset.eventContinue = ""; continueEvent.textContent = "返回现场 · 保留事件";
  mustFind(hudRefs.eventLine, ".event-actions").before(continueEvent);
  continueEvent.addEventListener("click", () => { hudRefs.eventLine.open = false; showField(); });
  const openDiscovery = (kind?: "cache" | "event") => {
    const panel = (kind === "cache" || (!kind && hudRefs.eventLine.hidden) ? hudRefs.cacheConsole : hudRefs.eventLine) as HTMLDetailsElement;
    if (panel.hidden) { showField(); return; }
    closeFeedback(); storeRefs.closeSkillMap(); panel.open = true; setDockTab("discoveries");
    panel.scrollIntoView({ block: window.matchMedia("(max-width: 920px)").matches ? "start" : "nearest", behavior: "auto" });
    mustFind<HTMLElement>(panel, "summary").focus({ preventScroll: true });
  };
  for (const [name, label] of [["field", "挖土"], ["tools", "工具"], ["workers", "工人"], ["skills", "技能"], ["backpack", "背包"], ["discoveries", "发现"]] as const) {
    const button = document.createElement("button"); button.type = "button"; button.dataset.mobileTab = name; button.textContent = label;
    if (name === "discoveries") { button.hidden = true; const status = document.createElement("small"); status.className = "discovery-nav-status"; const title = document.createElement("span"); title.className = "discovery-nav-label"; title.textContent = label; button.replaceChildren(title, status); }
    button.addEventListener("click", () => { if (name === "field") showField(); else if (name === "discoveries") openDiscovery(); else { storeRefs.openTab(name); setDockTab(name); } });
    button.setAttribute("aria-pressed", String(name === "field")); mobileDock.append(button);
  }
  shell.append(mobileDock);
  const discoveryNav = mustFind<HTMLButtonElement>(mobileDock, '[data-mobile-tab="discoveries"]'), discoveryStatus = mustFind(discoveryNav, ".discovery-nav-status"), discoveryLabel = mustFind(discoveryNav, ".discovery-nav-label");
  storeRefs.element.addEventListener("store-tab-change", (event) => { setDockTab((event as CustomEvent<string>).detail); closeFeedback(); if ((event as CustomEvent<string>).detail === "backpack") requestAnimationFrame(alignBackpack); });
  storeRefs.element.addEventListener("return-to-field", showField);
  storeRefs.element.addEventListener("field-goal", () => { showField(); const button = mustFind<HTMLButtonElement>(shell, ".descend-button"); if (!button.hidden) button.focus({ preventScroll: true }); });
  storeRefs.element.addEventListener("cache-goal", () => openDiscovery("cache"));
  const completion = document.createElement("section"); completion.className = "core-completion"; completion.hidden = true; completion.setAttribute("aria-label", "远征完成");
  completion.innerHTML = `<span>远征完成 · 6,371 km</span><h2>地心主宰，远征达成</h2><p>你挖通了内核，并花费 10B（100 亿）泥土完成终极突破。现在可以整理收藏、使用永久研究，再决定是否开启下一轮。</p><button type="button" data-completion-archive>永久研究与下一轮 →</button><button type="button" data-completion-dismiss>收起，整理宝物</button><small>不会自动重开，你的进度仍会保存。</small>`;
  mustFind(completion, "[data-completion-archive]").addEventListener("click", storeRefs.openResearch); drillBay.append(completion);
  const completionToggle = document.createElement("button"); completionToggle.type = "button"; completionToggle.className = "completion-toggle"; completionToggle.textContent = "终极突破完成 · 查看远征"; completionToggle.hidden = true; drillBay.append(completionToggle);
  let completionDismissed = false, previouslyWon: boolean | undefined;
  mustFind(completion, "[data-completion-dismiss]").addEventListener("click", () => { completionDismissed = true; completion.hidden = true; completionToggle.hidden = false; completionToggle.focus(); });
  completionToggle.addEventListener("click", () => { completionDismissed = false; completion.hidden = false; completionToggle.hidden = true; mustFind(completion, "[data-completion-archive]").focus(); });
  const fieldSurface = document.createElement("div"); fieldSurface.className = "field-surface";
  while (drillBay.firstChild) fieldSurface.append(drillBay.firstChild);
  const fieldCommands = document.createElement("nav"); fieldCommands.className = "field-commands"; fieldCommands.hidden = true; fieldCommands.setAttribute("aria-label", "现场指令，消耗泥土换取短时增益");
  const commandHeading = document.createElement("div"); commandHeading.className = "field-command-heading"; commandHeading.innerHTML = "<b>现场指令</b><span>消耗泥土 · 短时强化</span>"; fieldCommands.append(commandHeading);
  const fieldCommandCards = new Map<FieldCommandId, HTMLButtonElement>();
  for (const command of FIELD_COMMANDS) {
    const button = document.createElement("button"); button.type = "button"; button.dataset.fieldCommand = command.id;
    button.innerHTML = `<b>${command.name}</b><span class="field-command-effect">${command.description.replace(/^\d+ 秒内/, "")}</span><small></small>`; button.addEventListener("click", () => actions.onCommand(command.id));
    fieldCommandCards.set(command.id, button); fieldCommands.append(button);
  }
  const commandTip = document.createElement("p"); commandTip.className = "field-command-tip"; commandTip.hidden = true; commandTip.textContent = "暂时买不起升级时，可以用全员冲刺加快挖掘。费用见按钮，不会自动执行。"; fieldCommands.append(commandTip);
  const finalePanel = document.createElement("section"); finalePanel.className = "finale-panel"; finalePanel.hidden = true; finalePanel.setAttribute("aria-label", "地心冲刺目标");
  finalePanel.innerHTML = `<div class="finale-heading"><b>地心冲刺 · 最后一笔大采购</b><span>地心主宰 <strong>10B</strong> <small>＝10,000M</small></span></div><p>内核已挖通，购买地心主宰才算通关。继续开采：内核岩块与物资箱泥土奖励 ×40。</p><div class="finale-funds"><span>可用泥土 <b data-finale-balance></b></span><span data-finale-shortfall></span></div><progress max="10000000000" value="0" aria-label="当前余额占最终技能 10B 价格的比例"></progress><div class="finale-next"><span data-finale-next></span><button type="button" data-finale-skill>查看下一技能 →</button></div>`;
  let nextFinaleSkill: SkillId | undefined;
  mustFind(finalePanel, "[data-finale-skill]").addEventListener("click", () => { if (nextFinaleSkill) storeRefs.openSkill(nextFinaleSkill); });
  const renderFinale = (state: GameState) => {
    finalePanel.hidden = !isFinaleExtraction(state); if (finalePanel.hidden) return;
    const goal = finaleGoal(state); nextFinaleSkill = goal?.id;
    mustFind(finalePanel, "[data-finale-balance]").textContent = formatNumber(state.dirt);
    mustFind(finalePanel, "[data-finale-shortfall]").textContent = state.dirt >= 1e10 ? "已攒够终技费用" : `距离 10B 还差 ${formatShortfall(1e10 - state.dirt)}`;
    mustFind<HTMLProgressElement>(finalePanel, "progress").value = Math.min(1e10, state.dirt);
    mustFind(finalePanel, "[data-finale-next]").textContent = goal ? `${goal.id === "coreMastery" ? "终极目标" : "先点亮前置"}：${goal.name} · ${formatNumber(goal.cost)} 土${goal.shortfall > 0 ? ` · 还差 ${formatShortfall(goal.shortfall)}` : " · 已可购买"}` : "终极技能已点亮";
    mustFind(finalePanel, "[data-finale-skill]").textContent = goal ? `查看${goal.name} →` : "查看终极技能 →";
  };
  drillBay.append(fieldSurface, finalePanel, stageActions, fieldCommands);
  const renderFieldCommands = (state: GameState) => {
    fieldCommands.hidden = state.layerIndex >= 7 || !FIELD_COMMANDS.some((command) => state.workers[command.requires] > 0);
    for (const command of FIELD_COMMANDS) {
      const button = fieldCommandCards.get(command.id)!;
      const effect = commandEffectDescription(state, command.id); mustFind(button, ".field-command-effect").textContent = effect;
      const unlocked = state.workers[command.requires] > 0, seconds = state.boosts[command.boost], duration = fieldCommandDuration(state, command.id), cost = fieldCommandCost(state, command.id), unavailable = commandUnavailableReason(state, command.id);
      button.disabled = !canActivateFieldCommand(state, command.id); button.classList.toggle("active", seconds > 0); button.classList.toggle("ready", !button.disabled); button.classList.toggle("locked", !unlocked);
      const status = seconds > 0 ? `执行中 · 剩余 ${Math.ceil(seconds)} 游戏秒` : !unlocked ? `需${WORKERS.find((worker) => worker.id === command.requires)?.name}` : unavailable || `${formatNumber(cost)} 土 · ${Math.round(duration)} 游戏秒${button.disabled ? ` · 还差 ${formatNumber(Math.max(0, cost - state.dirt))} 土` : ""}`;
      mustFind(button, "small").textContent = status;
      button.setAttribute("aria-label", `${command.name}，${effect}，${status}`);
      button.title = `${effect}；${status}`;
      button.style.setProperty("--command-remaining", `${Math.min(100, seconds / duration * 100)}%`);
    }
    commandTip.hidden = state.layerIndex < 4 || state.layerIndex >= 7 || state.awaitingDescent || !canActivateFieldCommand(state, "rally") || [...storeRefs.purchaseCards.values()].some((card) => !card.hidden && (card.classList.contains("skill-node") ? card.getAttribute("aria-disabled") === "false" : !card.disabled));
  };
  const canvas = mustFind<HTMLCanvasElement>(shell, ".drill-canvas"), instruction = mustFind<HTMLButtonElement>(shell, ".drill-instruction"), descend = mustFind<HTMLButtonElement>(shell, ".descend-button"), toolAccess = mustFind<HTMLElement>(shell, ".tool-access-list");
  let drillOwner: number | "keyboard" | undefined;
  let heldButtonBounds: DOMRect | undefined;
  const insideHeldButton = (event: PointerEvent) => heldButtonBounds && event.clientX >= heldButtonBounds.left && event.clientX <= heldButtonBounds.right && event.clientY >= heldButtonBounds.top && event.clientY <= heldButtonBounds.bottom;
  const stop = () => { drillOwner = undefined; heldButtonBounds = undefined; actions.onDrillEnd(); };
  const startPointer = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || drillOwner !== undefined) return;
    event.preventDefault(); drillOwner = event.pointerId;
    heldButtonBounds = event.currentTarget === instruction ? instruction.getBoundingClientRect() : undefined;
    if (event.currentTarget === canvas) { if (event.pointerType === "touch") navigator.vibrate?.(8); const rect = canvas.getBoundingClientRect(); actions.onDrillStart({ x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) }); } else actions.onDrillStart();
  };
  const endPointer = (event: PointerEvent) => {
    if (drillOwner !== event.pointerId) return;
    // A newly found cache can move the button away from a stationary held pointer.
    if (event.type === "pointerleave" && event.currentTarget === instruction && insideHeldButton(event)) return;
    stop();
  };
  const startKeyboard = (event: KeyboardEvent) => { event.preventDefault(); if (event.repeat || drillOwner !== undefined) return; drillOwner = "keyboard"; actions.onDrillStart(); };
  canvas.addEventListener("pointermove", (event) => { if (!event.isPrimary || (typeof drillOwner === "number" && drillOwner !== event.pointerId)) return; const rect = canvas.getBoundingClientRect(); actions.onAim({ x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) }); });
  canvas.addEventListener("pointerleave", (event) => { if (event.isPrimary && (typeof drillOwner !== "number" || drillOwner === event.pointerId)) actions.onAim(); });
  canvas.addEventListener("pointerdown", startPointer); instruction.addEventListener("pointerdown", startPointer);
  for (const target of [canvas, instruction] as HTMLElement[]) { target.addEventListener("pointerup", endPointer); target.addEventListener("pointercancel", endPointer); target.addEventListener("pointerleave", endPointer); }
  instruction.addEventListener("click", (event) => { if (event.detail === 0 && drillOwner === undefined) { actions.onDrillStart(); actions.onDrillEnd(); } });
  instruction.addEventListener("keydown", (event) => { if (event.code === "Space") startKeyboard(event); });
  instruction.addEventListener("keyup", (event) => { if (event.code === "Space") event.preventDefault(); });
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  window.addEventListener("pointermove", (event) => { if (heldButtonBounds && drillOwner === event.pointerId && !insideHeldButton(event)) stop(); });
  window.addEventListener("keydown", (event) => { if (event.key === "Escape" && !event.defaultPrevented && storeRefs.element.classList.contains("skill-mode") && !shell.querySelector("dialog[open]")) { event.preventDefault(); showField(); return; } const active = document.activeElement; if (event.code !== "Space" || event.repeat || active === instruction || active?.closest("button, input, textarea, select, a, summary, .feedback-toast, [contenteditable]:not([contenteditable=false])")) return; startKeyboard(event); });
  window.addEventListener("keyup", (event) => { if (event.code === "Space" && drillOwner === "keyboard") stop(); });
  window.addEventListener("blur", stop);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  descend.addEventListener("click", actions.onDescend);
  const reducedMotion = mustFind<HTMLInputElement>(shell, "#reduced-motion"); reducedMotion.checked = actions.initialReducedMotion; shell.classList.toggle("reduced-motion", reducedMotion.checked);
  reducedMotion.addEventListener("change", (event) => { const enabled = (event.target as HTMLInputElement).checked; shell.classList.toggle("reduced-motion", enabled); actions.onReducedMotion(enabled); });
  mustFind<HTMLInputElement>(shell, "#sound-enabled").checked = actions.initialSoundEnabled;
  mustFind<HTMLInputElement>(shell, "#sound-enabled").addEventListener("change", (event) => actions.onSound((event.target as HTMLInputElement).checked));
  const music = mustFind<HTMLInputElement>(shell, "#music-enabled"); music.checked = actions.initialMusicEnabled; music.addEventListener("change", (event) => actions.onMusic((event.target as HTMLInputElement).checked));
  let selectedSpeed = actions.initialGameSpeed; const speedButtons = [...shell.querySelectorAll<HTMLButtonElement>("[data-game-speed]")];
  const selectSpeed = (speed: GameSpeed, notify: boolean) => { selectedSpeed = speed; shell.dataset.gameSpeed = String(speed); for (const button of speedButtons) { const active = Number(button.dataset.gameSpeed) === speed; button.classList.toggle("active", active); button.setAttribute("aria-pressed", String(active)); } if (notify) actions.onGameSpeedChange(speed); };
  for (const button of speedButtons) button.addEventListener("click", () => selectSpeed(Number(button.dataset.gameSpeed) as GameSpeed, true)); selectSpeed(selectedSpeed, false);
  const eventReadingSpeed = document.createElement("button"); eventReadingSpeed.type = "button"; eventReadingSpeed.className = "event-reading-speed"; eventReadingSpeed.dataset.eventSpeed = "1"; eventReadingSpeed.textContent = "切到 ×1，从容处理"; eventReadingSpeed.hidden = true; eventReadingSpeed.title = "按正常速度继续，不重置事件剩余时间"; mustFind(hudRefs.eventLine, ".event-effect").after(eventReadingSpeed);
  eventReadingSpeed.addEventListener("click", () => { selectSpeed(1, true); eventReadingSpeed.hidden = true; mustFind<HTMLElement>(hudRefs.eventLine, "summary").focus({ preventScroll: true }); });
  const confirmDialog = mustFind<HTMLDialogElement>(shell, ".confirm-dialog"), confirmTitle = mustFind<HTMLElement>(confirmDialog, "#confirm-title"), confirmMessage = mustFind<HTMLElement>(confirmDialog, "#confirm-message"), confirmCancel = mustFind<HTMLButtonElement>(confirmDialog, "[data-confirm-cancel]"), confirmAccept = mustFind<HTMLButtonElement>(confirmDialog, "[data-confirm-accept]");
  const askConfirmation = (title: string, message: string, acceptLabel: string, danger = false) => new Promise<boolean>((resolve) => {
    if (confirmDialog.open) { resolve(false); return; }
    confirmTitle.textContent = title; confirmMessage.textContent = message; confirmAccept.textContent = acceptLabel; confirmAccept.classList.toggle("danger", danger); confirmDialog.returnValue = "";
    confirmDialog.addEventListener("close", () => resolve(confirmDialog.returnValue === "confirm"), { once: true });
    confirmDialog.showModal(); confirmCancel.focus();
  });
  mustFind<HTMLButtonElement>(shell, ".clear-button").addEventListener("click", () => { void (async () => { if (await askConfirmation("重开勘探？", "当前浏览器里的本地进度会被清除，云端存档不会受到影响。", "确认重开", true)) actions.onClearSave(); })(); });
  const saveDrawer = mustFind<HTMLElement>(shell, ".save-drawer"), saveToggle = mustFind<HTMLButtonElement>(shell, ".save-button"), saveStatus = mustFind<HTMLElement>(shell, ".save-status"), saveCode = mustFind<HTMLTextAreaElement>(shell, ".save-code"), cloudNote = mustFind<HTMLElement>(shell, ".cloud-note"), accountLabel = mustFind<HTMLElement>(shell, "[data-account-label]"), loginForm = mustFind<HTMLFormElement>(shell, ".member-login-form"), mobileInput = mustFind<HTMLInputElement>(shell, ".login-mobile"), passwordInput = mustFind<HTMLInputElement>(shell, ".login-password"), memberLogin = mustFind<HTMLButtonElement>(shell, "[data-member-login]"), memberLogout = mustFind<HTMLButtonElement>(shell, "[data-member-logout]"), devLoginRow = mustFind<HTMLElement>(shell, ".dev-login-row"), devNickname = mustFind<HTMLInputElement>(shell, ".dev-nickname"), devLogin = mustFind<HTMLButtonElement>(shell, "[data-dev-login]"), cloudActions = mustFind<HTMLElement>(shell, ".cloud-actions"), cloudSync = mustFind<HTMLButtonElement>(shell, "[data-cloud-sync]"), cloudDownload = mustFind<HTMLButtonElement>(shell, "[data-cloud-download]"), cloudUpload = mustFind<HTMLButtonElement>(shell, "[data-cloud-upload]");
  const accountButtons = [memberLogin, memberLogout, devLogin, cloudSync, cloudDownload, cloudUpload]; let cloudUser = actions.initialCloudUser;
  const renderAccount = () => { const loggedIn = Boolean(cloudUser); accountLabel.textContent = loggedIn ? `已登录 · ${cloudUser}` : "未登录 · 仅保存到当前浏览器"; accountLabel.title = accountLabel.textContent; loginForm.hidden = loggedIn; memberLogout.hidden = !loggedIn; memberLogout.disabled = !loggedIn; devLoginRow.hidden = loggedIn || !actions.devLoginEnabled; cloudActions.hidden = !loggedIn; saveToggle.classList.toggle("cloud-authenticated", loggedIn); memberLogin.disabled = !actions.cloudConfigured; devLogin.disabled = !actions.cloudConfigured; for (const button of [cloudSync, cloudDownload, cloudUpload]) button.disabled = !actions.cloudConfigured || !loggedIn; };
  const runAccountAction = async (button: HTMLButtonElement, task: () => Promise<string>) => { for (const item of accountButtons) item.disabled = true; button.setAttribute("aria-busy", "true"); saveStatus.textContent = "处理中…"; try { saveStatus.textContent = await task(); } catch (error) { if (!(error && typeof error === "object" && "name" in error && error.name === "AbortError")) saveStatus.textContent = error instanceof Error ? error.message : "操作失败，请稍后重试"; } finally { button.removeAttribute("aria-busy"); renderAccount(); } };
  saveStatus.textContent = "本地自动保存已启用"; cloudNote.textContent = actions.cloudConfigured ? "会员身份由芋道登录令牌确认；用户名只用于显示。" : "尚未配置芋道 App API，当前只能使用本地存档和迁移码。"; renderAccount();
  const saveClose = document.createElement("button"); saveClose.type = "button"; saveClose.className = "save-close"; saveClose.textContent = "关闭"; saveClose.setAttribute("aria-label", "关闭存档面板"); mustFind(saveDrawer, ".save-heading").append(saveClose);
  saveDrawer.id = "save-drawer"; saveDrawer.setAttribute("aria-label", "存档与会员"); saveToggle.setAttribute("aria-controls", saveDrawer.id); saveToggle.setAttribute("aria-expanded", "false");
  const closeSaveDrawer = () => { saveDrawer.hidden = true; saveToggle.setAttribute("aria-expanded", "false"); const target = window.matchMedia("(max-width: 920px)").matches && storeRefs.element.classList.contains("skill-mode") ? mustFind<HTMLButtonElement>(storeRefs.element, "[data-skill-close]") : saveToggle; target.focus(); };
  saveToggle.addEventListener("click", () => { if (!saveDrawer.hidden) { closeSaveDrawer(); return; } saveDrawer.hidden = false; saveToggle.setAttribute("aria-expanded", "true"); const target = !cloudUser && actions.cloudConfigured ? mobileInput : cloudUser && !cloudSync.disabled ? cloudSync : mustFind<HTMLElement>(saveDrawer, ".migration-tools summary"); target.focus(); });
  saveClose.addEventListener("click", closeSaveDrawer);
  window.addEventListener("keydown", (event) => { if (event.key !== "Escape" || saveDrawer.hidden || shell.querySelector("dialog[open]")) return; event.preventDefault(); event.stopPropagation(); closeSaveDrawer(); }, { capture: true });
  loginForm.addEventListener("submit", (event) => { event.preventDefault(); if (!loginForm.reportValidity()) return; void runAccountAction(memberLogin, async () => { cloudUser = await actions.onMemberLogin(mobileInput.value, passwordInput.value); passwordInput.value = ""; return `登录成功 · ${cloudUser}`; }); });
  devLogin.addEventListener("click", () => { if (!devNickname.value.trim()) { saveStatus.textContent = "请输入本地测试昵称"; devNickname.focus(); return; } void runAccountAction(devLogin, async () => { cloudUser = await actions.onDevLogin(devNickname.value.trim()); return `测试登录成功 · ${cloudUser}`; }); });
  memberLogout.addEventListener("click", () => { void runAccountAction(memberLogout, async () => { try { await actions.onMemberLogout(); return "已退出会员账号，本地存档仍然保留"; } finally { cloudUser = null; } }); });
  cloudSync.addEventListener("click", () => { void runAccountAction(cloudSync, actions.onCloudSync); });
  cloudDownload.addEventListener("click", () => { void (async () => { if (await askConfirmation("下载云端进度？", "云端进度会覆盖当前浏览器里的本地存档。", "下载并覆盖")) await runAccountAction(cloudDownload, actions.onCloudDownload); })(); });
  cloudUpload.addEventListener("click", () => { void (async () => { if (await askConfirmation("上传本地进度？", "当前本地进度会覆盖这个会员账号的云端存档。", "上传并覆盖")) await runAccountAction(cloudUpload, actions.onCloudUpload); })(); });
  mustFind<HTMLButtonElement>(shell, "[data-save-export]").addEventListener("click", () => { const code = actions.onExportSave(); saveCode.value = code ?? ""; saveStatus.textContent = code ? "迁移码已生成，请妥善保存" : "暂时无法导出存档"; saveCode.select(); });
  mustFind<HTMLButtonElement>(shell, "[data-save-import]").addEventListener("click", () => { void (async () => { if (!saveCode.value.trim() || !await askConfirmation("导入迁移码？", "迁移码里的进度会覆盖当前浏览器存档。", "导入并覆盖")) return; const result = actions.onImportSave(saveCode.value); saveStatus.textContent = result.message; })(); });
  const toast = mustFind(shell, ".toast"), quickDirt = mustFind(shell, "[data-quick-dirt]"), quickCargo = mustFind(shell, "[data-quick-cargo]"), quickAuto = mustFind(shell, "[data-quick-auto]"), dirtFlightLayer = mustFind(shell, ".dirt-flight-layer"), dirtCounter = mustFind(shell, ".dirt-counter"), milestone = mustFind(shell, ".milestone-ribbon"), milestoneKind = mustFind(milestone, "span"), milestoneTitle = mustFind(milestone, "b"), milestoneDetail = mustFind(milestone, "small");
  let counterPulseTimer = 0, milestoneTimer = 0, toastTimer = 0, toastReturnFocus: HTMLElement | null = null;
  const feedback = mustFind<HTMLElement>(shell, ".feedback-toast");
  function alignBackpack(): void { if (document.activeElement?.closest(".goal-focus-target")) return; if (window.matchMedia("(max-width: 920px)").matches && storeRefs.element.classList.contains("backpack-mode")) mustFind<HTMLElement>(storeRefs.element, ".backpack-panel").scrollIntoView({ block: "end", behavior: "auto" }); }
  const closeFeedback = () => { window.clearTimeout(toastTimer); const hadFocus = feedback.contains(document.activeElement); feedback.hidden = true; if (hadFocus) { const target = toastReturnFocus?.isConnected && toastReturnFocus.getClientRects().length && !(toastReturnFocus instanceof HTMLButtonElement && toastReturnFocus.disabled) ? toastReturnFocus : canvas; target.focus({ preventScroll: true }); } };
  mustFind(feedback, "[data-dismiss-toast]").addEventListener("click", closeFeedback);
  toast.tabIndex = 0;
  const feedbackMore = document.createElement("small"); feedbackMore.className = "feedback-more"; feedbackMore.textContent = "滚动查看"; feedbackMore.setAttribute("aria-hidden", "true"); toast.after(feedbackMore);
  const updateFeedbackHint = () => { feedbackMore.style.visibility = toast.scrollHeight > toast.clientHeight + 1 ? "visible" : "hidden"; };
  new ResizeObserver(updateFeedbackHint).observe(toast);
  const keepFeedbackOpen = () => window.clearTimeout(toastTimer);
  const resumeFeedbackTimer = (delay = 4000) => { window.clearTimeout(toastTimer); if (!feedback.hidden && !feedback.contains(document.activeElement) && !feedback.matches(":hover")) toastTimer = window.setTimeout(closeFeedback, delay); };
  feedback.addEventListener("pointerenter", keepFeedbackOpen); feedback.addEventListener("focusin", keepFeedbackOpen);
  feedback.addEventListener("pointerleave", () => resumeFeedbackTimer()); feedback.addEventListener("focusout", () => queueMicrotask(resumeFeedbackTimer));
  mustFind(storeRefs.element, ".treasure-lore").addEventListener("toggle", alignBackpack);
  const localSaveStatus = mustFind<HTMLElement>(shell, ".station-footer > span:last-child"); let saveFailed = false;
  const setSaveStatus = (saved: boolean) => {
    localSaveStatus.textContent = saved ? "本地已保存" : "本地保存失败 · 请导出备份";
    saveToggle.classList.toggle("save-failed", !saved); saveToggle.textContent = saved ? "登录/存档" : "保存失败";
    saveToggle.title = saved ? "管理本地与会员存档" : "当前进度尚未保存，请打开存档面板导出迁移码备份";
    if (!saved && !saveFailed) { saveStatus.textContent = "本地保存失败，请导出当前进度备份"; showFeedback("本地保存失败，当前进度仍在运行。请打开存档面板，导出迁移码备份。"); }
    saveFailed = !saved;
  };
  const saleFeedback = createSaleFeedback(shell, mustFind(dirtCounter, "strong"), backpackDirt, () => reducedMotion.checked);
  const animateSale = (value: number, quantity: number, id?: TreasureId) => saleFeedback(value, quantity, id ? storeRefs.backpackGrid.querySelector<HTMLElement>(`[data-treasure-id="${id}"]`) ?? storeRefs.sellAll : storeRefs.sellAll);
  const pulseDirtCounter = () => { dirtCounter.classList.remove("gain-pulse"); void dirtCounter.offsetWidth; dirtCounter.classList.add("gain-pulse"); window.clearTimeout(counterPulseTimer); counterPulseTimer = window.setTimeout(() => dirtCounter.classList.remove("gain-pulse"), 650); };
  const animateDirtGain = (point: DrillPoint, value: number) => {
    if (value <= 0) return;
    if (reducedMotion.checked) { pulseDirtCounter(); return; }
    const bayRect = drillBay.getBoundingClientRect(), canvasRect = canvas.getBoundingClientRect(), counterRect = dirtCounter.getBoundingClientRect();
    const startX = canvasRect.left - bayRect.left + point.x * canvasRect.width, startY = canvasRect.top - bayRect.top + point.y * canvasRect.height, targetX = counterRect.left - bayRect.left + counterRect.width * .36, targetY = counterRect.top - bayRect.top + counterRect.height * .55;
    const tier = Math.max(0, Math.min(3, Number(shell.dataset.comboTier) || 0)), pieces = Math.min(24, 15 + tier * 2 + Math.floor(Math.log10(value + 1)));
    for (let index = 0; index <= pieces; index += 1) {
      while (dirtFlightLayer.childElementCount >= 84) dirtFlightLayer.firstElementChild?.remove();
      const particle = document.createElement("span"), isValue = index === pieces, angle = index / Math.max(1, pieces) * Math.PI * 2, burst = 25 + tier * 8 + index % 4 * 5, burstX = Math.cos(angle) * burst, burstY = Math.sin(angle) * burst - 22 - tier * 4, arcX = startX + burstX + (targetX - startX) * .38, arcY = Math.min(startY, targetY) - 76 - tier * 18 - index % 3 * 9, spin = (index % 2 ? -1 : 1) * (180 + index * 27);
      particle.className = isValue ? "dirt-flight-value" : index % 4 === 0 ? "dirt-flight-particle streak" : "dirt-flight-particle"; if (isValue) particle.textContent = `+${formatNumber(value)}`; else particle.classList.toggle("alt", index % 3 === 1); dirtFlightLayer.append(particle);
      const animation = particle.animate([
        { opacity: 0, transform: `translate(${startX}px, ${startY}px) scale(.35) rotate(0deg)` },
        { opacity: 1, offset: .13, transform: `translate(${startX + burstX}px, ${startY + burstY}px) scale(${isValue ? 1.24 : 1.75}) rotate(${spin * .25}deg)` },
        { opacity: 1, offset: .55, transform: `translate(${arcX}px, ${arcY}px) scale(${isValue ? 1.12 : 1.05}) rotate(${spin * .68}deg)` },
        { opacity: .98, offset: .86, transform: `translate(${targetX + Math.cos(angle) * 12}px, ${targetY - 13}px) scale(${isValue ? .94 : .72}) rotate(${spin}deg)` },
        { opacity: 0, transform: `translate(${targetX}px, ${targetY}px) scale(${isValue ? .62 : .16}) rotate(${spin * 1.18}deg)` }
      ], { duration: isValue ? 560 + tier * 30 : 650 + index * 11 + tier * 42, delay: isValue ? 24 : index * 9, easing: "cubic-bezier(.18,.76,.16,1)", fill: "forwards" });
      void animation.finished.then(() => { particle.remove(); if (isValue) pulseDirtCounter(); }).catch(() => particle.remove());
    }
  };
  const celebrate = (kind: "badge" | "relic", title: string, detail: string) => { window.clearTimeout(milestoneTimer); milestone.dataset.kind = kind; milestoneKind.textContent = kind === "badge" ? "徽章解锁" : "遗迹入库"; milestoneTitle.textContent = title; milestoneDetail.textContent = detail; milestone.hidden = false; milestone.classList.remove("visible"); void milestone.offsetWidth; milestone.classList.add("visible"); milestoneTimer = window.setTimeout(() => { milestone.classList.remove("visible"); milestone.hidden = true; }, 3_800); };
  const renderToolAccess = (state: GameState) => { const tools = layoutYardTools(state.tools), signature = tools.map((tool) => tool.id).join("|"); if (toolAccess.dataset.signature === signature) return; toolAccess.dataset.signature = signature; toolAccess.replaceChildren(); for (const tool of tools) { const button = document.createElement("button"); button.type = "button"; button.textContent = `${toolName(tool.kind)} ${tool.index + 1}`; button.addEventListener("click", () => actions.onDrillTool(tool.id)); toolAccess.append(button); } };
  function showFeedback(message: string): void { window.clearTimeout(toastTimer); const active = document.activeElement; if (!feedback.contains(active)) toastReturnFocus = active instanceof HTMLElement && active !== document.body ? active : null; toast.textContent = message; feedback.hidden = false; updateFeedbackHint(); resumeFeedbackTimer(Math.min(9000, Math.max(4000, message.length * 85))); }
  return { canvas, startExpedition: () => { storeRefs.openTab("tools"); showField(); }, openDiscovery, setSaveStatus, recordDigIncome: (amount) => { incomeMeter.record(amount); if (amount > 0) sceneHint.hidden = true; }, animateDirtGain, animateSale, celebrate, render: (state) => { if (incomeState && incomeState !== state) { incomeMeter = new DigIncomeMeter(); previouslyWon = undefined; completionDismissed = false; } incomeState = state; sceneHint.hidden ||= state.dirt > 0 || state.layerIndex > 0 || state.runStats.purchases > 0 || state.runStats.blocksBroken > 0 || state.discoveries.length > 0 || state.coresReached > 0; const income = incomeMeter.perSecond(); incomeLabel.textContent = `近5秒入账 ${income < 100 ? income.toLocaleString("zh-CN", { maximumFractionDigits: 1 }) : formatNumber(income)} 土/秒`; renderHud(hudRefs as HudRefs, state, selectedSpeed); stageActions.hidden = hudRefs.cacheConsole.hidden && hudRefs.eventLine.hidden && hudRefs.boostStatus.hidden; const discoveryHadFocus = discoveryNav.contains(document.activeElement); discoveryNav.hidden = hudRefs.cacheConsole.hidden && hudRefs.eventLine.hidden; discoveryLabel.textContent = !hudRefs.eventLine.hidden ? "事件" : "宝箱"; discoveryStatus.textContent = !hudRefs.eventLine.hidden ? `${Math.ceil(state.eventSeconds / selectedSpeed)}秒` : `${state.sealedCaches}个`; discoveryNav.setAttribute("aria-label", !hudRefs.eventLine.hidden ? `${state.activeEvent}，约剩${Math.ceil(state.eventSeconds / selectedSpeed)}秒，查看事件` : `查看${state.sealedCaches}个宝箱奖励`); if (discoveryNav.hidden && discoveryNav.getAttribute("aria-pressed") === "true") setDockTab("field"); if (discoveryNav.hidden && discoveryHadFocus) mustFind<HTMLButtonElement>(mobileDock, '[data-mobile-tab="field"]').focus({ preventScroll: true }); eventReadingSpeed.hidden = hudRefs.eventLine.hidden || selectedSpeed === 1; renderStore(storeRefs as StoreRefs, state); renderToolAccess(state); renderFieldCommands(state); renderFinale(state); const stats = getStats(state), won = hasWon(state), justWon = previouslyWon === false && won; previouslyWon = won; if (!won) completionDismissed = false; completion.hidden = !won || completionDismissed; completionToggle.hidden = !won || !completionDismissed; shell.classList.toggle("core-complete", won); if (justWon) { showField(); const action = mustFind(completion, "[data-completion-archive]"); action.scrollIntoView({ block: "center" }); action.focus({ preventScroll: true }); } shell.classList.toggle("has-caches", state.sealedCaches > 0 && !stats.atCore); shell.dataset.comboTier = String(stats.atCore ? 0 : comboFeedbackTier(state.combo)); descend.hidden = !state.awaitingDescent || isFinaleExtraction(state); shell.classList.toggle("awaiting-descent", state.awaitingDescent && !isFinaleExtraction(state)); quickDirt.textContent = formatNumber(state.dirt); backpackDirt.textContent = formatNumber(state.dirt); quickCargo.textContent = `${stats.inventorySlotsUsed}/${stats.inventoryCapacity}`; quickAuto.textContent = stats.atCore ? "已停止" : `${(stats.autoDamage * selectedSpeed).toFixed(1)}力/s`; }, toast: showFeedback };
}

function mustFind<T extends HTMLElement = HTMLElement>(element: ParentNode, selector: string): T { const found = element.querySelector<T>(selector); if (!found) throw new Error(`View element missing: ${selector}`); return found; }
