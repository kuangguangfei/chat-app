(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.MomentsApi = {
    /** mode: 'all' | 'mine' */
    list: function (userId, mode, opts) {
      var path =
        mode === 'mine'
          ? '/api/moments/user/' + userId + '?viewerId=' + encodeURIComponent(userId)
          : '/api/moments/' + userId;
      return ajax({ url: global.apiUrl(path), method: 'GET' }, opts);
    },

    create: function (formData, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/moments'),
          method: 'POST',
          data: formData,
          processData: false,
          contentType: false
        },
        opts
      );
    },

    like: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/moments/like'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    comment: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/moments/comment'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    remove: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/moments/delete'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
