export interface SkillMapPoint { x: number; y: number; }
export interface SkillMapSize { width: number; height: number; }
export interface SkillMapView extends SkillMapPoint { scale: number; }

export const SKILL_ZOOM_MIN = .1;
export const SKILL_ZOOM_MAX = 1.6;
const MAP_PADDING = 56;

export function clampSkillZoom(value: number): number {
  return Math.max(SKILL_ZOOM_MIN, Math.min(SKILL_ZOOM_MAX, Number.isFinite(value) ? value : 1));
}

export function zoomSkillMapAt(view: SkillMapView, nextScale: number, anchor: SkillMapPoint): SkillMapView {
  const scale = clampSkillZoom(nextScale), worldX = (anchor.x - view.x) / view.scale, worldY = (anchor.y - view.y) / view.scale;
  return { x: anchor.x - worldX * scale, y: anchor.y - worldY * scale, scale };
}

export function clampSkillMapView(view: SkillMapView, viewport: SkillMapSize, world: SkillMapSize, padding = MAP_PADDING): SkillMapView {
  const scale = clampSkillZoom(view.scale), width = world.width * scale, height = world.height * scale;
  const clampAxis = (position: number, viewportSize: number, worldSize: number) => worldSize + padding * 2 <= viewportSize
    ? (viewportSize - worldSize) / 2
    : Math.max(viewportSize - padding - worldSize, Math.min(padding, position));
  return { x: clampAxis(view.x, viewport.width, width), y: clampAxis(view.y, viewport.height, height), scale };
}

export function fitSkillMap(viewport: SkillMapSize, world: SkillMapSize, padding = MAP_PADDING): SkillMapView {
  const scale = clampSkillZoom(Math.min((viewport.width - padding * 2) / world.width, (viewport.height - padding * 2) / world.height, 1));
  return clampSkillMapView({ x: (viewport.width - world.width * scale) / 2, y: (viewport.height - world.height * scale) / 2, scale }, viewport, world, padding);
}

export interface SkillMapController { activate(): void; fit(): void; focusCurrent(): void; }

export function createSkillMapController(root: HTMLElement): SkillMapController {
  const viewport = requireElement<HTMLElement>(root, ".skill-map-viewport"), canvas = requireElement<HTMLElement>(root, ".skill-map-canvas"), zoomOutput = requireElement<HTMLOutputElement>(root, "[data-skill-zoom]");
  let view: SkillMapView = { x: 0, y: 0, scale: .7 }, initialized = false, userMoved = false, activePointer: number | null = null, lastPointer: SkillMapPoint | null = null;

  const sizes = () => ({ viewport: { width: viewport.clientWidth, height: viewport.clientHeight }, world: { width: Math.max(1, canvas.scrollWidth), height: Math.max(1, canvas.scrollHeight) } });
  const apply = (candidate = view) => {
    const size = sizes(); if (size.viewport.width <= 0 || size.viewport.height <= 0) return;
    view = clampSkillMapView(candidate, size.viewport, size.world); canvas.style.transform = `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`; zoomOutput.value = `${Math.round(view.scale * 100)}%`; zoomOutput.textContent = zoomOutput.value;
  };
  const fit = () => { const size = sizes(); if (size.viewport.width <= 0 || size.viewport.height <= 0) return; view = fitSkillMap(size.viewport, size.world); initialized = true; userMoved = false; apply(); };
  const zoomBy = (factor: number, anchor: SkillMapPoint = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 }) => { userMoved = true; apply(zoomSkillMapAt(view, view.scale * factor, anchor)); };
  const focusCurrent = () => {
    const target = canvas.querySelector<HTMLElement>('.skill-node:not([hidden])[data-skill-state="ready"], .skill-node:not([hidden])[data-skill-state="available"], .skill-node:not([hidden])[data-skill-state="near"]'); if (!target) { fit(); return; }
    let x = target.offsetWidth / 2, y = target.offsetHeight / 2, current: HTMLElement | null = target;
    while (current && current !== canvas) { x += current.offsetLeft; y += current.offsetTop; current = current.offsetParent as HTMLElement | null; }
    const scale = Math.max(.82, view.scale), next = { x: viewport.clientWidth / 2 - x * scale, y: viewport.clientHeight / 2 - y * scale, scale };
    initialized = true; userMoved = true; apply(next); target.classList.remove("skill-target-pulse"); void target.offsetWidth; target.classList.add("skill-target-pulse"); window.setTimeout(() => target.classList.remove("skill-target-pulse"), 700);
  };

  requireElement<HTMLButtonElement>(root, "[data-skill-zoom-in]").addEventListener("click", () => zoomBy(1.2));
  requireElement<HTMLButtonElement>(root, "[data-skill-zoom-out]").addEventListener("click", () => zoomBy(1 / 1.2));
  requireElement<HTMLButtonElement>(root, "[data-skill-fit]").addEventListener("click", fit);
  requireElement<HTMLButtonElement>(root, "[data-skill-locate]").addEventListener("click", focusCurrent);
  viewport.addEventListener("wheel", (event) => { event.preventDefault(); const rect = viewport.getBoundingClientRect(); zoomBy(Math.exp(-event.deltaY * .0012), { x: event.clientX - rect.left, y: event.clientY - rect.top }); }, { passive: false });
  viewport.addEventListener("pointerdown", (event) => {
    const button = (event.target as Element).closest("button") as HTMLButtonElement | null; if (event.button !== 0 || button && !button.disabled) return;
    viewport.focus({ preventScroll: true }); activePointer = event.pointerId; lastPointer = { x: event.clientX, y: event.clientY }; userMoved = true; viewport.classList.add("dragging"); viewport.setPointerCapture(event.pointerId); event.preventDefault();
  });
  viewport.addEventListener("pointermove", (event) => { if (activePointer !== event.pointerId || !lastPointer) return; const next = { x: view.x + event.clientX - lastPointer.x, y: view.y + event.clientY - lastPointer.y, scale: view.scale }; lastPointer = { x: event.clientX, y: event.clientY }; apply(next); });
  const endPointer = (event: PointerEvent) => { if (activePointer !== event.pointerId) return; activePointer = null; lastPointer = null; viewport.classList.remove("dragging"); if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId); };
  viewport.addEventListener("pointerup", endPointer); viewport.addEventListener("pointercancel", endPointer);
  viewport.addEventListener("keydown", (event) => {
    if (event.key === "+" || event.key === "=") zoomBy(1.2); else if (event.key === "-") zoomBy(1 / 1.2); else if (event.key === "0") fit(); else if (event.key.toLowerCase() === "f") focusCurrent(); else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) { const step = 42, dx = event.key === "ArrowLeft" ? step : event.key === "ArrowRight" ? -step : 0, dy = event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0; userMoved = true; apply({ x: view.x + dx, y: view.y + dy, scale: view.scale }); } else return; event.preventDefault();
  });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => { if (!initialized) return; if (userMoved) apply(); else fit(); }).observe(viewport);
  return { activate: () => window.requestAnimationFrame(() => { if (initialized) apply(); else focusCurrent(); }), fit, focusCurrent };
}

function requireElement<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector); if (!element) throw new Error(`Skill map element missing: ${selector}`); return element;
}
