export type UpgradeId = "impact" | "resonance" | "rig" | "conveyor";
export type DeviceId = "drone" | "belt" | "cooling";
export type ResearchId = "seismic" | "thermal" | "calibration";

export interface Layer {
  name: string;
  shortName: string;
  startKm: number;
  endKm: number;
  blocks: number;
  baseHp: number;
  dirt: number;
  crystals: number;
  color: string;
  accent: string;
  material: string;
}

export interface GameState {
  version: number;
  dirt: number;
  crystals: number;
  samples: number;
  coreData: number;
  layerIndex: number;
  blockIndex: number;
  blockHealth: number;
  combo: number;
  upgrades: Record<UpgradeId, number>;
  devices: Record<DeviceId, number>;
  research: Record<ResearchId, number>;
  discoveries: string[];
  activeEvent: string | null;
  eventSeconds: number;
  coresReached: number;
  lastSavedAt: number;
}

export interface GameStats {
  depthKm: number;
  maxDepthKm: number;
  blockMaxHealth: number;
  clickDamage: number;
  autoDamage: number;
  collectionMultiplier: number;
  atCore: boolean;
}

export interface PurchaseDefinition {
  id: UpgradeId | DeviceId;
  name: string;
  tag: string;
  description: string;
  currency: "dirt" | "crystals";
  baseCost: number;
  scale: number;
}

export interface ResearchDefinition {
  id: ResearchId;
  name: string;
  description: string;
  cost: number;
}
