# Lantern Road art production

Art design carries the same acceptance weight as the rules and systems. Passing code tests does not constitute visual sign-off. This implementation establishes inspectable art, a source trail, and reproducible reference scenes; human art direction, outside-player preference testing, and a sustained production benchmark remain open.

## Beyond Reedwake v4

[Play and inspect the three chapters](../design/evidence/beyond-reedwake/). The party now crosses an orchard held together by timber and ropes, works among brass rain wells and climbs to lanterns on a ridge above the clouds. The orchard uses irregular paths and drifting leaves. Clockwork hands and reversed rain show what happened at the valve. Each lantern opens separately and the final flight of seeds follows the road pattern the party chose.

The later cast has nine articulated townspeople and six creature designs. The [studio lineup](../design/evidence/beyond-reedwake/travelers.webp) shows their silhouettes without the terrain. During play their clothes, equipment and movement distinguish roles. The original rigged heroes and their portraits carry through the campaign.

Review focused on the smaller silhouettes at play scale, markers over faces, rails across walkable cells and legibility at camp. The resulting changes include individual cutaways on the rain frames and lamps, a lower edge at two hearths, a clearer camera angle at the orchard and a separate ground layer in software mode. The application follows the system preference for reduced motion. First-time players and physical mobile hardware remain important checks.

## Reedwake v3 · 2026-12-30

The [playable crossing](../design/evidence/reedwake/) opens on a three-dimensional camp. The same figures enter the grid and come back to the fire with the result of the oil decision. The fire, light reflected along the river and lit landing give the player a route to follow. The camera pulls back for tactics, rotates around foreground obstructions and moves in closer to see faces and equipment.

The [six rigged miniatures](../../public/assets/campaign/reedwake/README.md) total 3,152,436 bytes. Their matching portraits total 272,210 bytes. The three [music and ambience tracks](../../public/assets/campaign/sound/README.md) total 2,810,148 bytes. These are file sizes on disk. Transfer cost, decoded memory and sustained frame rates depend on the device. See [source credits](../../public/assets/campaign/CREDITS.md), [runtime and fallback behavior](../design/diorama-runtime.md) and the [older visual target](../design/concepts/reedwake-direction.png).

Players can keep pixel or tabletop presentation throughout their own campaign. In the [live comparison](../design/live-art-comparison.md), four views include a fourth storybook treatment. Look for legibility at the far bank, a clear distinction between a reachable square and an occupied square, and a visible response to the ember, oil and beacon. Human visual review remains open.

## Earlier pixel and illustrated work

The visual promise is a small warm light in a cool, inhabited world. The palette uses midnight navy, muted forest, blue water, cool stone, amber, and cream. Five camp cups, a distant answering lantern, ferry mooring ropes, living orchard roots, collected rain, and airborne seeds communicate the original campaign premise. Avoid making the final game look like a generic dungeon merely because the licensed base pack is a dungeon kit.

The unchanged 16-pixel-native DungeonTileset II v1.7 atlas by 0x72 supplies three Human silhouettes and selected props. Fighter uses `knight_f`, Rogue uses the masked/hooded `doc`, and Cleric uses `knight_m`. Portraits enlarge those exact gameplay regions, retaining identity. A shared authored equipment layer now supplies the Fighter's blade, Rogue's bow, and Cleric's mace and shield emblem in both portraits and gameplay; the source atlas remains unchanged.

Authored rendering supplies four civic landmarks (ferry, living raft orchard, rain clockhouse, sky seed vigil), seven original creatures matching every content definition, outdoor terrain, props, camp lighting, and 21 SVG icons. `drawTile(...,{episode})` gives outdoor episodes meadow/forest or highland identities; the clockhouse retains stonework. The optional landmark layer must occupy reserved scenery cells so it never hides a target.

One accepted generated panorama connects all four locations. It is used for static editorial illustration, not gameplay sprites or identity portraits. Text remains HTML outside the image. Chapter crops use the same panorama at focal points 7%, 38%, 73%, and 100%; this is one source family, not four independent commissions.

## Sources and licensing

Creator page: <https://0x72.itch.io/dungeontileset-ii>. The page states “You can use this tileset for whatever you like (CC-0)” and lists Creative Commons Zero v1.0 Universal. The free creator download supplied `0x72_DungeonTilesetII_v1.7.zip`; the original atlas, named tile coordinates, readme, and official CC0 legal text are retained locally. `public/assets/campaign/sources.json` records archive and atlas checksums, source URL, native grid, generated-image checksum, and authored supplements. Download tokens and temporary request files were not included in the repository.

The CC0 atlas is unchanged. Authored game-rendering code and icon shapes follow the repository MIT license. The generated panorama is labeled generated project output, never relabeled as CC0 or as part of 0x72's work. Public credit details are at `/assets/campaign/CREDITS.md`.

## Observed production sample

This was a short integration sample on 2026-12-02, not the planned two-day comparative benchmark. One creator pack archive was accepted, with one unchanged atlas integrated. The local atlas checkpoint is 09:42 UTC. One generated panorama was requested, inspected, and accepted on its first attempt; the tool reported 43.9 seconds for generation, and the copied-file checkpoint is 09:56 UTC. These timestamps do not measure continuous labor, complete procurement time, or total art-production cost.

The accepted external families are one free licensed pack and one generated static illustration: 1:1 by family count. Authored code-rendered supplements are a separate category. This denominator says nothing about visible pixel coverage, file count, labor, quality, or a sustainable 75/25 split. No optimum ratio or full two-day result has been established.

## Verification and artifacts

Run `node tests/campaign/art.test.mjs`: five tests cover source checksums/grid, exact portrait/gameplay crop matching and animation frames, pixel-coordinate rendering and reduced motion, all seven creature/all four episode coverage, and safe fixed SVG markup. Tests passed after the last art changes.

Run `CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/render-campaign-art.mjs` when Chromium is installed, or omit that environment variable for Playwright's installed Chromium. The tool renders seven scenes across DPR 1, 1.25, and 2. All 21 checks passed. `public/assets/campaign/reference-scenes/verification.json` records backing dimensions and smoothing state; it is not a frame-rate benchmark. Reference PNGs:

- `camp.png`: ferry camp, source adventurers, authored props and warm/cool lighting.
- `characters.png`: three source-matched portraits.
- `encounter.png`: crossing encounter and original Wicklings.
- `walking-orchard.png`, `rain-clockhouse.png`, `sky-seed-vigil.png`: episode landmarks and original foes.
- `creature-lineup.png`: all seven original creature silhouettes.

Assistant visual inspection accepted the generated panorama and the latest ferry camp composition. Browser captures from the integrated client are in `test-results/campaign-ui/`; latest full-flow captures are owned by the UI implementation. At the checkpoint, the expanded episode reference renders passed technical checks, but a final individual visual inspection of every expanded image and refreshed desktop/mobile play capture was still pending.

## Remaining visual gates

- Refresh actual desktop and mobile gameplay after episode-aware terrain/landmark integration; inspect targeting readability, scroll/scale behavior, enlarged portraits, and high-DPR canvas sharpness.
- Inspect all seven reference images individually; review whole-party identity consistency and creature distinction at tactical size.
- Confirm the generated illustration is integrated in the intended hero/chapter/chronicle surfaces with readable text and correct mobile crops.
- Conduct human art-direction review and outside-player preference/readability sessions with art weighted equally to system acceptance.
- Run the real time-boxed comparative sourcing/cleanup benchmark, recording elapsed labor, rejected attempts, revisions, accepted deliverables, and repeatability before choosing a long-term asset ratio.

## 2026-12-03 visual review and revised direction

The user found the interface unattractive. Technical rendering checks did not close the visual acceptance gate. The current decision is documented in [the revised visual direction](../design/lantern-road-visual-direction.md): focus on one convincing Reedwake scene and a world-first adventure layout before broadening production art.

Individual assistant review covered camp, class portraits, all three later-episode encounter references, crossing encounter, creature lineup, all four new chapter compositions, civilian lineup, target cues, and the original launcher icon. The new chapter compositions are distinguishable, but their sparse geometry still falls short of the atmosphere in the generated illustration. They remain prototype assets. The official Sea of Stars and Wildermyth screenshots were downloaded into `/tmp` for visual research only; none is shipped in the game.

The authored Reedwake pass replaces repetitive ground stamps with quiet continuous grass, intentional paths and a camp clearing. A skiff occupies existing blocked water cells, a work shelter occupies the existing blocked grove, and boardwalk ground connects existing traversable landing and crossing cells. Two hand-placed canopy clusters replace independent square tree stamps. Shoreline contours follow real water cells; subdued light marks the camp and crossing lamp. The map data and walkability do not change. Conditional placement skips opaque features if those source cells change later.

There are now six civilian roles, six story-object silhouettes, original app icons, and shape-coded role/selection cues. Relative luminance contrast against the cues' dark keyline is 12.63:1 (party), 11.35:1 (enemy), 13.17:1 (NPC), 11.52:1 (object), and 16.00:1 (selection). These are cue-color measurements, not claims of whole-screen accessibility.

`tools/render-campaign-art.mjs` now produces fourteen reference compositions across three DPR settings, plus 192/512 launcher and maskable icons. `reedwake-tactical.png` uses the real episode's terrain/NPC/prop/encounter coordinates as a renderer fixture; it is not a screenshot of a human gameplay session. The latest actual-flow captures are maintained separately under `test-results/campaign-ui/crossing-light*.png`. Updated art tests also verify source coverage, role/prop mapping, contrast, unchanged terrain, and safe omission of the skiff/shelter after terrain changes.

The previous checkpoint's unresolved review items remain release gates where not explicitly replaced by newer evidence. In particular, a clearer layout and the Reedwake prototype must be judged in actual play; they do not establish visual equivalence to the aspirational concept or external-player acceptance. The source-family ratio and unperformed two-day benchmark remain unchanged.

## Player-selectable presentations

The user subsequently requested both an atmospheric pixel fantasy presentation and a simpler illustrated tabletop presentation, chosen independently by each player. `public/js/campaign-tabletop.mjs` implements the latter as separate vector geometry: parchment terrain, inked water and vegetation, illustrated circular role tokens, and diagrammatic landmarks. It is not a filter over the atlas. The pixel renderer and the tabletop renderer share content IDs and map coordinates; neither mutates campaign state. The UI owns local preference persistence and the switch.

The comparison artifacts are `tabletop-reedwake.png`, `tabletop-camp.png`, and `tabletop-characters.png` beside the corresponding pixel references. All three tabletop references were individually inspected: they form a deliberately simpler board presentation with readable class/role silhouettes. The renderer tool now exercises seventeen compositions across three DPR settings (51 checks), plus the launcher icons. Nine art tests cover both rendering paths, original content coverage, unchanged state, conditional scenic placement, and source provenance. Actual UI switching and independent per-player persistence are verified by the UI flow tests rather than inferred from these standalone references.

The atmospheric option remains an early production scene. Its authoritative map has a one-cell canal; a broader, layered riverside resembling the concept requires a future content-map redesign with equivalent gameplay validation. Cosmetic scenery alone cannot bridge that gap. The concept remains clearly labeled aspirational and is not presented as captured gameplay.
