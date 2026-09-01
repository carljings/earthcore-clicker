import { LAYERS } from "../game/content";
import { formatNumber, getStats } from "../game/math";
import type { GameState } from "../game/types";

export interface HudRefs {
  depth: HTMLElement;
  layer: HTMLElement;
  dirt: HTMLElement;
  crystals: HTMLElement;
  samples: HTMLElement;
  dps: HTMLElement;
  click: HTMLElement;
  combo: HTMLElement;
  event: HTMLElement;
  progress: HTMLElement;
  coreData: HTMLElement;
}

export function createHud(): { element: HTMLElement; refs: HudRefs } {
  const element = document.createElement("section");
  element.className = "hud-panel panel";
  element.innerHTML = `
    <div class="panel-kicker">BOREHOLE 07 · LIVE TELEMETRY</div>
    <div class="depth-readout"><span id="depth">0</span><small>KM BELOW DATUM</small></div>
    <div class="layer-chip" id="layer">表土层 · 根系与碎石</div>
    <div class="progress-track"><i id="progress"></i></div>
    <div class="resource-grid">
      <div><span>土方</span><strong id="dirt">0</strong></div>
      <div><span>矿晶</span><strong id="crystals">0</strong></div>
      <div><span>样本</span><strong id="samples">0</strong></div>
      <div><span>地核数据</span><strong id="coreData">0</strong></div>
    </div>
    <div class="metrics"><span>冲击 <b id="click">0</b></span><span>自动 <b id="dps">0</b>/s</span><span>连击 <b id="combo">0</b></span></div>
    <div class="event-line" id="event">勘探系统待命</div>`;
  const query = <T extends HTMLElement>(selector: string): T => {
    const found = element.querySelector<T>(selector);
    if (!found) throw new Error(`HUD element missing: ${selector}`);
    return found;
  };
  return { element, refs: {
    depth: query("#depth"), layer: query("#layer"), dirt: query("#dirt"), crystals: query("#crystals"), samples: query("#samples"), dps: query("#dps"), click: query("#click"), combo: query("#combo"), event: query("#event"), progress: query("#progress"), coreData: query("#coreData")
  } };
}

export function renderHud(refs: HudRefs, state: GameState): void {
  const stats = getStats(state);
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  refs.depth.textContent = formatNumber(stats.depthKm);
  refs.layer.textContent = stats.atCore ? "内核接触 · 上传窗口已开启" : `${layer.name} · ${layer.material}`;
  refs.dirt.textContent = formatNumber(state.dirt);
  refs.crystals.textContent = formatNumber(state.crystals);
  refs.samples.textContent = String(state.samples);
  refs.coreData.textContent = String(state.coreData);
  refs.dps.textContent = stats.autoDamage.toFixed(1);
  refs.click.textContent = stats.clickDamage.toFixed(1);
  refs.combo.textContent = `×${(1 + Math.min(20, state.combo) * (0.018 + state.upgrades.resonance * 0.004)).toFixed(2)}`;
  refs.event.textContent = state.activeEvent ? `${state.activeEvent} · ${Math.ceil(state.eventSeconds)} 秒窗口` : "勘探系统待命 · 按住钻头可持续冲击";
  refs.progress.style.width = `${Math.min(100, (stats.depthKm / 6371) * 100)}%`;
}
