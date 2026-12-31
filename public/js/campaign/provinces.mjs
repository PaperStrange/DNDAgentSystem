import { randomStream } from './sculpt.mjs';

// The time of day follows the story, irrespective of a player's local clock.
const palettes = {
  'walking-orchard': {sun:'#ffd089',sky:'#c2ebff',bounce:'#f89166',fill:'#ffe4cb',mist:'#9d8794',background:'#274d55'},
  'rain-clockhouse': {sun:'#c3dfff',sky:'#83c6fc',bounce:'#d3977c',fill:'#99a6ff',mist:'#496587',background:'#162537'},
  'sky-seed-vigil': {sun:'#e3d1ff',sky:'#9bbdff',bounce:'#bc748b',fill:'#889aff',mist:'#504984',background:'#242047'},
};

export function skyColors(id) {
  return palettes[id] || {sun:'#ffba79',sky:'#a8bdff',bounce:'#a96c7b',fill:'#98b7ff',mist:'#736791',background:'#22384e'};
}

const brass='#c68a46', gold='#f5c374', iron='#313044', timber='#673f37', bark='#4f3435';
const orchardTurf=['#73925b','#698857','#79935c','#809d64','#728653'];
const slate=['#4a6074','#586d80','#526475','#536e86','#4f687b'];
const shale=['#75769a','#686788','#60658a','#797598','#626689'];
const tau=Math.PI*2;

// A passable square is always level with the rule grid. Cliff faces, tree
// trunks and machinery occupy blocked squares. The long sides of each bridge
// follow its neighbors, including both arms of the orchard intersection.
export function groundPlan(game) {
  const orchard=game.episode.id==='walking-orchard', clock=game.episode.id==='rain-clockhouse';
  const {rows,width,height}=game.map;
  const cells=[];
  for (let z=0;z<height;z++) for (let x=0;x<width;x++) {
    const c=rows[z][x], outer=x===0||z===0||x===width-1||z===height-1;
    const block=c==='#'||c==='T';
    const gap=!clock&&!orchard&&block&&!outer&&((x>=7&&x<=10)||(x>=17&&x<=20));
    const wet=c==='~', bridge=c==='=';
    if (gap || wet) continue;
    const vertical=bridge && (rows[z-1]?.[x]==='='||rows[z+1]?.[x]==='=') &&
      rows[z][x+1]!=='=' && rows[z][x-1]!=='=';
    const rails=[];
    if (bridge) for (const side of [-1,1]) {
      const across=vertical?rows[z][x+side]:rows[z+side]?.[x];
      if (across==='~'||across==='#') rails.push(side);
    }
    cells.push({x,z,outer,block,bridge,vertical,rails});
  }
  return cells;
}

export function buildProvince(kit,scenery,world,game,cutaways) {
  const {THREE:T,software,lowPower,group,bright,own,part,geometry,batch,halo,shadow,box,strut,cylinder,stone,pack}=kit;
  const {width,height,rows}=game.map;
  const id=game.episode.id;
  const orchard=id==='walking-orchard', clock=id==='rain-clockhouse', vigil=id==='sky-seed-vigil';
  const rng=randomStream(5129+width*71+(clock?331:0)), pick=a=>a[Math.floor(rng()*a.length)];
  const fixed=group(scenery), shapes=batch(fixed), trim=batch(fixed,{cast:false}), shine=batch(fixed,{cast:false,unlit:true});
  const wheels=[], particles=[], lamps=[], bridges=[], trees=[];
  const cells=groundPlan(game);
  const tile=orchard?orchardTurf:clock?slate:shale;
  const lampColor=clock?'#73f3ff':vigil?'#ffab45':'#ffb54c';
  const foliage=['#ffb442','#d96936','#e3852e','#bf452e','#fab84d','#dc6026'];
  const free=(x,z)=>rows[z]?.[x]==='.';
  const sheltered=(x,z)=>z>game.map.camp.y && Math.abs(x-game.map.camp.x)<3;
  function flat(c,x,z,w,d,y=0) {
    if (!software) trim.stamp('box',c,x,y-.031,z,w,.062,d);
    else part(fixed,geometry('PlaneGeometry'),bright(c),x,y,z,[w,d,1]).rotation.x=-Math.PI/2;
  }
  function lamp(x,z,h=1.16) {
    lamps.push([x,z]);
    shapes.stamp('post',iron,x,h*.43,z,.071,h*.9,.071);
    shapes.stamp('post',brass,x,h*.82,z,.17,.08,.17);
    shine.stamp('post',clock?'#b2fcff':'#ffe59f',x,h,z,.122,h*.29,.122);
    shapes.stamp('pine',timber,x,h*1.22,z,.226,h*.21,.226);
    if(!software) {
      trim.stamp('flower',gold,x,h*1.34,z,.043,.094,.043);
      halo(fixed,x,h,z,1.85,lampColor,.91);
      halo(fixed,x,.16,z,2.46,lampColor,.37);
    }
  }
  function crossing(cell,x,z) {
    const {vertical,rails}=cell;
    bridges.push([cell.x,cell.z]);
    const plank=(across,along,y,w,d,h,color)=>{
      shapes.stamp('box',color,x+(vertical?across:along),y,z+(vertical?along:across),
        vertical?w:d,h,vertical?d:w);
    };
    const n=software?1:clock?3:5;
    for(let j=0;j<n;j++) {
      const along=(j+.5)/n-.5;
      plank(0,along,.009,1.006,.983/n,.127,clock?(j===1?brass:iron):pick(['#966141','#824e36','#ad7351','#945444']));
      if(!software)for(const side of rails)plank(.329*side,along,.075,.034,.038,.008,iron);
    }
    for(const side of rails) {
      plank(.457*side,0,-.093,.104,1.015,.16,bark);
      plank(.464*side,0,.269,.044,1.01,.042,brass);
      plank(.465*side,-.431,.093,.091,.088,.632,iron);
      if(!software)plank(.465*side,-.431,.414,.114,.112,.043,gold);
    }
  }
  function soil(x,z,blocked) {
    flat(pick(tile),x,z,1.005,1.005);
    if(software)return;
    for(let i=0;i<(blocked?7:4);i++){
      const a=x+rng()-.5,b=z+rng()-.5;
      trim.stamp('reed',pick(['#609943','#849445','#7d9b53','#425330']),a,.045,b,.046,.075+rng()*.195,.036,.32,rng(),.47);
      const r=.041+rng()*.057;
      trim.stamp('crown',i===2?pick(foliage):pick(['#a8bb69','#8d9d61','#ccd57f']),a,.011,b+.05,r,.012,r*.53,0,rng()*tau,0);
    }
  }
  function pavement(x,z) {
    const accent=clock&&(x===4.5||x===12.5||x===20.5||z===4.5||z===12.5);
    flat(accent?'#406272':pick(tile),x,z,.979,.978);
    if(software)return;
    if(accent) {
      for(const side of [-1,1]) {
        const vertical=x===4.5||x===12.5||x===20.5;
        trim.stamp('box',brass,x+(vertical?.38*side:0),.003,z+(vertical?0:.38*side),
          vertical?.022:.99,.009,vertical?.99:.022);
      }
      trim.stamp('box','#bb975a',x,.008,z,.103,.016,.103,0,.785,0);
    } else if(clock) {
      for(const side of [-1,1])trim.stamp('box','#96967d',x+.415*side,.006,z+.414,.066,.011,.066,.03,.785,0);
    } else {
      for(let i=0;i<4;i++) {
        const r=.04+.09*rng();
        trim.stamp('rock',pick(['#a8a6c0','#4d6483','#8592ae']),x+rng()-.5,.005,z+rng()-.5,r,.017,r*.55,0,rng()*tau,0);
      }
    }
  }
  for (const cell of cells) {
    const {x:i,z:j,outer,block,bridge}=cell, x=i+.5,z=j+.5;
    if(bridge) { crossing(cell,x,z); continue; }
    if(!software)shapes.stamp('box',orchard?timber:clock?'#253444':'#343353',x,orchard?-.27:-.43,z,1,.82,1,0,0,0);
    if(orchard)soil(x,z,block);else pavement(x,z);
    if(orchard) {
      for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        const next=rows[j+dz]?.[i+dx];
        if(next!=='~' && next!==undefined)continue;
        const X=x+dx*.475,Z=z+dz*.475;
        shapes.stamp('box',pick(['#834429','#b66d46']),X,.017,Z,dz?1.02:.13,.18,dx?1.02:.13);
        if(!software) {
          trim.stamp('post',brass,X-dz*.4,.04,Z-dx*.4,.058,.47,.058);
          for(let n=0;n<3;n++) {
            const f=rng()-.5;
            trim.stamp('reed','#657336',X+dx*.127+dz*f,.074,Z+dz*.127+dx*f,.041,.58,.041,.27,rng()*tau,.29);
          }
          if(rng()<.49)trim.stamp('post','#608558',X+dx*.35,-.194,Z+dz*.35,.148,.028,.156);
        }
      }
      if(block) {
        shapes.stamp('rock',pick(['#546734','#77853e','#897742']),x,.072,z,.7,.33+rng()*.26,.58,.05,rng()*tau,.14);
        if(!software)for(let i=0;i<4;i++)trim.stamp('flower',pick(foliage),x+rng()-.5,.41,z+rng()-.5,.082,.079,.074);
      }
    } else if(clock && block) {
      const h=outer&&j===0?2.8:sheltered(i,j)?.18:outer?.81:.644;
      shapes.stamp('box','#273942',x,h/2,z,.996,h,1);
      shapes.stamp('box','#786049',x,h,z,1.01,.087,1.006);
      if(!software) {
        trim.stamp('box','#997c5e',x,h*.3,z,1.024,.08,1.025);
        trim.stamp('box','#355466',x,h+.067,z,.906,.083,.927);
        if(j===0 || j===height-1) {
          const side=j===0?1:-1;
          shine.stamp('box',j===0?'#ffb46b':'#63cddd',x,h*.55,z+.511*side,.51,h*.52,.023);
          for(const dx of [-.22,0,.22])trim.stamp('box',iron,x+dx,h*.55,z+.538*side,.033,h*.55,.039);
        }
        if(!outer && !sheltered(i,j)) {
          const vertical=rows[j-1]?.[i]==='#'||rows[j+1]?.[i]==='#';
          trim.stamp('post',brass,x,.81,z,.085,1.049,.091,vertical?1.571:0,0,vertical?0:1.571);
          trim.stamp('post',gold,x,.81,z,.111,.093,.11,vertical?1.571:0,0,vertical?0:1.571);
        }
      }
    } else if(vigil && block) {
      const h=outer?.34:.66;
      shapes.stamp('rock',pick(['#4d4969','#574c6f','#47436b']),x,.087,z,.786,h,.708,.22,rng()*tau,0);
      if(!software)trim.stamp('rock','#a1a5b9',x,h*.72,z,.517,h*.37,.461,.14,rng()*tau,.12);
    }
    if(vigil && !software && (outer || [6,11,16,21].includes(i))) {
      const n=outer?3:2;
      for(let step=0;step<n;step++){
        const h=.64+rng();
        shapes.stamp('rock',pick(['#2a3254','#323253','#383762','#48416e']),x,-h-step*1.34,z,.68,h+.05,.75,.1,rng(),.07);
      }
    }
  }
  // The water and valley share one backdrop plane in WebGL. The SVG path
  // gets a solid basin and the same bridge cutouts with no shader dependency.
  if(software)flat(orchard?'#305964':clock?'#173749':'#262345',width/2,height/2,width+15,height+15,-.33);
  const grain=kit.lowPower?1:1.5;
  function fruitTree(x,z,size) {
    const g=group(scenery,x,0,z), b=batch(g);
    const h=size;
    trees.push([x,z]);
    b.stamp('post',bark,0,h*.39,0,h*.09,h*.72,h*.076,.08,0,-.12);
    const count=software?3:8;
    for(let i=0;i<count;i++) {
      const a=i*2.4, xx=h*.293*Math.sin(a), zz=h*.243*Math.cos(a), y=h*(.71+rng()*.35);
      const color=pick(foliage);
      b.stamp('post',timber,xx*.48,y*.72,zz*.48,.079,h*.55,.089,Math.cos(a)*.63,0,-Math.sin(a)*.63);
      b.stamp('crown',color,xx,y,zz,h*.34,h*.289,h*.306,rng(),a,0);
      if(!software)for(let j=0;j<7*grain;j++) {
        const rad=rng()*.323*h, t=rng()*tau, fruit=j%4===0;
        const r=fruit?.104:.17+rng()*.143;
        b.stamp(fruit?'rock':'crown',fruit?'#f5512a':pick(foliage),xx+rad*Math.sin(t),y+(fruit?-.244:.147)*h,zz+rad*Math.cos(t),r,r*.91,r*.92,rng(),t,0);
      }
    }
    b.flush();
    shadow(g,0,0,1.46*h,1.21*h);
    cutaways.push({node:g,radius:h*.55,height:h*1.34});
  }
  if(orchard) {
    for(const spec of [[5.42,3.23,2.81],[19.33,3.35,3.18],[6.78,13.76,2.57],[19.57,13.61,2.94],
      [.44,6.11,2.45],[7.65,.39,2.93],[15.63,.35,2.92],[24.54,8.91,2.84]])fruitTree(...spec);
    for(const [x,z] of [[6.57,5],[16.91,5],[6.82,9.09],[17.31,9.06],[11,4.66],[11.99,12.31],[3.82,12.15],[20.94,11.8]])lamp(x,z,1.26);
    if(!software) {
      // Separate floating groves outside the landing, each with a lashed hull.
      for(const [x,z] of [[-3,4],[-3,14],[3,-3],[12,-3],[22,-3],[28,12],[28,2],[19,20],[9,20]]) {
        for(let plank=-4;plank<=4;plank++)shapes.stamp('post',timber,x+plank*.354,-.029,z,.198,3.62+rng()*.51,.196,1.57);
        shapes.stamp('rock','#779254',x,.24,z,1.74,.33,1.83);
        fruitTree(x,z,2.4+rng()*1.32);
        lamp(x-1.3,z+1.3);
      }
    }
  }
