# Lantern Road — pilot and narration checkpoint

Checkpoint date: 2026-12-02. Implementation stopped on the user's request to checkpoint and back up the unfinished new product. This is a software checkpoint, not a paid-launch approval or evidence of product demand.

## Saved implementation

- `server/pilot/service.mjs`: optional host checkout, account purchase status, campaign entitlement claiming, raw webhook processing and HTTP routing. Entitlement claim uses the same synchronous SQLite transaction as campaign advancement. One purchase unlocks one resumable campaign; the entitlement remains with that campaign after authorized host transfer. Invited members do not purchase access.
- `server/pilot/stripe.mjs`: Stripe Checkout adapter with a fixed server-configured price and return origin; raw-byte HMAC signature verification with timestamp tolerance and constant-time signature comparisons. Fulfillment retrieves canonical Checkout line items and verifies paid status, price, quantity, total and currency. Event/session/order deduplication prevents duplicate grants. Full refunds revoke access, including refund events delivered before completion.
- `server/pilot/usage.mjs`: durable per-campaign request/token/cost reservations, bounded concurrency, idempotent settlement, conservative unknown-charge handling and actual-cost reconciliation. A timeout/crash never silently refunds potentially billed work.
- `server/pilot/metrics.mjs`: opt-in pseudonymous party analytics, server-only milestone recording, real payment/refund accounting, measured cost and production-time APIs, and aggregate plan gates. Missing samples, unknown assistance and incomplete costs remain explicitly unknown. Currency totals are not mixed.
- `server/campaign/narration.mjs`: optional bounded narration over public authored facts. Existing bilingual engine chronicle entries remain the fallback, so offline mode adds no duplicate paragraphs and reserves no paid usage. Provider I/O occurs outside durable mutations. Stale/cancelled results cannot change campaign state; matching results append presentation only. Quotas are settled or retained as uncertain even when narration is discarded. Restart recovery never automatically replays a paid request.
- `server/llm.mjs`: optional `includeUsage: true` returns measured provider input/output token counts. Existing callers retain the previous `{text}` response shape.
- `tests/pilot/`: mocked Stripe, real isolated SQLite, quota, metrics, narration and HTTP contract regressions.

## Integration observed at checkpoint

`server/index.mjs` now imports and constructs pilot/narrator services, resolves account bearer tokens through the existing session registry, gates checkout to the active campaign host, protects aggregate metrics using `DND_PILOT_ADMIN_TOKEN`, routes `/api/pilot/*`, and invokes narrator recovery after runtime restore. Campaign milestone hooks record enrollment/start, first encounter with `assisted: null`, and episode completion. Narration scheduling runs through post-commit `runtime.emit`, and provider completion broadcasts the campaign.

`public/js/campaign/app.mjs` contains an explicit-click checkout button, account bearer authentication, a stable request ID per campaign and purchase-return status refresh. A redirect is never considered proof of payment.

The integration agent owns `server/index.mjs`, `server/campaign/service.mjs` and their transport tests; this checkpoint does not claim those newest edits passed an integrated browser/server test.

## Verification actually completed

Last focused command:

```sh
node --test tests/pilot/*.test.mjs tests/reconstruction/llm-bounds.test.mjs
```

Result: **31 tests passed**, with mocked providers and isolated SQLite databases. Coverage includes disabled payments/free pilot, fixed checkout destinations, signature tampering/expiry, paid-price mismatch, duplicate fulfillment, one-run claim/host transfer, atomic claim rollback, refund-before-completion, authenticated/admin HTTP boundaries, quota exhaustion/overruns/unknown billing, consent withdrawal, aggregate gates, offline fallback, provider execution outside SQLite transactions, stale result rejection, cancellation, and restart recovery.

No live Stripe checkout, real purchase, live model inference or real-party playtest was executed. Local runtime is Node 24.22.3; Node 22 compatibility still needs CI validation. Full integrated tests must be rerun after the final checkpoint is restored.

## Resume work and known gaps

1. Run the complete unit/type/content/transport suites and both browser smoke tools on the final saved source. Review newest index/service hooks for transaction ordering and post-commit delivery.
2. Add the visible analytics opt-in control. The consent endpoint exists, but no consent UI was found at checkpoint; optional analytics therefore remains empty by default. Do not enable it silently.
3. Add actual return-session hooks: the observed index hook records `session_started` only at campaign start. A same-party return metric needs actual later sessions. Keep the 24-hour minimum and 14-day window explicit.
4. Add an operator workflow for observed first-encounter assistance, qualified organizer offers, production minutes, hosting/payment/support costs, and invoice reconciliation. These server APIs exist, but there is no completed operator interface or CLI. `assisted: null` deliberately does not count as unassisted onboarding. A page visit is not a qualified offer of a finished paid pack.
5. Check that `CampaignService._access()` forwards `availableRuns` so a host with an unused purchase sees “use purchase” instead of another checkout. The UI expects it. Verify every post-prologue advancement checks a valid campaign entitlement, including refunded purchases.
6. Harden remaining commerce edges before enabling real payments: exercise concurrent/retried webhook delivery and storage failure; review expired checkout sessions and checkout retries after changing configured price; complete dispute/chargeback handling and administrative refund operations. Current refund handling covers `charge.refunded`, not disputes.
7. Review privacy retention/deletion and the 50,000-event pilot analytics cap. Finish the deployment runbook, actual account recovery/support, tax/refund/merchant policies, and public terms before a paid pilot.
8. Meter real model cost only from documented billing evidence. Default provider usage returns tokens, not actual invoiced money; cost remains unknown and blocks favorable margin claims until reconciled. Reservation budgets are conservative ceilings, not fabricated charges.
9. Validate merchant configuration, exact Stripe Price currency/amount, fixed return origin, raw-body webhook delivery, and test-mode webhook retries in a merchant-controlled test environment. The current strict price-total check assumes a fixed total; tax/promotion behavior must be explicitly designed and tested.
10. External roadmap gates remain outstanding: tabletop reviewers, guided sessions, art production benchmark, observed party playtests, verified 45–60-minute pacing, actual sales, actual cost measurements and a documented expand/repair/stop decision.

## Configuration and API contract

Payments require all of:

- `DND_PAYMENTS_ENABLED=1`
- `DND_STRIPE_SECRET_KEY` (`sk_test_...` for merchant testing; live credentials only when launch is ready)
- `DND_STRIPE_PRICE_ID`
- `DND_STRIPE_WEBHOOK_SECRET`
- `DND_PUBLIC_ORIGIN` (HTTPS origin only; no path, query, credentials or fragment)
- `DND_CAMPAIGN_PRICE_CENTS` (default `1499`) and `DND_CAMPAIGN_CURRENCY` (default `usd`) matching the exact Stripe Price

`DND_STRIPE_ALLOW_LOCALHOST=1` permits HTTP localhost for explicit local merchant testing. `DND_PILOT_FREE=1` is disclosed free invited-pilot mode; it permits progression without creating a paid entitlement and disables checkout. Missing merchant setup leaves the free prologue available and paid purchases unavailable.

HTTP routes:

- `POST /api/pilot/checkout`: authenticated host; body `{requestId, campaignId}`. Returns `{sessionId, url, alreadyPaid}`. No client price/account/return URL is accepted.
- `GET /api/pilot/status?campaignId=...`: authenticated member purchase/access status.
- `POST /api/pilot/consent`: authenticated account; body `{allowed: boolean}`.
- `POST /api/pilot/stripe-webhook`: signed raw provider body, no account bearer token.
- `GET /api/pilot/metrics`: admin bearer token only; optional `from`/`to` epoch milliseconds.

Internal contracts:

```js
pilot.getCampaignAccess(hostAccount, campaignId)
pilot.claimCampaignEntitlement(hostAccount, campaignId) // synchronous; inside advancement transaction
pilot.metrics.recordEvent(account, event) // server-owned facts, opt-in analytics
pilot.metrics.recordCost({id, category, amountCents, currency, campaignId})
pilot.metrics.recordProduction({id, episodeId, minutes})
pilot.usage.reserve(campaignId, requestId, {maxTokens, maxCostCents, purpose})
pilot.usage.settle(campaignId, requestId, {inputTokens, outputTokens, costCents})
pilot.usage.cancel(campaignId, requestId, {knownUnbilled: false})
pilot.usage.reconcileCost(campaignId, requestId, actualCents)
narrator.schedule({campaignId, version, episodeIndex, kind}) // after commit only
narrator.invalidate(campaignId, {version, episodeIndex})
await narrator.recoverPending() // once on startup
```

Narration kinds are `episode-start`, `encounter-start`, and `episode-complete`. Existing authored fallback logs remain authoritative presentation when provider work is unavailable or rejected. Membership and host authorization belong in the campaign service; do not expose entitlement-claim or arbitrary metrics/usage mutation methods directly to clients.
