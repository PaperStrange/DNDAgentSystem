# Lantern Road v2 transport verification

This supersedes the unverified transport items in the original checkpoint handoff. It describes automated local verification, not a production release or human playtest.

## Changes

- Default HTTP serves only campaign entry points, campaign modules/art, shared campaign contracts, scoped networking/storage, and the new PWA resources. Legacy HTML, modules, portraits, and icons require `DND_ENABLE_LEGACY=1`.
- Campaign gameplay and milestone commands recheck the current entitlement throughout every paid episode. Refunded/disputed purchases cannot continue gameplay or silently consume a spare purchase. Saved records and membership management remain available. Unused purchase counts are visible only to the host.
- Payment access changes invalidate pending narration and send fresh personalized campaign snapshots after commerce commit.
- Campaign creation honors optional `DND_SEED` for reproducible verification; without it, the engine retains its random seed.
- Authenticated offline identities are retained, preserving reconnect credentials and the actor key used by durable request receipts. Only disconnected guests are eligible for timed pruning.
- Actual online campaign parties call the pilot's consent-aware, durable 24-hour session deduplication helper on start/open/reconnect. Analytics retention runs during startup and hourly maintenance.
- The client rejects campaign/library packets belonging to another or unspecified account, rejects older snapshot versions, and clears queued commands when authentication expires or is replaced.

## Real HTTP/WebSocket verification

`node tests/campaign/transport.test.mjs` passes seven isolated tests, using random local ports, temporary SQLite databases, real child server processes, and the actual rules engine. The full file takes about 5–7 seconds locally.

1. Default and encoded entry-point routes, original campaign manifest, legacy opt-in, forbidden legacy static assets, guest handshake, and disabled legacy commands.
2. Pilot HTTP authentication, rotated bearer-token rejection, active membership, host-only checkout authorization, purchase metadata privacy, and administrator metrics authorization. Rejected checkout does not create an order or contact a payment provider.
3. Real prologue exploration, decisions, combat, and exit over WebSocket. Paid advancement rejects without an entitlement. A paid-ledger fixture then tests atomic entitlement consumption: an injected SQLite world-save failure produces no successful acknowledgement or chapter snapshot and consumes no purchase. Restart/retry succeeds. A correctly signed refund webhook immediately refreshes access and blocks both players' later gameplay while retaining the exact saved campaign.
4. Local mock narration provider lifecycle. Public prompts exclude private objectives, a slow provider does not block real movement, stale output is discarded, accepted narration changes only presentation fields, and SIGKILL recovery marks uncertain spend without replaying the provider request.
5. Concurrent real movement, distinct serial commit versions, strict action validation, stale state rejection, committed SQLite receipts, SIGKILL/restart, private goal equality, unchanged RNG/resources/HP/positions/chronicle, duplicate retries, conflicting request IDs, and password re-login preserving campaign identity.
6. Library versus detail subscriptions, another saved campaign not taking over the selected screen, live account switch, private membership, host transfer, kicks, rejected rejoin, and reconnect.
7. Injected campaign-document write failure: no successful acknowledgement or uncommitted broadcast, unchanged saved game, no consumed request ID, and successful retry after restart.

Supporting checks passed: campaign service 8 tests (SQLite orchestration, including all paid episode/refund boundaries), campaign protocol 3 tests, reconstruction protocol validation 4 tests, client identity 17 tests, and syntax checks on server transport/service/protocol and client networking. Legacy opt-in durability was also rechecked separately.

## Review and limits

Independent engine/rules review reproduced departed-character spatial blockers, unconscious-state persistence after advancement, stale pending movement causing overlapping actors, and a first-turn unconscious initiative skip rollback. The rules owner fixed all four and added focused regressions.

The paid ledger in the end-to-end refund test is an explicit local fixture; no real checkout or charge was performed. Narration tests use a local compatible mock provider. The transport journey completes the prologue; the separate browser/simulation workstream owns all four episodes and art/UI acceptance. Native builds, production merchant/provider configuration, human playtesting, and commercial acceptance are outside these test results.

No commit was created by the transport workstream; the parent agent owns packaging and remote publication.
