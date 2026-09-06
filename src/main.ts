import "./style.css";
import { AudioEngine } from "./audio";
import { activateFieldCommand, claimContract, performPrestige, purchase, purchaseResearch, toggleEquippedTreasure, unlockBadges } from "./game/actions";
import { CloudSaveClient, synchronizeSave } from "./game/cloud-save";
import { LAYERS, RELIC_FRAGMENTS, SKILLS, TREASURES } from "./game/content";
import { getCacheWealthReward, getMiningIncomeProjection } from "./game/mining-income";
import { MemberAuthClient, type MemberSession } from "./game/member-auth";
import { GameClock, normalizeGameSpeed, type GameSpeed } from "./game/speed";
import { getStats } from "./game/math";
import { loadPresentationPreferences, savePresentationPreference } from "./game/preferences";
import { createQaState } from "./game/qa-state";
import { calibrateCache, decodeEvent, descend, manualDrill, advanceTime, openCache, resolveEvent, sellAll, sellTreasure } from "./game/simulation";
import { exportPortableSave, importPortableSave, loadGame, readLocalEnvelope, resetLocalSave, saveGame, writeLocalEnvelope } from "./game/save";
import { acquireTabControl, type TabControl } from "./game/tab-control";
import { DrillScene } from "./render/scene";
import { createGameView } from "./ui/game-view";
import { describeSkillUpgrade } from "./ui/skill-effects";
import type { DrillPoint, SkillId } from "./game/types";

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
  const loaded = loadGame(), preferences = loadPresentationPreferences(localStorage), gameClock = new GameClock();
  let state = import.meta.env.DEV ? createQaState(new URLSearchParams(location.search).get("qaStage")) ?? loaded.state : loaded.state, reducedMotion = preferences.reducedMotion, gameSpeed: GameSpeed = normalizeGameSpeed(localStorage.getItem(GAME_SPEED_STORAGE)), musicEnabled = localStorage.getItem(MUSIC_STORAGE) !== "false", holdElapsed: number | null = null, lastTarget: DrillPoint | undefined, lastFrame = performance.now(), lastUi = 0, exiting = false;
  const knownRelics = new Set(state.relicFragments);
  let autoFlightDirt = 0, lastAutoFlight = 0;
  const audio = new AudioEngine(); audio.setEnabled(preferences.soundEnabled);
  audio.setMusicEnabled(musicEnabled);
  audio.setPageVisible(!document.hidden);
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? "http://127.0.0.1:48080/app-api" : `${location.origin}/app-api`);
  const cloud = new CloudSaveClient(apiBaseUrl), memberAuth = new MemberAuthClient(apiBaseUrl); let memberSession = restoreMemberSession();

  const view = createGameView(root, {
    onDrillStart: drill, onDrillTool: drillToolOnce, onDrillEnd: stopDrilling,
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
    onEquip: (id) => { if (toggleEquippedTreasure(state, id)) { audio.purchase(); view.toast("地质陈列架已更新 · 装配藏品效果翻倍"); refresh(); } },
    onDescend: () => { if (descend(state)) { audio.descend(); view.toast(state.sealedCaches > 0 ? `${LAYERS[state.layerIndex].name} · 物资箱可得 ${getCacheWealthReward(state).toLocaleString("zh-CN")} 泥土，可补强队伍和技能` : "竖井闸门开启 · 新地层与限时事件已发现"); refresh(); } },
    onPrestige: () => { const result = performPrestige(state); if (result) { audio.descend(); state = result.state; view.toast(`地核数据上传完成 · +${result.earned} 数据`); refresh(); } },
    onReducedMotion: (enabled) => { savePresentationPreference(localStorage, "reducedMotion", enabled); reducedMotion = enabled; scene.setReducedMotion(enabled); },
    onSound: (enabled) => { savePresentationPreference(localStorage, "soundEnabled", enabled); audio.setEnabled(enabled); if (enabled) audio.unlock(); },
    onMusic: (enabled) => { musicEnabled = enabled; localStorage.setItem(MUSIC_STORAGE, String(enabled)); audio.setMusicEnabled(enabled); },
    initialMusicEnabled: musicEnabled,
    initialSoundEnabled: preferences.soundEnabled,
    initialReducedMotion: preferences.reducedMotion,
    initialGameSpeed: gameSpeed,
    onGameSpeedChange: (speed) => { gameSpeed = speed; localStorage.setItem(GAME_SPEED_STORAGE, String(speed)); },
    onClearSave: () => { state = resetLocalSave(); exiting = true; stopDrilling(); control.release(); location.reload(); },
    cloudConfigured: cloud.configured && memberAuth.configured,
    devLoginEnabled: memberAuth.localDevLogin,
    initialCloudUser: memberSession ? memberSession.nickname || `会员 ${memberSession.userId}` : null,
    onMemberLogin: async (mobile, password) => { const session = await memberAuth.login(mobile, password); try { const profile = await memberAuth.profile(session.accessToken); session.nickname = profile?.nickname || session.nickname; } catch { /* 登录有效即可，资料缺失时显示会员编号。 */ } persistMemberSession(session); return session.nickname || `会员 ${session.userId}`; },
    onDevLogin: async (nickname) => { const session = await memberAuth.devLogin(nickname); persistMemberSession(session); return session.nickname || `会员 ${session.userId}`; },
    onMemberLogout: async () => { const token = memberSession?.accessToken; memberSession = null; sessionStorage.removeItem(MEMBER_SESSION_STORAGE); if (token) await memberAuth.logout(token); },
    onExportSave: () => { saveGame(state); return exportPortableSave(); },
    onImportSave: (code) => { const imported = importPortableSave(code); if (!imported) return { ok: false, message: "迁移码无效或已损坏" }; state = imported; refresh(); return { ok: true, message: "存档已导入，当前进度已经切换" }; },
    onCloudSync: async () => {
      const accessToken = requireMemberToken();
      saveGame(state); const local = readLocalEnvelope(); if (!local) throw new Error("本地存档尚未准备好");
      const result = await synchronizeSave(cloud, accessToken, local); writeLocalEnvelope(result.record.envelope); state = result.record.envelope.state; refresh();
      return result.source === "remote" ? "已采用更新的云端进度" : result.source === "local" ? "本地进度已同步到云端" : "本地与云端已经一致";
    },
    onCloudDownload: async () => { const accessToken = requireMemberToken(), remote = await cloud.pull(accessToken); if (!remote) return "云端还没有存档"; writeLocalEnvelope(remote.envelope); state = remote.envelope.state; refresh(); return "已下载云端进度并覆盖本地"; },
    onCloudUpload: async () => { const accessToken = requireMemberToken(); saveGame(state); const local = readLocalEnvelope(); if (!local) throw new Error("本地存档尚未准备好"); const remote = await cloud.pull(accessToken), saved = await cloud.push(accessToken, local, remote?.serverRevision ?? 0); writeLocalEnvelope(saved.envelope); return "本地进度已上传到云端"; }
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
  function refresh(): void { autoFlightDirt = 0; settleProgress(); scene.setState(state); view.render(state); saveGame(state); }
  function settleProgress(): boolean {
    const newRelicIds = state.relicFragments.filter((id) => !knownRelics.has(id)); for (const id of newRelicIds) knownRelics.add(id); const newBadges = unlockBadges(state);
    if (!newRelicIds.length && !newBadges.length) return false;
    if (newRelicIds.length) { const relic = RELIC_FRAGMENTS.find((entry) => entry.id === newRelicIds[0]); if (relic) view.celebrate("relic", relic.name, `${relic.description}${newBadges.length ? ` · 同时解锁 ${newBadges.length} 枚徽章` : ""}`); }
    else { const title = newBadges.length === 1 ? newBadges[0].name : `${newBadges.length} 枚历史徽章补发`; view.celebrate("badge", title, newBadges.map((badge) => `${badge.name}：${badge.rewardText}`).join(" · ")); }
    audio.treasure(); return true;
  }
  function persistMemberSession(session: MemberSession): void { memberSession = session; sessionStorage.setItem(MEMBER_SESSION_STORAGE, JSON.stringify(session)); }
  function requireMemberToken(): string { if (!memberSession?.accessToken) throw new Error("请先登录会员账号"); return memberSession.accessToken; }
  function restoreMemberSession(): MemberSession | null { try { const raw = sessionStorage.getItem(MEMBER_SESSION_STORAGE), candidate = raw ? JSON.parse(raw) as Partial<MemberSession> : null; return candidate && Number.isSafeInteger(candidate.userId) && typeof candidate.accessToken === "string" && candidate.accessToken ? candidate as MemberSession : null; } catch { return null; } }

  if (loaded.offlineSeconds > 0 && (loaded.offlineDirt > 0 || loaded.offlineTreasures > 0)) view.toast(`离线挖土 ${Math.floor(loaded.offlineSeconds / 60)} 分钟 · +${loaded.offlineDirt} 泥土 · ${loaded.offlineTreasures} 件物品`);
  refresh();
  function frame(now: number): void {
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
    if (now - lastUi > 100) { if (settleProgress()) saveGame(state); view.render(state); lastUi = now; } requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame); window.setInterval(() => saveGame(state), 10_000);

  const shutdown = () => { if (exiting) return; exiting = true; stopDrilling(); saveGame(state); control.release(); };
  void control.lost.then(() => { if (!exiting) { stopDrilling(); location.reload(); } });
  window.addEventListener("pagehide", shutdown, { once: true });
  window.addEventListener("beforeunload", shutdown, { once: true });
  window.addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });
  window.addEventListener("blur", stopDrilling);
  document.addEventListener("visibilitychange", () => { audio.setPageVisible(!document.hidden); if (document.hidden) { stopDrilling(); saveGame(state); } });
}
