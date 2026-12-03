import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Storage } from '../../server/storage.mjs';
import { CampaignService } from '../../server/campaign/service.mjs';
import { createPilotService } from '../../server/pilot/service.mjs';

// Focused orchestration fixture: rules/encounter correctness is tested in the
// engine suite. These tests exercise the actual SQLite lifecycle and access rules.
const engine = {
  createCampaignGame({ campaignId, members, narrationLocale }) {
    return { id: campaignId, episodeIndex: 0, phase: 'exploration', narrationLocale,
      actors: members.map(member => ({ id: 'pc_' + member.id, memberId: member.id, name: member.name, presetId: member.presetId, level: 1, hp: 10, inventory: ['torch'] })),
      turnActorId: 'pc_' + members[0].id, privateGoals: Object.fromEntries(members.map(member => [member.id, { text: 'secret-for-' + member.id }])),
      flags: [], decisions: [], chronicle: [], rngState: 12345 };
  },
  applyAction(game, memberId, action) {
    const next = structuredClone(game);
    if (action.type === 'reject-after-edit') { game.decisions.push('must roll back'); return { ok: false, code: 'RULE_REJECTED', err: 'Rejected' }; }
    if (action.type === 'complete') next.phase = 'camp';
    else if (action.type === 'decide') { next.decisions.push({ memberId, choice: action.choice }); next.chronicle.push({ key: 'decision', args: { choice: action.choice } }); }
    else return { ok: false, code: 'RULE_REJECTED', err: 'Unknown action' };
    return { ok: true, game: next };
  },
  snapshotGame(game, memberId) {
    const result = structuredClone(game); result.privateGoal = result.privateGoals[memberId];
    // Deliberately retain map here to prove service's defense in depth filters it.
    return result;
  },
  advanceCampaign(game) {
    if (game.phase !== 'camp') return { ok: false, code: 'NOT_CAMP', err: 'Not camp' };
    const next = structuredClone(game);
    if (next.episodeIndex > 0) for (const actor of next.actors) actor.level++;
    next.episodeIndex++; next.phase = 'exploration';
    next.chronicle.push({ key: 'advance', args: { episode: next.episodeIndex } });
    return { ok: true, game: next };
  },
  removeMember(game, memberId) {
    const actor = game.actors.find(actor => actor.memberId === memberId);
    if (actor) actor.departed = true;
    if (game.turnActorId === actor?.id) game.turnActorId = game.actors.find(actor => !actor.departed)?.id || null;
  },
};

function fixture(t, { paid = true } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'dnd-campaign-service-'));
  const store = new Storage(directory, { migrate: false });
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }); });
  const pilot = {
    getCampaignAccess(account, id) {
      return { allowed: !!store.readJson('test-entitlement:' + id, null), purchaseAvailable: paid,
        reason: paid ? 'purchase-required' : 'unavailable', offer: { episodes: 3, maxPlayers: 5, amountCents: 1499, currency: 'usd', priceId: 'merchant-only-price-id' } };
    },
    claimCampaignEntitlement(account, id) {
      const existing = store.readJson('test-entitlement:' + id, null);
      if (existing) return { ok: true, entitlementId: existing.id };
      if (!paid) return { ok: false, code: 'PURCHASE_UNAVAILABLE' };
      store.writeJson('test-entitlement:' + id, { id: 'ent_' + id, account, claims: 1 });
      return { ok: true, entitlementId: 'ent_' + id };
    },
  };
  const service = new CampaignService({ store, engine, pilot, isOnline: account => account === 'alice' });
  const player = account => ({ account, pid: 'pid_' + account, name: account });
  const dispatch = (account, command, payload = {}) => service.dispatch(player(account), { t: 'campaign:' + command, ...payload });
  return { store, pilot, service, player, dispatch };
}

function party(f) {
  const created = f.dispatch('alice', 'create', { uiLocale: 'en', narrationLocale: 'zh-CN' });
  assert.equal(created.ok, true);
  const campaignId = created.campaignId;
  const joined = f.dispatch('bob', 'join', { code: created.view.campaign.code, uiLocale: 'zh-CN' });
  assert.equal(joined.ok, true);
  for (const [account, presetId] of [['alice', 'fighter'], ['bob', 'cleric']]) {
    assert.equal(f.dispatch(account, 'preset', { campaignId, presetId }).ok, true);
    assert.equal(f.dispatch(account, 'ready', { campaignId, ready: true }).ok, true);
  }
  return { campaignId, aliceId: created.view.me.id, bobId: joined.view.me.id, code: created.view.campaign.code };
}
function start(f, campaignId) { const result = f.dispatch('alice', 'start', { campaignId }); assert.equal(result.ok, true, JSON.stringify(result)); return result; }
function completeAndConfirm(f, campaignId) {
  assert.equal(f.dispatch('alice', 'act', { campaignId, action: { type: 'complete' } }).ok, true);
  for (const account of ['alice', 'bob']) assert.equal(f.dispatch(account, 'level-confirm', { campaignId }).ok, true);
}

test('private invitation, strict party size/presets and independent language controls', t => {
  const f = fixture(t);
  assert.equal(f.service.dispatch({ pid: 'guest' }, { t: 'campaign:create' }).code, 'AUTH_REQUIRED');
  const created = f.dispatch('alice', 'create', { uiLocale: 'en', narrationLocale: 'zh-CN' });
  const campaignId = created.campaignId, code = created.view.campaign.code;
  assert.match(campaignId, /^cmp_[a-f0-9-]{36}$/); assert.match(code, /^[A-F0-9]{12}$/);
  assert.equal(f.dispatch('alice', 'start', { campaignId }).code, 'PARTY_SIZE');
  assert.equal(f.dispatch('alice', 'ready', { campaignId, ready: true }).code, 'PRESET_REQUIRED');
  assert.equal(f.dispatch('alice', 'preset', { campaignId, presetId: 'wizard' }).code, 'INVALID_PRESET');
  assert.equal(f.dispatch('outsider', 'open', { campaignId }).code, 'CAMPAIGN_NOT_FOUND');
  assert.deepEqual(f.service.listAccount('outsider').campaigns, []);
  assert.equal(f.dispatch('bob', 'join', { code: 'not-the-invitation' }).code, 'INVALID_INVITE');
  assert.equal(f.dispatch('bob', 'join', { code: code.toLowerCase(), uiLocale: 'zh-CN' }).ok, true);
  const bobView = f.service.snapshotForAccount(campaignId, 'bob');
  assert.equal(bobView.me.uiLocale, 'zh-CN'); assert.equal(bobView.campaign.narrationLocale, 'zh-CN');
  assert.equal(f.dispatch('bob', 'language', { campaignId, narrationLocale: 'en' }).code, 'HOST_REQUIRED');
  assert.equal(f.dispatch('bob', 'language', { campaignId, uiLocale: 'en' }).ok, true);
  assert.equal(f.dispatch('alice', 'language', { campaignId, narrationLocale: 'en' }).ok, true);
  assert.equal(f.service.snapshotForAccount(campaignId, 'bob').campaign.narrationLocale, 'en');
  assert.equal(f.dispatch('alice', 'language', { campaignId, uiLocale: 'fr' }).code, 'INVALID_LOCALE');
  assert.equal(f.dispatch('bob', 'start', { campaignId }).code, 'HOST_REQUIRED');
  assert.equal(f.dispatch('alice', 'start', { campaignId }).code, 'NOT_READY');
  for (const account of ['carl', 'dana', 'emma']) assert.equal(f.dispatch(account, 'join', { code }).ok, true);
  assert.equal(f.dispatch('frank', 'join', { code }).code, 'CAMPAIGN_FULL');
  assert.equal(f.dispatch('alice', 'join', { code }).view.campaign.members.length, 5, 'Reconnect never duplicates a member');
});

test('campaign-specific identities, decisions, chronicles and private goals persist across service restart', t => {
  const f = fixture(t), { campaignId, aliceId, bobId, code } = party(f);
  const started = start(f, campaignId);
  assert.equal(started.view.game.episodeIndex, 0); assert.equal(started.view.game.actors.length, 2);
  assert.equal(f.dispatch('carl', 'join', { code }).code, 'PARTY_LOCKED');
  assert.equal(f.dispatch('alice', 'preset', { campaignId, presetId: 'rogue' }).code, 'ALREADY_STARTED');
  assert.equal(f.dispatch('alice', 'act', { campaignId, action: { type: 'decide', choice: 'save the lantern' } }).ok, true);
  assert.equal(f.dispatch('bob', 'act', { campaignId, action: { type: 'reject-after-edit' } }).code, 'RULE_REJECTED');
  const restored = new CampaignService({ store: f.store, engine, pilot: f.pilot });
  const alice = restored.snapshotForAccount(campaignId, 'alice'), bob = restored.snapshotForAccount(campaignId, 'bob');
  assert.equal(alice.me.id, aliceId); assert.equal(bob.me.id, bobId);
  assert.deepEqual(alice.game.decisions, [{ memberId: aliceId, choice: 'save the lantern' }]);
  assert.deepEqual(alice.game.chronicle, [{ key: 'decision', args: { choice: 'save the lantern' } }]);
  assert.equal(alice.game.privateGoals, undefined);
  assert.equal(alice.game.privateGoal.text, 'secret-for-' + aliceId);
  assert.ok(!JSON.stringify(alice).includes('secret-for-' + bobId));
  assert.ok(!JSON.stringify(bob).includes('secret-for-' + aliceId));
  assert.ok(!JSON.stringify(alice).includes('merchant-only-price-id'));
  assert.equal(bob.campaign.access.purchaseAvailable, false, 'Only host sees purchasing action');
  assert.equal(f.store.has('characters'), false, 'Legacy character database is untouched');
  assert.equal(restored.listAccount('alice').campaigns[0].id, campaignId);
});

test('host transfer and kick preserve campaign records while denying removed members live access', t => {
  const f = fixture(t), { campaignId, aliceId, bobId, code } = party(f);
  assert.equal(f.dispatch('bob', 'kick', { campaignId, memberId: aliceId }).code, 'HOST_REQUIRED');
  assert.equal(f.dispatch('alice', 'kick', { campaignId, memberId: aliceId }).code, 'CANNOT_KICK_HOST');
  const carl = f.dispatch('carl', 'join', { code }); assert.equal(carl.ok, true);
  const carlId = carl.view.me.id;
  assert.equal(f.dispatch('alice', 'kick', { campaignId, memberId: carlId }).ok, true);
  assert.equal(f.dispatch('carl', 'join', { code }).code, 'INVALID_INVITE');
  start(f, campaignId);
  const departed = f.dispatch('alice', 'leave', { campaignId });
  assert.equal(departed.ok, true); assert.equal(departed.view.campaign.hostId, bobId);
  assert.equal(departed.view.game, null, 'Departed player cannot observe a live campaign');
  assert.equal(departed.view.me.characterArchive.memberId, aliceId);
  assert.equal(f.dispatch('alice', 'act', { campaignId, action: { type: 'decide', choice: 'intrusion' } }).code, 'MEMBER_INACTIVE');
  const bob = f.service.snapshotForAccount(campaignId, 'bob');
  assert.equal(bob.me.isHost, true); assert.equal(bob.game.turnActorId, 'pc_' + bobId);
  assert.equal(f.dispatch('bob', 'leave', { campaignId }).view.campaign.status, 'archived');
  assert.ok(f.service.snapshotForAccount(campaignId, 'alice').game, 'Archived campaign remains readable by its participant');
  assert.equal(f.service.listAccount('alice').campaigns[0].active, false);
  assert.equal(f.dispatch('bob', 'join', { code }).code, 'PARTY_LOCKED', 'An archived run cannot be reset through its old invitation');
});

test('milestone confirmations advance levels 1–3 exactly once and never expose arbitrary advancement', t => {
  const f = fixture(t), { campaignId } = party(f); start(f, campaignId);
  assert.equal(f.dispatch('alice', 'level-confirm', { campaignId }).code, 'NOT_AT_MILESTONE');
  assert.equal(f.dispatch('alice', 'advance', { campaignId }).code, 'NOT_AT_MILESTONE');
  assert.equal(f.dispatch('alice', 'act', { campaignId, action: { type: 'complete' } }).ok, true);
  assert.equal(f.dispatch('alice', 'advance', { campaignId }).code, 'CONFIRMATION_REQUIRED');
  assert.equal(f.dispatch('alice', 'level-confirm', { campaignId }).ok, true);
  const confirmed = f.dispatch('alice', 'level-confirm', { campaignId }); assert.equal(confirmed.changed, false);
  assert.equal(f.dispatch('alice', 'advance', { campaignId }).code, 'CONFIRMATION_REQUIRED');
  assert.equal(f.dispatch('bob', 'level-confirm', { campaignId }).ok, true);
  assert.equal(f.dispatch('bob', 'advance', { campaignId }).code, 'HOST_REQUIRED');
  const paid = f.dispatch('alice', 'advance', { campaignId });
  assert.equal(paid.ok, true); assert.equal(paid.view.game.episodeIndex, 1);
  assert.deepEqual(paid.view.game.actors.map(actor => actor.level), [1, 1], 'Prologue is not a level reward');
  assert.equal(f.store.readJson('test-entitlement:' + campaignId, null).claims, 1);
  assert.equal(f.dispatch('alice', 'advance', { campaignId }).code, 'NOT_AT_MILESTONE');
  for (const targetLevel of [2, 3]) {
    completeAndConfirm(f, campaignId);
    const next = f.dispatch('alice', 'advance', { campaignId });
    assert.equal(next.ok, true); assert.deepEqual(next.view.game.actors.map(actor => actor.level), [targetLevel, targetLevel]);
    assert.equal(next.view.campaign.members.some(member => member.confirmed), false, 'Previous milestone confirmations do not carry forward');
    assert.equal(f.dispatch('alice', 'advance', { campaignId }).code, 'NOT_AT_MILESTONE');
  }
  assert.equal(f.store.readJson('test-entitlement:' + campaignId, null).claims, 1, 'Later episodes do not consume another purchase');
});

test('no configured purchase means no silent paid-campaign access or premature progression', t => {
  const f = fixture(t, { paid: false }), { campaignId } = party(f); start(f, campaignId); completeAndConfirm(f, campaignId);
  const result = f.dispatch('alice', 'advance', { campaignId });
  assert.equal(result.code, 'PURCHASE_UNAVAILABLE');
  const view = f.service.snapshotForAccount(campaignId, 'alice');
  assert.equal(view.game.episodeIndex, 0); assert.equal(view.game.phase, 'camp');
  assert.equal(view.campaign.access.allowed, false); assert.equal(view.campaign.access.purchaseAvailable, false);
  assert.equal(f.store.has('test-entitlement:' + campaignId), false);
});

test('entitlement and milestone changes share one SQLite rollback on write failure', t => {
  const f = fixture(t), { campaignId } = party(f); start(f, campaignId); completeAndConfirm(f, campaignId);
  const before = f.store.readJson('campaign:' + campaignId, null);
  f.store.db.exec("CREATE TRIGGER fail_campaign_write BEFORE UPDATE ON documents WHEN OLD.key GLOB 'campaign:cmp_*' BEGIN SELECT RAISE(ABORT, 'disk full'); END;");
  assert.throws(() => f.dispatch('alice', 'advance', { campaignId }), /disk full/);
  assert.deepEqual(f.store.readJson('campaign:' + campaignId, null), before);
  assert.equal(f.store.has('test-entitlement:' + campaignId), false, 'Failed save never consumes a paid run');
  f.store.db.exec('DROP TRIGGER fail_campaign_write');
  assert.equal(f.dispatch('alice', 'advance', { campaignId }).view.game.episodeIndex, 1);
});

test('service participates in the outer runtime transaction and preserves account boundary keys', t => {
  const f = fixture(t);
  assert.throws(() => f.store.transaction(() => {
    assert.equal(f.dispatch('alice', 'create', {}).ok, true);
    throw new Error('outer transaction aborted');
  }), /outer transaction aborted/);
  assert.deepEqual(f.service.listAccount('alice').campaigns, []);
  const created = f.dispatch('__proto__', 'create', {});
  assert.equal(created.ok, true); assert.equal(f.service.listAccount('__proto__').campaigns.length, 1);
  assert.deepEqual(f.service.listAccount('constructor').campaigns, []);
});

test('unused paid runs are host-only and refunds block every later rules boundary without consuming another run', t => {
  const f = fixture(t), { campaignId } = party(f); start(f, campaignId); completeAndConfirm(f, campaignId);
  const pilot = createPilotService({ storage: f.store }); f.service.pilot = pilot;
  const commerce = { schema: 1, orders: {}, requests: {}, sessions: {}, events: {}, campaigns: {}, refunds: {},
    entitlements: { first: { id: 'first', account: 'alice', status: 'paid', campaignId: null },
      spare: { id: 'spare', account: 'alice', status: 'paid', campaignId: null } } };
  f.store.writeJson('pilot:commerce', commerce);
  assert.equal(f.service.snapshotForAccount(campaignId, 'alice').campaign.access.availableRuns, 2);
  assert.equal(f.service.snapshotForAccount(campaignId, 'bob').campaign.access.availableRuns, 0);
  const advanced = f.dispatch('alice', 'advance', { campaignId }); assert.equal(advanced.ok, true);
  assert.equal(advanced.view.game.episodeIndex, 1);
  const paid = f.store.readJson('pilot:commerce'); paid.entitlements.first.status = 'revoked';
  f.store.writeJson('pilot:commerce', paid);
  for (const episode of [1, 2, 3]) {
    const record = f.store.readJson('campaign:' + campaignId); record.game.episodeIndex = episode;
    record.game.phase = 'camp'; f.store.writeJson('campaign:' + campaignId, record);
    for (const [command, payload] of [['act', { action: { type: 'complete' } }], ['level-confirm', {}], ['advance', {}]]) {
      assert.equal(f.dispatch('alice', command, { campaignId, ...payload }).code, 'CAMPAIGN_REFUNDED');
      assert.deepEqual(f.store.readJson('campaign:' + campaignId), record, 'Revoked access cannot change ' + command);
    }
  }
  assert.equal(f.dispatch('alice', 'open', { campaignId }).ok, true, 'Saved records remain readable after refund');
  assert.equal(f.dispatch('alice', 'language', { campaignId, uiLocale: 'zh-CN' }).ok, true);
  assert.equal(f.store.readJson('pilot:commerce').entitlements.spare.campaignId, null, 'Gameplay never silently consumes a replacement purchase');
});
