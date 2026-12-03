// Opt-in visual comparison sandbox. One in-memory, real rules-engine game feeds
// every renderer. No storage, account, model, payment, or campaign-service calls.
import { randomBytes } from 'node:crypto';
import { createCampaignGame, applyAction, snapshotGame } from './engine.mjs';
import { validateCampaignAction } from '../../public/shared/campaign-contract.mjs';

const PRESETS = Object.freeze([
  { id: 'lab-fighter', name: 'Rowan', presetId: 'fighter' },
  { id: 'lab-rogue', name: 'Pip', presetId: 'rogue' },
  { id: 'lab-cleric', name: 'Mira', presetId: 'cleric' },
]);
const FIELDS = { create: ['op'], select: ['op', 'sessionId', 'memberId'], reset: ['op', 'sessionId'],
  act: ['op', 'sessionId', 'memberId', 'action'] };
const TEXT = {
  INVALID_REQUEST: ['Choose a supported demo request.', '请选择支持的演示请求。'],
  INVALID_ACTION: ['Choose a supported game action.', '请选择支持的游戏行动。'],
  INVALID_MEMBER: ['Choose one of the three demo characters.', '请选择三个演示角色之一。'],
  SESSION_NOT_FOUND: ['This demo has expired. Start a new comparison.', '本次演示已过期，请重新开始比较。'],
  SESSION_LIMIT: ['The demo is busy. Try again after an existing session expires.', '演示已满，请在已有会话过期后重试。'],
  RATE_LIMIT: ['Please wait before sending more demo requests.', '请稍候再发送演示请求。'],
  ACTION_LIMIT: ['Reset the demo to continue comparing.', '请重置演示后继续比较。'],
  METHOD_NOT_ALLOWED: ['Use a JSON POST request.', '请发送 JSON POST 请求。'],
  ORIGIN_NOT_ALLOWED: ['Open the demo on this server.', '请在此服务器上打开演示。'],
  PAYLOAD_TOO_LARGE: ['The demo request is too large.', '演示请求过大。'],
  REQUEST_TIMEOUT: ['The demo request timed out.', '演示请求超时。'],
  INVALID_JSON: ['The request must contain valid JSON.', '请求必须包含有效 JSON。'],
  DEMO_UNAVAILABLE: ['The demo could not complete this action.', '演示无法完成此行动。'],
};
const secret = value => typeof value === 'string' && /^lab_[a-f0-9]{48}$/.test(value);
const response = (status, body) => ({ status, body });
function failure(code, status = 400, extra = {}) {
  const [en, zh] = TEXT[code] || TEXT.DEMO_UNAVAILABLE;
  return response(status, { ok: false, code, error: en, message: { en, 'zh-CN': zh }, ...extra });
}
function bounded(value) {
  let nodes = 0; const queue = [[value, 0]];
  while (queue.length) {
    const [item, depth] = queue.pop();
    if (++nodes > 512 || depth > 8) return false;
    if (item && typeof item === 'object') for (const child of Object.values(item)) queue.push([child, depth + 1]);
  }
  return true;
}
function readBody(req, limit = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    const finish = (error, value) => {
      clearTimeout(timer); req.off('data', data); req.off('end', end); req.off('error', aborted); req.off('aborted', aborted);
      if (error) {
        // Keep draining an over-limit body without retaining it. A caller may
        // disconnect after the rejection; that stream error must not reach the
        // main server's fail-stop handler.
        req.on('error', () => {}); req.resume(); reject(error);
      } else resolve(value);
    };
    const data = chunk => { size += chunk.length; if (size > limit) finish({ code: 'PAYLOAD_TOO_LARGE', status: 413 }); else chunks.push(chunk); };
    const end = () => finish(null, Buffer.concat(chunks));
    const aborted = () => finish({ code: 'INVALID_REQUEST', status: 400 });
    const timer = setTimeout(() => finish({ code: 'REQUEST_TIMEOUT', status: 408 }), 5000); timer.unref?.();
    req.on('data', data); req.on('end', end); req.on('error', aborted); req.on('aborted', aborted);
    if (Number(req.headers['content-length']) > limit) finish({ code: 'PAYLOAD_TOO_LARGE', status: 413 });
  });
}

export function createArtLab({ now = Date.now, seed = 421, maxSessions = 32, ttlMs = 20 * 60 * 1000,
  maxActions = 1000, maxRequestsPerMinute = 120, maxCreatesPerMinute = 8 } = {}) {
  for (const [value, min, max] of [[maxSessions, 1, 128], [ttlMs, 1, 3600000], [maxActions, 1, 2000],
    [maxRequestsPerMinute, 1, 600], [maxCreatesPerMinute, 1, 32]]) {
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError('Invalid art-lab limit');
  }
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid art-lab seed');
  const sessions = new Map(), creators = new Map();
  const members = () => PRESETS.map(member => ({ ...member }));
  const newGame = id => createCampaignGame({ campaignId: id, members: members(), narrationLocale: 'en', seed });
  function prune() {
    const time = now();
    for (const [id, session] of sessions) if (session.expiresAt <= time) sessions.delete(id);
    for (const [key, rate] of creators) if (time - rate.started >= 60000) creators.delete(key);
  }
  function view(session) {
    const selected = PRESETS.find(member => member.id === session.selectedMemberId);
    return { view: 'campaign', campaign: { id: session.game.campaignId, status: 'active', version: session.version,
      narrationLocale: 'en', episode: session.game.episodeIndex, episodeIndex: session.game.episodeIndex,
      members: members().map(member => ({ ...member, ready: true, online: true })) },
    me: { ...selected, uiLocale: 'en', isHost: true, active: true }, game: snapshotGame(session.game, selected.id) };
  }
  const success = session => response(200, { ok: true, sessionId: session.id, selectedMemberId: session.selectedMemberId,
    members: members(), expiresAt: session.expiresAt, view: view(session) });
  function dispatch(message, { clientKey = 'local' } = {}) {
    prune();
    if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.op !== 'string' || !bounded(message) ||
        !Object.hasOwn(FIELDS, message.op) || Object.keys(message).some(key => !FIELDS[message.op].includes(key))) return failure('INVALID_REQUEST');
    if (message.op === 'create') {
      const rate = creators.get(clientKey) || { started: now(), count: 0 };
      if (rate.count >= maxCreatesPerMinute || !creators.has(clientKey) && creators.size >= 256) return failure('RATE_LIMIT', 429);
      rate.count++; creators.set(clientKey, rate);
      if (sessions.size >= maxSessions) return failure('SESSION_LIMIT', 429);
      const id = 'lab_' + randomBytes(24).toString('hex');
      // The game's public comparison identifier is not the session bearer key.
      const session = { id, game: newGame('art-lab-reedwake'), selectedMemberId: PRESETS[0].id, version: 1,
        expiresAt: now() + ttlMs, actions: 0, rate: { started: now(), count: 0 } };
      sessions.set(id, session); return success(session);
    }
    const session = secret(message.sessionId) ? sessions.get(message.sessionId) : null;
    if (!session) return failure('SESSION_NOT_FOUND', 404);
    if (now() - session.rate.started >= 60000) session.rate = { started: now(), count: 0 };
    if (++session.rate.count > maxRequestsPerMinute) return failure('RATE_LIMIT', 429, { view: view(session) });
    if (message.op === 'reset') {
      session.game = newGame(session.game.campaignId); session.selectedMemberId = PRESETS[0].id; session.actions = 0;
    } else {
      const memberId = message.memberId ?? session.selectedMemberId;
      if (!PRESETS.some(member => member.id === memberId) || message.op === 'select' && !message.memberId) return failure('INVALID_MEMBER', 400, { view: view(session) });
      if (message.op === 'act') {
        if (!validateCampaignAction(message.action)) return failure('INVALID_ACTION', 400, { view: view(session) });
        if (session.actions >= maxActions) return failure('ACTION_LIMIT', 429, { view: view(session) });
        const result = applyAction(session.game, memberId, message.action);
        if (!result.ok) return response(409, { ok: false, code: result.code, error: result.message?.en || result.err,
          message: result.message || { en: result.err, 'zh-CN': result.err }, view: view(session) });
        session.game = result.game; session.actions++;
      }
      session.selectedMemberId = memberId;
    }
    session.version++; return success(session);
  }
  async function handleHttp(req, res) {
    let result;
    try {
      if (req.method !== 'POST') result = failure('METHOD_NOT_ALLOWED', 405);
      else if (!sameOrigin(req)) result = failure('ORIGIN_NOT_ALLOWED', 403);
      else if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) result = failure('INVALID_JSON', 415);
      else {
        const raw = await readBody(req); let parsed;
        try { parsed = JSON.parse(raw.toString('utf8')); } catch { result = failure('INVALID_JSON'); }
        if (!result) result = dispatch(parsed, { clientKey: String(req.socket.remoteAddress || 'local') });
      }
    } catch (error) { result = error?.code && TEXT[error.code] ? failure(error.code, error.status) : failure('DEMO_UNAVAILABLE', 500); }
    res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', ...(result.status === 405 ? { Allow: 'POST' } : {}) });
    res.end(JSON.stringify(result.body));
  }
  return { dispatch, handleHttp };
}

function sameOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  if (!req.headers.origin) return true;
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}
