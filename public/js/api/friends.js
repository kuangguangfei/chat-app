/**
 * 好友相关 HTTP：列表、搜索、申请、备注、好友分组（依赖 jQuery、apiUrl）
 */
(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') {
    console.warn('[FriendApi] 需要 jQuery 与 apiUrl');
    return;
  }

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.FriendApi = {
    /** GET /api/search?keyword= */
    searchUsers: function (keyword, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/search'),
          method: 'GET',
          data: { keyword: keyword }
        },
        opts
      );
    },

    /** GET /api/friends/:userId */
    listFriends: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/' + userId),
          method: 'GET'
        },
        opts
      );
    },

    /** POST /api/friends/add */
    addFriend: function (userId, friendId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/add'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ userId: userId, friendId: friendId })
        },
        opts
      );
    },

    /** POST /api/friends/remove */
    removeFriend: function (userId, friendId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/remove'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ userId: userId, friendId: friendId })
        },
        opts
      );
    },

    /** GET /api/friends/requests/:userId */
    listRequests: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/requests/' + userId),
          method: 'GET'
        },
        opts
      );
    },

    /** POST /api/friends/request/handle */
    handleRequest: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/request/handle'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** POST /api/friends/request */
    sendRequest: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/request'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** GET /api/friends/remarks/:userId */
    getRemarks: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/remarks/' + userId),
          method: 'GET'
        },
        opts
      );
    },

    /** POST /api/friends/remark */
    saveRemark: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friends/remark'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** GET /api/friend-groups/:userId */
    listGroups: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friend-groups/' + userId),
          method: 'GET'
        },
        opts
      );
    },

    /** POST /api/friend-groups/:userId  body: { name } */
    createGroup: function (userId, name, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friend-groups/' + userId),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({ name: name })
        },
        opts
      );
    },

    /** PUT /api/friend-groups/:userId/:groupId */
    renameGroup: function (userId, groupId, newName, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friend-groups/' + userId + '/' + groupId),
          method: 'PUT',
          contentType: 'application/json',
          data: JSON.stringify({ name: newName })
        },
        opts
      );
    },

    /** DELETE /api/friend-groups/:userId/:groupId */
    deleteGroup: function (userId, groupId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friend-groups/' + userId + '/' + groupId),
          method: 'DELETE'
        },
        opts
      );
    },

    /** POST /api/friend-groups/:userId/move  body: { friendId, groupId } */
    moveFriend: function (userId, payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/friend-groups/' + userId + '/move'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
