import test from 'node:test';
import assert from 'node:assert/strict';
import { committedSteps, crossingState, mooring, newMoments } from '../../public/js/campaign/moments.mjs';
import { getEpisode } from '../../server/campaign/content.mjs';
import { soundCues, soundPreferences } from '../../public/js/campaign/audio.mjs';
import { reedwakePreview } from '../../public/shared/reedwake.mjs';

const fixture = () => {
  const game = reedwakePreview();
  game.chronicle.push({ id:1, key:'episode.start' });
  game.objectives = ['p0-promise','p0-clear','p0-light','p0-carry'].map(id => ({ id, complete:true }));
  return game;
};
test('both boats occupy water in each map revision and a dry map has no berth', () => {
  for(const revision of [1,2]){
    const rows=getEpisode(0,revision).map;
    const start=mooring(rows), end=mooring(rows,true);
    for(const {x,y,depth} of [start,end]){
      for(let i=0;i<depth;i++)assert.equal(rows[y+i][x],'~');
    }
    assert.ok(start.y+start.depth<end.y);
    if(revision===1)assert.equal(start.x,end.x);
    assert.equal(mooring(rows.map(row=>row.replaceAll('~','.'))),null);
  }
});
test('the ferry requires all four goals, including when the encounter ends last', () => {
  assert.equal(crossingState(reedwakePreview()).ferry, false);
  for (const goal of fixture().objectives) {
    const game = fixture(), old = fixture();
    old.objectives.find(o => o.id === goal.id).complete = false;
    game.chronicle.push({ id:4, key:goal.id === 'p0-clear' ? 'encounter.complete' : 'story.choice' });
    assert.equal(crossingState(old).ferry, false);
    assert.equal(crossingState(game).ferry, true);
    assert.equal(newMoments(old,game).arrival, true);
    assert.equal(soundCues(old,game).filter(c => c.sound === 'arrival').length,1);
    assert.deepEqual(soundCues(null,game),[]);
    assert.deepEqual(soundCues(game,structuredClone(game)),[]);
    assert.deepEqual(soundCues(game,old),[]);
    game.episode.id = 'walking-orchard';
    assert.equal(crossingState(game).ferry, false);
  }
});
test('animation consumes only complete committed steps for the right hero', () => {
  const rows = ['#.~~','...=','....'];
  const p = (x,y) => ({x,y});
  const step = (to,id='a') => ({key:'rules.move',args:{id,to,distanceFeet:5}});
  const route = [step(p(1,1)), step(p(0,0),'b'), step(p(2,1)), step(p(3,1))];
  const path = (events,end=p(3,1)) => committedSteps(events,'a',p(1,0),end,rows);
  assert.deepEqual(path(route),[p(1,1),p(2,1),p(3,1)]);
  assert.deepEqual(path(route.slice(1)),[],'a diagonal cannot clip through water');
  assert.deepEqual(path([step(p(2,0))],p(2,0)),[]);
  assert.deepEqual(path([step(undefined)]),[]);
  assert.deepEqual(path(route,p(2,2)),[]);
  const old = fixture(), game = fixture();
  game.map.rows = rows;
  game.chronicle.push(...route.map((event,i) => ({...event,id:2+i})));
  assert.equal(soundCues(old,game).at(-1).sound, 'wood');
});
test('sound preferences start muted, validate and clamp persisted levels', () => {
  assert.equal(soundPreferences().muted,true);
  assert.deepEqual(soundPreferences({muted:'no',music:1.25,effects:-1}), { muted:true, music:1, effects:0 });
  assert.deepEqual(soundPreferences({muted:false,music:NaN,effects:.33}), { muted:false, music:.55, effects:.33 });
});
test('non-public events, updated replies, initial snapshots and resets never play old cues', () => {
  const old = fixture(), game = fixture();
  game.chronicle.push({ id:2, privateTo:'hero', key:'rules.damage', args:{amount:1} });
  assert.deepEqual(soundCues(old,game),[]);
  const next = structuredClone(game);
  next.chronicle.push({ id:3, key:'story.choice', args:{targetId:'p0-lamp'} });
  assert.deepEqual(soundCues(game,next).map(c => c.sound),['lamp']);
  const revised = structuredClone(next);
  revised.chronicle.at(-1).reply = {en:'New line'};
  assert.deepEqual(soundCues(next,revised),[]);
});
