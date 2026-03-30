const { v4: uuidv4 } = require('uuid');
const zhipuBot = require('../services/zhipuBot');
const sparkBot = require('../services/sparkBot');
const quenBot = require('../services/quenBot');
const minimaxBot = require('../services/minimaxBot');
const imageBot = require('../services/imageBot');

function registerFriendWriteRoutes(app, deps) {
  const {
    io,
    onlineUsers,
    readData,
    writeData,
    USERS_FILE,
    FRIENDS_FILE,
    FRIEND_REQUESTS_FILE
  } = deps;

  app.post('/api/friends/request', (req, res) => {
    const { userId, friendId, message = '' } = req.body;

    if (userId === friendId) {
      return res.json({ success: false, message: '不能添加自己为好友' });
    }

    const friends = readData(FRIENDS_FILE);
    const requests = readData(FRIEND_REQUESTS_FILE);
    const users = readData(USERS_FILE);

    if (!friends[userId]) {
      friends[userId] = [];
    }

    const isAlreadyFriend =
      (friends[userId] || []).includes(friendId) && (friends[friendId] || []).includes(userId);
    if (isAlreadyFriend) {
      return res.json({ success: false, message: '已经是好友了' });
    }

    if (!requests[friendId]) {
      requests[friendId] = [];
    }

    const existingRequest = requests[friendId].find((r) => r.from === userId && r.status === 'pending');
    if (existingRequest) {
      return res.json({ success: false, message: '已经发送过好友申请了' });
    }

    const fromUser = Object.values(users).find((u) => u.id === userId);

    const request = {
      id: uuidv4(),
      from: userId,
      to: friendId,
      fromUser: {
        id: fromUser.id,
        username: fromUser.username,
        nickname: fromUser.nickname,
        avatar: fromUser.avatar
      },
      message,
      status: 'pending',
      createdAt: Date.now()
    };

    requests[friendId].push(request);
    writeData(FRIEND_REQUESTS_FILE, requests);

    const friendSocketId = onlineUsers.get(friendId);
    if (friendSocketId) {
      io.to(friendSocketId).emit('friend_request', request);
    }

    // 检查目标用户是否是机器人，如果是则自动接受好友请求
    const targetUser = Object.values(users).find((u) => u.id === friendId);
    if (targetUser && targetUser.isBot) {
      console.log(`[FriendRequest] 用户 ${userId} 添加机器人 ${targetUser.nickname || targetUser.username} 好友，自动接受`);
      
      // 根据机器人ID路由到对应的 autoAcceptFriendRequest
      const botHandlers = {
        [zhipuBot.BOT_USER_ID]: zhipuBot,
        [sparkBot.BOT_USER_ID]: sparkBot,
        [quenBot.BOT_USER_ID]: quenBot,
        [minimaxBot.BOT_USER_ID]: minimaxBot,
        [imageBot.BOT_USER_ID]: imageBot
      };
      
      const bot = botHandlers[friendId];
      if (bot && bot.autoAcceptFriendRequest) {
        setImmediate(() => {
          bot.autoAcceptFriendRequest(userId, { readData, writeData, FRIENDS_FILE, USERS_FILE, io, onlineUsers })
            .catch(err => console.error(`[FriendRequest] 自动接受 ${targetUser.username} 好友请求失败:`, err));
        });
      }
    }

    res.json({ success: true, message: '好友申请已发送' });
  });

  app.post('/api/friends/request/handle', (req, res) => {
    const { userId, requestId, action } = req.body;

    const requests = readData(FRIEND_REQUESTS_FILE);
    const friends = readData(FRIENDS_FILE);

    if (!requests[userId]) {
      return res.json({ success: false, message: '没有好友申请' });
    }

    const requestIndex = requests[userId].findIndex((r) => r.id === requestId && r.status === 'pending');
    if (requestIndex === -1) {
      return res.json({ success: false, message: '好友申请不存在或已处理' });
    }

    const request = requests[userId][requestIndex];

    if (action === 'accept') {
      const friendId = request.from;

      if (!friends[userId]) friends[userId] = [];
      if (!friends[friendId]) friends[friendId] = [];

      if (!friends[userId].includes(friendId)) friends[userId].push(friendId);
      if (!friends[friendId].includes(userId)) friends[friendId].push(userId);

      writeData(FRIENDS_FILE, friends);

      requests[userId][requestIndex].status = 'accepted';
      writeData(FRIEND_REQUESTS_FILE, requests);

      const friendSocketId = onlineUsers.get(friendId);
      if (friendSocketId) {
        io.to(friendSocketId).emit('friend_request_accepted', { userId, friendId: userId });
      }
      const mySocketId = onlineUsers.get(userId);
      if (mySocketId) {
        io.to(mySocketId).emit('new_friend', { friendId });
      }

      res.json({ success: true, message: '已同意好友申请' });
    } else if (action === 'reject') {
      requests[userId][requestIndex].status = 'rejected';
      writeData(FRIEND_REQUESTS_FILE, requests);

      res.json({ success: true, message: '已拒绝好友申请' });
    } else {
      res.json({ success: false, message: '无效的操作' });
    }
  });

  app.post('/api/friends/remove', (req, res) => {
    const { userId, friendId } = req.body;

    const friends = readData(FRIENDS_FILE);

    if (friends[userId]) {
      friends[userId] = friends[userId].filter((id) => id !== friendId);
    }
    if (friends[friendId]) {
      friends[friendId] = friends[friendId].filter((id) => id !== userId);
    }

    writeData(FRIENDS_FILE, friends);

    res.json({ success: true, message: '删除好友成功' });
  });
}

module.exports = { registerFriendWriteRoutes };
