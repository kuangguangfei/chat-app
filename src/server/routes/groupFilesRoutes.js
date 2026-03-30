const { v4: uuidv4 } = require('uuid');

function registerGroupFilesRoutes(app, deps) {
  const { upload, readData, writeData, USERS_FILE, GROUP_FILES_FILE } = deps;

  app.get('/api/group-files/:groupId', (req, res) => {
    const { groupId } = req.params;
    const data = readData(GROUP_FILES_FILE);
    const files = (data[groupId] || []).slice().sort((a, b) => b.uploadedAt - a.uploadedAt);
    res.json({ success: true, files });
  });

  app.post('/api/group-files/:groupId/upload', upload.single('file'), (req, res) => {
    const { groupId } = req.params;
    const { userId } = req.body;
    if (!req.file || !userId) return res.json({ success: false, message: '上传失败' });
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) return res.json({ success: false, message: '用户不存在' });
    // 修复中文文件名乱码
    const decodedName = req.file.decodedName || Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    
    const fileRecord = {
      id: uuidv4(),
      groupId,
      fileName: decodedName,
      fileSize: req.file.size,
      fileUrl: `/uploads/${req.file.filename}`,
      uploaderId: userId,
      uploaderName: user.nickname || user.username,
      uploaderAvatar: user.avatar || null,
      uploadedAt: Date.now()
    };
    const data = readData(GROUP_FILES_FILE);
    if (!data[groupId]) data[groupId] = [];
    data[groupId].unshift(fileRecord);
    if (data[groupId].length > 200) data[groupId] = data[groupId].slice(0, 200);
    writeData(GROUP_FILES_FILE, data);
    res.json({ success: true, file: fileRecord });
  });

  app.delete('/api/group-files/:groupId/:fileId', (req, res) => {
    const { groupId, fileId } = req.params;
    const { userId } = req.body;
    const data = readData(GROUP_FILES_FILE);
    if (!data[groupId]) return res.json({ success: false, message: '文件不存在' });
    const idx = data[groupId].findIndex((f) => f.id === fileId);
    if (idx === -1) return res.json({ success: false, message: '文件不存在' });
    if (data[groupId][idx].uploaderId !== userId) return res.json({ success: false, message: '无权限删除' });
    data[groupId].splice(idx, 1);
    writeData(GROUP_FILES_FILE, data);
    res.json({ success: true });
  });
}

module.exports = { registerGroupFilesRoutes };
