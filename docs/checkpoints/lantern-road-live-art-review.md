# Playable art-comparison checkpoint

2026-12-03 · `codex/lantern-road-v2` · draft PR #2

The user clarified that the same scenario must be playable in multiple styles in one window. The delivered `/art-lab.html` renders one real, temporary Reedwake rules-engine game in pixel fantasy, painted storybook, 3D diorama and illustrated tabletop. Movement, damage, turns, characters and selected cells are shared. A player can enlarge a view and mark a local comparison preference.

The existing checkpoint branch and PR #1 remain separate. The normal campaign keeps its two existing player preferences; this comparison introduces no account migration or saved-campaign changes.

## Review surface

The isolated Cloud preview uses `DND_ART_LAB=1`, `DND_OFFLINE=1`, port 3000 and a temporary data directory. The shared browser tab is left open at `/art-lab.html`. Its browser disables WebGL, so the diorama uses the labeled official Three software renderer over the same geometry and camera. The WebGL path has shadow maps; software has simpler lighting and mesh detail.

Manual shared-browser verification observed all four live views, enlarged the diorama, moved Rowan from cell 2,10 to 2,9 with keyboard controls, observed movement decrease from 30 to 25 feet and revision advance from 1 to 2, rotated the camera, then returned to four synchronized views. The preview was refreshed to a new initial encounter for review. The live tab is the deliverable; retained screenshots are supporting evidence only.

## Verification

- The final full local suite passed **435/435**, with no failures, skips or cancellations (Node 24.22.3; 92.6 seconds).
- All 18 focused backend, diorama, storybook and worker tests passed after those additions.
- Shared contract typecheck, syntax/whitespace checks and eight compliance self-tests passed.
- The existing campaign presentation browser regression passed in 36 seconds after the shared renderer integration.
- The full live comparison browser matrix passed **both modes**, with 32 named checkpoints each: WebGL in 70 seconds and software 3D in 65 seconds. It includes actual gameplay, picking, responsive controls, accessibility audits, lifecycle/history restoration and unchanged persistent database records. See the [validation JSON](lantern-road-live-art-validation.json) and [actual renderer captures](../design/evidence/live-comparison/README.md).

## Next product decision

Choose a live art direction before expanding production art. This prototype does not establish accepted visual fidelity, full animation coverage, measured device performance or a two-day asset-production benchmark. Art acceptance remains equal in importance to core-system acceptance. Later chapter scenery, portraits, camp/selection screens and human playtest gates remain in the roadmap.

See [comparison operation and scope](../design/live-art-comparison.md), [storybook renderer](../design/storybook-runtime.md), [3D renderer and limitations](../design/diorama-runtime.md), and the [overall implementation status](../reconstruction/implementation-status.md).
