import { campaignMedia } from './media.mjs';
import { dioramaMap, dioramaReachable } from './diorama.mjs';
import { drawStorybookTile, drawStorybookActor, drawStorybookMapScenery, drawStorybookPortrait, drawStorybookScene } from './storybook.mjs';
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
  if (visualStyle === 'diorama' && ['fighter', 'rogue', 'cleric', 'oru', 'tavi', 'wickling'].includes(preset)) {
    const image = el('img', 'model-portrait');
    image.alt = ''; image.width = size; image.height = size; image.draggable = false;
    image.addEventListener('error', () => {
      const fallback = { oru: 'keeper', tavi: 'mender' }[preset] || preset;
      image.replaceWith(portrait(fallback, size, { visualStyle: 'tabletop' }));
    }, { once: true });
    image.src = campaignMedia('/assets/campaign/reedwake/' + preset + '.webp');
    return image;
  }
  const canvas = el('canvas'); canvas.width = size; canvas.height = size; canvas.setAttribute('aria-hidden', 'true');
  const paint = () => { const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, size, size); (visualStyle === 'storybook' ? drawStorybookPortrait : visualStyle === 'tabletop' ? drawTabletopPortrait : drawPortrait)(ctx, preset || 'fighter', 0, 0, size); };
  paint(); ready.then(() => { if (canvas.isConnected) paint(); }); return canvas;
}
export function scene({ visualStyle = 'pixel', variant = 'camp', episode = 'crossing-light', className = 'scene-canvas', width = 480, height = 300 } = {}) {
  const canvas = el('canvas', className); canvas.width = width; canvas.height = height; canvas.setAttribute('aria-hidden', 'true');
  const drawing = renderer(canvas, time => {
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    (visualStyle === 'storybook' ? drawStorybookScene : visualStyle === 'tabletop' ? drawTabletopScene : variant === 'chapter' ? drawChapterScene : drawCampScene)(ctx, canvas.width, canvas.height, { time, reducedMotion: reducedMotion(), scene: variant, episode });
  });
  const observer = new ResizeObserver(entries => { const rect = entries[0].contentRect; canvas.width = Math.max(1, Math.round(rect.width * devicePixelRatio)); canvas.height = Math.max(1, Math.round(rect.height * devicePixelRatio)); drawing.invalidate(); }); observer.observe(canvas);
  return { canvas, dispose() { observer.disconnect(); drawing.dispose(); } };
}
const terrainFor = (cell, legend) => {
  const def = legend?.[cell]; const kind = typeof def === 'string' ? def : def?.art || def?.type || def?.kind;
  if (kind) return ({ solid: 'wall', difficult: 'grass', open: 'floor', ground: 'floor' })[kind] || kind;
  return ({ '#': 'wall', '.': 'floor', ',': 'grass', 'g': 'grass', '~': 'water', '=': 'bridge', 'T': 'tree', '+': 'door', 'D': 'door', '>': 'stairs', 'C': 'chest', '*': 'lantern', 'r': 'ruins', '^': 'rubble' })[cell] || 'floor';
};
const movementTiles = dioramaReachable;

export function tacticalMap(game, options) {
  if (options.visualStyle === 'diorama') return dioramaMap(game, options);
  if (options.stage && options.stage !== 'play') {
    const viewport = el('div', 'map-scroll illustrated-camp');
    const drawing = scene({ visualStyle: options.visualStyle });
    viewport.appendChild(drawing.canvas);
    return { viewport, ...drawing };
  }
  let { visualStyle = 'pixel', locale, t, selection, targetId, action = 'move', zoom = 48, overview = false, version = 0, scroll, onScroll, onTile, onSelection, memberId } = options;
  const map = game.map || {}, rows = map.rows || [], width = map.width || rows[0]?.length || 16, height = map.height || rows.length || 12;
  const dpr = devicePixelRatio || 1, tileSize = Math.max(16, (overview ? Math.ceil(zoom * dpr / 16) : Math.round(zoom * dpr / 16)) * 16), cssTile = overview ? zoom : tileSize / dpr;
  const viewport = el('div', 'map-scroll'); viewport.setAttribute('aria-label', t('mapPan'));
  const canvas = el('canvas', 'tactical-canvas'); canvas.width = width * tileSize; canvas.height = height * tileSize;
  canvas.style.width = width * cssTile + 'px'; canvas.style.height = height * cssTile + 'px';
  canvas.tabIndex = 0; canvas.dataset.focus = 'tactical-map'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', t('mapLabel'));
  viewport.appendChild(canvas);
  let actors = game.actors || [], me = actors.find(actor => actor.memberId === memberId);
  const canMove = () => game.reaction?.type === 'free-movement' && game.reaction.memberId === memberId || action === 'move' && (!game.turn || game.turn.memberId === memberId) && !game.reaction;
  let cursor = selection || me?.position || { x: 1, y: 1 }, disposed = false;
  let reachable = canMove() ? movementTiles(game, me) : new Set();
  const ctx = canvas.getContext('2d');
  const tile = visualStyle === 'storybook' ? drawStorybookTile : visualStyle === 'tabletop' ? drawTabletopTile : drawTile, actorArt = visualStyle === 'storybook' ? drawStorybookActor : visualStyle === 'tabletop' ? drawTabletopActor : drawActor, scenery = visualStyle === 'storybook' ? drawStorybookMapScenery : visualStyle === 'tabletop' ? drawTabletopMapScenery : drawMapScenery;
  let lastRenderedVersion = null, renderedActors = [], renderedTurnActorId = null;
  const drawing = renderer(canvas, time => {
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const cell = rows[y]?.[x] ?? '.', terrain = typeof cell === 'object' ? cell.type || 'floor' : terrainFor(cell, map.terrainLegend);
      tile(ctx, terrain, x * tileSize, y * tileSize, tileSize, { time, reducedMotion: reducedMotion(), episode: game.episode?.id });
    }
    scenery(ctx, { episode: game.episode?.id, rows, tileSize, time, reducedMotion: reducedMotion(), game });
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
    lastRenderedVersion = version; renderedActors = actors.map(actor => ({ id: actor.id, hp: actor.hp, position: { ...actor.position } })); renderedTurnActorId = game.turn?.actorId || null;
    if (cursor) { ctx.lineWidth = Math.max(2, tileSize / 16); ctx.strokeStyle = '#0c1821'; ctx.strokeRect(cursor.x * tileSize + 3, cursor.y * tileSize + 3, tileSize - 6, tileSize - 6); ctx.strokeStyle = '#fff2bd'; ctx.strokeRect(cursor.x * tileSize + 5, cursor.y * tileSize + 5, tileSize - 10, tileSize - 10); }
  });
  // The world fills the window behind the HUD. Its padding reserves the
  // action dock, camera tools and heading, including on a narrow phone.
  function viewPoint(point, force = false) {
    const style = getComputedStyle(viewport);
    const left = parseFloat(style.paddingLeft), top = parseFloat(style.paddingTop);
    const right = viewport.clientWidth - parseFloat(style.paddingRight);
    const bottom = viewport.clientHeight - parseFloat(style.paddingBottom);
    const x = canvas.offsetLeft + point.x * cssTile, y = canvas.offsetTop + point.y * cssTile;
    if (force || x < viewport.scrollLeft + left || x + cssTile > viewport.scrollLeft + right ||
        y < viewport.scrollTop + top || y + cssTile > viewport.scrollTop + bottom) {
      viewport.scrollLeft = x + cssTile / 2 - (left + right) / 2;
      viewport.scrollTop = y + cssTile / 2 - (top + bottom) / 2;
    }
  }
  const center = point => viewPoint(point, true);
  const choose = point => { if (point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) return; cursor = point; onSelection?.(point); drawing.invalidate(); };
  const position = event => { const rect = canvas.getBoundingClientRect(); return { x: Math.floor((event.clientX - rect.left) * width / rect.width), y: Math.floor((event.clientY - rect.top) * height / rect.height) }; };
  let pointer = null, dragged = false;
  canvas.addEventListener('pointerdown', event => { pointer = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop }; dragged = false; });
  canvas.addEventListener('pointermove', event => { if (!pointer || !event.buttons) return; const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y; if (Math.abs(dx) + Math.abs(dy) > 8) { dragged = true; if (event.pointerType === 'mouse') { viewport.scrollLeft = pointer.left - dx; viewport.scrollTop = pointer.top - dy; } } });
  canvas.addEventListener('pointerup', () => { pointer = null; }); canvas.addEventListener('pointercancel', () => { pointer = null; dragged = true; });
  canvas.addEventListener('click', event => { if (dragged) return; const point = position(event); choose(point); if (point.x >= 0 && point.y >= 0 && point.x < width && point.y < height) onTile(point, { pointer: true }); });
  canvas.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (delta) { event.preventDefault(); choose({ x: Math.max(0, Math.min(width - 1, cursor.x + delta[0])), y: Math.max(0, Math.min(height - 1, cursor.y + delta[1])) }); viewPoint(cursor); }
    if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); onTile(cursor); }
  });
  viewport.addEventListener('scroll', () => onScroll?.({ left: viewport.scrollLeft, top: viewport.scrollTop }), { passive: true });
  requestAnimationFrame(() => { if (disposed) return; if (scroll) { viewport.scrollLeft = scroll.left; viewport.scrollTop = scroll.top; } else if (!overview) center(cursor); });
  // The caller remounts on style, geometry or tile-size changes only. Ordinary
  // snapshot updates retain the real scroll container and keyboard focus.
  function update(nextGame, nextOptions) {
    const prior = me;
    game = nextGame;
    ({ locale, t, selection, targetId, action, version, onScroll, onTile, onSelection, memberId } = nextOptions);
    canvas.setAttribute('aria-label', t('mapLabel')); viewport.setAttribute('aria-label', t('mapPan'));
    actors = game.actors || []; me = actors.find(actor => actor.memberId === memberId);
    reachable = canMove() ? movementTiles(game, me) : new Set();
    cursor = selection || me?.position || cursor;
    if (me && (prior?.id !== me.id || me.position.x !== prior.position.x || me.position.y !== prior.position.y)) viewPoint(cursor);
    drawing.invalidate();
  }
  return { canvas, viewport, update: options.stage ? update : undefined, center: point => center(point || me?.position || cursor), project(point) { return { x: (point.x + .5) * cssTile, y: (point.y + .5) * cssTile }; }, select(point, selectedTargetId) { cursor = point; if (selectedTargetId !== undefined) targetId = selectedTargetId; drawing.invalidate(); }, diagnostics() { return { renderer: 'canvas2d', lastRenderedVersion, actors: renderedActors, turnActorId: renderedTurnActorId, signature: JSON.stringify({ actors: renderedActors, turnActorId: renderedTurnActorId }) }; }, dispose() { disposed = true; drawing.dispose(); }, describe(point) {
    const actor = actors.find(item => item.position.x === point.x && item.position.y === point.y);
    if (actor) return t('targetAt', { name: localized(actor.name, locale), hp: actor.hp, maxHp: actor.maxHp });
    const landmark = [...game.npcs || [], ...game.interactables || []].find(item => item.position.x === point.x && item.position.y === point.y);
    return landmark ? t('selectedTarget', { name: localized(landmark.name, locale) }) : t('tile', point);
  } };
}
