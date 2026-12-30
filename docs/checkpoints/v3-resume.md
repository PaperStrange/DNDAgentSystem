# Reedwake v3 resumption record

Work continues on `codex/lantern-road-v3-reedwake`, stacked on [v2](https://github.com/PaperStrange/DNDAgentSystem/pull/2) at `a3044395c12b6f9a9a6ffcb1454c51bcb88118c0`. Keep the original branches and both prior PRs intact. See the [milestone plan](../plans/reedwake-showcase.md).

## In progress · [draft PR #3](https://github.com/PaperStrange/DNDAgentSystem/pull/3)

At `15df5f9` the versioned crossing and solo service landed, following the locked Three.js loader. Cell (12,7) stays land to preserve the complete encounter area. The shared navigation helper distinguishes sight over water from movement. The first 21 focused tests passed locally, including solo through camp, old-save compatibility and HTTP isolation. The soundtrack, committed-path projection and four accompanying tests are now backed up. Music and effects remain muted until enabled by the player.

The optional authored NPC selector and provider-isolation checks landed in `64eb371`. The `8c4c84e` checkpoint includes all six animated GLBs, portraits and Blender source, live WebGL and software scenes, an integrated interface, shared navigation and simulation updates. Local `npm test` passed all 456 cases including the six full journeys. Typecheck and content validation passed. The v3 service worker and 320px presentation checks landed in `e180285` and `ed40545`. Asset and navigation tests have been added since that run. Two distinct boats now reflect the actual water cells for each save revision.

Resume at the tip of this branch. The motion-enabled solo journey in `npm run test:showcase` runs with an active service worker and audio. First inspect test results, fix any remaining failures and rerun through camp. Run `npm run test:campaign-browser` and `npm run test:art-lab`. Capture desktop and mobile gameplay, including the completed ferry, and check renderer recovery. Tune frame times, run all local and remote checks and update documentation and PR #3. Use `npm run showcase` to opt into both temporary previews locally. Do not leave that server running. Keep the remote branch current as each independently tested change lands.

## Recovery

Inspect `git status --short --branch` and `git log -5 --oneline` before making changes. Preserve any uncommitted work. On a new checkout select the v3 branch and install dependencies with `npm ci --ignore-scripts --no-audit --no-fund` under Node 22.13+ and `npx playwright install chromium`. Use isolated temporary data directories and `DND_OFFLINE=1` for checks. Run `npm test`, `npm run typecheck`, `npm run validate:content`, and the journey and browser jobs from the CI workflow. Store only public gameplay evidence. Stop temporary servers after checks and leave deployment to the owner.

Remote checkpoints let a later session continue from the branch. This file cannot schedule a session or read the account usage window.
