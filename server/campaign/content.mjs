import { CAMPAIGN_SUMMARY, localizedText, normalizeLocale } from '../../public/shared/campaign-content.mjs';
import { REEDWAKE } from '../../public/shared/reedwake.mjs';
export { localizedText, normalizeLocale };

const L = (en, zh) => ({ en, 'zh-CN': zh });
const original = { kind: 'original', license: 'MIT', licenseFile: 'LICENSE', provenance: 'Project-authored, AI-assisted', reviewStatus: 'unplaytested' };
const flag = name => ({ type: 'flag', flag: name });
const cleared = encounterId => ({ type: 'encounter-cleared', encounterId });
const all = (...predicates) => ({ type: 'all', predicates });
const decision = (key, value) => ({ type: 'decision', key, value });
const clue = (en, zh) => ({ type: 'clue', text: L(en, zh) });
const choice = (id, en, zh, effects) => ({ id, text: L(en, zh), once: true, effects });
const ACTOR_ART = {
  'p1-grower': 'grower', 'p1-rafter': 'rafter', 'p1-seedkeeper': 'grower',
  'p1-root-braid': 'root-braid', 'p1-marking-post': 'waypost', 'p1-memory-tree': 'orchard',
  'p2-clockkeeper': 'scholar', 'p2-gardener': 'grower', 'p2-apprentice': 'mender',
  'p2-signal-drum': 'signal-drum', 'p2-gutter-valve': 'valve', 'p2-night-window': 'night-window',
  'p3-skykeeper': 'keeper', 'p3-seedmender': 'mender', 'p3-roadwarden': 'warden',
  'p3-west-light': 'lantern', 'p3-middle-light': 'lantern', 'p3-east-light': 'lantern', 'p3-rescue-cradle': 'seed',
};
const storySite = (site, dialogue, choices) => ({ ...site, dialogue, choices, choicePolicy: 'one-per-party', source: original });
const actor = (id, en, zh, x, y, dialogue, choices) => storySite({
  id, name: L(en, zh), position: { x, y }, art: ACTOR_ART[id],
}, dialogue, choices);
const crossingSites = new Map([...REEDWAKE.npcs, ...REEDWAKE.interactables].map(site => [site.id, site]));
const crossingSite = (id, dialogue, choices) => storySite(crossingSites.get(id), dialogue, choices);
const foe = (id, definitionId, x, y, minPlayers = 2) => ({ id, definitionId, position: { x, y }, minPlayers });
const encounter = (id, title, region, monsters) => ({
  id, title, region: { id: id + '-region', ...region },
  trigger: { type: 'enter-region', regionId: id + '-region' },
  monsters, required: true, balanceValidated: false,
});
const objective = (id, title, predicate) => ({ id, title, predicate, public: true });
const illustration = (en, zh, focalPosition) => ({
  brief: L(en, zh), asset: '/assets/campaign/lantern-road-key-art.png', focalPosition,
  status: 'produced', source: { kind: 'generated', manifest: '/assets/campaign/sources.json', assetId: 'lantern-road-key-art' },
  review: { assistantVisual: 'complete', humanArtDirection: 'pending', playtest: 'pending' },
});

export const CONTENT_SCHEMA_VERSION = 1;
export const CONTENT_REVISION = REEDWAKE.contentRevision;
export const PREDICATE_TYPES = Object.freeze(['all', 'flag', 'encounter-cleared', 'npc-interacted', 'choice']);
export const EFFECT_TYPES = Object.freeze(['flag', 'decision', 'item', 'heal', 'gold', 'clue']);
export const PRIVATE_GOAL_TYPES = Object.freeze(['interact-count', 'help-count', 'complete']);

export const TERRAIN_LEGEND = {
  '#': { name: L('Boundary', '边界'), walkable: false, movementCost: 1 },
  '.': { name: L('Path', '道路'), walkable: true, movementCost: 1 },
  '=': { name: L('Boardwalk', '木栈道'), walkable: true, movementCost: 1 },
  '~': { name: L('Deep water', '深水'), walkable: false, movementCost: 1 },
};

// These are original adventure creatures, not renamed SRD monster entries.
// Their numbers use the engine's ordinary attack/damage rules. No challenge
// rating or encounter balance certification is claimed; playtests remain a gate.
export const MONSTER_DEFINITIONS = {
  wickling: {
    id: 'wickling', name: L('Wickling', '灯芯小灵'), size: 'Small', creatureType: 'elemental',
    description: L('A stray lantern spark wearing a coat of wet reeds. It snaps at movement until its borrowed flame settles.', '走失的灯火披上了湿芦苇。借来的火焰安定之前，它会扑向晃动的东西。'),
    attrs: { STR: 6, DEX: 13, CON: 10, INT: 3, WIS: 10, CHA: 8 }, hp: 5, ac: 11, speedFeet: 25,
    attack: { id: 'reed-snap', name: L('Reed Snap', '芦苇抽击'), bonus: 3, dice: '1d4+1', damageType: 'bludgeoning', reachFeet: 5 },
    source: original,
  },
  bramble_knot: {
    id: 'bramble_knot', name: L('Bramble Knot', '荆枝结'), size: 'Small', creatureType: 'plant',
    description: L('Pruned branches have tangled into an anxious little walker. Removing the knot lets its roots rest.', '剪下的树枝缠成了焦躁的小行者。解开枝结，树根就能安歇。'),
    attrs: { STR: 12, DEX: 10, CON: 12, INT: 3, WIS: 10, CHA: 5 }, hp: 9, ac: 12, speedFeet: 20,
    attack: { id: 'twig-rake', name: L('Twig Rake', '枝条抓扫'), bonus: 3, dice: '1d4+1', damageType: 'slashing', reachFeet: 5 },
    source: original,
  },
  amber_beetle: {
    id: 'amber_beetle', name: L('Amber Beetle', '琥珀甲虫'), size: 'Small', creatureType: 'beast',
    description: L('A sap-fed beetle defending the raft it mistakes for an enormous fallen apple.', '以树脂为食的甲虫，把木筏当成了巨大的落果，正拼命护着它。'),
    attrs: { STR: 10, DEX: 13, CON: 12, INT: 2, WIS: 11, CHA: 4 }, hp: 10, ac: 13, speedFeet: 25,
    attack: { id: 'amber-jaw', name: L('Amber Jaw', '琥珀钳咬'), bonus: 3, dice: '1d4+1', damageType: 'piercing', reachFeet: 5 },
    source: original,
  },
  brass_measure: {
    id: 'brass_measure', name: L('Brass Measure', '黄铜量尺'), size: 'Medium', creatureType: 'construct',
    description: L('A walking survey instrument still measuring a storm that ended years ago. Its spring arms strike anything that disturbs the reading.', '会行走的测量仪，仍在丈量多年前的一场风暴。任何扰动读数的东西都会挨上它的弹簧臂。'),
    attrs: { STR: 14, DEX: 10, CON: 12, INT: 3, WIS: 10, CHA: 3 }, hp: 15, ac: 13, speedFeet: 25,
    attack: { id: 'spring-arm', name: L('Spring Arm', '弹簧臂'), bonus: 4, dice: '1d6+2', damageType: 'bludgeoning', reachFeet: 5 },
    source: original,
  },
  rain_mote: {
    id: 'rain_mote', name: L('Rain Mote', '雨团'), size: 'Small', creatureType: 'elemental',
    description: L('A day of bottled rain has folded into a fist-sized storm. Its sharp drops are water, not glass.', '被封存的一天雨水，蜷成了拳头大小的风暴。飞出的锐滴是水，并非玻璃。'),
    attrs: { STR: 6, DEX: 14, CON: 10, INT: 4, WIS: 12, CHA: 8 }, hp: 12, ac: 12, speedFeet: 30,
    attack: { id: 'hard-drop', name: L('Hard Drop', '沉重雨滴'), bonus: 4, dice: '1d4+2', damageType: 'bludgeoning', reachFeet: 5, rangeFeet: 30, longRangeFeet: 60 },
    source: original,
  },
  gale_ribbon: {
    id: 'gale_ribbon', name: L('Gale Ribbon', '疾风绶带'), size: 'Medium', creatureType: 'elemental',
    description: L('A strip of mountain wind caught in a torn signal banner. It circles the seeds, trying to carry them before they are ready.', '山风缠在撕裂的信号旗上，绕着种子打转，想在它们成熟前就把它们带走。'),
    attrs: { STR: 10, DEX: 14, CON: 12, INT: 5, WIS: 12, CHA: 10 }, hp: 18, ac: 13, speedFeet: 30,
    attack: { id: 'banner-lash', name: L('Banner Lash', '旗带抽打'), bonus: 4, dice: '1d6+2', damageType: 'slashing', reachFeet: 5 },
    source: original,
  },
  spindle_sentinel: {
    id: 'spindle_sentinel', name: L('Spindle Sentinel', '纺锤守卫'), size: 'Medium', creatureType: 'construct',
    description: L('A wooden windbreak wound too tightly by the rising gale. Loosening its frame ends the old machine’s frantic watch.', '狂风把木制挡风架绞得过紧。松开框架，旧机器疯狂的守望便会结束。'),
    attrs: { STR: 16, DEX: 10, CON: 14, INT: 3, WIS: 10, CHA: 3 }, hp: 24, ac: 14, speedFeet: 20,
    attack: { id: 'spindle-sweep', name: L('Spindle Sweep', '纺锤横扫'), bonus: 5, dice: '1d8+3', damageType: 'bludgeoning', reachFeet: 5 },
    source: original,
  },
};

export const QUEST_ITEMS = {
  potion: { id: 'potion', name: L('Potion of Healing', '治疗药水'), kind: 'consumable',
    source: { kind: 'srd-5.2.1', license: 'CC-BY-4.0', reference: 'https://www.dndbeyond.com/srd' } },
  shared_ember: { id: 'shared_ember', name: L('Shared Ember', '共守的火种'), kind: 'quest', source: original },
  seed_thread: { id: 'seed_thread', name: L('Seed Thread', '种绳'), kind: 'quest', source: original },
  rain_dial: { id: 'rain_dial', name: L('Rain Dial', '雨刻盘'), kind: 'quest', source: original },
  sky_seed: { id: 'sky_seed', name: L('Sky Seed', '天种'), kind: 'quest', source: original },
};

export const PRIVATE_GOALS = [
  { id: 'road-listener', title: L('A Good Listener', '好听众'),
    description: L('Speak with two people or examine two landmarks. Save a detail for the campfire.', '与两个人交谈，或查看两处地标。为篝火边的闲谈记住一个细节。'),
    predicate: { type: 'interact-count', target: 2 }, grantsVictory: false },
  { id: 'steady-hand', title: L('A Steady Hand', '可靠的援手'),
    description: L('Use the Help action once to support a companion. Your contribution belongs in the chronicle.', '使用一次协助动作，支持一名同伴。你们的纪事会记住这份帮助。'),
    predicate: { type: 'help-count', target: 1 }, grantsVictory: false },
  { id: 'fellow-traveler', title: L('Fellow Traveler', '同行者'),
    description: L('Finish this episode with the party. You do not need to be the one who lands the final blow.', '与队伍一起完成本章，无需由你打出最后一击。'),
    predicate: { type: 'complete', target: 1 }, grantsVictory: false },
];

const prologue = {
  ...CAMPAIGN_SUMMARY.episodes[0],
  location: REEDWAKE.location,
  intro: L(
    'By dusk, the ferry lamp at Reedwake is blinking like a sleepy eye. Across the water, travelers answer with little cooking fires, unable to find the landing through the mist. Oru Reedhand sets a cold lantern between you. “This road belongs to whoever keeps the next light burning. Will you help me make a beginning?”',
    '暮色中，苇醒渡口的灯像困倦的眼睛一样闪烁。水对岸的旅人点起小小的炊火，却找不到雾里的码头。苇手·奥鲁把一盏冷灯放在你们中间：“谁愿意守住下一盏灯，这条路就属于谁。愿意和我一起，做个开始吗？”'),
  map: REEDWAKE.rows,
  spawn: REEDWAKE.spawn,
  camp: { position: REEDWAKE.camp, name: L('The First Fire', '第一堆篝火') },
  encounters: [encounter('p0-rushes', L('Sparks in the Rushes', '芦苇间的火星'), { x: 12, y: 4, w: 7, h: 4 }, [
    foe('p0-wickling-a', 'wickling', 14, 5), foe('p0-wickling-b', 'wickling', 16, 6),
    foe('p0-wickling-c', 'wickling', 18, 6, 4),
  ])],
  npcs: [
    crossingSite('p0-keeper',
      L('We have oil for tonight, but the next boat may arrive late. A road needs a promise as much as it needs a lamp. What shall ours be?', '今晚的灯油够用，可下一班船也许会迟到。一条路既需要灯，也需要约定。我们该许下怎样的约定？'), [
        choice('shared-oil', 'Keep a common oil jar for anyone who arrives.', '留一罐公用灯油，给每个抵达的人。', [decision('road-charter', 'share'), flag('p0-charter')]),
        choice('watched-reserve', 'Keep a reserve, with a keeper responsible for each refill.', '留好备用灯油，每次补充都由值守者负责。', [decision('road-charter', 'steward'), flag('p0-charter')]),
      ]),
    crossingSite('p0-cook',
      L('The little reed things are not hunting us. They are lost sparks looking for a wick. Give each other room, and keep an eye on whoever crosses first.', '那些芦苇小家伙不是在狩猎，只是寻找灯芯的迷路火星。给彼此留些空隙，照看第一个过桥的人。'), [
        choice('listen-to-tavi', 'Ask how the Lantern Road began.', '询问灯火之路的来历。', [clue('The waystations were built by neighbors, one winter at a time. No king owns the flame.', '驿站是邻里们一个冬天接一个冬天搭起来的。没有哪位国王拥有这火焰。')]),
      ]),
  ],
  interactables: [
    crossingSite('p0-lamp',
      L('The lamp’s mirrored hood has turned toward the reeds. A hand wheel can return its beam to the landing; the passage will be safe once the loose sparks settle.', '渡灯的反光罩转向了芦苇。摇动手轮就能把光束转回码头；等游散的火星安定下来，水道便能重新通行。'), [
        choice('aim-the-lamp', 'Turn the beam toward the ferry landing.', '把光束转向渡船码头。', [flag('p0-lamp')]),
      ]),
    crossingSite('p0-ember',
      L('A charcoal glow survives beneath yesterday’s ash. Five handprints mark the iron rim; there is room for more.', '昨日的炉灰下仍有炭火微亮。铁盆沿上留着五枚手印，旁边还有位置。'), [
        choice('carry-the-ember', 'Set a coal inside the traveling lantern.', '把一块炭火放进随行灯里。', [flag('p0-ember'), { type: 'item', itemId: 'shared_ember', count: 1 }]),
      ]),
    crossingSite('p0-watermarks',
      L('Notches record flood years beside the names of people who rebuilt the crossing. The newest mark is still blank.', '洪水年份刻在重建渡口的人名旁边。最新的一道刻痕旁还没有名字。'), [
        choice('remember-the-crossing', 'Read the names aloud together.', '一起念出那些名字。', [clue('Reedwake survives because its travelers become its keepers.', '苇醒渡口得以留存，是因为旅人也会成为守灯人。')]),
      ]),
  ],
  objectives: [
    objective('p0-promise', L('Agree on a promise for the road', '为这条路定下约定'), flag('p0-charter')),
    objective('p0-light', L('Aim the crossing lamp', '校准渡灯'), flag('p0-lamp')),
    objective('p0-carry', L('Take the shared ember', '带上共同守护的火种'), flag('p0-ember')),
    objective('p0-clear', L('Settle the loose sparks', '让游散的火星安定'), cleared('p0-rushes')),
  ],
  exit: { position: REEDWAKE.exit, predicate: all(flag('p0-charter'), flag('p0-lamp'), flag('p0-ember'), cleared('p0-rushes')) },
  outro: L('A bell answers from the far bank. Your little lantern holds its first shared ember, and the ferry brings news: upstream, the orchard rafts have started walking.', '对岸响起了回应的铃声。小灯里安放着你们共同守护的第一枚火种，渡船也带来新消息：上游的果园木筏，开始行走了。'),
  chronicle: { summary: L('At Reedwake, the party restored a crossing and chose its first promise.', '在苇醒渡口，队伍修复了渡灯，并定下第一个约定。'), decisionKeys: ['road-charter'] },
  illustration: illustration('An amber campfire and cold ferry lamp beside blue evening reeds, five unmarked mugs, a distant answering light; original pixel composition, no lettering.', '蓝色暮苇旁的琥珀篝火与冷渡灯、五只无字杯子、远处回应的一点灯光；原创像素构图，不画文字。', '7% 65%'),
};

const orchard = {
  ...CAMPAIGN_SUMMARY.episodes[1],
  location: L('Willowwake Raft Orchard', '柳醒筏上果园'),
  intro: L('The orchard’s trees stand on living rafts, their roots drinking from the slow water. Usually they drift a handspan a year. Today they have folded themselves across the public landing. The growers want a safe harvest; the ferrymen need a channel. Between them, frightened branch knots are pacing circles in the dew.', '果树长在活木筏上，根须浸饮着缓慢的流水。往年，它们一年只漂移一掌宽；今天，却一齐挤住了公共码头。果农想平安收成，船工需要畅通的航道。两群人之间，受惊的枝结在露水里来回踱步。'),
  map: [
    '#########################', '#.......................#', '#...###...........###...#',
    '#...###...........###...#', '#...###...........###...#', '#......~~~~=~~~~~.......#',
    '#......~~~~=~~~~~.......#', '#......~~~~=~~~~~.......#', '#......==========.......#',
    '#......~~~~=~~~~~.......#', '#......~~~~=~~~~~.......#', '#......~~~~=~~~~~.......#',
    '#.................####..#', '#....###..........####..#', '#....###..........####..#',
    '#.......................#', '#########################',
  ],
  spawn: [{ x: 2, y: 13 }, { x: 3, y: 13 }, { x: 2, y: 14 }, { x: 3, y: 14 }, { x: 4, y: 14 }],
  camp: { position: { x: 3, y: 11 }, name: L('Kettlebank Camp', '茶壶岸营地') },
  encounters: [
    encounter('p1-rootwalk', L('Restless Rootwalk', '躁动的根道'), { x: 8, y: 2, w: 8, h: 3 }, [
      foe('p1-knot-a', 'bramble_knot', 10, 3), foe('p1-knot-b', 'bramble_knot', 13, 3), foe('p1-knot-c', 'bramble_knot', 15, 4, 4),
    ]),
    encounter('p1-sapquay', L('Sap on the Quay', '码头上的树脂'), { x: 18, y: 7, w: 6, h: 5 }, [
      foe('p1-beetle-a', 'amber_beetle', 20, 9), foe('p1-beetle-b', 'amber_beetle', 22, 10), foe('p1-beetle-c', 'amber_beetle', 19, 10, 5),
    ]),
  ],
  npcs: [
    actor('p1-grower', 'Mira Bentbranch', '弯枝·米拉', 3, 3,
      L('We lashed the rafts tight to protect this harvest. The new roots grew around the ropes and began pulling together. I can release them, but only if someone makes room for where they will go.', '为了保住这一季收成，我们把木筏绑得很紧。新根绕上绳索，开始一起拉扯。我能松绑，但得有人给它们安排去处。'), [
        choice('floating-lane', 'Mark a broad floating lane and let the rafts follow the season.', '划出宽阔的漂移水道，让木筏随季节移动。', [decision('orchard-route', 'seasonal'), flag('p1-route')]),
        choice('shared-mooring', 'Build shared moorings and rotate the berths after each harvest.', '修建共用系泊点，每季收成后轮换泊位。', [decision('orchard-route', 'moorings'), flag('p1-route')]),
      ]),
    actor('p1-rafter', 'Pell Threadwater', '水线·佩尔', 10, 8,
      L('I ferry apples, people, and occasionally a tree that refuses to be cargo. Those brass bells were copied from the rain clockhouse. One rang all night, though no wind touched it.', '我运苹果、运人，偶尔也运一棵不肯当货物的树。那些铜铃仿照雨钟屋做的。有一只昨夜响个不停，明明没有风。'), [
        choice('hear-the-bell', 'Ask Pell to demonstrate the wrong rhythm.', '请佩尔敲出不对劲的节奏。', [flag('p1-bell-clue'), clue('The orchard bell repeats a clockhouse rain signal: three short notes and one long silence.', '果园铜铃重复着雨钟屋的降雨信号：三声短响，再是一段很长的沉默。')]),
      ]),
    actor('p1-seedkeeper', 'Edda Smallbasket', '小篮·艾达', 21, 6,
      L('This seed thread is for the high waystation. The seeds wait for a dark, quiet night before their lantern shells open. Will you leave a little dark along the road, too?', '这根种绳要送到高处的驿站。种子得等到黑暗安静的夜晚，才会打开灯壳。你们也愿意为这条路留下一点黑暗吗？'), [
        choice('accept-seed-thread', 'Carry the thread and promise to ask the mountain keepers.', '带上种绳，答应向山上的守灯人请教。', [flag('p1-seeds'), { type: 'item', itemId: 'seed_thread', count: 1 }]),
      ]),
  ],
  interactables: [
    actor('p1-root-braid', 'Root Braid', '根须编索', 14, 8,
      L('Old rope and new roots form a knot the width of a door. The numbered wooden toggles make it possible to loosen one loop at a time without cutting the roots.', '旧绳与新根结成了门板般宽的大结。编号木扣让人可以一圈圈松开它，不必砍断树根。'), [
        choice('loosen-braid', 'Loosen the toggles and guide the roots clear.', '松开木扣，引开根须。', [flag('p1-braid')]),
      ]),
    actor('p1-marking-post', 'Landing Marker', '码头标杆', 22, 14,
      L('The post can carry the shared lantern above the changing water. Its two faces will show the growers and ferrymen the same light.', '标杆能让随行灯高悬在变化的水面上。两面灯罩，让果农与船工都看见同一束光。'), [
        choice('raise-orchard-light', 'Raise the lantern and mark the safe landing.', '升起灯盏，标明安全码头。', [flag('p1-light')]),
      ]),
    actor('p1-memory-tree', 'The Grafting Tree', '接枝树', 4, 6,
      L('A dozen varieties grow from one old trunk. A little plaque says, “For every traveler who brought something worth sharing.”', '一株老树上结着十来种果实。小木牌写着：“献给每位带来值得分享之物的旅人。”'), [
        choice('remember-grafting-tree', 'Add a description of the tree to the chronicle.', '把这棵树记进旅途纪事。', [clue('The oldest tree in Willowwake is a meeting place for many different roots.', '柳醒最老的树，让许多不同的根源相聚。')]),
      ]),
  ],
  objectives: [
    objective('p1-agreement', L('Agree how rafts and travelers will share the water', '商定木筏与旅人共享水道的办法'), flag('p1-route')),
    objective('p1-untangle', L('Loosen the root braid', '松开根须编索'), flag('p1-braid')),
    objective('p1-signal', L('Learn the wrong bell rhythm', '查明铜铃的异常节奏'), flag('p1-bell-clue')),
    objective('p1-carry', L('Accept the mountain seed thread', '接下送往山上的种绳'), flag('p1-seeds')),
    objective('p1-light', L('Raise the landing light', '升起码头灯'), flag('p1-light')),
    objective('p1-roots', L('Settle the restless branches', '安定躁动的枝条'), cleared('p1-rootwalk')),
    objective('p1-quay', L('Clear the sap-fed beetles from the quay', '清开码头上的嗜脂甲虫'), cleared('p1-sapquay')),
  ],
  exit: { position: { x: 22, y: 15 }, predicate: all(flag('p1-route'), flag('p1-braid'), flag('p1-bell-clue'), flag('p1-seeds'), flag('p1-light'), cleared('p1-rootwalk'), cleared('p1-sapquay')) },
  outro: L('The rafts begin moving at the pace of growing things. At camp, the neighbors toast your new agreement with warm apple tea. The strange bell still rings upstream; tomorrow, you will carry its rhythm to the rain clockhouse.', '木筏重新以草木生长的节奏缓慢移动。营地里，邻里们举起温热的苹果茶，庆祝你们的新约定。上游仍传来奇怪的铃声；明天，你们将带着那段节奏，前往雨钟屋。'),
  chronicle: { summary: L('The party opened a shared channel at Willowwake and became carriers of the sky seeds.', '队伍在柳醒开出了共享水道，并成为天种的护送者。'), decisionKeys: ['orchard-route'] },
  illustration: illustration('Living orchard rafts joined by amber lantern boardwalks over indigo water, crooked fruit trees and a little kettle camp; native pixel grid, no text.', '靛蓝水面上，活木筏果园被琥珀灯光下的栈道相连；弯曲果树、小茶壶营地；保留原生像素网格，不画文字。', '38% 65%'),
};

const clockhouse = {
  ...CAMPAIGN_SUMMARY.episodes[2],
  location: L('Stillhour Clockhouse', '静时钟屋'),
  intro: L('Inside Stillhour, rain climbs upward through glass hourglasses. The clockhouse once borrowed wet mornings to give the town clear market days. Its keepers kept postponing repayment. Now the measuring tools march in circles, the orchard hears false weather signals, and tomorrow’s rain has nowhere left to go.', '静时钟屋里，雨水沿玻璃沙漏向上爬升。这里曾借走潮湿的清晨，换给小镇晴朗的集市日。守钟人一次次推迟归还。如今，量具来回巡行，果园接收着错误的天气信号，明天的雨已经无处可去。'),
  map: [
    '#########################', '#.......................#', '#.......#.......#.......#',
    '#.......#.......#.......#', '#.......................#', '#.......#.~~=~~.#.......#',
    '#.......#.~~=~~.#.......#', '#.......#.......#.......#', '####.###.###.###.###.####',
    '#.......#.......#.......#', '#.......#.~~=~~.#.......#', '#.......#.~~=~~.#.......#',
    '#.......................#', '#.......#.......#.......#', '#.......#.......#.......#',
    '#.......................#', '#########################',
  ],
  spawn: [{ x: 2, y: 13 }, { x: 3, y: 13 }, { x: 4, y: 13 }, { x: 2, y: 14 }, { x: 3, y: 14 }],
  camp: { position: { x: 4, y: 15 }, name: L('The Dry Workshop', '干燥工坊') },
  encounters: [
    encounter('p2-survey', L('The Unfinished Survey', '未完成的丈量'), { x: 18, y: 2, w: 6, h: 5 }, [
      foe('p2-measure-a', 'brass_measure', 20, 3), foe('p2-measure-b', 'brass_measure', 22, 5), foe('p2-measure-c', 'brass_measure', 19, 6, 4),
    ]),
    encounter('p2-rain', L('A Bottled Afternoon', '装进瓶中的午后'), { x: 10, y: 12, w: 6, h: 4 }, [
      foe('p2-mote-a', 'rain_mote', 11, 13), foe('p2-mote-b', 'rain_mote', 14, 13), foe('p2-mote-c', 'rain_mote', 13, 15, 4),
    ]),
  ],
  npcs: [
    actor('p2-clockkeeper', 'Iven Copperminute', '铜刻·伊文', 3, 3,
      L('Each borrowed morning has a little tag. I thought I could keep everyone happy for one more market day. Now I need help telling the town that weather cannot be kept in a drawer forever.', '每个借来的清晨都有一张小标签。我总想着，再让大家多过一个晴朗的集市日吧。现在，我得请人帮忙告诉镇民：天气不能永远锁在抽屉里。'), [
        choice('open-the-ledger', 'Read the weather ledger with the keepers.', '和守钟人一起查看天气账册。', [flag('p2-ledger'), clue('The clock is repeating a debt signal, not predicting a storm. The orchard’s bell is obeying it.', '时钟正在重复欠雨信号，而非预报风暴。果园铜铃一直在响应它。')]),
      ]),
    actor('p2-gardener', 'Seli Raincup', '雨杯·瑟莉', 21, 13,
      L('Our gardens can drink the stored rain if we release it slowly. Or we can fill public cisterns first and accept a week of muddy streets. Both will work. Someone must choose, and write the choice where everyone can read it.', '慢慢放雨，花园就能喝下这些存水；也可以先蓄满公用水池，只是街道会泥泞一周。两种办法都行。得有人做选择，并把决定写在所有人都看得见的地方。'), [
        choice('garden-rain', 'Release a gentle schedule of rain to the gardens.', '按温和的时刻表，把雨还给花园。', [decision('rain-allocation', 'gardens'), flag('p2-rain-plan')]),
        choice('cistern-rain', 'Fill the public cisterns before clearing the streets.', '先蓄满公用水池，再清理街道。', [decision('rain-allocation', 'cisterns'), flag('p2-rain-plan')]),
      ]),
    actor('p2-apprentice', 'Nim of the Long Apron', '长围裙尼姆', 12, 8,
      L('The mountain seeds need one honest night: no borrowed daylight, no weather held back. Take this dial. It does not command the sky. It tells you when to listen.', '山上的种子需要一个诚实的夜晚：不借白昼，也不扣留天气。带上这只刻盘吧。它不命令天空，只告诉你何时应该倾听。'), [
        choice('take-rain-dial', 'Accept the dial and its record of the night sky.', '接过刻盘和它记录的夜空。', [flag('p2-dial'), { type: 'item', itemId: 'rain_dial', count: 1 }]),
      ]),
  ],
  interactables: [
    actor('p2-signal-drum', 'Weather Signal Drum', '天气信号鼓', 5, 6,
      L('The drum has a clearly marked maintenance lever. Returning it to neutral will stop the repeated signal while the keepers empty the rain vessels.', '信号鼓上有标识清楚的检修杆。把它拨回中位，守钟人清空雨罐时，就不会再发出重复信号。'), [
        choice('quiet-signal', 'Return the signal drum to neutral.', '把信号鼓拨回中位。', [flag('p2-signal')]),
      ]),
    actor('p2-gutter-valve', 'Common Gutter Valve', '共用排雨阀', 20, 8,
      L('Two brass handles lift a single valve. The nearby slate explains each step; no hidden mechanism waits behind it.', '两只铜柄提着同一个阀门。旁边石板写明了每一步操作，没有暗藏的机关。'), [
        choice('open-gutter', 'Open the valve according to the posted instructions.', '照着石板说明打开阀门。', [flag('p2-valve')]),
      ]),
    actor('p2-night-window', 'Night Window', '夜窗', 12, 3,
      L('Beyond the high window, a seam of clear sky points toward the mountain waystation. An empty lantern bracket waits beneath it.', '高窗外，一线晴空指向山上的驿站。窗下，空灯架正等着一束光。'), [
        choice('mark-night-window', 'Hang the shared light and record the mountain bearing.', '挂起共同守护的灯，记下通往山顶的方位。', [flag('p2-night-bearing')]),
      ]),
  ],
  objectives: [
    objective('p2-read', L('Read the weather debt ledger', '查阅欠雨账册'), flag('p2-ledger')),
    objective('p2-decide', L('Choose how to return the stored rain', '决定如何归还存下的雨'), flag('p2-rain-plan')),
    objective('p2-silence', L('Quiet the false orchard signal', '停下传往果园的错误信号'), flag('p2-signal')),
    objective('p2-release', L('Open the common gutter valve', '打开共用排雨阀'), flag('p2-valve')),
    objective('p2-mountain', L('Take the dial and record the mountain bearing', '带上雨刻盘，记下山顶方位'), all(flag('p2-dial'), flag('p2-night-bearing'))),
    objective('p2-tools', L('Stop the marching measuring tools', '让巡行的量具停下来'), cleared('p2-survey')),
    objective('p2-weather', L('Disperse the bottled afternoon', '疏散被装进瓶中的午后'), cleared('p2-rain')),
  ],
  exit: { position: { x: 22, y: 14 }, predicate: all(flag('p2-ledger'), flag('p2-rain-plan'), flag('p2-signal'), flag('p2-valve'), flag('p2-dial'), flag('p2-night-bearing'), cleared('p2-survey'), cleared('p2-rain')) },
  outro: L('Rain falls in the direction rain should fall. The clock strikes an ordinary hour, and the orchard bells finally go quiet. Under the workshop awning, your party watches a clean stripe of stars open above the mountain.', '雨终于朝着雨该落下的方向落去。时钟敲出一个寻常的时刻，果园铜铃也终于安静了。工坊雨棚下，你们看见山顶上方，展开了一道清澈的星光。'),
  chronicle: { summary: L('At Stillhour, the party returned borrowed weather and opened an honest night for the sky seeds.', '在静时钟屋，队伍归还了借来的天气，为天种开启了一个诚实的夜晚。'), decisionKeys: ['rain-allocation'] },
  illustration: illustration('A civic clockhouse of warm brass, upward rain in tall blue hourglasses, a dry workbench with an amber lantern, stars beyond a high window; no letters or numerals.', '温暖黄铜构成的公共钟屋、高高蓝色沙漏里向上的雨、干燥工作台上的琥珀灯、高窗外的星空；不画字母或数字。', '73% 55%'),
};

const vigil = {
  ...CAMPAIGN_SUMMARY.episodes[3],
  location: L('The Quiet Spindle Waystation', '静纺驿站'),
  intro: L('Above the last trees, the waystation is built around three open terraces. Here, sky seeds spend one night learning the lights below before the wind carries them into the valleys. Tonight the wind has arrived too early. Signal ribbons lash the railings, an old windbreak has wound itself tight, and every keeper has a different idea of what a safe road should look like.', '越过最后一片树林，驿站围绕三座露台而建。天种会在这里度过一夜，学会辨认山下的灯火，然后乘风进入山谷。今晚，风来得太早。信号旗带抽打着栏杆，旧挡风架越绞越紧，而每位守灯人，对安全的道路都有不同的想象。'),
  map: [
    '###########################', '#.........................#', '#...........###...........#',
    '#......####.###..####.....#', '#......####......####.....#', '#......====......====.....#',
    '#......####......####.....#', '#......####......####.....#', '#......####......####.....#',
    '#......####......####.....#', '#......####......####.....#', '#......====......====.....#',
    '#......####......####.....#', '#......####.###..####.....#', '#...........###...........#',
    '#.........................#', '###########################',
  ],
  spawn: [{ x: 2, y: 13 }, { x: 3, y: 13 }, { x: 4, y: 13 }, { x: 2, y: 14 }, { x: 3, y: 14 }],
  camp: { position: { x: 4, y: 15 }, name: L('The Sheltered Hearth', '避风炉边') },
  encounters: [
    encounter('p3-ribbons', L('The Hasty Wind', '过早抵达的风'), { x: 11, y: 6, w: 6, h: 5 }, [
      foe('p3-ribbon-a', 'gale_ribbon', 13, 7), foe('p3-ribbon-b', 'gale_ribbon', 15, 9), foe('p3-ribbon-c', 'gale_ribbon', 12, 10, 4),
    ]),
    encounter('p3-windbreak', L('The Overwound Watch', '绞得过紧的守望'), { x: 21, y: 3, w: 5, h: 4 }, [
      foe('p3-spindle-a', 'spindle_sentinel', 23, 4), foe('p3-ribbon-d', 'gale_ribbon', 24, 5), foe('p3-spindle-b', 'spindle_sentinel', 22, 6, 5),
    ]),
  ],
  npcs: [
    actor('p3-skykeeper', 'Aven Lowvoice', '轻声·阿文', 3, 3,
      L('The seeds remember patterns, not orders. Give them a road worth remembering. Bring your lantern to each terrace and listen to the people who will tend what grows.', '种子记住的是图景，不是命令。让它们记住一条值得延续的路。把灯带到每座露台，也听听未来照料它们的人怎么说。'), [
        choice('hear-vigil', 'Learn the vigil’s three quiet tasks.', '了解守夜仪式的三件安静之事。', [flag('p3-vigil'), clue('Prepare the west, middle, and east lantern brackets; settle the loose wind; then choose the road’s pattern.', '准备西、中、东三处灯架，安定游散的风，最后选择道路的灯光图景。')]),
      ]),
    actor('p3-seedmender', 'Rook Softstitch', '柔缝·鲁克', 13, 8,
      L('I mend the seed cradles with orchard thread and time their opening with a rain dial. A missing tool is no disaster: the station keeps spares. What matters is that you carried the stories here.', '我用果园种绳修补种子摇篮，再用雨刻盘确定它们打开的时刻。少了工具也不用慌，驿站留有备用。要紧的是，你们把一路的故事带到了这里。'), [
        choice('prepare-cradles', 'Help arrange the cradles around the shared ember.', '协助把种子摇篮摆在共守的火种周围。', [flag('p3-cradles'), { type: 'item', itemId: 'sky_seed', count: 1 }]),
      ]),
    actor('p3-roadwarden', 'Sen Manypaths', '众径·森', 23, 13,
      L('We can grow many small waylights, leaving darkness between them for roots and night creatures. Or grow fewer bright stations, each with shelter and a keeper. Neither choice lights every path. Which work will your party ask the valley to share?', '我们可以种出许多小路灯，在灯与灯之间给树根和夜行生灵留下黑暗；也可以种出更少、更明亮的驿站，每处都有遮蔽和守灯人。没有哪种选择能照亮每条路。你们愿意请山谷共同承担哪一种工作？'), [
        choice('many-small-lights', 'Choose many small lights with quiet darkness between.', '选择许多小灯，灯间保留安静的黑暗。', [decision('road-pattern', 'many-lights'), flag('p3-pattern')]),
        choice('fewer-warm-hearths', 'Choose fewer bright stations with a welcome at each hearth.', '选择更少的明亮驿站，每处炉边都有人迎接。', [decision('road-pattern', 'warm-hearths'), flag('p3-pattern')]),
      ]),
  ],
  interactables: [
    actor('p3-rescue-cradle', 'Rescue Cradle', '救护摇篮', 12, 6,
      L('A little medical chest is built into the seed cradle. Its weather-swollen latch can be released with thieves’ tools. The keeper has left a healing draught for anyone who can reach it safely.', '种子摇篮里嵌着一只小药箱。受潮变形的锁扣可以用盗贼工具打开。守灯人在里面留了一瓶治疗药水，给能平安取到它的人。'), [
        choice('read-rescue-label', 'Read the latch’s safety label.', '阅读锁扣旁的安全说明。', [clue('The latch is not trapped. Open it with a careful tool check; a Thief can use Fast Hands while an encounter is in progress.', '锁扣没有陷阱。可以用工具谨慎开启；盗贼子职的游荡者在遭遇中也能使用快手操作。')]),
      ]),
    actor('p3-west-light', 'West Terrace Lantern', '西台灯', 4, 7,
      L('The western bracket faces the ferry crossing where the journey began. Below, a patient light answers through the haze.', '西侧灯架朝向旅途起点的渡口。下方，一盏耐心的灯穿过薄雾回应着。'), [
        choice('prepare-west', 'Set the western lantern and remember the first promise.', '安好西台灯，记起最初的约定。', [flag('p3-west')]),
      ]),
    actor('p3-middle-light', 'Middle Terrace Lantern', '中台灯', 13, 5,
      L('From this bracket you can see the orchard water. Its moving reflections never form the same road twice.', '从这处灯架可以看见果园水面。移动的倒影，从不会两次排出完全相同的路。'), [
        choice('prepare-middle', 'Set the middle lantern and remember the shared water.', '安好中台灯，记起共享的水道。', [flag('p3-middle')]),
      ]),
    actor('p3-east-light', 'East Terrace Lantern', '东台灯', 23, 7,
      L('The eastern bracket holds a little rain cup. It is empty now; a night has been allowed to become itself.', '东侧灯架上装着一只小雨杯。此刻它空着；这一夜，终于获准成为它自己。'), [
        choice('prepare-east', 'Set the eastern lantern and welcome the ordinary night.', '安好东台灯，迎接这个寻常的夜晚。', [flag('p3-east')]),
      ]),
  ],
  objectives: [
    objective('p3-understand', L('Learn the seed vigil', '了解天种守夜'), flag('p3-vigil')),
    objective('p3-cradles', L('Prepare the seed cradles', '准备种子摇篮'), flag('p3-cradles')),
    objective('p3-lanterns', L('Prepare all three terrace lanterns', '准备三座露台的灯'), all(flag('p3-west'), flag('p3-middle'), flag('p3-east'))),
    objective('p3-choice', L('Choose a pattern for next year’s road', '选择来年道路的灯光图景'), flag('p3-pattern')),
    objective('p3-wind', L('Settle the hasty wind', '安定过早抵达的风'), cleared('p3-ribbons')),
    objective('p3-sentinel', L('Loosen the overwound windbreak', '松开绞得过紧的挡风架'), cleared('p3-windbreak')),
  ],
  exit: { position: { x: 24, y: 14 }, predicate: all(flag('p3-vigil'), flag('p3-cradles'), flag('p3-west'), flag('p3-middle'), flag('p3-east'), flag('p3-pattern'), cleared('p3-ribbons'), cleared('p3-windbreak')) },
  outro: L('The seed shells open without a sound. Warm points of light rise, pause over your camp, and drift toward the valley. No one calls you rulers of the road. Aven places another mug by the fire. “Keep a place for the next traveler,” they say. Your chronicle has an ending, and your characters have a home to return to.', '种壳无声地打开。温暖的光点升起，在营地上方停留片刻，然后飘向山谷。没有人称你们为道路的统治者。阿文只在火边又摆了一只杯子：“给下一位旅人留个位置。”你们的纪事有了结尾，而你们的角色，也有了可以回去的家。'),
  chronicle: { summary: L('At the Quiet Spindle, the party kept the sky-seed vigil and chose the lights that would welcome next year’s travelers.', '在静纺驿站，队伍守住了天种之夜，并选择了迎接来年旅人的灯火。'), decisionKeys: ['road-charter', 'orchard-route', 'rain-allocation', 'road-pattern'] },
  illustration: illustration('Three mountain terraces with tiny amber lanterns under immense cool stars, luminous seeds drifting over a sheltered campfire, a warm empty seat; original pixel scene, no text.', '辽阔冷星下，三座山顶露台点着细小的琥珀灯；发光种子飘过避风篝火，火边留着一个温暖的空位；原创像素场景，不画文字。', '100% 35%'),
};

// Optional opportunities make character skills visible without making a lucky
// roll a requirement for story progress. DCs, tools and results are content-owned;
// clients submit only target/check IDs and supported resource preferences.
prologue.interactables.find(target => target.id === 'p0-watermarks').checks = [{
  id: 'old-ferry-marks', label: L('Spot the oldest safe-water mark', '辨认最早的安全水位记'),
  ability: 'WIS', skill: 'perception', dc: 10, repeatable: false,
  onSuccess: [flag('p0-old-route'), clue('A tiny mark beneath the flood lines shows the old ferry landing. Your chronicle can preserve a route almost forgotten.', '洪水刻线下的一枚小记号，标出了旧渡船的停靠处。你们的纪事能保留一条几乎被遗忘的路。')],
  onFailure: [clue('The oldest marks have worn smooth. Oru still knows the maintained landing, so the crossing remains repairable.', '最早的刻痕已被磨平。奥鲁仍认得维护中的码头，因此修复渡口并不受影响。')],
}];
clockhouse.interactables.find(target => target.id === 'p2-signal-drum').checks = [{
  id: 'borrowed-rhythm', label: L('Trace the borrowed weather rhythm', '追查借雨节奏'),
  ability: 'INT', skill: 'investigation', dc: 13, repeatable: false,
  onSuccess: [flag('p2-rhythm-understood'), clue('The drum contains notes from several generations of keepers. You separate their intended rhythm from the repeating debt signal and record the repair for the next apprentice.', '信号鼓里留着几代守钟人的记录。你们分清了原本的节奏与重复的欠雨信号，并为下一位学徒记下修复方法。')],
  onFailure: [clue('The overlapping notes resist a quick explanation. The labeled neutral lever still stops the false signal safely.', '重叠的音符一时难以分辨。带有标识的中位杆，仍能安全地停下错误信号。')],
}];
vigil.interactables.find(target => target.id === 'p3-rescue-cradle').checks = [{
  id: 'release-latch', label: L('Release the medical chest latch', '打开药箱锁扣'),
  ability: 'DEX', skill: 'sleight-of-hand', tool: 'thieves-tools', mode: 'lock', dc: 12, repeatable: false,
  onSuccess: [flag('p3-rescue-open'), { type: 'item', itemId: 'potion', count: 1 }, clue('The latch yields. One Potion of Healing joins the party’s shared supplies.', '锁扣打开了。一瓶治疗药水加入队伍的共用补给。')],
  onFailure: [clue('The bent latch will not release quickly. The keeper can repair it after the vigil; no seed or road objective depends on this chest.', '弯曲的锁扣没能迅速打开。守夜结束后，守灯人会修理它；天种与道路的目标都不依赖这只药箱。')],
}];
clockhouse.traversals = [{
  id: 'gallery-ladder', label: L('Gallery service ladder', '廊间检修梯'),
  description: L('Climb over the low service wall. The handholds are safe; climbing normally costs extra movement.', '沿稳固把手翻过低矮检修墙。正常攀爬需要额外移动距离。'),
  from: { x: 7, y: 7 }, to: { x: 9, y: 7 }, kind: 'climb', distanceFeet: 20, bidirectional: true, art: 'ladder',
}];
vigil.traversals = [{
  id: 'terrace-handholds', label: L('Terrace ridge handholds', '露台石脊把手'),
  description: L('Take the maintained handholds over the terrace ridge. A Thief climbs without the usual extra movement cost; a longer route remains open by the bridges.', '借助维护良好的把手翻越露台石脊。盗贼子职攀爬时无需通常的额外移动消耗；栈桥仍提供较长的普通路线。'),
  from: { x: 6, y: 8 }, to: { x: 11, y: 8 }, kind: 'climb', distanceFeet: 35, bidirectional: true, art: 'handholds',
}];

export const CAMPAIGN = {
  ...CAMPAIGN_SUMMARY, schemaVersion: CONTENT_SCHEMA_VERSION,
  gridFeet: 5, source: original, terrainLegend: TERRAIN_LEGEND,
  privateGoals: PRIVATE_GOALS, episodes: [prologue, orchard, clockhouse, vigil],
  playtestStatus: 'not-yet-observed',
};

// Pre-revision saves may contain actors, dropped weapons or a suspended
// reaction on a tile that is now river. Never reproject those saves.
const originalCrossing = {
  ...prologue,
  map: [
    '#####################', '#.........~.........#', '#.....###.~.........#',
    '#.....###.~.........#', '#.........~.........#', '#.####....=.........#',
    '#.####....~.........#', '#.........~.........#', '#.........~...###...#',
    '#.........=...###...#', '#.........~.........#', '#.........~.........#',
    '#####################',
  ],
};

export function getEpisode(indexOrId, contentRevision = CONTENT_REVISION) {
  const episode = Number.isInteger(indexOrId) ? CAMPAIGN.episodes[indexOrId] : CAMPAIGN.episodes.find(e => e.id === indexOrId);
  if (episode === prologue && contentRevision === 1) return originalCrossing;
  return episode || null;
}

// Only these public, bilingual lines are eligible for a given committed
// choice. The first line is always usable without a provider or a dice roll.
const line = (id, en, zh) => ({ id, text: L(en, zh) });
export function reedwakeReplies(game, targetId, choiceId) {
  if (game.episodeIndex !== 0) return [];
  const charter = game.decisions['road-charter'];
  if (targetId === 'p0-keeper' && choiceId === 'shared-oil' && charter === 'share') return [
    line('oru-open-jar', 'I’ll leave the jar on the low step. Even the smallest hand can reach it there.', '我把油罐放在最下面那级台阶上。这样，再小的手也够得着。'),
    line('oru-last-boat', 'Then a stranger coming off the last boat can light a wick without knocking on my door.', '这样，末班船上下来的陌生人不用敲我的门，也能点亮灯芯了。'),
  ];
  if (targetId === 'p0-keeper' && choiceId === 'watched-reserve' && charter === 'steward') return [
    line('oru-first-watch', 'I’ll take the first watch. When I hand over the jar at dawn, I’ll show the next keeper how high to fill it.', '头一班我来守。天亮交接油罐时，我会把添油的刻度指给下一位守灯人看。'),
    line('oru-oil-mark', 'See the notch under the handle? I’ll teach each keeper to check it before the last ferry.', '看见提手下那道刻痕了吗？我会教每一位守灯人在末班船到来前核对油量。'),
  ];
  if (targetId !== 'p0-cook' || choiceId !== 'listen-to-tavi') return [];
  if (charter === 'share') return [
    line('tavi-common-pot', 'Our first waystation was a pot of soup with the lid left off. Your oil jar will do the same kindness for cold hands.', '第一座驿站，其实是一锅没盖盖子的热汤。你们那罐公用灯油，也能暖一双冻僵的手。'),
    line('tavi-soup-ladle', 'My gran left a ladle by the road so latecomers could help themselves. I think she’d like your jar.', '当年外婆把汤勺留在路旁，好让晚到的人自己盛汤。我想她会喜欢你们那只油罐。'),
  ];
  if (charter === 'steward') return [
    line('tavi-pot-watch', 'We took turns tending this pot through the first hard winter. Now Oru has a watch to pass on, too.', '头一个寒冬，大伙儿轮流看着这口锅。如今奥鲁也有一班岗要交给后来人了。'),
    line('tavi-night-watch', 'My gran and her neighbor traded the night watch for years. That was the beginning of the road. You’ve given the lamp a watch of its own.', '外婆和邻居轮流守了好多年的夜，这条路就是这样开始的。如今渡灯也有人轮值了。'),
  ];
  if (game.supplies.shared_ember) return [
    line('tavi-carried-coal', 'Just like that coal you’re carrying. One winter a neighbor took a live ember to the next bend. We followed with the pot.', '就像你们带的那枚炭火。有年冬天，一位邻居把火种送到了下个河湾。我们就提着锅跟了去。'),
    line('tavi-blue-pot', 'A coal from under this blue pot warmed our very first waystation. Mind you keep that little ember dry.', '从这口蓝锅底下夹出的一枚炭火，暖了我们第一座驿站。记得别让你们的小火种淋湿了。'),
  ];
  return [
    line('tavi-first-bowl', 'It started with one extra bowl at supper. Come winter, every bend in the river had a fire and a place for a stranger.', '起初只是晚饭时多摆了一只碗。到了冬天，每个河湾都有一堆火，等着陌生人落座。'),
    line('tavi-first-winter', 'The first winter, we hung a lamp over this pot so folk could find supper through the fog. The next village hung one, too.', '头年冬天，我们在锅上方挂了盏灯，让人循着雾里的光来吃晚饭。后来，隔壁村也挂了一盏。'),
  ];
}

export function episodeSummary(chapter, decisions) {
  if (chapter.id === prologue.id) {
    if (decisions['road-charter'] === 'share') return L(
      'You left a common jar of oil at Reedwake. The next traveler can light a lantern even after the keeper has gone to bed.',
      '你们在苇醒渡口留了一罐公用灯油。即使守灯人已经睡下，下一位旅人也能自己点亮灯笼。');
    if (decisions['road-charter'] === 'steward') return L(
      'You put the reserve oil in the keepers’ care. Oru takes the first watch and will pass the jar on at dawn.',
      '你们把备用灯油托付给了轮值的守灯人。奥鲁守头一班，天明便把油罐交到下一位手中。');
  }
  return chapter.chronicle.summary;
}
