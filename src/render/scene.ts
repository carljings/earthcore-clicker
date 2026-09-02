import { LAYERS, TREASURES } from "../game/content";
import { blockHealth, getStats } from "../game/math";
import type { DrillPoint, GameState, ToolId } from "../game/types";
import { ParticleField } from "./particles";
import { hitTestYardTool, layoutYardTools, resolveDigTarget as resolveYardDigTarget, shouldTriggerHoverDig, toolName, type YardTool } from "./tool-yard";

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
interface ImpactPulse extends DrillPoint { age: number; burst: boolean; marked: boolean; precision: boolean; color: string; secondaryColor: string; }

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
  private impactPulses: ImpactPulse[] = [];
  private floatingText: FloatingDirt[] = [];
  private faceKey = "";
  private aimPoint?: DrillPoint;
  private hoveredToolId?: string;
  private readonly hoverTriggeredAt = new Map<string, number>();
  private readonly toolSwings = new Map<string, number>();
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

  resolveDigTarget(point?: DrillPoint): DrillPoint | undefined {
    return resolveYardDigTarget(layoutYardTools(this.state.tools), point, this.canvasAspect());
  }

  setAim(point?: DrillPoint, now = performance.now()): DrillPoint | undefined {
    this.aimPoint = point;
    if (!point) { this.hoveredToolId = undefined; return; }
    const previousToolId = this.hoveredToolId, tool = hitTestYardTool(layoutYardTools(this.state.tools), point, this.canvasAspect());
    this.hoveredToolId = tool?.id;
    const lastTriggeredAt = tool ? this.hoverTriggeredAt.get(tool.id) : undefined;
    if (!shouldTriggerHoverDig(previousToolId, tool, lastTriggeredAt, now)) return;
    this.hoverTriggeredAt.set(tool!.id, now); return { x: tool!.x, y: tool!.y };
  }

  hit(point: DrillPoint): { precision: boolean; multiplier: number; point: DrillPoint; tool?: ToolId; impactDelayMs: number } {
    const layer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)], key = `${this.state.layerIndex}:${this.state.blockIndex}`;
    if (key !== this.faceKey) { this.faceKey = key; this.impactMarks = []; }
    const tools = layoutYardTools(this.state.tools), tool = hitTestYardTool(tools, point, this.canvasAspect());
    const impact = tool ? { x: tool.x, y: tool.y } : point;
    const precision = getVeins(this.state).some((vein) => Math.hypot(vein.x - impact.x, vein.y - impact.y) < .075);
    const multiplier = tool?.power ?? 1;
    if (tool) this.toolSwings.set(tool.id, 0);
    this.floatingText.push({ ...impact, value: Math.max(1, Math.round(getStats(this.state).dirtMultiplier * multiplier * (precision ? 1.45 : 1))), life: 1, precision });
    this.impactPulses.push({ ...impact, age: 0, burst: this.reducedMotion, marked: false, precision, color: layer.accent, secondaryColor: precision ? "#fff1a8" : layer.color });
    if (this.impactPulses.length > 16) this.impactPulses.shift();
    return { precision, multiplier, point: impact, tool: tool?.kind, impactDelayMs: this.reducedMotion ? 0 : 210 };
  }

  draw(delta: number): void {
    const rect = this.canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1, width = Math.max(1, Math.floor(rect.width * ratio)), height = Math.max(1, Math.floor(rect.height * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    const ctx = this.context, w = rect.width, h = rect.height, field = { x: 0, y: 0, w, h }, layer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)], stats = getStats(this.state), palette = LAYER_PALETTES[Math.min(this.state.layerIndex, LAYER_PALETTES.length - 1)];
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.time += delta;
    this.updateTransient(delta);
    ctx.clearRect(0, 0, w, h);
    drawGround(ctx, field, palette, this.state, this.time, this.reducedMotion);
    drawEventAtmosphere(ctx, field, this.state.activeEvent, this.time, this.reducedMotion);
    drawImpactMarks(ctx, field, this.impactMarks);
    drawImpactPulses(ctx, field, this.impactPulses, this.reducedMotion);
    drawVeins(ctx, field, this.state, this.time, this.reducedMotion);

    const tools = layoutYardTools(this.state.tools);
    this.registerNewTools(tools);
    const workerPoses = getWorkerPoses(this.state, tools, this.time, this.reducedMotion), badgerPoses = getBadgerPoses(this.state, tools, this.time, this.reducedMotion), workerStrikes = new Map<string, number>();
    for (const pose of [...workerPoses, ...badgerPoses]) if (pose.striking > 0) workerStrikes.set(pose.target.id, Math.max(workerStrikes.get(pose.target.id) ?? 0, pose.striking));
    for (const tool of [...tools].sort((a, b) => a.y - b.y)) drawTool(ctx, field, tool, {
      hovered: tool.id === this.hoveredToolId,
      manualProgress: this.toolSwings.get(tool.id),
      workerStrike: workerStrikes.get(tool.id) ?? 0,
      drop: this.toolDrops.get(tool.id) ?? 0,
      reduced: this.reducedMotion
    });
    drawCrew(ctx, field, this.state, workerPoses, badgerPoses, this.time, this.reducedMotion);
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
    this.particles.update(delta);
    this.floatingText = this.floatingText.filter((item) => (item.life -= delta * 1.65) > 0);
    for (const pulse of this.impactPulses) {
      pulse.age += delta; const impactMoment = this.reducedMotion ? 0 : .21;
      if (!pulse.marked && pulse.age >= impactMoment) { this.impactMarks.push({ x: pulse.x, y: pulse.y, precision: pulse.precision }); if (this.impactMarks.length > 48) this.impactMarks.shift(); pulse.marked = true; }
      if (!pulse.burst && pulse.age >= impactMoment) { this.particles.burst(pulse.x * this.canvas.clientWidth, pulse.y * this.canvas.clientHeight, pulse.color, pulse.secondaryColor); pulse.burst = true; }
    }
    this.impactPulses = this.impactPulses.filter((pulse) => pulse.age < (this.reducedMotion ? .4 : .62));
    for (const [id, value] of this.toolSwings) { const next = value + delta / (this.reducedMotion ? .08 : .34); if (next >= 1) this.toolSwings.delete(id); else this.toolSwings.set(id, next); }
    for (const [id, value] of this.toolDrops) { const next = value - delta * (this.reducedMotion ? 8 : 1.8); if (next <= 0) this.toolDrops.delete(id); else this.toolDrops.set(id, next); }
  }

  private registerNewTools(tools: YardTool[]): void {
    const current = new Set(tools.map((tool) => tool.id));
    for (const id of current) if (!this.knownToolIds.has(id)) this.toolDrops.set(id, this.knownToolIds.size === 0 ? .35 : 1);
    this.knownToolIds = current;
  }
}

type GroundMaterial = "grass" | "dirt" | "brick";

interface GroundTile { index: number; column: number; row: number; order: number; }

export function groundTileMaterial(campaignProgress: number, tileOrder: number, tileCount: number): GroundMaterial {
  const threshold = (tileOrder + 1) / Math.max(1, tileCount), dirtProgress = smoothstep(.08, .78, campaignProgress);
  if (dirtProgress < threshold) return "grass";
  return smoothstep(.48, .98, campaignProgress) >= threshold ? "brick" : "dirt";
}

function drawGround(ctx: CanvasRenderingContext2D, field: Rect, palette: typeof LAYER_PALETTES[number], state: GameState, time: number, reduced: boolean): void {
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)], maxHealth = blockHealth(layer, state.blockIndex), blockProgress = 1 - Math.min(1, state.blockHealth / Math.max(1, maxHealth));
  const layerProgress = state.awaitingDescent ? 1 : Math.min(1, (state.blockIndex + blockProgress) / layer.blocks), campaignProgress = state.layerIndex >= LAYERS.length ? 1 : (state.layerIndex + layerProgress) / LAYERS.length;
  drawGrassBackdrop(ctx, field, time, reduced);

  const cell = Math.max(44, Math.min(64, Math.round(field.w / 14))), columns = Math.max(5, Math.floor((field.w - 32) / cell)), rows = Math.max(5, Math.floor((field.h - 36) / cell));
  const gridWidth = columns * cell, gridHeight = rows * cell, startX = (field.w - gridWidth) / 2, startY = (field.h - gridHeight) / 2, centerX = (columns - 1) / 2, centerY = (rows - 1) / 2;
  const tiles: GroundTile[] = Array.from({ length: columns * rows }, (_, index) => {
    const column = index % columns, row = Math.floor(index / columns), radius = Math.max(Math.abs(column - centerX) / Math.max(1, centerX), Math.abs(row - centerY) / Math.max(1, centerY));
    return { index, column, row, order: radius + tileNoise(index, columns * 17 + rows) * .17 };
  }).sort((a, b) => a.order - b.order || a.index - b.index).map((tile, order) => ({ ...tile, order }));
  const dirtExact = smoothstep(.08, .78, campaignProgress) * tiles.length, brickExact = smoothstep(.48, .98, campaignProgress) * tiles.length, dirtCount = Math.floor(dirtExact), brickCount = Math.floor(brickExact);
  for (const tile of tiles) {
    const material = groundTileMaterial(campaignProgress, tile.order, tiles.length); if (material === "grass") continue;
    const activeStrength = Math.max(tile.order === dirtCount - 1 && dirtCount > 0 ? 1 - fract(dirtExact) : 0, tile.order === brickCount - 1 && brickCount > 0 ? 1 - fract(brickExact) : 0);
    drawGroundTile(ctx, startX + tile.column * cell, startY + tile.row * cell, cell, material, palette, state.layerIndex, tile.index, activeStrength, reduced);
  }
  drawSurfaceGrain(ctx, field);
  ctx.strokeStyle = "rgba(40,33,25,.46)"; ctx.lineWidth = 6; ctx.strokeRect(3, 3, field.w - 6, field.h - 6);
  ctx.strokeStyle = "rgba(255,242,200,.16)"; ctx.lineWidth = 1.5; ctx.strokeRect(8, 8, field.w - 16, field.h - 16);
}

function drawGrassBackdrop(ctx: CanvasRenderingContext2D, field: Rect, time: number, reduced: boolean): void {
  ctx.fillStyle = "#78aa62"; ctx.fillRect(0, 0, field.w, field.h);
  drawOrganicPatch(ctx, field.w * .06, field.h * .05, field.w * .58, field.h * .48, "rgba(91,145,78,.34)", 3);
  drawOrganicPatch(ctx, field.w * .42, field.h * .34, field.w * .56, field.h * .54, "rgba(139,183,104,.25)", 11);
  drawOrganicPatch(ctx, field.w * .12, field.h * .62, field.w * .42, field.h * .32, "rgba(80,132,72,.22)", 19);
  const sway = reduced ? 0 : Math.sin(time * 1.7) * 1.1;
  ctx.strokeStyle = "rgba(47,99,48,.46)"; ctx.lineWidth = 1.25;
  for (let index = 0; index < 84; index += 1) {
    const x = fract((index + 1) * .61803398875) * field.w, y = fract((index + 1) * .41421356237) * field.h;
    ctx.beginPath(); ctx.moveTo(x - 4, y + 3); ctx.quadraticCurveTo(x - 1 + sway, y - 4, x, y + 2); ctx.moveTo(x, y + 2); ctx.quadraticCurveTo(x + 2 + sway, y - 5, x + 5, y + 3); ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,238,153,.58)";
  for (let index = 0; index < 12; index += 1) { const x = fract((index + 4) * .754877666) * field.w, y = fract((index + 2) * .569840291) * field.h; ctx.beginPath(); ctx.arc(x, y, 1.5 + index % 2, 0, Math.PI * 2); ctx.fill(); }
}

function drawOrganicPatch(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string, seed: number): void {
  const points: DrillPoint[] = [];
  for (let index = 0; index < 18; index += 1) { const angle = index / 18 * Math.PI * 2, wobble = .88 + Math.sin(angle * 3 + seed) * .08 + Math.cos(angle * 5 + seed * .4) * .05; points.push({ x: x + width / 2 + Math.cos(angle) * width / 2 * wobble, y: y + height / 2 + Math.sin(angle) * height / 2 * wobble }); }
  const first = points[0], last = points.at(-1)!; ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
  for (let index = 0; index < points.length; index += 1) { const point = points[index], next = points[(index + 1) % points.length]; ctx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2); } ctx.closePath(); ctx.fill();
}

function drawGroundTile(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, material: Exclude<GroundMaterial, "grass">, palette: typeof LAYER_PALETTES[number], layerIndex: number, seed: number, activeStrength: number, reduced: boolean): void {
  const px = x, py = y, side = size, variation = tileNoise(seed, layerIndex + 3);
  ctx.save(); ctx.beginPath(); ctx.rect(px, py, side, side); ctx.clip();
  if (material === "dirt") {
    ctx.fillStyle = variation > .72 ? lighten(palette.soil, 7) : variation < .18 ? lighten(palette.soil, -5) : palette.soil; ctx.fillRect(px, py, side, side);
    ctx.fillStyle = "rgba(255,229,174,.09)"; ctx.fillRect(px, py, side, 3);
    ctx.fillStyle = seed % 3 === 0 ? palette.light : palette.dark; ctx.globalAlpha = .3;
    for (let pebble = 0; pebble < 3; pebble += 1) { const tx = px + 8 + fract(seed * .51 + pebble * .28) * Math.max(8, side - 16), ty = py + 9 + fract(seed * .23 + pebble * .41) * Math.max(8, side - 18); ctx.beginPath(); ctx.ellipse(tx, ty, 2 + pebble % 2, 1.4, seed, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.strokeStyle = "rgba(77,48,32,.32)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px + side * .18, py + side * .7); ctx.quadraticCurveTo(px + side * .45, py + side * .58, px + side * .74, py + side * .72); ctx.stroke();
  } else {
    const swatches = ["#c1814c", "#d09b58", "#a86146", "#786474", "#747b73", "#9a6d4e"], brick = swatches[Math.floor(tileNoise(seed, layerIndex * 19 + 11) * swatches.length)];
    ctx.fillStyle = lighten(brick, -11); ctx.fillRect(px, py, side, side);
    if (variation < .78) {
      const brickHeight = side / 3;
      for (let row = 0; row < 3; row += 1) { const offset = row % 2 ? -side * .25 : 0; for (let column = -1; column < 3; column += 1) { const bx = px + offset + column * side * .5 + 1, by = py + row * brickHeight + 1; ctx.fillStyle = brick; ctx.fillRect(bx, by, side * .5 - 2, brickHeight - 2); ctx.fillStyle = "rgba(255,232,185,.1)"; ctx.fillRect(bx, by, side * .5 - 2, 2); } }
    } else {
      ctx.fillStyle = brick; ctx.fillRect(px + 2, py + 2, side * .58 - 3, side * .46 - 3); ctx.fillRect(px + side * .6, py + 2, side * .4 - 2, side * .46 - 3); ctx.fillRect(px + 2, py + side * .49, side * .38 - 3, side * .51 - 2); ctx.fillRect(px + side * .42, py + side * .49, side * .58 - 2, side * .51 - 2);
    }
    if (seed % 3 === 0) { ctx.strokeStyle = "rgba(50,37,32,.42)"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(px + side * .62, py + side * .14); ctx.lineTo(px + side * .52, py + side * .42); ctx.lineTo(px + side * .68, py + side * .63); ctx.stroke(); }
  }
  if (activeStrength > 0) { ctx.fillStyle = `rgba(255,226,133,${activeStrength * (reduced ? .07 : .16)})`; ctx.fillRect(px, py, side, side); }
  ctx.restore();
  ctx.strokeStyle = "rgba(58,40,29,.18)"; ctx.lineWidth = .75; ctx.strokeRect(px + .5, py + .5, side - 1, side - 1);
}

function drawSurfaceGrain(ctx: CanvasRenderingContext2D, field: Rect): void {
  ctx.fillStyle = "rgba(40,55,32,.026)";
  for (let y = field.y + 2; y < field.y + field.h; y += 4) ctx.fillRect(field.x, y, field.w, 1);
}

export function toolMotionAt(manualProgress?: number, workerStrike = 0, reduced = false): { rotation: number; lift: number; scale: number } {
  if (reduced) return { rotation: 0, lift: 0, scale: 1 };
  if (manualProgress === undefined) { const strike = Math.max(0, Math.min(1, workerStrike)); return { rotation: strike * .72, lift: strike * 13, scale: 1 + strike * .07 }; }
  const progress = Math.max(0, Math.min(1, manualProgress)); if (progress >= 1) return { rotation: 0, lift: 0, scale: 1 };
  if (progress < .14) { const windup = smoothstep(0, .14, progress); return { rotation: -.28 * windup, lift: -3 * windup, scale: 1 - windup * .035 }; }
  if (progress < .68) { const swing = smoothstep(.14, .68, progress), arch = Math.sin(swing * Math.PI); return { rotation: -.28 + swing * (Math.PI * 2 + .28), lift: arch * 34, scale: 1 + arch * .15 }; }
  const settle = smoothstep(.68, 1, progress), rebound = Math.sin(settle * Math.PI); return { rotation: Math.PI * 2 + rebound * .1, lift: rebound * 8, scale: 1 + rebound * .05 };
}

function drawTool(ctx: CanvasRenderingContext2D, field: Rect, tool: YardTool, state: { hovered: boolean; manualProgress?: number; workerStrike: number; drop: number; reduced: boolean }): void {
  const x = field.x + tool.x * field.w, baseY = field.y + tool.y * field.h, dropOffset = state.reduced ? 0 : state.drop * state.drop * 72, motion = toolMotionAt(state.manualProgress, state.workerStrike, state.reduced), y = baseY - dropOffset - motion.lift;
  const scale = (state.hovered ? 1.1 : 1) * (state.drop > 0 ? .9 + (1 - state.drop) * .1 : 1) * motion.scale;
  ctx.save(); ctx.translate(x, baseY + 21); ctx.scale(Math.max(.58, 1 - motion.lift / 72), Math.max(.72, 1 - motion.lift / 110)); ctx.globalAlpha = Math.max(.08, .28 - motion.lift / 170); ctx.fillStyle = "#271d16"; ctx.beginPath(); ctx.ellipse(5, 0, 18, 7, -.25, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.rotate(tool.angle + motion.rotation);
  ctx.globalAlpha = Math.max(.28, 1 - state.drop * .35);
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

function getBadgerPoses(state: GameState, tools: YardTool[], time: number, reduced: boolean): WorkerPose[] {
  if (tools.length === 0) return [];
  const badgers: WorkerPose[] = [], count = Math.min(6, state.workers.badger), cycle = Math.max(1.05, 2.15 - state.skills.crew * .055 - state.workers.engineer * .018);
  for (let index = 0; index < count; index += 1) {
    const absolute = time / cycle + index * .43, turn = Math.floor(absolute), progress = fract(absolute), target = tools[(turn * 5 + index * 7 + 1) % tools.length];
    const home = { x: index % 2 === 0 ? .035 : .965, y: .18 + fract(index * .37) * .64 }, arriving = smoothstep(.05, .48, progress), leaving = smoothstep(.82, .98, progress), travel = arriving * (1 - leaving);
    const x = home.x + (target.x - home.x) * travel, y = home.y + (target.y - home.y) * travel, striking = progress >= .48 && progress < .82 ? (reduced ? .2 : Math.sin((progress - .48) / .34 * Math.PI * 2) * .5 + .5) : 0;
    badgers.push({ x, y, target, striking, facing: target.x >= x ? 1 : -1 });
  }
  return badgers;
}

function drawCrew(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, workers: WorkerPose[], badgers: WorkerPose[], time: number, reduced: boolean): void {
  for (const [index, worker] of workers.entries()) drawWorker(ctx, field.x + worker.x * field.w, field.y + worker.y * field.h, worker.facing, time + index, worker.striking, reduced);
  for (const [index, badger] of badgers.entries()) drawBadger(ctx, field.x + badger.x * field.w, field.y + badger.y * field.h, badger.facing, time + index, badger.striking, reduced);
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

function drawBadger(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, time: number, striking: number, reduced: boolean): void {
  const hop = reduced ? 0 : Math.sin(time * 10) * (1.5 + striking * 2), lunge = striking * 7;
  ctx.save(); ctx.translate(x + facing * lunge, y + hop); ctx.scale(facing, 1);
  ctx.fillStyle = "rgba(40,29,20,.28)"; ctx.beginPath(); ctx.ellipse(-3, 14, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#5f4938"; ctx.strokeStyle = "#29261f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(-3, 1, 20, 13, -.08, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#dac9a8"; ctx.beginPath(); ctx.moveTo(3, -10); ctx.quadraticCurveTo(19, -8, 24, 2); ctx.quadraticCurveTo(17, 12, 3, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#4a382e"; ctx.beginPath(); ctx.moveTo(4, -9); ctx.lineTo(13, -7); ctx.lineTo(8, 7); ctx.lineTo(1, 9); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(13, -6); ctx.lineTo(19, -3); ctx.lineTo(15, 8); ctx.lineTo(9, 8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#29261f"; ctx.beginPath(); ctx.arc(24, 2, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(14, -2, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#dba848"; ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(9, -19, 18, -10); ctx.lineTo(17, -6); ctx.lineTo(2, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#29261f"; ctx.lineCap = "round"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(4, 9); ctx.lineTo(12 + striking * 9, 14); ctx.moveTo(-8, 10); ctx.lineTo(-3, 16); ctx.stroke();
  ctx.strokeStyle = "#9c673d"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(18, 8); ctx.lineTo(27 + striking * 13, 15 - striking * 4); ctx.stroke(); ctx.strokeStyle = "#d2d0c2"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(27 + striking * 13, 15 - striking * 4); ctx.lineTo(34 + striking * 14, 18 - striking * 5); ctx.stroke();
  ctx.restore();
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

function drawImpactPulses(ctx: CanvasRenderingContext2D, field: Rect, pulses: ImpactPulse[], reduced: boolean): void {
  ctx.save();
  for (const pulse of pulses) {
    const delay = reduced ? 0 : .19; if (pulse.age < delay) continue;
    const progress = Math.min(1, (pulse.age - delay) / (reduced ? .18 : .34)), x = field.x + pulse.x * field.w, y = field.y + pulse.y * field.h, fade = 1 - progress;
    ctx.globalAlpha = fade * (reduced ? .28 : .58); ctx.strokeStyle = pulse.precision ? "#fff0a0" : pulse.color; ctx.lineWidth = 1.5 + fade * 2.5; ctx.beginPath(); ctx.ellipse(x, y + 12, 9 + progress * 27, 4 + progress * 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = fade * .2; ctx.fillStyle = "#3b281d"; ctx.beginPath(); ctx.ellipse(x, y + 12, 14 + progress * 10, 6 + progress * 4, 0, 0, Math.PI * 2); ctx.fill();
    if (pulse.precision) { ctx.globalAlpha = fade * .82; ctx.strokeStyle = "#fff4bd"; ctx.lineWidth = 2; for (let ray = 0; ray < 4; ray += 1) { const angle = Math.PI / 2 * ray + Math.PI / 4, inner = 8 + progress * 5, outer = 15 + progress * 12; ctx.beginPath(); ctx.moveTo(x + Math.cos(angle) * inner, y + 4 + Math.sin(angle) * inner); ctx.lineTo(x + Math.cos(angle) * outer, y + 4 + Math.sin(angle) * outer); ctx.stroke(); } }
  }
  ctx.restore();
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
function tileNoise(value: number, salt = 0): number { return fract(Math.sin((value + 1) * 12.9898 + salt * 78.233) * 43758.5453); }
function lighten(hex: string, amount: number): string { const value = Number.parseInt(hex.slice(1), 16), r = Math.min(255, (value >> 16) + amount), g = Math.min(255, ((value >> 8) & 255) + amount), b = Math.min(255, (value & 255) + amount); return `rgb(${r} ${g} ${b})`; }
