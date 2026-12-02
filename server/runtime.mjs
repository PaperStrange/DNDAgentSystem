import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { storage } from './storage.mjs';
import { dataRoot } from './paths.mjs';
import { encodeState, decodeState } from './state-codec.mjs';
import { getRandomState, restoreRandomState } from './util.mjs';
import { Game, getSequence, restoreSequence } from './game/game.mjs';
import { Director } from './dm/director.mjs';
import { DUNGEONS } from './game/dungeon.mjs';

const ROOM_RUNTIME = new Set(['game', 'director', 'confirmTimer']);
const GAME_RUNTIME = new Set(['director', 'dungeon', 'chapter', 'timers', 'turnTimer', 'wanderTimer']);

export function acquireServerLock(directory = dataRoot) {
  const file = join(directory, 'server.lock');
  try {
    const { pid } = JSON.parse(readFileSync(file, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('Invalid server lock; inspect it before starting');
    try { process.kill(pid, 0); }
    catch (error) { if (error.code === 'ESRCH') { unlinkSync(file); } else throw error; }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  writeFileSync(file, JSON.stringify({ pid: process.pid }), { flag: 'wx', mode: 0o600 });
  return () => { try { unlinkSync(file); } catch {} };
}

// The prototype has one shared RNG: serialize durable world mutations globally.
// This is stricter than per-room ordering and deliberately targets one server.
// Model-only requests run outside this queue; rules never await model output.
export class DurableRuntime {
  constructor(rooms, players, sessions, { store = storage, onFailure = error => { throw error; } } = {}) {
    this.rooms = rooms; this.players = players; this.sessions = sessions;
    this.store = store; this.onFailure = onFailure;
    this.version = 0; this.active = false; this.failed = false;
    this.queue = Promise.resolve(); this.pending = 0;
    this.afterCommit = [];
    rooms.runMutation = fn => this.run(fn).catch(() => {});
    rooms.bindGameRuntime = room => this.bindGame(room);
  }
  export() {
    return {
      schema: 1, ruleset: 'legacy-prototype', version: this.version,
      rng: getRandomState(), sequence: getSequence(),
      players: [...this.players.values()].map(p => ({ pid: p.pid, name: p.name, roomCode: p.roomCode,
        account: p.account || null, token: p.token, ip: p.ip || '' })),
      rooms: [...this.rooms.rooms.values()].map(room => ({
        room: encodeState(room, ROOM_RUNTIME),
        game: room.game ? encodeState(room.game, GAME_RUNTIME) : null,
        director: room.director ? encodeState(room.director, new Set(['queue', 'dungeon', 'persona', '_controller', 'online', '_pendingFlourishes'])) : null,
      })),
    };
  }
  restore() {
    const state = this.store.readJson('world', null);
    if (!state) return;
    if (state.schema !== 1 || state.ruleset !== 'legacy-prototype') throw new Error('Unsupported save version; restore a compatible backup');
    this.version = state.version;
    for (const record of state.players) {
      const p = { ...record, ws: null, online: false };
      this.players.set(p.pid, p);
      if (p.account) this.sessions.set(p.account, p.token);
    }
    for (const saved of state.rooms) {
      const room = decodeState(saved.room);
      room.confirmTimer = null; room.director = null; room.game = null;
      this.rooms.rooms.set(room.code, room);
      if (saved.game) {
        const dungeon = DUNGEONS.find(d => d.id === room.dungeonId);
        if (!dungeon) throw new Error('Saved adventure content is unavailable');
        const director = new Director({ personaId: room.personaId, dungeon });
        if (saved.director) Object.assign(director, decodeState(saved.director));
        director._pendingFlourishes = 0;
        room.director = director;
        const game = new Game({ room: { code: room.code, dungeonId: room.dungeonId }, sheets: new Map(),
          personaId: room.personaId, director, restoring: true });
        Object.assign(game, decodeState(saved.game));
        game.director = director; game.dungeon = dungeon; game.chapter = dungeon.chapters[game.chapterIdx];
        game.closed = false; game.timers = []; game.turnTimer = null; game.wanderTimer = null;
        game.suspended = true;
        room.game = game;
        this.rooms._bindGameEnd(room);
        this.bindGame(room);
      }
    }
    restoreRandomState(state.rng); restoreSequence(state.sequence);
  }
  bindGame(room) {
    const game = room.game;
    if (!game) return;
    room.adventureId ||= randomUUID();
    game.onChange = () => this.rooms._broadcastRoom(room);
    game.isPlayerOnline = pid => !!this.players.get(pid)?.online;
    game.runMutation = fn => this.run(() => {
      if (!game.closed && !game.suspended && room.game === game && this.rooms.rooms.get(room.code) === room) return fn();
    }).catch(() => {});
  }
  resume(room) {
    const game = room?.game;
    if (!game?.suspended) return;
    game.suspended = false;
    if (room.phase === 'intro') {
      // Intro goals were committed before confirmation; restore missing goals
      // from the engine catalog, never re-run paid model work after a crash.
      if ([...game.players.values()].every(p => p.goals?.length)) { this.rooms._enterConfirm(room); return; }
      game.director.intro(game).then(() => {
        if (room.game === game && !game.closed) this.rooms._enterConfirm(room);
      });
    } else if (room.phase === 'confirm') this.rooms._armConfirmTimer(room);
    else if (room.phase === 'playing') {
      game._startWander();
      if (game.turn?.kind === 'monster') game._scheduleMonsterTurn(game.turn.actorEid);
      else if (game.turn?.playerId) game._armTurnWatchdog(game.turn.playerId);
    }
  }
  emit(fn) {
    if (this.failed) return;
    if (this.active) this.afterCommit.push(fn);
    else fn();
  }
  checkpoint() {
    if (this.failed || this.active) return;
    try {
      this.store.transaction(() => { this.version++; this.store.writeJson('world', this.export()); });
    } catch (error) { this.fail(error); throw error; }
  }
  run(fn, finish) {
    if (this.failed) return Promise.reject(new Error('STORAGE_UNAVAILABLE'));
    if (this.pending >= 128) return Promise.reject(new Error('COMMAND_QUEUE_FULL'));
    this.pending++;
    const operation = this.queue.then(async () => {
      if (this.failed) throw new Error('STORAGE_UNAVAILABLE');
      this.active = true; this.afterCommit = [];
      let began = false;
      try {
        this.store.db.exec('BEGIN IMMEDIATE');
        began = true; this.store.depth++;
        const result = await fn();
        this.version++;
        const response = finish ? finish(result, this.version) : result;
        this.store.writeJson('world', this.export());
        this.store.db.exec('COMMIT');
        this.active = false;
        const outgoing = this.afterCommit; this.afterCommit = [];
        for (const emit of outgoing) {
          try { emit(); } catch (error) { console.error('[transport] Post-commit delivery failed:', error.message); }
        }
        return response;
      } catch (error) {
        if (began) { try { this.store.db.exec('ROLLBACK'); } catch {} }
        this.afterCommit = []; this.fail(error); throw error;
      } finally { if (began) this.store.depth--; this.active = false; }
    }).finally(() => { this.pending--; });
    this.queue = operation.catch(() => {});
    return operation;
  }
  fail(error) {
    if (this.failed) return;
    this.failed = true;
    for (const room of this.rooms.rooms.values()) {
      this.rooms._clearConfirmTimer(room);
      if (room.game) { room.game.closed = true; room.game._stopWander(); for (const t of room.game.timers) clearTimeout(t); }
    }
    this.onFailure(error);
  }
}
