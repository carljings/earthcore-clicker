import { LAYERS, TREASURES } from "../game/content";
import { getStats } from "../game/math";
import type { DrillPoint, GameState, ToolId } from "../game/types";
import { ParticleField } from "./particles";
import { hitTestYardTool, layoutYardTools, shouldTriggerHoverDig, toolName, type YardTool } from "./tool-yard";

/**
 * DIRECTION CONTRACT — seed 15571856
 * THESIS: The same physical tools belong to the player and the crew; the field, not the dashboard, is the game.
 * OWN-WORLD: A well-used community garden workbench enlarged into a playable soil yard—warm loam, moss cloth, painted wood, enamel labels, confident outlined tools.
 * STORY: Start with one spoon, fill the yard with tools, then watch a small crew turn the player's manual ritual into a living machine.
 * FIRST VIEWPORT: At least three quarters of the screen is active soil. Dirt sits at the upper-left edge of play; the shop is one narrow right-hand dock; every owned tool is immediately visible.
 * FORM: A tactile activity board, chosen from the pinned physical-tool direction; seed 15571856.
 * FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
 */

interface Rect { x: number; y: number; w: number; h: number; }
interface WorkerPose { x: number; y: number; target: YardTool; striking: number; facing: number; }
interface FloatingDirt extends DrillPoint { value: number; life: number; precision: boolean; }

const LAYER_PALETTES = [
  { soil: "#a97943", dark: "#78502f", light: "#cf9d61", grass: "#86a867" },
  { soil: "#b77f48", dark: "#805132", light: "#d6a367", grass: "#8eaa6b" },
  { soil: "#ad6b42", dark: "#773f30", light: "#d18a55", grass: "#7f9d61" },
  { soil: "#a45643", dark: "#733a35", light: "#ca7660", grass: "#76935e" },
  { soil: "#8a4f47", dark: "#5d3535", light: "#b56b5c", grass: "#698458" },
  { soil: "#636a7c", dark: "#3f4656", light: "#8792a3", grass: "#5f7b69" },
  { soil: "#9b5239", dark: "#623329", light: "#c97450", grass: "#70835a" }
] as const;

export class DrillScene {
  private readonly context: CanvasRenderingContext2D;
  private readonly particles = new ParticleField();
  private state: GameState;
  private reducedMotion = false;
  private time = 0;
  private impactMarks: Array<DrillPoint & { precision: boolean }> = [];
  private floatingText: FloatingDirt[] = [];
  private faceKey = "";
  private aimPoint?: DrillPoint;
  private hoveredToolId?: string;
  private readonly hoverTriggeredAt = new Map<string, number>();
  private readonly toolFlips = new Map<string, number>();
  private readonly toolDrops = new Map<string, number>();
  private knownToolIds = new Set<string>();

  constructor(private readonly canvas: HTMLCanvasElement, initialState: GameState) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available.");
    this.context = context;
    this.state = initialState;
  }

  setState(state: GameState): void { this.state = state; }
  setReducedMotion(enabled: boolean): void { this.reducedMotion = enabled; }

  setAim(point?: DrillPoint, now = performance.now()): DrillPoint | undefined {
    this.aimPoint = point;
    if (!point) { this.hoveredToolId = undefined; return; }
    const previousToolId = this.hoveredToolId, tool = hitTestYardTool(layoutYardTools(this.state.tools), point, this.canvasAspect());
    this.hoveredToolId = tool?.id;
    const lastTriggeredAt = tool ? this.hoverTriggeredAt.get(tool.id) : undefined;
    if (!shouldTriggerHoverDig(previousToolId, tool, lastTriggeredAt, now)) return;
    this.hoverTriggeredAt.set(tool!.id, now); return { x: tool!.x, y: tool!.y };
  }

  hit(point: DrillPoint = { x: .5, y: .5 }): { precision: boolean; multiplier: number; point: DrillPoint; tool?: ToolId } {
    const layer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)], key = `${this.state.layerIndex}:${this.state.blockIndex}`;
    if (key !== this.faceKey) { this.faceKey = key; this.impactMarks = []; }
    const tools = layoutYardTools(this.state.tools), tool = hitTestYardTool(tools, point, this.canvasAspect());
    const impact = tool ? { x: tool.x, y: tool.y } : point;
    const precision = getVeins(this.state).some((vein) => Math.hypot(vein.x - impact.x, vein.y - impact.y) < .075);
    const multiplier = tool?.power ?? 1;
    if (tool) this.toolFlips.set(tool.id, 1);
    this.impactMarks.push({ ...impact, precision });
    if (this.impactMarks.length > 48) this.impactMarks.shift();
    this.floatingText.push({ ...impact, value: Math.max(1, Math.round(getStats(this.state).dirtMultiplier * multiplier * (precision ? 1.45 : 1))), life: 1, precision });
    this.particles.burst(impact.x * this.canvas.clientWidth, impact.y * this.canvas.clientHeight, precision ? "#fff1a8" : layer.accent);
    return { precision, multiplier, point: impact, tool: tool?.kind };
  }

  draw(delta: number): void {
    const rect = this.canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1, width = Math.max(1, Math.floor(rect.width * ratio)), height = Math.max(1, Math.floor(rect.height * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    const ctx = this.context, w = rect.width, h = rect.height, field = { x: 0, y: 0, w, h }, layer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)], stats = getStats(this.state), palette = LAYER_PALETTES[Math.min(this.state.layerIndex, LAYER_PALETTES.length - 1)];
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.time += delta;
    this.updateTransient(delta);
    ctx.clearRect(0, 0, w, h);
    drawGround(ctx, field, palette, this.state.layerIndex, this.state.blockIndex, this.time, this.reducedMotion);
    drawEventAtmosphere(ctx, field, this.state.activeEvent, this.time, this.reducedMotion);
    drawImpactMarks(ctx, field, this.impactMarks);
    drawVeins(ctx, field, this.state, this.time, this.reducedMotion);

    const tools = layoutYardTools(this.state.tools);
    this.registerNewTools(tools);
    const workerPoses = getWorkerPoses(this.state, tools, this.time, this.reducedMotion), workerStrikes = new Map<string, number>();
    for (const pose of workerPoses) if (pose.striking > 0) workerStrikes.set(pose.target.id, Math.max(workerStrikes.get(pose.target.id) ?? 0, pose.striking));
    for (const tool of [...tools].sort((a, b) => a.y - b.y)) drawTool(ctx, field, tool, {
      hovered: tool.id === this.hoveredToolId,
      flip: Math.max(this.toolFlips.get(tool.id) ?? 0, workerStrikes.get(tool.id) ?? 0),
      drop: this.toolDrops.get(tool.id) ?? 0,
      reduced: this.reducedMotion
    });
    drawCrew(ctx, field, this.state, workerPoses, this.time, this.reducedMotion);
    drawCache(ctx, field, this.state.sealedCaches, this.time, this.reducedMotion);
    drawTreasureDrops(ctx, field, this.state, this.time);
    drawFloatingText(ctx, field, this.floatingText);
    this.particles.draw(ctx);

    const isBoss = this.state.blockIndex === layer.blocks - 1 && !this.state.awaitingDescent && !stats.atCore;
    if (isBoss) drawBossCore(ctx, field, layer.accent, this.time, this.reducedMotion);
    drawDepthRibbon(ctx, field, layer, this.state, stats.blockMaxHealth, stats.depthKm, isBoss);
    if (this.aimPoint) drawPointer(ctx, field, this.aimPoint, tools.find((tool) => tool.id === this.hoveredToolId), this.time);
  }

  private canvasAspect(): number { return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight); }

  private updateTransient(delta: number): void {
    if (!this.reducedMotion) this.particles.update(delta);
    this.floatingText = this.floatingText.filter((item) => (item.life -= delta * 1.65) > 0);
    for (const [id, value] of this.toolFlips) { const next = value - delta * (this.reducedMotion ? 7 : 2.35); if (next <= 0) this.toolFlips.delete(id); else this.toolFlips.set(id, next); }
    for (const [id, value] of this.toolDrops) { const next = value - delta * (this.reducedMotion ? 8 : 1.8); if (next <= 0) this.toolDrops.delete(id); else this.toolDrops.set(id, next); }
  }

  private registerNewTools(tools: YardTool[]): void {
    const current = new Set(tools.map((tool) => tool.id));
    for (const id of current) if (!this.knownToolIds.has(id)) this.toolDrops.set(id, this.knownToolIds.size === 0 ? .35 : 1);
    this.knownToolIds = current;
  }
}

function drawGround(ctx: CanvasRenderingContext2D, field: Rect, palette: typeof LAYER_PALETTES[number], layerIndex: number, blockIndex: number, time: number, reduced: boolean): void {
  const grass = ctx.createLinearGradient(0, 0, 0, field.h);
  grass.addColorStop(0, lighten(palette.grass, 24)); grass.addColorStop(.62, lighten(palette.grass, 8)); grass.addColorStop(1, palette.grass);
  ctx.fillStyle = grass; ctx.fillRect(0, 0, field.w, field.h);
  ctx.fillStyle = palette.soil;
  organicPatch(ctx, field.w * .035, field.h * .065, field.w * .91, field.h * .86, layerIndex * 11 + blockIndex);
  ctx.strokeStyle = palette.dark; ctx.globalAlpha = .48; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = palette.light; ctx.globalAlpha = .34; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = palette.light; ctx.globalAlpha = .11;
  organicPatch(ctx, field.w * .1, field.h * .12, field.w * .34, field.h * .24, layerIndex * 17 + 3);
  ctx.fillStyle = palette.dark; ctx.globalAlpha = .1;
  organicPatch(ctx, field.w * .56, field.h * .53, field.w * .3, field.h * .24, layerIndex * 23 + 7);
  ctx.globalAlpha = 1;
  const sway = reduced ? 0 : Math.sin(time * 1.3) * 1.2;
  for (let index = 0; index < 104; index += 1) {
    const x = ((index * 83 + layerIndex * 37) % 997) / 997 * field.w, y = ((index * 47 + blockIndex * 71) % 991) / 991 * field.h, nx = x / field.w, ny = y / field.h;
    const inSoil = Math.pow((nx - .49) / .455, 2) + Math.pow((ny - .5) / .415, 2) < 1;
    if (inSoil) {
      ctx.fillStyle = index % 5 === 0 ? palette.light : palette.dark; ctx.globalAlpha = index % 5 === 0 ? .3 : .22;
      ctx.beginPath(); ctx.arc(x, y, 1.2 + index % 3, 0, Math.PI * 2); ctx.fill();
      if (index % 9 === 0) { ctx.strokeStyle = palette.dark; ctx.globalAlpha = .3; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.quadraticCurveTo(x, y + 5, x + 5, y - 1); ctx.stroke(); }
    } else {
      ctx.strokeStyle = "rgba(48,78,42,.42)"; ctx.globalAlpha = .75; ctx.lineWidth = 1.35; ctx.beginPath(); ctx.moveTo(x - 4, y + 4); ctx.quadraticCurveTo(x - 1 + sway, y - 5, x, y + 2); ctx.moveTo(x, y + 2); ctx.quadraticCurveTo(x + 2 + sway, y - 4, x + 5, y + 3); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(47,38,25,.38)"; ctx.lineWidth = 8; ctx.strokeRect(4, 4, field.w - 8, field.h - 8);
  ctx.strokeStyle = "rgba(255,239,191,.18)"; ctx.lineWidth = 2; ctx.strokeRect(9, 9, field.w - 18, field.h - 18);
}

function organicPatch(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, seed: number): void {
  const points: DrillPoint[] = [];
  for (let index = 0; index < 18; index += 1) {
    const angle = index / 18 * Math.PI * 2, wobble = .88 + Math.sin(angle * 3 + seed) * .08 + Math.cos(angle * 5 + seed * .4) * .05;
    const px = x + width / 2 + Math.cos(angle) * width / 2 * wobble, py = y + height / 2 + Math.sin(angle) * height / 2 * wobble;
    points.push({ x: px, y: py });
  }
  const first = points[0], last = points.at(-1)!; ctx.beginPath(); ctx.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
  for (let index = 0; index < points.length; index += 1) { const point = points[index], next = points[(index + 1) % points.length]; ctx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2); }
  ctx.closePath(); ctx.fill();
}

function drawTool(ctx: CanvasRenderingContext2D, field: Rect, tool: YardTool, state: { hovered: boolean; flip: number; drop: number; reduced: boolean }): void {
  const x = field.x + tool.x * field.w, baseY = field.y + tool.y * field.h, dropOffset = state.reduced ? 0 : state.drop * state.drop * 72, phase = 1 - state.flip, flipPulse = state.flip > 0 && !state.reduced ? Math.sin(Math.max(0, phase) * Math.PI) : 0, flipLift = flipPulse * 32, flipAngle = flipPulse * Math.PI * 1.45;
  const y = baseY - dropOffset - flipLift, scale = (state.hovered ? 1.1 : 1) * (state.drop > 0 ? .9 + (1 - state.drop) * .1 : 1) * (1 + flipPulse * .16);
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.rotate(tool.angle + flipAngle);
  ctx.globalAlpha = Math.max(.28, 1 - state.drop * .35);
  ctx.fillStyle = "rgba(39,28,18,.28)"; ctx.beginPath(); ctx.ellipse(5, 21 + dropOffset, 18, 7, -.25, 0, Math.PI * 2); ctx.fill();
  if (state.hovered) { ctx.strokeStyle = "rgba(255,236,164,.9)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 29, 0, Math.PI * 2); ctx.stroke(); }
  drawToolShape(ctx, tool.kind);
  ctx.restore();
}

function drawToolShape(ctx: CanvasRenderingContext2D, kind: ToolId): void {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const wood = "#a96e3f", woodLight = "#d69a58", metal = "#d9d5c5", metalDark = "#565b58", outline = "#29261f";
  const handle = (fromY: number, toY: number, width = 7) => { ctx.strokeStyle = outline; ctx.lineWidth = width + 4; ctx.beginPath(); ctx.moveTo(0, fromY); ctx.lineTo(0, toY); ctx.stroke(); ctx.strokeStyle = wood; ctx.lineWidth = width; ctx.stroke(); ctx.strokeStyle = woodLight; ctx.lineWidth = 1.5; ctx.stroke(); };
  if (kind === "striker") {
    ctx.strokeStyle = outline; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(0, 10); ctx.stroke(); ctx.strokeStyle = metal; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.fillStyle = metal; ctx.strokeStyle = outline; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 18, 8, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); return;
  }
  if (kind === "resonator" || kind === "breaker") {
    handle(-27, 8, kind === "breaker" ? 8 : 7);
    ctx.strokeStyle = outline; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-8, -27); ctx.quadraticCurveTo(0, -35, 8, -27); ctx.stroke();
    ctx.fillStyle = kind === "breaker" ? "#87918d" : metal; ctx.strokeStyle = outline; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-10, 7); ctx.lineTo(10, 7); ctx.lineTo(8, 23); ctx.quadraticCurveTo(0, 31, -8, 23); ctx.closePath(); ctx.fill(); ctx.stroke(); return;
  }
  if (kind === "scanner") {
    handle(-18, 24, 6); ctx.strokeStyle = outline; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-17, -17); ctx.quadraticCurveTo(0, -27, 18, -16); ctx.stroke(); ctx.strokeStyle = metal; ctx.lineWidth = 4; ctx.stroke(); return;
  }
  if (kind === "capacitor") {
    handle(-27, 20, 6); ctx.strokeStyle = outline; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-15, 18); ctx.lineTo(15, 18); ctx.stroke(); ctx.strokeStyle = metal; ctx.lineWidth = 3; ctx.stroke();
    for (let tine = -12; tine <= 12; tine += 6) { ctx.strokeStyle = outline; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(tine, 18); ctx.lineTo(tine, 28); ctx.stroke(); ctx.strokeStyle = metal; ctx.lineWidth = 2; ctx.stroke(); } return;
  }
  ctx.fillStyle = "#d88b45"; ctx.strokeStyle = outline; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(-15, -14, 30, 26, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = metalDark; ctx.fillRect(-7, -7, 14, 12); ctx.strokeStyle = outline; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, 30); ctx.stroke(); ctx.strokeStyle = metal; ctx.lineWidth = 2; ctx.stroke();
}

function getWorkerPoses(state: GameState, tools: YardTool[], time: number, reduced: boolean): WorkerPose[] {
  if (tools.length === 0) return [];
  const workers: WorkerPose[] = [], count = Math.min(12, state.workers.crawler), cycle = Math.max(1.25, 2.7 - state.skills.crew * .08 - state.workers.engineer * .025);
  for (let index = 0; index < count; index += 1) {
    const absolute = time / cycle + index * .37, turn = Math.floor(absolute), progress = fract(absolute), target = tools[(turn * 3 + index * 5) % tools.length];
    const home = { x: .06 + fract(index * .41) * .88, y: index % 2 === 0 ? .08 : .92 }, arriving = smoothstep(.08, .55, progress), leaving = smoothstep(.78, .98, progress), travel = arriving * (1 - leaving), x = home.x + (target.x - home.x) * travel, y = home.y + (target.y - home.y) * travel;
    const striking = progress >= .55 && progress < .78 ? (reduced ? .2 : Math.sin((progress - .55) / .23 * Math.PI)) : 0;
    workers.push({ x, y, target, striking, facing: target.x >= x ? 1 : -1 });
  }
  return workers;
}

function drawCrew(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, workers: WorkerPose[], time: number, reduced: boolean): void {
  for (const [index, worker] of workers.entries()) drawWorker(ctx, field.x + worker.x * field.w, field.y + worker.y * field.h, worker.facing, time + index, worker.striking, reduced);
  for (let index = 0; index < Math.min(6, state.workers.hauler); index += 1) { const t = fract(time * .065 + index / 6), x = field.x + (t * 1.18 - .09) * field.w, y = field.y + field.h - 38 - index % 2 * 20; drawHauler(ctx, x, y, index, time, reduced); }
  for (let index = 0; index < Math.min(4, state.workers.surveyor); index += 1) { const x = field.x + field.w - 64 - index * 42, y = field.y + 72 + index % 2 * 26; drawSurveyor(ctx, x, y, time + index, reduced); }
  for (let index = 0; index < Math.min(3, state.workers.engineer); index += 1) drawForeman(ctx, field.x + field.w * .47 + index * 42, field.y + 58, time + index, reduced);
  for (let index = 0; index < Math.min(3, state.workers.archivist); index += 1) drawArchivist(ctx, field.x + field.w - 54 - index * 46, field.y + field.h - 62, time + index, reduced);
}

function drawWorker(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, time: number, striking: number, reduced: boolean, coat = "#e7b95d"): void {
  const bob = reduced ? 0 : Math.sin(time * 8) * (striking > 0 ? 3 : 2), lean = striking * .27 * facing;
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(facing, 1); ctx.rotate(lean);
  ctx.fillStyle = "rgba(40,29,20,.28)"; ctx.beginPath(); ctx.ellipse(0, 14, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = coat; ctx.strokeStyle = "#2a261f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-11, -8, 22, 24, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#f0d3a0"; ctx.beginPath(); ctx.arc(0, -10, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#567654"; ctx.beginPath(); ctx.moveTo(-11, -12); ctx.quadraticCurveTo(0, -23, 12, -12); ctx.lineTo(10, -8); ctx.lineTo(-10, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#29261f"; ctx.fillRect(3, -12, 2, 2); ctx.strokeStyle = "#2a261f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(9, 2); ctx.lineTo(15 + striking * 15, 8 + striking * 5); ctx.stroke(); ctx.restore();
}

function drawHauler(ctx: CanvasRenderingContext2D, x: number, y: number, index: number, time: number, reduced: boolean): void {
  const step = reduced ? 0 : Math.sin(time * 9 + index) * 2; drawWorker(ctx, x - 27, y - 5 + step, 1, time + index, 0, reduced, "#7fa35f"); drawCart(ctx, x, y, index);
}

function drawSurveyor(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reduced: boolean): void {
  const sweep = reduced ? 0 : Math.sin(time * 3.2) * 7; drawWorker(ctx, x - 18, y, 1, time, 0, reduced, "#6e9b94");
  ctx.save(); ctx.translate(x + 9, y + 4); ctx.strokeStyle = "#29261f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(9 + sweep, 8); ctx.stroke(); ctx.strokeStyle = "#f1d274"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(12 + sweep, 10, 9, 0, Math.PI * 2); ctx.stroke(); if (!reduced) { ctx.globalAlpha = .2; ctx.beginPath(); ctx.arc(12 + sweep, 10, 15 + Math.sin(time * 5) * 3, 0, Math.PI * 2); ctx.stroke(); } ctx.restore(); drawSurveyFlag(ctx, x + 30, y - 3, time);
}

function drawForeman(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reduced: boolean): void {
  const point = reduced ? 0 : (Math.sin(time * 3) + 1) * .5; drawWorker(ctx, x, y, 1, time, point * .35, reduced, "#de8a4f"); ctx.save(); ctx.translate(x + 18, y - 1); ctx.rotate(-.16); ctx.fillStyle = "#d8c99e"; ctx.strokeStyle = "#29261f"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(-6, -10, 15, 21, 3); ctx.fill(); ctx.stroke(); ctx.strokeStyle = "#7b5636"; ctx.lineWidth = 1.5; for (let line = -4; line <= 5; line += 5) { ctx.beginPath(); ctx.moveTo(-2, line); ctx.lineTo(6, line); ctx.stroke(); } ctx.restore();
}

function drawArchivist(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reduced: boolean): void {
  drawWorker(ctx, x, y, -1, time, 0, reduced, "#b88961"); const lift = reduced ? 0 : Math.max(0, Math.sin(time * 2.6)) * 4; ctx.save(); ctx.translate(x - 27, y + 8 - lift); for (let index = 0; index < 2; index += 1) { ctx.fillStyle = index ? "#875739" : "#9b6842"; ctx.strokeStyle = "#29261f"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(-16 + index * 14, -8 - index * 10, 24, 18, 3); ctx.fill(); ctx.stroke(); ctx.strokeStyle = "#d8b66a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-12 + index * 14, -2 - index * 10); ctx.lineTo(4 + index * 14, -2 - index * 10); ctx.stroke(); } ctx.restore();
}

function drawCart(ctx: CanvasRenderingContext2D, x: number, y: number, index: number): void {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = "rgba(38,27,18,.25)"; ctx.beginPath(); ctx.ellipse(0, 14, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = index % 2 ? "#a6673d" : "#86533b"; ctx.strokeStyle = "#2b2720"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-17, -7); ctx.lineTo(15, -7); ctx.lineTo(11, 9); ctx.lineTo(-12, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#b77f48"; for (const dirt of [-10, -2, 7]) { ctx.beginPath(); ctx.arc(dirt, -8 - Math.abs(dirt) * .08, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = "#3c3b32"; for (const wheel of [-9, 8]) { ctx.beginPath(); ctx.arc(wheel, 12, 5, 0, Math.PI * 2); ctx.fill(); } ctx.restore();
}

function drawSurveyFlag(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void { ctx.save(); ctx.translate(x, y); ctx.strokeStyle = "#47392b"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, 18); ctx.stroke(); ctx.fillStyle = Math.sin(time * 3) > 0 ? "#f0c66a" : "#d77b4f"; ctx.beginPath(); ctx.moveTo(1, -17); ctx.lineTo(17, -10); ctx.lineTo(1, -4); ctx.closePath(); ctx.fill(); ctx.restore(); }

function drawCache(ctx: CanvasRenderingContext2D, field: Rect, count: number, time: number, reduced: boolean): void {
  if (count <= 0) return;
  const x = field.x + field.w * .68, y = field.y + field.h * .24, lift = reduced ? 0 : Math.sin(time * 2.5) * 2;
  ctx.save(); ctx.translate(x, y + lift); ctx.fillStyle = "rgba(45,31,18,.28)"; ctx.beginPath(); ctx.ellipse(0, 23, 29, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#9e5e37"; ctx.strokeStyle = "#2a251f"; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(-27, -11, 54, 34, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#d9ac5f"; ctx.fillRect(-3, -10, 6, 34); ctx.strokeRect(-3, -10, 6, 34); ctx.fillStyle = "#f7df8e"; ctx.font = "700 12px system-ui"; ctx.textAlign = "center"; ctx.fillText(`×${count}`, 0, 10); ctx.restore();
}

function getVeins(state: GameState): DrillPoint[] {
  const seed = (state.layerIndex + 1) * 97 + (state.blockIndex + 3) * 53, layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)], count = state.blockIndex === layer.blocks - 1 ? 5 : 3;
  return Array.from({ length: count }, (_, index) => ({ x: .14 + (((seed + index * 71) % 100) / 100) * .72, y: .16 + (((seed * 3 + index * 43) % 100) / 100) * .68 }));
}

function drawVeins(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, time: number, reduced: boolean): void {
  const accent = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)].accent, pulse = reduced ? 0 : Math.sin(time * 5) * 2;
  for (const vein of getVeins(state)) { const x = field.x + vein.x * field.w, y = field.y + vein.y * field.h; ctx.fillStyle = accent; ctx.globalAlpha = .38; ctx.beginPath(); ctx.arc(x, y, 7 + pulse, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = "#fff0a0"; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill(); }
}

function drawImpactMarks(ctx: CanvasRenderingContext2D, field: Rect, marks: Array<DrillPoint & { precision: boolean }>): void {
  for (const [index, mark] of marks.entries()) { const x = field.x + mark.x * field.w, y = field.y + mark.y * field.h, age = index / Math.max(1, marks.length), radius = 5 + index % 4 * 2; ctx.globalAlpha = .22 + age * .5; ctx.fillStyle = "#3f2b1f"; ctx.beginPath(); ctx.ellipse(x, y, radius * 1.5, radius, index * .31, 0, Math.PI * 2); ctx.fill(); if (mark.precision) { ctx.strokeStyle = "#ffe78d"; ctx.lineWidth = 2; ctx.stroke(); } } ctx.globalAlpha = 1;
}

function drawTreasureDrops(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, time: number): void {
  const items = TREASURES.filter((item) => state.inventory[item.id] > 0).slice(0, 8);
  items.forEach((item, index) => { const x = field.x + (.12 + fract(index * .283) * .72) * field.w, y = field.y + (.22 + fract(index * .417) * .58) * field.h, radius = 5 + (Math.sin(time * 5 + index) + 1) * 1.2; ctx.save(); ctx.shadowColor = item.color; ctx.shadowBlur = 12; ctx.fillStyle = item.color; ctx.strokeStyle = "#33291f"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - radius); ctx.lineTo(x + radius, y); ctx.lineTo(x, y + radius); ctx.lineTo(x - radius, y); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); });
}

function drawFloatingText(ctx: CanvasRenderingContext2D, field: Rect, items: FloatingDirt[]): void {
  ctx.save(); ctx.textAlign = "center"; ctx.font = "800 17px ui-rounded, system-ui";
  for (const item of items) { const x = field.x + item.x * field.w, y = field.y + (item.y - (1 - item.life) * .09) * field.h; ctx.globalAlpha = Math.max(0, item.life); ctx.lineWidth = 4; ctx.strokeStyle = "rgba(48,34,22,.62)"; ctx.strokeText(`+${item.value}`, x, y); ctx.fillStyle = item.precision ? "#fff0a0" : "#fff3cb"; ctx.fillText(`+${item.value}`, x, y); }
  ctx.restore();
}

function drawBossCore(ctx: CanvasRenderingContext2D, field: Rect, accent: string, time: number, reduced: boolean): void {
  const x = field.x + field.w / 2, y = field.y + field.h / 2, radius = 54 + (reduced ? 0 : Math.sin(time * 3) * 6); ctx.save(); ctx.translate(x, y); ctx.strokeStyle = "#33281f"; ctx.lineWidth = 7; ctx.fillStyle = accent; ctx.beginPath();
  for (let index = 0; index < 7; index += 1) { const angle = Math.PI * 2 / 7 * index - Math.PI / 2, px = Math.cos(angle) * radius, py = Math.sin(angle) * radius; if (!index) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#2a201b"; ctx.font = "800 13px system-ui"; ctx.textAlign = "center"; ctx.fillText("断层核心", 0, 5); ctx.restore();
}

function drawEventAtmosphere(ctx: CanvasRenderingContext2D, field: Rect, event: string | null, time: number, reduced: boolean): void {
  if (!event) return; const pulse = reduced ? .08 : .08 + (Math.sin(time * 4) + 1) * .025; ctx.fillStyle = event === "热脉喷涌" ? `rgba(255,95,35,${pulse})` : event === "磁暴前兆" ? `rgba(62,190,180,${pulse})` : event === "重力潮汐" ? `rgba(96,102,200,${pulse})` : `rgba(244,203,118,${pulse})`; ctx.fillRect(field.x, field.y, field.w, field.h);
}

function drawDepthRibbon(ctx: CanvasRenderingContext2D, field: Rect, layer: typeof LAYERS[number], state: GameState, maxHealth: number, depth: number, boss: boolean): void {
  const width = Math.min(370, field.w - 36), x = 18, y = field.h - 42, health = state.awaitingDescent ? 0 : Math.max(0, Math.min(1, state.blockHealth / Math.max(1, maxHealth)));
  ctx.fillStyle = "rgba(48,37,25,.78)"; ctx.beginPath(); ctx.roundRect(x, y, width, 27, 7); ctx.fill();
  ctx.fillStyle = "rgba(255,241,194,.18)"; ctx.fillRect(x + 8, y + 19, width - 16, 3); ctx.fillStyle = boss ? "#e17b52" : "#f0c76c"; ctx.fillRect(x + 8, y + 19, (width - 16) * (1 - health), 3);
  ctx.fillStyle = "#fff0c6"; ctx.font = "700 11px system-ui"; ctx.fillText(`${layer.name} · ${depth.toLocaleString("zh-CN")} KM`, x + 10, y + 14);
}

function drawPointer(ctx: CanvasRenderingContext2D, field: Rect, point: DrillPoint, tool: YardTool | undefined, time: number): void {
  const x = field.x + point.x * field.w, y = field.y + point.y * field.h, bob = Math.sin(time * 8) * 1.5; ctx.save(); ctx.translate(x + 7, y + 7 + bob);
  ctx.fillStyle = tool ? "#fff0bf" : "rgba(255,245,218,.82)"; ctx.strokeStyle = "#352c24"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(-5, -13, 11, 19, 5); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(5, -5); ctx.quadraticCurveTo(15, -5, 12, 4); ctx.lineTo(5, 11); ctx.lineTo(-4, 6); ctx.fill(); ctx.stroke();
  if (tool) { ctx.font = "700 11px system-ui"; ctx.textAlign = "left"; const label = `${toolName(tool.kind)} · 掠过翻土`; const measure = ctx.measureText(label).width; ctx.fillStyle = "rgba(49,37,25,.9)"; ctx.beginPath(); ctx.roundRect(18, -15, measure + 18, 26, 7); ctx.fill(); ctx.fillStyle = "#fff0c8"; ctx.fillText(label, 27, 3); }
  ctx.restore();
}

function smoothstep(edge0: number, edge1: number, value: number): number { const x = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0))); return x * x * (3 - 2 * x); }
function fract(value: number): number { return value - Math.floor(value); }
function lighten(hex: string, amount: number): string { const value = Number.parseInt(hex.slice(1), 16), r = Math.min(255, (value >> 16) + amount), g = Math.min(255, ((value >> 8) & 255) + amount), b = Math.min(255, (value & 255) + amount); return `rgb(${r} ${g} ${b})`; }
