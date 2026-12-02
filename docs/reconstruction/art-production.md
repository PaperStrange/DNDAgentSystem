# Lantern Road art production

Art design carries the same acceptance weight as the rules and systems. Passing code tests does not constitute visual sign-off. This implementation establishes inspectable art, a source trail, and reproducible reference scenes; human art direction, outside-player preference testing, and a sustained production benchmark remain open.

## Direction and implemented coverage

The visual promise is a small warm light in a cool, inhabited world. The palette uses midnight navy, muted forest, blue water, cool stone, amber, and cream. Five camp cups, a distant answering lantern, ferry mooring ropes, living orchard roots, collected rain, and airborne seeds communicate the original campaign premise. Avoid making the final game look like a generic dungeon merely because the licensed base pack is a dungeon kit.

The unchanged 16-pixel-native DungeonTileset II v1.7 atlas by 0x72 supplies three Human silhouettes and selected props. Fighter uses `knight_f`, Rogue uses the masked/hooded `doc`, and Cleric uses `knight_m`. Portraits enlarge those exact gameplay regions, retaining identity. The two armored presets currently differ chiefly by their plume and class framing; stronger original accessories or silhouette separation remain a possible refinement, subject to visual review.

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
