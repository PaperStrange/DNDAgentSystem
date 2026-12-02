// Reproducible visual acceptance sample, independent of account/server state.
// CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/render-campaign-art.mjs
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const destination = resolve(root, 'assets/campaign/reference-scenes');
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://local').pathname;
    const path = pathname === '/' ? null : resolve(root, '.' + pathname);
    if (path && !path.startsWith(root)) throw Error('outside public');
    response.setHeader('Content-Type', path ? ({ '.mjs': 'text/javascript', '.png': 'image/png' })[extname(path)] || 'text/plain' : 'text/html');
    response.end(path ? await readFile(path) : '<style>html,body{margin:0;background:#131923}canvas{display:block;image-rendering:pixelated}</style><canvas></canvas>');
  } catch { response.statusCode = 404; response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
await mkdir(destination, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {});
const cases = [
  { name: 'camp', scene: 'camp', episode: 'crossing-light' },
  { name: 'characters', scene: 'characters', episode: 'crossing-light' },
  { name: 'encounter', scene: 'encounter', episode: 'crossing-light' },
  { name: 'walking-orchard', scene: 'encounter', episode: 'walking-orchard' },
  { name: 'rain-clockhouse', scene: 'encounter', episode: 'rain-clockhouse' },
  { name: 'sky-seed-vigil', scene: 'encounter', episode: 'sky-seed-vigil' },
  { name: 'creature-lineup', scene: 'creatures', episode: 'crossing-light' },
];
const evidence = [];
try {
  for (const dpr of [1, 1.25, 2]) {
    const context = await browser.newContext({ viewport: { width: 960, height: 480 }, deviceScaleFactor: dpr });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    for (const sample of cases) {
      const result = await page.evaluate(async ({ sample, dpr }) => {
        const art = await import('/js/campaign-art.mjs'); await art.loadCampaignArt();
        const canvas = document.querySelector('canvas');
        canvas.width = Math.round(960 * dpr); canvas.height = Math.round(480 * dpr);
        canvas.style.width = '960px'; canvas.style.height = '480px';
        const ctx = canvas.getContext('2d');
        if (sample.scene === 'characters') art.drawCharacterScene(ctx, canvas.width, canvas.height, { reducedMotion: true });
        else if (sample.scene === 'creatures') {
          ctx.fillStyle = '#192631'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          const size = 16 * Math.floor(6 * dpr), gap = Math.round(24 * dpr);
          const left = Math.round((canvas.width - size * 7 - gap * 6) / 2);
          for (const [index, preset] of art.MONSTER_IDS.entries()) art.drawActor(ctx, { kind: 'monster', preset }, left + index * (size + gap), Math.round((canvas.height - size) / 2), size);
        } else art.drawCampScene(ctx, canvas.width, canvas.height, { scene: sample.scene, episode: sample.episode, reducedMotion: true });
        return { name: sample.name, episode: sample.episode, dpr, width: canvas.width, height: canvas.height, smoothing: ctx.imageSmoothingEnabled };
      }, { sample, dpr });
      if (result.smoothing !== false) throw Error('Image smoothing enabled: ' + sample.name);
      evidence.push(result);
      if (dpr === 1) await page.locator('canvas').screenshot({ path: resolve(destination, sample.name + '.png') });
    }
    await context.close();
  }
  await writeFile(resolve(destination, 'verification.json'), JSON.stringify({ capturedAt: new Date().toISOString(), renderer: 'Chromium Canvas2D', cases: evidence }, null, 2) + '\n');
  console.log(`Rendered ${cases.length} reference scenes across 3 device pixel ratios; ${evidence.length} checks passed.`);
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
