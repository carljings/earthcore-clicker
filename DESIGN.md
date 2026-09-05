---
name: Earthcore Clicker
description: Warm pixel dig-yard clicker with a dominant canvas field and a narrow wooden tool shed.
colors:
  shell: "#263528"
  cream: "#fff1c7"
  wood: "#4b3323"
  wood-deep: "#2e2119"
  wood-soft: "#6d4a2e"
  ink: "#2d271f"
  moss: "#4f6645"
  moss-deep: "#304533"
  moss-light: "#75905e"
  clay: "#c86f48"
  gold: "#efc96d"
  line: "rgba(255, 238, 188, 0.2)"
typography:
  display:
    fontFamily: "Bree Serif, Georgia, serif"
    fontSize: "1.42rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Bree Serif, Georgia, serif"
    fontSize: "1.2rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "normal"
  body:
    fontFamily: "Nunito Sans, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Nunito Sans, sans-serif"
    fontSize: "0.62rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "0.01em"
rounded:
  xs: "4px"
  sm: "7px"
  md: "9px"
  lg: "12px"
  xl: "13px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "9px 15px"
  button-primary-hover:
    backgroundColor: "#f4d98f"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "9px 15px"
  button-secondary:
    backgroundColor: "rgba(38, 27, 20, 0.42)"
    textColor: "{colors.cream}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "7px 12px"
  button-tab:
    backgroundColor: "transparent"
    textColor: "#d6c193"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 12px"
  card-row:
    backgroundColor: "transparent"
    textColor: "#f9e7ba"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "8px 7px"
  chip-status:
    backgroundColor: "rgba(58, 42, 28, 0.76)"
    textColor: "{colors.cream}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
  input-field:
    backgroundColor: "{colors.wood-deep}"
    textColor: "#fff0c2"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
  surface-panel:
    backgroundColor: "rgba(60, 43, 28, 0.92)"
    textColor: "#fff0bd"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px"
---

# Design System: Earthcore Clicker

## Overview

**Creative North Star: "The Pixel Community Workbench"**

This interface reads like a well-used garden workbench rebuilt as a low-resolution playable dig yard. Warm loam, moss cloth, enamel labels, painted wood, limited colors, and chunky dark outlines do the branding work; the game never slips into a polished dashboard or a sci-fi control room. The canvas is the stage, not decoration. Owned pixel tools begin on an unbroken lawn; a square-edged excavation opens from the center later. The player and the crew use the same physical tool set, and every purchase increases effective ownership; scene sprites are capped and the shop says so. Same-material cells share a continuous surface rather than individual beveled tiles.

The composition stays direct and legible. The field owns most of the screen, the tool shed stays narrow, and the left-side HUD floats as a compact overlay instead of becoming a second layout. On mobile, the layout stacks but keeps the same character: the field still arrives first, the dock still feels like a shop, and the controls stay touchable. The typography pairing keeps the tone grounded and handmade rather than generic or corporate.

**Key Characteristics:**

- Warm earth palette with moss green, wood brown, cream, gold, and clay accents.
- Integer-grid pixel sprites with one shared ink outline across tools, crew, animals, props, ground marks, and the pointer.
- One dominant playable field on the left; one narrow tool-and-progress dock on the right on desktop.
- Canvas-driven tool, worker, dirt, and treasure feedback stays visible instead of being abstracted away.
- The 48-node skill tree opens as a full-screen spatial canvas with drag panning, pointer-centered zoom, and progressive node emphasis.
- Mobile uses `clamp()` plus `svh` to keep the field tall without losing the surrounding UI.
- Keyboard access, reduced-motion handling, and a focus-revealed tool strip are part of the core surface, not an accessibility afterthought.

## Colors

The palette is earthy and utilitarian: moss and shell carry the stage, wood frames the panels, and gold is reserved for active or ready states.

### Primary
- **Signal Gold** (`#efc96d`): the primary call-to-action tone for active tabs, selling, descent prompts, progress fills, and anything that should feel ready now.

### Secondary
- **Moss Green** (`#4f6645`): the playable soil field and the broader landscape behind it.

### Tertiary
- **Kiln Clay** (`#c86f48`): the warm accent for prestige-ready states and a few higher-pressure highlights.

### Neutral
- **Moss Shell** (`#263528`): the outer page background and the stage beyond the field.
- **Workbench Cream** (`#fff1c7`): the main light text, focus ring, and selection color.
- **Workbench Wood** (`#4b3323`): the masthead, main shelf, and standard panel fill.
- **Deep Walnut** (`#2e2119`): the deepest drawer and tab background.
- **Soft Timber** (`#6d4a2e`): secondary button fill and warm utility surfaces.
- **Inkline** (`#2d271f`): text on gold and the darkest icon stroke.
- **Pine Shadow** (`#304533`): inset field depth and the darker moss layer.
- **New Growth** (`#75905e`): lighter field accents and soil variation.
- **Dust Line** (`rgba(255, 238, 188, 0.2)`): borders, dividers, and restrained outlines.

**The Gold-Is-Reserved Rule.** Gold is a status color, not a wallpaper color. Use it for readiness, action, and rewards; let wood and moss carry the rest.

**The Field-First Rule.** The playable soil stays the largest and clearest surface. Panels can frame it, but they do not compete with it.

## Typography

**Display Font:** Bree Serif, Georgia, serif
**Body Font:** Nunito Sans, sans-serif

Both Latin fonts are bundled as same-origin WOFF2 assets with OFL notices. Chinese glyphs use the system CJK fallback. No Google Fonts request or production CSP exception is needed.

**Character:** Bree Serif gives the UI a hand-painted signboard quality; Nunito Sans keeps the dense game text readable and calm. The pairing feels practical, playful, and slightly old-fashioned without becoming ornate.

### Hierarchy
- **Display** (400, 1.42rem, 1): used for the masthead title and the biggest on-screen numerals.
- **Headline** (400, 1.2rem, 1): used for section intros and compact shelf labels.
- **Body** (400, 15px, 1.5): used for explanatory copy, drawer text, and general interface content.
- **Label** (800, minimum 12px): used for tabs, counters, descriptions and action text. Skill labels compensate normal canvas zoom independently of the small node; full-map overview intentionally shrinks text.

**The Serif-Signboard Rule.** Bree Serif is for identity and emphasis, not for paragraphs. The moment the copy turns informational, Nunito Sans takes over.

## Layout

The desktop layout is intentionally asymmetric: a top masthead, a full-height game row, and a footer strip. The game row uses a two-column grid with a wide playfield and a fixed-width right dock, which keeps the store legible without stealing the field's space. The HUD floats over the field on the upper-left so the player can read state without leaving the action.

Responsive behavior is not a shrink-to-fit afterthought. At about `920px`, the interface stacks into a single column, the field gets an explicit `clamp()`-based height that uses `svh`, and the store becomes a scrollable section below the field. At about `600px`, controls tighten further, the header stacks, and the mobile quick readout replaces the desktop cargo drawer. The overall rhythm is a 4px-based micro-grid with a few exact surface exceptions for touch and signboard-like controls.

The skill tab is the deliberate exception to the narrow dock: it expands into a bounded full-screen map surface. The first view focuses the nearest actionable node at a readable scale; dragging explores the branches, wheel or visible controls zoom, and a separate full-map action restores orientation.

**The Field-First Rule.** On every viewport, the first glance should land on the dirt field before it lands on the shop.

## Elevation & Depth

The system uses shallow ambient shadows rather than a floating glass stack. The field gets depth from inset framing, the panels get depth from soft brown shadows, and the canvas itself gets its shape from organic soil blobs and outlined tools. Nothing is over-lit or chrome-plated. Depth comes from warmth, borders, and contrast, not from dramatic blur.

### Shadow Vocabulary
- **Masthead lip** (`0 5px 18px rgba(33, 22, 13, .34)`): separates the top bar from the field.
- **HUD panel** (`0 8px 20px rgba(40, 28, 18, .25)`): lifts the dirt counter and other floating readouts.
- **Utility panel** (`0 12px 28px rgba(44, 29, 17, .32)`): used by cache, event, and other compact brown cards.
- **Store shell** (`0 18px 42px rgba(32, 22, 14, .34)`): the main right dock.
- **CTA lift** (`0 15px 34px rgba(44, 28, 16, .38)`): the gold descent button and other prominent actions.
- **Drawer shadow** (`0 22px 55px rgba(31, 21, 14, .45)`): the save drawer overlay.
- **Inset field edge** (`inset -10px 0 24px rgba(28, 20, 13, .2)`): the carved edge that keeps the playfield feeling dug into the page.

**The Flat-By-Default Rule.** Surfaces stay flat until a role, state, or overlay makes depth useful.

## Shapes

The form language is compact, tactile, and furniture-like. Most surfaces use rounded rectangles with small radii; larger shells sit around 12-13px, while chips, buttons, and tiny controls stay at 4-9px so they feel built rather than pill-shaped. The canvas terrain is the exception: broad tonal lawn patches stay organic, while the later excavation grows with restrained square edges and hairline seams rather than a full-field grid.

Tool silhouettes, field characters, badges, and small icons stay outline-heavy, pixel-stepped, and slightly rotated. That tilt matters: it keeps the world playful and handmade, and it stops the interface from reading like a sterile admin tool. Canvas characters use a consistent `1.5px` logical character scale; tools use integer-coordinate sprite tables scaled between `2.05` and `2.2`.

**The Tactile Radius Rule.** Corners should feel like painted shop fixtures or stitched labels, not soft mobile genericism.

## Components

### Buttons

Primary actions are gold, bold, and compact. Secondary utility actions are wood-toned or transparent, with cream text and subtle borders. Hover states stay close to the base color, changing tone before they change geometry.

- **Primary buttons:** gold fill, ink text, 12px-ish rounding, and a compact signboard scale. Used by the sell action, the descent prompt, and other high-priority affirmations.
- **Secondary buttons:** dark wood fill, cream text, small rounded corners, and a restrained border. Used by save, clear, cache, event, and calibration actions.
- **Tab buttons:** sit inside a dark wood track, switch to gold when active, and keep the active state visually louder than hover.

### Cards / Containers

Card-like surfaces are rows and panels, not glossy product cards. The store rows use a left icon cell, a text block, and a right-aligned cost tag. The HUD containers stay tight, dark, and readable. Purchased tools and workers are part of the field, but the shop cards still need to explain them quickly.

- **Store rows:** transparent or very faintly tinted rows with a bottom divider and a short hover slide.
- **Research and contract rows:** the same row language, with slightly denser copy and a stronger right-side status tag.
- **Panels:** the compact brown HUD and event surfaces that hover over the field.

### Treasure Backpack

The upper-left backpack counter is a shortcut, not a second inventory. Activating it switches the right workbench dock to a dedicated backpack tab, matching the player's existing shop-navigation model and keeping the field unobstructed. The backpack uses five compact columns of real slots. One treasure type occupies one slot and duplicate finds stack behind a visible count; every occupied slot carries its own authored pixel icon, `L1`-`L4` grade, rarity color, base sale value, and hover explanation. Empty slots remain visibly carved into the dark wood so capacity is understood without reading a paragraph. The base ten-slot bag grows through `样本定级` and `深层密库` to 43 slots, enough for the full 42-item original collection. Clicking an occupied slot sells one copy, while the signal-gold primary action sells everything. Capacity, total item count, and current appraisal stay visible above the grid.

Sale feedback bridges the backpack and field in a viewport-level, non-interactive layer. A sold slot flashes, then a bounded stream of pixel dirt travels to the visible balance while an actual-value receipt rises from the source. Batch sales use more particles and a short ascending coin phrase; single sales use a lighter two-note receipt. On scrolled mobile layouts the backpack's own dirt balance receives the effect. Muting removes sound; reduced motion keeps only the stationary receipt and balance color confirmation. Currency and persistence update immediately and never depend on animation completion.

### Chips / Badges

Chips are small status labels for scene names, layer state, live shop flags, and discovered items. They stay dark until they need to show readiness, then they flip to gold and ink.

- **Layer and scene chips:** dark brown pills with cream text and small icon dots.
- **Discovery badges:** compact, bordered pills that become gold when equipped.

### Inputs / Fields

The save code textarea and sync-key field are utilitarian, not ornamental. They use the deepest wood surface, a thin light border, and a focus outline that matches the global accessibility treatment. These fields belong to a drawer, so they should feel like part of a tool chest rather than a separate form system.

### Navigation

The store tabs are a four-up navigation bar that reads like a tool shelf index. On mobile it becomes sticky so the category switcher stays visible while the list scrolls.

### Canvas Stage

The playfield is the signature component. It fills most of the viewport and begins as 140 saved grass tiles, arranged 14×10 on desktop and 10×14 on portrait screens. Every tile owns its material and durability, progressing through grass, dirt, brick, mantle, and an empty hole; restrained seams, varied swatches, sparse grass marks, and surface grain keep the result reading as a dig site rather than a generic checkerboard. Every visible world object—tools, helpers, badgers, carts, flags, caches, veins, treasure glints, ground marks, and pointer—is assembled from integer-aligned rectangles with a shared dark outline. Owned tools are literal objects on the ground. Clicking a tool, holding the continuous-dig control, or using the keyboard digs; pointer movement only highlights a target, and empty ground never generates dirt. A manual hit starts one authored physical sequence: a short press-down windup, a high one-turn arc with a brief apex hold, destination travel that decelerates, compressed landing, and restrained rebound. The blocky shadow remains on the ground beneath the moving tool. Each tool class has its own lift, duration, squash, shake, and debris profile: the spoon is light and airborne, while the breaker and extractor land lower and faster. The origin hit creates a material-matched soil mark, rectangular ring, square debris, and a sub-110ms world shake; earned value and dirt pieces then arc into the transparent upper-left counter. The destination landing emits a small dust puff but no persistent damage mark because that tile has not been mined yet. Combo feedback has three shared thresholds at 5, 12, and 20 hits. These tiers increase number size, debris energy, counter elasticity, shadow warmth, and hit pitch rather than adding modal celebrations. Repeated input reuses the bounded sequence and keeps transient objects capped. Automatic workers do not shake the viewport. Reduced-motion mode removes rotation, lift, shake, debris travel, and resource flight while retaining the soil mark, value, tier color, and counter response.

### Crew Performances

Tool relocation is terrain-aware: preserve the authored landing while it still contains soil, otherwise choose the nearest remaining tile, including edge cells outside the usual central bounce bounds. A stationary tool on a depleted cell relocates before helpers waste further cycles there. Relocation itself pays nothing and keeps the same visible jump sequence.

Each helper type must be readable as a distinct pixel silhouette without opening a stat sheet. Crawlers use gold hard hats and travel to shared tools; the original striped rock badger has a long low body, work hat, and visible implement; haulers push stepped carts; surveyors carry a teal coat and square detector; orange foremen hold clipboards; brown archivists stack outlined sample crates. Crawlers and rock badgers may enter from a staging edge only when first hired; after that, their current field position is persistent and every new route begins there rather than replaying the entrance. Their ledger repeats those roles in plain language and reports the exact derived contribution. Reduced motion holds the same poses while removing travel bob and scanning pulses.

### Connected Skill Tree and Field Commands

The skill tab expands into one spatial progression tree rather than a card catalogue. Its 48 upgrades use compact 48px points with unique original two-character sigils inside larger invisible hit targets; no two skills in the same branch share a mark. Enlarged names and opaque `current/max` level labels stay beneath each point, while full descriptions and prerequisites move into one stable inspector. Level labels sit above the SVG line layer and carry their own midnight surface so dependency lines can never cross the text. Its dedicated palette uses a midnight-blue canvas, high-contrast slate locked points and lines, and saturated orange-gold affordable or maxed points; branch hues remain secondary route identifiers. Current dirt remains in the upper-left title area, matching the player's scan path before they compare prices; the status strip below keeps ready count and the next target visible even though the full-screen skill surface covers the field HUD. A visible upper-right return action and the Escape key both restore the most recent non-skill store tab. The opening camera frames the visible growth frontier instead of the entire empty world: wide screens keep the three current roots or branches in view, while narrow screens preserve a readable node scale. Manual breaking, automatic operations, and anomaly surveying grow upward from three roots, visibly fork and rejoin, then merge into the central geomancy trunk and its 10-billion-dirt endpoint. Future nodes and paths stay hidden until every direct dependency reaches its declared L2/L3 threshold; branches that depend on a parent's maximum level therefore appear only after that parent is full. A new branch then sprouts into the canvas, while purchased nodes change from hollow dark points to branch-colored filled points. Revealed nodes that lack dirt or prerequisites use a CSS-drawn padlock, subdued sigil, and live shortfall label; reaching the price immediately removes the lock and lights the node without reopening the tab. Affordable and maxed points use intentionally strong gold illumination, and automatic framing never pulses a node; only the explicit locate action does so once. SVG dependency paths sit below native HTML buttons so the graph keeps semantic focus, purchase behavior, and keyboard access. Revealed but still locked points remain inspectable instead of becoming unreachable disabled controls. The worker panel separately offers three field commands—rally, hauling rush, and survey pulse—that trade dirt for short boosts. Active commands invert to signal gold and display truthful remaining time; unavailable commands name the worker required to unlock them.

### Expedition Archive Wall

The archive begins with an eight-stamp badge wall and a seven-piece geological mural. Earned badges use signal gold seals while incomplete conditions stay legible but quiet. Relic tiles retain an irregular stone silhouette, inherit the accent color of their source layer, and reveal their true name only after discovery. A one-line resonance summary translates the mural into permanent manual, automatic, and dirt bonuses. First-time badge and relic discoveries enter through a short field-level archive ribbon; it never blocks input and collapses to a static state under reduced motion.

### Keyboard Tool Strip

The shortcut strip is intentionally hidden until focus enters it. When revealed, it becomes a horizontal row of small buttons that mirror the field tools and give keyboard users the same physical targets the pointer sees.

### Work Speed Selector

The `×1 / ×2 / ×4` selector is a compact mechanical detent inside the masthead controls. It uses the same deep-walnut track and signal-gold active state as the tool-shed tabs, exposes `aria-pressed`, and keeps 44px-high targets on mobile. Switching speed receives one short 180ms compression-and-release response; reduced-motion modes keep the color change but remove that spatial feedback. `×1` remains the standard balancing baseline, while higher speeds visibly multiply the HUD's automatic output rate.

### Member and Cloud-Save Drawer

Sound and reduced-motion choices are browser-local preferences, separate from game progression and cloud-save data. An unset motion choice follows the operating system on startup; an explicit user choice wins and survives refresh and game reset.

The save drawer keeps anonymous local play as the default and makes cloud state explicit. Logged-out players see the formal member login fields; a nickname-or-member-ID test login appears only while the API points at localhost. Logged-in players see the confirmed display name plus three deliberate actions: smart sync, download cloud, and upload local. Destructive download/upload paths require confirmation, all network states report through the drawer's live status line, and access tokens never appear in DOM copy or the saved game envelope. The production identity is always the Yudao member token; a nickname is display text, never authentication.

### Single-Tab Ownership

Only one tab per browser origin may run the simulation and write the local save. A second tab becomes a quiet waiting surface with the same workbench materials, explains why it is paused, and automatically takes over after the active tab closes. Web Locks provide the primary ownership boundary, with a short localStorage lease as the compatibility fallback. Waiting tabs never calculate offline rewards.

### Protected Confirmation Dialog

Reset, cloud overwrite, and migration overwrite actions use one in-world confirmation dialog instead of the browser's native prompt. The dialog protects focus, defaults focus to Cancel, keeps both actions at least 44px tall, and uses kiln clay only for the destructive reset confirmation. Automatic output is labeled as rock-breaking force per second; dirt still arrives in batches when a rock breaks, and the HUD tooltip explains that distinction.

## Do's and Don'ts

- Do keep the soil field as the dominant first viewport.
- Do let bought tools live on the field so the player and workers share the same objects.
- Do use gold sparingly for readiness, action, and rewards.
- Do keep Bree Serif for titles, counters, and signboard-like emphasis only.
- Do preserve reduced-motion behavior and the focus-revealed keyboard tool strip.
- Do keep the mobile field height constrained with `clamp()` and `svh` so the main stage stays usable.
- Don't turn the surface into a generic dashboard or a glassmorphism shell.
- Don't hide the tool identities behind abstract icons or detached menus.
- Don't replace the warm wood-and-moss palette with cooler corporate neutrals.
- Don't drop the single-field / narrow-dock composition that gives the game its identity.
