# Assessment A — independent design review

Target: `src/ui/game-view.ts` + `src/ui/hud.ts`, with the directly connected navigation in `src/ui/upgrades.ts` and canvas affordance in `src/render/scene.ts` read for evidence. Read-only. No detector results or other reviewer findings were read.

Inspected PRODUCT.md, DESIGN.md and current source, then used fresh, isolated Playwright/Edge contexts at 390×667, 390×844 and 1280×844. Local preview and release URL were both inspected. All stores were either empty or derived from supplied fixtures, never a real user profile. Initial online request failed through the existing proxy path; a process-only `--no-proxy-server` retry succeeded. All browser processes created for this review were closed. No repo/source mutations.

Live URL: https://carljings.top/earthcore/?release=20260906_143541

## Design specificity

The experience is recognizably authored for this game: a large living grass field, tools that move on contact, crews that visibly take over, restrained graphite purchase surfaces, gold affordability and explicit quantities. The field and the shop have distinct jobs. This is not an interchangeable dashboard. Preserve this structure; the next gains should connect existing visual discoveries to actions and preserve orientation during navigation.

## Two strengths

1. The dominant canvas, visible tool/worker behavior and gold purchase prices form an understandable act → earn → buy loop. Both phone sizes retain a usable field and a clearly labeled persistent navigation bar. In a fresh game, the one-tool scene is visually calm.
2. The new disclosure layout makes caches and events separate decisions below the canvas. Cache choices state cost, effect and duration; explicit rewards remain understandable after the choice. The skill inspector has legible current → next effects and a separate touch upgrade action. These patterns support deliberate choices without putting permanent decision overlays on the soil.

## Priority issues — maximum three

### 1. P2 — “返回挖土场” does not consistently return to a coherent field state

**Reproduction:** On either phone size, open Workers from the dock, open Skills, press the top “返回挖土场” button. With the supplied inventory fixture plus an expanded event, 390×667 ended at scrollY=245, fieldY=-132 and shopY=524.9; the dock still selected Workers. At 390×844, scrollY=186, fieldY=-73 and Workers remained selected. A simpler Field → Skills → close route ended with the field visible but Tools highlighted at both phone sizes. Waiting 500ms after close confirmed this is not a screenshot taken mid-scroll.

**Why:** The action promises a destination, but closes a full-screen panel by restoring a shop category and focusing its tab. The user must tap the dock again to restore a stable field view. This interrupts the common upgrade → see the effect loop.

**Source:** `src/ui/upgrades.ts:58` labels the close button as field return; `:81` restores `lastNonSkillTab` and focuses the tab. `src/ui/game-view.ts:59` has the actual field scrolling behavior, while `:63` updates the dock from shop categories alone.

**Minimum change:** Give the visible “返回挖土场” action one shared field-return behavior: close the skill panel, scroll the field to its beginning, set the dock to Field. It need not reset the previous shop category. Keep Escape semantics explicit if it deliberately differs. Verify the field return from Workers, Backpack and Field at both phone sizes; no scrolling drift and Field selected.

**Evidence:** `online-390x667-close-skills.png`, `online-390x844-close-skills.png`, `confirm-390x667-workers-skill-close.png`, `confirm-390x844-workers-skill-close.png`, `confirmation.json`.

### 2. P2 — The conspicuous chest in the field is a dead interaction target

**Reproduction:** Load a supplied fixture with two sealed caches. A large pixel chest appears at 68% width / 24% height of the canvas, using the same physical-object treatment as the clickable tools. Tap/click its body. On all three live viewports, the details remained closed, cache count remained 2 and scrollY remained 0. The only actionable chest entry is the disclosure beneath the field.

**Why:** New players have just learned to click physical things in the field. The chest attracts attention, then gives no response. On the short phone the instruction label also overlaps its upper edge. This delays discovering that the chest has four useful opening choices.

**Source:** `src/render/scene.ts:771` draws the chest, but `:77` resolves only tools as canvas targets. `src/ui/game-view.ts:99` routes canvas presses into digging. `src/ui/hud.ts:27` supplies the actual chest disclosure.

**Minimum change:** Make the existing visible chest a discovery shortcut: open and scroll to the existing cache disclosure, without spending a box. Prefer a keyboard-accessible button aligned with the chest, or an explicit compact HUD “宝箱 2” button if keeping canvas decoration purely visual. Reuse the existing choices; do not add a second chooser or an auto-opening overlay. Verify that activation never digs, spends currency or opens a cache automatically.

**Evidence:** `confirm-1280x844-chest-click.png`, `confirm-390x667-chest-click.png`, `confirm-390x844-chest-click.png`, `confirmation.json` records before/after open/count/scroll values.

### 3. P2 — A running event hides both its effect and, on the short phone, its entry

**Reproduction:** Load a fixture with “化石富集”, 90 game seconds and two caches. The initially collapsed summary only reads event name + time; its active “泥土 ×1.5” effect is only revealed by expansion. At 390×667 the event row occupies y=592.4–650.4 while the fixed dock starts at y≈603, so the event name/countdown are covered. At 390×844 the row is visible, but the effect is still hidden. Desktop also shows only the name/time in the collapsed state. Opening the cache pushes the event farther down. No event indicator appears on the dock while shopping.

**Why:** The player can miss a limited-time discovery and cannot connect a changed income rate with its active cause unless they expand the event and remember the effect. This is especially noticeable after opening a box or visiting the shop. The fix should preserve the welcome collapse-by-default behavior.

**Source:** `src/ui/hud.ts:35` keeps the effect in the collapsed body; `:143–145` computes the effect separately from the summary. `src/ui/game-view.ts:55` moves the row below the field, and `:57–63` render static dock labels.

**Minimum change:** Put the already computed active effect in the collapsed event summary (for example, “化石富集 · 产土 ×1.5 · 89游戏秒”). Add a compact live-event marker to the persistent Field dock entry while the row is out of view; tapping that marker can bring the existing event summary into view. Avoid another permanent full-width panel. Verify name/effect/time remain visible above the dock at 390×667, including while a cache is expanded and at ×4 speed.

**Evidence:** `online-390x667-discovery.png`, `online-390x844-discovery.png`, `online-1280x844-discovery.png`, `confirm-390x844-event-effect.png`, `observations.json`, `online-observations.json`, `confirmation.json`.

## Cognitive load and emotional rhythm

The primary digging task has low intrinsic complexity, and progressive disclosure keeps the immediate scene calm. The main extra burden is maintaining orientation and recalling hidden effects. Of the eight cognitive-load checklist areas, two have concrete friction: minimal choices (phone shop presents five shop tabs plus the five persistent dock entries) and working memory (skill close state and active event effect). Five fixed dock entries are a reasonable stable vocabulary by themselves; their count is not evidence that the dock should be redesigned. The remaining grouping, hierarchy, focused action and disclosure patterns are effective. Overall: moderate local friction, not broad information overload.

Emotionally, the opening is quiet and inviting, and the first worker visibly automating a familiar tool creates a strong reward. The chest appearance is a useful discovery peak, weakened by its dead target. The skill inspector makes growth understandable, but an inconsistent exit interrupts the satisfying “upgrade then observe” ending. Showing the event's current effect makes changed output feel earned and explainable. No economy changes are needed for these improvements.

Relevant personas: a new touch player will try the chest first; a returning player quickly switching Workers → Skills → Field notices the navigation mismatch; a player on a short phone can miss the timed event under the fixed dock.

## Nielsen heuristic scores

Subjective ratings of this audited UI surface only; 0=poor, 4=excellent. Not an overall game score and not a claim of authenticated acceptance.

| Heuristic | Score / 4 | Evidence boundary |
|---|---:|---|
| Visibility of system status | 2 | Balance, income and counts clear; active event effect/entry hidden |
| Match with real world | 3 | Physical tool interaction strong; chest affordance inconsistent |
| User control and freedom | 2 | Dock exits work; skill return destination disagrees with label |
| Consistency and standards | 3 | Native disclosure and visual state vocabulary consistent |
| Error prevention | 3 | Explicit touch upgrades, costs, insufficient states and separate cache choices |
| Recognition rather than recall | 2 | Chest route and timed effects require inference or memory |
| Flexibility and efficiency | 3 | Dock, keyboard hints, speed controls and direct purchase actions |
| Aesthetic and minimalist design | 3 | Strong field/shop hierarchy, small amount of duplicate phone navigation |
| Error recovery | 3 | Readable action feedback and explicit dismiss/cancel paths; account recovery not exercised |
| Help and documentation | 2 | Useful field and effect instructions, discoverability gaps at chest/event |
| Total | 26 / 40 | Subjective UI heuristic sum |

Questions skipped: this is an independently delegated assessment; the parent owns synthesis and the authorized optimization decision.

Memory use: prior preference was used only to keep the scope on visible growth, direct interaction and evidence boundaries; all findings above were checked against current source and current isolated browser runs. Relevant registry lines: MEMORY.md:329–336.
