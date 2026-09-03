# Progression focus polish

## Goal

Improve the current path without adding systems: make the 48-node skill map readable, align landing feedback with tile rules, remove an idle-frame allocation, restore explicit form labels, and bring product/design documentation back in sync with the shipped game.

## Design

- Keep all four 12-node branches visible.
- Add a compact live summary showing how many skills are purchasable and naming the closest next objective.
- Give skill nodes five visual states: ready, available but unaffordable, near, distant locked, and maxed.
- Keep descriptions on ready/available/near nodes; distant locked nodes show only their name and prerequisite.
- Destination landing puffs remain, but they no longer add a persistent ground impact mark because the destination tile takes no damage.
- Build the tool-kind lookup only while a tool is actually moving.
- Add explicit labels for member login fields while preserving the compact drawer layout.
- Update PRODUCT.md and DESIGN.md for click-only digging and the saved 140-tile terrain model.

## Verification

- Pure skill-state tests cover initial, affordable, near, distant, unlocked, and maxed states.
- Full tests and production build pass.
- Fresh and late skill maps are visually inspected at desktop and 390 px.
- Login fields expose stable accessible names.
- Late scene maintains the prior 60 FPS evidence and console stays clean.
