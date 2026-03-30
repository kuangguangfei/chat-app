/**
 * 大富翁多人对战功能
 * 支持邀请好友实时对战
 */

// 游戏房间管理
let gameRoom = {
  id: null,
  host: null,
  players: [],
  status: 'waiting', // waiting/playing/finished
  maxPlayers: 4
};

// 当前游戏是否多人模式（使用 window. 确保全局可访问）
window.isMultiplayerMode = false;

// 待邀请好友ID（创建房间后自动邀请）
let pendingInviteFriendId = null;

// 已邀请好友ID集合（避免重复邀请）
let invitedFriendIds = new Set();

// 默认头像图片（base64）
const DEFAULT_AVATAR_BASE64 = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMjAiIGN5PSIyMCIgcj0iMjAiIGZpbGw9IiMzYjgyZjYiLz4KPHN2ZyB4PSI4IiB5PSI4IiB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPgo8cGF0aCBkPSJNMTIgMTJDOTM0NSAxMiA4IDkuMzE0NSA4IDZTOEYzMTQ1IDYgNiA2UzYgOS4zMTQ1IDYgMTJTNiAxOC4zMTQ1IDEyIDE4LjMxNDUgMTIgMTJaIi8+Cjwvc3ZnPgo8L3N2Zz4=';

// 确保头像URL是完整的
function getFullAvatarUrl(avatar) {
  if (!avatar) return DEFAULT_AVATAR_BASE64;
  // 如果已经是完整URL或data URI，直接返回
  if (avatar.indexOf('http') === 0 || avatar.indexOf('data:') === 0) {
    return avatar;
  }
  // 如果是相对路径（以/开头），拼接成完整URL
  if (avatar.indexOf('/') === 0) {
    return window.location.origin + avatar;
  }
  // 其他情况，假设是相对路径，添加/
  return window.location.origin + '/' + avatar;
}

// 多人游戏状态（覆盖单机版的gameState）
let multiplayerGameState = null;

// 是否已经初始化（防止重复初始化）
let isMultiplayerInitialized = false;

// 初始化多人游戏
function initMultiplayerGame() {
  if (isMultiplayerInitialized) return;
  
  if (!socket) return;
  
  isMultiplayerInitialized = true;
  

  
  // ===== 房间管理事件 =====
  
  // 监听游戏邀请
  socket.on('monopoly_invite', (data) => {

    showInviteNotification(data);
  });
  
  // 监听邀请发送成功
  socket.on('monopoly_invite_sent', (data) => {

    showToast('✅ 邀请已发送给对方', 'success');
  });
  
  // 监听房间创建成功
  socket.on('monopoly_room_created', (data) => {

    if (data.room) {
      gameRoom = {
        ...gameRoom,
        ...data.room
      };
    }
  });
  
  // 监听成功加入房间
  socket.on('monopoly_joined_room', (data) => {

    if (data.room) {
      gameRoom = {
        id: data.room.id,
        host: data.room.host,
        players: data.room.players.map(p => ({
          id: p.id,
          name: p.name,
          avatar: getFullAvatarUrl(p.avatar),
          color: p.color,
          isHost: p.isHost,
          isReady: p.isReady
        })),
        status: data.room.status,
        maxPlayers: data.room.maxPlayers
      };
      window.isMultiplayerMode = true;
      // 显示邀请面板
      showInvitePanel();
    }
  });
  
  // 监听玩家加入（广播给房间内其他人）
  socket.on('monopoly_player_joined', (data) => {

    handlePlayerJoin(data);
  });
  
  // 监听玩家离开
  socket.on('monopoly_player_left', (data) => {

    handlePlayerLeave(data);
  });
  
  // 监听房主变更
  socket.on('monopoly_host_changed', (data) => {

    handleHostChanged(data);
  });
  
  // 监听游戏开始
  socket.on('monopoly_game_started', (data) => {

    startMultiplayerGame(data);
  });
  
  // ===== 游戏过程事件 =====
  
  socket.on('monopoly_dice_rolled', handleDiceRolled);
  socket.on('monopoly_position_update', handlePositionUpdate);
  socket.on('monopoly_pass_start', handlePassStart);
  socket.on('monopoly_can_buy', handleCanBuy);
  socket.on('monopoly_property_bought', handlePropertyBought);
  socket.on('monopoly_rent_paid', handleRentPaid);
  socket.on('monopoly_house_built', handleHouseBuilt);
  socket.on('monopoly_turn_changed', handleTurnChanged);
  socket.on('monopoly_card_drawn', handleCardDrawn);
  socket.on('monopoly_tax_paid', handleTaxPaid);
  socket.on('monopoly_go_to_jail', handleGoToJail);
  socket.on('monopoly_bankrupt', handleBankrupt);
  socket.on('monopoly_game_ended', handleGameEnded);
  
  // 监听拒绝邀请
  socket.on('monopoly_invite_rejected', (data) => {

    showToast('❌ 对方拒绝了邀请', 'info');
  });
  
  // 监听错误
  socket.on('monopoly_error', (data) => {
    const message = data && data.message ? data.message : '未知错误';
    if (typeof showToast === 'function') showToast('❌ ' + message, 'error');
    if (isMultiplayerMode && gameRoom && gameRoom.status === 'playing' && typeof gameState !== 'undefined' && gameState.players && gameState.players.length) {
      const idx = typeof gameState.currentPlayer === 'number' ? gameState.currentPlayer : 0;
      const cur = gameState.players[idx];
      if (cur && currentUser && String(cur.id) === String(currentUser.id)) {
        $('#mp-dice-btn').prop('disabled', false);
      }
    }
  });

  socket.on('monopoly_own_property', (data) => {
    if (!isMultiplayerMode) return;
    addLog(`${data.playerName} 回到自己的「${data.cellName || ''}」`, 'system');
    if (typeof showToast === 'function' && currentUser && String(data.playerId) === String(currentUser.id)) {
      showToast('已停在自己的地产上', 'info');
    }
  });

  socket.on('monopoly_visit_jail', (data) => {
    if (typeof showToast === 'function') {
      showToast(`${data.playerName} 参观监狱（不进狱）`, 'info');
    }
    addLog(`⛓️ ${data.playerName} 只是参观监狱`, 'system');
  });

  socket.on('monopoly_in_jail', (data) => {
    if (typeof showToast === 'function') {
      showToast(`${data.playerName} 在监狱中，剩余 ${data.remainingTurns} 回合`, 'info');
    }
  });

  socket.on('monopoly_player_offline', (data) => {
    if (typeof showToast === 'function') {
      showToast(`「${data.playerName}」断线，可继续等待重连`, 'warning');
    }
    addLog(`📴 ${data.playerName} 暂时离线`, 'system');
  });
  
  // 点击格子显示信息（仅查看，不触发购买）
  $(document).on('click', '.mp-cell', function() {
    if (!isMultiplayerMode || !gameRoom || gameRoom.status !== 'playing') return;
    const cellId = $(this).data('id');
    const cell = BOARD_CELLS.find(c => c.id == cellId);
    if (!cell) return;
    
    const owner = cell.owner != null ? gameState.players.find(p => String(p.id) === String(cell.owner)) : null;
    const ownerText = owner ? `所有者: ${owner.name}` : '未出售';
    const houseText = (cell.houses >= 5) ? '（酒店）' : (cell.houses > 0 ? `（${cell.houses} 间房）` : '');
    if (typeof showToast === 'function') {
      showToast(`${cell.name} · ${ownerText}${houseText}`, 'info');
    }
  });
  

  
  // 检查URL是否有加入游戏参数
  checkUrlForGameInvite();
}

// 检查URL是否有游戏邀请
function checkUrlForGameInvite() {
  const urlParams = new URLSearchParams(window.location.search);
  const joinGameId = urlParams.get('joinGame');
  
  if (joinGameId) {

    
    // 清除URL参数
    if (window.history.replaceState) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    
    // 等待socket连接和用户信息加载
    waitForConnectionAndUser(() => {

      $('#monopoly-launcher').removeClass('hidden');
      joinGameRoom(joinGameId);
    });
  }
}

// 等待socket连接和用户登录
function waitForConnectionAndUser(callback, maxAttempts = 30) {
  let attempts = 0;
  
  // 显示加载提示
  showJoinLoading();
  
  const check = () => {
    attempts++;

    
    if (socket && socket.connected && currentUser && currentUser.id) {

      hideJoinLoading();
      callback();
      return;
    }
    
    if (attempts >= maxAttempts) {
      hideJoinLoading();
      alert('❌ 加入游戏失败：网络连接超时或用户未登录');
      return;
    }
    
    setTimeout(check, 500);
  };
  
  check();
}

// 显示加入游戏加载提示
function showJoinLoading() {
  // 如果游戏界面还没打开，先显示加载遮罩
  if ($('#monopoly-launcher').hasClass('hidden')) {
    const $loading = $(`
      <div id="mp-join-loading" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.8); z-index: 9999; display: flex; align-items: center; justify-content: center; flex-direction: column;">
        <div style="font-size: 64px; margin-bottom: 20px;">🏛️</div>
        <div style="color: #fff; font-size: 18px; font-weight: 600;">正在加入大富翁游戏...</div>
        <div style="color: rgba(255,255,255,0.6); font-size: 14px; margin-top: 8px;">请稍候</div>
      </div>
    `);
    $('body').append($loading);
  }
}

// 隐藏加入游戏加载提示
function hideJoinLoading() {
  $('#mp-join-loading').remove();
}

// 显示邀请通知
function showInviteNotification(data) {
  const { from, fromName, roomId } = data;
  
  // 创建自定义弹窗替代 confirm
  const $modal = $('#mp-modal');
  $modal.removeClass('hidden');
  
  $modal.find('.mp-modal-title').text('🎮 游戏邀请');
  const safeName = typeof escapeHtml === 'function' ? escapeHtml(fromName || '好友') : String(fromName || '好友');
  $modal.find('.mp-modal-content').html(`
    <div style="text-align: center; padding: 20px;">
      <div style="font-size: 48px; margin-bottom: 16px;">🏛️</div>
      <h3 style="color: #fff; margin-bottom: 8px;">${safeName} 邀请你玩大富翁！</h3>
      <p style="color: rgba(255,255,255,0.6);">是否加入游戏？</p>
    </div>
  `);
  
  $modal.find('.mp-modal-btn.confirm')
    .text('✅ 接受邀请')
    .off('click')
    .on('click', () => {
      $('#monopoly-launcher').removeClass('hidden');
      joinGameRoom(roomId);
      hideModal();
    });
  
  $modal.find('.mp-modal-btn.cancel')
    .text('❌ 拒绝')
    .off('click')
    .on('click', () => {
      socket.emit('monopoly_invite_reject', {
        roomId,
        to: from,
        from: currentUser.id
      });
      hideModal();
    });
}

// 创建游戏房间
function createGameRoom() {
  if (!ensureLoggedIn()) return;

  if (typeof isMultiplayerMode !== 'undefined' && !isMultiplayerMode && typeof gameState !== 'undefined' && gameState.isActive) {
    if (typeof showToast === 'function') showToast('请先点击「退出」结束单机对局，再开多人房间', 'warning');
    return;
  }

  if (gameRoom.id && gameRoom.status === 'waiting') {
    $('#monopoly-launcher').removeClass('hidden');
    showInvitePanel();
    if (typeof showToast === 'function') showToast('你已在房间中，可继续邀请好友', 'info');
    return;
  }
  if (gameRoom.id && gameRoom.status === 'playing') {
    $('#monopoly-launcher').removeClass('hidden');
    if (typeof showToast === 'function') showToast('当前对局进行中，请先退出游戏', 'info');
    return;
  }
  
  const roomId = 'mono_' + Date.now();
  
  gameRoom = {
    id: roomId,
    host: currentUser.id,
    players: [{
      id: currentUser.id,
      name: currentUser.nickname || currentUser.username,
      avatar: getFullAvatarUrl(currentUser.avatar),
      color: '#3b82f6',
      isHost: true,
      isReady: true
    }],
    status: 'waiting',
    maxPlayers: 4
  };
  
  window.isMultiplayerMode = true;
  
  // 显示游戏界面
  $('#monopoly-launcher').removeClass('hidden');
  
  // 显示邀请界面
  showInvitePanel();
  
  // 如果有待邀请的好友，延迟发送邀请（等待界面渲染完成）
  if (pendingInviteFriendId) {
    const friendId = pendingInviteFriendId;
    pendingInviteFriendId = null;
    setTimeout(() => {

      doInviteFriend(friendId);
    }, 500);
  }
  
  // 通知服务器创建房间

  const userAvatar = (currentUser.avatar && (currentUser.avatar.includes('/') || currentUser.avatar.includes('http'))) ? currentUser.avatar : '';
  socket.emit('monopoly_create_room', {
    roomId,
    host: currentUser.id,
    hostName: currentUser.nickname || currentUser.username,
    avatar: userAvatar
  });
}

// 加入游戏房间
function joinGameRoom(roomId) {
  if (!ensureLoggedIn()) return;
  
  socket.emit('monopoly_join_room', {
    roomId,
    playerId: currentUser.id,
    playerName: currentUser.nickname || currentUser.username,
    avatar: currentUser.avatar || ''
  });
}

// 确保 joinGameRoom 全局可用
window.joinGameRoom = joinGameRoom;

// 确保已登录
function ensureLoggedIn() {
  if (!currentUser || !currentUser.id) {
    alert('❌ 请先登录后再操作');
    return false;
  }
  
  if (!socket || !socket.connected) {
    alert('❌ 网络连接断开，请刷新页面');
    return false;
  }
  
  return true;
}

// 显示邀请面板
function showInvitePanel() {
  const $modal = $('#mp-modal');
  $modal.removeClass('hidden');
  
  renderInvitePanelContent();
}

// 渲染邀请面板内容
function renderInvitePanelContent() {
  const $modal = $('#mp-modal');
  const inviteLink = `${window.location.origin}/?joinGame=${gameRoom.id}`;
  const isHost = gameRoom.host === currentUser.id;
  
  // 渲染头像 - 统一使用图片
  function renderAvatar(user) {
    let avatarUrl = getFullAvatarUrl(user.avatar);

    return `<img src="${avatarUrl}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR_BASE64}'">`;
  }
  
  // 玩家列表HTML
  let playersHtml = gameRoom.players.map((p) => `
    <div class="mp-player-item">
      <div class="mp-player-avatar" style="background: ${p.color}30; color: ${p.color}; border-color: ${p.color}; overflow:hidden;">
        ${renderAvatar(p)}
      </div>
      <div class="mp-player-info">
        <div class="mp-player-name">${p.name} ${String(p.id) === String(currentUser.id) ? '(你)' : ''}</div>
      </div>
      <span class="mp-player-badge ${p.isHost ? 'host' : 'ready'}">${p.isHost ? '房主' : '已准备'}</span>
    </div>
  `).join('');
  
  // 填充玩家空位
  for (let i = gameRoom.players.length; i < gameRoom.maxPlayers; i++) {
    playersHtml += `
      <div class="mp-player-item empty">
        <div class="mp-player-avatar" style="background: rgba(255,255,255,0.05); color: rgba(255,255,255,0.3);">?</div>
        <div class="mp-player-info">
          <div class="mp-player-name" style="color: rgba(255,255,255,0.4)">等待加入...</div>
        </div>
      </div>
    `;
  }
  
  // 获取在线好友列表（排除已在房间和已邀请的好友）
  const friendList = typeof friends !== 'undefined' ? friends : [];

  
  const onlineFriendsList = friendList.filter(f => {
    return !gameRoom.players.find(p => String(p.id) === String(f.id)) && !invitedFriendIds.has(f.id);
  });
  
  // 获取已邀请但还未加入的好友
  const invitedFriendsList = friendList.filter(f => {
    return !gameRoom.players.find(p => p.id === f.id) && invitedFriendIds.has(f.id);
  });
  

  
  // 渲染好友头像 - 统一使用图片
  function renderFriendAvatar(avatar) {
    let avatarUrl = getFullAvatarUrl(avatar);
    return `<img src="${avatarUrl}" class="mp-friend-avatar" style="width:40px;height:40px;border-radius:50%;object-fit:cover;" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR_BASE64}'">`;
  }
  
  let friendsHtml = onlineFriendsList.map(f => {

    return `
    <div class="mp-friend-item" data-friend-id="${f.id}" style="pointer-events: auto;">
      ${renderFriendAvatar(f.avatar)}
      <span class="mp-friend-name">${f.nickname || f.username}</span>
      <button type="button" class="mp-invite-btn" onclick="inviteFriend('${f.id}', event);" style="pointer-events: auto; position: relative; z-index: 10;">邀请</button>
    </div>
  `;
  }).join('');
  
  // 已邀请的好友显示为"已邀请"状态
  let invitedHtml = invitedFriendsList.map(f => `
    <div class="mp-friend-item invited" data-friend-id="${f.id}" style="pointer-events: auto;">
      ${renderFriendAvatar(f.avatar)}
      <span class="mp-friend-name">${f.nickname || f.username}</span>
      <button type="button" class="mp-invite-btn" disabled style="opacity: 0.6; background: #6b7280; pointer-events: auto;">已邀请</button>
    </div>
  `).join('');
  
  friendsHtml = friendsHtml + invitedHtml;
  
  $modal.find('.mp-modal-title').text('🏛️ 游戏房间');
  $modal.find('.mp-modal-content').html(`
    <div class="mp-invite-panel">
      <!-- 房间信息 -->
      <div class="mp-room-info">
        <div class="mp-room-code">
          <span>房间号</span>
          <strong>${gameRoom.id.replace('mono_', '')}</strong>
        </div>
        <div class="mp-room-status">
          <span class="mp-status-dot"></span>
          等待中 (${gameRoom.players.length}/${gameRoom.maxPlayers})
        </div>
      </div>
      
      <!-- 玩家列表 -->
      <div class="mp-players-section">
        <h4>👥 玩家列表</h4>
        <div class="mp-players-list">
          ${playersHtml}
        </div>
      </div>
      
      <!-- 邀请方式 -->
      <div class="mp-invite-section">
        <h4>📤 邀请好友</h4>
        
        <!-- 链接邀请 -->
        <div class="mp-invite-link-box">
          <input type="text" value="${inviteLink}" readonly id="invite-link-input">
          <button onclick="copyInviteLink('${inviteLink}')" class="mp-copy-btn">
            <i class="fas fa-copy"></i> 复制链接
          </button>
        </div>
        
        <!-- 好友列表 -->
        ${onlineFriendsList.length > 0 ? `
          <div class="mp-friends-list">
            <p class="mp-section-hint">或点击邀请在线好友：</p>
            ${friendsHtml}
          </div>
        ` : '<p class="mp-section-hint" style="text-align:center;color:rgba(255,255,255,0.4);">暂无在线好友可邀请</p>'}
      </div>
    </div>
  `);
  
  // 只有房主可以开始游戏
  if (isHost) {
    $modal.find('.mp-modal-btn.confirm')
      .show()
      .text(gameRoom.players.length >= 2 ? '🎮 开始游戏' : '等待更多玩家...')
      .prop('disabled', gameRoom.players.length < 2)
      .off('click')
      .on('click', () => {
        if (gameRoom.players.length >= 2) {
          startGame();
        }
      });
  } else {
    $modal.find('.mp-modal-btn.confirm')
      .show()
      .text('等待房主开始...')
      .prop('disabled', true);
  }
  
  $modal.find('.mp-modal-btn.cancel')
    .text('关闭')
    .show()
    .off('click')
    .on('click', () => {

      if (gameRoom.status === 'waiting') {
        socket.emit('monopoly_leave_room', { roomId: gameRoom.id, playerId: currentUser.id });
      }
      hideModal();
      if (gameRoom.status !== 'playing') {
        resetGameRoom();
      }
    });
  
  // 点击遮罩层关闭
  $modal.off('click').on('click', (e) => {
    if (e.target === $modal[0]) {
      $modal.find('.mp-modal-btn.cancel').click();
    }
  });
}

// 重置游戏房间
function resetGameRoom() {
  gameRoom = {
    id: null,
    host: null,
    players: [],
    status: 'waiting',
    maxPlayers: 4
  };
  window.isMultiplayerMode = false;
  multiplayerGameState = null;
  invitedFriendIds.clear();
}

// 复制邀请链接
function copyInviteLink(link) {

  
  // 生成带格式的邀请文本
  const inviteText = generateInviteText(link);
  
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(inviteText).then(() => {
      showToast('✅ 邀请链接已复制！', 'success');
    }).catch(() => {
      fallbackCopyLink(inviteText);
    });
  } else {
    fallbackCopyLink(inviteText);
  }
}

// 生成邀请文本
function generateInviteText(link) {
  const hostName = currentUser.nickname || currentUser.username;
  const playerCount = gameRoom.players.length;
  const maxPlayers = gameRoom.maxPlayers;
  
  return `🏛️ 大富翁游戏邀请

${hostName} 邀请你一起玩大富翁！
当前人数：${playerCount}/${maxPlayers}

点击加入游戏：${link}`;
}

// 降级复制方法
function fallbackCopyLink(text) {
  const input = document.createElement('textarea');
  input.value = text;
  input.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;z-index:-1;';
  document.body.appendChild(input);
  
  input.focus();
  input.select();
  
  try {
    const success = document.execCommand('copy');
    if (success) {
      showToast('✅ 邀请链接已复制！', 'success');
    } else {
      throw new Error('复制命令失败');
    }
  } catch (err) {
    console.error('[大富翁] 复制失败:', err);
    showToast('⚠️ 请手动复制链接', 'info');
    const $input = $('#invite-link-input');
    if ($input.length) {
      $input[0].focus();
      $input[0].select();
    }
  }
  
  document.body.removeChild(input);
}

// 处理玩家加入
function handlePlayerJoin(data) {
  const { player, players, playerCount } = data;
  
  if (players) {
    gameRoom.players = players.map(p => ({
      id: p.id,
      name: p.name,
      avatar: getFullAvatarUrl(p.avatar),
      color: p.color,
      isHost: p.isHost,
      isReady: p.isReady
    }));
  } else if (player) {
    const exists = gameRoom.players.find(p => String(p.id) === String(player.id));
    if (!exists) {
      gameRoom.players.push({
        id: player.id,
        name: player.name,
        avatar: getFullAvatarUrl(player.avatar),
        color: player.color || '#22c55e',
        isHost: player.isHost || false,
        isReady: player.isReady || true
      });
    }
    // 从已邀请集合中移除（如果存在）
    invitedFriendIds.delete(player.id);
  }
  
  if (player && player.id !== currentUser.id) {
    showToast(`${player.name} 加入了游戏`, 'success');
  }
  
  const $modal = $('#mp-modal');
  if (!$modal.hasClass('hidden') && gameRoom.status === 'waiting') {
    renderInvitePanelContent();
  }
}

// 处理玩家离开
function handlePlayerLeave(data) {
  const { playerId, playerName, reason, players } = data;
  
  const leftMsg = reason === 'kicked' ? '被房主移出' : '离开了游戏';
  if (typeof showToast === 'function') showToast(`${playerName} ${leftMsg}`, 'info');
  
  if (players && players.length >= 0) {
    gameRoom.players = players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: getFullAvatarUrl(p.avatar),
      color: p.color,
      isHost: p.isHost,
      isReady: p.isReady
    }));
  } else {
    gameRoom.players = gameRoom.players.filter((p) => String(p.id) !== String(playerId));
  }
  
  const $modal = $('#mp-modal');
  if (!$modal.hasClass('hidden') && gameRoom.status === 'waiting') {
    renderInvitePanelContent();
  }
}

// 处理房主变更
function handleHostChanged(data) {
  const { newHost, newHostName } = data;
  
  gameRoom.host = newHost;
  gameRoom.players.forEach(p => {
    p.isHost = (String(p.id) === String(newHost));
  });
  
  if (typeof showToast === 'function') showToast(`${newHostName} 成为新房主`, 'info');
  
  const $modal = $('#mp-modal');
  if (!$modal.hasClass('hidden') && gameRoom.status === 'waiting') {
    renderInvitePanelContent();
  }
}

// 开始游戏（房主调用）
function startGame() {

  socket.emit('monopoly_start_game', {
    roomId: gameRoom.id,
    hostId: currentUser.id
  });
}

// 开始多人游戏（服务器广播游戏开始）
function startMultiplayerGame(data) {
  gameRoom.status = 'playing';
  
  if (data.gameState) {
    multiplayerGameState = data.gameState;
  }
  
  hideModal();
  $('#monopoly-launcher').removeClass('hidden');
  
  // 重置棋盘（清除之前的地产所有权等）
  resetBoardCells();
  
  initMultiplayerGameUI(data);
}

// 重置棋盘格子状态
function resetBoardCells() {
  BOARD_CELLS.forEach(cell => {
    cell.owner = null;
    cell.houses = 0;
  });
}

// 初始化多人游戏UI
function initMultiplayerGameUI(data) {
  const serverGameState = data.gameState;
  const serverPlayers =
    serverGameState && serverGameState.players && serverGameState.players.length
      ? serverGameState.players
      : (data.players || gameRoom.players || []);

  gameState.players = serverPlayers.map((p, index) => ({
    id: p.id,
    name: p.name,
    avatar: getFullAvatarUrl(p.avatar),
    color: p.color || ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b'][index % 4],
    money: typeof p.money === 'number' ? p.money : 15000,
    position: typeof p.position === 'number' ? p.position : 0,
    properties: Array.isArray(p.properties) ? p.properties.slice() : [],
    jailTurns: typeof p.jailTurns === 'number' ? p.jailTurns : 0,
    isAI: false,
    isOnline: true,
    isBankrupt: !!p.isBankrupt
  }));

  if (serverGameState && serverGameState.cells && typeof window.applyServerCellsToLocalBoard === 'function') {
    window.applyServerCellsToLocalBoard(serverGameState.cells);
  }

  if (serverGameState && typeof serverGameState.currentPlayer === 'number') {
    gameState.currentPlayer = serverGameState.currentPlayer;
  } else {
    gameState.currentPlayer = 0;
  }

  gameState.isActive = true;

  renderBoard();
  updateUI();

  const currentPlayer = gameState.players[gameState.currentPlayer];
  if (currentPlayer) {
    addLog(`游戏开始！由 ${currentPlayer.name} 先掷骰子`, 'system');
  }
  if (typeof showToast === 'function') {
    showToast('轮到你了时，「掷骰子」按钮会亮起', 'info');
  }
}

// ===== 游戏过程处理函数 =====

function handleDiceRolled(data) {
  const { playerId, playerName, dice, total } = data;
  
  // 只有当前玩家掷骰子时才显示动画（避免所有人同时看到动画）
  const isCurrentPlayer = String(playerId) === String(currentUser.id);
  
  if (isCurrentPlayer) {
    $('#mp-dice-1, #mp-dice-2').addClass('rolling');
    
    setTimeout(() => {
      $('#mp-dice-1').removeClass('rolling').html(getDiceEmoji(dice[0]));
      $('#mp-dice-2').removeClass('rolling').html(getDiceEmoji(dice[1]));
    }, 500);
  } else {
    // 其他玩家只显示最终结果
    $('#mp-dice-1').html(getDiceEmoji(dice[0]));
    $('#mp-dice-2').html(getDiceEmoji(dice[1]));
  }
  
  addLog(`${playerName} 掷出 ${dice[0]} + ${dice[1]} = ${total} 点`, 'player');
}

function handlePositionUpdate(data) {
  const { playerId, position } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) {
    player.position = position;
    renderPieces();
  }
}

function handlePassStart(data) {
  const { playerId, playerName, salary, playerMoney } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) player.money = playerMoney;
  
  addLog(`🎉 ${playerName} 经过起点，获得 ¥${salary}`, 'money');
  updateUI();
}

function handleCanBuy(data) {
  const { playerId, cellId, cellName, price } = data;
  
  if (String(playerId) !== String(currentUser.id)) return;
  
  const cell = BOARD_CELLS.find(c => c.id == cellId);
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (!cell || !player) return;
  
  showBuyModal(player, cell);
}

function handlePropertyBought(data) {
  const { playerId, playerName, cellId, cellName, price, playerMoney } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) {
    player.money = playerMoney;
    player.properties.push(cellId);
  }
  
  const cell = BOARD_CELLS.find(c => c.id == cellId);
  if (cell) cell.owner = playerId;
  
  addLog(`✅ ${playerName} 购买了 ${cellName} (¥${price})`, 'money');
  updateUI();
  
  // 如果是自己购买的，显示提示
  if (String(playerId) === String(currentUser.id)) {
    showToast(`✅ 成功购买 ${cellName}！`, 'success');
  }
}

function handleRentPaid(data) {
  const { fromId, fromName, toId, toName, amount, fromMoney, toMoney } = data;
  
  const fromPlayer = gameState.players.find(p => String(p.id) === String(fromId));
  const toPlayer = gameState.players.find(p => String(p.id) === String(toId));
  
  if (fromPlayer) fromPlayer.money = fromMoney;
  if (toPlayer) toPlayer.money = toMoney;
  
  addLog(`💰 ${fromName} 支付 ¥${amount} 租金给 ${toName}`, 'money');
  updateUI();
}

function handleHouseBuilt(data) {
  const { playerId, playerName, cellId, cellName, houses, isHotel, playerMoney } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) player.money = playerMoney;
  
  const cell = BOARD_CELLS.find(c => c.id == cellId);
  if (cell) cell.houses = houses;
  
  const type = isHotel ? '酒店' : `第${houses}个房子`;
  addLog(`🏗️ ${playerName} 在 ${cellName} 建造了 ${type}`, 'system');
  updateUI();
}

function handleTurnChanged(data) {
  const { currentPlayer: currentPlayerId, playerName, round } = data;
  

  
  const playerIndex = gameState.players.findIndex(p => String(p.id) === String(currentPlayerId));
  if (playerIndex !== -1) {
    gameState.currentPlayer = playerIndex;
  }
  
  addLog(`🎲 轮到 ${playerName} 的回合`, 'system');
  
  // 更新UI（玩家列表高亮等）
  updateUI();
  
  // 更新骰子按钮状态
  const isMyTurn = String(currentPlayerId) === String(currentUser.id);
  $('#mp-dice-btn').prop('disabled', !isMyTurn);
  
  if (isMyTurn) {
    $('#mp-dice-btn').html('<i class="fas fa-dice"></i> 掷骰子');
  } else {
    $('#mp-dice-btn').html(`<i class="fas fa-spinner fa-spin"></i> ${playerName} 的回合...`);
  }
}

function handleCardDrawn(data) {
  const { playerId, playerName, cardType, text, amount, playerMoney } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) player.money = playerMoney;
  
  const typeName = cardType === 'chest' ? '宝箱' : '机会';
  addLog(`🎴 【${typeName}】${playerName} ${text}`, 'system');
  updateUI();
}

function handleTaxPaid(data) {
  const { playerId, playerName, amount, playerMoney } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) player.money = playerMoney;
  
  addLog(`💸 ${playerName} 支付税金 ¥${amount}`, 'money');
  updateUI();
}

function handleGoToJail(data) {
  const { playerId, playerName } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) {
    player.position = 10;
    player.jailTurns = 3;
  }
  
  addLog(`🚔 ${playerName} 被送进监狱！`, 'system');
  updateUI();
}

function handleBankrupt(data) {
  const { playerId, playerName } = data;
  
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (player) {
    player.money = 0;
    player.properties = [];
    player.isBankrupt = true;
  }
  
  BOARD_CELLS.forEach(cell => {
    if (String(cell.owner) === String(playerId)) {
      cell.owner = null;
      cell.houses = 0;
    }
  });
  
  addLog(`💀 ${playerName} 破产了！`, 'system');
  updateUI();
}

function handleGameEnded(data) {
  const winner = data && data.winner;
  if (!winner) {
    if (typeof showToast === 'function') showToast('游戏已结束', 'info');
    closeGame();
    return;
  }

  addLog(`🎉 游戏结束！${winner.name} 获得胜利！`, 'system');
  showCelebration();
  
  setTimeout(() => {
    alert(`恭喜 ${winner.name} 获得胜利！\n最终资产: ¥${Number(winner.money || 0).toLocaleString()}`);
    closeGame();
  }, 2000);
}

// ===== 游戏动作发送给服务器 =====

// 覆盖 fullscreen.js 中的 rollDice 函数，支持多人模式
window.rollDice = function() {
  if (!isMultiplayerMode) {
    // 单机模式：调用原来的本地掷骰子函数
    if (typeof window.performLocalRollDice === 'function') {
      window.performLocalRollDice();
    } else if (typeof performLocalRollDice === 'function') {
      performLocalRollDice();
    }
    return;
  }
  
  // 多人模式
  const currentPlayer = gameState.players[gameState.currentPlayer];
  if (String(currentPlayer.id) !== String(currentUser.id)) {
    showToast('❌ 不是你的回合', 'error');
    return;
  }
  
  if (!socket || !socket.connected) {
    showToast('❌ 网络连接断开', 'error');
    return;
  }
  
  socket.emit('monopoly_roll_dice', {
    roomId: gameRoom.id,
    playerId: currentUser.id
  });
  
  $('#mp-dice-btn').prop('disabled', true);
};

function buyPropertyMultiplayer(cell) {
  socket.emit('monopoly_buy_property', {
    roomId: gameRoom.id,
    playerId: currentUser.id,
    cellId: cell.id
  });
}

function buildHouseMultiplayer(cell) {
  socket.emit('monopoly_build_house', {
    roomId: gameRoom.id,
    playerId: currentUser.id,
    cellId: cell.id
  });
}

function endTurnMultiplayer() {
  socket.emit('monopoly_end_turn', {
    roomId: gameRoom.id,
    playerId: currentUser.id
  });
}

// 邀请指定好友
function inviteFriend(friendId, event) {

  
  if (event) {
    event.stopPropagation();
    event.preventDefault();
  }
  
  if (!ensureLoggedIn()) {

    return;
  }
  
  if (!gameRoom.id) {

    pendingInviteFriendId = friendId;
    createGameRoom();
    return;
  }
  
  doInviteFriend(friendId);
}

// 实际发送邀请
function doInviteFriend(friendId) {
  if (!currentUser || !currentUser.id) {
    alert('❌ 请先登录');
    return;
  }
  
  // 避免重复邀请
  if (invitedFriendIds.has(friendId)) {
    showToast('❌ 已经邀请过该好友了', 'info');
    return;
  }
  
  // 添加到已邀请集合
  invitedFriendIds.add(friendId);
  
  // 生成邀请链接和文本
  const inviteLink = `${window.location.origin}/?joinGame=${gameRoom.id}`;
  const hostName = currentUser.nickname || currentUser.username;
  const playerCount = gameRoom.players.length;
  const maxPlayers = gameRoom.maxPlayers;
  
  // 构建邀请消息内容
  const inviteContent = `🏛️ 大富翁游戏邀请\n${hostName} 邀请你一起玩大富翁！\n👥 当前人数：${playerCount}/${maxPlayers}\n${inviteLink}`;
  
  // 通过消息系统发送邀请（卡片类型）
  const payload = {
    from: currentUser.id,
    to: friendId,
    content: inviteContent,
    type: 'monopoly_invite',
    monopolyRoomId: gameRoom.id,
    monopolyHostName: hostName,
    monopolyPlayerCount: playerCount,
    monopolyMaxPlayers: maxPlayers
  };
  
  // 发送消息
  socket.emit('send_message', payload);
  
  // 同时发送socket邀请事件（实时通知）
  socket.emit('monopoly_invite_friend', {
    roomId: gameRoom.id,
    to: friendId,
    from: currentUser.id,
    fromName: hostName
  });
  
  showToast('📨 邀请已发送！等待对方接受...', 'success');
  
  // 刷新邀请面板，更新按钮状态
  renderInvitePanelContent();
}

// 邀请当前聊天好友玩大富翁
function inviteCurrentFriendToMonopoly() {
  // 获取当前聊天的好友ID（从全局 currentFriend 或 chat-title 的 data 属性）
  const currentChatId = (typeof window !== 'undefined' && window.currentFriend) ? window.currentFriend.id : null;
  
  if (!currentChatId) {
    showToast('❌ 请先选择一个好友聊天', 'error');
    return;
  }
  
  if (!ensureLoggedIn()) return;
  
  // 如果还没有房间，先创建
  if (!gameRoom.id) {
    pendingInviteFriendId = currentChatId;
    createGameRoom();
  } else {
    // 直接邀请
    doInviteFriend(currentChatId);
  }
}

// 显示好友列表邀请界面
function showFriendInviteList() {
  const $modal = $('#mp-modal');
  $modal.removeClass('hidden');
  
  // 渲染好友头像 - 统一使用图片
  function renderFriendListAvatar(avatar) {
    let avatarUrl = getFullAvatarUrl(avatar);
    return `<img src="${avatarUrl}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR_BASE64}'">`;
  }
  
  let friendsHtml = friends.map(f => `
    <div style="display: flex; align-items: center; gap: 10px; padding: 10px; background: rgba(255,255,255,0.05); border-radius: 8px; margin-bottom: 8px;">
      ${renderFriendListAvatar(f.avatar)}
      <span style="color: #fff; flex: 1;">${f.nickname || f.username}</span>
      <button onclick="inviteFriend('${f.id}')" style="padding: 8px 16px; background: #f59e0b; color: #fff; border: none; border-radius: 8px; cursor: pointer;">邀请</button>
    </div>
  `).join('');
  
  $modal.find('.mp-modal-title').text('邀请好友');
  $modal.find('.mp-modal-content').html(`
    <div style="max-height: 300px; overflow-y: auto;">
      ${friendsHtml || '<p style="color: rgba(255,255,255,0.5); text-align: center;">暂无好友</p>'}
    </div>
  `);
  
  $modal.find('.mp-modal-btn.confirm').hide();
  $modal.find('.mp-modal-btn.cancel').text('关闭').show().off('click').on('click', hideModal);
}

// 获取骰子HTML
function getDiceEmoji(num) {
  const dots = '●'.repeat(num);
  return `<div class="dice-face" data-value="${num}">${dots.split('').map(() => '<div class="dice-dot"></div>').join('')}</div>`;
}

// 覆盖原来的购买对话框，支持多人模式（此函数覆盖 fullscreen.js 中的版本）
window.showBuyModal = function(player, cell) {
  const $modal = $('#mp-modal');
  const icon = cell.type === 'station' ? '🚂' : cell.type === 'utility' ? '⚡' : '🏠';
  const typeText = cell.type === 'station' ? '火车站' : cell.type === 'utility' ? '公用事业' : '地产';
  const rentHtml = cell.rent ? `
    <div style="display: flex; justify-content: center; gap: 16px; margin-top: 12px;">
      <div style="text-align: center;">
        <p style="color: rgba(255,255,255,0.5); font-size: 12px;">基础租金</p>
        <p style="color: #fff; font-size: 16px; font-weight: 600;">¥${cell.rent[0]}</p>
      </div>
      <div style="width: 1px; background: rgba(255,255,255,0.1);"></div>
      <div style="text-align: center;">
        <p style="color: rgba(255,255,255,0.5); font-size: 12px;">升级后</p>
        <p style="color: #f59e0b; font-size: 16px; font-weight: 600;">¥${cell.rent[cell.rent.length - 1]}</p>
      </div>
    </div>
  ` : '';
  
  // 直接替换整个模态框内容
  $modal.html(`
    <div class="mp-modal" style="background: linear-gradient(135deg, #1e293b, #0f172a); border-radius: 24px; border: 1px solid rgba(255,255,255,0.1); width: 90%; max-width: 420px; overflow: hidden;">
      <div style="padding: 20px 24px; border-bottom: 1px solid rgba(255,255,255,0.1);">
        <div style="font-size: 18px; font-weight: 700; color: #fff;">🏠 购买地产</div>
      </div>
      <div style="padding: 24px; color: rgba(255,255,255,0.8);">
        <div style="text-align: center;">
          <div style="font-size: 56px; margin-bottom: 16px; animation: bounce 0.5s ease;">${icon}</div>
          <h3 style="color: #fff; margin-bottom: 8px; font-size: 22px; font-weight: 600;">${cell.name}</h3>
          <span style="display: inline-block; background: rgba(255,255,255,0.1); padding: 4px 12px; border-radius: 12px; font-size: 12px; color: rgba(255,255,255,0.6); margin-bottom: 16px;">${typeText}</span>
          <div style="background: linear-gradient(135deg, rgba(34,197,94,0.2), rgba(34,197,94,0.05)); border: 1px solid rgba(34,197,94,0.3); border-radius: 16px; padding: 16px; margin: 16px 0;">
            <p style="color: rgba(255,255,255,0.6); font-size: 14px; margin-bottom: 4px;">购买价格</p>
            <p style="color: #22c55e; font-size: 32px; font-weight: 700;">¥${cell.price.toLocaleString()}</p>
          </div>
          ${rentHtml}
          <p style="color: rgba(255,255,255,0.4); font-size: 12px; margin-top: 16px;">您的资金: ¥${player.money.toLocaleString()}</p>
        </div>
      </div>
      <div style="display: flex; gap: 12px; padding: 0 24px 24px;">
        <button id="mp-buy-cancel" style="flex: 1; padding: 14px; border-radius: 12px; border: none; font-size: 15px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.1); color: #fff;">❌ 放弃</button>
        <button id="mp-buy-confirm" style="flex: 1; padding: 14px; border-radius: 12px; border: none; font-size: 15px; font-weight: 600; cursor: pointer; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff;">💰 购买</button>
      </div>
    </div>
  `).addClass('mp-modal-overlay').removeClass('hidden');
  
  // 绑定事件
  document.getElementById('mp-buy-confirm').onclick = function() {
    if (player.money >= cell.price) {
      if (isMultiplayerMode) {
        buyPropertyMultiplayer(cell);
        hideModal();
      } else {
        buyProperty(player, cell);
        hideModal();
        if (canBuildHouse(player, cell)) {
          setTimeout(() => showBuildModal(player, cell), 500);
        } else {
          endTurn();
        }
      }
    } else {
      showToast('❌ 资金不足！', 'error');
      hideModal();
      if (isMultiplayerMode) endTurnMultiplayer(); else endTurn();
    }
  };
  
  document.getElementById('mp-buy-cancel').onclick = function() {
    hideModal();
    if (isMultiplayerMode) endTurnMultiplayer(); else endTurn();
  };
};

/** 退出大富翁：通知服务端离房并复位本地房间状态（单机选单也会调用） */
window.cleanupMonopolySession = function () {
  if (typeof socket !== 'undefined' && socket && socket.connected && typeof currentUser !== 'undefined' && currentUser && currentUser.id && gameRoom && gameRoom.id) {
    socket.emit('monopoly_leave_room', { roomId: gameRoom.id, playerId: currentUser.id });
  }
  if (typeof resetBoardCells === 'function') resetBoardCells();
  invitedFriendIds.clear();
  multiplayerGameState = null;
  resetGameRoom();
  if (typeof hideModal === 'function') {
    try {
      hideModal();
    } catch (e) { /* ignore */ }
  }
};

// 初始化
$(document).ready(function() {
  // 延迟初始化，等待socket连接建立
  setTimeout(() => {
    if (socket && socket.connected) {
      initMultiplayerGame();
    } else {
      const checkInterval = setInterval(() => {
        if (socket && socket.connected) {
          clearInterval(checkInterval);
          initMultiplayerGame();
        }
      }, 1000);
    }
  }, 500);
});

// 确保关键函数全局可用
window.initMultiplayerGame = initMultiplayerGame;
window.joinGameRoom = joinGameRoom;
