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
    node, box:shape('box'), gem:shape('flower'), oval:shape('rock'), post:shape('post'),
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
  // Split boots, a flared coat with a contrasting hem, mantle and belt.
  for (const s of sides) {
    body.post(leather,s*.106,.176,0,.068,.289,.073);
    body.box(dark,s*.106,.067,.027,.159,.123,.225,0,s*.09);
    if (detail) body.post(brass,s*.106,.203,0,.081,.037,.078);
  }
  body.post(trim,0,.269,0,.244,.065,.204);
  body.post(coat,0,.475,0,.24,.396,.2);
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
    head.oval(hair,s*.194,.071,.087,.073,.162,.107,0,0,s*.27);
    head.oval(hair,s*.066,.144,.173,.109,.082,.051,0,0,-.4);
    head.glow(ink,s*.084,-.02,.246,.03,.046,.022);
    if (detail) {
      head.glow('#fff9e9',s*.084-.005,-.007,.264,.012,.013,.009);
      head.box(hair,s*.086,.044,.241,.078,.015,.016,0,0,-s*.18);
      head.oval(skin,s*.219,-.023,.048,.05,.069,.058);
      head.glow('#df735d',s*.128,-.072,.222,.036,.015,.015);
    }
  }
  head.box('#8f3c37',0,-.116,.236,.045,.013,.013);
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
      head.point('#d89840',0,.247,-.037,.263,.243,.253,-.17);
      head.post(trim,0,.21,-.036,.228,.046,.217,-.17);
      head.gem('#92c64a',-.221,.284,.045,.064,.139,.043,0,0,.65);
      hand.oval('#da3727',.063,-.103,.167,.114,.105,.115);
      hand.gem('#9fca4d',.095,.015,.166,.072,.023,.046,0,0,.45);
      break;
    case 'p1-rafter':
      head.oval(coat,0,.151,-.046,.298,.189,.274);
      head.post(trim,0,.111,-.036,.273,.074,.28);
      head.box(ivory,0,.136,.235,.076,.072,.024,0,0,.78);
      pole();
      hand.gem('#4597a3',.066,.349,.195,.109,.24,.055);
      hand.box(ivory,.066,.346,.241,.024,.29,.013);
      body.post(gold,-.276,.252,.142,.1,.148,.098);
      break;
    case 'p1-seedkeeper':
      head.oval(hair,0,.283,-.148,.171,.157,.168);
      head.post(trim,0,.227,-.132,.18,.046,.175);
      body.post('#bd752e',-.23,.446,-.167,.169,.25,.172);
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
      head.oval('#ffe077',0,.143,.072,.317,.054,.211);
      hand.post('#5eb9bc',.056,-.259,.168,.136,.187,.127);
      hand.post(ivory,.056,-.163,.168,.148,.032,.135);
      hand.box('#5eb9bc',.218,-.188,.163,.061,.24,.065,0,0,-.88);
      break;
    case 'p2-apprentice':
      body.box('#365f78',0,.392,.193,.266,.396,.03,-.107);
      body.box('#c89153',0,.39,.219,.185,.086,.018);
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
      head.point(coat,0,.272,-.068,.301,.373,.26,-.31);
      head.post(trim,0,.155,-.023,.296,.069,.274,-.24);
      head.shine(ivory,0,.194,.232,.058,.101,.038);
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
      hand.box(brass,.064,.271,.205,.182,.296,.151);
      hand.glow('#ffdb74',.064,.26,.212,.102,.132,.11);
      hand.point(dark,.064,.475,.21,.136,.123,.135);
      kit.halo(hand.node,.064,.26,.265,.92,'#ffb246',.75);
      break;
  }
  body.finish(); hand.finish(); head.finish();
  return ({wave,breath,speak}) => {
    head.node.rotation.y = wave*.165;
    head.node.rotation.x = -.126 + breath*.03 + speak*.16;
    hand.node.rotation.x = -.095 + breath*.08 - speak*.56;
    hand.node.rotation.z = .061 + wave*.057 + speak*.157;
  };
}
