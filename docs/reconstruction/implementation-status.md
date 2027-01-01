# The Lantern Road · Implementation status

## Beyond Reedwake v4 · 2027-01-01

[Draft PR #4](https://github.com/PaperStrange/DNDAgentSystem/pull/4) builds on the v3 branch at `092d38c`. The [chapter plan](../plans/beyond-reedwake.md) covers the [orchard, clockhouse and high terraces](../design/evidence/beyond-reedwake/). The later episodes use the existing cooperative campaign and entitlement checks. **Try Solo** still ends at the first camp.

The guide locates all 24 public objectives across four episodes. It follows living enemies, advances through separate stops and updates when another member acts. Choices come from the viewing player's saved snapshot. The final fire and chronicle recall the recorded decisions in English or Simplified Chinese. The three new environments include nine residents, six creature designs and landmarks that follow story progress.

| Check | Evidence |
| --- | --- |
| Regression suite | 497 local tests passed with Node 24.22.3. The shared contract type check, content validation and eight workflow self-checks passed. |
| [Offline prologue](../../README.md#play-or-watch) | The portable ZIP contains Play.html and credits. Chromium played the crossing with no server, including audio, combat, a chronicle download, replay, switching styles and recovery from graphics loss. The hosted cooperative campaign keeps its normal save and pack rules. |
| Later chapters | A three-person journey with seed 901 made 390 service commands. Chromium opened six disposable saves in both WebGL and software 3D. All 12 sessions passed, including keyboard travel, objective focus, three story interactions, rejoining, camp transitions and narrow Chinese chronicle checks. |
| Gameplay commit | [All six CI jobs passed on `fa47610`](https://github.com/PaperStrange/DNDAgentSystem/actions/runs/53072438196). The browser campaign finished all four episodes through level 3. The four comparison views shared movement, attack damage, initiative and reset in WebGL and software 3D. |
| Review | [Gameplay and cast](../design/evidence/beyond-reedwake/) · [Latest branch checks](https://github.com/PaperStrange/DNDAgentSystem/actions/workflows/ci.yml?query=branch%3Acodex%2Flantern-road-v4-beyond-reedwake) · [Recovery notes](../checkpoints/v4-resume.md) |

Automated checks cannot establish first-time pacing, visual preference or performance on physical phones. Native packaging, balance sessions, merchant launch and participant approval remain separate work.

## Reedwake v3 · 2026-12-30

[Draft PR #3](https://github.com/PaperStrange/DNDAgentSystem/pull/3) implements the [Reedwake showcase](../plans/reedwake-showcase.md) on `codex/lantern-road-v3-reedwake`. It builds on v2. [Play locally](../../README.md#run-locally) or [review the two gameplay videos](../design/evidence/reedwake/).

New games use a wider crossing with two bridges. Unversioned campaigns keep their existing terrain. Solo previews, the comparison and account-backed games have separate lifetimes. A solo player can lead all three heroes, decide the oil charter, light the beacon, fight the Wicklings and take home the chronicle. The four objectives determine the ferry's arrival. The party chooses when to leave.

| Verification | Observed result |
| --- | --- |
| Local Node 24.22.3 suite | 469 passed, no failures or skips. Includes six campaign runs with parties of two to five and nine development backup tests. Shared contract typecheck, map validation, sign-in checks, 19 security regressions and eight workflow checks passed. |
| Solo Chromium | Played through camp with motion, then repeated with reduced motion. Checked the service worker, sound opt-in, journal download, a lost replay response, a single ferry arrival and a move after forced WebGL loss. Screens include 320 and 390 CSS px in Chinese. |
| Saved campaign | Three browser accounts in English and Simplified Chinese used 359 commands across four chapters, seven encounters and nine rests through level three. The checkout used a signed local fixture. A separate run followed a host move in three simultaneous styles before and after an observer rejoined. |
| Live art comparison | Both WebGL and software 3D ran alongside pixel, storybook and tabletop. Movement, hits, initiative and reset agreed across the four panels. Both runs ended with four live renderers out of 142 created and 138 disposed. The durable game database stayed unchanged. |
| Accessibility | 109 automated reports across the two solo runs, saved campaign, reconnect check and both art runs found zero reported violations and zero frequent controls below 44 CSS px. Reports include repeated screens. Contrast, visible and accessible names, and some ARIA attributes still need manual review. |
| Interruption recovery | A clean fetch of the timed snapshot `1abe3d4` reproduced both uncommitted files byte for byte. [Recovery procedure and exclusions](../checkpoints/reedwake-backup.md). |

The [art review](art-production.md) and [renderer notes](../design/diorama-runtime.md) cover model budgets, camera controls, lighting and software limitations. Software-emulated Chromium does not establish sustained device performance. The 15–20 minute first-play target, art preference, usability and commercial readiness remain open for human review. No live payments or paid narration were exercised.

## Archived v2 baseline

Updated 2026-12-03 for `codex/lantern-road-v2`. The [previous checkpoint](../checkpoints/lantern-road-checkpoint.md) is preserved as historical evidence; it is no longer the current work status. This document describes implemented software and observed checks, not a claim that the full product/human/commercial roadmap is complete.

The original bilingual campaign is the default browser product. The old commercial-adventure prototype is disabled unless the operator explicitly sets `DND_ENABLE_LEGACY=1`; legacy characters and archives are never silently converted to the `srd-5.2.1` ruleset.

Latest art iteration: an opt-in [playable comparison](../checkpoints/lantern-road-live-art-review.md) presents the same Reedwake encounter in four live renderers, including genuine 3D with a software fallback. It preserves the existing campaign and lets the user compare directions before production-art expansion. The latest full local suite passed **435/435**; the earlier milestone evidence below is retained with its original scope.

## Delivered systems

| Area | Implemented behavior | Evidence / limits |
| --- | --- | --- |
| Campaign and content | Free prologue plus three original episodes, seven encounters, civic branches, dialogue, authored interactions/checks, climbing routes, private objectives and persistent chronicles | Content/engine/playthrough tests; human pacing and quality remain unmeasured |
| Rules and advancement | Fixed Human Fighter/Rogue/Cleric presets; level 1–3 Champion/Thief/Life Domain progression; bounded spells/features, individual initiative, action economy, reactions, concentration, death and rests | [Conformance matrix](rules-conformance.md); supported subset only, including disclosed grid/action/Inspiration restrictions |
| Campaign identity | Account-private campaign library, invitations, active membership, host transfer, removal, durable reconnect, read-only completed records and private-state filtering | Real HTTP/WebSocket transport, service and restart tests |
| Authoritative commands | Shared checked command contract, payload/type validation, request IDs, duplicate receipts, stale versions, server-owned outcomes and durable acknowledgements | Protocol/contracts/typecheck and real-service regressions; typecheck covers the shared contract, not every source file |
| Persistence and recovery | SQLite WAL/FULL transactions cover accounts, active campaigns/rooms, characters, RNG and receipts; consistent online backups and validated stopped-server restore | Kill/restart, failure injection and backup tests; deployment recovery drill remains pending |
| Authentication and security | Asynchronous scrypt with bounded authentication work, current-token identity, origin checks, restricted static paths and private snapshots | Authentication/security journeys and ownership regressions |
| Optional AI | Public-facts narration outside database transactions; deterministic bilingual fallback; durable per-campaign reservation/settlement/reconciliation, stale/invalid/refunded output rejection and restart recovery | Mocked provider, cancellation, quota and transport tests; no live provider quality/cost evidence |
| Checkout and entitlements | Configured host-only Stripe Checkout, fixed merchant return origin/price, raw signed webhook verification, canonical line-item checks, idempotent fulfillment and one-run claiming | Concurrent retry/expiration/repricing/rollback tests; real merchant setup and transactions remain pending |
| Refunds and disputes | Full-refund and dispute suspension, canonical dispute restoration, no free-mode bypass, immediate access notifications and AI cancellation; financial loss not double counted | Pilot and campaign-service regressions; merchant-dashboard refund initiation remains external |
| Consent and pilot evidence | Visible default-off opt-in, all-party consent, actual online-session return hooks, operator assistance/offer/invoice/time evidence and admin-only reporting | Consent/session/operations tests; no fabricated playtests or revenue |
| Privacy and capacity | Ninety-day optional analytics pruning and deidentification; withdrawal removes cohort-linked milestones; separate required finance ledger; analytics saturation cannot prevent play or paid fulfillment | Retention/migration/saturation regressions; merchant-specific legal accounting retention and full account-erasure policy remain operator work |
| Art and interface | A scene-led play layout, authored Reedwake scenery, and independent pixel/tabletop presentations with matching portraits/tokens; account-local display preference, bilingual controls and original icons | Nine art tests and 51 scene/DPR checks; actual browser evidence below. **This is a first visual pass; production fidelity and user visual acceptance remain pending.** |
| CI and operations | Locked dependency installation, Node 22 browser-server target, real service/browser checks, event-scoped compliance and operator CLI | Existing CI workflow; local runtime Node 24. Native packaging remains unverified |

## Archived v2 verification evidence

The final core run on Node **24.22.3** passed **419 tests, zero failures, skips or cancellations** in approximately 84 seconds. It includes the retained two-to-five-player tactical compositions and fixed seeds 421, 730, 842, 901, 1224 and 422, durable restarts, milestone deduplication and aggregate class-feature evidence. The final shared-contract typecheck passed after the pickup/action contract changes.

Other completed checks:

- Shared-contract TypeScript check passed.
- Eleven real authentication checks and nineteen security checks passed.
- Six retained legacy maps passed strict validation; original campaign content checks ran in the full suite.
- Eight compliance self-tests, current branch naming, no-persisted-exemptions and the existing merge-audit ledger passed.
- The default two-player tactical simulator completed the prologue and all three episodes, including persistent restarts, seven rests and two legal waits; final characters reached level 3. This is automated evidence, not a human playtest.
- The focused pilot/LLM run passed **47 tests**: 33 payment/privacy/usage/narration/operator-HTTP tests plus 14 bounded-provider tests. Providers were mocked; no live purchase or model request was made.

The real three-browser journey passed all four episodes in **358 seconds**, with 337 rendered UI commands, seven reactions, ten rests, level-three advancement, explicit consent and checkout through a test-only Stripe transport fixture and signed webhook. It checks independent presentation choices, unchanged campaign version when switching/reloading, both locales, 320-pixel layout, 200% zoom, keyboard focus, chronicle download, library and logout. Primary screens run axe AA and 44-pixel frequent-control checks. This is not a blanket accessibility certification or a human playtest.

After that full run, a focused presentation check verifies corrected movement-overlay ordering and hides the irrelevant End Turn control during exploration. See the [UI verification record](../checkpoints/lantern-road-v2-ui-verification.md) for its final result and exact scope. Durable core, art and browser evidence is recorded in [v2 validation](../checkpoints/lantern-road-v2-validation.json). The core checkpoint also passed all four remote CI jobs; the final UI commit receives its own CI run.

## External acceptance work remains pending

| Gate | Required real evidence |
| --- | --- |
| Rules learning and review | Two guided revised-rules sessions; two experienced reviewers; resolve findings against the supported subset |
| Art direction and production | User acceptance of reference scenes and the redesigned UI; a measured two-day asset-production benchmark and sustainable asset ratio |
| Player experience | Newcomer recognition/usability, bilingual comprehension, observed 2–5-player encounter balance and measured 15–20-minute prologue / 45–60-minute episode pacing |
| Pilot cohorts | At least 8/10 parties unassisted to the first encounter, 7/10 completing the first paid episode and 4/10 returning as the same party within 14 days |
| Commercial demand | Finished offer presented to 20 qualified organizers and at least five retained real purchases |
| Economics | Actual AI/hosting/fees/support invoices, production hours, AI plus hosting below 20% of revenue and contribution margin above 70% |
| Deployment readiness | Merchant/tax/refund/privacy/support/account-recovery setup, HTTPS/secrets/backups, restore drill and merchant test-mode webhook validation |
| Product decision | Documented expand/repair/stop decision tied to evidence, failures and costs |

The [pilot runbook](pilot-runbook.md) provides actual operator commands for evidence and billing reconciliation. Unknown assistance, incomplete costs, insufficient samples, unresolved disputes and analytics saturation remain explicit blockers to favorable gate claims. Software coverage, screenshots and simulated victories do not substitute for these external gates.
