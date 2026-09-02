import { canPurchase, contractProgress, getPurchaseLevel, isContractReady } from "../game/actions";
import { CONTRACTS, RESEARCH, SKILLS, TOOLS, TREASURES, WORKERS } from "../game/content";
import { costAtLevel, formatNumber, researchCost } from "../game/math";
import type { ContractId, GameState, PurchaseDefinition, PurchaseId, ResearchId, TreasureId } from "../game/types";

const PURCHASE_UNLOCKS: Partial<Record<PurchaseId, number>> = { scanner: 1, breaker: 2, capacitor: 3, extractor: 4, hauler: 1, surveyor: 2, engineer: 3, archivist: 4 };

export interface StoreRefs {
  element: HTMLElement;
  purchaseCards: Map<PurchaseId, HTMLButtonElement>;
  researchCards: Map<ResearchId, HTMLButtonElement>;
  contractCards: Map<ContractId, HTMLButtonElement>;
  prestige: HTMLButtonElement;
  discoveries: HTMLElement;
  onEquip: (id: TreasureId) => void;
}

export function createStore(onPurchase: (id: PurchaseId) => void, onResearch: (id: ResearchId) => void, onContract: (id: ContractId) => void, onEquip: (id: TreasureId) => void, onPrestige: () => void): StoreRefs {
  const element = document.createElement("aside"); element.className = "store-panel panel";
  element.innerHTML = `<div class="store-intro"><div><b>工具棚</b><span>泥土可以换来更多会动的东西</span></div><small class="shop-live">现场采购</small></div><nav class="store-tabs" aria-label="工具棚分类"><button type="button" data-store-tab="tools">工具</button><button type="button" data-store-tab="workers">工人</button><button type="button" data-store-tab="skills">技能</button><button type="button" data-store-tab="archive">收藏</button></nav><div class="store-scroll"><div data-tools></div><div data-workers></div><div data-skills></div><div data-archive><div class="research-zone"><div class="store-heading"><b>永久研究</b><span>下个周目继续生效</span></div><div data-research></div></div><div class="discovery-head">物品陈列架 <span>0 / 28</span></div><small class="loadout-hint">选择 3 件藏品装配，永久效果翻倍</small><div class="discoveries"></div><button class="prestige-button" type="button">抵达地核后重开远征 <small>保留研究与发现记录</small></button></div><details class="contract-zone"><summary>挖土目标 <span>完成后领取奖励</span></summary><div data-contracts></div></details></div>`;
  const purchaseCards = new Map<PurchaseId, HTMLButtonElement>();
  addSection(element, "[data-tools]", "实体工具", "每次购买都会落到土地上", TOOLS, purchaseCards, onPurchase);
  addSection(element, "[data-workers]", "作业队", "工人会寻找空闲工具", WORKERS, purchaseCards, onPurchase);
  addSection(element, "[data-skills]", "技能路线", "强化主动、自动与寻宝", SKILLS, purchaseCards, onPurchase);
  const researchCards = new Map<ResearchId, HTMLButtonElement>(), researchList = mustFind(element, "[data-research]");
  for (const item of RESEARCH) { const card = document.createElement("button"); card.className = "research-card"; card.type = "button"; card.innerHTML = `<b>${item.name}</b><small>${item.description}</small><em></em>`; card.addEventListener("click", () => onResearch(item.id)); researchCards.set(item.id, card); researchList.append(card); }
  const contractCards = new Map<ContractId, HTMLButtonElement>(), contractList = mustFind(element, "[data-contracts]");
  for (const contract of CONTRACTS) { const card = document.createElement("button"); card.className = "contract-card"; card.type = "button"; card.innerHTML = `<b>${contract.name}</b><small>${contract.description}</small><em>${contract.reward}</em>`; card.addEventListener("click", () => onContract(contract.id)); contractCards.set(contract.id, card); contractList.append(card); }
  const prestige = mustFind<HTMLButtonElement>(element, ".prestige-button"); prestige.addEventListener("click", onPrestige);
  const tabButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-store-tab]")], panels: Record<string, HTMLElement> = { tools: mustFind(element, "[data-tools]"), workers: mustFind(element, "[data-workers]"), skills: mustFind(element, "[data-skills]"), archive: mustFind(element, "[data-archive]") };
  const selectTab = (name: string) => { for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name; for (const button of tabButtons) { const selected = button.dataset.storeTab === name; button.classList.toggle("active", selected); button.setAttribute("aria-selected", String(selected)); } };
  for (const button of tabButtons) button.addEventListener("click", () => selectTab(button.dataset.storeTab ?? "tools")); selectTab("tools");
  return { element, purchaseCards, researchCards, contractCards, prestige, discoveries: mustFind(element, ".discoveries"), onEquip };
}

function addSection(root: HTMLElement, selector: string, title: string, note: string, items: PurchaseDefinition[], cards: Map<PurchaseId, HTMLButtonElement>, onPurchase: (id: PurchaseId) => void): void {
  const section = mustFind(root, selector); section.className = "store-section"; section.innerHTML = `<div class="store-heading"><b>${title}</b><span>${note}</span></div><div class="card-grid"></div>`; const grid = mustFind(section, ".card-grid");
  for (const item of items) { const card = document.createElement("button"); card.className = `store-card branch-${item.tag}`; card.type = "button"; card.dataset.purchase = item.id; card.innerHTML = `<span class="card-mark" aria-hidden="true"></span><span class="card-copy"><b>${item.name}</b><small>${item.description}</small></span><em></em>`; card.addEventListener("click", () => onPurchase(item.id)); cards.set(item.id, card); grid.append(card); }
}

export function renderStore(refs: StoreRefs, state: GameState): void {
  for (const item of [...TOOLS, ...WORKERS, ...SKILLS]) {
    const card = refs.purchaseCards.get(item.id); if (!card) continue;
    const level = getPurchaseLevel(state, item.id), cost = costAtLevel(item.baseCost, item.scale, level), maxed = item.maxLevel !== undefined && level >= item.maxLevel, locked = item.requires && state.skills[item.requires.id] < item.requires.level;
    card.hidden = state.coresReached === 0 && (state.layerIndex < (PURCHASE_UNLOCKS[item.id] ?? 0) || Boolean(item.requires && state.skills[item.requires.id] === 0));
    const purchasable = canPurchase(state, item.id); card.disabled = !purchasable; card.classList.toggle("locked", Boolean(locked)); card.classList.toggle("affordable", purchasable && !locked);
    const previousLevel = Number(card.dataset.level ?? level); if (level > previousLevel) { card.classList.remove("just-added"); requestAnimationFrame(() => card.classList.add("just-added")); window.setTimeout(() => card.classList.remove("just-added"), 650); } card.dataset.level = String(level);
    const countLabel = item.tag === "工具" ? `场上 ${level + (item.id === "striker" ? 1 : 0)}` : item.tag === "助手" ? `已雇 ${level}` : `L${level}`;
    const label = card.querySelector("em"); if (label) label.textContent = maxed ? `${countLabel} · 已满` : locked ? `需 ${SKILLS.find((skill) => skill.id === item.requires?.id)?.name} L${item.requires?.level}` : `${countLabel} · ${formatNumber(cost)}`;
  }
  for (const item of RESEARCH) { const card = refs.researchCards.get(item.id); if (!card) continue; const cost = researchCost(item.id, state.research[item.id]); card.disabled = state.coreData < cost; const label = card.querySelector("em"); if (label) label.textContent = `L${state.research[item.id]} · ${cost} 数据`; }
  for (const contract of CONTRACTS) { const card = refs.contractCards.get(contract.id); if (!card) continue; const claimed = state.claimedContracts.includes(contract.id), ready = isContractReady(state, contract.id), progress = contractProgress(state, contract.id); card.disabled = !ready; card.classList.toggle("claimed", claimed); card.classList.toggle("ready", ready); const detail = card.querySelector("small"); if (detail) detail.textContent = `${contract.description} · ${progress.current}/${progress.target}`; const reward = card.querySelector("em"); if (reward) reward.textContent = claimed ? "已领取" : ready ? `领取 · ${contract.reward}` : contract.reward; }
  const discoverySignature = `${state.discoveries.join("|")}::${state.equipped.join("|")}`;
  if (refs.discoveries.dataset.signature !== discoverySignature) { refs.discoveries.dataset.signature = discoverySignature; refs.discoveries.replaceChildren(); for (const id of state.discoveries) { const badge = document.createElement("button"), item = TREASURES.find((entry) => entry.id === id), equipped = state.equipped.includes(id); badge.type = "button"; badge.className = `discovery-badge${equipped ? " equipped" : ""}`; badge.textContent = `${equipped ? "◆ " : ""}${item?.name ?? id}`; if (item) badge.title = `${item.rarity} · ${item.effectText}${equipped ? " · 已装配，效果翻倍" : ""}`; badge.addEventListener("click", () => refs.onEquip(id)); refs.discoveries.append(badge); } if (!state.discoveries.length) { const empty = document.createElement("small"); empty.textContent = "尚未记录异常样本"; refs.discoveries.append(empty); } }
  const count = refs.element.querySelector(".discovery-head span"); if (count) count.textContent = `${state.discoveries.length} / 28`;
  refs.prestige.disabled = state.layerIndex < 7; refs.prestige.classList.toggle("ready", state.layerIndex >= 7);
}

function mustFind<T extends HTMLElement = HTMLElement>(element: ParentNode, selector: string): T { const found = element.querySelector<T>(selector); if (!found) throw new Error(`Store element missing: ${selector}`); return found; }
