import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from './_fixture.mjs';
import { createPilotService } from '../../server/pilot/service.mjs';
import { createCampaignNarrator } from '../../server/campaign/narration.mjs';

function fixture(t, options = {}) {
  const storage = database(t);
  const record = { id: 'cmp_1', version: 1, narrationLocale: 'en', members: [{ active: true, account: 'host' }, { active: true, account: 'friend' }],
    game: { episodeIndex: 0, phase: 'exploration', worldTimeMinutes: 0, rngState: 12345,
      actors: [{ id: 'hero', hp: 12, maxHp: 12 }], supplies: { gold: 10 }, privateGoals: { hero: { text: 'SECRET PRIVATE GOAL' } },
      chronicle: [{ id: 1, at: 0, key: 'episode.start', args: {}, text: { en: 'An ember waits at the ferry.', 'zh-CN': '渡口的一粒火种，静静等候着。' } }], logSequence: 1 } };
  storage.writeJson('campaign:cmp_1', record);
  const pilot = createPilotService({ storage, authorizeCampaign: () => true, usageLimits: options.usageLimits || {} });
  let broadcasts = 0;
  const narrator = createCampaignNarrator({ storage, pilot, available: () => true, onChange: () => { broadcasts++; },
    runMutation: fn => Promise.resolve(storage.transaction(fn)), ...options });
  return { storage, pilot, narrator, record, read: () => storage.readJson('campaign:cmp_1', null), broadcasts: () => broadcasts,
    trigger: { campaignId: 'cmp_1', version: 1, episodeIndex: 0, kind: 'episode-start' } };
}

test('offline narration preserves complete authored bilingual fallback without duplicate logs or quota spend', async t => {
  let calls = 0;
  const f = fixture(t, { available: () => false, provider: () => { calls++; } });
  const result = await f.narrator.schedule(f.trigger);
  assert.equal(result.reason, 'offline');
  assert.equal(result.text.en, 'An ember waits at the ferry.');
  assert.ok(result.text['zh-CN']);
  assert.deepEqual(f.read(), f.record);
  assert.equal(f.pilot.usage.inspect('host', 'cmp_1').usage.requests, 0);
  assert.equal(calls, 0);
});

test('provider runs after durable reservation and outside SQLite transaction; only presentation is appended', async t => {
  let f, prompts;
  f = fixture(t, { provider: async messages => {
    assert.equal(f.storage.depth, 0, 'Provider I/O must not hold a transaction');
    assert.equal(f.pilot.usage.inspect('host', 'cmp_1').usage.pending, 1, 'Quota was committed before provider work');
    prompts = JSON.stringify(messages);
    return { text: 'Amber light trembles across the quiet water.', usage: { inputTokens: 120, outputTokens: 12, costCents: 1 } };
  } });
  const [result, duplicate] = await Promise.all([f.narrator.schedule(f.trigger), f.narrator.schedule(f.trigger)]);
  assert.equal(result.status, 'narrated');
  assert.equal(duplicate.requestId, result.requestId);
  assert.ok(!prompts.includes('SECRET PRIVATE GOAL') && !prompts.includes('"hp"') && !prompts.includes('friend'));
  const saved = f.read();
  assert.equal(saved.version, 2); assert.equal(saved.game.chronicle.length, 2);
  const { chronicle: beforeLog, logSequence: beforeSequence, ...rulesBefore } = f.record.game;
  const { chronicle: afterLog, logSequence: afterSequence, ...rulesAfter } = saved.game;
  assert.deepEqual(rulesAfter, rulesBefore, 'AI cannot alter authoritative actors, RNG, goals or resources');
  assert.equal(afterLog[1].source, 'ai'); assert.ok(afterLog[1].text['zh-CN']);
  assert.equal(f.pilot.usage.inspect('host', 'cmp_1').usage.tokens, 132);
  assert.equal(f.pilot.metrics.aggregate().costsCents.ai, 1);
  assert.equal(f.broadcasts(), 1);
});

test('late result is charged but discarded after a new accepted campaign version', async t => {
  let finish, started;
  const called = new Promise(resolve => { started = resolve; });
  const f = fixture(t, { provider: () => { started(); return new Promise(resolve => { finish = resolve; }); } });
  const pending = f.narrator.schedule(f.trigger); await called;
  const updated = f.read(); updated.version++; updated.game.supplies.gold = 20;
  f.storage.writeJson('campaign:cmp_1', updated);
  finish({ text: 'A stale paragraph.', usage: { inputTokens: 20, outputTokens: 5, costCents: 1 } });
  const result = await pending;
  assert.equal(result.status, 'fallback'); assert.equal(result.appended, false);
  assert.deepEqual(f.read(), updated);
  assert.equal(f.pilot.usage.inspect('host', 'cmp_1').usage.costCents, 1);
});

test('lifecycle invalidation cancels pending provider and conserves uncertain spend', async t => {
  let started, sawAbort = false;
  const called = new Promise(resolve => { started = resolve; });
  const f = fixture(t, { provider: (_messages, { signal }) => new Promise(resolve => {
    signal.addEventListener('abort', () => { sawAbort = true; resolve(null); }, { once: true }); started();
  }) });
  const pending = f.narrator.schedule(f.trigger); await called;
  f.narrator.invalidate('cmp_1', { version: 2, episodeIndex: 0 });
  assert.equal((await pending).status, 'fallback');
  assert.equal(sawAbort, true);
  assert.equal(f.read().game.chronicle.length, 1);
  assert.equal(f.pilot.usage.inspect('host', 'cmp_1').usage.uncertain, 1);
});

test('exhausted quota and malformed provider output retain the authored adventure', async t => {
  let calls = 0;
  const blocked = fixture(t, { usageLimits: { maxTokens: 1 }, provider: () => { calls++; } });
  assert.equal((await blocked.narrator.schedule(blocked.trigger)).reason, 'AI_QUOTA_EXHAUSTED');
  assert.equal(calls, 0);
  assert.deepEqual(blocked.read(), blocked.record);
  const malformed = fixture(t, { provider: async () => ({ text: { injected: true } }) });
  assert.equal((await malformed.narrator.schedule(malformed.trigger)).status, 'fallback');
  assert.deepEqual(malformed.read(), malformed.record);
  assert.equal(malformed.pilot.usage.inspect('host', 'cmp_1').usage.uncertain, 1);
});

test('restart recovery does not replay provider work and distinguishes undispatched from uncertain spend', async t => {
  const f = fixture(t);
  for (const [id, status] of [['prepared-job', 'prepared'], ['dispatched-job', 'dispatched']]) {
    f.pilot.usage.reserve('cmp_1', id, { maxTokens: 100, maxCostCents: 2 });
    f.storage.writeJson('pilot:narration:' + id, { id, status, campaignId: 'cmp_1', version: 1, episodeIndex: 0 });
  }
  f.storage.writeJson('pilot:narration-index', ['prepared-job', 'dispatched-job']);
  assert.equal((await f.narrator.recoverPending()).recovered, 2);
  const usage = f.pilot.usage.inspect('host', 'cmp_1').usage;
  assert.equal(usage.requests, 1); assert.equal(usage.uncertain, 1); assert.equal(usage.pending, 0);
  assert.equal((await f.narrator.recoverPending()).recovered, 0);
});

test('paid-episode narration without entitlement falls back before reserving or calling a provider', async t => {
  let calls = 0;
  const f = fixture(t, { provider: async () => { calls++; return { text: 'Should never be called' }; } });
  const record = f.read(); record.game.episodeIndex = 1; f.storage.writeJson('campaign:cmp_1', record);
  assert.equal((await f.narrator.schedule({ ...f.trigger, episodeIndex: 1 })).reason, 'access-revoked');
  assert.equal(f.pilot.usage.inspect('host', 'cmp_1').usage.requests, 0);
  assert.equal(calls, 0);
});

test('a committed refund cancels paid narration and preserves uncertain billing without appending text', async t => {
  const { fixture: paymentFixture } = await import('./_fixture.mjs');
  let narrator, started, finish;
  const called = new Promise(resolve => { started = resolve; });
  const f = paymentFixture(t, { onCampaignAccessChange: id => narrator?.invalidate(id) });
  const record = { id: 'cmp_1', version: 1, hostId: 'host-id', narrationLocale: 'en', members: [{ id: 'host-id', active: true, account: 'host' }],
    game: { episodeIndex: 1, phase: 'exploration', worldTimeMinutes: 0, chronicle: [], logSequence: 0 } };
  f.storage.writeJson('campaign:cmp_1', record);
  const checkout = await f.service.checkout('host', 'narrate'); await f.pay(checkout.sessionId);
  f.service.claimCampaignEntitlement('host', 'cmp_1');
  let aborted = false;
  narrator = createCampaignNarrator({ storage: f.storage, pilot: f.service, available: () => true,
    provider: (_messages, { signal }) => new Promise(resolve => {
      finish = resolve; signal.addEventListener('abort', () => { aborted = true; resolve(null); }, { once: true }); started();
    }) });
  const pending = narrator.schedule({ campaignId: 'cmp_1', version: 1, episodeIndex: 1, kind: 'episode-start' });
  await called;
  await f.webhook('charge.refunded', 'evt_refund_narration', { payment_intent: f.sessions.get(checkout.sessionId).payment_intent, amount_refunded: 1499 });
  assert.equal((await pending).status, 'fallback');
  assert.equal(aborted, true);
  assert.deepEqual(f.storage.readJson('campaign:cmp_1'), record);
  assert.equal(f.service.usage.inspect('host', 'cmp_1').usage.uncertain, 1);
  finish({ text: 'Late provider paragraph.' });
  assert.equal((await narrator.schedule({ campaignId: 'cmp_1', version: 1, episodeIndex: 1, kind: 'encounter-start' })).reason, 'access-revoked');
});
