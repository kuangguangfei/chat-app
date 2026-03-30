/**
 * Socket.IO 连接工厂（依赖 socket.io 脚本、APP_CONFIG）
 * 事件处理仍在 app.js 的 initSocket 中注册
 */
(function (global) {
  'use strict';

  global.createSocketConnection = function createSocketConnection() {
    if (typeof global.io !== 'function') {
      console.error('[createSocketConnection] 请先加载 Socket.IO 客户端');
      return null;
    }
    var cfg = global.APP_CONFIG || {};
    var url = (cfg.socketUrl || '').trim();
    var opts = cfg.socketOptions;
    if (url) {
      return opts && typeof opts === 'object' ? global.io(url, opts) : global.io(url);
    }
    return global.io();
  };
})(window);
