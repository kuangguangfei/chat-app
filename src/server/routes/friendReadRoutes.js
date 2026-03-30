function registerFriendReadRoutes(app, deps) {
  const {
    readData,
    FRIENDS_FILE,
    USERS_FILE,
    MESSAGES_FILE,
    RED_PACKETS_FILE,
    FRIEND_REQUESTS_FILE,
    FRIEND_REMARKS_FILE,
    onlineUsers,
    getUserEquippedFrame,
    getUserEquippedTheme
  } = deps;

  // 获取好友列表
  app.get('/api/friends/:userId', (req, res) => {
    const { userId } = req.params;
    const friends = readData(FRIENDS_FILE);
    const users = readData(USERS_FILE);
    const messages = readData(MESSAGES_FILE);

    // 读取当前用户的 clearBefore 配置
    const user = Object.values(users).find((u) => u.id === userId);
    const pmClearBefore = (user && user.clearBefore && user.clearBefore.pm) || {};

    const friendList = friends[userId] || [];
    const friendDetails = friendList
      .map((friendId) => {
        const friend = Object.values(users).find((u) => u.id === friendId);
        if (friend) {
          // 取最后一条消息（过滤 deletedFor + clearBefore）
          const chatKey = [userId, friendId].sort().join('_');
          const clearBefore = pmClearBefore[chatKey] || 0;
          const chatMsgs = (messages[chatKey] || [])
            .filter((m) => m.timestamp > clearBefore)
            .filter((m) => !m.deletedFor || !m.deletedFor.includes(userId));
          let lastMessage = chatMsgs.length > 0 ? chatMsgs[chatMsgs.length - 1] : null;

          // 私聊红包仅存 red_packets，不在 MESSAGES_FILE；合并时间更新的最后一条用于列表预览
          if (RED_PACKETS_FILE) {
            const redPacketsData = readData(RED_PACKETS_FILE);
            const pmChatId = `pm_${chatKey}`;
            const packets = Object.values(redPacketsData.red_packets || {}).filter(
              (p) =>
                p.chatType === 'private' &&
                p.chatId === pmChatId &&
                p.createdAt > clearBefore &&
                (!p.deletedFor || !p.deletedFor.includes(userId))
            );
            let lastPacket = null;
            packets.forEach((p) => {
              if (!lastPacket || p.createdAt > lastPacket.createdAt) lastPacket = p;
            });
            if (lastPacket && (!lastMessage || lastPacket.createdAt > lastMessage.timestamp)) {
              lastMessage = {
                id: lastPacket.id,
                from: lastPacket.senderId,
                type: 'redpacket',
                content: '[红包]',
                timestamp: lastPacket.createdAt
              };
            }
          }
          return {
            id: friend.id,
            username: friend.username,
            nickname: friend.nickname,
            avatar: friend.avatar,
            signature: friend.signature || '',
            online: friend.isBot ? true : onlineUsers.has(friendId),
            likeCount: (friend.likes || []).length,
            // 优先从商城系统获取头像框
            godFrame: getUserEquippedFrame ? getUserEquippedFrame(friend.id) : ((friend.godSettings && friend.godSettings.frame) || ''),
            // 优先从商城系统获取主题
            godTheme: getUserEquippedTheme ? getUserEquippedTheme(friend.id) : ((friend.godSettings && friend.godSettings.bg) || ''),
            lastMessage
          };
        }
        return null;
      })
      .filter(Boolean);

    res.json({ success: true, friends: friendDetails });
  });

  // 获取好友申请列表
  app.get('/api/friends/requests/:userId', (req, res) => {
    const { userId } = req.params;
    const requests = readData(FRIEND_REQUESTS_FILE);
    const userRequests = requests[userId] || [];

    // 只返回待处理的申请
    const pendingRequests = userRequests.filter((r) => r.status === 'pending');

    res.json({ success: true, requests: pendingRequests });
  });

  // 获取好友备注列表
  app.get('/api/friends/remarks/:userId', (req, res) => {
    const { userId } = req.params;
    const remarks = readData(FRIEND_REMARKS_FILE);
    res.json({ success: true, remarks: remarks[userId] || {} });
  });
}

module.exports = {
  registerFriendReadRoutes
};
