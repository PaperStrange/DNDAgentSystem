// Suggested visiting order only. The server decides which goals are complete.
// A site or encounter ID is a lookup into this viewer's current snapshot.
// No coordinates, private goals or choice outcomes are needed to plot a stop.
const stops = [
  ['p0-carry', 'p0-ember', 'findEmber'],
  ['p0-promise', 'p0-keeper', 'findKeeper'],
  ['p0-clear', 'p0-rushes', 'findSparks'],
  ['p0-light', 'p0-lamp', 'findLamp'],

  ['p1-agreement', 'p1-grower', 'findGrower'],
  ['p1-roots', 'p1-rootwalk', 'findBranches'],
  ['p1-signal', 'p1-rafter', 'findRafter'],
  ['p1-untangle', 'p1-root-braid', 'findBraid'],
  ['p1-carry', 'p1-seedkeeper', 'findSeedkeeper'],
  ['p1-quay', 'p1-sapquay', 'findBeetles'],
  ['p1-light', 'p1-marking-post', 'findMarker'],

  ['p2-read', 'p2-clockkeeper', 'findLedger'],
  ['p2-silence', 'p2-signal-drum', 'findDrum'],
  ['p2-mountain', 'p2-apprentice', 'findDial'],
  ['p2-mountain', 'p2-night-window', 'findWindow'],
  ['p2-tools', 'p2-survey', 'findMeasures'],
  ['p2-release', 'p2-gutter-valve', 'findValve'],
  ['p2-weather', 'p2-rain', 'findRain'],
  ['p2-decide', 'p2-gardener', 'findGardener'],

  ['p3-understand', 'p3-skykeeper', 'findVigil'],
  ['p3-lanterns', 'p3-west-light', 'findWest'],
  ['p3-wind', 'p3-ribbons', 'findWind'],
  ['p3-cradles', 'p3-seedmender', 'findCradles'],
  ['p3-lanterns', 'p3-middle-light', 'findMiddle'],
  ['p3-sentinel', 'p3-windbreak', 'findSentinels'],
  ['p3-lanterns', 'p3-east-light', 'findEast'],
  ['p3-choice', 'p3-roadwarden', 'findWarden'],
];

function nearestFoe(game, encounterId) {
  const from = game.me?.position;
  const distance = p => from ? Math.max(Math.abs(from.x - p.x), Math.abs(from.y - p.y)) : 0;
  return game.actors?.filter(a => a.kind === 'monster' && a.encounterId === encounterId &&
    a.position && a.hp > 0 && !a.dead && !a.departed)
    .sort((a, b) => distance(a.position) - distance(b.position))[0];
}

export function goalGuide(game) {
  const sites = new Map([...game.npcs, ...game.interactables].map(s => [s.id, s]));
  const rows = game.objectives.map(objective => ({ objective, done: 0, total: 0 }));
  const byId = new Map(rows.map(row => [row.objective.id, row]));
  let next;
  for (const [id, stop, hint] of stops) {
    const row = byId.get(id);
    if (!row) continue;
    row.total++;
    const site = sites.get(stop);
    if (row.objective.complete || site?.resolved) { row.done++; continue; }
    const target = site || nearestFoe(game, stop);
    if (!target?.position || row.target) continue;
    row.target = target;
    row.hint = hint;
    if (!next || target.encounterId && target.encounterId === game.encounterId) next = row;
  }
  return { rows, next: next || rows.find(row => !row.objective.complete) };
}

export const readyForExit = game => !!game.objectives?.length && game.objectives.every(goal => goal.complete);

const decisions = [
  ['crossing-light', 'road-charter', { share: 'commonOil', steward: 'reserveOil' }],
  ['walking-orchard', 'orchard-route', { seasonal: 'openLane', moorings: 'sharedBerths' }],
  ['rain-clockhouse', 'rain-allocation', { gardens: 'gardenRain', cisterns: 'cisternRain' }],
  ['sky-seed-vigil', 'road-pattern', { 'many-lights': 'waylights', 'warm-hearths': 'hearths' }],
];

// At the last fire, recall the choices of the entire party, in road order.
// Older saves may lack a choice. Never fill the gap with a default branch.
export function campMemories(game) {
  if (!['camp', 'ended'].includes(game.phase)) return [];
  const memories = [];
  for (const [chapter, key, labels] of decisions) {
    if (chapter !== game.episode.id && game.phase !== 'ended') continue;
    const value = game.decisions?.[key];
    if (Object.hasOwn(labels, value)) memories.push({ chapter, key, message: labels[value] });
  }
  return memories;
}
