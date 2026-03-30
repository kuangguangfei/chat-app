// 积分系统 API 模块
(function (global) {
  'use strict';
  var $ = global.jQuery;
  if (!$ || typeof global.apiUrl !== 'function') return;

  function ajax(base, opts) {
    return $.ajax($.extend(true, {}, base, opts || {}));
  }

  global.CoinsAPI = {
    // 初始化用户积分
    initCoins: function (userId) {
      return ajax({
        url: global.apiUrl('/api/coins/init'),
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify({ userId })
      });
    },

    // 获取用户积分信息
    getUserCoins: function (userId) {
      return ajax({
        url: global.apiUrl('/api/coins/' + userId),
        method: 'GET'
      });
    },

    // 每日签到
    dailyBonus: function (userId) {
      return ajax({
        url: global.apiUrl('/api/coins/daily-bonus'),
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify({ userId })
      });
    },

    // 管理员添加积分(测试用)
    addCoins: function (userId, amount, reason) {
      return ajax({
        url: global.apiUrl('/api/coins/add'),
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify({ userId, amount, reason })
      });
    }
  };
})(window);