# Three.js browser modules

These MIT-licensed files come from the exact `three` npm dependency in the root lockfile. They enable the live diorama renderer without a CDN request. The core builds are unchanged. SVGRenderer, Projector, GLTFLoader, BufferGeometryUtils and SkeletonUtils change only the bare `three` import to `../../three.module.js` for direct browser loading. Copyright and license are preserved in `LICENSE`. Version and checksums are in `provenance.json`.

After an intentional package upgrade, run `node tools/vendor-three.mjs` and commit the regenerated files together with the package/lockfile changes.
