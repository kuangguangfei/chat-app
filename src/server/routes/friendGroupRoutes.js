const { v4: uuidv4 } = require('uuid');

function registerFriendGroupRoutes(app, deps) {
  const { readData, writeData, FRIEND_GROUPS_FILE } = deps;

  app.get('/api/friend-groups/:userId', (req, res) => {
    const { userId } = req.params;
    const data = readData(FRIEND_GROUPS_FILE);
    res.json({ success: true, groups: data[userId] || [] });
  });

  app.post('/api/friend-groups/:userId', (req, res) => {
    const { userId } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) return res.json({ success: false, message: '分组名不能为空' });
    const data = readData(FRIEND_GROUPS_FILE);
    if (!data[userId]) data[userId] = [];
    if (data[userId].find((g) => g.name === name.trim())) return res.json({ success: false, message: '分组名已存在' });
    const group = { id: uuidv4(), name: name.trim(), friendIds: [] };
    data[userId].push(group);
    writeData(FRIEND_GROUPS_FILE, data);
    res.json({ success: true, group });
  });

  app.put('/api/friend-groups/:userId/:groupId', (req, res) => {
    const { userId, groupId } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) return res.json({ success: false, message: '分组名不能为空' });
    const data = readData(FRIEND_GROUPS_FILE);
    const groups = data[userId] || [];
    const g = groups.find((x) => x.id === groupId);
    if (!g) return res.json({ success: false, message: '分组不存在' });
    if (groups.find((x) => x.name === name.trim() && x.id !== groupId)) return res.json({ success: false, message: '分组名已存在' });
    g.name = name.trim();
    writeData(FRIEND_GROUPS_FILE, data);
    res.json({ success: true });
  });

  app.delete('/api/friend-groups/:userId/:groupId', (req, res) => {
    const { userId, groupId } = req.params;
    const data = readData(FRIEND_GROUPS_FILE);
    if (!data[userId]) return res.json({ success: false });
    data[userId] = data[userId].filter((g) => g.id !== groupId);
    writeData(FRIEND_GROUPS_FILE, data);
    res.json({ success: true });
  });

  app.post('/api/friend-groups/:userId/move', (req, res) => {
    const { userId } = req.params;
    const { friendId, groupId } = req.body;
    const data = readData(FRIEND_GROUPS_FILE);
    if (!data[userId]) data[userId] = [];
    data[userId].forEach((g) => {
      g.friendIds = (g.friendIds || []).filter((id) => id !== friendId);
    });
    if (groupId) {
      const g = data[userId].find((x) => x.id === groupId);
      if (g) {
        if (!g.friendIds) g.friendIds = [];
        g.friendIds.push(friendId);
      }
    }
    writeData(FRIEND_GROUPS_FILE, data);
    res.json({ success: true });
  });
}

module.exports = { registerFriendGroupRoutes };
