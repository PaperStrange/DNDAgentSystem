// Keep the browser's offline Three.js modules identical to the locked package.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const source = new URL('node_modules/three/', root);
const target = new URL('public/vendor/three/', root);
const pkg = JSON.parse(await readFile(new URL('package.json', source), 'utf8'));
const files = {};
for (const [from, to] of [['build/three.module.js', 'three.module.js'], ['build/three.core.js', 'three.core.js'], ['LICENSE', 'LICENSE'],
  ['examples/jsm/loaders/GLTFLoader.js', 'addons/loaders/GLTFLoader.js'],
  ['examples/jsm/utils/SkeletonUtils.js', 'addons/utils/SkeletonUtils.js'],
  ['examples/jsm/utils/BufferGeometryUtils.js', 'addons/utils/BufferGeometryUtils.js'],
  ['examples/jsm/renderers/SVGRenderer.js', 'addons/renderers/SVGRenderer.js'],
  ['examples/jsm/renderers/Projector.js', 'addons/renderers/Projector.js']]) {
  let contents = await readFile(new URL(from, source), 'utf8');
  await mkdir(new URL('.', new URL(to, target)), { recursive: true });
  if (to.startsWith('addons/')) contents = contents.replaceAll("from 'three'", "from '../../three.module.js'");
  await writeFile(new URL(to, target), contents);
  files[to] = createHash('sha256').update(await readFile(new URL(to, target))).digest('hex');
}
await writeFile(new URL('provenance.json', target), JSON.stringify({ package: 'three', version: pkg.version, license: 'MIT', upstream: 'https://github.com/mrdoob/three.js', source: 'Locked npm package. Core builds unchanged. Add-on bare three imports rewritten to ../../three.module.js', files }, null, 2) + '\n');
console.log(`Vendored Three.js ${pkg.version} at ${fileURLToPath(target)}`);
