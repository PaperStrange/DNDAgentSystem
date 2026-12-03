import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { fixture, sign, stripeConfig, database } from './_fixture.mjs';
import { createPilotService } from '../../server/pilot/service.mjs';
import { verifyStripeSignature, normalizedStripeConfig } from '../../server/pilot/stripe.mjs';

test('purchases stay unavailable without explicit merchant setup; free pilot never fabricates a paid entitlement', async t => {
  let calls = 0;
  const storage = database(t);
  const service = createPilotService({ storage, fetchImpl: () => { calls++; } });
  await assert.rejects(service.checkout('host', 'buy1'), { code: 'PURCHASE_UNAVAILABLE' });
  assert.equal(service.getCampaignAccess('host', 'cmp_1').allowed, false);
  assert.equal(calls, 0);
  const free = createPilotService({ storage, allowFree: true });
  assert.deepEqual(free.claimCampaignEntitlement('host', 'cmp_1'), { ok: true, entitlementId: null, mode: 'pilot-free' });
  assert.equal(free.getStatus('host').purchases.length, 0);
  assert.equal(free.getStatus('host').freePilot, true);
});

test('checkout fixes merchant price/quantity and safe return origin; retries reuse one provider session', async t => {
  const f = fixture(t);
  const first = await f.service.checkout('host', 'buy1', { campaignId: 'cmp_1' });
  const retry = await f.service.checkout('host', 'buy1', { campaignId: 'cmp_1' });
  assert.equal(retry.sessionId, first.sessionId);
  assert.equal(f.requests.length, 1);
  const form = new URLSearchParams(f.requests[0].options.body);
  assert.equal(form.get('line_items[0][price]'), 'price_campaign');
  assert.equal(form.get('line_items[0][quantity]'), '1');
  const returnUrl = new URL(form.get('success_url'));
  assert.equal(returnUrl.origin, 'https://game.example');
  assert.equal(returnUrl.searchParams.get('campaign'), 'cmp_1');
  assert.equal(returnUrl.searchParams.get('purchase'), 'success');
  assert.equal(f.service.getStatus('host').purchases.length, 0, 'Checkout creation is not payment proof');
  await assert.rejects(f.service.checkout('host', 'buy1', { campaignId: 'cmp_2' }), { code: 'REQUEST_ID_CONFLICT' });
  assert.equal(normalizedStripeConfig({ ...stripeConfig, returnOrigin: 'https://game.example/evil' }).configured, false);
  assert.equal(normalizedStripeConfig({ ...stripeConfig, returnOrigin: 'http://game.example' }).configured, false);
});

test('raw webhook verification rejects tampering, expiry, future timestamps and missing signatures', () => {
  const now = 1800000000000;
  const signed = sign({ id: 'evt_1', type: 'test' }, now);
  assert.equal(verifyStripeSignature(signed.raw, signed.signature, stripeConfig.webhookSecret, { now }), true);
  assert.throws(() => verifyStripeSignature(Buffer.concat([signed.raw, Buffer.from(' ')]), signed.signature, stripeConfig.webhookSecret, { now }), { code: 'INVALID_SIGNATURE' });
  assert.throws(() => verifyStripeSignature(signed.raw, signed.signature, stripeConfig.webhookSecret, { now: now + 301000 }), { code: 'EXPIRED_SIGNATURE' });
  assert.throws(() => verifyStripeSignature(signed.raw, signed.signature, stripeConfig.webhookSecret, { now: now - 301000 }), { code: 'EXPIRED_SIGNATURE' });
  assert.throws(() => verifyStripeSignature(signed.raw, undefined, stripeConfig.webhookSecret, { now }), { code: 'INVALID_SIGNATURE' });
});

test('only verified paid matching line items fulfill once, bind one run and survive host transfer', async t => {
  const f = fixture(t);
  const checkout = await f.service.checkout('host', 'buy1');
  assert.equal((await f.webhook('checkout.session.completed', 'evt_unpaid', { id: checkout.sessionId })).pendingPayment, true);
  const session = f.sessions.get(checkout.sessionId);
  session.payment_status = 'paid'; session.line_items.data[0].price.id = 'price_wrong';
  await assert.rejects(f.webhook('checkout.session.completed', 'evt_wrong', { id: session.id }), { code: 'PAYMENT_MISMATCH' });
  session.line_items.data[0].price.id = 'price_campaign';
  await f.pay(session.id, 'evt_paid');
  assert.equal((await f.pay(session.id, 'evt_paid')).duplicate, true);
  await f.pay(session.id, 'evt_second_delivery');
  assert.equal(f.service.getStatus('host').purchases.length, 1);
  assert.equal(f.service.getStatus('friend').purchases.length, 0);
  assert.equal(f.service.claimCampaignEntitlement('friend', 'cmp_1').ok, false);
  const claimed = f.service.claimCampaignEntitlement('host', 'cmp_1');
  assert.equal(claimed.ok, true);
  assert.equal(f.service.claimCampaignEntitlement('host', 'cmp_1').entitlementId, claimed.entitlementId);
  assert.equal(f.service.getCampaignAccess('friend', 'cmp_1').allowed, true, 'Paid run follows campaign after authorized host transfer');
  assert.equal(f.service.claimCampaignEntitlement('host', 'cmp_2').ok, false, 'A second campaign needs another purchase');
  assert.equal(f.service.metrics.aggregate().revenueCents, 1499, 'Accounting is retained without optional analytics consent');
});

test('entitlement claim rolls back atomically with a failed campaign advance', async t => {
  const f = fixture(t);
  const checkout = await f.service.checkout('host', 'buy1'); await f.pay(checkout.sessionId);
  assert.throws(() => f.storage.transaction(() => {
    assert.equal(f.service.claimCampaignEntitlement('host', 'cmp_1').ok, true);
    throw new Error('Campaign save failed');
  }), /Campaign save failed/);
  assert.equal(f.service.getStatus('host').purchases[0].campaignId, null);
  assert.equal(f.service.claimCampaignEntitlement('host', 'cmp_2').ok, true);
});

test('full refunds revoke access, including refunds delivered before checkout completion', async t => {
  const f = fixture(t);
  const checkout = await f.service.checkout('host', 'buy1');
  const session = f.sessions.get(checkout.sessionId);
  await f.webhook('charge.refunded', 'evt_refund_first', { payment_intent: session.payment_intent, amount_refunded: 1499 });
  await f.pay(session.id);
  assert.equal(f.service.getStatus('host').purchases[0].status, 'revoked');
  assert.equal(f.service.claimCampaignEntitlement('host', 'cmp_1').ok, false);
  assert.equal(f.service.metrics.aggregate().revenueCents, 0);
});

test('HTTP routes use authenticated identity and protect aggregate metrics and return destinations', async t => {
  const f = fixture(t, { resolveAccount: req => req.headers.authorization === 'Bearer valid' ? 'host' : null, isAdmin: req => req.headers.authorization === 'Bearer admin' });
  async function request(url, method, body, authorization) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req, { url, method, headers: { authorization } });
    let status, result;
    const res = { writeHead(code) { status = code; }, end(text) { result = JSON.parse(text); } };
    assert.equal(await f.service.handleHttp(req, res), true); return { status, result };
  }
  assert.equal((await request('/api/pilot/checkout', 'POST', { requestId: 'r1' })).status, 401);
  assert.equal((await request('/api/pilot/checkout', 'POST', { requestId: 'r1', returnUrl: 'https://evil.example' }, 'Bearer valid')).status, 400);
  assert.equal((await request('/api/pilot/status?campaignId=unknown', 'GET', null, 'Bearer valid')).status, 403);
  assert.equal((await request('/api/pilot/metrics', 'GET', null, 'Bearer valid')).status, 403);
  const report = await request('/api/pilot/metrics', 'GET', null, 'Bearer admin');
  assert.equal(report.status, 200);
  assert.equal(report.result.gates.onboarding.status, 'insufficient-data');
  assert.equal((await request('/api/pilot/checkout', 'POST', { requestId: 'r1', campaignId: 'cmp_1' }, 'Bearer valid')).status, 200);
});

test('expired checkout retries atomically replace sessions, while paid sessions await fulfillment', async t => {
  const f = fixture(t);
  const old = await f.service.checkout('host', 'expiry', { campaignId: 'cmp_1' });
  f.advance(3600001); f.sessions.get(old.sessionId).status = 'expired';
  const [fresh, concurrent] = await Promise.all([
    f.service.checkout('host', 'expiry', { campaignId: 'cmp_1' }), f.service.checkout('host', 'expiry', { campaignId: 'cmp_1' }),
  ]);
  assert.notEqual(fresh.sessionId, old.sessionId);
  assert.equal(concurrent.sessionId, fresh.sessionId);
  assert.equal(Object.keys(f.storage.readJson('pilot:commerce').orders).length, 2);
  f.advance(3600001); f.sessions.get(fresh.sessionId).payment_status = 'paid';
  await assert.rejects(f.service.checkout('host', 'expiry', { campaignId: 'cmp_1' }), { code: 'PAYMENT_PROCESSING' });
  assert.equal(f.sessions.size, 2, 'Do not prompt a duplicate charge while its webhook is delayed');
});

test('a lost checkout response retries the stored price even after merchant configuration changes', async t => {
  const f = fixture(t);
  let lost = true;
  const original = createPilotService({ storage: f.storage, stripe: stripeConfig, now: f.now, fetchImpl: async (...args) => {
    const response = await f.fetchImpl(...args);
    if (lost) { lost = false; throw new Error('Response lost after Stripe created the session'); }
    return response;
  } });
  await assert.rejects(original.checkout('host', 'lost'), { code: 'PAYMENT_PROVIDER_UNAVAILABLE' });
  const repriced = createPilotService({ storage: f.storage, stripe: { ...stripeConfig, priceId: 'price_changed', amountCents: 2499 }, now: f.now, fetchImpl: f.fetchImpl });
  const retry = await repriced.checkout('host', 'lost');
  assert.equal(f.sessions.size, 1);
  assert.equal(new URLSearchParams(f.requests.at(-1).options.body).get('line_items[0][price]'), 'price_campaign');
  await f.pay(retry.sessionId);
  assert.equal(f.service.getStatus('host').purchases[0].amountCents, 1499);
});

test('concurrent fulfillment and a failed durable commit never double-grant or retain partial accounting', async t => {
  const f = fixture(t);
  const order = await f.service.checkout('host', 'concurrent');
  const originalWrite = f.storage.writeJson.bind(f.storage);
  let fail = true;
  f.storage.writeJson = (key, value) => {
    if (fail && key === 'pilot:commerce' && Object.keys(value.entitlements).length) { fail = false; throw new Error('disk full'); }
    return originalWrite(key, value);
  };
  await assert.rejects(f.pay(order.sessionId), /disk full/);
  assert.equal(f.service.getStatus('host').purchases.length, 0);
  assert.equal(f.service.metrics.aggregate().revenueCents, 0);
  const delivered = await Promise.all([f.pay(order.sessionId), f.pay(order.sessionId), f.pay(order.sessionId, 'evt_other')]);
  assert.ok(delivered.some(result => result.duplicate));
  assert.equal(f.service.getStatus('host').purchases.length, 1);
  assert.equal(f.service.metrics.aggregate().revenueCents, 1499);
});

test('disputes suspend access, canonical won results restore it, and lost/refunded charges are not counted twice', async t => {
  const f = fixture(t);
  const order = await f.service.checkout('host', 'dispute'); await f.pay(order.sessionId);
  f.service.claimCampaignEntitlement('host', 'cmp_1');
  const dispute = { id: 'dp_test', payment_intent: f.sessions.get(order.sessionId).payment_intent, amount: 1499, currency: 'usd', status: 'needs_response' };
  f.disputes.set(dispute.id, dispute);
  await f.webhook('charge.dispute.created', 'evt_dispute', { id: dispute.id });
  assert.equal(f.service.getCampaignAccess('host', 'cmp_1').reason, 'disputed');
  assert.equal(f.service.metrics.aggregate().unresolvedDisputes, 1);
  const free = createPilotService({ storage: f.storage, allowFree: true });
  assert.equal(free.getCampaignAccess('host', 'cmp_1').allowed, false, 'Free mode cannot bypass revocation');
  assert.equal(free.claimCampaignEntitlement('host', 'cmp_1').code, 'ENTITLEMENT_REVOKED');
  dispute.status = 'won';
  await f.webhook('charge.dispute.closed', 'evt_won', { id: dispute.id });
  await f.webhook('charge.dispute.created', 'evt_delayed', { id: dispute.id });
  assert.equal(f.service.getCampaignAccess('host', 'cmp_1').allowed, true);
  assert.equal(f.service.metrics.aggregate().unresolvedDisputes, 0);
  const lost = { ...dispute, id: 'dp_lost', status: 'lost' }; f.disputes.set(lost.id, lost);
  await f.webhook('charge.dispute.closed', 'evt_lost', { id: lost.id });
  assert.equal(f.service.getCampaignAccess('host', 'cmp_1').allowed, false);
  assert.equal(f.service.metrics.aggregate().revenueCents, 0);
  await f.webhook('charge.refunded', 'evt_refunded', { payment_intent: dispute.payment_intent, amount_refunded: 1499 });
  assert.equal(f.service.metrics.aggregate().revenueCents, 0);
});

test('a dispute delivered before fulfillment creates a blocked purchase rather than a usable run', async t => {
  const f = fixture(t);
  const order = await f.service.checkout('host', 'prior-dispute');
  const dispute = { id: 'dp_before', payment_intent: f.sessions.get(order.sessionId).payment_intent, amount: 1499, currency: 'usd', status: 'under_review' };
  f.disputes.set(dispute.id, dispute);
  await f.webhook('charge.dispute.created', 'evt_before', { id: dispute.id });
  await f.pay(order.sessionId);
  assert.equal(f.service.getStatus('host').purchases[0].status, 'revoked');
  assert.equal(f.service.getCampaignAccess('host', 'cmp_1').availableRuns, 0);
});

test('invalid merchant currency disables checkout without preventing the free prologue service from starting', t => {
  const service = createPilotService({ storage: database(t), stripe: { ...stripeConfig, currency: 'INVALID' } });
  assert.equal(service.configured, false);
  assert.equal(service.getCampaignAccess('host', 'cmp_1').reason, 'purchase-unavailable');
});
