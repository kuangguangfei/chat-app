/**
 * 机器人思考动画辅助模块
 * 为所有AI机器人在私聊、大厅、群聊中显示"思考中"动画
 */

const { v4: uuidv4 } = require('uuid');

// 存储正在思考的临时消息ID: `${chatType}_${chatId}_${botId}` -> thinkingId
const thinkingMessages = new Map();

/**
 * 发送"思考中"提示消息
 * @param {Object} options
 * @param {string} options.botId - 机器人ID
 * @param {string} options.botName - 机器人名称
 * @param {string} options.botAvatar - 机器人头像
 * @param {string} options.chatType - 聊天类型: 'private' | 'hall' | 'group'
 * @param {string} options.chatId - 聊天ID (私聊时为对方用户ID, 大厅时为'hall', 群聊时为groupId)
 * @param {string} options.targetUserId - 目标用户ID (私聊时必填)
 * @param {Object} deps - 依赖项 { io, readData, writeData, ... }
 */
async function sendThinkingMessage(options, deps) {
  const { botId, botName, botAvatar, chatType, chatId, targetUserId } = options;
  const { io, readData, writeData, MESSAGES_FILE, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers } = deps;
  
  const thinkingId = `thinking_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const key = `${chatType}_${chatId}_${botId}`;
  
  // 保存thinkingId用于后续替换
  thinkingMessages.set(key, thinkingId);
  
  const thinkingMsg = {
    id: thinkingId,
    type: 'thinking',
    timestamp: Date.now(),
    from: botId,
    fromUser: {
      id: botId,
      username: botName,
      nickname: botName,
      avatar: botAvatar,
      isBot: true
    },
    isBotMessage: true,
    thinkingContent: '🤔 正在思考中...'
  };
  
  try {
    if (chatType === 'private' && targetUserId) {
      // 私聊：只发送给目标用户
      thinkingMsg.to = targetUserId;
      const sid = onlineUsers.get(targetUserId);
      if (sid) {
        io.to(sid).emit('new_message', thinkingMsg);
      }
    } else if (chatType === 'hall') {
      // 大厅：广播给所有在线用户
      thinkingMsg.chatType = 'hall';
      io.emit('group_message', thinkingMsg);
    } else if (chatType === 'group') {
      // 群聊：广播给群成员
      thinkingMsg.groupId = chatId;
      thinkingMsg.chatType = 'custom';
      
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find(g => g.id === chatId);
      
      if (group && group.members) {
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('custom_group_message', thinkingMsg);
          }
        });
      }
    }
  } catch (error) {
    console.error('[BotThinkingHelper] 发送思考中消息失败:', error);
  }
  
  return thinkingId;
}

/**
 * 移除"思考中"提示消息
 * @param {Object} options
 * @param {string} options.botId - 机器人ID
 * @param {string} options.chatType - 聊天类型
 * @param {string} options.chatId - 聊天ID
 * @param {Object} deps - 依赖项
 */
async function removeThinkingMessage(options, deps) {
  const { botId, chatType, chatId } = options;
  const { io, readData, writeData, CUSTOM_GROUPS_FILE, onlineUsers } = deps;
  
  const key = `${chatType}_${chatId}_${botId}`;
  const thinkingId = thinkingMessages.get(key);
  
  if (!thinkingId) return;
  
  // 从map中移除
  thinkingMessages.delete(key);
  
  try {
    if (chatType === 'private') {
      // 私聊
      const sid = onlineUsers.get(chatId);
      if (sid) {
        io.to(sid).emit('remove_thinking', { thinkingId });
      }
    } else if (chatType === 'hall') {
      // 大厅：广播给所有用户
      io.emit('remove_thinking', { thinkingId, chatType: 'hall' });
    } else if (chatType === 'group') {
      // 群聊
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find(g => g.id === chatId);
      
      if (group && group.members) {
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('remove_thinking', { thinkingId });
          }
        });
      }
    }
  } catch (error) {
    console.error('[BotThinkingHelper] 移除思考中消息失败:', error);
  }
}

/**
 * 包装AI回复消息，自动替换思考中提示
 * @param {Object} options
 * @param {string} options.botId - 机器人ID
 * @param {string} options.chatType - 聊天类型
 * @param {string} options.chatId - 聊天ID
 * @param {Object} messageData - 消息数据
 * @param {Object} deps - 依赖项
 */
function wrapAIResponse(options, messageData, deps) {
  const { botId, chatType, chatId } = options;
  const key = `${chatType}_${chatId}_${botId}`;
  const thinkingId = thinkingMessages.get(key);
  
  if (thinkingId) {
    messageData.replaceThinkingId = thinkingId;
    thinkingMessages.delete(key);
  }
  
  return messageData;
}

module.exports = {
  sendThinkingMessage,
  removeThinkingMessage,
  wrapAIResponse
};
