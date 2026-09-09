import type { BadgeDefinition, ContractDefinition, FieldCommandDefinition, Layer, PurchaseDefinition, RelicFragmentDefinition, ResearchDefinition, TreasureDefinition } from "./types";

export const EARTH_DEPTH_KM = 6371;
export const CORE_REWARD_MULTIPLIER = 40;

export const DEEP_EXPEDITION = {
  layerHealth: [1, 200, 160, 240, 500, 500, 500],
  workerPower: 50,
  layerYield: 3,
  workerDirtPerSecond: 3,
  teamStrike: .001
} as const;

export const LAYERS: Layer[] = [
  { name: "表土层", shortName: "SURFACE", startKm: 0, endKm: 2, blocks: 12, baseHp: 12, dirt: 8, color: "#9a6942", accent: "#d9b16c", material: "根系与碎石" },
  { name: "沉积层", shortName: "SEDIMENT", startKm: 2, endKm: 35, blocks: 16, baseHp: 70, dirt: 28, color: "#c38a4a", accent: "#efd18a", material: "石灰岩与化石" },
  { name: "上地幔", shortName: "UPPER MANTLE", startKm: 35, endKm: 410, blocks: 20, baseHp: 300, dirt: 95, color: "#bd6339", accent: "#f0a35a", material: "橄榄岩与热能晶体" },
  { name: "过渡带", shortName: "TRANSITION", startKm: 410, endKm: 660, blocks: 24, baseHp: 1150, dirt: 320, color: "#9f3f3e", accent: "#ed7560", material: "高压矿物" },
  { name: "下地幔", shortName: "LOWER MANTLE", startKm: 660, endKm: 2890, blocks: 28, baseHp: 4300, dirt: 1050, color: "#673444", accent: "#c75d4c", material: "黏滞岩流" },
  { name: "外核", shortName: "OUTER CORE", startKm: 2890, endKm: 5150, blocks: 32, baseHp: 15500, dirt: 3400, color: "#3d4055", accent: "#e27645", material: "液态铁镍" },
  { name: "内核", shortName: "INNER CORE", startKm: 5150, endKm: 6371, blocks: 36, baseHp: 55000, dirt: 10800, color: "#c45b35", accent: "#ffe0a1", material: "固态铁镍" }
];

export const TOOLS: PurchaseDefinition[] = [
  { id: "striker", name: "旧餐勺", tag: "工具", description: "每次购买，点击挖土 +3 力量", baseCost: 24, scale: 1.52, maxLevel: 30 },
  { id: "resonator", name: "短柄铲", tag: "工具", description: "更快翻土并强化连击", baseCost: 110, scale: 1.58, maxLevel: 24 },
  { id: "scanner", name: "地质镐", tag: "工具", description: "敲开硬土并提高宝物发现率", baseCost: 240, scale: 1.62, maxLevel: 12 },
  { id: "breaker", name: "重型铁锹", tag: "工具", description: "增加三倍暴击概率", baseCost: 720, scale: 1.68, maxLevel: 8 },
  { id: "capacitor", name: "电动耙", tag: "工具", description: "延长地层事件时间", baseCost: 1900, scale: 1.7, maxLevel: 8 },
  { id: "extractor", name: "自动钻土机", tag: "工具", description: "提高每次挖土产量", baseCost: 5200, scale: 1.72, maxLevel: 16 }
];

export const WORKERS: PurchaseDefinition[] = [
  { id: "crawler", name: "搬运工", tag: "助手", description: "走向空闲工具并自动破岩 +3.6 力/秒", baseCost: 150, scale: 1.7, maxLevel: 24 },
  { id: "sporeling", name: "孢子工", tag: "菌灵", description: "弹跳追随工具，自动破岩 +2.4 力/秒", baseCost: 90, scale: 1.68, maxLevel: 24 },
  { id: "golem", name: "黏土偶", tag: "构装", description: "缓慢重踏工具，自动破岩 +12 力/秒", baseCost: 4200, scale: 1.8, maxLevel: 16 },
  { id: "rootkeeper", name: "根脉师", tag: "秘术助手", description: "不直接挖土，每名使全队自动效率 +8%", baseCost: 9000, scale: 1.82, maxLevel: 16 },
  { id: "badger", name: "岩獾助手", tag: "动物", description: "叼起空闲工具刨土 +5.2 力/秒", baseCost: 850, scale: 1.73, maxLevel: 20 },
  { id: "hauler", name: "推车工", tag: "助手", description: "搬走泥土，每块收益 +14%", baseCost: 520, scale: 1.72, maxLevel: 20 },
  { id: "surveyor", name: "寻宝工", tag: "助手", description: "翻找掉落物，提高寻宝与售价", baseCost: 1100, scale: 1.74, maxLevel: 16 },
  { id: "engineer", name: "工头", tag: "助手", description: "强化场上工具与自动产能", baseCost: 2600, scale: 1.76, maxLevel: 16 },
  { id: "archivist", name: "仓库管理员", tag: "助手", description: "提高稀有物品与宝箱概率", baseCost: 6800, scale: 1.78, maxLevel: 12 }
];

export const FIELD_COMMANDS: FieldCommandDefinition[] = [
  { id: "rally", name: "全员冲刺", description: "20 秒内主动与自动破岩 ×2", baseCost: 180, scale: 2.15, requires: "crawler", boost: "damage", duration: 20 },
  { id: "haulRush", name: "集中运土", description: "30 秒内每块泥土产量 ×1.75", baseCost: 480, scale: 2.1, requires: "hauler", boost: "yield", duration: 30 },
  { id: "surveyPulse", name: "精密勘探", description: "45 秒内寻宝概率显著提高", baseCost: 960, scale: 2.05, requires: "surveyor", boost: "find", duration: 45 }
];

export const BADGES: BadgeDefinition[] = [
  { id: "firstDig", name: "第一抔土", description: "破坏第一个岩块", rewardText: "50 泥土", rewardDirt: 50 },
  { id: "toolRack", name: "工具成列", description: "场上拥有 5 件工具", rewardText: "250 泥土", rewardDirt: 250 },
  { id: "crewFormed", name: "五人成班", description: "雇员总数达到 5", rewardText: "1 个异常容器", rewardCaches: 1 },
  { id: "collector", name: "异常目录", description: "记录 8 种宝物", rewardText: "1,200 泥土", rewardDirt: 1200 },
  { id: "cacheExpert", name: "开箱有方", description: "开启 3 个异常容器", rewardText: "1 个异常容器", rewardCaches: 1 },
  { id: "commander", name: "现场指挥", description: "执行一次现场指令", rewardText: "400 泥土", rewardDirt: 400 },
  { id: "deepDiver", name: "地幔来客", description: "清通 3 个地层", rewardText: "2,000 泥土", rewardDirt: 2000 },
  { id: "coreWitness", name: "地心见证", description: "抵达地心", rewardText: "1 地核数据", rewardCoreData: 1 }
];

export const RELIC_FRAGMENTS: RelicFragmentDefinition[] = [
  { id: "surfaceRelic", name: "根脉纹片", description: "刻着植物根系与第一把勺子的浅色石片", layerIndex: 0 },
  { id: "sedimentRelic", name: "古海螺片", description: "记录远古海床纹路的灰白陶片", layerIndex: 1 },
  { id: "mantleRelic", name: "热脉晶片", description: "内部仍有橙色热流缓慢游动", layerIndex: 2 },
  { id: "transitionRelic", name: "高压铭片", description: "表面文字在压力下折叠成双层", layerIndex: 3 },
  { id: "lowerMantleRelic", name: "深流陶片", description: "描绘黏滞岩流和旧勘探站路线", layerIndex: 4 },
  { id: "outerCoreRelic", name: "磁核铁片", description: "靠近工具时会轻微偏转的铁质拼片", layerIndex: 5 },
  { id: "innerCoreRelic", name: "地心冠片", description: "壁画中央最后缺失的金红色核心", layerIndex: 6 }
];

export const SKILLS: PurchaseDefinition[] = [
  { id: "force", name: "冲击工程", tag: "手动树", description: "手动伤害 +15%", baseCost: 80, scale: 1.82, maxLevel: 8 },
  { id: "tempo", name: "节奏握柄", tag: "手动树", description: "所有工具的手动伤害 +10%", baseCost: 650, scale: 1.95, maxLevel: 5, requires: { id: "force", level: 2 } },
  { id: "combo", name: "惯性回授", tag: "手动树", description: "连击加成更强", baseCost: 280, scale: 1.86, maxLevel: 6, requires: { id: "force", level: 2 } },
  { id: "critical", name: "断层定位", tag: "手动树", description: "暴击概率 +4%", baseCost: 980, scale: 1.9, maxLevel: 5, requires: { id: "combo", level: 2 } },
  { id: "faultBurst", name: "裂隙爆发", tag: "手动树", description: "暴击倍率 +0.35", baseCost: 8000, scale: 2.1, maxLevel: 3, requires: { id: "critical", level: 2 } },
  { id: "overdrive", name: "红线超载", tag: "手动树", description: "高连击时伤害暴增", baseCost: 3600, scale: 2, maxLevel: 3, requires: { id: "critical", level: 2 } },
  { id: "spoonBalance", name: "勺面配重", tag: "手动树", description: "手动破岩 +8%", baseCost: 1400, scale: 1.92, maxLevel: 5, requires: { id: "tempo", level: 2 } },
  { id: "shovelArc", name: "翻土弧线", tag: "手动树", description: "连击加成再次提高", baseCost: 3200, scale: 2, maxLevel: 4, requires: { id: "combo", level: 2 } },
  { id: "steadyHands", name: "稳准落点", tag: "手动树", description: "精准命中倍率 +0.08", baseCost: 9000, scale: 2.05, maxLevel: 4, requires: { id: "critical", level: 2 } },
  { id: "comboGuard", name: "余势保留", tag: "手动树", description: "连击衰减速度 -12%", baseCost: 18000, scale: 2.08, maxLevel: 4, requires: { id: "overdrive", level: 1 } },
  { id: "earthbreaker", name: "地层破手", tag: "手动树", description: "手动破岩 +30%", baseCost: 85000, scale: 2.2, maxLevel: 3, requires: { id: "overdrive", level: 2 } },
  { id: "manualMastery", name: "万器归手", tag: "手动树", description: "手动破岩 ×2", baseCost: 650000, scale: 1, maxLevel: 1, requires: [{ id: "earthbreaker", level: 3 }, { id: "faultBurst", level: 3 }] },
  { id: "crew", name: "轮班调度", tag: "自动树", description: "自动破岩 +22%", baseCost: 320, scale: 1.84, maxLevel: 8 },
  { id: "toolNetwork", name: "工具联网", tag: "自动树", description: "每类已购工具提高自动效率", baseCost: 1400, scale: 1.98, maxLevel: 5, requires: { id: "crew", level: 2 } },
  { id: "logistics", name: "封闭运输", tag: "自动树", description: "泥土产量 +12%", baseCost: 760, scale: 1.88, maxLevel: 6, requires: { id: "crew", level: 2 } },
  { id: "coordination", name: "多组协同", tag: "自动树", description: "每类雇员提高自动效率", baseCost: 2200, scale: 1.94, maxLevel: 5, requires: { id: "logistics", level: 2 } },
  { id: "badgerBond", name: "岩獾默契", tag: "自动树", description: "岩獾基础破岩力 +30%", baseCost: 9000, scale: 2.1, maxLevel: 4, requires: { id: "coordination", level: 2 } },
  { id: "maintenance", name: "无人检修", tag: "自动树", description: "自动破岩 +35%", baseCost: 6200, scale: 2, maxLevel: 3, requires: { id: "coordination", level: 2 } },
  { id: "sporeTraining", name: "菌群训练", tag: "自动树", description: "孢子工破岩力 +30%", baseCost: 4800, scale: 2.02, maxLevel: 4, requires: { id: "toolNetwork", level: 2 } },
  { id: "golemAssembly", name: "土偶压制", tag: "自动树", description: "黏土偶破岩力 +30%", baseCost: 14000, scale: 2.08, maxLevel: 4, requires: { id: "coordination", level: 2 } },
  { id: "rootChorus", name: "根脉合唱", tag: "自动树", description: "根脉师增益 +15%", baseCost: 26000, scale: 2.12, maxLevel: 4, requires: { id: "maintenance", level: 2 } },
  { id: "routePlanning", name: "最短工路", tag: "自动树", description: "全队自动破岩 +15%", baseCost: 60000, scale: 2.16, maxLevel: 4, requires: { id: "maintenance", level: 2 } },
  { id: "nightShift", name: "深夜轮班", tag: "自动树", description: "在线与离线自动破岩 +25%", baseCost: 180000, scale: 2.2, maxLevel: 3, requires: { id: "routePlanning", level: 2 } },
  { id: "autonomousSite", name: "自律工地", tag: "自动树", description: "自动破岩 ×2", baseCost: 1200000, scale: 1, maxLevel: 1, requires: [{ id: "nightShift", level: 3 }, { id: "rootChorus", level: 3 }] },
  { id: "fortune", name: "异常光谱", tag: "勘探树", description: "基础宝物概率 +2.8 个百分点", baseCost: 420, scale: 1.86, maxLevel: 8 },
  { id: "cacheHunting", name: "容器嗅探", tag: "勘探树", description: "异常容器概率 +2%", baseCost: 1800, scale: 1.98, maxLevel: 4, requires: { id: "fortune", level: 2 } },
  { id: "appraisal", name: "样本定级", tag: "勘探树", description: "出售价值 +20%，背包 +3格", baseCost: 960, scale: 1.9, maxLevel: 6, requires: { id: "fortune", level: 2 } },
  { id: "archaeology", name: "深层考据", tag: "勘探树", description: "稀有掉落和容器概率提高", baseCost: 2800, scale: 1.96, maxLevel: 5, requires: { id: "appraisal", level: 2 } },
  { id: "relicLore", name: "遗迹共鸣学", tag: "勘探树", description: "每块遗迹拼片的加成 +12%", baseCost: 15000, scale: 2.1, maxLevel: 3, requires: { id: "archaeology", level: 2 } },
  { id: "market", name: "远征拍卖网", tag: "勘探树", description: "出售收益再次提高", baseCost: 7600, scale: 2.02, maxLevel: 3, requires: { id: "archaeology", level: 2 } },
  { id: "rareMap", name: "奇珍地谱", tag: "勘探树", description: "高稀有度宝物权重提高", baseCost: 7000, scale: 2.02, maxLevel: 4, requires: { id: "cacheHunting", level: 2 } },
  { id: "cacheYield", name: "容器增殖", tag: "勘探树", description: "物资容器泥土奖励 +25%", baseCost: 18000, scale: 2.08, maxLevel: 4, requires: { id: "appraisal", level: 2 } },
  { id: "eventCompass", name: "异象罗盘", tag: "勘探树", description: "宝物概率 +4%", baseCost: 52000, scale: 2.12, maxLevel: 4, requires: { id: "relicLore", level: 2 } },
  { id: "bulkSale", name: "整库议价", tag: "勘探树", description: "出售价值 +45%", baseCost: 90000, scale: 2.16, maxLevel: 3, requires: { id: "market", level: 2 } },
  { id: "deepVault", name: "深层密库", tag: "勘探树", description: "异常容器概率 +3%，背包 +5格", baseCost: 260000, scale: 2.2, maxLevel: 3, requires: { id: "eventCompass", level: 2 } },
  { id: "deepCatalogue", name: "地心总目录", tag: "勘探树", description: "寻宝与出售收益 ×2", baseCost: 1800000, scale: 1, maxLevel: 1, requires: [{ id: "bulkSale", level: 3 }, { id: "deepVault", level: 3 }] },
  { id: "commandReserve", name: "秘术蓄能", tag: "秘术树", description: "现场指令消耗 -8%", baseCost: 75000, scale: 2.4, maxLevel: 5, requires: [{ id: "manualMastery", level: 1 }, { id: "autonomousSite", level: 1 }, { id: "deepCatalogue", level: 1 }] },
  { id: "quake", name: "地脉震击", tag: "秘术树", description: "手动与自动破岩 +20%", baseCost: 320000, scale: 2.5, maxLevel: 3, requires: { id: "commandReserve", level: 2 } },
  { id: "prospectorSpell", name: "寻矿咒", tag: "秘术树", description: "宝物与容器概率显著提高", baseCost: 900000, scale: 2.6, maxLevel: 3, requires: { id: "quake", level: 2 } },
  { id: "timeDilation", name: "时层延展", tag: "秘术树", description: "现场指令持续时间 +20%", baseCost: 2500000, scale: 2.7, maxLevel: 3, requires: { id: "prospectorSpell", level: 2 } },
  { id: "commandAmplifier", name: "指令共振", tag: "秘术树", description: "现场指令效果增强", baseCost: 6000000, scale: 2.3, maxLevel: 3, requires: { id: "timeDilation", level: 2 } },
  { id: "magneticHarvest", name: "磁土收束", tag: "秘术树", description: "泥土产量 +25%", baseCost: 12000000, scale: 2.35, maxLevel: 3, requires: { id: "commandAmplifier", level: 2 } },
  { id: "echoCast", name: "双重回声", tag: "秘术树", description: "指令持续时间再 +15%", baseCost: 25000000, scale: 2.4, maxLevel: 3, requires: { id: "commandAmplifier", level: 2 } },
  { id: "faultStorm", name: "断层风暴", tag: "秘术树", description: "手动与自动破岩 +35%", baseCost: 45000000, scale: 2.45, maxLevel: 3, requires: { id: "quake", level: 3 } },
  { id: "planetPulse", name: "行星脉冲", tag: "秘术树", description: "全部产能 +60%", baseCost: 120000000, scale: 2.5, maxLevel: 2, requires: [{ id: "magneticHarvest", level: 3 }, { id: "echoCast", level: 3 }, { id: "faultStorm", level: 3 }] },
  { id: "deepRitual", name: "深层仪式", tag: "秘术树", description: "全部产能 ×2", baseCost: 350000000, scale: 1, maxLevel: 1, requires: { id: "planetPulse", level: 2 } },
  { id: "earthSong", name: "大地回响", tag: "秘术树", description: "全部产能 ×2", baseCost: 1000000000, scale: 1, maxLevel: 1, requires: { id: "deepRitual", level: 1 } },
  { id: "coreMastery", name: "地心主宰", tag: "秘术树", description: "终极突破：全部产能再 ×5，内核挖通后完成远征", baseCost: 10000000000, scale: 1, maxLevel: 1, requires: { id: "earthSong", level: 1 } }
];

export const RESEARCH: ResearchDefinition[] = [
  { id: "drive", name: "地核驱动", description: "永久手动伤害 +18%", baseCost: 1, scale: 1.9 },
  { id: "automation", name: "自律井网", description: "永久自动破岩 +20%", baseCost: 1, scale: 1.9 },
  { id: "geology", name: "深层图谱", description: "永久泥土与售价 +12%", baseCost: 1, scale: 2.15 }
];

const EFFECTS: TreasureDefinition["effect"][] = ["click", "auto", "dirt", "find", "sale", "crit", "cache", "event"];
const EFFECT_NAMES: Record<TreasureDefinition["effect"], string> = { click: "永久手动伤害", auto: "永久自动破岩", dirt: "永久土方产量", find: "永久寻宝概率", sale: "永久出售价值", crit: "永久暴击概率", cache: "永久容器概率", event: "永久事件时长" };
export const TREASURE_TIER_CHANCES = [0.6, 0.28, 0.095, 0.025] as const;
const item = (id: TreasureDefinition["id"], name: string, value: number, minLayer: number, rarity: TreasureDefinition["rarity"], color: string): TreasureDefinition => {
  const rarityIndex = ["普通", "精良", "稀有", "奇珍"].indexOf(rarity), effect = EFFECTS[(minLayer * 4 + rarityIndex) % EFFECTS.length];
  const effectValue = [.012, .02, .035, .06][rarityIndex] + minLayer * .002;
  return { id, name, value, minLayer, rarity, tier: (rarityIndex + 1) as TreasureDefinition["tier"], baseChance: TREASURE_TIER_CHANCES[rarityIndex], color, effect, effectValue, effectText: `${EFFECT_NAMES[effect]} +${Math.round(effectValue * 1000) / 10}%` };
};
export const TREASURES: TreasureDefinition[] = [
  item("amber", "树脂琥珀", 18, 0, "普通", "#f2b35e"), item("seedLocket", "种子吊坠", 22, 0, "普通", "#dba35f"), item("rootIdol", "根脉雕像", 44, 0, "精良", "#db9556"), item("clayWhistle", "陶土哨", 56, 0, "精良", "#c9824c"), item("copperButton", "旧站铜扣", 105, 0, "稀有", "#d17c54"), item("surveyToken", "先遣队铭牌", 280, 0, "奇珍", "#ffe39a"),
  item("fossil", "螺旋化石", 60, 1, "普通", "#e7d7a6"), item("trilobiteComb", "三叶虫梳", 75, 1, "普通", "#cdbb8e"), item("pyriteRose", "黄铁矿花", 145, 1, "精良", "#d8bd6f"), item("tideBottle", "潮纹瓶", 180, 1, "精良", "#9db7ad"), item("shellPlate", "古海甲片", 360, 1, "稀有", "#dbc9a2"), item("chalkMap", "白垩纪岩图", 920, 1, "奇珍", "#fff0c7"),
  item("quartz", "热脉石英", 190, 2, "普通", "#ff9b6a"), item("emberDie", "熔纹骰", 240, 2, "普通", "#e78359"), item("olivineEgg", "橄榄石卵", 470, 2, "精良", "#b7c66b"), item("pyroxeneFeather", "辉石羽片", 580, 2, "精良", "#8fa66b"), item("basaltLens", "玄武岩透镜", 1180, 2, "稀有", "#7a6570"), item("thermalCoil", "天然热能线圈", 3100, 2, "奇珍", "#ffbf78"),
  item("spinel", "尖晶晶格", 620, 3, "普通", "#f06f78"), item("crystalStud", "压晶扣", 780, 3, "普通", "#d76475"), item("pressurePearl", "高压珍珠", 1550, 3, "精良", "#efa0ae"), item("redNeedle", "深红针盘", 1900, 3, "精良", "#e77f91"), item("garnetGear", "石榴石齿轮", 3900, 3, "稀有", "#c94b62"), item("phaseSlate", "相变岩板", 10200, 3, "奇珍", "#ffafaa"),
  item("mantleGlass", "地幔玻璃", 2050, 4, "普通", "#bc7181"), item("mantleSpindle", "地幔纺锤", 2500, 4, "普通", "#a45e72"), item("magmaThread", "岩浆丝束", 5100, 4, "精良", "#e36b52"), item("igneousKite", "火成纸鸢", 6400, 4, "精良", "#d95e48"), item("deepCoral", "深层石珊瑚", 12800, 4, "稀有", "#df8875"), item("seismicBone", "震源骨架", 33500, 4, "奇珍", "#ffd0ae"),
  item("ironPearl", "铁镍珠", 6800, 5, "普通", "#92a5bb"), item("ironRaindrop", "铁雨滴", 8500, 5, "普通", "#778ca5"), item("magneticInk", "磁流墨滴", 17000, 5, "精良", "#748aa9"), item("magneticKey", "极磁钥匙", 21000, 5, "精良", "#667da0"), item("nickelCrown", "镍晶冠", 42500, 5, "稀有", "#c4cad9"), item("voidCompass", "空洞罗盘", 112000, 5, "奇珍", "#b8c8ff"),
  item("coreSeed", "地核种子", 22500, 6, "普通", "#ffd691"), item("morningFlake", "晨星薄片", 28000, 6, "普通", "#e8b967"), item("sunMetal", "日耀金属", 56000, 6, "精良", "#ffb94e"), item("coreBell", "核光铃", 70000, 6, "精良", "#f5a43b"), item("gravityEye", "引力之眼", 142000, 6, "稀有", "#f28b5f"), item("earthHeart", "行星心脏", 380000, 6, "奇珍", "#fff0ad")
];

export const CONTRACTS: ContractDefinition[] = [
  { id: "firstSale", name: "第一批货", description: "累计出售 5 件宝物", reward: "350 泥土" },
  { id: "crewReady", name: "井下成军", description: "雇员总人数达到 3", reward: "1 个异常容器" },
  { id: "collector", name: "异常目录", description: "记录 8 种宝物", reward: "1,200 泥土" },
  { id: "deepDiver", name: "深入地幔", description: "清通 3 个地层", reward: "2 个异常容器" },
  { id: "cacheRunner", name: "容器专家", description: "开启 3 个异常容器", reward: "4,000 泥土" }
];

export const EVENTS = ["化石富集", "地下空洞", "磁暴前兆", "热脉喷涌", "重力潮汐"] as const;
export const EVENT_PUSH_SUCCESS_CHANCE = .68;
export const RUN_MODIFIERS = {
  standard: { name: "标准井况", description: "无额外修正" },
  abundant: { name: "富集井况", description: "土方与寻宝提高，岩层稍硬" },
  fractured: { name: "断裂井况", description: "全部伤害提高，出售价值降低" },
  volatile: { name: "活跃井况", description: "事件更久，异常容器更常见" }
} as const;
