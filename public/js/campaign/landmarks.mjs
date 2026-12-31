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
