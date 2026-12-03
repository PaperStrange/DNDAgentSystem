// 车卡界面专项UI验证：加点边界/自由加点独立/背景随机/保存反馈/预览排版
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
// R1-34：R1-27 全员确认门的**唯一真源**（与 tools/solo-probe.mjs、simulate/bots.mjs、simulate/e2e.mjs 共用）
import { CONFIRM_BUTTON_TEXT, isConfirmGate, isGameStarted, waitPagePhase } from '../simulate/confirm-gate.mjs';
// 隔离（R1-4）：日志目录可由 DND_QA_OUT_DIR 覆盖；未设时与历史行为一致（tools/）
const ULOG = join(process.env.DND_QA_OUT_DIR || 'tools', '_ui_out.log');
try { writeFileSync(ULOG, ''); } catch (e) {}

const PORT = 3893;
const server = spawn(process.execPath, ['server/index.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, DND_PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const log = (...a) => { const s = '[ui] ' + a.join(' '); try { appendFileSync(ULOG, s + '\n'); } catch (e) {} console.log(s); };
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { log((ok ? '✅ ' : '❌ ') + name + (extra ? ' | ' + extra : '')); ok ? pass++ : fail++; };

async function main() {
  await new Promise(r => setTimeout(r, 1500));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  await page.goto('http://localhost:' + PORT + '/');
  await page.waitForSelector('.lobby-title');
  // 账户系统：自动弹出的登录框 → 注册唯一账号
  const acct = '测试员' + (Date.now() % 1000000);
  await page.waitForSelector('.dialog-overlay .auth-input', { timeout: 8000 });
  await page.click('.dialog-overlay .seg-btn:has-text("注册")');
  await page.fill('.dialog-overlay input[placeholder*="用户名"]', acct);
  await page.fill('.dialog-overlay input[type="password"]', 'test1234');
  await page.click('.dialog-overlay .btn.gold');
  await page.waitForSelector('.dialog-overlay', { state: 'detached', timeout: 10000 });
  check('账户注册并自动登录', (await page.locator('.account-box .acct-name').textContent()).includes(acct), acct);
  // 创建房间（选第1位DM）
  await page.click('.persona-grid .persona-card:nth-child(1)');
  await page.click('.create-box .btn.gold');
  await page.waitForSelector('.room-code');
  // 车卡：人类 + 战士
  await page.fill('input[placeholder="为你的角色起个名字"]', '剑心');
  await page.locator('.opt-grid').nth(0).locator('.opt-card').first().click(); // 人类
  await page.locator('.opt-grid').nth(1).locator('.opt-card').first().click(); // 战士
  await page.waitForTimeout(500);
  // 检查初始显示
  const statVals = await page.locator('.stat-row .sr-val').allTextContents();
  log('六维初始值:', statVals.join(','));
  // B-1: 连点减号20次，确认不低于下限8（仅统计含按钮的六维行）
  const rows = page.locator('.stat-row:has(button)');
  const rowCount = await rows.count();
  log('含按钮的属性行数:', rowCount);
  const minus0 = rows.nth(0).locator('button').nth(0);
  log('首行减号初始disabled:', await minus0.isDisabled());
  for (let i = 0; i < 20; i++) { if (await minus0.isEnabled()) await minus0.click(); else break; }
  const valAfter = await rows.nth(0).locator('.sr-val').textContent();
  check('B-1 加点下限8（连点20次不减破）', valAfter.includes('8') && !valAfter.includes('-'), '力量=' + valAfter);
  check('B-1 到达下限后减号禁用', await minus0.isDisabled());
  // B-2: 感知加2点，右侧应显示+2/最终值正确
  const wisRow = rows.nth(4); // WIS 感知
  const wisPlus = wisRow.locator('button').nth(1);
  const wisBefore = parseInt((await wisRow.locator('.sr-val').textContent()).replace(/[^0-9]/g, ''), 10);
  await wisPlus.click(); await wisPlus.click();
  const wisMod = await wisRow.locator('.sr-mod').textContent();
  check('B-2 感知+2后调整值正确', wisMod.includes('+' + Math.floor((wisBefore + 2 - 10) / 2)), '显示=' + wisMod.trim());
  // B-3: 人类双自由加点独立
  const flexSels = page.locator('.stat-row select');
  check('B-3 人类有2个自由加点槽位', (await flexSels.count()) === 2, '槽位数=' + await flexSels.count());
  await flexSels.nth(0).selectOption('WIS');
  const sel1 = await flexSels.nth(1).inputValue();
  await flexSels.nth(1).selectOption('CHA');
  const sel0after = await flexSels.nth(0).inputValue();
  check('B-3 改第2槽不影响第1槽', sel0after === 'WIS', '槽1=' + sel0after + ' 槽2=' + await flexSels.nth(1).inputValue());
  // R-2/R-12: 背景自由输入 + 随机按钮（要求≥150字）
  const bgArea = page.locator('textarea[placeholder*="来历"]');
  await bgArea.fill('生于山野，剑出如风。');
  check('R-2 背景可自由输入', (await bgArea.inputValue()).includes('山野'));
  await page.click('.cg-section:has(h3:has-text("背景故事")) button'); // 精确点击背景随机按钮（避免与「随机外观」混淆）
  await page.waitForFunction(() => {
    const t = document.querySelector('textarea[placeholder*="来历"]');
    return t && t.value.replace(/\s/g, '').length >= 150;
  }, { timeout: 40000 });
  const bgAfter = await bgArea.inputValue();
  check('R-12 随机背景≥150字', bgAfter.replace(/\s/g, '').length >= 150, '字数=' + bgAfter.replace(/\s/g, '').length + ' 开头=' + bgAfter.slice(0, 18));
  // 预览截图 + B-5 排版
  await page.screenshot({ path: join(process.env.DND_SHOTS_DIR || 'e2e-shots', 'ui-chargen.png') });
  const labelVisible = await page.locator('.preview-label').isVisible();
  check('B-5 预览标签可见', labelVisible);
  // F-35（对齐 S1-2/S2-1 现行设计）：主预览与面部放大画布内部尺寸===CSS尺寸（1:1，杜绝非整数缩放模糊）
  const pvSize = await page.locator('.cg-preview canvas').first().evaluate(c => {
    const r = c.getBoundingClientRect();
    return { w: c.width, h: c.height, cssW: Math.round(r.width), cssH: Math.round(r.height) };
  });
  check('F-35 主预览画布1:1（内部' + pvSize.w + '×' + pvSize.h + ' = CSS ' + pvSize.cssW + '×' + pvSize.cssH + '）',
    Math.abs(pvSize.w - pvSize.cssW) <= 1 && Math.abs(pvSize.h - pvSize.cssH) <= 1);
  const fz = await page.locator('.face-zoom-wrap canvas').evaluate(c => {
    const r = c.getBoundingClientRect();
    return { w: c.width, h: c.height, cssW: Math.round(r.width), cssH: Math.round(r.height) };
  });
  check('F-35 面部细节放大窗口存在且1:1（' + fz.w + '×' + fz.h + '）', fz.w === fz.cssW && fz.h === fz.cssH && fz.w >= 64);
  // 老板反馈：车卡界面去掉「种族立绘」参考图、去掉会给出跨种族外观的「预设」页签
  check('车卡界面已移除种族立绘展示位', (await page.locator('.cg-portrait-wrap, .cg-portrait, .cg-portrait-label').count()) === 0);
  const lookTabs = (await page.locator('.look-tabs button').allTextContents()).map(s => s.trim());
  check('外观页签为 颜色/发型/面部（无「预设」）', lookTabs.join('/') === '颜色/发型/面部', '实际=' + lookTabs.join('/'));
  // 新用户按「先选种族职业 → 最后填名字」的顺序也必须能保存（老板 PC 端遇到的卡死点）
  {
    const nameBox = page.locator('input[placeholder="为你的角色起个名字"]');
    const keep = await nameBox.inputValue();
    await nameBox.fill('');            // 清空名字：按钮应立刻禁用
    await page.waitForTimeout(150);
    const emptyDisabled = await page.locator('button:has-text("保存车卡")').isDisabled();
    await nameBox.fill('顺序校验');    // 最后才填名字：按钮应立刻解禁
    await page.waitForTimeout(150);
    const typedEnabled = !(await page.locator('button:has-text("保存车卡")').isDisabled());
    check('保存按钮随名字增删即时切换', emptyDisabled && typedEnabled, '空名字禁用=' + emptyDisabled + ' 填名后可用=' + typedEnabled);
    await nameBox.fill(keep);          // 还原，后续断言依赖原名字
    await page.waitForTimeout(150);
  }
  // B-6: 保存车卡反馈
  await page.click('button:has-text("保存车卡")');
  await page.waitForTimeout(1200);
  const toastTxt = await page.locator('#toast-root').textContent();
  check('B-6 保存反馈toast出现', toastTxt.includes('车卡'), 'toast=' + toastTxt.slice(0, 30));
  await page.waitForTimeout(500);
  const readyBtn = page.locator('button:has-text("准备就绪")');
  check('B-6 保存成功后可准备', await readyBtn.isEnabled());
  // R-11: 保存车卡自动收入冒险者名册（状态=在世）
  const rosterAfterSave = await page.evaluate(async () => (await import('/js/roster.mjs')).loadRoster());
  check('R-11 保存车卡自动收入名册', rosterAfterSave.some(e => e.name === '剑心' && e.status === 'alive'), '条目数=' + rosterAfterSave.length);
  check('R-11 车卡界面有读取角色下拉', (await page.locator('.cg-section select').first().locator('option').count()) >= 2);
  // R-14: 车卡界面战斗模式切换（房主）
  const segBtns = page.locator('.seg-btn');
  check('R-14 车卡界面有战斗模式选择器', (await segBtns.count()) === 2, '数量=' + await segBtns.count());
  await page.click('.seg-btn:has-text("手动战斗")');
  await page.waitForTimeout(700);
  check('R-14 切换到手动后高亮', (await page.locator('.seg-btn.sel').textContent()).includes('手动'));
  await page.click('.seg-btn:has-text("自动战斗")');
  await page.waitForTimeout(700);
  check('R-14 切回自动后高亮', (await page.locator('.seg-btn.sel').textContent()).includes('自动'));
  // B-10: 单人准备确认框（等待→取消→再准备→立即开始）
  await readyBtn.click();
  await page.waitForSelector('.dialog-overlay', { timeout: 5000 });
  const ovTxt = await page.locator('.dialog-overlay .dialog-box').textContent();
  check('B-10 单人准备弹出确认框', ovTxt.includes('立即开始') && ovTxt.includes('等待'), ovTxt.slice(0, 26));
  await page.click('.dialog-overlay button:has-text("继续等待")');
  await page.waitForTimeout(800);
  check('B-10 选择等待后仍在房间', await page.locator('.room-code').isVisible());
  await page.click('button:has-text("取消准备")');
  await page.waitForTimeout(600);
  await page.click('button:has-text("准备就绪")');
  await page.waitForSelector('.dialog-overlay', { timeout: 5000 });
  const tStart = Date.now();
  await page.click('.dialog-overlay button:has-text("立即开始")');
  await page.waitForSelector('.screen-game', { timeout: 20000 });
  check('B-10 确认后进入游戏', await page.locator('.screen-game').isVisible());
  // R1-34：R1-27 全员确认门——单人「立即开始」后进入 confirm 门，须在真实界面点击「确认开始」
  //   （等价于产品客户端 net.send('room:confirm')）才放行到 playing；判据/按钮文案同源于 simulate/confirm-gate.mjs。
  await waitPagePhase(page, isConfirmGate, 20000, '全员确认门出现');
  await page.click('button:has-text("' + CONFIRM_BUTTON_TEXT + '")');
  await waitPagePhase(page, isGameStarted, 20000, '确认门放行（playing）');
  // F-34：隐藏目标生成并行化——从点击「立即开始」到进入playing < 20秒（含在线LLM）
  const tPlaying = await page.waitForFunction(() => {
    const v = window.__e2e && window.__e2e.view();
    return v && v.game && v.game.state === 'playing';
  }, { timeout: 20000 }).then(() => Date.now() - tStart).catch(() => -1);
  check('F-34 开局等待<20秒（难度调校后台化+目标生成并行）', tPlaying > 0 && tPlaying < 20000, tPlaying + 'ms');
  // F-24：游戏内竖状区域（回合数+全员头像，战斗中追加怪物）
  check('F-24 竖状区域存在（回合数+头像）', await page.locator('.turn-strip').isVisible() && (await page.locator('.turn-strip .strip-chip').count()) >= 1, '头像数=' + await page.locator('.turn-strip .strip-chip').count());
  // F-28：自动模式快捷键提示展示（手动模式隐藏由manual-mode-probe验证）
  check('F-28 自动模式快捷键提示展示', await page.locator('.game-hint').evaluate(el => getComputedStyle(el).display !== 'none'));
  // F-36：行动按钮可用性=当前能否使用 + 射程直接标注（开局出生点附近无敌人→长剑置灰、长弓射程内可用）
  const swordBtn = page.locator('.action-bar button:has-text("长剑")');
  const bowBtn = page.locator('.action-bar button:has-text("长弓")');
  check('F-36 长剑按钮直接标注射程（·1格）', (await swordBtn.textContent()).includes('1格'), (await swordBtn.textContent()).trim());
  check('F-36 长弓按钮直接标注射程（·15格）', (await bowBtn.textContent()).includes('15格'), (await bowBtn.textContent()).trim());
  check('F-36 开局无1格内敌人→长剑置灰（不可交互）', await swordBtn.isDisabled());
  check('F-36 按钮悬停提示含射程说明', ((await swordBtn.getAttribute('title')) || '').includes('射程1格') && ((await bowBtn.getAttribute('title')) || '').includes('射程15格'), (await bowBtn.getAttribute('title')) || '');
  // 离开进行中的冒险回大厅
  await page.evaluate(() => window.__S.net.send('room:leave'));
  await page.waitForSelector('.lobby-title', { timeout: 10000 });
  // F-19：在线人数卡片（数字=Unique IP数，此处1台设备）
  const onlineTxt = await page.locator('.online-panel .online-num').textContent();
  check('F-19 在线人数卡片展示数字', /^[0-9]+$/.test(onlineTxt.trim()), '在线=' + onlineTxt.trim());
  // F-18：藏书室与账号绑定——登录后有书则计数；未登录为空
  const storyTxt = await page.locator('.panel:has(h4:has-text("冒险故事集"))').textContent();
  check('F-18 登录后藏书室正常计数', storyTxt.includes('书架上有 0 本') || storyTxt.includes('暂无冒险记录'), storyTxt.slice(0, 24));
  await page.evaluate(async () => {
    const acct = window.__S.account;
    const { accountStorageKey } = await import('/js/identity-storage.mjs');
    localStorage.setItem(accountStorageKey('cards', window.__S.net.server, acct), JSON.stringify([{ id: 't1', name: '测试传', rating: 'A', score: 80, dungeon: '凡杜尔失落矿坑', persona: '奥德里克', winKind: 'public', duration: 1, time: 'x', race: '人类', class: '战士', level: 1, highlights: [], comment: '测试', art: null }]));
    localStorage.setItem(accountStorageKey('cards', window.__S.net.server, '另一个账号'), JSON.stringify([{ id: 't2', name: '他人之书', rating: 'B', score: 50, dungeon: 'x', persona: 'x', winKind: 'public', duration: 1, time: 'x', race: '人类', class: '战士', level: 1, highlights: [], comment: 'x', art: null }]));
  });
  await page.reload();
  await page.waitForSelector('.lobby-title', { timeout: 10000 });
  const storyTxt2 = await page.locator('.panel:has(h4:has-text("冒险故事集"))').textContent();
  check('F-18 藏书室仅显示当前账号的1本书（不混入他人账号）', storyTxt2.includes('书架上有 1 本'), storyTxt2.slice(0, 30));
  // F-20：载入已保存角色即可准备开局（不再提示「请先完成车卡」）
  await page.click('.persona-grid .persona-card:nth-child(1)');
  await page.click('.create-box .btn.gold');
  await page.waitForSelector('.room-code');
  await page.locator('.cg-section select').first().selectOption({ index: 1 }); // 载入「剑心」
  await page.waitForTimeout(900);
  const readyBtn2 = page.locator('button:has-text("准备就绪")');
  const readyTxt2 = await readyBtn2.textContent();
  check('F-20 载入已保存角色后即可准备（无需再点保存）', await readyBtn2.isEnabled() && !readyTxt2.includes('请先完成车卡'), readyTxt2.trim());
  // R-11: 阵亡标记（模拟冒险结束角色死亡）→ 名册状态→ 大厅展示 → 死亡角色不可再读取
  await page.evaluate(async () => {
    const { loadRoster, rosterStorageKey } = await import('/js/roster.mjs');
    const r = loadRoster();
    const e = r.find(x => x.name === '剑心');
    if (e) { e.status = 'dead'; localStorage.setItem(rosterStorageKey(), JSON.stringify(r)); }
  });
  await page.evaluate(() => window.__S.net.send('room:leave'));
  await page.waitForSelector('.lobby-title', { timeout: 10000 });
  const rosterTxt = await page.locator('.panel:has(h4:has-text("冒险者名册"))').textContent();
  check('R-11 大厅名册显示已阵亡状态', rosterTxt.includes('剑心') && rosterTxt.includes('已阵亡'), rosterTxt.slice(0, 40));
  await page.click('.persona-grid .persona-card:nth-child(1)');
  await page.click('.create-box .btn.gold');
  await page.waitForSelector('.room-code');
  const rosterOpts = await page.locator('.cg-section select').first().locator('option').allTextContents();
  check('R-11 已阵亡角色不出现在读取列表', !rosterOpts.some(t => t.includes('剑心')), '选项=' + rosterOpts.join('/'));
  // 登录流程闭环：退出登录→按钮重新出现→登录框自动弹出→错误密码弹窗提示→重新登录成功
  await page.evaluate(() => window.__S.net.send('room:leave'));
  await page.waitForSelector('.lobby-title', { timeout: 10000 });
  await page.click('.account-box button:has-text("退出登录")');
  await page.waitForSelector('.lobby-title', { timeout: 10000 });
  // 等待重连完成，避免ws未就绪时提交登录导致提示错乱
  await page.waitForFunction(() => window.__S && window.__S.net && window.__S.net.ws && window.__S.net.ws.readyState === 1, { timeout: 10000 });
  check('退出登录后重新展示登录按钮', await page.locator('.account-box button:has-text("登录 / 注册")').isVisible());
  check('退出登录后登录框自动弹出', await page.locator('.dialog-overlay .auth-input').first().isVisible());
  // F-18：未登录时藏书室展示内容为空
  const storyTxt3 = await page.locator('.panel:has(h4:has-text("冒险故事集"))').textContent();
  check('F-18 未登录藏书室为空（提示登录后展示）', storyTxt3.includes('登录后才会展示'), storyTxt3.slice(0, 30));
  await page.click('.dialog-overlay .seg-btn:has-text("登录")');
  await page.fill('.dialog-overlay input[placeholder*="用户名"]', acct);
  await page.fill('.dialog-overlay input[type="password"]', 'wrong-password');
  await page.click('.dialog-overlay .btn.gold');
  await page.waitForFunction(() => {
    const el = document.querySelector('.dialog-overlay .auth-err');
    return el && el.textContent.includes('密码不正确');
  }, { timeout: 8000 });
  check('错误密码在弹窗内红字提示', true);
  check('错误后提交按钮未卡死', !(await page.locator('.dialog-overlay .btn.gold').isDisabled()));
  await page.fill('.dialog-overlay input[type="password"]', 'test1234');
  await page.click('.dialog-overlay .btn.gold');
  await page.waitForSelector('.dialog-overlay', { state: 'detached', timeout: 10000 });
  check('重新登录成功（账户栏恢复）', (await page.locator('.account-box .acct-name').textContent()).includes(acct));
  log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
  await browser.close();
  server.kill();
  process.exit(fail ? 1 : 0);
}
main().catch(e => { try { appendFileSync(ULOG, '[ui] CRASH: ' + (e?.stack || String(e)) + '\n'); } catch (e2) {} console.error('UI CHECK CRASH:', e); server.kill(); process.exit(1); });
