// Player-facing rule text, shared by the authoritative errors and the chronicle.
import { localizedText, normalizeLocale } from './campaign-content.mjs';
const pair = (en, zh) => ({ en, 'zh-CN': zh });
export const RULE_LABELS = {
  fighter:pair('Fighter','战士'), rogue:pair('Rogue','游荡者'), cleric:pair('Cleric','牧师'),
  'greatsword':pair('Greatsword','巨剑'),'flail':pair('Flail','链枷'),'javelin':pair('Javelin','标枪'),'shortsword':pair('Shortsword','短剑'),'dagger':pair('Dagger','匕首'),'shortbow':pair('Shortbow','短弓'),'mace':pair('Mace','硬头锤'),
  'sacred-flame':pair('Sacred Flame','圣火术'),'spare-the-dying':pair('Spare the Dying','维生术'),'thaumaturgy':pair('Thaumaturgy','奇术'),'guidance':pair('Guidance','神导术'),'light':pair('Light','光亮术'),
  'bless':pair('Bless','祝福术'),'bane':pair('Bane','灾祸术'),'cure-wounds':pair('Cure Wounds','疗伤术'),'healing-word':pair('Healing Word','治愈真言'),'guiding-bolt':pair('Guiding Bolt','曳光弹'),'inflict-wounds':pair('Inflict Wounds','造成伤口'),'shield-of-faith':pair('Shield of Faith','虔诚护盾'),'aid':pair('Aid','援助术'),'lesser-restoration':pair('Lesser Restoration','次级复原术'),'blindness-deafness':pair('Blindness/Deafness','目盲／耳聋术'),
  'second-wind':pair('Second Wind','回气'),'action-surge':pair('Action Surge','动作如潮'),'steady-aim':pair('Steady Aim','稳固瞄准'),'cunning-dash':pair('Cunning Action: Dash','灵巧动作：疾走'),'cunning-disengage':pair('Cunning Action: Disengage','灵巧动作：撤离'),'cunning-hide':pair('Cunning Action: Hide','灵巧动作：躲藏'),'fast-hands':pair('Fast Hands','快手'),'divine-spark':pair('Divine Spark','神圣火花'),'turn-undead':pair('Turn Undead','驱散亡灵'),'preserve-life':pair('Preserve Life','维持生命'),
  'dodge':pair('Dodge','回避'),'disengage':pair('Disengage','撤离'),'dash':pair('Dash','疾走'),'hide':pair('Hide','躲藏'),'search':pair('Search','搜索'),'help':pair('Help','协助'),
  'STR':pair('Strength','力量'),'DEX':pair('Dexterity','敏捷'),'CON':pair('Constitution','体质'),'INT':pair('Intelligence','智力'),'WIS':pair('Wisdom','感知'),'CHA':pair('Charisma','魅力'),
};
const ERRORS = {
  'action-used':pair('Your action is already spent. You can move, use an available bonus action, or end your turn.','动作已经用完。你仍可移动、使用可用的附赠动作，或结束回合。'),
  'bonus-used':pair('Your bonus action is already spent.','本回合附赠动作已经用完。'),
  'reaction-used':pair('Your reaction returns at the start of your next turn.','你的反应将在下个回合开始时恢复。'),
  'incapacitated':pair('This character cannot act right now.','该角色目前无法行动。'),
  'cannot-hide':pair('Break the enemy’s line of sight before hiding.','请先离开敌人的视线再躲藏。'),
  'help-range':pair('Move within 5 feet of the enemy you want to distract.','请移动到要干扰的敌人五尺以内。'),
  'movement-exhausted':pair('That path exceeds your remaining movement.','这条路径超过了你的剩余移动距离。'),
  'invalid-movement':pair('You cannot move there right now.','你目前无法移动到那里。'),
  'target-out-of-range':pair('The target is out of reach or behind cover.','目标超出射程或被掩体遮挡。'),
  'invalid-target':pair('Choose a living target within range and line of sight.','请选择射程与视线内的存活目标。'),
  'invalid-target-count':pair('Choose the number of distinct targets allowed by this spell.','请选择该法术允许数量的不重复目标。'),
  'weapon-dropped':pair('Return to the square where you dropped your weapon to pick it up.','请回到武器掉落的格子拾取武器。'),
  'ammunition-empty':pair('You have no ammunition left for that weapon.','该武器的弹药已经用完。'),
  'weapon-unavailable':pair('You have no remaining weapon of that kind to throw.','你没有这种可投掷的武器了。'),
  'light-attack-unavailable':pair('An extra Light weapon attack requires a different Light weapon after your first attack.','轻型武器额外攻击需要在首次攻击后，使用另一把轻型武器。'),
  'spell-slot-unavailable':pair('No spell slot of that level remains. Choose a cantrip or another available slot.','该环阶的法术位已经用完。请选择戏法或其他可用法术位。'),
  'one-slot-per-turn':pair('You have already spent a spell slot this turn.','你本回合已经消耗过一个法术位。'),
  'invalid-slot-level':pair('Choose an available slot at or above the spell’s level.','请选择不低于法术环阶的可用法术位。'),
  'free-cast-unavailable':pair('Your free Magic Initiate casting is unavailable until a long rest.','魔法学徒的免费施法次数不可用，需要长休恢复。'),
  'verbal-component':pair('You cannot speak this spell’s words right now.','你目前无法念出该法术的咒语。'),
  'somatic-component':pair('This spell needs a free hand.','该法术需要一只空闲的手。'),
  'material-component':pair('The required material component or holy symbol is missing.','缺少所需的材料成分或圣徽。'),
  'self-object-only':pair('This version affects your own carried object or voice.','此选项作用于你携带的物品或自己的声音。'),
  'target-not-dying':pair('Spare the Dying needs a living creature at 0 HP.','维生术需要选择生命值为零且尚未死亡的生物。'),
  'target-not-bloodied':pair('Preserve Life can heal only up to half of the target’s maximum HP.','维持生命只能恢复至目标最大生命值的一半。'),
  'divine-spark-another-creature':pair('Divine Spark must target another creature.','神圣火花必须以其他生物为目标。'),
  'invalid-healing-allocation':pair('Divide the available healing points among eligible allies.','请在符合条件的队友之间分配可用治疗点数。'),
  'feature-unavailable':pair('This feature is not available with your current level, resources, or turn.','当前等级、资源或回合状态不满足该特性的使用条件。'),
  'item-unavailable':pair('That item is no longer available.','该物品已经不可用。'),
  'tool-required':pair('This action requires thieves’ tools.','该行动需要盗贼工具。'),
  'invalid-short-rest':pair('Rest at camp for an uninterrupted hour and choose only available Hit Dice.','请在营地完整短休一小时，并选择可用的生命骰。'),
  'invalid-long-rest':pair('A long rest needs eight hours, at least 1 HP at its start, and enough time since your last long rest.','长休需要八小时，开始时至少有一点生命值，并与上次长休间隔足够时间。'),
  'dead-character':pair('This character has died and remains in the chronicle.','该角色已经死亡，会保留在纪事中。'),
  'initiative-swap':pair('Initiative swapping needs a willing, conscious ally.','交换先攻需要一位自愿且清醒的队友。'),
};
export function campaignRuleError(code, locale='en') {
  return localizedText(ERRORS[String(code).replace(/^rules\./,'')] || pair('That action is unavailable. Check its target, resources, and turn requirements.','该行动目前不可用。请检查目标、资源和回合要求。'), locale);
}
export function renderCampaignEvent(entry, locale='en', actors=[]) {
  locale = normalizeLocale(locale); const zh = locale === 'zh-CN', a = entry?.args || {};
  const local = value => localizedText(value,locale);
  if (entry?.text || entry?.message) {
    const primary = local(entry.text || entry.message);
    const followUp = entry.key === 'story.choice' ? entry.reply : entry.key === 'episode.complete' ? a.summary : null;
    return followUp ? [primary, local(followUp)].filter(Boolean).join(zh ? '' : ' ') : primary;
  }
  const choose = (en, cn) => zh ? cn : en;
  const name = id => local(actors.find(actor => actor.id === id)?.name) || choose('A traveler','一位旅人');
  const label = id => local(RULE_LABELS[id]) || choose('an ability','一项能力');
  const n = value => Number.isFinite(value) ? value : '—';
  const who = name(a.id), target = name(a.targetId), key = entry?.key?.replace(/^rules\./,'');
  const result = a.hit ? choose(a.critical?'critical hit':'hit',a.critical?'重击':'命中') : choose('miss','未命中');
  switch (key) {
    case 'attack': case 'attack-roll': case 'spell-attack': return choose(`${who} → ${target}: ${n(a.total)} to hit (${result}).`,`${who} → ${target}：攻击检定 ${n(a.total)}（${result}）。`);
    case 'damage': return choose(`${who} takes ${n(a.amount)} damage${a.absorbed?` (${a.absorbed} absorbed)`:''}; ${n(a.hp)} HP remain.`,`${who}受到 ${n(a.amount)} 点伤害${a.absorbed?`（吸收 ${a.absorbed} 点）`:''}，剩余 ${n(a.hp)} 点生命值。`);
    case 'heal': return choose(`${who} restores ${n(a.amount)} HP to ${target}.`,`${who}为${target}恢复了 ${n(a.amount)} 点生命值。`);
    case 'ability-check': case 'saving-throw': return choose(`${who}: ${label(a.ability)} ${n(a.total)} vs DC ${n(a.dc)}.`,`${who}：${label(a.ability)}检定 ${n(a.total)}，难度 ${n(a.dc)}。`);
    case 'save-failed': return choose(`${who} fails the ${label(a.ability)} save.`,`${who}的${label(a.ability)}豁免失败。`);
    case 'death-save': return choose(`${who}: death save ${n(a.natural)}${a.dead?' · died':a.hp>0?' · regained consciousness':a.stable?' · stable':''}.`,`${who}：死亡豁免 ${n(a.natural)}${a.dead?' · 死亡':a.hp>0?' · 恢复意识':a.stable?' · 稳定':''}。`);
    case 'spell-cast': return choose(`${who} casts ${label(a.spellId)}.`,`${who}施放了${label(a.spellId)}。`);
    case 'concentration-ended': return choose(`${who} stops concentrating on ${label(a.spellId)}.`,`${who}结束了对${label(a.spellId)}的专注。`);
    case 'second-wind': return choose(`${who} uses Second Wind and regains ${n(a.amount)} HP.`,`${who}使用回气，恢复了 ${n(a.amount)} 点生命值。`);
    case 'action-surge': return choose(`${who} gains one additional non-Magic action.`,`${who}获得一个不能用于魔法的额外动作。`);
    case 'feature': return choose(`${who} uses ${label(a.featureId)}.`,`${who}使用了${label(a.featureId)}。`);
    case 'help': return choose(`${who} distracts ${target} to help an ally’s next attack.`,`${who}干扰${target}，协助队友的下次攻击。`);
    case 'level-up': return choose(`${who} reaches level ${n(a.level)}.`,`${who}升到了 ${n(a.level)} 级。`);
    case 'initiative': return choose('Initiative rolled. Follow the turn marker.','先攻已掷出，请按回合标记行动。');
    case 'initiative-swap': return choose(`${who} swaps initiative with ${name(a.allyId)}.`,`${who}与${name(a.allyId)}交换了先攻。`);
    case 'inspiration': return choose(`${who} uses Heroic Inspiration to reroll.`,`${who}使用英雄激励重掷。`);
    case 'short-rest': return choose(`${who} completes a short rest.`,`${who}完成了短休。`);
    case 'long-rest': return choose(`${who} completes a long rest.`,`${who}完成了长休。`);
    case 'dodge': case 'dash': case 'disengage': case 'hide': case 'search': case 'steady-aim': return choose(`${who}: ${label(key)}.`,`${who}：${label(key)}。`);
    case 'error': return campaignRuleError(a.code,locale);
    // Internal bookkeeping stays out of the reading flow; visible HP/turn/slot
    // controls expose the same state with clearer context.
    case 'turn-start': case 'turn-end': case 'move': case 'spell-slot': case 'effect-ended': case 'character-created': return '';
    default: return '';
  }
}
