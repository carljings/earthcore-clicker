# Spoon motion refinement

## Reference finding

Frame-by-frame inspection of Dirt Clicker shows a collision-driven ground-plane launch: the spoon separates clearly from its shadow, rotates roughly once rather than blurring through multiple turns, eases across the lawn, then lands with a readable compression and small contact effect.

## Chosen motion

- Keep the pointer-contact direction and deterministic destination logic.
- Extend the spoon sequence from 0.50 s to about 0.68 s.
- Raise the spoon apex from 14 px to about 30 px and increase apparent air scale.
- Replace the two-turn 0.3 s spin with one decelerating turn.
- Add a short apex hold, then a compressed landing and restrained rebound.
- Emit a small material-matched landing puff at the destination without granting extra dirt or shaking the camera.
- Keep heavy tools lower and faster than the spoon.
- Preserve the existing reduced-motion path: immediate relocation with no lift or rotation.

## Verification

- Motion tests assert windup, high apex, apex hold, one-turn landing, rebound, and per-tool durations.
- Tool relocation remains bounded and collision-directed.
- Browser QA covers one spoon on fresh grass, repeated input, multiple tools, workers, 390 px viewport, and reduced motion.
- Full tests, production build, and deployed console checks must remain clean.
