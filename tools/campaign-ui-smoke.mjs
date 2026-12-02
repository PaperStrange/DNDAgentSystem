// Two real accounts, two locales, real campaign transport. Render-only fixtures
// additionally cover milestone/reaction layouts; they never alter server state.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const port = Number(process.env.DND_CAMPAIGN_UI_PORT || 3988);
const data = await mkdtemp(join(tmpdir(), 'lantern-ui-'));
const artifacts = resolve(process.env.DND_CAMPAIGN_SHOTS_DIR || 'test-results/campaign-ui');
await mkdir(artifacts, { recursive: true });
const base = `http://127.0.0.1:${port}`;
let serverLog = '', browser;
const contexts = [], pages = [], errors = [];
const server = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, DND_PORT: String(port), DND_DATA_DIR: data, DND_OFFLINE: '1', DND_SEED: '7' }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', chunk => { serverLog = (serverLog + chunk).slice(-20000); });
server.stderr.on('data', chunk => { serverLog = (serverLog + chunk).slice(-20000); });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const control = (page, key) => page.locator(`[data-focus="${key}"]`);
async function changed(page, fn) {
  const version = await page.evaluate(() => window.__campaignApp.state.view?.campaign.version || 0);
  await fn();
  await page.waitForFunction(previous => (window.__campaignApp.state.view?.campaign.version || 0) > previous, version, { timeout: 12000 });
}
async function register(page, account, zh = false) {
  await control(page, 'sign-in').click();
  await page.getByRole('button', { name: zh ? '创建账号' : 'Create account', exact: true }).click();
  await page.locator('#auth-username').fill(account);
  await page.locator('#auth-password').fill('Lantern-test-1234');
  await control(page, 'auth-submit').click();
  await page.waitForFunction(account => window.__campaignApp.state.account === account, account);
  await page.locator('dialog').waitFor({ state: 'detached' });
}
async function screenshot(page, name) {
  await page.screenshot({ path: join(artifacts, name + '.png'), fullPage: true, animations: 'disabled' });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': unexpected horizontal page overflow');
}
try {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('Server stopped: ' + serverLog);
    try { if ((await fetch(base + '/')).ok) break; } catch {}
    if (i === 99) throw new Error('Server startup timed out: ' + serverLog);
    await pause(100);
  }
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(chromium.executablePath()) ? undefined : existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({ executablePath });
  for (const options of [{ viewport: { width: 1440, height: 1000 }, locale: 'en-US', deviceScaleFactor: 1 }, { viewport: { width: 390, height: 844 }, locale: 'zh-CN', deviceScaleFactor: 2, hasTouch: true, isMobile: true }]) {
    const context = await browser.newContext({ ...options, reducedMotion: 'reduce', serviceWorkers: 'block' }); contexts.push(context);
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    const page = await context.newPage(); pages.push(page); page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => window.__campaignApp?.state.connected);
    assert(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1/.test(await page.locator('meta[name="viewport"]').getAttribute('content')), 'Browser zoom must remain available');
  }
  const [host, guest] = pages;
  await screenshot(host, '01-home-desktop'); await screenshot(guest, '02-home-mobile-zh');
  await host.keyboard.press('Tab'); assert(await host.evaluate(() => document.activeElement?.matches('a,button,input,select')), 'Keyboard focus must reach native controls');
  const suffix = Date.now().toString(36);
  await register(host, 'host_' + suffix); await register(guest, 'guest_' + suffix, true);
  await control(host, 'create-campaign').click();
  await control(host, 'preset-fighter').waitFor();
  await changed(host, () => control(host, 'preset-fighter').click());
  const code = await host.locator('.invite-code').textContent();
  await control(guest, 'join-campaign').click(); await guest.locator('#invite-code').fill(code); await guest.getByRole('button', { name: '加入篝火', exact: true }).click();
  await control(guest, 'preset-cleric').waitFor(); await changed(guest, () => control(guest, 'preset-cleric').click());
  await host.waitForFunction(() => window.__campaignApp.state.view.campaign.members.length === 2);
  await screenshot(host, '03-camp-desktop'); await screenshot(guest, '04-camp-mobile-zh');
  await changed(guest, () => control(guest, 'ready').click()); await changed(host, () => control(host, 'ready').click());
  await changed(host, () => control(host, 'start-campaign').click());
  await host.locator('.tactical-canvas').waitFor(); await guest.locator('.tactical-canvas').waitFor();
  assert.equal(await host.evaluate(() => window.__campaignApp.state.view.game.actors.filter(actor => actor.kind === 'player').length), 2);
  assert.equal(await guest.locator('html').getAttribute('lang'), 'zh-CN');
  await screenshot(host, '05-exploration-desktop'); await screenshot(guest, '06-exploration-mobile-zh');
  const initial = await host.evaluate(() => window.__campaignApp.state.view.game.me.position);
  await changed(host, async () => { await host.locator('.tactical-canvas').focus(); await host.keyboard.press('ArrowLeft'); await host.keyboard.press('Enter'); });
  const moved = await host.evaluate(() => window.__campaignApp.state.view.game.me.position);
  assert.deepEqual(moved, { x: initial.x - 1, y: initial.y }, 'Keyboard map action must produce one real persisted move');
  // Approach and talk to the keeper through normal movement and action controls.
  async function moveTo(page, point) {
    for (let step = 0; step < 12; step++) {
      const before = await page.evaluate(() => ({ ...window.__campaignApp.state.view.game.me.position, phase: window.__campaignApp.state.view.game.phase }));
      if (before.x === point.x && before.y === point.y || before.phase === 'combat') return;
      await page.locator('.tactical-canvas').scrollIntoViewIfNeeded();
      const box = await page.locator('.tactical-canvas').boundingBox();
      const map = await page.evaluate(() => window.__campaignApp.state.view.game.map);
      const scale = Math.min(box.width / (map.width * 32), box.height / (map.height * 32));
      const left = box.x + (box.width - map.width * 32 * scale) / 2, top = box.y + (box.height - map.height * 32 * scale) / 2;
      await changed(page, () => page.mouse.click(left + (point.x + .5) * 32 * scale, top + (point.y + .5) * 32 * scale));
    }
    throw new Error('Could not reach movement target');
  }
  await moveTo(host, { x: 4, y: 4 });
  await control(host, 'action-interact').click(); await host.locator('#action-target').selectOption('p0-keeper'); await control(host, 'use-target-action').click();
  await host.locator('dialog .dialogue-choices button').first().waitFor();
  await changed(host, () => host.locator('dialog .dialogue-choices button').first().click());
  assert.equal(await host.evaluate(() => window.__campaignApp.state.view.game.objectives.find(item => item.id === 'p0-promise').complete), true);
  await control(host, 'action-move').click();
  const campaignId = await host.evaluate(() => window.__campaignApp.state.view.campaign.id);
  // A real reload uses saved authentication and the deep link, then reopens the same server snapshot.
  await host.goto(base + '/?campaign=' + campaignId); await host.locator('.tactical-canvas').waitFor();
  assert.equal(await host.evaluate(() => window.__campaignApp.state.view.campaign.id), campaignId);
  await host.locator('#ui-language').selectOption('zh-CN'); await host.waitForFunction(() => document.documentElement.lang === 'zh-CN');
  await host.locator('#ui-language').selectOption('en'); await host.waitForFunction(() => document.documentElement.lang === 'en');
  await moveTo(host, { x: 12, y: 5 });
  await host.waitForFunction(() => window.__campaignApp.state.view.game.phase === 'combat');
  await screenshot(host, '07-combat-desktop'); await screenshot(guest, '08-combat-mobile-zh');
  const turn = await host.evaluate(() => window.__campaignApp.state.view.game.turn);
  const hostId = await host.evaluate(() => window.__campaignApp.state.view.me.id);
  const guestId = await guest.evaluate(() => window.__campaignApp.state.view.me.id);
  const acting = turn.memberId === hostId ? host : turn.memberId === guestId ? guest : host;
  const command = turn.memberId ? 'endturn' : 'enemy-turn'; await changed(acting, () => control(acting, command).click());
  // Supplemental view fixtures make rare prompts reviewable without manipulating gameplay state.
  const liveView = await host.evaluate(() => structuredClone(window.__campaignApp.state.view));
  await host.evaluate(view => { view.game.reaction = { id: 'render-only', memberId: view.me.id, type: 'opportunity' }; window.__campaignApp.receiveCampaign(view); }, liveView);
  await control(host, 'reaction-accept').waitFor(); await screenshot(host, '09-reaction-render-fixture');
  await guest.evaluate(view => { view.me.id = view.campaign.members[1].id; view.me.uiLocale = 'zh-CN'; view.me.isHost = false; view.game.phase = 'camp'; view.game.reaction = null; view.game.advancement = { targetLevel: 2, requiresConfirmation: true, changes: { en: 'New abilities and restored resources.', 'zh-CN': '获得新能力，并恢复资源。' } }; window.__campaignApp.receiveCampaign(view); }, liveView);
  await control(guest, 'level-confirm').waitFor(); await screenshot(guest, '10-milestone-mobile-render-fixture');
  await host.evaluate(view => window.__campaignApp.receiveCampaign(view), liveView);
  await host.setViewportSize({ width: 320, height: 568 }); await screenshot(host, '11-combat-small-mobile');
  await host.setViewportSize({ width: 1280, height: 800 });
  await control(host, 'nav-library').click(); await host.locator('.saved-campaign').waitFor();
  assert.equal(await host.locator('.saved-campaign').count(), 1);
  await control(host, 'sign-out').click(); await control(host, 'sign-in').waitFor();
  assert.equal(await host.locator('.saved-campaign').count(), 0, 'Private campaign library must disappear after sign-out');
  assert.deepEqual(errors, [], 'No browser runtime errors');
  await writeFile(join(artifacts, 'result.json'), JSON.stringify({ passed: true, locales: ['en', 'zh-CN'], realPlayers: 2, checks: ['auth', 'invite', 'presets', 'ready', 'start', 'keyboard-move', 'dialogue', 'reload', 'locale', 'combat-turn', 'library', 'logout', 'mobile-overflow'], screenshots: 11 }, null, 2));
  for (const context of contexts) await context.tracing.stop();
  console.log('Campaign UI smoke passed: real two-player EN/zh-CN flow, desktop/mobile layouts, keyboard, reconnect, and private library.');
} catch (error) {
  for (let i = 0; i < pages.length; i++) { await pages[i].screenshot({ path: join(artifacts, `failure-${i}.png`), fullPage: true }).catch(() => {}); await contexts[i].tracing.stop({ path: join(artifacts, `failure-${i}-trace.zip`) }).catch(() => {}); }
  console.error(serverLog); throw error;
} finally {
  await browser?.close(); server.kill('SIGTERM'); await Promise.race([new Promise(resolve => server.once('exit', resolve)), pause(3000)]); await rm(data, { recursive: true, force: true });
}
