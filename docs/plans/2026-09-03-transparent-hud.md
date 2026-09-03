# Transparent playfield HUD

## Reference finding

The official Dirt Clicker gameplay trailer keeps the default playfield HUD to one dirt icon and one resource number at the top-left. It does not place a large opaque statistics card over the digging surface; secondary information stays outside the primary action or appears only when requested.

## Design

- Replace the default 286 px stacked HUD with a transparent pixel-dirt icon and the dirt total.
- Move automatic DPS, layer progress, click power, find chance, combo, depth, cleared tiles, core data, cargo, value, and selling into a collapsed `作业数据` disclosure next to the counter.
- Opening the disclosure may temporarily cover the field because it is an explicit user action; closing it restores the unobstructed scene.
- Preserve the existing dirt-flight destination and counter-pulse animation.
- On mobile, retain the same compact default and cap the expanded panel to the available width.

## Verification

- Fresh and late desktop states show only the icon, dirt total, and small disclosure control by default.
- Dirt particles still land on the visible total.
- Expanded data remains complete and keyboard accessible.
- At 390 px, the counter and disclosure do not collide with the centered scene label or right-side event controls.
