# 🤖 AI 机器人功能

支持多个国产 AI 大模型机器人，包括 ChatGLM、DeepSeek、Quen、MiniMax 和讯飞星火！

## 支持的机器人

| 机器人 | 提供商 | 免费额度 | 特点 |
|--------|--------|---------|------|
| **ChatGLM** | 智谱 AI | 完全免费 | 中文对话流畅 |
| **DeepSeek** | 深度求索 | 500万 Tokens | 代码能力极强 |
| **MiniMax** | MiniMax | 按量计费 | 性能强大 |
| **讯飞星火** | 科大讯飞 | 永久免费 | 语音技术强 |

## 快速开始

### 1. 获取 API Key

**ChatGLM:** https://open.bigmodel.cn/

**DeepSeek:** https://platform.deepseek.com/


**MiniMax:** https://api.edgefn.net/

**讯飞星火:** https://xinghuo.xfyun.cn/sparkapi

### 2. 配置环境变量

编辑 `.env` 文件：

```env
# ChatGLM 配置
ZHIPU_API_KEY=your-zhipu-api-key
ZHIPU_MODEL=GLM-5

# DeepSeek 配置
DEEPSEEK_API_KEY=your-deepseek-api-key
DEEPSEEK_MODEL=deepseek-chat

# 讯飞星火配置
SPARK_APP_ID=your-spark-app-id
SPARK_API_KEY=your-spark-api-key
SPARK_API_SECRET=your-spark-api-secret
```

### 3. 添加机器人为好友

1. 在好友列表中搜索 `ChatGLM`、`DeepSeek`、`Quen`、`MiniMax` 或 `讯飞星火`
2. 点击"添加好友"
3. 机器人会自动接受请求并发送欢迎消息

### 4. 开始对话

**群聊中使用：**
```
@ChatGLM 你好，请介绍一下自己
@DeepSeek 帮我写一段 JavaScript 代码
@讯飞星火 用Python写一个猜数字游戏
```

**私聊中使用（无需@）：**
```
你好，请介绍一下自己
帮我写一段 JavaScript 代码
解释一下什么是区块链
```

## 对话记忆功能

所有机器人都支持**对话记忆**！

**记忆规则：**

| 场景 | 记忆轮数 | 说明 |
|-----|---------|------|
| **私聊** | **100轮** | 每个用户独立记忆 |
| **群聊** | **10轮** | 每个群独立记忆 |
| **过期** | 30分钟 | 无对话自动清空 |

**清空记忆：** 发送"清空记忆"即可

## 各机器人特点

### ChatGLM（智谱 AI）
- 中文对话能力强
- 完全免费
- 适合日常聊天

### DeepSeek（深度求索）
- 代码生成能力极强
- 数学推理出色
- 适合编程问题

### 讯飞星火（科大讯飞）
- 永久免费
- 语音技术强
- 中文理解精准

## 故障排查

### 机器人没有回复？

1. 检查对应的 API Key 是否配置正确
2. 群聊中确认消息中包含了 `@机器人名`
3. 私聊中确认已经成功添加机器人为好友
4. 查看服务器控制台是否有错误日志

## 技术细节

- 最大回复长度: 2000 tokens
- 请求超时: 60秒
- 支持群聊: 大厅 + 自建群
- 支持私聊: 好友私聊自动回复
- 对话记忆: 私聊100轮，群聊10轮
