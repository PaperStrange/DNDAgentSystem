// Test harness only: explicitly preloaded by the browser test child process.
// The production server has no fake-payment mode or configurable Stripe host.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';

export const fixtureEnvironment = {
  NODE_ENV: 'test', DND_PAYMENTS_ENABLED: '1', DND_PILOT_FREE: '0',
  DND_STRIPE_SECRET_KEY: 'sk_test_browser_fixture', DND_STRIPE_PRICE_ID: 'price_browser_fixture',
  DND_STRIPE_WEBHOOK_SECRET: 'whsec_browser_fixture', DND_CAMPAIGN_PRICE_CENTS: '1499',
  DND_CAMPAIGN_CURRENCY: 'usd', DND_STRIPE_ALLOW_LOCALHOST: '1',
};
export function signedFixtureEvent(event, now = Date.now()) {
  const raw = JSON.stringify(event), timestamp = Math.floor(now / 1000);
  return { raw, signature: `t=${timestamp},v1=${createHmac('sha256', fixtureEnvironment.DND_STRIPE_WEBHOOK_SECRET).update(timestamp + '.').update(raw).digest('hex')}` };
}
export function markFixturePaid(file, sessionId) {
  const state = JSON.parse(readFileSync(file, 'utf8'));
  if (!state.sessions[sessionId]) throw new Error('Unknown fixture checkout session');
  state.sessions[sessionId].payment_status = 'paid';
  state.sessions[sessionId].status = 'complete';
  writeFileSync(file, JSON.stringify(state), { mode: 0o600 });
  return signedFixtureEvent({ id: 'evt_browser_' + sessionId, type: 'checkout.session.completed', data: { object: { id: sessionId } } });
}
const file = process.env.DND_STRIPE_TEST_FIXTURE;
if (file) {
  if (process.env.NODE_ENV !== 'test' || process.env.DND_STRIPE_SECRET_KEY !== fixtureEnvironment.DND_STRIPE_SECRET_KEY) throw new Error('Stripe fixture requires explicit test credentials and NODE_ENV=test');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (!String(url).startsWith('https://api.stripe.com/v1/')) return originalFetch(url, options);
    let state;
    try { state = JSON.parse(readFileSync(file, 'utf8')); } catch { state = { sessions: {}, keys: {}, requests: [] }; }
    state.requests.push({ method: options.method || 'GET', url: String(url) });
    let result;
    if (options.method === 'POST' && new URL(url).pathname === '/v1/checkout/sessions') {
      const form = new URLSearchParams(options.body), key = options.headers['Idempotency-Key'];
      const id = state.keys[key] || ('cs_test_browser_' + (Object.keys(state.sessions).length + 1));
      state.keys[key] = id;
      state.sessions[id] ||= { id, url: 'https://checkout.stripe.com/c/pay/' + id, status: 'open', expires_at: Math.floor(Date.now() / 1000) + 3600,
        mode: 'payment', payment_status: 'unpaid', currency: 'usd', amount_total: 1499, payment_intent: 'pi_' + id,
        client_reference_id: form.get('client_reference_id'), metadata: { order_id: form.get('metadata[order_id]'), product: form.get('metadata[product]') },
        line_items: { data: [{ quantity: 1, price: { id: form.get('line_items[0][price]') } }] } };
      result = state.sessions[id];
    } else if ((options.method || 'GET') === 'GET') result = state.sessions[new URL(url).pathname.split('/').at(-1)];
    writeFileSync(file, JSON.stringify(state), { mode: 0o600 });
    return new Response(JSON.stringify(result || { error: 'Unknown fixture request' }), { status: result ? 200 : 400 });
  };
}
