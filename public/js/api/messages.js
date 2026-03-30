/**
 * 消息相关 HTTP API（依赖全局 jQuery、apiUrl）
 * 与 socket 发送/撤回互补，仅封装 $.ajax
 */
(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') {
    console.warn('[MessageApi] 需要 jQuery 与 apiUrl');
    return;
  }

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.MessageApi = {
    /** 私聊历史 GET /api/messages/:userId/:friendId */
    fetchPrivateMessages: function (userId, friendId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/messages/' + userId + '/' + friendId),
          method: 'GET'
        },
        opts
      );
    },

    /** 删除私聊消息（对自己隐藏）POST /api/messages/delete */
    deletePrivateMessage: function (userId, friendId, messageId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/messages/delete'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ userId: userId, friendId: friendId, messageId: messageId })
        },
        opts
      );
    },

    /** 用户大厅消息 GET /api/group/messages */
    fetchHallMessages: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/group/messages'),
          method: 'GET',
          data: { userId: userId }
        },
        opts
      );
    },

    /** 自建群消息 GET /api/groups/:groupId/messages */
    fetchCustomGroupMessages: function (groupId, userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/' + groupId + '/messages'),
          method: 'GET',
          data: { userId: userId }
        },
        opts
      );
    },

    /** 删除群聊消息（对自己隐藏）POST /api/group-messages/delete */
    deleteGroupMessage: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/group-messages/delete'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** 清除私聊记录 POST /api/messages/clear */
    clearPrivateChat: function (userId, friendId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/messages/clear'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ userId: userId, friendId: friendId })
        },
        opts
      );
    },

    /** 彻底清空与某好友的私聊 POST /api/messages/clear-all */
    clearPrivateChatAll: function (userId, friendId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/messages/clear-all'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ userId: userId, friendId: friendId })
        },
        opts
      );
    },

    /** 清空用户大厅 POST /api/group/messages/clear-all */
    clearHallChatAll: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/group/messages/clear-all'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ userId: userId })
        },
        opts
      );
    },

    /** 清空自建群 POST /api/groups/:groupId/messages/clear-all */
    clearCustomGroupChatAll: function (groupId, userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/' + groupId + '/messages/clear-all'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ userId: userId })
        },
        opts
      );
    },

    /** 编辑消息 POST /api/messages/edit */
    editMessage: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/messages/edit'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
