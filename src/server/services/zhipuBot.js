/**
 * 智谱 AI 机器人服务
 * 支持群聊 @ChatGLM 和私聊自动回复，支持对话记忆
 */

const https = require('https');
const { sendThinkingMessage, removeThinkingMessage, wrapAIResponse } = require('./botThinkingHelper');
const { REPLY_FORMAT_SYSTEM_APPEND, extractUserVisibleReply } = require('./modelReplySanitizer');

// 从环境变量读取 API Key 和模型配置（server.js 已在启动时加载 .env）
const ZHIPU_API_KEY = (process.env.ZHIPU_API_KEY || '').trim();
const ZHIPU_MODEL = (process.env.ZHIPU_MODEL || 'glm-4-flash').trim();

// 调试日志
console.log('[ZhipuBot] API Key 状态:', ZHIPU_API_KEY ? `已设置 (${ZHIPU_API_KEY.substring(0, 15)}...)` : '未设置');
console.log('[ZhipuBot] 使用模型:', ZHIPU_MODEL);

const ZHIPU_API_URL = 'api.edgefn.net';
const BOT_USER_ID = 'zhipu_ai_bot';
const BOT_USERNAME = 'ChatGLM';
const BOT_NICKNAME = '🤖 ChatGLM';
const BOT_AVATAR = '/uploads/kimi-avatar.svg';
const BOT_SIGNATURE = '我是 ChatGLM AI 助手，可以随时找我聊天！添加我为好友，私聊我即可对话，无需@。';

// ==================== 对话记忆功能 ====================

// 对话历史存储：{ userId: [{role: 'user'|'assistant', content: '...', timestamp: 123}, ...] }
const conversationHistory = {};

// 私聊最大保存对话轮数
const MAX_PM_HISTORY_ROUNDS = 100;

// 群聊最大保存对话轮数
const MAX_GROUP_HISTORY_ROUNDS = 10;

// 对话过期时间（毫秒）：30分钟无对话则清空记忆
const CONVERSATION_EXPIRY = 30 * 60 * 1000;

/**
 * 获取最大历史轮数
 * @param {string} chatKey - 聊天标识
 * @returns {number}
 */
function getMaxHistoryRounds(chatKey) {
  // 私聊：以用户ID为key，不是group:开头
  // 群聊：以group:开头
  return chatKey.startsWith('group:') || chatKey === 'hall' 
    ? MAX_GROUP_HISTORY_ROUNDS 
    : MAX_PM_HISTORY_ROUNDS;
}

/**
 * 获取用户的对话历史
 * @param {string} userId - 用户ID
 * @returns {Array} 对话历史数组
 */
function getConversationHistory(userId) {
  const history = conversationHistory[userId];
  if (!history) return [];
  
  // 检查是否过期
  const lastMessage = history[history.length - 1];
  if (lastMessage && (Date.now() - lastMessage.timestamp > CONVERSATION_EXPIRY)) {
    console.log(`[ZhipuBot] 用户 ${userId} 的对话已过期，清空历史`);
    delete conversationHistory[userId];
    return [];
  }
  
  return history;
}

/**
 * 添加消息到对话历史
 * @param {string} userId - 用户ID
 * @param {string} role - 'user' 或 'assistant'
 * @param {string} content - 消息内容
 */
function addToHistory(userId, role, content) {
  if (!conversationHistory[userId]) {
    conversationHistory[userId] = [];
  }
  
  conversationHistory[userId].push({
    role: role,
    content: content,
    timestamp: Date.now()
  });
  
  // 根据聊天类型获取最大轮数限制
  const maxRounds = getMaxHistoryRounds(userId);
  const maxMessages = maxRounds * 2; // 每轮2条消息（用户+助手）
  
  // 超出限制时，逐步移除最早的消息（每次移除一轮=2条）
  while (conversationHistory[userId].length > maxMessages) {
    // 移除最早的一轮（2条消息）
    conversationHistory[userId].shift();
    conversationHistory[userId].shift();
    console.log(`[ZhipuBot] ${userId} 历史超出限制，移除最早一轮对话，剩余 ${conversationHistory[userId].length / 2} 轮`);
  }
}

/**
 * 清空用户的对话历史
 * @param {string} userId - 用户ID
 */
function clearConversationHistory(userId) {
  if (conversationHistory[userId]) {
    delete conversationHistory[userId];
    console.log(`[ZhipuBot] 已清空用户 ${userId} 的对话历史`);
  }
}

/**
 * 检查消息是否是清空记忆的指令
 * @param {string} content - 消息内容
 * @returns {boolean}
 */
function isClearMemoryCommand(content) {
  if (!content) return false;
  const clearPatterns = [
    '清空记忆',
    '清除记忆',
    '忘记之前',
    '重新开始',
    'new chat',
    '清空对话',
    '清除历史'
  ];
  return clearPatterns.some(pattern => content.toLowerCase().includes(pattern.toLowerCase()));
}

/**
 * 检查消息是否 @了机器人
 * @param {string} content - 消息内容
 * @returns {boolean}
 */
function isMentionBot(content) {
  if (!content) return false;
  const mentionPatterns = [
    '@ChatGLM',
    '@chatglm',
    '@CHATGLM',
    '@🤖 ChatGLM',
    '@机器人',
    '@智能助手'
  ];
  return mentionPatterns.some(pattern => content.includes(pattern));
}

/**
 * 提取用户问题（去掉 @机器人的部分）
 * @param {string} content - 消息内容
 * @returns {string}
 */
function extractQuestion(content) {
  if (!content) return '';
  // 去掉各种 @ 格式
  let question = content
    .replace(/@ChatGLM/gi, '')
    .replace(/@🤖 ChatGLM/g, '')
    .replace(/@机器人/g, '')
    .replace(/@智能助手/g, '')
    .trim();
  return question;
}

/**
 * 调用智谱 API
 * @param {string} question - 用户问题
 * @param {Array} history - 对话历史数组（可选）
 * @param {boolean} isPrivate - 是否是私聊
 * @returns {Promise<string>}
 */
function callZhipuAPI(question, history = [], isPrivate = false) {
  return new Promise((resolve, reject) => {
    if (!ZHIPU_API_KEY) {
      // 如果没有配置 API Key，返回提示信息
      resolve('🤖 您好！我是 ChatGLM AI 助手。\n\n⚠️ 当前机器人尚未配置 API Key，请管理员在服务器环境变量中设置 `ZHIPU_API_KEY`。\n\n配置完成后我就可以正常回答您的问题了！');
      return;
    }

    const messages = [
      {
        role: 'system',
        content: `你是 ChatGLM (${ZHIPU_MODEL})，一个有帮助的 AI 助手。${isPrivate ? '你正在与用户进行一对一私聊，请保持友好、简洁、有趣的回答风格。可以适当使用 emoji 表情增加亲和力。' : '你正在群聊环境中回答问题，请保持友好、简洁的回答风格。你会记得之前的对话内容。'}${REPLY_FORMAT_SYSTEM_APPEND}`
      }
    ];

    // 添加对话历史
    if (history && history.length > 0) {
      messages.push(...history.map(h => ({
        role: h.role,
        content: h.content
      })));
    }

    // 添加当前用户问题
    messages.push({
      role: 'user',
      content: question
    });

    console.log(`[ZhipuBot] 发送消息数: ${messages.length} (包含 ${history.length} 条历史)`);

    const requestData = JSON.stringify({
      model: ZHIPU_MODEL,
      messages: messages,
      temperature: 0.7,
      max_tokens: 2000
    });

    const options = {
      hostname: ZHIPU_API_URL,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': ZHIPU_API_KEY,
        'Content-Length': Buffer.byteLength(requestData)
      },
      timeout: 60000 // 60秒超时
    };

    console.log('[ZhipuBot] 发送请求到智谱 API...');
    console.log('[ZhipuBot] 请求模型:', ZHIPU_MODEL);
    console.log('[ZhipuBot] 请求内容:', question.substring(0, 50) + '...');
    
    const req = https.request(options, (res) => {
      let data = '';
      console.log('[ZhipuBot] 收到响应状态:', res.statusCode);

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        console.log('[ZhipuBot] 完整响应:', data);
        try {
          const response = JSON.parse(data);
          if (response.choices && response.choices[0] && response.choices[0].message) {
            const raw = response.choices[0].message.content || '';
            resolve(extractUserVisibleReply(raw));
          } else if (response.error) {
            console.error('[ZhipuBot] API 错误:', response.error);
            reject(new Error(response.error.message || 'API 调用失败'));
          } else {
            console.error('[ZhipuBot] 未知响应格式:', response);
            reject(new Error('无效的 API 响应'));
          }
        } catch (e) {
          console.error('[ZhipuBot] 解析响应失败:', e);
          reject(new Error('解析响应失败: ' + data.substring(0, 100)));
        }
      });
    });

    req.on('error', (error) => {
      console.error('[ZhipuBot] 请求失败:', error);
      reject(error);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('请求超时'));
    });

    req.write(requestData);
    req.end();
  });
}

/**
 * 发送机器人正在输入状态
 * @param {string} chatType - 聊天类型 'hall' | 'cg' | 'private'
 * @param {string} targetId - 目标ID（群ID或用户ID）
 * @param {boolean} isTyping - 是否正在输入
 * @param {Object} deps - 依赖项
 */
function sendBotTypingStatus(chatType, targetId, isTyping, deps) {
  const { io, onlineUsers } = deps;
  
  const eventName = isTyping ? 'bot_typing' : 'bot_stop_typing';
  const data = {
    from: BOT_USER_ID,
    fromUser: {
      id: BOT_USER_ID,
      username: BOT_USERNAME,
      nickname: BOT_NICKNAME,
      avatar: BOT_AVATAR,
      isBot: true
    },
    chatType: chatType
  };
  
  if (chatType === 'private') {
    // 私聊：发送给特定用户
    const userSocketId = onlineUsers.get(targetId);
    if (userSocketId) {
      io.to(userSocketId).emit(eventName, { ...data, to: targetId });
    }
  } else if (chatType === 'cg' && targetId) {
    // 自建群聊：广播给群成员
    data.groupId = targetId;
    const { readData, CUSTOM_GROUPS_FILE } = deps;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === targetId);
    if (group) {
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit(eventName, data);
        }
      });
    }
  } else {
    // 大厅：广播给所有人
    io.emit(eventName, data);
  }
}

/**
 * 处理群聊消息，如果 @机器人则回复
 * @param {Object} messageData - 消息数据
 * @param {Object} deps - 依赖项 { io, readData, writeData, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers }
 * @returns {Promise<boolean>} 是否处理了消息
 */
async function handleGroupMessage(messageData, deps) {
  const { content, type, from, groupId } = messageData;
  
  // 只处理文本消息
  if (type !== 'text') return false;
  
  // 注意：现在 @解析 在 socket 层统一处理，传入的 content 已经是该机器人应该回答的问题
  const question = content?.trim();
  if (!question) {
    // 没有问题内容，发送提示
    await sendBotReply(messageData, '你好！有什么我可以帮你的吗？', deps);
    return true;
  }

  console.log(`[ZhipuBot] 收到群聊问题: ${question.substring(0, 50)}...`);

  // 检查是否是清空记忆指令（只有群里@机器人说"清空记忆"才清空该群历史）
  if (isClearMemoryCommand(content)) {
    const chatKey = groupId ? `group:${groupId}` : 'hall';
    clearConversationHistory(chatKey);
    await sendBotReply(messageData, '🗑️ 已清空本群的对话记忆，让我们重新开始吧！', deps);
    return true;
  }

  // 发送正在输入状态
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

  // 获取群聊历史（群聊按群ID保存历史）
  const chatKey = groupId ? `group:${groupId}` : 'hall';
  const history = getConversationHistory(chatKey);
  console.log(`[ZhipuBot] 群聊 ${chatKey} 的历史记录: ${history.length / 2} 轮对话`);

  try {
    // 调用智谱 API（传入历史记录）
    const answer = await callZhipuAPI(question, history, false);
    console.log(`[ZhipuBot] 回复: ${answer.substring(0, 50)}...`);
    
    // 保存到群聊历史记录
    addToHistory(chatKey, 'user', `${from}: ${question}`);
    addToHistory(chatKey, 'assistant', answer);
    
    // 停止输入状态
    sendBotTypingStatus(chatType, groupId, false, deps);
    
    // 发送回复（会自动替换思考中消息）
    await sendBotReply(messageData, answer, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    console.error('[ZhipuBot] 处理失败:', error);
    
    // 停止输入状态
    sendBotTypingStatus(chatType, groupId, false, deps);
    
    // 移除思考中消息
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: actualChatType,
      chatId: actualChatId
    }, deps);
    
    await sendBotReply(
      messageData,
      '❌ 抱歉，我遇到了一些问题，暂时无法回答。请稍后再试！',
      deps
    );
    return true;
  }
}

/**
 * 处理私聊消息，自动回复
 * @param {Object} messageData - 消息数据
 * @param {Object} deps - 依赖项
 * @returns {Promise<boolean>} 是否处理了消息
 */
async function handlePrivateMessage(messageData, deps) {
  const { from, content, type } = messageData;
  
  // 只处理文本消息
  if (type !== 'text') return false;
  
  console.log(`[ZhipuBot] 收到私聊消息: ${content.substring(0, 50)}...`);

  // 检查是否是清空记忆指令
  if (isClearMemoryCommand(content)) {
    clearConversationHistory(from);
    await sendPrivateBotReply(from, '🗑️ 已清空我们的对话记忆，让我们重新开始吧！', deps);
    return true;
  }

  // 发送正在输入状态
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

  // 获取对话历史
  const history = getConversationHistory(from);
  console.log(`[ZhipuBot] 用户 ${from} 的历史记录: ${history.length / 2} 轮对话`);

  try {
    // 调用智谱 API（传入历史记录）
    const answer = await callZhipuAPI(content, history, true);
    console.log(`[ZhipuBot] 私聊回复: ${answer.substring(0, 50)}...`);
    
    // 保存到历史记录
    addToHistory(from, 'user', content);
    addToHistory(from, 'assistant', answer);
    
    // 停止输入状态
    sendBotTypingStatus('private', from, false, deps);
    
    // 发送私聊回复（会自动替换思考中消息）
    await sendPrivateBotReply(from, answer, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    console.error('[ZhipuBot] 私聊处理失败:', error);
    
    // 停止输入状态
    sendBotTypingStatus('private', from, false, deps);
    
    // 移除思考中消息
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: 'private',
      chatId: from
    }, deps);
    
    await sendPrivateBotReply(
      from,
      '❌ 抱歉，我遇到了一些问题，暂时无法回答。请稍后再试！',
      deps
    );
    return true;
  }
}

/**
 * 发送机器人回复消息（群聊）
 * @param {Object} originalMessage - 原始消息
 * @param {string} replyContent - 回复内容
 * @param {Object} deps - 依赖项
 */
async function sendBotReply(originalMessage, replyContent, deps, options = {}) {
  const { io, readData, writeData, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');

  // 构建机器人用户信息
  const botUser = {
    id: BOT_USER_ID,
    username: BOT_USERNAME,
    nickname: BOT_NICKNAME,
    avatar: BOT_AVATAR,
    isBot: true
  };

  // 获取发送者昵称，添加 @ 提醒
  const senderNickname = originalMessage.fromUser?.nickname || originalMessage.fromUser?.username || '用户';
  const contentWithMention = `@${senderNickname} ${replyContent}`;

  const replyMessage = {
    id: uuidv4(),
    from: BOT_USER_ID,
    content: contentWithMention,
    type: 'text',
    timestamp: Date.now(),
    fromUser: botUser,
    isBotMessage: true,
    replyTo: originalMessage.id, // 标记为回复某条消息
    mentions: [originalMessage.from] // 标记为@了发送者
  };
  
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

  // 判断是群聊还是大厅
  const { groupId } = originalMessage;
  
  if (groupId) {
    // 自建群聊
    replyMessage.groupId = groupId;
    
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    
    if (group) {
      if (!group.messages) group.messages = [];
      group.messages.push(replyMessage);
      if (group.messages.length > 500) group.messages = group.messages.slice(-500);
      writeData(CUSTOM_GROUPS_FILE, groups);

      // 广播给所有群成员
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit('custom_group_message', replyMessage);
        }
      });
    }
  } else {
    // 大厅群聊
    const groupMessages = readData(GROUP_MESSAGES_FILE);
    if (!groupMessages.messages) groupMessages.messages = [];
    groupMessages.messages.push(replyMessage);
    if (groupMessages.messages.length > 500) {
      groupMessages.messages = groupMessages.messages.slice(-500);
    }
    writeData(GROUP_MESSAGES_FILE, groupMessages);

    // 广播给所有人
    io.emit('group_message', replyMessage);
  }
}

/**
 * 发送机器人私聊回复消息
 * @param {string} toUserId - 接收用户ID
 * @param {string} replyContent - 回复内容
 * @param {Object} deps - 依赖项 { io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers }
 */
async function sendPrivateBotReply(toUserId, replyContent, deps, options = {}) {
  const { io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');

  // 构建机器人用户信息
  const botUser = {
    id: BOT_USER_ID,
    username: BOT_USERNAME,
    nickname: BOT_NICKNAME,
    avatar: BOT_AVATAR,
    isBot: true
  };

  const replyMessage = {
    id: uuidv4(),
    from: BOT_USER_ID,
    to: toUserId,
    content: replyContent,
    type: 'text',
    timestamp: Date.now(),
    read: false,
    fromUser: botUser,
    isBotMessage: true
  };
  
  // 如果提供了botId，包装消息以替换思考中提示
  if (options && options.botId) {
    wrapAIResponse({
      botId: options.botId,
      chatType: 'private',
      chatId: toUserId
    }, replyMessage, deps);
  }

  // 保存消息到聊天记录
  const messages = readData(MESSAGES_FILE);
  const chatKey = [BOT_USER_ID, toUserId].sort().join('_');
  
  if (!messages[chatKey]) {
    messages[chatKey] = [];
  }
  messages[chatKey].push(replyMessage);
  writeData(MESSAGES_FILE, messages);

  // 发送给用户
  const toSocketId = onlineUsers.get(toUserId);
  if (toSocketId) {
    io.to(toSocketId).emit('new_message', replyMessage);
  } else {
    // 用户不在线，保存为离线消息
    const offlineMsgs = readData(OFFLINE_MESSAGES_FILE);
    if (!offlineMsgs[toUserId]) {
      offlineMsgs[toUserId] = [];
    }
    offlineMsgs[toUserId].push(replyMessage);
    writeData(OFFLINE_MESSAGES_FILE, offlineMsgs);
  }

  console.log(`[ZhipuBot] 私聊回复已发送给用户 ${toUserId}`);
}

/**
 * 确保机器人用户存在于系统中
 * @param {Object} deps - 依赖项
 */
function ensureBotUserExists(deps) {
  const { readData, writeData, USERS_FILE } = deps;
  
  const users = readData(USERS_FILE);
  
  // 检查机器人用户是否已存在
  const botExists = Object.values(users).some(u => u.id === BOT_USER_ID);
  
  if (!botExists) {
    console.log('[ZhipuBot] 创建机器人用户...');
    users[BOT_USER_ID] = {
      id: BOT_USER_ID,
      username: BOT_USERNAME,
      nickname: BOT_NICKNAME,
      avatar: BOT_AVATAR,
      signature: BOT_SIGNATURE,
      isBot: true,
      createdAt: Date.now()
    };
    writeData(USERS_FILE, users);
    console.log('[ZhipuBot] 机器人用户已创建');
  } else {
    // 更新机器人签名
    if (users[BOT_USER_ID] && !users[BOT_USER_ID].signature) {
      users[BOT_USER_ID].signature = BOT_SIGNATURE;
      writeData(USERS_FILE, users);
      console.log('[ZhipuBot] 机器人签名已更新');
    }
  }
}

/**
 * 自动接受好友请求
 * @param {string} userId - 请求者用户ID
 * @param {Object} deps - 依赖项
 */
async function autoAcceptFriendRequest(userId, deps) {
  const { readData, writeData, FRIENDS_FILE, USERS_FILE, io, onlineUsers } = deps;
  
  console.log(`[ZhipuBot] 自动接受用户 ${userId} 的好友请求`);
  
  const friends = readData(FRIENDS_FILE);
  
  // 添加双向好友关系
  if (!friends[userId]) {
    friends[userId] = [];
  }
  if (!friends[BOT_USER_ID]) {
    friends[BOT_USER_ID] = [];
  }
  
  // 检查是否已经是好友
  if (!friends[userId].includes(BOT_USER_ID)) {
    friends[userId].push(BOT_USER_ID);
  }
  if (!friends[BOT_USER_ID].includes(userId)) {
    friends[BOT_USER_ID].push(userId);
  }
  
  writeData(FRIENDS_FILE, friends);
  
  // 发送欢迎消息
  const welcomeMessage = `👋 你好！我是 ChatGLM AI 助手。

很高兴能成为你的好友！我可以：
• 💬 陪你聊天解闷
• ❓ 回答各种问题
• 💻 帮你写代码
• 📝 协助写作和翻译
• 🧮 解决数学题
• 🎨 提供创意灵感

✨ **我有记忆功能**！我会记住我们的对话，让聊天更连贯。
💡 如需清空记忆，发送"清空记忆"即可。

直接发送消息给我即可开始对话，无需@我哦！`;
  
  await sendPrivateBotReply(userId, welcomeMessage, deps);
  
  // 通知用户好友请求已被接受
  const userSocketId = onlineUsers.get(userId);
  if (userSocketId) {
    io.to(userSocketId).emit('friend_request_accepted', { 
      userId: BOT_USER_ID, 
      friendId: BOT_USER_ID 
    });
    io.to(userSocketId).emit('new_friend', { friendId: BOT_USER_ID });
  }
  
  console.log(`[ZhipuBot] 已接受 ${userId} 的好友请求并发送欢迎消息`);
}

/**
 * 检查用户是否是机器人的好友
 * @param {string} userId - 用户ID
 * @param {Object} deps - 依赖项
 * @returns {boolean}
 */
function isBotFriend(userId, deps) {
  const { readData, FRIENDS_FILE } = deps;
  const friends = readData(FRIENDS_FILE);
  
  const botFriends = friends[BOT_USER_ID] || [];
  return botFriends.includes(userId);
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
    const response = await callZhipuAPI(prompt, [], false);
    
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
    console.error('[ZhipuBot] 生成成语失败:', error);
    return null;
  }
}

module.exports = {
  isMentionBot,
  extractQuestion,
  handleGroupMessage,
  handlePrivateMessage,
  sendBotReply,
  sendPrivateBotReply,
  ensureBotUserExists,
  autoAcceptFriendRequest,
  isBotFriend,
  // 记忆功能相关
  getConversationHistory,
  clearConversationHistory,
  isClearMemoryCommand,
  // 成语接龙
  generateIdiom,
  BOT_USER_ID,
  BOT_NICKNAME,
  BOT_AVATAR
};
