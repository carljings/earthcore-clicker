import { TREASURE_ICON_PATTERNS } from "../game/treasure-icons";
import type { TreasureId } from "../game/types";

export function createTreasureIcon(id: TreasureId, color: string): HTMLElement {
  const icon = document.createElement("span"), pixels = document.createElement("i"), shadows: string[] = [];
  icon.className = "treasure-icon"; icon.style.color = color; icon.setAttribute("aria-hidden", "true");
  for (const [row, line] of TREASURE_ICON_PATTERNS[id].entries()) for (const [column, value] of [...line].entries()) if (value === "#") shadows.push(`${column * 4}px ${row * 4}px 0 currentColor`);
  pixels.style.boxShadow = shadows.join(","); icon.append(pixels); return icon;
}
