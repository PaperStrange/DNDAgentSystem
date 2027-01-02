// A transparent ribbon outlines the area in reach. Open corners keep terrain
// legible. Symbols distinguish people, story objects and opponents by shape.
const markerHeight = {
  'p0-lamp':2.86,'p1-marking-post':2.13,'p1-memory-tree':2.25,'p2-night-window':1.91,
  'p3-west-light':1.89,'p3-middle-light':1.89,'p3-east-light':1.89,
};
const label = (text,lang) => typeof text === 'string' ? text : text?.[lang] || text?.en;
export function guide(kit,scene,surface,project,reachable) {
  const { THREE:T,software,group,bright,part,geometry,own }=kit;
  const root=group(scene);
  const markers = document.createElement('div');
  markers.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;user-select:none';
  markers.className='scene-markers';
  markers.setAttribute('aria-hidden','true');
  surface.append(markers);
  const labels=[];
  const square = geometry('RingGeometry',.62,.672,4,1,Math.PI/4);
  const ring = geometry('RingGeometry',.428,.48,32);
  const outline = geometry('RingGeometry',.407,.503,32);
  function mesh(geo, tint, alpha) {
    const mat=own(new T.MeshBasicMaterial({color:tint,opacity:alpha,transparent:true,side:T.DoubleSide,
      depthTest:true,depthWrite:false,toneMapped:false, fog:false}));
    const node=part(root,geo,mat,0,0,0);
    node.rotation.x=-Math.PI/2;
    node.renderOrder=11;
    node.castShadow=false;
    return node;
  }
  const cursor=mesh(square,'#fff2b5',.96);
  const focus=mesh(outline,'#1b151c',.94), hero=mesh(ring,'#ffcc59',1);
  focus.renderOrder=12;hero.renderOrder=13;cursor.renderOrder=14;
  const target=mesh(ring,'#fff2d0',.97);
  // Combine the dots and destination into just two ground meshes, including
  // a narrow dark rim so the route also reads on pale stone and lit decks.
  const rim=mesh(own(new T.BufferGeometry()),'#352317',.88);
  const gold=mesh(own(new T.BufferGeometry()),'#ffd064',1);
  rim.renderOrder=10;
  let hasTrail=false;
  function trail(from,path,ground) {
    hasTrail=!!(from && path?.length && game.phase==='exploration');
    if(!hasTrail)return;
    const dark=[],light=[];
    // mesh() turns local XY down onto the XZ plane.
    function stamp(vertices,shape,x,z,y) {
      const points=shape.attributes.position;
      for(const index of shape.index.array)vertices.push(x+.5+points.getX(index),-z-.5+points.getY(index),y);
    }
    const dot=geometry('CircleGeometry',.053,8), shade=geometry('CircleGeometry',.075,8);
    let start=from;
    for(const [i,end] of path.entries()) {
      const dx=end.x-start.x,dz=end.y-start.y;
      const steps=dx && dz ? 4 : 3, last=i===path.length-1;
      for(let j=i===0?2:1;j<=steps;j++) {
        const finish=last && j===steps;
        // Leave a gap before the ring, even for a single orthogonal step.
        const t=last && j===steps-1 ? 1-.42/Math.hypot(dx,dz) : j/steps;
        const x=start.x+dx*t,z=start.y+dz*t,y=ground(t<.5?start:end)+.012;
        stamp(dark,finish?geometry('RingGeometry',.206,.318,24):shade,x,z,y);
        stamp(light,finish?geometry('RingGeometry',.23,.295,24):dot,x,z,y);
      }
      start=end;
    }
    for(const [node,vertices] of [[rim,dark],[gold,light]]) {
      node.geometry.dispose();
      node.geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      node.geometry.computeBoundingSphere();
    }
  }
  const spaces=group(root);
  const floor=own(new T.MeshBasicMaterial({color:'#ffe49c',transparent:true,opacity:.12,toneMapped:false,depthWrite:false,side:T.DoubleSide}));
  const edge=own(new T.MeshBasicMaterial({color:'#ffda7c',transparent:true,opacity:.91,toneMapped:false,depthWrite:false,side:T.DoubleSide}));
  const corners=own(new T.MeshBasicMaterial({color:'#fbeca9',transparent:true,opacity:.45,toneMapped:false,depthWrite:false,side:T.DoubleSide}));
  function tileMesh(mat) {
    const geo=new T.BufferGeometry();
    const node=new T.Mesh(geo,mat);
    node.renderOrder=9;spaces.add(node);
    return geo;
  }
  const mats = [tileMesh(floor),tileMesh(edge),tileMesh(corners)];
  function area(cells,rows) {
    spaces.visible=!!cells.size;
    if (!cells.size) return;
    const a=[],b=[],d=[];
    function quad(out,x,y,z,w,h) {
      out.push(x,y,z,x+w,y,z,x+w,y,z+h,x,y,z,x+w,y,z+h,x,y,z+h);
    }
    for(const key of cells) {
      const [x,z]=key.split(',').map(Number);
      const y=rows[z]?.[x]==='='?.098:.034;
      if(!software)quad(a,x+.043,y,z+.043,.914,.914);
      for(let side=0;side<2;side++) {
        if(!cells.has((x+side*2-1)+','+z))quad(b,x+.014+.95*side,y+.002,z+.01,.023,.984);
        if(!cells.has(x+','+(z+side*2-1)))quad(b,x+.01,y+.002,z+.014+.95*side,.984,.023);
        if(!software)for(let i=0;i<2;i++) {
          quad(d,x+.043+.826*i,y+.003,z+.043+.898*side,.114,.016);
          quad(d,x+.043+.898*i,y+.003,z+.043+.826*side,.016,.114);
        }
      }
    }
    for(const [i,vertices] of [a,b,d].entries()){
      const geo=mats[i];
      geo.dispose();
      geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      geo.computeBoundingSphere();
      spaces.children[i].visible=vertices.length>0;
    }
  }
  let game,opts,shown=true,chosen,main;
  function mark(entity,icon,height,urgent=false,selected=false) {
    const span=document.createElement('span');
    const bg = urgent ? '#581e21' : '#152026', fg = urgent ? '#ffd1a6' : '#ffe09c';
    span.className='scene-marker';
    span.dataset.entity=entity.id;
    span.textContent=icon;
    const title=selected ? label(entity.name,opts.locale) : '';
    if(title)span.textContent+=' '+title;
    span.style.cssText='display:block;position:absolute;top:0;left:0;max-width:184px;border:1px solid '+fg+
      ';color:'+fg+';background:'+bg+';pointer-events:none;box-shadow:0 1px 5px #0c0c16aa;border-radius:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:21px;text-align:center;font:bold 13px/19px system-ui;padding:0 '+(title?'7':'3')+'px;';
    markers.append(span);
    labels.push({span,entity,height});
  }
  function sync(next,options,selection,selectionId) {
    game=next;opts=options;shown=!opts.stage || opts.stage==='play';
    root.visible=shown;
    labels.length=0;markers.replaceChildren();
    if(!shown)return;
    main=game.actors.find(a=>a.memberId===options.memberId) || game.me;
    const turn=game.turn, current=game.actors.find(a=>a.id===turn?.actorId) || main;
    chosen=current?.id;
    const move=game.reaction?.type==='free-movement'&&game.reaction.memberId===opts.memberId ||
      (opts.action||'move')==='move'&&(!turn||turn.memberId===opts.memberId)&&!game.reaction;
    area(move?reachable(game,main):new Set(),game.map.rows);
    const ground=p=>game.map.rows[p.y]?.[p.x]==='='?.106:.042;
    trail(main?.position,options.approachPath,ground);
    const put=(obj,p)=>{
      obj.visible=!!p;
      if(p)obj.position.set(p.x+.5,ground(p),p.y+.5);
    };
    put(focus,current?.position);put(hero,current?.position);put(cursor,selection);
    const exit={id:'exit',name:game.episode.index?{en:'Road marker','zh-CN':'路标'}:{en:'Landing','zh-CN':'渡口'},position:game.map.exit?.position||game.map.exit};
    const finished=game.objectives.length && game.objectives.every(o=>o.complete);
    const entries=[...game.npcs,...game.interactables,exit,...game.actors];
    put(target,entries.find(a=>a.id===selectionId && a.id!==chosen)?.position);
    if(!opts.stage)return;
    for(const item of entries){
      if(item.dead || !item.position)continue;
      const selected=item.id===selectionId;
      if(item.kind==='player') {
        if(item.downed || selected || item.hp<item.maxHp)mark(item,item.hp+'/'+item.maxHp,1.63,item.downed,selected);
      } else if(item.kind==='monster')mark(item,'◆ '+item.hp,1.02,true,selected);
      else if(item===exit) {if(selected || finished)mark(item,'➤',game.episode.index?1.86:2.48,false,selected);}
      else if(!item.resolved || selected) {
        const npc=game.npcs.includes(item);
        mark(item,npc?'…':'✦',npc?1.63:markerHeight[item.id]||1.26,false,selected);
      }
    }
  }
  function tick(heads,overview) {
    if(!shown)return;
    // Camera changes can occur between snapshots, including wheel zoom.
    markers.hidden=overview;
    rim.visible=gold.visible=hasTrail && !overview;
    if(!overview)for(const {span,entity,height} of labels){
      const actor=heads.find(h=>h.id===entity.id);
      const p=project(actor?{x:actor.x-.5,y:actor.z-.5}:entity.position,height);
      span.style.transform='translate('+Math.round(p.x)+'px,'+Math.round(p.y)+'px) translate(-50%,-100%)';
    }
    const actor=heads.find(h=>h.id===chosen);
    if(actor)for(const item of [focus,hero]){item.position.x=actor.x;item.position.z=actor.z;}
  }
  // Labels sit above the models, often over a different ground tile. Keep
  // pointer capture on the canvas and resolve the rendered label on tap.
  function pickMarker(event) {
    if(!shown || markers.hidden)return;
    const {clientX:x,clientY:y}=event;
    const bounds=markers.getBoundingClientRect();
    const padding=event.pointerType==='touch' || event.sourceCapabilities?.firesTouchEvents ? 12 : 0;
    let nearest, distance=Infinity;
    // Later labels paint on top. Any direct hit beats nearby touch padding.
    for(let i=labels.length-1;i>=0;i--) {
      const {span,entity}=labels[i];
      if(!span.style.transform)continue;
      const r=span.getBoundingClientRect();
      if(!r.width || !r.height || r.right<=bounds.left || r.left>=bounds.right ||
        r.bottom<=bounds.top || r.top>=bounds.bottom)continue;
      const d=Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom));
      if(d===0)return entity;
      if(d<=padding && d<distance){ nearest=entity; distance=d; }
    }
    return nearest;
  }
  return { sync,tick,pickMarker,dispose(){markers.remove(); for(const geo of mats)geo.dispose();} };
}
