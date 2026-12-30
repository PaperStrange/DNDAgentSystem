import { crossingState, mooring } from './campaign/moments.mjs';
// Original illustrated tabletop presentation. Geometry, roles, and coordinates
// are unchanged; this is a separate vector/ink renderer, not a pixel-art filter.
const C = Object.freeze({ paper:'#e6dfc9', grain:'#d3c9ac', ink:'#493f33', soft:'#8b8066', green:'#9ba67a', greenDark:'#647756', water:'#a8c1c2', waterLine:'#668d9a', gold:'#c39b57', light:'#fff3cf', rust:'#a86d4d', shadow:'#554c3d33' });
const classes={fighter:'#a86d4d',rogue:'#56878a',cleric:'#bd9c57'};
const npcs=new Set(['keeper','grower','rafter','scholar','mender','warden']);
const ink=(ctx,fill=C.ink,width=1.2)=>{ctx.fillStyle=fill;ctx.strokeStyle=C.ink;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';};
const box=(ctx,fill,x,y,w,h)=>{ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);};
const line=(ctx,points,color=C.ink,width=1.2)=>{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();};
function shape(ctx,points,fill,stroke=C.ink,width=1.2){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}}
function circle(ctx,x,y,r,fill,stroke=C.ink,width=1.2){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}}
function local(ctx,x,y,size,paint){if(![x,y,size].every(Number.isFinite)||size<=0)return;ctx.save();ctx.translate(x,y);ctx.scale(size/32,size/32);ink(ctx);paint();ctx.restore();}

function tree(ctx,fruit=false){
  line(ctx,[[16,15],[16,29]],C.ink,2);line(ctx,[[16,22],[10,16]],C.ink,1.4);
  for(const [x,y,r]of [[11,13,7],[21,13,7],[16,7,7]])circle(ctx,x,y,r,C.green,C.greenDark,1);
  line(ctx,[[9,11],[12,7]],'#d7dfbd',1.4);line(ctx,[[20,12],[23,9]],'#d7dfbd',1.4);
  if(fruit)for(const[x,y]of [[10,13],[20,10],[17,4]])circle(ctx,x,y,1.7,C.rust,null);
}
function lantern(ctx){
  line(ctx,[[13,7],[13,3],[19,3],[19,7]],C.ink,1.4);
  shape(ctx,[[11,8],[21,8],[23,25],[9,25]],C.gold);
  shape(ctx,[[13,11],[19,11],[20,22],[12,22]],C.light,null);
  line(ctx,[[8,26],[24,26]],C.ink,1.7);line(ctx,[[10,7],[22,7]],C.ink,1.7);
  shape(ctx,[[16,13],[18,18],[16,21],[14,18]],'#e7b357',null);
}
function seed(ctx){
  shape(ctx,[[7,24],[25,24],[22,28],[10,28]],C.gold);
  line(ctx,[[9,24],[7,17]],C.ink,1.5);line(ctx,[[23,24],[25,17]],C.ink,1.5);
  shape(ctx,[[16,11],[21,18],[18,24],[14,24],[11,18]],C.light);
  line(ctx,[[16,15],[16,5]],C.ink,1);line(ctx,[[16,7],[10,3]],C.ink,1);line(ctx,[[16,7],[22,3]],C.ink,1);
}
function fire(ctx){
  for(const[x,y]of [[7,25],[13,28],[20,28],[26,25]])circle(ctx,x,y,2.5,'#b1ac94',C.soft,.8);
  line(ctx,[[8,24],[24,27]],C.ink,3);line(ctx,[[10,27],[23,23]],C.ink,3);
  shape(ctx,[[10,24],[8,18],[14,11],[16,4],[21,12],[24,20],[21,25]],'#c98048');
  shape(ctx,[[14,24],[12,19],[17,12],[20,20],[18,25]],C.light,null);
}

export function drawTabletopTile(ctx,id,x,y,size=32,{episode=''}={}){
  local(ctx,x,y,size,()=>{
    const floor=['floor','grass','wall','water','bridge','tree','rubble','highland'].includes(id);
    if(floor)box(ctx,C.paper,0,0,32,32);
    if(id==='floor'||id==='grass'||id==='highland'){
      line(ctx,[[4,27],[7,26]],C.grain,.7);line(ctx,[[25,8],[28,7]],C.grain,.7);
      if(episode==='rain-clockhouse'){line(ctx,[[0,16],[32,16]],C.grain,.8);line(ctx,[[16,0],[16,16]],C.grain,.8);}
    }else if(id==='water'||id==='bridge'){
      box(ctx,C.water,0,0,32,32);
      for(const yy of [6,17,27])line(ctx,[[3,yy],[8,yy-2],[14,yy],[19,yy-1],[28,yy+1]],C.waterLine,.8);
      if(id==='bridge'){
        shape(ctx,[[0,5],[32,5],[32,27],[0,27]],'#cbb28b',C.ink,1);
        for(let xx=4;xx<32;xx+=6)line(ctx,[[xx,6],[xx,26]],'#8b7557',.8);
        line(ctx,[[0,5],[32,5]],C.ink,1.6);line(ctx,[[0,27],[32,27]],C.ink,1.6);
      }
    }else if(id==='wall'||id==='tree'||id==='orchard'){
      if(id==='orchard'||episode==='walking-orchard'||episode==='crossing-light'||id==='tree')tree(ctx,id==='orchard'||episode==='walking-orchard');
      else if(episode==='sky-seed-vigil'){
        shape(ctx,[[2,28],[7,12],[14,5],[20,14],[28,28]],'#a5ac9e');line(ctx,[[7,12],[12,16],[14,5]],C.soft,.8);
      }else{
        box(ctx,'#a9a998',1,2,30,28);ctx.strokeRect(1,2,30,28);
        for(const yy of [10,20])line(ctx,[[1,yy],[31,yy]],C.soft,.8);
        for(const [xx,yy]of [[12,2],[22,10],[10,20]])line(ctx,[[xx,yy],[xx,yy+8]],C.soft,.8);
      }
    }else if(id==='campfire'||id==='brazier')fire(ctx);
    else if(id==='lantern'||id==='beacon')lantern(ctx);
    else if(id==='seed')seed(ctx);
    else if(id==='waypost'||id==='watermarks'){
      line(ctx,[[16,4],[16,29]],C.ink,3);
      shape(ctx,[[4,6],[24,6],[28,10],[24,14],[4,14]],'#d4bb8f');
      line(ctx,[[9,9],[20,9]],C.soft,.8);line(ctx,[[10,12],[18,12]],C.soft,.8);
    }else if(id==='root-braid'){
      for(let n=0;n<4;n++)line(ctx,[[4+n*6,4],[11+n*3,12],[5+n*6,21],[10+n*4,29]],'#837e54',2);
      line(ctx,[[3,12],[29,12]],C.rust,2);line(ctx,[[3,22],[29,22]],C.rust,2);
    }else if(id==='clock'||id==='valve'){
      circle(ctx,16,16,12,id==='clock'?C.light:C.gold);
      if(id==='clock'){for(let n=0;n<4;n++){const a=n*Math.PI/2;line(ctx,[[16+Math.cos(a)*8,16+Math.sin(a)*8],[16+Math.cos(a)*10,16+Math.sin(a)*10]],C.ink,1);}line(ctx,[[16,9],[16,16],[22,18]],C.ink,1.7);}
      else{for(let n=0;n<4;n++){const a=n*Math.PI/2;line(ctx,[[16,16],[16+Math.cos(a)*11,16+Math.sin(a)*11]],C.ink,2);}circle(ctx,16,16,3,C.light);}
    }else if(id==='night-window'){
      shape(ctx,[[6,29],[6,9],[11,3],[21,3],[26,9],[26,29]],'#72949e');circle(ctx,19,10,3,C.light,null);line(ctx,[[16,4],[16,29]],C.ink,1);line(ctx,[[6,17],[26,17]],C.ink,1);
    }else if(id==='signal-drum'){
      shape(ctx,[[7,8],[25,8],[25,25],[7,25]],C.gold);for(const yy of [8,25]){ctx.beginPath();ctx.ellipse(16,yy,9,3,0,0,Math.PI*2);ctx.fillStyle=C.light;ctx.fill();ctx.stroke();}line(ctx,[[28,4],[28,22]],C.ink,2);
    }else if(id==='stairs'){
      for(let n=0;n<4;n++)shape(ctx,[[5+n*2,8+n*5],[27-n*2,8+n*5],[27-n*2,12+n*5],[5+n*2,12+n*5]],'#c0b79e');
    }else if(id==='crate'||id==='chest'){
      shape(ctx,[[5,8],[27,8],[27,27],[5,27]],'#bd9b71');line(ctx,[[5,14],[27,14]],C.ink,1);line(ctx,[[10,8],[10,27]],C.ink,1);line(ctx,[[22,8],[22,27]],C.ink,1);box(ctx,C.gold,14,13,4,6);
    }else if(id==='ladder'||id==='handholds'){
      line(ctx,[[9,3],[9,29]],C.ink,2);line(ctx,[[23,3],[23,29]],C.ink,2);for(let yy=7;yy<30;yy+=6)line(ctx,[[9,yy],[23,yy]],C.soft,2);
    }else{
      shape(ctx,[[6,27],[16,5],[27,27]],'#c6b896');line(ctx,[[16,5],[16,27]],C.ink,1);
    }
  });
}

function person(ctx,preset,kind){
  const color=classes[preset]||({grower:'#8f9b64',rafter:'#739aa4',scholar:'#a395a7',mender:'#ac8c9b',warden:'#af825c'})[preset]||'#b29b6d';
  shape(ctx,[[7,28],[8,23],[12,20],[20,20],[24,24],[25,28]],color,null);
  circle(ctx,16,15,6,'#d5b28a',null);
  if(preset==='rogue'){
    shape(ctx,[[8,18],[9,10],[16,6],[23,10],[24,19],[20,16],[20,12],[12,12],[12,18]],'#54787c');
    shape(ctx,[[11,17],[21,17],[20,21],[12,21]],'#405e65',null);line(ctx,[[12,14],[14,14]],C.ink,1);line(ctx,[[18,14],[20,14]],C.ink,1);
  }else if(preset==='fighter'){
    shape(ctx,[[9,14],[10,8],[16,6],[22,8],[23,15],[19,13],[13,13]],'#8c9b9e');line(ctx,[[16,7],[16,14]],C.light,1);shape(ctx,[[15,7],[14,3],[18,3],[21,7]],color,null);
    shape(ctx,[[20,20],[27,22],[26,28],[23,30],[19,26]],'#a8b5ae');
    line(ctx,[[12,16],[14,16]],C.ink,.9);line(ctx,[[18,16],[20,16]],C.ink,.9);
  }else if(preset==='cleric'){
    shape(ctx,[[9,19],[9,9],[15,5],[22,8],[23,20],[20,18],[20,11],[12,10],[12,18]],C.light);
    shape(ctx,[[9,24],[12,20],[20,20],[23,24],[23,28],[9,28]],C.light,null);line(ctx,[[16,22],[16,28]],C.gold,2);line(ctx,[[13,24],[19,24]],C.gold,2);
    line(ctx,[[13,15],[14,15]],C.ink,.9);line(ctx,[[18,15],[19,15]],C.ink,.9);line(ctx,[[15,18],[17,18]],C.rust,.7);
  }else{
    shape(ctx,[[10,12],[11,8],[21,8],[23,12]],preset==='scholar'?C.light:C.soft,null);
    if(preset==='grower')shape(ctx,[[6,10],[10,8],[12,5],[20,5],[22,8],[26,10]],'#cbb378');
    if(preset==='rafter')line(ctx,[[5,11],[5,29]],C.ink,2);
    if(preset==='scholar'||preset==='mender')shape(ctx,[[9,23],[16,24],[23,22],[23,28],[16,30],[9,28]],'#d7c69e');
    if(preset==='warden')line(ctx,[[26,8],[26,29]],C.ink,2);
    line(ctx,[[13,15],[14,15]],C.ink,1);line(ctx,[[19,15],[20,15]],C.ink,1);
  }
}
function monster(ctx,preset){
  if(preset==='wickling'){shape(ctx,[[8,27],[11,17],[21,17],[24,27]],C.greenDark);shape(ctx,[[11,18],[10,12],[16,4],[22,13],[20,19]],'#d8944e');shape(ctx,[[14,17],[16,10],[18,17]],C.light,null);}
  else if(preset==='bramble_knot'){circle(ctx,16,17,9,C.greenDark);for(const [x,y]of [[5,9],[25,7],[27,24],[6,26]])line(ctx,[[x,y],[16,17]],'#9d9364',2);circle(ctx,13,16,1.3,C.light,null);circle(ctx,20,16,1.3,C.light,null);}
  else if(preset==='amber_beetle'){for(const yy of [13,19,25])line(ctx,[[5,yy-2],[12,yy],[22,yy],[28,yy-2]],C.ink,1.3);ctx.beginPath();ctx.ellipse(16,19,8,10,0,0,Math.PI*2);ctx.fillStyle=C.gold;ctx.fill();ctx.stroke();line(ctx,[[16,10],[16,28]],C.ink,1);circle(ctx,16,8,4,C.ink);}
  else if(preset==='brass_measure'){circle(ctx,16,14,8,C.gold);line(ctx,[[16,7],[16,15],[20,17]],C.ink,1);line(ctx,[[11,22],[8,28]],C.ink,2);line(ctx,[[21,22],[24,28]],C.ink,2);line(ctx,[[4,16],[9,14]],C.ink,2);line(ctx,[[24,14],[29,16]],C.ink,2);}
  else if(preset==='rain_mote'){for(const[x,y,r]of [[9,15,5],[16,10,7],[23,15,5]])circle(ctx,x,y,r,'#85a7b5',null);for(const[x,y]of [[9,22],[16,25],[24,22]])line(ctx,[[x,y],[x-1,y+5]],C.waterLine,2);}
  else if(preset==='gale_ribbon'){shape(ctx,[[5,6],[25,10],[18,16],[28,19],[8,27],[13,21],[5,17],[18,12]],'#96b7b5');line(ctx,[[6,7],[21,11],[12,17],[23,20],[9,26]],C.light,1);}
  else{shape(ctx,[[12,5],[20,5],[22,27],[10,27]],'#aa9169');line(ctx,[[5,12],[27,12]],C.ink,3);circle(ctx,16,15,5,C.greenDark);circle(ctx,14,14,1,C.light,null);circle(ctx,19,14,1,C.light,null);}
}
export function drawTabletopActor(ctx,{kind='player',preset='fighter',dead=false}={},x,y,size=32){
  local(ctx,x,y,size,()=>{
    ctx.globalAlpha=dead?.45:1;circle(ctx,16,18,14.5,C.shadow,null);circle(ctx,16,16,14,C.light,C.ink,1.5);circle(ctx,16,16,12,'#dfd4b5',kind==='monster'?C.rust:kind==='npc'?C.soft:classes[preset]||C.soft,1.2);
    ctx.save();ctx.beginPath();ctx.arc(16,16,11.5,0,Math.PI*2);ctx.clip();if(kind==='monster')monster(ctx,preset);else person(ctx,preset,kind);ctx.restore();
  });
}
export function drawTabletopPortrait(ctx,preset,x,y,size=128){
  box(ctx,C.paper,x,y,size,size);drawTabletopActor(ctx,{kind:npcs.has(preset)?'npc':'player',preset},x+size*.08,y+size*.08,size*.84);
}

function landmark(ctx,id,x,y,size){
  local(ctx,x,y,size,()=>{
    if(id==='clockhouse'){
      shape(ctx,[[6,28],[6,12],[26,12],[26,28]],'#b4b4a0');shape(ctx,[[3,12],[16,3],[29,12]],'#b89360');circle(ctx,16,17,6,C.light);line(ctx,[[16,13],[16,17],[20,19]],C.ink,1);shape(ctx,[[13,28],[13,24],[19,24],[19,28]],C.gold);
    }else if(id==='vigil'){line(ctx,[[5,28],[5,5],[27,5],[27,28]],C.ink,1.5);shape(ctx,[[6,6],[14,6],[10,12]],'#c5b58b');shape(ctx,[[21,6],[26,6],[26,13]],'#c5b58b');ctx.save();ctx.translate(6,9);ctx.scale(.65,.65);seed(ctx);ctx.restore();}
    else if(id==='orchard'){shape(ctx,[[1,25],[31,25],[28,30],[4,30]],'#b7986a');ctx.save();ctx.translate(2,-2);ctx.scale(.9,.9);tree(ctx,true);ctx.restore();}
    else{shape(ctx,[[3,18],[29,18],[27,25],[5,25]],'#c3a377');line(ctx,[[7,5],[7,21]],C.ink,2);line(ctx,[[25,5],[25,21]],C.ink,2);line(ctx,[[7,8],[25,8]],C.ink,1);shape(ctx,[[8,27],[25,27],[21,31],[12,31]],'#a58560');}
  });
}
export function drawTabletopMapScenery(ctx,{episode,rows=[],tileSize=32,game}={}){
  // Ink shore marks stay within water tiles; terrain remains authoritative.
  for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)if(rows[y][x]==='~'){
    if(rows[y][x-1]!== '~')line(ctx,[[x*tileSize+2,y*tileSize+2],[x*tileSize+1,(y+1)*tileSize-2]],C.waterLine,Math.max(1,tileSize/32));
    if(rows[y][x+1]!== '~')line(ctx,[[(x+1)*tileSize-2,y*tileSize+2],[(x+1)*tileSize-1,(y+1)*tileSize-2]],C.waterLine,Math.max(1,tileSize/32));
  }
  if(episode==='crossing-light')for(const boat of [mooring(rows),crossingState(game).ferry&&mooring(rows,true)]){
    if(!boat)continue;
    local(ctx,boat.x*tileSize,boat.y*tileSize,tileSize,()=>{shape(ctx,[[16,1],[24,12],[24,52],[16,62],[8,52],[8,12]],'#c5a36f');line(ctx,[[16,9],[16,55]],C.ink,1);for(const yy of [19,31,43])line(ctx,[[9,yy],[23,yy]],C.ink,1);if(boat.depth===2)circle(ctx,16,12,5,C.light,C.ink);});
  }
}
export function drawTabletopScene(ctx,width,height,{episode='crossing-light',scene='camp'}={}){
  box(ctx,C.paper,0,0,width,height);ctx.save();const scale=Math.min(width/320,height/160);ctx.translate((width-320*scale)/2,(height-160*scale)/2);ctx.scale(scale,scale);
  // Drawn map margin, route, and chapter landmark replace the atmospheric scene.
  ctx.strokeStyle='#b2a486';ctx.lineWidth=1;ctx.strokeRect(8,8,304,144);
  shape(ctx,[[215,9],[246,9],[234,43],[258,74],[240,108],[250,151],[218,151],[220,113],[233,78],[211,47]],C.water,null);
  line(ctx,[[37,122],[78,99],[111,115],[156,95],[206,104],[271,75]],'#bda77e',12);
  for(const[x,y]of [[30,26],[52,40],[81,21],[284,110],[276,126]])drawTabletopTile(ctx,'tree',x,y,24,{episode});
  const id=episode==='walking-orchard'?'orchard':episode==='rain-clockhouse'?'clockhouse':episode==='sky-seed-vigil'?'vigil':'ferry';
  landmark(ctx,id,209,35,78);
  drawTabletopTile(ctx,'campfire',129,94,32);drawTabletopActor(ctx,{preset:'fighter'},89,77,32);drawTabletopActor(ctx,{preset:'rogue'},110,116,30);drawTabletopActor(ctx,{preset:'cleric'},163,110,30);
  if(scene==='encounter'){drawTabletopActor(ctx,{kind:'monster',preset:episode==='walking-orchard'?'bramble_knot':episode==='rain-clockhouse'?'brass_measure':episode==='sky-seed-vigil'?'gale_ribbon':'wickling'},251,100,30);}
  // Map compass is original, contains no language-dependent labels.
  line(ctx,[[290,19],[290,37]],C.soft,1);line(ctx,[[281,28],[299,28]],C.soft,1);shape(ctx,[[290,17],[287,26],[293,26]],C.ink,null);ctx.restore();
}
