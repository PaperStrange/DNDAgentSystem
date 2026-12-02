// 游戏主界面：像素画布 + 回合交互 + 战斗 + 对话 + 结算
import { store, el, toast, saveCard } from '../app.mjs';
import { TILE, drawTile, drawSprite, spritePalette, spriteToCanvas, hash2, makeCanvas } from '../pixel.mjs';
import { createPolicy, abilityNoResource } from '../../shared/autoplay-policy.mjs';
import { markDeathByName, updateProgression } from '../roster.mjs';

let SCALE = 4;

export function mountGame(root, view) {
  const net = store.net;
  const g = { view, pending: null, floaters: [], anim: new Map(), introSeen: false, confirmSent: false, autoplay: false, modeInited: false, policy: createPolicy(), sfx: true, lastSnapSeq: 0, speed: 1, logFilter: 'all', cardSent: false, panelTab: 'log', unitFilter: null, rosterMarked: false, eventTreeOpen: null };
  let raf = null, canvas, ctx, wrap, autoTicker = null;
  let disposed = false;
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;
  const onMotionChange = (event) => { reducedMotion = event.matches; };
  motionQuery.addEventListener('change', onMotionChange);
  // ART-3-A1：测试钩子用「冻结时间」。默认 null = 实时（**不改产品行为**）；仅当探针显式调用
  // __e2e.setFixedTime(ms) 时才生效——用于「同 seed + 冻结时间 + 收敛 ⇒ 逐像素一致」取证。
  let fixedTime = null;

  // ---------- DOM ----------
  const screen = el('div', 'screen-game');
  const top = el('div', 'game-top');
  const gtChapter = el('div', 'gt-chapter');
  const gtObj = el('div', 'gt-obj');
  const gtTurn = el('div', 'gt-turn');
  const modeBadge = el('div', 'badge', '🤖 自动战斗');
  modeBadge.title = '房主创建房间时设定的战斗模式';
  // 速度选择器（R-5）
  const speedSel = el('select', 'btn small');
  speedSel.style.cssText = 'padding:3px 6px;';
  for (const s of [0.5, 1, 2, 4]) {
    const o = document.createElement('option');
    o.value = String(s); o.textContent = s + 'x';
    speedSel.appendChild(o);
  }
  speedSel.value = '1';
  speedSel.onchange = () => {
    g.speed = Number(speedSel.value);
    net.send('game:speed', { speed: g.speed });
    g.policy.setThrottle(Math.round(200 / g.speed));
    restartTicker();
  };
  // 暂停按钮（R-5）+ R-15：仅房主可操作，空格键同效
  const pauseBtn = el('button', 'btn small', '⏸ 暂停');
  pauseBtn.title = '暂停自动战斗（怪物停止行动，可安心查看日志）';
  function togglePause() {
    g.paused = !g.paused;
    net.send('game:pause', { paused: g.paused });
    pauseBtn.textContent = g.paused ? '▶ 继续' : '⏸ 暂停';
    pauseBtn.classList.toggle('gold', g.paused);
    toast(g.paused ? '⏸ 已暂停（怪物停止行动）' : '▶ 已继续', false);
  }
  pauseBtn.onclick = () => {
    if (!isHostMe) { toast('⚖️ 只有房主可以暂停', true); return; }
    togglePause();
  };
  const leaveBtn = el('button', 'btn small danger', '退出房间');
  leaveBtn.title = '离开冒险并退出房间';
  leaveBtn.onclick = () => { if (confirm('确定离开冒险并退出房间吗？')) net.send('room:leave'); };
  const sfxBtn = el('button', 'btn small', '🔊');
  sfxBtn.title = '音效开关';
  sfxBtn.onclick = () => { g.sfx = !g.sfx; sfxBtn.textContent = g.sfx ? '🔊' : '🔇'; };
  // ART-3-A1 §6.7/§9：光照强度（完整/减弱/关闭）+ 暗角（开/关）——可访问性硬要求，一处点击可达
  // §6.6：暗角默认值分平台——桌面首访默认「开」，移动端首访默认「关」；
  //   用户一旦显式设置过（localStorage 存在 dnd_vignette）则一律以用户设置为准，不再按平台覆盖。
  const LIGHT_MODES = ['full', 'dim', 'off'];
  const LIGHT_LABEL = { full: '💡 光照·完整', dim: '💡 光照·减弱', off: '💡 光照·关闭' };
  // 移动端判定：CSS 媒体查询 (pointer: coarse) —— 直接表达「触屏为主」的输入语义，
  //   不依赖易变/可伪造的 UA 串，也不会把「窄窗口的桌面」误判为移动端（鼠标 = fine pointer）。
  const isCoarsePointer = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } })();
  let lightMode = 'full', vignetteOn = !isCoarsePointer; // 桌面首访=开，移动端首访=关
  try {
    const v = localStorage.getItem('dnd_light_mode'); if (LIGHT_MODES.includes(v)) lightMode = v;
    const vig = localStorage.getItem('dnd_vignette'); if (vig === '0') vignetteOn = false; else if (vig === '1') vignetteOn = true; // 用户显式设置优先
  } catch (e) { /* 隐私模式 */ }
  const lightBtn = el('button', 'btn small', LIGHT_LABEL[lightMode]);
  lightBtn.title = '光照强度：完整 / 减弱 / 关闭（关闭=战场全亮，策略读图更清晰）';
  lightBtn.onclick = () => {
    lightMode = LIGHT_MODES[(LIGHT_MODES.indexOf(lightMode) + 1) % LIGHT_MODES.length];
    lightBtn.textContent = LIGHT_LABEL[lightMode];
    try { localStorage.setItem('dnd_light_mode', lightMode); } catch (e) {}
  };
  const vigBtn = el('button', 'btn small', vignetteOn ? '🌑 暗角·开' : '🌑 暗角·关');
  vigBtn.title = '屏幕暗角：开 / 关';
  vigBtn.onclick = () => {
    vignetteOn = !vignetteOn;
    vigBtn.textContent = vignetteOn ? '🌑 暗角·开' : '🌑 暗角·关';
    try { localStorage.setItem('dnd_vignette', vignetteOn ? '1' : '0'); } catch (e) {}
  };
  const autoBtn = el('button', 'btn small', '🤖 自动');
  autoBtn.title = '自动游玩开关（手动模式下可随时开启）';
  // R1-20：切换自动/手动时必须上报服务端——服务端据此决定「该玩家回合是否被看门狗跳过」
  autoBtn.onclick = () => {
    g.autoplay = !g.autoplay;
    autoBtn.classList.toggle('gold', g.autoplay);
    net.send('game:autoplay', { on: g.autoplay });
  };
  // R1-20：严格回合制下的「等待」指示——让人看出在等谁行动，而不是静默卡住
  const gtWait = el('div', 'gt-wait', '');
  gtWait.style.cssText = 'font-size:12px;opacity:.92;white-space:nowrap;';
  top.append(gtChapter, gtObj, gtTurn, gtWait, modeBadge, speedSel, pauseBtn, autoBtn, sfxBtn, lightBtn, vigBtn, leaveBtn);
  screen.appendChild(top);
  // R-15：房主身份 + 非房主禁用调速控件 + 快捷键提示行
  const isHostMe = store.pid === g.view?.room?.hostId;
  if (!isHostMe) {
    speedSel.disabled = true;
    pauseBtn.disabled = true;
    speedSel.title = '只有房主可以调整速度';
    pauseBtn.title = '只有房主可以暂停';
  }
  // 本地时间 + 冒险经过时间
  const gtClock = el('div', 'gt-clock', '');
  top.appendChild(gtClock);
  const clockTimer = setInterval(() => {
    let txt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    const gv2 = g.view?.game;
    if (gv2?.startedAt) {
      const secs = Math.max(0, Math.floor((Date.now() - gv2.startedAt) / 1000));
      txt += ' · 冒险 ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    }
    gtClock.textContent = txt;
  }, 1000);
  const hintRow = el('div', 'game-hint', '💡 快捷键：空格=暂停/继续 · 小键盘←/→=减速/加速（仅房主）' + (isHostMe ? '' : ' · 你非房主，仅可旁观'));
  // F-28：手动模式下无需展示快捷键提示（快捷键为自动战斗的节奏控制，手动模式由按钮/回车驱动）
  if ((view.game?.mode || view.room?.mode) === 'manual') hintRow.style.display = 'none';
  screen.appendChild(hintRow);

  const body = el('div', 'game-body');
  // F-24：永久竖状区域——回合数+团队头像自上而下（战斗中追加怪物头像，顺序同先攻规则；点击查看事件树）
  const strip = el('div', 'turn-strip');
  strip.title = '行动顺序：点击头像查看该单位本次战斗的事件树';
  body.appendChild(strip);
  const canvasWrap = el('div', 'game-canvas-wrap');
  canvas = el('canvas', '');
  canvas.id = 'game-canvas';
  canvasWrap.appendChild(canvas);
  body.appendChild(canvasWrap);

  const side = el('div', 'game-side');
  body.appendChild(side);
  screen.appendChild(body);
  root.appendChild(screen);

  ctx = canvas.getContext('2d');
  wrap = canvasWrap;

  // ---------- 侧栏渲染 ----------
  function renderSide() {
    const v = g.view;
    if (!v || !v.game) return;
    const gv = v.game;
    renderStrip(); // F-24：竖状区域与侧栏同步刷新
    side.innerHTML = '';
    // 手动模式敌方回合：严格回合制——玩家确认推进
    const isManualMode = (gv.mode || v.room?.mode) === 'manual';
    if (isManualMode && gv.state === 'playing' && !gv.win && gv.turn?.kind === 'monster') {
      const monName = gv.entities.find(e => e.eid === gv.turn.actorEid)?.name || '敌方';
      const mPanel = el('div', 'panel side-panel monster-turn');
      mPanel.appendChild(el('h4', '', '⚔️ 敌方回合'));
      const adv = el('button', 'btn gold', '▶ 推进「' + monName + '」的行动');
      adv.style.width = '100%';
      adv.onclick = () => net.send('game:endturn');
      mPanel.appendChild(adv);
      mPanel.appendChild(el('div', 'muted mt8', '回合制规则：敌方行动需手动确认推进（回车键同效），不会自动行动。'));
      side.appendChild(mPanel);
    }
    // R-16: 顶部回合指示（第N回合 · 轮到谁）
    if (gv.combat?.active) {
      const activeEnt = gv.entities.find(e => e.eid === gv.turn?.actorEid);
      gtTurn.textContent = '⚔️ 第' + gv.combat.round + '回合' + (activeEnt ? ' · 轮到 ' + activeEnt.name : '');
    } else {
      gtTurn.textContent = '';
    }
    // R1-20：严格回合制「等待」可见性——非我方回合时明确显示在等谁行动（而非静默卡住）
    const myPid = store.pid || (gv.me && gv.me.pid) || null;
    if (gv.state === 'playing' && !gv.win && gv.turn) {
      const actorEnt = gv.entities.find(e => e.eid === gv.turn.actorEid);
      const actorName = actorEnt ? actorEnt.name : '其他角色';
      const mine = !!myPid && gv.turn.playerId === myPid;
      if (gv.turn.kind === 'monster') gtWait.textContent = '⏳ 等待 ' + actorName + ' 行动…';
      else if (!mine) gtWait.textContent = '⏳ 等待 ' + actorName + ' 行动…';
      else if (g.autoplay) gtWait.textContent = '🤖 自动行动中…';
      else gtWait.textContent = '🎮 轮到你行动';
      gtWait.style.display = '';
    } else {
      gtWait.textContent = '';
      gtWait.style.display = 'none';
    }

    // 我的状态
    const mePanel = el('div', 'panel side-panel');
    mePanel.appendChild(el('h4', '', '🧙 我的状态'));
    const me = gv.me;
    const myEnt = gv.entities.find(e => e.eid === me.eid);
    if (me && myEnt) {
      const hpRow = el('div', 'spread');
      hpRow.appendChild(el('div', '', me.name + ' Lv' + me.level + ' · AC' + me.sheet.ac));
      hpRow.appendChild(el('div', 'muted', myEnt.hp + '/' + myEnt.maxHp));
      mePanel.appendChild(hpRow);
      const bar = el('div', 'hpbar');
      const fill = el('div', 'fill' + (myEnt.hp / myEnt.maxHp < .35 ? ' low' : ''));
      fill.style.width = (myEnt.hp / myEnt.maxHp * 100) + '%';
      bar.appendChild(fill);
      mePanel.appendChild(bar);
      const info = el('div', 'stats-line mt8', '💰 ' + me.gold + '金 · 经验 ' + me.xp + '/' + (me.xpNeed || '—') + ' · 升级需求 ' + (me.xpNeed ? me.xpNeed + ' 经验' : '已达上限'));
      mePanel.appendChild(info);
      // F-23：玩家状态机展示（战斗中/冒险中 + buff/debuff组）
      const st = me.states;
      if (st) {
        const chips = el('div', 'state-chips');
        chips.appendChild(el('span', 'chip ' + (st.combat ? 'combat' : 'adv'), st.combat ? '⚔️ 战斗中' : (gv.camp?.active ? '🔥 营地' : '🗺️ 冒险中')));
        if (!st.alive) chips.appendChild(el('span', 'chip debuff', '☠️ 已阵亡'));
        else if (st.downed) chips.appendChild(el('span', 'chip debuff', '💀 倒地'));
        for (const b of st.buffs || []) chips.appendChild(el('span', 'chip buff', b.icon + ' ' + b.name));
        for (const d of st.debuffs || []) chips.appendChild(el('span', 'chip debuff', d.icon + ' ' + d.name));
        mePanel.appendChild(chips);
      }
      // F-22/F-32：AI DM难度调校展示（按规则书调整）
      const t = (gv.tuning || {})[gv.chapter.id];
      if (t && (t.hpMul !== 1 || t.dmgMul !== 1 || t.countDelta)) {
        mePanel.appendChild(el('div', 'stats-line mt8', '⚖️ AI DM难度调校：生命×' + t.hpMul + ' · 伤害×' + t.dmgMul + (t.countDelta ? (' · 数量' + (t.countDelta > 0 ? '+' : '') + t.countDelta) : '')));
      }
    }
    side.appendChild(mePanel);

    // R-8: 背包面板（金币/道具/剧情钥匙/武器强化状态）
    const bagPanel = el('div', 'panel side-panel');
    bagPanel.appendChild(el('h4', '', '🎒 背包'));
    const bagList = el('div', '');
    const keyName = { cage_key: '笼子钥匙', castle_key: '城堡钥匙' };
    const bagAdd = (icon, name, cnt, desc, click) => {
      const row = el('div', 'spread');
      const left = el('div', '', icon + ' ' + name + (cnt !== undefined ? ' ×' + cnt : ''));
      left.title = desc || '';
      row.appendChild(left);
      if (click) {
        const b = el('button', 'btn small', '使用');
        b.onclick = click;
        row.appendChild(b);
      }
      bagList.appendChild(row);
    };
    bagAdd('💰', '金币', me.gold, '冒险中获得的金币，可在商店消费');
    bagAdd('🧪', '治疗药水', me.items.potion, '附赠动作使用：恢复2d4+2生命（点击目标后使用）', me.items.potion > 0 ? () => setPending({ kind: 'item', itemId: 'potion' }) : null);
    bagAdd('🧨', '炼金火焰瓶', me.items.flask, '动作使用：3x3范围2d6火焰伤害，敏捷豁免减半', me.items.flask > 0 ? () => setPending({ kind: 'item', itemId: 'flask' }) : null);
    for (const k of me.keys || []) bagAdd('🔑', keyName[k] || k, undefined, '剧情钥匙（队伍共有）');
    if (me.sheet.upgradeWeapon) bagAdd('⚔️', '附魔磨刀石', undefined, '已使用：武器伤害+1');
    bagAdd('🛌', '短休剩余', me.charges?.shortrest ?? 0, '非战斗时可在自己回合消耗动作短休恢复生命（每章2次）');
    bagList.appendChild(el('div', 'muted', me.slots ? '法术位：' + me.slots['1'] + '/' + (me.level >= 2 ? 3 : 2) : ''));
    bagPanel.appendChild(bagList);
    side.appendChild(bagPanel);

    // 队伍共享线索：任意玩家获得的情报全队可查
    const cluePanel = el('div', 'panel side-panel');
    cluePanel.appendChild(el('h4', '', '📜 队伍线索（共享）'));
    const clueBox = el('div', 'clue-box');
    const clues = gv.clues || [];
    if (!clues.length) {
      clueBox.appendChild(el('div', 'muted', '暂无共享线索。与NPC对话、获得钥匙、达成章节目标时，线索会记录在这里。'));
    } else {
      for (const c of [...clues].reverse()) {
        const row = el('div', 'clue-item', '🔍 ' + c.text);
        clueBox.appendChild(row);
      }
    }
    cluePanel.appendChild(clueBox);
    side.appendChild(cluePanel);

    // 回合提示 + 动作
    const actPanel = el('div', 'panel side-panel action-panel');
    actPanel.appendChild(el('h4', '', '⚡ 行动'));
    const myTurn = gv.turn && gv.turn.playerId === store.pid && gv.state === 'playing' && !gv.win;
    if (myTurn && gv.turn) {
      actPanel.appendChild(el('div', 'mode-hint', '👑 你的回合！移动 ' + gv.turn.moveLeft + ' 格' + (gv.turn.actionUsed ? '（动作已用）' : '') + (gv.turn.bonusUsed ? '（附赠已用）' : '')));
      const bar = el('div', 'action-bar');
      // F-36：按钮可用性=当前能否使用（武器按射程内有无敌人实时置灰），按钮与title直接标注射程
      const myEnt = gv.entities.find(e => e.eid === gv.me?.eid);
      const foesAlive = gv.entities.filter(e => e.kind === 'monster' && !e.dead && e.hp > 0);
      const anyInRange = (a) => foesAlive.some(f => manhattan(myEnt || { x: -99, y: -99 }, f) <= a.range && (a.melee || losClear(gv, myEnt, f)));
      const rangeHint = (a) => (a.kind === 'weapon' || a.range ? '射程' + a.range + '格' + (a.melee ? '（近战）' : '') : '');
      for (const a of me.attacks || []) {
        const label = a.icon + ' ' + a.name + (a.range ? ' ·' + a.range + '格' : '');
        const btn = el('button', 'btn small', label);
        const needTarget = a.kind === 'weapon' || ['spellAttack', 'saveAttack', 'autoHit', 'mark'].includes(a.kind);
        // R1-5：能力 id 带 'f:' 前缀、服务端 charges 键为裸 id，
        // 判定统一走共享纯函数 abilityNoResource（去前缀 + 可在无 DOM 环境断言），不在此处内联直查 me.charges
        const noResource = abilityNoResource(me, a);
        const outOfRange = needTarget && !anyInRange(a);
        btn.disabled = gv.turn.actionUsed || noResource || outOfRange;
        btn.title = (a.desc || '') + '｜' + (rangeHint(a) || '无需目标') + (noResource ? '｜资源不足' : outOfRange ? '｜射程内没有敌人' : '');
        btn.onclick = () => setPending({ kind: 'cast', spellId: a.id, attack: a });
        bar.appendChild(btn);
      }
      for (const a of me.bonusAttacks || []) {
        const label = a.icon + ' ' + a.name + '·附赠' + (a.range ? ' ·' + a.range + '格' : '');
        const btn = el('button', 'btn small', label);
        const needTarget = a.kind === 'mark'; // 治疗可对自己使用，不因无目标置灰
        const noResource = abilityNoResource(me, a);
        const outOfRange = needTarget && !anyInRange(a);
        btn.disabled = gv.turn.bonusUsed || noResource || outOfRange;
        btn.title = (a.desc || '') + '｜' + (rangeHint(a) || '无需目标') + (noResource ? '｜资源不足' : outOfRange ? '｜射程内没有敌人' : '');
        btn.onclick = () => setPending({ kind: 'cast', spellId: a.id, attack: a });
        bar.appendChild(btn);
      }
      const generic = [
        { label: '🔍 搜索', act: () => net.send('game:search') },
        { label: '🏃 疾走', act: () => net.send('game:dash') },
        { label: '🥷 躲藏', act: () => net.send('game:hide') },
        { label: '🍖 短休', act: () => net.send('game:rest') },
        { label: '👋 互动', act: () => setPending({ kind: 'interact' }) },
      ]; // 宣称目标按钮已移除：隐藏目标改由结算时自动判定
      for (const gc of generic) {
        const btn = el('button', 'btn small', gc.label);
        btn.disabled = gv.turn.actionUsed;
        btn.onclick = gc.act;
        bar.appendChild(btn);
      }
      actPanel.appendChild(bar);
      const endBtn = el('button', 'btn gold mt8', '⏭️ 结束回合');
      endBtn.style.width = '100%';
      endBtn.onclick = () => { clearPending(); net.send('game:endturn'); };
      actPanel.appendChild(endBtn);
    } else {
      const cur = gv.turn && gv.entities.find(e => e.eid === gv.turn.actorEid);
      actPanel.appendChild(el('div', 'mode-hint', gv.win ? '冒险已结束' : (cur ? '⏳ 等待 ' + cur.name + ' 行动…' : '……')));
    }
    actPanel.appendChild(el('div', 'mode-hint', g.pending ? pendingHint(g.pending) : ''));
    // S3-1：触摸端无右键，提供显式取消按钮（桌面端右键/ESC 仍可用）
    if (g.pending) {
      const cancelBtn = el('button', 'btn small mt8', '✕ 取消选择');
      cancelBtn.style.width = '100%';
      cancelBtn.onclick = () => clearPending();
      actPanel.appendChild(cancelBtn);
    }
    side.appendChild(actPanel);

    // 先攻列表
    if (gv.combat.active) {
      const initPanel = el('div', 'panel side-panel');
      initPanel.appendChild(el('h4', '', '⚔️ 战斗 第' + gv.combat.round + '回合'));
      const list = el('div', 'init-list');
      const curIdx = gv.combat.order.indexOf(gv.turn?.actorEid);
      for (const eid of gv.combat.order) {
        const e = gv.entities.find(x => x.eid === eid);
        if (!e) continue;
        const item = el('div', 'init-item' + (gv.turn && gv.turn.actorEid === eid ? ' now' : ''));
        item.appendChild(el('span', 'ii-icon', e.icon));
        item.appendChild(el('span', '', e.name + (e.downed ? ' 💀' : e.hp <= 0 ? ' ✝' : ' ' + e.hp + 'HP')));
        list.appendChild(item);
      }
      initPanel.appendChild(list);
      side.appendChild(initPanel);
    }

    // 隐藏目标
    if (me.goal) {
      const goalPanel = el('div', 'panel side-panel goal-card');
      goalPanel.appendChild(el('h4', '', '🔒 隐藏目标（仅你可见）'));
      goalPanel.appendChild(el('div', 'gc-text', '「' + me.goal.name + '」：' + me.goal.text));
      goalPanel.appendChild(el('div', 'gc-status', me.goal.status === 'confirmed' ? '✅ 已达成' : me.goal.status === 'denied' ? '❌ 未达成' : '⏳ 进行中（结算时自动判定）'));
      side.appendChild(goalPanel);
    }

    // 队伍（F-23：标题带团队状态机）
    const roster = el('div', 'panel side-panel');
    const teamLabel = gv.team?.state === 'combat' ? '⚔️ 战斗中' : gv.team?.state === 'camp' ? '🔥 营地休整' : '🗺️ 冒险中';
    roster.appendChild(el('h4', '', '👥 队伍（' + teamLabel + '）'));
    const rlist = el('div', 'player-roster');
    for (const p of gv.players) {
      const pe = gv.entities.find(e => e.eid === p.eid);
      const item = el('div', 'roster-item');
      item.appendChild(el('span', '', p.sheet.icon || '🧑'));
      item.appendChild(el('span', 'ri-name', p.name + (p.dead ? ' ✝' : '')));
      item.appendChild(el('span', 'ri-hp', pe ? pe.hp + '/' + pe.maxHp : '—'));
      if (v.room.hostId === store.pid && p.id !== store.pid) {
        const kick = el('button', 'btn small danger', '踢');
        kick.onclick = () => { if (confirm('踢出 ' + p.name + '？')) net.send('room:kick', { targetPid: p.id }); };
        item.appendChild(kick);
      }
      rlist.appendChild(item);
    }
    roster.appendChild(rlist);
    side.appendChild(roster);

    // R-16：行动顺序条（手动模式核心：显示先攻顺序+当前回合者，点击头像查看其行动结果）
    if (gv.combat?.active && gv.combat.order?.length) {
      const orderPanel = el('div', 'panel side-panel');
      orderPanel.appendChild(el('h4', '', '🎯 行动顺序 · 第' + gv.combat.round + '回合（点击头像查看行动）'));
      const ob = el('div', 'order-bar');
      for (const eid of gv.combat.order) {
        const ent = gv.entities.find(x => x.eid === eid);
        if (!ent) continue;
        const chip = el('button', 'order-chip' + (gv.turn?.actorEid === ent.eid ? ' active' : '') + (g.unitFilter === ent.name ? ' sel' : ''), (ent.icon || '') + ' ' + ent.name);
        chip.title = '查看 ' + ent.name + ' 的行动记录';
        chip.onclick = () => {
          g.unitFilter = g.unitFilter === ent.name ? null : ent.name;
          g.panelTab = 'log';
          renderSide();
        };
        ob.appendChild(chip);
      }
      orderPanel.appendChild(ob);
      side.appendChild(orderPanel);
    }

    // 日志（R-7：过滤标签 + 关键信息高亮）+ R-18：日志/聊天切换
    const logPanel = el('div', 'panel side-panel');
    logPanel.appendChild(el('h4', '', '📜 ' + v.room.personaName + ' 的冒险日志'));
    const tabRow = el('div', 'row');
    tabRow.style.marginBottom = '6px';
    const logTabBtn = el('button', 'btn small' + (g.panelTab === 'log' ? ' gold' : ''), '📜 日志');
    logTabBtn.onclick = () => { g.panelTab = 'log'; renderSide(); };
    const chatTabBtn = el('button', 'btn small' + (g.panelTab === 'chat' ? ' gold' : ''), '💬 聊天');
    chatTabBtn.onclick = () => { g.panelTab = 'chat'; renderSide(); };
    tabRow.append(logTabBtn, chatTabBtn);
    logPanel.appendChild(tabRow);
    if (g.panelTab === 'chat') {
      // R-18：玩家聊天（与日志分页展示）
      const chatBox = el('div', 'log-box');
      const chats = gv.log.filter(l => l.kind === 'chat');
      if (!chats.length) chatBox.appendChild(el('div', 'lg system', '还没有人说话，来打个招呼吧～'));
      for (const l of chats) chatBox.appendChild(el('div', 'lg chat', l.text));
      logPanel.appendChild(chatBox);
      chatBox.scrollTop = chatBox.scrollHeight; // 先挂载再滚动：否则scrollHeight为0，日志永远停在顶部
      const chatRow = el('div', 'chat-input-row mt8');
      const chatInput = el('input', '');
      chatInput.placeholder = '对队伍说点什么…（回车发送）';
      chatInput.onkeydown = (e) => {
        if (e.key === 'Enter' && chatInput.value.trim()) { net.send('game:say', { text: chatInput.value.trim() }); chatInput.value = ''; }
      };
      chatRow.appendChild(chatInput);
      logPanel.appendChild(chatRow);
    } else {
      const filterRow = el('div', 'row');
      filterRow.style.marginBottom = '6px';
      const filters = [['all', '全部'], ['combat', '⚔️战斗'], ['narr', '📖剧情'], ['dice', '🎲掷骰'], ['ruling', '⚖️裁定']];
      for (const [key, label] of filters) {
        const fb = el('button', 'btn small' + (g.logFilter === key && !g.unitFilter ? ' gold' : ''), label);
        fb.onclick = () => { g.logFilter = key; g.unitFilter = null; renderSide(); };
        filterRow.appendChild(fb);
      }
      if (g.unitFilter) {
        const clear = el('button', 'btn small gold', '只看「' + g.unitFilter + '」 ✕');
        clear.onclick = () => { g.unitFilter = null; renderSide(); };
        filterRow.appendChild(clear);
      }
      logPanel.appendChild(filterRow);
      const logBox = el('div', 'log-box');
      // S1-5：优先用服务端结构化重要度标签（imp），正则仅作旧日志兜底
      const highlight = (l) => {
        if (l.imp === 'key') return ' important';
        if (l.imp === 'minor') return ' minor';
        let cls = '';
        if (/🎉|🏆|升到了|获得新特性|BOSS|涅兹纳尔/.test(l.text)) cls = ' important';
        else if (/受到|💥/.test(l.text)) cls = ' dmg';
        else if (/恢复|💖|治疗/.test(l.text)) cls = ' heal';
        else if (/金币|💰/.test(l.text)) cls = ' gold';
        return cls;
      };
      for (const l of gv.log) {
        if (g.unitFilter && !l.text.includes(g.unitFilter)) continue;
        if (!g.unitFilter && g.logFilter !== 'all') {
          if (g.logFilter === 'combat' && !['combat', 'dice'].includes(l.kind)) continue;
          if (g.logFilter === 'narr' && l.kind !== 'narr') continue;
          if (g.logFilter === 'dice' && l.kind !== 'dice') continue;
          if (g.logFilter === 'ruling' && l.kind !== 'ruling') continue;
        }
        const div = el('div', 'lg ' + (l.kind || '') + highlight(l), l.text);
        logBox.appendChild(div);
      }
      logPanel.appendChild(logBox);
      logBox.scrollTop = logBox.scrollHeight; // 先挂载再滚动：自动定位到最新一条
    }
    side.appendChild(logPanel);
  }

  // ---------- F-24：竖状区域（回合数+全员头像；战斗中追加怪物；点击查看事件树） ----------
  function miniSprite(e) {
    try {
      let pal, cls = null, race = null, look = null, defKey = null;
      if (e.kind === 'player') {
        const p = g.view?.game?.players.find(x => x.eid === e.eid);
        if (p) { pal = spritePalette('player', null, p.sheet.colors || {}); cls = p.sheet.class; race = p.sheet.race; look = p.sheet.look || null; }
      } else if (e.kind === 'monster') { pal = spritePalette('monster', e.defKey); defKey = e.defKey; }
      else { pal = spritePalette('npc', e.npcId); defKey = e.npcId; }
      if (!pal) return null;
      return spriteToCanvas(e.kind === 'player' ? 'player' : (e.kind === 'monster' ? 'monster' : 'npc'), defKey, pal, cls, race, look);
    } catch (err) { return null; }
  }
  function renderStrip() {
    const gv = g.view?.game;
    if (!gv) return;
    strip.innerHTML = '';
    const roundBadge = el('div', 'strip-round', gv.combat?.active ? ('第' + gv.combat.round + '回合') : (gv.camp?.active ? '🔥 营地' : '🗺️ 冒险中'));
    strip.appendChild(roundBadge);
    const order = gv.orderStrip || [];
    for (const eid of order) {
      const e = gv.entities.find(x => x.eid === eid);
      if (!e) continue;
      const chip = el('button', 'strip-chip' + (gv.turn?.actorEid === eid ? ' now' : '') + (g.eventTreeOpen === eid ? ' sel' : ''));
      const spr = miniSprite(e);
      if (spr) {
        const cv = document.createElement('canvas');
        cv.width = 32; cv.height = 36;
        const c2 = cv.getContext('2d');
        c2.imageSmoothingEnabled = false;
        c2.drawImage(spr, 0, 0, 32, 36);
        if (e.downed || e.dead || (e.hp <= 0 && e.kind === 'player')) c2.globalAlpha = 0.45;
        chip.appendChild(cv);
      } else {
        chip.appendChild(el('div', '', (e.icon || '❔') + (e.kind === 'monster' ? '👹' : '')));
      }
      chip.appendChild(el('div', 'strip-name', (e.downed ? '💀' : '') + e.name));
      const hp = el('div', 'strip-hp');
      const fill = el('i', '');
      fill.style.width = Math.max(0, Math.min(100, e.hp / e.maxHp * 100)) + '%';
      if (e.hp / e.maxHp <= .35) fill.style.background = '#e06c5a';
      hp.appendChild(fill);
      chip.appendChild(hp);
      chip.title = (e.kind === 'player' ? '队友' : (e.kind === 'monster' ? '怪物' : 'NPC')) + ' ' + e.name + '（敏捷 ' + (e.dex ?? '—') + '）· 点击查看事件树';
      chip.onclick = () => { g.eventTreeOpen = g.eventTreeOpen === eid ? null : eid; renderStrip(); renderEventTree(); };
      strip.appendChild(chip);
    }
  }
  function renderEventTree() {
    const gv = g.view?.game;
    document.querySelectorAll('.event-tree-overlay').forEach(n => n.remove());
    if (!gv || !g.eventTreeOpen) return;
    const eid = g.eventTreeOpen;
    const ent = gv.entities.find(e => e.eid === eid);
    if (!ent) return;
    const ov = el('div', 'dialog-overlay event-tree-overlay');
    const box = el('div', 'dialog-box event-tree');
    box.appendChild(el('h3', '', '🌳 ' + ent.name + ' 的事件树'));
    const events = (gv.combatEvents || []).filter(ev => ev.actorEid === eid || ev.targetEid === eid);
    if (!events.length) {
      box.appendChild(el('div', 'muted', '本场战斗暂无事件记录。'));
    } else {
      let curRound = -1;
      for (const ev of events) {
        if (ev.round !== curRound) {
          curRound = ev.round;
          box.appendChild(el('div', 'tree-round', '━━━ 第' + ev.round + '回合 ━━━'));
        }
        box.appendChild(el('div', 'tree-node', '▸ ' + ev.text));
      }
    }
    const close = el('button', 'btn small mt8', '✕ 关闭');
    close.onclick = () => { g.eventTreeOpen = null; renderStrip(); renderEventTree(); };
    box.appendChild(close);
    ov.appendChild(box);
    document.body.appendChild(ov);
  }

  function pendingHint(p) {
    if (p.kind === 'attack') return '🎯 点击一名敌人进行攻击（右键取消）';
    if (p.kind === 'cast' && p.attack) {
      if (p.attack.kind === 'aoe') return '💥 点击目标区域施放' + p.attack.name + '（右键取消）';
      if (p.attack.kind === 'heal') return '💖 点击队友（或空地对自己）施放' + p.attack.name;
      if (p.attack.kind === 'bless') return '🙏 点击确认施放祝福术';
      return '🔮 点击敌人施放' + p.attack.name + '（右键取消）';
    }
    if (p.kind === 'item' && p.itemId === 'potion') return '🧪 点击队友（或空地对自己）使用治疗药水';
    if (p.kind === 'item' && p.itemId === 'flask') return '🧨 点击目标区域投掷火焰瓶';
    if (p.kind === 'interact') return '👋 点击NPC/门/宝箱/出口进行互动';
    return '';
  }
  function setPending(p) { g.pending = p; renderSide(); }
  function clearPending() { g.pending = null; renderSide(); }

  // ---------- 音效 ----------
  function sfx(type) {
    if (!g.sfx || g.sfxBroken) return;
    try {
      if (!window.AudioContext && !window.webkitAudioContext) return;
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      const o = ac.createOscillator(), gn = ac.createGain();
      o.connect(gn); gn.connect(ac.destination);
      gn.gain.value = 0.04;
      const freq = { hit: 160, swing: 220, coin: 880, level: 660, die: 90, win: 523 }[type] || 300;
      o.frequency.value = freq;
      if (type === 'coin') o.frequency.setValueAtTime(660, ac.currentTime + .06);
      o.start(); o.stop(ac.currentTime + .12);
    } catch (e) { g.sfxBroken = true; /* 无音频设备时静默 */ }
  }

  // ---------- 渲染循环 ----------
  function resize() {
    const r = wrap.getBoundingClientRect();
    // 整数分辨率：防止CSS拉伸导致画面变形
    canvas.width = Math.max(100, Math.round(r.width));
    canvas.height = Math.max(100, Math.round(r.height));
    // 自适应缩放：目标可见约22列×13行，保证多人同屏时比例正常（3~6倍）
    const byW = canvas.width / (TILE * 22), byH = canvas.height / (TILE * 13);
    SCALE = Math.max(3, Math.min(6, Math.floor(Math.max(byW, byH))));
  }
  resize();
  window.addEventListener('resize', resize);
  // 关键修复：ResizeObserver持续监听容器尺寸——任何布局时序/侧栏渲染变化都立即同步缓冲，
  // 防止"缓冲小、CSS大"导致的画面拉伸
  let resizeObserver = null;
  if (window.ResizeObserver) {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(wrap);
  }
  const resizeRaf = requestAnimationFrame(() => { if (!disposed) resize(); });

  function cameraPos() {
    const gv = g.view?.game;
    let cx = 0, cy = 0;
    if (gv) {
      let focus = null;
      if (gv.turn && gv.state === 'playing') focus = gv.entities.find(e => e.eid === gv.turn.actorEid);
      if (!focus && gv.me) focus = gv.entities.find(e => e.eid === gv.me.eid);
      if (focus) {
        const anim = g.anim.get(focus.eid) || { x: focus.x, y: focus.y };
        cx = anim.x; cy = anim.y;
      }
    }
    const vwT = canvas.width / SCALE / TILE, vhT = canvas.height / SCALE / TILE;
    let x = cx - vwT / 2 + .5, y = cy - vhT / 2 + .3;
    // 边界钳制：视野不超过地图范围，地图小于视野时居中（避免大片空白）
    if (gv) {
      if (vwT >= gv.map.w) x = (gv.map.w - vwT) / 2;
      else x = Math.max(0, Math.min(x, gv.map.w - vwT));
      if (vhT >= gv.map.h) y = (gv.map.h - vhT) / 2;
      else y = Math.max(0, Math.min(y, gv.map.h - vhT));
    }
    return { x, y };
  }

  // ---------- ART-3-A1 §6：光照与氛围层（**绘制层**，零协议改动）----------
  let lmCanvas = null, lmCtx = null;
  let ambientFloorOverride = null; // ART-3-A1：仅供美术探针取证「明度下限前/后」对比（默认 null=用内置下限）
  // 光源收集：全部来自现有快照（props / tiles / exits / entities / turn）——零新数据（§6.2）
  function collectLights(gv, cam, t) {
    const out = [];
    const strength = lightMode === 'dim' ? 0.5 : 1;
    const pulse = 1 + 0.06 * Math.sin(t / 220); // §6.5 程序化脉动（替代帧动画）
    const vw = Math.ceil(canvas.width / SCALE / TILE) + 2, vh = Math.ceil(canvas.height / SCALE / TILE) + 2;
    const ox = Math.floor(cam.x), oy = Math.floor(cam.y);
    const seen = new Set();
    const add = (gx, gy, warm, radius, inten) => {
      const key = gx + ',' + gy; if (seen.has(key)) return; seen.add(key);
      out.push({
        wx: gx * TILE + TILE / 2, wy: gy * TILE + TILE / 2, r: radius,
        c0: (warm ? 'rgba(255,176,96,' : 'rgba(106,154,208,') + (inten * strength * pulse).toFixed(3) + ')',
        c1: warm ? 'rgba(255,176,96,0)' : 'rgba(106,154,208,0)',
      });
    };
    const inView = (x, y) => x >= ox - 2 && x < ox + vw + 2 && y >= oy - 2 && y < oy + vh + 2;
    // L1 静态点光：发光瓦片（篝火 f/熔炉 z=暖；水晶 y/传送门 x=冷）+ props
    for (let y = oy - 2; y < oy + vh + 2; y++) for (let x = ox - 2; x < ox + vw + 2; x++) {
      if (x < 0 || y < 0 || x >= gv.map.w || y >= gv.map.h) continue;
      const ch = gv.map.tiles[y][x];
      if (ch === 'f') add(x, y, true, 4.5, 0.9);
      else if (ch === 'z') add(x, y, true, 5, 0.9);
      else if (ch === 'y') add(x, y, false, 3.5, 0.8);
      else if (ch === 'x') add(x, y, false, 4, 0.85);
    }
    for (const pr of gv.map.props) {
      if (!inView(pr.x, pr.y)) continue;
      if (pr.type === 'campfire') add(pr.x, pr.y, true, 4.5, 0.9);
      else if (pr.type === 'crystal') add(pr.x, pr.y, false, 3.5, 0.8);
    }
    for (const ex of gv.exits) if (inView(ex.x, ex.y)) add(ex.x, ex.y, false, 4, 0.85);
    // L2 队伍光：每个存活玩家一盏小暖光；**倒地/阵亡者熄灭**（§1.3 合作冒险的视觉化）
    for (const e of gv.entities) {
      if (e.kind !== 'player') continue;
      const p = gv.players.find(x => x.eid === e.eid);
      if (e.downed || e.dead || (p && p.dead)) continue;
      out.push({ wx: e.x * TILE + TILE / 2, wy: e.y * TILE + TILE / 2, r: 2.6,
        c0: 'rgba(255,233,160,' + (0.5 * strength * pulse).toFixed(3) + ')', c1: 'rgba(255,233,160,0)' });
    }
    // L5 焦点光：当前回合行动者所在格（"DM 指向你"）
    if (gv.turn && gv.state === 'playing') {
      const a = gv.entities.find(e => e.eid === gv.turn.actorEid);
      if (a) out.push({ wx: a.x * TILE + TILE / 2, wy: a.y * TILE + TILE / 2, r: 1.8,
        c0: 'rgba(255,233,160,' + (0.7 * strength * pulse).toFixed(3) + ')', c1: 'rgba(255,233,160,0)' });
    }
    // 同屏 ≤12：取距相机中心最近者（§6.6）
    if (out.length > 12) {
      const ccx = (cam.x + canvas.width / SCALE / TILE / 2) * TILE, ccy = (cam.y + canvas.height / SCALE / TILE / 2) * TILE;
      out.sort((a, b) => ((a.wx - ccx) ** 2 + (a.wy - ccy) ** 2) - ((b.wx - ccx) ** 2 + (b.wy - ccy) ** 2));
      out.length = 12;
    }
    return out;
  }
  // L3 环境光基准（§6.2）：由章节 theme 的 floor/wall 色派生（**保留色相** ⇒ 章节氛围/暖冷分区），
  // 但**强制明度下限**（full 175 / dim 230）⇒ 未照亮区不因光照而丢失可读性（§6.2/§9.3）。
  // ⚠️ 与圣经 §2.4「环境底 = #0d0a14」的分歧：multiply 合成下 #0d0a14（≈5% 明度）会把未照亮区
  //    压成近全黑、与 §6.2「保证可读性不因光照而丢失」直接冲突。此处以 §6.2 的**可读性条款**为准，
  //    并把该分歧登记回报（见 ART-3-A1 报告）。#0d0a14 仍精确用于 ① 画布清屏（§6.3 ①，不变）。
  function ambientBase(gv) {
    const th = gv && gv.map && gv.map.theme;
    const hex = (th && (th.floor || th.wall)) || '#6b6478';
    let r = 107, g = 100, b = 120;
    const m = /^#([0-9a-fA-F]{6})$/.exec(String(hex || ''));
    if (m) { r = parseInt(m[1].slice(0, 2), 16); g = parseInt(m[1].slice(2, 4), 16); b = parseInt(m[1].slice(4, 6), 16); }
    const FLOOR = ambientFloorOverride !== null ? ambientFloorOverride : (lightMode === 'dim' ? 230 : 175); // 可读性下限（max 通道目标值）
    const mx = Math.max(r, g, b, 1);
    if (mx < FLOOR) { const k = FLOOR / mx; r = Math.min(255, Math.round(r * k)); g = Math.min(255, Math.round(g * k)); b = Math.min(255, Math.round(b * k)); }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function drawLighting(cam, gv, t) {
    const mobile = window.innerWidth < 900 || (navigator.maxTouchPoints || 0) > 0;
    const div = mobile ? 4 : 2; // §6.6：桌面 1/2、移动 1/4 分辨率
    const lw = Math.max(1, Math.round(canvas.width / div)), lh = Math.max(1, Math.round(canvas.height / div));
    if (!lmCanvas || lmCanvas.width !== lw || lmCanvas.height !== lh) { lmCanvas = makeCanvas(lw, lh); lmCtx = lmCanvas.getContext('2d'); }
    const lc = lmCtx;
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = 'source-over';
    // L3 环境光基准（§6.2）：**由章节 theme 派生**（保留章节色相 ⇒ 暖=安全/公开、冷=未知/隐藏），
    // 并把明度抬到「可读性下限」——否则 multiply 合成下未照亮区会趋近全黑、丢失战术读图（§6.2/§9.3）。
    lc.fillStyle = ambientBase(gv);
    lc.fillRect(0, 0, lw, lh);
    const lights = collectLights(gv, cam, t);
    const k = SCALE / div; // world px → lightmap px
    lc.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      const cx = (L.wx - cam.x * TILE) * k, cy = (L.wy - cam.y * TILE) * k, r = L.r * TILE * k;
      if (cx + r < 0 || cy + r < 0 || cx - r > lw || cy - r > lh) continue;
      const grad = lc.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, L.c0); grad.addColorStop(1, L.c1);
      lc.fillStyle = grad;
      lc.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    lc.globalCompositeOperation = 'source-over';
    // 合成：multiply（§6.3 ③）
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lmCanvas, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
  }
  // L4 暗角：屏幕空间 source-over；**在 HUD 之前**绘制 ⇒ 不压暗 HUD（§1.2）
  function drawVignette() {
    const w = canvas.width, h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g2 = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.38, w / 2, h / 2, Math.max(w, h) * 0.72);
    g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  }
  // HUD 层（屏幕空间固定像素）：名称牌/血条/蓝条/浮字/悬停——在光照层之上（§6.4）
  function drawHud(queue, cam, t, gv) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const { e, sx, sy } of queue) {
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      const label = (e.downed ? '💀' : '') + e.name;
      const nameW = Math.min(96, Math.max(46, label.length * 11 + 8));
      const by2 = sy - 16;
      ctx.fillStyle = 'rgba(0,0,0,.62)';
      ctx.fillRect(sx - nameW / 2, by2, nameW, 13);
      ctx.fillStyle = e.kind === 'player' ? '#ffe9a8' : (e.kind === 'monster' ? '#ffb0a0' : '#b8e8c8');
      ctx.fillText(label.slice(0, 7), sx, by2 + 9);
      const bw = Math.min(46, nameW);
      const hpRatio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
      ctx.fillStyle = '#2a1020';
      ctx.fillRect(sx - bw / 2, by2 + 14, bw, 4);
      ctx.fillStyle = hpRatio > .35 ? '#7ec97a' : '#e06c5a';
      ctx.fillRect(sx - bw / 2, by2 + 14, Math.max(1, bw * hpRatio), 4);
      if (e.maxMp > 0) {
        const mpRatio = Math.max(0, Math.min(1, (e.mp || 0) / e.maxMp));
        ctx.fillStyle = '#10202a';
        ctx.fillRect(sx - bw / 2, by2 + 19, bw, 3);
        ctx.fillStyle = '#5a9ae0';
        ctx.fillRect(sx - bw / 2, by2 + 19, Math.max(1, bw * mpRatio), 3);
      }
      if (e.boss || e.finalBoss) {
        ctx.fillStyle = 'rgba(0,0,0,.62)';
        ctx.fillRect(sx - 46, by2 - 14, 92, 14);
        ctx.fillStyle = '#ff8080';
        ctx.fillText('👑' + e.name.slice(0, 8), sx, by2 - 5);
      }
    }
    for (const f of g.floaters) {
      const age = (t - f.t0) / 1200;
      ctx.globalAlpha = 1 - age;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, (f.x - cam.x) * TILE * SCALE + TILE * SCALE / 2, (f.y - cam.y) * TILE * SCALE - 8 - (reducedMotion ? 0 : age * 16));
      ctx.globalAlpha = 1;
    }
    if (g.hover && gv) {
      const occupied = gv.entities.find(e => e.x === g.hover.x && e.y === g.hover.y && !e.dead);
      ctx.strokeStyle = occupied ? '#ff8060' : 'rgba(255,255,255,.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect((g.hover.x - cam.x) * TILE * SCALE + .5, (g.hover.y - cam.y) * TILE * SCALE + .5, TILE * SCALE - 1, TILE * SCALE - 1);
    }
  }

  function draw(ts) {
    if (disposed) return;
    // ART-3-A1：冻结时间钩子——fixedTime 非 null 时以之替代 rAF 时间戳（默认 null ⇒ 实时不变）
    const t = fixedTime !== null ? fixedTime : ts;
    const sceneTime = reducedMotion ? 0 : t;
    const gv = g.view?.game;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d0a14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!gv) { raf = requestAnimationFrame(draw); return; }
    const cam = cameraPos();
    ctx.setTransform(SCALE, 0, 0, SCALE, -cam.x * TILE * SCALE, -cam.y * TILE * SCALE);
    ctx.imageSmoothingEnabled = false;
    const vw = Math.ceil(canvas.width / SCALE / TILE) + 2, vh = Math.ceil(canvas.height / SCALE / TILE) + 2;
    const ox = Math.floor(cam.x), oy = Math.floor(cam.y);
    // 瓦片
    const theme = gv.map.theme || null; // 剧情主题色板（AI生成/离线主题）
    for (let y = oy; y < oy + vh; y++) {
      for (let x = ox; x < ox + vw; x++) {
        if (x < 0 || y < 0 || x >= gv.map.w || y >= gv.map.h) { drawTile(ctx, '#', x, y, sceneTime, theme); continue; }
        drawTile(ctx, gv.map.tiles[y][x], x, y, sceneTime, theme);
      }
    }
    // 宝箱/道具/出口覆盖
    for (const c of gv.map.chests) if (c.x >= ox - 1 && c.x < ox + vw && c.y >= oy - 1 && c.y < oy + vh) drawTile(ctx, c.opened ? 'o' : 'c', c.x, c.y, t);
    for (const pr of gv.map.props) if (pr.x >= ox - 1 && pr.x < ox + vw && pr.y >= oy - 1 && pr.y < oy + vh) {
      const code = { campfire: 'f', rock: 'k', barrel: 'b', crystal: 'y' }[pr.type];
      if (code) drawTile(ctx, code, pr.x, pr.y, t);
    }
    for (const ex of gv.exits) if (ex.x >= ox - 1 && ex.x < ox + vw && ex.y >= oy - 1 && ex.y < oy + vh) drawTile(ctx, 'x', ex.x, ex.y, t);
    // F-29：怪物视野圈——绿=未暴露 / 橙=察觉但未暴露 / 红=已暴露（战斗中恒红）；BOSS视野无限=整图
    for (const e of gv.entities) {
      if (e.kind !== 'monster' || e.dead) continue;
      const color = (gv.combat?.active || e.alert === 'exposed') ? '255,74,74' : e.alert === 'suspicious' ? '240,160,48' : '62,207,90';
      const radius = isFinite(e.vision) ? e.vision : Math.max(gv.map.w, gv.map.h); // BOSS无限视野
      ctx.strokeStyle = 'rgba(' + color + ',.6)';
      ctx.fillStyle = 'rgba(' + color + ',.09)';
      ctx.lineWidth = 2 / SCALE;
      ctx.beginPath();
      ctx.arc(e.x * TILE + TILE / 2, e.y * TILE + TILE / 2, radius * TILE, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    // 实体（按y排序）；同格堆叠时错开绘制，多人同屏不重叠
    const ents = [...gv.entities].sort((a, b) => a.y - b.y || a.eid.localeCompare(b.eid));
    const hudQueue = []; // ART-3-A1 §6.4：名称牌/血条收集后于光照层之上绘制
    const stackIdx = new Map(); // tileKey -> 已绘制数量
    const STACK_OFFSETS = [[0, 0], [-3, -2], [3, -2], [0, -4], [-3, 2], [3, 2]];
    for (const e of ents) {
      // 平滑动画
      let anim = g.anim.get(e.eid);
      if (!anim) { anim = { x: e.x, y: e.y, moving: false, frame: 0 }; g.anim.set(e.eid, anim); }
      // R1-19：插值必须**逐帧推进直至归位**。收敛判定改为基于「到目标格的剩余距离」，
      // 而不是「目标格是否变化」——旧实现把 lastX/lastY 的同步写在 if 块**内**，
      // 于是第二帧起条件不再成立 ⇒ 插值只推进一帧就永久停住：
      //   · anim.x/y 停在真实格子的 30% 处永不归位（相机跟随 anim ⇒ 相机永久偏移）
      //   · anim.moving 卡死为 true ⇒ frame 每帧自增 ⇒ bob 每帧交替 ⇒ 精灵持续抖动
      const dx = e.x - anim.x, dy = e.y - anim.y;
      if (!reducedMotion && (Math.abs(dx) > 0.06 || Math.abs(dy) > 0.06)) {
        anim.moving = true;
        anim.x += dx * .3; anim.y += dy * .3;
        anim.dir = dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down';
      } else if (anim.moving || anim.x !== e.x || anim.y !== e.y) {
        // 归位：吸附到真实格子并**可靠地**置 moving=false（frame 随之归零、bob 停止交替）
        anim.x = e.x; anim.y = e.y; anim.moving = false;
      }
      if (anim.moving) anim.frame++;
      else anim.frame = 0;
      if (e.x < ox - 1 || e.x >= ox + vw || e.y < oy - 1 || e.y >= oy + vh) continue;
      const tileKey = e.x + ',' + e.y;
      const sIdx = stackIdx.get(tileKey) || 0;
      stackIdx.set(tileKey, sIdx + 1);
      const so = STACK_OFFSETS[sIdx % STACK_OFFSETS.length];
      const px = anim.x * TILE + (TILE - 16) / 2 + so[0], py = anim.y * TILE + (TILE - 18) + 2 + so[1];
      let palette, cls = null, race = null, kind = 'player', defKey = null, lookOf = null;
      if (e.kind === 'player') {
        const p = gv.players.find(x => x.eid === e.eid);
        if (p) { palette = spritePalette('player', null, p.sheet.colors); cls = p.sheet.class; race = p.sheet.race; lookOf = p.sheet.look || null; }
      } else if (e.kind === 'monster') { kind = 'monster'; defKey = e.defKey; palette = spritePalette('monster', e.defKey); }
      else { kind = 'npc'; defKey = e.npcId; palette = spritePalette('npc', e.npcId); }
      // 阴影
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.fillRect(px + 3, py + 16, 10, 2);
      if (e.downed) { ctx.globalAlpha = .55; }
      drawSprite(ctx, kind, defKey, palette, px, py, { dir: anim.dir || 'down', frame: anim.frame, cls, race, bob: !reducedMotion, look: lookOf });
      ctx.globalAlpha = 1;
      // F-26：统一名称牌——所有实体（玩家/怪物/NPC）头顶展示名称+血条+蓝条。
      // ART-3-A1 §6.4：**不再就地绘制**，只收集坐标入 hudQueue，由 drawHud() 在光照/暗角层之上
      // 以屏幕空间固定像素绘制 ⇒ 名称牌/血条【不被光照压暗】，保证可读性（§9.3）。
      const sx = (anim.x + so[0] / TILE - cam.x) * TILE * SCALE;
      const sy = (anim.y + so[1] / TILE - cam.y) * TILE * SCALE;
      hudQueue.push({ e, sx, sy });
      // 目标指示
      if (g.pending && g.pending.target === e.eid) {
        ctx.strokeStyle = '#ffd040';
        ctx.lineWidth = 1;
        ctx.strokeRect(px - 1, py - 1, 18, 20);
      }
      // 受伤闪烁
      if (e.flash && t - e.flash < 300) {
        ctx.fillStyle = 'rgba(255,80,60,.3)';
        ctx.fillRect(px, py, 16, 18);
      }
    }
    // ART-3-A1 §6.3 绘制管线：②world（上方已绘）→ ③光照 multiply → ⑤暗角 → ④HUD
    // 关键：名称牌/血条/浮字/悬停都在 drawHud()（屏幕空间、位于光照层之上）⇒ 不被压暗（§1.2/§6.4）
    g.floaters = g.floaters.filter(f => t - f.t0 < 1200);
    if (lightMode !== 'off') drawLighting(cam, gv, sceneTime);
    if (vignetteOn && lightMode !== 'off') drawVignette();
    drawHud(hudQueue, cam, t, gv);
    raf = requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);

  // ---------- 输入 ----------
  function toTile(ev) {
    const r = canvas.getBoundingClientRect();
    const mx = (ev.clientX - r.left) / SCALE + cameraPos().x * TILE;
    const my = (ev.clientY - r.top) / SCALE + cameraPos().y * TILE;
    return { x: Math.floor(mx / TILE), y: Math.floor(my / TILE) };
  }
  canvas.addEventListener('mousemove', (ev) => { g.hover = toTile(ev); });
  canvas.addEventListener('mouseleave', () => { g.hover = null; });
  canvas.addEventListener('contextmenu', (ev) => { ev.preventDefault(); clearPending(); });
  // S3-1：触摸操作（手机/平板）——tap=点击，长按=取消选择，拖动=预览格子
  canvas.addEventListener('touchstart', (ev) => {
    if (ev.touches.length !== 1) { g._touch = null; return; }
    const t = ev.touches[0];
    g.hover = toTile({ clientX: t.clientX, clientY: t.clientY });
    g._touch = { x: t.clientX, y: t.clientY, at: Date.now(), moved: false };
  }, { passive: true });
  canvas.addEventListener('touchmove', (ev) => {
    if (ev.touches.length !== 1) { g._touch = null; return; }
    const t = ev.touches[0];
    g.hover = toTile({ clientX: t.clientX, clientY: t.clientY });
    if (g._touch && (Math.abs(t.clientX - g._touch.x) > 12 || Math.abs(t.clientY - g._touch.y) > 12)) g._touch.moved = true;
  }, { passive: true });
  canvas.addEventListener('touchcancel', () => { g._touch = null; }, { passive: true });
  canvas.addEventListener('touchend', (ev) => {
    const st = g._touch; g._touch = null;
    if (!st) return;
    if (st.moved) return; // 拖动=查看地图，不触发动作
    const t = ev.changedTouches && ev.changedTouches[0];
    if (!t) return;
    ev.preventDefault(); // Only a single completed tap suppresses its duplicate synthetic click.
    if (Date.now() - st.at > 650) { clearPending(); return; } // 长按=取消当前选择
    handleTap(t.clientX, t.clientY);
  }, { passive: false });
  canvas.addEventListener('click', (ev) => {
    if (g._touchHandled) { g._touchHandled = false; return; }
    handleTap(ev.clientX, ev.clientY);
  });
  // R1-18：目标格地形是否可通行。字符映射与服务端一致
  // （server/game/systems/snapshot.mjs 的 code 表 + server/game/dungeon.mjs 的 blockMove），
  // 且与 shared/autoplay-policy.mjs 的阻挡集完全一致：墙 # / 树 T / 关闭的门 D / 水 ~。
  // 越界（地图外）视为不可通行。开门后服务端把该格改为 floor（序列化 '.'），故 'D' 恒为「关着的门」。
  const BLOCKED_TILE_CHARS = '#TD~';
  function isTileWalkable(map, x, y) {
    const ch = map?.tiles?.[y]?.[x];
    return ch !== undefined && !BLOCKED_TILE_CHARS.includes(ch);
  }
  function handleTap(clientX, clientY) {
    const gv = g.view?.game;
    if (!gv || gv.win || gv.state !== 'playing') return;
    const tile = toTile({ clientX, clientY });
    const entAt = gv.entities.find(e => e.x === tile.x && e.y === tile.y && !e.dead && e.hp > 0);
    const myEnt = gv.entities.find(e => e.eid === gv.me?.eid);
    const isMyTurn = gv.turn && gv.turn.playerId === store.pid;

    if (g.pending) {
      const p = g.pending;
      if (p.kind === 'interact') {
        if (entAt && entAt.kind === 'npc') net.send('game:interact', { targetEid: entAt.eid });
        else net.send('game:interact', { tx: tile.x, ty: tile.y });
        clearPending();
        return;
      }
      if (p.kind === 'item') {
        if (p.itemId === 'flask') net.send('game:item', { itemId: 'flask', targetEid: null, x: tile.x, y: tile.y });
        else net.send('game:item', { itemId: 'potion', targetEid: entAt && entAt.kind === 'player' ? entAt.eid : undefined });
        clearPending();
        return;
      }
      if (p.kind === 'attack' || p.kind === 'cast') {
        const a = p.attack;
        if (a && (a.kind === 'aoe')) {
          net.send('game:cast', { spellId: p.spellId, x: tile.x, y: tile.y });
          clearPending();
          return;
        }
        if (a && a.kind === 'heal') {
          if (entAt && entAt.kind === 'player') net.send('game:cast', { spellId: p.spellId, targetEid: entAt.eid });
          else net.send('game:cast', { spellId: p.spellId });
          clearPending();
          return;
        }
        if (a && (a.kind === 'bless' || a.kind === 'advantage')) {
          net.send('game:cast', { spellId: p.spellId });
          clearPending();
          return;
        }
        if (entAt && entAt.kind === 'monster') {
          net.send(p.kind === 'attack' ? 'game:attack' : 'game:cast', { targetEid: entAt.eid, spellId: p.spellId });
          clearPending();
          return;
        }
        return;
      }
      clearPending();
      return;
    }

    if (!isMyTurn) return;
    // 默认模式：点敌人=攻击，点NPC=对话，点地=移动
    if (entAt && entAt.kind === 'monster') {
      const weapon = (gv.me.attacks || []).find(a => a.kind === 'weapon' && manhattan(myEnt, entAt) <= a.range && (a.melee || losClear(gv, myEnt, entAt)));
      if (weapon) net.send('game:attack', { targetEid: entAt.eid });
      return;
    }
    if (entAt && entAt.kind === 'npc' && manhattan(myEnt, entAt) <= 2) {
      net.send('game:interact', { targetEid: entAt.eid });
      return;
    }
    // R1-18：客户端移动前置校验——目标格地形明确不可通行时不发请求，
    // 避免「先渲染到非法格再弹回」。只判断地形层（不做路径搜索，不重复实现服务端 findPath）。
    if (!isTileWalkable(gv.map, tile.x, tile.y)) {
      g.floaters.push({ x: tile.x, y: tile.y, text: '那里过不去', color: '#ff8060', t0: performance.now() });
      return;
    }
    net.send('game:move', { x: tile.x, y: tile.y });
  }
  // R-15: 快捷键——空格=暂停/继续（房主）、小键盘←/→=减速/加速（房主）；非房主空格=结束回合（手动模式）
  function onKeyDown(ev) {
    if (disposed || ev.defaultPrevented || ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    // Native controls and dialogs own their keyboard input; one Enter/Space must not also send a game action.
    if (ev.target?.closest?.('input, textarea, select, button, a, summary, [contenteditable="true"], [role="button"], [role="dialog"]')) return;
    if (document.querySelector('.dialog-overlay, .overlay-screen')) return;
    if (ev.key === 'Escape') { clearPending(); return; }
    const gv = g.view?.game;
    // 手动模式：回车推进敌方回合
    if (ev.key === 'Enter' && gv?.turn?.kind === 'monster' && (gv.mode || g.view?.room?.mode) === 'manual') {
      ev.preventDefault();
      net.send('game:endturn');
      return;
    }
    if (ev.key === ' ') {
      ev.preventDefault();
      if (isHostMe) { togglePause(); return; }
      if (gv?.turn?.playerId === store.pid) { net.send('game:endturn'); return; }
      toast('⚖️ 空格=暂停是房主专属操作', true);
      return;
    }
    if (ev.key === 'Numpad4' || ev.key === 'Numpad6' || ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      if (!isHostMe) { toast('⚖️ 小键盘←/→调速是房主专属操作', true); return; }
      const steps = [0.5, 1, 2, 4];
      let idx = steps.indexOf(g.speed || 1);
      if (idx < 0) idx = 1;
      const slower = ev.key === 'Numpad4' || ev.key === 'ArrowLeft';
      const ns = steps[slower ? Math.max(0, idx - 1) : Math.min(steps.length - 1, idx + 1)];
      g.speed = ns;
      speedSel.value = String(ns);
      net.send('game:speed', { speed: ns });
      g.policy.setThrottle(Math.round(200 / ns));
      restartTicker();
      toast('⚡ 战斗速度 ' + ns + 'x');
    }
  }
  document.addEventListener('keydown', onKeyDown);

  function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
  function losClear(gv, a, b) {
    let x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      if (x0 === x1 && y0 === y1) return true;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
      if (x0 === x1 && y0 === y1) break;
      const t = gv.map.tiles[y0]?.[x0];
      if (t === '#' || t === 'T') return false;
    }
    return true;
  }

  // ---------- 快照更新 ----------
  // R1-23：把"模式初始化"从 update() 中抽出，使其也能在挂载时立即执行一次。
  // 原实现只在 update() 内初始化（modeInited 只跑一次），而 mountGame 不会调用 update()，
  // 游戏内快照又是事件驱动（空闲时不下发）⇒ 断线重连直接进冒险后要等到"下一个服务端事件"
  // 才恢复 autoplay，导致重连后头几秒必然不动。挂载即初始化可消除这段必然延迟。
  // 注意：只恢复"离开前的设置"（mode 由快照下发），绝不强制置为自动（卡片反例 1）。
  function initModeOnce(view) {
    const gv = view?.game;
    if (g.modeInited || !gv) return;
    g.modeInited = true;
    const mode = gv.mode || view.room?.mode || 'auto';
    // R1-20：优先采用服务端下发的「本玩家」手动状态（中途切换/重连后仍准确），否则回退房间级模式
    const meManual = (gv.me && typeof gv.me.manual === 'boolean') ? gv.me.manual : (mode === 'manual');
    g.autoplay = !meManual;
    autoBtn.classList.toggle('gold', g.autoplay);
    modeBadge.textContent = mode === 'manual' ? '🎮 手动操作' : '🤖 自动战斗';
    modeBadge.className = 'badge' + (mode === 'manual' ? '' : ' gold');
    if (gv.speed) { g.speed = gv.speed; speedSel.value = String(gv.speed); }
    if (gv.paused) { g.paused = true; pauseBtn.textContent = '▶ 继续'; pauseBtn.classList.add('gold'); }
    restartTicker(); // R1-23：速度设置一并生效到节拍器（原来 update 只改 g.speed、不刷新节拍器）
  }

  function update(view) {
    if (disposed) return;
    const prev = g.view;
    g.view = view;
    const gv = view.game;
    // R-4/R1-23: 按房主设定的模式初始化自动战斗（只执行一次）；R1-20：优先采用玩家级 me.manual
    initModeOnce(view);
    // R1-27：全员确认门通过（phase→playing）且本机已确认 ⇒ 自动关闭开场覆盖层（隐藏目标仍在侧栏常驻可查）。
    if (view.phase === 'playing' && !g.introSeen && (g.confirmSent || view.members?.find(m => m.isMe)?.confirmed)) g.introSeen = true;
    // 伤害数字与闪烁
    if (gv && prev?.game) {
      for (const e of gv.entities) {
        const pe = prev.game.entities.find(x => x.eid === e.eid);
        if (pe && pe.hp < e.hp && e.hp - pe.hp >= 1) {
          g.floaters.push({ x: e.x, y: e.y, text: '+' + (e.hp - pe.hp), color: '#7ec97a', t0: performance.now() });
          sfx('heal');
        }
        if (pe && pe.hp > e.hp) {
          g.floaters.push({ x: e.x, y: e.y, text: '-' + (pe.hp - e.hp), color: '#ff8060', t0: performance.now() });
          e.flash = performance.now();
          sfx('hit');
        }
      }
      // 日志新增 → 音效
      const newLogs = gv.log.filter(l => l.seq > (prev.game.log[prev.game.log.length - 1]?.seq || 0));
      for (const l of newLogs) {
        if (l.text.includes('受到')) sfx('hit');
        else if (l.text.includes('金币')) sfx('coin');
        else if (l.text.includes('升级') || l.text.includes('升到了')) sfx('level');
        else if (l.text.includes('击败') || l.text.includes('战斗结束')) sfx('win');
      }
    }
    renderSide();
    // F-28：手动模式下不展示快捷键提示（自动模式才显示）
    if (gv) hintRow.style.display = gv.mode === 'manual' ? 'none' : '';
    renderOverlays(view);
    // 自动游玩（受速度影响；暂停时不驱动）
    if (g.autoplay && !g.paused && gv && !gv.win && gv.state === 'playing') {
      const action = g.policy.decide(gv, store.pid);
      if (action) dispatchPolicyAction(action);
    }
  }
  // 自动游玩节拍器：不依赖快照到达；间隔随速度倍率调整
  function restartTicker() {
    if (autoTicker) clearInterval(autoTicker);
    autoTicker = setInterval(() => {
      if (!g.autoplay || g.paused) return;
      const gv = g.view?.game;
      if (!gv || gv.win || gv.state !== 'playing') return;
      // 手动房+自动游玩开关：代为推进敌方回合，保持自动游玩可用
      if (gv.turn?.kind === 'monster' && (gv.mode || g.view?.room?.mode) === 'manual') { net.send('game:endturn'); return; }
      try {
        const action = g.policy.decide(gv, store.pid);
        if (action) dispatchPolicyAction(action);
      } catch (e) { /* 忽略 */ }
    }, Math.max(150, Math.round(600 / (g.speed || 1))));
  }
  restartTicker();
  // F-30：营地场景篝火动画（营地期间定时重绘覆盖层）
  const campTicker = setInterval(() => {
    const gv2 = g.view?.game;
    // Animate only the canvas. Rebuilding the overlay every 500ms stole keyboard focus.
    const campCanvas = document.querySelector('.camp-scene canvas');
    if (!reducedMotion && campCanvas && gv2?.camp?.active && gv2.state === 'playing' && !gv2.win) drawCampScene(campCanvas, gv2);
  }, 500);
  function dispatchPolicyAction(a) {
    const gv = g.view?.game;
    if (!gv) return;
    g._lastAct = { type: a.type, at: Date.now() }; // 诊断：最近一次自动行动
    switch (a.type) {
      case 'move': net.send('game:move', { x: a.x, y: a.y }); break;
      case 'attack': net.send('game:attack', { targetEid: a.targetEid }); break;
      case 'cast': net.send('game:cast', { spellId: a.spellId, targetEid: a.targetEid, x: a.x, y: a.y }); break;
      case 'item': net.send('game:item', { itemId: a.itemId, targetEid: a.targetEid, x: a.x, y: a.y }); break;
      case 'interact': net.send('game:interact', { targetEid: a.targetEid, tx: a.tx, ty: a.ty }); break;
      case 'dialogue': net.send('game:dialogue', { optionId: a.optionId }); break;
      case 'endturn': net.send('game:endturn'); break;
      case 'rest': net.send('game:rest'); break;
      case 'search': net.send('game:search'); break;
      case 'dash': net.send('game:dash'); break;
      case 'hide': net.send('game:hide'); break;
      case 'claim': net.send('game:claim'); break;
      case 'bossVote': net.send('game:boss-vote', { vote: a.vote }); break; // F-30：BOSS表决自动同意
      case 'campRest': net.send('game:camp-rest'); break;                    // F-30：营地恢复
      case 'campLeave': net.send('game:camp-leave'); break;                  // F-30：营地返回冒险
    }
  }

  // ---------- 覆盖层 ----------
  function renderOverlays(view) {
    // 每次先清理所有覆盖层，避免重复叠加遮挡交互
    document.querySelectorAll('.dialog-overlay, .overlay-screen').forEach(n => n.remove());
    const gv = view.game;
    if (!gv) return;
    if (gv.dialogue) {
      const ov = el('div', 'dialog-overlay');
      const box = el('div', 'dialog-box');
      box.appendChild(el('h3', '', '💬 与 ' + gv.dialogue.npcName + ' 交谈'));
      box.appendChild(el('div', 'dg-greet', gv.dialogue.greet));
      for (const o of gv.dialogue.options) {
        const b = el('button', 'btn dialog-opt', o.text);
        b.disabled = !o.available;
        if (!o.available && o.hint) b.title = o.hint;
        b.onclick = () => net.send('game:dialogue', { optionId: o.id });
        box.appendChild(b);
      }
      const close = el('button', 'btn small dialog-opt', '离开');
      close.onclick = () => net.send('game:endturn'); // 关闭对话并结束
      box.appendChild(close);
      ov.appendChild(box);
      document.body.appendChild(ov);
    }
    // F-30：营地界面（短休进入）——篝火围坐场景 + 右侧行动（恢复/购买/回到冒险）
    if (gv.camp && gv.camp.active && gv.state === 'playing') {
      const ov = el('div', 'overlay-screen camp-screen');
      const scene = el('div', 'camp-scene');
      const cv = document.createElement('canvas');
      cv.width = 720; cv.height = 320;
      drawCampScene(cv, gv);
      scene.appendChild(cv);
      ov.appendChild(scene);
      const panel = el('div', 'camp-panel');
      panel.appendChild(el('h3', '', '🏕️ 营地休整'));
      const isOwner = gv.camp.ownerPid === store.pid;
      if (!isOwner) {
        panel.appendChild(el('div', 'muted', '队伍正在营地休整，等待 ' + gv.camp.ownerName + ' 行动…'));
      } else {
        panel.appendChild(el('div', 'muted', '短休剩余 ' + (gv.me.charges?.shortrest ?? 0) + ' 次 · 金币 ' + gv.me.gold));
        const restBtn = el('button', 'btn gold', '🍖 恢复生命值（消耗1次短休）');
        restBtn.style.width = '100%';
        restBtn.disabled = !(gv.me.charges?.shortrest > 0);
        restBtn.title = '掷生命骰恢复生命（5E短休规则）';
        restBtn.onclick = () => net.send('game:camp-rest');
        panel.appendChild(restBtn);
        if (gv.camp.merchant) {
          const shop = el('div', 'mt8');
          shop.appendChild(el('div', '', '🛒 路过的商人：'));
          const b1 = el('button', 'btn small', '🧪 治疗药水 50金');
          b1.disabled = gv.me.gold < 50;
          b1.onclick = () => net.send('game:camp-buy', { itemId: 'potion' });
          const b2 = el('button', 'btn small', '🧨 炼金火焰瓶 40金');
          b2.disabled = gv.me.gold < 40;
          b2.onclick = () => net.send('game:camp-buy', { itemId: 'flask' });
          shop.append(b1, b2);
          panel.appendChild(shop);
        } else {
          panel.appendChild(el('div', 'muted mt8', '这次营地里没有商人经过。'));
        }
        const leave = el('button', 'btn mt8', '🗺️ 回到冒险（位置不变）');
        leave.style.width = '100%';
        leave.onclick = () => net.send('game:camp-leave');
        panel.appendChild(leave);
      }
      ov.appendChild(panel);
      document.body.appendChild(ov);
    }
    // F-30：BOSS遭遇表决（视野无限，开战前全队表决；可逃跑——概率成功回营地）
    if (gv.bossVote && gv.bossVote.active && gv.state === 'playing' && !gv.win) {
      const ov = el('div', 'overlay-screen');
      const card = el('div', 'overlay-card boss-vote');
      card.appendChild(el('h2', '', '👑 ' + gv.bossVote.bossIcon + ' 遭遇 ' + gv.bossVote.bossName + '！'));
      card.appendChild(el('div', 'ov-text', gv.bossVote.bossName + ' 的视野无限——你们已被发现，战斗一触即发。开战前，全队必须表决：一起战斗，还是尝试逃跑？'));
      card.appendChild(el('div', 'muted mt8', '表决进度：' + gv.bossVote.agree + ' 人同意开战 · ' + gv.bossVote.flee + ' 人提议逃跑 · 共 ' + gv.bossVote.total + ' 名冒险者'));
      if (!gv.bossVote.myVote) {
        const btnRow = el('div', 'row mt16');
        btnRow.style.justifyContent = 'center';
        const fight = el('button', 'btn gold big', '⚔️ 同意开战');
        fight.onclick = () => net.send('game:boss-vote', { vote: 'agree' });
        const flee = el('button', 'btn big', '🏃 逃跑（约50%概率成功，成功则传送回营地）');
        flee.onclick = () => net.send('game:boss-vote', { vote: 'flee' });
        btnRow.append(fight, flee);
        card.appendChild(btnRow);
      } else {
        card.appendChild(el('div', 'ov-goal', gv.bossVote.myVote === 'agree' ? '✅ 你已同意开战——等待其他队友表决…' : '✅ 你已提议逃跑——命运正在掷骰…'));
      }
      ov.appendChild(card);
      document.body.appendChild(ov);
    }
    // 开场覆盖
    // R1-27：新增「全员确认门」（view.phase === 'confirm'）——门期间按钮变为可用的「确认开始」，
    // 并指名显示"还差谁未确认"；全员确认后（phase→playing）本机自动关闭覆盖层。门期间 game.state 仍为 'intro'。
    if (view.phase === 'confirm' || gv.state === 'intro' || (gv.state === 'playing' && !g.introSeen && gv.me?.goal)) {
      const ov = el('div', 'overlay-screen');
      const card = el('div', 'overlay-card');
      card.appendChild(el('h2', '', '⚔️ ' + view.room.dungeonName));
      card.appendChild(el('div', 'muted', view.room.personaName + '（AI DM）正在主持'));
      card.appendChild(el('div', 'ov-text mt8', gv.chapter.intro));
      card.appendChild(el('div', 'ov-text mt8', gv.dungeon.publicGoal.text));
      if (gv.me?.goal) {
        card.appendChild(el('div', 'ov-goal', '🔒 你的隐藏目标：「' + gv.me.goal.name + '」：' + gv.me.goal.text + '（仅自己可见，全员各自达成即可获胜）'));
      } else {
        card.appendChild(el('div', 'ov-goal', '📜 命运正在为你写下隐藏目标……'));
      }
      if (view.phase === 'confirm') {
        // R1-27：全员确认门。服务端持有确认状态（room.confirmed）；此处仅渲染与发消息。
        const members = view.members || [];
        const iConfirmed = g.confirmSent || !!members.find(m => m.isMe)?.confirmed;
        const pending = members.filter(m => !m.confirmed);
        if (iConfirmed) {
          card.appendChild(el('div', 'ov-goal', '✅ 你已确认隐藏目标，等待其他队友确认…' + (pending.length ? '还差：' + pending.map(m => m.name).join('、') : '即将开始…')));
        } else {
          const btn = el('button', 'btn gold big', '✅ 我已读完隐藏目标，确认开始');
          btn.onclick = () => { g.confirmSent = true; net.send('room:confirm'); };
          card.appendChild(btn);
          card.appendChild(el('div', 'muted mt8', pending.length > 1
            ? '全员确认后冒险才开始。还差 ' + pending.length + ' 位未确认：' + pending.map(m => m.name + (m.isMe ? '（你）' : '')).join('、')
            : '全员确认后冒险才开始。'));
        }
        // R1-27（team-lead 裁定补充）：门内踢人入口 —— 仅房主可见。
        // 缘由：门期间客户端停在游戏页（view:'game'），房主够不到房间页的「踢」按钮，
        // 若不在此处给入口，「主出口=房主踢人」在门期间不可达（只能干等超时）。
        // 复用既有 room:kick 协议（服务端 kickRoom 已处理 phase==='confirm'）。
        const isHost = view.room?.hostId === store.pid;
        const kickable = pending.filter(m => !m.isMe); // 房主不能踢自己
        if (isHost && kickable.length) {
          const kickRow = el('div', 'row mt8');
          kickRow.style.flexWrap = 'wrap';
          kickRow.style.justifyContent = 'center';
          kickRow.style.alignItems = 'center';
          kickRow.style.gap = '6px';
          kickRow.appendChild(el('div', 'muted', '房主可踢出未确认者：'));
          for (const m of kickable) {
            const kb = el('button', 'btn', '🚪 踢出 ' + m.name);
            kb.style.fontSize = '12px';
            kb.style.padding = '3px 10px';
            kb.onclick = () => net.send('room:kick', { targetPid: m.pid });
            kickRow.appendChild(kb);
          }
          card.appendChild(kickRow);
        }
      } else {
        const btn = el('button', 'btn gold big', gv.state === 'intro' ? '聆听命运的低语…' : '🎲 开始冒险！');
        if (gv.state === 'playing') {
          btn.onclick = () => { g.introSeen = true; ov.remove(); };
        } else {
          btn.disabled = true;
        }
        card.appendChild(btn);
      }
      ov.appendChild(card);
      document.body.appendChild(ov);
    }
    // 结算覆盖（R-9：附带自动生成的冒险卡片）
    if (gv.win && gv.state === 'ended') {
      const ov = el('div', 'overlay-screen');
      const card = el('div', 'overlay-card');
      const w = gv.win;
      const title = w.kind === 'defeat' ? '💀 冒险失败' : w.kind === 'hidden' ? '🔮 命运胜利' : '🏆 冒险胜利';
      card.appendChild(el('h2', '', title));
      card.appendChild(el('div', 'ov-text', w.reason));
      card.appendChild(el('div', 'muted mt8', '用时 ' + Math.round(w.duration / 60000) + ' 分钟'));
      // 请求AI DM评价（一次），返回后生成并自动保存冒险卡片
      if (!g.cardSent && gv.me) {
        g.cardSent = true;
        net.send('game:eval');
      }
      // R-11: 冒险结束时更新名册——阵亡角色标记为已死亡（永久禁战）；在世角色保留等级与经验（5E跨冒险继承）
      if (!g.rosterMarked && gv.me) {
        g.rosterMarked = true;
        if (gv.me.dead) markDeathByName(gv.me.name);
        else updateProgression(gv.me.name, gv.me.level, gv.me.xp);
      }
      const evalBox = el('div', 'adventure-card' + (g.cardEval ? '' : ' loading'));
      if (g.cardEval) {
        const e = g.cardEval;
        evalBox.appendChild(el('div', 'ac-title', '📇 冒险卡片'));
        evalBox.appendChild(el('div', 'ac-line', '剧本：《' + view.room.dungeonName + '》 · DM：' + view.room.personaName));
        const me = gv.me;
        const s = me.stats;
        evalBox.appendChild(el('div', 'ac-line', '主角：' + me.name + '（' + me.sheet.raceName + ' ' + me.sheet.className + ' Lv' + me.level + '）'));
        evalBox.appendChild(el('div', 'ac-line', '结局：' + (w.kind === 'defeat' ? '折戟沉沙' : '凯旋而归') + ' · 用时' + Math.round(w.duration / 60000) + '分钟'));
        const highs = [];
        if (s.damageDealt > 0) highs.push('输出' + s.damageDealt + '伤害');
        if (s.kills > 0) highs.push('击杀' + s.kills);
        if (s.crits > 0) highs.push('暴击' + s.crits + '次');
        if (s.healed > 0) highs.push('治疗' + s.healed);
        if (s.rescues.length) highs.push('救出' + s.rescues.length + '名NPC');
        if (s.goldEarned > 0) highs.push('斩获' + s.goldEarned + '金币');
        if (s.bossLastHit) highs.push('亲手终结黑蜘蛛');
        evalBox.appendChild(el('div', 'ac-line', '高光时刻：' + (highs.join(' · ') || '平安是福')));
        evalBox.appendChild(el('div', 'ac-rating', '评分 ' + e.rating.rank + '（' + e.rating.score + '分）'));
        evalBox.appendChild(el('div', 'ac-comment', '「' + e.comment + '」'));
        evalBox.appendChild(el('div', 'muted', '✅ 已自动收入你的冒险故事集（大厅可查看）'));
      } else {
        evalBox.appendChild(el('div', 'muted', '🖋 AI DM 正在为你的冒险撰写卡片…'));
      }
      card.appendChild(evalBox);
      const myGoal = gv.me?.goal;
      if (myGoal) {
        card.appendChild(el('div', 'ov-goal', '你的隐藏目标：「' + myGoal.name + '」：' + myGoal.text + (myGoal.status === 'confirmed' ? ' ✅ 已达成' : ' ❌ 未达成')));
      }
      const table = el('table', 'stat-table');
      for (const p of gv.players) {
        const s = p.stats;
        const tr = document.createElement('tr');
        tr.appendChild(el('td', '', p.sheet.icon + ' ' + p.name + (p.dead ? ' ✝' : '')));
        tr.appendChild(el('td', '', s ? ('伤害' + s.damageDealt + ' · 击杀' + s.kills + ' · 金币' + s.goldEarned) : ''));
        table.appendChild(tr);
      }
      card.appendChild(table);
      const btnRow = el('div', 'row mt16');
      btnRow.style.justifyContent = 'center';
      // R1-21：结束后的去向由每位玩家各自决定，互不联动（别人回房/离开不再改变你的界面）
      const stayBtn = el('button', 'btn', '🖼 留在结算界面');
      stayBtn.title = '留在这里查看你的冒险卡片；其他玩家的操作不会影响你';
      stayBtn.onclick = () => { net.send('room:stay'); toast('已选择留在结算界面，看完后随时可点「回到房间」'); };
      const backBtn = el('button', 'btn gold', '🏠 回到房间');
      backBtn.onclick = () => net.send('room:return');
      const leave2 = el('button', 'btn danger', '离开房间');
      leave2.onclick = () => net.send('room:leave');
      btnRow.append(stayBtn, backBtn, leave2);
      // R-23: 房主可下载本次冒险完整日志（含私密条目）用于报错自查
      if (store.pid === view.room.hostId) {
        const dlBtn = el('button', 'btn small', '📥 下载完整日志');
        dlBtn.title = '下载本次冒险的完整日志（含所有玩家的私密条目，仅房主可导出）';
        dlBtn.onclick = () => { net.send('game:log-export'); toast('⏳ 正在导出完整日志…'); };
        btnRow.appendChild(dlBtn);
      }
      card.appendChild(btnRow);
      card.appendChild(el('div', 'credits', '由 ' + view.room.personaName + ' 主持 · 规则书：5E D&D 新手套组'));
      ov.appendChild(card);
      document.body.appendChild(ov);
    }
    renderEventTree(); // F-24：事件树弹窗随快照保持打开并实时更新
  }

  // F-30：营地背景图（程序化像素场景：星空/篝火/围坐的冒险者）
  function drawCampScene(cv, gv) {
    const c2 = cv.getContext('2d');
    c2.imageSmoothingEnabled = false;
    const grad = c2.createLinearGradient(0, 0, 0, cv.height);
    grad.addColorStop(0, '#0e0c1e');
    grad.addColorStop(0.55, '#241c34');
    grad.addColorStop(0.56, '#3a2c1c');
    grad.addColorStop(1, '#241a12');
    c2.fillStyle = grad;
    c2.fillRect(0, 0, cv.width, cv.height);
    // ART-3-A1：星星位置/亮度改用确定性哈希（原 Math.random() 每帧重掷 ⇒ 基线不可复现）
    for (let i = 0; i < 40; i++) {
      const ra = hash2(i, 101, 7), rx = hash2(i, 102, 7), ry = hash2(i, 103, 7);
      c2.fillStyle = 'rgba(255,255,230,' + (0.2 + ra * 0.5).toFixed(2) + ')';
      c2.fillRect(Math.floor(rx * cv.width), Math.floor(ry * cv.height * 0.5), 2, 2);
    }
    const fx = cv.width / 2, fy = cv.height - 96;
    for (let k = 0; k < 6; k++) {
      c2.fillStyle = k % 2 ? '#6a4a2e' : '#5d4328';
      c2.fillRect(fx - 26 + k * 9, fy + 14, 8, 4);
    }
    const tt = reducedMotion ? 0 : (fixedTime !== null ? fixedTime : performance.now());
    const flick = Math.sin(tt / 400) * 3 + Math.sin(tt / 240) * 2;
    c2.fillStyle = '#e07030';
    c2.fillRect(fx - 9, fy - 22 + Math.floor(flick), 18, 22);
    c2.fillStyle = '#f0a040';
    c2.fillRect(fx - 4, fy - 16 + Math.floor(flick / 2), 9, 15);
    c2.fillStyle = '#ffe9a0';
    c2.fillRect(fx - 1, fy - 6, 3, 7);
    const glow = c2.createRadialGradient(fx, fy - 10, 4, fx, fy - 10, 110);
    glow.addColorStop(0, 'rgba(255,190,90,.32)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    c2.fillStyle = glow;
    c2.fillRect(fx - 110, fy - 120, 220, 230);
    const alive = gv.players.filter(p => !p.dead);
    const spots = alive.map((_, i) => {
      const a = Math.PI + (i / Math.max(1, alive.length - 1)) * Math.PI;
      return { x: fx + Math.cos(a) * 58, y: fy + 8 - Math.abs(Math.sin(a)) * 18 };
    });
    alive.forEach((p, i) => {
      const pe = gv.entities.find(e => e.eid === p.eid);
      if (!pe) return;
      const pal = spritePalette('player', null, p.sheet.colors || {});
      const spr = spriteToCanvas('player', null, pal, p.sheet.class, p.sheet.race, p.sheet.look || null);
      const s = spots[i] || spots[0];
      c2.drawImage(spr, s.x - 21, s.y - 24, 42, 47);
      c2.font = '11px sans-serif';
      c2.textAlign = 'center';
      c2.fillStyle = '#ffe9a8';
      c2.fillText(p.name.slice(0, 6), s.x, s.y - 29);
    });
  }

  // ---------- 自动游玩测试钩子 ----------
  window.__e2e = {
    view: () => g.view,
    cam: () => cameraPos(),
    // R1-19：只读访问器。断言「插值是否真的逐帧推进到归位」需要直接读 anim.x/y 与
    // moving/frame —— cam() 只是相机代理（且含边界钳制），无法直接证明 anim.x === e.x。
    // 纯只读、无副作用；仅供既有测试钩子 __e2e 使用。
    animOf: (eid) => {
      const a = g.anim.get(eid);
      return a ? { x: a.x, y: a.y, moving: a.moving, frame: a.frame, dir: a.dir || null } : null;
    },
    scale: () => SCALE,
    setAutoplay: (on) => { g.autoplay = on; autoBtn.classList.toggle('gold', on); net.send('game:autoplay', { on }); },
    debug: () => ({ autoplay: g.autoplay, paused: g.paused, pid: store.pid, turnPid: g.view?.game?.turn?.playerId, lastAction: g._lastAct || null }),
    step: () => {
      const gv = g.view?.game;
      if (!gv || gv.win) return null;
      const a = g.policy.decide(gv, store.pid);
      if (a) dispatchPolicyAction(a);
      return a;
    },
    clearPending: () => clearPending(),
    // R1-18：只读访问器。断言「点击不可通行格时是否给出可见反馈」需要直接读浮动文字队列
    // （画布上的浮动文字无法从 Node 侧稳定取证）。纯只读、无副作用；与 animOf 同源。
    floaters: () => g.floaters.map((f) => ({ x: f.x, y: f.y, text: f.text })),
    // ART-3-A1：冻结时间（默认 null=实时）。仅测试探针调用；**不新增任何游戏触发点**。
    setFixedTime: (ms) => { fixedTime = (ms === null || ms === undefined) ? null : Number(ms); },
    // ART-3-A1：只读——所有实体插值是否已收敛归位（「冻结时间」取证前等待稳定帧用）。
    // 与 animOf/floaters 同源：纯只读、无副作用。
    settled: () => {
      const gv = g.view?.game;
      if (!gv) return true;
      for (const e of gv.entities) {
        const a = g.anim.get(e.eid);
        if (!a) continue;
        if (a.moving || a.x !== e.x || a.y !== e.y) return false;
      }
      return true;
    },
    // ART-3-A1 §6.7/§9：光照模式读写（**仅供美术截图探针**在冻结时间下切换 full/dim/off，
    // 与 lightBtn 点击等价、纯客户端绘制层，不新增任何游戏触发点）。
    lightState: () => ({ mode: lightMode, vignette: vignetteOn }),
    setLightMode: (m) => { if (LIGHT_MODES.includes(m)) { lightMode = m; lightBtn.textContent = LIGHT_LABEL[m]; } },
    setVignette: (on) => { vignetteOn = !!on; vigBtn.textContent = vignetteOn ? '🌑 暗角·开' : '🌑 暗角·关'; },
    // ART-3-A1：仅供美术探针取证「§2.4 环境底 vs 可读性下限」的对比图（null=恢复内置下限）。
    setAmbientFloor: (n) => { ambientFloorOverride = (n === null || n === undefined) ? null : Number(n); },
  };

  // R-10: 生成高光时刻配图（程序化像素画：主角+最终BOSS同框）
  function makeHighlightArt(me, w) {
    try {
      const cv = document.createElement('canvas');
      cv.width = 96; cv.height = 64;
      const c2 = cv.getContext('2d');
      const grad = c2.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, '#14101f');
      grad.addColorStop(1, '#2a1c33');
      c2.fillStyle = grad;
      c2.fillRect(0, 0, 96, 64);
      c2.fillStyle = '#3a2c22';
      c2.fillRect(0, 52, 96, 12);
      c2.fillStyle = '#4a3a2c';
      c2.fillRect(0, 52, 96, 2);
      // ART-3-A1：同上——确定性哈希，保证同一冒险存档的高光配图可复现
      for (let i = 0; i < 16; i++) {
        const ra = hash2(i, 201, 7), rx = hash2(i, 202, 7), ry = hash2(i, 203, 7);
        c2.fillStyle = 'rgba(255,190,90,' + (0.1 + ra * 0.22).toFixed(2) + ')';
        c2.fillRect(Math.floor(rx * 96), Math.floor(ry * 48), 2, 2);
      }
      c2.imageSmoothingEnabled = false;
      const pal = spritePalette('player', 'human', me.sheet.colors || {});
      const pc = spriteToCanvas('player', 'human', pal, me.sheet.class, me.sheet.race);
      c2.drawImage(pc, 8, 10, 32, 36);
      const foeKey = w.kind === 'defeat' ? 'goblin' : (w.kind === 'hidden' ? 'giantspider' : 'nezznar');
      const fc = spriteToCanvas('monster', foeKey, spritePalette('monster', foeKey), null, null);
      c2.drawImage(fc, 56, 10, 32, 36);
      if (w.kind === 'defeat') {
        c2.fillStyle = 'rgba(120,10,10,.28)';
        c2.fillRect(0, 0, 96, 64);
      } else {
        c2.fillStyle = 'rgba(255,208,80,.14)';
        c2.fillRect(0, 0, 96, 64);
      }
      return cv.toDataURL('image/png');
    } catch (err) { return null; }
  }

  // R-9: 保存冒险卡片到故事集（localStorage）
  function saveAdventureCard(e) {
    try {
      const gv = g.view?.game;
      if (!gv || !gv.me) return;
      const me = gv.me, s = me.stats, w = gv.win;
      const highs = [];
      if (s.damageDealt > 0) highs.push('输出' + s.damageDealt + '伤害');
      if (s.kills > 0) highs.push('击杀' + s.kills + '名敌人');
      if (s.crits > 0) highs.push('暴击' + s.crits + '次');
      if (s.healed > 0) highs.push('治疗' + s.healed);
      if (s.rescues.length) highs.push('救出' + s.rescues.length + '名NPC');
      if (s.goldEarned > 0) highs.push('斩获' + s.goldEarned + '金币');
      if (s.bossLastHit) highs.push('亲手终结黑蜘蛛');
      const record = {
        id: Date.now() + '_' + Math.floor(Math.random() * 1e6),
        time: new Date().toLocaleString('zh-CN'),
        dungeon: g.view.room.dungeonName,
        persona: g.view.room.personaName,
        winKind: w.kind,
        duration: Math.round(w.duration / 60000),
        name: me.name,
        race: me.sheet.raceName,
        class: me.sheet.className,
        level: me.level,
        highlights: highs,
        rating: e.rating.rank,
        score: e.rating.score,
        comment: e.comment,
        art: makeHighlightArt(me, w), // R-10: 高光时刻配图
      };
      saveCard(record); // F-18：卡片存入当前账号的藏书室（未登录不保存）
    } catch (err) { /* 存储失败静默 */ }
  }

  renderSide();
  renderOverlays(view);
  // A long character form may leave the document scrolled; start the game at its heading.
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  // R1-23：挂载即按初始快照初始化模式（不再等"下一个服务端事件"）——
  // 覆盖"断线重连直接进冒险"的路径，使自动/手动标识与驱动在首帧即正确。
  initModeOnce(view);
  return {
    update,
    onLogExport: (m) => {
      // R-23: 触发浏览器下载完整日志文件
      try {
        const blob = new Blob([m.text], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = m.filename || '冒险日志.txt';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('✅ 完整日志已下载：' + m.filename);
      } catch (e2) { toast('日志下载失败，请稍后重试', true); }
    },
    onEval: (e) => {
      g.cardEval = e;
      saveAdventureCard(e);
      renderOverlays(g.view);
    },
    unmount() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf); cancelAnimationFrame(resizeRaf);
      clearInterval(autoTicker); clearInterval(clockTimer); clearInterval(campTicker);
      document.removeEventListener('keydown', onKeyDown);
      motionQuery.removeEventListener('change', onMotionChange);
      window.removeEventListener('resize', resize);
      if (resizeObserver) resizeObserver.disconnect();
      window.__e2e = null;
    },
  };
}
