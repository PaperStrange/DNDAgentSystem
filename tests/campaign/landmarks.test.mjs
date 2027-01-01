import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getEpisode } from '../../server/campaign/content.mjs';
import { sculpt } from '../../public/js/campaign/sculpt.mjs';
import { createLandmarks, landmarkState } from '../../public/js/campaign/landmarks.mjs';

function scene(index) {
  const chapter = getEpisode(index);
  return {
    episode: { id: chapter.id },
    map: { rows: chapter.map, exit: chapter.exit.position, camp: chapter.camp.position },
    objectives: chapter.objectives.map(({id}) => ({ id, complete: false })),
    interactables: chapter.interactables.map(({id,position,art}) => ({ id,position,art,resolved:false })),
    decisions: {}, chronicle: [],
  };
}

function build(t, game, software) {
  const kit = sculpt(THREE,software), root = new THREE.Group(), targets = [];
  t.after(() => kit.dispose());
  return { root, targets, ...createLandmarks(kit,root,game,targets) };
}

// Compare the actual visible meshes, including the moving sky seed batch.
function pose(root) {
  const parts = [];
  root.updateWorldMatrix(true,true);
  root.traverseVisible(obj => {
    if (!obj.isMesh && !obj.isSprite) return;
    const transform = obj.matrixWorld.toArray();
    assert.ok(transform.every(Number.isFinite));
    parts.push([obj.geometry.type, obj.material.color.getHex(), transform,
      obj.isInstancedMesh ? Array.from(obj.instanceMatrix.array.slice(0,16*obj.count)) : null]);
  });
  return parts;
}

test('multi-step objectives show the actual window, terrace lamps and medical latch separately', () => {
  const clock = scene(2);
  clock.interactables.find(item => item.id === 'p2-night-window').resolved = true;
  assert.equal(landmarkState(clock).windowLit,true);
  assert.equal(landmarkState(clock).exitReady,false);
  const vigil = scene(3);
  for (const site of vigil.interactables) site.resolved = site.id !== 'p3-middle-light';
  assert.deepEqual(landmarkState(vigil).lanterns,['west','east']);
  assert.equal(landmarkState(vigil).chestOpen,false,'reading the label cannot open the chest');
  const args = { targetId:'p3-rescue-cradle',checkId:'release-latch',passed:false };
  vigil.chronicle.push({key:'challenge.complete',args});
  assert.equal(landmarkState(vigil).chestOpen,false);
  args.passed = true;
  assert.equal(landmarkState(vigil).chestOpen,true);
  assert.equal(landmarkState(vigil).seeds,false);
});

const chapters = [
  [1,'orchard-route','seasonal','moorings'],
  [2,'rain-allocation','gardens','cisterns'],
  [3,'road-pattern','many-lights','warm-hearths'],
];
for (const [index,key,first,other] of chapters) {
  test(getEpisode(index).id + ' lights its exit only after every public goal, in any order', () => {
    const game = scene(index);
    assert.equal(landmarkState({...game, objectives:[]}).exitReady,false);
    for (const last of game.objectives) {
      for (const o of game.objectives) o.complete = o !== last;
      assert.equal(landmarkState(game).exitReady,false);
      if (index === 3) assert.equal(landmarkState(game).seeds,false);
      last.complete = true;
      assert.equal(landmarkState(game).exitReady,true);
      if (index === 3) assert.equal(landmarkState(game).seeds,true);
    }
  });
  for (const software of [false,true]) {
    test(getEpisode(index).id + (software ? ' software' : ' WebGL') + ' landmarks reflect real choices and restore a stable pose', t => {
      const game = scene(index), original = structuredClone(game);
      const art = build(t,game,software);
      const {root,targets} = art;
      const before = pose(root);
      const sites = [...game.interactables,{id:'exit',position:game.map.exit}];
      assert.equal(targets.length,sites.length);
      for (const site of sites) {
        const object = targets.find(t => t.userData.entityId === site.id);
        assert.deepEqual(object.userData.cell,site.position);
        const {x,y} = site.position;
        assert.equal(object.position.x,x+.5);
        assert.equal(object.position.z,y+.5);
        // Intersections must map to actual authored cells on both render paths.
        const ray = new THREE.Raycaster(new THREE.Vector3(x+.5,4,y+.5), new THREE.Vector3(0,-1,0));
        assert.ok(ray.intersectObject(object,true).length,site.id);
      }
      const finished = structuredClone(game);
      for (const o of finished.objectives) o.complete = true;
      for (const site of finished.interactables) site.resolved = true;
      finished.decisions[key] = first;
      const after = structuredClone(finished);
      art.sync(finished,false);
      art.tick(.2,.2,false);
      const moving = pose(root);
      assert.notDeepEqual(moving,before);
      art.tick(3,1,true);
      const settled = pose(root);
      assert.notDeepEqual(moving,settled);
      assert.ok(settled.length < 100, 'bounded live props');
      art.tick(13,.07,true);
      assert.deepEqual(pose(root),settled,'reduced motion stays still');
      const restored = build(t,finished,software);
      assert.deepEqual(pose(restored.root),settled);
      assert.deepEqual(art.diagnostics(),restored.diagnostics());
      assert.deepEqual(finished,after);
      const alternative = { ...finished,decisions:{ [key]:other } };
      art.sync(alternative,true);
      assert.notDeepEqual(pose(root),settled,'the choice changes the rendered installation');
      art.sync(game,true);
      assert.deepEqual(pose(root),before,'no stale lights after returning to an earlier save');
      assert.deepEqual(game,original);
    });
  }
}
