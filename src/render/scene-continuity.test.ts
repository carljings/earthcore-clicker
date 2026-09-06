import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../game/state";
import { advanceTime } from "../game/simulation";
import { GameClock, type GameSpeed } from "../game/speed";
import { createTerrain, getTerrainStageHealth } from "../game/terrain";
import type { DrillPoint, GameState } from "../game/types";
import { DrillScene, spacedToolLanding, toolMotionAt, toolSwingDuration, toolVisualPose, yardPresentationScale } from "./scene";
import { getPixelToolSprite } from "./pixel-sprites";
import { terrainTileIndexAtPoint } from "./terrain-grid";
import { chooseNearestOtherTool, type YardTool } from "./tool-yard";

type CrewKind = "crawler" | "badger" | "sporeling" | "golem";
interface AgentSnapshot { position: DrillPoint; targetId: string; phase: "walk" | "strike"; contact?: YardTool; }
interface SceneSnapshot {
  floatingText: Array<DrillPoint & { value: number; life: number; precision: boolean; combo: number }>;
  workerAgents: Map<number, AgentSnapshot>;
  badgerAgents: Map<number, AgentSnapshot>;
  sporelingAgents: Map<number, AgentSnapshot>;
  golemAgents: Map<number, AgentSnapshot>;
  toolJumps: Map<string, { from: DrillPoint; to: DrillPoint }>;
  toolSwings: Map<string, number>;
  toolJumpCounts: Map<string, number>;
  toolPositions: Map<string, DrillPoint>;
  manualForegroundTool(): string | undefined;
  yardTools(): YardTool[];
}

// Exercise the real scene state machine in Node; only the browser's paint commands are inert.
function createScene(state: GameState, width = 1_000, height = 700, recordRotations = false) {
  const strokes: string[] = [], rotations: number[] = [], surfaceCount = { value: 0 }, paintCount = { value: 0 }, noPaint = () => undefined;
  const paintContext = (record = false) => new Proxy({ strokeStyle: "", globalAlpha: 1 }, {
    get(target, key) {
      if (key in target) return target[key as keyof typeof target];
      if (key === "clearRect" && record) return () => { paintCount.value += 1; };
      if (key === "measureText") return (value: string) => ({ width: value.length * 8 });
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop: noPaint });
      if (key === "stroke" && record) return () => { if (target.strokeStyle === "rgba(49,35,29,.38)") strokes.push(target.strokeStyle); };
      if (key === "rotate" && record && recordRotations) return (value: number) => rotations.push(value);
      return noPaint;
    }
  });
  const context = paintContext(true), canvas = {
    width, height, clientWidth: width, clientHeight: height,
    getContext: () => context,
    getBoundingClientRect() { return { width: this.clientWidth, height: this.clientHeight, left: 0, top: 0 }; },
    parentElement: { querySelectorAll: () => [] },
    ownerDocument: { createElement: () => { surfaceCount.value += 1; return { width: 0, height: 0, getContext: () => paintContext() }; } }
  };
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  const scene = new DrillScene(canvas as unknown as HTMLCanvasElement, state);
  return { scene, snapshot: scene as unknown as SceneSnapshot, canvas, strokes, rotations, surfaceCount, paintCount };
}

function drawFrame(scene: DrillScene, delta: number): void { scene.advance(delta); scene.draw(); }

afterEach(() => vi.unstubAllGlobals());

describe("actual scene continuity and contact", () => {
  it("shows settled digging income without predicting it when a tool is hit", () => {
    const { scene, snapshot } = createScene(createInitialState(0)); scene.advance(0);
    const impact = scene.hit(scene.resolveToolTarget(snapshot.yardTools()[0].id)!);
    expect(impact).not.toBeNull(); expect(snapshot.floatingText).toHaveLength(0);
    scene.showDigIncome(impact!.point, 137, true, 12);
    expect(snapshot.floatingText).toEqual([{ ...impact!.point, value: 137, life: 1, precision: true, combo: 12 }]);
    for (const amount of [0, -1, Number.NaN]) scene.showDigIncome(impact!.point, amount, false, 0);
    expect(snapshot.floatingText).toHaveLength(1);
    scene.advance(.3); expect(snapshot.floatingText[0].life).toBeCloseTo(.505);
    scene.advance(.4); expect(snapshot.floatingText).toHaveLength(0);
  });

  it("advances the world without painting and renders without consuming more world time", () => {
    const state = createInitialState(0); state.workers.crawler = 1;
    const { scene, snapshot, paintCount } = createScene(state);
    for (let step = 0; step < 4; step += 1) scene.advance(1 / 60);
    const before = JSON.stringify([...snapshot.workerAgents]);
    expect(paintCount.value).toBe(0);
    scene.draw();
    expect(paintCount.value).toBe(1);
    expect(JSON.stringify([...snapshot.workerAgents])).toBe(before);
  });

  it("keeps automatic work identical at equal game time across speeds and frame rates", () => {
    function run(realSeconds: number, speed: GameSpeed, fps: number) {
      const state = createInitialState(0); state.tools.striker = 2; state.workers.crawler = 1; state.blockHealth = 100_000_000;
      for (const tile of state.terrain) { tile.stage = 2; tile.health = getTerrainStageHealth(state.runRules)[2]; }
      const { scene, snapshot, paintCount } = createScene(state), clock = new GameClock(); let contacts = 0, steps = 0;
      for (let frame = 0; frame < realSeconds * fps; frame += 1) {
        clock.advance(1 / fps, speed, (gameStep, realStep) => {
          scene.advance(gameStep); contacts += scene.drainAutoContacts().length;
          advanceTime(state, gameStep, () => .99, scene.getAutoTargets(), realStep); steps += 1;
        });
        scene.draw();
      }
      expect(paintCount.value).toBe(realSeconds * fps);
      return { contacts, steps, damage: 100_000_000 - state.blockHealth, dirt: state.dirt, position: snapshot.workerAgents.get(0)?.position, jumps: [...snapshot.toolJumpCounts] };
    }
    const normal = run(20, 1, 60);
    expect(normal.contacts).toBeGreaterThan(5);
    for (const fps of [15, 30, 60, 120, 144]) expect(run(5, 4, fps)).toEqual(normal);
  });

  it("finishes the same tool jump in one quarter of the real time at four times speed", () => {
    function firstLanding(speed: GameSpeed) {
      const { scene, snapshot } = createScene(createInitialState(0)), clock = new GameClock(); scene.advance(0);
      const tool = snapshot.yardTools()[0]; scene.hit(scene.resolveToolTarget(tool.id)!);
      for (let frame = 1; frame <= 60; frame += 1) {
        clock.advance(1 / 60, speed, (gameStep) => scene.advance(gameStep)); scene.draw();
        if (!snapshot.toolJumps.has(tool.id)) return frame / 60;
      }
      throw new Error("Tool did not land within one second");
    }
    const normal = firstLanding(1), fast = firstLanding(4);
    expect(normal).toBeCloseTo(.78, 1);
    expect(Math.abs(fast - normal / 4)).toBeLessThanOrEqual(1 / 60);
  });

  it.each<CrewKind>(["crawler", "badger", "sporeling", "golem"])("emits one sound contact per actual %s strike with its soil and tool", (kind) => {
    const state = createInitialState(0); state.tools.striker = 2; state.workers[kind] = 1;
    for (const tile of state.terrain) { tile.stage = 2; tile.health = getTerrainStageHealth(state.runRules)[2]; }
    const { scene, snapshot } = createScene(state), key = ({ crawler: "workerAgents", badger: "badgerAgents", sporeling: "sporelingAgents", golem: "golemAgents" } as const)[kind];
    const heard = new Set<YardTool>();
    for (let frame = 0; frame < 900; frame += 1) {
      drawFrame(scene, 1 / 60);
      const agent = snapshot[key].get(0)!;
      for (const contact of scene.drainAutoContacts()) {
        expect(agent.phase).toBe("strike"); expect(agent.contact).toBeDefined();
        expect(heard.has(agent.contact!)).toBe(false); heard.add(agent.contact!);
        expect(contact.tileIndex).toBe(terrainTileIndexAtPoint(agent.contact!, 1_000, 700));
        expect(contact.material).toBe(2); expect(contact.tool).toBe(agent.contact!.kind);
        expect(scene.getAutoTargets().some((target) => target.tileIndex === contact.tileIndex && target.weight > 0)).toBe(true);
      }
      expect(scene.drainAutoContacts()).toHaveLength(0);
    }
    expect(heard.size).toBeGreaterThanOrEqual(2);
  });

  it("keeps empty terrain and the completed core silent without replaying old contacts", () => {
    const state = createInitialState(0); state.workers.crawler = 1;
    const { scene } = createScene(state); let heard = false;
    for (let frame = 0; frame < 300; frame += 1) { drawFrame(scene, 1 / 60); if (scene.drainAutoContacts().length) { heard = true; break; } }
    expect(heard).toBe(true);
    drawFrame(scene, 0); expect(scene.drainAutoContacts()).toHaveLength(0);
    for (const tile of state.terrain) { tile.stage = 4; tile.health = 0; }
    state.awaitingDescent = true;
    for (let frame = 0; frame < 300; frame += 1) { drawFrame(scene, 1 / 60); expect(scene.drainAutoContacts()).toHaveLength(0); }
    state.layerIndex = 7; state.awaitingDescent = false;
    for (let frame = 0; frame < 60; frame += 1) { drawFrame(scene, 1 / 60); expect(scene.drainAutoContacts()).toHaveLength(0); }
  });

  it.each([false, true])("sounds at effective contact even when the first working frame clears the tile (reduced motion: %s)", (reducedMotion) => {
    const state = createInitialState(0); state.workers.golem = 1;
    for (const tile of state.terrain) { tile.stage = 3; tile.health = .01; }
    const { scene, snapshot } = createScene(state); scene.setReducedMotion(reducedMotion);
    let effectiveContacts = 0, workingFrames = 0;
    for (let frame = 0; frame < 900; frame += 1) {
      drawFrame(scene, 1 / 60);
      const targets = scene.getAutoTargets(), contacts = scene.drainAutoContacts(), before = state.terrain.map((tile) => ({ ...tile })), dirt = state.dirt;
      advanceTime(state, 1 / 60, () => .99, targets);
      if (snapshot.golemAgents.get(0)?.phase === "walk" && targets.length === 0) {
        expect(contacts).toHaveLength(0); expect(state.dirt).toBe(dirt);
      }
      const worked = targets.some((target) => state.terrain[target.tileIndex].stage !== before[target.tileIndex].stage || state.terrain[target.tileIndex].health < before[target.tileIndex].health);
      if (worked) workingFrames += 1;
      for (const contact of contacts) {
        expect(snapshot.golemAgents.get(0)?.phase).toBe("strike");
        expect(before[contact.tileIndex].stage).toBe(3); expect(state.terrain[contact.tileIndex].stage).toBe(4);
        expect(state.dirt).toBeGreaterThan(dirt); effectiveContacts += 1;
      }
    }
    expect(workingFrames).toBeGreaterThan(2); expect(effectiveContacts).toBe(workingFrames);
  });

  it.each<CrewKind>(["crawler", "badger", "sporeling", "golem"])("keeps %s on a continuous route across successive tool strikes", (kind) => {
    const state = createInitialState(0); state.tools.striker = 2; state.workers[kind] = 1;
    const { scene, snapshot } = createScene(state), key = ({ crawler: "workerAgents", badger: "badgerAgents", sporeling: "sporelingAgents", golem: "golemAgents" } as const)[kind];
    const contacts = new Set<number>(); let previous: DrillPoint | undefined, lastContact: DrillPoint | undefined, totalWeight = 0;
    for (let frame = 0; frame < 1_200; frame += 1) {
      drawFrame(scene, 1 / 60);
      const agent = snapshot[key].get(0)!;
      if (previous) expect(Math.hypot(agent.position.x - previous.x, agent.position.y - previous.y)).toBeLessThanOrEqual(.66 / 60 + .002);
      previous = { ...agent.position };
      if (agent.contact) lastContact = { ...agent.contact };
      for (const target of scene.getAutoTargets()) {
        expect(lastContact).toBeDefined();
        expect(Math.hypot(agent.position.x - lastContact!.x, agent.position.y - lastContact!.y)).toBeLessThan(.002);
        expect(target.tileIndex).toBe(terrainTileIndexAtPoint(lastContact!, 1_000, 700));
        contacts.add(target.tileIndex); totalWeight += target.weight / 60;
      }
    }
    expect(contacts.size).toBeGreaterThanOrEqual(3);
    expect(totalWeight).toBeGreaterThan(5);
  });

  it.each([...([1_000, 390].flatMap((width) => (["crawler", "badger", "sporeling", "golem", "crowded"] as const).map((crew) => ({ width, height: width === 390 ? 600 : 700, crew })))), { width: 320, height: 480, crew: "crowded" as const }])("keeps displayed DPS honest across 120 seconds: $crew at $width px", ({ width, height, crew }) => {
    const state = createInitialState(0); state.tools.striker = 2;
    if (crew === "crowded") {
      Object.assign(state.workers, { crawler: 12, badger: 6, sporeling: 10, golem: 4 });
      Object.assign(state.tools, { striker: 15, resonator: 10, scanner: 8 });
    } else state.workers[crew] = 1;
    const { scene } = createScene(state, width, height); let delivered = 0;
    for (let frame = 0; frame < 7_200; frame += 1) {
      drawFrame(scene, 1 / 60);
      if (frame >= 600) delivered += scene.getAutoTargets().reduce((sum, target) => sum + target.weight, 0) / 60;
    }
    const average = delivered / 110;
    console.info(`120s scene DPS ${crew} ${width}x${height}: ${average.toFixed(4)}`);
    expect(average).toBeGreaterThan(.97);
    expect(average).toBeLessThan(1.03);
  }, 15_000);

  it("retargets a nearby settled alternative from the last position when its tool is clicked", () => {
    const state = createInitialState(0); state.tools.striker = 3; state.workers.crawler = 1;
    const { scene, snapshot } = createScene(state);
    drawFrame(scene, 1 / 60);
    const agent = snapshot.workerAgents.get(0)!, previous = { ...agent.position }, oldTarget = agent.targetId;
    const expected = chooseNearestOtherTool(snapshot.yardTools(), previous, oldTarget)!;
    const point = scene.resolveToolTarget(oldTarget)!; scene.hit(point); drawFrame(scene, 1 / 60);
    const selected = snapshot.yardTools().find((tool) => tool.id === agent.targetId)!;
    expect(agent.targetId).not.toBe(oldTarget);
    expect(Math.hypot(selected.x - previous.x, selected.y - previous.y)).toBeLessThanOrEqual(Math.hypot(expected.x - previous.x, expected.y - previous.y) + .18);
    expect(Math.hypot(agent.position.x - previous.x, agent.position.y - previous.y)).toBeLessThan(.012);
  });

  it("reserves different tools across all four crews when enough nearby tools are available", () => {
    const state = createInitialState(0);
    Object.assign(state.tools, { striker: 15, resonator: 10, scanner: 8 });
    Object.assign(state.workers, { crawler: 6, badger: 3, sporeling: 3, golem: 2 });
    const { scene, snapshot } = createScene(state);
    for (let frame = 0; frame < 360; frame += 1) {
      drawFrame(scene, 1 / 60);
      const agents = [snapshot.workerAgents, snapshot.badgerAgents, snapshot.sporelingAgents, snapshot.golemAgents].flatMap((group) => [...group.values()]);
      expect(agents).toHaveLength(14);
      expect(new Set(agents.map((agent) => agent.targetId)).size).toBe(14);
    }
  });

  it("keeps automatic damage at the contact cell as the struck tool crosses into another cell", () => {
    const state = createInitialState(0); state.workers.crawler = 1;
    const { scene, snapshot } = createScene(state); let verified = false;
    for (let frame = 0; frame < 360; frame += 1) {
      drawFrame(scene, 1 / 60);
      const targets = scene.getAutoTargets(), tool = snapshot.yardTools()[0];
      if (targets.length && snapshot.toolJumps.has(tool.id) && targets[0].tileIndex !== terrainTileIndexAtPoint(tool, 1_000, 700)) {
        expect(targets[0].tileIndex).toBe(terrainTileIndexAtPoint(snapshot.workerAgents.get(0)!.contact!, 1_000, 700));
        verified = true; break;
      }
    }
    expect(verified).toBe(true);
  });

  it("hits the visibly elevated tool during purchase drop and airborne motion", () => {
    const state = createInitialState(0), { scene, snapshot } = createScene(state);
    drawFrame(scene, 0);
    const spoon = snapshot.yardTools()[0];
    expect(scene.resolveDigTarget({ x: spoon.x, y: spoon.y - .35 ** 2 * 72 / 700 })).toEqual({ x: spoon.x, y: spoon.y });
    drawFrame(scene, 1); scene.hit(scene.resolveToolTarget(spoon.id)!);
    drawFrame(scene, toolSwingDuration("striker") * .43);
    const airborne = snapshot.yardTools()[0], lift = toolMotionAt(snapshot.toolSwings.get(spoon.id)).lift;
    expect(scene.resolveDigTarget({ x: airborne.x, y: airborne.y - lift / 700 })).toEqual({ x: airborne.x, y: airborne.y });
  });

  it.each([480, 590])("hits scaled mobile sprite pixels and retains a centered 44 px target on a %s px tall field", (height) => {
    const state = createInitialState(0); Object.assign(state.tools, { striker: 4, resonator: 3, scanner: 2, breaker: 2, capacitor: 1, extractor: 1 });
    Object.assign(state.workers, { crawler: 3, badger: 2, sporeling: 4, golem: 2, rootkeeper: 2, hauler: 2, surveyor: 1, engineer: 1, archivist: 1 });
    const { scene, snapshot } = createScene(state, 320, height); scene.setReducedMotion(true); drawFrame(scene, 1);
    for (const tool of snapshot.yardTools()) snapshot.toolPositions.set(tool.id, { x: .1, y: .15 });
    const target = snapshot.yardTools().find(tool => tool.kind === "capacitor")!; snapshot.toolPositions.set(target.id, { x: .72, y: .62 });
    const tool = snapshot.yardTools().find(tool => tool.id === target.id)!, scale = yardPresentationScale(320, height, 14, state.workers);
    const visual = toolVisualPose(tool, { x: 0, y: 0, w: 320, h: height }, { hovered: false, workerStrike: 0, drop: 0, reduced: true, crowdScale: .988, fieldScale: scale });
    for (const pixel of getPixelToolSprite(tool.kind)) {
      const x = (pixel.x + pixel.width / 2) * 2.2 * visual.scale, y = (pixel.y + pixel.height / 2) * 2.2 * visual.scale;
      expect(scene.resolveDigTarget({ x: (visual.x + x * Math.cos(visual.rotation) - y * Math.sin(visual.rotation)) / 320, y: (visual.y + x * Math.sin(visual.rotation) + y * Math.cos(visual.rotation)) / height })).toEqual({ x: tool.x, y: tool.y });
      scene.clearDigTarget();
    }
    expect(scene.resolveDigTarget({ x: tool.x + 21 / 320, y: tool.y })).toEqual({ x: tool.x, y: tool.y });
  });

  it("keeps the last manual tool in front through release but does not promote its later automatic jumps", () => {
    const { scene, snapshot } = createScene(createInitialState(0), 320, 480); drawFrame(scene, 1);
    const tool = snapshot.yardTools()[0]; scene.hit(scene.resolveToolTarget(tool.id)!); scene.clearDigTarget(); drawFrame(scene, .1);
    expect(snapshot.manualForegroundTool()).toBe(tool.id);
    drawFrame(scene, 1); snapshot.toolSwings.set(tool.id, .2);
    expect(snapshot.manualForegroundTool()).toBeUndefined();
  });

  it("finishes the pointer press after a quick release and suppresses it in reduced motion", () => {
    const { scene, snapshot, rotations } = createScene(createInitialState(0), 1_000, 700, true);
    drawFrame(scene, 1);
    const spoon = snapshot.yardTools()[0]; scene.setAim(spoon);
    scene.hit(scene.resolveToolTarget(spoon.id)!); scene.clearDigTarget(); drawFrame(scene, .04);
    expect(rotations.at(-1)).toBeLessThan(-.05);
    drawFrame(scene, .16); expect(rotations.at(-1)).toBeCloseTo(0);
    scene.setReducedMotion(true); scene.hit(scene.resolveToolTarget(spoon.id)!); scene.clearDigTarget(); drawFrame(scene, .04);
    expect(rotations.at(-1)).toBeCloseTo(0);
  });

  it("does not re-launch a tool from an obsolete crew contact after a reduced-motion click", () => {
    const state = createInitialState(0); state.workers.crawler = 1;
    const { scene, snapshot } = createScene(state); scene.setReducedMotion(true);
    for (let frame = 0; frame < 180; frame += 1) {
      drawFrame(scene, 1 / 60);
      if (snapshot.workerAgents.get(0)?.phase === "strike") break;
    }
    const agent = snapshot.workerAgents.get(0)!;
    expect(agent.phase).toBe("strike");
    scene.hit(scene.resolveToolTarget(agent.targetId)!);
    const jumps = snapshot.toolJumpCounts.get(agent.targetId)!;
    for (let frame = 0; frame < 20; frame += 1) drawFrame(scene, 1 / 60);
    expect(snapshot.toolJumpCounts.get(agent.targetId)).toBe(jumps);
  });

  it("uses each save's terrain health scale when drawing wear and reuses material surfaces", () => {
    for (const runRules of [1, 2] as const) {
      const state = createInitialState(0); state.runRules = runRules; state.terrain = createTerrain(runRules);
      const { scene, strokes, surfaceCount, canvas } = createScene(state);
      drawFrame(scene, 0); drawFrame(scene, 0);
      expect(surfaceCount.value).toBe(1);
      expect(strokes.filter((style) => style === "rgba(49,35,29,.38)")).toHaveLength(0);
      state.terrain[15] = { stage: 1, health: getTerrainStageHealth(runRules)[1] / 2 };
      drawFrame(scene, 0); drawFrame(scene, 0);
      expect(surfaceCount.value).toBe(2);
      expect(strokes.filter((style) => style === "rgba(49,35,29,.38)").length).toBeGreaterThan(0);
      canvas.clientWidth = 900; drawFrame(scene, 0);
      expect(surfaceCount.value).toBe(4);
    }
  });

  it("avoids occupied and obstructed ground while retaining every final edge cell", () => {
    const state = createInitialState(0), proposed = { x: .5, y: .5 }, occupied = [{ ...proposed }];
    const landing = spacedToolLanding(proposed, state.terrain, occupied, [{ x: 440, y: 300, w: 120, h: 100 }], 1_000, 700);
    expect(Math.hypot((landing.x - proposed.x) * 1_000, (landing.y - proposed.y) * 700)).toBeGreaterThan(44);
    for (const [width, height] of [[1_000, 700], [390, 600]]) for (let index = 0; index < 140; index += 1) {
      const terrain = createTerrain(); for (const tile of terrain) { tile.stage = 4; tile.health = 0; }
      terrain[index] = { stage: 3, health: 1 };
      const point = spacedToolLanding(proposed, terrain, occupied, [{ x: 0, y: 0, w: width, h: height }], width, height, { x: .4, y: .5 });
      expect(terrainTileIndexAtPoint(point, width, height)).toBe(index);
    }
  });

  it.each([[1_000, 700], [390, 600]])("keeps the longer jump when routing around an occupied landing at %s x %s", (width, height) => {
    const state = createInitialState(0), from = { x: .4, y: .55 }, proposed = { x: .74, y: .55 };
    const obstacle = { x: proposed.x * width - 25, y: proposed.y * height - 25, w: 50, h: 50 };
    const landing = spacedToolLanding(proposed, state.terrain, [proposed], [obstacle], width, height, from);
    expect(Math.hypot((landing.x - from.x) * width, (landing.y - from.y) * height)).toBeGreaterThanOrEqual(width * .34 * .85);
    expect(Math.hypot((landing.x - proposed.x) * width, (landing.y - proposed.y) * height)).toBeGreaterThan(44);
    expect(state.terrain[terrainTileIndexAtPoint(landing, width, height)].stage).toBe(0);
  });
});
