/**
 * Socket：用户大厅（群聊广场）消息与在线状态
 */
(function (global) {
  'use strict';

  global.registerSocketHandlersHall = function (socket) {
    socket.on('group_message', function (message) {
      // 处理AI思考中消息替换
      if (message.replaceThinkingId) {
        $(`.message[data-message-id="${message.replaceThinkingId}"]`).remove();
      }
      // 处理AI思考中消息显示
      if (message.type === 'thinking') {
        handleThinkingMessageHall(message);
        return;
      }
      handleGroupMessage(message);
    });

    // 处理移除思考中消息（大厅）
    socket.on('remove_thinking', function (data) {
      if (data.chatType === 'hall') {
        $(`.message[data-message-id="${data.thinkingId}"]`).remove();
      }
    });

    // 处理AI思考中消息显示（大厅）
    function handleThinkingMessageHall(message) {
      if (currentChatType !== 'hall') return;
      
      const $container = $('#group-messages-container');
      const avatarUrl = message.fromUser && message.fromUser.avatar ? message.fromUser.avatar : '/uploads/default-bot.svg';
      const senderName = message.fromUser ? (message.fromUser.nickname || message.fromUser.username) : 'AI';
      
      const thinkingHtml = `
        <div class="message received group-message thinking-message" data-message-id="${message.id}" data-from="${message.from}">
          <div class="message-avatar">
            <img src="${avatarUrl}" alt="">
          </div>
          <div class="message-content">
            <div class="message-sender bot-sender">${escapeHtml(senderName)} <span class="bot-badge">AI</span></div>
            <div class="message-bubble thinking-bubble">
              <span class="thinking-dots">
                <span class="dot"></span>
                <span class="dot"></span>
                <span class="dot"></span>
              </span>
              <span class="thinking-text">思考中...</span>
            </div>
          </div>
        </div>
      `;
      
      $container.append(thinkingHtml);
      smartScrollToBottom('group');
    }

    // 处理离线大厅消息（像私聊一样统一处理）
    socket.on('offline_group_messages', function (messages) {
      console.log('[离线消息] 收到离线群聊消息:', messages.length);
      // 过滤出大厅消息
      const hallMessages = messages.filter(function (msg) {
        return msg.groupType === 'hall';
      });
      console.log('[离线消息] 大厅消息:', hallMessages.length);
      
      // 像私聊一样逐条处理
      hallMessages.forEach(function (msg) {
        handleGroupMessage(msg, true);
      });
      
      // 显示统一提示（像私聊一样）
      if (hallMessages.length > 0) {
        showToast(`收到 ${hallMessages.length} 条大厅离线消息`, 'info');
      }
    });

    socket.on('user_status_change', function (data) {
      const user = allUsers.find(function (u) { return u.id === data.userId; });
      if (user) {
        user.online = data.online;
        updateGroupOnlineCount();
        const $memberItem = $(`#group-members-list .group-member-item[data-user-id="${data.userId}"]`);
        if ($memberItem.length) {
          const $dot = $memberItem.find('.status-dot');
          if (data.online) {
            $dot.removeClass('offline');
          } else {
            $dot.addClass('offline');
          }
        }
      }
    });

    // 群聊输入状态
    socket.on('group_typing', function (data) {
      if (data.chatType === 'hall' && currentChatType === 'hall') {
        const user = allUsers.find(function (u) { return u.id === data.from; });
        const name = user ? (user.nickname || user.username) : '有人';
        $('#group-typing-status').text(name + ' 正在输入...');
      }
    });

    socket.on('group_stop_typing', function (data) {
      if (data.chatType === 'hall' && currentChatType === 'hall') {
        $('#group-typing-status').text('');
      }
    });

    // 机器人正在输入
    socket.on('bot_typing', function (data) {
      if (data.chatType === 'hall' && currentChatType === 'hall') {
        showBotTypingIndicator('group-messages', data.fromUser);
        $('#group-typing-status').text(formatBotTypingStatusText(data.fromUser)).addClass('bot-typing');
      }
    });

    socket.on('bot_stop_typing', function (data) {
      if (data.chatType === 'hall' && currentChatType === 'hall') {
        removeBotTypingIndicator('group-messages');
        $('#group-typing-status').text('').removeClass('bot-typing');
      }
    });
  };
})(window);
