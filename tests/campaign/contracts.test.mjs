import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCampaignAction, campaignActionPayload } from '../../public/shared/campaign-contract.mjs';

test('shared action boundary rejects injected outcomes and unbounded or ambiguous targets', () => {
  for (const action of [
    {type:'attack',targetId:'enemy',damage:999}, {type:'move',x:NaN,y:1},
    {type:'move',x:1.5,y:0}, {type:'move',x:-1,y:2}, {type:'endturn',level:3},
    {type:'cast',spellId:'bless',targetIds:Array(6).fill('ally')},
    {type:'cast',spellId:'bless',targetId:'one',targetIds:['two']},
    {type:'cast',spellId:'bless',targetIds:['one','one']},
    {type:'cast',spellId:'bless',slotLevel:3},
    {type:'feature',featureId:'preserve-life',allocation:{one:10,two:10}},
    {type:'reaction',reactionId:'trigger',accept:'false'},
    {type:'rest',kind:'long',hitDice:4}, {type:'invent-a-rule'}, null,
    {type:'attack',targetId:'enemy',thrown:'true'},
    {type:'search',tacticalMind:1}, {type:'check',targetId:'landmark',checkId:'lock',dc:0},
    {type:'check',targetId:'landmark',checkId:'lock',roll:20}, {type:'initiative-swap',targetId:'ally',willing:true},
    {type:'wait',hours:25}, {type:'wait',hours:0.5}, {type:'rest',kind:{toString:null}},
    {type:'feature',featureId:'constructor'},
    {type:'feature',featureId:'preserve-life',allocation:JSON.parse('{"__proto__":1}')},
    {type:'traverse',traversalId:'arch',distanceFeet:0},
    {type:'traverse',traversalId:'arch',x:1,y:1},
    {type:'pickup',weaponId:'invented'},
  ]) assert.equal(validateCampaignAction(action), false, JSON.stringify(action));
});
test('browser payload builder accepts supported choices with explicit resource and target bounds', () => {
  for (const action of [
    {type:'move',x:3,y:4,freeMove:true}, {type:'attack',targetId:'enemy:1',weaponId:'shortbow'},
    {type:'cast',spellId:'aid',slotLevel:2,targetIds:['one','two','three']},
    {type:'feature',featureId:'preserve-life',targetIds:['one','two'],allocation:{one:5,two:10}},
    {type:'interact',targetId:'exit'}, {type:'reaction',reactionId:'5:enemy:0',accept:false},
    {type:'rest',kind:'short',hitDice:0}, {type:'endturn'},
    {type:'attack',targetId:'enemy',weaponId:'javelin',thrown:true,useInspiration:false},
    {type:'attack',targetId:'enemy',weaponId:'dagger',extraLightAttack:true},
    {type:'search',useInspiration:true,tacticalMind:true}, {type:'hide',useInspiration:false},
    {type:'check',targetId:'landmark',checkId:'lock',tacticalMind:true},
    {type:'feature',featureId:'fast-hands',targetId:'landmark',checkId:'lock',mode:'lock'},
    {type:'initiative-swap',targetId:'ally'}, {type:'wait',hours:16},
    {type:'traverse',traversalId:'rain-balcony'},
    {type:'cast',spellId:'guiding-bolt',targetId:'enemy',useInspiration:true},
    {type:'pickup'},
  ]) assert.deepEqual(campaignActionPayload('cmp_test',action), {campaignId:'cmp_test',action});
  assert.throws(() => campaignActionPayload('not an id', {type:'endturn'}));
});
