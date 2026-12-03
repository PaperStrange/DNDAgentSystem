// Real process/SQLite/WebSocket regression: acknowledgements are durable promises.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const password = 'Durable-pass-1234';
const sheet = name => ({ name, raceId: 'human', classId: 'fighter',
  stats: { STR: 15, DEX: 14, CON: 14, INT: 8, WIS: 10, CHA: 8 }, flex: {}, background: 'Restart regression' });
const packet = (requestId, t, rest = {}) => ({ protocolVersion: 1, requestId, t, ...rest });

async function freePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

class Client {
  constructor(port, log) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.messages = []; this.waiters = new Set(); this.state = null; this.hello = null; this.log = log;
    this.ws.on('message', raw => {
      const msg = JSON.parse(raw.toString());
      this.messages.push(msg);
      if (msg.t === 's:state') this.state = msg;
      if (msg.t === 's:hello') this.hello = msg;
      for (const waiter of [...this.waiters]) waiter();
    });
    this.ws.on('error', () => {});
  }
  wait(predicate, { since = 0, timeout = 5000, label = 'message' } = {}) {
    return new Promise((resolve, reject) => {
      const finish = (value, error) => { clearTimeout(timer); this.waiters.delete(check); error ? reject(error) : resolve(value); };
      const check = () => {
        const found = this.messages.slice(since).find(predicate);
        if (found) finish(found);
      };
      const timer = setTimeout(() => finish(null, new Error(`Timed out waiting for ${label}; messages=${JSON.stringify(this.messages.slice(-4))}\n${this.log()}`)), timeout);
      this.waiters.add(check); check();
    });
  }
  async connect(hello) {
    await new Promise((resolve, reject) => { this.ws.once('open', resolve); this.ws.once('error', reject); });
    this.send({ t: 'hello', protocolVersion: 1, ...hello });
    const response = await this.wait(m => m.t === 's:hello' || (m.t === 's:error' && m.auth), { label: 'hello' });
    assert.equal(response.t, 's:hello', JSON.stringify(response));
    await this.wait(m => m.t === 's:state', { label: 'initial snapshot' });
    return this;
  }
  send(msg) { this.ws.send(JSON.stringify(msg)); }
  async command(msg, expected = true) {
    const since = this.messages.length;
    this.send(msg);
    const ack = await this.wait(m => m.t === 's:ack' && m.requestId === msg.requestId, { since, label: msg.t + ' acknowledgement' });
    assert.equal(ack.protocolVersion, 1);
    assert.equal(ack.ok, expected, JSON.stringify(ack));
    assert.ok(Number.isSafeInteger(ack.stateVersion), 'Acknowledgement includes a committed state version');
    return ack;
  }
  waitState(predicate, since = 0) { return this.wait(m => m.t === 's:state' && predicate(m.view, m), { since, label: 'snapshot' }); }
}

async function fixture(t) {
  const data = await mkdtemp(join(tmpdir(), 'dnd-durability-'));
  const port = await freePort();
  const clients = [];
  let child, log = '';
  const running = () => child && child.exitCode === null && child.signalCode === null;
  const exit = async (signal = 'SIGKILL') => {
    if (!running()) return;
    const done = new Promise(resolve => child.once('exit', resolve));
    child.kill(signal); await done;
  };
  t.after(async () => {
    await exit();
    for (const client of clients) client.ws.terminate();
    await rm(data, { recursive: true, force: true });
  });
  const start = async () => {
    assert.ok(!running(), 'Previous server must stop before restart');
    log = '';
    child = spawn(process.execPath, ['server/index.mjs'], {
      cwd: root, env: { ...process.env, DND_ENABLE_LEGACY: '1', DND_PORT: String(port), DND_DATA_DIR: data, DND_OFFLINE: '1', DND_SEED: '7' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Startup timeout\n' + log)), 5000);
      const failed = () => { clearTimeout(timer); reject(new Error('Server stopped during startup\n' + log)); };
      child.once('exit', failed);
      const collect = chunk => {
        log = (log + chunk).slice(-20000);
        if (log.includes('已启动:')) { clearTimeout(timer); child.off('exit', failed); resolve(); }
      };
      child.stdout.on('data', collect); child.stderr.on('data', collect);
    });
  };
  const connect = async hello => {
    const client = new Client(port, () => log); clients.push(client);
    return client.connect(hello);
  };
  await start();
  return { data, start, exit, connect, register: name => connect({ action: 'register', account: name, password }),
    waitForExit: () => running() ? new Promise(resolve => child.once('exit', resolve)) : Promise.resolve(),
    db: () => new DatabaseSync(join(data, 'adventures.sqlite')) };
}

function privateState(view) {
  const game = view.game;
  return {
    room: view.room.code, phase: view.phase, goal: game.me.goal,
    self: game.entities.find(entity => entity.eid === game.me.eid),
    turn: game.turn, combat: game.combat,
    items: game.me.items, slots: game.me.slots,
  };
}

test('committed multiplayer state, private objectives and request outcomes survive SIGKILL', { timeout: 20000 }, async t => {
  const f = await fixture(t);
  const host = await f.register('durable_host');
  const staleVersion = host.state.stateVersion;
  const guest = await f.register('durable_guest');
  await host.command(packet('create', 'lobby:create', { dungeonId: 'lmop', personaId: 'aldric', mode: 'manual' }));
  const code = host.state.view.room.code;
  await guest.command(packet('join', 'lobby:join', { code }));
  await host.command(packet('sheet', 'room:charsheet', { sheet: sheet('Durable host') }));
  await guest.command(packet('sheet', 'room:charsheet', { sheet: sheet('Durable guest') }));
  await host.command(packet('ready', 'room:ready', { ready: true }));
  await host.command(packet('premature-start', 'room:start'), false);
  await guest.command(packet('ready', 'room:ready', { ready: true }));
  await host.waitState(view => view.phase === 'confirm');
  await guest.waitState(view => view.phase === 'confirm');
  const hostGoal = host.state.view.game.me.goal;
  const guestGoal = guest.state.view.game.me.goal;
  assert.ok(hostGoal?.text && guestGoal?.text, 'Both players receive private objectives');
  assert.notEqual(hostGoal.id, guestGoal.id, 'Distinct goals make the privacy regression meaningful');
  assert.ok(!JSON.stringify(host.state.view).includes(guestGoal.text), 'Host cannot see guest private goal');
  assert.ok(!JSON.stringify(guest.state.view).includes(hostGoal.text), 'Guest cannot see host private goal');
  await host.command(packet('confirm', 'room:confirm'));
  await guest.command(packet('confirm', 'room:confirm'));
  await host.waitState(view => view.phase === 'playing');
  assert.equal(host.state.view.game.turn.playerId, host.hello.pid);
  // Invalid wire inputs must never become fatal transaction errors. In-map
  // authorization stays in the engine, while malformed shapes stop at ingress.
  const malformed = [
    ['game:interact', {}, 'INVALID_COORDINATES'],
    ['game:cast', { spellId: 's:burninghands', x: {}, y: 1 }, 'INVALID_COORDINATES'],
    ['game:item', { itemId: 'flask', x: 1, y: '1' }, 'INVALID_COORDINATES'],
    ['game:say', { text: { toString: null } }, 'INVALID_TEXT'],
    ['roster:import', { entries: [{ rosterId: { toString: null }, sheet: {} }] }, 'INVALID_ROSTER'],
    ['game:camp-buy', { itemId: '__proto__' }, 'INVALID_ITEM'],
  ];
  for (const [index, [type, payload, code]] of malformed.entries()) {
    const requestId = 'malformed-' + index;
    host.send(packet(requestId, type, payload));
    const error = await host.wait(m => m.t === 's:error' && m.requestId === requestId);
    assert.equal(error.code, code);
  }
  await host.command(packet('out-of-map-interaction', 'game:interact', { tx: 0, ty: 9999 }), false);
  const sinceMalformed = host.messages.length;
  host.send({ t: 'ping' });
  await host.wait(m => m.t === 'pong', { since: sinceMalformed, label: 'server remains responsive after invalid commands' });
  // Move to a legal adjacent tile so restore must retain spent movement and a
  // changed position, rather than accidentally recreating the initial sheet.
  const game = host.state.view.game;
  const initial = game.entities.find(e => e.eid === game.me.eid);
  const adjacent = [[initial.x + 1, initial.y], [initial.x - 1, initial.y], [initial.x, initial.y + 1], [initial.x, initial.y - 1]]
    .find(([x, y]) => ['.', 'g'].includes(game.map.tiles[y]?.[x]) && !game.entities.some(e => e.x === x && e.y === y));
  assert.ok(adjacent, 'Fixture has a legal movement destination');
  await host.command(packet('move', 'game:move', { x: adjacent[0], y: adjacent[1] }));
  const moved = host.state.view.game.entities.find(e => e.eid === game.me.eid);
  assert.notDeepEqual([moved.x, moved.y], [initial.x, initial.y]);
  assert.ok(host.state.view.game.turn.moveLeft < game.turn.moveLeft);

  const once = packet('say-once', 'game:say', { text: 'durable-exactly-once-marker' });
  const accepted = await host.command(once);
  const simultaneous = [packet('sim-host', 'game:say', { text: 'ordered-host-marker' }), packet('sim-guest', 'game:say', { text: 'ordered-guest-marker' })];
  const [hostAck, guestAck] = await Promise.all([host.command(simultaneous[0]), guest.command(simultaneous[1])]);
  assert.notEqual(hostAck.stateVersion, guestAck.stateVersion, 'Concurrent sockets receive distinct serial commits');
  await host.waitState((_view, msg) => msg.stateVersion >= Math.max(hostAck.stateVersion, guestAck.stateVersion));
  const ordered = host.state.view.game.log.filter(line => /ordered-(host|guest)-marker/.test(line.text));
  assert.equal(ordered.length, 2, 'Neither simultaneous command is lost');
  const expectedFirst = hostAck.stateVersion < guestAck.stateVersion ? 'ordered-host-marker' : 'ordered-guest-marker';
  assert.ok(ordered[0].text.includes(expectedFirst), 'Visible action order follows durable commit order');
  const staleSince = host.messages.length;
  const stale = await host.command(packet('stale-view', 'game:say', { expectedStateVersion: staleVersion, text: 'must-not-apply-stale-marker' }), false);
  assert.equal(stale.code, 'STALE_STATE');
  await host.waitState((_view, msg) => msg.stateVersion >= stale.stateVersion, staleSince);
  assert.ok(!host.state.view.game.log.some(line => line.text.includes('must-not-apply-stale-marker')));
  await host.command(packet('pause', 'game:pause', { paused: true }));
  const beforeHost = privateState(host.state.view), beforeGuest = privateState(guest.state.view);
  const hostIdentity = { ...host.hello }, guestIdentity = { ...guest.hello };
  const db = f.db();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM actions WHERE actor=? AND request_id=?').get(hostIdentity.pid, once.requestId).n, 1,
    'Acknowledgement is observable in SQLite before a crash');
  db.close();
  await f.exit('SIGKILL');
  await f.start();
  const resumedHost = await f.connect({ token: hostIdentity.token });
  const resumedGuest = await f.connect({ token: guestIdentity.token });
  assert.equal(resumedHost.hello.pid, hostIdentity.pid);
  assert.equal(resumedGuest.hello.pid, guestIdentity.pid);
  assert.deepEqual(privateState(resumedHost.state.view), beforeHost, 'HP, location, turn, resources and private goal restore exactly');
  assert.deepEqual(privateState(resumedGuest.state.view), beforeGuest);
  assert.ok(!JSON.stringify(resumedHost.state.view).includes(guestGoal.text));
  assert.ok(!JSON.stringify(resumedGuest.state.view).includes(hostGoal.text));

  const replay = await resumedHost.command(once);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.stateVersion, accepted.stateVersion, 'Replay returns the original durable outcome');
  await resumedHost.waitState(view => view.game.log.some(line => line.text.includes('durable-exactly-once-marker')));
  assert.equal(resumedHost.state.view.game.log.filter(line => line.text.includes('durable-exactly-once-marker')).length, 1);
  const conflict = await resumedHost.command({ ...once, text: 'conflicting-payload-marker' }, false);
  assert.equal(conflict.code, 'REQUEST_ID_CONFLICT');
  assert.ok(!resumedHost.state.view.game.log.some(line => line.text.includes('conflicting-payload-marker')));
  const relogged = await f.connect({ action: 'login', account: 'durable_host', password });
  assert.equal(relogged.hello.pid, hostIdentity.pid, 'Password login resumes the existing campaign identity');
  assert.equal(relogged.hello.roomCode, code);
  assert.notEqual(relogged.hello.token, hostIdentity.token, 'Re-login rotates the session credential');
  assert.deepEqual(privateState(relogged.state.view), beforeHost);
});

test('failed world commit rolls back character creation and accepted-action record before restart/retry', { timeout: 15000 }, async t => {
  const f = await fixture(t);
  const host = await f.register('durable_failure');
  await host.command(packet('create', 'lobby:create', { dungeonId: 'lmop', personaId: 'aldric', mode: 'manual' }));
  const identity = { ...host.hello }, code = host.state.view.room.code;
  const db = f.db();
  const worldBefore = db.prepare("SELECT value FROM documents WHERE key='world'").get().value;
  const charsBefore = db.prepare("SELECT value FROM documents WHERE key='characters'").get()?.value;
  db.exec("CREATE TRIGGER reject_world_update BEFORE UPDATE ON documents WHEN OLD.key='world' BEGIN SELECT RAISE(ABORT, 'simulated disk failure'); END;");
  const command = packet('failed-sheet', 'room:charsheet', { sheet: sheet('Rollback hero') });
  const since = host.messages.length;
  host.send(command);
  await host.wait(m => m.t === 's:error' && m.code === 'STORAGE_UNAVAILABLE', { since, label: 'visible storage failure' });
  await f.waitForExit();
  assert.ok(!host.messages.slice(since).some(m => m.t === 's:ack' && m.requestId === command.requestId && m.ok), 'No success acknowledgement escapes a failed commit');
  assert.ok(!host.messages.slice(since).some(m => m.t === 's:state' && m.view?.mySheet), 'Uncommitted character is never broadcast');
  assert.equal(db.prepare("SELECT value FROM documents WHERE key='world'").get().value, worldBefore, 'Last acknowledged world stays intact');
  assert.equal(db.prepare("SELECT value FROM documents WHERE key='characters'").get()?.value, charsBefore, 'Character store participates in the same rollback');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM actions WHERE actor=? AND request_id=?').get(identity.pid, command.requestId).n, 0);
  db.exec('DROP TRIGGER reject_world_update'); db.close();
  await f.start();
  const resumed = await f.connect({ token: identity.token });
  assert.equal(resumed.hello.pid, identity.pid); assert.equal(resumed.hello.roomCode, code);
  assert.equal(resumed.state.view.mySheet, null); assert.deepEqual(resumed.hello.characters, []);
  const retry = await resumed.command(command);
  assert.notEqual(retry.duplicate, true, 'The uncommitted attempt does not consume the request ID');
  assert.equal(resumed.state.view.mySheet.name, 'Rollback hero');
  await resumed.command(packet('ready', 'room:ready', { ready: true }));
  await resumed.command(packet('start', 'room:start'));
  await resumed.waitState(view => view.phase === 'confirm');
  await resumed.command(packet('confirm', 'room:confirm'));
  await resumed.waitState(view => view.phase === 'playing' && view.game.state === 'playing');
});
