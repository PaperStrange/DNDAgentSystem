import { Net } from '../net.mjs';
import { archiveLegacyStorage, setStorageIdentity } from '../identity-storage.mjs';
import { translate, localized, normalizeLocale } from './i18n.mjs';
import { el, glyph, button, field } from './ui.mjs';
import { scene, portrait, tacticalMap } from './canvas.mjs';
import { campaignActionPayload } from '../../shared/campaign-contract.mjs';
import { renderCampaignEvent, campaignRuleError } from '../../shared/campaign-messages.mjs';

const content = await import('../../shared/campaign-content.mjs').catch(() => ({}));
const SUMMARY = content.CAMPAIGN_SUMMARY || { title: { en: 'The Lantern Road', 'zh-CN': '灯火之路' }, episodes: [
  { id: 'prologue', level: 1, free: true, title: { en: 'A Light at the Ferry', 'zh-CN': '渡口的灯火' } },
  { id: 'orchard', level: 1, title: { en: 'The Wandering Orchard', 'zh-CN': '漂流果园' } },
  { id: 'clockhouse', level: 2, title: { en: 'The Rain Clockhouse', 'zh-CN': '雨中的钟楼' } },
  { id: 'vigil', level: 3, title: { en: 'The Sky-Seed Vigil', 'zh-CN': '守望天种' } },
] };

export function mountCampaignApp(root, net = new Net()) {
  const storedLocale = (() => { try { return localStorage.getItem('lantern-road:locale'); } catch { return null; } })();
  const state = { locale: normalizeLocale(storedLocale || navigator.language), account: null, screen: 'home', view: null,
    library: [], action: 'move', spellId: '', featureId: '', featureMode: '', slotLevel: '', useMagicInitiate: false, useInspiration: false, thrown: false, extraLightAttack: false, targetIds: [], weaponId: '', targetId: '', tile: null, pending: false, connected: false };
  const checkoutRequests = new Map();
  let disposers = [], dialog = null, pendingIntent = null, previousScene = '', destroyed = false;
  const t = (key, args) => translate(state.locale, key, args);
  const local = value => localized(value, state.locale);
  const campaign = () => state.view?.campaign;
  const game = () => state.view?.game;
  const ownMember = () => campaign()?.members?.find(member => member.id === state.view?.me?.id);
  const ownActor = () => game()?.actors?.find(actor => actor.memberId === state.view?.me?.id) || game()?.me;
  const isHost = () => !!state.view?.me?.isHost || campaign()?.hostId === state.view?.me?.id;
  const localeOptions = [['en', 'English'], ['zh-CN', '简体中文']];
  const appendScene = (parent, options) => { const drawing = scene(options); parent.appendChild(drawing.canvas); disposers.push(drawing.dispose); };
  const withIcon = (name, label, className = '') => { const node = el('span', 'inline-icon ' + className); node.append(glyph(name), el('span', '', label)); return node; };

  function notice(message, error = false) {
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
      if (send('campaign:act', campaignActionPayload(campaign().id, action))) { state.targetId = ''; state.targetIds = []; state.tile = null; }
    } catch { notice(t('failed'), true); }
  }
  function requireAccount(intent) {
    if (state.account) intent();
    else { pendingIntent = intent; authDialog(); }
  }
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
    closeDialog();
    dialog = el('dialog', 'campaign-dialog');
    const head = el('div', 'dialog-heading');
    const heading = el('h2', '', title); heading.id = 'campaign-dialog-title';
    const close = button(t('close'), closeDialog, { className: 'dialog-close', icon: 'close' });
    close.querySelector('span:last-child').classList.add('visually-hidden');
    head.append(heading, close); dialog.appendChild(head); dialog.setAttribute('aria-labelledby', heading.id);
    if (copy) dialog.appendChild(el('p', 'dialog-copy', copy));
    const opened = dialog;
    opened.addEventListener('close', () => { opened.remove(); if (dialog === opened) dialog = null; });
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
    return footer;
  }
  function addSummaryCards(parent) {
    const grid = el('div', 'episodes-grid');
    for (const [index, episode] of (SUMMARY.episodes || []).entries()) {
      const card = el('article', 'episode-card');
      const illustration = el('div', 'episode-illustration');
      const art = el('img', 'episode-art'); art.src = '/assets/campaign/lantern-road-key-art.png'; art.alt = ''; art.loading = 'lazy'; art.style.objectPosition = [0, 38, 72, 100][index] + '% center'; illustration.appendChild(art);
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
    const art = el('div', 'hero-scene'); const keyArt = el('img', 'hero-key-art'); keyArt.src = '/assets/campaign/lantern-road-key-art.png'; keyArt.alt = ''; art.append(keyArt, el('span', 'scene-label', t('subtitle'))); hero.append(copy, art); main.appendChild(hero);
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
      const row = el('div', 'party-member'); const avatar = el('div', 'member-avatar'); avatar.appendChild(portrait(member.presetId || 'fighter', 48));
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
      const card = el('button', 'class-card' + (selected ? ' selected' : '')); card.type = 'button'; card.dataset.focus = 'preset-' + preset; card.setAttribute('aria-pressed', String(selected)); card.setAttribute('aria-label', t('select', { class: t(preset) }));
      const image = el('div', 'class-art'); image.append(el('span', 'badge dim', t('level', { level: 1 })), portrait(preset, 128));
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
    const head = el('div', 'actor-heading'); const avatar = el('div', 'member-avatar'); avatar.appendChild(portrait(member?.presetId || actor.presetId || actor.classId || 'fighter', 48));
    const label = el('div'); label.append(el('div', 'actor-name', local(actor.name) || member?.name), el('div', 'actor-class', [member?.presetId ? t(member.presetId) : '', t('level', { level: actor.level || game()?.me?.level || game()?.episode?.level || 1 })].filter(Boolean).join(' · '))); head.append(avatar, label);
    const health = el('div', 'actor-health'); health.append(el('span', '', t('hp')), el('span', '', `${actor.hp ?? '—'} / ${actor.maxHp ?? '—'}`));
    const ratio = Math.max(0, Math.min(1, Number(actor.hp) / Math.max(1, actor.maxHp)));
    const bar = el('div', 'health-bar' + (ratio < .3 ? ' low' : '')); const fill = el('i'); fill.style.width = ratio * 100 + '%'; bar.appendChild(fill);
    card.append(head, health, bar);
    const conditions = el('div', 'actor-conditions'); conditions.appendChild(el('span', '', t('ac') + ' ' + (actor.ac ?? '—')));
    for (const condition of actor.dead ? ['dead'] : actor.downed ? ['downed'] : actor.conditions || []) conditions.appendChild(el('span', '', local(condition.name || condition) || t('noConditions')));
    card.appendChild(conditions); return card;
  }
  function resourcePanel() {
    const panel = el('section', 'resources-panel'); panel.appendChild(el('h3', '', t('resources')));
    const me = game()?.me || ownActor() || {}; const slots = me.slots || me.resources?.slots || me.spellSlots;
    if (me.turn) { const row = el('div', 'resource-row'); row.append(el('span', '', t('turnResources')), el('span', '', t('actionBudget', { actions: me.turn.actions ?? 0, bonus: me.turn.bonusActions ?? 0, movement: me.turn.movementFeet ?? 0 }))); panel.appendChild(row); }
    if (slots) {
      for (const [level, amount] of Object.entries(slots)) {
        const count = typeof amount === 'number' ? amount : amount.current ?? amount.remaining ?? 0;
        const row = el('div', 'resource-row'); row.append(el('span', '', t('spellSlots') + ' ' + level), el('span', '', count)); panel.appendChild(row);
      }
    }
    const hitDice = me.hitDice?.remaining ?? me.hitDice?.available ?? me.hitDice ?? me.resources?.hitDice;
    if (hitDice !== undefined && typeof hitDice !== 'object') { const row = el('div', 'resource-row'); row.append(el('span', '', t('hitDice')), el('span', '', hitDice)); panel.appendChild(row); }
    panel.appendChild(button(t('rest'), restDialog, { className: 'small ghost wide', icon: 'rest', key: 'rest' })); return panel;
  }
  function logText(entry) {
    return renderCampaignEvent(entry, state.locale, game()?.actors || []);
  }
  function journal({ full = false } = {}) {
    const panel = el('section', full ? 'chronicle-paper' : 'journal-panel');
    if (!full) { const head = el('div', 'journal-header'); head.append(glyph('book'), el('h2', '', t('journal'))); panel.appendChild(head); }
    const entries = el('div', full ? 'chronicle-entries' : 'journal-entries');
    const logs = game()?.chronicle || [];
    if (!logs.length) entries.appendChild(el('p', 'muted small', t('noEvents')));
    for (const entry of full ? logs : logs.slice(-12).reverse()) { const text = logText(entry); if (text) entries.appendChild(el('p', 'journal-entry' + (entry.important ? ' important' : ''), text)); }
    panel.appendChild(entries); return panel;
  }
  function targetLabel(target) { return local(target.name || target.title || target.text) || target.id; }
  function targetsFor(action = state.action) {
    const current = game(); if (!current) return [];
    if (action === 'interact') return [...current.npcs || [], ...current.interactables || [], ...(current.map?.exit ? [{ id: 'exit', name: t('nextChapter'), position: current.map.exit.position || current.map.exit }] : [])];
    if (action === 'help') return (current.actors || []).filter(actor => actor.kind === 'monster' && !actor.dead && actor.hp > 0);
    if (action === 'attack') return (current.actors || []).filter(actor => actor.kind === 'monster' && !actor.dead && actor.hp > 0);
    if (action === 'cast' || action === 'feature') {
      const definition = action === 'cast' ? abilities().find(item => item.id === state.spellId) : features().find(item => item.id === state.featureId);
      const mode = action === 'feature' && state.featureId === 'divine-spark' && state.featureMode === 'damage' ? 'enemy' : definition?.target;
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
    }
    if (state.action === 'feature') {
      action.featureId = state.featureId || features()[0]?.id;
      if (state.featureMode) action.mode = state.featureMode;
      if (['turn-undead', 'preserve-life'].includes(action.featureId)) { action.targetIds = state.targetIds.length ? state.targetIds : [target.id]; delete action.targetId; }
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
    if (state.action === 'move') return act({ type: 'move', x: point.x, y: point.y });
    const target = targetsFor().find(target => target.position?.x === point.x && target.position?.y === point.y);
    if (target) selectedAction(target);
    else notice(t('chooseTarget'));
  }
  function interactionDialog(target) {
    const choices = target.choices || [];
    if (!choices.length) return act({ type: 'interact', targetId: target.id });
    const box = openDialog(targetLabel(target) || t('dialogueTitle'), local(target.dialogue || target.description || target.greeting || target.text));
    const list = el('div', 'dialogue-choices');
    for (const choice of choices) list.appendChild(button(local(choice.text || choice.label || choice.title) || choice.id, () => { closeDialog(); act({ type: 'interact', targetId: target.id, choiceId: choice.id }); }, { icon: 'arrow', disabled: choice.available === false }));
    box.appendChild(list);
  }
  function restDialog() {
    const box = openDialog(t('restTitle'), t('restHint'));
    const spend = field(t('hitDice'), { type: 'number', name: 'hit-dice', value: '1', min: 0, max: ownActor()?.level || 3 });
    const row = el('div', 'button-row'); row.append(button(t('shortRest'), () => { const hitDice = Math.max(0, Math.min(3, Number(spend.input.value) || 0)); closeDialog(); act({ type: 'rest', kind: 'short', hitDice }); }, { icon: 'rest' }), button(t('longRest'), () => { closeDialog(); act({ type: 'rest', kind: 'long' }); }, { className: 'primary', icon: 'campfire' })); box.append(spend.wrap, el('div', 'divider'), row);
  }
  function actionDock() {
    const dock = el('section', 'action-dock'); dock.setAttribute('aria-label', t('yourTurn'));
    const current = game(); const turnActor = current.actors?.find(actor => actor.id === current.turn?.actorId);
    const mine = current.phase !== 'combat' || current.turn?.memberId === state.view.me.id;
    const locked = !!current.reaction || !mine || ownActor()?.dead || ownActor()?.downed;
    const controls = el('div', 'action-buttons');
    const actions = [['move','move'],['attack','sword'],['cast','spark'],['feature','lantern'],['dodge','shield'],['disengage','arrow'],['dash','move'],['help','hand'],['search','search'],['interact','users'],['rest','rest']];
    for (const [type, icon] of actions) {
      const command = button(t(type), () => {
        if (type === 'rest') return restDialog();
        if (['dodge','disengage','dash','search'].includes(type)) return act({ type });
        state.action = type; state.targetId = ''; state.targetIds = []; render();
      }, { className: 'action-button' + (state.action === type ? ' selected' : ''), icon, disabled: locked || (type === 'cast' && !abilities().length) || (type === 'feature' && !features().length) || (type === 'rest' && current.phase === 'combat'), key: 'action-' + type });
      command.setAttribute('aria-pressed', String(state.action === type)); controls.appendChild(command);
    }
    dock.appendChild(controls);
    if (['attack','cast','feature','help','interact'].includes(state.action) && !locked) {
      const choices = el('div', 'action-targets');
      let definition;
      if (state.action === 'cast') {
        const available = abilities(); if (!available.some(spell => spell.id === state.spellId)) state.spellId = available[0]?.id || '';
        definition = available.find(item => item.id === state.spellId);
        const spell = field(t('spell'), { name: 'action-spell', value: state.spellId, options: available.map(spell => [spell.id, local(spell.label || spell.name || spell.title) || spell.id]), onChange: value => { state.spellId = value; state.targetIds = []; state.targetId = ''; state.slotLevel = ''; state.useMagicInitiate = false; render(); } }); choices.appendChild(spell.wrap);
        if (definition?.level > 0) {
          const slots = Object.entries(current.me?.spellSlots || {}).filter(([level]) => Number(level) >= definition.level);
          if (!slots.some(([level]) => level === state.slotLevel)) state.slotLevel = slots[0]?.[0] || String(definition.level);
          const slot = field(t('slotLevel'), { name: 'spell-slot', value: state.slotLevel, options: slots.map(([level, amount]) => [level, t('slotOption', { level, amount: typeof amount === 'number' ? amount : amount.current ?? amount.remaining ?? 0 })]), onChange: value => { state.slotLevel = value; } }); choices.appendChild(slot.wrap);
          if (definition.freeCastAvailable) {
            const free = el('label', 'choice-check'); const check = el('input'); check.type = 'checkbox'; check.checked = state.useMagicInitiate; check.addEventListener('change', () => { state.useMagicInitiate = check.checked; }); free.append(check, el('span', '', t('freeCast'))); choices.appendChild(free);
          }
        }
      }
      if (state.action === 'feature') {
        const available = features(); if (!available.some(item => item.id === state.featureId)) state.featureId = available[0]?.id || '';
        definition = available.find(item => item.id === state.featureId);
        choices.appendChild(field(t('feature'), { name: 'action-feature', value: state.featureId, options: available.map(item => [item.id, local(item.label || item.name) || item.id]), onChange: value => { state.featureId = value; state.featureMode = ''; state.targetIds = []; state.targetId = ''; render(); } }).wrap);
        if (definition?.modes?.length) {
          if (!definition.modes.some(mode => mode.id === state.featureMode)) state.featureMode = definition.modes[0].id;
          choices.appendChild(field(t('mode'), { name: 'feature-mode', value: state.featureMode, options: definition.modes.map(mode => [mode.id, local(mode.label)]), onChange: value => { state.featureMode = value; state.targetId = ''; render(); } }).wrap);
        }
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
      const maxTargets = definition?.maxTargets || (state.action === 'feature' && ['turn-undead', 'preserve-life'].includes(state.featureId) ? 3 : 1);
      if (maxTargets > 1) {
        const group = el('fieldset', 'multi-targets'); group.appendChild(el('legend', '', t('targetsMax', { count: maxTargets })));
        for (const target of targets) { const label = el('label', 'choice-check'); const check = el('input'); check.type = 'checkbox'; check.checked = state.targetIds.includes(target.id); check.addEventListener('change', () => { if (check.checked && state.targetIds.length >= maxTargets) { check.checked = false; return; } state.targetIds = check.checked ? [...state.targetIds, target.id] : state.targetIds.filter(id => id !== target.id); }); label.append(check, el('span', '', targetLabel(target))); group.appendChild(label); } choices.appendChild(group);
      } else {
        if (definition?.target === 'self') state.targetId = targets[0]?.id || '';
        const target = field(t('target'), { name: 'action-target', value: state.targetId, options: [['', t('chooseTarget')], ...targets.map(item => [item.id, targetLabel(item)])], onChange: value => { state.targetId = value; } }); choices.appendChild(target.wrap);
      }
      choices.appendChild(button(t('useAction'), () => { const target = targets.find(item => item.id === (state.targetIds[0] || state.targetId)); if (target) selectedAction(target); else notice(t('chooseTarget')); }, { className: 'small', disabled: definition?.available === false, key: 'use-target-action' })); dock.appendChild(choices);
    }
    const bottom = el('div', 'action-bottom');
    const instruction = t(({ move: 'actionMove', attack: 'actionAttack', cast: 'actionCast', help: 'actionHelp', interact: 'actionInteract' })[state.action] || 'actionPrompt');
    bottom.appendChild(el('p', 'action-instruction', instruction));
    if (turnActor?.kind === 'monster') bottom.appendChild(button(t('enemyAdvance'), () => act({ type: 'enemy-turn' }), { className: 'primary', icon: 'arrow', disabled: !!current.reaction, key: 'enemy-turn' }));
    else bottom.appendChild(button(t('endturn'), () => act({ type: 'endturn' }), { className: 'primary', icon: 'check', disabled: locked, key: 'endturn' })); dock.appendChild(bottom); return dock;
  }
  function reactionBanner() {
    const reaction = game()?.reaction; if (!reaction) return null;
    const box = el('section', 'reaction-banner'); box.setAttribute('role', 'alert');
    const copy = el('div'); copy.append(el('h3', '', t('reactionTitle')), el('p', '', reaction.memberId === state.view.me.id ? local(reaction.text) || t('reactionCopy') : t('waitingReaction', { name: campaign().members.find(member => member.id === reaction.memberId)?.name || '' })));
    box.appendChild(copy);
    if (reaction.memberId === state.view.me.id) { const actions = el('div', 'button-row'); actions.append(button(t('useReaction'), () => act({ type: 'reaction', reactionId: reaction.id, accept: true }), { className: 'primary', icon: 'sword', key: 'reaction-accept' }), button(t('declineReaction'), () => act({ type: 'reaction', reactionId: reaction.id, accept: false }), { className: 'ghost', key: 'reaction-decline' })); box.appendChild(actions); }
    return box;
  }
  function adventurePage() {
    const current = game();
    const main = el('main', 'adventure-page'); main.id = 'main';
    const heading = el('div', 'adventure-heading'); const title = el('div', 'chapter-title'); const ep = current.episode || campaign().episode || {};
    title.append(el('div', 'eyebrow', (ep.index ?? campaign().episodeIndex) === 0 ? t('prologue') : t('episode', { number: ep.index ?? campaign().episodeIndex })), el('h1', '', local(ep.title) || t('brand')));
    const turnActor = current.actors?.find(actor => actor.id === current.turn?.actorId);
    const turnLabel = current.phase === 'combat' ? turnActor?.kind === 'monster' ? t('enemyTurn') : current.turn?.memberId === state.view.me.id ? t('yourTurn') : t('waitingTurn', { name: local(turnActor?.name) }) : t('exploring');
    heading.append(title, withIcon(current.phase === 'combat' ? 'sword' : 'lantern', turnLabel + (current.turn?.round ? ' · ' + t('round', { number: current.turn.round }) : ''), 'turn-label')); main.appendChild(heading);
    const reaction = reactionBanner(); if (reaction) main.appendChild(reaction);
    const layout = el('div', 'adventure-layout'); const party = el('aside', 'party-sidebar'); party.setAttribute('aria-label', t('party'));
    for (const actor of current.actors || []) if (actor.kind === 'player') party.appendChild(actorCard(actor)); party.appendChild(resourcePanel());
    const center = el('section', 'map-column'); const frame = el('div', 'map-frame'); const announcement = el('div', 'map-announcement'); announcement.setAttribute('aria-live', 'polite');
    const map = tacticalMap(current, { locale: state.locale, t, memberId: state.view.me.id, selection: state.tile, onTile: tileAction, onSelection: point => { state.tile = point; announcement.textContent = map.describe(point); } }); disposers.push(map.dispose);
    const caption = el('div', 'map-caption'); caption.append(el('span', '', t('mapHelp')), el('span', 'keyboard-help', t('mapKeyHelp'))); frame.append(map.canvas, caption); center.append(frame, announcement);
    const goals = el('section', 'objective-strip'); goals.appendChild(el('h3', '', t('objective')));
    for (const objective of current.objectives || []) { const row = el('div', 'objective-item' + (objective.complete ? ' complete' : '')); row.append(glyph(objective.complete ? 'check' : 'lantern'), el('span', '', local(objective.title || objective.text))); goals.appendChild(row); }
    if (!current.objectives?.length) goals.appendChild(el('p', 'small muted', local(ep.intro)));
    center.appendChild(goals);
    const sidebar = el('aside', 'story-sidebar'); sidebar.appendChild(journal());
    if (current.privateGoal) { const secret = el('details', 'private-goal'); secret.append(el('summary', '', t('privateGoal')), el('p', '', local(current.privateGoal.title)), el('p', '', local(current.privateGoal.description || current.privateGoal.text)), el('p', 'small', t('privateHint'))); sidebar.appendChild(secret); }
    layout.append(party, center, sidebar); main.append(layout, actionDock()); return main;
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
    const main = el('main', 'milestone-page'); main.id = 'main'; const completed = campaign()?.status === 'completed' || game()?.phase === 'ended';
    const hero = el('section', 'milestone-hero'); const art = el('div', 'milestone-scene'); appendScene(art, { width: 640, height: 280 });
    hero.append(art, el('div', 'eyebrow', t(completed ? 'navLibrary' : 'milestone')), el('h1', '', t(completed ? 'campaignComplete' : 'campRestTitle')), el('p', '', t(completed ? 'campaignCompleteCopy' : 'campRestCopy'))); main.appendChild(hero);
    if (completed) {
      const row = el('div', 'button-row'); row.append(button(t('downloadChronicle'), downloadChronicle, { icon: 'book' }), button(t('backHome'), showLibrary, { className: 'primary', icon: 'arrow' })); main.append(row, journal({ full: true })); return main;
    }
    const grid = el('div', 'milestone-grid'); const growth = el('section', 'panel'); const advancement = game()?.advancement;
    growth.append(el('h2', '', t('growthTitle')), el('p', 'muted small', t('growthCopy')));
    if (advancement?.targetLevel) growth.appendChild(el('span', 'badge gold', t('level', { level: advancement.targetLevel })));
    const changes = el('ul', 'growth-list'); for (const change of Array.isArray(advancement?.changes) ? advancement.changes : advancement?.changes ? [advancement.changes] : []) changes.appendChild(el('li', '', local(change.text || change))); growth.appendChild(changes);
    growth.appendChild(button(t(ownMember()?.confirmed ? 'growthConfirmed' : 'confirmGrowth'), () => campaignCommand('level-confirm'), { className: 'primary wide', icon: 'check', disabled: ownMember()?.confirmed, key: 'level-confirm' }));
    const company = el('section', 'panel'); company.append(el('h3', '', t('party')), renderParty({ showConfirmed: true }));
    const allConfirmed = campaign().members?.every(member => member.confirmed);
    company.appendChild(el('p', 'muted small', t('waitingGrowth')));
    if (isHost()) company.appendChild(button(t('continueRoad'), () => campaignCommand('advance'), { className: 'primary wide', icon: 'arrow', disabled: !allConfirmed || campaign().access?.allowed === false && !(campaign().access?.availableRuns > 0), key: 'advance-campaign' }));
    grid.append(growth, company); main.appendChild(grid);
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
    document.title = t('brand') + ' · ' + t('subtitle');
    root.replaceChildren(renderHeader());
    let page, sceneKey = state.screen;
    if (state.screen === 'guide') page = guidePage();
    else if (state.screen === 'library') page = libraryPage();
    else if (state.view?.campaign) {
      if (campaign().status === 'lobby' || !game()) { page = campPage(); sceneKey = 'camp'; }
      else if (['camp','ended'].includes(game()?.phase) || campaign().status === 'completed') { page = milestonePage(); sceneKey = 'milestone'; }
      else { page = adventurePage(); sceneKey = 'adventure'; }
    } else page = homePage();
    root.append(page, renderFooter()); updateStatus();
    if (previousScene && sceneKey !== previousScene) window.scrollTo({ top: 0, behavior: 'instant' }); previousScene = sceneKey;
    if (focused) [...root.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === focused)?.focus({ preventScroll: true });
    const scroll = root.querySelector('.journal-entries'); if (scroll) scroll.scrollTop = journalScroll;
  }
  function receiveCampaign(view) {
    if (!view?.campaign) return;
    state.view = view; state.screen = 'campaign'; state.pending = false;
    if (view.me?.uiLocale) state.locale = normalizeLocale(view.me.uiLocale);
    closeDialog(); render();
  }
  net.onHello = message => {
    state.account = message.account || null; state.connected = true; state.pending = false;
    setStorageIdentity(net.server, state.account);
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
    if (state.account !== identity.account) { state.view = null; state.library = []; state.screen = 'home'; }
    state.account = identity.account; setStorageIdentity(identity.server, identity.account);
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
  net.onError = message => { state.pending = false; updateStatus(); notice(state.locale === 'en' && /[\u3400-\u9fff]/.test(message) ? t('failed') : message, true); };
  net.onAck = message => { state.pending = net.pending.size > 0; updateStatus(); if (!message.ok && message.msg) notice(campaignRuleError(message.code, state.locale) || t('failed'), true); };
  const keydown = event => { if (event.key === 'Escape' && !dialog && state.action !== 'move') { state.action = 'move'; state.targetId = ''; render(); } };
  document.addEventListener('keydown', keydown);
  const statusTimer = setInterval(() => { state.connected = net.ws?.readyState === 1; updateStatus(); }, 1500);
  const heartbeat = setInterval(() => net.send('ping'), 25000);
  render();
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
