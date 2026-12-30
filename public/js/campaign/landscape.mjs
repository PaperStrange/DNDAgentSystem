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
function road(x,z) {
  let nearest = 2;
  for (const [a,b,c,d,r] of trails) {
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
  const crossing = game.episode.id === 'crossing-light';
  const turf = game.episode.id === 'rain-clockhouse' ? [90,107,120] : game.episode.id === 'sky-seed-vigil' ? [113,128,137] : [80,113,77];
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
    const wear = crossing ? clamp((1.17-road(x,z)+edge(x,z)+(detail-.5)*.4)*1.93) : .18+.52*patches;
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
    if (road(x,z)>1 || rng()<.38) continue;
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
function banks(kit,root,game,wet,padding) {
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

export function landscape(kit,root,game,low,cutaways) {
  const { software,lowPower,box,group,batch,bright,shadow,stone }=kit;
  const {rows,width,height}=game.map;
  const crossing = game.episode.id === 'crossing-light';
  const rng=randomStream(17217), choose=list=>list[Math.floor(rng()*list.length)];
  const padding=7;
  const wet=(x,z)=>{
    if(crossing && z<=0)return x>=9+Math.min(0,z*.4) && x<=14-z*.55;
    if(crossing && z>=height-1)return x>=10 && x<=14+(z-height)*.6;
    return '~='.includes(rows[z]?.[x]||'?');
  };
  if(!software) banks(kit,root,game,wet,padding);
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
  const border=software?0:3;
  for(let z=-border;z<height+border;z++) for(let x=-border;x<width+border;x++) {
    const c=rows[z]?.[x], out=c===undefined, X=x+.5,Z=z+.5;
    if(wet(x,z)) {
      if(software) {
        box(terrain,'#366480',X,-.17,Z,1,.075,1);
        if(c==='~')box(terrain,bright('#83b9c1'),X,-.121,Z,.49,.015,.04);
      }
      continue;
    }
    const wall=c==='#'||c==='T'||out;
    if(software) {
      box(terrain,wall?'#395848':road(X,Z)<1?'#977557':'#547553',X,-.095,Z,1,.19,1);
      if(wall) {
        if((x+z)%3 || z===height-1) stone(terrain,choose(greys),X,.16,Z,.6,.36,.55);
        else low.tree(terrain,x,z,x+z,game.episode.id==='walking-orchard');
      }
      if(c==='^') stone(terrain,'#aaa59f',X,.12,Z,.31,.19,.29);
      continue;
    }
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
  detail.flush(); rocks.flush(); shore.flush();
  if(software)return;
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
    const timber = batch(node), leaf=batch(node,{cast:false});
    const h=size;
    shadow(node,0,0,h*1.65,h*1.12,.74);
    timber.stamp('post','#674a47',.07,h*.35,0,h*.067,h*.8,h*.055,.13,0,-.13);
    timber.stamp('post','#49363a',-.14,.27,.02,h*.067,.75,h*.067,-.05,.2,-.39);
    const tones=['#365946','#4c7047','#68804b','#54834f','#81904e','#859755'];
    for(let j=0;j<7;j++) {
      const a=j*2.4, r=(.16+rng()*.18)*h, xx=Math.sin(a)*r,zz=Math.cos(a)*r;
      const yy=h*(.58+rng()*.41);
      timber.stamp('post','#614537',xx*.46,yy*.74,zz*.46,.09,h*.54,.11,.83*Math.cos(a),0,-.88*Math.sin(a));
      for(let k=0;k<5;k++) {
        const w=h*(.119+rng()*.12);
        leaf.stamp('crown',choose(tones),xx+rng()*.6-.3,yy+rng()*.32,zz+rng()*.6-.3,w,w*.68,w*1.03,.28,rng()*6,.08);
      }
      for(let f=0;f<(lowPower?7:12);f++) {
        const theta = a+rng()*2-1, b=xx+Math.sin(theta)*h*.154,d=zz+Math.cos(theta)*h*.154;
        const len = (.09+rng()*.4)*h;
        const tint=choose(tones);
        for(let u=0;u<5;u++) {
          const l=u/5;
          leaf.stamp('flower',tint,b+l*.045,yy-l*len,d+Math.sin(l*4)*.039,.057*(1-l*.65),len*.21,.046,.18,rng()*3,.15);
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
