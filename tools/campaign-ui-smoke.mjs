// Full browser journey: three accounts, all preset classes, four real episodes,
// real signed payment fulfillment, consent, rests, reactions and advancement.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createBrowserJourney } from './campaign-browser-driver.mjs';
import { auditCampaignAccessibility } from './campaign-accessibility.mjs';
import { fixtureEnvironment, markFixturePaid } from '../tests/pilot/stripe-preload.mjs';

const port = process.env.DND_CAMPAIGN_UI_PORT ? Number(process.env.DND_CAMPAIGN_UI_PORT) : await new Promise((resolve, reject) => { const probe = createServer(); probe.once('error', reject); probe.listen(0, '127.0.0.1', () => { const port = probe.address().port; probe.close(() => resolve(port)); }); }), base = `http://127.0.0.1:${port}`;
const data = await mkdtemp(join(tmpdir(), 'lantern-ui-')), stripeFile = join(data, 'stripe-fixture.json');
const artifacts = resolve(process.env.DND_CAMPAIGN_SHOTS_DIR || 'test-results/campaign-ui'); await mkdir(artifacts, { recursive: true });
const startedAt = Date.now();
await rm(join(artifacts, 'result.json'), { force: true });
let serverLog = '', browser;
const contexts = [], pages = [], errors = [];
const server = spawn(process.execPath, ['--import', './tests/pilot/stripe-preload.mjs', 'server/index.mjs'], { env: { ...process.env, ...fixtureEnvironment, DND_STRIPE_TEST_FIXTURE: stripeFile, DND_PUBLIC_ORIGIN: base, DND_PORT: String(port), DND_DATA_DIR: data, DND_OFFLINE: '1', DND_SEED: '421' }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', chunk => { serverLog = (serverLog + chunk).slice(-20000); }); server.stderr.on('data', chunk => { serverLog = (serverLog + chunk).slice(-20000); });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms)), control = (page, key) => page.locator(`[data-focus="${key}"]`);
async function changed(page, fn) { const version = await page.evaluate(() => window.__campaignApp.state.view?.campaign.version || 0); await fn(); await page.waitForFunction(previous => (window.__campaignApp.state.view?.campaign.version || 0) > previous, version, { timeout: 12000 }); }
async function register(page, account, zh = false) {
  await control(page, 'sign-in').click(); await page.getByRole('button', { name: zh ? '创建账号' : 'Create account', exact: true }).click(); await page.locator('#auth-username').fill(account); await page.locator('#auth-password').fill('Lantern-test-1234'); await control(page, 'auth-submit').click(); await page.waitForFunction(account => window.__campaignApp.state.account === account, account); await page.locator('dialog').waitFor({ state: 'detached' });
}
async function capture(page, name, fullPage = true) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(artifacts, name + '.png'), fullPage, animations: 'disabled' });
  if (fullPage) await page.screenshot({ path: join(artifacts, name + '-viewport.png'), fullPage: false, animations: 'disabled' });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': horizontal page overflow');
  await auditCampaignAccessibility(page, { name, directory: artifacts });
}
try {
  for (let i = 0; i < 100; i++) { if (server.exitCode !== null) throw new Error('Server stopped: ' + serverLog); try { if (serverLog.includes('http://localhost:' + port) && (await fetch(base + '/')).ok) break; } catch {} if (i === 99) throw new Error('Server startup timed out: ' + serverLog); await pause(100); }
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(chromium.executablePath()) ? undefined : existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  // This journey exercises the software fallback before switching to the two legacy styles.
  browser = await chromium.launch({ executablePath, args: ['--disable-webgl'] });
  for (const options of [{ viewport: { width: 1440, height: 1000 }, locale: 'en-US', deviceScaleFactor: 1 }, { viewport: { width: 390, height: 844 }, locale: 'zh-CN', deviceScaleFactor: 2, hasTouch: true, isMobile: true }, { viewport: { width: 1280, height: 800 }, locale: 'en-US', deviceScaleFactor: 1.25 }]) {
    const context = await browser.newContext({ ...options, reducedMotion: 'reduce', serviceWorkers: 'block' }); contexts.push(context); await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    const page = await context.newPage(); pages.push(page); page.on('pageerror', error => { errors.push(error.message); console.error(error); }); await page.goto(base); await page.waitForFunction(() => window.__campaignApp?.state.connected);
    assert(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1/.test(await page.locator('meta[name="viewport"]').getAttribute('content')), 'Browser zoom must remain available');
  }
  const [host, guest, rogue] = pages;
  await capture(host, 'home-desktop'); await capture(guest, 'home-mobile-zh');
  await host.keyboard.press('Tab'); assert(await host.evaluate(() => document.activeElement?.matches('a,button,input,select')), 'Keyboard focus must reach native controls');
  await control(host, 'presentation-settings').click(); await host.locator('#visual-style').selectOption('tabletop'); await host.keyboard.press('Escape'); await capture(host, 'home-tabletop-desktop');
  await control(host, 'presentation-settings').click(); await host.locator('#visual-style').selectOption('pixel'); await host.keyboard.press('Escape');
  const suffix = Date.now().toString(36);
  for (const [index, page] of pages.entries()) {
    await register(page, ['host_', 'cleric_', 'rogue_'][index] + suffix, index === 1);
    // Registration creates a separate presentation preference for each account.
    assert.equal(await page.evaluate(() => window.__campaignApp.state.visualStyle), 'diorama');
    await control(page, 'presentation-settings').click();
    await page.locator('#visual-style').selectOption('pixel');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__campaignApp.state.visualStyle === 'pixel');
  }
  await control(host, 'privacy-settings').click(); const consent = host.locator('input[name="analytics-consent"]'); await consent.waitFor(); assert.equal(await consent.isChecked(), false, 'Optional analytics default must be off');
  await consent.check(); await control(host, 'save-privacy').click(); await host.waitForFunction(() => window.__campaignApp.state.pilot.analyticsConsent === true); await capture(host, 'consent-opt-in-dialog', false);
  await consent.uncheck(); await control(host, 'save-privacy').click(); await host.waitForFunction(() => window.__campaignApp.state.pilot.analyticsConsent === false); await host.keyboard.press('Escape');
  await control(host, 'create-campaign').click(); await control(host, 'preset-fighter').waitFor(); await changed(host, () => control(host, 'preset-fighter').click()); const code = await host.locator('.invite-code').textContent();
  for (const [page, preset] of [[guest, 'cleric'], [rogue, 'rogue']]) {
    if (page === guest) {
      await page.goto(base + '/?invite=' + code);
      assert.equal(await page.locator('#invite-code').inputValue(), code);
      assert(!/请朋友分享/.test(await page.locator('dialog').innerText()), 'A filled invitation should not ask for a code');
    } else {
      await control(page, 'join-campaign').click();
      await page.locator('#invite-code').fill(code);
    }
    await page.locator('dialog form button[type="submit"]').click();
    await control(page, 'preset-' + preset).waitFor();
    await changed(page, () => control(page, 'preset-' + preset).click());
  }
  assert(await control(guest, 'ready').evaluate(b => b.getBoundingClientRect().bottom <= innerHeight),
    'The guest should see Ready after choosing a hero on a phone');
  await host.waitForFunction(() => window.__campaignApp.state.view.campaign.members.length === 3); await capture(host, 'camp-desktop'); await capture(guest, 'camp-mobile-zh');
  for (const page of pages) await changed(page, () => control(page, 'ready').click()); await changed(host, () => control(host, 'start-campaign').click());
  await host.locator('.tactical-canvas').waitFor(); await guest.locator('.tactical-canvas').waitFor(); assert.equal(await guest.locator('html').getAttribute('lang'), 'zh-CN');
  const campaignId = await host.evaluate(() => window.__campaignApp.state.view.campaign.id);
  await host.goto(base + '/?campaign=' + campaignId); await host.locator('.tactical-canvas').waitFor(); assert.equal(await host.evaluate(() => window.__campaignApp.state.view.campaign.id), campaignId);
  await host.locator('#ui-language').selectOption('zh-CN'); await host.waitForFunction(() => document.documentElement.lang === 'zh-CN'); await host.locator('#ui-language').selectOption('en'); await host.waitForFunction(() => document.documentElement.lang === 'en');
  const tile = await guest.locator('.tactical-canvas').evaluate(canvas => canvas.getBoundingClientRect().width / window.__campaignApp.state.view.game.map.width); assert(tile >= 44, 'Mobile default map cells must be legible touch targets');
  await control(guest, 'zoom-in').click(); assert.equal(await guest.evaluate(() => window.__campaignApp.state.zoom), 64); await control(guest, 'zoom-out').click(); await control(guest, 'center-map').click();
  // Presentation belongs to each local account. Switching is a read-only view operation.
  await host.waitForFunction(() => !window.__campaignApp.state.pending);
  await capture(host, 'pixel-play-desktop', false); await capture(guest, 'pixel-play-mobile-zh', false);
  const versionBeforeStyle = await host.evaluate(() => window.__campaignApp.state.view.campaign.version);
  const pixelCanvas = await host.locator('.tactical-canvas').evaluate(canvas => canvas.toDataURL());
  await control(host, 'play-menu').click(); await host.locator('#visual-style').selectOption('tabletop');
  await capture(host, 'presentation-menu-tabletop', false); await host.keyboard.press('Escape');
  await host.waitForFunction(() => document.activeElement?.dataset.focus === 'play-menu');
  assert.equal(await host.evaluate(() => window.__campaignApp.state.view.campaign.version), versionBeforeStyle, 'Changing presentation must not mutate the campaign');
  assert.equal(await guest.evaluate(() => window.__campaignApp.state.visualStyle), 'pixel', 'Another player keeps their own presentation');
  await host.waitForFunction(() => document.documentElement.dataset.visualStyle === 'tabletop');
  assert.notEqual(await host.locator('.tactical-canvas').evaluate(canvas => canvas.toDataURL()), pixelCanvas, 'Tabletop uses a distinct renderer');
  await host.reload(); await host.locator('.tactical-canvas').waitFor(); assert.equal(await host.evaluate(() => window.__campaignApp.state.visualStyle), 'tabletop', 'Presentation survives authenticated reload');
  assert.equal(await host.evaluate(() => window.__campaignApp.state.view.campaign.version), versionBeforeStyle, 'Reopening with a local preference preserves campaign version');
  await capture(host, 'tabletop-play-desktop', false);
  await control(host, 'action-attack').click(); await capture(host, 'tabletop-target-controls', false); await control(host, 'action-move').click();
  await control(guest, 'play-menu').click(); await guest.locator('#visual-style').selectOption('tabletop'); await guest.keyboard.press('Escape'); await capture(guest, 'tabletop-play-mobile-zh', false);
  await control(guest, 'play-menu').click(); await guest.locator('#visual-style').selectOption('pixel'); await guest.keyboard.press('Escape');
  const actorId = await host.evaluate(() => window.__campaignApp.state.view.game.me.id); await control(host, 'party-' + actorId).click();
  assert(!/Spell slots/.test(await host.locator('.resources-panel').textContent()), 'Fighters do not show irrelevant spell slots'); await capture(host, 'character-resource-dialog', false); await host.keyboard.press('Escape');
  await control(host, 'open-objectives').click(); await capture(host, 'objectives-dialog', false); await host.keyboard.press('Escape');
  await control(guest, 'open-journal').click(); await capture(guest, 'journal-dialog-mobile-zh', false); await guest.keyboard.press('Escape');
  const paidJourney = async index => {
    if (index !== 0) return;
    for (const page of pages) assert.equal(await page.evaluate(() => window.__campaignApp.state.view.campaign.access.allowed), false);
    // Returning with a success query alone is explicitly not proof of payment.
    await host.goto(base + '/?campaign=' + campaignId + '&purchase=success'); await control(host, 'unlock-campaign').waitFor(); assert.equal(await host.evaluate(() => window.__campaignApp.state.view.campaign.access.allowed), false);
    let checkout;
    await host.route('https://checkout.stripe.com/**', async route => { checkout = route.request().url().split('/').at(-1); await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Local checkout fixture</title><p>Provider checkout intercepted by the test harness.</p>' }); });
    await control(host, 'unlock-campaign').click(); await host.waitForURL('https://checkout.stripe.com/**'); assert.match(checkout, /^cs_test_browser_/);
    const signed = markFixturePaid(stripeFile, checkout); const response = await fetch(base + '/api/pilot/stripe-webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signed.signature }, body: signed.raw }); assert.equal(response.status, 200, await response.text());
    await host.goto(base + '/?campaign=' + campaignId + '&purchase=success&session_id=' + checkout); await control(host, 'advance-campaign').waitFor(); await host.waitForFunction(() => window.__campaignApp.state.view.campaign.access.availableRuns > 0);
    assert.equal(await host.evaluate(() => window.__campaignApp.state.view.campaign.access.allowed), false, 'Unused purchase is not bound until server advancement consumes it');
    await capture(host, 'paid-run-ready-desktop');
  };
  const journey = await createBrowserJourney(pages, { capture, onMilestone: paidJourney });
  // All three views are live on the same party when the host moves. The
  // observing player must see that exact square again after reconnecting.
  await control(rogue, 'play-menu').click();
  await rogue.locator('#visual-style').selectOption('diorama');
  await rogue.keyboard.press('Escape');
  const waitForReplica = async position => {
    await rogue.waitForFunction(({actorId, position}) => {
      const app = window.__campaignApp, d = app?.map?.diagnostics?.();
      const p = d?.actors?.find(a => a.id === actorId)?.renderedPosition;
      return d?.ready && d.renderer === 'svg-three' && d.lastRenderedVersion === app.state.view?.campaign.version &&
        p?.x === position.x && p.y === position.y;
    }, {actorId, position});
  };
  const styles = () => Promise.all(pages.map(page => page.evaluate(() => window.__campaignApp.state.visualStyle)));
  assert.deepEqual(await styles(), ['tabletop','pixel','diorama']);
  await waitForReplica((await journey.view()).me.position);
  const initial = (await journey.view()).me.position; await journey.act(host, { type: 'move', x: initial.x - 1, y: initial.y }); assert.deepEqual((await journey.view()).me.position, { x: initial.x - 1, y: initial.y });
  const moved = (await journey.view()).me.position;
  await waitForReplica(moved);
  const committed = await host.evaluate(() => window.__campaignApp.state.view.campaign.version);
  const rogueId = await rogue.evaluate(() => window.__campaignApp.state.view.me.id);
  const badge = page => control(page, 'party-' + rogueId).locator('.party-chip-offline');
  await rogue.goto('about:blank');
  assert.equal(await badge(host).innerText(), 'Offline');
  assert.equal(await badge(guest).innerText(), '离线');
  await rogue.goto(base + '/?campaign=' + campaignId);
  await waitForReplica(moved);
  for (const page of [host, guest]) await badge(page).waitFor({ state: 'detached' });
  assert.equal(await rogue.evaluate(() => window.__campaignApp.state.view.campaign.version), committed);
  assert.deepEqual(await styles(), ['tabletop','pixel','diorama']);
  await capture(rogue, 'diorama-rejoin', false);
  await control(rogue, 'play-menu').click();
  await rogue.locator('#visual-style').selectOption('pixel');
  await rogue.keyboard.press('Escape');
  console.log('Three simultaneous styles matched the host move before and after reconnect.');
  if (process.env.DND_CAMPAIGN_UI_SCOPE === 'presentation') {
    assert.equal(await control(host, 'endturn').count(), 0, 'Exploration does not offer a no-op End Turn');
    // The map scrolls underneath the overlay. Recentring and keyboard selection
    // must keep the whole selected cell clear of both heading and action dock.
    await guest.setViewportSize({ width: 320, height: 568 });
    await control(guest, 'center-map').click();
    const assertCellVisible = async () => assert(await guest.evaluate(() => {
      const { state } = window.__campaignApp;
      const { x, y } = state.tile || state.view.game.me.position;
      const rect = document.querySelector('.tactical-canvas').getBoundingClientRect();
      const size = rect.width / state.view.game.map.width;
      const top = document.querySelector('.adventure-heading').getBoundingClientRect().bottom;
      const bottom = document.querySelector('.party-and-actions').getBoundingClientRect().top;
      return rect.left+x*size >= 0 && rect.left+(x+1)*size <= innerWidth &&
        rect.top+y*size >= top && rect.top+(y+1)*size <= bottom;
    }), 'Selected terrain should stay between the mobile controls');
    await assertCellVisible();
    await guest.locator('.tactical-canvas').focus();
    for (const key of ['ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']) {
      await guest.keyboard.press(key); await assertCellVisible();
    }
    await guest.setViewportSize({ width: 390, height: 844 });
    await control(guest, 'action-move').click(); await control(guest, 'center-map').click();
    await capture(host, 'tabletop-movement-desktop', false);
    await control(host, 'play-menu').click(); await host.locator('#visual-style').selectOption('pixel'); await host.keyboard.press('Escape');
    await capture(host, 'pixel-movement-desktop', false); await capture(guest, 'pixel-movement-mobile-zh', false);
    await journey.act(host, { type: 'move', x: initial.x, y: initial.y }); assert.deepEqual((await journey.view()).me.position, initial, 'Keyboard movement remains authoritative after style switching');
    // A scaled canvas has different pointer coordinates from its CSS tiles.
    // Click through the real UI in both directions, as with keyboard movement.
    await host.evaluate(() => { document.documentElement.style.zoom = '150%'; });
    await control(host, 'center-map').click();
    for (const tile of [{ x: initial.x - 1, y: initial.y }, initial]) {
      const point = await host.locator('.tactical-canvas').evaluate((canvas, tile) => {
        const rect = canvas.getBoundingClientRect(), { width, height } = window.__campaignApp.state.view.game.map;
        return { x: rect.left + (tile.x + .5) * rect.width / width, y: rect.top + (tile.y + .5) * rect.height / height };
      }, tile);
      await changed(host, () => host.mouse.click(point.x, point.y));
      assert.deepEqual((await journey.view()).me.position, tile, 'Pointer movement follows rendered cells at 150% zoom');
    }
    await host.evaluate(() => { document.documentElement.style.zoom = ''; });
    await control(host, 'play-menu').click(); await host.locator('#visual-style').selectOption('tabletop'); await host.keyboard.press('Escape');
    await control(host, 'action-attack').click();
    const targetId = (await journey.view()).actors.find(actor => actor.kind === 'monster' && !actor.dead).id;
    await host.locator('#action-target').selectOption(targetId); await capture(host, 'tabletop-selected-target', false);
    assert.equal(await host.locator('#action-target').inputValue(), targetId);
    assert.deepEqual(errors, [], 'No browser runtime errors');
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ passed: true, scope: 'presentation', completedAt: new Date().toISOString(), elapsedSeconds: Math.round((Date.now() - startedAt) / 1000), presentationModes: ['pixel', 'tabletop', 'diorama'], liveReplicaAfterReconnect: true, localPresentationIsolation: true, realKeyboardMoves: 2, zoomedPointerMoves: 2, explorationEndTurnHidden: true }, null, 2));
    for (const context of contexts) await context.tracing.stop(); console.log('Campaign presentation checks passed: scoped local preference, keyboard focus/movement, contextual controls and three simultaneous styles and 3D reconnect.');
  } else {
  const coverage = await journey.run(); assert(coverage.reactions > 0, 'A real reaction/initiative decision must be exercised'); assert(coverage.rests > 0, 'Real rests must be exercised');
  await host.setViewportSize({ width: 320, height: 568 }); await capture(host, 'completed-small-mobile'); await host.setViewportSize({ width: 1280, height: 800 });
  await host.evaluate(() => { document.documentElement.style.zoom = '200%'; }); await capture(host, 'completed-zoom-200'); await host.evaluate(() => { document.documentElement.style.zoom = ''; });
  const download = host.waitForEvent('download'); await host.getByRole('button', { name: 'Download chronicle', exact: true }).click(); assert.match((await download).suggestedFilename(), /chronicle/);
  await control(host, 'nav-library').click(); await host.locator('.saved-campaign').waitFor(); assert.equal(await host.locator('.saved-campaign').count(), 1); await capture(host, 'completed-library');
  await control(host, 'sign-out').click(); await control(host, 'sign-in').waitFor(); assert.equal(await host.locator('.saved-campaign').count(), 0); assert.deepEqual(errors, [], 'No browser runtime errors');
  await writeFile(join(artifacts, 'result.json'), JSON.stringify({ passed: true, completedAt: new Date().toISOString(), locales: ['en', 'zh-CN'], realPlayers: 3, paidBySignedFixtureWebhook: true, renderOnlyFixtures: false, presentationModes: ['pixel', 'tabletop', 'diorama'], liveReplicaAfterReconnect: true, localPresentationIsolation: true, elapsedSeconds: Math.round((Date.now() - startedAt) / 1000), ...coverage }, null, 2));
  for (const context of contexts) await context.tracing.stop(); console.log('Campaign UI journey passed: all four real episodes, three presets, signed checkout, consent, rest, reactions, level 3, accessible desktop/mobile views.');
  }
} catch (error) {
  console.error(error);
  await writeFile(join(artifacts, 'result.json'), JSON.stringify({ passed: false, failedAt: new Date().toISOString(), elapsedSeconds: Math.round((Date.now() - startedAt) / 1000), error: error.message }, null, 2));
  for (let i = 0; i < pages.length; i++) { await pages[i].screenshot({ path: join(artifacts, `failure-${i}.png`), fullPage: true }).catch(() => {}); await writeFile(join(artifacts, `failure-${i}-state.json`), JSON.stringify(await pages[i].evaluate(() => window.__campaignApp?.state || null).catch(() => null), null, 2)); await contexts[i].tracing.stop({ path: join(artifacts, `failure-${i}-trace.zip`) }).catch(() => {}); }
  console.error(serverLog); throw error;
} finally { await browser?.close(); server.kill('SIGTERM'); await Promise.race([new Promise(resolve => server.once('exit', resolve)), pause(3000)]); await rm(data, { recursive: true, force: true }); }
