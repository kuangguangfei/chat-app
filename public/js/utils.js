/**
 * 与 DOM 无关的纯工具函数（在 app.js 之前加载，供全局使用）
 */
function escapeHtml(text) {
  if (text == null) return '';
  const div = document.createElement('div');
  div.textContent = String(text);
  return div.innerHTML;
}

/** 解析 localStorage 等处的 JSON，损坏时返回 fallback，避免整页脚本中断 */
function safeJsonParse(str, fallback) {
  if (str == null || str === '') return fallback;
  try {
    return JSON.parse(str);
  } catch (e) {
    console.warn('safeJsonParse: 已使用默认值', e.message);
    return fallback;
  }
}

function formatDate(date) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const dateTime = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (dateTime.getTime() === today.getTime()) {
    return '今天';
  }
  if (dateTime.getTime() === yesterday.getTime()) {
    return '昨天';
  }
  return `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`;
}

function formatTime(date) {
  return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function isDifferentDay(time1, time2) {
  const d1 = new Date(time1);
  const d2 = new Date(time2);
  return d1.getDate() !== d2.getDate() ||
    d1.getMonth() !== d2.getMonth() ||
    d1.getFullYear() !== d2.getFullYear();
}

/** bot_typing 事件里输入框下方「正在思考」文案（与后端各 BOT_NICKNAME 一致） */
function formatBotTypingStatusText(fromUser) {
  const name = fromUser && String(fromUser.nickname || fromUser.username || '').trim();
  return name ? name + ' 正在思考...' : '🤖 正在思考...';
}

function debounce(func, wait) {
  let timeout;
  return function() {
    const context = this;
    const args = arguments;
    clearTimeout(timeout);
    timeout = setTimeout(function() {
      func.apply(context, args);
    }, wait);
  };
}

/** 反转义 HTML 实体（朋友圈等展示用） */
function unescapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
