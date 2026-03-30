/**
 * 自动接受发给机器人的 pending 好友请求
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data');
const FRIEND_REQUESTS_FILE = path.join(DATA_DIR, 'friend_requests.json');
const FRIENDS_FILE = path.join(DATA_DIR, 'friends.json');

// 机器人 ID 列表
const BOT_IDS = [
  'zhipu_ai_bot',      // ChatGLM
  'spark_ai_bot',      // 讯飞星火
  'quen_ai_bot',       // Quen
  'image_ai_bot'       // AI画图
];

function readData(filePath) {
  try {
    const data = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return {};
  }
}

function writeData(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function acceptPendingBotRequests() {
  console.log('=== 自动接受机器人好友请求 ===\n');
  
  const requests = readData(FRIEND_REQUESTS_FILE);
  const friends = readData(FRIENDS_FILE);
  
  let acceptedCount = 0;
  
  for (const botId of BOT_IDS) {
    const botRequests = requests[botId] || [];
    const pendingRequests = botRequests.filter(r => r.status === 'pending');
    
    if (pendingRequests.length === 0) {
      console.log(`[${botId}] 没有 pending 的好友请求`);
      continue;
    }
    
    console.log(`[${botId}] 发现 ${pendingRequests.length} 个 pending 请求，正在处理...`);
    
    for (const request of pendingRequests) {
      const userId = request.from;
      
      // 1. 更新请求状态为 accepted
      request.status = 'accepted';
      
      // 2. 添加双向好友关系
      if (!friends[userId]) {
        friends[userId] = [];
      }
      if (!friends[botId]) {
        friends[botId] = [];
      }
      
      if (!friends[userId].includes(botId)) {
        friends[userId].push(botId);
      }
      if (!friends[botId].includes(userId)) {
        friends[botId].push(userId);
      }
      
      console.log(`  ✓ 接受用户 ${request.fromUser?.nickname || userId} 的好友请求`);
      acceptedCount++;
    }
  }
  
  // 保存修改
  writeData(FRIEND_REQUESTS_FILE, requests);
  writeData(FRIENDS_FILE, friends);
  
  console.log(`\n=== 完成！共接受 ${acceptedCount} 个好友请求 ===`);
}

acceptPendingBotRequests();
