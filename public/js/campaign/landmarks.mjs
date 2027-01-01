// Each installation belongs to the current map. Only public, committed
// snapshot data can change it. A completed signpost never exits on its own.
const terraces = ['west', 'middle', 'east'];
export function landmarkState(game) {
  const episodeId = game.episode.id;
  const exitReady = !!game.objectives?.length && game.objectives.every(o => o.complete);
  const done = id => !!game.objectives?.some(o => o.id === id && o.complete);
  const visited = id => !!game.interactables?.some(site => site.id === id && site.resolved);
  const common = { episodeId, exitReady };
  switch (episodeId) {
    case 'walking-orchard':
      return { ...common, route: game.decisions?.['orchard-route'] ?? null,
        untangled: done('p1-untangle'), lit: done('p1-light'), grafted: visited('p1-memory-tree') };
    case 'rain-clockhouse':
      return { ...common, allocation: game.decisions?.['rain-allocation'] ?? null,
        silenced: done('p2-silence'), released: done('p2-release'), windowLit: visited('p2-night-window') };
    case 'sky-seed-vigil':
      return { ...common, pattern: game.decisions?.['road-pattern'] ?? null,
        lanterns: terraces.filter(side => visited('p3-' + side + '-light')), cradles: done('p3-cradles'),
        chestOpen: !!game.chronicle?.some(e => !e.privateTo && e.key === 'challenge.complete' &&
          e.args?.targetId === 'p3-rescue-cradle' && e.args.checkId === 'release-latch' && e.args.passed),
        seeds: exitReady };
    default: return common;
  }
}

const pi = Math.PI, sides = [-1, 1];
const bronze = '#ad6439', gold = '#edb861', cedar = '#754030', plum = '#462e42';
const blue = '#224762', green = '#258276', red = '#c24940', pearl = '#ffdfa0';

export function createLandmarks(kit, root, game, targets) {
  const { group, batch, bright, box, cylinder, strut, mesh, shadow, halo, pack, software } = kit;
  const unlit = kit.material(blue), dulled = kit.material(bronze);
  const honey = bright('#fff1a1'), ice = bright('#8bf3ff');
  const motions = [], sites = [];
  let state;
  // Hinge angles follow the last rendered pose, including when a second
  // snapshot arrives during the motion. A restore settles in one frame.
  function hinge(test, pose) {
    let fraction;
    motions.push((time, dt, instant) => {
      const end = test(state) ? 1 : 0;
      if (instant || fraction == null) fraction = end;
      else fraction += Math.sign(end - fraction) * Math.min(Math.abs(end - fraction), dt * 1.55);
      pose(fraction * fraction * (3 - 2 * fraction), time);
    });
  }

  function ring(parent, color, x, y, z, radius, wire) {
    return mesh(parent, 'TorusGeometry', [radius, wire, 5, 20], color, x, y, z);
  }
  function mount(id, p) {
    const base = group(root, p.x + .5, game.map.rows[p.y][p.x] === '=' ? .08 : 0, p.y + .5);
    base.userData = { cell: { ...p }, entityId: id };
    targets.push(base);
    sites.push(base);
    shadow(base, 0, 0, 1.3, 1.1);
    base.rotation.y = -.35;
    return base;
  }

  // Two living halves are pinned at the deck, then fold out to its edges.
  function braid(base) {
    base.rotation.y = -1.2;
    for (const side of sides) {
      const knot = group(base, side * .34, .06, 0);
      const b = batch(knot);
      const n = software ? 5 : 10;
      for (let j = 0; j < n; j++) {
        const a = j / n * pi * 1.72;
        const x = side * (-.23 + Math.cos(a) * .24), y = .48 + .37 * Math.sin(a);
        b.stamp('rock', j % 2 ? cedar : '#ad7137', x, y, Math.sin(a * 2) * .105, .095, .17, .091, .3, 0, side * a);
        if (j % 3 === 1) b.stamp('crown', '#8ca640', x, y + .083, .12, .13, .052, .08, 0, 0, side * -.59);
      }
      b.stamp('post', cedar, 0, .23, 0, .087, .51, .087);
      for (const offset of sides) {
        b.stamp('box', gold, -.15*side, .73, .16*offset, .28,.115,.097,0,0,side*.31);
        b.stamp('box', pearl, 0,.29,.073*offset,.18,.062,.066,0,0,-side*.22);
      }
      b.flush();
      hinge(s => s.untangled, f => { knot.rotation.z = -side * f * 1.39; });
    }
  }

  function graftingTree(base) {
    const b = batch(base);
    b.stamp('post', cedar, 0, .52, 0, .155, 1.04, .14, 0, 0, -.09);
    const fruit = group(base);
    const jewels = batch(fruit, { unlit: true, cast: false });
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4, x = Math.cos(a), z = Math.sin(a), y = 1.03 + .138 * i;
      b.stamp('post', cedar, .15 * x, y - .286, .15 * z, .077, .66, .077, z * .55, 0, -x * .55);
      b.stamp('crown', ['#39774f','#8c9b42','#c57934','#c04945','#faac47'][i],
        .37 * x, y, .37 * z, .398, .32, .37, .1, a, .19);
      b.stamp('rock', '#633731', .19 * x, .079, .19 * z, .26, .071, .078, 0, -a, -.19);
      const count = software ? 1 : 4;
      for (let j = 0; j < count; j++) {
        const t = a + 2 * pi * j / count;
        const px = .37*x + .311*Math.cos(t), pz = .37*z + .302*Math.sin(t);
        b.stamp('flower', j % 2 ? red : gold, px, y-.14, pz, .081, .105, .081);
        jewels.stamp('flower', '#fff4a0', px, y-.21, pz, .054,.081,.054);
        if (!software) {
          b.stamp('crown', j%2 ? '#8db637' : '#efb651', px, y+.119, pz, .173,.092,.12,.19,t,.53);
          b.stamp('crown', j%2 ? '#bfbf42' : '#ffda77', px+.032, y+.163, pz-.064, .071,.102,.083,-.18,t,-.33);
        }
      }
    }
    b.stamp('box', gold, .06, .48, .22, .39, .24, .056, -.27);
    b.flush(); jewels.flush();
    halo(fruit, 0, 1.28, .09, 2.89, '#ff9629', .67);
    motions.push(() => { fruit.visible = state.grafted; });
  }

  function mast(base) {
    // Present the lamp west of the post, clear of the exit directly south.
    base.rotation.y += pi;
    const frame = group(base);
    cylinder(frame, cedar, -.29, .94, 0, .057, .098, 1.86);
    box(frame, cedar, 0, 1.8, 0, .97, .094, .11);
    for (const y of [.14,.21,1.67,1.89]) cylinder(frame, gold, -.29, y, 0, .1, .1, .05);
    strut(frame, bronze, [-.28,1.38,0],[.1,1.8,0],.037);
    const rope = cylinder(base, gold, .17,1.35,0,.013,.013,.9,5);
    pack(frame);
    const cage = group(base, .17, .47);
    const light = cylinder(cage, blue, 0, 0, 0, .184, .16, .4, 6);
    for (const side of sides) cylinder(cage, bronze, 0, .21*side, 0, .2,.2,.057,6);
    cylinder(cage, green, 0, .296, 0, .055, .245, .13, 6);
    const fire = group(cage);
    halo(fire, 0, 0, .09, 2.81, '#ff9437', .97);
    const flags = group(base, -.29, 1.61, .02);
    for (const side of sides) {
      const pennant = mesh(flags, 'ConeGeometry', [1,1,3], side < 0 ? red : gold, -.19, .12 * side, 0, [.107,.42,.045]);
      pennant.rotation.z = pi / 2;
    }
    const moorings = group(base);
    for (const side of sides) {
      cylinder(moorings, cedar, .32 * side, .17, .22, .075, .098, .34);
      cylinder(moorings, gold, .32 * side, .28, .22, .093, .093, .05);
    }
    pack(moorings);
    hinge(s => s.lit, (f, t) => {
      cage.position.y = .46 + .89 * f;
      rope.scale.y = 1.8 - (cage.position.y + .345);
      rope.position.y = 1.8 - rope.scale.y * .5;
      fire.visible = state.lit;
      light.material = state.lit ? honey : unlit;
      flags.visible = state.route === 'seasonal';
      flags.rotation.z = .35 + .12 * Math.sin(t * 2.7);
      moorings.visible = state.route === 'moorings';
    });
  }

  function drum(base) {
    const fixed = group(base), face = group(fixed, 0, .66, 0);
    face.rotation.x = -.39;
    cylinder(fixed, bronze, 0, .15, 0, .175,.39,.29);
    cylinder(face, red, 0,0,0,.427,.427,.46,12).rotation.x = pi / 2;
    for (const side of sides) {
      ring(face, gold, 0,0,side*.23,.408,.038);
      cylinder(face, pearl, 0,0,side*.232,.38,.38,.025,12).rotation.x = pi / 2;
    }
    cylinder(face, bronze, 0,0,.251,.102,.102,.043).rotation.x = pi / 2;
    if (!software) {
      for (let i = 0; i < 12; i++) {
        const a = pi * i / 6;
        box(face, gold, Math.sin(a)*.42, Math.cos(a)*.42, 0, .043,.035,.46).rotation.z = -a;
        box(face, cedar, Math.sin(a)*.309, Math.cos(a)*.309, .251, .026,.072,.012).rotation.z = -a;
      }
    }
    strut(fixed, bronze, [.28,.51,.197],[.513,.51,.197],.049);
    pack(fixed);
    const beaters = group(base, 0,1.184,.117);
    for (const side of sides) {
      strut(beaters, cedar, [0,0,0],[side*.214,-.476,.294],.027);
      cylinder(beaters, green, .214*side,-.476,.294,.086,.086,.139).rotation.x = pi/2;
    }
    pack(beaters);
    const lever = group(base, .506, .51, .197);
    box(lever, bronze, 0,.231,0, .057,.46,.059);
    const handle = box(lever, red, 0,.45,0,.107,.174,.107);
    const active = handle.material;
    hinge(s => s.silenced, (f, t) => {
      // Three short notes, one long rest, matching Pell's clue.
      const beat = (t * 2.25) % 6;
      beaters.rotation.x = -(1 - f) * (beat < 3 ? .27 * Math.sin(pi * beat) ** 2 : 0) - .81 * f;
      lever.rotation.z = -.84 * (1 - f);
      handle.material = state.silenced ? ice : active;
    });
  }

  function valve(base) {
    const fixture = group(base);
    cylinder(fixture, blue, 0,.132,0,.387,.456,.264);
    cylinder(fixture, gold, 0,.27,0,.42,.42,.065);
    cylinder(fixture, green, 0,.479,0,.191,.229,.379);
    const stop = cylinder(fixture, bronze, 0,.339,.19,.164,.164,.304);
    stop.rotation.x = pi / 2;
    cylinder(fixture, plum, 0,.339,.345,.105,.105,.023).rotation.x = pi / 2;
    for (const side of sides) {
      strut(fixture, bronze, [side*.38,.257,0],[side*.38,.463,0],.063);
      strut(fixture, bronze, [side*.38,.463,0],[side*.13,.463,0],.064);
      cylinder(fixture, gold,side*.38,.335,0,.091,.091,.059);
    }
    pack(fixture);
    const handles = group(base, 0,.7,0);
    cylinder(handles, gold, 0,-.136,0,.046,.046,.29);
    ring(handles, red, 0,0,0,.332,.055).rotation.x = pi / 2;
    for (const side of sides) {
      cylinder(handles, gold, side*.331,.091,0,.046,.046,.232);
      box(handles, bronze, 0,0,0,.653,.041,.038).rotation.y = side === 1 ? pi/2 : 0;
    }
    pack(handles);
    const flow = group(base,0,.329,.39);
    for (const side of sides) box(flow, ice, side*.03,-.123,.039,.056,.278,.059).rotation.x = -.29;
    halo(flow,0,-.116,0,1.23,'#42deff',.82);
    const plants = group(base), reservoirs = group(base);
    for (const side of sides) {
      for (const lean of [-.57,0,.57]) {
        mesh(plants,'OctahedronGeometry',[1,0], lean === 0 ? '#90cb50' : green,
          side*.356 - lean*.131,.267,.224,[.069,.236,.07]).rotation.z = lean;
      }
      cylinder(reservoirs, bronze, side*.349,.21,.247,.129,.113,.38,9);
      cylinder(reservoirs, ice, side*.349,.402,.247,.111,.111,.016,9);
    }
    pack(reservoirs); pack(plants); pack(flow);
    hinge(s => s.released, (f,t) => {
      handles.position.y = .68 + .194 * f;
      handles.rotation.y = .22 + f*pi*1.5;
      flow.visible = state.released;
      flow.scale.x = 1 + .19 * Math.cos(t*9);
      plants.visible = state.allocation === 'gardens';
      reservoirs.visible = state.allocation === 'cisterns';
    });
  }

  function nightWindow(base) {
    const frame = group(base);
    for (const side of sides) {
      box(frame, blue, side * .47,.599,0,.115,1.2,.194);
      cylinder(frame, gold, side * .47,.104,0,.143,.168,.172);
    }
    box(frame, bronze, 0,.286,0,1.21,.096,.289);
    box(frame, '#203c63', 0,.801,0,.87,1.04,.157);
    const vault = group(frame,0,1.186,0);
    cylinder(vault, '#263d68', 0,0,0,.458,.458,.148,16).rotation.x = pi/2;
    ring(vault, gold,0,0,0,.466,.067);
    for (const side of sides) {
      // The full brass armillary can be read from either bank.
      const panel = group(vault);
      panel.rotation.y = side === 1 ? 0 : pi;
      ring(panel, bronze,0,0,.092,.31,.025);
      box(panel, gold,0,0,.109,.032,.829,.041).rotation.z = -.76;
      box(panel, gold,0,0,.109,.032,.829,.041).rotation.z = .81;
      cylinder(panel, ice,0,0,.138,.132,.132,.051,8).rotation.x = pi/2;
      if (!software) for (let i = 0; i < 7; i++) {
        const a = 2 * pi * i / 7;
        box(panel, honey,.37*Math.sin(a),.37*Math.cos(a),.11,.039,.051,.022).rotation.z = -.8;
      }
    }
    halo(vault,0,0,.172,2.15,'#4dcbff',.73);
    pack(frame);
    const lantern = group(base, 0,.56,0);
    cylinder(lantern, honey, 0,0,0,.158,.147,.364,6);
    for (const y of [-.2,.204]) cylinder(lantern, bronze,0,y,0,.172,.19,.061,6);
    halo(lantern, 0,0,.108,2.33,'#ff9223',.98);
    pack(lantern);
    hinge(s => s.windowLit, f => {
      lantern.visible = state.windowLit;
      lantern.position.z = .262;
      lantern.position.y = .384 + .224 * f;
    });
  }

  function cradle(base) {
    const bowl = group(base);
    cylinder(bowl, cedar, 0,.24,0,.441,.292,.373);
    for (const [y,r] of [[.117,.345],[.416,.458]]) cylinder(bowl, gold,0,y,0,r,r,.049);
    box(bowl, green,0,.53,0,.563,.256,.372);
    const lid = group(base,0,.651,-.181);
    box(lid, green,0,.05,.181,.611,.101,.399);
    box(lid, gold,0,.046,.38,.107,.138,.033);
    for (const angle of [0,pi/2]) box(lid, pearl,0,.109,.161,.26,.02,.056).rotation.y = angle;
    const slings = group(base);
    for (const side of sides) {
      strut(bowl, bronze, [side*.342,.315,0],[side*.431,.9,0],.031);
      const seed = mesh(slings,'OctahedronGeometry',[1,0],honey,side*.371,.714,.153,[.092,.16,.109]);
      seed.rotation.z = .42 * side;
      halo(slings,side*.377,.731,.156,.88,'#ffad57');
    }
    pack(bowl); pack(lid); pack(slings);
    hinge(s => s.chestOpen, f => {
      lid.rotation.x = -1.37 * f;
      slings.visible = state.cradles;
    });
  }

  function blossom(base, side) {
    const foot = group(base);
    cylinder(foot, blue,0,.123,0,.313,.42,.246);
    cylinder(foot, gold,0,.26,0,.32,.32,.048);
    cylinder(foot, green,0,.52,0,.124,.213,.53);
    cylinder(foot, bronze,0,.786,0,.26,.126,.16);
    const arch = group(foot,0,1.119,-.04);
    ring(arch, gold,0,0,0,.452,.033);
    const bud = mesh(arch,'OctahedronGeometry',[1,0],blue,0,.025,.089,[.197,.33,.197]);
    pack(foot);
    const petals = [], count = software ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const hinge = group(base, 0,.77,0);
      hinge.rotation.y = i * 2 * pi / count;
      const blade = group(hinge,0,0,.14);
      mesh(blade,'OctahedronGeometry',[1,0],i%2 ? '#579db0' : '#bba3ec',0,.225,0,[.139,.306,.067]);
      petals.push(blade);
    }
    const light = group(arch,0,.025,.091);
    halo(light,0,0,0,2.9,'#ff9023',.97);
    halo(light,0,0,.08,1.51,'#ffe85c',.98);
    const necklace = group(light);
    const beads = batch(necklace, { unlit: true, cast:false });
    for (let i=0; i<5; i++) {
      const a = (i-2)*.49;
      beads.stamp('flower', '#fff7b4', .46*Math.sin(a),.448*Math.cos(a),-.051,.053,.094,.053);
    }
    beads.flush();
    hinge(s => s.lanterns.includes(side), (f,t) => {
      light.visible = state.lanterns.includes(side);
      necklace.visible = state.pattern === 'many-lights';
      const shelter = light.visible && state.pattern === 'warm-hearths';
      bud.material = light.visible ? honey : unlit;
      bud.scale.x = bud.scale.z = shelter ? .303 : .197;
      light.scale.setScalar(shelter ? 1.45 : 1);
      bud.position.y = .026 + f*(.068 + .033*Math.sin(t*2.43));
      for (const blade of petals) blade.rotation.x = .176 + f*1.116;
    });
  }

  // The two road patterns are marked at each lit terrace and echoed by
  // either a constellation or clusters of stronger lights above the fire.
  function seedFlight(camp) {
    if (!camp) return;
    const sky = group(root, camp.x+.5, 0, camp.y+.5);
    const count = software ? 9 : 21;
    const T = kit.THREE, seeds = [], parts = [];
    // Every seed shares one unlit mesh, including the two gold wings.
    // Their individual transforms are in the coordinate space of the fire.
    const petals = software ? null : kit.own(new T.InstancedMesh(
      kit.geometry('OctahedronGeometry',1,0), bright('#ffffff'), count * 3));
    const matrix = new T.Matrix4();
    if (petals) {
      petals.frustumCulled = false;
      petals.instanceMatrix.setUsage(T.DynamicDrawUsage);
      sky.add(petals);
      for (const side of [0,...sides]) {
        const m = new T.Matrix4().makeRotationZ(-.75 * side);
        m.scale(side ? new T.Vector3(.019,.063,.018) : new T.Vector3(.035,.067,.035));
        m.setPosition(side*.046, side ? .054 : 0, 0);
        parts.push(m);
      }
      for (let i = 0; i < count * 3; i++) petals.setColorAt(i, new T.Color(i % 3 ? '#ffbe64' : '#fff1a1'));
    }
    for (let i = 0; i < count; i++) {
      const sprout = group(sky);
      if (software) mesh(sprout, 'OctahedronGeometry',[1,0],honey,0,0,0,[.046,.089,.046]);
      if (i < 6) halo(sprout,0,0,0,.724,'#ff982a',.93);
      seeds.push(sprout);
    }
    motions.push(time => {
      sky.visible = state.seeds;
      if (!sky.visible) return;
      const grouped = state.pattern === 'warm-hearths';
      seeds.forEach((node, i) => {
        const phase = (.13 + i*.618034 + time*.108) % 1;
        node.visible = !grouped || i < 6;
        if (!node.visible) return;
        const x = grouped ? (i%3-1)*1.58 : 4.7*(i/count-.5);
        node.position.set(x + Math.sin(i*2+phase*4)*.28,1.49+1.77*phase,-.72-.65*Math.cos(i*3)-phase);
        node.rotation.z = .41 * Math.sin(time+i);
        node.rotation.y = time*.59 + i*.53;
        node.scale.setScalar((grouped ? 1.52 : 1) * Math.min(1,phase*8,(1-phase)*8));
        if (petals) {
          node.updateMatrix();
          for (let j = 0; j < 3; j++) petals.setMatrixAt(3*i+j,matrix.multiplyMatrices(node.matrix,parts[j]));
        }
      });
      if (petals) {
        petals.count = (grouped ? 6 : count) * 3;
        petals.instanceMatrix.needsUpdate = true;
      }
    });
  }

  function signpost(base) {
    const frame = group(base);
    const orchard = game.episode.id === 'walking-orchard';
    const sky = game.episode.id === 'sky-seed-vigil';
    const body = orchard ? cedar : blue;
    cylinder(frame, body,0,.101,0,.392,.45,.202,8);
    cylinder(frame, gold,0,.222,0,.384,.384,.045,8);
    cylinder(frame, body,0,.427,0,.099,.157,.37,6);
    const head = group(frame, 0,.86,0);
    head.rotation.x = -.6;
    if (orchard) {
      box(head, body,0,0,0,.526,.526,.098).rotation.z = pi/4;
    } else {
      ring(head, sky ? '#bca4f1' : gold,0,0,0,.324,.053);
      if (!sky) cylinder(head, blue,0,0,0,.312,.312,.067).rotation.x = pi/2;
    }
    pack(frame);
    const beacon = group(base,0,.86,.074);
    beacon.rotation.x = -.6;
    const needle = mesh(beacon,'OctahedronGeometry',[1,0],bronze,0,0,0,[.147,.23,.137]);
    const flare = group(beacon);
    halo(flare,0,0,0,2.68,'#ff9335',.94);
    for (const side of sides) box(flare,honey,.124*side,.372,0,.286,.059,.088).rotation.z = -.53*side;
    pack(flare);
    hinge(s => s.exitReady, (f,t) => {
      flare.visible = state.exitReady;
      needle.material = state.exitReady ? honey : dulled;
      beacon.position.y = .86 + f*(.194+.059*Math.sin(t*2.9));
    });
  }

  for (const item of game.interactables ?? []) {
    const base = mount(item.id, item.position);
    switch (item.art) {
      case 'root-braid': braid(base); break;
      case 'orchard': graftingTree(base); break;
      case 'waypost': mast(base); break;
      case 'signal-drum': drum(base); break;
      case 'valve': valve(base); break;
      case 'night-window': nightWindow(base); break;
      case 'seed': cradle(base); break;
      case 'lantern': blossom(base, item.id.split('-')[1]); break;
      default: box(base, cedar, 0,.31,0,.63,.62,.63);
    }
  }
  if (game.map.exit) signpost(mount('exit', game.map.exit.position || game.map.exit));
  if (game.episode.id === 'sky-seed-vigil') seedFlight(game.map.camp?.position || game.map.camp);

  // The Three.js raycaster otherwise tests descendants of hidden groups,
  // including flags not chosen by the players and the unlit exit's arrow.
  for (const site of sites) site.traverse(node => {
    if (node.isGroup) node.raycast = () => node.visible;
  });

  function tick(time = 0, dt = 0, still = false) {
    for (const move of motions) move(still ? 0 : time, dt, still);
  }
  function sync(next, instant = false) {
    state = landmarkState(next);
    if (instant) tick(0,0,true);
  }
  sync(game, true);
  return { sync, tick, diagnostics: () => state };
}
