import test from 'node:test';
import assert from 'node:assert/strict';
import { drawStorybookTile,drawStorybookActor,drawStorybookMapScenery,drawStorybookPortrait,STORYBOOK_ART } from '../../public/js/campaign/storybook.mjs';
import { createCampaignGame,snapshotGame,applyAction } from '../../server/campaign/engine.mjs';

function context(){
 const calls=[],stack=[];let depth=0;
 const ctx={calls,globalAlpha:1,fillStyle:null,strokeStyle:null,save(){stack.push(this.globalAlpha);depth++;},restore(){assert.ok(depth>0);this.globalAlpha=stack.pop();depth--;},get depth(){return depth;}};
 for(const name of ['beginPath','moveTo','lineTo','closePath','fill','stroke','ellipse','rect','clip','fillRect','quadraticCurveTo','bezierCurveTo','translate','scale','rotate'])ctx[name]=(...args)=>{assert.ok(args.every(value=>typeof value!=='number'||Number.isFinite(value)),name+' requires finite geometry');calls.push([name,...args]);};
 for(const name of ['createRadialGradient','createLinearGradient'])ctx[name]=(...args)=>{calls.push([name,...args]);return{addColorStop(...args){calls.push(['colorStop',...args]);}};};
 return ctx;
}
const members=['fighter','rogue','cleric'].map((presetId,i)=>({id:'art-'+i,name:presetId,presetId}));
test('storybook paints live snapshot objects without loading images or changing authoritative coordinates',()=>{
 const game=createCampaignGame({campaignId:'art',members,seed:421}),view=snapshotGame(game,'art-0'),before=JSON.stringify(view),ctx=context();
 drawStorybookMapScenery(ctx,{game:view,rows:view.map.rows,tileSize:48,episode:view.episode.id});
 for(const actor of view.actors)drawStorybookActor(ctx,{kind:actor.kind,preset:actor.classId||actor.definitionId},actor.position.x*48,actor.position.y*48,48);
 for(const actor of view.npcs)drawStorybookActor(ctx,{kind:'npc',preset:actor.art},actor.position.x*48,actor.position.y*48,48);
 assert.equal(JSON.stringify(view),before);assert.equal(ctx.depth,0);assert.ok(ctx.calls.length>1000);assert.equal(STORYBOOK_ART.status,'comparison-prototype');
 const moved=applyAction(game,'art-0',{type:'move',x:3,y:9});assert.ok(moved.ok);const next=snapshotGame(moved.game,'art-0'),figure=context();drawStorybookActor(figure,{preset:next.me.classId},next.me.position.x*48,next.me.position.y*48,48);assert.deepEqual(figure.calls.find(call=>call[0]==='translate'),['translate',144,432]);
});
test('reduced motion fixes time-dependent water and fire geometry; figures and props preserve canvas state',()=>{
 for(const tile of ['water','campfire','brazier']){const a=context(),b=context();drawStorybookTile(a,tile,48,96,48,{time:0,reducedMotion:true});drawStorybookTile(b,tile,48,96,48,{time:9000,reducedMotion:true});assert.deepEqual(a.calls,b.calls);assert.equal(a.depth,0);}
 const c=context();for(const preset of ['fighter','rogue','cleric','keeper','grower','rafter','scholar','mender','warden','__proto__']){drawStorybookActor(c,{preset,dead:true},0,0,64);drawStorybookPortrait(c,preset,0,0,128);}
 for(const preset of ['wickling','bramble_knot','amber_beetle','brass_measure','rain_mote','gale_ribbon','spindle_sentinel'])drawStorybookActor(c,{kind:'monster',preset},0,0,64);
 for(const id of ['wall','floor','bridge','root-braid','seed','watermarks','lantern','beacon','signal-drum','valve','night-window','ladder','handholds','tent'])drawStorybookTile(c,id,0,0,48);
 assert.equal(c.depth,0);assert.equal(c.globalAlpha,1);
});
