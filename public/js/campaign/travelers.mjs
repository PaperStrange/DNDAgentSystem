// The later chapters use small, articulated carvings. Each joint is a local
// batch, so its ornaments stay together when it turns. The SVG path uses the
// same proportions and the sculpt kit's cheaper, non-instanced geometry.
const gold = '#efb354', brass = '#ba722f', ivory = '#fff0bd', ink = '#222034';
const dark = '#422633', leather = '#7d4632', spruce = '#215056';
const sides = [-1,1], pi = Math.PI;

function joint(kit, parent, x=0, y=0, z=0) {
  const node = kit.group(parent,x,y,z);
  const wood = kit.batch(node);
  const gleam = kit.batch(node,{unlit:true,cast:false,receive:false});
  const shape = (type,batch=wood) => (...args) => batch.stamp(type,...args);
  return {
    node, box:shape('box'), gem:shape('flower'), oval:shape(kit.software?'crown':'rock'), post:shape('post'),
    point:shape('pine'), glow:shape('crown',gleam), shine:shape('flower',gleam),
    finish(){ wood.flush(); gleam.flush(); },
  };
}

// Faces look along +Z. The palette and silhouette of each carried object
// follow the speaker's occupation and the choice they offer the party.
const wardrobe = {
  //              Coat       Collar     Hair       Skin
  'p1-grower':    ['#749047','#f09635','#833725','#f7b179'],
  'p1-rafter':    ['#347d8d','#e44932','#362035','#ba683e'],
  'p1-seedkeeper':['#ad5260','#f9d369','#e6d9b7','#a45b39'],
  'p2-clockkeeper':['#654687','#edb350','#ccc6c4','#ebb07d'],
  'p2-gardener':  ['#30876f','#f6bd47','#4b2730','#b96840'],
  'p2-apprentice':['#fff0c8','#2c6996','#d15732','#efaa7c'],
  'p3-skykeeper': ['#345284','#60d8c6','#f7daa0','#ca8052'],
  'p3-seedmender':['#efb2a8','#954277','#301b2b','#965037'],
  'p3-roadwarden':['#b6502b','#48b799','#332134','#d58e5c'],
};
function villager(kit, figure, id) {
  const [coat,trim,hair,skin] = wardrobe[id];
  const body = joint(kit,figure), head = joint(kit,figure,0,.942,.018);
  const hand = joint(kit,figure,.209,.655,.024);
  const detail = !kit.software;
  const robe = ['p1-seedkeeper','p2-clockkeeper','p3-skykeeper'].includes(id);
  const hairTied = id==='p1-rafter' || id==='p2-gardener';
  // Split boots, a flared coat with a contrasting hem, mantle and belt.
  for (const s of sides) {
    body.post(leather,s*.106,.176,0,.068,.289,.073);
    body.box(dark,s*.106,.067,.027,.159,.123,.225,0,s*.09);
    if (detail) body.post(brass,s*.106,.203,0,.081,.037,.078);
  }
  body.post(trim,0,robe?.154:.269,0,.244,.065,.204);
  body.post(coat,0,robe?.423:.475,0,.24,robe?.521:.396,.2);
  body.post(leather,0,.465,0,.223,.064,.182);
  body.gem(gold,0,.465,.18,.059,.05,.033);
  body.oval(trim,0,.683,.006,.282,.121,.21);
  body.glow(ivory,0,.681,.203,.037,.043,.033);
  body.post(coat,-.242,.513,.045,.082,.308,.085,-.35,0,-.2);
  body.oval(skin,-.274,.369,.11,.072,.086,.078);
  hand.post(coat,.025,-.103,.063,.081,.26,.087,-.52,0,.18);
  hand.oval(skin,.061,-.213,.135,.079,.087,.08);
  hand.post(trim,.05,-.167,.103,.091,.071,.086,-.52,0,.18);
  if (detail) for (const s of sides) {
    body.box(trim,s*.085,.374,.164,.018,.142,.027,-.1,s*.38);
    body.box(ivory,s*.104,.606,.141,.054,.041,.029,0,s*.4,s*.7);
  }
  head.oval(hair,0,.039,-.079,.28,.285,.24);
  kit.sphere(head.node,skin,0,-.014,.056,.231,[1,.99,.9]);
  for (const s of sides) {
    head.oval(hair,s*.194,hairTied?.01:.071,.087,.073,hairTied?.102:.162,.107,0,0,s*.27);
    if(!hairTied) head.oval(hair,s*.066,.144,.173,.109,.082,.051,0,0,-.4);
    head.glow(ink,s*.084,-.02,.246,.03,.046,.022);
    if (detail) {
      head.glow('#fff9e9',s*.084-.005,-.007,.264,.012,.013,.009);
      head.box(hair,s*.086,.044,.241,.078,.015,.016,0,0,-s*.18);
      head.oval(skin,s*.219,-.023,.048,.05,.069,.058);
      head.glow('#df735d',s*.128,-.072,.222,.036,.015,.015);
    }
  }
  for (const s of sides) head.box('#8f3c37',s*.016,-.121,.235,.033,.013,.013,0,0,s*.29);
  const pole = () => hand.post(leather,.063,-.104,.165,.025,1.018,.025,.09);
  const spool = () => {
    hand.post(trim,.067,-.129,.184,.084,.197,.087);
    for(const y of [-.225,-.031]) hand.post(gold,.067,y,.184,.103,.035,.103);
    hand.glow(ivory,.067,-.129,.266,.032,.064,.021);
  };
  switch (id) {
    case 'p1-grower':
      // Sun hat with a windblown sprig and an apple in hand.
      head.post('#f3c360',0,.166,-.025,.357,.039,.344,-.17);
      head.point('#d89840',0,.303,-.057,.312,.322,.318,-.17);
      head.post(trim,0,.21,-.036,.267,.057,.262,-.17);
      for (const s of sides) head.oval(hair,s*.208,-.083,-.078,.082,.182,.086,0,0,s*.187);
      head.gem('#92c64a',-.221,.284,.045,.064,.139,.043,0,0,.65);
      hand.oval('#da3727',.063,-.103,.167,.114,.105,.115);
      hand.gem('#9fca4d',.095,.015,.166,.072,.023,.046,0,0,.45);
      break;
    case 'p1-rafter':
      head.oval(coat,0,.16,-.046,.318,.205,.28);
      head.post(trim,0,.122,-.019,.312,.082,.356);
      body.box(trim,-.177,.574,.123,.104,.29,.081,0,0,-.21);
      head.box(ivory,0,.126,.31,.076,.072,.024,0,0,.78);
      pole();
      hand.gem('#4597a3',.066,.349,.195,.119,.24,.065,0,-.5);
      hand.box(ivory,.056,.346,.249,.024,.29,.013,0,-.5);
      body.post(gold,-.276,.252,.142,.1,.148,.098);
      break;
    case 'p1-seedkeeper':
      head.oval(hair,0,.283,-.148,.171,.157,.168);
      head.post(trim,0,.268,-.132,.176,.041,.175);
      body.post('#bd752e',-.23,.446,-.167,.169,.25,.172);
      body.post('#f7c167',-.23,.548,-.167,.153,.037,.166);
      for(const s of sides) body.box('#fcc474',s*.135,.34,.138,.034,.386,.042,-.04,s*.45,s*-.155);
      for (const s of sides) body.oval(gold,-.24+s*.061,.572,-.171,.077,.106,.08);
      spool();
      break;
    case 'p2-clockkeeper':
      head.post('#382c51',0,.211,-.041,.284,.232,.265);
      head.post(brass,0,.134,-.041,.309,.046,.286);
      head.post(gold,0,.314,-.041,.25,.032,.241);
      head.oval(gold,.126,.141,.221,.081,.082,.028);
      head.oval(spruce,.126,.141,.247,.054,.057,.012);
      for (const s of sides) head.oval(hair,s*.057,-.096,.234,.095,.038,.045,0,0,-s*.21);
      hand.box('#702735',.057,-.107,.186,.231,.282,.067,-.34,0,.12);
      hand.box(gold,.057,-.112,.226,.081,.082,.021,-.34,0,.78);
      break;
    case 'p2-gardener':
      // Scalloped rain hood and a watering can.
      head.oval(trim,0,.094,-.103,.319,.258,.281);
      head.post('#ffe077',0,.151,.041,.318,.056,.317,-.09);
      head.oval('#ffd571',0,.21,-.031,.286,.158,.287);
      head.gem(spruce,-.172,.205,.18,.067,.046,.023,0,0,-.346);
      hand.post('#5eb9bc',.056,-.259,.168,.136,.187,.127);
      hand.post(ivory,.056,-.163,.168,.148,.032,.135);
      hand.box('#5eb9bc',.218,-.188,.163,.061,.24,.065,0,0,-.88);
      break;
    case 'p2-apprentice':
      body.box('#365f78',0,.392,.193,.266,.396,.03,-.107);
      body.box('#c89153',0,.39,.219,.185,.086,.018);
      body.box(brass,-.162,.372,.198,.053,.34,.072,-.15,0,-.17);
      for (const s of sides) {
        head.oval(gold,s*.112,.15,.176,.106,.1,.042);
        head.glow('#4587a0',s*.112,.15,.209,.073,.069,.031);
      }
      head.oval(hair,0,.257,-.168,.163,.153,.16);
      hand.oval(gold,.079,-.099,.165,.14,.138,.042,-.41);
      hand.glow('#9ee4ef',.079,-.083,.21,.091,.089,.035,-.41);
      hand.box(ink,.096,-.046,.253,.014,.095,.012,-.41,0,-.41);
      break;
    case 'p3-skykeeper':
      head.point(coat,0,.301,-.068,.326,.428,.323,-.31);
      head.post(trim,0,.155,-.023,.296,.069,.274,-.24);
      head.shine(ivory,0,.182,.298,.058,.092,.046);
      for(const s of sides) {
        body.oval('#35629e',s*.139,.432,-.114,.179,.321,.151,-.286,0,s*.133);
        body.gem(gold,s*.091,.274,.181,.025,.063,.033);
      }
      pole();
      hand.gem(gold,.063,.416,.2,.104,.175,.081);
      hand.shine('#99fff5',.063,.418,.245,.076,.121,.052);
      break;
    case 'p3-seedmender':
      for (const s of sides) {
        head.oval(hair,s*.192,.214,-.107,.148,.143,.135);
        head.gem(trim,s*.196,.278,.017,.087,.134,.058,0,0,-s*.38);
      }
      head.oval(gold,-.189,.191,.083,.063,.062,.045);
      spool();
      hand.post(ivory,.056,.099,.188,.009,.309,.009,0,0,.27);
      break;
    case 'p3-roadwarden':
      head.oval(coat,0,.097,-.099,.295,.266,.278);
      head.box(gold,0,.164,.176,.112,.114,.048,0,0,.785);
      for (const s of sides) body.gem(trim,s*.148,.432,-.165,.144,.352,.126,-.29,0,s*.14);
      pole();
      hand.box(brass,.064,.232,.205,.14,.282,.093);
      hand.glow('#ffdb74',.064,.232,.212,.125,.132,.123);
      hand.point(dark,.064,.415,.21,.136,.123,.135);
      kit.halo(hand.node,.064,.226,.265,.92,'#ffb246',.75);
      break;
  }
  body.finish(); hand.finish(); head.finish();
  return ({wave,breath,speak}) => {
    head.node.rotation.y = wave*.165;
    head.node.rotation.x = -.126 + breath*.03 + speak*.16;
    hand.node.rotation.x = -.095 + breath*.08 - speak*.56;
    hand.node.rotation.z = (id==='p3-roadwarden'||id==='p3-skykeeper'||id==='p1-rafter'?-.116:.061) + wave*.057 + speak*.157;
  };
}

function knot(kit, figure) {
  const heart = joint(kit,figure,0,.425), arms = [];
  heart.oval('#55402e',0,0,0,.329,.304,.266);
  heart.oval(ink,0,.04,.203,.204,.106,.091);
  for (const s of sides) {
    heart.glow('#ffed84',s*.092,.043,.287,.033,.052,.035);
    heart.post('#90613d',s*.164,.16,.102,.064,.503,.06,0,0,-.31*s);
    heart.gem('#77bb43',s*.213,.413,.052,.141,.066,.08,0,0,.45*s);
    heart.gem('#b4bb4c',s*.166,.341,.145,.108,.044,.055,0,0,-.51*s);
    heart.post(leather,s*.104,-.155,.21,.051,.422,.048,0,0,.99*s);
    heart.oval('#7b973a',s*.129,.203,-.06,.216,.122,.182);
    heart.oval('#ec6137',s*.149,.27,.143,.072,.074,.064);
    const arm = joint(kit,heart.node,s*.249,-.034,-.018);
    arm.box('#ae7340',s*.078,.076,.037,.084,.27,.092,0,0,-s*.62);
    for(const dx of [-1,1]) arm.box('#edbb65',s*.146+dx*.038,.198,.072,.032,.15,.03,.35,0,-.47*dx);
    arm.finish(); arms.push(arm.node);
    heart.oval(leather,s*.105,-.301,0,.091,.13,.106);
    heart.oval('#57332d',s*.122,-.368,.041,.107,.055,.145);
    if (!kit.software) for (let n=0;n<5;n++) {
      const a=n*pi/5;
      heart.box('#996031',s*.259*Math.cos(a),.018+.267*Math.sin(a),-.123,.223,.061,.061,0,0,-s*(pi/2-a));
    }
  }
  heart.finish();
  return ({wave,strike,step})=>{
    heart.node.rotation.z=.083*wave+.18*step;
    arms[0].rotation.x=.19*wave+1.4*strike;
    arms[1].rotation.x=-.19*wave+1.4*strike;
  };
}

function beetle(kit, figure) {
  const body = joint(kit,figure), wings = [], jaws=[];
  body.oval('#652d22',0,.273,-.066,.344,.215,.363);
  body.oval('#371729',0,.257,.258,.186,.164,.178);
  for (const s of sides) {
    body.glow(ivory,s*.105,.306,.384,.038,.049,.04);
    body.box(brass,s*.151,.396,.307,.032,.257,.033,.521,0,-s*.643);
    body.oval(gold,s*.223,.496,.361,.05,.05,.05);
    for (const z of [-.214,0,.214]) {
      body.box(dark,s*.323,.211,z,.177,.057,.063,0,0,.62*s);
      body.box('#9a4a24',s*.408,.14,z,.05,.257,.062,0,0,s*.328);
      body.oval('#653335',s*.449,.032,z+.024,.049,.032,.093);
    }
    const wing=joint(kit,body.node,s*.017,.339,-.09);
    wing.oval('#dd5916',s*.144,.047,0,.195,.223,.354);
    wing.oval('#ff9a22',s*.142,.093,-.062,.169,.192,.276);
    wing.glow('#ffe390',s*.083,.246,.044,.038,.029,.096,0,0,-s*.47);
    if (!kit.software) for(const z of [-.116,.035]) wing.oval('#723520',s*.287,.155,z,.033,.031,.042);
    wing.finish(); wings.push(wing.node);
    const jaw=joint(kit,body.node,s*.117,.189,.369);
    jaw.gem('#ecc27a',0,0,.068,.056,.054,.113,0,-s*.29);
    jaw.finish(); jaws.push(jaw.node);
  }
  body.finish();
  return ({breath,strike,step})=>{
    body.node.rotation.z=step*.076;
    for (const [i,s] of sides.entries()) {
      wings[i].rotation.z=s*(.099+.098*breath+.28*strike);
      jaws[i].rotation.y=s*(.43+breath*.135-.87*strike);
    }
  };
}

function measure(kit,figure) {
  const body=joint(kit,figure), dial=joint(kit,body.node,0,.564,.225);
  kit.cylinder(body.node,brass,0,.562,0,.297,.31,.298,14).rotation.x=pi/2;
  kit.cylinder(body.node,gold,0,.562,.149,.278,.288,.076,14).rotation.x=pi/2;
  kit.cylinder(body.node,ivory,0,.562,.186,.227,.227,.025,14).rotation.x=pi/2;
  for (let i=-4;i<=4;i++) {
    const a=i*pi/6;
    body.box(spruce,.186*Math.sin(a),.562+.186*Math.cos(a),.205,.017,i%2?.028:.048,.014,0,0,-a);
  }
  dial.gem('#912924',0,.069,0,.025,.137,.021);
  dial.oval(spruce,0,0,.019,.043,.04,.022);
  dial.finish();
  body.post(leather,0,.891,0,.047,.182,.051);
  body.box(gold,0,.964,0,.36,.056,.058);
  const arms = [];
  for (const s of sides) {
    body.post(spruce,s*.124,.191,0,.065,.317,.086,0,0,s*.199);
    body.oval(brass,s*.158,.071,.03,.138,.079,.176);
    body.oval(ivory,s*.181,.963,0,.05,.05,.053);
    const arm=joint(kit,body.node,s*.261,.636,0);
    arm.box(spruce,s*.103,0,0,.229,.081,.09);
    arm.box(gold,s*.193,0,0,.128,.177,.139);
    arm.oval('#fff1a2',s*.193,0,.058,.046,.074,.057);
    arm.finish(); arms.push(arm.node);
  }
  body.finish();
  return ({wave,strike,step})=>{
    body.node.rotation.z=step*.093;
    dial.node.rotation.z=wave*1.31-strike*.59;
    arms[0].rotation.z=.28*wave+.61*strike;
    arms[1].rotation.z=.28*wave-.61*strike;
    for(const arm of arms) arm.position.z=.37*strike;
  };
}

function mote(kit,figure) {
  const cloud=joint(kit,figure,0,.6), drops=[];
  cloud.oval('#88bcdd',0,.057,-.057,.28,.28,.25);
  cloud.oval('#385285',0,-.049,.098,.263,.164,.183);
  cloud.oval('#d6f2ff',-.046,.172,.018,.22,.174,.195);
  for (const s of sides) {
    cloud.oval('#6897c8',s*.235,.012,-.006,.202,.189,.207);
    cloud.oval('#a5def2',s*.229,.081,.055,.153,.137,.144);
    cloud.glow('#e6fbff',s*.092,-.042,.262,.037,.054,.03);
  }
  cloud.finish();
  for(let i=-1;i<=1;i++) {
    const drop=joint(kit,figure,i*.19,.28,.048);
    drop.shine('#87e4ff',0,0,0,.056,.106,.054);
    drop.finish(); drops.push(drop.node);
  }
  kit.halo(cloud.node,0,.004,.041,1.18,'#8de8ff',.43);
  return ({wave,time,still,strike})=>{
    cloud.node.position.y=.61+wave*.056+.071*strike;
    for(let i=0;i<drops.length;i++){
      const f=(time*1.19+i*.33)%1;
      drops[i].position.y=still?.12+i*.053:.39-.325*f;
      drops[i].scale.setScalar(still?1:.25+Math.sin(f*pi)*.88);
      drops[i].position.z=.057+.3*strike;
    }
  };
}

function ribbon(kit,figure) {
  const core=joint(kit,figure,0,.56), bands=[];
  core.gem('#25475e',0,0,0,.212,.262,.211);
  for (const s of sides) core.glow('#fff6b6',s*.069,.033,.147,.032,.054,.037);
  core.finish();
  // Two continuous strips of cloth. Shorter edges next to the loose tip
  // expose the gold selvedge as the wind turns the bands toward the camera.
  for(const s of sides) {
    const n=kit.software?12:32, T=kit.THREE;
    const cloth=kit.own(new T.BufferGeometry()), vertices=[], indices=[], colors=[];
    const tint=new T.Color(s<0?'#46abba':'#c0efda'), trim=new T.Color('#ffd574');
    for(let i=0;i<=n;i++) {
      const u=i/n, a=s*pi*(1.575*u-.13), r=.279+.132*u;
      const y=s*(.316-.307*u), width=.093-.048*u;
      for (const edge of [-1,.72,1]) {
        const radius=r+.032*edge;
        vertices.push(Math.sin(a)*radius,y+width*edge,Math.cos(a)*radius);
        const color = edge===1||i===n ? trim : tint;
        colors.push(color.r,color.g,color.b);
      }
      if(i)for(const j of [i*3-3,i*3-2]) indices.push(j,j+3,j+1,j+3,j+4,j+1);
    }
    cloth.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    cloth.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    cloth.setIndex(indices);
    cloth.computeVertexNormals();
    bands.push(kit.part(core.node,cloth,kit.material('#ffffff',{side:T.DoubleSide,vertexColors:true}),0,0,0));
  }
  kit.halo(core.node,0,0,.201,1.17,'#94fcde',.61);
  return ({wave,strike,time})=>{
    core.node.position.y=.555+wave*.077;
    for (const [i,s] of sides.entries()) {
      bands[i].rotation.y=s*(time*1.9+strike*1.7);
      bands[i].rotation.z=s*(.26+.12*wave);
    }
  };
}

function sentinel(kit,figure) {
  const body=joint(kit,figure), rotor=joint(kit,figure,0,.786,-.144);
  body.post('#90502d',0,.591,0,.203,.799,.185);
  body.box(spruce,0,.569,.147,.31,.254,.134);
  body.box(gold,0,.714,.158,.371,.061,.143);
  body.post(gold,0,.978,0,.113,.108,.119);
  body.gem(ivory,0,1.107,0,.088,.143,.082);
  for (const s of sides) {
    body.glow('#ffe6a8',s*.078,.606,.211,.036,.057,.022);
    body.box(leather,s*.123,.181,0,.14,.269,.152,0,0,s*.241);
    body.box(brass,s*.162,.073,.023,.21,.129,.261);
    body.box(gold,s*.213,.426,0,.081,.169,.182);
    body.box('#844129',s*.289,.47,.013,.126,.323,.152,0,0,s*.24);
    body.post(gold,s*.337,.306,.024,.091,.126,.104);
  }
  for(let i=0;i<4;i++) {
    const a=i*pi/2, x=Math.sin(a), y=Math.cos(a);
    rotor.box('#9f5f29',x*.259,y*.259,0,.051,.535,.086,0,0,-a);
    rotor.box('#efbf76',x*.366+y*.096,y*.366-x*.096,0,.175,.301,.056,0,0,-a);
    rotor.box('#40baa9',x*.448+y*.096,y*.448-x*.096,0,.189,.081,.078,0,0,-a);
  }
  body.finish(); rotor.finish();
  return ({time,strike,step})=>{
    body.node.rotation.y=strike*1.48;
    body.node.rotation.z=step*.083;
    rotor.node.rotation.z=pi*.23-time*.73-strike*1.85;
  };
}

const creatures = {
  bramble_knot:knot, amber_beetle:beetle, brass_measure:measure,
  rain_mote:mote, gale_ribbon:ribbon, spindle_sentinel:sentinel,
};

export function traveler(kit,mount,data) {
  const npc = data.kind==='npc';
  const design = npc ? data.id : data.definitionId;
  if (npc ? !Object.hasOwn(wardrobe,design) : data.kind!=='monster'||!Object.hasOwn(creatures,design)) return null;
  const figure=kit.group(mount);
  const move=npc?villager(kit,figure,design):creatures[design](kit,figure);
  const phase = [...data.id].reduce((a,c)=>(a*31+c.charCodeAt(0))%769,0)*.031;
  function animate(pose,clock,remaining,still) {
    const time=still?0:phase+clock;
    const wave=Math.sin(time*2.32), breath=Math.sin(time*3.62);
    const step=pose==='walk'&&!still?Math.sin(time*19.6):0;
    const pulse=(name,duration)=>!still&&pose===name?Math.sin(pi*Math.min(1,remaining/duration)):0;
    const strike=pulse('strike',.82), recoil=pulse('hit',.42);
    const speak=pulse('talk',1.55)*(.56+Math.sin(clock*10)*.44);
    figure.position.y=.036*Math.abs(step);
    figure.position.z=.139*strike-.066*recoil;
    figure.rotation.x=.17*strike-.26*recoil;
    figure.rotation.z=pose==='down'?1.29:0;
    move({wave,breath,time,step,strike,speak,still});
  }
  return {design,figure,animate};
}
