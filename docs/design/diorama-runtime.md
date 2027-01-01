# The live campaign diorama

The campaign opens beside a fire in a miniature village. The welcome screen, party lobby, map and return to camp share a Three.js surface. The opening portrait view uses a perspective camera. Play uses an orthographic camera with a lower pitch as the player zooms in. The overview fits the whole board. Switching styles preserves the campaign and remembers the camera for each style during play.

## What the player can do

Drag to pan, pinch or use the wheel to zoom, rotate with Q/E or Shift-drag and tap the compass to find the active character. Arrow keys select a cell and Enter activates it. A raised figure or prop takes precedence over the ground behind it. The three campaign views share reachability hints. The server checks movement, cost, turns and outcomes.

Choose **3D at dusk**, **Pixel fantasy** or **Illustrated tabletop** in the menu. A fourth storybook treatment is available in the isolated [art comparison](live-art-comparison.md). Each comparison panel reads the same temporary game. Saved campaigns and the solo preview never share credentials with that comparison.

## Beyond Reedwake

[Later terrain](../../public/js/campaign/provinces.mjs) follows the same cell grid. A raised deck changes a miniature’s height. A handhold marks an existing climb. In the orchard the crosswalk has no rail across its junction. In the clockhouse rain reverses when the release valve is opened. In the pass the stone under each lantern bears a wind rose. A foreground lamp or rain frame can drop out of view while a figure is behind it. The well rim stays in place.

[Story objects](../../public/js/campaign/landmarks.mjs) and the [additional cast](../../public/js/campaign/travelers.mjs) use articulated local geometry. The software renderer draws separate ground tiles over a solid background. It avoids sorting a single sheet of water over a footbridge. The overview hides labels and restores them on return to play. Finding a goal only moves the camera and selection. Every consequential action still requires input.

## Places and performances

- [The shared map](../../public/shared/reedwake.mjs) defines the location for new parties. A saved, unversioned game keeps the original canal and bridge layout. Scenery uses the active map's actual cells. The little work boat and returning ferry use distinct connected stretches of water.
- [The six miniatures](../../public/assets/campaign/reedwake/README.md) have separate skeletons, eight clips each and matching rendered portraits. A parsed model is reused across members of the same class. Movement follows validated committed steps. A gap, initial snapshot or restored connection places the miniature at the current square immediately.
- The oil charter puts a shared jar or a locked supply at the keeper's station. The shared ember glows beside the controlled hero. The lamp turns toward the water. Cleared spirits settle and leave their tiles. A covered ferry approaches from downstream only after all four objectives are complete. The party still chooses when to leave.
- The river shader projects the moving boat lights, wakes and bank lanterns onto rippled water. Campfire sparks, overhanging willows, rope railings, reed beds, distant hills and village roofs are built from geometry or shader code. The same scene can be inspected from multiple directions.
- [Original music and ambience](../../public/assets/campaign/sound/README.md) are muted until enabled. Music and effects have independent levels. Repeated snapshots, presentation changes and reconnects must not repeat one-time audio events. The journal keeps the actual bilingual decision and authored reply.

## Rendering and lifecycle

WebGL2 uses atmospheric fog, shadows, local lanterns and instanced geometry. Small screens and slower devices have a bounded drawing resolution. On emulated WebGL, fixed terrain is drawn into an offscreen color and depth target. It is rebuilt when the camera, resolution, cutaway visibility or beacon state changes. Character movement, picking, animated water and light remain live. Contact shadows stay with moving pieces. Native GPUs render in one pass.

When WebGL is unavailable or lost, the same camera and snapshot drive the labeled Three.js SVG renderer. It uses simpler models and lighting. SVG face ordering can differ from depth-buffered WebGL. If 3D cannot start, the application offers the tabletop fallback. Reduced motion settles without a continuous draw loop. Hidden tabs pause rendering. Disposal cancels pending frames and asset requests and releases listeners, GPU resources and skeletons.

Three.js 0.187.0, its loader and rendering utilities are served locally. See [vendor provenance](../../public/vendor/three/provenance.json), [art sources](../../public/assets/campaign/CREDITS.md) and [Blender recipes](../../tools/reedwake/).

## Reproduce

After installing dependencies and Chromium, run `npm run test:showcase` for a motion-enabled playthrough from the title through combat, ferry and camp. The test enables sound, downloads the journal, recovers a lost reset response, checks all three campaign styles and forces WebGL context loss. Use `DND_STILL_SHOWCASE=1` to run from the beginning with reduced motion. Use `DND_RECORD_SHOWCASE=1` for a silent Playwright recording. Set `DND_SHOWCASE_DIR` to keep runs separate.

Use `npm run test:chapters` to play each later chapter from two service-generated saves in Chromium with WebGL and with WebGL disabled. The default run checks both renderers, reduced motion, keyboard travel, goals, three interactions, saved decisions, reload, exits, narrow Chinese layouts and downloaded chronicles. Output goes to `test-results/chapters` or `DND_CHAPTER_SHOTS_DIR`. Set `DND_CHAPTER_RENDERER=webgl` or `svg` to isolate one renderer. Set `DND_RECORD_CHAPTERS=1` for motion and silent video instead of reload and mobile export checks. Keep raw recordings private because they include disposable test sign-in screens.

Run `npm run test:art-lab` for the four-view matrix, including explicitly disabled WebGL, projection, picking, resize, listener disposal and database isolation. Run `npm run test:campaign-browser` for saved cooperative play. All harnesses use disposable local data. Emulated rendering and automated playthroughs establish neither device frame rates nor first-time play duration.
