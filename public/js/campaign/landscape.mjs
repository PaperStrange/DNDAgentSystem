import { randomStream } from './sculpt.mjs';

// A worn road meanders between the authored destinations. Walking and range
// are determined entirely by the snapshot, including the original canal map.
const trails = [
  [1.3,10.8,5.6,10.5,1.18],[4.6,10.3,4.5,8.4,1.12],[5.5,10.5,9.5,9.5,.85],
  [4.5,8.5,7.1,6.8,.69],[7.1,6.8,7.8,5.45,.86],[7.8,5.45,4.6,3.6,.78],
  [1.5,7.2,1.5,4.7,.57],[1.4,4.5,4.5,3.5,.67],[1.5,7.2,3.4,9.4,.69],
  [7.8,5.5,13.7,5.5,.92],[12.3,5.5,15.2,4.8,1.09],[15.1,4.8,18.4,3.5,.77],
  [15.1,4.8,17.7,7.5,1.1],[17.7,7.5,18.5,10.5,.76],[12,9.45,14.4,10.6,.77],
  [14.4,10.6,18.4,10.5,.84],
];
const orchardTrails=[
  [2.48,14,4.17,10.93,1.28],[4.17,10.93,5.4,8.36,.95],[5.4,8.36,7.22,8.5,1.08],
  [5.4,8.36,3.1,5.81,.79],[3.1,5.81,3.22,2.11,.91],[3.1,5.81,7.86,4.39,.71],
  [7.86,4.39,11.62,4.21,.77],[11.42,4.88,11.88,2.44,.83],[11.88,2.44,17.25,2.88,.78],
  [17.25,2.88,17.93,7.89,.84],[17.01,8.57,22.14,6.21,.89],[18.21,8.2,22.3,10.49,1.11],
  [22.21,10.3,22.61,15.28,.74],[11.45,11.77,11.72,13.47,1.01],[11.72,13.47,17.41,13.92,.84],
  [17.41,13.92,21.88,15.36,.86],[11.72,13.47,4.03,11.18,.86],
];
function road(x,z,network=trails) {
  let nearest = 2;
  for (const [a,b,c,d,r] of network) {
    if (x<Math.min(a,c)-1.8 || x>Math.max(a,c)+1.8 || z<Math.min(b,d)-1.8 || z>Math.max(b,d)+1.8) continue;
    const dx=c-a, dz=d-b, u=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    nearest=Math.min(nearest,Math.sqrt((x-a-u*dx)**2+(z-b-u*dz)**2)/r);
  }
  return nearest;
}

const clamp = value => Math.max(0,Math.min(1,value));
const edge = (x,z) => Math.sin(x*6+z*3)*.1 + Math.sin(z*8-x*1.3)*.092 + Math.cos(x*14+z*4)*.038;
function groundTexture(kit, game, border) {
  const { THREE:T,own } = kit;
  const w=game.map.width+border*2,h=game.map.height+border*2, q=32;
  const rng = randomStream(8119);
  const canvas = document.createElement('canvas');
  canvas.width = w*q; canvas.height = h*q;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(canvas.width,canvas.height);
  const orchard = game.episode.id === 'walking-orchard';
  const network = orchard ? orchardTrails : trails;
  const turf = orchard ? [85,118,66] : [80,113,77];
  const sand = [168,128,98];
  const palette = new Float32Array((2+w*5)*(2+h*5));
  for(let i=0;i<palette.length;i++) palette[i]=rng();
  const noise = (x,z,s) => {
    const a=(x+border)*s, b=(z+border)*s, sx=a%1, sz=b%1, stride=2+w*5;
    const i=Math.floor(b)*stride+Math.floor(a);
    return (palette[i]*(1-sx)+palette[i+1]*sx)*(1-sz)+(palette[i+stride]*(1-sx)+palette[i+stride+1]*sx)*sz;
  };
  for (let j=0,i=0;j<h*q;j++) for (let k=0;k<w*q;k++,i+=4) {
    const x=k/q-border, z=j/q-border, patches=noise(x,z,1.37), detail=noise(x,z,4.96);
    const wear = clamp((1.17-road(x,z,network)+edge(x,z)+(detail-.5)*.4)*1.93);
    const offset = (rng()-.5)*13 + (detail-.5)*31 + (patches-.5)*43;
    const rim = .62+.38*clamp(Math.min(x,z,w-border*2-x,h-border*2-z)*.79);
    for(let n=0;n<3;n++) pixels.data[i+n]=((1-wear)*turf[n]+sand[n]*wear+offset)*rim;
    pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  // Small imperfect striations cluster into leaf litter and cobbles.
  ctx.setTransform(q,0,0,q,border*q,border*q);
  for (let i=0;i<37000;i++) {
    const x=rng()*w-border, z=rng()*h-border;
    ctx.fillStyle=rng()<.51?'rgba(255,226,161,.16)':'rgba(29,39,51,.2)';
    ctx.fillRect(x,z,.014+rng()*.096,.014+rng()*.032);
  }
  for (let i=0;i<1500;i++) {
    const x=rng()*game.map.width,z=rng()*game.map.height;
    if (road(x,z,network)>1 || rng()<.38) continue;
    const a=.025+rng()**2*.16,b=a*(.29+rng()*.45);
    ctx.fillStyle='rgba(39,29,39,.31)';
    ctx.beginPath();ctx.ellipse(x,z+.025,a,b,.15,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=rng()<.4?'rgba(237,202,157,.44)':'rgba(173,149,127,.7)';
    ctx.beginPath();ctx.ellipse(x,z,a,b,.15,0,Math.PI*2);ctx.fill();
  }
  const tex=own(new T.CanvasTexture(canvas)); tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=4;
  return tex;
}

// Natural bank lines are shared by adjacent patches. Small scallops never
// reach a playable tile center. Both bridge gaps remain entirely open.
export function banks(kit,root,game,wet,padding) {
  const { THREE:T,own,part }=kit, {width,height}=game.map;
  const positions=[],uv=[],colors=[];
  const push=(p,tint) => {
    positions.push(...p);
    uv.push((p[0]+padding)/(width+padding*2),1-(p[2]+padding)/(height+padding*2));
    colors.push(...tint);
  };
  const corner = (x,z,y=0) => [x+.076*Math.sin(x*8.13+z*7.55),y,z+.067*Math.sin(z*4.75+x*12.47)];
  const land=[1,1,1], rust=[.44,.36,.37], rock=[.26,.24,.31];
  for (let z=-padding;z<height+padding;z++) for(let x=-padding;x<width+padding;x++) {
    if(wet(x,z)) continue;
    const a=corner(x,z), b=corner(x+1,z), c=corner(x+1,z+1), d=corner(x,z+1);
    for(const p of [a,d,c,c,b,a]) push(p,land);
    for(const [u,v,dx,dz] of [[a,b,0,-1],[b,c,1,0],[c,d,0,1],[d,a,-1,0]]) {
      if(!wet(x+dx,z+dz))continue;
      const bottom = ([x,,z]) => [x+dx*.085,-.37,z+dz*.085];
      const p=bottom(u),q=bottom(v);
      push(u,rust);push(v,rust);push(q,rock);
      push(u,rust);push(q,rock);push(p,rock);
    }
  }
  const surface=own(new T.BufferGeometry());
  surface.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  surface.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  surface.computeVertexNormals();
  const mat=own(new T.MeshLambertMaterial({ map:groundTexture(kit,game,padding), vertexColors:true, side:T.DoubleSide }));
  const ground = part(root,surface,mat,0,0,0);
  ground.castShadow=false;
}

// SVG has no depth buffer. Draw the ground as layers of ink, with one mesh
// per tint. Their order keeps water behind the bridge deck even at grazing
// angles. Houses, actors, boats and trees still use normal 3D depth sorting.
function paperTerrain(kit,root,game,low,cutaways,wet) {
  const {THREE:T,own,bright,part,group,box,stone,cone,halo}=kit;
  const {rows,width,height}=game.map;
  const camp=game.map.camp?.position || game.map.camp;
  const crossing=game.episode.id==='crossing-light';
  const rng=randomStream(4127), choose=list=>list[Math.floor(rng()*list.length)];
  const layers=new Map(), rockSides=-32;
  function ink(order,color,a,b,c,d) {
    const key=order+color;
    if(!layers.has(key))layers.set(key,{order,color,points:[]});
    const {points}=layers.get(key);
    points.push(...a,...b,...c);
    if(d)points.push(...c,...d,...a);
  }
  function brush(order,color,x,y,z,w,h) {
    ink(order,color,[x-w,y,z],[x-.36*w,y,z+h],[x+w,y,z],[x+.57*w,y,z-h]);
  }
  // Small boundary stones have a mossy cap and four exposed faces.
  // Keep the far edge legible without retaining hidden undersides.
  function boulder(x,z,h) {
    const tone=choose(rock);
    const corners=[[x-.55,z-.22],[x-.19,z+.5],[x+.54,z+.25],[x+.31,z-.52]];
    const foot=corners.map(([u,v])=>[u,0,v]);
    const scale=.39+rng()*.36;
    const top=corners.map(([u,v])=>[x+(u-x)*scale,h,z+(v-z)*scale]);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      ink(rockSides,i%2?tone:'#4a485b',foot[i],foot[j],top[j],top[i]);
    }
    ink(-29,choose(['#425748','#546450','#6c6373']),...top);
  }
  const corner=(x,z,y=0)=>[x+.104*Math.sin(x*7.5+z*5.7),y,z+.102*Math.sin(z*5.1-x*6.7)];
  const grass=game.episode.id==='rain-clockhouse' ? ['#52566a','#545f78','#59637a'] :
    game.episode.id==='sky-seed-vigil' ? ['#4b6775','#53787e','#5e8184'] :
    ['#365452','#384e4c','#405a51','#465e4f'];
  const path=['#946856','#8b655b','#856257','#826054'];
  const rock=['#554c61','#655b6a','#61566a','#51546a'];
  const horizon=['#1b2b3c','#172838','#1b2b3b'];
  const water=['#33557b','#375879','#375b81','#36577c'];
  const margin=crossing?5:2;
  if(crossing) {
    // Crossed evergreen profiles frame the view from either bank.
    for(let i=0;i<106;i++) {
      const x=rng()*(width+8)-4,z=rng()*(height+8)-4;
      if((x>-.27 && x<width+.27 && z>-.27 && z<height+.27) || wet(Math.floor(x),Math.floor(z)) || (x<10 && z>height))continue;
      const h=1.47+rng()*2.12, tint=choose(['#24304e','#34425a','#2e4256']);
      for(let j=0;j<3;j++) {
        const r=h*(.2-j*.05), y=h*j*.23;
        ink(-39,tint,[x-r,y,z],[x+r,y,z],[x,y+h*.53,z]);
        ink(-38,'#2b3f52',[x,y,z-r],[x,y,z+r],[x,y+h*.53,z]);
      }
    }
    // The far peaks sit beyond the overhead map's widest orbit.
    for(let i=0;i<25;i++) {
      const x=-33+i*5.7, h=1.01+rng()*3.7, z=-59-rng()*9;
      const tint=choose(['#635477','#5c5375','#7c607c']);
      ink(-130,tint,[x-14,-9,z],[x-1.7,h,z-1],[x+4.6,h*.72,z],[x+14,-9,z]);
    }
  }
  for(let z=-margin;z<height+margin;z++)for(let x=-margin;x<width+margin;x++) {
    const c=rows[z]?.[x], out=c===undefined, X=x+.5, Z=z+.5;
    const wall=c==='#'||c==='T', lit=camp && Math.hypot(X-camp.x-.5,Z-camp.y-.5)<2.13;
    if(wet(x,z)) {
      const level=-.211;
      ink(-110,choose(water),corner(x,z,level),corner(x,z+1,level),corner(x+1,z+1,level),corner(x+1,z,level));
      for(let i=0;i<(out?3:6);i++) {
        const s=x+rng(), t=z+rng(), gold=crossing && Math.abs(s-(11.4-t*.13))<.7 && rng()>.24;
        brush(-100,gold?choose(['#eeae81','#ffc08a']):choose(['#5081a4','#6095aa','#92b0c2','#355578']),s,level,t,.05+rng()*.27,.009+rng()*.024);
      }
      continue;
    }
    const terrace=out?choose(horizon):wall?'#293f47':choose(grass);
    ink(-90,terrace,corner(x,z),corner(x,z+1),corner(x+1,z+1),corner(x+1,z));
    if(out) {
      brush(-78,choose(['#263649','#233343','#182534']),x+rng(),0,z+rng(),.27+rng()*.21,.19+rng()*.11);
      continue;
    }
    if(crossing && !wall) {
      for(let i=0;i<3;i++)for(let j=0;j<3;j++) {
        const s=x+i/3, t=z+j/3, u=s+1/3,v=t+1/3;
        const wear=road(s+.17,t+.17)+edge(s,t);
        if(wear>1.11)continue;
        const color=lit?choose(['#b47c56','#c58859','#d89a63']):wear>.9?'#6d5950':choose(path);
        ink(-80,color,corner(s,t),corner(s,v),corner(u,v),corner(u,t));
      }
    }
    for(let n=0;n<(wall?1:crossing?6:3);n++) {
      const s=x+rng(),t=z+rng(),worn=crossing && !wall && road(s,t)<1;
      if(worn)brush(-60,choose(lit?['#ecb278','#a86b49']:['#704d46','#b58265']),s,.004,t,rng()*.074+.023,.018+rng()*.024);
      else {
        const tint=choose(['#5d804e','#577554','#89915c','#436550','#648755']);
        const h=.04+rng()*.16;
        for(const sign of [-1,1])ink(-55,tint,[s-.035,0,t],[s+.029,0,t],[s+.072*sign,h*(1+.22*sign),t-.034]);
        if(rng()<.18)brush(-50,choose(['#dfbd81','#baa0b8','#eec59f']),s,h,t,.042,.035);
      }
    }
    if(wall && !(crossing && x>0 && z>0 && x<width-1 && z<height-1)) {
      if((x+z)%7===0 && z!==height-1)low.tree(root,x,z,x+z,game.episode.id==='walking-orchard');
      else boulder(X,Z,.22+rng()*.22);
    }
    if(c==='^')stone(root,'#9b8690',X,.1,Z,.35,.21,.36);
    for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      if(!wet(x+dx,z+dz))continue;
      const a=corner(X+.5*dx+.5*dz,Z+.5*dz-.5*dx);
      const b=corner(X+.5*dx-.5*dz,Z+.5*dz+.5*dx);
      ink(-95,'#46384a',a,b,[b[0],-.22,b[2]],[a[0],-.22,a[2]]);
      if(rows[z+dz]?.[x+dx]==='=')continue;
      for(let i=0;i<4;i++) {
        const off=rng()-.5,s=X+.42*dx+off*dz,t=Z+.42*dz+off*dx;
        const h=.19+rng()*.32;
        ink(-45,'#9a9953',[s-.05,0,t],[s+.05,0,t],[s+.055,h,t]);
        brush(-40,'#dda968',s+.055,h,t,.047,.045);
      }
    }
  }
  let offset=0;
  for(const {order,color,points} of layers.values()) {
    const geo=own(new T.BufferGeometry());
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    const mat=own(new T.MeshBasicMaterial({color,side:order===rockSides?T.FrontSide:T.DoubleSide}));
    part(root,geo,mat,0,0,0).renderOrder=order+(offset++/1000);
  }
  if(!crossing)return;
  if(camp) {
    const fire=new T.PointLight('#ff9643',2.2,3.5);
    fire.position.set(camp.x+.5,.61,camp.y+.5);root.add(fire);
  }

  function cottage(x,z,size,angle) {
    const home=group(root,x,0,z);home.scale.setScalar(size);home.rotation.y=angle;
    box(home,'#9f765b',0,.61,0,2.48,1.22,1.46);
    for(const side of [-1,1]) {
      for(let i=0;i<4;i++) {
        const board=box(home,['#783e43','#814346','#713f47','#693c43'][i],0,1.89-i*.217,(.1+.228*i)*side,2.82,.146,.358);
        board.rotation.x=.76*side;
      }
      box(home,'#4f3541',side*1.15,.62,.74,.12,1.24,.1);
      box(home,'#583e41',side*.743,.746,.78,.594,.641,.083);
      for(const dx of [-.123,.123])box(home,bright('#ffcd75'),side*.743+dx,.746,.937,.185,.481,.046);
      halo(home,side*.743,.746,1.025,2.26,'#ff9135',.47);
    }
    box(home,'#4b3441',0,.516,.855,.592,1.031,.09);
    box(home,'#4b3441',0,2.054,0,2.88,.162,.156);
    box(home,'#584359',.82,2.05,-.351,.285,1.188,.295);
    box(home,'#483944',.82,2.58,-.351,.394,.15,.405);
    cutaways.push({node:home,radius:1.65*size,height:2.54*size});
  }
  cottage(7.42,2.91,.98,-.16);
  cottage(15.51,9,.83,-.18);
  const tent=group(root,4.17,0,5.91);
  tent.rotation.y=.26;
  for(const sign of [-1,1]) {
    box(tent,'#d5ac78',sign*.453,.775,0,.063,1.83,1.85).rotation.z=sign*.56;
    box(tent,'#8b4e41',sign*.453,.775,.936,.082,1.83,.078).rotation.z=sign*.56;
  }
  box(tent,'#453645',0,.651,-.28,1.02,1.301,.105);
  box(tent,'#4b3036',0,1.544,0,.094,.086,2.12);
  box(tent,bright('#ffd689'),0,1.187,1,.213,.323,.206);
  halo(tent,0,1.21,1.12,2.56,'#ff9d35',.88);
  cutaways.push({node:tent,radius:1.64,height:1.63});
  for(const [x,z,side] of [[7.87,8.83,1],[12.19,4.58,-1]]) {
    const post=group(root,x,0,z);
    box(post,'#613c38',0,.9,0,.108,1.8,.108);
    box(post,'#613c38',.24*side,1.69,0,.83,.1,.094);
    box(post,'#97663d',.5*side,1.523,0,.042,.27,.042);
    box(post,bright('#ffdb7d'),.5*side,1.226,0,.23,.32,.229);
    cone(post,'#303449',.5*side,1.465,0,.236,.173);
    halo(post,.5*side,1.239,0,2.29,'#ff8a36',.83);
    cutaways.push({node:post,radius:.87,height:1.86});
  }
}

export function landscape(kit,root,game,low,cutaways) {
  const { software,lowPower,group,batch,shadow }=kit;
  const {rows,width,height}=game.map;
  const crossing = game.episode.id === 'crossing-light';
  const rng=randomStream(17217), choose=list=>list[Math.floor(rng()*list.length)];
  const padding=7;
  const wet=(x,z)=>{
    if(crossing && z<=0)return x>=9+Math.min(0,z*.4) && x<=14-z*.55;
    if(crossing && z>=height-1)return x>=10 && x<=14+(z-height)*.6;
    return '~='.includes(rows[z]?.[x]||'?');
  };
  if(software)return paperTerrain(kit,root,game,low,cutaways,wet);
  banks(kit,root,game,wet,padding);
  const terrain=group(root);
  const detail=batch(terrain,{cast:false});
  const rocks=batch(terrain);
  const shore=batch(terrain,{cast:false,unlit:true});
  const grass=['#618152','#4d7353','#728344','#6e934d','#536d42','#89985a','#bac260'];
  const greys=['#746f7b','#7a7d87','#646571','#aca08e','#696676'];
  function tuft(x,z,scale,reeds) {
    for(let i=0;i<(lowPower?3:4);i++) {
      const h=(.08+rng()*.17)*scale,rx=(rng()-.5)*.91,rz=(rng()-.5)*.96;
      const sx=x+(rng()-.5)*.16,sz=z+(rng()-.5)*.17;
      detail.stamp('reed',choose(grass),sx,h*.41,sz,.035*scale,h,.022*scale,rx,rng()*3.14,rz);
      if(reeds && i===0) {
        const top=h*1.45;
        detail.stamp('post','#aab573',sx,top*.5,sz,.011,top,.011);
        detail.stamp('post',choose(['#d8ae75','#bb834e','#e3c996']),sx,top,sz,.034,.14,.034,rx*.22,0,rz*.28);
      }
    }
  }
  function flowers(x,z) {
    const palette=choose(['#fee9be','#d17844','#eeba47','#d5a5d9','#a8bff5']);
    for(let i=0;i<3+rng()*4;i++) {
      const h=.08+rng()*.11;
      detail.stamp('flower',palette,x+rng()*.38,h,z+rng()*.34,.04,.04,.043,.2,rng()*4,.3);
    }
  }
  const border=3;
  for(let z=-border;z<height+border;z++) for(let x=-border;x<width+border;x++) {
    const c=rows[z]?.[x], out=c===undefined, X=x+.5,Z=z+.5;
    if(wet(x,z))continue;
    const wall=c==='#'||c==='T'||out;
    const bank = [[0,1],[0,-1],[1,0],[-1,0]].filter(([dx,dz])=>wet(x+dx,z+dz));
    for(const [dx,dz] of bank) {
      for(let i=0;i<6;i++) {
        const offset=(i+rng())/6-.5;
        const a=X+.49*dx+offset*dz, b=Z+.49*dz+offset*dx, r=.07+rng()*.19;
        rocks.stamp('rock',choose(greys),a,-.082,b,r,r*.87,r*.89,.2,rng()*4,.31);
        if(rng()<.59)tuft(a-dx*.13,b-dz*.13,1.25+rng()*1.66,true);
        if(rng()<.68)shore.stamp('box',choose(['#76aba6','#648c96','#557d91']),a+dx*.28,-.20,b+dz*.28,.035+Math.abs(dz)*r,.011,.04+Math.abs(dx)*r,0,rng()*.37,0);
      }
    }
    if (wall) {
      const n=out?0:2;
      for(let i=0;i<n;i++) {
        const r=.25+rng()*.44, xx=X+rng()*.54-.27,zz=Z+rng()*.54-.27;
        const high=z===height-1?.07:.31;
        rocks.stamp('rock',choose(greys),xx,high*.65,zz,r,r*.53+high*.4,r*.76,.21,rng()*6,.34);
        if(i===0 || rng()<.33)rocks.stamp('rock',choose(grass),xx,high*.89+r*.38,zz,r*.93,r*.24,r*.77,.04,rng()*4,.12);
      }
    }
    const paths=crossing && road(X,Z)<.79;
    for(let i=0;i<(out?2:paths?2:wall?6:9);i++) {
      const xx=x+rng(), zz=z+rng();
      if (!wall && crossing && road(xx,zz)<.83) continue;
      tuft(xx,zz,wall?1.64:paths?.52:.48+rng()*.85);
      if(!wall && rng()<.083)flowers(xx-.1,zz-.1);
    }
    for(let i=0;i<(c==='^'?8:2);i++) {
      const r=(c==='^'?.15:.027)+rng()*(wall?.11:.064);
      detail.stamp('rock',choose(greys),x+rng(),r*.08,z+rng(),r,r*.43,r*.72,0,rng()*4,.12);
    }
  }
  if (crossing) {
    // Dense pockets of rushes frame the campsite and break the bank line.
    // Keep playable centers and the approaches to both bridges unobstructed.
    const rand = randomStream(1471);
    for (const [x,z,rise] of [[.71,8.4,1],[1.8,12.47,.63],[3.1,12.52,.54],[6.48,12.33,.57],
        [7.8,11.72,1],[8.83,11.29,1.3],[8.04,7.21,1.12],[11.92,6.8,1.15],[13.12,8.29,1.4],
        [9.24,3.68,1.36],[14.9,1.7,1.21],[14.9,11.3,1.16]]) {
      for (let n=0;n<26;n++) {
        const a=rand()*6.283,r=rand()*.54,dx=Math.cos(a),dz=Math.sin(a);
        const xx=x+dx*r,zz=z+dz*r,h=rise*(.3+rand()*.69);
        if (wet(Math.floor(xx),Math.floor(zz))) continue;
        for (const dir of [-1,1]) {
          detail.stamp('reed',dir===1?'#829448':'#426e53',xx+.043*dir,h*.36,zz,.042,h,.022,dz*.56,a,dir*.43);
        }
        if (n%3 === 0) {
          detail.stamp('post','#889260',xx,h*.5,zz,.009,h,.009);
          detail.stamp('flower',n%2?'#e6b070':'#f5d692',xx,h,zz,.037,h*.18,.036,.12,a,.21);
        }
      }
    }
  }
  detail.flush(); rocks.flush(); shore.flush();
  const pinewood = batch(terrain,{cast:false});
  const foliages = ['#24474a','#294e4d','#395c48','#23504a','#354e57'];
  function pine(x,z,h,y=0) {
    pinewood.stamp('post','#59453f',x,y+h*.32,z,h*.047,h*.62,h*.047,0,rng(),.03);
    const r=h*(.172+rng()*.083);
    for(let i=0;i<(lowPower?3:4);i++) {
      const d=r*(1-i*.185);
      pinewood.stamp('pine',i===3?'#4d7163':choose(foliages),x,y+h*(.37+i*.16),z,d,h*.45,d,.02,rng()*5,.015);
    }
  }
  for(let i=0;i<185;i++) {
    const x=-6+rng()*(width+12), z=-6+rng()*(height+12);
    if(x>-.6 && x<width+.6 && z>-.6 && z<height+.9 || wet(x,z))continue;
    if(crossing && z>11 && x<10 && x>=-4)continue;
    pine(x,z,1.57+rng()*4.6);
  }
  for(let i=0;i<(lowPower?46:88);i++) {
    const angle=rng()*2*Math.PI,r=17+rng()*25;
    const x=width/2+Math.cos(angle)*r,z=height/2+Math.sin(angle)*r;
    if (Math.abs(x-11)<3.5 && z<0 || z>12 && x<10 && x>-6)continue;
    const heightScale=1+rng()*(r-11)*.31;
    pinewood.stamp('crown',choose(['#395064','#45556d','#545771','#68617b']),x,-1,z,5+rng()*5,heightScale,6,.08,rng()*3,.06);
    for(let n=0;n<(lowPower?1:3);n++)pine(x+rng()*5-2,z+rng()*4-2,1+rng()*4,heightScale*.72-1.1);
  }
  pinewood.flush();
  // Sweep the banks with overhanging willow branches, clumps of bright
  // leaves and drooping water shoots. These are cut away in front of heroes.
  function willow(x,z,size) {
    const node = group(root,x,0,z);
    const flecks = randomStream(Math.floor(x*1433+z*771));
    const timber = batch(node), leaf=batch(node,{cast:false});
    const h=size;
    shadow(node,0,0,h*1.65,h*1.12,.74);
    timber.stamp('post','#674a47',.07,h*.35,0,h*.067,h*.8,h*.055,.13,0,-.13);
    timber.stamp('post','#49363a',-.14,.27,.02,h*.067,.75,h*.067,-.05,.2,-.39);
    const tones=['#2b5147','#3c694a','#617a45','#477748','#778843','#859755'];
    for(let j=0;j<7;j++) {
      const a=j*2.4, r=(.16+rng()*.18)*h, xx=Math.sin(a)*r,zz=Math.cos(a)*r;
      const yy=h*(.58+rng()*.41);
      timber.stamp('post','#614537',xx*.46,yy*.74,zz*.46,.09,h*.54,.11,.83*Math.cos(a),0,-.88*Math.sin(a));
      for(let k=0;k<5;k++) {
        const w=h*(.119+rng()*.12);
        const tone=choose(tones),cx=xx+rng()*.6-.3,cy=yy+rng()*.32,cz=zz+rng()*.6-.3;
        leaf.stamp('crown',tone,cx,cy,cz,w,w*.68,w*1.03,.28,rng()*6,.08);
        // Small sprays follow the crown's surface, lighter at the top.
        for (let i=0;i<(lowPower?9:15);i++) {
          const angle=flecks()*Math.PI*2, rise=flecks()*1.52-.75;
          const radius=w*.84*Math.cos(rise), f=w*(.13+.18*flecks());
          const tip=rise<-.37?'#2e4f43':rise>.49?'#98a653':tone;
          leaf.stamp('flower',tip,cx+Math.sin(angle)*radius,cy+w*.61*Math.sin(rise),cz+Math.cos(angle)*radius,
            f*.74,f*.53,f,.53,angle,.21);
        }
      }
      for(let f=0;f<(lowPower?7:12);f++) {
        const theta = a+rng()*2-1, b=xx+Math.sin(theta)*h*.154,d=zz+Math.cos(theta)*h*.154;
        const len = (.09+rng()*.4)*h;
        const tint=choose(tones);
        for(let u=0;u<5;u++) {
          const l=u/5;
          leaf.stamp('flower',tint,b+l*.045,yy-l*len,d+Math.sin(l*4)*.039,.057*(1-l*.65),len*.21,.046,.18,rng()*3,.15);
          if (u>0) leaf.stamp('flower',u===4?'#94a048':tint,b+(u%2?.067:-.051),yy-l*len,d,
            .035,.085+len*.065,.035,.21,theta,u%2?.48:-.52);
        }
      }
    }
    timber.flush();leaf.flush();
    cutaways.push({node, radius:h*.54, height:h*1.19});
  }
  if (crossing) {
    for (const [x,z,s] of [[.3,9.9,4.6],[.4,2.3,3.3],[2.25,5.64,3.55],[8.16,2.4,3.6],[15.68,8.48,3.55],[20.4,1.3,4],[20.5,11.4,3.7],[8.57,13.91,2.31]]) willow(x,z,s);
  } else {
    for(let x=0;x<width;x+=4)willow(x+.42,.37,2.7+rng()*1.36);
  }
}
