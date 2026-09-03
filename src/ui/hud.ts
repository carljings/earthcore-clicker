import { LAYERS, RUN_MODIFIERS, TREASURES } from "../game/content";
import { comboFeedbackTier, formatNumber, getStats } from "../game/math";
import type { GameSpeed } from "../game/speed";
import type { CacheChoice, EventChoice, GameState } from "../game/types";

export interface HudRefs {
  depth: HTMLElement; layer: HTMLElement; dirt: HTMLElement; coreData: HTMLElement; click: HTMLElement; dps: HTMLElement;
  tiles: HTMLElement;
  combo: HTMLElement; find: HTMLElement; event: HTMLElement; progress: HTMLElement; cargoCount: HTMLElement; cargoValue: HTMLElement;
  cargoShortcutCount: HTMLElement; inventory: HTMLElement; sell: HTMLButtonElement; cacheCount: HTMLElement; cacheConsole: HTMLElement; cacheButtons: HTMLButtonElement[]; calibration: HTMLElement; eventLine: HTMLElement; eventActions: HTMLElement; eventButtons: HTMLButtonElement[]; spectrumPanel: HTMLElement;
}

export function createHud(onSell: () => void, onOpenCache: (choice: CacheChoice) => void, onCalibrate: (score: number) => void, onResolveEvent: (choice: EventChoice) => void, onBeginDecode: () => void, onDecodeEvent: (success: boolean) => void): { element: HTMLElement; refs: HudRefs } {
  const element = document.createElement("section");
  element.className = "hud-panel";
  element.innerHTML = `
    <div class="dirt-counter" aria-label="当前泥土数量"><span>泥土</span><strong id="dirt">0</strong></div>
    <button type="button" class="cargo-toggle" aria-expanded="false">背包 <b data-cargo-shortcut-count>0</b></button>
    <details class="hud-details"><summary>作业数据</summary><div class="hud-detail-card">
      <div class="field-status"><div class="layer-chip" id="layer"></div><div class="progress-track"><i id="progress"></i></div><div class="metrics"><span>自动 <b id="dps">0</b>/秒</span><span>每次 <b id="click">0</b></span><span>寻宝 <b id="find">0%</b></span><span>连击 <b id="combo">×1.00</b></span></div></div>
      <div class="resource-strip"><span>深度 <b id="depth">0</b> KM</span><span>挖空 <b id="tiles">0/140</b></span><span>地核数据 <b id="coreData">0</b></span><span>背包 <b id="cargoCount">0</b></span><span>估值 <b id="cargoValue">0</b></span></div>
      <details class="cargo-drawer"><summary>本次发现与出售</summary><button type="button" class="sell-button">全部出售 <b>+0 泥土</b></button><div class="inventory-list" aria-label="宝物货仓"></div></details>
    </div></details>
    <div class="cache-console" aria-live="polite"><div><span>发现异常宝箱</span><b id="cacheCount">0</b></div><small>从下方选择一种开启方式</small><section><button type="button" data-cache="power">超载<br><i>伤害 ×2</i></button><button type="button" data-cache="wealth">物资<br><i>泥土 + 产量</i></button><button type="button" data-cache="survey">勘探<br><i>宝物 + 寻宝</i></button><button type="button" data-calibrate>校准<br><i>时机小游戏</i></button></section><div class="calibration-panel" hidden><div class="calibration-track"><b></b><i></i></div><button type="button" data-calibration-stop>锁定频率</button></div></div>
    <div class="event-line"><span id="event">土地平静</span><section class="event-actions"><button type="button" data-event-choice="secure">封存样本<small>保底宝物</small></button><button type="button" data-event-choice="push">超限开采<small>高收益或扰动</small></button><button type="button" data-event-decode>频谱解码<small>记忆序列</small></button></section><div class="spectrum-panel" hidden><b>1 → 2 → 3</b><small>记住脉冲顺序</small><section><button type="button" data-tone="0">一</button><button type="button" data-tone="1">二</button><button type="button" data-tone="2">三</button></section></div></div>`;
  const query = <T extends HTMLElement>(selector: string): T => {
    const found = element.querySelector<T>(selector);
    if (!found) throw new Error(`HUD element missing: ${selector}`);
    return found;
  };
  const sell = query<HTMLButtonElement>(".sell-button");
  sell.addEventListener("click", onSell);
  const cargoToggle = query<HTMLButtonElement>(".cargo-toggle"), hudDetails = query<HTMLDetailsElement>(".hud-details"), cargoDrawer = query<HTMLDetailsElement>(".cargo-drawer");
  const syncCargoToggle = () => cargoToggle.setAttribute("aria-expanded", String(hudDetails.open && cargoDrawer.open));
  cargoToggle.addEventListener("click", () => { const open = !(hudDetails.open && cargoDrawer.open); hudDetails.open = open; cargoDrawer.open = open; syncCargoToggle(); }); hudDetails.addEventListener("toggle", syncCargoToggle); cargoDrawer.addEventListener("toggle", syncCargoToggle);
  const cacheButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-cache]")];
  for (const button of cacheButtons) button.addEventListener("click", () => onOpenCache(button.dataset.cache as CacheChoice));
  const calibration = query<HTMLElement>(".calibration-panel"), calibrationButton = query<HTMLButtonElement>("[data-calibrate]"), needle = query<HTMLElement>(".calibration-track i"), stopCalibration = query<HTMLButtonElement>("[data-calibration-stop]"); let calibrationFrame = 0, calibrationStart = 0, calibrationPosition = 0;
  const animateCalibration = () => { const phase = ((performance.now() - calibrationStart) % 1600) / 1600; calibrationPosition = phase < .5 ? phase * 2 : (1 - phase) * 2; needle.style.left = `${calibrationPosition * 100}%`; calibrationFrame = requestAnimationFrame(animateCalibration); };
  calibrationButton.addEventListener("click", () => { calibration.hidden = false; for (const button of cacheButtons) button.disabled = true; calibrationButton.disabled = true; calibrationStart = performance.now(); cancelAnimationFrame(calibrationFrame); calibrationFrame = requestAnimationFrame(animateCalibration); });
  stopCalibration.addEventListener("click", () => { cancelAnimationFrame(calibrationFrame); calibration.hidden = true; onCalibrate(Math.max(0, 1 - Math.abs(calibrationPosition - .5) * 2)); });
  const eventButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-event-choice]")];
  for (const button of eventButtons) button.addEventListener("click", () => onResolveEvent(button.dataset.eventChoice as EventChoice));
  const spectrumPanel = query<HTMLElement>(".spectrum-panel"), decodeButton = query<HTMLButtonElement>("[data-event-decode]"), spectrumReadout = query<HTMLElement>(".spectrum-panel>b"), spectrumHint = query<HTMLElement>(".spectrum-panel>small"), toneButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-tone]")]; let spectrum: number[] = [], response: number[] = [], acceptingSpectrum = false, spectrumTimer = 0;
  decodeButton.addEventListener("click", () => { onBeginDecode(); clearTimeout(spectrumTimer); spectrum = Array.from({ length: 3 }, () => Math.floor(Math.random() * 3)); response = []; acceptingSpectrum = false; spectrumPanel.hidden = false; spectrumReadout.textContent = spectrum.map((value) => value + 1).join(" → "); spectrumHint.textContent = "记住脉冲顺序"; for (const button of toneButtons) button.disabled = true; spectrumTimer = window.setTimeout(() => { spectrumReadout.textContent = "? → ? → ?"; spectrumHint.textContent = "按顺序复现"; acceptingSpectrum = true; for (const button of toneButtons) button.disabled = false; }, 1200); });
  for (const button of toneButtons) button.addEventListener("click", () => { if (!acceptingSpectrum) return; response.push(Number(button.dataset.tone)); spectrumReadout.textContent = response.map((value) => value + 1).join(" → "); if (response.length === spectrum.length) { acceptingSpectrum = false; spectrumPanel.hidden = true; onDecodeEvent(response.every((value, index) => value === spectrum[index])); } });
  return { element, refs: { depth: query("#depth"), layer: query("#layer"), dirt: query("#dirt"), coreData: query("#coreData"), click: query("#click"), dps: query("#dps"), tiles: query("#tiles"), combo: query("#combo"), find: query("#find"), event: query("#event"), progress: query("#progress"), cargoCount: query("#cargoCount"), cargoValue: query("#cargoValue"), cargoShortcutCount: query("[data-cargo-shortcut-count]"), inventory: query(".inventory-list"), sell, cacheCount: query("#cacheCount"), cacheConsole: query(".cache-console"), cacheButtons: [...cacheButtons, calibrationButton], calibration, eventLine: query(".event-line"), eventActions: query(".event-actions"), eventButtons: [...eventButtons, decodeButton], spectrumPanel } };
}

export function renderHud(refs: HudRefs, state: GameState, gameSpeed: GameSpeed = 1): void {
  const stats = getStats(state), layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  refs.depth.textContent = formatNumber(stats.depthKm);
  const modifier = RUN_MODIFIERS[state.runModifier];
  refs.layer.textContent = stats.atCore ? "内核接触 · 上传窗口已开启" : state.awaitingDescent ? `${layer.name} · 已勘通 · ${modifier.name}` : `${layer.name} · ${layer.material} · ${modifier.name}`;
  refs.layer.title = modifier.description;
  refs.dirt.textContent = formatNumber(state.dirt); refs.coreData.textContent = String(state.coreData);
  refs.tiles.textContent = `${state.terrain.filter((tile) => tile.stage === 4).length}/140`;
  refs.cargoCount.textContent = String(stats.inventoryCount); refs.cargoShortcutCount.textContent = String(stats.inventoryCount); refs.cargoValue.textContent = formatNumber(stats.inventoryValue);
  refs.click.textContent = stats.clickDamage.toFixed(1); refs.dps.textContent = (stats.autoDamage * gameSpeed).toFixed(1); refs.find.textContent = `${Math.round(stats.findChance * 100)}%`;
  const comboRate = 1 + Math.min(25, state.combo) * (.018 + state.tools.resonator * .005 + state.skills.combo * .004), comboTier = comboFeedbackTier(state.combo), comboMetric = refs.combo.parentElement, previousTier = Number(comboMetric?.dataset.comboTier ?? 0);
  refs.combo.textContent = `×${comboRate.toFixed(2)}`; refs.combo.title = comboTier ? `${Math.floor(state.combo)} 连击 · 反馈档位 ${comboTier}` : "连续使用工具可以提高伤害";
  if (comboMetric) { comboMetric.dataset.comboTier = String(comboTier); if (comboTier > previousTier) { comboMetric.classList.remove("combo-tier-up"); void comboMetric.offsetWidth; comboMetric.classList.add("combo-tier-up"); } }
  const effect = state.activeEvent === "化石富集" ? "泥土 ×1.5" : state.activeEvent === "地下空洞" ? "全伤害 ×1.5" : state.activeEvent === "磁暴前兆" ? "手动伤害 ×2" : state.activeEvent === "热脉喷涌" ? "泥土 ×1.6" : state.activeEvent === "重力潮汐" ? "伤害 ×0.7，稀有率提高" : "";
  const boosts = [state.boosts.damage > 0 ? `超载 ${Math.ceil(state.boosts.damage)}s` : "", state.boosts.yield > 0 ? `物资 ${Math.ceil(state.boosts.yield)}s` : "", state.boosts.find > 0 ? `勘探 ${Math.ceil(state.boosts.find)}s` : ""].filter(Boolean).join(" · ");
  refs.event.textContent = state.activeEvent ? `${state.activeEvent} · ${effect} · ${Math.ceil(state.eventSeconds)} 秒${boosts ? ` · ${boosts}` : ""}` : boosts || (state.awaitingDescent ? "地层已勘通：继续开采宝物，或立即下潜" : "勘探系统待命 · 点击、按住或按 Space 挖掘");
  const layerProgress = state.awaitingDescent || stats.atCore ? 100 : ((stats.depthKm - layer.startKm) / Math.max(1, layer.endKm - layer.startKm)) * 100;
  refs.progress.style.width = `${Math.max(0, Math.min(100, layerProgress))}%`;
  refs.sell.disabled = stats.inventoryCount === 0;
  const sellPrice = refs.sell.querySelector("b"); if (sellPrice) sellPrice.textContent = `+${formatNumber(stats.inventoryValue)} 泥土`;
  const inventorySignature = TREASURES.map((item) => state.inventory[item.id]).join(",");
  if (refs.inventory.dataset.signature !== inventorySignature) { refs.inventory.dataset.signature = inventorySignature; refs.inventory.replaceChildren(); for (const item of TREASURES) { const count = state.inventory[item.id]; if (!count) continue; const badge = document.createElement("span"); badge.style.setProperty("--item", item.color); badge.textContent = `${item.name} ×${count}`; badge.title = `${item.rarity} · ${item.effectText}`; refs.inventory.append(badge); } if (stats.inventoryCount === 0) { const empty = document.createElement("small"); empty.textContent = "货仓空置 · 岩块有概率掉落宝物"; refs.inventory.append(empty); } }
  const previousCaches = Number(refs.cacheConsole.dataset.count ?? 0); refs.cacheConsole.dataset.count = String(state.sealedCaches); refs.cacheCount.textContent = String(state.sealedCaches);
  if (state.sealedCaches > previousCaches) { refs.cacheConsole.classList.remove("cache-arrival"); requestAnimationFrame(() => refs.cacheConsole.classList.add("cache-arrival")); window.setTimeout(() => refs.cacheConsole.classList.remove("cache-arrival"), 780); }
  refs.cacheConsole.hidden = state.sealedCaches === 0 && refs.calibration.hidden;
  for (const button of refs.cacheButtons) button.disabled = state.sealedCaches === 0;
  if (state.sealedCaches === 0) refs.calibration.hidden = true;
  refs.eventActions.hidden = !state.activeEvent || state.eventSeconds <= 0;
  for (const button of refs.eventButtons) button.disabled = !state.activeEvent || state.eventSeconds <= 0;
  if (!state.activeEvent || state.eventSeconds <= 0) refs.spectrumPanel.hidden = true;
  refs.eventLine.hidden = !state.activeEvent && !boosts && !state.awaitingDescent;
}
