// Authoritative single-server host: validated commands, durable commits, private views.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { join, extname, dirname, resolve, sep, posix } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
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
import * as campaignEngine from './campaign/engine.mjs';
import { CampaignService } from './campaign/service.mjs';
import { createPilotService, pilotConfigFromEnv } from './pilot/service.mjs';
import { PilotError, sendJson } from './pilot/common.mjs';
import { createCampaignNarrator } from './campaign/narration.mjs';
import { createArtLab } from './campaign/art-lab.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = resolve(root, 'public');
const legacyEnabled = process.env.DND_ENABLE_LEGACY === '1';
const artLabEnabled = process.env.DND_ART_LAB === '1';
const artLab = artLabEnabled ? createArtLab() : null;
const solo = process.env.DND_SOLO_PREVIEW === '1' ? createArtLab({ solo: true }) : null;
mkdirSync(dataRoot, { recursive: true, mode: 0o700 });
const releaseLock = acquireServerLock();
process.once('exit', releaseLock);
if (config.seed !== null && config.seed !== undefined) setSeed(config.seed);
const rooms = new Rooms();
const players = new Map();
const accountSessions = new Map();
const authLimiter = new AuthLimiter();
const newToken = () => 'tk_' + randomBytes(18).toString('hex');
let campaigns;
function bearer(req) {
  const header = req.headers.authorization;
  return typeof header === 'string' && /^Bearer [^\s]+$/.test(header) ? header.slice(7) : null;
}
const pilot = createPilotService({ storage, ...pilotConfigFromEnv(),
  resolveAccount(req) {
    const token = bearer(req);
    if (!token) return null;
    const player = [...players.values()].find(p => p.token === token && p.account && accountSessions.get(p.account) === token);
    return player?.account || null;
  },
  authorizeCampaign: (account, id) => campaigns?.canAccessCampaign(account, id) || false,
  authorizeCheckout: (account, id) => campaigns?.canAccessCampaign(account, id, { hostOnly: true }) || false,
  onCampaignAccessChange(id) { narrator.invalidate(id); broadcastCampaign(id); },
  isAdmin(req) {
    const expected = process.env.DND_PILOT_ADMIN_TOKEN, provided = bearer(req);
    if (!expected || !provided) return false;
    const a = Buffer.from(expected), b = Buffer.from(provided);
    return a.length === b.length && timingSafeEqual(a, b);
  },
});
campaigns = new CampaignService({ store: storage, engine: campaignEngine, pilot, seed: config.seed,
  isOnline: account => [...players.values()].some(p => p.account === account && p.online) });
const runtime = new DurableRuntime(rooms, players, accountSessions, { onFailure(error) {
  console.error('[storage] Durable commit failed; stopping to preserve the last committed save:', error.message);
  for (const p of players.values()) {
    try { p.ws?.send(JSON.stringify({ t: 's:error', code: 'STORAGE_UNAVAILABLE', msg: '保存失败，服务已暂停。请稍后重新连接。' })); } catch {}
    try { p.ws?.close(1011, 'storage-unavailable'); } catch {}
  }
  setTimeout(() => process.exit(1), 20);
} });
const npcDialogue = process.env.DND_NPC_DIALOGUE === '1' && process.env.DND_OFFLINE !== '1';
const narrator = createCampaignNarrator({ storage, pilot, npcDialogue,
  runMutation: fn => runtime.run(fn), onChange: broadcastCampaign });
rooms.bindRegistry(pid => players.get(pid)?.name || pid, pid => !!players.get(pid)?.online,
  broadcastRoom, uniqueIpCount, pid => players.get(pid) || null, pid => players.get(pid)?.account || null);
runtime.restore();
await runtime.run(() => pilot.metrics.retain());
await narrator.recoverPending();

function uniqueIpCount() { return new Set([...players.values()].filter(p => p.online).map(p => p.ip).filter(Boolean)).size; }
function rawSend(player, obj) {
  if (player?.ws?.readyState === 1) {
    try { player.ws.send(JSON.stringify({ protocolVersion: PROTOCOL_VERSION, ...obj })); }
    catch { /* Connection can close after the readiness check; retry is idempotent. */ }
  }
}
function send(pid, obj) { runtime.emit(() => rawSend(players.get(pid), obj)); }
function stateFor(player) { return { t: 's:state', stateVersion: runtime.version,
  view: legacyEnabled ? rooms.snapshotFor(player) : { view: 'campaign-home', account: player.account || null } }; }
function sendCampaignLibrary(player) {
  runtime.emit(() => rawSend(player, { t: 's:campaign-library', account: player.account || null,
    stateVersion: runtime.version, view: campaigns.listAccount(player.account) }));
}
function sendCampaign(player, campaignId) {
  runtime.emit(() => {
    const view = campaigns.snapshotForAccount(campaignId, player.account);
    if (view) rawSend(player, { t: 's:campaign', account: player.account, stateVersion: runtime.version, view });
  });
}
function broadcastCampaign(campaignId) {
  runtime.emit(() => {
    for (const player of players.values()) {
      if (!player.online || !player.account) continue;
      const view = campaigns.snapshotForAccount(campaignId, player.account);
      if (!view) continue;
      if (player.campaignId === campaignId) rawSend(player, { t: 's:campaign', account: player.account, stateVersion: runtime.version, view });
      else rawSend(player, { t: 's:campaign-library', account: player.account, stateVersion: runtime.version, view: campaigns.listAccount(player.account) });
    }
  });
}
function broadcastLobby() {
  if (runtime.failed || !legacyEnabled) return;
  for (const p of players.values()) if (!p.roomCode && p.online) send(p.pid, stateFor(p));
}
function broadcastRoom(room) {
  if (!room || runtime.failed || !legacyEnabled) return;
  if (!runtime.active) runtime.checkpoint();
  runtime.emit(() => {
    if (rooms.rooms.get(room.code) !== room) return;
    for (const pid of room.members) { const p = players.get(pid); if (p) rawSend(p, stateFor(p)); }
  });
}
function sendState(player) { runtime.emit(() => rawSend(player, stateFor(player))); }
function errorTo(player, msg, code, extra = {}) { send(player.pid, { t: 's:error', msg, code, ...extra }); }
function hello(player) {
  send(player.pid, { t: 's:hello', pid: player.pid, name: player.name, roomCode: legacyEnabled ? player.roomCode : null,
    token: player.token, account: player.account || null, characters: legacyEnabled ? listByAccount(player.account) : [] });
  sendCampaignLibrary(player);
  if (legacyEnabled) sendState(player);
}
function replyResult(player, msg, res) {
  if (res?.err || res?.ok === false) {
    errorTo(player, res.err || res.msg || '操作未完成', res.code || 'COMMAND_REJECTED', { requestId: msg.requestId, errorKey: res.errorKey, args: res.args });
    return;
  }
  if (msg.t.startsWith('campaign:')) {
    if (msg.t === 'campaign:list') { player.campaignId = null; sendCampaignLibrary(player); }
    else if (res.campaignId) {
      player.campaignId = res.campaignId;
      if (res.changed) broadcastCampaign(res.campaignId); else sendCampaign(player, res.campaignId);
    }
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
  if (!legacyEnabled && !msg.t.startsWith('campaign:')) {
    errorTo(player, 'The legacy prototype is disabled. Open The Lantern Road to play.', 'LEGACY_DISABLED', { requestId: msg.requestId });
    return;
  }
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
    if (msg.t.startsWith('campaign:')) {
      const before = msg.campaignId ? campaigns._read(msg.campaignId) : null;
      result = campaigns.dispatch(player, msg);
      if (result.ok && result.changed && result.campaignId) recordCampaignMilestones(player, msg, result, before);
      if (result.ok && ['campaign:open', 'campaign:chronicle'].includes(msg.t)) recordOnlineCampaignSession(player.account, result.campaignId);
    } else if (msg.t === 'roster:import') {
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
      ...(res?.campaignId ? { campaignId: res.campaignId } : {}),
      ...(res?.err || res?.msg ? { msg: res.err || res.msg } : {}), stateVersion: version };
    if (msg.requestId && !duplicate) storage.recordAction(player.pid, msg.requestId, fingerprint, ack);
    return ack;
  });
  if (msg.requestId) send(player.pid, { t: 's:ack', requestId: msg.requestId, ...outcome });
  if (duplicate || outcome.code === 'STALE_STATE') {
    if (msg.t.startsWith('campaign:')) {
      if (msg.t === 'campaign:list') player.campaignId = null;
      const id = outcome.campaignId || msg.campaignId;
      if (id && campaigns.snapshotForAccount(id, player.account)) { player.campaignId = id; sendCampaign(player, id); }
      else sendCampaignLibrary(player);
    } else sendState(player);
  }
}

function recordCampaignMilestones(player, msg, result, before) {
  const after = campaigns._read(result.campaignId);
  const events = [];
  let narrationKind = ['campaign:start', 'campaign:advance'].includes(msg.t) ? 'episode-start' : null;
  if (msg.t === 'campaign:start') {
    const memberAccounts = campaigns.activeAccounts(after.id);
    events.push({ id: after.id + ':enrolled', type: 'party_enrolled', memberAccounts });
    recordOnlineCampaignSession(player.account, after.id);
  }
  if (before?.game?.phase !== 'combat' && after.game?.phase === 'combat') {
    events.push({ id: after.id + ':first-encounter', type: 'first_encounter', assisted: null });
    narrationKind = 'encounter-start';
  }
  for (const episodeId of after.game?.completedEpisodes || []) {
    if (!before?.game?.completedEpisodes?.includes(episodeId)) {
      events.push({ id: after.id + ':completed:' + episodeId, type: 'episode_completed', episodeIndex: after.game.episodeIndex });
      narrationKind = 'episode-complete';
    }
  }
  for (const event of events) {
    try { pilot.metrics.recordEvent(player.account, { campaignId: after.id, ...event }); }
    catch (error) {
      if (!(error instanceof PilotError)) throw error;
      console.error('[pilot] Optional metric not recorded:', error.code);
    }
  }
  if (after.game) runtime.emit(() => {
    const trigger = { campaignId: after.id, version: after.version, episodeIndex: after.game.episodeIndex };
    narrator.invalidate(after.id, trigger);
    // Only a newly committed public NPC exchange can schedule a selection.
    // Opening or reconnecting to an existing journal never dispatches work.
    const choice = npcDialogue && msg.t === 'campaign:act' && msg.action?.type === 'interact' && trigger.episodeIndex === 0 &&
      after.game.chronicle.findLast(entry => entry.id > before.game.logSequence && entry.key === 'story.choice' && entry.reply && !entry.privateTo);
    if (!choice && !narrationKind) return;
    const milestone = choice ? { kind: 'npc-dialogue', eventId: choice.id } : { kind: narrationKind };
    narrator.schedule({ ...trigger, ...milestone }).catch(error => {
      if (!runtime.failed) console.error('[narration] Using authored fallback:', error.code || error.message);
    });
  });
}

function recordOnlineCampaignSession(account, campaignId) {
  const record = campaigns._read(campaignId);
  if (!record?.game || ['ended', 'defeat'].includes(record.game.phase) || !campaigns.canAccessCampaign(account, campaignId)) return;
  const memberAccounts = campaigns.activeAccounts(campaignId).filter(member => [...players.values()].some(p => p.account === member && p.online));
  if (memberAccounts.length < 2) return;
  try { pilot.metrics.recordSession(account, campaignId, memberAccounts); }
  catch (error) {
    if (!(error instanceof PilotError)) throw error;
    console.error('[pilot] Optional session metric not recorded:', error.code);
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const campaignStaticFiles = new Set(['/campaign.html', '/rules.html', '/offline.html', '/manifest.webmanifest', '/sw.js',
  '/css/campaign.css', '/js/net.mjs', '/js/identity-storage.mjs', '/js/campaign-art.mjs', '/js/campaign-tabletop.mjs',
  '/vendor/three/three.module.js', '/vendor/three/three.core.js',
  '/vendor/three/addons/renderers/SVGRenderer.js', '/vendor/three/addons/renderers/Projector.js',
  '/vendor/three/addons/loaders/GLTFLoader.js', '/vendor/three/addons/utils/SkeletonUtils.js',
  '/vendor/three/addons/utils/BufferGeometryUtils.js', '/shared/reedwake.mjs',
  '/shared/campaign-contract.mjs', '/shared/campaign-messages.mjs', '/shared/campaign-content.mjs']);
const campaignStaticPath = path => campaignStaticFiles.has(path) || path.startsWith('/js/campaign/') || path.startsWith('/assets/campaign/');
const artLabStaticPath = path => path === '/art-lab.html' || path === '/css/art-lab.css' || path.startsWith('/js/art-lab/');
const server = createServer(async (req, res) => {
  try {
    const endpoint = new URL(req.url, 'http://local').pathname;
    if (endpoint === '/api/campaign-features' && req.method === 'GET') {
      sendJson(res, 200, { solo: !!solo }); return;
    }
    if (endpoint === '/api/art-lab' || endpoint === '/api/solo') {
      const session = endpoint === '/api/solo' ? solo : artLab;
      if (!session) { sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Not Found' }); return; }
      await session.handleHttp(req, res); return;
    }
    if (req.url.startsWith('/api/pilot/')) {
      if (runtime.failed) { sendJson(res, 503, { code: 'STORAGE_UNAVAILABLE', error: 'Storage is unavailable.' }); return; }
      if (await pilot.handleHttp(req, res)) return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end('Method Not Allowed'); return; }
    // Normalize before mapping the gated legacy entry point so encoded slashes
    // or dot segments cannot resolve to the old index.html through the filesystem.
    let path = posix.normalize(decodeURIComponent(new URL(req.url, 'http://local').pathname).replaceAll('\\', '/'));
    if (path === '/' || path === '/index.html') path = '/campaign.html';
    if (path === '/legacy.html') {
      if (!legacyEnabled) { res.writeHead(404); res.end('Not Found'); return; }
      path = '/index.html';
    }
    if (artLabStaticPath(path) && !artLabEnabled || !legacyEnabled && !campaignStaticPath(path) && !(artLabEnabled && artLabStaticPath(path))) {
      res.writeHead(404); res.end('Not Found'); return;
    }
    const file = resolve(pub, '.' + path);
    if (!file.startsWith(pub + sep) || !(await stat(file)).isFile()) { res.writeHead(404); res.end('Not Found'); return; }
    const contents = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : contents);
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
        const room = legacyEnabled ? rooms.roomOf(player) : null;
        if (legacyEnabled) runtime.resume(room);
        room?.game?.notifyPresence?.(pid);
        hello(player);
        if (room) broadcastRoom(room);
        for (const saved of campaigns.listAccount(player.account).campaigns) if (saved.active) {
          broadcastCampaign(saved.id); recordOnlineCampaignSession(player.account, saved.id);
        }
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
      const room = legacyEnabled ? rooms.roomOf(p) : null;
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
      for (const saved of campaigns.listAccount(p.account).campaigns) if (saved.active) broadcastCampaign(saved.id);
      setTimeout(() => {
        runtime.run(() => {
          const current = players.get(pid);
          // Authenticated campaign identities outlive a socket. Pruning them
          // would expire resumable tokens and change the actor key used by
          // durable request receipts after an ordinary offline break.
          if (current && !current.account && !current.online && !current.roomCode) players.delete(pid);
        }).catch(() => {});
      }, 600e3).unref();
    }).then(broadcastLobby).catch(() => {});
  });
  ws.on('error', () => {});
});
setInterval(broadcastLobby, 5000).unref();
setInterval(() => runtime.run(() => pilot.metrics.retain()).catch(() => {}), 3600e3).unref();
if (legacyEnabled) setInterval(() => runtime.run(() => rooms.sweep()).catch(() => {}), 300e3).unref();
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));
process.on('uncaughtException', error => runtime.fail(error));
process.on('unhandledRejection', error => runtime.fail(error instanceof Error ? error : new Error(String(error))));
server.listen(config.port, () => console.log('🎲 DNDAgentSystem 已启动: http://localhost:' + config.port));
