# Lantern Road art sources

The [Reedwake figures](reedwake/README.md) are original Blender models with skeletal animation. Their studio renders supply the 3D portraits. [The music and environmental tracks](sound/README.md) were generated for this project with OpenAI Sound. The score and recordings are separate from the sprite license. The interface uses locally hosted Alegreya and Cinzel with the original [Alegreya](type/alegreya-OFL.txt) and [Cinzel](type/cinzel-OFL.txt) license notices.

The three later chapters use original, AI-assisted 3D geometry and animation authored for this repository. See [the articulated cast](../../js/campaign/travelers.mjs), [story landmarks](../../js/campaign/landmarks.mjs), [terrain](../../js/campaign/provinces.mjs) and [water and cloud shaders](../../js/campaign/estuary.mjs). These parts use the project MIT license.

DungeonTileset II v1.7 is by [0x72](https://0x72.itch.io/dungeontileset-ii), dedicated under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The creator says, “You can use this tileset for whatever you like (CC-0).” The downloaded atlas, named coordinate list, and readme are unchanged. Local legal text is in `licenses/CC0-1.0.txt`; exact checksums and retrieval metadata are in `sources.json`.

The game uses original atlas crops for three Human adventurers and their matching sprite-derived portraits, stone terrain, and selected props. Outdoor landscape, ferry/orchard/clockhouse/vigil landmarks, seven original creature silhouettes, scene composition, and SVG icons are project-authored, AI-assisted code under the repository MIT license. These supplements are not claimed to be 0x72 assets.

The illustrated tabletop option is an independent original vector/ink renderer in `public/js/campaign-tabletop.mjs`, also under MIT. Its parchment terrain, circular character tokens, and diagrammatic landmarks do not reuse or recolor the source atlas. The launcher icon sources under `icons/` are original project-authored SVGs. Presentation choice does not change campaign rules or coordinates.

`lantern-road-key-art.png` is an original generated static panorama produced with OpenAI image_gen on 2026-12-02. It is a project asset, not part of the CC0 pack. Its manifest records the prompt brief, exact checksum, one generation attempt, and assistant visual inspection. Its finer illustration texture is not used as a tactical sprite atlas. Pixel portraits use gameplay sprites.

`reference-scenes/*.png` are screenshots of the actual Canvas2D renderer, reproduced by `tools/render-campaign-art.mjs`. They contain both the CC0 source art and the authored rendering supplements described above.

The live diorama uses Three.js 0.187.0, copyright the Three.js authors, under MIT. Core browser builds are unchanged; the vendor manifest records the renderer, loader and skeleton utility add-ons with browser-compatible imports. The complete license and exact checksums are retained in `public/vendor/three/`; `tools/vendor-three.mjs` reproduces them from the locked npm package. Three.js is a rendering library, not an additional art-asset family.
