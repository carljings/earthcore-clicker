import { canActivateFieldCommand, canPurchase, contractProgress, fieldCommandCost, fieldCommandDuration, getPurchaseLevel, isContractReady } from "../game/actions";
import { BADGES, CONTRACTS, FIELD_COMMANDS, LAYERS, RELIC_FRAGMENTS, RESEARCH, SKILLS, TOOLS, TREASURES, WORKERS } from "../game/content";
import { hasWon, isFinaleExtraction } from "../game/finale";
import { costAtLevel, formatNumber, getStats, getWorkerBasePower, researchCost } from "../game/math";
import type { ContractId, FieldCommandId, GameState, PurchaseDefinition, PurchaseId, ResearchId, SkillId, TreasureId, WorkerId } from "../game/types";
import { createSkillMapController } from "./skill-map";
import { collectionProgress } from "./collection-progress";
import { skillSigilSvg } from "./skill-sigils";
import { buildSkillTreeLayout, SKILL_TREE_WORLD } from "./skill-tree-layout";
import { createTreasureIcon } from "./treasure-icons";
import { getPixelToolSprite } from "../render/pixel-sprites";
import { layoutYardTools } from "../render/tool-yard";
import type { ToolId } from "../game/types";
import { productionSignature, purchaseBenefit } from "./purchase-preview";
import { workerLedger } from "./worker-ledger";
import { describeSkillUpgrade } from "./skill-effects";
import { describeCollectionEquip } from "./collection-effects";
import { commandEffectDescription, commandUnavailableReason } from "./command-effects";
import { getMiningIncomeProjection } from "../game/mining-income";
import { progressGoal, PURCHASE_UNLOCKS } from "./guidance";
import { formatShortfall } from "./shortfall";

const TOOL_CLICK_POWERS = new Map(layoutYardTools(Object.fromEntries(TOOLS.map((tool) => [tool.id, 1])) as Record<ToolId, number>).map((tool) => [tool.kind, tool.power]));

export interface StoreRefs {
  element: HTMLElement;
  purchaseCards: Map<PurchaseId, HTMLButtonElement>;
  researchCards: Map<ResearchId, HTMLButtonElement>;
  contractCards: Map<ContractId, HTMLButtonElement>;
  commandCards: Map<FieldCommandId, HTMLButtonElement>;
  crewLedger: HTMLElement;
  badgeWall: HTMLElement;
  relicMosaic: HTMLElement;
  relicBonus: HTMLElement;
  skillReady: HTMLElement;
  skillNext: HTMLElement;
  skillDirt: HTMLElement;
  storeDirt: HTMLElement;
  nextGoal: HTMLElement;
  skillInspector: HTMLElement;
  currentState?: GameState;
  prestige: HTMLButtonElement;
  backpackGrid: HTMLElement;
  backpackCapacity: HTMLElement;
  backpackItems: HTMLElement;
  backpackValue: HTMLElement;
  backpackHint: HTMLElement;
  treasureDetails: HTMLElement;
  selectedTreasure?: TreasureId;
  sellAll: HTMLButtonElement;
  discoveries: HTMLElement;
  collectionLoadout: HTMLElement;
  onEquip: (id: TreasureId) => void;
  onSellItem: (id: TreasureId, all?: boolean) => void;
  openBackpack: () => void;
  openArchive: () => void;
  openResearch: () => void;
  openSkill: (id: SkillId) => void;
  openTab: (name: "tools" | "workers" | "skills" | "backpack" | "archive") => void;
  closeSkillMap: () => void;
}

export function createStore(onPurchase: (id: PurchaseId) => void, onResearch: (id: ResearchId) => void, onContract: (id: ContractId) => void, onCommand: (id: FieldCommandId) => void, onEquip: (id: TreasureId) => void, onSellAll: () => void, onSellItem: (id: TreasureId, all?: boolean) => void, onPrestige: () => void): StoreRefs {
  const element = document.createElement("aside"); element.className = "store-panel panel";
  element.innerHTML = `<div class="store-intro"><div><b>工具棚</b><span>泥土可以换来更多会动的东西</span></div><small class="shop-live">现场采购</small><button type="button" class="skill-close" data-skill-close title="返回挖土场（Esc）">返回挖土场 <span aria-hidden="true">×</span></button></div><nav class="store-tabs" aria-label="工具棚分类"><button type="button" data-store-tab="tools">工具</button><button type="button" data-store-tab="workers">工人</button><button type="button" data-store-tab="skills">技能</button><button type="button" data-store-tab="backpack">背包</button><button type="button" data-store-tab="archive">收藏</button></nav><div class="store-scroll"><div data-tools></div><div data-workers></div><div data-skills></div><div data-backpack class="backpack-panel"><div class="store-heading"><b>勘探背包</b><span data-backpack-capacity>0 / 10 格</span></div><div class="backpack-summary"><span>物品 <b data-backpack-items>0</b> 件</span><span>估值 <b data-backpack-value>0</b> 泥土</span></div><button type="button" class="backpack-sell-all">全部出售 <b>+0 泥土</b></button><div class="backpack-grid" aria-label="宝物背包格子"></div><small class="backpack-hint">点击有物品的格子出售 1 件 · 同种宝物自动堆叠</small></div><div data-archive><section class="badge-zone"><div class="store-heading"><b>远征徽章</b><span data-badge-count>0 / 8</span></div><div class="badge-wall"></div></section><section class="relic-zone"><div class="store-heading"><b>七层遗迹壁画</b><span data-relic-count>0 / 7</span></div><div class="relic-mosaic"></div><small class="relic-bonus"></small></section><div class="research-zone"><div class="store-heading"><b>永久研究</b><span>下个周目继续生效</span></div><div data-research></div></div><div class="discovery-head">物品陈列架 <span>0 / 42</span></div><small class="loadout-hint">选择 3 件藏品装配，永久效果翻倍</small><div class="discoveries"></div><button class="prestige-button" type="button">抵达地核后重开远征 <small>保留研究与发现记录</small></button></div><details class="contract-zone"><summary>挖土目标 <span>完成后领取奖励</span></summary><div data-contracts></div></details></div>`;
  const purchaseCards = new Map<PurchaseId, HTMLButtonElement>();
  const collectionLoadout = document.createElement("section"); collectionLoadout.className = "collection-loadout"; collectionLoadout.setAttribute("aria-label", "当前装配藏品");
  collectionLoadout.innerHTML = `<div class="store-heading"><b>当前装配</b><span data-collection-count>0 / 3</span></div><p class="collection-note">发现即永久保留基础加成，出售不影响。装配期间再叠加一份加成。</p><div class="collection-slots"></div><p class="collection-next" data-collection-next aria-live="polite"></p>`;
  mustFind(element, "[data-archive]").prepend(collectionLoadout);
  mustFind(element, ".loadout-hint").textContent = "装配追加下列加成；点击已装配藏品可卸下。";
  mustFind(element, ".discoveries").classList.add("collection-candidates");
  collectionLoadout.after(mustFind(element, ".discovery-head"), mustFind(element, ".loadout-hint"), mustFind(element, ".discoveries"));
  const collectionRoute = document.createElement("details"); collectionRoute.className = "collection-progress";
  collectionRoute.innerHTML = `<summary><b data-collection-current></b><span>各层进度</span></summary><p data-collection-guidance></p><button type="button" data-collection-route></button><ol class="collection-layer-list">${LAYERS.map((_, index) => `<li data-collection-layer="${index}"><b></b><span></span><small></small></li>`).join("")}</ol>`;
  mustFind(element, ".discovery-head").after(collectionRoute);
  mustFind(collectionRoute, "[data-collection-route]").addEventListener("click", () => {
    if (!refs.currentState) return;
    const route = collectionProgress(refs.currentState);
    if (route.target === "research") openResearch(); else element.dispatchEvent(new CustomEvent(route.target === "field" ? "return-to-field" : "cache-goal", { bubbles: true }));
  });
  const storeDirt = document.createElement("strong"); storeDirt.className = "store-balance"; storeDirt.setAttribute("data-store-dirt", ""); mustFind(element, ".shop-live").replaceWith(storeDirt);
  const nextGoal = document.createElement("div"); nextGoal.className = "next-goal"; nextGoal.setAttribute("data-next-goal", ""); nextGoal.innerHTML = `<span class="next-goal-summary"></span><button type="button" class="next-goal-action"></button>`; mustFind(element, ".store-intro").after(nextGoal);
  addSection(element, "[data-tools]", "6 种实体工具", "逐层解锁 · 拥有数量全额生效", TOOLS, purchaseCards, onPurchase);
  addSection(element, "[data-workers]", "9 种工人", "4 种挖土 · 5 种辅助 · 逐层解锁", WORKERS, purchaseCards, onPurchase);
  const skillInspector = addSkillTree(element, purchaseCards, onPurchase, () => refs.currentState);
  const workerPanel = mustFind(element, "[data-workers]"), crewLedger = document.createElement("details"); crewLedger.className = "crew-ledger"; crewLedger.innerHTML = `<summary><b>我的作业队</b><span data-crew-summary></span></summary><p class="crew-ledger-note">全员生效，场景限量展示。产能按 ×1 显示；行走和可挖地块影响实际效率。</p><div data-crew-ledger></div>`; workerPanel.querySelector(".store-heading")?.after(crewLedger);
  const commandCards = new Map<FieldCommandId, HTMLButtonElement>(), commandZone = document.createElement("section"); commandZone.className = "command-zone"; commandZone.innerHTML = `<div class="store-heading"><b>现场指令</b><span>花泥土换短时爆发</span></div><div class="command-grid"></div>`; const commandGrid = mustFind(commandZone, ".command-grid");
  for (const command of FIELD_COMMANDS) { const card = document.createElement("button"); card.type = "button"; card.className = `command-card command-${command.id}`; card.innerHTML = `<span class="command-mark" aria-hidden="true"></span><span><b>${command.name}</b><small>${command.description}</small></span><em></em>`; card.addEventListener("click", () => onCommand(command.id)); commandCards.set(command.id, card); commandGrid.append(card); } workerPanel.append(commandZone);
  const researchCards = new Map<ResearchId, HTMLButtonElement>(), researchList = mustFind(element, "[data-research]");
  for (const item of RESEARCH) { const card = document.createElement("button"); card.className = "research-card"; card.type = "button"; card.innerHTML = `<b>${item.name}</b><small>${item.description}</small><em></em>`; card.addEventListener("click", () => onResearch(item.id)); researchCards.set(item.id, card); researchList.append(card); }
  const contractCards = new Map<ContractId, HTMLButtonElement>(), contractList = mustFind(element, "[data-contracts]");
  for (const contract of CONTRACTS) { const card = document.createElement("button"); card.className = "contract-card"; card.type = "button"; card.innerHTML = `<b>${contract.name}</b><small>${contract.description}</small><em>${contract.reward}</em>`; card.addEventListener("click", () => { const hadFocus = card.contains(document.activeElement); onContract(contract.id); if (hadFocus && card.disabled) { const next = [...contractCards.values()].find((entry) => !entry.disabled) ?? mustFind<HTMLElement>(element, ".contract-zone summary"); next.scrollIntoView({ block: "nearest" }); next.focus({ preventScroll: true }); } }); contractCards.set(contract.id, card); contractList.append(card); }
  const prestige = mustFind<HTMLButtonElement>(element, ".prestige-button"); prestige.addEventListener("click", onPrestige); const sellAll = mustFind<HTMLButtonElement>(element, ".backpack-sell-all"); sellAll.addEventListener("click", onSellAll); const skillMap = createSkillMapController(element);
  const researchZone = mustFind(element, ".research-zone"), researchHeading = mustFind(researchZone, ".store-heading"); researchZone.append(prestige); researchHeading.tabIndex = -1; researchHeading.classList.add("goal-focus-target");
  const tabButtons = [...element.querySelectorAll<HTMLButtonElement>("[data-store-tab]")], skillClose = mustFind<HTMLButtonElement>(element, "[data-skill-close]"), storeScroll = mustFind<HTMLElement>(element, ".store-scroll"), panels: Record<string, HTMLElement> = { tools: mustFind(element, "[data-tools]"), workers: mustFind(element, "[data-workers]"), skills: mustFind(element, "[data-skills]"), backpack: mustFind(element, "[data-backpack]"), archive: mustFind(element, "[data-archive]") }; let lastNonSkillTab = "tools";
  const selectTab = (name: string, resetScroll = true) => { if (name !== "skills") lastNonSkillTab = name; for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name; for (const button of tabButtons) { const selected = button.dataset.storeTab === name; button.classList.toggle("active", selected); button.setAttribute("aria-selected", String(selected)); } element.classList.toggle("skill-mode", name === "skills"); element.classList.toggle("backpack-mode", name === "backpack"); if (resetScroll) { storeScroll.scrollTop = 0; storeScroll.scrollLeft = 0; } if (name === "skills") skillMap.activate(); if (name === "archive" && refs.currentState) renderCollection(refs, refs.currentState); element.dispatchEvent(new CustomEvent("store-tab-change", { detail: name })); };
  const closeSkillMap = () => { if (!element.classList.contains("skill-mode")) return; selectTab(lastNonSkillTab, false); };
  const openResearch = () => { selectTab("archive"); researchZone.scrollIntoView({ block: "start" }); researchHeading.focus({ preventScroll: true }); };
  const openSkill = (id: SkillId) => { selectTab("skills"); const card = purchaseCards.get(id)!; if (!card.hidden) card.focus({ preventScroll: true }); skillMap.focusCurrent(); };
  const returnToField = () => { if (!element.classList.contains("skill-mode")) return; closeSkillMap(); element.dispatchEvent(new CustomEvent("return-to-field")); };
  for (const button of tabButtons) button.addEventListener("click", () => { const name = button.dataset.storeTab ?? "tools"; selectTab(name); if (name === "archive" && window.matchMedia("(max-width: 920px)").matches) element.scrollIntoView({ block: "start" }); }); skillClose.addEventListener("click", returnToField); element.addEventListener("keydown", (event) => { if (event.key !== "Escape" || !element.classList.contains("skill-mode")) return; event.preventDefault(); returnToField(); }); selectTab("tools");
  const treasureDetails = document.createElement("section"); treasureDetails.className = "treasure-details"; treasureDetails.setAttribute("aria-label", "选中宝物详情");
  treasureDetails.innerHTML = `<div class="treasure-detail-heading"><span class="treasure-detail-icon" aria-hidden="true"></span><div><b data-treasure-name>背包还是空的</b><span data-treasure-info></span></div><strong data-treasure-price></strong></div><div class="treasure-actions"><button type="button" data-sell-one>出售 1 件</button><button type="button" data-sell-stack>出售整叠</button></div><details class="treasure-lore"><summary>收藏效果 · 出售后保留</summary><p data-treasure-effect>挖到宝物后，在这里查看详情和出售。</p></details>`;
  mustFind(element, ".backpack-hint").after(treasureDetails);
  mustFind(treasureDetails, ".treasure-actions").append(sellAll);
  const refs: StoreRefs = { element, closeSkillMap, openResearch, openSkill, openTab: (name) => { selectTab(name); if (name !== "skills") element.scrollIntoView({ block: "start" }); }, storeDirt, nextGoal, purchaseCards, researchCards, contractCards, commandCards, crewLedger: mustFind(crewLedger, "[data-crew-ledger]"), badgeWall: mustFind(element, ".badge-wall"), relicMosaic: mustFind(element, ".relic-mosaic"), relicBonus: mustFind(element, ".relic-bonus"), skillReady: mustFind(element, "[data-skill-ready]"), skillNext: mustFind(element, "[data-skill-next]"), skillDirt: mustFind(element, "[data-skill-dirt]"), skillInspector, prestige, backpackGrid: mustFind(element, ".backpack-grid"), backpackCapacity: mustFind(element, "[data-backpack-capacity]"), backpackItems: mustFind(element, "[data-backpack-items]"), backpackValue: mustFind(element, "[data-backpack-value]"), backpackHint: mustFind(element, ".backpack-hint"), treasureDetails, sellAll, discoveries: mustFind(element, ".discoveries"), collectionLoadout, onEquip, onSellItem, openBackpack: () => { selectTab("backpack"); element.scrollIntoView({ block: "nearest" }); }, openArchive: () => { selectTab("archive"); element.scrollIntoView({ block: "nearest" }); } };
  mustFind(nextGoal, ".next-goal-action").addEventListener("click", () => {
    if (!refs.currentState) return;
    const goal = progressGoal(refs.currentState);
    if (goal.target === "research") { openResearch(); return; }
    if (goal.target === "skills") { openSkill(goal.purchaseId as SkillId); return; }
    if (goal.target === "field" || goal.target === "cache") { element.dispatchEvent(new CustomEvent(`${goal.target}-goal`, { bubbles: true })); return; }
    if (goal.target === "contracts") { selectTab("tools"); const zone = mustFind<HTMLDetailsElement>(element, ".contract-zone"); zone.open = true; const card = contractCards.get(goal.contractId!)!; card.scrollIntoView({ block: "center" }); card.focus({ preventScroll: true }); return; }
    selectTab(goal.target);
    if (goal.purchaseId) { const card = purchaseCards.get(goal.purchaseId)!; card.scrollIntoView({ block: "center" }); const target = card.disabled ? mustFind(card, ".card-copy") : card; if (card.disabled) target.tabIndex = -1; target.classList.add("goal-focus-target"); target.focus({ preventScroll: true }); }
    else { element.scrollIntoView({ block: "start" }); const target = mustFind<HTMLElement>(element, ".backpack-panel .store-heading"); target.tabIndex = -1; target.classList.add("goal-focus-target"); target.focus({ preventScroll: true }); }
  });
  for (const [selector, all] of [["[data-sell-one]", false], ["[data-sell-stack]", true]] as const) mustFind(treasureDetails, selector).addEventListener("click", () => { if (refs.selectedTreasure) refs.onSellItem(refs.selectedTreasure, all); });
  return refs;
}

function addSection(root: HTMLElement, selector: string, title: string, note: string, items: PurchaseDefinition[], cards: Map<PurchaseId, HTMLButtonElement>, onPurchase: (id: PurchaseId) => void): void {
  const section = mustFind(root, selector); section.className = "store-section"; section.innerHTML = `<div class="store-heading"><b>${title}</b><span>${note}</span></div><div class="card-grid"></div>`; const grid = mustFind(section, ".card-grid");
  for (const item of items) { const card = document.createElement("button"); card.className = `store-card branch-${item.tag}`; card.type = "button"; card.dataset.purchase = item.id; card.innerHTML = `<span class="card-mark" aria-hidden="true"></span><span class="card-copy"><b>${item.name}</b><small>${item.description}</small><span class="purchase-benefit" data-purchase-benefit></span></span><em></em>`;
    if (TOOLS.some((tool) => tool.id === item.id)) {
      const mark = mustFind(card, ".card-mark"); mark.classList.add("shared-tool-mark");
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "-13 -23 26 48"); svg.setAttribute("aria-hidden", "true");
      for (const pixel of getPixelToolSprite(item.id as ToolId)) { const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect"); for (const key of ["x", "y", "width", "height"] as const) rect.setAttribute(key, String(pixel[key])); rect.setAttribute("fill", pixel.color); svg.append(rect); } mark.append(svg);
    }
    card.addEventListener("click", () => onPurchase(item.id)); cards.set(item.id, card); grid.append(card); }
}

function addSkillTree(root: HTMLElement, cards: Map<PurchaseId, HTMLButtonElement>, onPurchase: (id: PurchaseId) => void, getState: () => GameState | undefined): HTMLElement {
  const section = mustFind(root, "[data-skills]"); section.className = "store-section skill-tree-section"; section.innerHTML = `<div class="store-heading skill-heading"><div><b>技能树 · 48 节点</b><strong class="skill-balance">泥土 <span data-skill-dirt>0</span></strong></div><span>拖动找分支 · + / − 缩放</span></div><div class="skill-focus" aria-live="polite"><span><b>现在可升级</b><strong data-skill-ready>0</strong></span><small data-skill-next>积累泥土，解锁第一项技能</small></div><div class="skill-map-shell"><div class="skill-map-toolbar" aria-label="技能画布控制"><button type="button" data-skill-locate>定位当前</button><button type="button" data-skill-fit>全图</button><button type="button" data-skill-zoom-out aria-label="缩小技能画布">−</button><output data-skill-zoom>100%</output><button type="button" data-skill-zoom-in aria-label="放大技能画布">＋</button></div><aside class="skill-inspector" data-skill-inspector><span data-skill-inspector-route>技能路线</span><b data-skill-inspector-name>选择技能点</b><small data-skill-inspector-effect>悬停、聚焦或点击节点查看效果</small><em data-skill-inspector-cost>拖动画布探索完整分支</em></aside><div class="skill-map-viewport" tabindex="0" aria-label="可拖动和缩放的分叉技能树；方向键平移，加减键缩放，0键显示全图，F键定位当前技能"><div class="skill-map-canvas"><svg class="skill-links" aria-hidden="true"></svg><div class="skill-tree"></div></div></div></div>`;
  const graph = buildSkillTreeLayout(SKILLS), canvas = mustFind<HTMLElement>(section, ".skill-map-canvas"), tree = mustFind(section, ".skill-tree"), inspector = mustFind<HTMLElement>(section, "[data-skill-inspector]"), links = section.querySelector<SVGSVGElement>(".skill-links"); if (!links) throw new Error("Skill tree links missing");
  const upgrade = document.createElement("button"); upgrade.type = "button"; upgrade.setAttribute("data-skill-upgrade", ""); upgrade.textContent = "选择技能"; inspector.append(upgrade);
  const preview = document.createElement("div"); preview.className = "skill-effect-preview"; preview.hidden = true; preview.innerHTML = `<b>本次升级前 → 后</b><div data-skill-change-lines></div><details class="skill-conditions"><summary data-skill-effect-status></summary><small data-skill-effect-note></small></details><small data-skill-next-unlock></small>`; inspector.insertBefore(preview, upgrade);
  upgrade.addEventListener("click", () => { const id = inspector.dataset.skillId as SkillId; if (id && !upgrade.disabled) onPurchase(id); });
  canvas.style.width = `${SKILL_TREE_WORLD.width}px`; canvas.style.height = `${SKILL_TREE_WORLD.height}px`; links.setAttribute("viewBox", `0 0 ${SKILL_TREE_WORLD.width} ${SKILL_TREE_WORLD.height}`);
  for (const link of graph.links) { const path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.classList.add("skill-link"); path.setAttribute("d", link.path); path.setAttribute("pathLength", "1"); path.dataset.skillLinkTo = link.to; links.append(path); }
  for (const region of graph.regions) { const label = document.createElement("div"); label.className = `skill-region-label branch-${region.tag}`; label.dataset.skillRegion = region.tag; label.style.left = `${region.x}px`; label.style.top = `${region.y}px`; label.innerHTML = `<b>${region.name}</b><small>${region.note}</small>`; canvas.append(label); }
  const nodePositions = new Map(graph.nodes.map((node) => [node.id, node]));
  for (const [index, item] of SKILLS.entries()) {
    const point = nodePositions.get(item.id); if (!point) continue;
    const card = document.createElement("button"); card.type = "button"; card.className = `store-card skill-node branch-${item.tag}`; card.dataset.purchase = item.id; card.dataset.nodeIndex = String(index % 12 + 1); card.style.left = `${point.x}px`; card.style.top = `${point.y}px`; card.innerHTML = `<span class="skill-sigil" aria-hidden="true">${skillSigilSvg(item.id as SkillId)}</span><span class="skill-lock" aria-hidden="true"></span><span class="skill-level" data-skill-level>0/${item.maxLevel}</span><span class="card-copy"><b>${item.name}</b><small>${item.description}</small></span><em></em>`;
    const inspect = () => { inspector.dataset.skillId = item.id; for (const node of tree.querySelectorAll(".selected")) node.classList.remove("selected"); card.classList.add("selected"); renderSkillInspector(inspector, item, card, getState()); };
    let touch = false;
    card.addEventListener("pointerdown", (event) => { touch = event.pointerType !== "mouse"; });
    card.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") inspect(); }); card.addEventListener("focus", inspect);
    card.addEventListener("click", (event) => { inspect(); if (!touch || event.detail === 0) { onPurchase(item.id); window.queueMicrotask(inspect); } }); cards.set(item.id, card); tree.append(card);
  }
  inspector.dataset.skillId = SKILLS[0].id;
  return inspector;
}

export type SkillVisualState = "ready" | "available" | "near" | "locked" | "maxed";

export function skillVisualState(state: GameState, item: PurchaseDefinition): SkillVisualState {
  const level = state.skills[item.id as SkillId] ?? 0;
  if (item.maxLevel !== undefined && level >= item.maxLevel) return "maxed";
  if (state.coresReached < (item.minCores ?? 0)) return "locked";
  const requirements = item.requires ? Array.isArray(item.requires) ? item.requires : [item.requires] : [], unmet = requirements.filter((requirement) => state.skills[requirement.id] < requirement.level);
  if (unmet.length === 0) return state.dirt >= costAtLevel(item.baseCost, item.scale, level) ? "ready" : "available";
  const near = unmet.every((requirement) => {
    const prerequisite = SKILLS.find((skill) => skill.id === requirement.id); if (!prerequisite || state.coresReached < (prerequisite.minCores ?? 0)) return false;
    const parents = prerequisite.requires ? Array.isArray(prerequisite.requires) ? prerequisite.requires : [prerequisite.requires] : [];
    return parents.every((parent) => state.skills[parent.id] >= parent.level);
  });
  return near ? "near" : "locked";
}

export function isSkillRevealed(state: GameState, item: PurchaseDefinition): boolean {
  const requirements = item.requires ? Array.isArray(item.requires) ? item.requires : [item.requires] : [];
  return requirements.length === 0 || requirements.every((requirement) => state.skills[requirement.id] >= requirement.level);
}

function renderSkillInspector(inspector: HTMLElement, item: PurchaseDefinition, card: HTMLButtonElement, gameState?: GameState): void {
  const routes: Record<string, string> = { 手动树: "手动破岩", 自动树: "自动经营", 勘探树: "勘探出售", 秘术树: "地脉秘术" }, states: Record<string, string> = { ready: "可立即升级", available: "泥土不足", near: "下一层目标", locked: "尚未解锁", maxed: "已升满" };
  const visualState = card.dataset.skillState ?? "locked", id = item.id as SkillId;
  const costText = `等级 ${card.dataset.level ?? 0}/${item.maxLevel ?? "∞"} · ${card.querySelector("em")?.textContent ?? ""}${visualState === "available" ? ` · 还差 ${card.dataset.shortfall ?? "0"}` : ""}`;
  const effect = gameState ? describeSkillUpgrade(gameState, id) : undefined, lines = [...(effect?.lines ?? [])];
  let incomeNote = "";
  if (gameState && effect && !effect.maxed && !(id === "coreMastery" && isFinaleExtraction(gameState))) {
    const before = getMiningIncomeProjection(gameState), after = getMiningIncomeProjection({ ...gameState, skills: { ...gameState.skills, [id]: gameState.skills[id] + 1 } });
    const auto = Math.abs(after.automaticPerSecond - before.automaticPerSecond) > 1e-7, manual = Math.abs(after.manualPerHit - before.manualPerHit) > 1e-7;
    const value = (amount: number) => amount.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
    if (auto || manual) {
      lines.splice(2); lines.push(auto ? `预计作业 ${value(before.automaticPerSecond)} → ${value(after.automaticPerSecond)} 土/秒` : `预计勺击 ${value(before.manualPerHit)} → ${value(after.manualPerHit)} 土/次`);
      incomeNote = "入账为当前岩块理论值，不含暴击、破块完成奖和售宝；实际自动收入受行走影响。";
    }
  }
  const signature = `${id}|${visualState}|${costText}|${JSON.stringify(effect)}|${lines.join("|")}`;
  if (inspector.dataset.signature === signature) return;
  const changedSkill = inspector.dataset.effectSkill !== id; inspector.dataset.signature = signature; inspector.dataset.skillState = visualState; inspector.dataset.effectSkill = id;
  mustFind(inspector, "[data-skill-inspector-route]").textContent = `${routes[item.tag] ?? item.tag} · ${states[visualState] ?? visualState}`;
  mustFind(inspector, "[data-skill-inspector-name]").textContent = item.name;
  mustFind(inspector, "[data-skill-inspector-effect]").textContent = id === "coreMastery" && gameState && isFinaleExtraction(gameState) ? "花费 10B 完成远征，完成后停止作业" : item.description;
  mustFind(inspector, "[data-skill-inspector-cost]").textContent = costText;
  const preview = mustFind(inspector, ".skill-effect-preview"); preview.hidden = !effect;
  if (effect && gameState) {
    mustFind(preview, "b").textContent = effect.maxed ? "当前学习状态" : "本次升级前 → 后";
    const list = mustFind(inspector, "[data-skill-change-lines]"); list.replaceChildren();
    for (const text of lines) { const line = document.createElement("p"); line.textContent = text; list.append(line); }
    mustFind(inspector, "[data-skill-effect-status]").textContent = effect.maxed ? "已满级 · 查看条件" : effect.immediate ? "当前可生效 · 查看条件" : "当前需满足条件 · 查看说明";
    mustFind(inspector, "[data-skill-effect-note]").textContent = [effect.note, incomeNote].filter(Boolean).join("；") || "按当前工具、工人、连击与强化状态计算；其他加成会影响实际增幅。";
    if (changedSkill) mustFind<HTMLDetailsElement>(inspector, ".skill-conditions").open = !effect.immediate && !effect.maxed;
    const unlock = mustFind(inspector, "[data-skill-next-unlock]");
    const future = SKILLS.flatMap((entry) => { const needs = entry.requires ? Array.isArray(entry.requires) ? entry.requires : [entry.requires] : []; const own = needs.find((need) => need.id === id && need.level > gameState.skills[id]); return own ? [{ name: entry.name, level: own.level }] : []; }).sort((a, b) => a.level - b.level);
    unlock.textContent = effect.nextUnlocks.length ? `本次解锁：${effect.nextUnlocks.join("、")}` : future.length ? `升至 L${future[0].level} 可推进：${future.filter((entry) => entry.level === future[0].level).map((entry) => entry.name).join("、")}` : "";
    unlock.hidden = !unlock.textContent;
  }
  const upgrade = mustFind<HTMLButtonElement>(inspector, "[data-skill-upgrade]"); upgrade.disabled = visualState !== "ready";
  upgrade.textContent = visualState === "ready" ? id === "coreMastery" && gameState && isFinaleExtraction(gameState) ? "花费 10B · 完成远征" : `升级至 L${Number(card.dataset.level ?? 0) + 1} · ${card.dataset.cost ?? ""} 土` : states[visualState] ?? "尚未解锁";
}

export function renderStore(refs: StoreRefs, state: GameState): void {
  refs.currentState = state;
  const signature = productionSignature(state), productionChanged = refs.element.dataset.productionSignature !== signature;
  if (productionChanged) refs.element.dataset.productionSignature = signature;
  refs.storeDirt.textContent = `泥土 ${formatNumber(state.dirt)}`;
  const rulesLabel = state.runRules === 1 ? "经典远征 · 原耐久保留" : "深层远征";
  refs.storeDirt.title = `${rulesLabel} · 当前 ${state.dirt.toLocaleString("zh-CN", { maximumFractionDigits: 0 })} 泥土`;
  const goal = progressGoal(state);
  mustFind(refs.nextGoal, ".next-goal-summary").textContent = `${state.runRules === 1 ? "经典远征" : "深层远征"} · ${goal.summary}`;
  mustFind(refs.nextGoal, ".next-goal-action").textContent = goal.action;
  refs.nextGoal.title = state.layerIndex >= LAYERS.length ? goal.summary : `${rulesLabel}。${state.runRules === 2 ? "工人有效作业持续带回泥土，手动技能同步增强协作力量。" : "当前轮保留原耐久与基础力量，逐次计件收入已生效；重开或下一轮采用深层耐久。"}`;
  const readySkills: PurchaseDefinition[] = [], availableSkills: Array<{ item: PurchaseDefinition; cost: number }> = [], nearSkills: PurchaseDefinition[] = [];
  for (const item of [...TOOLS, ...WORKERS, ...SKILLS]) {
    const card = refs.purchaseCards.get(item.id); if (!card) continue;
    const level = getPurchaseLevel(state, item.id), cost = costAtLevel(item.baseCost, item.scale, level), maxed = item.maxLevel !== undefined && level >= item.maxLevel;
    card.dataset.cost = formatNumber(cost);
    const requirements = item.requires ? Array.isArray(item.requires) ? item.requires : [item.requires] : [], unmet = requirements.filter((requirement) => state.skills[requirement.id] < requirement.level), coreLocked = state.coresReached < (item.minCores ?? 0), locked = unmet.length > 0 || coreLocked;
    const isSkill = SKILLS.some((skill) => skill.id === item.id), revealed = !isSkill || isSkillRevealed(state, item), wasRevealed = card.dataset.revealed === "true";
    const shouldHide = isSkill ? !revealed : state.coresReached === 0 && (state.layerIndex < (PURCHASE_UNLOCKS[item.id] ?? 0) || Boolean(unmet.length)); if (card.hidden !== shouldHide) card.hidden = shouldHide;
    if (isSkill) { card.dataset.revealed = String(revealed); if (revealed && !wasRevealed) { card.classList.remove("skill-sprout"); requestAnimationFrame(() => card.classList.add("skill-sprout")); window.setTimeout(() => card.classList.remove("skill-sprout"), 720); } }
    const purchasable = canPurchase(state, item.id), visualState = isSkill ? skillVisualState(state, item) : null, previousVisualState = card.dataset.skillState; card.disabled = !isSkill && !purchasable; if (isSkill) card.setAttribute("aria-disabled", String(!purchasable)); card.classList.toggle("locked", Boolean(locked)); card.classList.toggle("affordable", purchasable && !locked); card.classList.toggle("maxed", maxed); if (visualState) { card.dataset.skillState = visualState; if (previousVisualState && previousVisualState !== "ready" && visualState === "ready") { card.classList.remove("skill-ready-pop"); requestAnimationFrame(() => card.classList.add("skill-ready-pop")); window.setTimeout(() => card.classList.remove("skill-ready-pop"), 620); } }
    if (revealed && visualState === "ready") readySkills.push(item); else if (revealed && visualState === "available") availableSkills.push({ item, cost }); else if (revealed && visualState === "near") nearSkills.push(item);
    const previousLevel = Number(card.dataset.level ?? level); if (level > previousLevel) { card.classList.remove("just-added"); requestAnimationFrame(() => card.classList.add("just-added")); window.setTimeout(() => card.classList.remove("just-added"), 650); } card.dataset.level = String(level);
    const free = item.id === "striker" ? 1 : 0, stockLimit = item.maxLevel, stockNote = !isSkill && stockLimit !== undefined ? level > stockLimit ? " · 超额保留" : maxed ? "" : ` · 可购 ${stockLimit - level}` : "";
    const countLabel = item.id in state.tools ? `拥有 ${level + free}${stockLimit !== undefined ? `/${stockLimit + free}` : ""}${stockNote}` : item.id in state.workers ? `已雇 ${level}${stockLimit !== undefined ? `/${stockLimit}` : ""}${stockNote}` : `等级 ${level}/${item.maxLevel ?? "∞"}`;
    const shortfall = isSkill && !locked && !maxed && !purchasable ? Math.max(0, cost - state.dirt) : 0, label = card.querySelector("em");
    if (isSkill && label) {
      card.dataset.shortfall = formatShortfall(shortfall);
      const priceLabel = maxed ? "已满级" : coreLocked ? `需抵达地心 ${item.minCores} 次` : unmet.length ? `需 ${unmet.map((requirement) => `${SKILLS.find((skill) => skill.id === requirement.id)?.name} L${requirement.level}`).join(" + ")}` : `${formatNumber(cost)} 泥土`;
      if (label.textContent !== priceLabel) label.textContent = priceLabel;
      const levelMark = mustFind(card, "[data-skill-level]"); levelMark.textContent = `${level}/${item.maxLevel ?? "∞"}${maxed ? " MAX" : ""}`;
      card.setAttribute("aria-label", `${item.name}，等级 ${level}/${item.maxLevel ?? "∞"}，${priceLabel}${shortfall > 0 ? `，还差 ${formatShortfall(shortfall)} 泥土` : ""}`);
      card.title = `${item.name} · 等级 ${level}/${item.maxLevel ?? "∞"}\n${item.description}\n${priceLabel}${shortfall > 0 ? ` · 还差 ${formatShortfall(shortfall)} 泥土` : ""}`;
    }
    if (!isSkill && label) {
      if (!label.querySelector(".card-owned")) label.innerHTML = `<span class="card-owned"></span><strong class="card-price"></strong>`;
      mustFind(label, ".card-owned").textContent = countLabel;
      mustFind(label, ".card-price").textContent = maxed ? "已达上限" : `${formatNumber(cost)} 泥土`;
      card.dataset.purchaseLimit = String(stockLimit ?? ""); card.dataset.stockRemaining = stockLimit === undefined ? "" : String(Math.max(0, stockLimit - level));
      const basePower = item.id in state.workers ? getWorkerBasePower(state, item.id as WorkerId) : 0;
      const toolPower = TOOL_CLICK_POWERS.get(item.id as ToolId);
      const description = toolPower !== undefined ? `点击此工具 ×${toolPower} · ${item.description}` : basePower > 0 ? `${item.description.split("，")[0].replace(/\s*\+[\d.]+\s*力\/秒/u, "")} · 基础 ${basePower.toLocaleString("zh-CN")} 力/秒` : item.description;
      mustFind(card, ".card-copy small").textContent = description;
      const preview = mustFind(card, "[data-purchase-benefit]");
      if (maxed) preview.textContent = "本类型已停售，现有数量全部生效";
      else if (productionChanged) {
        const benefit = purchaseBenefit(state, item.id), globalEffect = toolPower !== undefined && !benefit.startsWith("场上工具") && !benefit.startsWith("当前相关");
        preview.textContent = `再添 1 ${item.id in state.workers ? "位" : "件"}：${globalEffect ? "全场 " : ""}${benefit}`;
      }
      card.title = `${item.name} · ${description}\n${preview.textContent}\n${countLabel}${free ? "（含开局赠送1把）" : ""}${maxed ? " · 已达购买上限" : ` · 价格 ${cost.toLocaleString("zh-CN")} 泥土${purchasable ? "" : ` · 还差 ${Math.max(0, Math.ceil(cost - state.dirt)).toLocaleString("zh-CN")}`}`}`;
    }
  }
  for (const link of refs.element.querySelectorAll<SVGPathElement>(".skill-link")) { const target = refs.purchaseCards.get(link.dataset.skillLinkTo as PurchaseId); link.dataset.skillState = target?.dataset.skillState ?? "locked"; link.dataset.skillRevealed = String(target?.dataset.revealed === "true"); }
  for (const label of refs.element.querySelectorAll<HTMLElement>("[data-skill-region]")) label.hidden = !SKILLS.some((item) => item.tag === label.dataset.skillRegion && refs.purchaseCards.get(item.id)?.dataset.revealed === "true");
  const selectedCandidate = SKILLS.find((item) => item.id === refs.skillInspector.dataset.skillId), selectedSkill = selectedCandidate && !refs.purchaseCards.get(selectedCandidate.id)?.hidden ? selectedCandidate : readySkills[0] ?? availableSkills[0]?.item ?? nearSkills[0] ?? SKILLS[0], selectedCard = refs.purchaseCards.get(selectedSkill.id); if (selectedCard) { refs.skillInspector.dataset.skillId = selectedSkill.id; renderSkillInspector(refs.skillInspector, selectedSkill, selectedCard, state); }
  const readyText = String(readySkills.length), nextText = readySkills.length ? `可升级：${readySkills.slice(0, 3).map((item) => item.name).join(" · ")}` : availableSkills.length ? (() => { const next = [...availableSkills].sort((left, right) => left.cost - right.cost)[0]; return `下一目标：${next.item.name} · ${formatNumber(next.cost)} 泥土`; })() : nearSkills.length ? `先解锁：${nearSkills.slice(0, 3).map((item) => item.name).join(" · ")}` : "继续推进当前路线";
  if (refs.skillReady.textContent !== readyText) refs.skillReady.textContent = readyText;
  if (refs.skillNext.textContent !== nextText) refs.skillNext.textContent = nextText;
  const dirtText = formatNumber(state.dirt); if (refs.skillDirt.textContent !== dirtText) refs.skillDirt.textContent = dirtText;
  if (productionChanged) { renderCrewLedger(refs.crewLedger, state); mustFind(refs.element, "[data-crew-summary]").textContent = `${Object.values(state.workers).reduce((sum, count) => sum + count, 0)} 位 · ${Object.values(state.workers).filter((count) => count > 0).length} 种`; }
  mustFind(refs.element, ".command-zone").hidden = state.layerIndex >= LAYERS.length;
  for (const command of FIELD_COMMANDS) { const card = refs.commandCards.get(command.id); if (!card) continue; mustFind(card, "small").textContent = `${commandEffectDescription(state, command.id)} · ${Math.round(fieldCommandDuration(state, command.id))} 游戏秒`; const unlocked = state.workers[command.requires] > 0, activeSeconds = state.boosts[command.boost], cost = fieldCommandCost(state, command.id), ready = canActivateFieldCommand(state, command.id); card.disabled = !ready; card.classList.toggle("locked", !unlocked); card.classList.toggle("active", activeSeconds > 0); card.classList.toggle("affordable", ready); const label = card.querySelector("em"); if (label) label.textContent = activeSeconds > 0 ? `执行中 · ${Math.ceil(activeSeconds)}s` : !unlocked ? `需雇佣${WORKERS.find((worker) => worker.id === command.requires)?.name}` : commandUnavailableReason(state, command.id) || `执行 · ${formatNumber(cost)}`; }
  for (const item of RESEARCH) { const card = refs.researchCards.get(item.id); if (!card) continue; const cost = researchCost(item.id, state.research[item.id]); card.disabled = state.coreData < cost; const label = card.querySelector("em"); if (label) label.textContent = `L${state.research[item.id]} · ${cost} 数据`; }
  for (const contract of CONTRACTS) { const card = refs.contractCards.get(contract.id); if (!card) continue; const claimed = state.claimedContracts.includes(contract.id), ready = isContractReady(state, contract.id), progress = contractProgress(state, contract.id); card.disabled = !ready; card.classList.toggle("claimed", claimed); card.classList.toggle("ready", ready); const detail = card.querySelector("small"); if (detail) detail.textContent = `${contract.description} · ${progress.current}/${progress.target}`; const reward = card.querySelector("em"); if (reward) reward.textContent = claimed ? "已领取" : ready ? `领取 · ${contract.reward}` : contract.reward; }
  const readyContracts = CONTRACTS.filter((contract) => isContractReady(state, contract.id)).length;
  mustFind(refs.element, ".contract-zone summary span").textContent = readyContracts ? `${readyContracts} 项奖励可领取` : state.claimedContracts.length === CONTRACTS.length ? "本轮目标已全部领取" : "完成后领取奖励";
  renderBackpack(refs, state);
  renderCollection(refs, state);
  const count = refs.element.querySelector(".discovery-head span"); if (count) count.textContent = `${state.discoveries.length} / 42`;
  renderArchiveProgress(refs, state);
  mustFind(refs.element, ".research-zone .store-heading span").textContent = `地核数据 ${formatNumber(state.coreData)}`;
  refs.prestige.disabled = !hasWon(state); refs.prestige.classList.toggle("ready", hasWon(state));
  refs.prestige.firstChild!.textContent = hasWon(state) ? "开启下一轮远征" : state.skills.coreMastery > 0 ? "挖通内核后开启下一轮" : "购买地心主宰后开启下一轮";
  mustFind(refs.prestige, "small").textContent = "保留研究与收藏；本轮工具、工人、技能、背包和泥土重置";
}

export function collectionEquipAction(state: Pick<GameState, "equipped">, id: TreasureId): string {
  if (state.equipped.includes(id)) return "已装配 · 点击卸下";
  const replaced = state.equipped.length >= 3 ? TREASURES.find((item) => item.id === state.equipped[0]) : undefined;
  return replaced ? `装配 · 替换最早装配【${replaced.name}】` : `装配至空位 ${state.equipped.length + 1}`;
}

function renderCollection(refs: StoreRefs, state: GameState): void {
  renderCollectionProgress(refs, state);
  const signature = `${state.discoveries.join("|")}::${state.equipped.join("|")}`;
  const effects = `${productionSignature(state)}::${Object.values(state.inventory).some((count) => count > 0)}`;
  if (refs.discoveries.dataset.signature === signature && refs.discoveries.dataset.effects === effects) return;
  if (mustFind<HTMLElement>(refs.element, "[data-archive]").hidden && refs.discoveries.dataset.signature === signature) return;
  const changed = refs.discoveries.dataset.signature !== signature;
  refs.discoveries.dataset.signature = signature;
  refs.discoveries.dataset.effects = effects;
  const slots = mustFind(refs.collectionLoadout, ".collection-slots");
  mustFind(refs.collectionLoadout, "[data-collection-count]").textContent = `${state.equipped.length} / 3`;
  const first = TREASURES.find((item) => item.id === state.equipped[0]);
  mustFind(refs.collectionLoadout, "[data-collection-next]").textContent = state.equipped.length >= 3 && first ? `下次装配将替换最早装配【${first.name}】` : `从下方藏品中选择，还可装配 ${3 - state.equipped.length} 件。`;
  if (changed) { slots.replaceChildren(); for (let index = 0; index < 3; index += 1) {
    const item = TREASURES.find((entry) => entry.id === state.equipped[index]), slot = document.createElement("div"); slot.className = `collection-slot${item ? "" : " empty"}`;
    slot.innerHTML = item ? `<b>${item.name}</b><small>L${item.tier} · ${item.rarity} · 已装配</small>` : `<b>空位 ${index + 1}</b>`;
    if (item) slot.prepend(createTreasureIcon(item.id, item.color)); slots.append(slot);
  } }
  for (const child of [...refs.discoveries.children]) if (!(child instanceof HTMLElement) || !state.discoveries.includes(child.dataset.collectionTreasure as TreasureId)) child.remove();
  for (const [index, id] of state.discoveries.entries()) {
    const item = TREASURES.find((entry) => entry.id === id); if (!item) continue;
    const equipped = state.equipped.includes(id), action = collectionEquipAction(state, id), effect = describeCollectionEquip(state, id);
    let badge = refs.discoveries.querySelector<HTMLButtonElement>(`[data-collection-treasure="${id}"]`);
    if (!badge) {
      badge = document.createElement("button"); badge.type = "button"; badge.className = "discovery-badge collection-choice"; badge.dataset.collectionTreasure = id;
      badge.innerHTML = `<span class="collection-copy"><b>${item.name}</b><small class="collection-effect"></small><small class="collection-effect-note"></small><span class="collection-action"></span></span>`;
      badge.prepend(createTreasureIcon(id, item.color)); badge.addEventListener("click", (event) => { refs.onEquip(id); (event.currentTarget as HTMLElement).scrollIntoView({ block: "nearest" }); });
    }
    if (refs.discoveries.children[index] !== badge) refs.discoveries.insertBefore(badge, refs.discoveries.children[index] ?? null);
    badge.classList.toggle("equipped", equipped); badge.classList.toggle("caution", effect.caution);
    mustFind(badge, ".collection-effect").textContent = `${equipped ? "卸下后" : "装配后"}：${effect.lines.join(" · ")}`;
    const note = mustFind(badge, ".collection-effect-note"); note.textContent = effect.note; note.hidden = !effect.note;
    mustFind(badge, ".collection-action").textContent = action;
    badge.setAttribute("aria-pressed", String(equipped)); badge.setAttribute("aria-label", `${item.name}，${action}，${effect.lines.join("，")}，${effect.note}`);
    badge.title = `${item.rarity} · 收藏基础：${item.effectText}；${action}；${effect.lines.join("；")}；${effect.note}`;
  }
  if (!state.discoveries.length) { const empty = document.createElement("small"); empty.textContent = "挖到第一件宝物后，即可在这里装配。"; refs.discoveries.append(empty); }
}

function renderCollectionProgress(refs: StoreRefs, state: GameState): void {
  const root = mustFind<HTMLDetailsElement>(refs.element, ".collection-progress"), signature = JSON.stringify([state.discoveries, state.layerIndex, state.awaitingDescent, state.sealedCaches > 0]);
  if (root.dataset.signature === signature) return;
  root.dataset.signature = signature;
  const progress = collectionProgress(state);
  mustFind(root, "[data-collection-current]").textContent = `${progress.current.name} · ${progress.current.found}/${progress.current.total}`;
  mustFind(root, "[data-collection-guidance]").textContent = progress.guidance;
  mustFind(root, "[data-collection-route]").textContent = progress.action;
  for (const layer of progress.layers) {
    const row = mustFind(root, `[data-collection-layer="${layer.index}"]`);
    row.classList.toggle("current", layer.current); row.classList.toggle("complete", layer.complete);
    mustFind(row, "b").textContent = layer.name; mustFind(row, "span").textContent = `${layer.found}/${layer.total}`; mustFind(row, "small").textContent = layer.status;
  }
}

function renderBackpack(refs: StoreRefs, state: GameState): void {
  const stats = getStats(state), signature = `${TREASURES.map((item) => state.inventory[item.id]).join(",")}|${stats.inventoryCapacity}|${stats.saleMultiplier}`;
  refs.backpackCapacity.textContent = `${stats.inventorySlotsUsed} / ${stats.inventoryCapacity} 格`; refs.backpackItems.textContent = String(stats.inventoryCount); refs.backpackValue.textContent = formatNumber(stats.inventoryValue); refs.sellAll.disabled = stats.inventoryCount === 0;
  const full = stats.inventorySlotsUsed >= stats.inventoryCapacity; refs.backpackGrid.closest(".backpack-panel")?.classList.toggle("full", full);
  refs.backpackHint.textContent = `${full ? "已满 · " : ""}${window.matchMedia("(pointer: coarse)").matches ? "点选宝物查看 · 用下方按钮出售" : "悬停查看 · 点击售 1 件 · 按住售整叠"}`;
  const sellValue = refs.sellAll.querySelector("b"); if (sellValue) sellValue.textContent = `+${formatNumber(stats.inventoryValue)} 泥土`;
  if (refs.backpackGrid.dataset.signature === signature) return;
  refs.backpackGrid.dataset.signature = signature;
  const focusedId = (document.activeElement as HTMLElement | null)?.dataset.treasureId, scrollTop = refs.backpackGrid.scrollTop;
  refs.backpackGrid.replaceChildren();
  if (!refs.selectedTreasure || !state.inventory[refs.selectedTreasure]) refs.selectedTreasure = TREASURES.find((item) => state.inventory[item.id] > 0)?.id;
  let restoringFocus = false;
  const inspect = (id: TreasureId) => { refs.selectedTreasure = id; renderTreasureDetails(refs, state); };
  for (const item of TREASURES) {
    const amount = state.inventory[item.id]; if (!amount) continue;
    const slot = document.createElement("button"); slot.type = "button"; slot.dataset.treasureId = item.id; slot.className = `treasure-slot tier-${item.tier}`; slot.style.setProperty("--treasure", item.color);
    slot.title = `L${item.tier} ${item.rarity} · ${item.name}\n单件可售 ${formatNumber(Math.max(1, Math.floor(item.value * stats.saleMultiplier)))} 泥土（基础 ${formatNumber(item.value)}）\n${item.effectText}`;
    slot.setAttribute("aria-label", `${item.name}，L${item.tier}${item.rarity}，${amount}件；触屏或键盘选择查看，鼠标点击出售一件`);
    slot.append(createTreasureIcon(item.id, item.color));
    const level = document.createElement("small"); level.textContent = `L${item.tier}`; const count = document.createElement("b"); count.textContent = `×${formatNumber(amount)}`; slot.append(level, count);
    let holdTimer = 0, soldStack = false, touch = false;
    slot.addEventListener("focus", () => { if (!restoringFocus) inspect(item.id); });
    slot.addEventListener("pointerdown", (event) => {
      touch = event.pointerType !== "mouse"; soldStack = false; inspect(item.id);
      if (!touch && event.button === 0) holdTimer = window.setTimeout(() => { if (slot.isConnected) { soldStack = true; refs.onSellItem(item.id, true); } }, 520);
    });
    const cancelHold = () => window.clearTimeout(holdTimer);
    slot.addEventListener("pointerup", cancelHold); slot.addEventListener("pointercancel", cancelHold); slot.addEventListener("pointerleave", cancelHold);
    slot.addEventListener("click", (event) => {
      if (soldStack) { event.preventDefault(); soldStack = false; return; }
      inspect(item.id); if (!touch && event.detail > 0) refs.onSellItem(item.id);
    });
    refs.backpackGrid.append(slot);
  }
  for (let index = stats.inventorySlotsUsed; index < stats.inventoryCapacity; index += 1) { const empty = document.createElement("span"); empty.className = "treasure-slot empty"; empty.setAttribute("aria-hidden", "true"); refs.backpackGrid.append(empty); }
  refs.backpackGrid.scrollTop = scrollTop;
  renderTreasureDetails(refs, state);
  restoringFocus = true;
  if (focusedId) refs.backpackGrid.querySelector<HTMLButtonElement>(`[data-treasure-id="${focusedId}"]`)?.focus({ preventScroll: true });
  restoringFocus = false;
}

function renderTreasureDetails(refs: StoreRefs, state: GameState): void {
  const item = TREASURES.find((entry) => entry.id === refs.selectedTreasure), count = item ? state.inventory[item.id] : 0, unit = item ? Math.max(1, Math.floor(item.value * getStats(state).saleMultiplier)) : 0;
  mustFind(refs.treasureDetails, "[data-treasure-name]").textContent = item?.name ?? "背包还是空的";
  mustFind(refs.treasureDetails, "[data-treasure-info]").textContent = item ? `L${item.tier} · ${item.rarity} · 拥有 ${count.toLocaleString("zh-CN")} 件` : "";
  mustFind(refs.treasureDetails, "[data-treasure-effect]").textContent = item ? `${item.effectText}。发现即生效，出售不丢失收藏加成。` : "继续挖掘寻找宝物。同种宝物会堆叠在一个格子里。";
  mustFind(refs.treasureDetails, "[data-treasure-price]").textContent = item ? `${formatNumber(unit)} 土/件` : "";
  const icon = mustFind(refs.treasureDetails, ".treasure-detail-icon"); if (icon.dataset.iconId !== item?.id) { icon.replaceChildren(); if (item) icon.append(createTreasureIcon(item.id, item.color)); icon.dataset.iconId = item?.id ?? ""; }
  const one = mustFind<HTMLButtonElement>(refs.treasureDetails, "[data-sell-one]"), stack = mustFind<HTMLButtonElement>(refs.treasureDetails, "[data-sell-stack]");
  one.disabled = stack.disabled = count === 0;
  one.innerHTML = `出售 1 件<b>+${formatNumber(unit)}</b>`; stack.innerHTML = `出售整叠<b>+${formatNumber(unit * count)}</b>`;
  for (const slot of refs.backpackGrid.querySelectorAll<HTMLElement>("[data-treasure-id]")) slot.classList.toggle("selected", slot.dataset.treasureId === refs.selectedTreasure);
}

function renderArchiveProgress(refs: StoreRefs, state: GameState): void {
  const signature = `${state.badges.join("|")}::${state.relicFragments.join("|")}`; if (refs.badgeWall.dataset.signature === signature) return; refs.badgeWall.dataset.signature = signature; refs.badgeWall.replaceChildren(); refs.relicMosaic.replaceChildren();
  for (const badge of BADGES) { const earned = state.badges.includes(badge.id), stamp = document.createElement("article"); stamp.className = `badge-stamp${earned ? " earned" : ""}`; stamp.title = earned ? `${badge.description} · 奖励 ${badge.rewardText}` : `未完成 · ${badge.description}`; stamp.innerHTML = `<span class="badge-seal" aria-hidden="true"></span><b>${badge.name}</b><small>${earned ? `已获得 · ${badge.rewardText}` : badge.description}</small>`; refs.badgeWall.append(stamp); }
  for (const relic of RELIC_FRAGMENTS) { const found = state.relicFragments.includes(relic.id), tile = document.createElement("article"), layer = LAYERS[relic.layerIndex]; tile.className = `relic-tile${found ? " found" : ""}`; tile.style.setProperty("--relic", layer.accent); tile.title = found ? relic.description : `第 ${relic.layerIndex + 1} 层仍有拼片未发现`; tile.innerHTML = `<span aria-hidden="true"></span><b>${found ? relic.name : `第 ${relic.layerIndex + 1} 块`}</b><small>${found ? layer.name : "尚未发现"}</small>`; refs.relicMosaic.append(tile); }
  const relicCount = state.relicFragments.length; refs.relicBonus.textContent = relicCount ? `壁画共鸣 · 手动 +${(relicCount * 1.5).toFixed(1)}% · 自动 +${relicCount * 2}% · 泥土 +${(relicCount * 1.2).toFixed(1)}%` : "挖掘每个地层的遗迹拼片，壁画会提供永久共鸣";
  const badgeCount = refs.element.querySelector("[data-badge-count]"), relicCounter = refs.element.querySelector("[data-relic-count]"); if (badgeCount) badgeCount.textContent = `${state.badges.length} / 8`; if (relicCounter) relicCounter.textContent = `${relicCount} / 7`;
}

function renderCrewLedger(root: HTMLElement, state: GameState): void {
  const rows = workerLedger(state), owned = rows.filter((row) => row.count > 0), available = rows.filter((row) => row.count === 0), expanded = root.querySelector("details")?.open ?? false;
  const signature = JSON.stringify(rows); if (root.dataset.signature === signature) return; root.dataset.signature = signature;
  root.replaceChildren();
  for (const direct of [true, false]) {
    const group = owned.filter((row) => row.direct === direct), heading = document.createElement("p"); heading.className = "crew-group-label";
    heading.textContent = direct ? `挖土组 · ${group.length}/4 种 · ${formatNumber(getStats(state).autoDamage)} 力/秒` : `辅助组 · ${group.length}/5 种`;
    root.append(heading);
    for (const row of group) { const line = document.createElement("div"); line.className = "crew-ledger-row working"; line.dataset.crewWorker = row.id; line.title = row.direct ? "按该工种贡献分摊全队自动产能，已计入当前技能、研究和增益。显示 ×1 基准；实际效率受行走和可挖地块影响。" : "辅助工不直接挖土；产土、概率、售价显示相比未雇该工种的实际增益，系数项目按所标基础计算。"; line.innerHTML = `<span class="crew-avatar crew-${row.id}" aria-hidden="true"></span><span><b>${row.name} ×${row.count}</b><small>${row.status}</small></span><em>${row.contribution}</em>`; root.append(line); }
    if (!group.length) { const empty = document.createElement("small"); empty.className = "crew-empty"; empty.textContent = direct ? "雇一位挖土工，它会自己使用工具。" : "辅助工负责运土、寻宝与强化全队。"; root.append(empty); }
  }
  if (available.length) {
    const preview = document.createElement("details"); preview.className = "crew-preview"; preview.open = expanded;
    const summary = document.createElement("summary"); summary.textContent = `待加入 ${available.length} 种 · 查看分工`; preview.append(summary);
    for (const row of available) { const line = document.createElement("p"); line.textContent = `${row.name} · ${row.direct ? "挖土" : "辅助"} · ${row.status}`; preview.append(line); }
    root.append(preview);
  }
}

function mustFind<T extends HTMLElement = HTMLElement>(element: ParentNode, selector: string): T { const found = element.querySelector<T>(selector); if (!found) throw new Error(`Store element missing: ${selector}`); return found; }
