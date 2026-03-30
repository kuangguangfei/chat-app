const fs = require('fs');

// 加载 .env 文件（如果存在）
function loadEnvFile() {
  try {
    const envPath = require('path').join(__dirname, '.env');
    console.log('[ENV] 查找文件:', envPath);
    if (fs.existsSync(envPath)) {
      const envContent = fs.readFileSync(envPath, 'utf8');
      console.log('[ENV] 文件内容长度:', envContent.length);
      envContent.split(/\r?\n/).forEach(line => {
        const match = line.match(/^([^=]+)=(.*)$/);
        if (match && !process.env[match[1]]) {
          const key = match[1];
          const value = match[2].replace(/^["']|["']$/g, '').replace(/\r$/, '');
          process.env[key] = value;
          console.log(`[ENV] 设置: ${key}=${value.substring(0, 15)}...`);
        }
      });
      console.log('✅ 已加载 .env 配置文件');
    } else {
      console.log('⚠️  .env 文件不存在');
    }
  } catch (e) {
    console.log('⚠️  加载 .env 失败:', e.message);
  }
}
loadEnvFile();

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const { registerAuthRoutes } = require('./src/server/routes/authRoutes');
const { registerFriendReadRoutes } = require('./src/server/routes/friendReadRoutes');
const { registerMessageReadRoutes } = require('./src/server/routes/messageReadRoutes');
const { registerMessageWriteRoutes } = require('./src/server/routes/messageWriteRoutes');
const { registerUploadFavoritesReactionsRoutes } = require('./src/server/routes/uploadFavoritesReactionsRoutes');
const { registerFriendGroupRoutes } = require('./src/server/routes/friendGroupRoutes');
const { registerGroupFilesRoutes } = require('./src/server/routes/groupFilesRoutes');
const { registerVoteRoutes } = require('./src/server/routes/voteRoutes');
const { registerProfileRoutes } = require('./src/server/routes/profileRoutes');
const { registerCustomGroupsRoutes } = require('./src/server/routes/customGroupsRoutes');
const { registerMomentsRoutes } = require('./src/server/routes/momentsRoutes');
const { registerUserReadRoutes } = require('./src/server/routes/userReadRoutes');
const { registerSocketServer } = require('./src/server/socket/registerSocket');
const { registerFriendWriteRoutes } = require('./src/server/routes/friendWriteRoutes');
const { registerStaticPagesRoutes } = require('./src/server/routes/staticPagesRoutes');
const registerCoinsRoutes = require('./src/server/routes/coinsRoutes');
const registerRedPacketRoutes = require('./src/server/routes/redPacketRoutes');
const registerShopRoutes = require('./src/server/routes/shopRoutes');
const {
  UPLOADS_DIR,
  USERS_FILE,
  FRIENDS_FILE,
  MESSAGES_FILE,
  OFFLINE_MESSAGES_FILE,
  OFFLINE_GROUP_MESSAGES_FILE,
  GROUP_MESSAGES_FILE,
  FRIEND_REQUESTS_FILE,
  FRIEND_REMARKS_FILE,
  MOMENTS_FILE,
  FAVORITES_FILE,
  MSG_REACTIONS_FILE,
  CUSTOM_GROUPS_FILE,
  GROUP_FILES_FILE,
  FRIEND_GROUPS_FILE,
  VOTES_FILE,
  USER_COINS_FILE,
  RED_PACKETS_FILE,
  PRODUCTS_FILE,
  USER_INVENTORY_FILE,
  TRANSACTIONS_FILE,
  DAILY_QUIZ_FILE,
  ensureDirs,
  initDataFiles,
  readData,
  writeData
} = require('./src/server/repositories/storage');

const app = express();
const server = http.createServer(app);

// 配置 CORS - 允许所有来源
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["*"],
    credentials: false
  }
});

const PORT = process.env.PORT || 3000;

// 全局 CORS 中间件
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Credentials', 'false');
  
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});
ensureDirs();
initDataFiles();

// 构建发送者信息（供所有消息类型复用）
function buildFromUser(user) {
  if (!user) return null;
  
  // 从商城系统获取用户已装备的头像框和主题
  let godFrame = '';
  let godTheme = '';
  try {
    const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
    const inventory = inventoryData.user_inventory[user.id];
    if (inventory) {
      godFrame = inventory.active_frame || '';
      godTheme = inventory.active_theme || '';
    }
  } catch (e) {
    // 读取失败时回退到旧数据
    godFrame = (user.godSettings && user.godSettings.frame) || '';
    godTheme = (user.godSettings && user.godSettings.bg) || '';
  }
  
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    avatar: user.avatar,
    likeCount: (user.likes || []).length,
    godFrame: godFrame,
    godTheme: godTheme
  };
}

// 获取用户已装备的头像框（优先从商城系统读取，供路由复用）
function getUserEquippedFrame(userId) {
  try {
    const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
    const inventory = inventoryData.user_inventory[userId];
    if (inventory && inventory.active_frame) {
      return inventory.active_frame;
    }
  } catch (e) {}
  return '';
}

// 获取用户已装备的主题（优先从商城系统读取，供路由复用）
function getUserEquippedTheme(userId) {
  try {
    const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
    const inventory = inventoryData.user_inventory[userId];
    if (inventory && inventory.active_theme) {
      return inventory.active_theme;
    }
  } catch (e) {}
  return '';
}

// 文件上传配置
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    // 修复中文文件名乱码：将 latin1 编码的原始名转换为 utf8
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const uniqueName = `${Date.now()}-${uuidv4()}${path.extname(originalName)}`;
    // 保存原始文件名（解码后的）到 file 对象，供后续使用
    file.decodedName = originalName;
    cb(null, uniqueName);
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB限制
});

// 中间件（限制 JSON 体积，减轻畸形/超大请求压力）
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOADS_DIR));

registerStaticPagesRoutes(app, { publicDir: path.join(__dirname, 'public') });

// 在线用户映射: userId -> socketId
const onlineUsers = new Map();
// socket映射: socketId -> userId
const socketToUser = new Map();

// ==================== API路由 ====================

registerAuthRoutes(app, {
  io,
  readData,
  writeData,
  USERS_FILE,
  FRIENDS_FILE,
  FRIEND_REQUESTS_FILE,
  GROUP_MESSAGES_FILE
});
registerUserReadRoutes(app, {
  readData,
  USERS_FILE,
  USER_INVENTORY_FILE,
  onlineUsers,
  getUserEquippedFrame,
  getUserEquippedTheme
});
registerFriendReadRoutes(app, {
  readData,
  FRIENDS_FILE,
  USERS_FILE,
  USER_INVENTORY_FILE,
  MESSAGES_FILE,
  RED_PACKETS_FILE,
  FRIEND_REQUESTS_FILE,
  FRIEND_REMARKS_FILE,
  onlineUsers,
  getUserEquippedFrame,
  getUserEquippedTheme
});
registerMessageReadRoutes(app, {
  readData,
  USERS_FILE,
  USER_INVENTORY_FILE,
  MESSAGES_FILE,
  GROUP_MESSAGES_FILE,
  CUSTOM_GROUPS_FILE,
  buildFromUser
});
registerMessageWriteRoutes(app, {
  io,
  onlineUsers,
  readData,
  writeData,
  USERS_FILE,
  MESSAGES_FILE,
  GROUP_MESSAGES_FILE,
  CUSTOM_GROUPS_FILE,
  RED_PACKETS_FILE
});
registerUploadFavoritesReactionsRoutes(app, {
  upload,
  readData,
  writeData,
  FAVORITES_FILE,
  MSG_REACTIONS_FILE
});
registerFriendGroupRoutes(app, {
  readData,
  writeData,
  FRIEND_GROUPS_FILE
});
registerGroupFilesRoutes(app, {
  upload,
  readData,
  writeData,
  USERS_FILE,
  GROUP_FILES_FILE
});
registerVoteRoutes(app, {
  io,
  onlineUsers,
  readData,
  writeData,
  USERS_FILE,
  VOTES_FILE,
  GROUP_MESSAGES_FILE,
  CUSTOM_GROUPS_FILE
});
registerProfileRoutes(app, {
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
});
registerCustomGroupsRoutes(app, {
  io,
  onlineUsers,
  readData,
  writeData,
  USERS_FILE,
  CUSTOM_GROUPS_FILE,
  USER_INVENTORY_FILE,
  getUserEquippedFrame,
  getUserEquippedTheme
});
registerMomentsRoutes(app, {
  upload,
  io,
  onlineUsers,
  readData,
  writeData,
  USERS_FILE,
  MOMENTS_FILE,
  FRIENDS_FILE
});
registerFriendWriteRoutes(app, {
  io,
  onlineUsers,
  readData,
  writeData,
  USERS_FILE,
  FRIENDS_FILE,
  FRIEND_REQUESTS_FILE
});
registerCoinsRoutes(app, {
  readData,
  writeData,
  USERS_FILE,
  USER_COINS_FILE
});
registerRedPacketRoutes(app, {
  io,
  onlineUsers,
  readData,
  writeData,
  USERS_FILE,
  USER_COINS_FILE,
  RED_PACKETS_FILE,
  CUSTOM_GROUPS_FILE
});
registerShopRoutes(app, {
  readData,
  writeData,
  PRODUCTS_FILE,
  USER_INVENTORY_FILE,
  TRANSACTIONS_FILE,
  USER_COINS_FILE
});

registerSocketServer(io, {
  onlineUsers,
  socketToUser,
  readData,
  writeData,
  buildFromUser,
  USERS_FILE,
  FRIENDS_FILE,
  MESSAGES_FILE,
  OFFLINE_MESSAGES_FILE,
  OFFLINE_GROUP_MESSAGES_FILE,
  GROUP_MESSAGES_FILE,
  FRIEND_REQUESTS_FILE,
  CUSTOM_GROUPS_FILE,
  USER_INVENTORY_FILE,
  DAILY_QUIZ_FILE
});

const { startMinimaxProactiveScheduler } = require('./src/server/services/minimaxProactiveScheduler');
startMinimaxProactiveScheduler(io, {
  io,
  readData,
  writeData,
  USERS_FILE,
  FRIENDS_FILE,
  MESSAGES_FILE,
  OFFLINE_MESSAGES_FILE,
  onlineUsers
});

// 未匹配的 /api/* 返回 JSON 404（避免纯文本 Cannot GET）
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ success: false, message: '接口不存在' });
  }
  next();
});

// 集中处理同步路由抛错、body-parser JSON 解析失败等（须为最后一个 use，且为 4 参数形式）
app.use((err, req, res, _next) => {
  console.error('[HTTP]', req.method, req.originalUrl || req.url, err.message);
  if (res.headersSent) {
    return _next(err);
  }
  if (err.type === 'entity.parse.failed' || err.name === 'SyntaxError') {
    return res.status(400).json({ success: false, message: '请求体不是合法 JSON' });
  }
  const status = Number(err.status || err.statusCode);
  const code = status >= 400 && status < 600 ? status : 500;
  res.status(code).json({
    success: false,
    message: code === 500 ? '服务器内部错误' : (err.message || '请求失败')
  });
});

// 启动服务器
server.listen(PORT, '0.0.0.0', () => {
  console.log(`=================================`);
  console.log(`内网聊天服务器已启动`);
  console.log(`访问地址: http://localhost:${PORT}`);
  console.log(`局域网访问: http://<本机IP>:${PORT}`);
  console.log(`=================================`);
});
