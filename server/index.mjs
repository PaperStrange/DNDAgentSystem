// Authoritative single-server host: validated commands, durable commits, private views.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { join, extname, dirname, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { config } from './config.mjs';
import { dataRoot } from './paths.mjs';
import { setSeed, uid } from './util.mjs';
import { Rooms } from './game/rooms.mjs';
import { registerAccount, verifyAccount } from './accounts.mjs';
import { AuthLimiter } from './auth-limiter.mjs';
import { listByAccount, importEntry } from './characters.mjs';
import { storage } from './storage.mjs';
import { DurableRuntime, acquireServerLock } from './runtime.mjs';
import { PROTOCOL_VERSION, validateCommand, commandFingerprint } from './protocol.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = resolve(root, 'public');
mkdirSync(dataRoot, { recursive: true, mode: 0o700 });
const releaseLock = acquireServerLock();
process.once('exit', releaseLock);
if (config.seed !== null && config.seed !== undefined) setSeed(config.seed);
const rooms = new Rooms();
const players = new Map();
const accountSessions = new Map();
const authLimiter = new AuthLimiter();
const newToken = () => 'tk_' + randomBytes(18).toString('hex');
const runtime = new DurableRuntime(rooms, players, accountSessions, { onFailure(error) {
  console.error('[storage] Durable commit failed; stopping to preserve the last committed save:', error.message);
  for (const p of players.values()) {
    try { p.ws?.send(JSON.stringify({ t: 's:error', code: 'STORAGE_UNAVAILABLE', msg: '保存失败，服务已暂停。请稍后重新连接。' })); } catch {}
    try { p.ws?.close(1011, 'storage-unavailable'); } catch {}
  }
  setTimeout(() => process.exit(1), 20);
} });
rooms.bindRegistry(pid => players.get(pid)?.name || pid, pid => !!players.get(pid)?.online,
  broadcastRoom, uniqueIpCount, pid => players.get(pid) || null, pid => players.get(pid)?.account || null);
runtime.restore();

function uniqueIpCount() { return new Set([...players.values()].filter(p => p.online).map(p => p.ip).filter(Boolean)).size; }
function rawSend(player, obj) {
  if (player?.ws?.readyState === 1) {
    try { player.ws.send(JSON.stringify({ protocolVersion: PROTOCOL_VERSION, ...obj })); }
    catch { /* Connection can close after the readiness check; retry is idempotent. */ }
  }
}
function send(pid, obj) { runtime.emit(() => rawSend(players.get(pid), obj)); }
function stateFor(player) { return { t: 's:state', stateVersion: runtime.version, view: rooms.snapshotFor(player) }; }
function broadcastLobby() {
  if (runtime.failed) return;
  for (const p of players.values()) if (!p.roomCode && p.online) send(p.pid, stateFor(p));
}
function broadcastRoom(room) {
  if (!room || runtime.failed) return;
  if (!runtime.active) runtime.checkpoint();
  runtime.emit(() => {
    if (rooms.rooms.get(room.code) !== room) return;
    for (const pid of room.members) { const p = players.get(pid); if (p) rawSend(p, stateFor(p)); }
  });
}
function sendState(player) { runtime.emit(() => rawSend(player, stateFor(player))); }
function errorTo(player, msg, code, extra = {}) { send(player.pid, { t: 's:error', msg, code, ...extra }); }
function hello(player) {
  send(player.pid, { t: 's:hello', pid: player.pid, name: player.name, roomCode: player.roomCode,
    token: player.token, account: player.account || null, characters: listByAccount(player.account) });
  sendState(player);
}
function replyResult(player, msg, res) {
  if (res?.err || res?.ok === false) {
    errorTo(player, res.err || res.msg || '操作未完成', 'COMMAND_REJECTED', { requestId: msg.requestId });
    return;
  }
  if (msg.t === 'roster:import') send(player.pid, { t: 's:roster-import', ...res, account: player.account, requestId: msg.requestId });
  else if (msg.t === 'game:eval') send(player.pid, { t: 's:eval', eval: res });
  else if (msg.t === 'room:bg-random') send(player.pid, { t: 's:bg', text: res?.text });
  else if (msg.t === 'game:log-export') send(player.pid, { t: 's:log-export', text: res?.logText, filename: res?.filename });
  if (res?.kicked) {
    const victim = players.get(res.victimPid);
    if (victim) { send(victim.pid, { t: 's:kicked' }); sendState(victim); }
  }
  if (res?.left) sendState(player);
  const room = rooms.roomOf(player);
  if (room) broadcastRoom(room);
  if (res?.room && res.room !== room) broadcastRoom(res.room);
}
async function handleCommand(player, msg, ws) {
  const invalid = validateCommand(msg);
  if (invalid) {
    errorTo(player, '请求格式或协议版本不受支持', invalid, { requestId: typeof msg?.requestId === 'string' ? msg.requestId.slice(0, 128) : undefined });
    return;
  }
  if (msg.t === 'ping') return send(player.pid, { t: 'pong' });
  // These return presentation only. Model latency cannot hold a rules transaction.
  if (['game:eval', 'room:bg-random', 'game:log-export'].includes(msg.t)) {
    const room = rooms.roomOf(player);
    const result = await rooms.dispatch(player, msg);
    if (player.ws !== ws || rooms.roomOf(player) !== room) return;
    replyResult(player, msg, result);
    if (msg.requestId) send(player.pid, { t: 's:ack', requestId: msg.requestId, ok: !result?.err, stateVersion: runtime.version });
    return;
  }
  const fingerprint = commandFingerprint(msg);
  let duplicate = false;
  const outcome = await runtime.run(async () => {
    if (player.ws !== ws || !player.online) return { err: '连接已被替换' };
    if (msg.requestId) {
      const previous = storage.findAction(player.pid, msg.requestId);
      if (previous) {
        duplicate = true;
        if (previous.command !== fingerprint) return { ack: { ok: false, code: 'REQUEST_ID_CONFLICT', msg: '请求编号已经用于其他操作' } };
        return { ack: { ...previous.outcome, duplicate: true } };
      }
    }
    if (msg.expectedStateVersion !== undefined && msg.expectedStateVersion !== runtime.version) {
      return { err: '状态已更新，请重试', code: 'STALE_STATE' };
    }
    let result;
    if (msg.t === 'roster:import') {
      if (!player.account) result = { err: '请先登录账号' };
      else {
        const map = Object.create(null), errors = [];
        for (const entry of (Array.isArray(msg.entries) ? msg.entries.slice(0, 60) : [])) {
          const rosterId = String(entry?.rosterId || '').slice(0, 128);
          const r = importEntry(player.account, rosterId, entry?.sheet || {});
          if (r.err) errors.push({ rosterId, reason: r.err }); else map[rosterId] = r.characterId;
        }
        result = { map, errors };
      }
    } else result = await rooms.dispatch(player, msg);
    if (result?.room && !result.left && !result.kicked) player.roomCode = result.room.code;
    replyResult(player, msg, result);
    return result;
  }, (res, version) => {
    const ack = res?.ack ? { stateVersion: version, ...res.ack } : { ok: !res?.err && res?.ok !== false, code: res?.code || (res?.err || res?.ok === false ? 'COMMAND_REJECTED' : 'OK'),
      ...(res?.err || res?.msg ? { msg: res.err || res.msg } : {}), stateVersion: version };
    if (msg.requestId && !duplicate) storage.recordAction(player.pid, msg.requestId, fingerprint, ack);
    return ack;
  });
  if (msg.requestId) send(player.pid, { t: 's:ack', requestId: msg.requestId, ...outcome });
  if (duplicate || outcome.code === 'STALE_STATE') sendState(player);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    if (path === '/') path = '/index.html';
    const file = resolve(pub, '.' + path);
    if (!file.startsWith(pub + sep) || !(await stat(file)).isFile()) { res.writeHead(404); res.end('Not Found'); return; }
    const contents = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(contents);
  } catch { res.writeHead(404); res.end('Not Found'); }
});
const OFFLINE_REMOVABLE_PHASES = new Set(['prepare', 'ended', 'confirm']);
const OFFLINE_REMOVE_MS = Number(process.env.DND_OFFLINE_REMOVE_MS) > 0 ? Number(process.env.DND_OFFLINE_REMOVE_MS) : 60e3;
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 128 * 1024 });
wss.on('connection', (ws, req) => {
  if (req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) { ws.close(1008, 'origin-not-allowed'); return; }
    } catch { ws.close(1008, 'origin-not-allowed'); return; }
  }
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  let pid = null, queued = 0, rate = { start: Date.now(), count: 0 };
  let inbound = Promise.resolve();
  ws.on('message', raw => {
    if (Date.now() - rate.start >= 1000) rate = { start: Date.now(), count: 0 };
    if (++rate.count > 60 || queued >= 64) return;
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
    queued++;
    inbound = inbound.then(async () => {
      if (ws.readyState !== 1 || runtime.failed) return;
      if (msg.t !== 'hello') {
        const p = players.get(pid);
        if (p?.online && p.ws === ws) await handleCommand(p, msg, ws);
        return;
      }
      if (msg.protocolVersion !== undefined && msg.protocolVersion !== PROTOCOL_VERSION) {
        ws.send(JSON.stringify({ t: 's:error', code: 'UNSUPPORTED_PROTOCOL', auth: true, msg: '请刷新客户端后重试' })); return;
      }
      const name = String(msg.name || '冒险者').slice(0, 16);
      let authenticatedAccount = null;
      if (msg.action === 'login' || msg.action === 'register') {
        const account = String(msg.account || '').trim();
        const permit = authLimiter.begin({ ip, account });
        if (permit.err) { ws.send(JSON.stringify({ t: 's:error', msg: permit.err, auth: true, code: permit.code, retryAfterMs: permit.retryAfterMs })); return; }
        let auth;
        try { auth = await (msg.action === 'register' ? registerAccount(account, msg.password) : verifyAccount(account, msg.password)); }
        finally { permit.release(); }
        if (ws.readyState !== 1) return;
        if (auth.err) { ws.send(JSON.stringify({ t: 's:error', msg: auth.err, auth: true })); return; }
        authenticatedAccount = account;
      }
      await runtime.run(() => {
        // Retire this socket's previous guest without leaving a phantom player.
        const previous = players.get(pid);
        let player;
        if (authenticatedAccount) {
          player = [...players.values()].find(p => p.account === authenticatedAccount);
          if (player?.ws && player.ws !== ws) {
            const oldSocket = player.ws;
            runtime.emit(() => { if (oldSocket.readyState === 1) oldSocket.send(JSON.stringify({ t: 's:auth-kicked', msg: '账号已在其他会话登录' })); oldSocket.close(4001, 'replaced-by-new-login'); });
          }
          if (!player) player = { pid: uid('p'), roomCode: null };
          Object.assign(player, { name: authenticatedAccount, account: authenticatedAccount, token: newToken() });
          accountSessions.set(authenticatedAccount, player.token);
        } else if (typeof msg.token === 'string') {
          player = [...players.values()].find(p => p.token === msg.token);
          if (!player) runtime.emit(() => ws.send(JSON.stringify({ t: 's:error', msg: '登录状态已失效，请重新登录', auth: true })));
          else if (player.ws && player.ws !== ws) { const oldSocket = player.ws; runtime.emit(() => oldSocket.close(4001, 'reconnected')); }
        }
        if (!player && previous?.ws === ws && !msg.token) player = previous;
        if (!player) player = { pid: uid('p'), name, token: newToken(), account: null, roomCode: null };
        if (previous && previous !== player && previous.ws === ws) {
          previous.ws = null; previous.online = false;
          if (!previous.account && !previous.roomCode) players.delete(previous.pid);
        }
        pid = player.pid;
        Object.assign(player, { ws, online: true, ip });
        ws.__pid = pid; players.set(pid, player);
        if (msg.rename && !player.account) player.name = name;
        const room = rooms.roomOf(player);
        runtime.resume(room);
        room?.game?.notifyPresence?.(pid);
        hello(player);
        if (room) broadcastRoom(room);
      });
    }).catch(error => {
      if (!runtime.failed) {
        console.error('[server] request failed:', error.message);
        try { ws.send(JSON.stringify({ t: 's:error', code: 'REQUEST_FAILED', requestId: msg.requestId, msg: '请求未完成，请稍后重试' })); } catch {}
      }
    }).finally(() => { queued--; });
  });
  ws.on('close', () => {
    if (runtime.failed) return;
    runtime.run(() => {
      const p = players.get(pid);
      if (!p || p.ws !== ws) return;
      p.online = false; p.ws = null;
      const room = rooms.roomOf(p);
      if (room) {
        room.game?.notifyPresence?.(pid);
        broadcastRoom(room);
        if (OFFLINE_REMOVABLE_PHASES.has(room.phase)) setTimeout(() => {
          runtime.run(() => {
            const current = players.get(pid);
            if (current && !current.online && current.roomCode === room.code && OFFLINE_REMOVABLE_PHASES.has(room.phase)) {
              rooms.leaveRoom(current); broadcastRoom(room);
            }
          }).catch(() => {});
        }, OFFLINE_REMOVE_MS).unref();
      }
      setTimeout(() => {
        runtime.run(() => {
          const current = players.get(pid);
          if (current && !current.online && !current.roomCode) players.delete(pid);
        }).catch(() => {});
      }, 600e3).unref();
    }).then(broadcastLobby).catch(() => {});
  });
  ws.on('error', () => {});
});
setInterval(broadcastLobby, 5000).unref();
setInterval(() => runtime.run(() => rooms.sweep()).catch(() => {}), 300e3).unref();
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));
process.on('uncaughtException', error => runtime.fail(error));
process.on('unhandledRejection', error => runtime.fail(error instanceof Error ? error : new Error(String(error))));
server.listen(config.port, () => console.log('🎲 DNDAgentSystem 已启动: http://localhost:' + config.port));
