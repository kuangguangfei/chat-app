/**
 * 大富翁游戏 - 全屏专业版
 * 参考经典Monopoly玩法
 */

// 确保头像URL是完整的（与 multiplayer.js 共享逻辑）
function getFullAvatarUrl(avatar) {
  if (!avatar) return null;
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

// 游戏配置
const MONOPOLY_CONFIG = {
  START_MONEY: 15000,
  SALARY: 2000,           // 经过起点奖励
  JAIL_FINE: 500,         // 出狱罚金
  MAX_HOUSES: 4,          // 最多4个房子升酒店
  HOTEL_RENT_MULTIPLIER: 5 // 酒店租金倍数
};

// 标准大富翁棋盘（40格美化版）- 带丰富emoji图标
const BOARD_CELLS = [
  { id: 0, name: '起点', type: 'start', icon: '🏁', desc: '经过领2000' },
  { id: 1, name: '北京路', type: 'property', group: 'brown', icon: '🏛️', price: 600, rent: [20, 100, 300, 900, 1600], houseCost: 500 },
  { id: 2, name: '宝箱', type: 'chest', icon: '📦', desc: '抽卡' },
  { id: 3, name: '上海路', type: 'property', group: 'brown', icon: '🏢', price: 800, rent: [40, 200, 600, 1800, 3200], houseCost: 500 },
  { id: 4, name: '所得税', type: 'tax', icon: '💸', amount: 2000, desc: '扣2000' },
  { id: 5, name: '火车站', type: 'station', icon: '🚂', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 6, name: '广州路', type: 'property', group: 'light-blue', icon: '🏣', price: 1000, rent: [60, 300, 900, 2700, 4000], houseCost: 500 },
  { id: 7, name: '机会', type: 'chance', icon: '❓', desc: '?事件' },
  { id: 8, name: '深圳路', type: 'property', group: 'light-blue', icon: '🏬', price: 1000, rent: [60, 300, 900, 2700, 4000], houseCost: 500 },
  { id: 9, name: '杭州路', type: 'property', group: 'light-blue', icon: '🏨', price: 1200, rent: [80, 400, 1000, 3000, 4500], houseCost: 600 },
  { id: 10, name: '监狱', type: 'jail', icon: '🔒', desc: '只是参观' },
  { id: 11, name: '南京路', type: 'property', group: 'pink', icon: '🏪', price: 1400, rent: [100, 500, 1500, 4500, 6250], houseCost: 700 },
  { id: 12, name: '电力公司', type: 'utility', icon: '⚡', price: 1500, desc: '按骰子收费' },
  { id: 13, name: '成都路', type: 'property', group: 'pink', icon: '🏩', price: 1400, rent: [100, 500, 1500, 4500, 6250], houseCost: 700 },
  { id: 14, name: '武汉路', type: 'property', group: 'pink', icon: '🏫', price: 1600, rent: [120, 600, 1800, 5000, 7000], houseCost: 800 },
  { id: 15, name: '汽车站', type: 'station', icon: '🚌', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 16, name: '西安路', type: 'property', group: 'orange', icon: '🏭', price: 1800, rent: [140, 700, 2000, 5500, 7500], houseCost: 900 },
  { id: 17, name: '宝箱', type: 'chest', icon: '📦', desc: '抽卡' },
  { id: 18, name: '重庆路', type: 'property', group: 'orange', icon: '🏦', price: 1800, rent: [140, 700, 2000, 5500, 7500], houseCost: 900 },
  { id: 19, name: '天津路', type: 'property', group: 'orange', icon: '🏤', price: 2000, rent: [160, 800, 2200, 6000, 8000], houseCost: 1000 },
  { id: 20, name: '停车场', type: 'parking', icon: '🅿️', desc: '免费停车' },
  { id: 21, name: '大连路', type: 'property', group: 'red', icon: '🏗️', price: 2200, rent: [180, 900, 2500, 7000, 8750], houseCost: 1100 },
  { id: 22, name: '机会', type: 'chance', icon: '❓', desc: '?事件' },
  { id: 23, name: '青岛路', type: 'property', group: 'red', icon: '🏘️', price: 2200, rent: [180, 900, 2500, 7000, 8750], houseCost: 1100 },
  { id: 24, name: '厦门路', type: 'property', group: 'red', icon: '🏰', price: 2400, rent: [200, 1000, 3000, 7500, 9250], houseCost: 1200 },
  { id: 25, name: '地铁站', type: 'station', icon: '🚇', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 26, name: '苏州路', type: 'property', group: 'yellow', icon: '🏯', price: 2600, rent: [220, 1100, 3300, 8000, 9750], houseCost: 1300 },
  { id: 27, name: '宁波路', type: 'property', group: 'yellow', icon: '🎪', price: 2600, rent: [220, 1100, 3300, 8000, 9750], houseCost: 1300 },
  { id: 28, name: '自来水公司', type: 'utility', icon: '💧', price: 1500, desc: '按骰子收费' },
  { id: 29, name: '无锡路', type: 'property', group: 'yellow', icon: '🎡', price: 2800, rent: [240, 1200, 3600, 8500, 10250], houseCost: 1400 },
  { id: 30, name: '进监狱', type: 'goto-jail', icon: '🚔', desc: '被捕入狱' },
  { id: 31, name: '长沙路', type: 'property', group: 'green', icon: '🏡', price: 3000, rent: [260, 1300, 3900, 9000, 11000], houseCost: 1500 },
  { id: 32, name: '福州路', type: 'property', group: 'green', icon: '🏠', price: 3000, rent: [260, 1300, 3900, 9000, 11000], houseCost: 1500 },
  { id: 33, name: '宝箱', type: 'chest', icon: '📦', desc: '抽卡' },
  { id: 34, name: '昆明路', type: 'property', group: 'green', icon: '🏞️', price: 3200, rent: [280, 1500, 4500, 10000, 12000], houseCost: 1600 },
  { id: 35, name: '飞机场', type: 'station', icon: '✈️', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 36, name: '机会', type: 'chance', icon: '❓', desc: '?事件' },
  { id: 37, name: '三亚路', type: 'property', group: 'dark-blue', icon: '🏖️', price: 3500, rent: [350, 1750, 5000, 11000, 13000], houseCost: 1750 },
  { id: 38, name: '奢侈品税', type: 'tax', icon: '💰', amount: 1000, desc: '扣1000' },
  { id: 39, name: '拉萨路', type: 'property', group: 'dark-blue', icon: '⛰️', price: 4000, rent: [500, 2000, 6000, 14000, 17000], houseCost: 2000 }
];

// 游戏状态
let gameState = {
  isActive: false,
  players: [],
  currentPlayer: 0,
  cells: BOARD_CELLS,
  round: 1,
  logs: []
};

// 初始化游戏
function initMonopolyGame() {
  renderBoard();
  initPlayers();
  updateUI();
  addLog('游戏开始！祝大家玩得开心！', 'system');
}

// 渲染棋盘
function renderBoard() {
  const $board = $('#mp-board');
  $board.empty();
  
  BOARD_CELLS.forEach((cell, index) => {
    const pos = getCellPosition(index);
    const $cell = createCellElement(cell, pos);
    $board.append($cell);
  });
}

// 计算格子位置（环形布局）- 加大版
// 棋盘内部710px(750-20-20padding)，角落120px，剩余470px分给9个格子 = 52px/格
// 标准大富翁布局（逆时针方向）:
// 0:起点(右下) -> 1-9:底边(从右向左) -> 10:监狱(左下) -> 11-19:左边(从下向上) 
// -> 20:停车场(左上) -> 21-29:顶边(从左向右) -> 30:进监狱(右上) -> 31-39:右边(从上向下)
function getCellPosition(index) {
  const cornerSize = 120;  // 角落格子大小（增大）
  const normalSize = 52;   // 普通格子大小 (470px / 9格 ≈ 52px)
  const boardSize = 710;   // 棋盘内部可用大小(750-20-20)
  const offset = 20;       // 边距(padding)
  
  // 底部行（从右到左：0-10）
  if (index <= 10) {
    if (index === 0) {
      // 起点 - 右下角
      return { bottom: offset, right: offset, width: cornerSize, height: cornerSize };
    } else if (index === 10) {
      // 监狱 - 左下角
      return { bottom: offset, left: offset, width: cornerSize, height: cornerSize };
    } else {
      // 底部普通格子 (1-9) - 从右向左排列
      const rightPos = offset + cornerSize + (index - 1) * normalSize;
      return { bottom: offset, right: rightPos, width: normalSize, height: cornerSize };
    }
  }
  
  // 左侧列（从下到上：11-20）
  if (index <= 20) {
    if (index === 20) {
      // 停车场 - 左上角
      return { top: offset, left: offset, width: cornerSize, height: cornerSize };
    } else {
      // 左侧普通格子 (11-19) - 从下向上排列
      const bottomPos = offset + cornerSize + (index - 11) * normalSize;
      return { left: offset, bottom: bottomPos, width: cornerSize, height: normalSize };
    }
  }
  
  // 顶部行（从左到右：21-30）
  if (index <= 30) {
    if (index === 30) {
      // 进监狱 - 右上角
      return { top: offset, right: offset, width: cornerSize, height: cornerSize };
    } else {
      // 顶部普通格子 (21-29) - 从左向右排列
      const leftPos = offset + cornerSize + (index - 21) * normalSize;
      return { top: offset, left: leftPos, width: normalSize, height: cornerSize };
    }
  }
  
  // 右侧列（从上到下：31-39）
  // 右侧普通格子 (31-39) - 从上向下排列
  const topPos = offset + cornerSize + (index - 31) * normalSize;
  return { right: offset, top: topPos, width: cornerSize, height: normalSize };
}

// 创建格子元素
function createCellElement(cell, pos) {
  const isCorner = [0, 10, 20, 30].includes(cell.id);
  const style = Object.entries(pos).map(([k, v]) => `${k}: ${v}px`).join('; ');
  
  // 确定图标显示
  let iconHtml = '';
  if (cell.icon) {
    iconHtml = `<div class="cell-icon-main">${cell.icon}</div>`;
  } else if (cell.type === 'station') {
    iconHtml = `<div class="cell-icon-main">🚉</div>`;
  }
  
  // 描述文字
  let descHtml = '';
  if (cell.desc) {
    descHtml = `<div class="cell-desc">${cell.desc}</div>`;
  } else if (cell.price) {
    descHtml = `<div class="cell-price-tag">¥${cell.price}</div>`;
  } else if (cell.amount) {
    descHtml = `<div class="cell-tax-amount">-¥${cell.amount}</div>`;
  }
  
  let html = `<div class="mp-cell ${cell.type} ${cell.group || ''} ${isCorner ? 'corner' : ''}" 
                   data-id="${cell.id}" style="${style}" title="${cell.name}${cell.price ? ' ¥'+cell.price : ''}">`;
  
  // 色条（地产）
  if (cell.group) {
    html += `<div class="cell-color-bar"></div>`;
  }
  
  // 格子内容容器
  html += `<div class="cell-content">`;
  
  // 名称
  html += `<div class="cell-name ${isCorner ? 'corner-name' : ''}">${cell.name}</div>`;
  
  // 图标
  html += iconHtml;
  
  // 价格/描述
  html += descHtml;
  
  html += `</div>`;
  
  // 房子容器
  html += `<div class="cell-houses" id="houses-${cell.id}"></div>`;
  
  // 玩家棋子容器
  html += `<div class="cell-pieces" id="pieces-${cell.id}"></div>`;
  
  // 角落格子特殊样式
  if (isCorner) {
    html += `<div class="corner-bg-icon">${cell.icon || ''}</div>`;
  }
  
  html += '</div>';
  
  return $(html);
}

// 默认头像图片（base64）用于单机模式
const SINGLEPLAYER_DEFAULT_AVATAR = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMjAiIGN5PSIyMCIgcj0iMjAiIGZpbGw9IiMzYjgyZjYiLz4KPHN2ZyB4PSI4IiB5PSI4IiB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPgo8cGF0aCBkPSJNMTIgMTJDOTM0NSAxMiA4IDkuMzE0NSA4IDZTOEYzMTQ1IDYgNiA2UzYgOS4zMTQ1IDYgMTJTNiAxOC4zMTQ1IDEyIDE4LjMxNDUgMTIgMTJaIi8+Cjwvc3ZnPgo8L3N2Zz4=';

// 初始化玩家
function initPlayers() {
  gameState.players = [
    { id: 'p1', name: '我', avatar: SINGLEPLAYER_DEFAULT_AVATAR, color: '#3b82f6', money: MONOPOLY_CONFIG.START_MONEY, position: 0, properties: [], jailTurns: 0, isAI: false },
    { id: 'p2', name: '机器人A', avatar: SINGLEPLAYER_DEFAULT_AVATAR, color: '#ef4444', money: MONOPOLY_CONFIG.START_MONEY, position: 0, properties: [], jailTurns: 0, isAI: true },
    { id: 'p3', name: '机器人B', avatar: SINGLEPLAYER_DEFAULT_AVATAR, color: '#22c55e', money: MONOPOLY_CONFIG.START_MONEY, position: 0, properties: [], jailTurns: 0, isAI: true },
    { id: 'p4', name: '机器人C', avatar: SINGLEPLAYER_DEFAULT_AVATAR, color: '#f59e0b', money: MONOPOLY_CONFIG.START_MONEY, position: 0, properties: [], jailTurns: 0, isAI: true }
  ];
  gameState.currentPlayer = 0;
}

/** 将服务端棋盘同步到本地 BOARD_CELLS（多人模式开局/断线重连用） */
function applyServerCellsToLocalBoard(serverCells) {
  if (!serverCells || !serverCells.length) return;
  serverCells.forEach((sc) => {
    const local = BOARD_CELLS.find((c) => c.id === sc.id);
    if (local) {
      local.owner = sc.owner != null ? sc.owner : null;
      local.houses = sc.houses != null ? sc.houses : 0;
    }
  });
}

/** 根据 BOARD_CELLS.owner / houses 刷新格子描边与小房子标记 */
function refreshBoardOwnershipVisuals() {
  BOARD_CELLS.forEach((cell) => {
    const $cell = $(`.mp-cell[data-id="${cell.id}"]`);
    if (!$cell.length) return;
    $cell.removeClass('mp-owned').css('--mp-owner-color', '');
    const $houses = $(`#houses-${cell.id}`);
    $houses.empty();

    if (cell.owner != null && cell.owner !== '') {
      const owner = gameState.players.find((p) => String(p.id) === String(cell.owner));
      const color = owner && owner.color ? owner.color : '#94a3b8';
      $cell.addClass('mp-owned').css('--mp-owner-color', color);
    }

    const h = Number(cell.houses) || 0;
    if (h >= 5) {
      $houses.append('<div class="cell-hotel" title="酒店"></div>');
    } else if (h > 0) {
      for (let i = 0; i < h; i++) {
        $houses.append('<div class="cell-house"></div>');
      }
    }
  });
}

window.applyServerCellsToLocalBoard = applyServerCellsToLocalBoard;

// 更新UI
function updateUI() {
  renderPlayers();
  renderPieces();
  updateDiceArea();
  refreshBoardOwnershipVisuals();
}

// 渲染玩家面板
// 默认头像图片（base64）
const DEFAULT_AVATAR_IMG = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMjAiIGN5PSIyMCIgcj0iMjAiIGZpbGw9IiMzYjgyZjYiLz4KPHN2ZyB4PSI4IiB5PSI4IiB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPgo8cGF0aCBkPSJNMTIgMTJDOTM0NSAxMiA4IDkuMzE0NSA4IDZTOEYzMTQ1IDYgNiA2UzYgOS4zMTQ1IDYgMTJTNiAxOC4zMTQ1IDEyIDE4LjMxNDUgMTIgMTJaIi8+Cjwvc3ZnPgo8L3N2Zz4=';

function renderPlayers() {
  const $container = $('#mp-players');
  $container.empty();
  
  // 按资金排序
  const sorted = [...gameState.players].sort((a, b) => b.money - a.money);
  
  // 渲染玩家头像 - 统一使用图片
  function renderPlayerAvatar(avatar) {
    let avatarUrl = getFullAvatarUrl(avatar) || DEFAULT_AVATAR_IMG;
    return `<img src="${avatarUrl}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR_IMG}'">`;
  }
  
  sorted.forEach((player, rank) => {
    const isActive = gameState.players[gameState.currentPlayer].id === player.id;
    const isBankrupt = !!player.isBankrupt || player.money <= 0;
    
    const $card = $(`
      <div class="mp-player-card ${isActive ? 'active' : ''} ${isBankrupt ? 'bankrupt' : ''}">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div class="mp-player-avatar" style="border-color: ${player.color}; overflow: hidden; display: flex; align-items: center; justify-content: center;">
            ${renderPlayerAvatar(player.avatar)}
          </div>
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="color: #fbbf24; font-weight: 700;">#${rank + 1}</span>
              <h3 style="color: #fff; margin: 0;">${player.name}</h3>
              ${isActive ? '<span style="background: #f59e0b; color: #fff; padding: 2px 8px; border-radius: 10px; font-size: 11px;">回合</span>' : ''}
            </div>
            <div class="mp-player-money">¥${player.money.toLocaleString()}</div>
          </div>
        </div>
        <div class="mp-player-stats">
          <div class="mp-stat">
            <span>🏠</span>
            <span>${player.properties.length}块地</span>
          </div>
          <div class="mp-stat">
            <span>📍</span>
            <span>位置${player.position}</span>
          </div>
        </div>
      </div>
    `);
    
    $container.append($card);
  });
}

// 渲染棋子
function renderPieces() {
  // 清空所有棋子
  $('.cell-pieces').empty();
  
  // 按位置分组玩家
  const positionMap = {};
  gameState.players.forEach((player, index) => {
    if (!positionMap[player.position]) {
      positionMap[player.position] = [];
    }
    positionMap[player.position].push({ player, index });
  });
  
  // 渲染棋子头像 - 统一使用emoji（棋子太小不适合显示图片）
  function renderPieceAvatar(avatar) {
    // 棋子使用固定的emoji标识
    return '●';
  }
  
  // 渲染棋子
  Object.entries(positionMap).forEach(([pos, players]) => {
    const $container = $(`#pieces-${pos}`);
    players.forEach(({ player, index }, i) => {
      const offsetX = (i % 2) * 20;
      const offsetY = Math.floor(i / 2) * 20;
      
      const $piece = $(`
        <div class="mp-piece ${player.isMoving ? 'moving' : ''}"
             style="background: ${player.color}; left: ${offsetX}px; top: ${offsetY}px;"
             title="${player.name}">
          ${renderPieceAvatar(player.avatar)}
        </div>
      `);
      
      $container.append($piece);
    });
  });
}

// 更新骰子区域
function updateDiceArea() {
  const currentPlayer = gameState.players[gameState.currentPlayer];
  
  // 多人模式：检查是否是自己的回合
  let isMyTurn;
  if (typeof isMultiplayerMode !== 'undefined' && isMultiplayerMode) {
    isMyTurn = currentPlayer.id === currentUser.id;
  } else {
    // 单机模式：检查是否是AI
    isMyTurn = !currentPlayer.isAI;
  }
  
  $('#mp-dice-btn').prop('disabled', !isMyTurn);
  
  if (isMyTurn) {
    $('#mp-dice-btn').html('<i class="fas fa-dice"></i> 掷骰子');
  } else {
    $('#mp-dice-btn').html(`<i class="fas fa-spinner fa-spin"></i> ${currentPlayer.name} 的回合...`);
  }
}

// 掷骰子
function rollDice() {
  // 多人模式由 multiplayer.js 处理
  if (typeof isMultiplayerMode !== 'undefined' && isMultiplayerMode) {
    return;
  }
  performLocalRollDice();
}

// 本地掷骰子（单机模式）
function performLocalRollDice() {
  const player = gameState.players[gameState.currentPlayer];
  
  // 动画
  $('#mp-dice-1, #mp-dice-2').addClass('rolling');
  $('#mp-dice-btn').prop('disabled', true);
  
  let rolls = 0;
  const rollInterval = setInterval(() => {
    $('#mp-dice-1').html(getDiceEmoji(Math.floor(Math.random() * 6) + 1));
    $('#mp-dice-2').html(getDiceEmoji(Math.floor(Math.random() * 6) + 1));
    rolls++;
    
    if (rolls >= 10) {
      clearInterval(rollInterval);
      performRoll();
    }
  }, 100);
}

// 将本地掷骰子函数暴露到全局作用域，供 multiplayer.js 调用
window.performLocalRollDice = performLocalRollDice;

// AI掷骰子（无动画）
function aiRollDice() {
  const dice1 = Math.floor(Math.random() * 6) + 1;
  const dice2 = Math.floor(Math.random() * 6) + 1;
  
  $('#mp-dice-1').html(getDiceEmoji(dice1));
  $('#mp-dice-2').html(getDiceEmoji(dice2));
  
  const total = dice1 + dice2;
  const player = gameState.players[gameState.currentPlayer];
  
  addLog(`${player.name} 掷出 ${dice1} + ${dice2} = ${total} 点`, 'player');
  
  // 移动玩家
  movePlayer(player, total);
}

function getDiceEmoji(num) {
  const dots = '●'.repeat(num);
  return `<div class="dice-face" data-value="${num}">${dots.split('').map(() => '<div class="dice-dot"></div>').join('')}</div>`;
}

function performRoll() {
  const dice1 = Math.floor(Math.random() * 6) + 1;
  const dice2 = Math.floor(Math.random() * 6) + 1;
  
  $('#mp-dice-1').removeClass('rolling').html(getDiceEmoji(dice1));
  $('#mp-dice-2').removeClass('rolling').html(getDiceEmoji(dice2));
  
  const total = dice1 + dice2;
  const player = gameState.players[gameState.currentPlayer];
  
  addLog(`${player.name} 掷出 ${dice1} + ${dice2} = ${total} 点`, 'player');
  
  // 移动玩家
  movePlayer(player, total);
}

// 移动玩家
function movePlayer(player, steps) {
  player.isMoving = true;
  renderPieces();
  
  let currentStep = 0;
  const moveInterval = setInterval(() => {
    player.position = (player.position + 1) % 40;
    currentStep++;
    
    // 经过起点
    if (player.position === 0 && currentStep < steps) {
      player.money += MONOPOLY_CONFIG.SALARY;
      addLog(`🎉 ${player.name} 经过起点，获得 ¥${MONOPOLY_CONFIG.SALARY}`, 'money');
    }
    
    renderPieces();
    
    if (currentStep >= steps) {
      clearInterval(moveInterval);
      player.isMoving = false;
      handleLanding(player);
    }
  }, 200);
}

// 处理落点
function handleLanding(player) {
  const cell = BOARD_CELLS[player.position];
  
  switch(cell.type) {
    case 'property':
      handleProperty(player, cell);
      break;
    case 'station':
      handleStation(player, cell);
      break;
    case 'utility':
      handleUtility(player, cell);
      break;
    case 'tax':
      handleTax(player, cell);
      break;
    case 'chest':
    case 'chance':
      handleCard(player, cell);
      break;
    case 'jail':
      addLog(`⛓️ ${player.name} 只是 visiting 监狱`, 'system');
      endTurn();
      break;
    case 'goto-jail':
      goToJail(player);
      break;
    case 'parking':
      addLog(`🅿️ ${player.name} 到达停车场，休息一回合`, 'system');
      endTurn();
      break;
    default:
      endTurn();
  }
  
  updateUI();
}

// 处理地产
function handleProperty(player, cell) {
  const owner = gameState.players.find(p => p.properties.includes(cell.id));
  
  if (!owner) {
    // 可购买
    if (!player.isAI) {
      showBuyModal(player, cell);
    } else {
      // AI自动购买逻辑 - 如果资金充足就70%概率购买
      if (player.money >= cell.price * 2) {  // 保留2倍资金
        buyProperty(player, cell);
        // AI购买后检查能否建房
        setTimeout(() => {
          if (canBuildHouse(player, cell) && player.money >= cell.houseCost * 3) {
            buildHouse(player, cell);
          }
          endTurn();
        }, 500);
      } else {
        addLog(`${player.name} 放弃购买 ${cell.name}`, 'system');
        endTurn();
      }
    }
  } else if (owner.id !== player.id) {
    // 付租金
    const rent = calculateRent(cell, owner);
    player.money -= rent;
    owner.money += rent;
    addLog(`💰 ${player.name} 支付 ¥${rent} 租金给 ${owner.name}`, 'money');
    checkBankrupt(player);
    updateUI();
    endTurn();
  } else {
    // 自己的地，可建房子
    if (canBuildHouse(player, cell)) {
      if (!player.isAI) {
        showBuildModal(player, cell);
      } else {
        // AI建房逻辑
        if (player.money >= cell.houseCost * 3) {
          buildHouse(player, cell);
        }
        endTurn();
      }
    } else {
      endTurn();
    }
  }
}

// 建房（直接建，不显示对话框）
function buildHouse(player, cell) {
  if (!cell.houses) cell.houses = 0;
  if (cell.houses < 5 && player.money >= cell.houseCost) {
    player.money -= cell.houseCost;
    cell.houses++;
    const type = cell.houses === 5 ? '酒店' : `第${cell.houses}个房子`;
    addLog(`🏗️ ${player.name} 在 ${cell.name} 建造了 ${type}`, 'system');
    updateUI();
  }
}

// 处理车站
function handleStation(player, cell) {
  const owner = gameState.players.find(p => p.properties.includes(cell.id));
  
  if (!owner) {
    if (!player.isAI) {
      showBuyModal(player, cell);
    } else {
      if (player.money >= cell.price * 2) {
        buyProperty(player, cell);
      } else {
        addLog(`${player.name} 放弃购买 ${cell.name}`, 'system');
      }
      endTurn();
    }
  } else if (owner.id !== player.id) {
    // 计算车站租金 - 根据拥有车站数量
    const ownedStations = BOARD_CELLS.filter(c => c.type === 'station' && owner.properties.includes(c.id)).length;
    const rent = cell.rent[ownedStations - 1];
    player.money -= rent;
    owner.money += rent;
    addLog(`🚂 ${player.name} 支付 ¥${rent} 车站使用费给 ${owner.name}`, 'money');
    checkBankrupt(player);
    updateUI();
    endTurn();
  } else {
    endTurn();
  }
}

// 处理公共设施
function handleUtility(player, cell) {
  const owner = gameState.players.find(p => p.properties.includes(cell.id));
  
  if (!owner) {
    if (!player.isAI) {
      showBuyModal(player, cell);
    } else {
      if (player.money >= cell.price * 2) {
        buyProperty(player, cell);
      } else {
        addLog(`${player.name} 放弃购买 ${cell.name}`, 'system');
      }
      endTurn();
    }
  } else if (owner.id !== player.id) {
    // 投掷骰子决定租金
    const dice1 = Math.floor(Math.random() * 6) + 1;
    const dice2 = Math.floor(Math.random() * 6) + 1;
    const multiplier = (owner.properties.filter(id => BOARD_CELLS[id]?.type === 'utility').length === 2) ? 10 : 4;
    const rent = (dice1 + dice2) * multiplier;
    player.money -= rent;
    owner.money += rent;
    addLog(`💡 ${player.name} 掷出 ${dice1}+${dice2}=${dice1+dice2}，支付 ¥${rent}  utility费给 ${owner.name}`, 'money');
    checkBankrupt(player);
    updateUI();
    endTurn();
  } else {
    endTurn();
  }
}

// 处理税收
function handleTax(player, cell) {
  player.money -= cell.amount;
  addLog(`💸 ${player.name} 支付 ${cell.name} ¥${cell.amount}`, 'money');
  checkBankrupt(player);
  updateUI();
  endTurn();
}

// 处理卡片（机会/宝箱）
function handleCard(player, cell) {
  const events = [
    { text: '银行错误！获得¥2000', effect: (p) => { p.money += 2000; } },
    { text: '支付医疗费¥1000', effect: (p) => { p.money -= 1000; } },
    { text: '股票大涨！获得¥1500', effect: (p) => { p.money += 1500; } },
    { text: '维修房屋！支付¥800', effect: (p) => { p.money -= 800; } },
    { text: '赢得彩票！获得¥1000', effect: (p) => { p.money += 1000; } },
    { text: '交通罚款！支付¥300', effect: (p) => { p.money -= 300; } },
    { text: '生日红包！获得¥500', effect: (p) => { p.money += 500; } },
    { text: '投资失败！损失¥1200', effect: (p) => { p.money -= 1200; } }
  ];
  
  const event = events[Math.floor(Math.random() * events.length)];
  event.effect(player);
  addLog(`🎴 【${cell.type === 'chest' ? '宝箱' : '机会'}】${player.name} ${event.text}`, 'system');
  checkBankrupt(player);
  updateUI();
  endTurn();
}

// 进监狱
function goToJail(player) {
  player.position = 10;  // 监狱位置
  player.jailTurns = 3;
  addLog(`🚔 ${player.name} 被送进监狱！`, 'system');
  updateUI();
  endTurn();
}

// 计算租金
function calculateRent(cell, owner) {
  // 检查是否拥有全部同色地产
  const sameGroup = BOARD_CELLS.filter(c => c.group === cell.group);
  const ownedInGroup = sameGroup.filter(c => owner.properties.includes(c.id));
  const hasMonopoly = ownedInGroup.length === sameGroup.length;
  
  let rent = cell.rent[0];
  
  // 如果有房子/酒店
  if (cell.houses) {
    rent = cell.rent[cell.houses];
  } else if (hasMonopoly) {
    // 垄断双倍租金
    rent *= 2;
  }
  
  return rent;
}

// 购买地产
function buyProperty(player, cell) {
  player.money -= cell.price;
  player.properties.push(cell.id);
  addLog(`✅ ${player.name} 购买了 ${cell.name} (¥${cell.price})`, 'money');
  updateUI();
}

// 显示购买对话框
function showBuyModal(player, cell) {
  const $modal = $('#mp-modal');
  $modal.removeClass('hidden');
  
  $modal.find('.mp-modal-title').text('购买地产');
  $modal.find('.mp-modal-content').html(`
    <div style="text-align: center; padding: 20px;">
      <div style="font-size: 48px; margin-bottom: 16px;">🏠</div>
      <h3 style="color: #fff; margin-bottom: 8px;">${cell.name}</h3>
      <p style="color: rgba(255,255,255,0.7);">价格: <span style="color: #22c55e; font-size: 24px; font-weight: 700;">¥${cell.price}</span></p>
      ${cell.rent ? `<p style="color: rgba(255,255,255,0.5); font-size: 14px;">基础租金: ¥${cell.rent[0]}</p>` : ''}
    </div>
  `);
  
  $modal.find('.mp-modal-btn.confirm').text('购买').off('click').on('click', () => {
    if (player.money >= cell.price) {
      buyProperty(player, cell);
      hideModal();
      // 购买后可以建房子
      if (canBuildHouse(player, cell)) {
        setTimeout(() => showBuildModal(player, cell), 500);
      } else {
        endTurn();
      }
    } else {
      alert('资金不足！');
      hideModal();
      endTurn();
    }
  });
  
  $modal.find('.mp-modal-btn.cancel').text('放弃').off('click').on('click', () => {
    hideModal();
    endTurn();
  });
}

// 判断能否建房子
function canBuildHouse(player, cell) {
  if (!cell.houseCost) return false;
  
  // 检查是否拥有全部同色地产
  const sameGroup = BOARD_CELLS.filter(c => c.group === cell.group);
  const ownedInGroup = sameGroup.filter(c => player.properties.includes(c.id));
  
  return ownedInGroup.length === sameGroup.length;
}

// 显示建房对话框
function showBuildModal(player, cell) {
  const currentHouses = cell.houses || 0;
  if (currentHouses >= 5) {
    endTurn();
    return;
  }
  
  const isHotel = currentHouses === 4;
  const title = isHotel ? '升级酒店' : '建造房子';
  const icon = isHotel ? '🏨' : '🏠';
  const actionText = isHotel ? '升级' : `建造第 ${currentHouses + 1} 个房子`;
  const btnText = isHotel ? '升级' : '建造';
  
  // 恢复原始模态框结构并填充内容
  $('#mp-modal').html(`
    <div class="mp-modal">
      <div class="mp-modal-title">${title}</div>
      <div class="mp-modal-content">
        <div style="text-align: center; padding: 20px;">
          <div style="font-size: 48px; margin-bottom: 16px;">${icon}</div>
          <h3 style="color: #fff; margin-bottom: 8px;">${cell.name}</h3>
          <p style="color: rgba(255,255,255,0.7);">${actionText}</p>
          <p style="color: #22c55e; font-size: 24px; font-weight: 700;">¥${cell.houseCost}</p>
          <p style="color: rgba(255,255,255,0.5); font-size: 14px;">新租金: ¥${cell.rent[currentHouses + 1]}</p>
        </div>
      </div>
      <div class="mp-modal-actions">
        <button class="mp-modal-btn cancel" onclick="hideModal(); endTurn();">下次再说</button>
        <button class="mp-modal-btn confirm" id="build-confirm-btn">${btnText}</button>
      </div>
    </div>
  `).addClass('mp-modal-overlay').removeClass('hidden');
  
  // 绑定建造按钮事件
  document.getElementById('build-confirm-btn').onclick = function() {
    if (player.money >= cell.houseCost) {
      player.money -= cell.houseCost;
      cell.houses = (cell.houses || 0) + 1;
      addLog(`🏗️ ${player.name} 在 ${cell.name} 建造了 ${isHotel ? '酒店' : '房子'}`, 'system');
      updateUI();
      hideModal();
    }
    endTurn();
  };
}

// 隐藏对话框
function hideModal() {
  $('#mp-modal').addClass('hidden');
}

// 结束回合
function endTurn() {
  // 找到下一个未破产的玩家
  let nextPlayer = (gameState.currentPlayer + 1) % gameState.players.length;
  let loopCount = 0;
  
  while (gameState.players[nextPlayer].money <= 0 && loopCount < gameState.players.length) {
    nextPlayer = (nextPlayer + 1) % gameState.players.length;
    loopCount++;
  }
  
  gameState.currentPlayer = nextPlayer;
  
  // 检查游戏结束
  const alivePlayers = gameState.players.filter(p => p.money > 0);
  if (alivePlayers.length === 1) {
    endGame(alivePlayers[0]);
    return;
  }
  
  updateUI();
  
  // AI自动玩
  const currentPlayer = gameState.players[gameState.currentPlayer];
  if (currentPlayer.isAI) {
    setTimeout(() => aiRollDice(), 1500);
  }
}

// 检查破产
function checkBankrupt(player) {
  if (player.money <= 0) {
    addLog(`💀 ${player.name} 破产了！`, 'system');
    // 所有地产归还银行
    player.properties = [];
  }
}

// 游戏结束
function endGame(winner) {
  addLog(`🎉 游戏结束！${winner.name} 获得胜利！`, 'system');
  showCelebration();
  
  setTimeout(() => {
    alert(`恭喜 ${winner.name} 获得胜利！\n最终资产: ¥${winner.money.toLocaleString()}`);
    closeGame();
  }, 2000);
}

// 添加日志
function addLog(message, type) {
  const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const $log = $(`<div class="mp-log-item ${type}">[${time}] ${message}</div>`);
  
  $('#mp-logs').prepend($log);
  gameState.logs.push({ time, message, type });
  
  // 只保留最近50条
  if ($('#mp-logs').children().length > 50) {
    $('#mp-logs').children().last().remove();
  }
}

// 庆祝动画
function showCelebration() {
  const $celebration = $('#mp-celebration');
  $celebration.removeClass('hidden');
  
  const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
  
  for (let i = 0; i < 100; i++) {
    const $confetti = $(`<div class="confetti" style="
      left: ${Math.random() * 100}%;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      animation-delay: ${Math.random() * 2}s;
      animation-duration: ${2 + Math.random() * 2}s;
    "></div>`);
    $celebration.append($confetti);
  }
  
  setTimeout(() => {
    $celebration.addClass('hidden').empty();
  }, 5000);
}

// 打开游戏
function openMonopolyGame() {
  // 如果已经在游戏中，直接显示游戏界面
  if ($('#monopoly-launcher').is(':visible')) {
    return;
  }
  
  // 如果正在多人游戏中，直接显示
  if (typeof isMultiplayerMode !== 'undefined' && isMultiplayerMode && 
      typeof gameRoom !== 'undefined' && gameRoom && gameRoom.status === 'playing') {
    $('#monopoly-launcher').removeClass('hidden');
    renderBoard();
    updateUI();
    return;
  }

  if (typeof isMultiplayerMode !== 'undefined' && isMultiplayerMode && typeof gameRoom !== 'undefined' && gameRoom && gameRoom.id && gameRoom.status === 'waiting') {
    $('#monopoly-launcher').removeClass('hidden');
    if (typeof showInvitePanel === 'function') showInvitePanel();
    return;
  }
  
  const selector = document.getElementById('mp-mode-selector');
  
  if (selector) {
    selector.classList.remove('hidden');
    selector.style.display = 'flex';
    selector.style.visibility = 'visible';
    selector.style.opacity = '1';
    selector.style.zIndex = '999999';
  }
}

// 处理模式选择
function selectSinglePlayerMode() {
  $('#mp-mode-selector').addClass('hidden');
  if (typeof window.cleanupMonopolySession === 'function') {
    window.cleanupMonopolySession();
  }
  $('#monopoly-launcher').removeClass('hidden');
  initMonopolyGame();
}

function selectMultiplayerMode() {
  $('#mp-mode-selector').addClass('hidden');
  createGameRoom();
}

// 关闭游戏
function closeGame() {
  if (typeof window.cleanupMonopolySession === 'function') {
    window.cleanupMonopolySession();
  }
  $('#monopoly-launcher').addClass('hidden');
  $('#mp-modal').addClass('hidden');
  gameState.isActive = false;
}

// 显示游戏规则
function showGameRules() {
  // 恢复原始模态框结构
  $('#mp-modal').html(`
    <div class="mp-modal">
      <div class="mp-modal-title">游戏规则</div>
      <div class="mp-modal-content">
        <div style="padding: 20px; line-height: 1.8; color: rgba(255,255,255,0.9);">
          <h4 style="color: #fbbf24; margin-bottom: 16px;">🏛️ 大富翁游戏规则</h4>
          <ol style="padding-left: 20px;">
            <li><strong>掷骰子移动</strong> - 轮流掷骰子，按点数顺时针移动</li>
            <li><strong>购买地产</strong> - 停在空地可购买，价格显示在格子上</li>
            <li><strong>收取租金</strong> - 他人停在你的地产需付租金</li>
            <li><strong>建造房屋</strong> - 集齐同色地产可建房子增加租金</li>
            <li><strong>经过起点</strong> - 每次经过起点获得 ¥2000</li>
            <li><strong>特殊格子</strong> - 宝箱/机会有随机事件，税金需缴费</li>
            <li><strong>破产判定</strong> - 资金归零即破产，退出游戏</li>
            <li><strong>胜利条件</strong> - 最后存活的玩家获胜！</li>
          </ol>
          <h4 style="color: #fbbf24; margin: 20px 0 12px;">💡 小技巧</h4>
          <ul style="padding-left: 20px; color: rgba(255,255,255,0.7);">
            <li>车站和公共设施也是很好的投资</li>
            <li>尽早集齐同色地产可以建房子赚大钱</li>
            <li>留足现金，别把所有钱都用来买地</li>
          </ul>
        </div>
      </div>
      <div class="mp-modal-actions">
        <button class="mp-modal-btn confirm" onclick="hideModal()">知道了</button>
        <button class="mp-modal-btn cancel" style="display: none;">取消</button>
      </div>
    </div>
  `).addClass('mp-modal-overlay').removeClass('hidden');
}

// 显示提示
function showToast(message, type = 'info') {
  const $toast = $(`<div class="mp-toast ${type}">${message}</div>`);
  $('body').append($toast);
  setTimeout(() => $toast.remove(), 3000);
}

// 初始化
$(document).ready(function() {
  // 绑定大富翁按钮点击事件
  $(document).on('click', '#menu-hall-monopoly, #menu-cg-monopoly', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $('#hall-settings-menu, #cg-settings-menu').removeClass('open');
    openMonopolyGame();
  });
  
  // 绑定模式选择按钮
  $(document).on('click', '#btn-single-mode', function() {
    selectSinglePlayerMode();
  });
  
  $(document).on('click', '#btn-multi-mode', function() {
    selectMultiplayerMode();
  });
});
