(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.GodApi = {
    saveSettings: function (payload, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/god/settings'),
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify(payload)
        },
        opts
      );
    }
  };
})(window);
