// Real child process, HTTP, WebSocket, engine and SQLite. No mocked rules engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { fixture, party, packet, password } from './transport-fixture.mjs';
import { finishPrologue } from './transport-driver.mjs';

test('default routes and protocol expose only the new campaign; legacy requires explicit opt-in', { timeout: 15000 }, async t => {
  const f = await fixture(t);
  const root = await f.http('/'), index = await f.http('/index.html'), encoded = await f.http('/%2findex.html');
  assert.equal(root.status, 200); const html = await root.text();
  assert.match(html, /campaign\/app\.mjs/); assert.equal(await index.text(), html); assert.equal(await encoded.text(), html);
  assert.match((await (await f.http('/manifest.webmanifest')).json()).name, /Lantern Road/);
  assert.equal((await f.http('/legacy.html')).status, 404);
  assert.equal((await f.http('/%2flegacy.html')).status, 404);
  for (const path of ['/js/app.mjs', '/css/style.css', '/shared/char-defs.mjs', '/assets/portraits/human.png', '/icons/icon-192.png', '/js/%61pp.mjs']) {
    assert.equal((await f.http(path)).status, 404, 'Disabled legacy asset: ' + path);
  }
  for (const path of ['/js/net.mjs', '/js/identity-storage.mjs', '/js/campaign/app.mjs', '/js/campaign-tabletop.mjs', '/shared/campaign-content.mjs', '/rules.html']) {
    assert.equal((await f.http(path)).status, 200, 'New campaign asset: ' + path);
  }
  assert.equal((await f.http('/index.html', { method: 'HEAD' })).headers.get('content-type'), 'text/html; charset=utf-8');
  const guest = await f.connect({});
  assert.equal(guest.hello.roomCode, null); assert.deepEqual(guest.hello.characters, []);
  assert.deepEqual(guest.library.campaigns, []); assert.ok(!guest.messages.some(m => m.t === 's:state'));
  assert.equal((await guest.cmd('create', {}, false)).code, 'AUTH_REQUIRED');
  const since = guest.messages.length;
  guest.send(packet('disabled', 'lobby:create', { dungeonId: 'lmop', personaId: 'aldric' }));
  await guest.wait(m => m.t === 's:error' && m.code === 'LEGACY_DISABLED', { since });
  await f.exit(); await f.start({ DND_ENABLE_LEGACY: '1' });
  const legacy = await f.http('/legacy.html'); assert.equal(legacy.status, 200);
  assert.match(await legacy.text(), /js\/app\.mjs/);
  assert.match(await (await f.http('/')).text(), /campaign\/app\.mjs/);
});

test('pilot HTTP authorizes current tokens, active members and host checkout without leaking other accounts', { timeout: 15000 }, async t => {
  // Syntactically configured dummy Stripe values exercise host authorization;
  // every checkout below must be rejected before making any provider request.
  const f = await fixture(t, { DND_PAYMENTS_ENABLED: '1', DND_STRIPE_SECRET_KEY: 'sk_test_transport_only',
    DND_STRIPE_PRICE_ID: 'price_transport', DND_STRIPE_WEBHOOK_SECRET: 'whsec_transport',
    DND_PUBLIC_ORIGIN: 'https://campaign.example.test', DND_PILOT_ADMIN_TOKEN: 'admin-transport-only' });
  const { host, guest, campaignId } = await party(f, 'http', { start: false });
  const outsider = await f.register('http_outsider');
  const path = '/api/pilot/status?campaignId=' + campaignId;
  assert.equal((await f.http(path)).status, 401);
  assert.equal((await f.http(path, { token: outsider.hello.token })).status, 403);
  const status = await f.http(path, { token: host.hello.token }); assert.equal(status.status, 200);
  const offer = await status.json(); assert.equal(offer.configured, true); assert.equal(offer.access.allowed, false);
  assert.deepEqual(offer.purchases, []); assert.ok(!JSON.stringify(offer).includes('sk_test_'));
  for (const client of [guest, outsider]) {
    const response = await f.http('/api/pilot/checkout', { token: client.hello.token, body: { campaignId, requestId: 'guard-' + client.hello.pid } });
    assert.equal(response.status, 403); assert.equal((await response.json()).code, 'FORBIDDEN');
  }
  const invalidBody = await f.http('/api/pilot/checkout', { token: host.hello.token, body: { campaignId, requestId: 'bad-price', priceId: 'price_forged' } });
  assert.equal(invalidBody.status, 400);
  assert.equal(f.read('pilot:commerce'), null, 'Rejected checkout creates no order, entitlement or provider operation');
  assert.equal((await f.http('/api/pilot/metrics', { token: host.hello.token })).status, 403);
  assert.equal((await f.http('/api/pilot/metrics', { token: 'admin-transport-only' })).status, 200);
  const oldToken = host.hello.token;
  const relogged = await f.connect({ action: 'login', account: host.hello.account, password });
  assert.equal((await f.http(path, { token: oldToken })).status, 401, 'Rotated bearer cannot access paid status');
  assert.equal((await f.http(path, { token: relogged.hello.token })).status, 200);
  await relogged.cmd('kick', { campaignId, memberId: guest.view.me.id });
  assert.equal((await f.http(path, { token: guest.hello.token })).status, 403, 'Removed member cannot inspect live pilot metadata');
});

test('real prologue completion requires a paid run and a signed refund immediately blocks later gameplay', { timeout: 20000 }, async t => {
  const secret = 'whsec_local_refund_fixture';
  const f = await fixture(t, { DND_PAYMENTS_ENABLED: '1', DND_STRIPE_SECRET_KEY: 'sk_test_transport_only',
    DND_STRIPE_PRICE_ID: 'price_transport', DND_STRIPE_WEBHOOK_SECRET: secret, DND_PUBLIC_ORIGIN: 'https://campaign.example.test' });
  const p = await party(f, 'refund'), { campaignId } = p; let { host, guest } = p;
  const commands = await finishPrologue(p); assert.ok(commands > 15, 'Real exploration, decisions and encounter actions completed the prologue');
  for (const client of [host, guest]) await client.cmd('level-confirm', { campaignId });
  assert.equal((await host.cmd('advance', { campaignId }, false)).code, 'PAYMENT_REQUIRED');
  assert.equal(host.view.game.episode.index, 0);
  // Seed only a paid provider ledger fixture. The campaign itself is advanced
  // exclusively through real player commands; no external purchase is made.
  const commerce = { schema: 1, orders: {}, requests: {}, sessions: {}, events: {}, campaigns: {}, refunds: {},
    entitlements: { paid_fixture: { id: 'paid_fixture', account: host.hello.account, status: 'paid', campaignId: null,
      paymentIntent: 'pi_transport_refund', amountCents: 1499, currency: 'usd', paidAt: Date.now() } } };
  const db = f.db();
  db.prepare('INSERT INTO documents(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('pilot:commerce', JSON.stringify(commerce)); db.close();
  await host.cmd('open', { campaignId }); assert.equal(host.view.campaign.access.availableRuns, 1);
  const committedCamp = f.read('campaign:' + campaignId), identities = [host.hello, guest.hello];
  const failedDb = f.db();
  failedDb.exec("CREATE TRIGGER reject_paid_world BEFORE UPDATE ON documents WHEN OLD.key='world' BEGIN SELECT RAISE(ABORT, 'simulated paid save failure'); END;");
  const advance = packet('paid-advance-once', 'campaign:advance', { campaignId }), failedSince = host.messages.length;
  host.send(advance);
  await host.wait(m => m.t === 's:error' && m.code === 'STORAGE_UNAVAILABLE', { since: failedSince }); await f.waitForExit();
  assert.ok(!host.messages.slice(failedSince).some(m => m.t === 's:ack' && m.ok || m.t === 's:campaign'));
  assert.deepEqual(f.read('campaign:' + campaignId), committedCamp);
  assert.equal(f.read('pilot:commerce').entitlements.paid_fixture.campaignId, null, 'Failed episode save cannot consume the purchased run');
  failedDb.exec('DROP TRIGGER reject_paid_world'); failedDb.close();
  await f.start(); [host, guest] = await Promise.all(identities.map(identity => f.connect({ token: identity.token })));
  for (const client of [host, guest]) await client.cmd('open', { campaignId });
  assert.notEqual((await host.command(advance)).duplicate, true);
  assert.equal(host.view.game.episode.index, 1); assert.equal(host.view.game.me.level, 1);
  assert.equal(f.read('pilot:commerce').entitlements.paid_fixture.campaignId, campaignId);
  const beforeRefund = f.read('campaign:' + campaignId), since = host.messages.length;
  const event = { id: 'evt_transport_refund', type: 'charge.refunded', data: { object: {
    id: 'ch_transport_refund', payment_intent: 'pi_transport_refund', amount_refunded: 1499, amount: 1499, currency: 'usd' } } };
  const timestamp = Math.floor(Date.now() / 1000), raw = JSON.stringify(event);
  const signature = createHmac('sha256', secret).update(timestamp + '.' + raw).digest('hex');
  const response = await f.http('/api/pilot/stripe-webhook', { body: event, headers: { 'stripe-signature': `t=${timestamp},v1=${signature}`, 'content-type': 'application/json' } });
  assert.equal(response.status, 200, await response.text());
  await host.wait(m => m.t === 's:campaign' && m.view.campaign.access.reason === 'refunded', { since, label: 'refund access broadcast' });
  for (const [command, payload] of [['act', { action: { type: 'move', x: 2, y: 9 } }], ['level-confirm', {}], ['advance', {}]]) {
    assert.equal((await host.cmd(command, { campaignId, ...payload }, false)).code, 'CAMPAIGN_REFUNDED');
  }
  assert.equal((await guest.cmd('act', { campaignId, action: { type: 'move', x: 3, y: 9 } }, false)).code, 'CAMPAIGN_REFUNDED');
  assert.deepEqual(f.read('campaign:' + campaignId), beforeRefund, 'A refund blocks mutations without erasing the saved game');
  await host.cmd('chronicle', { campaignId }); assert.ok(host.view.game.chronicle.length);
  const status = await (await f.http('/api/pilot/status?campaignId=' + campaignId, { token: host.hello.token })).json();
  assert.equal(status.access.allowed, false); assert.equal(status.access.reason, 'refunded');
});

const waitUntil = async (predicate, label) => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 15)); }
  assert.fail('Timed out: ' + label);
};

test('real narrator lifecycle runs outside rules commits, excludes private goals and recovers uncertain spend without replay', { timeout: 20000 }, async t => {
  const requests = [], provider = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    requests.push({ body: JSON.parse(Buffer.concat(chunks).toString()), res });
  });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  t.after(async () => { provider.closeAllConnections(); await new Promise(resolve => provider.close(resolve)); });
  const f = await fixture(t, { DND_OFFLINE: '0', DND_LLM_KEY: 'local-test-key',
    DND_LLM_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DND_LLM_MODEL: 'local-test-model' });
  const { host, guest, campaignId } = await party(f, 'narrator');
  await waitUntil(() => requests.length === 1, 'first provider request');
  const before = f.read('campaign:' + campaignId);
  assert.equal(before.game.chronicle.filter(line => line.key === 'episode.start').length, 1);
  assert.ok(!before.game.chronicle.some(line => line.source === 'ai'));
  for (const goal of Object.values(before.game.privateGoals)) {
    assert.ok(!JSON.stringify(requests[0].body).includes(goal.description.en), 'Only public authored facts enter the narration prompt');
  }
  // Held provider response cannot hold the SQLite transaction or delay an action.
  await host.cmd('act', { campaignId, action: { type: 'move', x: 2, y: 9 } });
  const moved = f.read('campaign:' + campaignId);
  requests[0].res.end(JSON.stringify({ choices: [{ message: { content: 'Stale narration must never appear.' } }], usage: { prompt_tokens: 30, completion_tokens: 8 } }));
  await waitUntil(() => f.read('pilot:narration:' + f.read('pilot:narration-index')[0]).status === 'fallback', 'stale narration settlement');
  assert.deepEqual(f.read('campaign:' + campaignId), moved);
  assert.ok(!JSON.stringify(host.messages).includes('Stale narration must never appear.'));
  assert.ok(!JSON.stringify(guest.messages).includes('Stale narration must never appear.'));

  // A fresh second campaign can append presentation, with mechanics untouched.
  const second = await party(f, 'narrator_two');
  await waitUntil(() => requests.length === 2, 'second provider request');
  const secondBefore = f.read('campaign:' + second.campaignId);
  requests[1].res.end(JSON.stringify({ choices: [{ message: { content: 'A warm lantern glows beside the quiet crossing.' } }], usage: { prompt_tokens: 30, completion_tokens: 10 } }));
  await second.host.wait(m => m.t === 's:campaign' && m.view.game?.chronicle.some(line => line.source === 'ai'), { label: 'committed AI presentation' });
  const secondAfter = f.read('campaign:' + second.campaignId);
  for (const key of Object.keys(secondBefore.game).filter(key => !['chronicle', 'logSequence'].includes(key))) {
    assert.deepEqual(secondAfter.game[key], secondBefore.game[key], 'Narration cannot change ' + key);
  }
  const jobs = f.read('pilot:narration-index');
  const completedJob = f.read('pilot:narration:' + jobs[1]);
  assert.equal(completedJob.status, 'appended');
  assert.equal(f.read('pilot:usage:' + second.campaignId).requests[jobs[1]].status, 'settled');

  const third = await party(f, 'narrator_three');
  await waitUntil(() => requests.length === 3, 'third provider request');
  const pendingJob = f.read('pilot:narration-index').at(-1), identity = third.host.hello;
  assert.equal(f.read('pilot:narration:' + pendingJob).status, 'dispatched');
  await f.exit('SIGKILL'); await f.start();
  assert.equal(f.read('pilot:narration:' + pendingJob).status, 'interrupted');
  assert.equal(f.read('pilot:usage:' + third.campaignId).requests[pendingJob].status, 'uncertain');
  const resumed = await f.connect({ token: identity.token }); await resumed.cmd('open', { campaignId: third.campaignId });
  await resumed.barrier(); assert.equal(requests.length, 3, 'Restart/reconnect does not replay paid provider work');
  assert.ok(!resumed.view.game.chronicle.some(line => line.source === 'ai'));
});

test('real campaign commands commit exactly once, serialize simultaneous actions, and survive SIGKILL', { timeout: 20000 }, async t => {
  const f = await fixture(t), { host, guest, campaignId } = await party(f, 'durable');
  const hostId = host.view.me.id, guestId = guest.view.me.id;
  const rawStart = f.read('campaign:' + campaignId);
  assert.deepEqual(host.view.game.privateGoal, rawStart.game.privateGoals[hostId]);
  assert.deepEqual(guest.view.game.privateGoal, rawStart.game.privateGoals[guestId]);
  assert.equal(host.view.game.privateGoals, undefined);
  assert.ok(!JSON.stringify(host.view).includes(rawStart.game.privateGoals[guestId].description.en));
  assert.ok(!JSON.stringify(guest.view).includes(rawStart.game.privateGoals[hostId].description.en));

  // Distinct real movement commands arrive together from different sockets.
  const once = packet('durable-host-move', 'campaign:act', { campaignId, action: { type: 'move', x: 2, y: 9 } });
  const [first, second] = await Promise.all([host.command(once), guest.cmd('act', { campaignId, action: { type: 'move', x: 3, y: 9 } })]);
  assert.notEqual(first.stateVersion, second.stateVersion);
  await host.wait(m => m.t === 's:campaign' && m.stateVersion >= Math.max(first.stateVersion, second.stateVersion));
  await guest.wait(m => m.t === 's:campaign' && m.stateVersion >= Math.max(first.stateVersion, second.stateVersion));
  const moved = f.read('campaign:' + campaignId);
  assert.deepEqual(moved.game.actors.find(a => a.id === hostId).position, { x: 2, y: 9 });
  assert.deepEqual(moved.game.actors.find(a => a.id === guestId).position, { x: 3, y: 9 });
  assert.equal(moved.version, rawStart.version + 2, 'Both commands are committed, each once');
  const stale = await host.cmd('act', { campaignId, expectedStateVersion: first.stateVersion - 1, action: { type: 'move', x: 1, y: 9 } }, false);
  assert.equal(stale.code, 'STALE_STATE'); assert.deepEqual(f.read('campaign:' + campaignId), moved);
  const badSince = host.messages.length;
  host.send(packet('forged-damage', 'campaign:act', { campaignId, action: { type: 'attack', targetId: guestId, damage: 9999 } }));
  await host.wait(m => m.t === 's:error' && m.requestId === 'forged-damage', { since: badSince });
  assert.deepEqual(f.read('campaign:' + campaignId), moved);
  const identities = [host.hello, guest.hello], views = [host.view.game, guest.view.game];
  const db = f.db();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM actions WHERE actor=? AND request_id=?').get(host.hello.pid, once.requestId).n, 1);
  db.close(); await f.exit('SIGKILL'); await f.start();
  const resumed = await Promise.all(identities.map(identity => f.connect({ token: identity.token })));
  for (const [i, client] of resumed.entries()) {
    assert.equal(client.hello.pid, identities[i].pid);
    assert.ok(client.library.campaigns.some(saved => saved.id === campaignId));
    await client.cmd('open', { campaignId }); assert.deepEqual(client.view.game, views[i]);
  }
  assert.deepEqual(f.read('campaign:' + campaignId), moved, 'RNG, HP, positions, resources, decisions and chronicles restore without reconstruction');
  const replay = await resumed[0].command(once); assert.equal(replay.duplicate, true); assert.equal(replay.stateVersion, first.stateVersion);
  await resumed[0].barrier(); assert.deepEqual(resumed[0].view.game, views[0]);
  assert.deepEqual(f.read('campaign:' + campaignId), moved);
  const conflict = await resumed[0].command({ ...once, action: { type: 'move', x: 1, y: 9 } }, false);
  assert.equal(conflict.code, 'REQUEST_ID_CONFLICT'); assert.deepEqual(f.read('campaign:' + campaignId), moved);
  const login = await f.connect({ action: 'login', account: identities[0].account, password });
  assert.equal(login.hello.pid, identities[0].pid); assert.notEqual(login.hello.token, identities[0].token);
  await login.cmd('open', { campaignId }); assert.equal(login.view.me.id, hostId); assert.deepEqual(login.view.game, views[0]);
});

test('campaign subscriptions, account switches, kicks and host transfer preserve private membership boundaries', { timeout: 20000 }, async t => {
  const f = await fixture(t), { host, guest, campaignId, code } = await party(f, 'private', { start: false });
  const outsider = await f.register('private_outsider');
  assert.equal((await outsider.cmd('open', { campaignId }, false)).code, 'CAMPAIGN_NOT_FOUND');
  assert.deepEqual(outsider.library.campaigns, []);
  await outsider.cmd('create', {}); const otherId = outsider.view.campaign.id, otherCode = outsider.view.campaign.code;
  await host.cmd('join', { code: otherCode }); assert.equal(host.view.campaign.id, otherId);
  const selectedSince = host.messages.length;
  await guest.cmd('language', { campaignId, uiLocale: 'en' }); await host.barrier();
  assert.ok(host.messages.slice(selectedSince).some(m => m.t === 's:campaign-library'));
  assert.ok(!host.messages.slice(selectedSince).some(m => m.t === 's:campaign' && m.view.campaign.id === campaignId), 'Another saved campaign cannot hijack current selection');
  await host.cmd('list'); const listSince = host.messages.length;
  await outsider.cmd('language', { campaignId: otherId, narrationLocale: 'zh-CN' }); await host.barrier();
  assert.ok(!host.messages.slice(listSince).some(m => m.t === 's:campaign'), 'Library navigation clears detail subscription');
  await host.cmd('open', { campaignId });
  await host.cmd('start', { campaignId }); await guest.wait(m => m.t === 's:campaign' && !!m.view.game);
  const hostIdentity = host.hello, hostMemberId = host.view.me.id, guestMemberId = guest.view.me.id;
  // Reauthenticate one live WebSocket as another account, then mutate the old party.
  await host.identify({ action: 'register', account: 'switched_account', password });
  const switchSince = host.messages.length;
  await guest.cmd('language', { campaignId, uiLocale: 'zh-CN' }); await host.barrier();
  assert.ok(!host.messages.slice(switchSince).some(m => m.t === 's:campaign' || (m.t === 's:campaign-library' && m.view.campaigns.some(c => c.id === campaignId))));
  assert.equal((await host.cmd('open', { campaignId }, false)).code, 'CAMPAIGN_NOT_FOUND');
  const restored = await f.connect({ action: 'login', account: hostIdentity.account, password });
  await restored.cmd('open', { campaignId }); assert.equal(restored.view.me.id, hostMemberId);
  await restored.cmd('leave', { campaignId });
  await guest.wait(m => m.t === 's:campaign' && m.view.me.isHost);
  assert.equal(guest.view.me.id, guestMemberId); assert.equal(restored.view.game, null);
  assert.equal(restored.view.campaign.code, null); assert.ok(restored.view.me.characterArchive);
  assert.equal((await restored.cmd('act', { campaignId, action: { type: 'move', x: 1, y: 10 } }, false)).code, 'MEMBER_INACTIVE');
  // A separate preparing party exercises removal before a game starts.
  await outsider.cmd('kick', { campaignId: otherId, memberId: outsider.view.campaign.members.find(m => m.id !== outsider.view.me.id).id });
  await restored.cmd('open', { campaignId: otherId }); assert.equal(restored.view.me.active, false); assert.equal(restored.view.campaign.code, null);
  assert.equal((await restored.cmd('join', { code: otherCode }, false)).code, 'INVALID_INVITE');
  assert.equal((await outsider.cmd('join', { code }, false)).code, 'PARTY_LOCKED');
  const fresh = await f.connect({ token: guest.hello.token }); await fresh.cmd('open', { campaignId });
  assert.equal(fresh.view.me.isHost, true); assert.equal(fresh.view.me.id, guestMemberId);
});

test('failed campaign commit emits no success or uncommitted snapshot and retry succeeds after restart', { timeout: 15000 }, async t => {
  const f = await fixture(t), { host, campaignId } = await party(f, 'failure');
  const before = f.read('campaign:' + campaignId), identity = host.hello, db = f.db();
  db.exec("CREATE TRIGGER reject_campaign_write BEFORE UPDATE ON documents WHEN OLD.key GLOB 'campaign:cmp_*' BEGIN SELECT RAISE(ABORT, 'simulated disk full'); END;");
  const command = packet('failed-move', 'campaign:act', { campaignId, action: { type: 'move', x: 2, y: 9 } });
  const since = host.messages.length; host.send(command);
  await host.wait(m => m.t === 's:error' && m.code === 'STORAGE_UNAVAILABLE', { since }); await f.waitForExit();
  assert.ok(!host.messages.slice(since).some(m => m.t === 's:ack' && m.ok));
  assert.ok(!host.messages.slice(since).some(m => m.t === 's:campaign'));
  assert.deepEqual(f.read('campaign:' + campaignId), before);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM actions WHERE actor=? AND request_id=?').get(identity.pid, command.requestId).n, 0);
  db.exec('DROP TRIGGER reject_campaign_write'); db.close();
  await f.start(); const resumed = await f.connect({ token: identity.token });
  await resumed.cmd('open', { campaignId }); assert.deepEqual(resumed.view.game.me.position, { x: 2, y: 10 });
  assert.notEqual((await resumed.command(command)).duplicate, true);
  assert.deepEqual(resumed.view.game.me.position, { x: 2, y: 9 });
});
