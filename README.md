# 内网聊天软件

一个类似微信的即时通讯应用，支持内网环境使用。

## 功能特性

- ✅ 用户注册/登录
- ✅ 添加/删除好友
- ✅ 实时私聊
- ✅ 好友在线状态显示
- ✅ 新消息提示（声音+视觉）
- ✅ 删除消息
- ✅ 搜索好友
- ✅ 发送文件（图片、文档等）
- ✅ 退出登录
- ✅ 消息实时推送（WebSocket）
- ✅ 离线消息存储（上线后自动推送）
- 🤖 **AI 机器人** - 支持 `@ChatGLM` `@DeepSeek` `@Quen` `@MiniMax` `@讯飞星火` 多个 AI 助手

## 技术栈

- **后端**: Node.js + Express + Socket.io
- **前端**: HTML + jQuery + CSS
- **数据存储**: JSON文件（本地存储）

## 安装运行

### 1. 安装依赖

```bash
cd chat-app
npm install
```

### 2. 启动服务器

```bash
npm start
```

或使用开发模式（自动重启）：

```bash
npm run dev
```

### 3. 访问应用

- 本机访问: http://localhost:8080
- 局域网访问: http://<本机IP>:8080

## 使用说明

### 内网访问设置

1. 确保所有设备连接同一局域网
2. 查看本机IP地址:
   - Windows: 运行 `ipconfig`，查看 IPv4 地址
   - Mac/Linux: 运行 `ifconfig` 或 `ip addr`
3. 其他设备通过 `http://<本机IP>:8080` 访问

### 防火墙设置

如果其他设备无法访问，请检查防火墙设置：

**Windows:**
```powershell
# 添加入站规则允许8080端口
netsh advfirewall firewall add rule name="Chat App" dir=in action=allow protocol=TCP localport=8080
```

**Mac:**
```bash
# 在系统偏好设置 -> 安全性与隐私 -> 防火墙中添加例外
```

**Linux:**
```bash
sudo ufw allow 8080/tcp
```

## 项目结构

```
chat-app/
├── server.js              # 启动入口（Express + Socket.IO）
├── src/server/            # 后端路由、Socket、数据读写等模块
├── package.json           # 项目配置
├── docs/
│   └── frontend-architecture.md  # 前端脚本顺序、API 模块说明
├── data/                  # 数据存储目录（JSON）
├── public/                # 静态资源
│   ├── index.html
│   ├── js/
│   │   ├── config.js     # APP_CONFIG（apiBase、socketUrl 等）
│   │   ├── http.js       # apiUrl
│   │   ├── socket-connect.js
│   │   ├── socket/handlers/  # Socket 监听（按 系统/私聊/大厅/群 拆分）
│   │   ├── api/          # 各业务 REST 封装（*Api）
│   │   └── app.js        # 主界面与 initSocket（组装 handler）
│   └── uploads/
└── README.md
```

前后端分离或自定义 API 地址时，见 `docs/frontend-architecture.md` 中的 `APP_CONFIG` 说明。

## 默认端口

- 应用端口: 8080

如需修改端口，编辑 `server.js` 文件：

```javascript
const PORT = 8080;  // 修改为你需要的端口
```

## 注意事项

1. 数据存储在本地 JSON 文件中，建议定期备份 `data/` 目录
2. 上传的文件保存在 `public/uploads/` 目录
3. 本应用设计用于内网环境，不建议直接暴露在公网

## 🤖 AI 机器人功能

在群聊中 `@ChatGLM` `@DeepSeek` `@Quen` `@讯飞星火` 或私聊中直接发消息即可召唤 AI 助手！

支持四个国产 AI 大模型：
- **ChatGLM** - 智谱 AI，中文能力强
- **DeepSeek** - 深度求索，代码能力极强
- **讯飞星火** - 科大讯飞，永久免费

### 使用方法

1. **获取 API Key**
   - 访问 [智谱 AI 开放平台](https://open.bigmodel.cn/) 注册并获取 API Key

2. **配置环境变量**
   ```powershell
   # PowerShell
   $env:ZHIPU_API_KEY="your-api-key-here"
   node server.js
   ```

3. **添加机器人为好友（私聊使用）**
   - 搜索 `ChatGLM` `DeepSeek` `Quen` `MiniMax` `讯飞星火` 并添加好友
   - 机器人会自动接受请求
   - 可以同时添加多个机器人

4. **在群里使用**
   ```
   @ChatGLM 你好，请介绍一下自己
   @DeepSeek 帮我写一段 JavaScript 代码
      @讯飞星火 用Python写一个猜数字游戏
   ```

5. **在私聊中使用（无需@）**
   ```
   你好，请介绍一下自己
   帮我写一段 JavaScript 代码
   解释一下什么是区块链
   ```

### 支持的@格式
- `@ChatGLM` / `@chatglm` - ChatGLM 机器人
- `@DeepSeek` / `@deepseek` - DeepSeek 机器人  
- `@讯飞星火` / `@星火` / `@Spark` - 讯飞星火机器人
- `@机器人`
- `@智能助手`

详见 [AI_BOTS.md](AI_BOTS.md)

## 常见问题

**Q: 其他设备无法访问？**
A: 检查防火墙设置，确保 8080 端口已开放。

**Q: 如何清空所有数据？**
A: 删除 `data/` 目录下的所有 JSON 文件即可。

**Q: 如何修改文件大小限制？**
A: 编辑 `server.js` 中的 `limits` 配置：
```javascript
limits: { fileSize: 50 * 1024 * 1024 }  // 默认50MB
```

**Q: AI 机器人没有回复？**
A: 
1. 检查对应的 API Key 环境变量是否设置
2. 群聊中确认消息中包含 `@机器人名`（不区分大小写）
3. 私聊中确认已成功添加机器人为好友
4. 查看服务器控制台是否有错误日志

**Q: 可以同时使用多个机器人吗？**
A: 可以！你可以同时添加多个机器人为好友，群聊中通过 @不同机器人名来召唤不同的 AI。

**Q: 各机器人特点？**
A: 
- **ChatGLM**: 中文对话流畅，日常聊天首选
- **DeepSeek**: 代码能力极强，编程问题首选
- **讯飞星火**: 永久免费，语音技术强

**Q: 如何更换模型？**
A: 编辑 `.env` 文件，修改 `ZHIPU_MODEL`：
   ```env
   # GLM-5 系列（最新）
   ZHIPU_MODEL=glm-5         # 标准版
   ZHIPU_MODEL=glm-5-turbo   # 极速版
   
   # GLM-4 系列
   ZHIPU_MODEL=glm-4-plus    # 旗舰版
   ZHIPU_MODEL=glm-4-air     # 高性价比
   ZHIPU_MODEL=glm-4-flashx  # 增强免费
   ZHIPU_MODEL=glm-4-flash   # 标准免费
   ```

**Q: 机器人有记忆功能吗？**
A: 有！机器人会记住对话历史：
   - 私聊：每个用户独立记忆，保留**100轮**
   - 群聊：每个群独立记忆，保留**10轮**  
   - 30分钟无对话自动清空
   - 超出后逐步移除最早对话
   - 发送"清空记忆"可手动清空
