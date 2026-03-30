// 红包 API 模块
(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.RedPacketAPI = {
    // 创建红包
    createRedPacket: function (data) {
      return ajax({
        url: global.apiUrl('/api/red-packets/create'),
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(data)
      });
    },

    // 获取红包详情
    getRedPacket: function (packetId) {
      return ajax({
        url: global.apiUrl('/api/red-packets/' + packetId),
        method: 'GET'
      });
    },

    // 抢红包
    grabRedPacket: function (packetId, userId, password) {
      const data = { packetId, userId };
      if (password) {
        data.password = password;
      }
      return ajax({
        url: global.apiUrl('/api/red-packets/grab'),
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(data)
      });
    },

    // 获取红包领取记录
    getRedPacketRecords: function (packetId) {
      return ajax({
        url: global.apiUrl('/api/red-packets/' + packetId + '/records'),
        method: 'GET'
      });
    },

    // 获取聊天历史红包
    getChatRedPackets: function (chatType, chatId, userId) {
      return ajax({
        url: global.apiUrl('/api/red-packets/history/' + chatType + '/' + chatId + '?userId=' + userId),
        method: 'GET'
      });
    },

    // 记录点击红包
    clickRedPacket: function (packetId, userId) {
      return ajax({
        url: global.apiUrl('/api/red-packets/click'),
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify({ packetId, userId })
      });
    }
  };
})(window);