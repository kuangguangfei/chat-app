/**
 * 大富翁游戏逻辑 - 完整版40格 + 多人实时同步
 */

// ==================== 游戏配置 ====================
const BOARD_CELLS = [
  { id: 0, name: '起点', type: 'start', icon: '🚩' },
  { id: 1, name: '北京路', type: 'property', icon: '🏠', group: 'brown', price: 600, rent: [20, 100, 300, 900, 1600], buildCost: 500 },
  { id: 2, name: '宝箱', type: 'chest', icon: '📦' },
  { id: 3, name: '上海路', type: 'property', icon: '🏠', group: 'brown', price: 800, rent: [40, 200, 600, 1800, 3200], buildCost: 500 },
  { id: 4, name: '所得税', type: 'tax', icon: '💸', amount: 2000 },
  { id: 5, name: '火车站', type: 'station', icon: '🚂', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 6, name: '广州路', type: 'property', icon: '🏠', group: 'light-blue', price: 1000, rent: [60, 300, 900, 2700, 4000], buildCost: 500 },
  { id: 7, name: '机会', type: 'chance', icon: '❓' },
  { id: 8, name: '深圳路', type: 'property', icon: '🏠', group: 'light-blue', price: 1000, rent: [60, 300, 900, 2700, 4000], buildCost: 500 },
  { id: 9, name: '杭州路', type: 'property', icon: '🏠', group: 'light-blue', price: 1200, rent: [80, 400, 1000, 3000, 4500], buildCost: 600 },
  { id: 10, name: '监狱', type: 'jail', icon: '⛓️' },
  { id: 11, name: '南京路', type: 'property', icon: '🏢', group: 'pink', price: 1400, rent: [100, 500, 1500, 4500, 6250], buildCost: 700 },
  { id: 12, name: '电力公司', type: 'utility', icon: '⚡', price: 1500 },
  { id: 13, name: '成都路', type: 'property', icon: '🏢', group: 'pink', price: 1400, rent: [100, 500, 1500, 4500, 6250], buildCost: 700 },
  { id: 14, name: '武汉路', type: 'property', icon: '🏢', group: 'pink', price: 1600, rent: [120, 600, 1800, 5000, 7000], buildCost: 800 },
  { id: 15, name: '汽车站', type: 'station', icon: '🚌', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 16, name: '西安路', type: 'property', icon: '🏢', group: 'orange', price: 1800, rent: [140, 700, 2000, 5500, 7500], buildCost: 900 },
  { id: 17, name: '宝箱', type: 'chest', icon: '📦' },
  { id: 18, name: '重庆路', type: 'property', icon: '🏢', group: 'orange', price: 1800, rent: [140, 700, 2000, 5500, 7500], buildCost: 900 },
  { id: 19, name: '天津路', type: 'property', icon: '🏢', group: 'orange', price: 2000, rent: [160, 800, 2200, 6000, 8000], buildCost: 1000 },
  { id: 20, name: '停车场', type: 'parking', icon: '🅿️' },
  { id: 21, name: '大连路', type: 'property', icon: '🏬', group: 'red', price: 2200, rent: [180, 900, 2500, 7000, 8750], buildCost: 1100 },
  { id: 22, name: '机会', type: 'chance', icon: '❓' },
  { id: 23, name: '青岛路', type: 'property', icon: '🏬', group: 'red', price: 2200, rent: [180, 900, 2500, 7000, 8750], buildCost: 1100 },
  { id: 24, name: '厦门路', type: 'property', icon: '🏬', group: 'red', price: 2400, rent: [200, 1000, 3000, 7500, 9250], buildCost: 1200 },
  { id: 25, name: '地铁站', type: 'station', icon: '🚇', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 26, name: '苏州路', type: 'property', icon: '🏨', group: 'yellow', price: 2600, rent: [220, 1100, 3300, 8000, 9750], buildCost: 1300 },
  { id: 27, name: '宁波路', type: 'property', icon: '🏨', group: 'yellow', price: 2600, rent: [220, 1100, 3300, 8000, 9750], buildCost: 1300 },
  { id: 28, name: '自来水公司', type: 'utility', icon: '💧', price: 1500 },
  { id: 29, name: '无锡路', type: 'property', icon: '🏨', group: 'yellow', price: 2800, rent: [240, 1200, 3600, 8500, 10250], buildCost: 1400 },
  { id: 30, name: '进监狱', type: 'goto-jail', icon: '🚔' },
  { id: 31, name: '长沙路', type: 'property', icon: '🏦', group: 'green', price: 3000, rent: [260, 1300, 3900, 9000, 11000], buildCost: 1500 },
  { id: 32, name: '福州路', type: 'property', icon: '🏦', group: 'green', price: 3000, rent: [260, 1300, 3900, 9000, 11000], buildCost: 1500 },
  { id: 33, name: '宝箱', type: 'chest', icon: '📦' },
  { id: 34, name: '昆明路', type: 'property', icon: '🏦', group: 'green', price: 3200, rent: [280, 1500, 4500, 10000, 12000], buildCost: 1600 },
  { id: 35, name: '飞机场', type: 'station', icon: '✈️', price: 2000, rent: [250, 500, 1000, 2000] },
  { id: 36, name: '机会', type: 'chance', icon: '❓' },
  { id: 37, name: '三亚路', type: 'property', icon: '🏰', group: 'dark-blue', price: 3500, rent: [350, 1750, 5000, 11000, 13000], buildCost: 1750 },
  { id: 38, name: '奢侈品税', type: 'tax', icon: '💰', amount: 1000 },
  { id: 39, name: '拉萨路', type: 'property', icon: '🏰', group: 'dark-blue', price: 4000, rent: [500, 2000, 6000, 14000, 17000], buildCost: 2000 }
];

const GROUP_COLORS = {
  'brown': '#8B4513',
  'light-blue': '#87CEEB',
  'pink': '#FF69B4',
  'orange': '#FFA500',
  'red': '#FF4444',
  'yellow': '#FFD700',
  'green': '#228B22',
  'dark-blue': '#0000CD'
};

// ==================== 游戏状态 ====================
let gameState = {
  isActive: false,
  mode: 'single', // single/multiplayer
  roomId: null,
  currentPlayer: 0,
  players: [],
  cells: [],
  round: 1,
  myId: null,
  dice: [1, 1],
  isRolling: false
};

// ==================== 初始化 ====================
function initMonopolyGame() {
  renderMap();
  if (gameState.mode === 'single') {
    initSinglePlayerGame();
  }
}

// 渲染地图 - 40格环形布局
function renderMap() {
  const $map = $('#game-map');
  $map.empty();
  
  // 10x10的网格，角落和边缘放置格子
  for (let i = 0; i < 40; i++) {
    const cell = BOARD_CELLS[i];
    const style = getCellStyle(i);
    const groupColor = cell.group ? GROUP_COLORS[cell.group] : '';
    
    const $cell = $(`
      <div class="mp-cell ${cell.type}" data-id="${cell.id}" style="${style}">
        ${cell.group ? `<div class="mp-cell-color" style="background: ${groupColor}"></div>` : ''}
        <div class="mp-cell-content">
          <span class="mp-cell-name">${cell.name}</span>
          ${cell.price ? `<span class="mp-cell-price">¥${cell.price}</span>` : ''}
          ${cell.amount ? `<span class="mp-cell-price">¥${cell.amount}</span>` : ''}
        </div>
        <div class="mp-cell-icon">${cell.icon}</div>
        <div class="mp-players" id="cell-players-${cell.id}"></div>
        <div class="mp-houses" id="cell-houses-${cell.id}"></div>
      </div>
    `);
    
    $map.append($cell);
  }
}

// 计算格子位置 - 40格环形布局
function getCellStyle(index) {
  const boardSize = 600; // 假设地图容器是600px
  const cornerSize = 70; // 角落格子大小
  const edgeCellWidth = 46; // 边缘格子宽度
  const edgeCellHeight = 60; // 边缘格子高度
  
  let left, top, width, height, transform;
  
  if (index === 0) { // 起点 - 右下角
    left = boardSize - cornerSize;
    top = boardSize - cornerSize;
    width = cornerSize;
    height = cornerSize;
  } else if (index === 10) { // 监狱 - 左下角
    left = 0;
    top = boardSize - cornerSize;
    width = cornerSize;
    height = cornerSize;
  } else if (index === 20) { // 停车场 - 左上角
    left = 0;
    top = 0;
    width = cornerSize;
    height = cornerSize;
  } else if (index === 30) { // 进监狱 - 右上角
    left = boardSize - cornerSize;
    top = 0;
    width = cornerSize;
    height = cornerSize;
  } else if (index < 10) { // 底边
    const offset = index;
    left = boardSize - cornerSize - (offset * edgeCellWidth);
    top = boardSize - edgeCellHeight;
    width = edgeCellWidth;
    height = edgeCellHeight;
    transform = 'rotate(180deg)';
  } else if (index < 20) { // 左边
    const offset = index - 10;
    left = 0;
    top = boardSize - cornerSize - (offset * edgeCellWidth);
    width = edgeCellHeight;
    height = edgeCellWidth;
    transform = 'rotate(90deg)';
  } else if (index < 30) { // 上边
    const offset = index - 20;
    left = cornerSize + (offset * edgeCellWidth);
    top = 0;
    width = edgeCellWidth;
    height = edgeCellHeight;
  } else { // 右边
    const offset = index - 30;
    left = boardSize - edgeCellHeight;
    top = cornerSize + (offset * edgeCellWidth);
    width = edgeCellHeight;
    height = edgeCellWidth;
    transform = 'rotate(-90deg)';
  }
  
  return `left:${left}px;top:${top}px;width:${width}px;height:${height}px;${transform ? `transform:${transform};` : ''}`;
}

// 初始化单机游戏
function initSinglePlayerGame() {
  const colors = ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b'];
  const avatars = ['😎', '🤖', '👾', '👽'];
  
  // 获取当前用户信息
  const myId = localStorage.getItem('user_id') || 'p1';
  const myName = localStorage.getItem('nickname') || '我';
  
  gameState.myId = myId;
  gameState.players = [
    { id: myId, name: myName, money: 15000, position: 0, properties: [], avatar: avatars[0], color: colors[0], isMe: true, isAI: false },
    { id: 'p2', name: '机器人A', money: 15000, position: 0, properties: [], avatar: avatars[1], color: colors[1], isMe: false, isAI: true },
    { id: 'p3', name: '机器人B', money: 15000, position: 0, properties: [], avatar: avatars[2], color: colors[2], isMe: false, isAI: true },
    { id: 'p4', name: '机器人C', money: 15000, position: 0, properties: [], avatar: avatars[3], color: colors[3], isMe: false, isAI: true }
  ];
  
  gameState.cells = JSON.parse(JSON.stringify(BOARD_CELLS));
  gameState.currentPlayer = 0;
  gameState.round = 1;
  gameState.isActive = true;
  
  updateGameUI();
  sendGameMessage('🎮 游戏开始！每人获得 15000 金币');
}

// ==================== 游戏UI更新 ====================
function updateGameUI() {
  renderPlayers();
  renderTokens();
  updateActivePlayer();
  renderProperties();
}

// 渲染玩家列表
function renderPlayers() {
  const $players = $('#game-players');
  if (!$players.length) return;
  
  $players.empty();
  
  gameState.players.forEach((player, index) => {
    const isActive = index === gameState.currentPlayer;
    const isBankrupt = player.money <= 0;
    
    const $player = $(`
      <div class="game-player ${isActive ? 'active' : ''} ${isBankrupt ? 'bankrupt' : ''}" data-player="${index}">
        <div class="game-player-avatar" style="background: ${player.color}20; color: ${player.color}; border-color: ${player.color}">
          ${player.avatar}
        </div>
        <div class="game-player-info">
          <div class="game-player-name">${player.name} ${isActive ? '▶' : ''}</div>
          <div class="game-player-money">💰 ¥${player.money}</div>
          <div class="game-player-properties">🏠 ${player.properties ? player.properties.length : 0} 块地</div>
        </div>
      </div>
    `);
    $players.append($player);
  });
}

// 渲染玩家标记
function renderTokens() {
  // 清空所有玩家标记
  $('.mp-players').empty();
  
  // 在每个格子放置玩家
  gameState.players.forEach((player, index) => {
    if (player.money > 0) {
      const $token = $(`<div class="mp-player-token" style="background: ${player.color}" title="${player.name}">${player.avatar}</div>`);
      $(`#cell-players-${player.position}`).append($token);
    }
  });
}

// 渲染房产标记
function renderProperties() {
  $('.mp-houses').empty();
  
  gameState.cells.forEach(cell => {
    if (cell.owner && cell.type === 'property') {
      const owner = gameState.players.find(p => p.id === cell.owner);
      if (owner) {
        const houseCount = cell.houses || 0;
        let housesHtml = '';
        
        if (houseCount === 5) {
          housesHtml = '<span class="mp-hotel">🏨</span>';
        } else {
          for (let i = 0; i < houseCount; i++) {
            housesHtml += '<span class="mp-house">🏠</span>';
          }
        }
        
        $(`#cell-houses-${cell.id}`).html(`
          <div class="mp-owner-mark" style="background: ${owner.color}"></div>
          <div class="mp-houses-count">${housesHtml}</div>
        `);
      }
    }
  });
}

// 更新当前玩家
function updateActivePlayer() {
  const player = gameState.players[gameState.currentPlayer];
  const isMyTurn = player.isMe;
  
  $('#roll-dice-btn').prop('disabled', !isMyTurn || gameState.isRolling);
  
  if (isMyTurn) {
    $('#roll-dice-btn').html('<i class="fas fa-dice"></i> 掷骰子');
    $('#game-status').text(`你的回合！资金: ¥${player.money}`);
  } else {
    $('#roll-dice-btn').html('<i class="fas fa-clock"></i> 等待中');
    $('#game-status').text(`${player.name} 的回合...`);
  }
}

// ==================== 游戏操作 ====================
function rollDice() {
  const player = gameState.players[gameState.currentPlayer];
  
  if (!player.isMe || gameState.isRolling) {
    return;
  }
  
  gameState.isRolling = true;
  $('#roll-dice-btn').prop('disabled', true);
  
  // 骰子动画
  animateDice(() => {
    const dice1 = Math.floor(Math.random() * 6) + 1;
    const dice2 = Math.floor(Math.random() * 6) + 1;
    const total = dice1 + dice2;
    
    gameState.dice = [dice1, dice2];
    
    // 显示结果
    showDiceResult(dice1, dice2);
    sendGameMessage(`${player.name} 掷出 ${dice1}+${dice2}=${total} 点`);
    
    // 移动玩家
    setTimeout(() => {
      movePlayerStepByStep(gameState.currentPlayer, total, () => {
        handleLanding(gameState.currentPlayer);
      });
    }, 500);
  });
}

// 骰子动画
function animateDice(callback) {
  let rolls = 0;
  const maxRolls = 10;
  
  const interval = setInterval(() => {
    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    showDiceResult(d1, d2);
    
    rolls++;
    if (rolls >= maxRolls) {
      clearInterval(interval);
      gameState.isRolling = false;
      callback();
    }
  }, 100);
}

// 显示骰子结果
function showDiceResult(d1, d2) {
  const getDiceHTML = (num) => {
    const dots = '●'.repeat(num);
    return `<div class="dice-face" data-value="${num}">${dots.split('').map(() => '<div class="dice-dot"></div>').join('')}</div>`;
  };
  $('#dice-display').html(`<span class="dice">${getDiceHTML(d1)}</span><span class="dice">${getDiceHTML(d2)}</span>`);
}

// 逐步移动玩家
function movePlayerStepByStep(playerIndex, steps, callback) {
  const player = gameState.players[playerIndex];
  let moved = 0;
  
  const moveInterval = setInterval(() => {
    player.position = (player.position + 1) % 40;
    moved++;
    
    // 经过起点
    if (player.position === 0) {
      player.money += 2000;
      sendGameMessage(`🎉 ${player.name} 经过起点，获得 2000 金币！`);
      renderPlayers();
    }
    
    renderTokens();
    
    if (moved >= steps) {
      clearInterval(moveInterval);
      callback();
    }
  }, 200);
}

// 处理落点
function handleLanding(playerIndex) {
  const player = gameState.players[playerIndex];
  const cell = gameState.cells[player.position];
  
  switch(cell.type) {
    case 'property':
    case 'station':
      handlePropertyLanding(player, cell);
      break;
    case 'utility':
      handleUtilityLanding(player, cell);
      break;
    case 'tax':
      player.money -= cell.amount;
      sendGameMessage(`💸 ${player.name} 缴纳 ${cell.name} ¥${cell.amount}`);
      checkBankrupt(player);
      setTimeout(nextPlayer, 1500);
      break;
    case 'jail':
      sendGameMessage(`⛓️ ${player.name} 只是 visiting 监狱`);
      setTimeout(nextPlayer, 1500);
      break;
    case 'goto-jail':
      player.position = 10;
      sendGameMessage(`🚔 ${player.name} 被捕入狱！`);
      renderTokens();
      setTimeout(nextPlayer, 1500);
      break;
    case 'chest':
    case 'chance':
      drawCard(player, cell.type);
      break;
    case 'parking':
      sendGameMessage(`🅿️ ${player.name} 在停车场休息`);
      setTimeout(nextPlayer, 1500);
      break;
    default:
      setTimeout(nextPlayer, 1000);
  }
  
  renderPlayers();
}

// 处理地产落点
function handlePropertyLanding(player, cell) {
  if (cell.owner === null) {
    // 可购买
    if (player.isMe) {
      if (player.money >= cell.price) {
        showConfirmDialog(`是否购买 ${cell.name}？价格: ¥${cell.price}`, () => {
          buyProperty(player, cell);
          setTimeout(nextPlayer, 1000);
        }, () => {
          setTimeout(nextPlayer, 500);
        });
      } else {
        sendGameMessage(`❌ ${player.name} 资金不足，无法购买 ${cell.name}`);
        setTimeout(nextPlayer, 1500);
      }
    } else {
      // AI决策
      setTimeout(() => {
        if (player.money >= cell.price * 2 && Math.random() > 0.3) {
          buyProperty(player, cell);
        } else {
          sendGameMessage(`🤖 ${player.name} 放弃购买 ${cell.name}`);
        }
        setTimeout(nextPlayer, 1500);
      }, 1000);
    }
  } else if (cell.owner !== player.id) {
    // 付租金
    const owner = gameState.players.find(p => p.id === cell.owner);
    const rent = calculateRent(cell, owner);
    player.money -= rent;
    owner.money += rent;
    sendGameMessage(`💰 ${player.name} 支付 ¥${rent} 租金给 ${owner.name}`);
    checkBankrupt(player);
    setTimeout(nextPlayer, 2000);
  } else {
    // 自己的地，可以建房
    if (player.isMe && canBuildHouse(player, cell)) {
      if (player.money >= cell.buildCost) {
        showConfirmDialog(`是否在 ${cell.name} 建造房屋？费用: ¥${cell.buildCost}`, () => {
          buildHouse(player, cell);
        }, () => {
          setTimeout(nextPlayer, 500);
        });
        return;
      }
    } else if (!player.isMe && canBuildHouse(player, cell) && player.money >= cell.buildCost * 2) {
      // AI建房
      setTimeout(() => {
        buildHouse(player, cell);
      }, 1000);
      return;
    }
    setTimeout(nextPlayer, 1500);
  }
}

// 处理公共设施落点
function handleUtilityLanding(player, cell) {
  if (cell.owner === null) {
    if (player.isMe && player.money >= cell.price) {
      showConfirmDialog(`是否购买 ${cell.name}？价格: ¥${cell.price}`, () => {
        buyProperty(player, cell);
        setTimeout(nextPlayer, 1000);
      }, () => setTimeout(nextPlayer, 500));
    } else if (!player.isMe && player.money >= cell.price * 2) {
      setTimeout(() => buyProperty(player, cell), 1000);
      setTimeout(nextPlayer, 2000);
    } else {
      setTimeout(nextPlayer, 1500);
    }
  } else if (cell.owner !== player.id) {
    const owner = gameState.players.find(p => p.id === cell.owner);
    const diceSum = gameState.dice[0] + gameState.dice[1];
    const ownedUtils = gameState.cells.filter(c => c.type === 'utility' && c.owner === cell.owner).length;
    const multiplier = ownedUtils === 2 ? 10 : 4;
    const rent = diceSum * multiplier;
    
    player.money -= rent;
    owner.money += rent;
    sendGameMessage(`⚡ ${player.name} 支付 ¥${rent} 使用费给 ${owner.name}`);
    checkBankrupt(player);
    setTimeout(nextPlayer, 2000);
  } else {
    setTimeout(nextPlayer, 1500);
  }
}

// 购买地产
function buyProperty(player, cell) {
  player.money -= cell.price;
  player.properties = player.properties || [];
  player.properties.push(cell.id);
  cell.owner = player.id;
  cell.houses = 0;
  
  sendGameMessage(`🏠 ${player.name} 购买了 ${cell.name}！`);
  renderPlayers();
  renderProperties();
}

// 检查垄断
function canBuildHouse(player, cell) {
  if (cell.type !== 'property' || cell.owner !== player.id) return false;
  if ((cell.houses || 0) >= 5) return false;
  
  // 检查是否拥有整个色组
  const sameGroup = gameState.cells.filter(c => c.group === cell.group);
  const ownedInGroup = sameGroup.filter(c => c.owner === player.id);
  return ownedInGroup.length === sameGroup.length;
}

// 建造房屋
function buildHouse(player, cell) {
  player.money -= cell.buildCost;
  cell.houses = (cell.houses || 0) + 1;
  
  const isHotel = cell.houses === 5;
  sendGameMessage(`${isHotel ? '🏨' : '🏠'} ${player.name} 在 ${cell.name} 建造了${isHotel ? '旅馆' : '房屋'}！`);
  renderPlayers();
  renderProperties();
}

// 计算租金
function calculateRent(cell, owner) {
  if (cell.type === 'station') {
    const ownedStations = gameState.cells.filter(c => c.type === 'station' && c.owner === owner.id).length;
    return cell.rent[ownedStations - 1];
  }
  
  const houseCount = cell.houses || 0;
  if (houseCount > 0) {
    return cell.rent[houseCount];
  }
  
  // 检查垄断
  const sameGroup = gameState.cells.filter(c => c.group === cell.group);
  const ownedInGroup = sameGroup.filter(c => c.owner === owner.id);
  const baseRent = cell.rent[0];
  return ownedInGroup.length === sameGroup.length ? baseRent * 2 : baseRent;
}

// 抽卡
function drawCard(player, cardType) {
  const cards = [
    { text: '银行错误！获得 ¥2000', effect: 2000 },
    { text: '支付医疗费 ¥1000', effect: -1000 },
    { text: '股票大涨！获得 ¥1500', effect: 1500 },
    { text: '维修房屋！支付 ¥800', effect: -800 },
    { text: '赢得彩票！获得 ¥1000', effect: 1000 },
    { text: '交通罚款！支付 ¥300', effect: -300 },
    { text: '生日红包！获得 ¥500', effect: 500 },
    { text: '投资失败！损失 ¥1200', effect: -1200 }
  ];
  
  const card = cards[Math.floor(Math.random() * cards.length)];
  player.money += card.effect;
  
  const icon = cardType === 'chest' ? '📦' : '❓';
  sendGameMessage(`${icon} ${player.name}: ${card.text}`);
  
  checkBankrupt(player);
  renderPlayers();
  setTimeout(nextPlayer, 2000);
}

// 检查破产
function checkBankrupt(player) {
  if (player.money <= 0) {
    player.money = 0;
    sendGameMessage(`💀 ${player.name} 破产了！`);
    
    // 归还所有地产
    gameState.cells.forEach(cell => {
      if (cell.owner === player.id) {
        cell.owner = null;
        cell.houses = 0;
      }
    });
    player.properties = [];
    renderProperties();
    
    // 检查游戏结束
    const alivePlayers = gameState.players.filter(p => p.money > 0);
    if (alivePlayers.length === 1) {
      endGame(alivePlayers[0]);
    }
  }
}

// 下一玩家
function nextPlayer() {
  // 找到下一个未破产的玩家
  let attempts = 0;
  do {
    gameState.currentPlayer = (gameState.currentPlayer + 1) % gameState.players.length;
    attempts++;
  } while (gameState.players[gameState.currentPlayer].money <= 0 && attempts < gameState.players.length);
  
  // 更新回合数
  if (gameState.currentPlayer === 0) {
    gameState.round++;
  }
  
  updateGameUI();
  
  // AI自动玩
  const nextPlayer = gameState.players[gameState.currentPlayer];
  if (!nextPlayer.isMe && nextPlayer.money > 0) {
    setTimeout(() => rollDice(), 2000);
  }
}

// 游戏结束
function endGame(winner) {
  gameState.isActive = false;
  sendGameMessage(`🎉 游戏结束！${winner.name} 获胜！`);
  
  // 显示胜利弹窗
  showConfirmDialog(`🎉 ${winner.name} 获胜！\n剩余资金: ¥${winner.money}\n\n再来一局？`, () => {
    initSinglePlayerGame();
  }, () => {
    toggleGameSidebar();
  });
}

// ==================== UI功能 ====================
function toggleGameSidebar() {
  const $sidebar = $('#monopoly-sidebar');
  const $floatBtn = $('#game-float-btn');
  
  if ($sidebar.hasClass('active')) {
    $sidebar.removeClass('active');
    $floatBtn.removeClass('hidden');
  } else {
    $sidebar.addClass('active');
    $floatBtn.addClass('hidden');
    
    // 首次打开初始化
    if (!gameState.isActive) {
      gameState.mode = 'single';
      initMonopolyGame();
    }
  }
}

// 发送游戏消息到聊天
function sendGameMessage(text) {
  const $container = $('#group-messages-container, #custom-group-messages-container, #messages-container').filter(':visible');
  if ($container.length) {
    const timeStr = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    const $msg = $(`
      <div class="system-message game-system-msg">
        <span>🎲 ${text}</span>
        <span class="message-time" style="margin-left: 8px; opacity: 0.7;">${timeStr}</span>
      </div>
    `);
    $container.append($msg);
    
    const $c = $container.closest('.messages-container, [id$="-messages-container"]');
    $c.scrollTop($c[0].scrollHeight);
  }
}

// 显示确认对话框
function showConfirmDialog(message, onConfirm, onCancel) {
  // 创建自定义对话框
  const $dialog = $(`
    <div class="game-modal">
      <div class="game-modal-content">
        <p>${message.replace(/\n/g, '<br>')}</p>
        <div class="game-modal-buttons">
          <button class="game-btn game-btn-confirm">确定</button>
          ${onCancel ? '<button class="game-btn game-btn-cancel">取消</button>' : ''}
        </div>
      </div>
    </div>
  `);
  
  $('body').append($dialog);
  
  $dialog.find('.game-btn-confirm').on('click', () => {
    $dialog.remove();
    if (onConfirm) onConfirm();
  });
  
  if (onCancel) {
    $dialog.find('.game-btn-cancel').on('click', () => {
      $dialog.remove();
      onCancel();
    });
  }
}

// 显示道具卡
function showGameCards() {
  showConfirmDialog('道具卡功能开发中！<br><br>计划中的道具：<br>🎲 遥控骰子 - 指定步数<br>🏃 瞬移卡 - 飞到任意位置<br>🛡️ 免租卡 - 免交一次过路费', null, null);
}

// 显示规则
function showGameRules() {
  const rules = `
    <strong>大富翁规则：</strong><br>
    1. 掷骰子移动，经过起点获得2000金币<br>
    2. 空地可以购买，他人经过需付租金<br>
    3. 集齐同色地产可建造房屋增加租金<br>
    4. 破产玩家退出，最后存活者获胜<br>
    5. 机会和宝箱有随机奖励或惩罚
  `;
  showConfirmDialog(rules, null, null);
}

// ==================== 初始化 ====================
$(document).ready(function() {
  // 游戏按钮默认隐藏，在群聊中显示
  $('#hall-game-btn, #cg-game-btn').show();
});
