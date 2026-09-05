import type { SkillId } from "../game/types";

export const SKILL_SIGILS: Record<SkillId, string> = {
  force: "冲击", tempo: "握柄", combo: "回授", critical: "定位", faultBurst: "爆发", overdrive: "超载",
  spoonBalance: "配重", shovelArc: "弧线", steadyHands: "落点", comboGuard: "余势", earthbreaker: "破手", manualMastery: "归手",
  crew: "轮班", toolNetwork: "联网", logistics: "运输", coordination: "协同", badgerBond: "岩獾", maintenance: "检修",
  sporeTraining: "菌群", golemAssembly: "土偶", rootChorus: "根脉", routePlanning: "工路", nightShift: "夜班", autonomousSite: "自律",
  fortune: "光谱", cacheHunting: "嗅探", appraisal: "定级", archaeology: "考据", relicLore: "遗迹", market: "拍卖",
  rareMap: "奇珍", cacheYield: "增殖", eventCompass: "罗盘", bulkSale: "议价", deepVault: "密库", deepCatalogue: "目录",
  commandReserve: "蓄能", quake: "震击", prospectorSpell: "寻矿", timeDilation: "时层", commandAmplifier: "共振", magneticHarvest: "磁土",
  echoCast: "回声", faultStorm: "风暴", planetPulse: "脉冲", deepRitual: "仪式", earthSong: "回响", coreMastery: "主宰"
};

export function skillSigil(id: SkillId): string { return SKILL_SIGILS[id]; }

const SYMBOLS = {
  hammer: '<path d="m5 4 8 3-2 6-8-3zM9 12l-3 9M14 5l2-2M15 11l3 1"/>',
  spoon: '<ellipse cx="8" cy="7" rx="4" ry="5"/><path d="M8 12v9"/>',
  shovel: '<path d="M5 3h6v4H5zM8 7v7M3 14h10v4l-5 4-5-4z"/>',
  crew: '<path d="M3 9V6h2V4h6v2h2v3zM5 9v6h6V9M3 21v-3l5-3 5 3v3"/>',
  network: '<rect x="2" y="3" width="5" height="5"/><rect x="10" y="14" width="5" height="5"/><path d="M4 8v8h6M7 5h6v9"/>',
  cart: '<path d="M2 6h3l2 9h10l2-7H6M8 19h1m6 0h1"/><circle cx="8" cy="19" r="1"/><circle cx="16" cy="19" r="1"/>',
  paw: '<path d="m8 12-5 6 2 3 3-1 3 1 2-3z"/><ellipse cx="3" cy="9" rx="1.5" ry="2.5"/><ellipse cx="8" cy="7" rx="1.5" ry="2.5"/><ellipse cx="13" cy="9" rx="1.5" ry="2.5"/>',
  mushroom: '<path d="M2 12a7 7 0 0 1 14 0zM6 12v9h6v-9M5 9h1m5-2h1"/>',
  rock: '<path d="m5 4 8 1 4 8-3 7-10-1-2-8zM5 4l4 7 8 2M9 11l-5 8"/>',
  root: '<path d="M9 21V9M9 15l-5-4-2 1M9 17l6-5M9 10C1 12 1 3 2 3c7-1 8 2 7 7ZM9 9c0-7 6-8 8-6 0 5-3 8-8 6Z"/>',
  route: '<circle cx="4" cy="19" r="2"/><path d="M6 19h6a3 3 0 0 0 0-6H6a3 3 0 0 1 0-6h7M10 3l4 4-4 4"/>',
  gem: '<path d="m2 9 5-6h7l5 6-8 12zM2 9h17M7 3l4 18 3-18"/>',
  chest: '<path d="M3 10V6l3-3h8l3 3v4M2 10h16v11H2zM8 9h4v5H8z"/>',
  lens: '<circle cx="8" cy="9" r="6"/><path d="m12 14 6 7M5 9h6M8 6v6"/>',
  fossil: '<path d="M16 16a8 8 0 1 1 1-10M16 16H9a4 4 0 1 1 4-4H9M4 7l3 2M4 15l3-1"/>',
  scroll: '<path d="M5 3h12v15M5 3a3 3 0 0 0-3 3h3v12a3 3 0 0 0 6 0h8a3 3 0 0 1-3 3H8M8 7h6M8 11h5"/>',
  coin: '<ellipse cx="9" cy="7" rx="7" ry="4"/><path d="M2 7v5a7 4 0 0 0 14 0V7M2 12v5a7 4 0 0 0 14 0v-5M5 8v4M9 10v4"/>',
  compass: '<circle cx="10" cy="12" r="8"/><path d="m13 6-6 8 1 4 5-8zM10 2v2M10 20v2"/>',
  bolt: '<path d="m10 2-8 12h6l-1 8 11-14h-7l3-6z"/>',
  wave: '<path d="M2 12h3l3-8 4 16 3-8h4M3 5l2-2M16 20l2 2"/>',
  clock: '<circle cx="9" cy="12" r="8"/><path d="M9 7v5l4 3M6 2h6"/>',
  magnet: '<path d="M2 5h5v8a3 3 0 0 0 6 0V5h5v8a8 8 0 0 1-16 0zM2 9h5M13 9h5"/>',
  planet: '<circle cx="10" cy="12" r="7"/><path d="M6 6c6 1 2 5 6 7s-2 5-1 6M3 15c-6 4 0 9 12-1s5-12 0-8"/>',
} as const;
const MODIFIERS = {
  power: '<path d="M19 2v6M16 5h6"/>',
  speed: '<path d="m17 2 3 3-3 3m4-6 3 3-3 3"/>',
  echo: '<path d="M18 2v3h3M21 2v3M18 8v3h3"/>',
  aim: '<circle cx="20" cy="5" r="3"/><path d="M20 1v2m0 4v2m-4-4h2m4 0h2"/>',
  mastery: '<path d="m16 3 2 2 2-4 2 4 2-2-1 6h-6z"/>',
  time: '<circle cx="20" cy="5" r="4"/><path d="M20 2v3h2"/>',
  value: '<path d="m20 1-4 4 4 4 4-4z"/>',
} as const;
const SKILL_ART: Record<SkillId, [keyof typeof SYMBOLS, keyof typeof MODIFIERS]> = {
  force: ["hammer", "power"], tempo: ["spoon", "speed"], combo: ["hammer", "echo"], critical: ["hammer", "aim"], faultBurst: ["rock", "power"], overdrive: ["hammer", "speed"],
  spoonBalance: ["spoon", "power"], shovelArc: ["shovel", "speed"], steadyHands: ["spoon", "aim"], comboGuard: ["shovel", "echo"], earthbreaker: ["shovel", "power"], manualMastery: ["shovel", "mastery"],
  crew: ["crew", "power"], toolNetwork: ["network", "power"], logistics: ["cart", "speed"], coordination: ["crew", "echo"], badgerBond: ["paw", "power"], maintenance: ["hammer", "time"],
  sporeTraining: ["mushroom", "power"], golemAssembly: ["rock", "echo"], rootChorus: ["root", "echo"], routePlanning: ["route", "speed"], nightShift: ["crew", "time"], autonomousSite: ["network", "mastery"],
  fortune: ["gem", "power"], cacheHunting: ["chest", "aim"], appraisal: ["chest", "power"], archaeology: ["fossil", "aim"], relicLore: ["scroll", "power"], market: ["coin", "value"],
  rareMap: ["gem", "aim"], cacheYield: ["chest", "value"], eventCompass: ["compass", "aim"], bulkSale: ["coin", "power"], deepVault: ["chest", "mastery"], deepCatalogue: ["scroll", "mastery"],
  commandReserve: ["bolt", "power"], quake: ["wave", "power"], prospectorSpell: ["lens", "value"], timeDilation: ["clock", "time"], commandAmplifier: ["bolt", "echo"], magneticHarvest: ["magnet", "value"],
  echoCast: ["wave", "echo"], faultStorm: ["bolt", "speed"], planetPulse: ["planet", "echo"], deepRitual: ["root", "mastery"], earthSong: ["wave", "mastery"], coreMastery: ["planet", "mastery"],
};

/** Original pictograms pair the affected tool or system with its upgrade effect. */
export function skillSigilSvg(id: SkillId): string {
  const [symbol, modifier] = SKILL_ART[id];
  return `<svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(1 3)">${SYMBOLS[symbol]}</g><g class="skill-sigil-modifier" transform="translate(1 1)">${MODIFIERS[modifier]}</g></svg>`;
}
