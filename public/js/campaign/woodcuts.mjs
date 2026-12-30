// Lightweight jointed shapes for the SVG scene, asset failures and the
// additional characters and landmarks of the later chapters.
export function woodcuts({THREE, mesh, material, box, cylinder, cone, sphere}, animations, pickables) {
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
  function human(parent,preset,npc=false){
    const g=new THREE.Group();parent.add(g);const coat=npc?({keeper:'#b29968',grower:'#789158',rafter:'#6493a1',scholar:'#9b8aab',mender:'#b88996',warden:'#a87b51'})[preset]||'#99835b':({fighter:'#3867a9',rogue:'#ad4c35',cleric:'#eee1c3'})[preset]||'#698b91';
    for(const xx of [-.11,.11]){cylinder(g,'#594b37',xx,.19,0,.065,.075,.35);box(g,'#4c4032',xx,.055,.06,.15,.10,.24);}
    cone(g,coat,0,.49,0,.25,.52);sphere(g,'#d4ad82',0,.90,.025,.16);
    for(const xx of [-.24,.24]){const arm=cylinder(g,coat,xx,.52,0,.065,.075,.35);arm.rotation.z=xx*.9;sphere(g,'#d4ad82',xx,.35,.035,.07);}
    for(const xx of [-.05,.05])sphere(g,'#3a352c',xx,.93,.171,.016);
    if(!npc&&preset==='fighter'){
      sphere(g,'#849e9d',0,1.01,-.015,.18,[1,.65,1]);box(g,'#c49b78',0,1.12,-.02,.055,.20,.19);
      // Two-handed sword and traveling cape, never a shield.
      const cape=box(g,'#234578',0,.48,-.19,.47,.68,.055);cape.rotation.x=.16;
      const blade=box(g,'#e6eef3',-.11,.68,.27,.08,.72,.035);blade.rotation.z=.58;box(g,'#e3b654',.09,.40,.27,.26,.046,.065).rotation.z=.58;
    }else if(!npc&&preset==='rogue'){
      cone(g,'#ad4c35',0,1.05,-.03,.22,.31);box(g,'#2c4347',0,.86,.15,.22,.09,.06);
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
  return { human, creature, prop, tree };
}
