// Browser journey policy. Every mutation uses the rendered controls; evaluate is
// used only to inspect the public viewer snapshot, never to send game commands.
import assert from 'node:assert/strict';
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
const key = p => `${p.x},${p.y}`;
const alive = actor => actor && !actor.dead && actor.hp > 0;
const control = (page, name) => page.locator(`[data-focus="${name}"]`);
const snapshot = page => page.evaluate(() => structuredClone(window.__campaignApp.state.view));
const walkable = (view, p) => view.map.rows[p.y]?.[p.x] !== undefined && !'#~T'.includes(view.map.rows[p.y][p.x]);
function sight(view, from, to) {
  let x = from.x, y = from.y, error = Math.abs(to.x - x) - Math.abs(to.y - y);
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  while (x !== to.x || y !== to.y) { const twice = 2 * error, px = x, py = y; if (twice >= dy) { error += dy; x += sx; } if (twice <= dx) { error += dx; y += sy; } if (x !== px && y !== py && !walkable(view, { x, y: py }) && !walkable(view, { x: px, y })) return false; if ((x !== to.x || y !== to.y) && !walkable(view, { x, y })) return false; } return true;
}
function paths(view, actor) {
  const result = new Map([[key(actor.position), { point: actor.position, cost: 0, path: [] }]]), queue = [result.get(key(actor.position))];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost); const here = queue.shift(); if (here.cost !== result.get(key(here.point)).cost) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue; const point = { x: here.point.x + dx, y: here.point.y + dy };
      if (!walkable(view, point) || dx && dy && (!walkable(view, { x: point.x, y: here.point.y }) || !walkable(view, { x: here.point.x, y: point.y }))) continue;
      const occupant = view.actors.find(a => a.id !== actor.id && !a.dead && key(a.position) === key(point)); if (occupant && occupant.kind !== actor.kind) continue;
      const cost = here.cost + (occupant || view.map.rows[point.y][point.x] === '^' ? 10 : 5); if (cost >= (result.get(key(point))?.cost ?? Infinity)) continue;
      const entry = { point, cost, path: [...here.path, point], occupied: !!occupant }; result.set(key(point), entry); queue.push(entry);
    }
  }
  return [...result.values()].filter(point => !point.occupied);
}
export async function createBrowserJourney(pages, { capture = async () => {}, onMilestone = async () => {} } = {}) {
  const host = pages[0], pageById = new Map(), coverage = { actions: {}, episodes: [], reactions: 0, rests: 0, commands: 0 };
  for (const page of pages) pageById.set((await snapshot(page)).me.id, page);
  const view = async (page = host) => (await snapshot(page)).game;
  async function synchronized(page) { const version = (await snapshot(host)).campaign.version; await page.waitForFunction(v => window.__campaignApp.state.view.campaign.version >= v, version); }
  async function change(page, perform, label) {
    await synchronized(page); const version = (await snapshot(page)).campaign.version;
    await perform();
    await page.waitForFunction(previous => window.__campaignApp.state.view.campaign.version > previous || !!window.__campaignApp.state.error, version, { timeout: 12000 });
    const error = await page.evaluate(() => window.__campaignApp.state.error); if (error) throw new Error(label + ': ' + error);
    const latest = (await snapshot(page)).campaign.version; await host.waitForFunction(v => window.__campaignApp.state.view.campaign.version >= v, latest);
    if (++coverage.commands > 2400) throw new Error('Browser journey exceeded command budget');
  }
  async function act(page, action) {
    await synchronized(page);
    const run = async () => {
      if (action.type === 'reaction') { await control(page, action.accept ? 'reaction-accept' : 'reaction-decline').click(); coverage.reactions++; return; }
      if (['endturn','enemy-turn'].includes(action.type)) return control(page, action.type).click();
      if (action.type === 'rest') { if (await control(page, 'rest').isVisible()) await control(page, 'rest').click(); else { await control(page, 'more-actions').click(); await control(page, 'action-rest').click(); } if (action.kind === 'short') await page.locator('#hit-dice').fill(String(action.hitDice || 0)); await control(page, action.kind + '-rest').click(); coverage.rests++; return; }
      if (action.type === 'wait') { if (!await control(page, 'action-wait').isVisible()) await control(page, 'more-actions').click(); await control(page, 'action-wait').click(); await page.locator('#wait-hours').fill(String(action.hours)); return control(page, 'confirm-wait').click(); }
      if (!await control(page, 'action-' + action.type).isVisible()) await control(page, 'more-actions').click();
      await control(page, 'action-' + action.type).click();
      if (action.type === 'move') {
        const cursor = await page.evaluate(() => window.__campaignApp.state.tile || window.__campaignApp.state.view.game.me.position);
        await page.locator('.tactical-canvas').focus();
        for (let n = 0; n < Math.abs(action.x - cursor.x); n++) await page.keyboard.press(action.x > cursor.x ? 'ArrowRight' : 'ArrowLeft');
        for (let n = 0; n < Math.abs(action.y - cursor.y); n++) await page.keyboard.press(action.y > cursor.y ? 'ArrowDown' : 'ArrowUp');
        return page.keyboard.press('Enter');
      }
      if (['dodge','dash','disengage','stand','pickup'].includes(action.type)) return;
      if (['search','hide'].includes(action.type)) return control(page, 'use-' + action.type).click();
      if (action.type === 'attack' && action.weaponId) await page.locator('#action-weapon').selectOption(action.weaponId);
      if (action.type === 'cast') { await page.locator('#action-spell').selectOption(action.spellId); if (action.slotLevel) await page.locator('#spell-slot').selectOption(String(action.slotLevel)); if (action.useMagicInitiate) await page.locator('.action-targets input[type="checkbox"]').first().check(); }
      if (action.type === 'feature') { await page.locator('#action-feature').selectOption(action.featureId); if (action.mode) await page.locator('#feature-mode').selectOption(action.mode); }
      if (action.thrown) await page.locator('.action-targets label').filter({ hasText: /Throw this weapon/ }).locator('input').check();
      if (action.extraLightAttack) await page.locator('.action-targets label').filter({ hasText: /extra Light/ }).locator('input').check();
      const targets = action.targetIds || (action.targetId ? [action.targetId] : []);
      if (await page.locator('.multi-targets').count()) { for (const id of targets) await page.locator(`input[data-target-id="${id}"]`).check(); }
      else if (targets.length) await page.locator('#action-target').selectOption(targets[0]);
      await control(page, 'use-target-action').click();
      if (action.type === 'interact' && action.targetId !== 'exit') await control(page, 'choice-' + action.choiceId).click();
    };
    await change(page, run, JSON.stringify(action)); coverage.actions[action.type] = (coverage.actions[action.type] || 0) + 1;
  }
  async function moveToward(page, destination, { range = 5, combat = false, needSight = false } = {}) {
    const state = await view(page), me = state.me, reachable = paths(state, me);
    const goals = reachable.filter(entry => distance(entry.point, destination) <= range && (!needSight || sight(state, entry.point, destination))).sort((a, b) => a.cost - b.cost || distance(a.point, destination) - distance(b.point, destination));
    if (!goals.length) throw new Error('No route to ' + JSON.stringify(destination) + ' in ' + state.episode.id);
    const goal = goals[0]; if (!goal.cost) return false; let target = goal.point;
    if (combat && goal.cost > me.turn.movementFeet) { const desired = new Set(goal.path.map(key)); const progress = reachable.filter(entry => entry.cost > 0 && entry.cost <= me.turn.movementFeet && desired.has(key(entry.point))).sort((a, b) => b.cost - a.cost); if (!progress.length) return false; target = progress[0].point; }
    await act(page, { type: 'move', ...target }); return true;
  }
  async function combat() {
    const original = await view(); let loops = 0, offeredSwap = false;
    await capture(host, original.episode.id + '-combat-desktop', false); await capture(pages[1], original.episode.id + '-combat-mobile', false);
    while ((await view()).phase === 'combat') {
      if (++loops > 500) throw new Error('Combat deadlock in ' + original.episode.id);
      const state = await view();
      if (state.reaction) { const page = pageById.get(state.reaction.memberId); await capture(page, original.episode.id + '-reaction-' + coverage.reactions, false); await act(page, { type: 'reaction', reactionId: state.reaction.id, accept: true }); continue; }
      if (!offeredSwap) {
        offeredSwap = true;
        for (const page of pages) { const own = await view(page); if (own.actionCatalog.actions.some(item => item.id === 'initiative-swap')) { const ally = state.actors.find(actor => actor.kind === 'player' && actor.id !== own.me.id && alive(actor)); if (ally) { await act(page, { type: 'initiative-swap', targetId: ally.id }); } break; } }
        if ((await view()).reaction) continue;
      }
      const page = pageById.get(state.turn?.actorId);
      if (!page) { await act(host, { type: 'enemy-turn' }); continue; }
      let own = await view(page), me = own.me;
      if (!alive(me)) { await act(page, { type: 'endturn' }); continue; }
      if (me.classId === 'fighter' && me.hp <= me.maxHp - 5 && me.turn.bonusActions > 0 && me.resources.secondWind > 0) { await act(page, { type: 'feature', featureId: 'second-wind' }); continue; }
      const hurt = own.actors.filter(a => a.kind === 'player' && !a.dead && a.hp < a.maxHp).sort((a, b) => (a.hp === 0 ? -100 : a.hp / a.maxHp) - (b.hp === 0 ? -100 : b.hp / b.maxHp))[0];
      if (me.classId === 'cleric' && hurt && (hurt.hp === 0 || hurt.hp <= Math.ceil(hurt.maxHp / 3)) && me.turn.bonusActions > 0 && (me.resources.magicInitiate > 0 || me.spellSlots[1] > 0) && distance(me.position, hurt.position) <= 60 && sight(own, me.position, hurt.position)) { await act(page, { type: 'cast', spellId: 'healing-word', targetId: hurt.id, useMagicInitiate: me.resources.magicInitiate > 0 }); continue; }
      own = await view(page); me = own.me;
      const enemies = own.actors.filter(a => a.kind === 'monster' && alive(a) && (!own.encounterId || a.encounterId === own.encounterId || a.id.startsWith(own.encounterId + ':'))).sort((a, b) => distance(me.position, a.position) - distance(me.position, b.position) || a.hp - b.hp);
      if (!enemies.length) throw new Error('No enemy in active combat'); const target = enemies[0];
      if (me.turn.actions > 0 || me.turn.extraNonMagicActions > 0) {
        if (me.classId === 'cleric') {
          if (distance(me.position, target.position) <= 60 && sight(own, me.position, target.position)) { await act(page, { type: 'cast', spellId: me.turn.actions > 0 && me.spellSlots[1] > 1 && target.hp >= 10 ? 'guiding-bolt' : 'sacred-flame', targetId: target.id }); continue; }
          if (me.turn.movementFeet > 0 && await moveToward(page, target.position, { range: 60, combat: true, needSight: true })) continue;
        } else {
          const weaponId = me.classId === 'rogue' && distance(me.position, target.position) > 5 && me.ammo.arrows > 0 ? 'shortbow' : me.weaponId;
          const weapon = own.actionCatalog.weapons.find(item => item.id === weaponId), range = weapon.ranged ? weapon.rangeFeet : weapon.reachFeet;
          if (distance(me.position, target.position) <= range && sight(own, me.position, target.position)) { await act(page, { type: 'attack', weaponId, targetId: target.id }); continue; }
          if (me.turn.movementFeet > 0 && await moveToward(page, target.position, { range, combat: true, needSight: true })) continue;
        }
        if (me.turn.actions > 0) { await act(page, { type: 'dash' }); continue; }
      }
      if (me.classId === 'fighter' && me.resources.actionSurge > 0 && !me.turn.actionSurged && distance(me.position, target.position) <= 5 && target.hp > 8) { await act(page, { type: 'feature', featureId: 'action-surge' }); continue; }
      await act(page, { type: 'endturn' });
    }
    assert.notEqual((await view()).phase, 'defeat', 'Party must survive the real encounter');
  }
  async function travel(destination) {
    let guard = 0;
    while (distance((await view()).me.position, destination) > 5) {
      if (++guard > 100) throw new Error('Travel deadlock at ' + JSON.stringify(destination));
      if ((await view()).phase === 'combat') { await combat(); continue; }
      await moveToward(host, destination); if ((await view()).phase === 'combat') { await combat(); continue; }
      const leader = (await view()).me.position;
      for (const page of pages.slice(1)) { const own = await view(page); if (!alive(own.me)) continue; if (distance(own.me.position, leader) > 10) await moveToward(page, leader, { range: 10 }); if ((await view()).phase === 'combat') { await combat(); break; } }
    }
    if ((await view()).phase === 'combat') await combat();
  }
  async function restAtCamp(long = false) {
    const camp = (await view()).map.camp.position || (await view()).map.camp;
    if ((await view()).phase !== 'camp') await travel(camp);
    for (const page of pages) {
      let own = await view(page); if (!alive(own.me)) continue;
      if (own.phase !== 'camp') { let guard = 0; while (distance(own.me.position, camp) > 5 && guard++ < 12) { await moveToward(page, camp); own = await view(page); } }
      if (long) await act(page, { type: 'rest', kind: 'long' });
      else if (own.me.hp < own.me.maxHp && own.me.hitDice.available > 0) await act(page, { type: 'rest', kind: 'short', hitDice: 1 });
    }
  }
  async function run() {
    for (let index = 0; index < 4; index++) {
      let state = await view(); assert.equal(state.episode.index, index);
      await capture(host, state.episode.id + '-desktop'); await capture(pages[1], state.episode.id + '-mobile');
      for (const target of [...state.npcs, ...state.interactables]) { if (target.resolved) continue; await travel(target.position); await act(host, { type: 'interact', targetId: target.id, choiceId: target.choices[0].id }); }
      let remaining = (await view()).actors.find(actor => actor.kind === 'monster' && alive(actor));
      while (remaining) { await travel(remaining.position); if ((await view()).phase === 'exploration' && alive((await view()).actors.find(actor => actor.id === remaining.id))) { await act(host, { type: 'attack', targetId: remaining.id }); await combat(); } if (index < 3) await restAtCamp(); remaining = (await view()).actors.find(actor => actor.kind === 'monster' && alive(actor)); }
      state = await view(); assert(state.objectives.every(objective => objective.complete), 'Objectives must complete through normal play');
      await travel(state.map.exit.position || state.map.exit); await act(host, { type: 'interact', targetId: 'exit' });
      state = await view(); coverage.episodes.push({ id: state.episode.id, level: state.me.level });
      await capture(host, state.episode.id + '-milestone-desktop'); await capture(pages[1], state.episode.id + '-milestone-mobile');
      if (index === 3) break;
      await onMilestone(index, coverage);
      // Advance real in-world time so the once-per-day long rest is available.
      await act(host, { type: 'wait', hours: 24 }); await restAtCamp(true);
      for (const page of pages) await change(page, () => control(page, 'level-confirm').click(), 'confirm milestone');
      await change(host, () => control(host, 'advance-campaign').click(), 'advance chapter');
      for (const page of pages) assert.equal((await view(page)).me.level, [1, 2, 3][index]);
      console.log('Browser campaign chapter complete: ' + state.episode.id + ', ' + coverage.commands + ' UI commands');
    }
    assert.equal((await view()).phase, 'ended'); assert.equal((await view()).me.level, 3); return coverage;
  }
  return { act, change, view, travel, combat, run, coverage };
}
