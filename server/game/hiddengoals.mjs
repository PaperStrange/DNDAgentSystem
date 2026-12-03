// 隐藏目标系统：开局由AI DM根据剧本与车卡为每人下发1个私密目标；全部达成即隐藏胜利
// 在线与离线均使用同一组可执行目标；AI 不能发明验收条件或决定达成结果。

export const GOAL_TEMPLATES = [
  { id: 'warlust', name: '战意如潮', bias: ['fighter', 'ranger', 'rogue'], 
    text: (p) => '在本次冒险中累计造成至少100点伤害',
    verify: (s) => s.damageDealt >= 100 },
  { id: 'hunter', name: '猎手之刃', bias: ['ranger', 'fighter', 'rogue'],
    text: (p) => '亲手击杀至少4名敌人',
    verify: (s) => s.kills >= 4 },
  { id: 'pacifist', requiresEnding: true, name: '和平之道', bias: ['cleric'],
    text: (p) => '全程不亲手造成任何伤害，并活着见证冒险的结局',
    verify: (s, alive) => s.damageDealt === 0 && alive },
  { id: 'rich', name: '聚宝之魂', bias: ['rogue', 'ranger'],
    text: (p) => '在冒险中累计获得至少120枚金币',
    verify: (s) => s.goldEarned >= 120 },
  { id: 'healer', name: '仁心圣手', bias: ['cleric'],
    text: (p) => '累计治疗队友（含自己）至少40点生命',
    verify: (s) => s.healed >= 40 },
  { id: 'arcanist', name: '奥术狂热', bias: ['wizard'],
    text: (p) => '累计施放法术至少5次',
    verify: (s) => s.spellsCast >= 5 },
  { id: 'diplomat', name: '舌灿莲花', bias: ['rogue', 'cleric', 'wizard'],
    text: (p) => '在对话中分别使用过「说服」「欺瞒」「威吓」三种交涉方式',
    verify: (s) => ['persuasion', 'deception', 'intimidation'].every(t => s.talkTags.includes(t)) },
  { id: 'lucky', name: '天命眷顾', bias: [],
    text: (p) => '在战斗中至少打出2次重击',
    verify: (s) => s.crits >= 2 },
  { id: 'survivor', requiresEnding: true, name: '死里逃生', bias: ['fighter'],
    text: (p) => '至少倒下1次，却活着站到最后',
    verify: (s, alive) => s.downedCount >= 1 && alive },
  { id: 'explorer', name: '寻宝猎人', bias: ['rogue', 'ranger'],
    text: (p) => '累计搜索或开启宝箱至少6次',
    verify: (s) => s.searches + s.chestsOpened >= 6 },
  { id: 'dragonslayer', name: '屠蛛勇士', bias: ['fighter', 'ranger'],
    text: (p) => '亲手给黑蜘蛛涅兹纳尔致命一击',
    verify: (s) => s.bossLastHit === true },
  { id: 'shadow', name: '暗影行者', bias: ['rogue'],
    text: (p) => '使用躲藏动作至少3次',
    verify: (s) => s.usesHide >= 3 },
  { id: 'bastion', requiresEnding: true, name: '铜墙铁壁', bias: ['fighter'],
    text: (p) => '承受至少100点伤害，且活到终局',
    verify: (s, alive) => s.damageTaken >= 100 && alive },
  { id: 'pyromancer', name: '焚天烈焰', bias: ['wizard'],
    text: (p) => '一次攻击或法术同时命中至少3名敌人',
    verify: (s) => s.maxMultiHit >= 3 },
  { id: 'rescuer', name: '救赎之手', bias: ['cleric'],
    text: (p) => '参与救出西达尔与冈德伦（两位NPC均获救）',
    verify: (s) => s.rescues.includes('sildar') && s.rescues.includes('gundren') },
  { id: 'flawless', requiresEnding: true, name: '完美无瑕', bias: ['wizard', 'rogue'],
    text: (p) => '全程从未倒下，承受伤害低于60，活到终局',
    verify: (s, alive) => s.downedCount === 0 && s.damageTaken < 60 && alive },
  { id: 'vanguard', name: '先登勇士', bias: ['fighter', 'ranger'],
    text: (p) => '在至少2场非突袭战斗中排在行动顺序第一位',
    verify: (s) => s.initiativeWins >= 2 },
  { id: 'ascetic', requiresEnding: true, name: '苦修者·不眠不休', bias: [],
    text: (p) => '全程不使用任何休息（短休/长休），并活到终局',
    verify: (s, alive) => s.restsUsed === 0 && alive },
];

const BIAS_CACHE = {};
function biasPool(classId) {
  if (BIAS_CACHE[classId]) return BIAS_CACHE[classId];
  const biased = GOAL_TEMPLATES.filter(g => g.bias.includes(classId));
  const others = GOAL_TEMPLATES.filter(g => !g.bias.length);
  BIAS_CACHE[classId] = { biased, others };
  return BIAS_CACHE[classId];
}

import { pick, shuffle } from '../util.mjs';

// 离线分配：职业偏好为主，随机挑选，避免重复
// P0-2 / RD-055：单人模式下「全员达成」= 自己达成，一旦目标成立整场冒险立即结束
// （systems/goals.mjs:22-23）。因此单人只保留**终局型**目标：
//   - 仅结算时验证：pacifist / flawless / ascetic
//   - 终局事件：dragonslayer（bossLastHit）、rescuer（同时救出 sildar 与 gundren）
// 早期可达成型（hunter kills>=4、vanguard initiativeWins>=2、lucky crits>=2、
// explorer searches+chests>=6 等）会在**第 1 章就终结冒险**，属设计缺陷。
const SOLO_ENDGAME_GOALS = new Set(['dragonslayer', 'rescuer', 'pacifist', 'flawless', 'ascetic']);

export function assignOfflineGoals(players) {
  const used = new Set();
  const out = new Map();
  const isSolo = players.size === 1;
  const allow = (id) => !isSolo || SOLO_ENDGAME_GOALS.has(id);
  const pids = shuffle([...players.keys()]);
  for (const pid of pids) {
    const p = players.get(pid);
    const { biased, others } = biasPool(p.sheet.class);
    const cands = shuffle([...biased.map(g => g.id), ...others.map(g => g.id)]).filter(id => allow(id) && !used.has(id));
    const poolIds = cands.length ? cands : GOAL_TEMPLATES.map(g => g.id).filter(id => allow(id) && !used.has(id));
    const id = poolIds[0] ?? (isSolo ? 'dragonslayer' : pick(GOAL_TEMPLATES).id);
    used.add(id);
    const tpl = GOAL_TEMPLATES.find(g => g.id === id);
    out.set(pid, { id: tpl.id, name: tpl.name, text: tpl.text(p), status: 'pending', offline: true });
  }
  return out;
}

// 离线验证宣称
export function offlineVerify(goal, stats, alive, { ended = false } = {}) {
  const tpl = GOAL_TEMPLATES.find(g => g.id === goal?.id);
  if (!tpl || !stats || (tpl.requiresEnding && !ended)) return false;
  // Missing or malformed legacy statistics cannot turn into a successful claim.
  try { return tpl.verify(stats, alive === true) === true; }
  catch { return false; }
}

// 生成给LLM的目标生成prompt摘要
export function goalPromptContext(players) {
  return [...players.entries()].map(([pid, p]) => {
    const s = p.sheet;
    return '玩家[' + p.name + ']：' + s.raceName + ' ' + s.className + '，主属性' + s.mainAttr + '，背景「' + s.background + '」。';
  }).join('\n');
}
