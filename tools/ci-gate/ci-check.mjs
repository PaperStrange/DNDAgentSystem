// CI evaluates the event being proposed/pushed. The legacy all-history audit is
// still available via compliance-check.mjs; old direct commits must not be
// misreported as newly introduced by an unrelated pull request.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const check = fileURLToPath(new URL('./compliance-check.mjs', import.meta.url));
const eventName = process.env.GITHUB_EVENT_NAME;
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value) && !/^0+$/.test(value);
const run = (...args) => {
  const result = spawnSync(process.execPath, [check, ...args], { stdio: 'inherit', env: { ...process.env, CI: '1' } });
  if (result.status !== 0) process.exit(result.status || 1);
};

let branch, head;
if (eventName === 'pull_request') {
  branch = event.pull_request?.head?.ref;
  head = event.pull_request?.head?.sha;
} else if (eventName === 'push') {
  branch = String(event.ref || '').replace(/^refs\/heads\//, '');
  head = event.after;
} else {
  throw new Error('Unsupported compliance event: ' + eventName);
}
if (!branch || !sha(head)) throw new Error('Missing event branch or immutable commit SHA');
run('branch-names', '--branch', branch);
run('no-persisted-exemptions');
run('merge-audit', '--head', head);
if (eventName === 'push' && branch === 'main') {
  if (!sha(event.before)) throw new Error('A main push requires an existing immutable baseline');
  run('direct-push', '--baseline', event.before, '--head', head);
} else {
  console.log('[scope] Direct-to-main protection runs on main push events; this event proposes development commits.');
}
console.log('[scope] Local worktree/card checks require their local artifacts and remain available in the full audit.');
