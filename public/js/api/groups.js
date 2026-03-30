(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.GroupsApi = {
    listMine: function (userId, opts) {
      return ajax(
        { url: global.apiUrl('/api/groups/' + userId), method: 'GET' },
        opts
      );
    },

    create: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/create'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    invite: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/invite'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    generateInvite: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/generate-invite'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    getInvitePreview: function (code, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/invite/' + code),
          method: 'GET'
        },
        opts
      );
    },

    joinByInvite: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/join-by-invite'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    getInfo: function (groupId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/info/' + groupId),
          method: 'GET'
        },
        opts
      );
    },

    rename: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/rename'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    leave: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/leave'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    setAdmin: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/set-admin'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    removeAdmin: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/remove-admin'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    mute: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/mute'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    unmute: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/unmute'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    removeMember: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/remove-member'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    // 群公告
    updateAnnouncement: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/announcement'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    getAnnouncement: function (groupId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/announcement/' + groupId),
          method: 'GET'
        },
        opts
      );
    },

    confirmReadAnnouncement: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/announcement/read'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    getAnnouncementHistory: function (groupId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/announcement/history/' + groupId),
          method: 'GET'
        },
        opts
      );
    },

    recallAnnouncement: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/groups/announcement/recall'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
