# Zoomable skill canvas

## Reference finding

Dirt Clicker presents its skill tree as a continuous full-screen node world: icon-like tiles sit on a patterned background, connections extend beyond the viewport, and the player navigates the graph spatially. The interaction should feel like exploring a map, not scrolling four long dashboard columns.

## Architecture

- Keep each skill as a native HTML button for keyboard, focus, labels, and direct purchase behavior.
- Place the existing four branch graphs inside one transformed skill-map world.
- Add a clipped viewport with pointer-drag panning and wheel zoom around the pointer.
- Add visible zoom-out, percentage, zoom-in, fit-map, and locate-current controls for touch and keyboard users.
- Support `+`, `-`, `0`, and arrow-key navigation while the viewport is focused.
- Clamp zoom and pan so the map cannot be permanently lost off-screen.
- Use a ResizeObserver to refit before interaction and preserve the user's view afterward.
- Continue using the five progressive-focus states; “定位当前” centers the first ready, available, or near node.

## Visual direction

- Remove the four heavy branch-card containers and let the patterned canvas be the shared world.
- Keep branch names as map-region labels.
- Make nodes more tile-like, with stronger state color and quieter long-form descriptions at distant zoom levels.
- Preserve the Earthcore moss/wood/pixel identity rather than copying Dirt Clicker artwork.

## Verification

- Pure geometry tests cover zoom clamping, pointer-centered zoom, and pan bounds.
- Browser tests cover wheel zoom, drag pan, locate-current, keyboard controls, node purchase, and reset/fit.
- Verify desktop, 390 px portrait, touch-sized controls, reduced motion, 60 FPS, and no console errors.
- Full tests and production build must pass before deployment.
