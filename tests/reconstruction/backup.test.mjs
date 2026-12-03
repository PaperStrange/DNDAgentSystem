import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, rmSync,
  statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { Storage } from '../../server/storage.mjs';
import { backupDatabase, restoreDatabase, validateDatabase } from '../../tools/storage-backup.mjs';

const root = mkdtempSync(join(tmpdir(), 'dnd-backup-test-'));
after(() => rmSync(root, { recursive: true, force: true }));
const directory = () => mkdtempSync(join(root, 'case-'));
const fileOf = dir => join(dir, 'adventures.sqlite');
const readDocument = (file, key) => {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return JSON.parse(db.prepare('SELECT value FROM documents WHERE key=?').get(key).value); }
  finally { db.close(); }
};
const world = version => ({ schema: 1, ruleset: 'legacy-prototype', version, rooms: [], players: [] });

test('online backup includes committed WAL data and excludes an uncommitted action', () => {
  const dir = directory(), output = join(root, 'online backup 中文.sqlite');
  const store = new Storage(dir);
  try {
    store.transaction(() => {
      store.writeJson('world', world(7));
      store.recordAction('player', 'accepted', 'game:move', { ok: true, stateVersion: 7 });
    });
    assert.ok(existsSync(fileOf(dir) + '-wal'));
    store.db.exec('BEGIN IMMEDIATE');
    store.writeJson('world', world(8));
    store.recordAction('player', 'pending', 'game:move', { ok: true, stateVersion: 8 });
    backupDatabase({ directory: dir, output });
    store.db.exec('ROLLBACK');
    assert.deepEqual(readDocument(output, 'world'), world(7));
    const backup = new DatabaseSync(output, { readOnly: true });
    try { assert.deepEqual(backup.prepare('SELECT request_id FROM actions').all().map(row => row.request_id), ['accepted']); }
    finally { backup.close(); }
    assert.deepEqual(validateDatabase(output), { schemaVersion: 1 });
    if (process.platform !== 'win32') assert.equal(statSync(output).mode & 0o777, 0o600);
  } finally { store.close(); }
});

test('restore round-trips the snapshot and preserves the previous database', () => {
  const dir = directory(), output = join(root, 'roundtrip.sqlite');
  const store = new Storage(dir);
  store.writeJson('world', world(1));
  store.recordAction('p', 'one', 'game:endturn', { ok: true });
  backupDatabase({ directory: dir, output });
  store.writeJson('world', world(2));
  store.close();
  const result = restoreDatabase({ directory: dir, input: output });
  assert.deepEqual(readDocument(result.output, 'world'), world(1));
  assert.match(result.previousBackup, /before-restore-\d{4}-/);
  assert.deepEqual(readDocument(result.previousBackup, 'world'), world(2));
  assert.equal(existsSync(join(dir, 'server.lock')), false);
  const reopened = new Storage(dir);
  try { assert.deepEqual(reopened.findAction('p', 'one').outcome, { ok: true }); }
  finally { reopened.close(); }
});

test('corrupt, incompatible, or malformed-JSON restore candidates leave existing data untouched', () => {
  const dir = directory();
  const store = new Storage(dir);
  store.writeJson('world', world(3));
  store.close();
  const before = readFileSync(fileOf(dir));
  const bad = join(root, 'corrupt.sqlite');
  writeFileSync(bad, 'not a sqlite database');
  assert.throws(() => restoreDatabase({ directory: dir, input: bad }));
  const other = join(root, 'unknown-schema.sqlite');
  const db = new DatabaseSync(other);
  db.exec('PRAGMA user_version=99; CREATE TABLE unrelated (id TEXT)');
  db.close();
  assert.throws(() => restoreDatabase({ directory: dir, input: other }), /schema/);
  const malformed = directory();
  const malformedStore = new Storage(malformed);
  malformedStore.db.prepare('INSERT INTO documents VALUES (?,?)').run('world', '{bad');
  malformedStore.close();
  assert.throws(() => restoreDatabase({ directory: dir, input: fileOf(malformed) }));
  assert.deepEqual(readFileSync(fileOf(dir)), before);
  assert.deepEqual(readdirSync(dir), ['adventures.sqlite']);
});

test('a live or unreadable server lock prevents restore without touching the original', () => {
  const dir = directory(), output = join(root, 'locked.sqlite');
  const store = new Storage(dir);
  store.writeJson('world', world(1));
  backupDatabase({ directory: dir, output });
  store.close();
  const before = readFileSync(fileOf(dir));
  const lock = join(dir, 'server.lock');
  writeFileSync(lock, JSON.stringify({ pid: process.pid }));
  assert.throws(() => restoreDatabase({ directory: dir, input: output }), /Server is running/);
  assert.deepEqual(readFileSync(fileOf(dir)), before);
  assert.deepEqual(JSON.parse(readFileSync(lock)), { pid: process.pid });
  writeFileSync(lock, '{broken');
  assert.throws(() => restoreDatabase({ directory: dir, input: output }), /Invalid server.lock/);
  assert.deepEqual(readFileSync(fileOf(dir)), before);
});

test('restore after an exited server preserves the old WAL with its dated database', () => {
  const dir = directory(), sourceDir = directory();
  const source = new Storage(sourceDir);
  source.writeJson('world', world(1));
  source.close();
  // process.exit deliberately skips SQLite.close, like process loss: committed
  // data remains in the WAL and the old server lock contains an exited PID.
  const storageModule = new URL('../../server/storage.mjs', import.meta.url).href;
  const script = `import {Storage} from ${JSON.stringify(storageModule)};
    import {writeFileSync} from 'node:fs'; import {join} from 'node:path';
    const store = new Storage(process.argv[1]);
    store.writeJson('world', {schema:1,ruleset:'legacy-prototype',version:9,rooms:[],players:[]});
    writeFileSync(join(process.argv[1], 'server.lock'), JSON.stringify({pid:process.pid}));
    process.exit(0);`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, dir], { encoding: 'utf8' });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.ok(existsSync(fileOf(dir) + '-wal'), 'fixture must contain committed WAL data');
  const result = restoreDatabase({ directory: dir, input: fileOf(sourceDir) });
  assert.ok(existsSync(result.previousBackup + '-wal'));
  assert.deepEqual(readDocument(result.previousBackup, 'world'), world(9));
  assert.deepEqual(readDocument(result.output, 'world'), world(1));
  assert.equal(existsSync(join(dir, 'server.lock')), false);
});

test('backup publication never overwrites an output unless explicitly requested', () => {
  const dir = directory(), output = join(root, 'existing.sqlite');
  const store = new Storage(dir);
  store.writeJson('world', world(4));
  try {
    writeFileSync(output, 'keep this file');
    assert.throws(() => backupDatabase({ directory: dir, output }), /already exists/);
    assert.equal(readFileSync(output, 'utf8'), 'keep this file');
    backupDatabase({ directory: dir, output, overwrite: true });
    assert.deepEqual(readDocument(output, 'world'), world(4));
    for (const target of [fileOf(dir), fileOf(dir) + '-wal', join(dir, 'server.lock')]) {
      assert.throws(() => backupDatabase({ directory: dir, output: target, overwrite: true }), /live database/);
    }
    const alias = join(root, 'hardlink.sqlite');
    linkSync(fileOf(dir), alias);
    assert.throws(() => backupDatabase({ directory: dir, output: alias, overwrite: true }), /live database/);
    writeFileSync(output + '-wal', 'existing output sidecar');
    assert.throws(() => backupDatabase({ directory: dir, output, overwrite: true }), /sidecars/);
  } finally { store.close(); }
});

test('CLI restores into a new directory and rejects unsupported flags', () => {
  const sourceDir = directory();
  const store = new Storage(sourceDir);
  store.writeJson('world', world(12));
  store.close();
  const cli = resolve('tools/storage-backup.mjs');
  const output = join(root, "CLI's backup.sqlite");
  const backup = spawnSync(process.execPath, [cli, 'backup', '--data-dir', sourceDir, '--output', output], { encoding: 'utf8' });
  assert.ifError(backup.error);
  assert.equal(backup.status, 0, backup.stderr);
  assert.equal(JSON.parse(backup.stdout).output, output);
  const restored = join(root, 'fresh target');
  const restore = spawnSync(process.execPath, [cli, 'restore', '--data-dir', restored, '--input', output], { encoding: 'utf8' });
  assert.ifError(restore.error);
  assert.equal(restore.status, 0, restore.stderr);
  assert.equal(JSON.parse(restore.stdout).previousBackup, null);
  assert.deepEqual(readDocument(fileOf(restored), 'world'), world(12));
  const invalid = spawnSync(process.execPath, [cli, 'backup', '--unknown'], { encoding: 'utf8' });
  assert.ifError(invalid.error);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Invalid/);
});
