import { validateCampaignAction } from '../public/shared/campaign-contract.mjs';
export const PROTOCOL_VERSION = 1;
const CAMPAIGN_FIELDS = {
  'campaign:create': ['uiLocale', 'narrationLocale', 'pack'],
  'campaign:join': ['code', 'uiLocale'],
  'campaign:list': [],
  'campaign:open': ['campaignId'],
  'campaign:chronicle': ['campaignId'],
  'campaign:preset': ['campaignId', 'presetId'],
  'campaign:ready': ['campaignId', 'ready'],
  'campaign:start': ['campaignId'],
  'campaign:act': ['campaignId', 'action'],
  'campaign:language': ['campaignId', 'uiLocale', 'narrationLocale'],
  'campaign:level-confirm': ['campaignId'],
  'campaign:advance': ['campaignId'],
  'campaign:leave': ['campaignId'],
  'campaign:kick': ['campaignId', 'memberId'],
};
const COMMANDS = new Set([
  'ping', 'roster:import', 'lobby:create', 'lobby:join',
  'room:leave', 'room:kick', 'room:charsheet', 'room:ready', 'room:mode', 'room:start',
  'room:confirm', 'room:return', 'room:stay', 'room:bg-random',
  'game:move', 'game:attack', 'game:cast', 'game:item', 'game:dash', 'game:hide', 'game:search',
  'game:rest', 'game:interact', 'game:dialogue', 'game:claim', 'game:say', 'game:endturn',
  'game:autoplay', 'game:boss-vote', 'game:camp-rest', 'game:camp-buy', 'game:camp-leave',
  'game:speed', 'game:pause', 'game:eval', 'game:log-export', 'game:leave',
  ...Object.keys(CAMPAIGN_FIELDS),
]);
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const id = value => typeof value === 'string' && /^[\w:.-]{1,128}$/.test(value);
const text = (value, max = 2000) => typeof value === 'string' && value.length <= max;
const coordinate = value => Number.isSafeInteger(value) && value >= 0 && value <= 10000;
const point = (msg, x, y) => coordinate(msg[x]) && coordinate(msg[y]);

function sheetShape(sheet) {
  if (!object(sheet)) return false;
  // Numerical rules validation remains in buildSheet. These are the fields
  // which presentation code later concatenates or treats as appearance values.
  if (!text(sheet.name, 20) || !id(sheet.raceId) || !id(sheet.classId)) return false;
  if (sheet.background !== undefined && !text(sheet.background, 4000)) return false;
  for (const [field, check] of [['colors', value => text(value, 64)], ['look', Number.isSafeInteger]]) {
    if (sheet[field] !== undefined && (!object(sheet[field]) || !Object.values(sheet[field]).every(check))) return false;
  }
  return true;
}

function boundedPayload(value) {
  const pending = [[value, 0]];
  let count = 0;
  while (pending.length) {
    const [node, depth] = pending.pop();
    if (++count > 10000 || depth > 16) return false;
    if (node && typeof node === 'object') for (const child of Object.values(node)) pending.push([child, depth + 1]);
  }
  return true;
}

export function validateCommand(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || !COMMANDS.has(msg.t)) return 'UNKNOWN_COMMAND';
  if (!boundedPayload(msg)) return 'INVALID_PAYLOAD';
  if (msg.protocolVersion !== undefined && msg.protocolVersion !== PROTOCOL_VERSION) return 'UNSUPPORTED_PROTOCOL';
  if (msg.requestId !== undefined && (typeof msg.requestId !== 'string' || !/^[\w:.-]{1,128}$/.test(msg.requestId))) return 'INVALID_REQUEST_ID';
  if (msg.protocolVersion !== undefined && msg.t !== 'ping' && !msg.requestId) return 'MISSING_REQUEST_ID';
  if (msg.expectedStateVersion !== undefined && (!Number.isSafeInteger(msg.expectedStateVersion) || msg.expectedStateVersion < 0)) return 'INVALID_STATE_VERSION';
  if (Object.hasOwn(CAMPAIGN_FIELDS, msg.t)) {
    if (msg.protocolVersion !== PROTOCOL_VERSION) return 'UNSUPPORTED_PROTOCOL';
    if (!id(msg.requestId)) return 'MISSING_REQUEST_ID';
    const allowed = new Set(['t', 'protocolVersion', 'requestId', 'expectedStateVersion', ...CAMPAIGN_FIELDS[msg.t]]);
    if (Object.keys(msg).some(key => !allowed.has(key))) return 'INVALID_PAYLOAD';
    if (CAMPAIGN_FIELDS[msg.t].includes('campaignId') && (typeof msg.campaignId !== 'string' || !/^cmp_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(msg.campaignId))) return 'INVALID_IDENTIFIER';
    for (const field of ['uiLocale', 'narrationLocale']) if (msg[field] !== undefined && !['en', 'zh-CN'].includes(msg[field])) return 'INVALID_LOCALE';
    if (msg.t === 'campaign:create' && msg.pack !== undefined && msg.pack !== 'prologue') return 'INVALID_PACK';
    if (msg.t === 'campaign:join' && (typeof msg.code !== 'string' || !/^[a-f0-9]{12}$/i.test(msg.code))) return 'INVALID_INVITE';
    if (msg.t === 'campaign:preset' && !['fighter', 'rogue', 'cleric'].includes(msg.presetId)) return 'INVALID_PRESET';
    if (msg.t === 'campaign:ready' && typeof msg.ready !== 'boolean') return 'INVALID_BOOLEAN';
    if (msg.t === 'campaign:kick' && (typeof msg.memberId !== 'string' || !/^cm_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(msg.memberId))) return 'INVALID_IDENTIFIER';
    if (msg.t === 'campaign:act' && !validateCampaignAction(msg.action)) return 'INVALID_ACTION';
    if (msg.t === 'campaign:language' && msg.uiLocale === undefined && msg.narrationLocale === undefined) return 'INVALID_LOCALE';
    return null;
  }
  for (const key of ['targetEid', 'targetPid', 'characterId']) {
    if (msg[key] !== undefined && msg[key] !== null && !id(msg[key])) return 'INVALID_IDENTIFIER';
  }
  if (msg.t === 'game:move' && !point(msg, 'x', 'y')) return 'INVALID_COORDINATES';
  if (['game:cast', 'game:item'].includes(msg.t) && (msg.x !== undefined || msg.y !== undefined) && !point(msg, 'x', 'y')) return 'INVALID_COORDINATES';
  if (msg.t === 'game:interact') {
    if ((msg.tx !== undefined || msg.ty !== undefined || !msg.targetEid) && !point(msg, 'tx', 'ty')) return 'INVALID_COORDINATES';
  }
  if (msg.t === 'game:cast' && (typeof msg.spellId !== 'string' || !/^[sf]:[a-z0-9_-]{1,64}$/.test(msg.spellId))) return 'INVALID_ABILITY';
  if (['game:item', 'game:camp-buy'].includes(msg.t) && !['potion', 'flask'].includes(msg.itemId)) return 'INVALID_ITEM';
  if (msg.t === 'game:attack' && !id(msg.targetEid)) return 'INVALID_IDENTIFIER';
  if (msg.t === 'game:dialogue' && !id(msg.optionId)) return 'INVALID_IDENTIFIER';
  if (msg.t === 'room:kick' && !id(msg.targetPid)) return 'INVALID_IDENTIFIER';
  if (msg.t === 'lobby:join' && !id(msg.code)) return 'INVALID_IDENTIFIER';
  if (msg.t === 'lobby:create' && (!id(msg.dungeonId) || !id(msg.personaId))) return 'INVALID_IDENTIFIER';
  if (msg.t === 'room:bg-random' && (!id(msg.raceId) || !id(msg.classId))) return 'INVALID_IDENTIFIER';
  if (msg.t === 'game:say' && !text(msg.text)) return 'INVALID_TEXT';
  if (msg.t === 'game:speed' && (typeof msg.speed !== 'number' || !Number.isFinite(msg.speed))) return 'INVALID_SPEED';
  for (const [command, field] of [['room:ready', 'ready'], ['game:pause', 'paused'], ['game:autoplay', 'on']]) {
    if (msg.t === command && typeof msg[field] !== 'boolean') return 'INVALID_BOOLEAN';
  }
  if ((msg.t === 'room:mode' || (msg.t === 'lobby:create' && msg.mode !== undefined)) && !['auto', 'manual'].includes(msg.mode)) return 'INVALID_MODE';
  if (msg.t === 'game:boss-vote' && !['agree', 'flee'].includes(msg.vote)) return 'INVALID_VOTE';
  if (msg.t === 'room:charsheet' && !sheetShape(msg.sheet)) return 'INVALID_SHEET';
  if (msg.t === 'roster:import' && (!Array.isArray(msg.entries) || msg.entries.length > 60 || !msg.entries.every(entry =>
    object(entry) && id(entry.rosterId) && sheetShape(entry.sheet)))) return 'INVALID_ROSTER';
  return null;
}

// Stable fingerprints catch accidental reuse of an id with different payloads.
export function commandFingerprint(value) {
  if (Array.isArray(value)) return '[' + value.map(commandFingerprint).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + commandFingerprint(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
