// Use only public, visible obstacles. The server still resolves each step,
// stops for encounters and can reject a move after a teammate acts.
const key = p => p.x + ',' + p.y;
const alive = actor => actor && !actor.dead && actor.hp > 0;
const walkable = (view, p) => view.map.rows[p.y]?.[p.x] !== undefined && !'#~T'.includes(view.map.rows[p.y][p.x]);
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
      const occupant = view.actors.find(a => a.id !== actor.id && !a.dead && !a.departed && key(a.position) === key(point));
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

// Suggest one move at a time. Never park inside the scenery, an NPC or
// another hero, even if the story object's underlying cell is walkable.
export function approachPath(game, target, reachable) {
  if (game.phase !== 'exploration' || game.reaction || !target?.position || !reachable.size) return [];
  const hero = game.actors.find(actor => actor.id === game.me.id);
  const distance = p => Math.max(Math.abs(p.x - target.position.x), Math.abs(p.y - target.position.y));
  if (!hero?.position || distance(hero.position) <= 1) return [];
  const avoid = new Set([...game.npcs, ...game.interactables].map(site => key(site.position)));
  const stops = paths(game, hero).filter(({ point }) => distance(point) === 1 && !avoid.has(key(point)));
  stops.sort((a, b) => a.cost - b.cost);
  for (const stop of stops) {
    const index = stop.path.findLastIndex(p => reachable.has(key(p)) && !avoid.has(key(p)));
    if (index >= 0) return stop.path.slice(0, index + 1);
  }
  return [];
}
