// Inspect the live painter against a real engine snapshot, without an account.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright';
import { createCampaignGame, snapshotGame, applyAction } from '../server/campaign/engine.mjs';

const publicRoot = resolve('public'), destination = resolve('test-results/storybook');
const server = createServer(async (request,response) => {
  const pathname = new URL(request.url,'http://local').pathname;
  const file = resolve(publicRoot,'.'+pathname);
  if (!file.startsWith(publicRoot+'/') && pathname !== '/') { response.writeHead(403).end(); return; }
  try { response.setHeader('Content-Type',pathname==='/'?'text/html':extname(file)==='.mjs'?'text/javascript':'text/plain'); response.end(pathname==='/'?'<style>body{margin:0;background:#1f3436}canvas{display:block}</style><canvas></canvas>':await readFile(file)); }
  catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
await mkdir(destination,{recursive:true});
const members=['fighter','rogue','cleric'].map((presetId,index)=>({id:'art-'+index,name:presetId,presetId}));
const game=createCampaignGame({campaignId:'art-study',members,seed:421});
const moved=applyAction(game,'art-0',{type:'move',x:3,y:9});
if(!moved.ok)throw new Error('Snapshot movement fixture failed');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium'});
const evidence=[];
try {
 for(const dpr of [1,1.25,2]){
  const context=await browser.newContext({viewport:{width:1008,height:624},deviceScaleFactor:dpr});
  const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  for(const [name,state] of [['reedwake',game],['reedwake-moved',moved.game]]){
   const result=await page.evaluate(async({snapshot,dpr})=>{
    const art=await import('/js/campaign/storybook.mjs');const c=document.querySelector('canvas');c.width=Math.round(1008*dpr);c.height=Math.round(624*dpr);c.style.width='1008px';c.style.height='624px';const ctx=c.getContext('2d'),size=48*dpr;
    const start=performance.now();
    const paint=()=>{
     const rows=snapshot.map.rows;
     for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)art.drawStorybookTile(ctx,({'#':'wall','.':'grass','~':'water','=':'bridge'})[rows[y][x]],x*size,y*size,size,{episode:snapshot.episode.id,reducedMotion:true});
     art.drawStorybookMapScenery(ctx,{game:snapshot,rows,tileSize:size,episode:snapshot.episode.id});
     for(const target of snapshot.interactables)art.drawStorybookTile(ctx,target.art,target.position.x*size,target.position.y*size,size,{reducedMotion:true});
     art.drawStorybookTile(ctx,'campfire',snapshot.map.camp.x*size,snapshot.map.camp.y*size,size,{reducedMotion:true});
     art.drawStorybookTile(ctx,'beacon',snapshot.map.exit.x*size,snapshot.map.exit.y*size,size,{reducedMotion:true});
     for(const actor of [...snapshot.npcs.map(actor=>({...actor,kind:'npc'})),...snapshot.actors].sort((a,b)=>a.position.y-b.position.y))art.drawStorybookActor(ctx,{kind:actor.kind,preset:actor.art||actor.classId||actor.definitionId,dead:actor.dead},actor.position.x*size,actor.position.y*size,size);
    };
    paint();const firstPaintMs=performance.now()-start;const warmed=performance.now();for(let i=0;i<5;i++)paint();const warmedPaintMs=(performance.now()-warmed)/5;
    return {width:c.width,height:c.height,firstPaintMs,warmedPaintMs,player:snapshot.me.position};
   },{snapshot:snapshotGame(state,'art-0'),dpr});
   if(dpr===1)await page.locator('canvas').screenshot({path:resolve(destination,name+'.png')});
   evidence.push({name,dpr,...result});
  }
  if(errors.length)throw new Error(errors.join('\n'));
  await context.close();
 }
 await writeFile(resolve(destination,'verification.json'),JSON.stringify({kind:'actual-engine-snapshot-render',evidence,humanArtApproval:'pending'},null,2)+'\n');
 console.log(JSON.stringify(evidence,null,2));
}finally{await browser.close();server.close();}
