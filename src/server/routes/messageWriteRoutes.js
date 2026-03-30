function registerMessageWriteRoutes(app, deps) {
  const {
    io,
    onlineUsers,
    readData,
    writeData,
    USERS_FILE,
    MESSAGES_FILE,
    GROUP_MESSAGES_FILE,
    CUSTOM_GROUPS_FILE,
    RED_PACKETS_FILE
  } = deps;

  // 删除群聊消息（仅对自己隐藏）
  app.post('/api/group-messages/delete', (req, res) => {
    const { userId, messageId, groupType, groupId } = req.body;
    if (!userId || !messageId) return res.json({ success: false });

    if (groupType === 'hall') {
      const gm = readData(GROUP_MESSAGES_FILE);
      const msg = (gm.messages || []).find((m) => m.id === messageId);
      if (msg) {
        if (!msg.deletedFor) msg.deletedFor = [];
        if (!msg.deletedFor.includes(userId)) msg.deletedFor.push(userId);
        writeData(GROUP_MESSAGES_FILE, gm);
      }
    } else if (groupType === 'custom' && groupId) {
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === groupId);
      if (group) {
        const msg = (group.messages || []).find((m) => m.id === messageId);
        if (msg) {
          if (!msg.deletedFor) msg.deletedFor = [];
          if (!msg.deletedFor.includes(userId)) msg.deletedFor.push(userId);
          writeData(CUSTOM_GROUPS_FILE, groups);
        }
      }
    }

    // 同时检查是否是红包消息（群聊/大厅红包）
    if (RED_PACKETS_FILE) {
      const redPacketsData = readData(RED_PACKETS_FILE);
      const redPacket = redPacketsData.red_packets[messageId];
      if (redPacket) {
        if (!redPacket.deletedFor) {
          redPacket.deletedFor = [];
        }
        if (!redPacket.deletedFor.includes(userId)) {
          redPacket.deletedFor.push(userId);
        }
        writeData(RED_PACKETS_FILE, redPacketsData);
      }
    }

    res.json({ success: true });
  });

  // 清除聊天记录（对自己隐藏所有消息）
  app.post('/api/messages/clear', (req, res) => {
    const { userId, friendId } = req.body;
    const messages = readData(MESSAGES_FILE);
    const chatKey = [userId, friendId].sort().join('_');
    if (messages[chatKey]) {
      messages[chatKey].forEach((msg) => {
        if (!msg.deletedFor) msg.deletedFor = [];
        if (!msg.deletedFor.includes(userId)) msg.deletedFor.push(userId);
      });
      writeData(MESSAGES_FILE, messages);
    }
    res.json({ success: true });
  });

  // 清空私聊聊天记录（仅对自己，记录clearBefore时间戳）
  app.post('/api/messages/clear-all', (req, res) => {
    const { userId, friendId } = req.body;
    if (!userId || !friendId) return res.json({ success: false });
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false });
    if (!user.clearBefore) user.clearBefore = {};
    if (!user.clearBefore.pm) user.clearBefore.pm = {};
    const chatKey = [userId, friendId].sort().join('_');
    user.clearBefore.pm[chatKey] = Date.now();
    writeData(USERS_FILE, users);

    // 同时清除私聊的红包记录（标记为对该用户已删除）
    const redPacketsData = readData(RED_PACKETS_FILE);
    const allPackets = Object.values(redPacketsData.red_packets || {});
    const chatId = 'pm_' + chatKey;
    let hasRedPacketChanges = false;
    
    allPackets.forEach(packet => {
      if (packet.chatType === 'private' && packet.chatId === chatId) {
        if (!packet.deletedFor) packet.deletedFor = [];
        if (!packet.deletedFor.includes(userId)) {
          packet.deletedFor.push(userId);
          hasRedPacketChanges = true;
        }
      }
    });
    
    if (hasRedPacketChanges) {
      writeData(RED_PACKETS_FILE, redPacketsData);
    }

    res.json({ success: true });
  });

  // 清空大厅聊天记录（仅对自己，记录clearBefore时间戳）
  app.post('/api/group/messages/clear-all', (req, res) => {
    const { userId } = req.body;
    if (!userId) return res.json({ success: false });
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false });
    if (!user.clearBefore) user.clearBefore = {};
    user.clearBefore.hall = Date.now();
    writeData(USERS_FILE, users);

    // 同时清除大厅的红包记录（标记为对该用户已删除）
    const redPacketsData = readData(RED_PACKETS_FILE);
    const allPackets = Object.values(redPacketsData.red_packets || {});
    let hasRedPacketChanges = false;
    
    allPackets.forEach(packet => {
      if (packet.chatType === 'hall' && packet.chatId === 'hall') {
        if (!packet.deletedFor) packet.deletedFor = [];
        if (!packet.deletedFor.includes(userId)) {
          packet.deletedFor.push(userId);
          hasRedPacketChanges = true;
        }
      }
    });
    
    if (hasRedPacketChanges) {
      writeData(RED_PACKETS_FILE, redPacketsData);
    }

    res.json({ success: true });
  });

  // 清空自建群聊天记录（仅对自己，记录clearBefore时间戳）
  app.post('/api/groups/:groupId/messages/clear-all', (req, res) => {
    const { groupId } = req.params;
    const { userId } = req.body;
    if (!userId || !groupId) return res.json({ success: false });
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false });
    if (!user.clearBefore) user.clearBefore = {};
    if (!user.clearBefore.cg) user.clearBefore.cg = {};
    user.clearBefore.cg[groupId] = Date.now();
    writeData(USERS_FILE, users);

    // 同时清除该群聊的红包记录（标记为对该用户已删除）
    const redPacketsData = readData(RED_PACKETS_FILE);
    const allPackets = Object.values(redPacketsData.red_packets || {});
    let hasRedPacketChanges = false;
    
    allPackets.forEach(packet => {
      if (packet.chatType === 'group' && packet.chatId === groupId) {
        if (!packet.deletedFor) packet.deletedFor = [];
        if (!packet.deletedFor.includes(userId)) {
          packet.deletedFor.push(userId);
          hasRedPacketChanges = true;
        }
      }
    });
    
    if (hasRedPacketChanges) {
      writeData(RED_PACKETS_FILE, redPacketsData);
    }

    res.json({ success: true });
  });

  // 删除消息（仅对自己隐藏）
  app.post('/api/messages/delete', (req, res) => {
    const { userId, friendId, messageId } = req.body;

    const messages = readData(MESSAGES_FILE);
    const chatKey = [userId, friendId].sort().join('_');

    if (messages[chatKey]) {
      const msg = messages[chatKey].find((m) => m.id === messageId);
      if (msg) {
        if (!msg.deletedFor) {
          msg.deletedFor = [];
        }
        if (!msg.deletedFor.includes(userId)) {
          msg.deletedFor.push(userId);
        }
        writeData(MESSAGES_FILE, messages);
      }
    }

    // 同时检查是否是红包消息（红包ID和普通消息ID可能相同）
    if (RED_PACKETS_FILE) {
      const redPacketsData = readData(RED_PACKETS_FILE);
      const redPacket = redPacketsData.red_packets[messageId];
      if (redPacket) {
        if (!redPacket.deletedFor) {
          redPacket.deletedFor = [];
        }
        if (!redPacket.deletedFor.includes(userId)) {
          redPacket.deletedFor.push(userId);
        }
        writeData(RED_PACKETS_FILE, redPacketsData);
      }
    }

    res.json({ success: true, message: '删除成功' });
  });

  // 撤回消息（3分钟内）
  app.post('/api/messages/recall', (req, res) => {
    const { userId, friendId, messageId } = req.body;

    const messages = readData(MESSAGES_FILE);
    const chatKey = [userId, friendId].sort().join('_');

    if (messages[chatKey]) {
      const msg = messages[chatKey].find((m) => m.id === messageId);
      if (msg) {
        if (msg.from !== userId) {
          return res.json({ success: false, message: '只能撤回自己发送的消息' });
        }

        const now = Date.now();
        const threeMinutes = 3 * 60 * 1000;
        if (now - msg.timestamp > threeMinutes) {
          return res.json({ success: false, message: '消息发送超过3分钟，无法撤回' });
        }

        msg.isRecalled = true;
        msg.recallTime = now;
        writeData(MESSAGES_FILE, messages);

        const toSocketId = onlineUsers.get(friendId);
        if (toSocketId) {
          io.to(toSocketId).emit('message_recalled', { messageId, chatKey });
        }

        return res.json({ success: true, message: '撤回成功' });
      }
    }

    res.json({ success: false, message: '消息不存在' });
  });

  // 消息编辑
  app.post('/api/messages/edit', (req, res) => {
    const { userId, messageId, newContent, chatType, chatId } = req.body;
    const now = Date.now();
    const twoMin = 2 * 60 * 1000;

    if (chatType === 'pm') {
      const messages = readData(MESSAGES_FILE);
      const chatKey = [userId, chatId].sort().join('_');
      const msgs = messages[chatKey] || [];
      const msg = msgs.find((m) => m.id === messageId);
      if (!msg) return res.json({ success: false, message: '消息不存在' });
      if (msg.from !== userId) return res.json({ success: false, message: '无权编辑' });
      if (now - msg.timestamp > twoMin) return res.json({ success: false, message: '超过编辑时限' });
      msg.content = newContent;
      msg.edited = true;
      msg.editedAt = now;
      writeData(MESSAGES_FILE, messages);
      return res.json({ success: true });
    }
    if (chatType === 'hall') {
      const data = readData(GROUP_MESSAGES_FILE);
      const msg = (data.messages || []).find((m) => m.id === messageId);
      if (!msg || msg.from !== userId) return res.json({ success: false, message: '无权编辑' });
      if (now - msg.timestamp > twoMin) return res.json({ success: false, message: '超过编辑时限' });
      msg.content = newContent;
      msg.edited = true;
      msg.editedAt = now;
      writeData(GROUP_MESSAGES_FILE, data);
      return res.json({ success: true });
    }
    if (chatType === 'cg') {
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === chatId);
      if (!group) return res.json({ success: false, message: '群不存在' });
      const msg = (group.messages || []).find((m) => m.id === messageId);
      if (!msg || msg.from !== userId) return res.json({ success: false, message: '无权编辑' });
      if (now - msg.timestamp > twoMin) return res.json({ success: false, message: '超过编辑时限' });
      msg.content = newContent;
      msg.edited = true;
      msg.editedAt = now;
      writeData(CUSTOM_GROUPS_FILE, groups);
      return res.json({ success: true });
    }
    res.json({ success: false, message: '未知聊天类型' });
  });
}

module.exports = {
  registerMessageWriteRoutes
};
