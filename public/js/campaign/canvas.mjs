import { drawCampScene, drawTile, drawActor, drawPortrait, loadCampaignArt } from '../campaign-art.mjs';
import { el } from './ui.mjs';
import { localized } from './i18n.mjs';

const ready = loadCampaignArt().catch(() => null);
const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function portrait(preset, size = 64) {
  const canvas = el('canvas'); canvas.width = size; canvas.height = size;
  canvas.setAttribute('aria-hidden', 'true');
  const paint = () => { const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, size, size); drawPortrait(ctx, preset || 'fighter', 0, 0, size); };
  paint(); ready.then(() => { if (canvas.isConnected) paint(); });
  return canvas;
}
export function scene({ variant = 'camp', episode = 'crossing-light', className = 'scene-canvas', width = 480, height = 300 } = {}) {
  const canvas = el('canvas', className); canvas.width = width; canvas.height = height;
  canvas.setAttribute('aria-hidden', 'true');
  let frame, disposed = false;
  const paint = time => {
    if (disposed) return;
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    drawCampScene(ctx, canvas.width, canvas.height, { time: motion() ? 0 : time, reducedMotion: motion(), scene: variant, episode });
    frame = requestAnimationFrame(paint);
  };
  const resize = new ResizeObserver(entries => { const rect = entries[0].contentRect; canvas.width = Math.max(1, Math.round(rect.width * devicePixelRatio)); canvas.height = Math.max(1, Math.round(rect.height * devicePixelRatio)); }); resize.observe(canvas);
  ready.then(() => { if (!disposed) frame = requestAnimationFrame(paint); });
  return { canvas, dispose: () => { disposed = true; cancelAnimationFrame(frame); resize.disconnect(); } };
}

const terrainFor = (cell, legend) => {
  const def = legend?.[cell];
  const kind = typeof def === 'string' ? def : def?.art || def?.type || def?.kind;
  if (kind) return ({ solid: 'wall', difficult: 'grass', open: 'floor', ground: 'floor' })[kind] || kind;
  return ({ '#': 'wall', '.': 'floor', ',': 'grass', 'g': 'grass', '~': 'water', '=': 'bridge', 'T': 'tree', '+': 'door', 'D': 'door', '>': 'stairs', 'C': 'chest', '*': 'lantern', 'r': 'ruins' })[cell] || 'floor';
};
export function tacticalMap(game, { locale, t, selection, onTile, onSelection, memberId }) {
  const map = game.map || {};
  const rows = map.rows || map.tiles || [];
  const width = map.width || map.w || rows[0]?.length || 16;
  const height = map.height || map.h || rows.length || 12;
  const tileSize = 32;
  const canvas = el('canvas', 'tactical-canvas');
  canvas.width = width * tileSize; canvas.height = height * tileSize;
  canvas.tabIndex = 0; canvas.dataset.focus = 'tactical-map'; canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('mapLabel'));
  const meActor = (game.actors || []).find(actor => actor.memberId === memberId);
  let cursor = selection || meActor?.position || { x: 1, y: 1 };
  let frame, disposed = false;
  const actors = game.actors || [];
  const ctx = canvas.getContext('2d');
  const draw = time => {
    if (disposed) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const cell = rows[y]?.[x] ?? '.';
      const terrain = typeof cell === 'object' ? cell.type || 'floor' : terrainFor(cell, map.terrainLegend);
      drawTile(ctx, terrain, x * tileSize, y * tileSize, tileSize, { time: motion() ? 0 : time, reducedMotion: motion(), episode: game.episode?.id });
      ctx.strokeStyle = '#f5e9c409'; ctx.strokeRect(x * tileSize + .5, y * tileSize + .5, tileSize, tileSize);
    }
    for (const item of game.interactables || []) {
      const pos = item.position; if (!pos) continue;
      const kind = ({ exit: 'stairs', lantern: 'lantern', beacon: 'beacon', chest: 'chest', camp: 'campfire', lever: 'crate', terminal: 'beacon' })[item.kind] || 'lantern';
      drawTile(ctx, kind, pos.x * tileSize, pos.y * tileSize, tileSize, { time: 0, reducedMotion: motion() });
    }
    const camp = map.camp?.position || map.camp;
    if (Number.isFinite(camp?.x)) drawTile(ctx, 'campfire', camp.x * tileSize, camp.y * tileSize, tileSize, { time, reducedMotion: motion() });
    const exit = map.exit?.position || map.exit;
    if (Number.isFinite(exit?.x)) drawTile(ctx, 'beacon', exit.x * tileSize, exit.y * tileSize, tileSize, { time, reducedMotion: motion() });
    for (const npc of game.npcs || []) {
      const pos = npc.position; if (!pos) continue;
      drawActor(ctx, { kind: 'player', preset: 'cleric', frame: 0 }, pos.x * tileSize, pos.y * tileSize, tileSize);
      ctx.fillStyle = '#f0d17d'; ctx.fillRect(pos.x * tileSize + 13, pos.y * tileSize - 6, 5, 5);
    }
    for (const actor of [...actors].sort((a, b) => (a.position?.y || 0) - (b.position?.y || 0))) {
      const pos = actor.position; if (!pos) continue;
      const current = game.turn?.actorId === actor.id;
      if (current) { ctx.fillStyle = '#f3c97733'; ctx.fillRect(pos.x * tileSize, pos.y * tileSize, tileSize, tileSize); ctx.strokeStyle = '#ebc97e'; ctx.strokeRect(pos.x * tileSize + 1, pos.y * tileSize + 1, tileSize - 2, tileSize - 2); }
      drawActor(ctx, { kind: actor.kind, preset: actor.definitionId || actor.presetId || actor.classId || actor.class || actor.preset || (actor.kind === 'monster' ? 'wickling' : 'fighter'), frame: motion() ? 0 : Math.floor(time / 550) % 2, dead: actor.dead }, pos.x * tileSize, pos.y * tileSize, tileSize);
      const ratio = Math.max(0, Math.min(1, actor.hp / Math.max(1, actor.maxHp)));
      if (actor.hp < actor.maxHp || actor.kind === 'player') {
        ctx.fillStyle = '#171d20'; ctx.fillRect(pos.x * tileSize + 3, pos.y * tileSize + tileSize - 3, tileSize - 6, 4);
        ctx.fillStyle = actor.kind === 'player' ? '#a5c49d' : '#e89981'; ctx.fillRect(pos.x * tileSize + 4, pos.y * tileSize + tileSize - 2, Math.round((tileSize - 8) * ratio), 2);
      }
    }
    if (cursor) { ctx.strokeStyle = '#ffe7aa'; ctx.lineWidth = 2; ctx.strokeRect(cursor.x * tileSize + 3, cursor.y * tileSize + 3, tileSize - 6, tileSize - 6); }
    frame = requestAnimationFrame(draw);
  };
  const position = event => {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
    const left = rect.left + (rect.width - canvas.width * scale) / 2;
    const top = rect.top + (rect.height - canvas.height * scale) / 2;
    return { x: Math.floor((event.clientX - left) / (tileSize * scale)), y: Math.floor((event.clientY - top) / (tileSize * scale)) };
  };
  const choose = point => {
    if (point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) return;
    cursor = point; onSelection?.(point);
  };
  canvas.addEventListener('click', event => { const point = position(event); choose(point); if (point.x >= 0 && point.y >= 0 && point.x < width && point.y < height) onTile(point); });
  canvas.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (delta) { event.preventDefault(); choose({ x: Math.max(0, Math.min(width - 1, cursor.x + delta[0])), y: Math.max(0, Math.min(height - 1, cursor.y + delta[1])) }); }
    if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); onTile(cursor); }
  });
  ready.then(() => { if (!disposed) frame = requestAnimationFrame(draw); });
  return { canvas, dispose: () => { disposed = true; cancelAnimationFrame(frame); }, describe: point => {
    const actor = actors.find(item => item.position?.x === point.x && item.position?.y === point.y);
    return actor ? t('targetAt', { name: localized(actor.name, locale), hp: actor.hp, maxHp: actor.maxHp }) : t('tile', point);
  } };
}
