# Compact branching skill tree

## Problem

The zoomable skill view still renders each upgrade as a large information card inside four columns. Zoom and pan work, but the first visual read is a card wall rather than a branching progression tree.

## Direction

- Keep all 48 existing skills, costs, dependencies, save fields, and purchase behavior.
- Render every skill as a compact icon point with a generous invisible hit target.
- Reveal only roots at first; reaching each declared dependency level sprouts its direct children and paths, so max-level dependencies grow only after completion.
- Use distinct hollow and filled treatments for unpurchased and purchased nodes.
- Frame the currently revealed frontier on entry; keep mobile nodes readable instead of fitting the entire world.
- Show a drawn lock and live dirt shortfall until a node becomes affordable, then remove the lock and light it in place.
- Move descriptions, prerequisites, and changing costs into one persistent inspector outside the transformed world.
- Lay the three production trees out from bottom to top, then connect their mastery nodes into the central mystic tree.
- Draw dependency paths in one SVG layer beneath the native HTML buttons.
- Keep pan, pointer-centered zoom, fit, locate, keyboard controls, touch sizing, and reduced-motion behavior.

## Verification

- Geometry tests prove unique positions and upward dependency flow.
- Desktop and 390 px screenshots must read as a branching graph at a glance.
- Hover, focus, touch selection, purchase, zoom, drag, fit, locate, and keyboard navigation must remain functional.
- Full tests, production build, local browser QA, and deployed browser QA must pass.
