function registerUserReadRoutes(app, deps) {
  const { readData, USERS_FILE, onlineUsers, getUserEquippedFrame, getUserEquippedTheme } = deps;

  // 搜索用户
  app.get('/api/search', (req, res) => {
    const { keyword } = req.query;

    if (!keyword) {
      return res.json({ success: false, message: '搜索关键词不能为空' });
    }

    const users = readData(USERS_FILE);
    const results = [];

    Object.values(users).forEach((user) => {
      if (user.username.includes(keyword) || (user.nickname && user.nickname.includes(keyword))) {
        results.push({
          id: user.id,
          username: user.username,
          nickname: user.nickname,
          avatar: user.avatar || null,
          likeCount: (user.likes || []).length,
          isBot: user.isBot || false,
          // 优先从商城系统获取头像框
          godFrame: getUserEquippedFrame ? getUserEquippedFrame(user.id) : ((user.godSettings && user.godSettings.frame) || ''),
          // 优先从商城系统获取主题
          godTheme: getUserEquippedTheme ? getUserEquippedTheme(user.id) : ((user.godSettings && user.godSettings.bg) || '')
        });
      }
    });

    res.json({ success: true, users: results });
  });

  // 获取所有用户（用于群聊）
  app.get('/api/users', (req, res) => {
    const users = readData(USERS_FILE);
    const results = Object.values(users).map((user) => ({
      id: user.id,
      username: user.username,
      nickname: user.nickname,
      avatar: user.avatar,
      online: user.isBot ? true : onlineUsers.has(user.id),
      likeCount: (user.likes || []).length,
      // 优先从商城系统获取头像框
      godFrame: getUserEquippedFrame ? getUserEquippedFrame(user.id) : ((user.godSettings && user.godSettings.frame) || ''),
      // 优先从商城系统获取主题
      godTheme: getUserEquippedTheme ? getUserEquippedTheme(user.id) : ((user.godSettings && user.godSettings.bg) || '')
    }));

    res.json({ success: true, users: results });
  });

  // 获取用户资料（含点赞数、勋章、是否已赞）
  app.get('/api/profile/:userId', (req, res) => {
    const { userId } = req.params;
    const { viewerId } = req.query;
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false, message: '用户不存在' });
    const likes = user.likes || [];
    const likeCount = likes.length;
    const likedByViewer = viewerId ? likes.includes(viewerId) : false;
    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        avatar: user.avatar,
        signature: user.signature || '',
        gender: user.gender || '',
        birthday: user.birthday || '',
        createdAt: user.createdAt,
        likeCount,
        likedByViewer,
        banner: user.banner || '',
        godFrame: user.godFrame || ''
      }
    });
  });
}

module.exports = {
  registerUserReadRoutes
};
