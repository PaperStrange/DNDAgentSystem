// Small real-protocol prologue playtester. Decisions are based exclusively on
// viewer snapshots; it neither edits saved games nor calls the engine directly.
import assert from 'node:assert/strict';
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
const key = point => `${point.x},${point.y}`;
const alive = actor => actor && !actor.dead && actor.hp > 0;
const walkable = (view, point) => view.map.rows[point.y]?.[point.x] !== undefined && !'#~T'.includes(view.map.rows[point.y][point.x]);
function sight(view, from, to) {
  let { x, y } = from, error = Math.abs(to.x - x) - Math.abs(to.y - y);
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  while (x !== to.x || y !== to.y) {
    const twice = 2 * error, px = x, py = y;
    if (twice >= dy) { error += dy; x += sx; } if (twice <= dx) { error += dx; y += sy; }
    if (x !== px && y !== py && !walkable(view, { x, y: py }) && !walkable(view, { x: px, y })) return false;
    if ((x !== to.x || y !== to.y) && !walkable(view, { x, y })) return false;
  }
  return true;
}
function paths(view, actor) {
  const start = { point: actor.position, cost: 0, path: [] }, result = new Map([[key(actor.position), start]]), queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost); const here = queue.shift();
    if (here.cost !== result.get(key(here.point)).cost) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const point = { x: here.point.x + dx, y: here.point.y + dy };
      if (!walkable(view, point) || dx && dy && (!walkable(view, { x: point.x, y: here.point.y }) || !walkable(view, { x: here.point.x, y: point.y }))) continue;
      const occupant = view.actors.find(other => other.id !== actor.id && !other.dead && key(other.position) === key(point));
      if (occupant && occupant.kind !== actor.kind) continue;
      const cost = here.cost + (occupant || view.map.rows[point.y][point.x] === '^' ? 10 : 5);
      if (cost >= (result.get(key(point))?.cost ?? Infinity)) continue;
      const entry = { point, cost, occupied: !!occupant, path: [...here.path, point] }; result.set(key(point), entry); queue.push(entry);
    }
  }
  return [...result.values()].filter(entry => !entry.occupied);
}

export async function finishPrologue({ host, guest, campaignId }) {
  const clients = [host, guest], byId = new Map(clients.map(client => [client.view.me.id, client]));
  let commands = 0;
  const view = (client = host) => client.view.game;
  const act = async (client, action) => {
    assert.ok(++commands < 250, 'Prologue protocol command budget');
    const ack = await client.cmd('act', { campaignId, action });
    await Promise.all(clients.map(player => player.wait(m => m.t === 's:campaign' && m.stateVersion >= ack.stateVersion)));
    // Stay below the production per-connection burst limit.
    await new Promise(resolve => setTimeout(resolve, 20));
  };
  const move = async (client, destination, { range = 5, combat = false, needSight = false } = {}) => {
    const state = view(client), me = state.me, reachable = paths(state, me);
    const goal = reachable.filter(entry => distance(entry.point, destination) <= range && (!needSight || sight(state, entry.point, destination)))
      .sort((a, b) => a.cost - b.cost || distance(a.point, destination) - distance(b.point, destination))[0];
    assert.ok(goal, 'A route to ' + JSON.stringify(destination));
    if (!goal.cost) return false;
    let point = goal.point;
    if (combat && goal.cost > me.turn.movementFeet) {
      const desired = new Set(goal.path.map(key));
      const step = reachable.filter(entry => entry.cost > 0 && entry.cost <= me.turn.movementFeet && desired.has(key(entry.point))).sort((a, b) => b.cost - a.cost)[0];
      if (!step) return false; point = step.point;
    }
    await act(client, { type: 'move', ...point }); return true;
  };
  const combat = async () => {
    while (view().phase === 'combat') {
      const state = view();
      if (state.reaction) { await act(byId.get(state.reaction.memberId), { type: 'reaction', reactionId: state.reaction.id, accept: true }); continue; }
      const client = byId.get(state.turn?.actorId);
      if (!client) { await act(host, { type: 'enemy-turn' }); continue; }
      const own = view(client), me = own.me;
      if (!alive(me)) { await act(client, { type: 'endturn' }); continue; }
      if (me.classId === 'fighter' && me.hp <= me.maxHp - 5 && me.turn.bonusActions && me.resources.secondWind) {
        await act(client, { type: 'feature', featureId: 'second-wind' }); continue;
      }
      const target = own.actors.filter(actor => actor.kind === 'monster' && alive(actor)).sort((a, b) => distance(me.position, a.position) - distance(me.position, b.position) || a.hp - b.hp)[0];
      assert.ok(target);
      if (me.turn.actions > 0) {
        const range = me.classId === 'cleric' ? 60 : 5;
        if (distance(me.position, target.position) <= range && sight(own, me.position, target.position)) {
          await act(client, me.classId === 'cleric' ? { type: 'cast', spellId: 'sacred-flame', targetId: target.id } : { type: 'attack', targetId: target.id }); continue;
        }
        if (me.turn.movementFeet > 0 && await move(client, target.position, { range, combat: true, needSight: true })) continue;
        await act(client, { type: 'dash' }); continue;
      }
      await act(client, { type: 'endturn' });
    }
    assert.notEqual(view().phase, 'defeat');
  };
  const travel = async destination => {
    while (distance(view().me.position, destination) > 5) {
      if (view().phase === 'combat') { await combat(); continue; }
      await move(host, destination);
      if (view().phase === 'combat') { await combat(); continue; }
      if (distance(view(guest).me.position, view().me.position) > 10) await move(guest, view().me.position, { range: 10 });
      if (view().phase === 'combat') await combat();
    }
    if (view().phase === 'combat') await combat();
  };
  for (const target of [...view().npcs, ...view().interactables]) {
    await travel(target.position); await act(host, { type: 'interact', targetId: target.id, choiceId: target.choices[0].id });
  }
  let enemy = view().actors.find(actor => actor.kind === 'monster' && alive(actor));
  while (enemy) {
    await travel(enemy.position);
    if (alive(view().actors.find(actor => actor.id === enemy.id))) { await act(host, { type: 'attack', targetId: enemy.id }); await combat(); }
    enemy = view().actors.find(actor => actor.kind === 'monster' && alive(actor));
  }
  assert.ok(view().objectives.every(objective => objective.complete));
  await travel(view().map.exit); await act(host, { type: 'interact', targetId: 'exit' });
  assert.equal(view().phase, 'camp'); assert.equal(view().episode.index, 0);
  return commands;
}
