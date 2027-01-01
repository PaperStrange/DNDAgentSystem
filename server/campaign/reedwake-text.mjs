import { CAMPAIGN_SUMMARY } from '../../public/shared/campaign-content.mjs';

const L = (en, zh) => ({ en, 'zh-CN': zh });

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
  if (chapter.id === CAMPAIGN_SUMMARY.episodes[0].id) {
    if (decisions['road-charter'] === 'share') return L(
      'You left a common jar of oil at Reedwake. The next traveler can light a lantern even after the keeper has gone to bed.',
      '你们在苇醒渡口留了一罐公用灯油。即使守灯人已经睡下，下一位旅人也能自己点亮灯笼。');
    if (decisions['road-charter'] === 'steward') return L(
      'You put the reserve oil in the keepers’ care. Oru takes the first watch and will pass the jar on at dawn.',
      '你们把备用灯油托付给了轮值的守灯人。奥鲁守头一班，天明便把油罐交到下一位手中。');
  }
  return chapter.chronicle.summary;
}
