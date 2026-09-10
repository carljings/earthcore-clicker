import "./style.css";
import { AudioEngine } from "./audio";
import { activateFieldCommand, claimContract, performPrestige, purchase, purchaseResearch, toggleEquippedTreasure, unlockBadges } from "./game/actions";
import { CloudSaveClient, synchronizeSave } from "./game/cloud-save";
import { RELIC_FRAGMENTS, SKILLS, TREASURES } from "./game/content";
import { getMiningIncomeProjection } from "./game/mining-income";
import { MemberAuthClient, type MemberSession } from "./game/member-auth";
import { GameClock, normalizeGameSpeed, type GameSpeed } from "./game/speed";
import { getStats } from "./game/math";
import { loadPresentationPreferences, savePresentationPreference } from "./game/preferences";
import { createQaState } from "./game/qa-state";
import { calibrateCache, decodeEvent, descend, manualDrill, advanceTime, estimateOffline, openCache, resolveEvent, sellAll, sellTreasure } from "./game/simulation";
import { exportPortableSave, importPortableSave, loadGame, readLocalEnvelope, resetLocalSave, saveGame, writeLocalEnvelope } from "./game/save";
import type { SaveEnvelope } from "./game/save-envelope";
import { acquireTabControl, type TabControl } from "./game/tab-control";
import { DrillScene } from "./render/scene";
import { createGameView } from "./ui/game-view";
import { describeSkillUpgrade } from "./ui/skill-effects";
import { describeCollectionEquip } from "./ui/collection-effects";
import type { DrillPoint, GameState, SkillId } from "./game/types";

const HOLD_INTERVAL_SECONDS = .24, MEMBER_SESSION_STORAGE = "earthcore-clicker-member-session-v1", GAME_SPEED_STORAGE = "earthcore-clicker-game-speed-v1", MUSIC_STORAGE = "earthcore-clicker-music-v1";

void bootstrap();

async function bootstrap(): Promise<void> {
  const root = document.querySelector<HTMLElement>("#app"); if (!root) throw new Error("#app not found");
  const control = await acquireTabControl();
  if (control) startGame(root, control); else waitForTabControl(root);
}

function waitForTabControl(root: HTMLElement): void {
  root.innerHTML = `<main class="tab-standby"><section><span class="brand-mark" aria-hidden="true"></span><h1>游戏已在另一个标签页运行</h1><p>为避免重复计算离线收益或互相覆盖进度，此标签页暂时不运行游戏。关闭正在运行的标签页后，这里会自动接管。</p><button type="button">重新检测</button><small aria-live="polite">正在等待主标签页释放存档…</small></section></main>`;
  const retry = root.querySelector<HTMLButtonElement>("button"), status = root.querySelector<HTMLElement>("small"); if (!retry || !status) return;
  let checking = false;
  const attempt = async () => {
    if (checking) return; checking = true; retry.disabled = true; status.textContent = "正在检测…";
    const control = await acquireTabControl();
    if (control) { window.clearInterval(timer); startGame(root, control); return; }
    checking = false; retry.disabled = false; status.textContent = "另一个标签页仍在运行，这里会继续等待。";
  };
  const timer = window.setInterval(() => void attempt(), 2_000);
  retry.addEventListener("click", () => void attempt());
  window.addEventListener("pagehide", () => window.clearInterval(timer), { once: true });
}

function startGame(root: HTMLElement, control: TabControl): void {
  const loaded = loadGame(), preferences = loadPresentationPreferences(localStorage);
  let gameClock = new GameClock(), hiddenAt: number | null = document.hidden ? Date.now() : null, frameRequest: number | null = null;
  let state = import.meta.env.DEV ? createQaState(new URLSearchParams(location.search).get("qaStage")) ?? loaded.state : loaded.state, reducedMotion = preferences.reducedMotion, gameSpeed: GameSpeed = normalizeGameSpeed(localStorage.getItem(GAME_SPEED_STORAGE)), musicEnabled = localStorage.getItem(MUSIC_STORAGE) !== "false", holdElapsed: number | null = null, lastTarget: DrillPoint | undefined, lastFrame = performance.now(), lastUi = 0, exiting = false;
  const knownRelics = new Set(state.relicFragments);
  let autoFlightDirt = 0, lastAutoFlight = 0;
  const audio = new AudioEngine(); audio.setEnabled(preferences.soundEnabled);
  audio.setMusicEnabled(musicEnabled);
  audio.setPageVisible(!document.hidden);
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? "http://127.0.0.1:48080/app-api" : `${location.origin}/app-api`);
  const cloud = new CloudSaveClient(apiBaseUrl), memberAuth = new MemberAuthClient(apiBaseUrl); let memberSession = restoreMemberSession();
  let activeCloudRequest: AbortController | null = null;

  const view = createGameView(root, {
    onDrillStart: (point) => { if (scene.isCacheTarget(point)) { stopDrilling(); view.openDiscovery("cache"); } else drill(point); }, onDrillTool: drillToolOnce, onDrillEnd: stopDrilling,
    onPurchase: (id) => {
      const skill = SKILLS.find((entry) => entry.id === id), effect = skill ? describeSkillUpgrade(state, id as SkillId) : undefined, before = getMiningIncomeProjection(state);
      if (purchase(state, id)) {
        audio.purchase();
        if (skill && effect) {
          const after = getMiningIncomeProjection(state), value = (amount: number) => amount.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
          const income = after.automaticPerSecond > before.automaticPerSecond ? ` · 作业预计 ${value(before.automaticPerSecond)}→${value(after.automaticPerSecond)} 土/秒` : after.manualPerHit > before.manualPerHit ? ` · 普通勺击 ${value(before.manualPerHit)}→${value(after.manualPerHit)} 土/次` : "";
          view.toast(`${skill.name} L${state.skills[id as SkillId]}/${skill.maxLevel} · ${effect.immediate ? effect.lines[0] : effect.note.split("；")[0] || effect.lines[0]}${income}`);
        } else view.toast("采购完成 · 现场产能已更新");
        refresh();
      }
    },
    onResearch: (id) => { if (purchaseResearch(state, id)) { audio.purchase(); view.toast("永久研究已写入地核档案"); refresh(); } },
    onSell: () => { const quantity = getStats(state).inventoryCount, value = sellAll(state); if (value) { audio.sell(quantity); view.animateSale(value, quantity); view.toast(`背包出售 · +${value.toLocaleString("zh-CN")} 泥土`); refresh(); } },
    onSellItem: (id, all = false) => { const item = TREASURES.find((entry) => entry.id === id), amount = all ? state.inventory[id] : 1, value = sellTreasure(state, id, amount); if (value) { audio.sell(amount); view.animateSale(value, amount, id); view.toast(`${all ? "整叠出售" : "出售"} ${item?.name ?? "宝物"} · +${value.toLocaleString("zh-CN")} 泥土`); refresh(); } },
    onOpenCache: (choice) => { const reward = openCache(state, choice); if (reward) { audio.cache(); view.toast(reward); refresh(); } },
    onCalibrate: (score) => { const reward = calibrateCache(state, score); if (reward) { audio.calibration(score); view.toast(reward); refresh(); } },
    onResolveEvent: (choice) => { const result = resolveEvent(state, choice); if (result) { audio.cache(); view.toast(result); refresh(); } },
    onBeginDecode: () => { state.eventSeconds = Math.max(state.eventSeconds, 30); refresh(); },
    onAim: (point) => scene.setAim(point),
    onDecodeEvent: (success) => { const result = decodeEvent(state, success); if (result) { audio.calibration(success ? 1 : 0); view.toast(result); refresh(); } },
    onContract: (id) => { if (claimContract(state, id)) { audio.purchase(); view.toast("远征合同已结算 · 奖励入库"); refresh(); } },
    onCommand: (id) => { if (activateFieldCommand(state, id)) { audio.cache(); view.toast("现场指令已执行 · 作业队进入强化状态"); refresh(); } },
    onEquip: (id) => { const effect = describeCollectionEquip(state, id), item = TREASURES.find((entry) => entry.id === id); if (toggleEquippedTreasure(state, id)) { audio.purchase(); view.toast(`${effect.action === "unequip" ? "已卸下" : "已装配"} ${item?.name ?? "藏品"} · ${effect.lines.join(" · ")}`); refresh(); } },
    onDescend: () => { if (descend(state)) { audio.descend(); refresh(); view.openDiscovery("event"); } },
    onPrestige: () => { const result = performPrestige(state); if (result) { audio.descend(); replaceState(result.state); refresh(); view.startExpedition(); view.toast(`新一轮已开始 · +${result.earned} 地核数据`); } },
    onReducedMotion: (enabled) => { savePresentationPreference(localStorage, "reducedMotion", enabled); reducedMotion = enabled; scene.setReducedMotion(enabled); },
    onSound: (enabled) => { savePresentationPreference(localStorage, "soundEnabled", enabled); audio.setEnabled(enabled); if (enabled) audio.unlock(); },
    onMusic: (enabled) => { musicEnabled = enabled; localStorage.setItem(MUSIC_STORAGE, String(enabled)); audio.setMusicEnabled(enabled); },
    initialMusicEnabled: musicEnabled,
    initialSoundEnabled: preferences.soundEnabled,
    initialReducedMotion: preferences.reducedMotion,
    initialGameSpeed: gameSpeed,
    onGameSpeedChange: (speed) => { gameSpeed = speed; localStorage.setItem(GAME_SPEED_STORAGE, String(speed)); },
    onClearSave: () => {
      if (exiting) return;
      const reset = resetLocalSave();
      if (!reset) { view.setSaveStatus(false); view.toast("重开失败，原有进度已保留。请先导出迁移码备份。"); return; }
      replaceState(reset); exiting = true; control.release(); location.reload();
    },
    cloudConfigured: cloud.configured && memberAuth.configured,
    devLoginEnabled: memberAuth.localDevLogin,
    initialCloudUser: memberSession ? memberSession.nickname || `会员 ${memberSession.userId}` : null,
    onMemberLogin: async (mobile, password) => { const session = await memberAuth.login(mobile, password); try { const profile = await memberAuth.profile(session.accessToken); session.nickname = profile?.nickname || session.nickname; } catch { /* 登录有效即可，资料缺失时显示会员编号。 */ } persistMemberSession(session); return session.nickname || `会员 ${session.userId}`; },
    onDevLogin: async (nickname) => { const session = await memberAuth.devLogin(nickname); persistMemberSession(session); return session.nickname || `会员 ${session.userId}`; },
    onMemberLogout: async () => { const token = memberSession?.accessToken; cancelCloudRequest(); memberSession = null; sessionStorage.removeItem(MEMBER_SESSION_STORAGE); if (token) { try { await memberAuth.logout(token); } catch (error) { throw new Error(`本地已退出，远程退出未确认：${error instanceof Error ? error.message : "网络或服务异常"}`); } } },
    onExportSave: () => { saveProgress(); return exportPortableSave(state, localStorage, hiddenAt ?? Date.now()); },
    onImportSave: (code) => { if (exiting) return { ok: false, message: "当前页面已停止，请在运行中的游戏页面导入" }; const imported = importPortableSave(code); if (!imported) return { ok: false, message: "迁移码无效、已损坏或本地存储不可用" }; replaceState(imported, imported.lastSavedAt); refresh(); return { ok: true, message: "存档已导入，当前进度已经切换" }; },
    onCloudSync: async () => {
      const request = beginCloudRequest();
      try {
        if (!saveProgress()) throw new Error("本地保存失败，请先导出迁移码备份后重试");
        const local = readLocalEnvelope(); if (!local) throw new Error("本地存档尚未准备好");
        const result = await synchronizeSave(cloud, request.accessToken, local, request.controller.signal);
        assertCurrentCloudRequest(request, result.source === "remote");
        if (result.source === "remote") adoptCloudSave(result.record.envelope);
        return result.source === "remote" ? "已采用更新的云端进度" : result.source === "local" ? "本地进度已同步到云端" : "本地与云端已经一致";
      } finally { finishCloudRequest(request.controller); }
    },
    onCloudDownload: async () => {
      const request = beginCloudRequest();
      try {
        const remote = await cloud.pull(request.accessToken, request.controller.signal); assertCurrentCloudRequest(request);
        if (!remote) return "云端还没有存档";
        adoptCloudSave(remote.envelope); return "已下载云端进度并覆盖本地";
      } finally { finishCloudRequest(request.controller); }
    },
    onCloudUpload: async () => {
      const request = beginCloudRequest();
      try {
        if (!saveProgress()) throw new Error("本地保存失败，请先导出迁移码备份后重试");
        const local = readLocalEnvelope(); if (!local) throw new Error("本地存档尚未准备好");
        const remote = await cloud.pull(request.accessToken, request.controller.signal); assertCurrentCloudRequest(request);
        await cloud.push(request.accessToken, local, remote?.serverRevision ?? 0, request.controller.signal); assertCurrentCloudRequest(request);
        return "本地进度已上传到云端";
      } finally { finishCloudRequest(request.controller); }
    }
  });
  const scene = new DrillScene(view.canvas, state); scene.setReducedMotion(reducedMotion);
  const unlockAudio = (event: Event) => { if (event.isTrusted) audio.unlock(); };
  for (const event of ["pointerdown", "keydown", "click"]) root.addEventListener(event, unlockAudio, { capture: true });

  function hitRock(): void {
    if (!lastTarget) return;
    const blocks = state.runStats.blocksBroken, inventoryBefore = TREASURES.map((entry) => state.inventory[entry.id]), dirt = state.dirt, impact = scene.hit(lastTarget); if (!impact) return;
    const material = state.terrain[impact.tileIndex]?.stage ?? 0;
    manualDrill(state, Math.random, impact.multiplier * (impact.precision ? getStats(state).precisionMultiplier : 1), impact.tileIndex);
    const digIncome = Math.max(0, state.dirt - dirt); if (digIncome > 0) { view.recordDigIncome(digIncome); scene.showDigIncome(impact.point, digIncome, impact.precision, state.combo); }
    const dirtGain = Math.round(digIncome), impactDelayMs = impact.impactDelayMs / gameSpeed, animateGain = () => view.animateDirtGain(impact.point, dirtGain); if (dirtGain > 0) { if (impactDelayMs) window.setTimeout(animateGain, impactDelayMs); else animateGain(); }
    if (!impact.depleted || state.awaitingDescent) audio.hit(material, impact.precision, state.combo, impact.tool, impactDelayMs / 1000);
    if (state.runStats.blocksBroken > blocks) audio.block(material, impactDelayMs / 1000 + .025);
    const found = TREASURES.filter((entry, index) => state.inventory[entry.id] > inventoryBefore[index]); if (found.length) { audio.treasure(); const label = found.map((entry) => `L${entry.tier} ${entry.name}`).join("、"), stats = getStats(state); view.toast(`发现宝物 · ${label} · 背包 ${stats.inventorySlotsUsed}/${stats.inventoryCapacity}`); }
  }
  function drillToolOnce(toolId: string): void { const target = scene.resolveToolTarget(toolId); if (!target) return; lastTarget = target; hitRock(); lastTarget = undefined; scene.clearDigTarget(); refresh(); }
  function drill(point?: DrillPoint): void { const target = scene.resolveDigTarget(point); if (!target) return; lastTarget = target; hitRock(); if (holdElapsed === null) holdElapsed = 0; refresh(); }
  function stopDrilling(): void { holdElapsed = null; lastTarget = undefined; scene.clearDigTarget(); }
  function saveProgress(): boolean { if (exiting) return false; const saved = saveGame(state, localStorage, hiddenAt ?? Date.now()); view.setSaveStatus(saved); return saved; }
  function replaceState(next: GameState, receivedAt = Date.now()): void {
    cancelCloudRequest(); stopDrilling(); state = next; state.lastSavedAt = receivedAt;
    hiddenAt = document.hidden ? receivedAt : null; gameClock = new GameClock(); lastFrame = performance.now();
  }
  function adoptCloudSave(envelope: SaveEnvelope): void {
    const receivedAt = Date.now(); envelope.state.lastSavedAt = receivedAt;
    writeLocalEnvelope(envelope); replaceState(envelope.state, receivedAt); refresh();
  }
  function refresh(): void { autoFlightDirt = 0; settleProgress(); scene.setState(state); view.render(state); saveProgress(); }
  function settleProgress(): boolean {
    const newRelicIds = state.relicFragments.filter((id) => !knownRelics.has(id)); for (const id of newRelicIds) knownRelics.add(id); const newBadges = unlockBadges(state);
    if (!newRelicIds.length && !newBadges.length) return false;
    if (newRelicIds.length) { const relic = RELIC_FRAGMENTS.find((entry) => entry.id === newRelicIds[0]); if (relic) view.celebrate("relic", relic.name, `${relic.description}${newBadges.length ? ` · 同时解锁 ${newBadges.length} 枚徽章` : ""}`); }
    else { const title = newBadges.length === 1 ? newBadges[0].name : `${newBadges.length} 枚历史徽章补发`; view.celebrate("badge", title, newBadges.map((badge) => `${badge.name}：${badge.rewardText}`).join(" · ")); }
    audio.treasure(); return true;
  }
  function persistMemberSession(session: MemberSession): void { cancelCloudRequest(); memberSession = session; sessionStorage.setItem(MEMBER_SESSION_STORAGE, JSON.stringify(session)); }
  function requireMemberToken(): string { if (!memberSession?.accessToken) throw new Error("请先登录会员账号"); return memberSession.accessToken; }
  function restoreMemberSession(): MemberSession | null { try { const raw = sessionStorage.getItem(MEMBER_SESSION_STORAGE), candidate = raw ? JSON.parse(raw) as Partial<MemberSession> : null; return candidate && Number.isSafeInteger(candidate.userId) && typeof candidate.accessToken === "string" && candidate.accessToken ? candidate as MemberSession : null; } catch { return null; } }
  function progressSnapshot(): string { return JSON.stringify({ ...state, lastSavedAt: 0 }); }
  function beginCloudRequest() {
    if (exiting) throw new Error("当前页面已停止，本次云端操作已取消");
    const accessToken = requireMemberToken(); cancelCloudRequest();
    const controller = new AbortController(); activeCloudRequest = controller;
    return { controller, accessToken, state, progress: progressSnapshot() };
  }
  function assertCurrentCloudRequest(request: ReturnType<typeof beginCloudRequest>, compareProgress = false): void {
    if (exiting || activeCloudRequest !== request.controller || request.controller.signal.aborted || state !== request.state || memberSession?.accessToken !== request.accessToken) throw new Error("存档或会员已切换，本次云端操作已取消");
    if (compareProgress && progressSnapshot() !== request.progress) throw new Error("同步期间本地已有新进度，已保留当前进度。可选择“下载云端”确认覆盖。");
  }
  function cancelCloudRequest(): void { activeCloudRequest?.abort(); activeCloudRequest = null; }
  function finishCloudRequest(controller: AbortController): void { if (activeCloudRequest === controller) activeCloudRequest = null; }

  function showOfflineReceipt(receipt: ReturnType<typeof estimateOffline>): void {
    if (receipt.seconds < 1 || receipt.dirt <= 0 && receipt.treasures <= 0) return;
    const hours = Math.floor(receipt.seconds / 3600), minutes = Math.floor(receipt.seconds % 3600 / 60), seconds = Math.floor(receipt.seconds % 60);
    const duration = [hours ? `${hours} 小时` : "", minutes ? `${minutes} 分钟` : "", seconds ? `${seconds} 秒` : ""].filter(Boolean).join(" ");
    view.toast(`离线作业 ${duration} · 按 ×1 结算${receipt.seconds >= 8 * 60 * 60 ? "（8 小时上限）" : ""} · +${receipt.dirt.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 泥土 · ${receipt.treasures.toLocaleString("zh-CN")} 件物品`);
  }
  showOfflineReceipt({ seconds: loaded.offlineSeconds, dirt: loaded.offlineDirt, treasures: loaded.offlineTreasures });
  refresh();
  function requestFrame(): void { if (!exiting && hiddenAt === null && frameRequest === null) frameRequest = requestAnimationFrame(frame); }
  function frame(now: number): void {
    frameRequest = null; if (exiting || hiddenAt !== null) return;
    const realDelta = Math.max(0, (now - lastFrame) / 1000); lastFrame = now; scene.setState(state);
    let origin: DrillPoint | undefined;
    gameClock.advance(realDelta, gameSpeed, (gameStep, realStep) => {
      if (holdElapsed !== null) {
        holdElapsed += gameStep;
        while (holdElapsed + 1e-10 >= HOLD_INTERVAL_SECONDS) { holdElapsed -= HOLD_INTERVAL_SECONDS; hitRock(); }
      }
      scene.advance(gameStep);
      const autoTargets = scene.getAutoTargets(), currentOrigin = autoTargets.find((target) => state.terrain[target.tileIndex]?.stage < 4), dirt = state.dirt;
      const wasAwaiting = state.awaitingDescent, autoContacts = scene.drainAutoContacts().filter((contact) => autoTargets.some((target) => target.tileIndex === contact.tileIndex && target.weight > 0)).map((contact) => ({ ...contact, health: state.terrain[contact.tileIndex].health }));
      advanceTime(state, gameStep, Math.random, autoTargets, realStep);
      const digIncome = Math.max(0, state.dirt - dirt); autoFlightDirt += digIncome;
      if (digIncome > 0) { view.recordDigIncome(digIncome); origin = currentOrigin ?? origin; }
      for (const contact of autoContacts) {
        const tile = state.terrain[contact.tileIndex];
        if (tile.stage !== contact.material || tile.health < contact.health || wasAwaiting && state.dirt > dirt) audio.automaticHit(contact.material, contact.tool);
      }
    });
    scene.draw();
    if (origin && autoFlightDirt >= 1 && now - lastAutoFlight >= 200) { const value = Math.floor(autoFlightDirt); autoFlightDirt -= value; lastAutoFlight = now; view.animateDirtGain(origin, value); }
    if (now - lastUi > 100) { if (settleProgress()) saveProgress(); view.render(state); lastUi = now; } requestFrame();
  }
  requestFrame(); window.setInterval(() => { if (!exiting && hiddenAt === null) saveProgress(); }, 10_000);

  function stopGame(save: boolean): void {
    if (exiting) return; if (save) saveProgress(); exiting = true; cancelCloudRequest(); stopDrilling();
    if (frameRequest !== null) { cancelAnimationFrame(frameRequest); frameRequest = null; }
    if (save) control.release();
  }
  const shutdown = () => stopGame(true);
  void control.lost.then(() => { if (!exiting) { stopGame(false); location.reload(); } });
  window.addEventListener("pagehide", shutdown, { once: true });
  window.addEventListener("beforeunload", shutdown, { once: true });
  window.addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });
  window.addEventListener("blur", stopDrilling);
  document.addEventListener("visibilitychange", () => {
    audio.setPageVisible(!document.hidden); if (exiting) return;
    if (document.hidden) {
      if (hiddenAt !== null) return;
      hiddenAt = Date.now(); stopDrilling(); saveProgress();
      if (frameRequest !== null) { cancelAnimationFrame(frameRequest); frameRequest = null; }
    } else if (hiddenAt !== null) {
      const elapsed = Math.max(0, (Date.now() - hiddenAt) / 1000); hiddenAt = null;
      const receipt = estimateOffline(state, elapsed); gameClock = new GameClock(); lastFrame = performance.now(); showOfflineReceipt(receipt);
      refresh(); requestFrame();
    }
  });
}
