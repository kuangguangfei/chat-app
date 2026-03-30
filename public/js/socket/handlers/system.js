/**
 * Socket：连接生命周期、好友关系通知、朋友圈/点赞/大神、跨会话 UI（编辑/表情）
 * 依赖全局：currentUser, socket 由参数传入；其余与 app.js 相同
 */
(function (global) {
  'use strict';

  global.registerSocketHandlersSystem = function (socket) {
    socket.on('connect', function () {
      console.log('Socket connected');
      socket.emit('user_online', { userId: currentUser.id });
    });

    socket.on('disconnect', function () {
      console.log('Socket disconnected');
    });

    socket.on('friend_online', function (data) {
      updateFriendStatus(data.userId, true);
      if (currentFriend && currentFriend.id === data.userId) {
        updateChatHeaderStatus(true);
      }
    });

    socket.on('friend_offline', function (data) {
      updateFriendStatus(data.userId, false);
      if (currentFriend && currentFriend.id === data.userId) {
        updateChatHeaderStatus(false);
      }
    });

    socket.on('online_friends', function (onlineFriendIds) {
      onlineFriendIds.forEach(function (friendId) {
        updateFriendStatus(friendId, true);
      });
    });

    socket.on('new_friend', function (data) {
      loadFriends();
      showToast('你有新的好友 🎉', 'success');
      if (data && data.friendId) {
        _clearFriendFlags(data.friendId);
        if (currentFriend && currentFriend.id === data.friendId) {
          $('#message-input').prop('disabled', false).attr('placeholder', '输入消息...');
          $('#send-btn').prop('disabled', false);
          $('#messages-container .not-friend-tip').remove();
        }
      }
    });

    socket.on('new_moment', function () {
      showMomentsBadge();
    });

    socket.on('received_like', function (data) {
      showToast(`${data.fromNickname} 赞了你 👍 当前获赞 ${data.likeCount}`, 'success');
      playMessageSound();
      loadMyBadgeLevel();
    });

    socket.on('god_entrance', function (data) {
      // 防重复 - 同一用户3秒内不重复显示
      const key = `god_entrance_${data.userId}`;
      if (window[key]) return;
      window[key] = true;
      setTimeout(() => { window[key] = false; }, 3000);
      showGodEntranceBanner(data.nickname, data.entrance, data.avatar);
    });

    socket.on('god_group_entrance', function (data) {
      // 防重复 - 同一用户同一群10秒内不重复显示
      const key = `god_group_entrance_${data.userId}_${data.groupType}_${data.groupId || 'hall'}`;
      if (window[key]) return;
      window[key] = true;
      setTimeout(() => { window[key] = false; }, 10000);
      showGodGroupEntrance(data.nickname, data.entrance, data.groupId, data.groupType, data.avatar);
    });

    socket.on('message_edited', function (data) {
      const $msg = $(`[data-message-id="${data.messageId}"]`);
      if (!$msg.length) return;
      const $content = $msg.find('.message-bubble, .message-content-no-bubble').first();
      $content.find('.msg-text-content').text(data.newContent);
      if (!$content.find('.msg-edited-tag').length) {
        $content.append('<span class="msg-edited-tag">已编辑</span>');
      }
    });

    socket.on('reaction_updated', function (data) {
      renderReactions(data.messageId, data.reactions);
    });

    socket.on('friend_request', function (request) {
      friendRequests.push(request);
      renderFriendRequests();
      showToast('收到新的好友申请', 'info');
      playMessageSound();
    });

    socket.on('pending_friend_requests', function (requests) {
      friendRequests = requests;
      renderFriendRequests();
    });

    socket.on('friend_request_accepted', function (data) {
      loadFriends();
      showToast('对方已同意你的好友申请 🎉', 'success');
      if (data && data.friendId) {
        _clearFriendFlags(data.friendId);
      }
      if (currentFriend) {
        _clearFriendFlags(currentFriend.id);
        $('#message-input').prop('disabled', false).attr('placeholder', '输入消息...');
        $('#send-btn').prop('disabled', false);
        $('#messages-container .not-friend-tip').remove();
      }
    });
  };
})(window);
