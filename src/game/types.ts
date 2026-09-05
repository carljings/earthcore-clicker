export type ToolId = "striker" | "resonator" | "scanner" | "breaker" | "capacitor" | "extractor";
export type WorkerId = "crawler" | "sporeling" | "golem" | "rootkeeper" | "badger" | "hauler" | "surveyor" | "engineer" | "archivist";
export type SkillId =
  | "force" | "tempo" | "combo" | "critical" | "faultBurst" | "overdrive" | "spoonBalance" | "shovelArc" | "steadyHands" | "comboGuard" | "earthbreaker" | "manualMastery"
  | "crew" | "toolNetwork" | "logistics" | "coordination" | "badgerBond" | "maintenance" | "sporeTraining" | "golemAssembly" | "rootChorus" | "routePlanning" | "nightShift" | "autonomousSite"
  | "fortune" | "cacheHunting" | "appraisal" | "archaeology" | "relicLore" | "market" | "rareMap" | "cacheYield" | "eventCompass" | "bulkSale" | "deepVault" | "deepCatalogue"
  | "commandReserve" | "quake" | "prospectorSpell" | "timeDilation" | "commandAmplifier" | "magneticHarvest" | "echoCast" | "faultStorm" | "planetPulse" | "deepRitual" | "earthSong" | "coreMastery";
export type ResearchId = "drive" | "automation" | "geology";
export type PurchaseId = ToolId | WorkerId | SkillId;
export type ContractId = "firstSale" | "crewReady" | "collector" | "deepDiver" | "cacheRunner";
export type FieldCommandId = "rally" | "haulRush" | "surveyPulse";
export type BadgeId = "firstDig" | "toolRack" | "crewFormed" | "collector" | "cacheExpert" | "commander" | "deepDiver" | "coreWitness";
export type RelicFragmentId = "surfaceRelic" | "sedimentRelic" | "mantleRelic" | "transitionRelic" | "lowerMantleRelic" | "outerCoreRelic" | "innerCoreRelic";
export type CacheChoice = "power" | "wealth" | "survey";
export type EventChoice = "secure" | "push";
export type RunModifier = "standard" | "abundant" | "fractured" | "volatile";
export type RunRules = 1 | 2;
export interface DrillPoint { x: number; y: number; }
export interface AutoStrikeTarget extends DrillPoint { tileIndex: number; weight: number; }
export type TerrainStage = 0 | 1 | 2 | 3 | 4;
export interface TerrainTile { stage: TerrainStage; health: number; }
export type TreasureRarity = "普通" | "精良" | "稀有" | "奇珍";
export type CollectionEffect = "click" | "auto" | "dirt" | "find" | "sale" | "crit" | "cache" | "event";
export type TreasureId =
  | "amber" | "seedLocket" | "rootIdol" | "clayWhistle" | "copperButton" | "surveyToken"
  | "fossil" | "trilobiteComb" | "pyriteRose" | "tideBottle" | "shellPlate" | "chalkMap"
  | "quartz" | "emberDie" | "olivineEgg" | "pyroxeneFeather" | "basaltLens" | "thermalCoil"
  | "spinel" | "crystalStud" | "pressurePearl" | "redNeedle" | "garnetGear" | "phaseSlate"
  | "mantleGlass" | "mantleSpindle" | "magmaThread" | "igneousKite" | "deepCoral" | "seismicBone"
  | "ironPearl" | "ironRaindrop" | "magneticInk" | "magneticKey" | "nickelCrown" | "voidCompass"
  | "coreSeed" | "morningFlake" | "sunMetal" | "coreBell" | "gravityEye" | "earthHeart";

export interface Layer { name: string; shortName: string; startKm: number; endKm: number; blocks: number; baseHp: number; dirt: number; color: string; accent: string; material: string; }
export interface RunStats { blocksBroken: number; itemsSold: number; purchases: number; cachesOpened: number; layersCleared: number; commandsUsed: number; }
export interface Boosts { damage: number; yield: number; find: number; }

export interface GameState {
  version: number;
  runRules: RunRules;
  dirt: number;
  coreData: number;
  layerIndex: number;
  blockIndex: number;
  blockHealth: number;
  awaitingDescent: boolean;
  combo: number;
  terrain: TerrainTile[];
  terrainCursor: number;
  tools: Record<ToolId, number>;
  workers: Record<WorkerId, number>;
  skills: Record<SkillId, number>;
  research: Record<ResearchId, number>;
  inventory: Record<TreasureId, number>;
  discoveries: TreasureId[];
  equipped: TreasureId[];
  sealedCaches: number;
  boosts: Boosts;
  runStats: RunStats;
  claimedContracts: ContractId[];
  badges: BadgeId[];
  relicFragments: RelicFragmentId[];
  runModifier: RunModifier;
  activeEvent: string | null;
  eventSeconds: number;
  coresReached: number;
  lastSavedAt: number;
}

export interface GameStats {
  depthKm: number;
  blockMaxHealth: number;
  clickDamage: number;
  teamStrikeDamage: number;
  autoDamage: number;
  dirtMultiplier: number;
  findChance: number;
  cacheChance: number;
  critChance: number;
  criticalMultiplier: number;
  precisionMultiplier: number;
  saleMultiplier: number;
  inventoryCount: number;
  inventorySlotsUsed: number;
  inventoryCapacity: number;
  inventoryValue: number;
  atCore: boolean;
}

export interface PurchaseDefinition {
  id: PurchaseId;
  name: string;
  tag: string;
  description: string;
  baseCost: number;
  scale: number;
  maxLevel?: number;
  requires?: { id: SkillId; level: number } | Array<{ id: SkillId; level: number }>;
  minCores?: number;
}

export interface ResearchDefinition { id: ResearchId; name: string; description: string; baseCost: number; scale: number; }
export interface TreasureDefinition { id: TreasureId; name: string; value: number; minLayer: number; rarity: TreasureRarity; tier: 1 | 2 | 3 | 4; baseChance: number; color: string; effect: CollectionEffect; effectValue: number; effectText: string; }
export interface ContractDefinition { id: ContractId; name: string; description: string; reward: string; }
export interface FieldCommandDefinition { id: FieldCommandId; name: string; description: string; baseCost: number; scale: number; requires: WorkerId; boost: keyof Boosts; duration: number; }
export interface BadgeDefinition { id: BadgeId; name: string; description: string; rewardText: string; rewardDirt?: number; rewardCaches?: number; rewardCoreData?: number; }
export interface RelicFragmentDefinition { id: RelicFragmentId; name: string; description: string; layerIndex: number; }
