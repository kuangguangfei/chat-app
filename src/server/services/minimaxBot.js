/**
 * MiniMax AI 机器人服务
 * 支持群聊 @MiniMax 和私聊自动回复，支持对话记忆
 * API: https://api.edgefn.net/v1/chat/completions
 */

const https = require('https');
const { sendThinkingMessage, removeThinkingMessage, wrapAIResponse } = require('./botThinkingHelper');
const { REPLY_FORMAT_SYSTEM_APPEND, extractUserVisibleReply } = require('./modelReplySanitizer');

// 从环境变量读取 API Key 和模型配置
const MINIMAX_API_KEY = (process.env.MINIMAX_API_KEY || '').trim();
const MINIMAX_MODEL = (process.env.MINIMAX_MODEL || 'MiniMax-M2.5').trim();
const MINIMAX_API_URL = 'api.edgefn.net';

// 调试日志
console.log('[MiniMaxBot] API Key 状态:', MINIMAX_API_KEY ? `已设置 (${MINIMAX_API_KEY.substring(0, 15)}...)` : '未设置');
console.log('[MiniMaxBot] 使用模型:', MINIMAX_MODEL);

const BOT_USER_ID = 'minimax_ai_bot';
const BOT_USERNAME = 'MiniMax';
const BOT_NICKNAME = '🤖 MiniMax';
const BOT_AVATAR = '/uploads/minimax-avatar.svg';
const BOT_SIGNATURE = '我是 MiniMax AI 助手，基于 MiniMax-M2.5 模型！添加我为好友，私聊我即可对话，无需@。';

// ==================== 对话记忆功能 ====================

const conversationHistory = {};
const MAX_PM_HISTORY_ROUNDS = 100;
const MAX_GROUP_HISTORY_ROUNDS = 10;
const CONVERSATION_EXPIRY = 30 * 60 * 1000;

function getMaxHistoryRounds(chatKey) {
  return chatKey.startsWith('group:') || chatKey === 'hall' 
    ? MAX_GROUP_HISTORY_ROUNDS 
    : MAX_PM_HISTORY_ROUNDS;
}

function getConversationHistory(userId) {
  const history = conversationHistory[userId];
  if (!history) return [];
  
  const lastMessage = history[history.length - 1];
  if (lastMessage && (Date.now() - lastMessage.timestamp > CONVERSATION_EXPIRY)) {
    console.log(`[MiniMaxBot] 用户 ${userId} 的对话已过期，清空历史`);
    delete conversationHistory[userId];
    return [];
  }
  
  return history;
}

function addToHistory(userId, role, content) {
  if (!conversationHistory[userId]) {
    conversationHistory[userId] = [];
  }
  
  conversationHistory[userId].push({
    role: role,
    content: content,
    timestamp: Date.now()
  });
  
  const maxRounds = getMaxHistoryRounds(userId);
  const maxMessages = maxRounds * 2;
  
  while (conversationHistory[userId].length > maxMessages) {
    conversationHistory[userId].shift();
    conversationHistory[userId].shift();
  }
}

function clearConversationHistory(userId) {
  if (conversationHistory[userId]) {
    delete conversationHistory[userId];
    console.log(`[MiniMaxBot] 已清空用户 ${userId} 的对话历史`);
  }
}

function isClearMemoryCommand(content) {
  if (!content) return false;
  const clearPatterns = [
    '清空记忆', '清除记忆', '忘记之前', '重新开始', 'new chat', '清空对话', '清除历史'
  ];
  return clearPatterns.some(pattern => content.toLowerCase().includes(pattern.toLowerCase()));
}

function isMentionBot(content) {
  if (!content) return false;
  const mentionPatterns = [
    '@MiniMax', '@minimax', '@MINIMAX', '@🤖 MiniMax', '@机器人', '@智能助手'
  ];
  return mentionPatterns.some(pattern => content.includes(pattern));
}

function extractQuestion(content) {
  if (!content) return '';
  return content
    .replace(/@MiniMax/gi, '')
    .replace(/@🤖 MiniMax/g, '')
    .replace(/@机器人/g, '')
    .replace(/@智能助手/g, '')
    .trim();
}

/**
 * 调用 MiniMax API (OpenAI 兼容格式)
 */
function callMiniMaxAPI(question, history = [], isPrivate = false, apiOptions = {}) {
  return new Promise((resolve, reject) => {
    if (!MINIMAX_API_KEY) {
      resolve('🤖 您好！我是 MiniMax AI 助手。\n\n⚠️ 当前机器人尚未配置 API Key，请管理员在服务器环境变量中设置 `MINIMAX_API_KEY`。\n\n配置完成后我就可以正常回答您的问题了！');
      return;
    }

    const messages = [
      {
        role: 'system',
        content: `你是 MiniMax (${MINIMAX_MODEL})，一个有帮助的 AI 助手。${isPrivate ? '你正在与用户进行一对一私聊，请保持友好、简洁、有趣的回答风格。可以适当使用 emoji 表情增加亲和力。' : '你正在群聊环境中回答问题，请保持友好、简洁的回答风格。你会记得之前的对话内容。'}${REPLY_FORMAT_SYSTEM_APPEND}`
      }
    ];

    if (history && history.length > 0) {
      messages.push(...history.map(h => ({
        role: h.role,
        content: h.content
      })));
    }

    messages.push({
      role: 'user',
      content: question
    });

    console.log(`[MiniMaxBot] 发送消息数: ${messages.length} (包含 ${history.length} 条历史)`);

    const maxTokens = apiOptions.maxTokens != null ? apiOptions.maxTokens : 2000;
    const temperature = apiOptions.temperature != null ? apiOptions.temperature : 0.7;

    const requestData = JSON.stringify({
      model: MINIMAX_MODEL,
      messages: messages,
      temperature,
      max_tokens: maxTokens
    });

    const options = {
      hostname: MINIMAX_API_URL,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${MINIMAX_API_KEY}`,
        'Content-Length': Buffer.byteLength(requestData)
      },
      timeout: 60000
    };

    console.log('[MiniMaxBot] 发送请求到 MiniMax API...');
    console.log('[MiniMaxBot] 请求模型:', MINIMAX_MODEL);
    console.log('[MiniMaxBot] 请求内容:', question.substring(0, 50) + '...');
    
    const req = https.request(options, (res) => {
      let data = '';
      console.log('[MiniMaxBot] 收到响应状态:', res.statusCode);

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        console.log('[MiniMaxBot] 完整响应:', data);
        try {
          const response = JSON.parse(data);
          if (response.choices && response.choices[0] && response.choices[0].message) {
            const raw = response.choices[0].message.content || '';
            resolve(extractUserVisibleReply(raw));
          } else if (response.error) {
            console.error('[MiniMaxBot] API 错误:', response.error);
            reject(new Error(response.error.message || 'API 调用失败'));
          } else {
            console.error('[MiniMaxBot] 未知响应格式:', response);
            reject(new Error('无效的 API 响应'));
          }
        } catch (e) {
          console.error('[MiniMaxBot] 解析响应失败:', e);
          reject(new Error('解析响应失败: ' + data.substring(0, 100)));
        }
      });
    });

    req.on('error', (error) => {
      console.error('[MiniMaxBot] 请求失败:', error);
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
    const userSocketId = onlineUsers.get(targetId);
    if (userSocketId) {
      io.to(userSocketId).emit(eventName, { ...data, to: targetId });
    }
  } else if (chatType === 'cg' && targetId) {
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
    io.emit(eventName, data);
  }
}

async function handleGroupMessage(messageData, deps) {
  const { content, type, from, groupId } = messageData;
  
  if (type !== 'text') return false;
  
  const question = content?.trim();
  if (!question) {
    await sendBotReply(messageData, '你好！有什么我可以帮你的吗？', deps);
    return true;
  }

  console.log(`[MiniMaxBot] 收到群聊问题: ${question.substring(0, 50)}...`);

  if (isClearMemoryCommand(content)) {
    const chatKey = groupId ? `group:${groupId}` : 'hall';
    clearConversationHistory(chatKey);
    await sendBotReply(messageData, '🗑️ 已清空本群的对话记忆，让我们重新开始吧！', deps);
    return true;
  }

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

  const chatKey = groupId ? `group:${groupId}` : 'hall';
  const history = getConversationHistory(chatKey);

  try {
    const answer = await callMiniMaxAPI(question, history, false);
    console.log(`[MiniMaxBot] 回复: ${answer.substring(0, 50)}...`);
    
    addToHistory(chatKey, 'user', `${from}: ${question}`);
    addToHistory(chatKey, 'assistant', answer);
    
    sendBotTypingStatus(chatType, groupId, false, deps);
    await sendBotReply(messageData, answer, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    console.error('[MiniMaxBot] 处理失败:', error);
    sendBotTypingStatus(chatType, groupId, false, deps);
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: actualChatType,
      chatId: actualChatId
    }, deps);
    await sendBotReply(messageData, '❌ 抱歉，我遇到了一些问题，暂时无法回答。请稍后再试！', deps);
    return true;
  }
}

/** 订阅制主动私聊：生成短文案（失败时返回兜底句） */
async function generateProactiveInspirationLine() {
  if (!MINIMAX_API_KEY) {
    return '🌟 今日小灵感：喝口水、伸个懒腰，再给自己点个赞～';
  }
  const prompt =
    '写一条发给好友的短推送（纯中文，50～100 字）：幽默段子、暖心一句、生活小灵感或冷知识皆可。禁止自称AI或机器人、禁止「你好」式开场、禁止 Markdown、不要分点。只输出正文一段。';
  try {
    const text = await callMiniMaxAPI(prompt, [], true, { maxTokens: 360, temperature: 0.88 });
    const s = (text || '').trim();
    if (!s) return '🌟 今天也要对自己温柔一点呀～';
    return s.length > 400 ? s.slice(0, 400) : s;
  } catch (e) {
    console.error('[MiniMaxBot] proactive line failed:', e.message);
    return '🌟 今日随机提示：去窗边看看天，也许会有新点子～';
  }
}

async function handlePrivateMessage(messageData, deps) {
  const { from, content, type } = messageData;
  
  if (type !== 'text') return false;
  
  console.log(`[MiniMaxBot] 收到私聊消息: ${content.substring(0, 50)}...`);

  if (isClearMemoryCommand(content)) {
    clearConversationHistory(from);
    await sendPrivateBotReply(from, '🗑️ 已清空我们的对话记忆，让我们重新开始吧！', deps);
    return true;
  }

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
    const answer = await callMiniMaxAPI(content, history, true);
    console.log(`[MiniMaxBot] 私聊回复: ${answer.substring(0, 50)}...`);
    
    addToHistory(from, 'user', content);
    addToHistory(from, 'assistant', answer);
    
    sendBotTypingStatus('private', from, false, deps);
    await sendPrivateBotReply(from, answer, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    console.error('[MiniMaxBot] 私聊处理失败:', error);
    sendBotTypingStatus('private', from, false, deps);
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: 'private',
      chatId: from
    }, deps);
    await sendPrivateBotReply(from, '❌ 抱歉，我遇到了一些问题，暂时无法回答。请稍后再试！', deps);
    return true;
  }
}

async function sendBotReply(originalMessage, replyContent, deps, options = {}) {
  const { io, readData, writeData, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');

  const botUser = {
    id: BOT_USER_ID,
    username: BOT_USERNAME,
    nickname: BOT_NICKNAME,
    avatar: BOT_AVATAR,
    isBot: true
  };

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
    replyTo: originalMessage.id,
    mentions: [originalMessage.from]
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

  const { groupId } = originalMessage;
  
  if (groupId) {
    replyMessage.groupId = groupId;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    
    if (group) {
      if (!group.messages) group.messages = [];
      group.messages.push(replyMessage);
      if (group.messages.length > 500) group.messages = group.messages.slice(-500);
      writeData(CUSTOM_GROUPS_FILE, groups);

      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit('custom_group_message', replyMessage);
        }
      });
    }
  } else {
    const groupMessages = readData(GROUP_MESSAGES_FILE);
    if (!groupMessages.messages) groupMessages.messages = [];
    groupMessages.messages.push(replyMessage);
    if (groupMessages.messages.length > 500) {
      groupMessages.messages = groupMessages.messages.slice(-500);
    }
    writeData(GROUP_MESSAGES_FILE, groupMessages);
    io.emit('group_message', replyMessage);
  }
}

async function sendPrivateBotReply(toUserId, replyContent, deps, options = {}) {
  const { io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');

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

  const messages = readData(MESSAGES_FILE);
  const chatKey = [BOT_USER_ID, toUserId].sort().join('_');
  
  if (!messages[chatKey]) {
    messages[chatKey] = [];
  }
  messages[chatKey].push(replyMessage);
  writeData(MESSAGES_FILE, messages);

  const toSocketId = onlineUsers.get(toUserId);
  if (toSocketId) {
    io.to(toSocketId).emit('new_message', replyMessage);
  } else {
    const offlineMsgs = readData(OFFLINE_MESSAGES_FILE);
    if (!offlineMsgs[toUserId]) {
      offlineMsgs[toUserId] = [];
    }
    offlineMsgs[toUserId].push(replyMessage);
    writeData(OFFLINE_MESSAGES_FILE, offlineMsgs);
  }

  console.log(`[MiniMaxBot] 私聊回复已发送给用户 ${toUserId}`);
}

function ensureBotUserExists(deps) {
  const { readData, writeData, USERS_FILE } = deps;
  
  const users = readData(USERS_FILE);
  const botExists = Object.values(users).some(u => u.id === BOT_USER_ID);
  
  if (!botExists) {
    console.log('[MiniMaxBot] 创建机器人用户...');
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
    console.log('[MiniMaxBot] 机器人用户已创建');
  } else {
    if (users[BOT_USER_ID] && !users[BOT_USER_ID].signature) {
      users[BOT_USER_ID].signature = BOT_SIGNATURE;
      writeData(USERS_FILE, users);
      console.log('[MiniMaxBot] 机器人签名已更新');
    }
  }
}

async function autoAcceptFriendRequest(userId, deps) {
  const { readData, writeData, FRIENDS_FILE, USERS_FILE, io, onlineUsers } = deps;
  
  console.log(`[MiniMaxBot] 自动接受用户 ${userId} 的好友请求`);
  
  const friends = readData(FRIENDS_FILE);
  
  if (!friends[userId]) {
    friends[userId] = [];
  }
  if (!friends[BOT_USER_ID]) {
    friends[BOT_USER_ID] = [];
  }
  
  if (!friends[userId].includes(BOT_USER_ID)) {
    friends[userId].push(BOT_USER_ID);
  }
  if (!friends[BOT_USER_ID].includes(userId)) {
    friends[BOT_USER_ID].push(userId);
  }
  
  writeData(FRIENDS_FILE, friends);
  
  const welcomeMessage = `👋 你好！我是 MiniMax AI 助手。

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
  
  const userSocketId = onlineUsers.get(userId);
  if (userSocketId) {
    io.to(userSocketId).emit('friend_request_accepted', { 
      userId: BOT_USER_ID, 
      friendId: BOT_USER_ID 
    });
    io.to(userSocketId).emit('new_friend', { friendId: BOT_USER_ID });
  }
  
  console.log(`[MiniMaxBot] 已接受 ${userId} 的好友请求并发送欢迎消息`);
}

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
    const response = await callMiniMaxAPI(prompt, []);
    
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
    console.error('[MiniMaxBot] 生成成语失败:', error);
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
  getConversationHistory,
  clearConversationHistory,
  isClearMemoryCommand,
  generateIdiom,
  generateProactiveInspirationLine,
  BOT_USER_ID,
  BOT_NICKNAME,
  BOT_AVATAR
};
