// <stdin>
var import_node_fs = require("node:fs");

// src/game/content.ts
var EARTH_DEPTH_KM = 6371;
var DEEP_EXPEDITION = {
  layerHealth: [1, 200, 160, 240, 500, 500, 500],
  workerPower: 50,
  layerYield: 3,
  workerDirtPerSecond: 3,
  teamStrike: 1e-3
};
var LAYERS = [
  { name: "\u8868\u571F\u5C42", shortName: "SURFACE", startKm: 0, endKm: 2, blocks: 12, baseHp: 12, dirt: 8, color: "#9a6942", accent: "#d9b16c", material: "\u6839\u7CFB\u4E0E\u788E\u77F3" },
  { name: "\u6C89\u79EF\u5C42", shortName: "SEDIMENT", startKm: 2, endKm: 35, blocks: 16, baseHp: 70, dirt: 28, color: "#c38a4a", accent: "#efd18a", material: "\u77F3\u7070\u5CA9\u4E0E\u5316\u77F3" },
  { name: "\u4E0A\u5730\u5E54", shortName: "UPPER MANTLE", startKm: 35, endKm: 410, blocks: 20, baseHp: 300, dirt: 95, color: "#bd6339", accent: "#f0a35a", material: "\u6A44\u6984\u5CA9\u4E0E\u70ED\u80FD\u6676\u4F53" },
  { name: "\u8FC7\u6E21\u5E26", shortName: "TRANSITION", startKm: 410, endKm: 660, blocks: 24, baseHp: 1150, dirt: 320, color: "#9f3f3e", accent: "#ed7560", material: "\u9AD8\u538B\u77FF\u7269" },
  { name: "\u4E0B\u5730\u5E54", shortName: "LOWER MANTLE", startKm: 660, endKm: 2890, blocks: 28, baseHp: 4300, dirt: 1050, color: "#673444", accent: "#c75d4c", material: "\u9ECF\u6EDE\u5CA9\u6D41" },
  { name: "\u5916\u6838", shortName: "OUTER CORE", startKm: 2890, endKm: 5150, blocks: 32, baseHp: 15500, dirt: 3400, color: "#3d4055", accent: "#e27645", material: "\u6DB2\u6001\u94C1\u954D" },
  { name: "\u5185\u6838", shortName: "INNER CORE", startKm: 5150, endKm: 6371, blocks: 36, baseHp: 55e3, dirt: 10800, color: "#c45b35", accent: "#ffe0a1", material: "\u56FA\u6001\u94C1\u954D" }
];
var TOOLS = [
  { id: "striker", name: "\u65E7\u9910\u52FA", tag: "\u5DE5\u5177", description: "\u6BCF\u6B21\u8D2D\u4E70\uFF0C\u70B9\u51FB\u6316\u571F +3 \u529B\u91CF", baseCost: 24, scale: 1.52 },
  { id: "resonator", name: "\u77ED\u67C4\u94F2", tag: "\u5DE5\u5177", description: "\u66F4\u5FEB\u7FFB\u571F\u5E76\u5F3A\u5316\u8FDE\u51FB", baseCost: 110, scale: 1.58 },
  { id: "scanner", name: "\u5730\u8D28\u9550", tag: "\u5DE5\u5177", description: "\u6572\u5F00\u786C\u571F\u5E76\u63D0\u9AD8\u5B9D\u7269\u53D1\u73B0\u7387", baseCost: 240, scale: 1.62 },
  { id: "breaker", name: "\u91CD\u578B\u94C1\u9539", tag: "\u5DE5\u5177", description: "\u589E\u52A0\u4E09\u500D\u66B4\u51FB\u6982\u7387", baseCost: 720, scale: 1.68 },
  { id: "capacitor", name: "\u7535\u52A8\u8019", tag: "\u5DE5\u5177", description: "\u5EF6\u957F\u5730\u5C42\u4E8B\u4EF6\u65F6\u95F4", baseCost: 1900, scale: 1.7 },
  { id: "extractor", name: "\u81EA\u52A8\u94BB\u571F\u673A", tag: "\u5DE5\u5177", description: "\u63D0\u9AD8\u6BCF\u6B21\u6316\u571F\u4EA7\u91CF", baseCost: 5200, scale: 1.72 }
];
var WORKERS = [
  { id: "crawler", name: "\u642C\u8FD0\u5DE5", tag: "\u52A9\u624B", description: "\u8D70\u5411\u7A7A\u95F2\u5DE5\u5177\u5E76\u81EA\u52A8\u7834\u5CA9 +3.6 \u529B/\u79D2", baseCost: 150, scale: 1.7 },
  { id: "sporeling", name: "\u5B62\u5B50\u5DE5", tag: "\u83CC\u7075", description: "\u5F39\u8DF3\u8FFD\u968F\u5DE5\u5177\uFF0C\u81EA\u52A8\u7834\u5CA9 +2.4 \u529B/\u79D2", baseCost: 90, scale: 1.68 },
  { id: "golem", name: "\u9ECF\u571F\u5076", tag: "\u6784\u88C5", description: "\u7F13\u6162\u91CD\u8E0F\u5DE5\u5177\uFF0C\u81EA\u52A8\u7834\u5CA9 +12 \u529B/\u79D2", baseCost: 4200, scale: 1.8 },
  { id: "rootkeeper", name: "\u6839\u8109\u5E08", tag: "\u79D8\u672F\u52A9\u624B", description: "\u4E0D\u76F4\u63A5\u6316\u571F\uFF0C\u6BCF\u540D\u4F7F\u5168\u961F\u81EA\u52A8\u6548\u7387 +8%", baseCost: 9e3, scale: 1.82 },
  { id: "badger", name: "\u5CA9\u737E\u52A9\u624B", tag: "\u52A8\u7269", description: "\u53FC\u8D77\u7A7A\u95F2\u5DE5\u5177\u5228\u571F +5.2 \u529B/\u79D2", baseCost: 850, scale: 1.73 },
  { id: "hauler", name: "\u63A8\u8F66\u5DE5", tag: "\u52A9\u624B", description: "\u642C\u8D70\u6CE5\u571F\uFF0C\u6BCF\u5757\u6536\u76CA +14%", baseCost: 520, scale: 1.72 },
  { id: "surveyor", name: "\u5BFB\u5B9D\u5DE5", tag: "\u52A9\u624B", description: "\u7FFB\u627E\u6389\u843D\u7269\uFF0C\u63D0\u9AD8\u5BFB\u5B9D\u4E0E\u552E\u4EF7", baseCost: 1100, scale: 1.74 },
  { id: "engineer", name: "\u5DE5\u5934", tag: "\u52A9\u624B", description: "\u5F3A\u5316\u573A\u4E0A\u5DE5\u5177\u4E0E\u81EA\u52A8\u4EA7\u80FD", baseCost: 2600, scale: 1.76 },
  { id: "archivist", name: "\u4ED3\u5E93\u7BA1\u7406\u5458", tag: "\u52A9\u624B", description: "\u63D0\u9AD8\u7A00\u6709\u7269\u54C1\u4E0E\u5B9D\u7BB1\u6982\u7387", baseCost: 6800, scale: 1.78 }
];
var FIELD_COMMANDS = [
  { id: "rally", name: "\u5168\u5458\u51B2\u523A", description: "20 \u79D2\u5185\u4E3B\u52A8\u4E0E\u81EA\u52A8\u7834\u5CA9 \xD72", baseCost: 180, scale: 2.15, requires: "crawler", boost: "damage", duration: 20 },
  { id: "haulRush", name: "\u96C6\u4E2D\u8FD0\u571F", description: "30 \u79D2\u5185\u6BCF\u5757\u6CE5\u571F\u4EA7\u91CF \xD71.75", baseCost: 480, scale: 2.1, requires: "hauler", boost: "yield", duration: 30 },
  { id: "surveyPulse", name: "\u7CBE\u5BC6\u52D8\u63A2", description: "45 \u79D2\u5185\u5BFB\u5B9D\u6982\u7387\u663E\u8457\u63D0\u9AD8", baseCost: 960, scale: 2.05, requires: "surveyor", boost: "find", duration: 45 }
];
var BADGES = [
  { id: "firstDig", name: "\u7B2C\u4E00\u6294\u571F", description: "\u7834\u574F\u7B2C\u4E00\u4E2A\u5CA9\u5757", rewardText: "50 \u6CE5\u571F", rewardDirt: 50 },
  { id: "toolRack", name: "\u5DE5\u5177\u6210\u5217", description: "\u573A\u4E0A\u62E5\u6709 5 \u4EF6\u5DE5\u5177", rewardText: "250 \u6CE5\u571F", rewardDirt: 250 },
  { id: "crewFormed", name: "\u4E94\u4EBA\u6210\u73ED", description: "\u96C7\u5458\u603B\u6570\u8FBE\u5230 5", rewardText: "1 \u4E2A\u5F02\u5E38\u5BB9\u5668", rewardCaches: 1 },
  { id: "collector", name: "\u5F02\u5E38\u76EE\u5F55", description: "\u8BB0\u5F55 8 \u79CD\u5B9D\u7269", rewardText: "1,200 \u6CE5\u571F", rewardDirt: 1200 },
  { id: "cacheExpert", name: "\u5F00\u7BB1\u6709\u65B9", description: "\u5F00\u542F 3 \u4E2A\u5F02\u5E38\u5BB9\u5668", rewardText: "1 \u4E2A\u5F02\u5E38\u5BB9\u5668", rewardCaches: 1 },
  { id: "commander", name: "\u73B0\u573A\u6307\u6325", description: "\u6267\u884C\u4E00\u6B21\u73B0\u573A\u6307\u4EE4", rewardText: "400 \u6CE5\u571F", rewardDirt: 400 },
  { id: "deepDiver", name: "\u5730\u5E54\u6765\u5BA2", description: "\u6E05\u901A 3 \u4E2A\u5730\u5C42", rewardText: "2,000 \u6CE5\u571F", rewardDirt: 2e3 },
  { id: "coreWitness", name: "\u5730\u5FC3\u89C1\u8BC1", description: "\u62B5\u8FBE\u5730\u5FC3", rewardText: "1 \u5730\u6838\u6570\u636E", rewardCoreData: 1 }
];
var RELIC_FRAGMENTS = [
  { id: "surfaceRelic", name: "\u6839\u8109\u7EB9\u7247", description: "\u523B\u7740\u690D\u7269\u6839\u7CFB\u4E0E\u7B2C\u4E00\u628A\u52FA\u5B50\u7684\u6D45\u8272\u77F3\u7247", layerIndex: 0 },
  { id: "sedimentRelic", name: "\u53E4\u6D77\u87BA\u7247", description: "\u8BB0\u5F55\u8FDC\u53E4\u6D77\u5E8A\u7EB9\u8DEF\u7684\u7070\u767D\u9676\u7247", layerIndex: 1 },
  { id: "mantleRelic", name: "\u70ED\u8109\u6676\u7247", description: "\u5185\u90E8\u4ECD\u6709\u6A59\u8272\u70ED\u6D41\u7F13\u6162\u6E38\u52A8", layerIndex: 2 },
  { id: "transitionRelic", name: "\u9AD8\u538B\u94ED\u7247", description: "\u8868\u9762\u6587\u5B57\u5728\u538B\u529B\u4E0B\u6298\u53E0\u6210\u53CC\u5C42", layerIndex: 3 },
  { id: "lowerMantleRelic", name: "\u6DF1\u6D41\u9676\u7247", description: "\u63CF\u7ED8\u9ECF\u6EDE\u5CA9\u6D41\u548C\u65E7\u52D8\u63A2\u7AD9\u8DEF\u7EBF", layerIndex: 4 },
  { id: "outerCoreRelic", name: "\u78C1\u6838\u94C1\u7247", description: "\u9760\u8FD1\u5DE5\u5177\u65F6\u4F1A\u8F7B\u5FAE\u504F\u8F6C\u7684\u94C1\u8D28\u62FC\u7247", layerIndex: 5 },
  { id: "innerCoreRelic", name: "\u5730\u5FC3\u51A0\u7247", description: "\u58C1\u753B\u4E2D\u592E\u6700\u540E\u7F3A\u5931\u7684\u91D1\u7EA2\u8272\u6838\u5FC3", layerIndex: 6 }
];
var SKILLS = [
  { id: "force", name: "\u51B2\u51FB\u5DE5\u7A0B", tag: "\u624B\u52A8\u6811", description: "\u624B\u52A8\u4F24\u5BB3 +15%", baseCost: 80, scale: 1.82, maxLevel: 8 },
  { id: "tempo", name: "\u8282\u594F\u63E1\u67C4", tag: "\u624B\u52A8\u6811", description: "\u6240\u6709\u5DE5\u5177\u7684\u624B\u52A8\u4F24\u5BB3 +10%", baseCost: 650, scale: 1.95, maxLevel: 5, requires: { id: "force", level: 2 } },
  { id: "combo", name: "\u60EF\u6027\u56DE\u6388", tag: "\u624B\u52A8\u6811", description: "\u8FDE\u51FB\u52A0\u6210\u66F4\u5F3A", baseCost: 280, scale: 1.86, maxLevel: 6, requires: { id: "force", level: 2 } },
  { id: "critical", name: "\u65AD\u5C42\u5B9A\u4F4D", tag: "\u624B\u52A8\u6811", description: "\u66B4\u51FB\u6982\u7387 +4%", baseCost: 980, scale: 1.9, maxLevel: 5, requires: { id: "combo", level: 2 } },
  { id: "faultBurst", name: "\u88C2\u9699\u7206\u53D1", tag: "\u624B\u52A8\u6811", description: "\u66B4\u51FB\u500D\u7387 +0.35", baseCost: 8e3, scale: 2.1, maxLevel: 3, requires: { id: "critical", level: 2 } },
  { id: "overdrive", name: "\u7EA2\u7EBF\u8D85\u8F7D", tag: "\u624B\u52A8\u6811", description: "\u9AD8\u8FDE\u51FB\u65F6\u4F24\u5BB3\u66B4\u589E", baseCost: 3600, scale: 2, maxLevel: 3, requires: { id: "critical", level: 2 } },
  { id: "spoonBalance", name: "\u52FA\u9762\u914D\u91CD", tag: "\u624B\u52A8\u6811", description: "\u624B\u52A8\u7834\u5CA9 +8%", baseCost: 1400, scale: 1.92, maxLevel: 5, requires: { id: "tempo", level: 2 } },
  { id: "shovelArc", name: "\u7FFB\u571F\u5F27\u7EBF", tag: "\u624B\u52A8\u6811", description: "\u8FDE\u51FB\u52A0\u6210\u518D\u6B21\u63D0\u9AD8", baseCost: 3200, scale: 2, maxLevel: 4, requires: { id: "combo", level: 2 } },
  { id: "steadyHands", name: "\u7A33\u51C6\u843D\u70B9", tag: "\u624B\u52A8\u6811", description: "\u7CBE\u51C6\u547D\u4E2D\u500D\u7387 +0.08", baseCost: 9e3, scale: 2.05, maxLevel: 4, requires: { id: "critical", level: 2 } },
  { id: "comboGuard", name: "\u4F59\u52BF\u4FDD\u7559", tag: "\u624B\u52A8\u6811", description: "\u8FDE\u51FB\u8870\u51CF\u901F\u5EA6 -12%", baseCost: 18e3, scale: 2.08, maxLevel: 4, requires: { id: "overdrive", level: 1 } },
  { id: "earthbreaker", name: "\u5730\u5C42\u7834\u624B", tag: "\u624B\u52A8\u6811", description: "\u624B\u52A8\u7834\u5CA9 +30%", baseCost: 85e3, scale: 2.2, maxLevel: 3, requires: { id: "overdrive", level: 2 } },
  { id: "manualMastery", name: "\u4E07\u5668\u5F52\u624B", tag: "\u624B\u52A8\u6811", description: "\u624B\u52A8\u7834\u5CA9 \xD72", baseCost: 65e4, scale: 1, maxLevel: 1, requires: [{ id: "earthbreaker", level: 3 }, { id: "faultBurst", level: 3 }] },
  { id: "crew", name: "\u8F6E\u73ED\u8C03\u5EA6", tag: "\u81EA\u52A8\u6811", description: "\u81EA\u52A8\u7834\u5CA9 +22%", baseCost: 320, scale: 1.84, maxLevel: 8 },
  { id: "toolNetwork", name: "\u5DE5\u5177\u8054\u7F51", tag: "\u81EA\u52A8\u6811", description: "\u6BCF\u7C7B\u5DF2\u8D2D\u5DE5\u5177\u63D0\u9AD8\u81EA\u52A8\u6548\u7387", baseCost: 1400, scale: 1.98, maxLevel: 5, requires: { id: "crew", level: 2 } },
  { id: "logistics", name: "\u5C01\u95ED\u8FD0\u8F93", tag: "\u81EA\u52A8\u6811", description: "\u6CE5\u571F\u4EA7\u91CF +12%", baseCost: 760, scale: 1.88, maxLevel: 6, requires: { id: "crew", level: 2 } },
  { id: "coordination", name: "\u591A\u7EC4\u534F\u540C", tag: "\u81EA\u52A8\u6811", description: "\u6BCF\u7C7B\u96C7\u5458\u63D0\u9AD8\u81EA\u52A8\u6548\u7387", baseCost: 2200, scale: 1.94, maxLevel: 5, requires: { id: "logistics", level: 2 } },
  { id: "badgerBond", name: "\u5CA9\u737E\u9ED8\u5951", tag: "\u81EA\u52A8\u6811", description: "\u5CA9\u737E\u57FA\u7840\u7834\u5CA9\u529B +30%", baseCost: 9e3, scale: 2.1, maxLevel: 4, requires: { id: "coordination", level: 2 } },
  { id: "maintenance", name: "\u65E0\u4EBA\u68C0\u4FEE", tag: "\u81EA\u52A8\u6811", description: "\u81EA\u52A8\u7834\u5CA9 +35%", baseCost: 6200, scale: 2, maxLevel: 3, requires: { id: "coordination", level: 2 } },
  { id: "sporeTraining", name: "\u83CC\u7FA4\u8BAD\u7EC3", tag: "\u81EA\u52A8\u6811", description: "\u5B62\u5B50\u5DE5\u7834\u5CA9\u529B +30%", baseCost: 4800, scale: 2.02, maxLevel: 4, requires: { id: "toolNetwork", level: 2 } },
  { id: "golemAssembly", name: "\u571F\u5076\u538B\u5236", tag: "\u81EA\u52A8\u6811", description: "\u9ECF\u571F\u5076\u7834\u5CA9\u529B +30%", baseCost: 14e3, scale: 2.08, maxLevel: 4, requires: { id: "coordination", level: 2 } },
  { id: "rootChorus", name: "\u6839\u8109\u5408\u5531", tag: "\u81EA\u52A8\u6811", description: "\u6839\u8109\u5E08\u589E\u76CA +15%", baseCost: 26e3, scale: 2.12, maxLevel: 4, requires: { id: "maintenance", level: 2 } },
  { id: "routePlanning", name: "\u6700\u77ED\u5DE5\u8DEF", tag: "\u81EA\u52A8\u6811", description: "\u5168\u961F\u81EA\u52A8\u7834\u5CA9 +15%", baseCost: 6e4, scale: 2.16, maxLevel: 4, requires: { id: "maintenance", level: 2 } },
  { id: "nightShift", name: "\u6DF1\u591C\u8F6E\u73ED", tag: "\u81EA\u52A8\u6811", description: "\u5728\u7EBF\u4E0E\u79BB\u7EBF\u81EA\u52A8\u7834\u5CA9 +25%", baseCost: 18e4, scale: 2.2, maxLevel: 3, requires: { id: "routePlanning", level: 2 } },
  { id: "autonomousSite", name: "\u81EA\u5F8B\u5DE5\u5730", tag: "\u81EA\u52A8\u6811", description: "\u81EA\u52A8\u7834\u5CA9 \xD72", baseCost: 12e5, scale: 1, maxLevel: 1, requires: [{ id: "nightShift", level: 3 }, { id: "rootChorus", level: 3 }] },
  { id: "fortune", name: "\u5F02\u5E38\u5149\u8C31", tag: "\u52D8\u63A2\u6811", description: "\u5B9D\u7269\u6982\u7387 +3%", baseCost: 420, scale: 1.86, maxLevel: 8 },
  { id: "cacheHunting", name: "\u5BB9\u5668\u55C5\u63A2", tag: "\u52D8\u63A2\u6811", description: "\u5F02\u5E38\u5BB9\u5668\u6982\u7387 +2%", baseCost: 1800, scale: 1.98, maxLevel: 4, requires: { id: "fortune", level: 2 } },
  { id: "appraisal", name: "\u6837\u672C\u5B9A\u7EA7", tag: "\u52D8\u63A2\u6811", description: "\u51FA\u552E\u4EF7\u503C +20%\uFF0C\u80CC\u5305 +3\u683C", baseCost: 960, scale: 1.9, maxLevel: 6, requires: { id: "fortune", level: 2 } },
  { id: "archaeology", name: "\u6DF1\u5C42\u8003\u636E", tag: "\u52D8\u63A2\u6811", description: "\u7A00\u6709\u6389\u843D\u548C\u5BB9\u5668\u6982\u7387\u63D0\u9AD8", baseCost: 2800, scale: 1.96, maxLevel: 5, requires: { id: "appraisal", level: 2 } },
  { id: "relicLore", name: "\u9057\u8FF9\u5171\u9E23\u5B66", tag: "\u52D8\u63A2\u6811", description: "\u6BCF\u5757\u9057\u8FF9\u62FC\u7247\u7684\u52A0\u6210 +12%", baseCost: 15e3, scale: 2.1, maxLevel: 3, requires: { id: "archaeology", level: 2 } },
  { id: "market", name: "\u8FDC\u5F81\u62CD\u5356\u7F51", tag: "\u52D8\u63A2\u6811", description: "\u51FA\u552E\u6536\u76CA\u518D\u6B21\u63D0\u9AD8", baseCost: 7600, scale: 2.02, maxLevel: 3, requires: { id: "archaeology", level: 2 } },
  { id: "rareMap", name: "\u5947\u73CD\u5730\u8C31", tag: "\u52D8\u63A2\u6811", description: "\u9AD8\u7A00\u6709\u5EA6\u5B9D\u7269\u6743\u91CD\u63D0\u9AD8", baseCost: 7e3, scale: 2.02, maxLevel: 4, requires: { id: "cacheHunting", level: 2 } },
  { id: "cacheYield", name: "\u5BB9\u5668\u589E\u6B96", tag: "\u52D8\u63A2\u6811", description: "\u7269\u8D44\u5BB9\u5668\u6CE5\u571F\u5956\u52B1 +25%", baseCost: 18e3, scale: 2.08, maxLevel: 4, requires: { id: "appraisal", level: 2 } },
  { id: "eventCompass", name: "\u5F02\u8C61\u7F57\u76D8", tag: "\u52D8\u63A2\u6811", description: "\u5B9D\u7269\u6982\u7387 +4%", baseCost: 52e3, scale: 2.12, maxLevel: 4, requires: { id: "relicLore", level: 2 } },
  { id: "bulkSale", name: "\u6574\u5E93\u8BAE\u4EF7", tag: "\u52D8\u63A2\u6811", description: "\u51FA\u552E\u4EF7\u503C +45%", baseCost: 9e4, scale: 2.16, maxLevel: 3, requires: { id: "market", level: 2 } },
  { id: "deepVault", name: "\u6DF1\u5C42\u5BC6\u5E93", tag: "\u52D8\u63A2\u6811", description: "\u5F02\u5E38\u5BB9\u5668\u6982\u7387 +3%\uFF0C\u80CC\u5305 +5\u683C", baseCost: 26e4, scale: 2.2, maxLevel: 3, requires: { id: "eventCompass", level: 2 } },
  { id: "deepCatalogue", name: "\u5730\u5FC3\u603B\u76EE\u5F55", tag: "\u52D8\u63A2\u6811", description: "\u5BFB\u5B9D\u4E0E\u51FA\u552E\u6536\u76CA \xD72", baseCost: 18e5, scale: 1, maxLevel: 1, requires: [{ id: "bulkSale", level: 3 }, { id: "deepVault", level: 3 }] },
  { id: "commandReserve", name: "\u79D8\u672F\u84C4\u80FD", tag: "\u79D8\u672F\u6811", description: "\u73B0\u573A\u6307\u4EE4\u6D88\u8017 -8%", baseCost: 75e3, scale: 2.4, maxLevel: 5, requires: [{ id: "manualMastery", level: 1 }, { id: "autonomousSite", level: 1 }, { id: "deepCatalogue", level: 1 }] },
  { id: "quake", name: "\u5730\u8109\u9707\u51FB", tag: "\u79D8\u672F\u6811", description: "\u624B\u52A8\u4E0E\u81EA\u52A8\u7834\u5CA9 +20%", baseCost: 32e4, scale: 2.5, maxLevel: 3, requires: { id: "commandReserve", level: 2 } },
  { id: "prospectorSpell", name: "\u5BFB\u77FF\u5492", tag: "\u79D8\u672F\u6811", description: "\u5B9D\u7269\u4E0E\u5BB9\u5668\u6982\u7387\u663E\u8457\u63D0\u9AD8", baseCost: 9e5, scale: 2.6, maxLevel: 3, requires: { id: "quake", level: 2 } },
  { id: "timeDilation", name: "\u65F6\u5C42\u5EF6\u5C55", tag: "\u79D8\u672F\u6811", description: "\u73B0\u573A\u6307\u4EE4\u6301\u7EED\u65F6\u95F4 +20%", baseCost: 25e5, scale: 2.7, maxLevel: 3, requires: { id: "prospectorSpell", level: 2 } },
  { id: "commandAmplifier", name: "\u6307\u4EE4\u5171\u632F", tag: "\u79D8\u672F\u6811", description: "\u73B0\u573A\u6307\u4EE4\u6548\u679C\u589E\u5F3A", baseCost: 6e6, scale: 2.3, maxLevel: 3, requires: { id: "timeDilation", level: 2 } },
  { id: "magneticHarvest", name: "\u78C1\u571F\u6536\u675F", tag: "\u79D8\u672F\u6811", description: "\u6CE5\u571F\u4EA7\u91CF +25%", baseCost: 12e6, scale: 2.35, maxLevel: 3, requires: { id: "commandAmplifier", level: 2 } },
  { id: "echoCast", name: "\u53CC\u91CD\u56DE\u58F0", tag: "\u79D8\u672F\u6811", description: "\u6307\u4EE4\u6301\u7EED\u65F6\u95F4\u518D +15%", baseCost: 25e6, scale: 2.4, maxLevel: 3, requires: { id: "commandAmplifier", level: 2 } },
  { id: "faultStorm", name: "\u65AD\u5C42\u98CE\u66B4", tag: "\u79D8\u672F\u6811", description: "\u624B\u52A8\u4E0E\u81EA\u52A8\u7834\u5CA9 +35%", baseCost: 45e6, scale: 2.45, maxLevel: 3, requires: { id: "quake", level: 3 } },
  { id: "planetPulse", name: "\u884C\u661F\u8109\u51B2", tag: "\u79D8\u672F\u6811", description: "\u5168\u90E8\u4EA7\u80FD +60%", baseCost: 12e7, scale: 2.5, maxLevel: 2, requires: [{ id: "magneticHarvest", level: 3 }, { id: "echoCast", level: 3 }, { id: "faultStorm", level: 3 }] },
  { id: "deepRitual", name: "\u6DF1\u5C42\u4EEA\u5F0F", tag: "\u79D8\u672F\u6811", description: "\u5168\u90E8\u4EA7\u80FD \xD72", baseCost: 35e7, scale: 1, maxLevel: 1, requires: { id: "planetPulse", level: 2 } },
  { id: "earthSong", name: "\u5927\u5730\u56DE\u54CD", tag: "\u79D8\u672F\u6811", description: "\u5168\u90E8\u4EA7\u80FD \xD72", baseCost: 1e9, scale: 1, maxLevel: 1, requires: { id: "deepRitual", level: 1 } },
  { id: "coreMastery", name: "\u5730\u5FC3\u4E3B\u5BB0", tag: "\u79D8\u672F\u6811", description: "\u7EC8\u6781\u76EE\u6807\uFF1A\u5168\u90E8\u4EA7\u80FD\u518D \xD75", baseCost: 1e10, scale: 1, maxLevel: 1, requires: { id: "earthSong", level: 1 }, minCores: 1 }
];
var EFFECTS = ["click", "auto", "dirt", "find", "sale", "crit", "cache", "event"];
var EFFECT_NAMES = { click: "\u6C38\u4E45\u624B\u52A8\u4F24\u5BB3", auto: "\u6C38\u4E45\u81EA\u52A8\u7834\u5CA9", dirt: "\u6C38\u4E45\u571F\u65B9\u4EA7\u91CF", find: "\u6C38\u4E45\u5BFB\u5B9D\u6982\u7387", sale: "\u6C38\u4E45\u51FA\u552E\u4EF7\u503C", crit: "\u6C38\u4E45\u66B4\u51FB\u6982\u7387", cache: "\u6C38\u4E45\u5BB9\u5668\u6982\u7387", event: "\u6C38\u4E45\u4E8B\u4EF6\u65F6\u957F" };
var TREASURE_TIER_CHANCES = [0.6, 0.28, 0.095, 0.025];
var item = (id, name, value, minLayer, rarity, color) => {
  const rarityIndex = ["\u666E\u901A", "\u7CBE\u826F", "\u7A00\u6709", "\u5947\u73CD"].indexOf(rarity), effect = EFFECTS[(minLayer * 4 + rarityIndex) % EFFECTS.length];
  const effectValue = [0.012, 0.02, 0.035, 0.06][rarityIndex] + minLayer * 2e-3;
  return { id, name, value, minLayer, rarity, tier: rarityIndex + 1, baseChance: TREASURE_TIER_CHANCES[rarityIndex], color, effect, effectValue, effectText: `${EFFECT_NAMES[effect]} +${Math.round(effectValue * 1e3) / 10}%` };
};
var TREASURES = [
  item("amber", "\u6811\u8102\u7425\u73C0", 18, 0, "\u666E\u901A", "#f2b35e"),
  item("seedLocket", "\u79CD\u5B50\u540A\u5760", 22, 0, "\u666E\u901A", "#dba35f"),
  item("rootIdol", "\u6839\u8109\u96D5\u50CF", 44, 0, "\u7CBE\u826F", "#db9556"),
  item("clayWhistle", "\u9676\u571F\u54E8", 56, 0, "\u7CBE\u826F", "#c9824c"),
  item("copperButton", "\u65E7\u7AD9\u94DC\u6263", 105, 0, "\u7A00\u6709", "#d17c54"),
  item("surveyToken", "\u5148\u9063\u961F\u94ED\u724C", 280, 0, "\u5947\u73CD", "#ffe39a"),
  item("fossil", "\u87BA\u65CB\u5316\u77F3", 60, 1, "\u666E\u901A", "#e7d7a6"),
  item("trilobiteComb", "\u4E09\u53F6\u866B\u68B3", 75, 1, "\u666E\u901A", "#cdbb8e"),
  item("pyriteRose", "\u9EC4\u94C1\u77FF\u82B1", 145, 1, "\u7CBE\u826F", "#d8bd6f"),
  item("tideBottle", "\u6F6E\u7EB9\u74F6", 180, 1, "\u7CBE\u826F", "#9db7ad"),
  item("shellPlate", "\u53E4\u6D77\u7532\u7247", 360, 1, "\u7A00\u6709", "#dbc9a2"),
  item("chalkMap", "\u767D\u57A9\u7EAA\u5CA9\u56FE", 920, 1, "\u5947\u73CD", "#fff0c7"),
  item("quartz", "\u70ED\u8109\u77F3\u82F1", 190, 2, "\u666E\u901A", "#ff9b6a"),
  item("emberDie", "\u7194\u7EB9\u9AB0", 240, 2, "\u666E\u901A", "#e78359"),
  item("olivineEgg", "\u6A44\u6984\u77F3\u5375", 470, 2, "\u7CBE\u826F", "#b7c66b"),
  item("pyroxeneFeather", "\u8F89\u77F3\u7FBD\u7247", 580, 2, "\u7CBE\u826F", "#8fa66b"),
  item("basaltLens", "\u7384\u6B66\u5CA9\u900F\u955C", 1180, 2, "\u7A00\u6709", "#7a6570"),
  item("thermalCoil", "\u5929\u7136\u70ED\u80FD\u7EBF\u5708", 3100, 2, "\u5947\u73CD", "#ffbf78"),
  item("spinel", "\u5C16\u6676\u6676\u683C", 620, 3, "\u666E\u901A", "#f06f78"),
  item("crystalStud", "\u538B\u6676\u6263", 780, 3, "\u666E\u901A", "#d76475"),
  item("pressurePearl", "\u9AD8\u538B\u73CD\u73E0", 1550, 3, "\u7CBE\u826F", "#efa0ae"),
  item("redNeedle", "\u6DF1\u7EA2\u9488\u76D8", 1900, 3, "\u7CBE\u826F", "#e77f91"),
  item("garnetGear", "\u77F3\u69B4\u77F3\u9F7F\u8F6E", 3900, 3, "\u7A00\u6709", "#c94b62"),
  item("phaseSlate", "\u76F8\u53D8\u5CA9\u677F", 10200, 3, "\u5947\u73CD", "#ffafaa"),
  item("mantleGlass", "\u5730\u5E54\u73BB\u7483", 2050, 4, "\u666E\u901A", "#bc7181"),
  item("mantleSpindle", "\u5730\u5E54\u7EBA\u9524", 2500, 4, "\u666E\u901A", "#a45e72"),
  item("magmaThread", "\u5CA9\u6D46\u4E1D\u675F", 5100, 4, "\u7CBE\u826F", "#e36b52"),
  item("igneousKite", "\u706B\u6210\u7EB8\u9E22", 6400, 4, "\u7CBE\u826F", "#d95e48"),
  item("deepCoral", "\u6DF1\u5C42\u77F3\u73CA\u745A", 12800, 4, "\u7A00\u6709", "#df8875"),
  item("seismicBone", "\u9707\u6E90\u9AA8\u67B6", 33500, 4, "\u5947\u73CD", "#ffd0ae"),
  item("ironPearl", "\u94C1\u954D\u73E0", 6800, 5, "\u666E\u901A", "#92a5bb"),
  item("ironRaindrop", "\u94C1\u96E8\u6EF4", 8500, 5, "\u666E\u901A", "#778ca5"),
  item("magneticInk", "\u78C1\u6D41\u58A8\u6EF4", 17e3, 5, "\u7CBE\u826F", "#748aa9"),
  item("magneticKey", "\u6781\u78C1\u94A5\u5319", 21e3, 5, "\u7CBE\u826F", "#667da0"),
  item("nickelCrown", "\u954D\u6676\u51A0", 42500, 5, "\u7A00\u6709", "#c4cad9"),
  item("voidCompass", "\u7A7A\u6D1E\u7F57\u76D8", 112e3, 5, "\u5947\u73CD", "#b8c8ff"),
  item("coreSeed", "\u5730\u6838\u79CD\u5B50", 22500, 6, "\u666E\u901A", "#ffd691"),
  item("morningFlake", "\u6668\u661F\u8584\u7247", 28e3, 6, "\u666E\u901A", "#e8b967"),
  item("sunMetal", "\u65E5\u8000\u91D1\u5C5E", 56e3, 6, "\u7CBE\u826F", "#ffb94e"),
  item("coreBell", "\u6838\u5149\u94C3", 7e4, 6, "\u7CBE\u826F", "#f5a43b"),
  item("gravityEye", "\u5F15\u529B\u4E4B\u773C", 142e3, 6, "\u7A00\u6709", "#f28b5f"),
  item("earthHeart", "\u884C\u661F\u5FC3\u810F", 38e4, 6, "\u5947\u73CD", "#fff0ad")
];
var CONTRACTS = [
  { id: "firstSale", name: "\u7B2C\u4E00\u6279\u8D27", description: "\u7D2F\u8BA1\u51FA\u552E 5 \u4EF6\u5B9D\u7269", reward: "350 \u6CE5\u571F" },
  { id: "crewReady", name: "\u4E95\u4E0B\u6210\u519B", description: "\u96C7\u5458\u603B\u4EBA\u6570\u8FBE\u5230 3", reward: "1 \u4E2A\u5F02\u5E38\u5BB9\u5668" },
  { id: "collector", name: "\u5F02\u5E38\u76EE\u5F55", description: "\u8BB0\u5F55 8 \u79CD\u5B9D\u7269", reward: "1,200 \u6CE5\u571F" },
  { id: "deepDiver", name: "\u6DF1\u5165\u5730\u5E54", description: "\u6E05\u901A 3 \u4E2A\u5730\u5C42", reward: "2 \u4E2A\u5F02\u5E38\u5BB9\u5668" },
  { id: "cacheRunner", name: "\u5BB9\u5668\u4E13\u5BB6", description: "\u5F00\u542F 3 \u4E2A\u5F02\u5E38\u5BB9\u5668", reward: "4,000 \u6CE5\u571F" }
];
var EVENTS = ["\u5316\u77F3\u5BCC\u96C6", "\u5730\u4E0B\u7A7A\u6D1E", "\u78C1\u66B4\u524D\u5146", "\u70ED\u8109\u55B7\u6D8C", "\u91CD\u529B\u6F6E\u6C50"];

// src/game/math.ts
function getWorkerBasePower(state, id) {
  const base = { crawler: 3.6, sporeling: 2.4, golem: 12, badger: 5.2 }[id] ?? 0;
  return base * (state.runRules === 2 ? DEEP_EXPEDITION.workerPower : 1);
}
function getLayerDirt(state) {
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  return layer.dirt * (state.runRules === 2 && state.layerIndex > 0 ? DEEP_EXPEDITION.layerYield : 1);
}
function getAutoWorkerContributions(state) {
  return {
    crawler: state.workers.crawler * getWorkerBasePower(state, "crawler"),
    sporeling: state.workers.sporeling * getWorkerBasePower(state, "sporeling") * (1 + state.skills.sporeTraining * 0.3),
    golem: state.workers.golem * getWorkerBasePower(state, "golem") * (1 + state.skills.golemAssembly * 0.3),
    badger: state.workers.badger * getWorkerBasePower(state, "badger") * (1 + state.skills.badgerBond * 0.3)
  };
}
var costAtLevel = (base, scale, level) => Math.ceil(base * Math.pow(scale, Math.max(0, level)));
var blockHealth = (layer, blockIndex, runRules = 2) => Math.ceil(layer.baseHp * (runRules === 2 ? DEEP_EXPEDITION.layerHealth[LAYERS.indexOf(layer)] ?? 1 : 1) * (layer.startKm === 0 ? 1 : 1.08) * Math.pow(1.115, blockIndex) * (blockIndex === layer.blocks - 1 ? 1.65 : 1));
function getDepthKm(state) {
  if (state.layerIndex >= LAYERS.length) return EARTH_DEPTH_KM;
  const layer = LAYERS[state.layerIndex];
  if (state.awaitingDescent) return layer.endKm;
  const maxHp = blockHealth(layer, state.blockIndex, state.runRules), withinBlock = 1 - state.blockHealth / maxHp, local = (state.blockIndex + Math.max(0, withinBlock)) / layer.blocks;
  return Math.round(layer.startKm + (layer.endKm - layer.startKm) * local);
}
function getCollectionBonuses(state) {
  const result = { click: 0, auto: 0, dirt: 0, find: 0, sale: 0, crit: 0, cache: 0, event: 0 };
  for (const id of state.discoveries) {
    const item2 = TREASURES.find((entry) => entry.id === id);
    if (item2) result[item2.effect] += item2.effectValue;
  }
  for (const id of state.equipped) {
    const item2 = TREASURES.find((entry) => entry.id === id);
    if (item2) result[item2.effect] += item2.effectValue;
  }
  return result;
}
function getInventoryCapacity(state) {
  return 10 + state.skills.appraisal * 3 + state.skills.deepVault * 5;
}
function getStats(state) {
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  const collection = getCollectionBonuses(state);
  const relicCount = state.relicFragments.length, relicStrength = 1 + state.skills.relicLore * 0.12, relicClick = 1 + relicCount * 0.015 * relicStrength, relicAuto = 1 + relicCount * 0.02 * relicStrength, relicDirt = 1 + relicCount * 0.012 * relicStrength;
  const eventDamage = state.activeEvent === "\u5730\u4E0B\u7A7A\u6D1E" ? 1.5 : state.activeEvent === "\u91CD\u529B\u6F6E\u6C50" ? 0.7 : 1;
  const modifierDamage = state.runModifier === "fractured" ? 1.22 : state.runModifier === "abundant" ? 0.92 : 1;
  const toolEfficiency = 1 + state.workers.engineer * 0.08;
  const overdrive = state.combo >= 18 ? 1 + state.skills.overdrive * 0.35 : 1;
  const comboMultiplier = 1 + Math.min(25, state.combo) * (0.018 + state.tools.resonator * 5e-3 * toolEfficiency + state.skills.combo * 4e-3 + state.skills.shovelArc * 3e-3);
  const boostDamage = state.boosts.damage > 0 ? 2 + state.skills.commandAmplifier * 0.15 : 1;
  const globalMystic = (1 + state.skills.planetPulse * 0.6) * (state.skills.deepRitual ? 2 : 1) * (state.skills.earthSong ? 2 : 1) * (state.skills.coreMastery ? 5 : 1);
  const spellPower = (1 + state.skills.quake * 0.2 + state.skills.faultStorm * 0.35) * globalMystic;
  const manualTraining = (1 + state.skills.force * 0.15 + state.skills.tempo * 0.1 + state.skills.spoonBalance * 0.08 + state.skills.earthbreaker * 0.3 + collection.click) * (state.skills.manualMastery ? 2 : 1) * (1 + state.research.drive * 0.18) * relicClick;
  const directClickDamage = (3 + state.tools.striker * 3 * toolEfficiency) * manualTraining * comboMultiplier * overdrive * spellPower * eventDamage * boostDamage * modifierDamage;
  const workerKinds = Object.values(state.workers).filter((level) => level > 0).length;
  const coordination = 1 + workerKinds * state.skills.coordination * 0.035;
  const toolKinds = 1 + Object.entries(state.tools).filter(([id, level]) => id !== "striker" && level > 0).length;
  const workerPower = Object.values(getAutoWorkerContributions(state)).reduce((sum, contribution) => sum + contribution, 0);
  const toolNetwork = 1 + toolKinds * state.skills.toolNetwork * 0.025;
  const rootAura = 1 + state.workers.rootkeeper * 0.08 * (1 + state.skills.rootChorus * 0.15);
  const autoDamage = workerPower * (1 + state.workers.engineer * 0.12) * (1 + state.skills.crew * 0.22 + state.skills.maintenance * 0.35 + state.skills.routePlanning * 0.15 + state.skills.nightShift * 0.25 + collection.auto) * (state.skills.autonomousSite ? 2 : 1) * (1 + state.research.automation * 0.2) * relicAuto * coordination * toolNetwork * rootAura * spellPower * eventDamage * boostDamage * modifierDamage;
  const teamStrikeDamage = state.runRules === 2 ? autoDamage * DEEP_EXPEDITION.teamStrike * manualTraining * (1 + (comboMultiplier - 1) * 0.25) * (1 + (overdrive - 1) * 0.25) : 0;
  const clickDamage = directClickDamage + teamStrikeDamage;
  const eventYield = state.activeEvent === "\u70ED\u8109\u55B7\u6D8C" ? 1.6 : 1;
  const boostYield = state.boosts.yield > 0 ? 1.75 + state.skills.commandAmplifier * 0.1 : 1;
  const modifierYield = state.runModifier === "abundant" ? 1.2 : 1;
  const dirtMultiplier = (1 + state.workers.hauler * 0.14 + state.skills.logistics * 0.12 + state.skills.magneticHarvest * 0.25 + state.tools.extractor * 0.1 * toolEfficiency + collection.dirt) * (1 + state.research.geology * 0.12) * relicDirt * globalMystic * eventYield * boostYield * modifierYield;
  const boostFind = state.boosts.find > 0 ? 0.18 + state.skills.commandAmplifier * 0.03 : 0;
  const eventFind = state.activeEvent === "\u91CD\u529B\u6F6E\u6C50" ? 0.14 : 0;
  const modifierFind = state.runModifier === "abundant" ? 0.08 : 0;
  const findBase = 0.08 + state.tools.scanner * 0.022 * toolEfficiency + state.workers.surveyor * 0.014 + state.skills.fortune * 0.028 + state.skills.prospectorSpell * 0.04 + state.skills.eventCompass * 0.04 + state.research.geology * 0.01 + boostFind + eventFind + collection.find + modifierFind;
  const findChance = Math.min(0.92, findBase * (state.skills.deepCatalogue ? 2 : 1));
  const cacheChance = Math.min(0.62, 0.018 + state.workers.archivist * 0.012 + state.skills.archaeology * 0.014 + state.skills.cacheHunting * 0.02 + state.skills.prospectorSpell * 0.025 + state.skills.deepVault * 0.03 + collection.cache + (state.runModifier === "volatile" ? 0.05 : 0));
  const critChance = Math.min(0.65, 0.03 + state.tools.breaker * 0.035 * toolEfficiency + state.skills.critical * 0.04 + collection.crit);
  const criticalMultiplier = 3 + state.skills.faultBurst * 0.35;
  const precisionMultiplier = 1.45 + state.skills.steadyHands * 0.08;
  const saleMultiplier = (1 + state.workers.surveyor * 0.08 + state.skills.appraisal * 0.2 + state.skills.market * 0.35 + state.skills.bulkSale * 0.45 + collection.sale) * (state.skills.deepCatalogue ? 2 : 1) * (1 + state.research.geology * 0.12) * globalMystic * (state.runModifier === "fractured" ? 0.88 : 1);
  let inventoryCount = 0, inventorySlotsUsed = 0, inventoryValue = 0;
  for (const entry of TREASURES) {
    const count = state.inventory[entry.id];
    inventoryCount += count;
    inventorySlotsUsed += count > 0 ? 1 : 0;
    inventoryValue += count * entry.value;
  }
  const inventoryCapacity = getInventoryCapacity(state);
  const normalMax = state.layerIndex >= LAYERS.length ? 0 : blockHealth(layer, state.blockIndex, state.runRules), expectedMax = state.awaitingDescent ? Math.ceil(normalMax * 1.25) : normalMax;
  return { depthKm: getDepthKm(state), blockMaxHealth: Math.max(expectedMax, state.blockHealth), clickDamage, teamStrikeDamage, autoDamage, dirtMultiplier, findChance, cacheChance, critChance, criticalMultiplier, precisionMultiplier, saleMultiplier, inventoryCount, inventorySlotsUsed, inventoryCapacity, inventoryValue: Math.floor(inventoryValue * saleMultiplier), atCore: state.layerIndex >= LAYERS.length };
}

// src/game/terrain.ts
var TERRAIN_TILE_COUNT = 140;
var CLASSIC_STAGE_HEALTH = [12, 160, 4200, 232640, 0];
var deepBudget = LAYERS.reduce((sum, layer) => sum + Array.from({ length: layer.blocks }, (_, index) => blockHealth(layer, index, 2)).reduce((total, health) => total + health, 0), 0);
var TERRAIN_STAGE_HEALTH = [480, 64e3, 12e5, Math.ceil(deepBudget / TERRAIN_TILE_COUNT) + 1 - 480 - 64e3 - 12e5, 0];
var getTerrainStageHealth = (runRules = 2) => runRules === 1 ? CLASSIC_STAGE_HEALTH : TERRAIN_STAGE_HEALTH;
function createTerrain(runRules = 2) {
  return Array.from({ length: TERRAIN_TILE_COUNT }, () => ({ stage: 0, health: getTerrainStageHealth(runRules)[0] }));
}
function terrainRemainingHealth(terrain, runRules = 2) {
  return terrain.reduce((sum, tile) => sum + Math.max(0, tile.health) + getTerrainStageHealth(runRules).slice(tile.stage + 1, 4).reduce((stageSum, health) => stageSum + health, 0), 0);
}
function terrainTileRemainingHealth(tile, runRules = 2) {
  return tile ? terrainRemainingHealth([tile], runRules) : 0;
}
function isTerrainTileDepleted(state, tileIndex) {
  return state.terrain[Math.max(0, Math.min(TERRAIN_TILE_COUNT - 1, Math.floor(tileIndex)))]?.stage === 4;
}
function damageTerrainTile(state, tileIndex, amount) {
  const index = Math.max(0, Math.min(TERRAIN_TILE_COUNT - 1, Math.floor(tileIndex))), tile = state.terrain[index];
  if (!tile || tile.stage >= 4 || !Number.isFinite(amount) || amount <= 0) return { consumed: 0, stagesCleared: 0, emptied: tile?.stage === 4 };
  return damageTile(tile, amount, getTerrainStageHealth(state.runRules));
}
function damageTerrainAutomatically(state, amount, preferredTileIndex) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  let remaining = amount, consumed = 0, cursor = Number.isFinite(preferredTileIndex) ? Math.floor(preferredTileIndex) : state.terrainCursor, guard = TERRAIN_TILE_COUNT * 2;
  while (remaining > 0 && guard-- > 0) {
    const index = nextDiggableTile(state.terrain, cursor);
    if (index < 0) break;
    const result = damageTerrainTile(state, index, remaining);
    consumed += result.consumed;
    remaining -= result.consumed;
    cursor = result.emptied ? (index + 1) % TERRAIN_TILE_COUNT : index;
    if (result.consumed <= 0) break;
  }
  state.terrainCursor = nextDiggableTile(state.terrain, cursor);
  if (state.terrainCursor < 0) state.terrainCursor = 0;
  return consumed;
}
function emptyTerrain(state) {
  for (const tile of state.terrain) {
    tile.stage = 4;
    tile.health = 0;
  }
  state.terrainCursor = 0;
}
function nextDiggableTile(terrain, start) {
  const origin = (Math.floor(start) % TERRAIN_TILE_COUNT + TERRAIN_TILE_COUNT) % TERRAIN_TILE_COUNT;
  for (let offset = 0; offset < TERRAIN_TILE_COUNT; offset += 1) {
    const index = (origin + offset) % TERRAIN_TILE_COUNT;
    if (terrain[index]?.stage !== 4) return index;
  }
  return -1;
}
function damageTile(tile, amount, stageHealth) {
  let remaining = amount, consumed = 0, stagesCleared = 0;
  while (remaining > 0 && tile.stage < 4) {
    const hit = Math.min(tile.health, remaining);
    tile.health -= hit;
    remaining -= hit;
    consumed += hit;
    if (tile.health > 0) break;
    tile.stage = Math.min(4, tile.stage + 1);
    stagesCleared += 1;
    tile.health = stageHealth[tile.stage];
  }
  return { consumed, stagesCleared, emptied: tile.stage === 4 };
}

// src/game/state.ts
var SAVE_VERSION = 7;
var zeroRecord = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));
function createInitialState(now = Date.now()) {
  return {
    version: SAVE_VERSION,
    runRules: 2,
    dirt: 0,
    coreData: 0,
    layerIndex: 0,
    blockIndex: 0,
    blockHealth: blockHealth(LAYERS[0], 0),
    awaitingDescent: false,
    combo: 0,
    terrain: createTerrain(),
    terrainCursor: 0,
    tools: zeroRecord(["striker", "resonator", "scanner", "breaker", "capacitor", "extractor"]),
    workers: zeroRecord(["crawler", "sporeling", "golem", "rootkeeper", "badger", "hauler", "surveyor", "engineer", "archivist"]),
    skills: zeroRecord(SKILLS.map((skill) => skill.id)),
    research: zeroRecord(["drive", "automation", "geology"]),
    inventory: zeroRecord(TREASURES.map((entry) => entry.id)),
    discoveries: [],
    equipped: [],
    sealedCaches: 0,
    boosts: { damage: 0, yield: 0, find: 0 },
    runStats: { blocksBroken: 0, itemsSold: 0, purchases: 0, cachesOpened: 0, layersCleared: 0, commandsUsed: 0 },
    claimedContracts: [],
    badges: [],
    relicFragments: [],
    runModifier: "standard",
    activeEvent: null,
    eventSeconds: 0,
    coresReached: 0,
    lastSavedAt: now
  };
}

// src/game/simulation.ts
function dealDamage(state, amount, isManual = false, random = Math.random) {
  if (state.layerIndex >= LAYERS.length || amount <= 0 || !Number.isFinite(amount)) return 0;
  const eventMultiplier = state.activeEvent === "\u78C1\u66B4\u524D\u5146" && isManual ? 2 : 1;
  let remaining = amount * eventMultiplier, dealt = 0;
  while (remaining > 0 && state.layerIndex < LAYERS.length) {
    const wasAwaiting = state.awaitingDescent, hit = Math.min(state.blockHealth, remaining);
    state.blockHealth -= hit;
    remaining -= hit;
    dealt += hit;
    if (state.blockHealth <= 0) {
      completeBlock(state, random);
      if (!wasAwaiting && state.awaitingDescent) remaining = 0;
    }
  }
  if (isManual) state.combo = Math.min(40, state.combo + 1);
  return dealt;
}
function manualDrill(state, random = Math.random, aimMultiplier = 1, tileIndex = state.terrainCursor) {
  const mirrorTerrain = !state.awaitingDescent;
  if (mirrorTerrain && isTerrainTileDepleted(state, tileIndex)) return 0;
  const stats = getStats(state), critical = random() < stats.critChance;
  const requestedDamage = stats.clickDamage * Math.max(1, aimMultiplier) * (critical ? stats.criticalMultiplier : 1), damage = mirrorTerrain ? Math.min(requestedDamage, terrainTileRemainingHealth(state.terrain[tileIndex], state.runRules)) : requestedDamage, dealt = dealDamage(state, damage, true, random);
  if (dealt <= 0) return 0;
  state.dirt += Math.max(1, Math.round(stats.dirtMultiplier * Math.max(1, aimMultiplier)));
  if (mirrorTerrain) damageTerrainTile(state, tileIndex, dealt);
  state.terrainCursor = tileIndex;
  if (state.layerIndex >= LAYERS.length) emptyTerrain(state);
  return dealt;
}
function advanceTime(state, seconds, random = Math.random, strikeTargets) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  state.combo = Math.max(0, state.combo - seconds * 0.85 * Math.max(0.35, 1 - state.skills.comboGuard * 0.12));
  state.eventSeconds = Math.max(0, state.eventSeconds - seconds);
  state.boosts.damage = Math.max(0, state.boosts.damage - seconds);
  state.boosts.yield = Math.max(0, state.boosts.yield - seconds);
  state.boosts.find = Math.max(0, state.boosts.find - seconds);
  if (state.eventSeconds === 0) state.activeEvent = null;
  const automaticStats = getStats(state), automaticDamage = automaticStats.autoDamage * seconds;
  const workingCrew = state.workers.crawler + state.workers.sporeling + state.workers.golem + state.workers.badger;
  const workingIncome = (state.runRules === 2 ? DEEP_EXPEDITION.workerDirtPerSecond : 1) * seconds * automaticStats.dirtMultiplier * workingCrew;
  if (strikeTargets === void 0) {
    const mirrorTerrain = !state.awaitingDescent, dealt = dealDamage(state, automaticDamage, false, random);
    if (automaticDamage > 0) state.dirt += workingIncome * Math.min(1, dealt / automaticDamage);
    if (mirrorTerrain) damageTerrainAutomatically(state, dealt);
  } else {
    const startedAwaiting = state.awaitingDescent;
    for (const target of strikeTargets) {
      if (!Number.isFinite(target.weight) || target.weight <= 0 || state.layerIndex >= LAYERS.length) continue;
      const mirrorTerrain = !state.awaitingDescent;
      if (mirrorTerrain && isTerrainTileDepleted(state, target.tileIndex)) continue;
      const requested = automaticDamage * target.weight, damage = mirrorTerrain ? Math.min(requested, terrainTileRemainingHealth(state.terrain[target.tileIndex], state.runRules)) : requested;
      const dealt = dealDamage(state, damage, false, random);
      if (requested > 0) state.dirt += workingIncome * target.weight * Math.min(1, dealt / requested);
      if (mirrorTerrain && dealt > 0) {
        damageTerrainTile(state, target.tileIndex, dealt);
        state.terrainCursor = target.tileIndex;
      }
      if (!startedAwaiting && state.awaitingDescent) break;
    }
  }
  if (state.layerIndex >= LAYERS.length) emptyTerrain(state);
}
function completeBlock(state, random) {
  const layer = LAYERS[state.layerIndex], stats = getStats(state), eventYield = state.activeEvent === "\u5316\u77F3\u5BCC\u96C6" ? 1.5 : 1;
  state.dirt += Math.round(getLayerDirt(state) * stats.dirtMultiplier * eventYield);
  state.runStats.blocksBroken += 1;
  maybeFindTreasure(state, random);
  maybeDiscoverRelic(state, random);
  if (random() < stats.cacheChance) state.sealedCaches += 1;
  if (state.awaitingDescent) {
    state.blockHealth = Math.ceil(blockHealth(layer, layer.blocks - 1, state.runRules) * 1.25);
    return;
  }
  state.blockIndex += 1;
  state.combo = Math.max(0, state.combo - 2);
  if (state.blockIndex < layer.blocks) {
    state.blockHealth = blockHealth(layer, state.blockIndex, state.runRules);
    return;
  }
  if (state.layerIndex === LAYERS.length - 1) {
    guaranteeLayerTreasure(state);
    guaranteeLayerRelic(state);
    state.sealedCaches += 2;
    state.layerIndex = LAYERS.length;
    state.blockIndex = 0;
    state.blockHealth = 0;
    state.awaitingDescent = false;
    state.runStats.layersCleared += 1;
    return;
  }
  state.blockIndex = layer.blocks - 1;
  state.awaitingDescent = true;
  state.blockHealth = Math.ceil(blockHealth(layer, state.blockIndex, state.runRules) * 1.25);
  state.runStats.layersCleared += 1;
  state.sealedCaches += 1;
  guaranteeLayerTreasure(state);
  guaranteeLayerRelic(state);
}
function maybeDiscoverRelic(state, random = Math.random) {
  const relic = RELIC_FRAGMENTS.find((entry) => entry.layerIndex === state.layerIndex);
  if (!relic || state.relicFragments.includes(relic.id)) return null;
  const chance = 0.018 + state.workers.archivist * 6e-3 + state.skills.archaeology * 8e-3;
  if (random() >= chance) return null;
  state.relicFragments.push(relic.id);
  return relic;
}
function guaranteeLayerRelic(state, layerIndex = state.layerIndex) {
  const relic = RELIC_FRAGMENTS.find((entry) => entry.layerIndex === layerIndex);
  if (!relic || state.relicFragments.includes(relic.id)) return null;
  state.relicFragments.push(relic.id);
  return relic;
}
function maybeFindTreasure(state, random) {
  if (random() >= getStats(state).findChance) return;
  storeTreasure(state, chooseTreasure(state, random));
}
function chooseTreasure(state, random, rareBias = 0) {
  const pool = TREASURES.filter((entry) => entry.minLayer === Math.min(state.layerIndex, LAYERS.length - 1));
  const bias = Math.min(0.34, rareBias + state.skills.archaeology * 0.018 + state.skills.rareMap * 0.025 + state.workers.archivist * 0.012);
  const weights = [TREASURE_TIER_CHANCES[0] - bias, TREASURE_TIER_CHANCES[1], TREASURE_TIER_CHANCES[2] + bias * 0.65, TREASURE_TIER_CHANCES[3] + bias * 0.35];
  const roll = random();
  let cumulative = 0, index = 0;
  for (let candidate = 0; candidate < weights.length; candidate += 1) {
    cumulative += weights[candidate];
    if (roll < cumulative) {
      index = candidate;
      break;
    }
  }
  const tierPool = pool.filter((entry) => entry.tier === index + 1);
  return tierPool[Math.min(tierPool.length - 1, Math.floor(random() * tierPool.length))];
}
function storeTreasure(state, entry) {
  if (state.inventory[entry.id] === 0 && getStats(state).inventorySlotsUsed >= getInventoryCapacity(state)) return false;
  state.inventory[entry.id] += 1;
  if (!state.discoveries.includes(entry.id)) state.discoveries.push(entry.id);
  return true;
}
function guaranteeLayerTreasure(state) {
  const pool = TREASURES.filter((entry) => entry.minLayer === state.layerIndex);
  storeTreasure(state, pool.find((entry) => entry.tier === 2));
  storeTreasure(state, pool.find((entry) => entry.tier === 3));
}
function openCache(state, choice, random = Math.random) {
  if (state.sealedCaches <= 0) return null;
  if (choice === "survey") {
    const treasure = chooseTreasure(state, random, 0.22);
    if (!storeTreasure(state, treasure)) return `\u80CC\u5305\u65B0\u683C\u4E0D\u8DB3\uFF0CL${treasure.tier} ${treasure.name} \u672A\u6536\u5165\uFF0C\u5B9D\u7BB1\u6CA1\u6709\u6D88\u8017`;
    state.sealedCaches -= 1;
    state.runStats.cachesOpened += 1;
    state.boosts.find = Math.max(state.boosts.find, 75);
    return `\u52D8\u63A2\u534F\u8BAE\uFF1A\u83B7\u5F97 L${treasure.tier} ${treasure.name}\uFF0C75 \u79D2\u5185\u5BFB\u5B9D\u7387\u63D0\u9AD8`;
  }
  state.sealedCaches -= 1;
  state.runStats.cachesOpened += 1;
  if (choice === "power") {
    state.boosts.damage = Math.max(state.boosts.damage, 60);
    return "\u8D85\u8F7D\u534F\u8BAE\uFF1A60 \u79D2\u5185\u5168\u90E8\u4F24\u5BB3 \xD72";
  }
  if (choice === "wealth") {
    const reward = Math.round(getLayerDirt(state) * 18 * (1 + state.layerIndex * 0.15) * (1 + state.skills.cacheYield * 0.25));
    state.dirt += reward;
    state.boosts.yield = Math.max(state.boosts.yield, 45);
    return `\u7269\u8D44\u534F\u8BAE\uFF1A\u83B7\u5F97 ${reward.toLocaleString("zh-CN")} \u6CE5\u571F\uFF0C45 \u79D2\u4EA7\u91CF\u63D0\u9AD8`;
  }
  return null;
}
function descend(state) {
  if (!state.awaitingDescent || state.layerIndex >= LAYERS.length - 1) return false;
  state.layerIndex += 1;
  state.blockIndex = 0;
  state.awaitingDescent = false;
  state.blockHealth = blockHealth(LAYERS[state.layerIndex], 0, state.runRules);
  state.activeEvent = EVENTS[(state.layerIndex - 1) % EVENTS.length];
  state.eventSeconds = (18 + state.tools.capacitor * 3) * (1 + getCollectionBonuses(state).event) * (state.runModifier === "volatile" ? 1.65 : 1);
  return true;
}
function sellAll(state) {
  const stats = getStats(state), value = stats.inventoryValue;
  if (value <= 0) return 0;
  state.dirt += value;
  state.runStats.itemsSold += stats.inventoryCount;
  for (const entry of TREASURES) state.inventory[entry.id] = 0;
  return value;
}

// src/game/actions.ts
function getPurchaseLevel(state, id) {
  if (id in state.tools) return state.tools[id];
  if (id in state.workers) return state.workers[id];
  return state.skills[id];
}
function canPurchase(state, id) {
  const definition = [...TOOLS, ...WORKERS, ...SKILLS].find((entry) => entry.id === id);
  if (!definition) return false;
  const level = getPurchaseLevel(state, id);
  if (definition.maxLevel !== void 0 && level >= definition.maxLevel) return false;
  const requirements = definition.requires ? Array.isArray(definition.requires) ? definition.requires : [definition.requires] : [];
  if (requirements.some((requirement) => state.skills[requirement.id] < requirement.level)) return false;
  if (state.coresReached < (definition.minCores ?? 0)) return false;
  return state.dirt >= costAtLevel(definition.baseCost, definition.scale, level);
}
function purchase(state, id) {
  const definition = [...TOOLS, ...WORKERS, ...SKILLS].find((entry) => entry.id === id);
  if (!definition || !canPurchase(state, id)) return false;
  const level = getPurchaseLevel(state, id);
  state.dirt -= costAtLevel(definition.baseCost, definition.scale, level);
  if (id in state.tools) state.tools[id] += 1;
  else if (id in state.workers) state.workers[id] += 1;
  else state.skills[id] += 1;
  state.runStats.purchases += 1;
  return true;
}
function fieldCommandCost(state, id) {
  const command = FIELD_COMMANDS.find((entry) => entry.id === id);
  const reserve = Math.max(0.35, 1 - state.skills.commandReserve * 0.08);
  return command ? Math.ceil(command.baseCost * Math.pow(command.scale, Math.max(0, state.layerIndex)) * reserve) : Number.POSITIVE_INFINITY;
}
function canActivateFieldCommand(state, id) {
  const command = FIELD_COMMANDS.find((entry) => entry.id === id);
  if (!command) return false;
  return state.workers[command.requires] > 0 && state.boosts[command.boost] <= 0 && state.dirt >= fieldCommandCost(state, id);
}
function activateFieldCommand(state, id) {
  const command = FIELD_COMMANDS.find((entry) => entry.id === id);
  if (!command || !canActivateFieldCommand(state, id)) return false;
  const duration = command.duration * (1 + state.skills.timeDilation * 0.2 + state.skills.echoCast * 0.15);
  state.dirt -= fieldCommandCost(state, id);
  state.boosts[command.boost] = Math.max(state.boosts[command.boost], duration);
  state.runStats.commandsUsed += 1;
  return true;
}
function unlockBadges(state) {
  const unlocked = [];
  for (const badge of BADGES) {
    if (state.badges.includes(badge.id) || !isBadgeReady(state, badge.id)) continue;
    state.badges.push(badge.id);
    state.dirt += badge.rewardDirt ?? 0;
    state.sealedCaches += badge.rewardCaches ?? 0;
    state.coreData += badge.rewardCoreData ?? 0;
    unlocked.push(badge);
  }
  return unlocked;
}
function isBadgeReady(state, id) {
  if (id === "firstDig") return state.runStats.blocksBroken >= 1;
  if (id === "toolRack") return Object.values(state.tools).reduce((sum, level) => sum + level, 1) >= 5;
  if (id === "crewFormed") return Object.values(state.workers).reduce((sum, level) => sum + level, 0) >= 5;
  if (id === "collector") return state.discoveries.length >= 8;
  if (id === "cacheExpert") return state.runStats.cachesOpened >= 3;
  if (id === "commander") return state.runStats.commandsUsed >= 1;
  if (id === "deepDiver") return state.runStats.layersCleared >= 3;
  return state.layerIndex >= LAYERS.length || state.coresReached > 0;
}
function isContractReady(state, id) {
  if (state.claimedContracts.includes(id)) return false;
  if (id === "firstSale") return state.runStats.itemsSold >= 5;
  if (id === "crewReady") return Object.values(state.workers).reduce((sum, level) => sum + level, 0) >= 3;
  if (id === "collector") return state.discoveries.length >= 8;
  if (id === "deepDiver") return state.runStats.layersCleared >= 3;
  return state.runStats.cachesOpened >= 3;
}
function claimContract(state, id) {
  if (!CONTRACTS.some((entry) => entry.id === id) || !isContractReady(state, id)) return false;
  state.claimedContracts.push(id);
  if (id === "firstSale") state.dirt += 350;
  else if (id === "crewReady") state.sealedCaches += 1;
  else if (id === "collector") state.dirt += 1200;
  else if (id === "deepDiver") state.sealedCaches += 2;
  else state.dirt += 4e3;
  return true;
}

// <stdin>
var unlock = { scanner: 1, breaker: 2, capacitor: 3, extractor: 4, hauler: 1, badger: 2, surveyor: 2, golem: 3, engineer: 3, rootkeeper: 4, archivist: 4 };
var power = (s) => s.tools.extractor ? 3.2 : s.tools.capacitor ? 2.7 : s.tools.breaker ? 2.35 : s.tools.scanner ? 1.9 : s.tools.resonator ? 1.55 : 1;
function addLevel(s, id, delta) {
  if (id in s.tools) s.tools[id] += delta;
  else if (id in s.workers) s.workers[id] += delta;
  else s.skills[id] += delta;
}
var profiles = [{ name: "relaxed", cps: 0.8, decision: 20, utilization: 0.65 }, { name: "active", cps: 2, decision: 10, utilization: 0.85 }, { name: "continuous", cps: 4.17, decision: 3, utilization: 1 }];
var scaleFactor = Number(process.env.QA_SCALE_FACTOR || 1);
var skillExponent = Number(process.env.QA_SKILL_EXPONENT || 1);
for (const item2 of [...TOOLS, ...WORKERS, ...SKILLS]) {
  if (item2.scale > 1) item2.scale *= Number(process.env[TOOLS.includes(item2) ? "QA_TOOL_SCALE" : WORKERS.includes(item2) ? "QA_WORKER_SCALE" : "QA_SKILL_SCALE"] || scaleFactor);
  if (SKILLS.includes(item2) && item2.id !== "coreMastery") item2.baseCost = Math.round(80 * Math.pow(item2.baseCost / 80, skillExponent));
}
var variant = process.env.QA_VARIANT || "baseline";
var all = [];
for (const profile of profiles.filter((p) => !process.env.QA_PROFILE || p.name === process.env.QA_PROFILE)) for (let seed = 1; seed <= Number(process.env.QA_SEEDS || 5); seed++) {
  const state = createInitialState(0);
  let rng = seed;
  const random = () => {
    rng = Math.imul(rng, 1664525) + 1013904223 >>> 0;
    return rng / 4294967296;
  };
  let clicks = 0, awaitingAt = -1, firstPurchase = -1, firstWorker = -1;
  const layers = [];
  const trace = { purchases: [], decisions: [], snapshots: [], commands: [], layerStarts: [] };
  let priorLayer = -1;
  for (let second = 0; second <= 7200; second++) {
    if (state.layerIndex >= 7) {
      all.push({ profile: profile.name, seed, completed: true, minutes: second / 60, layers: layers.map((x) => x / 60), firstPurchase, firstWorker, purchases: state.runStats.purchases, trace });
      break;
    }
    if (second === 7200) {
      all.push({ profile: profile.name, seed, completed: false, minutes: 120, layer: state.layerIndex, layers: layers.map((x) => x / 60), trace });
      break;
    }
    if (priorLayer !== state.layerIndex) {
      priorLayer = state.layerIndex;
      trace.layerStarts.push({ second, layer: state.layerIndex, dirt: state.dirt, stats: getStats(state), tools: { ...state.tools }, workers: { ...state.workers }, skills: { ...state.skills } });
    }
    if (second % 60 === 0) {
      const stats = getStats(state);
      trace.snapshots.push({ second, layer: state.layerIndex, dirt: state.dirt, auto: stats.autoDamage, click: stats.clickDamage, yield: stats.dirtMultiplier, purchases: state.runStats.purchases });
    }
    if (state.awaitingDescent) {
      if (awaitingAt < 0) {
        awaitingAt = second;
        layers.push(second);
      }
      if (second - awaitingAt >= 5) {
        descend(state);
        awaitingAt = -1;
      }
    }
    let tiles = state.terrain.flatMap((tile, i) => tile.stage < 4 ? [i] : []);
    if (!tiles.length) tiles = [0];
    clicks += profile.cps;
    while (clicks >= 1) {
      const aim = random() < 0.15 ? getStats(state).precisionMultiplier : 1;
      manualDrill(state, random, power(state) * aim, tiles[Math.floor(random() * tiles.length)]);
      clicks--;
    }
    const direct = state.workers.crawler + state.workers.sporeling + state.workers.golem + state.workers.badger, n = Math.max(1, Math.min(4, direct));
    advanceTime(state, 1, random, Array.from({ length: n }, (_, i) => ({ tileIndex: tiles[(Math.floor(random() * tiles.length) + i) % tiles.length], weight: profile.utilization / n, x: 0.5, y: 0.5 })));
    unlockBadges(state);
    for (const contract of CONTRACTS) claimContract(state, contract.id);
    if (second % 30 === 0) sellAll(state);
    if (second % 20 === 0 && state.sealedCaches) openCache(state, second % 60 === 0 ? "wealth" : second % 60 === 20 ? "power" : "survey", random);
    if (second % profile.decision !== 0) continue;
    trace.decisions.push({ second, layer: state.layerIndex, dirt: state.dirt });
    const purchasesBefore = state.runStats.purchases;
    const command = variant === "rally" ? "rally" : "haulRush";
    if ((variant === "haul" || variant === "rally" || variant === "combined") && state.layerIndex >= 4 && canActivateFieldCommand(state, command)) {
      const cash = state.dirt;
      activateFieldCommand(state, command);
      trace.commands.push({ second, layer: state.layerIndex, id: command, cost: cash - state.dirt });
    }
    for (let buy = 0; buy < 8; buy++) {
      const old = getStats(state), output = old.clickDamage * profile.cps * power(state) + old.autoDamage * profile.utilization;
      let best = null, bestScore = -1;
      for (const item2 of [...TOOLS, ...WORKERS, ...SKILLS]) {
        if (state.layerIndex < (unlock[item2.id] ?? 0) || !canPurchase(variant === "save-target" ? { ...state, dirt: Infinity } : state, item2.id)) continue;
        const price = costAtLevel(item2.baseCost, item2.scale, getPurchaseLevel(state, item2.id));
        addLevel(state, item2.id, 1);
        const next = getStats(state), nextOutput = next.clickDamage * profile.cps * power(state) + next.autoDamage * profile.utilization;
        addLevel(state, item2.id, -1);
        const cappedRepeat = item2.id === "scanner" && state.tools.scanner >= 8 && next.findChance === old.findChance || item2.id === "breaker" && state.tools.breaker >= 6 && next.critChance === old.critChance;
        if ((variant === "skip-capped" || variant === "combined") && cappedRepeat && nextOutput === output) continue;
        const gain = nextOutput / Math.max(1, output) - 1 + 0.35 * (next.dirtMultiplier / old.dirtMultiplier - 1) + 0.15 * (next.saleMultiplier / old.saleMultiplier - 1) + 0.1 * (next.findChance - old.findChance) + 5e-3;
        const score = gain / price;
        if (score > bestScore) {
          best = item2.id;
          bestScore = score;
        }
      }
      if (!best || !canPurchase(state, best)) break;
      const pre = getStats(state), cash = state.dirt;
      purchase(state, best);
      const post = getStats(state);
      trace.purchases.push({ second, layer: state.layerIndex, id: best, level: getPurchaseLevel(state, best), price: cash - state.dirt, cashBefore: cash, cashAfter: state.dirt, autoGain: post.autoDamage - pre.autoDamage, clickGain: post.clickDamage - pre.clickDamage, dirtGain: post.dirtMultiplier / pre.dirtMultiplier - 1, findGain: post.findChance - pre.findChance, critGain: post.critChance - pre.critChance, cacheGain: post.cacheChance - pre.cacheChance, saleGain: post.saleMultiplier / pre.saleMultiplier - 1, capacityGain: post.inventoryCapacity - pre.inventoryCapacity });
      if (firstPurchase < 0) firstPurchase = second;
      if (firstWorker < 0 && Object.values(state.workers).some((x) => x > 0)) firstWorker = second;
    }
    if (variant === "rally-wait" && state.layerIndex >= 4 && state.runStats.purchases === purchasesBefore && canActivateFieldCommand(state, "rally")) {
      const cash = state.dirt;
      activateFieldCommand(state, "rally");
      trace.commands.push({ second, layer: state.layerIndex, id: "rally", cost: cash - state.dirt });
    }
  }
}
var summaries = profiles.filter((p) => all.some((x) => x.profile === p.name)).map((profile) => {
  const runs = all.filter((x) => x.profile === profile.name), done = runs.filter((x) => x.completed).map((x) => x.minutes).sort((a, b) => a - b);
  return { profile: profile.name, ...profile, finished: done.length, min: done[0], median: done[Math.floor(done.length / 2)], max: done.at(-1), firstPurchaseSeconds: runs[0].firstPurchase, firstWorkerSeconds: runs[0].firstWorker };
});
(0, import_node_fs.writeFileSync)(process.env.QA_PACING_OUTPUT || "/tmp/earthcore-pacing-results.json", JSON.stringify({ variant, assumption: "Fixed policy simulation of current game rules at x1; automatic utilization is a chosen 65/85/100 percent budget, not a real worker-path playthrough; these are strategy estimates, NOT measured human completion times.", summaries, runs: all }, null, 2));
console.log(JSON.stringify(summaries, null, 2));
