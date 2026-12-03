import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { fixture } from './_fixture.mjs';
const DAY = 86400000;
function enroll(f) {
  f.service.metrics.setConsent('host', true); f.service.metrics.setConsent('friend', true);
  f.service.metrics.recordEvent('host', { id: 'enrolled', type: 'party_enrolled', campaignId: 'cmp_1', memberAccounts: ['host', 'friend'] });
}

test('optional analytics saturation cannot prevent payment or erase required accounting during withdrawal/retention', async t => {
  const f = fixture(t, { metricsLimits: { maxEvents: 1 } }); enroll(f);
  assert.equal(f.service.metrics.recordEvent('host', { id: 'encounter', type: 'first_encounter', campaignId: 'cmp_1', assisted: null }).reason, 'analytics-capacity');
  const order = await f.service.checkout('host', 'purchase'); await f.pay(order.sessionId);
  assert.equal(f.service.metrics.aggregate().revenueCents, 1499);
  assert.equal(f.service.metrics.aggregate().analyticsSaturation.dropped, 1);
  f.service.metrics.setConsent('friend', false);
  assert.equal(f.service.metrics.aggregate().parties, 0);
  f.service.metrics.setConsent('host', false);
  assert.equal(f.storage.readJson('pilot:accounting').events['purchase:' + order.sessionId].subject, null);
  f.advance(91 * DAY); f.service.metrics.retain();
  assert.equal(f.service.metrics.aggregate().gates.onboarding.status, 'insufficient-data', 'Expired saturation cannot poison a later retained cohort');
  assert.equal(f.service.metrics.aggregate().analyticsWindow.from, f.now() - 90 * DAY);
  assert.equal(f.service.metrics.aggregate().revenueCents, 1499);
  assert.equal(f.service.getStatus('host').purchases.length, 1);
  assert.equal(Object.values(f.storage.readJson('pilot:commerce').orders)[0].account, 'host', 'Commercial order evidence remains separate');
});

test('retention removes aged cohort records and deidentifies optional purchase association, not financial facts', async t => {
  const f = fixture(t); enroll(f);
  const order = await f.service.checkout('host', 'retention'); await f.pay(order.sessionId);
  assert.ok(f.storage.readJson('pilot:accounting').events['purchase:' + order.sessionId].subject);
  f.advance(91 * DAY);
  const retained = f.service.operations.execute({ id: 'retention-run', kind: 'retention', evidenceRef: 'routine-2026-12' });
  assert.equal(retained.removed, 1); assert.equal(retained.deidentified, 1);
  assert.equal(f.service.metrics.aggregate().parties, 0);
  assert.equal(f.service.metrics.aggregate().revenueCents, 1499);
});

test('observed session hooks ignore refreshes and incomplete presence and retain exact-party returns', t => {
  const f = fixture(t); enroll(f);
  assert.equal(f.service.metrics.recordSession('host', 'cmp_1', ['host']).reason, 'party-not-present');
  assert.equal(f.service.metrics.recordSession('host', 'cmp_1', ['host', 'friend']).recorded, true);
  assert.equal(f.service.metrics.recordSession('friend', 'cmp_1', ['friend', 'host']).reason, 'same-session');
  f.advance(DAY - 1);
  assert.equal(f.service.metrics.recordSession('host', 'cmp_1', ['host', 'friend']).reason, 'same-session');
  f.advance(1);
  assert.equal(f.service.metrics.recordSession('host', 'cmp_1', ['host', 'friend']).recorded, true);
  assert.equal(f.service.metrics.aggregate().gates.samePartyReturn.numerator, 1);
});

test('operators attach explicit observation and invoice evidence idempotently without inventing usage tokens', t => {
  const f = fixture(t); enroll(f);
  f.service.metrics.recordEvent('host', { id: 'encounter', type: 'first_encounter', campaignId: 'cmp_1', assisted: null });
  const operation = { id: 'observed-1', kind: 'assistance', campaignId: 'cmp_1', assisted: false, evidenceRef: 'observation-12' };
  assert.equal(f.service.operations.execute(operation).recorded, true);
  assert.equal(f.service.operations.execute(operation).duplicate, true);
  assert.throws(() => f.service.operations.execute({ ...operation, assisted: true }), { code: 'OPERATION_CONFLICT' });
  assert.equal(f.service.metrics.aggregate().gates.onboarding.numerator, 1);
  assert.equal(f.service.metrics.recordEvent('host', { id: 'encounter', type: 'first_encounter', campaignId: 'cmp_1', assisted: null }).duplicate, true, 'Engine retries preserve the explicit operator observation');
  f.service.operations.execute({ id: 'offer-1', kind: 'qualified-offer', campaignId: 'cmp_1', account: 'host', qualified: true, finishedPack: true, evidenceRef: 'offer-record-1' });
  assert.equal(f.service.metrics.aggregate().gates.actualPurchases.denominator, 1);
  for (const category of ['hosting', 'payment_fees', 'support']) f.service.operations.execute({ id: category, kind: 'cost', category, amountCents: 0, currency: 'usd', evidenceRef: 'invoice-1' });
  f.service.operations.execute({ id: 'production-1', kind: 'production', episodeId: 'episode1', minutes: 90, evidenceRef: 'timesheet-12' });
  f.service.usage.reserve('cmp_1', 'provider-1', { maxTokens: 500, maxCostCents: 10 });
  f.service.usage.cancel('cmp_1', 'provider-1');
  assert.equal(f.service.operations.pendingUsage('cmp_1').requests.length, 1);
  f.service.operations.execute({ id: 'invoice-ai', kind: 'reconcile-ai', campaignId: 'cmp_1', requestId: 'provider-1', costCents: 3, evidenceRef: 'invoice-12-line-8' });
  assert.equal(f.service.operations.pendingUsage('cmp_1').requests.length, 0);
  const usage = f.service.usage.inspect('host', 'cmp_1').usage;
  assert.equal(usage.tokens, 500, 'Unknown token counts retain their conservative reservation');
  assert.equal(usage.costCents, 3); assert.equal(usage.uncertain, 0);
  const report = f.service.metrics.aggregate();
  assert.equal(report.costsComplete, true); assert.equal(report.production[0].hours, 1.5);
  assert.ok(!JSON.stringify(f.storage.readJson('pilot:operations')).includes('"account"'), 'Audit keeps evidence refs/digests, not submitted account identity');
});

test('operator endpoints require administrator authentication and strict consent rejects extra fields', async t => {
  const f = fixture(t, { isAdmin: req => req.headers.authorization === 'Bearer admin', resolveAccount: req => req.headers.authorization === 'Bearer player' ? 'host' : null });
  async function call(url, body, token, method = 'POST') {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req, { url, method, headers: { authorization: 'Bearer ' + token } });
    let status, result;
    await f.service.handleHttp(req, { writeHead(value) { status = value; }, end(value) { result = JSON.parse(value); } });
    return { status, result };
  }
  const body = { id: 'invoice-1', kind: 'cost', category: 'hosting', amountCents: 300, evidenceRef: 'invoice-22' };
  assert.equal((await call('/api/pilot/operations', body, 'player')).status, 403);
  assert.equal((await call('/api/pilot/operations', body, 'admin')).status, 200);
  assert.equal((await call('/api/pilot/usage-pending?campaignId=cmp_1', null, 'player', 'GET')).status, 403);
  assert.equal((await call('/api/pilot/consent', { allowed: true, account: 'friend' }, 'player')).status, 400);
  assert.equal(f.service.metrics.hasConsent('host'), false);
});

test('withdrawal removes all cohort-linked milestones even when another consenting member recorded them', t => {
  const f = fixture(t); enroll(f);
  f.service.metrics.recordEvent('host', { id: 'encounter', type: 'first_encounter', campaignId: 'cmp_1', assisted: null });
  f.service.metrics.recordEvent('host', { id: 'completion', type: 'episode_completed', campaignId: 'cmp_1', episodeIndex: 1 });
  f.service.metrics.setConsent('friend', false);
  assert.equal(Object.values(f.storage.readJson('pilot:metrics').events).length, 0);
});

test('checkpoint money events migrate once into required accounting before optional retention', t => {
  const f = fixture(t);
  f.storage.writeJson('pilot:metrics', { schema: 1, consent: {}, events: {
    oldmoney: { id: 'oldmoney', type: 'purchase', subject: null, amountCents: 1499, currency: 'usd', at: f.now() - 100 * DAY },
    oldproduction: { id: 'oldproduction', type: 'production', episodeId: 'episode1', minutes: 60, at: f.now() - 100 * DAY },
  } });
  return import('../../server/pilot/service.mjs').then(({ createPilotService }) => {
    const reloaded = createPilotService({ storage: f.storage, now: f.now });
    assert.equal(reloaded.metrics.aggregate().revenueCents, 1499);
    assert.equal(reloaded.metrics.aggregate().production[0].hours, 1);
    assert.equal(Object.keys(f.storage.readJson('pilot:metrics').events).length, 0);
  });
});
