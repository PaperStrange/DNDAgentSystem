import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {checkpoint, recovery, source, watch} from '../../tools/reedwake-backup.mjs';

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'checkpoint-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'game'), remote=join(dir,'saved.git');
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
  const write=(file,data)=>writeFileSync(join(root,file),data);
  mkdirSync(root);
  git('init','-b',source);git('config','user.name','Local test');git('config','user.email','test@example.invalid');
  git('init','--bare',remote);
  git('remote','add','origin',remote);
  mkdirSync(join(root,'tools'));
  write('README.md','baseline');write('tools/campaign-original.mjs','baseline');
  git('add','.');git('commit','-qm','baseline');
  git('push','origin',source);
  return {root,remote,git,write};
}

test('a separate bare repo restores interrupted source edits, deletions and additions without disturbing real staging',t=>{
  const {git,root,remote,write}=fixture(t);
  const head=git('rev-parse','HEAD');
  write('README.md','staged');git('add','README.md');write('README.md','unfinished');
  rmSync(join(root,'tools/campaign-original.mjs'));
  write('tools/showcase-new.mjs','still in progress');
  write('.env','private');write('config.json','private');write('my-save.sqlite','private');
  const before=git('status','--porcelain');
  const initial=checkpoint(root);
  assert.equal(git('status','--porcelain'),before);
  assert.equal(git('show',':README.md'),'staged');
  assert.equal(git('rev-parse','HEAD'),head);
  assert.equal(git('rev-parse','origin/'+source),head);
  assert.equal(checkpoint(root).changed,false);
  write('README.md','recovered at the next interval');
  const offline=checkpoint(root,{publish:false});
  assert.equal(git('rev-parse','origin/'+recovery),initial.sha);
  assert.equal(git('rev-parse',offline.sha+'^'),initial.sha);
  const synced=checkpoint(root);
  assert.equal(synced.sha,offline.sha);
  const copy=join(root,'..','recovery');
  git('clone','-q','--branch',recovery,remote,copy);
  assert.equal(readFileSync(join(copy,'README.md'),'utf8'),'recovered at the next interval');
  assert.equal(readFileSync(join(copy,'tools/showcase-new.mjs'),'utf8'),'still in progress');
  assert.equal(git('-C',copy,'ls-files'),'README.md\ntools/showcase-new.mjs');
  assert.equal(git('-C',copy,'show',initial.sha+':README.md'),'unfinished');
});

test('exclude secret-like text, symlinks and ignored files, reject wrong branch and destination',t=>{
  const {git,root,write}=fixture(t);
  write('.gitignore','tools/campaign-ignore.mjs');
  write('tools/campaign-ignore.mjs','private');
  write('tools/campaign-unsafe.mjs','const password = "'+'fixture'.repeat(4)+'"');
  write('unknown.txt','ignored');
  symlinkSync('../unknown.txt',join(root,'tools/campaign-link.mjs'));
  const result=checkpoint(root);
  assert.deepEqual(result.skipped.sort(),['tools/campaign-link.mjs','tools/campaign-unsafe.mjs']);
  assert.equal(git('rev-parse',result.sha+'^{tree}'),git('rev-parse','HEAD^{tree}'));
  git('switch','-qc','other');
  assert.throws(()=>checkpoint(root),/only runs on/);
  git('switch',source);
  git('remote','set-url','--push','origin','https://example.invalid/other');
  assert.throws(()=>checkpoint(root),/single matching/);
});

test('a concurrent recovery branch is never overwritten or implicitly merged',t=>{
  const {git,root,write}=fixture(t);
  write('README.md','first');const first=checkpoint(root);
  const other=git('commit-tree',first.sha+'^{tree}','-p',first.sha,'-m','another worker');
  git('push','origin',other+':refs/heads/'+recovery);
  write('README.md','local changes');
  assert.throws(()=>checkpoint(root));
  assert.equal(git('rev-parse','origin/'+recovery),other);
  assert.equal(git('show','refs/lantern-road-v4/last:README.md'),'local changes');
});

test('unpublished commits outside the source list stay private and a fresh workspace detects unreviewed edits',t=>{
  const {git,root,remote,write}=fixture(t);
  const publicHead=git('rev-parse','HEAD');
  write('config.local.json','private');write('README.md','local work');
  git('add','.');git('commit','-qm','unpublished changes');
  const result=checkpoint(root);
  assert.equal(git('rev-parse',result.sha+'^'),publicHead);
  assert.equal(git('ls-tree','--name-only',result.sha),'README.md\ntools');
  assert.equal(git('show',result.sha+':README.md'),'local work');
  const fresh=join(root,'..','fresh');
  git('clone','-q','--branch',source,remote,fresh);
  assert.throws(()=>checkpoint(fresh),/Unrecovered remote edits/);
  assert.equal(git('rev-parse','origin/'+recovery),result.sha);
});

test('password autocomplete labels do not suppress a valid interface edit',t=>{
  const {git,root,write}=fixture(t);
  const source = "input.autocomplete = signUp ? 'new-password' : 'current-password';";
  write('tools/showcase-auth.mjs',source);
  const result = checkpoint(root);
  assert.deepEqual(result.skipped,[]);
  assert.equal(git('show',result.sha+':tools/showcase-auth.mjs'),source);
});

test('art sources, comparison controls and campaign entry point survive a work interruption',t=>{
  const {root,write,git}=fixture(t);
  for (const dir of ['tools/reedwake','public/js/art-lab','public/css','server']) {
    mkdirSync(join(root,dir),{recursive:true});
  }
  const files=['tools/reedwake/faces.py','public/js/campaign-art.mjs','public/js/campaign-tabletop.mjs',
    'public/art-lab.html','public/css/art-lab.css','public/js/art-lab/app.mjs','server/index.mjs'];
  for (const file of [...files,'tools/reedwake/scene.blend','tools/reedwake/local.json','server/config.mjs']) {
    write(file,'unfinished '+file);
  }
  const {sha}=checkpoint(root);
  assert.deepEqual(git('diff','--name-only','HEAD',sha).split('\n'),files.sort());
  for (const file of files) assert.equal(git('show',sha+':'+file),'unfinished '+file);
});

test('automatic backup runs immediately, every 30 seconds locally and every ten minutes remotely, then stops',t=>{
  t.mock.timers.enable({apis:['Date','setInterval'],now:0});
  const calls=[];
  const stop=watch({
    save(_, {publish}) {
      calls.push([Date.now(),publish]);
      return {changed:false,skipped:[]};
    },
    log() {},
  });
  assert.deepEqual(calls,[[0,true]]);
  t.mock.timers.tick(30_000);
  assert.deepEqual(calls.at(-1),[30_000,false]);
  for (let i=2;i<=600;i++) t.mock.timers.tick(30_000);
  assert.equal(calls.length,601);
  assert.deepEqual(calls.filter(([,publish])=>publish).map(([time])=>time),
    Array.from({length:31},(_,i)=>i*600_000));
  t.mock.timers.tick(60_000);
  stop();
  assert.equal(calls.length,601);
});

test('stopping an active watcher flushes the latest working copy exactly once',t=>{
  t.mock.timers.enable({apis:['Date','setInterval']});
  const {root,write,git}=fixture(t);
  const stop=watch({save:(_,options)=>checkpoint(root,options),log() {}});
  write('README.md','first interval');
  t.mock.timers.tick(30_000);
  assert.equal(git('show','refs/lantern-road-v4/last:README.md'),'first interval');
  assert.equal(git('show','origin/'+recovery+':README.md'),'baseline');
  write('README.md','last edits before closing');
  stop();
  write('README.md','outside the session');
  t.mock.timers.tick(600_000);
  stop();
  assert.equal(git('show','origin/'+recovery+':README.md'),'last edits before closing');
  assert.equal(git('rev-parse','origin/'+recovery),git('rev-parse','refs/lantern-road-v4/last'));
});

test('network time is included in each ten-minute backup interval',t=>{
  t.mock.timers.enable({apis:['Date','setInterval'],now:0});
  const synced=[];
  const stop=watch({
    save(_, {publish}) {
      if (publish) {
        synced.push(Date.now());
        t.mock.timers.setTime(Date.now()+2_000);
      }
      return {changed:false,skipped:[]};
    },
    log() {},
  });
  for (let i=1;i<=40;i++) t.mock.timers.tick(i*30_000-Date.now());
  assert.deepEqual(synced,[0,600_000,1_200_000]);
  stop();
});
