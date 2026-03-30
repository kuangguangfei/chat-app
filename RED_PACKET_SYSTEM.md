# 红包和积分系统使用说明

## 功能概述

本系统实现了完整的虚拟货币积分和红包功能,包括:

1. **积分系统**
   - 用户注册自动获得100初始积分
   - 每日签到获得积分奖励(连续签到奖励递增)
   - 积分余额实时显示
   - 积分收支记录

2. **红包功能**
   - 拼手气红包(随机金额)
   - 普通红包(平均分配)
   - 支持私聊、大厅、群聊发送
   - 抢红包和开红包动画效果
   - 运气王标识
   - 红包领取记录
   - 24小时过期机制

## 数据结构

### 用户积分数据 (data/user_coins.json)
```json
{
  "user_coins": {
    "userId": {
      "balance": 1000,              // 当前余额
      "totalEarned": 1000,          // 累计获得
      "totalSpent": 0,              // 累计支出
      "dailyBonus": {
        "lastBonusDate": 0,         // 上次签到时间
        "consecutiveDays": 0        // 连续签到天数
      },
      "earningsLog": [],             // 获得记录
      "spendingLog": []             // 支出记录
    }
  }
}
```

### 红包数据 (data/red_packets.json)
```json
{
  "red_packets": {
    "packetId": {
      "id": "packetId",
      "senderId": "senderUserId",
      "senderName": "senderName",
      "avatar": "/uploads/avatar.png",
      "chatType": "private|hall|group",
      "chatId": "chatId",
      "type": "random|average",
      "amount": 100,
      "count": 10,
      "greeting": "恭喜发财,大吉大利",
      "createdAt": 1234567890,
      "expireAt": 1234567890,
      "isExpired": false,
      "isGrabbed": false,
      "grabbed": {
        "userId": {
          "userId": "userId",
          "username": "username",
          "amount": 10,
          "grabbedAt": 1234567890,
          "isLucky": false
        }
      }
    }
  }
}
```

## API接口

### 积分相关

1. **初始化用户积分**
   - POST `/api/coins/init`
   - 参数: `{ userId }`
   - 返回: `{ success, balance }`

2. **获取用户积分信息**
   - GET `/api/coins/:userId`
   - 返回: `{ success, data: { balance, totalEarned, totalSpent, consecutiveDays } }`

3. **每日签到**
   - POST `/api/coins/daily-bonus`
   - 参数: `{ userId }`
   - 返回: `{ success, bonus, balance, consecutiveDays, message, alreadySigned }`

4. **管理员添加积分**
   - POST `/api/coins/add`
   - 参数: `{ userId, amount, reason }`
   - 返回: `{ success, balance, message }`

### 红包相关

1. **创建红包**
   - POST `/api/red-packets/create`
   - 参数: `{ senderId, chatType, chatId, type, amount, count, greeting }`
   - 返回: `{ success, packetId, balance, message }`

2. **获取红包详情**
   - GET `/api/red-packets/:packetId`
   - 返回: `{ success, data: redPacket }`

3. **抢红包**
   - POST `/api/red-packets/grab`
   - 参数: `{ packetId, userId }`
   - 返回: `{ success, amount, balance, remainingCount, message, grabbed }`

4. **获取红包领取记录**
   - GET `/api/red-packets/:packetId/records`
   - 返回: `{ success, data: { packetInfo, grabList } }`

## Socket事件

### 红包发送
- `red_packet_sent` - 私聊红包
- `hall_red_packet_sent` - 大厅红包
- `group_red_packet_sent` - 群红包

### 红包被抢
- `red_packet_grabbed` - 私聊红包被抢
- `hall_red_packet_grabbed` - 大厅红包被抢
- `group_red_packet_grabbed` - 群红包被抢

## 使用说明

### 发送红包

1. 在聊天输入框点击红包图标 🎁
2. 选择红包类型:
   - 拼手气红包:金额随机分配,适合多人抢
   - 普通红包:平均分配,每人金额相同
3. 输入积分金额和红包个数
4. 输入祝福语(可选,默认"恭喜发财,大吉大利")
5. 点击"塞钱进红包"发送

### 抢红包

1. 点击聊天中的红包图标
2. 点击"开"按钮
3. 查看抢到的积分金额
4. 3秒后自动显示红包详情

### 查看积分

1. 点击用户信息旁的积分图标
2. 查看当前余额、累计获得、累计支出
3. 点击"每日签到"获取签到奖励

## 红包规则

1. **金额限制**
   - 单个红包最少1积分
   - 单个红包最多100个
   - 红包总金额必须大于等于红包数量

2. **抢红包规则**
   - 不能抢自己的红包
   - 每人每个红包只能抢一次
   - 红包24小时后过期
   - 过期红包可以查看,但不能抢

3. **拼手气红包算法**
   - 每人至少1积分
   - 随机分配,可能差异较大
   - 抢到金额最大的为"运气王"

4. **普通红包算法**
   - 平均分配金额
   - 可能有余数分配到最后一个红包

## 每日签到规则

1. **基础奖励**:每天100积分
2. **连续奖励**:每多连续一天多10积分
3. **最高奖励**:每天最多200积分
4. **重置规则**:中断签到后连续天数重置为1

## 文件结构

```
src/server/routes/
  ├── coinsRoutes.js       # 积分系统路由
  └── redPacketRoutes.js   # 红包功能路由

public/js/
  ├── api/
  │   ├── coins.js        # 积分API模块
  │   └── red-packet.js  # 红包API模块
  └── socket/handlers/
      └── redPacket.js    # 红包Socket处理器

public/css/
  └── red-packet.css      # 红包样式文件

data/
  ├── user_coins.json     # 用户积分数据
  └── red_packets.json    # 红包数据
```

## 测试

1. 启动服务器:
   ```bash
   npm start
   # 或
   node server.js
   ```

2. 访问应用: `http://localhost:3000`

3. 测试步骤:
   - 注册/登录账号
   - 查看积分余额(应显示100)
   - 点击每日签到领取奖励
   - 发送红包测试
   - 用另一个账号抢红包

## 注意事项

1. 积分不足时无法发送红包
2. 红包过期后可以查看领取记录
3. 连续签到奖励需要每天登录
4. 红包数据实时通过Socket.IO推送
5. 支持暗色主题

## 扩展建议

1. 添加积分商城功能
2. 支持积分转账
3. 添加积分任务系统
4. 支持红包退款功能
5. 添加红包群发功能
6. 支持积分提现(如对接支付系统)
7. 添加积分兑换虚拟道具功能
