import { createHud, renderHud, type HudRefs } from "./hud";
import { createUpgradePanel, renderUpgrades, type UpgradeRefs } from "./upgrades";
import type { DeviceId, GameState, ResearchId, UpgradeId } from "../game/types";

export interface GameViewActions {
  onDrillStart: () => void;
  onDrillEnd: () => void;
  onPurchase: (id: UpgradeId | DeviceId) => void;
  onResearch: (id: ResearchId) => void;
  onPrestige: () => void;
  onReducedMotion: (enabled: boolean) => void;
  onClearSave: () => void;
}

export interface GameView {
  canvas: HTMLCanvasElement;
  render(state: GameState): void;
  toast(message: string): void;
}

export function createGameView(root: HTMLElement, actions: GameViewActions): GameView {
  root.innerHTML = "";
  const shell = document.createElement("main");
  shell.className = "station-shell";
  shell.innerHTML = `<header class="masthead"><div><div class="eyebrow">NORTH HORIZON GEOLOGICAL SURVEY · 1974</div><h1>地心勘探站</h1></div><div class="header-controls"><label><input type="checkbox" id="reduced-motion" /> 减少动画</label><button type="button" class="clear-button">清除存档</button></div></header><section class="game-grid"><div class="left-column"></div><section class="drill-bay"><div class="bay-rivets"></div><div class="scene-label">深井 #07 / 纵剖面实时采样</div><canvas class="drill-canvas" aria-label="纵向地球剖面钻探区" tabindex="0"></canvas><button type="button" class="drill-instruction">点击 / 按住钻头持续冲击 <kbd>SPACE</kbd></button></section><div class="right-column"></div></section><footer class="station-footer"><span>所有读数均为模拟勘探数据</span><span class="toast" aria-live="polite"></span><span>V1 · LOCAL ARCHIVE ENABLED</span></footer>`;
  root.append(shell);
  const left = mustFind(shell, ".left-column");
  const right = mustFind(shell, ".right-column");
  const { element: hud, refs: hudRefs } = createHud();
  const upgradeRefs = createUpgradePanel(actions.onPurchase, actions.onResearch, actions.onPrestige);
  left.append(hud);
  right.append(upgradeRefs.element);
  const canvas = mustFind<HTMLCanvasElement>(shell, ".drill-canvas");
  const instruction = mustFind<HTMLButtonElement>(shell, ".drill-instruction");
  const start = (event?: Event) => { event?.preventDefault(); actions.onDrillStart(); };
  canvas.addEventListener("pointerdown", start);
  instruction.addEventListener("pointerdown", start);
  for (const target of [canvas, instruction]) {
    target.addEventListener("pointerup", actions.onDrillEnd);
    target.addEventListener("pointercancel", actions.onDrillEnd);
    target.addEventListener("pointerleave", actions.onDrillEnd);
  }
  window.addEventListener("pointerup", actions.onDrillEnd);
  window.addEventListener("keydown", (event) => {
    if (event.code === "Space" && !event.repeat && document.activeElement?.tagName !== "BUTTON") start(event);
  });
  window.addEventListener("keyup", (event) => { if (event.code === "Space") actions.onDrillEnd(); });
  mustFind<HTMLInputElement>(shell, "#reduced-motion").addEventListener("change", (event) => actions.onReducedMotion((event.target as HTMLInputElement).checked));
  mustFind<HTMLButtonElement>(shell, ".clear-button").addEventListener("click", actions.onClearSave);
  const toast = mustFind(shell, ".toast");
  return { canvas, render: (state) => renderAll(hudRefs, upgradeRefs, state), toast: (message) => {
    toast.textContent = message;
    toast.classList.add("visible");
    window.setTimeout(() => toast.classList.remove("visible"), 4500);
  } };
}

function renderAll(hudRefs: HudRefs, upgradeRefs: UpgradeRefs, state: GameState): void {
  renderHud(hudRefs, state);
  renderUpgrades(upgradeRefs, state);
}

function mustFind<T extends HTMLElement = HTMLElement>(element: ParentNode, selector: string): T {
  const found = element.querySelector<T>(selector);
  if (!found) throw new Error(`View element missing: ${selector}`);
  return found;
}
