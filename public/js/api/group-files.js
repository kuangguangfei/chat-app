(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.GroupFilesApi = {
    list: function (groupId, userId, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/group-files/' + groupId),
          method: 'GET',
          data: { userId: userId }
        },
        opts
      );
    },

    remove: function (groupId, fileId, payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/group-files/' + groupId + '/' + fileId),
          method: 'DELETE',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    },

    upload: function (groupId, formData, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/group-files/' + groupId + '/upload'),
          method: 'POST',
          data: formData,
          processData: false,
          contentType: false
        },
        opts
      );
    }
  };
})(window);
