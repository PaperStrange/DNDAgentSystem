# Lantern Road pilot operations

This runbook operates the implemented software. It is not evidence that human playtests, real purchases, paid-launch prerequisites, pacing, production costs or the expansion gates have passed. The default product provides a free prologue; missing merchant configuration disables checkout. `DND_PILOT_FREE=1` is an explicitly free invited pilot, never a simulated purchase.

## Merchant setup and launch prerequisites

Use Node 22.13 or later, persistent `DND_DATA_DIR`, encrypted restricted backups, HTTPS, and a strong `DND_PILOT_ADMIN_TOKEN` delivered through deployment secrets. Keep the admin token out of browsers and participant accounts. Configure a merchant-owned **test-mode** Stripe account first:

```text
DND_PAYMENTS_ENABLED=1
DND_STRIPE_SECRET_KEY=sk_test_...
DND_STRIPE_PRICE_ID=price_...
DND_STRIPE_WEBHOOK_SECRET=whsec_...
DND_PUBLIC_ORIGIN=https://your-game.example
DND_CAMPAIGN_PRICE_CENTS=1499
DND_CAMPAIGN_CURRENCY=usd
DND_PILOT_FREE=0
```

The configured Price must be a fixed one-time amount and exact currency. The implementation intentionally rejects a different total, discounts, quantities, currencies and extra line items; do not enable automatic tax or promotion codes until their total/fulfillment contract is implemented and reviewed. Public return URLs use only the configured origin. HTTP localhost requires the explicit `DND_STRIPE_ALLOW_LOCALHOST=1` test setting.

Deliver the **unaltered raw body** and `Stripe-Signature` header to `POST /api/pilot/stripe-webhook`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`, `charge.dispute.funds_withdrawn`, and `charge.dispute.funds_reinstated`. Canonical Checkout and Dispute data are retrieved from Stripe before applying relevant evidence. Test retry/delayed delivery, refund and dispute restoration in the merchant test environment. This repository's automated tests mock providers; they do not replace merchant testing.

Before live credentials, the operator still must establish merchant identity, taxes, published price/refund/privacy/support terms, account-recovery procedures, backup restore drills and support contacts. Stripe refunds are initiated in the merchant's authenticated dashboard, then consumed by the signed webhook; this application does not manufacture refunds or grants. Keep webhook credentials and delivery enabled for existing purchases even when new checkout is disabled by free-pilot mode.

One purchase grants one resumable three-episode run, consumed atomically when its host advances beyond the free prologue. Up to five total players share the campaign; invited players do not pay. The entitlement follows that campaign through host transfer. Full refunds and unresolved/lost disputes suspend progression and optional AI use; completed records remain readable. Winning a dispute restores access if the purchase is otherwise valid. A revoked campaign cannot consume an unrelated spare purchase. Support must resolve the underlying merchant case or help the customer start a separately purchased campaign.

## Checkout retries and incident handling

A stable client request identifier produces one stored order and one Stripe idempotency key. Repeated requests reuse that checkout. Expired links are replaced only after Stripe confirms expiry and an unpaid status; already-paid sessions report `PAYMENT_PROCESSING` until their webhook arrives. A lost response retries the original order's saved Price even if current merchant pricing changed. An unknown creation result older than 23 hours reports `CHECKOUT_RECONCILIATION_REQUIRED`: find the order metadata in Stripe before retrying or supporting the customer. Do not delete ledger rows or create ad hoc entitlements to clear this condition.

Fulfillment, financial evidence and entitlement updates commit together. Failed storage writes return an error for provider retry and retain no partial grant. Duplicate event/session deliveries cannot grant twice. Pending disputes make cost/margin and purchase evidence incomplete; final losses and refunds reduce retained revenue without double counting the same charge. A dispute is an access/support event, not a reason to delete a customer's completed records.

## Consent and observed sessions

Accounts choose consent explicitly through the visible privacy control. `GET /api/pilot/status` returns `analyticsConsent`; `POST /api/pilot/consent` accepts only `{ "allowed": true }` or false with the account's current bearer token. No consent is inferred from sign-in, checkout or participation. Every member must opt in before a party identity is retained. Server milestones use authoritative game state. Return sessions require at least two authenticated members actually online together, the same original party, at least 24 hours after the earlier session, and within 14 days for the return gate. Refreshing the page does not count as a return.

The first combat encounter is recorded with unknown assistance. Software cannot know whether a developer helped a participant externally. An operator must attach an observed assistance decision before it can count as unassisted onboarding. A page view or checkout click does not count as an offer to a qualified organizer of a finished pack.

## Operator evidence workflow

The CLI talks to the running service over HTTPS (explicit localhost HTTP is accepted). It never edits the database directly:

```sh
# Set DND_PILOT_ADMIN_TOKEN securely in the operator process environment.
node tools/pilot-operations.mjs https://your-game.example metrics
node tools/pilot-operations.mjs https://your-game.example apply /secure/evidence/operation.json
node tools/pilot-operations.mjs https://your-game.example pending-usage CAMPAIGN_ID
```

The corresponding admin-only endpoints are `GET /api/pilot/metrics`, `POST /api/pilot/operations`, and `GET /api/pilot/usage-pending?campaignId=...`. All use `Authorization: Bearer <admin token>`. Ordinary player tokens cannot submit evidence or read aggregate reports. Metrics accepts optional `from`/`to` epoch milliseconds.

Prepare one JSON operation per independently supported observation or invoice item. Each `id` is a durable unique identifier. An exact retry is idempotent; reuse with different facts is rejected. `evidenceRef` is a short opaque identifier for a restricted operator record, not a participant's name, transcript, card number or free-form notes. Keep the underlying records in an access-controlled system; the application stores the reference, operation digest and outcome.

Examples below show **shapes only**. Replace every identifier and measured amount from actual records; do not submit examples to establish passing gates.

```json
{"id":"obs-unique","kind":"assistance","campaignId":"CAMPAIGN_ID","assisted":false,"evidenceRef":"observation-ref"}
{"id":"offer-unique","kind":"qualified-offer","account":"ORGANIZER_ACCOUNT","campaignId":"CAMPAIGN_ID","qualified":true,"finishedPack":true,"evidenceRef":"offer-ref"}
{"id":"invoice-line-unique","kind":"cost","category":"hosting","amountCents":123,"currency":"usd","evidenceRef":"invoice-line-ref"}
{"id":"time-entry-unique","kind":"production","episodeId":"episode1","minutes":123,"evidenceRef":"timesheet-ref"}
{"id":"ai-invoice-unique","kind":"reconcile-ai","campaignId":"CAMPAIGN_ID","requestId":"PROVIDER_REQUEST_ID","costCents":3,"evidenceRef":"provider-invoice-line-ref"}
{"id":"retention-run-unique","kind":"retention","evidenceRef":"maintenance-log-ref"}
```

Allowed cost categories are `ai`, `hosting`, `payment_fees` and `support`. Record all variable costs in the reporting period; a measured zero is legitimate only when documentation supports zero. Foreign-currency costs are listed separately and make the USD margin incomplete until an explicit reviewed conversion workflow is implemented. AI requests already reconciled through `reconcile-ai` must not also be submitted as duplicate generic AI invoice costs. Allocate invoice cents consistently across requests and retain the allocation evidence. Production time records actual authoring/review/art/integration work; it is not synthesized from code size or elapsed agent time.

The bounded AI ledger reserves request/token/cost budgets before network work. Provider token counts are measured when available, but they are not invoices. Timeout/crash/cancellation after dispatch conservatively retains potentially billed usage. Use `pending-usage` to find unresolved requests and reconcile actual cents from provider evidence. An invoice can establish actual money while token counts remain unknown; quota retains conservative reserved tokens. Do not mark unknown requests free simply because no narration appeared. A queued request cancelled before dispatch is the only automatic release of a known-unbilled reservation.

Reports calculate the plan gates from stored evidence: 8/10 parties reach the first encounter unassisted; 7/10 complete the first paid episode; 4/10 return as the same party within 14 days; 5 retained purchases from 20 qualified organizers; AI plus hosting below 20% of revenue; contribution margin above 70%. Missing observations, insufficient samples, incomplete costs, disputed payments and analytics saturation explicitly prevent favorable claims. Production hours are reported, not invented. The operator must document an expand/repair/stop decision and its external evidence.

## Privacy, retention and capacity

Optional analytics stores salted account pseudonyms and the minimum campaign/party/milestone facts. It contains no chat text, private goals, passwords or payment-card details. Withdrawal removes the account's optional events and all cohort-linked milestones for a party containing that account; optional payment attribution is cleared. It does not delete operational campaign saves or legally required merchant/order records.

Optional events expire after 90 days. Reports expose `analyticsWindow` separately from the requested financial period so older retained accounting is never mistaken for equally old cohort coverage. Financial records remain in a separate `pilot:accounting` ledger, with optional subject associations cleared after 90 days. Order/session/event/entitlement/refund/dispute deduplication remains in `pilot:commerce`, separate from optional analytics; deleting these records could allow duplicate fulfillment or break merchant obligations. Financial and usage evidence must be retained according to the operator's applicable accounting, dispute and legal requirements, then handled through an approved backup-aware erasure policy. This software does not claim to select a legal retention period for the merchant or implement full account erasure.

Retention runs on optional analytics writes/report reads, at server startup and during periodic server maintenance. The explicit `retention` operation also performs it. Optional observational operation references are removed after 90 days during operator maintenance. At 50,000 retained optional events, new optional events are declined with saturation reported; gameplay and valid payment fulfillment continue. Affected gates show insufficient analytics evidence. Required money/production records do not share that optional capacity ceiling. Monitor capacity and storage/backups; this is a bounded pilot service, not a high-volume financial warehouse.

## Verification and remaining real gates

`node --test tests/pilot/*.test.mjs tests/reconstruction/llm-bounds.test.mjs` uses real isolated SQLite and mocked providers. `tests/pilot/stripe-preload.mjs` is an explicit test-only Node preload used by the browser payment journey, guarded by test credentials and `NODE_ENV=test`; production code always calls the fixed Stripe host and has no fake-success endpoint. Browser tests drive actual checkout, signed webhook fulfillment and campaign access; they are not real purchases.

Still external: merchant test/live setup, tax/legal/support review, account recovery operations, backup recovery validation, human SRD/tabletop review, art production benchmark, observed two-to-five-player sessions, verified 45–60-minute pacing, real organizer offers/purchases, invoices and measured production labor. Keep those gates pending until the corresponding records exist.
