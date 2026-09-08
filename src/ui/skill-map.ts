export interface SkillMapPoint { x: number; y: number; }
export interface SkillMapSize { width: number; height: number; }
export interface SkillMapView extends SkillMapPoint { scale: number; }

export const SKILL_ZOOM_MIN = .12;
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
    // This map is panned by its transform; native focus scrolling must not add a second offset.
    viewport.scrollLeft = 0; viewport.scrollTop = 0;
    view = clampSkillMapView(candidate, size.viewport, size.world); canvas.style.transform = `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`; canvas.style.setProperty("--skill-label-scale", String(Math.max(1, Math.min(1.8, 1 / view.scale)))); zoomOutput.value = `${Math.round(view.scale * 100)}%`; zoomOutput.textContent = zoomOutput.value;
  };
  const fit = () => { const size = sizes(); if (size.viewport.width <= 0 || size.viewport.height <= 0) return; view = fitSkillMap(size.viewport, size.world); initialized = true; userMoved = true; apply(); };
  const zoomBy = (factor: number, anchor: SkillMapPoint = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 }) => { userMoved = true; apply(zoomSkillMapAt(view, view.scale * factor, anchor)); };
  const focusFrontier = (markUserMoved: boolean) => {
    // Recheck when queued positioning runs: input may have arrived after scheduling.
    if (!markUserMoved && userMoved) { initialized = true; apply(); return; }
    const visible = [...canvas.querySelectorAll<HTMLElement>(".skill-node:not([hidden])")], actionable = visible.filter((node) => ["ready", "available", "near"].includes(node.dataset.skillState ?? "")), targets = actionable.length ? actionable : visible; if (!targets.length) { fit(); return; }
    const ready = targets.find((node) => node.dataset.skillState === "ready") ?? targets[0], point = (node: HTMLElement) => ({ x: Number.parseFloat(node.style.left) || node.offsetLeft, y: Number.parseFloat(node.style.top) || node.offsetTop });
    let scale: number, center: SkillMapPoint;
    if (viewport.clientWidth < 600) { scale = .82; center = point(ready); }
    else {
      const points = targets.map(point), minX = Math.min(...points.map((entry) => entry.x)), maxX = Math.max(...points.map((entry) => entry.x)), minY = Math.min(...points.map((entry) => entry.y)), maxY = Math.max(...points.map((entry) => entry.y)), marginX = 80, marginY = 110;
      scale = clampSkillZoom(Math.min(.86, (viewport.clientWidth - marginX * 2) / Math.max(1, maxX - minX), (viewport.clientHeight - marginY * 2) / Math.max(1, maxY - minY)));
      scale = Math.max(.58, scale); center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    }
    initialized = true; userMoved = markUserMoved; apply({ x: viewport.clientWidth / 2 - center.x * scale, y: viewport.clientHeight / 2 - center.y * scale, scale });
    if (markUserMoved) { ready.classList.remove("skill-target-pulse"); void ready.offsetWidth; ready.classList.add("skill-target-pulse"); window.setTimeout(() => ready.classList.remove("skill-target-pulse"), 700); }
  };
  const centerNode = (node: HTMLElement, restoreReadableZoom: boolean) => {
    const scale = restoreReadableZoom ? Math.max(view.scale, viewport.clientWidth < 600 ? .82 : .7) : view.scale;
    const x = Number.parseFloat(node.style.left) || node.offsetLeft, y = Number.parseFloat(node.style.top) || node.offsetTop;
    initialized = true; userMoved = true; apply({ x: viewport.clientWidth / 2 - x * scale, y: viewport.clientHeight / 2 - y * scale, scale });
  };
  const focusCurrent = () => { const selected = canvas.querySelector<HTMLElement>(".skill-node.selected:not([hidden])"); if (selected) centerNode(selected, true); else focusFrontier(true); };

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
  viewport.addEventListener("focusin", (event) => {
    const node = (event.target as Element).closest<HTMLElement>(".skill-node"); if (!node || !node.matches(":focus-visible")) return;
    const bounds = viewport.getBoundingClientRect(), rect = node.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right || rect.top < bounds.top || rect.bottom > bounds.bottom) centerNode(node, false);
  });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => { if (!initialized) return; if (userMoved) apply(); else focusFrontier(false); }).observe(viewport);
  if (typeof MutationObserver !== "undefined") new MutationObserver(() => { if (!initialized || userMoved) return; window.requestAnimationFrame(() => focusFrontier(false)); }).observe(canvas, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  return { activate: () => window.requestAnimationFrame(() => { if (initialized) apply(); else focusFrontier(false); }), fit, focusCurrent };
}

function requireElement<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector); if (!element) throw new Error(`Skill map element missing: ${selector}`); return element;
}
