const { v4: uuidv4 } = require('uuid');

function registerCoinsRoutes(app, deps) {
  const { readData, writeData, USERS_FILE, USER_COINS_FILE } = deps;

  // 初始化用户积分数据
  app.post('/api/coins/init', (req, res) => {
    const { userId } = req.body;
    
    if (!userId) {
      return res.json({ success: false, message: '用户ID不能为空' });
    }

    const coinsData = readData(USER_COINS_FILE);
    
    // 如果用户已初始化则返回
    if (coinsData.user_coins[userId]) {
      return res.json({ success: true, balance: coinsData.user_coins[userId].balance });
    }

    // 初始化用户积分数据
    coinsData.user_coins[userId] = {
      balance: 100,  // 初始积分
      totalEarned: 100,
      totalSpent: 0,
      dailyBonus: {
        lastBonusDate: 0,
        consecutiveDays: 0
      },
      earningsLog: [
        {
          type: 'initial',
          amount: 100,
          timestamp: Date.now(),
          description: '初始注册奖励'
        }
      ],
      spendingLog: []
    };

    writeData(USER_COINS_FILE, coinsData);

    res.json({ success: true, balance: 100 });
  });

  // 获取用户积分信息
  app.get('/api/coins/:userId', (req, res) => {
    const { userId } = req.params;
    const coinsData = readData(USER_COINS_FILE);
    const userCoins = coinsData.user_coins[userId];

    if (!userCoins) {
      return res.json({ success: false, message: '用户未初始化积分' });
    }

    res.json({
      success: true,
      data: {
        balance: userCoins.balance,
        totalEarned: userCoins.totalEarned,
        totalSpent: userCoins.totalSpent,
        consecutiveDays: userCoins.dailyBonus.consecutiveDays,
        lastSignInDate: userCoins.dailyBonus.lastBonusDate,
        earningsLog: userCoins.earningsLog || [],
        spendingLog: userCoins.spendingLog || []
      }
    });
  });

  // 每日签到奖励
  app.post('/api/coins/daily-bonus', (req, res) => {
    const { userId } = req.body;
    
    if (!userId) {
      return res.json({ success: false, message: '用户ID不能为空' });
    }

    const coinsData = readData(USER_COINS_FILE);
    const userCoins = coinsData.user_coins[userId];

    if (!userCoins) {
      return res.json({ success: false, message: '用户未初始化积分' });
    }

    const today = new Date().setHours(0, 0, 0, 0);
    const lastBonusDate = userCoins.dailyBonus.lastBonusDate;

    // 检查今天是否已经签到
    if (lastBonusDate === today) {
      return res.json({ 
        success: false, 
        message: '今天已经签到过了',
        alreadySigned: true
      });
    }

    const yesterday = today - 24 * 60 * 60 * 1000;
    let bonusAmount = 100;  // 基础签到奖励
    let consecutiveDays = userCoins.dailyBonus.consecutiveDays;

    // 判断是否连续签到
    if (lastBonusDate === yesterday) {
      consecutiveDays++;
      // 连续签到奖励:每多一天多10积分,最高200
      bonusAmount = Math.min(100 + (consecutiveDays - 1) * 10, 200);
    } else {
      consecutiveDays = 1;
    }

    // 更新用户积分
    userCoins.balance += bonusAmount;
    userCoins.totalEarned += bonusAmount;
    userCoins.dailyBonus.lastBonusDate = today;
    userCoins.dailyBonus.consecutiveDays = consecutiveDays;
    userCoins.earningsLog.push({
      type: 'daily_login',
      amount: bonusAmount,
      timestamp: Date.now(),
      description: `每日签到奖励(连续${consecutiveDays}天)`
    });

    writeData(USER_COINS_FILE, coinsData);

    res.json({
      success: true,
      bonus: bonusAmount,
      balance: userCoins.balance,
      consecutiveDays: consecutiveDays,
      message: `签到成功,获得${bonusAmount}积分`
    });
  });

  // 管理员添加积分(测试用)
  app.post('/api/coins/add', (req, res) => {
    const { userId, amount, reason } = req.body;
    
    if (!userId || !amount) {
      return res.json({ success: false, message: '参数不完整' });
    }

    const coinsData = readData(USER_COINS_FILE);
    const userCoins = coinsData.user_coins[userId];

    if (!userCoins) {
      return res.json({ success: false, message: '用户未初始化积分' });
    }

    userCoins.balance += amount;
    userCoins.totalEarned += amount;
    userCoins.earningsLog.push({
      type: 'admin_add',
      amount: amount,
      timestamp: Date.now(),
      description: reason || '管理员添加'
    });

    writeData(USER_COINS_FILE, coinsData);

    res.json({
      success: true,
      balance: userCoins.balance,
      message: `成功添加${amount}积分`
    });
  });
}

module.exports = registerCoinsRoutes;
