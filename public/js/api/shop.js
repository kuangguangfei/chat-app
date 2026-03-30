/**
 * 商城 API
 */
const ShopAPI = {
  // 获取商品列表
  getProducts(type, rarity) {
    let url = '/api/shop/products';
    const params = [];
    if (type) params.push(`type=${type}`);
    if (rarity) params.push(`rarity=${rarity}`);
    if (params.length) url += '?' + params.join('&');
    
    return $.ajax({
      url,
      method: 'GET',
      dataType: 'json'
    });
  },

  // 获取商品详情
  getProduct(productId) {
    return $.ajax({
      url: `/api/shop/products/${productId}`,
      method: 'GET',
      dataType: 'json'
    });
  },

  // 获取用户背包
  getInventory(userId) {
    return $.ajax({
      url: `/api/shop/inventory/${userId}`,
      method: 'GET',
      dataType: 'json'
    });
  },

  // 购买商品
  purchase(userId, productId) {
    return $.ajax({
      url: '/api/shop/purchase',
      method: 'POST',
      contentType: 'application/json',
      data: JSON.stringify({ userId, productId }),
      dataType: 'json'
    });
  },

  // 装备/使用商品
  equip(userId, productId, unequip = false) {
    return $.ajax({
      url: '/api/shop/equip',
      method: 'POST',
      contentType: 'application/json',
      data: JSON.stringify({ userId, productId, unequip }),
      dataType: 'json'
    });
  },

  // 获取已装备的特效
  getEquipped(userId) {
    return $.ajax({
      url: `/api/shop/equipped/${userId}`,
      method: 'GET',
      dataType: 'json'
    });
  },

  // 获取交易记录
  getTransactions(userId, limit = 20, offset = 0) {
    return $.ajax({
      url: `/api/shop/transactions/${userId}?limit=${limit}&offset=${offset}`,
      method: 'GET',
      dataType: 'json'
    });
  }
};
