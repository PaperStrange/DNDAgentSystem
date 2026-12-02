# The Lantern Road — unfinished implementation checkpoint

Implementation paused at the user's request to preserve context and back up unfinished work in a **new draft pull request**. The phrase “new product” was corrected by the user to “new PR”: do not create a separate repository. Continue on `codex/lantern-road-checkpoint` in `PaperStrange/DNDAgentSystem`.

The active objective remains the full [reconstruction roadmap](../plans/reconstruction-plan.md). **Art design carries the same weight as the game's core systems.** Do not reduce the next phase to mechanics or treat asset-file existence as visual acceptance. This checkpoint is not a release, a completed roadmap, certified rules conformance, or an operational paid pilot.

## Preserved baseline and direction

- Previous committed foundation: `7e27dfbe4b605d6136650241cee3db591367a29b`; plan commit: `a805c24`. `main` was `806bb1c` when this checkpoint branch was created. A PR against `main` includes those prerequisite commits.
- Node ES modules, Canvas and semantic HTML, single-server SQLite, authoritative deterministic rules, asynchronous presentation-only AI. Node >=22.13 is required; this session used Node 24.22.3.
- New original campaign: **The Lantern Road / 灯火之路**, a free ferry prologue followed by the walking raft orchard, rain clockhouse, and mountain sky-seed vigil at levels 1–3. Private parties of 2–5, Fighter/Rogue/Cleric Human presets, Champion/Thief/Life Domain subclasses.
- Separate revised-rules campaign documents and characters. Never silently convert legacy characters. Default `/` serves the new campaign; the legacy prototype remains behind `DND_ENABLE_LEGACY=1` at `/legacy.html`.
- English/Simplified Chinese UI, individual UI locale, host narration locale, private cooperative promises, saved cross-device chronicles, and explicit confirmed campaign milestone advancement.
- Host-pays offer: US$14.99 for one resumable three-episode run; invited friends free. Real payments require merchant configuration and signed fulfillment. `DND_PILOT_FREE=1` is an explicitly identified development/invited pilot mode, not a paid entitlement.

## Saved work

| Workstream | Files and current state |
| --- | --- |
| Supported rules | `server/campaign/rules.mjs`, rules tests and `docs/reconstruction/rules-conformance.md`. Pure mechanics have focused tests; important engine/UI mappings remain incomplete. |
| Campaign engine | `server/campaign/engine.mjs`: persistent RNG, grid movement, encounters, turns, choices, rest/camp, milestones, viewer snapshots. **Partial integration: see rules handoff before editing.** |
| Original content | `server/campaign/content.mjs`, `public/shared/campaign-content.mjs`:4 maps, 11 NPCs, 12 landmarks, 7 encounters/creature definitions, 4 decisions, 3 private goals, 4 quest items, both locales. Content/originality/license inventories saved. |
| Persistence/transport | `server/campaign/service.mjs`, `server/index.mjs`, `server/protocol.mjs`, `public/js/net.mjs`: account-owned saved campaigns, personal snapshots, invitation/readiness/host transfer, exact-once confirmations, durable command receipts, original default route, pilot HTTP and narrator hooks. Dedicated real transport regression test remains to be written. |
| Bilingual UI | `public/campaign.html`, `public/css/campaign.css`, `public/js/campaign/*`: home/library/guide, account/invitation, preset camp, tactical map/action dock, chronicle and milestone/payment screens. Advanced feature controls are partly connected and not fully exercised. |
| Art | `public/assets/campaign/`, `public/js/campaign-art.mjs`: native 0x72 CC0 atlas and provenance, matching sprite-derived portraits, original civic landmarks and seven creatures, coherent icons/lighting, accepted generated chapter panorama, reference scenes. See art handoff and actual captures; production benchmark/human art acceptance remain open. |
| Payments/metrics/AI | `server/pilot/*`, `server/campaign/narration.mjs`, `server/llm.mjs`: mocked Stripe fulfillment/refund tests, durable entitlements, opt-in metrics, per-campaign quotas/usage, stale narration guards and authored fallback. No live payment/provider cost measurement. |
| Shared contracts | `public/shared/campaign-contract.mjs`, `campaign-messages.mjs`, `tsconfig.campaign.json`: runtime action validation, checked JSDoc contracts with compile-time fixtures, bilingual rule-event/error rendering. **New UI attack/search options still need to be reconciled with the whitelist.** |
| Verification | `tests/campaign/*`, `tests/pilot/*`, `tools/campaign-sim.mjs`, `tools/campaign-ui-smoke.mjs`, CI additions. Existing legacy browser/server probes now explicitly opt into the old product. |

## Verification evidence and its limits

The frozen checkpoint passed **353/353 tests**, including all four complete campaign simulations; shared type checks and syntax checks for 46 changed/new JavaScript modules also passed. See [validation record](validation.json) for the checkpoint-time result. Do not replace “earlier pass” with a final-tree pass without rerunning it.

- The real two-player browser smoke passed English/Chinese authentication, create/invite, Fighter/Cleric selection, readiness/start, keyboard movement, NPC choice, reload, language change, combat/end-turn, library/logout, and mobile overflow checks. The smoke includes separate reaction and milestone **render fixtures**, which are not end-to-end proofs of those flows.
- Curated actual-game captures are backed up under [evidence](evidence/): home, camp/presets, exploration and combat in desktop/mobile Chinese, plus320px combat. The original `test-results/campaign-ui` also contains local traces/failure artifacts from development; only the selected successful captures and result manifest are committed.
- Shared typecheck and 14 content/art/contract assertions passed during checkpoint packaging.
- Rules, service, protocol, identity, payments, usage and narration have focused test reports in their handoffs. The all-four-episode tactical simulation previously passed for 2 and 5 players with both civic branches, including SQLite reopen and exactly-once milestones. Engine edits made after that pass must be assessed using the final checkpoint test result.
- The earlier foundation had 279 tests plus auth/security/browser/full legacy journey checks. That count is historical evidence, not proof of this changed tree.

## Resume in this order

1. Read this page and all workstream handoffs below. Run the checkpoint checks to establish the current failures before expanding scope.
2. Finish rules-to-engine-to-UI integration. Reconcile the shared action whitelist with `thrown`, `extraLightAttack`, `useInspiration`, `tacticalMind`, initiative consent, free movement and any other exposed actions. Ensure no catalog control advertises an unimplemented branch.
3. Audit monster attacks, cover and line of sight; Help; opportunity reactions and decline behavior; spell target allegiance/range/components; Magic Initiate free casts; world-time/rest/effect expiration; unconscious/dead states; every level 1–3 feat/subclass option. Use official SRD examples and meaningful regressions. The rules handoff contains specific remaining defects.
4. Complete dedicated real HTTP/WebSocket tests for restart/retry, concurrent commands, private objectives, host transfer/kick, subscription/account switching, paid entitlement consumption, narrator cancellation and failure recovery. Preserve the existing backup/restore and fail-stop durability behavior.
5. **In parallel, finish visual acceptance:** inspect each original episode in play, character silhouettes/portrait identity, authored creature readability, terrain/landmark storytelling, targeting/status contrast, mobile dock and 44px touch controls, keyboard/focus/zoom/reduced motion, integer/fractional DPR. Refine composition and art where needed. Do not revert to generic dungeon scenes merely to speed implementation.
6. Exercise complete UI progression with real server states, including multi-target spells, rest, level confirmations, completed chronicles, payment unavailable/free/paid modes, and AI fallback. The current browser smoke covers only an early journey.
7. Run full regression, original campaign simulations and browser/art evidence generation. Update the conformance and implementation status around actual final behavior. Only then move the draft toward a release review.
8. Complete the real-world gates with actual participants/merchant/deployment evidence. Two guided revised-rules sessions, experienced reviewers, newcomer playtests,45–60minsession validation, the two-day art benchmark and accepted source-family ratio, 10-party pilot, actual purchases, 14-day returns, cost/margin/support measurements and expand/repair/stop decision are **not completed by this checkpoint**.

## Workstream handoffs

- [Rules and engine](lantern-road-rules-handoff.md)
- [UI and browser evidence](lantern-road-ui-handoff.md)
- [Persistence, protocol and transport](lantern-road-transport-handoff.md)
- [Payments, metrics and narration](lantern-road-pilot-handoff.md)
- [Art production and visual gates](lantern-road-art-handoff.md)
- [Content and full-campaign simulation](lantern-road-content-handoff.md)

## Commands and configuration

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
npm run test:campaign-browser
npm run sim:campaign
npm run test:browser
npm run auth
node tools/security-test.mjs
npm run validate:content
npm run sim
```

Use a fresh external `DND_DATA_DIR` for test servers. For manual local development without billing: `DND_OFFLINE=1 DND_PILOT_FREE=1 npm start`. This is a development opt-in, not a production pricing configuration. Browser tests require Chromium; the scripts support `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Run process/network tests with the environment's normal process permissions: the restricted tool sandbox can suppress child test details and must not be mistaken for a meaningful pass.

No accounts, passwords, session tokens, merchant keys, databases, or private campaign saves are included in this checkpoint. Keep `.env`, runtime `config.json`, SQLite files and Playwright authentication traces out of commits. No deployment or merge was requested.
