# Dirt Clicker visual references

> Internal design-study material only. Copyright remains with Sailing Bears. Do not copy these images, icons, characters, wording, or audio into Earthcore builds or public marketing assets.

Retrieved on 2026-09-03 from the official Steam store assets and the official Steam Gameplay Trailer. Exact asset URLs and trailer timestamps are recorded in [`sources.json`](./sources.json).

## Quick reference board

![Dirt Clicker reference board](./reference-board.jpg)

## Image index

| File | Source | What to inspect |
| --- | --- | --- |
| [`official-skill-tree-overview.jpg`](./images/official-skill-tree-overview.jpg) | Steam official screenshot | Dirt remains visible at upper-left; nodes show `current/max`; maxed nodes are strongly orange/gold; close control stays upper-right. |
| [`trailer-10-skill-tree-close.jpg`](./images/trailer-10-skill-tree-close.jpg) | Gameplay Trailer 00:10 | Compact node body, thick dependency lines, strong maxed illumination, readable `0/10` and `0/5` labels. |
| [`trailer-14-skill-tree-wide.jpg`](./images/trailer-14-skill-tree-wide.jpg) | Gameplay Trailer 00:14 | Branch density, spacing, camera scale, and how several subtrees remain understandable together. |
| [`trailer-04-tools-in-motion.jpg`](./images/trailer-04-tools-in-motion.jpg) | Gameplay Trailer 00:04 | Spoon relocation, shadows, cursor relationship, and the persistent dirt counter at upper-left. |
| [`official-field-early.jpg`](./images/official-field-early.jpg) | Steam official screenshot | Sparse starting field, restrained background texture, and tool/shop hierarchy. |
| [`official-field-midgame.jpg`](./images/official-field-midgame.jpg) | Steam official screenshot | Midgame tool/helper density and highlighted interaction targets. |
| [`official-field-lategame.jpg`](./images/official-field-lategame.jpg) | Steam official screenshot | Late-game crowd density, overlap tolerance, inventory visibility, and performance-risk reference. |

## Skill-tree interaction findings

- Opening the skill tree does not remove the resource reference: the official overview keeps dirt in the upper-left.
- Every visible node reports current and maximum level directly, such as `0/10` or `0/5`.
- Maxed nodes are not a subtle border variant; they use a saturated orange/gold fill, glow, and `MAX` label.
- Unpurchased nodes remain high-contrast light tiles, while dependency lines carry most of the tree structure.
- The camera shows a useful local section rather than shrinking the entire tree until labels become unreadable.
- These findings describe interaction principles only. Earthcore keeps its original palette, icons, content, and implementation.

## Refreshing this folder

Use the official Steam app-details endpoint recorded in `sources.json` to check whether screenshots or trailer URLs changed. Keep only a small representative set, update the retrieval date, and regenerate `reference-board.jpg`. Never add the complete trailer or screenshot archive to the repository.
