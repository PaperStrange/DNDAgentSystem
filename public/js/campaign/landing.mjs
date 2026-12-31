import { buildProvince } from './provinces.mjs';
import { createLandmarks } from './landmarks.mjs';
import { crossingState, mooring } from './moments.mjs';
import { estuary } from './estuary.mjs';
import { landscape } from './landscape.mjs';
import { randomStream } from './sculpt.mjs';

const wood='#945532', dark='#543b35', bark='#684638', copper='#b87136', gold='#e1a557', brass='#bb8647';
const stoneColors=['#786d70','#887a75','#67616b','#968274'];
const panels=['#925d40','#ae764b','#b68051','#98674a'];
const wetWood=['#6d5042','#775041','#8f5f40','#9e7451'];

export function createLanding(kit,scene,game,low,animations,targets) {
  const {THREE:T,software,own,geometry,bright,part,group,box,cone,sphere,cylinder,stone,strut,halo,shadow,batch,pack}=kit;
  const rng=randomStream(92195), choose = list => list[Math.floor(rng()*list.length)];
  const {rows,width,height}=game.map;
  const crossing=game.episode.id==='crossing-light', wide=crossing&&game.contentRevision>=2;
  const root=group(scene), cutaways=[], sparks=[], flames=[], sparksRoot=group(root);
  const river=estuary(kit,root,-.211,game.episode.id);
  const scenery=group(root), props=group(scenery);
  const wick=bright('#ffce66'), candle=bright('#fff1a8'), orange=bright('#ff8124');
  const camp=game.map.camp?.position||game.map.camp, exit=game.map.exit?.position||game.map.exit;
  const lampPoint=new T.Vector3(), skiffPoint=new T.Vector3(), ferryPoint=new T.Vector3();
  const berth = mooring(rows,true), north = mooring(rows);
  let lantern, beam, skiff, ferry, openJar, lockedJar, ferryTime=0, ferryMoving=false, beaconTurn=0;
  let last=null, fireLight=null, lampLight=null, beaconGlow;
  function target(parent,data) {
    parent.userData.cell={...data.position};
    parent.userData.entityId=data.id;
    targets.push(parent);
    return parent;
  }
  function lampshade(parent,x,y,z,size=1) {
    const g=group(parent,x,y,z); g.scale.setScalar(size);
    cylinder(g,wick,0,0,0,.13,.116,.32,6);
    cylinder(g,brass,0,-.176,0,.16,.13,.049,6);
    cone(g,dark,0,.236,0,.214,.15);
    if(!software) {
      sphere(g,brass,0,.32,0,.04);
      for(let k=0;k<6;k++) {
        const a=k*Math.PI/3;
        cylinder(g,dark,Math.sin(a)*.127,0,Math.cos(a)*.127,.013,.014,.36,4);
      }
      halo(g,0,0,.07,2.22,'#ff8b22',.95);
      halo(g,0,0,0,1.02,'#ffda66',.76);
    }
    return g;
  }
  function lightPost(parent,x,z,size=1,flip=1) {
    const g=group(parent,x,0,z); g.scale.set(size,size,size);
    cylinder(g,dark,0,.93,0,.062,.087,2.02);
    box(g,bark,flip*.264,1.93,0,.87,.102,.121);
    strut(g,bark,[0,1.5,0],[flip*.43,1.93,0],.04);
    strut(g,brass,[flip*.61,1.91,0],[flip*.61,1.668,0],.021);
    for(const y of [.18,.23,1.8,1.857]) cylinder(g,brass,0,y,0,.087,.087,.03);
    lampshade(g,flip*.61,1.35,0);
    if(!software) {
      box(g,'#285467',flip*.034,1.26,.091,.36,.607,.022);
      box(g,brass,flip*.034,1.28,.111,.148,.148,.021).rotation.z=.785;
      for(const y of [.996,1.526])box(g,gold,flip*.034,y,.109,.33,.024,.022);
    }
    shadow(g,0,0,.94,.86);
    return g;
  }
  function keg(parent,x,z,size) {
    const g=group(parent,x,0,z); g.scale.setScalar(size);
    cylinder(g,wood,0,.22,0,.31,.264,.44,10);
    cylinder(g,bark,0,.66,0,.254,.31,.44,10);
    for(const y of [.09,.406,.76])cylinder(g,'#494146',0,y,0,y===.406?.325:.292,y===.406?.325:.294,.054,10);
    cylinder(g,'#c3915c',0,.885,0,.252,.25,.024,10);
    shadow(g,0,0,1,1);
  }
  function crate(p,x,y,z,s) {
    box(p,wood,x,y+s*.5,z,s,s,s);
    for(const a of [-1,1]) {
      box(p,bark,x+a*s*.44,y+s*.5,z,s*.11,s*1.02,s*1.04);
      box(p,'#b58250',x,y+s*(.5+.43*a),z+s*.51,s,s*.108,s*.085);
    }
    box(p,brass,x,y+s*.5,z+s*.514,s*.1,s*1.19,s*.035).rotation.z=.74;
  }
  function bridge(x,z,length) {
    const g=group(props,x,0,z);
    const n=length*(software?3:6), plank=length/n;
    for(let i=0;i<n;i++){
      box(g,choose(panels),plank*(i+.5),.009,0,plank*.958,.127,1.037+rng()*.06).rotation.y=(rng()-.5)*.042;
      if(!software) {
        for(const side of [-1,1])box(g,'#52453e',plank*(i+.5),.075,side*.37,.034,.008,.04);
        box(g,choose(wetWood),plank*(i+.39),.075,(rng()-.5)*.5,plank*.053,.006,.21+rng()*.27);
      }
    }
    for(const side of [-1,1]) {
      box(g,dark,length*.5,-.079,.327*side,length+.4,.134,.134);
      const n=Math.max(1,Math.round(length/1.5));
      for(let i=0;i<=n;i++){
        const px=i*length/n;
        cylinder(g,bark,px,.033,.53*side,.057,.083,.88);
        cylinder(g,brass,px,.318,.53*side,.074,.074,.087);
        if(i && !software)for(let j=0;j<4;j++){
          const pos=k=>[px-length/n*(1-k/4),.34-.118*Math.sin(k/4*Math.PI),side*.536];
          strut(g,'#c2a572',pos(j),pos(j+1),.017,.017,5);
        }
      }
    }
  }
  function homestead(x,z,s,angle,hero=false) {
    const h=group(scenery,x,0,z); h.rotation.y=angle;h.scale.setScalar(s);
    const white=hero?'#d5a876':'#a69c99';
    box(h,white,0,.65,0,2.54,1.31,1.51);
    box(h,'#6e6470',0,.12,0,2.66,.24,1.63);
    for(const side of [-1,1]){
      for(const post of [-1,0,1])box(h,dark,post*1.23,.77,side*.773,.09,1.54,.093);
      box(h,hero?'#553f47':'#52495b',0,1.79,.533*side,3.12,.155,1.582).rotation.x=.786*side;
      if(!software && hero)for(let j=0;j<9;j++) {
        const roof=['#724853','#714250','#955948','#854d48','#6a4250'];
        for(let i=0;i<14;i++) {
          const xx=-1.47+i*.221+(j%2)*.087;
          box(h,choose(roof),xx,2.417-j*.13,(.053+j*.13)*side,.215,.069,.249).rotation.x=.77*side;
        }
      }
      if(!software)for(const xx of [-1.52,1.52])box(h,bark,xx,1.802,.546*side,.115,.182,1.72).rotation.x=.785*side;
      const winX=side*.786;
      box(h,dark,winX,.819,.796,.62,.641,.115);
      box(h,wick,winX,.83,.864,.472,.508,.04);
      box(h,bark,winX,.83,.89,.04,.56,.04);
      box(h,bark,winX,.83,.898,.49,.043,.04);
      halo(h,winX,.83,.914,1.79,'#ff962b',.59);
    }
    box(h,dark,0,2.367,0,3.27,.163,.156);
    box(h,bark,0,.613,.795,.66,1.149,.11);
    box(h,wood,0,.603,.87,.505,1.068,.076);
    box(h,'#6c5d61',.87,2.069,-.31,.31,1.14,.34);
    box(h,dark,.87,2.631,-.31,.405,.146,.406);
    if(hero){
      cylinder(h,brass,.164,.58,.932,.046,.04,.056).rotation.x=1.57;
      for(let i=0;i<7;i++)box(h,choose(panels),i*.357-1.066,.035,1.004,.35,.08,.515);
      keg(h,-1,1.12,.748);crate(h,1.29,0,.835,.489);
      shadow(h,0,0,4.65,3.68);
    }
    pack(h);
    if(hero)cutaways.push({node:h,radius:1.74*s,height:2.65*s});
    return h;
  }
  function campTent(x,z) {
    const tent=group(scenery,x,0,z); tent.rotation.y=.24;
    for(const dir of [-1,1]) {
      box(tent,'#e6bb7c',dir*.503,.75,0,.063,1.88,1.936).rotation.z=dir*.603;
      box(tent,'#946452',dir*.512,.749,.972,.082,1.92,.052).rotation.z=dir*.603;
      strut(tent,'#835840',[dir*1.26,0,1.26],[0,1.52,.71],.025);
      for(let k=0;k<3;k++)strut(tent,'#98734c',[dir*1.036,.048,k*.82-.86],[0,1.554,k*.82-.86],.016);
    }
    box(tent,dark,0,1.558,0,.099,.082,2.318);
    cylinder(tent,dark,0,.759,1.045,.045,.073,1.57);
    box(tent,'#543c41',0,.507,-.63,.69,1,.26);
    lampshade(tent,.046,1.118,1.138,.82);keg(tent,-.744,.83,.741);
    crate(tent,.83,0,.871,.538);crate(tent,.977,0,.298,.419);
    shadow(tent,0,0,3,3);
    pack(tent);cutaways.push({node:tent,radius:1.54,height:1.73});
  }
  function makeFire(x,z,brazier=false) {
    const g=group(root,x,0,z);
    const base=brazier?.586:.108;
    shadow(g,0,0,1.68,1.3);
    if(brazier) {
      cylinder(g,'#594849',0,.261,0,.21,.29,.51,10);
      cylinder(g,brass,0,.079,0,.284,.298,.068,10);
      cylinder(g,'#453742',0,.477,0,.374,.164,.246,12);
      cylinder(g,brass,0,.59,0,.389,.395,.045,12);
    } else for(let i=0;i<13;i++){
      const a=i*2*Math.PI/13;
      stone(g,choose(stoneColors),Math.sin(a)*.48,.059,Math.cos(a)*.48,.131,.111+rng()*.061,.142).rotation.y=a;
    }
    for(let i=0;i<5;i++){
      const a=i*1.257;
      strut(g,bark,[Math.sin(a)*.375,base,Math.cos(a)*.375],[-Math.sin(a)*.147,base+.191,-Math.cos(a)*.147],.075);
    }
    sphere(g,orange,0,base+.066,0,.258,[1,.377,1]);
    const heat=group(g,0,base+.056,0);
    if(brazier)heat.scale.setScalar(.73);
    for(let i=0;i<(software?3:12);i++) {
      const a=i*2.4,r=.19*rng(),h=.261+rng()*.547;
      const outer=cone(heat,i%2?orange:wick,Math.sin(a)*r,h*.34,Math.cos(a)*r,.091+rng()*.067,h);
      flames.push({outer,base:h,phase:a});
    }
    cone(heat,candle,0,.177,.144,.168,.53);
    halo(heat,0,.43,.079,3.48,'#ff7a20',1);
    halo(heat,0,.19,.199,1.542,'#ffd432',.97);
    if(!software) {
      const l=new T.PointLight('#ff9b45',brazier?2.3:7.6,brazier?3.47:5.28,1.63);
      l.position.set(0,base+.597,.059);g.add(l);
      if(!brazier)fireLight=l;
      for(let i=0;i<(brazier?11:34);i++) {
        const spark=sphere(sparksRoot,i%3?wick:orange,0,0,0,.006+rng()*.011,[1,1.88,1]);
        sparks.push({spark,x,z,y:base,r:.13+rng()*.45,phase:rng(),speed:.37+rng()*.43});
      }
    }
    return g;
  }
  function oilJar(locked) {
    const g=group(root,locked?4.039:5.103,0,3.791);
    if(locked) {
      crate(g,0,0,0,.57);
      box(g,brass,0,.497,.326,.146,.169,.045);
    }
    const y=locked?.57:0;
    cylinder(g,'#915237',0,y+.187,0,.241,.166,.33,12);
    cylinder(g,copper,0,y+.402,0,.116,.241,.141,12);
    cylinder(g,gold,0,y+.477,0,.138,.138,.061,12);
    if(locked)cylinder(g,bark,0,y+.543,0,.105,.111,.092,8);
    else {cylinder(g,wick,0,y+.49,0,.112,.112,.032);halo(g,0,.5,0,1.4);}
    shadow(g,0,0,.91,.86);
    return g;
  }
  function makeBeacon(item) {
    const mount=target(group(root,item.position.x+.5,0,item.position.y+.5),item);
    cylinder(mount,'#605361',0,.15,0,.42,.48,.32,9);
    cylinder(mount,bark,0,.933,0,.182,.304,1.448,9);
    for(const y of [.312,.51,1.485,1.575])cylinder(mount,brass,0,y,0,.308,.31,.068,9);
    const wheel=part(mount,geometry('TorusGeometry',.208,.031,6,16),kit.material(copper),0,.891,.314);
    box(mount,brass,0,.891,.314,.39,.033,.033);
    box(mount,brass,0,.891,.314,.033,.39,.033);
    shadow(mount,0,0,1.89,1.34);
    lantern=group(mount,0,1.978,0);
    cylinder(lantern,dark,0,-.347,0,.536,.438,.131);
    cone(lantern,'#47706d',0,.513,0,.559,.372);
    sphere(lantern,gold,0,.744,0,.085);
    const glass=cylinder(lantern,bright('#887044'),0,0,0,.34,.34,.673,8);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      cylinder(lantern,brass,Math.sin(a)*.37,0,Math.cos(a)*.37,.031,.031,.7);
    }
    cylinder(lantern,bark,0,.339,0,.491,.48,.071);
    cylinder(lantern,brass,0,0,.351,.247,.203,.176,12).rotation.x=Math.PI/2;
    const lens=cylinder(lantern,wick,0,0,.457,.183,.184,.044,12);
    lens.rotation.x=Math.PI/2;
    beaconGlow=group(lantern);
    halo(beaconGlow,0,0,.493,4.71,'#ffc15f',.96);
    if(!software) {
      const mat = own(new T.ShaderMaterial({
        transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide,
        vertexShader:'varying vec2 v; void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying vec2 v; void main(){gl_FragColor=vec4(1.,.726,.318,.123*v.y*v.y);}',
      }));
      beam=part(beaconGlow,geometry('CylinderGeometry',.116,1.328,9.33,20,1,true),mat,0,-.66,5.015);
      beam.rotation.x=-1.428;
      lampLight=new T.PointLight('#ffca67',0,6.25,1.86);lampLight.position.set(0,0,.52);lantern.add(lampLight);
    }
    beaconGlow.userData.glass=glass;
  }
  function boat() {
    const g=group(root);
    // Curved hull formed from six strakes, matching the width of each canal.
    const keel=[[-1.41,.022],[-1.03,.397],[-.52,.493],[.47,.493],[1.05,.378],[1.45,.027]];
    for (let i=1;i<keel.length;i++) {
      const [z1,w1]=keel[i-1], [z2,w2]=keel[i];
      for(const dir of [-1,1]) {
        for (let j=0;j<3;j++) {
          const y=.063+j*.086;
          strut(g,[dark,wood,brass][j],[dir*w1,y+.115*(Math.abs(z1)>1.1),z1],[dir*w2,y+.115*(Math.abs(z2)>1.1),z2],.062);
        }
      }
      box(g,dark,0,.047,(z1+z2)/2,w1+w2,.099,z2-z1);
    }
    for (const z of [-.81,-.235,.512,.967])box(g,'#c08b54',0,.203,z,.836,.092,.198);
    strut(g,bark,[0,.192,1.05],[0,1.21,1.05],.047);
    lampshade(g,0,.862,1.14,.72);
    for(const side of [-1,1]) {
      strut(g,brass,[side*.088,.312,.64],[side*.684,.249,-.963],.023);
      box(g,wood,side*.693,.224,-1.035,.118,.043,.557).rotation.y=-side*.34;
    }
    crate(g,-.072,.197,-.468,.351);
    pack(g);return g;
  }
  const province=crossing?null:buildProvince(kit,scenery,root,game,cutaways);
  const landmarks=crossing?null:createLandmarks(kit,root,game,targets);
  if(crossing) {
    landscape(kit,scenery,game,low,cutaways);
    for(let z=0;z<height;z++) for(let x=0;x<width;x++)if(rows[z][x]==='=' && rows[z][x-1]!=='=') {
      let length=1;while(rows[z][x+length]==='=')length++;
      bridge(x,z+.5,length);
    }
  }
  if(camp)makeFire(camp.x+.5,camp.y+.5);
  if(crossing) {
    for(const item of game.interactables) {
      if(item.id==='p0-ember')target(makeFire(item.position.x+.5,item.position.y+.5,true),item);
      else if(item.id==='p0-lamp')makeBeacon(item);
      else low.prop(root,item.art,item.position,item);
    }
    target(lightPost(root,exit.x+.421,exit.y+.493,1.15,-1),{id:'exit',position:exit});
    if(!software) {
      campTent(4.43,5.75);
      homestead(7.24,2.81,.99,-.19,true);
      homestead(15.06,9.11,.76,-.19,true);
      for(const [x,z,s,angle] of [[-1.3,4.32,1.3,1.4],[1.8,-2.4,1.5,0],[5.3,-2,1.28,.2],[17.4,-2,1.61,-.67],[21,-2.9,1.8,-.68],[23,3.9,1.52,-1.61],[23.6,8.5,1.59,-1.5]])homestead(x,z,s,angle);
      lightPost(props,.58,10.64,1.19,1);
      lightPost(props,8.17,9.06,1.12,1);
      lightPost(props,12.04,4.67,1.02,1);
      lightPost(props,13.41,10.29,1.17,-1);
      lightPost(props,5.8,3.28,.97,-1);
      for(const [x,z,s] of [[1,9.71,.9],[7.76,8.52,.81],[13.68,10.89,.8],[14.02,10.85,.68]])keg(props,x,z,s);
      crate(props,7.816,0,8.037,.458);
      crate(props,6.388,0,3.29,.51);
      for (const [x,z] of [[7.87,8.8],[12.32,4.59],[13.43,10.49],[1.42,10.9]]) {
        halo(props,x,.219,z,2.74,'#ff941f',.39);
      }
    }
    skiff=boat();
    skiff.scale.set(wide?.912:.59,1,wide?.8:.61);
    skiff.position.set(north.x+.5,-.19,north.y+1.5);
    ferry=boat();
    ferry.scale.set(wide?1.22:.59,.95,wide?.69:.6);
    ferry.rotation.y=Math.PI;
    const canopy=group(ferry);
    for(const side of [-1,1])for(const z of [-.77,.34])
      cylinder(canopy,brass,side*.31,.53,z,.025,.026,.85,6);
    for(let j=0;j<7;j++) {
      const x=(j-3)*.13;
      box(canopy,j%2?'#36636b':'#487882',x,1.09-x*x*.93,-.23,.143,.047,1.44).rotation.z=-x*1.42;
    }
    box(canopy,brass,0,1.1,-.23,.033,.042,1.54);
    lampshade(canopy,0,.72,-.866,.69);
    pack(canopy);
    openJar=oilJar(false);lockedJar=oilJar(true);
  }
  pack(props);
  const near = new T.Vector3(), far = new T.Vector3();
  function sync(next,instant=false) {
    province?.sync(next);
    landmarks?.sync(next,instant);
    const state=crossingState(next);
    if(skiff) {
      ferryMoving=!!(state.ferry && !last?.ferry && !instant) || (ferryMoving && state.ferry && !instant);
      if(!ferryMoving)ferryTime=state.ferry?1:0;
      openJar.visible=state.charter==='share';
      lockedJar.visible=state.charter==='steward';
      beaconGlow.visible=state.beacon;
      beaconGlow.userData.glass.material=state.beacon?candle:bright('#887044');
      if(lampLight)lampLight.intensity=state.beacon?8.6:0;
      if(instant)beaconTurn=state.beacon?1:0;
    }
    last=state;
  }
  function tick(camera,time,dt,still,heroes,cinematic) {
    const t=still?0:time;
    province?.tick(t);
    landmarks?.tick(t,dt,still);
    if(skiff) {
      if(still || !last.ferry)ferryTime=last.ferry?1:0;
      if(ferryMoving)ferryTime=Math.min(1,ferryTime+dt*.39);
      if(ferryTime===1)ferryMoving=false;
      const progress=ferryTime*ferryTime*(3-2*ferryTime);
      // The small work boat stays tied upstream. A covered ferry enters
      // from the river mouth, stopping just south of the lower bridge.
      ferry.visible=last.ferry;
      ferry.position.set(berth.x+.5,-.187+.014*Math.sin(t*1.8),berth.y+1.025+4.3*(1-progress));
      ferry.rotation.z=.029*Math.sin(t*1.65);
      skiff.rotation.y=wide?.15+.024*Math.sin(t*.66):0;
      skiff.rotation.z=.038*Math.sin(t*1.76);
      skiff.position.y=-.19+.017*Math.sin(t*2.2);
      beaconTurn=still?(last.beacon?1:0):Math.max(0,Math.min(1,beaconTurn+(last.beacon?1:-1)*dt*1.4));
      lantern.rotation.y=1.88-beaconTurn*2.542;
      skiffPoint.set(skiff.position.x,.91,skiff.position.z+.86);
      ferryPoint.set(ferry.position.x,last.ferry?1.36:0,ferry.position.z+.61);
      lampPoint.set(berth.x+.5,last.beacon?1.35:.19,berth.y+.37);
    }
    river.tick(camera,t,lampPoint,skiffPoint,ferryPoint);
    if(fireLight)fireLight.intensity=7.5+.83*Math.sin(t*12.3)+.57*Math.cos(t*16.77);
    for(const {outer,phase,base} of flames) {
      outer.scale.y=base*(1+.19*Math.sin(t*10.6+phase)+.124*Math.cos(t*18.21+phase));
      outer.rotation.z=.225*Math.sin(t*5.3+phase);
    }
    for(const {spark,x,z,y,r,phase,speed} of sparks) {
      const f=(t*speed+phase)%1;
      spark.position.set(x+r*Math.sin(f*4+phase*8)+f*f*.23,y+.318+f*1.68,z+r*Math.cos(f*5+phase*6));
      spark.visible=f<.913;
    }
    for(const o of cutaways) {
      const p=o.node.position;
      if(cinematic) {
        o.node.visible=!(p.z>camp.y+1.2 && p.x>camp.x-3);
        continue;
      }
      const dy=o.height;
      near.copy(p).project(camera);far.copy(p);far.y+=dy;far.project(camera);
      const radius=o.radius*2/(camera.right-camera.left);
      let hide=false;
      for(const actor of heroes) {
        if(actor.down)continue;
        const v=farPoint.set(actor.x,actor.height*.65,actor.z).project(camera);
        if(near.z<v.z && Math.abs(v.x-near.x)<radius && v.y>near.y-.06 && v.y<far.y+.05){hide=true;break;}
      }
      o.node.visible=!hide;
    }
  }
  const farPoint = new T.Vector3();
  const visibility=()=> (last?.beacon?'1':'0') + cutaways.map(({node})=>node.visible?'1':'0').join('');
  return { sync,tick,scenery,visibility,province,landmarks,diagnostics:() => ({...last,ferryProgress:ferryTime,beaconTurn}) };
}
