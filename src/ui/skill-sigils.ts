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
