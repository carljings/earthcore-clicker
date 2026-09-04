import { LAYERS, TREASURES } from "../game/content";
import { comboFeedbackTier, getAutoWorkerContributions, getStats } from "../game/math";
import { TREASURE_ICON_PATTERNS } from "../game/treasure-icons";
import { TERRAIN_STAGE_HEALTH, isTerrainTileDepleted } from "../game/terrain";
import type { AutoStrikeTarget, DrillPoint, GameState, TerrainStage, TerrainTile, ToolId } from "../game/types";
import { ParticleField } from "./particles";
import { drawPixelSprite, getPixelToolSprite } from "./pixel-sprites";
import { diggableToolLanding, terrainGridLayout, terrainTileCenter, terrainTileIndexAtPoint } from "./terrain-grid";
import { chooseNearestOtherTool, hitTestYardTool, interpolateToolJump, layoutYardTools, nextToolJumpPoint, toolName, type YardTool } from "./tool-yard";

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
interface WorkerPose { x: number; y: number; target: YardTool; striking: number; facing: number; step: number; }
interface WorkerAgent { position: DrillPoint; from: DrillPoint; targetPoint: DrillPoint; targetId: string; phase: "walk" | "strike"; progress: number; didJump: boolean; }
interface FloatingDirt extends DrillPoint { value: number; life: number; precision: boolean; combo: number; }
interface ImpactPulse extends DrillPoint { age: number; burst: boolean; marked: boolean; markGround: boolean; precision: boolean; automatic: boolean; color: string; secondaryColor: string; power: number; combo: number; }
interface ToolJump { from: DrillPoint; to: DrillPoint; }

export class DrillScene {
  private readonly context: CanvasRenderingContext2D;
  private readonly particles = new ParticleField();
  private state: GameState;
  private reducedMotion = false;
  private time = 0;
  private impactMarks: Array<DrillPoint & { precision: boolean }> = [];
  private impactPulses: ImpactPulse[] = [];
  private floatingText: FloatingDirt[] = [];
  private aimPoint?: DrillPoint;
  private hoveredToolId?: string;
  private readonly toolSwings = new Map<string, number>();
  private readonly toolPositions = new Map<string, DrillPoint>();
  private readonly toolJumps = new Map<string, ToolJump>();
  private readonly toolJumpCounts = new Map<string, number>();
  private readonly toolDrops = new Map<string, number>();
  private readonly workerAgents = new Map<number, WorkerAgent>();
  private readonly badgerAgents = new Map<number, WorkerAgent>();
  private activeToolId?: string;
  private activeContactPoint?: DrillPoint;
  private autoTargets: AutoStrikeTarget[] = [];
  private readonly autoImpactTimes = new Map<number, number>();
  private knownToolIds = new Set<string>();

  constructor(private readonly canvas: HTMLCanvasElement, initialState: GameState) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available.");
    this.context = context;
    this.state = initialState;
  }

  setState(state: GameState): void { this.state = state; }
  setReducedMotion(enabled: boolean): void { this.reducedMotion = enabled; }
  getAutoTargets(): AutoStrikeTarget[] { return this.autoTargets.map((target) => ({ ...target })); }

  resolveDigTarget(point?: DrillPoint): DrillPoint | undefined {
    const tools = this.yardTools(), tool = point ? hitTestYardTool(tools, point, this.canvasAspect()) : tools[0];
    this.activeToolId = tool?.id; this.activeContactPoint = point;
    return tool ? { x: tool.x, y: tool.y } : undefined;
  }

  resolveToolTarget(toolId: string): DrillPoint | undefined {
    const tool = this.yardTools().find((entry) => entry.id === toolId);
    this.activeToolId = tool?.id; this.activeContactPoint = undefined;
    return tool ? { x: tool.x, y: tool.y } : undefined;
  }

  clearDigTarget(): void { this.activeToolId = undefined; this.activeContactPoint = undefined; }

  setAim(point?: DrillPoint): void {
    this.aimPoint = point;
    if (!point) { this.hoveredToolId = undefined; return; }
    const tool = hitTestYardTool(this.yardTools(), point, this.canvasAspect());
    this.hoveredToolId = tool?.id;
  }

  hit(point: DrillPoint): { precision: boolean; multiplier: number; point: DrillPoint; tileIndex: number; depleted: boolean; tool?: ToolId; impactDelayMs: number } | null {
    const tools = this.yardTools(), tool = this.activeToolId ? tools.find((entry) => entry.id === this.activeToolId) ?? null : hitTestYardTool(tools, point, this.canvasAspect());
    if (!tool) return null;
    const jump = this.startToolJump(tool, this.activeContactPoint);
    const tileIndex = terrainTileIndexAtPoint(jump.from, this.canvas.clientWidth, this.canvas.clientHeight), impact = terrainTileCenter(tileIndex, this.canvas.clientWidth, this.canvas.clientHeight), depleted = isTerrainTileDepleted(this.state, tileIndex);
    const precision = getVeins(this.state).some((vein) => Math.hypot(vein.x - impact.x, vein.y - impact.y) < .075);
    const multiplier = tool?.power ?? 1, combo = Math.min(40, Math.floor(this.state.combo) + 1), impactPower = tool ? toolImpactProfile(tool.kind).shake : 1, palette = terrainImpactPalette(this.state.terrain[tileIndex]?.stage ?? 0), showFeedback = !depleted || this.state.awaitingDescent;
    if (showFeedback) { this.floatingText.push({ ...impact, value: Math.max(1, Math.round(getStats(this.state).dirtMultiplier * multiplier * (precision ? getStats(this.state).precisionMultiplier : 1))), life: 1, precision, combo }); this.impactPulses.push({ ...impact, age: 0, burst: this.reducedMotion, marked: false, markGround: true, precision, automatic: false, color: palette.primary, secondaryColor: precision ? "#fff1a8" : palette.secondary, power: impactPower, combo }); }
    if (this.impactPulses.length > 16) this.impactPulses.shift();
    return { precision, multiplier, point: impact, tileIndex, depleted, tool: tool?.kind, impactDelayMs: this.reducedMotion ? 0 : Math.round(TOOL_IMPACT_SECONDS * 1000) };
  }

  draw(delta: number): void {
    const rect = this.canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1, width = Math.max(1, Math.floor(rect.width * ratio)), height = Math.max(1, Math.floor(rect.height * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    const ctx = this.context, w = rect.width, h = rect.height, field = { x: 0, y: 0, w, h }, layer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)], stats = getStats(this.state);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.time += delta;
    this.updateTransient(delta);
    ctx.clearRect(0, 0, w, h);
    const shake = Math.max(0, ...this.impactPulses.map((pulse) => pulse.automatic ? 0 : impactShakeStrength(pulse.age, pulse.power, pulse.combo, pulse.precision, this.reducedMotion)));
    ctx.save(); if (shake > 0) ctx.translate(Math.round(Math.sin(this.time * 137) * shake), Math.round(Math.cos(this.time * 173) * shake * .62));
    drawGround(ctx, field, this.state, this.time, this.reducedMotion);
    drawEventAtmosphere(ctx, field, this.state.activeEvent, this.time, this.reducedMotion);
    drawImpactMarks(ctx, field, this.impactMarks);
    drawImpactPulses(ctx, field, this.impactPulses, this.reducedMotion);
    drawVeins(ctx, field, this.state, this.time, this.reducedMotion);

    const tools = this.yardTools();
    this.registerNewTools(tools);
    if (!this.state.awaitingDescent && this.state.layerIndex < LAYERS.length && this.state.terrain.some((tile) => tile.stage < 4)) {
      for (const tool of tools) if (!this.toolJumps.has(tool.id) && isTerrainTileDepleted(this.state, terrainTileIndexAtPoint(tool, w, h))) this.startToolJump(tool);
    }
    const workerPoses = this.updateWorkerAgents(tools, delta), badgerPoses = this.updateBadgerAgents(tools, delta), sporelingPoses = getSporelingPoses(this.state, tools, this.time, this.reducedMotion), golemPoses = getGolemPoses(this.state, tools, this.time, this.reducedMotion), workerStrikes = new Map<string, number>();
    const allWorkerPoses = [...workerPoses, ...badgerPoses, ...sporelingPoses, ...golemPoses];
    for (const pose of allWorkerPoses) if (pose.striking > 0) workerStrikes.set(pose.target.id, Math.max(workerStrikes.get(pose.target.id) ?? 0, pose.striking));
    const contributions = getAutoWorkerContributions(this.state), crawlerTiming = crawlerMotionTiming(this.state);
    this.autoTargets = summarizeAutoStrikes([
      { poses: workerPoses, contribution: contributions.crawler, duty: crawlerTiming.duty },
      { poses: sporelingPoses, contribution: contributions.sporeling, duty: .32 },
      { poses: golemPoses, contribution: contributions.golem, duty: .28 },
      { poses: badgerPoses, contribution: contributions.badger, duty: .34 }
    ], w, h);
    this.emitAutomaticImpacts();
    for (const tool of [...tools].sort((a, b) => a.y - b.y)) drawTool(ctx, field, tool, {
      hovered: tool.id === this.hoveredToolId,
      manualProgress: this.toolSwings.get(tool.id),
      workerStrike: workerStrikes.get(tool.id) ?? 0,
      drop: this.toolDrops.get(tool.id) ?? 0,
      reduced: this.reducedMotion
    });
    drawCrew(ctx, field, this.state, workerPoses, badgerPoses, sporelingPoses, golemPoses, this.time, this.reducedMotion);
    drawCache(ctx, field, this.state.sealedCaches, this.time, this.reducedMotion);
    drawTreasureDrops(ctx, field, this.state, this.time);
    drawFloatingText(ctx, field, this.floatingText);
    this.particles.draw(ctx);

    const isBoss = this.state.blockIndex === layer.blocks - 1 && !this.state.awaitingDescent && !stats.atCore;
    if (isBoss) drawBossCore(ctx, field, layer.accent, this.time, this.reducedMotion);
    drawDepthRibbon(ctx, field, layer, this.state, stats.blockMaxHealth, stats.depthKm, isBoss);
    if (this.aimPoint) drawPointer(ctx, field, this.aimPoint, tools.find((tool) => tool.id === this.hoveredToolId), this.time);
    ctx.restore();
  }

  private canvasAspect(): number { return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight); }

  private emitAutomaticImpacts(): void {
    for (const target of this.autoTargets) {
      const tile = this.state.terrain[target.tileIndex]; if (!tile || tile.stage === 4 && !this.state.awaitingDescent) continue;
      const previous = this.autoImpactTimes.get(target.tileIndex) ?? Number.NEGATIVE_INFINITY; if (this.time - previous < .42) continue;
      const palette = terrainImpactPalette(tile.stage); this.autoImpactTimes.set(target.tileIndex, this.time);
      this.impactPulses.push({ x: target.x, y: target.y, age: 0, burst: this.reducedMotion, marked: false, markGround: true, precision: false, automatic: true, color: palette.primary, secondaryColor: palette.secondary, power: .8, combo: 0 });
    }
    if (this.impactPulses.length > 16) this.impactPulses.splice(0, this.impactPulses.length - 16);
  }

  private updateTransient(delta: number): void {
    this.particles.update(delta);
    this.floatingText = this.floatingText.filter((item) => (item.life -= delta * 1.65) > 0);
    for (const pulse of this.impactPulses) {
      pulse.age += delta; const impactMoment = this.reducedMotion ? 0 : TOOL_IMPACT_SECONDS;
      if (!pulse.marked && pulse.age >= impactMoment) { if (pulse.markGround) { this.impactMarks.push({ x: pulse.x, y: pulse.y, precision: pulse.precision }); if (this.impactMarks.length > 48) this.impactMarks.shift(); } pulse.marked = true; }
      if (!pulse.burst && pulse.age >= impactMoment) { this.particles.burst(pulse.x * this.canvas.clientWidth, pulse.y * this.canvas.clientHeight, pulse.color, pulse.secondaryColor, pulse.power * (1 + comboFeedbackTier(pulse.combo) * .12)); pulse.burst = true; }
    }
    this.impactPulses = this.impactPulses.filter((pulse) => pulse.age < (this.reducedMotion ? .4 : .62));
    if (this.toolSwings.size > 0) {
      const toolKinds = new Map(layoutYardTools(this.state.tools).map((tool) => [tool.id, tool.kind]));
      for (const [id, value] of this.toolSwings) {
        const kind = toolKinds.get(id) ?? "striker", next = value + delta / (this.reducedMotion ? .08 : toolSwingDuration(kind));
        if (next >= 1) { this.toolSwings.delete(id); const jump = this.toolJumps.get(id); if (jump) { this.toolPositions.set(id, jump.to); this.toolJumps.delete(id); if (!this.reducedMotion) this.emitToolLanding(jump.to, kind); } }
        else this.toolSwings.set(id, next);
      }
    }
    for (const [id, value] of this.toolDrops) { const next = value - delta * (this.reducedMotion ? 8 : 1.8); if (next <= 0) this.toolDrops.delete(id); else this.toolDrops.set(id, next); }
  }

  private registerNewTools(tools: YardTool[]): void {
    const current = new Set(tools.map((tool) => tool.id));
    for (const id of current) if (!this.knownToolIds.has(id)) this.toolDrops.set(id, this.knownToolIds.size === 0 ? .35 : 1);
    for (const id of this.knownToolIds) if (!current.has(id)) { this.toolPositions.delete(id); this.toolJumps.delete(id); this.toolJumpCounts.delete(id); }
    this.knownToolIds = current;
  }

  private emitToolLanding(point: DrillPoint, kind: ToolId): void {
    const tileIndex = terrainTileIndexAtPoint(point, this.canvas.clientWidth, this.canvas.clientHeight), impact = terrainTileCenter(tileIndex, this.canvas.clientWidth, this.canvas.clientHeight), tile = this.state.terrain[tileIndex], palette = terrainImpactPalette(tile?.stage ?? 0), profile = toolImpactProfile(kind);
    this.impactPulses.push({ ...impact, age: 0, burst: false, marked: false, markGround: false, precision: false, automatic: true, color: palette.primary, secondaryColor: palette.secondary, power: .52 + profile.shake * .16, combo: 0 });
    if (this.impactPulses.length > 16) this.impactPulses.shift();
  }

  private startToolJump(tool: YardTool, contact?: DrillPoint): ToolJump {
    const existing = this.toolJumps.get(tool.id); if (existing) return existing;
    const jumpCount = (this.toolJumpCounts.get(tool.id) ?? 0) + 1, proposed = nextToolJumpPoint(tool, jumpCount, contact), destination = this.state.awaitingDescent ? proposed : diggableToolLanding(proposed, this.state.terrain, this.canvas.clientWidth, this.canvas.clientHeight), jump = { from: { x: tool.x, y: tool.y }, to: destination };
    this.toolJumps.set(tool.id, jump); this.toolJumpCounts.set(tool.id, jumpCount); this.toolSwings.set(tool.id, 0); return jump;
  }

  private updateWorkerAgents(tools: YardTool[], delta: number): WorkerPose[] {
    const count = Math.min(12, Math.max(0, Math.floor(this.state.workers.crawler)));
    for (const index of this.workerAgents.keys()) if (index >= count) this.workerAgents.delete(index);
    if (tools.length === 0) { this.workerAgents.clear(); return []; }
    const poses: WorkerPose[] = [], timing = crawlerMotionTiming(this.state), stepDelta = Math.min(.06, Math.max(0, delta));
    for (let index = 0; index < count; index += 1) {
      let agent = this.workerAgents.get(index), target = agent ? tools.find((tool) => tool.id === agent?.targetId) : undefined;
      if (!agent) {
        const start = workerSpawnPoint(index), next = chooseNearestOtherTool(tools, start) ?? tools[0];
        agent = { position: { x: start.x, y: start.y }, from: { x: start.x, y: start.y }, targetPoint: { x: next.x, y: next.y }, targetId: next.id, phase: "walk", progress: 0, didJump: false };
        this.workerAgents.set(index, agent); target = next;
      } else if (!target) {
        const route = continuousCrewRetarget(agent.position, tools, agent.targetId); if (!route) continue;
        Object.assign(agent, route, { phase: "walk", progress: 0, didJump: false }); target = route.target;
      }
      if (agent.phase === "walk") {
        agent.targetPoint = { x: target.x, y: target.y }; agent.progress = Math.min(1, agent.progress + stepDelta / timing.walkSeconds);
        const travel = smoothstep(0, 1, agent.progress), pathDistance = Math.hypot(agent.targetPoint.x - agent.from.x, agent.targetPoint.y - agent.from.y), walk = workerWalkPose(agent.from, agent.targetPoint, travel, false, workerGaitPhase(travel, pathDistance, index), index);
        agent.position = { x: walk.x, y: walk.y }; poses.push({ ...walk, target, striking: 0 });
        if (agent.progress >= 1) { agent.position = { ...agent.targetPoint }; agent.from = { ...agent.targetPoint }; agent.phase = "strike"; agent.progress = 0; agent.didJump = false; }
        continue;
      }
      agent.progress = Math.min(1, agent.progress + stepDelta / timing.strikeSeconds);
      if (!agent.didJump && agent.progress >= .32) { this.startToolJump(target); agent.didJump = true; }
      const striking = this.reducedMotion ? .2 : Math.sin(agent.progress * Math.PI), facing = target.x >= agent.position.x ? 1 : -1;
      poses.push({ ...agent.position, target, striking, facing, step: 0 });
      if (agent.progress >= 1) {
        const route = continuousCrewRetarget(agent.position, this.yardTools(), agent.targetId);
        if (route) Object.assign(agent, route, { phase: "walk", progress: 0, didJump: false });
      }
    }
    return poses;
  }

  private updateBadgerAgents(tools: YardTool[], delta: number): WorkerPose[] {
    const count = visibleBadgerCount(this.state.workers.badger);
    for (const index of this.badgerAgents.keys()) if (index >= count) this.badgerAgents.delete(index);
    if (tools.length === 0) { this.badgerAgents.clear(); return []; }
    const poses: WorkerPose[] = [], cycle = Math.max(1.05, 2.15 - this.state.skills.crew * .055 - this.state.workers.engineer * .018), walkSeconds = cycle * .66, strikeSeconds = cycle * .34, stepDelta = Math.min(.06, Math.max(0, delta));
    for (let index = 0; index < count; index += 1) {
      let agent = this.badgerAgents.get(index), target = agent ? tools.find((tool) => tool.id === agent?.targetId) : undefined;
      if (!agent) {
        const start = badgerSpawnPoint(index), route = continuousCrewRetarget(start, tools); if (!route) continue;
        agent = { position: { ...start }, ...route, phase: "walk", progress: 0, didJump: false }; this.badgerAgents.set(index, agent); target = route.target;
      } else if (!target) {
        const route = continuousCrewRetarget(agent.position, tools, agent.targetId); if (!route) continue;
        Object.assign(agent, route, { phase: "walk", progress: 0 }); target = route.target;
      }
      if (agent.phase === "walk") {
        agent.targetPoint = { x: target.x, y: target.y }; agent.progress = Math.min(1, agent.progress + stepDelta / walkSeconds);
        const travel = smoothstep(0, 1, agent.progress), distance = Math.hypot(agent.targetPoint.x - agent.from.x, agent.targetPoint.y - agent.from.y), walk = workerWalkPose(agent.from, agent.targetPoint, travel, false, workerGaitPhase(travel, distance, index + 7), index + 7);
        agent.position = { x: walk.x, y: walk.y }; poses.push({ ...walk, target, striking: 0 });
        if (agent.progress >= 1) { agent.position = { ...agent.targetPoint }; agent.from = { ...agent.targetPoint }; agent.phase = "strike"; agent.progress = 0; }
        continue;
      }
      agent.progress = Math.min(1, agent.progress + stepDelta / strikeSeconds);
      const striking = this.reducedMotion ? .2 : Math.sin(agent.progress * Math.PI), facing = target.x >= agent.position.x ? 1 : -1;
      poses.push({ ...agent.position, target, striking, facing, step: 0 });
      if (agent.progress >= 1) {
        const route = continuousCrewRetarget(agent.position, this.yardTools(), agent.targetId);
        if (route) Object.assign(agent, route, { phase: "walk", progress: 0 });
      }
    }
    return poses;
  }

  private yardTools(): YardTool[] {
    return layoutYardTools(this.state.tools).map((tool) => {
      const jump = this.toolJumps.get(tool.id), settled = this.toolPositions.get(tool.id);
      const point = jump ? (this.reducedMotion ? jump.to : interpolateToolJump(jump.from, jump.to, this.toolSwings.get(tool.id) ?? 1)) : settled;
      return point ? { ...tool, ...point } : tool;
    });
  }
}

type GroundMaterial = "grass" | "dirt" | "brick" | "mantle" | "empty";

export function terrainMaterial(stage: TerrainStage): GroundMaterial { return stage === 0 ? "grass" : stage === 1 ? "dirt" : stage === 2 ? "brick" : stage === 3 ? "mantle" : "empty"; }

export function terrainImpactPalette(stage: TerrainStage): { primary: string; secondary: string } {
  if (stage === 0) return { primary: "#82ad63", secondary: "#41653d" };
  if (stage === 1) return { primary: "#c58a4e", secondary: "#7e5033" };
  if (stage === 2) return { primary: "#d56f4d", secondary: "#803f3e" };
  if (stage === 3) return { primary: "#ee7745", secondary: "#452b35" };
  return { primary: "#efc96d", secondary: "#544231" };
}

export interface AutoStrikePose { target: DrillPoint; striking: number; }
export interface AutoStrikeGroup { poses: readonly AutoStrikePose[]; contribution: number; duty: number; }

export function summarizeAutoStrikes(groups: readonly AutoStrikeGroup[], width: number, height: number): AutoStrikeTarget[] {
  const total = groups.reduce((sum, group) => sum + Math.max(0, group.contribution), 0); if (total <= 0) return [];
  const byTile = new Map<number, AutoStrikeTarget>();
  for (const group of groups) {
    if (group.contribution <= 0 || group.poses.length === 0) continue;
    const weight = group.contribution / total / group.poses.length / Math.max(.05, Math.min(1, group.duty));
    for (const pose of group.poses) {
      if (!(pose.striking > .02)) continue;
      const tileIndex = terrainTileIndexAtPoint(pose.target, width, height), point = terrainTileCenter(tileIndex, width, height), existing = byTile.get(tileIndex);
      if (existing) existing.weight += weight; else byTile.set(tileIndex, { ...point, tileIndex, weight });
    }
  }
  return [...byTile.values()];
}

function drawGround(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, time: number, reduced: boolean): void {
  drawGrassBackdrop(ctx, field, time, reduced); drawSurfaceGrain(ctx, field);
  const layout = terrainGridLayout(field.w, field.h);
  for (const [index, tile] of state.terrain.entries()) {
    const column = index % layout.columns, row = Math.floor(index / layout.columns), maxHealth = TERRAIN_STAGE_HEALTH[tile.stage] || 1, damageProgress = tile.stage === 4 ? 1 : Math.max(0, Math.min(1, 1 - tile.health / maxHealth));
    drawTerrainTile(ctx, layout.startX + column * layout.cell, layout.startY + row * layout.cell, layout.cell, tile, terrainMaterial(tile.stage), index, damageProgress);
  }
  ctx.strokeStyle = "rgba(40,33,25,.46)"; ctx.lineWidth = 6; ctx.strokeRect(3, 3, field.w - 6, field.h - 6);
  ctx.strokeStyle = "rgba(255,242,200,.16)"; ctx.lineWidth = 1.5; ctx.strokeRect(8, 8, field.w - 16, field.h - 16);
}

function drawGrassBackdrop(ctx: CanvasRenderingContext2D, field: Rect, time: number, reduced: boolean): void {
  ctx.fillStyle = "#78aa62"; ctx.fillRect(0, 0, field.w, field.h);
  drawOrganicPatch(ctx, field.w * .06, field.h * .05, field.w * .58, field.h * .48, "rgba(91,145,78,.34)", 3);
  drawOrganicPatch(ctx, field.w * .42, field.h * .34, field.w * .56, field.h * .54, "rgba(139,183,104,.25)", 11);
  drawOrganicPatch(ctx, field.w * .12, field.h * .62, field.w * .42, field.h * .32, "rgba(80,132,72,.22)", 19);
  drawFieldDebris(ctx, field);
  const sway = reduced ? 0 : Math.sin(time * 1.7) * 1.1;
  for (let index = 0; index < 84; index += 1) {
    const x = fract((index + 1) * .61803398875) * field.w, y = fract((index + 1) * .41421356237) * field.h;
    pixelRect(ctx, x - 5 + sway, y + 2, 3, 2, "rgba(47,99,48,.45)"); pixelRect(ctx, x - 2 + sway, y - 1, 2, 4, "rgba(47,99,48,.45)"); pixelRect(ctx, x + 1 + sway, y - 3, 2, 6, "rgba(47,99,48,.45)"); pixelRect(ctx, x + 3 + sway, y + 1, 3, 2, "rgba(47,99,48,.45)");
  }
  for (let index = 0; index < 12; index += 1) { const x = fract((index + 4) * .754877666) * field.w, y = fract((index + 2) * .569840291) * field.h; pixelRect(ctx, x, y, 3, 3, "rgba(255,238,153,.58)"); pixelRect(ctx, x + 1, y - 2, 1, 7, "rgba(255,247,188,.3)"); }
}

function drawFieldDebris(ctx: CanvasRenderingContext2D, field: Rect): void {
  for (let index = 0; index < 32; index += 1) {
    const x = Math.round(fract((index + 3) * .683281573) * field.w), y = Math.round(fract((index + 7) * .438447187) * field.h), variant = index % 4;
    if (variant === 0) { pixelRect(ctx, x, y, 5, 3, "rgba(111,70,42,.46)"); pixelRect(ctx, x + 3, y - 2, 2, 5, "rgba(137,83,46,.5)"); }
    else if (variant === 1) { pixelRect(ctx, x, y, 7, 5, "rgba(100,105,91,.4)"); pixelRect(ctx, x + 2, y - 2, 3, 3, "rgba(197,194,161,.34)"); pixelRect(ctx, x + 6, y + 3, 3, 2, "rgba(77,81,70,.32)"); }
    else if (variant === 2) { pixelRect(ctx, x, y, 10, 2, "rgba(54,96,48,.42)"); pixelRect(ctx, x + 3, y - 3, 2, 5, "rgba(54,96,48,.42)"); pixelRect(ctx, x + 8, y - 2, 2, 4, "rgba(54,96,48,.42)"); }
    else { pixelRect(ctx, x, y, 3, 3, "rgba(105,65,40,.48)"); pixelRect(ctx, x + 5, y + 2, 4, 3, "rgba(105,65,40,.38)"); pixelRect(ctx, x + 2, y + 5, 5, 2, "rgba(133,80,43,.32)"); }
  }
}

function drawOrganicPatch(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string, seed: number): void {
  const cell = 14, columns = Math.ceil(width / cell), rows = Math.ceil(height / cell);
  for (let row = 0; row < rows; row += 1) {
    let first = -1, last = -1;
    for (let column = 0; column < columns; column += 1) { const nx = (column + .5) / columns * 2 - 1, ny = (row + .5) / rows * 2 - 1, wobble = (tileNoise(row * columns + column, seed) - .5) * .18; if (nx * nx + ny * ny < .92 + wobble) { if (first < 0) first = column; last = column; } }
    if (first >= 0) pixelRect(ctx, x + first * cell, y + row * cell, Math.min(width, (last + 1) * cell) - first * cell, Math.min(cell, height - row * cell), color);
  }
}

function drawTerrainTile(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, tile: TerrainTile, material: GroundMaterial, seed: number, damageProgress: number): void {
  const px = x, py = y, side = size, variation = tileNoise(seed, 3);
  ctx.save(); ctx.beginPath(); ctx.rect(px, py, side, side); ctx.clip();
  if (material === "grass") {
    const grass = variation > .7 ? "#83b36b" : variation < .2 ? "#6f9f5d" : "#78aa62"; ctx.fillStyle = grass; ctx.fillRect(px, py, side, side); ctx.fillStyle = "rgba(199,226,146,.12)"; ctx.fillRect(px, py, side, 3);
    for (let blade = 0; blade < 4; blade += 1) { const bx = px + 7 + fract(seed * .31 + blade * .27) * Math.max(4, side - 14), by = py + 8 + fract(seed * .53 + blade * .19) * Math.max(4, side - 16); pixelRect(ctx, bx, by, 2, 5, "rgba(45,103,48,.48)"); pixelRect(ctx, bx + 2, by + 2, 3, 2, "rgba(45,103,48,.38)"); }
  } else if (material === "dirt") {
    const dirt = variation > .72 ? "#bd8750" : variation < .18 ? "#98633c" : "#aa7445"; ctx.fillStyle = dirt; ctx.fillRect(px, py, side, side); ctx.fillStyle = "rgba(255,229,174,.09)"; ctx.fillRect(px, py, side, 3);
    for (let pebble = 0; pebble < 3; pebble += 1) { const tx = px + 7 + fract(seed * .51 + pebble * .28) * Math.max(6, side - 14), ty = py + 8 + fract(seed * .23 + pebble * .41) * Math.max(6, side - 16); pixelRect(ctx, tx, ty, 3 + pebble % 2, 2, seed % 3 === 0 ? "#d2a163" : "#70472f"); }
  } else if (material === "brick") {
    const swatches = ["#bd7049", "#c5824e", "#9e5d43"], brick = swatches[Math.floor(tileNoise(seed, 30) * swatches.length)], brickHeight = side / 3; ctx.fillStyle = lighten(brick, -12); ctx.fillRect(px, py, side, side);
    for (let row = 0; row < 3; row += 1) { const offset = row % 2 ? -side * .25 : 0; for (let column = -1; column < 3; column += 1) { const bx = px + offset + column * side * .5 + 1, by = py + row * brickHeight + 1; ctx.fillStyle = brick; ctx.fillRect(bx, by, side * .5 - 2, brickHeight - 2); ctx.fillStyle = "rgba(255,232,185,.1)"; ctx.fillRect(bx, by, side * .5 - 2, 2); } }
  } else if (material === "mantle") {
    const stone = variation > .55 ? "#57484f" : "#443c49"; ctx.fillStyle = stone; ctx.fillRect(px, py, side, side); ctx.fillStyle = "rgba(213,103,63,.16)"; ctx.fillRect(px, py, side, 3);
    pixelLine(ctx, px + side * .12, py + side * (.2 + variation * .2), px + side * .48, py + side * .54, "#d26748", 2); pixelLine(ctx, px + side * .48, py + side * .54, px + side * .86, py + side * (.32 + variation * .3), "#f0a15c", 2); pixelRect(ctx, px + side * .46, py + side * .5, 4, 4, "#ffd17a");
  } else {
    ctx.fillStyle = "#20232a"; ctx.fillRect(px, py, side, side); ctx.fillStyle = "#303039"; ctx.fillRect(px + 3, py + 3, side - 6, side - 6); ctx.fillStyle = "#161a20"; ctx.fillRect(px + 7, py + 7, side - 14, side - 14); ctx.fillStyle = "rgba(133,151,162,.18)"; ctx.fillRect(px + 7, py + 7, side - 14, 3);
  }
  if (tile.stage < 4 && damageProgress > .08) drawTileCracks(ctx, px, py, side, seed, damageProgress, material === "mantle" ? "#f0a15c" : "rgba(49,35,29,.52)");
  ctx.restore(); ctx.strokeStyle = material === "grass" ? "rgba(45,83,43,.13)" : material === "empty" ? "rgba(8,12,16,.74)" : "rgba(58,40,29,.28)"; ctx.lineWidth = 1; ctx.strokeRect(px + .5, py + .5, side - 1, side - 1);
}

function drawTileCracks(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, seed: number, progress: number, color: string): void {
  const cracks = 1 + Math.floor(progress * 4); ctx.strokeStyle = color; ctx.lineWidth = 1 + progress;
  for (let index = 0; index < cracks; index += 1) { const startX = x + size * (.18 + fract(seed * .17 + index * .31) * .64), startY = y + size * (.16 + fract(seed * .43 + index * .23) * .62), reach = size * (.1 + progress * .18); ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(startX + (index % 2 ? -1 : 1) * reach * .45, startY + reach * .5); ctx.lineTo(startX + (index % 3 - 1) * reach, startY + reach); ctx.stroke(); }
}

function drawSurfaceGrain(ctx: CanvasRenderingContext2D, field: Rect): void {
  ctx.fillStyle = "rgba(40,55,32,.026)";
  for (let y = field.y + 2; y < field.y + field.h; y += 4) ctx.fillRect(field.x, y, field.w, 1);
}

interface ToolImpactProfile { lift: number; squash: number; shake: number; duration: number; airScale: number; rebound: number; }

const TOOL_IMPACT_PROFILES: Record<ToolId, ToolImpactProfile> = {
  striker: { lift: 30, squash: .82, shake: 1, duration: .68, airScale: .26, rebound: 5 },
  resonator: { lift: 26, squash: .79, shake: 1.16, duration: .64, airScale: .23, rebound: 4.5 },
  scanner: { lift: 22, squash: .77, shake: 1.3, duration: .6, airScale: .2, rebound: 4 },
  breaker: { lift: 17, squash: .73, shake: 1.52, duration: .56, airScale: .17, rebound: 3.5 },
  capacitor: { lift: 15, squash: .78, shake: 1.36, duration: .54, airScale: .15, rebound: 3 },
  extractor: { lift: 12, squash: .75, shake: 1.66, duration: .52, airScale: .13, rebound: 2.5 }
};
const TOOL_IMPACT_SECONDS = .07;

export function toolImpactProfile(kind: ToolId): ToolImpactProfile { return TOOL_IMPACT_PROFILES[kind]; }
export function toolSwingDuration(kind: ToolId): number { return TOOL_IMPACT_PROFILES[kind].duration; }

export function impactShakeStrength(age: number, power: number, combo: number, precision: boolean, reduced = false): number {
  if (reduced || !Number.isFinite(age)) return 0; const elapsed = age - TOOL_IMPACT_SECONDS; if (elapsed < 0 || elapsed >= .11) return 0;
  return (1 - elapsed / .11) * Math.max(.7, Math.min(1.8, power)) * (1 + comboFeedbackTier(combo) * .16) * (precision ? 1.25 : 1) * 2.15;
}

export function toolMotionAt(manualProgress?: number, workerStrike = 0, reduced = false, kind: ToolId = "striker"): { rotation: number; lift: number; scale: number } {
  if (reduced) return { rotation: 0, lift: 0, scale: 1 };
  const profile = toolImpactProfile(kind);
  if (manualProgress === undefined) { const strike = Math.max(0, Math.min(1, workerStrike)); return { rotation: strike * .62, lift: strike * profile.lift * .22, scale: 1 + strike * .07 }; }
  const progress = Math.max(0, Math.min(1, manualProgress)); if (progress >= 1) return { rotation: 0, lift: 0, scale: 1 };
  if (progress < .1) { const windup = smoothstep(0, .1, progress); return { rotation: -.16 * windup, lift: -3 * windup, scale: 1 - windup * .06 }; }
  if (progress < .72) { const flight = Math.max(0, Math.min(1, (progress - .1) / .62)), arch = toolFlightArc(flight), turn = 1 - Math.pow(1 - flight, 1.65); return { rotation: -.16 + turn * (Math.PI * 2 + .16), lift: arch * profile.lift, scale: 1 + arch * profile.airScale }; }
  if (progress < .84) return { rotation: Math.PI * 2, lift: 0, scale: profile.squash };
  const settle = smoothstep(.84, 1, progress), rebound = Math.sin(settle * Math.PI); return { rotation: Math.PI * 2 - rebound * .06, lift: rebound * profile.rebound, scale: 1 + rebound * .05 };
}

function toolFlightArc(progress: number): number {
  if (progress < .38) return Math.sin(progress / .38 * Math.PI / 2);
  if (progress <= .58) return 1;
  return Math.cos((progress - .58) / .42 * Math.PI / 2);
}

function drawTool(ctx: CanvasRenderingContext2D, field: Rect, tool: YardTool, state: { hovered: boolean; manualProgress?: number; workerStrike: number; drop: number; reduced: boolean }): void {
  const x = field.x + tool.x * field.w, baseY = field.y + tool.y * field.h, dropOffset = state.reduced ? 0 : state.drop * state.drop * 72, motion = toolMotionAt(state.manualProgress, state.workerStrike, state.reduced, tool.kind), y = baseY - dropOffset - motion.lift;
  const scale = (state.hovered ? 1.1 : 1) * (state.drop > 0 ? .9 + (1 - state.drop) * .1 : 1) * motion.scale;
  ctx.save(); ctx.translate(Math.round(x), Math.round(baseY + 21)); ctx.scale(Math.max(.62, 1 - motion.lift / 25), Math.max(.74, 1 - motion.lift / 38)); ctx.globalAlpha = Math.max(.08, .28 - motion.lift / 62); pixelRect(ctx, -14, -4, 32, 7, "#271d16"); pixelRect(ctx, -9, 3, 22, 3, "rgba(39,29,22,.55)"); ctx.restore();
  if (state.manualProgress !== undefined && state.manualProgress > .18 && state.manualProgress < .92 && !state.reduced) {
    const trailFade = state.manualProgress <= .72 ? 1 : Math.max(0, 1 - (state.manualProgress - .72) / .2), trailAnchor = Math.min(.72, state.manualProgress);
    const trails = [{ offset: .06, alpha: .28 }, { offset: .12, alpha: .16 }, { offset: .18, alpha: .08 }];
    for (const trail of trails) { const ghost = toolMotionAt(Math.max(.14, trailAnchor - trail.offset), 0, false, tool.kind); ctx.save(); ctx.globalAlpha = trail.alpha * trailFade; ctx.translate(Math.round(x), Math.round(baseY - dropOffset - ghost.lift)); ctx.scale(scale / motion.scale * ghost.scale, scale / motion.scale * ghost.scale); ctx.rotate(tool.angle + ghost.rotation); drawToolShape(ctx, tool.kind); ctx.restore(); }
  }
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.rotate(tool.angle + motion.rotation);
  ctx.globalAlpha = Math.max(.28, 1 - state.drop * .35);
  if (state.hovered) { const glow = "rgba(255,236,164,.9)"; pixelRect(ctx, -29, -29, 10, 2, glow); pixelRect(ctx, 19, -29, 10, 2, glow); pixelRect(ctx, -29, 27, 10, 2, glow); pixelRect(ctx, 19, 27, 10, 2, glow); pixelRect(ctx, -29, -29, 2, 10, glow); pixelRect(ctx, 27, -29, 2, 10, glow); pixelRect(ctx, -29, 19, 2, 10, glow); pixelRect(ctx, 27, 19, 2, 10, glow); }
  drawToolShape(ctx, tool.kind);
  ctx.restore();
}

function drawToolShape(ctx: CanvasRenderingContext2D, kind: ToolId): void {
  drawPixelSprite(ctx, getPixelToolSprite(kind), kind === "extractor" ? 2.05 : 2.2);
}

export function workerWalkPose(home: DrillPoint, target: DrillPoint, travel: number, returning: boolean, phase: number, index: number): { x: number; y: number; facing: number; step: number } {
  const amount = Math.max(0, Math.min(1, travel)), dx = target.x - home.x, dy = target.y - home.y, distance = Math.max(.001, Math.hypot(dx, dy));
  const bend = Math.sin(amount * Math.PI) * (index % 2 === 0 ? -.05 : .05), x = home.x + dx * amount - dy / distance * bend, y = home.y + dy * amount + dx / distance * bend;
  const destinationX = returning ? home.x : target.x;
  return { x, y, facing: destinationX >= x ? 1 : -1, step: Math.sin(Math.max(0, Math.min(1, phase)) * Math.PI * 2) };
}

export function workerGaitPhase(travel: number, pathDistance: number, index: number): number { return fract(Math.max(0, travel) * Math.max(0, pathDistance) * 24 + index * .23); }

export function workerSpawnPoint(index: number): DrillPoint { return { x: .44 + positiveModulo(index, 4) * .04, y: .91 + positiveModulo(index, 2) * .015 }; }

export function badgerSpawnPoint(index: number): DrillPoint { return { x: index % 2 === 0 ? .035 : .965, y: .18 + fract(index * .37) * .64 }; }

export function continuousCrewRetarget(position: DrillPoint, tools: YardTool[], previousTargetId?: string): { from: DrillPoint; targetPoint: DrillPoint; targetId: string; target: YardTool } | null {
  const target = chooseNearestOtherTool(tools, position, previousTargetId) ?? tools[0];
  return target ? { from: { ...position }, targetPoint: { x: target.x, y: target.y }, targetId: target.id, target } : null;
}

function crawlerMotionTiming(state: GameState): { walkSeconds: number; strikeSeconds: number; duty: number } {
  const walkSeconds = Math.max(.58, 1.28 - state.skills.crew * .035 - state.workers.engineer * .015), strikeSeconds = Math.max(.3, .5 - state.skills.crew * .012);
  return { walkSeconds, strikeSeconds, duty: strikeSeconds / (walkSeconds + strikeSeconds) };
}

function getSporelingPoses(state: GameState, tools: YardTool[], time: number, reduced: boolean): WorkerPose[] {
  if (tools.length === 0) return [];
  const poses: WorkerPose[] = [], count = Math.min(10, state.workers.sporeling), cycle = Math.max(.85, 1.6 - state.skills.crew * .035);
  for (let index = 0; index < count; index += 1) {
    const absolute = time / cycle + index * .31, turn = Math.floor(absolute), progress = fract(absolute), source = tools[positiveModulo(turn + index * 3, tools.length)], target = tools[positiveModulo(turn + index * 3 + 1, tools.length)], travel = smoothstep(.04, .68, progress), hop = reduced ? 0 : Math.sin(travel * Math.PI) * .018;
    poses.push({ x: source.x + (target.x - source.x) * travel, y: source.y + (target.y - source.y) * travel - hop, target, striking: progress > .68 ? Math.sin((progress - .68) / .32 * Math.PI) : 0, facing: target.x >= source.x ? 1 : -1, step: reduced ? 0 : Math.sin(progress * Math.PI * 8) });
  }
  return poses;
}

function getGolemPoses(state: GameState, tools: YardTool[], time: number, reduced: boolean): WorkerPose[] {
  if (tools.length === 0) return [];
  const poses: WorkerPose[] = [], count = Math.min(4, state.workers.golem), cycle = Math.max(1.7, 3 - state.skills.crew * .045);
  for (let index = 0; index < count; index += 1) {
    const absolute = time / cycle + index * .43, turn = Math.floor(absolute), progress = fract(absolute), source = tools[positiveModulo(turn * 2 + index * 5, tools.length)], target = tools[positiveModulo(turn * 2 + index * 5 + 2, tools.length)], travel = smoothstep(.06, .72, progress);
    poses.push({ x: source.x + (target.x - source.x) * travel, y: source.y + (target.y - source.y) * travel, target, striking: progress > .72 ? Math.sin((progress - .72) / .28 * Math.PI) : 0, facing: target.x >= source.x ? 1 : -1, step: reduced ? 0 : Math.sin(progress * Math.PI * 6) });
  }
  return poses;
}

export function visibleBadgerCount(level: number): number { return Math.min(6, Math.max(0, Math.floor(Number.isFinite(level) ? level : 0))); }

function drawCrew(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, workers: WorkerPose[], badgers: WorkerPose[], sporelings: WorkerPose[], golems: WorkerPose[], time: number, reduced: boolean): void {
  for (const [index, worker] of workers.entries()) drawWorker(ctx, field.x + worker.x * field.w, field.y + worker.y * field.h, worker.facing, time + index, worker.striking, reduced, "#e7b95d", worker.step);
  for (const [index, badger] of badgers.entries()) drawBadger(ctx, field.x + badger.x * field.w, field.y + badger.y * field.h, badger.facing, time + index, badger.striking, reduced);
  for (const [index, sporeling] of sporelings.entries()) drawSporeling(ctx, field.x + sporeling.x * field.w, field.y + sporeling.y * field.h, sporeling.facing, time + index, sporeling.striking, reduced);
  for (const [index, golem] of golems.entries()) drawClayGolem(ctx, field.x + golem.x * field.w, field.y + golem.y * field.h, golem.facing, time + index, golem.striking, reduced);
  for (let index = 0; index < Math.min(4, state.workers.rootkeeper); index += 1) { const angle = time * .16 + index * Math.PI * .5, x = field.x + (.5 + Math.cos(angle) * (.22 + index * .018)) * field.w, y = field.y + (.5 + Math.sin(angle) * (.16 + index * .012)) * field.h; drawRootkeeper(ctx, x, y, time + index, reduced); }
  for (let index = 0; index < Math.min(6, state.workers.hauler); index += 1) { const t = fract(time * .065 + index / 6), x = field.x + (t * 1.18 - .09) * field.w, y = field.y + field.h - 38 - index % 2 * 20; drawHauler(ctx, x, y, index, time, reduced); }
  for (let index = 0; index < Math.min(4, state.workers.surveyor); index += 1) { const x = field.x + field.w - 64 - index * 42, y = field.y + 72 + index % 2 * 26; drawSurveyor(ctx, x, y, time + index, reduced); }
  for (let index = 0; index < Math.min(3, state.workers.engineer); index += 1) drawForeman(ctx, field.x + field.w * .47 + index * 42, field.y + 58, time + index, reduced);
  for (let index = 0; index < Math.min(3, state.workers.archivist); index += 1) drawArchivist(ctx, field.x + field.w - 54 - index * 46, field.y + field.h - 62, time + index, reduced);
}

function drawSporeling(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, time: number, striking: number, reduced: boolean): void {
  const hop = reduced ? 0 : Math.round(Math.abs(Math.sin(time * 8)) * 4 + striking * 5), outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y - hop)); ctx.scale(facing * 1.45, 1.45); ctx.imageSmoothingEnabled = false; drawPixelShadow(ctx, 22, 14 + hop * .25);
  pixelRect(ctx, -10, -11, 20, 5, outline); pixelRect(ctx, -13, -7, 26, 9, outline); pixelRect(ctx, -10, -9, 20, 8, "#d95f52"); pixelRect(ctx, -5, -8, 4, 3, "#fff0c7"); pixelRect(ctx, 4, -5, 3, 3, "#fff0c7");
  pixelRect(ctx, -7, 1, 14, 15, outline); pixelRect(ctx, -5, 2, 10, 12, "#ead7ae"); pixelRect(ctx, -3, 5, 2, 2, outline); pixelRect(ctx, 2, 5, 2, 2, outline); pixelRect(ctx, -8, 13, 6, 4, outline); pixelRect(ctx, 2, 13, 6, 4, outline); ctx.restore();
}

function drawClayGolem(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, time: number, striking: number, reduced: boolean): void {
  const stomp = reduced ? 0 : Math.round(Math.abs(Math.sin(time * 4)) * 2), arm = Math.round(striking * 9), outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y - stomp)); ctx.scale(facing * 1.55, 1.55); ctx.imageSmoothingEnabled = false; drawPixelShadow(ctx, 34, 20);
  pixelRect(ctx, -13, -18, 26, 17, outline); pixelRect(ctx, -10, -15, 20, 12, "#a86f49"); pixelRect(ctx, -6, -10, 4, 3, "#f2d46f"); pixelRect(ctx, 3, -10, 4, 3, "#f2d46f");
  pixelRect(ctx, -16, -2, 32, 22, outline); pixelRect(ctx, -13, 0, 26, 17, "#8d5e43"); pixelRect(ctx, -21, 1 + arm, 8, 15, outline); pixelRect(ctx, 13, 1 - arm, 8, 15, outline); pixelRect(ctx, -11, 17, 9, 7, outline); pixelRect(ctx, 2, 17, 9, 7, outline); ctx.restore();
}

function drawRootkeeper(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reduced: boolean): void {
  const pulse = reduced ? 0 : (Math.sin(time * 3) + 1) * .5, outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.globalAlpha = .18 + pulse * .12; ctx.strokeStyle = "#d8c776"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 12, 34 + pulse * 8, 15 + pulse * 4, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; ctx.scale(1.5, 1.5); drawPixelShadow(ctx, 22, 17);
  pixelRect(ctx, -8, -16, 16, 12, outline); pixelRect(ctx, -6, -14, 12, 9, "#d7bc82"); pixelRect(ctx, -5, -19, 4, 7, "#6d945d"); pixelRect(ctx, 1, -20, 5, 8, "#79a568"); pixelRect(ctx, -10, -5, 20, 21, outline); pixelRect(ctx, -7, -3, 14, 17, "#668959"); pixelRect(ctx, 7, -10, 4, 27, "#c9a85f"); pixelRect(ctx, 6, -12, 7, 5, "#8fb76c"); ctx.restore();
}

function pixelRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string): void { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height)); }

function pixelLine(ctx: CanvasRenderingContext2D, fromX: number, fromY: number, toX: number, toY: number, color: string, size = 2): void {
  const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY));
  for (let step = 0; step <= steps; step += 1) { const progress = steps ? step / steps : 0; pixelRect(ctx, fromX + (toX - fromX) * progress, fromY + (toY - fromY) * progress, size, size, color); }
}

function drawPixelShadow(ctx: CanvasRenderingContext2D, width: number, y = 14): void { pixelRect(ctx, -width / 2, y, width, 3, "rgba(39,29,21,.24)"); pixelRect(ctx, -width / 2 + 3, y + 3, width - 6, 2, "rgba(39,29,21,.16)"); }

function drawWorker(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, time: number, striking: number, reduced: boolean, coat = "#e7b95d", gait = 0): void {
  const step = reduced || striking > .05 ? 0 : gait, bob = reduced ? 0 : striking > 0 ? Math.round(Math.sin(time * 8) * 2) : -Math.round(Math.abs(step) * 3), stride = Math.round(step * 4), leftLift = Math.round(Math.max(0, step) * 4), rightLift = Math.round(Math.max(0, -step) * 4), armSwing = Math.round(step * 4), armReach = Math.round(striking * 7), outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y + bob)); ctx.rotate(reduced ? 0 : step * facing * .045); ctx.scale(facing * 1.5, 1.5); ctx.imageSmoothingEnabled = false; drawPixelShadow(ctx, 20 + Math.abs(stride) * 2);
  if (Math.abs(step) > .72) pixelRect(ctx, step > 0 ? -11 : 7, 15, 5, 2, "rgba(225,193,125,.4)");
  pixelRect(ctx, -8 + stride, 9 - leftLift, 5, 7, outline); pixelRect(ctx, 3 - stride, 9 - rightLift, 5, 7, outline); pixelRect(ctx, -7 + stride, 9 - leftLift, 3, 5, "#5f4935"); pixelRect(ctx, 4 - stride, 9 - rightLift, 3, 5, "#5f4935");
  pixelRect(ctx, -12 - armSwing, -2, 5, 8, outline); pixelRect(ctx, -11 - armSwing, -1, 3, 6, "#e9bd82");
  pixelRect(ctx, -10, -6, 20, 17, outline); pixelRect(ctx, -8, -4, 16, 13, coat); pixelRect(ctx, -8, -4, 4, 13, lighten(coat, 14)); pixelRect(ctx, -2, 6, 9, 3, "#684b32");
  pixelRect(ctx, -8, -15, 16, 11, outline); pixelRect(ctx, -6, -13, 12, 7, "#e9bd82"); pixelRect(ctx, 2, -11, 2, 2, outline); pixelRect(ctx, -4, -6, 8, 2, "#bd764a");
  pixelRect(ctx, -8, -19, 16, 5, outline); pixelRect(ctx, -10, -15, 20, 3, outline); pixelRect(ctx, -6, -18, 12, 4, "#d8aa44"); pixelRect(ctx, -8, -15, 16, 2, "#f0c85b"); pixelRect(ctx, -3, -18, 3, 3, "#f7dd7b");
  pixelRect(ctx, 8 + armSwing, -2, 4 + armReach, 5, outline); pixelRect(ctx, 8 + armSwing, -1, 2 + armReach, 3, "#e9bd82"); pixelRect(ctx, 11 + armSwing + armReach, 1, 4, 3, outline);
  ctx.restore();
}

function drawBadger(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, time: number, striking: number, reduced: boolean): void {
  const hop = reduced ? 0 : Math.round(Math.sin(time * 10) * (1 + striking)), lunge = Math.round(striking * 4), outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x + facing * lunge), Math.round(y + hop)); ctx.scale(facing * 1.5, 1.5); ctx.imageSmoothingEnabled = false; drawPixelShadow(ctx, 28, 12);
  pixelRect(ctx, -15, -2, 5, 8, outline); pixelRect(ctx, -18, 0, 5, 5, "#5b4434");
  pixelRect(ctx, -12, -7, 21, 17, outline); pixelRect(ctx, -14, -4, 4, 10, outline); pixelRect(ctx, -10, -5, 18, 13, "#624a38"); pixelRect(ctx, -8, -4, 6, 11, "#7b6047");
  pixelRect(ctx, -9, 7, 5, 6, outline); pixelRect(ctx, 3, 7, 5, 6, outline); pixelRect(ctx, -8, 8, 3, 4, "#3c3028"); pixelRect(ctx, 4, 8, 3, 4, "#3c3028");
  pixelRect(ctx, 7, -9, 12, 16, outline); pixelRect(ctx, 9, -7, 8, 12, "#d9c6a1"); pixelRect(ctx, 9, -7, 3, 11, "#44352c"); pixelRect(ctx, 15, -5, 2, 2, outline); pixelRect(ctx, 18, 0, 4, 4, outline);
  pixelRect(ctx, 6, -13, 13, 5, outline); pixelRect(ctx, 8, -12, 9, 4, "#d7a43e"); pixelRect(ctx, 5, -9, 16, 3, outline); pixelRect(ctx, 8, -9, 10, 2, "#efc65b");
  pixelLine(ctx, 14, 6, 21 + striking * 8, 11 - striking * 3, outline, 3); pixelLine(ctx, 15, 6, 21 + striking * 8, 11 - striking * 3, "#9f6137", 1); pixelRect(ctx, 20 + striking * 8, 9 - striking * 3, 7, 4, outline); pixelRect(ctx, 22 + striking * 8, 10 - striking * 3, 4, 2, "#c9c7bd");
  ctx.restore();
}

function drawHauler(ctx: CanvasRenderingContext2D, x: number, y: number, index: number, time: number, reduced: boolean): void {
  const step = reduced ? 0 : Math.sin(time * 9 + index); drawWorker(ctx, x - 27, y - 5, 1, time + index, 0, reduced, "#7fa35f", step); drawCart(ctx, x, y, index);
}

function drawSurveyor(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reduced: boolean): void {
  const sweep = reduced ? 0 : Math.round(Math.sin(time * 3.2) * 5); drawWorker(ctx, x - 18, y, 1, time, 0, reduced, "#6e9b94");
  ctx.save(); ctx.translate(Math.round(x + 9), Math.round(y + 4)); pixelLine(ctx, -8, -4, 8 + sweep, 8, "#29261f", 3); pixelLine(ctx, -7, -4, 8 + sweep, 8, "#c7c4b5", 1); pixelRect(ctx, 7 + sweep, 7, 12, 3, "#29261f"); pixelRect(ctx, 7 + sweep, 16, 12, 3, "#29261f"); pixelRect(ctx, 7 + sweep, 9, 3, 7, "#29261f"); pixelRect(ctx, 16 + sweep, 9, 3, 7, "#29261f"); pixelRect(ctx, 10 + sweep, 10, 6, 5, "#f1d274"); if (!reduced) { ctx.globalAlpha = .2; pixelRect(ctx, 4 + sweep, 4, 18, 2, "#f1d274"); pixelRect(ctx, 4 + sweep, 20, 18, 2, "#f1d274"); } ctx.restore(); drawSurveyFlag(ctx, x + 30, y - 3, time);
}

function drawForeman(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reduced: boolean): void {
  const point = reduced ? 0 : (Math.sin(time * 3) + 1) * .5; drawWorker(ctx, x, y, 1, time, point * .35, reduced, "#de8a4f"); ctx.save(); ctx.translate(Math.round(x + 18), Math.round(y - 1)); pixelRect(ctx, -7, -11, 15, 22, "#29261f"); pixelRect(ctx, -5, -9, 11, 18, "#d8c99e"); pixelRect(ctx, -2, -12, 5, 4, "#8c6842"); for (let line = -5; line <= 4; line += 4) pixelRect(ctx, -2, line, 6, 1, "#7b5636"); ctx.restore();
}

function drawArchivist(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reduced: boolean): void {
  drawWorker(ctx, x, y, -1, time, 0, reduced, "#b88961"); const lift = reduced ? 0 : Math.round(Math.max(0, Math.sin(time * 2.6)) * 4); ctx.save(); ctx.translate(Math.round(x - 27), Math.round(y + 8 - lift)); for (let index = 0; index < 2; index += 1) { const bx = -16 + index * 14, by = -8 - index * 10; pixelRect(ctx, bx, by, 24, 18, "#29261f"); pixelRect(ctx, bx + 2, by + 2, 20, 14, index ? "#875739" : "#9b6842"); pixelRect(ctx, bx + 4, by + 6, 16, 2, "#d8b66a"); pixelRect(ctx, bx + 10, by + 2, 3, 14, "#6d4935"); } ctx.restore();
}

function drawCart(ctx: CanvasRenderingContext2D, x: number, y: number, index: number): void {
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); drawPixelShadow(ctx, 36, 14); const body = index % 2 ? "#a6673d" : "#86533b"; pixelRect(ctx, -18, -8, 34, 5, "#29261f"); pixelRect(ctx, -16, -4, 30, 13, "#29261f"); pixelRect(ctx, -13, 9, 24, 3, "#29261f"); pixelRect(ctx, -14, -4, 26, 12, body); pixelRect(ctx, -12, -3, 22, 3, lighten(body, 14)); for (const dirt of [-10, -3, 5]) { pixelRect(ctx, dirt, -10 - Math.abs(dirt) % 3, 7, 6, "#29261f"); pixelRect(ctx, dirt + 1, -9 - Math.abs(dirt) % 3, 5, 4, "#b77f48"); } pixelRect(ctx, -13, 11, 8, 7, "#29261f"); pixelRect(ctx, 5, 11, 8, 7, "#29261f"); pixelRect(ctx, -11, 13, 4, 4, "#55544b"); pixelRect(ctx, 7, 13, 4, 4, "#55544b"); ctx.restore();
}

function drawSurveyFlag(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void { ctx.save(); ctx.translate(Math.round(x), Math.round(y)); pixelRect(ctx, -2, -19, 4, 38, "#47392b"); pixelRect(ctx, 2, -17, 14, 3, "#29261f"); pixelRect(ctx, 2, -14, 18, 8, "#29261f"); pixelRect(ctx, 2, -13, 14, 6, Math.sin(time * 3) > 0 ? "#f0c66a" : "#d77b4f"); pixelRect(ctx, 16, -11, 3, 3, "#29261f"); ctx.restore(); }

function drawCache(ctx: CanvasRenderingContext2D, field: Rect, count: number, time: number, reduced: boolean): void {
  if (count <= 0) return;
  const x = field.x + field.w * .68, y = field.y + field.h * .24, lift = reduced ? 0 : Math.sin(time * 2.5) * 2;
  ctx.save(); ctx.translate(Math.round(x), Math.round(y + lift)); drawPixelShadow(ctx, 52, 24); pixelRect(ctx, -28, -12, 56, 34, "#29261f"); pixelRect(ctx, -25, -9, 50, 28, "#9e5e37"); pixelRect(ctx, -25, -9, 50, 7, "#c27d45"); pixelRect(ctx, -28, -3, 56, 4, "#29261f"); pixelRect(ctx, -4, -10, 8, 30, "#29261f"); pixelRect(ctx, -2, -8, 4, 26, "#d9ac5f"); pixelRect(ctx, -5, 2, 10, 9, "#e0b75e"); pixelRect(ctx, -2, 5, 4, 3, "#29261f"); ctx.fillStyle = "#f7df8e"; ctx.font = "800 11px system-ui"; ctx.textAlign = "center"; ctx.fillText(`×${count}`, 0, 34); ctx.restore();
}

function getVeins(state: GameState): DrillPoint[] {
  const seed = (state.layerIndex + 1) * 97 + (state.blockIndex + 3) * 53, layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)], count = state.blockIndex === layer.blocks - 1 ? 5 : 3;
  return Array.from({ length: count }, (_, index) => ({ x: .14 + (((seed + index * 71) % 100) / 100) * .72, y: .16 + (((seed * 3 + index * 43) % 100) / 100) * .68 }));
}

function drawVeins(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, time: number, reduced: boolean): void {
  const accent = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)].accent, pulse = reduced ? 0 : Math.round((Math.sin(time * 5) + 1) * .75);
  for (const vein of getVeins(state)) { const x = Math.round(field.x + vein.x * field.w), y = Math.round(field.y + vein.y * field.h); ctx.globalAlpha = .22; pixelRect(ctx, x - 5 - pulse, y - 1, 11 + pulse * 2, 3, accent); pixelRect(ctx, x - 1, y - 5 - pulse, 3, 11 + pulse * 2, accent); ctx.globalAlpha = 1; pixelRect(ctx, x - 2, y - 2, 5, 5, "#fff0a0"); pixelRect(ctx, x, y - 4, 1, 9, "#fff8c9"); pixelRect(ctx, x - 4, y, 9, 1, "#fff8c9"); }
}

function drawImpactMarks(ctx: CanvasRenderingContext2D, field: Rect, marks: Array<DrillPoint & { precision: boolean }>): void {
  for (const [index, mark] of marks.entries()) { const x = Math.round(field.x + mark.x * field.w), y = Math.round(field.y + mark.y * field.h), age = index / Math.max(1, marks.length), radius = 5 + index % 4 * 2; ctx.globalAlpha = .22 + age * .5; pixelRect(ctx, x - radius, y - Math.round(radius / 2), radius * 2, radius, "#3f2b1f"); pixelRect(ctx, x - Math.round(radius * .65), y - radius, Math.round(radius * 1.3), radius * 2, "#3f2b1f"); if (mark.precision) { pixelRect(ctx, x - radius - 2, y - 1, radius * 2 + 4, 2, "#ffe78d"); pixelRect(ctx, x - 1, y - radius - 2, 2, radius * 2 + 4, "#ffe78d"); } } ctx.globalAlpha = 1;
}

function drawImpactPulses(ctx: CanvasRenderingContext2D, field: Rect, pulses: ImpactPulse[], reduced: boolean): void {
  ctx.save();
  for (const pulse of pulses) {
    const delay = reduced ? 0 : .21; if (pulse.age < delay) continue;
    const progress = Math.min(1, (pulse.age - delay) / (reduced ? .18 : .34)), x = field.x + pulse.x * field.w, y = field.y + pulse.y * field.h, fade = 1 - progress, force = Math.min(1.5, .8 + pulse.power * .28), tier = comboFeedbackTier(pulse.combo);
    const ringWidth = Math.round((18 + progress * 54) * force), ringHeight = Math.round((8 + progress * 20) * force), ringColor = pulse.precision ? "#fff0a0" : pulse.color; ctx.globalAlpha = fade * (reduced ? .32 : .66 + tier * .06); pixelRect(ctx, x - ringWidth / 2, y + 12 - ringHeight / 2, ringWidth, 3, ringColor); pixelRect(ctx, x - ringWidth / 2, y + 12 + ringHeight / 2 - 3, ringWidth, 3, ringColor); pixelRect(ctx, x - ringWidth / 2, y + 12 - ringHeight / 2, 3, ringHeight, ringColor); pixelRect(ctx, x + ringWidth / 2 - 3, y + 12 - ringHeight / 2, 3, ringHeight, ringColor);
    ctx.globalAlpha = fade * .2; pixelRect(ctx, x - 13 - progress * 8, y + 8, 26 + progress * 16, 8, "#3b281d");
    if (pulse.precision) { ctx.globalAlpha = fade * .82; pixelRect(ctx, x - 2, y - 13 - progress * 8, 4, 17, "#fff4bd"); pixelRect(ctx, x - 2, y + 10, 4, 17 + progress * 8, "#fff4bd"); pixelRect(ctx, x - 22 - progress * 8, y + 2, 17, 4, "#fff4bd"); pixelRect(ctx, x + 6, y + 2, 17 + progress * 8, 4, "#fff4bd"); }
  }
  ctx.restore();
}

function drawTreasureDrops(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, time: number): void {
  const items = TREASURES.filter((item) => state.inventory[item.id] > 0).slice(0, 8);
  items.forEach((item, index) => { const x = Math.round(field.x + (.12 + fract(index * .283) * .72) * field.w), y = Math.round(field.y + (.22 + fract(index * .417) * .58) * field.h), lift = Math.round((Math.sin(time * 5 + index) + 1) * 1.2); ctx.save(); ctx.translate(x - 5, y - 5 - lift); for (const [row, line] of TREASURE_ICON_PATTERNS[item.id].entries()) for (const [column, value] of [...line].entries()) if (value === "#") pixelRect(ctx, column * 2 + 1, row * 2 + 2, 2, 2, "#33291f"); for (const [row, line] of TREASURE_ICON_PATTERNS[item.id].entries()) for (const [column, value] of [...line].entries()) if (value === "#") pixelRect(ctx, column * 2, row * 2, 2, 2, item.color); pixelRect(ctx, 2, 1, 2, 2, "#fff4bd"); ctx.restore(); });
}

function drawFloatingText(ctx: CanvasRenderingContext2D, field: Rect, items: FloatingDirt[]): void {
  ctx.save(); ctx.textAlign = "center";
  for (const item of items) { const tier = comboFeedbackTier(item.combo), x = Math.round(field.x + item.x * field.w), y = Math.round(field.y + (item.y - (1 - item.life) * (.09 + tier * .008)) * field.h), milestone = item.combo === 5 || item.combo === 12 || item.combo === 20; ctx.globalAlpha = Math.max(0, item.life); ctx.font = `800 ${17 + tier * 2}px ui-rounded, system-ui`; ctx.lineWidth = 4 + tier; ctx.strokeStyle = "rgba(48,34,22,.68)"; ctx.strokeText(`+${item.value}`, x, y); ctx.fillStyle = item.precision || tier >= 2 ? "#fff0a0" : "#fff3cb"; ctx.fillText(`+${item.value}`, x, y); if (milestone) { ctx.font = "900 11px ui-rounded, system-ui"; ctx.lineWidth = 3; ctx.strokeText(`连击 ${item.combo}`, x, y - 20 - tier * 2); ctx.fillStyle = "#efc96d"; ctx.fillText(`连击 ${item.combo}`, x, y - 20 - tier * 2); } }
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
  const x = Math.round(field.x + point.x * field.w), y = Math.round(field.y + point.y * field.h), bob = Math.round(Math.sin(time * 8) * 1.5), glove = tool ? "#fff0bf" : "rgba(255,245,218,.82)"; ctx.save(); ctx.translate(x + 7, y + 7 + bob); ctx.scale(1.5, 1.5); pixelRect(ctx, -5, -13, 9, 17, "#352c24"); pixelRect(ctx, -3, -11, 5, 13, glove); pixelRect(ctx, 2, -8, 5, 12, "#352c24"); pixelRect(ctx, 3, -6, 3, 9, glove); pixelRect(ctx, 5, -4, 5, 10, "#352c24"); pixelRect(ctx, 6, -2, 3, 7, glove); pixelRect(ctx, -3, 2, 12, 7, "#352c24"); pixelRect(ctx, -1, 3, 8, 4, glove); ctx.scale(2 / 3, 2 / 3);
  if (tool) { ctx.font = "700 11px system-ui"; ctx.textAlign = "left"; const label = `${toolName(tool.kind)} · 点击翻土`; const measure = ctx.measureText(label).width; ctx.fillStyle = "rgba(49,37,25,.9)"; ctx.beginPath(); ctx.roundRect(18, -15, measure + 18, 26, 7); ctx.fill(); ctx.fillStyle = "#fff0c8"; ctx.fillText(label, 27, 3); }
  ctx.restore();
}

function smoothstep(edge0: number, edge1: number, value: number): number { const x = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0))); return x * x * (3 - 2 * x); }
function fract(value: number): number { return value - Math.floor(value); }
export function positiveModulo(value: number, divisor: number): number { return ((value % divisor) + divisor) % divisor; }
function tileNoise(value: number, salt = 0): number { return fract(Math.sin((value + 1) * 12.9898 + salt * 78.233) * 43758.5453); }
function lighten(hex: string, amount: number): string { const value = Number.parseInt(hex.slice(1), 16), r = Math.min(255, (value >> 16) + amount), g = Math.min(255, ((value >> 8) & 255) + amount), b = Math.min(255, (value & 255) + amount); return `rgb(${r} ${g} ${b})`; }
