// SVGRenderer places SVGObjects between faces using the same depth sort as
// geometry. Keep the light on its parent (even aboard a moving boat), then
// project its world-space radius into the current viewBox after each paint.
let serial = 0;
function lamplight(T, SVGObject) {
  const lamps = new WeakMap(), vector = new T.Vector3();
  const svg = tag => document.createElementNS('http://www.w3.org/2000/svg',tag);
  function halo(parent,x,y,z,size,tint='#ff952d',opacity=.86) {
    const node = svg('g'), gradient = svg('radialGradient'), disc = svg('circle');
    gradient.id = 'lantern-halo-' + ++serial;
    for(const [offset,alpha] of [[0,.97],[.18,.47],[.53,.11],[1,0]]) {
      const stop = svg('stop');
      stop.setAttribute('offset',offset);
      stop.setAttribute('stop-color',tint);
      stop.setAttribute('stop-opacity',alpha * opacity);
      gradient.append(stop);
    }
    disc.setAttribute('fill','url(#'+gradient.id+')');
    node.append(gradient,disc);
    const light = new SVGObject(node);
    light.position.set(x,y,z);
    parent.add(light);
    lamps.set(node,{disc,light,size});
    return light;
  }
  function afterRender(surface,camera,w,h) {
    for(const node of surface.querySelectorAll('g')) {
      const lamp=lamps.get(node);
      if(!lamp)continue;
      const matrix=lamp.light.matrixWorld;
      const depth=camera.isPerspectiveCamera ? -vector.setFromMatrixPosition(matrix).applyMatrix4(camera.matrixWorldInverse).z : 1;
      const radius=lamp.size*matrix.getMaxScaleOnAxis()*w*.25*camera.projectionMatrix.elements[0]/depth;
      lamp.disc.setAttribute('r', Math.min(radius,w+h).toFixed(2));
    }
    if (camera.isPerspectiveCamera) {
      const horizon=vector.set(.493,.017,-.862).add(camera.position).project(camera);
      const x=Math.round((horizon.x+1)*w/2),y=Math.round((1-horizon.y)*h/2);
      surface.style.backgroundImage='radial-gradient(circle at '+x+'px '+y+'px,#fff9c1 0%,#ffab70 4%,#d36d67 10%,transparent 24%),linear-gradient(#6b4c73,#b76778 '+(y+h*.13)+'px,#313353 59%)';
    } else {
      surface.style.backgroundImage='radial-gradient(ellipse at 56% 28%,#45617a,#1f3146 62%,#0f1b2c)';
    }
  }
  return {halo,afterRender};
}

// Lightweight jointed shapes for the SVG scene, asset failures and the
// additional characters and landmarks of the later chapters.
export function woodcuts(kit, animations, pickables, SVGObject) {
  const {THREE, mesh, material, box, cylinder, cone, sphere, bright, software, strut, group} = kit;
  const lights=software && SVGObject ? lamplight(THREE,SVGObject) : {};
  function tag(group,data) { group.userData.cell={...data.position}; pickables.push(group); }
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
  function human(parent,preset,npc=false) {
    const g=group(parent);
    const coat=npc ? ({keeper:'#4f6475',grower:'#72934f',rafter:'#6493a1',scholar:'#9672a9',mender:'#eee2b2',warden:'#a87b51'})[preset] || '#97734f' :
      ({fighter:'#295aab',rogue:'#a53627',cleric:'#eee1c3'})[preset] || '#698b91';
    const trim=({fighter:'#3653a1',rogue:'#d95430',cleric:'#246161',keeper:'#963930',mender:'#2a8491'})[preset] || '#815235';
    const hair=({fighter:'#593138',rogue:'#79392a',cleric:'#ffe9a4',keeper:'#d4c8c4',mender:'#472532'})[preset] || '#5b3936';
    const skin=({fighter:'#edac81',rogue:'#ffc08e',cleric:'#ffdab0',keeper:'#daad83',mender:'#c9815b'})[preset] || '#efb388';
    const leather='#562e2a', gold='#e8ae4f';
    const facet=(c,x,y,z,sx,sy,sz)=>mesh(g,software && sx>.032 && sx<.1?'OctahedronGeometry':'IcosahedronGeometry',[1,0],c,x,y,z,[sx,sy,sz]);
    if(software) {
      const contact=mesh(g,'CircleGeometry',[1,10],bright('#473239'),0,.014,0,[.397,.27,1]);
      contact.rotation.x=-Math.PI/2;
      // The ground sorts first in SVG. A shadow must never cover a boot or
      // become a second, wider hit target when selecting a miniature.
      contact.renderOrder=-3;
      contact.raycast=()=>{};
    }
    for(const side of [-1,1]) {
      const x=side*.105;
      cylinder(g,leather,x,.19,0,.068,.07,.346);
      box(g,'#37232a',x,.065,.037,.135,.11,.214).rotation.y=side*.09;
      cylinder(g,'#965132',x,.202,0,.08,.071,.065);
    }
    const robe=preset==='cleric' || preset==='mender';
    cylinder(g,coat,0,robe?.41:.472,0,.154,.232,robe?.498:.37);
    cylinder(g,leather,0,.471,0,.201,.21,.066);
    box(g,gold,0,.475,.189,.094,.061,.032);
    for (const side of [-1,1]) {
      const x=side*.224;
      const arm=cylinder(g,coat,x,.533,.027,.073,.069,.312);
      arm.rotation.set(-.36,0,side*.241);
      facet(preset==='fighter'?'#a5bace':trim,side*.208,.675,0,.115,.092,.138);
      facet(skin,side*.261,.395,.115,.076,.089,.079);
    }
    cylinder(g,trim,0,.713,0,.191,.234,.118);
    facet(gold,0,.682,.203,.047,.062,.04);
    // Oversized brows, locks and bright catchlights keep expressions readable
    // at the scale of a single square, even without texture sampling.
    sphere(g,hair,0,.966,-.047,.252,[1,1,.94]);
    sphere(g,skin,0,.919,.087,.211,[1,.973,.856]);
    for(const side of [-1,1]) {
      const x=.075*side;
      facet(bright('#3d2024'),x,.92,.248,.028,.046,.021);
      facet(bright('#ffebbf'),x-.006,.935,.265,.012,.012,.01);
      box(g,hair,x,.979,.242,.072,.014,.012).rotation.z=side*-.131;
      facet('#dd7d65',side*.121,.865,.208,.034,.016,.012);
      facet(skin,side*.207,.905,.029,.047,.06,.05);
      facet(hair,side*.168,1.035,.105,.083,.152,.093).rotation.z=side*.359;
    }
    box(g,'#994737',.003,.832,.227,.038,.01,.012);
    for(const side of [-1,1])facet(hair,side*.061,1.093,.165,.106,.105,.067).rotation.z=-.46;
    if(!npc && preset==='fighter') {
      facet(hair,-.062,1.217,-.142,.161,.175,.161);
      facet(gold,-.062,1.167,-.111,.167,.052,.153);
      box(g,'#203464',0,.489,-.195,.451,.619,.043).rotation.x=.185;
      // The blade crosses the chest beneath the face.
      strut(g,'#cfdeef',[-.264,.39,.19],[.207,.742,.326],.064,.033,4);
      strut(g,gold,[-.293,.509,.219],[-.152,.319,.219],.024);
      strut(g,leather,[-.377,.31,.161],[-.255,.405,.197],.027);
    } else if(!npc && preset==='rogue') {
      sphere(g,trim,0,1.027,-.068,.302,[1,1,.87]);
      for(const side of [-1,1])facet(trim,side*.213,.968,.104,.082,.246,.093).rotation.z=side*.217;
      const bow=mesh(g,'TorusGeometry',[.263,.023,5,16,Math.PI],'#e4ae5f',.318,.564,.095);
      bow.rotation.z=-Math.PI/2;
      strut(g,'#ecd5ad',[.318,.301,.095],[.318,.827,.095],.005);
      cylinder(g,leather,-.119,.618,-.229,.076,.085,.4).rotation.z=-.25;
    } else if(!npc && preset==='cleric') {
      for(const side of [-1,1]) {
        facet(hair,.203*side,.82,-.067,.093,.32,.134);
        facet(skin,.237*side,.94,.052,.097,.051,.032).rotation.z=side*.58;
      }
      facet(gold,0,1.118,.195,.045,.081,.031);
      const shield=cylinder(g,gold,-.28,.491,.201,.225,.225,.057);
      shield.rotation.x=Math.PI/2;
      cylinder(g,'#21515b',-.28,.491,.24,.184,.184,.04).rotation.x=Math.PI/2;
      facet(gold,-.28,.49,.269,.082,.134,.024);
      cylinder(g,leather,.278,.541,.159,.025,.027,1.058);
      facet(gold,.278,1.087,.159,.093,.135,.092);
      facet(bright('#89e5e3'),.278,1.089,.216,.067,.096,.052);
    } else if(npc) {
      if(preset==='keeper' || preset==='mender') {
        sphere(g,trim,0,1.109,-.045,.27,[1,.491,.926]);
        cylinder(g,trim,0,1.084,-.011,.267,.277,.078);
        if(preset==='keeper') {
          facet(hair,0,.793,.141,.191,.155,.102);
          facet(bright('#ffe690'),-.288,.297,.146,.088,.115,.079);
        } else {
          facet(hair,.093,1.229,-.049,.132,.143,.131);
          cylinder(g,'#1f5378',.263,.233,.175,.141,.17,.243);
          cylinder(g,gold,.263,.37,.175,.158,.147,.045);
        }
      }
      if(preset==='grower'){cylinder(g,'#d2b576',0,1.128,0,.306,.306,.035);cone(g,'#b89c66',0,1.212,0,.182,.162);}
      if(preset==='rafter'||preset==='warden')cylinder(g,'#b79b64',.307,.61,0,.025,.035,1.2);
      if(preset==='scholar')box(g,'#d6bd83',0,.48,.22,.28,.20,.07);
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
  return { human, creature, prop, tree, ...lights };
}
