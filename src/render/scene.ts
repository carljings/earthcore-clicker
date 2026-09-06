import { LAYERS, TREASURES } from "../game/content";
import { comboFeedbackTier, getAutoWorkerContributions, getStats } from "../game/math";
import { TREASURE_ICON_PATTERNS } from "../game/treasure-icons";
import { getTerrainStageHealth, isTerrainTileDepleted } from "../game/terrain";
import type { AutoStrikeTarget, DrillPoint, GameState, TerrainStage, TerrainTile, ToolId } from "../game/types";
import { ParticleField } from "./particles";
import { drawPixelSprite, getPixelToolSprite } from "./pixel-sprites";
import { diggableToolLanding, terrainBoundaryEdges, terrainGridLayout, terrainTileCenter, terrainTileIndexAtPoint } from "./terrain-grid";
import { chooseNearestOtherTool, hitTestYardTool, interpolateToolJump, layoutYardTools, nextToolJumpPoint, toolName, type YardTool } from "./tool-yard";

/**
 * DIRECTION CONTRACT — user-pinned direction, seed 08365aef
 * THESIS: The same physical tools belong to the player and the crew; the field, not the dashboard, is the game.
 * OWN-WORLD: Fresh pixel grass, continuous earth, graphite equipment panels, ivory labels, gold readiness and mint completion.
 * STORY: Start with one spoon, fill the yard with tools, then watch a small crew turn the player's manual ritual into a living machine.
 * FIRST VIEWPORT: Most of the screen is active soil. Dirt sits at the upper-left edge of play; the shop is one narrow right-hand dock; owned upgrades all contribute while sprites are capped for readability.
 * FORM: A continuous shared-tool field with a compact equipment dock; seed 08365aef.
 * FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
 */

interface Rect { x: number; y: number; w: number; h: number; }
interface WorkerPose { x: number; y: number; target: YardTool; striking: number; facing: number; step: number; duty?: number; contactProgress?: number; }
interface WorkerAgent { position: DrillPoint; from: DrillPoint; targetPoint: DrillPoint; targetId: string; phase: "walk" | "strike"; progress: number; didJump: boolean; distanceWalked: number; walkElapsed: number; contact?: YardTool; }
type DiggingCrew = "crawler" | "badger" | "sporeling" | "golem";
interface FloatingDirt extends DrillPoint { value: number; life: number; precision: boolean; combo: number; }
interface ImpactPulse extends DrillPoint { age: number; burst: boolean; marked: boolean; markGround: boolean; precision: boolean; automatic: boolean; color: string; secondaryColor: string; power: number; combo: number; }
interface ToolJump { from: DrillPoint; to: DrillPoint; }
interface ToolDrawState { hovered: boolean; manualProgress?: number; workerStrike: number; drop: number; reduced: boolean; jump?: ToolJump; crowdScale: number; fieldScale: number; }
export interface AutoContact extends DrillPoint { tileIndex: number; material: TerrainStage; tool: ToolId; }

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
  private lastManualToolId?: string;
  private manualHighlightDuration = 0;
  private readonly workerStrikes = new Map<string, number>();
  private readonly toolSwings = new Map<string, number>();
  private readonly toolPositions = new Map<string, DrillPoint>();
  private readonly toolJumps = new Map<string, ToolJump>();
  private readonly toolJumpCounts = new Map<string, number>();
  private readonly toolDrops = new Map<string, number>();
  private readonly workerAgents = new Map<number, WorkerAgent>();
  private readonly badgerAgents = new Map<number, WorkerAgent>();
  private readonly sporelingAgents = new Map<number, WorkerAgent>();
  private readonly golemAgents = new Map<number, WorkerAgent>();
  private crewPoses: Record<DiggingCrew, WorkerPose[]> = { crawler: [], badger: [], sporeling: [], golem: [] };
  private crewRouteSequence = 0;
  private activeToolId?: string;
  private activeContactPoint?: DrillPoint;
  private lastManualPressAge = Number.POSITIVE_INFINITY;
  private autoTargets: AutoStrikeTarget[] = [];
  private readonly autoContacts: AutoContact[] = [];
  private readonly autoImpactTimes = new Map<number, number>();
  private knownToolIds = new Set<string>();
  private readonly groundSurfaces = new Map<TerrainStage, HTMLCanvasElement>();

  constructor(private readonly canvas: HTMLCanvasElement, initialState: GameState) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is not available.");
    this.context = context;
    this.state = initialState;
  }

  setState(state: GameState): void { this.state = state; }
  setReducedMotion(enabled: boolean): void { this.reducedMotion = enabled; }
  getAutoTargets(): AutoStrikeTarget[] { return this.autoTargets.map((target) => ({ ...target })); }
  drainAutoContacts(): AutoContact[] { return this.autoContacts.splice(0); }

  isCacheTarget(point?: DrillPoint): boolean {
    const { width, height } = this.canvas.getBoundingClientRect();
    return hitTestCache(point, width, height, this.state.sealedCaches, this.state.layerIndex >= LAYERS.length);
  }

  resolveDigTarget(point?: DrillPoint): DrillPoint | undefined {
    const tools = this.yardTools(), tool = point ? this.hitToolAt(tools, point) : tools[0];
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
    if (!point || this.isCacheTarget(point)) { this.hoveredToolId = undefined; return; }
    const tool = this.hitToolAt(this.yardTools(), point);
    this.hoveredToolId = tool?.id;
  }

  hit(point: DrillPoint): { precision: boolean; multiplier: number; point: DrillPoint; tileIndex: number; depleted: boolean; tool?: ToolId; impactDelayMs: number } | null {
    const tools = this.yardTools(), tool = this.activeToolId ? tools.find((entry) => entry.id === this.activeToolId) ?? null : this.hitToolAt(tools, point);
    if (!tool) return null;
    this.lastManualToolId = tool.id;
    this.manualHighlightDuration = this.reducedMotion ? .18 : toolSwingDuration(tool.kind);
    this.lastManualPressAge = 0;
    const jump = this.startToolJump(tool, this.activeContactPoint);
    const tileIndex = terrainTileIndexAtPoint(jump.from, this.canvas.clientWidth, this.canvas.clientHeight), impact = terrainTileCenter(tileIndex, this.canvas.clientWidth, this.canvas.clientHeight), depleted = isTerrainTileDepleted(this.state, tileIndex);
    const precision = getVeins(this.state).some((vein) => Math.hypot(vein.x - impact.x, vein.y - impact.y) < .075);
    const multiplier = tool?.power ?? 1, combo = Math.min(40, Math.floor(this.state.combo) + 1), impactPower = tool ? toolImpactProfile(tool.kind).shake : 1, palette = terrainImpactPalette(this.state.terrain[tileIndex]?.stage ?? 0), showFeedback = !depleted || this.state.awaitingDescent;
    if (showFeedback) this.impactPulses.push({ ...impact, age: 0, burst: this.reducedMotion, marked: false, markGround: true, precision, automatic: false, color: palette.primary, secondaryColor: precision ? "#fff1a8" : palette.secondary, power: impactPower, combo });
    if (this.impactPulses.length > 16) this.impactPulses.shift();
    return { precision, multiplier, point: impact, tileIndex, depleted, tool: tool?.kind, impactDelayMs: this.reducedMotion ? 0 : Math.round(TOOL_IMPACT_SECONDS * 1000) };
  }

  showDigIncome(point: DrillPoint, amount: number, precision: boolean, combo: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.floatingText.push({ ...point, value: Math.round(amount), life: 1, precision, combo: Math.min(40, Math.floor(combo)) });
  }

  advance(delta: number): void {
    this.autoContacts.length = 0;
    this.time += delta;
    this.updateTransient(delta);
    this.workerStrikes.clear();
    if (getStats(this.state).atCore) {
      this.autoTargets = [];
      this.crewPoses = { crawler: [], badger: [], sporeling: [], golem: [] };
      return;
    }
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, tools = this.yardTools();
    this.registerNewTools(tools);
    if (!this.state.awaitingDescent && this.state.layerIndex < LAYERS.length && this.state.terrain.some((tile) => tile.stage < 4)) {
      for (const tool of tools) if (!this.toolJumps.has(tool.id) && isTerrainTileDepleted(this.state, terrainTileIndexAtPoint(tool, w, h))) this.startToolJump(tool);
    }
    const workerPoses = this.updateCrewAgents(tools, delta, "crawler"), badgerPoses = this.updateCrewAgents(tools, delta, "badger"), sporelingPoses = this.updateCrewAgents(tools, delta, "sporeling"), golemPoses = this.updateCrewAgents(tools, delta, "golem");
    this.crewPoses = { crawler: workerPoses, badger: badgerPoses, sporeling: sporelingPoses, golem: golemPoses };
    for (const pose of [...workerPoses, ...badgerPoses, ...sporelingPoses, ...golemPoses]) if (pose.striking > 0) this.workerStrikes.set(pose.target.id, Math.max(this.workerStrikes.get(pose.target.id) ?? 0, pose.striking));
    const contributions = getAutoWorkerContributions(this.state), crawlerTiming = crawlerMotionTiming(this.state);
    this.autoTargets = summarizeAutoStrikes([
      { poses: workerPoses, contribution: contributions.crawler, duty: crawlerTiming.duty },
      { poses: sporelingPoses, contribution: contributions.sporeling, duty: .32 },
      { poses: golemPoses, contribution: contributions.golem, duty: .28 },
      { poses: badgerPoses, contribution: contributions.badger, duty: .34 }
    ], w, h);
    this.emitAutomaticImpacts();
  }

  draw(): void {
    const rect = this.canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1, width = Math.max(1, Math.floor(rect.width * ratio)), height = Math.max(1, Math.floor(rect.height * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; this.groundSurfaces.clear(); }
    const ctx = this.context, w = rect.width, h = rect.height, field = { x: 0, y: 0, w, h }, layer = LAYERS[Math.min(this.state.layerIndex, LAYERS.length - 1)], stats = getStats(this.state);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const shake = Math.max(0, ...this.impactPulses.map((pulse) => pulse.automatic ? 0 : impactShakeStrength(pulse.age, pulse.power, pulse.combo, pulse.precision, this.reducedMotion)));
    ctx.save(); if (shake > 0) ctx.translate(Math.round(Math.sin(this.time * 137) * shake), Math.round(Math.cos(this.time * 173) * shake * .62));
    drawGround(ctx, field, this.state, (stage) => this.groundSurface(stage, field));
    if (stats.atCore) {
      drawDepthRibbon(ctx, field, layer, this.state, 0, stats.depthKm, false);
      ctx.restore(); return;
    }
    drawEventAtmosphere(ctx, field, this.state.activeEvent, this.time, this.reducedMotion);
    drawImpactMarks(ctx, field, this.impactMarks);
    drawImpactPulses(ctx, field, this.impactPulses, this.reducedMotion);
    drawVeins(ctx, field, this.state, this.time, this.reducedMotion);

    const tools = this.yardTools(), { crawler: workerPoses, badger: badgerPoses, sporeling: sporelingPoses, golem: golemPoses } = this.crewPoses;
    // Helpers stand behind their tools; even a busy crew cannot cover a clickable head.
    const fieldScale = yardPresentationScale(w, h, tools.length, this.state.workers), toolDraws = toolPaintOrder(tools, this.hoveredToolId, this.manualForegroundTool()).map((tool) => ({ tool, drawState: this.toolDrawState(tool, tools.length, fieldScale) }));
    drawCrew(ctx, field, this.state, workerPoses, badgerPoses, sporelingPoses, golemPoses, this.time, this.reducedMotion, fieldScale);
    for (const { tool, drawState } of toolDraws) if (!drawState.hovered) drawTool(ctx, field, tool, drawState);
    drawCrewHands(ctx, field, [["crawler", workerPoses], ["badger", badgerPoses], ["sporeling", sporelingPoses], ["golem", golemPoses]], this.reducedMotion, fieldScale, (tool, progress) => {
      const drawState = this.toolDrawState(tool, tools.length, fieldScale);
      return toolVisualPose(tool, field, progress <= .34 ? drawState : { ...drawState, manualProgress: undefined, workerStrike: 0, drop: 0 });
    });
    for (const { tool, drawState } of toolDraws) if (drawState.hovered) drawTool(ctx, field, tool, drawState);
    const cacheHovered = hitTestCache(this.aimPoint, w, h, this.state.sealedCaches);
    drawCache(ctx, field, this.state.sealedCaches, this.time, this.reducedMotion, cacheHovered);
    drawTreasureDrops(ctx, field, this.state, this.time);
    drawFloatingText(ctx, field, this.floatingText);
    this.particles.draw(ctx);

    const isBoss = this.state.blockIndex === layer.blocks - 1 && !this.state.awaitingDescent && !stats.atCore;
    if (isBoss) drawBossCore(ctx, field, layer.accent, this.time, this.reducedMotion);
    drawDepthRibbon(ctx, field, layer, this.state, stats.blockMaxHealth, stats.depthKm, isBoss);
    if (this.aimPoint) { const press = this.reducedMotion || this.lastManualPressAge >= .156 ? 0 : Math.sin(this.lastManualPressAge / .156 * Math.PI); drawPointer(ctx, field, this.aimPoint, cacheHovered ? undefined : tools.find((tool) => tool.id === this.hoveredToolId), this.time, press); }
    ctx.restore();
  }

  private canvasAspect(): number { return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight); }

  private manualForegroundTool(): string | undefined { return this.activeToolId ?? (this.lastManualPressAge < this.manualHighlightDuration ? this.lastManualToolId : undefined); }

  private toolDrawState(tool: YardTool, count: number, fieldScale: number): ToolDrawState {
    return { hovered: tool.id === this.hoveredToolId || tool.id === this.manualForegroundTool(), manualProgress: this.toolSwings.get(tool.id), workerStrike: this.workerStrikes.get(tool.id) ?? 0, drop: this.toolDrops.get(tool.id) ?? 0, reduced: this.reducedMotion, jump: this.toolJumps.get(tool.id), crowdScale: Math.max(.8, 1 - Math.max(0, count - 12) * .006), fieldScale };
  }

  private hitToolAt(tools: YardTool[], point: DrillPoint): YardTool | null {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight, field = { x: 0, y: 0, w: width, h: height }, fieldScale = yardPresentationScale(width, height, tools.length, this.state.workers);
    if (width < 600) {
      // Resolve overlapping painted silhouettes in their visible order before using the touch margin.
      for (const tool of toolPaintOrder(tools, this.hoveredToolId, this.manualForegroundTool()).reverse()) {
        const visual = toolVisualPose(tool, field, this.toolDrawState(tool, tools.length, fieldScale)), x = (point.x * width - visual.x) / visual.scale, y = (point.y * height - visual.y) / visual.scale, spriteScale = tool.kind === "extractor" ? 2.05 : 2.2;
        const localX = (x * Math.cos(visual.rotation) + y * Math.sin(visual.rotation)) / spriteScale, localY = (-x * Math.sin(visual.rotation) + y * Math.cos(visual.rotation)) / spriteScale;
        if (getPixelToolSprite(tool.kind).some((pixel) => localX >= pixel.x && localX <= pixel.x + pixel.width && localY >= pixel.y && localY <= pixel.y + pixel.height)) return tool;
      }
    }
    const visibleTools = tools.map((tool) => {
      const visual = toolVisualPose(tool, field, this.toolDrawState(tool, tools.length, fieldScale));
      return { ...tool, y: visual.y / Math.max(1, height), hitRadius: width < 600 ? Math.max(22 / Math.max(1, height), 22 * .55 / Math.max(1, width), tool.hitRadius * visual.scale) : tool.hitRadius };
    });
    const hit = hitTestYardTool(visibleTools, point, this.canvasAspect());
    return tools.find((tool) => tool.id === hit?.id) ?? null;
  }

  private groundSurface(stage: TerrainStage, field: Rect): HTMLCanvasElement {
    let surface = this.groundSurfaces.get(stage);
    if (!surface) {
      surface = this.canvas.ownerDocument.createElement("canvas"); surface.width = Math.ceil(field.w); surface.height = Math.ceil(field.h);
      const context = surface.getContext("2d")!;
      if (stage === 0) drawGrassBackdrop(context, field, 0, true); else drawGroundMaterial(context, field, stage);
      this.groundSurfaces.set(stage, surface);
    }
    return surface;
  }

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
    this.lastManualPressAge += delta;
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
    const jumpCount = (this.toolJumpCounts.get(tool.id) ?? 0) + 1, proposed = nextToolJumpPoint(tool, jumpCount, contact), field = this.canvas.getBoundingClientRect();
    const blocked = [...this.canvas.parentElement?.querySelectorAll<HTMLElement>(".stage-actions, .left-column, .descend-button:not([hidden])") ?? []].filter((element) => element.offsetHeight > 0).map((element) => { const rect = element.getBoundingClientRect(); return { x: rect.left - field.left, y: rect.top - field.top, w: rect.width, h: rect.height }; });
    const occupied = this.yardTools().filter((entry) => entry.id !== tool.id).map((entry) => this.toolJumps.get(entry.id)?.to ?? entry);
    const destination = this.state.awaitingDescent ? proposed : spacedToolLanding(proposed, this.state.terrain, occupied, blocked, field.width, field.height, tool), jump = { from: { x: tool.x, y: tool.y }, to: destination };
    this.toolJumps.set(tool.id, jump); this.toolJumpCounts.set(tool.id, jumpCount); this.toolSwings.set(tool.id, 0); return jump;
  }

  private updateCrewAgents(tools: YardTool[], delta: number, kind: DiggingCrew): WorkerPose[] {
    const agents = kind === "crawler" ? this.workerAgents : kind === "badger" ? this.badgerAgents : kind === "sporeling" ? this.sporelingAgents : this.golemAgents;
    const count = Math.min(({ crawler: 12, badger: 6, sporeling: 10, golem: 4 })[kind], Math.max(0, Math.floor(this.state.workers[kind])));
    for (const index of agents.keys()) if (index >= count) agents.delete(index);
    if (tools.length === 0) { agents.clear(); return []; }
    const poses: WorkerPose[] = [], timing = crewMotionTiming(this.state, kind), stepDelta = Math.min(.06, Math.max(0, delta));
    for (let index = 0; index < count; index += 1) {
      const settledTools = tools.filter((tool) => !this.toolJumps.has(tool.id));
      let agent = agents.get(index), target = agent ? tools.find((tool) => tool.id === agent?.targetId) : undefined;
      if (!agent) {
        const start = kind === "badger" ? badgerSpawnPoint(index) : workerSpawnPoint(index + (kind === "sporeling" ? 4 : kind === "golem" ? 6 : 0));
        const route = this.retargetCrew(start, tools); if (!route) continue;
        agent = { position: { ...start }, ...route, phase: "walk", progress: 0, didJump: false, distanceWalked: index * .017, walkElapsed: 0 };
        agents.set(index, agent); target = route.target;
      }
      if (agent.phase === "walk") {
        agent.walkElapsed += stepDelta;
        if (!target || this.toolJumps.has(target.id) && settledTools.length > 0) {
          const route = this.retargetCrew(agent.position, tools, agent); if (!route) continue;
          Object.assign(agent, route); target = route.target;
        }
        agent.targetPoint = { x: target.x, y: target.y };
        const pathDistance = Math.hypot(agent.targetPoint.x - agent.from.x, agent.targetPoint.y - agent.from.y), speed = Math.max(.16, Math.min(.66, pathDistance / timing.walkSeconds));
        const next = advanceCrewPosition(agent.position, agent.targetPoint, speed * stepDelta), walked = Math.hypot(next.x - agent.position.x, next.y - agent.position.y);
        agent.distanceWalked += walked;
        const facing = target.x >= agent.position.x ? 1 : -1, step = this.reducedMotion || walked < .00001 ? 0 : Math.sin(agent.distanceWalked * 24 * Math.PI * 2);
        agent.position = next; poses.push({ ...next, target, striking: 0, facing, step });
        if (!this.toolJumps.has(target.id) && Math.hypot(next.x - target.x, next.y - target.y) < .002) {
          agent.position = { ...agent.targetPoint }; agent.phase = "strike"; agent.progress = 0; agent.didJump = false;
          // Keep the hit at this contact tile even when the tool subsequently flies away.
          agent.contact = { ...target };
        }
        continue;
      }
      const contact = agent.contact ?? target; if (!contact) continue;
      const strikeDelta = Math.min(stepDelta, (1 - agent.progress) * timing.strikeSeconds);
      // Work starts on the first contact frame; a strong crew may clear this tile before the jump.
      if (agent.progress === 0 && strikeDelta > 0) {
        const tileIndex = terrainTileIndexAtPoint(contact, this.canvas.clientWidth, this.canvas.clientHeight), tile = this.state.terrain[tileIndex];
        if (tile && tile.stage < 4) this.autoContacts.push({ x: contact.x, y: contact.y, tileIndex, material: tile.stage, tool: contact.kind });
      }
      agent.progress = Math.min(1, agent.progress + stepDelta / timing.strikeSeconds);
      if (!agent.didJump && agent.progress >= .32) {
        // Another click may already have moved this tool, especially with reduced motion.
        // Finish this contact animation without starting a new jump at an obsolete position.
        if (target && Math.hypot(target.x - contact.x, target.y - contact.y) < .002) this.startToolJump(target);
        agent.didJump = true;
      }
      const striking = this.reducedMotion ? .2 : Math.sin(agent.progress * Math.PI), facing = contact.x >= agent.position.x ? 1 : -1;
      // Release work accrued on this actual route across the contact animation.
      // The fractional final frame prevents faster/shorter routes inflating displayed DPS.
      const duty = stepDelta > 0 ? 1 / (1 + agent.walkElapsed / timing.strikeSeconds * strikeDelta / stepDelta) : undefined;
      poses.push({ ...agent.position, target: contact, striking, facing: kind === "sporeling" ? -1 : facing, step: 0, duty, contactProgress: agent.progress });
      if (agent.progress >= 1) {
        const route = this.retargetCrew(agent.position, this.yardTools(), agent);
        if (route) Object.assign(agent, route, { phase: "walk", progress: 0, didJump: false, contact: undefined, walkElapsed: 0 });
      }
    }
    return poses;
  }

  private retargetCrew(position: DrillPoint, tools: YardTool[], current?: WorkerAgent): ReturnType<typeof continuousCrewRetarget> {
    const diggable = tools.filter((tool) => this.state.awaitingDescent || !isTerrainTileDepleted(this.state, terrainTileIndexAtPoint(tool, this.canvas.clientWidth, this.canvas.clientHeight)));
    const pool = diggable.length ? diggable : tools, settled = pool.filter((tool) => !this.toolJumps.has(tool.id)), reservations = new Map<string, number>();
    for (const agents of [this.workerAgents, this.badgerAgents, this.sporelingAgents, this.golemAgents]) for (const agent of agents.values()) {
      if (agent !== current) reservations.set(agent.targetId, (reservations.get(agent.targetId) ?? 0) + 1);
    }
    return continuousCrewRetarget(position, settled.length ? settled : pool, current?.targetId, reservations, fract(++this.crewRouteSequence * .61803398875));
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

/** Prefer free ground around the authored jump, but never exclude a remaining edge tile. */
export function spacedToolLanding(proposed: DrillPoint, terrain: readonly TerrainTile[], occupied: readonly DrillPoint[], blocked: readonly Rect[], width: number, height: number, from?: DrillPoint): DrillPoint {
  const preferred = diggableToolLanding(proposed, terrain, width, height), layout = terrainGridLayout(width, height);
  const minimumTravel = from ? Math.hypot((proposed.x - from.x) * width, (proposed.y - from.y) * height) * .85 : 0;
  const score = (point: DrillPoint): number => {
    const x = point.x * width, y = point.y * height;
    let value = Math.hypot((point.x - proposed.x) * width, (point.y - proposed.y) * height) * .18;
    // A crowded landing should send the tool around the obstruction, not back to its feet.
    if (from) value += Math.max(0, minimumTravel - Math.hypot(x - from.x * width, y - from.y * height)) * 1.2;
    for (const other of occupied) value += Math.max(0, 44 - Math.hypot(x - other.x * width, y - other.y * height)) * 3;
    for (const rect of blocked) if (x > rect.x - 22 && x < rect.x + rect.w + 22 && y > rect.y - 32 && y < rect.y + rect.h + 28) value += 600;
    if (x < 22 || x > width - 22 || y < 34 || y > height - 32) value += 120;
    return value;
  };
  let result = preferred, best = score(preferred);
  if (best < 8) return result;
  for (const [index, tile] of terrain.entries()) {
    if (tile.stage === 4) continue;
    const center = terrainTileCenter(index, width, height), inset = Math.min(14, layout.cell * .25);
    for (const [dx, dy] of [[0, 0], [-inset, -inset], [inset, -inset], [-inset, inset], [inset, inset]]) {
      const point = { x: center.x + dx / width, y: center.y + dy / height }, value = score(point);
      if (value < best) { result = point; best = value; }
    }
  }
  return result;
}

export interface AutoStrikePose { target: DrillPoint; striking: number; duty?: number; }
export interface AutoStrikeGroup { poses: readonly AutoStrikePose[]; contribution: number; duty: number; }

export function summarizeAutoStrikes(groups: readonly AutoStrikeGroup[], width: number, height: number): AutoStrikeTarget[] {
  const total = groups.reduce((sum, group) => sum + Math.max(0, group.contribution), 0); if (total <= 0) return [];
  const byTile = new Map<number, AutoStrikeTarget>();
  for (const group of groups) {
    if (group.contribution <= 0 || group.poses.length === 0) continue;
    for (const pose of group.poses) {
      if (!(pose.striking > .02) && pose.duty === undefined) continue;
      const duty = pose.duty ?? Math.max(.05, Math.min(1, group.duty)), weight = group.contribution / total / group.poses.length / duty;
      const tileIndex = terrainTileIndexAtPoint(pose.target, width, height), point = terrainTileCenter(tileIndex, width, height), existing = byTile.get(tileIndex);
      if (existing) existing.weight += weight; else byTile.set(tileIndex, { ...point, tileIndex, weight });
    }
  }
  return [...byTile.values()];
}

function drawGround(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, surface: (stage: TerrainStage) => HTMLCanvasElement): void {
  ctx.drawImage(surface(0), 0, 0);
  const layout = terrainGridLayout(field.w, field.h);
  // Each material is one clipped surface. Texture never restarts at logical cells.
  for (const stage of [1, 2, 3, 4] as const) {
    if (!state.terrain.some((tile) => tile.stage === stage)) continue;
    ctx.save(); ctx.beginPath();
    for (const [index, tile] of state.terrain.entries()) if (tile.stage === stage) {
      const x = Math.round(layout.startX + index % layout.columns * layout.cell), y = Math.round(layout.startY + Math.floor(index / layout.columns) * layout.cell);
      ctx.rect(x, y, Math.round(layout.startX + (index % layout.columns + 1) * layout.cell) - x, Math.round(layout.startY + (Math.floor(index / layout.columns) + 1) * layout.cell) - y);
    }
    ctx.clip(); ctx.drawImage(surface(stage), 0, 0); ctx.restore();
  }
  drawSurfaceGrain(ctx, field);
  for (const [index, tile] of state.terrain.entries()) {
    const column = index % layout.columns, row = Math.floor(index / layout.columns), maxHealth = getTerrainStageHealth(state.runRules)[tile.stage] || 1, damageProgress = tile.stage === 4 ? 1 : Math.max(0, Math.min(1, 1 - tile.health / maxHealth));
    const x = Math.round(layout.startX + column * layout.cell), y = Math.round(layout.startY + row * layout.cell), side = Math.ceil(layout.cell), edge = terrainBoundaryEdges(state.terrain, index, layout.columns);
    ctx.fillStyle = tile.stage === 4 ? "rgba(9,14,20,.48)" : "rgba(49,35,26,.25)";
    if (edge.top) ctx.fillRect(x, y, side, 4);
    if (edge.left) ctx.fillRect(x, y, 2, side);
    ctx.fillStyle = tile.stage === 4 ? "rgba(140,151,157,.12)" : "rgba(251,222,156,.2)";
    if (edge.bottom) ctx.fillRect(x, y + side - 2, side, 2);
    if (edge.right) ctx.fillRect(x + side - 1, y, 1, side);
    if (tile.stage < 4 && damageProgress > .08) {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, side, side); ctx.clip();
      drawTileCracks(ctx, x, y, side, index, damageProgress, tile.stage === 3 ? "rgba(216,129,80,.48)" : "rgba(49,35,29,.38)"); ctx.restore();
    }
  }
  ctx.strokeStyle = "rgba(40,33,25,.46)"; ctx.lineWidth = 6; ctx.strokeRect(3, 3, field.w - 6, field.h - 6);
  ctx.strokeStyle = "rgba(255,242,200,.16)"; ctx.lineWidth = 1.5; ctx.strokeRect(8, 8, field.w - 16, field.h - 16);
}

function drawGrassBackdrop(ctx: CanvasRenderingContext2D, field: Rect, time: number, reduced: boolean): void {
  ctx.fillStyle = "#6fa45c"; ctx.fillRect(0, 0, field.w, field.h);
  drawSurfaceMottle(ctx, field, 3, "42,89,45", "157,195,119");
  drawFieldDebris(ctx, field);
  const count = Math.max(32, Math.min(150, Math.round(field.w * field.h / 6300)));
  for (let index = 0; index < count; index += 1) {
    const x = fract((index + 1) * .61803398875) * field.w, y = fract((index + 1) * .41421356237) * field.h;
    const sway = reduced ? 0 : Math.round(Math.sin(time * 1.4 + x * .009) * .65), height = 3 + index % 4;
    pixelRect(ctx, x - 5, y + 3, 12, 1, "rgba(41,87,42,.18)");
    pixelRect(ctx, x - 4 + sway, y + 3 - height, 2, height, "rgba(42,91,43,.38)");
    pixelRect(ctx, x + sway, y - height, 2, height + 3, "rgba(42,91,43,.42)");
    pixelRect(ctx, x + 4 + sway, y + 1, 2, 2, "rgba(42,91,43,.34)");
    if (index % 3 === 0) pixelRect(ctx, x + 1 + sway, y - height, 1, 3, "rgba(184,211,136,.28)");
  }
  for (let index = 0; index < 8; index += 1) { const x = fract((index + 4) * .754877666) * field.w, y = fract((index + 2) * .569840291) * field.h; pixelRect(ctx, x, y, 2, 2, "rgba(244,220,159,.44)"); }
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

function drawSurfaceMottle(ctx: CanvasRenderingContext2D, field: Rect, seed: number, shade: string, light: string): void {
  // Low-frequency variation spans the whole material; no giant ellipse or logical-cell tint.
  const step = 24;
  for (let y = 0; y < field.h; y += step) for (let x = 0; x < field.w; x += step) {
    const value = surfaceNoise(x / 165, y / 165, seed) * .76 + surfaceNoise(x / 68, y / 68, seed + 7) * .24 - .5;
    ctx.fillStyle = `rgba(${value < 0 ? shade : light},${Math.abs(value) * .18})`;
    ctx.fillRect(x, y, step, step);
  }
}

function surfaceNoise(x: number, y: number, seed: number): number {
  const column = Math.floor(x), row = Math.floor(y), tx = smoothstep(0, 1, fract(x)), ty = smoothstep(0, 1, fract(y));
  const a = tileNoise(column + row * 131, seed), b = tileNoise(column + 1 + row * 131, seed), c = tileNoise(column + (row + 1) * 131, seed), d = tileNoise(column + 1 + (row + 1) * 131, seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

function drawGroundMaterial(ctx: CanvasRenderingContext2D, field: Rect, stage: 1 | 2 | 3 | 4): void {
  ctx.fillStyle = ({ 1: "#a17b52", 2: "#946654", 3: "#424c4a", 4: "#18211f" })[stage];
  ctx.fillRect(0, 0, field.w, field.h);
  if (stage === 4) return;
  drawSurfaceMottle(ctx, field, stage + 9, "39,36,27", "216,192,152");
  if (stage === 2) {
    const height = 17, width = 38;
    for (let row = 0; row < field.h / height; row += 1) for (let column = -1; column < field.w / width; column += 1) {
      const x = column * width + row % 2 * width / 2, y = row * height, noise = tileNoise(row * 71 + column, 30);
      ctx.fillStyle = noise > .65 ? "#a87862" : noise < .3 ? "#9a6c59" : "#a1715c"; ctx.fillRect(x + 1, y + 1, width - 2, height - 2);
      ctx.fillStyle = "rgba(242,203,168,.16)"; ctx.fillRect(x + 2, y + 1, width - 4, 1);
      if (noise > .78) { ctx.fillStyle = "rgba(69,42,34,.16)"; ctx.fillRect(x + width * .6, y + 7, 6, 1); }
    }
  } else {
    const count = Math.round(field.w * field.h / (stage === 1 ? 2200 : 4200));
    for (let index = 0; index < count; index += 1) {
      const x = fract((index + 3) * .618033989) * field.w, y = fract((index + 7) * .414213562) * field.h;
      pixelRect(ctx, x, y, 3 + index % 5, 2, stage === 1 ? "rgba(66,43,30,.22)" : "rgba(168,191,173,.16)");
      if (stage === 3 && index % 7 === 0) {
        pixelLine(ctx, x, y, x + 9, y + 5, "rgba(202,117,76,.44)", 1);
        pixelLine(ctx, x + 9, y + 5, x + 15, y + 3, "rgba(202,117,76,.44)", 1);
      }
    }
  }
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
  striker: { lift: 104, squash: .86, shake: 1, duration: .78, airScale: .12, rebound: 5 },
  resonator: { lift: 56, squash: .84, shake: 1.16, duration: .64, airScale: .1, rebound: 4.5 },
  scanner: { lift: 48, squash: .83, shake: 1.3, duration: .6, airScale: .09, rebound: 4 },
  breaker: { lift: 38, squash: .79, shake: 1.52, duration: .56, airScale: .08, rebound: 3.5 },
  capacitor: { lift: 33, squash: .83, shake: 1.36, duration: .54, airScale: .07, rebound: 3 },
  extractor: { lift: 26, squash: .81, shake: 1.66, duration: .52, airScale: .06, rebound: 2.5 }
};
const TOOL_IMPACT_SECONDS = .07;

export function toolImpactProfile(kind: ToolId): ToolImpactProfile { return TOOL_IMPACT_PROFILES[kind]; }
export function toolSwingDuration(kind: ToolId): number { return TOOL_IMPACT_PROFILES[kind].duration; }

export function impactShakeStrength(age: number, power: number, combo: number, precision: boolean, reduced = false): number {
  if (reduced || !Number.isFinite(age)) return 0; const elapsed = age - TOOL_IMPACT_SECONDS; if (elapsed < 0 || elapsed >= .11) return 0;
  return (1 - elapsed / .11) * Math.max(.7, Math.min(1.8, power)) * (1 + comboFeedbackTier(combo) * .16) * (precision ? 1.25 : 1) * 2.15;
}

/** Fit the whole parabola below the canvas ceiling, leaving room for the rotating sprite. */
export function toolFlightLiftLimit(jump: ToolJump | undefined, height: number): number {
  if (!jump) return Number.POSITIVE_INFINITY;
  const from = Math.max(0, jump.from.y * height - 42), to = Math.max(0, jump.to.y * height - 42);
  return (Math.sqrt(from) + Math.sqrt(to)) ** 2 / 4;
}

export function toolMotionAt(manualProgress?: number, workerStrike = 0, reduced = false, kind: ToolId = "striker", liftLimit = Number.POSITIVE_INFINITY): { rotation: number; lift: number; scale: number } {
  if (reduced) return { rotation: 0, lift: 0, scale: 1 };
  const profile = toolImpactProfile(kind);
  if (manualProgress === undefined) { const strike = Math.max(0, Math.min(1, workerStrike)); return { rotation: strike * .62, lift: strike * profile.lift * .22, scale: 1 + strike * .07 }; }
  const progress = Math.max(0, Math.min(1, manualProgress)); if (progress >= 1) return { rotation: 0, lift: 0, scale: 1 };
  if (progress < .1) { const windup = smoothstep(0, .1, progress), compression = Math.sin(windup * Math.PI); return { rotation: -.16 * windup, lift: -3 * compression, scale: 1 - compression * .06 }; }
  if (progress < .76) { const flight = Math.max(0, Math.min(1, (progress - .1) / .66)), arch = 4 * flight * (1 - flight), turn = smoothstep(0, 1, flight); return { rotation: -.16 + turn * (Math.PI * 2 + .16), lift: arch * Math.min(profile.lift, liftLimit), scale: 1 + arch * profile.airScale }; }
  if (progress < .84) return { rotation: Math.PI * 2, lift: 0, scale: 1 - Math.sin((progress - .76) / .08 * Math.PI) * (1 - profile.squash) };
  const settle = smoothstep(.84, 1, progress), rebound = Math.sin(settle * Math.PI); return { rotation: Math.PI * 2 - rebound * .06, lift: rebound * profile.rebound, scale: 1 + rebound * .05 };
}

export function yardPresentationScale(width: number, height: number, toolCount: number, workers: GameState["workers"]): number {
  if (width >= 600) return 1;
  const limits = { crawler: 12, badger: 6, sporeling: 10, golem: 4, rootkeeper: 4, hauler: 6, surveyor: 4, engineer: 3, archivist: 3 };
  const crewCount = (Object.keys(limits) as Array<keyof typeof limits>).reduce((sum, kind) => sum + Math.min(limits[kind], Math.max(0, Math.floor(workers[kind]))), 0);
  return Math.max(.62, Math.min(1, Math.sqrt(Math.max(1, width * height) / (Math.max(1, toolCount + crewCount) * 13_000))));
}

export function toolPaintOrder(tools: YardTool[], hoveredId?: string, manualId?: string): YardTool[] {
  const priority = (tool: YardTool) => tool.id === manualId ? 2 : tool.id === hoveredId ? 1 : 0;
  return [...tools].sort((a, b) => priority(a) - priority(b) || a.y - b.y);
}

export function toolVisualPose(tool: YardTool, field: Rect, state: ToolDrawState) {
  const x = field.x + tool.x * field.w, baseY = field.y + tool.y * field.h, dropOffset = state.reduced ? 0 : state.drop * state.drop * 72, liftLimit = toolFlightLiftLimit(state.jump, field.h), motion = toolMotionAt(state.manualProgress, state.workerStrike, state.reduced, tool.kind, liftLimit), y = baseY - dropOffset - motion.lift;
  const scale = (state.hovered ? 1.1 : state.crowdScale) * state.fieldScale * (state.drop > 0 ? .9 + (1 - state.drop) * .1 : 1) * motion.scale;
  return { x, baseY, y, dropOffset, liftLimit, motion, scale, rotation: tool.angle + motion.rotation };
}

function drawTool(ctx: CanvasRenderingContext2D, field: Rect, tool: YardTool, state: ToolDrawState): void {
  const { x, baseY, y, dropOffset, liftLimit, motion, scale, rotation } = toolVisualPose(tool, field, state);
  ctx.save(); ctx.translate(Math.round(x), Math.round(baseY + 18 * state.fieldScale)); ctx.scale(state.fieldScale * Math.max(.5, 1 - motion.lift / 120), state.fieldScale * Math.max(.64, 1 - motion.lift / 180)); ctx.globalAlpha = Math.max(.07, .27 - motion.lift / 330); pixelRect(ctx, -14, -4, 32, 7, "#1b2b1f"); pixelRect(ctx, -9, 3, 22, 2, "rgba(27,43,31,.4)"); ctx.restore();
  if (state.manualProgress !== undefined && state.manualProgress > .18 && state.manualProgress < .76 && !state.reduced && state.jump) {
    for (const trail of [{ offset: .045, alpha: .14 }, { offset: .09, alpha: .055 }]) {
      const progress = Math.max(.1, state.manualProgress - trail.offset), ghost = toolMotionAt(progress, 0, false, tool.kind, liftLimit), point = interpolateToolJump(state.jump.from, state.jump.to, progress);
      ctx.save(); ctx.globalAlpha = trail.alpha; ctx.translate(Math.round(field.x + point.x * field.w), Math.round(field.y + point.y * field.h - dropOffset - ghost.lift)); ctx.scale(scale / motion.scale * ghost.scale, scale / motion.scale * ghost.scale); ctx.rotate(tool.angle + ghost.rotation); drawToolShape(ctx, tool.kind); ctx.restore();
    }
  }
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.rotate(rotation);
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

export function continuousCrewRetarget(position: DrillPoint, tools: YardTool[], previousTargetId?: string, reservations?: ReadonlyMap<string, number>, variation = 0): { from: DrillPoint; targetPoint: DrillPoint; targetId: string; target: YardTool } | null {
  let target = chooseNearestOtherTool(tools, position, previousTargetId) ?? tools[0];
  if (reservations && tools.length > 1) {
    const alternatives = tools.filter((tool) => tool.id !== previousTargetId), pool = alternatives.length ? alternatives : tools;
    const leastBusy = Math.min(...pool.map((tool) => reservations.get(tool.id) ?? 0));
    const free = pool.filter((tool) => (reservations.get(tool.id) ?? 0) === leastBusy).map((tool) => ({ tool, distance: Math.hypot(tool.x - position.x, tool.y - position.y) })).sort((a, b) => a.distance - b.distance);
    const nearby = free.filter((entry) => entry.distance <= free[0].distance + .18).slice(0, 3), weights = nearby.map((entry) => 1 / (.06 + entry.distance) ** 2);
    let ticket = Math.max(0, Math.min(.999999, variation)) * weights.reduce((sum, weight) => sum + weight, 0);
    target = nearby[nearby.length - 1].tool;
    for (const [index, entry] of nearby.entries()) { ticket -= weights[index]; if (ticket <= 0) { target = entry.tool; break; } }
  }
  return target ? { from: { ...position }, targetPoint: { x: target.x, y: target.y }, targetId: target.id, target } : null;
}

function crawlerMotionTiming(state: GameState): { walkSeconds: number; strikeSeconds: number; duty: number } {
  const walkSeconds = Math.max(.58, 1.28 - state.skills.crew * .035 - state.workers.engineer * .015), strikeSeconds = Math.max(.3, .5 - state.skills.crew * .012);
  return { walkSeconds, strikeSeconds, duty: strikeSeconds / (walkSeconds + strikeSeconds) };
}

function crewMotionTiming(state: GameState, kind: DiggingCrew): { walkSeconds: number; strikeSeconds: number; duty: number } {
  if (kind === "crawler") return crawlerMotionTiming(state);
  const cycle = kind === "badger" ? Math.max(1.05, 2.15 - state.skills.crew * .055 - state.workers.engineer * .018) : kind === "sporeling" ? Math.max(.85, 1.6 - state.skills.crew * .035) : Math.max(1.7, 3 - state.skills.crew * .045);
  const duty = kind === "badger" ? .34 : kind === "sporeling" ? .32 : .28;
  return { walkSeconds: cycle * (1 - duty), strikeSeconds: cycle * duty, duty };
}

/** Follow a moving destination from the actual last position, with a bounded per-frame speed. */
export function advanceCrewPosition(position: DrillPoint, target: DrillPoint, maxDistance: number): DrillPoint {
  const dx = target.x - position.x, dy = target.y - position.y, distance = Math.hypot(dx, dy), step = Math.max(0, maxDistance);
  if (distance <= step) return { x: target.x, y: target.y };
  if (distance === 0 || step === 0) return { ...position };
  return { x: position.x + dx / distance * step, y: position.y + dy / distance * step };
}

export function visibleBadgerCount(level: number): number { return Math.min(6, Math.max(0, Math.floor(Number.isFinite(level) ? level : 0))); }

function drawCrew(ctx: CanvasRenderingContext2D, field: Rect, state: GameState, workers: WorkerPose[], badgers: WorkerPose[], sporelings: WorkerPose[], golems: WorkerPose[], time: number, reduced: boolean, scale: number): void {
  ctx.save(); ctx.scale(scale, scale); field = { x: field.x / scale, y: field.y / scale, w: field.w / scale, h: field.h / scale };
  for (const [index, worker] of workers.entries()) drawWorker(ctx, field.x + worker.x * field.w - 13, field.y + worker.y * field.h - 13 - index % 2 * 3, worker.facing, time + index, worker.striking, reduced, "#e7b95d", worker.step, worker.contactProgress !== undefined);
  for (const [index, badger] of badgers.entries()) drawBadger(ctx, field.x + badger.x * field.w - 17, field.y + badger.y * field.h - 10, badger.facing, time + index, badger.striking, reduced, badger.step);
  for (const [index, sporeling] of sporelings.entries()) drawSporeling(ctx, field.x + sporeling.x * field.w + 13, field.y + sporeling.y * field.h - 16, sporeling.facing, time + index, sporeling.striking, reduced, sporeling.step);
  for (const [index, golem] of golems.entries()) drawClayGolem(ctx, field.x + golem.x * field.w - 16, field.y + golem.y * field.h - 24, golem.facing, time + index, golem.striking, reduced, golem.step);
  for (let index = 0; index < Math.min(4, state.workers.rootkeeper); index += 1) { const angle = time * .16 + index * Math.PI * .5, x = field.x + (.5 + Math.cos(angle) * (.22 + index * .018)) * field.w, y = field.y + (.5 + Math.sin(angle) * (.16 + index * .012)) * field.h; drawRootkeeper(ctx, x, y, time + index, reduced); }
  for (let index = 0; index < Math.min(6, state.workers.hauler); index += 1) { const t = fract(time * .065 + index / 6), x = field.x + (t * 1.18 - .09) * field.w, y = field.y + field.h - 38 - index % 2 * 20; drawHauler(ctx, x, y, index, time, reduced); }
  for (let index = 0; index < Math.min(4, state.workers.surveyor); index += 1) { const x = field.x + field.w - 64 - index * 42, y = field.y + 72 + index % 2 * 26; drawSurveyor(ctx, x, y, time + index, reduced); }
  for (let index = 0; index < Math.min(3, state.workers.engineer); index += 1) drawForeman(ctx, field.x + field.w * .47 + index * 42, field.y + 58, time + index, reduced);
  for (let index = 0; index < Math.min(3, state.workers.archivist); index += 1) drawArchivist(ctx, field.x + field.w - 54 - index * 46, field.y + field.h - 62, time + index, reduced);
  ctx.restore();
}

/** Reach the real handle before launch, then open the hand and retract as the tool leaves. */
export function crewHandGesture(shoulder: DrillPoint, handle: DrillPoint, progress: number, reduced = false): { hand: DrillPoint; gripping: boolean } {
  const reach = reduced ? .85 : progress < .34 ? smoothstep(0, .26, progress) : 1 - smoothstep(.34, .76, progress);
  return { hand: { x: shoulder.x + (handle.x - shoulder.x) * reach, y: shoulder.y + (handle.y - shoulder.y) * reach }, gripping: progress >= .26 && progress <= .34 };
}

export function toolHandlePoint(visual: Pick<ReturnType<typeof toolVisualPose>, "x" | "y" | "rotation" | "scale">, kind: ToolId): DrillPoint {
  const distance = (kind === "extractor" ? 10 : 19.8) * visual.scale;
  return { x: visual.x + Math.sin(visual.rotation) * distance, y: visual.y - Math.cos(visual.rotation) * distance };
}

function drawCrewHands(ctx: CanvasRenderingContext2D, field: Rect, groups: Array<[DiggingCrew, WorkerPose[]]>, reduced: boolean, scale: number, visualFor: (tool: YardTool, progress: number) => ReturnType<typeof toolVisualPose>): void {
  ctx.save(); ctx.scale(scale, scale); field = { x: field.x / scale, y: field.y / scale, w: field.w / scale, h: field.h / scale };
  const offsets = { crawler: [-13, -13], badger: [-17, -10], sporeling: [13, -16], golem: [-16, -24] };
  for (const [kind, poses] of groups) for (const [index, pose] of poses.entries()) {
    if (pose.contactProgress === undefined) continue;
    const tool = pose.target, progress = pose.contactProgress, grip = toolHandlePoint(visualFor(tool, progress), tool.kind), handle = { x: grip.x / scale, y: grip.y / scale };
    const [offsetX, offsetY] = offsets[kind], shoulder = { x: field.x + pose.x * field.w + offsetX + (kind === "sporeling" ? -7 : 8), y: field.y + pose.y * field.h + offsetY - (kind === "crawler" ? index % 2 * 3 : 0) };
    const gesture = crewHandGesture(shoulder, handle, progress, reduced), skin = kind === "badger" ? "#b7a17f" : kind === "golem" ? "#a86f49" : "#f0d6a6";
    pixelLine(ctx, shoulder.x, shoulder.y, gesture.hand.x, gesture.hand.y, "#25231f", 6);
    pixelLine(ctx, shoulder.x + 1, shoulder.y + 1, gesture.hand.x + 1, gesture.hand.y + 1, skin, 3);
    pixelRect(ctx, gesture.hand.x - 4, gesture.hand.y - 4, 10, gesture.gripping ? 9 : 7, "#25231f");
    pixelRect(ctx, gesture.hand.x - 2, gesture.hand.y - 3, 6, gesture.gripping ? 7 : 5, skin);
    if (gesture.gripping) pixelRect(ctx, gesture.hand.x, gesture.hand.y, 5, 1, "#76553d");
  }
  ctx.restore();
}

function drawSporeling(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, _time: number, striking: number, reduced: boolean, gait = 0): void {
  const hop = reduced ? 0 : Math.round(Math.abs(gait) * 4 + striking * 5), outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(1.45, 1.45); drawPixelShadow(ctx, 22, 16); ctx.restore();
  ctx.save(); ctx.translate(Math.round(x), Math.round(y - hop)); ctx.scale(facing * 1.45, 1.45); ctx.imageSmoothingEnabled = false;
  pixelRect(ctx, -10, -11, 20, 5, outline); pixelRect(ctx, -13, -7, 26, 9, outline); pixelRect(ctx, -10, -9, 20, 8, "#d95f52"); pixelRect(ctx, -5, -8, 4, 3, "#fff0c7"); pixelRect(ctx, 4, -5, 3, 3, "#fff0c7");
  pixelRect(ctx, -7, 1, 14, 15, outline); pixelRect(ctx, -5, 2, 10, 12, "#ead7ae"); pixelRect(ctx, -3, 5, 2, 2, outline); pixelRect(ctx, 2, 5, 2, 2, outline); pixelRect(ctx, -8, 13, 6, 4, outline); pixelRect(ctx, 2, 13, 6, 4, outline); ctx.restore();
}

function drawClayGolem(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, _time: number, striking: number, reduced: boolean, gait = 0): void {
  const stride = reduced ? 0 : Math.round(gait * 3), stomp = reduced ? 0 : Math.round(Math.abs(gait) * 2), arm = Math.round(striking * 9) + stride, outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(1.4, 1.4); drawPixelShadow(ctx, 34, 23); ctx.restore();
  ctx.save(); ctx.translate(Math.round(x), Math.round(y - stomp)); ctx.scale(facing * 1.4, 1.4); ctx.imageSmoothingEnabled = false;
  pixelRect(ctx, -13, -18, 26, 17, outline); pixelRect(ctx, -10, -15, 20, 12, "#a86f49"); pixelRect(ctx, -6, -10, 4, 3, "#f2d46f"); pixelRect(ctx, 3, -10, 4, 3, "#f2d46f");
  pixelRect(ctx, -16, -2, 32, 22, outline); pixelRect(ctx, -13, 0, 26, 17, "#8d5e43"); pixelRect(ctx, -21, 1 + arm, 8, 15, outline); if (striking <= 0) pixelRect(ctx, 13, 1 - arm, 8, 15, outline); pixelRect(ctx, -11 + stride, 17 - Math.max(0, stride), 9, 7, outline); pixelRect(ctx, 2 - stride, 17 - Math.max(0, -stride), 9, 7, outline); ctx.restore();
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

function drawWorker(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, time: number, striking: number, reduced: boolean, coat = "#e7b95d", gait = 0, externalGrip = false): void {
  const step = reduced || striking > .05 ? 0 : gait, bob = reduced ? 0 : striking > 0 ? Math.round(Math.sin(time * 8) * 2) : -Math.round(Math.abs(step) * 3), stride = Math.round(step * 4), leftLift = Math.round(Math.max(0, step) * 4), rightLift = Math.round(Math.max(0, -step) * 4), armSwing = Math.round(step * 4), armReach = Math.round(striking * 7), outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(1.5, 1.5); drawPixelShadow(ctx, 20 + Math.abs(stride) * 2); ctx.restore();
  ctx.save(); ctx.translate(Math.round(x), Math.round(y + bob)); ctx.rotate(reduced ? 0 : step * facing * .045); ctx.scale(facing * 1.5, 1.5); ctx.imageSmoothingEnabled = false;
  if (Math.abs(step) > .72) pixelRect(ctx, step > 0 ? -11 : 7, 15, 5, 2, "rgba(225,193,125,.4)");
  pixelRect(ctx, -8 + stride, 9 - leftLift, 5, 7, outline); pixelRect(ctx, 3 - stride, 9 - rightLift, 5, 7, outline); pixelRect(ctx, -7 + stride, 9 - leftLift, 3, 5, "#5f4935"); pixelRect(ctx, 4 - stride, 9 - rightLift, 3, 5, "#5f4935");
  pixelRect(ctx, -12 - armSwing, -2, 5, 8, outline); pixelRect(ctx, -11 - armSwing, -1, 3, 6, "#e9bd82");
  pixelRect(ctx, -10, -6, 20, 17, outline); pixelRect(ctx, -8, -4, 16, 13, coat); pixelRect(ctx, -8, -4, 4, 13, lighten(coat, 14)); pixelRect(ctx, -2, 6, 9, 3, "#684b32");
  pixelRect(ctx, -8, -15, 16, 11, outline); pixelRect(ctx, -6, -13, 12, 7, "#e9bd82"); pixelRect(ctx, 2, -11, 2, 2, outline); pixelRect(ctx, -4, -6, 8, 2, "#bd764a");
  pixelRect(ctx, -8, -19, 16, 5, outline); pixelRect(ctx, -10, -15, 20, 3, outline); pixelRect(ctx, -6, -18, 12, 4, "#d8aa44"); pixelRect(ctx, -8, -15, 16, 2, "#f0c85b"); pixelRect(ctx, -3, -18, 3, 3, "#f7dd7b");
  if (!externalGrip) { pixelRect(ctx, 8 + armSwing, -2, 4 + armReach, 5, outline); pixelRect(ctx, 8 + armSwing, -1, 2 + armReach, 3, "#e9bd82"); pixelRect(ctx, 11 + armSwing + armReach, 1, 4, 3, outline); }
  ctx.restore();
}

function drawBadger(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, _time: number, striking: number, reduced: boolean, gait = 0): void {
  const stride = reduced ? 0 : Math.round(gait * 3), hop = reduced ? 0 : -Math.round(Math.abs(gait) * 2), lunge = Math.round(striking * 4), outline = "#25231f";
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(1.5, 1.5); drawPixelShadow(ctx, 28, 14); ctx.restore();
  ctx.save(); ctx.translate(Math.round(x + facing * lunge), Math.round(y + hop)); ctx.scale(facing * 1.5, 1.5); ctx.imageSmoothingEnabled = false;
  pixelRect(ctx, -15, -2, 5, 8, outline); pixelRect(ctx, -18, 0, 5, 5, "#5b4434");
  pixelRect(ctx, -12, -7, 21, 17, outline); pixelRect(ctx, -14, -4, 4, 10, outline); pixelRect(ctx, -10, -5, 18, 13, "#624a38"); pixelRect(ctx, -8, -4, 6, 11, "#7b6047");
  pixelRect(ctx, -9 + stride, 7, 5, 6, outline); pixelRect(ctx, 3 - stride, 7, 5, 6, outline); pixelRect(ctx, -8 + stride, 8, 3, 4, "#3c3028"); pixelRect(ctx, 4 - stride, 8, 3, 4, "#3c3028");
  pixelRect(ctx, 7, -9, 12, 16, outline); pixelRect(ctx, 9, -7, 8, 12, "#d9c6a1"); pixelRect(ctx, 9, -7, 3, 11, "#44352c"); pixelRect(ctx, 15, -5, 2, 2, outline); pixelRect(ctx, 18, 0, 4, 4, outline);
  pixelRect(ctx, 6, -13, 13, 5, outline); pixelRect(ctx, 8, -12, 9, 4, "#d7a43e"); pixelRect(ctx, 5, -9, 16, 3, outline); pixelRect(ctx, 8, -9, 10, 2, "#efc65b");
  if (striking <= 0) { pixelLine(ctx, 12, 6, 17 + stride, 10, outline, 4); pixelLine(ctx, 13, 6, 17 + stride, 10, "#9b8262", 2); }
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

function cacheGeometry(width: number, height: number, count: number) {
  const x = width * .68, y = height * .24, halfWidth = Math.max(28, `×${count}`.length * 4) + 4;
  // Include the original 56px chest, its ±2px bob and the count below it in one stable touch target.
  return { x, y, left: x - halfWidth, right: x + halfWidth, top: y - 18, bottom: y + 40 };
}

export function hitTestCache(point: DrillPoint | undefined, width: number, height: number, count = 0, atCore = false): boolean {
  if (!point || !(count > 0) || atCore || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return false;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return false;
  const bounds = cacheGeometry(width, height, count);
  return point.x >= bounds.left / width - Number.EPSILON && point.x <= bounds.right / width + Number.EPSILON && point.y >= bounds.top / height - Number.EPSILON && point.y <= bounds.bottom / height + Number.EPSILON;
}

function drawCache(ctx: CanvasRenderingContext2D, field: Rect, count: number, time: number, reduced: boolean, hovered = false): void {
  if (count <= 0) return;
  const { x, y } = cacheGeometry(field.w, field.h, count), lift = reduced ? 0 : Math.sin(time * 2.5) * 2;
  ctx.save(); ctx.translate(Math.round(field.x + x), Math.round(field.y + y + lift)); drawPixelShadow(ctx, 52, 24); pixelRect(ctx, -28, -12, 56, 34, "#29261f"); pixelRect(ctx, -25, -9, 50, 28, "#9e5e37"); pixelRect(ctx, -25, -9, 50, 7, "#c27d45"); pixelRect(ctx, -28, -3, 56, 4, "#29261f"); pixelRect(ctx, -4, -10, 8, 30, "#29261f"); pixelRect(ctx, -2, -8, 4, 26, "#d9ac5f"); pixelRect(ctx, -5, 2, 10, 9, "#e0b75e"); pixelRect(ctx, -2, 5, 4, 3, "#29261f"); ctx.fillStyle = "#f7df8e"; ctx.font = "800 11px system-ui"; ctx.textAlign = "center"; ctx.fillText(`×${count}`, 0, 34);
  if (hovered) {
    for (const edge of [-31, 22]) { pixelRect(ctx, edge, -15, 9, 2, "#ffdf89"); pixelRect(ctx, edge, 24, 9, 2, "#ffdf89"); }
    pixelRect(ctx, -31, -15, 2, 9, "#ffdf89"); pixelRect(ctx, 29, -15, 2, 9, "#ffdf89"); pixelRect(ctx, -31, 17, 2, 9, "#ffdf89"); pixelRect(ctx, 29, 17, 2, 9, "#ffdf89");
    pixelRect(ctx, -34, -42, 68, 21, "rgba(23,31,25,.94)"); ctx.fillStyle = "#fff0bc"; ctx.fillText("查看奖励", 0, -27);
  }
  ctx.restore();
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

function drawPointer(ctx: CanvasRenderingContext2D, field: Rect, point: DrillPoint, tool: YardTool | undefined, time: number, press = 0): void {
  const x = Math.round(field.x + point.x * field.w), y = Math.round(field.y + point.y * field.h), bob = Math.round(Math.sin(time * 8) * 1.5), glove = tool ? "#fff0bf" : "rgba(255,245,218,.82)"; ctx.save(); ctx.translate(x + 7, y + 7 + bob + press * 6); ctx.rotate(press * -.12); ctx.scale(1.5, 1.5 - press * .12); pixelRect(ctx, -5, -13, 9, 17, "#352c24"); pixelRect(ctx, -3, -11, 5, 13, glove); pixelRect(ctx, 2, -8, 5, 12, "#352c24"); pixelRect(ctx, 3, -6, 3, 9, glove); pixelRect(ctx, 5, -4, 5, 10, "#352c24"); pixelRect(ctx, 6, -2, 3, 7, glove); pixelRect(ctx, -3, 2, 12, 7, "#352c24"); pixelRect(ctx, -1, 3, 8, 4, glove); ctx.scale(2 / 3, 2 / 3);
  if (tool) { ctx.font = "700 11px system-ui"; ctx.textAlign = "left"; const label = `${toolName(tool.kind)} · 点击翻土`; const measure = ctx.measureText(label).width; ctx.fillStyle = "rgba(49,37,25,.9)"; ctx.beginPath(); ctx.roundRect(18, -15, measure + 18, 26, 7); ctx.fill(); ctx.fillStyle = "#fff0c8"; ctx.fillText(label, 27, 3); }
  ctx.restore();
}

function smoothstep(edge0: number, edge1: number, value: number): number { const x = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0))); return x * x * (3 - 2 * x); }
function fract(value: number): number { return value - Math.floor(value); }
export function positiveModulo(value: number, divisor: number): number { return ((value % divisor) + divisor) % divisor; }
function tileNoise(value: number, salt = 0): number { return fract(Math.sin((value + 1) * 12.9898 + salt * 78.233) * 43758.5453); }
function lighten(hex: string, amount: number): string { const value = Number.parseInt(hex.slice(1), 16), r = Math.min(255, (value >> 16) + amount), g = Math.min(255, ((value >> 8) & 255) + amount), b = Math.min(255, (value & 255) + amount); return `rgb(${r} ${g} ${b})`; }
