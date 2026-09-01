import type { Layer, PurchaseDefinition, ResearchDefinition } from "./types";

export const EARTH_DEPTH_KM = 6371;

export const LAYERS: Layer[] = [
  { name: "表土层", shortName: "SURFACE", startKm: 0, endKm: 2, blocks: 7, baseHp: 10, dirt: 7, crystals: 0, color: "#9a6942", accent: "#d9b16c", material: "根系与碎石" },
  { name: "沉积层", shortName: "SEDIMENT", startKm: 2, endKm: 35, blocks: 8, baseHp: 20, dirt: 13, crystals: 1, color: "#c38a4a", accent: "#efd18a", material: "石灰岩与化石" },
  { name: "上地幔", shortName: "UPPER MANTLE", startKm: 35, endKm: 410, blocks: 9, baseHp: 36, dirt: 24, crystals: 2, color: "#bd6339", accent: "#f0a35a", material: "橄榄岩与热能晶体" },
  { name: "过渡带", shortName: "TRANSITION", startKm: 410, endKm: 660, blocks: 9, baseHp: 58, dirt: 39, crystals: 4, color: "#9f3f3e", accent: "#ed7560", material: "高压矿物" },
  { name: "下地幔", shortName: "LOWER MANTLE", startKm: 660, endKm: 2890, blocks: 10, baseHp: 86, dirt: 62, crystals: 7, color: "#673444", accent: "#c75d4c", material: "黏滞岩流" },
  { name: "外核", shortName: "OUTER CORE", startKm: 2890, endKm: 5150, blocks: 10, baseHp: 124, dirt: 98, crystals: 12, color: "#3d4055", accent: "#e27645", material: "液态铁镍" },
  { name: "内核", shortName: "INNER CORE", startKm: 5150, endKm: 6371, blocks: 11, baseHp: 175, dirt: 150, crystals: 20, color: "#c45b35", accent: "#ffe0a1", material: "固态铁镍" }
];

export const UPGRADES: PurchaseDefinition[] = [
  { id: "impact", name: "冲击钻头", tag: "手动", description: "每次冲击 +2.0 破岩力", currency: "dirt", baseCost: 24, scale: 1.46 },
  { id: "resonance", name: "共振校准器", tag: "手动", description: "连击增幅更快累积", currency: "dirt", baseCost: 70, scale: 1.56 },
  { id: "rig", name: "扭矩增压器", tag: "钻机", description: "自动钻进 +1.2 / 秒", currency: "crystals", baseCost: 9, scale: 1.7 },
  { id: "conveyor", name: "样本分离器", tag: "回收", description: "每块岩石收益 +12%", currency: "dirt", baseCost: 140, scale: 1.6 }
];

export const DEVICES: PurchaseDefinition[] = [
  { id: "drone", name: "无人钻机", tag: "自动化 01", description: "持续造成 +2.5 / 秒破岩", currency: "crystals", baseCost: 18, scale: 1.72 },
  { id: "belt", name: "轨道传送带", tag: "自动化 02", description: "资源回收额外 +15%", currency: "dirt", baseCost: 220, scale: 1.65 },
  { id: "cooling", name: "深井冷却塔", tag: "自动化 03", description: "地幔以下自动钻速 +18%", currency: "crystals", baseCost: 34, scale: 1.78 }
];

export const RESEARCH: ResearchDefinition[] = [
  { id: "calibration", name: "地心校准", description: "永久提高点击破岩力 15%", cost: 1 },
  { id: "thermal", name: "热障合金", description: "永久提高自动钻速 18%", cost: 1 },
  { id: "seismic", name: "地震雷达", description: "每层额外记录一份样本", cost: 1 }
];

export const DISCOVERY_NAMES = ["琥珀根脉", "螺旋化石", "橄榄石簇", "尖晶石晶格", "熔岩透镜", "磁性涡环"];

export const EVENT_NAMES = ["化石囊", "地下空洞", "磁暴前兆"] as const;
