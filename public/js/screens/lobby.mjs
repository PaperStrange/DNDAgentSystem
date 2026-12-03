// 大厅：昵称 / 房间列表 / 创建房间（选副本+12位AI DM人设） / 加入房间 / 冒险者名册
import { store, el, toast, loadErrLog, clearErrLog, loadCards, deleteCard } from '../app.mjs';
import { loadRoster } from '../roster.mjs';
import { getLegacyArchive } from '../identity-storage.mjs';
import { portraitUrl } from '../portraits.mjs';
import { RACES, CLASSES } from '../../shared/char-defs.mjs';

export function mountLobby(root, view) {
  const net = store.net;
  let selPersona = null, selDungeon = null;

  const box = el('div', 'screen-lobby');
  const head = el('div', 'lobby-head');
  const title = el('div', 'lobby-title');
  title.innerHTML = '🎲 骰与篝火<small>AI DM · 像素跑团 · 凡杜尔失落矿坑</small>';
  head.appendChild(title);
  // 账户系统：登录/注册（单点登录）+ 登录弹窗风格与大厅一致
  const acctBox = el('div', 'account-box');
  const renderAccount = () => {
    acctBox.innerHTML = '';
    // S3-1：服务器地址入口（PWA/原生壳可切换指向的房主电脑）
    try {
      const srv = localStorage.getItem('dnd_server') || (net.server || '');
      if (srv) {
        const host = srv.replace(/^https?:\/\//, '');
        const sb = el('button', 'btn small', '🔌 ' + host);
        sb.title = '当前连接的服务器（点击可切换，需与房主电脑同一局域网）';
        sb.onclick = () => {
          const v = prompt('输入游戏服务器地址（房主电脑的 IP:端口）', host);
          if (v === null) return;
          if (net.setServer(v)) { toast('🔌 正在连接 ' + v + ' …'); setTimeout(() => location.reload(), 900); }
        };
        acctBox.appendChild(sb);
      }
    } catch (e) { /* ignore */ }
    if (store.account) {
      acctBox.appendChild(el('span', 'acct-name', '👤 ' + store.account));
      const out = el('button', 'btn small', '退出登录');
      out.title = '退出当前账号（单点登录：新登录会挤掉旧会话）';
      out.onclick = () => net.logout();
      acctBox.appendChild(out);
    } else {
      const btn = el('button', 'btn primary', '🔑 登录 / 注册');
      btn.onclick = () => openLoginModal('login');
      acctBox.appendChild(btn);
    }
  };
  head.appendChild(acctBox);
  box.appendChild(head);
  renderAccount(); // 挂载即渲染账户栏：登出后按钮立即可见（否则要等下一张快照才出现）

  // 登录/注册弹窗（通用表单格式，沿用大厅暗色面板风格）
  let loginModal = null;
  function openLoginModal(tab = 'login') {
    if (loginModal) { loginModal.remove(); loginModal = null; }
    const ov = el('div', 'dialog-overlay');
    loginModal = ov;
    const dbox = el('div', 'dialog-box');
    dbox.appendChild(el('h3', '', '🔑 ' + (tab === 'login' ? '登录账号' : '注册账号')));
    const seg = el('div', 'seg-row');
    const tabL = el('button', 'seg-btn' + (tab === 'login' ? ' sel' : ''), '登录');
    tabL.onclick = () => openLoginModal('login');
    const tabR = el('button', 'seg-btn' + (tab === 'register' ? ' sel' : ''), '注册');
    tabR.onclick = () => openLoginModal('register');
    seg.append(tabL, tabR);
    dbox.appendChild(seg);
    const uInput = el('input', 'auth-input');
    uInput.placeholder = '用户名（2~20位，可用中文）';
    uInput.maxLength = 20;
    const pInput = el('input', 'auth-input');
    pInput.type = 'password';
    pInput.placeholder = '密码（4~64位）';
    pInput.maxLength = 64;
    const err = el('div', 'auth-err', '');
    const submit = el('button', 'btn gold', tab === 'login' ? '登 录' : '注 册');
    submit.style.width = '100%';
    const doAuth = () => {
      const u = uInput.value.trim();
      const p = pInput.value;
      if (!u) { err.textContent = '⚠️ 请输入用户名'; return; }
      if (!p) { err.textContent = '⚠️ 请输入密码'; return; }
      err.textContent = '⏳ 正在' + (tab === 'login' ? '登录' : '注册') + '…';
      submit.disabled = true;
      net.login(u, p, tab === 'register');
    };
    submit.onclick = doAuth;
    pInput.onkeydown = (e) => { if (e.key === 'Enter') doAuth(); };
    dbox.append(uInput, pInput, err, submit);
    dbox.appendChild(el('div', 'muted mt8', tab === 'login' ? '单点登录：同一账号在新位置登录会挤掉旧连接。' : '注册后自动登录。密码经加密哈希仅存于房主电脑，不会外发。'));
    ov.appendChild(dbox);
    document.body.appendChild(ov);
    uInput.focus();
  }

  const grid = el('div', 'lobby-grid');

  // 左侧：房间列表 + 加入（看板式模块间距）
  const left = el('div', 'lobby-left');
  // F-19：在线人数卡片——数字=同一局域网的Unique IP数（服务端实时统计）
  const onlinePanel = el('div', 'panel online-panel');
  const onlineNum = el('span', 'online-num', '0');
  const onlineBox = el('div', 'spread');
  onlineBox.appendChild(el('span', '', '🌐 在线冒险者'));
  onlineBox.appendChild(onlineNum);
  onlinePanel.appendChild(onlineBox);
  onlinePanel.appendChild(el('div', 'muted', '数字为同一局域网内的设备数（Unique IP）'));
  onlineNum.textContent = String(view.online ?? 0);
  left.appendChild(onlinePanel);
  const joinBox = el('div', 'join-box');
  const codeInput = el('input', '');
  codeInput.placeholder = '房间码，如 AB3CD';
  codeInput.maxLength = 5;
  const joinBtn = el('button', 'btn gold', '加入房间');
  joinBtn.onclick = () => { const c = codeInput.value.trim().toUpperCase(); if (c) net.send('lobby:join', { code: c }); };
  joinBox.append(codeInput, joinBtn);
  left.appendChild(joinBox);
  const roomList = el('div', 'room-list');
  if (!view.rooms.length) roomList.appendChild(el('div', 'panel muted', '暂无进行中的房间，创建一间吧！'));
  for (const r of view.rooms) {
    const card = el('div', 'panel room-card');
    const rcL = el('div', 'rc-left');
    rcL.appendChild(el('b', '', r.code));
    rcL.appendChild(el('span', '', r.hostName + ' 的房间'));
    rcL.appendChild(el('div', 'rc-dim', '《' + r.dungeonName + '》 · DM：' + r.personaName + ' · ' + (r.phase === 'prepare' ? '准备中' : '游戏中')));
    card.appendChild(rcL);
    const rcR = el('div', 'rc-dim', r.members + '/' + r.max + ' 人');
    card.appendChild(rcR);
    if (r.phase === 'prepare') {
      const btn = el('button', 'btn small', '加入');
      btn.onclick = () => net.send('lobby:join', { code: r.code });
      card.appendChild(btn);
    }
    roomList.appendChild(card);
  }
  left.appendChild(roomList);

  // R-10: 冒险故事集——藏书室样式（书架展示书籍，点开书籍查看评语+高光时刻配图）
  // F-18：藏书室与账号绑定——未登录时展示内容为空
  const storyPanel = el('div', 'panel');
  storyPanel.appendChild(el('h4', '', '📖 冒险故事集（藏书室）'));
  const storyCount = el('div', 'muted', '');
  const refreshCount = () => {
    if (!store.account) { storyCount.textContent = '藏书室与账号绑定：登录后才会展示属于你的冒险传记。'; return; }
    const n = loadCards().length;
    storyCount.textContent = n ? '书架上有 ' + n + ' 本冒险传记，点击进入藏书室翻阅。' : '暂无冒险记录。完成一场冒险后，AI DM 会自动为你撰写传记并收入藏书室。';
  };
  refreshCount();
  storyPanel.appendChild(storyCount);
  const enterBtn = el('button', 'btn gold', '🚪 进入藏书室');
  enterBtn.style.width = '100%';
  enterBtn.onclick = () => { if (!store.account) { openLoginModal('login'); return; } openLibrary(); };
  storyPanel.appendChild(enterBtn);
  left.appendChild(storyPanel);

  const legacyArchive = getLegacyArchive();
  if (legacyArchive) {
    const archivePanel = el('div', 'panel');
    archivePanel.appendChild(el('h4', '', '旧版本地资料归档'));
    archivePanel.appendChild(el('p', 'muted', '这台设备上留有旧版角色或冒险记录，已单独保留。旧资料没有可靠的账号与服务器归属，不会自动加入当前名册。'));
    const exportBtn = el('button', 'btn mt8', '下载旧资料归档');
    exportBtn.onclick = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(legacyArchive, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'dnd-legacy-local-archive.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    archivePanel.appendChild(exportBtn);
    left.appendChild(archivePanel);
  }

  // 藏书室：书架 + 书籍翻开详情
  function openLibrary() {
    const cards = loadCards();
    const ov = el('div', 'overlay-screen library');
    const wrap = el('div', 'library-wrap');
    const head = el('div', 'library-head');
    head.appendChild(el('h2', '', '📖 冒险藏书室'));
    const close = el('button', 'btn small', '✕ 关闭');
    close.onclick = () => ov.remove();
    head.appendChild(close);
    wrap.appendChild(head);
    const shelf = el('div', 'shelf');
    if (!cards.length) {
      shelf.appendChild(el('div', 'muted', '书架上空空如也。完成一场冒险后，你的传记会自动出现在这里。'));
    }
    const rankColor = { S: '#e8c15a', A: '#d05a4a', B: '#6a8ad0', C: '#7ec97a', D: '#8a86a0' };
    for (const c of cards) {
      const book = el('div', 'book');
      book.style.background = 'linear-gradient(180deg, ' + (rankColor[c.rating] || '#8a86a0') + ' 0%, ' + (rankColor[c.rating] || '#8a86a0') + ' 14%, #241f30 15%, #2a2438 90%, #1a1626 100%)';
      const spine = el('div', 'book-spine', (c.winKind === 'defeat' ? '💀' : '🏆') + ' ' + c.name);
      spine.title = '《' + c.dungeon + '》· ' + c.name + ' · ' + c.rating + c.score + '分';
      book.appendChild(spine);
      book.onclick = () => openBook(c, ov);
      shelf.appendChild(book);
    }
    wrap.appendChild(shelf);
    ov.appendChild(wrap);
    document.body.appendChild(ov);
  }

  function openBook(c, parent) {
    const ov = el('div', 'overlay-screen book-open-overlay');
    const book = el('div', 'book-open');
    const pageL = el('div', 'book-page left');
    pageL.appendChild(el('h3', '', (c.winKind === 'defeat' ? '💀 折戟沉沙' : '🏆 凯旋而归') + ' · 《' + c.dungeon + '》'));
    pageL.appendChild(el('div', 'muted', c.time + ' · DM：' + c.persona + ' · 用时' + c.duration + '分钟'));
    pageL.appendChild(el('div', 'bp-line', '主角：' + c.name + '（' + c.race + ' ' + c.class + ' Lv' + c.level + '）'));
    pageL.appendChild(el('div', 'bp-line', '评分：' + c.rating + '（' + c.score + '分）'));
    const hl = el('div', 'bp-line');
    hl.appendChild(el('b', '', '高光时刻：'));
    hl.appendChild(document.createTextNode((c.highlights || []).join(' · ') || '平安是福'));
    pageL.appendChild(hl);
    const cm = el('div', 'book-comment');
    cm.appendChild(el('div', 'bc-label', 'DM 评语'));
    cm.appendChild(el('div', '', '「' + (c.comment || '这段冒险已成传说。') + '」'));
    pageL.appendChild(cm);
    book.appendChild(pageL);
    const pageR = el('div', 'book-page right');
    pageR.appendChild(el('div', 'bc-label', '高光时刻 · 纪念画'));
    if (c.art) {
      const img = document.createElement('img');
      img.src = c.art;
      img.className = 'book-art';
      pageR.appendChild(img);
    } else {
      pageR.appendChild(el('div', 'book-art placeholder muted', '（这本传记来自旧版本，暂无配画）'));
    }
    book.appendChild(pageR);
    ov.appendChild(book);
    const btnRow = el('div', 'row book-btns');
    const back = el('button', 'btn', '📚 回到书架');
    back.onclick = () => ov.remove();
    const del = el('button', 'btn small danger', '🗑 删除这本传记');
    del.onclick = () => {
      deleteCard(c.id); // F-18：按账号删除
      ov.remove();
      parent.remove();
      refreshCount();
      openLibrary();
    };
    btnRow.append(back, del);
    ov.appendChild(btnRow);
    document.body.appendChild(ov);
  }

  // R-11: 冒险者名册（已保存车卡 + 角色状态，阵亡角色禁战）
  const rosterPanel = el('div', 'panel');
  rosterPanel.appendChild(el('h4', '', '🧙 冒险者名册'));
  const rosterBox = el('div', 'story-list');
  const renderRoster = () => {
    rosterBox.innerHTML = '';
    const list = loadRoster();
    if (!list.length) {
      rosterBox.appendChild(el('div', 'muted', '暂无已保存的角色。进入房间完成车卡后会自动收入名册；角色阵亡后将被标记为「已阵亡」并禁止再次出战。'));
      return;
    }
    for (const e of list) {
      const item = el('div', 'story-item' + (e.status === 'dead' ? ' dead' : ''));
      // S2-1：名册展示层接入种族定稿立绘缩略图（加载失败自动移除，不阻塞名册）
      const purl = portraitUrl(e.raceId);
      if (purl) {
        const thumb = el('img', 'roster-thumb');
        thumb.alt = '';
        thumb.onerror = () => thumb.remove();
        thumb.src = purl;
        item.appendChild(thumb);
      }
      const head = el('div', 'spread');
      const rn = RACES.find(r => r.id === e.raceId)?.name || e.raceId;
      const cn = CLASSES.find(c => c.id === e.classId)?.name || e.classId;
      head.appendChild(el('div', '', (e.status === 'dead' ? '☠️ ' : '🧙 ') + e.name + '（' + rn + '·' + cn + '）'));
      head.appendChild(el('span', 'badge' + (e.status === 'dead' ? '' : ' gold'), e.status === 'dead' ? '已阵亡' : '在世'));
      item.appendChild(head);
      const lvTxt = (e.level > 1 || e.xp > 0) ? (' · Lv' + (e.level || 1) + ' · 经验' + (e.xp || 0)) : '';
      item.appendChild(el('div', 'muted', new Date(e.updatedAt).toLocaleString('zh-CN') + lvTxt + (e.status === 'dead' ? ' · 该角色已无法参与新的冒险' : ' · 可在房间车卡界面读取')));
      rosterBox.appendChild(item);
    }
  };
  rosterPanel.appendChild(rosterBox);
  renderRoster();
  left.appendChild(rosterPanel);

  // R-23: 本机报错自查面板（未捕获错误自动记录，可查看/清空）
  const errPanel = el('div', 'panel');
  const errHead = el('div', 'spread');
  errHead.appendChild(el('h4', '', '🛠 本机报错自查'));
  const errToggle = el('button', 'btn small', '展开');
  errToggle.onclick = () => {
    if (errBox.style.display === 'none') {
      renderErrBox();
      errBox.style.display = '';
      errToggle.textContent = '收起';
    } else {
      errBox.style.display = 'none';
      errToggle.textContent = '展开';
    }
  };
  errHead.appendChild(errToggle);
  errPanel.appendChild(errHead);
  const errBox = el('div', 'err-box');
  errBox.style.display = 'none';
  const renderErrBox = () => {
    errBox.innerHTML = '';
    const list = loadErrLog();
    if (!list.length) {
      errBox.appendChild(el('div', 'muted', '暂无记录。未捕获的脚本/异步错误会自动记录在这里，供报错时自查。'));
      return;
    }
    for (const e of list) {
      const row = el('div', 'err-item');
      row.appendChild(el('div', 'muted', e.t + ' · ' + e.src));
      row.appendChild(el('div', '', e.msg));
      errBox.appendChild(row);
    }
    const clear = el('button', 'btn small danger mt8', '清空记录');
    clear.onclick = () => { clearErrLog(); renderErrBox(); };
    errBox.appendChild(clear);
  };
  errPanel.appendChild(errBox);
  left.appendChild(errPanel);
  grid.appendChild(left);

  // 右侧：创建房间
  const right = el('div', 'create-box panel');
  right.appendChild(el('h3', '', '⚔️ 创建房间'));
  const dg = view.dungeons[0];
  selDungeon = dg.id;
  const dc = el('div', 'panel dungeon-card');
  dc.appendChild(el('b', '', dg.icon + ' 《' + dg.name + '》'));
  dc.appendChild(el('div', 'dc-desc', dg.desc));
  dc.appendChild(el('div', 'dc-desc', dg.publicGoal));
  right.appendChild(dc);
  right.appendChild(el('h4', '', '选择你的AI DM（' + view.personas.length + '位人设）'));
  const pg = el('div', 'persona-grid');
  for (const p of view.personas) {
    const card = el('button', 'persona-card');
    card.type = 'button';
    card.setAttribute('aria-pressed', 'false');
    const pcHead = el('div', 'pc-head');
    pcHead.appendChild(el('span', 'pc-avatar', p.avatar));
    const pcInfo = el('div', '');
    pcInfo.appendChild(el('div', 'pc-name', p.name));
    pcInfo.appendChild(el('div', 'pc-title', p.title));
    pcHead.appendChild(pcInfo);
    card.appendChild(pcHead);
    card.appendChild(el('div', 'pc-tag', '“' + p.tagline + '”'));
    const stats = el('div', 'pc-stats');
    stats.appendChild(el('span', '', '规则' + '★'.repeat(p.stats.strict)));
    stats.appendChild(el('span', '', '难度' + '★'.repeat(p.stats.difficulty)));
    stats.appendChild(el('span', '', '戏剧' + '★'.repeat(p.stats.drama)));
    card.appendChild(stats);
    card.onclick = () => {
      selPersona = p.id;
      pg.querySelectorAll('.persona-card').forEach(c => { c.classList.remove('sel'); c.setAttribute('aria-pressed', 'false'); });
      card.classList.add('sel');
      card.setAttribute('aria-pressed', 'true');
      createBtn.disabled = false;
    };
    pg.appendChild(card);
  }
  right.appendChild(pg);
  const createBtn = el('button', 'btn gold big mt8', '创建房间并成为房主');
  createBtn.title = '选择上方的AI DM人设后创建房间（房主可踢人）';
  createBtn.style.width = '100%';
  createBtn.disabled = true;
  createBtn.onclick = () => {
    if (!store.account) { openLoginModal('login'); return; }
    if (!selPersona) return;
    net.send('lobby:create', { dungeonId: selDungeon, personaId: selPersona });
  };
  right.appendChild(createBtn);
  grid.appendChild(right);
  box.appendChild(grid);
  root.appendChild(box);

  function renderRooms(v) {
    roomList.innerHTML = '';
    if (!v.rooms.length) roomList.appendChild(el('div', 'panel muted', '暂无进行中的房间，创建一间吧！'));
    for (const r of v.rooms) {
      const card = el('div', 'panel room-card');
      const rcL = el('div', 'rc-left');
      rcL.appendChild(el('b', '', r.code));
      rcL.appendChild(el('span', '', r.hostName + ' 的房间'));
      rcL.appendChild(el('div', 'rc-dim', '《' + r.dungeonName + '》 · DM：' + r.personaName + ' · ' + (r.phase === 'prepare' ? '准备中' : '游戏中')));
      card.appendChild(rcL);
      const rcR = el('div', 'rc-dim', r.members + '/' + r.max + ' 人');
      card.appendChild(rcR);
      if (r.phase === 'prepare') {
        const btn = el('button', 'btn small', '加入');
        btn.onclick = () => net.send('lobby:join', { code: r.code });
        card.appendChild(btn);
      }
      roomList.appendChild(card);
    }
  }
  // 登录弹窗自动弹出（每次会话首次）；登录成功后关闭并刷新账户栏
  if (!store.account && !sessionStorage.getItem('auth_prompted')) {
    sessionStorage.setItem('auth_prompted', '1');
    openLoginModal('login');
  }
  return {
    update(v) { renderRooms(v); renderAccount(); onlineNum.textContent = String(v.online ?? 0); refreshCount(); },
    onAuthOk() { if (loginModal) { loginModal.remove(); loginModal = null; } renderAccount(); refreshCount(); },
    onAuthError(msg) {
      if (!loginModal) openLoginModal('login');
      const errEl = loginModal.querySelector('.auth-err');
      if (errEl) errEl.textContent = '⚠️ ' + msg;
      const sb = loginModal.querySelector('.btn.gold');
      if (sb) sb.disabled = false;
    },
  };
}
