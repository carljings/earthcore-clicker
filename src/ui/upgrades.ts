import { DEVICES, RESEARCH, UPGRADES } from "../game/content";
import { costAtLevel } from "../game/math";
import type { DeviceId, GameState, ResearchId, UpgradeId } from "../game/types";

export interface UpgradeRefs {
  element: HTMLElement;
  cards: Map<string, HTMLButtonElement>;
  researchCards: Map<string, HTMLButtonElement>;
  prestige: HTMLButtonElement;
  discoveries: HTMLElement;
}

export function createUpgradePanel(onPurchase: (id: UpgradeId | DeviceId) => void, onResearch: (id: ResearchId) => void, onPrestige: () => void): UpgradeRefs {
  const element = document.createElement("aside");
  element.className = "upgrade-panel panel";
  element.innerHTML = `<div class="panel-kicker">FIELD PROCUREMENT</div><div class="upgrade-tabs"><span>工具 / 自动化</span><span>永久研究</span></div><div class="upgrade-list" data-upgrades></div><div class="research-list" data-research></div><div class="discovery-head">已记录发现</div><div class="discoveries"></div><button class="prestige-button" type="button">上传地核数据 <small>抵达内核后可用</small></button>`;
  const cards = new Map<string, HTMLButtonElement>();
  const researchCards = new Map<string, HTMLButtonElement>();
  const list = mustFind(element, "[data-upgrades]");
  for (const item of [...UPGRADES, ...DEVICES]) {
    const card = document.createElement("button");
    card.className = "upgrade-card";
    card.type = "button";
    card.dataset.id = item.id;
    card.innerHTML = `<span class="card-tag">${item.tag}</span><b>${item.name}</b><small>${item.description}</small><em></em>`;
    card.addEventListener("click", () => onPurchase(item.id));
    cards.set(item.id, card);
    list.append(card);
  }
  const researchList = mustFind(element, "[data-research]");
  for (const item of RESEARCH) {
    const card = document.createElement("button");
    card.className = "research-card";
    card.type = "button";
    card.innerHTML = `<b>${item.name}</b><small>${item.description}</small><em>${item.cost} 数据</em>`;
    card.addEventListener("click", () => onResearch(item.id));
    researchCards.set(item.id, card);
    researchList.append(card);
  }
  const prestige = mustFind<HTMLButtonElement>(element, ".prestige-button");
  prestige.addEventListener("click", onPrestige);
  return { element, cards, researchCards, prestige, discoveries: mustFind(element, ".discoveries") };
}

export function renderUpgrades(refs: UpgradeRefs, state: GameState): void {
  for (const item of [...UPGRADES, ...DEVICES]) {
    const card = refs.cards.get(item.id);
    if (!card) continue;
    const level = item.id in state.upgrades ? state.upgrades[item.id as UpgradeId] : state.devices[item.id as DeviceId];
    const cost = costAtLevel(item.baseCost, item.scale, level);
    const balance = item.currency === "dirt" ? state.dirt : state.crystals;
    card.disabled = balance < cost;
    const label = item.currency === "dirt" ? "土方" : "矿晶";
    const price = card.querySelector("em");
    if (price) price.textContent = `L${level} · ${cost} ${label}`;
  }
  for (const item of RESEARCH) {
    const card = refs.researchCards.get(item.id);
    if (!card) continue;
    const owned = state.research[item.id] > 0;
    card.disabled = owned || state.coreData < item.cost;
    card.classList.toggle("owned", owned);
    const label = card.querySelector("em");
    if (label) label.textContent = owned ? "已安装" : `${item.cost} 数据`;
  }
  refs.discoveries.replaceChildren();
  if (state.discoveries.length === 0) {
    const empty = document.createElement("span");
    empty.className = "empty";
    empty.textContent = "尚未取得样本";
    refs.discoveries.append(empty);
  } else {
    for (const entry of state.discoveries) {
      const badge = document.createElement("span");
      badge.textContent = entry;
      refs.discoveries.append(badge);
    }
  }
  refs.prestige.disabled = state.layerIndex < 7;
  refs.prestige.classList.toggle("ready", state.layerIndex >= 7);
}

function mustFind<T extends HTMLElement = HTMLElement>(element: HTMLElement, selector: string): T {
  const found = element.querySelector<T>(selector);
  if (!found) throw new Error(`Upgrade element missing: ${selector}`);
  return found;
}
