import { createHash, createHmac, randomBytes } from 'node:crypto';
import { assert, dictionary, integer, validId, accountKey } from './common.mjs';

const DAY = 86400000;
const GAME_EVENTS = new Set(['party_enrolled', 'session_started', 'first_encounter', 'episode_completed', 'offer_presented']);
const COSTS = new Set(['ai', 'hosting', 'payment_fees', 'support']);

export function createPilotMetrics(storage, { now = Date.now, authorizeCampaign = () => false, currency = 'usd', retentionDays = 90, maxEvents = 50000 } = {}) {
  assert(integer(retentionDays, 15, 365) && integer(maxEvents, 1, 50000), 'INVALID_RETENTION', 'Analytics retention must be 15–365 days with a bounded event capacity.');
  assert(/^[a-z]{3}$/.test(currency), 'INVALID_CURRENCY', 'A reporting currency is required.');
  function salt() {
    let value = storage.readJson('pilot:analytics-salt', null);
    if (!value) { value = randomBytes(32).toString('hex'); storage.writeJson('pilot:analytics-salt', value); }
    return value;
  }
  const pseudonym = account => createHmac('sha256', salt()).update(account).digest('hex');
  const load = () => {
    const data = storage.readJson('pilot:metrics', { schema: 1, consent: {}, events: {} });
    assert(data?.schema === 1, 'UNSUPPORTED_METRICS_SCHEMA', 'Unsupported pilot metrics schema.', 503);
    data.consent = dictionary(data.consent); data.events = dictionary(data.events); return data;
  };
  const loadAccounting = () => {
    const data = storage.readJson('pilot:accounting', { schema: 1, events: {} });
    assert(data?.schema === 1, 'UNSUPPORTED_ACCOUNTING_SCHEMA', 'Unsupported pilot accounting schema.', 503);
    data.events = dictionary(data.events); return data;
  };
  // Finance and production evidence must never be blocked by optional analytics
  // saturation or deleted by its retention policy. Migrate the checkpoint ledger.
  storage.transaction(() => {
    const data = load(), accounting = loadAccounting(); let moved = false;
    for (const [id, event] of Object.entries(data.events)) if (['purchase', 'refund', 'cost', 'production'].includes(event.type)) {
      accounting.events[id] ||= event; delete data.events[id]; moved = true;
    }
    if (moved) { storage.writeJson('pilot:metrics', data); storage.writeJson('pilot:accounting', accounting); }
  });
  function prune(data, accounting) {
    const cutoff = now() - retentionDays * DAY; let removed = 0, deidentified = 0;
    for (const [id, event] of Object.entries(data.events)) if (event.at < cutoff) { delete data.events[id]; removed++; }
    for (const event of Object.values(accounting.events)) if (event.at < cutoff && event.subject) { event.subject = null; deidentified++; }
    return { removed, deidentified, retentionDays };
  }
  function retain() {
    return storage.transaction(() => {
      const data = load(), accounting = loadAccounting(); const result = prune(data, accounting);
      storage.writeJson('pilot:metrics', data); storage.writeJson('pilot:accounting', accounting); return result;
    });
  }
  function setConsent(account, allowed) {
    assert(accountKey(account) && typeof allowed === 'boolean', 'INVALID_CONSENT', 'Consent requires an authenticated account and boolean choice.');
    return storage.transaction(() => {
      const data = load(); const accounting = loadAccounting(); const subject = pseudonym(account);
      data.consent[subject] = { allowed, updatedAt: now() };
      // Removing consent removes optional individual/cohort analytics. Legally
      // required purchase accounting remains in the separate commerce ledger.
      if (!allowed) {
        const affectedCampaigns = new Set(Object.values(data.events).filter(event => event.party?.includes(subject)).map(event => event.campaignId));
        for (const [id, event] of Object.entries(data.events)) if (event.subject === subject || event.party?.includes(subject) || affectedCampaigns.has(event.campaignId)) delete data.events[id];
        for (const event of Object.values(accounting.events)) if (event.subject === subject) event.subject = null;
        storage.writeJson('pilot:accounting', accounting);
      }
      storage.writeJson('pilot:metrics', data);
      return { allowed };
    });
  }
  function hasConsent(account) { return !!load().consent[pseudonym(account)]?.allowed; }
  function append(data, event, { required = false } = {}) {
    const previous = data.events[event.id];
    if (previous) {
      const { at: _before, evidenceRef: _oldRef, observedAt: _observed, ...before } = previous;
      const { at: _after, evidenceRef: _newRef, ...after } = event;
      if (before.type === 'first_encounter' && after.assisted === null && typeof before.assisted === 'boolean') after.assisted = before.assisted;
      assert(JSON.stringify(before) === JSON.stringify(after), 'METRIC_CONFLICT', 'The evidence identifier was reused for different facts.', 409);
      return { recorded: false, duplicate: true };
    }
    if (!required) {
      const accounting = loadAccounting(); const retained = prune(data, accounting);
      if (retained.deidentified) storage.writeJson('pilot:accounting', accounting);
      if (Object.keys(data.events).length >= maxEvents) {
        data.saturation = { dropped: (data.saturation?.dropped || 0) + 1, lastAt: now() };
        storage.writeJson('pilot:metrics', data);
        return { recorded: false, reason: 'analytics-capacity' };
      }
    }
    data.events[event.id] = event;
    storage.writeJson(required ? 'pilot:accounting' : 'pilot:metrics', data);
    return { recorded: true };
  }
  function recordEvent(account, event) {
    assert(accountKey(account) && event && validId(event.id) && GAME_EVENTS.has(event.type) && validId(event.campaignId), 'INVALID_METRIC', 'Invalid pilot event.');
    assert(authorizeCampaign(account, event.campaignId), 'FORBIDDEN', 'Campaign membership is required.', 403);
    return storage.transaction(() => {
      const data = load(); const subject = pseudonym(account);
      if (!data.consent[subject]?.allowed) return { recorded: false, reason: 'consent-required' };
      const result = { id: event.id, type: event.type, campaignId: event.campaignId, subject, at: now() };
      if (event.type === 'session_started' || event.type === 'party_enrolled') {
        assert(Array.isArray(event.memberAccounts) && event.memberAccounts.length >= 2 && event.memberAccounts.length <= 5 && event.memberAccounts.every(accountKey),
          'INVALID_PARTY', 'Pilot parties contain two to five authenticated members.');
        const party = [...new Set(event.memberAccounts.map(pseudonym))].sort();
        assert(party.length === event.memberAccounts.length && party.includes(subject), 'INVALID_PARTY', 'Party members must be distinct and include the recorder.');
        // Consent is required from every member before retaining a party identity.
        if (party.some(member => !data.consent[member]?.allowed)) return { recorded: false, reason: 'party-consent-required' };
        result.party = party;
      }
      if (event.type === 'first_encounter') {
        assert(event.assisted === null || typeof event.assisted === 'boolean', 'INVALID_METRIC', 'Encounter assistance must be explicitly true, false or unknown.');
        result.assisted = event.assisted;
      }
      if (event.type === 'episode_completed') {
        assert(integer(event.episodeIndex, 0, 3), 'INVALID_METRIC', 'Invalid episode index.');
        result.episodeIndex = event.episodeIndex;
      }
      if (event.type === 'offer_presented') {
        assert(event.qualified === true && event.finishedPack === true, 'INVALID_OFFER', 'Purchase validation requires a qualified organizer offered the finished pack.');
        result.qualified = true; result.finishedPack = true;
      }
      return append(data, result);
    });
  }
  function recordSession(account, campaignId, memberAccounts) {
    assert(accountKey(account) && validId(campaignId) && Array.isArray(memberAccounts) && memberAccounts.length <= 5 && memberAccounts.every(accountKey), 'INVALID_PARTY', 'Observed authenticated session members are required.');
    if (memberAccounts.length < 2) return { recorded: false, reason: 'party-not-present' };
    return storage.transaction(() => {
      const party = [...new Set(memberAccounts.map(pseudonym))].sort();
      const data = load();
      const previous = Object.values(data.events).filter(event => event.type === 'session_started' && event.campaignId === campaignId && JSON.stringify(event.party) === JSON.stringify(party)).sort((a, b) => b.at - a.at)[0];
      if (previous && now() - previous.at < DAY) return { recorded: false, reason: 'same-session' };
      const id = 'session:' + createHash('sha256').update(campaignId + ':' + party.join(':') + ':' + now()).digest('hex');
      return recordEvent(account, { id, type: 'session_started', campaignId, memberAccounts });
    });
  }
  function observeAssistance({ campaignId, assisted, evidenceRef }) {
    assert(validId(campaignId) && typeof assisted === 'boolean' && validId(evidenceRef), 'INVALID_OBSERVATION', 'An explicit assistance observation and evidence reference are required.');
    return storage.transaction(() => {
      const data = load();
      const event = Object.values(data.events).filter(event => event.type === 'first_encounter' && event.campaignId === campaignId).sort((a, b) => a.at - b.at)[0];
      assert(event, 'MISSING_OBSERVATION', 'No consented first encounter exists for this campaign.', 409);
      if (event.assisted !== null) {
        assert(event.assisted === assisted && event.evidenceRef === evidenceRef, 'OBSERVATION_CONFLICT', 'Assistance has already been observed. Do not overwrite evidence.', 409);
        return { recorded: false, duplicate: true };
      }
      event.assisted = assisted; event.evidenceRef = evidenceRef; event.observedAt = now();
      storage.writeJson('pilot:metrics', data); return { recorded: true };
    });
  }
  // Server/operator APIs only: no HTTP route accepts player-reported revenue,
  // successful purchases, production time or provider costs.
  function recordCost({ id, campaignId = null, category, amountCents, currency: costCurrency = currency }) {
    assert(validId(id) && COSTS.has(category) && integer(amountCents) && /^[a-z]{3}$/.test(costCurrency) && (campaignId === null || validId(campaignId)), 'INVALID_COST', 'Invalid measured cost.');
    return storage.transaction(() => append(loadAccounting(), { id, type: 'cost', campaignId, category, amountCents, currency: costCurrency, at: now() }, { required: true }));
  }
  function recordProduction({ id, episodeId, minutes }) {
    assert(validId(id) && validId(episodeId) && integer(minutes, 1, 24 * 60 * 365), 'INVALID_PRODUCTION', 'Record actual production minutes and episode identifier.');
    return storage.transaction(() => append(loadAccounting(), { id, type: 'production', episodeId, minutes, at: now() }, { required: true }));
  }
  function recordPurchase(account, { id, amountCents, refunded = false, currency: purchaseCurrency = currency }) {
    assert(accountKey(account) && validId(id) && integer(amountCents) && /^[a-z]{3}$/.test(purchaseCurrency), 'INVALID_PURCHASE', 'Invalid measured purchase.');
    return storage.transaction(() => {
      const data = load(); const subject = pseudonym(account);
      return append(loadAccounting(), { id, type: refunded ? 'refund' : 'purchase', subject: data.consent[subject]?.allowed ? subject : null, amountCents, currency: purchaseCurrency, at: now() }, { required: true });
    });
  }
  function aggregate({ from = 0, to = now() } = {}) {
    assert(integer(from) && integer(to) && from <= to, 'INVALID_PERIOD', 'Invalid reporting period.');
    retain();
    const analytics = load();
    const events = [...Object.values(analytics.events), ...Object.values(loadAccounting().events)].filter(event => event.at >= from && event.at <= to);
    const enrolled = new Map();
    for (const event of events.filter(event => event.type === 'party_enrolled').sort((a, b) => a.at - b.at)) {
      if (!enrolled.has(event.campaignId)) enrolled.set(event.campaignId, event);
    }
    const campaignIds = new Set(enrolled.keys());
    const firstEncounters = new Map();
    for (const event of events.filter(event => event.type === 'first_encounter' && campaignIds.has(event.campaignId)).sort((a, b) => a.at - b.at)) {
      if (!firstEncounters.has(event.campaignId)) firstEncounters.set(event.campaignId, event);
    }
    const encountered = new Set([...firstEncounters].filter(([, event]) => event.assisted === false).map(([id]) => id));
    const unknownAssistance = [...firstEncounters.values()].filter(event => event.assisted === null).length;
    const completed = new Set(events.filter(event => event.type === 'episode_completed' && event.episodeIndex === 1 && campaignIds.has(event.campaignId)).map(event => event.campaignId));
    const returned = new Set();
    for (const [campaignId, enrollment] of enrolled) {
      const starts = events.filter(event => event.type === 'session_started' && event.campaignId === campaignId && JSON.stringify(event.party) === JSON.stringify(enrollment.party)).sort((a, b) => a.at - b.at);
      if (starts.some(event => event.at - starts[0].at >= DAY && event.at - starts[0].at <= 14 * DAY)) returned.add(campaignId);
    }
    const offerTimes = new Map();
    for (const event of events.filter(event => event.type === 'offer_presented')) offerTimes.set(event.subject, Math.min(offerTimes.get(event.subject) ?? Infinity, event.at));
    const offers = new Set(offerTimes.keys());
    const buyerTotals = new Map();
    for (const event of events) if (offers.has(event.subject) && event.at >= offerTimes.get(event.subject) && ['purchase', 'refund'].includes(event.type)) {
      buyerTotals.set(event.subject, (buyerTotals.get(event.subject) || 0) + (event.type === 'purchase' ? event.amountCents : -event.amountCents));
    }
    const buyers = new Set([...buyerTotals].filter(([, total]) => total > 0).map(([subject]) => subject));
    const moneyEvents = events.filter(event => ['purchase', 'refund', 'cost'].includes(event.type));
    const excludedCurrencies = [...new Set(moneyEvents.filter(event => event.currency !== currency).map(event => event.currency))];
    const reportingMoney = moneyEvents.filter(event => event.currency === currency);
    const revenueCents = reportingMoney.reduce((sum, event) => sum + (event.type === 'purchase' ? event.amountCents : event.type === 'refund' ? -event.amountCents : 0), 0);
    const costs = Object.fromEntries([...COSTS].map(category => [category, reportingMoney.filter(event => event.type === 'cost' && event.category === category).reduce((sum, event) => sum + event.amountCents, 0)]));
    const recordedCategories = new Set(reportingMoney.filter(event => event.type === 'cost').map(event => event.category));
    const usageCampaigns = storage.readJson('pilot:usage-index', []);
    let uncertainUsage = 0;
    for (const campaignId of usageCampaigns) {
      const usage = storage.readJson('pilot:usage:' + campaignId, { requests: {} });
      uncertainUsage += Object.values(usage.requests).filter(entry => entry.createdAt >= from && entry.createdAt <= to &&
        (['reserved', 'uncertain'].includes(entry.status) || (entry.status === 'settled' && entry.actual.costCents === null))).length;
    }
    const commerce = storage.readJson('pilot:commerce', { disputes: {} });
    const unresolvedDisputes = Object.values(commerce.disputes || {}).filter(entry => !['won', 'lost', 'warning_closed'].includes(entry.status)).length;
    const completeCosts = unresolvedDisputes === 0 && excludedCurrencies.length === 0 && uncertainUsage === 0 && [...COSTS].every(category => recordedCategories.has(category));
    const analyticsFrom = Math.min(to, Math.max(from, now() - retentionDays * DAY));
    const saturated = analytics.saturation?.lastAt >= analyticsFrom && analytics.saturation.lastAt <= to;
    const rateGate = (numerator, target) => ({ numerator, denominator: enrolled.size, target, status: saturated ? 'insufficient-analytics-data' : enrolled.size < 10 ? 'insufficient-data' : numerator / enrolled.size >= target ? 'pass' : 'repair' });
    const variableCents = Object.values(costs).reduce((a, b) => a + b, 0);
    const costStatus = predicate => !completeCosts || revenueCents <= 0 ? 'insufficient-cost-data' : predicate ? 'pass' : 'repair';
    return { from, to, consentOnly: true, retentionDays, analyticsWindow: { from: analyticsFrom, to }, analyticsSaturation: analytics.saturation || null, parties: enrolled.size,
      gates: { onboarding: { ...rateGate(encountered.size, 0.8), unknownAssistance,
          ...(!saturated && enrolled.size >= 10 && encountered.size / enrolled.size < 0.8 && unknownAssistance > 0 ? { status: 'insufficient-observation' } : {}) },
        episodeCompletion: rateGate(completed.size, 0.7), samePartyReturn: rateGate(returned.size, 0.4),
        actualPurchases: { numerator: buyers.size, denominator: offers.size, targetPurchases: 5, targetOffers: 20, status: saturated ? 'insufficient-analytics-data' : unresolvedDisputes > 0 ? 'insufficient-commerce-data' : offers.size < 20 ? 'insufficient-data' : buyers.size >= 5 ? 'pass' : 'repair' },
        aiAndHostingCost: { ratio: revenueCents > 0 ? (costs.ai + costs.hosting) / revenueCents : null, targetBelow: 0.2, status: costStatus((costs.ai + costs.hosting) / revenueCents < 0.2) },
        contributionMargin: { ratio: revenueCents > 0 ? (revenueCents - variableCents) / revenueCents : null, targetAbove: 0.7, status: costStatus((revenueCents - variableCents) / revenueCents > 0.7) } },
      currency, excludedCurrencies, revenueCents, costsCents: costs, costsComplete: completeCosts, uncertainUsageRequests: uncertainUsage, unresolvedDisputes,
      production: Object.entries(events.filter(event => event.type === 'production').reduce((totals, event) => {
        totals[event.episodeId] = (totals[event.episodeId] || 0) + event.minutes; return totals;
      }, Object.create(null))).map(([episodeId, minutes]) => ({ episodeId, minutes, hours: minutes / 60 })) };
  }
  return { setConsent, hasConsent, recordEvent, recordSession, observeAssistance, recordCost, recordProduction, recordPurchase, retain, aggregate };
}
