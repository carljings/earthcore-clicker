# Earthcore Clicker Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Build a polished, playable browser incremental game that drills from the surface to Earth’s core and completes one Prestige loop.

**Architecture:** Vite + TypeScript with a pure simulation core, DOM-based HUD and upgrades, and a Canvas-based drilling scene. State changes flow through explicit game actions; rendering reads snapshots, while persistence serializes a versioned save object to `localStorage`.

**Tech Stack:** Vite, TypeScript, Canvas 2D, CSS, Vitest, localStorage

---

### Task 1: Scaffold and contracts

**Files:**
- Create: `package.json`
- Create: `src/game/types.ts`
- Create: `src/game/content.ts`
- Create: `src/game/math.ts`
- Test: `src/game/math.test.ts`

**Verification:** `npm test` passes deterministic cost, damage and layer-progression tests.

### Task 2: Pure simulation store

**Files:**
- Create: `src/game/state.ts`
- Create: `src/game/actions.ts`
- Create: `src/game/simulation.ts`
- Test: `src/game/simulation.test.ts`

**Verification:** click damage, auto DPS, rewards, purchases and layer transitions pass unit tests without DOM APIs.

### Task 3: Persistence and offline earnings

**Files:**
- Create: `src/game/save.ts`
- Test: `src/game/save.test.ts`

**Verification:** versioned saves round-trip; corrupt saves fall back safely; offline time is capped at eight hours.

### Task 4: Playable interface

**Files:**
- Create: `index.html`
- Create: `src/main.ts`
- Create: `src/ui/game-view.ts`
- Create: `src/ui/hud.ts`
- Create: `src/ui/upgrades.ts`
- Create: `src/style.css`

**Verification:** player can click/hold to drill, purchase upgrades, see depth/resources/DPS, and resize to mobile width.

### Task 5: Canvas feedback and discoveries

**Files:**
- Create: `src/render/scene.ts`
- Create: `src/render/particles.ts`
- Create: `src/game/discoveries.ts`

**Verification:** layer palette changes, particles remain bounded, discovery events do not pause progress indefinitely.

### Task 6: Prestige and accessibility

**Files:**
- Modify: `src/game/actions.ts`
- Modify: `src/ui/hud.ts`
- Modify: `src/style.css`

**Verification:** reaching the core enables reset, permanent data survives, reduced-motion and keyboard controls work.

### Task 7: Release verification

**Files:**
- Create: `README.md`

**Verification:** `npm test`, `npm run build`, local browser smoke test and screenshot review all pass.
