// Save checkpoints come from the real cooperative rules journey. The only
// additional identity is a disposable login for its first test player.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { Storage } from '../server/storage.mjs';
import { createAccountService } from '../server/account-service.mjs';
import { runCampaignSimulation } from './campaign-sim.mjs';
import { createBrowserJourney } from './campaign-browser-driver.mjs';

const chapters = [
  ['walking-orchard', 'p1-untangle','p1-root-braid', 'route','moorings'],
  ['rain-clockhouse', 'p2-mountain','p2-apprentice', 'allocation','cisterns'],
  ['sky-seed-vigil', 'p3-lanterns','p3-west-light', 'pattern','warm-hearths'],
];
const actions = {
  'walking-orchard':['p1-memory-tree','remember-grafting-tree','grafted',true],
  'rain-clockhouse':['p2-signal-drum','quiet-signal','silenced',true],
  'sky-seed-vigil':['p3-west-light','prepare-west','lanterns',['west']],
};
const artifacts = resolve(process.env.DND_CHAPTER_SHOTS_DIR || 'test-results/chapters');
const tmp = await mkdtemp(join(tmpdir(), 'lantern-chapters-'));
const report = [], errors = [];
await mkdir(artifacts, { recursive:true });
await rm(join(artifacts,'result.json'),{force:true});
const recording = process.env.DND_RECORD_CHAPTERS === '1';
const renderer = process.env.DND_CHAPTER_RENDERER;
const modes = renderer ? [renderer] : ['webgl','svg'];
const decisions = ['road-charter','orchard-route','rain-allocation','road-pattern'];
const viewport={width:1440,height:900};
const start = Date.now();
const stamp = (...args)=>console.log(Math.round((Date.now()-start)/100)/10, ...args);
async function openCheckpoint(browser, chapter, phase, mode) {
  const [id,goal,target,decision,result]=chapter;
  const key=id+'-'+phase+'-'+mode;
  const dir=await mkdtemp(join(tmp,'run-'));
  const account='sim-player-0', pass=randomBytes(18).toString('hex');
  await copyFile(join(tmp,id+'-'+phase+'.sqlite'),join(dir,'adventures.sqlite'));
  const store=new Storage(dir);
  let campaign;
  try {
    const created=await createAccountService(store).registerAccount(account,pass);
    assert(!created.err);
    campaign=store.db.prepare("SELECT key FROM documents WHERE key LIKE 'campaign:%'").get().key.slice('campaign:'.length);
  } finally {store.close();}
  const probe=createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const {port}=probe.address();probe.close();
  const base='http://127.0.0.1:'+port;
  const server=spawn(process.execPath,['server/index.mjs'],{stdio:['ignore','ignore','inherit'],env:{
    ...process.env, DND_DATA_DIR:dir, DND_PORT:String(port), DND_PUBLIC_ORIGIN:base,
    DND_PILOT_FREE:'1', DND_PAYMENTS_ENABLED:'0', DND_OFFLINE:'1', DND_ENABLE_LEGACY:'0',
  }});
  let context,page;
  try {
    for(let i=0;i<120;i++){
      if(server.exitCode!==null)throw Error('Test server exited before launch');
      try {if((await fetch(base)).ok)break;}catch{}
      await delay(100);
    }
    context=await browser.newContext({viewport,locale:'en-US',serviceWorkers:'block',reducedMotion:recording?'no-preference':'reduce',
      ...(recording?{recordVideo:{dir:artifacts,size:viewport}}:{})});
    stamp(key,'open');
    page=await context.newPage();
    page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,350));}});
    const button=name=>page.locator('[data-focus="'+name+'"]');
    const info=()=>page.evaluate(()=>window.__campaignApp.map.diagnostics());
    const version=()=>page.evaluate(()=>window.__campaignApp.state.view.campaign.version);
    const ready=async(stage='play')=>page.waitForFunction(({stage,id,mode})=>{
      const app=window.__campaignApp,d=app?.map?.diagnostics?.();
      return d?.ready && d.stage===stage && d.episodeId===id && d.renderer===mode+'-three' &&
        d.lastRenderedVersion===app.state.view?.campaign.version && !d.actors.some(a=>a.moving) &&
        (mode==='svg'||d.models.loaded===3);
    },{stage,id,mode},{timeout:60000});
    async function shot(label) {
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:join(artifacts,key+'-'+label+'.png'),animations:'disabled'});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      stamp(key,label);
      if(recording)await delay(2000);
    }
    async function camera(name) {
      const {renderCount}=await info();
      await button(name).click();
      // An idle animation frame can arrive between the query and the click.
      // With reduced motion the click itself may draw the only new frame.
      const baseline=recording?(await info()).renderCount:renderCount;
      await page.waitForFunction(count=>window.__campaignApp.map.diagnostics().renderCount>count,baseline);
      await ready();
    }
    await page.goto(base+'/?campaign='+campaign);
    await button('sign-in').click();
    await page.locator('#auth-username').fill(account);
    await page.locator('#auth-password').fill(pass);
    await button('auth-submit').click();
    await ready();
    const first=await info(),rev=await version();
    assert.equal(first.landmarks.episodeId,id);
    assert.equal(first.landmarks.exitReady,phase==='finish');
    assert.equal(first.landmarks[decision],phase==='finish'?result:null);
    assert(first.province.bridges>0);
    const journey=await createBrowserJourney([page]);
    await shot('play');
    if(phase==='start'){
      const state=await journey.view();
      const inhabitants=[...state.npcs,...state.actors.filter(a=>a.kind==='monster'&&!a.dead)];
      assert.deepEqual(first.models.travelers.map(a=>a.id).sort(),inhabitants.map(a=>a.id).sort());
      await journey.act(page,{type:'move',x:2,y:12});
      await ready();
      assert.deepEqual((await journey.view()).me.position,{x:2,y:12});
      const moved=await version();
      assert(moved>rev);
      await camera('map-overview');
      await page.waitForFunction(()=>window.__campaignApp.map.diagnostics().camera.overview);
      await page.waitForFunction(()=>document.querySelector('.scene-markers')?.hidden===true);
      await shot('overview');
      await button('open-objectives').click();
      const active=(await journey.view()).objectives.filter(o=>!o.complete);
      for (const o of active)assert(await button('locate-'+o.id).getAttribute('data-target-id'),o.id);
      const locator=button('locate-'+goal);
      assert.equal(await locator.getAttribute('data-target-id'),target);
      await locator.click();
      await page.waitForFunction(target=>window.__campaignApp.state.targetId===target,target);
      const site=[...state.npcs,...state.interactables].find(s=>s.id===target);
      const assertFocused=async()=>{
        const {camera}=await info();
        assert.equal(camera.overview,false);
        assert.deepEqual([camera.left,camera.top],[site.position.x+.5,site.position.y+.5],key+' should frame '+target);
      };
      await assertFocused();
      await camera('zoom-in'); await camera('zoom-in');
      await assertFocused();
      await page.locator('.scene-markers').waitFor({state:'visible'});
      await shot('focus');
      await camera('rotate-right');await assertFocused();
      if(recording)await shot('orbit');
      assert.equal(await version(),moved,'locating a goal must leave the game unchanged');
      // Approach through the normal keyboard and use a real story choice.
      // The west lantern must advance guidance without completing all three.
      const [targetId,choiceId,field,value]=actions[id];
      const localSite=state.interactables.find(s=>s.id===targetId);
      await camera('center-map');
      await journey.travel(localSite.position);await ready();
      await camera('center-map');
      await shot('before');
      await journey.act(page,{type:'interact',targetId,choiceId});
      await ready();
      assert.deepEqual((await info()).landmarks[field],value);
      if(recording)await delay(900);
      await shot('after');
      if(field==='lanterns') {
        await button('open-objectives').click();
        assert.equal(await button('locate-p3-lanterns').getAttribute('data-target-id'),'p3-middle-light');
      }
    } else {
      if(!recording) {
        await page.reload(); await ready();
        assert.deepEqual((await info()).landmarks,first.landmarks,'decisions should survive a rejoin');
      }
      await button('open-objectives').click();
      await button('locate-exit').click();
      assert.equal(await version(),rev);
      await journey.act(page,{type:'interact',targetId:'exit'});
      await ready('camp');
      const expected=decision==='pattern'?decisions:[decisions[decision==='route'?1:2]];
      const notes=page.locator('.camp-summary[data-decision], .camp-memories li[data-decision]');
      assert.deepEqual(await notes.evaluateAll(rows=>rows.map(row=>row.dataset.decision)),expected);
      await shot('camp');
      if(!recording) {
        await page.locator('#ui-language').selectOption('zh-CN');
        await page.waitForFunction(()=>document.documentElement.lang==='zh-CN' && !window.__campaignApp.state.pending);
        await page.setViewportSize({width:360,height:800});
        await ready('camp');
        const messages=await notes.allTextContents();
        assert.equal(messages.length,expected.length);
        for(const message of messages)assert.match(message,/\p{Script=Han}/u);
        await shot('mobile-zh');
        await notes.last().scrollIntoViewIfNeeded();
        await shot('choices-zh');
        const [file]=await Promise.all([page.waitForEvent('download'),button('download-chronicle').click()]);
        const story=await readFile(await file.path(),'utf8');
        for(const message of messages)assert(story.includes(message),'chronicle must preserve this decision');
      }
    }
    assert.deepEqual(errors,[]);
    report.push({key,renderer:first.renderer,goals: first.landmarks,terrain:first.province,drawCalls:first.drawCalls,triangles:first.triangles});
  } catch(error) {
    await page?.screenshot({path:join(artifacts,key+'-failure.png'),timeout:9000}).catch(()=>{});
    if(page)console.error(await page.evaluate(()=>{
      const a=window.__campaignApp,d=a?.map?.diagnostics?.();
      return {where:d?.episodeId,screen:d?.stage,mode:d?.renderer,loaded:d?.models?.loaded,error:d?.error||a?.state?.error};
    }).catch(()=>null));
    throw error;
  } finally {
    try {
      await context?.close();
      if(recording&&page)stamp(key,await page.video().path());
    } finally {
      if(server.exitCode===null&&server.signalCode===null) {
        const closed=once(server,'exit');
        server.kill('SIGTERM');
        const deadline=setTimeout(()=>server.kill('SIGKILL'),4000);
        await closed;clearTimeout(deadline);
      }
    }
  }
}
try {
  const journey=runCampaignSimulation({players:3,branch:1,seed:901,displayNames:['Rowan','Pip','Mira'],checkpointDirectory:tmp});
  assert(journey.ok);
  stamp('Checkpoints ready after',journey.commandCount,'commands');
  for(const mode of modes){
    assert(['webgl','svg'].includes(mode),'Use DND_CHAPTER_RENDERER=webgl or svg');
    const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
      args:mode==='webgl'?['--enable-unsafe-swiftshader']:['--disable-webgl','--disable-webgl2']});
    try {
      for(const phase of ['start','finish'])for(const chapter of chapters)await openCheckpoint(browser,chapter,phase,mode);
    } finally {await browser.close();}
  }
  await writeFile(join(artifacts,'result.json'),JSON.stringify({passed:true,report},null,2));
  console.log('Chapter checks passed',report.length,'sessions');
} finally {await rm(tmp,{recursive:true,force:true});}
