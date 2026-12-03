// Real browser/API proof for four presentations of one ephemeral authoritative game.
// No test command writes HP, RNG, positions or other engine state directly.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { auditCampaignAccessibility } from './campaign-accessibility.mjs';

const browserMode = process.env.DND_ART_LAB_BROWSER_MODE;
if (!browserMode) {
  const directory = resolve(process.env.DND_ART_LAB_SHOTS_DIR || 'test-results/art-lab');
  await mkdir(directory, { recursive: true });
  const start = Date.now(), cases = [];
  for (const mode of ['webgl', 'svg']) {
    const caseDirectory = join(directory, mode);
    const exitCode = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [process.argv[1]], { env: { ...process.env, DND_ART_LAB_BROWSER_MODE: mode, DND_ART_LAB_SHOTS_DIR: caseDirectory }, stdio: 'inherit' });
      child.once('error', reject); child.once('exit', code => resolve(code ?? 1));
    });
    let result;
    try { result = JSON.parse(await readFile(join(caseDirectory, 'result.json'), 'utf8')); } catch { result = { passed: false, error: 'No case result was produced.' }; }
    cases.push({ mode, exitCode, resultPath: join(caseDirectory, 'result.json'), ...result });
  }
  const report = { passed: cases.every(result => result.exitCode === 0 && result.passed), completedAt: new Date().toISOString(),
    elapsedSeconds: Math.round((Date.now() - start) / 1000), cases };
  await writeFile(join(directory, 'result.json'), JSON.stringify(report, null, 2));
  console.log('Art lab browser matrix: ' + (report.passed ? 'PASS' : 'FAIL') + ' (real WebGL and explicitly disabled-WebGL software 3D).');
  if (!report.passed) process.exitCode = 1;
} else {
assert(['webgl', 'svg'].includes(browserMode), 'Unsupported art-lab browser verification mode');
const STYLES = ['pixel', 'storybook', 'diorama', 'tabletop'];
const artifacts = resolve(process.env.DND_ART_LAB_SHOTS_DIR || 'test-results/art-lab');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const sha = value => createHash('sha256').update(value).digest('hex');
const started = Date.now(), errors = [], warnings = [], checks = [], sessions = [];
let browser, context, page, lastResponse = null;
await mkdir(artifacts, { recursive: true });
await rm(join(artifacts, 'result.json'), { force: true });
async function freePort() {
  return new Promise((resolve, reject) => { const probe = createServer(); probe.once('error', reject); probe.listen(0, '127.0.0.1', () => { const port = probe.address().port; probe.close(() => resolve(port)); }); });
}
async function startServer(enabled) {
  const port = await freePort(), base = `http://127.0.0.1:${port}`, data = await mkdtemp(join(tmpdir(), 'lantern-art-lab-'));
  const child = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, DND_ART_LAB: enabled ? '1' : '0', DND_ENABLE_LEGACY: '0',
    DND_OFFLINE: '1', DND_PAYMENTS_ENABLED: '0', DND_PILOT_FREE: '0', DND_PORT: String(port), DND_DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  const running = { child, base, data, log: '' }; sessions.push(running);
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { running.log = (running.log + chunk).slice(-30000); });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('Server exited: ' + running.log);
    try { if ((await fetch(base + '/')).ok) return running; } catch {}
    await pause(100);
  }
  throw new Error('Art lab server did not start: ' + running.log);
}
async function stopServer(running) {
  if (running.child.exitCode === null) { running.child.kill('SIGTERM'); await Promise.race([new Promise(resolve => running.child.once('exit', resolve)), pause(3000)]); }
  if (running.child.exitCode === null) running.child.kill('SIGKILL');
}
function durableSnapshot(directory) {
  const database = new DatabaseSync(join(directory, 'adventures.sqlite'), { readOnly: true });
  try { return { documents: database.prepare('SELECT key,value FROM documents ORDER BY key').all(), actions: database.prepare('SELECT * FROM actions ORDER BY actor,request_id').all() }; }
  finally { database.close(); }
}
function core(view) {
  const game = view.game;
  return { version: view.campaign.version, phase: game.phase, episode: game.episode?.id, encounterId: game.encounterId || null,
    worldTimeMinutes: game.worldTimeMinutes, turn: game.turn || null,
    actors: game.actors.map(actor => ({ id: actor.id, kind: actor.kind, hp: actor.hp, maxHp: actor.maxHp, dead: !!actor.dead,
      position: actor.position, turn: actor.turn || null })).sort((a, b) => a.id.localeCompare(b.id)) };
}
function browserProbe() {
  const pending = new Set(); let scheduled = 0, completed = 0;
  const request = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => { let id; id = request(time => { pending.delete(id); completed++; callback(time); }); pending.add(id); scheduled++; return id; };
  window.cancelAnimationFrame = id => { pending.delete(id); return cancel(id); };
  const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
  const registry = new Map([[window, new Map()], [document, new Map()]]), origins = new WeakMap();
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (!registry.has(this) || !listener) return add.call(this, type, listener, options);
    const capture = typeof options === 'boolean' ? options : !!options?.capture, byType = registry.get(this);
    if (!byType.has(type)) byType.set(type, new Map());
    const listeners = byType.get(type); if (!listeners.has(listener)) listeners.set(listener, new Map());
    const variants = listeners.get(listener); if (variants.has(capture)) return;
    const clean = () => { variants.delete(capture); if (!variants.size) listeners.delete(listener); };
    const wrapped = event => { if (options?.once) clean(); if (typeof listener === 'function') listener.call(this, event); else listener.handleEvent(event); };
    const stack = new Error().stack || '';
    // AxeBuilder injects a fresh frame messenger on every audit. Attribute only
    // its exact handler + call stack; unrelated message listeners remain checked.
    const axeMessenger = type === 'message' && /setDefaultFrameMessenger|_respondable\.updateMessenger/.test(stack) && String(listener).includes('messageHandler(messageEvent, topicHandler)');
    origins.set(wrapped, { axeMessenger });
    variants.set(capture, wrapped);
    if (options?.signal) add.call(options.signal, 'abort', clean, { once: true });
    return add.call(this, type, wrapped, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    const capture = typeof options === 'boolean' ? options : !!options?.capture;
    const variants = registry.get(this)?.get(type)?.get(listener), wrapped = variants?.get(capture);
    if (wrapped) { variants.delete(capture); if (!variants.size) registry.get(this).get(type).delete(listener); }
    return remove.call(this, type, wrapped || listener, options);
  };
  const summarize = excludeAxe => [...registry.entries()].flatMap(([target, types]) => [...types.entries()].map(([type, listeners]) => ({ target: target === window ? 'window' : 'document', type,
    count: [...listeners.values()].reduce((sum, variants) => sum + [...variants.values()].filter(listener => !excludeAxe || !origins.get(listener)?.axeMessenger).length, 0) }))).filter(entry => entry.count).sort((a, b) => (a.target + a.type).localeCompare(b.target + b.type));
  window.__artLabProbe = () => ({ pendingRaf: pending.size, scheduledRaf: scheduled, completedRaf: completed,
    globalListeners: summarize(false), nonAuditGlobalListeners: summarize(true),
    attributedAxeMessageListeners: [...registry.get(window).get('message')?.values() || []].reduce((sum, variants) => sum + [...variants.values()].filter(listener => origins.get(listener)?.axeMessenger).length, 0) });
}
// Frontend contract adapters are deliberately inspection-only. Actions below
// use native DOM controls and real pointer/keyboard events.
async function inspect() { return page.evaluate(() => structuredClone(window.__artLab.state)); }
async function view() { return (await inspect()).view; }
async function waitReady() { await page.waitForFunction(() => window.__artLab?.state?.view?.game && !window.__artLab.state.pending); }
const control = action => page.locator(`[data-action="${action}"]`);
async function mutated(perform, label) {
  const before = (await view()).campaign.version;
  await perform();
  await page.waitForFunction(version => window.__artLab.state.view.campaign.version > version || !!window.__artLab.state.error, before, { timeout: 15000 });
  const state = await inspect(); assert(!state.error, label + ': ' + JSON.stringify(state.error));
  await waitReady(); checks.push(label); return view();
}
async function capture(name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(artifacts, name + '.png'), fullPage: true, animations: 'disabled' });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': document overflow');
  await auditCampaignAccessibility(page, { name, directory: artifacts });
}

async function diagnostics() { return page.evaluate(() => window.__artLab.diagnostics()); }
async function synchronized(label) {
  await waitReady();
  const current = await view();
  await page.waitForFunction(version => {
    const d = window.__artLab.diagnostics();
    return d.active === 4 && Object.values(d.renderers).length === 4 && Object.values(d.renderers).every(renderer => renderer.lastRenderedVersion === version && renderer.ready !== false);
  }, current.campaign.version, { timeout: 20000 });
  // The 3D actor transition is a presentation animation, not a second game state.
  await pause(420);
  const d = await diagnostics();
  assert.deepEqual(Object.keys(d.renderers).sort(), [...STYLES].sort(), label + ': four live renderers');
  assert.equal(d.created - d.disposed, d.active, label + ': every superseded renderer is disposed');
  const expectedActors = current.game.actors.map(actor => ({ id: actor.id, hp: actor.hp, position: actor.position })).sort((a, b) => a.id.localeCompare(b.id));
  for (const [style, renderer] of Object.entries(d.renderers)) {
    assert(Array.isArray(renderer.actors), label + ': ' + style + ' exposes actual painted actors');
    const actualActors = renderer.actors.map(actor => ({ id: actor.id, hp: actor.hp, position: actor.position })).sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(actualActors, expectedActors, label + ': ' + style + ' draws authoritative positions/HP');
    assert.equal(renderer.turnActorId, current.game.turn?.actorId || null, label + ': ' + style + ' draws authoritative turn');
  }
  for (let attempt = 0; attempt < 40 && lastResponse?.view?.campaign.version !== current.campaign.version; attempt++) await pause(25);
  assert(lastResponse?.ok, label + ': a successful real API response exists');
  assert.deepEqual(core(current), core(lastResponse.view), label + ': frontend matches the authoritative API response');
  const webgl = d.renderers.diorama;
  assert.equal(webgl.renderer, browserMode === 'svg' ? 'svg-three' : 'webgl-three', label + ': diorama uses the expected real Three renderer');
  if (webgl.rawRenderedActors || webgl.actors) for (const actor of webgl.rawRenderedActors || webgl.actors) {
    const expected = current.game.actors.find(entry => entry.id === actor.id);
    assert(expected, label + ': rendered actor belongs to this game');
    assert.deepEqual(actor.position, expected.position, label + ': 3D logical coordinates agree');
    assert.equal(actor.hp, expected.hp, label + ': 3D HP agrees');
    assert(actor.renderedPosition && Math.abs(actor.renderedPosition.x - expected.position.x) < .01 && Math.abs(actor.renderedPosition.y - expected.position.y) < .01, label + ': rendered 3D mesh converges to the authoritative grid');
  }
  checks.push('synchronized:' + label);
  return d;
}
async function clickCell(style, cell) {
  const canvas = page.locator(`.art-view[data-renderer="${style}"] .tactical-canvas`).first();
  await canvas.scrollIntoViewIfNeeded();
  const point = await page.evaluate(({ style, cell }) => window.__artLab.project(style, cell), { style, cell });
  const rect = await canvas.boundingBox();
  assert(point && Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height,
    style + ': projected cell lies inside the live canvas');
  await page.mouse.click(point.x, point.y);
}
async function images(prefix) {
  const values = {};
  for (const style of STYLES) {
    const bytes = await page.locator(`.art-view[data-renderer="${style}"] .tactical-canvas`).first().screenshot({ path: join(artifacts, `${prefix}-${style}.png`), animations: 'disabled' });
    assert(bytes.length > 1500, style + ': canvas contains a rendered scene'); values[style] = sha(bytes);
  }
  return values;
}
async function moveTo(cell) {
  await control('move').click();
  if (!await page.locator('.lab-control-secondary').getAttribute('open')) await page.locator('.lab-control-secondary summary').click();
  await page.locator('#lab-x').fill(String(cell.x)); await page.locator('#lab-y').fill(String(cell.y));
  await control('aim').click();
  return mutated(() => page.locator('#lab-use-action').click(), 'move:' + cell.x + ',' + cell.y);
}
async function reset() { return mutated(() => control('reset').click(), 'reset'); }

try {
  const disabled = await startServer(false);
  for (const path of ['/art-lab.html', '/js/art-lab/app.mjs', '/css/art-lab.css']) assert.equal((await fetch(disabled.base + path)).status, 404, path + ' must be gated');
  assert.equal((await fetch(disabled.base + '/api/art-lab', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'create' }) })).status, 404, 'The anonymous demo API must be gated');
  checks.push('disabled-flag-denies-page-modules-and-api'); await stopServer(disabled);
  const enabled = await startServer(true), beforeDatabase = durableSnapshot(enabled.data);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(chromium.executablePath()) ? undefined : existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({ executablePath, args: browserMode === 'svg' ? ['--disable-webgl', '--disable-webgl2'] : ['--enable-unsafe-swiftshader'] });
  context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.addInitScript(browserProbe); await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
  page = await context.newPage();
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); else if (message.type() === 'warning') warnings.push(message.text()); });
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/art-lab') requests.push({ method: request.method(), op: request.postDataJSON()?.op }); });
  page.on('response', async response => { if (new URL(response.url()).pathname === '/api/art-lab') { try { lastResponse = await response.json(); } catch {} } });
  await page.goto(enabled.base + '/art-lab.html'); await waitReady(); await synchronized('initial');
  assert.equal(await page.locator('.art-view').count(), 4);
  for (const style of STYLES) {
    assert.equal(await page.locator(`.art-view[data-renderer="${style}"] .tactical-canvas`).count(), 1, style + ': one live interaction surface');
    const graphics = page.locator(`.art-view[data-renderer="${style}"] ${style === 'diorama' && browserMode === 'svg' ? 'svg' : 'canvas'}`);
    assert.equal(await graphics.count(), 1, style + ': actual live canvas/SVG geometry is mounted');
    assert.equal(await page.locator(`.art-view[data-renderer="${style}"] img`).count(), 0, style + ': no screenshot substitute');
  }
  assert(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1/.test(await page.locator('meta[name="viewport"]').getAttribute('content')), 'Browser zoom remains available');
  const initial = core(await view()); delete initial.version;
  const initialImages = await images('initial'); assert.equal(new Set(Object.values(initialImages)).size, 4, 'Four renderers produce distinct visual presentations');
  await capture('desktop-four-views');
  const baselineProbe = await page.evaluate(() => window.__artLabProbe());
  const baselineDiagnostics = await diagnostics();

  // Picking one shared cell must round-trip through each real presentation,
  // including the diorama ground-plane projection, without a game command.
  for (const style of STYLES) {
    const before = core(await view()), count = requests.length;
    await clickCell(style, { x: 8, y: 9 });
    const selection = (await inspect()).selection;
    assert.equal(selection.x, 8, style + ': picked grid x'); assert.equal(selection.y, 9, style + ': picked grid y');
    await page.locator(`.art-view[data-renderer="${style}"] .tactical-canvas`).focus();
    await page.keyboard.press('ArrowLeft');
    assert.deepEqual((await inspect()).selection, { x: 7, y: 9 }, style + ': keyboard selection uses the shared grid');
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(core(await view()), before, style + ': pointer selection is presentation only');
    assert.equal(requests.length, count, style + ': picking sends no action');
  }
  checks.push('four-renderer-pointer-grid-roundtrip');

  const beforePresentation = core(await view()), beforePresentationRequests = requests.length;
  for (let cycle = 0; cycle < 3; cycle++) for (const style of STYLES) {
    await page.locator(`[data-focus-style="${style}"]`).click();
    await page.locator(`[data-prefer-style="${style}"]`).click();
    if (cycle === 0) {
      await page.waitForFunction(style => { const d = window.__artLab.diagnostics(); return d.active === 1 && d.renderers[style]?.ready !== false && d.renderers[style]?.lastRenderedVersion === window.__artLab.state.view.campaign.version; }, style);
      await pause(250); await capture('focused-' + style);
      await page.locator('#lab-zoom-in').click(); await page.locator('#lab-zoom-out').click();
      await clickCell(style, { x: 8, y: 9 });
      assert.deepEqual((await inspect()).selection, { x: 8, y: 9 }, style + ': focused/zoomed grid selection agrees');
      if (style === 'diorama') {
        await page.locator('.art-view[data-renderer="diorama"] .tactical-canvas').focus(); await page.keyboard.press('q'); await pause(100);
        await clickCell(style, { x: 8, y: 9 });
        assert.deepEqual((await inspect()).selection, { x: 8, y: 9 }, 'Rotated 3D camera still picks the same authoritative grid');
        await page.keyboard.press('e');
      }
    }
    await page.locator(`[data-focus-style="${style}"]`).click();
  }
  assert.deepEqual(core(await view()), beforePresentation, 'Focus and preference preserve authoritative positions, HP, turn and version');
  assert.equal(requests.length, beforePresentationRequests, 'Presentation controls never call the game API');
  checks.push('presentation-switches-are-read-only');

  const beforeMember = core(await view()); delete beforeMember.version;
  await mutated(() => page.locator('#lab-member').selectOption('lab-rogue'), 'select-rogue');
  const afterMember = core(await view()); delete afterMember.version;
  assert.deepEqual(afterMember, beforeMember, 'Viewing another character does not alter the engine');
  await synchronized('member-selection');
  await mutated(() => page.locator('#lab-member').selectOption('lab-fighter'), 'select-fighter');
  await reset(); await synchronized('reset-before-keyboard');
  const resetImages = await images('before-movement');
  await clickCell('pixel', { x: 2, y: 10 }); await control('move').click();
  await page.locator('.art-view[data-renderer="pixel"] .tactical-canvas').focus();
  await page.keyboard.press('ArrowUp');
  assert.deepEqual({ x: (await inspect()).selection.x, y: (await inspect()).selection.y }, { x: 2, y: 9 }, 'Keyboard cursor follows shared grid');
  await mutated(() => page.keyboard.press('Enter'), 'keyboard-move');
  assert.deepEqual((await view()).game.actors.find(actor => actor.id === 'lab-fighter').position, { x: 2, y: 9 });
  await synchronized('keyboard-movement');
  const movedImages = await images('after-movement');
  for (const style of STYLES) assert.notEqual(movedImages[style], resetImages[style], style + ': canvas redraws the live move');

  // Approach through legal movement, preserving the seeded real initiative and
  // attack roll. No fixture can override positions, HP, RNG or combat outcomes.
  for (let attempt = 0; attempt < 4; attempt++) {
    const state = await view(), fighter = state.game.actors.find(actor => actor.id === 'lab-fighter');
    if (state.game.phase === 'combat' && fighter.position.x === 13 && fighter.position.y === 5) break;
    await moveTo({ x: 13, y: 5 });
  }
  let current = await view(); assert.equal(current.game.phase, 'combat'); assert.equal(current.game.turn.actorId, 'lab-fighter');
  const target = current.game.actors.find(actor => actor.kind === 'monster' && !actor.dead), hp = target.hp;
  await control('attack').click(); await page.locator('#lab-target').selectOption(target.id); await page.locator('#lab-weapon').selectOption('greatsword');
  await mutated(() => page.locator('#lab-use-action').click(), 'real-attack');
  assert((await view()).game.actors.find(actor => actor.id === target.id).hp < hp, 'A real authoritative attack reduces enemy HP');
  await synchronized('attack-damage'); await images('after-attack'); await capture('combat-four-views');
  const turnBefore = (await view()).game.turn.actorId;
  await mutated(() => control('endturn').click(), 'end-turn');
  assert.notEqual((await view()).game.turn.actorId, turnBefore, 'Real initiative advances');
  await synchronized('next-turn');

  await reset(); await synchronized('final-reset');
  const resetCore = core(await view()); delete resetCore.version; assert.deepEqual(resetCore, initial, 'Reset restores the original seeded game, not accumulated combat damage');
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    if (viewport.width === 390) {
      const beforeLocale = core(await view()); await page.locator('#lab-language').selectOption('zh-CN');
      assert.deepEqual(core(await view()), beforeLocale, 'Local language changes do not mutate the game');
      assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
    } else await page.locator('#lab-language').selectOption('en');
    await pause(300); await synchronized('resize-' + viewport.width);
    await capture('responsive-' + viewport.width);
    for (const style of STYLES) {
      const canvas = page.locator(`.art-view[data-renderer="${style}"] .tactical-canvas`), bounds = await canvas.boundingBox();
      const stage = await page.locator(`.art-view[data-renderer="${style}"] .lab-stage`).boundingBox();
      assert(bounds && bounds.width > 100 && bounds.height > 100 && stage.width <= viewport.width, style + ': usable canvas contained by a responsive stage');
      if (bounds.width > stage.width + 1) assert(await canvas.evaluate(node => ['auto', 'scroll'].includes(getComputedStyle(node.parentElement).overflowX)), style + ': oversized native-pixel map remains pannable inside its stage');
    }
  }
  await page.evaluate(() => { document.documentElement.style.zoom = '200%'; }); await pause(300); await capture('browser-zoom-200');
  await page.evaluate(() => { document.documentElement.style.zoom = ''; }); await pause(300);
  const finalDiagnostics = await synchronized('lifecycle-final'), finalProbe = await page.evaluate(() => window.__artLabProbe());
  assert.equal(finalDiagnostics.active, 4, 'Only four renderer instances remain live');
  assert.equal(finalDiagnostics.created - finalDiagnostics.disposed, 4, 'Repeated mounts dispose every replaced renderer');
  assert(finalDiagnostics.created >= baselineDiagnostics.created, 'Lifecycle counters are monotonic');
  assert(finalProbe.pendingRaf <= baselineProbe.pendingRaf + 1, 'Repeated view changes do not accumulate animation loops');
  assert.deepEqual(finalProbe.nonAuditGlobalListeners, baselineProbe.nonAuditGlobalListeners, 'Repeated view changes do not accumulate application or other non-audit global listeners');
  for (const type of ['resize', 'pagehide', 'pageshow']) assert.equal(finalProbe.nonAuditGlobalListeners.find(entry => entry.target === 'window' && entry.type === type)?.count, 1, type + ': exactly one application lifecycle listener');
  const history = [];
  for (let cycle = 0; cycle < 2; cycle++) {
    await page.goto(enabled.base + '/rules.html');
    await page.goBack(); await waitReady();
    await synchronized('history-return-' + (cycle + 1));
    await reset(); await moveTo({ x: 2, y: 9 });
    assert.deepEqual((await view()).game.actors.find(actor => actor.id === 'lab-fighter').position, { x: 2, y: 9 }, 'Controls remain usable after a real history return');
    const restored = await synchronized('history-movement-' + (cycle + 1));
    assert.equal(restored.active, 4);
    history.push({ cycle: cycle + 1, activeRenderers: restored.active, movementAccepted: true });
  }
  await capture('history-return-working');
  assert.deepEqual(durableSnapshot(enabled.data), beforeDatabase, 'Art lab creates no account, campaign, pilot or receipt persistence');
  assert.deepEqual(errors, [], 'No browser runtime or console errors');
  const report = { passed: true, completedAt: new Date().toISOString(), elapsedSeconds: Math.round((Date.now() - started) / 1000),
    styles: STYLES, browserMode, authoritativeEngine: true, threeRenderer: browserMode === 'svg' ? 'svg-three' : 'webgl-three', realWebGL: browserMode === 'webgl', staticScreenshotSubstitutes: false, persistedGameChanges: false,
    apiRequests: requests.length, history, checks, listenerAttribution: 'Only axe frame-messenger handlers identified by exact function body and registration stack are excluded; all raw counts remain in the probe evidence.', baselineDiagnostics, finalDiagnostics, baselineProbe, finalProbe, warnings };
  await writeFile(join(artifacts, 'result.json'), JSON.stringify(report, null, 2));
  await context.tracing.stop();
  console.log('Art lab ' + browserMode + ' passed: four live renderers share authoritative movement, attack damage, initiative and reset; presentation is read-only, picking matches, and no durable game data changes.');
} catch (error) {
  await writeFile(join(artifacts, 'result.json'), JSON.stringify({ passed: false, failedAt: new Date().toISOString(), error: error.message, checks, errors, warnings }, null, 2));
  if (page) {
    await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
    const failedState = await inspect().catch(() => null); if (failedState) delete failedState.sessionId;
    await writeFile(join(artifacts, 'failure-state.json'), JSON.stringify(failedState, null, 2));
    await context.tracing.stop({ path: join(artifacts, 'failure-trace.zip') }).catch(() => {});
  }
  for (const [index, running] of sessions.entries()) await writeFile(join(artifacts, `server-${index}.log`), running.log);
  throw error;
} finally {
  await browser?.close();
  for (const running of sessions) { await stopServer(running); await rm(running.data, { recursive: true, force: true }); }
}

}
