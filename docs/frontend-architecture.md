# 前端结构说明

## 脚本加载顺序（`public/index.html`）

1. **jQuery**、**Socket.IO 客户端**、**Cropper**（CDN）
2. `js/config.js` — `window.APP_CONFIG`（`apiBase`、`socketUrl`、`socketOptions`）
3. `js/http.js` — `apiUrl(path)`
4. `js/socket-connect.js` — `createSocketConnection()`（内部调用 `io()`）
5. `js/api/*.js` — 各业务 HTTP 封装（依赖 jQuery + `apiUrl`）
6. `js/socket/handlers/*.js` — Socket 监听按域注册：`registerSocketHandlersSystem` → `Private` → `Hall` → `Group`（由 `initSocket()` 依次调用）
7. `js/utils.js` — 纯函数：`escapeHtml`、`safeJsonParse`、`formatDate` / `formatTime`、`formatFileSize`、`debounce`、`unescapeHtml` 等（无 jQuery 依赖）
8. `js/emoji-data.js` — `emojiData` 常量（表情选择器分类数据，减小 `app.js` 体积）
9. `js/vote.js` — 群投票 UI 与交互（`openVoteModal` / `castVote` / `endVote`）
10. `js/forward.js` — 消息转发 UI 与交互（批量/合并/单条 + 转发弹窗）
11. `js/app.js` — UI、`initSocket()`、业务函数（供 handler 回调使用）

`initSocket()` 在创建新连接前会先对已有 `socket` 执行 `removeAllListeners()` 与 `disconnect()`，避免页面刷新后自动登录与手动登录重复注册监听；`logout()` 断开时同样清理监听。`login()` 在「已是同一用户且 `socket.connected`」时会跳过再次 `initSocket()`，减少无谓断线重连。

消息转发仅保留一套实现：`forwardMessage` → `renderForwardList` / `selectForwardTarget` → `confirmForward`（`window._forwardMsg` / `window._forwardTarget`），避免历史上重复的 `$(document).on('.forward-item')` 与第二份 `forwardMessage` 叠加触发。

`#forward-confirm-btn` 只通过**一个**委托处理函数分发：有 `window._batchForwardMsgIds` 时走 `confirmBatchForward` / `confirmSingleForward`，否则走 `confirmForward`；关闭弹窗时 `clearForwardModalState()` 清空批量相关字段，避免与直接 `.on('click')` 叠加重发。

## HTTP API 模块（`public/js/api/`）

| 文件 | 全局对象 | 说明 |
|------|-----------|------|
| `messages.js` | `MessageApi` | 私聊/大厅/群消息 REST |
| `friends.js` | `FriendApi` | 好友、搜索、申请、备注、分组 |
| `favorites-reactions.js` | `FavoriteApi`、`ReactionApi` | 收藏、消息表情 |
| `votes.js` | `VoteApi` | 投票 |
| `auth.js` | `AuthApi` | 登录、注册 |
| `upload.js` | `UploadApi` | 通用文件上传 |
| `profile.js` | `ProfileApi` | 资料、点赞、改密、注销、头像、横幅 |
| `users.js` | `UsersApi` | 用户大厅用户列表 |
| `moments.js` | `MomentsApi` | 朋友圈 |
| `groups.js` | `GroupsApi` | 自建群 |
| `god.js` | `GodApi` | 顶级用户设置同步 |
| `group-files.js` | `GroupFilesApi` | 群文件 |

新增接口时：优先在对应 `*Api` 中增加方法，再在 `app.js` 中调用，避免直接写死 URL。

## Socket 监听模块（`public/js/socket/handlers/`）

| 文件 | 注册函数 | 职责 |
|------|-----------|------|
| `system.js` | `registerSocketHandlersSystem` | `connect` / `disconnect`、好友在线与列表、`new_friend`、好友申请、朋友圈小红点、获赞、大神出场、`message_edited`、`reaction_updated` |
| `private.js` | `registerSocketHandlersPrivate` | 私聊消息与离线、已读、输入状态、阅后即焚、私聊撤回、`not_friend`、`friend_removed_you`、互动特效 |
| `hall.js` | `registerSocketHandlersHall` | 用户大厅 `group_message`、`user_status_change` |
| `groups.js` | `registerSocketHandlersGroup` | 自建群消息、群生命周期与管理事件、`group_message_recalled`（含大厅与自建群 UI）、`vote_updated` |

回调内依赖 `app.js` 中已定义的全局函数与变量（如 `handleNewMessage`、`friends`），因此 **handler 脚本必须在 `app.js` 之前加载**，仅注册函数体；实际逻辑在事件触发时执行。

## 前后端分离时的配置示例

在 **`js/config.js` 之前**插入内联脚本合并配置（`config.js` 会保留已存在的字段并补全默认值）：

```html
<script>
  window.APP_CONFIG = {
    apiBase: 'https://api.example.com',
    socketUrl: 'https://api.example.com',
    socketOptions: { path: '/socket.io' }
  };
</script>
<script src="js/config.js"></script>
```

若静态页与 API 同源，保持默认空字符串即可。

## 后端入口

- 引导：`server.js`（`express.json({ limit: '5mb' })` 限制请求体大小）
- 路由与 Socket 逻辑：`src/server/`
- 持久化：`src/server/repositories/storage.js` 的 `writeData` 会确保目录存在，写入失败时打日志并抛出异常；`readData` 在文件不存在时返回 `{}`，JSON 损坏或其它读错误时打日志并返回 `{}`，避免进程崩溃
- HTTP：`server.js` 末尾对未匹配的 `/api/*` 返回 JSON 404；集中错误中间件处理非法 JSON 请求体（400）及路由内抛错（尽量返回 JSON，500 时文案为「服务器内部错误」）

## 前端健壮性

- `safeJsonParse(str, fallback)`：用于 `localStorage` 等场景，避免 JSON 损坏导致脚本中断（如置顶聊天、`removed_friends_data_*`）。
