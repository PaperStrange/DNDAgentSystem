import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fixture, packet, party } from './transport-fixture.mjs';
import { reedwakeReplies } from '../../server/campaign/content.mjs';

const targetId = 'p0-cook', choiceId = 'listen-to-tavi';
const move = (x,y) => ({ type:'move', x, y });
const entry = game => game.chronicle.find(e => e.key === 'story.choice' && e.args.targetId === targetId);

async function localProvider(t) {
  const requests = [];
  const provider = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const finish = content => res.end(JSON.stringify({
      choices:[{message:{content}}], usage:{prompt_tokens:120, completion_tokens:8},
    }));
    requests.push({ body, finish });
    // The existing chapter narrator is independent of NPC selection.
    if (!body.response_format) finish('A little fire warms the riverbank.');
  });
  await new Promise(resolve => provider.listen(0,'127.0.0.1',resolve));
  t.after(async () => {
    provider.closeAllConnections();
    await new Promise(resolve => provider.close(resolve));
  });
  return {
    requests,
    env: { DND_OFFLINE:'0', DND_LLM_KEY:'local-fixture-only', DND_LLM_MODEL:'reedwake-local-fixture',
      DND_LLM_BASE_URL:'http://127.0.0.1:' + provider.address().port + '/v1' },
  };
}

test('saved co-op publishes the authored choice before provider work and updates that event for both guests exactly once', {timeout:20000}, async t => {
  const { requests, env } = await localProvider(t);
  const f = await fixture(t, { ...env, DND_NPC_DIALOGUE:'1' });
  const { host, guest, campaignId } = await party(f,'dialogue');
  await host.wait(m => m.t === 's:campaign' && m.view.game?.chronicle.some(e => e.key === 'narration.ai'));
  await host.cmd('language',{ campaignId, narrationLocale:'zh-CN' });
  await guest.cmd('act',{ campaignId, action:move(5,9) });
  const command = packet('once-tavi', 'campaign:act', { campaignId,action:{type:'interact',targetId,choiceId} });
  await guest.command(command);
  await host.wait(m => m.t === 's:campaign' && entry(m.view.game || { chronicle:[] }));
  const original = f.read('campaign:' + campaignId);
  const [fallback, alternate] = reedwakeReplies(original.game,targetId,choiceId);
  for (const client of [host,guest]) assert.deepEqual(entry(client.view.game).reply,fallback.text);
  const deadline = Date.now()+4000;
  while (requests.length < 2 && Date.now() < deadline) await new Promise(done => setTimeout(done,10));
  assert.equal(requests.length,2);
  const { body, finish } = requests[1];
  assert.deepEqual(body.response_format,{ type:'json_object' });
  assert.equal(body.model,env.DND_LLM_MODEL);
  assert.equal(body.max_tokens,96);
  assert.equal(JSON.parse(body.messages[1].content).speaker,'蓝锅塔薇');
  const providerText = JSON.stringify(body);
  for (const secret of [campaignId, original.code, ...original.members.flatMap(m => [m.name,m.id,m.account]),
    ...Object.values(original.game.privateGoals).flatMap(g => [g.description.en,g.description['zh-CN']])]) {
    assert.ok(!providerText.includes(secret));
  }
  const job = f.read('pilot:narration-index').at(-1);
  assert.equal(f.read('pilot:narration:' + job).eventId,entry(original.game).id);
  assert.equal(f.read('pilot:usage:' + campaignId).requests[job].purpose,'dialogue');
  assert.equal(f.read('pilot:usage:' + campaignId).requests[job].status,'reserved');
  assert.equal((await guest.command(command)).duplicate,true);
  finish(JSON.stringify({ lineId:alternate.id }));
  for (const client of [host,guest]) {
    await client.wait(m => m.t === 's:campaign' && m.view.game && entry(m.view.game)?.reply.en === alternate.text.en);
    assert.deepEqual(entry(client.view.game).reply,alternate.text);
  }
  const updated = f.read('campaign:' + campaignId);
  entry(original.game).reply = alternate.text;
  assert.deepEqual(updated.game,original.game);
  assert.equal(f.read('pilot:usage:' + campaignId).requests[job].status,'settled');
  const token = guest.hello.token;
  await f.exit(); await f.start();
  const resumed = await f.connect({ token });
  await resumed.cmd('open',{ campaignId });
  assert.deepEqual(entry(resumed.view.game).reply,alternate.text);
  assert.equal((await resumed.command(command)).duplicate,true);
  await resumed.barrier();
  assert.equal(requests.length,2);
  assert.equal(f.read('pilot:narration-index').length,2);
});

test('NPC dialogue is opt-in and offline takes priority, including for solo and art-lab sessions', {timeout:20000}, async t => {
  const { requests, env } = await localProvider(t);
  const f = await fixture(t,{ ...env,DND_NPC_DIALOGUE:'0',DND_SOLO_PREVIEW:'1',DND_ART_LAB:'1' });
  const first = await party(f,'disabled');
  await first.host.wait(m => m.t === 's:campaign' && m.view.game?.chronicle.some(e => e.key === 'narration.ai'));
  for (const partyView of [first,null]) {
    let group = partyView;
    if (!group) {
      await f.exit(); await f.start({ DND_NPC_DIALOGUE:'1',DND_OFFLINE:'1' });
      group = await party(f,'offline');
    }
    const { guest,campaignId } = group;
    await guest.cmd('act',{ campaignId,action:move(5,9) });
    await guest.cmd('act',{ campaignId,action:{type:'interact',targetId,choiceId} });
    await guest.barrier();
    const game = f.read('campaign:' + campaignId).game;
    assert.deepEqual(entry(guest.view.game).reply,reedwakeReplies(game,targetId,choiceId)[0].text);
    assert.equal(f.read('pilot:dialogue:' + campaignId),null);
  }
  await f.exit(); await f.start({ DND_NPC_DIALOGUE:'1' });
  for (const endpoint of ['/api/solo','/api/art-lab']) {
    const send = async body => {
      const res = await f.http(endpoint,{ body });
      assert.equal(res.status,200);
      return res.json();
    };
    const { sessionId,members } = await send({ op:'create' });
    const memberId = members[2].id;
    await send({ op:'act',sessionId,memberId,action:move(5,9) });
    const { view } = await send({ op:'act',sessionId,memberId,action:{ type:'interact',targetId,choiceId } });
    assert.deepEqual(entry(view.game).reply,reedwakeReplies({ episodeIndex:0, ...view.game },targetId,choiceId)[0].text);
  }
  assert.equal(requests.length,1);
  assert.equal(f.read('pilot:narration-index').length,1,'Only the enabled opening narrator spent quota');
});
