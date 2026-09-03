# Per-Tile Excavation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the global background transition with 140 independently durable terrain tiles, restore every new run to grass, bind manual and worker effects to the tile being worked, and make walking cadence follow actual movement.

**Architecture:** Preserve the existing seven-layer economy and completion model, but mirror every point of effective damage into a saved terrain grid whose total durability matches the existing campaign within 0.001%. Manual damage targets the tile under the contacted tool; automatic damage uses the most recently worked crew tile and advances safely when that tile is empty. Rendering reads only the saved tile stage and health, so reset, save migration, visuals, particles, and progression cannot disagree.

**Tech Stack:** TypeScript, Canvas 2D, Web Audio, Vitest, Vite.

---

### Task 1: Add the terrain state model

**Files:**
- Create: `src/game/terrain.ts`
- Modify: `src/game/types.ts`
- Test: `src/game/terrain.test.ts`

**Step 1: Write failing tests**

- Assert a new terrain contains 140 grass tiles at 12 health.
- Assert 12 damage changes only the selected tile to dirt with 160 health.
- Assert carried damage advances grass → dirt → brick → mantle → empty.
- Assert total terrain durability is within 0.001% of the current campaign durability.

**Step 2: Run the tests and verify they fail**

Run: `npm test -- --run src/game/terrain.test.ts`

Expected: FAIL because terrain functions do not exist.

**Step 3: Implement the minimal state model**

- Add `TerrainStage`, `TerrainTile`, `terrain`, and `terrainCursor` to `GameState`.
- Define stage health as `[12, 160, 4200, 232640, 0]`.
- Implement damage carry within one tile and sequential carry for automatic damage.

**Step 4: Run the tests**

Run: `npm test -- --run src/game/terrain.test.ts`

Expected: PASS.

### Task 2: Save, migration, and restart correctness

**Files:**
- Modify: `src/game/state.ts`
- Modify: `src/game/save.test.ts`
- Test: `src/game/terrain.test.ts`

**Step 1: Write failing tests**

- Assert `createInitialState()` is entirely grass.
- Assert round-trip save keeps stage and health.
- Assert an old V5 save receives terrain matching its campaign completion fraction.
- Assert a prestige/new run resets every tile to grass.

**Step 2: Implement migration**

- Increment the save version.
- Normalize valid incoming terrain.
- For saves without terrain, compute completed legacy campaign damage and distribute it evenly across the 140 tiles.
- Keep the clear-save path unchanged; the new initial state guarantees grass.

**Step 3: Run save and terrain tests**

Run: `npm test -- --run src/game/terrain.test.ts src/game/save.test.ts src/game/save-envelope.test.ts`

Expected: PASS.

### Task 3: Bind economy damage to a tile

**Files:**
- Modify: `src/game/simulation.ts`
- Modify: `src/main.ts`
- Modify: `src/render/scene.ts`
- Test: `src/game/simulation.test.ts`

**Step 1: Write failing tests**

- Manual damage changes only the requested tile.
- Clicking an empty tile grants no click dirt and deals no campaign damage.
- Automatic damage starts at the preferred crew tile and moves to the next non-empty tile.
- Reaching the core forces any rounding remainder to empty.

**Step 2: Implement damage routing**

- Return `tileIndex` and `depleted` from `DrillScene.hit()`.
- Pass the tile index into `manualDrill()`.
- Pass the previous rendered crew tile into `advanceTime()`.
- Keep all existing global rewards, events, and prestige behavior.

**Step 3: Run simulation tests**

Run: `npm test -- --run src/game/simulation.test.ts src/game/terrain.test.ts`

Expected: PASS.

### Task 4: Render the five tile states

**Files:**
- Create: `src/render/terrain-grid.ts`
- Create: `src/render/terrain-grid.test.ts`
- Modify: `src/render/scene.ts`

**Step 1: Write failing layout tests**

- Desktop uses a 14×10 square-cell layout.
- Portrait uses a 10×14 layout for the same 140 tile IDs.
- Mapping a tile center back to a tile index round-trips.
- Out-of-grid points clamp to the nearest valid tile.

**Step 2: Implement layout and rendering**

- Draw grass, dirt, brick, mantle, and empty-hole materials from tile state.
- Draw cracks from the current stage health percentage.
- Center every impact mark, pulse, floating number, and resource flight on the selected tile.
- Keep reduced-motion behavior.

**Step 3: Run render tests**

Run: `npm test -- --run src/render/terrain-grid.test.ts src/render/tool-motion.test.ts`

Expected: PASS.

### Task 5: Make worker gait distance-driven

**Files:**
- Modify: `src/render/scene.ts`
- Modify: `src/render/crew-motion.test.ts`

**Step 1: Write a failing test**

- Assert gait phase advances according to traveled path distance and does not continue stepping while stationary.

**Step 2: Implement gait phase**

- Compute phase from eased path distance instead of elapsed cycle percentage.
- Keep feet planted during strike and idle phases.
- Feed the current striking worker tile back to automatic terrain routing.

**Step 3: Run motion tests**

Run: `npm test -- --run src/render/crew-motion.test.ts src/render/tool-yard.test.ts`

Expected: PASS.

### Task 6: Full verification and release

**Files:**
- Modify: `README.md`

**Step 1: Run full verification**

Run: `npm test && npm run build -- --base=/earthcore/ && git diff --check`

Expected: all tests pass, production build succeeds, no whitespace errors.

**Step 2: Visual verification**

- Desktop: new run is all grass; repeated hits change only one tile through all five states.
- Late fixture: multiple workers act on visible current tiles without edge-flying.
- 390px: square cells remain readable and controls stay usable.
- Reduced motion: material state feedback remains without spatial motion.

**Step 3: Deploy atomically**

- Upload the hashed `/earthcore/` build into a new release directory.
- Preserve the previous symlink target for rollback.
- Verify HTML, JS, CSS, live console, reset behavior, and tile interaction through direct no-proxy requests.

**Step 4: Commit**

```bash
git add README.md docs/plans/2026-09-03-per-tile-excavation.md src
git commit -m "feat: add per-tile excavation progression"
```
