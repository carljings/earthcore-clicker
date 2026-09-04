# Settings, Fonts and Full Gameplay QA Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the two verified production defects and reassess the whole game using the previous seven-dimension, ten-point scoring rubric.

**Architecture:** Persist sound and reduced-motion choices independently of progress; absent motion choice follows the operating-system preference. Self-host the existing Latin fonts with their licenses without weakening production CSP. Keep gameplay fixes separate from findings and distinguish browser play, fixtures, simulations, and authenticated acceptance.

**Tech Stack:** TypeScript, Canvas, Vite, Vitest, Playwright with isolated Chrome/Edge contexts.

## Tasks

1. Add failing preference tests in `src/game/preferences.test.ts`; implement `src/game/preferences.ts` and wire `src/main.ts` / `src/ui/game-view.ts`. Verify reload, explicit false, system fallback and storage errors.
2. Package Bree Serif and Nunito Sans fonts under `src/assets/fonts/`, including OFL notices; replace the external import in `src/style.css`. Verify fonts actually load with production CSP.
3. Run all unit tests and build; browser-test new games, click-only digging, tool relocation, helpers, skill growth/affordability/zoom, inventory sales/capacity, chests/events, speed, reset, persistence and tab ownership. Preserve user saves.
4. Exercise early gameplay in the browser plus mid/late fixtures. Record performance, readability, mobile limits, economic pacing and confirmed defects. Run a clearly labelled current-model pacing simulation if feasible; do not call this human completion time.
5. Deploy the validated repair, recheck production assets/fonts/preferences and representative flows, and write the full report in `docs/qa/2026-09-04-full-experience-report.md`.

## Historical rubric (latest earlier full evaluation: 8.2/10)

Digging feel 8.7; growth content 8.5; automation 8.3; skill tree 8.1; visual finish 8.0; retention potential 8.1; operational clarity 7.9. Reuse these categories, not the older 20-point technical score or the 9.5 aspiration as a result.

## Defects discovered during full QA

- Calibration at full capacity claimed treasures that were rejected; now names only stored rewards and still reports the boost actually granted.
- Inventory unit prices showed only the base value despite skill multipliers; now show live sale value separately from base price.
- The runtime playthrough stalled in the last layer. Fixed central landing bounds and repeated targeting of empty tiles made edge cleanup unreliable; the final-edge fixture reproduced the stall on both desktop and portrait layouts. Terrain-aware landing plus empty-tile relocation now lets both fixtures reach the core, with 420 last-tile reachability assertions across three layouts.
