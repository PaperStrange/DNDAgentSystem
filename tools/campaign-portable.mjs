// Package the real prologue as an offline document, with no accounts or server.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { zipSync, unzipSync } from 'fflate';
import { CAMPAIGN, CONTENT_REVISION, MONSTER_DEFINITIONS, getEpisode } from '../server/campaign/content.mjs';
import { SOLO_MEMBERS } from '../public/shared/reedwake.mjs';

const directory = 'docs/design/evidence/beyond-reedwake/';
const destination = directory + 'Play-Reedwake.zip';
const text = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const uri = (path, mime) => 'data:' + mime + ';base64,' + readFileSync('public' + path).toString('base64');
const assets = {};
function embed(file, mime) {
  const path = '/assets/campaign/' + file;
  assets[path] = uri(path, mime);
}
for (const name of ['fighter', 'cleric', 'rogue', 'oru', 'tavi', 'wickling']) {
  embed('reedwake/' + name + '.glb', 'model/gltf-binary');
  embed('reedwake/' + name + '.webp', 'image/webp');
}
for (const name of ['road', 'river', 'fire']) embed('sound/' + name + '.mp3', 'audio/mpeg');
embed('0x72/atlas.png', 'image/png');

// Keep only the free episode, the solo party's goals and the monsters it uses.
// The public catalog length lets the engine end the crossing at camp.
const chapter = getEpisode(0);
assert.equal(chapter.free, true);
const creatures = new Set(chapter.encounters.flatMap(encounter => encounter.monsters.map(m => m.definitionId)));
const monsters = Object.fromEntries([...creatures].map(id => [id, MONSTER_DEFINITIONS[id]]));
const content = `
  import { CAMPAIGN_SUMMARY } from '../../public/shared/campaign-content.mjs';
  export { episodeSummary, reedwakeReplies } from './reedwake-text.mjs';
  export const CAMPAIGN = { episodes: CAMPAIGN_SUMMARY.episodes,
    privateGoals: ${JSON.stringify(CAMPAIGN.privateGoals.slice(0, SOLO_MEMBERS.length))} };
  export const CONTENT_REVISION = ${CONTENT_REVISION};
  export const MONSTER_DEFINITIONS = ${JSON.stringify(monsters)};
  const chapter = ${JSON.stringify(chapter)};
  export const getEpisode = id => id === 0 || id === chapter.id ? chapter : null;
`;

const result = await build({
  entryPoints: ['tools/campaign-portable-entry.mjs'],
  platform: 'browser', target: 'es2022', bundle: true, format: 'esm',
  minify: true, legalComments: 'inline', charset: 'utf8', write: false,
  plugins: [{ name: 'portable', setup(builder) {
    builder.onLoad({ filter: /server[\\/]campaign[\\/]content\.mjs$/ }, () => ({ contents: content }));
    builder.onLoad({ filter: /campaign[\\/]media\.mjs$/ }, () => ({ contents: `
      const files = ${JSON.stringify(assets)};
      export function campaignMedia(path) {
        if (!Object.hasOwn(files, path)) throw new Error('Missing embedded media ' + path);
        return files[path];
      }
    ` }));
    // The solo dispatcher supplies the gameplay seed. Only the local session
    // identifier needs randomness. Never build the HTTP server with this shim.
    builder.onResolve({ filter: /^node:crypto$/ }, () => ({ path: 'random', namespace: 'portable' }));
    builder.onLoad({ filter: /.*/, namespace: 'portable' }, () => ({ contents: `
      export function randomBytes(size) {
        const bytes = crypto.getRandomValues(new Uint8Array(size));
        return { toString(format) {
          if (format !== 'hex') throw new Error('Expected hex');
          return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        } };
      }
      export function randomInt() { throw new Error('A solo game requires an explicit seed'); }
    ` }));
  } }],
});

const attribution = 'This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. Rules adapted for digital play in English and Simplified Chinese. DungeonTileset II by 0x72 (CC0). See Credits.txt for additional licenses.';
const credits = [
  'The Lantern Road · Reedwake Crossing / 灯火之路 · 苇醒渡口', attribution, text('LICENSE'),
  'DungeonTileset II by 0x72 · https://0x72.itch.io/dungeontileset-ii', text('public/assets/campaign/licenses/CC0-1.0.txt'),
  'Three.js', text('public/vendor/three/LICENSE'),
  'Cinzel', text('public/assets/campaign/type/cinzel-OFL.txt'),
  'Alegreya', text('public/assets/campaign/type/alegreya-OFL.txt'),
].join('\n\n');
const styles = text('public/css/campaign.css').replace(/url\("([^"]+\.woff2)"\)/g, (_, path) => 'url("' + uri(path, 'font/woff2') + '")');
const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>The Lantern Road · Reedwake Crossing · 灯火之路</title>
<link rel="icon" href="data:,">
<style>${styles}
.campaign-dialog .dialog-copy { overflow-wrap: anywhere; }</style></head>
<body class="campaign-body">
<a class="skip-link" href="#main">Skip to adventure / 跳至冒险</a>
<div id="campaign-app" data-portable><div class="loading-page" role="status">Open Play.html in a recent desktop browser with JavaScript enabled. / 请使用启用 JavaScript 的新版桌面浏览器打开 Play.html。</div></div>
<div id="campaign-notices" class="notice-stack" aria-live="polite" aria-atomic="true"></div>
<div hidden id="attribution">${attribution}</div>
<script type="module">${script}</script>
</body></html>\n`;
const files = { 'Play.html': new Uint8Array(Buffer.from(html)), 'Credits.txt': new Uint8Array(Buffer.from(credits)) };
const check = process.argv.includes('--check');
if (check) {
  const archive = unzipSync(readFileSync(destination));
  assert.deepEqual(Object.keys(archive), Object.keys(files));
  for (const [name, bytes] of Object.entries(files)) {
    assert(Buffer.from(archive[name]).equals(bytes), name + ' is stale. Run npm run build:portable');
  }
  console.log('Verified', destination);
} else {
  const archive = zipSync(files, { level: 6, mtime: new Date(2020, 0, 1) });
  writeFileSync(destination, archive);
  console.log('Wrote', destination, archive.length, 'bytes');
}

const sums = ['Play-Reedwake.zip', 'chapters.mp4'].map(file =>
  createHash('sha256').update(readFileSync(directory + file)).digest('hex') + '  ' + file + '\n'
).join('');
if (check) assert.equal(text(directory + 'SHA256SUMS.txt'), sums, 'Download checksums changed');
else writeFileSync(directory + 'SHA256SUMS.txt', sums);
