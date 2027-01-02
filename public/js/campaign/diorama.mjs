import { skyColors } from './provinces.mjs';
import { reedwakePreview } from '../../shared/reedwake.mjs';
import { newMoments, mooring } from './moments.mjs';
import { viewCamera } from './view-camera.mjs';
import { sculpt } from './sculpt.mjs';
import { createCast } from './cast.mjs';
import { woodcuts } from './woodcuts.mjs';
import { createLanding } from './landing.mjs';
import { guide } from './guide.mjs';
import { terrainCache } from './terrain-cache.mjs';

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
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
const signature=game=>game.episode.id+'|'+game.map.rows.join('/')+'|'+game.contentRevision;
const getGame=(game,options)=>game || reedwakePreview(options.roster,options.memberId);
const playing=options=>!options.stage || options.stage==='play';
let serial=0;

export function dioramaMap(initialGame, initialOptions={}) {
  let options={...initialOptions}, game=getGame(initialGame,options);
  let disposed=false, readyState=false, error=null, frame=null, renderCount=0;
  let software=false, lowPower=false, emulated=false, renderer, T, rig, stage, SvgObject, lastRenderedVersion=null;
  let lastFrame=0, elapsed=0, w=640, h=480, suspended=false, quality=1, frameCost=0, measured=0;
  const id=++serial;
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const viewport=document.createElement('div');
  viewport.className='map-scroll diorama-viewport';
  viewport.style.cssText='position:relative;overflow:hidden;min-height:180px;touch-action:none;';
  const canvas=document.createElement('div');
  canvas.className='tactical-canvas diorama-canvas';canvas.tabIndex=0;
  canvas.dataset.focus='tactical-map';canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',options.t?.('mapLabel')||'Interactive 3D adventure map');
  canvas.style.cssText='display:block;position:relative;width:100%;height:100%;touch-action:none;image-rendering:auto;';
  const status=document.createElement('span');
  status.setAttribute('role','status');
  viewport.append(canvas,status);
  let cursor=options.selection||game.me?.position||{x:1,y:1}, targetId=options.targetId;
  const version=()=>options.version??game.version??null;
  function note() {
    const zh=options.locale==='zh-CN';
    const compact=w<580;
    status.className=software && !error?'diorama-mode-note':'diorama-status';
    status.style.cssText='position:absolute;z-index:4;pointer-events:none;color:#fff2d3;background:#13222bea;padding:6px 10px;border-radius:5px;font:12px system-ui;'+
      (software&&!error?(compact?'top:17%;left:6px;padding:4px 7px;':'top:13%;right:12px;'):'inset:45% auto auto 50%;transform:translateX(-50%);');
    status.hidden=!!(readyState&&!software&&!error);
    status.textContent=error?(zh?'无法启动 3D，正在切换画风…':'3D unavailable. Switching view…'):
      software?(compact?(zh?'软件3D':'Software 3D'):(zh?'软件3D · 简化光照':'Software 3D · simplified lighting')):
      (zh?'正在点亮灯火…':'Lighting the lanterns…');
  }
  note();
  const diagnostics=()=>({
    id, ready:readyState,renderer:software?'svg-three':'webgl-three',error,renderCount,lastRenderedVersion,
    snapshotVersion:version(),episodeId:game.episode.id,phase:game.phase,stage:options.stage||'play',
    turnActorId:game.turn?.actorId||null, webglVersion:renderer?.getContext?.()?.getParameter?.(T?renderer.getContext().VERSION:0)||null,
    camera:rig?.state(), quality, lowPower, drawCalls:renderer?.info?.render?.calls, triangles:renderer?.info?.render?.triangles,
    cache:stage?.cache?.diagnostics(),
    province:stage?.landing.province?.diagnostics(), landmarks:stage?.landing.landmarks?.diagnostics(),
    actors:stage?.cast.positions()||[], crossing:stage?.landing.diagnostics(), models:stage?.cast.diagnostics(),
  });
  function describe(p) {
    const item=[...game.actors,...game.npcs,...game.interactables].find(a=>a.position?.x===p.x&&a.position?.y===p.y);
    if(item?.hp!=null)return options.t?.('targetAt',{name:textFor(item.name,options.locale),hp:item.hp,maxHp:item.maxHp})||textFor(item.name,options.locale);
    return item?textFor(item.name,options.locale):options.t?.('tile',p)||p.x+', '+p.y;
  }
  function invalidate() {
    if(!disposed && renderer && stage && !suspended && frame===null && !document.hidden)frame=requestAnimationFrame(draw);
  }
  function select(p,id) {
    if(!valid(p)||p.x<0||p.y<0||p.x>=game.map.width||p.y>=game.map.height)return;
    cursor={...p};if(id!==undefined)targetId=id;
    stage?.guide.sync(game,options,cursor,targetId);invalidate();
  }
  function construct() {
    const kit=sculpt(T,software,lowPower), scene=new T.Scene(), targets=[], animations=[];
    const low=woodcuts(kit,animations,targets,SvgObject);
    if (software && low.halo) kit.halo=low.halo;
    const lights=skyColors(game.episode.id);
    const sun=new T.DirectionalLight(lights.sun,software?.88:1.72);
    const middle=game.map.width/2, front=game.map.height/2;
    sun.position.set(middle+7.4,13,front-10.81);
    sun.target.position.set(middle,0,front);
    if (!software) {
      scene.fog=new T.Fog(lights.mist,16,42);
      sun.castShadow=true;
      const size=lowPower?512:1024;
      sun.shadow.mapSize.set(size,size);
      Object.assign(sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:.2,far:49});
      sun.shadow.normalBias=.021;sun.shadow.bias=-.0003;
      sun.shadow.camera.updateProjectionMatrix();
      scene.add(new T.HemisphereLight(lights.sky,lights.bounce,1.09));
      const fill=new T.DirectionalLight(lights.fill,.92);fill.position.set(-5,7,8);scene.add(fill);
    } else {
      scene.background=new T.Color(lights.background);
      scene.add(new T.AmbientLight('#dae2ff',.85));
    }
    scene.add(sun,sun.target);
    const landing=createLanding(kit,scene,game,low,animations,targets);
    const cast=createCast(kit,kit.group(scene),low,invalidate);
    const overlay=guide(kit,scene,canvas,rig.project,dioramaReachable);
    const cache=!software && emulated ? terrainCache(T,renderer,landing.scenery,scene,sun) : null;
    return {
      scene,cast,landing,guide:overlay,targets,animations,low,cache,
      dispose() {
        cache?.dispose();cast.dispose();overlay.dispose();kit.dispose();sun.shadow.dispose();
        scene.clear();
      },
    };
  }
  function sync(previous,reset) {
    const still=motion?.matches;
    const {events,arrival}=reset?{events:[],arrival:false}:newMoments(previous,game);
    if(arrival && !options.overview && options.stage==='play' && game.phase==='exploration'){
      const landing=mooring(game.map.rows,true);
      if(landing)rig.center({x:landing.x+Math.min(2.6,w/520),y:landing.y-Math.min(2.4,h/375)});
    }
    stage.landing.sync(game,reset || still || (game.episode.id==='crossing-light' && !arrival && !stage.landing.diagnostics().ferry && game.objectives?.every(o=>o.complete)));
    stage.cast.sync(game,options,events,reset,still);
    stage.guide.sync(game,options,cursor,targetId);
    if(!software)renderer.shadowMap.needsUpdate=true;
  }
  function size() {
    if(!renderer || disposed)return;
    const rect=viewport.getBoundingClientRect();
    w=Math.max(1,Math.round(rect.width || w));h=Math.max(1,Math.round(rect.height || h));
    if (software) note();
    const pixels=lowPower?(motion?.matches?1152000:480000):2100000;
    renderer.setPixelRatio?.(Math.max(.45,Math.min(devicePixelRatio||1,1.65,Math.sqrt(pixels/(w*h)))*quality));
    renderer.setSize(w,h,false);
    rig?.resize(w,h);invalidate();
  }
  function draw(now) {
    frame=null;
    if(disposed||!renderer||suspended||document.hidden)return;
    const still=!!motion?.matches;
    const interval=lastFrame ? now-lastFrame : 0;
    if(!still && interval>0 && interval<(software?182:quality<1?31:14)) { invalidate();return; }
    const dt=Math.min(.5,Math.max(.001,interval/1000));
    if(!still)elapsed+=dt;
    lastFrame=now;
    try {
      const {cast,animations,landing,scene}=stage;
      cast.tick(dt,still);
      const heads=cast.heads();
      landing.tick(rig.active,elapsed,dt,still,heads,!playing(options));
      if(!still)for(const {kind,node,base} of animations) {
        if(kind==='flame')node.scale.y=base*(1+Math.sin(elapsed*14)*.08);
        else if(kind==='float')node.position.y=Math.sin(elapsed*2)*.06;
      }
      stage.guide.tick(heads,rig.overview);
      if(!software && heads.length && (still || renderCount%(lowPower?12:3)===0))renderer.shadowMap.needsUpdate=true;
      if (scene.fog) {
        scene.fog.near=playing(options)?16:6.8;
        scene.fog.far=playing(options)?42:29;
      }
      if (stage.cache) stage.cache.draw(rig.active,landing.visibility());
      else renderer.render(scene,rig.active);
      if (software) stage.low.afterRender?.(renderer.domElement,rig.active,w,h);
      renderCount++;lastRenderedVersion=version();
      if(!readyState){readyState=true;note();}
      if(!software&&!still&&interval>0&&interval<1200&&renderCount>4&&quality===1) {
        frameCost+=interval; measured++;
        if(measured===12) {
          if(frameCost/measured>37){quality=.72;size();}
          measured=0;frameCost=0;
        }
      }
      if(!still)invalidate();
    } catch (cause) { failure(cause); }
  }
  const observer=new ResizeObserver(size);observer.observe(viewport);
  function update(nextGame,changes={}) {
    if(disposed)return;
    const previous=game,wasPlay=playing(options);
    options={...options,...changes};
    game=getGame(nextGame,options);
    if(valid(changes.selection))cursor={...changes.selection};
    if('targetId' in changes)targetId=changes.targetId;
    if(!stage || suspended)return;
    const changed=signature(game)!==signature(previous);
    const transition=playing(options)!==wasPlay;
    if(changed) { stage.dispose();stage=construct(); }
    rig.setup(game,options,changed);
    sync(previous,changed||transition||changes.restoring);
    note();invalidate();
  }
  function releaseRenderer() {
    cancelAnimationFrame(frame);frame=null;
    stage?.dispose();stage=null;
    renderer?.domElement?.removeEventListener('webglcontextlost',lost);
    renderer?.domElement?.remove();
    renderer?.dispose?.();
    if(!suspended)renderer?.forceContextLoss?.();
    renderer=null;
  }
  function lost(e) {
    e?.preventDefault();
    if(suspended||disposed||software)return;
    suspended=true;readyState=false;
    releaseRenderer();
    start(true).catch(failure);
  }
  function failure(cause) {
    if(disposed)return;
    if(!software && renderer) { lost();return; }
    error=String(cause?.message||cause);note();status.setAttribute('role','alert');
    options.onFallback?.();
  }
  async function start(forceSoftware=false) {
    software=forceSoftware;
    T=await import('../../vendor/three/three.module.js');
    if(disposed)return false;
    if(!rig)rig=viewCamera(T,canvas,invalidate,{
      cursor:()=>cursor,select,cell:p=>cellAtWorld(p,game.map.width,game.map.height),
      marker:event=>stage?.guide.pickMarker(event),
      targets:()=>stage?[...stage.cast.targets(),...stage.targets]:[],
    });
    let context;
    const gpu=document.createElement('canvas');
    const attributes={antialias:true,alpha:false,powerPreference:'high-performance'};
    if(!forceSoftware)try{
      context=gpu.getContext('webgl2',attributes);
      const debug=context?.getExtension('WEBGL_debug_renderer_info');
      emulated=!!(debug && /swiftshader|llvmpipe|software rasterizer/i.test(context.getParameter(debug.UNMASKED_RENDERER_WEBGL)));
      lowPower=emulated || (navigator.deviceMemory||8)<=3 || (navigator.hardwareConcurrency||8)<=3;
    }catch{}
    if(context) {
      renderer=new T.WebGLRenderer({canvas:gpu,context,...attributes});
      renderer.outputColorSpace=T.SRGBColorSpace;
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.07;
      renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=lowPower?T.BasicShadowMap:T.PCFShadowMap;
      gpu.addEventListener('webglcontextlost',lost);
    } else {
      software=true;
      const {SVGRenderer,SVGObject}=await import('../../vendor/three/addons/renderers/SVGRenderer.js');
      if(disposed)return false;
      SvgObject=SVGObject;
      renderer=new SVGRenderer();
      renderer.setQuality('low');renderer.setPrecision(2);
    }
    suspended=false;
    renderer.domElement.style.cssText='display:block;width:100%;height:100%;pointer-events:none;image-rendering:auto';
    canvas.append(renderer.domElement);
    size();
    rig.setup(game,options,!forceSoftware);
    stage=construct();
    sync(null,true);note();
    draw(performance.now());
    return !error;
  }
  const onActivity=()=>{lastFrame=0;size();invalidate();};
  motion?.addEventListener('change',onActivity);
  document.addEventListener('visibilitychange',onActivity);
  const ready=start().catch(cause=>{failure(cause);return !error;});
  return {
    canvas,viewport,ready,describe,diagnostics,select,update,updateSelection:(p,id)=>select(p||cursor,id),
    center:p=>rig?.center(p),project:p=>rig?.project(p),rotate:d=>rig?.rotate(d),
    setZoom:z=>rig?.setZoom(z), setOverview:v=>rig?.setOverview(v),
    dispose() {
      if(disposed)return;disposed=true;observer.disconnect();
      motion?.removeEventListener('change',onActivity);
      document.removeEventListener('visibilitychange',onActivity);
      rig?.dispose();releaseRenderer();
    },
  };
}
