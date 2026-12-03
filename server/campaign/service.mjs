// Campaign ownership, invitations and durable lifecycle. Rules live in engine.mjs;
// each dispatch reads a fresh JSON document and writes only after validation.
import { randomBytes, randomUUID } from 'node:crypto';
import { storage } from '../storage.mjs';

const MIN_PLAYERS = 2, MAX_PLAYERS = 5;
const PRESETS = new Set(['fighter', 'rogue', 'cleric']);
const LOCALES = new Set(['en', 'zh-CN']);
const copy = value => structuredClone(value);
const documentKey = id => 'campaign:' + id;
const validId = id => typeof id === 'string' && /^cmp_[a-f0-9-]{36}$/.test(id);
const locale = value => LOCALES.has(value) ? value : 'en';

const MESSAGES = {
  AUTH_REQUIRED: ['Sign in to continue.', '请先登录账号。'],
  INVALID_COMMAND: ['This campaign command is not supported.', '不支持这个战役操作。'],
  INVALID_LOCALE: ['Choose English or Simplified Chinese.', '请选择英语或简体中文。'],
  CAMPAIGN_NOT_FOUND: ['Campaign not found or unavailable to this account.', '战役不存在，或当前账号没有访问权限。'],
  INVALID_INVITE: ['This invitation is invalid or no longer available.', '邀请码无效或已失效。'],
  CAMPAIGN_FULL: ['This party already has five players.', '队伍已有五名玩家。'],
  PARTY_LOCKED: ['New players can join while the party is preparing.', '新玩家只能在队伍准备阶段加入。'],
  MEMBER_INACTIVE: ['You have left this party. Its saved records remain in your library.', '你已离开这支队伍，已保存的记录仍在藏书室中。'],
  HOST_REQUIRED: ['Only the current host can do that.', '只有当前房主可以执行此操作。'],
  INVALID_PRESET: ['Choose Fighter, Rogue, or Cleric.', '请选择战士、游荡者或牧师。'],
  PRESET_REQUIRED: ['Choose a character before marking yourself ready.', '请先选择角色，再准备就绪。'],
  INVALID_READY: ['Ready must be true or false.', '准备状态必须为是或否。'],
  PARTY_SIZE: ['A campaign starts with two to five players.', '战役需要二至五名玩家才能开始。'],
  NOT_READY: ['Every player must select a character and be ready.', '每位玩家都需要选择角色并准备就绪。'],
  ALREADY_STARTED: ['This adventure has already started.', '这场冒险已经开始。'],
  NOT_STARTED: ['Start the adventure first.', '请先开始冒险。'],
  INVALID_ACTION: ['Choose a supported game action.', '请选择有效的游戏行动。'],
  NOT_AT_MILESTONE: ['Continue after completing an episode and meeting at camp.', '请先完成章节，再在营地继续旅程。'],
  CONFIRMATION_REQUIRED: ['Every remaining player must confirm the next chapter and character changes.', '仍在队伍中的每位玩家都需要确认下一章和角色变化。'],
  INVALID_MEMBER: ['That player is not an active member of this party.', '该玩家不在当前队伍中。'],
  CANNOT_KICK_HOST: ['Use Leave party to transfer hosting to another player.', '请使用“离开队伍”，将房主身份转交给另一位玩家。'],
  PURCHASE_UNAVAILABLE: ['The free prologue is complete. Campaign purchases are not available yet.', '免费序章已完成，目前尚未开放战役购买。'],
  PAYMENT_REQUIRED: ['The host needs a campaign entitlement to continue beyond the prologue.', '房主需要获得战役授权，才能继续序章之后的冒险。'],
  CAMPAIGN_REFUNDED: ['This campaign purchase was refunded. Saved records remain available.', '这场战役的购买已退款，已保存的记录仍然可以查看。'],
  ENTITLEMENT_REVOKED: ['This campaign purchase is no longer active. Saved records remain available.', '这场战役的购买授权已失效，已保存的记录仍然可以查看。'],
};

export class CampaignService {
  constructor({ store = storage, engine, pilot = null, isOnline = () => false, now = Date.now, seed } = {}) {
    for (const method of ['createCampaignGame', 'applyAction', 'snapshotGame', 'advanceCampaign', 'removeMember']) {
      if (typeof engine?.[method] !== 'function') throw new TypeError('Campaign engine must provide ' + method);
    }
    this.store = store; this.engine = engine; this.pilot = pilot; this.isOnline = isOnline; this.now = now;
    this.seed = Number.isSafeInteger(seed) ? seed : undefined;
  }

  _error(code, language = 'en', extra = {}) {
    const text = MESSAGES[code] || [code, code];
    return { ok: false, err: text[locale(language) === 'zh-CN' ? 1 : 0], code, errorKey: 'campaign.' + code.toLowerCase(), ...extra };
  }
  _records() {
    return this.store.db.prepare("SELECT value FROM documents WHERE key GLOB 'campaign:cmp_*'").all().map(row => JSON.parse(row.value));
  }
  _read(id) { return validId(id) ? this.store.readJson(documentKey(id), null) : null; }
  _member(record, account) { return record?.members.find(member => member.account === account) || null; }
  _active(record) { return record.members.filter(member => member.active); }
  _save(record) {
    record.updatedAt = this.now(); record.version++;
    this.store.writeJson(documentKey(record.id), record);
  }
  _status(record) {
    if (!this._active(record).length) return 'archived';
    if (!record.game) return 'lobby';
    if (record.game.phase === 'ended') return 'completed';
    return 'active';
  }
  _access(record) {
    const host = record.members.find(member => member.id === record.hostId);
    const access = this.pilot?.getCampaignAccess(host?.account || record.ownerAccount, record.id) ||
      { allowed: false, purchaseAvailable: false, reason: 'PURCHASE_UNAVAILABLE', offer: { episodes: 3, maxPlayers: 5 } };
    return { allowed: !!access.allowed, purchaseAvailable: !!access.purchaseAvailable, reason: access.reason || null,
      availableRuns: Number.isSafeInteger(access.availableRuns) && access.availableRuns > 0 ? access.availableRuns : 0,
      offer: { episodes: access.offer?.episodes || 3, maxPlayers: access.offer?.maxPlayers || MAX_PLAYERS,
        ...(Number.isSafeInteger(access.offer?.amountCents) ? { amountCents: access.offer.amountCents } : {}),
        ...(typeof access.offer?.currency === 'string' ? { currency: access.offer.currency } : {}) } };
  }
  _view(record, account) {
    const member = this._member(record, account);
    if (!member) return null;
    const episode = record.game?.episodeIndex ?? 0;
    const status = this._status(record), isHost = record.hostId === member.id && member.active;
    const access = this._access(record);
    // A departed/kicked player cannot watch an ongoing party. Historical records
    // become readable again when the campaign is complete or fully archived.
    const canReadGame = member.active || status === 'completed' || status === 'archived';
    const game = record.game && canReadGame ? this.engine.snapshotGame(copy(record.game), member.id, member.uiLocale) : null;
    if (game && typeof game === 'object') {
      // Defense in depth around engine snapshots: never serialize the private
      // objective catalog or another member's private chronicle entries.
      delete game.privateGoals;
      if (Array.isArray(game.chronicle)) game.chronicle = game.chronicle.filter(entry =>
        (!entry.privateFor || entry.privateFor === member.id) && (!entry.privateTo || entry.privateTo === member.id));
    }
    return {
      view: 'campaign',
      campaign: {
        id: record.id, code: member.active ? record.code : null, status, version: record.version,
        hostId: record.hostId, narrationLocale: record.narrationLocale, episode, episodeIndex: episode,
        createdAt: record.createdAt, updatedAt: record.updatedAt, minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS,
        members: this._active(record).map(m => ({ id: m.id, name: m.name, presetId: m.presetId,
          ready: m.ready, uiLocale: m.uiLocale, online: !!this.isOnline(m.account),
          confirmed: record.confirmations[m.id] === episode })),
        access: { ...access, purchaseAvailable: isHost && access.purchaseAvailable, availableRuns: isHost ? access.availableRuns : 0 },
      },
      me: { id: member.id, name: member.name, uiLocale: member.uiLocale, isHost, active: member.active,
        presetId: member.presetId, confirmed: record.confirmations[member.id] === episode,
        characterArchive: member.characterArchive ? copy(member.characterArchive) : null },
      game,
    };
  }
  snapshotForAccount(campaignId, account) {
    if (typeof account !== 'string' || !account) return null;
    const record = this._read(campaignId);
    return record ? this._view(record, account) : null;
  }
  canAccessCampaign(account, campaignId, { hostOnly = false } = {}) {
    const record = this._read(campaignId), member = this._member(record, account);
    return !!(member?.active && (!hostOnly || member.id === record.hostId));
  }
  activeAccounts(campaignId) {
    const record = this._read(campaignId);
    return record ? this._active(record).map(member => member.account) : [];
  }
  listAccount(account) {
    if (typeof account !== 'string' || !account) return { view: 'campaign-library', campaigns: [] };
    return { view: 'campaign-library', campaigns: this._records().filter(record => this._member(record, account))
      .sort((a, b) => b.updatedAt - a.updatedAt).map(record => {
        const member = this._member(record, account), episode = record.game?.episodeIndex ?? 0;
        return { id: record.id, code: member.active ? record.code : null, status: this._status(record),
          hostId: record.hostId, isHost: member.active && record.hostId === member.id, active: member.active,
          episode, episodeIndex: episode, memberCount: this._active(record).length,
          narrationLocale: record.narrationLocale, uiLocale: member.uiLocale, presetId: member.presetId,
          createdAt: record.createdAt, updatedAt: record.updatedAt };
      }) };
  }
  _newMember(player, language) {
    return { id: 'cm_' + randomUUID(), account: player.account, name: String(player.name || player.account).slice(0, 40),
      uiLocale: locale(language), presetId: null, ready: false, active: true, joinedAt: this.now(), leftAt: null, removal: null };
  }
  _engineError(result, language) {
    return { ok: false, code: result?.code || result?.error?.code || 'ACTION_REJECTED',
      err: result?.message?.[locale(language)] || result?.err || result?.error?.key || (locale(language) === 'zh-CN' ? '现在无法执行此行动。' : 'That action is unavailable.'),
      errorKey: result?.errorKey || result?.error?.key, args: result?.error?.args || result?.args };
  }
  _result(record, account, changed = false, extra = {}) {
    return { ok: true, campaignId: record.id, changed, view: this._view(record, account), ...extra };
  }
  dispatch(player, msg) {
    if (!player || typeof player.account !== 'string' || !player.account) return this._error('AUTH_REQUIRED', msg?.uiLocale);
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return this._error('INVALID_COMMAND');
    // Reuses the outer durable runtime transaction; standalone callers get the
    // same atomicity, including payment entitlement consumption + advancement.
    return this.store.transaction(() => this._dispatch(player, msg));
  }
  _dispatch(player, msg) {
    const account = player.account;
    if (msg.t === 'campaign:list') return { ok: true, changed: false, view: this.listAccount(account) };
    for (const field of ['uiLocale', 'narrationLocale']) {
      if (msg[field] !== undefined && !LOCALES.has(msg[field])) return this._error('INVALID_LOCALE', msg.uiLocale);
    }
    if (msg.t === 'campaign:create') {
      if (msg.pack !== undefined && msg.pack !== 'prologue') return this._error('INVALID_COMMAND', msg.uiLocale);
      const member = this._newMember(player, msg.uiLocale);
      const id = 'cmp_' + randomUUID();
      const codes = new Set(this._records().map(record => record.code));
      let code; do { code = randomBytes(6).toString('hex').toUpperCase(); } while (codes.has(code));
      const record = { schema: 1, ruleset: 'srd-5.2.1-subset', id, code, ownerAccount: account, hostId: member.id,
        narrationLocale: locale(msg.narrationLocale), members: [member], confirmations: {}, game: null,
        createdAt: this.now(), updatedAt: this.now(), version: 0 };
      this._save(record);
      return this._result(record, account, true);
    }
    let record;
    if (msg.t === 'campaign:join') {
      if (typeof msg.code !== 'string' || !/^[A-Fa-f0-9]{12}$/.test(msg.code.trim())) return this._error('INVALID_INVITE', msg.uiLocale);
      record = this._records().find(candidate => candidate.code === msg.code.trim().toUpperCase());
      if (!record) return this._error('INVALID_INVITE', msg.uiLocale);
      const previous = this._member(record, account);
      if (previous?.active) return this._result(record, account);
      if (previous?.removal === 'kicked') return this._error('INVALID_INVITE', msg.uiLocale);
      if (record.game || !this._active(record).length) return this._error('PARTY_LOCKED', msg.uiLocale);
      if (this._active(record).length >= MAX_PLAYERS) return this._error('CAMPAIGN_FULL', msg.uiLocale);
      if (previous) Object.assign(previous, { active: true, ready: false, leftAt: null, removal: null, uiLocale: locale(msg.uiLocale || previous.uiLocale) });
      else record.members.push(this._newMember(player, msg.uiLocale));
      this._save(record);
      return this._result(record, account, true);
    }
    record = this._read(msg.campaignId);
    const member = this._member(record, account);
    if (!record || !member) return this._error('CAMPAIGN_NOT_FOUND', msg.uiLocale);
    const language = member.uiLocale;
    if (msg.t === 'campaign:open' || msg.t === 'campaign:chronicle') return this._result(record, account);
    if (!member.active) return this._error('MEMBER_INACTIVE', language);
    // Access can be revoked after a purchase is refunded. Every subsequent
    // rules/progression command checks the current entitlement; reading saved
    // records, changing language and managing membership remain available.
    if (record.game?.episodeIndex > 0 && ['campaign:act', 'campaign:level-confirm', 'campaign:advance'].includes(msg.t)) {
      const access = this._access(record);
      if (!access.allowed) return this._error(access.reason === 'refunded' ? 'CAMPAIGN_REFUNDED' : access.reason === 'disputed' ? 'ENTITLEMENT_REVOKED' :
        access.purchaseAvailable ? 'PAYMENT_REQUIRED' : 'PURCHASE_UNAVAILABLE', language);
    }
    const host = record.hostId === member.id;
    if (msg.t === 'campaign:preset') {
      if (record.game) return this._error('ALREADY_STARTED', language);
      if (!PRESETS.has(msg.presetId)) return this._error('INVALID_PRESET', language);
      member.presetId = msg.presetId; member.ready = false;
    } else if (msg.t === 'campaign:ready') {
      if (record.game) return this._error('ALREADY_STARTED', language);
      if (typeof msg.ready !== 'boolean') return this._error('INVALID_READY', language);
      if (msg.ready && !member.presetId) return this._error('PRESET_REQUIRED', language);
      member.ready = msg.ready;
    } else if (msg.t === 'campaign:language') {
      if (msg.narrationLocale !== undefined && !host) return this._error('HOST_REQUIRED', language);
      if (msg.uiLocale !== undefined) member.uiLocale = msg.uiLocale;
      if (msg.narrationLocale !== undefined) {
        record.narrationLocale = msg.narrationLocale;
        if (record.game) record.game.narrationLocale = msg.narrationLocale;
      }
    } else if (msg.t === 'campaign:start') {
      if (!host) return this._error('HOST_REQUIRED', language);
      if (record.game) return this._error('ALREADY_STARTED', language);
      const active = this._active(record);
      if (active.length < MIN_PLAYERS || active.length > MAX_PLAYERS) return this._error('PARTY_SIZE', language);
      if (!active.every(m => m.ready && PRESETS.has(m.presetId))) return this._error('NOT_READY', language);
      record.game = this.engine.createCampaignGame({ campaignId: record.id,
        members: active.map(m => ({ id: m.id, name: m.name, presetId: m.presetId })), narrationLocale: record.narrationLocale,
        ...(this.seed === undefined ? {} : { seed: this.seed }) });
    } else if (msg.t === 'campaign:act') {
      if (!record.game) return this._error('NOT_STARTED', language);
      if (!msg.action || typeof msg.action !== 'object' || Array.isArray(msg.action)) return this._error('INVALID_ACTION', language);
      const result = this.engine.applyAction(record.game, member.id, msg.action);
      if (!result?.ok) return this._engineError(result, language);
      if (result.game) record.game = result.game;
    } else if (msg.t === 'campaign:level-confirm') {
      if (record.game?.phase !== 'camp' || !Number.isInteger(record.game.episodeIndex) || record.game.episodeIndex >= 3) return this._error('NOT_AT_MILESTONE', language);
      if (record.confirmations[member.id] === record.game.episodeIndex) return this._result(record, account);
      record.confirmations[member.id] = record.game.episodeIndex;
    } else if (msg.t === 'campaign:advance') {
      if (!host) return this._error('HOST_REQUIRED', language);
      if (record.game?.phase !== 'camp' || !Number.isInteger(record.game.episodeIndex) || record.game.episodeIndex >= 3) return this._error('NOT_AT_MILESTONE', language);
      if (!this._active(record).every(m => record.confirmations[m.id] === record.game.episodeIndex)) return this._error('CONFIRMATION_REQUIRED', language);
      const beforeEpisode = record.game.episodeIndex;
      const result = this.engine.advanceCampaign(record.game);
      if (!result?.ok) return this._engineError(result, language);
      if (beforeEpisode === 0) {
        const entitlement = this.pilot?.claimCampaignEntitlement(account, record.id);
        if (!entitlement?.ok) return this._error(entitlement?.code || 'PURCHASE_UNAVAILABLE', language);
        record.entitlementId = entitlement.entitlementId;
      }
      if (result.game) record.game = result.game;
      record.confirmations = {};
    } else if (msg.t === 'campaign:leave' || msg.t === 'campaign:kick') {
      let departing = member;
      if (msg.t === 'campaign:kick') {
        if (!host) return this._error('HOST_REQUIRED', language);
        departing = record.members.find(m => m.id === msg.memberId && m.active);
        if (!departing) return this._error('INVALID_MEMBER', language);
        if (departing.id === record.hostId) return this._error('CANNOT_KICK_HOST', language);
      }
      departing.active = false; departing.ready = false; departing.leftAt = this.now();
      departing.removal = msg.t === 'campaign:kick' ? 'kicked' : 'left';
      delete record.confirmations[departing.id];
      if (record.game) {
        const character = record.game.actors?.find(actor => actor.memberId === departing.id || actor.id === departing.id);
        if (character) departing.characterArchive = copy(character);
        const result = this.engine.removeMember(record.game, departing.id);
        if (result?.game) record.game = result.game;
      }
      if (record.hostId === departing.id) record.hostId = this._active(record)[0]?.id || null;
      this._save(record);
      return this._result(record, account, true, { removedMemberId: departing.id, removedAccount: departing.account });
    } else return this._error('INVALID_COMMAND', language);
    this._save(record);
    return this._result(record, account, true);
  }
}

export const createCampaignService = options => new CampaignService(options);
