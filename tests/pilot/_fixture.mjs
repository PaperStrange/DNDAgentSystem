import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { Storage } from '../../server/storage.mjs';
import { createPilotService } from '../../server/pilot/service.mjs';

export function database(t) {
  const directory = mkdtempSync(join(tmpdir(), 'dnd-pilot-'));
  const storage = new Storage(directory, { migrate: false });
  t.after(() => { storage.close(); rmSync(directory, { recursive: true, force: true }); });
  return storage;
}
export const stripeConfig = { enabled: true, secretKey: 'sk_test_fixture', priceId: 'price_campaign', webhookSecret: 'whsec_fixture', returnOrigin: 'https://game.example', amountCents: 1499, currency: 'usd' };
export function sign(event, now, secret = stripeConfig.webhookSecret) {
  const raw = Buffer.from(JSON.stringify(event));
  const timestamp = Math.floor(now / 1000);
  return { raw, signature: 't=' + timestamp + ',v1=' + createHmac('sha256', secret).update(timestamp + '.').update(raw).digest('hex') };
}
export function fixture(t, overrides = {}) {
  const storage = database(t);
  let time = 1800000000000;
  const requests = [], sessions = new Map(), disputes = new Map(), keys = new Map();
  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    let result;
    if (options.method === 'POST') {
      const form = new URLSearchParams(options.body);
      const key = options.headers['Idempotency-Key'];
      let id = keys.get(key);
      if (!id) { id = 'cs_test_' + (sessions.size + 1); keys.set(key, id); }
      result = { id, url: 'https://checkout.stripe.com/c/pay/' + id, expires_at: Math.floor(time / 1000) + 3600 };
      if (!sessions.has(id)) sessions.set(id, { ...result, status: 'open', mode: 'payment', payment_status: 'unpaid', currency: 'usd', amount_total: 1499,
        payment_intent: 'pi_' + id, client_reference_id: form.get('client_reference_id'),
        metadata: { order_id: form.get('metadata[order_id]'), product: form.get('metadata[product]') },
        line_items: { data: [{ quantity: 1, price: { id: form.get('line_items[0][price]') } }] } });
    } else {
      const path = new URL(url).pathname, id = path.split('/').at(-1); result = path.includes('/disputes/') ? disputes.get(id) : sessions.get(id);
    }
    return new Response(JSON.stringify(result), { status: result ? 200 : 404 });
  };
  const service = createPilotService({ storage, stripe: stripeConfig, fetchImpl, now: () => time,
    authorizeCampaign: (account, campaignId) => ['host', 'friend'].includes(account) && campaignId.startsWith('cmp_'), ...overrides });
  const webhook = (type, id, object) => { const signed = sign({ id, type, data: { object } }, time); return service.processWebhook(signed.raw, signed.signature); };
  return { service, storage, requests, sessions, disputes, fetchImpl, now: () => time, advance: ms => { time += ms; }, webhook,
    pay: async (sessionId, eventId = 'evt_paid') => { sessions.get(sessionId).payment_status = 'paid'; return webhook('checkout.session.completed', eventId, { id: sessionId }); } };
}
