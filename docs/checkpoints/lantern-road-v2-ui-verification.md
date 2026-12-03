# Lantern Road v2 UI verification — 2026-12-03

This supersedes the UI implementation gaps listed in the December 2 checkpoint. It records a first visual pass, not a completed art benchmark or a human playtest result.

## Implementation

The playable world now leads the screen. A compact chapter and current-turn header, a horizontal party strip, and one adjacent action dock replace the three persistent dashboard columns. Character resources, objectives, and the bilingual journal/private goal open in native dialogs. Secondary actions expand on demand. The mobile map scrolls at a default 48 CSS pixels per cell, with a separate zoom-control rail so controls do not cover actors. Arrow keys select map cells and Enter acts; native form controls provide other targeting paths. Browser zoom remains available.

Each player can choose atmospheric pixel fantasy or illustrated tabletop in the play menu or the Presentation footer control. The preference is saved only in this browser, scoped to confirmed account and server; it is never sent as a campaign command. Pixel is the default. Tabletop uses separate parchment/ink terrain, illustrated role tokens and portraits, and matching paper UI framing. Both modes share the same map coordinates, rules, game state and controls.

Catalog-backed controls now include class features and modes, spells and slots, multi-target selection, Healing Word's free daily cast, Guidance skill, condition choices, thrown and Light attacks, Inspiration/Tactical Mind choices, healing allocation, authored checks/Fast Hands, traversals, pickup, stand, potion, initiative swaps and reactions, Champion free movement, resting and waiting. The server remains authoritative for availability, distance, sight and resources. Range and conditions are visible before submitting a target; errors remain visible until dismissed or the next successful state update. Irrelevant spell-slot rows are hidden from fighters.

Pilot analytics require an explicit saved opt-in and can be withdrawn. Checkout uses the real pilot API and a stable request identifier. A success query never unlocks a campaign; only signed provider fulfillment and server-side advancement consume a purchased run.

## Automated evidence

Command: `node tools/campaign-ui-smoke.mjs` (also `npm run test:campaign-browser`). It launches an isolated real server with three separate browser accounts and all three presets. The payment provider is intercepted only by the test-process preload; the application still uses the real checkout, signed webhook and entitlement pipeline.

`tools/campaign-browser-driver.mjs` performs game mutations through rendered buttons, selects, dialogs and keyboard input. Page evaluation reads the public viewer snapshot to plan subsequent actions; it does not inject campaign state or send hidden game commands. The journey completes the free prologue and three paid episodes, accepts actual initiative/reaction prompts, rests, confirms milestone advancement, reaches level three, downloads the ending chronicle, checks the saved library and signs out.

The harness also checks local style isolation, unchanged campaign version when switching and reopening, persisted style after authenticated reload, both locales, 320-pixel layout, 200% browser CSS zoom, and no horizontal document overflow. Each named primary screen runs the shared axe AA audit and the frequent-control 44-pixel target check. Actual viewport captures accompany full-page screenshots. The result artifact is deleted at startup and replaced with either a timestamped failure or success, preventing stale checkpoint evidence.

Full frozen two-mode journey passed at **2026-12-03T16:33:33.748Z** in **358 seconds (5m58s)**: 337 rendered UI commands, 206 moves, 28 interactions, 21 attacks, 9 casts, 3 class features, 7 initiative swaps/reactions and 10 rests. All four real episodes completed at levels 1, 1, 2 and 3. See ignored local `test-results/campaign-ui/result.json`; do not interpret old numbered checkpoint screenshots as current evidence. The existing 15-minute CI browser timeout is sufficient for this measured run plus legacy smoke.

A subsequent bounded review fixed pixel movement overlays being covered by authored scenery, hid End Turn outside combat, and made the private-goal disclosure at least 44 pixels tall. A separate scoped real-server check validates these UI-only changes, presentation persistence/focus, two keyboard moves and selected-target controls without replacing the full-journey evidence:

```sh
DND_CAMPAIGN_UI_SCOPE=presentation DND_CAMPAIGN_SHOTS_DIR=test-results/campaign-presentation node tools/campaign-ui-smoke.mjs
```

Scoped follow-up passed at **2026-12-03T16:34:36.184Z** in **31 seconds**, including two authoritative keyboard moves, independent persisted presentation, menu focus return, no End Turn during exploration, and zero axe/touch failures on its captured controls. Pixel movement-overlay and selected-target screenshots were visually inspected after the fix. The main harness now chooses an isolated dynamic port and waits for its own child server's listening message, preventing an interrupted earlier server from contaminating fixture/payment evidence.

Named current evidence includes `pixel-play-desktop.png`, `tabletop-play-desktop.png`, their `mobile-zh` counterparts, `presentation-menu-tabletop.png`, the resource/objective/journal dialog captures, and each episode's actual desktop/mobile viewport and combat captures. The scoped folder adds visible movement-overlay and selected-target captures.

## Visual inspection and remaining limits

Reviewed actual world-first desktop/mobile play and tabletop desktop/mobile play. The party and actions remain in the same viewport as the map, with no fixed dock covering the map. The tabletop view is materially distinct from the pixel renderer. Pixel art uses integer physical tile sizes at DPR 1, 1.25 and 2; reduced-motion mode redraws only when invalidated.

The 1440×1000 desktop stage is approximately 630 pixels high, but the actual rendered world is about 1014×624 pixels with side margins: roughly 44% of the full viewport. This is not evidence that the plan's 60% world-coverage target has passed. Framing and authored scene fidelity remain a design iteration, especially the simple canal/field composition. The two styles are bounded first interpretations of the chosen directions.

The browser policy exercises real core actions and progression; it does not claim every catalog option was exercised in a browser. Rare spell/feature/condition combinations and optional routes/checks have engine/contract coverage and still need targeted human UI review. Canvas legibility, visual appeal, pacing, difficulty, immersion and willingness to pay are not established by axe or automated play. The validation packet remains the place to record human observations.
