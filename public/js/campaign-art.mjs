import { campaignMedia } from './campaign/media.mjs';
import { crossingState, mooring } from './campaign/moments.mjs';
// Lantern Road art: unchanged CC0 DungeonTileset II pixels on their native grid,
// with a small authored outdoor vocabulary. Provenance: /assets/campaign/sources.json.
export { drawTabletopTile, drawTabletopActor, drawTabletopPortrait, drawTabletopScene, drawTabletopMapScenery } from './campaign-tabletop.mjs';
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
export const NPC_STYLES = Object.freeze({
  keeper: { coat: '#ac8554', shadow: '#67543d', skin: '#d4a781', hair: '#bbb79b' },
  grower: { coat: '#90a06b', shadow: '#4a6950', skin: '#bf8a65', hair: '#493b31' },
  rafter: { coat: '#739bac', shadow: '#3f667b', skin: '#d7ad83', hair: '#6b4e37' },
  scholar: { coat: '#b8a6a1', shadow: '#6f6475', skin: '#b78062', hair: '#d1c7a7' },
  mender: { coat: '#ac8b9b', shadow: '#6a566a', skin: '#d4ab83', hair: '#544537' },
  warden: { coat: '#bb8561', shadow: '#765841', skin: '#a87555', hair: '#3b3731' },
});
export const PROP_IDS = Object.freeze(['brazier','watermarks','root-braid','signal-drum','valve','night-window','ladder','handholds']);
export const TARGET_COLORS = Object.freeze({ player: '#c1e2cf', monster: '#ffc48b', npc: '#f3dda4', interact: '#9fdaed', selected: '#fff4cd', shadow: '#101a21' });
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
    image.src = campaignMedia(ART.atlas);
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
    case 'paving':
      p('#45575f',0,0,16,16);
      for(let row=0;row<4;row++) { p('#31444e',0,row*4+3,16,1); for(let col=0;col<3;col++) p('#31444e',(col*8+(row%2)*4)%16,row*4,1,3); }
      p('#6b7b79',2+(variant%2)*8,1+(variant%3)*4,5,1); break;
    case 'civic-wall':
      p('#2c414b',0,0,16,16);
      for(let row=0;row<3;row++) for(let col=0;col<3;col++) { const bx=(col*8+(row%2)*4)%16; p('#5b6c71',bx,row*5,7,4); p('#83908a',bx,row*5,7,1); }
      p('#253a45',0,15,16,1); break;
    case 'cliff':
      p('#293d4a',0,0,16,16); p('#566a71',1,3,11,10); p('#71817f',2,2,9,2); p('#465c66',10,6,6,9); p('#84938a',11,5,4,1); p('#223946',2,13,8,3); p('#99a48c',3,4,3,1); break;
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
    case 'tree': {
      const lean=variant%3-1, crown=variant%2;
      pixelTile(ctx, 'grass', x, y, size, time);
      p(PALETTE.wood, 7+lean, 8, 3, 8); p(PALETTE.woodLight, 7+lean, 9, 1, 7);
      p('#213d35', 2+lean, 5+crown, 12, 7-crown); p('#2c5140', 1+lean, 4+crown, 14, 5);
      p(variant%3?'#3e624a':'#405d4d', 3+lean, 1+crown, 10, 8); p('#486d51', 5+lean, crown, 6, 5);
      p('#5c7a56', 4+lean, 3+crown, 3, 2); p('#5c7a56', 8+lean, 1+crown, 2, 1);
      if(variant%4===0) p('#2d4a3b',3,8,4,2);
      break;
    }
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
    case 'brazier':
      p('#37454c',2,7,12,5); p('#6d7b7b',2,7,12,2); p('#b1b5a0',3,7,10,1);
      p('#6d7b7b',4,12,2,4); p('#6d7b7b',10,12,2,4); p('#dca74e',5,5,6,3); p('#fff0c9',7,3,2,5); break;
    case 'watermarks':
      p('#4c5048',5,1,7,15); p('#9b9b79',6,1,5,15); p('#c5bf98',6,1,1,15);
      for(let i=4;i<14;i+=3) p('#455350',7,i,i%2?3:2,1); p('#dde0c0',7,2,3,1); break;
    case 'root-braid':
      for(let i=0;i<4;i++) { p('#6c7950',1+i*3,3+i%2,2,11); p('#b2a16b',2+i*3,2+i%2,1,11); }
      p('#d8c48c',1,6,14,2); p('#7a6444',3,7,2,4); p('#d8c48c',1,11,14,1); p('#a1b47c',2,1,3,2); p('#a1b47c',11,13,3,2); break;
    case 'signal-drum':
      p('#745b3d',3,4,10,10); p('#d8ac67',2,3,12,3); p('#e7cd94',3,3,10,1); p('#d8ac67',2,12,12,2);
      p('#a5824d',5,6,1,6); p('#a5824d',10,6,1,6); p('#607b86',13,1,2,10); p('#d6ba7c',12,1,4,2); break;
    case 'valve':
      p('#425967',0,7,16,4); p('#819993',0,7,16,1); p('#bc995d',4,2,8,12); p('#bc995d',2,4,12,8);
      p('#2b454f',4,4,8,8); p('#e2bd76',7,3,2,10); p('#e2bd76',3,7,10,2); p('#fae1a2',7,7,2,2); break;
    case 'night-window':
      p('#586972',2,2,12,14); p('#8a9791',3,1,10,15); p('#172c43',4,3,8,12); p('#3d657d',5,4,6,10);
      p('#dfe2c1',9,5,2,2); p('#172c43',10,4,2,2); p('#c1c7a1',6,10,1,1); p('#cbb991',3,14,10,2); break;
    case 'ladder':
      p('#4b4133',3,0,2,16);p('#4b4133',11,0,2,16);p('#d1ac72',4,0,1,16);p('#d1ac72',12,0,1,16);
      for(let yy=2;yy<16;yy+=4){p('#a68b62',4,yy,8,2);p('#ead49d',4,yy,8,1);}break;
    case 'handholds':
      p('#3f5260',1,0,14,16);for(const[hx,hy]of [[3,2],[9,6],[4,11]]){p('#82938e',hx,hy,4,3);p('#c2c6a5',hx,hy,4,1);p('#253c47',hx,hy+3,4,1);}break;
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
  if(episode==='rain-clockhouse' && (id==='floor'||id==='wall')) { pixelTile(ctx,id==='floor'?'paving':'civic-wall',x,y,size,t); return; }
  // Outdoor episodes retain their original civic/landscape identity in play.
  if (episode && episode !== 'rain-clockhouse' && id === 'floor') { pixelTile(ctx, episode === 'sky-seed-vigil' ? 'highland' : 'meadow', x, y, size, t); return; }
  if (episode && episode !== 'rain-clockhouse' && id === 'wall') {
    pixelTile(ctx, episode === 'walking-orchard' ? 'orchard' : episode === 'sky-seed-vigil' ? 'cliff' : 'tree', x, y, size, t); return;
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

// The same authored equipment layer accompanies the unchanged source sprite
// in the map and portrait. It makes class identity visible beyond plume color.
function equipment(ctx,preset,x,y,scale) {
  const p=(c,px,py,w,h)=>rect(ctx,c,x+px*scale,y+py*scale,w*scale,h*scale);
  if(preset==='fighter') {
    p('#1d3039',0,12,3,14); p('#b5d0cb',1,12,1,10); p('#edf0d4',1,12,1,4); p('#c6a167',0,22,3,1); p('#85684c',1,23,1,3);
  } else if(preset==='cleric') {
    p('#26353a',0,12,4,14); p('#dec98f',1,13,2,4); p('#f5e5b6',0,14,4,2); p('#aa8b5f',1,17,1,8);
    p('#405f67',8,12,5,8); p('#f3e1a9',10,13,1,6); p('#f3e1a9',8,15,5,1);
  } else if(preset==='rogue') {
    p('#182b31',0,6,4,15); p('#ac8a58',2,7,1,3); p('#c9a970',1,10,1,7); p('#ac8a58',2,17,1,3); p('#ddd1a5',3,8,1,11);
  }
}

export function drawActor(ctx, { kind = 'player', preset = 'fighter', frame = 0, facing = 1, dead = false } = {}, x, y, size = 32) {
  if (![x, y, size].every(Number.isFinite) || size <= 0) return;
  ctx.imageSmoothingEnabled = false;
  if (kind === 'npc' && Object.hasOwn(NPC_STYLES,preset)) {
    const scale = Math.max(1,Math.floor(size/16));
    const dx = Math.round(x+(size-16*scale)/2), dy = Math.round(y+size-24*scale);
    const style=NPC_STYLES[preset];
    const p=(c,px,py,w,h)=>rect(ctx,c,dx+px*scale,dy+py*scale,w*scale,h*scale);
    p('#15252a',4,21,9,3); p(style.shadow,4,12,9,10); p(style.coat,5,11,7,9); p(style.skin,5,5,7,7); p(style.hair,4,3,8,4); p(style.hair,4,6,2,4);
    p('#273b40',9,8,1,1); p('#e7c6a0',7,11,3,1); p('#443e36',5,21,2,3); p('#443e36',10,21,2,3);
    if(preset==='grower') { p('#c3ad70',2,3,12,2); p('#e2ce95',5,1,7,2); p('#6a7955',11,14,4,7); p('#d6b262',12,14,2,3); }
    else if(preset==='rafter') { p('#7195a1',4,2,8,3); p('#aec4bc',4,4,8,1); p('#d2b77e',1,6,1,17); p('#ac8952',0,5,3,4); }
    else if(preset==='scholar') { p('#cfc9ad',5,3,7,4); p('#364b52',5,13,8,7); p('#c9b47c',6,13,6,6); p('#f2dc9d',8,13,1,6); }
    else if(preset==='mender') { p('#d1bca4',7,14,4,7); p('#dbe0c3',3,14,3,1); p('#dbe0c3',3,16,3,1); p('#8a745c',4,13,1,5); }
    else if(preset==='warden') { p('#aab09a',3,10,5,3); p('#d8c28b',14,4,1,20); p('#f0d494',13,3,3,3); }
    else { p('#dfcca2',6,13,5,8); p('#a78754',12,15,3,4); p('#f6dc9c',13,16,1,2); }
    return;
  }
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
  if(drawn && Object.hasOwn(ACTOR_STYLES,name)) equipment(ctx,name,facing<0?0:dx,dy,scale);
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
  if (sprite(ctx,preset,px,py,width)) equipment(ctx,preset,Math.round(px),Math.round(py),scale);
  else drawActor(ctx, { preset }, x + size / 3, y + size / 3, size / 3);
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

// Role cues have a dark keyline and distinct shapes, so neither terrain color
// nor color vision alone determines whether a target can be understood.
export function drawTargetCue(ctx, { kind = 'interact', selected = false, active = false, resolved = false } = {}, x, y, size = 32) {
  if (![x,y,size].every(Number.isFinite) || size <= 0) return;
  const unit = Math.max(1,Math.floor(size/16));
  const p=(c,px,py,w,h)=>rect(ctx,c,x+px*size/16,y+py*size/16,w*unit,h*unit);
  const color = TARGET_COLORS[kind] || TARGET_COLORS.interact;
  ctx.save(); ctx.globalAlpha = resolved ? .65 : 1;
  p(TARGET_COLORS.shadow,5,12,7,4);
  if (kind === 'monster') { p(color,6,13,1,1); p(color,10,13,1,1); p(color,7,14,3,1); }
  else if (kind === 'npc') { p(color,6,13,5,2); p(TARGET_COLORS.shadow,7,13,1,1); p(TARGET_COLORS.shadow,9,13,1,1); p(color,7,15,1,1); }
  else if (kind === 'player') { p(color,6,13,1,2); p(color,8,12,1,3); p(color,10,13,1,2); }
  else { p(color,8,12,1,1); p(color,7,13,3,1); p(color,8,14,1,1); }
  ctx.restore();
  if (selected || active) {
    for(const [cx,cy,dx,dy] of [[1,1,1,1],[15,1,-1,1],[1,15,1,-1],[15,15,-1,-1]]) {
      const px=x+cx*size/16, py=y+cy*size/16, length=Math.max(4,Math.round(size*.23));
      rect(ctx,TARGET_COLORS.shadow,px+(dx<0?-length:0)-unit,py-unit,length+unit*2,unit*3);
      rect(ctx,TARGET_COLORS.shadow,px-unit,py+(dy<0?-length:0)-unit,unit*3,length+unit*2);
      rect(ctx,selected?TARGET_COLORS.selected:color,px+(dx<0?-length:0),py,length,unit);
      rect(ctx,selected?TARGET_COLORS.selected:color,px,py+(dy<0?-length:0),unit,length);
    }
  }
}

const SCENERY = Object.freeze({
  'crossing-light': [{ art:'waypost',x:4,y:5,w:1,h:1,kind:'tile' }],
  'walking-orchard': [{ art:'orchard',x:4,y:2,w:2,h:2,kind:'landmark' },{ art:'orchard',x:18,y:2,w:2,h:2,kind:'landmark' },{ art:'orchard',x:18,y:12,w:2,h:2,kind:'landmark' }],
  'rain-clockhouse': [{ art:'clock',x:8,y:3,w:1,h:1,kind:'tile' },{ art:'clock',x:16,y:3,w:1,h:1,kind:'tile' },{ art:'night-window',x:12,y:0,w:1,h:1,kind:'tile' },{ art:'valve',x:8,y:10,w:1,h:1,kind:'tile' }],
  'sky-seed-vigil': [{ art:'vigil',x:7,y:6,w:4,h:4,kind:'landmark' },{ art:'vigil',x:17,y:6,w:4,h:4,kind:'landmark' },{ art:'seed',x:13,y:2,w:1,h:1,kind:'tile' }],
});
export function getEpisodeScenery(episode, rows) {
  return (Object.hasOwn(SCENERY,episode)?SCENERY[episode]:[]).filter(item => {
    for(let y=item.y;y<item.y+item.h;y++) for(let x=item.x;x<item.x+item.w;x++) if(rows[y]?.[x]!=='#') return false;
    return true;
  }).map(item=>({...item}));
}
export function drawMapScenery(ctx,{episode,rows,tileSize=32,game}={}) {
  if(episode==='crossing-light') drawReedwakeScene(ctx,{rows,tileSize,game});
  const items=getEpisodeScenery(episode,rows || []);
  for(const item of items) {
    if(item.kind==='landmark') drawLandmark(ctx,item.art,item.x*tileSize,item.y*tileSize,item.w*tileSize);
    else drawTile(ctx,item.art,item.x*tileSize,item.y*tileSize,tileSize,{reducedMotion:true});
  }
  return items.length;
}

// An authored composition for the actual Reedwake terrain. This adds ground
// treatment to traversable cells and puts opaque scenery only on blocked cells.
// The guards deliberately skip features if a future content map changes.
export function drawReedwakeScene(ctx,{rows=[],tileSize=32,game}={}) {
  const unit=tileSize/16;
  const p=(c,x,y,w,h)=>rect(ctx,c,x*unit,y*unit,w*unit,h*unit);
  const is=(x,y,chars)=>typeof rows[y]?.[x]==='string' && chars.includes(rows[y][x]);
  const area=(x,y,w,h,chars)=>{for(let yy=y;yy<y+h;yy++) for(let xx=x;xx<x+w;xx++) if(!is(xx,yy,chars))return false;return true;};
  if(rows.length<3 || !Number.isFinite(unit) || unit<=0)return;
  const pathAt=(x,y)=>is(x,y,'.')&&((x===9&&y>=3&&y<=10)||(y===5&&x>=5&&x<=9)||(y===10&&x>=3&&x<=9)||(y===3&&x>=11&&x<=18));
  // Quiet grass and dirt connect the camp to the bank. This is ground texture,
  // never a new wall, tree, or prop on an open cell.
  for(let y=1;y<rows.length-1;y++) for(let x=1;x<rows[y].length-1;x++) if(is(x,y,'.')) {
    drawTile(ctx,'grass',x*tileSize,y*tileSize,tileSize);
    if(pathAt(x,y)) {
      p('#6f7056',x*16,y*16,16,16);
      if(!pathAt(x-1,y))p('#526248',x*16,y*16,2,16);
      if(!pathAt(x+1,y))p('#526248',x*16+14,y*16,2,16);
      if(!pathAt(x,y-1))p('#526248',x*16,y*16,16,2);
      if(!pathAt(x,y+1))p('#526248',x*16,y*16+14,16,2);
      if(hash(x,y)%3===0)p('#94906e',x*16+4+(hash(x,y)%4),y*16+5,3,1);
    }
  }
  for(let yy=147;yy<190;yy++) {
    const half=Math.floor(37*Math.sqrt(Math.max(0,1-((yy-168)/22)**2)));
    let start=null;
    for(let xx=88-half;xx<=89+half;xx++) {
      const inside=xx<=88+half&&is(Math.floor(xx/16),Math.floor(yy/16),'.');
      if(inside&&start===null)start=xx;
      if(!inside&&start!==null){p('#62654c',start,yy,xx-start,1);start=null;}
    }
  }
  // A continuous, subtly varying bank silhouette follows real water cells.
  for(let y=0;y<rows.length;y++) for(let x=0;x<rows[y].length;x++) if(is(x,y,'~')) {
    p('#233c50',x*16,y*16,16,16);
    for(let n=0;n<16;n+=2) {
      const bend=(Math.floor((y*16+n)/6)%3);
      if(is(x-1,y,'.#')) {
        p('#566b56',x*16,y*16+n,1+bend,2); p('#8c9974',x*16+bend,y*16+n,1,2);
        p('#729c9b',x*16+bend+1,y*16+n,1,1);
      }
      if(is(x+1,y,'.#')) {
        p('#49664f',x*16+14-bend,y*16+n,2+bend,2); p('#8c9974',x*16+14-bend,y*16+n,1,2);
        p('#729c9b',x*16+13-bend,y*16+n,1,1);
      }
    }
    p('#3e6376',x*16+5+(y%3),y*16+5,5,1); p('#34576b',x*16+5,y*16+13,4,1);
  }
  // Timber ground leads continuously from the existing bridges and landing.
  for(const y of [3,5,9]) for(let x=8;x<=18;x++) {
    const landing=y===3&&x>=11, approach=(y===5||y===9)&&(is(x,y,'=')||is(x-1,y,'=')||is(x+1,y,'='));
    if((landing||approach)&&is(x,y,'.=')) {
      p('#70563e',x*16,y*16+3,16,11);
      for(let plank=0;plank<4;plank++) { p('#ad8b59',x*16+plank*4,y*16+3,3,10); p('#806443',x*16+plank*4,y*16+4,2,9); }
      p('#c1a775',x*16,y*16+3,16,1); p('#413c31',x*16,y*16+14,16,2);
    }
  }
  // A narrow skiff sits lengthwise in three blocked water cells, never on grass.
  const skiff=mooring(rows);
  if(skiff) {
    ctx.save(); ctx.translate((skiff.x-10)*tileSize,0);
    p('#132935',162,21,12,39); p('#76573a',164,20,7,2); p('#9d7548',162,22,11,34); p('#8b643f',164,56,7,4);
    p('#d0a869',162,24,1,30); p('#d0a869',172,24,1,30); p('#4c4433',164,25,7,29);
    for(const y of [30,40,50]) { p('#ad8651',164,y,7,2); p('#d5b67c',164,y,7,1); }
    p('#c2aa75',174,26,1,26); p('#e0c996',173,27,3,5);
    p('#d4c193',173,39,3,1); p('#d4c193',175,39,1,10);
    ctx.restore();
  }
  const ferry=crossingState(game).ferry && mooring(rows,true);
  if(ferry) {
    const x=ferry.x*16,y=ferry.y*16;
    p('#1b3641',x+1,y+4,14,25);p('#cc935c',x+2,y+2,12,27);p('#654333',x+4,y+4,8,22);
    for (const n of [7,15,23]) p('#e7b879',x+3,y+n,10,2);
    p('#483538',x+5,y+1,6,6);p('#ffe591',x+6,y+2,4,4);
  }
  // The blocked grove beside the keeper becomes a work shelter, not a misplaced
  // ferry. All opaque canopy/posts/barrels stay inside the original # footprint.
  if(area(6,2,3,2,'#')) {
    p('#293e35',96,32,48,32); p('#805f42',98,34,44,9); p('#ad8758',101,33,38,4); p('#c2a373',105,32,30,2);
    p('#584d38',98,43,44,3); p('#c0a173',100,45,2,18); p('#c0a173',138,45,2,18);
    p('#6e674a',103,46,34,15); p('#a18d5f',104,50,31,2); p('#c4ab76',105,51,1,10); p('#c4ab76',132,51,1,10);
    for(const bx of [111,122]) { p('#614a36',bx,54,8,8); p('#a48151',bx+1,54,6,7); p('#473f31',bx,56,8,1); p('#473f31',bx,60,8,1); }
  }
  // Hand-placed overlapping crowns form two groves instead of independent
  // square tree stamps. Every painted run is clipped to actual blocked cells.
  const crown=(cx,cy,r,color)=>{
    for(let yy=Math.ceil(cy-r);yy<=Math.floor(cy+r);yy++) {
      const half=Math.floor(Math.sqrt(Math.max(0,r*r-(yy-cy)**2)));
      let start=null;
      for(let xx=cx-half;xx<=cx+half+1;xx++) {
        const inside=xx<=cx+half && is(Math.floor(xx/16),Math.floor(yy/16),'#');
        if(inside && start===null)start=xx;
        if(!inside && start!==null) { p(color,start,yy,xx-start,1); start=null; }
      }
    }
  };
  for(const [gx,gy,gw,gh] of [[2,5,4,2],[14,8,3,2]]) if(area(gx,gy,gw,gh,'#')) p('#283f32',gx*16,gy*16,gw*16,gh*16);
  const crowns=[[40,88,10],[56,86,11],[72,92,12],[89,85,9],[48,105,10],[82,104,11],[234,135,10],[250,132,11],[264,139,10],[238,153,9],[257,151,12]];
  for(const [index,[cx,cy,r]] of crowns.entries()) {
    crown(cx,cy+3,r,'#1e3c2e'); crown(cx,cy,r,index%2?'#3b6443':'#355b3f'); crown(cx-3,cy-3,r*.62,'#557951');
    crown(cx-5,cy-5,2,'#7a9560'); crown(cx+4,cy+3,3,'#2a4c35');
  }
  // Peripheral canopy depth remains confined to existing impassable boundaries.
  for(let y=0;y<rows.length;y++) for(let x=0;x<rows[y].length;x++) if(is(x,y,'#')&&(x===0||y===0||x===rows[y].length-1||y===rows.length-1)) {
    const h=5+hash(x,y)%5;
    if(y===0) { p('#18372f',x*16,0,16,h); p('#244637',x*16+2,h,10,3); }
    if(y===rows.length-1) { p('#163029',x*16,y*16+16-h,16,h); p('#254b39',x*16+3,y*16+12-h,9,5); }
    if(x===0) p('#1a392f',0,y*16,h,16);
    if(x===rows[y].length-1) p('#1a392f',x*16+16-h,y*16,h,16);
  }
  // Effects precede actors/cues in the caller so they cannot bleach target text.
  if(is(5,10,'.')) light(ctx,88*unit,168*unit,48*unit,'#efbd63',.23);
  if(is(18,3,'.')) light(ctx,296*unit,56*unit,43*unit,'#f0c878',.21);
  if(is(4,3,'.')) light(ctx,72*unit,56*unit,23*unit,'#e5b86c',.10);
}

// Chapter cards use different compositions, not four crops of one scene.
export function drawChapterScene(ctx,width,height,{episode='crossing-light',time=0,reducedMotion=false}={}) {
  if(episode==='crossing-light') { drawCampScene(ctx,width,height,{episode,time,reducedMotion}); return; }
  const scale=Math.max(1,Math.floor(Math.min(width/320,height/160)));
  const sx=Math.round((width-320*scale)/2), sy=Math.round((height-160*scale)/2);
  ctx.imageSmoothingEnabled=false; ctx.save(); rect(ctx,PALETTE.ink,0,0,width,height); ctx.translate(sx,sy); ctx.scale(scale,scale);
  const t=reducedMotion?0:time;
  rect(ctx,episode==='sky-seed-vigil'?'#203244':'#172b38',0,0,320,160);
  for(let i=0;i<30;i++) rect(ctx,i%4?'#667f89':'#b3c9c1',(i*47+13)%320,(i*19+9)%80,1,1);
  if(episode==='walking-orchard') {
    for(let x=0;x<320;x+=16) { rect(ctx,'#283f40',x,32+hash(x,7)%20,16,40); rect(ctx,'#365548',x,48+hash(x,9)%17,16,24); }
    for(let y=4;y<10;y++) for(let x=0;x<20;x++) drawTile(ctx,'water',x*16,y*16,16,{time:t});
    drawLandmark(ctx,'orchard',130,22,128); drawLandmark(ctx,'orchard',24,50,64); drawLandmark(ctx,'orchard',260,67,64);
    for(let x=0;x<21;x++) drawTile(ctx,'bridge',x*16,132,16,{time:t});
    for(const x of [20,108,202,292]) { drawTile(ctx,'lantern',x,110,24); light(ctx,x+12,119,27,PALETTE.amber,.3); }
    drawActor(ctx,{kind:'npc',preset:'grower'},92,116,16); drawActor(ctx,{kind:'npc',preset:'rafter'},212,116,16);
    drawTile(ctx,'root-braid',161,133,16); drawTile(ctx,'reeds',3,144,16);
  } else if(episode==='rain-clockhouse') {
    for(let y=4;y<10;y++) for(let x=0;x<20;x++) drawTile(ctx,'floor',x*16,y*16,16,{episode});
    // A civic facade dominates the card; tall blue rain vessels balance it.
    drawLandmark(ctx,'clockhouse',146,7,128);
    for(const [vx,vy,vw,vh] of [[30,48,32,67],[77,33,25,82]]) {
      rect(ctx,'#233d4d',vx,vy,vw,vh); rect(ctx,'#658c98',vx+2,vy+3,vw-4,vh-5); rect(ctx,'#325e75',vx+4,vy+5,vw-8,vh-9);
      rect(ctx,'#8cb6bd',vx+5,vy+7,2,vh-16); rect(ctx,'#a58551',vx-2,vy, vw+4,4); rect(ctx,'#c3a773',vx-2,vy+vh-4,vw+4,4);
      for(let n=0;n<8;n++) { const rise=(n*11+Math.floor(t/140))%(vh-15); rect(ctx,'#b3dcdf',vx+9+n%3*4,vy+vh-10-rise,1,3); }
    }
    rect(ctx,'#8c704a',32,117,93,4); rect(ctx,'#504837',37,121,4,19); rect(ctx,'#504837',115,121,4,19);
    drawTile(ctx,'signal-drum',48,100,16); drawTile(ctx,'lantern',93,96,24); light(ctx,105,108,48,PALETTE.amber,.32);
    drawActor(ctx,{kind:'npc',preset:'scholar'},130,125,16); drawActor(ctx,{kind:'npc',preset:'mender'},270,117,16);
    for(let x=0;x<320;x+=18) rect(ctx,'#7ca1ac55',x+4,11+(x*7)%40,1,7);
  } else {
    // Above the treeline: stepped mountain silhouettes and floating seed light.
    for(let x=0;x<320;x+=8) { const ridge=50+Math.round(Math.abs(160-x)*.22)+hash(x,3)%13; rect(ctx,'#3c5363',x,ridge,8,160-ridge); rect(ctx,'#758a8d',x,ridge,8,2); }
    for(let x=0;x<320;x+=16) { const near=108+(hash(x,2)%25); rect(ctx,'#42545b',x,near,16,160-near); rect(ctx,'#718078',x,near,16,3); }
    drawLandmark(ctx,'vigil',172,20,128);
    for(let i=0;i<7;i++) { rect(ctx,'#7e8b7f',56+i*15,144-i*5,39,5); rect(ctx,'#45565d',56+i*15,149-i*5,39,4); }
    drawActor(ctx,{kind:'npc',preset:'warden'},98,124,16); drawActor(ctx,{kind:'npc',preset:'mender'},151,105,16);
    light(ctx,236,88,55,'#efcc80',.36);
    for(let i=0;i<12;i++) { const x=24+i*24+Math.floor(t/400)%9,y=24+(i*13)%60; rect(ctx,'#d4d6b3',x,y,1,3); rect(ctx,'#f2deb3',x-1,y,3,1); }
    for(const [x,y] of [[20,134],[45,149],[71,145]]) { rect(ctx,'#d9b974',x,y,1,2); light(ctx,x,y,10,PALETTE.amber,.15); }
  }
  rect(ctx,'#14232b',0,155,320,5); ctx.restore();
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
    rect(ctx, episode==='sky-seed-vigil'?'#425a69':'#223441', x, peak, 8, 70 - peak);
    rect(ctx, episode==='sky-seed-vigil'?'#384c58':'#29433e', x, 63 + (hash(x, 11) % 15), 8, 20);
  }
  for (let row = 5; row < 10; row++) for (let col = 0; col < 20; col++) drawTile(ctx, episode==='sky-seed-vigil'?'highland':episode==='rain-clockhouse'?'paving':'grass', col * 16, row * 16, 16);
  for (let row = 5; row < 10; row++) for (let col = 7; col < 13; col++) drawTile(ctx, 'floor', col * 16, row * 16, 16, { episode });
  for (const [x,y] of [[12,68],[34,82],[56,67],[291,91]]) drawTile(ctx, episode==='sky-seed-vigil'?'cliff':episode==='rain-clockhouse'?'civic-wall':'tree', x, y, 32);
  const episodeStyle = EPISODE_ART[episode] || EPISODE_ART['crossing-light'];
  for (let row=6;row<10;row++) for(let col=13;col<20;col++) drawTile(ctx, episode === 'sky-seed-vigil' ? 'highland' : 'water', col*16,row*16,16,{time:t});
  drawLandmark(ctx, episodeStyle.landmark, 225, 57, 64);
  light(ctx, 252, 94, 40, episodeStyle.accent, .3);
  if(episode!=='sky-seed-vigil') { drawTile(ctx,'reeds',212,130,16); drawTile(ctx,'reeds',290,137,16); }
  else { rect(ctx,'#9cb3b1',212,130,11,1); rect(ctx,'#9cb3b1',290,138,16,1); }
  drawTile(ctx,'waypost',96,81,16);
  // An answering lantern across the water makes the shared-light story visible.
  rect(ctx,'#cbb779',209,72,1,3); rect(ctx,PALETTE.amber,208,70,3,3);
  light(ctx,209,72,18,PALETTE.amber,.24);
  if (scene === 'encounter') {
    for (let col = 2; col < 18; col++) drawTile(ctx, 'floor', col * 16, 112, 16,{episode});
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
