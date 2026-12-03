# The Lantern Road — competitor and visual-reference study

Research date: 2026-12-03. This study responds to the concern that the current UI is not attractive enough. Art and interaction quality have equal weight with the rules engine in the [implementation plan](../plans/reconstruction-plan.md).

## Decision and player preference

Build the play screen around an inhabited fantasy scene. Put the party and the next meaningful choice around that scene. Keep the chronicle, full resource inventory, and objective details available on demand.

The user reviewed the concept and requested a player-selectable switch between **atmospheric pixel fantasy** and **a simpler illustrated tabletop** presentation. Both use the same world, coordinates, actors, rules, and interaction layout. The preference belongs to each player's browser, persists across reloads, and can change during play without issuing a campaign command. Members of the same party may choose differently. The tabletop presentation needs its own paper/ink map and token treatment; a palette swap alone is insufficient.

The present problem is larger than a color palette: the interface gives almost every panel equal emphasis, while the small repeated terrain tiles provide little sense of place. The detailed title illustration also promises a different level of finish from the playable world. More borders, icons, or chapter thumbnails will not resolve that gap.

Start with one authored Reedwake scene and one revised play layout. Evaluate that vertical slice before applying the treatment to every chapter. See the [visual direction and acceptance criteria](lantern-road-visual-direction.md).

An [original art-direction concept](concepts/reedwake-direction.png) illustrates the intended atmosphere and hierarchy. It is explicitly labeled **not gameplay**: its richer characters, perspective, and terrain are a design target, not assets already implemented in the native tile renderer. [Provenance and limits](concepts/provenance.json) accompany it. Actual before/after play captures are kept separately in `evidence/`.

## Evidence and limits

We inspected official gameplay screenshots and developer/publisher material, alongside actual desktop and Chinese mobile captures from this repository. This is a visual and interaction-design review, not a hands-on competitor usability test. Published screenshots establish visible presentation; they do not establish conversion, retention, accessibility compliance, mobile behavior, or current feature reliability.

Friends & Fables is the closest product comparison. For the King II and Wildermyth are cooperative/tactical experience references. Solasta supplies rules-communication examples. Sea of Stars is an art benchmark, not a like-for-like browser AI RPG competitor. Dates below describe the material inspected; older screenshots are not presented as the latest build.

## What we learned

| Reference | Observed evidence | Application to The Lantern Road |
| --- | --- | --- |
| **For the King II** | Official screenshots stage a readable battle area inside a coherent diorama, with distinct figures and dense environmental margins. Its May 2025 UI update describes collapsing the ability menu after selection, dimming irrelevant HUD details, and clearer turn/target feedback. | Give the world the dominant area. Keep the active action and turn obvious; reduce persistent secondary information. Surround playable terrain with authored scenery that belongs to the location. |
| **Wildermyth** | Console screenshots show expressive character cutouts, recognizable portraits, a selected-figure outline, and contextual action explanations. World art, cards, portraits, and framing share a paper-theatre material language. The level-up view makes the character prominent. | Make the same character recognizable in camp, combat, and advancement. Use stronger poses and silhouettes. Treat camp and growth as character moments. Keep our own pixel-world language consistent across screens. |
| **Solasta II** | The January 2025 combat article shows target-local advantage/disadvantage explanations and optional roll detail. The developers explicitly identify information hidden across logs and icons as a problem for new players. | Show the selected target, resource cost, range, and actionable reason for an unavailable choice at the decision point. Keep detailed rolls in the journal. Do not display invented hit probabilities unless the server can supply accurate previews. |
| **Friends & Fables** | March/August 2025 examples separate narrative from explicit condition, resource, and encounter-state records. April's input redesign reduces permanent controls and distinguishes player conversation from GM progression. Its current site presents an integrated AI GM, maps, and world-building product. | Preserve visible, trustworthy action results and the relationship between narration and state. A text-led layout serves that product; our prepared cooperative adventure needs a larger playable world. Put one clear next-turn/action control near the scene. |
| **Sea of Stars** | Official world and combat images use layered cliffs/foliage, readable paths, foreground/background separation, and restrained edge HUDs. A small light source or large creature anchors each composition. | Author landmarks, paths, depth, and light together. Maintain quiet, readable walkable ground and more detailed scene margins. Use this as a quality reference; its production scale is not our current delivery capacity. |

These are design inferences from the evidence, not claims that any one competitor has solved every problem. In particular, Wildermyth's controller layouts and Sea of Stars' compact menus cannot be transferred directly to a bilingual touch interface.

## Proposed screen hierarchy

1. **Place:** the river crossing, campfire, characters, and current threat are the first things seen.
2. **Situation:** a compact chapter/turn label, party health, selected figure, and current objective explain what is happening.
3. **Choice:** one nearby action area shows the selected action, target, and relevant resources. Reactions remain prominent when a response is required.
4. **Detail:** journal history, private objective, complete resources, and secondary actions open when requested. None are removed from keyboard or touch access.

For desktop, replace the permanent three-column dashboard with a wide scene and a compact party presentation. For mobile, shorten the navigation/title stack, keep the map large enough to pan and target, and let secondary commands expand. Do not solve crowding by shrinking text or hit targets.

## First implementation slice

- **Reedwake art:** make the shoreline, ferry, light sources, foliage, and foreground framing a deliberate composition. Match decoration to actual river/blocked terrain so the image accurately communicates traversal. Preserve the gameplay grid and authoritative collision data.
- **Play layout:** move the map and action controls together; reduce the permanent journal/objective footprint; keep the current turn and reaction visible. Preserve zoom, pan, keyboard operation, translations, and reconnect state.
- **Character identity:** keep class silhouettes and role cues readable at the actual play scale. Full expressive portraits and animation remain a separate production task; a larger generic token is not a completed character-art pass.
- **Evidence:** capture exploration and combat at desktop and Chinese mobile sizes, inspect actual viewport screenshots, and rerun the real multiplayer browser journey and accessibility checks. Keep the earlier checkpoint images for comparison.
- **Presentation switch:** verify both modes at actual play scale, localized selection, persistence, independent choices in two clients, unchanged campaign version/state, and equivalent targeting/keyboard behavior.

This slice does not certify production art, finish all scene art, or replace the planned human playtests and art-production benchmark.

## Review criteria

In a five-second first look, a reviewer should be able to identify the location's landmark, their character, whose turn it is, and the next available interaction. At normal desktop size the world and the primary action must be visible together without scrolling past objective cards. At 390 px the player must retain a useful map window and reachable controls; all frequent controls retain 44 px targets. Check 320 px, Chinese text, 200% zoom, keyboard focus, reduced motion, and non-color target cues.

Review visual quality separately from functional checks: scene composition, depth, lighting, silhouette, material consistency, and the match between title art and in-game art. Review each mode independently. Passing automated checks alone is insufficient evidence of attractiveness. Require normal text contrast of at least 4.5:1 in English and Chinese in both presentations.

The current map has a one-cell water channel. Keeping collision unchanged can produce an improved **canal landing**, but it cannot realize the broad ferry shore in the concept. A future geography revision needs explicit content work and reachability/encounter tests. Before claiming this pass meets the visual target, present a native gameplay screenshot at the same viewport size for user review; the concept is not that evidence.

## Sources

- For the King II: [official publisher gallery](https://curvegames.com/our-games/for-the-king-ii/); [official UI Refresh Update, 2025-05-07](https://steamcommunity.com/games/1676840/announcements/detail/532097944415895611). Gallery images inspected include `2-FTK-Steam-Screenshot.png`, `4-FTK-Steam-Screenshot.png`, and `5-FTK-Steam-Screenshot.png` from the publisher's uploads.
- Wildermyth: [official console publisher page and gallery](https://www.aurochdigital.com/wildermyth-console-edition). Inspected combat images 04/07 and level-up image 01 supplied on this page. These are console examples.
- Solasta II: [Dev Update #05: Back to Combat, January 2025](https://www.solasta-game.com/news/190-dev-update-05-back-to-combat). Inspected the advantage and tooltip comparison images; the article identifies them as pre-alpha material.
- Friends & Fables: [current product presentation](https://fables.gg/); [Combat V3, 2025-03-29](https://fables.gg/patch-notes/combat-v3); [input redesign, 2025-04-15](https://fables.gg/patch-notes/input-bar-redesign-player-chat-mode-toggles); [Combat V4, 2025-08-01](https://fables.gg/patch-notes/combat-v4). V4 encounter-note/resource and April input screenshots were also inspected. [February 2026 development log](https://fables.gg/patch-notes/development-log-2601) discusses subsequent foundation work, so the 2025 examples should not be read as a current architecture assessment.
- Sea of Stars: [official Sabotage press kit](https://sabotagestudio.com/presskits/sea-of-stars/). Inspected the world/co-op and `Combat-4-launch` images at the available official thumbnail resolution; no fine-detail claims depend on unavailable full-resolution files.

Reference images were downloaded to temporary research directories for inspection. They are not game assets and are not copied into the shipped product. Original project screenshots and our own renderer output may be retained as implementation evidence.
