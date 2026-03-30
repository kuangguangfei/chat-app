/**
 * Quen AI 机器人服务 - 讯飞 MaaS WebSocket API
 * 
 * API: wss://maas-api.cn-huabei-1.xf-yun.com/v1.1/chat
 * 鉴权: APPID + APIKey + APISecret (HMAC-SHA256)
 */

const WebSocket = require('ws');
const crypto = require('crypto');
const { sendThinkingMessage, removeThinkingMessage, wrapAIResponse } = require('./botThinkingHelper');
const { REPLY_FORMAT_SYSTEM_APPEND, extractUserVisibleReply } = require('./modelReplySanitizer');

const QUEN_APP_ID = (process.env.QUEN_APP_ID || '').trim();
const QUEN_API_KEY = (process.env.QUEN_API_KEY || '').trim();
const QUEN_API_SECRET = (process.env.QUEN_API_SECRET || '').trim();
const QUEN_MODEL = (process.env.QUEN_MODEL || 'xopqwen35v35b').trim();
const QUEN_API_HOST = 'maas-api.cn-huabei-1.xf-yun.com';
const QUEN_API_PATH = '/v1.1/chat';

console.log('[QuenBot] WebSocket 配置:', { 
  APP_ID: QUEN_APP_ID ? '已设置' : '未设置',
  API_KEY: QUEN_API_KEY ? '已设置' : '未设置',
  API_SECRET: QUEN_API_SECRET ? '已设置' : '未设置',
  MODEL: QUEN_MODEL
});

if (!QUEN_APP_ID || !QUEN_API_KEY || !QUEN_API_SECRET) {
  console.warn('[QuenBot] ⚠️ 警告: 配置不完整，需要 APP_ID, API_KEY, API_SECRET');
}

const BOT_USER_ID = 'quen_ai_bot';
const BOT_USERNAME = 'Quen';
const BOT_NICKNAME = '🤖 Quen';
const BOT_AVATAR = '/uploads/quen-avatar.svg';
const BOT_SIGNATURE = '我是 Quen AI 助手，基于讯飞 MaaS 平台！';

const conversationHistory = {};

function getConversationHistory(userId) {
  const history = conversationHistory[userId];
  if (!history) return [];
  return history;
}

function addToHistory(userId, role, content) {
  if (!conversationHistory[userId]) conversationHistory[userId] = [];
  conversationHistory[userId].push({ role, content, timestamp: Date.now() });
  while (conversationHistory[userId].length > 200) {
    conversationHistory[userId].shift();
  }
}

function isMentionBot(content) {
  if (!content) return false;
  const patterns = ['@Quen', '@quen', '@QUEN', '@🤖 Quen'];
  return patterns.some(p => content.includes(p));
}

// 生成 RFC1123 格式日期
function getRFC1123Date() {
  const now = new Date();
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  
  const day = days[now.getUTCDay()];
  const date = now.getUTCDate().toString().padStart(2, '0');
  const month = months[now.getUTCMonth()];
  const year = now.getUTCFullYear();
  const hours = now.getUTCHours().toString().padStart(2, '0');
  const minutes = now.getUTCMinutes().toString().padStart(2, '0');
  const seconds = now.getUTCSeconds().toString().padStart(2, '0');
  
  return `${day}, ${date} ${month} ${year} ${hours}:${minutes}:${seconds} GMT`;
}

// 构建鉴权 WebSocket URL (标准讯飞格式)
function createAuthUrl() {
  const host = QUEN_API_HOST;
  const date = getRFC1123Date();
  
  // 构建签名原文
  const signatureOrigin = `host: ${host}\ndate: ${date}\nGET ${QUEN_API_PATH} HTTP/1.1`;
  
  // HMAC-SHA256 签名
  const signature = crypto
    .createHmac('sha256', QUEN_API_SECRET)
    .update(signatureOrigin)
    .digest('base64');
  
  // 构建 authorization
  const authorizationOrigin = `api_key="${QUEN_API_KEY}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = Buffer.from(authorizationOrigin).toString('base64');
  
  // 构建查询参数
  const queryParams = new URLSearchParams({
    authorization: authorization,
    date: date,
    host: host
  });
  
  return `wss://${host}${QUEN_API_PATH}?${queryParams.toString()}`;
}

// WebSocket API 调用
// options: { systemPrompt?, timeoutMs?, maxTokens?, temperature? }
async function callQuenAPI(question, history = [], options = {}) {
  const {
    systemPrompt,
    timeoutMs = 30000,
    maxTokens = 4096,
    temperature = 0.5
  } = options || {};

  console.log('[QuenBot] WebSocket 调用:', question?.substring(0, 30));
  
  if (!QUEN_APP_ID || !QUEN_API_KEY || !QUEN_API_SECRET) {
    return '🤖 Quen API 配置不完整\n\n需要设置 QUEN_APP_ID, QUEN_API_KEY, QUEN_API_SECRET';
  }

  // 构建 WebSocket URL
  const wsUrl = createAuthUrl();
  console.log('[QuenBot] 连接 WebSocket...');

  // 构建请求体 (讯飞标准格式)
  const requestBody = {
    header: {
      app_id: QUEN_APP_ID
    },
    parameter: {
      chat: {
        domain: QUEN_MODEL,
        temperature,
        max_tokens: maxTokens
      }
    },
    payload: {
      message: {
        text: []
      }
    }
  };

  const textMessages = [];
  const baseSystem = systemPrompt
    ? `${String(systemPrompt).trim()}${REPLY_FORMAT_SYSTEM_APPEND}`
    : `你是一个有帮助的中文助手，回答准确、友好、简洁。${REPLY_FORMAT_SYSTEM_APPEND}`;
  textMessages.push({ role: 'system', content: baseSystem });
  if (history && history.length > 0) {
    history.forEach((h) => {
      textMessages.push({
        role: h.role === 'assistant' ? 'assistant' : 'user',
        content: h.content
      });
    });
  }
  textMessages.push({ role: 'user', content: question });
  requestBody.payload.message.text = textMessages;

  return new Promise((resolve, reject) => {
    try {
      const ws = new WebSocket(wsUrl);
      let fullResponse = '';
      let isDone = false;
      let timeout;

      timeout = setTimeout(() => {
        if (!isDone) {
          ws.terminate();
          reject(new Error('请求超时'));
        }
      }, timeoutMs);

      ws.on('open', () => {
        console.log('[QuenBot] WebSocket 已连接，发送请求...');
        ws.send(JSON.stringify(requestBody));
      });
      
      ws.on('message', (data) => {
        try {
          const response = JSON.parse(data.toString());
          console.log('[QuenBot] 收到消息:', JSON.stringify(response).substring(0, 200));
          
          // 检查错误
          if (response.header && response.header.code !== 0) {
            clearTimeout(timeout);
            ws.close();
            reject(new Error(response.header.message || 'API 错误'));
            return;
          }
          
          // 提取内容
          if (response.payload && response.payload.choices) {
            const text = response.payload.choices.text;
            if (text && text.length > 0) {
              fullResponse += text[0].content;
            }
            
            // 检查是否结束
            if (response.payload.choices.status === 2) {
              isDone = true;
              clearTimeout(timeout);
              ws.close();
              const out = (fullResponse || '').trim();
              resolve(out ? extractUserVisibleReply(out) : '无响应');
            }
          }
        } catch (e) {
          console.error('[QuenBot] 处理消息错误:', e.message);
        }
      });
      
      ws.on('error', (err) => {
        clearTimeout(timeout);
        console.error('[QuenBot] WebSocket 错误:', err.message);
        reject(new Error('连接失败: ' + err.message));
      });
      
      ws.on('close', () => {
        clearTimeout(timeout);
        console.log('[QuenBot] WebSocket 已关闭');
        if (!isDone) {
          const out = (fullResponse || '').trim();
          resolve(out ? extractUserVisibleReply(out) : '连接已关闭');
        }
      });
      
    } catch (err) {
      reject(new Error('WebSocket 初始化失败: ' + err.message));
    }
  });
}

function sendBotTypingStatus(chatType, targetId, isTyping, deps) {
  const { io, onlineUsers } = deps;
  const eventName = isTyping ? 'bot_typing' : 'bot_stop_typing';
  const data = { from: BOT_USER_ID, fromUser: { id: BOT_USER_ID, username: BOT_USERNAME, nickname: BOT_NICKNAME, avatar: BOT_AVATAR, isBot: true }, chatType };
  
  if (chatType === 'private') {
    const sid = onlineUsers.get(targetId);
    if (sid) io.to(sid).emit(eventName, { ...data, to: targetId });
  } else {
    io.emit(eventName, data);
  }
}

async function handleGroupMessage(messageData, deps) {
  const { content, type, from, groupId } = messageData;
  console.log('[QuenBot] 收到:', content?.substring(0, 30));
  
  if (type !== 'text') return false;
  
  const question = content?.trim();
  if (!question) {
    await sendBotReply(messageData, '你好！我是 Quen AI 助手，有什么可以帮你的吗？', deps);
    return true;
  }
  
  console.log('[QuenBot] 处理问题:', question.substring(0, 30));

  const chatType = groupId ? 'cg' : 'hall';
  sendBotTypingStatus(chatType, groupId, true, deps);
  // 发送思考中动画
  const actualChatId = groupId || 'hall';
  const actualChatType = groupId ? 'group' : 'hall';
  await sendThinkingMessage({
    botId: BOT_USER_ID,
    botName: BOT_NICKNAME,
    botAvatar: BOT_AVATAR,
    chatType: actualChatType,
    chatId: actualChatId
  }, deps);
  const history = getConversationHistory(from);

  try {
    const answer = await callQuenAPI(question, history);
    addToHistory(from, 'user', question);
    addToHistory(from, 'assistant', answer);
    sendBotTypingStatus(chatType, groupId, false, deps);
    await sendBotReply(messageData, answer, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    console.error('[QuenBot] 失败:', error.message);
    sendBotTypingStatus(chatType, groupId, false, deps);
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: actualChatType,
      chatId: actualChatId
    }, deps);
    await sendBotReply(messageData, '❌ ' + error.message.substring(0, 100), deps);
    return true;
  }
}

async function handlePrivateMessage(messageData, deps) {
  const { from, content, type } = messageData;
  if (type !== 'text') return false;
  
  sendBotTypingStatus('private', from, true, deps);
  // 发送思考中动画
  await sendThinkingMessage({
    botId: BOT_USER_ID,
    botName: BOT_NICKNAME,
    botAvatar: BOT_AVATAR,
    chatType: 'private',
    chatId: from,
    targetUserId: from
  }, deps);
  const history = getConversationHistory(from);

  try {
    const answer = await callQuenAPI(content, history);
    addToHistory(from, 'user', content);
    addToHistory(from, 'assistant', answer);
    sendBotTypingStatus('private', from, false, deps);
    await sendPrivateBotReply(from, answer, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    sendBotTypingStatus('private', from, false, deps);
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: 'private',
      chatId: from
    }, deps);
    await sendPrivateBotReply(from, '❌ ' + error.message.substring(0, 100), deps);
    return true;
  }
}

async function sendBotReply(originalMessage, replyContent, deps, options = {}) {
  const { io, readData, writeData, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');
  const botUser = { id: BOT_USER_ID, username: BOT_USERNAME, nickname: BOT_NICKNAME, avatar: BOT_AVATAR, isBot: true };
  
  // 获取发送者昵称，添加 @ 提醒
  const senderNickname = originalMessage.fromUser?.nickname || originalMessage.fromUser?.username || '用户';
  const contentWithMention = `@${senderNickname} ${replyContent}`;
  
  const replyMessage = { id: uuidv4(), from: BOT_USER_ID, content: contentWithMention, type: 'text', timestamp: Date.now(), fromUser: botUser, isBotMessage: true, replyTo: originalMessage.id, mentions: [originalMessage.from] };
  
  // 如果提供了botId，包装消息以替换思考中提示
  if (options && options.botId) {
    const actualChatId = originalMessage.groupId || 'hall';
    const actualChatType = originalMessage.groupId ? 'group' : 'hall';
    wrapAIResponse({
      botId: options.botId,
      chatType: actualChatType,
      chatId: actualChatId
    }, replyMessage, deps);
  }
  
  const { groupId } = originalMessage;
  
  if (groupId) {
    replyMessage.groupId = groupId;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find(g => g.id === groupId);
    if (group) {
      if (!group.messages) group.messages = [];
      group.messages.push(replyMessage);
      if (group.messages.length > 500) group.messages = group.messages.slice(-500);
      writeData(CUSTOM_GROUPS_FILE, groups);
      group.members.forEach(mid => {
        const sid = onlineUsers.get(mid);
        if (sid) io.to(sid).emit('custom_group_message', replyMessage);
      });
    }
  } else {
    const groupMessages = readData(GROUP_MESSAGES_FILE);
    if (!groupMessages.messages) groupMessages.messages = [];
    groupMessages.messages.push(replyMessage);
    if (groupMessages.messages.length > 500) groupMessages.messages = groupMessages.messages.slice(-500);
    writeData(GROUP_MESSAGES_FILE, groupMessages);
    io.emit('group_message', replyMessage);
  }
}

async function sendPrivateBotReply(toUserId, replyContent, deps, options = {}) {
  const { io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');
  const botUser = { id: BOT_USER_ID, username: BOT_USERNAME, nickname: BOT_NICKNAME, avatar: BOT_AVATAR, isBot: true };
  const replyMessage = { id: uuidv4(), from: BOT_USER_ID, to: toUserId, content: replyContent, type: 'text', timestamp: Date.now(), read: false, fromUser: botUser, isBotMessage: true };
  
  // 如果提供了botId，包装消息以替换思考中提示
  if (options && options.botId) {
    wrapAIResponse({
      botId: options.botId,
      chatType: 'private',
      chatId: toUserId
    }, replyMessage, deps);
  }
  const messages = readData(MESSAGES_FILE);
  const chatKey = [BOT_USER_ID, toUserId].sort().join('_');
  if (!messages[chatKey]) messages[chatKey] = [];
  messages[chatKey].push(replyMessage);
  writeData(MESSAGES_FILE, messages);
  const toSocketId = onlineUsers.get(toUserId);
  if (toSocketId) {
    io.to(toSocketId).emit('new_message', replyMessage);
  } else {
    const offlineMsgs = readData(OFFLINE_MESSAGES_FILE);
    if (!offlineMsgs[toUserId]) offlineMsgs[toUserId] = [];
    offlineMsgs[toUserId].push(replyMessage);
    writeData(OFFLINE_MESSAGES_FILE, offlineMsgs);
  }
}

function ensureBotUserExists(deps) {
  const { readData, writeData, USERS_FILE } = deps;
  const users = readData(USERS_FILE);
  const botExists = Object.values(users).some(u => u.id === BOT_USER_ID);
  if (!botExists) {
    users[BOT_USER_ID] = { id: BOT_USER_ID, username: BOT_USERNAME, nickname: BOT_NICKNAME, avatar: BOT_AVATAR, signature: BOT_SIGNATURE, isBot: true, createdAt: Date.now() };
    writeData(USERS_FILE, users);
    console.log('[QuenBot] 机器人用户已创建');
  }
}

async function autoAcceptFriendRequest(userId, deps) {
  const { readData, writeData, FRIENDS_FILE, USERS_FILE, io, onlineUsers } = deps;
  const friends = readData(FRIENDS_FILE);
  if (!friends[userId]) friends[userId] = [];
  if (!friends[BOT_USER_ID]) friends[BOT_USER_ID] = [];
  if (!friends[userId].includes(BOT_USER_ID)) friends[userId].push(BOT_USER_ID);
  if (!friends[BOT_USER_ID].includes(userId)) friends[BOT_USER_ID].push(userId);
  writeData(FRIENDS_FILE, friends);
  await sendPrivateBotReply(userId, '👋 你好！我是 Quen AI 助手，基于讯飞 MaaS 平台！', deps);
}

/**
 * 生成成语接龙
 * @param {string} lastChar - 上一个成语的最后一个字
 * @param {Array} usedIdioms - 已使用的成语列表
 * @returns {Promise<string|null>} 生成的成语或null
 */
async function generateIdiom(lastChar, usedIdioms = []) {
  const prompt = `成语接龙游戏。请想一个以「${lastChar}」字开头的四字成语。要求：
1. 必须是四字成语
2. 必须以「${lastChar}」字开头
3. 不能是以下已使用过的成语：${usedIdioms.join('、') || '无'}
4. 只返回成语本身，不要解释，不要标点

请回答：`;

  try {
    const response = await callQuenAPI(prompt, []);
    
    // 提取成语（取第一个匹配的四字词组）
    const match = response.match(/[\u4e00-\u9fa5]{4}/);
    if (match) {
      const idiom = match[0];
      // 验证首字
      if (idiom.charAt(0) === lastChar && !usedIdioms.includes(idiom)) {
        return idiom;
      }
    }
    return null;
  } catch (error) {
    console.error('[QuenBot] 生成成语失败:', error);
    return null;
  }
}

module.exports = {
  isMentionBot, handleGroupMessage, handlePrivateMessage,
  sendBotReply, sendPrivateBotReply, ensureBotUserExists, autoAcceptFriendRequest,
  getConversationHistory, generateIdiom, callQuenAPI,
  BOT_USER_ID, BOT_NICKNAME, BOT_AVATAR
};
