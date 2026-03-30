const { v4: uuidv4 } = require('uuid');

function registerShopRoutes(app, deps) {
  const { readData, writeData, PRODUCTS_FILE, USER_INVENTORY_FILE, TRANSACTIONS_FILE, USER_COINS_FILE } = deps;

  // 获取商品列表
  app.get('/api/shop/products', (req, res) => {
    const { type, rarity } = req.query;
    const productsData = readData(PRODUCTS_FILE) || { products: [] };
    let products = productsData.products || [];

    // 按类型筛选
    if (type) {
      products = products.filter(p => p.type === type);
    }

    // 按稀有度筛选
    if (rarity) {
      products = products.filter(p => p.rarity === rarity);
    }

    res.json({ success: true, data: products });
  });

  // 获取单个商品详情
  app.get('/api/shop/products/:productId', (req, res) => {
    const { productId } = req.params;
    const productsData = readData(PRODUCTS_FILE) || { products: [] };
    const product = (productsData.products || []).find(p => p.id === productId);

    if (!product) {
      return res.json({ success: false, message: '商品不存在' });
    }

    res.json({ success: true, data: product });
  });

  // 获取用户背包
  app.get('/api/shop/inventory/:userId', (req, res) => {
    const { userId } = req.params;
    const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
    const inventory = inventoryData.user_inventory[userId] || {
      items: [],
      active_frame: null,
      active_theme: null,
      active_entrance: null,
      active_bubble: null
    };

    // 获取商品详情
    const productsData = readData(PRODUCTS_FILE);
    const itemsWithDetails = inventory.items.map(item => {
      const product = (productsData.products || []).find(p => p.id === item.item_id);
      return {
        ...item,
        product: product || null
      };
    });

    res.json({
      success: true,
      data: {
        ...inventory,
        items: itemsWithDetails
      }
    });
  });

  // 购买商品
  app.post('/api/shop/purchase', (req, res) => {
    const { userId, productId } = req.body;

    if (!userId || !productId) {
      return res.json({ success: false, message: '参数不完整' });
    }

    // 获取商品信息
    const productsData = readData(PRODUCTS_FILE) || { products: [] };
    const product = (productsData.products || []).find(p => p.id === productId);

    if (!product) {
      return res.json({ success: false, message: '商品不存在' });
    }

    // 检查库存
    if (product.stock !== null && product.stock <= 0) {
      return res.json({ success: false, message: '商品已售罄' });
    }

    // 获取用户余额
    const coinsData = readData(USER_COINS_FILE) || { user_coins: {} };
    const userCoins = coinsData.user_coins[userId];

    if (!userCoins) {
      return res.json({ success: false, message: '用户未初始化积分' });
    }

    // 检查余额
    if (userCoins.balance < product.price) {
      return res.json({ success: false, message: '余额不足' });
    }

    // 获取用户背包
    const inventoryData = readData(USER_INVENTORY_FILE);
    if (!inventoryData.user_inventory[userId]) {
      inventoryData.user_inventory[userId] = {
        items: [],
        active_frame: null,
        active_theme: null,
        active_entrance: null,
        active_bubble: null
      };
    }
    const inventory = inventoryData.user_inventory[userId];

    // 检查是否已拥有永久商品
    const existingItem = inventory.items.find(item => item.item_id === productId);
    if (existingItem && product.duration === 'permanent') {
      return res.json({ success: false, message: '您已拥有该商品' });
    }

    // 扣除余额
    userCoins.balance -= product.price;
    userCoins.totalSpent = (userCoins.totalSpent || 0) + product.price;
    userCoins.spendingLog = userCoins.spendingLog || [];
    userCoins.spendingLog.push({
      type: 'shop_purchase',
      amount: product.price,
      timestamp: Date.now(),
      description: `购买商品: ${product.name}`
    });

    // 添加商品到背包
    const newItem = {
      item_id: productId,
      acquired_at: Date.now(),
      expires_at: product.duration === 'permanent' ? null : Date.now() + product.duration * 24 * 60 * 60 * 1000,
      is_active: false
    };
    inventory.items.push(newItem);

    // 如果是主题/头像框/入场特效/气泡，自动激活
    if (product.type === 'theme') {
      inventory.active_theme = product.css_class;
    } else if (product.type === 'avatar_frame') {
      inventory.active_frame = product.css_class;
    } else if (product.type === 'entrance') {
      inventory.active_entrance = product.css_class;
      // 首次购买入场特效时，默认开启群聊入场展示开关
      inventory.entrance_display_enabled = true;
    } else if (product.type === 'bubble') {
      inventory.active_bubble = product.css_class;
    }

    // 减少库存
    if (product.stock !== null) {
      product.stock -= 1;
    }

    // 记录交易
    const transactionsData = readData(TRANSACTIONS_FILE) || { transactions: [] };
    transactionsData.transactions.push({
      id: `tx_${uuidv4()}`,
      user_id: userId,
      item_id: productId,
      item_name: product.name,
      price: product.price,
      currency: product.currency,
      type: 'purchase',
      timestamp: Date.now()
    });

    // 保存数据
    writeData(USER_COINS_FILE, coinsData);
    writeData(USER_INVENTORY_FILE, inventoryData);
    writeData(PRODUCTS_FILE, productsData);
    writeData(TRANSACTIONS_FILE, transactionsData);

    res.json({
      success: true,
      message: `成功购买 ${product.name}`,
      data: {
        balance: userCoins.balance,
        item: newItem,
        active_entrance: inventory.active_entrance,
        entrance_display_enabled: inventory.entrance_display_enabled || false
      }
    });
  });

  // 装备/使用商品
  app.post('/api/shop/equip', (req, res) => {
    const { userId, productId, unequip } = req.body;

    if (!userId || !productId) {
      return res.json({ success: false, message: '参数不完整' });
    }

    // 获取商品信息
    const productsData = readData(PRODUCTS_FILE) || { products: [] };
    const product = (productsData.products || []).find(p => p.id === productId);

    if (!product) {
      return res.json({ success: false, message: '商品不存在' });
    }

    // 获取用户背包
    const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
    const inventory = inventoryData.user_inventory[userId];

    if (!inventory) {
      return res.json({ success: false, message: '背包为空' });
    }

    // 检查是否拥有该商品
    const hasItem = inventory.items.some(item => item.item_id === productId);
    if (!hasItem) {
      return res.json({ success: false, message: '您未拥有该商品' });
    }

    // 更新装备状态
    if (product.type === 'theme') {
      inventory.active_theme = unequip ? null : product.css_class;
    } else if (product.type === 'avatar_frame') {
      inventory.active_frame = unequip ? null : product.css_class;
    } else if (product.type === 'entrance') {
      inventory.active_entrance = unequip ? null : product.css_class;
    } else if (product.type === 'bubble') {
      inventory.active_bubble = unequip ? null : product.css_class;
    }

    // 更新物品的激活状态
    inventory.items.forEach(item => {
      if (item.item_id === productId) {
        item.is_active = !unequip;
      } else if (!unequip && item.item_id.startsWith(product.type)) {
        // 同类型其他物品取消激活
        item.is_active = false;
      }
    });

    writeData(USER_INVENTORY_FILE, inventoryData);

    res.json({
      success: true,
      message: unequip ? '已卸下' : '已装备',
      data: {
        active_frame: inventory.active_frame,
        active_theme: inventory.active_theme,
        active_entrance: inventory.active_entrance,
        active_bubble: inventory.active_bubble
      }
    });
  });

  // 获取用户已装备的特效
  app.get('/api/shop/equipped/:userId', (req, res) => {
    const { userId } = req.params;
    const inventoryData = readData(USER_INVENTORY_FILE) || { user_inventory: {} };
    const inventory = inventoryData.user_inventory[userId];

    if (!inventory) {
      return res.json({
        success: true,
        data: {
          frame: null,
          theme: null,
          entrance: null,
          bubble: null,
          entrance_display_enabled: false
        }
      });
    }

    res.json({
      success: true,
      data: {
        frame: inventory.active_frame,
        theme: inventory.active_theme,
        entrance: inventory.active_entrance,
        bubble: inventory.active_bubble,
        entrance_display_enabled: inventory.entrance_display_enabled || false
      }
    });
  });

  // 获取交易记录
  app.get('/api/shop/transactions/:userId', (req, res) => {
    const { userId } = req.params;
    const { limit = 20, offset = 0 } = req.query;

    const transactionsData = readData(TRANSACTIONS_FILE) || { transactions: [] };
    const transactions = (transactionsData.transactions || [])
      .filter(t => t.user_id === userId)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(parseInt(offset), parseInt(offset) + parseInt(limit));

    res.json({ success: true, data: transactions });
  });

  // 管理员添加商品（可选）
  app.post('/api/shop/admin/add-product', (req, res) => {
    const { name, type, rarity, price, currency, duration, icon, description, css_class } = req.body;

    if (!name || !type || !price || !css_class) {
      return res.json({ success: false, message: '参数不完整' });
    }

    const productsData = readData(PRODUCTS_FILE);
    const newProduct = {
      id: `${type}_${css_class}_${Date.now()}`,
      name,
      type,
      rarity: rarity || 'common',
      price: parseInt(price),
      currency: currency || 'coins',
      duration: duration || 'permanent',
      icon: icon || '🎁',
      description: description || '',
      css_class,
      preview: `${type}_${css_class}_preview`,
      is_limited: false,
      stock: null,
      created_at: Date.now()
    };

    productsData.products.push(newProduct);
    writeData(PRODUCTS_FILE, productsData);

    res.json({ success: true, data: newProduct });
  });
}

module.exports = registerShopRoutes;
