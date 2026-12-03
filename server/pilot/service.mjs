import { createHash, randomUUID } from 'node:crypto';
import { PilotError, assert, dictionary, integer, validId, accountKey, jsonBody, readBody, sendJson } from './common.mjs';
import { normalizedStripeConfig, createStripeClient, verifyStripeSignature } from './stripe.mjs';
import { createPilotMetrics } from './metrics.mjs';
import { createUsageLedger } from './usage.mjs';
import { createPilotOperations } from './operations.mjs';

const PRODUCT = 'three-episode-campaign';
const hash = value => createHash('sha256').update(value).digest('hex');

export function pilotConfigFromEnv(env = process.env) {
  return { allowFree: env.DND_PILOT_FREE === '1', stripe: {
    enabled: env.DND_PAYMENTS_ENABLED === '1', secretKey: env.DND_STRIPE_SECRET_KEY,
    priceId: env.DND_STRIPE_PRICE_ID, webhookSecret: env.DND_STRIPE_WEBHOOK_SECRET,
    returnOrigin: env.DND_PUBLIC_ORIGIN, amountCents: Number(env.DND_CAMPAIGN_PRICE_CENTS || 1499), currency: env.DND_CAMPAIGN_CURRENCY || 'usd',
    allowHttpLocalhost: env.DND_STRIPE_ALLOW_LOCALHOST === '1',
  } };
}

export function createPilotService({ storage, stripe = {}, allowFree = false, fetchImpl = globalThis.fetch, now = Date.now,
  authorizeCampaign = () => false, authorizeCheckout = authorizeCampaign, resolveAccount = () => null, isAdmin = () => false, usageLimits = {}, metricsLimits = {}, onCampaignAccessChange = () => {} } = {}) {
  assert(storage, 'MISSING_STORAGE', 'Pilot services require durable storage.');
  const config = normalizedStripeConfig(stripe);
  const provider = createStripeClient(config, { fetchImpl });
  const metrics = createPilotMetrics(storage, { ...metricsLimits, now, authorizeCampaign, currency: /^[a-z]{3}$/.test(config.currency) ? config.currency : 'usd' });
  const usage = createUsageLedger(storage, { now, limits: usageLimits, authorizeCampaign,
    onCost: cost => metrics.recordCost({ ...cost, id: 'ai:' + hash(cost.id), category: 'ai' }) });
  const operations = createPilotOperations({ storage, metrics, usage, now });
  const offer = Object.freeze({ product: PRODUCT, episodes: 3, maxPlayers: 5, hostPays: true, invitedFriendsFree: true,
    amountCents: config.amountCents, currency: config.currency,
    priceDisplay: Number.isSafeInteger(config.amountCents) && /^[a-z]{3}$/.test(config.currency)
      ? new Intl.NumberFormat('en-US', { style: 'currency', currency: config.currency.toUpperCase() }).format(config.amountCents / 100) : null,
    service: 'One resumable hosted campaign run. Completed characters and chronicles remain accessible. AI usage is bounded.' });
  function load() {
    const state = storage.readJson('pilot:commerce', { schema: 1, orders: {}, requests: {}, sessions: {}, events: {}, entitlements: {}, campaigns: {}, refunds: {}, disputes: {} });
    assert(state?.schema === 1, 'UNSUPPORTED_COMMERCE_SCHEMA', 'Unsupported commerce ledger schema.', 503);
    for (const key of ['orders', 'requests', 'sessions', 'events', 'entitlements', 'campaigns', 'refunds', 'disputes']) state[key] = dictionary(state[key]);
    return state;
  }
  const save = state => storage.writeJson('pilot:commerce', state);
  const active = entitlement => entitlement && entitlement.status === 'paid';
  function getCampaignAccess(account, campaignId) {
    assert(accountKey(account) && validId(campaignId), 'INVALID_CAMPAIGN', 'An authenticated host and campaign identifier are required.');
    const state = load();
    const existing = state.entitlements[state.campaigns[campaignId]];
    const availableRuns = Object.values(state.entitlements).filter(entry => active(entry) && entry.account === account && !entry.campaignId).length;
    // Membership/host authorization happens in the campaign service. Entitlement
    // follows the campaign across host transfer; the original payer stays in audit.
    if (active(existing)) return { allowed: true, entitled: true, reason: 'paid-campaign', entitlementId: existing.id, purchaseAvailable: config.configured, availableRuns, offer };
    if (existing && !active(existing)) return { allowed: false, entitled: false, reason: existing.revocationReason || 'refunded', purchaseAvailable: false, availableRuns: 0, offer };
    if (allowFree) return { allowed: true, entitled: false, reason: 'pilot-free', purchaseAvailable: false, availableRuns, offer };
    return { allowed: false, entitled: false, reason: existing?.status === 'revoked' ? 'refunded' : config.configured ? 'payment-required' : 'purchase-unavailable',
      purchaseAvailable: config.configured, availableRuns, offer };
  }
  function claimCampaignEntitlement(account, campaignId) {
    return storage.transaction(() => {
      const access = getCampaignAccess(account, campaignId);
      if (access.allowed) return { ok: true, entitlementId: access.entitlementId || null, mode: access.reason };
      if (['refunded', 'disputed'].includes(access.reason)) return { ok: false, code: 'ENTITLEMENT_REVOKED', err: 'This campaign purchase is refunded or disputed. Contact support before continuing.' };
      const state = load();
      const entitlement = Object.values(state.entitlements).find(entry => active(entry) && entry.account === account && !entry.campaignId);
      if (!entitlement) return { ok: false, code: config.configured ? 'PAYMENT_REQUIRED' : 'PURCHASE_UNAVAILABLE', err: 'The host needs an unused campaign purchase before continuing beyond the free prologue.' };
      entitlement.campaignId = campaignId; entitlement.claimedAt = now(); state.campaigns[campaignId] = entitlement.id;
      save(state);
      return { ok: true, entitlementId: entitlement.id, mode: 'paid-campaign' };
    });
  }
  function getStatus(account, campaignId = null) {
    assert(accountKey(account), 'UNAUTHENTICATED', 'Sign in to view purchases.', 401);
    if (campaignId) assert(authorizeCampaign(account, campaignId), 'FORBIDDEN', 'Campaign membership is required.', 403);
    const state = load();
    return { configured: config.configured, freePilot: !!allowFree, offer, analyticsConsent: metrics.hasConsent(account),
      ...(campaignId ? { access: getCampaignAccess(account, campaignId) } : {}),
      purchases: Object.values(state.entitlements).filter(entry => entry.account === account).map(entry => ({ id: entry.id,
        status: entry.status, campaignId: entry.campaignId, paidAt: entry.paidAt, amountCents: entry.amountCents, currency: entry.currency })) };
  }
  async function checkout(account, requestId, { campaignId = null } = {}) {
    assert(accountKey(account), 'UNAUTHENTICATED', 'Sign in before purchasing.', 401);
    assert(config.configured && !allowFree, 'PURCHASE_UNAVAILABLE', allowFree ? 'Free invited-pilot mode does not accept payments.' : 'Purchases are not configured.', 503);
    assert(validId(requestId), 'INVALID_REQUEST_ID', 'A stable checkout request identifier is required.');
    if (campaignId !== null) assert(validId(campaignId) && authorizeCheckout(account, campaignId), 'FORBIDDEN', 'Only the active campaign host can purchase this campaign.', 403);
    const key = hash(account + '\0' + requestId);
    function createOrder(state, previous = null) {
      const recent = Object.values(state.orders).filter(value => value.account === account && now() - value.createdAt < 3600000);
      assert(recent.length < 5, 'CHECKOUT_RATE_LIMIT', 'Too many checkouts. Reuse a checkout or try again later.', 429);
      const created = { id: 'order_' + randomUUID(), account, createdAt: now(), status: 'pending', product: PRODUCT,
        priceId: config.priceId, amountCents: config.amountCents, currency: config.currency, campaignIdContext: campaignId,
        ...(previous ? { replacesOrderId: previous.id } : {}) };
      state.orders[created.id] = created; state.requests[key] = created.id; save(state); return created;
    }
    let order = storage.transaction(() => {
      const state = load();
      const existing = state.orders[state.requests[key]];
      if (existing) {
        assert((existing.campaignIdContext || null) === campaignId, 'REQUEST_ID_CONFLICT', 'Checkout request identifier was reused for another campaign.', 409);
        return existing;
      }
      return createOrder(state);
    });
    if (order.checkoutUrl && order.status !== 'paid' && order.expiresAt * 1000 <= now()) {
      // Check the canonical session before replacing an expired link. A payment
      // whose webhook is delayed must never prompt a second charge.
      const previous = await provider.retrieveCheckout(order.sessionId);
      assert(previous.id === order.sessionId, 'SESSION_CONFLICT', 'Checkout session does not match the order.', 409);
      assert(previous.payment_status !== 'paid', 'PAYMENT_PROCESSING', 'Payment is processing. Wait for purchase confirmation before retrying.', 409);
      assert(previous.status === 'expired', 'CHECKOUT_EXPIRING', 'The previous checkout is still open. Please retry after it expires.', 409);
      order = storage.transaction(() => {
        const state = load(); const current = state.orders[state.requests[key]];
        if (current.id !== order.id) return current;
        assert(current.status !== 'paid', 'PAYMENT_PROCESSING', 'Payment is processing. Refresh purchase status.', 409);
        current.status = 'expired';
        return createOrder(state, current);
      });
    }
    if (order.checkoutUrl) return { sessionId: order.sessionId, url: order.checkoutUrl, alreadyPaid: order.status === 'paid' };
    // Stripe retains idempotency keys for at least 24 hours. Beyond that window,
    // a lost creation response needs merchant reconciliation, not another charge.
    assert(now() - order.createdAt < 23 * 3600000, 'CHECKOUT_RECONCILIATION_REQUIRED', 'This checkout needs support reconciliation before retrying.', 409);
    const session = await provider.createCheckout(order.id, { campaignId, priceId: order.priceId });
    return storage.transaction(() => {
      const state = load(); const current = state.orders[order.id];
      assert(!current.sessionId || current.sessionId === session.id, 'SESSION_CONFLICT', 'Checkout session does not match the order.', 409);
      assert(!state.sessions[session.id] || state.sessions[session.id] === order.id, 'SESSION_CONFLICT', 'Checkout session already belongs to another order.', 409);
      current.sessionId = session.id; current.checkoutUrl = session.url; current.expiresAt = session.expiresAt;
      state.sessions[session.id] = order.id; save(state);
      return { sessionId: session.id, url: session.url, alreadyPaid: current.status === 'paid' };
    });
  }
  function reconcileEntitlement(state, entitlement, eventId) {
    const disputes = Object.values(state.disputes).filter(entry => entry.paymentIntent === entitlement.paymentIntent);
    const disputed = disputes.some(entry => !['won', 'warning_closed'].includes(entry.status));
    const lost = disputes.filter(entry => entry.status === 'lost').reduce((sum, entry) => sum + entry.amountCents, 0);
    entitlement.refundedCents = Math.min(entitlement.amountCents, state.refunds[entitlement.paymentIntent] || 0);
    const loss = Math.min(entitlement.amountCents, entitlement.refundedCents + lost);
    const delta = loss - (entitlement.accountedLossCents || 0);
    entitlement.accountedLossCents = loss;
    entitlement.status = entitlement.refundedCents >= entitlement.amountCents || disputed ? 'revoked' : 'paid';
    entitlement.revocationReason = disputed ? 'disputed' : entitlement.status === 'revoked' ? 'refunded' : null;
    if (delta) metrics.recordPurchase(entitlement.account, { id: 'adjustment:' + hash(eventId + ':' + entitlement.id),
      amountCents: Math.abs(delta), currency: entitlement.currency, refunded: delta > 0 });
  }
  async function applyWebhook(raw, signature) {
    assert(config.configured, 'PURCHASE_UNAVAILABLE', 'Payment webhooks are not enabled.', 503);
    verifyStripeSignature(raw, signature, config.webhookSecret, { now: now() });
    const event = jsonBody(raw);
    assert(validId(event.id) && typeof event.type === 'string', 'INVALID_EVENT', 'Invalid provider event.');
    const digest = hash(raw);
    const old = load().events[event.id];
    if (old) {
      assert(old.digest === digest, 'EVENT_CONFLICT', 'The event identifier was reused for different data.', 409);
      return { received: true, duplicate: true };
    }
    if (event.type === 'charge.refunded') {
      const charge = event.data?.object;
      assert(charge && integer(charge.amount_refunded) && typeof charge.payment_intent === 'string', 'INVALID_EVENT', 'Invalid refund event.');
      return storage.transaction(() => {
        const state = load();
        if (state.events[event.id]) {
          assert(state.events[event.id].digest === digest, 'EVENT_CONFLICT', 'Event payload conflict.', 409);
          return { received: true, duplicate: true };
        }
        // Stripe delivery is unordered. Retain refunds even when their checkout
        // fulfillment event has not arrived yet, so a refunded order cannot unlock.
        state.refunds[charge.payment_intent] = Math.max(state.refunds[charge.payment_intent] || 0, charge.amount_refunded);
        for (const entitlement of Object.values(state.entitlements)) {
          if (entitlement.paymentIntent !== charge.payment_intent) continue;
          reconcileEntitlement(state, entitlement, event.id);
        }
        state.events[event.id] = { digest, type: event.type, at: now() }; save(state);
        return { received: true };
      });
    }
    if (['charge.dispute.created', 'charge.dispute.updated', 'charge.dispute.closed', 'charge.dispute.funds_withdrawn', 'charge.dispute.funds_reinstated'].includes(event.type)) {
      const dispute = await provider.retrieveDispute(event.data?.object?.id);
      assert(dispute.id === event.data.object.id && typeof dispute.payment_intent === 'string' && integer(dispute.amount, 1) &&
        /^[a-z]{3}$/.test(dispute.currency) && ['warning_needs_response', 'warning_under_review', 'warning_closed', 'needs_response', 'under_review', 'won', 'lost'].includes(dispute.status),
        'INVALID_DISPUTE', 'Dispute does not contain verified payment evidence.');
      return storage.transaction(() => {
        const state = load();
        if (state.events[event.id]) {
          assert(state.events[event.id].digest === digest, 'EVENT_CONFLICT', 'Event payload conflict.', 409);
          return { received: true, duplicate: true };
        }
        const prior = state.disputes[dispute.id];
        // A terminal result cannot be overwritten by a delayed in-flight read.
        if (!(prior && ['won', 'lost', 'warning_closed'].includes(prior.status) && !['won', 'lost', 'warning_closed'].includes(dispute.status))) {
          state.disputes[dispute.id] = { paymentIntent: dispute.payment_intent, status: dispute.status, amountCents: dispute.amount, currency: dispute.currency, at: now() };
        }
        for (const entitlement of Object.values(state.entitlements)) if (entitlement.paymentIntent === dispute.payment_intent) {
          assert(dispute.currency === entitlement.currency, 'PAYMENT_MISMATCH', 'Dispute currency does not match the purchase.');
          reconcileEntitlement(state, entitlement, event.id);
        }
        state.events[event.id] = { digest, type: event.type, at: now() }; save(state);
        return { received: true };
      });
    }
    if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return { received: true, ignored: true };
    const eventSession = event.data?.object;
    assert(eventSession && /^cs_[\w]+$/.test(eventSession.id), 'INVALID_EVENT', 'Invalid checkout event.');
    // A signed completed event may represent a delayed, still-unpaid method.
    // Retrieve canonical line items before granting access; redirect pages and
    // client-supplied payment flags are never proof of payment.
    const session = await provider.retrieveCheckout(eventSession.id);
    if (session.payment_status !== 'paid') return { received: true, pendingPayment: true };
    const orderId = session.metadata?.order_id;
    const order = load().orders[orderId];
    assert(order && session.id === eventSession.id && session.mode === 'payment' && session.client_reference_id === orderId &&
      session.metadata?.product === PRODUCT, 'UNRECOGNIZED_PAYMENT', 'Payment does not match a campaign order.', 400);
    const line = session.line_items?.data;
    assert(Array.isArray(line) && line.length === 1 && session.line_items.has_more !== true && line[0].quantity === 1 && line[0].price?.id === order.priceId &&
      session.amount_total === order.amountCents && session.currency === order.currency && typeof session.payment_intent === 'string',
      'PAYMENT_MISMATCH', 'Payment price, amount or currency does not match the order.', 400);
    return storage.transaction(() => {
      const state = load();
      if (state.events[event.id]) {
        assert(state.events[event.id].digest === digest, 'EVENT_CONFLICT', 'Event payload conflict.', 409);
        return { received: true, duplicate: true };
      }
      const current = state.orders[orderId];
      assert(!current.sessionId || current.sessionId === session.id, 'SESSION_CONFLICT', 'Order already belongs to another checkout.', 409);
      assert(!state.sessions[session.id] || state.sessions[session.id] === orderId, 'SESSION_CONFLICT', 'Session already belongs to another order.', 409);
      const entitlementId = 'ent_' + orderId;
      if (!state.entitlements[entitlementId]) {
        state.entitlements[entitlementId] = { id: entitlementId, account: current.account, campaignId: null, status: 'paid', paidAt: now(), refundedCents: 0, accountedLossCents: 0,
          sessionId: session.id, paymentIntent: session.payment_intent, amountCents: order.amountCents, currency: order.currency, product: PRODUCT };
        metrics.recordPurchase(current.account, { id: 'purchase:' + session.id, amountCents: order.amountCents, currency: order.currency });
        reconcileEntitlement(state, state.entitlements[entitlementId], event.id);
      }
      current.status = 'paid'; current.sessionId = session.id; state.sessions[session.id] = orderId;
      state.events[event.id] = { digest, type: event.type, sessionId: session.id, at: now() }; save(state);
      return { received: true, fulfilled: true };
    });
  }
  async function processWebhook(raw, signature) {
    const before = load();
    const result = await applyWebhook(raw, signature);
    const after = load();
    for (const [campaignId, entitlementId] of Object.entries(after.campaigns)) {
      const prior = before.entitlements[before.campaigns[campaignId]];
      const current = after.entitlements[entitlementId];
      if (prior?.status !== current?.status || prior?.revocationReason !== current?.revocationReason) {
        // Notifications follow commit. A socket failure cannot undo a fulfilled
        // purchase or cause Stripe to retry a completed financial mutation.
        try { onCampaignAccessChange(campaignId); } catch { console.warn('[pilot] Access notification failed; authoritative access remains updated.'); }
      }
    }
    return result;
  }
  async function handleHttp(req, res) {
    const url = new URL(req.url, 'http://local');
    if (!url.pathname.startsWith('/api/pilot/')) return false;
    try {
      if (url.pathname === '/api/pilot/stripe-webhook' && req.method === 'POST') {
        const result = await processWebhook(await readBody(req), req.headers['stripe-signature']);
        sendJson(res, 200, result); return true;
      }
      if (url.pathname === '/api/pilot/metrics' && req.method === 'GET') {
        assert(await isAdmin(req), 'FORBIDDEN', 'Administrator authorization is required.', 403);
        const period = {};
        for (const key of ['from', 'to']) if (url.searchParams.has(key)) period[key] = Number(url.searchParams.get(key));
        sendJson(res, 200, metrics.aggregate(period)); return true;
      }
      if (url.pathname === '/api/pilot/operations' && req.method === 'POST') {
        assert(await isAdmin(req), 'FORBIDDEN', 'Administrator authorization is required.', 403);
        sendJson(res, 200, operations.execute(jsonBody(await readBody(req, 8192)))); return true;
      }
      if (url.pathname === '/api/pilot/usage-pending' && req.method === 'GET') {
        assert(await isAdmin(req), 'FORBIDDEN', 'Administrator authorization is required.', 403);
        sendJson(res, 200, operations.pendingUsage(url.searchParams.get('campaignId'))); return true;
      }
      const account = await resolveAccount(req);
      assert(accountKey(account), 'UNAUTHENTICATED', 'Sign in to use pilot services.', 401);
      if (url.pathname === '/api/pilot/status' && req.method === 'GET') {
        sendJson(res, 200, getStatus(account, url.searchParams.get('campaignId'))); return true;
      }
      if (url.pathname === '/api/pilot/checkout' && req.method === 'POST') {
        const body = jsonBody(await readBody(req, 4096));
        // No account, price, quantity or return URL is accepted from the body.
        assert(Object.keys(body).every(key => ['requestId', 'campaignId'].includes(key)), 'INVALID_CHECKOUT', 'Checkout accepts only a request identifier and optional campaign identifier.');
        assert(validId(body.campaignId), 'INVALID_CAMPAIGN', 'Select a campaign before purchasing.');
        sendJson(res, 200, await checkout(account, body.requestId, { campaignId: body.campaignId })); return true;
      }
      if (url.pathname === '/api/pilot/consent' && req.method === 'POST') {
        const body = jsonBody(await readBody(req, 4096));
        assert(Object.keys(body).length === 1 && Object.hasOwn(body, 'allowed'), 'INVALID_CONSENT', 'Consent accepts only an explicit allowed choice.');
        sendJson(res, 200, metrics.setConsent(account, body.allowed)); return true;
      }
      sendJson(res, 404, { code: 'NOT_FOUND', error: 'Pilot endpoint not found.' });
    } catch (error) {
      const known = error instanceof PilotError;
      sendJson(res, known ? error.status : 503, { code: known ? error.code : 'PILOT_UNAVAILABLE', error: known ? error.message : 'Pilot storage or service is unavailable. Please retry.' });
    }
    return true;
  }
  return { configured: config.configured, offer, getStatus, getCampaignAccess, claimCampaignEntitlement,
    authorizeCampaignAccess: (account, campaignId, { consume = false } = {}) => consume ? claimCampaignEntitlement(account, campaignId) : getCampaignAccess(account, campaignId),
    checkout, processWebhook, handleHttp, metrics, usage, operations };
}
