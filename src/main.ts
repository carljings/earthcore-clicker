import "./style.css";
import { performPrestige, purchaseResearch, purchaseUpgrade } from "./game/actions";
import { manualDrill, advanceTime } from "./game/simulation";
import { SAVE_KEY, loadGame, saveGame } from "./game/save";
import { DrillScene } from "./render/scene";
import { createGameView } from "./ui/game-view";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("#app not found");

const loaded = loadGame();
let state = loaded.state;
let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let holdTimer: number | null = null;
let lastFrame = performance.now();
let lastUi = 0;

const view = createGameView(root, {
  onDrillStart: drill,
  onDrillEnd: stopDrilling,
  onPurchase: (id) => { if (purchaseUpgrade(state, id)) { view.toast("设备已调校 · 产能读数上升"); refresh(); } },
  onResearch: (id) => { if (purchaseResearch(state, id)) { view.toast("永久研究已写入地质档案"); refresh(); } },
  onPrestige: () => {
    const next = performPrestige(state);
    if (next) { state = next; view.toast("地核数据上传完成 · 新钻探周期已开始"); refresh(); }
  },
  onReducedMotion: (enabled) => { reducedMotion = enabled; scene.setReducedMotion(enabled); },
  onClearSave: () => {
    if (window.confirm("确认清除本地勘探档案？此操作无法恢复。")) { localStorage.removeItem(SAVE_KEY); window.location.reload(); }
  }
});
const scene = new DrillScene(view.canvas, state);
scene.setReducedMotion(reducedMotion);

function drill(): void {
  manualDrill(state);
  scene.hit();
  if (holdTimer === null) holdTimer = window.setInterval(() => { manualDrill(state); scene.hit(); }, 145);
  refresh();
}

function stopDrilling(): void {
  if (holdTimer !== null) { window.clearInterval(holdTimer); holdTimer = null; }
}

function refresh(): void {
  scene.setState(state);
  view.render(state);
  saveGame(state);
}

if (loaded.offlineSeconds > 0 && (loaded.offlineDirt > 0 || loaded.offlineCrystals > 0)) {
  view.toast(`离线勘探 ${Math.floor(loaded.offlineSeconds / 60)} 分钟：+${loaded.offlineDirt} 土方 / +${loaded.offlineCrystals} 矿晶`);
}
refresh();

function frame(now: number): void {
  const delta = Math.min(0.25, (now - lastFrame) / 1000);
  lastFrame = now;
  advanceTime(state, delta);
  scene.setState(state);
  scene.draw(delta);
  if (now - lastUi > 100) { view.render(state); lastUi = now; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.setInterval(() => saveGame(state), 10_000);
window.addEventListener("beforeunload", () => saveGame(state));
