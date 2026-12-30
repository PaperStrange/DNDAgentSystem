# Reedwake miniatures

These six original characters are built with Blender geometry, vertex colors, an articulated skeleton and keyframed actions in [the project sources](../../../../tools/reedwake/). The models and recipes are released with The Lantern Road under the project MIT license. The same figures in a studio lighting setup supply the transparent 384 × 448 WebP portraits. No external models, textures or mocap are required.

| Figure | Equipment | Triangles |
| --- | --- | ---: |
| Fighter | Chain mail and two-handed greatsword | 10,302 |
| Rogue | Leather, shortsword, dagger and shortbow | 9,170 |
| Cleric | Chain shirt, mace, shield and holy symbol | 11,346 |
| Oru Reedhand | Watch cap and lantern | 10,294 |
| Tavi | Cobalt pot and ladle | 10,286 |
| Wickling | Snapping reeds | 4,512 |

## Rebuild

From the repository root with Blender 4.3.2, its bundled glTF exporter and Cycles installed, run the following to build into a fresh folder for inspection.

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/reedwake/build.py -- --out test-results/reedwake-models
```

Use `--only fighter rogue` to build a subset, or `--models-only` to skip the portraits. The `--proof` option renders a quicker portrait and a full-body preview. Omit the output argument only when replacing accepted runtime files. Blender versions and Cycles sampling may affect exported bytes.

Each binary glTF has a ground-level origin and faces positive Z when imported by Three.js. The eight clips are `idle`, `walk`, `strike`, `cast`, `hit`, `talk`, `cheer` and `down`. Duplicate class selections use independent cloned skeletons. Tests import every asset with the same pinned loader used in the game and sample every animation.
