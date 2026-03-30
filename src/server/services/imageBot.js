/**
 * 文生图 AI 机器人服务 - 阿里云 DashScope Multimodal
 * 
 * API: https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation
 * 模型: z-image-turbo, wanx-v1 等
 */

const https = require('https');
const { sendThinkingMessage, removeThinkingMessage, wrapAIResponse } = require('./botThinkingHelper');

const IMAGE_API_KEY = (process.env.IMAGE_API_KEY || '').trim();
const IMAGE_MODEL = process.env.IMAGE_MODEL || 'z-image-turbo';
const DASHSCOPE_API_URL = 'dashscope.aliyuncs.com';

console.log('[ImageBot] 配置:', { 
  API_KEY: IMAGE_API_KEY ? '已设置' : '未设置',
  MODEL: IMAGE_MODEL
});

if (!IMAGE_API_KEY) {
  console.warn('[ImageBot] ⚠️ 警告: IMAGE_API_KEY 未设置');
}

const BOT_USER_ID = 'image_ai_bot';
const BOT_USERNAME = 'AI画图';
const BOT_NICKNAME = '🎨 AI画图';
const BOT_AVATAR = '/uploads/image-avatar.svg';
const BOT_SIGNATURE = '我是 AI 画图助手，描述你想要的图片，我为你生成！';

function isMentionBot(content) {
  if (!content) return false;
  const patterns = ['@AI画图', '@画图', '@画画', '@画', '@AI画', '@draw', '@image', '@🎨'];
  const result = patterns.some(p => content.toLowerCase().includes(p.toLowerCase()));
  console.log('[ImageBot] 检查@:', content?.substring(0, 30), '结果:', result);
  return result;
}

function extractPrompt(content) {
  return content
    .replace(/@AI画图/gi, '')
    .replace(/@画图/g, '')
    .replace(/@画画/g, '')
    .replace(/@画/g, '')
    .replace(/@AI画/gi, '')
    .replace(/@draw/gi, '')
    .replace(/@image/gi, '')
    .replace(/@🎨/g, '')
    .trim();
}

// 文生图 API 调用
async function callImageAPI(prompt) {
  console.log('[ImageBot] 生成图片:', prompt?.substring(0, 50));
  
  if (!IMAGE_API_KEY) {
    return { error: '🤖 AI 画图服务未配置' };
  }

  return new Promise((resolve, reject) => {
    const requestData = JSON.stringify({
      model: IMAGE_MODEL,
      input: {
        messages: [
          {
            role: 'user',
            content: [
              { text: prompt }
            ]
          }
        ]
      },
      parameters: {
        prompt_extend: false,
        size: '1024*1024'
      }
    });

    const options = {
      hostname: DASHSCOPE_API_URL,
      path: '/api/v1/services/aigc/multimodal-generation/generation',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${IMAGE_API_KEY}`,
        'Content-Length': Buffer.byteLength(requestData)
      },
      timeout: 120000
    };

    console.log('[ImageBot] 发送请求...');

    const req = https.request(options, (res) => {
      let data = '';
      console.log('[ImageBot] 状态码:', res.statusCode);
      
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        console.log('[ImageBot] 响应:', data.substring(0, 500));
        try {
          const response = JSON.parse(data);
          
          if (response.code) {
            console.error('[ImageBot] API错误:', response);
            reject(new Error(response.message || 'API 调用失败'));
            return;
          }
          
          // 提取图片 URL
          if (response.output && response.output.choices && response.output.choices[0]) {
            const choice = response.output.choices[0];
            if (choice.message && choice.message.content) {
              const content = choice.message.content;
              if (Array.isArray(content) && content[0] && content[0].image) {
                resolve({ url: content[0].image, prompt });
                return;
              }
            }
          }
          
          console.error('[ImageBot] 无法解析响应:', response);
          reject(new Error('无法解析 API 响应'));
        } catch (e) {
          console.error('[ImageBot] 解析失败:', e.message);
          reject(new Error('解析响应失败'));
        }
      });
    });

    req.on('error', (err) => reject(err));
    req.on('timeout', () => { req.destroy(); reject(new Error('请求超时')); });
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
  if (type !== 'text') return false;
  
  // socket 层已经判断了@，这里直接使用 content 作为 prompt
  const prompt = content?.trim();
  if (!prompt) {
    await sendBotReply(messageData, '请描述你想要的图片，例如：\n@AI画图 一只可爱的猫咪在月球上', deps, { botId: BOT_USER_ID });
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

  try {
    const result = await callImageAPI(prompt);
    sendBotTypingStatus(chatType, groupId, false, deps);
    await sendImageReply(messageData, result.url, prompt, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    sendBotTypingStatus(chatType, groupId, false, deps);
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: actualChatType,
      chatId: actualChatId
    }, deps);
    await sendBotReply(messageData, '❌ ' + error.message.substring(0, 100), deps, { botId: BOT_USER_ID });
    return true;
  }
}

async function handlePrivateMessage(messageData, deps) {
  const { from, content, type } = messageData;
  if (type !== 'text') return false;
  
  // 私聊直接使用内容作为 prompt
  const prompt = content?.trim();
  if (!prompt) {
    await sendPrivateBotReply(from, '请描述你想要的图片，例如：\n一只可爱的猫咪在月球上', deps, { botId: BOT_USER_ID });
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
  
  try {
    const result = await callImageAPI(prompt);
    sendBotTypingStatus('private', from, false, deps);
    await sendPrivateImageReply(from, result.url, prompt, deps, { botId: BOT_USER_ID });
    return true;
  } catch (error) {
    sendBotTypingStatus('private', from, false, deps);
    await removeThinkingMessage({
      botId: BOT_USER_ID,
      chatType: 'private',
      chatId: from
    }, deps);
    await sendPrivateBotReply(from, '❌ ' + error.message.substring(0, 100), deps, { botId: BOT_USER_ID });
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
  const { groupId } = originalMessage;
  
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
  
  if (groupId) {
    replyMessage.groupId = groupId;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find(g => g.id === groupId);
    if (group) {
      if (!group.messages) group.messages = [];
      group.messages.push(replyMessage);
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
    writeData(GROUP_MESSAGES_FILE, groupMessages);
    io.emit('group_message', replyMessage);
  }
}

async function sendImageReply(originalMessage, imageUrl, prompt, deps, options = {}) {
  const { io, readData, writeData, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');
  const botUser = { id: BOT_USER_ID, username: BOT_USERNAME, nickname: BOT_NICKNAME, avatar: BOT_AVATAR, isBot: true };
  
  // 获取发送者昵称，添加 @ 提醒
  const senderNickname = originalMessage.fromUser?.nickname || originalMessage.fromUser?.username || '用户';
  const contentWithMention = `@${senderNickname} 🎨 为你生成: "${prompt}"`;
  
  const textMessage = { id: uuidv4(), from: BOT_USER_ID, content: contentWithMention, type: 'text', timestamp: Date.now(), fromUser: botUser, isBotMessage: true, replyTo: originalMessage.id, mentions: [originalMessage.from] };
  const imageMessage = { id: uuidv4(), from: BOT_USER_ID, content: imageUrl, type: 'image', timestamp: Date.now() + 1, fromUser: botUser, isBotMessage: true, caption: prompt };
  
  // 如果提供了botId，包装消息以替换思考中提示
  if (options && options.botId) {
    const actualChatId = originalMessage.groupId || 'hall';
    const actualChatType = originalMessage.groupId ? 'group' : 'hall';
    wrapAIResponse({
      botId: options.botId,
      chatType: actualChatType,
      chatId: actualChatId
    }, textMessage, deps);
  }
  
  const { groupId } = originalMessage;
  if (groupId) {
    textMessage.groupId = groupId;
    imageMessage.groupId = groupId;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find(g => g.id === groupId);
    if (group) {
      if (!group.messages) group.messages = [];
      group.messages.push(textMessage, imageMessage);
      writeData(CUSTOM_GROUPS_FILE, groups);
      group.members.forEach(mid => {
        const sid = onlineUsers.get(mid);
        if (sid) {
          io.to(sid).emit('custom_group_message', textMessage);
          io.to(sid).emit('custom_group_message', imageMessage);
        }
      });
    }
  } else {
    const groupMessages = readData(GROUP_MESSAGES_FILE);
    if (!groupMessages.messages) groupMessages.messages = [];
    groupMessages.messages.push(textMessage, imageMessage);
    writeData(GROUP_MESSAGES_FILE, groupMessages);
    io.emit('group_message', textMessage);
    io.emit('group_message', imageMessage);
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

async function sendPrivateImageReply(toUserId, imageUrl, prompt, deps, options = {}) {
  const { io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers } = deps;
  const { v4: uuidv4 } = require('uuid');
  const botUser = { id: BOT_USER_ID, username: BOT_USERNAME, nickname: BOT_NICKNAME, avatar: BOT_AVATAR, isBot: true };
  
  const textMessage = { id: uuidv4(), from: BOT_USER_ID, to: toUserId, content: `🎨 为你生成: "${prompt}"`, type: 'text', timestamp: Date.now(), read: false, fromUser: botUser, isBotMessage: true };
  const imageMessage = { id: uuidv4(), from: BOT_USER_ID, to: toUserId, content: imageUrl, type: 'image', timestamp: Date.now() + 1, read: false, fromUser: botUser, isBotMessage: true, caption: prompt };
  
  // 如果提供了botId，包装消息以替换思考中提示
  if (options && options.botId) {
    wrapAIResponse({
      botId: options.botId,
      chatType: 'private',
      chatId: toUserId
    }, textMessage, deps);
  }
  
  const messages = readData(MESSAGES_FILE);
  const chatKey = [BOT_USER_ID, toUserId].sort().join('_');
  if (!messages[chatKey]) messages[chatKey] = [];
  messages[chatKey].push(textMessage, imageMessage);
  writeData(MESSAGES_FILE, messages);
  
  const toSocketId = onlineUsers.get(toUserId);
  if (toSocketId) {
    io.to(toSocketId).emit('new_message', textMessage);
    io.to(toSocketId).emit('new_message', imageMessage);
  } else {
    const offlineMsgs = readData(OFFLINE_MESSAGES_FILE);
    if (!offlineMsgs[toUserId]) offlineMsgs[toUserId] = [];
    offlineMsgs[toUserId].push(textMessage, imageMessage);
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
    console.log('[ImageBot] 机器人用户已创建');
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
  await sendPrivateBotReply(userId, '👋 你好！我是 AI 画图助手！\n描述你想要的图片，我会为你生成。', deps);
}

module.exports = {
  isMentionBot, extractPrompt, handleGroupMessage, handlePrivateMessage,
  sendBotReply, sendPrivateBotReply, ensureBotUserExists, autoAcceptFriendRequest,
  BOT_USER_ID, BOT_NICKNAME, BOT_AVATAR
};
