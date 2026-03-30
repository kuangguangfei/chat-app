const bcrypt = require('bcryptjs');

function registerProfileRoutes(app, deps) {
  const {
    upload,
    io,
    onlineUsers,
    readData,
    writeData,
    USERS_FILE,
    FRIENDS_FILE,
    FRIEND_REQUESTS_FILE,
    FRIEND_REMARKS_FILE,
    FAVORITES_FILE,
    CUSTOM_GROUPS_FILE
  } = deps;

  app.post('/api/avatar', upload.single('avatar'), (req, res) => {
    if (!req.file) {
      return res.json({ success: false, message: '上传失败' });
    }

    const { userId } = req.body;
    const users = readData(USERS_FILE);

    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) {
      return res.json({ success: false, message: '用户不存在' });
    }

    user.avatar = `/uploads/${req.file.filename}`;
    writeData(USERS_FILE, users);

    res.json({
      success: true,
      avatarUrl: user.avatar,
      message: '头像更新成功'
    });
  });

  app.post('/api/upload-banner', upload.single('banner'), (req, res) => {
    if (!req.file) {
      return res.json({ success: false, message: '上传失败' });
    }

    const { userId } = req.body;
    const users = readData(USERS_FILE);

    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) {
      return res.json({ success: false, message: '用户不存在' });
    }

    user.banner = `/uploads/${req.file.filename}`;
    writeData(USERS_FILE, users);

    res.json({
      success: true,
      bannerUrl: user.banner,
      message: '背景图更新成功'
    });
  });

  app.post('/api/god/settings', (req, res) => {
    const { userId, frame, bg, entrance } = req.body;
    if (!userId) return res.json({ success: false, message: '参数错误' });
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false, message: '用户不存在' });
    if ((user.likes || []).length < 90) return res.json({ success: false, message: '仅顶级用户可设置' });
    user.godSettings = { frame: frame || '', bg: bg || '', entrance: entrance || '' };
    writeData(USERS_FILE, users);
    res.json({ success: true });
  });

  app.post('/api/profile/update', (req, res) => {
    const { userId, nickname, signature, gender, birthday } = req.body;
    if (!userId) return res.json({ success: false, message: '参数错误' });
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false, message: '用户不存在' });
    if (nickname && nickname.trim()) user.nickname = nickname.trim();
    user.signature = (signature || '').trim();
    user.gender = gender || '';
    user.birthday = birthday || '';
    writeData(USERS_FILE, users);
    io.emit('user_profile_updated', {
      userId: user.id,
      nickname: user.nickname,
      signature: user.signature,
      avatar: user.avatar
    });
    res.json({
      success: true,
      message: '资料更新成功',
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        avatar: user.avatar,
        signature: user.signature,
        gender: user.gender,
        birthday: user.birthday
      }
    });
  });

  app.post('/api/profile/change-password', async (req, res) => {
    const { userId, oldPassword, newPassword } = req.body;
    if (!userId || !oldPassword || !newPassword)
      return res.json({ success: false, message: '参数不完整' });
    if (newPassword.length < 6) return res.json({ success: false, message: '新密码至少6位' });

    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false, message: '用户不存在' });

    const valid = await bcrypt.compare(oldPassword, user.password);
    if (!valid) return res.json({ success: false, message: '当前密码错误' });

    user.password = await bcrypt.hash(newPassword, 10);
    writeData(USERS_FILE, users);
    res.json({ success: true, message: '密码修改成功' });
  });

  // 注意：勿使用 /api/profile/xxx 子路径，会与 GET /api/profile/:userId 冲突（xxx 会被当成 userId）
  app.get('/api/minimax-proactive-settings', (req, res) => {
    const userId = req.query.userId;
    if (!userId) return res.json({ success: false, message: '参数错误' });
    const users = readData(USERS_FILE);
    const uid = String(userId).trim();
    const user = Object.values(users).find((u) => u && String(u.id) === uid);
    if (!user) return res.json({ success: false, message: '用户不存在' });
    const d = user.minimaxProactive || {};
    res.json({
      success: true,
      settings: {
        enabled: !!d.enabled,
        startHour: d.startHour != null ? d.startHour : 20,
        endHour: d.endHour != null ? d.endHour : 22
      }
    });
  });

  app.post('/api/minimax-proactive-settings', (req, res) => {
    const { userId, enabled, startHour, endHour } = req.body;
    if (!userId) return res.json({ success: false, message: '参数错误' });
    const sh = parseInt(startHour, 10);
    const eh = parseInt(endHour, 10);
    if (Number.isNaN(sh) || Number.isNaN(eh) || sh < 0 || sh > 23 || eh < 0 || eh > 23) {
      return res.json({ success: false, message: '时段应为 0～23 点（整数）' });
    }
    if (sh === eh) return res.json({ success: false, message: '开始与结束不能相同' });
    if (sh > eh) {
      return res.json({
        success: false,
        message: '当前仅支持同一天内时段，例如 20～22 表示 20:00～22:00（北京时间）'
      });
    }
    const users = readData(USERS_FILE);
    const uid = String(userId).trim();
    const user = Object.values(users).find((u) => u && String(u.id) === uid);
    if (!user) return res.json({ success: false, message: '用户不存在' });
    user.minimaxProactive = { enabled: !!enabled, startHour: sh, endHour: eh };
    if (!user.minimaxProactive.enabled) delete user.minimaxProactiveSentYmd;
    writeData(USERS_FILE, users);
    res.json({ success: true, settings: user.minimaxProactive });
  });

  app.post('/api/profile/like', (req, res) => {
    const { fromId, toId } = req.body;
    if (!fromId || !toId || fromId === toId) return res.json({ success: false, message: '参数错误' });
    const users = readData(USERS_FILE);
    const target = Object.values(users).find((u) => u.id === toId);
    if (!target) return res.json({ success: false, message: '用户不存在' });
    if (!target.likes) target.likes = [];
    const idx = target.likes.indexOf(fromId);
    let liked;
    if (idx > -1) {
      target.likes.splice(idx, 1);
      liked = false;
    } else {
      target.likes.push(fromId);
      liked = true;
    }
    writeData(USERS_FILE, users);
    const toSocket = onlineUsers.get(toId);
    if (toSocket && liked) {
      const fromUser = Object.values(users).find((u) => u.id === fromId);
      io.to(toSocket).emit('received_like', {
        fromNickname: fromUser ? fromUser.nickname || fromUser.username : '有人',
        likeCount: target.likes.length
      });
    }
    res.json({ success: true, liked, likeCount: target.likes.length });
  });

  app.post('/api/account/delete', async (req, res) => {
    const { userId, password } = req.body;
    if (!userId || !password) return res.json({ success: false, message: '参数错误' });

    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false, message: '用户不存在' });

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.json({ success: false, message: '密码错误，注销失败' });

    const username = user.username;

    delete users[username];
    writeData(USERS_FILE, users);

    const friends = readData(FRIENDS_FILE);
    const myFriends = friends[userId] || [];
    myFriends.forEach((fid) => {
      if (friends[fid]) {
        friends[fid] = friends[fid].filter((id) => id !== userId);
      }
    });
    delete friends[userId];
    writeData(FRIENDS_FILE, friends);

    const requests = readData(FRIEND_REQUESTS_FILE);
    delete requests[userId];
    Object.keys(requests).forEach((uid) => {
      if (Array.isArray(requests[uid])) {
        requests[uid] = requests[uid].filter((r) => r.from !== userId && r.to !== userId);
      }
    });
    writeData(FRIEND_REQUESTS_FILE, requests);

    const remarks = readData(FRIEND_REMARKS_FILE);
    delete remarks[userId];
    Object.keys(remarks).forEach((uid) => {
      if (remarks[uid]) delete remarks[uid][userId];
    });
    writeData(FRIEND_REMARKS_FILE, remarks);

    const favorites = readData(FAVORITES_FILE);
    delete favorites[userId];
    writeData(FAVORITES_FILE, favorites);

    const groups = readData(CUSTOM_GROUPS_FILE);
    if (groups.list) {
      groups.list = groups.list
        .map((g) => {
          if (g.ownerId === userId) return null;
          g.members = (g.members || []).filter((id) => id !== userId);
          if (g.admins) g.admins = g.admins.filter((id) => id !== userId);
          return g;
        })
        .filter(Boolean);
    }
    writeData(CUSTOM_GROUPS_FILE, groups);

    const socketId = onlineUsers.get(userId);
    if (socketId) {
      io.to(socketId).emit('account_deleted');
      onlineUsers.delete(userId);
    }

    res.json({ success: true, message: '账号已注销' });
  });

  app.post('/api/friends/remark', (req, res) => {
    const { userId, friendId, remark } = req.body;
    if (!userId || !friendId) return res.json({ success: false, message: '参数错误' });
    const remarks = readData(FRIEND_REMARKS_FILE);
    if (!remarks[userId]) remarks[userId] = {};
    remarks[userId][friendId] = (remark || '').trim();
    writeData(FRIEND_REMARKS_FILE, remarks);
    res.json({ success: true, message: '备注设置成功' });
  });
}

module.exports = { registerProfileRoutes };
