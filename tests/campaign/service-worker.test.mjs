import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
function worker({ offline = false, installFails = false } = {}) {
  const listeners = new Map(), responses = new Map(), deleted = [], fetched = [], writes = [];
  let skippedWaiting = false;
  const normalize = request => typeof request === 'string' ? new URL(request, 'https://game.example').href : request.url;
  const cache = {
    addAll: async () => { if (installFails) throw new Error('shell download failed'); },
    match: async request => responses.get(normalize(request)),
    put: async (request, response) => { writes.push(normalize(request)); responses.set(normalize(request), response); },
  };
  const self = { location: { origin: 'https://game.example' }, addEventListener: (type, fn) => listeners.set(type, fn),
    skipWaiting: async () => { skippedWaiting = true; }, clients: { claim: async () => {} } };
  vm.runInNewContext(source, { self, URL, Request, Response,
    caches: { open: async () => cache, keys: async () => ['dnd-shell-v3','lantern-road-shell-old','lantern-road-shell-v1','lantern-road-shell-v2','lantern-road-shell-v3','lantern-road-shell-v4','another-app'], delete: async key => deleted.push(key) },
    fetch: async request => {
      fetched.push(request.url);
      if (offline) throw new Error('offline');
      const response = new Response('public shell');
      Object.defineProperty(response, 'type', { value: 'basic' });
      return response;
    },
  });
  async function dispatch(request) {
    let response; const pending = [];
    listeners.get('fetch')({ request, respondWith: value => { response = value; }, waitUntil: value => pending.push(value) });
    const result = await response;
    await Promise.all(pending);
    return result;
  }
  return { listeners, responses, deleted, fetched, writes, dispatch, get skippedWaiting() { return skippedWaiting; } };
}

test('service worker never intercepts private, authenticated, cross-origin, or legacy requests', async () => {
  const w = worker();
  for (const request of [
    new Request('https://game.example/api/pilot/status?campaignId=private'),
    new Request('https://game.example/api/pilot/metrics'),
    new Request('https://game.example/api/art-lab?sessionId=private'),
    new Request('https://game.example/api/solo?sessionId=private'),
    new Request('https://game.example/api/campaign-features'),
    new Request('https://game.example/assets/campaign/sound/road.mp3', {headers:{range:'bytes=0-4096'}}),
    new Request('https://game.example/ws'),
    new Request('https://other.example/campaign.html'),
    new Request('https://game.example/campaign.html', { headers: { authorization:'Bearer test-token' } }),
    new Request('https://game.example/legacy.html'),
    new Request('https://game.example/js/app.mjs'),
    new Request('https://game.example/api/pilot/checkout', { method:'POST',body:'{}' }),
  ]) assert.equal(await w.dispatch(request), undefined, request.url);
  assert.equal(w.fetched.length,0);
  assert.equal(w.writes.length,0);
});

test('public shell uses network first and removes invitations from cache keys', async () => {
  const w = worker();
  const response = await w.dispatch(new Request('https://game.example/campaign.html?invite=PRIVATE&purchase=success'));
  assert.equal(await response.text(),'public shell');
  assert.deepEqual(w.writes,['https://game.example/campaign.html']);
  assert.equal(w.responses.size,1);
});

test('offline modules never receive HTML and private responses cannot fall back to cache', async () => {
  const w = worker({offline:true});
  w.responses.set('https://game.example/campaign.html', new Response('cached public shell'));
  const module = await w.dispatch(new Request('https://game.example/js/campaign/app.mjs'));
  assert.equal(module.status,503);
  assert.match(module.headers.get('Content-Type'),/text\/plain/);
  assert.equal(await w.dispatch(new Request('https://game.example/api/pilot/status')),undefined);
  const shell = await w.dispatch(new Request('https://game.example/campaign.html'));
  assert.equal(await shell.text(),'cached public shell');
});

test('activation clears old product caches without deleting other applications', async () => {
  const w = worker(); let task;
  w.listeners.get('activate')({waitUntil:value=>{task=value;}});
  await task;
  assert.deepEqual(w.deleted,['dnd-shell-v3','lantern-road-shell-old','lantern-road-shell-v1','lantern-road-shell-v2','lantern-road-shell-v3','lantern-road-shell-v4']);
});

test('a failed shell upgrade rejects installation and keeps the working worker', async () => {
  const w = worker({ installFails: true }); let task;
  w.listeners.get('install')({ waitUntil: value => { task = value; } });
  await assert.rejects(task, /shell download failed/);
  assert.equal(w.skippedWaiting, false);
  assert.deepEqual(w.deleted, []);
  const healthy = worker();
  healthy.listeners.get('install')({ waitUntil: value => { task = value; } });
  await task;
  assert.equal(healthy.skippedWaiting, true);
});

test('campaign media and chapter modules resolve through the public shell', async () => {
  const w=worker();
  for(const module of ['media','goals','landmarks','provinces','travelers']){
    const url='https://game.example/js/campaign/'+module+'.mjs';
    const served=await w.dispatch(new Request(url));
    assert.equal(served?.status,200);
    assert.ok(w.writes.includes(url));
  }
});
