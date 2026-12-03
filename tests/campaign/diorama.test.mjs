import test from 'node:test';
import assert from 'node:assert/strict';
import { cellAtWorld, dioramaReachable } from '../../public/js/campaign/diorama.mjs';

const reachable=game=>dioramaReachable(game,game.actors[0]);
const player=(position={x:0,y:0},extra={})=>({id:'hero',memberId:'hero',kind:'player',hp:12,position,speed:30,conditions:[],...extra});
const fixture=(rows,hero,actors=[],feet=30)=>({phase:'combat',map:{rows},actors:[hero,...actors],me:{...hero,turn:{movementFeet:feet}}});

test('3D ground picking uses the authoritative x/z cell plane and rejects off-board rays',()=>{
  assert.deepEqual(cellAtWorld({x:2.9999,z:5.0001},21,13),{x:2,y:5});
  assert.deepEqual(cellAtWorld({x:0,z:0},21,13),{x:0,y:0});
  for(const point of [{x:-.001,z:2},{x:21,z:2},{x:3,z:13},{x:NaN,z:0},{x:2,z:Infinity}])assert.equal(cellAtWorld(point,21,13),null);
});

test('movement hints cannot cross solid corners or water and charge rubble twice',()=>{
  const hero=player();
  assert.deepEqual([...reachable(fixture(['.#.','#..','...'],hero))],['0,0']);
  assert.deepEqual([...reachable(fixture(['.~.'],hero))],['0,0']);
  const difficult=reachable(fixture(['.^..'],hero,[],10));
  assert.ok(difficult.has('1,0'));assert.ok(!difficult.has('2,0'));
  assert.ok(reachable(fixture(['.^..'],hero,[],15)).has('2,0'));
});

test('allies cost normal movement, hostile downed figures cost difficult movement, and no occupied endpoint is offered',()=>{
  const hero=player(),ally=player({x:1,y:0},{id:'ally'});
  const before=fixture(['....'],hero,[ally],10),serialized=JSON.stringify(before);
  assert.deepEqual([...reachable(before)].sort(),['0,0','2,0']);
  assert.equal(JSON.stringify(before),serialized,'Presentation cannot mutate the snapshot');
  const foe={...ally,id:'foe',kind:'monster'};
  assert.deepEqual([...reachable(fixture(['....'],hero,[foe]))],['0,0']);
  const downed={...foe,hp:0};
  assert.ok(!reachable(fixture(['....'],hero,[downed],10)).has('2,0'));
  assert.ok(reachable(fixture(['....'],hero,[downed],15)).has('2,0'));
  assert.ok(reachable(fixture(['....'],hero,[{...foe,departed:true}],10)).has('2,0'));
});

test('prone, immobilized and zero-foot reaction movement match their actual budgets',()=>{
  const prone=player(undefined,{conditions:['prone']});
  assert.ok(!reachable(fixture(['....'],prone,[],15)).has('2,0'));
  assert.ok(reachable(fixture(['....'],prone,[],20)).has('2,0'));
  for(const condition of ['grappled','restrained','unconscious','stunned','petrified']){
    const hero=player(undefined,{conditions:[condition]});assert.equal(reachable(fixture(['....'],hero)).size,0,condition);
  }
  const hero=player(),game=fixture(['....'],hero,[],30);game.reaction={type:'free-movement',memberId:'hero',feet:0};
  assert.deepEqual([...reachable(game)],['0,0']);
});

test('exploration hints account for slow and exhaustion without loading WebGL',()=>{
  const hero=player(),game=fixture(['........'],hero);game.phase='exploration';game.me.effects=[{id:'slow'}];game.me.exhaustion=1;
  assert.ok(reachable(game).has('3,0'));assert.ok(!reachable(game).has('4,0'));
});
