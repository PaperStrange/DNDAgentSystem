import { banks } from './landscape.mjs';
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
  const {THREE:T,software,lowPower,group,bright,own,part,geometry,batch,halo,shadow,box,cylinder,pack}=kit;
  const {width,height,rows}=game.map;
  const id=game.episode.id;
  const orchard=id==='walking-orchard', clock=id==='rain-clockhouse', vigil=id==='sky-seed-vigil';
  const rng=randomStream(5129+width*71+(clock?331:0)), pick=a=>a[Math.floor(rng()*a.length)];
  const fixed=group(scenery), shapes=batch(fixed), trim=batch(fixed,{cast:false}), shine=batch(fixed,{cast:false,unlit:true});
  const wheels=[], wells=[], particles=[], lamps=[], bridges=[], trees=[];
  const cells=groundPlan(game);
  const tile=orchard?orchardTurf:clock?slate:shale;
  const lampColor=clock?'#73f3ff':vigil?'#ffab45':'#ffb54c';
  const foliage=['#ffb442','#d96936','#e3852e','#bf452e','#fab84d','#dc6026'];
  const sheltered=(x,z)=>z>game.map.camp.y && Math.abs(x-game.map.camp.x)<3;
  function flat(c,x,z,w,d,y=0) {
    if (!software) trim.stamp('box',c,x,y-.031,z,w,.062,d);
    else {
      const floor=part(fixed,geometry('PlaneGeometry'),bright(c),x,y,z,[w,d,1]);
      floor.rotation.x=-Math.PI/2;floor.renderOrder=-32;
    }
  }
  function lamp(x,z,h=1.16) {
    lamps.push([x,z]);
    // A lamp sits beside a playable cell. It can disappear independently
    // when the player rotates the board or a companion walks behind it.
    const mast=group(scenery,x,0,z), pole=batch(mast);
    pole.stamp('post',iron,0,h*.43,0,.071,h*.9,.071);
    pole.stamp('post',brass,0,h*.82,0,.17,.08,.17);
    cylinder(mast,bright(clock?'#b2fcff':'#ffe59f'),0,h,0,.122,.122,h*.29);
    pole.stamp('pine',timber,0,h*1.22,0,.226,h*.21,.226);
    if(!software) {
      pole.stamp('flower',gold,0,h*1.34,0,.043,.094,.043);
      halo(mast,0,h,0,1.85,lampColor,.91);
      halo(fixed,x,.16,z,2.46,lampColor,.37);
    }
    pole.flush();
    cutaways.push({node:mast,radius:.48,height:h*1.35});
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
    if(software){ flat(pick(tile),x,z,1.005,1.005);return; }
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
  if(orchard && !software)banks(kit,fixed,game,(x,z)=> !rows[z]?.[x] || '~='.includes(rows[z][x]),0);
  for (const cell of cells) {
    const {x:i,z:j,outer,block,bridge}=cell, x=i+.5,z=j+.5;
    if(bridge) { crossing(cell,x,z); continue; }
    if(!software&&!orchard)shapes.stamp('box',clock?'#253444':'#343353',x,-.44,z,1,.82,1,0,0,0);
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
    } else if(block && sheltered(i,j)) {
      // A low, banded coping at the edge of the hearth. A full-height
      // parapet here would hide the campfire and the fifth player's feet.
      shapes.stamp('box',clock?'#273942':'#454160',x,-.045,z,.995,.16,1);
      for(const side of [-1,1])trim.stamp('box',brass,x,.044,z+.413*side,1,.018,.026);
      trim.stamp('box',gold,x,.044,z,.133,.018,.133,0,.785,0);
    } else if(clock && block) {
      const h=outer&&j===0?2.8:outer?.81:.644;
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
        if(!outer) {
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
  // In SVG, use the scene background through each gap. An oversize mesh has
  // no depth buffer here and can paint over the bridge as the camera turns.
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
      b.stamp('crown',color,xx,y,zz,h*.261,h*.22,h*.254,rng(),a,0);
      if(!software)for(let j=0;j<7*grain;j++) {
        const rad=(.183+rng()*.106)*h, t=rng()*tau, fruit=j%4===0;
        const r=fruit?.092:.18+rng()*.268, offset=Math.sin(t)*rad;
        b.stamp(fruit?'rock':'crown',fruit?'#cf3331':pick(foliage),xx+offset,y+(fruit?-.17:rng()*.23-.06)*h,zz+rad*Math.cos(t),r,r*.846,r*.91,rng(),t,0);
        if(!fruit)for(let k=0;k<3;k++) {
          const angle=t+k;
          b.stamp('flower',pick(['#f5cd56','#e9c14c','#fe843a','#ffeb95']),xx+offset+Math.sin(angle)*r,y+h*.171+rng()*.23,zz+rad*Math.cos(t)+Math.cos(angle)*r,.125,.056,.052,.16,angle,.364);
        }
      }
    }
    b.flush();
    shadow(g,0,0,1.46*h,1.21*h);
    cutaways.push({node:g,radius:h*.55,height:h*1.34});
  }
  if(orchard) {
    for(const spec of [[5.42,3.23,2.81],[19.33,3.35,3.18],[6.78,13.76,2.57],[19.57,13.61,2.94],
      [.44,6.11,2.45],[7.65,.39,2.93],[15.63,.35,2.92],[24.54,8.91,2.84]])fruitTree(...spec);
    for(const [x,z] of [[6.57,5],[16.91,5],[6.82,9.09],[17.31,9.06],[11,4.66],[11.99,12.31],[.61,10.84],[20.94,11.8]])lamp(x,z,1.26);
    if(!software) {
      // Separate floating groves outside the landing, each with a lashed hull.
      for(const [x,z] of [[-3,4],[-3,14],[3,-3],[12,-3],[22,-3],[28,12],[28,2],[19,20],[9,20]]) {
        for(let plank=-4;plank<=4;plank++)shapes.stamp('post',timber,x+plank*.354,-.029,z,.198,3.62+rng()*.51,.196,1.57);
        shapes.stamp('rock','#536c43',x,.188,z,1.74,.33,1.83);
        for(let i=0;i<48;i++) {
          const a=i*2.4,r=.73+rng()*.81;
          trim.stamp('crown',pick(['#597346','#6f8a43','#899941','#697c48']),x+r*Math.cos(a),.34,z+r*Math.sin(a),.294,.186,.327,0,a,0);
        }
        fruitTree(x,z,2.4+rng()*1.32);
        lamp(x-1.3,z+1.3);
      }
    }
  }

  // Clock faces have separate hands. Cogs rotate about their own shafts.
  function wheel(x,y,z,r,face=false) {
    const mount=group(world,x,y,z), dial=group(mount);
    const disc=(p,c,d,depth,offset)=>{
      const piece=cylinder(p,c,0,0,offset,d,d,depth,software?10:32);
      piece.rotation.x=Math.PI/2;
    };
    const teeth=face?12:software?8:16;
    disc(dial,brass,r,.13,0);
    disc(dial,face?bright('#ffda88'):iron,r*.84,.13,.024);
    const ticks=batch(dial);
    for(let i=0;i<teeth;i++){
      const angle=i*tau/teeth, radius=(face?.731:1.014)*r;
      ticks.stamp('box',face?timber:brass,Math.sin(angle)*radius,Math.cos(angle)*radius,face?.106:0,
        r*(face?.052:.17),r*(face?.128:.216),face?.024:.097,0,0,-angle);
      if(!face&&i%2===0)ticks.stamp('box',brass,Math.sin(angle)*r*.43,Math.cos(angle)*r*.43,.093,r*.072,r*.876,.052,0,0,-angle);
    }
    ticks.flush();
    const hands=face?group(mount):dial;
    if(face) {
      box(hands,iron,-r*.133,r*.14,.14,r*.066,r*.47,.043).rotation.z=.758;
      box(hands,iron,r*.268,r*.176,.138,r*.049,r*.736,.041).rotation.z=-.966;
      halo(mount,0,0,.27,r*3,'#fbb353',.49);
    }
    disc(dial,iron,r*.179,.14,.15);
    disc(dial,gold,r*.093,.14,.187);
    wheels.push({hands,speed:face?-.047:(wheels.length%2?-.175:.175)/r});
    if(z>0)cutaways.push({node:mount,radius:r*1.15,height:r*1.4});
  }
  if(clock){
    for(const x of [3,8,13,18,22]) {
      shapes.stamp('box','#233448',x,1.195,.28,2.66,4.077,.82);
      trim.stamp('box',brass,x,3.27,.28,2.774,.144,.9);
      if(!software||x===13)wheel(x,2,.82,1.072,true);
    }
    for(const [x,z] of [[8.5,3],[16.5,6],[8.5,11],[16.5,14],[4,8.5],[21,8.5]]) {
      lamp(x,z,1.48);
      if(!software) {
        wheel(x,.89,z+.23,.565);
        wheel(x+.881,.627,z+.24,.357);
        for(const dir of [-1,1]){
          trim.stamp('post',brass,x+dir*.31,1.18,z-.18,.094,1.516,.1);
          shine.stamp('post','#5fcbd8',x+dir*.31,1.31,z-.18,.114,.442,.114);
        }
      }
    }
    // The four rain wells sit inside the authored pools. Their brass hoops
    // frame the upward flow and leave the central gallery walkable.
    for (const z of [6,11]) for (const x of [11,14]) {
      if(!software) {
        const light=new T.PointLight('#41d7ff',3.33,3.65,1.42);
        light.position.set(x,.87,z);fixed.add(light);
        halo(fixed,x,.36,z,3,'#55d2ff',.69);
      }
      // Leave a low rim and a spring when the tall frame would cover a
      // traveler. Keep its geometry outside the permanently packed walls.
      const frame=group(scenery,x,0,z);
      const rods=batch(frame), tips=batch(frame,{unlit:true,cast:false});
      wells.push(frame);
      cutaways.push({node:frame,radius:1.04,height:2.72});
      const torus=geometry('TorusGeometry',.701,.048,5,20);
      part(fixed,torus,kit.material(brass),x,.14,z).rotation.x=Math.PI/2;
      part(frame,torus,kit.material(brass),0,2.41,0).rotation.x=Math.PI/2;
      for(let n=0;n<4;n++) {
        const a=n*Math.PI/2+Math.PI/4;
        const X=.69*Math.cos(a),Z=.69*Math.sin(a);
        rods.stamp('post',iron,X,1.261,Z,.052,2.3,.073);
        tips.stamp('flower','#7af9fe',X,2.54,Z,.109,.174,.109);
      }
      if(software) {
        shine.stamp('post','#5dd6ef',x,.066,z,.609,.14,.609);
        tips.stamp('pine','#5dd6ef',0,.672,0,.327,1.196,.327);
        tips.stamp('pine','#b4f4ff',0,1.875,0,.264,1.22,.264,Math.PI);
      }
      rods.flush();tips.flush();
    }
    for(let x=0;x<width;x+=3){
      if(!software) {
        const h=1.4+rng()*2.7;
        shapes.stamp('box','#283448',x,.14,-2.5,3.5,h,3.1);
        for(let k=-2;k<=2;k++) {
          const top=h*.37+1+rng()*2.81;
          trim.stamp('post','#875540',x+k*.48,top/2,-1.86,.169,top,.2);
          trim.stamp('post',brass,x+k*.48,top,-1.86,.23,.21,.23);
        }
      }
    }
    for(const x of [1.5,6.5,11.5,15.5,18.5,23.5])lamp(x,8.44,1.27);
  }
  if(vigil) {
    // Each lantern has its own inlaid wind rose, visible even before
    // ignition. Thin rays keep the grid and illuminated movement area legible.
    if(!software)for(const item of game.interactables || []) {
      if(item.art!=='lantern')continue;
      const {x,y}=item.position, cx=x+.5, cz=y+.5;
      const circle=part(fixed,geometry('RingGeometry',.721,.745,40),bright('#d8b184'),cx,.023,cz);
      circle.rotation.x=-Math.PI/2;
      for(let n=0;n<16;n++){
        const a=n*Math.PI/8, dx=Math.sin(a), dz=Math.cos(a);
        const r=n%2?.815:.924;
        trim.stamp('flower',n%2?'#dad8ca':'#ffbd69',cx+r*dx,.023,cz+r*dz,.061,.014,n%4===0?.412:n%2?.092:.231,0,a,0);
        if(n%2===0)shine.stamp('flower','#ffe3a4',cx+.583*dx,.029,cz+.583*dz,.039,.012,.039);
      }
    }
    // The sheltered side of each terrace catches alpine grass and blooms.
    if(!software)for(const bank of [6,11,16,21])for(let j=3;j<=13;j++) {
      if([5,8,11].includes(j))continue;
      const x=bank+([6,16].includes(bank)?.901:.099),z=j+.5;
      for(let i=0;i<10;i++){
        const p=x+(rng()-.5)*.29,q=z+rng()-.5;
        trim.stamp('reed',pick(['#69a1ab','#58a1ae','#7489ab']),p,.038,q,.033,.067+rng()*.196,.031,.11,rng()*tau,.306);
        if(i%4===0)trim.stamp('flower',pick(['#dbb7e8','#ffe4ab','#b08bce']),p,.16,q,.081,.076,.065,.252,rng(),.192);
      }
    }
    // A broken rampart between terraces exposes the cloud deck below.
    for(const x of [6.77,11.21,16.77,21.21])for(const z of [4.84,11.96]) {
      lamp(x,z,1.428);
      for(const dx of [-1,1])trim.stamp('reed','#ab5062',x+dx*.21,.969,z,.048,.77,.27,.116,.29,.13*dx);
    }
    for(const x of [2.5,13.5,24.5]) {
      const z=x===13.5?2.64:.61;
      const g=group(scenery,x,0,z);
      const b=batch(g);
      for(let n=0;n<3;n++) {
        const y=.69+n*1.26,w=1.156-n*.198;
        b.stamp('post','#514a6b',0,y,0,w*.723,1.38,w*.729);
        b.stamp('post',brass,0,y+.42,0,w*.787,.091,w*.8);
        b.stamp('pine','#346176',0,y+.974,0,w*1.166,.95,w*1.166);
        cylinder(g,bright('#ffba67'),0,y+.108,0,w*.75,w*.763,.46,6);
        if(!software)for(let i=0;i<6;i++){
          const a=i*tau/6;
          b.stamp('post',timber,Math.sin(a)*w*.724,y,Math.cos(a)*w*.724,.066,1.104,.071);
        }
      }
      b.stamp('flower',gold,0,4.846,0,.097,.447,.097);
      b.flush();
      halo(g,0,2.4,.62,2.67,'#ffba70',.58);
      cutaways.push({node:g,radius:1.24,height:4.8});
    }
    if(!software)for(let i=0;i<(lowPower?41:86);i++){
      const a=i*2.4, radius=1.19+rng()*1.19;
      const x=width/2+Math.cos(a)*radius*width*.54, z=height/2+Math.sin(a)*radius*height*.56;
      const h=2+rng()*7, y=-5+rng()*2;
      shapes.stamp('pine',pick(['#434671','#3f3562','#313759']),x,y,z,2.7,h*1.56,2.69,0,a,.086);
      trim.stamp('pine','#938cb1',x+.05,y+h*.707,z,.597,h*.358,.598,0,a,.083);
      for(let j=0;j<4;j++)shine.stamp('flower','#f8b568',x+rng(),y+h*.42,z+.93+rng()*.27,.055,.063,.049);
    }
  }
  // Only the authored climb is marked. No passable bridge is added here.
  for(const {from,to} of game.traversals||[]) {
    const span=to.x-from.x, z=from.y+.5, x=from.x+.5;
    if(span<1 || from.y!==to.y)continue;
    for(const side of [-1,1]) {
      trim.stamp('box',timber,x+span*.5,.871,z+.194*side,span-.38,.077,.074);
      for(const end of [x+.36,x+span-.36])trim.stamp('post',brass,end,.46,z+.194*side,.05,.86,.05);
    }
    for(let n=0;n<span*3-1;n++)trim.stamp('box',gold,x+.392+n*(span-.784)/(span*3-2),.919,z,.068,.058,.472);
  }
  shapes.flush();trim.flush();shine.flush();pack(fixed);

  // One animated instance batch. The rain rises until the release valve is
  // opened. The orchard sheds leaves and highland gusts carry the sky seeds.
  let rainReleased=false, motes;
  if(!software){
    const count=clock?128:lowPower?93:179;
    motes=own(new T.InstancedMesh(geometry('OctahedronGeometry',1,0),bright(clock?'#90ecff':orchard?'#ffd184':'#c9dbff'),count));
    motes.frustumCulled=false;
    world.add(motes);
    for(let n=0;n<count;n++){
      const well=clock?wells[n%wells.length]:null;
      const x=well?well.position.x:rng()*width;
      const z=well?well.position.z:rng()*height;
      particles.push({x,z,well,s:rng(),a:rng()*tau,v:.58+rng()*.88});
    }
  }
  const point=new T.Object3D();
  function tick(t) {
    for(const w of wheels)w.hands.rotation.z=w.speed*t;
    for(let n=0;n<particles.length;n++) {
      const {x,z,well,s,a,v}=particles[n], f=(s+t*(clock?.47:.116)*v)%1;
      const size=.018+.028*s;
      if(clock){
        const radius=.074+.435*Math.abs(Math.cos(f*Math.PI));
        const angle=a+f*tau;
        const height=well.visible?2.348:.36;
        point.position.set(x+radius*Math.cos(angle),.06+height*(rainReleased?1-f:f),z+radius*Math.sin(angle));
        point.scale.set(.016,.106*v,.016);
      } else if(orchard){
        point.position.set(x+.62*Math.cos(a+t*v),3.5-3.56*f,z+.38*Math.sin(a+t));
        point.rotation.set(t*v,a+t,t*.36);
        point.scale.set(size,.008,size*.617);
      } else {
        point.position.set(x-2+4*f,.39+2.14*s+.52*Math.sin(a+t*.78),z+.65*Math.sin(a+t*.49));
        point.rotation.z=.27*Math.sin(t*.71+a);
        point.scale.set(size*1.97,.022,.013).multiplyScalar(Math.sin(f*Math.PI));
      }
      point.updateMatrix();motes.setMatrixAt(n,point.matrix);
    }
    if(motes)motes.instanceMatrix.needsUpdate=true;
  }
  return {
    tick,
    sync(next) { rainReleased=clock&&next.objectives.some(o=>o.id==='p2-release'&&o.complete); },
    diagnostics:()=>({episode:id,bridges:bridges.length,lanterns:lamps.length,fruitTrees:trees.length,
      clockworks:wheels.length,weather:clock?(rainReleased?'rain':'rising-rain'):orchard?'falling-leaves':'sky-seeds'}),
  };
}
