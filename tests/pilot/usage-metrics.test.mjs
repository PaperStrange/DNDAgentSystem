import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from './_fixture.mjs';
import { createUsageLedger } from '../../server/pilot/usage.mjs';
import { createPilotMetrics } from '../../server/pilot/metrics.mjs';

test('campaign quota reserves before provider work, settles once and records overruns honestly', t => {
  const storage = database(t); const costs = [];
  const usage = createUsageLedger(storage, { limits: { maxTokens: 100, maxCostCents: 20, maxRequests: 10 },
    authorizeCampaign: account => account === 'host', onCost: cost => costs.push(cost) });
  assert.equal(usage.reserve('cmp_1', 'r1', { maxTokens: 60, maxCostCents: 12 }).ok, true);
  assert.equal(usage.reserve('cmp_1', 'r2', { maxTokens: 50, maxCostCents: 9 }).code, 'AI_QUOTA_EXHAUSTED');
  assert.equal(usage.reserve('cmp_1', 'r1', { maxTokens: 60, maxCostCents: 12 }).duplicate, true);
  assert.throws(() => usage.reserve('cmp_1', 'r1', { maxTokens: 59, maxCostCents: 12 }), { code: 'REQUEST_ID_CONFLICT' });
  usage.settle('cmp_1', 'r1', { inputTokens: 20, outputTokens: 20, costCents: 8 });
  assert.equal(usage.settle('cmp_1', 'r1', { inputTokens: 20, outputTokens: 20, costCents: 8 }).duplicate, true);
  assert.equal(costs.length, 1);
  assert.equal(usage.reserve('cmp_1', 'r2', { maxTokens: 50, maxCostCents: 9 }).ok, true);
  assert.equal(usage.settle('cmp_1', 'r2', { inputTokens: 10, outputTokens: 60, costCents: 9 }).overrun, true);
  assert.equal(usage.inspect('host', 'cmp_1').usage.tokens, 110);
  assert.equal(usage.reserve('cmp_1', 'r3', { maxTokens: 1, maxCostCents: 0 }).ok, false);
  assert.throws(() => usage.inspect('outsider', 'cmp_1'), { code: 'FORBIDDEN' });
});

test('provider timeout/crash retains uncertain spend; only known-unbilled cancellation releases quota', t => {
  const storage = database(t); let now = 100;
  const usage = createUsageLedger(storage, { now: () => now,
    limits: { maxTokens: 100, maxCostCents: 20, maxConcurrent: 1, reservationTtlMs: 100 }, authorizeCampaign: () => true });
  usage.reserve('cmp_1', 'r1', { maxTokens: 60, maxCostCents: 12 });
  assert.equal(usage.reserve('cmp_1', 'r2', { maxTokens: 20, maxCostCents: 2 }).ok, false);
  now += 101;
  assert.equal(usage.reserve('cmp_1', 'r2', { maxTokens: 20, maxCostCents: 2 }).ok, true);
  assert.equal(usage.inspect('host', 'cmp_1').usage.uncertain, 1);
  usage.cancel('cmp_1', 'r2', { knownUnbilled: true });
  assert.equal(usage.inspect('host', 'cmp_1').usage.tokens, 60);
  assert.equal(usage.reserve('cmp_1', 'r3', { maxTokens: 41, maxCostCents: 0 }).ok, false);
  usage.settle('cmp_1', 'r1', { inputTokens: 10, outputTokens: 20 });
  assert.equal(usage.inspect('host', 'cmp_1').usage.costCents, 12, 'Unknown actual cost keeps conservative reserved budget');
  usage.reconcileCost('cmp_1', 'r1', 5);
  assert.equal(usage.inspect('host', 'cmp_1').usage.costCents, 5);
});

test('optional pilot analytics requires ownership and every party member consent; withdrawing deletes party identity', t => {
  const storage = database(t);
  const metrics = createPilotMetrics(storage, { authorizeCampaign: (account, id) => ['host', 'friend'].includes(account) && id === 'cmp_1' });
  const event = { id: 'enrolled', type: 'party_enrolled', campaignId: 'cmp_1', memberAccounts: ['host', 'friend'] };
  assert.throws(() => metrics.recordEvent('outsider', event), { code: 'FORBIDDEN' });
  assert.equal(metrics.recordEvent('host', event).reason, 'consent-required');
  metrics.setConsent('host', true);
  assert.equal(metrics.recordEvent('host', event).reason, 'party-consent-required');
  metrics.setConsent('friend', true);
  assert.equal(metrics.recordEvent('host', event).recorded, true);
  assert.equal(metrics.recordEvent('host', event).duplicate, true);
  assert.equal(metrics.aggregate().parties, 1);
  const saved = JSON.stringify(storage.readJson('pilot:metrics', null));
  assert.ok(!saved.includes('"host"') && !saved.includes('"friend"'), 'Analytics stores keyed pseudonyms, not account names');
  metrics.setConsent('friend', false);
  assert.equal(metrics.aggregate().parties, 0);
});

test('pilot gates derive from stored cohort/offer/payment/cost/time evidence and remain unknown when incomplete', t => {
  const storage = database(t); let now = 1800000000000;
  const metrics = createPilotMetrics(storage, { now: () => now, authorizeCampaign: () => true });
  assert.equal(metrics.aggregate().gates.onboarding.status, 'insufficient-data');
  assert.equal(metrics.aggregate().gates.contributionMargin.status, 'insufficient-cost-data');
  for (let i = 0; i < 20; i++) {
    metrics.setConsent('host_' + i, true); metrics.setConsent('friend_' + i, true);
    metrics.recordEvent('host_' + i, { id: 'offer_' + i, type: 'offer_presented', campaignId: 'cmp_' + i, qualified: true, finishedPack: true });
    if (i >= 10) continue;
    const party = ['host_' + i, 'friend_' + i];
    metrics.recordEvent(party[0], { id: 'enroll_' + i, type: 'party_enrolled', campaignId: 'cmp_' + i, memberAccounts: party });
    metrics.recordEvent(party[0], { id: 'start_' + i, type: 'session_started', campaignId: 'cmp_' + i, memberAccounts: party });
    if (i < 8) metrics.recordEvent(party[0], { id: 'encounter_' + i, type: 'first_encounter', campaignId: 'cmp_' + i, assisted: false });
    if (i < 7) metrics.recordEvent(party[0], { id: 'complete_' + i, type: 'episode_completed', campaignId: 'cmp_' + i, episodeIndex: 1 });
    if (i < 5) metrics.recordPurchase(party[0], { id: 'purchase_' + i, amountCents: 1499 });
  }
  now += 2 * 86400000;
  for (let i = 0; i < 4; i++) metrics.recordEvent('host_' + i, { id: 'return_' + i, type: 'session_started', campaignId: 'cmp_' + i, memberAccounts: ['host_' + i, 'friend_' + i] });
  for (const category of ['ai', 'hosting', 'payment_fees', 'support']) metrics.recordCost({ id: 'cost_' + category, category, amountCents: 100 });
  metrics.recordProduction({ id: 'production_1', episodeId: 'full1', minutes: 120 });
  metrics.recordProduction({ id: 'production_2', episodeId: 'full1', minutes: 60 });
  const report = metrics.aggregate();
  assert.equal(report.parties, 10);
  assert.equal(report.revenueCents, 7495);
  for (const gate of Object.values(report.gates)) assert.equal(gate.status, 'pass');
  assert.equal(report.production[0].hours, 3);
  const ledger = createUsageLedger(storage, { now: () => now });
  ledger.reserve('cmp_0', 'unknown_billing', { maxTokens: 100, maxCostCents: 5 });
  assert.equal(metrics.aggregate().gates.contributionMargin.status, 'insufficient-cost-data');
  ledger.cancel('cmp_0', 'unknown_billing', { knownUnbilled: true });
  assert.equal(metrics.aggregate().gates.contributionMargin.status, 'pass');
  metrics.setConsent('host_0', false);
  assert.equal(metrics.aggregate().parties, 9);
  assert.equal(metrics.aggregate().revenueCents, 7495, 'Withdrawing optional analytics preserves de-identified purchase accounting');
  assert.equal(metrics.aggregate().gates.onboarding.status, 'insufficient-data');
});
