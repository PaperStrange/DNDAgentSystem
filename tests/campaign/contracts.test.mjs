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
  ]) assert.equal(validateCampaignAction(action), false, JSON.stringify(action));
});
test('browser payload builder accepts supported choices with explicit resource and target bounds', () => {
  for (const action of [
    {type:'move',x:3,y:4,freeMove:true}, {type:'attack',targetId:'enemy:1',weaponId:'shortbow'},
    {type:'cast',spellId:'aid',slotLevel:2,targetIds:['one','two','three']},
    {type:'feature',featureId:'preserve-life',targetIds:['one','two'],allocation:{one:5,two:10}},
    {type:'interact',targetId:'exit'}, {type:'reaction',reactionId:'5:enemy:0',accept:false},
    {type:'rest',kind:'short',hitDice:0}, {type:'endturn'},
  ]) assert.deepEqual(campaignActionPayload('cmp_test',action), {campaignId:'cmp_test',action});
  assert.throws(() => campaignActionPayload('not an id', {type:'endturn'}));
});
