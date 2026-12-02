#!/usr/bin/env node
// Exercise each gate independently so an unrelated failing check cannot hide a
// regression in direct-push or branch validation. All repositories are temporary.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const check = join(here, 'compliance-check.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'dnd-gate-test-'));
const repo = join(tmp, 'repo');
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '', GIT_CONFIG_SYSTEM: '' } }).trim();
}
function expect(label, status, text, ...args) {
  const result = spawnSync(process.execPath, [check, ...args, '--repo', repo], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, status, label + '\n' + result.stdout + result.stderr);
  assert.match(result.stdout, text, label);
  console.log('PASS ' + label);
}
try {
  git(tmp, 'init', '-q', '-b', 'main', 'repo');
  git(repo, 'config', 'user.name', 'Tester');
  git(repo, 'config', 'user.email', 'tester@test.bot');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'baseline');
  const baseline = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'illegal direct commit');
  expect('direct main commit is rejected', 1, /检出直提 main/, 'direct-push', '--baseline', baseline);
  expect('event head excludes later unrelated commits', 0, /新增提交 0 笔/, 'direct-push', '--baseline', baseline, '--head', baseline);
  expect('invalid event baseline is rejected', 1, /基线不可解析/, 'direct-push', '--baseline', 'not-a-ref');
  git(repo, 'branch', 'feature-x');
  expect('invalid development branch is rejected', 1, /feature-x/, 'branch-names');
  expect('current Codex branch is accepted without scanning unrelated refs', 0, /门禁通过/, 'branch-names', '--branch', 'codex/reconstruction-foundation');
  expect('invalid explicit branch is rejected', 1, /不合规分支名/, 'branch-names', '--branch', 'codex/../main');
  writeFileSync(join(repo, 'known-exceptions.json'), '{}\n');
  git(repo, 'add', 'known-exceptions.json');
  expect('tracked exemption file is rejected', 1, /持久化的豁免/, 'no-persisted-exemptions');
  git(repo, 'rm', '-q', '-f', 'known-exceptions.json');
  const mid = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'checkout', '-q', '-b', 'R2-1-codex');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'feature commit');
  git(repo, 'checkout', '-q', 'main');
  git(repo, 'merge', '-q', '--no-ff', 'R2-1-codex', '-m', 'merge reviewed change');
  expect('merge-only main update is accepted', 0, /均为合并提交/, 'direct-push', '--baseline', mid);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
