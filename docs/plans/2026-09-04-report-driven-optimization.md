# Report-driven Experience Optimization Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Address the full experience report and the user's uncomfortable terrain feedback, while preserving saves and stabilizing evaluation criteria.

**Architecture:** Keep 140 logical terrain cells and their durability unchanged; change only material rendering/adjacency. Add an inspectable treasure panel and explicit completion navigation, enlarge small controls and clarify ownership. Calibrate price progression before changing health or weakening advertised upgrade effects.

**Tech Stack:** TypeScript, Canvas 2D, Vite, Vitest, isolated Playwright browsers.

## Execution and validation

1. **Freeze the rubric:** `docs/qa/EVALUATION_STANDARD.md` becomes authoritative. Link future reports to it.
2. **Calibrate price curves:** explore current fixed-seed pacing model with adjusted repeat-purchase/skill scales; select a curve with readable early milestones and a substantially longer first run. Preserve existing ownership, skill effects, 140-cell health and the 10-billion final-node price. Add cost-regression tests.
3. **Recompose terrain:** `src/render/scene.ts` plus a small adjacency helper. Keep continuous grass/macroscopic shading visible; draw soil/brick texture in world coordinates; remove all per-cell bevels and same-material inner borders. Test adjacency and edge reachability, compare actual screenshots to the existing Dirt Clicker reference set.
4. **Clarify controls and inventory:** `src/ui/upgrades.ts`, `src/style.css`. Replace inaccurate on-field ownership labels, add persistent selected-item information and explicit touch-sale controls, preserve fast desktop sales. Make affected descriptive text readable and tablet controls 44px.
5. **Complete the ending:** `src/ui/game-view.ts`, `src/render/scene.ts`. Present an unmistakable completed state and visible next-expedition action; reduce post-completion clutter without restarting progress.
6. **Regress and assess:** full tests, desktop/mobile/old-save scenes, sale feedback, terrain finale, new price model; perform a real browser completion run when feasible, label speed/policy honestly. No 9.5 claim from tests alone.
7. **Release and report:** atomic deploy with old release kept, asset checksums, live checks through process-only proxy bypass, and a new report using the fixed rubric. Do not modify YMQ admin or server-wide network/security settings as a side effect.

## Acceptance scope

Completed old saves remain completed. Existing inventories and levels remain intact. Changes to future purchase costs apply without retroactively charging or refunding purchases. If timing evidence is only simulated, state that explicitly and leave the real-player timing gate open.

## 2026-09-05 outcome

Price-only candidates were rejected because they produced long idle tails. The user then explicitly authorized a major refactor; see `2026-09-05-dirt-inspired-rebuild.md`. Checkpoint `5daab0d` preserves this bounded iteration. The succeeding version uses versioned new-run rules while preserving existing classic runs, and the fixed rubric remains authoritative.
