// Live Three.js diorama. The presentation reads the authoritative snapshot;
// clicking a raised figure resolves to its recorded cell, not the ground behind it.
// Three.js is loaded only when this style is selected (MIT, locally vendored).
export function cellAtWorld(point,width,height){
  const x=Math.floor(point.x),y=Math.floor(point.z);
  return Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&y>=0&&x<width&&y<height?{x,y}:null;
}
export function dioramaReachable(game,actor){
  if(!actor?.position)return new Set();
  const active=creature=>creature&&!creature.dead&&creature.hp>0&&!['incapacitated','unconscious','paralyzed','stunned','petrified'].some(condition=>creature.conditions?.includes(condition));
  const own=game.me?.id===actor.id?game.me:actor;
  if(!active(actor)||['grappled','restrained'].some(condition=>actor.conditions?.includes(condition))||own.turn?.steadyAim)return new Set();
  const rows=game.map?.rows||[],key=p=>p.x+','+p.y;
  const speed=Math.max(0,(own.speed??30)-(own.effects?.some(effect=>effect.id==='slow')?10:0)-5*(own.exhaustion||0));
  const budget=game.reaction?.type==='free-movement'&&game.reaction.memberId===actor.memberId?game.reaction.feet??15:game.phase==='combat'?own.turn?.movementFeet||0:speed;
  if(speed===0)return new Set();
  const walk=p=>rows[p.y]?.[p.x]!==undefined&&!'#~T'.includes(rows[p.y][p.x]);
  const known=new Map([[key(actor.position),0]]),queue=[{...actor.position,cost:0}];
  while(queue.length){queue.sort((a,b)=>a.cost-b.cost);const here=queue.shift();for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    if(!dx&&!dy)continue;const next={x:here.x+dx,y:here.y+dy};
    if(!walk(next)||dx&&dy&&(!walk({x:next.x,y:here.y})||!walk({x:here.x,y:next.y})))continue;
    const occupant=(game.actors||[]).find(other=>other.id!==actor.id&&!other.dead&&!other.departed&&key(other.position)===key(next));
    if(occupant&&occupant.kind!==actor.kind&&active(occupant))continue;
    const difficult=rows[next.y][next.x]==='^'||occupant&&occupant.kind!==actor.kind;
    const cost=here.cost+(difficult?10:5)+(actor.conditions?.includes('prone')?5:0);
    if(cost>budget||cost>=(known.get(key(next))??Infinity))continue;known.set(key(next),cost);queue.push({...next,cost});
  }}
  for(const other of game.actors||[])if(other.id!==actor.id&&!other.dead&&!other.departed)known.delete(key(other.position));
  return new Set(known.keys());
}
const textFor=(value,locale)=>typeof value==='string'?value:value?.[locale]||value?.en||'';
const hash=(x,y)=>((Math.imul(x+19,374761393)^Math.imul(y+7,668265263))>>>0);
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);

export function dioramaMap(initialGame,initialOptions={}){
  let game=initialGame,options={...initialOptions},disposed=false,readyState=false,error=null,frame=null,renderCount=0,lastFrame=0,lastRenderedVersion=null,software=false;
  let THREE,renderer,scene,camera,world,figures,overlays,raycaster,groundPlane,cursor=options.selection||game.actors?.find(a=>a.memberId===options.memberId)?.position||{x:1,y:1};
  let selectedTarget=options.targetId,boardSignature='',width=1,height=1,viewHeight=12,azimuth=Math.PI/4,centerPoint={x:0,y:0},cssWidth=1,cssHeight=1;
  const bodies=new Map(),pickables=[],geometries=new Map(),materials=new Map(),resources=new Set(),animations=[];
  const viewport=document.createElement('div');viewport.className='map-scroll diorama-viewport';viewport.style.cssText='position:relative;overflow:hidden;min-height:240px;touch-action:none;';
  // A stable interaction surface can contain either GPU raster or software SVG.
  // Both project this same live 3D scene and use the same raycaster and camera.
  const canvas=document.createElement('div');canvas.className='tactical-canvas diorama-canvas';canvas.tabIndex=0;canvas.dataset.focus='tactical-map';canvas.setAttribute('role','img');canvas.setAttribute('aria-label',options.t?.('mapLabel')||'Interactive 3D adventure map');canvas.style.cssText='display:block;position:relative;width:100%;height:100%;touch-action:none;image-rendering:auto;';viewport.append(canvas);
  const loading=document.createElement('p');loading.className='diorama-status';loading.textContent=String(options.locale).startsWith('zh')?'正在搭建立体场景…':'Building the diorama…';loading.style.cssText='position:absolute;inset:40% 10% auto;text-align:center;color:#eee;background:#18302c;padding:12px;border-radius:8px;';loading.setAttribute('role','status');viewport.append(loading);
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const state=()=>({ready:readyState,renderer:software?'svg-three':'webgl-three',error,renderCount,lastRenderedVersion,snapshotVersion:options.version??game.version??null,episodeId:game.episode?.id,phase:game.phase,turnActorId:game.turn?.actorId||null,webglVersion:renderer?.getContext?renderer.getContext().getParameter(renderer.getContext().VERSION):null,actors:[...bodies.values()].filter(item=>item.data.kind!=='npc').map(item=>({id:item.data.id,hp:item.data.hp,maxHp:item.data.maxHp,position:{...item.data.position},renderedPosition:{x:item.group.position.x-.5,y:item.group.position.z-.5}}))});
  const describe=point=>{const item=[...(game.actors||[]),...(game.npcs||[]),...(game.interactables||[])].find(a=>a.position?.x===point.x&&a.position?.y===point.y);if(item?.hp!=null)return options.t?.('targetAt',{name:textFor(item.name,options.locale),hp:item.hp,maxHp:item.maxHp})||textFor(item.name,options.locale);return item?textFor(item.name,options.locale):options.t?.('tile',point)||`${point.x}, ${point.y}`;};
  function geometry(type,...args){if(software){if(type==='SphereGeometry'){args[1]=6;args[2]=4;}if(type==='IcosahedronGeometry')args[1]=0;if(type==='CylinderGeometry')args[3]=6;if(type==='ConeGeometry')args[2]=6;if(type==='TorusGeometry'){args[2]=3;args[3]=8;}}const key=type+JSON.stringify(args);if(!geometries.has(key)){const g=new THREE[type](...args);geometries.set(key,g);resources.add(g);}return geometries.get(key);}
  function material(color,extra={}){const key=color+JSON.stringify(extra);if(!materials.has(key)){const m=new THREE.MeshStandardMaterial({color,roughness:.84,flatShading:true,...extra});materials.set(key,m);resources.add(m);}return materials.get(key);}
  function mesh(parent,type,args,color,x,y,z,scale=null,extra={}){const m=new THREE.Mesh(geometry(type,...args),material(color,extra));m.position.set(x,y,z);if(scale)m.scale.set(...scale);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  const box=(p,color,x,y,z,w,h,d,extra)=>mesh(p,'BoxGeometry',[w,h,d],color,x,y,z,null,extra);
  const sphere=(p,color,x,y,z,r,scale)=>mesh(p,'SphereGeometry',[r,10,7],color,x,y,z,scale);
  const cylinder=(p,color,x,y,z,r1,r2,h,segments=8)=>mesh(p,'CylinderGeometry',[r1,r2,h,segments],color,x,y,z);
  const cone=(p,color,x,y,z,r,h)=>mesh(p,'ConeGeometry',[r,h,8],color,x,y,z);
  function tag(group,data){group.userData.cell={...data.position};group.userData.entityId=data.id;group.traverse(item=>{if(item.isMesh)item.userData.pickRoot=group;});pickables.push(group);}
  function tree(parent,x,z,seed,fruit=false){
    const g=new THREE.Group();g.position.set(x+.5,0,z+.5);parent.add(g);
    cylinder(g,'#705339',0,.38,0,.075,.13,.75);
    const leaf=fruit?'#69844c':['#527844','#62864a','#456a42'][seed%3];
    for(const[dx,dy,dz,r]of [[0,.91,0,.43],[-.19,.72,.12,.30],[.18,.76,-.10,.32]])mesh(g,'IcosahedronGeometry',[r,1],leaf,dx,dy,dz,[1,1.1,.9]);
    if(fruit)for(const[dx,dy,dz]of [[-.24,.85,.18],[.22,.78,.15],[0,1.08,.25]])sphere(g,'#dfa94f',dx,dy,dz,.06);
    g.rotation.y=(seed%20)*.14;return g;
  }
  function prop(parent,id,position,data=null){
    const g=new THREE.Group();g.position.set(position.x+.5,0,position.y+.5);parent.add(g);
    if(id==='campfire'||id==='brazier'){
      for(let n=0;n<8;n++){const a=n*Math.PI/4;sphere(g,'#8c9281',Math.cos(a)*.30,.07,Math.sin(a)*.30,.08,[1,.7,1]);}
      for(const angle of [Math.PI/4,-Math.PI/4]){const log=cylinder(g,'#66462e',0,.10,0,.055,.055,.48);log.rotation.z=Math.PI/2;log.rotation.y=angle;}
      const flame=cone(g,'#f4a43f',0,.35,0,.17,.55);flame.material=material('#f4a43f',{emissive:'#e78323',emissiveIntensity:1.5});
      cone(g,'#ffe4a0',.01,.28,.02,.08,.35).material=material('#ffe4a0',{emissive:'#ffcb6c',emissiveIntensity:1.8});
      const light=new THREE.PointLight('#ffba60',2.5,5,2);light.position.set(0,.6,0);g.add(light);animations.push({kind:'flame',node:flame,base:.55});
    }else if(['lantern','beacon','seed'].includes(id)){
      cylinder(g,'#706047',-.15,.55,0,.035,.045,1.1);box(g,'#846b43',0,1.07,0,.36,.055,.055);
      if(id==='seed'){sphere(g,'#f7da78',.15,.6,0,.16,[.7,1.35,.7]);cylinder(g,'#ba985b',.15,.22,0,.23,.28,.12);}
      else{box(g,'#6b573a',.15,.85,0,.25,.34,.24);box(g,'#ffe0a0',.15,.86,.005,.20,.25,.20,{emissive:'#ffcc77',emissiveIntensity:1.1});cone(g,'#94703d',.15,1.07,0,.20,.14);}
      const light=new THREE.PointLight('#ffd68b',1.8,4,2);light.position.set(.15,.9,0);g.add(light);
    }else if(id==='orchard')tree(g,-.5,-.5,3,true);
    else if(id==='root-braid'){for(let n=0;n<3;n++){const r=mesh(g,'TorusGeometry',[.24+n*.025,.035,5,12,Math.PI*1.8],n%2?'#a49a66':'#6f774d',0,.25,0);r.rotation.set(Math.PI/2,n*.9,n*.4);}}
    else if(id==='valve'||id==='clock'||id==='signal-drum'){
      const drum=cylinder(g,'#bda164',0,.33,0,.25,.25,.58);if(id!=='signal-drum'){drum.rotation.x=Math.PI/2;drum.position.y=.45;const dial=cylinder(g,'#e7d8a9',0,.45,.30,.21,.21,.025);dial.rotation.x=Math.PI/2;box(g,'#62543a',0,.49,.32,.025,.15,.02);box(g,'#62543a',.06,.44,.32,.14,.025,.02);}
    }else if(id==='night-window'){
      box(g,'#7e8f89',0,.55,0,.7,1.1,.12);box(g,'#385a75',0,.60,.08,.49,.78,.03);box(g,'#c8b98e',0,.60,.11,.04,.78,.03);box(g,'#c8b98e',0,.60,.11,.49,.04,.03);sphere(g,'#ecdfb0',.14,.8,.12,.055);
    }else if(id==='watermarks'||id==='waypost'){
      cylinder(g,'#8f7951',0,.5,0,.05,.07,1);for(const yy of [.6,.88])box(g,'#c7ac75',.06,yy,0,.58,.13,.07);
    }else if(id==='ladder'||id==='handholds'){
      for(const xx of [-.2,.2])box(g,'#b89560',xx,.55,0,.05,1.1,.05);for(let n=0;n<5;n++)box(g,'#d4b77e',0,.15+n*.2,0,.42,.04,.05);
    }else{
      box(g,'#a58250',0,.22,0,.58,.42,.48);for(const xx of [-.22,.22])box(g,'#d1b07c',xx,.24,.25,.045,.4,.025);box(g,'#5b4933',0,.43,0,.62,.05,.52);
    }
    if(data)tag(g,{...data,position});return g;
  }
  function human(parent,preset,npc=false){
    const g=new THREE.Group();parent.add(g);const coat=npc?({keeper:'#b29968',grower:'#789158',rafter:'#6493a1',scholar:'#9b8aab',mender:'#b88996',warden:'#a87b51'})[preset]||'#99835b':({fighter:'#698b91',rogue:'#36575b',cleric:'#daceaa'})[preset]||'#698b91';
    for(const xx of [-.11,.11]){cylinder(g,'#594b37',xx,.19,0,.065,.075,.35);box(g,'#4c4032',xx,.055,.06,.15,.10,.24);}
    cone(g,coat,0,.49,0,.25,.52);sphere(g,'#d4ad82',0,.90,.025,.16);
    for(const xx of [-.24,.24]){const arm=cylinder(g,coat,xx,.52,0,.065,.075,.35);arm.rotation.z=xx*.9;sphere(g,'#d4ad82',xx,.35,.035,.07);}
    for(const xx of [-.05,.05])sphere(g,'#3a352c',xx,.93,.171,.016);
    if(!npc&&preset==='fighter'){
      sphere(g,'#849e9d',0,1.01,-.015,.18,[1,.65,1]);box(g,'#c49b78',0,1.12,-.02,.055,.20,.19);
      const shield=cylinder(g,'#b5c8b7',-.28,.55,.12,.23,.23,.055);shield.rotation.x=Math.PI/2;box(g,'#e8d698',-.28,.55,.16,.045,.32,.025);
      box(g,'#c5d5ca',.31,.63,.025,.055,.52,.035);box(g,'#d2ae6d',.31,.39,.025,.19,.035,.06);
    }else if(!npc&&preset==='rogue'){
      cone(g,'#314e51',0,1.05,-.03,.22,.31);box(g,'#2c4347',0,.86,.15,.22,.09,.06);
      const bow=mesh(g,'TorusGeometry',[.25,.023,5,16,Math.PI], '#c19d61',.30,.60,0);bow.rotation.z=-Math.PI/2;
      const quiver=cylinder(g,'#725c3f',-.11,.61,-.22,.065,.08,.38);quiver.rotation.z=-.25;
    }else if(!npc&&preset==='cleric'){
      sphere(g,'#e0d5b4',0,1.015,-.035,.20,[1,.65,1]);box(g,'#bb9b57',0,.62,.22,.045,.25,.03);box(g,'#bb9b57',0,.65,.22,.17,.045,.03);
      const shield=cylinder(g,'#d5c599',-.28,.50,.13,.20,.20,.05);shield.rotation.x=Math.PI/2;box(g,'#e9dfbb',-.28,.52,.17,.035,.25,.02);box(g,'#e9dfbb',-.28,.55,.17,.16,.035,.02);
      cylinder(g,'#967945',.30,.59,0,.025,.025,.48);sphere(g,'#c6b275',.30,.86,0,.10);
    }else if(npc){
      sphere(g,preset==='keeper'||preset==='scholar'?'#c5bf9e':'#67523a',0,1.01,-.025,.17,[1,.55,1]);
      if(preset==='grower'){cylinder(g,'#d2b576',0,1.035,0,.28,.28,.035);cone(g,'#b89c66',0,1.12,0,.18,.18);}
      if(preset==='rafter'||preset==='warden')cylinder(g,'#b79b64',.30,.61,0,.025,.035,1.2);
      if(preset==='scholar'||preset==='mender')box(g,'#d6bd83',0,.48,.22,.28,.20,.07);
      if(preset==='keeper')box(g,'#d8c79a',0,.46,.19,.25,.34,.025);
    }
    return g;
  }
  function creature(parent,preset){
    const g=new THREE.Group();parent.add(g);
    if(preset==='wickling'){
      cone(g,'#647d48',0,.32,0,.23,.54);for(const xx of [-.13,.13])cylinder(g,'#53613b',xx,.12,.02,.035,.045,.24);
      const flame=cone(g,'#ffb846',0,.74,0,.13,.42);flame.material=material('#ffc25b',{emissive:'#ec892d',emissiveIntensity:.6});cone(g,'#ffedb1',0,.68,.015,.06,.27);
      for(const xx of [-.08,.08])sphere(g,'#fff1c0',xx,.45,.18,.025);
    }else if(preset==='amber_beetle'){
      sphere(g,'#be8938',0,.30,0,.32,[1,.58,1.15]);sphere(g,'#6a4b2c',0,.28,.32,.14);box(g,'#7e592f',0,.46,0,.022,.025,.55);
      for(const zz of [-.22,0,.22])for(const side of [-1,1]){const leg=cylinder(g,'#70512c',side*.30,.17,zz,.025,.035,.28);leg.rotation.z=side*.9;}
    }else if(preset==='bramble_knot'){
      mesh(g,'IcosahedronGeometry',[.32,1],'#6b7950',0,.43,0,[1,1.1,1]);for(const angle of [-.8,.8,1.5]){const twig=cylinder(g,'#9b8254',0,.47,0,.035,.05,.88);twig.rotation.z=angle;twig.rotation.x=.4;}
      for(const xx of [-.09,.09])sphere(g,'#eddf9a',xx,.49,.29,.03);
    }else if(preset==='rain_mote'){
      for(const[xx,yy,zz,r]of [[0,.74,0,.22],[-.19,.62,0,.18],[.19,.62,0,.18]])sphere(g,'#8dbcca',xx,yy,zz,r);
      for(const[xx,yy]of [[-.16,.30],[.06,.20],[.20,.39]])sphere(g,'#6ba3b9',xx,yy,.02,.05,[.7,1.7,.7]);animations.push({kind:'float',node:g,base:0});
    }else if(preset==='gale_ribbon'){
      for(let n=0;n<3;n++){const ribbon=mesh(g,'TorusGeometry',[.24,.045,6,14,Math.PI*1.45],n%2?'#c0d7c5':'#7ca9b5',0,.25+n*.2,0);ribbon.rotation.set(.3,n*.8,n*.3);}
      animations.push({kind:'float',node:g,base:0});
    }else if(preset==='brass_measure'){
      const body=cylinder(g,'#bf9a50',0,.55,0,.22,.22,.30);body.rotation.x=Math.PI/2;const face=cylinder(g,'#ecd9a3',0,.55,.17,.18,.18,.02);face.rotation.x=Math.PI/2;box(g,'#78613a',0,.60,.19,.025,.14,.02);
      for(const side of [-1,1]){const leg=cylinder(g,'#97834f',side*.15,.20,0,.035,.045,.40);leg.rotation.z=side*.25;box(g,'#c2a56c',side*.31,.55,0,.24,.07,.08);}cylinder(g,'#d4b56f',0,.88,0,.025,.025,.35);
    }else{
      box(g,'#9a7c4e',0,.50,0,.30,.70,.22);box(g,'#c2a46d',0,.75,0,.70,.08,.17);for(const xx of [-.13,.13])box(g,'#7f6844',xx,.14,0,.12,.28,.14);box(g,'#43645a',0,.61,.13,.24,.18,.035);for(const xx of [-.07,.07])sphere(g,'#ebdb9d',xx,.63,.16,.022);
    }
    return g;
  }
  function outline(parent,point,color,active=false){
    const ring=mesh(parent,'RingGeometry',[active?.38:.40,active?.49:.47,4,1],color,point.x+.5,.035,point.y+.5,null,{transparent:true,opacity:active?.95:.7,depthTest:false,depthWrite:false,side:THREE.DoubleSide});ring.rotation.x=-Math.PI/2;ring.rotation.z=Math.PI/4;ring.renderOrder=20;ring.castShadow=false;return ring;
  }
  function batchStaticWorld(){
    // Repeated trees/terrain share draw calls without changing their silhouettes.
    // Raised interactive props and animated objects remain individually pickable.
    if(software)return;world.updateMatrixWorld(true);const buckets=new Map(),animated=new Set(animations.map(effect=>effect.node));
    world.traverse(object=>{if(!object.isMesh||object.isInstancedMesh||animated.has(object))return;const key=object.geometry.uuid+object.material.uuid;const list=buckets.get(key)||[];list.push(object);buckets.set(key,list);});
    for(const list of buckets.values()){if(list.length<3)continue;const first=list[0],batch=new THREE.InstancedMesh(first.geometry,first.material,list.length);batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;list.forEach((object,index)=>{batch.setMatrixAt(index,object.matrixWorld);object.removeFromParent();});world.add(batch);}
  }
  function buildWorld(){
    const rows=game.map?.rows||[];width=game.map?.width||rows[0]?.length||1;height=game.map?.height||rows.length||1;
    if(world)scene.remove(world);world=new THREE.Group();scene.add(world);pickables.length=0;animations.length=0;
    const base=box(world,'#786b4c',width/2,-.49,height/2,width+.18,.68,height+.18);base.renderOrder=-30;
    const episode=game.episode?.id,groundColor=episode==='rain-clockhouse'?'#8d9182':episode==='sky-seed-vigil'?'#8f9a87':'#73864d';
    const land=[];for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(rows[y]?.[x]!=='~')land.push({x,y});
    const tint=new THREE.Color();
    if(software){for(const{x,y}of land){tint.set(groundColor).multiplyScalar(.97+(hash(x,y)%7)/100);box(world,tint.getHex(),x+.5,-.085,y+.5,1,.17,1);}}
    else{const ground=new THREE.InstancedMesh(geometry('BoxGeometry',1,.17,1),material('#ffffff'),land.length);ground.receiveShadow=true;world.add(ground);const dummy=new THREE.Object3D();land.forEach(({x,y},i)=>{dummy.position.set(x+.5,-.085,y+.5);dummy.updateMatrix();ground.setMatrixAt(i,dummy.matrix);tint.set(groundColor).multiplyScalar(.97+(hash(x,y)%7)/100);ground.setColorAt(i,tint);});}
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const cell=rows[y]?.[x],seed=hash(x,y);
      if(cell==='~'){
        box(world,'#4f929a',x+.5,-.075,y+.5,1,.055,1,{roughness:.24,metalness:.13});
        for(let n=0;n<2;n++){const ripple=box(world,'#a8d2c7',x+.35+(n*.25),-.043,y+.23+n*.45,.28,.006,.018,{transparent:true,opacity:.52});animations.push({kind:'ripple',node:ripple,base:ripple.position.x,phase:seed%50});}
      }else if(cell==='='){
        for(let n=0;n<5;n++)box(world,n%2?'#ae8c58':'#bc9b67',x+.1+n*.2,.075,y+.5,.18,.14,.96);
        for(const zz of [.07,.93])box(world,'#755c3b',x+.5,.13,y+zz,1,.08,.055);
      }else if(cell==='#'||cell==='T'){
        if(episode==='rain-clockhouse'){box(world,'#849183',x+.5,.38,y+.5,.96,.76,.96);box(world,'#adb49c',x+.5,.80,y+.5,1.02,.09,1.02);}
        else if(episode==='sky-seed-vigil'){const rock=mesh(world,'DodecahedronGeometry',[.62,0],'#7a8b86',x+.5,.32,y+.5,[.95,.82,.95]);rock.rotation.y=seed%7;}
        else tree(world,x,y,seed,episode==='walking-orchard');
      }else if(cell==='^')for(let n=0;n<3;n++)mesh(world,'DodecahedronGeometry',[.14+n*.03,0],'#a2a488',x+.2+n*.27,.10,y+.3+(n%2)*.3,[1,.6,1]);
    }
    // Raised timber skiff lives exclusively in the real blocked water channel.
    if(episode==='crossing-light'&&[1,2,3].every(y=>rows[y]?.[10]==='~')){
      const hull=new THREE.Shape();[[-.32,-1.0],[-.42,-.75],[-.42,.78],[0,1.28],[.42,.78],[.42,-.75],[0,-1.26]].forEach(([x,z],i)=>i?hull.lineTo(x,z):hull.moveTo(x,z));hull.closePath();
      const geo=new THREE.ExtrudeGeometry(hull,{depth:.16,bevelEnabled:true,bevelSize:.05,bevelThickness:.03,bevelSegments:1,steps:1});resources.add(geo);const boat=new THREE.Mesh(geo,material('#997341'));boat.rotation.x=-Math.PI/2;boat.position.set(10.5,-.035,2.5);boat.castShadow=true;world.add(boat);
      for(const z of [1.8,2.4,3.0])box(world,'#d4b880',10.5,.16,z,.68,.06,.15);
    }
    batchStaticWorld();
    for(const item of game.interactables||[])if(validPoint(item.position))prop(world,item.art||item.kind||'lantern',item.position,item);
    const camp=game.map?.camp?.position||game.map?.camp,exit=game.map?.exit?.position||game.map?.exit;
    if(validPoint(camp))prop(world,'campfire',camp);
    if(validPoint(exit))prop(world,'beacon',exit,{id:'exit',position:exit});
    centerPoint={x:width/2,y:height/2};boardSignature=JSON.stringify([game.episode?.id,rows,(game.interactables||[]).map(a=>[a.id,a.art,a.position])]);
    for(const item of bodies.values())pickables.push(item.group);
  }
  function syncFigures(){
    const data=[...(game.npcs||[]).map(a=>({...a,kind:'npc'})),...(game.actors||[])],keep=new Set();
    for(const actor of data){if(!validPoint(actor.position))continue;keep.add(actor.id);const preset=actor.art||actor.definitionId||actor.presetId||actor.classId||'fighter',kind=actor.kind||'player';let item=bodies.get(actor.id);
      if(!item||item.preset!==preset||item.data.kind!==kind){if(item){figures.remove(item.group);const p=pickables.indexOf(item.group);if(p>=0)pickables.splice(p,1);}const group=new THREE.Group();figures.add(group);const figure=kind==='monster'?creature(group,preset):human(group,preset,kind==='npc');group.position.set(actor.position.x+.5,0,actor.position.y+.5);tag(group,actor);item={group,figure,preset,data:actor,hpBar:null};bodies.set(actor.id,item);
        if(kind!=='npc'){box(group,'#273f37',0,1.27,0,.62,.06,.035,{depthTest:false});item.hpBar=box(group,kind==='monster'?'#f2aa78':'#c9e6a8',0,1.275,.025,.58,.035,.015,{depthTest:false});item.hpBar.renderOrder=30;}
      }
      item.data=actor;item.group.userData.cell={...actor.position};item.target={x:actor.position.x+.5,z:actor.position.y+.5};item.figure.rotation.z=actor.dead?Math.PI/2:0;item.figure.position.y=actor.dead?.10:0;
      if(item.hpBar){const ratio=Math.max(0,Math.min(1,actor.hp/Math.max(1,actor.maxHp)));item.hpBar.scale.x=ratio;item.hpBar.position.x=-(1-ratio)*.29;}
    }
    for(const[id,item]of bodies)if(!keep.has(id)){figures.remove(item.group);const i=pickables.indexOf(item.group);if(i>=0)pickables.splice(i,1);bodies.delete(id);}
    rebuildOverlays();
  }
  function rebuildOverlays(){
    if(!scene)return;if(overlays)scene.remove(overlays);overlays=new THREE.Group();scene.add(overlays);
    const me=(game.actors||[]).find(a=>a.memberId===options.memberId);
    const canMove=game.reaction?.type==='free-movement'&&game.reaction.memberId===options.memberId||(options.action||'move')==='move'&&(!game.turn||game.turn.memberId===options.memberId)&&!game.reaction;
    if(canMove)for(const key of dioramaReachable(game,me)){const[x,y]=key.split(',').map(Number);const tile=box(overlays,'#b6e3d9',x+.5,.022,y+.5,.89,.007,.89,{transparent:true,opacity:.20,depthTest:false,depthWrite:false});tile.renderOrder=10;tile.castShadow=false;}
    for(const actor of game.actors||[])if(game.turn?.actorId===actor.id)outline(overlays,actor.position,'#f6cd6e',true);
    const target=[...(game.actors||[]),...(game.npcs||[]),...(game.interactables||[])].find(a=>a.id===selectedTarget);
    if(target)outline(overlays,target.position,'#fff2bf',true);if(validPoint(cursor))outline(overlays,cursor,'#fff6d5',true);
  }
  function cameraUpdate(){
    if(!camera)return;const span=Math.max(width,height),distance=span*1.7;
    camera.position.set(centerPoint.x+Math.sin(azimuth)*distance,span*1.45,centerPoint.y+Math.cos(azimuth)*distance);camera.lookAt(centerPoint.x,0,centerPoint.y);camera.updateMatrixWorld();
    const aspect=cssWidth/cssHeight;
    if(options.overview){const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);let maxX=0,maxY=0;for(const x of [0,width])for(const z of [0,height])for(const y of [-.8,1.6]){const p=new THREE.Vector3(x-width/2,y,z-height/2);maxX=Math.max(maxX,Math.abs(p.dot(right)));maxY=Math.max(maxY,Math.abs(p.dot(up)));}viewHeight=Math.max(maxY*2.18,maxX*2.18/aspect);}
    else viewHeight=Math.max(4,cssHeight/(options.zoom||48));
    camera.left=-viewHeight*aspect/2;camera.right=viewHeight*aspect/2;camera.top=viewHeight/2;camera.bottom=-viewHeight/2;camera.near=.1;camera.far=span*8+50;camera.updateProjectionMatrix();
  }
  function resize(){if(!renderer||disposed)return;const rect=viewport.getBoundingClientRect();cssWidth=Math.max(240,rect.width||640);cssHeight=Math.max(240,rect.height||480);renderer.setPixelRatio?.(Math.min(globalThis.devicePixelRatio||1,2));renderer.setSize(cssWidth,cssHeight,false);cameraUpdate();invalidate();}
  function draw(time){frame=null;if(disposed||!renderer)return;if(software&&time-lastFrame<120){frame=requestAnimationFrame(draw);return;}const dt=Math.min(software?.2:.05,Math.max(.001,(time-lastFrame)/1000));lastFrame=time;let moving=false;
    for(const item of bodies.values()){const blend=motion?.matches?1:1-Math.exp(-dt*18);item.group.position.x+=(item.target.x-item.group.position.x)*blend;item.group.position.z+=(item.target.z-item.group.position.z)*blend;const distance=Math.abs(item.target.x-item.group.position.x)+Math.abs(item.target.z-item.group.position.z);if(distance<.003)item.group.position.set(item.target.x,0,item.target.z);else moving=true;if(!item.data.dead)item.figure.position.y=motion?.matches?0:Math.sin(time*.003+(hash(item.data.position.x,item.data.position.y)%10))*.014;}
    if(!motion?.matches)for(const effect of animations){if(effect.kind==='ripple')effect.node.position.x=effect.base+Math.sin(time*.0008+effect.phase)*.06;else if(effect.kind==='flame')effect.node.scale.y=1+Math.sin(time*.014)*.08;else if(effect.kind==='float')effect.node.position.y=Math.sin(time*.002)*.06;}
    renderer.render(scene,camera);renderCount++;lastRenderedVersion=options.version??game.version??null;if(!readyState){readyState=true;loading.remove();}if(!motion?.matches||moving)frame=requestAnimationFrame(draw);
  }
  function invalidate(){if(!disposed&&renderer&&frame==null)frame=requestAnimationFrame(draw);}
  function project(point){if(!camera||!validPoint(point))return null;const p=new THREE.Vector3(point.x+.5,.025,point.y+.5).project(camera);return{x:(p.x+1)*cssWidth/2,y:(1-p.y)*cssHeight/2};}
  function ray(event){if(!camera)return null;const rect=canvas.getBoundingClientRect();raycaster.setFromCamera({x:(event.clientX-rect.left)/rect.width*2-1,y:1-(event.clientY-rect.top)/rect.height*2},camera);return raycaster;}
  function pick(event){const r=ray(event);if(!r)return null;const hits=r.intersectObjects(pickables,true);for(const hit of hits){let root=hit.object.userData.pickRoot||hit.object;while(root&&!validPoint(root.userData.cell))root=root.parent;if(validPoint(root?.userData.cell))return{...root.userData.cell};}const point=r.ray.intersectPlane(groundPlane,new THREE.Vector3());return point?cellAtWorld(point,width,height):null;}
  const select=point=>{if(!validPoint(point)||point.x<0||point.y<0||point.x>=width||point.y>=height)return;cursor={...point};rebuildOverlays();invalidate();};
  const center=point=>{const actor=(game.actors||[]).find(a=>a.memberId===options.memberId);const p=validPoint(point)?point:actor?.position||cursor;centerPoint={x:p.x+.5,y:p.y+.5};if(options.overview)centerPoint={x:width/2,y:height/2};cameraUpdate();invalidate();};
  let pointer=null,dragged=false;
  const down=event=>{if(!camera)return;pointer={x:event.clientX,y:event.clientY,center:{...centerPoint},azimuth};dragged=false;canvas.setPointerCapture?.(event.pointerId);};
  const move=event=>{if(!pointer||!camera)return;const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;if(Math.abs(dx)+Math.abs(dy)>7){dragged=true;const scale=viewHeight/cssHeight;if(event.shiftKey){azimuth=pointer.azimuth-dx*.006;}else{const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);centerPoint={x:pointer.center.x-dx*scale*right.x+dy*scale*up.x,y:pointer.center.y-dx*scale*right.z+dy*scale*up.z};}cameraUpdate();invalidate();options.onScroll?.({left:centerPoint.x,top:centerPoint.y,diorama:true,azimuth});}};
  const up=()=>{pointer=null;};
  const click=event=>{if(dragged)return;const point=pick(event);if(point){select(point);options.onSelection?.(point);options.onTile?.(point);}};
  const keydown=event=>{if(event.altKey||event.ctrlKey||event.metaKey)return;const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];if(delta){event.preventDefault();const point={x:Math.max(0,Math.min(width-1,cursor.x+delta[0])),y:Math.max(0,Math.min(height-1,cursor.y+delta[1]))};select(point);options.onSelection?.(point);if(!options.overview)center(point);}else if(event.key==='Enter'&&!event.repeat){event.preventDefault();options.onTile?.({...cursor});}else if(event.key.toLowerCase()==='q'||event.key.toLowerCase()==='e'){event.preventDefault();azimuth+=(event.key.toLowerCase()==='q'?-1:1)*Math.PI/12;cameraUpdate();invalidate();}};
  const wheel=event=>{event.preventDefault();options.zoom=Math.max(24,Math.min(112,(options.zoom||48)*(event.deltaY>0?.92:1.08)));options.overview=false;cameraUpdate();invalidate();};
  for(const[type,handler]of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['click',click],['keydown',keydown]])canvas.addEventListener(type,handler);
  canvas.addEventListener('wheel',wheel,{passive:false});motion?.addEventListener('change',invalidate);
  const observer=new ResizeObserver(resize);observer.observe(viewport);
  function update(nextGame,nextOptions={}){if(disposed)return;const wasOverview=options.overview;game=nextGame;options={...options,...nextOptions};if(nextOptions.selection)cursor={...nextOptions.selection};if('targetId'in nextOptions)selectedTarget=nextOptions.targetId;if(!scene)return;const signature=JSON.stringify([game.episode?.id,game.map?.rows,(game.interactables||[]).map(a=>[a.id,a.art,a.position])]);const changed=signature!==boardSignature;if(changed)buildWorld();syncFigures();if(changed||wasOverview!==options.overview)center();else if('zoom'in nextOptions)cameraUpdate();invalidate();}
  const ready=(async()=>{try{
    THREE=await import('../../vendor/three/three.module.js');if(disposed)return false;
    const gpuCanvas=document.createElement('canvas');let context=null;
    try{context=gpuCanvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});}catch{}
    if(context){renderer=new THREE.WebGLRenderer({canvas:gpuCanvas,context,antialias:true,alpha:false,powerPreference:'high-performance'});renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;}
    else{software=true;const{SVGRenderer}=await import('../../vendor/three/addons/renderers/SVGRenderer.js');if(disposed)return false;renderer=new SVGRenderer();renderer.setQuality('low');renderer.setPrecision(2);const note=document.createElement('span');note.className='diorama-mode-note';note.textContent=String(options.locale).startsWith('zh')?'软件3D · 简化光照':'Software 3D · simplified lighting';note.style.cssText='position:absolute;bottom:8px;left:8px;z-index:4;background:#24382ee8;color:#fff2d3;padding:5px 8px;border-radius:4px;font:11px system-ui;pointer-events:none;';viewport.append(note);}
    renderer.domElement.style.cssText='display:block;width:100%;height:100%;pointer-events:none;image-rendering:auto;';canvas.append(renderer.domElement);
    scene=new THREE.Scene();scene.background=new THREE.Color('#d9e2cf');camera=new THREE.OrthographicCamera();raycaster=new THREE.Raycaster();groundPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
    scene.add(software?new THREE.AmbientLight('#e1ebde',.7):new THREE.HemisphereLight('#edf4dc','#7b684e',2.0));const sun=new THREE.DirectionalLight('#ffe3b0',software?.8:2.8);sun.position.set(-8,24,12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;sun.shadow.camera.left=-32;sun.shadow.camera.right=32;sun.shadow.camera.top=32;sun.shadow.camera.bottom=-32;sun.shadow.camera.far=80;scene.add(sun);sun.target.position.set((game.map?.width||21)/2,0,(game.map?.height||13)/2);scene.add(sun.target);
    const rim=new THREE.DirectionalLight('#b9dce5',software?.25:.6);rim.position.set(20,12,-10);scene.add(rim);
    const stage=box(scene,'#b6c3a8',12,-.90,9,85,.10,85);stage.castShadow=false;stage.renderOrder=-100;if(software){stage.material=new THREE.MeshBasicMaterial({color:'#d9e2cf'});resources.add(stage.material);}figures=new THREE.Group();scene.add(figures);buildWorld();syncFigures();resize();if(!options.overview)center();
    if(options.scroll?.diorama){centerPoint={x:options.scroll.left,y:options.scroll.top};azimuth=options.scroll.azimuth??azimuth;cameraUpdate();}
    draw(performance.now());return true;
  }catch(cause){error=String(cause?.message||cause);loading.setAttribute('role','alert');loading.textContent=String(options.locale).startsWith('zh')?'此设备无法启动实时3D。请选择其他画风。':'Live 3D could not start on this device. Choose another art style.';canvas.setAttribute('aria-hidden','true');return false;}})();
  return{canvas,viewport,ready,center,project,select,describe,diagnostics:state,update,updateSelection(point,targetId){selectedTarget=targetId;select(point||cursor);},dispose(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);observer.disconnect();motion?.removeEventListener('change',invalidate);for(const[type,handler]of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['click',click],['keydown',keydown]])canvas.removeEventListener(type,handler);canvas.removeEventListener('wheel',wheel);for(const resource of resources)resource.dispose();resources.clear();renderer?.dispose?.();renderer?.forceContextLoss?.();renderer?.domElement?.remove();bodies.clear();pickables.length=0;animations.length=0;}};
}
