// Deterministic journey helpers. Only use information visible in a viewer snapshot.
export const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
export const key = p => `${p.x},${p.y}`;
export const alive = actor => actor && !actor.dead && actor.hp > 0;
const walkable = (view, p) => view.map.rows[p.y]?.[p.x] !== undefined && !'#~T'.includes(view.map.rows[p.y][p.x]);
// Movement and visibility diverge at the river. Deep water blocks footsteps,
// while ranged attacks and healing spells can travel over its surface.
export function sight(view, from, to) {
  const opaque = (x, y) => !view.map.rows[y]?.[x] || '#T'.includes(view.map.rows[y][x]);
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  while (x !== to.x || y !== to.y) {
    const twice = 2 * error, px = x, py = y;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
    if (x !== px && y !== py && opaque(x, py) && opaque(px, y)) return false;
    if ((x !== to.x || y !== to.y) && opaque(x, y)) return false;
  }
  return true;
}
export function paths(view, actor) {
  const result = new Map([[key(actor.position), { point: actor.position, cost: 0, path: [] }]]);
  const queue = [result.get(key(actor.position))];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const here = queue.shift();
    if (here.cost !== result.get(key(here.point)).cost) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const point = { x: here.point.x + dx, y: here.point.y + dy };
      if (!walkable(view, point)) continue;
      if (dx && dy && (!walkable(view, { x: point.x, y: here.point.y }) || !walkable(view, { x: here.point.x, y: point.y }))) continue;
      const occupant = view.actors.find(a => a.id !== actor.id && !a.dead && key(a.position) === key(point));
      const enemy = occupant && occupant.kind !== actor.kind;
      if (enemy && alive(occupant) && !occupant.conditions?.some(c => ['incapacitated', 'unconscious', 'paralyzed', 'stunned', 'petrified'].includes(c))) continue;
      const cost = here.cost + (enemy || view.map.rows[point.y][point.x] === '^' ? 10 : 5) + (actor.conditions?.includes('prone') ? 5 : 0);
      if (cost >= (result.get(key(point))?.cost ?? Infinity)) continue;
      const entry = { point, cost, path: [...here.path, point], occupied: !!occupant };
      result.set(key(point), entry); queue.push(entry);
    }
  }
  return [...result.values()].filter(point => !point.occupied);
}
