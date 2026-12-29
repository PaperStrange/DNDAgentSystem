// Public geography shared by the lobby and the current playable crossing.
// The server alone supplies encounters, choices, checks, goals and outcomes.
import { CAMPAIGN_SUMMARY } from './campaign-content.mjs';

const site = (id, art, x, y, en, zh) => ({ id, art, position: { x, y }, name: { en, 'zh-CN': zh } });
export const REEDWAKE = {
  contentRevision: 2,
  rows: [
    '#####################',
    '#........~~~~~~.....#',
    '#.....###~~~~~~.....#',
    '#.....###~~~~~......#',
    '#........~~~........#',
    '#.####...===........#',
    '#.####..~~~~........#',
    '#.......~~~~........#',
    '#.......~~~~~.###...#',
    '#........====.###...#',
    '#........~~~~~......#',
    '#.........~~~~~.....#',
    '#####################',
  ],
  spawn: [{ x: 2, y: 10 }, { x: 3, y: 10 }, { x: 4, y: 10 }, { x: 2, y: 11 }, { x: 3, y: 11 }],
  camp: { x: 5, y: 10 }, exit: { x: 18, y: 10 },
  location: { en: 'Reedwake Crossing', 'zh-CN': '苇醒渡口' },
  npcs: [
    site('p0-keeper', 'keeper', 4, 3, 'Oru Reedhand', '苇手·奥鲁'),
    site('p0-cook', 'mender', 6, 10, 'Tavi of the Blue Pot', '蓝锅塔薇'),
  ],
  interactables: [
    site('p0-lamp', 'lantern', 18, 3, 'Crossing Lamp', '渡灯'),
    site('p0-ember', 'brazier', 4, 8, 'Traveler’s Brazier', '旅人火盆'),
    site('p0-watermarks', 'watermarks', 8, 5, 'Ferry Watermarks', '渡口水位记'),
  ],
};

export const SOLO_MEMBERS = [
  { id: 'lab-fighter', name: 'Rowan', presetId: 'fighter' },
  { id: 'lab-rogue', name: 'Pip', presetId: 'rogue' },
  { id: 'lab-cleric', name: 'Mira', presetId: 'cleric' },
];

// Render-only lobby data. No bearer session, progression or action catalog
// exists until the player actually starts the preview or a saved game.
export function reedwakePreview(members, selectedId) {
  const { rows, exit, camp, spawn, npcs, interactables, location, contentRevision } = REEDWAKE;
  const party = members?.length ? members.slice(0, spawn.length) : SOLO_MEMBERS;
  const actors = party.map(({ id, name, presetId }, index) => {
    const classId = ['fighter', 'rogue', 'cleric'].includes(presetId) ? presetId : SOLO_MEMBERS[index % 3].presetId;
    const hp = { fighter: 12, rogue: 10, cleric: 9 }[classId];
    return { id, memberId: id, name, kind: 'player', classId, position: spawn[index],
      level: 1, hp, maxHp: hp, conditions: [], effects: [], dead: false, downed: false };
  });
  const { id, title, level } = CAMPAIGN_SUMMARY.episodes[0];
  return structuredClone({
    contentRevision, phase: 'exploration', episode: { index: 0, id, title, level, place: location },
    map: { rows, width: rows[0].length, height: rows.length, camp, exit },
    actors, me: actors.find(actor => actor.id === selectedId) || actors[0], npcs, interactables,
    objectives: [], decisions: {}, supplies: {}, chronicle: [], turn: null, reaction: null,
  });
}
