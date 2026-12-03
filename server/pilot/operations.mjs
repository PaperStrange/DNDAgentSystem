import { createHash } from 'node:crypto';
import { assert, validId, dictionary } from './common.mjs';

// This API is for an authenticated operator, never player-reported outcomes.
// Evidence lives in the operator's access-controlled records; store references,
// not transcripts, card data, account names or free-form participant details.
export function createPilotOperations({ storage, metrics, usage, now = Date.now }) {
  const fields = {
    assistance: ['campaignId', 'assisted'],
    'qualified-offer': ['account', 'campaignId', 'qualified', 'finishedPack'],
    cost: ['campaignId', 'category', 'amountCents', 'currency'],
    production: ['episodeId', 'minutes'],
    'reconcile-ai': ['campaignId', 'requestId', 'costCents'],
    retention: [],
  };
  function execute(input) {
    assert(input && typeof input === 'object' && !Array.isArray(input) && validId(input.id) && validId(input.evidenceRef) && Object.hasOwn(fields, input.kind),
      'INVALID_OPERATION', 'An operation identifier, supported kind and evidence reference are required.');
    assert(Object.keys(input).every(key => ['id', 'kind', 'evidenceRef', ...fields[input.kind]].includes(key)), 'INVALID_OPERATION', 'Unexpected evidence fields.');
    const digest = createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b))))).digest('hex');
    return storage.transaction(() => {
      const audit = storage.readJson('pilot:operations', { schema: 1, entries: {} }); audit.entries = dictionary(audit.entries);
      const prior = audit.entries[input.id];
      if (prior) {
        assert(prior.digest === digest, 'OPERATION_CONFLICT', 'The operation identifier was reused for different evidence.', 409);
        return { ...prior.result, duplicate: true };
      }
      let result;
      switch (input.kind) {
        case 'assistance': result = metrics.observeAssistance(input); break;
        case 'qualified-offer': result = metrics.recordEvent(input.account, { ...input, type: 'offer_presented' }); break;
        case 'cost': result = metrics.recordCost(input); break;
        case 'production': result = metrics.recordProduction(input); break;
        case 'reconcile-ai': result = usage.reconcileCost(input.campaignId, input.requestId, input.costCents); break;
        case 'retention': result = metrics.retain(); break;
      }
      // A consent/capacity refusal is not completed evidence. It can be retried
      // after participants opt in, without inventing an earlier observation.
      if (result?.recorded === false && !result.duplicate) return result;
      audit.entries[input.id] = { kind: input.kind, evidenceRef: input.evidenceRef, digest, at: now(), result };
      // Optional observational audit references share the 90-day lifecycle;
      // accounting/production/reconciliation evidence remains available.
      for (const [id, entry] of Object.entries(audit.entries)) if (['assistance', 'qualified-offer', 'retention'].includes(entry.kind) && now() - entry.at > 90 * 86400000) delete audit.entries[id];
      storage.writeJson('pilot:operations', audit);
      return result;
    });
  }
  function pendingUsage(campaignId) {
    assert(validId(campaignId), 'INVALID_CAMPAIGN', 'A campaign identifier is required.');
    const ledger = storage.readJson('pilot:usage:' + campaignId, { requests: {} });
    return { campaignId, requests: Object.entries(ledger.requests).filter(([, entry]) => ['uncertain', 'reserved'].includes(entry.status) || (entry.actual && entry.actual.costCents === null))
      .map(([requestId, entry]) => ({ requestId, status: entry.status, createdAt: entry.createdAt, purpose: entry.purpose,
        measuredTokens: entry.actual?.tokens ?? null, reservedCostCents: entry.maxCostCents, actualCostCents: entry.actual?.costCents ?? entry.reconciledCostCents ?? null })) };
  }
  return { execute, pendingUsage };
}
