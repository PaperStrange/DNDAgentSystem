import { campaignActionPayload } from '../../public/shared/campaign-contract.mjs';
campaignActionPayload('cmp_example', {type:'move',x:2,y:3});
campaignActionPayload('cmp_example', {type:'reaction',reactionId:'turn:actor',accept:false});
campaignActionPayload('cmp_example', {type:'cast',spellId:'aid',targetIds:['one','two'],slotLevel:2});
campaignActionPayload('cmp_example', {type:'attack',targetId:'enemy',weaponId:'dagger',thrown:true,useInspiration:true});
campaignActionPayload('cmp_example', {type:'check',targetId:'landmark',checkId:'lock',tacticalMind:true});
campaignActionPayload('cmp_example', {type:'initiative-swap',targetId:'ally'});
campaignActionPayload('cmp_example', {type:'pickup'});
// @ts-expect-error Commands cannot inject authoritative damage.
campaignActionPayload('cmp_example', {type:'attack',targetId:'enemy',damage:999});
// @ts-expect-error Coordinates must be numbers.
campaignActionPayload('cmp_example', {type:'move',x:'2',y:3});
// @ts-expect-error Reaction acceptance is an explicit boolean.
campaignActionPayload('cmp_example', {type:'reaction',reactionId:'one',accept:'yes'});
// @ts-expect-error A check's DC comes from authored server content.
campaignActionPayload('cmp_example', {type:'check',targetId:'landmark',checkId:'lock',dc:1});
// @ts-expect-error Consent cannot be supplied by the proposing player.
campaignActionPayload('cmp_example', {type:'initiative-swap',targetId:'ally',willing:true});
