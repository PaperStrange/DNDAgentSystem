// 房间管理：大厅/准备/游戏中/结算 状态机 + 消息分发
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { dataRoot } from '../paths.mjs'; // S3-1：打包后日志写入可写目录
import { roomCode, uid } from '../util.mjs';
import { Game } from './game.mjs';
import { Director } from '../dm/director.mjs';
import { DUNGEONS, MONSTERS } from './dungeon.mjs';
import { PERSONAS, personaSummary, personaById } from '../dm/personas.mjs';
import { buildSheet } from './charsheet.mjs';
import { flexEqual, statsEqual } from '../../public/shared/chargen-points.mjs'; // R1-28：已创建角色不可改种族加点/属性
import { authorize, settle, getById } from '../characters.mjs'; // R1-33 Part 2：服务端角色权威（唯一判定点）+ 结算写回
import { chat, llmAvailable } from '../llm.mjs';

export const MAX_PLAYERS = 5;

// R1-28：**已创建角色除「外观（colors/look）」外一律不可改**的字段清单（服务端唯一真源）。
// eq = 字段级等价比较（标量用 ===，对象用等价函数）。范围沿革见 setSheet 注释。
const LOCKED_FIELDS = [
  { key: 'race', label: '种族', eq: (a, b) => a === b },
  { key: 'class', label: '职业', eq: (a, b) => a === b },
  { key: 'level', label: '等级', eq: (a, b) => a === b },
  { key: 'xp', label: '经验', eq: (a, b) => a === b },
  { key: 'name', label: '名字', eq: (a, b) => a === b },
  { key: 'background', label: '背景', eq: (a, b) => a === b },
  { key: 'base', label: '属性', eq: statsEqual },
  { key: 'flex', label: '种族加点（自由加点）', eq: flexEqual },
];

// R1-27：全员确认门的兜底超时（毫秒）。超时未全员确认 → 退回 prepare（绝不自动开局）。
export const CONFIRM_TIMEOUT_MS = 180e3;

// R-12：离线背景故事模板（每条≥150字、风格各异，供随机生成）
export const BG_TEMPLATES = [
  (race, cls) => '凡达林的酒馆里流传着这样一则轶闻：一位' + race + '出身的' + cls + '，曾在某个雨夜独自击退了三名闹事的醉汉，只因他们踢翻了他的酒杯。有人说他流浪至此是为了躲避旧日的债，有人说他在寻找一件失传的宝物。无论真假，每当炉火噼啪作响，人们总会压低声音，把这件事讲给新来的旅人听，仿佛他早已是这座小镇命运的一部分。如今，故事仍在继续。',
  (race, cls) => '占卜师在烛光下翻开了泛黄的纸牌，指着其中一张说道："你将踏上一条布满箭矢与阴影的路，最终站在黑蜘蛛的王座之前。"这位' + race + '起初只当是疯话，直到连日梦见同一座洞穴与同一双眼睛。于是他收拾行囊、告别故土，把占卜的残片缝进行囊的衬里，循着命运的丝线一路向西，走向那座名为凡达林的镇子。据说，那副泛黄的牌从未出过错。',
  (race, cls) => '他曾经是商队护卫队的一员，在那场哥布林伏击中失去了所有的同伴，只有身为' + race + '的' + cls + '活了下来。从那以后，他不再相信任何没有刀鞘的承诺，并在残破的马车旁立下誓言：再也不会让任何同行者倒在自己前面。如今他背着修补过无数次的行囊，重新走上通往凡达林的道路，只为完成一桩早已无人记得的委托，和一场迟来的告别。此志不移。',
  (race, cls) => '拨动三弦，且听我唱一段' + race + '的故事：这位' + cls + '生来不合群，白日里磨剑擦弓，黑夜里对着篝火和自己的影子说话。镇上的孩子笑他是疯子，直到野狼夜袭羊圈的那一晚，他独自提着火把走进黑暗，天亮时拖回三张狼皮。从此再无人敢嘲笑他。如今他哼着自编的小调出了镇子，说要到凡达林去，看看那里是不是真有比狼更坏的东西。歌还没唱完。',
  (race, cls) => '有位朝圣者曾在十字路口遇见过一位' + race + '。那人自称' + cls + '，却对神殿的规矩一知半解，只反复擦拭一枚磨得发亮的护符。他说自己并非朝圣，而是要去凡达林寻找一个失踪多年的旧友。临别时他托朝圣者，若是听到北边洞穴里传来狼嚎，就替他点一盏灯。没人明白那是什么意思，但多年以后想起那双眼睛，人们总觉得有些故事，从一开始就注定与黑夜为伴。',
  (race, cls) => '有人在一本旧账册里见过这样一封信："母亲，他如今成了一名' + cls + '。别担心，' + race + '的血液让他比看上去更结实。他在路上听说凡达林的矿洞出了事，冈德伦兄弟的马车在岔路口被掀翻。也许他只是个外乡人，可总得有人去看看。等春天，等他把洞里的黑蜘蛛揪出来，就回家看您。"信纸的边角已经发黄，落款处没有名字，只有一枚沾着尘土的指印。而旅程才刚刚开始。',
];

export class Rooms {
  constructor() {
    this.rooms = new Map(); // code -> room
  }
  roomList() {
    return [...this.rooms.values()].map(r => ({
      code: r.code, hostName: r.hostName, dungeonId: r.dungeonId, dungeonName: r.dungeonName,
      persona: r.personaId, personaName: r.personaName, phase: r.phase, members: r.members.length, max: MAX_PLAYERS,
    }));
  }
  createRoom(host, { dungeonId, personaId, mode }) {
    const dungeon = DUNGEONS.find(d => d.id === dungeonId);
    const persona = personaById(personaId);
    if (!dungeon || !persona) return { err: '副本或DM人设无效' };
    let code = roomCode();
    while (this.rooms.has(code)) code = roomCode();
    const room = {
      code, hostId: host.pid, hostName: host.name, dungeonId, dungeonName: dungeon.name,
      personaId: persona.id, personaName: persona.name, phase: 'prepare',
      mode: mode === 'auto' ? 'auto' : 'manual', // Manual play is the default; autoplay is explicit.
      members: [host.pid], sheets: new Map(), ready: new Set(),
      // R1-33 Part 2：本房间内「pid → 服务端角色 characterId」绑定。
      // 生命周期与 room.sheets 一致（跨局保留，见 _resetToPrepare 注释），玩家离房/被踢时删除。
      charIds: new Map(),
      // R1-27：全员确认门 —— 记录「已确认隐藏目标」的成员（与 ready 并列，房间级）。
      // 冒险在全员确认前不真正开始（beginPlay 被推迟，见 startGame/_beginPlay）。
      confirmed: new Set(), confirmTimer: null,
      game: null, director: null, createdAt: Date.now(),
      lastTouched: Date.now(),
      // R1-21：冒险结束后的去向按「玩家」维度记录（pid -> 'stay' | 'return'），
      // 与 room.phase 的房间级状态机解耦——某人的选择不再联动他人。
      afterEnd: new Map(),
    };
    this.rooms.set(code, room);
    return { room };
  }
  joinRoom(code, player) {
    const room = this.rooms.get(code);
    if (!room) return { err: '房间不存在或已解散，请确认房间码' };
    if (room.phase !== 'prepare') return { err: '游戏已开始，无法加入（掉线可重连）' };
    if (room.members.length >= MAX_PLAYERS) return { err: '房间已满（最多5名玩家）' };
    if (!room.members.includes(player.pid)) room.members.push(player.pid);
    room.ready.delete(player.pid);
    room.lastTouched = Date.now();
    return { room };
  }
  // R1-31：成员移除的**单一真源**——「离开」与「被踢」共用，消除「两处清理逻辑各写一遍」的根因。
  // 旧缺陷（本卡）：kickRoom 漏清被踢者 roomCode（靠 index.mjs 兜底）；且其 removePlayer 阶段集
  // 仅 playing|confirm，导致 ended 阶段被踢者残留于 game.players（与 members 不一致）。
  // 语义逐条保留：
  //   · R1-27：从 confirmed 确认集合移除；
  //   · R1-21：从 afterEnd 结算去向移除；
  //   · 局内移除 game.players——**阶段集统一为 4 阶段**（playing|intro|confirm|ended）；
  //   · 清 player.roomCode——统一在本函数内完成（不再依赖任何调用方）。
  _removeMember(room, pid, { byKick = false, player = null } = {}) {
    room.members = room.members.filter(p => p !== pid);
    room.ready.delete(pid);
    room.charIds?.delete(pid);   // R1-33 Part 2：解除该玩家与角色的绑定（解冲突：从 leaveRoom/kickRoom 的内联块下沉至此，避免被 R1-31 的抽取覆盖）
    room.confirmed?.delete(pid); // R1-27：从确认集合移除
    room.afterEnd?.delete(pid);  // R1-21：从结算去向移除
    if (room.game && (room.phase === 'playing' || room.phase === 'intro' || room.phase === 'confirm' || room.phase === 'ended')) room.game.removePlayer(pid, byKick);
    if (player) player.roomCode = null; // R1-31：清除被移除者的房间归属（服务端权威）
  }
  leaveRoom(player) {
    const room = this.roomOf(player);
    if (!room) { player.roomCode = null; return { left: true }; }
    const wasHost = room.hostId === player.pid;
    this._removeMember(room, player.pid, { byKick: false, player });
    if (room.members.length === 0) { this._close(room); return { left: true }; }
    if (wasHost) {
      room.hostId = room.members[0];
      const p = this._playerName(room.hostId);
      room.hostName = p;
    }
    // R1-21：若结算阶段因有人离开而凑齐「全员已回房」，则重置房间（不产生永久卡住的房间）
    if (room.phase === 'ended' && this._allReturned(room)) this._resetToPrepare(room);
    else if (room.phase === 'prepare') this._checkAutoStart(room);
    else if (room.phase === 'confirm') this._checkConfirmComplete(room); // R1-27：离开者移出后重算确认门
    return { left: true, room };
  }
  kickRoom(host, targetPid) {
    const room = this.roomOf(host);
    if (!room || room.hostId !== host.pid) return { err: '只有房主可以踢人' };
    if (!room.members.includes(targetPid)) return { err: '该玩家已不在房间中' };
    if (targetPid === host.pid) return { err: '不能踢自己' };
    // R1-31：被踢者仅以 pid 传入 ⇒ 经注册表取回其 player 对象，供 _removeMember 清 roomCode
    const victim = this._registryGetPlayer?.(targetPid) || null;
    this._removeMember(room, targetPid, { byKick: true, player: victim });
    if (room.members.length === 0) { this._close(room); return { kicked: true, victimPid: targetPid }; }
    if (room.phase === 'ended' && this._allReturned(room)) this._resetToPrepare(room);
    else if (room.phase === 'prepare') this._checkAutoStart(room);
    else if (room.phase === 'confirm') this._checkConfirmComplete(room); // R1-27：被踢者移出后重算确认门
    return { kicked: true, room, victimPid: targetPid };
  }
  setSheet(player, rawSheet, characterId) {
    const room = this.roomOf(player);
    if (!room || room.phase !== 'prepare') return { err: '游戏已开始，不能修改车卡' };

    // R1-33 Part 2：**「已创建」的唯一权威判定点**。
    // 账号可用时，一律走服务端权威库（characters.authorize）—— 跨会话/跨房间/退房重进均成立，
    // 且不接受客户端标志位（前端标志可被直接发协议消息绕过）。
    // 无账号（离线/未登录/测试夹具）时，回退到 R1-28 的**会话级** LOCKED_FIELDS（行为逐字不变）。
    // 两条路径互斥，绝不同时生效 ⇒ 不会出现两套「已创建」口径（R1-24 研究 §5 的要求）。
    const account = this._getAccount ? this._getAccount(player.pid) : null;
    if (account) {
      // 绑定的 characterId：优先客户端显式带出；否则用本房间已记住的绑定（客户端漏带也不会被绕过）
      const cid = characterId ? String(characterId) : ((room.charIds && room.charIds.get(player.pid)) || null);
      const auth = authorize(account, cid, rawSheet);
      if (auth.err) return { err: auth.err };
      // 落 room.sheets 的必须是**服务端权威归一化后**的车卡（authorize.raw），而非客户端原值 ——
      // 这样即便客户端塞了 level/xp，房间内实际采用的也是权威值（覆盖语义的落地）。
      let sheet;
      try { sheet = buildSheet(auth.raw); }
      catch (e) { return { err: (e && e.message) ? e.message : '车卡数据非法，请检查属性与种族职业' }; }
      room.sheets.set(player.pid, sheet);
      (room.charIds || (room.charIds = new Map())).set(player.pid, auth.characterId);
      room.ready.delete(player.pid);
      room.lastTouched = Date.now();
      // 可观测：level/xp 被服务端覆盖时随响应回传（配合 characters.mjs 的日志），绝不静默
      return { room, characterId: auth.characterId, overridden: auth.overridden || [] };
    }

    // —— 回退：会话级锁（R1-28，行为逐字不变；无账号 / 离线 / 测试夹具）——
    // R1-22：非法车卡必须「被拒绝**且有反馈**」。buildSheet 对非法输入会抛出，
    // 原先抛出后没有任何回执（客户端只看到卡住）⇒ 这里改为把原因作为 err 回传。
    let sheet;
    try { sheet = buildSheet(rawSheet); }
    catch (e) { return { err: (e && e.message) ? e.message : '车卡数据非法，请检查属性与种族职业' }; }
    // R1-28：**已创建角色除「外观（colors/look）」外一律不可改**。
    // 「已创建」的判定取自**服务端真源**——本房间是否已提交过该玩家的车卡（room.sheets），
    // 不接受客户端标志位（前端标志位可被直接发协议消息绕过）。
    // 范围沿革：
    //   ① R1-28 初版：只锁「种族加点 flex」；
    //   ② 用户裁定补充：追加「种族身份 race」；
    //   ③ 用户 2026-09-20 依审计报告（docs/pm/reports/已创建角色可改字段审计-20260920.md）
    //      再裁定「除了外观全锁」⇒ 追加 class/level/xp/base(stats)/name/background。
    //   colors/look 属**纯外观、不影响数值**，**保持可改**。
    const prev = room.sheets.get(player.pid);
    if (prev) {
      for (const f of LOCKED_FIELDS) {
        if (!f.eq(prev[f.key], sheet[f.key])) {
          return { err: '该角色已创建，不能修改「' + f.label + '」。如需调整请在首次保存前设置。' };
        }
      }
    }
    room.sheets.set(player.pid, sheet);
    room.ready.delete(player.pid);
    room.lastTouched = Date.now();
    return { room };
  }
  setReady(player, ready) {
    const room = this.roomOf(player);
    if (!room || room.phase !== 'prepare') return { err: '当前阶段不能准备' };
    if (ready && !room.sheets.has(player.pid)) return { err: '请先完成车卡' };
    if (ready) {
      const admission = this._checkAdmission(room, [player.pid]);
      if (admission) return admission;
    }
    if (ready) room.ready.add(player.pid); else room.ready.delete(player.pid);
    if (ready) {
      const admission = this._checkAutoStart(room);
      if (admission) return admission;
    }
    return { room };
  }
  // A room may retain a cached sheet after an adventure, or another room may
  // settle the same character while this room waits. Recheck the durable record
  // at readiness AND start; trusting the earlier charsheet request revives it.
  _checkAdmission(room, pids = room.members) {
    for (const pid of pids) {
      let err = null;
      if (!room.sheets.has(pid)) err = '请先完成车卡';
      const characterId = room.charIds?.get(pid);
      if (characterId) {
        const record = getById(characterId);
        const account = this._getAccount?.(pid);
        if (!record || (this._getAccount && record.accountId !== account)) err = '角色不存在或不属于当前账号';
        else if (record.status === 'dead') err = '该角色已阵亡，不能再次出战；请选择另一名角色';
      }
      if (err) {
        room.ready.delete(pid);
        return { err };
      }
    }
    return null;
  }
  _checkAutoStart(room) {
    if (room.phase !== 'prepare') return;
    // B-10：单人不再自动开局——需玩家确认后显式发送 room:start（或等队友加入全员就绪）
    if (room.members.length >= 2 && room.members.every(p => room.ready.has(p))) {
      const admission = this._checkAdmission(room);
      if (admission) return admission;
      this.startGame(room);
    }
  }
  async startGame(room) {
    if (room.phase !== 'prepare') return;
    const admission = this._checkAdmission(room);
    if (admission) return admission;
    room.phase = 'intro';
    room.adventureId = randomUUID();
    room.confirmed?.clear(); // R1-27：新一局确认门从零开始
    room.director = new Director({ personaId: room.personaId, dungeon: DUNGEONS.find(d => d.id === room.dungeonId) });
    const sheets = new Map([...room.members].map(pid => [pid, room.sheets.get(pid)]));
    room.game = new Game({ room: { code: room.code, dungeonId: room.dungeonId, hostId: room.hostId, mode: room.mode }, sheets, personaId: room.personaId, director: room.director, onChange: () => this._broadcastRoom(room), isPlayerOnline: (pid) => this._isOnline ? this._isOnline(pid) : true });
    const g = room.game;
    this._bindGameEnd(room);
    this.bindGameRuntime?.(room);
    // F-22/F-34：AI DM难度调校在后台并行执行，绝不阻塞开局——
    // 离线公式在prepareTuning内同步兜底立即生效，LLM精调与NPC对话变体就绪后热应用
    g.prepareTuning().catch(e => console.error('[room] 难度调校失败，使用离线公式', e?.message));
    // 开场：旁白+隐藏目标（LLM可能耗时）。
    // R1-27：生成完毕后进入「全员确认门」（room.phase='confirm'）——**不再直接 beginPlay**，
    // 冒险真正开始（首个回合/怪物游荡）推迟到全员确认（见 _beginPlay）。生成失败亦进门。
    room.director.intro(room.game).then(() => {
      if (this.rooms.get(room.code) === room && room.game === g && !g.closed) this._enterConfirm(room);
    }).catch(e => {
      console.error('[room] 开场失败', e);
      if (this.rooms.get(room.code) === room && room.game === g && !g.closed) this._enterConfirm(room);
    });
  }
  _bindGameEnd(room) {
    const g = room.game;
    const origEnd = g._endGame.bind(g);
    g._endGame = (kind, reason) => {
      const alreadyEnded = room.phase === 'ended';
      if (alreadyEnded || g.state !== 'playing') return;
      origEnd(kind, reason);
      room.phase = 'ended';
      room.ready.clear();      // R1-21：本局就绪标记作废，下一局重新准备
      room.confirmed?.clear();  // R1-27：确认门作废，下一局重新确认
      room.afterEnd.clear();   // R1-21：结算去向清零，每位玩家重新决定
      this._clearConfirmTimer(room);
      // R1-33 Part 2（RD-073 硬约束）：冒险结束由**服务端**结算成长，只结算一次。
      if (!alreadyEnded) this._settleGrowth(room);
      this.touch(room);
      this._writeLogFile(room);
    }; // R-23: 冒险结束时在房主本地落盘完整日志
  }
  // R1-33 Part 2（RD-007 / RD-073）：冒险结束 → 服务端权威结算成长。
  //  level/xp 取自服务端 room.game.players 的 p.level / p.xp（注意：_levelUp 只改 p.level，
  //  **不改 p.sheet.level** —— 绝不能拿客户端经 room:charsheet 送来的 level/xp 当成长）。
  //  双写（缺一不可）：①账号权威库（settle）②room.sheets.get(pid)（同房间下一局立即继承）。
  //  边界（已接受）：冒险中离场者已从 game.players 删除 ⇒ 不结算；无 characterId（未登录/访客）⇒ 跳过。
  _settleGrowth(room) {
    const g = room.game;
    if (!g || !g.players) return;
    for (const pid of room.members) {
      const characterId = room.charIds ? room.charIds.get(pid) : null;
      if (!characterId) continue;                 // 无绑定角色 ⇒ 跳过 settle
      const p = g.players.get(pid);
      if (!p) continue;                           // 冒险中离场者 ⇒ 不结算
      const res = settle(characterId, { level: p.level, xp: p.xp, dead: !!p.dead, adventureId: room.adventureId });
      if (res && res.err) throw new Error('Character settlement failed: ' + res.err);
      // 双写②：以权威库为准回写 room.sheets（保证「同房间下一局立即继承」与权威库一致）
      const rec = getById(characterId);
      const sheet = room.sheets.get(pid);
      if (rec && sheet) {
        sheet.level = rec.locked.level;
        sheet.xp = rec.locked.xp;
      }
    }
  }
  // R1-27：进入「全员确认门」。game.state 仍为 'intro'（无回合/无游荡），turn=null ⇒ 看门狗无从装配。
  _enterConfirm(room) {
    if (this.rooms.get(room.code) !== room || room.phase !== 'intro') return;
    room.phase = 'confirm';
    this._armConfirmTimer(room);
    this.touch(room);
    this._broadcastRoom(room);
  }
  // R1-27：确认门兜底出口——超时未全员确认则退回 prepare（**绝不自动开局**），避免房间永久卡在确认态。
  // 主要出口仍是「房主踢人」（已有）+「成员离开」（已有）+「离线>60s 自动移出」（index.mjs）。
  _armConfirmTimer(room) {
    this._clearConfirmTimer(room);
    const expire = () => {
      if (this.rooms.get(room.code) !== room) return; // 房间已关闭
      if (room.phase !== 'confirm') return;           // 已离开确认阶段
      room.phase = 'prepare';
      this._disposeGame(room);
      room.game = null; room.director = null;
      room.ready.clear();
      room.confirmed?.clear();
      room.afterEnd.clear();
      room.confirmTimer = null;
      this.touch(room);
      console.log('[room] 确认门超时，退回准备阶段：', room.code);
      this._broadcastRoom(room);
    };
    room.confirmTimer = setTimeout(() => {
      if (this.runMutation) this.runMutation(expire); else expire();
    }, CONFIRM_TIMEOUT_MS);
  }
  _clearConfirmTimer(room) {
    if (room.confirmTimer) { clearTimeout(room.confirmTimer); room.confirmTimer = null; }
  }
  // R1-27：成员点击「确认隐藏目标」
  confirmStart(player) {
    const room = this.roomOf(player);
    if (!room || room.phase !== 'confirm') return { err: '当前不在确认阶段' };
    if (!room.members.includes(player.pid)) return { err: '你不在本房间' };
    room.confirmed?.add(player.pid); // Set ⇒ 重复点击幂等
    this.touch(room);
    this._checkConfirmComplete(room);
    return { room };
  }
  _checkConfirmComplete(room) {
    if (room.phase !== 'confirm') return;
    if (room.members.length > 0 && room.members.every(pid => room.confirmed?.has(pid))) this._beginPlay(room);
  }
  // R1-27：全员确认后，冒险才真正开始（首个回合、怪物游荡在此刻才启动）。
  _beginPlay(room) {
    if (room.phase !== 'confirm') return;
    this._clearConfirmTimer(room);
    room.phase = 'playing';
    room.game?.beginPlay(); // state='playing' + _startWander + _startFirstTurn
    this.touch(room);
    this._broadcastRoom(room);
  }
  // R1-21：冒险结束后的去向按「玩家」维度处理——某人点「回到房间」只改变他自己的视图，
  // 不再把 room.phase 直接翻成 prepare 而联动所有人（原缺陷）。
  returnToRoom(player) {
    const room = this.roomOf(player);
    if (!room || room.phase !== 'ended') return { err: '冒险结束前不能返回房间' };
    room.afterEnd.set(player.pid, 'return');
    this.touch(room);
    // 全员都选择「回到房间」⇒ 房间整体重置，进入下一局准备阶段（game/director 释放）
    if (this._allReturned(room)) this._resetToPrepare(room);
    return { room };
  }
  // R1-21：显式「留在结算界面」（默认即留在结算界面；此消息用于记录玩家的明确选择）
  stayAfterEnd(player) {
    const room = this.roomOf(player);
    if (!room || room.phase !== 'ended') return { err: '当前不在结算阶段' };
    room.afterEnd.set(player.pid, 'stay');
    this.touch(room);
    return { room, stayed: true };
  }
  _allReturned(room) {
    return room.members.length > 0 && room.members.every(pid => room.afterEnd.get(pid) === 'return');
  }
  // R1-21：全员已回到房间后，才真正重置房间（释放本局 game/director，清空去向标记）
  _disposeGame(room) {
    if (!room.game) return;
    room.game.closed = true;
    for (const timer of room.game.timers || []) clearTimeout(timer);
    room.game._stopWander?.();
  }
  _resetToPrepare(room) {
    this._disposeGame(room);
    // Keep surviving characters for continuation, but release deceased slots so
    // their players can create replacements without reviving a cached sheet.
    for (const pid of room.members) {
      if (room.game?.players?.get(pid)?.dead) {
        room.sheets.delete(pid);
        room.charIds?.delete(pid);
      }
    }
    room.phase = 'prepare';
    room.game = null; room.director = null;
    room.ready.clear();
    room.confirmed?.clear(); // R1-27：确认门作废，下一局重新确认
    room.afterEnd.clear();
    this._clearConfirmTimer(room);
    this.touch(room);
  }
  roomOf(player) {
    return this.rooms.get(player.roomCode) || null;
  }
  _playerName(pid) { return this._registryName?.(pid) || '房主'; }
  _close(room) {
    if (room.game) { room.game.closed = true; for (const t of room.game.timers) clearTimeout(t); room.game._stopWander?.(); } // F-31：房间关闭停止游荡计时器
    this._clearConfirmTimer(room); // R1-27：停止确认门计时器
    this.rooms.delete(room.code);
  }
  touch(room) { room.lastTouched = Date.now(); }
  // 周期清理空房间/僵尸房间
  sweep() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      // Saved adventures do not expire while their players are away.
      if (room.members.length === 0 || (room.phase === 'prepare' && !room.game && now - room.lastTouched > 6 * 3600e3 && !room.members.some(pid => this._isOnline?.(pid)))) this._close(room);
    }
  }

  // ---------- 消息分发（由index.mjs调用） ----------
  async dispatch(player, msg) {
    const t = msg.t;
    if (t.startsWith('lobby:')) return this._lobby(player, msg);
    if (t.startsWith('room:')) return this._roomMsg(player, msg);
    if (t.startsWith('game:')) return this._gameMsg(player, msg);
    return { err: '未知消息' };
  }
  _lobby(player, msg) {
    // 账户系统：建房/加入必须先登录
    if (!player.account) return { err: '请先登录账号后再创建或加入房间（点击右上角「登录 / 注册」）' };
    if (player.roomCode && this.roomOf(player)) return { err: '请先离开当前房间' };
    if (msg.t === 'lobby:create') return this.createRoom(player, { dungeonId: msg.dungeonId, personaId: msg.personaId, mode: msg.mode });
    if (msg.t === 'lobby:join') {
      const r = this.joinRoom(msg.code, player);
      return r;
    }
    return { err: '无法识别的请求，请刷新页面后重试' };
  }
  _roomMsg(player, msg) {
    if (msg.t === 'room:leave') return this.leaveRoom(player);
    if (msg.t === 'room:kick') return this.kickRoom(player, msg.targetPid);
    if (msg.t === 'room:charsheet') return this.setSheet(player, msg.sheet, msg.characterId); // R1-33 Part 2：带出 characterId 走服务端权威
    if (msg.t === 'room:ready') return this.setReady(player, !!msg.ready);
    // R-14：车卡阶段房主可随时切换自动/手动战斗模式
    if (msg.t === 'room:mode') {
      const room = this.roomOf(player);
      if (!room || room.phase !== 'prepare') return { err: '现在不能修改战斗模式' };
      if (room.hostId !== player.pid) return { err: '只有房主可以修改战斗模式' };
      room.mode = msg.mode === 'auto' ? 'auto' : 'manual';
      return { room };
    }
    if (msg.t === 'room:start') {
      const room = this.roomOf(player);
      if (!room) return { err: '不在房间中' };
      if (room.phase !== 'prepare') return { err: '当前无法开始游戏' };
      // R1-21：开局判定仍严格为「全员就绪」（条件未改）；仅把提示改为指名「还差谁未就绪」
      const notReady = room.members.filter(p => !room.ready.has(p)).map(p => this._registryName?.(p) || p);
      if (notReady.length) return { err: '还有玩家未准备：' + notReady.join('、') };
      const admission = this._checkAdmission(room);
      if (admission) return admission;
      this.startGame(room);
      return { room };
    }
    // R1-27：全员确认门 —— 成员确认自己的隐藏目标（幂等）
    if (msg.t === 'room:confirm') return this.confirmStart(player);
    if (msg.t === 'room:return') return this.returnToRoom(player);
    if (msg.t === 'room:stay') return this.stayAfterEnd(player);
    if (msg.t === 'room:bg-random') return this.randomBackground(player, msg);
    return { err: '未知消息' };
  }
  // R-2/R-12: 由LLM为角色随机生成背景故事（≥150字、随机独特风格；离线模板降级）
  async randomBackground(player, msg) {
    const { RACES, CLASSES } = await import('../../public/shared/char-defs.mjs');
    const race = RACES.find(r => r.id === msg.raceId);
    const cls = CLASSES.find(c => c.id === msg.classId);
    if (!race || !cls) return { err: '生成参数无效，请重新选择种族与职业后再试' };
    const styles = ['酒馆轶闻', '宿命预言', '老兵回忆', '街头艺人唱词', '朝圣者见闻', '旧日信笺'];
    const style = styles[Math.floor(Math.random() * styles.length)];
    if (llmAvailable()) {
      try {
        const res = await chat([
          { role: 'system', content: '你是龙与地下城的DM，擅长为冒险者撰写背景故事。请以「' + style + '」的口吻写一段背景故事：150~220字，简体中文，不分段，风格独特、有画面感；不出现角色名字；必须使用第三人称（他/她/其）叙述，禁止第一人称和第二人称。' },
          { role: 'user', content: '种族：' + race.name + '；职业：' + cls.name + '。请直接输出故事正文。' },
        ], { temperature: 1.1, timeoutMs: 25000 });
        const text = res?.text?.trim();
        if (text && text.replace(/\s/g, '').length >= 145) return { ok: true, text: text.slice(0, 400) }; // 不足145字则降级到≥150字模板
      } catch (e) { /* 降级 */ }
    }
    const tpl = BG_TEMPLATES;
    return { ok: true, text: tpl[Math.floor(Math.random() * tpl.length)](race.name, cls.name) };
  }
  async _gameMsg(player, msg) {
    const room = this.roomOf(player);
    if (!room || !room.game) return { err: '没有进行中的游戏，请返回大厅重新开始' };
    const g = room.game;
    const t = msg.t;
    if (t === 'game:move') return g.actMove(player.pid, { x: msg.x, y: msg.y });
    if (t === 'game:attack') return g.actAttack(player.pid, { targetEid: msg.targetEid });
    if (t === 'game:cast') return g.actCast(player.pid, { spellId: msg.spellId, targetEid: msg.targetEid, x: msg.x, y: msg.y });
    if (t === 'game:item') return g.actUseItem(player.pid, { itemId: msg.itemId, targetEid: msg.targetEid, x: msg.x, y: msg.y });
    if (t === 'game:dash') return g.actDash(player.pid);
    if (t === 'game:hide') return g.actHide(player.pid);
    if (t === 'game:search') return g.actSearch(player.pid);
    if (t === 'game:rest') return g.actShortRest(player.pid);
    if (t === 'game:interact') return g.actInteract(player.pid, { targetEid: msg.targetEid, tx: msg.tx, ty: msg.ty });
    if (t === 'game:dialogue') return g.actDialogueOption(player.pid, { optionId: msg.optionId });
    if (t === 'game:claim') return g.actClaim(player.pid);
    if (t === 'game:say') return g.actSay(player.pid, msg.text);
    if (t === 'game:endturn') return g.actEndTurn(player.pid);
    // R1-20：玩家级自动/手动开关（游戏内「🤖 自动」按钮上报，on=true 表示自动）
    if (t === 'game:autoplay') return g.setAutoplay(player.pid, !!msg.on);
    // F-30：BOSS遭遇表决（同意开战/逃跑）与营地行动（恢复/购买/回到冒险）
    if (t === 'game:boss-vote') return g.bossVote(player.pid, msg.vote);
    if (t === 'game:camp-rest') return g.campRest(player.pid);
    if (t === 'game:camp-buy') return g.campBuy(player.pid, { itemId: msg.itemId });
    if (t === 'game:camp-leave') return g.campLeave(player.pid);
    // R-15：速度/暂停仅房主可操作（服务器端强制）
    if (t === 'game:speed') { if (room.hostId !== player.pid) return { err: '只有房主可以调整战斗速度' }; g.speed = Math.min(4, Math.max(0.5, Number(msg.speed) || 1)); return { ok: true }; }
    if (t === 'game:pause') { if (room.hostId !== player.pid) return { err: '只有房主可以暂停' }; g.paused = !!msg.paused; return { ok: true }; }
    if (t === 'game:eval') return g.evaluate(player.pid);
    if (t === 'game:log-export') return this.exportLog(player);
    if (t === 'game:leave') return this.leaveRoom(player);
    return { err: '无法识别的请求，请刷新页面后重试' };
  }

  // R-23: 冒险结束把完整日志写到房主本地 data/logs/（含私密条目标注），便于报错自查
  // S3-1：打包（Electron/原生壳）时写到 DND_DATA_DIR 指定的可写目录
  _writeLogFile(room) {
    try {
      const g = room.game;
      if (!g) return;
      const dir = join(dataRoot, 'logs');
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      const file = join(dir, room.code + '-' + ts + '.log');
      const lines = [];
      lines.push('冒险完整日志 房间=' + room.code + ' 副本=' + room.dungeonName + ' DM=' + room.personaName + ' 结局=' + (g.win?.kind || '?') + ' ' + (g.win?.reason || ''));
      lines.push('生成时间=' + new Date().toLocaleString('zh-CN') + ' 成员=' + room.members.map(pid => g.players.get(pid)?.name || pid).join('、'));
      for (const l of g.log) {
        lines.push('[' + new Date(l.ts).toLocaleTimeString('zh-CN') + '] [' + (l.kind || '?') + ']' + (l.private ? ' [私密@' + l.private + ']' : '') + ' ' + l.text);
      }
      writeFileSync(file, lines.join('\n'), 'utf8');
      console.log('[logs] 冒险日志已落盘:', file);
    } catch (e) { console.error('[logs] 落盘失败', e?.message || e); }
  }
  // R-23: 房主可导出完整日志（含私密条目）用于自查
  exportLog(player) {
    const room = this.roomOf(player);
    if (!room || !room.game) return { err: '没有进行中的游戏' };
    if (room.hostId !== player.pid) return { err: '只有房主可以导出完整日志' };
    const g = room.game;
    const lines = ['冒险完整日志 房间=' + room.code + ' 副本=' + room.dungeonName + ' DM=' + room.personaName + ' 结局=' + (g.win?.kind || '进行中')];
    for (const l of g.log) {
      lines.push('[' + new Date(l.ts).toLocaleTimeString('zh-CN') + '] [' + (l.kind || '?') + ']' + (l.private ? ' [私密@' + l.private + ']' : '') + ' ' + l.text);
    }
    const filename = '冒险日志-' + room.code + '-' + Date.now() + '.txt';
    return { ok: true, logText: lines.join('\n'), filename };
  }

  // ---------- 快照 ----------
  // R1-33 Part 2：本玩家车卡视图 —— 附上服务端角色 characterId，供客户端 pushSheet 带出
  // （已有角色 ⇒ 服务端按权威副本校验；客户端据此判「已创建」仍沿用 R1-28 的 mySheet 非空口径）。
  _mySheetFor(room, player) {
    const sheet = room.sheets.get(player.pid);
    if (!sheet) return null;
    const cid = room.charIds ? room.charIds.get(player.pid) : null;
    return cid ? { ...sheet, characterId: cid } : sheet;
  }
  snapshotFor(player) {
    // 大厅视图
    if (!player.roomCode) return { view: 'lobby', online: this._onlineCount ? this._onlineCount() : 0, rooms: this.roomList(), dungeons: DUNGEONS.map(d => ({ id: d.id, name: d.name, icon: d.icon, desc: d.desc, publicGoal: d.publicGoal.text })), personas: PERSONAS.map(personaSummary), me: { pid: player.pid, name: player.name } };
    const room = this.rooms.get(player.roomCode);
    if (!room) { player.roomCode = null; return this.snapshotFor(player); }
    // R1-31：成员资格护栏——roomCode 即使指向真实房间，也必须是成员才返回该房间视图。
    // 防「陈旧 roomCode」（某条移除路径未清）导致非成员拿到房间/局内快照。正常成员必在 members 内 ⇒ 不误伤。
    if (!this.isMember(player.pid, room)) { player.roomCode = null; return this.snapshotFor(player); }
    const members = room.members.map(pid => ({
      pid, name: this._registryName?.(pid) || pid,
      sheet: room.sheets.get(pid) || null,
      ready: room.ready.has(pid), isHost: room.hostId === pid, online: this._isOnline?.(pid) ?? true,
      confirmed: room.confirmed?.has(pid) ?? false, // R1-27：确认门进度（供界面指名"还差谁未确认"）
      isMe: pid === player.pid,
    }));
    if (room.phase === 'prepare') {
      return {
        view: 'room', phase: 'prepare',
        room: { code: room.code, hostId: room.hostId, dungeonId: room.dungeonId, dungeonName: room.dungeonName, personaId: room.personaId, personaName: room.personaName, mode: room.mode, max: MAX_PLAYERS },
        dungeon: DUNGEONS.find(d => d.id === room.dungeonId),
        persona: personaSummary(personaById(room.personaId)),
        members, me: { pid: player.pid, name: player.name },
        mySheet: this._mySheetFor(room, player),
      };
    }
    if (room.phase === 'ended') {
      const myAfterEnd = room.afterEnd.get(player.pid) || null;
      // R1-21：该玩家已选择「回到房间」——只对他本人呈现房间准备视图（等待其他玩家），不联动他人
      if (myAfterEnd === 'return') {
        return {
          view: 'room', phase: 'prepare', waiting: true,
          waitingFor: room.members.filter(pid => room.afterEnd.get(pid) !== 'return').map(pid => this._registryName?.(pid) || pid),
          room: { code: room.code, hostId: room.hostId, dungeonId: room.dungeonId, dungeonName: room.dungeonName, personaId: room.personaId, personaName: room.personaName, mode: room.mode, max: MAX_PLAYERS },
          dungeon: DUNGEONS.find(d => d.id === room.dungeonId),
          persona: personaSummary(personaById(room.personaId)),
          members, me: { pid: player.pid, name: player.name },
          mySheet: this._mySheetFor(room, player),
        };
      }
      const view = room.game ? room.game.snapshotFor(player.pid) : null;
      return { view: 'game', phase: 'ended', room: { code: room.code, hostId: room.hostId, personaName: room.personaName, dungeonName: room.dungeonName }, members, game: view, win: room.game?.win || null, myAfterEnd };
    }
    // R1-27：全员确认门（game.state 仍为 'intro'，无回合/无游荡）
    if (room.phase === 'confirm') {
      const view = room.game ? room.game.snapshotFor(player.pid) : null;
      return {
        view: 'game', phase: 'confirm',
        room: { code: room.code, hostId: room.hostId, personaName: room.personaName, dungeonName: room.dungeonName },
        members,
        game: view,
      };
    }
    // intro / playing
    const view = room.game ? room.game.snapshotFor(player.pid) : null;
    return {
      view: 'game', phase: room.phase === 'intro' ? 'intro' : (view?.state === 'ended' ? 'ended' : 'playing'),
      room: { code: room.code, hostId: room.hostId, personaName: room.personaName, dungeonName: room.dungeonName },
      members,
      game: view,
    };
  }
  // 由index.mjs注入注册表引用与广播函数
  // R1-31：新增 getPlayer(pid) —— kickRoom 仅持 pid，需取回 player 对象以清 roomCode（与 leaveRoom 共用 _removeMember）。
  // R1-33 Part 2：新增 getAccount(pid) —— rooms 取账号以调用服务端角色权威（authorize/settle）。
  // 解冲突：两卡各自新增「第 5 参」，合并为 6 参（顺序 getPlayer, getAccount；index.mjs 调用点已同步）。
  bindRegistry(getName, isOnline, broadcast, onlineCount, getPlayer, getAccount) { this._registryName = getName; this._isOnline = isOnline; this._broadcast = broadcast; this._onlineCount = onlineCount; this._registryGetPlayer = getPlayer; this._getAccount = getAccount; }
  _broadcastRoom(room) { if (this._broadcast) this._broadcast(room); }

  isMember(pid, room) { return room.members.includes(pid); }
}
