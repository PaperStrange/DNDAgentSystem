#!/usr/bin/env node
// SQLite maintenance for the initial single-server deployment. Backups include
// committed WAL contents; never copy a live main database file by itself.
import { DatabaseSync } from 'node:sqlite';
import {
  chmodSync, closeSync, constants, copyFileSync, existsSync, fsyncSync, linkSync,
  mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, statSync,
  unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { dataRoot } from '../server/paths.mjs';

const DATABASE_NAME = 'adventures.sqlite';
const SIDECARS = ['-wal', '-shm'];
const USAGE = `Usage:
  node tools/storage-backup.mjs backup --output FILE [--data-dir DIR] [--overwrite]
  node tools/storage-backup.mjs restore --input FILE [--data-dir DIR]

Backup is safe while the server runs. Restore requires the server to be stopped.
Restore preserves the previous database and WAL/SHM files under a dated prefix.
Treat backups as private: they contain accounts, session tokens, and private goals.`;

function syncFile(file) {
  const fd = openSync(file, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function syncDirectory(directory) {
  // Windows does not support opening directories for fsync. Files are still
  // explicitly synchronized; the initial deployment target is a local Linux FS.
  if (process.platform === 'win32') return;
  const fd = openSync(directory, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function sameFile(a, b) {
  if (resolve(a) === resolve(b)) return true;
  if (!existsSync(a) || !existsSync(b)) return false;
  const left = statSync(a), right = statSync(b);
  return left.dev === right.dev && left.ino === right.ino;
}

// Validate using a read-only connection: a corrupt or incompatible candidate
// cannot be "fixed" into an empty schema by the normal Storage constructor.
export function validateDatabase(file) {
  if (!statSync(file).isFile()) throw new Error('Database must be a regular file');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000;');
    const checks = db.prepare('PRAGMA integrity_check').all();
    if (checks.length !== 1 || checks[0].integrity_check !== 'ok') throw new Error('Database integrity check failed');
    if (db.prepare('PRAGMA user_version').get().user_version !== 1) throw new Error('Unsupported database schema version');
    const expected = {
      documents: [['key', 'TEXT', 1], ['value', 'TEXT', 0]],
      actions: [['actor', 'TEXT', 1], ['request_id', 'TEXT', 2], ['command', 'TEXT', 0], ['outcome', 'TEXT', 0], ['accepted_at', 'INTEGER', 0]],
    };
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row => row.name);
    if (JSON.stringify(names) !== JSON.stringify(['actions', 'documents'])) throw new Error('Incompatible database tables');
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('trigger','view') LIMIT 1").get()) throw new Error('Unexpected database schema objects');
    for (const [table, columns] of Object.entries(expected)) {
      const actual = db.prepare(`PRAGMA table_info(${table})`).all().map(row => [row.name, row.type.toUpperCase(), row.pk]);
      if (JSON.stringify(actual) !== JSON.stringify(columns)) throw new Error('Incompatible database schema: ' + table);
    }
    for (const row of db.prepare('SELECT key,value FROM documents').iterate()) {
      const value = JSON.parse(row.value);
      if (row.key === 'world' && (!value || value.schema !== 1 || value.ruleset !== 'legacy-prototype')) {
        throw new Error('Unsupported saved world schema');
      }
    }
    for (const row of db.prepare('SELECT outcome FROM actions').iterate()) JSON.parse(row.outcome);
    return { schemaVersion: 1 };
  } finally { db.close(); }
}

function snapshot(source, destination) {
  validateDatabase(source);
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=5000;');
    // Parameter binding handles spaces, quotes, and non-ASCII paths safely.
    db.prepare('VACUUM INTO ?').run(destination);
  } finally { db.close(); }
  chmodSync(destination, 0o600);
  validateDatabase(destination);
  syncFile(destination);
}

export function backupDatabase({ directory = dataRoot, output, overwrite = false }) {
  if (!output) throw new Error('Backup requires --output FILE');
  const source = join(resolve(directory), DATABASE_NAME);
  const destination = resolve(output);
  const protectedFiles = [source, ...SIDECARS.map(suffix => source + suffix), join(resolve(directory), 'server.lock')];
  if (protectedFiles.some(file => sameFile(file, destination))) throw new Error('Backup output must not replace live database or lock files');
  if (!overwrite && existsSync(destination)) throw new Error('Backup output already exists; use --overwrite explicitly');
  if (SIDECARS.some(suffix => existsSync(destination + suffix))) {
    throw new Error('Backup output has SQLite sidecars; choose a new output file');
  }
  validateDatabase(source);
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  const staging = mkdtempSync(join(dirname(destination), '.dnd-backup-'));
  try {
    const file = join(staging, DATABASE_NAME);
    snapshot(source, file);
    if (overwrite) renameSync(file, destination);
    else linkSync(file, destination); // Atomic no-clobber publication on the same volume.
    syncDirectory(dirname(destination));
    return { output: destination };
  } finally { rmSync(staging, { recursive: true, force: true }); }
}

function acquireRestoreLock(directory) {
  const file = join(directory, 'server.lock');
  let prior;
  try { prior = readFileSync(file, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (prior !== undefined) {
    let pid;
    try { ({ pid } = JSON.parse(prior)); } catch { throw new Error('Invalid server.lock; inspect it before restoring'); }
    if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('Invalid server.lock; inspect it before restoring');
    let running = true;
    try { process.kill(pid, 0); }
    catch (error) {
      if (error.code === 'ESRCH') running = false;
      else if (error.code !== 'EPERM') throw error;
    }
    if (running) throw new Error('Server is running; stop it before restoring');
    // Do not remove a lock replaced between inspection and stale-lock cleanup.
    if (readFileSync(file, 'utf8') !== prior) throw new Error('Server lock changed; retry after stopping the server');
    unlinkSync(file);
  }
  const contents = JSON.stringify({ pid: process.pid, operation: 'restore', nonce: randomUUID() });
  writeFileSync(file, contents, { flag: 'wx', mode: 0o600 });
  return () => {
    try { if (readFileSync(file, 'utf8') === contents) unlinkSync(file); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  };
}

export function restoreDatabase({ directory = dataRoot, input }) {
  if (!input) throw new Error('Restore requires --input FILE');
  const source = resolve(input), targetDirectory = resolve(directory);
  const destination = join(targetDirectory, DATABASE_NAME);
  if (sameFile(source, destination)) throw new Error('Restore input must be a separate backup file');
  validateDatabase(source); // Before creating a lock, archive, or target database.
  mkdirSync(targetDirectory, { recursive: true, mode: 0o700 });
  const release = acquireRestoreLock(targetDirectory);
  let staging;
  try {
    staging = mkdtempSync(join(targetDirectory, '.dnd-restore-'));
    const candidate = join(staging, DATABASE_NAME);
    snapshot(source, candidate);
    const priorFiles = ['', ...SIDECARS].filter(suffix => existsSync(destination + suffix));
    const previousBackup = priorFiles.length
      ? join(targetDirectory, 'adventures.before-restore-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID() + '.sqlite')
      : null;
    // Raw copies preserve even a damaged original for investigation. Keeping
    // sidecars alongside the dated main file also preserves uncheckpointed WAL.
    for (const suffix of priorFiles) {
      copyFileSync(destination + suffix, previousBackup + suffix, constants.COPYFILE_EXCL);
      chmodSync(previousBackup + suffix, 0o600);
      syncFile(previousBackup + suffix);
    }
    syncDirectory(targetDirectory);
    let installed = false;
    try {
      for (const suffix of SIDECARS) rmSync(destination + suffix, { force: true });
      renameSync(candidate, destination);
      installed = true;
      syncDirectory(targetDirectory);
    } catch (error) {
      // Preserve recoverability if replacement fails after sidecar removal.
      try {
        if (installed && !priorFiles.includes('')) rmSync(destination, { force: true });
        for (const suffix of priorFiles) {
          copyFileSync(previousBackup + suffix, destination + suffix);
          syncFile(destination + suffix);
        }
        syncDirectory(targetDirectory);
      } catch (rollbackError) {
        throw new Error('Restore failed and automatic rollback failed; recover from ' + previousBackup, { cause: rollbackError });
      }
      throw error;
    }
    return { output: destination, previousBackup };
  } finally {
    try { if (staging) rmSync(staging, { recursive: true, force: true }); }
    finally { release(); }
  }
}

function main(args) {
  if (args.includes('--help') || args.includes('-h')) { console.log(USAGE); return; }
  const [command, ...flags] = args;
  const options = {};
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i];
    if (flag === '--overwrite') { options.overwrite = true; continue; }
    const key = { '--output': 'output', '--input': 'input', '--data-dir': 'directory' }[flag];
    if (!key || !flags[i + 1] || flags[i + 1].startsWith('--') || options[key]) throw new Error('Invalid or repeated option: ' + flag);
    options[key] = flags[++i];
  }
  if (command === 'backup' && !options.input) console.log(JSON.stringify(backupDatabase(options), null, 2));
  else if (command === 'restore' && !options.output && !options.overwrite) console.log(JSON.stringify(restoreDatabase(options), null, 2));
  else throw new Error(USAGE);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error('[storage] ' + error.message); process.exitCode = 1; }
}
