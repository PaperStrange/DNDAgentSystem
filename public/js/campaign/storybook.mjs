import { crossingState, mooring } from './moments.mjs';
// Original live storybook art, MIT. No raster scene, external assets, filters,
// input listeners or state mutation. All objects retain the shared grid anchor.
export const STORYBOOK_ART = Object.freeze({ id:'storybook', name:'Painted storybook', source:'Original Canvas2D geometry', license:'MIT', status:'comparison-prototype' });
const C={ink:'#233538',grass:'#738263',water:'#386b79',cream:'#f7e4b5'};
const tileCache=new Map(), sceneryCache=new Map();
function cachedCanvas(cache,key,width,height,paint,limit){
 if(typeof globalThis.OffscreenCanvas!=='function')return null;
 if(cache.has(key))return cache.get(key);
 const canvas=new OffscreenCanvas(Math.ceil(width),Math.ceil(height));paint(canvas.getContext('2d'));
 cache.set(key,canvas);if(cache.size>limit)cache.delete(cache.keys().next().value);return canvas;
}
const noise=(x,y,n=0)=>{let k=Math.imul((x|0)+19,374761393)^Math.imul((y|0)+31,668265263)^Math.imul(n+7,1274126177);k=Math.imul(k^(k>>>13),1274126177);return((k^(k>>>16))>>>0)/4294967296;};
function oval(c,x,y,rx,ry,color,angle=0){c.beginPath();c.ellipse(x,y,Math.max(0,rx),Math.max(0,ry),angle,0,Math.PI*2);c.fillStyle=color;c.fill();}
function line(c,points,color,width=1){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.lineJoin='round';c.stroke();}
function poly(c,points,color,outline){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=color;c.fill();if(outline){c.strokeStyle=outline;c.lineWidth=1.5;c.lineJoin='round';c.stroke();}}
function path(c,color,draw,outline,width=1.5){c.beginPath();draw(c);c.fillStyle=color;c.fill();if(outline){c.strokeStyle=outline;c.lineWidth=width;c.stroke();}}
function wash(c,x,y,r,color){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'#00000000');oval(c,x,y,r,r,g);}
function local(c,x,y,size,draw){if(!Number.isFinite(size)||size<=0)return;c.save();c.translate(x,y);c.scale(size/100,size/100);draw();c.restore();}
function shadow(c,x=52,y=85,rx=31,ry=10){oval(c,x+7,y+3,rx+3,ry+3,'#132e2c16');oval(c,x,y,rx,ry,'#162e314d');}
function wood(c,x,y,w,h,vertical=false){
  c.fillStyle='#493f36';c.fillRect(x+2,y+4,w,h);const g=c.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,'#bca17a');g.addColorStop(.5,'#947652');g.addColorStop(1,'#71583f');c.fillStyle=g;c.fillRect(x,y,w,h);
  for(let i=0;i<(vertical?w:h);i+=8){if(vertical){line(c,[[x+i,y],[x+i,y+h]],'#564834',1.2);line(c,[[x+i+2,y+2],[x+i+2,y+h-2]],'#d2b78a88',.8);}else{line(c,[[x,y+i],[x+w,y+i]],'#594a37',1.2);line(c,[[x+1,y+i+2],[x+w-1,y+i+2]],'#d2b78a88',.8);}}
}
function lantern(c,x,y,scale=1){c.save();c.translate(x,y);c.scale(scale,scale);wash(c,0,0,26,'#ffbd5460');line(c,[[0,-19],[0,-14]],'#3e3431',3);path(c,'#d8a653',p=>{p.moveTo(-10,-8);p.quadraticCurveTo(0,-18,10,-8);p.closePath();},'#443f32');poly(c,[[-9,-7],[9,-7],[7,13],[-7,13]],'#ffda82','#61462f');poly(c,[[-5,-5],[5,-5],[4,11],[-4,11]],'#fff0bc');line(c,[[-9,13],[9,13]],'#6a4930',3);c.restore();}
function flame(c,x,y,size,time=0){
  wash(c,x,y,size*1.9,'#ffd47944');const sway=Math.sin(time/470)*size*.08;
  path(c,'#bd6037',p=>{p.moveTo(x-size*.6,y+size*.4);p.bezierCurveTo(x-size,y-size*.3,x-size*.1,y-size*.6,x+sway,y-size);p.bezierCurveTo(x+size*.1,y-size*.3,x+size,y-size*.1,x+size*.5,y+size*.4);p.closePath();});
  path(c,'#f5ad51',p=>{p.moveTo(x-size*.4,y+size*.35);p.quadraticCurveTo(x-size*.2,y-size*.3,x+sway,y-size*.75);p.quadraticCurveTo(x+size*.65,y+size*.1,x+size*.25,y+size*.45);p.closePath();});oval(c,x,y+size*.2,size*.22,size*.35,'#fff0aa');
}
function rock(c,x,y,r,seed=0){shadow(c,x+2,y+r*.65,r*.95,r*.25);poly(c,[[x-r,y],[x-r*.55,y-r*.65],[x+r*.25,y-r],[x+r,y-r*.35],[x+r*.8,y+r*.45],[x-r*.4,y+r*.5]],'#697d78','#384c4a');poly(c,[[x-r,y],[x-r*.55,y-r*.65],[x+r*.25,y-r],[x+r*.62,y-r*.15],[x-r*.2,y+r*.05]],'#a5ae91');poly(c,[[x+r*.62,y-r*.15],[x+r,y-r*.35],[x+r*.8,y+r*.45],[x-r*.4,y+r*.5],[x-r*.2,y+r*.05]],'#536c68');line(c,[[x-r*.5,y-r*.6],[x+r*.25,y-r*.9]],'#d6cfaa',1.6);if(seed%2)oval(c,x-r*.35,y-r*.5,r*.4,r*.17,'#6e8a53');}
function canopy(c,x,y,r,seed){
  shadow(c,x+r*.2,y+r*.5,r,r*.45);line(c,[[x,y+r*.6],[x-r*.08,y-r*.25]],'#64503d',r*.15);
  for(let i=0;i<9;i++){const a=i*2.4+seed,leaf=r*(.42+noise(seed,i)*.19);oval(c,x+Math.cos(a)*r*.48,y+Math.sin(a)*r*.36,leaf,leaf*.8,i<4?'#254d40':'#386647');}
  for(let i=0;i<6;i++){
   const cx=x+(noise(seed,i,2)-.5)*r*.9,cy=y+(noise(seed,i,4)-.5)*r*.6-r*.2,rr=r*(.35+noise(seed,i,5)*.24);
   const g=c.createRadialGradient(cx-rr*.3,cy-rr*.4,rr*.05,cx,cy,rr);g.addColorStop(0,i%2?'#a4b67a':'#85a66b');g.addColorStop(.5,'#638858');g.addColorStop(1,'#376248');
   const points=[];for(let j=0;j<16;j++){const a=j*Math.PI/8,edge=.82+noise(seed+i,j,8)*.2;points.push([cx+Math.cos(a)*rr*edge,cy+Math.sin(a)*rr*.8*edge]);}
   poly(c,points,g);
  }
  for(let i=0;i<23;i++){const dx=(noise(seed,i,1)-.5)*r*1.5,dy=(noise(seed,i,2)-.5)*r*1.15;oval(c,x+dx,y+dy-r*.2,r*(.035+noise(seed,i,3)*.08),r*.025,i%3?'#d2d99455':'#233f3855',-.45);}
}

/** Current terrain/landmark geometry; the caller supplies its real grid cell. */
export function drawStorybookTile(ctx,id,x,y,size,{time=0,reducedMotion=false,episode='crossing-light',cache=true}={}){
 const tx=Math.round(x/size),ty=Math.round(y/size),seed=Math.floor(noise(tx,ty)*10000),still=reducedMotion?0:time;
 if(cache&&['floor','grass','meadow','highland','paving','wall','tree','civic-wall','cliff'].includes(id)&&Number.isFinite(size)&&size>0){
  const image=cachedCanvas(tileCache,[id,episode,tx,ty,size].join(':'),size,size,c=>{c.translate(-x,-y);drawStorybookTile(c,id,x,y,size,{time,reducedMotion,episode,cache:false});},600);
  if(image){ctx.drawImage(image,x,y,size,size);return;}
 }
 local(ctx,x,y,size,()=>{
  if(['floor','grass','meadow','highland','paving','wall','tree','civic-wall','cliff','water','bridge'].includes(id)){
   ctx.save();ctx.beginPath();ctx.rect(0,0,100,100);ctx.clip();const indoor=episode==='rain-clockhouse';ctx.fillStyle=['water','bridge'].includes(id)?C.water:['wall','tree','civic-wall','cliff'].includes(id)?'#3b5745':indoor?'#a39d83':episode==='sky-seed-vigil'?'#858f79':C.grass;ctx.fillRect(0,0,100,100);
   if(id==='water'||id==='bridge'){
    const g=ctx.createLinearGradient(0,0,100,0);g.addColorStop(0,'#204d5f');g.addColorStop(.45,'#477e87');g.addColorStop(1,'#294e68');ctx.fillStyle=g;ctx.fillRect(0,0,100,100);
    for(let i=0;i<8;i++){const yy=noise(tx,ty,i)*100,xx=noise(tx,ty,i+19)*85,s=Math.sin(still/1400+i+ty)*3;path(ctx,i%3?'#b3d2c42b':'#172f4033',p=>{p.moveTo(xx+s,yy);p.quadraticCurveTo(xx+9,yy-2,xx+18,yy);p.quadraticCurveTo(xx+7,yy+2,xx+s,yy);});}
    if(id==='bridge'){wood(ctx,-1,12,102,75);line(ctx,[[0,16],[100,16]],'#e1c59a',2);line(ctx,[[0,83],[100,83]],'#d7b785',2);}
   }else{
    for(let i=0;i<8;i++)oval(ctx,noise(tx,ty,i)*130-15,noise(tx,ty,i+17)*130-15,15+noise(tx,ty,i+31)*30,5+noise(tx,ty,i+41)*11,i%2?'#c5c38b0c':'#2d4c3e0d',-.28);
    if(indoor){for(let i=0;i<3;i++)line(ctx,[[0,i*37+7],[100,i*37+7]],'#4c665b30',1);line(ctx,[[48,0],[48,100]],'#d5c8a440',1);}
    else for(let i=0;i<6;i++){const px=8+noise(tx,ty,i+11)*84,py=10+noise(tx,ty,i+23)*80;line(ctx,[[px-2,py+4],[px,py-1],[px+2,py+3]],i%2?'#c7c88b35':'#354f4033',.9);if(seed%13===0&&i<2)oval(ctx,px+3,py-1,1.7,1.2,'#ecce8755');}
   }ctx.restore();return;
  }
  if(['campfire','brazier'].includes(id)){shadow(ctx,50,78,32,10);for(let i=0;i<7;i++){const a=i*Math.PI*2/7;oval(ctx,50+Math.cos(a)*23,75+Math.sin(a)*9,8,5,'#9ba393');}line(ctx,[[32,77],[67,66]],'#68503b',8);line(ctx,[[34,65],[68,78]],'#96704a',7);if(id==='brazier'){poly(ctx,[[26,61],[73,61],[66,79],[34,79]],'#48504b','#263b3b');line(ctx,[[35,78],[30,90]],'#394841',4);line(ctx,[[65,78],[71,90]],'#394841',4);}flame(ctx,50,57,26,still);return;}
  if(['lantern','beacon','waypost'].includes(id)){shadow(ctx);line(ctx,[[48,88],[48,16],[66,16]],'#493c30',7);line(ctx,[[45,87],[45,18],[65,18]],'#b18b59',2);if(id==='waypost'){wood(ctx,17,31,52,14);poly(ctx,[[69,31],[81,38],[69,45]],'#b99b6d');}else lantern(ctx,66,35,.85);rock(ctx,47,87,11,seed);return;}
  if(['stairs','rubble','ruins','handholds'].includes(id)){for(let i=0;i<3;i++)rock(ctx,32+i*16,69-i*13,20-i*2,seed+i);return;}
  if(id==='watermarks'){shadow(ctx);wood(ctx,44,13,12,77,true);for(let i=0;i<5;i++)line(ctx,[[45,28+i*10],[53+(i%2)*6,28+i*10]],'#e9d7ae',2);rock(ctx,44,84,13);return;}
  if(id==='root-braid'){shadow(ctx);for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(17+i*3,83);ctx.bezierCurveTo(83,49,-10,62,55+i*6,24);ctx.strokeStyle=['#64553b','#a48c52','#d0b876'][i%3];ctx.lineWidth=7-i;ctx.stroke();}for(let i=0;i<4;i++)oval(ctx,44+i*8,33+i*7,10,4,'#759450',-.8);return;}
  if(id==='orchard'){canopy(ctx,50,40,32,seed);for(let i=0;i<4;i++)oval(ctx,30+i*13,34+(i%2)*14,4,5,'#dfb55a');return;}
  if(id==='seed'){shadow(ctx);path(ctx,'#a88d54',p=>{p.moveTo(50,17);p.bezierCurveTo(16,31,13,74,49,86);p.bezierCurveTo(83,77,85,36,50,17);},'#504e39',2);path(ctx,'#d9c68c',p=>{p.moveTo(49,22);p.bezierCurveTo(28,36,29,63,49,80);p.bezierCurveTo(57,58,59,40,49,22);});line(ctx,[[49,22],[49,81]],'#746540',2);wood(ctx,37,49,28,9);oval(ctx,51,55,4,5,'#e3bc67');return;}
  if(id==='signal-drum'||id==='clock'){shadow(ctx);poly(ctx,[[24,39],[77,39],[72,76],[30,76]],'#885c47','#493c34');oval(ctx,50,39,28,12,'#e7d2a5');oval(ctx,50,39,21,7,'#bca67b');line(ctx,[[30,48],[35,72],[45,48],[56,72],[68,48]],'#e0b877',2);line(ctx,[[22,25],[66,52]],'#69513b',4);return;}
  if(id==='valve'){shadow(ctx);wood(ctx,42,49,17,36,true);ctx.strokeStyle='#b7794f';ctx.lineWidth=6;ctx.beginPath();ctx.ellipse(50,43,25,25,0,0,Math.PI*2);ctx.stroke();for(let i=0;i<4;i++){const a=i*Math.PI/2;line(ctx,[[50,43],[50+Math.cos(a)*24,43+Math.sin(a)*24]],'#e1b075',4);}oval(ctx,50,43,7,7,'#6b6151');return;}
  if(id==='night-window'){shadow(ctx);path(ctx,'#c4b899',p=>{p.moveTo(20,87);p.lineTo(20,38);p.quadraticCurveTo(50,-4,80,38);p.lineTo(80,87);p.closePath();},'#5a655c',3);path(ctx,'#30576f',p=>{p.moveTo(29,79);p.lineTo(29,39);p.quadraticCurveTo(50,10,71,39);p.lineTo(71,79);p.closePath();});oval(ctx,53,40,9,10,'#e9d9a6');line(ctx,[[50,24],[50,79]],'#d1b78e',4);line(ctx,[[29,55],[71,55]],'#d1b78e',4);return;}
  if(id==='ladder'){for(const xx of[30,69])line(ctx,[[xx,85],[xx,13]],'#9d7e51',6);for(let yy=23;yy<85;yy+=14)line(ctx,[[30,yy],[69,yy]],'#c8a978',4);return;}
  if(id==='reeds'){for(let i=0;i<7;i++){const xx=20+i*9;line(ctx,[[xx,89],[xx-5,37-noise(tx,ty,i)*14]],'#77875b',2);line(ctx,[[xx-5,36],[xx-7,23]],'#b19562',5);}return;}
  if(id==='tent'){shadow(ctx,54,86,39,11);poly(ctx,[[7,81],[43,14],[92,79]],'#b4a078','#544d3c');poly(ctx,[[43,14],[44,78],[92,79]],'#dfc899');poly(ctx,[[18,79],[43,37],[44,78]],'#4e5947');line(ctx,[[42,13],[42,82]],'#ecdbaf',2);return;}
  shadow(ctx);wood(ctx,22,35,55,45);line(ctx,[[25,39],[72,77]],'#d5b283',4);line(ctx,[[72,39],[25,77]],'#d5b283',4);
 });
}

const PEOPLE=Object.freeze({fighter:{coat:'#416b82',shade:'#2e455b',skin:'#d3a07d',hair:'#45352e'},rogue:{coat:'#8d5658',shade:'#513d4d',skin:'#cfa989',hair:'#332f33'},cleric:{coat:'#e1cf9a',shade:'#9d956e',skin:'#b77f5f',hair:'#d8d1b8'},keeper:{coat:'#ab885b',shade:'#675840',skin:'#cca07a',hair:'#d3d1bb'},grower:{coat:'#789263',shade:'#485e45',skin:'#a57555',hair:'#594332'},rafter:{coat:'#67919b',shade:'#3b6071',skin:'#d1a27b',hair:'#5e4231'},scholar:{coat:'#9488a2',shade:'#635a79',skin:'#b58164',hair:'#d5c6a5'},mender:{coat:'#ad7f88',shade:'#6d4d61',skin:'#deb18c',hair:'#5c3e31'},warden:{coat:'#a77351',shade:'#64513f',skin:'#99684d',hair:'#353731'}});
function bow(c,x,y){c.beginPath();c.moveTo(x-3,y-24);c.quadraticCurveTo(x+15,y,x-2,y+20);c.strokeStyle='#c2a16b';c.lineWidth=3;c.stroke();line(c,[[x-3,y-24],[x-2,y+20]],'#e0d3b9',.8);}
function person(c,preset,frame){
 const p=Object.hasOwn(PEOPLE,preset)?PEOPLE[preset]:PEOPLE.keeper;shadow(c,51,87,27,8);c.save();c.translate(0,frame?-.6:0);
 path(c,p.shade,q=>{q.moveTo(35,35);q.quadraticCurveTo(22,50,17,80);q.quadraticCurveTo(40,96,76,81);q.quadraticCurveTo(69,46,61,36);q.closePath();},'#283b3b',1.6);
 poly(c,[[33,69],[45,68],[43,88],[27,90]],'#394347');poly(c,[[52,68],[64,68],[70,87],[54,88]],'#303f43');
 path(c,p.coat,q=>{q.moveTo(35,37);q.quadraticCurveTo(47,31,61,38);q.quadraticCurveTo(72,52,66,75);q.quadraticCurveTo(51,82,31,73);q.quadraticCurveTo(29,53,35,37);},'#32423d');
 path(c,'#ffffff16',q=>{q.moveTo(35,39);q.quadraticCurveTo(43,40,45,75);q.lineTo(33,72);q.closePath();});line(c,[[32,70],[65,70]],'#69543b',5);oval(c,49,70,4,4,'#d8b475');
 path(c,p.shade,q=>{q.moveTo(34,39);q.quadraticCurveTo(18,45,23,62);q.lineTo(31,64);q.quadraticCurveTo(28,50,39,49);q.closePath();},'#34413c');oval(c,27,64,5,6,p.skin);
 path(c,p.coat,q=>{q.moveTo(59,40);q.quadraticCurveTo(72,41,77,56);q.lineTo(70,62);q.lineTo(59,49);q.closePath();},'#34413c');oval(c,74,60,5,5,p.skin);
 oval(c,49,29,14,17,p.hair);path(c,p.skin,q=>{q.moveTo(38,20);q.quadraticCurveTo(57,15,61,28);q.lineTo(64,32);q.lineTo(59,35);q.quadraticCurveTo(57,44,47,42);q.quadraticCurveTo(37,37,38,20);},'#6a5545',1);
 oval(c,38,30,3.5,4,p.skin);line(c,[[50,28],[57,28]],'#3c3932',1.7);oval(c,55,30,1.3,1.8,'#253d3b');line(c,[[53,37],[58,36]],'#976a51',1);path(c,p.hair,q=>{q.moveTo(34,27);q.quadraticCurveTo(30,8,49,9);q.quadraticCurveTo(66,9,62,24);q.quadraticCurveTo(55,16,48,21);q.lineTo(40,17);q.lineTo(39,31);q.closePath();});
 if(preset==='fighter'){
  poly(c,[[36,43],[60,43],[63,63],[37,66]],'#8ba1a5','#405766');poly(c,[[39,45],[47,44],[46,61],[39,62]],'#c3cfbd');line(c,[[51,45],[53,62]],'#577585',2);poly(c,[[24,45],[35,43],[38,52],[23,55]],'#afbbb3','#48616b');poly(c,[[61,42],[70,46],[73,53],[61,52]],'#a4b5b0','#48616b');
  line(c,[[74,69],[89,30]],'#4e5050',5);poly(c,[[78,57],[88,23],[91,16],[93,25],[81,59]],'#e0e2cb','#5c7278');line(c,[[71,57],[85,63]],'#d9b679',4);line(c,[[75,61],[71,72]],'#6c4c35',4);
 }else if(preset==='rogue'){
  path(c,p.coat,q=>{q.moveTo(30,32);q.quadraticCurveTo(28,7,46,5);q.quadraticCurveTo(66,6,67,27);q.lineTo(60,22);q.quadraticCurveTo(49,11,38,25);q.lineTo(38,37);q.closePath();},'#473f40');line(c,[[38,42],[65,36],[71,44],[43,48]],'#c29278',5);line(c,[[36,51],[64,66]],'#d1ac7b',3);bow(c,80,65);poly(c,[[23,66],[15,81],[19,86],[28,69]],'#d8ded1','#4e666b');line(c,[[21,68],[29,73]],'#ae8c54',3);
 }else if(preset==='cleric'){
  poly(c,[[37,45],[45,46],[46,78],[37,76]],'#f4e5ba');poly(c,[[56,44],[63,44],[65,75],[57,79]],'#f4e5ba');line(c,[[50,48],[50,58]],'#b38b48',2.5);line(c,[[46,52],[54,52]],'#b38b48',2.5);line(c,[[77,81],[77,28]],'#6a4f37',4);oval(c,77,28,8,10,'#b8a16f');line(c,[[77,20],[77,36]],'#eddbab',2);oval(c,29,61,11,16,'#8d815c');oval(c,27,59,9,13,'#c2b182');oval(c,27,59,3,4,'#77674a');
 }else if(preset==='grower'||preset==='warden'){
  oval(c,48,16,23,6,'#bda272');path(c,'#d2bb81',q=>{q.moveTo(34,15);q.lineTo(38,2);q.quadraticCurveTo(48,-1,58,4);q.lineTo(64,16);q.closePath();},'#81734f');line(c,[[35,13],[62,15]],'#776d4b',3);line(c,[[76,80],[76,28]],'#88734b',3);if(preset==='grower'){oval(c,76,70,12,8,'#a48c5f');line(c,[[65,68],[68,60],[83,60],[87,68]],'#bba678',2);}
 }else if(preset==='keeper'){
  path(c,'#d1cdb6',q=>{q.moveTo(40,32);q.quadraticCurveTo(49,41,61,34);q.quadraticCurveTo(59,52,48,52);q.quadraticCurveTo(39,44,40,32);});line(c,[[74,60],[82,55]],'#755f42',2);lantern(c,84,72,.45);
 }else if(preset==='mender'){poly(c,[[39,50],[59,47],[68,76],[35,78]],'#d8c99f');line(c,[[41,52],[58,50]],'#927e66',1);oval(c,48,66,7,6,'#a88068');line(c,[[74,57],[84,51]],'#ddccb0',3);
 }else if(preset==='scholar'){wood(c,57,53,22,24);poly(c,[[58,54],[73,51],[74,73],[59,77]],'#e2cca0');line(c,[[53,29],[58,29]],'#baad91',3);line(c,[[78,50],[81,34]],'#d2c5a0',2);
 }else if(preset==='rafter'){line(c,[[76,83],[76,15]],'#a68a5a',5);poly(c,[[71,12],[81,12],[82,29],[70,29]],'#c1a775');line(c,[[37,47],[63,47]],'#d4caa7',5);line(c,[[37,55],[65,55]],'#d4caa7',4);}
 c.restore();
}
function creature(c,preset,frame){
 shadow(c,53,83,31,9);
 if(preset==='wickling'){for(let i=0;i<6;i++){const a=i*.9;line(c,[[47,78],[28+Math.cos(a)*21,52+Math.sin(a)*19]],'#747b4d',3);}flame(c,50,49,31,frame*380);oval(c,40,48,3,4,'#513c2d');oval(c,57,46,3,4,'#513c2d');line(c,[[45,59],[52,61],[57,57]],'#805039',2);
 }else if(preset==='bramble_knot'){for(let i=0;i<7;i++){const a=i*2.2;line(c,[[50,67],[50+Math.cos(a)*36,55+Math.sin(a)*27]],'#705e3c',6);}rock(c,50,54,25,1);for(let i=0;i<6;i++)oval(c,31+i*7,28+(i%2)*11,13,6,'#92a564',-.5);oval(c,42,53,3,3,'#e4cd78');oval(c,59,52,3,3,'#e4cd78');
 }else if(preset==='amber_beetle'){for(let i=0;i<3;i++){line(c,[[36,44+i*12],[17,39+i*16],[12,48+i*16]],'#5b5540',4);line(c,[[65,44+i*12],[84,39+i*16],[90,48+i*16]],'#5b5540',4);}oval(c,50,56,29,32,'#716242');const g=c.createLinearGradient(28,20,73,80);g.addColorStop(0,'#eed18b');g.addColorStop(.5,'#b7904e');g.addColorStop(1,'#79592f');oval(c,48,53,25,29,g);line(c,[[48,26],[49,80]],'#72532b',2);oval(c,39,40,7,12,'#fff3bc55',.3);oval(c,50,24,14,11,'#5a6450');oval(c,42,22,3,3,'#e9d8a0');oval(c,57,22,3,3,'#e9d8a0');
 }else if(preset==='rain_mote'||preset==='gale_ribbon'){for(let i=0;i<3;i++)path(c,preset==='rain_mote'?'#9bd7d9aa':'#d5dbc4bb',q=>{q.moveTo(18,30+i*15);q.bezierCurveTo(44,8+i*20,58,70+i*5,84,28+i*12);q.bezierCurveTo(61,90,37,57,18,30+i*15);});oval(c,46,43,3,4,'#335965');oval(c,62,45,3,4,'#335965');
 }else{const s=preset==='spindle_sentinel';line(c,[[35,64],[24,87]],'#7c7159',8);line(c,[[65,64],[76,87]],'#7c7159',8);poly(c,[[30,34],[67,30],[73,66],[48,76],[26,62]],s?'#78918a':'#b49b66','#3c5959');poly(c,[[30,34],[49,29],[48,66],[28,61]],s?'#a7ba9b':'#dfc58a');oval(c,49,24,19,16,'#b9b799');poly(c,[[31,24],[66,21],[64,30],[34,32]],'#435b5e');oval(c,43,26,3,3,'#f1d789');oval(c,57,25,3,3,'#f1d789');line(c,[[27,43],[15,68]],'#7f8b76',8);line(c,[[70,43],[82,66]],'#7f8b76',8);if(s){line(c,[[84,83],[84,18]],'#c8b17b',4);poly(c,[[78,20],[84,3],[90,20]],'#d6ddd0');}}
}
export function drawStorybookActor(ctx,{kind='player',preset='fighter',dead=false,frame=0}={},x,y,size){local(ctx,x,y,size,()=>{ctx.globalAlpha*=dead ? .38 : 1;if(dead){ctx.translate(50,76);ctx.rotate(-Math.PI/2);ctx.translate(-50,-76);}if(kind==='monster')creature(ctx,preset,frame);else person(ctx,preset,frame);});}

const isGround=cell=>cell!==undefined&&!['#','~','T','='].includes(cell);
function terrainClip(c,rows,size,predicate){c.beginPath();for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)if(predicate(rows[y][x],x,y))c.rect(x*size,y*size,size,size);c.clip();}
function route(rows,start,end){
 if(!start||!end)return[];const key=p=>p.x+','+p.y,queue=[start],parents=new Map([[key(start),null]]),points=new Map([[key(start),start]]);
 for(let i=0;i<queue.length;i++){const p=queue[i];if(p.x===end.x&&p.y===end.y){const out=[];for(let k=key(p);k;k=parents.get(k))out.push(points.get(k));return out.reverse();}for(const[dx,dy]of[[1,0],[0,-1],[-1,0],[0,1]]){const n={x:p.x+dx,y:p.y+dy},cell=rows[n.y]?.[n.x],k=key(n);if(cell===undefined||'#~T'.includes(cell)||parents.has(k))continue;parents.set(k,key(p));points.set(k,n);queue.push(n);}}return[];
}
function windingPaths(c,routes,size){
 c.beginPath();const patches=new Map();for(const points of routes){if(points.length<2)continue;c.moveTo((points[0].x+.5)*size,(points[0].y+.5)*size);for(let i=1;i<points.length;i++){const p=points[i],n=points[i+1]||p;c.quadraticCurveTo((p.x+.5)*size,(p.y+.5)*size,((p.x+n.x)/2+.5)*size,((p.y+n.y)/2+.5)*size);patches.set(p.x+','+p.y,p);}}
 c.lineCap='round';c.lineJoin='round';for(const[color,w]of[['#b7aa7d12',.85],['#b7aa7d19',.68],['#c0b18428',.5],['#c6b68b28',.32]]){c.strokeStyle=color;c.lineWidth=size*w;c.stroke();}
 for(const p of patches.values())for(let i=0;i<3;i++){const px=(p.x+.3+noise(p.x,p.y,i)*.4)*size,py=(p.y+.3+noise(p.x,p.y,i+8)*.4)*size;oval(c,px,py,size*(.025+noise(p.x,p.y,i+3)*.06),size*.025,i%2?'#e4d3ab30':'#54654822',-.2);}
}
/** Forest/boat masks cannot create obstacles or conceal a targetable ground cell. */
export function drawStorybookMapScenery(ctx,{episode='crossing-light',rows=[],tileSize:size=48,game,cache=true}={}){
 if(!rows.length||!(size>0))return;const width=rows[0].length*size,height=rows.length*size;ctx.save();
 const start=game?.map?.camp?.position||game?.map?.camp||(episode==='crossing-light'?{x:5,y:10}:null),targets=game?[...(game.npcs||[]),...(game.interactables||[])].map(a=>a.position):episode==='crossing-light'?[{x:4,y:3},{x:8,y:5},{x:18,y:3}]:[];
 if(cache){const key=JSON.stringify([episode,rows,size,start,targets,crossingState(game).ferry]),image=cachedCanvas(sceneryCache,key,width,height,c=>drawStorybookMapScenery(c,{episode,rows,tileSize:size,game,cache:false}),6);if(image){ctx.drawImage(image,0,0,width,height);ctx.restore();return;}}
 ctx.save();terrainClip(ctx,rows,size,isGround);windingPaths(ctx,targets.map(end=>route(rows,start,end)),size);ctx.restore();
 // Translucent cast shadows extend over the ground, while opaque trunks and
 // crowns remain inside blocked cells. The light comes from upper left.
 ctx.save();terrainClip(ctx,rows,size,isGround);
 for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)if((rows[y][x]==='#'||rows[y][x]==='T')&&[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>isGround(rows[y+dy]?.[x+dx]))){oval(ctx,(x+.75)*size,(y+.93)*size,size*.78,size*.51,'#163d3828',.45);oval(ctx,(x+.68)*size,(y+.85)*size,size*.55,size*.4,'#203d3220',.45);}
 ctx.restore();
 for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)if(rows[y][x]==='~')for(const dir of[-1,1])if(isGround(rows[y]?.[x+dir])){const bx=(x+(dir>0?1:0))*size;ctx.beginPath();ctx.moveTo(bx,y*size);for(let j=1;j<=8;j++)ctx.lineTo(bx-dir*(1+noise(x,y,j)*3),y*size+j*size/8);ctx.strokeStyle='#2d4945';ctx.lineWidth=size*.13;ctx.stroke();ctx.strokeStyle='#b2bc8b';ctx.lineWidth=size*.045;ctx.stroke();line(ctx,[[bx-dir*size*.12,y*size],[bx-dir*size*.12,(y+1)*size]],'#b4d6c35c',1);}
 ctx.save();terrainClip(ctx,rows,size,cell=>cell==='#'||cell==='T');
 for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)if(rows[y][x]==='#'||rows[y][x]==='T'){const seed=Math.floor(noise(x,y)*10000);if(episode==='rain-clockhouse')local(ctx,x*size,y*size,size,()=>rock(ctx,51,56,46,seed));else canopy(ctx,(x+.44+noise(x,y,1)*.2)*size,(y+.38+noise(x,y,2)*.25)*size,size*(.63+noise(x,y,3)*.16),seed);}
 if(episode==='crossing-light'&&rows[2]?.slice(6,9)==='###'&&rows[3]?.slice(6,9)==='###'){
  const x=6.1*size,y=2.07*size,w=2.78*size,h=1.8*size;ctx.fillStyle='#243f32';ctx.fillRect(x+size*.17,y+size*.35,w,h);wood(ctx,x+size*.12,y+size*.6,w-size*.24,h-size*.6);poly(ctx,[[x-size*.08,y+size*.56],[x+w*.5,y],[x+w+size*.07,y+size*.56],[x+w,y+size*.95],[x,y+size*.95]],'#9b7056','#4b4736');poly(ctx,[[x-size*.08,y+size*.56],[x+w*.5,y],[x+w*.49,y+size*.78],[x,y+size*.95]],'#c3996d');for(let i=1;i<6;i++)line(ctx,[[x+i*w/6,y+size*.52],[x+i*w/6-size*.12,y+size*.9]],'#715c49',1.2);ctx.fillStyle='#3d4236';ctx.fillRect(x+w*.43,y+size*.98,w*.22,h-size*.98);lantern(ctx,x+w*.26,y+size*1.25,size*.012);
 }ctx.restore();
 if(episode==='crossing-light')for(const boat of [mooring(rows),crossingState(game).ferry&&mooring(rows,true)]){
  if(!boat)continue;
  ctx.save();terrainClip(ctx,rows,size,cell=>cell==='~');ctx.translate((boat.x+.5)*size,(boat.y+boat.depth*.5)*size);ctx.scale(size/100,size/103);ctx.rotate(.025);shadow(ctx,8,50,31,91);path(ctx,'#d0aa72',p=>{p.moveTo(0,-85);p.bezierCurveTo(43,-52,41,42,0,85);p.bezierCurveTo(-40,42,-43,-52,0,-85);},'#3d4540',3);path(ctx,'#644f38',p=>{p.moveTo(0,-69);p.bezierCurveTo(29,-43,27,37,0,66);p.bezierCurveTo(-26,37,-29,-43,0,-69);},'#e2c28a',2);for(const yy of[-39,-5,32])wood(ctx,-24,yy,48,9);line(ctx,[[-23,-37],[26,56]],'#dfc58d',4);ctx.restore();
 }
 // Fine bank vegetation adds place without suggesting extra collision cells.
 ctx.save();terrainClip(ctx,rows,size,isGround);
 for(let y=1;y<rows.length-1;y++)for(let x=0;x<rows[y].length;x++)if(rows[y][x]==='~'&&y%3===1)for(const direction of[-1,1])if(isGround(rows[y][x+direction])){
  const bx=(x+(direction>0?1.12:-.12))*size,by=(y+.72)*size;
  for(let i=0;i<5;i++){const px=bx+direction*i*size*.035,py=by+(noise(x,y,i)-.5)*size*.15;ctx.beginPath();ctx.moveTo(px,py);ctx.quadraticCurveTo(px-direction*size*.09,py-size*.19,px+direction*size*.02,py-size*.34);ctx.strokeStyle=i%2?'#c9bf80':'#708755';ctx.lineWidth=size*.018;ctx.stroke();oval(ctx,px+direction*size*.02,py-size*.34,size*.025,size*.07,'#aa8d5c',-.2);}
 }ctx.restore();
 if(start)wash(ctx,(start.x+.5)*size,(start.y+.5)*size,size*2.5,'#f8ca5840');const atmosphere=ctx.createLinearGradient(0,0,0,height);atmosphere.addColorStop(0,'#1f3e4820');atmosphere.addColorStop(.45,'#00000000');atmosphere.addColorStop(1,'#dcba6e08');ctx.fillStyle=atmosphere;ctx.fillRect(0,0,width,height);ctx.restore();
}
export function drawStorybookPortrait(ctx,preset,x,y,size){local(ctx,x,y,size,()=>{const g=ctx.createLinearGradient(0,0,100,100);g.addColorStop(0,'#64817b');g.addColorStop(1,'#283f49');ctx.fillStyle=g;ctx.fillRect(0,0,100,100);wash(ctx,37,21,65,'#e8d6aa22');ctx.save();ctx.beginPath();ctx.rect(0,0,100,100);ctx.clip();ctx.translate(-25,-4);ctx.scale(1.5,1.5);person(ctx,preset,0);ctx.restore();});}
export function drawStorybookScene(ctx,width,height,{time=0,reducedMotion=false}={}){
 ctx.save();ctx.fillStyle=C.grass;ctx.fillRect(0,0,width,height);const size=Math.min(width/8,height/4),rows=['########','#......#','#......#','########'];
 for(let y=0;y<4;y++)for(let x=0;x<8;x++)drawStorybookTile(ctx,rows[y][x]==='#'?'wall':'grass',x*size,y*size,size,{time,reducedMotion});drawStorybookMapScenery(ctx,{rows,tileSize:size,episode:'camp'});drawStorybookTile(ctx,'campfire',3.6*size,2*size,size,{time,reducedMotion});for(const[i,preset]of['fighter','rogue','cleric'].entries())drawStorybookActor(ctx,{preset,frame:reducedMotion?0:Math.floor(time/700)%2},(2.1+i*1.3)*size,1.7*size,size);ctx.restore();
}
