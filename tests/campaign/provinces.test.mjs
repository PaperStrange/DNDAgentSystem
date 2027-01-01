import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { getEpisode } from '../../server/campaign/content.mjs';
import { sculpt } from '../../public/js/campaign/sculpt.mjs';
import { groundPlan, buildProvince } from '../../public/js/campaign/provinces.mjs';
import { viewCamera } from '../../public/js/campaign/view-camera.mjs';

function chapter(index) {
  const { id, map:rows, camp, traversals } = getEpisode(index);
  return {
    episode:{id}, map:{rows,width:rows[0].length,height:rows.length,camp:camp.position}, traversals,
    phase:'exploration', objectives:[{id:'p2-release', complete:false}], me:{position:{x:2,y:13}},
  };
}

for(const [index, count, vertical] of [[1,16,6],[2,4,4],[3,16,0]]) {
  const game = chapter(index);
  test(game.episode.id+' has every walkable cell and open bridge junction', () => {
    const {rows}=game.map;
    const cells=groundPlan(game), bridges=cells.filter(c=>c.bridge);
    assert.equal(bridges.length,count);
    assert.equal(bridges.filter(b=>b.vertical).length,vertical);
    const plan=new Map(cells.map(c=>[c.x+','+c.z,c]));
    rows.forEach((row,z)=>[...row].forEach((ch,x)=>{
      const cell=plan.get(x+','+z);
      assert.equal(Boolean(cell && !cell.block),!['#','~','T'].includes(ch),x+','+z);
      if (ch==='~') assert.equal(cell,undefined);
      if (ch==='=') for(const side of [-1,1]) {
        const neighbor=cell.vertical ? rows[z][x+side] : rows[z+side][x];
        assert.equal(cell.rails.includes(side),['#','~'].includes(neighbor),'rails at '+x+','+z);
      }
    }));
    if(index===1)assert.deepEqual(plan.get('11,8').rails,[]);
    for(const {from,to} of game.traversals||[]) {
      assert.equal(plan.get(from.x+','+from.y).block,false);
      assert.equal(plan.get(to.x+','+to.y).block,false);
      for(let x=from.x+1;x<to.x;x++) assert(!plan.has(x+','+from.y)||plan.get(x+','+from.y).block);
    }
  });

  test(game.episode.id+' keeps the software view clear of overlapping backdrop triangles', t => {
    const kit=sculpt(T,true), world=new T.Group(), cutaways=[];
    t.after(()=>kit.dispose());
    const scene=buildProvince(kit,world,world,game,cutaways);
    scene.tick(0);
    assert.equal(scene.diagnostics().bridges,count);
    world.traverse(o=>{
      if(o.geometry?.type==='PlaneGeometry') assert(Math.max(o.scale.x,o.scale.y)<2,'only local ground tiles');
      assert(!o.isInstancedMesh);
    });
  });
}

test('clockhouse rain reverses at the valve and stays still for identical presentation times', t => {
  const game=chapter(2), kit=sculpt(T,false), world=new T.Group(), scenery=new T.Group();
  t.after(()=>kit.dispose());
  const house=buildProvince(kit,scenery,world,game,[]);
  const rain=world.children.find(n=>n.isInstancedMesh);
  const pose=time=>{ house.tick(time); return Array.from(rain.instanceMatrix.array); };
  house.sync(game);
  assert.equal(house.diagnostics().weather,'rising-rain');
  const first=pose(0);
  assert.notDeepEqual(pose(.1),first);
  assert.deepEqual(pose(0),first);
  game.objectives[0].complete=true;
  house.sync(game);
  assert.equal(house.diagnostics().weather,'rain');
  const released=pose(0);
  assert.deepEqual(pose(0),released);
  for(let i=13;i<first.length;i+=16) assert(Math.abs(first[i]+released[i]-2.468)<.0001);
});

test('the opening frames the party above the dock on phone and desktop and preserves goal focus on zoom', () => {
  const game=chapter(1);
  for(const [width,height] of [[360,800],[1440,900],[1024,650]]) {
    const cam=viewCamera(T,new EventTarget(),()=>{},{});
    cam.resize(width,height);
    cam.setup(game,{stage:'play',zoom:72});
    const player=cam.project(game.me.position);
    assert(player.x>40 && player.x<width*.5 && player.y>height*.5 && player.y<height*.74);
    const target={x:14,y:8};
    cam.setOverview(true);cam.setOverview(false);
    cam.center(target);cam.setZoom(104);cam.rotate(Math.PI/6);
    const point=cam.project(target,0);
    assert(Math.abs(point.x-width*.5)<1 && Math.abs(point.y-height*.5)<1);
    cam.dispose();
  }
});
