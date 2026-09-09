import { CORE_REWARD_MULTIPLIER, LAYERS, RUN_MODIFIERS } from "../game/content";
import { isFinaleExtraction } from "../game/finale";
import { boostEffectValue, comboFeedbackTier, formatNumber, getComboMultiplier, getLayerDirt, getStats } from "../game/math";
import { getCacheWealthReward } from "../game/mining-income";
import type { GameSpeed } from "../game/speed";
import type { CacheChoice, EventChoice, GameState } from "../game/types";
import { describeEvent } from "./event-effects";

export interface HudRefs {
  depth: HTMLElement; layer: HTMLElement; dirt: HTMLElement; coreData: HTMLElement; click: HTMLElement; dps: HTMLElement;
  tiles: HTMLElement;
  combo: HTMLElement; find: HTMLElement; event: HTMLElement; progress: HTMLElement; cargoCount: HTMLElement; cargoValue: HTMLElement;
  cargoShortcutCount: HTMLElement; cacheCount: HTMLElement; cacheConsole: HTMLDetailsElement; cacheButtons: HTMLButtonElement[]; calibration: HTMLElement; eventLine: HTMLDetailsElement; eventActions: HTMLElement; eventButtons: HTMLButtonElement[]; spectrumPanel: HTMLElement;
  eventCountdown: HTMLElement; eventEffect: HTMLElement; eventSummaryEffect: HTMLElement; boostStatus: HTMLElement; calibrationHelp: HTMLElement; workStatus: HTMLElement;
  syncInteractions: (state: GameState) => void;
}

export function createHud(onOpenBackpack: () => void, onOpenCache: (choice: CacheChoice) => void, onCalibrate: (score: number) => void, onResolveEvent: (choice: EventChoice) => void, onBeginDecode: () => void, onDecodeEvent: (success: boolean) => void): { element: HTMLElement; refs: HudRefs } {
  const element = document.createElement("section");
  element.className = "hud-panel";
  element.innerHTML = `
    <div class="dirt-counter" aria-label="当前泥土数量"><span>泥土</span><strong id="dirt">0</strong></div>
    <button type="button" class="cargo-toggle" title="在右侧打开宝物背包">背包 <b data-cargo-shortcut-count>0/10</b></button>
    <details class="hud-details"><summary>作业数据</summary><div class="hud-detail-card">
      <div class="field-status"><div class="layer-chip" id="layer"></div><div class="progress-track"><i id="progress"></i></div><div class="metrics"><span>自动 <b id="dps">0</b>/秒</span><span>每次 <b id="click">0</b></span><span>寻宝 <b id="find">0%</b></span><span>连击 <b id="combo">×1.00</b></span></div></div>
      <p class="hud-work-status" data-work-status hidden>本轮已完成，作业已停止。</p><div class="resource-strip"><span>深度 <b id="depth">0</b> KM</span><span>挖空 <b id="tiles">0/140</b></span><span>地核数据 <b id="coreData">0</b></span><span>背包 <b id="cargoCount">0/10 格</b></span><span>估值 <b id="cargoValue">0</b></span></div>
    </div></details>
    <details class="cache-console" hidden>
      <summary class="cache-summary"><svg class="cache-icon" viewBox="0 0 32 32" aria-hidden="true" shape-rendering="crispEdges"><path class="cache-icon-lid" fill="currentColor" d="M6 5h20v3h3v8H3V8h3z"/><path class="cache-icon-base" fill="currentColor" opacity=".72" d="M3 18h26v9H3z"/><path class="cache-icon-bands" fill="currentColor" d="M7 8h3v17H7zm15 0h3v17h-3z"/><path class="cache-icon-lock" fill="#18221d" d="M13 13h6v9h-6z"/><path fill="#fff1bc" d="M15 15h2v4h-2z"/></svg><span class="cache-heading"><b>异常宝箱 <span id="cacheCount">0</span></b><small>可稍后开启</small></span><span class="cache-announcement" role="status" aria-live="polite" aria-atomic="true"></span></summary>
      <div class="cache-body"><p class="cache-guidance">每次消耗 1 箱，任选一种开启方式。</p><section class="cache-options" aria-label="宝箱开启方式">
        <button type="button" data-cache="power"><b>超载</b><i>伤害 ×2</i><small>60 游戏秒 · 时长不叠加</small></button>
        <button type="button" data-cache="wealth"><b>物资</b><i>立即获得泥土</i><small>45 游戏秒产量强化</small></button>
        <button type="button" data-cache="survey"><b>勘探</b><i>1 件宝物与寻宝强化</i><small>75 游戏秒 · 需要背包空间</small></button>
        <button type="button" data-calibrate><b>校准</b><i>对准中心，锁定频率</i><small>完美最多 2 件宝物 · 偏移返土</small></button>
      </section><div class="calibration-panel" hidden><p class="calibration-help"></p><div class="calibration-track" aria-hidden="true"><b></b><i></i></div><div class="calibration-actions"><button type="button" data-calibration-stop>锁定频率 · 结算奖励</button><button type="button" data-calibration-cancel>取消 · 保留宝箱</button></div></div></div>
    </details>
    <details class="event-line" hidden><summary class="event-summary"><span class="event-heading"><span id="event">地层事件</span><small class="event-summary-effect"></small></span><span class="event-countdown"></span></summary><div class="event-body"><p class="event-effect"></p><section class="event-actions"><button type="button" data-event-choice="secure">封存样本<small>保底宝物</small></button><button type="button" data-event-choice="push">超限开采<small>高收益或扰动</small></button><button type="button" data-event-decode>频谱解码<small>记忆序列</small></button></section><div class="spectrum-panel" hidden><b>1 → 2 → 3</b><small>记住脉冲顺序</small><section><button type="button" data-tone="0">一</button><button type="button" data-tone="1">二</button><button type="button" data-tone="2">三</button></section><button type="button" data-decode-cancel>取消解码 · 事件继续计时</button></div></div></details>
    <div class="boost-status" aria-label="当前强化" hidden><span class="boost-chip" data-boost="damage" hidden><b></b><small></small></span><span class="boost-chip" data-boost="yield" hidden><b></b><small></small></span><span class="boost-chip" data-boost="find" hidden><b></b><small></small></span></div>`;
  const query = <T extends HTMLElement>(selector: string): T => {
    const found = element.querySelector<T>(selector);
    if (!found) throw new Error(`HUD element missing: ${selector}`);
    return found;
  };
  const cargoToggle = query<HTMLButtonElement>(".cargo-toggle"); cargoToggle.addEventListener("click", onOpenBackpack);
  const cacheConsole = query<HTMLDetailsElement>(".cache-console"), cacheSummary = query<HTMLElement>(".cache-summary"), cacheAnnouncement = query<HTMLElement>(".cache-announcement"), eventLine = query<HTMLDetailsElement>(".event-line"), eventSummary = query<HTMLElement>(".event-summary");
  const cacheButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-cache]")];
  const calibration = query<HTMLElement>(".calibration-panel"), calibrationButton = query<HTMLButtonElement>("[data-calibrate]"), needle = query<HTMLElement>(".calibration-track i"), stopCalibration = query<HTMLButtonElement>("[data-calibration-stop]"), cancelCalibration = query<HTMLButtonElement>("[data-calibration-cancel]");
  const eventButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-event-choice]")];
  const spectrumPanel = query<HTMLElement>(".spectrum-panel"), decodeButton = query<HTMLButtonElement>("[data-event-decode]"), cancelDecode = query<HTMLButtonElement>("[data-decode-cancel]"), spectrumReadout = query<HTMLElement>(".spectrum-panel>b"), spectrumHint = query<HTMLElement>(".spectrum-panel>small"), toneButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-tone]")];
  let calibrationActive = false, calibrationFrame = 0, calibrationStart = 0, calibrationPosition = 0;
  let spectrum: number[] = [], response: number[] = [], decoding = false, acceptingSpectrum = false, spectrumTimer = 0, decodePrepared = false;
  let lastState: GameState | undefined, availableCaches = 0, powerUnavailable = false, eventKey = "", arrivalFrame = 0, arrivalTimer = 0;
  const updateControls = () => {
    for (const button of [...cacheButtons, calibrationButton]) button.disabled = availableCaches === 0 || calibrationActive || (powerUnavailable && button.dataset.cache === "power");
    for (const button of [...eventButtons, decodeButton]) button.disabled = !eventKey || decoding;
    stopCalibration.disabled = !calibrationActive;
    for (const button of toneButtons) button.disabled = !acceptingSpectrum;
  };
  const focusCache = () => { (cacheConsole.hidden ? cargoToggle : cacheConsole.open && !calibrationButton.disabled ? calibrationButton : cacheSummary).focus(); };
  const focusEvent = () => { (eventLine.hidden ? cargoToggle : eventLine.open && !decodeButton.disabled ? decodeButton : eventSummary).focus(); };
  const endCalibration = () => { calibrationActive = false; cancelAnimationFrame(calibrationFrame); calibrationFrame = 0; calibration.hidden = true; updateControls(); };
  const endDecode = () => { decoding = false; acceptingSpectrum = false; clearTimeout(spectrumTimer); spectrumTimer = 0; response = []; spectrumPanel.hidden = true; updateControls(); };
  const animateCalibration = () => {
    if (!calibrationActive) return;
    if (!cacheConsole.open) { const hadFocus = calibration.contains(document.activeElement); endCalibration(); if (hadFocus) cacheSummary.focus(); return; }
    const phase = ((performance.now() - calibrationStart) % 1600) / 1600; calibrationPosition = phase < .5 ? phase * 2 : (1 - phase) * 2;
    needle.style.left = `${calibrationPosition * 100}%`; calibrationFrame = requestAnimationFrame(animateCalibration);
  };
  for (const button of cacheButtons) button.addEventListener("click", () => {
    if (calibrationActive || availableCaches === 0 || !cacheConsole.open) return;
    onOpenCache(button.dataset.cache as CacheChoice); if (cacheConsole.hidden) cargoToggle.focus();
  });
  calibrationButton.addEventListener("click", () => {
    if (calibrationActive || availableCaches === 0 || !cacheConsole.open) return;
    calibrationActive = true; calibration.hidden = false; calibrationStart = performance.now(); calibrationPosition = 0; needle.style.left = "0%"; updateControls();
    calibrationFrame = requestAnimationFrame(animateCalibration); stopCalibration.focus();
  });
  stopCalibration.addEventListener("click", () => {
    if (!calibrationActive || !cacheConsole.open || availableCaches === 0) return;
    const score = Math.max(0, 1 - Math.abs(calibrationPosition - .5) * 2); endCalibration(); onCalibrate(score); focusCache();
  });
  cancelCalibration.addEventListener("click", () => { if (calibrationActive) { endCalibration(); focusCache(); } });
  cacheConsole.addEventListener("toggle", () => { if (!cacheConsole.open && calibrationActive) { const hadFocus = calibration.contains(document.activeElement); endCalibration(); if (hadFocus) cacheSummary.focus(); } });
  for (const button of eventButtons) button.addEventListener("click", () => {
    if (decoding || !eventKey || !eventLine.open) return;
    onResolveEvent(button.dataset.eventChoice as EventChoice); if (eventLine.hidden) cargoToggle.focus();
  });
  decodeButton.addEventListener("click", () => {
    if (decoding || !eventKey || !eventLine.open) return;
    decoding = true; acceptingSpectrum = false; spectrumPanel.hidden = false;
    if (!decodePrepared) { decodePrepared = true; onBeginDecode(); }
    if (!decoding) return;
    spectrum = Array.from({ length: 3 }, () => Math.floor(Math.random() * 3)); response = [];
    spectrumReadout.textContent = spectrum.map((value) => value + 1).join(" → "); spectrumHint.textContent = "记住顺序，再按相同顺序点击；事件仍在计时。"; updateControls(); cancelDecode.focus();
    spectrumTimer = window.setTimeout(() => {
      if (!decoding || !eventLine.open || !eventKey) return;
      spectrumTimer = 0; spectrumReadout.textContent = "? → ? → ?"; spectrumHint.textContent = "按顺序复现"; acceptingSpectrum = true; updateControls();
      if (spectrumPanel.contains(document.activeElement)) toneButtons[0].focus();
    }, 1200);
  });
  for (const button of toneButtons) button.addEventListener("click", () => {
    if (!decoding || !acceptingSpectrum || !eventKey || !eventLine.open) return;
    response.push(Number(button.dataset.tone)); spectrumReadout.textContent = response.map((value) => value + 1).join(" → ");
    if (response.length === spectrum.length) { const success = response.every((value, index) => value === spectrum[index]); endDecode(); onDecodeEvent(success); focusEvent(); }
  });
  cancelDecode.addEventListener("click", () => { if (decoding) { endDecode(); focusEvent(); } });
  eventLine.addEventListener("toggle", () => { if (!eventLine.open && decoding) { const hadFocus = spectrumPanel.contains(document.activeElement); endDecode(); if (hadFocus) eventSummary.focus(); } });
  const syncInteractions = (state: GameState) => {
    const replacedState = lastState !== state, nextEventKey = state.activeEvent && state.eventSeconds > 0 ? `${state.layerIndex}:${state.activeEvent}` : "";
    const calibrationLost = calibrationActive && (replacedState || state.sealedCaches === 0), decodeLost = decoding && (replacedState || nextEventKey !== eventKey);
    const calibrationHadFocus = calibration.contains(document.activeElement), decodeHadFocus = spectrumPanel.contains(document.activeElement), eventHadFocus = eventLine.contains(document.activeElement);
    if (replacedState || nextEventKey !== eventKey) decodePrepared = false;
    const previousCaches = availableCaches; availableCaches = state.sealedCaches; powerUnavailable = state.layerIndex >= LAYERS.length || state.boosts.damage >= 60; eventKey = nextEventKey;
    if (calibrationLost) endCalibration(); if (decodeLost) endDecode();
    cacheConsole.hidden = availableCaches === 0 && !calibrationActive; eventLine.hidden = !eventKey; updateControls();
    if (calibrationLost && calibrationHadFocus) focusCache(); if (decodeLost && decodeHadFocus || eventLine.hidden && eventHadFocus) focusEvent();
    if (replacedState || availableCaches > previousCaches) {
      cancelAnimationFrame(arrivalFrame); clearTimeout(arrivalTimer); cacheConsole.classList.remove("cache-arrival"); cacheAnnouncement.textContent = "";
      if (!replacedState) {
        const added = availableCaches - previousCaches;
        arrivalFrame = requestAnimationFrame(() => { cacheConsole.classList.add("cache-arrival"); cacheAnnouncement.textContent = `+${added} 新发现`; arrivalFrame = 0; });
        arrivalTimer = window.setTimeout(() => { cacheConsole.classList.remove("cache-arrival"); cacheAnnouncement.textContent = ""; arrivalTimer = 0; }, 2500);
      }
    }
    lastState = state; cacheConsole.dataset.count = String(availableCaches);
  };
  return { element, refs: { depth: query("#depth"), layer: query("#layer"), dirt: query("#dirt"), coreData: query("#coreData"), click: query("#click"), dps: query("#dps"), tiles: query("#tiles"), combo: query("#combo"), find: query("#find"), event: query("#event"), progress: query("#progress"), cargoCount: query("#cargoCount"), cargoValue: query("#cargoValue"), cargoShortcutCount: query("[data-cargo-shortcut-count]"), cacheCount: query("#cacheCount"), cacheConsole, cacheButtons: [...cacheButtons, calibrationButton], calibration, eventLine, eventActions: query(".event-actions"), eventButtons: [...eventButtons, decodeButton], spectrumPanel, eventCountdown: query(".event-countdown"), eventEffect: query(".event-effect"), eventSummaryEffect: query(".event-summary-effect"), boostStatus: query(".boost-status"), calibrationHelp: query(".calibration-help"), workStatus: query("[data-work-status]"), syncInteractions } };
}

function remainingTime(seconds: number, gameSpeed: GameSpeed): string { return `${Math.ceil(seconds)} 游戏秒${gameSpeed > 1 ? ` · 约 ${Math.ceil(seconds / gameSpeed)} 秒` : ""}`; }

export function renderHud(refs: HudRefs, state: GameState, gameSpeed: GameSpeed = 1): void {
  const stats = getStats(state), layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  refs.depth.textContent = formatNumber(stats.depthKm);
  const modifier = RUN_MODIFIERS[state.runModifier];
  refs.layer.textContent = stats.atCore ? "地心主宰 · 远征完成" : isFinaleExtraction(state) ? "地心冲刺 · 持续开采" : state.awaitingDescent ? `${layer.name} · 已勘通 · ${modifier.name}` : `${layer.name} · ${layer.material} · ${modifier.name}`;
  refs.layer.title = `${modifier.description}${state.layerIndex >= LAYERS.length - 1 ? `；内核富矿：岩块与宝箱泥土奖励 ×${CORE_REWARD_MULTIPLIER}` : ""}`;
  refs.dirt.textContent = state.dirt < 1e12 ? Math.floor(state.dirt).toLocaleString("zh-CN") : formatNumber(state.dirt); refs.coreData.textContent = String(state.coreData);
  refs.tiles.textContent = `${state.terrain.filter((tile) => tile.stage === 4).length}/140`;
  const capacityText = `${stats.inventorySlotsUsed}/${stats.inventoryCapacity}`; refs.cargoCount.textContent = `${capacityText} 格`; refs.cargoShortcutCount.textContent = capacityText; refs.cargoValue.textContent = formatNumber(stats.inventoryValue);
  refs.workStatus.hidden = !stats.atCore;
  refs.click.textContent = (stats.atCore ? 0 : stats.clickDamage).toFixed(1); refs.dps.textContent = (stats.atCore ? 0 : stats.autoDamage * gameSpeed).toFixed(1); refs.find.textContent = stats.atCore ? "已停止" : `${Math.round(stats.findChance * 100)}%`;
  const comboRate = getComboMultiplier(state), comboTier = stats.atCore ? 0 : comboFeedbackTier(state.combo), comboMetric = refs.combo.parentElement, previousTier = Number(comboMetric?.dataset.comboTier ?? 0);
  refs.combo.textContent = stats.atCore ? "已停止" : `×${comboRate.toFixed(2)}`; refs.combo.title = stats.atCore ? "本轮已完成，连击不再产生挖掘收益" : comboTier ? `${Math.floor(state.combo)} 连击 · 反馈档位 ${comboTier}` : "连续使用工具可以提高伤害";
  if (comboMetric) { comboMetric.dataset.comboTier = String(comboTier); if (comboTier > previousTier) { comboMetric.classList.remove("combo-tier-up"); void comboMetric.offsetWidth; comboMetric.classList.add("combo-tier-up"); } }
  const effect = describeEvent(state);
  refs.event.textContent = state.activeEvent || "地层事件"; refs.eventCountdown.textContent = state.activeEvent ? remainingTime(state.eventSeconds, gameSpeed) : "";
  refs.eventSummaryEffect.textContent = effect.summary;
  refs.eventEffect.textContent = effect.detail;
  for (const button of refs.eventButtons) { const choice = button.dataset.eventChoice; button.querySelector("small")!.textContent = choice === "secure" ? effect.secure : choice === "push" ? effect.push : effect.decode; }
  const damageFactor = boostEffectValue(state, "damage").toLocaleString("zh-CN", { maximumFractionDigits: 2 }), yieldFactor = boostEffectValue(state, "yield").toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  const boostedFind = getStats({ ...state, boosts: { ...state.boosts, find: Math.max(1, state.boosts.find) } }).findChance;
  const findPercent = (boostedFind * 100).toLocaleString("zh-CN", { maximumFractionDigits: 1 });
  const boostLabels = { damage: `超载 · 伤害 ×${damageFactor}`, yield: `物资 · 产土 ×${yieldFactor}`, find: `勘探 · 寻宝率 ${findPercent}%` };
  for (const kind of ["damage", "yield", "find"] as const) {
    const chip = refs.boostStatus.querySelector<HTMLElement>(`[data-boost="${kind}"]`)!; chip.hidden = state.boosts[kind] <= 0;
    chip.querySelector("b")!.textContent = boostLabels[kind]; chip.querySelector("small")!.textContent = remainingTime(state.boosts[kind], gameSpeed);
  }
  refs.boostStatus.hidden = stats.atCore || !Object.values(state.boosts).some((seconds) => seconds > 0);
  const layerProgress = state.awaitingDescent || stats.atCore ? 100 : ((stats.depthKm - layer.startKm) / Math.max(1, layer.endKm - layer.startKm)) * 100;
  refs.progress.style.width = `${Math.max(0, Math.min(100, layerProgress))}%`;
  refs.cacheCount.textContent = String(state.sealedCaches); refs.syncInteractions(state);
  const wealth = refs.cacheButtons.find((button) => button.dataset.cache === "wealth");
  if (wealth) {
    const reward = getCacheWealthReward(state), crewSize = state.workers.crawler + state.workers.sporeling + state.workers.golem + state.workers.badger;
    const guidance = state.layerIndex === 1 && crewSize <= 3 ? " · 可补强队伍" : "";
    wealth.querySelector("i")!.textContent = `+${reward.toLocaleString("zh-CN")} 泥土`;
    wealth.querySelector("small")!.textContent = stats.atCore ? "本轮已完成，领取上述泥土奖励" : `产土 ×${yieldFactor} · 45 游戏秒${state.boosts.yield > 45 ? " · 保留已有更长强化" : " · 时长不叠加"}${guidance}`;
    wealth.title = stats.atCore ? `领取 ${reward.toLocaleString("zh-CN")} 泥土；本轮产量强化不再生效` : `立即获得 ${reward.toLocaleString("zh-CN")} 泥土，并获得45游戏秒产量强化，产土 ×${yieldFactor}；已有更长强化时保留原剩余时间`;
  }
  const power = refs.cacheButtons.find((button) => button.dataset.cache === "power");
  if (power) { power.querySelector("i")!.textContent = stats.atCore ? "本轮已完成" : `伤害 ×${damageFactor}`; power.querySelector("small")!.textContent = stats.atCore ? "超载不再生效，请选择其他奖励" : state.boosts.damage >= 60 ? `现有超载 ${Math.ceil(state.boosts.damage)} 游戏秒，无需开箱` : state.boosts.damage > 0 ? "刷新至 60 游戏秒，不叠加" : "60 游戏秒超载"; power.title = stats.atCore ? "本轮已完成，宝箱可保留或选择物资、勘探、校准奖励" : state.boosts.damage >= 60 ? "现有超载已覆盖本次时长，宝箱保留，可选择其他奖励" : `破岩 ×${damageFactor}，刷新至60游戏秒，时长不叠加`; }
  const survey = refs.cacheButtons.find((button) => button.dataset.cache === "survey"), full = stats.inventorySlotsUsed >= stats.inventoryCapacity;
  if (survey) {
    survey.querySelector("i")!.textContent = stats.atCore ? "领取 1 件宝物" : `1 件宝物 · 寻宝率 ${findPercent}%`;
    survey.querySelector("small")!.textContent = `${stats.atCore ? "本轮已完成" : "75 游戏秒"} · ${full ? "背包无新格，仅可叠入已有宝物" : "宝物无法收入时不扣箱"}${!stats.atCore && state.boosts.find > 75 ? " · 保留更长强化" : ""}`;
    survey.title = stats.atCore ? "领取1件宝物；无法收入时不扣箱，本轮寻宝强化不再生效" : "获得1件宝物与75游戏秒寻宝强化；背包新格不足时仍可叠入已有宝物，无法收入时不消耗宝箱；强化时长不叠加";
  }
  refs.calibrationHelp.textContent = `中心绿区：完美，最多2件宝物${stats.atCore ? "" : "与90游戏秒超载、勘探"}；黄色区：成功，最多1件宝物${stats.atCore ? "" : "与60游戏秒勘探"}；偏移：回收 ${Math.round(getLayerDirt(state) * 8).toLocaleString("zh-CN")} 泥土。有新增奖励才消耗1箱，宝物与强化均无新增收益时保留宝箱。取消保留宝箱。${stats.atCore ? "本轮临时强化已结束，仍可领取宝物或泥土。" : ""}${full ? "背包无新格，新宝物可能无法收入。" : ""}`;
  refs.eventActions.hidden = !state.activeEvent || state.eventSeconds <= 0;
}
