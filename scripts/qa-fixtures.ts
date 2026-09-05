import { mkdirSync, writeFileSync } from 'node:fs';
import { createInitialState } from '../src/game/state';
import { createQaState } from '../src/game/qa-state';
import { SKILLS, TOOLS, WORKERS, TREASURES, BADGES, RELIC_FRAGMENTS } from '../src/game/content';
import { emptyTerrain } from '../src/game/terrain';
const rich = createQaState('late')!; rich.dirt = 1000000;
const live = createInitialState(); live.dirt = 75; live.workers.crawler = 1;
const skills = createInitialState(); skills.dirt = 1e12; skills.coresReached = 1; for (const item of SKILLS) skills.skills[item.id as keyof typeof skills.skills] = item.id === 'coreMastery' ? 0 : item.maxLevel!;
const inventory = createInitialState(); inventory.skills.appraisal = 6; inventory.skills.deepVault = 3; inventory.sealedCaches = 3; for (const item of TREASURES) { inventory.inventory[item.id] = 3; inventory.discoveries.push(item.id); }
const full = createInitialState(); full.layerIndex = 6; full.sealedCaches = 3; for(const item of TREASURES.slice(0,10)) {full.inventory[item.id]=1;full.discoveries.push(item.id);}
const finish = createInitialState(); finish.layerIndex = 7; finish.runStats.layersCleared=7; finish.badges=BADGES.map(x=>x.id);finish.relicFragments=RELIC_FRAGMENTS.map(x=>x.id);finish.discoveries=TREASURES.map(x=>x.id);emptyTerrain(finish);
const catalog={tools:TOOLS,workers:WORKERS,skills:SKILLS,treasures:TREASURES};
const output=process.env.QA_OUTPUT || '/tmp/earthcore-experience-qa'; mkdirSync(output,{recursive:true});
writeFileSync(`${output}/fixtures.json`, JSON.stringify({rich, live, skills, inventory, full, finish, catalog}));
