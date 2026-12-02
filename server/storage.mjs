// Single-server durable store. Every acknowledgement follows a FULL-sync commit.
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, constants } from 'node:fs';
import { join } from 'node:path';
import { dataRoot } from './paths.mjs';

export class Storage {
  constructor(directory, { migrate = true } = {}) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.file = join(directory, 'adventures.sqlite');
    this.db = new DatabaseSync(this.file);
    const version = this.db.prepare('PRAGMA user_version').get().user_version;
    if (![0, 1].includes(version)) { this.db.close(); throw new Error('Unsupported database schema version'); }
    chmodSync(this.file, 0o600);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS documents (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS actions (
        actor TEXT NOT NULL, request_id TEXT NOT NULL, command TEXT NOT NULL,
        outcome TEXT NOT NULL, accepted_at INTEGER NOT NULL,
        PRIMARY KEY(actor, request_id));
      PRAGMA user_version=1;`);
    this.depth = 0;
    if (migrate) this.transaction(() => {
      for (const key of ['accounts', 'characters']) {
        if (this.has(key)) continue;
        const legacy = join(directory, key + '.json');
        if (!existsSync(legacy)) continue;
        // Fail closed: a damaged legacy file must never become an empty database.
        const value = JSON.parse(readFileSync(legacy, 'utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid legacy ' + key);
        const archive = join(directory, 'legacy-archive');
        mkdirSync(archive, { recursive: true, mode: 0o700 });
        const copy = join(archive, key + '.json');
        if (!existsSync(copy)) copyFileSync(legacy, copy, constants.COPYFILE_EXCL);
        chmodSync(copy, 0o600);
        this.writeJson(key, value);
      }
    });
  }
  has(key) { return !!this.db.prepare('SELECT 1 FROM documents WHERE key=?').get(key); }
  readJson(key, fallback) {
    const row = this.db.prepare('SELECT value FROM documents WHERE key=?').get(key);
    return row ? JSON.parse(row.value) : structuredClone(fallback);
  }
  writeJson(key, value) {
    this.db.prepare('INSERT INTO documents(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .run(key, JSON.stringify(value));
  }
  transaction(fn) {
    if (this.depth) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const value = fn();
      if (value?.then) throw new Error('Use a synchronous SQLite transaction');
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    } finally { this.depth--; }
  }
  findAction(actor, id) {
    const row = this.db.prepare('SELECT command,outcome FROM actions WHERE actor=? AND request_id=?').get(actor, id);
    return row ? { command: row.command, outcome: JSON.parse(row.outcome) } : null;
  }
  recordAction(actor, id, command, outcome) {
    this.db.prepare('INSERT INTO actions VALUES(?,?,?,?,?)').run(actor, id, command, JSON.stringify(outcome), Date.now());
  }
  close() { this.db.close(); }
}

// Lazy opening keeps pure rule imports and fixtures independent of local files.
let instance;
export const storage = new Proxy({}, { get(_target, key) {
  instance ||= new Storage(dataRoot);
  const value = instance[key];
  return typeof value === 'function' ? value.bind(instance) : value;
}, set(_target, key, value) { instance ||= new Storage(dataRoot); instance[key] = value; return true; } });
