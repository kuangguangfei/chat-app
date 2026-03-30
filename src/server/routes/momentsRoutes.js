const { v4: uuidv4 } = require('uuid');

function registerMomentsRoutes(app, deps) {
  const { upload, io, onlineUsers, readData, writeData, USERS_FILE, MOMENTS_FILE, FRIENDS_FILE } = deps;

  // 必须在 GET /api/moments/:userId 之前注册，避免 user 被当成 userId
  app.get('/api/moments/user/:targetId', (req, res) => {
    const { targetId } = req.params;
    const { viewerId } = req.query;
    const moments = readData(MOMENTS_FILE);
    const friends = readData(FRIENDS_FILE);

    const friendList = friends[viewerId] || [];
    const canView = targetId === viewerId || friendList.includes(targetId);
    if (!canView) return res.json({ success: true, moments: [] });

    const now = Date.now();
    const list = (moments.list || []).filter((m) => {
      if (m.userId !== targetId) return false;
      if (m.visibleDays && m.visibleDays > 0) {
        if (now > m.createdAt + m.visibleDays * 86400000) return false;
      }
      return true;
    });
    res.json({ success: true, moments: list });
  });

  app.post('/api/moments', upload.array('images', 9), (req, res) => {
    const { userId, content, visibleDays } = req.body;
    if (!userId) return res.json({ success: false, message: '参数错误' });
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false, message: '用户不存在' });
    const moments = readData(MOMENTS_FILE);
    if (!moments.list) moments.list = [];
    const images = req.files ? req.files.map((f) => `/uploads/${f.filename}`) : [];
    const moment = {
      id: uuidv4(),
      userId,
      userInfo: { id: user.id, username: user.username, nickname: user.nickname, avatar: user.avatar },
      content: (content || '').trim(),
      images,
      visibleDays: visibleDays ? parseInt(visibleDays, 10) : 0,
      createdAt: Date.now(),
      likes: [],
      comments: []
    };
    moments.list.unshift(moment);
    writeData(MOMENTS_FILE, moments);
    const friends = readData(FRIENDS_FILE);
    const friendList = friends[userId] || [];
    friendList.forEach((friendId) => {
      const friendSocketId = onlineUsers.get(friendId);
      if (friendSocketId) io.to(friendSocketId).emit('new_moment', { userId, nickname: user.nickname });
    });
    res.json({ success: true, message: '动态发布成功', moment });
  });

  app.get('/api/moments/:userId', (req, res) => {
    const { userId } = req.params;
    const friends = readData(FRIENDS_FILE);
    const moments = readData(MOMENTS_FILE);
    const friendList = friends[userId] || [];
    const allowedUsers = [userId, ...friendList];
    const now = Date.now();
    const list = (moments.list || []).filter((m) => {
      if (!allowedUsers.includes(m.userId)) return false;
      if (m.visibleDays && m.visibleDays > 0) {
        if (now > m.createdAt + m.visibleDays * 86400000) return false;
      }
      return true;
    });
    res.json({ success: true, moments: list });
  });

  app.post('/api/moments/like', (req, res) => {
    const { userId, momentId } = req.body;
    const moments = readData(MOMENTS_FILE);
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    const moment = (moments.list || []).find((m) => m.id === momentId);
    if (!moment) return res.json({ success: false, message: '动态不存在' });
    if (!moment.likes) moment.likes = [];
    const idx = moment.likes.findIndex((l) => l.userId === userId);
    if (idx > -1) {
      moment.likes.splice(idx, 1);
    } else {
      moment.likes.push({
        userId,
        nickname: user ? user.nickname : '用户',
        avatar: user ? user.avatar : null
      });
    }
    writeData(MOMENTS_FILE, moments);
    res.json({ success: true, likes: moment.likes });
  });

  app.post('/api/moments/comment', (req, res) => {
    const { userId, momentId, content } = req.body;
    if (!content || !content.trim()) return res.json({ success: false, message: '评论不能为空' });
    const moments = readData(MOMENTS_FILE);
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    const moment = (moments.list || []).find((m) => m.id === momentId);
    if (!moment) return res.json({ success: false, message: '动态不存在' });
    if (!moment.comments) moment.comments = [];
    const comment = {
      id: uuidv4(),
      userId,
      nickname: user ? user.nickname : '用户',
      avatar: user ? user.avatar : null,
      content: content.trim(),
      createdAt: Date.now()
    };
    moment.comments.push(comment);
    writeData(MOMENTS_FILE, moments);
    res.json({ success: true, comment });
  });

  app.post('/api/moments/delete', (req, res) => {
    const { userId, momentId } = req.body;
    const moments = readData(MOMENTS_FILE);
    const idx = (moments.list || []).findIndex((m) => m.id === momentId && m.userId === userId);
    if (idx === -1) return res.json({ success: false, message: '动态不存在' });
    moments.list.splice(idx, 1);
    writeData(MOMENTS_FILE, moments);
    res.json({ success: true, message: '删除成功' });
  });
}

module.exports = { registerMomentsRoutes };
