/**
 * 投票相关 HTTP（依赖 jQuery、apiUrl）
 */
(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') {
    console.warn('[VoteApi] 需要 jQuery 与 apiUrl');
    return;
  }

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.VoteApi = {
    /** GET /api/votes/:voteId */
    get: function (voteId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/votes/' + voteId),
          method: 'GET'
        },
        opts
      );
    },

    /** POST /api/votes/create */
    create: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/votes/create'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** POST /api/votes/:voteId/vote */
    cast: function (voteId, payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/votes/' + voteId + '/vote'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** POST /api/votes/:voteId/end */
    end: function (voteId, payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/votes/' + voteId + '/end'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    /** POST /api/votes/:voteId/change */
    change: function (voteId, payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/votes/' + voteId + '/change'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
