// Browser regression: onboarding reachability, native keyboard controls, and screen disposal.
// Uses isolated account data. Failure traces/screenshots stay in test-results/ui-smoke.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const port = Number(process.env.DND_UI_TEST_PORT || 3978);
const data = await mkdtemp(join(tmpdir(), 'dnd-ui-smoke-'));
const artifacts = resolve(process.env.DND_SHOTS_DIR || 'test-results/ui-smoke');
await mkdir(artifacts, { recursive: true });
let serverLog = '';
const server = spawn(process.execPath, ['server/index.mjs'], {
  env: { ...process.env, DND_ENABLE_LEGACY: '1', DND_PORT: String(port), DND_OFFLINE: '1', DND_SEED: '5', DND_DATA_DIR: data },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', chunk => { serverLog = (serverLog + chunk).slice(-16000); });
server.stderr.on('data', chunk => { serverLog = (serverLog + chunk).slice(-16000); });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function assertReachable(locator, label) {
  // Center the whole control, then wait for fonts/layout and browser scroll
  // rounding to settle. Merely being partly intersecting is not reachability.
  await locator.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await locator.page().waitForFunction(node => {
    if (!node?.isConnected) return false;
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return rect.top >= -1 && rect.bottom <= innerHeight + 1 && rect.left >= -1 && rect.right <= innerWidth + 1 && node.contains(hit);
  }, await locator.elementHandle(), { timeout: 5000 }).catch(async error => {
    const bounds = await locator.evaluate(node => ({ rect: node.getBoundingClientRect().toJSON(), height: innerHeight, width: innerWidth, scrollY }));
    throw new Error(label + ' must be fully visible and unobscured: ' + JSON.stringify(bounds), { cause: error });
  });
}
async function signIn(page, account, register = true) {
  await page.locator('.dialog-overlay .auth-input').first().waitFor();
  await page.locator('.dialog-overlay .seg-btn').filter({ hasText: register ? '注册' : '登录' }).click();
  await page.locator('.dialog-overlay input[placeholder*="用户名"]').fill(account);
  await page.locator('.dialog-overlay input[type="password"]').fill('UI-smoke-1234');
  await page.locator('.dialog-overlay .btn.gold').click();
  await page.waitForFunction(expected => window.__S?.account === expected, account);
  await page.locator('.dialog-overlay').waitFor({ state: 'detached' });
}
let browser;
let context;
let page;
try {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('Server stopped: ' + serverLog);
    try { if ((await fetch(`http://127.0.0.1:${port}/legacy.html`)).ok) break; } catch {}
    if (i === 99) throw new Error('Server did not start: ' + serverLog);
    await pause(100);
  }
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    (existsSync(chromium.executablePath()) ? undefined : (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined));
  browser = await chromium.launch({ executablePath });
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const mobile = viewport.width < 500;
    context = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.addInitScript(() => {
      if (!localStorage.getItem('ui-smoke-seeded')) {
        localStorage.setItem('dnd_roster', JSON.stringify([{ id: 'legacy', name: 'Unowned legacy hero' }]));
        localStorage.setItem('ui-smoke-seeded', '1');
      }
    });
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/legacy.html`);
    await page.evaluate(() => document.fonts.ready);
    const account = 'ui_' + viewport.width + '_' + Date.now().toString(36);
    await signIn(page, account);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: '下载旧资料归档', exact: true }).click();
    const download = await downloadPromise;
    const legacy = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(JSON.parse(legacy.records.dnd_roster)[0].name, 'Unowned legacy hero', 'Legacy data must remain exportable');
    assert.equal(await page.evaluate(async () => (await import('/js/roster.mjs')).loadRoster().length), 0, 'Unowned legacy characters must not be imported on login');
    if (!mobile) {
      await page.evaluate(async () => (await import('/js/app.mjs')).saveCard({ id: 'private-chronicle', name: 'Private Chronicle' }));
      await page.getByRole('button', { name: '退出登录', exact: true }).click();
      await signIn(page, account + 'b');
      assert.equal(await page.evaluate(async () => (await import('/js/app.mjs')).loadCards().length), 0, 'Switching accounts must not reveal another account’s chronicles');
      await page.getByRole('button', { name: '退出登录', exact: true }).click();
      await signIn(page, account, false);
      assert.equal(await page.evaluate(async () => (await import('/js/app.mjs')).loadCards()[0]?.name), 'Private Chronicle', 'Original account data must survive switching accounts');
    }
    assert(!/user-scalable=no|maximum-scale=1/.test(await page.locator('meta[name="viewport"]').getAttribute('content')), 'Browser zoom must remain enabled');
    const persona = page.locator('.persona-card').first();
    await persona.focus();
    await page.keyboard.press('Enter');
    assert.equal(await persona.getAttribute('aria-pressed'), 'true', 'Persona choice must work from the keyboard');
    assert.notEqual(await persona.evaluate(node => getComputedStyle(node).outlineStyle), 'none', 'Keyboard focus must be visible');
    await page.locator('.create-box .btn.gold').scrollIntoViewIfNeeded();
    if (mobile) {
      assert(await page.evaluate(() => window.scrollY > 0), 'Mobile onboarding must scroll to the create button');
      await assertReachable(page.locator('.create-box .btn.gold'), 'Create button');
    }
    await page.locator('.create-box .btn.gold').click();
    await page.locator('.room-code').waitFor();
    await page.getByRole('button', { name: '🎲 手动战斗', exact: true }).click();
    await page.locator('input[placeholder="为你的角色起个名字"]').fill('Smoke ' + viewport.width);
    await page.locator('.opt-grid').nth(0).locator('.opt-card').first().click();
    await page.locator('.opt-grid').nth(1).locator('.opt-card').first().click();
    const save = page.getByRole('button', { name: /保存车卡/ });
    await save.scrollIntoViewIfNeeded();
    if (mobile) {
      assert(await page.evaluate(() => window.scrollY > 0), 'Character creation must scroll');
      await assertReachable(save, 'Save button');
      assert(await page.locator('.stat-row button').first().evaluate(node => node.getBoundingClientRect().height >= 44), 'Frequent touch controls need 44px targets');
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Onboarding must not overflow horizontally');
    await page.screenshot({ path: join(artifacts, `room-${viewport.width}.png`), fullPage: true });
    await save.click();
    await page.waitForFunction(() => !!window.__S?.view?.mySheet);
    await page.getByRole('button', { name: /准备就绪/ }).click();
    await page.getByRole('button', { name: /立即开始冒险/ }).click();
    await page.getByRole('button', { name: /我已读完隐藏目标，确认开始/ }).click();
    await page.waitForFunction(() => window.__S?.view?.phase === 'playing');
    await page.locator('.overlay-screen').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.scrollY), 0, 'Entering a game must reset document scroll');
    await page.getByRole('button', { name: '⏭️ 结束回合', exact: true }).scrollIntoViewIfNeeded();
    const turnBounds = await page.getByRole('button', { name: '⏭️ 结束回合', exact: true }).evaluate(node => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: innerHeight, scrollY, scrollHeight: document.scrollingElement.scrollHeight };
    });
    assert(turnBounds.top >= -1 && turnBounds.bottom <= turnBounds.height + 1, 'Turn controls must remain reachable on small screens: ' + JSON.stringify(turnBounds));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(artifacts, `game-${viewport.width}.png`) });

    // Real mounted game, stubbed outbound transport: count one action, then none after disposal.
    const lifecycle = await page.evaluate(async () => {
      const { mountGame } = await import('/js/screens/game.mjs');
      const state = window.__S;
      const view = structuredClone(state.view);
      state.net.onState = () => {};
      const sends = [];
      state.net.send = (type, payload) => sends.push({ type, payload });
      state.curScreen.unmount();
      document.querySelectorAll('.dialog-overlay, .overlay-screen').forEach(node => node.remove());
      const root = document.getElementById('screen-root');
      view.phase = 'playing';
      view.game.state = 'playing';
      view.game.mode = 'manual';
      view.game.me.manual = true;
      view.game.me.goal = null;
      view.game.turn = { ...view.game.turn, kind: 'monster' };
      const counts = [];
      for (let i = 0; i < 3; i++) {
        root.replaceChildren();
        const mounted = mountGame(root, structuredClone(view));
        const button = root.querySelector('.monster-turn button');
        button.focus();
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        counts.push(sends.length); // A focused button owns Enter; the document shortcut must do nothing.
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        counts.push(sends.length);
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
        counts.push(sends.length);
        mounted.unmount();
        mounted.unmount(); // Disposal is safe to repeat.
        root.replaceChildren();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        counts.push(sends.length);
      }
      return { counts, commands: sends.map(message => message.type) };
    });
    assert.deepEqual(lifecycle.counts, [0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3], 'Repeated mounts must neither duplicate nor retain keyboard handlers');
    assert.deepEqual(lifecycle.commands, ['game:endturn', 'game:endturn', 'game:endturn']);
    assert.deepEqual(errors, [], 'Browser must not report uncaught errors');
    await context.tracing.stop();
    await context.close();
    context = null;
    console.log(`[ui-smoke] ${viewport.width}×${viewport.height}: onboarding, archive, identity, zoom, focus, touch controls, and disposal passed`);
  }
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => {});
  if (context) await context.tracing.stop({ path: join(artifacts, 'failure-trace.zip') }).catch(() => {});
  console.error(serverLog);
  throw error;
} finally {
  await browser?.close();
  server.kill();
  await new Promise(resolve => { if (server.exitCode !== null) resolve(); else server.once('exit', resolve); });
  await rm(data, { recursive: true, force: true });
}
