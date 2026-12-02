import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCommand } from '../../server/protocol.mjs';

const campaignId = 'cmp_12345678-1234-1234-1234-123456789abc';
const memberId = 'cm_12345678-1234-1234-1234-123456789abc';
const command = (t, extra = {}) => ({ t: 'campaign:' + t, protocolVersion: 1, requestId: 'test-request', ...extra });

test('campaign envelope validates all supported lobby and lifecycle requests', () => {
  for (const msg of [
    command('create', { uiLocale: 'en', narrationLocale: 'zh-CN' }), command('join', { code: 'a12b34c56d78', uiLocale: 'en' }), command('list'),
    ...['open', 'chronicle', 'start', 'level-confirm', 'advance', 'leave'].map(type => command(type, { campaignId })),
    command('preset', { campaignId, presetId: 'cleric' }), command('ready', { campaignId, ready: false }),
    command('language', { campaignId, uiLocale: 'zh-CN' }), command('language', { campaignId, narrationLocale: 'en' }),
    command('kick', { campaignId, memberId }), command('act', { campaignId, action: { type: 'move', x: 3, y: 4 } }),
  ]) assert.equal(validateCommand(msg), null, JSON.stringify(msg));
});

test('campaign protocol rejects implicit ownership, unsupported customization and malformed lifecycle fields', () => {
  for (const msg of [
    { t: 'campaign:list' }, command('create', { account: 'victim' }), command('create', { pack: 'campaign' }),
    command('create', { narrationLocale: { toString: null } }), command('join', { code: 'guess' }),
    command('open', { campaignId: '../../accounts' }), command('preset', { campaignId, presetId: 'wizard' }),
    command('preset', { campaignId, presetId: 'fighter', level: 3 }), command('ready', { campaignId, ready: 'true' }),
    command('language', { campaignId }), command('kick', { campaignId, memberId: 'pid-other' }),
    command('advance', { campaignId, level: 3, confirmed: true }), command('open', { campaignId, expectedStateVersion: -1 }),
  ]) assert.notEqual(validateCommand(msg), null, JSON.stringify(msg));
});

test('wire action validation rejects forged engine outcomes before opening a mutation transaction', () => {
  for (const action of [
    { type: 'attack', targetId: 'enemy', damage: 1000 }, { type: 'move', x: '4', y: 2 }, { type: 'move', x: 1e12, y: 2 },
    { type: 'cast', spellId: 'healing-word', targetIds: new Array(20).fill('me') },
    { type: 'cast', spellId: 'bless', slotLevel: 1000 }, { type: 'feature', featureId: 'heal', allocation: { me: 1000 } },
    { type: 'reaction', reactionId: 'pending', accept: 'yes' }, { type: 'rest', kind: { toString: null } },
    { type: 'feature', featureId: 'heal', mode: { toString: null } },
    { type: 'interact', targetId: 'exit', rewards: { level: 3 } }, { type: 'complete' }, null, [],
  ]) assert.equal(validateCommand(command('act', { campaignId, action })), 'INVALID_ACTION', JSON.stringify(action));
});
