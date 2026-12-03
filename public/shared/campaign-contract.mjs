// @ts-check
// Browser/server wire contracts. Validation is deliberately independent of game
// state: ownership, range, resources, and all outcomes belong to the server.
/** @typedef {'en'|'zh-CN'} Locale */
/** @typedef {{en:string, 'zh-CN':string}} LocalizedText */
/** @typedef {{x:number,y:number}} GridPoint */
/** @typedef {'fighter'|'rogue'|'cleric'} PresetId */
/** @typedef {{type:'move',x:number,y:number,freeMove?:boolean}} MoveAction */
/** @typedef {{type:'attack',targetId:string,weaponId?:string,thrown?:boolean,extraLightAttack?:boolean,useInspiration?:boolean}} AttackAction */
/** @typedef {{type:'cast',spellId:string,targetId?:string,targetIds?:string[],slotLevel?:number,useMagicInitiate?:boolean,useInspiration?:boolean,skill?:string,condition?:string}} CastAction */
/** @typedef {{type:'feature',featureId:string,targetId?:string,targetIds?:string[],checkId?:string,mode?:string,allocation?:Record<string,number>,damageType?:string,useInspiration?:boolean,tacticalMind?:boolean}} FeatureAction */
/** @typedef {{type:'interact',targetId:string,choiceId?:string}} InteractAction */
/** @typedef {{type:'reaction',reactionId:string,accept:boolean}} ReactionAction */
/** @typedef {{type:'rest',kind:'short'|'long',hitDice?:number}} RestAction */
/** @typedef {{type:'help',targetId:string}} HelpAction */
/** @typedef {{type:'search'|'hide',useInspiration?:boolean,tacticalMind?:boolean}} SkillAction */
/** @typedef {{type:'check',targetId:string,checkId:string,useInspiration?:boolean,tacticalMind?:boolean}} CheckAction */
/** @typedef {{type:'initiative-swap',targetId:string}} InitiativeSwapAction */
/** @typedef {{type:'wait',hours:number}} WaitAction */
/** @typedef {{type:'traverse',traversalId:string}} TraverseAction */
/** @typedef {{type:'potion',targetId?:string}} PotionAction */
/** @typedef {{type:'dodge'|'disengage'|'dash'|'endturn'|'enemy-turn'|'stand'|'pickup'}} SimpleAction */
/** @typedef {MoveAction|AttackAction|CastAction|FeatureAction|InteractAction|ReactionAction|RestAction|HelpAction|SkillAction|CheckAction|InitiativeSwapAction|WaitAction|TraverseAction|PotionAction|SimpleAction} CampaignAction */
/** @typedef {{campaignId:string,action:CampaignAction}} ActionPayload */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
/** @param {unknown} value @returns {value is string} */
const id = value => typeof value === 'string' && /^[\w:.-]{1,128}$/.test(value) && !['__proto__','constructor','prototype'].includes(value);
/** @param {unknown} value @param {number} min @param {number} max */
const integer = (value, min, max) => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
/** @param {Record<string,unknown>} value @param {string[]} keys */
const only = (value, keys) => Object.keys(value).every(key => keys.includes(key));
/** @param {Record<string,unknown>} value @param {string} key @param {(v:unknown)=>boolean} check */
const optional = (value, key, check) => value[key] === undefined || check(value[key]);
/** @param {unknown} value */
const ids = value => Array.isArray(value) && value.length > 0 && value.length <= 5 && value.every(id) && new Set(value).size === value.length;
/** @param {unknown} value */
const boolean = value => typeof value === 'boolean';
/** @param {Record<string,unknown>} value */
const checkOptions = value => optional(value, 'useInspiration', boolean) && optional(value, 'tacticalMind', boolean);

/** Validate the complete bounded action shape, including rejection of hidden
 * client-supplied result fields such as damage, level, and reward.
 * @param {unknown} action @returns {action is CampaignAction} */
export function validateCampaignAction(action) {
  if (!record(action) || typeof action.type !== 'string') return false;
  const a = action;
  switch (a.type) {
    case 'move': return only(a, ['type','x','y','freeMove']) && integer(a.x, 0, 1000) && integer(a.y, 0, 1000) && optional(a, 'freeMove', v => typeof v === 'boolean');
    case 'attack': return only(a, ['type','targetId','weaponId','thrown','extraLightAttack','useInspiration']) && id(a.targetId)
      && optional(a, 'weaponId', id) && optional(a, 'thrown', boolean) && optional(a, 'extraLightAttack', boolean) && optional(a, 'useInspiration', boolean);
    case 'cast': return only(a, ['type','spellId','targetId','targetIds','slotLevel','useMagicInitiate','useInspiration','skill','condition']) && id(a.spellId)
      && optional(a, 'targetId', id) && optional(a, 'targetIds', ids) && !(a.targetId && a.targetIds)
      && optional(a, 'slotLevel', v => integer(v, 0, 2)) && optional(a, 'useMagicInitiate', boolean) && optional(a, 'useInspiration', boolean)
      && optional(a, 'skill', id) && optional(a, 'condition', v => typeof v === 'string' && ['blinded','deafened','poisoned','paralyzed'].includes(v));
    case 'feature': return only(a, ['type','featureId','targetId','targetIds','checkId','mode','allocation','damageType','useInspiration','tacticalMind']) && id(a.featureId)
      && optional(a, 'targetId', id) && optional(a, 'targetIds', ids) && !(a.targetId && a.targetIds)
      && optional(a, 'checkId', id) && checkOptions(a)
      && optional(a, 'mode', v => typeof v === 'string' && ['heal','damage','potion','lock','trap','pickpocket'].includes(v))
      && optional(a, 'damageType', v => typeof v === 'string' && ['radiant','necrotic'].includes(v))
      && optional(a, 'allocation', v => record(v) && Object.keys(v).length <= 5 && Object.entries(v).every(([k,n]) => id(k) && integer(n,0,15)) && Object.values(v).map(Number).reduce((sum,n) => sum + n, 0) <= 15);
    case 'interact': return only(a, ['type','targetId','choiceId']) && id(a.targetId) && (a.targetId === 'exit' ? optional(a,'choiceId',id) : id(a.choiceId));
    case 'reaction': return only(a, ['type','reactionId','accept']) && id(a.reactionId) && typeof a.accept === 'boolean';
    case 'rest': return only(a, ['type','kind','hitDice']) && typeof a.kind === 'string' && ['short','long'].includes(a.kind) && optional(a, 'hitDice', v => integer(v, 0, 3));
    case 'help': return only(a, ['type','targetId']) && id(a.targetId);
    case 'initiative-swap': return only(a, ['type','targetId']) && id(a.targetId);
    case 'check': return only(a, ['type','targetId','checkId','useInspiration','tacticalMind']) && id(a.targetId) && id(a.checkId) && checkOptions(a);
    case 'wait': return only(a, ['type','hours']) && integer(a.hours, 1, 24);
    case 'traverse': return only(a, ['type','traversalId']) && id(a.traversalId);
    case 'search': case 'hide': return only(a, ['type','useInspiration','tacticalMind']) && checkOptions(a);
    case 'potion': return only(a, ['type','targetId']) && optional(a,'targetId',id);
    case 'dodge': case 'disengage': case 'dash': case 'endturn': case 'enemy-turn': case 'stand': case 'pickup': return only(a, ['type']);
    default: return false;
  }
}

/** Construct the exact payload used by the browser and checked by the server.
 * @param {string} campaignId @param {CampaignAction} action @returns {ActionPayload} */
export function campaignActionPayload(campaignId, action) {
  if (!id(campaignId) || !validateCampaignAction(action)) throw new TypeError('Invalid campaign action');
  return { campaignId, action };
}
