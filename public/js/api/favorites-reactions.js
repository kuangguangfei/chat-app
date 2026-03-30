/**
 * 收藏 + 消息表情反应（依赖 jQuery、apiUrl）
 */
(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') {
    console.warn('[FavoriteApi/ReactionApi] 需要 jQuery 与 apiUrl');
    return;
  }

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.FavoriteApi = {
    /** POST /api/favorites/add */
    add: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/favorites/add'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** GET /api/favorites/:userId */
    list: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/favorites/' + userId),
          method: 'GET'
        },
        opts
      );
    },

    /** DELETE /api/favorites/:userId/:favId */
    remove: function (userId, favId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/favorites/' + userId + '/' + favId),
          method: 'DELETE'
        },
        opts
      );
    }
  };

  global.ReactionApi = {
    /** POST /api/reactions/toggle */
    toggle: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/reactions/toggle'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
