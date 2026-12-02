# Lantern Road transport checkpoint

Work stopped at the user's checkpoint request. This is an unfinished product checkpoint, not a release or conformance claim.

## Implemented in this workstream

- `server/campaign/service.mjs`: independent SQLite campaign documents (`campaign:cmp_<uuid>`), private random invitation codes, account-owned stable members, two-to-five-player startup, Fighter/Rogue/Cleric presets, readiness, host transfer/kick, saved decisions/chronicles, private viewer snapshots, and completed/archive access. Engine state is separate from legacy character records.
- Each player chooses `en` or `zh-CN`; only the host changes narration language. Each remaining member confirms camp advancement. The host advances once; a paid run (or explicitly configured free pilot) is required beyond the prologue. Entitlement consumption and campaign advancement share the SQLite transaction.
- `server/protocol.mjs`: campaign command allowlist, mandatory version/request IDs, exact bounded envelope fields, UUID/invitation/locale/preset validation, and shared `validateCampaignAction` checks. Client-supplied outcomes such as damage and level are rejected.
- `server/index.mjs`: instantiates campaign engine/service, pilot services, and narrator; routes campaign commands through durable request receipts; sends personalized post-commit campaign snapshots/library summaries; returns a fresh snapshot on duplicate retries; uses current bearer-token ownership for pilot HTTP and a separate `DND_PILOT_ADMIN_TOKEN` for metrics.
- Default `/` and `/index.html` map to `campaign.html`. `/legacy.html` and legacy WebSocket commands require `DND_ENABLE_LEGACY=1`. HTTP path normalization precedes entry-point mapping. Default hello does not transmit legacy characters or the legacy dungeon lobby.
- Pilot lifecycle hooks record actual party/session/episode transitions with opt-in metrics. First-encounter assistance is explicitly unknown (`null`), not fabricated. Optional narrator scheduling happens after commit; interrupted usage recovery runs at startup.
- `public/js/net.mjs`: campaign/library callbacks with account and state-version checks. Earlier scoped credentials/storage and reconnect request replay remain in place.

## Command and callback contract

Commands: `campaign:create`, `join`, `list`, `open`, `chronicle`, `preset`, `ready`, `start`, `act`, `language`, `level-confirm`, `advance`, `leave`, `kick`.

All commands use `protocolVersion: 1` and a stable `requestId`; campaign-targeted commands include `campaignId`. `campaign:act` carries the shared validated `action` object. The service returns `{ok, campaignId, changed, view}` or `{ok:false, code, err, errorKey}`. Mutations acknowledge only after durable commit.

Transport emits `s:campaign {account,stateVersion,view}` and `s:campaign-library {account,stateVersion,view}`. Selecting/opening a campaign subscribes the connection to its detailed updates; `campaign:list` clears that selection. Other saved campaigns refresh the library instead of taking over the visible screen. Reconnect discovers the library; the client should reopen the previously displayed campaign or a `?campaign=` link.

Pilot endpoints are `/api/pilot/status`, `/checkout`, `/consent`, `/stripe-webhook`, and `/metrics`. Checkout takes `{campaignId,requestId}` and bearer authentication; merchant configuration and signed provider fulfillment remain necessary. No real payment was performed.

## Verified at checkpoint

Final short checks passed:

- Syntax: `server/index.mjs`, `server/protocol.mjs`, `server/campaign/service.mjs`, `public/js/net.mjs`.
- `node tests/campaign/service.test.mjs`: 7 passing SQLite orchestration tests, including entitlement/campaign rollback on an injected SQLite failure. These use a small injected engine fixture; they do not validate real encounter rules.
- `node tests/campaign/protocol.test.mjs`: 3 passing command/action validation tests.
- `node tests/reconstruction/client-identity.test.mjs`: 16 passing scoped identity and reconnect/protocol tests.

Earlier legacy durability tests passed real process SIGKILL recovery, private snapshots, command replay, concurrent ordering, and failed-save rollback. Those results predate the new campaign transport/default-route integration and must not be described as campaign end-to-end verification.

## Unfinished or unverified

- The planned real HTTP/WebSocket campaign integration test was **not created or run** before the checkpoint. New default routing, full engine startup via WebSocket, campaign restart/retry, active/removed membership delivery, pilot host authorization, and narrator lifecycle wiring still need an integrated test.
- No post-integration full unit suite, browser journey, paid checkout, or native build was run by this workstream. Other agents' independent results must be reported separately.
- Review subscriptions around reconnect, leave/kick, and library navigation with the final UI implementation.
- Existing legacy probes need the opt-in environment flag and explicit `/legacy.html` route; the parent agent was updating them.
- The added `s:campaign`/library account/version checks are syntax-checked but need dedicated callback regressions beyond the existing identity suite.
- Playtesting, actual purchase validation, production art acceptance, and the roadmap's human/commercial gates remain outstanding.

The parent agent owns checkpoint packaging and remote upload. No commit was made by this workstream.
