import { writeFileSync } from 'node:fs';
import { createInitialState } from '../src/game/state';
import { SKILLS, TOOLS, WORKERS, CONTRACTS } from '../src/game/content';
import { canPurchase, purchase, claimContract, unlockBadges, getPurchaseLevel } from '../src/game/actions';
import { getStats, costAtLevel } from '../src/game/math';
import { manualDrill, advanceTime, descend, openCache, sellAll } from '../src/game/simulation';
import type { GameState, PurchaseId, SkillId, ToolId, WorkerId } from '../src/game/types';
const unlock:Record<string,number>={scanner:1,breaker:2,capacitor:3,extractor:4,hauler:1,badger:2,surveyor:2,golem:3,engineer:3,rootkeeper:4,archivist:4};
const power=(s:GameState)=>s.tools.extractor?3.2:s.tools.capacitor?2.7:s.tools.breaker?2.35:s.tools.scanner?1.9:s.tools.resonator?1.55:1;
function addLevel(s:GameState,id:PurchaseId,delta:number){if(id in s.tools)s.tools[id as ToolId]+=delta;else if(id in s.workers)s.workers[id as WorkerId]+=delta;else s.skills[id as SkillId]+=delta;}
const profiles=[{name:'relaxed',cps:.8,decision:20,utilization:.65},{name:'active',cps:2,decision:10,utilization:.85},{name:'continuous',cps:4.17,decision:3,utilization:1}];
// Exploration only: mutate this isolated model process, never a browser save.
const scaleFactor=Number(process.env.QA_SCALE_FACTOR || 1), skillExponent=Number(process.env.QA_SKILL_EXPONENT || 1);
for(const item of [...TOOLS,...WORKERS,...SKILLS]) {
 if(item.scale>1)item.scale*=Number(process.env[TOOLS.includes(item)?'QA_TOOL_SCALE':WORKERS.includes(item)?'QA_WORKER_SCALE':'QA_SKILL_SCALE'] || scaleFactor);
 if(SKILLS.includes(item)&&item.id!=='coreMastery')item.baseCost=Math.round(80*Math.pow(item.baseCost/80,skillExponent));
}
const all=[];
for(const profile of profiles.filter(p=>!process.env.QA_PROFILE||p.name===process.env.QA_PROFILE))for(let seed=1;seed<=Number(process.env.QA_SEEDS || 5);seed++){
 const state=createInitialState(0);let rng=seed;const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 let clicks=0,awaitingAt=-1,firstPurchase=-1,firstWorker=-1;const layers:number[]=[];
 for(let second=0;second<=7200;second++){
  if(state.layerIndex>=7){all.push({profile:profile.name,seed,completed:true,minutes:second/60,layers:layers.map(x=>x/60),firstPurchase,firstWorker,purchases:state.runStats.purchases});break;}
  if(second===7200){all.push({profile:profile.name,seed,completed:false,minutes:120,layer:state.layerIndex,layers:layers.map(x=>x/60)});break;}
  if(state.awaitingDescent){if(awaitingAt<0){awaitingAt=second;layers.push(second);}if(second-awaitingAt>=5){descend(state);awaitingAt=-1;}}
  let tiles=state.terrain.flatMap((tile,i)=>tile.stage<4?[i]:[]);if(!tiles.length)tiles=[0];
  clicks+=profile.cps;while(clicks>=1){const aim=random()<.15?getStats(state).precisionMultiplier:1;manualDrill(state,random,power(state)*aim,tiles[Math.floor(random()*tiles.length)]);clicks--;}
  const direct=state.workers.crawler+state.workers.sporeling+state.workers.golem+state.workers.badger,n=Math.max(1,Math.min(4,direct));
  advanceTime(state,1,random,Array.from({length:n},(_,i)=>({tileIndex:tiles[(Math.floor(random()*tiles.length)+i)%tiles.length],weight:profile.utilization/n,x:.5,y:.5})));
  unlockBadges(state);for(const contract of CONTRACTS)claimContract(state,contract.id);
  if(second%30===0)sellAll(state);
  if(second%20===0&&state.sealedCaches)openCache(state,second%60===0?'wealth':second%60===20?'power':'survey',random);
  if(second%profile.decision!==0)continue;
  for(let buy=0;buy<8;buy++){
   const old=getStats(state),output=old.clickDamage*profile.cps*power(state)+old.autoDamage*profile.utilization;let best:PurchaseId|null=null,bestScore=-1;
   for(const item of [...TOOLS,...WORKERS,...SKILLS]){
    if(state.layerIndex<(unlock[item.id]??0)||!canPurchase(state,item.id))continue;
    const price=costAtLevel(item.baseCost,item.scale,getPurchaseLevel(state,item.id));addLevel(state,item.id,1);const next=getStats(state),nextOutput=next.clickDamage*profile.cps*power(state)+next.autoDamage*profile.utilization;addLevel(state,item.id,-1);
    const gain=(nextOutput/Math.max(1,output)-1)+.35*(next.dirtMultiplier/old.dirtMultiplier-1)+.15*(next.saleMultiplier/old.saleMultiplier-1)+.1*(next.findChance-old.findChance)+.005;
    const score=gain/price;if(score>bestScore){best=item.id;bestScore=score;}
   }
   if(!best)break;purchase(state,best);if(firstPurchase<0)firstPurchase=second;if(firstWorker<0&&Object.values(state.workers).some(x=>x>0))firstWorker=second;
  }
 }
}
const summaries=profiles.filter(p=>all.some(x=>x.profile===p.name)).map(profile=>{const runs=all.filter(x=>x.profile===profile.name),done=runs.filter(x=>x.completed).map(x=>x.minutes).sort((a,b)=>a-b);return {profile:profile.name,...profile,finished:done.length,min:done[0],median:done[Math.floor(done.length/2)],max:done.at(-1),firstPurchaseSeconds:runs[0].firstPurchase,firstWorkerSeconds:runs[0].firstWorker};});
writeFileSync(process.env.QA_PACING_OUTPUT || '/tmp/earthcore-pacing-results.json',JSON.stringify({assumption:'Fixed policy simulation of current game rules at x1; automatic utilization is a chosen 65/85/100 percent budget, not a real worker-path playthrough; these are strategy estimates, NOT measured human completion times.',summaries,runs:all},null,2));console.log(JSON.stringify(summaries,null,2));
