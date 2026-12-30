# Reedwake v3 resumption record

The showcase lives on `codex/lantern-road-v3-reedwake`, stacked on [v2](https://github.com/PaperStrange/DNDAgentSystem/pull/2) at `a3044395c12b6f9a9a6ffcb1454c51bcb88118c0`. Keep the original branches and both prior PRs intact. See the [milestone plan](../plans/reedwake-showcase.md).

## Ready for review · [draft PR #3](https://github.com/PaperStrange/DNDAgentSystem/pull/3)

Check [automatic recovery](reedwake-backup.md) first. Compare the worktree, `refs/reedwake/last`, and `codex/lantern-road-v3-recovery` before editing. Run `npm run backup:watch` during each work session. The first remote snapshot, `e47b30e`, was restored in a fresh checkout and passed Git integrity checks and the recovery drill.

At `15df5f9` the versioned crossing and solo service landed, following the locked Three.js loader. Cell (12,7) stays land to preserve the complete encounter area. The shared navigation helper distinguishes sight over water from movement. The first 21 focused tests passed locally, including solo through camp, old-save compatibility and HTTP isolation. The soundtrack, committed-path projection and four accompanying tests are now backed up. Music and effects remain muted until enabled by the player.

The optional authored NPC selector and provider-isolation checks landed in `64eb371`. The `8c4c84e` checkpoint includes all six animated GLBs, portraits and Blender source, live WebGL and software scenes, an integrated interface, shared navigation and simulation updates. Local `npm test` passed all 456 cases including the six full journeys. Typecheck and content validation passed. The v3 service worker and 320px presentation checks landed in `e180285` and `ed40545`. Asset and navigation tests have been added since that run. Two distinct boats now reflect the actual water cells for each save revision.

Checkpoint `87f6476` fixes Play again, recovers a lost solo response without repeating the command, handles Champion free movement and caches fixed terrain on emulated WebGL. The new solo browser checks reached camp with the service worker and audio active, lost and recovered a restart response, switched styles, forced context loss and performed a keyboard move in SVG. The full three-account journey passed all four chapters in English and Chinese with 359 commands including the Champion's extra move, eight responses and nine rests. Its hosted checkout was a signed fixture. All six CI jobs passed on 87f6476. Checkpoint 6443608 adds the recovery tool and c23ac13 adds lower-angle zoom, water reflections, crew lighting and a lighter vector renderer.

The implementation and local verification of the [showcase milestone](../plans/reedwake-showcase.md) are complete. The [playthrough and four-panel recording](../design/evidence/reedwake/) show the actual game. See the [verification record](../reconstruction/implementation-status.md), [checks on the draft PR](https://github.com/PaperStrange/DNDAgentSystem/pull/3/checks) and the human review notes in the gallery. Leave the PR in draft for the owner. Visual acceptance, first-play pacing and native device frame rates remain unmeasured.

At `dc8da22`, all six [hosted checks](https://github.com/PaperStrange/DNDAgentSystem/actions/runs/52803076794) passed, including the new three-presentation reconnect check. The interrupted working copy was saved automatically to `1abe3d4`. On resumption a fresh GitHub fetch passed Git integrity checks, byte comparison and all eight then-current backup tests. `b79efa1` includes those edits, anchors sync times to the session start and tests network latency. The complete local run passed 469 tests. The reviewed captures and videos belong to the product history. Preserve them when restoring.

To repeat a focused browser check, run `DND_RECORD_SHOWCASE=1 DND_SHOWCASE_DIR=test-results/showcase-motion npm run test:showcase` or `DND_CAMPAIGN_UI_SCOPE=presentation DND_CAMPAIGN_SHOTS_DIR=test-results/presentation npm run test:campaign-browser`. Use `npm run showcase` to opt into both temporary previews locally. Do not leave that server running.

## Recovery

Inspect `git status --short --branch` and `git log -5 --oneline` before making changes. Preserve any uncommitted work. On a new checkout select the v3 branch and install dependencies with `npm ci --ignore-scripts --no-audit --no-fund` under Node 22.13+ and `npx playwright install chromium`. Use isolated temporary data directories and `DND_OFFLINE=1` for checks. Run `npm test`, `npm run typecheck`, `npm run validate:content`, and the journey and browser jobs from the CI workflow. Store only public gameplay evidence. Stop temporary servers after checks and leave deployment to the owner.

Remote checkpoints let a later session continue from the branch. This file cannot schedule a session or read the account usage window.
