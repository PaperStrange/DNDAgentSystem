# Reconstruction implementation status

> This document records the earlier foundation delivery at `7e27dfb`. The latest unfinished campaign implementation is preserved in the [Lantern Road checkpoint](../checkpoints/lantern-road-checkpoint.md), including verification evidence and the remaining work. Read that checkpoint first.

This change implements the immediate engineering repairs and the first durable-server foundation from [the reconstruction plan](../plans/reconstruction-plan.md). It does **not** complete the six-milestone roadmap or establish SRD 5.2.1 conformance. Saves are explicitly tagged `legacy-prototype`; no existing character is silently converted to revised rules.

## Implemented

| Area | Delivered behavior | Evidence |
| --- | --- | --- |
| Character integrity | Strict flexible-bonus and XP validation; dead-character checks at save, ready, and start; replacement after death preserves the old record | `tests/reconstruction/character-integrity.test.mjs` |
| Goal authority | Executable catalog goals in online/offline modes; ending predicates cannot be claimed early; actual healing credited to the healer | `tests/reconstruction/goals-tuning.test.mjs` |
| Late AI results | Encounter tuning freezes at play; lifecycle fences prevent stale results from editing a different chapter/game; narration commits through the runtime | Goal/tuning and director lifecycle regressions |
| Identity | Credentials bind to canonical server destinations; local rosters, chronicles, and diagnostics bind to server/account; legacy local data remains an exportable archive | Client identity regressions and browser smoke |
| Authentication | Asynchronous scrypt; per-IP, per-account and concurrent-hash limits; transactional registration and visible failure | Authentication unit tests and real WebSocket auth journey |
| Protocol | Version 1 envelopes, request IDs, durable acknowledgements, state versions, stale-state rejection, duplicate receipts, payload validation | Real-server durability and protocol validation tests |
| Persistence | SQLite WAL/FULL transactions cover accounts, characters, active rooms, RNG, progression, and command receipts; reconnect or password login resumes a saved room | Hard-kill/restart and injected write-failure tests |
| Recovery | Consistent online backups; stopped-server restore with integrity/schema validation and a recovery copy of the replaced database | Backup/restore regressions |
| Mobile and lifecycle | Scrollable onboarding, reachable controls, browser zoom, focus, reduced motion, and complete game-screen disposal; manual play default | Chromium journeys at 320×568, 390×844 and 1280×800 |
| AI budgets | Bounded queue/concurrency, deadlines, cancellation API, input/output/response bounds, aggregate usage and complete null/fallback behavior | LLM client regressions |
| CI | Locked installs, fixed `ws`, actual multiplayer and browser journeys, strict content validation, event-scoped compliance | CI workflow and gate self-tests |

## Remaining roadmap work

| Milestone | Still required |
| --- | --- |
| M0 | Guided tabletop sessions, experienced reviewers, reviewed SRD examples and original episode/content inventory |
| M1 | Three coherent art reference scenes, licensed asset integration, two-day production benchmark, measured asset ratio, consistent icon family and full contrast audit |
| M2 | Replacement of legacy mechanics with the supported SRD subset; checked shared types; stronger room isolation for scaling; durable per-campaign AI accounting and quota policy; broader crash-position coverage |
| M3 | Original 45–60-minute episode, English/Simplified Chinese UI and content, production art, persistent cross-device chronicle library, observed playtests |
| M4 | Three original episodes, reviewed level 1–3 class/subclass advancement, camp choices and explicit campaign milestone progression |
| M5 | Payment integration and actual purchases, measured service costs, return-party observations, recovery exercises in deployment, expand/repair/stop decision |

The existing adventure, mixed XP/chapter advancement, legacy spell/initiative/rest rules and much of the visual presentation remain. The existing commercial-content issue is unresolved. Native packaging is deferred; its embedded Node runtime has not been upgraded or verified for `node:sqlite`.

## Verification scope

Local verification on Node 24.22.3: **279 tests passed**, 11 authentication checks, 19 security checks, six-map content validation, eight compliance gate self-tests, and all three Chromium viewport journeys passed. The five-player simulation completed all six chapters with reconnect, kicking, public victory and room cleanup; a final repeat also checks the stricter protocol boundaries. CI targets Node 22. Live-provider and native-build verification was not performed.

Use `npm test`, `npm run auth`, `node tools/security-test.mjs`, `npm run validate:content`, `npm run sim`, and `npm run test:browser`. Run server journeys with an isolated `DND_DATA_DIR`. Browser smoke retains screenshots and failure traces in `test-results/ui-smoke/`.

Automated victory verifies the supported prototype journey; it does not establish tabletop conformance, playtest enjoyment, bilingual coverage, live-provider quality, or paid-pilot readiness. The historical all-history compliance audit still reports pre-existing main-branch violations; the CI change evaluates the current event without adding an exemption file.
