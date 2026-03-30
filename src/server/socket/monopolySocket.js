/**
 * 大富翁游戏 - Socket.IO 实时同步
 */

const { v4: uuidv4 } = require('uuid');

// 游戏房间存储
const gameRooms = new Map();

// 玩家socket映射
const playerSockets = new Map();

function registerMonopolySocket(io, socket, deps) {
  const { readData, writeData, onlineUsers } = deps;

  // ===== 房间管理 =====

  // 创建游戏房间
  socket.on('monopoly_create_room', (data) => {
    const { roomId, host, hostName, avatar } = data;

    
    const room = {
      id: roomId,
      host: host,
      players: [{
        id: host,
        name: hostName,
        avatar: avatar || '😎',
        color: '#3b82f6',
        isHost: true,
        isReady: true,
        socketId: socket.id
      }],
      status: 'waiting', // waiting/playing/finished
      maxPlayers: 4,
      createdAt: Date.now(),
      gameState: null
    };

    gameRooms.set(roomId, room);
    playerSockets.set(host, socket.id);
    
    // 加入socket房间
    socket.join(roomId);
    
    socket.emit('monopoly_room_created', {
      success: true,
      room: sanitizeRoom(room)
    });


  });

  // 加入游戏房间
  socket.on('monopoly_join_room', (data) => {
    const { roomId, playerId, playerName, avatar } = data;

    
    const room = gameRooms.get(roomId);
    if (!room) {
      socket.emit('monopoly_error', { message: '房间不存在' });
      return;
    }

    if (room.status !== 'waiting') {
      socket.emit('monopoly_error', { message: '游戏已开始，无法加入' });
      return;
    }

    if (room.players.length >= room.maxPlayers) {
      socket.emit('monopoly_error', { message: '房间已满' });
      return;
    }

    // 检查是否已在房间
    const existingPlayer = room.players.find(p => String(p.id) === String(playerId));
    if (existingPlayer) {
      // 更新socketId（可能是重新连接）
      existingPlayer.socketId = socket.id;
      playerSockets.set(playerId, socket.id);
      socket.join(roomId);
      
      socket.emit('monopoly_joined_room', {
        success: true,
        room: sanitizeRoom(room)
      });
      return;
    }

    // 分配颜色
    const colors = ['#ef4444', '#22c55e', '#f59e0b', '#8b5cf6'];
    const usedColors = room.players.map(p => p.color);
    const availableColor = colors.find(c => !usedColors.includes(c)) || colors[0];

    const player = {
      id: playerId,
      name: playerName,
      avatar: avatar || '🤖',
      color: availableColor,
      isHost: false,
      isReady: true,
      socketId: socket.id
    };
    


    room.players.push(player);
    playerSockets.set(playerId, socket.id);
    socket.join(roomId);

    // 通知加入者
    socket.emit('monopoly_joined_room', {
      success: true,
      room: sanitizeRoom(room)
    });

    // 广播给房间内的其他玩家
    socket.to(roomId).emit('monopoly_player_joined', {
      player: sanitizePlayer(player),
      players: room.players.map(sanitizePlayer),
      playerCount: room.players.length
    });


  });

  // 邀请好友
  socket.on('monopoly_invite_friend', (data) => {
    const { roomId, to, from, fromName } = data;

    
    const targetSocketId = onlineUsers.get(to);
    if (targetSocketId) {

      io.to(targetSocketId).emit('monopoly_invite', {
        from,
        fromName,
        roomId
      });
      
      socket.emit('monopoly_invite_sent', { success: true });
    } else {

      socket.emit('monopoly_error', { message: '好友不在线' });
    }
  });

  // 拒绝邀请
  socket.on('monopoly_invite_reject', (data) => {
    const { roomId, to, from } = data;
    const targetSocketId = onlineUsers.get(to);
    if (targetSocketId) {
      io.to(targetSocketId).emit('monopoly_invite_rejected', {
        from,
        roomId
      });
    }
  });

  // 离开房间
  socket.on('monopoly_leave_room', (data) => {
    const { roomId, playerId } = data;
    handlePlayerLeave(roomId, playerId, io);
  });

  // 踢出玩家
  socket.on('monopoly_kick_player', (data) => {
    const { roomId, targetId, hostId } = data;
    const room = gameRooms.get(roomId);
    
    if (!room || room.host !== hostId) {
      socket.emit('monopoly_error', { message: '无权操作' });
      return;
    }

    handlePlayerLeave(roomId, targetId, io, 'kicked');
  });

  // ===== 游戏控制 =====

  // 开始游戏
  socket.on('monopoly_start_game', (data) => {
    const { roomId, hostId } = data;

    
    const room = gameRooms.get(roomId);

    if (!room) {
      socket.emit('monopoly_error', { message: '房间不存在' });
      return;
    }

    if (room.host !== hostId) {
      socket.emit('monopoly_error', { message: '只有房主可以开始游戏' });
      return;
    }

    if (room.players.length < 2) {
      socket.emit('monopoly_error', { message: '至少需要2名玩家' });
      return;
    }

    // 初始化游戏状态
    room.status = 'playing';
    room.gameState = initGameState(room.players);
    
    // 广播游戏开始
    io.to(roomId).emit('monopoly_game_started', {
      roomId,
      players: room.players.map(sanitizePlayer),
      gameState: sanitizeGameState(room.gameState)
    });


  });

  // 游戏动作 - 掷骰子
  socket.on('monopoly_roll_dice', (data) => {
    const { roomId, playerId } = data;
    const room = gameRooms.get(roomId);
    
    if (!room || room.status !== 'playing') return;

    const gameState = room.gameState;
    const currentPlayer = gameState.players[gameState.currentPlayer];
    
    if (String(currentPlayer.id) !== String(playerId)) {
      socket.emit('monopoly_error', { message: '不是你的回合' });
      return;
    }

    // 生成骰子
    const dice1 = Math.floor(Math.random() * 6) + 1;
    const dice2 = Math.floor(Math.random() * 6) + 1;
    const total = dice1 + dice2;
    


    // 保存到游戏状态
    gameState.dice = [dice1, dice2];
    gameState.lastRoll = total;

    // 广播掷骰子结果
    io.to(roomId).emit('monopoly_dice_rolled', {
      playerId,
      playerName: currentPlayer.name,
      dice: [dice1, dice2],
      total
    });

    // 执行移动
    setTimeout(() => {
      movePlayer(roomId, playerId, total, io);
    }, 1000);
  });

  // 游戏动作 - 购买地产
  socket.on('monopoly_buy_property', (data) => {
    const { roomId, playerId, cellId } = data;

    
    const room = gameRooms.get(roomId);
    
    if (!room || room.status !== 'playing') {

      return;
    }

    const gameState = room.gameState;
    const player = gameState.players.find(p => String(p.id) === String(playerId));
    const cell = gameState.cells.find(c => c.id === cellId);

    if (!player || !cell || cell.owner != null) {

      socket.emit('monopoly_error', { message: '无法购买' });
      return;
    }

    if (player.money < cell.price) {
      socket.emit('monopoly_error', { message: '资金不足' });
      return;
    }

    // 执行购买
    player.money -= cell.price;
    player.properties.push(cellId);
    cell.owner = playerId;
    


    // 广播
    io.to(roomId).emit('monopoly_property_bought', {
      playerId,
      playerName: player.name,
      cellId,
      cellName: cell.name,
      price: cell.price,
      playerMoney: player.money
    });

    // 检查垄断
    checkMonopoly(gameState, player, cell);
    
    // 购买后自动结束回合（不建房的情况下）
    // 如果需要建房，客户端会发送建房请求，建房后再结束回合
    setTimeout(() => {
      nextTurn(roomId, io);
    }, 1000);
  });

  // 游戏动作 - 建房
  socket.on('monopoly_build_house', (data) => {
    const { roomId, playerId, cellId } = data;
    const room = gameRooms.get(roomId);
    
    if (!room || room.status !== 'playing') return;

    const gameState = room.gameState;
    const player = gameState.players.find(p => String(p.id) === String(playerId));
    const cell = gameState.cells.find(c => c.id === cellId);

    if (!cell || String(cell.owner) !== String(playerId)) {
      socket.emit('monopoly_error', { message: '无法建造' });
      return;
    }

    if (cell.houses >= 5) {
      socket.emit('monopoly_error', { message: '已达最高等级' });
      return;
    }

    const cost = cell.houseCost;
    if (player.money < cost) {
      socket.emit('monopoly_error', { message: '资金不足' });
      return;
    }

    // 执行建造
    player.money -= cost;
    cell.houses = (cell.houses || 0) + 1;

    const isHotel = cell.houses === 5;

    io.to(roomId).emit('monopoly_house_built', {
      playerId,
      playerName: player.name,
      cellId,
      cellName: cell.name,
      houses: cell.houses,
      isHotel,
      playerMoney: player.money
    });
  });

  // 游戏动作 - 结束回合
  socket.on('monopoly_end_turn', (data) => {
    const { roomId, playerId } = data;
    const room = gameRooms.get(roomId);
    
    if (!room || room.status !== 'playing') return;

    const gameState = room.gameState;
    const currentPlayer = gameState.players[gameState.currentPlayer];

    if (String(currentPlayer.id) !== String(playerId)) {
      socket.emit('monopoly_error', { message: '不是你的回合' });
      return;
    }

    nextTurn(roomId, io);
  });

  // 玩家断线处理
  socket.on('disconnect', () => {
    // 找到该玩家所在的房间
    for (const [roomId, room] of gameRooms) {
      const player = room.players.find(p => p.socketId === socket.id);
      if (player) {
        if (room.status === 'waiting') {
          // 等待中直接踢出
          handlePlayerLeave(roomId, player.id, io, 'disconnected');
        } else {
          // 游戏中标记为离线
          player.isOffline = true;
          io.to(roomId).emit('monopoly_player_offline', {
            playerId: player.id,
            playerName: player.name
          });
        }
        break;
      }
    }
  });
}

// ===== 辅助函数 =====

// 初始化游戏状态
function initGameState(players) {
  // 初始化40格棋盘
  const cells = [
    { id: 0, name: '起点', type: 'start' },
    { id: 1, name: '北京路', type: 'property', group: 'brown', price: 600, rent: [20, 100, 300, 900, 1600], houseCost: 500, owner: null, houses: 0 },
    { id: 2, name: '宝箱', type: 'chest' },
    { id: 3, name: '上海路', type: 'property', group: 'brown', price: 800, rent: [40, 200, 600, 1800, 3200], houseCost: 500, owner: null, houses: 0 },
    { id: 4, name: '所得税', type: 'tax', amount: 2000 },
    { id: 5, name: '火车站', type: 'station', price: 2000, rent: [250, 500, 1000, 2000], owner: null },
    { id: 6, name: '广州路', type: 'property', group: 'light-blue', price: 1000, rent: [60, 300, 900, 2700, 4000], houseCost: 500, owner: null, houses: 0 },
    { id: 7, name: '机会', type: 'chance' },
    { id: 8, name: '深圳路', type: 'property', group: 'light-blue', price: 1000, rent: [60, 300, 900, 2700, 4000], houseCost: 500, owner: null, houses: 0 },
    { id: 9, name: '杭州路', type: 'property', group: 'light-blue', price: 1200, rent: [80, 400, 1000, 3000, 4500], houseCost: 600, owner: null, houses: 0 },
    { id: 10, name: '监狱', type: 'jail' },
    { id: 11, name: '南京路', type: 'property', group: 'pink', price: 1400, rent: [100, 500, 1500, 4500, 6250], houseCost: 700, owner: null, houses: 0 },
    { id: 12, name: '电力公司', type: 'utility', price: 1500, owner: null },
    { id: 13, name: '成都路', type: 'property', group: 'pink', price: 1400, rent: [100, 500, 1500, 4500, 6250], houseCost: 700, owner: null, houses: 0 },
    { id: 14, name: '武汉路', type: 'property', group: 'pink', price: 1600, rent: [120, 600, 1800, 5000, 7000], houseCost: 800, owner: null, houses: 0 },
    { id: 15, name: '汽车站', type: 'station', price: 2000, rent: [250, 500, 1000, 2000], owner: null },
    { id: 16, name: '西安路', type: 'property', group: 'orange', price: 1800, rent: [140, 700, 2000, 5500, 7500], houseCost: 900, owner: null, houses: 0 },
    { id: 17, name: '宝箱', type: 'chest' },
    { id: 18, name: '重庆路', type: 'property', group: 'orange', price: 1800, rent: [140, 700, 2000, 5500, 7500], houseCost: 900, owner: null, houses: 0 },
    { id: 19, name: '天津路', type: 'property', group: 'orange', price: 2000, rent: [160, 800, 2200, 6000, 8000], houseCost: 1000, owner: null, houses: 0 },
    { id: 20, name: '停车场', type: 'parking' },
    { id: 21, name: '大连路', type: 'property', group: 'red', price: 2200, rent: [180, 900, 2500, 7000, 8750], houseCost: 1100, owner: null, houses: 0 },
    { id: 22, name: '机会', type: 'chance' },
    { id: 23, name: '青岛路', type: 'property', group: 'red', price: 2200, rent: [180, 900, 2500, 7000, 8750], houseCost: 1100, owner: null, houses: 0 },
    { id: 24, name: '厦门路', type: 'property', group: 'red', price: 2400, rent: [200, 1000, 3000, 7500, 9250], houseCost: 1200, owner: null, houses: 0 },
    { id: 25, name: '地铁站', type: 'station', price: 2000, rent: [250, 500, 1000, 2000], owner: null },
    { id: 26, name: '苏州路', type: 'property', group: 'yellow', price: 2600, rent: [220, 1100, 3300, 8000, 9750], houseCost: 1300, owner: null, houses: 0 },
    { id: 27, name: '宁波路', type: 'property', group: 'yellow', price: 2600, rent: [220, 1100, 3300, 8000, 9750], houseCost: 1300, owner: null, houses: 0 },
    { id: 28, name: '自来水公司', type: 'utility', price: 1500, owner: null },
    { id: 29, name: '无锡路', type: 'property', group: 'yellow', price: 2800, rent: [240, 1200, 3600, 8500, 10250], houseCost: 1400, owner: null, houses: 0 },
    { id: 30, name: '进监狱', type: 'goto-jail' },
    { id: 31, name: '长沙路', type: 'property', group: 'green', price: 3000, rent: [260, 1300, 3900, 9000, 11000], houseCost: 1500, owner: null, houses: 0 },
    { id: 32, name: '福州路', type: 'property', group: 'green', price: 3000, rent: [260, 1300, 3900, 9000, 11000], houseCost: 1500, owner: null, houses: 0 },
    { id: 33, name: '宝箱', type: 'chest' },
    { id: 34, name: '昆明路', type: 'property', group: 'green', price: 3200, rent: [280, 1500, 4500, 10000, 12000], houseCost: 1600, owner: null, houses: 0 },
    { id: 35, name: '飞机场', type: 'station', price: 2000, rent: [250, 500, 1000, 2000], owner: null },
    { id: 36, name: '机会', type: 'chance' },
    { id: 37, name: '三亚路', type: 'property', group: 'dark-blue', price: 3500, rent: [350, 1750, 5000, 11000, 13000], houseCost: 1750, owner: null, houses: 0 },
    { id: 38, name: '奢侈品税', type: 'tax', amount: 1000 },
    { id: 39, name: '拉萨路', type: 'property', group: 'dark-blue', price: 4000, rent: [500, 2000, 6000, 14000, 17000], houseCost: 2000, owner: null, houses: 0 }
  ];

  return {
    players: players.map((p, index) => ({
      ...p,
      money: 15000,
      position: 0,
      properties: [],
      jailTurns: 0,
      isBankrupt: false
    })),
    cells,
    currentPlayer: 0,
    round: 1,
    dice: [1, 1],
    lastRoll: 0
  };
}

// 移动玩家
function movePlayer(roomId, playerId, steps, io) {
  const room = gameRooms.get(roomId);
  if (!room) return;

  const gameState = room.gameState;
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  if (!player) return;

  let currentStep = 0;
  const moveInterval = setInterval(() => {
    player.position = (player.position + 1) % 40;
    currentStep++;

    // 经过起点
    if (player.position === 0) {
      player.money += 2000;
      io.to(roomId).emit('monopoly_pass_start', {
        playerId,
        playerName: player.name,
        salary: 2000,
        playerMoney: player.money
      });
    }

    // 广播位置更新
    io.to(roomId).emit('monopoly_position_update', {
      playerId,
      position: player.position
    });

    if (currentStep >= steps) {
      clearInterval(moveInterval);

      handleLanding(roomId, playerId, io);
    }
  }, 300);
}

// 处理落点
function handleLanding(roomId, playerId, io) {
  const room = gameRooms.get(roomId);
  if (!room) return;

  const gameState = room.gameState;
  const player = gameState.players.find(p => String(p.id) === String(playerId));
  const cell = gameState.cells[player.position];

  switch (cell.type) {
    case 'property':
    case 'station':
    case 'utility':
      if (cell.owner == null) {
        // 可购买

        io.to(roomId).emit('monopoly_can_buy', {
          playerId,
          cellId: cell.id,
          cellName: cell.name,
          price: cell.price
        });
      } else if (String(cell.owner) !== String(playerId)) {
        // 付租金
        const owner = gameState.players.find(p => String(p.id) === String(cell.owner));
        const rent = calculateRent(cell, owner, gameState);
        player.money -= rent;
        owner.money += rent;

        io.to(roomId).emit('monopoly_rent_paid', {
          fromId: player.id,
          fromName: player.name,
          toId: owner.id,
          toName: owner.name,
          amount: rent,
          fromMoney: player.money,
          toMoney: owner.money
        });

        checkBankrupt(roomId, player, io);
        nextTurn(roomId, io);
      } else {
        // 自己的地
        io.to(roomId).emit('monopoly_own_property', {
          playerId,
          cellId: cell.id,
          cellName: cell.name
        });
        // 自己的地，自动结束回合
        nextTurn(roomId, io);
      }
      break;

    case 'tax':
      player.money -= cell.amount;
      io.to(roomId).emit('monopoly_tax_paid', {
        playerId,
        playerName: player.name,
        amount: cell.amount,
        playerMoney: player.money
      });
      checkBankrupt(roomId, player, io);
      nextTurn(roomId, io);
      break;

    case 'jail':
      io.to(roomId).emit('monopoly_visit_jail', {
        playerId,
        playerName: player.name
      });
      nextTurn(roomId, io);
      break;

    case 'goto-jail':
      player.position = 10;
      player.jailTurns = 3;
      io.to(roomId).emit('monopoly_go_to_jail', {
        playerId,
        playerName: player.name
      });
      nextTurn(roomId, io);
      break;

    case 'chest':
    case 'chance':
      drawCard(roomId, playerId, cell.type, io);
      break;

    default:
      nextTurn(roomId, io);
  }
}

// 计算租金
function calculateRent(cell, owner, gameState) {
  if (cell.type === 'station') {
    const ownedStations = gameState.cells.filter(c =>
      c.type === 'station' && c.owner != null && String(c.owner) === String(owner.id)
    ).length;
    const idx = Math.min(Math.max(ownedStations, 1), cell.rent.length) - 1;
    return cell.rent[idx] || cell.rent[0];
  }

  if (cell.type === 'utility') {
    const ownedUtils = gameState.cells.filter(c =>
      c.type === 'utility' && c.owner != null && String(c.owner) === String(owner.id)
    ).length;
    const multiplier = ownedUtils === 2 ? 10 : 4;
    // 骰子点数已在游戏状态中
    const diceSum = gameState.dice[0] + gameState.dice[1];
    return diceSum * multiplier;
  }

  // 地产：rent[0] 仅剩地皮；1~4 间房；酒店 houses=5 用租金表最后一档
  if (cell.houses > 0) {
    if (!cell.rent || !cell.rent.length) return 0;
    const last = cell.rent.length - 1;
    const idx = cell.houses >= 5 ? last : Math.min(cell.houses, last);
    return cell.rent[idx] != null ? cell.rent[idx] : cell.rent[0];
  }

  // 检查垄断
  const sameGroup = gameState.cells.filter(c => c.group === cell.group);
  const ownedInGroup = sameGroup.filter(c => c.owner != null && String(c.owner) === String(owner.id));
  const baseRent = cell.rent[0];
  return ownedInGroup.length === sameGroup.length ? baseRent * 2 : baseRent;
}

// 抽卡
function drawCard(roomId, playerId, cardType, io) {
  const room = gameRooms.get(roomId);
  if (!room || !room.gameState) return;
  const player = room.gameState.players.find(p => String(p.id) === String(playerId));
  if (!player) return;

  const events = [
    { text: '银行错误！获得¥2000', effect: 2000 },
    { text: '支付医疗费¥1000', effect: -1000 },
    { text: '股票大涨！获得¥1500', effect: 1500 },
    { text: '维修房屋！支付¥800', effect: -800 },
    { text: '赢得彩票！获得¥1000', effect: 1000 },
    { text: '交通罚款！支付¥300', effect: -300 },
    { text: '生日红包！获得¥500', effect: 500 },
    { text: '投资失败！损失¥1200', effect: -1200 }
  ];

  const event = events[Math.floor(Math.random() * events.length)];
  player.money += event.effect;

  io.to(roomId).emit('monopoly_card_drawn', {
    playerId,
    playerName: player.name,
    cardType,
    text: event.text,
    amount: event.effect,
    playerMoney: player.money
  });

  checkBankrupt(roomId, player, io);
  nextTurn(roomId, io);
}

// 下一回合
function nextTurn(roomId, io) {
  const room = gameRooms.get(roomId);
  if (!room) return;

  const gameState = room.gameState;

  // 找到下一个未破产的玩家
  let attempts = 0;
  do {
    gameState.currentPlayer = (gameState.currentPlayer + 1) % gameState.players.length;
    attempts++;
  } while (gameState.players[gameState.currentPlayer].isBankrupt && attempts < gameState.players.length);

  // 检查游戏结束
  const alivePlayers = gameState.players.filter(p => !p.isBankrupt);
  if (alivePlayers.length === 1) {
    endGame(roomId, alivePlayers[0], io);
    return;
  }

  const currentPlayer = gameState.players[gameState.currentPlayer];

  io.to(roomId).emit('monopoly_turn_changed', {
    currentPlayer: currentPlayer.id,
    playerName: currentPlayer.name,
    round: gameState.round
  });

  // 处理监狱
  if (currentPlayer.jailTurns > 0) {
    currentPlayer.jailTurns--;
    io.to(roomId).emit('monopoly_in_jail', {
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      remainingTurns: currentPlayer.jailTurns
    });
    setTimeout(() => nextTurn(roomId, io), 2000);
  }
}

// 检查破产
function checkBankrupt(roomId, player, io) {
  if (player.money <= 0) {
    player.isBankrupt = true;

    // 地产归还银行
    const room = gameRooms.get(roomId);
    room.gameState.cells.forEach(cell => {
      if (cell.owner != null && String(cell.owner) === String(player.id)) {
        cell.owner = null;
        cell.houses = 0;
      }
    });

    io.to(roomId).emit('monopoly_bankrupt', {
      playerId: player.id,
      playerName: player.name
    });
  }
}

// 游戏结束
function endGame(roomId, winner, io) {
  const room = gameRooms.get(roomId);
  if (!room) return;

  room.status = 'finished';

  io.to(roomId).emit('monopoly_game_ended', {
    winner: {
      id: winner.id,
      name: winner.name,
      money: winner.money
    },
    players: room.gameState.players.map(p => ({
      id: p.id,
      name: p.name,
      money: p.money,
      isBankrupt: p.isBankrupt
    }))
  });

  // 5分钟后清理房间
  setTimeout(() => {
    gameRooms.delete(roomId);
  }, 5 * 60 * 1000);
}

// 玩家离开处理
function handlePlayerLeave(roomId, playerId, io, reason = 'left') {
  const room = gameRooms.get(roomId);
  if (!room) return;

  const playerIndex = room.players.findIndex(p => String(p.id) === String(playerId));
  if (playerIndex === -1) return;

  const player = room.players[playerIndex];

  // 从房间移除
  room.players.splice(playerIndex, 1);
  playerSockets.delete(playerId);

  // 通知其他人
  io.to(roomId).emit('monopoly_player_left', {
    playerId,
    playerName: player.name,
    reason,
    players: room.players.map(sanitizePlayer)
  });

  // 如果游戏进行中，标记为破产
  if (room.status === 'playing' && room.gameState) {
    const gamePlayer = room.gameState.players.find(p => String(p.id) === String(playerId));
    if (gamePlayer && !gamePlayer.isBankrupt) {
      gamePlayer.isBankrupt = true;
      gamePlayer.money = 0;

      // 归还地产
      room.gameState.cells.forEach(cell => {
        if (cell.owner != null && String(cell.owner) === String(playerId)) {
          cell.owner = null;
          cell.houses = 0;
        }
      });

      // 检查是否需要切换回合
      if (room.gameState.currentPlayer === room.gameState.players.findIndex(p => String(p.id) === String(playerId))) {
        nextTurn(roomId, io);
      }
    }
  }

  // 如果房主离开，转移房主
  if (player.isHost && room.players.length > 0) {
    room.host = room.players[0].id;
    room.players[0].isHost = true;

    io.to(roomId).emit('monopoly_host_changed', {
      newHost: room.players[0].id,
      newHostName: room.players[0].name
    });
  }

  // 如果房间空了，删除房间
  if (room.players.length === 0) {
    gameRooms.delete(roomId);

  }


}

// 检查垄断
function checkMonopoly(gameState, player, cell) {
  if (!cell.group) return;

  const sameGroup = gameState.cells.filter(c => c.group === cell.group);
  const ownedInGroup = sameGroup.filter(c => c.owner != null && String(c.owner) === String(player.id));

  if (ownedInGroup.length === sameGroup.length) {
    return true;
  }
  return false;
}

// 数据清理函数
function sanitizeRoom(room) {
  return {
    id: room.id,
    host: room.host,
    players: room.players.map(sanitizePlayer),
    status: room.status,
    maxPlayers: room.maxPlayers,
    playerCount: room.players.length
  };
}

function sanitizePlayer(player) {
  return {
    id: player.id,
    name: player.name,
    avatar: player.avatar,
    color: player.color,
    isHost: player.isHost,
    isReady: player.isReady,
    isOffline: player.isOffline || false
  };
}

function sanitizeGameState(gameState) {
  return {
    players: gameState.players.map(p => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      money: p.money,
      position: p.position,
      properties: p.properties,
      jailTurns: p.jailTurns,
      isBankrupt: p.isBankrupt
    })),
    cells: gameState.cells.map(c => ({
      id: c.id,
      name: c.name,
      type: c.type,
      group: c.group,
      price: c.price,
      rent: c.rent,
      houseCost: c.houseCost,
      owner: c.owner,
      houses: c.houses
    })),
    currentPlayer: gameState.currentPlayer,
    round: gameState.round
  };
}

module.exports = { registerMonopolySocket };
