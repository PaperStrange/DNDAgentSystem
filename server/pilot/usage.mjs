import { assert, dictionary, integer, validId } from './common.mjs';

export function createUsageLedger(storage, { now = Date.now, limits = {}, authorizeCampaign = () => false, onCost = () => {} } = {}) {
  const policy = { maxRequests: 120, maxTokens: 100000, maxCostCents: 200, maxConcurrent: 2, reservationTtlMs: 120000, ...limits };
  for (const [key, value] of Object.entries(policy)) assert(integer(value), 'INVALID_QUOTA', 'Invalid quota: ' + key);
  const keyFor = campaignId => { assert(validId(campaignId), 'INVALID_CAMPAIGN', 'Invalid campaign identifier.'); return 'pilot:usage:' + campaignId; };
  const load = campaignId => {
    const data = storage.readJson(keyFor(campaignId), { schema: 1, requests: {} });
    data.requests = dictionary(data.requests);
    return data;
  };
  function total(data) {
    const values = Object.values(data.requests).filter(entry => entry.status !== 'cancelled');
    return { requests: values.length, tokens: values.reduce((sum, entry) => sum + (entry.actual?.tokens ?? entry.maxTokens), 0),
      costCents: values.reduce((sum, entry) => sum + (entry.actual?.costCents ?? entry.reconciledCostCents ?? entry.maxCostCents), 0),
      pending: values.filter(entry => entry.status === 'reserved').length,
      uncertain: values.filter(entry => entry.status === 'uncertain' || (entry.status === 'settled' && entry.actual.costCents === null)).length };
  }
  function expire(data) {
    for (const entry of Object.values(data.requests)) {
      if (entry.status === 'reserved' && now() - entry.createdAt > policy.reservationTtlMs) entry.status = 'uncertain';
    }
  }
  function reserve(campaignId, requestId, { maxTokens, maxCostCents, purpose = 'narration' } = {}) {
    assert(validId(requestId) && integer(maxTokens, 1) && integer(maxCostCents), 'INVALID_RESERVATION', 'A bounded request/token/cost reservation is required.');
    assert(['narration', 'dialogue', 'evaluation', 'art-reference'].includes(purpose), 'INVALID_RESERVATION', 'Unsupported AI request purpose.');
    return storage.transaction(() => {
      const data = load(campaignId); expire(data);
      const prior = data.requests[requestId];
      if (prior) {
        assert(prior.maxTokens === maxTokens && prior.maxCostCents === maxCostCents && prior.purpose === purpose,
          'REQUEST_ID_CONFLICT', 'The usage request identifier was reused for different work.', 409);
        storage.writeJson(keyFor(campaignId), data);
        return { ok: true, duplicate: true, status: prior.status, usage: total(data) };
      }
      const usage = total(data);
      const exceeded = usage.requests + 1 > policy.maxRequests || usage.tokens + maxTokens > policy.maxTokens ||
        usage.costCents + maxCostCents > policy.maxCostCents || usage.pending >= policy.maxConcurrent;
      if (exceeded) {
        storage.writeJson(keyFor(campaignId), data);
        return { ok: false, code: 'AI_QUOTA_EXHAUSTED', fallback: true, usage, limits: { ...policy } };
      }
      data.requests[requestId] = { status: 'reserved', maxTokens, maxCostCents, purpose, createdAt: now() };
      storage.writeJson(keyFor(campaignId), data);
      const campaigns = storage.readJson('pilot:usage-index', []);
      if (!campaigns.includes(campaignId)) storage.writeJson('pilot:usage-index', [...campaigns, campaignId]);
      return { ok: true, duplicate: false, status: 'reserved', usage: total(data) };
    });
  }
  function settle(campaignId, requestId, { inputTokens, outputTokens, costCents = null } = {}) {
    assert(integer(inputTokens) && integer(outputTokens) && (costCents === null || integer(costCents)), 'INVALID_USAGE', 'Provider usage must contain nonnegative integer totals.');
    const actual = { inputTokens, outputTokens, tokens: inputTokens + outputTokens, costCents };
    assert(integer(actual.tokens), 'INVALID_USAGE', 'Provider token total is invalid.');
    return storage.transaction(() => {
      const data = load(campaignId); const entry = data.requests[requestId];
      assert(entry && entry.status !== 'cancelled', 'UNKNOWN_RESERVATION', 'No active reservation exists for this result.', 409);
      if (entry.reconciledCostCents !== undefined) {
        assert(costCents === null || costCents === entry.reconciledCostCents, 'USAGE_CONFLICT', 'Provider cost conflicts with reconciled billing.', 409);
        actual.costCents = entry.reconciledCostCents;
      }
      if (entry.actual) {
        assert(JSON.stringify(entry.actual) === JSON.stringify(actual), 'USAGE_CONFLICT', 'Provider usage has already been settled with different totals.', 409);
        return { ok: true, duplicate: true, usage: total(data) };
      }
      entry.actual = actual; entry.status = 'settled'; entry.settledAt = now();
      entry.overrun = actual.tokens > entry.maxTokens || (actual.costCents !== null && actual.costCents > entry.maxCostCents);
      storage.writeJson(keyFor(campaignId), data);
      if (actual.costCents !== null) onCost({ id: 'ai:' + campaignId + ':' + requestId, campaignId, amountCents: actual.costCents });
      return { ok: true, duplicate: false, overrun: entry.overrun, usage: total(data) };
    });
  }
  function cancel(campaignId, requestId, { knownUnbilled = false } = {}) {
    return storage.transaction(() => {
      const data = load(campaignId); const entry = data.requests[requestId];
      assert(entry, 'UNKNOWN_RESERVATION', 'No reservation exists for this request.', 404);
      if (['settled', 'reconciled'].includes(entry.status)) return { ok: true, status: entry.status };
      if (entry.status !== 'cancelled') entry.status = knownUnbilled ? 'cancelled' : 'uncertain';
      storage.writeJson(keyFor(campaignId), data);
      return { ok: true, status: entry.status, usage: total(data) };
    });
  }
  function inspect(account, campaignId) {
    assert(authorizeCampaign(account, campaignId), 'FORBIDDEN', 'Campaign membership is required.', 403);
    const data = load(campaignId);
    return { usage: total(data), limits: { ...policy }, fallbackAvailable: true };
  }
  function reconcileCost(campaignId, requestId, costCents) {
    assert(integer(costCents), 'INVALID_USAGE', 'Actual cost must be an integer number of cents.');
    return storage.transaction(() => {
      const data = load(campaignId); expire(data); const entry = data.requests[requestId];
      assert(entry && ['settled', 'uncertain', 'reconciled'].includes(entry.status), 'UNKNOWN_RESERVATION', 'A finished or uncertain request is required.', 409);
      const priorCost = entry.actual?.costCents ?? entry.reconciledCostCents;
      if (priorCost !== undefined && priorCost !== null) {
        assert(priorCost === costCents, 'USAGE_CONFLICT', 'Actual cost has already been recorded.', 409);
        return { ok: true, duplicate: true };
      }
      if (entry.actual) entry.actual.costCents = costCents;
      else { entry.reconciledCostCents = costCents; entry.status = 'reconciled'; }
      entry.reconciledAt = now();
      entry.overrun = !!entry.overrun || costCents > entry.maxCostCents;
      storage.writeJson(keyFor(campaignId), data);
      onCost({ id: 'ai:' + campaignId + ':' + requestId, campaignId, amountCents: costCents });
      return { ok: true, duplicate: false };
    });
  }
  return { reserve, settle, cancel, inspect, reconcileCost };
}
