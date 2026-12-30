import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from './_fixture.mjs';
import { createPilotService } from '../../server/pilot/service.mjs';
import { createCampaignNarrator } from '../../server/campaign/narration.mjs';
import { applyAction, createCampaignGame } from '../../server/campaign/engine.mjs';
import { reedwakeReplies } from '../../server/campaign/content.mjs';
import { renderCampaignEvent } from '../../public/shared/campaign-messages.mjs';

const members = [
  { id: 'private-id-one', name: 'first-hero', account: 'private-host', presetId: 'fighter', active: true },
  { id: 'private-id-two', name: 'second-hero', account: 'private-friend', presetId: 'cleric', active: true },
];
const campaignId = 'cmp_dialogue_fixture';
const key = 'campaign:' + campaignId;
const move = (x, y) => ({ type:'move', x, y });
const talk = (targetId, choiceId) => ({ type:'interact', targetId, choiceId });
const keeper = talk('p0-keeper', 'shared-oil');
const cook = talk('p0-cook', 'listen-to-tavi');
const used = { inputTokens: 95, outputTokens: 8, costCents: 1 };
const selection = (lineId, usage = used) => ({ text: JSON.stringify({ lineId }), usage });
const last = record => record.game.chronicle.findLast(e => e.key === 'story.choice');
function trigger(record, eventId = last(record).id) {
  return { kind: 'npc-dialogue', campaignId, episodeIndex: 0, version: record.version, eventId };
}
function act(record, member, ...actions) {
  for (const action of actions) {
    const result = applyAction(record.game, members[member].id, action);
    assert.equal(result.ok, true, JSON.stringify({ action, code:result.code }));
    record.game = result.game;
    record.version++;
  }
}
function fixture(t, { usageLimits, locale = 'en', options = {}, response = () => selection('oru-last-boat') } = {}) {
  const storage = database(t);
  const pilot = createPilotService({ storage, authorizeCampaign: () => true, usageLimits });
  const record = { id:campaignId, hostId:members[0].id, version:1, members:structuredClone(members), narrationLocale:locale,
    game:createCampaignGame({ campaignId, members, narrationLocale:locale, seed:421 }) };
  act(record, 0, move(1,4), move(3,3), keeper);
  const read = () => storage.readJson(key, null);
  const save = value => storage.writeJson(key,value);
  save(record);
  const calls = [], changes = [];
  const dependencies = { storage, pilot, available:() => true, npcDialogue:true,
    provider:(messages, params) => {
      calls.push({ messages, params, transactionDepth:storage.depth, pending:usage().pending });
      return response(messages,params);
    }, onChange: id => changes.push(id), ...options };
  const usage = () => pilot.usage.inspect(members[0].account,campaignId).usage;
  const narrator = createCampaignNarrator(dependencies);
  return { storage, pilot, record, read, save, changes, usage, narrator, calls, restart:() => createCampaignNarrator(dependencies) };
}

test('dialogue selects a bilingual line on the committed event, preserves the rules and debits the ledger exactly once', async t => {
  const f = fixture(t, { locale:'zh-CN' });
  const before = f.read();
  // Saved strings can never supply prompt text, even if an old save contains them.
  last(before).args.name = { en:'untrusted', 'zh-CN':'untrusted' };
  last(before).text['zh-CN'] = 'saved-choice-string';
  f.save(before);
  const request = trigger(before);
  const [first, again] = await Promise.all([f.narrator.schedule(request),f.narrator.schedule(request)]);
  assert.equal(first.status,'selected');
  assert.equal(first.requestId,again.requestId);
  assert.equal(first.appended,false);
  assert.equal(first.changed,true);
  assert.equal(f.calls.length,1);
  const { messages, params, transactionDepth, pending } = f.calls[0];
  assert.equal(transactionDepth,0);
  assert.equal(pending,1);
  assert.deepEqual([params.json,params.maxTokens,params.timeoutMs,params.includeUsage], [true,96,4000,true]);
  const prompt = JSON.stringify(messages), facts = JSON.parse(messages[1].content);
  for (const sensitive of [campaignId,'untrusted','saved-choice-string',...members.flatMap(m => [m.id,m.name,m.account]),
    ...Object.values(before.game.privateGoals).flatMap(g => [g.description.en,g.description['zh-CN']])]) assert.ok(!prompt.includes(sensitive));
  assert.equal(facts.speaker,'苇手·奥鲁');
  assert.equal(facts.promise,'share');
  const variants = reedwakeReplies(before.game, keeper.targetId, keeper.choiceId);
  assert.deepEqual(facts.options,variants.map(line => ({ lineId:line.id,text:line.text['zh-CN'] })));
  const saved = f.read();
  const expectedGame = structuredClone(before.game);
  expectedGame.chronicle.find(entry => entry.id === request.eventId).reply = variants[1].text;
  assert.deepEqual(saved.game,expectedGame, 'No extra log ID, random roll, private goal, resources or mechanics can change');
  assert.equal(saved.version,before.version + 1);
  assert.deepEqual(f.changes,[campaignId]);
  for (const locale of ['en','zh-CN']) {
    const rendered = renderCampaignEvent(last(saved),locale);
    assert.ok(rendered.includes(last(before).text[locale]) && rendered.includes(variants[1].text[locale]));
  }
  const reservation = f.storage.readJson('pilot:usage:' + campaignId).requests[first.requestId];
  assert.equal(reservation.purpose,'dialogue');
  assert.ok(reservation.maxTokens <= 2048 + 96);
  assert.deepEqual(f.usage(), { requests:1,tokens:103,costCents:1,pending:0,uncertain:0 });
  assert.equal((await f.restart().schedule(trigger(saved))).reason,'duplicate');
  assert.equal(f.calls.length,1);
});

test('Tavi reacts to the charter and each character is considered at most once per game', async t => {
  const f = fixture(t,{ response: messages => {
    const facts = JSON.parse(messages[1].content);
    return selection(facts.speaker.includes('Oru') ? 'oru-open-jar' : 'tavi-soup-ladle');
  }});
  const first = await f.narrator.schedule(trigger(f.record));
  assert.equal(first.selected,true);
  assert.equal(first.changed,false);
  assert.deepEqual(f.changes,[]);
  const next = f.read();
  assert.deepEqual(next,f.record);
  act(next,1,move(5,9),cook);
  f.save(next);
  assert.equal((await f.narrator.schedule(trigger(next))).status,'selected');
  const saved = f.read();
  assert.equal(f.calls.length,2);
  assert.equal(f.usage().requests,2);
  assert.deepEqual(last(saved).reply,reedwakeReplies(saved.game,cook.targetId,cook.choiceId)[1].text);
  assert.deepEqual(f.storage.readJson('pilot:dialogue:' + campaignId),[keeper.targetId,cook.targetId]);
  // Even a replay with a different event number cannot buy a third dispatch.
  saved.game.chronicle.push({ ...last(saved),id:++saved.game.logSequence });
  f.save(saved);
  assert.equal((await f.restart().schedule(trigger(saved))).reason,'dialogue-limit');
  assert.equal(f.calls.length,2);
});

test('disabled, offline, budget-limited and unauthorised dialogue preserve the existing journal without provider work', async t => {
  for (const [fixtureOptions,reason] of [
    [{ options:{npcDialogue:undefined} },'disabled'],
    [{ options:{available:() => false} },'offline'],
    [{ options:{maxInputTokens:32} },'input-limit'],
    [{ usageLimits:{maxTokens:30} },'AI_QUOTA_EXHAUSTED'],
    [{ usageLimits:{maxCostCents:0} },'AI_QUOTA_EXHAUSTED'],
  ]) {
    const f = fixture(t,fixtureOptions);
    const result = await f.narrator.schedule(trigger(f.record));
    assert.equal(result.reason,reason);
    assert.deepEqual(result.text,last(f.record).reply);
    assert.deepEqual(f.read(),f.record);
    assert.equal(f.calls.length,0);
    assert.equal(f.usage().requests,0);
  }
  const f = fixture(t);
  for (const reason of ['refunded','disputed']) {
    f.pilot.getCampaignAccess = () => ({ allowed:false,reason });
    assert.equal((await f.narrator.schedule(trigger(f.record))).reason,'access-revoked');
  }
  assert.equal(f.calls.length,0);
  assert.equal(f.usage().requests,0);
});

test('only eligible public, active NPC exchanges can be dispatched', async t => {
  const f = fixture(t);
  for (const alter of [
    record => { last(record).privateTo = members[0].id; },
    record => { last(record).privateFor = members[1].id; },
    record => { record.members[0].active = false; },
    record => { record.game.interactions.length = 0; },
    record => { record.game.phase = 'combat'; },
    record => { record.game.decisions['road-charter'] = 'steward'; },
    record => { last(record).args.targetId = 'p0-ember'; },
    record => { delete last(record).reply; },
    record => { last(record).reply = { en:'Injected', 'zh-CN':'Injected' }; },
  ]) {
    const record = structuredClone(f.record);
    alter(record); f.save(record);
    assert.equal((await f.narrator.schedule(trigger(record))).reason,'stale');
  }
  assert.equal(f.calls.length,0);
  assert.equal(f.usage().requests,0);
});

test('invalid or context-inappropriate model output is never rendered, even when chargeable', async t => {
  for (const result of [
    {text:'A stranger offers extra gold.'},
    {text:'{"lineId":"oru-last-boat","reward":999}'},
    {text:'{"lineId":"oru-open-jar","lineId":"oru-last-boat"}'},
    {text:'[{"lineId":"oru-last-boat"}]'},
    {text:'{"lineId":"oru-last-boat"}'.padEnd(400,' ')},
    selection('oru-oil-mark'), selection('tavi-soup-ladle'),
    selection('oru-last-boat',{...used,outputTokens:97}),
    selection('oru-last-boat',{...used,inputTokens:2049}),
  ]) {
    const f = fixture(t,{ response:() => ({usage:used,...result}) });
    const outcome = await f.narrator.schedule(trigger(f.record));
    assert.equal(outcome.status,'fallback');
    assert.equal(f.usage().requests,1);
    assert.equal(f.usage().pending,0);
    assert.equal(f.usage().costCents,1);
    assert.deepEqual(f.read(),f.record);
    assert.deepEqual(f.changes,[]);
  }
});

test('version, access, active member and locale are rechecked after provider work', async t => {
  for (const change of ['version','access','member','locale']) {
    let resolve;
    const f = fixture(t,{ response:() => new Promise(done => { resolve=done; }) });
    const pending = f.narrator.schedule(trigger(f.record));
    await new Promise(done => setImmediate(done));
    assert.equal(f.calls.length,1);
    const record = f.read();
    if (change === 'version') record.version++;
    if (change === 'member') record.members[0].active = false;
    if (change === 'locale') record.narrationLocale = 'zh-CN';
    if (change === 'access') f.pilot.getCampaignAccess = () => ({ allowed:false,reason:'refunded' });
    f.save(record);
    resolve(selection('oru-last-boat'));
    assert.equal((await pending).status,'fallback');
    assert.deepEqual(f.read(),record);
    assert.equal(f.usage().tokens,103);
    assert.equal(f.usage().pending,0);
  }
});

test('timed-out dialogue retains uncertain spend, limits unresolved work and never retries the same choice', async t => {
  let finish;
  const f = fixture(t,{ options:{ timeoutMs:15 },response:() => new Promise(resolve => { finish=resolve; }) });
  const result = await f.narrator.schedule(trigger(f.record));
  assert.equal(result.status,'fallback');
  assert.equal(f.calls[0].params.signal.aborted,true);
  assert.equal(f.usage().uncertain,1);
  const next = f.read();
  act(next,1,move(5,9),cook);
  f.save(next);
  assert.equal((await f.narrator.schedule(trigger(next))).reason,'busy');
  assert.equal((await f.restart().schedule(trigger(next,last(f.record).id))).reason,'duplicate');
  finish(selection('oru-last-boat'));
  await new Promise(done => setImmediate(done));
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.read(),next);
  assert.equal(f.usage().requests,1);
  assert.equal(f.usage().pending,0);
});
