# Live painted storybook comparison

`public/js/campaign/storybook.mjs` is an independent Canvas2D presentation of the same campaign snapshot. It contains original curves, shaded shapes, foliage, materials, figures, and props. It does not load a background painting, recolor the pixel atlas, or maintain its own game state.

The comparison preserves the server's grid, positions, blocked cells, interactions, and targets. The shared tactical wrapper owns hit testing, movement, selection, keyboard controls, scrolling, and disposal. Storybook exports the same tile, actor, scenery, portrait, and sample-scene painter interfaces as the other 2D styles. Scenery additionally accepts the snapshot as `game`, using actual camp and landmark positions to derive traversable footpaths.

The style uses a subdued woodland palette, irregular overlapping tree crowns, illustrated faces and class equipment, cast shadows, shaded timber and stone, a clipped river skiff, reeds, and warm local lights. Opaque tree/cabin geometry stays inside blocked cells; the boat stays inside water. Ground shadows remain translucent, and interactive figures and target cues render above scenery. All readable labels remain in HTML.

Static terrain and scenery are cached as bounded, runtime-generated offscreen canvases. Actors, water, flames, and the wrapper's feedback continue to render from current state. This avoids repainting thousands of foliage curves on every frame without turning the scene into a fixed illustration. The cache key includes map geometry, tile size, camp position, and landmark positions. No renderer creates timers or input listeners.

Verification:

```sh
node tests/campaign/storybook.test.mjs
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/render-storybook.mjs
```

The first command checks finite drawing geometry, balanced canvas state, reduced-motion determinism, and unchanged authoritative snapshots. The second paints real engine snapshots before and after an actual movement action at DPR 1, 1.25, and 2, writing screenshots and diagnostic paint timings to `test-results/storybook/`. Those captures inspect the painter; the integrated comparison window still needs its shared input and target behavior checked.

This is a selectable visual-direction prototype for the Reedwake comparison, not approved production art or the high-detail generated concept rendered verbatim. It demonstrates a separate live illustration style. Human preference, readability, animation coverage, and mobile device performance remain to be assessed. All new art in this module is project-authored under the repository's MIT license; it incorporates no competitor artwork or external illustration assets.
