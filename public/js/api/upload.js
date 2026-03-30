(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  /** 通用文件上传 POST /api/upload（multipart） */
  global.UploadApi = {
    file: function (formData, opts) {
      return ajax(
        {
          url: global.apiUrl('/api/upload'),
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
