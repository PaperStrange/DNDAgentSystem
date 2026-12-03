import { Net } from '../net.mjs';
import { archiveLegacyStorage, setStorageIdentity, accountStorageKey } from '../identity-storage.mjs';
import { translate, localized, normalizeLocale } from './i18n.mjs';
import { el, glyph, button, field } from './ui.mjs';
import { scene, portrait, tacticalMap } from './canvas.mjs';
import { campaignActionPayload } from '../../shared/campaign-contract.mjs';
import { renderCampaignEvent, campaignRuleError, RULE_LABELS } from '../../shared/campaign-messages.mjs';

const content = await import('../../shared/campaign-content.mjs').catch(() => ({}));
const SUMMARY = content.CAMPAIGN_SUMMARY || { title: { en: 'The Lantern Road', 'zh-CN': '灯火之路' }, episodes: [
  { id: 'prologue', level: 1, free: true, title: { en: 'A Light at the Ferry', 'zh-CN': '渡口的灯火' } },
  { id: 'orchard', level: 1, title: { en: 'The Wandering Orchard', 'zh-CN': '漂流果园' } },
  { id: 'clockhouse', level: 2, title: { en: 'The Rain Clockhouse', 'zh-CN': '雨中的钟楼' } },
  { id: 'vigil', level: 3, title: { en: 'The Sky-Seed Vigil', 'zh-CN': '守望天种' } },
] };

export function mountCampaignApp(root, net = new Net()) {
  const storedLocale = (() => { try { return localStorage.getItem('lantern-road:locale'); } catch { return null; } })();
  const state = { visualStyle: 'pixel', locale: normalizeLocale(storedLocale || navigator.language), account: null, screen: 'home', view: null,
    library: [], action: 'move', moreActions: false, targetPanel: false, spellId: '', featureId: '', featureMode: '', slotLevel: '', skill: 'perception', condition: 'blinded', damageType: 'radiant', useMagicInitiate: false, useInspiration: false, tacticalMind: false, freeMove: false, thrown: false, extraLightAttack: false, manualAllocation: false, allocation: {}, targetIds: [], weaponId: '', targetId: '', tile: null, pending: false, connected: false, error: '', errorCode: '', pilot: null, zoom: 48, mapScroll: null };
  const checkoutRequests = new Map();
  let disposers = [], dialog = null, pendingIntent = null, previousScene = '', destroyed = false, lastNotice = '', lastNoticeAt = 0;
  const t = (key, args) => translate(state.locale, key, args);
  const local = value => localized(value, state.locale);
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
  function act(action) {
    if (!campaign()) return;
    try {
      state.error = ''; state.errorCode = '';
      if (send('campaign:act', campaignActionPayload(campaign().id, action))) { state.targetId = ''; state.targetIds = []; state.tile = null; state.moreActions = false; state.targetPanel = false; }
    } catch { notice(t('failed'), true); }
  }
  function requireAccount(intent) {
    if (state.account) intent();
    else { pendingIntent = intent; authDialog(); }
  }
  function presentationKey() { return accountStorageKey('lantern-road:presentation', net.server, state.account) || 'lantern-road:presentation:guest'; }
  function loadPresentation() { try { state.visualStyle = localStorage.getItem(presentationKey()) === 'tabletop' ? 'tabletop' : 'pixel'; } catch { state.visualStyle = 'pixel'; } }
  function changePresentation(value) {
    state.visualStyle = value === 'tabletop' ? 'tabletop' : 'pixel';
    try { localStorage.setItem(presentationKey(), state.visualStyle); } catch {}
    render();
  }
  function presentationControl() {
    return field(t('visualStyle'), { name: 'visual-style', value: state.visualStyle, options: [['pixel', t('pixelStyle')], ['tabletop', t('tabletopStyle')]], hint: t('visualStyleHint'), onChange: changePresentation }).wrap;
  }
  function presentationDialog() { openDialog(t('presentationTitle')).appendChild(presentationControl()); }
  function changeLocale(value) {
    state.locale = normalizeLocale(value);
    try { localStorage.setItem('lantern-road:locale', state.locale); } catch {}
    document.documentElement.lang = state.locale;
    if (campaign()) campaignCommand('language', { uiLocale: state.locale });
    render();
  }
  function updateStatus() {
    const status = root.querySelector('[data-connection]');
    if (!status) return;
    status.replaceChildren(el('span', 'status-dot' + (!state.connected || state.pending ? ' waiting' : '')), el('span', '', t(!state.connected ? 'reconnecting' : state.pending ? 'saving' : 'saved')));
  }
  function closeDialog() { const closing = dialog; dialog = null; closing?.close(); closing?.remove(); }
  function openDialog(title, copy) {
    const opener = document.activeElement, openerKey = opener?.dataset?.focus;
    closeDialog();
    dialog = el('dialog', 'campaign-dialog');
    const head = el('div', 'dialog-heading');
    const heading = el('h2', '', title); heading.id = 'campaign-dialog-title';
    const close = button(t('close'), closeDialog, { className: 'dialog-close', icon: 'close' });
    close.querySelector('span:last-child').classList.add('visually-hidden');
    head.append(heading, close); dialog.appendChild(head); dialog.setAttribute('aria-labelledby', heading.id);
    if (copy) dialog.appendChild(el('p', 'dialog-copy', copy));
    const opened = dialog;
    opened.addEventListener('close', () => {
      opened.remove(); if (dialog === opened) dialog = null;
      requestAnimationFrame(() => {
        if (dialog || destroyed) return;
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
    const box = openDialog(t('joinTitle'), t('inviteHint'));
    const form = el('form', 'form-stack');
    const input = field(t('inviteLabel'), { name: 'invite-code', value: code.toUpperCase(), placeholder: 'LANTERN', hint: t('inviteHint') });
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
  function showLibrary() { state.screen = 'library'; state.view = null; requireAccount(() => send('campaign:list')); render(); }
  function showHome() { state.screen = 'home'; state.view = null; if (state.account) send('campaign:list'); render(); }
  function showGuide() { state.screen = 'guide'; render(); }

  function renderHeader() {
    const header = el('header', 'site-header');
    const brand = el('button', 'brand'); brand.type = 'button'; brand.addEventListener('click', showHome);
    const mark = el('span', 'brand-mark'); mark.appendChild(glyph('lantern'));
    const words = el('span'); words.append(el('span', 'brand-name', t('brand')), el('div', 'brand-subtitle', t('subtitle'))); brand.append(mark, words);
    const nav = el('nav', 'header-nav'); nav.setAttribute('aria-label', t('navAdventure'));
    for (const [screen, label, fn] of [['home', 'navAdventure', showHome], ['library', 'navLibrary', showLibrary], ['guide', 'navGuide', showGuide]]) {
      const link = button(t(label), fn, { className: 'nav-link' + (state.screen === screen ? ' active' : ''), key: 'nav-' + screen });
      if (state.screen === screen) link.setAttribute('aria-current', 'page'); nav.appendChild(link);
    }
    const tools = el('div', 'header-tools');
    if (state.screen === 'campaign' && game() && !['camp','ended','defeat'].includes(game().phase)) tools.appendChild(button(t('menu'), adventureMenu, { className: 'ghost small play-menu', icon: 'book', key: 'play-menu' }));
    const status = el('div', 'connection-status'); status.dataset.connection = ''; tools.appendChild(status);
    const language = field(t('language'), { name: 'ui-language', value: state.locale, options: localeOptions, onChange: changeLocale });
    language.input.className = 'locale-select'; language.input.setAttribute('aria-label', t('language')); tools.appendChild(language.input);
    if (state.account) { tools.append(el('span', 'account-name', state.account), button(t('signOut'), () => net.logout(), { className: 'ghost small', key: 'sign-out' })); }
    else tools.appendChild(button(t('signIn'), () => authDialog(), { className: 'ghost small', key: 'sign-in' }));
    header.append(brand, nav, tools); return header;
  }
  function renderFooter() {
    const footer = el('footer', 'site-footer');
    footer.append(el('span', '', t('originalContent')), el('span', '', t('privacy')));
    const rules = el('a', '', t('rulesLink')); rules.href = '/rules.html'; footer.appendChild(rules);
    footer.appendChild(button(t('presentationTitle'), presentationDialog, { className: 'footer-link', key: 'presentation-settings' }));
    footer.appendChild(button(t('privacySettings'), () => requireAccount(consentDialog), { className: 'footer-link', key: 'privacy-settings' }));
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
    const main = el('main', 'page'); main.id = 'main';
    const hero = el('section', 'home-hero');
    const copy = el('div', 'hero-copy'); copy.append(el('div', 'eyebrow', t('eyebrow')), el('h1', '', t('heroTitle')), el('p', '', t('heroCopy')));
    const actions = el('div', 'button-row'); actions.append(button(t('host'), () => requireAccount(() => send('campaign:create', { uiLocale: state.locale, narrationLocale: state.locale })), { className: 'primary', icon: 'lantern', key: 'create-campaign' }), button(t('join'), () => joinDialog(), { className: 'ghost', icon: 'users', key: 'join-campaign' }));
    const meta = el('div', 'hero-meta'); meta.append(withIcon('users', t('partySize')), withIcon('rest', t('playTime')), withIcon('check', t('free'))); copy.append(actions, meta);
    const art = el('div', 'hero-scene'); if (state.visualStyle === 'tabletop') appendScene(art, { variant: 'chapter', episode: 'crossing-light', width: 640, height: 480 }); else { const keyArt = el('img', 'hero-key-art'); keyArt.src = '/assets/campaign/lantern-road-key-art.png'; keyArt.alt = ''; art.appendChild(keyArt); } art.appendChild(el('span', 'scene-label', t('subtitle'))); hero.append(copy, art); main.appendChild(hero);
    if (state.account && state.library.length) { const campfires = el('section', 'campfires'); const heading = el('div', 'section-heading'); heading.append(el('h2', '', t('resumeTitle')), button(t('navLibrary'), showLibrary, { className: 'ghost small', icon: 'book' })); campfires.appendChild(heading); campaignCards(campfires); main.appendChild(campfires); }
    const intro = el('section', 'journey-intro'); const heading = el('div'); heading.append(el('div', 'eyebrow', t('campaignTag')), el('h2', '', t('storyTitle'))); intro.append(heading, el('p', '', t('storyCopy'))); main.appendChild(intro); addSummaryCards(main);
    return main;
  }
  function libraryPage() {
    const main = el('main', 'page chronicle-page'); main.id = 'main';
    main.append(el('div', 'eyebrow', t('navLibrary')), el('h1', '', t('chronicleTitle')), el('p', '', t('chronicleCopy'))); campaignCards(main); return main;
  }
  function guidePage() {
    const main = el('main', 'page guide-page'); main.id = 'main'; main.append(el('div', 'eyebrow', t('navGuide')), el('h1', '', t('guideTitle')), el('p', '', t('guideIntro')));
    const grid = el('div', 'guide-grid'); for (let i = 1; i <= 4; i++) { const card = el('section', 'guide-card'); card.append(el('div', 'guide-number', '0' + i), el('h2', '', t('guide' + i + 'Title')), el('p', '', t('guide' + i + 'Copy'))); grid.appendChild(card); }
    main.append(grid, el('p', 'muted small', t('supportedRules'))); return main;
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
    const main = el('main', 'page'); main.id = 'main';
    const banner = el('section', 'camp-banner'); const copy = el('div'); copy.append(el('div', 'eyebrow', t('campEyebrow')), el('h1', '', t('campTitle')), el('p', '', t('campCopy'))); const art = el('div', 'camp-mini-scene'); appendScene(art, { width: 480, height: 260 }); banner.append(copy, art); main.appendChild(banner);
    const layout = el('div', 'camp-layout'); const chooser = el('section'); chooser.append(el('h2', '', t('chooseTitle')), el('p', 'muted small', t('chooseCopy')));
    const cards = el('div', 'class-grid');
    for (const preset of ['fighter', 'rogue', 'cleric']) {
      const selected = ownMember()?.presetId === preset;
      const card = el('button', 'class-card' + (selected ? ' selected' : '')); card.type = 'button'; card.dataset.focus = 'preset-' + preset; card.setAttribute('aria-pressed', String(selected));
      const image = el('div', 'class-art'); image.append(el('span', 'badge dim', t('level', { level: 1 })), playerPortrait(preset, 128));
      const body = el('div', 'class-card-body'); body.append(el('div', 'class-tag', t(preset + 'Tag')), el('h3', '', t(preset)), el('p', '', t(preset + 'Copy')));
      const action = el('div', 'class-card-action'); action.append(el('span', '', t(selected ? 'selected' : 'select', { class: t(preset) })), glyph(selected ? 'check' : 'arrow'));
      card.append(image, body, action); card.addEventListener('click', () => campaignCommand('preset', { presetId: preset })); cards.appendChild(card);
    }
    chooser.appendChild(cards);
    const controls = el('div', 'camp-controls'); const members = campaign().members || []; const allReady = members.length >= 2 && members.every(member => member.presetId && member.ready);
    controls.appendChild(el('p', '', t(members.length < 2 ? 'needParty' : !allReady ? 'waitingReady' : 'waitingHost')));
    const buttons = el('div', 'button-row'); buttons.appendChild(button(t(ownMember()?.ready ? 'unready' : 'makeReady'), () => campaignCommand('ready', { ready: !ownMember()?.ready }), { className: ownMember()?.ready ? 'ghost' : 'primary', icon: 'check', disabled: !ownMember()?.presetId, key: 'ready' }));
    if (isHost()) buttons.appendChild(button(t('start'), () => campaignCommand('start'), { className: 'primary', icon: 'arrow', disabled: !allReady, key: 'start-campaign' })); controls.appendChild(buttons); chooser.appendChild(controls);
    const sidebar = el('aside', 'camp-sidebar'); const panels = el('div', 'stack');
    const invitation = el('section', 'panel invite-panel'); invitation.append(el('div', 'eyebrow', t('campCode')), el('div', 'invite-code', campaign().code), button(t('copyInvite'), copyInvite, { className: 'wide', icon: 'users', key: 'copy-invite' }));
    const company = el('section', 'panel'); company.append(el('h3', '', t('party')), renderParty({ canKick: isHost() }));
    const language = field(t('narrationLanguage'), { name: 'narration-language', value: campaign().narrationLocale || 'en', options: localeOptions, hint: t('narrationHint'), onChange: value => campaignCommand('language', { narrationLocale: value }) }); language.input.disabled = !isHost(); company.appendChild(language.wrap);
    company.appendChild(button(t('leave'), () => confirmDialog(t('leaveTitle'), t('leaveCopy'), () => campaignCommand('leave')), { className: 'ghost wide small', key: 'leave-campaign' })); panels.append(invitation, company); sidebar.appendChild(panels); layout.append(chooser, sidebar); main.appendChild(layout); return main;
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
    const entries = el('div', full ? 'chronicle-entries' : 'journal-entries'); entries.tabIndex = 0; entries.setAttribute('aria-label', t('journal'));
    const logs = game()?.chronicle || [];
    if (!logs.length) entries.appendChild(el('p', 'muted small', t('noEvents')));
    for (const entry of full ? logs : logs.slice(-12).reverse()) { const text = logText(entry); if (text) entries.appendChild(el('p', 'journal-entry' + (entry.important ? ' important' : ''), text)); }
    panel.appendChild(entries); return panel;
  }
  function targetLabel(target) { return local(target.name || target.title || target.text) || t('target'); }
  function targetDetail(target) {
    const position = game()?.me?.position; const distance = position && target.position ? Math.max(Math.abs(position.x - target.position.x), Math.abs(position.y - target.position.y)) * 5 : null;
    const pieces = [targetLabel(target), target.hp == null ? '' : `${target.hp}/${target.maxHp} ${t('hp')}`, distance == null ? '' : t('ft', { value: distance }), ...(target.conditions || []).map(condition => t(condition))];
    return pieces.filter(Boolean).join(' · ');
  }
  function targetsFor(action = state.action) {
    const current = game(); if (!current) return [];
    if (action === 'interact') return [...current.npcs || [], ...current.interactables || [], ...(current.map?.exit ? [{ id: 'exit', name: t('nextChapter'), position: current.map.exit.position || current.map.exit }] : [])];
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
  function tileAction(point) {
    state.tile = point;
    if (game()?.reaction?.type === 'free-movement' && game().reaction.memberId === state.view.me.id) return act({ type: 'move', x: point.x, y: point.y, freeMove: true });
    if (state.action === 'move') return act({ type: 'move', x: point.x, y: point.y, ...(state.freeMove && game()?.me?.turn?.freeMoveFeet > 0 ? { freeMove: true } : {}) });
    const target = targetsFor().find(target => target.position?.x === point.x && target.position?.y === point.y);
    if (target) selectedAction(target);
    else notice(t('chooseTarget'));
  }
  function interactionDialog(target) {
    const choices = target.choices || [];
    if (!choices.length) return act({ type: 'interact', targetId: target.id });
    const box = openDialog(targetLabel(target) || t('dialogueTitle'), local(target.dialogue || target.description || target.greeting || target.text));
    const list = el('div', 'dialogue-choices');
    for (const choice of choices) list.appendChild(button(local(choice.text || choice.label || choice.title) || t('chooseDialogue'), () => { closeDialog(); act({ type: 'interact', targetId: target.id, choiceId: choice.id }); }, { icon: 'arrow', disabled: choice.available === false || target.resolved, key: 'choice-' + choice.id }));
    box.appendChild(list);
    if (target.checks?.length) box.appendChild(button(t('tryCheck'), () => checkDialog(target), { className: 'ghost wide', icon: 'search', key: 'open-check' }));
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
    dock.setAttribute('aria-busy', String(state.pending));
    const current = game(); const turnActor = current.actors?.find(actor => actor.id === current.turn?.actorId);
    const mine = current.phase !== 'combat' || current.turn?.memberId === state.view.me.id;
    const locked = !!current.reaction || !mine || ownActor()?.dead || ownActor()?.downed;
    const controls = el('div', 'action-buttons'); controls.tabIndex = 0; controls.setAttribute('aria-label', t('actionPrompt'));
    const catalog = current.actionCatalog?.actions || ['dodge', 'disengage', 'dash', 'help', 'search'].map(id => ({ id }));
    const actionIcons = { dodge: 'shield', disengage: 'arrow', dash: 'move', help: 'hand', search: 'search', hide: 'search', stand: 'arrow', potion: 'rest', 'initiative-swap': 'users' };
    const actions = [{ id: 'move', icon: 'move' }, { id: 'attack', icon: 'sword' }, { id: 'cast', icon: 'spark' }, { id: 'feature', icon: 'lantern' }, ...catalog.map(item => ({ ...item, icon: actionIcons[item.id] || 'hand' })), { id: 'interact', icon: 'users' }, { id: 'rest', icon: 'rest' }, ...(current.phase !== 'combat' ? [{ id: 'wait', icon: 'rest' }] : [])].filter(item => current.phase !== 'camp' || ['cast','potion','rest','wait'].includes(item.id));
    const primary = new Set(['move','attack','cast','feature','interact']);
    for (const definition of actions.filter(item => current.phase === 'camp' || state.moreActions || primary.has(item.id) || state.action === item.id)) {
      const { id: type, icon } = definition;
      const targeted = ['move', 'attack', 'cast', 'feature', 'help', 'interact', 'potion', 'initiative-swap', 'search', 'hide'].includes(type);
      const command = button(local(definition.label) || t(type), () => {
        if (type === 'rest') return restDialog();
        if (type === 'wait') return waitDialog();
        if (!targeted) return act({ type });
        state.action = type; state.targetPanel = true; state.moreActions = false; state.targetId = ''; state.targetIds = []; render();
      }, { className: 'action-button' + (state.action === type ? ' selected' : ''), icon, disabled: (locked && type !== 'initiative-swap' && !(type === 'wait' && current.phase !== 'combat') && !(type === 'move' && current.reaction?.type === 'free-movement' && current.reaction.memberId === state.view.me.id)) || definition.available === false || (type === 'cast' && !abilities().length) || (type === 'feature' && !features().length) || (type === 'rest' && current.phase === 'combat'), key: 'action-' + type });
      if (targeted) command.setAttribute('aria-pressed', String(state.action === type)); controls.appendChild(command);
    }
    if (current.phase !== 'camp') controls.appendChild(button(t(state.moreActions ? 'lessActions' : 'moreActions'), () => { state.moreActions = !state.moreActions; render(); }, { className: 'action-button secondary-toggle', icon: 'hand', key: 'more-actions' }));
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
      if (state.action === 'attack' && current.actionCatalog?.weapons?.length) {
        const weapons = current.actionCatalog.weapons;
        if (!weapons.some(weapon => weapon.id === state.weaponId)) state.weaponId = weapons[0].id;
        choices.appendChild(field(t('weapon'), { name: 'action-weapon', value: state.weaponId, options: weapons.map(weapon => [weapon.id, local(weapon.label || weapon.name)]), onChange: value => { state.weaponId = value; state.thrown = false; state.extraLightAttack = false; render(); } }).wrap);
        const weapon = weapons.find(item => item.id === state.weaponId);
        const checks = [['useInspiration', t('useInspiration'), current.me?.heroicInspiration], ['thrown', t('throwWeapon'), weapon?.thrown || ['javelin','dagger'].includes(state.weaponId)], ['extraLightAttack', t('extraLightAttack'), weapon?.light]];
        for (const [key, label, visible] of checks) if (visible) { const wrap = el('label', 'choice-check'); const input = el('input'); input.type = 'checkbox'; input.checked = state[key]; input.addEventListener('change', () => { state[key] = input.checked; }); wrap.append(input, el('span', '', label)); choices.appendChild(wrap); }
      }
      const targets = targetsFor();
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
        const target = field(t('target'), { name: 'action-target', value: state.targetId, options: [['', t('chooseTarget')], ...targets.map(item => [item.id, targetDetail(item)])], onChange: value => { state.targetId = value; render(); } }); choices.appendChild(target.wrap);
      }
      const weapon = current.actionCatalog?.weapons?.find(item => item.id === state.weaponId);
      const range = state.action === 'attack' ? state.thrown || weapon?.ranged ? weapon?.rangeFeet : weapon?.reachFeet : definition?.rangeFeet || (['interact', 'help', 'potion'].includes(state.action) ? 5 : null);
      if (range) choices.appendChild(el('p', 'range-hint', t('rangeHint', { range })));
      choices.appendChild(button(t('useAction'), () => { const target = maxTargets === 0 ? ownActor() : targets.find(item => item.id === (state.targetIds[0] || state.targetId)); if (target) selectedAction(target); else notice(t('chooseTarget')); }, { className: 'small', disabled: definition?.available === false, key: 'use-target-action' })); dock.appendChild(choices);
    }
    const bottom = el('div', 'action-bottom');
    const instruction = t(({ move: 'actionMove', attack: 'actionAttack', cast: 'actionCast', help: 'actionHelp', interact: 'actionInteract' })[state.action] || 'actionPrompt');
    bottom.appendChild(el('p', 'action-instruction', instruction));
    if (turnActor?.kind === 'monster') bottom.appendChild(button(t('enemyAdvance'), () => act({ type: 'enemy-turn' }), { className: 'primary', icon: 'arrow', disabled: !!current.reaction, key: 'enemy-turn' }));
    else if (current.phase === 'combat') bottom.appendChild(button(t('endturn'), () => act({ type: 'endturn' }), { className: 'primary', icon: 'check', disabled: !!current.reaction || !mine || ownActor()?.dead, key: 'endturn' })); dock.appendChild(bottom);
    if (state.error) { const error = el('div', 'action-error'); error.setAttribute('role', 'alert'); error.append(el('p', '', state.error), button(t('close'), () => { state.error = ''; render(); }, { className: 'ghost small', icon: 'close', key: 'dismiss-error' })); dock.appendChild(error); }
    return dock;
  }
  function checkbox(label, key) {
    const wrap = el('label', 'choice-check'); const input = el('input'); input.type = 'checkbox'; input.checked = !!state[key]; input.dataset.focus = 'option-' + key; input.addEventListener('change', () => { state[key] = input.checked; }); wrap.append(input, el('span', '', label)); return wrap;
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
    const box = openDialog(t('brand'));
    box.appendChild(presentationControl());
    const options = el('div', 'dialogue-choices');
    options.append(button(t('navAdventure'), () => { closeDialog(); showHome(); }, { icon: 'lantern' }), button(t('navLibrary'), () => { closeDialog(); showLibrary(); }, { icon: 'book' }), button(t('navGuide'), () => { closeDialog(); showGuide(); }, { icon: 'hand' }), button(t('privacySettings'), consentDialog, { icon: 'shield' }), button(t('signOut'), () => net.logout(), { className: 'ghost' })); box.appendChild(options);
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
  function objectivesDialog() {
    const current = game(), box = openDialog(t('objective'));
    const goals = el('div', 'objective-list');
    for (const objective of current.objectives || []) { const row = el('div', 'objective-item' + (objective.complete ? ' complete' : '')); row.append(glyph(objective.complete ? 'check' : 'lantern'), el('span', '', local(objective.title || objective.text))); goals.appendChild(row); }
    box.appendChild(goals);
    if (current.objectives?.every(objective => objective.complete)) box.appendChild(button(t('showExit'), () => { closeDialog(); state.tile = current.map.exit.position || current.map.exit; state.targetId = 'exit'; state.action = 'interact'; state.targetPanel = true; state.mapScroll = null; render(); }, { className: 'primary wide', icon: 'arrow' }));
  }
  function adventurePage() {
    const current = game(), main = el('main', 'adventure-page world-first'); main.id = 'main';
    const heading = el('div', 'adventure-heading'), title = el('div', 'chapter-title'), ep = current.episode || campaign().episode || {};
    title.append(el('div', 'eyebrow', (ep.index ?? campaign().episodeIndex) === 0 ? t('prologue') : t('episode', { number: ep.index ?? campaign().episodeIndex })), el('h1', '', local(ep.title) || t('brand')));
    const turnActor = current.actors?.find(actor => actor.id === current.turn?.actorId);
    const turnLabel = current.phase === 'combat' ? current.turn?.memberId === state.view.me.id ? t('yourTurn') : t(turnActor?.kind === 'monster' ? 'enemyTurnName' : 'waitingTurn', { name: local(turnActor?.name) }) : t('exploring');
    const situation = el('div', 'situation'); situation.appendChild(withIcon(current.phase === 'combat' ? 'sword' : 'lantern', turnLabel + (current.turn?.round ? ' · ' + t('round', { number: current.turn.round }) : ''), 'turn-label'));
    const details = el('div', 'world-details'); const completed = current.objectives?.filter(item => item.complete).length || 0;
    details.append(button(t('objectivesShort') + ' ' + completed + '/' + (current.objectives?.length || 0), objectivesDialog, { className: 'ghost small', icon: 'lantern', key: 'open-objectives' }), button(t('journalShort'), journalDialog, { className: 'ghost small', icon: 'book', key: 'open-journal' }));
    heading.append(title, situation, details); main.appendChild(heading);
    const reaction = reactionBanner(); if (reaction) main.appendChild(reaction);
    const party = el('div', 'party-strip'); party.tabIndex = 0; party.setAttribute('aria-label', t('party'));
    for (const actor of current.actors || []) if (actor.kind === 'player') {
      const chip = button('', () => characterDialog(actor), { className: 'party-chip' + (current.turn?.actorId === actor.id ? ' current' : '') + (actor.memberId === state.view.me.id ? ' mine' : ''), key: 'party-' + actor.id }); chip.replaceChildren();
      const avatar = el('span', 'party-portrait'); avatar.appendChild(playerPortrait(actor.classId, 64)); const info = el('span', 'party-chip-info');
      info.append(el('span', 'party-chip-name', local(actor.name) + (actor.memberId === state.view.me.id ? ' · ' + t('you') : '')), el('span', 'party-chip-health', `${actor.hp} / ${actor.maxHp} ${t('hp')}`));
      const bar = el('span', 'health-bar' + (actor.hp / actor.maxHp < .3 ? ' low' : '')); const fill = el('i'); fill.style.width = Math.max(0, Math.min(100, actor.hp / actor.maxHp * 100)) + '%'; bar.appendChild(fill); info.appendChild(bar);
      if (actor.dead || actor.downed) info.appendChild(el('span', 'party-chip-condition', t(actor.dead ? 'dead' : 'downed')));
      chip.append(avatar, info); party.appendChild(chip);
    }
    if (current.phase === 'combat' && current.initiative?.length) {
      const order = el('details', 'initiative-summary'); order.appendChild(el('summary', '', t('initiativeOrder'))); const list = el('ol', 'initiative-popover');
      for (const id of current.initiative) { const actor = current.actors.find(item => item.id === id); if (!actor || actor.dead) continue; const item = el('li', actor.id === current.turn?.actorId ? 'current' : '', local(actor.name)); if (actor.id === current.turn?.actorId) item.setAttribute('aria-current', 'step'); list.appendChild(item); } order.appendChild(list); party.appendChild(order);
    }
    main.appendChild(party);
    const stage = el('section', 'world-stage'), frame = el('div', 'map-frame'), announcement = el('div', 'map-announcement'); announcement.setAttribute('aria-live', 'polite');
    const map = tacticalMap(current, { visualStyle: state.visualStyle, locale: state.locale, t, memberId: state.view.me.id, selection: state.tile, targetId: state.targetId, action: state.action, zoom: state.zoom, scroll: state.mapScroll, onScroll: value => { state.mapScroll = value; }, onTile: tileAction, onSelection: point => { state.tile = point; announcement.textContent = map.describe(point); } }); disposers.push(map.dispose);
    const tools = el('div', 'map-tools'); tools.setAttribute('aria-label', t('mapZoom'));
    for (const [label, symbol, delta] of [['zoomOut', '−', -16], ['zoomIn', '+', 16]]) { const command = button(symbol, () => { state.zoom = Math.max(32, Math.min(64, state.zoom + delta)); state.mapScroll = null; render(); }, { className: 'ghost small map-zoom-button', disabled: delta < 0 ? state.zoom <= 32 : state.zoom >= 64, key: delta > 0 ? 'zoom-in' : 'zoom-out' }); command.setAttribute('aria-label', t(label) + ' (' + symbol + ')'); command.title = t(label); tools.appendChild(command); }
    const center = button(t('centerMap'), () => map.center(), { className: 'ghost small map-center-button', icon: 'move', key: 'center-map' }); center.querySelector('span:last-child').classList.add('visually-hidden'); center.title = t('centerMap'); tools.appendChild(center);
    const caption = el('div', 'map-caption'); caption.append(el('span', '', t('mapPan')), el('span', 'keyboard-help', t('mapKeyHelp')));
    frame.append(map.viewport, tools, announcement); stage.append(frame, caption); main.appendChild(stage);
    const position = current.me?.position;
    for (const link of current.traversals || []) if (position && [link.from, link.to].some(point => point.x === position.x && point.y === position.y)) main.appendChild(button(local(link.label || link.name) || t('traverse'), () => act({ type: 'traverse', traversalId: link.id }), { icon: 'arrow', className: 'ghost traversal-control', key: 'traverse-' + link.id }));
    main.appendChild(actionDock()); return main;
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
    const main = el('main', 'milestone-page'); main.id = 'main'; const defeated = game()?.phase === 'defeat', completed = campaign()?.status === 'completed' || game()?.phase === 'ended';
    const hero = el('section', 'milestone-hero'); const art = el('div', 'milestone-scene'); appendScene(art, { width: 640, height: 280, episode: game()?.episode?.id });
    hero.append(art, el('div', 'eyebrow', t(completed || defeated ? 'navLibrary' : 'milestone')), el('h1', '', t(defeated ? 'defeatTitle' : completed ? 'campaignComplete' : 'campRestTitle')), el('p', '', t(defeated ? 'defeatCopy' : completed ? 'campaignCompleteCopy' : 'campRestCopy'))); main.appendChild(hero);
    if (defeated) main.appendChild(button(t('newAdventure'), () => send('campaign:create', { uiLocale: state.locale, narrationLocale: state.locale }), { className: 'primary', icon: 'lantern', key: 'new-adventure' }));
    if (completed || defeated) {
      const row = el('div', 'button-row'); row.append(button(t('downloadChronicle'), downloadChronicle, { icon: 'book' }), button(t('backHome'), showLibrary, { className: 'primary', icon: 'arrow' })); main.append(row, journal({ full: true })); return main;
    }
    const grid = el('div', 'milestone-grid'); const growth = el('section', 'panel'); const advancement = game()?.advancement;
    growth.append(el('h2', '', t('growthTitle')), el('p', 'muted small', t('growthCopy')));
    if (advancement?.targetLevel) growth.appendChild(el('span', 'badge gold', t('level', { level: advancement.targetLevel })));
    const changes = el('ul', 'growth-list'); for (const change of Array.isArray(advancement?.changes) ? advancement.changes : advancement?.changes ? [advancement.changes] : []) changes.appendChild(el('li', '', local(change.text || change))); growth.appendChild(changes);
    const preview = advancement?.previews?.find(item => item.id === game()?.me?.id);
    if (preview?.hpIncrease) changes.appendChild(el('li', '', t('hpIncrease', { value: preview.hpIncrease })));
    for (const feature of preview?.newFeatures || []) changes.appendChild(el('li', '', local(RULE_LABELS[feature]) || t(feature)));
    for (const [level, maximum] of Object.entries(preview?.maxSpellSlots || {})) if (maximum > (game()?.me?.maxSpellSlots?.[level] || 0)) changes.appendChild(el('li', '', t('newSpellSlots', { level, value: maximum })));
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
    const text = [t('brand'), '', local(game()?.episode?.title), '', ...(game()?.chronicle || []).map(logText)].join('\n');
    const href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })); const link = el('a'); link.href = href; link.download = 'the-lantern-road-chronicle.txt'; link.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function render() {
    if (destroyed) return;
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset?.focus : null;
    const journalScroll = root.querySelector('.journal-entries')?.scrollTop || 0;
    disposers.forEach(dispose => dispose()); disposers = [];
    document.documentElement.lang = state.locale;
    document.documentElement.dataset.visualStyle = root.dataset.visualStyle = state.visualStyle;
    document.title = t('brand') + ' · ' + t('subtitle');
    const playing = state.screen === 'campaign' && game() && !['camp','ended','defeat'].includes(game().phase);
    root.classList.toggle('is-playing', !!playing);
    root.replaceChildren(renderHeader());
    let page, sceneKey = state.screen;
    if (state.screen === 'guide') page = guidePage();
    else if (state.screen === 'library') page = libraryPage();
    else if (state.view?.campaign) {
      if (campaign().status === 'lobby' || !game()) { page = campPage(); sceneKey = 'camp'; }
      else if (['camp','ended','defeat'].includes(game()?.phase) || campaign().status === 'completed') { page = milestonePage(); sceneKey = 'milestone'; }
      else { page = adventurePage(); sceneKey = 'adventure'; }
    } else page = homePage();
    root.append(page, renderFooter()); updateStatus();
    if (previousScene && sceneKey !== previousScene) window.scrollTo({ top: 0, behavior: 'instant' }); previousScene = sceneKey;
    if (focused) [...root.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === focused)?.focus({ preventScroll: true });
    const scroll = root.querySelector('.journal-entries'); if (scroll) scroll.scrollTop = journalScroll;
  }
  function receiveCampaign(view) {
    if (!view?.campaign) return;
    const changedContext = view.campaign.id !== campaign()?.id || view.game?.phase !== game()?.phase;
    if (view.campaign.id !== campaign()?.id || view.game?.episode?.id !== game()?.episode?.id) { state.mapScroll = null; state.tile = null; }
    state.view = view; state.screen = 'campaign'; state.pending = false;
    if (view.me?.uiLocale) state.locale = normalizeLocale(view.me.uiLocale);
    state.error = ''; state.errorCode = '';
    if (changedContext) closeDialog(); render();
  }
  net.onHello = message => {
    state.account = message.account || null; state.connected = true; state.pending = false;
    setStorageIdentity(net.server, state.account); loadPresentation();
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
    render();
  };
  net.onIdentityChange = identity => {
    if (state.account !== identity.account) { state.view = null; state.library = []; state.screen = 'home'; state.pilot = null; state.error = ''; state.errorCode = ''; state.mapScroll = null; closeDialog(); }
    state.account = identity.account; setStorageIdentity(identity.server, identity.account); loadPresentation();
  };
  net.onCampaign = receiveCampaign;
  net.onCampaignLibrary = view => { state.library = view?.campaigns || []; state.pending = false; render(); };
  net.onState = () => {}; // The legacy prototype sends a lobby snapshot on hello; its UI stays isolated.
  net.onAuthOk = () => {};
  net.onAuthError = message => {
    state.pending = false;
    if (!dialog?.querySelector('[data-auth-error]')) authDialog();
    const target = dialog?.querySelector('[data-auth-error]'); if (target) target.textContent = state.locale === 'zh-CN' ? message : t('authFailed');
    const submit = dialog?.querySelector('[type="submit"]'); if (submit) submit.disabled = false;
  };
  net.onError = message => { state.pending = false; updateStatus(); const text = state.locale === 'en' && /[\u3400-\u9fff]/.test(message) ? t('failed') : message; if (game()) { state.error = text; render(); } else notice(text, true); };
  net.onAck = message => { state.pending = net.pending.size > 0; updateStatus(); if (!message.ok && message.msg) { state.errorCode = message.code; state.error = campaignRuleError(message.code, state.locale) || t('failed'); if (game()) render(); else notice(state.error, true); } };
  const keydown = event => { if (event.key === 'Escape' && !dialog && state.action !== 'move') { state.action = 'move'; state.targetId = ''; render(); } };
  document.addEventListener('keydown', keydown);
  const statusTimer = setInterval(() => { state.connected = net.ws?.readyState === 1; updateStatus(); }, 1500);
  const heartbeat = setInterval(() => net.send('ping'), 25000);
  loadPresentation(); render();
  if (!net.server) {
    const box = openDialog(t('serverTitle'), t('serverHint')); const address = field(t('serverAddress'), { name: 'server-address', placeholder: 'https://your-server.example' }); box.append(address.wrap, button(t('serverConnect'), () => { if (net.setServer(address.input.value)) closeDialog(); }, { className: 'primary wide' }));
  } else net.connect();
  const query = new URLSearchParams(location.search);
    if (['cancel', 'cancelled'].includes(query.get('purchase'))) notice(t('purchaseCancel'));
  return { state, receiveCampaign, render, destroy() { destroyed = true; disposers.forEach(dispose => dispose()); clearInterval(statusTimer); clearInterval(heartbeat); document.removeEventListener('keydown', keydown); closeDialog(); } };
}

archiveLegacyStorage();
const root = document.getElementById('campaign-app');
if (root) window.__campaignApp = mountCampaignApp(root);
