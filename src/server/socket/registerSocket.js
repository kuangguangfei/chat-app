const { v4: uuidv4 } = require('uuid');
const zhipuBot = require('../services/zhipuBot');
const sparkBot = require('../services/sparkBot');
const quenBot = require('../services/quenBot');
const minimaxBot = require('../services/minimaxBot');
const imageBot = require('../services/imageBot');
const { shouldHandleMessage, parseMentions } = require('../services/messageParser');
const idiomGame = require('../services/idiomGame');
const debateGame = require('../services/debateGame');
const storyGame = require('../services/storyGame');
const turtleSoupGame = require('../services/turtleSoupGame');
const dailyQuizGame = require('../services/dailyQuizGame');
const { deriveChatMagicEffect } = require('../utils/chatMagicEffects');

/** 注册 Socket.IO 事件与阅后即焚定时扫描 */
function registerSocketServer(io, deps) {
  // 确保所有机器人用户存在
  zhipuBot.ensureBotUserExists(deps);
  sparkBot.ensureBotUserExists(deps);
  quenBot.ensureBotUserExists(deps);
  minimaxBot.ensureBotUserExists(deps);
  imageBot.ensureBotUserExists(deps);
  const {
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
  } = deps;

  io.on('connection', (socket) => {
    console.log('用户连接:', socket.id);

    socket.on('user_online', ({ userId }) => {
      onlineUsers.set(userId, socket.id);
      socketToUser.set(socket.id, userId);

      const friends = readData(FRIENDS_FILE);
      const friendList = friends[userId] || [];

      friendList.forEach((friendId) => {
        const friendSocketId = onlineUsers.get(friendId);
        if (friendSocketId) {
          io.to(friendSocketId).emit('friend_online', { userId });
        }
      });

      io.emit('user_status_change', { userId, online: true });

      const users = readData(USERS_FILE);
      const user = Object.values(users).find((u) => u.id === userId);
      if (user && (user.likes || []).length >= 90) {
        // 优先从商城系统获取入场特效
        let entrance = '';
        try {
          const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
          const inventory = inventoryData.user_inventory[userId];
          if (inventory) {
            entrance = inventory.active_entrance || '';
          }
        } catch (e) {
          // 回退到旧数据
          entrance = (user.godSettings && user.godSettings.entrance) || '';
        }
        const nickname = user.nickname || user.username;
        socket.broadcast.emit('god_entrance', {
          userId,
          nickname,
          entrance,
          avatar: user.avatar || '',
          likeCount: user.likes.length
        });
      }

      const offlineMessages = readData(OFFLINE_MESSAGES_FILE);
      if (offlineMessages[userId] && offlineMessages[userId].length > 0) {
        socket.emit('offline_messages', offlineMessages[userId]);
        delete offlineMessages[userId];
        writeData(OFFLINE_MESSAGES_FILE, offlineMessages);
      }

      // 发送离线群聊消息
      const offlineGroupMessages = readData(OFFLINE_GROUP_MESSAGES_FILE);
      console.log(`[离线消息] 用户 ${userId} 登录，离线群聊消息:`, offlineGroupMessages[userId] ? offlineGroupMessages[userId].length : 0);
      if (offlineGroupMessages[userId] && offlineGroupMessages[userId].length > 0) {
        socket.emit('offline_group_messages', offlineGroupMessages[userId]);
        delete offlineGroupMessages[userId];
        writeData(OFFLINE_GROUP_MESSAGES_FILE, offlineGroupMessages);
      }

      const onlineFriends = friendList.filter((fid) => onlineUsers.has(fid));
      socket.emit('online_friends', onlineFriends);

      const requests = readData(FRIEND_REQUESTS_FILE);
      if (requests[userId]) {
        const pendingRequests = requests[userId].filter((r) => r.status === 'pending');
        if (pendingRequests.length > 0) {
          socket.emit('pending_friend_requests', pendingRequests);
        }
      }
    });

    socket.on('send_message', (data) => {
      const {
        from,
        to,
        content,
        type = 'text',
        fileName,
        fileSize,
        quote,
        caption,
        voteId,
        burnAfterRead,
        burnSeconds,
        mergedCount,
        bubble,
        monopolyRoomId,
        monopolyHostName,
        monopolyPlayerCount,
        monopolyMaxPlayers,
        duration,
        thumbnailUrl
      } = data;

      const friends = readData(FRIENDS_FILE);
      const fromFriends = friends[from] || [];
      const toFriends = friends[to] || [];
      if (!fromFriends.includes(to)) {
        socket.emit('not_friend', { targetId: to, reason: 'you_removed' });
        return;
      }
      if (!toFriends.includes(from)) {
        socket.emit('not_friend', { targetId: to, reason: 'they_removed' });
        return;
      }

      const users = readData(USERS_FILE);
      const fromUser = Object.values(users).find((u) => u.id === from);

      const message = {
        id: uuidv4(),
        from,
        to,
        content,
        type,
        fileName,
        fileSize,
        caption: caption || null,
        quote: quote || null,
        voteId: voteId || null,
        timestamp: Date.now(),
        read: false,
        fromUser: buildFromUser(fromUser),
        burnAfterRead: burnAfterRead ? true : null,
        burnSeconds: burnAfterRead ? burnSeconds || 60 : null,
        burnStart: null,
        mergedCount: mergedCount || null,
        bubble: bubble || null,
        monopolyRoomId: monopolyRoomId || null,
        monopolyHostName: monopolyHostName || null,
        monopolyPlayerCount: monopolyPlayerCount || null,
        monopolyMaxPlayers: monopolyMaxPlayers || null,
        duration: duration || null,
        thumbnailUrl: thumbnailUrl || null,
        magicEffect: type === 'text' && content ? deriveChatMagicEffect(String(content)) : null
      };

      const messages = readData(MESSAGES_FILE);
      const chatKey = [from, to].sort().join('_');

      if (!messages[chatKey]) {
        messages[chatKey] = [];
      }
      messages[chatKey].push(message);
      writeData(MESSAGES_FILE, messages);

      const toSocketId = onlineUsers.get(to);
      if (toSocketId) {
        io.to(toSocketId).emit('new_message', message);
      } else {
        const offlineMsgs = readData(OFFLINE_MESSAGES_FILE);
        if (!offlineMsgs[to]) {
          offlineMsgs[to] = [];
        }
        offlineMsgs[to].push(message);
        writeData(OFFLINE_MESSAGES_FILE, offlineMsgs);
      }

      socket.emit('new_message', message);
      socket.emit('message_sent', { messageId: message.id, timestamp: message.timestamp });

      // 如果是发给 ChatGLM 机器人的私聊消息，自动回复
      if (to === zhipuBot.BOT_USER_ID && type === 'text') {
        console.log(`[Socket] 收到发给 ChatGLM 的私聊消息，准备自动回复`);
        setImmediate(() => {
          zhipuBot.handlePrivateMessage(message, {
            io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers
          }).catch(err => console.error('[Socket] ChatGLM 私聊回复失败:', err));
        });
      }

      // 如果是发给讯飞星火机器人的私聊消息，自动回复
      if (to === sparkBot.BOT_USER_ID && type === 'text') {
        console.log(`[Socket] 收到发给讯飞星火的私聊消息，准备自动回复`);
        setImmediate(() => {
          sparkBot.handlePrivateMessage(message, {
            io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers
          }).catch(err => console.error('[Socket] 讯飞星火私聊回复失败:', err));
        });
      }

      // 如果是发给 Quen 机器人的私聊消息，自动回复
      if (to === quenBot.BOT_USER_ID && type === 'text') {
        console.log(`[Socket] 收到发给 Quen 的私聊消息，准备自动回复`);
        setImmediate(() => {
          quenBot.handlePrivateMessage(message, {
            io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers
          }).catch(err => console.error('[Socket] Quen 私聊回复失败:', err));
        });
      }

      // 如果是发给 MiniMax 机器人的私聊消息，自动回复
      if (to === minimaxBot.BOT_USER_ID && type === 'text') {
        console.log(`[Socket] 收到发给 MiniMax 的私聊消息，准备自动回复`);
        setImmediate(() => {
          minimaxBot.handlePrivateMessage(message, {
            io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers
          }).catch(err => console.error('[Socket] MiniMax 私聊回复失败:', err));
        });
      }

      // 如果是发给 AI画图 机器人的私聊消息，自动回复
      if (to === imageBot.BOT_USER_ID && type === 'text') {
        console.log(`[Socket] 收到发给 AI画图 的私聊消息，准备自动回复`);
        setImmediate(() => {
          imageBot.handlePrivateMessage(message, {
            io, readData, writeData, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers
          }).catch(err => console.error('[Socket] AI画图 私聊回复失败:', err));
        });
      }

    });

    socket.on('recall_message', ({ messageId, from, to }) => {
      const messages = readData(MESSAGES_FILE);
      const chatKey = [from, to].sort().join('_');

      if (messages[chatKey]) {
        const msg = messages[chatKey].find((m) => m.id === messageId);
        if (msg) {
          if (msg.from !== from) {
            socket.emit('recall_failed', { message: '只能撤回自己发送的消息' });
            return;
          }

          const now = Date.now();
          const threeMinutes = 3 * 60 * 1000;
          if (now - msg.timestamp > threeMinutes) {
            socket.emit('recall_failed', { message: '消息发送超过3分钟，无法撤回' });
            return;
          }

          msg.isRecalled = true;
          msg.recallTime = now;
          writeData(MESSAGES_FILE, messages);

          socket.emit('message_recalled', { messageId, chatKey, from, to });
          const toSocketId = onlineUsers.get(to);
          if (toSocketId) {
            io.to(toSocketId).emit('message_recalled', { messageId, chatKey, from, to });
          }
        }
      }
    });

    socket.on('message_read', ({ messageId, from, to }) => {
      const messages = readData(MESSAGES_FILE);
      const chatKey = [from, to].sort().join('_');

      if (messages[chatKey]) {
        const msg = messages[chatKey].find((m) => m.id === messageId);
        if (msg) {
          msg.read = true;
          writeData(MESSAGES_FILE, messages);

          const fromSocketId = onlineUsers.get(from);
          if (fromSocketId) {
            io.to(fromSocketId).emit('message_read_ack', { messageId });
          }
        }
      }
    });

    socket.on('typing', ({ from, to }) => {
      const toSocketId = onlineUsers.get(to);
      if (toSocketId) {
        io.to(toSocketId).emit('friend_typing', { from });
      }
    });

    socket.on('stop_typing', ({ from, to }) => {
      const toSocketId = onlineUsers.get(to);
      if (toSocketId) {
        io.to(toSocketId).emit('friend_stop_typing', { from });
      }
    });

    // 群聊输入状态
    socket.on('group_typing', ({ from, chatType, groupId }) => {
      // 广播给群里的其他成员（除自己外）
      socket.broadcast.emit('group_typing', { from, chatType, groupId });
    });

    socket.on('group_stop_typing', ({ from, chatType, groupId }) => {
      socket.broadcast.emit('group_stop_typing', { from, chatType, groupId });
    });

    socket.on('send_group_message', (data) => {
      console.log('[Socket] 收到 send_group_message:', data.content?.substring(0, 30));
      const {
        from,
        content,
        type = 'text',
        fileName,
        fileSize,
        quote,
        caption,
        voteId,
        burnAfterRead,
        burnSeconds,
        mergedCount,
        bubble,
        duration,
        thumbnailUrl
      } = data;

      const users = readData(USERS_FILE);
      const fromUser = Object.values(users).find((u) => u.id === from);
      console.log('[Socket] 处理群聊消息 from:', from, 'content:', content?.substring(0, 20));

      const message = {
        id: uuidv4(),
        from,
        content,
        type,
        fileName,
        fileSize,
        caption: caption || null,
        quote: quote || null,
        voteId: voteId || null,
        timestamp: Date.now(),
        fromUser: buildFromUser(fromUser),
        burnAfterRead: burnAfterRead ? true : null,
        burnSeconds: burnAfterRead ? burnSeconds || 60 : null,
        burnStart: null,
        mergedCount: mergedCount || null,
        bubble: bubble || null,
        duration: duration || null,
        thumbnailUrl: thumbnailUrl || null,
        magicEffect: type === 'text' && content ? deriveChatMagicEffect(String(content)) : null
      };

      const groupMessages = readData(GROUP_MESSAGES_FILE);
      if (!groupMessages.messages) {
        groupMessages.messages = [];
      }
      groupMessages.messages.push(message);

      if (groupMessages.messages.length > 500) {
        groupMessages.messages = groupMessages.messages.slice(-500);
      }

      writeData(GROUP_MESSAGES_FILE, groupMessages);

      io.emit('group_message', message);

      // 智能解析@提及，支持多机器人分别提问
      (async () => {
        const users = Object.values(readData(USERS_FILE));
        const { mentions, hasBot, isMixed } = parseMentions(content, users);
        
        if (!hasBot) return; // 没有@机器人，直接返回
        
        console.log('[Socket] 解析@提及:', mentions.map(m => ({ 
          target: m.target?.name || m.mentionText, 
          type: m.target?.type,
          question: m.question?.substring(0, 20)
        })));
        
        const botList = [
          { id: 'zhipu_ai_bot', name: 'ChatGLM', bot: zhipuBot },
          { id: 'spark_ai_bot', name: '讯飞星火', bot: sparkBot },
          { id: 'quen_ai_bot', name: 'Quen', bot: quenBot },
          { id: 'minimax_ai_bot', name: 'MiniMax', bot: minimaxBot },
          { id: 'image_ai_bot', name: 'AI画图', bot: imageBot }
        ];
        
        const deps = { io, readData, writeData, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers };
        
        // 先收集所有需要处理的机器人任务
        const botTasks = [];
        for (const { id, name, bot } of botList) {
          const result = shouldHandleMessage(id, content, users);
          if (result.shouldHandle) {
            console.log(`[Socket] ${name}应该回答: "${result.question?.substring(0, 30)}..."`);
            botTasks.push({ id, name, bot, question: result.question, order: botTasks.length });
          }
        }
        
        // 并发执行所有机器人请求
        if (botTasks.length > 0) {
          console.log(`[Socket] 启动 ${botTasks.length} 个机器人并发处理...`);
          
          const results = await Promise.allSettled(
            botTasks.map(async ({ id, name, bot, question, order }) => {
              const startTime = Date.now();
              try {
                const botMessage = { ...message, content: question };
                const handled = await bot.handleGroupMessage(botMessage, deps);
                const duration = Date.now() - startTime;
                console.log(`[Socket] ${name} 完成 (${duration}ms)`);
                return { order, name, handled, duration };
              } catch (err) {
                const duration = Date.now() - startTime;
                console.error(`[Socket] ${name} 处理失败 (${duration}ms):`, err.message || err);
                return { order, name, handled: false, error: err.message, duration };
              }
            })
          );
          
          // 按原始顺序输出结果
          const sortedResults = results
            .map((r, i) => ({ ...r.value, status: r.status }))
            .sort((a, b) => a.order - b.order);
          
          const successCount = sortedResults.filter(r => r.handled).length;
          console.log(`[Socket] 所有机器人处理完成: ${successCount}/${botTasks.length} 成功`);
        }
      })();

      // ========== AI 故事续写（大厅：send_group_message）==========
      (async () => {
        if (type !== 'text' || !content) return;
        try {
          if (!storyGame.isStoryCommand(content)) return;
          const hallKey = storyGame.STORY_HALL_STORAGE_KEY;
          const parsed = storyGame.parseStoryCommand(content);
          if (!parsed || !parsed.opening) {
            await new Promise((r) => setTimeout(r, 1000));
            await sendHallGameMessage(
              `[故事续写]\n\n一行即可，例如：\n故事接龙 长 我在末世打造安全屋\n故事接龙·短·悬疑 林默睁开眼……\n\n短≈800～1200 字、长≈2000～5000 字（最长 5000）；可用空格或 · 接「短/长/悬疑/日常/古风」。\n不要整段复制说明；多行时取第一行指令。`,
              deps
            );
            return;
          }
          const { opening, lengthTier, genre } = parsed;
          if (idiomGame.getGameState(hallKey)) {
            idiomGame.endGame(hallKey);
          }
          if (debateGame.isDebateActive(hallKey)) {
            debateGame.endDebate(hallKey);
          }
          turtleSoupGame.endGame(turtleSoupGame.TURTLE_SOUP_HALL_KEY);
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          const result = storyGame.startStory(hallKey, from, opening, username, { lengthTier, genre });
          if (!result.success) {
            await new Promise((r) => setTimeout(r, 1000));
            await sendHallGameMessage('[故事续写] 开始失败，请重试', deps);
            return;
          }
          storyGame.setStoryTimeout(hallKey, async (gid, story) => {
            let timeoutMsg = `[故事续写已超时]\n\n开头：「${story.opening}」\n\n若已收到正文可忽略本提示。`;
            await sendHallGameMessage(timeoutMsg, deps);
            storyGame.endStory(gid);
          });
          await new Promise((r) => setTimeout(r, 1000));
          await sendHallGameMessage(result.message, deps);
          await new Promise((r) => setTimeout(r, 2000));
          await runStoryChain({ storyKey: hallKey, channel: 'hall' }, deps);
        } catch (err) {
          console.error('[StoryChain] 大厅消息处理异常:', err);
        }
      })();

      // ========== 海龟汤（大厅）==========
      (async () => {
        if (type !== 'text' || !content) return;
        try {
          if (!turtleSoupGame.isTurtleSoupCommand(content)) return;
          const hallSoupKey = turtleSoupGame.TURTLE_SOUP_HALL_KEY;
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          const handled = await handleTurtleSoupLine('hall', hallSoupKey, content, from, username, deps);
          if (!handled) {
            await new Promise((r) => setTimeout(r, 400));
            await sendHallGameMessage('🐢 未识别的海龟汤指令。发送「海龟汤帮助」查看说明。', deps);
          }
        } catch (err) {
          console.error('[TurtleSoup] 大厅处理异常:', err);
        }
      })();

      // ========== 每日一题（大厅）==========
      (async () => {
        if (type !== 'text' || !content || !DAILY_QUIZ_FILE) return;
        try {
          if (!dailyQuizGame.isDailyQuizCommand(content)) return;
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          await handleDailyQuizLine('hall', null, content, from, username, deps);
        } catch (err) {
          console.error('[DailyQuiz] 大厅处理异常:', err);
        }
      })();

      // 为不在线的用户存储离线大厅消息
      const offlineGroupMsgs = readData(OFFLINE_GROUP_MESSAGES_FILE);
      let offlineCount = 0;
      Object.values(users).forEach((user) => {
        if (user.id !== from && !onlineUsers.has(user.id)) {
          if (!offlineGroupMsgs[user.id]) {
            offlineGroupMsgs[user.id] = [];
          }
          offlineGroupMsgs[user.id].push({
            ...message,
            groupType: 'hall'
          });
          offlineCount++;
        }
      });
      writeData(OFFLINE_GROUP_MESSAGES_FILE, offlineGroupMsgs);
      console.log(`[离线消息] 大厅消息存储离线用户: ${offlineCount} 人`);

      socket.emit('group_message_sent', { messageId: message.id, timestamp: message.timestamp });
    });

    socket.on('send_custom_group_message', (data) => {
      const {
        from,
        groupId,
        content,
        type = 'text',
        fileName,
        fileSize,
        quote,
        caption,
        voteId,
        burnAfterRead,
        burnSeconds,
        mergedCount,
        bubble,
        duration,
        thumbnailUrl
      } = data;
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === groupId);
      if (!group || !group.members.includes(from)) return;

      if (group.mutedMembers && group.mutedMembers.includes(from)) {
        const sid = onlineUsers.get(from);
        if (sid) io.to(sid).emit('mute_error', { message: '你已被禁言，无法发送消息' });
        return;
      }

      const users = readData(USERS_FILE);
      const fromUser = Object.values(users).find((u) => u.id === from);
      const message = {
        id: uuidv4(),
        groupId,
        from,
        content,
        type,
        fileName,
        fileSize,
        caption: caption || null,
        quote: quote || null,
        voteId: voteId || null,
        timestamp: Date.now(),
        fromUser: buildFromUser(fromUser),
        burnAfterRead: burnAfterRead ? true : null,
        burnSeconds: burnAfterRead ? burnSeconds || 60 : null,
        burnStart: null,
        mergedCount: mergedCount || null,
        bubble: bubble || null,
        duration: duration || null,
        thumbnailUrl: thumbnailUrl || null,
        magicEffect: type === 'text' && content ? deriveChatMagicEffect(String(content)) : null
      };

      if (!group.messages) group.messages = [];
      group.messages.push(message);
      if (group.messages.length > 500) group.messages = group.messages.slice(-500);
      writeData(CUSTOM_GROUPS_FILE, groups);

      // 先广播用户消息到所有群成员（确保用户消息先显示）
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit('custom_group_message', message);
        }
      });

      // ========== 成语接龙游戏处理 ==========
      (async () => {
        // 检查是否是"AI辩论大厅"群（群名包含"AI辩论"）
        const isDebateGroup = group.name && group.name.includes('AI辩论');
        if (!isDebateGroup || type !== 'text') return;
        
        // 检查是否是状态查询命令
        if (idiomGame.isStatusCommand(content)) {
          const status = idiomGame.getGameStatus(groupId);
          if (status) {
            await new Promise(resolve => setTimeout(resolve, 500));
            await sendGameMessage(groupId, status.message, deps);
          } else {
            await new Promise(resolve => setTimeout(resolve, 500));
            await sendGameMessage(groupId, '🎮 当前没有进行中的成语接龙游戏\n发送四字成语开始游戏！', deps);
          }
          return;
        }
        
        if (idiomGame.isIdiomGameCommand(content)) {
          const idiom = idiomGame.extractIdiom(content);
          
          if (!idiom) {
            // 发送提示消息
            await new Promise(resolve => setTimeout(resolve, 1000));
            await sendGameMessage(groupId, '🎮 成语接龙游戏\n请发送四字成语开始游戏，例如：成语接龙 一心一意', deps);
            return;
          }
          
          if (!idiomGame.isValidIdiom(idiom)) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            await sendGameMessage(groupId, `❌ 「${idiom}」不是有效的四字成语，请重新输入。`, deps);
            return;
          }
          
          // 开始或继续游戏，传递用户名用于排行榜
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          const result = idiomGame.startOrContinueGame(groupId, from, idiom, username);
          
          if (!result.valid) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            await sendGameMessage(groupId, result.message, deps);
            return;
          }
          
          // 设置游戏超时定时器
          idiomGame.setGameTimeout(groupId, async (gid, game) => {
            // 游戏超时结束回调
            const stats = idiomGame.getGameStats(game);
            let timeoutMsg = `⏰ 游戏已结束！5分钟无操作\n\n📊 本局共接龙 ${game.usedIdioms.length} 个成语`;
            if (stats) {
              timeoutMsg += '\n\n🏆 最终排名:\n' + stats;
            }
            await sendGameMessage(gid, timeoutMsg, deps);
            idiomGame.endGame(gid);
          });
          
          // 发送确认消息
          const lastChar = idiomGame.getLastChar(idiom);
          await new Promise(resolve => setTimeout(resolve, 1000));
          
          let confirmMsg = `✅ 成语接龙：「${idiom}」→ 下一个以「${lastChar}」开头`;
          if (result.isNewGame) {
            confirmMsg += '\n\n💡 提示: 发送「/游戏状态」可查看当前进度和排行榜';
          }
          await sendGameMessage(groupId, confirmMsg, deps);
          
          // 延迟后让AI依次接龙
          await runBotIdiomChain(groupId, deps);
        }
      })();

      // ========== AI辩论赛游戏处理 ==========
      (async () => {
        // 检查是否是"AI辩论大厅"群（群名包含"AI辩论"）
        const isDebateGroup = group.name && group.name.includes('AI辩论');
        if (!isDebateGroup || type !== 'text') return;
        
        // 检查是否是辩论赛指令
        if (debateGame.isDebateCommand(content)) {
          const parsed = debateGame.parseDebateCommand(content);
          
          if (!parsed || !parsed.topic) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            await sendGameMessage(groupId, `[AI 1v1 辩论赛 - 评委制]\n\n使用说明：\n1. 随机对战：辩论赛 [辩题]\n2. 指定正方：辩论赛 ChatGLM [辩题]\n3. 指定双方：辩论赛 ChatGLM vs 讯飞星火 [辩题]\n\n可选AI：ChatGLM、Quen、讯飞星火、MiniMax\n\n辩论流程：\n1. 立论阶段 - 双方阐述核心观点\n2. 自由辩论 - 5轮交锋，互相反驳\n3. 总结陈词 - 双方总结论点\n4. 评委裁决 - AI评委打分并宣布胜者\n\n示例：\n- 辩论赛 人工智能是否会取代人类工作\n- 辩论赛 ChatGLM vs MiniMax 大学生应该谈恋爱吗`, deps);
            return;
          }
          
          const { topic, proId, conId } = parsed;
          
          // 结束可能进行中的成语接龙
          if (idiomGame.getGameState(groupId)) {
            idiomGame.endGame(groupId);
          }
          
          // 开始1v1辩论赛
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          const result = debateGame.startDebate(groupId, from, topic, username, proId, conId);
          
          if (!result.success) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            await sendGameMessage(groupId, '❌ 辩论赛开始失败，请重试', deps);
            return;
          }
          
          // 设置游戏超时定时器（15分钟）
          debateGame.setDebateTimeout(groupId, async (gid, debate) => {
            let timeoutMsg = `[辩论赛已超时结束]\n\n辩题：「${debate.topic}」`;
            timeoutMsg += `\n正方：${debate.pro.name}`;
            timeoutMsg += `\n反方：${debate.con.name}`;
            timeoutMsg += `\n评委：${debate.judge.name}`;
            await sendGameMessage(gid, timeoutMsg, deps);
            debateGame.endDebate(gid);
          });
          
          // 发送开场消息
          await new Promise(resolve => setTimeout(resolve, 1000));
          await sendGameMessage(groupId, result.message, deps);
          
          // 延迟后开始辩论
          await new Promise(resolve => setTimeout(resolve, 2000));
          await runDebateRound(groupId, deps);
        }
      })();

      // ========== AI 故事续写（通义单次成篇；任意自定义群可用）==========
      (async () => {
        if (type !== 'text') return;
        try {
        // 检查是否是故事接龙指令
        if (storyGame.isStoryCommand(content)) {
          const parsed = storyGame.parseStoryCommand(content);
          
          if (!parsed || !parsed.opening) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            await sendGameMessage(groupId, `[故事续写]\n\n一行即可，例如：\n故事接龙 长 我在末世打造安全屋\n故事接龙·短·悬疑 林默睁开眼……\n\n短≈800～1200 字、长≈2000～5000 字（最长 5000）；可用空格或 · 接「短/长/悬疑/日常/古风」。\n不要整段复制说明；多行时取第一行指令。`, deps);
            return;
          }
          
          const { opening, lengthTier, genre } = parsed;
          
          // 结束可能进行中的其他游戏
          if (idiomGame.getGameState(groupId)) {
            idiomGame.endGame(groupId);
          }
          if (debateGame.isDebateActive(groupId)) {
            debateGame.endDebate(groupId);
          }
          turtleSoupGame.endGame(groupId);
          
          // 开始故事接龙
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          const result = storyGame.startStory(groupId, from, opening, username, { lengthTier, genre });
          
          if (!result.success) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            await sendGameMessage(groupId, '[故事接龙] 开始失败，请重试', deps);
            return;
          }
          
          // 设置游戏超时定时器（30 分钟，与 storyGame 内一致）
          storyGame.setStoryTimeout(groupId, async (gid, story) => {
            let timeoutMsg = `[故事续写已超时]\n\n开头：「${story.opening}」\n\n若已收到正文可忽略本提示。`;
            await sendGameMessage(gid, timeoutMsg, deps);
            storyGame.endStory(gid);
          });
          
          // 发送开场消息
          await new Promise(resolve => setTimeout(resolve, 1000));
          await sendGameMessage(groupId, result.message, deps);
          
          // 延迟后开始故事接龙
          await new Promise(resolve => setTimeout(resolve, 2000));
          await runStoryChain({ storyKey: groupId, channel: 'custom', groupId }, deps);
        }
        } catch (err) {
          console.error('[StoryChain] 群消息处理异常:', err);
        }
      })();

      // ========== 海龟汤（任意自建群）==========
      (async () => {
        if (type !== 'text' || !content) return;
        try {
          if (!turtleSoupGame.isTurtleSoupCommand(content)) return;
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          const handled = await handleTurtleSoupLine('custom', groupId, content, from, username, deps);
          if (!handled) {
            await new Promise((r) => setTimeout(r, 400));
            await sendGameMessage(groupId, '🐢 未识别的海龟汤指令。发送「海龟汤帮助」查看说明。', deps);
          }
        } catch (err) {
          console.error('[TurtleSoup] 自建群处理异常:', err);
        }
      })();

      // ========== 每日一题（任意自建群）==========
      (async () => {
        if (type !== 'text' || !content || !DAILY_QUIZ_FILE) return;
        try {
          if (!dailyQuizGame.isDailyQuizCommand(content)) return;
          const username = fromUser?.nickname || fromUser?.username || '未知用户';
          await handleDailyQuizLine('custom', groupId, content, from, username, deps);
        } catch (err) {
          console.error('[DailyQuiz] 自建群处理异常:', err);
        }
      })();

      // 智能解析@提及，支持多机器人分别提问（自定义群聊）
      (async () => {
        const users = Object.values(readData(USERS_FILE));
        const { mentions, hasBot } = parseMentions(content, users);
        
        if (!hasBot) return;
        
        const botList = [
          { id: 'zhipu_ai_bot', name: 'ChatGLM', bot: zhipuBot },
          { id: 'spark_ai_bot', name: '讯飞星火', bot: sparkBot },
          { id: 'quen_ai_bot', name: 'Quen', bot: quenBot },
          { id: 'minimax_ai_bot', name: 'MiniMax', bot: minimaxBot },
          { id: 'image_ai_bot', name: 'AI画图', bot: imageBot }
        ];
        
        const deps = { io, readData, writeData, GROUP_MESSAGES_FILE, CUSTOM_GROUPS_FILE, onlineUsers };
        
        // 先收集所有需要处理的机器人任务
        const botTasks = [];
        for (const { id, name, bot } of botList) {
          const result = shouldHandleMessage(id, content, users);
          if (result.shouldHandle) {
            console.log(`[Socket] 群${groupId} ${name}应该回答: "${result.question?.substring(0, 30)}..."`);
            botTasks.push({ id, name, bot, question: result.question, order: botTasks.length });
          }
        }
        
        // 并发执行所有机器人请求
        if (botTasks.length > 0) {
          console.log(`[Socket] 群${groupId} 启动 ${botTasks.length} 个机器人并发处理...`);
          
          const results = await Promise.allSettled(
            botTasks.map(async ({ id, name, bot, question, order }) => {
              const startTime = Date.now();
              try {
                const botMessage = { ...message, content: question };
                const handled = await bot.handleGroupMessage(botMessage, deps);
                const duration = Date.now() - startTime;
                console.log(`[Socket] 群${groupId} ${name} 完成 (${duration}ms)`);
                return { order, name, handled, duration };
              } catch (err) {
                const duration = Date.now() - startTime;
                console.error(`[Socket] 群${groupId} ${name} 处理失败 (${duration}ms):`, err.message || err);
                return { order, name, handled: false, error: err.message, duration };
              }
            })
          );
          
          // 按原始顺序输出结果
          const sortedResults = results
            .map((r, i) => ({ ...r.value, status: r.status }))
            .sort((a, b) => a.order - b.order);
          
          const successCount = sortedResults.filter(r => r.handled).length;
          console.log(`[Socket] 群${groupId} 所有机器人处理完成: ${successCount}/${botTasks.length} 成功`);
        }
      })();

      // 为不在线的群成员存储离线消息
      const offlineGroupMsgs = readData(OFFLINE_GROUP_MESSAGES_FILE);
      let offlineCount = 0;
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (!sid && memberId !== from) {
          // 用户不在线，存储离线消息
          if (!offlineGroupMsgs[memberId]) {
            offlineGroupMsgs[memberId] = [];
          }
          offlineGroupMsgs[memberId].push({
            ...message,
            groupType: 'custom',
            groupName: group.name
          });
          offlineCount++;
        }
      });
      writeData(OFFLINE_GROUP_MESSAGES_FILE, offlineGroupMsgs);
      if (offlineCount > 0) {
        console.log(`[离线消息] 群 ${groupId} 消息存储离线用户: ${offlineCount} 人`);
      }

      socket.emit('custom_group_message_sent', { messageId: message.id });
    });

    socket.on('send_interact_effect', ({ from, to, effect }) => {
      const users = readData(USERS_FILE);
      const fromUser = Object.values(users).find((u) => u.id === from);
      if (!fromUser || (fromUser.likes || []).length < 90) return;
      const toSocket = onlineUsers.get(to);
      if (toSocket) {
        io.to(toSocket).emit('receive_interact_effect', {
          effect,
          fromName: fromUser.nickname || fromUser.username
        });
      }
    });

    socket.on('god_group_enter', ({ userId, groupId, groupType, entrance: clientEntrance }) => {
      const users = readData(USERS_FILE);
      const user = Object.values(users).find((u) => u.id === userId);
      if (!user) return;
      
      // 优先使用客户端传来的入场特效，否则从商城系统读取
      let entrance = clientEntrance || '';
      if (!entrance) {
        try {
          const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
          const inventory = inventoryData.user_inventory[userId];
          if (inventory) {
            entrance = inventory.active_entrance || '';
          }
        } catch (e) {
          // 回退到旧数据
          entrance = (user.godSettings && user.godSettings.entrance) || '';
        }
      }
      
      // 没有装备入场特效则不广播
      if (!entrance) return;
      
      const nickname = user.nickname || user.username;
      const avatar = user.avatar || '';
      const payload = { userId, nickname, entrance, avatar, groupId, groupType };

      if (groupType === 'hall') {
        socket.broadcast.emit('god_group_entrance', payload);
      } else if (groupType === 'custom' && groupId) {
        const grps = readData(CUSTOM_GROUPS_FILE);
        const grp = (grps.list || []).find((g) => g.id === groupId);
        if (grp) {
          grp.members.forEach((memberId) => {
            if (memberId !== userId) {
              const sid = onlineUsers.get(memberId);
              if (sid) io.to(sid).emit('god_group_entrance', payload);
            }
          });
        }
      }
    });

    // 拍一拍
    socket.on('nudge', (data) => {
      const { from, to, fromName, type } = data;
      
      if (type === 'nudge') {
        const toSocketId = onlineUsers.get(to);
        if (toSocketId) {
          io.to(toSocketId).emit('nudge_received', { from, fromName });
        }
      }
    });

    socket.on('recall_group_message', ({ messageId, userId, groupType, groupId }) => {
      const now = Date.now();
      const threeMinutes = 3 * 60 * 1000;

      if (groupType === 'hall') {
        const gm = readData(GROUP_MESSAGES_FILE);
        const msg = (gm.messages || []).find((m) => m.id === messageId);
        if (!msg) return socket.emit('recall_failed', { message: '消息不存在' });
        if (msg.from !== userId) return socket.emit('recall_failed', { message: '只能撤回自己的消息' });
        if (now - msg.timestamp > threeMinutes) return socket.emit('recall_failed', { message: '超过3分钟无法撤回' });
        msg.isRecalled = true;
        writeData(GROUP_MESSAGES_FILE, gm);
        io.emit('group_message_recalled', {
          messageId,
          groupType: 'hall',
          fromName: (msg.fromUser && msg.fromUser.nickname) || '成员'
        });
      } else if (groupType === 'custom' && groupId) {
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === groupId);
        if (!group) return;
        const msg = (group.messages || []).find((m) => m.id === messageId);
        if (!msg) return socket.emit('recall_failed', { message: '消息不存在' });
        if (msg.from !== userId) return socket.emit('recall_failed', { message: '只能撤回自己的消息' });
        if (now - msg.timestamp > threeMinutes) return socket.emit('recall_failed', { message: '超过3分钟无法撤回' });
        msg.isRecalled = true;
        writeData(CUSTOM_GROUPS_FILE, groups);
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('group_message_recalled', {
              messageId,
              groupType: 'custom',
              groupId,
              fromName: (msg.fromUser && msg.fromUser.nickname) || '成员'
            });
          }
        });
      }
    });

    socket.on('notify_friend_removed', ({ from, to, fromName }) => {
      const toSocket = onlineUsers.get(to);
      if (toSocket) {
        io.to(toSocket).emit('friend_removed_you', { byId: from, byName: fromName });
      }
    });

    socket.on('broadcast_edit', ({ chatType, chatId, messageId, newContent, from }) => {
      if (chatType === 'pm') {
        const toSocket = onlineUsers.get(chatId);
        if (toSocket) io.to(toSocket).emit('message_edited', { messageId, newContent, chatType, chatId: from });
      } else if (chatType === 'hall') {
        io.emit('message_edited', { messageId, newContent, chatType });
      } else if (chatType === 'cg') {
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === chatId);
        if (group) {
          group.members.forEach((mid) => {
            const sid = onlineUsers.get(mid);
            if (sid) io.to(sid).emit('message_edited', { messageId, newContent, chatType, chatId });
          });
        }
      }
    });

    socket.on('broadcast_reaction', ({ chatType, chatId, messageId, emoji, reactions, from }) => {
      if (chatType === 'pm') {
        const toSocket = onlineUsers.get(chatId);
        if (toSocket) io.to(toSocket).emit('reaction_updated', { messageId, emoji, reactions });
        if (chatId !== from) {
          socket.emit('reaction_updated', { messageId, emoji, reactions });
        }
      } else if (chatType === 'hall') {
        io.emit('reaction_updated', { messageId, emoji, reactions });
      } else if (chatType === 'cg') {
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === chatId);
        if (group) {
          group.members.forEach((mid) => {
            const sid = onlineUsers.get(mid);
            if (sid) io.to(sid).emit('reaction_updated', { messageId, emoji, reactions });
          });
        }
      }
    });

    socket.on('set_burn', ({ from, to, messageId, seconds }) => {
      const messages = readData(MESSAGES_FILE);
      const chatKey = [from, to].sort().join('_');
      const msgs = messages[chatKey] || [];
      const msg = msgs.find((m) => m.id === messageId);
      if (!msg) return;
      if (msg.from !== from) return;

      msg.burnAfterRead = true;
      msg.burnSeconds = seconds;
      msg.burnStart = null;
      writeData(MESSAGES_FILE, messages);

      socket.emit('burn_marked', { messageId, seconds });
      const toSocket = onlineUsers.get(to);
      if (toSocket) io.to(toSocket).emit('burn_marked', { messageId, seconds });
    });

    socket.on('burn_read', ({ from, to, messageId }) => {
      const messages = readData(MESSAGES_FILE);
      const chatKey = [from, to].sort().join('_');
      const msgs = messages[chatKey] || [];
      const msg = msgs.find((m) => m.id === messageId);
      if (msg && msg.burnAfterRead && !msg.isBurned) {
        const seconds = msg.burnSeconds || 60;
        if (!msg.burnStart) {
          msg.burnStart = Date.now();
          writeData(MESSAGES_FILE, messages);
        }
        const readerSocket = onlineUsers.get(from);
        const senderSocket = onlineUsers.get(to);
        if (readerSocket) io.to(readerSocket).emit('burn_countdown', { messageId, seconds });
        if (senderSocket) io.to(senderSocket).emit('burn_countdown', { messageId, seconds });
        return;
      }

      const groupMsgsData = readData(GROUP_MESSAGES_FILE);
      const gmsgs = groupMsgsData.messages || [];
      const gmsg = gmsgs.find((m) => m.id === messageId);
      if (gmsg && gmsg.burnAfterRead && !gmsg.isBurned) {
        const seconds = gmsg.burnSeconds || 60;
        if (!gmsg.burnStart) {
          gmsg.burnStart = Date.now();
          writeData(GROUP_MESSAGES_FILE, groupMsgsData);
        }
        io.emit('burn_countdown', { messageId, seconds });
        return;
      }

      const groupsData = readData(CUSTOM_GROUPS_FILE);
      const group = (groupsData.list || []).find((g) => (g.messages || []).some((m) => m.id === messageId));
      if (group) {
        const msgObj = (group.messages || []).find((m) => m.id === messageId);
        if (msgObj && msgObj.burnAfterRead && !msgObj.isBurned) {
          const seconds = msgObj.burnSeconds || 60;
          if (!msgObj.burnStart) {
            msgObj.burnStart = Date.now();
            writeData(CUSTOM_GROUPS_FILE, groupsData);
          }
          (group.members || []).forEach((memberId) => {
            const sid = onlineUsers.get(memberId);
            if (sid) io.to(sid).emit('burn_countdown', { messageId, seconds });
          });
        }
      }
    });

    socket.on('burn_now', ({ messageId, peerId }) => {
      const userId = socketToUser.get(socket.id);
      if (!userId) return;
      const messages = readData(MESSAGES_FILE);
      const chatKey = [userId, peerId].sort().join('_');
      const msgs = messages[chatKey] || [];
      const msg = msgs.find((m) => m.id === messageId);
      if (!msg || msg.isBurned) return;

      msg.isBurned = true;
      msg.content = '[该消息已销毁]';
      writeData(MESSAGES_FILE, messages);

      [userId, peerId].forEach((uid) => {
        const sid = onlineUsers.get(uid);
        if (sid) io.to(sid).emit('message_burned', { messageId, chatKey });
      });
    });

    socket.on('burn_now_group', ({ messageId }) => {
      const gdata = readData(GROUP_MESSAGES_FILE);
      const gmsgs = gdata.messages || [];
      const gidx = gmsgs.findIndex((m) => m.id === messageId);
      if (gidx !== -1) {
        const gm = gmsgs[gidx];
        if (!gm.isBurned) {
          gm.isBurned = true;
          gm.content = '[该消息已销毁]';
          writeData(GROUP_MESSAGES_FILE, gdata);
          io.emit('message_burned', { messageId });
        }
        return;
      }

      const groups = readData(CUSTOM_GROUPS_FILE);
      const grp = (groups.list || []).find((g) => (g.messages || []).some((m) => m.id === messageId));
      if (grp) {
        const msgObj = (grp.messages || []).find((m) => m.id === messageId);
        if (msgObj && !msgObj.isBurned) {
          msgObj.isBurned = true;
          msgObj.content = '[该消息已销毁]';
          writeData(CUSTOM_GROUPS_FILE, groups);
          (grp.members || []).forEach((uid) => {
            const sid = onlineUsers.get(uid);
            if (sid) io.to(sid).emit('message_burned', { messageId });
          });
        }
      }
    });

    socket.on('broadcast_burn', () => {});

    // 红包被抢通知 - 私聊
    socket.on('red_packet_grabbed_notify', (data) => {
      const { packetId, chatId, remainingCount, isGrabbed, grabbedBy } = data;
      try {
        const chatIdWithoutPrefix = chatId.replace('pm_', '');
        const userIds = chatIdWithoutPrefix.split('_');
        
        userIds.forEach(userId => {
          const socketId = onlineUsers.get(userId);
          if (socketId) {
            io.to(socketId).emit('red_packet_grabbed', {
              packetId,
              remainingCount,
              isGrabbed,
              grabbedBy
            });
          }
        });
      } catch (error) {
        console.error('红包被抢通知失败:', error);
      }
    });

    // 大厅红包被抢通知
    socket.on('hall_red_packet_grabbed_notify', (data) => {
      const { packetId, remainingCount, isGrabbed, grabbedBy } = data;
      io.emit('hall_red_packet_grabbed', {
        packetId,
        remainingCount,
        isGrabbed,
        grabbedBy
      });
    });

    // 群红包被抢通知
    socket.on('group_red_packet_grabbed_notify', (data) => {
      const { packetId, chatId, remainingCount, isGrabbed, grabbedBy } = data;
      try {
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find(g => g.id === chatId);
        
        if (group && group.members) {
          group.members.forEach(memberId => {
            const socketId = onlineUsers.get(memberId);
            if (socketId) {
              io.to(socketId).emit('group_red_packet_grabbed', {
                packetId,
                remainingCount,
                isGrabbed,
                grabbedBy
              });
            }
          });
        }
      } catch (error) {
        console.error('群红包被抢通知失败:', error);
      }
    });

    socket.on('disconnect', () => {
      const userId = socketToUser.get(socket.id);

      if (userId) {
        onlineUsers.delete(userId);
        socketToUser.delete(socket.id);

        const friends = readData(FRIENDS_FILE);
        const friendList = friends[userId] || [];

        friendList.forEach((friendId) => {
          const friendSocketId = onlineUsers.get(friendId);
          if (friendSocketId) {
            io.to(friendSocketId).emit('friend_offline', { userId });
          }
        });

        io.emit('user_status_change', { userId, online: false });
      }

      console.log('用户断开连接:', socket.id);
    });

    // 注册大富翁游戏Socket处理
    const { registerMonopolySocket } = require('./monopolySocket');
    registerMonopolySocket(io, socket, { readData, writeData, onlineUsers });
  });

  // 每 30 秒扫描一次，销毁已到期的阅后即焚消息（私聊）
  setInterval(() => {
    const now = Date.now();
    const messages = readData(MESSAGES_FILE);
    let changed = false;

    Object.keys(messages).forEach((chatKey) => {
      const msgs = messages[chatKey];
      if (!Array.isArray(msgs)) return;
      msgs.forEach((msg) => {
        if (
          msg.burnAfterRead &&
          msg.burnStart &&
          !msg.isBurned &&
          now >= msg.burnStart + (msg.burnSeconds || 60) * 1000
        ) {
          msg.isBurned = true;
          msg.content = '[该消息已销毁]';
          changed = true;

          const [userA, userB] = chatKey.split('_');
          [userA, userB].forEach((uid) => {
            const sid = onlineUsers.get(uid);
            if (sid) io.to(sid).emit('message_burned', { messageId: msg.id, chatKey });
          });
        }
      });
    });

    if (changed) writeData(MESSAGES_FILE, messages);
  }, 30 * 1000);

  // ========== 成语接龙游戏辅助函数 ==========
  
  // 发送游戏消息
  async function sendGameMessage(groupId, content, deps) {
    const { readData, writeData, CUSTOM_GROUPS_FILE } = deps;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return;
    
    // 使用外部作用域的 io 和 onlineUsers
    
    const { v4: uuidv4 } = require('uuid');
    const botUser = {
      id: 'system_game_bot',
      username: '游戏主持人',
      nickname: '🎮 游戏主持人',
      avatar: '/uploads/game-avatar.svg',
      isBot: true
    };
    
    const message = {
      id: uuidv4(),
      groupId,
      from: 'system_game_bot',
      content,
      type: 'text',
      timestamp: Date.now(),
      fromUser: botUser,
      isBotMessage: true,
      isGameMessage: true
    };
    
    if (!group.messages) group.messages = [];
    group.messages.push(message);
    if (group.messages.length > 500) group.messages = group.messages.slice(-500);
    writeData(CUSTOM_GROUPS_FILE, groups);
    
    // 广播给所有群成员
    group.members.forEach((memberId) => {
      const sid = onlineUsers.get(memberId);
      if (sid) {
        io.to(sid).emit('custom_group_message', message);
      }
    });
  }

  /** 大厅广场游戏提示（写入 GROUP_MESSAGES_FILE 并广播 group_message） */
  async function sendHallGameMessage(content, deps) {
    const { readData, writeData, GROUP_MESSAGES_FILE } = deps;
    const groupMessages = readData(GROUP_MESSAGES_FILE);
    if (!groupMessages.messages) groupMessages.messages = [];

    const { v4: uuidv4 } = require('uuid');
    const botUser = {
      id: 'system_game_bot',
      username: '游戏主持人',
      nickname: '🎮 游戏主持人',
      avatar: '/uploads/game-avatar.svg',
      isBot: true
    };

    const message = {
      id: uuidv4(),
      from: 'system_game_bot',
      content,
      type: 'text',
      timestamp: Date.now(),
      fromUser: botUser,
      isBotMessage: true,
      isGameMessage: true
    };

    groupMessages.messages.push(message);
    if (groupMessages.messages.length > 500) {
      groupMessages.messages = groupMessages.messages.slice(-500);
    }
    writeData(GROUP_MESSAGES_FILE, groupMessages);
    io.emit('group_message', message);
  }

  /**
   * 海龟汤：channel=hall|custom，storageKey=群 id 或大厅内部键
   * @returns {Promise<boolean>} 是否已消费本条消息（含未知子指令的提示）
   */
  async function handleTurtleSoupLine(channel, storageKey, content, from, username, deps) {
    const send =
      channel === 'hall'
        ? (msg) => sendHallGameMessage(msg, deps)
        : (msg) => sendGameMessage(storageKey, msg, deps);

    if (turtleSoupGame.isHelpCommand(content)) {
      await new Promise((r) => setTimeout(r, 400));
      await send(turtleSoupGame.buildHelpMessage());
      return true;
    }

    if (turtleSoupGame.isEndCommand(content)) {
      if (turtleSoupGame.isActive(storageKey)) {
        turtleSoupGame.endGame(storageKey);
        await new Promise((r) => setTimeout(r, 400));
        await send('🐢 海龟汤已结束。发送「海龟汤」可再开一局。');
      }
      return true;
    }

    if (turtleSoupGame.isRevealCommand(content)) {
      const g = turtleSoupGame.getGame(storageKey);
      await new Promise((r) => setTimeout(r, 400));
      if (!g || g.phase !== 'playing') {
        await send('🐢 当前没有进行中的海龟汤。发送「海龟汤」开局。');
        return true;
      }
      const msg = turtleSoupGame.formatReveal(g);
      turtleSoupGame.endGame(storageKey);
      await send(msg);
      return true;
    }

    const presetOp = turtleSoupGame.parsePresetStart(content.trim());
    if (presetOp && presetOp.listOnly) {
      await new Promise((r) => setTimeout(r, 400));
      await send(turtleSoupGame.buildPresetListMessage());
      return true;
    }

    const question = turtleSoupGame.parseQuestion(content);
    if (question) {
      await new Promise((r) => setTimeout(r, 300));
      if (!turtleSoupGame.isActive(storageKey)) {
        await send('🐢 暂无进行中的海龟汤。请先发送「海龟汤」开局。');
        return true;
      }
      const g = turtleSoupGame.getGame(storageKey);
      if (g.questionCount >= turtleSoupGame.MAX_QUESTIONS) {
        await send('🐢 本局提问次数已达上限，请「海龟汤揭秘」或「海龟汤结束」。');
        return true;
      }
      try {
        const ans = await turtleSoupGame.answerQuestionAI(g.surface, g.bottom, question);
        g.questionCount += 1;
        g.log.push({ q: question, a: ans, t: Date.now() });
        await send(`🐢【答复】${ans}\n（第 ${g.questionCount} 问）`);
      } catch (e) {
        await send(`🐢 主持判题失败：${e.message || e}`);
      }
      return true;
    }

    const guess = turtleSoupGame.parseGuess(content);
    if (guess) {
      await new Promise((r) => setTimeout(r, 300));
      if (!turtleSoupGame.isActive(storageKey)) {
        await send('🐢 暂无进行中的海龟汤。');
        return true;
      }
      const g = turtleSoupGame.getGame(storageKey);
      try {
        const { verdict, hint } = await turtleSoupGame.judgeGuessAI(g.surface, g.bottom, guess);
        if (verdict === '对') {
          const revel = turtleSoupGame.formatReveal(g);
          turtleSoupGame.endGame(storageKey);
          await send(`🐢【猜中】\n\n${revel}`);
        } else {
          let line = `🐢【判断】${verdict}`;
          if (hint) line += `\n💡 ${hint}`;
          await send(line);
        }
      } catch (e) {
        await send(`🐢 判断失败：${e.message || e}`);
      }
      return true;
    }

    if (turtleSoupGame.isStartAICommand(content)) {
      storyGame.endStory(storageKey);
      if (idiomGame.getGameState(storageKey)) idiomGame.endGame(storageKey);
      if (debateGame.isDebateActive(storageKey)) debateGame.endDebate(storageKey);
      turtleSoupGame.endGame(storageKey);
      await new Promise((r) => setTimeout(r, 500));
      await send('🐢 通义正在命题，请稍候…');
      const gen = await turtleSoupGame.generatePuzzleByAI();
      let result;
      if (gen.surface && gen.bottom) {
        result = turtleSoupGame.startGameFromAI(storageKey, from, username, {
          title: gen.title || 'AI 命题',
          surface: gen.surface,
          bottom: gen.bottom
        });
        if (gen.error) {
          result.message = `（${gen.error}）\n\n${result.message}`;
        }
      } else {
        result = turtleSoupGame.startGame(storageKey, from, username, {});
        if (gen.error) {
          result.message = `（${gen.error}）\n\n${result.message}`;
        }
      }
      turtleSoupGame.setGameTimeout(storageKey, async () => {
        await send('⏰ 海龟汤已超时自动结束。需要汤底请在新一局中使用「海龟汤揭秘」（本局已关闭）。');
      });
      await new Promise((r) => setTimeout(r, 400));
      await send(result.message);
      return true;
    }

    if (presetOp && presetOp.invalidIndex) {
      await new Promise((r) => setTimeout(r, 400));
      await send(`🐢 题库编号无效。请发「海龟汤题库」查看 1～${turtleSoupGame.PRESETS.length}。`);
      return true;
    }

    if (presetOp && presetOp.presetIndex != null) {
      storyGame.endStory(storageKey);
      if (idiomGame.getGameState(storageKey)) idiomGame.endGame(storageKey);
      if (debateGame.isDebateActive(storageKey)) debateGame.endDebate(storageKey);
      turtleSoupGame.endGame(storageKey);
      const result = turtleSoupGame.startGame(storageKey, from, username, { presetIndex: presetOp.presetIndex });
      turtleSoupGame.setGameTimeout(storageKey, async () => {
        await send('⏰ 海龟汤已超时自动结束。');
      });
      await new Promise((r) => setTimeout(r, 600));
      await send(result.message);
      return true;
    }

    if (turtleSoupGame.isBareStartCommand(content)) {
      storyGame.endStory(storageKey);
      if (idiomGame.getGameState(storageKey)) idiomGame.endGame(storageKey);
      if (debateGame.isDebateActive(storageKey)) debateGame.endDebate(storageKey);
      turtleSoupGame.endGame(storageKey);
      const result = turtleSoupGame.startGame(storageKey, from, username, {});
      turtleSoupGame.setGameTimeout(storageKey, async () => {
        await send('⏰ 海龟汤已超时自动结束。');
      });
      await new Promise((r) => setTimeout(r, 600));
      await send(result.message);
      return true;
    }

    return false;
  }

  /**
   * 每日一题：大厅 channel=hall 时 storageKey 忽略；自建群传 groupId
   */
  async function handleDailyQuizLine(channel, storageKey, content, from, username, depsInner) {
    const send =
      channel === 'hall'
        ? (msg) => sendHallGameMessage(msg, depsInner)
        : (msg) => sendGameMessage(storageKey, msg, depsInner);
    const file = depsInner.DAILY_QUIZ_FILE;
    if (!file) return;
    const msg = dailyQuizGame.handleMessage(content, from, username, {
      readData,
      writeData,
      dailyQuizFile: file,
      usersFile: USERS_FILE
    });
    if (msg == null) return;
    await new Promise((r) => setTimeout(r, 400));
    await send(msg);
  }
  
  // AI 成语接龙链
  async function runBotIdiomChain(groupId, deps) {
    const { readData, writeData, CUSTOM_GROUPS_FILE } = deps;
    // 使用外部作用域的 io 和 onlineUsers
    const botList = [
      { id: 'zhipu_ai_bot', name: 'ChatGLM', bot: zhipuBot },
      { id: 'spark_ai_bot', name: '讯飞星火', bot: sparkBot },
      { id: 'quen_ai_bot', name: 'Quen', bot: quenBot },
      { id: 'minimax_ai_bot', name: 'MiniMax', bot: minimaxBot }
    ];
    
    // 最多让AI接龙10轮
    for (let round = 0; round < 10; round++) {
      const game = idiomGame.getGameState(groupId);
      if (!game) break;
      
      // 获取当前应该接龙的AI
      const botInfo = idiomGame.getNextBot(groupId);
      if (!botInfo) break;
      
      // 发送"思考中"提示给所有群成员
      const thinkingId = `thinking_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const users = readData(USERS_FILE);
      const botUser = Object.values(users).find((u) => u.id === botInfo.id);
      
      // 先获取群组成员
      const groupsForThinking = readData(CUSTOM_GROUPS_FILE);
      const groupForThinking = (groupsForThinking.list || []).find((g) => g.id === groupId);
      
      if (groupForThinking) {
        const thinkingMsg = {
          id: thinkingId,
          groupId,
          from: botInfo.id,
          type: 'thinking',
          timestamp: Date.now(),
          fromUser: {
            id: botInfo.id,
            username: botUser?.username || botInfo.name,
            nickname: botUser?.nickname || botInfo.name,
            avatar: botUser?.avatar || '/uploads/default-bot.svg',
            isBot: true
          },
          isBotMessage: true,
          thinkingContent: '🤔 正在思考中...'
        };
        
        // 广播思考中状态
        groupForThinking.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('custom_group_message', thinkingMsg);
          }
        });
      }
      
      // 延迟一下，模拟思考时间
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // AI 接龙 - 调用 AI 生成成语
      let result;
      try {
        // botInfo 从 idiomGame.getNextBot() 获取，已经包含 bot 属性
        const generateIdiomFn = botInfo.bot && botInfo.bot.generateIdiom;
        result = await idiomGame.botPlay(groupId, botInfo.id, generateIdiomFn);
      } catch (error) {
        console.error(`[IdiomGame] ${botInfo.name} 接龙失败:`, error);
        result = { success: false, message: '我卡住了，跳过我...' };
      }
      
      if (result && result.success) {
        // 发送AI接龙消息
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === groupId);
        if (!group) break;
        
        const { v4: uuidv4 } = require('uuid');
        const users = readData(USERS_FILE);
        const botUser = Object.values(users).find((u) => u.id === botInfo.id);
        
        const message = {
          id: uuidv4(),
          groupId,
          from: botInfo.id,
          content: result.idiom,
          type: 'text',
          timestamp: Date.now(),
          fromUser: {
            id: botInfo.id,
            username: botUser?.username || botInfo.name,
            nickname: botUser?.nickname || botInfo.name,
            avatar: botUser?.avatar || '/uploads/default-bot.svg',
            isBot: true
          },
          isBotMessage: true,
          replaceThinkingId: thinkingId // 标记替换哪个思考中消息
        };
        
        if (!group.messages) group.messages = [];
        group.messages.push(message);
        if (group.messages.length > 500) group.messages = group.messages.slice(-500);
        writeData(CUSTOM_GROUPS_FILE, groups);
        
        // 广播给所有群成员
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('custom_group_message', message);
          }
        });
        
        // 更新最后消息时间
        const game = idiomGame.getGameState(groupId);
        if (game) {
          game.lastBotTime = Date.now();
        }
        
        // 每3个AI接龙后，提示用户可以接龙
        if ((round + 1) % 3 === 0) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          const lastChar = idiomGame.getLastChar(result.idiom);
          await sendGameMessage(groupId, `💡 轮到你了！请发送以「${lastChar}」开头的成语。`, deps);
          break;
        }
        
        // 10轮结束后显示排行榜并结束游戏
        if (round === 9) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          const game = idiomGame.getGameState(groupId);
          if (game) {
            const stats = idiomGame.getGameStats(game);
            let endMsg = `🎮 本轮接龙结束！\n\n📊 本局共接龙 ${game.usedIdioms.length} 个成语`;
            if (stats) {
              endMsg += '\n\n🏆 最终排名:\n' + stats;
            }
            endMsg += '\n\n💡 发送新的四字成语开始新一轮游戏！';
            await sendGameMessage(groupId, endMsg, deps);
            idiomGame.endGame(groupId);
          }
        }
      } else {
        // AI 接不上，发送提示并跳过
        // 先发送移除思考中的消息
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === groupId);
        if (group) {
          group.members.forEach((memberId) => {
            const sid = onlineUsers.get(memberId);
            if (sid) {
              io.to(sid).emit('remove_thinking', { thinkingId });
            }
          });
        }
        await sendGameMessage(groupId, `😅 ${botInfo.name}：${result.message}`, deps);
        
        // 检查是否所有AI都接不上
        if (result.allBotsFailed) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          const game = idiomGame.getGameState(groupId);
          if (game) {
            const stats = idiomGame.getGameStats(game);
            let endMsg = `🎮 游戏结束！\n\n所有机器人都接不上「${result.lastChar}」字开头...\n\n📊 本局共接龙 ${game.usedIdioms.length} 个成语`;
            if (stats) {
              endMsg += '\n\n🏆 最终排名:\n' + stats;
            }
            endMsg += '\n\n💡 发送新的四字成语开始新一轮游戏！';
            await sendGameMessage(groupId, endMsg, deps);
            idiomGame.endGame(groupId);
          }
          break;
        }
      }
    }
  }
  
  // AI 辩论赛执行（带评委制）
  async function runDebateRound(groupId, deps) {
    const { readData, writeData, CUSTOM_GROUPS_FILE } = deps;
    const { DEBATE_PHASES } = debateGame;
    
    console.log(`[Debate] 辩论赛开始（评委制），群组: ${groupId}`);
    
    // 辩论持续进行直到结束
    while (debateGame.isDebateActive(groupId)) {
      const debate = debateGame.getDebateState(groupId);
      if (!debate) {
        console.log(`[Debate] 辩论状态不存在，结束`);
        break;
      }
      
      // 如果是评委裁决阶段
      if (debate.phase === DEBATE_PHASES.JUDGING) {
        await runJudgeFinalJudgement(groupId, deps);
        break;
      }
      
      const debater = debateGame.getNextDebater(groupId);
      if (!debater) {
        console.log(`[Debate] 没有更多辩手，结束辩论`);
        break;
      }
      
      console.log(`[Debate] 轮到 ${debater.name} (${debater.team}) 发言，阶段: ${debater.phase}, 轮次: ${debater.round}`);
      
      // 发送思考中动画
      const thinkingId = `thinking_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const groupsForThinking = readData(CUSTOM_GROUPS_FILE);
      const groupForThinking = (groupsForThinking.list || []).find((g) => g.id === groupId);
      
      if (groupForThinking) {
        const users = readData(USERS_FILE);
        const botUser = Object.values(users).find((u) => u.id === debater.id);
        
        let thinkingText = '[思考中] 正在组织论点...';
        if (debater.phase === DEBATE_PHASES.OPENING) thinkingText = '[立论准备] 正在构建立论框架...';
        if (debater.phase === DEBATE_PHASES.FREE_DEBATE) thinkingText = '[反驳准备] 正在寻找切入点...';
        if (debater.phase === DEBATE_PHASES.CLOSING) thinkingText = '[总结准备] 正在总结陈词...';
        
        const thinkingMsg = {
          id: thinkingId,
          groupId,
          from: debater.id,
          type: 'thinking',
          timestamp: Date.now(),
          fromUser: {
            id: debater.id,
            username: botUser?.username || debater.name,
            nickname: botUser?.nickname || debater.name,
            avatar: botUser?.avatar || '/uploads/default-bot.svg',
            isBot: true
          },
          isBotMessage: true,
          thinkingContent: thinkingText
        };
        
        groupForThinking.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('custom_group_message', thinkingMsg);
          }
        });
      }
      
      // 延迟模拟思考
      console.log(`[Debate] ${debater.name} 正在思考中...`);
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 1000));
      
      try {
        // 根据阶段生成不同的提示词
        let prompt;
        switch (debater.phase) {
          case DEBATE_PHASES.OPENING:
            prompt = debateGame.generateOpeningPrompt(debate.topic, debater);
            break;
          case DEBATE_PHASES.FREE_DEBATE:
            prompt = debateGame.generateFreeDebatePrompt(debate.topic, debater, debate.allSpeeches, debater.round);
            break;
          case DEBATE_PHASES.CLOSING:
            prompt = debateGame.generateClosingPrompt(debate.topic, debater, debate.allSpeeches);
            break;
          default:
            prompt = debateGame.generateFreeDebatePrompt(debate.topic, debater, debate.allSpeeches, debater.round);
        }
        
        console.log(`[Debate] === 开始调用 ${debater.name} (${debater.id}) [${debater.phase}] ===`);
        
        // 调用 AI 生成辩论发言
        let speech = await debateGame.callAIForDebate(debater.id, prompt);
        
        // 处理空响应
        if (!speech || speech.length === 0) {
          console.error(`[Debate] ${debater.name} 返回空内容！`);
          speech = `【${debater.name}】我方对此持保留态度。`;
        }
        
        // 清洗输出
        speech = debateGame.cleanDebateOutput(speech, debater.name);
        
        // 截取长度限制
        if (speech.length > 250) {
          speech = speech.substring(0, 250) + '...';
        }
        
        // 记录发言
        debateGame.recordSpeech(groupId, debater.id, speech);
        
        // 发送发言消息
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === groupId);
        if (!group) break;
        
        const users = readData(USERS_FILE);
        const botUser = Object.values(users).find((u) => u.id === debater.id);
        const sideText = debater.side === 'pro' ? '正方' : '反方';
        
        // 阶段标签（使用文字避免emoji乱码）
        let phaseLabel = '';
        if (debater.phase === DEBATE_PHASES.OPENING) phaseLabel = '[立论]';
        else if (debater.phase === DEBATE_PHASES.FREE_DEBATE) phaseLabel = `[自由辩论-第${debater.round}轮]`;
        else if (debater.phase === DEBATE_PHASES.CLOSING) phaseLabel = '[总结陈词]';
        
        const message = {
          id: uuidv4(),
          groupId,
          from: debater.id,
          content: `【${sideText} | ${phaseLabel}】\n${speech}`,
          type: 'text',
          timestamp: Date.now(),
          fromUser: {
            id: debater.id,
            username: botUser?.username || debater.name,
            nickname: botUser?.nickname || debater.name,
            avatar: botUser?.avatar || '/uploads/default-bot.svg',
            isBot: true
          },
          isBotMessage: true,
          replaceThinkingId: thinkingId
        };
        
        if (!group.messages) group.messages = [];
        group.messages.push(message);
        if (group.messages.length > 500) group.messages = group.messages.slice(-500);
        writeData(CUSTOM_GROUPS_FILE, groups);
        
        // 广播
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('custom_group_message', message);
          }
        });
        
        // 推进到下一个
        const advanceResult = debateGame.advanceToNextDebater(groupId);
        
        // 如果需要评委点评
        if (advanceResult.needJudgeComment) {
          await new Promise(resolve => setTimeout(resolve, 1500));
          await runJudgeComment(groupId, deps);
        }
        
        // 如果阶段切换
        if (advanceResult.phaseChanged) {
          await new Promise(resolve => setTimeout(resolve, 1500));
          
          let phaseMsg = '';
          if (advanceResult.newPhase === DEBATE_PHASES.FREE_DEBATE) {
            phaseMsg = `[立论阶段结束] 现在进入自由辩论环节（共${debateGame.DEBATE_CONFIG.freeDebateRounds}轮交锋）`;
          } else if (advanceResult.newPhase === DEBATE_PHASES.CLOSING) {
            phaseMsg = `[自由辩论结束] 现在进入总结陈词环节`;
          } else if (advanceResult.newPhase === DEBATE_PHASES.JUDGING) {
            phaseMsg = `[辩论环节结束] 请评委${debate.judge.name}给出最终裁决`;
          }
          
          if (phaseMsg) {
            await sendGameMessage(groupId, phaseMsg, deps);
          }
        }
        
        // 短暂延迟后继续下一位
        console.log(`[Debate] ${debater.name} 发言完成，等待下一位...`);
        await new Promise(resolve => setTimeout(resolve, 1500));
        
      } catch (error) {
        console.error(`[Debate] ${debater.name} 发言失败:`, error);
        
        // 移除思考中
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === groupId);
        if (group) {
          group.members.forEach((memberId) => {
            const sid = onlineUsers.get(memberId);
            if (sid) {
              io.to(sid).emit('remove_thinking', { thinkingId });
            }
          });
        }
        
        await sendGameMessage(groupId, `[${debater.name}] 我暂时无法组织语言，请继续...`, deps);
        debateGame.advanceToNextDebater(groupId);
      }
    }
  }
  
  // 评委点评（每轮后）
  async function runJudgeComment(groupId, deps) {
    const { readData, writeData, CUSTOM_GROUPS_FILE } = deps;
    
    const debate = debateGame.getDebateState(groupId);
    if (!debate || !debate.isActive) return;
    
    const judge = debate.judge;
    console.log(`[Debate] 评委 ${judge.name} 准备点评`);
    
    // 发送思考中
    const thinkingId = `thinking_judge_${Date.now()}`;
    const groupsForThinking = readData(CUSTOM_GROUPS_FILE);
    const groupForThinking = (groupsForThinking.list || []).find((g) => g.id === groupId);
    
    if (groupForThinking) {
      const users = readData(USERS_FILE);
      const botUser = Object.values(users).find((u) => u.id === judge.id);
      
      const thinkingMsg = {
        id: thinkingId,
        groupId,
        from: judge.id,
        type: 'thinking',
        timestamp: Date.now(),
        fromUser: {
          id: judge.id,
          username: botUser?.username || judge.name,
          nickname: `[评委] ${botUser?.nickname || judge.name}`,
          avatar: botUser?.avatar || '/uploads/default-bot.svg',
          isBot: true
        },
        isBotMessage: true,
        thinkingContent: '[点评准备] 正在评估双方表现...'
      };
      
      groupForThinking.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit('custom_group_message', thinkingMsg);
        }
      });
    }
    
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    try {
      // 生成评委点评提示词
      const prompt = debateGame.generateJudgeCommentPrompt(
        debate.topic,
        judge.name,
        debate.allSpeeches,
        debate.phase,
        debate.currentRound
      );
      
      // 调用评委 AI
      let comment = await debateGame.callAIForDebate(judge.id, prompt);
      
      if (!comment || comment.length === 0) {
        comment = `【${judge.name}】双方表现都很出色，期待下一轮的交锋。`;
      }
      
      comment = debateGame.cleanDebateOutput(comment, `${judge.name}(评委)`);
      
      if (comment.length > 150) {
        comment = comment.substring(0, 150) + '...';
      }
      
      // 发送评委点评
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === groupId);
      if (!group) return;
      
      const users = readData(USERS_FILE);
      const botUser = Object.values(users).find((u) => u.id === judge.id);
      
      const message = {
        id: uuidv4(),
        groupId,
        from: judge.id,
        content: `[评委点评]\n${comment}`,
        type: 'text',
        timestamp: Date.now(),
        fromUser: {
          id: judge.id,
          username: botUser?.username || judge.name,
          nickname: `[评委] ${botUser?.nickname || judge.name}`,
          avatar: botUser?.avatar || '/uploads/default-bot.svg',
          isBot: true
        },
        isBotMessage: true,
        replaceThinkingId: thinkingId,
        isJudgeComment: true
      };
      
      // 记录评委点评
      debate.judge.comments.push({
        phase: debate.phase,
        round: debate.currentRound,
        content: comment,
        timestamp: Date.now()
      });
      
      if (!group.messages) group.messages = [];
      group.messages.push(message);
      if (group.messages.length > 500) group.messages = group.messages.slice(-500);
      writeData(CUSTOM_GROUPS_FILE, groups);
      
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit('custom_group_message', message);
        }
      });
      
    } catch (error) {
      console.error(`[Debate] 评委点评失败:`, error);
      
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === groupId);
      if (group) {
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('remove_thinking', { thinkingId });
          }
        });
      }
    }
  }
  
  // 评委最终裁决
  async function runJudgeFinalJudgement(groupId, deps) {
    const { readData, writeData, CUSTOM_GROUPS_FILE } = deps;
    
    const debate = debateGame.getDebateState(groupId);
    if (!debate || !debate.isActive) return;
    
    const judge = debate.judge;
    console.log(`[Debate] 评委 ${judge.name} 准备最终裁决`);
    
    // 发送思考中
    const thinkingId = `thinking_judge_final_${Date.now()}`;
    const groupsForThinking = readData(CUSTOM_GROUPS_FILE);
    const groupForThinking = (groupsForThinking.list || []).find((g) => g.id === groupId);
    
    if (groupForThinking) {
      const users = readData(USERS_FILE);
      const botUser = Object.values(users).find((u) => u.id === judge.id);
      
      const thinkingMsg = {
        id: thinkingId,
        groupId,
        from: judge.id,
        type: 'thinking',
        timestamp: Date.now(),
        fromUser: {
          id: judge.id,
          username: botUser?.username || judge.name,
          nickname: `[评委] ${botUser?.nickname || judge.name}`,
          avatar: botUser?.avatar || '/uploads/default-bot.svg',
          isBot: true
        },
        isBotMessage: true,
        thinkingContent: '[裁决准备] 正在审议最终裁决...'
      };
      
      groupForThinking.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit('custom_group_message', thinkingMsg);
        }
      });
    }
    
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    try {
      // 生成最终裁决提示词
      const prompt = debateGame.generateFinalJudgementPrompt(
        debate.topic,
        judge.name,
        debate.allSpeeches,
        debate.pro.name,
        debate.con.name
      );
      
      // 调用评委 AI
      let judgement = await debateGame.callAIForDebate(judge.id, prompt);
      
      if (!judgement || judgement.length === 0) {
        judgement = `【${judge.name}】经过认真审议，本场比赛双方表现各有千秋，难以分出高下。`;
      }
      
      judgement = debateGame.cleanDebateOutput(judgement, `${judge.name}(评委)`);
      
      if (judgement.length > 400) {
        judgement = judgement.substring(0, 400) + '...';
      }
      
      // 发送最终裁决
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === groupId);
      if (!group) return;
      
      const users = readData(USERS_FILE);
      const botUser = Object.values(users).find((u) => u.id === judge.id);
      
      const message = {
        id: uuidv4(),
        groupId,
        from: judge.id,
        content: `[最终裁决]\n${judgement}`,
        type: 'text',
        timestamp: Date.now(),
        fromUser: {
          id: judge.id,
          username: botUser?.username || judge.name,
          nickname: `[评委] ${botUser?.nickname || judge.name}`,
          avatar: botUser?.avatar || '/uploads/default-bot.svg',
          isBot: true
        },
        isBotMessage: true,
        replaceThinkingId: thinkingId,
        isJudgeFinal: true
      };
      
      if (!group.messages) group.messages = [];
      group.messages.push(message);
      if (group.messages.length > 500) group.messages = group.messages.slice(-500);
      writeData(CUSTOM_GROUPS_FILE, groups);
      
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) {
          io.to(sid).emit('custom_group_message', message);
        }
      });
      
      // 发送结束消息
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const summaryMsg = `[辩论赛圆满结束]\n\n辩题：「${debate.topic}」\n\n对战双方：\n正方：${debate.pro.name}\n反方：${debate.con.name}\n\n评委：${debate.judge.name}\n\n交锋统计：\n- 正方发言：${debate.pro.speeches.length} 次\n- 反方发言：${debate.con.speeches.length} 次\n- 评委点评：${debate.judge.comments.length} 次\n\n发送「辩论赛 [辩题]」开始新的辩论！`;
      
      await sendGameMessage(groupId, summaryMsg, deps);
      
    } catch (error) {
      console.error(`[Debate] 评委最终裁决失败:`, error);
      
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === groupId);
      if (group) {
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) {
            io.to(sid).emit('remove_thinking', { thinkingId });
          }
        });
      }
      
      await sendGameMessage(groupId, `[辩论赛结束] 感谢双方的精彩表现。`, deps);
    }
    
    debateGame.endDebate(groupId);
  }
  
  /**
   * 通义 Quen 单次故事续写（长篇最长 5000 字）
   * @param {{ storyKey: string, channel: 'hall'|'custom', groupId?: string }} ctx
   */
  async function runStoryChain(ctx, deps) {
    const { storyKey, channel, groupId } = ctx;
    const { readData, writeData, CUSTOM_GROUPS_FILE, GROUP_MESSAGES_FILE } = deps;
    const tellerId = storyGame.STORY_BOT_ID;
    const tellerName = storyGame.STORY_AUTHOR_NAME;

    console.log(`[StoryChain] 通义故事续写开始 [${channel}] storyKey=${storyKey}`);

    const story = storyGame.getStoryState(storyKey);
    if (!story || !storyGame.isStoryActive(storyKey)) {
      console.log(`[StoryChain] 无活跃故事，结束`);
      return;
    }

    const thinkingId = `thinking_story_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const users = readData(USERS_FILE);
    const botUser = Object.values(users).find((u) => u.id === tellerId);

    const thinkingMsg = {
      id: thinkingId,
      from: tellerId,
      type: 'thinking',
      timestamp: Date.now(),
      fromUser: {
        id: tellerId,
        username: botUser?.username || 'Quen',
        nickname: botUser?.nickname || '🤖 Quen',
        avatar: botUser?.avatar || '/uploads/quen-avatar.svg',
        isBot: true
      },
      isBotMessage: true,
      thinkingContent: '[构思中] 通义 Quen 正在撰写短篇…'
    };

    if (channel === 'hall') {
      io.emit('group_message', thinkingMsg);
    } else if (groupId) {
      const groupsForThinking = readData(CUSTOM_GROUPS_FILE);
      const groupForThinking = (groupsForThinking.list || []).find((g) => g.id === groupId);
      if (groupForThinking) {
        thinkingMsg.groupId = groupId;
        groupForThinking.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) io.to(sid).emit('custom_group_message', thinkingMsg);
        });
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 1000));

    try {
      const tier = story.lengthTier === 'short' ? 'short' : 'long';
      const spec = storyGame.storyLengthSpec(tier);
      console.log(
        `[StoryChain] 调用通义续写 tier=${tier} genre=${story.genre || 'default'} 开头长度: ${story.opening.length}`
      );
      let body = await storyGame.fetchQuenStoryContinuation(story.opening, {
        lengthTier: tier,
        genre: story.genre || 'default'
      });
      body = storyGame.cleanFullStoryText(body, { userOpening: story.opening });
      console.log(`[StoryChain] 通义返回清洗后长度: ${body.length}`);

      if (body.length < spec.minAccept) {
        throw new Error('通义返回内容过短，请稍后重试');
      }
      if (body.length > spec.maxCap) {
        body = body.slice(0, spec.maxCap) + '…';
      }

      storyGame.recordQuenSegment(storyKey, body);

      const replyMsg = {
        id: uuidv4(),
        from: tellerId,
        content: `[故事续写 · 通义 Quen]\n\n${body}\n\n——\n再发一行即可，例如：故事接龙 长 … / 故事接龙·短·悬疑 …`,
        type: 'text',
        timestamp: Date.now(),
        fromUser: {
          id: tellerId,
          username: botUser?.username || tellerName,
          nickname: botUser?.nickname || '🤖 Quen',
          avatar: botUser?.avatar || '/uploads/quen-avatar.svg',
          isBot: true
        },
        isBotMessage: true,
        replaceThinkingId: thinkingId
      };

      if (channel === 'hall') {
        const groupMessages = readData(GROUP_MESSAGES_FILE);
        if (!groupMessages.messages) groupMessages.messages = [];
        groupMessages.messages.push(replyMsg);
        if (groupMessages.messages.length > 500) {
          groupMessages.messages = groupMessages.messages.slice(-500);
        }
        writeData(GROUP_MESSAGES_FILE, groupMessages);
        io.emit('group_message', replyMsg);
      } else if (groupId) {
        replyMsg.groupId = groupId;
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === groupId);
        if (!group) {
          storyGame.endStory(storyKey);
          return;
        }
        if (!group.messages) group.messages = [];
        group.messages.push(replyMsg);
        if (group.messages.length > 500) group.messages = group.messages.slice(-500);
        writeData(CUSTOM_GROUPS_FILE, groups);
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) io.to(sid).emit('custom_group_message', replyMsg);
        });
      }

      storyGame.endStory(storyKey);
    } catch (error) {
      console.error(`[StoryChain] 通义续写失败:`, error);
      const errText = error && error.message ? error.message : String(error);

      if (channel === 'hall') {
        io.emit('remove_thinking', { thinkingId, chatType: 'hall' });
        await sendHallGameMessage(`[故事续写失败] ${errText}`, deps);
      } else if (groupId) {
        const groups = readData(CUSTOM_GROUPS_FILE);
        const group = (groups.list || []).find((g) => g.id === groupId);
        if (group) {
          group.members.forEach((memberId) => {
            const sid = onlineUsers.get(memberId);
            if (sid) io.to(sid).emit('remove_thinking', { thinkingId });
          });
        }
        await sendGameMessage(groupId, `[故事续写失败] ${errText}`, deps);
      }

      storyGame.endStory(storyKey);
    }
  }
}

module.exports = { registerSocketServer };
