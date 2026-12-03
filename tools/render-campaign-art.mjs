// Reproducible visual acceptance sample, independent of account/server state.
// CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/render-campaign-art.mjs
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { CAMPAIGN } from '../server/campaign/content.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const destination = resolve(root, 'assets/campaign/reference-scenes');
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://local').pathname;
    const path = pathname === '/' ? null : resolve(root, '.' + pathname);
    if (path && !path.startsWith(root)) throw Error('outside public');
    response.setHeader('Content-Type', path ? ({ '.mjs': 'text/javascript', '.png': 'image/png' })[extname(path)] || 'text/plain' : 'text/html');
    response.end(path ? await readFile(path) : '<style>html,body{margin:0;background:#131923}canvas{display:block;image-rendering:pixelated}</style><canvas></canvas>');
  } catch { response.statusCode = 404; response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
await mkdir(destination, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {});
const cases = [
  { name: 'camp', scene: 'camp', episode: 'crossing-light' },
  { name: 'characters', scene: 'characters', episode: 'crossing-light' },
  { name: 'encounter', scene: 'encounter', episode: 'crossing-light' },
  { name: 'walking-orchard', scene: 'encounter', episode: 'walking-orchard' },
  { name: 'rain-clockhouse', scene: 'encounter', episode: 'rain-clockhouse' },
  { name: 'sky-seed-vigil', scene: 'encounter', episode: 'sky-seed-vigil' },
  { name: 'creature-lineup', scene: 'creatures', episode: 'crossing-light' },
  ...['crossing-light','walking-orchard','rain-clockhouse','sky-seed-vigil'].map(episode=>({name:'chapter-'+episode,scene:'chapter',episode})),
  {name:'civilian-lineup',scene:'civilians',episode:'crossing-light'},
  {name:'target-cues',scene:'cues',episode:'crossing-light'},
  {name:'reedwake-tactical',scene:'map',episode:'crossing-light',chapter:CAMPAIGN.episodes[0]},
  {name:'tabletop-reedwake',scene:'map',style:'tabletop',episode:'crossing-light',chapter:CAMPAIGN.episodes[0]},
  {name:'tabletop-camp',scene:'tabletop',episode:'crossing-light'},
  {name:'tabletop-characters',scene:'tabletop-characters',episode:'crossing-light'},
];
const evidence = [];
try {
  for (const dpr of [1, 1.25, 2]) {
    const context = await browser.newContext({ viewport: { width: 960, height: 480 }, deviceScaleFactor: dpr });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    for (const sample of cases) {
      const result = await page.evaluate(async ({ sample, dpr }) => {
        const art = await import('/js/campaign-art.mjs'); await art.loadCampaignArt();
        const canvas = document.querySelector('canvas');
        canvas.width = Math.round(960 * dpr); canvas.height = Math.round(480 * dpr);
        canvas.style.width = '960px'; canvas.style.height = '480px';
        const ctx = canvas.getContext('2d');
        if (sample.scene === 'characters') art.drawCharacterScene(ctx, canvas.width, canvas.height, { reducedMotion: true });
        else if(sample.scene==='map') {
          const chapter=sample.chapter,rows=chapter.map;
          const drawTile=sample.style==='tabletop'?art.drawTabletopTile:art.drawTile;
          const drawActor=sample.style==='tabletop'?art.drawTabletopActor:art.drawActor;
          const size=16*Math.max(1,Math.floor(Math.min(canvas.width/(rows[0].length*16),canvas.height/(rows.length*16))));
          ctx.fillStyle='#14232b';ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.save();ctx.translate(Math.round((canvas.width-rows[0].length*size)/2),Math.round((canvas.height-rows.length*size)/2));
          for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)drawTile(ctx,({'#':'wall','.':'floor','~':'water','=':'bridge'})[rows[y][x]],x*size,y*size,size,{episode:chapter.id,reducedMotion:true});
          (sample.style==='tabletop'?art.drawTabletopMapScenery:art.drawMapScenery)(ctx,{episode:chapter.id,rows,tileSize:size});
          for(const npc of chapter.npcs)drawActor(ctx,{kind:'npc',preset:npc.art},npc.position.x*size,npc.position.y*size,size);
          for(const prop of chapter.interactables)drawTile(ctx,prop.art,prop.position.x*size,prop.position.y*size,size,{reducedMotion:true});
          for(const [index,preset]of ['fighter','rogue','cleric'].entries()){const pos=chapter.spawn[index];drawActor(ctx,{preset},pos.x*size,pos.y*size,size);}
          for(const foe of chapter.encounters[0].monsters.slice(0,2))drawActor(ctx,{kind:'monster',preset:foe.definitionId},foe.position.x*size,foe.position.y*size,size);
          drawTile(ctx,'campfire',chapter.camp.position.x*size,chapter.camp.position.y*size,size,{reducedMotion:true});
          drawTile(ctx,'beacon',chapter.exit.position.x*size,chapter.exit.position.y*size,size,{reducedMotion:true});
          const first=chapter.spawn[0];art.drawTargetCue(ctx,{kind:'player',selected:true},first.x*size,first.y*size,size);
          ctx.restore();ctx.imageSmoothingEnabled=false;
        }
        else if(sample.scene==='tabletop') {art.drawTabletopScene(ctx,canvas.width,canvas.height,{episode:sample.episode});ctx.imageSmoothingEnabled=false;}
        else if(sample.scene==='tabletop-characters') {ctx.fillStyle='#e6dfc9';ctx.fillRect(0,0,canvas.width,canvas.height);const size=Math.round(150*dpr),gap=Math.round(32*dpr),left=Math.round((canvas.width-size*3-gap*2)/2);for(const[index,preset]of ['fighter','rogue','cleric'].entries())art.drawTabletopPortrait(ctx,preset,left+index*(size+gap),Math.round((canvas.height-size)/2),size);ctx.imageSmoothingEnabled=false;}
        else if(sample.scene==='chapter') art.drawChapterScene(ctx,canvas.width,canvas.height,{episode:sample.episode,reducedMotion:true});
        else if(sample.scene==='civilians' || sample.scene==='cues') {
          ctx.fillStyle='#192631'; ctx.fillRect(0,0,canvas.width,canvas.height);
          const size=16*Math.floor(5*dpr),gap=Math.round(40*dpr);
          const presets=sample.scene==='civilians'?Object.keys(art.NPC_STYLES):['player','monster','npc','interact'];
          const left=Math.round((canvas.width-size*presets.length-gap*(presets.length-1))/2);
          for(const [index,preset] of presets.entries()) {
            const x=left+index*(size+gap),y=Math.round((canvas.height-size)/2);
            if(sample.scene==='civilians') art.drawActor(ctx,{kind:'npc',preset},x,y,size);
            else { art.drawTile(ctx,'grass',x,y,size); art.drawTargetCue(ctx,{kind:preset,selected:index===1,active:index===0},x,y,size); }
          }
        }
        else if (sample.scene === 'creatures') {
          ctx.fillStyle = '#192631'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          const size = 16 * Math.floor(6 * dpr), gap = Math.round(24 * dpr);
          const left = Math.round((canvas.width - size * 7 - gap * 6) / 2);
          for (const [index, preset] of art.MONSTER_IDS.entries()) art.drawActor(ctx, { kind: 'monster', preset }, left + index * (size + gap), Math.round((canvas.height - size) / 2), size);
        } else art.drawCampScene(ctx, canvas.width, canvas.height, { scene: sample.scene, episode: sample.episode, reducedMotion: true });
        return { name: sample.name, episode: sample.episode, dpr, width: canvas.width, height: canvas.height, smoothing: ctx.imageSmoothingEnabled };
      }, { sample, dpr });
      if (result.smoothing !== false) throw Error('Image smoothing enabled: ' + sample.name);
      evidence.push(result);
      if (dpr === 1) await page.locator('canvas').screenshot({ path: resolve(destination, sample.name + '.png') });
    }
    await context.close();
  }
  for(const size of [192,512]) {
    const context=await browser.newContext({viewport:{width:size,height:size},deviceScaleFactor:1});
    const page=await context.newPage();
    for(const maskable of [false,true]) {
      const svg=await readFile(resolve(root,'assets/campaign/icons',maskable?'source.svg':'favicon.svg'),'utf8');
      await page.setContent('<style>html,body{margin:0}svg{display:block;width:100vw;height:100vh}</style>'+svg);
      await page.locator('svg').screenshot({path:resolve(root,'assets/campaign/icons',(maskable?'maskable-':'icon-')+size+'.png'),omitBackground:true});
    }
    await context.close();
  }
  await writeFile(resolve(destination, 'verification.json'), JSON.stringify({ capturedAt: new Date().toISOString(), renderer: 'Chromium Canvas2D', cases: evidence }, null, 2) + '\n');
  console.log(`Rendered ${cases.length} reference scenes across 3 device pixel ratios; ${evidence.length} checks passed.`);
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
