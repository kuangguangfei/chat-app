const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../../../data');
const UPLOADS_DIR = path.join(__dirname, '../../../public', 'uploads');

const FILES = {
  USERS_FILE: path.join(DATA_DIR, 'users.json'),
  FRIENDS_FILE: path.join(DATA_DIR, 'friends.json'),
  MESSAGES_FILE: path.join(DATA_DIR, 'messages.json'),
  OFFLINE_MESSAGES_FILE: path.join(DATA_DIR, 'offline_messages.json'),
  OFFLINE_GROUP_MESSAGES_FILE: path.join(DATA_DIR, 'offline_group_messages.json'),
  GROUP_MESSAGES_FILE: path.join(DATA_DIR, 'group_messages.json'),
  FRIEND_REQUESTS_FILE: path.join(DATA_DIR, 'friend_requests.json'),
  FRIEND_REMARKS_FILE: path.join(DATA_DIR, 'friend_remarks.json'),
  MOMENTS_FILE: path.join(DATA_DIR, 'moments.json'),
  FAVORITES_FILE: path.join(DATA_DIR, 'favorites.json'),
  MSG_REACTIONS_FILE: path.join(DATA_DIR, 'msg_reactions.json'),
  CUSTOM_GROUPS_FILE: path.join(DATA_DIR, 'custom_groups.json'),
  GROUP_FILES_FILE: path.join(DATA_DIR, 'group_files.json'),
  FRIEND_GROUPS_FILE: path.join(DATA_DIR, 'friend_groups.json'),
  VOTES_FILE: path.join(DATA_DIR, 'votes.json'),
  USER_COINS_FILE: path.join(DATA_DIR, 'user_coins.json'),
  RED_PACKETS_FILE: path.join(DATA_DIR, 'red_packets.json'),
  PRODUCTS_FILE: path.join(DATA_DIR, 'products.json'),
  USER_INVENTORY_FILE: path.join(DATA_DIR, 'user_inventory.json'),
  TRANSACTIONS_FILE: path.join(DATA_DIR, 'transactions.json'),
  DAILY_QUIZ_FILE: path.join(DATA_DIR, 'daily_quiz.json')
};

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function initDataFiles() {
  const files = [
    FILES.USERS_FILE,
    FILES.FRIENDS_FILE,
    FILES.MESSAGES_FILE,
    FILES.OFFLINE_MESSAGES_FILE,
    FILES.OFFLINE_GROUP_MESSAGES_FILE,
    FILES.GROUP_MESSAGES_FILE,
    FILES.FRIEND_REQUESTS_FILE,
    FILES.FRIEND_REMARKS_FILE,
    FILES.MOMENTS_FILE,
    FILES.CUSTOM_GROUPS_FILE,
    FILES.GROUP_FILES_FILE,
    FILES.FRIEND_GROUPS_FILE,
    FILES.FAVORITES_FILE,
    FILES.MSG_REACTIONS_FILE,
    FILES.VOTES_FILE,
    FILES.USER_COINS_FILE,
    FILES.RED_PACKETS_FILE,
    FILES.PRODUCTS_FILE,
    FILES.USER_INVENTORY_FILE,
    FILES.TRANSACTIONS_FILE,
    FILES.DAILY_QUIZ_FILE
  ];

  files.forEach((file) => {
    if (!fs.existsSync(file)) {
      try {
        if (file === FILES.USER_COINS_FILE) {
          fs.writeFileSync(file, JSON.stringify({ user_coins: {} }), 'utf8');
        } else if (file === FILES.RED_PACKETS_FILE) {
          fs.writeFileSync(file, JSON.stringify({ red_packets: {} }), 'utf8');
        } else if (file === FILES.PRODUCTS_FILE) {
          fs.writeFileSync(file, JSON.stringify({ products: [] }), 'utf8');
        } else if (file === FILES.USER_INVENTORY_FILE) {
          fs.writeFileSync(file, JSON.stringify({ user_inventory: {} }), 'utf8');
        } else if (file === FILES.TRANSACTIONS_FILE) {
          fs.writeFileSync(file, JSON.stringify({ transactions: [] }), 'utf8');
        } else if (file === FILES.DAILY_QUIZ_FILE) {
          fs.writeFileSync(file, JSON.stringify({ version: 1, users: {} }), 'utf8');
        } else {
          fs.writeFileSync(file, JSON.stringify({}), 'utf8');
        }
      } catch (err) {
        console.error('[initDataFiles] 创建失败:', file, err.message);
      }
    }
  });
}

function readData(filePath) {
  try {
    const data = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return {};
    }
    if (err instanceof SyntaxError) {
      console.error('[readData] JSON 解析失败（文件可能损坏）:', filePath, err.message);
      return {};
    }
    console.error('[readData] 读取失败:', filePath, err.message);
    return {};
  }
}

function writeData(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('[writeData] 写入失败:', filePath, err.message);
    throw err;
  }
}

module.exports = {
  DATA_DIR,
  UPLOADS_DIR,
  ...FILES,
  ensureDirs,
  initDataFiles,
  readData,
  writeData
};
