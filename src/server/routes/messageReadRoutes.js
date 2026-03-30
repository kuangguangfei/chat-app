function registerMessageReadRoutes(app, deps) {
  const {
    readData,
    USERS_FILE,
    MESSAGES_FILE,
    GROUP_MESSAGES_FILE,
    CUSTOM_GROUPS_FILE,
    buildFromUser
  } = deps;

  // 获取群聊消息（大厅）
  app.get('/api/group/messages', (req, res) => {
    const { userId } = req.query;
    const groupMessages = readData(GROUP_MESSAGES_FILE);
    const users = readData(USERS_FILE);

    // 读取该用户的大厅 clearBefore 时间戳
    const user = userId ? Object.values(users).find((u) => u.id === userId) : null;
    const clearBefore = (user && user.clearBefore && user.clearBefore.hall) || 0;

    const messages = (groupMessages.messages || [])
      .filter((msg) => msg.timestamp > clearBefore)
      .filter((msg) => !userId || !msg.deletedFor || !msg.deletedFor.includes(userId))
      .map((msg) => {
        if (msg.isRecalled) {
          return { ...msg, type: 'recalled', content: '消息已撤回' };
        }
        if (msg.from) {
          const u = Object.values(users).find((x) => x.id === msg.from);
          if (u) return { ...msg, fromUser: buildFromUser(u) };
        }
        return msg;
      });

    res.json({ success: true, messages: messages.slice(-100) });
  });

  // 获取私聊记录
  app.get('/api/messages/:userId/:friendId', (req, res) => {
    const { userId, friendId } = req.params;
    const messages = readData(MESSAGES_FILE);
    const users = readData(USERS_FILE);

    const chatKey = [userId, friendId].sort().join('_');
    const chatMessages = messages[chatKey] || [];

    // 读取该用户的 clearBefore 时间戳
    const user = Object.values(users).find((u) => u.id === userId);
    const clearBefore =
      (user && user.clearBefore && user.clearBefore.pm && user.clearBefore.pm[chatKey]) || 0;

    // 过滤：clearBefore 之前的消息 + deletedFor 标记的消息
    const visibleMessages = chatMessages
      .filter((msg) => msg.timestamp > clearBefore)
      .filter((msg) => !msg.deletedFor || !msg.deletedFor.includes(userId))
      .map((msg) => {
        const sender = Object.values(users).find((u) => u.id === msg.from);
        if (sender) return { ...msg, fromUser: buildFromUser(sender) };
        return msg;
      });

    res.json({ success: true, messages: visibleMessages });
  });

  // 获取自建群消息记录
  app.get('/api/groups/:groupId/messages', (req, res) => {
    const { groupId } = req.params;
    const { userId } = req.query;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const users = readData(USERS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.members.includes(userId)) return res.json({ success: false, message: '不在群内' });

    // 读取该用户的自建群 clearBefore 时间戳
    const user = userId ? Object.values(users).find((u) => u.id === userId) : null;
    const clearBefore =
      (user && user.clearBefore && user.clearBefore.cg && user.clearBefore.cg[groupId]) || 0;

    // 给每条消息的 fromUser 补充最新信息，并处理撤回消息
    const messages = (group.messages || [])
      .filter((msg) => msg.timestamp > clearBefore)
      .filter((msg) => !userId || !msg.deletedFor || !msg.deletedFor.includes(userId))
      .map((msg) => {
        if (msg.isRecalled) {
          return { ...msg, type: 'recalled', content: '消息已撤回' };
        }
        if (msg.from) {
          const u = Object.values(users).find((x) => x.id === msg.from);
          if (u) return { ...msg, fromUser: buildFromUser(u) };
        }
        return msg;
      });

    res.json({ success: true, messages, group: { ...group, messages: undefined } });
  });
}

module.exports = {
  registerMessageReadRoutes
};
