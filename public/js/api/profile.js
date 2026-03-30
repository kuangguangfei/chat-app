(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.ProfileApi = {
    /**
     * GET /api/profile/:userId
     * options 可含 viewerId：存在时追加 ?viewerId=（可为空字符串）
     * jQuery 的 success/error 等同名键会传给 $.ajax
     */
    get: function (userId, options) {
      var opts = $.extend({}, options || {});
      var viewerId = opts.viewerId;
      if (Object.prototype.hasOwnProperty.call(opts, 'viewerId')) {
        delete opts.viewerId;
      }
      var path = '/api/profile/' + userId;
      if (viewerId !== undefined) {
        path += '?viewerId=' + encodeURIComponent(viewerId);
      }
      return ajax({ url: global.apiUrl(path), method: 'GET' }, opts);
    },

    update: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/profile/update'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    toggleLike: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/profile/like'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    changePassword: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/profile/change-password'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    deleteAccount: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/account/delete'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    uploadAvatar: function (formData, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/avatar'),
          method: 'POST',
          data: formData,
          processData: false,
          contentType: false
        },
        opts
      );
    },

    uploadBanner: function (formData, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/upload-banner'),
          method: 'POST',
          data: formData,
          processData: false,
          contentType: false
        },
        opts
      );
    },

    getMinimaxProactiveSettings: function (userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/minimax-proactive-settings?userId=' + encodeURIComponent(userId)),
          method: 'GET'
        },
        opts
      );
    },

    saveMinimaxProactiveSettings: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/minimax-proactive-settings'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
