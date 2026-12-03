# Lantern Road: world-first visual direction

Date: 2026-12-03. Status: a focused Reedwake scene and adventure-layout implementation is authorized for evaluation. This is not final art approval. Art design has the same acceptance weight as the rules, reliability, and multiplayer systems.

## Why the current direction is falling short

The current game is organized like a web dashboard. The world is a framed widget among large headings, cards, navigation, and logs. More icons and tile variations improve individual details but do not change that hierarchy.

Evidence inspected:

- `test-results/campaign-ui/03-camp-desktop.png`: the live camp occupies about 320×160 pixels, approximately 3–4% of the captured page. Large selection cards and invitation controls carry more visual weight than gathering with friends.
- `07-combat-desktop.png`: the map occupies roughly a quarter of the full-page capture. Objectives separate the battlefield from the action bar. The player cannot keep the world, turn context, and controls together without scrolling.
- `home-desktop-viewport.png`: the atmospheric generated illustration promises a richer world than the sparse geometric chapter canvases underneath it. Different chapter compositions alone do not close that quality gap.
- `crossing-light-combat-desktop.png` and `crossing-light-combat-mobile.png`: the latest working NPC silhouettes, target cues, zoom, and pan improve clarity. However, the desktop capture is scrolled away from its chapter context; mobile spends much of its screen on navigation, a title, turn strip, zoom controls, and the action dock. The larger map is still squeezed between interface bands.

These area estimates come from visible screenshot bounds, not an automated viewport coverage measurement. The newer actual-play captures include the resumed art code; older captures are retained as before evidence.

The scene itself has another problem: a uniformly rectangular tree border, a straight single-tile channel, regularly repeated ground patches, and lighting that barely shapes the place. A decorative ferry inserted into a safe blocked forest cluster is technically unobstructive but geographically unconvincing. Scene composition must respect the story and actual terrain together.

## What the references teach

The full source comparison lives in [competitor-study.md](competitor-study.md). Reference screenshots are research material under `/tmp`, not game assets.

**Sea of Stars:** the official exploration screenshot uses a quiet readable path, dense darker foliage at the edges, vertical rock faces, and distant atmosphere. Characters occupy the traversable space clearly. Its combat image keeps the illustrated battlefield dominant while compact party information and a contextual menu sit near the action. Learn the hierarchy and depth; do not imitate its characters or expensive rendering pipeline.

**Wildermyth:** the official console screenshots make the selected character unmistakable through a strong outline and floor marker. Portraits, scenery, and controls share a material language. An action explanation appears when choosing its target. The level-up screen celebrates the character before presenting choices. Learn the attachment and contextual information; do not add permanent card clutter to the battlefield.

Inspected originals: [Sea of Stars official press kit](https://sabotagestudio.com/presskits/sea-of-stars/) (`World-2-coop`, `Combat-4-launch`); [Wildermyth official console publisher](https://www.aurochdigital.com/wildermyth-console-edition) (`COMBAT_07`, `COMBAT_04`, `LEVELUP_01`). Downloaded screenshots are in `/tmp/lantern-road-design-research/`; full-resolution Sea of Stars requests returned 403, and the press page's official thumbnail variants succeeded. No claim of hands-on competitor playtesting is made.

## The original direction

The user requested a per-player switch between the atmospheric pixel direction and a simpler illustrated tabletop direction after reviewing the original concept. Provide both presentations over the same game state. The local preference persists and may change mid-session without altering a campaign, turn, target coordinate, or another player's preference. Tabletop uses a distinct paper/ink map and token treatment with the same readable roles and interaction cues. Atmospheric mode retains the native pixel renderer. The common scene-led layout and accessibility requirements apply to both.

Make the game feel like a little inhabited place the party enters together: a warm communal light, a cool river, people who live and work there, and a readable path toward the next choice.

Preserve the 16-pixel gameplay contract. Keep the source-matched adventurers, class equipment, original civilian roles, creatures, and fixed icon vocabulary as reusable foundations. Keep the generated panorama for title and chronicle illustration. Do not use it as evidence that tactical art is finished, or make every surface a crop of it.

### A single world-focused adventure screen

- Put the map, current turn, party condition, and primary actions in one viewport. Keep a compact top bar, a small party strip, and an action dock immediately beside the world.
- Collapse the journal, objectives, and private purpose into clear drawers or dialogs. Show one current objective and one recent consequence in the main view. Preserve complete information behind an explicit control.
- Prioritize active choices. Secondary actions may expand from a labeled control. Explain range, cost, and disabled reasons at the selected target; do not make players infer the cause from a distant log.
- On mobile, retain readable map scale and pan to the active character. A separate overview may fit the whole map. The action dock must reserve layout space rather than cover targets.
- Maintain keyboard alternatives, accessible target lists, 44-pixel touch controls, and readable Chinese text. Compact layout must not mean smaller text or hidden actions.

### Reedwake as the first art-quality scene

Author one convincing place before producing more chapter assets. The ferry and landing are the main environmental landmark. The camp is a secondary warm focal point, and the crossing lamp points toward the next objective. NPC work areas and mooring props support those anchors.

Use the real water cells and their neighbors to shape shoreline edges. Water may vary within its blocked cells; bank texture must not suggest an impassable barrier on a walkable cell. Put the skiff on water, boardwalk ground on existing traversable landing cells, and opaque large objects only where collision agrees. Keep target cells open and recognizable.

Vary foliage in clustered groups with quiet gaps around paths, rather than filling every edge with an identical icon. Use darker peripheral foliage, a few foreground silhouettes, shoreline highlights, restrained reflections, and localized camp/lantern light to establish depth. Light should guide attention without washing out character colors or target outlines. Most playable ground should remain visually quiet.

The goal is a cohesive native-pixel scene, not maximum decoration density. A stronger bank silhouette, a meaningful landing, and one carefully placed light are more useful than dozens of unrelated props.

### Party presence

The player should recognize their adventurer in the world and in the interface. Preserve the same sprite and equipment layers across both. Use larger selected-character presentation at camp and milestone moments. Distinct civilian silhouettes must remain visibly separate from adventurers. Do not introduce unrelated high-detail portraits until their identity can be reconciled with the actual characters.

## Evaluation gates for this focused pass

These are targets to evaluate, not results already achieved.

1. In a 1440×900 capture, the battlefield is the dominant visual surface; the player can see their actor, turn context, target feedback, and primary actions without page scrolling. Aim for at least 60% world coverage of the content viewport, counting actual rendered scene pixels and excluding letterboxing or empty canvas margins; judge the actual composition rather than treating the percentage as sufficient.
2. At 390×844 and 320×720, current actor and selected target remain readable at useful scale; the action dock does not cover them. No tiny whole-map view is required for ordinary targeting.
3. Without reading the journal, a viewer can point to the river, ferry landing, camp, travelers, and crossing light. Decorative silhouettes never contradict walkability.
4. The selected actor and target remain identifiable in a grayscale review and at DPR 1, 1.25, and 2. Role cues have shape and keyline support; color alone does not carry meaning.
5. Capture actual exploration, targeting, attack resolution, and an NPC interaction. A static reference canvas cannot substitute for these states.
6. Compare the new scene against the previous actual-play capture at equal viewport size. Assess composition, character presence, material consistency, focal lighting, information hierarchy, and action clarity together.
7. Record remaining weaknesses candidly. Passing rendering tests, producing assets, or satisfying numerical targets is not human visual sign-off. Outside-player readability and art preference sessions remain separate release evidence.
8. Measure at least 4.5:1 contrast for ordinary text, including English/CJK copy and compact action controls, in both presentations. Grayscale target recognition does not establish text contrast.
9. Present a native gameplay reference at the same viewport size as the concept for explicit user visual review. Record the remaining gap in character presence, scenery, and animation. Do not treat a larger map container as proof that the aspirational art target is reached.
10. Verify presentation switching in two clients: each retains its own choice after reload, and changing style leaves campaign version, turn, resources, and authoritative positions unchanged. Validate targeting and keyboard access in both modes.

The preserved one-cell channel is a canal-landing composition, not the broad ferry shore shown in the concept. Reaching that geography requires a separate reviewed content-map revision with collision, reachability, and encounter regressions. Decoration within current cells cannot deliver that change.

The broader M1 art work remains pending beyond this slice: redesigned camp/lobby, character selection, tactical encounter, consistent portrait/sprite identity, and usable animation coverage. Include all of these in the measured two-day production benchmark and independent visual review.

## Scope and retained work

Implement the first Reedwake scene and world-first adventure screen now. Reuse the safe renderer APIs, original icon family, six civilian roles, six story-prop types, seven creatures, and consistent equipment layers. Defer further broad chapter illustration or decorative production until this first scene is convincing. Current assets remain available; no competitor artwork is incorporated into the game.

The current source mix remains one accepted CC0 family plus one accepted generated static family, with authored code-rendered art tracked separately. Neither this design study nor the earlier integration sample establishes the planned two-day production benchmark or a preferred 75/25 asset ratio.
