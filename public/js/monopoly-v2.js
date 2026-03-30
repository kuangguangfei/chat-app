/**
 * 大富翁游戏 v2 - 可移动窗口版
 */

// 游戏状态
let monopolyState = {
  isOpen: false,
  isMinimized: false,
  players: [],
  currentPlayer: 0,
  cells: [],
  myPlayerId: null
};

// 窗口拖拽状态
let dragState = {
  isDragging: false,
  offsetX: 0,
  offsetY: 0,
  windowX: 0,
  windowY: 0
};

// 初始化
$(document).ready(function() {
  initMonopolyV2();
});

function initMonopolyV2() {
  initDragFunctionality();
  initGameData();
  
  // 绑定工具栏按钮
  $(document).on('click', '#monopoly-toolbar-btn', function() {
    openGameWindow();
  });
}

// 初始化拖拽功能
function initDragFunctionality() {
  const $window = $('#monopoly-window');
  const $header = $('#monopoly-window-header');
  const $overlay = $('#drag-overlay');
  
  // 鼠标按下开始拖拽
  $header.on('mousedown', function(e) {
    if ($(e.target).closest('.game-window-btn').length) return;
    
    dragState.isDragging = true;
    const rect = $window[0].getBoundingClientRect();
    dragState.offsetX = e.clientX - rect.left;
    dragState.offsetY = e.clientY - rect.top;
    
    $window.addClass('dragging');
    $overlay.addClass('active');
    
    e.preventDefault();
  });
  
  // 鼠标移动
  $(document).on('mousemove', function(e) {
    if (!dragState.isDragging) return;
    
    let x = e.clientX - dragState.offsetX;
    let y = e.clientY - dragState.offsetY;
    
    // 限制在屏幕内
    const maxX = window.innerWidth - $window.outerWidth();
    const maxY = window.innerHeight - $window.outerHeight();
    
    x = Math.max(0, Math.min(x, maxX));
    y = Math.max(0, Math.min(y, maxY));
    
    $window.css({
      left: x + 'px',
      top: y + 'px',
      transform: 'none'
    });
  });
  
  // 鼠标释放
  $(document).on('mouseup', function() {
    if (dragState.isDragging) {
      dragState.isDragging = false;
      $window.removeClass('dragging');
      $overlay.removeClass('active');
    }
  });
}

// 初始化游戏数据
function initGameData() {
  // 9格简化地图
  monopolyState.cells = [
    { id: 0, name: '起点', type: 'start', icon: '🚩', desc: '经过获得2000' },
    { id: 1, name: '北京路', type: 'property', icon: '🏠', price: 1000, rent: 100 },
    { id: 2, name: '机会', type: 'event', icon: '❓', desc: '随机事件' },
    { id: 3, name: '上海路', type: 'property', icon: '🏢', price: 1500, rent: 150 },
    { id: 4, name: '监狱', type: 'jail', icon: '⛓️', desc: '停留一回合' },
    { id: 5, name: '广州路', type: 'property', icon: '🏬', price: 1200, rent: 120 },
    { id: 6, name: '命运', type: 'event', icon: '🎲', desc: '随机事件' },
    { id: 7, name: '深圳路', type: 'property', icon: '🏦', price: 2000, rent: 200 },
    { id: 8, name: '道具店', type: 'shop', icon: '🎁', desc: '购买道具' }
  ];
  
  // 初始化玩家（示例）
  monopolyState.players = [
    { id: 'me', name: '我', avatar: '😊', money: 15000, position: 0, properties: [], color: '#3b82f6' },
    { id: 'p2', name: '玩家A', avatar: '🤖', money: 15000, position: 0, properties: [], color: '#ef4444' },
    { id: 'p3', name: '玩家B', avatar: '👾', money: 15000, position: 0, properties: [], color: '#22c55e' }
  ];
  monopolyState.myPlayerId = 'me';
  monopolyState.currentPlayer = 0;
}

// 打开游戏窗口
function openGameWindow() {
  const $window = $('#monopoly-window');
  const $ball = $('#monopoly-ball');
  const $statusBar = $('#monopoly-status-bar');
  
  $window.removeClass('hidden minimized');
  $ball.addClass('hidden');
  $statusBar.removeClass('hidden');
  
  monopolyState.isOpen = true;
  monopolyState.isMinimized = false;
  
  renderMap();
  renderPlayers();
  updateStatusBar();
}

// 关闭游戏窗口
function closeGameWindow() {
  const $window = $('#monopoly-window');
  
  $window.addClass('hidden');
  monopolyState.isOpen = false;
  
  // 如果有游戏在进行，显示悬浮球
  if (monopolyState.players.length > 0) {
    $('#monopoly-ball').removeClass('hidden');
  }
}

// 最小化窗口
function minimizeGameWindow() {
  const $window = $('#monopoly-window');
  const $ball = $('#monopoly-ball');
  
  $window.addClass('minimized');
  setTimeout(() => {
    $window.addClass('hidden').removeClass('minimized');
  }, 200);
  
  $ball.removeClass('hidden');
  monopolyState.isMinimized = true;
}

// 渲染地图
function renderMap() {
  const $map = $('#monopoly-map');
  $map.empty();
  
  monopolyState.cells.forEach((cell, index) => {
    const $cell = $(`
      <div class="map-cell-v2 ${cell.type}" data-id="${cell.id}" title="${cell.desc || cell.name}">
        <span style="font-size: 20px;">${cell.icon}</span>
        <span style="font-size: 10px; margin-top: 2px; text-align: center;">${cell.name}</span>
        ${cell.price ? `<span style="font-size: 9px; color: var(--primary);">¥${cell.price}</span>` : ''}
      </div>
    `);
    $map.append($cell);
  });
  
  renderPlayerPieces();
}

// 渲染玩家棋子
function renderPlayerPieces() {
  // 清空所有棋子
  $('.player-piece').remove();
  
  // 在每个格子放置棋子
  monopolyState.players.forEach((player, index) => {
    const $cell = $(`.map-cell-v2[data-id="${player.position}"]`);
    const offsetX = (index % 2) * 20;
    const offsetY = Math.floor(index / 2) * 20;
    
    const $piece = $(`
      <div class="player-piece" style="
        background: ${player.color};
        left: ${4 + offsetX}px;
        top: ${4 + offsetY}px;
      " title="${player.name}">
        ${player.avatar}
      </div>
    `);
    
    $cell.append($piece);
  });
}

// 渲染玩家列表
function renderPlayers() {
  const $list = $('#monopoly-player-list');
  $list.empty();
  
  // 按资金排序
  const sortedPlayers = [...monopolyState.players].sort((a, b) => b.money - a.money);
  
  sortedPlayers.forEach((player, index) => {
    const isActive = monopolyState.players[monopolyState.currentPlayer].id === player.id;
    const rank = index + 1;
    
    const $item = $(`
      <div class="game-player-item ${isActive ? 'active' : ''}">
        <div class="game-player-rank ${rank <= 3 ? 'top' : ''}">${rank}</div>
        <div style="width: 32px; height: 32px; border-radius: 50%; background: ${player.color}20; color: ${player.color}; display: flex; align-items: center; justify-content: center; font-size: 16px;">
          ${player.avatar}
        </div>
        <div style="flex: 1;">
          <div style="font-weight: 600; font-size: 14px;">${player.name} ${player.id === 'me' ? '(你)' : ''}</div>
          <div style="font-size: 12px; color: var(--text-hint);">🏠 ${player.properties.length}块地</div>
        </div>
        <div style="font-weight: 700; color: var(--primary); font-size: 16px;">
          ¥${player.money.toLocaleString()}
        </div>
      </div>
    `);
    
    $list.append($item);
  });
}

// 更新状态栏
function updateStatusBar() {
  const currentPlayer = monopolyState.players[monopolyState.currentPlayer];
  const isMyTurn = currentPlayer.id === monopolyState.myPlayerId;
  
  // 更新玩家状态
  let playersHtml = '';
  monopolyState.players.forEach(p => {
    const isActive = p.id === currentPlayer.id;
    playersHtml += `
      <div class="game-status-player ${isActive ? 'active' : ''}">
        <div class="game-status-avatar">${p.avatar}</div>
        <span>¥${(p.money / 1000).toFixed(1)}k</span>
      </div>
    `;
  });
  $('#status-players').html(playersHtml);
  
  // 更新操作提示
  if (isMyTurn) {
    $('#status-text').text('🎲 轮到你了！');
    $('#status-action-btn').text('立即操作');
    $('#monopoly-ball').addClass('my-turn');
  } else {
    $('#status-text').text(`等待 ${currentPlayer.name} 操作...`);
    $('#status-action-btn').text('查看游戏');
    $('#monopoly-ball').removeClass('my-turn');
  }
}

// 掷骰子
function rollDice() {
  const currentPlayer = monopolyState.players[monopolyState.currentPlayer];
  
  if (currentPlayer.id !== monopolyState.myPlayerId) {
    showToast('还没轮到你', 'warning');
    return;
  }
  
  // 动画
  const $btn = $('#roll-dice-btn');
  $btn.prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> 掷骰中...');
  
  setTimeout(() => {
    const dice1 = Math.floor(Math.random() * 6) + 1;
    const dice2 = Math.floor(Math.random() * 6) + 1;
    const total = dice1 + dice2;
    
    // 显示骰子结果
    showGameMessage(`${currentPlayer.name} 掷出 <span class="game-message-dice">${dice1}+${dice2}=${total}</span> 🎲`);
    
    // 移动玩家
    movePlayer(total);
    
    $btn.prop('disabled', false).html('<i class="fas fa-dice"></i> 掷骰子');
  }, 1000);
}

// 移动玩家
function movePlayer(steps) {
  const player = monopolyState.players[monopolyState.currentPlayer];
  const oldPos = player.position;
  let newPos = oldPos;
  
  // 逐步移动动画
  let stepCount = 0;
  const moveInterval = setInterval(() => {
    stepCount++;
    newPos = (newPos + 1) % 9;
    player.position = newPos;
    renderPlayerPieces();
    
    if (stepCount >= steps) {
      clearInterval(moveInterval);
      handleLanding(player, newPos);
    }
  }, 300);
}

// 处理落点事件
function handleLanding(player, position) {
  const cell = monopolyState.cells[position];
  
  // 经过起点奖励
  if (position < player.position || position === 0) {
    player.money += 2000;
    showGameMessage(`🎉 ${player.name} 经过起点，获得2000金币！`);
  }
  
  setTimeout(() => {
    switch(cell.type) {
      case 'property':
        handlePropertyLanding(player, cell);
        break;
      case 'event':
        handleRandomEvent(player);
        break;
      case 'jail':
        showGameMessage(`⛓️ ${player.name} 被捕入狱！`);
        nextPlayer();
        break;
      case 'shop':
        showGameMessage(`🎁 ${player.name} 进入道具店`);
        nextPlayer();
        break;
      default:
        nextPlayer();
    }
    
    renderPlayers();
    updateStatusBar();
  }, 500);
}

// 处理地产
function handlePropertyLanding(player, cell) {
  const owner = monopolyState.players.find(p => p.properties.includes(cell.id));
  
  if (!owner) {
    // 可购买
    if (player.id === monopolyState.myPlayerId) {
      if (confirm(`是否购买 ${cell.name}？价格：¥${cell.price}`)) {
        if (player.money >= cell.price) {
          player.money -= cell.price;
          player.properties.push(cell.id);
          showGameMessage(`✅ ${player.name} 购买了 ${cell.name}`);
        } else {
          showToast('资金不足！', 'error');
        }
      }
    }
    nextPlayer();
  } else if (owner.id !== player.id) {
    // 付过路费
    const rent = cell.rent;
    player.money -= rent;
    owner.money += rent;
    showGameMessage(`💰 ${player.name} 支付 ¥${rent} 过路费给 ${owner.name}`);
    nextPlayer();
  } else {
    showGameMessage(`🏠 ${player.name} 回到了自己的地盘`);
    nextPlayer();
  }
}

// 随机事件
function handleRandomEvent(player) {
  const events = [
    { text: '中彩票！+1000', effect: 1000 },
    { text: '捡到钱包！+500', effect: 500 },
    { text: '被罚款！-800', effect: -800 },
    { text: '投资失败！-600', effect: -600 }
  ];
  
  const event = events[Math.floor(Math.random() * events.length)];
  player.money += event.effect;
  showGameMessage(`❓ 【命运】${player.name} ${event.text}`);
  nextPlayer();
}

// 下一玩家
function nextPlayer() {
  monopolyState.currentPlayer = (monopolyState.currentPlayer + 1) % monopolyState.players.length;
  renderPlayers();
  updateStatusBar();
}

// 显示游戏消息
function showGameMessage(html) {
  const $container = $('#group-messages-container, #custom-group-messages-container').filter(':visible');
  if (!$container.length) return;
  
  const timeStr = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const $msg = $(`
    <div class="game-message">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <span>${html}</span>
        <span style="font-size: 11px; opacity: 0.6;">${timeStr}</span>
      </div>
    </div>
  `);
  
  $container.append($msg);
  $container.scrollTop($container[0].scrollHeight);
}

// 显示规则
function showGameRules() {
  alert('游戏规则：\n\n1. 轮流掷骰子移动\n2. 空地可购买，他人经过需付过路费\n3. 经过起点获得2000金币\n4. 资金归零即破产\n5. 最后存活者获胜！');
}
