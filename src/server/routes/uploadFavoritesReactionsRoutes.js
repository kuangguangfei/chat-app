function registerUploadFavoritesReactionsRoutes(app, deps) {
  const { upload, readData, writeData, FAVORITES_FILE, MSG_REACTIONS_FILE } = deps;

  // 文件上传（通用）
  app.post('/api/upload', upload.single('file'), (req, res) => {
    if (!req.file) {
      return res.json({ success: false, message: '上传失败' });
    }

    // 修复中文文件名乱码
    const decodedName = req.file.decodedName || Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    
    res.json({
      success: true,
      fileUrl: `/uploads/${req.file.filename}`,
      fileName: decodedName,
      fileSize: req.file.size
    });
  });

  // ==================== 消息收藏 ====================
  app.get('/api/favorites/:userId', (req, res) => {
    const data = readData(FAVORITES_FILE);
    res.json({ success: true, favorites: data[req.params.userId] || [] });
  });

  app.post('/api/favorites/add', (req, res) => {
    const { userId, message } = req.body;
    const data = readData(FAVORITES_FILE);
    if (!data[userId]) data[userId] = [];
    if (data[userId].find((f) => f.id === message.id)) return res.json({ success: false, message: '已收藏' });
    data[userId].unshift({ ...message, savedAt: Date.now() });
    if (data[userId].length > 200) data[userId] = data[userId].slice(0, 200);
    writeData(FAVORITES_FILE, data);
    res.json({ success: true });
  });

  app.delete('/api/favorites/:userId/:msgId', (req, res) => {
    const { userId, msgId } = req.params;
    const data = readData(FAVORITES_FILE);
    if (data[userId]) data[userId] = data[userId].filter((f) => f.id !== msgId);
    writeData(FAVORITES_FILE, data);
    res.json({ success: true });
  });

  // ==================== 表情回应 ====================
  app.post('/api/reactions/toggle', (req, res) => {
    const { userId, messageId, emoji } = req.body;
    const data = readData(MSG_REACTIONS_FILE);
    if (!data[messageId]) data[messageId] = {};
    if (!data[messageId][emoji]) data[messageId][emoji] = [];
    const idx = data[messageId][emoji].indexOf(userId);
    if (idx === -1) data[messageId][emoji].push(userId);
    else data[messageId][emoji].splice(idx, 1);
    if (data[messageId][emoji].length === 0) delete data[messageId][emoji];
    writeData(MSG_REACTIONS_FILE, data);
    res.json({ success: true, reactions: data[messageId] });
  });

  app.get('/api/reactions/:messageId', (req, res) => {
    const data = readData(MSG_REACTIONS_FILE);
    res.json({ success: true, reactions: data[req.params.messageId] || {} });
  });
}

module.exports = {
  registerUploadFavoritesReactionsRoutes
};
