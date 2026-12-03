import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Net, normalizeServer, resolveServer, saveServer } from '../../public/js/net.mjs';
import {
  accountStorageKey, activeStorageKey, setStorageIdentity, sessionStorageKey,
  writeSession, readSession, archiveLegacyStorage, getLegacyArchive,
} from '../../public/js/identity-storage.mjs';
import { upsertEntry, loadRoster, pendingImports, bindServerId, restoreFromServer } from '../../public/js/roster.mjs';

let memory;
const sockets = [];
class FakeSocket {
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
}
beforeEach(() => {
  memory = new Map(); sockets.length = 0;
  globalThis.localStorage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key),
    key: index => [...memory.keys()][index] ?? null,
    get length() { return memory.size; },
  };
  globalThis.sessionStorage = { removeItem() {} };
  globalThis.location = { protocol: 'https:', origin: 'https://alpha.test', search: '', reload() {} };
  globalThis.window = {};
  globalThis.WebSocket = FakeSocket;
  setStorageIdentity(null, null);
});

test('canonical server identity normalizes default ports and rejects embedded credentials and URL suffixes', () => {
  assert.equal(normalizeServer('HTTPS://ALPHA.TEST:443///'), 'https://alpha.test');
  assert.equal(normalizeServer('localhost:3000'), 'http://localhost:3000');
  assert.equal(normalizeServer('https://alpha.test/game/'), 'https://alpha.test/game');
  for (const server of ['https://alice:secret@alpha.test', 'https://alpha.test?token=x', 'https://alpha.test/#x', 'ftp://alpha.test']) {
    assert.equal(normalizeServer(server), '', server);
  }
  saveServer('https://alpha.test');
  assert.equal(saveServer('https://alice:secret@beta.test'), '');
  assert.equal(resolveServer(), 'https://alpha.test', 'invalid destination cannot overwrite a working server');
});

test('query-string server changes cannot forward either legacy or another server’s token', () => {
  localStorage.setItem('dnd_token', 'legacy-secret');
  localStorage.setItem('dnd_account', 'Alice');
  writeSession('https://alpha.test', { token: 'alpha-secret', account: 'Alice' });
  location.search = '?server=https%3A%2F%2Fbeta.test';
  const net = new Net(); net.connect(); sockets[0].open();
  assert.equal(sockets[0].url, 'wss://beta.test/ws');
  assert.deepEqual(sockets[0].sent, [{ t: 'hello', protocolVersion: 1 }]);
  assert.equal(net.token, null);
  assert.equal(readSession('https://alpha.test').token, 'alpha-secret');
});

test('switching server clears identity before connecting and ignores callbacks from the old connection', () => {
  writeSession('https://alpha.test', { token: 'alpha-secret', account: 'Alice' });
  const net = new Net('https://alpha.test');
  const identities = [], snapshots = [];
  net.onIdentityChange = value => identities.push(value);
  net.onState = value => snapshots.push(value);
  net.connect(); const first = sockets[0]; first.open();
  first.receive({ t: 's:hello', pid: 'p-alpha', token: 'alpha-secret', account: 'Alice', name: 'Alice', characters: [{ characterId: 'alpha-character' }] });
  const staleMessage = first.onmessage;
  assert.equal(net.setServer('https://beta.test'), true);
  const second = sockets[1];
  assert.deepEqual(identities.at(-1), { server: 'https://beta.test', account: null });
  assert.equal(net.pid, null); assert.equal(net.account, null); assert.deepEqual(net.characters, []);
  second.open();
  assert.deepEqual(second.sent, [{ t: 'hello', protocolVersion: 1 }]);
  staleMessage({ data: JSON.stringify({ t: 's:hello', pid: 'old', token: 'stale-secret', account: 'Alice' }) });
  staleMessage({ data: JSON.stringify({ t: 's:state', view: { private: 'alpha' } }) });
  assert.equal(net.token, null); assert.deepEqual(snapshots, []);
  assert.deepEqual(readSession('https://beta.test'), {});
});

test('switching to a previously authenticated server uses only that server’s credentials', () => {
  writeSession('https://alpha.test', { token: 'alpha-secret', account: 'Alice' });
  writeSession('https://beta.test', { token: 'beta-secret', account: 'Bob' });
  const net = new Net('https://alpha.test'); net.connect(); sockets[0].open();
  net.setServer('https://beta.test'); sockets[1].open();
  assert.equal(sockets[1].sent[0].token, 'beta-secret');
  assert.equal(net.account, 'Bob');
  assert.equal(readSession('https://alpha.test').token, 'alpha-secret');
});

test('guest hello and expired credentials clear cached account state without clearing another server', () => {
  writeSession('https://alpha.test', { token: 'expired-secret', account: 'Alice' });
  writeSession('https://beta.test', { token: 'beta-secret', account: 'Alice' });
  const net = new Net('https://alpha.test'); net.connect(); sockets[0].open();
  sockets[0].receive({ t: 's:error', auth: true, msg: 'expired' });
  assert.deepEqual(readSession('https://alpha.test'), {});
  assert.equal(net.account, null);
  sockets[0].receive({ t: 's:hello', pid: 'guest', token: 'guest-token', name: 'Guest' });
  assert.equal(net.account, null);
  assert.equal(readSession('https://alpha.test').account, null);
  assert.equal(readSession('https://beta.test').token, 'beta-secret');
});

test('a confirmed hello persists the session only under the connected canonical server', () => {
  const net = new Net('https://ALPHA.TEST:443/'); net.connect(); sockets[0].open();
  sockets[0].receive({ t: 's:hello', pid: 'p1', token: 'alpha-secret', account: 'Alice', name: 'Alice' });
  assert.equal(localStorage.getItem('dnd_token'), null);
  assert.equal(readSession('https://alpha.test').token, 'alpha-secret');
  assert.ok(localStorage.getItem(sessionStorageKey('https://alpha.test')));
  net.logout();
  assert.deepEqual(readSession('https://alpha.test'), {});
});

test('native shell destination configuration still works, with no connection before a valid server exists', () => {
  location.protocol = 'capacitor:'; location.origin = 'capacitor://localhost';
  const net = new Net();
  assert.equal(net.server, null); assert.equal(net.connect(), false); assert.equal(sockets.length, 0);
  assert.equal(net.setServer('192.168.1.5:3000'), true);
  assert.equal(sockets[0].url, 'ws://192.168.1.5:3000/ws');
  sockets[0].open(); assert.deepEqual(sockets[0].sent, [{ t: 'hello', protocolVersion: 1 }]);
});

test('concurrent connect calls reuse the connecting socket', () => {
  const net = new Net('https://alpha.test');
  net.connect(); net.connect();
  assert.equal(sockets.length, 1);
});

test('versioned snapshots cannot roll the visible state back after a newer commit', () => {
  const net = new Net('https://alpha.test'), visible = [];
  net.onState = view => visible.push(view);
  net.connect(); sockets[0].open();
  sockets[0].receive({ t: 's:hello', pid: 'alice', token: 'secret', account: 'Alice' });
  sockets[0].receive({ t: 's:state', stateVersion: 9, view: { stage: 'new' } });
  sockets[0].receive({ t: 's:state', stateVersion: 8, view: { stage: 'old' } });
  sockets[0].receive({ t: 's:state', stateVersion: 10, view: { stage: 'newest' } });
  assert.deepEqual(visible, [{ stage: 'new' }, { stage: 'newest' }]);
  assert.equal(net.stateVersion, 10);
});

test('unacknowledged commands replay with their original request IDs only after same-player reconnect', () => {
  const net = new Net('https://alpha.test');
  net.connect(); sockets[0].open();
  sockets[0].receive({ t: 's:hello', pid: 'alice', token: 'secret', account: 'Alice' });
  assert.equal(net.send('game:say', { text: 'once' }), true);
  const command = sockets[0].sent.at(-1);
  assert.equal(command.protocolVersion, 1); assert.ok(command.requestId);
  assert.equal(net.pending.size, 1);
  // Model connection loss without starting a real timer in this unit fixture.
  sockets[0].readyState = 3;
  net.connect(); const resumed = sockets[1]; resumed.open();
  assert.equal(resumed.sent.length, 1, 'No game action is sent before identity is confirmed');
  resumed.receive({ t: 's:hello', pid: 'alice', token: 'secret', account: 'Alice' });
  assert.deepEqual(resumed.sent.at(-1), command, 'Retry preserves the exact idempotency key and payload');
  resumed.receive({ t: 's:ack', requestId: command.requestId, ok: true, stateVersion: 8 });
  assert.equal(net.pending.size, 0);
  resumed.readyState = 3; net.connect(); sockets[2].open();
  sockets[2].receive({ t: 's:hello', pid: 'alice', token: 'secret', account: 'Alice' });
  assert.equal(sockets[2].sent.length, 1, 'Acknowledged action is never retried');
});

test('identity and server changes discard queued actions rather than replaying another player’s work', () => {
  const net = new Net('https://alpha.test'); net.connect(); sockets[0].open();
  sockets[0].receive({ t: 's:hello', pid: 'alice', token: 'alice-token', account: 'Alice' });
  net.send('game:say', { text: 'private Alice action' });
  const sentBefore = sockets[0].sent.length;
  sockets[0].receive({ t: 's:hello', pid: 'bob', token: 'bob-token', account: 'Bob' });
  assert.equal(net.pending.size, 0); assert.equal(sockets[0].sent.length, sentBefore);
  net.send('game:say', { text: 'private Bob action' });
  net.setServer('https://beta.test'); sockets[1].open();
  sockets[1].receive({ t: 's:hello', pid: 'beta', token: 'beta-token', account: 'Bob' });
  assert.equal(net.pending.size, 0);
  assert.deepEqual(sockets[1].sent, [{ t: 'hello', protocolVersion: 1 }]);
  net.send('game:say', { text: 'logout action' }); net.logout();
  assert.equal(net.pending.size, 0);
});

test('delayed roster acknowledgements from a former account cannot reach the active roster', () => {
  const net = new Net('https://alpha.test'), imports = [];
  net.onRosterImport = msg => imports.push(msg);
  net.connect(); sockets[0].open();
  sockets[0].receive({ t: 's:hello', pid: 'bob', token: 'bob-token', account: 'Bob' });
  sockets[0].receive({ t: 's:roster-import', account: 'Alice', map: { old: 'old-character' } });
  sockets[0].receive({ t: 's:roster-import', account: 'Bob', map: { mine: 'my-character' } });
  assert.equal(imports.length, 1); assert.equal(imports[0].account, 'Bob');
});

test('campaign and library callbacks reject former accounts, missing ownership and stale snapshots', () => {
  const net = new Net('https://alpha.test'), campaigns = [], libraries = [];
  net.onCampaign = view => campaigns.push(view); net.onCampaignLibrary = view => libraries.push(view);
  net.connect(); sockets[0].open();
  sockets[0].receive({ t: 's:hello', pid: 'bob', token: 'bob-token', account: 'Bob' });
  sockets[0].receive({ t: 's:campaign', account: 'Bob', stateVersion: 10, view: { id: 'current' } });
  sockets[0].receive({ t: 's:campaign', account: 'Alice', stateVersion: 100, view: { id: 'other' } });
  sockets[0].receive({ t: 's:campaign-library', stateVersion: 100, view: { id: 'unowned' } });
  sockets[0].receive({ t: 's:campaign-library', account: 'Bob', stateVersion: 9, view: { id: 'stale' } });
  sockets[0].receive({ t: 's:campaign-library', account: 'Bob', stateVersion: 11, view: { id: 'mine' } });
  sockets[0].receive({ t: 's:campaign', account: 'Bob', stateVersion: 10, view: { id: 'old-detail' } });
  assert.deepEqual(campaigns, [{ id: 'current' }]); assert.deepEqual(libraries, [{ id: 'mine' }]);
  assert.equal(net.stateVersion, 11);
  net.send('campaign:open', { campaignId: 'old-campaign' });
  sockets[0].receive({ t: 's:error', auth: true, msg: 'expired' });
  assert.equal(net.pending.size, 0); assert.equal(net.stateVersion, 0);
  sockets[0].receive({ t: 's:campaign', account: 'Bob', stateVersion: 12, view: { id: 'after-expiry' } });
  assert.equal(campaigns.length, 1);
});

test('rosters are isolated across accounts and servers, including identical character identifiers', () => {
  setStorageIdentity('https://alpha.test', 'Alice');
  const aliceId = upsertEntry({ name: 'Alice hero' }); bindServerId(aliceId, 'ch-same');
  setStorageIdentity('https://alpha.test', 'Bob');
  assert.deepEqual(loadRoster(), []); assert.deepEqual(pendingImports(), []);
  restoreFromServer([{ characterId: 'ch-same', locked: { name: 'Bob hero' } }]);
  assert.equal(loadRoster()[0].name, 'Bob hero');
  setStorageIdentity('https://beta.test', 'Alice');
  assert.deepEqual(loadRoster(), []);
  upsertEntry({ name: 'Alice other server' });
  setStorageIdentity('https://ALPHA.TEST:443/', 'Alice');
  assert.deepEqual(loadRoster().map(c => c.name), ['Alice hero']);
  assert.equal(loadRoster()[0].serverId, 'ch-same');
  setStorageIdentity('https://alpha.test', null);
  assert.deepEqual(loadRoster(), []); assert.throws(() => upsertEntry({ name: 'Guest' }), /登录/);
});

test('cards and diagnostic keys include both server and account without delimiter collisions', () => {
  const key = accountStorageKey('cards', 'https://alpha.test', 'Alice');
  assert.notEqual(key, accountStorageKey('cards', 'https://beta.test', 'Alice'));
  assert.notEqual(key, accountStorageKey('cards', 'https://alpha.test', 'Bob'));
  assert.equal(accountStorageKey('cards', 'https://alpha.test', null), null);
  setStorageIdentity('https://alpha.test', 'Alice');
  assert.equal(activeStorageKey('cards'), key);
});

test('legacy roster and cards remain exportable archives and are never assigned to the next account', () => {
  const oldRoster = JSON.stringify([{ id: 'legacy-id', name: 'Unowned hero' }]);
  localStorage.setItem('dnd_roster', oldRoster);
  localStorage.setItem('dnd_cards:Alice', '[{"id":"old-card"}]');
  localStorage.setItem('dnd_token', 'unbound-secret'); localStorage.setItem('dnd_account', 'Alice');
  archiveLegacyStorage();
  const archive = getLegacyArchive();
  assert.equal(archive.records.dnd_roster, oldRoster);
  assert.equal(archive.records['dnd_cards:Alice'], '[{"id":"old-card"}]');
  assert.equal(localStorage.getItem('dnd_roster'), oldRoster, 'source copy is preserved');
  assert.equal(localStorage.getItem('dnd_token'), null);
  setStorageIdentity('https://alpha.test', 'Alice');
  assert.deepEqual(loadRoster(), []); assert.deepEqual(pendingImports(), []);
  assert.equal(localStorage.getItem(activeStorageKey('cards')), null);
  archiveLegacyStorage(); assert.deepEqual(getLegacyArchive(), archive, 'archive is stable and repeatable');
});

test('storage write failure is surfaced for roster saves and does not erase the legacy archive source', () => {
  localStorage.setItem('dnd_roster', '[{"name":"Recover me"}]');
  localStorage.setItem = () => { throw new Error('Quota exceeded'); };
  archiveLegacyStorage();
  assert.equal(localStorage.getItem('dnd_roster'), '[{"name":"Recover me"}]');
  setStorageIdentity('https://alpha.test', 'Alice');
  assert.throws(() => upsertEntry({ name: 'Hero' }), /Quota exceeded/);
});
