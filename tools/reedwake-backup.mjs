// Opt-in snapshots for a working session. No checkout, stash, shared index,
// reset, history rewrite, cloud credentials or permanent background service.
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const source = 'codex/lantern-road-v4-beyond-reedwake';
export const recovery = 'codex/lantern-road-v4-recovery';
const remoteRef = 'refs/heads/' + recovery;
const localRef = 'refs/lantern-road-v4/last';
const baseRef = 'refs/lantern-road-v4/published';
const sources = [
  /^(?:README\.md|package(?:-lock)?\.json)$/,
  /^public\/(?:sw\.js|(?:campaign|art-lab)\.html|css\/(?:campaign|art-lab)\.css)$/,
  /^public\/(?:(?:shared|js\/(?:campaign|art-lab))\/[\w-]+|js\/campaign-(?:art|tabletop))\.mjs$/,
  /^public\/assets\/campaign\/reedwake\/[\w-]+\.(?:webp|glb)$/,
  /^server\/(?:index|campaign\/[\w-]+)\.mjs$/,
  /^tests\/campaign\/[\w.-]+\.mjs$/,
  /^tools\/(?:reedwake|campaign|showcase|art-lab)[\w-]*\.mjs$/,
  /^tools\/reedwake\/[\w-]+\.py$/,
  /^docs\/(?:checkpoints|design|plans|reconstruction)\/[\w-]+\.md$/,
];
const privateText = /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|(?:github_pat_|gh[pousr]_|sk-(?:proj-)?|sk_live_|AKIA)[a-zA-Z0-9_-]{16,}|(?<![\w-])(?:password|api[_-]?key|access[_-]?token|secret)\s*["']?\s*[:=]\s*['"][^\s'"]{12,}['"]|https?:\/\/[^\s/@]+:[^\s/@]+@/i;
const permittedOrigin = /^(?:https:\/\/github\.com\/|git@github\.com:)PaperStrange\/DNDAgentSystem(?:\.git)?$/i;
function git(cwd, args, options = {}) {
  const {index,input}=options;
  return execFileSync('git', args, {
    cwd, input, encoding:'utf8', stdio:['pipe','pipe','pipe'], timeout:45000,
    env:{ ...process.env, GIT_OPTIONAL_LOCKS:'0', GIT_TERMINAL_PROMPT:'0', ...(index ? { GIT_INDEX_FILE:index } : {}) },
  }).trimEnd();
}

// Local bare remotes let the recovery drill run with networking disabled.
function checkRemote(root) {
  const fetch = git(root,['remote','get-url','origin']);
  const push = git(root,['remote','get-url','--push','--all','origin']);
  if (fetch !== push || !(permittedOrigin.test(fetch) || isAbsolute(fetch) && !/[\n\r]/.test(fetch))) {
    throw new Error('Recovery requires a single matching DNDAgentSystem origin or a local bare repository.');
  }
  if (git(root,['config','--get','--default','false','--bool','remote.origin.mirror']) === 'true') {
    throw new Error('Recovery does not support mirror pushes.');
  }
}
function tip(root,ref) {
  return git(root,['for-each-ref','--format=%(objectname)',ref]);
}
function remoteTip(root) {
  checkRemote(root);
  return git(root,['ls-remote','--refs','origin',remoteRef]).split('\t')[0];
}
function confirmedBranch(root) {
  if (git(root,['branch','--show-current']) !== source) throw new Error('Backup only runs on ' + source);
  if (git(root,['ls-files','-u'])) throw new Error('Resolve conflicts before taking a snapshot.');
  return git(root,['rev-parse','HEAD']);
}

export function checkpoint(cwd, { publish = true } = {}) {
  const root = realpathSync(git(cwd,['rev-parse','--show-toplevel']));
  const head = confirmedBranch(root);
  const old = tip(root,localRef);
  // Base the tree on a published product commit. A local commit may contain
  // unrelated changes outside the permitted file list.
  let base = tip(root,baseRef);
  if (publish && base !== head) {
    checkRemote(root);
    const published = git(root,['ls-remote','--refs','origin','refs/heads/'+source]).split('\t')[0];
    if (!published) throw new Error('No published v4 branch found.');
    git(root,['merge-base','--is-ancestor',published,head]);
    git(root,['update-ref',baseRef,published]);
    base=published;
  }
  if (!base) throw new Error('Verify the source branch with an online snapshot first.');
  let parent = old;
  // In a new workspace, append to the previous recovery history. Never
  // overwrite a snapshot that another worker may have pushed in the meantime.
  if (!parent && publish) {
    parent = remoteTip(root);
    if (parent) {
      git(root,['fetch','--no-tags','--no-write-fetch-head','origin',remoteRef]);
      const priorBase = git(root,['show','-s','--format=%(trailers:key=Reedwake-Base,valueonly)',parent]).trim();
      if (!/^[a-f0-9]{40,64}$/.test(priorBase) ||
          git(root,['rev-parse',parent+'^{tree}']) !== git(root,['rev-parse',priorBase+'^{tree}'])) {
        throw new Error('Unrecovered remote edits exist. Inspect the recovery branch before initializing a new watcher.');
      }
    }
  }
  const temp = mkdtempSync(join(tmpdir(),'reedwake-backup-'));
  const index = join(temp, 'index');
  const skipped = [], changes = [];
  let sha = parent;
  try {
    // Only capture working copies of explicitly scoped game files. Never
    // traverse arbitrary untracked directories or copy the real Git index.
    const modified = git(root,['diff','--name-only','--no-renames','-z',base]).split('\0');
    const added = git(root,['ls-files','--others','--exclude-standard','-z']).split('\0');
    git(root,['read-tree',base],{index});
    for (const file of new Set([...modified,...added])) {
      if (!file || !sources.some(pattern => pattern.test(file))) continue;
      const path = join(root,file);
      const stat = lstatSync(path,{throwIfNoEntry:false});
      if (!stat) {
        changes.push('0 '+ '0'.repeat(head.length)+'\t'+file+'\0');
        continue;
      }
      if (!stat.isFile() || realpathSync(path) !== path || stat.size > 8*1024*1024) {
        skipped.push(file); continue;
      }
      const data = readFileSync(path);
      if (privateText.test(data.toString('utf8')) || (data.includes(0) && !/\.(glb|webp)$/.test(file))) {
        skipped.push(file); continue;
      }
      const blob = git(root,['hash-object','-w','--stdin'],{input:data});
      changes.push((stat.mode & 0o111 ? '100755' : '100644')+' '+blob+'\t'+file+'\0');
    }
    if (changes.length) git(root,['update-index','-z','--index-info'],{index,input:changes.join('')});
    if (confirmedBranch(root) !== head) throw new Error('Branch moved while reading. Retry the snapshot.');
    const tree = git(root,['write-tree'],{index});
    if (!parent || tree !== git(root,['rev-parse',parent+'^{tree}']) ||
        !git(root,['show','-s','--format=%B',parent]).includes('Reedwake-Base: '+base)) {
      const message = 'Reedwake working copy '+new Date().toISOString()+'\n\nReedwake-Base: '+base+'\n';
      sha = git(root,['commit-tree',tree,'-p',parent || base],{input:message});
    }
    if (sha !== old) git(root,['update-ref','--create-reflog',localRef,sha,old || '0'.repeat(head.length)]);
  } finally {
    rmSync(temp,{force:true,recursive:true});
  }
  if (publish) {
    const current = remoteTip(root);
    if (current !== sha) {
      if (current) git(root,['merge-base','--is-ancestor',current,sha]);
      git(root,['push','--no-follow-tags','--recurse-submodules=no','origin',sha+':'+remoteRef]);
      if (remoteTip(root) !== sha) throw new Error('Remote backup could not be verified.');
    }
  }
  return {sha, changed:sha !== old, published:publish, skipped};
}

function report(result) {
  console.log(new Date().toISOString(), result.published ? 'remote verified' : 'local', result.sha,
    result.changed?'new':'unchanged', result.skipped.length ? 'excluded '+result.skipped.join(', ') : '');
}
export function watch({ save = checkpoint, log = report } = {}) {
  const start = Date.now();
  const period = 10 * 60_000;
  let nextSync = start;
  let stopped = false;
  function tick(final = false) {
    try {
      const publish = final || Date.now() >= nextSync;
      const result = save(process.cwd(), {publish});
      // Anchor to the start so network latency doesn't cost an extra 30s
      // each time. A failed sync stays due on the very next local tick.
      if (publish) nextSync = start + (Math.floor((Date.now() - start) / period) + 1) * period;
      if (publish || result.changed || result.skipped.length) log(result);
    } catch(error) {
      console.error('Snapshot incomplete.',error.message.split('\n')[0]);
      if (final) process.exitCode = 1;
      else {
        try {
          const result = save(process.cwd(),{publish:false});
          if (result.changed || result.skipped.length) log(result);
        } catch { console.error('Local snapshot unavailable. Check the branch and worktree.'); }
      }
    }
  }
  const timer = setInterval(()=>{
    if (Date.now()-start >= 5*3600000) return stop();
    tick();
  },30000);
  tick();
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    tick(true);
  }
  return stop;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv[2] === '--watch') {
      const stop = watch();
      process.once('SIGINT',stop);
      process.once('SIGTERM',stop);
    } else if (process.argv[2] === '--status') {
      console.log('Local',tip(process.cwd(),localRef)||'none');
      console.log('Remote',remoteTip(process.cwd())||'none');
    } else if (!process.argv[2]) report(checkpoint(process.cwd()));
    else throw new Error('Use --watch, --status or no arguments for one snapshot.');
  } catch (error) {
    console.error(error.message.split('\n')[0]);
    process.exitCode = 1;
  }
}
