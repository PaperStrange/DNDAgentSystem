// Play the whole crossing through rendered controls. No state injection,
// model calls, live payments, shared data, or persistent server.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright';
import { createBrowserJourney } from './campaign-browser-driver.mjs';
import { auditCampaignAccessibility } from './campaign-accessibility.mjs';

const portable=process.argv.includes('--portable');
const dir=resolve(process.env.DND_SHOWCASE_DIR||(portable?'test-results/portable':'test-results/showcase'));
const data=await mkdtemp(join(tmpdir(),'reedwake-'));
await mkdir(dir,{recursive:true});
const start=Date.now(),checks=[],messages=[];
const recording=process.env.DND_RECORD_SHOWCASE==='1';
const reduced=process.env.DND_STILL_SHOWCASE==='1'||portable;
let output='',browser,page,context,server;
async function openGame() {
  if(portable) {
    const zip=process.env.DND_PORTABLE_ZIP||'docs/design/evidence/beyond-reedwake/Play-Reedwake.zip';
    const files=unzipSync(await readFile(zip));
    assert.deepEqual(Object.keys(files).sort(),['Credits.txt','Play.html']);
    const path=join(data,'Play.html');
    await writeFile(path,files['Play.html']);
    return pathToFileURL(path).href;
  }
  const probe=createServer();
  await new Promise((resolve,reject)=>probe.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  server=spawn(process.execPath,['tools/showcase.mjs'],{
    env:{...process.env,DND_DATA_DIR:data,DND_PORT:String(port),DND_OFFLINE:'1',DND_PAYMENTS_ENABLED:'0',DND_ENABLE_LEGACY:'0'},
    stdio:['ignore','pipe','pipe'],
  });
  for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>{output=(output+chunk).slice(-4096);});
  return 'http://127.0.0.1:'+port;
}
const progress=label=>{checks.push(label);console.log(label,Math.round((Date.now()-start)/1000)+'s');};
const button=id=>page.locator('[data-focus="'+id+'"]');
const diag=()=>page.evaluate(()=>window.__campaignApp.map.diagnostics());
const mix=()=>page.evaluate(async()=>window.__campaignApp.audioDiagnostics?.()??(await import('/js/campaign/audio.mjs')).soundtrack.diagnostics());
async function shot(name,audit=false){
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:join(dir,name+'.png'),timeout:45000});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflows');
  if(audit)await auditCampaignAccessibility(page,{name,directory:dir});
  progress(name);
}
async function ready(count=3){
  await page.waitForFunction(count=>{
    const info=window.__campaignApp?.map?.diagnostics?.();
    return info?.ready && info.models?.loaded>=count && info.actors.every(a=>a.rigged && !a.moving) &&
      info.lastRenderedVersion===info.snapshotVersion;
  },count,{timeout:60000});
}
try {
  const base=await openGame();
  for(let n=0;!portable && n<=120;n++) {
    if(server.exitCode!==null || n===120)throw new Error('Showcase startup failed '+output);
    try{if((await fetch(base+'/api/campaign-features')).ok)break;}catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const viewport={width:1440,height:900};
  context=await browser.newContext({viewport,locale:'en-US',offline:portable,serviceWorkers:portable?'block':'allow',reducedMotion:reduced?'reduce':'no-preference',
    ...(recording?{recordVideo:{dir,size:viewport}}:{})});
  page=await context.newPage();
  page.setDefaultTimeout(35000);
  page.on('pageerror',error=>messages.push(error.message));
  page.on('console',msg=>{if(msg.type()==='error')messages.push(msg.text().slice(0,240));});
  if(portable) {
    page.on('request',r=>{if(!/^(data|blob):/.test(r.url()) && r.url()!==base)messages.push(r.url().slice(0,150));});
    page.on('websocket',socket=>messages.push(socket.url()));
  }
  await page.goto(base);
  await page.waitForFunction(portable=>(portable || navigator.serviceWorker.controller) && window.__campaignApp?.state.soloAvailable,portable);
  if(portable) {
    assert.equal(await page.locator('[data-focus="sign-in"],[data-focus="create-campaign"],[data-focus="join-campaign"]').count(),0);
    await button('nav-guide').click();
    assert.match(await page.locator('dialog').innerText(),/map/);
    await page.keyboard.press('Escape');
    await button('offline-rules').click();
    assert.match(await page.locator('dialog').innerText(),/SRD 5\.2\.1/);
    await page.keyboard.press('Escape');
  }
  await ready();
  const first=await diag();
  assert.equal(first.renderer,'webgl-three');
  assert.equal((await mix()).state,'silent');
  await shot('welcome',true);
  await button('toggle-sound').click();
  await page.waitForFunction(async()=>(window.__campaignApp.audioDiagnostics?.()??(await import('/js/campaign/audio.mjs')).soundtrack.diagnostics()).loaded===3);
  assert.equal((await mix()).state,'running');
  await button('try-solo').click();
  await page.waitForFunction(()=>window.__campaignApp.state.view?.solo);
  await ready(6);
  await shot('crossing',true);
  await button('zoom-in').click();
  await button('zoom-in').click();
  await shot('campfire');
  await button('zoom-out').click();
  await button('zoom-out').click();
  assert.equal((await diag()).camera.zoom,first.camera.zoom);
  const journey=await createBrowserJourney([page]);
  const act=action=>journey.act(page,action);
  const choose=async id=>{
    const game=await journey.view();
    const member=game.actors.find(a=>a.classId===id);
    if(member.id!==game.me.id)await journey.change(page,()=>button('party-'+member.id).click(),'control '+id);
    assert.equal((await journey.view()).me.id,member.id);
  };
  const move=async(x,y)=>{
    await act({type:'move',x,y});
    const {me}=await journey.view();
    assert.deepEqual(me.position,{x,y});
    await ready();
    const rendered=(await diag()).actors.find(a=>a.id===me.id);
    assert.equal(rendered.renderedPosition.x,x);
    assert.equal(rendered.renderedPosition.y,y);
  };
  const talk=(targetId,choiceId)=>act({type:'interact',targetId,choiceId});
  await button('rotate-left').click();
  const {azimuth}=(await diag()).camera;
  assert.notEqual(azimuth,first.camera.azimuth);
  await choose('cleric');
  await move(5,9);
  assert.equal((await diag()).camera.azimuth,azimuth);
  await button('rotate-right').click();
  await talk('p0-cook','listen-to-tavi');
  assert.ok((await journey.view()).chronicle.at(-1).reply.en);
  await talk('p0-ember','carry-the-ember');
  assert.equal((await diag()).crossing.ember,true);
  await choose('fighter');
  await move(1,4);await move(3,3);
  await button('action-interact').click();
  await page.locator('#action-target').selectOption('p0-keeper');
  await button('use-target-action').click();
  await shot('promise');
  await journey.change(page,()=>button('choice-shared-oil').click(),'oil promise');
  assert.equal((await diag()).crossing.charter,'share');
  await shot('oru');
  await choose('rogue');await move(7,5);
  await talk('p0-watermarks','remember-the-crossing');
  await button('action-interact').click();
  await page.locator('#action-target').selectOption('p0-watermarks');
  await button('use-target-action').click();
  await button('open-check').click();
  await journey.change(page,()=>button('check-old-ferry-marks').click(),'check the old ferry marks');
  await choose('cleric');await move(8,4);
  await choose('fighter');await move(9,5);await move(12,5);
  assert.equal((await journey.view()).phase,'combat');
  await shot('rushes');
  await act({type:'attack',targetId:'p0-rushes:0',weaponId:'javelin',thrown:true});
  await act({type:'endturn'});await act({type:'enemy-turn'});
  assert.equal((await journey.view()).me.classId,'rogue');
  await act({type:'attack',targetId:'p0-rushes:1',weaponId:'shortbow'});
  assert.equal((await journey.view()).phase,'exploration');
  await choose('fighter');await move(17,3);
  assert.equal((await diag()).crossing.ferry,false);
  await talk('p0-lamp','aim-the-lamp');
  await page.waitForFunction(()=>window.__campaignApp.map.diagnostics().crossing.ferryProgress===1,null,{timeout:60000});
  assert.equal((await mix()).arrivals,1);
  assert.equal((await diag()).id,first.id);
  await shot('arrival');
  await button('map-overview').click();await shot('ferry');
  await button('map-overview').click();
  await page.locator('#ui-language').selectOption('zh-CN');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile-zh',true);
  await page.setViewportSize({width:320,height:640});
  await shot('small-zh',true);
  await page.setViewportSize(viewport);
  await page.locator('#ui-language').selectOption('en');
  await move(18,9);await talk('exit');
  assert.equal((await journey.view()).phase,'camp');
  assert.equal((await mix()).arrivals,1);
  await shot('camp',true);
  const download=page.waitForEvent('download');
  await button('download-chronicle').click();
  const stream=await (await download).createReadStream();
  let journal='';for await(const bytes of stream)journal+=bytes.toString();
  const game=await journey.view();
  assert(journal.includes(game.episode.summary.en));
  assert(journal.includes(game.chronicle.find(e=>e.args.targetId==='p0-keeper' && e.reply).reply.en));
  if(portable) {
    assert.equal(await button('create-campaign').count(),0);
    assert.equal(await page.evaluate(()=>window.__campaignApp.state.view.game.canAdvance),false);
    await button('solo-replay').click();
    await page.waitForFunction(()=>window.__campaignApp.state.view.game.phase==='exploration');
  } else {
    // Lose the response *after* the server has restarted the game. The
    // recovery button must read the new state without submitting reset twice.
    const operations=[];
    await page.route('**/api/solo',async route=>{
      const op=route.request().postDataJSON().op;
      operations.push(op);
      if(op==='reset') {
        const response=await route.fetch();
        assert(response.ok());
        return route.fulfill({status:200,contentType:'application/json',body:'{'});
      }
      return route.continue();
    });
    await button('solo-replay').click();
    await button('refresh-party').click();
    await page.waitForFunction(()=>window.__campaignApp.state.view.game.phase==='exploration');
    await page.unroute('**/api/solo');
    assert.deepEqual(operations,['reset','refresh']);
  }
  await ready();
  assert.equal((await diag()).crossing.ferry,false);
  assert.equal((await mix()).arrivals,1);
  if(portable) progress('offline playthrough, one arrival, journal and replay');
  else {
    const keys=await page.evaluate(async()=>{const all=await caches.keys();return (await Promise.all(all.map(async k=>(await (await caches.open(k)).keys()).map(r=>r.url)))).flat();});
    assert(keys.some(k=>k.endsWith('/js/campaign/diorama.mjs')));
    assert(!keys.some(k=>/\/api\/|[?]/.test(k)));
    progress('playthrough, one arrival, journal, replay, cache privacy');
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await button('rotate-left').click();
  const pose=(await diag()).camera;
  const version=await page.evaluate(()=>window.__campaignApp.state.view.campaign.version);
  const world=await journey.view();
  for(const style of ['pixel','tabletop','diorama']) {
    await button('play-menu').click();
    await page.locator('#visual-style').selectOption(style);
    await page.keyboard.press('Escape');
    if(style==='diorama')await ready(6);
    else await page.waitForFunction(v=>window.__campaignApp.map.diagnostics().lastRenderedVersion===v,version);
    assert.deepEqual(await journey.view(),world);
    await shot(style);
  }
  const fresh=await diag();
  assert.notEqual(fresh.id,first.id);
  assert.equal(fresh.camera.azimuth,pose.azimuth);
  await page.waitForTimeout(500);
  assert.equal((await diag()).renderCount,fresh.renderCount,'reduced motion must settle');
  await page.locator('.diorama-canvas canvas').evaluate(canvas=>{
    canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
  });
  await page.waitForFunction(()=>{
    const d=window.__campaignApp.map.diagnostics();
    return d.ready && d.renderer==='svg-three';
  });
  assert.deepEqual(await journey.view(),world);
  assert.equal((await diag()).id,fresh.id);
  assert.equal(await page.locator('.diorama-canvas svg').count(),1);
  assert.equal(await page.locator('.diorama-canvas canvas').count(),0);
  assert.equal(await page.locator('.scene-markers').count(),1);
  await shot('software');
  await act({type:'move',x:world.me.position.x-1,y:world.me.position.y});
  assert.equal((await journey.view()).me.position.x,world.me.position.x-1);
  assert.equal((await mix()).arrivals,1);
  progress('live styles, reduced motion, graphics recovery and keyboard input');
  assert.deepEqual(messages,[]);
  await writeFile(join(dir,'result.json'),JSON.stringify({passed:true,checks,elapsedSeconds:Math.round((Date.now()-start)/1000),first,actions:journey.coverage.actions},null,2));
} catch(e) {
  if(page && !page.isClosed()) {
    console.error('Current view',await diag().catch(()=>null),messages);
    await page.screenshot({path:join(dir,'failure.png'),timeout:12000}).catch(()=>{});
  }
  throw e;
} finally {
  try{await context?.close();await browser?.close();}finally{
    if(server?.exitCode===null) {
      server.kill('SIGTERM');
      await new Promise(resolve=>{const timer=setTimeout(()=>{server.kill('SIGKILL');resolve();},4000);server.once('exit',()=>{clearTimeout(timer);resolve();});});
    }
    await rm(data,{force:true,recursive:true});
  }
}
