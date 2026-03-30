/**
 * API 路径前缀：与 jQuery $.ajax 配合使用，不改变现有请求逻辑
 */
(function (global) {
  'use strict';

  function getBase() {
    var cfg = global.APP_CONFIG || {};
    return typeof cfg.apiBase === 'string' ? cfg.apiBase : '';
  }

  /**
   * @param {string} path 以 / 开头的路径，或已是完整 http(s) URL
   */
  global.apiUrl = function apiUrl(path) {
    if (!path) return getBase() || '';
    if (/^https?:\/\//i.test(path)) return path;
    var p = path.charAt(0) === '/' ? path : '/' + path;
    var base = getBase().replace(/\/$/, '');
    return base ? base + p : p;
  };
})(window);
