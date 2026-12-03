# Lantern Road UI checkpoint — 2026-12-02

This is an unfinished new-product checkpoint, not a release-complete claim. Work stopped at the user's checkpoint/remote-backup request.

## Files and integration

- `public/campaign.html`, `public/css/campaign.css`
- `public/js/campaign/{app,i18n,ui,canvas}.mjs`
- `tools/campaign-ui-smoke.mjs`
- Uses existing scoped-auth `Net`, `s:campaign` / `s:campaign-library`, `campaign:*` commands, browser-safe content catalog, shared action payload validator, and bilingual event/error renderer.
- The server owns `/` routing to the new page. The legacy UI remains separately gated at `/legacy.html`.
- Art uses `/js/campaign-art.mjs` and `/assets/campaign/lantern-road-key-art.png`; the art agent owns these and their provenance.

## Implemented UI

Warm dark teal / amber / parchment visual system; illustrated homepage and episode cards; live pixel camp; Fighter/Rogue/Cleric selection; invite code/copy; native auth dialogs; bilingual English/Simplified Chinese dictionary; separate interface and host narration locale; saved campaign library; tactical canvas; party HP/AC/resources; private goal disclosure; objective strip and journal; enemy turn control; reaction prompt; NPC choice dialog; rest dialog; camp milestone confirmation; chronicle download; host checkout and unused-purchase path.

Primary actions are wired: move, attack, cast, feature, dodge, disengage, dash, help (distract adjacent enemy), search, interact including exit, rest, endturn, enemy-turn, and reaction. Spell/feature/weapon selectors use `game.actionCatalog`; multi-target checkboxes, spell-slot choice, feature modes, and free-cast toggle have been authored. Server validation remains authoritative.

The app calls `/api/pilot/checkout` with bearer token and stable UUID per campaign/retry, refreshes `/api/pilot/status` after checkout return, and opens server campaign state again. Redirect alone never grants access. `availableRuns > 0` allows advance/claim after all members confirm instead of asking for another purchase.

Accessibility: native form/buttons/dialogs, visible keyboard focus, browser zoom retained, canvas arrow-key cursor + Enter, target selects as pointer-independent alternatives, reduced-motion static art, reachable mobile scrolling and sticky action dock. Canvas loops/listeners/resize observers are disposed when screens change. Small mobile checks include 320×568 and a Chinese 390×844 DPR2 context.

## Validation completed

`node tools/campaign-ui-smoke.mjs` passed at this checkpoint against an isolated real server, not a mock:

1. Two separate registered accounts in EN and zh-CN browser contexts.
2. Create, invitation join, Fighter/Cleric selection, ready, strict two-player start.
3. Real persisted keyboard movement; repeated normal movement to an NPC; recorded dialogue choice and completed objective.
4. Reload with saved authentication/deep link; locale change; enter combat and resolve the actual current turn.
5. Private campaign library and logout disappearance; no horizontal page overflow at desktop/mobile sizes; no browser runtime errors.

Rare reaction and milestone prompts were **render-only fixtures** derived from the live view. Their acceptance/payment/progression is not covered by this browser smoke. The fixture does not mutate server game state or bypass the two-player start requirement.

`node --check` passed for app, canvas, i18n, and smoke tool after the last edits. The latest catalog refinements landed during the browser run; selectors themselves need a fresh end-to-end run after backend work resumes.

## Screenshots reviewed

Local artifacts (ignored test output, regenerate with the smoke command):

- `test-results/campaign-ui/01-home-desktop.png`
- `test-results/campaign-ui/02-home-mobile-zh.png`
- `test-results/campaign-ui/03-camp-desktop.png`
- `test-results/campaign-ui/04-camp-mobile-zh.png`
- `test-results/campaign-ui/05-exploration-desktop.png`
- `test-results/campaign-ui/06-exploration-mobile-zh.png`
- `test-results/campaign-ui/07-combat-desktop.png`
- `test-results/campaign-ui/08-combat-mobile-zh.png`
- `test-results/campaign-ui/09-reaction-render-fixture.png`
- `test-results/campaign-ui/10-milestone-mobile-render-fixture.png`
- `test-results/campaign-ui/11-combat-small-mobile.png`
- `test-results/campaign-ui/result.json` records the passing run.

Older `failure-*` traces in that folder precede the passing run: first the smoke assumed a far click moved farther than the movement budget, then it targeted an occupied monster square. The final smoke repeats normal movement clicks and targets an unoccupied encounter tile. These are not final failures.

Actual home, mobile camp, exploration, combat, and mobile milestone captures were inspected. Episode terrain now passes `game.episode.id`, rendering outdoors as outdoors instead of dungeon floor; monster art uses `definitionId`; camp and exit markers are drawn. Latest art-agent portrait enlargement and final camp refinement arrived after some captures, so refresh the visual baseline once work resumes.

## Unfinished / next work

- **Do not claim full rules UI coverage.** Catalog-only extra actions `hide`, `stand`, `potion`, and `initiative-swap` are not yet exposed. Reaction UI is generic; Alert needs specific wording once the engine implements it.
- Attack options for thrown weapons, extra Light attack, and conditional inspiration are authored but their full contract/engine mapping was still changing. Free Magic Initiate casting and feature target/mode behavior likewise require real UI exercises. The rules agent explicitly reported Alert/Inspiration/Tactical Mind branches and some thrown/Nick/free-cast mappings unfinished. Tactical Mind search controls are not implemented.
- No completed four-episode browser playthrough, actual level-up confirmation/advance, paid entitlement consumption, signed webhook checkout, failure/defeat presentation, or paid campaign completion UI validation yet.
- Hero/episode artwork is integrated, but episode card crops are visually similar at current ratios. Later composition polish should give each chapter a distinct crop. Tactical rendering needs richer placed landmarks, stronger movement/range cues, effects, target highlighting, and visual review of all four episode maps. The art module exposes landmark helpers but tactical placements are not integrated.
- Tactical backing tiles are integer32 source pixels with nearest-neighbor CSS rendering; exact crisp device-pixel mapping at fractional DPR needs further work. Camp scenes use physical backing dimensions and integer art scaling. Reduced-motion paints static frames but loops still run; idle-render optimization is pending.
- Some transport errors still arrive as plain localized strings through `onError`; `onAck` uses the shared rule-error renderer. Review duplicate notices and auth errors in both locales. Form focus restoration is implemented; dialogs closing on unrelated campaign broadcasts deserves a regression test.
- Art screenshots and test traces are local artifacts, not automatically part of git backup. Preserve selected captures separately if needed, or regenerate after restore.

Do not overwrite teammate-owned service/rules/art/contracts while resuming. Read their checkpoint documents first and run the new browser smoke after syncing schemas.
