// Presentation is a projection of committed snapshots. It never supplies a
// movement route, random roll, or turn to the game engine.
const goals = ['p0-promise', 'p0-carry', 'p0-light', 'p0-clear'];
export function crossingState(game) {
  const completed = new Set(game?.objectives?.filter(o => o.complete).map(o => o.id));
  return {
    charter: game?.decisions?.['road-charter'] || null,
    ember: !!game?.supplies?.shared_ember,
    beacon: completed.has('p0-light'),
    settled: completed.has('p0-clear'),
    ferry: game?.episode?.id === 'crossing-light' && goals.every(id => completed.has(id)),
  };
}

// Resuming or opening a game establishes a baseline. A second snapshot of the
// same event (e.g. an optional NPC variant arriving) cannot replay a cue.
export function newMoments(previous, game) {
  const none = { events: [], arrival: false };
  if (!previous || !game || previous.episode?.id !== game.episode?.id ||
      previous.contentRevision !== game.contentRevision) return none;
  const end = previous.chronicle?.at(-1)?.id;
  if (!Number.isSafeInteger(end) || !(game.chronicle?.at(-1)?.id > end)) return none;
  const events = game.chronicle.filter(e => e.id > end && !e.privateTo);
  return { events, arrival: crossingState(game).ferry && !crossingState(previous).ferry };
}

export function committedSteps(events, actorId, start, end, rows) {
  const passable = (x, y) => !!rows[y]?.[x] && !'#~T'.includes(rows[y][x]);
  const path = [];
  let last = start;
  for (const e of events) {
    if (e.key !== 'rules.move' || e.args?.id !== actorId || e.args.distanceFeet === 0) continue;
    const to = e.args.to;
    if (!last || !Number.isInteger(to?.x) || !Number.isInteger(to.y) || !passable(to.x, to.y)) return [];
    const dx = Math.abs(last.x - to.x), dy = Math.abs(last.y - to.y);
    if (Math.max(dx, dy) !== 1 || dx && dy && (!passable(last.x, to.y) || !passable(to.x, last.y))) return [];
    last = to;
    path.push({ x: to.x, y: to.y });
  }
  return last?.x === end?.x && last?.y === end?.y ? path : [];
}

export const stepSeconds = .16;

// Find a real continuous mooring, even when an old save has the narrow
// channel. The two-cell ferry cannot sit across a bridge or on the bank.
export function mooring(rows, arrived = false) {
  const top = arrived ? rows.length - 3 : 1;
  const depth = arrived ? 2 : 3;
  const channel = rows.slice(top,top+depth);
  if (channel.length !== depth) return null;
  const xs = Array.from(channel[0], (_,x) => x).filter(x=>channel.every(row=>row[x]==='~'));
  if (!xs.length) return null;
  return { x:xs[Math.floor(xs.length/2)], y:top, depth };
}
