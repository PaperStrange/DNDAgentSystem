# Lantern Road v2 — implementation and visual-direction checkpoint

Date: 2026-12-03. Branch: `codex/lantern-road-v2`.

Latest presentation checkpoint: [four live renderers of the same playable scenario](lantern-road-live-art-review.md). The historical two-view evidence below predates that comparison.

This branch continues the reconstruction from `a357321` while preserving `codex/lantern-road-checkpoint` and its draft PR #1. It is a reviewable development version, not a claim that the full roadmap or production art has been accepted. No merge or deployment is part of this checkpoint.

## Current product direction

The user rejected the previous UI's visual appeal and asked for competitor research. We reviewed official imagery/developer notes from For the King II, Wildermyth, Solasta II, Friends & Fables, and Sea of Stars. The result is a scene-led play screen and a focused Reedwake art pass. The user then requested **player-selectable atmospheric pixel and illustrated tabletop presentations**.

- [Competitor study, sources, and decisions](../design/competitor-study.md)
- [Visual direction and acceptance criteria](../design/lantern-road-visual-direction.md)
- [Original concept, explicitly not gameplay](../design/concepts/reedwake-direction.png)
- [Current implementation status and external gates](../reconstruction/implementation-status.md)

Both presentations must use the same authoritative world and rules. Preference changes are local to each player, persist across reloads, and do not issue game commands. Visual acceptance requires actual native gameplay captures; the aspirational concept is not evidence of implemented artwork.

## Systems completed since the previous checkpoint

Rules/catalog/engine integration now covers the supported combat resources, Help, thrown/Light/Nick attacks, spell allegiance/free casting, consent-based initiative swapping, authored checks/traversal, recovery, time passage, camp rests, and level-three feature opportunities. Independent lifecycle review fixed departed-character occupancy, downed advancement, reaction movement collisions, and first-initiative unconscious-character progression. See the [conformance matrix](../reconstruction/rules-conformance.md) for explicit subset restrictions, including incomplete general-purpose Inspiration handling.

Real transport coverage now exercises account privacy, subscriptions, persistence failures, hard-kill recovery, stale narration, and signed-fixture entitlement revocation. Payment retry/expiration/repricing/dispute handling, optional analytics retention, separate financial accounting, operator evidence/reconciliation, and access-driven narration cancellation are integrated. The service worker caches only public shell/assets and removes older product caches; authenticated/API content bypasses it.

## Verified core evidence

- Final core suite: **419/419 passed**, zero failures, skipped, or cancelled tests, Node 24.22.3; approximately 84 seconds.
- Shared command TypeScript check passed; this is not whole-repository static typing.
- Six retained party/seed combinations completed all four chapters through the real service/SQLite simulator, covering 2–5 players and both civic branches. The seven-test playthrough suite includes persisted reload comparisons. No seeds or monster statistics were changed to hide failures.
- Seven real HTTP/WebSocket transport tests passed. See the [transport handoff](lantern-road-v2-transport-verification.md).
- Eleven authentication checks, nineteen security checks, and eight compliance self-tests passed. The legacy browser regression passed at 320, 390, and 1280 pixel widths.
- The service-worker review found all 21 shell/icon URLs available with correct types; four worker regressions passed.

The first broad run caught two tactical-driver problems. Legal resource use and feature assertions were corrected, the same party/seed matrix was rerun, and the final full suite passed. Payment/model providers in automated tests are local fixtures; there were no real charges or live-model cost measurements.

## Verified presentation evidence

The full three-browser, four-chapter journey passed in **358 seconds** with 337 rendered UI commands, seven reactions, ten rests, signed-fixture purchase fulfillment, level-three completion, both presentations/locales, 320-pixel layout, 200% zoom, downloads and logout. A separate **31-second** real-server follow-up then verified corrected movement highlights, two actual keyboard moves across style switching, selected-target feedback and removal of End Turn during exploration. Preference changes preserve campaign version, survive authenticated reload, and remain independent between players.

Nine art tests and **51 rendering checks** passed across 17 compositions and three DPR values. Both browser runs produced **69 passing automated accessibility/touch audits**; manual canvas and human accessibility review remain open. The core checkpoint `6dc9080` passed all four remote CI jobs. Final visual source and evidence receive their own commit/checks.

See the [durable validation manifest](lantern-road-v2-validation.json), [UI verification](lantern-road-v2-ui-verification.md), and [actual before/after captures](../design/evidence/README.md). The concept remains explicitly labeled non-gameplay.

## Remaining acceptance

The gameplay rendering still needs explicit user visual review against the concept. The current canal geometry cannot produce the concept's broad river without a separately tested content-map revision. Camp, selection, portraits, animation, later episodes, and the measured two-day asset-production benchmark remain part of the art roadmap.

Human tabletop review, observed bilingual playtests and pacing, real merchant setup/purchases, production recovery exercises, actual costs, return cohorts, and the expand/repair/stop decision remain open. The [validation packet](../reconstruction/validation-packet.md) and [pilot runbook](../reconstruction/pilot-runbook.md) describe the concrete evidence to collect.
