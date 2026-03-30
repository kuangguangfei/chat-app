/**
 * Socket：私聊消息、输入状态、阅后即焚、私聊撤回、非好友、互动特效
 */
(function (global) {
  'use strict';

  global.registerSocketHandlersPrivate = function (socket) {
    socket.on('new_message', function (message) {
      // 处理AI思考中消息替换
      if (message.replaceThinkingId) {
        $(`.message[data-message-id="${message.replaceThinkingId}"]`).remove();
      }
      // 处理AI思考中消息显示
      if (message.type === 'thinking') {
        handleThinkingMessagePrivate(message);
        return;
      }
      const peerId = message.from === currentUser.id ? message.to : message.from;
      const f = friends.find(function (x) { return x.id === peerId; });
      if (f) {
        f.lastMessage = message;
        renderFriendList(friends);
      }
      handleNewMessage(message);
    });

    // 处理移除思考中消息
    socket.on('remove_thinking', function (data) {
      $(`.message[data-message-id="${data.thinkingId}"]`).remove();
    });

    // 处理AI思考中消息显示（私聊）
    function handleThinkingMessagePrivate(message) {
      if (!currentFriend || currentFriend.id !== message.from) return;
      
      const $container = $('#messages-container');
      const avatarUrl = message.fromUser && message.fromUser.avatar ? message.fromUser.avatar : '/uploads/default-bot.svg';
      const senderName = message.fromUser ? (message.fromUser.nickname || message.fromUser.username) : 'AI';
      
      const thinkingHtml = `
        <div class="message received thinking-message" data-message-id="${message.id}" data-from="${message.from}">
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
      scrollToBottomOf('#messages-container');
    }

    socket.on('offline_messages', function (messages) {
      messages.forEach(function (msg) {
        handleNewMessage(msg, true);
      });
      showToast(`收到 ${messages.length} 条离线消息`, 'info');
    });

    socket.on('message_sent', function (data) {
      console.log('Message sent:', data);
    });

    socket.on('message_read_ack', function (data) {
      $(`[data-message-id="${data.messageId}"] .read-status`).text('已读');
    });

    socket.on('friend_typing', function (data) {
      if (currentFriend && currentFriend.id === data.from) {
        $('#typing-status').text('对方正在输入...');
      }
    });

    socket.on('friend_stop_typing', function (data) {
      if (currentFriend && currentFriend.id === data.from) {
        $('#typing-status').text('');
      }
    });

    // 机器人正在输入
    socket.on('bot_typing', function (data) {
      if (currentFriend && currentFriend.id === data.from) {
        showBotTypingIndicator('pm-messages', data.fromUser);
        $('#typing-status').text(formatBotTypingStatusText(data.fromUser)).addClass('bot-typing');
      }
    });

    socket.on('bot_stop_typing', function (data) {
      if (currentFriend && currentFriend.id === data.from) {
        removeBotTypingIndicator('pm-messages');
        $('#typing-status').text('').removeClass('bot-typing');
      }
    });

    // 拍一拍
    socket.on('nudge_received', function (data) {
      showNudgeAnimation(currentFriend ? currentFriend.id : data.from, data.fromName || '有人');
    });

    socket.on('burn_marked', function (data) {
      const $msg = $(`[data-message-id="${data.messageId}"]`);
      if (!$msg.length) return;
      if (!$msg.hasClass('burn-msg')) {
        $msg.addClass('burn-msg');
        const $img = $msg.find('.message-image');
        if ($img.length) {
          if (!$img.parent().hasClass('message-image-wrapper')) {
            $img.wrap('<div class="message-image-wrapper" style="position:relative;display:inline-block;"></div>');
          }
          if (!$img.parent().find('.message-image-burn-overlay').length) {
            $img.parent().append('<span class="message-image-burn-overlay"><i class="fas fa-fire"></i> 阅后即焚</span>');
          }
        } else {
          const $bubble = $msg.find('.message-bubble');
          $bubble.find('.burn-tag').remove();
          $bubble.append('<span class="burn-tag"><i class="fas fa-fire"></i> 阅后即焚</span>');
        }
      }
    });

    socket.on('burn_countdown', function (data) {
      const $msg = $(`[data-message-id="${data.messageId}"]`);
      if (!$msg.length) return;
      startBurnCountdown($msg, data.messageId, data.seconds);
      if (window._currentBurnImage && window._currentBurnImage.messageId === data.messageId) {
        showImageBurnCountdown(data.seconds);
      }
    });

    socket.on('message_burned', function (data) {
      const $msg = $(`[data-message-id="${data.messageId}"]`);
      if ($msg.length) {
        $msg.removeClass('burn-msg burn-destroying').addClass('recalled');
        $msg.find('.message-content').html(
          '<div class="message-bubble recalled-bubble">' +
            '<i class="fas fa-fire" style="color:#f97316"></i> 该消息已销毁' +
          '</div>'
        );
        showToast('一条阅后即焚消息已销毁', 'info');
      }
      if (window._currentBurnImage && window._currentBurnImage.messageId === data.messageId) {
        $('#image-preview-modal').addClass('hidden');
        $('#preview-image').attr('src', '');
        window._currentBurnImage = null;
        showToast('该阅后即焚图片已销毁', 'warning');
      }
      if (currentFriend) {
        const f = friends.find(function (x) { return x.id === currentFriend.id; });
        if (f && f.lastMessage && f.lastMessage.id === data.messageId) {
          f.lastMessage = $.extend({}, f.lastMessage, { isBurned: true });
          renderFriendList(friends);
        }
      }
    });

    socket.on('message_recalled', function (data) {
      const $message = $(`#messages-container .message[data-message-id="${data.messageId}"]`);
      if ($message.length) {
        const isSent = $message.hasClass('sent');
        const recallText = '<i class="fas fa-undo"></i> ' + (isSent ? '你' : '对方') + '撤回了一条消息';
        $message.addClass('recalled').find('.message-content').html(
          '<div class="message-bubble recalled-bubble">' + recallText + '</div>'
        );
      }
      if (data.from && data.to) {
        const peerId = data.from === currentUser.id ? data.to : data.from;
        const f = friends.find(function (x) { return x.id === peerId; });
        if (f && f.lastMessage && f.lastMessage.id === data.messageId) {
          f.lastMessage = $.extend({}, f.lastMessage, { isRecalled: true });
          renderFriendList(friends);
        }
      }
    });

    socket.on('recall_failed', function (data) {
      showToast(data.message, 'error');
    });

    socket.on('not_friend', function (data) {
      if (data.reason === 'they_removed') {
        showToast('对方已将你删除，无法发送消息', 'error');
        $('#messages-container .not-friend-tip').remove();
        const byName = currentFriend ? getFriendDisplayName(currentFriend) : '对方';
        const byId = currentFriend ? currentFriend.id : data.targetId;
        $('#messages-container').append(
          '<div class="not-friend-tip">' +
            '<i class="fas fa-user-slash"></i>' +
            '<span class="nft-text">你已被对方删除，无法发送消息</span>' +
            '<div class="not-friend-actions">' +
              '<button onclick="addBackFriend(\'' + byId + '\',\'' + escapeHtml(byName) + '\')" class="btn-add-back"><i class="fas fa-user-plus"></i> 重新添加</button>' +
              '<button onclick="removeSelfFromDeleted(\'' + byId + '\')" class="btn-clear-chat"><i class="fas fa-trash"></i> 删除记录</button>' +
            '</div>' +
          '</div>'
        );
        scrollToBottom();
        $('#message-input').prop('disabled', true).attr('placeholder', '对方已将你删除，无法发送消息');
        $('#send-btn').prop('disabled', true);
        const f = friends.find(function (x) { return x.id === byId; });
        if (f) f._removedMe = true;
      } else {
        showToast('你已将对方删除，无法发送消息', 'error');
      }
      scrollToBottom();
    });

    socket.on('friend_removed_you', function (data) {
      const f = friends.find(function (x) { return x.id === data.byId; });
      if (f) {
        f._removedMe = true;
        const removedKey = 'removed_friends_data_' + currentUser.id;
        let removedData = JSON.parse(localStorage.getItem(removedKey) || '[]');
        removedData = removedData.filter(function (r) { return r.id !== data.byId; });
        removedData.push($.extend({}, f, { _removedMe: true }));
        localStorage.setItem(removedKey, JSON.stringify(removedData));
      }
      renderFriendList(friends);
      if (currentFriend && currentFriend.id === data.byId) {
        $('#messages-container .not-friend-tip').remove();
        $('#messages-container').append(
          '<div class="not-friend-tip">' +
            '<i class="fas fa-user-slash"></i>' +
            '<span class="nft-text">「' + escapeHtml(data.byName) + '」已将你从好友中删除</span>' +
            '<div class="not-friend-actions">' +
              '<button onclick="addBackFriend(\'' + data.byId + '\',\'' + escapeHtml(data.byName) + '\')" class="btn-add-back"><i class="fas fa-user-plus"></i> 重新添加</button>' +
              '<button onclick="removeSelfFromDeleted(\'' + data.byId + '\')" class="btn-clear-chat"><i class="fas fa-trash"></i> 删除记录</button>' +
            '</div>' +
          '</div>'
        );
        scrollToBottom();
        $('#message-input').prop('disabled', true).attr('placeholder', '对方已将你删除，无法发送消息');
        $('#send-btn').prop('disabled', true);
      } else {
        showToast('「' + data.byName + '」已将你从好友中删除', 'info');
      }
    });

    socket.on('receive_interact_effect', function (data) {
      playInteractEffect(data.effect, data.fromName);
    });
  };
})(window);
