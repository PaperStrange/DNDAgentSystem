import { Net } from '../net.mjs';
import { archiveLegacyStorage, setStorageIdentity, accountStorageKey } from '../identity-storage.mjs';
import { translate, localized, normalizeLocale, weaponHint } from './i18n.mjs';
import { el, glyph, lanternSeal, button, iconButton, field } from './ui.mjs';
import { scene, portrait } from './canvas.mjs';
import { createSoloClient } from './solo.mjs';
import { createViewport } from './viewport.mjs';
import { soundtrack } from './audio.mjs';
import { campMemories, goalGuide, readyForExit } from './goals.mjs';
import { approachPath } from './routes.mjs';
import { dioramaReachable } from './diorama.mjs';
import { campaignActionPayload } from '../../shared/campaign-contract.mjs';
import { renderCampaignEvent, campaignRuleError, RULE_LABELS } from '../../shared/campaign-messages.mjs';

const content = await import('../../shared/campaign-content.mjs').catch(() => ({}));
const SUMMARY = content.CAMPAIGN_SUMMARY || { title: { en: 'The Lantern Road', 'zh-CN': '灯火之路' }, episodes: [
  { id: 'prologue', level: 1, free: true, title: { en: 'A Light at the Ferry', 'zh-CN': '渡口的灯火' } },
  { id: 'orchard', level: 1, title: { en: 'The Wandering Orchard', 'zh-CN': '漂流果园' } },
  { id: 'clockhouse', level: 2, title: { en: 'The Rain Clockhouse', 'zh-CN': '雨中的钟楼' } },
  { id: 'vigil', level: 3, title: { en: 'The Sky-Seed Vigil', 'zh-CN': '守望天种' } },
] };

export function mountCampaignApp(root, net = new Net(), offline = null) {
  const storedLocale = (() => { try { return localStorage.getItem('lantern-road:locale'); } catch { return null; } })();
  const state = { visualStyle: 'diorama', soloAvailable: !!offline, previewPending: false, locale: normalizeLocale(storedLocale || navigator.language), account: null, screen: 'home', view: null,
    library: [], action: 'move', moreActions: false, targetPanel: false, spellId: '', featureId: '', featureMode: '', slotLevel: '', skill: 'perception', condition: 'blinded', damageType: 'radiant', useMagicInitiate: false, useInspiration: false, tacticalMind: false, freeMove: false, thrown: false, extraLightAttack: false, manualAllocation: false, allocation: {}, targetIds: [], weaponId: '', targetId: '', tile: null, pending: false, connected: false, error: '', errorCode: '', pilot: null, zoom: 72, mapScroll: null, overview: false };
  const checkoutRequests = new Map(), solo = offline?.client ?? createSoloClient();
  const isSolo = () => !!state.view?.solo;
  const hud = el('div', 'ui-layer');
  let replyId, replyTimer, renderFallback = false, lastEvent = null, eventTimer, reconnecting = false;
  let disposers = [], dialog = null, pendingIntent = null, previousScene = '', destroyed = false, lastNotice = '', lastNoticeAt = 0;
  const t = (key, args) => translate(state.locale, key, args);
  const local = value => localized(value, state.locale);
  const world = createViewport({ state, t, onTile: tileAction, onFallback() {
    if (destroyed || state.visualStyle !== 'diorama') return;
    renderFallback = true; state.visualStyle = 'tabletop'; render(); notice(t('fallback'), true);
  } });
  root.replaceChildren(world.node, hud);
  const campaign = () => state.view?.campaign;
  const game = () => state.view?.game;
  const ownMember = () => campaign()?.members?.find(member => member.id === state.view?.me?.id);
  const ownActor = () => game()?.actors?.find(actor => actor.memberId === state.view?.me?.id) || game()?.me;
  const isHost = () => !!state.view?.me?.isHost || campaign()?.hostId === state.view?.me?.id;
  const localeOptions = [['en', 'English'], ['zh-CN', '简体中文']];
  const appendScene = (parent, options) => { const drawing = scene({ ...options, visualStyle: state.visualStyle }); parent.appendChild(drawing.canvas); disposers.push(drawing.dispose); };
  const playerPortrait = (preset, size) => portrait(preset, size, { visualStyle: state.visualStyle });
  const withIcon = (name, label, className = '') => { const node = el('span', 'inline-icon ' + className); node.append(glyph(name), el('span', '', label)); return node; };

  function notice(message, error = false) {
    if (message === lastNotice && Date.now() - lastNoticeAt < 1200) return;
    lastNotice = message; lastNoticeAt = Date.now();
    const notices = document.getElementById('campaign-notices');
    if (!notices) return;
    const node = el('div', 'notice' + (error ? ' error' : ''), message);
    notices.appendChild(node);
    setTimeout(() => node.remove(), 5200);
  }
  function send(type, payload = {}) {
    const accepted = net.send(type, payload);
    if (!accepted) { notice(t('connectionLost'), true); return false; }
    state.pending = true; updateStatus();
    return true;
  }
  function campaignCommand(type, payload = {}) {
    return send('campaign:' + type, { campaignId: campaign()?.id, ...payload });
  }
  function clearAction() {
    state.targetId = ''; state.targetIds = []; state.tile = null; state.moreActions = false; state.targetPanel = false;
  }
  function resetActions() {
    clearAction();
    Object.assign(state, { action: 'move', spellId: '', featureId: '', featureMode: '', slotLevel: '', weaponId: '',
      useInspiration: false, useMagicInitiate: false, tacticalMind: false, freeMove: false, thrown: false,
      extraLightAttack: false, allocation: {}, manualAllocation: false });
  }
  function finishAction(followId) {
    clearAction(); state.action = 'move';
    if (followId) state.targetId = followId;
  }
  async function preview(op, payload = {}, followId) {
    if (destroyed || solo.busy || !state.soloAvailable || (op !== 'create' && !isSolo())) return;
    state.previewPending = true;
    if (op === 'create') render(); else updateStatus();
    const result = await solo.run(op, { ...payload, uiLocale: state.locale });
    if (destroyed || !result) return;
    state.previewPending = false;
    if (result.ok) {
      if (op === 'create' || op === 'reset') {
        world.reset(); resetActions(); clearFeedback(); closeDialog();
      }
      if (op === 'refresh') { reconnecting = true; resetActions(); closeDialog(); }
      if (op === 'act') finishAction(followId);
      receiveCampaign(result.view);
    } else if (result.code === 'SESSION_NOT_FOUND') {
      showHome(); notice(t('soloExpired'), true);
    } else {
      if (result.view) receiveCampaign(result.view);
      state.errorCode = result.code;
      state.error = result.code === 'SOLO_OFFLINE' ? t('soloOffline') : local(result.message) || campaignRuleError(result.code, state.locale);
      render();
      if (!isSolo() || ['camp','defeat'].includes(game()?.phase)) notice(state.error, true);
    }
  }
  function restartPreview() {
    confirmDialog(t('soloReset'), t('soloResetCopy'), () => preview('reset'));
  }
  function act(action, followId) {
    if (!campaign() || state.previewPending) return;
    try {
      const payload = campaignActionPayload(campaign().id, action);
      if (isSolo()) {
        if (state.errorCode === 'SOLO_OFFLINE') return notice(t('soloOffline'), true);
        return preview('act', { action: payload.action, memberId: state.view.me.id }, followId);
      }
      state.error = ''; state.errorCode = '';
      if (send('campaign:act', payload)) finishAction(followId);
    } catch { notice(t('failed'), true); }
  }
  function requireAccount(intent) {
    if (state.account) intent();
    else { pendingIntent = intent; authDialog(); }
  }
  function presentationKey() { return accountStorageKey('lantern-road:presentation', net.server, state.account) || 'lantern-road:presentation:guest'; }
  function loadPresentation() {
    let preference;
    try { preference = localStorage.getItem(presentationKey()); } catch {}
    state.visualStyle = ['tabletop', 'pixel'].includes(preference) ? preference : renderFallback ? 'tabletop' : 'diorama';
  }
  function changePresentation(value) {
    if (!['diorama', 'pixel', 'tabletop'].includes(value)) return;
    renderFallback = false; state.visualStyle = value;
    try { localStorage.setItem(presentationKey(), state.visualStyle); } catch {}
    render();
  }
  function presentationControl() {
    const settings = el('div', 'presentation-settings');
    settings.appendChild(field(t('visualStyle'), { name: 'visual-style', value: state.visualStyle, options: [
      ['diorama', t('dioramaStyle')], ['pixel', t('pixelStyle')], ['tabletop', t('tabletopStyle')],
    ], hint: t('visualStyleHint'), onChange: changePresentation }).wrap);
    const sound = el('section', 'sound-settings');
    const header = el('div', 'section-heading');
    header.append(el('h3', '', t('sound')), soundButton(true));
    sound.appendChild(header);
    for (const key of ['music', 'effects']) {
      const volume = field(t(key), { name: key + '-volume', type: 'range', min: 0, max: 100 });
      volume.input.value = Math.round(soundtrack.preferences()[key] * 100);
      const value = el('span', 'volume-value', volume.input.value + '%');
      volume.wrap.firstChild.append(value);
      volume.input.addEventListener('input', () => {
        value.textContent = volume.input.value + '%';
        soundtrack.set({ [key]: Number(volume.input.value) / 100 });
      });
      sound.appendChild(volume.wrap);
    }
    settings.appendChild(sound);
    return settings;
  }
  function soundButton(full = false) {
    const muted = soundtrack.preferences().muted;
    const control = (full ? button : iconButton)(t(muted ? 'unmute' : 'mute'), () => {
      soundtrack.set({ muted: !soundtrack.preferences().muted });
      const replacement = soundButton(full);
      control.replaceWith(replacement); replacement.focus({ preventScroll: true });
      for (const other of hud.querySelectorAll('[data-focus="toggle-sound"]')) {
        if (other !== replacement) other.replaceWith(soundButton());
      }
    }, { key: full ? 'sound-setting' : 'toggle-sound', className: 'sound-toggle', icon: muted ? 'silent' : 'speaker' });
    control.setAttribute('aria-pressed', String(!muted));
    return control;
  }
  function presentationDialog() { openDialog(t('presentationTitle')).appendChild(presentationControl()); }
  function changeLocale(value) {
    state.locale = normalizeLocale(value);
    try { localStorage.setItem('lantern-road:locale', state.locale); } catch {}
    document.documentElement.lang = state.locale;
    if (campaign() && !isSolo()) campaignCommand('language', { uiLocale: state.locale });
    render();
  }
  function updateStatus() {
    const pending = isSolo() ? state.previewPending : state.pending;
    const dock = hud.querySelector('.action-dock');
    if (dock) dock.setAttribute('aria-busy', String(pending));
    const status = hud.querySelector('[data-connection]');
    if (!status) return;
    const key = offline ? 'offlineDemo' : isSolo() ? 'solo' : !state.connected ? 'reconnecting' : pending ? 'saving' : campaign() ? 'saved' : 'connected';
    if (status.dataset.connection === key) return;
    status.dataset.connection = key;
    status.replaceChildren(el('span', 'status-dot' + (key === 'reconnecting' || pending ? ' waiting' : '')), el('span', '', t(key)));
  }
  function closeDialog() { const closing = dialog; dialog = null; closing?.close(); closing?.remove(); }
  function openDialog(title, copy) {
    const opener = document.activeElement, openerKey = dialog?.dataset?.opener || opener?.dataset?.focus;
    closeDialog();
    dialog = el('dialog', 'campaign-dialog');
    const head = el('div', 'dialog-heading');
    const heading = el('h2', '', title); heading.id = 'campaign-dialog-title';
    const close = button(t('close'), closeDialog, { className: 'dialog-close', icon: 'close' });
    close.querySelector('span:last-child').classList.add('visually-hidden');
    head.append(heading, close); dialog.appendChild(head); dialog.setAttribute('aria-labelledby', heading.id);
    if (copy) dialog.appendChild(el('p', 'dialog-copy', copy));
    const opened = dialog;
    if (openerKey) opened.dataset.opener = openerKey;
    opened.addEventListener('close', () => {
      opened.remove(); if (dialog === opened) dialog = null;
      requestAnimationFrame(() => {
        if (dialog || destroyed || opened.dataset.returnToMap) return;
        if (!state.account && opened.querySelector('[data-auth-error]')) pendingIntent = null;
        const target = opener?.isConnected ? opener : openerKey ? [...root.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === openerKey) : null;
        target?.focus({ preventScroll: true });
      });
    });
    document.body.appendChild(dialog); dialog.showModal();
    return dialog;
  }
  function authDialog(register = false) {
    const box = openDialog(t('authTitle'), t('authCopy'));
    const tabs = el('div', 'auth-tabs');
    tabs.append(button(t('loginTab'), () => authDialog(false), { className: 'auth-tab' + (!register ? ' active' : '') }), button(t('registerTab'), () => authDialog(true), { className: 'auth-tab' + (register ? ' active' : '') }));
    box.appendChild(tabs);
    const form = el('form', 'form-stack');
    const username = field(t('username'), { name: 'auth-username', hint: t('usernameHint') });
    username.input.autocomplete = 'username'; username.input.maxLength = 20; username.input.required = true;
    const password = field(t('password'), { name: 'auth-password', type: 'password', hint: t('passwordHint') });
    password.input.autocomplete = register ? 'new-password' : 'current-password'; password.input.minLength = 4; password.input.maxLength = 64; password.input.required = true;
    const error = el('div', 'form-error'); error.dataset.authError = ''; error.setAttribute('role', 'alert');
    const submit = button(t(register ? 'registerSubmit' : 'loginSubmit'), () => {}, { className: 'primary wide', icon: 'lantern', key: 'auth-submit' });
    submit.type = 'submit';
    form.append(username.wrap, password.wrap, error, submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!username.input.value.trim() || !password.input.value) { error.textContent = t('required'); return; }
      submit.disabled = true; error.textContent = '';
      net.login(username.input.value.trim(), password.input.value, register);
    });
    box.appendChild(form); username.input.focus();
  }
  function joinDialog(code = '') {
    if (!state.account) { pendingIntent = () => joinDialog(code); authDialog(); return; }
    const box = openDialog(t('joinTitle'), t(code ? 'inviteFilled' : 'inviteHint'));
    const form = el('form', 'form-stack');
    const input = field(t('inviteLabel'), { name: 'invite-code', value: code.toUpperCase() });
    input.input.maxLength = 16; input.input.autocomplete = 'off'; input.input.style.textTransform = 'uppercase'; input.input.required = true;
    const submit = button(t('joinSubmit'), () => {}, { className: 'primary wide', icon: 'users' }); submit.type = 'submit';
    form.append(input.wrap, submit); form.addEventListener('submit', event => { event.preventDefault(); const code = input.input.value.trim().toUpperCase(); if (!code) return notice(t('invalidCode'), true); if (send('campaign:join', { code, uiLocale: state.locale })) closeDialog(); });
    box.appendChild(form); input.input.focus();
  }
  function confirmDialog(title, copy, fn) {
    const box = openDialog(title, copy);
    const row = el('div', 'button-row'); row.append(button(t('cancel'), closeDialog), button(t('confirm'), () => { closeDialog(); fn(); }, { className: 'primary' })); box.appendChild(row);
  }
  async function copyInvite() {
    const url = new URL(location.href); url.search = ''; url.searchParams.set('invite', campaign().code); url.hash = '';
    try { await navigator.clipboard.writeText(url.href); notice(t('copied')); }
    catch { const box = openDialog(t('copyInvite'), t('inviteFallback')); const input = field(t('inviteLabel'), { value: url.href, name: 'invite-copy' }); input.input.readOnly = true; box.append(input.wrap); input.input.select(); }
  }
  function leaveSession() {
    solo.clear(); closeDialog(); clearFeedback(); resetActions(); world.reset();
    state.previewPending = false; state.view = null; state.error = ''; state.errorCode = '';
  }
  function showLibrary() {
    requireAccount(() => { leaveSession(); state.screen = 'library'; send('campaign:list'); render(); });
  }
  function showHome() {
    leaveSession(); state.screen = 'home'; if (state.account) send('campaign:list'); render();
  }
  function showGuide() { leaveSession(); state.screen = 'guide'; render(); }
  function hostAdventure() {
    if (isSolo()) showHome();
    requireAccount(() => send('campaign:create', { uiLocale: state.locale, narrationLocale: state.locale }));
  }
  function languageMenu() {
    const { input } = field(t('language'), {
      name: 'ui-language', value: state.locale, options: [['en', 'EN'], ['zh-CN', '中文']], onChange: changeLocale,
    });
    input.className = 'locale-select'; input.setAttribute('aria-label', t('language')); input.title = t('language');
    return input;
  }
  function connectionStatus() {
    const status = el('div', 'connection-status');
    status.dataset.connection = ''; status.setAttribute('role', 'status');
    return status;
  }
  function renderHeader() {
    const header = el('header', 'site-header');
    const nav = el('nav', 'header-nav'); nav.setAttribute('aria-label', t('navAdventure'));
    if (state.screen !== 'home') nav.appendChild(button(t('navAdventure'), showHome, { className: 'nav-link', icon: 'lantern', key: 'nav-home' }));
    if (!offline && !isSolo()) {
      for (const [screen, label, icon, fn] of [['library', 'navLibrary', 'tome', showLibrary], ['guide', 'navGuide', 'dice', showGuide]]) {
        const link = button(t(label), fn, { className: 'nav-link', key: 'nav-' + screen, icon });
        link.title = t(label);
        if (state.screen === screen) link.setAttribute('aria-current', 'page'); nav.appendChild(link);
      }
    }
    const controls = el('div', 'header-tools');
    controls.append(connectionStatus(), soundButton(), languageMenu(),
      iconButton(t('presentationTitle'), presentationDialog, { icon: 'gear', key: 'presentation-settings' }));
    if (!isSolo() && state.account) {
      controls.append(el('span', 'account-name', state.account), button(t('signOut'), () => net.logout(), { className: 'account-button', key: 'sign-out' }));
    } else if (!offline && !isSolo()) controls.appendChild(button(t('signIn'), () => authDialog(), { className: 'account-button', key: 'sign-in' }));
    header.append(nav, controls);
    return header;
  }
  function renderFooter() {
    const footer = el('footer', 'site-footer');
    if (offline) {
      footer.append(el('span', '', t('originalContent')), button(t('rulesLink'), () => {
        const box = openDialog(t('rulesLink'), t('guide3Copy'));
        box.appendChild(el('p', 'dialog-copy', offline.attribution));
      }, { className: 'footer-link', key: 'offline-rules' }));
      return footer;
    }
    const rules = el('a', '', t('rulesLink')); rules.href = '/rules.html';
    footer.append(el('span', '', t('originalContent')), rules);
    if (!isSolo()) footer.appendChild(button(t('privacySettings'), () => requireAccount(consentDialog), { className: 'footer-link', key: 'privacy-settings' }));
    return footer;
  }
  async function refreshPilot() {
    if (!net.token || !state.account) return null;
    const account = state.account;
    const response = await fetch(net.server + '/api/pilot/status' + (campaign()?.id ? '?campaignId=' + encodeURIComponent(campaign().id) : ''), { headers: { Authorization: 'Bearer ' + net.token } });
    if (!response.ok) throw new Error('status');
    const status = await response.json();
    if (account !== state.account) return null;
    state.pilot = status; return status;
  }
  async function consentDialog() {
    const box = openDialog(t('privacySettings'), t('consentCopy'));
    const loading = el('p', 'muted small', t('loadingPrivacy')); box.appendChild(loading);
    try {
      const status = await refreshPilot(); if (!box.isConnected || !status) return;
      loading.remove();
      const form = el('form', 'form-stack'); const label = el('label', 'choice-check consent-choice'); const check = el('input'); check.type = 'checkbox'; check.name = 'analytics-consent'; check.checked = status.analyticsConsent === true;
      label.append(check, el('span', '', t('consentLabel')));
      const feedback = el('p', 'small'); feedback.setAttribute('role', 'status');
      const save = button(t('savePrivacy'), () => {}, { className: 'primary wide', icon: 'check', key: 'save-privacy' }); save.type = 'submit';
      form.append(label, el('p', 'muted small', t('consentAccounting')), feedback, save); box.appendChild(form);
      form.addEventListener('submit', async event => {
        event.preventDefault(); save.disabled = true; const account = state.account;
        try {
          const response = await fetch(net.server + '/api/pilot/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + net.token }, body: JSON.stringify({ allowed: check.checked }) });
          const body = await response.json(); if (!response.ok || typeof body.allowed !== 'boolean') throw new Error('consent');
          if (account !== state.account) return;
          check.checked = body.allowed; if (state.pilot) state.pilot.analyticsConsent = body.allowed;
          feedback.textContent = t('privacySaved');
        } catch { feedback.textContent = t('privacyFailed'); }
        finally { save.disabled = false; }
      });
    } catch { loading.textContent = t('privacyFailed'); }
  }
  function addSummaryCards(parent) {
    const grid = el('div', 'episodes-grid');
    for (const [index, episode] of (SUMMARY.episodes || []).entries()) {
      const card = el('article', 'episode-card');
      const illustration = el('div', 'episode-illustration');
      appendScene(illustration, { variant: 'chapter', episode: episode.id, width: 320, height: 160 });
      const body = el('div', 'episode-card-body');
      body.append(el('div', 'episode-number', index === 0 || episode.free ? t('free') : t('episode', { number: index })), el('h3', '', local(episode.title)), el('p', '', local(episode.teaser) || t(index === 0 ? 'freeCopy' : 'storyCopy')));
      if (episode.estimatedMinutes) body.appendChild(el('div', 'episode-duration', t('estimated', { minutes: Array.isArray(episode.estimatedMinutes) ? episode.estimatedMinutes.join('–') : episode.estimatedMinutes })));
      card.append(illustration, body); grid.appendChild(card);
    }
    parent.appendChild(grid);
  }
  function campaignCards(parent) {
    if (!state.library.length) {
      const empty = el('div', 'empty-state'); empty.append(el('h3', '', t('noCampaigns')), el('p', '', t('noCampaignsCopy'))); parent.appendChild(empty); return;
    }
    const grid = el('div', 'saved-grid');
    for (const saved of state.library) {
      const card = el('article', 'saved-campaign');
      const chapter = saved.episode;
      card.append(el('span', 'badge ' + (saved.status === 'completed' ? 'gold' : 'dim'), t(saved.status || 'lobby')), el('h3', '', local(chapter?.title || saved.title || SUMMARY.title)));
      const meta = el('div', 'campaign-meta'); meta.append(withIcon('users', t('members', { count: saved.memberCount || saved.members?.length || 1 })), el('span', '', saved.code || ''));
      card.append(meta, button(t(saved.status === 'completed' ? 'openChronicle' : 'resume'), () => send('campaign:open', { campaignId: saved.id }), { icon: saved.status === 'completed' ? 'book' : 'lantern', key: 'open-' + saved.id }));
      grid.appendChild(card);
    }
    parent.appendChild(grid);
  }
  function homePage() {
    const main = el('main', 'title-page scene-page'); main.id = 'main';
    const crest = el('div', 'title-crest');
    const title = el('h1', 'game-title');
    title.append(el('span', 'title-first', t('heroFirst')), document.createTextNode(state.locale === 'en' ? ' ' : ''), el('span', 'title-second', t('heroSecond')));
    crest.append(lanternSeal(), title, el('p', 'tagline', t('tagline')));
    const menu = el('div', 'title-menu');
    const latest = state.account && state.library.find(item => item.status === 'active' || item.status === 'lobby');
    if (latest) menu.appendChild(button(t('continueLast') + ' · ' + local(latest.episode?.title || latest.title || SUMMARY.title), () => send('campaign:open', { campaignId: latest.id }), { key: 'open-' + latest.id, icon: 'pennant', className: 'title-resume' }));
    if (state.soloAvailable) {
      const trySolo = button(t(state.previewPending ? 'gathering' : offline ? 'offlineStart' : 'trySolo'), () => preview('create'), { key: 'try-solo', icon: 'star', className: 'menu-command primary', disabled: state.previewPending });
      const note = el('p', 'menu-hint', t(offline ? 'offlineNote' : 'soloNote')); note.id = 'solo-note'; trySolo.setAttribute('aria-describedby', note.id);
      menu.append(trySolo, note);
    }
    if (offline) {
      menu.appendChild(button(t('navGuide'), () => {
        const box = openDialog(t('navGuide'), t('offlineGuide'));
        for (const key of ['soloGuide', state.visualStyle === 'diorama' ? 'cameraHelp' : 'mapPan', 'mapKeyHelp', 'guide3Copy']) {
          box.appendChild(el('p', 'dialog-copy', t(key)));
        }
      }, { className: 'menu-command', icon: 'dice', key: 'nav-guide' }));
      main.append(crest, menu);
      return main;
    }
    const host = button(t('host'), hostAdventure, { className: 'menu-command' + (state.soloAvailable ? '' : ' primary'), icon: 'rest', key: 'create-campaign', disabled: state.previewPending });
    const join = button(t('join'), () => joinDialog(), { className: 'menu-command', icon: 'users', key: 'join-campaign', disabled: state.previewPending });
    const note = el('p', 'menu-hint', t('savedNote')); note.id = 'saved-note';
    host.setAttribute('aria-describedby', note.id); join.setAttribute('aria-describedby', note.id);
    menu.append(host, join, note); main.append(crest, menu);
    return main;
  }
  function libraryPage() {
    const main = el('main', 'page chronicle-page'); main.id = 'main';
    main.append(el('div', 'eyebrow', t('navLibrary')), el('h1', '', t('chronicleTitle')), el('p', '', t('chronicleCopy'))); campaignCards(main); return main;
  }
  function guidePage() {
    const main = el('main', 'page guide-page'); main.id = 'main';
    main.append(el('div', 'eyebrow', t('navGuide')), el('h1', '', t('guideTitle')), el('p', '', t('guideIntro')));
    const grid = el('div', 'guide-grid');
    for (let i = 1; i <= 4; i++) {
      const card = el('section', 'guide-card');
      card.append(el('div', 'guide-number', '0' + i), el('h2', '', t('guide' + i + 'Title')), el('p', '', t('guide' + i + 'Copy')));
      if (i === 1 && state.soloAvailable) card.appendChild(el('p', '', t('soloGuide')));
      if (i === 2) card.appendChild(el('p', '', t('cameraHelp')));
      grid.appendChild(card);
    }
    main.append(grid, el('h2', '', t('storyTitle')), el('p', '', t('storyCopy')));
    addSummaryCards(main); main.appendChild(el('p', 'muted small', t('supportedRules'))); return main;
  }
  function renderParty({ canKick = false, showConfirmed = false } = {}) {
    const list = el('div', 'party-list');
    for (const member of campaign()?.members || []) {
      const row = el('div', 'party-member'); const avatar = el('div', 'member-avatar'); avatar.appendChild(playerPortrait(member.presetId || 'fighter', 48));
      const info = el('div', 'member-info'); info.append(el('div', 'member-name', member.name + (member.id === state.view?.me?.id ? ' · ' + t('you') : '')), el('div', 'member-meta', [member.presetId ? t(member.presetId) : t('notReady'), member.id === campaign().hostId ? t('hostLabel') : '', member.online === false ? t('offline') : ''].filter(Boolean).join(' · ')));
      row.append(avatar, info);
      if (showConfirmed ? member.confirmed : member.ready) row.appendChild(withIcon('check', t('ready'), 'ready-dot'));
      else if (canKick && member.id !== state.view?.me?.id) row.appendChild(button(t('kick'), () => confirmDialog(t('removeTitle', { name: member.name }), '', () => campaignCommand('kick', { memberId: member.id })), { className: 'small ghost danger' }));
      list.appendChild(row);
    }
    return list;
  }
  function campPage() {
    const main = el('main', 'camp-page scene-page'); main.id = 'main';
    const chooser = el('section', 'scene-panel camp-chooser');
    chooser.append(el('div', 'eyebrow', t('campEyebrow')), el('h1', '', t('chooseTitle')));
    const current = ownMember()?.presetId;
    const cards = el('div', 'class-grid');
    for (const preset of ['fighter', 'rogue', 'cleric']) {
      const selected = current === preset;
      const card = el('button', 'class-card' + (selected ? ' selected' : ''));
      card.type = 'button'; card.dataset.focus = 'preset-' + preset; card.setAttribute('aria-pressed', String(selected));
      card.setAttribute('aria-label', t('select', { class: t(preset) }));
      const image = el('span', 'class-art'); image.appendChild(playerPortrait(preset, 160));
      card.append(image, el('span', 'class-name', t(preset)));
      if (selected) card.appendChild(glyph('check'));
      card.addEventListener('click', () => campaignCommand('preset', { presetId: preset }));
      cards.appendChild(card);
    }
    const role = el('div', 'class-notes'); role.setAttribute('aria-live', 'polite');
    if (current) role.append(el('strong', '', t(current + 'Gear') + '  ·  ' + t('classLevel')), el('p', '', t(current + 'Copy')));
    else role.appendChild(el('p', '', t('classPrompt')));
    const invitation = el('div', 'invite-panel');
    const inviteCode = el('div'); inviteCode.append(el('div', 'eyebrow', t('campCode')), el('div', 'invite-code', campaign().code));
    invitation.append(inviteCode, button(t('copyInvite'), copyInvite, { icon: 'users', key: 'copy-invite' }));
    const members = campaign().members || [];
    const allReady = members.length >= 2 && members.every(member => member.presetId && member.ready);
    const controls = el('div', 'camp-controls');
    const buttons = el('div', 'button-row');
    buttons.appendChild(button(t(ownMember()?.ready ? 'unready' : 'makeReady'), () => campaignCommand('ready', { ready: !ownMember()?.ready }), {
      className: ownMember()?.ready ? 'ghost' : 'primary', icon: 'check', disabled: !current, key: 'ready',
    }));
    if (isHost()) buttons.appendChild(button(t('start'), () => campaignCommand('start'), { className: 'primary', icon: 'arrow', disabled: !allReady, key: 'start-campaign' }));
    controls.append(buttons, el('p', '', t(members.length < 2 ? 'needParty' : !allReady ? 'waitingReady' : isHost() ? 'readyBegin' : 'waitingHost')));
    const roster = el('div', 'camp-company');
    roster.append(el('h2', '', t('partyCount', { count: members.length })), renderParty({ canKick: isHost() }));
    const language = field(t('narrationLanguage'), { name: 'narration-language', value: campaign().narrationLocale || 'en', options: localeOptions, hint: t('narrationHint'), onChange: value => campaignCommand('language', { narrationLocale: value }) });
    language.input.disabled = !isHost();
    const leave = button(t('leave'), () => confirmDialog(t('leaveTitle'), t('leaveCopy'), () => campaignCommand('leave')), { className: 'ghost wide', key: 'leave-campaign' });
    const settings = el('details', 'camp-settings');
    settings.append(el('summary', '', t('partySetup')), language.wrap, leave);
    chooser.append(cards, role, controls, invitation, roster, settings); main.appendChild(chooser);
    return main;
  }
  function actorCard(actor) {
    const member = campaign()?.members?.find(member => member.id === actor.memberId);
    const card = el('article', 'actor-card' + (game()?.turn?.actorId === actor.id ? ' current' : ''));
    const head = el('div', 'actor-heading'); const avatar = el('div', 'member-avatar'); avatar.appendChild(playerPortrait(member?.presetId || actor.presetId || actor.classId || 'fighter', 48));
    const label = el('div'); label.append(el('div', 'actor-name', local(actor.name) || member?.name), el('div', 'actor-class', [member?.presetId ? t(member.presetId) : '', t('level', { level: actor.level || game()?.me?.level || game()?.episode?.level || 1 })].filter(Boolean).join(' · '))); head.append(avatar, label);
    const health = el('div', 'actor-health'); health.append(el('span', '', t('hp')), el('span', '', `${actor.hp ?? '—'} / ${actor.maxHp ?? '—'}`));
    const ratio = Math.max(0, Math.min(1, Number(actor.hp) / Math.max(1, actor.maxHp)));
    const bar = el('div', 'health-bar' + (ratio < .3 ? ' low' : '')); const fill = el('i'); fill.style.width = ratio * 100 + '%'; bar.appendChild(fill);
    card.append(head, health, bar);
    const conditions = el('div', 'actor-conditions'); conditions.appendChild(el('span', '', t('ac') + ' ' + (actor.ac ?? '—')));
    for (const condition of actor.dead ? ['dead'] : actor.downed ? ['downed'] : actor.conditions || []) conditions.appendChild(el('span', '', typeof condition === 'string' ? t(condition) : local(condition.name) || t('noConditions')));
    card.appendChild(conditions); return card;
  }
  function resourcePanel() {
    const panel = el('section', 'resources-panel'); panel.appendChild(el('h3', '', t('resources')));
    const me = game()?.me || ownActor() || {}; const slots = me.slots || me.resources?.slots || me.spellSlots;
    const add = (label, value) => { const row = el('div', 'resource-row'); row.append(el('span', '', label), el('span', '', value)); panel.appendChild(row); };
    if (me.turn) {
      add(t('actionResource'), me.turn.actions ?? 0); add(t('bonusResource'), me.turn.bonusActions ?? 0); add(t('reactionResource'), t(me.turn.reaction ? 'available' : 'spent')); add(t('movementResource'), t('ft', { value: me.turn.movementFeet ?? 0 }));
      if (me.turn.extraNonMagicActions > 0) add(t('extraActionResource'), me.turn.extraNonMagicActions);
      if (me.turn.freeMoveFeet > 0) add(t('freeMove'), t('ft', { value: me.turn.freeMoveFeet }));
    }
    if (slots) {
      for (const [level, amount] of Object.entries(slots)) {
        if (!(me.maxSpellSlots?.[level] > 0)) continue;
        const count = typeof amount === 'number' ? amount : amount.current ?? amount.remaining ?? 0;
        add(t('spellSlots') + ' ' + level, count + ' / ' + me.maxSpellSlots[level]);
      }
    }
    const hitDice = me.hitDice?.remaining ?? me.hitDice?.available ?? me.hitDice ?? me.resources?.hitDice;
    if (hitDice !== undefined && typeof hitDice !== 'object') add(t('hitDiceAvailable'), hitDice + ' / ' + (me.hitDice?.max || me.level));
    for (const [resource, count] of Object.entries(me.resources || {})) if (me.maxResources?.[resource] > 0) add(t(resource), count + ' / ' + me.maxResources[resource]);
    if (me.heroicInspiration) add(t('inspiration'), t('available'));
    if (me.ammo?.arrows > 0) add(t('arrows'), me.ammo.arrows);
    if (me.concentration) add(t('concentration'), local(game()?.actionCatalog?.spells?.find(spell => spell.id === (me.concentration.spellId || me.concentration.id))?.label) || t('active'));
    panel.appendChild(button(t('rest'), restDialog, { className: 'small ghost wide', icon: 'rest', disabled: game()?.phase === 'combat' || me.dead || me.hp <= 0, key: 'rest' })); return panel;
  }
  function logText(entry) {
    return renderCampaignEvent(entry, state.locale, game()?.actors || []);
  }
  function journal({ full = false } = {}) {
    const panel = el('section', full ? 'chronicle-paper' : 'journal-panel');
    if (!full) { const head = el('div', 'journal-header'); head.append(glyph('book'), el('h2', '', t('journal'))); panel.appendChild(head); }
    const entries = el('div', full ? 'chronicle-entries' : 'journal-entries'); entries.tabIndex = 0; entries.setAttribute('role', 'region'); entries.setAttribute('aria-label', t('journal'));
    const logs = game()?.chronicle || [];
    if (!logs.length) entries.appendChild(el('p', 'muted small', t('noEvents')));
    for (const entry of full ? logs : logs.slice(-12).reverse()) { const text = logText(entry); if (text) entries.appendChild(el('p', 'journal-entry' + (entry.important ? ' important' : ''), text)); }
    panel.appendChild(entries); return panel;
  }
  function targetLabel(target) { return local(target.name || target.title || target.text) || t('target'); }
  function targetDistance(target) {
    const from = game()?.me?.position, to = target?.position;
    return from && to ? Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y)) * 5 : null;
  }
  function targetDetail(target) {
    const distance = targetDistance(target);
    const pieces = [targetLabel(target), target.hp == null ? '' : `${target.hp}/${target.maxHp} ${t('hp')}`, distance == null ? '' : t('ft', { value: distance }), ...(target.conditions || []).map(condition => t(condition))];
    return pieces.filter(Boolean).join(' · ');
  }
  function targetsFor(action = state.action) {
    const current = game(); if (!current) return [];
    if (action === 'interact') return [...current.npcs || [], ...current.interactables || [], ...(current.map?.exit ? [{ id: 'exit', name: t(current.episode.id === 'sky-seed-vigil' ? 'finishVigil' : 'nextChapter'), position: current.map.exit.position || current.map.exit }] : [])];
    if (action === 'help') return (current.actors || []).filter(actor => actor.kind === 'monster' && !actor.dead && actor.hp > 0);
    if (action === 'potion' || action === 'initiative-swap') return (current.actors || []).filter(actor => actor.kind === 'player' && !actor.dead && (action !== 'initiative-swap' || actor.memberId !== state.view.me.id));
    if (action === 'attack') return (current.actors || []).filter(actor => actor.kind === 'monster' && !actor.dead && actor.hp > 0);
    if (action === 'cast' || action === 'feature') {
      const definition = action === 'cast' ? abilities().find(item => item.id === state.spellId) : features().find(item => item.id === state.featureId);
      const mode = action === 'feature' && state.featureId === 'divine-spark' && state.featureMode === 'damage' ? 'enemy' : definition?.target;
      if (mode === 'landmark') return [...current.npcs || [], ...current.interactables || []].filter(item => item.checks?.some(check => check.available && check.mode === state.featureMode));
      return (current.actors || []).filter(actor => !actor.dead && (mode === 'self' ? actor.memberId === state.view.me.id : mode === 'enemy' ? actor.kind === 'monster' : ['ally', 'other-ally'].includes(mode) ? actor.kind === 'player' && (mode !== 'other-ally' || actor.memberId !== state.view.me.id) : true));
    }
    return (current.actors || []).filter(actor => !actor.dead);
  }
  function abilities() {
    if (game()?.actionCatalog?.spells) return game().actionCatalog.spells;
    const me = game()?.me || {};
    const spells = me.spells || me.spellcasting?.spells || [];
    return (Array.isArray(spells) ? spells : Object.entries(spells).map(([id, value]) => typeof value === 'object' ? { id, ...value } : { id, name: id })).map(spell => typeof spell === 'string' ? { id: spell, name: spell } : spell);
  }
  function features() { return game()?.actionCatalog?.features || []; }
  function selectedAction(target) {
    if (state.action === 'interact') return interactionDialog(target);
    const action = { type: state.action, targetId: target.id };
    if (state.action === 'cast') {
      action.spellId = state.spellId || abilities()[0]?.id;
      if (!action.spellId) return notice(t('failed'), true);
      delete action.targetId; action.targetIds = state.targetIds.length ? state.targetIds : [target.id];
      if (state.slotLevel) action.slotLevel = Number(state.slotLevel);
      if (state.useMagicInitiate) action.useMagicInitiate = true;
      if (action.spellId === 'guidance') action.skill = state.skill;
      if (['blindness-deafness', 'lesser-restoration'].includes(action.spellId)) action.condition = state.condition;
    }
    if (state.action === 'feature') {
      action.featureId = state.featureId || features()[0]?.id;
      if (action.featureId === 'fast-hands') return checkDialog(target, true);
      if (state.featureMode) action.mode = state.featureMode;
      if (action.featureId === 'divine-spark' && state.featureMode === 'damage') action.damageType = state.damageType;
      if (['turn-undead', 'preserve-life'].includes(action.featureId)) { action.targetIds = state.targetIds.length ? state.targetIds : [target.id]; delete action.targetId; }
      if (action.featureId === 'turn-undead') delete action.targetIds;
      if (action.featureId === 'preserve-life' && state.manualAllocation) action.allocation = Object.fromEntries(action.targetIds.map(id => [id, Math.max(0, Math.min(15, Number(state.allocation[id]) || 0))]));
    }
    if (state.action === 'attack') {
      if (state.weaponId) action.weaponId = state.weaponId;
      if (state.thrown) action.thrown = true;
      if (state.extraLightAttack) action.extraLightAttack = true;
      if (state.useInspiration && game()?.me?.heroicInspiration) action.useInspiration = true;
    }
    act(action);
  }
  function tileAction(point, input) {
    if (state.previewPending || !game()) return;
    state.tile = point;
    if (game().reaction?.type === 'free-movement' && game().reaction.memberId === state.view.me.id) return act({ type: 'move', x: point.x, y: point.y, freeMove: true });
    if (game().reaction) return;
    if (state.action === 'move') {
      const me = ownActor();
      const landmark = targetsFor('interact').find(target => input?.entityId ? target.id === input.entityId :
        target.position?.x === point.x && target.position?.y === point.y);
      if (input?.pointer && game().phase === 'exploration' && landmark) {
        // A pointer hits a raised figure, not the ground beneath it. Keyboard
        // movement keeps exact cell selection for deliberate positioning.
        if (adjacent(landmark) && landmark.choices?.length) return interactionDialog(landmark);
        return showTarget(landmark);
      }
      if (landmark && me?.position.x === point.x && me.position.y === point.y) return interactionDialog(landmark);
      return act({ type: 'move', x: point.x, y: point.y, ...(state.freeMove && game()?.me?.turn?.freeMoveFeet > 0 ? { freeMove: true } : {}) });
    }
    const target = targetsFor().find(target => target.position?.x === point.x && target.position?.y === point.y);
    if (target) selectedAction(target);
    else notice(t('chooseTarget'));
  }
  function adjacent(target) {
    const from = ownActor()?.position, to = target?.position;
    return from && to && Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y)) <= 1;
  }
  function showTarget(target) {
    if (!target?.position) return;
    if (dialog) dialog.dataset.returnToMap = 'true';
    closeDialog(); clearAction();
    state.tile = target.position; state.targetId = target.id; state.action = 'move';
    // Leave overview through the camera before the renderer rebuilds markers.
    world.center(target.position); render();
    world.map.canvas.focus({ preventScroll: true });
  }
  function npcPortrait(id) {
    const preset = { 'p0-cook': 'tavi', 'p0-keeper': 'oru' }[id];
    if (!preset || state.visualStyle !== 'diorama') return null;
    const avatar = el('span', 'speaker-portrait');
    avatar.appendChild(playerPortrait(preset, 140)); return avatar;
  }
  function interactionDialog(target) {
    if (target.id === 'exit' && !readyForExit(game())) return objectivesDialog();
    if (!adjacent(target)) {
      const box = openDialog(targetLabel(target), t('adjacentHint'));
      box.appendChild(button(t('locate'), () => showTarget(target), { className: 'wide primary', icon: 'center', key: 'find-target' }));
      return;
    }
    const choices = target.choices || [];
    if (!choices.length) return act({ type: 'interact', targetId: target.id });
    const box = openDialog(targetLabel(target) || t('dialogueTitle'));
    const conversation = el('div', 'dialogue-speaker'), speaker = npcPortrait(target.id);
    if (speaker) conversation.appendChild(speaker);
    const reply = game().chronicle?.findLast(entry => entry.args?.targetId === target.id && entry.reply);
    conversation.appendChild(el('p', '', local(reply?.reply || target.dialogue || target.description || target.greeting || target.text)));
    box.appendChild(conversation);
    const list = el('div', 'dialogue-choices');
    for (const choice of choices) {
      const selected = reply?.args?.choiceId === choice.id;
      list.appendChild(button(local(choice.text || choice.label || choice.title) || t('chooseDialogue'), () => {
        closeDialog(); act({ type: 'interact', targetId: target.id, choiceId: choice.id });
      }, { icon: selected ? 'check' : 'arrow', disabled: choice.available === false || target.resolved, key: 'choice-' + choice.id }));
    }
    box.appendChild(list);
    if (target.checks?.length) box.appendChild(button(t('tryCheck'), () => checkDialog(target), { className: 'ghost wide', icon: 'search', key: 'open-check', disabled: !target.checks.some(check => check.available) }));
  }
  function checkDialog(target, fast = false) {
    const box = openDialog(targetLabel(target), t('checkCopy')); const checks = (target.checks || []).filter(check => !fast || check.mode === state.featureMode);
    if (game()?.me?.heroicInspiration) box.appendChild(checkbox(t('useInspiration'), 'useInspiration'));
    if (game()?.me?.features?.includes('tactical-mind')) box.appendChild(checkbox(t('tacticalMind'), 'tacticalMind'));
    const list = el('div', 'dialogue-choices');
    for (const check of checks) list.appendChild(button(local(check.label || check.title) || t('tryCheck'), () => { closeDialog(); act({ type: fast ? 'feature' : 'check', ...(fast ? { featureId: 'fast-hands', mode: check.mode } : {}), targetId: target.id, checkId: check.id, ...(state.useInspiration && game()?.me?.heroicInspiration ? { useInspiration: true } : {}), ...(state.tacticalMind && game()?.me?.features?.includes('tactical-mind') ? { tacticalMind: true } : {}) }); }, { icon: 'search', disabled: !check.available, key: 'check-' + check.id })); box.appendChild(list);
  }
  function waitDialog() {
    const box = openDialog(t('waitTitle'), t('waitCopy')); const hours = field(t('hours'), { type: 'number', name: 'wait-hours', value: '8', min: 1, max: 24 });
    box.append(hours.wrap, button(t('wait'), () => { const value = Math.max(1, Math.min(24, Math.floor(Number(hours.input.value) || 1))); closeDialog(); act({ type: 'wait', hours: value }); }, { className: 'primary wide', icon: 'rest', key: 'confirm-wait' }));
  }
  function restDialog() {
    const box = openDialog(t('restTitle'), t('restHint'));
    const available = game()?.me?.hitDice?.available || 0;
    const spend = field(t('hitDice'), { type: 'number', name: 'hit-dice', value: String(Math.min(1, available)), min: 0, max: available, hint: t('hitDiceRemaining', { count: available }) });
    const row = el('div', 'button-row'); row.append(button(t('shortRest'), () => { const hitDice = Math.max(0, Math.min(available, Number(spend.input.value) || 0)); closeDialog(); act({ type: 'rest', kind: 'short', hitDice }); }, { icon: 'rest', key: 'short-rest' }), button(t('longRest'), () => { closeDialog(); act({ type: 'rest', kind: 'long' }); }, { className: 'primary', icon: 'campfire', key: 'long-rest' })); box.append(spend.wrap, el('div', 'divider'), row);
  }
  function actionDock() {
    const dock = el('section', 'action-dock'); dock.setAttribute('aria-label', t('yourTurn'));
    function clearAttackError() {
      // Keep transport, refresh and turn errors visible while editing a shot.
      if (!['target-out-of-range', 'NO_SIGHT', 'INVALID_TARGET', 'ammunition-empty', 'weapon-unavailable', 'weapon-dropped', 'light-attack-unavailable'].includes(state.errorCode)) return;
      state.error = ''; state.errorCode = '';
      dock.querySelector('.action-error')?.remove();
    }
    dock.setAttribute('aria-busy', String(state.pending));
    const current = game(); const turnActor = current.actors?.find(actor => actor.id === current.turn?.actorId);
    const mine = current.phase !== 'combat' || current.turn?.memberId === state.view.me.id;
    const locked = !!current.reaction || !mine || ownActor()?.dead || ownActor()?.downed;
    const controls = el('div', 'action-buttons'), additional = el('div', 'action-extra');
    controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', t('actionPrompt'));
    const catalog = current.actionCatalog?.actions || ['dodge', 'disengage', 'dash', 'help', 'search'].map(id => ({ id }));
    const actionIcons = { dodge: 'shield', disengage: 'arrow', dash: 'move', help: 'hand', search: 'search', hide: 'search', stand: 'arrow', potion: 'rest', 'initiative-swap': 'users' };
    const actions = [
      { id: 'move', icon: 'steps' }, { id: 'attack', icon: 'crossed' },
      ...(abilities().length ? [{ id: 'cast', icon: 'star' }] : []),
      ...(features().length ? [{ id: 'feature', icon: 'shield' }] : []),
      { id: 'interact', icon: 'voice' },
      ...catalog.map(item => ({ ...item, icon: actionIcons[item.id] || 'hand' })),
      { id: 'rest', icon: 'rest' }, ...(current.phase !== 'combat' ? [{ id: 'wait', icon: 'hourglass' }] : []),
    ].filter(item => current.phase !== 'camp' || ['cast','potion','rest','wait'].includes(item.id));
    const primary = new Set(['move','attack','cast','feature','interact']);
    for (const definition of actions) {
      const { id: type, icon } = definition;
      const main = current.phase === 'camp' || primary.has(type);
      if (!main && !state.moreActions) continue;
      const targeted = ['move', 'attack', 'cast', 'feature', 'help', 'interact', 'potion', 'initiative-swap', 'search', 'hide'].includes(type);
      const command = button(local(definition.label) || t(type), () => {
        if (type === 'rest') return restDialog();
        if (type === 'wait') return waitDialog();
        if (!targeted) return act({ type });
        state.action = type; state.targetPanel = type !== 'move'; state.moreActions = false; state.targetId = ''; state.targetIds = [];
        if (type === 'move') state.tile = ownActor()?.position || null;
        if (type === 'interact') state.targetId = nearbyTarget()?.id || '';
        render();
      }, { className: 'action-button' + (state.action === type ? ' selected' : ''), icon, disabled: (locked && type !== 'initiative-swap' && !(type === 'wait' && current.phase !== 'combat') && !(type === 'move' && current.reaction?.type === 'free-movement' && current.reaction.memberId === state.view.me.id)) || definition.available === false || (type === 'cast' && !abilities().length) || (type === 'feature' && !features().length) || (type === 'rest' && current.phase === 'combat'), key: 'action-' + type });
      if (targeted) command.setAttribute('aria-pressed', String(state.action === type));
      command.title = local(definition.label) || t(type);
      (main ? controls : additional).appendChild(command);
    }
    if (current.phase !== 'camp') {
      const more = button(t(state.moreActions ? 'lessActions' : 'moreActions'), () => {
        state.moreActions = !state.moreActions; state.targetPanel = false;
        state.action = 'move'; state.targetId = ''; state.targetIds = []; render();
      }, { className: 'action-button secondary-toggle', icon: 'more', key: 'more-actions' });
      more.setAttribute('aria-expanded', String(state.moreActions)); controls.appendChild(more);
    }
    if (state.moreActions && additional.childElementCount) dock.appendChild(additional);
    dock.appendChild(controls);
    if (state.action === 'move' && current.me?.turn?.freeMoveFeet > 0) dock.appendChild(checkbox(t('freeMove'), 'freeMove'));
    if (state.targetPanel && ['search','hide'].includes(state.action) && !locked) {
      const options = el('div', 'action-targets');
      if (current.me?.heroicInspiration) options.appendChild(checkbox(t('useInspiration'), 'useInspiration'));
      if (current.me?.features?.includes('tactical-mind')) options.appendChild(checkbox(t('tacticalMind'), 'tacticalMind'));
      options.appendChild(button(t(state.action), () => act({ type: state.action, ...(state.useInspiration && current.me.heroicInspiration ? { useInspiration: true } : {}), ...(state.tacticalMind && current.me.features?.includes('tactical-mind') ? { tacticalMind: true } : {}) }), { className: 'primary small', key: 'use-' + state.action })); dock.appendChild(options);
    }
    if (state.targetPanel && ['attack','cast','feature','help','interact','potion','initiative-swap'].includes(state.action) && (!locked || state.action === 'initiative-swap' && !current.reaction)) {
      const choices = el('div', 'action-targets');
      let definition;
      if (state.action === 'cast') {
        const available = abilities(); if (!available.some(spell => spell.id === state.spellId)) state.spellId = available[0]?.id || '';
        definition = available.find(item => item.id === state.spellId);
        const spell = field(t('spell'), { name: 'action-spell', value: state.spellId, options: available.map(spell => [spell.id, local(spell.label || spell.name || spell.title) || spell.id]), onChange: value => { state.spellId = value; state.targetIds = []; state.targetId = ''; state.slotLevel = ''; state.useMagicInitiate = false; render(); } }); choices.appendChild(spell.wrap);
        if (definition?.level > 0) {
          const slots = Object.entries(current.me?.spellSlots || {}).filter(([level]) => Number(level) >= definition.level && current.me?.maxSpellSlots?.[level] > 0);
          if (!slots.some(([level]) => level === state.slotLevel)) state.slotLevel = slots[0]?.[0] || String(definition.level);
          const slot = field(t('slotLevel'), { name: 'spell-slot', value: state.slotLevel, options: slots.map(([level, amount]) => [level, t('slotOption', { level, amount: typeof amount === 'number' ? amount : amount.current ?? amount.remaining ?? 0 })]), onChange: value => { state.slotLevel = value; state.targetIds = []; render(); } }); choices.appendChild(slot.wrap);
          if (definition.freeCastAvailable) {
            const free = el('label', 'choice-check'); const check = el('input'); check.type = 'checkbox'; check.checked = state.useMagicInitiate; check.addEventListener('change', () => { state.useMagicInitiate = check.checked; }); free.append(check, el('span', '', t('freeCast'))); choices.appendChild(free);
          }
        }
        if (state.spellId === 'guidance') choices.appendChild(field(t('skill'), { name: 'spell-skill', value: state.skill, options: ['acrobatics','animal-handling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleight-of-hand','stealth','survival'].map(id => [id, t('skill-' + id)]), onChange: value => { state.skill = value; } }).wrap);
        if (['blindness-deafness', 'lesser-restoration'].includes(state.spellId)) choices.appendChild(field(t('condition'), { name: 'spell-condition', value: state.condition, options: (state.spellId === 'blindness-deafness' ? ['blinded','deafened'] : ['blinded','deafened','poisoned','paralyzed']).map(id => [id, t(id)]), onChange: value => { state.condition = value; } }).wrap);
      }
      if (state.action === 'feature') {
        const available = features(); if (!available.some(item => item.id === state.featureId)) state.featureId = available[0]?.id || '';
        definition = available.find(item => item.id === state.featureId);
        choices.appendChild(field(t('feature'), { name: 'action-feature', value: state.featureId, options: available.map(item => [item.id, local(item.label || item.name) || item.id]), onChange: value => { state.featureId = value; state.featureMode = ''; state.targetIds = []; state.targetId = ''; render(); } }).wrap);
        if (definition?.modes?.length) {
          if (!definition.modes.some(mode => mode.id === state.featureMode)) state.featureMode = definition.modes[0].id;
          choices.appendChild(field(t('mode'), { name: 'feature-mode', value: state.featureMode, options: definition.modes.map(mode => [mode.id, local(mode.label)]), onChange: value => { state.featureMode = value; state.targetId = ''; render(); } }).wrap);
        }
        if (state.featureId === 'divine-spark' && state.featureMode === 'damage') choices.appendChild(field(t('damageType'), { name: 'feature-damage', value: state.damageType, options: ['radiant','necrotic'].map(id => [id, t(id)]), onChange: value => { state.damageType = value; } }).wrap);
      }
      const targets = targetsFor();
      if (state.action === 'attack' && current.actionCatalog?.weapons?.length) {
        const weapons = current.actionCatalog.weapons;
        function selectWeapon(id) {
          state.weaponId = id; state.thrown = false; state.extraLightAttack = false;
        }
        if (!weapons.some(weapon => weapon.id === state.weaponId)) selectWeapon(weapons[0].id);
        choices.appendChild(field(t('weapon'), { name: 'action-weapon', value: state.weaponId, options: weapons.map(weapon => [weapon.id, local(weapon.label || weapon.name)]), onChange: value => { selectWeapon(value); clearAttackError(); render(); } }).wrap);
        const weapon = weapons.find(item => item.id === state.weaponId);
        const hint = el('p', 'range-hint');
        hint.setAttribute('role', 'status');
        function updateWeaponHint() {
          const distance = targetDistance(targets.find(target => target.id === state.targetId));
          const guidance = weaponHint(state.locale, weapon, state.thrown, distance);
          hint.textContent = guidance?.summary || '';
          if (guidance?.warning) hint.appendChild(el('strong', 'weapon-warning', guidance.warning));
        }
        const checks = [['useInspiration', t('useInspiration'), current.me?.heroicInspiration], ['thrown', t('throwWeapon'), weapon?.thrown || ['javelin','dagger'].includes(state.weaponId)], ['extraLightAttack', t('extraLightAttack'), weapon?.light]];
        for (const [key, label, visible] of checks) if (visible) {
          choices.appendChild(checkbox(label, key, () => { clearAttackError(); updateWeaponHint(); }));
        }
        updateWeaponHint();
        choices.appendChild(hint);
      }
      const maxTargets = state.action === 'cast' && Number(state.slotLevel) > definition?.level ? definition?.maxUpcastTargets ?? definition?.maxTargets ?? 1 : definition?.maxTargets ?? (state.action === 'feature' && state.featureId === 'preserve-life' ? 5 : 1);
      if (maxTargets > 1) {
        const group = el('fieldset', 'multi-targets'); group.appendChild(el('legend', '', t('targetsMax', { count: maxTargets })));
        for (const target of targets) { const label = el('label', 'choice-check'); const check = el('input'); check.type = 'checkbox'; check.dataset.targetId = target.id; check.checked = state.targetIds.includes(target.id); check.addEventListener('change', () => { if (check.checked && state.targetIds.length >= maxTargets) { check.checked = false; return; } state.targetIds = check.checked ? [...state.targetIds, target.id] : state.targetIds.filter(id => id !== target.id); }); label.append(check, el('span', '', targetLabel(target))); group.appendChild(label); } choices.appendChild(group);
        if (state.featureId === 'preserve-life' && state.action === 'feature') {
          const mode = field(t('healingAllocation'), { name: 'healing-allocation', value: state.manualAllocation ? 'manual' : 'auto', options: [['auto', t('automatic')], ['manual', t('manualAllocation')]], onChange: value => { state.manualAllocation = value === 'manual'; render(); } }); choices.appendChild(mode.wrap);
          if (state.manualAllocation) for (const target of targets) choices.appendChild(field(targetLabel(target), { name: 'allocation-' + target.id, type: 'number', value: String(state.allocation[target.id] || 0), min: 0, max: 15, onChange: value => { state.allocation[target.id] = Number(value); } }).wrap);
        }
      } else if (maxTargets !== 0) {
        if (definition?.target === 'self') state.targetId = targets[0]?.id || '';
        const target = field(t('target'), { name: 'action-target', value: state.targetId, options: [['', t('chooseTarget')], ...targets.map(item => [item.id, targetDetail(item)])], onChange: value => {
          if (state.action === 'attack') clearAttackError();
          state.targetId = value;
          const position = targets.find(item => item.id === value)?.position;
          state.tile = position || null;
          render(); if (position) world.center(position);
        } }); choices.appendChild(target.wrap);
      }
      const range = definition?.rangeFeet || (['interact', 'help', 'potion'].includes(state.action) ? 5 : null);
      if (range) choices.appendChild(el('p', 'range-hint', t('rangeHint', { range })));
      choices.appendChild(button(t('useAction'), () => { const target = maxTargets === 0 ? ownActor() : targets.find(item => item.id === (state.targetIds[0] || state.targetId)); if (target) selectedAction(target); else notice(t('chooseTarget')); }, { className: 'small', disabled: definition?.available === false, key: 'use-target-action' })); dock.appendChild(choices);
    }
    if (turnActor?.kind === 'monster') controls.appendChild(button(t('enemyAdvance'), () => act({ type: 'enemy-turn' }), {
      className: 'primary turn-commit', icon: 'hourglass', disabled: !!current.reaction, key: 'enemy-turn',
    }));
    else if (current.phase === 'combat') controls.appendChild(button(t('endturn'), () => act({ type: 'endturn' }), {
      className: 'primary turn-commit', icon: 'hourglass', disabled: !!current.reaction || !mine || ownActor()?.dead, key: 'endturn',
    }));
    const flyout = dock.querySelector('.action-targets, .action-extra');
    if (flyout) {
      flyout.classList.add('action-flyout');
      flyout.prepend(iconButton(t('clearSelection'), () => {
        clearAction(); state.action = 'move'; render();
        hud.querySelector('[data-focus="action-move"]')?.focus({ preventScroll: true });
      }, { className: 'flyout-close', icon: 'close', key: 'close-action' }));
    }
    if (state.error) {
      const error = el('div', 'action-error'); error.setAttribute('role', 'alert');
      error.appendChild(el('p', '', state.error));
      if (state.errorCode === 'SOLO_OFFLINE') {
        error.appendChild(button(t('refreshParty'), () => preview('refresh'), { className: 'small', icon: 'turnRight', key: 'refresh-party' }));
      } else error.appendChild(iconButton(t('close'), () => { state.error = ''; render(); }, { className: 'ghost small', icon: 'close', key: 'dismiss-error' }));
      dock.appendChild(error);
    }
    return dock;
  }
  function checkbox(label, key, onChange) {
    const wrap = el('label', 'choice-check');
    const input = el('input'); input.type = 'checkbox'; input.checked = !!state[key]; input.dataset.focus = 'option-' + key;
    input.addEventListener('change', () => { state[key] = input.checked; onChange?.(); });
    wrap.append(input, el('span', '', label)); return wrap;
  }
  function reactionBanner() {
    const reaction = game()?.reaction; if (!reaction) return null;
    const swap = reaction.type === 'initiative-swap';
    if (reaction.type === 'free-movement') {
      const box = el('section', 'reaction-banner'); box.setAttribute('role', 'alert'); box.append(el('p', '', t('freeMovementPrompt', { feet: reaction.feet || 15 })));
      if (reaction.memberId === state.view.me.id) box.append(button(t('move'), () => { state.action = 'move'; state.freeMove = true; render(); root.querySelector('.tactical-canvas')?.focus(); }, { className: 'primary', icon: 'move', key: 'reaction-move' }), button(t('declineReaction'), () => act({ type: 'reaction', reactionId: reaction.id, accept: false }), { className: 'ghost', key: 'reaction-decline' }));
      return box;
    }
    const box = el('section', 'reaction-banner'); box.setAttribute('role', 'alert');
    const copy = el('div'); copy.append(el('h3', '', t(swap ? 'swapTitle' : 'reactionTitle')), el('p', '', reaction.memberId === state.view.me.id ? local(reaction.text) || t(swap ? 'swapCopy' : 'reactionCopy') : t('waitingReaction', { name: campaign().members.find(member => member.id === reaction.memberId)?.name || '' })));
    box.appendChild(copy);
    if (reaction.memberId === state.view.me.id) { const actions = el('div', 'button-row'); actions.append(button(t(swap ? 'swapAccept' : 'useReaction'), () => act({ type: 'reaction', reactionId: reaction.id, accept: true }), { className: 'primary', icon: swap ? 'users' : 'sword', key: 'reaction-accept' }), button(t(swap ? 'swapDecline' : 'declineReaction'), () => act({ type: 'reaction', reactionId: reaction.id, accept: false }), { className: 'ghost', key: 'reaction-decline' })); box.appendChild(actions); }
    return box;
  }
  function adventureMenu() {
    const box = openDialog(t('menu'), isSolo() ? t('soloMenu') : '');
    box.appendChild(presentationControl());
    const help = el('details', 'menu-help');
    help.append(el('summary', '', t('navGuide')), el('p', '', t('mapKeyHelp')),
      el('p', '', t(state.visualStyle === 'diorama' ? 'cameraHelp' : 'mapPan')), el('p', '', t('guide3Copy')));
    if (isSolo()) help.appendChild(el('p', '', t('soloGuide')));
    box.appendChild(help);
    const options = el('div', 'dialogue-choices');
    if (isSolo()) {
      options.append(button(t('soloReset'), restartPreview, { icon: 'turnRight', key: 'solo-reset' }),
        button(t('soloReturn'), () => confirmDialog(t('soloLeave'), t('soloLeaveCopy'), showHome), { icon: 'door', key: 'solo-home' }));
    } else {
      options.append(button(t('navAdventure'), showHome, { icon: 'lantern' }), button(t('navLibrary'), showLibrary, { icon: 'tome' }),
        button(t('privacySettings'), consentDialog, { icon: 'shield' }), button(t('signOut'), () => net.logout(), { className: 'ghost' }));
    }
    box.appendChild(options);
  }
  function characterDialog(actor) {
    const box = openDialog(local(actor.name), t('characterDetails'));
    box.appendChild(actorCard(actor));
    if (actor.memberId === state.view.me.id) box.appendChild(resourcePanel());
  }
  function journalDialog() {
    const box = openDialog(t('journal'));
    box.appendChild(journal({ full: true }));
    const goal = game()?.privateGoal;
    if (goal) { const secret = el('details', 'private-goal'); secret.append(el('summary', '', t('privateGoal')), el('p', '', local(goal.title)), el('p', '', local(goal.description || goal.text)), el('p', 'small', t('privateHint'))); box.appendChild(secret); }
  }
  const exitTarget = () => targetsFor('interact').find(item => item.id === 'exit');
  function nearbyTarget() {
    const nearby = targetsFor('interact').filter(adjacent);
    if (readyForExit(game())) {
      const exit = nearby.find(item => item.id === 'exit');
      if (exit) return exit;
    }
    return nearby.find(item => item.id !== 'exit' && (!item.resolved || item.checks?.some(check => check.available)));
  }
  function objectivesDialog() {
    const box = openDialog(t('objective'), local(game().episode.title));
    const panel = el('div', 'objective-guide');
    box.appendChild(panel);
    fillGoals(panel);
  }
  function fillGoals(panel) {
    const current = game(), { rows, next } = goalGuide(current);
    const focus = panel.contains(document.activeElement) && document.activeElement.dataset.focus;
    const scroll = dialog.scrollTop;
    const goals = el('div', 'objective-list');
    for (const step of rows) {
      const { objective, target, done, total } = step;
      const label = local(objective.title || objective.text);
      if (target) {
        const row = button(label, () => showTarget(target), { icon: target.kind === 'monster' ? 'crossed' : 'center', className: 'objective-item', key: 'locate-' + objective.id });
        row.dataset.targetId = target.id;
        row.title = t('locate') + ' · ' + targetLabel(target);
        if (step === next) row.setAttribute('aria-current', 'step');
        const detail = [step === next ? t('showNext') : '', targetLabel(target), total > 1 ? t('partsDone', { done, total }) : ''];
        row.lastElementChild.appendChild(el('span', 'objective-detail', detail.filter(Boolean).join(' · ')));
        goals.appendChild(row);
      } else {
        const row = el('div', 'objective-item' + (objective.complete ? ' complete' : ''));
        row.append(glyph(objective.complete ? 'check' : 'lantern'), el('span', '', label));
        if (objective.complete) row.appendChild(el('span', 'visually-hidden', t('completed')));
        goals.appendChild(row);
      }
    }
    panel.replaceChildren(goals);
    if (readyForExit(current)) panel.appendChild(button(t('showExit'), () => showTarget(exitTarget()), { className: 'primary wide', icon: 'arrow', key: 'locate-exit' }));
    else panel.appendChild(el('p', 'muted', t('objectiveTip')));
    // A party member may finish a goal or move a foe with this sheet open.
    dialog.scrollTop = scroll;
    if (focus) {
      const same = [...panel.querySelectorAll('[data-focus]')].find(button => button.dataset.focus === focus);
      const active = same || panel.querySelector('[aria-current]') || panel.querySelector('button') || dialog.querySelector('.dialog-close');
      active.focus({ preventScroll: true });
      active.scrollIntoView({ block: 'nearest' });
    }
  }
  function clearFeedback() {
    clearTimeout(replyTimer); clearTimeout(eventTimer); replyId = null; lastEvent = null;
  }
  function trackFeedback(previous, next) {
    const last = previous?.chronicle?.at(-1);
    if (!last || !next || previous.episode.id !== next.episode.id) { clearFeedback(); return; }
    const fresh = next.chronicle.filter(entry => entry.id > last.id);
    // Preserve the line in the journal, but make room for the new fight's
    // initiative and action feedback as soon as exploration ends.
    if ((previous.phase !== 'combat' && next.phase === 'combat') ||
        fresh.some(entry => entry.key === 'story.choice')) clearFeedback();
    const reply = fresh.findLast(entry => entry.reply);
    if (reply) {
      replyId = reply.id;
      clearTimeout(replyTimer);
      replyTimer = setTimeout(() => { replyId = null; hud.querySelector('.road-reply')?.remove(); }, 14000);
    }
    const outcome = fresh.findLast(entry => /^rules\.(attack|attack-roll|damage|heal|spell-cast|death-save|second-wind|ability-check)$/.test(entry.key) || entry.key === 'challenge.complete');
    if (outcome) {
      lastEvent = outcome; clearTimeout(eventTimer);
      eventTimer = setTimeout(() => { lastEvent = null; hud.querySelector('.turn-result')?.remove(); }, 6200);
    }
  }
  function replyBanner(reply) {
    const box = el('section', 'road-reply'); box.setAttribute('role', 'status');
    const avatar = npcPortrait(reply.args.targetId); if (avatar) box.appendChild(avatar);
    const line = el('div');
    line.append(el('strong', '', local(reply.args?.name)), el('p', '', local(reply.reply))); box.appendChild(line);
    box.appendChild(iconButton(t('close'), () => { replyId = null; box.remove(); }, { key: 'dismiss-reply', icon: 'close' }));
    return box;
  }
  function initiativeDialog() {
    const current = game(), box = openDialog(t('initiativeOrder'));
    const list = el('ol', 'initiative-list');
    for (const id of current.initiative || []) {
      const actor = current.actors.find(item => item.id === id); if (!actor || actor.dead) continue;
      const item = el('li', actor.id === current.turn?.actorId ? 'current' : '', local(actor.name));
      if (actor.id === current.turn?.actorId) item.setAttribute('aria-current', 'step');
      list.appendChild(item);
    }
    box.appendChild(list);
  }
  function playHeading(current) {
    const heading = el('header', 'adventure-heading'), chapter = el('div', 'chapter-title'), words = el('div');
    words.append(el('h1', '', t('brand')), el('div', 'location', local(current.episode.place || current.episode.title)));
    chapter.append(lanternSeal(), words);
    const turnActor = current.actors.find(actor => actor.id === current.turn?.actorId);
    const ownTurn = current.turn?.memberId === state.view.me.id, combat = current.phase === 'combat';
    const turnLabel = combat ? ownTurn ? t('yourTurn') : t(turnActor?.kind === 'monster' ? 'enemyTurnName' : 'waitingTurn', { name: local(turnActor?.name) }) : t(isSolo() ? 'solo' : 'exploring');
    const details = el('div', 'world-details');
    const situation = combat ? button(turnLabel, initiativeDialog, { className: 'turn-label', icon: 'crossed', key: 'initiative' }) : withIcon('star', turnLabel, 'turn-label');
    if (current.turn?.round) situation.appendChild(el('span', 'turn-round', t('round', { number: current.turn.round })));
    if (combat) situation.title = t('initiativeOrder');
    const completed = current.objectives?.filter(item => item.complete).length || 0;
    const goals = button(t('objectivesShort'), objectivesDialog, { icon: 'pennant', key: 'open-objectives' });
    goals.appendChild(el('span', 'goal-count', completed + '/' + (current.objectives?.length || 0)));
    const journal = button(t('journalShort'), journalDialog, { icon: 'tome', key: 'open-journal' });
    const menu = button(t('menu'), adventureMenu, { icon: 'gear', key: 'play-menu' });
    for (const command of [goals, journal, menu]) command.title = command.textContent;
    details.append(goals, journal, languageMenu(), menu);
    heading.append(chapter, situation, details);
    if (!isSolo()) heading.appendChild(connectionStatus());
    return heading;
  }
  function partyStrip(current) {
    const party = el('div', 'party-strip'), actors = current.actors.filter(actor => actor.kind === 'player');
    party.setAttribute('role', 'group'); party.setAttribute('aria-label', t('party'));
    party.style.setProperty('--party-size', actors.length);
    for (const actor of actors) {
      const mine = actor.memberId === state.view.me.id;
      const canSelect = isSolo() && !mine && !current.reaction;
      const name = local(actor.name), status = actor.dead ? t('dead') : actor.downed ? t('downed') : '';
      const chip = button('', () => {
        if (canSelect) preview('select', { memberId: actor.memberId });
        else characterDialog(actor);
      }, { className: 'party-chip' + (current.turn?.actorId === actor.id ? ' current' : '') + (mine ? ' mine' : ''), key: 'party-' + actor.id });
      chip.replaceChildren();
      chip.title = t(canSelect ? 'soloSwitch' : 'inspectHero', { name });
      const away = !isSolo() && !mine && campaign().members.some(member => member.id === actor.memberId && member.online === false);
      if (away) chip.title += ' · ' + t('partyOffline');
      // Keep the visible name and HP in the button's accessible name. Extra
      // context belongs after the numbers so voice commands match the card.
      const description = [t('hp'), t(actor.classId), mine && t(isSolo() ? 'currentHero' : 'you'), chip.title].filter(Boolean);
      const avatar = el('span', 'party-portrait'); avatar.appendChild(playerPortrait(actor.classId, 130));
      if (away) {
        const badge = el('span', 'party-chip-offline', t('partyOffline'));
        badge.setAttribute('aria-hidden', 'true');
        avatar.appendChild(badge);
      }
      const info = el('span', 'party-chip-info');
      const label = el('span', 'party-chip-name', name), row = el('span', 'party-vitals');
      row.append(el('span', 'party-chip-health', actor.hp + '/' + actor.maxHp));
      const bar = el('span', 'health-bar' + (actor.hp / actor.maxHp < .3 ? ' low' : ''));
      const fill = el('i'); fill.style.width = Math.max(0, Math.min(100, actor.hp / actor.maxHp * 100)) + '%'; bar.appendChild(fill); row.appendChild(bar);
      info.append(label, row);
      if (mine) chip.appendChild(glyph('star'));
      if (status) chip.appendChild(el('span', 'party-chip-condition', status));
      chip.append(avatar, info, el('span', 'visually-hidden', description.join(' · '))); party.appendChild(chip);
    }
    return party;
  }
  function actionRibbon(current) {
    state.approachPath = [];
    const me = current.me;
    if (current.phase === 'combat') {
      if (current.turn?.memberId === me?.memberId && me?.turn) return el('div', 'action-instruction budget', t('actionBudget', {
        actions: (me.turn.actions || 0) + (me.turn.extraNonMagicActions || 0), bonus: me.turn.bonusActions || 0, movement: me.turn.movementFeet || 0,
      }));
      return null;
    }
    if (state.targetPanel || state.moreActions) return null;
    const focused = state.action === 'move' && targetsFor('interact').find(item => item.id === state.targetId);
    if (focused && !adjacent(focused)) {
      state.approachPath = approachPath(current, focused, dioramaReachable(current, ownActor()));
      const stop = state.approachPath.at(-1);
      if (stop) return button(t('walkToward', { name: targetLabel(focused) }), () => {
        if (state.pending || state.previewPending) return;
        act({ type: 'move', x: stop.x, y: stop.y }, focused.id);
      }, { icon: 'move', className: 'action-instruction nearby-action', key: 'approach-target' });
    }
    const next = focused && adjacent(focused) ? focused : nearbyTarget();
    if (next) return button(t('interact') + ' · ' + targetLabel(next), () => interactionDialog(next), { icon: 'voice', className: 'action-instruction nearby-action', key: 'nearby-target' });
    const { next: step } = goalGuide(current);
    const opening = current.episode.index === 0 && !current.chronicle.some(item => item.key === 'rules.move' || item.key === 'story.choice');
    const departure = ['ferryHere', 'orchardExit', 'clockExit', 'vigilExit'][current.episode.index];
    const done = readyForExit(current);
    const goal = done ? t(departure || 'nextChapterHint') : opening ? t('firstStop') : step?.hint ? t(step.hint) : local(step?.objective.title) || t('objectivesShort');
    const target = done ? exitTarget() : step?.target;
    const hint = button(goal, () => target ? showTarget(target) : objectivesDialog(), { icon: 'pennant', className: 'action-instruction', key: 'track-goal' });
    if (target) hint.dataset.targetId = target.id;
    hint.title = t(target ? 'locate' : 'objectivesShort'); return hint;
  }
  function adventurePage() {
    const current = game(), main = el('main', 'adventure-page world-first'); main.id = 'main';
    main.appendChild(playHeading(current));
    const reaction = reactionBanner();
    const reply = current.chronicle.find(entry => entry.id === replyId);
    if (reaction) main.appendChild(reaction);
    else if (reply) main.appendChild(replyBanner(reply));
    else if (lastEvent) {
      const outcome = el('div', 'turn-result', logText(lastEvent)); outcome.setAttribute('role', 'status'); main.appendChild(outcome);
    }
    main.appendChild(world.cameraButtons());
    const consoleRow = el('div', 'party-and-actions'), actions = el('div', 'play-controls');
    consoleRow.appendChild(partyStrip(current));
    const position = current.me?.position;
    for (const link of current.traversals || []) if (position && [link.from, link.to].some(point => point.x === position.x && point.y === position.y)) {
      actions.appendChild(button(local(link.label || link.name) || t('traverse'), () => act({ type: 'traverse', traversalId: link.id }), { icon: 'arrow', className: 'traversal-control', key: 'traverse-' + link.id }));
    }
    const ribbon = actionRibbon(current);
    if (ribbon) actions.appendChild(ribbon);
    actions.appendChild(actionDock());
    consoleRow.appendChild(actions); main.appendChild(consoleRow);
    return main;
  }
  async function beginPurchase() {
    const access = campaign()?.access;
    if (!access?.purchaseAvailable) return notice(t('purchaseUnavailable'));
    notice(t('purchasePending'));
    try {
      if (!checkoutRequests.has(campaign().id)) checkoutRequests.set(campaign().id, crypto.randomUUID());
      const response = await fetch(net.server + '/api/pilot/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + net.token }, body: JSON.stringify({ campaignId: campaign().id, requestId: checkoutRequests.get(campaign().id) }) });
      const body = await response.json();
      if (body.alreadyPaid) { campaignCommand('open'); return; }
      if (!response.ok || !body.url) throw new Error(body.error || body.message || 'checkout');
      const url = new URL(body.url); if (url.protocol !== 'https:') throw new Error('Invalid checkout URL');
      location.assign(url.href);
    } catch { notice(t('purchaseUnavailable'), true); }
  }
  function unlockPanel() {
    const box = el('section', 'unlock-card'); box.append(el('div', 'eyebrow', t('hostPays')), el('h2', '', t('unlockTitle')), el('p', '', t('unlockCopy')));
    const offer = campaign()?.access?.offer || {};
    if (Number.isSafeInteger(offer.amountCents)) box.appendChild(el('div', 'unlock-price', new Intl.NumberFormat(state.locale, { style: 'currency', currency: offer.currency || 'USD' }).format(offer.amountCents / 100)));
    box.appendChild(el('p', 'small', t('hostedRun')));
    if (isHost()) box.appendChild(button(t(campaign().access?.availableRuns > 0 ? 'usePurchased' : 'unlock'), campaign().access?.availableRuns > 0 ? () => campaignCommand('advance') : beginPurchase, { className: 'primary', icon: 'lantern', disabled: campaign().access?.availableRuns > 0 ? !campaign().members.every(member => member.confirmed) : !campaign()?.access?.purchaseAvailable, key: 'unlock-campaign' }));
    else box.appendChild(el('p', 'small', t('notEntitled')));
    if (!campaign()?.access?.purchaseAvailable && !(campaign().access?.availableRuns > 0)) box.appendChild(el('p', 'small', t('purchaseUnavailable')));
    return box;
  }
  function milestonePage() {
    const main = el('main', 'milestone-page scene-page'); main.id = 'main';
    const defeated = game()?.phase === 'defeat', completed = campaign()?.status === 'completed' || game()?.phase === 'ended';
    const chapter = game().episode;
    const hero = el('section', 'milestone-hero'), buttons = el('div', 'button-row');
    hero.append(lanternSeal(), el('div', 'eyebrow', t(defeated ? 'storyRecap' : chapter.index === 0 ? 'prologueEnd' : 'chapterEnd')),
      el('h1', '', defeated ? t('defeatTitle') : completed ? t('campaignComplete') : local(chapter.title)),
      el('p', 'outro', defeated ? t('defeatCopy') : local(chapter.outro) || t('campRestCopy')));
    // Reedwake already has a decision-specific summary from the server.
    const memories = campMemories(game());
    if (completed && memories.length) {
      const list = el('ol', 'camp-memories');
      const icons = { 'road-charter': 'lantern', 'orchard-route': 'pennant', 'rain-allocation': 'hourglass', 'road-pattern': 'star' };
      for (const { key, message } of memories) {
        const item = el('li');
        item.dataset.decision = key;
        item.append(glyph(icons[key]), el('span', '', t(message)));
        list.appendChild(item);
      }
      hero.append(el('h2', 'memory-heading', t('campChoices')), list);
    } else if (!defeated) {
      const decision = chapter.index > 0 && memories[0];
      const summary = decision ? t(decision.message) : local(chapter.summary);
      if (summary) {
        const note = el('p', 'camp-summary', summary);
        if (decision) note.dataset.decision = decision.key;
        hero.appendChild(note);
      }
    }
    buttons.append(button(t('downloadChronicle'), downloadChronicle, { icon: 'tome', key: 'download-chronicle' }),
      button(t('journalShort'), journalDialog, { icon: 'pennant', key: 'open-journal' }));
    hero.appendChild(buttons); main.appendChild(hero);
    if (isSolo()) {
      main.classList.add('solo-ending');
      const after = el('div', 'ending-actions');
      if (state.errorCode === 'SOLO_OFFLINE') {
        after.append(el('p', 'muted', t('soloOffline')),
          button(t('refreshParty'), () => preview('refresh'), { className: 'wide', icon: 'turnRight', key: 'refresh-party' }));
      }
      after.append(el('p', 'muted', t('noPermanentSave')),
        button(t('soloReplay'), () => preview('reset'), { className: 'primary wide', icon: 'turnRight', key: 'solo-replay', disabled: state.previewPending }),
        ...(!offline ? [button(t('newParty'), hostAdventure, { className: 'wide', icon: 'users', key: 'create-campaign' })] : []),
        button(t('soloReturn'), showHome, { className: 'ghost wide', icon: 'door', key: 'solo-home' }));
      main.appendChild(after);
      return main;
    }
    if (defeated) main.appendChild(button(t('newAdventure'), () => send('campaign:create', { uiLocale: state.locale, narrationLocale: state.locale }), { className: 'primary', icon: 'lantern', key: 'new-adventure' }));
    if (completed || defeated) {
      main.append(button(t('backHome'), showLibrary, { className: 'primary', icon: 'arrow' }), journal({ full: true })); return main;
    }
    const grid = el('div', 'milestone-grid'); const growth = el('section', 'panel'); const advancement = game()?.advancement;
    growth.append(el('h2', '', t('growthTitle')), el('p', 'muted small', t('growthCopy')));
    if (advancement?.targetLevel) growth.appendChild(el('span', 'badge gold', t('level', { level: advancement.targetLevel })));
    const changes = el('ul', 'growth-list'); for (const change of Array.isArray(advancement?.changes) ? advancement.changes : advancement?.changes ? [advancement.changes] : []) changes.appendChild(el('li', '', local(change.text || change))); growth.appendChild(changes);
    const levelPreview = advancement?.previews?.find(item => item.id === game()?.me?.id);
    if (levelPreview?.hpIncrease) changes.appendChild(el('li', '', t('hpIncrease', { value: levelPreview.hpIncrease })));
    for (const feature of levelPreview?.newFeatures || []) changes.appendChild(el('li', '', local(RULE_LABELS[feature]) || t(feature)));
    for (const [level, maximum] of Object.entries(levelPreview?.maxSpellSlots || {})) if (maximum > (game()?.me?.maxSpellSlots?.[level] || 0)) changes.appendChild(el('li', '', t('newSpellSlots', { level, value: maximum })));
    growth.appendChild(button(t(ownMember()?.confirmed ? 'growthConfirmed' : 'confirmGrowth'), () => campaignCommand('level-confirm'), { className: 'primary wide', icon: 'check', disabled: ownMember()?.confirmed, key: 'level-confirm' }));
    const company = el('section', 'panel'); company.append(el('h3', '', t('party')), renderParty({ showConfirmed: true }));
    const allConfirmed = campaign().members?.every(member => member.confirmed);
    company.appendChild(el('p', 'muted small', t('waitingGrowth')));
    if (isHost()) company.appendChild(button(t('continueRoad'), () => campaignCommand('advance'), { className: 'primary wide', icon: 'arrow', disabled: !allConfirmed || campaign().access?.allowed === false && !(campaign().access?.availableRuns > 0), key: 'advance-campaign' }));
    grid.append(growth, company); main.appendChild(grid);
    main.appendChild(resourcePanel()); const campActions = actionDock(); campActions.classList.add('camp-action-dock'); main.appendChild(campActions);
    if (campaign().access?.allowed === false) main.appendChild(unlockPanel());
    main.append(el('div', 'divider'), journal({ full: true })); return main;
  }
  function downloadChronicle() {
    const memories = game().episode.index > 0 ? campMemories(game()).map(({ message }) => t(message)) : [];
    const text = [t('brand'), '', local(game().episode.title), '',
      ...(memories.length ? [t('campChoices'), ...memories, ''] : []),
      ...game().chronicle.map(logText).filter(Boolean)].join('\n');
    const href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })); const link = el('a'); link.href = href; link.download = 'the-lantern-road-chronicle.txt'; link.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function render() {
    if (destroyed) return;
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset?.focus : null;
    const scrollPositions = [...hud.querySelectorAll('.chronicle-entries,.action-flyout')].map(node => [node.classList[0], node.scrollTop]);
    const expanded = [...hud.querySelectorAll('details[open]')].map(node => node.className);
    disposers.forEach(dispose => dispose()); disposers = [];
    document.documentElement.lang = state.locale;
    document.documentElement.dataset.visualStyle = root.dataset.visualStyle = state.visualStyle;
    document.title = t('brand') + ' · ' + t('subtitle');
    // The viewport is a sibling of the interface. It stays attached through
    // incoming snapshots, control changes and visits to the campfire.
    let page, sceneKey = state.screen, stage = 'welcome';
    if (state.screen === 'guide') page = guidePage();
    else if (state.screen === 'library') page = libraryPage();
    else if (state.view?.campaign) {
      if (campaign().status === 'lobby' || !game()) { page = campPage(); stage = sceneKey = 'lobby'; }
      else if (['camp','ended','defeat'].includes(game()?.phase) || campaign().status === 'completed') { page = milestonePage(); stage = sceneKey = 'camp'; }
      else { page = adventurePage(); stage = sceneKey = 'play'; }
    } else page = homePage();
    const playing = stage === 'play', changed = previousScene !== sceneKey;
    root.dataset.screen = sceneKey;
    root.classList.toggle('is-playing', playing);
    page.tabIndex = -1;
    if (playing) hud.replaceChildren(page);
    else hud.replaceChildren(renderHeader(), page, renderFooter());
    if (!changed) {
      for (const node of hud.querySelectorAll('details')) if (expanded.includes(node.className)) node.open = true;
      for (const [name, scroll] of scrollPositions) {
        const node = hud.querySelector('.' + name); if (node) node.scrollTop = scroll;
      }
    }
    world.show(stage);
    soundtrack.sync(game() || null, campaign()?.id || null);
    updateStatus();
    if (previousScene && changed) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (!dialog) page.focus({ preventScroll: true });
    } else if (focused && !dialog) {
      [...root.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === focused)?.focus({ preventScroll: true });
    }
    previousScene = sceneKey;
  }
  function receiveCampaign(view) {
    if (destroyed || !view?.campaign) return;
    const changedChapter = view.campaign.id !== campaign()?.id || view.game?.episode?.id !== game()?.episode?.id;
    const changedContext = changedChapter || view.game?.phase !== game()?.phase;
    if (reconnecting) world.restore();
    if (changedChapter || reconnecting) clearFeedback();
    else trackFeedback(game(), view.game);
    reconnecting = false;
    if (changedContext || view.me?.id !== state.view?.me?.id) resetActions();
    if (changedChapter) world.reset();
    state.view = view; state.screen = 'campaign'; state.pending = false;
    if (!view.solo && view.me?.uiLocale) state.locale = normalizeLocale(view.me.uiLocale);
    state.error = ''; state.errorCode = '';
    if (changedContext) closeDialog();
    const goals = dialog?.querySelector('.objective-guide');
    if (goals) fillGoals(goals);
    render();
  }
  net.onHello = message => {
    if (destroyed) return;
    state.account = message.account || null; state.connected = true; state.pending = false;
    setStorageIdentity(net.server, state.account); loadPresentation();
    if (isSolo() || state.previewPending) { updateStatus(); return; }
    closeDialog();
    if (state.account) {
      const intent = pendingIntent; pendingIntent = null;
      const query = new URLSearchParams(location.search);
      if (intent) intent();
      else if (query.get('campaign') || campaign()?.id) send('campaign:open', { campaignId: query.get('campaign') || campaign().id });
      else if (query.get('invite')) joinDialog(query.get('invite'));
      else send('campaign:list');
      if (query.get('purchase') === 'success' && query.get('campaign')) {
        fetch(net.server + '/api/pilot/status?campaignId=' + encodeURIComponent(query.get('campaign')), { headers: { Authorization: 'Bearer ' + net.token } }).then(response => response.json()).then(() => send('campaign:open', { campaignId: query.get('campaign') })).catch(() => notice(t('purchasePending')));
      }
    }
    else if (new URLSearchParams(location.search).get('invite')) joinDialog(new URLSearchParams(location.search).get('invite'));
    render();
  };
  net.onIdentityChange = identity => {
    if (destroyed) return;
    if (state.account !== identity.account) {
      state.library = []; state.pilot = null;
      if (!isSolo() && !state.previewPending) { leaveSession(); state.screen = 'home'; }
    }
    state.account = identity.account; setStorageIdentity(identity.server, identity.account); loadPresentation();
  };
  net.onCampaign = view => { if (!isSolo() && !state.previewPending) receiveCampaign(view); };
  net.onCampaignLibrary = view => {
    state.library = view?.campaigns || []; state.pending = false;
    if (!isSolo() && !state.previewPending) render();
  };
  net.onState = () => {}; // The legacy prototype sends a lobby snapshot on hello; its UI stays isolated.
  net.onAuthOk = () => {};
  net.onAuthError = message => {
    if (isSolo() || state.previewPending || destroyed) return;
    state.pending = false;
    if (!dialog?.querySelector('[data-auth-error]')) authDialog();
    const target = dialog?.querySelector('[data-auth-error]'); if (target) target.textContent = state.locale === 'zh-CN' ? message : t('authFailed');
    const submit = dialog?.querySelector('[type="submit"]'); if (submit) submit.disabled = false;
  };
  net.onError = message => { state.pending = false; updateStatus(); const text = state.locale === 'en' && /[\u3400-\u9fff]/.test(message) ? t('failed') : message; if (game()) { state.error = text; render(); } else notice(text, true); };
  net.onAck = message => { state.pending = net.pending.size > 0; updateStatus(); if (!message.ok && message.msg) { state.errorCode = message.code; state.error = campaignRuleError(message.code, state.locale) || t('failed'); if (game()) render(); else notice(state.error, true); } };
  const keydown = event => {
    if (event.key !== 'Escape' || dialog) return;
    if (state.targetPanel || state.moreActions || state.action !== 'move') {
      clearAction(); state.action = 'move'; render();
      hud.querySelector('[data-focus="action-move"]')?.focus({ preventScroll: true });
    } else if (state.error && state.errorCode !== 'SOLO_OFFLINE') { state.error = ''; render(); }
  };
  document.addEventListener('keydown', keydown);
  loadPresentation(); render();
  let statusTimer, heartbeat;
  if (!offline) {
    statusTimer = setInterval(() => {
      const connected = net.ws?.readyState === 1;
      if (!connected && state.connected && !isSolo()) { soundtrack.stop(); reconnecting = true; }
      state.connected = connected;
      updateStatus();
    }, 1500);
    heartbeat = setInterval(() => net.send('ping'), 25000);
    const featureServer = net.server;
    solo.features(featureServer).then(available => {
      if (destroyed || !available || net.server !== featureServer) return;
      state.soloAvailable = true;
      if (['home', 'guide'].includes(state.screen)) render();
    });
    if (!net.server) {
      const box = openDialog(t('serverTitle'), t('serverHint')); const address = field(t('serverAddress'), { name: 'server-address', placeholder: 'https://your-server.example' }); box.append(address.wrap, button(t('serverConnect'), () => { if (net.setServer(address.input.value)) closeDialog(); }, { className: 'primary wide' }));
    } else net.connect();
    const query = new URLSearchParams(location.search);
    if (['cancel', 'cancelled'].includes(query.get('purchase'))) notice(t('purchaseCancel'));
  }
  return {
    state, receiveCampaign, render, get map() { return world.map; },
    destroy() {
      destroyed = true; solo.clear(); world.dispose(); soundtrack.stop(); clearFeedback();
      disposers.forEach(dispose => dispose()); clearInterval(statusTimer); clearInterval(heartbeat);
      document.removeEventListener('keydown', keydown); closeDialog(); hud.remove();
    },
  };
}

const root = document.getElementById('campaign-app');
if (root && !root.hasAttribute('data-portable')) {
  archiveLegacyStorage();
  window.__campaignApp = mountCampaignApp(root);
}
