import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../public/vendor/three/three.module.js';
import { getEpisode } from '../../server/campaign/content.mjs';
import { createCast } from '../../public/js/campaign/cast.mjs';
import { sculpt } from '../../public/js/campaign/sculpt.mjs';
import { traveler } from '../../public/js/campaign/travelers.mjs';

function fixture(t,episode,software=false) {
  const chapter=getEpisode(episode);
  const actors=chapter.encounters.flatMap(e=>e.monsters.map((m,i)=>({
    id:e.id+':'+i, kind:'monster', definitionId:m.definitionId, position:m.position, hp:5,
  })));
  const game={map:{rows:chapter.map},actors,npcs:chapter.npcs};
  const root=new T.Group(), kit=sculpt(T,software,true);
  const cast=createCast(kit,root,{},()=>{});
  cast.sync(game,{},[],true,true);
  cast.tick(0,true);
  t.after(()=>{
    cast.dispose();
    assert.equal(root.children.length,0);
    kit.dispose();
  });
  return {root,cast,game};
}

function joints(root) {
  root.updateMatrixWorld(true);
  const result=[];
  root.traverse(o=>{ if(o.isMesh) result.push(o.matrixWorld.toArray()); });
  return result;
}

for (const software of [false,true]) {
  test('later chapter miniatures are individually posed and pickable in '+(software?'SVG':'WebGL'), t=>{
    const designs=new Set();
    for(const chapter of [1,2,3]) {
      const {root,cast,game}=fixture(t,chapter,software);
      const d=cast.diagnostics();
      assert.equal(d.loaded,0);
      assert.deepEqual(d.missing,[]);
      assert.equal(d.travelers.length,game.npcs.length+game.actors.length);
      d.travelers.forEach(a=>designs.add(a.design));
      const targets=cast.targets();
      root.updateMatrixWorld(true);
      const still=targets.map(joints);
      for(const target of targets) {
        const {cell,entityId}=target.userData;
        const actor=[...game.actors,...game.npcs].find(a=>a.id===entityId);
        assert.deepEqual(cell,actor.position);
        const ray=new T.Raycaster(new T.Vector3(cell.x+.5,4,cell.y+.5),new T.Vector3(0,-1,0));
        assert.ok(ray.intersectObject(target,true).length,entityId);
        let draws=0,triangles=0;
        target.traverse(node=>{
          if(!node.isMesh) return;
          const geometry=node.geometry;
          if(software) assert.ok(!node.isInstancedMesh);
          const count=node.isInstancedMesh?node.count:1;
          triangles+=count*(geometry.index?.count??geometry.attributes.position.count)/3;
          draws++;
        });
        assert.ok(triangles>30 && triangles<(software?840:1500),entityId+' triangles '+triangles);
        assert.ok(draws<(software?45:20),entityId+' meshes '+draws);
      }
      cast.tick(.225,false);
      for(const [i,target] of targets.entries()) assert.notDeepEqual(joints(target),still[i],target.userData.entityId);
      cast.tick(1,true);
      assert.deepEqual(targets.map(joints),still);
      cast.tick(1,true);
      assert.deepEqual(targets.map(joints),still);
    }
    assert.equal(designs.size,15);
  });
}

test('committed actions animate only their own figures and defeated foes release their tile', t=>{
  const {cast,game}=fixture(t,1);
  const key=game.actors[0].id, npc=game.npcs[0].id;
  const anim=id=>cast.diagnostics().travelers.find(a=>a.id===id)?.animation;
  const to={x:11,y:3};
  const next=structuredClone(game);
  next.actors[0].position=to;
  cast.sync(next,{},[
    {key:'rules.move',args:{id:key,to,distanceFeet:5}},
    {key:'rules.attack-roll',args:{id:key}},
    {key:'story.choice',args:{targetId:npc,choiceId:'floating-lane'}},
  ],false,false);
  cast.tick(.08,false);
  assert.equal(anim(key),'walk');
  assert.equal(anim(npc),'talk');
  assert.equal(anim(game.actors[1].id),'idle');
  const actor=()=>cast.positions().find(a=>a.id===key);
  assert.deepEqual(actor().renderedPosition,{x:10.5,y:3});
  assert.equal(actor().model,'bramble_knot');
  cast.tick(.1,false);
  assert.equal(anim(key),'strike');
  assert.deepEqual(actor().renderedPosition,to);
  cast.sync(next,{},[{key:'rules.damage',args:{id:key,amount:2}}],false,false);
  cast.tick(.1,false);
  assert.equal(anim(key),'hit');
  const defeated=structuredClone(next);
  defeated.actors[0].dead=true;
  cast.sync(defeated,{},[],false,false);
  cast.tick(.1,false);
  assert.equal(anim(key),'down');
  assert.ok(!cast.targets().some(o=>o.userData.entityId===key));
  cast.tick(.8,false);
  assert.equal(anim(key),undefined);
  cast.sync(game,{},[],true,true); cast.tick(0,true);
  assert.equal(anim(key),'idle');
  assert.deepEqual(actor().renderedPosition,game.actors[0].position);
  cast.sync(defeated,{},[],true,true); cast.tick(0,true);
  assert.equal(anim(key),undefined);
});

test('Reedwake figures and player classes retain their existing model loaders',()=>{
  const kit=sculpt(T,false,true), mount=new T.Group();
  for(const actor of [
    ...getEpisode(0).npcs.map(n=>({...n,kind:'npc'})),
    {kind:'monster',definitionId:'wickling'},
    ...['fighter','cleric','rogue'].map(classId=>({kind:'player',classId})),
  ]) assert.equal(traveler(kit,mount,actor),null);
  assert.equal(mount.children.length,0);
  kit.dispose();
});
