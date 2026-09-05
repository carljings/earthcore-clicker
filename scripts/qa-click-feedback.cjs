const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const output=process.env.QA_OUTPUT||'/tmp/earthcore-click-feedback',url=process.env.QA_URL||'http://127.0.0.1:4174/earthcore/';fs.mkdirSync(output,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-proxy-server']}),results=[];
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',recordVideo:{dir:output,size:{width,height:844}}});
  await context.addInitScript(()=>{
   localStorage.setItem('earthcore-clicker-music-v1','false');window.__digAudio=[];
   const Native=window.AudioContext;window.AudioContext=class extends Native{createBufferSource(){const source=super.createBufferSource(),start=source.start.bind(source);source.start=(at,...rest)=>{window.__digAudio.push({delay:at-this.currentTime,duration:source.buffer?.duration,rate:source.playbackRate.value});return start(at,...rest);};return source;}};
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url,{waitUntil:'networkidle'});await page.locator('.drill-canvas').waitFor();await page.waitForTimeout(900);
  assert(!await page.locator('#reduced-motion').isChecked());const canvas=page.locator('.drill-canvas'),box=await canvas.boundingBox();
  await canvas.screenshot({path:`${output}/spoon-${width}-rest.png`});await page.mouse.click(box.x+box.width*.38,box.y+box.height*.58);
  await page.waitForTimeout(70);await canvas.screenshot({path:`${output}/spoon-${width}-press.png`});
  await page.waitForTimeout(150);await canvas.screenshot({path:`${output}/spoon-${width}-air.png`});await page.waitForTimeout(700);await canvas.screenshot({path:`${output}/spoon-${width}-landed.png`});
  const sound=await page.evaluate(()=>window.__digAudio);assert(sound.length>0);assert(Math.abs(sound[0].duration-.15)<.001);assert(sound[0].delay>=.04&&sound[0].delay<=.09);
  await page.locator('#sound-enabled').uncheck();const count=await page.evaluate(()=>window.__digAudio.length);await page.locator('.tool-access-list button').first().focus();await page.locator('.tool-access-list button').first().press('Enter');await page.waitForTimeout(900);assert.equal(await page.evaluate(()=>window.__digAudio.length),count);
  assert.equal(errors.length,0);results.push({width,initialFullMotionUnderSystemReduce:true,sound,mutedCreatesNoContact:true,errors});await context.close();
 }
 await browser.close();fs.writeFileSync(`${output}/click-feedback-results.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exit(1);});
