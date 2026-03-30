const { v4: uuidv4 } = require('uuid');

function registerRedPacketRoutes(app, deps) {
  const { readData, writeData, USERS_FILE, USER_COINS_FILE, RED_PACKETS_FILE, io, onlineUsers, CUSTOM_GROUPS_FILE } = deps;

  // 创建红包
  app.post('/api/red-packets/create', (req, res) => {
    const { senderId, chatType, chatId, type, amount, count, greeting, password, isGodUser } = req.body;

    if (!senderId || !chatType || !chatId || !type || !count) {
      return res.json({ success: false, message: '参数不完整' });
    }

    if (count < 1 || count > 100) {
      return res.json({ success: false, message: '红包数量必须在1-100之间' });
    }

    // 检查是否是特殊红包类型
    const isZeroRedPacket = type === 'zero';
    const isPasswordRedPacket = type === 'password';
    
    // 0元红包和口令红包只允许顶级用户发送
    if ((isZeroRedPacket || isPasswordRedPacket) && !isGodUser) {
      return res.json({ success: false, message: '该红包类型仅限顶级用户使用' });
    }

    // 口令红包必须有口令
    if (isPasswordRedPacket && !password) {
      return res.json({ success: false, message: '口令红包必须设置口令' });
    }

    // 0元红包金额为0，不需要扣费；其他红包金额必须大于0
    if (!isZeroRedPacket && amount < 1) {
      return res.json({ success: false, message: '红包金额必须大于0' });
    }

    // 验证用户积分（0元红包不需要扣费）
    const coinsData = readData(USER_COINS_FILE);
    const userCoins = coinsData.user_coins[senderId];

    if (!isZeroRedPacket && (!userCoins || userCoins.balance < amount)) {
      return res.json({ success: false, message: '余额不足' });
    }

    const users = readData(USERS_FILE);
    const sender = Object.values(users).find((u) => u.id === senderId);

    if (!sender) {
      return res.json({ success: false, message: '发送者不存在' });
    }

    // 扣除积分（0元红包不扣费）
    if (!isZeroRedPacket) {
      userCoins.balance -= amount;
      userCoins.totalSpent += amount;
      userCoins.spendingLog.push({
        type: 'send_red_packet',
        amount: amount,
        timestamp: Date.now(),
        description: `发送红包(${chatType === 'private' ? '私聊' : chatType === 'hall' ? '大厅' : '群聊'})`
      });
    }

    // 创建红包
    const packetId = uuidv4();
    const redPacket = {
      id: packetId,
      senderId: senderId,
      senderName: sender.nickname || sender.username,
      avatar: sender.avatar,
      chatType: chatType,  // private, hall, group
      chatId: chatId,
      type: type,  // random(随机), average(平均), zero(0元), password(口令)
      amount: isZeroRedPacket ? 0 : amount,
      count: count,
      greeting: greeting || '恭喜发财,大吉大利',
      password: isPasswordRedPacket ? password : null,  // 口令红包的口令
      isPasswordRedPacket: isPasswordRedPacket,
      createdAt: Date.now(),
      expireAt: Date.now() + 10 * 24 * 60 * 60 * 1000,  // 10天后过期
      isExpired: false,
      isRefunded: false,
      isGrabbed: false,
      grabbed: {}
    };

    const redPacketsData = readData(RED_PACKETS_FILE);
    redPacketsData.red_packets[packetId] = redPacket;

    // 保存数据
    writeData(USER_COINS_FILE, coinsData);
    writeData(RED_PACKETS_FILE, redPacketsData);

    // 通知相关用户
    const packetData = {
      packetId,
      senderId,
      senderName: sender.nickname || sender.username,
      avatar: sender.avatar || '',  // 确保头像不为null
      chatType,
      chatId,
      type,
      amount: isZeroRedPacket ? 0 : amount,
      count,
      greeting: greeting || '恭喜发财,大吉大利',
      isPasswordRedPacket: isPasswordRedPacket,
      hasPassword: isPasswordRedPacket,  // 标记是否有口令
      createdAt: Date.now(),
      // 顶级用户信息
      likeCount: sender.likeCount || 0,
      godFrame: sender.godFrame || ''
    };
    
    if (chatType === 'private') {
      // 私聊:通知对方 - 修复:直接发送给目标用户socket，而不是room
      try {
        // 从 chatId (pm_user1_user2) 中提取目标用户ID
        const chatIdWithoutPrefix = chatId.replace('pm_', '');
        const userIds = chatIdWithoutPrefix.split('_');
        const targetUserId = userIds.find(id => id !== senderId);
        
        if (!targetUserId) {
          console.error('无法从chatId中提取目标用户ID:', chatId, 'senderId:', senderId);
        } else {
          const targetSocketId = onlineUsers.get(targetUserId);
          const senderSocketId = onlineUsers.get(senderId);
          
          if (targetSocketId) {
            io.to(targetSocketId).emit('red_packet_sent', packetData);
          }
          if (senderSocketId) {
            io.to(senderSocketId).emit('red_packet_sent', packetData);
          }
        }
      } catch (error) {
        console.error('发送私聊红包通知失败:', error);
        // 不返回错误，因为红包本身已创建成功
      }
    } else if (chatType === 'hall') {
      // 大厅:广播通知
      io.emit('hall_red_packet_sent', packetData);
    } else if (chatType === 'group') {
      // 群聊:通知群成员
      try {
        // 获取群成员并通知每个在线成员
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find(g => g.id === chatId);
        
        if (group && group.members) {
          group.members.forEach(memberId => {
            const memberSocketId = onlineUsers.get(memberId);
            if (memberSocketId) {
              io.to(memberSocketId).emit('group_red_packet_sent', packetData);
            }
          });
        }
      } catch (error) {
        console.error('发送群聊红包通知失败:', error);
      }
    }

    res.json({
      success: true,
      packetId,
      balance: userCoins.balance,
      message: '红包发送成功'
    });
  });

  // 获取红包详情
  app.get('/api/red-packets/:packetId', (req, res) => {
    const { packetId } = req.params;
    const redPacketsData = readData(RED_PACKETS_FILE);
    const redPacket = redPacketsData.red_packets[packetId];

    if (!redPacket) {
      return res.json({ success: false, message: '红包不存在' });
    }

    res.json({ success: true, data: redPacket });
  });

  // 记录点击红包（用于标记已查看但未领取的状态）
  app.post('/api/red-packets/click', (req, res) => {
    const { packetId, userId } = req.body;

    if (!packetId || !userId) {
      return res.json({ success: false, message: '参数不完整' });
    }

    const redPacketsData = readData(RED_PACKETS_FILE);
    const redPacket = redPacketsData.red_packets[packetId];

    if (!redPacket) {
      return res.json({ success: false, message: '红包不存在' });
    }

    // 初始化 clicked 对象
    if (!redPacket.clicked) {
      redPacket.clicked = {};
    }

    // 记录用户点击过
    if (!redPacket.clicked[userId] && !redPacket.grabbed[userId]) {
      redPacket.clicked[userId] = {
        userId: userId,
        clickedAt: Date.now()
      };
      writeData(RED_PACKETS_FILE, redPacketsData);
    }

    res.json({ success: true });
  });

  // 抢红包
  app.post('/api/red-packets/grab', (req, res) => {
    const { packetId, userId, password } = req.body;

    if (!packetId || !userId) {
      return res.json({ success: false, message: '参数不完整' });
    }

    const redPacketsData = readData(RED_PACKETS_FILE);
    const redPacket = redPacketsData.red_packets[packetId];

    if (!redPacket) {
      return res.json({ success: false, message: '红包不存在' });
    }

    // 检查红包是否过期
    if (redPacket.isExpired || Date.now() > redPacket.expireAt) {
      redPacket.isExpired = true;
      writeData(RED_PACKETS_FILE, redPacketsData);
      return res.json({ success: false, message: '红包已过期' });
    }

    // 检查是否已抢过
    if (redPacket.grabbed[userId]) {
      return res.json({ 
        success: false, 
        message: '您已经抢过这个红包了',
        grabbed: true,
        amount: redPacket.grabbed[userId].amount
      });
    }

    // 口令红包验证
    if (redPacket.isPasswordRedPacket) {
      if (!password) {
        return res.json({ 
          success: false, 
          message: 'need_password',
          needPassword: true
        });
      }
      if (password !== redPacket.password) {
        return res.json({ 
          success: false, 
          message: '口令错误',
          wrongPassword: true
        });
      }
    }

    // 检查红包是否已抢完
    if (Object.keys(redPacket.grabbed).length >= redPacket.count) {
      redPacket.isGrabbed = true;
      writeData(RED_PACKETS_FILE, redPacketsData);
      return res.json({ success: false, message: '红包已抢完' });
    }

    // 检查是否是自己的红包（私聊不能抢自己的，群聊/大厅可以抢自己的）
    if (redPacket.senderId === userId && redPacket.chatType === 'private') {
      return res.json({ success: false, message: '不能抢自己的红包' });
    }

    // 计算抢到的金额
    const remainingCount = redPacket.count - Object.keys(redPacket.grabbed).length;
    let grabAmount;
    
    // 检查是否是0元红包（反向红包）
    const isZeroRedPacket = redPacket.type === 'zero' || redPacket.amount === 0;
    
    if (isZeroRedPacket) {
      // 0元红包：抢红包者扣钱给发红包者（整蛊效果）
      // 随机扣除 1-100 积分
      grabAmount = Math.floor(Math.random() * 100) + 1; // 1-100分
    } else if (redPacket.type === 'average') {
      // 平均红包
      grabAmount = Math.floor(redPacket.amount / redPacket.count);
      // 最后一个红包拿剩余金额
      if (remainingCount === 1) {
        grabAmount = redPacket.amount - Object.values(redPacket.grabbed).reduce((sum, g) => sum + g.amount, 0);
      }
    } else {
      // 随机红包
      const remainingAmount = redPacket.amount - Object.values(redPacket.grabbed).reduce((sum, g) => sum + g.amount, 0);
      const minAmount = 1;
      
      if (remainingCount === 1) {
        // 最后一个红包拿剩余全部
        grabAmount = remainingAmount;
      } else {
        // 随机金额(剩余金额-剩余数量+1,保证每人至少1积分)
        const maxAmount = remainingAmount - (remainingCount - 1) * minAmount;
        grabAmount = Math.floor(Math.random() * (maxAmount - minAmount + 1)) + minAmount;
      }
    }

    // 更新红包数据
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);

    redPacket.grabbed[userId] = {
      userId: userId,
      username: user ? (user.nickname || user.username) : '未知用户',
      avatar: user ? user.avatar : '',  // 保存用户头像
      amount: grabAmount,
      grabbedAt: Date.now(),
      isLucky: false,  // 稍后标记
      isReverse: isZeroRedPacket  // 标记是否为反向红包（扣钱）
    };

    // 更新用户积分
    const coinsData = readData(USER_COINS_FILE);
    const userCoins = coinsData.user_coins[userId];
    
    // 获取发红包者的积分数据
    const senderCoins = coinsData.user_coins[redPacket.senderId];

    if (isZeroRedPacket) {
      // 0元红包（反向红包）：抢红包者扣钱，发红包者加钱
      if (!userCoins) {
        // 如果抢红包者未初始化，先初始化（余额为0，扣除后会变成负数）
        coinsData.user_coins[userId] = {
          balance: -grabAmount,
          totalEarned: 0,
          totalSpent: grabAmount,
          dailyBonus: {
            lastBonusDate: 0,
            consecutiveDays: 0
          },
          earningsLog: [],
          spendingLog: [{
            type: 'reverse_red_packet',
            amount: grabAmount,
            timestamp: Date.now(),
            description: `被${redPacket.senderName}的红包坑了`
          }]
        };
      } else {
        // 扣除抢红包者的积分
        userCoins.balance -= grabAmount;
        userCoins.totalSpent += grabAmount;
        userCoins.spendingLog.push({
          type: 'reverse_red_packet',
          amount: grabAmount,
          timestamp: Date.now(),
          description: `被${redPacket.senderName}的红包坑了`
        });
      }
      
      // 给发红包者加钱
      if (senderCoins) {
        senderCoins.balance += grabAmount;
        senderCoins.totalEarned += grabAmount;
        senderCoins.earningsLog.push({
          type: 'reverse_red_packet_income',
          amount: grabAmount,
          timestamp: Date.now(),
          description: `${user ? (user.nickname || user.username) : '某人'}抢了你的反向红包`
        });
      }
    } else {
      // 普通红包：抢红包者加钱
      if (!userCoins) {
        // 如果用户未初始化,先初始化
        coinsData.user_coins[userId] = {
          balance: grabAmount,
          totalEarned: grabAmount,
          totalSpent: 0,
          dailyBonus: {
            lastBonusDate: 0,
            consecutiveDays: 0
          },
          earningsLog: [{
            type: 'grab_red_packet',
            amount: grabAmount,
            timestamp: Date.now(),
            description: `抢红包(${redPacket.senderName})`
          }],
          spendingLog: []
        };
      } else {
        userCoins.balance += grabAmount;
        userCoins.totalEarned += grabAmount;
        userCoins.earningsLog.push({
          type: 'grab_red_packet',
          amount: grabAmount,
          timestamp: Date.now(),
          description: `抢红包(${redPacket.senderName})`
        });
      }
    }

    // 检查红包是否抢完
    if (Object.keys(redPacket.grabbed).length >= redPacket.count) {
      redPacket.isGrabbed = true;
      // 标记运气王
      const grabList = Object.values(redPacket.grabbed);
      const maxAmount = Math.max(...grabList.map(g => g.amount));
      const luckyGrabber = grabList.find(g => g.amount === maxAmount);
      if (luckyGrabber) {
        luckyGrabber.isLucky = true;
      }
    }

    // 保存数据
    writeData(RED_PACKETS_FILE, redPacketsData);
    writeData(USER_COINS_FILE, coinsData);

    // 广播红包更新通知
    const grabData = {
      packetId,
      grabberId: userId,
      grabberName: user ? (user.nickname || user.username) : '未知用户',
      remainingCount: redPacket.count - Object.keys(redPacket.grabbed).length,
      isGrabbed: redPacket.isGrabbed
    };
    
    if (redPacket.chatType === 'private') {
      // 私聊:通知聊天双方
      try {
        const senderSocketId = onlineUsers.get(redPacket.senderId);
        const chatIdWithoutPrefix = redPacket.chatId.replace('pm_', '');
        const userIds = chatIdWithoutPrefix.split('_');
        const targetUserId = userIds.find(id => id !== redPacket.senderId);
        const targetSocketId = targetUserId ? onlineUsers.get(targetUserId) : null;
        
        if (senderSocketId) {
          io.to(senderSocketId).emit('red_packet_grabbed', grabData);
        }
        if (targetSocketId) {
          io.to(targetSocketId).emit('red_packet_grabbed', grabData);
        }
      } catch (error) {
        console.error('发送私聊抢红包通知失败:', error);
      }
    } else if (redPacket.chatType === 'hall') {
      io.emit('hall_red_packet_grabbed', grabData);
    } else if (redPacket.chatType === 'group') {
      // 群聊:通知所有在线群成员
      try {
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find(g => g.id === redPacket.chatId);
        
        if (group && group.members) {
          group.members.forEach(memberId => {
            const memberSocketId = onlineUsers.get(memberId);
            if (memberSocketId) {
              io.to(memberSocketId).emit('group_red_packet_grabbed', grabData);
            }
          });
        }
      } catch (error) {
        console.error('发送群聊抢红包通知失败:', error);
      }
    }

    res.json({
      success: true,
      amount: grabAmount,
      balance: userCoins ? userCoins.balance : (isZeroRedPacket ? -grabAmount : grabAmount),
      remainingCount: redPacket.count - Object.keys(redPacket.grabbed).length,
      isGrabbed: redPacket.isGrabbed,
      isReverse: isZeroRedPacket,  // 标记是否为反向红包
      message: isZeroRedPacket ? `哎呀！被坑了${grabAmount}积分！` : `恭喜抢到${grabAmount}积分!`
    });
  });

  // 获取红包领取记录
  app.get('/api/red-packets/:packetId/records', (req, res) => {
    const { packetId } = req.params;
    const redPacketsData = readData(RED_PACKETS_FILE);
    const redPacket = redPacketsData.red_packets[packetId];

    if (!redPacket) {
      return res.json({ success: false, message: '红包不存在' });
    }

    // 获取用户数据以补充头像信息
    const users = readData(USERS_FILE);
    
    const grabList = Object.values(redPacket.grabbed).map(item => {
      // 从用户数据中获取最新头像
      const user = Object.values(users).find(u => u.id === item.userId);
      return {
        ...item,
        avatar: user ? user.avatar : (item.avatar || '')
      };
    });
    
    const sortedList = grabList.sort((a, b) => b.grabbedAt - a.grabbedAt);

    res.json({
      success: true,
      data: {
        packetInfo: {
          id: redPacket.id,
          senderName: redPacket.senderName,
          type: redPacket.type,
          amount: redPacket.amount,
          count: redPacket.count,
          greeting: redPacket.greeting,
          createdAt: redPacket.createdAt,
          isGrabbed: redPacket.isGrabbed,
          isExpired: redPacket.isExpired
        },
        grabList: sortedList
      }
    });
  });

  // 获取聊天历史红包 (用于刷新后恢复显示)
  app.get('/api/red-packets/history/:chatType/:chatId', (req, res) => {
    const { chatType, chatId } = req.params;
    const { userId } = req.query;

    if (!userId) {
      return res.json({ success: false, message: '缺少用户ID' });
    }

    const redPacketsData = readData(RED_PACKETS_FILE);
    const allPackets = Object.values(redPacketsData.red_packets || {});

    // 过滤出当前聊天的红包
    let chatPackets = [];
    if (chatType === 'private') {
      // 私聊: chatId 格式为 pm_user1_user2
      chatPackets = allPackets.filter(p => 
        p.chatType === 'private' && p.chatId === chatId
      );
    } else if (chatType === 'hall') {
      // 大厅
      chatPackets = allPackets.filter(p => 
        p.chatType === 'hall' && p.chatId === 'hall'
      );
    } else if (chatType === 'group') {
      // 群聊
      chatPackets = allPackets.filter(p => 
        p.chatType === 'group' && p.chatId === chatId
      );
    }

    // 只返回未过期且未抢完的红包，或者用户相关的红包
    // 过滤掉已删除的红包（deletedFor 包含当前用户ID）
    const validPackets = chatPackets.filter(p => {
      // 检查是否被当前用户删除
      if (p.deletedFor && p.deletedFor.includes(userId)) {
        return false;
      }
      // 不过期且未抢完
      const isActive = !p.isExpired && !p.isGrabbed && Date.now() < p.expireAt;
      // 用户发过或抢过
      const isRelated = p.senderId === userId || (p.grabbed && p.grabbed[userId]);
      return isActive || isRelated;
    });

    // 按时间排序
    validPackets.sort((a, b) => a.createdAt - b.createdAt);

    res.json({
      success: true,
      packets: validPackets.map(p => {
        const grabbed = p.grabbed || {};
        const grabbedAmount = Object.values(grabbed).reduce((sum, g) => sum + g.amount, 0);
        return {
          packetId: p.id,
          senderId: p.senderId,
          senderName: p.senderName,
          avatar: p.avatar,
          chatType: p.chatType,
          chatId: p.chatId,
          type: p.type,
          amount: p.amount,
          count: p.count,
          greeting: p.greeting,
          createdAt: p.createdAt,
          expireAt: p.expireAt,
          isExpired: p.isExpired,
          isGrabbed: p.isGrabbed,
          isRefunded: p.isRefunded,
          refundAmount: p.isRefunded ? p.amount - grabbedAmount : 0,
          grabbed: grabbed[userId] ? { [userId]: grabbed[userId] } : {},
          isOpened: p.clicked && p.clicked[userId] // 是否点开过但未抢到
        };
      })
    });
  });

  // 检查并处理过期红包（定时任务调用）
  function checkExpiredRedPackets() {
    const redPacketsData = readData(RED_PACKETS_FILE);
    const coinsData = readData(USER_COINS_FILE);
    const now = Date.now();
    let hasChanges = false;

    Object.values(redPacketsData.red_packets || {}).forEach(packet => {
      // 检查是否过期：超过10天且未完全领取且未退款
      if (!packet.isExpired && !packet.isRefunded && now > packet.expireAt) {
        const grabbedCount = Object.keys(packet.grabbed || {}).length;
        const remainingCount = packet.count - grabbedCount;
        
        if (remainingCount > 0) {
          // 计算剩余金额
          const grabbedAmount = Object.values(packet.grabbed || {}).reduce((sum, g) => sum + g.amount, 0);
          const remainingAmount = packet.amount - grabbedAmount;
          
          if (remainingAmount > 0) {
            // 退款给发送者
            const senderCoins = coinsData.user_coins[packet.senderId];
            if (senderCoins) {
              senderCoins.balance += remainingAmount;
              senderCoins.earningsLog.push({
                type: 'red_packet_refund',
                amount: remainingAmount,
                timestamp: now,
                description: `红包过期退款(${remainingCount}个未领取)`
              });
              
              // 标记红包已退款
              packet.isExpired = true;
              packet.isRefunded = true;
              packet.refundAmount = remainingAmount;
              packet.refundAt = now;
              hasChanges = true;
              
              console.log(`红包 ${packet.id} 已过期，退款 ¥${(remainingAmount / 100).toFixed(2)} 给 ${packet.senderName}`);
            }
          }
        } else {
          // 已抢完，只标记过期
          packet.isExpired = true;
          hasChanges = true;
        }
      }
    });

    if (hasChanges) {
      writeData(RED_PACKETS_FILE, redPacketsData);
      writeData(USER_COINS_FILE, coinsData);
    }
  }

  // 每小时检查一次过期红包
  setInterval(checkExpiredRedPackets, 60 * 60 * 1000);
  
  // 启动时立即检查一次
  checkExpiredRedPackets();
}

module.exports = registerRedPacketRoutes;
