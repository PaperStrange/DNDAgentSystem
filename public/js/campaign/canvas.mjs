import { drawTabletopTile, drawTabletopActor, drawTabletopPortrait, drawTabletopScene, drawTabletopMapScenery, drawCampScene, drawChapterScene, drawMapScenery, drawTargetCue, drawTile, drawActor, drawPortrait, loadCampaignArt } from '../campaign-art.mjs';
import { el } from './ui.mjs';
import { localized } from './i18n.mjs';

const ready = loadCampaignArt().catch(() => null);
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function renderer(canvas, paint) {
  let frame, disposed = false, last = 0;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const draw = time => {
    frame = null;
    if (disposed) return;
    if (time - last >= 90 || motion.matches || !last) { paint(motion.matches ? 0 : time); last = time; }
    if (!motion.matches) frame = requestAnimationFrame(draw);
  };
  const invalidate = () => { if (!disposed && frame == null) frame = requestAnimationFrame(time => { last = 0; draw(time); }); };
  motion.addEventListener('change', invalidate); ready.then(invalidate); invalidate();
  return { invalidate, dispose() { disposed = true; cancelAnimationFrame(frame); motion.removeEventListener('change', invalidate); } };
}
export function portrait(preset, size = 64, { visualStyle = 'pixel' } = {}) {
  const canvas = el('canvas'); canvas.width = size; canvas.height = size; canvas.setAttribute('aria-hidden', 'true');
  const paint = () => { const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, size, size); (visualStyle === 'tabletop' ? drawTabletopPortrait : drawPortrait)(ctx, preset || 'fighter', 0, 0, size); };
  paint(); ready.then(() => { if (canvas.isConnected) paint(); }); return canvas;
}
export function scene({ visualStyle = 'pixel', variant = 'camp', episode = 'crossing-light', className = 'scene-canvas', width = 480, height = 300 } = {}) {
  const canvas = el('canvas', className); canvas.width = width; canvas.height = height; canvas.setAttribute('aria-hidden', 'true');
  const drawing = renderer(canvas, time => {
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    (visualStyle === 'tabletop' ? drawTabletopScene : variant === 'chapter' ? drawChapterScene : drawCampScene)(ctx, canvas.width, canvas.height, { time, reducedMotion: reducedMotion(), scene: variant, episode });
  });
  const observer = new ResizeObserver(entries => { const rect = entries[0].contentRect; canvas.width = Math.max(1, Math.round(rect.width * devicePixelRatio)); canvas.height = Math.max(1, Math.round(rect.height * devicePixelRatio)); drawing.invalidate(); }); observer.observe(canvas);
  return { canvas, dispose() { observer.disconnect(); drawing.dispose(); } };
}
const terrainFor = (cell, legend) => {
  const def = legend?.[cell]; const kind = typeof def === 'string' ? def : def?.art || def?.type || def?.kind;
  if (kind) return ({ solid: 'wall', difficult: 'grass', open: 'floor', ground: 'floor' })[kind] || kind;
  return ({ '#': 'wall', '.': 'floor', ',': 'grass', 'g': 'grass', '~': 'water', '=': 'bridge', 'T': 'tree', '+': 'door', 'D': 'door', '>': 'stairs', 'C': 'chest', '*': 'lantern', 'r': 'ruins', '^': 'rubble' })[cell] || 'floor';
};
const pointKey = point => point.x + ',' + point.y;
function movementTiles(game, actor) {
  if (!actor?.position) return new Set();
  const rows = game.map?.rows || [], budget = game.reaction?.type === 'free-movement' && game.reaction.memberId === actor.memberId ? game.reaction.feet || 15 : game.phase === 'combat' ? game.me?.turn?.movementFeet || 0 : actor.speed || game.me?.speed || 30;
  const walkable = point => rows[point.y]?.[point.x] !== undefined && !'#~T'.includes(rows[point.y][point.x]);
  const known = new Map([[pointKey(actor.position), 0]]), queue = [{ ...actor.position, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost); const here = queue.shift();
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const next = { x: here.x + dx, y: here.y + dy };
      if (!walkable(next) || dx && dy && (!walkable({ x: next.x, y: here.y }) || !walkable({ x: here.x, y: next.y }))) continue;
      const occupant = game.actors.find(item => item.id !== actor.id && !item.dead && pointKey(item.position) === pointKey(next));
      if (occupant?.kind === 'monster') continue;
      const cost = here.cost + (occupant || rows[next.y][next.x] === '^' ? 10 : 5), key = pointKey(next);
      if (cost > budget || cost >= (known.get(key) ?? Infinity)) continue;
      known.set(key, cost); queue.push({ ...next, cost });
    }
  }
  for (const other of game.actors || []) if (other.id !== actor.id && !other.dead) known.delete(pointKey(other.position));
  return new Set(known.keys());
}
export function tacticalMap(game, { visualStyle = 'pixel', locale, t, selection, targetId, action = 'move', zoom = 48, scroll, onScroll, onTile, onSelection, memberId }) {
  const map = game.map || {}, rows = map.rows || [], width = map.width || rows[0]?.length || 16, height = map.height || rows.length || 12;
  const dpr = devicePixelRatio || 1, tileSize = Math.max(16, Math.round(zoom * dpr / 16) * 16), cssTile = tileSize / dpr;
  const viewport = el('div', 'map-scroll'); viewport.setAttribute('aria-label', t('mapPan'));
  const canvas = el('canvas', 'tactical-canvas'); canvas.width = width * tileSize; canvas.height = height * tileSize;
  canvas.style.width = width * cssTile + 'px'; canvas.style.height = height * cssTile + 'px';
  canvas.tabIndex = 0; canvas.dataset.focus = 'tactical-map'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', t('mapLabel'));
  viewport.appendChild(canvas);
  const actors = game.actors || [], me = actors.find(actor => actor.memberId === memberId), canMove = game.reaction?.type === 'free-movement' && game.reaction.memberId === memberId || action === 'move' && (!game.turn || game.turn.memberId === memberId) && !game.reaction;
  let cursor = selection || me?.position || { x: 1, y: 1 }, disposed = false;
  const reachable = canMove ? movementTiles(game, me) : new Set();
  const ctx = canvas.getContext('2d');
  const tile = visualStyle === 'tabletop' ? drawTabletopTile : drawTile, actorArt = visualStyle === 'tabletop' ? drawTabletopActor : drawActor, scenery = visualStyle === 'tabletop' ? drawTabletopMapScenery : drawMapScenery;
  const drawing = renderer(canvas, time => {
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const cell = rows[y]?.[x] ?? '.', terrain = typeof cell === 'object' ? cell.type || 'floor' : terrainFor(cell, map.terrainLegend);
      tile(ctx, terrain, x * tileSize, y * tileSize, tileSize, { time, reducedMotion: reducedMotion(), episode: game.episode?.id });
    }
    scenery(ctx, { episode: game.episode?.id, rows, tileSize });
    // Authored scenery may repaint terrain; movement cues must remain above it.
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (reachable.has(x + ',' + y)) { ctx.fillStyle = visualStyle === 'tabletop' ? '#426b4b24' : '#8bc2d420'; ctx.fillRect(x * tileSize, y * tileSize, tileSize, tileSize); ctx.strokeStyle = visualStyle === 'tabletop' ? '#426b4b55' : '#b1e0e947'; ctx.lineWidth = Math.max(1, tileSize / 32); ctx.strokeRect(x * tileSize + 1, y * tileSize + 1, tileSize - 2, tileSize - 2); }
      else { ctx.strokeStyle = '#f5e9c409'; ctx.lineWidth = 1; ctx.strokeRect(x * tileSize + .5, y * tileSize + .5, tileSize, tileSize); }
    }
    for (const item of game.interactables || []) {
      const pos = item.position; if (!pos) continue;
      tile(ctx, item.art || item.kind || 'lantern', pos.x * tileSize, pos.y * tileSize, tileSize, { time, reducedMotion: reducedMotion() });
      drawTargetCue(ctx, { kind: 'interact', selected: targetId === item.id, resolved: item.resolved }, pos.x * tileSize, pos.y * tileSize, tileSize);
    }
    const camp = map.camp?.position || map.camp; if (Number.isFinite(camp?.x)) tile(ctx, 'campfire', camp.x * tileSize, camp.y * tileSize, tileSize, { time, reducedMotion: reducedMotion() });
    const exit = map.exit?.position || map.exit; if (Number.isFinite(exit?.x)) { tile(ctx, 'beacon', exit.x * tileSize, exit.y * tileSize, tileSize, { time, reducedMotion: reducedMotion() }); drawTargetCue(ctx, { kind: 'interact', selected: targetId === 'exit', resolved: game.objectives?.every(item => item.complete) }, exit.x * tileSize, exit.y * tileSize, tileSize); }
    const figures = [...(game.npcs || []).map(npc => ({ ...npc, kind: 'npc' })), ...actors].sort((a, b) => a.position.y - b.position.y);
    for (const actor of figures) {
      const pos = actor.position; if (!pos) continue;
      actorArt(ctx, { kind: actor.kind, preset: actor.art || actor.definitionId || actor.presetId || actor.classId || 'fighter', frame: Math.floor(time / 550) % 2, dead: actor.dead }, pos.x * tileSize, pos.y * tileSize, tileSize);
      drawTargetCue(ctx, { kind: actor.kind, selected: actor.id === targetId, active: game.turn?.actorId === actor.id, resolved: actor.resolved }, pos.x * tileSize, pos.y * tileSize, tileSize);
      if (actor.hp != null && (actor.hp < actor.maxHp || actor.kind === 'player')) {
        const ratio = Math.max(0, Math.min(1, actor.hp / Math.max(1, actor.maxHp))), unit = tileSize / 16;
        ctx.fillStyle = '#0c1720'; ctx.fillRect(pos.x * tileSize + unit, pos.y * tileSize - unit * 2, tileSize - unit * 2, unit * 2);
        ctx.fillStyle = actor.kind === 'player' ? '#b8d6b0' : '#ffc4ac'; ctx.fillRect(pos.x * tileSize + unit * 2, pos.y * tileSize - unit, Math.round((tileSize - unit * 4) * ratio), unit);
      }
    }
    if (cursor) { ctx.lineWidth = Math.max(2, tileSize / 16); ctx.strokeStyle = '#0c1821'; ctx.strokeRect(cursor.x * tileSize + 3, cursor.y * tileSize + 3, tileSize - 6, tileSize - 6); ctx.strokeStyle = '#fff2bd'; ctx.strokeRect(cursor.x * tileSize + 5, cursor.y * tileSize + 5, tileSize - 10, tileSize - 10); }
  });
  const center = point => { viewport.scrollLeft = (point.x + .5) * cssTile - viewport.clientWidth / 2; viewport.scrollTop = (point.y + .5) * cssTile - viewport.clientHeight / 2; };
  const viewPoint = point => { const left = point.x * cssTile, top = point.y * cssTile; if (left < viewport.scrollLeft || left + cssTile > viewport.scrollLeft + viewport.clientWidth || top < viewport.scrollTop || top + cssTile > viewport.scrollTop + viewport.clientHeight) center(point); };
  const choose = point => { if (point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) return; cursor = point; onSelection?.(point); drawing.invalidate(); };
  const position = event => { const rect = canvas.getBoundingClientRect(); return { x: Math.floor((event.clientX - rect.left) / cssTile), y: Math.floor((event.clientY - rect.top) / cssTile) }; };
  let pointer = null, dragged = false;
  canvas.addEventListener('pointerdown', event => { pointer = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop }; dragged = false; });
  canvas.addEventListener('pointermove', event => { if (!pointer || !event.buttons) return; const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y; if (Math.abs(dx) + Math.abs(dy) > 8) { dragged = true; if (event.pointerType === 'mouse') { viewport.scrollLeft = pointer.left - dx; viewport.scrollTop = pointer.top - dy; } } });
  canvas.addEventListener('pointerup', () => { pointer = null; }); canvas.addEventListener('pointercancel', () => { pointer = null; dragged = true; });
  canvas.addEventListener('click', event => { if (dragged) return; const point = position(event); choose(point); if (point.x >= 0 && point.y >= 0 && point.x < width && point.y < height) onTile(point); });
  canvas.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (delta) { event.preventDefault(); choose({ x: Math.max(0, Math.min(width - 1, cursor.x + delta[0])), y: Math.max(0, Math.min(height - 1, cursor.y + delta[1])) }); viewPoint(cursor); }
    if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); onTile(cursor); }
  });
  viewport.addEventListener('scroll', () => onScroll?.({ left: viewport.scrollLeft, top: viewport.scrollTop }), { passive: true });
  requestAnimationFrame(() => { if (disposed) return; if (scroll) { viewport.scrollLeft = scroll.left; viewport.scrollTop = scroll.top; } else center(cursor); });
  return { canvas, viewport, center: () => center(me?.position || cursor), dispose() { disposed = true; drawing.dispose(); }, describe(point) {
    const actor = actors.find(item => item.position.x === point.x && item.position.y === point.y);
    if (actor) return t('targetAt', { name: localized(actor.name, locale), hp: actor.hp, maxHp: actor.maxHp });
    const landmark = [...game.npcs || [], ...game.interactables || []].find(item => item.position.x === point.x && item.position.y === point.y);
    return landmark ? t('selectedTarget', { name: localized(landmark.name, locale) }) : t('tile', point);
  } };
}
