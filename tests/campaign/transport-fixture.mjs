import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const password = 'Campaign-test-1234';
export const packet = (requestId, t, payload = {}) => ({ protocolVersion: 1, requestId, t, ...payload });
export async function freePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

class Client {
  constructor(port, log) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.messages = []; this.waiters = new Set(); this.hello = null; this.view = null; this.library = null; this.log = log;
    this.sequence = 0; this.requestPrefix = randomUUID();
    this.ws.on('message', raw => {
      const msg = JSON.parse(raw.toString()); this.messages.push(msg);
      if (msg.t === 's:hello') this.hello = msg;
      if (msg.t === 's:campaign') this.view = msg.view;
      if (msg.t === 's:campaign-library') this.library = msg.view;
      for (const waiter of [...this.waiters]) waiter();
    });
    this.ws.on('error', () => {});
  }
  wait(predicate, { since = 0, timeout = 5000, label = 'message' } = {}) {
    return new Promise((resolve, reject) => {
      const finish = (value, error) => { clearTimeout(timer); this.waiters.delete(check); error ? reject(error) : resolve(value); };
      const check = () => { const found = this.messages.slice(since).find(predicate); if (found) finish(found); };
      const timer = setTimeout(() => finish(null, new Error(`Timed out: ${label}; messages=${JSON.stringify(this.messages.slice(-3)).slice(0, 4000)}\n${this.log()}`)), timeout);
      this.waiters.add(check); check();
    });
  }
  send(msg) { this.ws.send(JSON.stringify(msg)); }
  async identify(hello) {
    const since = this.messages.length;
    this.send({ t: 'hello', protocolVersion: 1, ...hello });
    const response = await this.wait(m => m.t === 's:hello' || (m.t === 's:error' && m.auth), { since, label: 'hello' });
    assert.equal(response.t, 's:hello', JSON.stringify(response));
    await this.wait(m => m.t === 's:campaign-library', { since, label: 'initial library' });
    return this;
  }
  async connect(hello) {
    await new Promise((resolve, reject) => { this.ws.once('open', resolve); this.ws.once('error', reject); });
    return this.identify(hello);
  }
  async command(msg, expected = true) {
    const since = this.messages.length; this.send(msg);
    const ack = await this.wait(m => m.t === 's:ack' && m.requestId === msg.requestId, { since, label: msg.t + ' acknowledgement' });
    assert.equal(ack.ok, expected, JSON.stringify(ack)); return ack;
  }
  cmd(t, payload = {}, expected = true) { return this.command(packet(this.requestPrefix + '-' + (++this.sequence), 'campaign:' + t, payload), expected); }
  async barrier() {
    const since = this.messages.length; this.send({ t: 'ping' });
    await this.wait(m => m.t === 'pong', { since, label: 'socket barrier' });
  }
}

export async function fixture(t, env = {}) {
  const data = await mkdtemp(join(tmpdir(), 'lantern-transport-')), port = await freePort(), clients = [];
  let child, log = '';
  const running = () => child && child.exitCode === null && child.signalCode === null;
  const exit = async (signal = 'SIGKILL') => {
    if (!running()) return;
    const done = new Promise(resolve => child.once('exit', resolve)); child.kill(signal); await done;
  };
  t.after(async () => { await exit(); for (const client of clients) client.ws.terminate(); await rm(data, { recursive: true, force: true }); });
  const start = async overrides => {
    assert.ok(!running()); log = '';
    child = spawn(process.execPath, ['server/index.mjs'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: {
      ...process.env, DND_ENABLE_LEGACY: '0', DND_ART_LAB: '0', DND_PILOT_FREE: '0', DND_PAYMENTS_ENABLED: '0',
      DND_STRIPE_SECRET_KEY: '', DND_STRIPE_PRICE_ID: '', DND_STRIPE_WEBHOOK_SECRET: '', DND_PUBLIC_ORIGIN: '',
      DND_LLM_KEY: '', DND_OFFLINE: '1', DND_SEED: '421', DND_PORT: String(port), DND_DATA_DIR: data, ...env, ...overrides,
    } });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Startup timeout\n' + log)), 5000);
      const failed = () => { clearTimeout(timer); reject(new Error('Server exited during startup\n' + log)); };
      child.once('exit', failed);
      const collect = chunk => { log = (log + chunk).slice(-16000); if (log.includes('已启动:')) { clearTimeout(timer); child.off('exit', failed); resolve(); } };
      child.stdout.on('data', collect); child.stderr.on('data', collect);
    });
  };
  const connect = async hello => { const client = new Client(port, () => log); clients.push(client); return client.connect(hello); };
  const db = () => new DatabaseSync(join(data, 'adventures.sqlite'));
  const read = key => { const connection = db(); try { const row = connection.prepare('SELECT value FROM documents WHERE key=?').get(key); return row ? JSON.parse(row.value) : null; } finally { connection.close(); } };
  await start();
  return { data, port, url: `http://127.0.0.1:${port}`, start, exit, connect, db, read,
    register: account => connect({ action: 'register', account, password }),
    waitForExit: () => running() ? new Promise(resolve => child.once('exit', resolve)) : Promise.resolve(),
    async http(path, { token, body, method = body ? 'POST' : 'GET', ...options } = {}) {
      return fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), ...options });
    },
  };
}

export async function party(f, prefix = 'party', { start = true } = {}) {
  const host = await f.register(prefix + '_host'), guest = await f.register(prefix + '_guest');
  await host.cmd('create', { uiLocale: 'en', narrationLocale: 'en' });
  const campaignId = host.view.campaign.id, code = host.view.campaign.code;
  await guest.cmd('join', { code, uiLocale: 'zh-CN' });
  for (const [client, presetId] of [[host, 'fighter'], [guest, 'cleric']]) {
    await client.cmd('preset', { campaignId, presetId });
    await client.cmd('ready', { campaignId, ready: true });
  }
  if (start) {
    await host.cmd('start', { campaignId });
    await guest.wait(m => m.t === 's:campaign' && !!m.view.game, { label: 'guest started campaign' });
  }
  return { host, guest, campaignId, code };
}
