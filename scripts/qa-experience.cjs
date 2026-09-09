const assert = require('node:assert/strict'), fs = require('node:fs');
const { chromium } = require('playwright');
const output = process.env.QA_OUTPUT || '/tmp/earthcore-experience-qa';
fs.mkdirSync(output, {recursive:true});
const fixtures = JSON.parse(fs.readFileSync(`${output}/fixtures.json`));
const base = process.env.QA_URL || 'http://127.0.0.1:4173/earthcore/';

let browser; const results=[], issues=[], pageErrors=[], consoleErrors=[];
const save = page => page.evaluate(() => { document.querySelector('[data-save-export]')?.click(); return JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')); });
const tapTool = async (page, index=0) => { const tool=page.locator('.tool-access-list button').nth(index); await tool.focus(); await tool.press('Enter'); };
const tab = (page,name) => page.locator(`[data-store-tab="${name}"]`).click();
async function openDiscoveries(page) { for (const selector of ['.cache-console', '.event-line']) { const panel = page.locator(selector); if (await panel.isVisible() && !await panel.evaluate(element => element.open)) await panel.locator('summary').click(); } }
async function open(fixture, options={}) {
  const context=await browser.newContext({viewport:{width:1280,height:844},...options});
  await context.addInitScript(seed=>{ localStorage.setItem('earthcore-clicker-music-v1','false'); if(seed&&!localStorage.getItem('earthcore-clicker-save-v2')){ seed.lastSavedAt=Date.now();localStorage.setItem('earthcore-clicker-save-v2',JSON.stringify(seed)); } },fixture||null);
  if(base.startsWith('http://127.0.0.1')) await context.route('**/*',async route=>{ if(!route.request().isNavigationRequest())return route.continue();const response=await route.fetch();return route.fulfill({response,headers:{...response.headers(),'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:48080"}}); });
  const page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
  await page.goto(base,{waitUntil:'networkidle'});await page.locator('.drill-canvas').waitFor(); return {page,context};
}
async function check(name,fn){if(process.env.QA_FILTER&&!new RegExp(process.env.QA_FILTER).test(name))return;const start=Date.now();try{const evidence=await fn();results.push({name,status:'PASS',seconds:(Date.now()-start)/1000,evidence});}catch(error){results.push({name,status:'FAIL',error:error.message});}await Promise.all(browser.contexts().map(context=>context.close()));console.log(JSON.stringify(results.at(-1)));}
(async()=>{
 browser=await chromium.launch({headless:true,executablePath:process.env.QA_EDGE||undefined,args:['--no-proxy-server']});
 await check('self-hosted fonts and saved preferences',async()=>{const {page,context}=await open();await page.evaluate(()=>document.fonts.ready);const fonts=await page.evaluate(()=>[...document.fonts].map(f=>({family:f.family,status:f.status})));assert(fonts.some(f=>f.family==='Bree Serif'&&f.status==='loaded'));assert(fonts.some(f=>f.family==='Nunito Sans'&&f.status==='loaded'));await page.locator('#sound-enabled').uncheck();await page.locator('#reduced-motion').check();await page.reload({waitUntil:'networkidle'});assert(!await page.locator('#sound-enabled').isChecked());assert(await page.locator('#reduced-motion').isChecked());assert(await page.locator('.station-shell').evaluate(e=>e.classList.contains('reduced-motion')));await context.close();return {fonts,soundRestored:false,motionRestored:true};});
 await check('full motion by default with system reduce; explicit preference persists',async()=>{const {page,context}=await open(fixtures.inventory,{reducedMotion:'reduce'});assert(!await page.locator('#reduced-motion').isChecked());await page.locator('#reduced-motion').check();await page.reload({waitUntil:'networkidle'});assert(await page.locator('#reduced-motion').isChecked());await page.locator('#reduced-motion').uncheck();await page.reload({waitUntil:'networkidle'});assert(!await page.locator('#reduced-motion').isChecked());await tab(page,'backpack');await page.locator('[data-treasure-id="amber"]').click();assert.equal(await page.locator('.sale-piece').count(),8);await context.close();return {initialFullMotion:true,explicitFalseSurvives:true,visibleParticles:8};});
 await check('fresh start, hover/empty-ground guard, tool relocation and first purchase',async()=>{const {page,context}=await open();let s=await save(page);assert.equal(s.dirt,0);assert(s.terrain.every(t=>t.stage===0&&t.health===480));const box=await page.locator('.drill-canvas').boundingBox(),x=box.x+box.width*.38,y=box.y+box.height*.58;await page.mouse.move(x,y);await page.waitForTimeout(650);assert.equal((await save(page)).dirt,0);await page.mouse.click(x,y);assert((await save(page)).dirt>0);await page.waitForTimeout(1000);const before=(await save(page)).dirt;await page.mouse.click(x,y);assert.equal((await save(page)).dirt,before);await page.mouse.click(box.x+box.width*.97,box.y+box.height*.9);assert.equal((await save(page)).dirt,before);let inputs=1;while((await save(page)).dirt<24&&inputs<30){await tapTool(page);inputs++;await page.waitForTimeout(150);}await page.locator('[data-purchase="striker"]').click();s=await save(page);assert.equal(s.tools.striker,1);assert.equal(await page.locator('.tool-access-list button').count(),2);await page.screenshot({path:`${output}/early.png`});await context.close();return {firstPurchaseInputs:inputs,grassStart:true,hoverDoesNotDig:true,oldPositionNoLongerHits:true};});
 await check('live skill affordability, branching, zoom and Escape',async()=>{const {page,context}=await open(fixtures.live);await tab(page,'skills');const force=page.locator('[data-purchase="force"]');const initial=await force.getAttribute('aria-disabled');await page.waitForFunction(()=>document.querySelector('[data-purchase="force"]').getAttribute('aria-disabled')==='false',{},{timeout:18000});assert.equal(await force.getAttribute('data-skill-state'),'ready');await force.focus();await force.press('Enter');let s=await save(page);assert.equal(s.skills.force,1);await page.locator('[data-skill-zoom-in]').click();const zoom=await page.locator('[data-skill-zoom]').textContent();await force.press('Escape');assert(!await page.locator('.store-panel').evaluate(e=>e.classList.contains('skill-mode')));await context.close();return {initialDisabled:initial,liveReady:true,level:1,zoom,escapeWorks:true};});
 await check('48-node late tree and ten-billion final purchase',async()=>{const {page,context}=await open(fixtures.skills);await tab(page,'skills');assert.equal(await page.locator('.skill-node').count(),48);const core=page.locator('[data-purchase="coreMastery"]');assert.equal(await core.getAttribute('aria-disabled'),'false');const before=(await save(page)).dirt;await core.focus();await core.press('Enter');let s=await save(page);assert.equal(s.skills.coreMastery,1);assert.equal(before-s.dirt,10000000000);assert.equal(await core.getAttribute('data-skill-state'),'maxed');await page.locator('[data-skill-fit]').click();await page.screenshot({path:`${output}/skills.png`});const fonts=await page.locator('.skill-node em').first().evaluate(e=>({font:getComputedStyle(e).fontSize,background:getComputedStyle(e).backgroundColor}));await context.close();return {nodes:48,cost:10000000000,maxed:true,levelLabel:fonts};});
 await check('helpers, commands, speeds and frame performance',async()=>{const {page,context}=await open(fixtures.rich);await tab(page,'workers');let s=await save(page);const before=s.runStats.blocksBroken;await page.waitForTimeout(350);const dps1=Number(await page.locator('#dps').textContent());await page.locator('[data-game-speed="4"]').click();await page.waitForTimeout(200);const dps4=Number(await page.locator('#dps').textContent());assert(Math.abs(dps4-dps1*4)<.5);await page.locator('[data-game-speed="1"]').click();const command=page.locator('.command-rally');await command.click();s=await save(page);assert(s.boosts.damage>0);assert.equal(await page.locator('.crew-ledger-row').count(),9);const frame=await page.evaluate(()=>new Promise(resolve=>{const samples=[];let last=performance.now();function step(now){samples.push(now-last);last=now;if(samples.length<600)requestAnimationFrame(step);else{const sorted=samples.slice(5).sort((a,b)=>a-b);resolve({frames:sorted.length,mean:sorted.reduce((a,b)=>a+b,0)/sorted.length,p95:sorted[Math.floor(sorted.length*.95)],over50:sorted.filter(x=>x>50).length});}}requestAnimationFrame(step);}));s=await save(page);await page.screenshot({path:`${output}/late.png`});await context.close();return {workerKinds:9,dps1,dps4,commandActive:true,blocksBefore:before,blocksAfter:s.runStats.blocksBroken,frame};});
 await check('42-item backpack, single/stack/all sales and saved balance',async()=>{const {page,context}=await open(fixtures.inventory);await page.locator('.cargo-toggle').click();assert.equal(await page.locator('.treasure-slot:not(.empty)').count(),42);assert.equal(await page.locator('.treasure-slot').count(),43);const icons=await page.locator('.treasure-icon i').evaluateAll(nodes=>new Set(nodes.map(e=>e.style.boxShadow)).size);assert.equal(icons,42);await page.screenshot({path:`${output}/backpack.png`});await page.locator('[data-treasure-id="amber"]').click();assert.equal((await save(page)).inventory.amber,2);await page.waitForTimeout(2100);const slot=await page.locator('[data-treasure-id="amber"]').boundingBox();await page.mouse.move(slot.x+slot.width/2,slot.y+slot.height/2);await page.mouse.down();await page.waitForTimeout(570);await page.mouse.up();assert.equal((await save(page)).inventory.amber,0);await page.locator('.backpack-sell-all').click();const before=await save(page);assert(Object.values(before.inventory).every(n=>n===0));await page.reload({waitUntil:'networkidle'});assert.equal((await save(page)).dirt,before.dirt);await context.close();return {icons,slots:43,saleModes:3,savePersists:true};});
 await check('cache choices and calibration with available space',async()=>{const {page,context}=await open(fixtures.inventory);await tab(page,'backpack');await page.locator('.backpack-sell-all').click();await openDiscoveries(page); await page.locator('[data-cache="wealth"]').click();assert((await save(page)).boosts.yield>0);await openDiscoveries(page); await page.locator('[data-cache="power"]').click();assert((await save(page)).boosts.damage>0);await openDiscoveries(page); await page.locator('[data-calibrate]').click();await page.waitForFunction(()=>Math.abs(parseFloat(document.querySelector('.calibration-track i').style.left)-50)<5);await page.locator('[data-calibration-stop]').click();const s=await save(page),message=await page.locator('.toast').textContent();assert(s.sealedCaches<=1);assert.equal(s.runStats.cachesOpened,3);await context.close();return {opened:3,message};});
 await check('full backpack survey guard and calibration truthfulness',async()=>{const {page,context}=await open(fixtures.full);await openDiscoveries(page); await page.locator('[data-cache="survey"]').click();let s=await save(page);assert.equal(s.sealedCaches,3);const survey=await page.locator('.toast').textContent();await openDiscoveries(page); await page.locator('[data-calibrate]').click();await page.waitForFunction(()=>Math.abs(parseFloat(document.querySelector('.calibration-track i').style.left)-50)<4);await page.locator('[data-calibration-stop]').click();s=await save(page);const message=await page.locator('.toast').textContent(),count=Object.values(s.inventory).reduce((a,b)=>a+b,0);if(message.includes('获得 L')&&count===10)issues.push({id:'B03',title:'Full backpack calibration reports a treasure that was not stored',message,inventoryCount:count,caches:s.sealedCaches});await context.close();return {survey,calibration:message,inventoryCount:count};});
 await check('event choice, contracts, collections and prestige',async()=>{const fixture=JSON.parse(JSON.stringify(fixtures.rich));fixture.activeEvent='地下空洞';fixture.eventSeconds=30;fixture.runStats.itemsSold=6;fixture.sealedCaches=1;const {page,context}=await open(fixture);await openDiscoveries(page); await page.locator('[data-event-choice="secure"]').click();assert.equal((await save(page)).activeEvent,null);await page.locator('.contract-zone summary').click();const contract=page.locator('.contract-card').first();await contract.click();assert((await save(page)).claimedContracts.includes('firstSale'));await context.close();const end=await open(fixtures.finish);await tab(end.page,'archive');await end.page.locator('.discovery-badge').first().click();await end.page.locator('.prestige-button').click();const s=await save(end.page);assert.equal(s.layerIndex,0);assert.equal(s.coresReached,1);assert.equal(s.discoveries.length,42);assert.equal(s.relicFragments.length,7);assert(s.terrain.every(t=>t.stage===0));await end.context.close();return {eventResolved:true,contractOnce:true,prestigeKeepsArchive:true};});
 await check('reset cancel/confirm and refresh restore grass',async()=>{const {page,context}=await open(fixtures.rich);await page.locator('#sound-enabled').uncheck();await page.locator('#reduced-motion').check();const before=(await save(page)).dirt;await page.locator('.clear-button').click();await page.locator('[data-confirm-cancel]').click();assert((await save(page)).dirt>=before,'Cancel keeps progress; automatic work may still add dirt');await page.locator('.clear-button').click();await Promise.all([page.waitForNavigation({waitUntil:'networkidle'}),page.locator('[data-confirm-accept]').click()]);await page.waitForFunction(()=>JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')).dirt===0);await page.reload({waitUntil:'networkidle'});const s=await save(page);assert(s.terrain.every(t=>t.stage===0&&t.health===480));assert.equal(s.dirt,0);assert(Object.values(s.workers).every(n=>n===0));assert(!await page.locator('#sound-enabled').isChecked());assert(await page.locator('#reduced-motion').isChecked());await context.close();return {freshAfterSecondReload:true,preferencesKept:true};});
 await check('multi-tab ownership and separate first-visitor storage',async()=>{const {page,context}=await open();await tapTool(page);const before=(await save(page)).dirt;const second=await context.newPage();await second.goto(base,{waitUntil:'networkidle'});await second.locator('.tab-standby').waitFor();await page.close();await second.locator('.drill-canvas').waitFor({timeout:15000});assert.equal((await save(second)).dirt,before);const independent=await open();assert.equal((await save(independent.page)).dirt,0);await independent.context.close();await context.close();return {secondTabWaits:true,takesOver:true,newVisitorStartsAtZero:true};});
 await check('portable save roundtrip and invalid import',async()=>{const {page,context}=await open(fixtures.inventory);await page.locator('.save-button').click();await page.locator('.migration-tools summary').click();await page.locator('[data-save-export]').click();const code=await page.locator('.save-code').inputValue();const other=await open();await other.page.locator('.save-button').click();await other.page.locator('.migration-tools summary').click();await other.page.locator('.save-code').fill('invalid');await other.page.locator('[data-save-import]').click();await other.page.locator('[data-confirm-accept]').click();assert.equal((await save(other.page)).dirt,0);await other.page.locator('.save-code').fill(code);await other.page.locator('[data-save-import]').click();await other.page.locator('[data-confirm-accept]').click();await other.page.waitForFunction(()=>JSON.parse(localStorage.getItem('earthcore-clicker-save-v2')).discoveries.length===42);assert.equal((await save(other.page)).discoveries.length,42);await context.close();await other.context.close();return {invalidDoesNotOverwrite:true,importedDiscoveries:42};});
 for(const width of [320,390,768])await check(`responsive UI ${width}px`,async()=>{const {page,context}=await open(fixtures.rich,{viewport:{width,height:844},hasTouch:true});await tab(page,'backpack');await page.screenshot({path:`${output}/mobile-${width}.png`,fullPage:true});let metrics=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,targets:[...document.querySelectorAll('.store-tabs button,.clear-button,.save-button,.cargo-toggle')].map(e=>({text:e.textContent.trim(),w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})),smallestBody:getComputedStyle(document.querySelector('.backpack-hint')).fontSize}));assert.equal(metrics.overflow,0);await tab(page,'skills');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);await page.locator('[data-skill-close]').click();await context.close();return metrics;});

 for(const width of [390,768]) await check(`touch inspection and explicit sales ${width}px`,async()=>{
  const {page,context}=await open(fixtures.inventory,{viewport:{width,height:844},hasTouch:true});
  await tab(page,'backpack');const amber=page.locator('[data-treasure-id="amber"]');await amber.tap();
  assert.equal((await save(page)).inventory.amber,3);
  assert((await page.locator('[data-treasure-name]').textContent()).includes('琥珀'));
  await amber.dispatchEvent('pointerdown',{pointerType:'touch',button:0});await page.waitForTimeout(650);await amber.dispatchEvent('pointerup',{pointerType:'touch'});
  assert.equal((await save(page)).inventory.amber,3);
  await page.locator('[data-sell-one]').click();assert.equal((await save(page)).inventory.amber,2);
  await page.waitForTimeout(1450);assert(await page.locator('.sale-value').count()>0);
  await page.locator('[data-sell-stack]').click();assert.equal((await save(page)).inventory.amber,0);
  const last=page.locator('button.treasure-slot').last();await last.tap();
  const selected=await last.getAttribute('data-treasure-id');
  const details=await page.locator('.treasure-details').boundingBox(),balance=await page.locator('[data-backpack-dirt]').boundingBox();
  await page.screenshot({path:`${output}/touch-inspect-${width}.png`});
  assert(details.y>=0&&details.y+details.height<=844,JSON.stringify({details,balance}));assert(balance.y>=0&&balance.y+balance.height<=844);
  assert.equal((await save(page)).inventory[selected],3);
  const buttons=await page.locator('.treasure-details button').evaluateAll(nodes=>nodes.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));
  assert(buttons.every(b=>b.w>=44&&b.h>=44));await page.screenshot({path:`${output}/touch-inspect-${width}.png`});
  await context.close();return {tapDoesNotSell:true,touchHoldDoesNotSell:true,explicitSales:true,selected,stickyDetails:details,buttons};
 });
 await check('inventory refresh preserves inspected treasure',async()=>{
  const {page,context}=await open(fixtures.inventory);await openDiscoveries(page); await tab(page,'backpack');
  await page.locator('[data-treasure-id="amber"]').focus();
  const other=fixtures.catalog.treasures.find(item=>item.id!=='amber');
  await page.locator(`[data-treasure-id="${other.id}"]`).hover();
  await page.locator('[data-sell-one]').hover();
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.treasureId),'amber');
  assert.equal(await page.locator('[data-treasure-name]').textContent(),fixtures.catalog.treasures.find(item=>item.id==='amber').name);
  // Focus without selling: a sale rebuilds the grid and can discard the old focus.
  // Incidental hover must not replace the explicitly selected sale target.
  // Invoke the actual reward without moving focus, as an automatic pickup would.
  await page.locator('[data-cache="survey"]').evaluate(button=>button.click());
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.treasureId),'amber');
  assert.equal(await page.locator('[data-treasure-name]').textContent(),fixtures.catalog.treasures.find(item=>item.id==='amber').name);
  const before=await save(page);await page.locator('[data-sell-one]').click();const after=await save(page);
  assert.equal(before.sealedCaches,fixtures.inventory.sealedCaches-1);
  assert.equal(after.inventory.amber,before.inventory.amber-1);assert.equal(after.inventory[other.id],before.inventory[other.id]);
  await context.close();return {focusedTreasure:'amber',inspectedTreasure:'amber',hoveredTreasure:other.id,selectionSurvivesReward:true,correctItemSold:true};
 });
 await check('keyboard inspection and truthful ownership',async()=>{
  const fixture=structuredClone(fixtures.inventory);fixture.tools.striker=20;
  const {page,context}=await open(fixture);assert((await page.locator('[data-purchase="striker"] em').textContent()).includes('拥有 21'));assert.equal(await page.locator('.tool-access-list button').count(),16);
  await tab(page,'backpack');const amber=page.locator('[data-treasure-id="amber"]');await amber.focus();await amber.press('Enter');assert.equal((await save(page)).inventory.amber,3);
  await page.locator('[data-sell-one]').focus();await page.locator('[data-sell-one]').press('Enter');assert.equal((await save(page)).inventory.amber,2);
  await context.close();return {owns:21,renders:16,keyboardInspectSafe:true};
 });
 for(const width of [1280,390])await check(`readable default skill labels ${width}px`,async()=>{
  const fixture=structuredClone(fixtures.live);fixture.workers.crawler=0;fixture.dirt=1000000;
  const {page,context}=await open(fixture,{viewport:{width,height:844}});
  await tab(page,'skills');
  await page.waitForFunction(()=>document.querySelector('.skill-map-canvas').style.transform.includes('scale'));
  await page.waitForTimeout(800);
  const metrics=await page.evaluate(()=>{const scale=new DOMMatrix(getComputedStyle(document.querySelector('.skill-map-canvas')).transform).a;const e=document.querySelector('[data-purchase="force"] em');return {scale,effectiveFont:parseFloat(getComputedStyle(e).fontSize)*scale,label:e.textContent};});
  assert(metrics.effectiveFont>=11.9);await page.screenshot({path:`${output}/skill-readable-${width}.png`});
  await context.close();return metrics;
 });
 for(const width of [1280,390])await check(`completion stays saved and leads to next expedition ${width}px`,async()=>{
  const {page,context}=await open(fixtures.finish,{viewport:{width,height:844}});
  await page.locator('.core-completion').waitFor();assert.equal((await save(page)).layerIndex,7);
  await page.screenshot({path:`${output}/completed-${width}.png`});
  await page.reload({waitUntil:'networkidle'});await page.locator('.core-completion').waitFor();assert.equal((await save(page)).layerIndex,7);
  await page.locator('[data-completion-archive]').click();assert(await page.locator('[data-archive]').isVisible());
  await page.locator('.prestige-button').click();assert.equal((await save(page)).layerIndex,0);assert(await page.locator('.core-completion').isHidden());
  assert((await save(page)).terrain.every(t=>t.stage===0&&t.health===480));
  await context.close();return {persistentCompletion:true,opensArchive:true,explicitPrestige:true,grassRestored:true};
 });
 await check('completed mobile expedition can open remaining caches',async()=>{
  const fixture=structuredClone(fixtures.finish);fixture.sealedCaches=3;
  const {page,context}=await open(fixture,{viewport:{width:390,height:844},hasTouch:true});
  await page.locator('[data-completion-dismiss]').tap();assert(await page.locator('.core-completion').isHidden());
  await openDiscoveries(page);assert(await page.locator('[data-cache="power"]').isDisabled());assert.equal((await save(page)).sealedCaches,3);
  await page.locator('[data-cache="wealth"]').tap();const wealth=await save(page);assert.equal(wealth.sealedCaches,2);assert.equal(wealth.boosts.yield,0);
  await openDiscoveries(page);await page.locator('[data-cache="survey"]').tap();const survey=await save(page);assert.equal(survey.sealedCaches,1);assert.equal(survey.boosts.find,0);assert.equal(Object.values(survey.inventory).reduce((sum,count)=>sum+count,0),1);
  await page.locator('.completion-toggle').tap();assert(await page.locator('.core-completion').isVisible());
  assert.equal((await save(page)).layerIndex,7);await context.close();return {pendingCachesReachable:true,canReopenCompletion:true};
 });
 for(const width of [320,390]) await check(`mobile navigation and safe skill preview ${width}px`,async()=>{
  const seed=structuredClone(fixtures.inventory);seed.dirt=1000000;
  const {page,context}=await open(seed,{viewport:{width,height:844},hasTouch:true});
  const dock=page.locator('.mobile-dock');assert(await dock.isVisible());assert((await dock.boundingBox()).y<844);
  await page.locator('[data-mobile-tab="skills"]').tap();await page.waitForTimeout(800);
  const force=page.locator('[data-purchase="force"]');await force.tap();assert.equal((await save(page)).skills.force,0);
  const inspector=await page.locator('.skill-inspector').boundingBox(),map=await page.locator('.skill-map-viewport').boundingBox();
  assert(inspector.y>=map.y+map.height-1);assert(map.height>=100);
  await page.locator('[data-skill-upgrade]').tap();assert.equal((await save(page)).skills.force,1);
  await page.locator('[data-mobile-tab="field"]').tap();assert(!await page.locator('.store-panel').evaluate(e=>e.classList.contains('skill-mode')));
  const canvas=await page.locator('.drill-canvas').boundingBox(),dig=await page.locator('.drill-instruction').boundingBox();
  assert(dig.y+dig.height<=canvas.y+canvas.height-42);
  await page.locator('[data-mobile-tab="tools"]').tap();assert(await page.locator('[data-tools]').isVisible());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await context.close();return {dockVisible:true,tapSelectsBeforeBuying:true,inspectorOutsideMap:true,mapHeight:map.height,digDoesNotCoverProgress:true};
 });
 for(const width of [320,390,768,1280]) await check(`field commands and truthful crew ledger ${width}px`,async()=>{
  const fixture=structuredClone(fixtures.rich);fixture.dirt=1000000;fixture.workers={...fixture.workers,crawler:2,sporeling:1,golem:1,badger:1,hauler:2,surveyor:1,engineer:1,rootkeeper:1,archivist:1};
  const {page,context}=await open(fixture,{viewport:{width,height:844},hasTouch:width<920});
  const bar=page.locator('.field-commands');await bar.waitFor();assert.equal(await bar.locator('button').count(),3);
  const canvas=await page.locator('.drill-canvas').boundingBox(),commandBox=await bar.boundingBox();assert(commandBox.y>=canvas.y+canvas.height-1);
  for(const button of await bar.locator('button').all()){const box=await button.boundingBox();assert(box.width>=44&&box.height>=44);assert((await button.locator('.field-command-effect').textContent()).length>0);}
  const rally=bar.locator('[data-field-command="rally"]');assert(await rally.isEnabled());await rally.click();assert((await save(page)).boosts.damage>0);assert((await rally.textContent()).includes('执行中'));
  if(width<920)await page.locator('[data-mobile-tab="workers"]').click();else await tab(page,'workers');
  const ledger=page.locator('.crew-ledger');assert(!await ledger.evaluate(e=>e.open));
  const purchase=await page.locator('[data-purchase="crawler"]').boundingBox(),scroll=await page.locator('.store-scroll').boundingBox();assert(purchase.y+purchase.height<=Math.min(scroll.y+scroll.height,width<920?760:844),'The crew ledger must not push the first purchase out of view');
  await ledger.locator('summary').first().click();const rows=page.locator('.crew-ledger-row.working');assert.equal(await rows.count(),9);assert(await rows.first().isVisible());
  const crawler=rows.filter({hasText:'搬运工'}).first(),hauler=rows.filter({hasText:'推车工'}).first();assert((await crawler.locator('em').textContent()).includes('力/秒'));assert((await hauler.locator('em').textContent()).includes('产土'));
  const preview=page.locator('[data-purchase="crawler"] [data-purchase-benefit]');assert((await preview.textContent()).includes('再添 1'));
  const crewRows = await rows.count();await ledger.locator('summary').first().click();assert(!await ledger.evaluate(e=>e.open));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);await context.close();return {fieldCommandVisible:true,damageBoost:true,crewRows,ledgerSeparated:true,preview:true,purchaseVisibleBeforeScroll:true,ledgerOpensAndCloses:true};
 });
 await check('field command locked, insufficient, active and refreshed states',async()=>{
  let {page,context}=await open();assert(await page.locator('.field-commands').isHidden());await context.close();
  const seed=structuredClone(fixtures.live);seed.dirt=0;seed.runRules=1;seed.layerIndex=2;seed.blockIndex=10;seed.blockHealth=100000;seed.terrain=seed.terrain.map(()=>({stage:3,health:232640}));
  ({page,context}=await open(seed));const rally=page.locator('[data-field-command="rally"]'),haul=page.locator('[data-field-command="haulRush"]');assert(await rally.isDisabled());assert((await rally.getAttribute('title')).includes('还差'));assert(await haul.isDisabled());assert((await haul.textContent()).includes('需推车工'));await context.close();
  seed.dirt=10000;({page,context}=await open(seed));const active=page.locator('[data-field-command="rally"]');await active.focus();await active.press('Enter');assert(await active.isDisabled());assert((await active.textContent()).includes('执行中'));const before=await save(page);await page.reload({waitUntil:'networkidle'});const after=await save(page);assert(after.boosts.damage>0&&after.boosts.damage<=before.boosts.damage);assert(await page.locator('[data-field-command="rally"]').isDisabled());await context.close();
  return {hiddenWithoutCrew:true,lockedRole:true,insufficientFunds:true,keyboardActivation:true,activePersists:true};
 });
 for(const width of [320,390,1280]) await check(`collection loadout and explicit replacement ${width}px`,async()=>{
  const seed=structuredClone(fixtures.inventory),items=fixtures.catalog.treasures.slice(0,4);seed.equipped=items.slice(0,3).map(item=>item.id);
  const {page,context}=await open(seed,{viewport:{width,height:844},hasTouch:width<920});await tab(page,'archive');
  assert.equal(await page.locator('.collection-slot').count(),3);assert.equal(await page.locator('[data-collection-count]').textContent(),'3 / 3');assert((await page.locator('[data-collection-next]').textContent()).includes(items[0].name));
  await page.screenshot({path:`${output}/collection-${width}.png`});
  const fourth=page.locator(`[data-collection-treasure="${items[3].id}"]`);assert((await fourth.innerText()).includes(items[0].name));assert((await fourth.locator('.collection-effect').textContent()).includes('→'));
  await fourth.focus();await fourth.press('Enter');assert.deepEqual((await save(page)).equipped,items.slice(1).map(item=>item.id));assert((await page.locator('[data-collection-next]').textContent()).includes(items[1].name));assert(await fourth.evaluate(e=>e===document.activeElement));
  await fourth.click();assert.deepEqual((await save(page)).equipped,items.slice(1,3).map(item=>item.id));
  await tab(page,'backpack');await page.locator('.backpack-sell-all').click();assert.deepEqual((await save(page)).equipped,items.slice(1,3).map(item=>item.id));
  await page.reload({waitUntil:'networkidle'});const after=await save(page);assert.equal(after.discoveries.length,42);assert.deepEqual(after.equipped,items.slice(1,3).map(item=>item.id));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);await context.close();return {slots:3,replacementNamed:true,keyboardFocusPreserved:true,salesKeepCollection:true,refreshKeepsLoadout:true};
 });
 await check('whole-backpack quote equals itemized integer-unit sales',async()=>{
  const seed=structuredClone(fixtures.inventory),items=fixtures.catalog.treasures.slice(0,3);
  for(const id of Object.keys(seed.inventory))seed.inventory[id]=0;
  for(const [index,item] of items.entries())seed.inventory[item.id]=3-index;
  const itemized=await open(seed);await tab(itemized.page,'backpack');const firstBalance=(await save(itemized.page)).dirt;
  for(const item of items){const slot=itemized.page.locator(`[data-treasure-id="${item.id}"]`);await slot.focus();await slot.press('Enter');await itemized.page.locator('[data-sell-stack]').click();}
  const itemizedState=await save(itemized.page),itemizedGain=itemizedState.dirt-firstBalance;assert(Object.values(itemizedState.inventory).every(count=>count===0));await itemized.context.close();
  const whole=await open(seed);await tab(whole.page,'backpack');const balance=(await save(whole.page)).dirt,quote=Number((await whole.page.locator('.backpack-sell-all b').textContent()).replace(/[^\d.]/g,''));
  await whole.page.locator('.backpack-sell-all').click();const sold=await save(whole.page),wholeGain=sold.dirt-balance;
  assert.equal(wholeGain,quote);assert.equal(wholeGain,itemizedGain);assert(Number.isInteger(wholeGain));assert(Object.values(sold.inventory).every(count=>count===0));
  await whole.context.close();return {quote,itemizedGain,wholeGain,items:6};
 });
 await check('six tool hit multipliers are visible beside global purchase gains',async()=>{
  const {page,context}=await open(fixtures.rich);await tab(page,'tools');const powers=[1,1.55,1.9,2.35,2.7,3.2];
  for(const [index,item] of fixtures.catalog.tools.entries()){const card=page.locator(`[data-purchase="${item.id}"]`);assert((await card.locator('.card-copy small').textContent()).includes(`点击此工具 ×${powers[index]}`));assert((await card.locator('[data-purchase-benefit]').textContent()).includes('全场'));}
  await context.close();return {tools:6,actualToolPowerVisible:true,globalBenefitsDistinguished:true};
 });
 await check('late waiting hint is optional and disappears after rally',async()=>{
  const seed=structuredClone(fixtures.skills);seed.dirt=100000;seed.layerIndex=4;seed.terrain=seed.terrain.map(()=>({stage:3,health:1e12}));for(const key of Object.keys(seed.tools))seed.tools[key]=30;for(const key of Object.keys(seed.workers))seed.workers[key]=30;
  const {page,context}=await open(seed);const tip=page.locator('.field-command-tip');await tip.waitFor();const before=await save(page);await page.waitForTimeout(250);const waiting=await save(page);assert(waiting.dirt>=before.dirt);assert.equal(waiting.boosts.damage,0);assert((await tip.textContent()).includes('不会自动执行'));
  await page.locator('[data-field-command="rally"]').click();assert((await save(page)).boosts.damage>0);assert(await tip.isHidden());await context.close();return {hintVisible:true,noAutomaticSpending:true,explicitRallyHidesHint:true};
 });
 await check('tablet header labels keep readable whole words',async()=>{
  const {page,context}=await open(fixtures.rich,{viewport:{width:768,height:844}});
  const controls=await page.locator('.header-controls label,.save-button,.clear-button,.speed-control').evaluateAll(nodes=>nodes.map(e=>({text:e.innerText,whiteSpace:getComputedStyle(e).whiteSpace,rect:e.getBoundingClientRect().toJSON()})));assert(controls.every(c=>c.whiteSpace==='nowrap'));assert(controls.every(c=>c.rect.x>=0&&c.rect.right<=768));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);const commands=await page.locator('.field-commands').boundingBox(),dock=await page.locator('.mobile-dock').boundingBox();assert(commands.y+commands.height<dock.y,'Tablet navigation must not cover field commands');await page.screenshot({path:`${output}/tablet-header.png`});await context.close();return {labelsDoNotSplit:true,commandsClearOfDock:true,controls};
 });
 for(const width of [320,390,1280]) await check(`keyboard tool tray leaves descent clickable ${width}px`,async()=>{
  const seed=structuredClone(fixtures.live);seed.awaitingDescent=true;seed.tools.striker=5;seed.workers.crawler=0;
  const {page,context}=await open(seed,{viewport:{width,height:844},hasTouch:width<920});await page.locator('.tool-access-list button').first().focus();
  const tray=await page.locator('.tool-access-list').boundingBox(),button=await page.locator('.descend-button').boundingBox();assert(tray.y+tray.height<button.y,'Tool tray must not overlap the descent button');
  const point={x:button.x+button.width/2,y:button.y+button.height/2};assert(await page.evaluate(p=>Boolean(document.elementFromPoint(p.x,p.y)?.closest('.descend-button')),point));
  await page.mouse.click(point.x,point.y);assert.equal((await save(page)).layerIndex,1);await context.close();return {traySeparated:true,mouseDescentWorks:true};
 });
 await check('classic helper strikes add visible dirt without a broken block',async()=>{
  const seed=structuredClone(fixtures.live);seed.runRules=1;seed.dirt=12345;seed.layerIndex=2;seed.blockIndex=10;seed.blockHealth=100000;seed.terrain=seed.terrain.map(()=>({stage:3,health:232640}));seed.badges=['firstDig','toolRack','crewFormed','deepDiver'];seed.relicFragments=[];
  const {page,context}=await open(seed);const before=await save(page),label=await page.locator('#dirt').textContent();
  await page.waitForFunction(start=>{document.querySelector('[data-save-export]').click();const s=JSON.parse(localStorage.getItem('earthcore-clicker-save-v2'));return s.dirt>=start+2;},before.dirt,{timeout:12000});
  const after=await save(page);assert.equal(after.runStats.blocksBroken,before.runStats.blocksBroken);assert.notEqual(await page.locator('#dirt').textContent(),label);assert((await page.locator('#dirt').textContent()).includes(','));
  assert(after.terrain.some((t,i)=>t.health<before.terrain[i].health));await context.close();return {gain:after.dirt-before.dirt,withoutBreakingBlock:true,unabbreviatedCounter:true};
 });
 await check('legacy browser save migrates without old-tab overwrite',async()=>{
  const legacy=structuredClone(fixtures.inventory);legacy.version=6;delete legacy.runRules;legacy.dirt=12345;legacy.badges=['collector'];legacy.terrain=legacy.terrain.map(()=>({stage:0,health:12}));legacy.terrain[20]={stage:2,health:1234};
  const context=await browser.newContext({viewport:{width:1280,height:844}});
  await context.addInitScript(s=>{if(!localStorage.getItem('earthcore-clicker-save-v1')){s.lastSavedAt=Date.now();localStorage.setItem('earthcore-clicker-save-v1',JSON.stringify(s));}localStorage.setItem('earthcore-clicker-music-v1','false');},legacy);
  const page=await context.newPage();await page.goto(base,{waitUntil:'networkidle'});await page.locator('.drill-canvas').waitFor();
  let state=await save(page);assert.equal(state.version,7);assert.equal(state.runRules,1);assert.equal(state.dirt,12345);assert.deepEqual(state.terrain,legacy.terrain);assert.equal(state.inventory.amber,3);
  assert((await page.locator('[data-next-goal]').textContent()).includes('经典远征'));
  await page.evaluate(()=>localStorage.setItem('earthcore-clicker-save-v1',JSON.stringify({version:6,dirt:0})));
  await page.reload({waitUntil:'networkidle'});state=await save(page);assert.equal(state.dirt,12345);assert.equal(state.runRules,1);assert.deepEqual(state.terrain,legacy.terrain);
  await page.locator('.clear-button').click();await Promise.all([page.waitForNavigation({waitUntil:'networkidle'}),page.locator('[data-confirm-accept]').click()]);await page.reload({waitUntil:'networkidle'});
  state=await save(page);assert.equal(state.runRules,2);assert.equal(state.dirt,0);assert(state.terrain.every(t=>t.stage===0&&t.health===480));
  await context.close();return {oldInventoryPreserved:true,oldDamagePreserved:true,oldTabCannotOverwriteNew:true,newRunAfterReset:true};
 });
 await check('continuous material surfaces retain 140 saved cells',async()=>{
  const fixture=structuredClone(fixtures.live);fixture.workers.crawler=0;
  for(let i=0;i<140;i++){const x=i%14,y=Math.floor(i/14),d=Math.hypot((x-6)*.75,y-5);const stage=d<1.7?4:d<2.6?3:d<3.5?2:d<4.5?1:0;fixture.terrain[i]={stage,health:[12,160,4200,232640,0][stage]};}
  const {page,context}=await open(fixture);
  const saved=await save(page);assert.deepEqual(saved.terrain,fixture.terrain);await page.screenshot({path:`${output}/material-fixture.png`});
  await page.reload({waitUntil:'networkidle'});assert.deepEqual((await save(page)).terrain,fixture.terrain);
  await context.close();return {logicalCells:140,durabilityAndStagesPreserved:true,visualFixtureNotNaturalRun:true};
 });
 fs.writeFileSync(`${output}/full-results.json`,JSON.stringify({base,results,issues,pageErrors,consoleErrors:[...new Set(consoleErrors)]},null,2));console.log(JSON.stringify({passed:results.filter(x=>x.status==='PASS').length,failed:results.filter(x=>x.status==='FAIL'),issues,pageErrors,consoleErrors:[...new Set(consoleErrors)]},null,2));
 process.exitCode=results.some(r=>r.status==='FAIL')||pageErrors.length?1:0;
 await browser.close();
})().catch(async e=>{console.error(e);await browser?.close();process.exit(1);});
