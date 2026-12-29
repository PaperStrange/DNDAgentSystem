# Reedwake v3 resumption record

Work continues on `codex/lantern-road-v3-reedwake`, stacked on [v2](https://github.com/PaperStrange/DNDAgentSystem/pull/2) at `a3044395c12b6f9a9a6ffcb1454c51bcb88118c0`. Keep the original branches and both prior PRs intact. See the [milestone plan](../plans/reedwake-showcase.md).

## In progress · [draft PR #3](https://github.com/PaperStrange/DNDAgentSystem/pull/3)

At `15df5f9` the versioned crossing and solo service landed, following the locked Three.js loader. Cell (12,7) stays land to preserve the complete encounter area. The shared navigation helper distinguishes sight over water from movement. The first 21 focused tests passed locally, including solo through camp, old-save compatibility and HTTP isolation. The soundtrack, committed-path projection and four accompanying tests are now backed up. Music and effects remain muted until enabled by the player.

Next finish the live 3D world, rigged character kit, bilingual interface, bounded NPC dialogue, all six simulations, browser evidence and complete regression matrix. Use `npm run showcase` to opt into both temporary previews locally. V3 browser verification is still pending.

## Recovery

Inspect `git status --short --branch` and `git log -5 --oneline` before making changes. Preserve any uncommitted work. On a new checkout select the v3 branch and install dependencies with `npm ci --ignore-scripts --no-audit --no-fund` under Node 22.13+ and `npx playwright install chromium`. Use isolated temporary data directories and `DND_OFFLINE=1` for checks. Run `npm test`, `npm run typecheck`, `npm run validate:content`, and the journey and browser jobs from the CI workflow. Store only public gameplay evidence. Stop temporary servers after checks and leave deployment to the owner.

Remote checkpoints let a later session continue from the branch. This file cannot schedule a session or read the account usage window.
