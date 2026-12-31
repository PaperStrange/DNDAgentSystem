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
        chestOpen: !!game.chronicle?.some(e => e.key === 'challenge.complete' &&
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
  const honey = bright('#fff1a1'), ice = bright('#8bf3ff');
  const motions = [];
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
    shadow(base, 0, 0, 1.3, 1.1);
    base.rotation.y = -.35;
    return base;
  }

  // Two living halves are pinned at the deck, then fold out to its edges.
  function braid(base) {
    base.rotation.y = pi / 2;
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
      b.stamp('box', gold, -.15 * side, .78, .17, .28, .115, .097, 0, 0, side * .31);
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
      }
    }
    b.stamp('box', gold, .06, .48, .22, .39, .24, .056, -.27);
    b.flush(); jewels.flush();
    halo(fruit, 0, 1.28, .09, 2.89, '#ff9629', .67);
    motions.push(() => { fruit.visible = state.grafted; });
  }

  function mast(base) {
    const frame = group(base);
    cylinder(frame, cedar, -.29, .94, 0, .057, .098, 1.86);
    box(frame, cedar, 0, 1.8, 0, .97, .094, .11);
    for (const y of [.14,.21,1.67,1.89]) cylinder(frame, gold, -.29, y, 0, .1, .1, .05);
    strut(frame, bronze, [-.28,1.38,0],[.1,1.8,0],.037);
    strut(frame, gold, [.17,.35,0],[.17,1.8,0],.013);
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
      fire.visible = state.lit;
      light.material = state.lit ? honey : kit.material(blue);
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
    pack(fixed);
    const beaters = group(base, 0,1.184,.117);
    for (const side of sides) {
      strut(beaters, cedar, [0,0,0],[side*.214,-.476,.294],.027);
      cylinder(beaters, green, .214*side,-.476,.294,.086,.086,.139).rotation.x = pi/2;
    }
    pack(beaters);
    const lever = group(base, .4, .51, .197);
    box(lever, bronze, 0,.231,0, .057,.46,.059);
    box(lever, red, 0,.45,0,.092,.14,.092);
    hinge(s => s.silenced, (f, t) => {
      // Three short notes, one long rest, matching Pell's clue.
      const beat = (t * 2.25) % 6;
      beaters.rotation.x = -(1 - f) * (beat < 3 ? .27 * Math.sin(pi * beat) ** 2 : 0) - .81 * f;
      lever.rotation.x = -.93 * (1 - f);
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
