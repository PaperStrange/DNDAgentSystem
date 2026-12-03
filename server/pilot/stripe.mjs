import { createHmac, timingSafeEqual } from 'node:crypto';
import { assert, fail } from './common.mjs';

export function verifyStripeSignature(raw, header, secret, { now = Date.now(), toleranceSeconds = 300 } = {}) {
  assert(Buffer.isBuffer(raw), 'INVALID_SIGNATURE', 'Webhook verification requires raw bytes.', 400);
  assert(typeof header === 'string' && typeof secret === 'string' && secret.length > 0, 'INVALID_SIGNATURE', 'Webhook signature is missing.', 400);
  const fields = header.split(',').map(part => part.trim().split('='));
  const timestamps = fields.filter(([key]) => key === 't').map(([, value]) => value);
  assert(timestamps.length === 1 && /^\d+$/.test(timestamps[0]), 'INVALID_SIGNATURE', 'Invalid webhook timestamp.', 400);
  const timestamp = Number(timestamps[0]);
  assert(Number.isSafeInteger(timestamp) && Math.abs(now / 1000 - timestamp) <= toleranceSeconds,
    'EXPIRED_SIGNATURE', 'Webhook timestamp is outside the accepted window.', 400);
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(raw).digest();
  const signatures = fields.filter(([key, value]) => key === 'v1' && /^[a-f0-9]{64}$/i.test(value)).map(([, value]) => Buffer.from(value, 'hex'));
  // Accept rotation signatures while comparing every candidate in constant time.
  let matched = false;
  for (const signature of signatures) matched = timingSafeEqual(expected, signature) || matched;
  assert(matched, 'INVALID_SIGNATURE', 'Webhook signature is invalid.', 400);
  return true;
}

export function normalizedStripeConfig(config = {}) {
  const result = { enabled: config.enabled === true, secretKey: config.secretKey || '', priceId: config.priceId || '',
    webhookSecret: config.webhookSecret || '', currency: config.currency || 'usd', amountCents: config.amountCents ?? 1499,
    returnOrigin: config.returnOrigin || '', allowHttpLocalhost: config.allowHttpLocalhost === true };
  if (!result.enabled) return { ...result, configured: false };
  let origin;
  try { origin = new URL(result.returnOrigin); } catch { return { ...result, configured: false }; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  const safeOrigin = origin.pathname === '/' && !origin.search && !origin.hash && !origin.username && !origin.password &&
    (origin.protocol === 'https:' || (result.allowHttpLocalhost && local && origin.protocol === 'http:'));
  return { ...result, returnOrigin: origin.origin, configured: !!(safeOrigin && /^sk_(test|live)_/.test(result.secretKey) &&
    /^price_[\w]+$/.test(result.priceId) && /^whsec_/.test(result.webhookSecret) && /^[a-z]{3}$/.test(result.currency) &&
    Number.isSafeInteger(result.amountCents) && result.amountCents > 0) };
}

export function createStripeClient(config, { fetchImpl = globalThis.fetch } = {}) {
  async function request(path, { method = 'GET', body, idempotencyKey } = {}) {
    assert(config.configured, 'PURCHASE_UNAVAILABLE', 'Purchases are not configured.', 503);
    let response;
    try {
      response = await fetchImpl('https://api.stripe.com/v1/' + path, {
        method, headers: { Authorization: 'Bearer ' + config.secretKey, 'Stripe-Version': '2024-06-20',
          ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
        body: body?.toString(), signal: AbortSignal.timeout(15000), redirect: 'error',
      });
    } catch { fail('PAYMENT_PROVIDER_UNAVAILABLE', 'The payment provider is unavailable. Please retry.', 502); }
    assert(response.ok, 'PAYMENT_PROVIDER_ERROR', 'The payment provider could not complete this request.', 502);
    let raw = '';
    if (response.body?.getReader) {
      const reader = response.body.getReader(); let bytes = 0; const chunks = [];
      try {
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          bytes += value.byteLength;
          if (bytes > 512 * 1024) { await reader.cancel(); fail('PAYMENT_PROVIDER_ERROR', 'Unexpected payment response.', 502); }
          chunks.push(Buffer.from(value));
        }
        raw = Buffer.concat(chunks).toString('utf8');
      } finally { reader.releaseLock(); }
    } else {
      raw = await response.text();
      assert(Buffer.byteLength(raw) <= 512 * 1024, 'PAYMENT_PROVIDER_ERROR', 'Unexpected payment response.', 502);
    }
    let data;
    try { data = JSON.parse(raw); } catch { fail('PAYMENT_PROVIDER_ERROR', 'Unexpected payment response.', 502); }
    return data;
  }
  return {
    async createCheckout(orderId, { campaignId = null, priceId = config.priceId } = {}) {
      assert(/^price_[\w]+$/.test(priceId), 'INVALID_PRICE', 'The stored order price is invalid.');
      const context = campaignId ? '&campaign=' + encodeURIComponent(campaignId) : '';
      const form = new URLSearchParams({ mode: 'payment', 'line_items[0][price]': priceId, 'line_items[0][quantity]': '1',
        client_reference_id: orderId, 'metadata[order_id]': orderId, 'metadata[product]': 'three-episode-campaign',
        success_url: config.returnOrigin + '/?purchase=success' + context + '&session_id={CHECKOUT_SESSION_ID}',
        cancel_url: config.returnOrigin + '/?purchase=cancelled' + context });
      const session = await request('checkout/sessions', { method: 'POST', body: form, idempotencyKey: 'dnd-checkout-' + orderId });
      let url;
      try { url = new URL(session.url); } catch { fail('PAYMENT_PROVIDER_ERROR', 'Checkout link is unavailable.', 502); }
      assert(typeof session.id === 'string' && /^cs_[\w]+$/.test(session.id) && url.protocol === 'https:' && url.hostname === 'checkout.stripe.com' && !url.username && !url.password,
        'PAYMENT_PROVIDER_ERROR', 'Unexpected checkout destination.', 502);
      assert(Number.isSafeInteger(session.expires_at) && session.expires_at > 0, 'PAYMENT_PROVIDER_ERROR', 'Checkout expiry is unavailable.', 502);
      return { id: session.id, url: url.href, expiresAt: session.expires_at };
    },
    async retrieveDispute(disputeId) {
      assert(typeof disputeId === 'string' && /^dp_[\w]+$/.test(disputeId), 'INVALID_DISPUTE', 'Invalid dispute identifier.');
      return request('disputes/' + encodeURIComponent(disputeId));
    },
    async retrieveCheckout(sessionId) {
      assert(typeof sessionId === 'string' && /^cs_[\w]+$/.test(sessionId), 'INVALID_SESSION', 'Invalid checkout session.');
      return request('checkout/sessions/' + encodeURIComponent(sessionId) + '?expand%5B%5D=line_items');
    },
  };
}
