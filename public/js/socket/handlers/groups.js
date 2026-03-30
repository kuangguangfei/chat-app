/**
 * Socket：自建群消息、群管理、大厅/自建群撤回、投票卡片同步
 */
(function (global) {
  'use strict';

  global.registerSocketHandlersGroup = function (socket) {
    socket.on('group_message_recalled', function (data) {
      const messageId = data.messageId;
      const groupType = data.groupType;
      const groupId = data.groupId;
      const fromName = data.fromName;
      const selector = groupType === 'hall'
        ? `#group-messages-container .message[data-message-id="${messageId}"]`
        : `#custom-group-messages-container .message[data-message-id="${messageId}"]`;
      const $msg = $(selector);
      if ($msg.length) {
        const isSent = $msg.hasClass('sent');
        const recallText = `<i class="fas fa-undo"></i> ${isSent ? '你' : escapeHtml(fromName || '成员')}撤回了一条消息`;
        $msg.addClass('recalled').find('.message-content').html(
          `<div class="message-bubble recalled-bubble">${recallText}</div>`
        );
        $msg.find('.message-avatar').removeClass('avatar-frame-rainbow avatar-frame-gold avatar-frame-fire avatar-frame-ice avatar-frame-neon');
        $msg.removeClass('god-message');
      }
      if (groupType === 'hall' && pendingMessages['group']) {
        pendingMessages['group'].forEach(function (m) {
          if (m.id === messageId) m.isRecalled = true;
        });
      }
      if (groupType === 'hall') {
        $('#group-chat-status').text('消息已撤回');
      }
      if (groupType === 'custom' && groupId) {
        const g = myGroups.find(function (x) { return x.id === groupId; });
        if (g && g.lastMessage && g.lastMessage.id === messageId) {
          g.lastMessage = $.extend({}, g.lastMessage, { isRecalled: true, content: '消息已撤回' });
          renderGroupList();
        }
      }
    });

    socket.on('custom_group_message', function (message) {
      // 处理AI思考中消息替换
      if (message.replaceThinkingId) {
        // 移除对应的思考中消息
        $(`.message[data-message-id="${message.replaceThinkingId}"]`).remove();
      }
      // 处理AI思考中消息显示
      if (message.type === 'thinking') {
        handleThinkingMessage(message);
      } else {
        handleCustomGroupMessage(message);
      }
    });

    // 处理移除思考中消息
    socket.on('remove_thinking', function (data) {
      $(`.message[data-message-id="${data.thinkingId}"]`).remove();
    });

    // 处理AI思考中消息显示
    function handleThinkingMessage(message) {
      if (!currentGroup || currentGroup.id !== message.groupId) return;
      
      const $container = $('#custom-group-messages-container');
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
      smartScrollToBottom('cg');
    }

    // 处理离线群聊消息（像私聊一样统一处理）
    socket.on('offline_group_messages', function (messages) {
      console.log('[离线消息] 收到离线群聊消息:', messages.length);
      // 过滤出自建群消息
      const customMessages = messages.filter(function (msg) {
        return msg.groupType === 'custom' && msg.groupId;
      });
      console.log('[离线消息] 自建群消息:', customMessages.length);
      
      // 像私聊一样逐条处理
      customMessages.forEach(function (msg) {
        handleCustomGroupMessage(msg, true);
      });
      
      // 显示统一提示（像私聊一样）
      if (customMessages.length > 0) {
        showToast(`收到 ${customMessages.length} 条群离线消息`, 'info');
      }
    });

    function handleCustomGroupMessage(message, isOffline) {
      const cgMuted = isGroupChatMuted(message.groupId);

      if (currentGroup && currentGroup.id === message.groupId) {
        appendGroupMessage(message, $('#custom-group-messages-container'), !!isOffline);
        smartScrollToBottom('cg');
        if (message.from !== currentUser.id) {
          const isAtMe = message.type === 'text' && message.content &&
            (message.content.includes(`@${currentUser.nickname || currentUser.username}`) || message.content.includes('@全体成员'));
          if (isAtMe) {
            playMessageSound();
            const senderName = message.fromUser ? (message.fromUser.nickname || message.fromUser.username) : '有人';
            showAtAlert('cg', message.id, senderName, message.groupId);
          } else if (!cgMuted) {
            playMessageSound();
          }
        }
      } else {
        const g = myGroups.find(function (x) { return x.id === message.groupId; });
        if (g) g.unread = (g.unread || 0) + 1;

        // 离线消息不弹 Toast，只更新未读数
        if (!isOffline) {
          let wasAtMe = false;
          if (message.type === 'text' && message.content && message.from !== currentUser.id) {
            const myName = currentUser.nickname || currentUser.username;
            if (message.content.includes(`@${myName}`) || message.content.includes('@全体成员')) {
              wasAtMe = true;
              const g2 = myGroups.find(function (x) { return x.id === message.groupId; });
              const groupName = g2 ? g2.name : '群聊';
              showToast(`${groupName} 中有人@了你`, 'info');
              playMessageSound();
              const senderName = message.fromUser ? (message.fromUser.nickname || message.fromUser.username) : '有人';
              showAtAlert('cg', message.id, senderName, message.groupId);
            }
          }

          if (!wasAtMe && !cgMuted && message.from !== currentUser.id) {
            playMessageSound();
            const g2 = myGroups.find(function (x) { return x.id === message.groupId; });
            const groupName = g2 ? g2.name : '群聊';
            const senderName = message.fromUser ? (message.fromUser.nickname || message.fromUser.username) : '';
            const preview = message.type === 'text' ? (message.content || '').substring(0, 20) : '[文件]';
            showToast(`${groupName} · ${senderName}: ${preview}`, 'info');
            sendDesktopNotification(groupName, `${senderName}: ${(message.type === 'text' ? message.content : '[文件]') || ''}`.substring(0, 60), message.fromUser && message.fromUser.avatar);
          }
        }
      }
      const gLast = myGroups.find(function (x) { return x.id === message.groupId; });
      if (gLast) {
        gLast.lastMessage = message;
        renderGroupList();
      }
    }

    socket.on('joined_group', function (data) {
      const existIdx = myGroups.findIndex(function (g) { return g.id === data.group.id; });
      if (existIdx === -1) {
        myGroups.unshift(data.group);
        renderGroupList();
        if (data.inviterName) {
          showToast(`${data.inviterName} 邀请你加入群「${data.group.name}」`, 'info');
          playMessageSound();
          setTimeout(function () {
            const $item = $(`.friend-item[data-group-id="${data.group.id}"]`);
            $item.find('.friend-info .friend-name').append('<span class="new-group-badge">新</span>');
            setTimeout(function () {
              $('.new-group-badge').fadeOut(400, function () { $(this).remove(); });
            }, 4000);
          }, 100);
        }
      }
    });

    socket.on('group_members_updated', function (data) {
      const g = myGroups.find(function (x) { return x.id === data.groupId; });
      if (g) {
        const oldCount = (g.members || []).length;
        g.members = data.members;
        const newCount = data.members.length;
        if (currentGroup && currentGroup.id === data.groupId) {
          currentGroup.members = data.members;
          $('#custom-group-member-count').text(`${newCount}人`);
          if (newCount > oldCount) {
            $('#custom-group-messages-container').append(
              `<div class="system-message" data-timestamp="${Date.now()}"><span>群成员已更新，当前共 ${newCount} 人</span></div>`
            );
            scrollToBottomOf('#custom-group-messages-container');
          }
        }
      }
    });

    socket.on('group_dissolved', function (data) {
      myGroups = myGroups.filter(function (g) { return g.id !== data.groupId; });
      renderGroupList();
      if (currentGroup && currentGroup.id === data.groupId) {
        currentGroup = null;
        $('#custom-group-chat-container').addClass('hidden');
        $('#welcome-screen').removeClass('hidden');
        showToast('该群聊已被解散', 'warning');
      }
    });

    socket.on('group_renamed', function (data) {
      const g = myGroups.find(function (x) { return x.id === data.groupId; });
      if (g) {
        g.name = data.name;
        renderGroupList();
        if (currentGroup && currentGroup.id === data.groupId) {
          currentGroup.name = data.name;
          $('#custom-group-name').text(data.name);
        }
      }
    });

    socket.on('vote_updated', function (data) {
      const voteId = data.voteId;
      const vote = data.vote;
      $(`.vote-preview-card[data-vote-id="${voteId}"], .vote-card[data-vote-id="${voteId}"]`).each(function () {
        renderVoteCardInPlace($(this), vote);
      });
    });

    socket.on('mute_error', function (data) {
      showToast(data.message, 'error');
    });

    socket.on('group_admin_added', function (data) {
      showToast(`你已被设为群「${data.groupName}」的管理员`, 'success');
    });

    socket.on('group_admin_removed', function (data) {
      showToast(`你已被取消群「${data.groupName}」的管理员身份`, 'warning');
    });

    socket.on('group_muted', function (data) {
      showToast(`你已在群「${data.groupName}」中被禁言`, 'warning');
    });

    socket.on('group_unmuted', function (data) {
      showToast(`你已在群「${data.groupName}」中被解除禁言`, 'info');
    });

    socket.on('removed_from_group', function (data) {
      showToast(`你已被移出群「${data.groupName}」`, 'error');
      myGroups = myGroups.filter(function (g) { return g.id !== data.groupId; });
      renderGroupList();
      if (currentGroup && currentGroup.id === data.groupId) {
        currentGroup = null;
        $('#custom-group-chat-container').addClass('hidden');
        $('#welcome-screen').removeClass('hidden');
      }
    });

    socket.on('member_removed_from_group', function (data) {
      if (currentGroup && currentGroup.id === data.groupId) {
        if (!$('#group-info-modal').hasClass('hidden')) {
          openGroupInfo();
        }
      }
    });

    // 自建群输入状态
    socket.on('group_typing', function (data) {
      if (data.chatType === 'cg' && data.groupId && currentGroup && currentGroup.id === data.groupId) {
        const name = data.fromUser ? (data.fromUser.nickname || data.fromUser.username) : '有人';
        $('#cg-typing-status').text(name + ' 正在输入...');
      }
    });

    socket.on('group_stop_typing', function (data) {
      if (data.chatType === 'cg' && data.groupId && currentGroup && currentGroup.id === data.groupId) {
        $('#cg-typing-status').text('');
      }
    });

    // 机器人正在输入
    socket.on('bot_typing', function (data) {
      if (data.chatType === 'cg' && data.groupId && currentGroup && currentGroup.id === data.groupId) {
        showBotTypingIndicator('cg-messages', data.fromUser);
        $('#cg-typing-status').text(formatBotTypingStatusText(data.fromUser)).addClass('bot-typing');
      }
    });

    socket.on('bot_stop_typing', function (data) {
      if (data.chatType === 'cg' && data.groupId && currentGroup && currentGroup.id === data.groupId) {
        removeBotTypingIndicator('cg-messages');
        $('#cg-typing-status').text('').removeClass('bot-typing');
      }
    });

    // 群公告更新
    socket.on('group_announcement_updated', function (data) {
      const g = myGroups.find(function (x) { return x.id === data.groupId; });
      if (g) {
        g.announcement = data.announcement;
        g.announcementTime = data.announcementTime;
        g.announcementPublisher = data.announcementPublisher;
      }
      
      // 如果当前正在查看该群
      if (currentGroup && currentGroup.id === data.groupId) {
        // 更新当前公告数据
        if (typeof currentAnnouncement !== 'undefined') {
          currentAnnouncement = {
            announcement: data.announcement,
            announcementTime: data.announcementTime,
            announcementPublisher: data.announcementPublisher,
            announcementId: data.announcementId,
            readBy: data.readBy || []
          };
        }
        
        // 如果有公告内容，显示横幅
        if (data.announcement && typeof displayAnnouncement === 'function') {
          displayAnnouncement(data.announcement, data.announcementPublisher, data.announcementTime);
          updateAnnouncementBanner(data.announcement, data.announcementId, data.readBy);
          
          // 如果是@所有人，播放提示音
          if (data.atAll && typeof playMessageSound === 'function') {
            playMessageSound();
            showToast('【新公告】' + (data.announcementPublisher || '管理员') + ' 发布了群公告', 'info');
          }
        } else if (!data.announcement && data.recalled) {
          // 公告被撤回
          $('#chat-announcement-banner').remove();
          if (typeof displayAnnouncement === 'function') {
            displayAnnouncement('');
          }
          showToast('群公告已被撤回', 'info');
        }
        
        // 更新群详情弹窗中的公告
        if (!$('#group-info-modal').hasClass('hidden') && typeof checkAnnouncementEditPermission === 'function') {
          loadGroupAnnouncement(data.groupId);
          checkAnnouncementEditPermission(currentGroup);
        }
      }
    });

    // 公告已读更新（管理员收到）
    socket.on('announcement_read_update', function (data) {
      if (currentGroup && currentGroup.id === data.groupId) {
        if (typeof currentAnnouncement !== 'undefined') {
          currentAnnouncement.readBy = data.readBy || [];
        }
        if (typeof updateReadStatus === 'function') {
          updateReadStatus(data.readBy || []);
        }
      }
    });
  };
})(window);
