const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

function registerAuthRoutes(app, deps) {
  const {
    io,
    readData,
    writeData,
    USERS_FILE,
    FRIENDS_FILE,
    FRIEND_REQUESTS_FILE,
    GROUP_MESSAGES_FILE
  } = deps;

  // 用户注册
  app.post('/api/register', async (req, res) => {
    const { username, password, nickname } = req.body;

    if (!username || !password) {
      return res.json({ success: false, message: '用户名和密码不能为空' });
    }

    const users = readData(USERS_FILE);

    if (users[username]) {
      return res.json({ success: false, message: '用户名已存在' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = uuidv4();

    users[username] = {
      id: userId,
      username,
      password: hashedPassword,
      nickname: nickname || username,
      avatar: null,
      createdAt: Date.now()
    };

    writeData(USERS_FILE, users);

    // 初始化好友列表
    const friends = readData(FRIENDS_FILE);
    friends[userId] = [];
    writeData(FRIENDS_FILE, friends);

    // 初始化好友申请列表
    const requests = readData(FRIEND_REQUESTS_FILE);
    requests[userId] = [];
    writeData(FRIEND_REQUESTS_FILE, requests);

    // 通知所有在线用户有新用户加入
    const message = {
      id: uuidv4(),
      type: 'system',
      content: `欢迎 ${nickname || username} 加入群聊`,
      timestamp: Date.now()
    };

    const groupMessages = readData(GROUP_MESSAGES_FILE);
    if (!groupMessages.messages) {
      groupMessages.messages = [];
    }
    groupMessages.messages.push(message);
    writeData(GROUP_MESSAGES_FILE, groupMessages);

    // 广播给所有在线用户
    io.emit('group_message', message);

    res.json({ success: true, message: '注册成功' });
  });

  // 用户登录
  app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;

    const users = readData(USERS_FILE);
    const user = users[username];

    if (!user) {
      return res.json({ success: false, message: '用户不存在' });
    }

    const isValid = await bcrypt.compare(password, user.password);

    if (!isValid) {
      return res.json({ success: false, message: '密码错误' });
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        avatar: user.avatar,
        likeCount: user.likes ? user.likes.length : 0,
        godFrame: user.godFrame || ''
      }
    });
  });
}

module.exports = {
  registerAuthRoutes
};
