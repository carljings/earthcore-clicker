---
name: Earthcore Clicker
description: A living pixel dig field framed by compact graphite panels, ivory labels, gold readiness and mint completion.
colors:
  graphite: "#171e1d"
  graphite-deep: "#101615"
  graphite-raised: "#28342f"
  ivory: "#f1f4ea"
  text-muted: "#b8c6ba"
  ink: "#18221d"
  grass: "#6fa45c"
  gold: "#efc96d"
  skill-ready: "#f2a72b"
  mint: "#9fd5a6"
  border: "#607468"
typography:
  display:
    fontFamily: "Bree Serif, Georgia, serif"
    fontSize: "1.42rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Nunito Sans, sans-serif"
    fontSize: "16px"
  label:
    fontFamily: "Nunito Sans, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 800
  skill-label:
    fontFamily: "Nunito Sans, sans-serif"
    fontSize: "14px"
    lineHeight: 1.2
rounded:
  compact: "4px"
  action: "5px"
  control: "7px"
  panel: "8px"
  drawer: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  button-upgrade:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.ink}"
    rounded: "{rounded.action}"
    padding: "9px"
    height: "44px"
  button-map:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.ivory}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "6px 5px"
  navigation-active:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "44px"
  input-member:
    backgroundColor: "{colors.graphite-deep}"
    textColor: "{colors.ivory}"
    rounded: "{rounded.control}"
    padding: "7px 9px"
  store-row-ready:
    backgroundColor: "#324239"
    textColor: "{colors.ivory}"
    rounded: "{rounded.action}"
    padding: "14px 10px"
---

# Design System: Earthcore Clicker

## Overview

**Creative North Star: "The Living Dig Field"**

A continuous green pixel field carries the game. Original tools, crews and soil reactions make progress visible; compact graphite panels hold the decisions around it. Ivory text stays readable, gold identifies purchases and rewards, and mint distinguishes completed skills.

This replaces the former warm wooden workbench direction. It implements the user-pinned interaction direction recorded in `index.html` and `docs/plans/2026-09-05-dirt-inspired-rebuild.md` (direction seed `08365aef`), using original game assets.

**Key Characteristics:**

- One dominant field with continuous materials and integer-grid pixel objects.
- Graphite panels, ivory text, gold readiness and mint completion.
- Physical tool relocation and crew routes connect visible contact to game state.
- A spatial skill tree, explicit touch actions and persistent mobile navigation.

## Colors

Primary gold marks actions, affordable prices and receipts; brighter amber marks affordable skill points. Secondary grass belongs to the playable surface, while mint marks maxed skills and softer green text reports ownership. Graphite, deep graphite and raised graphite separate the page, map and controls. Ivory and muted text provide the reading hierarchy.

Branch colors and treasure rarity colors supplement these roles; they do not replace the explicit price, level, lock or rarity label. The frontmatter records current source values, including the grass fill from `src/render/scene.ts`. Some CSS variable names retain legacy names such as `--wood`; their values now resolve to graphite.

## Typography

Bree Serif is limited to identity, counters and compact headings. Nunito Sans carries controls and descriptive copy; CJK uses the system fallback. Both Latin fonts ship as same-origin WOFF2 files with their licenses.

The base size is 16px. Store item names use 17px, descriptions 13px and prices 15px. Skill names use a 15px base; level and price labels use a 14px base with zoom compensation during normal navigation. Labels have separate lines and an opaque backing above the dependency lines. Full-map overview intentionally reduces text; the inspector remains readable.

## Layout

Desktop uses a 66px header, a flexible field beside a 334px shop column, and a 100px footer area that reserves room for status receipts. The field counter is compact and transparent; a separate shop balance and next goal keep purchase decisions close to prices. Extra field statistics expand on demand.

At 920px and below the layout stacks. A fixed dock exposes digging, tools, workers, skills and backpack; a sixth discovery entry appears only while a cache or timed event is pending; it reserves bottom space and respects the device safe area. Collection remains available through the shop tabs. At 600px and below the header and controls compact further. Touch controls are at least 44px tall; narrow layouts are supported down to 320px.

The skill view expands across the window. Desktop gives the inspector its own 270px side column. On phones the map, inspector and map controls occupy three separate rows, so the inspector never covers a node. The camera opens around the visible growth frontier; panning, zoom, full-map and current-target controls preserve orientation.

## Elevation & Depth

Depth comes from graphite surface steps, restrained green-black shadows, pixel outlines and the tool's ground shadow. The shop uses the shared `0 18px 42px rgba(12,21,17,.34)` shadow vocabulary; the save drawer uses `0 22px 55px rgba(12,21,17,.45)`. Avoid applying drawer shadows to every row.

Terrain textures are clipped as continuous materials. Neighboring cells of the same stage have no internal frame; material boundaries and damage cracks provide depth. Logical cell identity must not become a field of raised buttons.

## Shapes

Controls use small rounded rectangles, typically 4–8px; drawers use 12px. Pixel objects keep stepped silhouettes and dark outlines. Skill points are compact 56px squares with original graphic symbols and an inset current/max badge; names and complete prices sit below.

## Components

### Shop and navigation

Rows group a shared tool sprite, name, effect, owned count and price. Affordable rows gain a muted green surface and a gold price tag. Unaffordable text remains readable. The five shop tabs are tools, workers, skills, backpack and collection; mobile adds the field dock described above, including the conditional discovery entry.

The next goal has one 44px navigation action beside its explanation. Core research, descent and a full backpack take priority over first purchases. First-tool and first-digging-worker goals display their real cost and shortage. Activating a goal locates an existing control with visible focus and never purchases or consumes an item.

Tool and worker rows preview the real gain from one more purchase. The crew contribution ledger opens on request, keeping the first hire visible on desktop and mobile. Its four digging roles share the actual automatic production total; five support roles explain their own gains. A visible note identifies the ×1 reference and the effect of walking and available terrain.

Every tool and worker has a per-expedition purchase cap. Rows show owned/max, remaining stock and sold-out status. The starter spoon is included in ownership but does not consume purchase stock. Grandfathered excess counts stay effective and are labelled, rather than being truncated on load.

Unlocked field commands sit in a separate row below the canvas. Their effect, price, duration, unavailable state and active countdown are readable without hovering. The row must not overlap the terrain, progress, cache controls or completion actions.

In the lower mantle and later, when no upgrade is affordable and rally can be used, a quiet optional hint identifies that existing action. It never spends currency. At 601–920px the header wraps whole control groups and the field reserves space above the bottom dock.

### Discoveries and event choices

Caches and timed events sit below the field in native, initially collapsed disclosures. The field remains free of decision overlays. Ivory names, gold outcomes and mint active boosts keep choices legible; each cache option states its one-box cost, actual reward and game-second duration. Existing stronger or longer effects and inventory constraints are explained before the choice. On phones the controls flow below a stable-height field with two cache columns; desktop allows a bounded scroll region on short screens, while ordinary expanded layouts show all four choices. Existing boosts occupy a separate status row. Timed events also show approximate real seconds at faster speeds; caches can wait.

A newly earned cache gives one brief original pixel-chest motion and a polite count announcement. Loading a save is not a new discovery, and reduced motion keeps the count without the movement. Calibration and decoding have exclusive in-progress controls, explicit cancellation and focus recovery. Calibration green covers 42.5–57.5%, yellow covers the remaining successful 27.5–72.5%; these intervals match real reward thresholds.

Receipts stay readable for a message-length-dependent interval and have an explicit 44px dismissal control. New receipts replace the old timer, and dismissal only restores focus when the player was interacting with the receipt. Space on native controls keeps its ordinary action; field Space still digs.

### Discovery access and return paths

The drawn chest is a real inspection target: pointer or touch opens and locates the existing cache choices without consuming inventory or digging. Its 64×58px normal target includes the bobbing body and count; hover highlights the original pixel shape. The redundant field instruction moves out of the way while a chest is present. The native cache summary is the keyboard equivalent.

The conditional mobile discovery item prioritizes a live event, showing approximate real seconds, then a cache count. It remains available in the shop or skill view and opens the existing disclosure; the separate digging item always returns to the field. Expiring discovery navigation only restores keyboard focus if it held that focus. Skill close and Escape return to the field top and select digging while preserving the previous shop category; an open confirmation dialog receives Escape first.

An explicit descent opens its new event, with no toast covering the short decision window. The collapsed event summary also shows its active effect. Faster modes offer an explicit switch to ×1; this changes normal game speed without resetting the countdown. No automatic slowdown or event-duration change is applied.

Desktop field layout keeps a 260px minimum during expanded discoveries; the decision region scrolls instead of collapsing the yard. Its expanded summaries remain visible during internal scrolling. Mobile keeps the field at its responsive height and lets the page flow below it.

### Skill tree

The 48 nodes grow from manual, automatic and exploration roots into the shared final branch. Hidden branches reveal when their prerequisites reach the required level. Locked nodes show a lock and requirement or shortage; available purchases are gold; maxed points are mint. Level and price update with the balance.

Mouse and keyboard can purchase a focused eligible node. A touch tap inspects first; the independent upgrade button performs the purchase. Moving the map does not purchase. Escape and the visible return button restore the previous shop category.

The inspector presents current-to-next values, conditional or capped effects and the next prerequisite milestone. Theoretical current-block income is labelled as an estimate; the field counter separately measures real receipts. Conditions expand for inactive effects. On narrow screens, the inspector scrolls within 230px, leaving a separate map and toolbar; the heading stays on one line. Locate Current centres the selected node and removes native scrolling offsets from the transform-controlled map.

### Backpack

A five-column independently scrolling grid gives original pixel treasure icons, rarity and stack count the main area. The bag begins at 10 slots and can reach 43. Explicit content-sized rows keep square cells from overlapping on tablets. A compact bottom detail area keeps the wallet, selected icon, actual unit/stack value and three sale actions visible. Collection descriptions expand on request.

On short screens up to 600px high and 920px wide, the backpack can grow with the page so its details do not cover the grid. Short landscape screens above 600px wide show the grid and details in separate columns; narrow portrait screens retain a vertical flow.

Large stacks use the shared compact number format inside grid cells, with exact grouped counts in the inspector and exact counts in accessible names. Hover retains the native tooltip; changing the selected sale item requires focus, touch or a click.

Mouse click sells one item and holding sells a stack. Touch and keyboard select for inspection, then use the sale buttons. A sale updates the actual balance immediately; a bounded particle receipt travels to the visible balance. Reduced motion retains a stationary receipt and removes spatial flight.

### Canvas and crews

The same 140 saved cells rearrange as 14×10 or 10×14 without changing identity. Each passes through grass, dirt, brick, mantle and empty. Clicking an owned tool hits its current cell; hovering and empty ground do not dig.

A continuous hold belongs to one primary pointer or the keyboard. Secondary mouse buttons do not dig, and another finger or input release cannot steal or stop that hold. Dragging out, cancelling, losing focus or hiding the page clears the owner. A held instruction button retains its original press area when new discovery panels move the layout, so a stationary pointer does not lose the gesture; releasing and a new press use the new position.

At normal speed the spoon's authored sequence lasts 780ms: brief compression, impact timing at 70ms, a single full turn with a 104px peak lift, landing compression and a small settling rebound. The nominal relocation is 0.29–0.39 in normalized field distance; a whole-arc headroom limit keeps top-edge jumps visible. Heavier tools keep their lower, faster arcs. Dirt feedback starts at the contact point; relocation alone neither damages nor pays out. A quick click keeps its independent 156ms hand press/release after pointer-up.

The four digging crew types follow continuous routes from their current positions to tools. Shared reservations favor free tools with distance-weighted variety among nearby candidates. Arms grasp the real handle at contact and retract after release. Automatic work is released at contact using measured route timing; walking does not damage another cell. Other helper roles remain visually distinct. Scene counts may be capped without reducing owned production; tools on exhausted cells relocate to remaining terrain, including the edges.

Automatic impact audio follows the first effective work frame, including a tile broken immediately by a strong crew. It uses 45% of the manual impact gain, a shared 150ms interval and manual-hit priority. Muting or hiding the page cancels pending impacts; a revealed page resumes an already unlocked audio context without replaying missed work.

All active world motion and work advance in fixed 1/60 game-second steps, while rendering happens once per real frame. Hold-to-dig repeats every 240 game milliseconds; a discrete click remains one hit. Real-time combo tolerance, audio density and currency flight throttles do not get multiplied again. The usual 70 game-millisecond manual contact delay becomes 17.5 real milliseconds at ×4.

The field shows a compact trailing five-real-second digging income counter below the wallet. It counts actual manual/automatic/progress receipts, not purchases, sales, cache openings or save synchronization. Impact numbers are supplied after settlement. Stage progress pays 75% of a normal rock's reward as work happens and 25% on completion; this describes payment timing rather than new decorative currency.

### Collection choices

The archive groups its three equipped treasures, visible additional effects and candidates together before longer-term records. Each candidate names the oldest treasure it would replace, or the available slot; an equipped candidate explicitly offers removal. Discovery bonuses remain permanent after sale, and equipment adds one more copy while equipped. Opening the archive on a narrow screen brings this decision area into view.

Candidates and receipts show actual before/after values, including replacement losses, probability caps, inactive crews and effects that only apply to the next event. Live updates retain the same button and focus. All sale entry points sum the displayed integer unit prices. A ready contract appears in the next goal; navigation focuses its reward without claiming it, and an explicit claim transfers focus to the next ready reward or the contract heading. Empty loadout slots form one compact row. Layer collection counts stay collapsed until requested and use the actual current-layer drop pools; route actions only navigate. Explicit equipment changes keep the activated candidate visible above feedback.

### Mobile field density

Below 600px, dense fields use an area-and-object-count presentation scale between 0.62 and 1. Sparse openings and desktop fields keep their existing size. Tools, characters, shadows and grips share the transform; simulation, paths and production keep their original coordinates and counts. The recent manual tool is painted last and narrow-screen hit testing follows painted silhouettes before applying a 44px touch margin. When descent is ready, the accessible tool tray opens above that primary action instead of covering it.

### Settings and save drawer

Settings, inputs and confirmations use the same graphite controls and visible focus treatment. Login status and save actions stay explicit. First visits use full animation as requested by the player; an explicitly saved reduced-motion choice takes precedence on later visits. Sound, music and motion choices survive a game reset.

Offline receipts use readable hours, minutes and seconds, identify the ×1 rate and name the eight-hour cap when reached. Brief switches under one second still accrue work without a receipt interrupting play.

Switching store categories dismisses the previous receipt so it cannot cover the new category's actions.

The 64px status receipt has a fixed 76px allocation including spacing, even while empty, so showing or dismissing messages never moves working controls. Long messages scroll inside the bar with an overflow hint and keyboard access; hover or focus pauses dismissal. Backpack positioning happens on navigation or explicit disclosure changes, never when a receipt appears. Disclosure summaries retain their native marker and at least 44px touch height.

A replacement message also respects an ongoing hover or focus pause. Leaving the receipt grants four full seconds before dismissal. On screens at most 920px wide and 600px high, the save drawer uses the safe-area height and keeps its heading and close control fixed while its contents scroll; import confirmation keeps priority over drawer dismissal.

Reaching the inner core opens continued extraction. A compact panel below the field shows the spendable balance against the 10B (10,000M) final skill, the remaining amount and the next legal prerequisite. Its action only opens that skill for inspection. On narrow screens the field leaves room for this new objective. Rock and wealth-cache rewards in the inner core are ×40; base work and treasure prices are unchanged. No descent or next-expedition action is available until the final skill is paid for and the inner core is cleared.

Only actual completion opens the final card. Its action goes directly to permanent research. That area shows the core-data balance and the adjacent next-expedition action states which progress resets. Short landscape layouts show the three research options in columns.

When the current run completes, the skill map closes and the completion action receives visible focus once. Dismissing the card keeps it dismissed during later renders. Importing a completed save keeps the save drawer and its focus intact. Starting the next expedition selects tools, returns to the field and then shows the earned core-data receipt. A positive price shortfall below one dirt is shown as `<1` everywhere; purchase eligibility still uses the exact balance.

At completion, ineffective field commands and active boost chips are hidden, current work is zero, and the data panel states that work has stopped. Its opened panel sits above the completion shortcut; completion metrics use two columns to keep status words readable. Store guidance distinguishes retained digging capability from current work and names the run upgrades that reset. Wealth, survey, calibration and residual events still grant useful immediate rewards. A cache is retained if it would add neither an item nor an effective boost window; existing long power boosts are not charged again.

## Do's and Don'ts

- Do keep the field visually dominant and the shop balance beside purchases.
- Do distinguish gold readiness from mint completion with text and state labels.
- Do preserve current-cell hits, continuous crew routes and terrain identity.
- Do keep touch inspection separate from upgrade or sale actions.
- Do keep reduced motion, keyboard access and visible focus states.
- Don't restore brown panel fills or yellow body text as the main interface palette.
- Don't let skill inspectors or connection lines cover node labels.
- Don't turn same-material terrain cells into separate raised tiles.
- Don't make animation completion responsible for currency or persistence.

### Choices and compact screens

Event summaries name the actual affected quantity: rock rewards, mining income or discovery probability. Processing an event ends its passive effect; returning to the field can retain it. Guaranteed samples that cannot fit leave the event running, while successful risk/decoding choices still award their containers if an item cannot fit. Their probabilities and losses appear before activation.

Survey commands distinguish a permanent probability cap from a temporary tide. A later useful window remains actionable; a tide covering the entire new duration does not justify payment. Labels, tooltips and accessibility names share the reason. The combo readout uses the same formula as damage calculation.

Compact skill screens remove repeated introduction space while keeping a complete selected-node price, a real before/after effect and 44px actions visible. Very short screens use an outer reading scroll instead of shrinking both map and detail into unreadable fragments. The short field hint appears as one line and retires after effective play; hovering and empty-ground clicks do not complete it.
