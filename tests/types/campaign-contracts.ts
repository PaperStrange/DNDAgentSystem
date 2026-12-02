import { campaignActionPayload } from '../../public/shared/campaign-contract.mjs';
campaignActionPayload('cmp_example', {type:'move',x:2,y:3});
campaignActionPayload('cmp_example', {type:'reaction',reactionId:'turn:actor',accept:false});
campaignActionPayload('cmp_example', {type:'cast',spellId:'aid',targetIds:['one','two'],slotLevel:2});
// @ts-expect-error Commands cannot inject authoritative damage.
campaignActionPayload('cmp_example', {type:'attack',targetId:'enemy',damage:999});
// @ts-expect-error Coordinates must be numbers.
campaignActionPayload('cmp_example', {type:'move',x:'2',y:3});
// @ts-expect-error Reaction acceptance is an explicit boolean.
campaignActionPayload('cmp_example', {type:'reaction',reactionId:'one',accept:'yes'});
