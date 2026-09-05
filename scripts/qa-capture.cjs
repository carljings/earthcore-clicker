const fs=require('node:fs'),{chromium}=require('playwright');
const output=process.env.QA_OUTPUT||'/tmp/earthcore-experience-qa',capture=process.env.QA_CAPTURE||`${output}/visual`,base=process.env.QA_URL||'http://127.0.0.1:4174/earthcore/';
const fixtures=JSON.parse(fs.readFileSync(`${output}/fixtures.json`));fs.mkdirSync(capture,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-proxy-server']});
 for(const width of [1280,390])for(const scenario of ['fresh','late','skills','backpack']){
  const seed=scenario==='late'?fixtures.rich:scenario==='backpack'?fixtures.inventory:scenario==='skills'?{...fixtures.live,dirt:1000000,workers:{...fixtures.live.workers,crawler:0},skills:{...fixtures.live.skills,force:2,combo:2,tempo:2,crew:2,logistics:2,fortune:2,appraisal:2}}:null;
  const context=await browser.newContext({viewport:{width,height:844}});await context.addInitScript(s=>{localStorage.setItem('earthcore-clicker-sound-v1','false');localStorage.setItem('earthcore-clicker-music-v1','false');if(s){s.lastSavedAt=Date.now();localStorage.setItem('earthcore-clicker-save-v2',JSON.stringify(s));}},seed);
  const page=await context.newPage();await page.goto(base,{waitUntil:'networkidle'});await page.locator('.drill-canvas').waitFor();
  if(scenario==='skills'||scenario==='backpack')await page.locator(`[data-store-tab="${scenario}"]`).click();
  await page.waitForTimeout(4200);if(scenario==='backpack')await page.locator('.treasure-details').scrollIntoViewIfNeeded();
  if(scenario==='fresh'||scenario==='late')await page.evaluate(()=>scrollTo(0,0));
  const name=scenario==='fresh'?(width===1280?'desktop':'mobile'):`${scenario}-${width}`;
  await page.screenshot({path:`${capture}/${name}.png`});await context.close();
 }
 await browser.close();console.log(capture);
})().catch(e=>{console.error(e);process.exit(1);});
