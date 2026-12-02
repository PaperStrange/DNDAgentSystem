// Lantern Road art: unchanged CC0 DungeonTileset II pixels on their native grid,
// with a small authored outdoor vocabulary. Provenance: /assets/campaign/sources.json.
export const ART = Object.freeze({
  atlas: '/assets/campaign/0x72/atlas.png',
  keyArt: '/assets/campaign/lantern-road-key-art.png',
  grid: 16,
  sources: '/assets/campaign/sources.json',
  credit: 'DungeonTileset II by 0x72 · CC0',
  source: 'https://0x72.itch.io/dungeontileset-ii',
});
export const PALETTE = Object.freeze({
  ink: '#131923', night: '#192631', shadow: '#0e1820', stone: '#45505b', stoneLight: '#6a7376',
  earth: '#67564b', earthLight: '#80705c', grass: '#354c43', grassLight: '#4b6653',
  wood: '#624b39', woodLight: '#9a7650', amber: '#f0bc62', flame: '#ef843c', cream: '#fff0c9',
  water: '#263d51', waterLight: '#436b7b', moss: '#72816a', red: '#b8695c', blue: '#87b6c4',
});
// Coordinates are copied from the creator's tile_list_v1.7, not inferred by slicing.
export const SPRITES = Object.freeze({
  floor: [16, 64, 16, 16], floor2: [32, 64, 16, 16], floor3: [48, 64, 16, 16],
  wall: [32, 16, 16, 16], wallTop: [32, 0, 16, 16], stairs: [80, 192, 16, 16],
  chest: [304, 416, 16, 16], chestOpen: [336, 416, 16, 16], column: [80, 80, 16, 48],
  banner: [32, 48, 16, 16], door: [32, 240, 32, 32], doorOpen: [80, 240, 32, 32],
  fighter: [128, 68, 16, 28], rogue: [368, 345, 16, 23], cleric: [128, 100, 16, 28],
  sentry: [368, 177, 16, 23], raider: [368, 153, 16, 23], skeleton: [368, 88, 16, 16],
  guardian: [16, 332, 32, 36], ooze: [432, 376, 16, 16],
});
export const ACTOR_STYLES = Object.freeze({
  fighter: { source: 'knight_f', color: '#c88966', icon: 'sword' },
  rogue: { source: 'doc', color: '#82b7b1', icon: 'bow' },
  cleric: { source: 'knight_m', color: '#edc77e', icon: 'spark' },
});
export const TILE_IDS = Object.freeze(['wall', 'grass', 'floor', 'water', 'bridge', 'tree', 'door', 'stairs', 'crate', 'chest', 'lantern', 'campfire', 'ruins', 'beacon', 'tent', 'rubble', 'orchard', 'clock', 'seed', 'reeds', 'waypost']);
export const MONSTER_IDS = Object.freeze(['wickling', 'bramble_knot', 'amber_beetle', 'brass_measure', 'rain_mote', 'gale_ribbon', 'spindle_sentinel']);
export const EPISODE_ART = Object.freeze({
  'crossing-light': { landmark: 'ferry', accent: '#f0bc62', focalPoint: '7% 65%' },
  'walking-orchard': { landmark: 'orchard', accent: '#b6bd76', focalPoint: '38% 65%' },
  'rain-clockhouse': { landmark: 'clockhouse', accent: '#87b6c4', focalPoint: '73% 55%' },
  'sky-seed-vigil': { landmark: 'vigil', accent: '#dfc692', focalPoint: '100% 35%' },
});

let atlas = null;
let loading = null;
export function loadCampaignArt({ ImageClass = globalThis.Image } = {}) {
  if (atlas) return Promise.resolve({ loaded: true, atlas });
  if (loading) return loading;
  if (!ImageClass) return Promise.resolve({ loaded: false, atlas: null });
  loading = new Promise((resolve, reject) => {
    const image = new ImageClass();
    image.onload = () => { atlas = image; resolve({ loaded: true, atlas }); };
    image.onerror = () => { loading = null; reject(new Error('Campaign atlas could not load')); };
    image.src = ART.atlas;
  });
  return loading;
}

const rect = (ctx, color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
const hash = (x, y) => ((Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)) >>> 0);

function sprite(ctx, name, x, y, width, frame = 0) {
  const source = Object.hasOwn(SPRITES, name) ? SPRITES[name] : null;
  if (!source || !atlas || !Number.isFinite(width) || width <= 0) return false;
  const [sx, sy, sw, sh] = source;
  ctx.imageSmoothingEnabled = false;
  const offset = frame ? (Math.abs(Math.floor(frame)) % 4) * sw : 0;
  ctx.drawImage(atlas, sx + offset, sy, sw, sh, Math.round(x), Math.round(y), Math.round(width), Math.round(width * sh / sw));
  return true;
}

function pixelTile(ctx, id, x, y, size, time = 0) {
  const p = (color, px, py, pw, ph) => rect(ctx, color, x + px * size / 16, y + py * size / 16, pw * size / 16, ph * size / 16);
  const variant = hash(Math.round(x / size), Math.round(y / size));
  switch (id) {
    case 'grass':
      p(PALETTE.grass, 0, 0, 16, 16);
      for (let i = 0; i < 4; i++) p(i % 2 ? PALETTE.grassLight : '#2d433b', (variant >>> (i * 4)) % 15, (variant >>> (i * 5)) % 15, 1, 2);
      break;
    case 'meadow':
      pixelTile(ctx,'grass',x,y,size,time);
      if (variant % 3 === 0) { p('#5c6150',2,3,10,10); p('#6a6b54',3,5,10,6); p('#78806a',5,4,3,1); p('#475b49',2,13,11,2); }
      if (variant % 7 === 0) { p('#d8bd73',11,5,1,1); p('#8d9a67',11,6,1,2); }
      break;
    case 'highland':
      p('#515e5c',0,0,16,16); p('#66736e',2,4,9,6); p('#7b8375',3,4,5,1); p('#424f51',1,14,14,2);
      p('#92a181',variant%13,7,2,1); p('#71826a',11,10,3,2);
      break;
    case 'water':
      p(PALETTE.water, 0, 0, 16, 16);
      p(PALETTE.waterLight, 2 + ((variant + Math.floor(time / 900)) % 4), 4, 6, 1);
      p('#324e60', 7, 10, 7, 1); p('#1b3042', 0, 14, 16, 2);
      break;
    case 'bridge':
      pixelTile(ctx, 'water', x, y, size, time);
      p(PALETTE.wood, 0, 1, 16, 14);
      for (let i = 1; i < 15; i += 3) { p(PALETTE.woodLight, 0, i, 16, 1); p('#41362e', 0, i + 2, 16, 1); }
      p('#b3976c', 1, 0, 1, 16); p('#b3976c', 14, 0, 1, 16);
      break;
    case 'tree':
      pixelTile(ctx, 'grass', x, y, size, time);
      p(PALETTE.wood, 7, 8, 3, 8); p(PALETTE.woodLight, 7, 9, 1, 7);
      p('#213d35', 2, 5, 12, 8); p('#2c5140', 1, 4, 14, 5);
      p('#3e624a', 3, 1, 10, 8); p('#486d51', 5, 0, 6, 5);
      p('#5c7a56', 4, 3, 3, 2); p('#5c7a56', 8, 1, 2, 1);
      break;
    case 'crate':
      p('#392e28', 1, 3, 14, 12); p('#75543c', 1, 1, 14, 12);
      p('#ac8353', 2, 2, 12, 2); p('#4b382b', 4, 4, 1, 8); p('#4b382b', 10, 4, 1, 8);
      p('#c09664', 2, 10, 12, 2); p('#c09664', 2, 2, 2, 10); p('#c09664', 12, 2, 2, 10);
      break;
    case 'lantern':
      p('#413e38', 7, 1, 2, 14); p('#74694f', 6, 14, 4, 2);
      p('#262b2c', 4, 2, 7, 7); p('#a18654', 4, 3, 7, 1);
      p(PALETTE.amber, 5, 4, 5, 4); p(PALETTE.cream, 6, 4, 2, 3);
      p('#a18654', 4, 8, 7, 1);
      break;
    case 'campfire': {
      const flicker = Math.floor(time / 230) % 2;
      p('#333b3d', 2, 12, 12, 3); p('#66716d', 2, 12, 3, 2); p('#66716d', 12, 12, 2, 2);
      p(PALETTE.woodLight, 4, 11, 9, 2); p('#4c3b2e', 6, 10, 2, 5);
      p('#ac4c2f', 5, 7, 7, 6); p(PALETTE.flame, 4, 8, 8, 4);
      p(PALETTE.flame, 7, 2 + flicker, 3, 8); p(PALETTE.amber, 6, 5 + flicker, 4, 7);
      p(PALETTE.cream, 7, 8, 2, 4); p(PALETTE.amber, 4, 4 - flicker, 1, 2);
      break;
    }
    case 'beacon':
      p('#394550', 4, 12, 9, 4); p('#5d6870', 5, 7, 7, 7); p('#80908f', 6, 6, 5, 2);
      p('#94c3c6', 7, 2, 3, 6); p('#d7e8d8', 8, 1, 1, 6); p('#436d7e', 6, 7, 5, 1);
      break;
    case 'tent':
      for (let row = 0; row < 12; row++) p(row < 7 ? '#6b6652' : '#8c7756', 8 - Math.floor(row / 2), 2 + row, 1 + Math.floor(row / 2) * 2, 1);
      for (let row = 0; row < 9; row++) p('#303a3b', 8 - Math.floor(row / 3), 5 + row, 1 + Math.floor(row / 3) * 2, 1);
      p('#c4a271', 7, 2, 1, 12); p('#c4a271', 2, 13, 12, 1);
      break;
    case 'rubble':
      pixelTile(ctx, 'floor', x, y, size, time);
      p('#6d7372', 2, 8, 5, 4); p('#474c50', 2, 11, 5, 2);
      p('#7c827b', 10, 3, 4, 3); p('#333f46', 10, 6, 4, 1);
      break;
    case 'orchard':
      pixelTile(ctx, 'tree', x, y, size, time);
      for (const [ax,ay] of [[4,4],[9,2],[11,7],[6,8]]) { p('#bd7845', ax, ay, 2, 2); p(PALETTE.amber, ax, ay, 1, 1); }
      p('#a2875d', 3, 14, 11, 1); p('#5d4937', 1, 15, 14, 1);
      break;
    case 'clock':
      p('#2d3840', 2, 2, 12, 12); p('#af8655', 3, 1, 10, 14); p('#af8655', 1, 3, 14, 10);
      p('#e8d5a1', 3, 3, 10, 10); p('#fff0c9', 4, 4, 8, 8);
      p('#6b583e', 7, 3, 1, 2); p('#6b583e', 7, 11, 1, 2); p('#6b583e', 3, 7, 2, 1); p('#6b583e', 11, 7, 2, 1);
      p('#49535a', 7, 6, 1, 3); p('#49535a', 8, 5, 2, 1);
      break;
    case 'seed':
      p('#796a4f', 2, 13, 12, 2); p('#b79c63', 4, 11, 8, 2); p('#b79c63', 3, 7, 2, 5); p('#b79c63', 11, 7, 2, 5);
      p('#e6bb6a', 6, 6, 4, 5); p('#fff0c9', 7, 5, 2, 4);
      p('#cad8b5', 7, 1, 1, 5); p('#cad8b5', 5, 2, 5, 1); p('#cad8b5', 4, 1, 1, 1); p('#cad8b5', 10, 1, 1, 1);
      break;
    case 'reeds':
      for (const [rx,ry] of [[2,4],[5,8],[8,2],[12,6]]) { p('#66837a', rx, ry, 1, 16-ry); p('#415d57', rx-1, ry+3, 1, 5); p('#ae9c73', rx, ry, 1, 3); }
      break;
    case 'waypost':
      p('#514637', 7, 2, 2, 14); p('#aa885e', 8, 2, 1, 14);
      p('#bba275', 2, 4, 11, 3); p('#bba275', 4, 9, 11, 3); p('#665743', 3, 6, 9, 1); p('#665743', 5, 11, 9, 1);
      p('#e9c980', 10, 4, 2, 2); p('#e9c980', 5, 9, 2, 2);
      break;
    default:
      p(PALETTE.earth, 0, 0, 16, 16);
      p(PALETTE.earthLight, variant % 11, (variant >>> 4) % 14, 3, 1);
      p('#514a43', 1, 15, 15, 1);
  }
}

export function drawTile(ctx, id, x, y, size = 32, { time = 0, reducedMotion = false, episode = '' } = {}) {
  if (![x, y, size].every(Number.isFinite) || size <= 0) return;
  ctx.imageSmoothingEnabled = false;
  const t = reducedMotion ? 0 : time;
  // Outdoor episodes retain their original civic/landscape identity in play.
  if (episode && episode !== 'rain-clockhouse' && id === 'floor') { pixelTile(ctx, episode === 'sky-seed-vigil' ? 'highland' : 'meadow', x, y, size, t); return; }
  if (episode && episode !== 'rain-clockhouse' && id === 'wall') {
    pixelTile(ctx, episode === 'walking-orchard' ? 'orchard' : episode === 'sky-seed-vigil' ? 'rubble' : 'tree', x, y, size, t); return;
  }
  if (id === 'floor' && sprite(ctx, ['floor', 'floor2', 'floor3'][hash(x, y) % 3], x, y, size)) return;
  if (id === 'wall' && sprite(ctx, 'wall', x, y, size)) return;
  if (id === 'stairs' && sprite(ctx, 'stairs', x, y, size)) return;
  if (id === 'chest' && sprite(ctx, 'chest', x, y, size)) return;
  if (id === 'door' && sprite(ctx, 'door', x, y, size)) return;
  if (id === 'ruins') {
    drawTile(ctx, 'floor', x, y, size);
    if (atlas) { const w = 16 * Math.max(1, Math.floor(size / 16)); sprite(ctx, 'column', x, y + size - w * 3, w); return; }
    pixelTile(ctx, 'rubble', x, y, size); return;
  }
  pixelTile(ctx, id, x, y, size, t);
}

// Original adventure creatures. Each silhouette is authored on a 16×16 grid;
// these are not relabeled goblins, extracted SRD art, or generated atlas cells.
function creature(ctx, id, x, y, scale, frame) {
  const p = (c, px, py, w, h) => rect(ctx, c, x+px*scale, y+py*scale, w*scale, h*scale);
  const dark = '#182a2c', wood = '#8e7650', gold = '#d7a851', blue = '#8bc0cb';
  const step = Math.abs(Math.floor(frame)) % 2;
  if (id === 'wickling') {
    p(dark,4,6,9,8); p('#526b4e',3,8,2,6); p('#748a58',6,6,2,9); p('#748a58',10,7,2,8);
    p('#b05c35',6,3,5,6); p('#eaa149',5,4,6,4); p('#fff0b0',7,1+step,2,6);
    p('#fff0b0',5,9,2,1); p('#fff0b0',10,9,2,1); p('#344c39',3,14,3,2); p('#344c39',10,14,3,2);
  } else if (id === 'bramble_knot') {
    p('#4c4a37',4,3,8,10); p(wood,3,5,10,2); p(wood,6,2,2,12); p('#7a8852',3,4,2,6); p('#7a8852',10,7,2,5);
    p('#b8b574',2,2,2,2); p('#b8b574',12,4,2,2); p('#b8b574',4,11,2,2); p(dark,6,7,5,3);
    p('#e9d190',6,7,1,1); p('#e9d190',10,7,1,1); p(wood,2,12+step,3,2); p(wood,11,13-step,3,2);
  } else if (id === 'amber_beetle') {
    for (const row of [7,10,13]) { p('#815b36',1,row,3,1); p('#815b36',12,row,3,1); }
    p(dark,5,2,6,3); p('#9b5c31',3,5,10,9); p('#d69a40',4,4,8,10); p('#f2c16b',5,5,2,6); p('#855b35',8,4,1,10);
    p('#ecdaa1',5,3,1,1); p('#ecdaa1',10,3,1,1); p('#855b35',4,1,1,3); p('#855b35',11,1,1,3);
  } else if (id === 'brass_measure') {
    p('#5b5b4a',4,5,8,7); p(gold,5,4,6,7); p('#ead394',6,5,4,4); p('#506676',7,6,1,3);
    p(gold,1,7+step,4,2); p(gold,11,7-step,4,2); p('#efd39a',0,6+step,2,3); p('#efd39a',14,6-step,2,3);
    p('#b38b50',7,0,2,5); p('#f1d99d',5,1,6,1); p('#77705a',5,11,2,3); p('#77705a',10,11,2,3); p(gold,3,14,4,2); p(gold,10,14,4,2);
  } else if (id === 'rain_mote') {
    p('#42687c',2,5,12,6); p('#6d9cab',4,3,8,7); p(blue,5,2+step,5,4); p('#b8d9db',5,4,3,2);
    p('#213d51',5,7,6,2); p('#e4efdb',5,7,1,1); p('#e4efdb',10,7,1,1);
    for (const [dx,dy] of [[3,12],[7,13],[12,11]]) { p(blue,dx,dy,1,2); p('#476f88',dx-1,dy+2,2,1); }
  } else if (id === 'gale_ribbon') {
    p('#91b5b6',2,3+step,8,2); p('#c8dbcc',4,5,8,2); p('#709caa',10,7,4,2); p('#c8dbcc',6,9,8,2);
    p('#91b5b6',3,11,6,2); p('#476f83',2,13,4,1); p('#e8d7a3',5,4,2,1); p('#e8d7a3',10,8,2,1);
    p('#c4cebc',1,1,3,1); p('#c4cebc',13,13,2,1);
  } else {
    p('#504937',4,3,8,11); p(wood,6,1,4,14); p('#ceb679',7,2,1,12);
    p('#a48e5c',1,5+step,14,2); p('#dacb91',2,3+step,3,5); p('#dacb91',11,3-step,3,5);
    p('#314b4a',5,6,6,4); p('#ecd095',6,7,1,1); p('#ecd095',9,7,1,1);
    p('#8c7650',3,13,3,3); p('#8c7650',10,13,3,3); p('#ccad74',1,15,5,1); p('#ccad74',10,15,5,1);
  }
}

export function drawActor(ctx, { kind = 'player', preset = 'fighter', frame = 0, facing = 1, dead = false } = {}, x, y, size = 32) {
  if (![x, y, size].every(Number.isFinite) || size <= 0) return;
  ctx.imageSmoothingEnabled = false;
  if (kind === 'monster' && MONSTER_IDS.includes(preset)) {
    const scale = Math.max(1, Math.floor(size / 16));
    ctx.save(); ctx.globalAlpha = dead ? .45 : 1;
    rect(ctx, '#10192188', x+size*.15, y+size*.85, size*.7, Math.max(2,size/8));
    creature(ctx, preset, Math.round(x+(size-16*scale)/2), Math.round(y+size-16*scale), scale, frame);
    ctx.restore(); return;
  }
  const name = kind === 'player' || kind === 'npc' ? (Object.hasOwn(ACTOR_STYLES, preset) ? preset : 'fighter')
    : (Object.hasOwn(SPRITES, preset) && !Object.hasOwn(ACTOR_STYLES, preset) ? preset : 'sentry');
  const bounds = SPRITES[name];
  const scale = Math.max(1, Math.floor(size / 16));
  const w = bounds[2] * scale, h = bounds[3] * scale;
  const dx = Math.round(x + (size - w) / 2), dy = Math.round(y + size - h);
  ctx.save();
  ctx.globalAlpha = dead ? 0.45 : 1;
  rect(ctx, '#10192188', x + size * .2, y + size * .8, size * .6, Math.max(2, size / 8));
  if (facing < 0) { ctx.translate(dx + w, 0); ctx.scale(-1, 1); }
  const drawn = sprite(ctx, name, facing < 0 ? 0 : dx, dy, w, frame);
  if (!drawn) {
    const color = ACTOR_STYLES[preset]?.color || PALETTE.red;
    rect(ctx, color, x + size / 4, y + size / 4, size / 2, size * 3 / 4);
    rect(ctx, '#e3c49d', x + size * 3 / 8, y + size / 8, size / 4, size / 4);
  }
  ctx.restore();
}

export function drawPortrait(ctx, preset, x, y, size = 128) {
  if (!Object.hasOwn(ACTOR_STYLES, preset)) preset = 'fighter';
  const color = ACTOR_STYLES[preset]?.color || PALETTE.amber;
  rect(ctx, PALETTE.night, x, y, size, size);
  rect(ctx, '#263641', x + 4, y + 4, size - 8, size - 8);
  rect(ctx, PALETTE.ink, x + 6, y + 6, size - 12, size - 12);
  rect(ctx, color, x + size / 3, y + size - 9, size / 3, 2);
  const native = SPRITES[preset] || SPRITES.fighter;
  const scale = Math.max(1, Math.floor((size - 8) / native[3]));
  const width = native[2] * scale;
  const height = native[3] * scale;
  const px = x + (size - width) / 2, py = y + (size - height) / 2;
  if (!sprite(ctx, preset, px, py, width)) drawActor(ctx, { preset }, x + size / 3, y + size / 3, size / 3);
}

function light(ctx, x, y, radius, color, strength = .5) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, color); glow.addColorStop(1, 'transparent');
  ctx.save(); ctx.globalAlpha = strength; ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = glow; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2); ctx.restore();
}

// Original 64×64 civic landmarks shared by the camp, episode illustrations, and
// tactical decoration layer. Callers place them on reserved scenery cells.
export function drawLandmark(ctx, id, x, y, size = 64) {
  const scale = Math.max(1, Math.floor(size / 64));
  const p = (c, px, py, w, h) => rect(ctx, c, x+px*scale, y+py*scale, w*scale, h*scale);
  const tile = (name, px, py, s=16) => drawTile(ctx,name,x+px*scale,y+py*scale,s*scale,{reducedMotion:true});
  if (id === 'orchard') {
    for (const [px,py] of [[3,35],[28,39],[16,51]]) { p('#405d55',px,py,29,8); p('#ae8a55',px+1,py+1,27,2); p('#624e37',px+2,py+6,25,2); }
    tile('orchard',2,9,32); tile('orchard',28,13,32); tile('orchard',17,31,24);
    p('#bca279',0,44,4,1); p('#bca279',55,48,9,1); p('#9b7950',11,45,1,13); p('#9b7950',20,45,1,11); p('#9b7950',40,49,1,11);
  } else if (id === 'clockhouse') {
    p('#233540',7,54,49,5); p('#46545c',12,19,39,36); p('#63716f',14,20,35,3);
    for (let row=0;row<4;row++) for(let col=0;col<5;col++) p('#50636a',15+col*7+(row%2)*2,27+row*7,5,1);
    p('#6d5743',10,16,43,5); p('#b1824f',14,12,35,5); p('#d0a365',19,8,25,5); p('#e1bc7b',25,5,13,4);
    tile('clock',24,21,16);
    p('#293b45',26,42,12,13); p('#b99d6a',28,43,8,11); p('#f4d389',29,44,6,9); p('#816442',31,43,1,12);
    p('#b48a54',49,24,10,2); p('#b48a54',57,24,2,17); p('#3d6174',52,40,12,14); p('#80b5c0',53,42,10,10); p('#c7dfd2',54,44,2,6); p('#ead69b',52,40,12,2);
    p('#456876',15,40,8,10); p('#b2d3d3',16,41,1,7); p('#d8b274',15,39,8,2);
    p('#395849',11,31,4,14); p('#769166',11,32,2,5); p('#769166',13,40,2,4);
  } else if (id === 'vigil') {
    p('#344551',2,51,60,13); p('#627173',5,49,54,4); p('#7d8a81',13,45,38,4); p('#a3a98e',23,42,20,3);
    p('#826b4a',10,7,2,39); p('#bba06d',11,7,1,39); p('#826b4a',52,4,2,42); p('#bba06d',53,4,1,42);
    p('#b9a873',12,8,40,2); p('#b9a873',15,10,10,2); p('#948861',18,12,7,2); p('#b9a873',42,10,10,3); p('#948861',46,13,6,3);
    tile('seed',24,24,24); p('#93b1ac',4,20,11,2); p('#c2d0b8',7,22,8,2); p('#93b1ac',46,24,14,2); p('#c2d0b8',49,26,10,2);
    for (const [px,py] of [[20,8],[33,1],[43,16],[58,7]]) { p('#f4e0a5',px,py,1,3); p('#d4dbbe',px-1,py,3,1); }
  } else {
    // Ferry landing with a mirrored crossing lamp, rope rail, and tied skiff.
    for(let row=0;row<4;row++) { p('#6c563d',3,33+row*3,52,3); p('#a48a5b',4,33+row*3,50,1); }
    p('#514631',7,42,3,14); p('#8e7750',8,43,1,12); p('#514631',47,42,3,14); p('#8e7750',48,43,1,12);
    p('#857148',8,13,3,25); p('#c0a477',9,13,1,24); p('#857148',47,13,3,25); p('#c0a477',48,13,1,24);
    p('#b2a071',10,17,39,1); p('#b2a071',12,18,33,1);
    tile('lantern',1,8,24); p('#c2d6c6',14,12,8,2); p('#7d9d9e',20,13,3,5);
    p('#362e29',18,50,29,8); p('#785438',20,51,25,8); p('#b68d57',18,50,29,2); p('#b68d57',22,54,21,1); p('#d0ad6f',26,48,2,11);
    p('#b7a985',43,44,1,7); p('#b7a985',44,44,5,1);
  }
}

// Reference composition and live camp illustration. All geometry is authored on
// a 320×160 native pixel stage, then nearest-neighbor enlarged by the caller.
export function drawCampScene(ctx, width, height, { time = 0, reducedMotion = false, scene = 'camp', episode = 'crossing-light' } = {}) {
  const scale = Math.max(1, Math.floor(Math.min(width / 320, height / 160)));
  const sx = Math.round((width - 320 * scale) / 2), sy = Math.round((height - 160 * scale) / 2);
  ctx.imageSmoothingEnabled = false; ctx.save();
  rect(ctx, PALETTE.ink, 0, 0, width, height);
  ctx.translate(sx, sy); ctx.scale(scale, scale);
  const t = reducedMotion ? 0 : time;
  rect(ctx, '#172634', 0, 0, 320, 160);
  for (let i = 0; i < 24; i++) rect(ctx, i % 3 ? '#60737c' : '#b1b8a4', (i * 47 + 17) % 320, (i * 19 + 5) % 58, 1, 1);
  rect(ctx, '#a8b7ab', 247, 15, 11, 11); rect(ctx, '#172634', 252, 12, 9, 10);
  for (let x = 0; x < 320; x += 8) {
    const peak = 45 + (hash(x, 8) % 25);
    rect(ctx, '#223441', x, peak, 8, 70 - peak);
    rect(ctx, '#29433e', x, 63 + (hash(x, 11) % 15), 8, 20);
  }
  for (let row = 5; row < 10; row++) for (let col = 0; col < 20; col++) drawTile(ctx, 'grass', col * 16, row * 16, 16);
  for (let row = 5; row < 10; row++) for (let col = 7; col < 13; col++) drawTile(ctx, 'floor', col * 16, row * 16, 16, { episode });
  for (const [x,y] of [[12,68],[34,82],[56,67],[291,91]]) drawTile(ctx, 'tree', x, y, 32);
  const episodeStyle = EPISODE_ART[episode] || EPISODE_ART['crossing-light'];
  for (let row=6;row<10;row++) for(let col=13;col<20;col++) drawTile(ctx, episode === 'sky-seed-vigil' ? 'rubble' : 'water', col*16,row*16,16,{time:t});
  drawLandmark(ctx, episodeStyle.landmark, 225, 57, 64);
  light(ctx, 252, 94, 40, episodeStyle.accent, .3);
  drawTile(ctx,'reeds',212,130,16); drawTile(ctx,'reeds',290,137,16); drawTile(ctx,'waypost',96,81,16);
  // An answering lantern across the water makes the shared-light story visible.
  rect(ctx,'#cbb779',209,72,1,3); rect(ctx,PALETTE.amber,208,70,3,3);
  light(ctx,209,72,18,PALETTE.amber,.24);
  if (scene === 'encounter') {
    for (let col = 2; col < 18; col++) drawTile(ctx, 'floor', col * 16, 112, 16);
    drawActor(ctx, { preset: 'fighter', frame: Math.floor(t / 300) }, 94, 113, 20);
    drawActor(ctx, { preset: 'rogue', frame: Math.floor(t / 300) }, 68, 126, 20);
    drawActor(ctx, { preset: 'cleric', frame: Math.floor(t / 300) }, 110, 135, 20);
    const foes = episode === 'walking-orchard' ? ['bramble_knot','amber_beetle'] : episode === 'rain-clockhouse' ? ['brass_measure','rain_mote'] : episode === 'sky-seed-vigil' ? ['gale_ribbon','spindle_sentinel'] : ['wickling','wickling'];
    drawActor(ctx, { kind: 'monster', preset: foes[0], frame: Math.floor(t / 300), facing: -1 }, 190, 112, 20);
    drawActor(ctx, { kind: 'monster', preset: foes[1], frame: Math.floor(t / 300), facing: -1 }, 206, 132, 20);
    drawTile(ctx, 'lantern', 157, 100, 24); light(ctx, 168, 109, 61, PALETTE.amber, .44);
  } else {
    drawTile(ctx, 'tent', 66, 90, 48); drawTile(ctx, 'crate', 109, 124, 16); drawTile(ctx, 'chest', 87, 133, 16);
    drawTile(ctx, 'campfire', 151, 112, 24, { time: t });
    drawActor(ctx, { preset: 'fighter', frame: Math.floor(t / 500) }, 129, 116, 16);
    drawActor(ctx, { preset: 'rogue', frame: Math.floor(t / 500) }, 180, 113, 16);
    drawActor(ctx, { preset: 'cleric', frame: Math.floor(t / 500) }, 169, 132, 16);
    light(ctx, 163, 124, 76, PALETTE.amber, .47);
    drawTile(ctx, 'lantern', 114, 81, 20); light(ctx, 123, 90, 30, PALETTE.amber, .26);
    // Five unmarked cups remain, even when fewer players have joined.
    for (const [mx,my] of [[143,127],[146,140],[159,143],[181,134],[179,126]]) { rect(ctx,'#bcab86',mx,my,2,2); rect(ctx,'#f1ddb0',mx,my,2,1); }
    if (!reducedMotion) for (let i = 0; i < 5; i++) {
      const rise = (Math.floor(t / 120) + i * 9) % 30;
      rect(ctx, i % 2 ? PALETTE.amber : '#b77d4d', 160 + ((i * 7 + rise) % 11), 112 - rise, 1, 1);
    }
  }
  // Dark foreground keeps the play scene grounded, rather than a floating atlas.
  rect(ctx, '#111e22', 0, 154, 320, 6);
  for (let i = 0; i < 23; i++) rect(ctx, '#1d332e', i * 15, 150 + i % 4, 4, 5);
  ctx.restore();
}

export function drawCharacterScene(ctx, width, height, { time = 0, reducedMotion = false } = {}) {
  drawCampScene(ctx, width, height, { time, reducedMotion });
  ctx.save();
  rect(ctx, '#101a26d9', 0, 0, width, height);
  const portraitSize = Math.min(160, Math.floor(width / 4));
  const gap = Math.round(portraitSize * .18);
  const left = Math.round((width - portraitSize * 3 - gap * 2) / 2);
  for (const [index, preset] of ['fighter', 'rogue', 'cleric'].entries()) {
    drawPortrait(ctx, preset, left + index * (portraitSize + gap), Math.round((height - portraitSize) / 2), portraitSize);
  }
  ctx.restore();
}

// A single authored line family, sized at 24 units. No platform emoji or external fonts.
export const ICON_PATHS = Object.freeze({
  lantern: '<path d="M9 5V3h6v2M7 7h10l1 12H6L7 7Zm0 0 2-2h6l2 2M9 19v2h6v-2M12 10v6"/>',
  sword: '<path d="m5 19 4-4m-3-3 6 6M8 14 18 4l2 0 0 2L10 16M3 21l2-2"/>',
  bow: '<path d="M6 3c13 3 13 15 0 18L10 12 6 3Zm4 9h11m-3-3 3 3-3 3"/>',
  spark: '<path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3Z"/>',
  shield: '<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6l8-3Zm0 4v10M8 11h8"/>',
  move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  hand: '<path d="M8 13V7a2 2 0 0 1 4 0v4-7a2 2 0 0 1 4 0v7-4a2 2 0 0 1 4 0v8c0 4-3 6-6 6h-2c-2 0-3-1-4-3l-4-6a2 2 0 0 1 3-2l1 3Z"/>',
  rest: '<path d="m7 19 10-4M7 15l10 4M9 13c-4-4 3-5 2-10 6 5 6 8 3 10M12 10v3"/>',
  book: '<path d="M12 5C9 3 5 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-2-1-6-1-9 1Zm0 0v15"/>',
  users: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z"/>',
  heart: '<path d="M12 21 4 13C-2 7 6-1 12 6c6-7 14 1 8 7l-8 8Z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M9 7h6M9 17h6M12 7v10M8 10h8M8 14h8"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  camp: '<path d="m3 20 9-17 9 17H3Zm9-12v12M7 20l5-8 5 8"/>',
  flag: '<path d="M5 21V3m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',
});
export function icon(name) {
  const body = Object.hasOwn(ICON_PATHS, name) ? ICON_PATHS[name] : ICON_PATHS.lantern;
  return '<svg class="lr-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
}
