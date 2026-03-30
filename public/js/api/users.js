(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.UsersApi = {
    list: function (opts) {
      return ajax({ url: global.apiUrl('/api/users'), method: 'GET' }, opts);
    }
  };
})(window);
