# Earthcore Clicker gameplay hardening

## Goal

Fix the browser-confirmed reset failure and make automatic excavation obey the same visible per-tile rules as manual excavation without changing the established economy, save schema, or progression content.

## Chosen approach

1. Reset by replacing and persisting the in-memory state with a new run before navigation. Lifecycle save handlers may run during reload, but they can then only persist the new all-grass state.
2. Keep the existing aggregate auto-DPS economy, but expose weighted strike targets from the scene. Online auto damage is applied only while contributing workers are visibly striking; per-worker duty-cycle compensation preserves the intended average DPS. Offline simulation keeps its existing abstract continuous production.
3. Distribute simultaneous worker strikes to their own terrain tiles. Online hits are capped by the remaining health of that tile and do not spill into an unrelated tile.
4. Derive manual and automatic impact palettes from the current tile material. Cleared-layer farming remains optional, but it uses a visible sampling effect even on an empty tile so rewards never occur invisibly.
5. Spawn newly hired crawlers at a bottom staging point, then preserve their current position while retargeting the nearest tool.

## Success criteria

- Confirming reset reloads with zero dirt, one free spoon, no workers, and 140 untouched grass tiles.
- An empty online strike-target list produces no auto damage; one or more active targets damage only their corresponding tiles.
- Average auto production remains close to the existing displayed DPS over complete walk/strike cycles and still scales exactly with x1/x2/x4.
- Grass, dirt, brick, mantle, and cleared-layer sampling use distinct impact palettes at the current tile.
- New crawlers enter from the bottom staging area; subsequent targets begin from the crawler's current position.
- Save migration, offline gains, skill progression, mobile layout, and cloud-save contracts remain unchanged.

## Verification

- Focused save, simulation, terrain, scene, worker-motion, and speed tests.
- Full Vitest suite and production build.
- Browser flow: earn progress, reset, verify fresh state, hire workers, observe walk/strike gating, switch speed, reload save, and inspect console.
- Production assets are deployed only after local browser acceptance.
