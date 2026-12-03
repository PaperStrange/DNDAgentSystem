import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ART, SPRITES, ACTOR_STYLES, TILE_IDS, MONSTER_IDS, NPC_STYLES, PROP_IDS, EPISODE_ART, TARGET_COLORS, ICON_PATHS, loadCampaignArt, drawTile, drawActor, drawPortrait, drawCampScene, drawCharacterScene, drawChapterScene, drawLandmark, getEpisodeScenery, drawMapScenery, drawReedwakeScene, drawTargetCue, icon } from '../../public/js/campaign-art.mjs';
import { MONSTER_DEFINITIONS, CAMPAIGN } from '../../server/campaign/content.mjs';
import { CAMPAIGN_SUMMARY } from '../../public/shared/campaign-content.mjs';
import { drawTabletopTile,drawTabletopActor,drawTabletopPortrait,drawTabletopScene,drawTabletopMapScenery } from '../../public/js/campaign-art.mjs';

const root = new URL('../../public/assets/campaign/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('sources.json', root), 'utf8'));

test('licensed creator atlas remains byte-identical and uses the declared native grid', () => {
  const family = manifest.families[0];
  const data = readFileSync(new URL(family.atlas, root));
  assert.equal(createHash('sha256').update(data).digest('hex'), family.atlasSha256);
  assert.equal(data.readUInt32BE(16), 512);
  assert.equal(data.readUInt32BE(20), 512);
  assert.equal(family.nativeGrid, 16);
  assert.equal(family.license, 'CC0-1.0');
  assert.match(readFileSync(new URL('licenses/CC0-1.0.txt', root), 'utf8'), /CC0 1\.0 Universal/);
  assert.equal(manifest.aiGenerated.length, 1);
  const generated = manifest.aiGenerated[0];
  const illustration = readFileSync(new URL(generated.file, root));
  assert.equal(createHash('sha256').update(illustration).digest('hex'), generated.sha256);
  assert.deepEqual([illustration.readUInt32BE(16),illustration.readUInt32BE(20)],generated.dimensions);
});

test('tabletop mode draws independent ink geometry for the same content and leaves game coordinates unchanged',()=>{
  const ctx=context();const paths=[];
  for(const method of ['beginPath','moveTo','lineTo','closePath','fill','stroke','arc','ellipse','clip','strokeRect'])ctx[method]=(...args)=>paths.push([method,...args]);
  const before=JSON.stringify(CAMPAIGN.episodes);
  for(const episode of CAMPAIGN.episodes){
    for(const id of [...TILE_IDS,...PROP_IDS])drawTabletopTile(ctx,id,0,0,32,{episode:episode.id});
    for(const npc of episode.npcs)drawTabletopActor(ctx,{kind:'npc',preset:npc.art},npc.position.x*32,npc.position.y*32,32);
    drawTabletopMapScenery(ctx,{episode:episode.id,rows:episode.map,tileSize:32});
    drawTabletopScene(ctx,640,320,{episode:episode.id,scene:'encounter'});
  }
  for(const preset of Object.keys(ACTOR_STYLES)){drawTabletopActor(ctx,{preset},0,0,32);drawTabletopPortrait(ctx,preset,0,0,128);}
  for(const preset of MONSTER_IDS)drawTabletopActor(ctx,{kind:'monster',preset},0,0,32);
  assert.equal(JSON.stringify(CAMPAIGN.episodes),before);
  assert.equal(ctx.draws.length,0,'The tabletop presentation does not recolor or filter the pixel atlas');
  assert.ok(paths.length>500);
  assert.ok(paths.every(([, ...args])=>args.every(value=>typeof value!=='number'||Number.isFinite(value))));
});

test('game and portrait crops exactly match named creator sprites with animation coverage', () => {
  const tiles = new Map(readFileSync(new URL('0x72/tile-list.txt', root), 'utf8').trim().split('\n').map(line => {
    const [id, ...numbers] = line.trim().split(/\s+/);
    return [id, numbers.map(Number)];
  }));
  for (const [preset, style] of Object.entries(ACTOR_STYLES)) {
    for (let frame = 0; frame < 4; frame++) {
      const [x, y, w, h] = SPRITES[preset];
      assert.deepEqual(tiles.get(style.source + '_idle_anim_f' + frame), [x + frame * w, y, w, h]);
    }
  }
  for (const [name, [x,y,w,h]] of Object.entries(SPRITES)) {
    assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 512 && y + h <= 512, name);
  }
});

function context() {
  const draws = [];
  const fills = [];
  const paints=[];
  return { draws, fills, paints, imageSmoothingEnabled: true, save() {}, restore() {}, translate() {}, scale() {},
    fillRect(...args) { fills.push(args); paints.push([this.fillStyle,...args]); }, drawImage(...args) { draws.push(args); },
    createRadialGradient() { return { addColorStop() {} }; },
  };
}

test('renderer disables smoothing, retains pixel coordinates, and supports every terrain without DOM', async () => {
  class FakeImage { set src(value) { this.url = value; queueMicrotask(() => this.onload()); } }
  const loaded = await loadCampaignArt({ ImageClass: FakeImage });
  assert.equal(loaded.loaded, true);
  assert.equal(loaded.atlas.url, ART.atlas);
  const ctx = context();
  for (const id of [...TILE_IDS,...PROP_IDS]) drawTile(ctx, id, 16, 16, 32, { time: 800 });
  for (const preset of Object.keys(ACTOR_STYLES)) {
    drawActor(ctx, { preset, frame: 3 }, 32, 64, 32);
    drawPortrait(ctx, preset, 0, 0, 128);
  }
  drawActor(ctx, { preset: '__proto__' }, 0, 0, 32);
  drawPortrait(ctx, 'toString', 0, 0, 128);
  drawCampScene(ctx, 960, 480, { time: 0, reducedMotion: true });
  drawCampScene(ctx, 960, 480, { time: 0, scene: 'encounter', reducedMotion: true });
  drawCharacterScene(ctx, 960, 480, { reducedMotion: true });
  assert.equal(ctx.imageSmoothingEnabled, false);
  assert.ok(ctx.draws.length > 15);
  for (const call of ctx.draws) {
    assert.ok(call.slice(1).every(Number.isInteger), 'Atlas destinations and crop coordinates stay on pixel boundaries');
    assert.ok(call[1] >= 0 && call[1] + call[3] <= 512 && call[2] >= 0 && call[2] + call[4] <= 512);
  }
  const stillA = context(), stillB = context();
  drawCampScene(stillA, 640, 320, { reducedMotion: true, time: 0 });
  drawCampScene(stillB, 640, 320, { reducedMotion: true, time: 4000 });
  assert.deepEqual(stillA.draws, stillB.draws);
  assert.deepEqual(stillA.fills, stillB.fills);
});

test('authored Reedwake keeps terrain authoritative and skips misplaced opaque features',()=>{
  const rows=CAMPAIGN.episodes[0].map;
  const before=JSON.stringify(rows);
  const ctx=context(); drawReedwakeScene(ctx,{rows,tileSize:32});
  assert.equal(JSON.stringify(rows),before);
  assert.ok(ctx.paints.some(([color])=>color==='#9d7548'),'The skiff is visible in the real water channel');
  const dry=context(); drawReedwakeScene(dry,{rows:rows.map(row=>row.replaceAll('~','.')),tileSize:32});
  assert.ok(!dry.paints.some(([color])=>color==='#9d7548'),'A changed map cannot leave a skiff on dry ground');
  const open=context(); drawReedwakeScene(open,{rows:rows.map(row=>row.replaceAll('#','.')),tileSize:32});
  assert.ok(!open.paints.some(([color])=>color==='#ad8758'),'A changed map cannot leave the work shelter on a walkable cell');
  assert.ok(ctx.fills.flat().every(Number.isInteger));
});

test('story props and civilian roles resolve to implemented art, and scenery never hides a traversable cell', () => {
  const propIds=new Set([...TILE_IDS,...PROP_IDS]);
  for(const episode of CAMPAIGN.episodes) {
    for(const npc of episode.npcs) assert.ok(Object.hasOwn(NPC_STYLES,npc.art),npc.id);
    for(const prop of episode.interactables) assert.ok(propIds.has(prop.art),prop.id);
    const scenery=getEpisodeScenery(episode.id,episode.map);
    assert.ok(scenery.length>0,episode.id);
    for(const item of scenery) for(let y=item.y;y<item.y+item.h;y++) for(let x=item.x;x<item.x+item.w;x++) assert.equal(episode.map[y][x],'#');
    const ctx=context(); assert.equal(drawMapScenery(ctx,{episode:episode.id,rows:episode.map}),scenery.length);
    assert.deepEqual(getEpisodeScenery(episode.id,episode.map.map(row=>'.'.repeat(row.length))),[]);
  }
  assert.deepEqual(getEpisodeScenery('__proto__',[]),[]);
});

test('target shapes have a contrast keyline and chapter scenes respect reduced motion',()=>{
  const luminance=hex=>{const c=hex.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
  const shapes=new Set();
  for(const [kind,color] of Object.entries(TARGET_COLORS)) {
    if(kind==='shadow') continue;
    assert.ok((luminance(color)+.05)/(luminance(TARGET_COLORS.shadow)+.05)>7,kind);
    if(kind==='selected') continue;
    const ctx=context(); drawTargetCue(ctx,{kind,selected:true},0,0,32); shapes.add(JSON.stringify(ctx.fills));
  }
  assert.equal(shapes.size,4);
  for(const episode of Object.keys(EPISODE_ART)) {
    const first=context(),later=context();
    drawChapterScene(first,640,320,{episode,time:0,reducedMotion:true});
    drawChapterScene(later,640,320,{episode,time:7000,reducedMotion:true});
    assert.deepEqual(first.draws,later.draws); assert.deepEqual(first.fills,later.fills);
  }
});

test('every original creature and chapter has distinct implemented art coverage', () => {
  assert.deepEqual([...MONSTER_IDS].sort(),Object.keys(MONSTER_DEFINITIONS).sort());
  assert.deepEqual(Object.keys(EPISODE_ART).sort(),CAMPAIGN_SUMMARY.episodes.map(episode=>episode.id).sort());
  const silhouettes = new Set();
  for (const preset of MONSTER_IDS) {
    const ctx = context(); drawActor(ctx,{kind:'monster',preset},0,0,32);
    assert.equal(ctx.draws.length,0,'Original creatures cannot silently fall back to generic source sprites');
    assert.ok(ctx.fills.length > 10);
    silhouettes.add(JSON.stringify(ctx.fills));
  }
  assert.equal(silhouettes.size,MONSTER_IDS.length);
  for (const episode of Object.keys(EPISODE_ART)) {
    const ctx = context();
    drawLandmark(ctx,EPISODE_ART[episode].landmark,0,0,64);
    drawCampScene(ctx,640,320,{episode,scene:'encounter',reducedMotion:true});
    assert.ok(ctx.fills.length > 100);
    assert.ok(ctx.fills.flat().every(Number.isInteger));
  }
});

test('icons use one fixed SVG family and never interpolate caller-supplied markup', () => {
  for (const name of Object.keys(ICON_PATHS)) {
    const svg = icon(name);
    assert.match(svg, /viewBox="0 0 24 24"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.doesNotMatch(svg, /<script|onload|foreignObject|<image/);
  }
  assert.equal(icon('<script>alert(1)</script>'), icon('lantern'));
  assert.equal(icon('__proto__'), icon('lantern'));
});
