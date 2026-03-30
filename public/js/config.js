/**
 * 前端全局配置（可按部署环境修改）
 * - apiBase：REST 前缀。空字符串 = 与页面同源；前后端分离时可设为 'https://api.example.com'
 * - socketUrl：Socket.IO 连接地址。空字符串 = 默认同源；若 WebSocket 单独域名可设为完整 URL
 * - socketOptions：可选，传给 io(url, options) 的第二个参数（如 path: '/custom/socket.io'）
 */
window.APP_CONFIG = window.APP_CONFIG || {};
if (typeof window.APP_CONFIG.apiBase !== 'string') {
  window.APP_CONFIG.apiBase = '';
}
if (typeof window.APP_CONFIG.socketUrl !== 'string') {
  window.APP_CONFIG.socketUrl = '';
}
