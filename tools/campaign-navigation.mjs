// Deterministic journey helpers. Only use information visible in a viewer snapshot.
export const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
export const key = p => `${p.x},${p.y}`;
export const alive = actor => actor && !actor.dead && actor.hp > 0;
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
export { paths } from '../public/js/campaign/routes.mjs';
