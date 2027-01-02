import { el, iconButton, button } from './ui.mjs';
import { tacticalMap } from './canvas.mjs';
import { reedwakePreview } from '../../shared/reedwake.mjs';

const limits = style => style === 'diorama' ? [32, 112] : [32, 64];

// Keep the GPU surface connected while the party, dock and dialogs change.
// Native scroll and camera coordinates are intentionally separate for each view.
export function createViewport({ state, t, onTile, onFallback }) {
  const node = el('section', 'world-stage');
  const frame = el('div', 'map-frame'), announcement = el('div', 'map-announcement');
  announcement.setAttribute('role', 'status');
  node.append(frame, announcement);
  const cameras = new Map();
  let map = null, key = '', stage, announcementTimer, oldMember, chapter, tools, style, restoring = false;

  function remember() {
    if (style) cameras.set(style, { zoom: state.zoom, overview: state.overview, scroll: state.mapScroll });
  }
  function reset() {
    cameras.clear(); oldMember = null; chapter = null;
    state.overview = false; state.mapScroll = null;
  }
  function onCamera(camera) {
    if (stage !== 'play') return;
    state.mapScroll = camera;
    state.overview = !!camera.overview;
    if (Number.isFinite(camera.zoom)) state.zoom = camera.zoom;
    syncTools();
  }
  function onSelection(point) {
    if (stage !== 'play') return;
    state.tile = point;
    announcement.textContent = map.describe(point);
    clearTimeout(announcementTimer);
    announcementTimer = setTimeout(() => { announcement.textContent = ''; }, 3200);
  }
  function syncTools() {
    if (!tools) return;
    const [min, max] = limits(style);
    tools.querySelector('[data-focus="zoom-out"]').disabled = state.zoom <= min && !state.overview;
    tools.querySelector('[data-focus="zoom-in"]').disabled = state.zoom >= max && !state.overview;
    tools.querySelector('[data-focus="map-overview"]')?.setAttribute('aria-pressed', String(state.overview));
  }
  function center(point) {
    if (!map || stage !== 'play') return;
    if (state.overview) { state.overview = false; map.setOverview?.(false); }
    map.center(point);
    syncTools();
  }
  function cameraButtons() {
    tools = el('div', 'map-tools');
    tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', t('mapZoom'));
    for (const [label, symbol, delta] of [['zoomIn', '+', 16], ['zoomOut', '−', -16]]) {
      const command = button(symbol, () => {
        const [min, max] = limits(style);
        state.zoom = Math.max(min, Math.min(max, (state.overview ? 72 : state.zoom) + delta));
        state.overview = false;
        if (map.setZoom) map.setZoom(state.zoom);
        else { state.mapScroll = null; show(stage); }
        syncTools();
      }, { className: 'map-zoom-button', key: delta > 0 ? 'zoom-in' : 'zoom-out' });
      command.setAttribute('aria-label', t(label)); command.title = t(label); tools.appendChild(command);
    }
    if (style === 'diorama') {
      tools.append(
        iconButton(t('rotateLeft'), () => map.rotate(-Math.PI / 6), { icon: 'turnLeft', key: 'rotate-left' }),
        iconButton(t('rotateRight'), () => map.rotate(Math.PI / 6), { icon: 'turnRight', key: 'rotate-right' }),
        iconButton(t('overview'), () => {
          state.overview = !state.overview;
          map.setOverview(state.overview);
          syncTools();
        }, { icon: 'overview', key: 'map-overview' })
      );
    }
    tools.append(iconButton(t('centerMap'), () => center(), { icon: 'center', key: 'center-map' }));
    syncTools();
    return tools;
  }
  function show(nextStage) {
    const view = state.view, playing = nextStage === 'play';
    const chapterKey = playing && view?.campaign?.id + '/' + view?.game?.episode?.id;
    if (chapter !== chapterKey) { reset(); chapter = chapterKey; }
    if (style !== state.visualStyle) {
      remember();
      style = state.visualStyle;
      const camera = cameras.get(style);
      state.zoom = camera?.zoom || (style === 'diorama' ? 72 : 48);
      state.overview = !!camera?.overview; state.mapScroll = camera?.scroll || null;
    }
    stage = nextStage;
    if (!playing) tools = null;
    const roster = stage === 'lobby' || stage === 'camp' ? view?.campaign?.members : undefined;
    const memberId = stage !== 'welcome' ? view?.me?.id : null;
    const game = playing || stage === 'camp' ? view.game : reedwakePreview(roster, memberId);
    const options = {
      stage, roster, memberId, restoring, presetId: roster?.find(member => member.id === memberId)?.presetId,
      visualStyle: style, locale: state.locale, t, version: view?.campaign?.version || 0,
      action: state.action, selection: state.tile || game?.me?.position, targetId: state.targetId,
      approachPath: playing ? state.approachPath : [],
      zoom: state.zoom, overview: state.overview, scroll: state.mapScroll,
      onScroll: value => { state.mapScroll = value; }, onCamera,
      onTile: (point, input) => { if (stage === 'play') onTile(point, input); }, onSelection,
    };
    restoring = false;
    const nextKey = style === 'diorama' ? style : playing ? [style, chapter, state.zoom, game.map.rows.join('')].join('|') : style + '|camp';
    node.setAttribute('aria-label', playing ? t('mapLabel') : t('locationName'));
    if (map && key === nextKey) map.update?.(game, options);
    else {
      map?.dispose();
      key = nextKey;
      const failed = () => {
        if (map === current && style === 'diorama') onFallback();
      };
      options.onFallback = () => queueMicrotask(failed);
      const current = map = tacticalMap(game, options);
      frame.replaceChildren(map.viewport);
      map.ready?.then(ok => { if (ok === false) failed(); }, failed);
    }
    map.canvas.classList.toggle('tactical-canvas', playing);
    if (playing) {
      map.canvas.tabIndex = 0;
      map.canvas.removeAttribute('aria-hidden');
      map.canvas.setAttribute('aria-label', t('mapLabel'));
      if (oldMember && memberId !== oldMember) center(game.me?.position);
      oldMember = memberId;
    } else {
      map.canvas.removeAttribute('tabindex');
      map.canvas.setAttribute('aria-hidden', 'true');
    }
    if (!playing || !state.tile) announcement.textContent = '';
  }
  function dispose() {
    clearTimeout(announcementTimer); map?.dispose();
    node.remove(); map = null;
  }
  return { node, show, center, cameraButtons, reset, restore() { restoring = true; }, dispose, get map() { return map; } };
}
