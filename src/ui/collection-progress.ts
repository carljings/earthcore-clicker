import { LAYERS, TREASURES } from "../game/content";
import { isFinaleExtraction } from "../game/finale";
import type { GameState } from "../game/types";

export function collectionProgress(state: Pick<GameState, "discoveries" | "layerIndex" | "awaitingDescent" | "sealedCaches">) {
  const known = new Set(state.discoveries), atCore = state.layerIndex >= LAYERS.length, currentIndex = Math.min(state.layerIndex, LAYERS.length - 1);
  const layers = LAYERS.map((layer, index) => {
    const pool = TREASURES.filter(item => item.minLayer === index), found = pool.filter(item => known.has(item.id)).length;
    const current = index === currentIndex, complete = found === pool.length;
    const status = complete ? "已集齐" : atCore ? current && state.sealedCaches > 0 ? "可用剩余宝箱寻找" : "下一轮可继续寻找" : index < currentIndex ? "下一轮可继续寻找" : current ? "当前地层可发现" : "到达本层后可发现";
    return { index, name: layer.name, found, total: pool.length, current, complete, status };
  });
  const current = layers[currentIndex], missing = current.total - current.found, totalFound = layers.reduce((sum, layer) => sum + layer.found, 0);
  let guidance: string, target: "field" | "cache" | "research" = "field", action = "返回现场";
  if (isFinaleExtraction(state)) {
    guidance = `${totalFound === TREASURES.length ? "所有藏品已集齐。" : missing ? `内核还有 ${missing} 种藏品待发现，可留下继续寻找。` : "内核藏品已集齐。"}继续开采，攒够 10B 泥土并购买地心主宰，才能完成远征。`;
    action = missing ? "继续开采与寻宝" : "继续冲刺终极技能";
  } else if (totalFound === TREASURES.length) {
    guidance = "所有藏品已集齐，选择适合当前玩法的装配，继续推进远征。";
    if (atCore) { target = "research"; action = "查看下一轮"; }
  } else if (atCore) {
    if (missing && state.sealedCaches > 0) { guidance = `内核还有 ${missing} 种藏品待发现，可选择剩余宝箱的勘探或校准奖励；其他地层可在下一轮补齐。`; target = "cache"; action = "查看宝箱"; }
    else { guidance = "本轮挖掘已完成，未发现的藏品可在下一轮到达对应地层后继续寻找。"; target = "research"; action = "查看下一轮"; }
  } else if (missing) {
    guidance = `本层还有 ${missing} 种藏品待发现。${state.awaitingDescent ? "可以留下继续寻找；下潜后本轮无法返回。" : "继续挖掘或开启宝箱有机会找到。"}`;
    action = "留在本层寻找";
  } else {
    guidance = currentIndex < LAYERS.length - 1 ? "本层藏品已集齐，继续推进到下一层；更早地层可在下一轮补齐。" : "内核藏品已集齐，继续推进至地心；更早地层可在下一轮补齐。";
    action = "继续推进";
  }
  return { layers, current, totalFound, guidance, target, action };
}
