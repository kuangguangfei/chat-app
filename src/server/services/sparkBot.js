/**
 * 讯飞星火 AI 机器人服务 - 支持 X1 推理模型
 * 
 * 讯飞星火 HTTP OpenAI 兼容 API 使用 Bearer Token 鉴权
 * X1 模型使用 v2 API: https://spark-api-open.xf-yun.com/v2/chat/completions
 * 其他模型使用 v1 API: https://spark-api-open.xf-yun.com/v1/chat/completions
 * 文档: https://www.xfyun.cn/doc/spark/HTTP调用文档.html
 */

const https = require('https');
const { sendThinkingMessage, removeThinkingMessage, wrapAIResponse } = require('./botThinkingHelper');
const { REPLY_FORMAT_SYSTEM_APPEND, extractUserVisibleReply } = require('./modelReplySanitizer');

const SPARK_API_PASSWORD = (process.env.SPARK_API_PASSWORD || '').trim();
const SPARK_MODEL = (process.env.SPARK_MODEL || 'generalv3.5').trim();

console.log('[SparkBot] 配置:', { 
  API_PASSWORD: SPARK_API_PASSWORD ? '已设置' : '未设置',
  MODEL: SPARK_MODEL
});

if (!SPARK_API_PASSWORD) {
  console.warn('[SparkBot] ⚠️ 警告: SPARK_API_PASSWORD 未设置');
  console.warn('[SparkBot] 请前往 https://xinghuo.xfyun.cn/sparkapi 控制台获取 APIPassword');
}

const BOT_USER_ID = 'spark_ai_bot';
const BOT_USERNAME = '讯飞星火';
const BOT_NICKNAME = '🤖 讯飞星火';
const BOT_AVATAR = '/uploads/spark-avatar.svg';
const BOT_SIGNATURE = '我是讯飞星火 AI 助手，永久免费！';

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
  return content.includes('@') && (content.includes('星火') || content.includes('讯飞') || content.toLowerCase().includes('spark'));
}

function extractQuestion(content) {
  // 移除@符号、bot名字、emoji和多余空格
  return content
    .replace(/@/g, ' ')
    .replace(/讯飞星火/g, '')
    .replace(/星火/g, '')
    .replace(/Spark/gi, '')
    .replace(/[\u{1F600}-\u{1F64F}]|[\u{1F300}-\u{1F5FF}]|[\u{1F680}-\u{1F6FF}]|[\u{1F1E0}-\u{1F1FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, '')
    .trim();
}

// 判断是否为 X1 系列模型
function isX1Model(model) {
  return model === 'spark-x' || model === 'x1' || model.startsWith('x1');
}

// 讯飞星火 API 调用 - Bearer Token 鉴权
async function callSparkAPI(question, history = []) {
  console.log('[SparkBot] 调用API:', question?.substring(0, 30));
  
  if (!SPARK_API_PASSWORD) {
    return '🤖 讯飞星火 API 未配置\n\n请设置 SPARK_API_PASSWORD 环境变量。\n获取地址: https://xinghuo.xfyun.cn/sparkapi > 控制台 > APIPassword';
  }

  // X1 模型使用 v2 API，其他使用 v1 API
  const isX1 = isX1Model(SPARK_MODEL);
  const host = 'spark-api-open.xf-yun.com';
  const path = isX1 ? '/v2/chat/completions' : '/v1/chat/completions';
  const modelName = isX1 ? 'spark-x' : SPARK_MODEL;
  
  console.log(`[SparkBot] 使用 ${isX1 ? 'v2 (X1)' : 'v1'} API, 模型: ${modelName}`);

  // 构建消息（system 约束正文与推理分离，便于从末段提取可见回复）
  const messages = [
    {
      role: 'system',
      content: `你是讯飞星火（${modelName}）AI 助手，回答简洁、准确、友好。${REPLY_FORMAT_SYSTEM_APPEND}`
    }
  ];
  if (history && history.length > 0) {
    history.forEach(h => messages.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.content }));
  }
  messages.push({ role: 'user', content: question });

  const requestData = JSON.stringify({
    model: modelName,
    messages: messages,
    max_tokens: 2048,
    temperature: 0.5
  });

  return new Promise((resolve, reject) => {
    const options = {
      hostname: host,
      port: 443,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SPARK_API_PASSWORD}`,
        'Content-Length': Buffer.byteLength(requestData)
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      console.log('[SparkBot] 状态码:', res.statusCode);
      
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        console.log('[SparkBot] 响应:', data.substring(0, 500));
        try {
          const response = JSON.parse(data);
          if (response.choices && response.choices[0] && response.choices[0].message) {
            resolve(extractUserVisibleReply(response.choices[0].message.content || ''));
          } else if (response.error) {
            console.error('[SparkBot] API错误:', response.error);
            reject(new Error(response.error.message || JSON.stringify(response.error)));
          } else if (response.message) {
            console.error('[SparkBot] 错误:', response.message);
            reject(new Error(response.message));
          } else {
            console.error('[SparkBot] 未知响应:', response);
            reject(new Error('无效响应'));
          }
        } catch (e) {
          console.error('[SparkBot] 解析失败:', e.message);
          reject(new Error('解析失败: ' + data.substring(0, 200)));
        }
      });
    });

    req.on('error', (err) => {
      console.error('[SparkBot] 请求错误:', err.message);
      reject(err);
    });

    req.write(requestData);
    req.end();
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
  console.log('[SparkBot] 收到:', content?.substring(0, 30));
  
  if (type !== 'text') return false;
  
  // 注意：现在 @解析 在 socket 层统一处理，传入的 content 已经是该机器人应该回答的问题
  const question = content?.trim();
  if (!question) {
    await sendBotReply(messageData, '你好！我是讯飞星火 AI 助手，永久免费使用！', deps);
    return true;
  }
  
  console.log('[SparkBot] 处理问题:', question.substring(0, 30));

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
    const answer = await callSparkAPI(question, history);
    addToHistory(from, 'user', question);
    addToHistory(from, 'assistant', answer);
    sendBotTypingStatus(chatType, groupId, false, deps);
    await sendBotReply(messageData, answer, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    console.error('[SparkBot] 失败:', error.message);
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
    const answer = await callSparkAPI(content, history);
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
    console.log('[SparkBot] 机器人用户已创建');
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
  await sendPrivateBotReply(userId, '👋 你好！我是讯飞星火 AI 助手，永久免费使用！', deps);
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
    const response = await callSparkAPI(prompt, []);
    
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
    console.error('[SparkBot] 生成成语失败:', error);
    return null;
  }
}

module.exports = {
  isMentionBot, extractQuestion, handleGroupMessage, handlePrivateMessage,
  sendBotReply, sendPrivateBotReply, ensureBotUserExists, autoAcceptFriendRequest,
  getConversationHistory, generateIdiom, BOT_USER_ID, BOT_NICKNAME, BOT_AVATAR
};
