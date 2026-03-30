// ==================== 全局变量 ====================
let socket = null;
window.currentUser = null;
// 保留局部引用以便现有代码使用
let currentUser = window.currentUser;
let currentFriend = null;
let currentChatType = null;  // 'private', 'hall', 'group'
let friends = [];
let friendGroups = [];   // 好友分组
let pinnedChats = [];    // 置顶聊天（存 friendId 数组）
let pinnedGroupChats = []; // 置顶自建群（存 groupId 数组）
let unreadMessages = {};
let isTyping = false;
let typingTimeout = null;
let currentEmojiCategory = 'smileys';

// 消息滚动控制
let scrollStates = {
  pm: { isAtBottom: true, hasNewMessage: false },
  hall: { isAtBottom: true, hasNewMessage: false },
  cg: { isAtBottom: true, hasNewMessage: false }
};

// 消息缓存 - 用于存储不在聊天界面时收到的消息
let pendingMessages = {}; // { friendId: [message1, message2, ...] }

// 群聊相关
let isInGroupChat = false;
let allUsers = [];
let groupOnlineCount = 0;
let groupUnreadCount = 0;
let isGroupMuted = false; // 群聊免打扰

// 好友申请相关
let friendRequests = [];
let pendingRequestTarget = null;

// 好友备注
let friendRemarks = {}; // { friendId: '备注名' }

// 商城系统 - 用户已装备特效缓存
let userEquippedEffects = {
  frame: null,
  theme: null,
  entrance: null,
  bubble: null
};
// 商城商品列表缓存
let shopProducts = [];
// 用户背包缓存
let userInventory = null;

// 动态相关
let momentImages = []; // 待上传的动态图片列表

// 自建群聊
let myGroups = [];           // 我加入的群列表
let currentGroup = null;     // 当前打开的群
let selectedGroupMembers = []; // 创建群时选中的成员

// @提醒队列 { containerId, messageId, senderName, groupName }
let pendingAtAlerts = { cg: [], hall: [] };

// 消息草稿存储 { chatKey: draftContent }
// chatKey 格式: pm_{friendId}, hall, cg_{groupId}
let messageDrafts = {};

/** 获取当前聊天的草稿键 */
function getDraftKey() {
  if (currentFriend) return `pm_${currentFriend.id}`;
  if (isInGroupChat) return 'hall';
  if (currentGroup) return `cg_${currentGroup.id}`;
  return null;
}

/** 获取指定输入框的选择器 */
function getDraftInputSelector() {
  if (currentFriend) return '#message-input';
  if (isInGroupChat) return '#group-message-input';
  if (currentGroup) return '#cg-message-input';
  return null;
}

/** 保存当前草稿 */
function saveCurrentDraft() {
  const key = getDraftKey();
  const selector = getDraftInputSelector();
  if (key && selector) {
    const content = $(selector).val();
    if (content && content.trim()) {
      messageDrafts[key] = content;
    } else {
      delete messageDrafts[key];
    }
  }
}

/** 恢复指定聊天的草稿 */
function restoreDraft(key, selector) {
  const draft = messageDrafts[key] || '';
  $(selector).val(draft);
  // 触发自动调整高度
  const el = $(selector)[0];
  if (el) {
    autoResizeChatTextarea(el);
  }
}

const CHAT_TEXTAREA_MAX_PX = 320;
function autoResizeChatTextarea(el) {
  if (!el || el.tagName !== 'TEXTAREA') return;
  if (!$(el).is(':visible')) return;
  el.style.overflowY = 'hidden';
  el.style.height = 'auto';
  // 移动端默认不要让输入框撑太高（更像主流聊天 App 的体验）
  const mobileMax = shouldKeepMobileKeyboard() ? 180 : CHAT_TEXTAREA_MAX_PX;
  const max = Math.min(Math.round(window.innerHeight * 0.38), mobileMax);
  const sh = el.scrollHeight;
  if (sh <= max) {
    el.style.height = sh + 'px';
    el.style.overflowY = 'hidden';
  } else {
    el.style.height = max + 'px';
    el.style.overflowY = 'auto';
  }
}
function syncVisibleChatTextareas() {
  $('#message-input, #group-message-input, #cg-message-input').each(function () {
    if ($(this).is(':visible')) autoResizeChatTextarea(this);
  });
}

// ==================== 聊天关键词魔法特效（与 src/server/utils/chatMagicEffects.js 规则保持一致） ====================
const CHAT_MAGIC_RULES = [
  { keys: ['我想你了', '好想你', '想你了', '我爱你', '爱你', 'i miss you', 'miss you', 'i love you', 'love you'], effect: 'hearts' },
  { keys: ['新年快乐', '新春快乐', 'happy new year', 'merry christmas', '圣诞快乐', '圣诞节快乐', 'christmas'], effect: 'festival' },
  { keys: ['谢谢', '感谢', 'thanks', 'thank you', 'thankyou'], effect: 'thanks' },
  { keys: ['666', '六六六', '牛逼', '太牛了', '好牛', '太nb', '真nb', '很nb'], effect: 'golden_flash' },
  { keys: ['生日快乐', 'happy birthday', '生辰快乐', 'birthday'], effect: 'confetti' },
  { keys: ['恭喜', '祝贺', 'congrats', 'congratulations'], effect: 'confettiGold' },
  { keys: ['晚安', '晚安啦', 'good night'], effect: 'stars' },
  { keys: ['早安', '早上好', 'good morning'], effect: 'dawn' },
  { keys: ['加油', '冲冲冲', '你可以的', 'fighting', '别放弃'], effect: 'cheer' },
  { keys: ['哈哈哈', '哈哈哈哈', '笑死', 'lol', 'lmao', 'hhhhh'], effect: 'laugh' }
];
function chatMagicPrefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function detectChatMagicEffect(text) {
  const t = (text || '').trim().toLowerCase();
  if (!t) return null;
  for (let i = 0; i < CHAT_MAGIC_RULES.length; i++) {
    const rule = CHAT_MAGIC_RULES[i];
    for (let j = 0; j < rule.keys.length; j++) {
      if (t.includes(rule.keys[j].toLowerCase())) return rule.effect;
    }
  }
  return null;
}
function getActiveChatMagicContainer() {
  return $('#chat-container:not(.hidden), #group-chat-container:not(.hidden), #custom-group-chat-container:not(.hidden)').first();
}
function appendMagicFallEmoji($layer, glyphs, className, count, scale) {
  const sc = typeof scale === 'number' && scale > 0 ? scale : 1;
  const n = Math.max(2, Math.round((count || 26) * sc));
  for (let i = 0; i < n; i++) {
    const g = glyphs[Math.floor(Math.random() * glyphs.length)];
    const $el = $('<span class="chat-magic-emoji" role="presentation"></span>').text(g);
    const left = Math.random() * 94 + 3;
    const drift = (Math.random() - 0.5) * 100;
    const spin = 360 + Math.floor(Math.random() * 720);
    const dur = (2.2 + Math.random() * 1.5) / Math.min(1.4, sc + 0.35);
    const delay = Math.random() * 0.55;
    const fs = Math.round((18 + Math.floor(Math.random() * 14)) * Math.min(1.15, 0.75 + sc * 0.5));
    $el.addClass(className || 'chat-magic-item--fall');
    $el.css({
      left: left + '%',
      top: '-6%',
      fontSize: fs + 'px',
      '--drift': drift + 'px',
      '--spin': spin + 'deg',
      '--dur': dur + 's',
      animationDelay: delay + 's'
    });
    $layer.append($el);
  }
}
function appendMagicConfetti($layer, goldish, scale) {
  const sc = typeof scale === 'number' && scale > 0 ? scale : 1;
  const n = Math.max(4, Math.round(36 * sc));
  for (let i = 0; i < n; i++) {
    const $el = $('<div class="chat-magic-confetti chat-magic-item--fall" role="presentation"></div>');
    let hue;
    if (goldish) {
      hue = 38 + Math.floor(Math.random() * 28);
    } else {
      hue = Math.floor(Math.random() * 360);
    }
    const sat = goldish ? 88 : 70 + Math.floor(Math.random() * 30);
    const light = goldish ? 52 + Math.floor(Math.random() * 18) : 45 + Math.floor(Math.random() * 35);
    const left = Math.random() * 96 + 2;
    const drift = (Math.random() - 0.5) * 120;
    const spin = 180 + Math.floor(Math.random() * 900);
    const dur = 2.4 + Math.random() * 1.6;
    const delay = Math.random() * 0.45;
    const w = 6 + Math.floor(Math.random() * 6);
    const h = 10 + Math.floor(Math.random() * 10);
    $el.css({
      left: left + '%',
      top: '-8%',
      width: w + 'px',
      height: h + 'px',
      background: `hsl(${hue}deg ${sat}% ${light}%)`,
      '--drift': drift + 'px',
      '--spin': spin + 'deg',
      '--dur': dur + 's',
      animationDelay: delay + 's'
    });
    $layer.append($el);
  }
}
function appendMagicCheer($layer, scale) {
  const sc = typeof scale === 'number' && scale > 0 ? scale : 1;
  const glyphs = ['💪', '🔥', '✨', '⭐', '🎯'];
  const n = Math.max(3, Math.round(22 * sc));
  for (let i = 0; i < n; i++) {
    const g = glyphs[Math.floor(Math.random() * glyphs.length)];
    const $el = $('<span class="chat-magic-emoji chat-magic-item--rise" role="presentation"></span>').text(g);
    const left = Math.random() * 90 + 5;
    const drift = (Math.random() - 0.5) * 70;
    const dur = 1.8 + Math.random() * 1.1;
    const delay = Math.random() * 0.4;
    const fs = Math.round((20 + Math.floor(Math.random() * 12)) * Math.min(1.1, 0.8 + sc * 0.45));
    $el.css({
      left: left + '%',
      bottom: '8%',
      top: 'auto',
      fontSize: fs + 'px',
      '--drift': drift + 'px',
      '--dur': dur + 's',
      animationDelay: delay + 's'
    });
    $layer.append($el);
  }
}
function appendMagicThanks($layer, scale) {
  appendMagicFallEmoji($layer, ['🙏', '👍', '✨', '💐', '❤️'], 'chat-magic-item--fall-slow', 20, scale);
}
function appendMagicFestival($layer, scale) {
  appendMagicFallEmoji($layer, ['❄️', '✨', '❅', '❆'], 'chat-magic-item--fall-slow', 24, scale);
  appendMagicFallEmoji($layer, ['🏮', '🎄', '🧧', '✨'], 'chat-magic-item--fall-slow', Math.max(2, Math.round(10 * (scale || 1))), scale);
}
function appendMagicGoldenFlash($layer, preview) {
  const sweeps = preview ? 1 : 2;
  for (let s = 0; s < sweeps; s++) {
    const $bar = $('<div class="chat-magic-golden-sweep" role="presentation"></div>');
    $bar.css('animationDelay', (s * 0.28) + 's');
    if (preview) $bar.addClass('chat-magic-golden-sweep--preview');
    $layer.append($bar);
  }
  const sparks = preview ? 4 : 10;
  for (let i = 0; i < sparks; i++) {
    const $sp = $('<span class="chat-magic-golden-spark" role="presentation">✦</span>');
    const left = 8 + Math.random() * 84;
    const top = 35 + Math.random() * 28;
    $sp.css({
      left: left + '%',
      top: top + '%',
      animationDelay: (Math.random() * 0.35) + 's',
      fontSize: (preview ? 10 : 14) + Math.floor(Math.random() * 8) + 'px'
    });
    $layer.append($sp);
  }
}
function runChatMagicEffectByType(effectType, options) {
  if (!effectType || chatMagicPrefersReducedMotion()) return;
  const preview = options && options.preview;
  const scale = preview ? 0.42 : 1;
  const $box = getActiveChatMagicContainer();
  if (!$box.length) return;
  if (preview) {
    $box.find('.chat-magic-layer--preview').remove();
  } else {
    $box.find('.chat-magic-layer').remove();
  }
  const $layer = $('<div class="chat-magic-layer" aria-hidden="true"></div>');
  if (preview) $layer.addClass('chat-magic-layer--preview');
  $box.append($layer);
  switch (effectType) {
    case 'hearts':
      appendMagicFallEmoji($layer, ['❤️', '💕', '💖', '💗', '🩷', '💘'], 'chat-magic-item--fall', 30, scale);
      break;
    case 'festival':
      appendMagicFestival($layer, scale);
      break;
    case 'thanks':
      appendMagicThanks($layer, scale);
      break;
    case 'golden_flash':
      appendMagicGoldenFlash($layer, preview);
      break;
    case 'confetti':
      appendMagicConfetti($layer, false, scale);
      break;
    case 'confettiGold':
      appendMagicConfetti($layer, true, scale);
      break;
    case 'stars':
      appendMagicFallEmoji($layer, ['✨', '⭐', '🌙', '💫'], 'chat-magic-item--fall-slow', 22, scale);
      break;
    case 'dawn':
      appendMagicFallEmoji($layer, ['☀️', '🌅', '✨', '🌤️'], 'chat-magic-item--fall-slow', 20, scale);
      break;
    case 'cheer':
      appendMagicCheer($layer, scale);
      break;
    case 'laugh':
      appendMagicFallEmoji($layer, ['😂', '🤣', '😄', '😆', '😹'], 'chat-magic-item--fall', 18, scale);
      break;
    default:
      break;
  }
  let removeMs = preview ? 2400 : 5200;
  if (effectType === 'golden_flash') removeMs = preview ? 1400 : 2000;
  window.setTimeout(function () {
    $layer.remove();
  }, removeMs);
}

const SIDEBAR_COLLAPSE_MQ = '(min-width: 901px)';
const SIDEBAR_DRAWER_MAX_PX = 900;
function sidebarCollapseSupported() {
  return typeof window.matchMedia === 'function' && window.matchMedia(SIDEBAR_COLLAPSE_MQ).matches;
}
function sidebarDrawerNarrow() {
  return typeof window.matchMedia === 'function' && window.matchMedia(`(max-width: ${SIDEBAR_DRAWER_MAX_PX}px)`).matches;
}
function shouldKeepMobileKeyboard() {
  if (typeof window === 'undefined') return false;
  const hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return hasTouch || coarse;
}
function keepInputFocus(selector) {
  if (!shouldKeepMobileKeyboard()) return;
  const $input = $(selector);
  if (!$input.length) return;
  const el = $input.get(0);
  if (!el || typeof el.focus !== 'function') return;
  setTimeout(function () {
    if (!$(el).is(':visible')) return;
    el.focus({ preventScroll: true });
  }, 0);
}
function closeToolbarMore() {
  $('body').removeClass('pm-toolbar-more-open hall-toolbar-more-open cg-toolbar-more-open');
}
function closeSidebarDrawer() {
  $('#main-app').removeClass('sidebar-drawer-open');
  $('#sidebar-drawer-overlay').attr('aria-hidden', 'true');
  $('#mobile-sidebar-open-btn').attr('aria-expanded', 'false');
}
function openSidebarDrawer() {
  if (!sidebarDrawerNarrow()) return;
  $('#main-app').addClass('sidebar-drawer-open');
  $('#sidebar-drawer-overlay').attr('aria-hidden', 'false');
  $('#mobile-sidebar-open-btn').attr('aria-expanded', 'true');
}
function updateSidebarCollapseUi() {
  const collapsed = $('#main-app').hasClass('sidebar-collapsed');
  const $btn = $('#sidebar-collapse-btn');
  if (!$btn.length) return;
  $btn.attr('aria-expanded', collapsed ? 'false' : 'true');
  $btn.attr('title', collapsed ? '展开会话列表（Ctrl+\\）' : '收起会话列表（Ctrl+\\）');
}
function applySidebarCollapsedPreference() {
  if (!currentUser) return;
  if (!sidebarCollapseSupported()) {
    $('#main-app').removeClass('sidebar-collapsed');
    updateSidebarCollapseUi();
    return;
  }
  const key = `sidebar_collapsed_${currentUser.id}`;
  if (localStorage.getItem(key) === '1') {
    $('#main-app').addClass('sidebar-collapsed');
  } else {
    $('#main-app').removeClass('sidebar-collapsed');
  }
  updateSidebarCollapseUi();
}
function toggleSidebarCollapsed() {
  if (!sidebarCollapseSupported()) return;
  $('#main-app').toggleClass('sidebar-collapsed');
  const collapsed = $('#main-app').hasClass('sidebar-collapsed');
  if (currentUser) {
    localStorage.setItem(`sidebar_collapsed_${currentUser.id}`, collapsed ? '1' : '0');
  }
  updateSidebarCollapseUi();
}

// 当前用户勋章缓存
let myBadgeLevel = 0; // 0-9，9为最高

// 更新顶级用户按钮显示状态
function updateGodOnlyButtonsVisibility() {
  if (!currentUser) {
    $('.god-only-btn, .god-only-menu-item').addClass('hidden');
    return;
  }
  
  const likeCount = currentUser.likeCount || 0;
  const godFrame = currentUser.godFrame || '';
  const isGod = likeCount >= 90 || godFrame;
  
  if (isGod) {
    $('.god-only-btn, .god-only-menu-item').removeClass('hidden');
  } else {
    $('.god-only-btn, .god-only-menu-item').addClass('hidden');
  }
}

// 图片查看器相关
let imageViewerZoom = 1;
let imageViewerOffsetX = 0;
let imageViewerOffsetY = 0;
let isDraggingImage = false;
let imageLastMouseX = 0;
let imageLastMouseY = 0;

// 头像裁剪相关
let avatarImage = null;
let avatarScale = 1;
let avatarOffsetX = 0;
let avatarOffsetY = 0;
let isDraggingAvatar = false;
let lastMouseX = 0;
let lastMouseY = 0;
let avatarCropper = null; // Cropper.js实例

// 消息多选相关
let isMultiSelectMode = false;
let selectedMessages = new Set(); // 选中的消息ID集合
let currentMultiSelectChat = null; // 当前多选的聊天类型

// 拖动多选相关
let isDragSelecting = false; // 是否正在拖动选择
let isDragPending = false; // 是否在等待判断是否开始拖动
let dragThresholdStartX = 0; // 用于阈值判断的起始X坐标（视口）
let dragThresholdStartY = 0; // 用于阈值判断的起始Y坐标（视口）
let dragStartX = 0; // 拖动起始X坐标（相对于容器）
let dragStartY = 0; // 拖动起始Y坐标（相对于容器，包含滚动偏移）
let dragStartScrollTop = 0; // 拖动开始时的滚动位置
let dragStartChatType = null; // 拖动开始的聊天类型
let $dragSelectionBox = null; // 选择框元素
let dragSelectedMessages = new Set(); // 拖动过程中选中的消息（用于追加或移除）
const DRAG_THRESHOLD = 10; // 触发拖动选择的最小距离（像素）

// ==================== 初始化 ====================
$(document).ready(function() {
  // 初始化主题
  initTheme();
  // 检查本地存储的登录状态
  const savedUser = localStorage.getItem('currentUser');
  if (savedUser) {
    try {
      currentUser = JSON.parse(savedUser);
      window.currentUser = currentUser;
      if (!currentUser || typeof currentUser.id === 'undefined') {
        throw new Error('invalid session');
      }
      initSocket();
      showMainApp();
      updateGodOnlyButtonsVisibility();
    } catch (e) {
      console.warn('已忽略损坏或过期的本地登录信息', e);
      localStorage.removeItem('currentUser');
      currentUser = null;
      window.currentUser = null;
    }
  }
  
  // 绑定事件
  bindEvents();
  
  // 绑定头像点击事件（全局只绑定一次）
  bindAvatarClickEvents();
  
  // 初始化发送按钮涟漪效果
  initSendButtonRipple();
  
  // 检查是否是邀请链接（放在最后，确保UI已准备好）
  checkInviteLink();
});

// ==================== 事件绑定 ====================
function bindEvents() {
  $('#sidebar-collapse-btn').on('click', function () {
    toggleSidebarCollapsed();
  });
  $('#mobile-sidebar-open-btn').on('click', function () {
    openSidebarDrawer();
  });
  $('#sidebar-drawer-overlay').on('click', function () {
    closeSidebarDrawer();
  });
  $(document).on('keydown', function (e) {
    if (e.key === 'Escape' && !$('#main-app').hasClass('hidden') && $('#main-app').hasClass('sidebar-drawer-open')) {
      closeSidebarDrawer();
      e.preventDefault();
      return;
    }
    if (e.key !== '\\' || (!e.ctrlKey && !e.metaKey)) return;
    if ($('#main-app').hasClass('hidden')) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    e.preventDefault();
    toggleSidebarCollapsed();
  });

  let _chatMagicPreviewTimer = null;
  let _chatMagicPreviewCanFire = true;
  $(document).on('input', '#message-input, #group-message-input, #cg-message-input', function () {
    clearTimeout(_chatMagicPreviewTimer);
    const $ta = $(this);
    _chatMagicPreviewTimer = setTimeout(function () {
      const e = detectChatMagicEffect($ta.val());
      if (!e) {
        _chatMagicPreviewCanFire = true;
        return;
      }
      if (!_chatMagicPreviewCanFire) return;
      _chatMagicPreviewCanFire = false;
      runChatMagicEffectByType(e, { preview: true });
    }, 450);
  });
  $(document).on('blur', '#message-input, #group-message-input, #cg-message-input', function () {
    _chatMagicPreviewCanFire = true;
  });

  // 登录/注册切换
  function switchToRegister() {
    $('#login-form').addClass('hidden');
    $('#register-form').removeClass('hidden');
    $('#tab-login').removeClass('active');
    $('#tab-register').addClass('active');
    $('.auth-tab-indicator').css('transform', 'translateX(100%)');
  }
  function switchToLogin() {
    $('#register-form').addClass('hidden');
    $('#login-form').removeClass('hidden');
    $('#tab-register').removeClass('active');
    $('#tab-login').addClass('active');
    $('.auth-tab-indicator').css('transform', 'translateX(0)');
  }

  $('#to-register, #tab-register').click(function(e) {
    e.preventDefault();
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    switchToRegister();
  });
  $('#to-login, #tab-login').click(function(e) {
    e.preventDefault();
    switchToLogin();
  });
  
  // 登录
  $('#login-btn').click(function() {
    // 在用户手势中请求通知权限（浏览器要求）
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
    login();
  });
  $('#login-password').keypress(function(e) {
    if (e.which === 13) login();
  });
  
  // 注册
  $('#register-btn').click(function() {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
    register();
  });
  
  // 朋友圈按钮
  $('#moments-btn').click(function() {
    openMoments();
    hideMomentsBadge();
  });
  
  // 退出登录
  $('#logout-btn').click(function() {
    showConfirmDialog('确定要退出登录吗？', logout);
  });
  
  // 搜索好友
  $('#search-input').on('input', debounce(searchFriends, 300));
  
  // 添加好友
  $('#add-friend-btn').click(function() {
    $('#add-friend-modal').removeClass('hidden');
  });
  
  $('#search-user-btn').click(searchUsers);
  $('#search-user-input').keypress(function(e) {
    if (e.which === 13) searchUsers();
  });
  
  // 关闭弹窗（排除个人中心的关闭按钮，它有单独绑定）
  $('.modal .close-btn').not('.profile-center-close').click(function() {
    $(this).closest('.modal').addClass('hidden');
  });
  
  // 删除好友
  $('#delete-friend-btn').click(deleteFriend);

  // 右键菜单 - 消息（在消息区域触发）

  // 聊天设置菜单开关（私聊 / 大厅 / 自建群）
  $('#chat-settings-btn').click(function(e) {
    e.stopPropagation();
    $('#chat-settings-menu').toggleClass('open');
    $('#hall-settings-menu, #cg-settings-menu').removeClass('open');
  });
  $('#hall-settings-btn').click(function(e) {
    e.stopPropagation();
    $('#hall-settings-menu').toggleClass('open');
    $('#chat-settings-menu, #cg-settings-menu').removeClass('open');
  });
  $('#cg-settings-btn').click(function(e) {
    e.stopPropagation();
    $('#cg-settings-menu').toggleClass('open');
    $('#chat-settings-menu, #hall-settings-menu').removeClass('open');
  });
  $(document).click(function(e) {
    if (!$(e.target).closest(
      '#chat-settings-menu, #chat-settings-btn, ' +
      '#hall-settings-menu, #hall-settings-btn, ' +
      '#cg-settings-menu, #cg-settings-btn'
    ).length) {
      $('#chat-settings-menu, #hall-settings-menu, #cg-settings-menu').removeClass('open');
    }
  });

  // 菜单项 - 消息免打扰（与 isFriendMuted 统一用 localStorage 值 '1'）
  $('#menu-friend-mute').click(function() {
    if (!currentFriend || !currentUser) return;
    const key = `muted_friend_${currentUser.id}_${currentFriend.id}`;
    const currentlyMuted = localStorage.getItem(key) === '1';
    if (currentlyMuted) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, '1');
    }
    $(this).toggleClass('muted', !currentlyMuted);
    updateFriendMuteStatus(currentFriend.id);
    $(this).find('.settings-menu-text').text(!currentlyMuted ? '取消免打扰' : '消息免打扰');
    $('#chat-settings-menu').removeClass('open');
  });

  // 工具栏 - 互动特效按钮
  $('#toolbar-god-interact').click(function(e) {
    e.stopPropagation();
    showGodInteractPanel();
  });
  
  // 显示互动特效面板
  function showGodInteractPanel() {
    const $panel = $('#god-interact-panel');
    const $btn = $('#toolbar-god-interact');
    const btnPos = $btn[0].getBoundingClientRect();
    
    // 面板位置：在按钮上方，左对齐
    $panel.css({
      bottom: (window.innerHeight - btnPos.top + 8) + 'px',
      left: btnPos.left + 'px'
    }).addClass('bottom-up').removeClass('hidden');
    
    $(document).one('click', function() { 
      $panel.addClass('hidden').removeClass('bottom-up'); 
    });
  }

  // 菜单项 - 设置备注
  $('#menu-set-remark').click(function() {
    if (!currentFriend) return;
    const currentRemark = friendRemarks[currentFriend.id] || '';
    $('#remark-friend-name').text(currentFriend.nickname || currentFriend.username);
    $('#remark-input').val(currentRemark);
    $('#remark-modal').removeClass('hidden');
    $('#chat-settings-menu').removeClass('open');
  });

  // 菜单项 - 删除好友
  $('#menu-delete-friend').click(deleteFriend);
  $('#menu-delete-friend').on('click', function() {
    $('#chat-settings-menu').removeClass('open');
  });
  $(document).on('contextmenu', '.message', function(e) {
    const $msg = $(this);
    if ($msg.length === 0) return;
    const isMobileLike = shouldKeepMobileKeyboard();
    if (isMobileLike) {
      e.preventDefault();
      e.stopPropagation();
      if (!$(e.target).closest('.message-bubble, .message-content-no-bubble').length) return false;
      showMsgContextMenu(e.pageX, e.pageY, $msg);
      return false;
    }
    
    // 桌面端：若有选中文本则优先复制；移动端长按改为菜单，不走自动复制
    const selection = window.getSelection();
    if (selection && selection.toString().trim()) {
      e.preventDefault();
      const textToCopy = selection.toString().trim();
      copyTextToClipboard(textToCopy);
      showToast('已复制', 'success');
      selection.removeAllRanges(); // 清除选中
      return;
    }
    
    e.preventDefault();
    
    // 多选模式下，如果点击的消息已选中，显示批量操作菜单
    if (isMultiSelectMode) {
      const msgId = $msg.attr('data-message-id');
      if (selectedMessages.has(msgId)) {
        showMultiSelectContextMenu(e.pageX, e.pageY);
        return;
      }
    }
    
    // 只有点击消息气泡或无气泡内容区域时才显示单条消息菜单
    if ($(e.target).closest('.message-bubble, .message-content-no-bubble').length) {
      showMsgContextMenu(e.pageX, e.pageY, $msg);
    }
  });
  // 移动端兜底：屏蔽浏览器原生长按菜单（避免出现“开发者工具/检查”等入口）
  $(document).on('contextmenu.mobile-guard', function(e) {
    if (!shouldKeepMobileKeyboard()) return;
    if ($(e.target).closest('input, textarea, [contenteditable="true"]').length) return;
    e.preventDefault();
  });

  // 移动端：长按消息弹出菜单（微信式），不触发系统复制面板
  let _mobileMsgLongPressTimer = null;
  let _mobileMsgLongPressFired = false;
  const LONG_PRESS_MS = 420;
  $(document).on('touchstart', '.message', function(e) {
    if (!shouldKeepMobileKeyboard()) return;
    if (isMultiSelectMode) return;
    if (!$(e.target).closest('.message-bubble, .message-content-no-bubble').length) return;
    const $msg = $(this);
    const touch = e.originalEvent && e.originalEvent.touches ? e.originalEvent.touches[0] : null;
    if (!touch) return;
    _mobileMsgLongPressFired = false;
    clearTimeout(_mobileMsgLongPressTimer);
    const x = touch.clientX;
    const y = touch.clientY;
    _mobileMsgLongPressTimer = setTimeout(function() {
      _mobileMsgLongPressFired = true;
      showMsgContextMenu(x, y, $msg);
      if (navigator.vibrate) navigator.vibrate(10);
    }, LONG_PRESS_MS);
  });
  $(document).on('touchmove touchend touchcancel', '.message', function() {
    clearTimeout(_mobileMsgLongPressTimer);
  });
  $(document).on('click', '.message', function(e) {
    if (_mobileMsgLongPressFired) {
      e.preventDefault();
      e.stopPropagation();
      _mobileMsgLongPressFired = false;
    }
  });
  $(document).on('click', function(e) {
    if (!$(e.target).closest('#msg-ctx-menu').length) $('#msg-ctx-menu').remove();
    if (!$(e.target).closest('#multi-select-ctx-menu').length) $('#multi-select-ctx-menu').remove();
  });

  // 消息多选 - 点击复选框
  $(document).on('click', '.msg-checkbox', function(e) {
    e.stopPropagation();
    const $checkbox = $(this);
    const $msg = $checkbox.closest('.message');
    const msgId = $msg.attr('data-message-id');
    toggleMessageSelection(msgId, $msg);
  });

  // 消息多选 - 点击消息选中（多选模式下）
  $(document).on('click', '.message', function(e) {
    if (!isMultiSelectMode) return;
    // 如果点击的是复选框或链接，不处理
    if ($(e.target).closest('.msg-checkbox').length || $(e.target).closest('a').length) return;
    
    const $msg = $(this);
    const msgId = $msg.attr('data-message-id');
    toggleMessageSelection(msgId, $msg);
  });

  // ==================== 拖动多选事件绑定 ====================
  
  // 初始化拖动选择框
  initDragSelection();
  
  // 私聊消息容器 - 鼠标按下准备拖动
  $('#messages-container').on('mousedown', function(e) {
    prepareDragSelection(e, 'pm');
  });
  
  // 大厅消息容器 - 鼠标按下准备拖动
  $('#group-messages-container').on('mousedown', function(e) {
    prepareDragSelection(e, 'hall');
  });
  
  // 自建群消息容器 - 鼠标按下准备拖动
  $('#custom-group-messages-container').on('mousedown', function(e) {
    prepareDragSelection(e, 'cg');
  });
  
  // 鼠标移动 - 更新选择框
  $(document).on('mousemove', function(e) {
    onDragSelecting(e);
  });
  
  // 鼠标抬起 - 结束拖动
  $(document).on('mouseup', function(e) {
    endDragSelection();
  });

  // 收藏入口（个人中心内）
  $('#favorites-modal .close-btn').click(() => $('#favorites-modal').addClass('hidden'));

  // 编辑弹窗
  $('#edit-msg-cancel, #edit-msg-modal .close-btn').click(() => $('#edit-msg-modal').addClass('hidden'));
  $('#edit-msg-confirm').click(confirmEditMsg);

  // 引用条关闭
  $(document).on('click', '.quote-bar-close', function() {
    const target = $(this).data('target') || 'pm';
    clearQuote(target);
  });
  $('#quote-bar-close').click(function() { clearQuote('pm'); });

  // 好友分组管理
  $('#manage-groups-btn').click(openFriendGroupsModal);
  $('#friend-groups-modal .close-btn').click(() => $('#friend-groups-modal').addClass('hidden'));
  $('#move-friend-modal .close-btn').click(() => $('#move-friend-modal').addClass('hidden'));
  $('#fg-add-btn').click(function() {
    const name = $('#fg-new-name').val().trim();
    if (!name) { showToast('请输入分组名', 'warning'); return; }
    FriendApi.createGroup(currentUser.id, name, {
      success: function(res) {
        if (res.success) {
          $('#fg-new-name').val('');
          friendGroups.push(res.group);
          renderFriendGroupsList();
          renderFriendList(friends);
          showToast(`分组「${name}」已创建`, 'success');
        } else { showToast(res.message, 'error'); }
      }
    });
  });
  $('#fg-new-name').keypress(function(e) { if (e.which === 13) $('#fg-add-btn').click(); });

  // 好友列表右键菜单（移动到分组）
  $(document).on('contextmenu', '.friend-item', function(e) {
    e.preventDefault();
    const friendId = $(this).data('friend-id');
    const friend = friends.find(f => f.id === friendId);
    if (!friend || friend._deleted || friend._removedMe) return;
    showFriendContextMenu(e.pageX, e.pageY, friendId);
  });

  $(document).on('click', function() { $('#friend-ctx-menu').remove(); });

  // 分组标题折叠
  $(document).on('click', '.fg-section-title', function() {
    const groupId = $(this).data('group-id');
    const $list = $(this).next('.friend-list');
    const isCollapsed = $list.hasClass('collapsed');
    $list.toggleClass('collapsed', !isCollapsed);
    $(this).find('.fg-collapse-icon, .fg-pin-icon').toggleClass('rotated', !isCollapsed);
    // 持久化折叠状态
    const key = `fg_collapsed_${currentUser.id}_${groupId}`;
    if (!isCollapsed) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  });
  $(document).on('click', '#friend-mute-btn', function() {
    if (!currentFriend || !currentUser) return;
    const key = `muted_friend_${currentUser.id}_${currentFriend.id}`;
    const nowMuted = localStorage.getItem(key) === '1';
    if (nowMuted) {
      localStorage.removeItem(key);
      $(this).removeClass('muted').attr('title', '消息免打扰');
      showToast(`已恢复「${getFriendDisplayName(currentFriend)}」的消息通知`, 'success');
    } else {
      localStorage.setItem(key, '1');
      $(this).addClass('muted').attr('title', '取消免打扰');
      showToast(`已对「${getFriendDisplayName(currentFriend)}」开启免打扰 🔕`, 'info');
    }
  });

  // 自建群免打扰（头部菜单）
  $(document).on('click', '#menu-cg-mute', function() {
    if (!currentGroup || !currentUser) return;
    const key = `muted_group_${currentUser.id}_${currentGroup.id}`;
    const nowMuted = localStorage.getItem(key) === '1';
    if (nowMuted) {
      localStorage.removeItem(key);
      $(this).removeClass('muted').attr('title', '消息免打扰');
      $(this).find('.settings-menu-text').text('消息免打扰');
      showToast(`已恢复「${currentGroup.name}」的消息通知`, 'success');
    } else {
      localStorage.setItem(key, '1');
      $(this).addClass('muted').attr('title', '取消免打扰');
      $(this).find('.settings-menu-text').text('取消免打扰');
      showToast(`已对「${currentGroup.name}」开启免打扰 🔕`, 'info');
    }
    $('#cg-settings-menu').removeClass('open');
  });
  
  // 发送消息
  $('#send-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#message-input');
    }
  });
  $('#send-btn').click(sendMessage);
  $('#message-input').keypress(function(e) {
    if (e.which === 13 && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  
  // 正在输入 + 自动保存草稿
  $('#message-input').on('input', function() {
    if (currentFriend) {
      if (!isTyping) {
        isTyping = true;
        socket.emit('typing', { from: currentUser.id, to: currentFriend.id });
      }
      
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(function() {
        isTyping = false;
        socket.emit('stop_typing', { from: currentUser.id, to: currentFriend.id });
      }, 1000);
    }
    autoResizeChatTextarea(this);
    // 自动保存草稿
    saveCurrentDraft();
  });
  
  // 文件上传
  $('#file-btn').click(function() {
    $('#file-input').click();
  });

  // 私聊发红包按钮
  $('#redpacket-btn').click(function() {
    showSendRedPacketModal();
  });

  $('#file-input').change(function() {
    const file = this.files[0];
    if (file) showFilePreview(file, 'pm');
    $(this).val('');
  });

  // 视频上传
  $('#video-btn').click(function() {
    $('#video-input').click();
  });

  $('#video-input').change(function() {
    const file = this.files[0];
    if (file) showVideoPreview(file, 'pm');
    $(this).val('');
  });

  // 表情选择器
  $('#emoji-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#message-input');
    }
  });
  $('#emoji-btn').click(function(e) {
    e.stopPropagation();
    closeToolbarMore();
    $('#emoji-picker').toggleClass('hidden');
    if (!$('#emoji-picker').hasClass('hidden')) {
      renderEmojiList(currentEmojiCategory);
    }
    keepInputFocus('#message-input');
  });
  
  // 移动端“更多”折叠菜单（收起非核心工具）
  $('#pm-more-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#message-input');
    }
  });
  $('#pm-more-btn').click(function(e) {
    e.stopPropagation();
    const $b = $('body');
    closeToolbarMore();
    $b.toggleClass('pm-toolbar-more-open');
    keepInputFocus('#message-input');
  });

  // 点击输入区外部时，自动收起“更多”工具按钮
  $(document).on('click', function(e) {
    if (!$(e.target).closest('.input-toolbar, .message-input-wrapper, #emoji-picker, #group-emoji-picker, #cg-emoji-picker').length) {
      closeToolbarMore();
    }
  });
  
  // 表情分类切换
  $(document).on('click', '.emoji-category', function() {
    const category = $(this).data('category');
    currentEmojiCategory = category;
    $('.emoji-category').removeClass('active');
    $(this).addClass('active');
    renderEmojiList(category);
  });
  
  // 点击表情插入到输入框
  $(document).on('click', '.emoji-item', function() {
    const emoji = $(this).text();
    const $input = $('#message-input');
    const cursorPos = $input[0].selectionStart;
    const text = $input.val();
    const newText = text.substring(0, cursorPos) + emoji + text.substring(cursorPos);
    $input.val(newText);
    $input.focus();
    $input[0].setSelectionRange(cursorPos + emoji.length, cursorPos + emoji.length);
    autoResizeChatTextarea($input[0]);
  });
  
  // 点击其他地方关闭表情选择器
  $(document).click(function(e) {
    if (!$(e.target).closest('#emoji-picker, #emoji-btn').length) {
      $('#emoji-picker').addClass('hidden');
    }
  });
  
  // 点击弹窗外部关闭
  $('.modal').click(function(e) {
    if (e.target === this) {
      $(this).addClass('hidden');
    }
  });
  
  // ==================== 个人中心功能 ====================
  // 点击用户头像 → 打开个人中心
  $(document).on('click', '.user-info .avatar', function(e) {
    e.stopPropagation();
    openProfileCenter();
  });

  // 关闭个人中心 - 仅点击关闭按钮（使用直接绑定确保优先级最高）
  $(document).on('click', '#profile-center-modal .profile-center-close', function(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    $('#profile-center-modal').addClass('hidden');
    return false;
  });

  // 个人中心 - 我的钱包（不关闭个人中心）
  $(document).on('click', '#profile-center-my-wallet', function() {
    showMyWallet();
  });

  // 个人中心 - 编辑资料（不关闭个人中心）
  $(document).on('click', '#profile-center-edit-profile', function() {
    openEditProfile();
  });

  $(document).on('click', '#profile-center-minimax-proactive', function () {
    openMinimaxProactiveModal();
  });

  $(document).on('click', '#minimax-proactive-modal-close, #minimax-proactive-cancel', function () {
    $('#minimax-proactive-modal').addClass('hidden');
  });

  $(document).on('click', '#minimax-proactive-save', function () {
    if (!currentUser) return;
    const payload = {
      userId: currentUser.id,
      enabled: $('#minimax-proactive-enabled').is(':checked'),
      startHour: parseInt($('#minimax-proactive-start').val(), 10),
      endHour: parseInt($('#minimax-proactive-end').val(), 10)
    };
    ProfileApi.saveMinimaxProactiveSettings(payload, {
      success: function (res) {
        if (res.success) {
          showToast('已保存', 'success');
          $('#minimax-proactive-modal').addClass('hidden');
          currentUser.minimaxProactive = res.settings;
          localStorage.setItem('currentUser', JSON.stringify(currentUser));
          window.currentUser = currentUser;
        } else {
          showToast(res.message || '保存失败', 'warning');
        }
      },
      error: function () {
        showToast('网络错误', 'error');
      }
    });
  });

  // 个人中心 - 我的收藏（不关闭个人中心）
  $(document).on('click', '#profile-center-favorites', function() {
    openFavoritesModal();
  });

  // 个人中心 - 我的动态（不关闭个人中心）
  $(document).on('click', '#profile-center-moments', function() {
    openMyMoments();
  });

  // 钱包弹窗 - 关闭按钮
  $(document).on('click', '#my-wallet-modal-close', function() {
    $('#my-wallet-modal').addClass('hidden');
  });

  // 账单筛选按钮
  $(document).on('click', '.bill-filter-btn', function() {
    $('.bill-filter-btn').removeClass('active');
    $(this).addClass('active');
    currentBillFilter = $(this).data('filter');
    // 重新加载账单
    if (currentUser && currentUser.id) {
      CoinsAPI.getUserCoins(currentUser.id).then(response => {
        if (response.success) {
          loadWalletBills(response.data.earningsLog || [], response.data.spendingLog || []);
        }
      });
    }
  });

  // 钱包弹窗 - 签到按钮
  $(document).on('click', '#wallet-signin-btn', function() {
    claimDailyBonus();
  });

  // 个人中心 - 点击头像更换头像（不关闭个人中心）
  $(document).on('click', '.profile-center-avatar', function() {
    $('#avatar-modal').removeClass('hidden');
    resetAvatarUpload();
  });

  // 个人中心 - 特权商城入口
  $(document).on('click', '#profile-center-shop', function() {
    openShopModal();
  });

  // 个人中心 - 注销账号
  $(document).on('click', '#profile-center-delete-account', function() {
    openDeleteAccountModal();
  });

  // 个人中心 - 点击背景更换背景图（不关闭个人中心）
  $(document).on('click', '#profile-center-banner', function(e) {
    // 如果点击的是关闭按钮，不触发背景上传
    if ($(e.target).closest('.profile-center-close').length) {
      return;
    }
    $('#banner-modal').removeClass('hidden');
    resetBannerUpload();
  });

  // 背景上传区域点击
  $('#banner-upload-area').click(function(e) {
    e.stopPropagation();
    $('#banner-input').click();
  });

  // 背景拖拽上传
  $('#banner-upload-area').on('dragover', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $(this).addClass('drag-over');
  });

  $('#banner-upload-area').on('dragleave', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $(this).removeClass('drag-over');
  });

  $('#banner-upload-area').on('drop', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $(this).removeClass('drag-over');

    const files = e.originalEvent.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      if (file.type.startsWith('image/')) {
        handleBannerSelect(file);
      } else {
        showToast('请选择图片文件', 'error');
      }
    }
  });

  // 选择背景文件
  $('#banner-input').click(function(e) {
    e.stopPropagation();
  }).change(function() {
    const file = this.files[0];
    if (file) {
      handleBannerSelect(file);
    }
  });

  // 取消背景上传
  $('#banner-cancel-btn').click(function() {
    $('#banner-modal').addClass('hidden');
    resetBannerUpload();
  });

  // 确认背景上传
  $('#banner-confirm-btn').click(function() {
    uploadBanner();
  });
  
  // 点击上传区域
  $('#avatar-upload-area').click(function(e) {
    e.stopPropagation();
    $('#avatar-input').click();
  });

  // 拖拽上传支持
  $('#avatar-upload-area').on('dragover', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $(this).addClass('drag-over');
  });

  $('#avatar-upload-area').on('dragleave', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $(this).removeClass('drag-over');
  });

  $('#avatar-upload-area').on('drop', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $(this).removeClass('drag-over');

    const files = e.originalEvent.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      if (file.type.startsWith('image/')) {
        handleAvatarSelect(file);
      } else {
        showToast('请选择图片文件', 'error');
      }
    }
  });

  // 选择文件
  $('#avatar-input').click(function(e) {
    e.stopPropagation();
  }).change(function() {
    const file = this.files[0];
    if (file) {
      handleAvatarSelect(file);
    }
  });
  
  // 裁剪缩放
  $('#crop-zoom-slider').on('input', function() {
    updateAvatarZoom($(this).val());
  });
  
  $('#crop-zoom-in').click(function() {
    const slider = $('#crop-zoom-slider');
    let val = parseFloat(slider.val()) + 0.05;
    if (val > 3) val = 3;
    slider.val(val);
    updateAvatarZoom(val);
  });
  
  $('#crop-zoom-out').click(function() {
    const slider = $('#crop-zoom-slider');
    let val = parseFloat(slider.val()) - 0.05;
    if (val < 0.2) val = 0.2;
    slider.val(val);
    updateAvatarZoom(val);
  });
  
  // 取消上传
  $('#avatar-cancel-btn').click(function() {
    $('#avatar-modal').addClass('hidden');
    resetAvatarUpload();
  });
  
  // 确认上传
  $('#avatar-confirm-btn').click(function() {
    uploadAvatar();
  });
  
  // ==================== 图片查看器功能 ====================
  // 外围关闭按钮
  $('.preview-close-outside').click(function(e) {
    e.stopPropagation();
    closeImageViewer();
  });
  
  // 点击遮罩层关闭（但不点击卡片内部）
  $('#image-preview-modal').click(function(e) {
    if ($(e.target).is('#image-preview-modal')) {
      closeImageViewer();
    }
  });
  
  // 双击图片缩放
  $('#preview-image').on('dblclick', function(e) {
    e.stopPropagation();
    if (imageViewerZoom === 1) {
      imageViewerZoom = 2.5;
    } else {
      imageViewerZoom = 1;
      imageViewerOffsetX = 0;
      imageViewerOffsetY = 0;
    }
    updateImageViewerZoom();
  });
  
  // 操作按钮 - 下载
  $('#preview-download').click(function(e) {
    e.stopPropagation();
    const imgSrc = $('#preview-image').attr('src');
    if (imgSrc) {
      // 从URL提取文件名
      const urlParts = imgSrc.split('/');
      const fileName = urlParts[urlParts.length - 1] || 'image.jpg';
      downloadFile(imgSrc, fileName);
    }
  });
  
  // 操作按钮 - 收藏
  $('#preview-favorite').click(function(e) {
    e.stopPropagation();
    const messageId = $('#image-preview-modal').data('message-id');
    const imageUrl = $('#preview-image').attr('src');
    const $btn = $(this);
    
    if (messageId) {
      // 找到对应的消息元素并收藏
      const $msg = $(`[data-message-id="${messageId}"]`);
      if ($msg.length && typeof favoriteMessage === 'function') {
        favoriteMessage($msg);
        // 标记为已收藏并保存到本地
        markImageAsFavorited(messageId, imageUrl);
        updateFavoriteButtonState(true);
      } else {
        showToast('收藏失败：消息不存在', 'error');
      }
    } else {
      showToast('只能收藏聊天中的图片', 'warning');
    }
  });
  
  // 操作按钮 - 转发
  $('#preview-forward').click(function(e) {
    e.stopPropagation();
    const messageId = $('#image-preview-modal').data('message-id');
    if (messageId) {
      closeImageViewer();
      // 调用现有的转发功能
      if (typeof forwardMessage === 'function') {
        forwardMessage(messageId);
      }
    } else {
      showToast('只能转发聊天中的图片', 'warning');
    }
  });
  
  // 操作按钮 - 撤回
  $('#preview-recall').click(function(e) {
    e.stopPropagation();
    const messageId = $('#image-preview-modal').data('message-id');
    if (messageId) {
      recallMessage(messageId);
      closeImageViewer();
    }
  });
  
  // 操作按钮 - 删除
  $('#preview-delete').click(function(e) {
    e.stopPropagation();
    const messageId = $('#image-preview-modal').data('message-id');
    const chatType = $('#image-preview-modal').data('chat-type');
    if (messageId) {
      // 根据聊天类型调用不同的删除方法
      if (chatType === 'pm') {
        deleteMessage(messageId);
      } else {
        // 群聊/大厅删除
        if (typeof deleteGroupMessage === 'function') {
          deleteGroupMessage(messageId, chatType === 'hall' ? 'hall' : 'custom');
        }
      }
      closeImageViewer();
    }
  });
  
  // 操作按钮 - 多选
  $('#preview-multi').click(function(e) {
    e.stopPropagation();
    const messageId = $('#image-preview-modal').data('message-id');
    const chatType = $('#image-preview-modal').data('chat-type');
    if (chatType) {
      closeImageViewer();
      // 进入多选模式并选中当前消息
      enterMultiSelectMode(chatType);
      if (messageId) {
        const $msg = $(`[data-message-id="${messageId}"]`);
        if ($msg.length) {
          toggleMessageSelection(messageId, $msg);
        }
      }
    }
  });
  
  // 图片切换导航 - 上一张
  $('.preview-nav-prev').click(function(e) {
    e.stopPropagation();
    navigatePreviewImage(-1);
  });
  
  // 图片切换导航 - 下一张
  $('.preview-nav-next').click(function(e) {
    e.stopPropagation();
    navigatePreviewImage(1);
  });
  
  // 键盘左右切换
  $(document).on('keydown.imageviewer-nav', function(e) {
    if ($('#image-preview-modal').hasClass('hidden')) return;
    if (e.key === 'ArrowLeft') {
      navigatePreviewImage(-1);
    } else if (e.key === 'ArrowRight') {
      navigatePreviewImage(1);
    }
  });
  
  // 滚轮缩放
  $('.image-viewer-container').on('wheel', function(e) {
    e.preventDefault();
    if (e.originalEvent.deltaY < 0) {
      imageViewerZoom *= 1.1;
    } else {
      imageViewerZoom /= 1.1;
      if (imageViewerZoom < 0.2) imageViewerZoom = 0.2;
    }
    updateImageViewerZoom();
  });
  
  // 键盘快捷键
  $(document).on('keydown.imageviewer', function(e) {
    if ($('#image-preview-modal').hasClass('hidden')) return;
    
    if (e.key === 'Escape') {
      closeImageViewer();
    }
  });
  
  // 图片拖拽功能
  enableImageViewerDrag();
  
  // ==================== 群聊功能 ====================
  // 点击群聊入口
  $('#group-chat-entry').click(function(e) {
    enterGroupChat();
  });
  // 大厅右键菜单
  $('#group-chat-entry').on('contextmenu', function(e) {
    e.preventDefault();
    showHallContextMenu(e.pageX, e.pageY);
  });
  
  // 用户大厅免打扰（头部菜单）
  $('#menu-hall-mute').click(function(e) {
    e.stopPropagation();
    const key = `muted_hall_${currentUser.id}`;
    isGroupMuted = !isGroupMuted;
    localStorage.setItem(key, isGroupMuted ? '1' : '0');
    $(this).toggleClass('muted', isGroupMuted);
    $(this).find('.settings-menu-text').text(isGroupMuted ? '取消免打扰' : '消息免打扰');
    showToast(isGroupMuted ? '用户大厅已开启免打扰' : '用户大厅已关闭免打扰', 'info');
    $('#hall-settings-menu').removeClass('open');
  });
  
  // 发送群聊消息
  $('#group-send-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#group-message-input');
    }
  });
  $('#group-send-btn').click(sendGroupMessage);
  $('#group-message-input').keypress(function(e) {
    if (e.which === 13 && !e.shiftKey) {
      e.preventDefault();
      sendGroupMessage();
    }
  });
  // 输入@时自动弹出成员面板
  $('#group-message-input').on('input', function() {
    const val = $(this).val();
    const pos = this.selectionStart;
    // 检测光标前一个字符是否为@
    if (pos > 0 && val[pos - 1] === '@') {
      openGroupAtPanel();
    } else {
      $('#group-at-member-panel').addClass('hidden');
    }
    
    // 正在输入提示
    if (!isTyping) {
      isTyping = true;
      socket.emit('group_typing', { from: currentUser.id, chatType: 'hall' });
    }
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(function() {
      isTyping = false;
      socket.emit('group_stop_typing', { from: currentUser.id, chatType: 'hall' });
    }, 1000);
    
    // 自动保存草稿
    saveCurrentDraft();
    autoResizeChatTextarea(this);
  });
  
  // 群聊表情选择器
  $('#group-emoji-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#group-message-input');
    }
  });
  $('#group-emoji-btn').click(function(e) {
    e.stopPropagation();
    closeToolbarMore();
    $('#group-emoji-picker').toggleClass('hidden');
    if (!$('#group-emoji-picker').hasClass('hidden')) {
      renderGroupEmojiList(currentEmojiCategory);
    }
    keepInputFocus('#group-message-input');
  });
  
  // 移动端大厅“更多”折叠菜单（收起非核心工具）
  $('#hall-more-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#group-message-input');
    }
  });
  $('#hall-more-btn').click(function(e) {
    e.stopPropagation();
    const $b = $('body');
    closeToolbarMore();
    $b.toggleClass('hall-toolbar-more-open');
    keepInputFocus('#group-message-input');
  });
  
  // 群聊表情分类切换
  $(document).on('click', '.emoji-category[data-target="group"]', function() {
    const category = $(this).data('category');
    currentEmojiCategory = category;
    $('.emoji-category[data-target="group"]').removeClass('active');
    $(this).addClass('active');
    renderGroupEmojiList(category);
  });
  
  // 点击群聊表情插入到输入框
  $(document).on('click', '#group-emoji-list .emoji-item', function() {
    const emoji = $(this).text();
    const $input = $('#group-message-input');
    const cursorPos = $input[0].selectionStart;
    const text = $input.val();
    const newText = text.substring(0, cursorPos) + emoji + text.substring(cursorPos);
    $input.val(newText);
    $input.focus();
    $input[0].setSelectionRange(cursorPos + emoji.length, cursorPos + emoji.length);
    autoResizeChatTextarea($input[0]);
  });
  
  // 点击其他地方关闭群聊表情选择器
  $(document).click(function(e) {
    if (!$(e.target).closest('#group-emoji-picker, #group-emoji-btn').length) {
      $('#group-emoji-picker').addClass('hidden');
    }
  });
  
  // 查看群成员（大厅菜单）
  $('#menu-hall-members').click(function() {
    $('#hall-settings-menu').removeClass('open');
    showGroupMembers();
  });

  // 群文件（大厅 / 自建群菜单）
  $('#menu-hall-files').click(function() {
    $('#hall-settings-menu').removeClass('open');
    openGroupFiles('hall');
  });
  $('#menu-cg-files').click(function() {
    $('#cg-settings-menu').removeClass('open');
    if (currentGroup) openGroupFiles(currentGroup.id);
  });
  $('#group-files-modal .close-btn').click(function() {
    $('#group-files-modal').addClass('hidden');
  });
  $(document).on('click', '#group-files-modal', function(e) {
    if (e.target === this) $(this).addClass('hidden');
  });
  $('#group-files-upload-btn').click(function() {
    $('#group-files-input').val('').click();
  });
  $('#group-files-input').on('change', function() {
    const files = Array.from(this.files);
    if (!files.length) return;
    files.forEach(f => uploadToGroupFiles(f, window._currentFilesGroupId));
  });
  
  // 群聊文件上传
  $('#group-file-btn').click(function() {
    $('#group-file-input').click();
  });

  // 大厅发红包按钮
  $('#group-redpacket-btn').click(function() {
    showSendRedPacketModal();
  });

  $('#group-file-input').change(function() {
    const file = this.files[0];
    if (file) showFilePreview(file, 'hall');
    $(this).val('');
  });

  // 群聊视频上传
  $('#group-video-btn').click(function() {
    $('#group-video-input').click();
  });

  $('#group-video-input').change(function() {
    const file = this.files[0];
    if (file) showVideoPreview(file, 'hall');
    $(this).val('');
  });

  // 大厅发起投票
  $('#group-vote-btn').click(function() {
    openVoteModal('hall', null);
  });

  // 自建群发起投票
  $('#cg-vote-btn').click(function() {
    if (!currentGroup) return;
    openVoteModal('cg', currentGroup.id);
  });

  // 用户大厅 @ 按钮
  $('#group-at-btn').click(function(e) {
    e.stopPropagation();
    openGroupAtPanel();
  });
  $(document).on('click', '.group-at-member-item', function() {
    const name = $(this).data('name');
    const $input = $('#group-message-input');
    const pos = $input[0].selectionStart;
    const val = $input.val();
    // 若光标前一个字符是@（输入@触发的面板），先去掉那个@再插入
    const hasTriggerAt = pos > 0 && val[pos - 1] === '@';
    const start = hasTriggerAt ? pos - 1 : pos;
    const insert = `@${name} `;
    $input.val(val.substring(0, start) + insert + val.substring(pos));
    $input.focus();
    $input[0].setSelectionRange(start + insert.length, start + insert.length);
    $('#group-at-member-panel').addClass('hidden');
    autoResizeChatTextarea($input[0]);
  });
  $(document).click(function(e) {
    if (!$(e.target).closest('#group-at-member-panel, #group-at-btn').length) {
      $('#group-at-member-panel').addClass('hidden');
    }
  });

  // ==================== 自建群聊事件 ====================
  // 创建群聊按钮
  $('#create-group-btn').click(function() {
    openCreateGroupModal();
  });
  $('#create-group-cancel-btn').click(function() {
    $('#create-group-modal').addClass('hidden');
  });
  $('#create-group-modal .close-btn').click(function() {
    $('#create-group-modal').addClass('hidden');
  });
  $('#create-group-confirm-btn').click(function() {
    submitCreateGroup();
  });

  // 群详情中的邀请按钮
  $('#group-invite-member-btn').click(function() {
    openInviteModal();
  });
  $('#invite-cancel-btn').click(function() {
    $('#invite-group-modal').addClass('hidden');
  });
  $('#invite-group-modal .close-btn').click(function() {
    $('#invite-group-modal').addClass('hidden');
  });
  $('#invite-confirm-btn').click(function() {
    submitInvite();
  });

  // 邀请链接
  $('#group-invite-link-btn').click(function() {
    openInviteLinkModal();
  });
  $('#invite-link-close').click(function() {
    $('#invite-link-modal').addClass('hidden');
  });
  $('#copy-invite-link-btn').click(function() {
    copyInviteLink();
  });
  $('#refresh-invite-link-btn').click(function() {
    refreshInviteLink();
  });

  // 群详情（自建群菜单）
  $('#menu-cg-info').click(function() {
    $('#cg-settings-menu').removeClass('open');
    openGroupInfo();
  });
  $('#group-info-modal .close-btn').click(function() {
    $('#group-info-modal').addClass('hidden');
  });
  $('#group-rename-btn').click(function() {
    $('#group-info-rename-area').removeClass('hidden');
    $('#group-rename-input').val($('#group-info-name-display').text()).focus();
  });
  $('#group-rename-cancel').click(function() {
    $('#group-info-rename-area').addClass('hidden');
  });
  $('#group-rename-confirm').click(function() {
    submitRenameGroup();
  });

  // 退出/解散群（自建群菜单）
  $('#menu-cg-leave').click(function() {
    $('#cg-settings-menu').removeClass('open');
    leaveCurrentGroup();
  });

  // 自建群发送消息
  $('#cg-send-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#cg-message-input');
    }
  });
  $('#cg-send-btn').click(sendCustomGroupMessage);
  $('#cg-message-input').keypress(function(e) {
    if (e.which === 13 && !e.shiftKey) {
      e.preventDefault();
      sendCustomGroupMessage();
    }
  });
  // 输入@时自动弹出成员面板
  $('#cg-message-input').on('input', function() {
    const val = $(this).val();
    const pos = this.selectionStart;
    if (pos > 0 && val[pos - 1] === '@') {
      openAtMemberPanel();
    } else {
      $('#at-member-panel').addClass('hidden');
    }
    
    // 正在输入提示
    if (currentGroup) {
      if (!isTyping) {
        isTyping = true;
        socket.emit('group_typing', { from: currentUser.id, chatType: 'cg', groupId: currentGroup.id });
      }
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(function() {
        isTyping = false;
        socket.emit('group_stop_typing', { from: currentUser.id, chatType: 'cg', groupId: currentGroup.id });
      }, 1000);
    }
    
    // 自动保存草稿
    saveCurrentDraft();
    autoResizeChatTextarea(this);
  });

  // 自建群表情
  $('#cg-emoji-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#cg-message-input');
    }
  });
  $('#cg-emoji-btn').click(function(e) {
    e.stopPropagation();
    closeToolbarMore();
    $('#cg-emoji-picker').toggleClass('hidden');
    if (!$('#cg-emoji-picker').hasClass('hidden')) {
      renderCgEmojiList(currentEmojiCategory);
    }
    keepInputFocus('#cg-message-input');
  });
  
  // 移动端自建群“更多”折叠菜单（收起非核心工具）
  $('#cg-more-btn').on('pointerdown', function (e) {
    if (shouldKeepMobileKeyboard() && e.pointerType !== 'mouse') {
      e.preventDefault();
      keepInputFocus('#cg-message-input');
    }
  });
  $('#cg-more-btn').click(function(e) {
    e.stopPropagation();
    const $b = $('body');
    closeToolbarMore();
    $b.toggleClass('cg-toolbar-more-open');
    keepInputFocus('#cg-message-input');
  });
  $(document).on('click', '.emoji-category[data-target="cg"]', function() {
    const category = $(this).data('category');
    currentEmojiCategory = category;
    $('.emoji-category[data-target="cg"]').removeClass('active');
    $(this).addClass('active');
    renderCgEmojiList(category);
  });
  $(document).on('click', '#cg-emoji-list .emoji-item', function() {
    const emoji = $(this).text();
    const $input = $('#cg-message-input');
    const pos = $input[0].selectionStart;
    const val = $input.val();
    $input.val(val.substring(0, pos) + emoji + val.substring(pos));
    $input.focus();
    $input[0].setSelectionRange(pos + emoji.length, pos + emoji.length);
    autoResizeChatTextarea($input[0]);
  });
  $(document).click(function(e) {
    if (!$(e.target).closest('#cg-emoji-picker, #cg-emoji-btn').length) {
      $('#cg-emoji-picker').addClass('hidden');
    }
  });

  // 自建群文件
  $('#cg-file-btn').click(function() { $('#cg-file-input').click(); });

  // 自建群发红包按钮
  $('#cg-redpacket-btn').click(function() {
    showSendRedPacketModal();
  });

  $('#cg-file-input').change(function() {
    const file = this.files[0];
    if (file) showFilePreview(file, 'cg');
    $(this).val('');
  });

  // 自建群视频上传
  $('#cg-video-btn').click(function() { $('#cg-video-input').click(); });
  $('#cg-video-input').change(function() {
    const file = this.files[0];
    if (file) showVideoPreview(file, 'cg');
    $(this).val('');
  });

  let _chatTextareaResizeTimer;
  $(window).on('resize', function () {
    clearTimeout(_chatTextareaResizeTimer);
    _chatTextareaResizeTimer = setTimeout(function () {
      syncVisibleChatTextareas();
      if (!sidebarCollapseSupported()) {
        $('#main-app').removeClass('sidebar-collapsed');
        updateSidebarCollapseUi();
      }
      if (!sidebarDrawerNarrow()) {
        closeSidebarDrawer();
      }
    }, 100);
  });

  // ==================== 编辑个人资料（弹窗内按钮） ====================
  $('#profile-cancel-btn').click(function() { $('#edit-profile-modal').addClass('hidden'); });
  $('#edit-profile-modal .close-btn').click(function() { $('#edit-profile-modal').addClass('hidden'); });

  // 修改密码
  $('#profile-change-pwd-btn').click(function() {
    const oldPwd = $('#profile-old-password').val();
    const newPwd = $('#profile-new-password').val();
    const confirmPwd = $('#profile-confirm-password').val();
    if (!oldPwd || !newPwd || !confirmPwd) { showToast('请填写所有密码字段', 'warning'); return; }
    if (newPwd.length < 6) { showToast('新密码至少6位', 'warning'); return; }
    if (newPwd !== confirmPwd) { showToast('两次输入的新密码不一致', 'warning'); return; }
    const $btn = $(this).prop('disabled', true).text('修改中...');
    ProfileApi.changePassword(
      { userId: currentUser.id, oldPassword: oldPwd, newPassword: newPwd },
      {
        success: function(res) {
          $btn.prop('disabled', false).text('修改密码');
          if (res.success) {
            showToast('密码修改成功 🎉', 'success');
            $('#profile-old-password, #profile-new-password, #profile-confirm-password').val('');
          } else {
            showToast(res.message || '修改失败', 'error');
          }
        },
        error: function() {
          $btn.prop('disabled', false).text('修改密码');
          showToast('网络错误，请重试', 'error');
        }
      }
    );
  });
  $('#profile-save-btn').click(function() { saveProfile(); });

// ==================== 好友备注 ====================
$('#set-remark-btn').click(function() {
    if (!currentFriend) return;
    const currentRemark = friendRemarks[currentFriend.id] || '';
    $('#remark-friend-name').text(currentFriend.nickname || currentFriend.username);
    $('#remark-input').val(currentRemark);
    $('#remark-modal').removeClass('hidden');
  });
  
  $('#remark-cancel-btn').click(function() {
    $('#remark-modal').addClass('hidden');
  });
  
  $('#remark-modal .close-btn').click(function() {
    $('#remark-modal').addClass('hidden');
  });
  
  $('#remark-save-btn').click(function() {
    saveFriendRemark();
  });

  // ==================== 朋友圈 ====================
  // 朋友圈入口已移至个人中心
  
  $('#moments-modal .close-btn').click(function() {
    $('#moments-modal').addClass('hidden');
  });
  
  $('#post-moment-btn').click(function() {
    openPostMoment();
  });
  
  $('#post-moment-cancel-btn').click(function() {
    $('#post-moment-modal').addClass('hidden');
    resetPostMoment();
  });
  
  $('#post-moment-modal .close-btn').click(function() {
    $('#post-moment-modal').addClass('hidden');
    resetPostMoment();
  });
  
  $('#post-moment-submit-btn').click(function() {
    submitMoment();
  });
  
  // 动态图片选择
  $('#moment-image-input').change(function() {
    const files = Array.from(this.files);
    files.forEach(file => {
      if (momentImages.length >= 9) {
        showToast('最多添加9张图片', 'warning');
        return;
      }
      momentImages.push(file);
    });
    renderMomentImages();
    this.value = '';
  });
  
  // 动态评论（事件委托）
  $(document).on('click', '.moment-like-btn', function() {
    const momentId = $(this).closest('.moment-item').data('moment-id');
    likeMoment(momentId, $(this));
  });
  
  $(document).on('click', '.moment-comment-btn', function() {
    const $item = $(this).closest('.moment-item');
    $item.find('.moment-comment-input-area').toggleClass('hidden');
    $item.find('.moment-comment-text').focus();
  });
  
  $(document).on('click', '.moment-comment-submit', function() {
    const $item = $(this).closest('.moment-item');
    const momentId = $item.data('moment-id');
    const content = $item.find('.moment-comment-text').val().trim();
    if (content) {
      postMomentComment(momentId, content, $item);
    }
  });
  
  $(document).on('click', '.moment-delete-btn', function() {
    const momentId = $(this).closest('.moment-item').data('moment-id');
    deleteMoment(momentId);
  });

  // ==================== 消息搜索（私聊 / 大厅 / 自建群）====================
  // 私聊搜索（菜单项触发）
  $('#menu-search-msg').click(function() {
    toggleSearchBar('#msg-search-bar', '#messages-container');
    $('#chat-settings-menu').removeClass('open');
  });
  // 用户大厅搜索（头部菜单）
  $('#menu-hall-search').click(function() {
    toggleSearchBar('#hall-search-bar', '#group-messages-container');
    $('#hall-settings-menu').removeClass('open');
  });
  // 自建群搜索（头部菜单）
  $('#menu-cg-search').click(function() {
    toggleSearchBar('#cg-search-bar', '#custom-group-messages-container');
    $('#cg-settings-menu').removeClass('open');
  });

  // 通用：输入框 input
  $(document).on('input', '.search-bar-input', debounce(function() {
    const $bar = $(this).closest('.msg-search-bar');
    doSearchInBar($bar);
  }, 250));

  // 通用：类型筛选 tab
  $(document).on('click', '.search-tab', function() {
    const $bar = $(this).closest('.msg-search-bar');
    $bar.find('.search-tab').removeClass('active');
    $(this).addClass('active');
    doSearchInBar($bar);
  });

  $(document).on('change input', '.search-date-from, .search-date-to', debounce(function() {
    doSearchInBar($(this).closest('.msg-search-bar'));
  }, 200));
  $(document).on('click', '.search-date-clear', function(e) {
    e.preventDefault();
    e.stopPropagation();
    const $bar = $(this).closest('.msg-search-bar');
    $bar.find('.search-date-from, .search-date-to').val('');
    doSearchInBar($bar);
  });

  // 通用：上/下导航
  $(document).on('click', '.search-bar-prev', function() {
    navigateSearch($(this).closest('.msg-search-bar'), -1);
  });
  $(document).on('click', '.search-bar-next', function() {
    navigateSearch($(this).closest('.msg-search-bar'), 1);
  });

  // 通用：关闭
  $(document).on('click', '.search-bar-close', function() {
    const $bar = $(this).closest('.msg-search-bar');
    clearSearch($bar);
    $bar.addClass('hidden');
  });

  // 键盘快捷键（在输入框内）
  $(document).on('keydown', '.search-bar-input', function(e) {
    const $bar = $(this).closest('.msg-search-bar');
    if (e.which === 13) {
      e.shiftKey ? navigateSearch($bar, -1) : navigateSearch($bar, 1);
    } else if (e.which === 27) {
      clearSearch($bar);
      $bar.addClass('hidden');
    }
  });

  // ==================== @成员 ====================
  $('#cg-at-btn').click(function(e) {
    e.stopPropagation();
    openAtMemberPanel();
  });
  $(document).on('click', '.at-member-item', function() {
    const name = $(this).data('name');
    const $input = $('#cg-message-input');
    const pos = $input[0].selectionStart;
    const val = $input.val();
    // 若光标前一个字符是@（输入@触发的面板），先去掉那个@再插入
    const hasTriggerAt = pos > 0 && val[pos - 1] === '@';
    const start = hasTriggerAt ? pos - 1 : pos;
    const insert = `@${name} `;
    $input.val(val.substring(0, start) + insert + val.substring(pos));
    $input.focus();
    $input[0].setSelectionRange(start + insert.length, start + insert.length);
    $('#at-member-panel').addClass('hidden');
    autoResizeChatTextarea($input[0]);
  });
  $(document).click(function(e) {
    if (!$(e.target).closest('#at-member-panel, #cg-at-btn').length) {
      $('#at-member-panel').addClass('hidden');
    }
  });

  // ==================== 顶级特权 ====================
  // 顶级特权面板（从个人中心进入）
  function openGodPrivilegeFromProfile() {
    loadGodSettings();
    $('#god-privilege-modal').removeClass('hidden');
  }
  
  // 绑定顶级特权按钮点击事件
  $(document).on('click', '#profile-center-god-privilege', function() {
    openGodPrivilegeFromProfile();
  });
  
  $('#god-privilege-modal .close-btn').click(function() {
    $('#god-privilege-modal').addClass('hidden');
  });

  // 背景选择
  $(document).on('click', '.bg-option', function() {
    if (!currentUser) return;
    const bg = $(this).data('bg');
    $('.bg-option').removeClass('active');
    $(this).addClass('active');
    applyGodBackground(bg);
    localStorage.setItem(`god_bg_${currentUser.id}`, bg);
  });

  // 头像框选择
  $(document).on('click', '.frame-option', function() {
    if (!currentUser) return;
    const frame = $(this).data('frame');
    $('.frame-option').removeClass('active');
    $(this).addClass('active');
    applyGodAvatarFrame(frame);
    localStorage.setItem(`god_frame_${currentUser.id}`, frame);
    // 实时同步到服务端，其他用户发消息时能看到新头像框
    const bg = localStorage.getItem(`god_bg_${currentUser.id}`) || '';
    const entrance = localStorage.getItem(`god_entrance_${currentUser.id}`) || '';
    syncGodSettingsToServer(frame, bg, entrance);
  });

  // 出场特效选择
  $(document).on('click', '.effect-option', function() {
    if (!currentUser) return;
    const effect = $(this).data('effect');
    $('.effect-option').removeClass('active');
    $(this).addClass('active');
    localStorage.setItem(`god_entrance_${currentUser.id}`, effect);
    const bg = localStorage.getItem(`god_bg_${currentUser.id}`) || '';
    const frame = localStorage.getItem(`god_frame_${currentUser.id}`) || '';
    syncGodSettingsToServer(frame, bg, effect);
    showToast(`出场特效已设为「${$(this).text().trim()}」`, 'success');
  });

  // 群聊入场开关
  $('#god-entrance-toggle').on('change', function() {
    if (!currentUser) return;
    const enabled = $(this).is(':checked');
    localStorage.setItem(`god_group_entrance_${currentUser.id}`, enabled ? '1' : '0');
    showToast(enabled ? '群聊入场特效已开启 🎉' : '群聊入场特效已关闭', enabled ? 'success' : 'info');
  });


  $(document).on('click', '.god-interact-item', function() {
    const effect = $(this).data('effect');
    $('#god-interact-panel').addClass('hidden');
    sendInteractEffect(effect);
  });
  // 折叠按钮：只折叠不清除
  $(document).on('click', '.at-alert-collapse', function(e) {
    e.stopPropagation();
    const $bar = $(this).closest('.at-alert-bar');
    const which = $bar.attr('id') === 'cg-at-alert' ? 'cg' : 'hall';
    $bar.addClass('hidden');
    const count = pendingAtAlerts[which].length;
    $(`#${which === 'cg' ? 'cg' : 'hall'}-at-pill-count`).text(count);
    $(`#${which === 'cg' ? 'cg' : 'hall'}-at-pill`).removeClass('hidden');
  });

  // 折叠胶囊：点击展开
  $(document).on('click', '.at-alert-pill', function(e) {
    const which = this.id === 'cg-at-pill' ? 'cg' : 'hall';
    $(this).addClass('hidden');
    $(`#${which === 'cg' ? 'cg' : 'hall'}-at-alert`).removeClass('hidden');
  });

  $(document).on('click', '.at-alert-bar', function(e) {
    if ($(e.target).closest('.at-alert-collapse').length) return;
    // 点提醒条本身：跳转到第一条@消息
    const which = this.id === 'cg-at-alert' ? 'cg' : 'hall';
    const alert = pendingAtAlerts[which][0];
    if (alert) {
      const $container = which === 'cg'
        ? $('#custom-group-messages-container')
        : $('#group-messages-container');
      const $msg = $container.find(`[data-message-id="${alert.messageId}"]`);
      if ($msg.length) {
        const top = $msg.offset().top - $container.offset().top + $container.scrollTop();
        $container.animate({ scrollTop: top - 60 }, 300);
        const $bubble = $msg.find('.message-bubble');
        if ($bubble.length) {
          $bubble.addClass('at-jumped');
          setTimeout(() => $bubble.removeClass('at-jumped'), 2000);
        } else {
          const $noBubble = $msg.find('.message-content-no-bubble');
          $noBubble.addClass('at-jumped');
          setTimeout(() => $noBubble.removeClass('at-jumped'), 2000);
        }
      }
      pendingAtAlerts[which].shift();
      updateAtBadge(which);
      if (pendingAtAlerts[which].length === 0) {
        $(this).addClass('hidden');
        $(`#${which}-at-pill`).addClass('hidden');
      } else {
        const next = pendingAtAlerts[which][0];
        const cnt = pendingAtAlerts[which].length;
        $(`#${this.id}-text`).text(`${next.senderName} @了你${cnt > 1 ? `（还有 ${cnt} 条）` : ''}`);
        $(`#${which}-at-pill-count`).text(cnt);
      }
    }
  });

  // ==================== 主题切换 ====================
  $('#theme-toggle-btn').click(function() {
    toggleTheme();
  });

  // ==================== 跳转到底部按钮 ====================
  // 判断是否在底部的阈值（像素）
  const SCROLL_THRESHOLD = 50;

  // 检查是否在底部并更新按钮显示状态
  function checkScrollPosition(containerId, btnId) {
    const $container = $(containerId);
    const $btn = $(btnId);
    if ($container.length === 0 || $btn.length === 0) return;

    const scrollTop = $container.scrollTop();
    const scrollHeight = $container[0].scrollHeight;
    const clientHeight = $container[0].clientHeight;
    const isAtBottom = scrollHeight - scrollTop - clientHeight <= SCROLL_THRESHOLD;

    if (isAtBottom) {
      $btn.hide();
    } else {
      $btn.css('display', 'flex');
    }
  }

  // 初始化所有跳转按钮状态（页面加载时隐藏）
  function initScrollButtons() {
    $('#private-scroll-to-bottom, #group-scroll-to-bottom, #custom-group-scroll-to-bottom').hide();
  }
  initScrollButtons();

  // 私聊滚动检测
  $('#messages-container').on('scroll', function() {
    checkScrollPosition('#messages-container', '#private-scroll-to-bottom');
  });

  // 用户大厅滚动检测
  let hallScrollTimer = null;
  $('#group-messages-container').on('scroll', function() {
    checkScrollPosition('#group-messages-container', '#group-scroll-to-bottom');
    // 防抖检查并清除可视区域内的@提醒
    clearTimeout(hallScrollTimer);
    hallScrollTimer = setTimeout(() => autoClearVisibleAtAlerts('hall'), 300);
  });

  // 自建群聊滚动检测
  let cgScrollTimer = null;
  $('#custom-group-messages-container').on('scroll', function() {
    checkScrollPosition('#custom-group-messages-container', '#custom-group-scroll-to-bottom');
    // 防抖检查并清除可视区域内的@提醒
    clearTimeout(cgScrollTimer);
    cgScrollTimer = setTimeout(() => autoClearVisibleAtAlerts('cg'), 300);
  });

  // 私聊跳转到底部
  $('#private-scroll-to-bottom').click(function(e) {
    e.stopPropagation();
    const $msgContainer = $('#messages-container');
    $msgContainer.stop().animate({ scrollTop: $msgContainer[0].scrollHeight }, 300);
  });

  // 用户大厅跳转到底部
  $('#group-scroll-to-bottom').click(function(e) {
    e.stopPropagation();
    const $msgContainer = $('#group-messages-container');
    $msgContainer.stop().animate({ scrollTop: $msgContainer[0].scrollHeight }, 300);
  });

  // 自建群聊跳转到底部
  $('#custom-group-scroll-to-bottom').click(function(e) {
    e.stopPropagation();
    const $msgContainer = $('#custom-group-messages-container');
    $msgContainer.stop().animate({ scrollTop: $msgContainer[0].scrollHeight }, 300);
  });

  // ==================== 阅后即焚按钮事件（仅私聊）====================
  // 私聊阅后即焚按钮
  $('#burn-toggle-btn').on('click', function(e) {
    e.stopPropagation();
    handleBurnBtnClick('pm', '#burn-toggle-btn');
  });

  // 好友申请弹窗
  $('#cancel-request-btn').click(function() {
    $('#friend-request-modal').addClass('hidden');
    pendingRequestTarget = null;
  });
  $('#send-request-btn').click(function() {
    sendFriendRequest();
  });
  $('#request-message-input').on('input', function() {
    const len = $(this).val().length;
    $('#request-char-count').text(len);
  });

}

// ==================== 用户资料卡 ====================
const BADGES = [
  { min: 0,   name: '初来乍到',   color: '#aaaaaa', icon: '🌱' },
  { min: 10,  name: '崭露头角',   color: '#4caf50', icon: '🌿' },
  { min: 20,  name: '小有名气',   color: '#2196f3', icon: '💧' },
  { min: 30,  name: '声名鹊起',   color: '#9c27b0', icon: '✨' },
  { min: 40,  name: '炙手可热',   color: '#ff9800', icon: '🔥' },
  { min: 50,  name: '众望所归',   color: '#f44336', icon: '💎' },
  { min: 60,  name: '德高望重',   color: '#e91e63', icon: '👑' },
  { min: 70,  name: '传奇人物',   color: '#673ab7', icon: '🌟' },
  { min: 80,  name: '神话缔造者', color: '#ff5722', icon: '⚡' },
  { min: 90,  name: '🏆 微聊宇宙至高无上永恒传说级别绝世无双大神 🏆', color: 'linear-gradient(90deg,#ff0080,#ff8c00,#ffe000,#00fa9a,#00bfff,#ff69b4)', icon: '🎖️', special: true },
];

function getBadge(likeCount) {
  let badge = BADGES[0];
  for (let i = BADGES.length - 1; i >= 0; i--) {
    if (likeCount >= BADGES[i].min) { badge = BADGES[i]; break; }
  }
  return badge;
}

let profileCardUserId = null;

/** 资料卡顶部背景：与个人中心 openProfileCenter 逻辑一致（上传图 cover，否则默认渐变） */
function applyProfileCardBanner(bannerUrl) {
  const $b = $('.profile-card-banner');
  if (bannerUrl) {
    $b.css('background', `url(${bannerUrl}) center/cover no-repeat`);
  } else {
    $b.css('background', 'linear-gradient(135deg, var(--primary) 0%, #10b981 100%)');
  }
}

function openAvatarViewer(avatarUrl, userName, userId) {
  // 打开资料卡，先用已知信息填充，再异步拉完整资料
  profileCardUserId = userId || null;

  const isSelf = userId && currentUser && userId === currentUser.id;
  if (isSelf && currentUser.banner) {
    applyProfileCardBanner(currentUser.banner);
  } else {
    applyProfileCardBanner(null);
  }

  // 填充头像
  const $avatar = $('#profile-card-avatar');
  if (avatarUrl) {
    $avatar.html(`<img src="${avatarUrl}" alt="">`);
  } else {
    $avatar.html('<i class="fas fa-user-circle"></i>');
  }

  // 临时填充名字
  $('#profile-card-name').text(userName || '用户');
  $('#profile-card-username').text('');
  $('#profile-card-signature').text('');
  $('#profile-card-likes').text('0');
  $('#profile-card-joined').text('—');
  $('#profile-card-badge').text('');
  $('#profile-card-like-btn').removeClass('liked').find('#profile-card-like-text').text('点赞');

  // 自己不显示点赞按钮
  if (isSelf) {
    $('#profile-card-like-btn').hide();
  } else {
    $('#profile-card-like-btn').show();
  }

  $('#avatar-viewer-modal').removeClass('hidden');

  // 异步拉完整资料
  if (userId) {
    ProfileApi.get(userId, {
      viewerId: currentUser ? currentUser.id : '',
      success: function(res) {
        if (!res.success) return;
        const u = res.user;
        const badge = getBadge(u.likeCount || 0);
        const days = Math.floor((Date.now() - u.createdAt) / 86400000);

        $('#profile-card-name').text(u.nickname || u.username);
        $('#profile-card-username').text(`@${u.username}`);
        $('#profile-card-signature').text(u.signature || '这个人很懒，什么都没有留下~');
        $('#profile-card-likes').text(u.likeCount || 0);
        $('#profile-card-joined').text(days);

        // 勋章
        const $badge = $('#profile-card-badge');
        if (badge.special) {
          $badge.html(`<span class="badge-special">${badge.icon} ${badge.name}</span>`);
        } else {
          $badge.html(`<span class="badge-normal" style="background:${badge.color}">${badge.icon} ${badge.name}</span>`);
        }

        // 更新头像（万一传入的是 null）
        if (u.avatar) {
          $('#profile-card-avatar').html(`<img src="${u.avatar}" alt="">`);
        }

        const cardBanner = u.banner || (isSelf && currentUser.banner) || '';
        applyProfileCardBanner(cardBanner);

        // 点赞状态
        if (!isSelf) {
          if (u.likedByViewer) {
            $('#profile-card-like-btn').addClass('liked');
            $('#profile-card-like-text').text('已赞');
          } else {
            $('#profile-card-like-btn').removeClass('liked');
            $('#profile-card-like-text').text('点赞');
          }
        }
      }
    });
  }
}

// ==================== 发送按钮涟漪效果 ====================
function initSendButtonRipple() {
  $(document).on('click', '.send-btn', function(e) {
    const $btn = $(this);
    if ($btn.prop('disabled')) return;
    
    const rect = this.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const $ripple = $('<span class="ripple"></span>');
    $ripple.css({
      left: x + 'px',
      top: y + 'px',
      width: '20px',
      height: '20px'
    });
    
    $btn.append($ripple);
    
    setTimeout(() => $ripple.remove(), 600);
  });
}

function bindAvatarClickEvents() {
  // 点击好友列表中的头像
  $(document).on('click', '.friend-item .avatar', function(e) {
    e.stopPropagation();
    const friendId = $(this).closest('.friend-item').data('friend-id');
    const friend = friends.find(f => f.id === friendId);
    if (friend) openAvatarViewer(friend.avatar, friend.nickname || friend.username, friend.id);
  });

  // 点击消息中的头像
  $(document).on('click', '.message-avatar', function(e) {
    e.stopPropagation();
    const $avatar = $(this);
    const messageEl = $avatar.closest('.message');
    const isSent = messageEl.hasClass('sent');
    const isGroup = messageEl.hasClass('group-message');
    const imgSrc = $avatar.find('img').attr('src') || null;

    if (isSent && currentUser) {
      openAvatarViewer(currentUser.avatar, currentUser.nickname || currentUser.username, currentUser.id);
      return;
    }

    if (isGroup) {
      const fromId = messageEl.data('from-id');
      if (fromId === currentUser.id) {
        openAvatarViewer(currentUser.avatar, currentUser.nickname || currentUser.username, currentUser.id);
      } else {
        // 先从 allUsers 找，找不到就用 img src
        const user = allUsers.find(u => u.id === fromId);
        const name = user ? (user.nickname || user.username) : (messageEl.find('.message-sender').text() || '用户');
        const avatar = (user && user.avatar) ? user.avatar : imgSrc;
        openAvatarViewer(avatar, name, fromId || null);
      }
      return;
    }

    // 私聊 received 消息
    if (!isSent) {
      const friend = currentFriend;
      const name = friend ? (friend.nickname || friend.username) : '用户';
      const avatar = (friend && friend.avatar) ? friend.avatar : imgSrc;
      openAvatarViewer(avatar, name, friend ? friend.id : null);
    }
  });

  // 右键消息中的头像 - @对方功能
  $(document).on('contextmenu', '.message-avatar', function(e) {
    e.preventDefault();
    e.stopPropagation();
    
    const $avatar = $(this);
    const messageEl = $avatar.closest('.message');
    const isSent = messageEl.hasClass('sent');
    const isGroup = messageEl.hasClass('group-message');
    const chatType = messageEl.data('chat-type'); // 'pm', 'hall', 'cg'
    
    // 获取用户信息
    let userId = null;
    let userName = null;
    let userAvatar = null;
    
    if (isSent && currentUser) {
      // 自己
      userId = currentUser.id;
      userName = currentUser.nickname || currentUser.username;
      userAvatar = currentUser.avatar;
    } else if (isGroup) {
      // 群聊消息
      const fromId = messageEl.data('from-id');
      userId = fromId;
      if (fromId === currentUser.id) {
        userName = currentUser.nickname || currentUser.username;
        userAvatar = currentUser.avatar;
      } else {
        const user = allUsers.find(u => u.id === fromId);
        userName = user ? (user.nickname || user.username) : (messageEl.find('.message-sender').text() || '用户');
        userAvatar = user ? user.avatar : ($avatar.find('img').attr('src') || null);
      }
    } else {
      // 私聊
      const friend = currentFriend;
      if (friend) {
        userId = friend.id;
        userName = friend.nickname || friend.username;
        userAvatar = friend.avatar;
      }
    }
    
    if (!userId || !userName) return;
    
    // 显示右键菜单
    showAvatarContextMenu(e.pageX, e.pageY, userId, userName, userAvatar, chatType);
  });

  // 点击全员群聊成员列表头像
  $(document).on('click', '.group-member-item .avatar', function(e) {
    e.stopPropagation();
    const userId = $(this).closest('.group-member-item').data('user-id');
    const user = allUsers.find(u => u.id === userId);
    if (user) openAvatarViewer(user.avatar, user.nickname || user.username, user.id);
  });

  // 点击群详情成员头像（自建群）
  $(document).on('click', '.group-info-avatar-item', function(e) {
    e.stopPropagation();
    const $li = $(this).closest('.group-member-item');
    const userId = $li.data('user-id');
    const name = $li.find('.group-member-name').text().replace(/\s*群主\s*$/, '').trim();
    const imgSrc = $(this).find('img').attr('src') || null;
    openAvatarViewer(imgSrc, name, userId);
  });

  // 点击搜索结果中的头像
  $(document).on('click', '.search-result-item .avatar', function(e) {
    e.stopPropagation();
    const userName = $(this).siblings('.user-info').find('.user-name').text();
    const imgSrc = $(this).find('img').attr('src') || null;
    openAvatarViewer(imgSrc, userName, null);
  });

  // 资料卡关闭按钮
  $(document).on('click', '#avatar-viewer-modal .profile-card-close', function() {
    $('#avatar-viewer-modal').addClass('hidden');
  });
  $(document).on('click', '#avatar-viewer-modal', function(e) {
    if (e.target === this) $(this).addClass('hidden');
  });

  // 资料卡头像点击 → 打开图片全屏预览
  $(document).on('click', '#profile-card-avatar', function(e) {
    e.stopPropagation();
    const imgSrc = $(this).find('img').attr('src');
    if (!imgSrc) return;
    openImageViewer(imgSrc);
  });

  // 代理处理：确保所有消息内的图片点击都会传入元素，可靠触发阅后即焚流程
  $(document).on('click', '.message .message-image', function(e) {
    e.stopPropagation();
    openImageViewer(this);
  });

  // 资料卡点赞按钮
  $(document).on('click', '#profile-card-like-btn', function() {
    if (!profileCardUserId || !currentUser) return;
    const $btn = $(this);
    ProfileApi.toggleLike(
      { fromId: currentUser.id, toId: profileCardUserId },
      {
        success: function(res) {
          if (res.success) {
            const liked = res.liked;
            $btn.toggleClass('liked', liked);
            $('#profile-card-like-text').text(liked ? '已赞' : '点赞');
            $('#profile-card-likes').text(res.likeCount);
            // 更新当前用户的点赞数（如果是自己）
            if (currentUser && currentUser.id === targetUserId) {
              currentUser.likeCount = res.likeCount;
              window.currentUser.likeCount = res.likeCount;
              localStorage.setItem('currentUser', JSON.stringify(currentUser));
              updateGodOnlyButtonsVisibility();
            }
            // 更新勋章
            const badge = getBadge(res.likeCount);
            const $badge = $('#profile-card-badge');
            if (badge.special) {
              $badge.html(`<span class="badge-special">${badge.icon} ${badge.name}</span>`);
            } else {
              $badge.html(`<span class="badge-normal" style="background:${badge.color}">${badge.icon} ${badge.name}</span>`);
            }
            if (liked) showToast('点赞成功 👍', 'success');
          }
        }
      }
    );
  });
}

// ==================== 认证功能 ====================
function login() {
  const username = $('#login-username').val().trim();
  const password = $('#login-password').val();
  
  if (!username || !password) {
    showToast('请填写用户名和密码', 'error');
    return;
  }
  
  AuthApi.login(
    { username: username, password: password },
    {
      success: function(response) {
        if (response.success) {
          const prevId = currentUser && currentUser.id;
          currentUser = response.user;
          window.currentUser = currentUser;
          localStorage.setItem('currentUser', JSON.stringify(currentUser));
          const alreadyLive =
            prevId &&
            response.user &&
            prevId === response.user.id &&
            socket &&
            socket.connected;
          if (!alreadyLive) {
            initSocket();
          }
          showMainApp();
          updateGodOnlyButtonsVisibility();
          showToast('登录成功', 'success');
        } else {
          showToast(response.message, 'error');
        }
      },
      error: function() {
        showToast('登录失败，请重试', 'error');
      }
    }
  );
}

function register() {
  const username = $('#reg-username').val().trim();
  const nickname = $('#reg-nickname').val().trim();
  const password = $('#reg-password').val();
  
  if (!username || !password) {
    showToast('请填写用户名和密码', 'error');
    return;
  }
  
  AuthApi.register(
    { username: username, password: password, nickname: nickname },
    {
      success: function(response) {
        if (response.success) {
          showToast('注册成功，请登录', 'success');
          $('#register-form').addClass('hidden');
          $('#login-form').removeClass('hidden');
          $('#reg-username, #reg-nickname, #reg-password').val('');
        } else {
          showToast(response.message, 'error');
        }
      },
      error: function() {
        showToast('注册失败，请重试', 'error');
      }
    }
  );
}

function logout() {
  if (socket) {
    try {
      socket.removeAllListeners();
      socket.disconnect();
    } catch (e) {
      console.warn('Socket disconnect:', e);
    }
    socket = null;
  }
  
  // 清空用户状态
  currentUser = null;
  window.currentUser = null;
  currentFriend = null;
  currentGroup = null;
  friends = [];
  myGroups = [];
  friendRemarks = {};
  selectedGroupMembers = [];
  pinnedGroupChats = [];
  unreadMessages = {};
  pendingMessages = {};
  isTyping = false;
  typingTimeout = null;
  
  // 清空群聊状态
  isInGroupChat = false;
  allUsers = [];
  groupOnlineCount = 0;
  groupUnreadCount = 0;
  isGroupMuted = false;
  updateGroupUnreadBadge();
  $('#menu-hall-mute').removeClass('muted');
  $('#menu-hall-mute .settings-menu-text').text('消息免打扰');
  
  // 清空好友申请状态
  friendRequests = [];
  pendingRequestTarget = null;
  
  // 清空本地存储
  localStorage.removeItem('currentUser');
  
  // 清空DOM内容
  $('#friend-list-grouped').empty();
  $('#pinned-chats-sidebar').empty().addClass('hidden');
  $('#group-list').empty();
  $('#messages-container').empty();
  $('#group-messages-container').empty();
  $('#custom-group-messages-container').empty();
  $('#friend-requests-list').empty();
  
  // 重置所有聊天界面
  $('#chat-container').addClass('hidden');
  $('#group-chat-container').addClass('hidden');
  $('#custom-group-chat-container').addClass('hidden');
  $('#welcome-screen').removeClass('hidden');
  $('#friend-requests-section').addClass('hidden');
  
  // 重置聊天头部
  $('#chat-friend-name').text('好友');
  $('#chat-friend-status').removeClass('online').addClass('offline').text('离线');
  $('#typing-status').text('');
  $('#custom-group-name').text('群聊');
  $('#custom-group-member-count').text('0人');
  
  // 清空输入框
  $('#message-input').val('');
  $('#group-message-input').val('');
  $('#cg-message-input').val('');
  syncVisibleChatTextareas();
  $('#search-input').val('');
  
  // 关闭所有弹窗
  $('.modal').addClass('hidden');
  $('#search-results').empty();
  
  // 关闭表情选择器
  $('#emoji-picker').addClass('hidden');
  $('#group-emoji-picker').addClass('hidden');
  $('#cg-emoji-picker').addClass('hidden');
  
  // 清理头像上传事件
  $(document).off('mousemove.avatar mouseup.avatar');
  resetAvatarUpload();
  
  // 重置头像显示
  $('.user-info .avatar').html('<i class="fas fa-user-circle"></i>');
  
  // 切换回登录界面
  $('#auth-page').removeClass('hidden');
  closeSidebarDrawer();
  $('#main-app').addClass('hidden').removeClass('sidebar-collapsed');
  updateSidebarCollapseUi();
  $('#login-username, #login-password').val('');
  
  showToast('已退出登录', 'info');
}

// ==================== Socket连接 ====================
function initSocket() {
  if (socket) {
    try {
      socket.removeAllListeners();
      socket.disconnect();
    } catch (e) {
      console.warn('Socket teardown:', e);
    }
    socket = null;
  }

  socket = createSocketConnection();
  if (!socket) {
    showToast('实时连接初始化失败，请刷新页面', 'error');
    return;
  }

  registerSocketHandlersSystem(socket);
  registerSocketHandlersPrivate(socket);
  registerSocketHandlersHall(socket);
  registerSocketHandlersGroup(socket);
  RedPacketSocket.registerHandlers(socket);

}

// ==================== 界面切换 ====================
function showMainApp() {
  $('#auth-page').addClass('hidden');
  $('#main-app').removeClass('hidden');
  initDesktopNotifications();
  
  // 显示当前用户信息
  $('#current-nickname').text(currentUser.nickname || currentUser.username);
  
  // 加载用户头像
  if (currentUser.avatar) {
    $('.user-info .avatar').html(`<img src="${currentUser.avatar}" alt="avatar">`);
  } else {
    $('.user-info .avatar').html('<i class="fas fa-user-circle"></i>');
  }
  
  // 初始化用户积分
  initUserCoins();
  
  // 初始化商城装备状态
  initShopSystem();
  
  // 重置聊天界面状态（确保新用户看到的是初始状态）
  currentFriend = null;
  currentGroup = null;
  myGroups = [];
  isInGroupChat = false;
  $('#chat-container').addClass('hidden');
  $('#group-chat-container').addClass('hidden');
  $('#custom-group-chat-container').addClass('hidden');
  $('#welcome-screen').removeClass('hidden');
  $('#messages-container').empty();
  $('#group-messages-container').empty();
  $('#custom-group-messages-container').empty();
  $('#group-list').empty();
  $('#chat-friend-name').text('好友');
  $('#chat-friend-status').removeClass('online').addClass('offline').text('离线');
  $('#typing-status').text('');
  $('#message-input').val('');
  $('#group-message-input').val('');
  $('#cg-message-input').val('');
  syncVisibleChatTextareas();
  
  // 重置好友申请
  friendRequests = [];
  $('#friend-requests-section').addClass('hidden');
  $('#friend-requests-list').empty();

  // 恢复用户大厅免打扰状态
  isGroupMuted = localStorage.getItem(`muted_hall_${currentUser.id}`) === '1';
  $('#menu-hall-mute').toggleClass('muted', isGroupMuted);
  $('#menu-hall-mute .settings-menu-text').text(isGroupMuted ? '取消免打扰' : '消息免打扰');
  
  // 置顶配置需在拉取列表前加载，避免首次渲染顺序错误
  loadPinnedChats();
  loadPinnedGroupChats();

  // 从服务器加载好友列表
  loadFriends();
  
  // 加载好友备注
  loadFriendRemarks();
  
  // 加载自建群列表
  loadMyGroups();

  // 加载当前用户勋章等级
  loadMyBadgeLevel();
  
  // 加载所有用户（用于群聊）
  loadAllUsers();
  
  // 加载好友申请
  loadFriendRequests();
  
  // 加载好友分组
  loadFriendGroups();
  
  // 加载群聊消息
  loadGroupMessages();
  
  // 移除邀请登录提示
  $('#invite-login-tip').remove();
  $('#auth-page').css('padding-top', '0');
  
  // 检查是否有待处理的邀请
  if (window._pendingInviteGroup && window._pendingInviteCode) {
    setTimeout(function() {
      showJoinGroupModal(window._pendingInviteGroup);
    }, 500);
  }

  applySidebarCollapsedPreference();
  if (sidebarDrawerNarrow() && shouldKeepMobileKeyboard()) {
    // 移动端首次进入默认显示会话列表（更符合主流 IM 习惯）
    openSidebarDrawer();
  } else {
    closeSidebarDrawer();
  }
}

// ==================== 好友管理 ====================
function loadFriends() {
  FriendApi.listFriends(currentUser.id, {
    success: function(response) {
      if (response.success) {
        friends = response.friends;
        // 从 localStorage 恢复被删方保留的好友（_removedMe）
        const removedKey = `removed_friends_data_${currentUser.id}`;
        let removedData = safeJsonParse(localStorage.getItem(removedKey), []);
        if (!Array.isArray(removedData)) removedData = [];
        removedData.forEach(savedFriend => {
          const existing = friends.find(f => f.id === savedFriend.id);
          if (!existing) {
            // 服务端已没有这个人，从本地恢复
            friends.push({ ...savedFriend, _removedMe: true, online: false });
          } else {
            // 无论如何标记（双重保险）
            existing._removedMe = true;
          }
        });
        renderFriendList(friends);
      }
    }
  });
}

function renderFriendList(friendList) {
  const $container = $('#friend-list-grouped');
  $container.empty();

  if (friendList.length === 0) {
    $container.html('<div class="no-friends">暂无好友</div>');
    renderPinnedChatsSidebar();
    return;
  }

  // 置顶统一渲染在用户大厅下方（见 #pinned-chats-sidebar）
  const unpinned = friendList.filter(f => !pinnedChats.includes(f.id));

  const groupedMap = {};
  const defaultGroupFriends = [];

  unpinned.forEach(friend => {
    let assigned = false;
    if (friendGroups.length > 0) {
      for (const g of friendGroups) {
        if ((g.friendIds || []).includes(friend.id)) {
          if (!groupedMap[g.id]) groupedMap[g.id] = [];
          groupedMap[g.id].push(friend);
          assigned = true;
          break;
        }
      }
    }
    if (!assigned) defaultGroupFriends.push(friend);
  });

  friendGroups.forEach(g => {
    const members = groupedMap[g.id] || [];
    $container.append(buildGroupSection(g.id, g.name, members));
  });

  const defaultName = friendGroups.length > 0 ? '我的好友' : '好友列表';
  $container.append(buildGroupSection('default', defaultName, defaultGroupFriends));
  renderPinnedChatsSidebar();
}

/**
 * 好友列表 / 用户大厅入口 / 自建群列表 ——「最后一条消息」摘要（避免把图片 URL 当正文显示）
 * @param {object|null} message
 * @param {'friend'|'hall'|'customGroup'} context
 */
function formatChatLastPreview(message, context) {
  if (!message) {
    return context === 'customGroup' ? '暂无消息' : '';
  }
  const lm = message;
  const maxLen = context === 'friend' ? 22 : context === 'hall' ? 26 : 20;

  function bodyOnly() {
    if (lm.isRecalled) return '消息已撤回';
    if (lm.isBurned) return '[消息已销毁]';
    if (lm.burnAfterRead && !lm.isBurned) return '[阅后即焚消息]';
    const fn = lm.fileName || '';
    const isImgExt = /\.(jpe?g|png|gif|webp)$/i.test(fn);
    if (lm.type === 'image' || (lm.type === 'file' && isImgExt)) return '[图片]';
    if (lm.type === 'video') return '[视频]';
    if (lm.type === 'file') return fn ? `[文件] ${fn}` : '[文件]';
    if (lm.type === 'vote') return '[投票]';
    if (lm.type === 'merged_forward') return '[聊天记录]';
    if (lm.type === 'redpacket') return '[红包]';
    if (typeof lm.content === 'string' && /^\[红包\]/.test(lm.content.trim())) return '[红包]';
    if (lm.type === 'monopoly_invite') return '[大富翁邀请]';
    if (lm.type === 'system' || lm.from === 'system') return (lm.content || '').trim();

    let raw = (lm.content || '').replace(/\s+/g, ' ').trim();
    if (/^\/uploads\//i.test(raw) || /^https?:\/\/\S+$/i.test(raw)) return '[链接/附件]';

    const cap = lm.isGameMessage || lm.isBotMessage ? Math.min(maxLen + 10, 40) : maxLen;
    if (!raw) return '[消息]';
    return raw.substring(0, cap) + (raw.length > cap ? '…' : '');
  }

  const body = bodyOnly();

  if (context === 'friend') {
    if (lm.type === 'system' || lm.from === 'system') return body;
    const isMine = lm.from === currentUser.id;
    return (isMine ? '我: ' : '') + body;
  }
  if (context === 'hall') {
    if (lm.type === 'system' || lm.from === 'system') return body;
    const isMine = lm.from === currentUser.id;
    const name = isMine ? '我' : (lm.fromUser ? (lm.fromUser.nickname || lm.fromUser.username || '') : '');
    return name ? `${name}: ${body}` : body;
  }
  if (context === 'customGroup') {
    if (lm.type === 'system' || lm.from === 'system') return body;
    const isMine = lm.from === currentUser.id;
    const prefix = isMine
      ? '我: '
      : (lm.fromUser ? `${lm.fromUser.nickname || lm.fromUser.username || '成员'}: ` : '');
    return prefix + body;
  }
  return body;
}

function buildGroupSection(groupId, groupName, memberList, isPinned) {
  const collapseKey = `fg_collapsed_${currentUser.id}_${groupId}`;
  const isCollapsed = localStorage.getItem(collapseKey) === '1';
  const $section = $('<div class="fg-section"></div>');
  const $title = $(`
    <div class="fg-section-title${isPinned ? ' fg-pinned-title' : ''}" data-group-id="${groupId}">
      <i class="${isPinned ? 'fas fa-thumbtack fg-pin-icon' : 'fas fa-chevron-down fg-collapse-icon'}${isCollapsed ? ' rotated' : ''}"></i>
      <span class="fg-name">${escapeHtml(groupName)}</span>
      <span class="fg-count">${memberList.length}</span>
    </div>
  `);
  const $list = $('<ul class="friend-list"></ul>');
  if (isCollapsed) $list.addClass('collapsed');

  memberList.forEach(friend => {
    $list.append(buildFriendItem(friend, isPinned));
  });

  $section.append($title).append($list);
  return $section;
}

function buildFriendItem(friend, isPinned) {
  const unreadCount = unreadMessages[friend.id] || 0;
  const statusClass = friend.online ? '' : 'offline';
  const activeClass = (currentFriend && currentFriend.id === friend.id) ? 'active' : '';
  const friendIsGod = (friend.likeCount || 0) >= 90;
  const friendFrame = friend.godFrame || '';

  let avatarHtml = friend.avatar
    ? `<img src="${friend.avatar}" alt="avatar">`
    : `<i class="fas fa-user-circle"></i>`;

  let lastMsgText = friend.online ? '在线' : '离线';
  let lastMsgTime = '';
  if (friend.lastMessage) {
    const lm = friend.lastMessage;
    lastMsgText = formatChatLastPreview(lm, 'friend');
    if (!lastMsgText) lastMsgText = '[消息]';
    // 格式化时间
    if (lm.timestamp) {
      const d = new Date(lm.timestamp);
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
      const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      if (msgDay.getTime() === today.getTime()) {
        lastMsgTime = `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
      } else if (msgDay.getTime() === yesterday.getTime()) {
        lastMsgTime = '昨天';
      } else if (d.getFullYear() === now.getFullYear()) {
        lastMsgTime = `${d.getMonth()+1}月${d.getDate()}日`;
      } else {
        lastMsgTime = `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
      }
    }
  }

  const nameHtml = friendIsGod
    ? `<span class="god-nickname-inline">${escapeHtml(getFriendDisplayName(friend))}</span>`
    : escapeHtml(getFriendDisplayName(friend));

  let statusTag = '';
  if (friend._deleted) statusTag = `<span class="friend-status-tag deleted">已删除</span>`;
  else if (friend._removedMe) statusTag = `<span class="friend-status-tag removed">被删除</span>`;

  const $item = $(`
    <li class="friend-item ${activeClass}${friend._deleted ? ' friend-deleted' : ''}${isPinned ? ' friend-pinned' : ''}" data-friend-id="${friend.id}">
      <div class="avatar${friendFrame ? ` avatar-frame-${friendFrame}` : ''}">
        ${avatarHtml}
        <span class="status-dot ${statusClass}"></span>
      </div>
      <div class="friend-info">
        <div class="friend-name-row">
          <span class="friend-name-text">${nameHtml}${statusTag}</span>
          ${lastMsgTime ? `<span class="friend-last-time">${lastMsgTime}</span>` : ''}
        </div>
        <div class="friend-bottom-row">
          <span class="friend-last-msg">${escapeHtml(lastMsgText)}</span>
          ${unreadCount > 0 ? `<span class="unread-badge">${unreadCount}</span>` : ''}
          ${isPinned && unreadCount === 0 ? '<span class="pin-dot" title="已置顶"></span>' : ''}
        </div>
      </div>
    </li>
  `);
  $item.click(function() { selectFriend(friend); });
  return $item;
}

function selectFriend(friend) {
  // 保存当前草稿
  saveCurrentDraft();
  
  closeSidebarDrawer();
  currentFriend = friend;
  window.currentFriend = friend; // 暴露到全局，供其他模块使用
  currentGroup = null;
  isInGroupChat = false;
  currentChatType = 'private';
  
  // 退出多选模式
  if (isMultiSelectMode) exitMultiSelectMode();
  
  // 清除阅后即焚状态
  clearPendingBurn();
  
  // 更新UI
  $('.friend-item').removeClass('active');
  $(`.friend-item[data-friend-id="${friend.id}"]`).addClass('active');
  $('#group-chat-entry').removeClass('active');
  
  // 清除未读消息
  if (unreadMessages[friend.id]) {
    delete unreadMessages[friend.id];
    renderFriendList(friends);
  }
  
  // 显示聊天界面，隐藏其他所有聊天容器
  $('#welcome-screen').addClass('hidden');
  $('#group-chat-container').addClass('hidden');
  $('#custom-group-chat-container').addClass('hidden');
  $('#chat-container').removeClass('hidden');

  // ★ 立即清空消息区，防止残影
  $('#messages-container').empty();
  // 清除引用条
  clearQuote('pm');
  // 清除 not-friend-tip
  $('#typing-status').text('');
  
  // 恢复输入框（切换好友时重置禁用状态）
  $('#message-input').prop('disabled', false).attr('placeholder', '输入消息...');
  $('#send-btn').prop('disabled', false);
  
  // 恢复草稿（在显示容器之后，确保输入框可见）
  restoreDraft(`pm_${friend.id}`, '#message-input');

  // 重新应用主题背景（所有装备了主题的用户）
  applyEquippedEffects();
  
  // 更新聊天头部
  $('#chat-friend-name').text(getFriendDisplayName(friend));
  updateChatHeaderStatus(friend.online);

  // 更新静音按钮状态
  const friendMuted = isFriendMuted(friend.id);
  $('#friend-mute-btn').toggleClass('muted', friendMuted)
    .attr('title', friendMuted ? '取消免打扰' : '消息免打扰');
  $('#menu-friend-mute').toggleClass('muted', friendMuted)
    .attr('title', friendMuted ? '取消免打扰' : '消息免打扰');
  $('#menu-friend-mute .settings-menu-text').text(friendMuted ? '取消免打扰' : '消息免打扰');

  // 如果对方已把我删了，禁用输入框并显示提示
  if (friend._removedMe) {
    $('#message-input').prop('disabled', true).attr('placeholder', '对方已将你删除，无法发送消息');
    $('#send-btn').prop('disabled', true);
    setTimeout(function() {
      if (currentFriend && currentFriend.id === friend.id && $('#messages-container .not-friend-tip').length === 0) {
        const name = getFriendDisplayName(friend);
        $('#messages-container').append(
          `<div class="not-friend-tip">
            <i class="fas fa-user-slash"></i>
            <span class="nft-text">「${escapeHtml(name)}」已将你从好友中删除</span>
            <div class="not-friend-actions">
              <button onclick="addBackFriend('${friend.id}','${escapeHtml(name)}')" class="btn-add-back"><i class="fas fa-user-plus"></i> 重新添加</button>
              <button onclick="removeSelfFromDeleted('${friend.id}')" class="btn-clear-chat"><i class="fas fa-trash"></i> 删除记录</button>
            </div>
          </div>`
        );
        scrollToBottom();
      }
    }, 400);
  } else {
    $('#message-input').prop('disabled', false).attr('placeholder', '输入消息...');
    $('#send-btn').prop('disabled', false);
  }
  autoResizeChatTextarea($('#message-input')[0]);
  
  // 加载聊天记录（会合并缓存的未读消息）
  loadMessages(friend.id);
}

function updateFriendStatus(friendId, online) {
  const friend = friends.find(f => f.id === friendId);
  if (friend) {
    friend.online = online;
    renderFriendList(friends);
  }
}

function updateChatHeaderStatus(online) {
  const $status = $('#chat-friend-status');
  if (online) {
    $status.removeClass('offline').addClass('online').text('在线');
  } else {
    $status.removeClass('online').addClass('offline').text('离线');
  }
}

function searchFriends() {
  const keyword = $('#search-input').val().trim().toLowerCase();
  
  if (!keyword) {
    renderFriendList(friends);
    return;
  }
  
  const filtered = friends.filter(f => 
    (f.nickname && f.nickname.toLowerCase().includes(keyword)) ||
    f.username.toLowerCase().includes(keyword)
  );
  
  renderFriendList(filtered);
}

function searchUsers() {
  const keyword = $('#search-user-input').val().trim();
  
  if (!keyword) {
    showToast('请输入搜索关键词', 'error');
    return;
  }
  
  FriendApi.searchUsers(keyword, {
    success: function(response) {
      if (response.success) {
        renderSearchResults(response.users);
      }
    }
  });
}

function renderSearchResults(users) {
  const $results = $('#search-results');
  $results.empty();
  
  if (users.length === 0) {
    $results.html('<li class="no-results">未找到用户</li>');
    return;
  }
  
  // 过滤掉自己；已是好友（且对方没删我）的也过滤
  const friendIds = friends.filter(f => !f._removedMe).map(f => f.id);
  const filteredUsers = users.filter(u => 
    u.id !== currentUser.id && !friendIds.includes(u.id)
  );
  
  if (filteredUsers.length === 0) {
    $results.html('<li class="no-results">没有可添加的用户</li>');
    return;
  }
  
  filteredUsers.forEach(function(user) {
    const isGod = (user.likeCount || 0) >= 90;
    const isBot = user.isBot;
    const avatarHtml = user.avatar
      ? `<img src="${user.avatar}" alt="avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`
      : `<i class="fas fa-user-circle"></i>`;
    const nameHtml = isGod
      ? `<span class="god-nickname-inline">${escapeHtml(user.nickname || user.username)}</span>`
      : escapeHtml(user.nickname || user.username);
    const godFrame = user.godFrame || '';
    const btnText = isBot ? '添加机器人' : '添加';

    const $item = $(`
      <li class="search-result-item">
        <div class="avatar${godFrame ? ` avatar-frame-${godFrame}` : ''}">
          ${avatarHtml}
        </div>
        <div class="user-info">
          <div class="user-name">${nameHtml}</div>
          <div class="user-username">@${escapeHtml(user.username)}</div>
        </div>
        <button class="add-btn${isBot ? ' bot-add-btn' : ''}" data-user-id="${user.id}">${btnText}</button>
      </li>
    `);
    
    $item.find('.add-btn').click(function() {
      // 关闭搜索弹窗，打开好友申请弹窗
      $('#add-friend-modal').addClass('hidden');
      openFriendRequestModal(user);
    });
    
    $results.append($item);
  });
}

function addFriend(friendId, $btn) {
  $btn.prop('disabled', true).text('添加中...');
  
  FriendApi.addFriend(currentUser.id, friendId, {
    success: function(response) {
      if (response.success) {
        $btn.text('已添加').addClass('added');
        loadFriends();
        showToast('添加好友成功', 'success');
      } else {
        $btn.prop('disabled', false).text('添加');
        showToast(response.message, 'error');
      }
    },
    error: function() {
      $btn.prop('disabled', false).text('添加');
      showToast('添加失败', 'error');
    }
  });
}

function deleteFriend() {
  if (!currentFriend) return;
  const name = currentFriend.nickname || currentFriend.username;
  showConfirmDialog(`确定要删除好友「${name}」吗？\n\n删除后对方无法向你发消息。`, function() {
    const removedFriendId = currentFriend.id;
    FriendApi.removeFriend(currentUser.id, removedFriendId, {
      success: function(response) {
        if (response.success) {
          // 通知对方
          socket.emit('notify_friend_removed', {
            from: currentUser.id,
            to: removedFriendId,
            fromName: currentUser.nickname || currentUser.username
          });
          showToast('已删除好友', 'success');
          // 删除方：立即从本地列表移除，关闭聊天界面
          friends = friends.filter(f => f.id !== removedFriendId);
          renderFriendList(friends);
          currentFriend = null;
          $('#chat-container').addClass('hidden');
          $('#welcome-screen').removeClass('hidden');
        } else {
          showToast(response.message || '删除失败', 'error');
        }
      }
    });
  });
}

// ==================== 消息功能 ====================
function loadMessages(friendId) {
  MessageApi.fetchPrivateMessages(currentUser.id, friendId, {
    success: function(response) {
      if (response.success) {
        let messages = response.messages || [];
        
        // 合并缓存的未读消息
        if (pendingMessages[friendId] && pendingMessages[friendId].length > 0) {
          // 去重：根据消息ID
          const existingIds = new Set(messages.map(m => m.id));
          const newMessages = pendingMessages[friendId].filter(m => !existingIds.has(m.id));
          
          if (newMessages.length > 0) {
            messages = messages.concat(newMessages);
            // 按时间排序
            messages.sort((a, b) => a.timestamp - b.timestamp);
          }
          
          // 清空该好友的缓存消息
          delete pendingMessages[friendId];
        }
        
        // 渲染消息（如果是当前聊天对象）
        if (currentFriend && currentFriend.id === friendId) {
          renderMessages(messages);
          if (typeof loadChatRedPackets === 'function') {
            loadChatRedPackets('private', null, friendId);
          }
        }
        
        // 标记所有消息为已读
        messages.forEach(msg => {
          if (msg.to === currentUser.id && !msg.read) {
            socket.emit('message_read', {
              messageId: msg.id,
              from: msg.from,
              to: currentUser.id
            });
          }
          // 阅后即焚：文字消息立即上报触发倒计时；图片消息等用户点击查看后再上报
          if (msg.burnAfterRead && !msg.isBurned && msg.to === currentUser.id && msg.type !== 'image') {
            socket.emit('burn_read', {
              from: currentUser.id,
              to: msg.from,
              messageId: msg.id
            });
          }
        });
      }
    }
  });
}

function renderMessages(messages) {
  const $container = $('#messages-container');
  $container.empty();

  if (messages.length === 0) {
    $container.html('<div class="no-messages">你们已经是好友了，开始聊天吧！</div>');
    return;
  }
  
  let lastDate = null;
  
  messages.forEach(function(msg) {
    const date = new Date(msg.timestamp);
    const dateStr = formatDate(date);
    
    // 显示日期分隔
    lastDate = appendDateSeparatorIfNeeded($container, dateStr, lastDate);
    
    appendMessageToContainer(msg, $container);
  });
  
  scheduleScrollToBottomAfterBatchRender(scrollToBottom);
}

function getVotePlaceholderHtml(voteId) {
  if (!voteId) return '';
  // 美观的投票卡片占位符
  return `<div class="vote-preview-card-placeholder" data-vote-id="${voteId}"><div class="vote-preview-loading"><i class="fas fa-spinner fa-spin"></i></div></div>`;
}

/** 解析投票消息的真实 voteId（兼容仅 content 存 id 的旧数据 / 转发丢字段） */
function getVoteIdFromMessage(msg) {
  if (!msg || (msg.type || 'text') !== 'vote') return '';
  if (msg.voteId) return String(msg.voteId).trim();
  const raw = String(msg.content || '').trim();
  if (!raw) return '';
  if (/^[a-f0-9]{24}$/i.test(raw)) return raw;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw)) return raw;
  if (/^[a-zA-Z0-9_-]{12,64}$/.test(raw) && !/\s/.test(raw)) return raw;
  return '';
}



function appendDateSeparatorIfNeeded($container, dateStr, lastDate) {
  // 复用 pm/hall/cg 三处“日期分隔”逻辑，避免未来漏改
  if (dateStr !== lastDate) {
    $container.append(`<div class="system-message" data-timestamp="${Date.now()}"><span>${dateStr}</span></div>`);
    return dateStr;
  }
  return lastDate;
}

function wrapMessageBubbleHtml({ needNoBubble, bubbleContent, isVoteMsg, votePlaceholder, isGod, isSent, msgBubble }) {
  if (needNoBubble) {
    return `<div class="message-content-no-bubble">${isVoteMsg ? votePlaceholder : bubbleContent}</div>`;
  }
  
  // 构建气泡CSS类
  let bubbleClass = 'message-bubble';
  
  // 优先使用消息中携带的气泡样式（对方能看到）
  if (msgBubble) {
    bubbleClass += ` ${msgBubble}`;
  }
  // 发送的消息：应用用户装备的气泡（本地渲染）
  else if (isSent && userEquippedEffects.bubble) {
    bubbleClass += ` ${userEquippedEffects.bubble}`;
  }
  // 接收的消息：如果是顶级用户，显示彩虹气泡
  else if (!isSent && isGod) {
    bubbleClass += ' god-bubble';
  }
  
  return `<div class="${bubbleClass}">${bubbleContent}</div>`;
}

function isNoBubbleType(type) {
  return type === 'image' || type === 'video' || type === 'file' || type === 'vote' || type === 'merged_forward' || type === 'monopoly_invite' || type === 'redpacket';
}

function getMergedForwardRawContentAttr(type, content) {
  return type === 'merged_forward'
    ? `data-raw-content="${encodeURIComponent(content || '[]')}"`
    : '';
}

function createMessageShellElement({
  chatType,
  msg,
  dataMsgType,
  isSent,
  isGod,
  isVoteMsg,
  isBot,
  rawContentAttr,
  avatarFrame,
  avatarTitleAttr,
  avatarInnerHtml,
  senderNameHtml,
  bubbleHtml,
  timeHtml,
  isMentioned,
  dataPacketId
}) {
  const isPm = chatType === 'pm';
  const mentionClass = isMentioned ? ' mentioned-message' : '';
  const redPacketShell = dataPacketId ? ' red-packet-message' : '';
  const outerClass = isPm
    ? `message ${isSent ? 'sent' : 'received'}${isGod ? ' god-message' : ''}${isVoteMsg ? ' vote-message' : ''}${isBot ? ' bot-message' : ''}${mentionClass}${redPacketShell}`
    : `message ${isSent ? 'sent' : 'received'} group-message${isGod ? ' god-message' : ''}${isVoteMsg ? ' vote-message' : ''}${isBot ? ' bot-message' : ''}${mentionClass}${redPacketShell}`;

  const msgIdAttr = `data-message-id="${msg.id}"`;
  const fromAttr = `data-from-id="${msg.from}"`;
  const packetAttr = dataPacketId ? ` data-packet-id="${dataPacketId}"` : '';

  const $el = $(`
    <div class="${outerClass}" ${msgIdAttr} data-timestamp="${msg.timestamp}" data-chat-type="${chatType}" data-is-sent="${isSent}" data-msg-type="${dataMsgType}" ${fromAttr} ${rawContentAttr}${packetAttr}>
      <div class="message-avatar${avatarFrame ? ` avatar-frame-${avatarFrame}` : ''}" ${avatarTitleAttr || ''}>
        ${avatarInnerHtml}
      </div>
      <div class="message-content">
        ${senderNameHtml || ''}
        ${bubbleHtml}
        <div class="message-time">${timeHtml}</div>
      </div>
    </div>
  `);

  return $el;
}

function createRecallMessageElement({
  outerClass,
  msgId,
  avatarHtml,
  senderLabelHtml,
  chatType = 'pm',
  isSent = false
}) {
  return $(`
    <div class="${outerClass}" data-message-id="${msgId}" data-chat-type="${chatType}" data-is-sent="${isSent ? 'true' : 'false'}" data-msg-type="text">
      <div class="message-avatar">
        ${avatarHtml}
      </div>
      <div class="message-content">
        <div class="message-bubble recalled-bubble">
          <i class="fas fa-undo"></i> ${senderLabelHtml}撤回了一条消息
        </div>
      </div>
    </div>
  `);
}

/** 私聊：阅后即焚已销毁消息（结构与撤回壳一致，仅气泡文案不同） */
function createPrivateBurnedMessageElement({ outerClass, msgId, avatarHtml, isSent }) {
  return $(`
    <div class="${outerClass}" data-message-id="${msgId}" data-chat-type="pm" data-is-sent="${isSent ? 'true' : 'false'}" data-msg-type="text">
      <div class="message-avatar">
        ${avatarHtml}
      </div>
      <div class="message-content">
        <div class="message-bubble recalled-bubble">
          <i class="fas fa-fire" style="color:#f97316"></i> 该消息已销毁
        </div>
      </div>
    </div>
  `);
}

function applyBurnAfterReadUI($message, msg, isSent) {
  if (!(msg.burnAfterRead && !msg.isBurned)) return;

  const $bubble = $message.find('.message-bubble');
  const $content = $bubble.length ? $bubble : $message.find('.message-content-no-bubble');

  $message.addClass('burn-msg');

  // 检查是否是接收方未查看的阅后即焚图片（有占位遮罩的）
  const isImage = msg.type === 'image';
  const isBurnUnreadImage = isImage && !isSent && !msg.burnStart;

  if (isBurnUnreadImage) {
    // 占位图上已有文字提示，跳过
    return;
  }

  if (isImage) {
    // 图片消息（发送方或接收方已查看）：在图片上显示覆盖标签
    const $img = $content.find('.message-image');
    if ($img.length) {
      // 确保图片容器有相对定位
      if (!$img.parent().hasClass('message-image-wrapper')) {
        $img.wrap('<div class="message-image-wrapper" style="position:relative;display:inline-block;"></div>');
      }
      if (msg.burnStart) {
        const remaining = Math.max(1, Math.round(((msg.burnStart + (msg.burnSeconds || 60) * 1000) - Date.now()) / 1000));
        const timeStr = formatBurnTime(remaining);
        $img.parent().append(`<span class="message-image-burn-overlay"><i class="fas fa-fire"></i> ${timeStr}后销毁</span>`);
        startBurnCountdown($message, msg.id, remaining);
      } else {
        $img.parent().append(`<span class="message-image-burn-overlay"><i class="fas fa-fire"></i> 阅后即焚</span>`);
      }
    }
    return;
  }

  if (msg.burnStart) {
    // 其他类型消息（文字等），使用原来的标签样式
    const remaining = Math.max(1, Math.round(((msg.burnStart + (msg.burnSeconds || 60) * 1000) - Date.now()) / 1000));
    const timeStr = formatBurnTime(remaining);
    if ($bubble.length) {
      $bubble.append(`<span class="burn-tag"><i class="fas fa-fire"></i> ${timeStr}后销毁</span>`);
    } else {
      $message.find('.message-time').before(`<span class="burn-tag"><i class="fas fa-fire"></i> ${timeStr}后销毁</span>`);
    }
    startBurnCountdown($message, msg.id, remaining);
  } else {
    // 对方未读，仅显示火焰标记，不倒计时
    $bubble.append(`<span class="burn-tag"><i class="fas fa-fire"></i> 阅后即焚</span>`);
  }
}

function resolveMessageMeta(msg, { scope, isSent }) {
  // scope: 'pm' | 'hall' | 'cg'
  let avatarUrl = '';
  let senderName = '';

  if (scope === 'pm') {
    if (isSent) {
      avatarUrl = currentUser.avatar || getDefaultAvatar(currentUser.id);
    } else if (msg.fromUser && msg.fromUser.avatar) {
      avatarUrl = msg.fromUser.avatar;
    } else {
      const friend = friends.find(f => f.id === msg.from);
      avatarUrl = friend ? (friend.avatar || getDefaultAvatar(friend.id)) : getDefaultAvatar(msg.from);
    }
    senderName = isSent ? '我' : '对方';
  } else if (scope === 'hall') {
    if (isSent) {
      avatarUrl = currentUser.avatar || getDefaultAvatar(currentUser.id);
      senderName = '我';
    } else {
      senderName = msg.fromUser ? (msg.fromUser.nickname || msg.fromUser.username) : '未知用户';
      avatarUrl = msg.fromUser ? (msg.fromUser.avatar || getDefaultAvatar(msg.from)) : getDefaultAvatar(msg.from);
    }
  } else {
    // cg 自建群
    if (isSent) {
      avatarUrl = currentUser.avatar || getDefaultAvatar(currentUser.id);
      senderName = '我';
    } else {
      senderName = msg.fromUser ? (msg.fromUser.nickname || msg.fromUser.username || '成员') : '成员';
      avatarUrl = msg.fromUser ? (msg.fromUser.avatar || getDefaultAvatar(msg.from)) : getDefaultAvatar(msg.from);
    }
  }

  // 使用商城系统的头像框（不再依赖 isGod）
  let godFrame = '';
  if (isSent) {
    // 自己的消息，使用当前装备的框架（明确卸下时不再回退到旧数据）
    if (userEquippedEffects.frame !== undefined) {
      godFrame = userEquippedEffects.frame || '';
    } else {
      godFrame = localStorage.getItem(`god_frame_${currentUser.id}`) || '';
    }
  } else {
    // 别人的消息，使用服务端传来的 godFrame（从商城系统获取）
    godFrame = (msg.fromUser && msg.fromUser.godFrame) || '';
  }
  
  // 保留 isGod 用于兼容（根据是否装备了特效判断）
  const isGod = !!godFrame;

  const avatarInnerHtml = avatarUrl
    ? `<img src="${avatarUrl}" alt="avatar" onerror="this.src='${getDefaultAvatar(msg.from)}'">`
    : `<i class="fas fa-user-circle"></i>`;

  return { avatarUrl, senderName, isGod, godFrame, avatarInnerHtml };
}

// 通用消息内容拼接（尽量复用 pm/hall/cg 的“内容块”逻辑）
function buildQuoteHtml(quote) {
  const qText = quote.type === 'image'
    ? '[图片]'
    : quote.type === 'file'
      ? `[文件] ${quote.fileName || ''}`
      : escapeHtml((quote.content || '').substring(0, 60) + ((quote.content || '').length > 60 ? '…' : ''));
  return `<div class="quote-block" onclick="scrollToQuoted('${quote.id}')"><span class="quote-block-sender">${escapeHtml(quote.senderName || '')}</span><span class="quote-block-text">${qText}</span></div>`;
}

function buildTextHtml(msg, { enableAtMentionHighlight }) {
  const isMarkdown = msg.isBotMessage || msg.from?.includes?.('_bot');
  
  if (!enableAtMentionHighlight) {
    let contentHtml;
    if (isMarkdown && typeof marked !== 'undefined') {
      // 使用 marked 渲染 Markdown，配置选项
      marked.setOptions({
        breaks: true,
        gfm: true,
        sanitize: false,
        smartLists: true,
        smartypants: true
      });
      contentHtml = marked.parse(msg.content);
    } else {
      contentHtml = escapeHtml(msg.content);
    }
    let html = `<span class="msg-text-content${isMarkdown ? ' markdown-content' : ''}">${contentHtml}</span>`;
    if (msg.edited) html += '<span class="msg-edited-tag">已编辑</span>';
    return html;
  }

  // 群聊 @ 高亮处理
  let content = msg.content;
  if (isMarkdown && typeof marked !== 'undefined') {
    marked.setOptions({
      breaks: true,
      gfm: true,
      sanitize: false,
      smartLists: true,
      smartypants: true
    });
    content = marked.parse(content);
    // 对已渲染的内容处理 @ 提及
    content = content.replace(/@([^\s@<>]{1,20})/g, function(match, name) {
      const myName = currentUser.nickname || currentUser.username;
      const isMentioned = name === myName || name === '全体成员';
      return `<span class="at-mention${isMentioned ? ' at-me' : ''}">${match}</span>`;
    });
  } else {
    const escaped = escapeHtml(content);
    content = escaped.replace(/@([^\s@<>]{1,20})/g, function(match, name) {
      const myName = currentUser.nickname || currentUser.username;
      const isMentioned = name === myName || name === '全体成员';
      return `<span class="at-mention${isMentioned ? ' at-me' : ''}">${match}</span>`;
    });
  }

  let html = `<span class="msg-text-content${isMarkdown ? ' markdown-content' : ''}">${content}</span>`;
  if (msg.edited) html += '<span class="msg-edited-tag">已编辑</span>';
  return html;
}

function buildImageHtml(msg, ctx) {
  // ctx: { isSent, checkImageUrlValid, imageOnload, burnToValue }
  if (ctx.checkImageUrlValid) {
    const isValidUrl = msg.content && (msg.content.startsWith('http') || msg.content.startsWith('/') || msg.content.startsWith('data:'));
    if (!isValidUrl) {
      return `<span class="msg-text-content">${escapeHtml(msg.content || '[图片已失效]')}</span>`;
    }
  }

  const isBurnUnread = msg.burnAfterRead && !msg.isBurned && !ctx.isSent && !msg.burnStart;
  if (isBurnUnread) {
    const burnToValue = ctx.burnToValue || '';
    return `
      <div class="message-image-burn-placeholder" data-src="${msg.content}" onclick="openBurnImageViewer(this, '${msg.id}', '${msg.from}', '${burnToValue}')">
        <div class="burn-placeholder-blur"></div>
        <div class="burn-placeholder-icon"><i class="fas fa-fire"></i></div>
        <div class="burn-placeholder-text">阅后即焚图片</div>
        <div class="burn-placeholder-hint">点击查看</div>
      </div>`;
  }

  return `<img src="${msg.content}" class="message-image" alt="图片" onclick="openImageViewer(this)" onload="${ctx.imageOnload}">`;
}

function buildVideoHtml(msg) {
  const duration = msg.duration ? formatDuration(msg.duration) : '';
  const hasThumbnail = msg.thumbnailUrl && msg.thumbnailUrl.length > 0;
  
  let html = `
    <div class="message-video" onclick="openVideoPlayer('${msg.content}')">
      ${hasThumbnail 
        ? `<img class="video-thumb" src="${msg.thumbnailUrl}" alt="">`
        : `<div class="video-fallback"><i class="fas fa-video"></i></div>`
      }
      <div class="video-play-overlay"></div>
      ${duration ? `<span class="video-duration">${duration}</span>` : ''}
    </div>
  `;
  if (msg.caption) html += `<div class="msg-caption">${escapeHtml(msg.caption)}</div>`;
  return html;
}

function buildMergedForwardHtml(msg) {
  try {
    const mergedData = JSON.parse(msg.content || '[]');
    const count = Array.isArray(mergedData) ? mergedData.length : 0;
    const preview = getMergedForwardPreview(msg);
    return `
      <div class="merged-forward-card" onclick="openMergedForwardViewer('${msg.id}', this)">
        <div class="merged-forward-header">
          <i class="fas fa-comments"></i>
          <span class="merged-forward-title">聊天记录</span>
        </div>
        <div class="merged-forward-preview">${escapeHtml(preview)}</div>
        <div class="merged-forward-footer">
          <span>${count} 条消息</span>
          <i class="fas fa-chevron-right"></i>
        </div>
      </div>
    `;
  } catch (e) {
    console.error('渲染合并转发消息失败:', e);
    return '<span class="msg-text-content">[无法查看聊天记录]</span>';
  }
}

// 构建大富翁邀请卡片 HTML
function buildMonopolyInviteHtml(msg) {
  const content = msg.content || '';
  const lines = content.split('\n');
  const hostName = lines[1] ? lines[1].replace(' 邀请你一起玩大富翁！', '').trim() : '好友';
  const playerCountMatch = content.match(/👥\s*当前人数：(\d+\/(\d+))/);
  const playerCount = playerCountMatch ? playerCountMatch[1] : '1/4';
  const linkMatch = content.match(/(https?:\/\/[^\s]+)/);
  const inviteLink = linkMatch ? linkMatch[1] : '#';
  
  return `
    <div class="monopoly-invite-card" onclick="handleMonopolyInviteClick(event, '${inviteLink}')" style="background: linear-gradient(135deg, #1e3a5f, #0d2137); border-radius: 12px; padding: 12px; min-width: 240px; max-width: 300px; border: 1px solid rgba(245, 158, 11, 0.3); box-shadow: 0 4px 15px rgba(0,0,0,0.3); cursor: pointer;">
      <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 10px;">
        <div style="width: 48px; height: 48px; background: linear-gradient(135deg, #f59e0b, #d97706); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 28px; flex-shrink: 0;">🏛️</div>
        <div style="flex: 1; min-width: 0;">
          <div style="color: #fbbf24; font-weight: 700; font-size: 15px; margin-bottom: 2px;">大富翁游戏邀请</div>
          <div style="color: rgba(255,255,255,0.8); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(hostName)} 邀请你一起玩</div>
        </div>
      </div>
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; padding: 8px; background: rgba(0,0,0,0.2); border-radius: 8px;">
        <span style="color: rgba(255,255,255,0.6); font-size: 12px;">当前人数</span>
        <span style="color: #22c55e; font-weight: 600; font-size: 13px;">${playerCount}</span>
      </div>
      <div style="display: block; text-align: center; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff; padding: 10px 16px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px;">
        <i class="fas fa-dice"></i> 点击加入游戏
      </div>
    </div>
  `;
}

// 处理大富翁邀请卡片点击
function handleMonopolyInviteClick(event, link) {
  event.preventDefault();
  event.stopPropagation();
  
  // 提取房间ID
  try {
    const url = new URL(link);
    const roomId = url.searchParams.get('joinGame');
    
    if (roomId) {
      // 打开游戏界面
      $('#monopoly-launcher').removeClass('hidden');
      
      // 确保多人游戏已初始化（设置 socket 监听器等）
      if (typeof initMultiplayerGame === 'function') {
        initMultiplayerGame();
      }
      
      // 延迟加入房间，确保初始化完成
      setTimeout(() => {
        if (typeof joinGameRoom === 'function') {
          joinGameRoom(roomId);
        } else {
          console.error('[大富翁] joinGameRoom 函数不可用');
          alert('❌ 无法加入游戏，请刷新页面重试');
        }
      }, 300);
    }
  } catch (e) {
    console.error('解析邀请链接失败:', e);
  }
}

function buildFileHtml(msg, ctx) {
  // ctx: { fileVariant, fileImageOnload }
  const isImage = msg.fileName && msg.fileName.match(/\.(jpg|jpeg|png|gif|webp)$/i);
  const isValidUrl = msg.content && (msg.content.startsWith('http') || msg.content.startsWith('/') || msg.content.startsWith('data:'));

  if (isImage && isValidUrl) {
    let html = `<img src="${msg.content}" class="message-image" alt="图片" onclick="openImageViewer(this)" onload="${ctx.fileImageOnload}">`;
    if (msg.caption) html += `<div class="msg-caption">${escapeHtml(msg.caption)}</div>`;
    return html;
  }

  if (ctx.fileVariant === 'cg') {
    const safeName = msg.fileName || '文件';
    const safeSize = msg.fileSize || 0;
    return `
      <div class="message-file" onclick="downloadFile('${msg.content}','${escapeHtml(safeName)}')" style="width: 240px; max-width: 240px; min-width: 240px;">
        <i class="fas fa-file"></i>
        <div style="flex: 1; min-width: 0;"><div class="message-file-name" style="max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(safeName)}</div>
        <div class="message-file-size">${formatFileSize(safeSize)}</div></div>
      </div>
    `;
  }

  // pm/hall：沿用原先结构，避免影响样式
  return `
    <div class="message-file" onclick="downloadFile('${msg.content}', '${msg.fileName}')" style="width: 240px; max-width: 240px; min-width: 240px;">
      <i class="fas fa-file"></i>
      <div class="message-file-info" style="flex: 1; min-width: 0;">
        <div class="message-file-name" style="max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${msg.fileName}</div>
        <div class="message-file-size">${formatFileSize(msg.fileSize)}</div>
      </div>
    </div>
  `;
}

function isLikelyRedPacketUuid(s) {
  return !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(s));
}

/** 历史消息里存的红包字段不全，尽量和实时红包卡片一致（packetId 常与消息 id 或 content JSON 对应） */
function resolveRedPacketViewFromStoredMessage(msg) {
  let packetId = (msg.packetId && String(msg.packetId).trim()) || '';
  let greeting = (msg.greeting && String(msg.greeting).trim()) || '';
  let rType = (msg.redPacketType || msg.packetType || msg.rpType || '').toString();
  let isPasswordRedPacket = !!(msg.isPasswordRedPacket || msg.hasPassword);
  let amount = msg.amount;
  const raw = msg.content != null ? String(msg.content).trim() : '';
  if (raw) {
    try {
      const o = JSON.parse(raw);
      if (o && typeof o === 'object') {
        if (o.packetId) packetId = String(o.packetId).trim();
        if (o.greeting) greeting = String(o.greeting).trim();
        if (o.type) rType = String(o.type);
        if (o.isPasswordRedPacket != null) isPasswordRedPacket = !!o.isPasswordRedPacket;
        if (o.hasPassword != null) isPasswordRedPacket = isPasswordRedPacket || !!o.hasPassword;
        if (o.amount != null) amount = o.amount;
      }
    } catch (e) {
      if (!packetId && isLikelyRedPacketUuid(raw)) packetId = raw;
    }
  }
  if (!packetId && msg.id) packetId = String(msg.id);
  if (!greeting) greeting = '恭喜发财,大吉大利';
  return { packetId, greeting, rType, isPasswordRedPacket, amount };
}

function buildRedPacketStoredBubbleHtml(msg) {
  const v = resolveRedPacketViewFromStoredMessage(msg);
  const safeGreeting = escapeHtml(v.greeting);
  const pid = isLikelyRedPacketUuid(v.packetId) ? v.packetId : '';
  const isZeroRedPacket = v.rType === 'zero' || v.amount === 0;
  const isPasswordRedPacket = v.isPasswordRedPacket || v.rType === 'password';
  let packetType = '普通红包';
  let packetIcon = 'fa-envelope';
  let packetBadge = '';
  if (v.rType === 'random') {
    packetType = '拼手气红包';
  } else if (isZeroRedPacket) {
    packetType = '普通红包';
    packetIcon = 'fa-envelope';
  } else if (isPasswordRedPacket) {
    packetType = '🔐 口令红包';
    packetIcon = 'fa-lock';
    packetBadge = '<span class="red-packet-badge password">口令</span>';
  }
  const clickAttr = pid ? ` onclick="openRedPacket('${pid}')"` : '';
  const bubbleCls = 'message-bubble' + (pid ? '' : ' red-packet-stored-unopenable');
  return `
      <div class="${bubbleCls}"${pid ? ` data-packet-id="${pid}"` : ''}${clickAttr}>
        <div class="red-packet-content">
          <div class="red-packet-icon">
            <i class="fas ${packetIcon}"></i>
          </div>
          <div class="red-packet-info">
            <div class="red-packet-title">${safeGreeting}</div>
            <div class="red-packet-desc">
              <i class="fas ${packetIcon}"></i> ${packetType}
              ${packetBadge}
            </div>
          </div>
        </div>
      </div>
    `;
}

function buildMessageContentHtml(msg, type, ctx) {
  // ctx: { isSent, enableAtMentionHighlight, checkImageUrlValid, imageOnload, burnToValue, fileVariant, fileImageOnload }
  let contentHtml = '';

  // 引用块
  if (msg.quote) {
    contentHtml += buildQuoteHtml(msg.quote);
  }

  if (type === 'text') {
    contentHtml += buildTextHtml(msg, { enableAtMentionHighlight: !!ctx.enableAtMentionHighlight });
  } else if (type === 'image') {
    const imgHtml = buildImageHtml(msg, {
      isSent: ctx.isSent,
      checkImageUrlValid: !!ctx.checkImageUrlValid,
      imageOnload: ctx.imageOnload,
      burnToValue: ctx.burnToValue
    });
    contentHtml += imgHtml;
    if (msg.caption) contentHtml += `<div class="msg-caption">${escapeHtml(msg.caption)}</div>`;
  } else if (type === 'video') {
    contentHtml += buildVideoHtml(msg);
  } else if (type === 'file') {
    contentHtml += buildFileHtml(msg, { fileVariant: ctx.fileVariant, fileImageOnload: ctx.fileImageOnload });
  } else if (type === 'merged_forward') {
    contentHtml += buildMergedForwardHtml(msg);
  } else if (type === 'monopoly_invite') {
    contentHtml += buildMonopolyInviteHtml(msg);
  } else if (type === 'redpacket') {
    contentHtml += buildRedPacketStoredBubbleHtml(msg);
  }

  // vote / system 等：不在这里生成内容，让外层根据 voteId 插入占位符
  return contentHtml;
}

function appendMessageToContainer(msg, $container) {
  const isSent = msg.from === currentUser.id;
  const type = msg.type || 'text';
  const meta = resolveMessageMeta(msg, { scope: 'pm', isSent });

  // 检查消息是否已撤回
  if (msg.isRecalled) {
    const senderLabelHtml = isSent ? '你' : '对方';
    const $message = createRecallMessageElement({
      outerClass: `message ${isSent ? 'sent' : 'received'} recalled`,
      msgId: msg.id,
      avatarHtml: meta.avatarInnerHtml,
      senderLabelHtml,
      chatType: 'pm',
      isSent
    });
    $container.append($message);
    return;
  }

  // 检查消息是否已销毁
  if (msg.isBurned) {
    const $message = createPrivateBurnedMessageElement({
      outerClass: `message ${isSent ? 'sent' : 'received'} recalled`,
      msgId: msg.id,
      avatarHtml: meta.avatarInnerHtml,
      isSent
    });
    $container.append($message);
    return;
  }
  
  const contentHtml = buildMessageContentHtml(msg, type, {
    isSent: isSent,
    enableAtMentionHighlight: false,
    checkImageUrlValid: true,
    imageOnload: 'scrollToBottom()',
    burnToValue: msg.to || '',
    fileVariant: 'pmHall',
    fileImageOnload: 'scrollToBottom()'
  });

  // 投票消息不放在气泡里，单独渲染
  const isVoteMsg = type === 'vote';

  // 判断是否需要取消气泡（图片、视频、文件、投票、聊天记录）
  const needNoBubble = isNoBubbleType(type);

  // 顶级用户特效
  const isGod = meta.isGod;
  const msgFrame = meta.godFrame;

  // 把所有类型的可视内容都放入 message-bubble 中（包括投票卡片占位）
  const bubbleContent = contentHtml;

  const voteIdPm = getVoteIdFromMessage(msg);
  const votePlaceholder = isVoteMsg
    ? (voteIdPm
        ? getVotePlaceholderHtml(voteIdPm)
        : '<div class="vote-preview-card vote-load-err">投票无法显示（缺少投票ID）</div>')
    : '';

  // 对于合并转发消息，在消息元素上存储原始内容（使用 encodeURIComponent 避免引号冲突）
  const rawContentAttr = getMergedForwardRawContentAttr(type, msg.content);

  // 构建消息内容 HTML：无气泡消息直接显示内容，有气泡消息包裹在 bubble 中
  // vote 使用内联完整投票界面，异步加载
  const bubbleHtml = wrapMessageBubbleHtml({
    needNoBubble,
    bubbleContent,
    isVoteMsg,
    votePlaceholder,
    isGod,
    isSent,
    msgBubble: msg.bubble
  });

  const timeHtml = `${formatTime(new Date(msg.timestamp))}${isSent ? `<span class="read-status">${msg.read ? '已读' : '未读'}</span>` : ''}`;
  const avatarInnerHtml = meta.avatarInnerHtml;
  
  // 对于投票消息，显示发送者名字（如果是别人发的）
  let senderNameHtml = '';
  if (isVoteMsg && !isSent && msg.fromUser) {
    const senderName = msg.fromUser.nickname || msg.fromUser.username;
    senderNameHtml = `<div class="message-sender${isGod ? ' god-sender' : ''}">${escapeHtml(senderName)}</div>`;
  }
  
  // 检查是否被 @
  const isMentioned = msg.mentions && msg.mentions.includes(currentUser.id);

  const rpStoredPm = type === 'redpacket' ? resolveRedPacketViewFromStoredMessage(msg) : null;
  const dataPacketIdPm = rpStoredPm && isLikelyRedPacketUuid(rpStoredPm.packetId) ? rpStoredPm.packetId : '';
  
  const $message = createMessageShellElement({
    chatType: 'pm',
    msg,
    dataMsgType: type,
    isSent,
    isGod,
    isVoteMsg,
    rawContentAttr,
    avatarFrame: msgFrame,
    avatarTitleAttr: ' title="点击查看头像"',
    avatarInnerHtml,
    senderNameHtml,
    bubbleHtml,
    timeHtml,
    isMentioned,
    dataPacketId: dataPacketIdPm
  });

  $container.append($message);

  if (type === 'vote' && voteIdPm) {
    loadVoteCard(voteIdPm, $message.find('.vote-preview-card-placeholder'));
  }

  // 阅后即焚：追加火焰标签 & 按需启动倒计时
  applyBurnAfterReadUI($message, msg, isSent);
}

// 获取默认头像
function getDefaultAvatar(userId) {
  // 使用 UI Avatars 服务生成默认头像 - 提高分辨率到256避免模糊
  return `https://ui-avatars.com/api/?name=${userId}&background=667eea&color=fff&size=256`;
}

// 免打扰状态读取
function isFriendMuted(friendId) {
  if (!currentUser || !friendId) return false;
  return localStorage.getItem(`muted_friend_${currentUser.id}_${friendId}`) === '1';
}
function isGroupChatMuted(groupId) {
  if (!currentUser || !groupId) return false;
  return localStorage.getItem(`muted_group_${currentUser.id}_${groupId}`) === '1';
}

function handleNewMessage(message, isOffline = false) {
  const fromId = message.from === currentUser.id ? message.to : message.from;
  const friendMuted = isFriendMuted(fromId);

  // 如果是自己发出的消息，不当作“新消息”提示或增加未读数。
  if (message.from === currentUser.id) {
    // 若正在和接收方聊天，则在聊天窗口追加（已发送消息）并滚动。
    if (currentFriend && currentFriend.id === message.to) {
      appendMessageToContainer(message, $('#messages-container'));
      smartScrollToBottom('private');
      if (!isOffline && message.type === 'text' && message.magicEffect) {
        runChatMagicEffectByType(message.magicEffect, { preview: false });
      }
    }
    // 更新好友列表的 lastMessage（不增加未读、也不播放通知）
    const fSent = friends.find(f => f.id === message.to);
    if (fSent) { fSent.lastMessage = message; renderFriendList(friends); }
    return;
  }

  // 如果是当前聊天对象的消息，显示在聊天区域
  if (currentFriend && 
      (message.from === currentFriend.id || message.to === currentFriend.id)) {
    const $container = $('#messages-container');
    
    // 检查是否显示日期分隔
    const lastMessage = $container.find('.message[data-timestamp]').last();
    if (lastMessage.length) {
      const lastTime = parseInt(lastMessage.attr('data-timestamp'));
      const newTime = message.timestamp;
      if (isDifferentDay(lastTime, newTime)) {
        $container.append(`<div class="system-message" data-timestamp="${newTime}"><span>${formatDate(new Date(newTime))}</span></div>`);
      }
    } else if ($container.find('.message').length === 0) {
      // 消息区为空时也不插入（历史消息已有日期分隔）
    }
    
    appendMessageToContainer(message, $container);
    smartScrollToBottom('private');
    if (!isOffline && message.type === 'text' && message.magicEffect) {
      runChatMagicEffectByType(message.magicEffect, { preview: false });
    }
    
    // 标记已读
    if (message.to === currentUser.id) {
      socket.emit('message_read', {
        messageId: message.id,
        from: message.from,
        to: currentUser.id
      });
      // 阅后即焚：文字消息立即上报触发倒计时；图片消息等用户点击查看后再上报
      if (message.burnAfterRead && !message.isBurned && message.type !== 'image') {
        socket.emit('burn_read', {
          from: currentUser.id,
          to: message.from,
          messageId: message.id
        });
      }
    }

    // 即使在聊天界面，免打扰时也不播声音不弹Toast
    if (!friendMuted && message.from !== currentUser.id && !isOffline) {
      playMessageSound();
    }

  } else {
    // 增加未读消息数
    if (!unreadMessages[fromId]) {
      unreadMessages[fromId] = 0;
    }
    unreadMessages[fromId]++;
    
    // 将消息存入缓存，以便稍后显示
    if (!pendingMessages[fromId]) {
      pendingMessages[fromId] = [];
    }
    pendingMessages[fromId].push(message);

    // 更新好友最后一条消息
    const f = friends.find(f => f.id === fromId);
    if (f) f.lastMessage = message;
    
    renderFriendList(friends);

    // 好友免打扰：静默不提示
    if (friendMuted) return;
    
    // 播放提示音
    playMessageSound();
    
    // 显示通知
    const friend = friends.find(f => f.id === fromId);
    if (friend && !isOffline) {
      const name = friend.nickname || friend.username;
      // 阅后即焚消息不泄露内容
      const isBurn = message.burnAfterRead && !message.isBurned;
      const preview = isBurn ? '[阅后即焚消息]' : (message.type === 'file' ? '[文件]' : (message.content || '').substring(0, 40));
      showToast(`新消息来自: ${name}`, 'info');
      sendDesktopNotification(name, preview, friend.avatar);
    }
  }
}

function sendMessage() {
  if (!currentFriend) return;
  const content = $('#message-input').val().trim();
  if (!content) return;

  const payload = { from: currentUser.id, to: currentFriend.id, content, type: 'text' };
  if (window._currentQuote && window._currentQuote.target === 'pm') {
    payload.quote = window._currentQuote.data;
  }
  // 阅后即焚：仅当目标为文字时，文本发送才附加字段
  if (pendingBurnSeconds && pendingBurnTarget === 'text') {
    payload.burnAfterRead = true;
    payload.burnSeconds = pendingBurnSeconds;
  }
  // 附加装备的气泡样式
  if (userEquippedEffects.bubble) {
    payload.bubble = userEquippedEffects.bubble;
  }
  socket.emit('send_message', payload);

  $('#message-input').val('');
  autoResizeChatTextarea($('#message-input')[0]);
  $('#typing-status').text('');
  isTyping = false;
  clearQuote('pm');
  // 发完后若为文字阅后即焚则重置状态
  if (pendingBurnTarget === 'text') clearPendingBurn();
  // 清除草稿
  delete messageDrafts[`pm_${currentFriend.id}`];
  scheduleScrollToBottomAfterSend(() => scrollToBottomOf('#messages-container'));
  keepInputFocus('#message-input');
  closeToolbarMore();
}

/** 删除/隐藏消息后，按服务端可见记录刷新用户大厅侧栏最后一条预览 */
function refreshHallLastMessagePreview() {
  if (!currentUser) return;
  MessageApi.fetchHallMessages(currentUser.id, {
    success: function (res) {
      if (!res.success || !res.messages || res.messages.length === 0) {
        $('#group-chat-status').text('微聊用户聚集地');
        return;
      }
      const last = res.messages[res.messages.length - 1];
      $('#group-chat-status').text(formatChatLastPreview(last, 'hall'));
    },
    error: function () {
      $('#group-chat-status').text('微聊用户聚集地');
    }
  });
}

// 删除消息（skipConfirm为true时跳过确认对话框，用于批量删除）
// skipPreviewRefresh：批量删除时传 true，全部完成后由调用方统一 loadFriends
function deleteMessage(messageId, skipConfirm = false, skipPreviewRefresh = false) {
  const doDelete = function () {
    return MessageApi.deletePrivateMessage(
      currentUser.id,
      currentFriend ? currentFriend.id : null,
      messageId,
      {
        success: function (response) {
          if (response.success) {
            $(`[data-message-id="${messageId}"]`).fadeOut(function () {
              $(this).remove();
            });
            if (!skipPreviewRefresh && currentFriend) {
              loadFriends();
            }
          }
        }
      }
    );
  };

  if (skipConfirm) {
    return doDelete();
  }
  showConfirmDialog('确定删除这条消息吗？\n（仅对自己隐藏）', doDelete);
  return undefined;
}

// 撤回消息
function recallMessage(messageId) {
  showConfirmDialog('确定要撤回这条消息吗？', function() {
    socket.emit('recall_message', {
      messageId: messageId,
      from: currentUser.id,
      to: currentFriend.id
    });
  });
}

// ==================== 文件上传 ====================
function uploadFile(file) {
  const formData = new FormData();
  formData.append('file', file);
  
  UploadApi.file(formData, {
    success: function(response) {
      if (response.success) {
        const isImage = file.type && file.type.startsWith('image/');
        const payload = {
          from: currentUser.id,
          to: currentFriend.id,
          content: response.fileUrl,
          type: isImage ? 'image' : 'file',
          fileName: response.fileName,
          fileSize: response.fileSize
        };
        if (pendingBurnSeconds && pendingBurnTarget === 'image') {
          payload.burnAfterRead = true;
          payload.burnSeconds = pendingBurnSeconds;
          // 清理发送前的阅后即焚状态（仅图片目标）
          clearPendingBurn();
        }
        socket.emit('send_message', payload);
      }
    }
  });
}

function downloadFile(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

// ==================== 工具函数 ====================
function showToast(message, type = 'info', duration = 3000) {
  const iconMap = {
    success: 'fas fa-check',
    error:   'fas fa-times',
    warning: 'fas fa-exclamation',
    info:    'fas fa-info',
  };
  const icon = iconMap[type] || iconMap.info;
  const $toast = $(`
    <div class="toast ${type}">
      <span class="toast-icon"><i class="${icon}"></i></span>
      <span class="toast-text">${message}</span>
    </div>
  `);
  $('body').append($toast);
  setTimeout(function() {
    $toast.addClass('fade-out');
    setTimeout(() => $toast.remove(), 300);
  }, duration);
}

function scrollToBottom() {
  const $container = $('#messages-container');
  $container.scrollTop($container[0].scrollHeight);
}

function scrollToBottomOf(selector) {
  const $c = $(selector);
  if ($c.length) $c.scrollTop($c[0].scrollHeight);
}

/** 历史消息批量渲染后滚到底：立即 + 一帧 + 单次延时兜底，避免连续多段滚动叠加抖动 */
function scheduleScrollToBottomAfterBatchRender(scrollFn) {
  if (typeof scrollFn !== 'function') return;
  scrollFn();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(scrollFn);
  }
  setTimeout(scrollFn, 360);
}

/** 自己刚发一条消息后的滚底：两帧内连滚两次即可，不必多套 setTimeout */
function scheduleScrollToBottomAfterSend(scrollFn) {
  if (typeof scrollFn !== 'function') return;
  scrollFn();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(function () {
      scrollFn();
      requestAnimationFrame(scrollFn);
    });
  }
}

function playMessageSound() {
  const sound = document.getElementById('message-sound');
  if (sound) {
    sound.play().catch(function() {});
  }
}

// ==================== 群聊功能 ====================
function loadAllUsers() {
  UsersApi.list({
    success: function(response) {
      if (response.success) {
        allUsers = response.users;
        updateGroupOnlineCount();
      }
    }
  });
}

function updateGroupOnlineCount() {
  const onlineUsers = allUsers.filter(u => u.online);
  groupOnlineCount = onlineUsers.length;
  
  $('#group-online-count').text(groupOnlineCount);
  $('#group-member-count').text(`${groupOnlineCount}/${allUsers.length}人在线`);
  $('#group-members-count').text(allUsers.length);
  $('#group-online-count-modal').text(groupOnlineCount);
}

function enterGroupChat() {
  // 保存当前草稿
  saveCurrentDraft();
  
  closeSidebarDrawer();
  isInGroupChat = true;
  currentFriend = null;
  currentGroup = null;
  currentChatType = 'hall';
  
  // 退出多选模式
  if (isMultiSelectMode) exitMultiSelectMode();
  
  // 清除阅后即焚状态
  clearPendingBurn();
  
  // 清除未读消息
  groupUnreadCount = 0;
  updateGroupUnreadBadge();
  
  // 更新UI
  $('.friend-item').removeClass('active');
  $('#group-chat-entry').addClass('active');
  
  // 显示群聊界面，隐藏其他所有聊天容器
  $('#welcome-screen').addClass('hidden');
  $('#chat-container').addClass('hidden');
  $('#custom-group-chat-container').addClass('hidden');
  $('#group-chat-container').removeClass('hidden');

  // ★ 恢复草稿和引用条
  restoreDraft('hall', '#group-message-input');
  clearQuote('hall');

  // 滚底交给 loadGroupMessages → renderGroupMessages，避免当前容器高度未就绪时先滚一次再加载造成抖动

  // 重新应用主题背景（所有用户都可以有主题，不再限制顶级用户）
  // 优先使用商城系统的主题，明确卸下时(null)不再回退到旧数据
  let themeBg = '';
  if (userEquippedEffects.theme !== undefined) {
    themeBg = userEquippedEffects.theme || '';
  } else {
    themeBg = localStorage.getItem(`god_bg_${currentUser.id}`) || '';
  }
  if (themeBg) applyGodBackground(themeBg);
  
  // 恢复挂起的@提醒条
  if (pendingAtAlerts['hall'].length > 0) {
    const first = pendingAtAlerts['hall'][0];
    const cnt = pendingAtAlerts['hall'].length;
    const extra = cnt > 1 ? `（还有 ${cnt - 1} 条）` : '';
    $('#hall-at-alert-text').text(`${first.senderName} @了你 ${extra}`);
    $('#hall-at-alert').removeClass('hidden');
    $('#hall-at-pill-count').text(cnt);
    // 已进入大厅，侧边栏@角标摘掉（提醒条已展示）
    $('#group-at-badge').addClass('hidden');
  }

  // 如果有缓存的群聊消息，重新加载
  if (pendingMessages['group'] && pendingMessages['group'].length > 0) {
    loadGroupMessages();
    delete pendingMessages['group'];
  } else {
    // 即使没有缓存消息，也要加载历史红包
    loadGroupMessages();
  }

  $('#menu-hall-mute').toggleClass('muted', isGroupMuted);
  $('#menu-hall-mute .settings-menu-text').text(isGroupMuted ? '取消免打扰' : '消息免打扰');

  // 顶级用户入场
  triggerGodGroupEntrance(null, 'hall');
}

function loadGroupMessages() {
  MessageApi.fetchHallMessages(currentUser.id, {
    success: function(response) {
      if (response.success) {
        renderGroupMessages(response.messages);
        
        // 加载大厅历史红包
        if (typeof loadChatRedPackets === 'function') {
          loadChatRedPackets('hall', 'hall', null);
        }
      }
    }
  });
}

function renderGroupMessages(messages) {
  const $container = $('#group-messages-container');
  $container.empty();
  
  // 合并缓存的群聊消息
  if (pendingMessages['group'] && pendingMessages['group'].length > 0) {
    const existingIds = new Set(messages.map(m => m.id));
    const newMessages = pendingMessages['group'].filter(m => !existingIds.has(m.id));
    if (newMessages.length > 0) {
      messages = messages.concat(newMessages);
      messages.sort((a, b) => a.timestamp - b.timestamp);
    }
    delete pendingMessages['group'];
  }
  
  if (messages.length === 0) {
    $container.html('<div class="no-messages">暂无消息，开始聊天吧！</div>');
    return;
  }
  
  let lastDate = null;
  
  messages.forEach(function(msg) {
    // 系统消息
    if (msg.type === 'system') {
      const time = msg.timestamp ? formatTime(new Date(msg.timestamp)) : '';
      $container.append(`<div class="system-message" data-system-id="${msg.id}" data-timestamp="${msg.timestamp || 0}"><span>${msg.content}</span>${time ? `<div class="system-message-time">${time}</div>` : ''}</div>`);
      return;
    }
    
    const date = new Date(msg.timestamp);
    const dateStr = formatDate(date);
    
    // 显示日期分隔
    lastDate = appendDateSeparatorIfNeeded($container, dateStr, lastDate);
    
    appendGroupMessageToContainer(msg, $container, true);
  });
  
  scheduleScrollToBottomAfterBatchRender(scrollGroupToBottom);

  // 检查并自动清除可视区域内的@提醒
  setTimeout(() => autoClearVisibleAtAlerts('hall'), 200);
}

function appendGroupMessageToContainer(msg, $container, suppressChatMagic) {
  const isSent = msg.from === currentUser.id;
  const type = msg.type || 'text';

  // 处理撤回消息
  if (msg.isRecalled || type === 'recalled') {
    const senderN = isSent ? '你' : (msg.fromUser ? (msg.fromUser.nickname || msg.fromUser.username) : '未知用户');
    const aUrl = isSent
      ? (currentUser.avatar || getDefaultAvatar(currentUser.id))
      : (msg.fromUser && msg.fromUser.avatar ? msg.fromUser.avatar : getDefaultAvatar(msg.from));
    const avatarHtml = `<img src="${aUrl}" alt="avatar" onerror="this.src='${getDefaultAvatar(msg.from)}'">`;
    $container.append(createRecallMessageElement({
      outerClass: `message ${isSent ? 'sent' : 'received'} group-message recalled`,
      msgId: msg.id,
      avatarHtml,
      senderLabelHtml: escapeHtml(senderN),
      chatType: 'hall',
      isSent
    }));
    return;
  }
  
  const meta = resolveMessageMeta(msg, { scope: 'hall', isSent });
  const senderName = meta.senderName;
  
  // 检测机器人消息
  const isBotMessage = msg.isBotMessage || (msg.fromUser && msg.fromUser.isBot);
  
  const contentHtml = buildMessageContentHtml(msg, type, {
    isSent: isSent,
    enableAtMentionHighlight: true,
    checkImageUrlValid: false,
    imageOnload: 'scrollGroupToBottom()',
    burnToValue: '',
    fileVariant: 'pmHall',
    fileImageOnload: 'scrollGroupToBottom()'
  });

  // 投票消息标记
  const isVoteMsg = type === 'vote';

  // 判断是否需要取消气泡（图片、视频、文件、投票、聊天记录）
  const needNoBubble = isNoBubbleType(type);

  if (!suppressChatMagic && !isSent && type === 'text' && msg.content) {
    const myName = currentUser.nickname || currentUser.username;
    if (msg.content.includes(`@${myName}`) || msg.content.includes('@全体成员')) {
      playMessageSound();
      showAtAlert('hall', msg.id, senderName);
    }
  }

  // 最高勋章特效
  const isGod = meta.isGod;
  const godFrame = meta.godFrame;

  // 最高勋章特效与头像框，不影响撤回逻辑

  const voteIdHall = getVoteIdFromMessage(msg);
  const votePlaceholderHall = isVoteMsg
    ? (voteIdHall
        ? getVotePlaceholderHtml(voteIdHall)
        : '<div class="vote-preview-card vote-load-err">投票无法显示（缺少投票ID）</div>')
    : '';

  // 对于合并转发消息，在消息元素上存储原始内容（使用 encodeURIComponent 避免引号冲突）
  const rawContentAttrHall = getMergedForwardRawContentAttr(type, msg.content);

  // 构建消息内容 HTML：无气泡消息直接显示内容，有气泡消息包裹在 bubble 中
  const bubbleHtmlHall = wrapMessageBubbleHtml({
    needNoBubble,
    bubbleContent: contentHtml,
    isVoteMsg,
    votePlaceholder: votePlaceholderHall,
    isGod,
    isSent,
    msgBubble: msg.bubble
  });

  const timeHtml = formatTime(new Date(msg.timestamp));
  const senderNameHtml = !isSent ? `<div class="message-sender${isGod ? ' god-sender' : ''}${isBotMessage ? ' bot-sender' : ''}">${senderName}${isBotMessage ? ' <span class="bot-badge">AI</span>' : ''}</div>` : '';
  const avatarInnerHtml = meta.avatarInnerHtml;
  // 检查是否被 @
  const isMentionedHall = msg.mentions && msg.mentions.includes(currentUser.id);

  const rpStoredHall = type === 'redpacket' ? resolveRedPacketViewFromStoredMessage(msg) : null;
  const dataPacketIdHall = rpStoredHall && isLikelyRedPacketUuid(rpStoredHall.packetId) ? rpStoredHall.packetId : '';
  
  const $message = createMessageShellElement({
    chatType: 'hall',
    msg,
    dataMsgType: type,
    isSent,
    isGod,
    isVoteMsg,
    isBot: isBotMessage,
    rawContentAttr: rawContentAttrHall,
    avatarFrame: godFrame,
    avatarTitleAttr: isBotMessage ? '' : ' title="点击查看头像"',
    avatarInnerHtml,
    senderNameHtml,
    bubbleHtml: bubbleHtmlHall,
    timeHtml,
    isMentioned: isMentionedHall,
    dataPacketId: dataPacketIdHall
  });

  $container.append($message);

  if (type === 'vote' && voteIdHall) {
    loadVoteCard(voteIdHall, $message.find('.vote-preview-card-placeholder'));
  }

  // 检查并清除标记为 autoClear 的@提醒
  if (!suppressChatMagic && !isSent && type === 'text' && msg.content) {
    const myName = currentUser.nickname || currentUser.username;
    if (msg.content.includes(`@${myName}`) || msg.content.includes('@全体成员')) {
      // 检查是否有标记为 autoClear 的提醒
      const alertIndex = pendingAtAlerts['hall'].findIndex(a => a.messageId === msg.id && a.autoClear);
      if (alertIndex !== -1) {
        // 消息在可视区域内，直接高亮并清除提醒
        const $bubble = $message.find('.message-bubble');
        if ($bubble.length) {
          $bubble.addClass('at-highlight');
          setTimeout(() => $bubble.removeClass('at-highlight'), 3000);
        }
        pendingAtAlerts['hall'].splice(alertIndex, 1);
      }
    }
  }

  if (!suppressChatMagic && msg.magicEffect && msg.type === 'text') {
    runChatMagicEffectByType(msg.magicEffect, { preview: false });
  }
}

function handleGroupMessage(message, isOffline) {
  // 更新大厅最后一条消息预览（始终执行）
  if (message.type !== 'system' && message.from !== 'system') {
    $('#group-chat-status').text(formatChatLastPreview(message, 'hall'));
  }

  // 系统消息直接显示在群聊中
  if (message.type === 'system') {
    const $container = $('#group-messages-container');
    const existingMsg = $container.find(`[data-system-id="${message.id}"]`);
    if (existingMsg.length === 0) {
      $container.append(`<div class="system-message" data-system-id="${message.id}" data-timestamp="${message.timestamp || 0}"><span>${message.content}</span></div>`);
      smartScrollToBottom('hall');
    }
    if (!pendingMessages['group']) pendingMessages['group'] = [];
    pendingMessages['group'].push(message);
    return;
  }
  
  // 如果是自己发送的消息，且已经在界面上显示过了，跳过
  if (message.from === currentUser.id) {
    const $container = $('#group-messages-container');
    const existingMsg = $container.find(`[data-message-id="${message.id}"]`);
    if (existingMsg.length > 0) return;
  }
  
  // 在群聊界面显示消息
  if (isInGroupChat) {
    const $container = $('#group-messages-container');
    const existingMsg = $container.find(`[data-message-id="${message.id}"]`);
    if (existingMsg.length > 0) return;
    
    const lastMsg = $container.find('.message[data-timestamp]').last();
    if (lastMsg.length) {
      const lastTime = parseInt(lastMsg.attr('data-timestamp'));
      if (isDifferentDay(lastTime, message.timestamp)) {
        $container.append(`<div class="system-message" data-timestamp="${message.timestamp}"><span>${formatDate(new Date(message.timestamp))}</span></div>`);
      }
    }
    
    appendGroupMessageToContainer(message, $container, !!isOffline);
    smartScrollToBottom('hall');

    // 在大厅内：被@不受免打扰影响，普通消息受免打扰控制
    if (message.from !== currentUser.id) {
      const isAtMe = message.type === 'text' && message.content &&
        (message.content.includes(`@${currentUser.nickname || currentUser.username}`) || message.content.includes('@全体成员'));
      if (isAtMe || !isGroupMuted) {
        playMessageSound();
      }
    }
  } else {
    // 不在群聊界面，缓存消息并增加未读计数
    if (!pendingMessages['group']) pendingMessages['group'] = [];
    pendingMessages['group'].push(message);

    // 被@：无论是否免打扰都要提醒
    if (message.type === 'text' && message.content && message.from !== currentUser.id) {
      const myName = currentUser.nickname || currentUser.username;
      if (message.content.includes(`@${myName}`) || message.content.includes('@全体成员')) {
        showToast(`用户大厅有人@了你`, 'info');
        playMessageSound();
        const senderName2 = message.fromUser ? (message.fromUser.nickname || message.fromUser.username) : '有人';
        // 用showAtAlert统一处理（更新提醒条 + 侧边栏@角标）
        showAtAlert('hall', message.id, senderName2);
        // @消息也计入未读，让小红数字正常显示
        if (!isGroupMuted) {
          groupUnreadCount++;
          updateGroupUnreadBadge();
        }
        return;
      }
    }

    if (!isGroupMuted && message.from !== currentUser.id) {
      groupUnreadCount++;
      updateGroupUnreadBadge();
      
      // 离线消息不单独显示Toast（统一在offline_group_messages中显示）
      if (!isOffline) {
        const senderName = message.fromUser ? (message.fromUser.nickname || message.fromUser.username) : '群聊消息';
        const content = message.type === 'file' ? '[文件]' : (message.content || '');
        showToast(`${senderName}: ${content.substring(0, 20)}${content.length > 20 ? '...' : ''}`, 'info');
        playMessageSound();
        sendDesktopNotification('用户大厅', `${senderName}: ${content.substring(0, 40)}`, message.fromUser && message.fromUser.avatar);
      }
    }
  }
}

function updateGroupUnreadBadge() {
  const $badge = $('#group-unread-count');
  if (groupUnreadCount > 0) {
    $badge.text(groupUnreadCount > 99 ? '99+' : groupUnreadCount).removeClass('hidden');
  } else {
    $badge.addClass('hidden');
  }
}

// 更新好友未读徽章
function updateUnreadBadge(friendId) {
  const unreadCount = unreadMessages[friendId] || 0;
  const $item = $(`.friend-item[data-friend-id="${friendId}"]`);
  if ($item.length) {
    const $badge = $item.find('.unread-badge');
    if (unreadCount > 0) {
      if ($badge.length) {
        $badge.text(unreadCount > 99 ? '99+' : unreadCount);
      } else {
        $item.find('.friend-info').append(`<span class="unread-badge">${unreadCount > 99 ? '99+' : unreadCount}</span>`);
      }
    } else {
      $badge.remove();
    }
  } else {
    // 如果好友项不存在，重新渲染好友列表
    renderFriendList(friends);
  }
}

// 更新群列表中指定群的未读徽章
function updateGroupUnreadBadgeInList(groupId) {
  const unreadCount = unreadMessages[groupId] || 0;
  const $item = $(`.friend-item[data-group-id="${groupId}"]`);
  if ($item.length) {
    const $badgeWrap = $item.find('.group-badge-wrap');
    const hasAt = $badgeWrap.find('.at-badge').length > 0;
    if (unreadCount > 0) {
      // 如果有未读消息，显示未读徽章
      let $unreadBadge = $badgeWrap.find('.unread-badge');
      if ($unreadBadge.length) {
        $unreadBadge.text(unreadCount > 99 ? '99+' : unreadCount);
      } else {
        $badgeWrap.append(`<span class="unread-badge">${unreadCount > 99 ? '99+' : unreadCount}</span>`);
      }
      // 移除成员数徽章
      $badgeWrap.find('.group-member-badge').remove();
    }
  } else {
    // 如果群列表项不存在，重新渲染群列表
    renderGroupList();
  }
}

function sendGroupMessage() {
  if (!isInGroupChat) return;
  const content = $('#group-message-input').val().trim();
  if (!content) return;
  const payload = { from: currentUser.id, content, type: 'text' };
  if (window._currentQuote && window._currentQuote.target === 'hall') {
    payload.quote = window._currentQuote.data;
  }
  // 附加装备的气泡样式
  if (userEquippedEffects.bubble) {
    payload.bubble = userEquippedEffects.bubble;
  }
  socket.emit('send_group_message', payload);
  $('#group-message-input').val('');
  autoResizeChatTextarea($('#group-message-input')[0]);
  clearQuote('hall');
  // 清除草稿
  delete messageDrafts['hall'];
  scheduleScrollToBottomAfterSend(() => scrollToBottomOf('#group-messages-container'));
  keepInputFocus('#group-message-input');
  closeToolbarMore();
}

function uploadGroupFile(file) {
  const formData = new FormData();
  formData.append('file', file);
  
  UploadApi.file(formData, {
    success: function(response) {
      if (response.success) {
        const isImage = file.type.startsWith('image/');
        const payload = {
          from: currentUser.id,
          content: response.fileUrl,
          type: isImage ? 'image' : 'file',
          fileName: response.fileName,
          fileSize: response.fileSize
        };
        socket.emit('send_group_message', payload);
      }
    }
  });
}

function scrollGroupToBottom() {
  const $container = $('#group-messages-container');
  $container.scrollTop($container[0].scrollHeight);
}

function renderGroupEmojiList(category) {
  const $list = $('#group-emoji-list');
  $list.empty();
  
  const emojis = emojiData[category] || emojiData.smileys;
  
  emojis.forEach(function(emoji) {
    const $btn = $(`<button class="emoji-item">${emoji}</button>`);
    $list.append($btn);
  });
}

function showGroupMembers() {
  const $list = $('#group-members-list');
  $list.empty();
  
  // 获取当前好友ID列表
  const friendIds = friends.map(f => f.id);
  
  allUsers.forEach(function(user) {
    const isOnline = user.online;
    const isMe = user.id === currentUser.id;
    const isFriend = friendIds.includes(user.id);
    const userIsGod = (user.likeCount || 0) >= 90;
    const userFrame = user.godFrame || '';

    // 操作按钮
    let actionBtn = '';
    if (!isMe) {
      if (isFriend) {
        actionBtn = `<button class="btn-added" disabled>已是好友</button>`;
      } else {
        actionBtn = `<button class="btn-add-friend" data-user-id="${user.id}">添加好友</button>`;
      }
    }

    // 头像
    const avatarHtml = user.avatar
      ? `<img src="${user.avatar}" alt="avatar">`
      : `<i class="fas fa-user-circle"></i>`;

    // 昵称：顶级彩虹
    const displayName = escapeHtml(user.nickname || user.username);
    const nameHtml = userIsGod
      ? `<span class="god-nickname-inline">${displayName}</span>`
      : displayName;

    // 「我」标签
    const meTag = isMe ? ` <span class="group-me-tag">我</span>` : '';

    const $item = $(`
      <li class="group-member-item" data-user-id="${user.id}">
        <div class="avatar group-info-avatar-item${userFrame ? ` avatar-frame-${userFrame}` : ''}">
          ${avatarHtml}
        </div>
        <div class="member-info" style="flex:1;min-width:0">
          <div class="group-member-name">${nameHtml}${meTag}</div>
          <div class="group-member-status ${isOnline ? 'online' : 'offline'}">${isOnline ? '在线' : '离线'}</div>
        </div>
        ${actionBtn ? `<div class="member-actions">${actionBtn}</div>` : ''}
      </li>
    `);
    
    // 绑定添加好友按钮事件
    if (!isMe && !isFriend) {
      $item.find('.btn-add-friend').click(function(e) {
        e.stopPropagation();
        $('#group-members-modal').addClass('hidden');
        openFriendRequestModal(user);
      });
    }
    
    $list.append($item);
  });
  
  $('#group-members-modal').removeClass('hidden');
}

// ==================== 好友申请功能 ====================
function loadFriendRequests() {
  FriendApi.listRequests(currentUser.id, {
    success: function(response) {
      if (response.success) {
        friendRequests = response.requests;
        renderFriendRequests();
      }
    }
  });
}

function renderFriendRequests() {
  const $list = $('#friend-requests-list');
  const $section = $('#friend-requests-section');
  const $count = $('#request-count');
  
  $list.empty();
  
  if (friendRequests.length === 0) {
    $section.addClass('hidden');
    return;
  }
  
  $section.removeClass('hidden');
  $count.text(friendRequests.length);
  
  friendRequests.forEach(function(request) {
    const u = request.fromUser;
    const isGod = (u.likeCount || 0) >= 90;
    const godFrame = u.godFrame || '';
    const avatarHtml = u.avatar
      ? `<img src="${u.avatar}" alt="">`
      : `<i class="fas fa-user-circle"></i>`;
    const nameHtml = isGod
      ? `<span class="god-nickname-inline">${escapeHtml(u.nickname || u.username)}</span>`
      : escapeHtml(u.nickname || u.username);

    const $item = $(`
      <li class="friend-request-item" data-request-id="${request.id}">
        <div class="friend-req-avatar avatar${godFrame ? ` avatar-frame-${godFrame}` : ''}">
          ${avatarHtml}
        </div>
        <div class="friend-request-info">
          <div class="friend-request-name">${nameHtml}</div>
          <div class="friend-request-msg">${escapeHtml(request.message || '请求添加你为好友')}</div>
        </div>
        <div class="friend-request-btns">
          <button class="accept-btn" data-request-id="${request.id}"><i class="fas fa-check"></i></button>
          <button class="reject-btn" data-request-id="${request.id}"><i class="fas fa-times"></i></button>
        </div>
      </li>
    `);
    
    $item.find('.accept-btn').click(function(e) {
      e.stopPropagation();
      handleFriendRequest(request.id, 'accept');
    });
    
    $item.find('.reject-btn').click(function(e) {
      e.stopPropagation();
      handleFriendRequest(request.id, 'reject');
    });
    
    $list.append($item);
  });
}

function handleFriendRequest(requestId, action) {
  FriendApi.handleRequest(
    {
      userId: currentUser.id,
      requestId: requestId,
      action: action
    },
    {
      success: function(response) {
        if (response.success) {
          // 从列表中移除
          friendRequests = friendRequests.filter(r => r.id !== requestId);
          renderFriendRequests();
          
          if (action === 'accept') {
            loadFriends();
            showToast('已同意好友申请', 'success');
          } else {
            showToast('已拒绝好友申请', 'info');
          }
        } else {
          showToast(response.message, 'error');
        }
      }
    }
  );
}

function openFriendRequestModal(user) {
  pendingRequestTarget = user;
  const isGod = (user.likeCount || 0) >= 90;
  const godFrame = user.godFrame || '';
  const isBot = user.isBot;
  const avatarHtml = user.avatar
    ? `<img src="${user.avatar}" alt="avatar">`
    : `<i class="fas fa-user-circle"></i>`;
  const nameHtml = isGod
    ? `<span class="god-nickname-inline">${escapeHtml(user.nickname || user.username)}</span>`
    : `<span>${escapeHtml(user.nickname || user.username)}</span>`;

  $('#request-target-info').html(`
    <div class="req-target-avatar avatar${godFrame ? ` avatar-frame-${godFrame}` : ''}">
      ${avatarHtml}
    </div>
    <div class="req-target-meta">
      <div class="req-target-name">${nameHtml}</div>
      <div class="req-target-username">@${escapeHtml(user.username)}</div>
    </div>
  `);
  
  // 根据是否是机器人修改弹窗内容
  if (isBot) {
    $('#friend-request-modal .modal-header h3').text('添加机器人');
    $('#request-message-input').attr('placeholder', '输入问候语（可选）...');
    $('#send-request-btn').text('添加好友');
  } else {
    $('#friend-request-modal .modal-header h3').text('发送好友申请');
    $('#request-message-input').attr('placeholder', '输入验证消息（可选）...');
    $('#send-request-btn').text('发送申请');
  }
  
  $('#request-message-input').val('');
  $('#request-char-count').text('0');
  $('#friend-request-modal').removeClass('hidden');
}

function sendFriendRequest() {
  if (!pendingRequestTarget) return;
  
  const message = $('#request-message-input').val().trim();
  const isBot = pendingRequestTarget.isBot;
  
  FriendApi.sendRequest(
    {
      userId: currentUser.id,
      friendId: pendingRequestTarget.id,
      message: message
    },
    {
      success: function(response) {
        if (response.success) {
          if (isBot) {
            showToast('已添加机器人为好友', 'success');
          } else {
            showToast('好友申请已发送', 'success');
          }
          $('#friend-request-modal').addClass('hidden');
          pendingRequestTarget = null;
        } else {
          showToast(response.message, 'error');
        }
      }
    }
  );
}

// ==================== 表情功能 ====================
function renderEmojiList(category) {
  const $list = $('#emoji-list');
  $list.empty();
  
  const emojis = emojiData[category] || emojiData.smileys;
  
  emojis.forEach(function(emoji) {
    const $btn = $(`<button class="emoji-item">${emoji}</button>`);
    $list.append($btn);
  });
}

// ==================== 头像上传功能 ====================
function resetAvatarUpload() {
  // 销毁Cropper.js实例
  if (avatarCropper) {
    avatarCropper.destroy();
    avatarCropper = null;
  }

  $('#avatar-upload-area').removeClass('hidden');
  $('#avatar-crop-area').addClass('hidden');
  $('#avatar-confirm-btn').addClass('hidden');
  $('#avatar-input').val('');
  avatarImage = null;
  avatarScale = 1;
  avatarOffsetX = 0;
  avatarOffsetY = 0;
  isDraggingAvatar = false;

  // 清除所有相关事件
  $('#crop-container').off('.avatar');
  $(document).off('.avatar');

  // 重置图片变换
  $('#avatar-crop-image').css('transform', 'translate(-50%, -50%) scale(1)');
  $('#avatar-crop-image').attr('src', '');
}

function handleAvatarSelect(file) {
  if (!file.type.startsWith('image/')) {
    showToast('请选择图片文件', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    avatarImage = new Image();
    avatarImage.onload = function() {
      // 显示裁剪区域
      $('#avatar-upload-area').addClass('hidden');
      $('#avatar-crop-area').removeClass('hidden');
      $('#avatar-confirm-btn').removeClass('hidden');

      // 设置图片
      const $image = $('#avatar-crop-image');
      $image.attr('src', e.target.result);

      // 销毁旧的Cropper实例
      if (avatarCropper) {
        avatarCropper.destroy();
        avatarCropper = null;
      }

      // 初始化Cropper.js
      avatarCropper = new Cropper($image[0], {
        aspectRatio: 1,
        viewMode: 1,
        dragMode: 'move',
        autoCropArea: 0.9,
        restore: false,
        guides: true,
        center: true,
        highlight: false,
        cropBoxMovable: false,
        cropBoxResizable: false,
        toggleDragModeOnDblclick: false,
        zoomable: true,
        zoomOnTouch: true,
        zoomOnWheel: true,
        minCropBoxWidth: 100,
        minCropBoxHeight: 100,
        ready: function() {
          // Cropper准备就绪
        }
      });
    };
    avatarImage.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function updateAvatarZoom(scale) {
  avatarScale = parseFloat(scale);
  updateAvatarTransform();
}

function updateAvatarTransform() {
  const $img = $('#avatar-crop-image');
  $img.css('transform', `translate(calc(-50% + ${avatarOffsetX}px), calc(-50% + ${avatarOffsetY}px)) scale(${avatarScale})`);
}

function enableAvatarDrag() {
  const $container = $('#crop-container');
  const $img = $('#avatar-crop-image');
  
  // 清除之前绑定的事件
  $container.off('mousedown.avatar touchstart.avatar');
  $(document).off('mousemove.avatar touchmove.avatar mouseup.avatar touchend.avatar');
  
  // 鼠标按下/触摸开始
  $container.on('mousedown.avatar touchstart.avatar', function(e) {
    e.preventDefault();
    isDraggingAvatar = true;
    $container.addClass('dragging');
    
    if (e.type === 'touchstart') {
      lastMouseX = e.originalEvent.touches[0].clientX;
      lastMouseY = e.originalEvent.touches[0].clientY;
    } else {
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  });
  
  // 鼠标移动/触摸移动
  $(document).on('mousemove.avatar touchmove.avatar', function(e) {
    if (!isDraggingAvatar) return;
    e.preventDefault();
    
    let clientX, clientY;
    if (e.type === 'touchmove') {
      clientX = e.originalEvent.touches[0].clientX;
      clientY = e.originalEvent.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }
    
    const dx = clientX - lastMouseX;
    const dy = clientY - lastMouseY;
    
    avatarOffsetX += dx;
    avatarOffsetY += dy;
    
    lastMouseX = clientX;
    lastMouseY = clientY;
    
    updateAvatarTransform();
  });
  
  // 鼠标释放/触摸结束
  $(document).on('mouseup.avatar touchend.avatar', function() {
    if (isDraggingAvatar) {
      isDraggingAvatar = false;
      $container.removeClass('dragging');
    }
  });
  
  // 鼠标离开窗口时停止拖拽
  $(document).on('mouseleave.avatar', function() {
    if (isDraggingAvatar) {
      isDraggingAvatar = false;
      $container.removeClass('dragging');
    }
  });
}
function uploadAvatar() {
  if (!avatarCropper) return;

  // 使用Cropper.js获取裁剪区域
  // 输出高清头像 - 400x400 (2倍分辨率，确保在各种屏幕上都清晰)
  const outputSize = 400;

  // 获取裁剪后的Canvas - 注意：getCroppedCanvas 是同步方法，不是回调
  const canvas = avatarCropper.getCroppedCanvas({
    width: outputSize,
    height: outputSize,
    fillColor: '#ffffff',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high'
  });
  
  if (!canvas) {
    showToast('裁剪失败，请重试', 'error');
    return;
  }

  // 转换为blob并上传
  canvas.toBlob(function(blob) {
    if (!blob) {
      showToast('图片处理失败', 'error');
      return;
    }

    const formData = new FormData();
    formData.append('avatar', blob, 'avatar.png');
    formData.append('userId', currentUser.id);

    ProfileApi.uploadAvatar(formData, {
      success: function(response) {
        if (response.success) {
          // 更新当前用户头像
          currentUser.avatar = response.avatarUrl;
          localStorage.setItem('currentUser', JSON.stringify(currentUser));

          // 更新界面显示
          updateAvatarDisplay();

          showToast('头像更新成功', 'success');
          $('#avatar-modal').addClass('hidden');
          resetAvatarUpload();
        } else {
          showToast(response.message, 'error');
        }
      },
      error: function() {
        showToast('上传失败', 'error');
      }
    });
  }, 'image/png', 0.95); // 使用PNG格式和95%质量
}

function updateAvatarDisplay() {
  // 更新用户信息的头像
  if (currentUser.avatar) {
    $('.user-info .avatar').html(`<img src="${currentUser.avatar}" alt="avatar">`);
  }
}

// ==================== 背景图上传功能 ====================
let bannerCropper = null;

function resetBannerUpload() {
  // 销毁Cropper.js实例
  if (bannerCropper) {
    bannerCropper.destroy();
    bannerCropper = null;
  }

  $('#banner-upload-area').removeClass('hidden');
  $('#banner-crop-area').addClass('hidden');
  $('#banner-confirm-btn').addClass('hidden');
  $('#banner-input').val('');
  $('#banner-crop-image').attr('src', '');
}

function handleBannerSelect(file) {
  if (!file.type.startsWith('image/')) {
    showToast('请选择图片文件', 'error');
    return;
  }

  // 检查文件大小 (最大 20MB)
  if (file.size > 20 * 1024 * 1024) {
    showToast('图片大小不能超过 20MB', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const bannerImage = new Image();
    bannerImage.onload = function() {
      // 显示裁剪区域
      $('#banner-upload-area').addClass('hidden');
      $('#banner-crop-area').removeClass('hidden');
      $('#banner-confirm-btn').removeClass('hidden');

      // 设置图片
      const $image = $('#banner-crop-image');
      $image.attr('src', e.target.result);

      // 销毁旧的Cropper实例
      if (bannerCropper) {
        bannerCropper.destroy();
        bannerCropper = null;
      }

      // 初始化Cropper.js - 背景图比例 8:3 (与个人中心banner一致)
      bannerCropper = new Cropper($image[0], {
        aspectRatio: 8 / 3,
        viewMode: 1,
        dragMode: 'move',
        autoCropArea: 1,
        restore: false,
        guides: true,
        center: true,
        highlight: false,
        cropBoxMovable: false,
        cropBoxResizable: false,
        toggleDragModeOnDblclick: false,
        zoomable: true,
        zoomOnTouch: true,
        zoomOnWheel: true,
        minCropBoxWidth: 200,
        minCropBoxHeight: 75,
        ready: function() {
          // Cropper准备就绪
        }
      });
    };
    bannerImage.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function uploadBanner() {
  if (!bannerCropper) return;

  // 使用Cropper.js获取裁剪区域
  // 输出高清背景图 - 1600x600 (2倍分辨率，确保在各种屏幕上都清晰)
  const outputWidth = 1600;
  const outputHeight = 600;

  // 获取裁剪后的Canvas
  const canvas = bannerCropper.getCroppedCanvas({
    width: outputWidth,
    height: outputHeight,
    fillColor: '#ffffff',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high'
  });
  
  if (!canvas) {
    showToast('裁剪失败，请重试', 'error');
    return;
  }

  // 转换为blob并上传
  canvas.toBlob(function(blob) {
    if (!blob) {
      showToast('图片处理失败', 'error');
      return;
    }

    const formData = new FormData();
    formData.append('banner', blob, 'banner.jpg');
    formData.append('userId', currentUser.id);

    ProfileApi.uploadBanner(formData, {
      success: function(response) {
        if (response.success) {
          // 更新个人中心背景
          $('#profile-center-banner').css('background', `url(${response.bannerUrl}) center/cover no-repeat`);
          
          // 保存到 currentUser 和 localStorage
          currentUser.banner = response.bannerUrl;
          localStorage.setItem('currentUser', JSON.stringify(currentUser));

          if (profileCardUserId === currentUser.id) {
            applyProfileCardBanner(response.bannerUrl);
          }

          $('#banner-modal').addClass('hidden');
          resetBannerUpload();
          showToast('背景图更新成功', 'success');
        } else {
          showToast(response.message, 'error');
        }
      },
      error: function() {
        showToast('上传失败', 'error');
      }
    });
  }, 'image/jpeg', 0.95); // 使用JPEG格式和95%质量
}

// ==================== 图片查看器阅后即焚倒计时 ====================
let imageBurnTimer = null;

function showImageBurnCountdown(seconds) {
  const $countdown = $('#image-burn-countdown');
  const $timeSpan = $('#image-burn-time');
  
  $countdown.removeClass('hidden');
  
  // 清除之前的定时器
  if (imageBurnTimer) {
    clearInterval(imageBurnTimer);
  }
  
  let remaining = seconds;
  
  function updateCountdown() {
    const timeStr = formatBurnTime(remaining);
    $timeSpan.text(timeStr);
    
    if (remaining <= 0) {
      clearInterval(imageBurnTimer);
      imageBurnTimer = null;
    } else {
      remaining--;
    }
  }
  
  updateCountdown();
  imageBurnTimer = setInterval(updateCountdown, 1000);
}

function hideImageBurnCountdown() {
  $('#image-burn-countdown').addClass('hidden');
  if (imageBurnTimer) {
    clearInterval(imageBurnTimer);
    imageBurnTimer = null;
  }
}

// ==================== 图片查看器功能 ====================
// 打开阅后即焚图片（从占位图）
function openBurnImageViewer(placeholder, messageId, fromId, toId) {
  const $placeholder = $(placeholder);
  const imageUrl = $placeholder.data('src');
  const $msg = $placeholder.closest('.message');
  
  // 清除之前的倒计时
  hideImageBurnCountdown();
  window._currentBurnImage = { messageId, $msg };
  
  // 显示图片查看器
  $('#preview-image').attr('src', imageUrl);
  $('#image-preview-modal').removeClass('hidden');
  imageViewerZoom = 1;
  updateImageViewerZoom();
  
  // 将占位图替换为真实图片，并添加包装器
  const $img = $(`<img src="${imageUrl}" class="message-image" alt="图片" onclick="openImageViewer(this)" onload="scrollToBottom()">`);
  const $wrapper = $('<div class="message-image-wrapper" style="position:relative;display:inline-block;"></div>');
  $wrapper.append($img);
  $placeholder.replaceWith($wrapper);
  
  // 添加阅后即焚标记（图片上的覆盖标签）
  $msg.addClass('burn-msg');
  if (!$wrapper.find('.message-image-burn-overlay').length) {
    $wrapper.append(`<span class="message-image-burn-overlay"><i class="fas fa-fire"></i> 阅后即焚</span>`);
  }
  
  // 发送 burn_read 事件开始倒计时
  if (socket && currentUser) {
    socket.emit('burn_read', { from: currentUser.id, to: fromId, messageId });
  }
}

function openImageViewer(target, imageList, currentIndex) {
  // target can be an <img> element or a url string
  let imageUrl = '';
  let $msg = null;
  if (typeof target === 'string') {
    imageUrl = target;
  } else {
    const $el = $(target);
    imageUrl = $el.attr('src');
    $msg = $el.closest('.message');
  }

  // 清除之前的倒计时
  hideImageBurnCountdown();
  window._currentBurnImage = null;

  $('#preview-image').attr('src', imageUrl);
  $('#image-preview-modal').removeClass('hidden');
  imageViewerZoom = 1;
  updateImageViewerZoom();

  // 重置操作按钮状态
  $('#preview-recall, #preview-delete').addClass('hidden');
  $('#image-preview-modal').removeData('message-id chat-type');
  
  // 重置收藏按钮状态
  updateFavoriteButtonState(false);

  // 处理图片列表（用于切换功能）
  if (imageList && Array.isArray(imageList) && imageList.length > 0) {
    // 传入的是图片列表
    setPreviewImages(imageList, currentIndex || 0);
  } else if ($msg && $msg.length) {
    // 从消息中获取同一会话中的其他图片
    const chatType = $msg.attr('data-chat-type') || 'pm';
    const $container = $msg.closest('.chat-container, .messages-container, #group-chat-messages, #private-chat-messages');
    const images = [];
    let index = 0;
    
    $container.find('.message-image, .message .message-image-wrapper img').each(function(i) {
      const $img = $(this);
      const $imgMsg = $img.closest('.message');
      const msgId = $imgMsg.attr('data-message-id');
      const msgChatType = $imgMsg.attr('data-chat-type') || 'pm';
      const isSent = $imgMsg.attr('data-is-sent') === 'true';
      
      if ($imgMsg.hasClass('burn-msg')) return; // 跳过阅后即焚图片
      
      if ($img.attr('src') === imageUrl) {
        index = images.length;
      }
      
      images.push({
        url: $img.attr('src'),
        messageId: msgId,
        chatType: msgChatType,
        isSent: isSent,
        timestamp: parseInt($imgMsg.attr('data-timestamp') || '0')
      });
    });
    
    setPreviewImages(images, index);
  } else {
    // 单张图片模式
    setPreviewImages([{ url: imageUrl }], 0);
  }

  // 如果是查看消息图片，处理相关信息和操作按钮
  try {
    if ($msg && $msg.length) {
      const messageId = $msg.attr('data-message-id');
      const isSent = $msg.attr('data-is-sent') === 'true';
      const fromId = $msg.attr('data-from-id') || $msg.attr('data-from');
      const chatType = $msg.attr('data-chat-type') || 'pm';
      const timestamp = parseInt($msg.attr('data-timestamp') || '0');
      
      // 保存消息信息到 modal
      $('#image-preview-modal').data('message-id', messageId);
      $('#image-preview-modal').data('chat-type', chatType);
      
      // 检查是否已收藏
      if (messageId) {
        updateFavoriteButtonState(isImageFavorited(messageId));
      }
      
      // 如果是自己发送的消息，显示撤回和删除按钮
      if (isSent && messageId) {
        // 检查是否超过撤回时间（3分钟）
        const canRecall = (Date.now() - timestamp) < 3 * 60 * 1000;
        if (canRecall) {
          $('#preview-recall').removeClass('hidden');
        }
        // 删除按钮始终显示
        $('#preview-delete').removeClass('hidden');
      }

      // 检查是否是阅后即焚消息，保存引用以便后续销毁时关闭查看器
      if ($msg.hasClass('burn-msg')) {
        window._currentBurnImage = { messageId, $msg };
        
        // 检查是否已经在倒计时中（优先检查图片覆盖标签，然后是气泡内标签）
        const $overlayTag = $msg.find('.message-image-burn-overlay');
        const $burnTag = $overlayTag.length ? $overlayTag : $msg.find('.burn-tag');
        if ($burnTag.length) {
          const tagText = $burnTag.text();
          // 从文本中提取剩余时间，格式如 "3秒后销毁" 或 "1:30后销毁"
          const match = tagText.match(/(\d+):(\d+)后销毁|(\d+)秒后销毁/);
          if (match) {
            let remaining = 0;
            if (match[1] && match[2]) {
              // MM:SS格式
              remaining = parseInt(match[1]) * 60 + parseInt(match[2]);
            } else if (match[3]) {
              // 秒数格式
              remaining = parseInt(match[3]);
            }
            if (remaining > 0) {
              showImageBurnCountdown(remaining);
            }
          }
        }
      }
      
      // 只有非阅后即焚图片才在这里触发 burn_read
      // 阅后即焚图片应在 openBurnImageViewer 中处理
      if (messageId && !isSent && socket && currentUser && !$msg.hasClass('burn-msg')) {
        socket.emit('burn_read', { from: currentUser.id, to: fromId, messageId });
      }
    }
  } catch (e) {
    console.error('burn_read emit failed', e);
  }
}

function resetImageViewer() {
  imageViewerZoom = 1;
  imageViewerOffsetX = 0;
  imageViewerOffsetY = 0;
  isDraggingImage = false;
  updateImageViewerZoom();
}

function updateImageViewerZoom() {
  $('#preview-image').css('transform', `translate(${imageViewerOffsetX}px, ${imageViewerOffsetY}px) scale(${imageViewerZoom})`);
}

// ==================== 图片查看器收藏状态管理 ====================

// 获取本地存储的已收藏图片列表
function getFavoritedImages() {
  try {
    const data = localStorage.getItem('favoritedImages');
    return data ? JSON.parse(data) : {};
  } catch (e) {
    return {};
  }
}

// 保存已收藏图片到本地存储
function saveFavoritedImages(data) {
  try {
    localStorage.setItem('favoritedImages', JSON.stringify(data));
  } catch (e) {
    console.warn('保存收藏状态失败', e);
  }
}

// 标记图片为已收藏
function markImageAsFavorited(messageId, imageUrl) {
  const favorited = getFavoritedImages();
  favorited[messageId] = {
    url: imageUrl,
    time: Date.now()
  };
  saveFavoritedImages(favorited);
}

// 检查图片是否已收藏
function isImageFavorited(messageId) {
  const favorited = getFavoritedImages();
  return !!favorited[messageId];
}

// 更新收藏按钮状态
function updateFavoriteButtonState(isFavorited) {
  const $btn = $('#preview-favorite');
  if (isFavorited) {
    $btn.addClass('favorited');
    $btn.find('span').text('已收藏');
  } else {
    $btn.removeClass('favorited');
    $btn.find('span').text('收藏');
  }
}

// ==================== 图片查看器图片切换 ====================

// 当前查看的图片列表和索引
let currentPreviewImages = [];
let currentPreviewIndex = 0;

// 设置图片查看器的图片列表
function setPreviewImages(images, currentIndex) {
  currentPreviewImages = images || [];
  currentPreviewIndex = currentIndex || 0;
  updatePreviewNavUI();
}

// 更新导航UI
function updatePreviewNavUI() {
  const total = currentPreviewImages.length;
  if (total <= 1) {
    $('.image-preview-nav').addClass('hidden');
    return;
  }
  
  $('.image-preview-nav').removeClass('hidden');
  $('.preview-nav-counter').text(`${currentPreviewIndex + 1} / ${total}`);
  $('.preview-nav-prev').prop('disabled', currentPreviewIndex === 0);
  $('.preview-nav-next').prop('disabled', currentPreviewIndex === total - 1);
}

// 切换图片
function navigatePreviewImage(direction) {
  const total = currentPreviewImages.length;
  if (total <= 1) return;
  
  const newIndex = currentPreviewIndex + direction;
  if (newIndex < 0 || newIndex >= total) return;
  
  currentPreviewIndex = newIndex;
  const imageData = currentPreviewImages[newIndex];
  
  // 更新图片显示
  $('#preview-image').attr('src', imageData.url);
  resetImageViewer();
  
  // 更新消息ID和相关信息
  if (imageData.messageId) {
    $('#image-preview-modal').data('message-id', imageData.messageId);
    $('#image-preview-modal').data('chat-type', imageData.chatType);
    
    // 更新收藏按钮状态
    updateFavoriteButtonState(isImageFavorited(imageData.messageId));
    
    // 更新撤回/删除按钮显示
    if (imageData.isSent) {
      // 检查是否超过撤回时间（3分钟）
      const canRecall = imageData.timestamp && (Date.now() - imageData.timestamp) < 3 * 60 * 1000;
      if (canRecall) {
        $('#preview-recall').removeClass('hidden');
      } else {
        $('#preview-recall').addClass('hidden');
      }
      $('#preview-delete').removeClass('hidden');
    } else {
      $('#preview-recall, #preview-delete').addClass('hidden');
    }
  }
  
  updatePreviewNavUI();
}



// 关闭图片查看器
function closeImageViewer() {
  $('#image-preview-modal').addClass('hidden');
  resetImageViewer();
  hideImageBurnCountdown();
  window._currentBurnImage = null;
  // 清空图片列表
  currentPreviewImages = [];
  currentPreviewIndex = 0;
  $('.image-preview-nav').addClass('hidden');
}

function enableImageViewerDrag() {
  const $container = $('.image-viewer-container');
  
  // 清除之前绑定的事件
  $container.off('mousedown.imageviewer touchstart.imageviewer');
  $(document).off('mousemove.imageviewer touchmove.imageviewer mouseup.imageviewer touchend.imageviewer');
  
  // 鼠标按下/触摸开始
  $container.on('mousedown.imageviewer touchstart.imageviewer', function(e) {
    // 只有左键可以拖拽
    if (e.type === 'mousedown' && e.which !== 1) return;
    
    e.preventDefault();
    isDraggingImage = true;
    $container.addClass('dragging');
    
    if (e.type === 'touchstart') {
      imageLastMouseX = e.originalEvent.touches[0].clientX;
      imageLastMouseY = e.originalEvent.touches[0].clientY;
    } else {
      imageLastMouseX = e.clientX;
      imageLastMouseY = e.clientY;
    }
  });
  
  // 鼠标移动/触摸移动
  $(document).on('mousemove.imageviewer touchmove.imageviewer', function(e) {
    if (!isDraggingImage) return;
    e.preventDefault();
    
    let clientX, clientY;
    if (e.type === 'touchmove') {
      clientX = e.originalEvent.touches[0].clientX;
      clientY = e.originalEvent.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }
    
    const dx = clientX - imageLastMouseX;
    const dy = clientY - imageLastMouseY;
    
    imageViewerOffsetX += dx;
    imageViewerOffsetY += dy;
    
    imageLastMouseX = clientX;
    imageLastMouseY = clientY;
    
    updateImageViewerZoom();
  });
  
  // 鼠标释放/触摸结束
  $(document).on('mouseup.imageviewer touchend.imageviewer', function() {
    if (isDraggingImage) {
      isDraggingImage = false;
      $container.removeClass('dragging');
    }
  });
  
  // 鼠标离开窗口时停止拖拽
  $(document).on('mouseleave.imageviewer', function() {
    if (isDraggingImage) {
      isDraggingImage = false;
      $container.removeClass('dragging');
    }
  });
}

/** 统一走 openImageViewer（缩放/拖拽），供 onclick 等调用 */
function previewImage(url) {
  openImageViewer(url);
}

// ==================== 全局函数 ====================
window.deleteMessage = deleteMessage;
window.previewImage = previewImage;
window.downloadFile = downloadFile;
window.recallMessage = recallMessage;
window.openImageViewer = openImageViewer;
window.closeImageViewer = closeImageViewer;
window.enterMultiSelectMode = enterMultiSelectMode;
window.toggleMessageSelection = toggleMessageSelection;
window.handleGroupMessage = handleGroupMessage;
window.setPreviewImages = setPreviewImages;
window.navigatePreviewImage = navigatePreviewImage;
window.markImageAsFavorited = markImageAsFavorited;
window.isImageFavorited = isImageFavorited;

// ==================== 备注辅助 ====================
function getFriendDisplayName(friend) {
  const remark = friendRemarks[friend.id];
  if (remark && remark.trim()) {
    return `${remark} (${friend.nickname || friend.username})`;
  }
  return friend.nickname || friend.username;
}

function loadFriendRemarks() {
  if (!currentUser) return;
  FriendApi.getRemarks(currentUser.id, {
    success: function(res) {
      if (res.success) {
        friendRemarks = res.remarks || {};
        renderFriendList(friends);
      }
    }
  });
}

function saveFriendRemark() {
  if (!currentFriend) return;
  const remark = $('#remark-input').val().trim();
  FriendApi.saveRemark(
    { userId: currentUser.id, friendId: currentFriend.id, remark: remark },
    {
      success: function(res) {
        if (res.success) {
          friendRemarks[currentFriend.id] = remark;
          $('#remark-modal').addClass('hidden');
          renderFriendList(friends);
          const displayName = getFriendDisplayName(currentFriend);
          $('#chat-friend-name').text(displayName);
          showToast(remark ? `备注设置为「${remark}」` : '备注已清除', 'success');
        } else {
          showToast(res.message || '设置失败', 'error');
        }
      },
      error: function() { showToast('网络错误', 'error'); }
    }
  );
}

// ==================== 编辑个人资料 ====================
function openEditProfile() {
  ProfileApi.get(currentUser.id, {
    success: function(res) {
      if (res.success) {
        const u = res.user;
        $('#profile-nickname').val(u.nickname || '');
        $('#profile-signature').val(u.signature || '');
        $('#profile-birthday').val(u.birthday || '');
        $('#profile-username').val(u.username || '');
        $(`input[name="profile-gender"][value="${u.gender || ''}"]`).prop('checked', true);
        $('#edit-profile-modal').removeClass('hidden');
      }
    }
  });
}

function saveProfile() {
  const nickname = $('#profile-nickname').val().trim();
  const signature = $('#profile-signature').val().trim();
  const gender = $('input[name="profile-gender"]:checked').val() || '';
  const birthday = $('#profile-birthday').val();

  if (!nickname) {
    showToast('昵称不能为空', 'error');
    return;
  }

  ProfileApi.update(
    { userId: currentUser.id, nickname: nickname, signature: signature, gender: gender, birthday: birthday },
    {
      success: function(res) {
        if (res.success) {
          currentUser.nickname = res.user.nickname;
          currentUser.signature = res.user.signature;
          currentUser.gender = res.user.gender;
          currentUser.birthday = res.user.birthday;
          localStorage.setItem('currentUser', JSON.stringify(currentUser));
          $('#current-nickname').text(currentUser.nickname);
          $('#edit-profile-modal').addClass('hidden');
          showToast('资料更新成功', 'success');
        } else {
          showToast(res.message || '更新失败', 'error');
        }
      },
      error: function() { showToast('网络错误', 'error'); }
    }
  );
}

// ==================== 朋友圈小红点 ====================
function showMomentsBadge() {
  $('#moments-badge').removeClass('hidden');
}

function hideMomentsBadge() {
  $('#moments-badge').addClass('hidden');
}

// ==================== 朋友圈 ====================
function openMoments() {
  $('#moments-modal-title').html('<i class="fas fa-images"></i> 朋友圈');
  $('#moments-modal').removeClass('hidden');
  loadMoments('all');
}

function openMyMoments() {
  $('#moments-modal-title').html('<i class="fas fa-user"></i> 我的动态');
  $('#moments-modal').removeClass('hidden');
  loadMoments('mine');
}

// ==================== 个人中心 ====================
function openProfileCenter() {
  // 先显示弹窗，再加载数据（提升用户体验）
  $('#profile-center-modal').removeClass('hidden');
  
  // 加载用户资料
  ProfileApi.get(currentUser.id, {
    success: function(res) {
      if (res.success) {
        const profile = res.user || {};
        
        // 更新背景图 - 优先使用服务器返回的banner，其次本地currentUser.banner
        const $banner = $('#profile-center-banner');
        const bannerUrl = profile.banner || currentUser.banner;
        if (bannerUrl) {
          $banner.css('background', `url(${bannerUrl}) center/cover no-repeat`);
        } else {
          $banner.css('background', 'linear-gradient(135deg, var(--primary) 0%, #10b981 100%)');
        }
        
        // 更新头像 - 优先使用profile.avatar，其次currentUser.avatar
        const $avatar = $('#profile-center-avatar');
        const avatarUrl = profile.avatar || currentUser.avatar;
        if (avatarUrl) {
          $avatar.html(`<img src="${avatarUrl}" alt="avatar" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"><div class="profile-center-avatar-edit" title="更换头像"><i class="fas fa-camera"></i></div>`);
        } else {
          $avatar.html('<i class="fas fa-user-circle" style="font-size:70px;color:var(--accent)"></i><div class="profile-center-avatar-edit" title="更换头像"><i class="fas fa-camera"></i></div>');
        }
        
        // 更新用户信息
        $('#profile-center-nickname').text(profile.nickname || currentUser.nickname || currentUser.username);
        $('#profile-center-username').text('@' + currentUser.username);
        $('#profile-center-signature').text(profile.signature || '暂无个性签名');
        
        // 更新统计
        $('#profile-center-likes').text(profile.likeCount || 0);
        $('#profile-center-friends').text(friends.length || 0);
        
        // 计算加入天数
        if (profile.createdAt) {
          const joined = new Date(profile.createdAt);
          const now = new Date();
          const days = Math.floor((now - joined) / (1000 * 60 * 60 * 24));
          $('#profile-center-joined').text(days + '天');
        } else {
          $('#profile-center-joined').text('—');
        }
        
        // 所有用户都显示商城入口（不再需要 isGod 判断）
      }
    },
    error: function() {
      // 使用本地数据作为备用
      $('#profile-center-banner').css('background', 'linear-gradient(135deg, var(--primary) 0%, #10b981 100%)');
      $('#profile-center-nickname').text(currentUser.nickname || currentUser.username);
      $('#profile-center-username').text('@' + currentUser.username);
      $('#profile-center-signature').text('暂无个性签名');
      $('#profile-center-likes').text('0');
      $('#profile-center-friends').text(friends.length || 0);
      $('#profile-center-joined').text('—');
      
      const $avatar = $('#profile-center-avatar');
      if (currentUser.avatar) {
        $avatar.html(`<img src="${currentUser.avatar}" alt="avatar" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"><div class="profile-center-avatar-edit" title="更换头像"><i class="fas fa-camera"></i></div>`);
      } else {
        $avatar.html('<i class="fas fa-user-circle" style="font-size:70px;color:var(--accent)"></i><div class="profile-center-avatar-edit" title="更换头像"><i class="fas fa-camera"></i></div>');
      }
      
      // 所有用户都显示商城入口（不再需要 isGod 判断）
    }
  });
}

function ensureMinimaxProactiveHourSelects() {
  const $s = $('#minimax-proactive-start');
  if ($s.children().length) return;
  const $e = $('#minimax-proactive-end');
  for (let h = 0; h <= 23; h++) {
    $s.append(`<option value="${h}">${h} 点</option>`);
    $e.append(`<option value="${h}">${h} 点</option>`);
  }
}

function openMinimaxProactiveModal() {
  if (!currentUser) return;
  ensureMinimaxProactiveHourSelects();
  ProfileApi.getMinimaxProactiveSettings(currentUser.id, {
    success: function (res) {
      if (!res.success) {
        showToast(res.message || '加载失败', 'warning');
        return;
      }
      const s = res.settings || {};
      $('#minimax-proactive-enabled').prop('checked', !!s.enabled);
      $('#minimax-proactive-start').val(String(s.startHour != null ? s.startHour : 20));
      $('#minimax-proactive-end').val(String(s.endHour != null ? s.endHour : 22));
      $('#minimax-proactive-modal').removeClass('hidden');
    },
    error: function () {
      showToast('网络错误', 'error');
    }
  });
}

// ==================== 账号注销 ====================

function openDeleteAccountModal() {
  $('#delete-account-password').val('');
  $('#delete-account-modal').removeClass('hidden');

  $('#delete-account-cancel, #delete-account-modal-close').off('click.delaccount').on('click.delaccount', function() {
    $('#delete-account-modal').addClass('hidden');
  });

  $('#delete-account-confirm').off('click.delaccount').on('click.delaccount', function() {
    const password = $('#delete-account-password').val().trim();
    if (!password) {
      showToast('请输入密码', 'warning');
      $('#delete-account-password').focus();
      return;
    }
    const $btn = $(this).prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> 注销中...');
    ProfileApi.deleteAccount(
      { userId: currentUser.id, password: password },
      {
        success: function(res) {
          $btn.prop('disabled', false).html('<i class="fas fa-user-slash"></i> 确认注销');
          if (res.success) {
            showToast('账号已注销，即将跳转到登录页', 'success');
            setTimeout(function() {
              $('#delete-account-modal').addClass('hidden');
              logout();
            }, 1500);
          } else {
            showToast(res.message || '注销失败', 'error');
          }
        },
        error: function() {
          $btn.prop('disabled', false).html('<i class="fas fa-user-slash"></i> 确认注销');
          showToast('网络错误，请重试', 'error');
        }
      }
    );
  });
}

function loadMoments(mode) {
  mode = mode || 'all';
  $('#moments-modal').data('mode', mode);
  $('#moments-list').html('<div class="moments-loading"><i class="fas fa-spinner fa-spin"></i> 加载中...</div>');
  MomentsApi.list(currentUser.id, mode, {
    success: function(res) {
      if (res.success) {
        renderMoments(res.moments, mode);
      }
    },
    error: function() {
      $('#moments-list').html('<div class="moments-empty">加载失败，请重试</div>');
    }
  });
}

function renderMoments(moments, mode) {
  mode = mode || 'all';
  const $list = $('#moments-list');
  $list.empty();

  if (!moments || moments.length === 0) {
    const emptyText = mode === 'mine' ? '还没有发布过动态，快去分享吧～' : '还没有动态，快去发布吧～';
    $list.html(`<div class="moments-empty"><i class="fas fa-wind"></i><p>${emptyText}</p></div>`);
    return;
  }

  moments.forEach(function(m) {
    const isOwn = m.userId === currentUser.id;
    const timeStr = formatMomentTime(m.createdAt);
    const visibleTag = m.visibleDays > 0
      ? `<span class="moment-visible-tag"><i class="fas fa-clock"></i> ${m.visibleDays}天可见</span>`
      : '';

    // 图片
    let imagesHtml = '';
    if (m.images && m.images.length > 0) {
      const gridClass = m.images.length === 1 ? 'single' : m.images.length <= 4 ? 'quad' : 'grid';
      imagesHtml = `<div class="moment-images ${gridClass}">` +
        m.images.map(img => `<div class="moment-img-wrap" onclick="openImageViewer('${img}')"><img src="${img}" alt=""></div>`).join('') +
        '</div>';
    }

    // 点赞
    const likedByMe = m.likes && m.likes.some(l => l.userId === currentUser.id);
    const likesHtml = m.likes && m.likes.length > 0
      ? `<span class="moment-likes-names"><i class="fas fa-thumbs-up"></i> ${m.likes.map(l => l.nickname).join('、')}</span>`
      : '';

    // 评论
    const commentsHtml = m.comments && m.comments.length > 0
      ? m.comments.map(c => `
          <div class="moment-comment-item">
            <span class="comment-author">${escapeHtml(c.nickname)}：</span>
            <span class="comment-content">${escapeHtml(c.content)}</span>
          </div>`).join('')
      : '';

    // 用户头像
    const avatarHtml = m.userInfo && m.userInfo.avatar
      ? `<img src="${m.userInfo.avatar}" alt="">`
      : `<i class="fas fa-user-circle"></i>`;

    const displayName = m.userId === currentUser.id
      ? (currentUser.nickname || currentUser.username)
      : (friendRemarks[m.userId] || (m.userInfo && (m.userInfo.nickname || m.userInfo.username)) || '用户');

    const $item = $(`
      <div class="moment-item" data-moment-id="${m.id}">
        <div class="moment-avatar">${avatarHtml}</div>
        <div class="moment-body">
          <div class="moment-author">${escapeHtml(displayName)}</div>
          ${m.content ? `<div class="moment-text">${escapeHtml(m.content)}</div>` : ''}
          ${imagesHtml}
          <div class="moment-footer">
            <span class="moment-time">${timeStr}</span>
            ${visibleTag}
            <div class="moment-actions">
              <button class="moment-like-btn ${likedByMe ? 'liked' : ''}" title="点赞">
                <i class="fas fa-thumbs-up"></i> ${m.likes ? m.likes.length : 0}
              </button>
              <button class="moment-comment-btn" title="评论">
                <i class="fas fa-comment"></i> ${m.comments ? m.comments.length : 0}
              </button>
              ${isOwn ? '<button class="moment-delete-btn" title="删除"><i class="fas fa-trash"></i></button>' : ''}
            </div>
          </div>
          ${likesHtml || commentsHtml ? `<div class="moment-interactions">
            ${likesHtml}
            ${commentsHtml ? `<div class="moment-comments-list">${commentsHtml}</div>` : ''}
          </div>` : ''}
          <div class="moment-comment-input-area hidden">
            <input type="text" class="moment-comment-text" placeholder="写评论..." maxlength="100">
            <button class="moment-comment-submit btn-primary btn-sm">发送</button>
          </div>
        </div>
      </div>
    `);

    $list.append($item);
  });
}

function formatMomentTime(ts) {
  const now = Date.now();
  const diff = now - ts;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 86400000 * 3) return `${Math.floor(diff / 86400000)}天前`;
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function openPostMoment() {
  momentImages = [];
  $('#moment-text-input').val('');
  $('#moment-images-preview').empty();
  $('#moment-visible-days').val('0');
  $('#post-moment-modal').removeClass('hidden');
}

function resetPostMoment() {
  momentImages = [];
  $('#moment-text-input').val('');
  $('#moment-images-preview').empty();
  $('#moment-visible-days').val('0');
}

function renderMomentImages() {
  const $preview = $('#moment-images-preview');
  $preview.empty();
  momentImages.forEach(function(file, idx) {
    const url = URL.createObjectURL(file);
    const $wrap = $(`
      <div class="moment-preview-img-wrap">
        <img src="${url}" alt="">
        <button class="remove-moment-img" data-idx="${idx}"><i class="fas fa-times"></i></button>
      </div>
    `);
    $wrap.find('.remove-moment-img').click(function() {
      momentImages.splice(idx, 1);
      renderMomentImages();
    });
    $preview.append($wrap);
  });
}

function submitMoment() {
  const content = $('#moment-text-input').val().trim();
  const visibleDays = $('#moment-visible-days').val();

  if (!content && momentImages.length === 0) {
    showToast('请输入内容或添加图片', 'warning');
    return;
  }

  const $btn = $('#post-moment-submit-btn');
  $btn.prop('disabled', true).text('发布中...');

  const formData = new FormData();
  formData.append('userId', currentUser.id);
  formData.append('content', content);
  formData.append('visibleDays', visibleDays);
  momentImages.forEach(function(file) {
    formData.append('images', file);
  });

  MomentsApi.create(formData, {
    success: function(res) {
      $btn.prop('disabled', false).text('发布');
      if (res.success) {
        $('#post-moment-modal').addClass('hidden');
        resetPostMoment();
        showToast('动态发布成功', 'success');
        const mode = $('#moments-modal').data('mode') || 'all';
        loadMoments(mode);
      } else {
        showToast(res.message || '发布失败', 'error');
      }
    },
    error: function() {
      $btn.prop('disabled', false).text('发布');
      showToast('网络错误', 'error');
    }
  });
}

function likeMoment(momentId, $btn) {
  MomentsApi.like(
    { userId: currentUser.id, momentId: momentId },
    {
      success: function(res) {
        if (res.success) {
          const likedByMe = res.likes.some(l => l.userId === currentUser.id);
          $btn.toggleClass('liked', likedByMe);
          $btn.html(`<i class="fas fa-thumbs-up"></i> ${res.likes.length}`);
          // 更新点赞名单
          const $item = $btn.closest('.moment-item');
          let $interactions = $item.find('.moment-interactions');
          if ($interactions.length === 0) {
            $item.find('.moment-comment-input-area').before('<div class="moment-interactions"></div>');
            $interactions = $item.find('.moment-interactions');
          }
          const likesHtml = res.likes.length > 0
            ? `<span class="moment-likes-names"><i class="fas fa-thumbs-up"></i> ${res.likes.map(l => l.nickname).join('、')}</span>`
            : '';
          $interactions.find('.moment-likes-names').remove();
          if (likesHtml) $interactions.prepend(likesHtml);
        }
      }
    }
  );
}

function postMomentComment(momentId, content, $item) {
  MomentsApi.comment(
    { userId: currentUser.id, momentId: momentId, content: content },
    {
      success: function(res) {
        if (res.success) {
          $item.find('.moment-comment-text').val('');
          $item.find('.moment-comment-input-area').addClass('hidden');
          // 追加评论
          let $comments = $item.find('.moment-comments-list');
          if ($comments.length === 0) {
            let $interactions = $item.find('.moment-interactions');
            if ($interactions.length === 0) {
              $item.find('.moment-comment-input-area').before('<div class="moment-interactions"></div>');
              $interactions = $item.find('.moment-interactions');
            }
            $interactions.append('<div class="moment-comments-list"></div>');
            $comments = $item.find('.moment-comments-list');
          }
          const c = res.comment;
          $comments.append(`
          <div class="moment-comment-item">
            <span class="comment-author">${escapeHtml(c.nickname)}：</span>
            <span class="comment-content">${escapeHtml(c.content)}</span>
          </div>
        `);
          // 更新评论数
          const $commentBtn = $item.find('.moment-comment-btn');
          const curCount = parseInt($commentBtn.text().replace(/\D/g,'')) || 0;
          $commentBtn.html(`<i class="fas fa-comment"></i> ${curCount + 1}`);
        }
      }
    }
  );
}

function deleteMoment(momentId) {
  showConfirmDialog('确定要删除这条动态吗？', function() {
    MomentsApi.remove(
      { userId: currentUser.id, momentId: momentId },
      {
        success: function(res) {
          if (res.success) {
            $(`[data-moment-id="${momentId}"]`).fadeOut(300, function() { $(this).remove(); });
            showToast('已删除', 'success');
            // 保持当前模式刷新
            const mode = $('#moments-modal').data('mode') || 'all';
            setTimeout(function() { loadMoments(mode); }, 350);
          }
        }
      }
    );
  });
}

// ==================== 主题切换 ====================
function initTheme() {
  const saved = localStorage.getItem('kk-theme') || 'light';
  applyTheme(saved, false);
}

function toggleTheme() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = isDark ? 'light' : 'dark';
  applyTheme(next, true);
  localStorage.setItem('kk-theme', next);
}

function applyTheme(theme, animate) {
  if (animate) {
    document.documentElement.style.transition = 'background .3s, color .3s';
    setTimeout(() => { document.documentElement.style.transition = ''; }, 400);
  }
  document.documentElement.setAttribute('data-theme', theme);
  const isDark = theme === 'dark';
  const $btn = $('#theme-toggle-btn');
  $btn.attr('title', isDark ? '切换浅色' : '切换深色');
  $btn.find('i').attr('class', isDark ? 'fas fa-sun' : 'fas fa-moon');
}

// ==================== 自建群聊 ====================

// 加载我的群列表
function loadMyGroups() {
  GroupsApi.listMine(currentUser.id, {
    success: function(res) {
      if (res.success) {
        myGroups = res.groups;
        renderGroupList();
      }
    }
  });
}

/** 自建群侧栏一行（可挂到 #group-list 或置顶区） */
function appendCustomGroupRowToList($list, group, isPinned) {
  const isActive = currentGroup && currentGroup.id === group.id;
  const lastMsg = formatChatLastPreview(group.lastMessage, 'customGroup');
  const unreadCount = unreadMessages[group.id] || 0;
  const groupUnread = (!isActive && group.unread) ? group.unread : 0;
  const totalUnread = unreadCount + groupUnread;
  const atAlerts = pendingAtAlerts['cg'].filter(a => a.groupId === group.id);
  const hasAt = atAlerts.length > 0;
  const atLabel = hasAt
    ? (atAlerts[atAlerts.length - 1].senderName
        ? `${atAlerts[atAlerts.length - 1].senderName}@了你`
        : '@了你')
    : '';
  const pinClass = isPinned ? ' friend-pinned' : '';
  const pinDot = isPinned && totalUnread === 0
    ? '<span class="pin-dot" title="已置顶"></span>'
    : '';
  const $item = $(`
    <li class="friend-item${pinClass} ${isActive ? 'active' : ''}" data-group-id="${group.id}" style="animation-delay:0s">
      <div class="group-list-icon">
        <i class="fas fa-users"></i>
      </div>
      <div class="friend-info">
        <div class="group-chat-name">${escapeHtml(group.name)}</div>
        <div class="friend-status group-last-msg">${escapeHtml(lastMsg)}</div>
      </div>
      <div class="group-badge-wrap">
        ${hasAt ? `<span class="at-badge">${escapeHtml(atLabel)}</span>` : ''}
        ${totalUnread > 0 ? `<span class="unread-badge">${totalUnread > 99 ? '99+' : totalUnread}</span>` : (!hasAt ? `<span class="group-member-badge">${group.members ? group.members.length : 0}人</span>` : '')}
        ${pinDot}
      </div>
    </li>
  `);
  $item.click(function() {
    group.unread = 0;
    delete unreadMessages[group.id];
    openCustomGroup(group.id);
  });
  $item.on('contextmenu', function(e) {
    e.preventDefault();
    e.stopPropagation();
    showGroupContextMenu(e.pageX, e.pageY, group.id, group.name);
  });
  $list.append($item);
}

function buildPinnedBelowHallSection(pinnedFriends, pinnedGroups) {
  const groupId = '__pinned_below_hall__';
  const collapseKey = `fg_collapsed_${currentUser.id}_${groupId}`;
  const isCollapsed = localStorage.getItem(collapseKey) === '1';
  const total = pinnedFriends.length + pinnedGroups.length;
  const $section = $('<div class="fg-section"></div>');
  const $title = $(`
    <div class="fg-section-title fg-pinned-title" data-group-id="${groupId}">
      <i class="fas fa-thumbtack fg-pin-icon${isCollapsed ? ' rotated' : ''}"></i>
      <span class="fg-name">置顶</span>
      <span class="fg-count">${total}</span>
    </div>
  `);
  const $list = $('<ul class="friend-list"></ul>');
  if (isCollapsed) $list.addClass('collapsed');
  pinnedFriends.forEach(friend => {
    $list.append(buildFriendItem(friend, true));
  });
  pinnedGroups.forEach(group => {
    appendCustomGroupRowToList($list, group, true);
  });
  $section.append($title).append($list);
  return $section;
}

/** 置顶私聊 + 置顶自建群，统一放在用户大厅入口下方 */
function renderPinnedChatsSidebar() {
  const $sidebar = $('#pinned-chats-sidebar');
  if (!currentUser) {
    $sidebar.empty().addClass('hidden');
    return;
  }
  const pinnedFriends = pinnedChats
    .map(id => friends.find(f => f.id === id))
    .filter(Boolean);
  const pinnedGroups = pinnedGroupChats
    .map(id => (myGroups || []).find(g => g.id === id))
    .filter(Boolean);
  if (pinnedFriends.length === 0 && pinnedGroups.length === 0) {
    $sidebar.empty().addClass('hidden');
    return;
  }
  $sidebar.removeClass('hidden').empty().append(buildPinnedBelowHallSection(pinnedFriends, pinnedGroups));
}

// 渲染侧边栏群列表（仅未置顶群；置顶群在用户大厅下）
function renderGroupList() {
  const $list = $('#group-list');
  $list.empty();
  if (!myGroups || myGroups.length === 0) {
    $list.html('<li class="no-friends">暂无群聊</li>');
    renderPinnedChatsSidebar();
    return;
  }
  const validPinned = pinnedGroupChats.filter(id => myGroups.some(g => g.id === id));
  if (validPinned.length !== pinnedGroupChats.length) {
    pinnedGroupChats = validPinned;
    savePinnedGroupChats();
  }
  const unpinnedGroups = myGroups.filter(g => !pinnedGroupChats.includes(g.id));
  unpinnedGroups.forEach(g => appendCustomGroupRowToList($list, g, false));
  renderPinnedChatsSidebar();
}

// 打开自建群聊
function openCustomGroup(groupId) {
  // 保存当前草稿
  saveCurrentDraft();
  
  closeSidebarDrawer();
  // 退出多选模式
  if (isMultiSelectMode) exitMultiSelectMode();
  
  // 清除旧群的公告横幅
  $('#chat-announcement-banner').remove();
  
  MessageApi.fetchCustomGroupMessages(groupId, currentUser.id, {
    success: function(res) {
      if (!res.success) { showToast(res.message || '无法打开群聊', 'error'); return; }
      currentGroup = res.group;
      currentGroup.id = groupId;
      currentFriend = null;
      isInGroupChat = false;
      currentChatType = 'group';
      
      // 清除阅后即焚状态
      clearPendingBurn();
      
      // 恢复草稿
      restoreDraft(`cg_${groupId}`, '#cg-message-input');

      // 同步更新 myGroups（防止 socket 事件未及时到达）
      const existIdx = myGroups.findIndex(g => g.id === groupId);
      if (existIdx === -1) {
        myGroups.unshift({ ...res.group, id: groupId });
      } else {
        myGroups[existIdx] = { ...myGroups[existIdx], ...res.group, id: groupId };
        myGroups[existIdx].unread = 0; // 清除未读
      }
      renderGroupList();

      // 更新侧边栏高亮
      $('.friend-item').removeClass('active');
      $(`.friend-item[data-group-id="${groupId}"]`).addClass('active');
      $('#group-chat-entry').removeClass('active');

      // 切换界面，隐藏所有其他聊天容器
      $('#welcome-screen, #chat-container, #group-chat-container').addClass('hidden');
      $('#custom-group-chat-container').removeClass('hidden');

      // 重新应用主题背景（所有装备了主题的用户）
      applyEquippedEffects();

      // 更新头部
      $('#custom-group-name').text(res.group.name);
      $('#custom-group-member-count').text(`${res.group.members.length}人`);

      // 更新静音按钮状态
      const cgMuted = isGroupChatMuted(groupId);
      $('#menu-cg-mute').toggleClass('muted', cgMuted)
        .attr('title', cgMuted ? '取消免打扰' : '消息免打扰');
      $('#menu-cg-mute .settings-menu-text').text(cgMuted ? '取消免打扰' : '消息免打扰');
      $('#cg-settings-menu-subtitle').text(res.group.name || '快捷操作');

      // 恢复挂起的@提醒
      const cgAlerts = pendingAtAlerts['cg'].filter(a => a.groupId === groupId);
      if (cgAlerts.length > 0) {
        pendingAtAlerts['cg'] = cgAlerts;
        const first = cgAlerts[0];
        const extra = cgAlerts.length > 1 ? `（还有 ${cgAlerts.length - 1} 条）` : '';
        $('#cg-at-alert-text').text(`${first.senderName} @了你 ${extra}`);
        $('#cg-at-alert').removeClass('hidden');
        $('#cg-at-pill-count').text(cgAlerts.length);
        // 进入群了，侧边栏@角标可以先摘掉（提醒条已展示）
        $(`.friend-item[data-group-id="${groupId}"]`).find('.at-badge').remove();
      } else {
        pendingAtAlerts['cg'] = pendingAtAlerts['cg'].filter(a => a.groupId !== groupId);
        $('#cg-at-alert').addClass('hidden');
        $('#cg-at-pill').addClass('hidden');
      }

      // ★ 清除引用条，防止残影（输入框由恢复草稿处理）
      clearQuote('cg');

      // 渲染消息
      const $c = $('#custom-group-messages-container');
      $c.empty();
      if (!res.messages || res.messages.length === 0) {
        $c.html('<div class="no-messages">群聊已建立，开始聊天吧！</div>');
      } else {
        let lastDate = null;
        res.messages.forEach(function(msg) {
          if (msg.type === 'system' || msg.from === 'system') {
            const time = msg.timestamp ? formatTime(new Date(msg.timestamp)) : '';
            $c.append(`<div class="system-message" data-timestamp="${msg.timestamp || 0}"><span>${escapeHtml(msg.content)}</span>${time ? `<div class="system-message-time">${time}</div>` : ''}</div>`);
            return;
          }
          const d = formatDate(new Date(msg.timestamp));
          lastDate = appendDateSeparatorIfNeeded($c, d, lastDate);
          appendGroupMessage(msg, $c, true);
        });
        scheduleScrollToBottomAfterBatchRender(function () {
          scrollToBottomOf('#custom-group-messages-container');
        });

        // 检查并自动清除可视区域内的@提醒
        setTimeout(() => autoClearVisibleAtAlerts('cg'), 200);
      }

      // 加载群聊历史红包
      if (typeof loadChatRedPackets === 'function') {
        loadChatRedPackets('group', groupId, null);
      }

      // 顶级用户入场
      triggerGodGroupEntrance(groupId, 'custom');
    }
  });
}

// 渲染一条群聊消息
function appendGroupMessage(msg, $container, suppressChatMagic) {
  // 系统消息单独渲染
  if (msg.type === 'system' || msg.from === 'system') {
    const time = msg.timestamp ? formatTime(new Date(msg.timestamp)) : '';
    $container.append(`
      <div class="system-message" data-timestamp="${msg.timestamp || 0}">
        <span>${escapeHtml(msg.content)}</span>
        ${time ? `<div class="system-message-time">${time}</div>` : ''}
      </div>
    `);
    return;
  }

  const isSent = msg.from === currentUser.id;

  // 处理撤回消息
  if (msg.isRecalled || msg.type === 'recalled') {
    const senderN = isSent ? '你' : (msg.fromUser ? (msg.fromUser.nickname || msg.fromUser.username) : '成员');
    const rAvatar = isSent
      ? (currentUser.avatar ? `<img src="${currentUser.avatar}" alt="">` : `<i class="fas fa-user-circle"></i>`)
      : (msg.fromUser && msg.fromUser.avatar ? `<img src="${msg.fromUser.avatar}" alt="">` : `<i class="fas fa-user-circle"></i>`);
    $container.append(createRecallMessageElement({
      outerClass: `message ${isSent ? 'sent' : 'received'} group-message recalled`,
      msgId: msg.id,
      avatarHtml: rAvatar,
      senderLabelHtml: escapeHtml(senderN),
      chatType: 'cg',
      isSent
    }));
    return;
  }
  const meta = resolveMessageMeta(msg, { scope: 'cg', isSent });
  const senderName = meta.senderName;
  const avatarHtml = meta.avatarInnerHtml;
  
  // 检测机器人消息
  const isBotMessage = msg.isBotMessage || (msg.fromUser && msg.fromUser.isBot);

  const type = msg.type || 'text';
  let bubbleContent = buildMessageContentHtml(msg, type, {
    isSent: isSent,
    enableAtMentionHighlight: true,
    checkImageUrlValid: false,
    imageOnload: 'scrollToBottom()',
    burnToValue: '',
    fileVariant: 'cg',
    fileImageOnload: 'scrollToBottom()'
  });

  // 投票消息标记
  const isVoteMsg = msg.type === 'vote';

  // 判断是否需要取消气泡（图片、视频、文件、投票、聊天记录）
  const needNoBubble = isNoBubbleType(type);

  // 仅实时新消息才触发@提醒条（历史消息不触发）
  if (!suppressChatMagic && !isSent && msg.type === 'text' && msg.content) {
    const myName = currentUser.nickname || currentUser.username;
    if (msg.content.includes(`@${myName}`) || msg.content.includes('@全体成员')) {
      playMessageSound();
      showAtAlert('cg', msg.id, senderName);
    }
  }

  // 最高勋章发送者：彩虹气泡 + 名字特效
  const isGod = meta.isGod;
  const godFrame = meta.godFrame;

  const time = formatTime(new Date(msg.timestamp));

  const voteIdCg = getVoteIdFromMessage(msg);
  const votePlaceholderCg = isVoteMsg
    ? (voteIdCg
        ? getVotePlaceholderHtml(voteIdCg)
        : '<div class="vote-preview-card vote-load-err">投票无法显示（缺少投票ID）</div>')
    : '';

  // 对于合并转发消息，在消息元素上存储原始内容（使用 encodeURIComponent 避免引号冲突）
  const rawContentAttrCg = getMergedForwardRawContentAttr(type, msg.content);

  // 构建消息内容 HTML：无气泡消息直接显示内容，有气泡消息包裹在 bubble 中
  // 自建群（cg）投票同样需要显式插入 placeholder
  const bubbleHtmlCg = wrapMessageBubbleHtml({
    needNoBubble,
    bubbleContent: bubbleContent,
    isVoteMsg,
    votePlaceholder: votePlaceholderCg,
    isGod,
    isSent,
    msgBubble: msg.bubble
  });

  const senderNameHtml = !isSent
    ? `<div class="message-sender${isGod ? ' god-sender' : ''}${isBotMessage ? ' bot-sender' : ''}">${escapeHtml(senderName)}${isBotMessage ? ' <span class="bot-badge">AI</span>' : ''}</div>`
    : '';
  // 检查是否被 @
  const isMentionedCg = msg.mentions && msg.mentions.includes(currentUser.id);

  const rpStoredCg = type === 'redpacket' ? resolveRedPacketViewFromStoredMessage(msg) : null;
  const dataPacketIdCg = rpStoredCg && isLikelyRedPacketUuid(rpStoredCg.packetId) ? rpStoredCg.packetId : '';
  
  const $msg = createMessageShellElement({
    chatType: 'cg',
    msg,
    dataMsgType: type,
    isSent,
    isGod,
    isVoteMsg,
    isBot: isBotMessage,
    rawContentAttr: rawContentAttrCg,
    avatarFrame: godFrame,
    avatarTitleAttr: isBotMessage ? '' : '',
    avatarInnerHtml: avatarHtml,
    senderNameHtml,
    bubbleHtml: bubbleHtmlCg,
    timeHtml: time,
    isMentioned: isMentionedCg,
    dataPacketId: dataPacketIdCg
  });
  $container.append($msg);

  if (msg.type === 'vote' && voteIdCg) {
    loadVoteCard(voteIdCg, $msg.find('.vote-preview-card-placeholder'));
  }

  // 检查并清除标记为 autoClear 的@提醒
  if (!suppressChatMagic && !isSent && msg.type === 'text' && msg.content) {
    const myName = currentUser.nickname || currentUser.username;
    if (msg.content.includes(`@${myName}`) || msg.content.includes('@全体成员')) {
      // 检查是否有标记为 autoClear 的提醒
      const alertIndex = pendingAtAlerts['cg'].findIndex(a => a.messageId === msg.id && a.autoClear);
      if (alertIndex !== -1) {
        // 消息在可视区域内，直接高亮并清除提醒
        const $bubble = $msg.find('.message-bubble');
        if ($bubble.length) {
          $bubble.addClass('at-highlight');
          setTimeout(() => $bubble.removeClass('at-highlight'), 3000);
        }
        pendingAtAlerts['cg'].splice(alertIndex, 1);
      }
    }
  }

  if (!suppressChatMagic && msg.magicEffect && msg.type === 'text') {
    runChatMagicEffectByType(msg.magicEffect, { preview: false });
  }
}

// 发送自建群消息
function sendCustomGroupMessage() {
  if (!currentGroup) return;
  const content = $('#cg-message-input').val().trim();
  if (!content) return;
  $('#cg-message-input').val('');
  autoResizeChatTextarea($('#cg-message-input')[0]);
  const payload = { from: currentUser.id, groupId: currentGroup.id, content, type: 'text' };
  if (window._currentQuote && window._currentQuote.target === 'cg') {
    payload.quote = window._currentQuote.data;
  }
  // 附加装备的气泡样式
  if (userEquippedEffects.bubble) {
    payload.bubble = userEquippedEffects.bubble;
  }
  socket.emit('send_custom_group_message', payload);
  clearQuote('cg');
  // 清除草稿
  delete messageDrafts[`cg_${currentGroup.id}`];
  scheduleScrollToBottomAfterSend(() => scrollToBottomOf('#custom-group-messages-container'));
  keepInputFocus('#cg-message-input');
  closeToolbarMore();
}

// 自建群文件上传
function uploadCgFile(file) {
  if (!currentGroup) return;
  const formData = new FormData();
  formData.append('file', file);
  showToast('上传中...', 'info');
  UploadApi.file(formData, {
    success: function(res) {
      if (res.success) {
        const isImage = file.type.startsWith('image/');
        const payload = {
          from: currentUser.id, groupId: currentGroup.id,
          content: res.fileUrl, type: isImage ? 'image' : 'file',
          fileName: res.fileName, fileSize: res.fileSize
        };
        socket.emit('send_custom_group_message', payload);
      } else { showToast('上传失败', 'error'); }
    }
  });
}

// 表情列表（自建群）
function renderCgEmojiList(category) {
  const emojis = emojiData[category] || [];
  const $list = $('#cg-emoji-list');
  $list.empty();
  emojis.forEach(function(emoji) {
    $list.append(`<button class="emoji-item">${emoji}</button>`);
  });
}

// 创建群弹窗
function openCreateGroupModal() {
  selectedGroupMembers = [];
  $('#new-group-name').val('');
  $('#selected-count').text('已选 0 人');
  const $list = $('#create-group-member-list');
  $list.empty();
  friends.forEach(function(f) {
    const avatarHtml = f.avatar ? `<img src="${f.avatar}" alt="">` : `<i class="fas fa-user-circle"></i>`;
    const $item = $(`
      <div class="member-select-item" data-id="${f.id}">
        <div class="member-select-avatar">${avatarHtml}</div>
        <div class="member-select-name">${escapeHtml(getFriendDisplayName(f))}</div>
        <div class="member-select-check"><i class="fas fa-check"></i></div>
      </div>
    `);
    $item.click(function() {
      const id = f.id;
      if (selectedGroupMembers.includes(id)) {
        selectedGroupMembers = selectedGroupMembers.filter(x => x !== id);
        $item.removeClass('selected');
      } else {
        selectedGroupMembers.push(id);
        $item.addClass('selected');
      }
      $('#selected-count').text(`已选 ${selectedGroupMembers.length} 人`);
    });
    $list.append($item);
  });
  $('#create-group-modal').removeClass('hidden');
}

function submitCreateGroup() {
  const name = $('#new-group-name').val().trim();
  if (!name) { showToast('请输入群名称', 'warning'); return; }
  if (selectedGroupMembers.length === 0) { showToast('至少选择1名成员', 'warning'); return; }
  const $btn = $('#create-group-confirm-btn');
  $btn.prop('disabled', true).text('创建中...');
  GroupsApi.create(
    { userId: currentUser.id, name: name, memberIds: selectedGroupMembers },
    {
      success: function(res) {
        $btn.prop('disabled', false).text('创建');
        if (res.success) {
          $('#create-group-modal').addClass('hidden');
          // 不在这里 push，完全由 socket joined_group 事件负责添加
          // 直接打开群聊（openCustomGroup 内部会从服务器拉取）
          showToast(`群「${res.group.name}」创建成功`, 'success');
          openCustomGroup(res.group.id);
        } else { showToast(res.message || '创建失败', 'error'); }
      },
      error: function() { $btn.prop('disabled', false).text('创建'); showToast('网络错误', 'error'); }
    }
  );
}

// 邀请成员弹窗
function openInviteModal() {
  if (!currentGroup) return;
  const memberSet = new Set(currentGroup.members || []);
  const invitable = friends.filter(f => !memberSet.has(f.id));
  if (invitable.length === 0) { showToast('所有好友都已在群内', 'info'); return; }
  const selected = [];
  const $list = $('#invite-member-list');
  $list.empty();
  $('#invite-selected-count').text('已选 0 人');
  invitable.forEach(function(f) {
    const avatarHtml = f.avatar ? `<img src="${f.avatar}" alt="">` : `<i class="fas fa-user-circle"></i>`;
    const $item = $(`
      <div class="member-select-item" data-id="${f.id}">
        <div class="member-select-avatar">${avatarHtml}</div>
        <div class="member-select-name">${escapeHtml(getFriendDisplayName(f))}</div>
        <div class="member-select-check"><i class="fas fa-check"></i></div>
      </div>
    `);
    $item.click(function() {
      const idx = selected.indexOf(f.id);
      if (idx > -1) { selected.splice(idx, 1); $item.removeClass('selected'); }
      else { selected.push(f.id); $item.addClass('selected'); }
      $('#invite-selected-count').text(`已选 ${selected.length} 人`);
    });
    $list.append($item);
  });
  $('#invite-group-modal').data('selected', selected);
  $('#invite-group-modal').removeClass('hidden');
  // store selected ref
  window._inviteSelected = selected;
}

function submitInvite() {
  const selected = window._inviteSelected || [];
  if (selected.length === 0) { showToast('请选择要邀请的成员', 'warning'); return; }
  GroupsApi.invite(
    { userId: currentUser.id, groupId: currentGroup.id, inviteIds: selected },
    {
      success: function(res) {
        if (res.success) {
          $('#invite-group-modal').addClass('hidden');
          showToast(`已邀请 ${selected.length} 人加入群聊`, 'success');
          if (currentGroup) currentGroup.members = [...(currentGroup.members || []), ...selected.filter(id => !(currentGroup.members || []).includes(id))];
          $('#custom-group-member-count').text(`${(currentGroup.members || []).length}人`);
        } else { showToast(res.message || '邀请失败', 'error'); }
      }
    }
  );
}

// ==================== 群聊邀请链接 ====================

// 打开邀请链接弹窗
function openInviteLinkModal() {
  if (!currentGroup) return;
  
  // 如果已有邀请码，直接显示
  if (currentGroup.inviteCode) {
    updateInviteLinkDisplay(currentGroup.inviteCode);
    $('#invite-link-modal').removeClass('hidden');
  } else {
    // 没有邀请码，先生成
    generateInviteLink();
  }
}

// 生成邀请链接
function generateInviteLink() {
  if (!currentGroup) return;
  
  GroupsApi.generateInvite(
    { userId: currentUser.id, groupId: currentGroup.id },
    {
      success: function(res) {
        if (res.success) {
          currentGroup.inviteCode = res.inviteCode;
          updateInviteLinkDisplay(res.inviteCode);
          $('#invite-link-modal').removeClass('hidden');
        } else {
          showToast(res.message || '生成失败', 'error');
        }
      }
    }
  );
}

// 更新邀请链接显示
function updateInviteLinkDisplay(code) {
  const baseUrl = window.location.origin;
  const link = `${baseUrl}/join/${code}`;
  $('#invite-link-url').text(link);
}

// 复制邀请链接
function copyInviteLink() {
  const link = $('#invite-link-url').text();
  copyTextToClipboard(link, '链接已复制');
}

// 复制文本到剪贴板
function copyTextToClipboard(text, successMsg) {
  if (!text) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast(successMsg || '已复制', 'success');
    }).catch(() => {
      fallbackCopy(text, successMsg);
    });
  } else {
    fallbackCopy(text, successMsg);
  }
}

// 降级复制方案
function fallbackCopy(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  showToast(successMsg || '已复制', 'success');
}

// 刷新邀请链接
function refreshInviteLink() {
  showConfirmDialog('刷新后原链接将失效，确定要刷新吗？', function() {
    generateInviteLink();
    showToast('链接已刷新', 'success');
  });
}

// 检查是否是邀请链接
function checkInviteLink() {
  const path = window.location.pathname;
  const match = path.match(/^\/join\/([A-Z0-9]{6})$/i);
  
  if (match) {
    const code = match[1].toUpperCase();
    window._pendingInviteCode = code;
    
    // 获取邀请信息
    GroupsApi.getInvitePreview(code, {
      success: function(res) {
        if (res.success) {
          // 保存邀请信息，登录后再显示
          window._pendingInviteGroup = res.group;
          
          if (currentUser) {
            // 已登录，直接显示加入弹窗
            showJoinGroupModal(res.group);
          } else {
            // 未登录，显示提示
            showInviteLoginTip(res.group);
          }
        } else {
          showToast(res.message || '邀请链接无效', 'error');
          // 清除无效的URL
          window.history.replaceState({}, '', '/');
        }
      },
      error: function() {
        showToast('获取邀请信息失败', 'error');
        window.history.replaceState({}, '', '/');
      }
    });
  }
}

// 显示邀请登录提示（未登录用户）
function showInviteLoginTip(group) {
  // 在登录界面顶部显示提示
  const $tip = $(`
    <div id="invite-login-tip" style="
      position: fixed; top: 0; left: 0; right: 0;
      background: linear-gradient(135deg, var(--primary), #059669);
      color: #fff; padding: 12px 16px;
      text-align: center; z-index: 9999;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15);
      font-size: 14px;
    ">
      <i class="fas fa-users" style="margin-right:8px;"></i>
      你已被邀请加入群聊「<strong>${escapeHtml(group.name)}</strong>」，请登录后加入
    </div>
  `);
  
  // 移除之前的提示
  $('#invite-login-tip').remove();
  $('body').append($tip);
  
  // 调整登录页面位置
  $('#auth-page').css('padding-top', '48px');
}

// 显示加入群聊弹窗
function showJoinGroupModal(group) {
  $('#join-group-name').text(group.name);
  $('#join-group-info').text(`群主：${group.ownerName} · ${group.memberCount}人`);
  $('#join-group-error').addClass('hidden');
  $('#join-group-modal').removeClass('hidden');
  
  // 绑定加入按钮事件
  $('#join-group-btn').off('click').on('click', function() {
    joinGroupByInvite();
  });
}

// 通过邀请链接加入群聊
function joinGroupByInvite() {
  const code = window._pendingInviteCode;
  
  if (!code) {
    showToast('邀请码无效', 'error');
    return;
  }
  
  // 检查是否已登录
  if (!currentUser) {
    $('#join-group-modal').addClass('hidden');
    showToast('请先登录后再加入群聊', 'info');
    return;
  }
  
  $('#join-group-btn').prop('disabled', true).text('加入中...');
  
  GroupsApi.joinByInvite(
    { userId: currentUser.id, code: code },
    {
      success: function(res) {
        $('#join-group-btn').prop('disabled', false).html('<i class="fas fa-sign-in-alt"></i> 加入群聊');
        
        if (res.success) {
          $('#join-group-modal').addClass('hidden');
          showToast('加入成功', 'success');
          
          // 清除URL中的邀请码
          window.history.replaceState({}, '', '/');
          
          // 更新群列表
          if (res.group) {
            myGroups.push(res.group);
            renderGroupList();
            // 自动打开该群聊
            openCustomGroup(res.group.id);
          }
        } else if (res.alreadyMember) {
          $('#join-group-modal').addClass('hidden');
          showToast('你已经是群成员了', 'info');
          window.history.replaceState({}, '', '/');
          
          // 自动打开该群聊
          if (res.groupId) {
            openCustomGroup(res.groupId);
          }
        } else {
          $('#join-group-error').text(res.message).removeClass('hidden');
        }
      },
      error: function() {
        $('#join-group-btn').prop('disabled', false).html('<i class="fas fa-sign-in-alt"></i> 加入群聊');
        showToast('加入失败，请重试', 'error');
      }
    }
  );
}

// 群详情
function openGroupInfo() {
  if (!currentGroup) return;
  GroupsApi.getInfo(currentGroup.id, {
    success: function(res) {
      if (!res.success) return;
      const g = res.group;
      currentGroup = { ...currentGroup, ...g };
      $('#group-info-name-display').text(g.name);
      $('#group-info-id').text(`群ID：${g.id.slice(0,8)}`);
      $('#group-info-member-count').text(g.memberDetails.length);
      $('#group-info-rename-area').addClass('hidden');
      // 只有群主/管理员显示改名按钮和邀请链接按钮
      const isCurrentUserAdmin = g.admins && g.admins.includes(currentUser.id);
      const isCurrentUserOwner = g.ownerId === currentUser.id;
      
      if (isCurrentUserAdmin || isCurrentUserOwner) {
        $('#group-rename-btn').show();
        $('#group-invite-link-btn').show();
      } else {
        $('#group-rename-btn').hide();
        $('#group-invite-link-btn').hide();
      }
      
      // 所有成员都显示邀请成员按钮
      $('#group-invite-member-btn').show();
      const $memberList = $('#group-info-member-list');
      $memberList.empty();
      
      g.memberDetails.forEach(function(m) {
        const isOwner = g.ownerId === m.id;
        const isAdmin = g.admins && g.admins.includes(m.id);
        const isMe = m.id === currentUser.id;
        const isMuted = g.mutedMembers && g.mutedMembers.includes(m.id);
        const memberIsGod = (m.likeCount || 0) >= 90;
        const memberFrame = m.godFrame || '';
        const avatarHtml = m.avatar ? `<img src="${m.avatar}" alt="">` : `<i class="fas fa-user-circle"></i>`;

        // 昵称：顶级彩虹 / 普通 / 我
        let nameHtml = escapeHtml(m.nickname || m.username);
        if (memberIsGod) nameHtml = `<span class="god-nickname-inline">${nameHtml}</span>`;
        if (isMe) nameHtml += ` <span class="group-me-tag">我</span>`;
        
        // 角色标签
        if (isOwner) nameHtml += ` <span class="group-member-role owner">群主</span>`;
        else if (isAdmin) nameHtml += ` <span class="group-member-role admin">管理员</span>`;

        // 管理按钮（群主和管理员可以看到，但不能操作自己和群主）
        let actionsHtml = '';
        if ((isCurrentUserOwner || isCurrentUserAdmin) && !isMe && !isOwner) {
          actionsHtml = `
            <div class="group-member-actions">
              ${isCurrentUserOwner && !isAdmin ? `<button class="group-member-action-btn" onclick="setGroupAdmin('${m.id}')" title="设为管理员"><i class="fas fa-user-shield"></i></button>` : ''}
              ${isCurrentUserOwner && isAdmin ? `<button class="group-member-action-btn" onclick="removeGroupAdmin('${m.id}')" title="取消管理员"><i class="fas fa-user-times"></i></button>` : ''}
              ${!isMuted ? `<button class="group-member-action-btn danger" onclick="muteGroupMember('${m.id}')" title="禁言"><i class="fas fa-ban"></i></button>` : `<button class="group-member-action-btn" onclick="unmuteGroupMember('${m.id}')" title="解除禁言"><i class="fas fa-comment"></i></button>`}
              <button class="group-member-action-btn danger" onclick="removeGroupMember('${m.id}')" title="移除成员"><i class="fas fa-user-minus"></i></button>
            </div>
          `;
        }

        // 禁言状态
        let statusHtml = `<div class="group-member-status ${m.online ? 'online' : 'offline'}">${m.online ? '在线' : '离线'}</div>`;
        if (isMuted) {
          statusHtml += `<div class="group-member-muted"><i class="fas fa-ban"></i> 已禁言</div>`;
        }

        $memberList.append(`
          <li class="group-member-item" data-user-id="${m.id}">
            <div class="avatar group-info-avatar-item${memberFrame ? ` avatar-frame-${memberFrame}` : ''}">${avatarHtml}</div>
            <div class="group-member-info">
              <div class="group-member-name">${nameHtml}</div>
              ${statusHtml}
            </div>
            ${actionsHtml}
          </li>
        `);
      });
      $('#group-info-modal').removeClass('hidden');
    }
  });
}

function submitRenameGroup() {
  const name = $('#group-rename-input').val().trim();
  if (!name) { showToast('群名不能为空', 'warning'); return; }
  GroupsApi.rename(
    { userId: currentUser.id, groupId: currentGroup.id, name: name },
    {
      success: function(res) {
        if (res.success) {
          $('#group-info-rename-area').addClass('hidden');
          $('#group-info-name-display').text(name);
          if (currentGroup) {
            currentGroup.name = name;
            $('#custom-group-name').text(name);
            $('#cg-settings-menu-subtitle').text(name);
          }
          showToast('群名已更新', 'success');
        } else { showToast(res.message || '修改失败', 'error'); }
      }
    }
  );
}

function leaveCurrentGroup() {
  if (!currentGroup) return;
  const isOwner = currentGroup.ownerId === currentUser.id;
  const msg = isOwner ? `你是群主，退出将解散群聊「${currentGroup.name}」，确定吗？` : `确定退出群聊「${currentGroup.name}」吗？`;
  showConfirmDialog(msg, function() {
    GroupsApi.leave(
      { userId: currentUser.id, groupId: currentGroup.id },
      {
        success: function(res) {
          if (res.success) {
            showToast(res.message, 'success');
            myGroups = myGroups.filter(g => g.id !== currentGroup.id);
            renderGroupList();
            currentGroup = null;
            $('#custom-group-chat-container').addClass('hidden');
            $('#welcome-screen').removeClass('hidden');
            $('#cg-settings-menu-subtitle').text('快捷操作');
          } else { showToast(res.message || '操作失败', 'error'); }
        }
      }
    );
  });
}

// ==================== 群管理功能 ====================

// 设置管理员
function setGroupAdmin(memberId) {
  if (!currentGroup) return;
  showConfirmDialog('确定将该成员设为管理员吗？', function() {
    GroupsApi.setAdmin(
      { userId: currentUser.id, groupId: currentGroup.id, memberId: memberId },
      {
        success: function(res) {
          if (res.success) {
            showToast('已设为管理员', 'success');
            openGroupInfo(); // 刷新群详情
          } else {
            showToast(res.message || '操作失败', 'error');
          }
        }
      }
    );
  });
}

// 取消管理员
function removeGroupAdmin(memberId) {
  if (!currentGroup) return;
  showConfirmDialog('确定取消该成员的管理员身份吗？', function() {
    GroupsApi.removeAdmin(
      { userId: currentUser.id, groupId: currentGroup.id, memberId: memberId },
      {
        success: function(res) {
          if (res.success) {
            showToast('已取消管理员', 'success');
            openGroupInfo(); // 刷新群详情
          } else {
            showToast(res.message || '操作失败', 'error');
          }
        }
      }
    );
  });
}

// 禁言成员
function muteGroupMember(memberId) {
  if (!currentGroup) return;
  showConfirmDialog('确定禁言该成员吗？', function() {
    GroupsApi.mute(
      { userId: currentUser.id, groupId: currentGroup.id, memberId: memberId },
      {
        success: function(res) {
          if (res.success) {
            showToast('已禁言该成员', 'success');
            openGroupInfo(); // 刷新群详情
          } else {
            showToast(res.message || '操作失败', 'error');
          }
        }
      }
    );
  });
}

// 解除禁言
function unmuteGroupMember(memberId) {
  if (!currentGroup) return;
  showConfirmDialog('确定解除该成员的禁言吗？', function() {
    GroupsApi.unmute(
      { userId: currentUser.id, groupId: currentGroup.id, memberId: memberId },
      {
        success: function(res) {
          if (res.success) {
            showToast('已解除禁言', 'success');
            openGroupInfo(); // 刷新群详情
          } else {
            showToast(res.message || '操作失败', 'error');
          }
        }
      }
    );
  });
}

// 移除成员
function removeGroupMember(memberId) {
  if (!currentGroup) return;
  showConfirmDialog('确定将该成员移出群聊吗？', function() {
    GroupsApi.removeMember(
      { userId: currentUser.id, groupId: currentGroup.id, memberId: memberId },
      {
        success: function(res) {
          if (res.success) {
            showToast('已移除该成员', 'success');
            openGroupInfo(); // 刷新群详情
          } else {
            showToast(res.message || '操作失败', 'error');
          }
        }
      }
    );
  });
}

// ==================== 通用消息搜索系统 ====================
let msgSearchMatches = [];
let msgSearchCurrent = -1;

// 每个搜索栏对应的消息容器
const SEARCH_BAR_MAP = {
  '#msg-search-bar':    '#messages-container',
  '#hall-search-bar':   '#group-messages-container',
  '#cg-search-bar':     '#custom-group-messages-container'
};

function getContainerForBar($bar) {
  const id = '#' + $bar.attr('id');
  return $(SEARCH_BAR_MAP[id] || '#messages-container');
}

function toggleSearchBar(barSel, containerSel) {
  const $bar = $(barSel);
  const isHidden = $bar.hasClass('hidden');
  $('.msg-search-bar').not($bar).each(function() {
    clearSearch($(this));
    $(this).addClass('hidden');
  });
  if (isHidden) {
    $bar.removeClass('hidden');
    $bar.find('.search-bar-input').focus();
  } else {
    clearSearch($bar);
    $bar.addClass('hidden');
  }
}

/** 消息类型（DOM）：用于搜索分类 */
function getMsgSearchType($msg) {
  if ($msg.hasClass('vote-message')) return 'vote';
  if ($msg.find('.merged-forward-card').length) return 'merged_forward';
  if ($msg.find('.red-packet-content, .red-packet-card').length) return 'redpacket';
  if ($msg.find('.monopoly-invite-card').length) return 'monopoly';
  if ($msg.find('.message-video').length) return 'video';
  if ($msg.find('.message-image').length) return 'image';
  if ($msg.find('.message-file').length) return 'file';
  return 'text';
}

function msgSearchPassesTypeFilter(msgType, tabType) {
  if (tabType === 'all') return true;
  if (tabType === 'text') return msgType === 'text';
  if (tabType === 'image') return msgType === 'image';
  if (tabType === 'file') return msgType === 'file';
  if (tabType === 'video') return msgType === 'video';
  if (tabType === 'extra') {
    return ['vote', 'merged_forward', 'redpacket', 'monopoly'].indexOf(msgType) !== -1;
  }
  return true;
}

/** 可检索文本：发送者 + 气泡全文 + 类型提示词（红包/投票等） */
function buildMessageSearchHaystack($msg, msgType) {
  const chunks = [];
  const sender = $msg.find('.message-sender').first().text().trim();
  if (sender) chunks.push(sender);
  const imgAlt = ($msg.find('.message-image').attr('alt') || '').trim();
  if (imgAlt) chunks.push(imgAlt);
  const $bubble = $msg.find('.message-bubble, .message-content-no-bubble').first();
  if ($bubble.length) {
    const t = $bubble.text().replace(/\s+/g, ' ').trim();
    if (t) chunks.push(t);
  }
  if (msgType === 'vote') chunks.push('投票');
  if (msgType === 'merged_forward') chunks.push('聊天记录');
  if (msgType === 'redpacket') chunks.push('红包');
  if (msgType === 'monopoly') chunks.push('大富翁');
  if (msgType === 'video') chunks.push('视频');
  if (msgType === 'image') chunks.push('图片');
  if (msgType === 'file') chunks.push('文件');
  return chunks.join(' ').toLowerCase();
}

/** 空格分隔多词，全部包含即命中（AND） */
function msgSearchKeywordsMatch(keywordRaw, haystackLower) {
  if (!keywordRaw.trim()) return true;
  const parts = keywordRaw.toLowerCase().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return true;
  return parts.every(function(p) { return haystackLower.includes(p); });
}

/** 本地日历日 → 当天 0 点 / 23:59:59.999；开始晚于结束时自动对调 */
function getSearchDateRangeMs($bar) {
  let fromStr = $bar.find('.search-date-from').val();
  let toStr = $bar.find('.search-date-to').val();
  if (!fromStr && !toStr) return { start: null, end: null };
  if (fromStr && toStr && fromStr > toStr) {
    const t = fromStr;
    fromStr = toStr;
    toStr = t;
  }
  return {
    start: fromStr ? new Date(fromStr + 'T00:00:00').getTime() : null,
    end: toStr ? new Date(toStr + 'T23:59:59.999').getTime() : null
  };
}

function msgSearchPassesDateRange(ts, rangeStart, rangeEnd) {
  if (rangeStart == null && rangeEnd == null) return true;
  if (!ts || ts <= 0) return false;
  if (rangeStart != null && ts < rangeStart) return false;
  if (rangeEnd != null && ts > rangeEnd) return false;
  return true;
}

function doSearchInBar($bar) {
  const $container = getContainerForBar($bar);
  const keywordRaw = $bar.find('.search-bar-input').val().trim();
  const type = $bar.find('.search-tab.active').data('type') || 'all';
  const $countEl = $bar.find('.search-bar-count');
  const dateRange = getSearchDateRangeMs($bar);
  const hasDateFilter = dateRange.start != null || dateRange.end != null;

  $container.find('.msg-search-highlight, .msg-search-current').removeClass('msg-search-highlight msg-search-current');
  $container.find('.message-bubble, .message-content-no-bubble').each(function() {
    clearSearchHighlightInBubble($(this));
  });
  msgSearchMatches = [];
  msgSearchCurrent = -1;

  if (!keywordRaw && type === 'all' && !hasDateFilter) {
    $countEl.text('');
    return;
  }

  const $messages = $container.find('.message');
  $messages.each(function() {
    const $msg = $(this);
    const msgType = getMsgSearchType($msg);
    if (!msgSearchPassesTypeFilter(msgType, type)) return;

    const ts = parseInt($msg.attr('data-timestamp') || '0', 10);
    if (!msgSearchPassesDateRange(ts, dateRange.start, dateRange.end)) return;

    const haystack = buildMessageSearchHaystack($msg, msgType);
    let matched = false;
    if (keywordRaw) {
      matched = msgSearchKeywordsMatch(keywordRaw, haystack);
    } else {
      matched = true;
    }

    if (matched) {
      const $bubble = $msg.find('.message-bubble, .message-content-no-bubble').first();
      if (!$bubble.length) return;
      $bubble.addClass('msg-search-highlight');
      if (keywordRaw && msgType === 'text') {
        highlightSearchInBubble($bubble, keywordRaw);
      }
      msgSearchMatches.push($bubble[0]);
    }
  });

  if (msgSearchMatches.length === 0) {
    $countEl.text('无结果');
    return;
  }
  msgSearchCurrent = 0;
  scrollToSearchMatch($container, $countEl);
}

function navigateSearch($bar, dir) {
  if (msgSearchMatches.length === 0) return;
  const $container = getContainerForBar($bar);
  const $countEl = $bar.find('.search-bar-count');
  msgSearchCurrent = (msgSearchCurrent + dir + msgSearchMatches.length) % msgSearchMatches.length;
  scrollToSearchMatch($container, $countEl);
}

function scrollToSearchMatch($container, $countEl) {
  $('.msg-search-current').removeClass('msg-search-current');
  const $el = $(msgSearchMatches[msgSearchCurrent]);
  $el.addClass('msg-search-current');
  const $row = $el.closest('.message');
  const target = $row.length ? $row[0] : $el[0];
  if (target && typeof target.scrollIntoView === 'function') {
    try {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (e) {
      const elTop = $row.offset().top - $container.offset().top + $container.scrollTop();
      $container.animate({ scrollTop: elTop - 80 }, 200);
    }
  }
  if (msgSearchMatches.length > 0) {
    $countEl.text(`${msgSearchCurrent + 1} / ${msgSearchMatches.length}`);
  }
}

function clearSearch($bar) {
  const $container = getContainerForBar($bar);
  // 清除高亮样式
  $container.find('.msg-search-highlight, .msg-search-current').removeClass('msg-search-highlight msg-search-current');
  // 清除文字高亮
  $container.find('.message-bubble, .message-content-no-bubble').each(function() {
    clearSearchHighlightInBubble($(this));
  });
  $bar.find('.search-bar-input').val('');
  $bar.find('.search-date-from, .search-date-to').val('');
  $bar.find('.search-bar-count').text('');
  $bar.find('.search-tab').removeClass('active');
  $bar.find('.search-tab[data-type="all"]').addClass('active');
  msgSearchMatches = [];
  msgSearchCurrent = -1;
}

// 兼容旧函数名（部分地方可能调用）
function doMsgSearch() { doSearchInBar($('#msg-search-bar')); }
function clearMsgSearch() { clearSearch($('#msg-search-bar')); }
function clearMsgSearchHighlights() { clearSearch($('#msg-search-bar')); }
function navigateMsgSearch(dir) { navigateSearch($('#msg-search-bar'), dir); }

// ==================== @成员面板 ====================
function openAtMemberPanel() {
  if (!currentGroup) return;
  const $panel = $('#at-member-panel');

  // 如果已有 memberDetails 直接渲染，否则先拉取
  if (currentGroup.memberDetails && currentGroup.memberDetails.length > 0) {
    renderAtPanel(currentGroup.memberDetails, $panel);
  } else {
    GroupsApi.getInfo(currentGroup.id, {
      success: function(res) {
        if (res.success) {
          currentGroup.memberDetails = res.group.memberDetails;
          renderAtPanel(currentGroup.memberDetails, $panel);
        } else {
          showToast('无法获取成员列表', 'error');
        }
      }
    });
  }
}

function renderAtPanel(memberDetails, $panel) {
  $panel.empty();
  // 顶部：@全体成员
  $panel.append(`
    <div class="at-member-item at-all-item" data-name="全体成员">
      <div class="at-member-avatar"><i class="fas fa-users"></i></div>
      <span>全体成员</span>
    </div>
  `);
  const others = memberDetails.filter(m => m.id !== currentUser.id);
  others.forEach(function(m) {
    const name = m.nickname || m.username || '';
    const avatarHtml = m.avatar
      ? `<img src="${m.avatar}" alt="">`
      : `<i class="fas fa-user-circle"></i>`;
    $panel.append(`
      <div class="at-member-item" data-name="${escapeHtml(name)}" data-id="${m.id}">
        <div class="at-member-avatar">${avatarHtml}</div>
        <span>${escapeHtml(name)}</span>
      </div>
    `);
  });

  $panel.removeClass('hidden');
}

// ==================== 用户大厅 @ 面板 ====================
function openGroupAtPanel() {
  const $panel = $('#group-at-member-panel');
  $panel.empty();
  // 顶部：@全体成员
  $panel.append(`
    <div class="at-member-item at-all-item group-at-member-item" data-name="全体成员">
      <div class="at-member-avatar"><i class="fas fa-users"></i></div>
      <span>全体成员</span>
    </div>
  `);
  // 排除自己，在线排前面，离线排后面
  const others = allUsers.filter(u => u.id !== currentUser.id);
  const onlineList = others.filter(u => u.online);
  const offlineList = others.filter(u => !u.online);
  const list = [...onlineList, ...offlineList];
  if (list.length === 0 && $panel.children().length <= 1) { showToast('暂无其他用户', 'info'); return; }
  list.forEach(function(u) {
    const name = u.nickname || u.username;
    const avatarHtml = u.avatar ? `<img src="${u.avatar}" alt="">` : `<i class="fas fa-user-circle"></i>`;
    $panel.append(`
      <div class="at-member-item group-at-member-item${u.online ? '' : ' at-offline'}" data-name="${escapeHtml(name)}">
        <div class="at-member-avatar">${avatarHtml}</div>
        <span>${escapeHtml(name)}</span>
        ${u.online ? '<span class="at-online-dot"></span>' : ''}
      </div>
    `);
  });
  $panel.removeClass('hidden');
}

// ==================== @提醒条 ====================
// 更新侧边栏@角标
function updateAtBadge(which) {
  if (which === 'hall') {
    const alerts = pendingAtAlerts['hall'];
    const $badge = $('#group-at-badge');
    if (alerts.length > 0) {
      const latest = alerts[alerts.length - 1];
      const label = latest.senderName ? `${latest.senderName}@了你` : '@了你';
      $badge.text(label).removeClass('hidden');
    } else {
      $badge.addClass('hidden');
    }
  } else {
    // 自建群：遍历所有有@的群，逐一更新侧边栏条目的@角标
    // 直接调renderGroupList重新渲染，保证角标和未读数字都正确
    renderGroupList();
  }
}

function showAtAlert(which, messageId, senderName, groupId) {
  // 检查用户是否当前就在被@的聊天页面
  const isCurrentChat = which === 'hall' 
    ? (currentChatType === 'hall' && isInGroupChat)
    : (currentChatType === 'group' && currentGroup && currentGroup.id === groupId);
  
  if (isCurrentChat) {
    // 用户当前就在被@的聊天页面，直接滚动到消息位置并高亮，不显示提醒
    const $container = which === 'cg'
      ? $('#custom-group-messages-container')
      : $('#group-messages-container');
    const $msg = $container.find(`[data-message-id="${messageId}"]`);
    
    if ($msg.length) {
      // 消息已存在，滚动到消息位置并高亮
      const top = $msg.offset().top - $container.offset().top + $container.scrollTop();
      $container.animate({ scrollTop: top - 60 }, 300);
      const $bubble = $msg.find('.message-bubble');
      if ($bubble.length) {
        $bubble.addClass('at-highlight');
        setTimeout(() => $bubble.removeClass('at-highlight'), 3000);
      }
    } else {
      // 消息尚未渲染（可能是新消息），添加到待处理队列，标记为自动清除
      if (which === 'cg') {
        pendingAtAlerts['cg'].push({ messageId, senderName, groupId: groupId || (currentGroup && currentGroup.id), autoClear: true });
      } else {
        pendingAtAlerts['hall'].push({ messageId, senderName, autoClear: true });
      }
    }
    return;
  }
  
  if (which === 'cg') {
    // 检查是否已存在相同的 messageId，防止重复计数
    const exists = pendingAtAlerts['cg'].some(a => a.messageId === messageId);
    if (exists) return; // 已存在则不再添加
    
    pendingAtAlerts['cg'].push({ messageId, senderName, groupId: groupId || (currentGroup && currentGroup.id) });
    const count = pendingAtAlerts['cg'].length;
    const extra = count > 1 ? `（共 ${count} 条）` : '';
    $('#cg-at-alert-text').text(`${senderName} @了你 ${extra}`);
    $('#cg-at-alert').removeClass('hidden');
    $('#cg-at-pill-count').text(count);
  } else {
    // 检查是否已存在相同的 messageId，防止重复计数
    const exists = pendingAtAlerts['hall'].some(a => a.messageId === messageId);
    if (exists) return; // 已存在则不再添加
    
    pendingAtAlerts['hall'].push({ messageId, senderName });
    const count = pendingAtAlerts['hall'].length;
    const extra = count > 1 ? `（共 ${count} 条）` : '';
    $('#hall-at-alert-text').text(`${senderName} @了你 ${extra}`);
    $('#hall-at-alert').removeClass('hidden');
    $('#hall-at-pill-count').text(count);
  }
  updateAtBadge(which);
}

// 检查并自动清除可视区域内的@提醒
function autoClearVisibleAtAlerts(which) {
  const $container = which === 'cg'
    ? $('#custom-group-messages-container')
    : $('#group-messages-container');
  
  if (!$container.length) return;
  
  const containerTop = $container.scrollTop();
  const containerBottom = containerTop + $container.height();
  
  const alerts = which === 'cg' ? pendingAtAlerts['cg'] : pendingAtAlerts['hall'];
  const visibleAlerts = [];
  
  alerts.forEach((alert, index) => {
    const $msg = $container.find(`[data-message-id="${alert.messageId}"]`);
    if ($msg.length) {
      const msgTop = $msg.offset().top - $container.offset().top + $container.scrollTop();
      const msgBottom = msgTop + $msg.height();
      
      // 检查消息是否在可视区域内（考虑一些边距）
      if (msgTop >= containerTop - 50 && msgBottom <= containerBottom + 50) {
        visibleAlerts.push(index);
        // 高亮消息
        const $bubble = $msg.find('.message-bubble');
        if ($bubble.length && !$bubble.hasClass('at-highlight')) {
          $bubble.addClass('at-highlight');
          setTimeout(() => $bubble.removeClass('at-highlight'), 3000);
        }
      }
    }
  });
  
  // 从后往前删除，避免索引变化
  if (visibleAlerts.length > 0) {
    for (let i = visibleAlerts.length - 1; i >= 0; i--) {
      alerts.splice(visibleAlerts[i], 1);
    }
    
    // 更新UI
    if (alerts.length === 0) {
      if (which === 'cg') {
        $('#cg-at-alert').addClass('hidden');
        $('#cg-at-pill').addClass('hidden');
      } else {
        $('#hall-at-alert').addClass('hidden');
        $('#hall-at-pill').addClass('hidden');
      }
    } else {
      const first = alerts[0];
      const extra = alerts.length > 1 ? `（还有 ${alerts.length - 1} 条）` : '';
      if (which === 'cg') {
        $('#cg-at-alert-text').text(`${first.senderName} @了你 ${extra}`);
        $('#cg-at-pill-count').text(alerts.length);
      } else {
        $('#hall-at-alert-text').text(`${first.senderName} @了你 ${extra}`);
        $('#hall-at-pill-count').text(alerts.length);
      }
    }
    updateAtBadge(which);
  }
}

// ==================== 加载用户勋章等级 ====================
function loadMyBadgeLevel() {
  if (!currentUser) return;
  ProfileApi.get(currentUser.id, {
    viewerId: currentUser.id,
    success: function(res) {
      if (!res.success) return;
      const likeCount = res.user.likeCount || 0;
      // 更新currentUser的likeCount
      if (currentUser) {
        currentUser.likeCount = likeCount;
        currentUser.godFrame = res.user.godFrame || '';
        window.currentUser = currentUser;
        localStorage.setItem('currentUser', JSON.stringify(currentUser));
      }
      const badge = getBadge(likeCount);
      const newLevel = BADGES.indexOf(badge);
      const isNowGod = newLevel === 9;

      // 用 localStorage 标记是否已广播，防止每次刷新重复触发
      const godKey = `god_announced_${currentUser.id}`;
      const alreadyAnnounced = localStorage.getItem(godKey) === '1';
      if (isNowGod && !alreadyAnnounced) {
        broadcastGodArrival();
        localStorage.setItem(godKey, '1');
      }

      myBadgeLevel = newLevel;
      applyGodEffectToSidebar();

      // 更新顶级用户按钮显示状态
      updateGodOnlyButtonsVisibility();
      
      // 顶级用户应用设置
      if (isNowGod) {
        applyGodSettings();
        // 自己上线也播放出场特效（仅第一次）
        if (!window._godEntranceSelfDone) {
          window._godEntranceSelfDone = true;
          // 优先使用商城系统的入场特效，明确卸下时(null)不再回退到旧数据
          let myEntrance = '';
          if (userEquippedEffects.entrance !== undefined) {
            myEntrance = userEquippedEffects.entrance || '';
          } else {
            myEntrance = localStorage.getItem(`god_entrance_${currentUser.id}`) || '';
          }
          const myName = currentUser.nickname || currentUser.username;
          if (myEntrance) {
            setTimeout(() => showGodEntranceBanner(myName, myEntrance, currentUser.avatar || ''), 1200);
          }
        }
      } else {
        $('.god-only-btn').addClass('hidden');
      }
    }
  });
}

function broadcastGodArrival() {
  if (!socket) return;
  socket.emit('send_group_message', {
    from: currentUser.id,
    content: `🎖️ 【神话降临】${currentUser.nickname || currentUser.username} 已荣获「微聊宇宙至高无上永恒传说级别绝世无双大神」称号，全体膜拜！🎖️`,
    type: 'text'
  });
}

function applyGodEffectToSidebar() {
  const $nick = $('#current-nickname');
  
  // 获取装备状态：优先使用商城系统，明确卸下时(null)不再回退到旧数据
  let hasFrame = false, hasTheme = false;
  
  if (userEquippedEffects.frame !== undefined) {
    hasFrame = !!userEquippedEffects.frame;
  } else {
    hasFrame = !!localStorage.getItem(`god_frame_${currentUser.id}`);
  }
  
  if (userEquippedEffects.theme !== undefined) {
    hasTheme = !!userEquippedEffects.theme;
  } else {
    hasTheme = !!localStorage.getItem(`god_bg_${currentUser.id}`);
  }
  
  // 如果装备了头像框或主题，显示特殊昵称样式
  if (hasFrame || hasTheme) {
    $nick.addClass('god-nickname');
  } else {
    $nick.removeClass('god-nickname');
  }
}

// ==================== 出场横幅 ====================
function showGodEntranceBanner(nickname, entrance, avatarUrl) {
  const effectMap = { 
    fireworks: '🎆 烟花出场', 
    confetti: '🎊 彩带出场', 
    thunder: '⚡ 雷霆出场',
    spaceship: '🚀 星际战舰',
    castle: '🏰 天空之城',
    galaxy: '🌌 星河漫步',
    '': '✨ 闪耀出场' 
  };
  const effectText = effectMap[entrance] || '✨ 闪耀出场';

  $('#god-entrance-name').text(nickname);
  $('#god-entrance-effect').text(effectText);

  // 头像
  if (avatarUrl) {
    $('#god-entrance-avatar-img').attr('src', avatarUrl).show();
    $('#god-entrance-avatar-fallback').hide();
  } else {
    $('#god-entrance-avatar-img').hide();
    $('#god-entrance-avatar-fallback').show();
  }

  const $banner = $('#god-entrance-banner');
  $banner.removeClass('hidden god-entrance-out');

  if (entrance === 'fireworks') launchFireworks(10);
  else if (entrance === 'confetti') launchConfetti();
  else if (entrance === 'thunder') launchLightning();
  else if (entrance === 'spaceship') launchSpaceshipEffect();
  else if (entrance === 'castle') launchCastleEffect();
  else if (entrance === 'galaxy') launchGalaxyEffect();
  else launchFireworks(5);

  clearTimeout(window._bannerTimer);
  window._bannerTimer = setTimeout(() => {
    $banner.addClass('god-entrance-out');
    setTimeout(() => $banner.addClass('hidden'), 400);
  }, 5000);
}

// 群聊内用户入场：跑马灯 + 特效
// 触发群聊入场特效（只要有装备的入场特效就播放，不再限制顶级用户）
function triggerGodGroupEntrance(groupId, groupType) {
  if (!currentUser || !socket) return;
  
  // 防重复触发 - 同一个群短时间内只触发一次
  const entranceKey = `god_entrance_done_${groupType}_${groupId || 'hall'}`;
  if (window[entranceKey]) return;
  window[entranceKey] = true;
  setTimeout(() => { window[entranceKey] = false; }, 10000); // 10秒内不重复触发

  // 获取入场特效：优先使用商城系统，明确卸下时(null)不再回退到旧数据
  let myEntrance = '';
  if (userEquippedEffects.entrance !== undefined) {
    // 商城系统已加载，使用商城系统的值（包括null表示卸下）
    myEntrance = userEquippedEffects.entrance || '';
  } else {
    // 商城系统未加载，回退到旧数据兼容
    myEntrance = localStorage.getItem(`god_entrance_${currentUser.id}`) || '';
  }
  
  // 没有装备入场特效则不播放
  if (!myEntrance) return;
  
  const myName = currentUser.nickname || currentUser.username;
  const myAvatar = currentUser.avatar || '';

  // 广播给群内其他成员（无论自己是否开启显示，都要广播给他人）
  socket.emit('god_group_enter', { userId: currentUser.id, groupId, groupType, entrance: myEntrance });

  // 检查自己是否开启了群聊入场特效显示（只影响自己看不看得到，不影响广播）
  const groupEntranceOn = localStorage.getItem(`god_group_entrance_${currentUser.id}`) === '1';
  if (!groupEntranceOn) return;

  // 自己直接播放（强制 inSameChat=true，延迟等界面切换完成）
  setTimeout(() => {
    showGodGroupEntrance(myName, myEntrance, groupId, groupType, myAvatar);
  }, 400);
}

function showGodGroupEntrance(nickname, entrance, groupId, groupType, avatar) {
  // 只有接收方当前正在同一群聊界面才触发
  let inSameChat = false;
  if (groupType === 'hall') {
    inSameChat = !$('#group-chat-container').hasClass('hidden');
  } else {
    inSameChat = !$('#custom-group-chat-container').hasClass('hidden')
      && currentGroup != null
      && currentGroup.id === groupId;
  }
  if (!inSameChat) return;

  const effectMap = { 
    fireworks: '🎆 烟花出场', 
    confetti: '🎊 彩带出场', 
    thunder: '⚡ 雷霆出场',
    spaceship: '🚀 星际战舰',
    castle: '🏰 天空之城',
    galaxy: '🌌 星河漫步',
    '': '✨ 闪耀出场' 
  };
  const effectText = effectMap[entrance] || '✨ 闪耀出场';
  const cardId = groupType === 'hall' ? '#hall-entrance-card' : '#cg-entrance-card';

  const avatarHtml = avatar
    ? `<img src="${avatar}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" onerror="this.style.display='none'">`
    : `<i class="fas fa-crown" style="font-size:18px;color:#fff"></i>`;

  $(cardId).html(`
    <div class="god-group-card-inner">
      <div class="god-group-card-avatar">${avatarHtml}</div>
      <div class="god-group-card-body">
        <div class="god-group-card-name">${escapeHtml(nickname)}</div>
        <div class="god-group-card-label">绝世无双大神 · 驾临本群</div>
        <div class="god-group-card-effect">${effectText}</div>
      </div>
      <div class="god-group-card-crown">👑</div>
    </div>
  `).removeClass('hidden god-group-card-out');

  clearTimeout(window[`_groupCard_${groupType}`]);
  window[`_groupCard_${groupType}`] = setTimeout(() => {
    $(cardId).addClass('god-group-card-out');
    setTimeout(() => $(cardId).addClass('hidden'), 400);
  }, 5000);

  // 出场特效
  if (entrance === 'fireworks') launchFireworks(8);
  else if (entrance === 'confetti') launchConfetti();
  else if (entrance === 'thunder') launchLightning();
  else if (entrance === 'spaceship') launchSpaceshipEffect();
  else if (entrance === 'castle') launchCastleEffect();
  else if (entrance === 'galaxy') launchGalaxyEffect();
  else launchFireworks(5);
}

// ==================== 互动特效（完全重写） ====================

function sendInteractEffect(effect) {
  if (!currentFriend || !socket) return;
  socket.emit('send_interact_effect', { from: currentUser.id, to: currentFriend.id, effect });
  showToast(`已向对方发送「${getEffectName(effect)}」特效 ✨`, 'success');
  // 自己也体验一下
  runEffect(effect);
}

function playInteractEffect(effect, fromName) {
  showToast(`${fromName} 向你发送了「${getEffectName(effect)}」特效！`, 'info');
  runEffect(effect);
}

function runEffect(effect) {
  if (effect === 'shake') shakeWindow();
  else if (effect === 'fireworks') launchFireworks(10);
  else if (effect === 'heart') launchHearts();
  else if (effect === 'lightning') launchLightning();
  else if (effect === 'poop') launchPoopAttack();
  else if (effect === 'bomb') launchBombAttack();
}

function getEffectName(e) {
  return {
    shake: '窗口抖动', fireworks: '烟花爆炸',
    heart: '爱心雨', lightning: '闪电冲击',
    poop: '大便攻击', bomb: '炸弹攻击'
  }[e] || e;
}

// 窗口抖动 - 对chat-area做动画更可靠
function shakeWindow() {
  const el = document.getElementById('main-app');
  el.style.animation = 'none';
  el.offsetHeight; // 强制重排
  el.style.animation = 'shakeAnim 0.8s cubic-bezier(.36,.07,.19,.97)';
  setTimeout(() => { el.style.animation = ''; }, 850);
}

// 烟花 - 纯JS实现，不依赖CSS变量
function launchFireworks(count) {
  for (let i = 0; i < (count || 6); i++) {
    setTimeout(() => burstFirework(), i * 220);
  }
}

function burstFirework() {
  const cx = 80 + Math.random() * (window.innerWidth - 160);
  const cy = 60 + Math.random() * (window.innerHeight * 0.5);
  const colors = ['#ff0080','#ff8c00','#ffe000','#00fa9a','#00bfff','#ff69b4','#ffffff','#c8ff00'];
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    const dist = 50 + Math.random() * 90;
    const tx = Math.cos(angle) * dist;
    const ty = Math.sin(angle) * dist;
    const el = document.createElement('div');
    el.style.cssText = `
      position:fixed; left:${cx}px; top:${cy}px;
      width:${6 + Math.random()*6}px; height:${6 + Math.random()*6}px;
      border-radius:50%; pointer-events:none; z-index:9999;
      background:${colors[Math.floor(Math.random()*colors.length)]};
      box-shadow:0 0 6px 2px currentColor;
      transition: transform 0.8s ease-out, opacity 0.8s ease-out;
    `;
    document.body.appendChild(el);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.style.transform = `translate(${tx}px,${ty}px) scale(0)`;
        el.style.opacity = '0';
      });
    });
    setTimeout(() => el.remove(), 900);
  }
}

// 爱心雨 - 纯JS实现
function launchHearts() {
  for (let i = 0; i < 35; i++) {
    setTimeout(() => dropHeart(), i * 70);
  }
}

function dropHeart() {
  const x = Math.random() * window.innerWidth;
  const el = document.createElement('div');
  const size = 18 + Math.random() * 18;
  const dur = 1800 + Math.random() * 1200;
  el.style.cssText = `
    position:fixed; left:${x}px; top:-40px;
    font-size:${size}px; pointer-events:none; z-index:9999;
    transition: transform ${dur}ms linear, opacity 0.3s ease ${dur-300}ms;
    user-select:none;
  `;
  el.textContent = ['❤️','💕','💖','💗','💓'][Math.floor(Math.random()*5)];
  document.body.appendChild(el);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.style.transform = `translateY(${window.innerHeight + 60}px) rotate(${-20+Math.random()*40}deg)`;
      el.style.opacity = '0';
    });
  });
  setTimeout(() => el.remove(), dur + 400);
}

// 闪电冲击 - 屏幕闪白
function launchLightning() {
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed; inset:0; pointer-events:none; z-index:9998;
    background:rgba(180,210,255,0);
  `;
  document.body.appendChild(el);
  let flashes = 0;
  const iv = setInterval(() => {
    el.style.background = flashes % 2 === 0
      ? 'rgba(180,210,255,0.5)' : 'rgba(255,255,255,0)';
    flashes++;
    if (flashes >= 8) { clearInterval(iv); el.remove(); }
  }, 70);
}

// 彩带 - 出场特效用
function launchConfetti() {
  for (let i = 0; i < 80; i++) {
    setTimeout(() => dropConfetti(), i * 30);
  }
}

function dropConfetti() {
  const x = Math.random() * window.innerWidth;
  const el = document.createElement('div');
  const hue = Math.floor(Math.random() * 360);
  const size = 7 + Math.random() * 7;
  const dur = 1500 + Math.random() * 1500;
  el.style.cssText = `
    position:fixed; left:${x}px; top:-20px;
    width:${size}px; height:${size * 0.6}px;
    background:hsl(${hue},85%,60%); border-radius:2px;
    pointer-events:none; z-index:9999;
    transition: transform ${dur}ms linear, opacity 0.4s ease ${dur-400}ms;
  `;
  document.body.appendChild(el);
  const rotation = -180 + Math.random() * 360;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.style.transform = `translateY(${window.innerHeight + 40}px) rotate(${rotation}deg)`;
      el.style.opacity = '0';
    });
  });
  setTimeout(() => el.remove(), dur + 500);
}

// 出场特效（自己上线时本地播放）
function playEntranceEffect(effect) {
  if (effect === 'fireworks') launchFireworks(8);
  else if (effect === 'confetti') launchConfetti();
  else if (effect === 'thunder') launchLightning();
  else if (effect === 'spaceship') launchSpaceshipEffect();
  else if (effect === 'castle') launchCastleEffect();
  else if (effect === 'galaxy') launchGalaxyEffect();
  else launchFireworks(5);
}

// ==================== 三个新的顶级出场特效 ====================

// 🚀 星际战舰 - 参考直播平台的宇宙飞船礼物特效
function launchSpaceshipEffect() {
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden;';
  document.body.appendChild(container);
  
  const centerX = window.innerWidth / 2;
  const startY = window.innerHeight + 200;
  const endY = 100;
  
  // 背景光晕
  const glow = document.createElement('div');
  glow.style.cssText = `
    position:absolute;left:${centerX - 200}px;top:0;
    width:400px;height:100%;
    background:radial-gradient(ellipse at center, rgba(0,150,255,0.15) 0%, transparent 70%);
    opacity:0;
    transition:opacity 0.5s ease;
  `;
  container.appendChild(glow);
  
  // 战舰主体容器
  const ship = document.createElement('div');
  ship.style.cssText = `
    position:absolute;left:${centerX}px;top:${startY}px;
    transform:translateX(-50%);
    opacity:0;
  `;
  container.appendChild(ship);
  
  // 战舰主体 - 使用CSS绘制科技感飞船
  const hull = document.createElement('div');
  hull.style.cssText = `
    position:relative;
    width:120px;height:200px;
    background:linear-gradient(180deg, 
      #1a1a2e 0%, 
      #16213e 30%, 
      #0f3460 50%, 
      #16213e 70%, 
      #1a1a2e 100%);
    clip-path:polygon(50% 0%, 100% 40%, 85% 100%, 15% 100%, 0% 40%);
    box-shadow:
      0 0 30px rgba(0,200,255,0.5),
      inset 0 0 20px rgba(0,200,255,0.2),
      0 0 60px rgba(0,150,255,0.3);
  `;
  ship.appendChild(hull);
  
  // 驾驶舱
  const cockpit = document.createElement('div');
  cockpit.style.cssText = `
    position:absolute;left:50%;top:25%;
    transform:translateX(-50%);
    width:40px;height:50px;
    background:radial-gradient(ellipse at 30% 30%, #00ffff, #0099cc, #003366);
    border-radius:50% 50% 40% 40%;
    box-shadow:0 0 20px #00ffff, inset 0 0 10px rgba(255,255,255,0.5);
  `;
  hull.appendChild(cockpit);
  
  // 侧翼
  const leftWing = document.createElement('div');
  leftWing.style.cssText = `
    position:absolute;left:-60px;top:80px;
    width:80px;height:120px;
    background:linear-gradient(135deg, #2d3561, #1a1a2e);
    clip-path:polygon(100% 0%, 100% 100%, 0% 80%);
    box-shadow:0 0 20px rgba(0,200,255,0.3);
  `;
  ship.appendChild(leftWing);
  
  const rightWing = document.createElement('div');
  rightWing.style.cssText = `
    position:absolute;right:-60px;top:80px;
    width:80px;height:120px;
    background:linear-gradient(-135deg, #2d3561, #1a1a2e);
    clip-path:polygon(0% 0%, 100% 80%, 0% 100%);
    box-shadow:0 0 20px rgba(0,200,255,0.3);
  `;
  ship.appendChild(rightWing);
  
  // 引擎发光环
  const engineRing = document.createElement('div');
  engineRing.style.cssText = `
    position:absolute;left:50%;bottom:-20px;
    transform:translateX(-50%);
    width:80px;height:20px;
    background:radial-gradient(ellipse at center, #00ffff 0%, #0099ff 50%, transparent 70%);
    border-radius:50%;
    box-shadow:0 0 40px #00ffff, 0 0 80px #0099ff;
  `;
  ship.appendChild(engineRing);
  
  // 推进器火焰
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const flame = document.createElement('div');
    flame.style.cssText = `
      position:absolute;left:${50 + (i - 1) * 25}%;bottom:-60px;
      transform:translateX(-50%);
      width:${20 + i * 5}px;height:60px;
      background:linear-gradient(180deg, 
        rgba(0,255,255,0.9) 0%, 
        rgba(0,150,255,0.8) 30%, 
        rgba(100,0,255,0.6) 60%, 
        transparent 100%);
      border-radius:0 0 50% 50%;
      filter:blur(3px);
      opacity:0.8;
      animation:flameFlicker 0.1s infinite alternate;
    `;
    ship.appendChild(flame);
    flames.push(flame);
  }
  
  // 添加火焰动画
  const style = document.createElement('style');
  style.textContent = `
    @keyframes flameFlicker {
      0% { transform:translateX(-50%) scaleY(1) scaleX(1); opacity:0.8; }
      100% { transform:translateX(-50%) scaleY(1.2) scaleX(0.9); opacity:1; }
    }
    @keyframes shipFloat {
      0%, 100% { transform:translateX(-50%) translateY(0) rotate(0deg); }
      25% { transform:translateX(-50%) translateY(-5px) rotate(0.5deg); }
      75% { transform:translateX(-50%) translateY(5px) rotate(-0.5deg); }
    }
  `;
  container.appendChild(style);
  
  // 尾迹粒子系统
  const trailParticles = [];
  const createTrailParticle = () => {
    const p = document.createElement('div');
    const size = 4 + Math.random() * 8;
    const hue = 180 + Math.random() * 60; // 青色到蓝色
    p.style.cssText = `
      position:absolute;left:${centerX + (Math.random() - 0.5) * 60}px;
      top:${parseInt(ship.style.top) + 180}px;
      width:${size}px;height:${size}px;
      background:hsl(${hue}, 100%, 70%);
      border-radius:50%;
      box-shadow:0 0 ${size * 2}px hsl(${hue}, 100%, 70%);
      opacity:0.8;
      transition:all 0.8s ease-out;
    `;
    container.appendChild(p);
    
    requestAnimationFrame(() => {
      p.style.transform = `translate(${(Math.random() - 0.5) * 100}px, 150px) scale(0)`;
      p.style.opacity = '0';
    });
    
    setTimeout(() => p.remove(), 800);
  };
  
  // 星星背景
  for (let i = 0; i < 30; i++) {
    const star = document.createElement('div');
    star.style.cssText = `
      position:absolute;left:${Math.random() * window.innerWidth}px;
      top:${Math.random() * window.innerHeight}px;
      width:${2 + Math.random() * 3}px;height:${2 + Math.random() * 3}px;
      background:#fff;
      border-radius:50%;
      box-shadow:0 0 10px #fff;
      opacity:0;
      animation:twinkle ${0.5 + Math.random()}s infinite alternate;
    `;
    container.appendChild(star);
    setTimeout(() => star.style.opacity = Math.random() * 0.8 + 0.2, i * 50);
  }
  style.textContent += `
    @keyframes twinkle {
      0% { opacity:0.2; transform:scale(1); }
      100% { opacity:1; transform:scale(1.5); }
    }
  `;
  
  // 动画开始 - 战舰上升
  requestAnimationFrame(() => {
    glow.style.opacity = '1';
    ship.style.opacity = '1';
    ship.style.transition = 'all 2s cubic-bezier(0.25, 0.46, 0.45, 0.94)';
    ship.style.top = endY + 'px';
  });
  
  // 持续产生尾迹（上升阶段）
  let trailInterval = setInterval(createTrailParticle, 30);
  
  // 到达后悬浮动画（停留阶段）
  setTimeout(() => {
    ship.style.animation = 'shipFloat 3s ease-in-out infinite';
    clearInterval(trailInterval);
    
    // 悬停时减少尾迹
    trailInterval = setInterval(createTrailParticle, 100);
  }, 2000);
  
  // 能量光环爆炸（停留时）
  setTimeout(() => {
    const shockwave = document.createElement('div');
    shockwave.style.cssText = `
      position:absolute;left:${centerX}px;top:${endY + 100}px;
      transform:translate(-50%, -50%);
      width:10px;height:10px;
      border:3px solid #00ffff;
      border-radius:50%;
      box-shadow:0 0 20px #00ffff, inset 0 0 20px #00ffff;
      opacity:1;
      transition:all 1s ease-out;
    `;
    container.appendChild(shockwave);
    
    requestAnimationFrame(() => {
      shockwave.style.width = '600px';
      shockwave.style.height = '600px';
      shockwave.style.opacity = '0';
    });
    
    setTimeout(() => shockwave.remove(), 1000);
  }, 2200);
  
  // 战舰飞走阶段（停留后向上加速飞走）
  setTimeout(() => {
    // 停止悬浮动画
    ship.style.animation = 'none';
    
    // 获取当前战舰位置
    const shipRect = ship.getBoundingClientRect();
    const currentY = shipRect.top + shipRect.height / 2;
    
    // 加强火焰效果 - 超长喷射
    flames.forEach(flame => {
      flame.style.transition = 'all 0.5s ease';
      flame.style.height = '250px';
      flame.style.filter = 'blur(10px) brightness(2)';
      flame.style.opacity = '1';
    });
    
    // 引擎光环加强
    engineRing.style.transition = 'all 0.5s ease';
    engineRing.style.width = '140px';
    engineRing.style.height = '40px';
    engineRing.style.boxShadow = '0 0 100px #00ffff, 0 0 150px #0099ff';
    
    // 战舰向上加速飞走
    ship.style.transition = 'all 2s cubic-bezier(0.3, 0, 0.2, 1)';
    ship.style.transform = 'translateX(-50%) scale(0.5) translateY(-800px) rotate(-10deg)';
    
    // 光晕跟随扩大后消散
    glow.style.transition = 'all 2s ease-out';
    glow.style.transform = 'scale(1.5)';
    glow.style.opacity = '0';
    
    // 战舰渐隐
    setTimeout(() => {
      ship.style.opacity = '0';
    }, 1500);
    
    // 创建跟随战舰的尾迹 - 在战舰移动过程中持续产生
    clearInterval(trailInterval);
    let trailCount = 0;
    const maxTrails = 100; // 限制总数
    
    trailInterval = setInterval(() => {
      if (trailCount >= maxTrails) {
        clearInterval(trailInterval);
        return;
      }
      trailCount++;
      
      const p = document.createElement('div');
      const size = 8 + Math.random() * 12;
      const hue = 180 + Math.random() * 60;
      
      // 实时获取战舰当前位置（从底部产生）
      const currentShipRect = ship.getBoundingClientRect();
      const startX = currentShipRect.left + currentShipRect.width / 2 + (Math.random() - 0.5) * 40;
      const startY = currentShipRect.bottom - 20;
      
      p.style.cssText = `
        position:fixed;left:${startX}px;top:${startY}px;
        width:${size}px;height:${size * 3}px;
        background:linear-gradient(180deg, 
          hsl(${hue}, 100%, 80%) 0%,
          hsl(${hue}, 100%, 60%) 50%,
          transparent 100%);
        border-radius:${size}px;
        box-shadow:0 0 ${size * 2}px hsl(${hue}, 100%, 70%);
        opacity:0.9;
        transition:all 0.6s ease-out;
        pointer-events:none;
      `;
      document.body.appendChild(p);
      
      // 尾迹向下飘散
      requestAnimationFrame(() => {
        p.style.transform = `translate(${(Math.random() - 0.5) * 60}px, 200px) scale(0.3)`;
        p.style.opacity = '0';
      });
      
      setTimeout(() => p.remove(), 600);
    }, 15);
  }, 4500);
  
  // 清理
  setTimeout(() => {
    clearInterval(trailInterval);
    container.remove();
  }, 6000);
}

// 🏰 天空之城 - 参考直播平台顶级城堡礼物特效
function launchCastleEffect() {
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden;';
  document.body.appendChild(container);
  
  const centerX = window.innerWidth / 2;
  const centerY = window.innerHeight / 2;
  
  // 创建SVG城堡 - 精致矢量绘制
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '500');
  svg.setAttribute('height', '500');
  svg.style.cssText = `
    position:absolute;left:${centerX - 250}px;top:${centerY - 250}px;
    opacity:0;transform:scale(0.3);
    transition:all 1.5s cubic-bezier(0.34, 1.56, 0.64, 1);
    filter:drop-shadow(0 20px 60px rgba(147, 112, 219, 0.5));
  `;
  
  // 定义渐变和滤镜
  const defs = document.createElementNS(svgNS, 'defs');
  defs.innerHTML = `
    <linearGradient id="towerGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" style="stop-color:#e8d5b7"/>
      <stop offset="30%" style="stop-color:#f5e6d3"/>
      <stop offset="70%" style="stop-color:#f5e6d3"/>
      <stop offset="100%" style="stop-color:#d4c4a8"/>
    </linearGradient>
    <linearGradient id="roofGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" style="stop-color:#9370db"/>
      <stop offset="50%" style="stop-color:#7b68ee"/>
      <stop offset="100%" style="stop-color:#6a5acd"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#ffd700"/>
      <stop offset="50%" style="stop-color:#ffed4e"/>
      <stop offset="100%" style="stop-color:#daa520"/>
    </linearGradient>
    <radialGradient id="windowGlow" cx="50%" cy="50%">
      <stop offset="0%" style="stop-color:#ffeb3b;stop-opacity:1"/>
      <stop offset="50%" style="stop-color:#ff9800;stop-opacity:0.8"/>
      <stop offset="100%" style="stop-color:#ff6f00;stop-opacity:0"/>
    </radialGradient>
    <filter id="glow">
      <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
      <feMerge>
        <feMergeNode in="coloredBlur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  `;
  svg.appendChild(defs);
  
  // 城堡组
  const castleGroup = document.createElementNS(svgNS, 'g');
  castleGroup.setAttribute('transform', 'translate(250, 250)');
  
  // 主塔基座
  const base = document.createElementNS(svgNS, 'path');
  base.setAttribute('d', 'M-80,150 L-70,50 L70,50 L80,150 Z');
  base.setAttribute('fill', '#c9b896');
  castleGroup.appendChild(base);
  
  // 左塔
  const leftTower = document.createElementNS(svgNS, 'rect');
  leftTower.setAttribute('x', '-140');
  leftTower.setAttribute('y', '-50');
  leftTower.setAttribute('width', '60');
  leftTower.setAttribute('height', '200');
  leftTower.setAttribute('fill', 'url(#towerGrad)');
  leftTower.setAttribute('rx', '5');
  castleGroup.appendChild(leftTower);
  
  // 左塔顶
  const leftRoof = document.createElementNS(svgNS, 'path');
  leftRoof.setAttribute('d', 'M-150,-50 L-110,-120 L-70,-50 Z');
  leftRoof.setAttribute('fill', 'url(#roofGrad)');
  leftRoof.setAttribute('filter', 'url(#glow)');
  castleGroup.appendChild(leftRoof);
  
  // 右塔
  const rightTower = document.createElementNS(svgNS, 'rect');
  rightTower.setAttribute('x', '80');
  rightTower.setAttribute('y', '-50');
  rightTower.setAttribute('width', '60');
  rightTower.setAttribute('height', '200');
  rightTower.setAttribute('fill', 'url(#towerGrad)');
  rightTower.setAttribute('rx', '5');
  castleGroup.appendChild(rightTower);
  
  // 右塔顶
  const rightRoof = document.createElementNS(svgNS, 'path');
  rightRoof.setAttribute('d', 'M70,-50 L110,-120 L150,-50 Z');
  rightRoof.setAttribute('fill', 'url(#roofGrad)');
  rightRoof.setAttribute('filter', 'url(#glow)');
  castleGroup.appendChild(rightRoof);
  
  // 中央主塔
  const mainTower = document.createElementNS(svgNS, 'rect');
  mainTower.setAttribute('x', '-50');
  mainTower.setAttribute('y', '-100');
  mainTower.setAttribute('width', '100');
  mainTower.setAttribute('height', '250');
  mainTower.setAttribute('fill', 'url(#towerGrad)');
  mainTower.setAttribute('rx', '8');
  castleGroup.appendChild(mainTower);
  
  // 主塔顶
  const mainRoof = document.createElementNS(svgNS, 'path');
  mainRoof.setAttribute('d', 'M-60,-100 L0,-200 L60,-100 Z');
  mainRoof.setAttribute('fill', 'url(#roofGrad)');
  mainRoof.setAttribute('filter', 'url(#glow)');
  castleGroup.appendChild(mainRoof);
  
  // 中央尖顶旗杆
  const flagpole = document.createElementNS(svgNS, 'line');
  flagpole.setAttribute('x1', '0');
  flagpole.setAttribute('y1', '-200');
  flagpole.setAttribute('x2', '0');
  flagpole.setAttribute('y2', '-240');
  flagpole.setAttribute('stroke', 'url(#goldGrad)');
  flagpole.setAttribute('stroke-width', '4');
  castleGroup.appendChild(flagpole);
  
  // 旗帜
  const flag = document.createElementNS(svgNS, 'path');
  flag.setAttribute('d', 'M2,-240 L50,-225 L2,-210 Z');
  flag.setAttribute('fill', '#ff6b6b');
  flag.setAttribute('filter', 'url(#glow)');
  castleGroup.appendChild(flag);
  
  // 城门
  const gate = document.createElementNS(svgNS, 'path');
  gate.setAttribute('d', 'M-30,150 L-30,80 Q0,60 30,80 L30,150 Z');
  gate.setAttribute('fill', '#4a3728');
  gate.setAttribute('stroke', 'url(#goldGrad)');
  gate.setAttribute('stroke-width', '3');
  castleGroup.appendChild(gate);
  
  // 装饰性窗户
  const windowPositions = [
    [-110, -10], [-110, 50],
    [110, -10], [110, 50],
    [0, -40], [0, 20],
    [-30, -60], [30, -60]
  ];
  
  windowPositions.forEach(([x, y]) => {
    const win = document.createElementNS(svgNS, 'circle');
    win.setAttribute('cx', x);
    win.setAttribute('cy', y);
    win.setAttribute('r', '8');
    win.setAttribute('fill', 'url(#windowGlow)');
    win.setAttribute('filter', 'url(#glow)');
    win.setAttribute('class', 'castle-window');
    win.style.animation = 'windowPulse 2s infinite alternate';
    castleGroup.appendChild(win);
    
    // 窗框
    const frame = document.createElementNS(svgNS, 'circle');
    frame.setAttribute('cx', x);
    frame.setAttribute('cy', y);
    frame.setAttribute('r', '10');
    frame.setAttribute('fill', 'none');
    frame.setAttribute('stroke', 'url(#goldGrad)');
    frame.setAttribute('stroke-width', '2');
    castleGroup.appendChild(frame);
  });
  
  // 城垛
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const crenel = document.createElementNS(svgNS, 'rect');
    crenel.setAttribute('x', i * 20 - 5);
    crenel.setAttribute('y', '-110');
    crenel.setAttribute('width', '10');
    crenel.setAttribute('height', '15');
    crenel.setAttribute('fill', 'url(#towerGrad)');
    castleGroup.appendChild(crenel);
  }
  
  svg.appendChild(castleGroup);
  container.appendChild(svg);
  
  // 添加CSS动画
  const style = document.createElement('style');
  style.textContent = `
    @keyframes windowPulse {
      0% { opacity:0.6; }
      100% { opacity:1; }
    }
    @keyframes castleFloat {
      0%, 100% { transform:translateY(0) rotate(0deg); }
      25% { transform:translateY(-5px) rotate(0.5deg); }
      75% { transform:translateY(-3px) rotate(-0.5deg); }
    }
    @keyframes flagWave {
      0%, 100% { d:path('M2,-240 L50,-225 L2,-210 Z'); }
      50% { d:path('M2,-240 L45,-228 L2,-210 Z'); }
    }
  `;
  container.appendChild(style);
  
  // 魔法光环
  const magicRing = document.createElement('div');
  magicRing.style.cssText = `
    position:absolute;left:${centerX}px;top:${centerY + 150}px;
    transform:translate(-50%, -50%) scale(0);
    width:400px;height:400px;
    border:3px solid rgba(147, 112, 219, 0.6);
    border-radius:50%;
    box-shadow:0 0 60px rgba(147, 112, 219, 0.5), inset 0 0 60px rgba(147, 112, 219, 0.2);
    opacity:0;
    transition:all 1s ease-out;
  `;
  container.appendChild(magicRing);
  
  // 粒子系统 - 魔法光点
  const particles = [];
  const createMagicParticle = () => {
    const p = document.createElement('div');
    const angle = Math.random() * Math.PI * 2;
    const radius = 200 + Math.random() * 100;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    const hue = 260 + Math.random() * 40; // 紫色调
    
    p.style.cssText = `
      position:absolute;left:${x}px;top:${y}px;
      width:${4 + Math.random() * 6}px;height:${4 + Math.random() * 6}px;
      background:hsl(${hue}, 100%, 70%);
      border-radius:50%;
      box-shadow:0 0 ${10 + Math.random() * 10}px hsl(${hue}, 100%, 70%);
      opacity:0;
      transition:all 1.5s ease-out;
    `;
    container.appendChild(p);
    
    requestAnimationFrame(() => {
      p.style.opacity = '0.8';
      p.style.transform = `translate(${-Math.cos(angle) * 150}px, ${-Math.sin(angle) * 150}px) scale(0)`;
    });
    
    setTimeout(() => p.remove(), 1500);
  };
  
  // 上升光柱
  const lightBeam = document.createElement('div');
  lightBeam.style.cssText = `
    position:absolute;left:${centerX}px;top:${centerY + 200}px;
    transform:translateX(-50%);
    width:300px;height:400px;
    background:linear-gradient(180deg, 
      rgba(147, 112, 219, 0.4) 0%, 
      rgba(255, 182, 193, 0.2) 40%,
      transparent 100%);
    filter:blur(30px);
    opacity:0;
    transition:opacity 1s ease;
  `;
  container.appendChild(lightBeam);
  
  // 彩虹光环
  const rainbow = document.createElement('div');
  rainbow.style.cssText = `
    position:absolute;left:${centerX - 250}px;top:${centerY - 100}px;
    width:500px;height:250px;
    border-radius:250px 250px 0 0;
    background:conic-gradient(from 180deg at 50% 100%,
      transparent 0deg,
      rgba(255,0,0,0.3) 30deg,
      rgba(255,127,0,0.3) 60deg,
      rgba(255,255,0,0.3) 90deg,
      rgba(0,255,0,0.3) 120deg,
      rgba(0,0,255,0.3) 150deg,
      rgba(75,0,130,0.3) 180deg,
      transparent 180deg);
    opacity:0;
    transform:scale(0.8);
    transition:all 1s ease-out;
    filter:blur(5px);
  `;
  container.appendChild(rainbow);
  
  // 动画开始
  requestAnimationFrame(() => {
    svg.style.opacity = '1';
    svg.style.transform = 'scale(1)';
    lightBeam.style.opacity = '1';
  });
  
  // 魔法环扩散
  setTimeout(() => {
    magicRing.style.opacity = '1';
    magicRing.style.transform = 'translate(-50%, -50%) scale(1)';
  }, 500);
  
  // 彩虹出现
  setTimeout(() => {
    rainbow.style.opacity = '0.5';
    rainbow.style.transform = 'scale(1)';
  }, 800);
  
  // 悬浮动画
  setTimeout(() => {
    svg.style.animation = 'castleFloat 4s ease-in-out infinite';
    // 旗帜飘动
    flag.style.animation = 'flagWave 1s ease-in-out infinite';
  }, 1500);
  
  // 持续粒子
  const particleInterval = setInterval(createMagicParticle, 50);
  
  // 烟花爆发
  setTimeout(() => {
    for (let i = 0; i < 20; i++) {
      setTimeout(() => {
        const burst = document.createElement('div');
        const angle = (i / 20) * Math.PI * 2;
        burst.style.cssText = `
          position:absolute;left:${centerX}px;top:${centerY}px;
          width:8px;height:8px;
          background:radial-gradient(circle, #ffd700, #ff69b4);
          border-radius:50%;
          box-shadow:0 0 20px #ffd700;
          opacity:1;
          transition:all 1s ease-out;
        `;
        container.appendChild(burst);
        
        requestAnimationFrame(() => {
          burst.style.transform = `translate(${Math.cos(angle) * 200}px, ${Math.sin(angle) * 200}px) scale(0)`;
          burst.style.opacity = '0';
        });
        
        setTimeout(() => burst.remove(), 1000);
      }, i * 30);
    }
  }, 2000);
  
  // 消散
  setTimeout(() => {
    clearInterval(particleInterval);
    svg.style.transition = 'all 1s ease-in';
    svg.style.opacity = '0';
    svg.style.transform = 'scale(1.5)';
    magicRing.style.opacity = '0';
    lightBeam.style.opacity = '0';
    rainbow.style.opacity = '0';
  }, 4500);
  
  setTimeout(() => container.remove(), 6000);
}

// 🌌 星河漫步 - 星空银河旋转效果
function launchGalaxyEffect() {
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden;background:radial-gradient(ellipse at center, rgba(20,0,60,0.3) 0%, transparent 70%)';
  document.body.appendChild(container);
  
  const centerX = window.innerWidth / 2;
  const centerY = window.innerHeight / 2;
  const galaxyColors = ['#9B59B6', '#3498DB', '#1ABC9C', '#F39C12', '#E74C3C', '#FFFFFF'];
  
  // 创建星系螺旋臂
  const arms = 3;
  const starsPerArm = 40;
  const allStars = [];
  
  for (let arm = 0; arm < arms; arm++) {
    for (let i = 0; i < starsPerArm; i++) {
      setTimeout(() => {
        const star = document.createElement('div');
        const armOffset = (arm / arms) * Math.PI * 2;
        const spiralAngle = armOffset + (i / starsPerArm) * Math.PI * 3;
        const distance = 50 + (i / starsPerArm) * 250;
        
        const x = centerX + Math.cos(spiralAngle) * distance;
        const y = centerY + Math.sin(spiralAngle) * distance;
        const size = 2 + Math.random() * 6;
        const color = galaxyColors[Math.floor(Math.random() * galaxyColors.length)];
        
        star.style.cssText = `
          position:absolute;left:${x}px;top:${y}px;
          width:${size}px;height:${size}px;border-radius:50%;
          background:${color};
          box-shadow:0 0 ${size * 2}px ${color}, 0 0 ${size * 4}px ${color}66;
          opacity:0;transform:scale(0);
          transition:all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
        `;
        container.appendChild(star);
        
        requestAnimationFrame(() => {
          star.style.opacity = '0.9';
          star.style.transform = 'scale(1)';
        });
        
        allStars.push({el: star, angle: spiralAngle, distance, speed: 0.002 + Math.random() * 0.003});
      }, (arm * starsPerArm + i) * 15);
    }
  }
  
  // 中央黑洞/星核
  setTimeout(() => {
    const core = document.createElement('div');
    core.style.cssText = `
      position:absolute;left:${centerX - 50}px;top:${centerY - 50}px;
      width:100px;height:100px;border-radius:50%;
      background:radial-gradient(circle at 30% 30%, #FFF, #9B59B6 30%, #4A0080 60%, transparent 70%);
      box-shadow:0 0 60px #9B59B6, 0 0 120px #3498DB, inset 0 0 40px rgba(255,255,255,0.5);
      opacity:0;transform:scale(0);
      transition:all 1s cubic-bezier(0.34, 1.56, 0.64, 1);
    `;
    container.appendChild(core);
    
    // 星核光晕环
    const ring = document.createElement('div');
    ring.style.cssText = `
      position:absolute;left:${centerX - 80}px;top:${centerY - 80}px;
      width:160px;height:160px;border-radius:50%;
      border:3px solid rgba(155, 89, 182, 0.5);
      box-shadow:0 0 30px #9B59B6, inset 0 0 30px rgba(155, 89, 182, 0.3);
      opacity:0;transform:scale(0.5);
      transition:all 1s ease-out;
    `;
    container.appendChild(ring);
    
    requestAnimationFrame(() => {
      core.style.opacity = '1';
      core.style.transform = 'scale(1)';
      ring.style.opacity = '1';
      ring.style.transform = 'scale(1)';
    });
    
    // 星核旋转
    let rotation = 0;
    const rotateCore = setInterval(() => {
      rotation += 2;
      ring.style.transform = `scale(1) rotate(${rotation}deg)`;
    }, 50);
    
    // 流星
    for (let i = 0; i < 8; i++) {
      setTimeout(() => {
        const meteor = document.createElement('div');
        const startX = Math.random() * window.innerWidth;
        const startY = -50;
        meteor.style.cssText = `
          position:absolute;left:${startX}px;top:${startY}px;
          width:100px;height:3px;
          background:linear-gradient(90deg, transparent, #FFF, ${galaxyColors[i % galaxyColors.length]}, transparent);
          box-shadow:0 0 10px #FFF, 0 0 20px ${galaxyColors[i % galaxyColors.length]};
          opacity:0;transform:rotate(45deg);
          transition:all 1s ease-in;
        `;
        container.appendChild(meteor);
        
        requestAnimationFrame(() => {
          meteor.style.opacity = '1';
          meteor.style.transform = `translate(${200 + Math.random() * 200}px, ${window.innerHeight + 200}px) rotate(45deg)`;
        });
        
        setTimeout(() => meteor.remove(), 1200);
      }, i * 300 + 1000);
    }
    
    // 旋转动画
    let galaxyRotation = 0;
    const rotateGalaxy = setInterval(() => {
      galaxyRotation += 0.5;
      allStars.forEach(star => {
        star.angle += star.speed;
        const x = centerX + Math.cos(star.angle) * star.distance;
        const y = centerY + Math.sin(star.angle) * star.distance;
        star.el.style.left = x + 'px';
        star.el.style.top = y + 'px';
      });
    }, 50);
    
    // 停止旋转并消散
    setTimeout(() => {
      clearInterval(rotateCore);
      clearInterval(rotateGalaxy);
      
      core.style.transition = 'all 1s ease-out';
      core.style.opacity = '0';
      core.style.transform = 'scale(2)';
      
      ring.style.opacity = '0';
      ring.style.transform = 'scale(1.5)';
      
      allStars.forEach((star, idx) => {
        setTimeout(() => {
          star.el.style.transition = 'all 0.5s ease-out';
          star.el.style.opacity = '0';
          star.el.style.transform = 'scale(0)';
        }, idx * 10);
      });
    }, 3500);
  }, 600);
  
  setTimeout(() => container.remove(), 5500);
}

function applyGodSettings() {
  if (!currentUser) return;
  
  // 获取装备状态：优先使用商城系统，明确卸下时(null)不再回退到旧数据
  let bg = '', frame = '', entrance = '';
  
  if (userEquippedEffects.theme !== undefined) {
    bg = userEquippedEffects.theme || '';
  } else {
    bg = localStorage.getItem(`god_bg_${currentUser.id}`) || '';
  }
  
  if (userEquippedEffects.frame !== undefined) {
    frame = userEquippedEffects.frame || '';
  } else {
    frame = localStorage.getItem(`god_frame_${currentUser.id}`) || '';
  }
  
  if (userEquippedEffects.entrance !== undefined) {
    entrance = userEquippedEffects.entrance || '';
  } else {
    entrance = localStorage.getItem(`god_entrance_${currentUser.id}`) || '';
  }
  
  applyGodBackground(bg);
  applyGodAvatarFrame(frame);
  syncGodSettingsToServer(frame, bg, entrance);
  
  if (!window._godEntranceDone) {
    window._godEntranceDone = true;
    if (entrance) setTimeout(() => playEntranceEffect(entrance), 800);
  }
}

function syncGodSettingsToServer(frame, bg, entrance) {
  if (!currentUser) return;
  GodApi.saveSettings(
    { userId: currentUser.id, frame: frame || '', bg: bg || '', entrance: entrance || '' },
    { error: function() {} }
  );
}

function loadGodSettings() {
  if (!currentUser) return;
  const bg = localStorage.getItem(`god_bg_${currentUser.id}`) || '';
  const frame = localStorage.getItem(`god_frame_${currentUser.id}`) || '';
  const entrance = localStorage.getItem(`god_entrance_${currentUser.id}`) || '';
  const groupEntranceOn = localStorage.getItem(`god_group_entrance_${currentUser.id}`) === '1';
  $(`.bg-option`).removeClass('active');
  $(`.bg-option[data-bg="${bg}"]`).addClass('active');
  $(`.frame-option`).removeClass('active');
  $(`.frame-option[data-frame="${frame}"]`).addClass('active');
  $(`.effect-option`).removeClass('active');
  $(`.effect-option[data-effect="${entrance}"]`).addClass('active');
  $('#god-entrance-toggle').prop('checked', groupEntranceOn);
}

function applyGodBackground(bg) {
  // 移除所有主题相关的body class
  $('body').removeClass('theme-sakura theme-winter theme-rain');
  
  // 清除全局粒子容器
  $('.global-particles-container').remove();
  
  // 应用新主题
  if (bg) {
    $('body').addClass(`theme-${bg}`);
    // 创建全局粒子效果
    createGlobalParticles(bg);
    // 确保是浅色模式（主题基于浅色模式）
    if ($('html').attr('data-theme') === 'dark') {
      toggleTheme();
    }
  }
}

// 创建全页面粒子效果 - 三大主题优化版
function createGlobalParticles(theme) {
  // 移除现有容器
  $('.global-particles-container').remove();
  
  // 创建新的粒子容器
  const $container = $('<div class="global-particles-container"></div>');
  $('body').append($container);
  
  // 根据主题创建对应的粒子
  const particleConfigs = {
    'sakura': { count: 20, className: 'global-particle' },
    'winter': { count: 35, className: 'global-particle' },
    'rain': { count: 45, className: 'global-particle' }
  };
  
  const config = particleConfigs[theme];
  if (!config || config.count === 0) return;
  
  for (let i = 0; i < config.count; i++) {
    const $particle = $('<div class="' + config.className + '"></div>');
    
    // 随机位置和动画参数 - 更自然的分布
    const left = Math.random() * 100;
    const delay = Math.random() * 8;
    const duration = theme === 'rain' ? 1.5 + Math.random() * 1 : 6 + Math.random() * 8;
    const size = theme === 'winter' ? 0.6 + Math.random() * 0.6 : 0.7 + Math.random() * 0.5;
    
    $particle.css({
      left: left + '%',
      top: '-20px',
      animationDelay: delay + 's',
      animationDuration: duration + 's',
      transform: `scale(${size})`,
      opacity: 0.7 + Math.random() * 0.3
    });
    
    $container.append($particle);
  }
}

function applyGodAvatarFrame(frame) {
  const fc = 'avatar-frame-rainbow avatar-frame-gold avatar-frame-fire avatar-frame-ice avatar-frame-neon avatar-frame-nature-leaf avatar-frame-tiktok-cool avatar-frame-qq-yellow-diamond avatar-frame-qq-blue avatar-frame-qq-cute-cat avatar-frame-xiaohongshu-red';
  $('.user-info .avatar, .message.sent .message-avatar').removeClass(fc);
  if (frame) $('.user-info .avatar, .message.sent .message-avatar').addClass(`avatar-frame-${frame}`);
}

// ==================== 大便攻击 ====================
function launchPoopAttack() {
  // 第一波：大便雨（50个）
  for (let i = 0; i < 50; i++) {
    setTimeout(() => dropPoop(), i * 60);
  }
  // 臭气扩散圈（从屏幕中央向外扩散）
  for (let i = 0; i < 4; i++) {
    setTimeout(() => createStinkRing(), i * 300);
  }
  // 窗口轻微抖动
  setTimeout(() => shakeWindow(), 200);
}

function dropPoop() {
  const x = Math.random() * window.innerWidth;
  const size = 20 + Math.random() * 28;
  const dur = 800 + Math.random() * 800;
  const sway = -30 + Math.random() * 60; // 左右摇摆
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed; left:${x}px; top:-50px;
    font-size:${size}px; pointer-events:none; z-index:9999;
    transition: transform ${dur}ms cubic-bezier(.25,.46,.45,.94), opacity 0.3s ease ${dur - 200}ms;
    user-select:none; filter: drop-shadow(0 2px 4px rgba(0,0,0,.3));
  `;
  el.textContent = '💩';
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transform = `translate(${sway}px, ${window.innerHeight + 80}px) rotate(${-30 + Math.random() * 60}deg)`;
    el.style.opacity = '0';
  }));
  setTimeout(() => el.remove(), dur + 400);
}

function createStinkRing() {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed; left:${cx}px; top:${cy}px;
    width:10px; height:10px; border-radius:50%;
    border: 3px solid rgba(100,160,50,0.7);
    transform: translate(-50%,-50%) scale(0);
    pointer-events:none; z-index:9998;
    transition: transform 1.2s ease-out, opacity 1.2s ease-out;
  `;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transform = `translate(-50%,-50%) scale(${20 + Math.random() * 15})`;
    el.style.opacity = '0';
    el.style.borderColor = 'rgba(80,140,30,0)';
  }));
  setTimeout(() => el.remove(), 1400);
}

// ==================== 炸弹攻击 ====================
function launchBombAttack() {
  const cx = window.innerWidth / 2;

  // 1. 炸弹从上方飞入
  const bomb = document.createElement('div');
  bomb.style.cssText = `
    position:fixed; left:${cx}px; top:-80px;
    font-size:64px; pointer-events:none; z-index:9999;
    transform: translateX(-50%) rotate(-20deg);
    transition: top 0.6s cubic-bezier(.55,.06,.68,.19), transform 0.6s ease;
    user-select:none; filter: drop-shadow(0 4px 8px rgba(0,0,0,.5));
  `;
  bomb.textContent = '💣';
  document.body.appendChild(bomb);

  // 2. 落到屏幕中央
  requestAnimationFrame(() => requestAnimationFrame(() => {
    bomb.style.top = `${window.innerHeight * 0.42}px`;
    bomb.style.transform = 'translateX(-50%) rotate(15deg)';
  }));

  // 3. 到达后爆炸
  setTimeout(() => {
    bomb.remove();

    // 爆炸闪光
    const flash = document.createElement('div');
    flash.style.cssText = `
      position:fixed; inset:0; pointer-events:none; z-index:9998;
      background: radial-gradient(circle at 50% 45%, rgba(255,200,0,0.95) 0%, rgba(255,80,0,0.6) 30%, transparent 70%);
      animation: bombFlash 0.5s ease-out forwards;
    `;
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 550);

    // 爆炸圈扩散
    for (let i = 0; i < 3; i++) {
      setTimeout(() => createExplosionRing(cx, window.innerHeight * 0.45, i), i * 80);
    }

    // 碎片四溅
    const debris = ['🔥','💥','⬛','🟫','🔴','💨'];
    for (let i = 0; i < 24; i++) {
      createDebris(cx, window.innerHeight * 0.45, debris[Math.floor(Math.random() * debris.length)]);
    }

    // 强烈窗口抖动
    const el = document.getElementById('main-app');
    el.style.animation = 'none';
    el.offsetHeight;
    el.style.animation = 'bombShake 0.9s cubic-bezier(.36,.07,.19,.97)';
    setTimeout(() => { el.style.animation = ''; }, 950);

    // 烟雾残留
    setTimeout(() => {
      for (let i = 0; i < 6; i++) createSmokeCloud(cx, window.innerHeight * 0.45);
    }, 100);

  }, 650);
}

function createExplosionRing(cx, cy, idx) {
  const el = document.createElement('div');
  const colors = ['rgba(255,180,0,0.8)', 'rgba(255,80,0,0.6)', 'rgba(100,100,100,0.4)'];
  el.style.cssText = `
    position:fixed; left:${cx}px; top:${cy}px;
    width:20px; height:20px; border-radius:50%;
    border: ${4 - idx}px solid ${colors[idx]};
    transform: translate(-50%,-50%) scale(0);
    pointer-events:none; z-index:9998;
    transition: transform 0.7s ease-out, opacity 0.7s ease-out;
  `;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transform = `translate(-50%,-50%) scale(${15 + idx * 8})`;
    el.style.opacity = '0';
  }));
  setTimeout(() => el.remove(), 800);
}

function createDebris(cx, cy, emoji) {
  const angle = Math.random() * Math.PI * 2;
  const dist = 80 + Math.random() * 200;
  const tx = Math.cos(angle) * dist;
  const ty = Math.sin(angle) * dist - 60;
  const size = 14 + Math.random() * 18;
  const dur = 600 + Math.random() * 500;
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed; left:${cx}px; top:${cy}px;
    font-size:${size}px; pointer-events:none; z-index:9999;
    transform: translate(-50%,-50%);
    transition: transform ${dur}ms cubic-bezier(.25,.46,.45,.94), opacity 0.3s ease ${dur - 200}ms;
    user-select:none;
  `;
  el.textContent = emoji;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transform = `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) rotate(${Math.random() * 720}deg) scale(0)`;
    el.style.opacity = '0';
  }));
  setTimeout(() => el.remove(), dur + 400);
}

function createSmokeCloud(cx, cy) {
  const ox = -80 + Math.random() * 160;
  const oy = -60 + Math.random() * 60;
  const size = 40 + Math.random() * 60;
  const dur = 1500 + Math.random() * 1000;
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed;
    left:${cx + ox}px; top:${cy + oy}px;
    width:${size}px; height:${size}px; border-radius:50%;
    background: radial-gradient(circle, rgba(80,80,80,0.6) 0%, transparent 70%);
    pointer-events:none; z-index:9997;
    transform: translate(-50%,-50%) scale(0);
    transition: transform ${dur}ms ease-out, opacity ${dur}ms ease-out;
  `;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transform = `translate(calc(-50% + ${-20 + Math.random() * 40}px), calc(-50% - ${20 + Math.random() * 40}px)) scale(1)`;
    el.style.opacity = '0';
  }));
  setTimeout(() => el.remove(), dur + 100);
}

// ==================== 通用确认弹窗 ====================
function showConfirmDialog(message, onConfirm) {
  $('#confirm-dialog-text').text(message);
  $('#confirm-dialog').removeClass('hidden');
  $('#confirm-dialog-ok').off('click').on('click', function() {
    $('#confirm-dialog').addClass('hidden');
    onConfirm();
  });
  $('#confirm-dialog-cancel').off('click').on('click', function() {
    $('#confirm-dialog').addClass('hidden');
  });
}

// 通用输入弹窗
function showPromptDialog(label, defaultValue, onConfirm) {
  $('#prompt-dialog-label').text(label);
  $('#prompt-dialog-input').val(defaultValue || '');
  $('#prompt-dialog').removeClass('hidden');
  $('#prompt-dialog-input').focus().select();
  
  $('#prompt-dialog-ok').off('click').on('click', function() {
    const value = $('#prompt-dialog-input').val().trim();
    $('#prompt-dialog').addClass('hidden');
    onConfirm(value);
  });
  
  $('#prompt-dialog-cancel').off('click').on('click', function() {
    $('#prompt-dialog').addClass('hidden');
  });
  
  // 回车确认
  $('#prompt-dialog-input').off('keydown').on('keydown', function(e) {
    if (e.key === 'Enter') {
      $('#prompt-dialog-ok').click();
    }
  });
}

// ==================== 群文件功能 ====================

function openGroupFiles(groupId) {
  window._currentFilesGroupId = groupId;
  const title = groupId === 'hall' ? '用户大厅 · 群文件' : (currentGroup ? `${currentGroup.name} · 群文件` : '群文件');
  $('#group-files-title').text(title);
  $('#group-files-modal').removeClass('hidden');
  loadGroupFiles(groupId);
}

function loadGroupFiles(groupId) {
  const $list = $('#group-files-list');
  $list.html('<div class="group-files-loading"><i class="fas fa-spinner fa-spin"></i> 加载中...</div>');
  GroupFilesApi.list(groupId, currentUser.id, {
    success: function(res) {
      if (!res.success) { $list.html('<div class="group-files-empty"><i class="fas fa-exclamation-circle"></i><p>加载失败</p></div>'); return; }
      const files = res.files || [];
      $('#group-files-count').text(files.length ? `共 ${files.length} 个文件` : '');
      if (files.length === 0) {
        $list.html('<div class="group-files-empty"><i class="fas fa-folder-open"></i><p>暂无文件，点击上方按钮上传</p></div>');
        return;
      }
      $list.empty();
      files.forEach(f => $list.append(buildFileItem(f, groupId)));
    },
    error: function() {
      $list.html('<div class="group-files-empty"><i class="fas fa-exclamation-circle"></i><p>加载失败</p></div>');
    }
  });
}

function buildFileItem(f, groupId) {
  const isOwner = f.uploaderId === currentUser.id;
  const ext = f.fileName.split('.').pop().toLowerCase();
  const icon = getFileIcon(ext);
  const timeStr = formatDate(new Date(f.uploadedAt));
  const sizeStr = formatFileSize(f.fileSize);
  const avatarHtml = f.uploaderAvatar
    ? `<img src="${f.uploaderAvatar}" alt="">`
    : `<i class="fas fa-user-circle"></i>`;

  const $item = $(`
    <div class="group-file-item" data-file-id="${f.id}">
      <div class="group-file-icon ${getFileColorClass(ext)}">${icon}</div>
      <div class="group-file-info">
        <div class="group-file-name" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</div>
        <div class="group-file-meta">
          <div class="group-file-uploader">
            <div class="group-file-avatar">${avatarHtml}</div>
            <span>${escapeHtml(f.uploaderName)}</span>
          </div>
          <span class="group-file-sep">·</span>
          <span>${sizeStr}</span>
          <span class="group-file-sep">·</span>
          <span>${timeStr}</span>
        </div>
      </div>
      <div class="group-file-actions">
        <button class="group-file-btn download-btn" title="下载" onclick="downloadFile('${f.fileUrl}','${escapeHtml(f.fileName)}')">
          <i class="fas fa-download"></i>
        </button>
        ${isOwner ? `<button class="group-file-btn delete-btn" title="删除" onclick="deleteGroupFile('${f.id}','${groupId}')">
          <i class="fas fa-trash"></i>
        </button>` : ''}
      </div>
    </div>
  `);
  return $item;
}

function getFileIcon(ext) {
  const map = {
    pdf: '📄', doc: '📝', docx: '📝', xls: '📊', xlsx: '📊',
    ppt: '📋', pptx: '📋', txt: '📃', zip: '🗜️', rar: '🗜️',
    '7z': '🗜️', mp4: '🎬', mp3: '🎵', jpg: '🖼️', jpeg: '🖼️',
    png: '🖼️', gif: '🖼️', webp: '🖼️', exe: '⚙️', apk: '📱'
  };
  return map[ext] || '📁';
}

function getFileColorClass(ext) {
  if (['jpg','jpeg','png','gif','webp'].includes(ext)) return 'file-icon-image';
  if (['mp4','avi','mov','mkv'].includes(ext)) return 'file-icon-video';
  if (['mp3','wav','flac','aac'].includes(ext)) return 'file-icon-audio';
  if (['zip','rar','7z','tar','gz'].includes(ext)) return 'file-icon-archive';
  if (['pdf'].includes(ext)) return 'file-icon-pdf';
  if (['doc','docx','txt'].includes(ext)) return 'file-icon-doc';
  if (['xls','xlsx'].includes(ext)) return 'file-icon-sheet';
  return 'file-icon-default';
}

function deleteGroupFile(fileId, groupId) {
  showConfirmDialog('确定删除该文件吗？', function() {
    GroupFilesApi.remove(
      groupId,
      fileId,
      { userId: currentUser.id },
      {
        success: function(res) {
          if (res.success) {
            showToast('文件已删除', 'success');
            loadGroupFiles(groupId);
          } else {
            showToast(res.message || '删除失败', 'error');
          }
        }
      }
    );
  });
}

// 上传到群文件列表（不发消息）
function uploadToGroupFiles(file, groupId) {
  if (!groupId) return;
  const MAX = 100 * 1024 * 1024; // 100MB
  if (file.size > MAX) { showToast('文件不能超过100MB', 'error'); return; }

  showToast(`正在上传「${file.name}」...`, 'info');
  const formData = new FormData();
  formData.append('file', file);
  formData.append('userId', currentUser.id);

  GroupFilesApi.upload(groupId, formData, {
    success: function(res) {
      if (res.success) {
        showToast(`「${file.name}」上传成功`, 'success');
        loadGroupFiles(groupId);
      } else {
        showToast('上传失败: ' + (res.message || ''), 'error');
      }
    },
    error: function() {
      showToast('上传失败，请重试', 'error');
    }
  });
}

// ==================== 群聊消息撤回/删除 ====================

function recallGroupMessage(messageId, groupType) {
  if (!socket || !currentUser) return;
  showConfirmDialog('确定要撤回这条消息吗？', function() {
    const payload = { messageId, userId: currentUser.id, groupType };
    if (groupType === 'custom' && currentGroup) {
      payload.groupId = currentGroup.id;
    }
    socket.emit('recall_group_message', payload);
  });
}

// 删除群消息（skipConfirm为true时跳过确认对话框，用于批量删除）
// skipPreviewRefresh：批量删除时传 true，由调用方统一刷新侧栏
function deleteGroupMessage(messageId, groupType, skipConfirm = false, skipPreviewRefresh = false) {
  const doDelete = function () {
    const groupId = groupType === 'custom' && currentGroup ? currentGroup.id : null;
    return MessageApi.deleteGroupMessage(
      { userId: currentUser.id, messageId, groupType, groupId },
      {
        success: function () {
          $(`[data-message-id="${messageId}"]`).fadeOut(function () {
            $(this).remove();
          });
          if (!skipPreviewRefresh) {
            if (groupType === 'hall') {
              refreshHallLastMessagePreview();
            } else if (groupType === 'custom') {
              loadMyGroups();
            }
          }
        }
      }
    );
  };

  if (skipConfirm) {
    return doDelete();
  }
  showConfirmDialog('确定删除这条消息吗？\n（仅对自己隐藏）', doDelete);
  return undefined;
}

window.recallGroupMessage = recallGroupMessage;
window.deleteGroupMessage = deleteGroupMessage;

// ==================== 消息引用 ====================

function quoteMessage(messageId, target) {
  const containerMap = { pm: '#messages-container', hall: '#group-messages-container', cg: '#custom-group-messages-container' };
  const barMap = { pm: '#quote-bar', hall: '#hall-quote-bar', cg: '#cg-quote-bar' };
  const senderMap = { pm: '#quote-bar-sender', hall: '#hall-quote-bar-sender', cg: '#cg-quote-bar-sender' };
  const textMap = { pm: '#quote-bar-text', hall: '#hall-quote-bar-text', cg: '#cg-quote-bar-text' };
  const inputMap = { pm: '#message-input', hall: '#group-message-input', cg: '#cg-message-input' };

  const $msg = $(`${containerMap[target]} .message[data-message-id="${messageId}"]`);
  if (!$msg.length) return;

  // 提取消息内容（支持有气泡和无气泡消息）
  const $bubble = $msg.find('.message-bubble, .message-content-no-bubble').first();
  const isSent = $msg.hasClass('sent');
  const senderName = isSent ? (currentUser.nickname || currentUser.username)
    : ($msg.find('.message-sender').text() || $msg.find('.message-avatar img').attr('alt') || '对方');

  let msgType = 'text', content = '', fileName = '';
  if ($bubble.find('.message-image').length) { msgType = 'image'; content = $bubble.find('.message-image').attr('src'); }
  else if ($bubble.find('.message-file').length) { msgType = 'file'; fileName = $bubble.find('.message-file-name').text(); content = ''; }
  else if ($bubble.find('.red-packet-content').length) { msgType = 'redpacket'; content = '[红包]'; }
  else { content = $bubble.text().replace(/^[\s\S]*?回复/, '').trim(); }

  // 暂存引用数据
  window._currentQuote = {
    target,
    data: { id: messageId, senderName, type: msgType, content, fileName }
  };

  // 显示引用条
  $(senderMap[target]).text(senderName);
  const preview = msgType === 'image' ? '[图片]' : msgType === 'file' ? `[文件] ${fileName}` : msgType === 'redpacket' ? '[红包]' : (content.substring(0, 50) + (content.length > 50 ? '…' : ''));
  $(textMap[target]).text(preview);
  $(barMap[target]).removeClass('hidden');
  $(inputMap[target]).focus();
}

function clearQuote(target) {
  const barMap = { pm: '#quote-bar', hall: '#hall-quote-bar', cg: '#cg-quote-bar' };
  $(barMap[target]).addClass('hidden');
  if (window._currentQuote && window._currentQuote.target === target) {
    window._currentQuote = null;
  }
}

function scrollToQuoted(messageId) {
  const $msg = $(`[data-message-id="${messageId}"]`);
  if (!$msg.length) return;
  const $container = $msg.closest('.messages-container');
  const top = $msg.offset().top - $container.offset().top + $container.scrollTop() - 60;
  $container.animate({ scrollTop: top }, 300);
  const $bubble = $msg.find('.message-bubble, .message-content-no-bubble').first();
  $bubble.css({ outline: '2px solid var(--primary)', transition: 'outline 0.1s' });
  setTimeout(() => $bubble.css('outline', ''), 1500);
}

window.quoteMessage = quoteMessage;
window.scrollToQuoted = scrollToQuoted;

// ==================== 桌面通知 ====================

function initDesktopNotifications() {
  if (!('Notification' in window)) return;
  // 已经授权或拒绝就不再请求
  if (Notification.permission === 'granted' || Notification.permission === 'denied') return;
  // 作为兜底（在手势链路之外），尝试请求
  Notification.requestPermission();
}

function sendDesktopNotification(title, body, iconUrl) {
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  if (document.hasFocus() && document.visibilityState === 'visible') return;

  // 确保 icon 是绝对路径
  let icon = '';
  if (iconUrl) {
    icon = iconUrl.startsWith('http') ? iconUrl : (window.location.origin + iconUrl);
  }

  try {
    const n = new Notification(title, {
      body: (body || '').substring(0, 100),
      icon: icon || undefined,
      silent: false
    });
    n.onclick = function() { window.focus(); n.close(); };
    setTimeout(() => n.close(), 8000);
  } catch(e) {
    console.warn('Desktop notification failed:', e);
  }
}

// ==================== 被删好友后的操作 ====================
function addBackFriend(userId, userName) {
  // 优先从好友列表找真实数据（头像等）
  const existingFriend = friends.find(f => f.id === userId);
  if (existingFriend) {
    openFriendRequestModal(existingFriend);
  } else {
    // fallback：用 userName 构造
    const fakeUser = { id: userId, username: userName, nickname: userName };
    openFriendRequestModal(fakeUser);
  }
}

function clearChatHistory(friendId) {
  showConfirmDialog('确定清除与该用户的所有聊天记录吗？', function() {
    // 删除本地所有消息（标记 deletedFor）
    MessageApi.clearPrivateChat(currentUser.id, friendId, {
      success: function() {
        if (currentFriend && currentFriend.id === friendId) {
          $('#messages-container').empty();
          $('#messages-container').html('<div class="no-messages">聊天记录已清除</div>');
        }
        showToast('聊天记录已清除', 'success');
      }
    });
  });
}

// 被删方主动删除该好友的聊天记录和好友条目
function removeSelfFromDeleted(friendId) {
  showConfirmDialog('确定删除该好友的聊天记录并移出好友列表吗？', function() {
    // 清除服务端聊天记录
    MessageApi.clearPrivateChat(currentUser.id, friendId);
    // 清除 localStorage 里的保留数据
    _clearFriendFlags(friendId);
    const removedKey = `removed_friends_data_${currentUser.id}`;
    let removedData = safeJsonParse(localStorage.getItem(removedKey), []);
    if (!Array.isArray(removedData)) removedData = [];
    removedData = removedData.filter(r => r.id !== friendId);
    localStorage.setItem(removedKey, JSON.stringify(removedData));
    // 从内存列表移除
    friends = friends.filter(f => f.id !== friendId);
    renderFriendList(friends);
    // 关闭聊天界面
    if (currentFriend && currentFriend.id === friendId) {
      currentFriend = null;
      $('#chat-container').addClass('hidden');
      $('#welcome-screen').removeClass('hidden');
    }
    showToast('已删除好友及聊天记录', 'success');
  });
}
window.removeSelfFromDeleted = removeSelfFromDeleted;

// 清除好友删除标记（localStorage + 内存）
function _clearFriendFlags(friendId) {
  if (!currentUser) return;
  const removedKey = `removed_friends_data_${currentUser.id}`;
  let removedData = safeJsonParse(localStorage.getItem(removedKey), []);
  if (!Array.isArray(removedData)) removedData = [];
  removedData = removedData.filter(r => r.id !== friendId);
  localStorage.setItem(removedKey, JSON.stringify(removedData));
  // 兼容旧 key
  localStorage.removeItem(`deleted_friends_${currentUser.id}`);
  localStorage.removeItem(`removed_me_friends_${currentUser.id}`);
  const f = friends.find(f => f.id === friendId);
  if (f) { f._deleted = false; f._removedMe = false; }
}

// ==================== 好友分组功能 ====================

function loadFriendGroups() {
  if (!currentUser) return;
  FriendApi.listGroups(currentUser.id, {
    success: function(res) {
      if (res.success) {
        friendGroups = res.groups || [];
        renderFriendList(friends);
      }
    }
  });
}

function openFriendGroupsModal() {
  renderFriendGroupsList();
  $('#friend-groups-modal').removeClass('hidden');
}

function renderFriendGroupsList() {
  const $list = $('#fg-group-list');
  $list.empty();
  if (friendGroups.length === 0) {
    $list.html('<li class="fg-empty">暂无自定义分组</li>');
    return;
  }
  friendGroups.forEach(g => {
    const count = friends.filter(f => (g.friendIds || []).includes(f.id)).length;
    const $item = $(`
      <li class="fg-group-item">
        <i class="fas fa-users fg-group-icon"></i>
        <span class="fg-group-name" data-id="${g.id}">${escapeHtml(g.name)}</span>
        <span class="fg-group-cnt">${count}人</span>
        <button class="fg-rename-btn" data-id="${g.id}" title="重命名"><i class="fas fa-pen"></i></button>
        <button class="fg-delete-btn" data-id="${g.id}" data-name="${escapeHtml(g.name)}" title="删除分组"><i class="fas fa-trash"></i></button>
      </li>
    `);
    $list.append($item);
  });

  // 重命名
  $list.find('.fg-rename-btn').click(function() {
    const id = $(this).data('id');
    const g = friendGroups.find(x => x.id === id);
    if (!g) return;
    showPromptDialog('请输入新分组名', g.name, function(newName) {
      if (!newName || newName.trim() === g.name) return;
      FriendApi.renameGroup(currentUser.id, id, newName.trim(), {
        success: function(res) {
          if (res.success) {
            g.name = newName.trim();
            renderFriendGroupsList();
            renderFriendList(friends);
            showToast('分组已重命名', 'success');
          } else showToast(res.message, 'error');
        }
      });
    });
  });

  // 删除分组
  $list.find('.fg-delete-btn').click(function() {
    const id = $(this).data('id');
    const name = $(this).data('name');
    showConfirmDialog(`确定删除分组「${name}」吗？\n该分组内的好友将移回默认分组。`, function() {
      FriendApi.deleteGroup(currentUser.id, id, {
        success: function(res) {
          if (res.success) {
            friendGroups = friendGroups.filter(x => x.id !== id);
            renderFriendGroupsList();
            renderFriendList(friends);
            showToast('分组已删除', 'success');
          }
        }
      });
    });
  });
}

function showFriendContextMenu(x, y, friendId) {
  $('#friend-ctx-menu').remove();
  const isPinned = pinnedChats.includes(friendId);
  const $menu = $(`
    <ul id="friend-ctx-menu" class="ctx-menu">
      <li class="ctx-item ctx-pin" data-friend-id="${friendId}">
        <i class="fas fa-thumbtack"></i> ${isPinned ? '取消置顶' : '置顶聊天'}
      </li>
      <li class="ctx-item ctx-move" data-friend-id="${friendId}">
        <i class="fas fa-layer-group"></i> 移动到分组
      </li>
      <li class="ctx-item ctx-clear-msg ctx-danger" data-friend-id="${friendId}">
        <i class="fas fa-trash-alt"></i> 清空聊天记录
      </li>
    </ul>
  `);
  // 防止菜单超出视窗
  const menuW = 160, menuH = 120;
  const left = Math.min(x, window.innerWidth - menuW - 8);
  const top = Math.min(y, window.innerHeight - menuH - 8);
  $menu.css({ left, top });
  $('body').append($menu);

  $menu.find('.ctx-pin').click(function() {
    $menu.remove();
    togglePinChat(friendId);
  });
  $menu.find('.ctx-move').click(function() {
    $menu.remove();
    openMoveFriendModal(friendId);
  });
  $menu.find('.ctx-clear-msg').click(function() {
    $menu.remove();
    showConfirmDialog('确定清空与该好友的所有聊天记录？\n\n此操作不可恢复。', function() {
      MessageApi.clearPrivateChatAll(currentUser.id, friendId, {
        success: function(res) {
          if (!res.success) return showToast('清空失败', 'error');
          // 清空界面
          if (currentFriend && currentFriend.id === friendId) {
            $('#messages-container').empty();
          }
          // 更新 lastMsg
          const f = friends.find(f => f.id === friendId);
          if (f) {
            f.lastMessage = null;
            renderFriendList(friends);
          }
          showToast('聊天记录已清空', 'success');
        }
      });
    });
  });
}

// 头像右键菜单 - @对方
function showAvatarContextMenu(x, y, userId, userName, userAvatar, chatType) {
  $('#avatar-ctx-menu').remove();
  
  const $menu = $(`
    <ul id="avatar-ctx-menu" class="ctx-menu">
      <li class="ctx-item ctx-at-user">
        <i class="fas fa-at"></i> @${escapeHtml(userName)}
      </li>
      <li class="ctx-item ctx-view-avatar">
        <i class="fas fa-user-circle"></i> 查看头像
      </li>
    </ul>
  `);
  
  const menuW = 180;
  const menuH = 88;
  const left = Math.min(x, window.innerWidth - menuW - 8);
  const top = Math.min(y, window.innerHeight - menuH - 8);
  
  $menu.css({ left, top });
  $('body').append($menu);
  
  // @对方
  $menu.find('.ctx-at-user').click(function() {
    $menu.remove();
    
    // 根据聊天类型选择输入框
    let $input;
    if (chatType === 'hall') {
      $input = $('#group-message-input');
    } else if (chatType === 'cg') {
      $input = $('#cg-message-input');
    } else {
      $input = $('#message-input');
    }
    
    // 插入@到输入框
    const atText = `@${userName} `;
    const currentVal = $input.val();
    const cursorPos = $input[0].selectionStart;
    
    const newVal = currentVal.substring(0, cursorPos) + atText + currentVal.substring(cursorPos);
    $input.val(newVal);
    
    // 设置光标位置
    const newCursorPos = cursorPos + atText.length;
    $input[0].setSelectionRange(newCursorPos, newCursorPos);
    $input.focus();
    autoResizeChatTextarea($input[0]);
    
    showToast(`已 @${userName}`, 'success');
  });
  
  // 查看头像
  $menu.find('.ctx-view-avatar').click(function() {
    $menu.remove();
    openAvatarViewer(userAvatar, userName, userId);
  });
  
  // 点击其他地方关闭菜单
  $(document).one('click', function() { $menu.remove(); });
}

// 大厅右键菜单
function showHallContextMenu(x, y) {
  $('#hall-ctx-menu').remove();
  const $menu = $(`
    <ul id="hall-ctx-menu" class="ctx-menu">
      <li class="ctx-item ctx-clear-msg ctx-danger">
        <i class="fas fa-trash-alt"></i> 清空聊天记录
      </li>
    </ul>
  `);
  const menuW = 160, menuH = 44;
  const left = Math.min(x, window.innerWidth - menuW - 8);
  const top = Math.min(y, window.innerHeight - menuH - 8);
  $menu.css({ left, top });
  $('body').append($menu);
  $menu.find('.ctx-clear-msg').click(function() {
    $menu.remove();
    showConfirmDialog('确定清空用户大厅所有聊天记录？\n\n此操作不可恢复。', function() {
      MessageApi.clearHallChatAll(currentUser.id, {
        success: function(res) {
          if (!res.success) return showToast('清空失败', 'error');
          $('#group-messages-container').empty();
          $('#group-chat-status').text('微聊用户聚集地');
          showToast('大厅聊天记录已清空', 'success');
        }
      });
    });
  });
  $(document).one('click', function() { $menu.remove(); });
}

// 自建群右键菜单
function showGroupContextMenu(x, y, groupId, groupName) {
  $('#group-ctx-menu').remove();
  const isPinned = pinnedGroupChats.includes(groupId);
  const $menu = $(`
    <ul id="group-ctx-menu" class="ctx-menu">
      <li class="ctx-item ctx-pin-group" data-group-id="${groupId}">
        <i class="fas fa-thumbtack"></i> ${isPinned ? '取消置顶' : '置顶群聊'}
      </li>
      <li class="ctx-item ctx-clear-msg ctx-danger" data-group-id="${groupId}">
        <i class="fas fa-trash-alt"></i> 清空聊天记录
      </li>
    </ul>
  `);
  const menuW = 160, menuH = 88;
  const left = Math.min(x, window.innerWidth - menuW - 8);
  const top = Math.min(y, window.innerHeight - menuH - 8);
  $menu.css({ left, top });
  $('body').append($menu);
  $menu.find('.ctx-pin-group').click(function() {
    $menu.remove();
    togglePinGroupChat(groupId);
  });
  $menu.find('.ctx-clear-msg').click(function() {
    $menu.remove();
    showConfirmDialog(`确定清空群「${groupName}」的所有聊天记录？\n\n此操作不可恢复。`, function() {
      MessageApi.clearCustomGroupChatAll(groupId, currentUser.id, {
        success: function(res) {
          if (!res.success) return showToast('清空失败', 'error');
          // 清空界面
          if (currentGroup && currentGroup.id === groupId) {
            $('#custom-group-messages-container').empty();
          }
          // 更新 lastMsg
          const g = myGroups.find(g => g.id === groupId);
          if (g) {
            g.lastMessage = null;
            renderGroupList();
          }
          showToast('聊天记录已清空', 'success');
        }
      });
    });
  });
  $(document).one('click', function() { $menu.remove(); });
}

function openMoveFriendModal(friendId) {
  const $list = $('#move-friend-list');
  $list.empty();

  // 默认分组
  const $default = $(`
    <li class="fg-group-item fg-move-item" data-group-id="">
      <i class="fas fa-star fg-group-icon"></i>
      <span>我的好友（默认）</span>
    </li>
  `);
  $list.append($default);

  friendGroups.forEach(g => {
    const $item = $(`
      <li class="fg-group-item fg-move-item" data-group-id="${g.id}">
        <i class="fas fa-users fg-group-icon"></i>
        <span>${escapeHtml(g.name)}</span>
      </li>
    `);
    $list.append($item);
  });

  $('#move-friend-modal').removeClass('hidden');

  $list.find('.fg-move-item').off('click').click(function() {
    const groupId = $(this).data('group-id') || null;
    FriendApi.moveFriend(
      currentUser.id,
      { friendId: friendId, groupId: groupId },
      {
        success: function(res) {
          if (res.success) {
            // 更新本地分组数据
            friendGroups.forEach(g => {
              g.friendIds = (g.friendIds || []).filter(id => id !== friendId);
            });
            if (groupId) {
              const g = friendGroups.find(x => x.id === groupId);
              if (g) { if (!g.friendIds) g.friendIds = []; g.friendIds.push(friendId); }
            }
            renderFriendList(friends);
            $('#move-friend-modal').addClass('hidden');
            const gName = groupId ? (friendGroups.find(x => x.id === groupId) || {}).name : '默认分组';
            showToast(`已移动到「${gName}」`, 'success');
          }
        }
      }
    );
  });
}

// ==================== 置顶聊天 ====================

function loadPinnedChats() {
  if (!currentUser) return;
  const key = `pinned_chats_${currentUser.id}`;
  let raw = safeJsonParse(localStorage.getItem(key), []);
  pinnedChats = Array.isArray(raw) ? raw : [];
}

function savePinnedChats() {
  if (!currentUser) return;
  localStorage.setItem(`pinned_chats_${currentUser.id}`, JSON.stringify(pinnedChats));
}

function togglePinChat(friendId) {
  const idx = pinnedChats.indexOf(friendId);
  if (idx === -1) {
    pinnedChats.unshift(friendId); // 置顶插到最前
    showToast('已置顶', 'success');
  } else {
    pinnedChats.splice(idx, 1);
    showToast('已取消置顶', 'info');
  }
  savePinnedChats();
  renderFriendList(friends);
}

function loadPinnedGroupChats() {
  if (!currentUser) return;
  const key = `pinned_custom_groups_${currentUser.id}`;
  let raw = safeJsonParse(localStorage.getItem(key), []);
  pinnedGroupChats = Array.isArray(raw) ? raw : [];
}

function savePinnedGroupChats() {
  if (!currentUser) return;
  localStorage.setItem(`pinned_custom_groups_${currentUser.id}`, JSON.stringify(pinnedGroupChats));
}

function togglePinGroupChat(groupId) {
  const idx = pinnedGroupChats.indexOf(groupId);
  if (idx === -1) {
    pinnedGroupChats.unshift(groupId);
    showToast('已置顶', 'success');
  } else {
    pinnedGroupChats.splice(idx, 1);
    showToast('已取消置顶', 'info');
  }
  savePinnedGroupChats();
  renderGroupList();
}

// ==================== 文件/图片发送前预览 ====================

let _previewFile = null;
let _previewTarget = null; // 'pm' | 'hall' | 'cg'

// ==================== 视频发送前预览 ====================

let _previewVideo = null;

function showVideoPreview(file, target) {
  _previewVideo = file;
  _previewTarget = target;

  // 显示视频预览
  const videoUrl = URL.createObjectURL(file);
  $('#video-preview-player').attr('src', videoUrl);
  $('#video-preview-caption').val('');

  // 显示视频信息
  const size = formatFileSize(file.size);
  $('#video-preview-info').text(`${file.name} · ${size}`);

  // 隐藏阅后即焚提示（视频不支持）
  $('#video-preview-burn-tag').addClass('hidden');

  $('#video-preview-modal').removeClass('hidden');
  
  // 隐藏所有滚动到底部按钮
  $('#private-scroll-to-bottom, #group-scroll-to-bottom, #custom-group-scroll-to-bottom').hide();
}

// 生成视频缩略图
async function generateVideoThumbnail(videoFile, time = 1) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const url = URL.createObjectURL(videoFile);
    
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    
    // 设置超时
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('生成缩略图超时'));
    }, 15000);
    
    function cleanup() {
      clearTimeout(timeout);
      video.pause();
      video.src = '';
      video.load();
      URL.revokeObjectURL(url);
    }
    
    let hasCaptured = false;
    
    function captureFrame() {
      if (hasCaptured) return;
      hasCaptured = true;
      
      if (!video.videoWidth || !video.videoHeight) {
        cleanup();
        reject(new Error('无法获取视频尺寸'));
        return;
      }
      
      // 设置缩略图尺寸
      const maxSize = 320;
      let width = video.videoWidth;
      let height = video.videoHeight;
      
      if (width > height) {
        if (width > maxSize) {
          height = Math.round((height * maxSize) / width);
          width = maxSize;
        }
      } else {
        if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
      }
      
      canvas.width = width;
      canvas.height = height;
      
      try {
        ctx.drawImage(video, 0, 0, width, height);
        
        canvas.toBlob(function(blob) {
          cleanup();
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('生成缩略图失败'));
          }
        }, 'image/jpeg', 0.85);
      } catch (e) {
        cleanup();
        reject(e);
      }
    }
    
    // 等待视频数据加载
    video.onloadeddata = function() {
      // 设置时间并且等待 seek 完成
      const seekTime = Math.min(time, video.duration || time);
      video.currentTime = seekTime;
    };
    
    // seek 完成后截图
    video.onseeked = function() {
      // 给浏览器一点时间渲染帧
      requestAnimationFrame(() => {
        setTimeout(captureFrame, 100);
      });
    };
    
    video.onerror = function() {
      cleanup();
      reject(new Error('视频加载失败'));
    };
    
    // 开始加载
    video.src = url;
    video.load();
  });
}

async function doSendVideo() {
  if (!_previewVideo) return;
  const file = _previewVideo;
  const target = _previewTarget;
  const caption = $('#video-preview-caption').val().trim();
  
  const $sendBtn = $('#video-preview-send').prop('disabled', true);
  showToast('正在准备视频...', 'info');
  
  try {
    // 生成视频缩略图
    let thumbnailUrl = null;
    try {
      console.log('开始生成缩略图...');
      const thumbnailBlob = await generateVideoThumbnail(file, 1);
      console.log('缩略图生成成功:', thumbnailBlob.size);
      
      const thumbnailFormData = new FormData();
      thumbnailFormData.append('file', thumbnailBlob, `thumb_${Date.now()}.jpg`);
      
      await new Promise((resolve, reject) => {
        UploadApi.file(thumbnailFormData, {
          success: function(res) {
            if (res.success) {
              thumbnailUrl = res.fileUrl;
              console.log('缩略图上传成功:', thumbnailUrl);
              resolve();
            } else {
              reject(new Error('缩略图上传失败'));
            }
          },
          error: reject
        });
      });
    } catch (e) {
      console.log('生成缩略图失败:', e.message);
      // 继续发送，只是没有缩略图
    }
    
    $('#video-preview-modal').addClass('hidden');
    _previewVideo = null;

    const formData = new FormData();
    formData.append('file', file);

    showToast('上传中...', 'info');

    UploadApi.file(formData, {
      success: function(res) {
        $sendBtn.prop('disabled', false);
        if (!res.success) {
          showToast('上传失败', 'error');
          return;
        }

        // 获取视频时长
        const video = document.createElement('video');
        video.src = res.fileUrl;
        video.onloadedmetadata = function() {
          const duration = Math.round(video.duration);

          const messageData = {
            from: currentUser.id,
            content: res.fileUrl,
            type: 'video',
            fileName: res.fileName,
            fileSize: file.size,
            duration: duration,
            caption: caption || undefined,
            thumbnailUrl: thumbnailUrl || undefined
          };

          if (target === 'pm') {
            if (!currentFriend) return;
            messageData.to = currentFriend.id;
            socket.emit('send_message', messageData);
          } else if (target === 'hall') {
            socket.emit('send_group_message', messageData);
          } else if (target === 'cg') {
            if (!currentGroup) return;
            messageData.groupId = currentGroup.id;
            socket.emit('send_custom_group_message', messageData);
          }
          // 恢复滚动到底部按钮的显示
          $('#private-scroll-to-bottom, #group-scroll-to-bottom, #custom-group-scroll-to-bottom').show();
        };
      },
      error: function() {
        $sendBtn.prop('disabled', false);
        showToast('上传失败，请重试', 'error');
        // 恢复滚动到底部按钮的显示
        $('#private-scroll-to-bottom, #group-scroll-to-bottom, #custom-group-scroll-to-bottom').show();
      }
    });
  } catch (error) {
    $sendBtn.prop('disabled', false);
    showToast('发送失败: ' + error.message, 'error');
    console.error('发送视频失败:', error);
  }
}

// ==================== 视频播放器（全新重构版）====================
let _videoPlayerState = {
  isPlaying: false,
  isMuted: false,
  volume: 1,
  isFullscreen: false,
  speed: 1.0,
  isDraggingProgress: false,
  isDraggingVolume: false
};

let _vpSeekTipTimer = null;

function openVideoPlayer(url, title) {
  const $player = $('#video-player');
  const videoEl = $player.get(0);

  // 重置倍速状态
  _videoPlayerState.speed = 1.0;
  _vpSetSpeedLabel(1.0);
  $('.vp-speed-item').removeClass('vp-speed-active');
  $('.vp-speed-item[data-speed="1.0"]').addClass('vp-speed-active');

  $player.attr('src', url);
  $('#video-player-modal').removeClass('hidden');

  // 设置标题（从 URL 提取文件名）
  const displayTitle = title || decodeURIComponent(url.split('/').pop().split('?')[0]) || '视频播放';
  $('#vp-title').text(displayTitle);

  // 隐藏所有滚动到底部按钮
  $('#private-scroll-to-bottom, #group-scroll-to-bottom, #custom-group-scroll-to-bottom').hide();

  // 初始化自定义控件
  initVideoControls(videoEl);

  // 自动播放
  videoEl.play().then(() => {
    _videoPlayerState.isPlaying = true;
    updatePlayButton();
  }).catch(() => {
    showCenterPlay(true);
  });
}

function closeVideoPlayer() {
  const $player = $('#video-player');
  const videoEl = $player.get(0);

  if (videoEl) {
    videoEl.pause();
  }

  // 移除事件监听
  $(videoEl).off('timeupdate ended play pause volumechange loadedmetadata progress waiting canplay click.vpToggle');
  $(document).off('keydown.videoPlayer');
  $(document).off('mousemove.vpVolume mouseup.vpVolume');
  $(document).off('mousemove.vpProgress mouseup.vpProgress');
  $(document).off('click.vpSpeedClose');
  $('.vp-volume-wrap').off('mouseenter.vpVol mouseleave.vpVol');
  $('#vp-speed-popup').removeClass('open');
  $('#vp-volume-popup').removeClass('open pinned');

  $player.attr('src', '');
  $('#video-player-modal').addClass('hidden');

  // 重置状态
  _videoPlayerState = { isPlaying: false, isMuted: false, volume: 1, isFullscreen: false, speed: 1.0, isDraggingProgress: false, isDraggingVolume: false };

  // 清空加载动画
  $('#vp-loading').removeClass('active');

  // 恢复滚动到底部按钮
  $('#private-scroll-to-bottom, #group-scroll-to-bottom, #custom-group-scroll-to-bottom').show();
}

function initVideoControls(videoEl) {
  const $video = $(videoEl);

  // 加载中 / 可播放状态
  $video.on('waiting', function() { $('#vp-loading').addClass('active'); });
  $video.on('canplay canplaythrough', function() { $('#vp-loading').removeClass('active'); });

  // 元数据加载
  $video.on('loadedmetadata', function() {
    updateTimeDisplay();
    updateProgressBar();
    _vpUpdateVolumeUI();
  });

  // 进度更新
  $video.on('timeupdate', function() {
    if (!_videoPlayerState.isDraggingProgress) {
      updateProgressBar();
      updateTimeDisplay();
    }
  });

  // 缓冲进度
  $video.on('progress', function() {
    updateLoadedProgress();
  });

  // 播放状态
  $video.on('play', function() {
    _videoPlayerState.isPlaying = true;
    updatePlayButton();
    showCenterPlay(false);
  });
  $video.on('pause', function() {
    _videoPlayerState.isPlaying = false;
    updatePlayButton();
    showCenterPlay(true);
  });
  $video.on('ended', function() {
    _videoPlayerState.isPlaying = false;
    updatePlayButton();
    showCenterPlay(true);
  });

  // 音量变化
  $video.on('volumechange', function() {
    _videoPlayerState.isMuted = videoEl.muted;
    _videoPlayerState.volume = videoEl.volume;
    updateVolumeButton();
    _vpUpdateVolumeUI();
  });

  // ── 键盘控制 ──
  $(document).off('keydown.videoPlayer').on('keydown.videoPlayer', function(e) {
    if ($('#video-player-modal').hasClass('hidden')) return;
    if ($(e.target).is('input, textarea')) return;

    switch (e.key) {
      case ' ':
        e.preventDefault();
        togglePlay();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        _vpSeek(-10);
        break;
      case 'ArrowRight':
        e.preventDefault();
        _vpSeek(10);
        break;
      case 'ArrowUp':
        e.preventDefault();
        videoEl.volume = Math.min(1, videoEl.volume + 0.1);
        videoEl.muted = false;
        break;
      case 'ArrowDown':
        e.preventDefault();
        videoEl.volume = Math.max(0, videoEl.volume - 0.1);
        break;
      case 'f':
      case 'F':
        e.preventDefault();
        toggleFullscreen();
        break;
      case 'm':
      case 'M':
        e.preventDefault();
        toggleMute();
        break;
      case 'Escape':
        if (_videoPlayerState.isFullscreen) {
          e.preventDefault();
          exitFullscreen();
        } else {
          closeVideoPlayer();
        }
        break;
    }
  });

  // ── 按钮绑定 ──
  $('#video-play-btn').off('click').on('click', function(e) { e.stopPropagation(); togglePlay(); });
  $('#video-center-play').off('click').on('click', function(e) {
    e.stopPropagation();
    togglePlay();
  });
  $('#video-volume-btn').off('click').on('click', function(e) { e.stopPropagation(); toggleMute(); });
  $('#video-fullscreen-btn').off('click').on('click', function(e) { e.stopPropagation(); toggleFullscreen(); });
  $('#video-rewind-btn').off('click').on('click', function(e) { e.stopPropagation(); _vpSeek(-10); });
  $('#video-forward-btn').off('click').on('click', function(e) { e.stopPropagation(); _vpSeek(10); });

  // ── 点击视频本体（非控件区域）切换播放/暂停 ──
  $('#video-player').off('click.vpToggle').on('click.vpToggle', function(e) {
    e.stopPropagation();
    togglePlay();
  });

  // ── 倍速按钮：点击切换弹出层 ──
  $('#vp-speed-btn').off('click.vpSpeed').on('click.vpSpeed', function(e) {
    e.stopPropagation();
    const $popup = $('#vp-speed-popup');
    $popup.toggleClass('open');
  });

  // ── 点击倍速选项 ──
  $('#vp-speed-popup').off('click.vpSpeedItem').on('click.vpSpeedItem', '.vp-speed-item', function(e) {
    e.stopPropagation();
    const speed = parseFloat($(this).data('speed'));
    _videoPlayerState.speed = speed;
    videoEl.playbackRate = speed;
    $('.vp-speed-item').removeClass('vp-speed-active');
    $(this).addClass('vp-speed-active');
    _vpSetSpeedLabel(speed);
    $('#vp-speed-popup').removeClass('open');
  });

  // ── 点击其他地方关闭倍速弹出层 ──
  $(document).off('click.vpSpeedClose').on('click.vpSpeedClose', function(e) {
    if (!$(e.target).closest('#vp-speed-wrap').length) {
      $('#vp-speed-popup').removeClass('open');
    }
  });
  const $progressBar = $('#video-progress-bar');

  $progressBar.off('mousedown').on('mousedown', function(e) {
    _videoPlayerState.isDraggingProgress = true;
    _vpProgressSeekTo(e);
    e.preventDefault();
  });

  $progressBar.off('mousemove').on('mousemove', function(e) {
    const rect = this.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const hoverTime = pos * (videoEl.duration || 0);
    const $tip = $('#vp-progress-tooltip');
    $tip.text(formatVideoTime(hoverTime));
    $tip.css('left', (pos * 100) + '%');
  });

  $(document).off('mousemove.vpProgress').on('mousemove.vpProgress', function(e) {
    if (!_videoPlayerState.isDraggingProgress) return;
    _vpProgressSeekTo(e);
  });

  $(document).off('mouseup.vpProgress').on('mouseup.vpProgress', function() {
    _videoPlayerState.isDraggingProgress = false;
  });

  // ── 音量弹出层 hover 控制（mouseenter/mouseleave，不依赖 CSS :hover）──
  $('.vp-volume-wrap').off('mouseenter.vpVol mouseleave.vpVol')
    .on('mouseenter.vpVol', function() {
      $('#vp-volume-popup').addClass('open');
    })
    .on('mouseleave.vpVol', function() {
      // 拖拽中不关闭
      if (!_videoPlayerState.isDraggingVolume) {
        $('#vp-volume-popup').removeClass('open');
      }
    });

  // ── 音量滑条拖拽 ──
  $('#vp-volume-track').off('mousedown').on('mousedown', function(e) {
    _videoPlayerState.isDraggingVolume = true;
    _vpVolumeSetByEvent(e, this);
    $('#vp-volume-popup').addClass('pinned');
    e.preventDefault();
    e.stopPropagation();
  });

  $(document).off('mousemove.vpVolume').on('mousemove.vpVolume', function(e) {
    if (!_videoPlayerState.isDraggingVolume) return;
    const track = document.getElementById('vp-volume-track');
    if (track) _vpVolumeSetByEvent(e, track);
  });

  $(document).off('mouseup.vpVolume').on('mouseup.vpVolume', function(e) {
    if (_videoPlayerState.isDraggingVolume) {
      _videoPlayerState.isDraggingVolume = false;
      $('#vp-volume-popup').removeClass('pinned');
      // 松开后若鼠标不在音量区域内，顺手关掉弹层
      if (!$(e.target).closest('.vp-volume-wrap').length) {
        $('#vp-volume-popup').removeClass('open');
      }
    }
  });


  // ── 全屏变化事件 ──
  $(document).off('fullscreenchange.vp webkitfullscreenchange.vp').on('fullscreenchange.vp webkitfullscreenchange.vp', function() {
    const isFull = !!(document.fullscreenElement || document.webkitFullscreenElement);
    _videoPlayerState.isFullscreen = isFull;
    $('#video-fullscreen-btn i').attr('class', 'fas ' + (isFull ? 'fa-compress' : 'fa-expand'));
  });

  // 初始化显示
  _vpUpdateVolumeUI();
  updateVolumeButton();
}

// 跳转指定秒数
function _vpSeek(delta) {
  const videoEl = $('#video-player').get(0);
  if (!videoEl || !videoEl.duration) return;
  videoEl.currentTime = Math.max(0, Math.min(videoEl.duration, videoEl.currentTime + delta));

  // 显示跳转提示
  const tip = delta > 0 ? `快进 ${delta}秒` : `快退 ${Math.abs(delta)}秒`;
  const $tip = $('#vp-seek-tip');
  $tip.text(tip).addClass('show');
  clearTimeout(_vpSeekTipTimer);
  _vpSeekTipTimer = setTimeout(() => $tip.removeClass('show'), 900);
}

// 进度条拖拽定位
function _vpProgressSeekTo(e) {
  const videoEl = $('#video-player').get(0);
  const bar = document.getElementById('video-progress-bar');
  if (!videoEl || !bar || !videoEl.duration) return;
  const rect = bar.getBoundingClientRect();
  const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  videoEl.currentTime = pos * videoEl.duration;
  updateProgressBar();
  updateTimeDisplay();
}

// 音量滑条事件处理
function _vpVolumeSetByEvent(e, track) {
  const videoEl = $('#video-player').get(0);
  if (!videoEl || !track) return;
  const rect = track.getBoundingClientRect();
  const pos = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
  videoEl.volume = pos;
  videoEl.muted = (pos === 0);
}

// 更新音量 UI
function _vpUpdateVolumeUI() {
  const videoEl = $('#video-player').get(0);
  const vol = (videoEl && !videoEl.muted) ? videoEl.volume : 0;
  const pct = Math.round(vol * 100);
  const fillH = vol * 100;

  // 填充条高度（CSS底部往上）
  $('#vp-volume-fill').css('height', fillH + '%');
  // 拇指位置（从底部往上）
  $('#vp-volume-thumb').css('bottom', fillH + '%');
  // 百分比文字
  $('#vp-volume-pct').text(pct + '%');
}

// 设置倍速标签
function _vpSetSpeedLabel(speed) {
  const label = speed === 1.0 ? '倍速' : speed + 'x';
  $('#vp-speed-label').text(label);
}

function togglePlay() {
  const videoEl = $('#video-player').get(0);
  if (!videoEl) return;
  if (videoEl.paused) {
    videoEl.play();
  } else {
    videoEl.pause();
  }
}

function updatePlayButton() {
  const icon = _videoPlayerState.isPlaying ? 'fa-pause' : 'fa-play';
  $('#video-play-btn i').attr('class', 'fas ' + icon);
  $('#video-center-play .vp-center-icon i').attr('class', 'fas ' + icon);
}

function showCenterPlay(show) {
  if (show) {
    $('#video-center-play').addClass('show');
  } else {
    $('#video-center-play').removeClass('show');
  }
}

function updateProgressBar() {
  const videoEl = $('#video-player').get(0);
  if (!videoEl || !videoEl.duration) return;
  const percent = (videoEl.currentTime / videoEl.duration) * 100;
  $('#video-progress-played').css('width', percent + '%');
  $('#video-progress-handle').css('left', percent + '%');
}

function updateLoadedProgress() {
  const videoEl = $('#video-player').get(0);
  if (!videoEl || !videoEl.duration) return;
  if (videoEl.buffered.length > 0) {
    const percent = (videoEl.buffered.end(videoEl.buffered.length - 1) / videoEl.duration) * 100;
    $('#video-progress-loaded').css('width', percent + '%');
  }
}

function updateTimeDisplay() {
  const videoEl = $('#video-player').get(0);
  if (!videoEl) return;
  const current = formatVideoTime(videoEl.currentTime || 0);
  const total = formatVideoTime(videoEl.duration || 0);
  $('#video-time').html(`<span class="vp-time-cur">${current}</span><span class="vp-time-sep">/</span><span class="vp-time-total">${total}</span>`);
}

function formatVideoTime(seconds) {
  if (!seconds || isNaN(seconds)) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    const minsLeft = mins % 60;
    return `${hours}:${minsLeft.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function toggleMute() {
  const videoEl = $('#video-player').get(0);
  if (!videoEl) return;
  videoEl.muted = !videoEl.muted;
  if (!videoEl.muted && videoEl.volume === 0) {
    videoEl.volume = 0.5;
  }
}

function updateVolumeButton() {
  let icon = 'fa-volume-up';
  if (_videoPlayerState.isMuted || _videoPlayerState.volume === 0) {
    icon = 'fa-volume-mute';
  } else if (_videoPlayerState.volume < 0.5) {
    icon = 'fa-volume-down';
  }
  $('#video-volume-btn i').attr('class', 'fas ' + icon);
}

// 兼容保留（旧代码可能调用）
function updateVolumeBar() {
  _vpUpdateVolumeUI();
}

function toggleFullscreen() {
  const wrapper = document.querySelector('.video-player-wrapper');
  if (!_videoPlayerState.isFullscreen) {
    if (wrapper.requestFullscreen) {
      wrapper.requestFullscreen();
    } else if (wrapper.webkitRequestFullscreen) {
      wrapper.webkitRequestFullscreen();
    } else if (wrapper.msRequestFullscreen) {
      wrapper.msRequestFullscreen();
    }
  } else {
    exitFullscreen();
  }
}

function exitFullscreen() {
  if (document.exitFullscreen) {
    document.exitFullscreen();
  } else if (document.webkitExitFullscreen) {
    document.webkitExitFullscreen();
  } else if (document.msExitFullscreen) {
    document.msExitFullscreen();
  }
}

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function showFilePreview(file, target) {
  _previewFile = file;
  _previewTarget = target;

  const isImage = file.type.startsWith('image/');
  const $body = $('#file-preview-body');
  const $title = $('#file-preview-title');
  $body.empty();
  $('#file-preview-caption').val('');

  $title.text(isImage ? '发送图片' : '发送文件');

  if (isImage) {
    const reader = new FileReader();
    reader.onload = function(e) {
      $body.html(`
        <div class="fp-image-wrap">
          <img src="${e.target.result}" class="fp-image-preview" alt="">
        </div>
      `);
    };
    reader.readAsDataURL(file);
  } else {
    const ext = file.name.split('.').pop().toUpperCase();
    const size = formatFileSize(file.size);
    $body.html(`
      <div class="fp-file-wrap">
        <div class="fp-file-icon"><i class="fas fa-file"></i><span class="fp-file-ext">${ext}</span></div>
        <div class="fp-file-info">
          <div class="fp-file-name">${escapeHtml(file.name)}</div>
          <div class="fp-file-size">${size}</div>
        </div>
      </div>
    `);
  }

  // 显示阅后即焚提示
  const $burnTag = $('#file-preview-burn-tag');
  if (pendingBurnSeconds && pendingBurnTarget === 'image' && isImage) {
    $burnTag.removeClass('hidden');
    const timeStr = formatBurnTime(pendingBurnSeconds);
    $('#file-preview-burn-time').text(timeStr + '后销毁');
  } else {
    $burnTag.addClass('hidden');
  }

  $('#file-preview-modal').removeClass('hidden');
  // 图片可以输入说明，文件隐藏 caption
  $('.file-preview-caption').toggle(isImage);
  setTimeout(() => $('#file-preview-caption').focus(), 100);
}

function doSendFile() {
  if (!_previewFile) return;
  const file = _previewFile;
  const target = _previewTarget;
  const caption = $('#file-preview-caption').val().trim();
  $('#file-preview-modal').addClass('hidden');
  _previewFile = null;

  const formData = new FormData();
  formData.append('file', file);

  const $sendBtn = $('#file-preview-send').prop('disabled', true);

  UploadApi.file(formData, {
    success: function(res) {
      $sendBtn.prop('disabled', false);
      if (!res.success) { showToast('上传失败', 'error'); return; }
      const isImage = file.type.startsWith('image/');
      const msgType = isImage ? 'image' : 'file';
      const quoteData = window._currentQuote && window._currentQuote.target === target ? window._currentQuote.data : null;

      // 发送图片/文件消息（不带 caption）
      let payload;
      if (target === 'pm') {
        if (!currentFriend) return;
        payload = {
          from: currentUser.id, to: currentFriend.id,
          content: res.fileUrl, type: msgType,
          fileName: res.fileName, fileSize: res.fileSize,
          quote: quoteData || undefined
        };
        if (pendingBurnSeconds && pendingBurnTarget === 'image') {
          payload.burnAfterRead = true;
          payload.burnSeconds = pendingBurnSeconds;
          clearPendingBurn();
        }
        socket.emit('send_message', payload);
        if (quoteData) clearQuote('pm');
      } else if (target === 'hall') {
        payload = {
          from: currentUser.id, content: res.fileUrl, type: msgType,
          fileName: res.fileName, fileSize: res.fileSize,
          quote: quoteData || undefined
        };
        if (pendingBurnSeconds && pendingBurnTarget === 'image') {
          payload.burnAfterRead = true;
          payload.burnSeconds = pendingBurnSeconds;
          clearPendingBurn();
        }
        socket.emit('send_group_message', payload);
        if (quoteData) clearQuote('hall');
      } else if (target === 'cg') {
        if (!currentGroup) return;
        payload = {
          from: currentUser.id, groupId: currentGroup.id,
          content: res.fileUrl, type: msgType,
          fileName: res.fileName, fileSize: res.fileSize,
          quote: quoteData || undefined
        };
        if (pendingBurnSeconds && pendingBurnTarget === 'image') {
          payload.burnAfterRead = true;
          payload.burnSeconds = pendingBurnSeconds;
          clearPendingBurn();
        }
        socket.emit('send_custom_group_message', payload);
        if (quoteData) clearQuote('cg');
      }

      // 如果有图片描述，作为单独的文本消息发送
      if (caption && isImage) {
        // 等待300ms确保图片消息已经发送到服务器并渲染完成
        setTimeout(() => {
          if (target === 'pm') {
            if (!currentFriend) return;
            socket.emit('send_message', {
              from: currentUser.id,
              to: currentFriend.id,
              content: caption,
              type: 'text'
            });
          } else if (target === 'hall') {
            socket.emit('send_group_message', {
              from: currentUser.id,
              content: caption,
              type: 'text'
            });
          } else if (target === 'cg') {
            if (!currentGroup) return;
            socket.emit('send_custom_group_message', {
              from: currentUser.id,
              groupId: currentGroup.id,
              content: caption,
              type: 'text'
            });
          }
        }, 300); // 延迟300ms确保图片先发送完成
      }
    },
    error: function() {
      $sendBtn.prop('disabled', false);
      showToast('上传失败，请重试', 'error');
    }
  });
}

// 绑定预览弹窗按钮
$(document).on('click', '#file-preview-send', doSendFile);
$(document).on('click', '#file-preview-cancel, #file-preview-close', function() {
  $('#file-preview-modal').addClass('hidden');
  _previewFile = null; _previewTarget = null;
});
// 回车发送
$(document).on('keydown', '#file-preview-caption', function(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSendFile(); }
});

// 视频预览弹窗
$(document).on('click', '#video-preview-send', doSendVideo);
$(document).on('click', '#video-preview-cancel, #video-preview-close', function() {
  $('#video-preview-modal').addClass('hidden');
  $('#video-preview-player').attr('src', '');
  _previewVideo = null; _previewTarget = null;
  // 恢复滚动到底部按钮的显示
  $('#private-scroll-to-bottom, #group-scroll-to-bottom, #custom-group-scroll-to-bottom').show();
});
$(document).on('keydown', '#video-preview-caption', function(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSendVideo(); }
});

// 视频播放器关闭
$(document).on('click', '#vp-close-btn, #video-player-modal .close-btn', function() {
  closeVideoPlayer();
});

// 点击视频播放器背景关闭
$(document).on('click', '#video-player-modal', function(e) {
  if (e.target.id === 'video-player-modal' || e.target.classList.contains('video-player-container')) {
    closeVideoPlayer();
  }
});

// ==================== 消息右键菜单 ====================

let _ctxMsg = null; // { id, chatType, chatId, isSent, msgType, content, timestamp }

function showMsgContextMenu(x, y, $msg) {
  $('#msg-ctx-menu').remove();
  const msgId = $msg.attr('data-message-id');
  const chatType = $msg.attr('data-chat-type'); // pm/hall/cg
  const isSent = $msg.attr('data-is-sent') === 'true';
  const msgType = $msg.attr('data-msg-type') || 'text';
  const timestamp = parseInt($msg.attr('data-timestamp') || '0');
  const content = $msg.find('.msg-text-content').text();
  const canRecall = isSent && (Date.now() - timestamp < 3 * 60 * 1000);
  const canEdit = isSent && msgType === 'text' && (Date.now() - timestamp < 2 * 60 * 1000);
  const isBurnMsg = $msg.hasClass('burn-msg');

  // 获取 chatId
  let chatId = '';
  if (chatType === 'pm') chatId = currentFriend ? currentFriend.id : '';
  else if (chatType === 'cg') chatId = currentGroup ? currentGroup.id : '';

  _ctxMsg = { id: msgId, chatType, chatId, isSent, msgType, content, timestamp };

  // 红包消息只显示回复和删除
  const isRedPacket = msgType === 'redpacket';
  const items = [
    { icon: 'fa-copy', label: '复制', action: 'copy', show: !isRedPacket && msgType === 'text' && !!content },
    { icon: 'fa-reply', label: '回复', action: 'quote', show: true },
    { icon: 'fa-share', label: '转发', action: 'forward', show: !isRedPacket && (msgType !== 'text' || true) },
    { icon: 'fa-check-square', label: '多选', action: 'multiselect', show: !isRedPacket },
    { icon: 'fa-pen', label: '编辑', action: 'edit', show: !isRedPacket && canEdit },
    { icon: 'fa-star', label: '收藏', action: 'favorite', show: !isRedPacket && !isBurnMsg },
    { divider: true, show: !isRedPacket && (canRecall || true) },
    { icon: 'fa-undo', label: '撤回', action: 'recall', show: !isRedPacket && canRecall, danger: false },
    { icon: 'fa-trash', label: '删除', action: 'delete', show: true, danger: true },
  ].filter(i => i.show);

  let html = '<ul id="msg-ctx-menu" class="ctx-menu">';
  items.forEach(item => {
    if (item.divider) { html += '<li class="ctx-divider"></li>'; return; }
    html += `<li class="ctx-item${item.danger ? ' ctx-danger' : ''}" data-action="${item.action}">
      <i class="fas ${item.icon}"></i> ${item.label}
    </li>`;
  });
  html += '</ul>';

  const $menu = $(html);
  // 防止超出视口
  const mw = 160, mh = items.length * 36 + 8;
  const left = Math.min(x, window.innerWidth - mw - 8);
  const top = Math.min(y, window.innerHeight - mh - 8);
  $menu.css({ left, top });
  $('body').append($menu);

  $menu.find('.ctx-item').click(function() {
    const action = $(this).data('action');
    $menu.remove();
    handleMsgAction(action, $msg);
  });
}

function handleMsgAction(action, $msg) {
  if (!_ctxMsg) return;
  const { id, chatType, chatId, isSent, msgType, content } = _ctxMsg;

  if (action === 'copy') {
    // 优先复制选中的文本
    const selection = window.getSelection();
    let textToCopy = '';
    
    if (selection && selection.toString().trim()) {
      textToCopy = selection.toString().trim();
    } else {
      textToCopy = $msg.find('.msg-text-content').text();
    }
    
    if (!textToCopy) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy).then(() => {
        showToast('已复制', 'success');
      }).catch(() => {
        // 降级方案
        const ta = document.createElement('textarea');
        ta.value = textToCopy;
        ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast('已复制', 'success');
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = textToCopy;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('已复制', 'success');
    }

  } else if (action === 'quote') {
    quoteMessage(id, chatType);

  } else if (action === 'forward') {
    forwardMessage(id);

  } else if (action === 'edit') {
    openEditMsg($msg);

  } else if (action === 'favorite') {
    favoriteMessage($msg);

  } else if (action === 'recall') {
    if (chatType === 'pm') recallMessage(id);
    else recallGroupMessage(id, chatType === 'hall' ? 'hall' : 'custom');

  } else if (action === 'delete') {
    if (chatType === 'pm') deleteMessage(id);
    else deleteGroupMessage(id, chatType === 'hall' ? 'hall' : 'custom');

  } else if (action === 'multiselect') {
    enterMultiSelectMode(chatType);
    // 选中当前消息
    toggleMessageSelection(id, $msg);
  }
}

// ==================== 消息多选功能 ====================

// 进入多选模式
function enterMultiSelectMode(chatType) {
  if (isMultiSelectMode) return;
  isMultiSelectMode = true;
  currentMultiSelectChat = chatType;
  selectedMessages.clear();
  
  // 显示多选工具栏
  showMultiSelectToolbar();
  
  // 为所有消息添加复选框
  const container = getChatContainer(chatType);
  container.find('.message').each(function() {
    const $msg = $(this);
    const msgId = $msg.attr('data-message-id');
    if (!$msg.find('.msg-checkbox').length) {
      $msg.prepend(`<div class="msg-checkbox"><i class="far fa-square"></i></div>`);
    }
  });
  
  showToast('已进入多选模式', 'info');
}

// 退出多选模式
function exitMultiSelectMode() {
  if (!isMultiSelectMode) return;
  isMultiSelectMode = false;
  currentMultiSelectChat = null;
  selectedMessages.clear();
  
  // 隐藏多选工具栏
  hideMultiSelectToolbar();
  
  // 移除所有复选框和选中状态
  $('.msg-checkbox').remove();
  $('.message.selected').removeClass('selected');
}

// 切换消息选中状态
function toggleMessageSelection(msgId, $msg) {
  if (!isMultiSelectMode) return;
  
  const $checkbox = $msg.find('.msg-checkbox i');
  
  if (selectedMessages.has(msgId)) {
    selectedMessages.delete(msgId);
    $msg.removeClass('selected');
    $checkbox.removeClass('fa-check-square').addClass('fa-square');
  } else {
    selectedMessages.add(msgId);
    $msg.addClass('selected');
    $checkbox.removeClass('fa-square').addClass('fa-check-square');
  }
  
  updateMultiSelectToolbar();
}

// 获取聊天容器
function getChatContainer(chatType) {
  if (chatType === 'pm') return $('#messages-container');
  if (chatType === 'hall') return $('#group-messages-container');
  if (chatType === 'cg') return $('#custom-group-messages-container');
  return $('#messages-container');
}

// 显示多选工具栏
function showMultiSelectToolbar() {
  if ($('#multi-select-toolbar').length) {
    $('#multi-select-toolbar').removeClass('hidden');
    return;
  }
  
  const toolbar = `
    <div id="multi-select-toolbar" class="multi-select-toolbar">
      <div class="multi-select-info">
        <span id="multi-select-count">已选 0 条</span>
      </div>
      <div class="multi-select-actions">
        <button id="multi-select-all" class="btn-text"><i class="fas fa-check-double"></i> 全选</button>
        <button id="multi-select-forward" class="btn-text"><i class="fas fa-share"></i> 转发</button>
        <button id="multi-select-favorite" class="btn-text"><i class="fas fa-star"></i> 收藏</button>
        <button id="multi-select-delete" class="btn-text btn-danger"><i class="fas fa-trash"></i> 删除</button>
        <button id="multi-select-cancel" class="btn-text"><i class="fas fa-times"></i> 取消</button>
      </div>
    </div>
  `;
  
  $('body').append(toolbar);
  
  // 绑定事件
  $('#multi-select-cancel').click(exitMultiSelectMode);
  $('#multi-select-all').click(toggleSelectAll);
  $('#multi-select-forward').click(batchForwardMessages);
  $('#multi-select-favorite').click(batchFavoriteMessages);
  $('#multi-select-delete').click(batchDeleteMessages);
}

// 隐藏多选工具栏
function hideMultiSelectToolbar() {
  $('#multi-select-toolbar').addClass('hidden');
}

// 更新多选工具栏
function updateMultiSelectToolbar() {
  const count = selectedMessages.size;
  $('#multi-select-count').text(`已选 ${count} 条`);
  
  // 根据选中数量启用/禁用按钮
  const hasSelection = count > 0;
  $('#multi-select-forward').prop('disabled', !hasSelection);
  $('#multi-select-favorite').prop('disabled', !hasSelection);
  $('#multi-select-delete').prop('disabled', !hasSelection);
}

// 全选/取消全选
function toggleSelectAll() {
  const container = getChatContainer(currentMultiSelectChat);
  const allMessages = container.find('.message');
  const allSelected = selectedMessages.size === allMessages.length && allMessages.length > 0;
  
  if (allSelected) {
    // 取消全选
    selectedMessages.clear();
    allMessages.removeClass('selected');
    allMessages.find('.msg-checkbox i').removeClass('fa-check-square').addClass('fa-square');
  } else {
    // 全选
    allMessages.each(function() {
      const $msg = $(this);
      const msgId = $msg.attr('data-message-id');
      selectedMessages.add(msgId);
      $msg.addClass('selected');
      $msg.find('.msg-checkbox i').removeClass('fa-square').addClass('fa-check-square');
    });
  }
  
  updateMultiSelectToolbar();
}

// ==================== 拖动多选功能 ====================

// 初始化拖动选择框
function initDragSelection() {
  // 选择框会在拖动开始时动态创建到对应的容器内
}

// 获取或创建选择框（放在指定容器内）
function getOrCreateDragBox(container) {
  let $box = container.find('.drag-selection-box');
  if ($box.length === 0) {
    container.append('<div class="drag-selection-box" style="display:none;"></div>');
    $box = container.find('.drag-selection-box');
  }
  return $box;
}

// 鼠标按下 - 准备拖动（不立即开始）
function prepareDragSelection(e, chatType) {
  // 只响应左键
  if (e.button !== 0) return;
  // 不在消息气泡、输入框、按钮等元素上触发
  if ($(e.target).closest('.message-bubble, .message-content-no-bubble, .input-area, button, input, textarea, a, .modal').length) return;
  
  const container = getChatContainer(chatType);
  
  isDragPending = true;
  dragStartChatType = chatType;
  dragThresholdStartX = e.clientX; // 用于阈值判断
  dragThresholdStartY = e.clientY; // 用于阈值判断
  dragStartScrollTop = container.scrollTop();
  
  e.preventDefault();
}

// 自动滚动相关变量
let autoScrollInterval = null;
const AUTO_SCROLL_SPEED = 8; // 每次滚动的像素
const AUTO_SCROLL_ZONE = 50; // 触发自动滚动的边缘区域大小（像素）

// 开始自动滚动
function startAutoScroll(direction, container) {
  if (autoScrollInterval) return;
  
  autoScrollInterval = setInterval(function() {
    if (direction === 'up') {
      container.scrollTop(container.scrollTop() - AUTO_SCROLL_SPEED);
    } else if (direction === 'down') {
      container.scrollTop(container.scrollTop() + AUTO_SCROLL_SPEED);
    }
  }, 16); // 约60fps
}

// 停止自动滚动
function stopAutoScroll() {
  if (autoScrollInterval) {
    clearInterval(autoScrollInterval);
    autoScrollInterval = null;
  }
}

// 拖动选择中
function onDragSelecting(e) {
  // 如果正在等待判断是否开始拖动
  if (isDragPending && !isDragSelecting) {
    const dx = e.clientX - dragThresholdStartX;
    const dy = e.clientY - dragThresholdStartY;
    
    // 只有竖向滑动超过阈值才触发多选（排除横向滑动和文本选择）
    if (Math.abs(dy) >= DRAG_THRESHOLD && Math.abs(dy) > Math.abs(dx)) {
      startDragSelection(e);
    }
    return;
  }
  
  if (!isDragSelecting) return;
  
  const container = getChatContainer(dragStartChatType);
  const containerOffset = container.offset();
  const currentX = e.clientX;
  const currentY = e.clientY;
  
  // 自动滚动逻辑
  const containerHeight = container.outerHeight();
  const containerTop = containerOffset.top;
  const containerBottom = containerTop + containerHeight;
  
  // 检查鼠标是否在边缘区域
  if (currentY < containerTop + AUTO_SCROLL_ZONE) {
    startAutoScroll('up', container);
  } else if (currentY > containerBottom - AUTO_SCROLL_ZONE) {
    startAutoScroll('down', container);
  } else {
    stopAutoScroll();
  }
  
  // 计算当前鼠标相对于容器的位置（考虑滚动）
  const currentLeft = currentX - containerOffset.left;
  const currentTop = currentY - containerOffset.top + container.scrollTop();
  
  // 计算选择框的位置和大小
  // dragStartY 已经包含了初始滚动偏移，不需要调整
  const left = Math.min(dragStartX, currentLeft);
  const top = Math.min(dragStartY, currentTop);
  const width = Math.abs(currentLeft - dragStartX);
  const height = Math.abs(currentTop - dragStartY);
  
  // 更新选择框
  $dragSelectionBox.css({
    left: left,
    top: top,
    width: width,
    height: height
  });
  
  // 检测与消息的交叉（传入视口坐标）
  const boxViewportLeft = left + containerOffset.left;
  const boxViewportTop = top + containerOffset.top - container.scrollTop();
  updateDragSelection(boxViewportLeft, boxViewportTop, width, height);
}

// 真正开始拖动选择
function startDragSelection(e) {
  isDragPending = false;
  
  // 如果不在多选模式，先进入多选模式
  if (!isMultiSelectMode) {
    enterMultiSelectMode(dragStartChatType);
  }
  
  // 只在当前聊天类型的多选模式下允许拖动
  if (currentMultiSelectChat !== dragStartChatType) {
    isDragSelecting = false;
    return;
  }
  
  isDragSelecting = true;
  
  // 记录拖动开始时已选中的消息
  dragSelectedMessages = new Set(selectedMessages);
  
  // 获取容器并创建选择框
  const container = getChatContainer(dragStartChatType);
  $dragSelectionBox = getOrCreateDragBox(container);
  
  // 计算起始点相对于容器的位置（使用阈值判断时保存的视口坐标）
  const containerOffset = container.offset();
  dragStartX = dragThresholdStartX - containerOffset.left;
  dragStartY = dragThresholdStartY - containerOffset.top + container.scrollTop();
  dragStartScrollTop = container.scrollTop();
  
  // 显示选择框
  // 显示选择框
  $dragSelectionBox.css({
    left: dragStartX,
    top: dragStartY,
    width: 0,
    height: 0,
    display: 'block'
  });
}

// 更新拖动选中状态
function updateDragSelection(boxLeft, boxTop, boxWidth, boxHeight) {
  const container = getChatContainer(dragStartChatType);
  
  // 选择框在页面上的边界
  const boxRight = boxLeft + boxWidth;
  const boxBottom = boxTop + boxHeight;
  
  container.find('.message').each(function() {
    const $msg = $(this);
    const msgId = $msg.attr('data-message-id');
    const msgOffset = $msg.offset();
    const msgWidth = $msg.outerWidth();
    const msgHeight = $msg.outerHeight();
    
    // 消息在页面上的边界
    const msgLeft = msgOffset.left;
    const msgTop = msgOffset.top;
    const msgRight = msgLeft + msgWidth;
    const msgBottom = msgTop + msgHeight;
    
    // 检测交叉
    const isIntersecting = !(boxRight < msgLeft || boxLeft > msgRight || 
                             boxBottom < msgTop || boxTop > msgBottom);
    
    const $checkbox = $msg.find('.msg-checkbox i');
    
    if (isIntersecting) {
      // 与选择框交叉，选中
      if (!selectedMessages.has(msgId)) {
        selectedMessages.add(msgId);
        $msg.addClass('selected');
        $checkbox.removeClass('fa-square').addClass('fa-check-square');
      }
    } else {
      // 不交叉，恢复到拖动开始时的状态
      if (!dragSelectedMessages.has(msgId) && selectedMessages.has(msgId)) {
        selectedMessages.delete(msgId);
        $msg.removeClass('selected');
        $checkbox.removeClass('fa-check-square').addClass('fa-square');
      } else if (dragSelectedMessages.has(msgId) && !selectedMessages.has(msgId)) {
        selectedMessages.add(msgId);
        $msg.addClass('selected');
        $checkbox.removeClass('fa-square').addClass('fa-check-square');
      }
    }
  });
  
  updateMultiSelectToolbar();
}

// 结束拖动选择
function endDragSelection() {
  isDragPending = false;
  
  // 停止自动滚动
  stopAutoScroll();
  
  if (!isDragSelecting) return;
  
  isDragSelecting = false;
  dragSelectedMessages.clear();
  
  // 隐藏选择框
  $dragSelectionBox.css('display', 'none');
}

// 显示多选批量操作右键菜单
function showMultiSelectContextMenu(x, y) {
  $('#multi-select-ctx-menu').remove();
  
  if (selectedMessages.size === 0) return;
  
  const items = [
    { icon: 'fa-share', label: `转发 (${selectedMessages.size}条)`, action: 'forward' },
    { icon: 'fa-star', label: `收藏 (${selectedMessages.size}条)`, action: 'favorite' },
    { divider: true },
    { icon: 'fa-trash', label: `删除 (${selectedMessages.size}条)`, action: 'delete', danger: true },
  ];
  
  let html = '<ul id="multi-select-ctx-menu" class="ctx-menu">';
  items.forEach(item => {
    if (item.divider) { html += '<li class="ctx-divider"></li>'; return; }
    html += `<li class="ctx-item${item.danger ? ' ctx-danger' : ''}" data-action="${item.action}">
      <i class="fas ${item.icon}"></i> ${item.label}
    </li>`;
  });
  html += '</ul>';
  
  const $menu = $(html);
  // 防止超出视口
  const mw = 180, mh = items.length * 36 + 8;
  const left = Math.min(x, window.innerWidth - mw - 8);
  const top = Math.min(y, window.innerHeight - mh - 8);
  $menu.css({ left, top });
  $('body').append($menu);
  
  // 绑定点击事件
  $menu.find('.ctx-item').click(function() {
    const action = $(this).data('action');
    $menu.remove();
    
    switch (action) {
      case 'forward':
        batchForwardMessages();
        break;
      case 'favorite':
        batchFavoriteMessages();
        break;
      case 'delete':
        batchDeleteMessages();
        break;
    }
  });
}

// 获取按时间排序的选中消息
function getSelectedMessagesSorted() {
  const messages = [];
  selectedMessages.forEach(msgId => {
    const $msg = $(`.message[data-message-id="${msgId}"]`);
    if ($msg.length) {
      const timestamp = parseInt($msg.attr('data-timestamp') || '0');
      messages.push({ id: msgId, $msg, timestamp });
    }
  });
  // 按时间戳升序排序（从早到晚）
  return messages.sort((a, b) => a.timestamp - b.timestamp);
}

// ==================== 积分系统 ====================

let userCoinBalance = 0;

// 初始化用户积分
async function initUserCoins() {
  const response = await CoinsAPI.initCoins(currentUser.id);
  if (response.success) {
    await updateCoinBalance();
  }
}

// 余额里程碑配置（单位：分）
const BALANCE_MILESTONES = [
  { threshold: 100000000, title: '亿万富翁', color: '#ff4d4f', level: 5 },
  { threshold: 10000000, title: '千万富豪', color: '#faad14', level: 4 },
  { threshold: 1000000, title: '百万富翁', color: '#722ed1', level: 3 },
  { threshold: 100000, title: '十万土豪', color: '#1890ff', level: 2 },
  { threshold: 10000, title: '万元大户', color: '#52c41a', level: 1 }
];

// 获取已触发的里程碑等级（从 localStorage）
function getTriggeredMilestones() {
  if (!currentUser) return new Set();
  const key = `balance_milestones_${currentUser.id}`;
  const stored = localStorage.getItem(key);
  return stored ? new Set(JSON.parse(stored)) : new Set();
}

// 记录已触发的里程碑等级
function recordTriggeredMilestone(level) {
  if (!currentUser) return;
  const key = `balance_milestones_${currentUser.id}`;
  const triggered = getTriggeredMilestones();
  triggered.add(level);
  localStorage.setItem(key, JSON.stringify([...triggered]));
}

// 检查余额里程碑（每个里程碑只触发一次）
function checkBalanceMilestone(newBalance, oldBalance) {
  if (!oldBalance) oldBalance = 0;
  
  // 获取已触发过的里程碑
  const triggered = getTriggeredMilestones();
  
  // 只在一亿里程碑时触发特效
  const milestone = BALANCE_MILESTONES[0]; // 亿万富翁 (1亿)
  
  // 检查条件：
  // 1. 余额从小于1亿变为大于等于1亿
  // 2. 该里程碑从未触发过
  if (oldBalance < milestone.threshold && 
      newBalance >= milestone.threshold &&
      !triggered.has(milestone.level)) {
    
    // 记录已触发
    recordTriggeredMilestone(milestone.level);
    // 播放庆祝效果
    showBalanceCelebration(milestone, newBalance);
    return true;
  }
  return false;
}

// 显示余额达成庆祝效果
function showBalanceCelebration(milestone, balance) {
  // 播放 confetti 特效
  const count = 200;
  const defaults = { origin: { y: 0.7 } };
  
  function fire(particleRatio, opts) {
    confetti({
      ...defaults,
      ...opts,
      particleCount: Math.floor(count * particleRatio)
    });
  }
  
  // 多方向发射
  fire(0.25, { spread: 26, startVelocity: 55 });
  fire(0.2, { spread: 60 });
  fire(0.35, { spread: 100, decay: 0.91, scalar: 0.8 });
  fire(0.1, { spread: 120, startVelocity: 25, decay: 0.92, scalar: 1.2 });
  fire(0.1, { spread: 120, startVelocity: 45 });
  
  // 显示恭喜弹窗
  const yuan = (balance / 100).toFixed(2);
  const formattedAmount = formatMoneyFull(balance);
  
  // 创建庆祝弹窗
  const $modal = $(`
    <div id="balance-celebration-modal" class="balance-celebration-modal">
      <div class="balance-celebration-content">
        <div class="balance-celebration-icon">
          <i class="fas fa-trophy"></i>
        </div>
        <div class="balance-celebration-title">🎉 恭喜达成 🎉</div>
        <div class="balance-celebration-milestone" style="color: ${milestone.color}">${milestone.title}</div>
        <div class="balance-celebration-amount">
          <span class="balance-celebration-label">当前余额</span>
          <span class="balance-celebration-value">¥${formattedAmount}</span>
        </div>
        <div class="balance-celebration-desc">您已成功迈入新的财富阶段！</div>
        <button class="balance-celebration-btn" onclick="closeBalanceCelebration()">
          <i class="fas fa-gift"></i> 领取祝福
        </button>
      </div>
    </div>
  `);
  
  $('body').append($modal);
  
  // 动画显示
  setTimeout(() => {
    $modal.addClass('show');
  }, 100);
  
  // 5秒后自动关闭
  setTimeout(() => {
    closeBalanceCelebration();
  }, 5000);
}

// 关闭余额庆祝弹窗
function closeBalanceCelebration() {
  const $modal = $('#balance-celebration-modal');
  $modal.removeClass('show');
  setTimeout(() => {
    $modal.remove();
  }, 300);
}

// 更新余额
async function updateCoinBalance() {
  const response = await CoinsAPI.getUserCoins(currentUser.id);
  if (response.success) {
    const oldBalance = userCoinBalance;
    userCoinBalance = response.data.balance;
    updateCoinBalanceDisplay();
    
    // 检查是否达到新的里程碑
    checkBalanceMilestone(userCoinBalance, oldBalance);
  }
}

// 更新余额显示（在侧边栏显示）
function updateCoinBalanceDisplay() {
  // 余额显示已移到"我的钱包"中，这里不再在侧边栏显示
  // 只更新钱包弹窗中的余额（如果弹窗打开）
  const $walletBalance = $('#wallet-balance-num');
  if ($walletBalance.length > 0) {
    $walletBalance.text(formatMoney(userCoinBalance));
  }
}

// 显示我的钱包
async function showMyWallet() {
  const response = await CoinsAPI.getUserCoins(currentUser.id);
  if (response.success) {
    const data = response.data;
    
    // 更新钱包数据 - 智能格式显示
    const balanceNum = $('#wallet-balance-num');
    const formattedBalance = formatMoney(data.balance);
    balanceNum.text(formattedBalance);
    
    // 如果使用了单位缩写，显示完整数字在小字位置
    if (formattedBalance.includes('万') || formattedBalance.includes('亿')) {
      $('#wallet-balance-full').text('¥' + formatMoneyFull(data.balance)).show();
    } else {
      $('#wallet-balance-full').hide();
    }
    
    $('#wallet-balance-unit').text('');
    
    // 根据余额设置卡片颜色
    const yuan = data.balance / 100;
    const $card = $('.wallet-balance-card');
    $card.removeClass('balance-blue balance-purple balance-gold balance-red');
    
    if (yuan >= 100000000) {
      // ≥ 1亿 - 红色（神豪）
      $card.addClass('balance-red');
    } else if (yuan >= 10000000) {
      // ≥ 1000万 - 金色（土豪）
      $card.addClass('balance-gold');
    } else if (yuan >= 1000000) {
      // ≥ 100万 - 紫色（富裕）
      $card.addClass('balance-purple');
    } else if (yuan >= 10000) {
      // ≥ 1万 - 蓝色（小康）
      $card.addClass('balance-blue');
    }
    // < 1万 - 默认绿色（普通）
    
    // 统计信息
    $('#wallet-total-earned').text(formatMoney(data.totalEarned));
    $('#wallet-total-spent').text(formatMoney(data.totalSpent));
    
    // 显示连续签到信息
    const $signinInfo = $('#wallet-signin-info');
    const $signinText = $('#wallet-signin-text');
    if (data.consecutiveDays > 0) {
      $signinInfo.show();
      $signinText.text(`已连续签到 ${data.consecutiveDays} 天，下次可得 ¥${formatMoney(Math.min(100 + data.consecutiveDays * 10, 200))}`);
    } else {
      $signinInfo.hide();
    }
    
    // 更新签到按钮状态
    const $signinBtn = $('#wallet-signin-btn');
    if (data.lastSignInDate) {
      // 使用与服务器相同的逻辑：比较当天零点时间戳
      const today = new Date().setHours(0, 0, 0, 0);
      if (data.lastSignInDate === today) {
        $signinBtn.prop('disabled', true).html('<i class="fas fa-check"></i> 今日已签到');
      } else {
        $signinBtn.prop('disabled', false).html('<i class="fas fa-gift"></i> 每日签到');
      }
    } else {
      $signinBtn.prop('disabled', false).html('<i class="fas fa-gift"></i> 每日签到');
    }
    
    // 加载账单记录
    loadWalletBills(data.earningsLog || [], data.spendingLog || []);
    
    // 显示弹窗
    $('#my-wallet-modal').removeClass('hidden');
  }
}

// 加载钱包账单
let currentBillFilter = 'all';

function loadWalletBills(earningsLog, spendingLog) {
  const $list = $('#wallet-bills-list');
  $list.empty();
  
  // 合并收入支出记录
  const allBills = [];
  
  earningsLog.forEach(log => {
    allBills.push({
      type: 'income',
      amount: log.amount,
      description: log.description,
      timestamp: log.timestamp
    });
  });
  
  spendingLog.forEach(log => {
    allBills.push({
      type: 'expense',
      amount: log.amount,
      description: log.description,
      timestamp: log.timestamp
    });
  });
  
  // 按时间倒序
  allBills.sort((a, b) => b.timestamp - a.timestamp);
  
  // 过滤
  const filteredBills = currentBillFilter === 'all' 
    ? allBills 
    : allBills.filter(b => b.type === currentBillFilter);
  
  if (filteredBills.length === 0) {
    $list.html(`
      <div class="wallet-bills-empty">
        <i class="fas fa-receipt"></i>
        <div>暂无账单记录</div>
      </div>
    `);
    return;
  }
  
  // 渲染账单列表
  filteredBills.slice(0, 20).forEach(bill => {
    const iconClass = getBillIconClass(bill.description);
    const amountClass = bill.type === 'income' ? 'income' : 'expense';
    const amountPrefix = bill.type === 'income' ? '+' : '-';
    const timeStr = formatBillTime(bill.timestamp);
    
    const html = `
      <div class="wallet-bill-item" data-type="${bill.type}">
        <div class="wallet-bill-icon ${bill.type}">
          <i class="${iconClass}"></i>
        </div>
        <div class="wallet-bill-info">
          <div class="wallet-bill-title">${bill.description}</div>
          <div class="wallet-bill-time">${timeStr}</div>
        </div>
        <div class="wallet-bill-amount ${amountClass}">${amountPrefix}¥${formatMoney(bill.amount)}</div>
      </div>
    `;
    $list.append(html);
  });
}

// 获取账单图标
function getBillIconClass(description) {
  if (description.includes('签到')) return 'fas fa-calendar-check';
  if (description.includes('红包') && description.includes('退款')) return 'fas fa-undo-alt';
  if (description.includes('红包') && description.includes('抢')) return 'fas fa-envelope-open-text';
  if (description.includes('红包')) return 'fas fa-gift';
  return 'fas fa-coins';
}

// 格式化账单时间
function formatBillTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now - date;
  
  // 今天
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }
  
  // 昨天
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return '昨天 ' + date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }
  
  // 今年
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  
  // 往年
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

// 格式化金额（智能单位显示）
function formatMoney(cents) {
  const yuan = cents / 100;
  
  // ≥ 1万亿 (1,000,000,000,000)
  if (yuan >= 1000000000000) {
    return (yuan / 1000000000000).toFixed(2) + ' 万亿';
  }
  // ≥ 1亿 (100,000,000) 且 < 1万亿
  else if (yuan >= 100000000) {
    return (yuan / 100000000).toFixed(2) + ' 亿';
  }
  // ≥ 1万 (10,000) 且 < 1亿
  else if (yuan >= 10000) {
    return (yuan / 10000).toFixed(2) + ' 万';
  }
  // < 1万，显示完整数字
  else {
    const fixed = (cents / 100).toFixed(2);
    const parts = fixed.split('.');
    const integerPart = parts[0];
    const decimalPart = parts[1];
    const formatted = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return formatted + '.' + decimalPart;
  }
}

// 格式化金额显示完整数字（用于详细显示）
function formatMoneyFull(cents) {
  const yuan = (cents / 100).toFixed(2);
  const parts = yuan.split('.');
  const integerPart = parts[0];
  const decimalPart = parts[1];
  const formatted = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  
  return formatted + '.' + decimalPart;
}

// 领取每日签到奖励
async function claimDailyBonus() {
  const $btn = $('#wallet-signin-btn');
  if ($btn.prop('disabled')) return;

  $btn.prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> 签到中...');

  const response = await CoinsAPI.dailyBonus(currentUser.id);
  if (response.success) {
    $btn.html('<i class="fas fa-check"></i> 今日已签到');
    showToast(response.message, 'success');
    await updateCoinBalance();
    // 刷新钱包显示
    await showMyWallet();
  } else if (response.alreadySigned) {
    $btn.html('<i class="fas fa-check"></i> 今日已签到');
    showToast('今天已经签到过了', 'info');
  } else {
    $btn.prop('disabled', false).html('<i class="fas fa-gift"></i> 每日签到');
    showToast(response.message, 'error');
  }
}

// ==================== 通用弹窗函数 ====================

// 显示弹窗
function showModal(html) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = html;
  document.body.appendChild(overlay);
  return overlay;
}

// 关闭弹窗
function closeModal(element) {
  if (element && typeof element.closest === 'function') {
    const modal = element.closest('.modal-overlay');
    if (modal) {
      modal.remove();
      return;
    }
  }
  // 无参数调用时关闭所有弹窗
  const modals = document.querySelectorAll('.modal-overlay');
  modals.forEach(m => m.remove());
}

// 获取私聊消息的 key
function getChatKey(userId1, userId2) {
  const ids = [userId1, userId2].sort();
  return `pm_${ids[0]}_${ids[1]}`;
}

// ==================== 红包功能 ====================

let currentRedPacketType = 'random';
let currentRedPacketPassword = '';  // 口令红包口令

// 显示发红包弹窗
function showSendRedPacketModal() {
  const chatInfo = getChatInfo();
  if (!chatInfo) {
    showToast('请先选择一个聊天', 'error');
    return;
  }

  // 判断是否是私聊
  const isPrivate = chatInfo.chatType === 'private';
  // 私聊默认普通红包，群聊/大厅默认拼手气
  const defaultType = isPrivate ? 'average' : 'random';
  currentRedPacketType = defaultType;
  currentRedPacketPassword = '';

  // 检查是否是顶级用户
  const isGodUser = myBadgeLevel === 9;

  // 私聊不显示拼手气选项
  let typeSelectorHtml = '';
  if (!isPrivate) {
    typeSelectorHtml = `
      <div class="red-packet-type-selector">
        <div class="red-packet-type-btn ${defaultType === 'random' ? 'active' : ''}" data-type="random" onclick="selectRedPacketType('random')">
          <span class="red-packet-type-label">拼手气红包</span>
          <span class="red-packet-type-desc">金额随机分配</span>
        </div>
        <div class="red-packet-type-btn ${defaultType === 'average' ? 'active' : ''}" data-type="average" onclick="selectRedPacketType('average')">
          <span class="red-packet-type-label">普通红包</span>
          <span class="red-packet-type-desc">平均分配金额</span>
        </div>
      </div>
    `;
  }

  // 顶级用户显示特殊红包类型
  const godTypeSelectorHtml = isGodUser ? `
    <div class="red-packet-god-types">
      <div class="red-packet-type-btn" data-type="zero" onclick="selectRedPacketType('zero')">
        <span class="red-packet-type-label">🎁 0元红包</span>
        <span class="red-packet-type-desc">免费发送，纯娱乐</span>
      </div>
      <div class="red-packet-type-btn" data-type="password" onclick="selectRedPacketType('password')">
        <span class="red-packet-type-label">🔐 口令红包</span>
        <span class="red-packet-type-desc">输入口令才能领取</span>
      </div>
    </div>
  ` : '';

  // 私聊最多1个红包
  const countHtml = isPrivate ? `
    <input type="hidden" id="red-packet-count" value="1">
  ` : `
    <div class="red-packet-input-group">
      <label>红包个数</label>
      <div class="red-packet-input-wrapper">
        <div class="input-group">
          <input type="number" id="red-packet-count" placeholder="个数" min="1" max="100" value="5">
        </div>
        <span class="red-packet-unit">个</span>
      </div>
    </div>
  `;

  const html = `
    <div class="send-red-packet-modal" id="sendRedPacketModal">
      <div class="send-red-packet-modal-content">
        <div class="send-red-packet-header">
          <h3>发红包</h3>
        </div>
        <div class="send-red-packet-body">
          ${typeSelectorHtml}
          ${godTypeSelectorHtml}
          <div id="red-packet-amount-group" class="red-packet-input-group">
            <label>金额 (元)</label>
            <div class="red-packet-input-wrapper">
              <div class="input-group">
                <input type="number" id="red-packet-amount" placeholder="金额" min="0.01" max="1000" value="1" step="0.01">
              </div>
              <span class="red-packet-unit">元</span>
            </div>
          </div>
          <div id="red-packet-password-group" class="red-packet-input-group hidden">
            <label>红包口令</label>
            <div class="red-packet-input-wrapper">
              <div class="input-group">
                <input type="text" id="red-packet-password" placeholder="设置口令" maxlength="20">
              </div>
            </div>
          </div>
          ${countHtml}
          <div class="red-packet-input-group">
            <label>祝福语</label>
            <textarea id="red-packet-greeting" class="red-packet-textarea" placeholder="恭喜发财,大吉大利">恭喜发财,大吉大利</textarea>
          </div>
        </div>
        <div class="send-red-packet-footer">
          <button class="send-red-packet-btn cancel" onclick="closeSendRedPacketModal()">取消</button>
          <button class="send-red-packet-btn submit" onclick="submitRedPacket()">塞钱进红包</button>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', html);
}

// 选择红包类型
function selectRedPacketType(type) {
  currentRedPacketType = type;
  document.querySelectorAll('.red-packet-type-btn').forEach(btn => {
    btn.classList.remove('active');
  });
  document.querySelector(`.red-packet-type-btn[data-type="${type}"]`).classList.add('active');

  // 处理特殊红包类型的UI显示
  const $amountGroup = $('#red-packet-amount-group');
  const $passwordGroup = $('#red-packet-password-group');

  if (type === 'zero') {
    // 0元红包：隐藏金额输入，金额设为0
    $amountGroup.addClass('hidden');
    $passwordGroup.addClass('hidden');
    $('#red-packet-amount').val('0');
  } else if (type === 'password') {
    // 口令红包：显示金额和口令输入
    $amountGroup.removeClass('hidden');
    $passwordGroup.removeClass('hidden');
  } else {
    // 普通红包：显示金额，隐藏口令
    $amountGroup.removeClass('hidden');
    $passwordGroup.addClass('hidden');
  }
}

// 获取当前聊天信息
function getChatInfo() {
  let chatType, chatId;

  if (currentFriend) {
    chatType = 'private';
    chatId = getChatKey(currentUser.id, currentFriend.id);
  } else if (currentChatType === 'hall') {
    chatType = 'hall';
    chatId = 'hall';
  } else if (currentGroup) {
    chatType = 'group';
    chatId = currentGroup.id;
  } else {
    return null;
  }

  return { chatType, chatId };
}

// 提交红包
async function submitRedPacket() {
  const isZeroRedPacket = currentRedPacketType === 'zero';
  const isPasswordRedPacket = currentRedPacketType === 'password';
  
  const amountYuan = parseFloat(document.getElementById('red-packet-amount').value || 0);
  const countInput = document.getElementById('red-packet-count');
  const count = countInput ? parseInt(countInput.value) : 1;
  const greeting = document.getElementById('red-packet-greeting').value.trim();
  
  // 获取口令（如果是口令红包）
  const passwordInput = document.getElementById('red-packet-password');
  const password = passwordInput ? passwordInput.value.trim() : '';
  
  // 转换为分（整数）
  const amount = Math.round(amountYuan * 100);
  
  // 0元红包不需要金额验证
  if (!isZeroRedPacket) {
    if (!amount || amount < 1) {
      showToast('请输入有效的金额', 'error');
      return;
    }
    
    // 限额10000000元 = 1000000000分
    if (amount > 1000000000) {
      showToast('单个红包金额不能超过1000元', 'error');
      return;
    }
    
    if (amount > userCoinBalance) {
      showToast(`余额不足，当前余额 ¥${formatMoney(userCoinBalance)}`, 'error');
      return;
    }
  }
  
  // 口令红包必须设置口令
  if (isPasswordRedPacket && !password) {
    showToast('请设置红包口令', 'error');
    return;
  }
  
  if (!count || count < 1 || count > 100) {
    showToast('红包数量必须在1-100之间', 'error');
    return;
  }
  
  // 0元红包不需要金额大于数量验证
  if (!isZeroRedPacket && amount < count) {
    showToast('金额不能少于红包数量（每人至少1分）', 'error');
    return;
  }

  const chatInfo = getChatInfo();
  if (!chatInfo) {
    showToast('请先选择一个聊天', 'error');
    return;
  }

  const response = await RedPacketAPI.createRedPacket({
    senderId: currentUser.id,
    chatType: chatInfo.chatType,
    chatId: chatInfo.chatId,
    type: currentRedPacketType,
    amount: amount,
    count: count,
    greeting: greeting || '恭喜发财,大吉大利',
    password: password,
    isGodUser: myBadgeLevel === 9
  });

  if (response.success) {
    showToast('红包发送成功', 'success');
    userCoinBalance = response.balance;
    updateCoinBalanceDisplay();
    closeSendRedPacketModal();
  } else {
    showToast(response.message || '发送失败', 'error');
  }
}

// 关闭发红包弹窗
function closeSendRedPacketModal() {
  const modal = document.getElementById('sendRedPacketModal');
  if (modal) {
    modal.remove();
  }
}


// ==================== 商城系统 ====================

// 初始化商城系统
async function initShopSystem() {
  if (!currentUser) return;
  
  // 先加载商品列表
  try {
    const response = await ShopAPI.getProducts();
    if (response.success) {
      shopProducts = response.data;
    }
  } catch (err) {
    console.error('加载商品列表失败:', err);
  }
  
  // 加载用户已装备的特效
  await loadUserEquippedEffects();
  
  // 应用特效
  applyEquippedEffects();
  
  // 尝试迁移旧数据（如果有）
  migrateLegacyGodSettings();
}

// 打开商城弹窗
function openShopModal() {
  if (!currentUser) return;
  
  // 加载余额
  updateShopBalance();
  
  // 加载商品列表
  loadShopProducts();
  
  // 显示弹窗
  $('#shop-modal').removeClass('hidden');
  
  // 默认显示商城标签
  switchShopTab('shop');
}

// 关闭商城弹窗
function closeShopModal() {
  $('#shop-modal').addClass('hidden');
  $('#shop-product-detail-modal').addClass('hidden');
}

// 更新商城显示的余额
async function updateShopBalance() {
  if (!currentUser) return;
  
  const response = await CoinsAPI.getUserCoins(currentUser.id);
  if (response.success) {
    const yuan = (response.data.balance / 100).toFixed(0);
    $('#shop-balance-num').text(Number(yuan).toLocaleString());
  }
}

// 切换标签页
function switchShopTab(tab) {
  $('.shop-tab').removeClass('active');
  $(`.shop-tab[data-tab="${tab}"]`).addClass('active');
  
  $('.shop-tab-content').removeClass('active');
  $(`#shop-tab-${tab}`).addClass('active');
  
  if (tab === 'inventory') {
    loadShopInventory();
  }
}

// 加载商品列表
async function loadShopProducts(filter = 'all') {
  try {
    const response = await ShopAPI.getProducts();
    if (!response.success) return;
    
    shopProducts = response.data;
    
    // 获取用户背包（用于显示已拥有）
    const inventoryRes = await ShopAPI.getInventory(currentUser.id);
    const ownedIds = inventoryRes.success 
      ? inventoryRes.data.items.map(item => item.item_id)
      : [];
    
    renderShopProducts(shopProducts, filter, ownedIds);
  } catch (err) {
    console.error('加载商品失败:', err);
  }
}

// 渲染商品列表
function renderShopProducts(products, filter, ownedIds) {
  const $list = $('#shop-products-list');
  $list.empty();
  
  // 筛选
  let filtered = products;
  if (filter !== 'all') {
    filtered = products.filter(p => p.type === filter);
  }
  
  if (filtered.length === 0) {
    $list.html('<div class="shop-empty"><i class="fas fa-box-open"></i><p>暂无商品</p></div>');
    return;
  }
  
  filtered.forEach(product => {
    const isOwned = ownedIds.includes(product.id);
    const rarityClass = `rarity-${product.rarity}`;
    const priceYuan = (product.price / 100).toFixed(0);
    
    const $card = $(`
      <div class="shop-product-card ${isOwned ? 'owned' : ''}" data-id="${product.id}">
        <div class="shop-product-icon">${product.icon}</div>
        <div class="shop-product-name">${product.name}</div>
        <div class="shop-product-rarity ${rarityClass}">${getRarityText(product.rarity)}</div>
        <div class="shop-product-price">
          <i class="fas fa-coins"></i> ${Number(priceYuan).toLocaleString()}
        </div>
      </div>
    `);
    
    $card.click(() => openProductDetail(product, isOwned));
    $list.append($card);
  });
}

// 获取稀有度文本
function getRarityText(rarity) {
  const map = {
    'common': '普通',
    'rare': '稀有',
    'epic': '史诗',
    'legendary': '传说',
    'mythical': '神话'
  };
  return map[rarity] || rarity;
}

// 打开商品详情
function openProductDetail(product, isOwned) {
  $('#shop-detail-name').text(product.name);
  $('#shop-detail-rarity').text(getRarityText(product.rarity)).attr('class', `shop-detail-rarity rarity-${product.rarity}`);
  $('#shop-detail-desc').text(product.description);
  $('#shop-detail-price').text(Number((product.price / 100).toFixed(0)).toLocaleString());
  $('#shop-detail-preview').text(product.icon);
  
  const $btn = $('#shop-buy-btn');
  if (isOwned) {
    $btn.html('<i class="fas fa-check"></i> 已拥有').prop('disabled', true).addClass('btn-disabled');
  } else {
    $btn.html('<i class="fas fa-shopping-cart"></i> 立即购买').prop('disabled', false).removeClass('btn-disabled');
    $btn.off('click').click(() => purchaseProduct(product.id));
  }
  
  $('#shop-product-detail-modal').removeClass('hidden');
}

// 购买商品
async function purchaseProduct(productId) {
  try {
    const response = await ShopAPI.purchase(currentUser.id, productId);
    
    if (response.success) {
      showToast(`成功购买！余额: ${Number((response.data.balance / 100).toFixed(0)).toLocaleString()}`, 'success');
      
      // 如果是首次购买入场特效，自动开启群聊入场展示开关
      if (response.data.entrance_display_enabled) {
        localStorage.setItem(`god_group_entrance_${currentUser.id}`, '1');
      }
      
      // 刷新余额
      updateShopBalance();
      
      // 关闭详情弹窗
      $('#shop-product-detail-modal').addClass('hidden');
      
      // 刷新商品列表
      loadShopProducts($('.shop-filter.active').data('filter') || 'all');
      
      // 刷新装备状态
      await loadUserEquippedEffects();
      applyEquippedEffects();
    } else {
      showToast(response.message || '购买失败', 'error');
    }
  } catch (err) {
    showToast('购买失败，请重试', 'error');
    console.error('购买失败:', err);
  }
}

// 加载背包
async function loadShopInventory() {
  try {
    const response = await ShopAPI.getInventory(currentUser.id);
    if (!response.success) return;
    
    userInventory = response.data;
    
    // 更新已装备显示
    $('#shop-equipped-frame .equipped-value').text(
      userInventory.active_frame ? getProductNameByClass(userInventory.active_frame, 'avatar_frame') : '未装备'
    ).toggleClass('empty', !userInventory.active_frame);
    
    $('#shop-equipped-theme .equipped-value').text(
      userInventory.active_theme ? getProductNameByClass(userInventory.active_theme, 'theme') : '未装备'
    ).toggleClass('empty', !userInventory.active_theme);
    
    $('#shop-equipped-entrance .equipped-value').text(
      userInventory.active_entrance ? getProductNameByClass(userInventory.active_entrance, 'entrance') : '未装备'
    ).toggleClass('empty', !userInventory.active_entrance);
    
    // 显示已装备的气泡
    $('#shop-equipped-bubble .equipped-value').text(
      userInventory.active_bubble ? getProductNameByClass(userInventory.active_bubble, 'bubble') : '未装备'
    ).toggleClass('empty', !userInventory.active_bubble);
    
    // 渲染背包列表
    renderShopInventory(userInventory.items);
  } catch (err) {
    console.error('加载背包失败:', err);
  }
}

// 根据 css_class 获取商品名称
function getProductNameByClass(cssClass, type) {
  const product = shopProducts.find(p => p.css_class === cssClass && p.type === type);
  return product ? product.name : cssClass;
}

// 渲染背包列表
function renderShopInventory(items) {
  const $list = $('#shop-inventory-list');
  $list.empty();
  
  if (items.length === 0) {
    $list.html('<div class="shop-empty"><i class="fas fa-box-open"></i><p>背包空空如也</p></div>');
    return;
  }
  
  items.forEach(item => {
    if (!item.product) return;
    
    const isActive = item.is_active;
    const $card = $(`
      <div class="shop-inventory-item ${isActive ? 'active' : ''}" data-id="${item.item_id}">
        <div class="shop-product-icon">${item.product.icon}</div>
        <div class="shop-product-name">${item.product.name}</div>
        <div class="shop-product-rarity rarity-${item.product.rarity}">${getRarityText(item.product.rarity)}</div>
      </div>
    `);
    
    $card.click(() => toggleEquipItem(item.item_id, isActive));
    $list.append($card);
  });
}

// 切换装备状态
async function toggleEquipItem(productId, isActive) {
  try {
    const response = await ShopAPI.equip(currentUser.id, productId, isActive);
    
    if (response.success) {
      showToast(response.message, 'success');
      
      // 更新缓存
      userEquippedEffects = {
        frame: response.data.active_frame,
        theme: response.data.active_theme,
        entrance: response.data.active_entrance,
        bubble: response.data.active_bubble
      };
      
      // 刷新背包显示
      loadShopInventory();
      
      // 应用特效
      applyEquippedEffects();
    } else {
      showToast(response.message || '操作失败', 'error');
    }
  } catch (err) {
    showToast('操作失败，请重试', 'error');
    console.error('装备失败:', err);
  }
}

// 加载用户已装备的特效
async function loadUserEquippedEffects() {
  if (!currentUser) return;
  
  try {
    const response = await ShopAPI.getEquipped(currentUser.id);
    if (response.success) {
      userEquippedEffects = {
        frame: response.data.frame,
        theme: response.data.theme,
        entrance: response.data.entrance,
        bubble: response.data.bubble
      };
      
      // 同步服务器端的入场特效展示开关状态到 localStorage
      // 只有服务器明确开启时才设置，避免覆盖用户本地手动关闭的设置
      if (response.data.entrance_display_enabled === true) {
        const localKey = `god_group_entrance_${currentUser.id}`;
        // 如果 localStorage 中没有设置，则使用服务器的状态
        if (localStorage.getItem(localKey) === null) {
          localStorage.setItem(localKey, '1');
        }
      }
    }
  } catch (err) {
    console.error('加载装备状态失败:', err);
  }
}

// 应用已装备的特效
function applyEquippedEffects() {
  if (!currentUser) return;
  
  // 应用主题
  if (userEquippedEffects.theme) {
    applyGodBackground(userEquippedEffects.theme);
  } else if (userEquippedEffects.theme === null) {
    // 明确卸下主题 - 移除特效
    applyGodBackground('');
  } else {
    // 如果商城没有装备，尝试 localStorage（兼容旧数据）
    const oldBg = localStorage.getItem(`god_bg_${currentUser.id}`);
    if (oldBg) applyGodBackground(oldBg);
  }
  
  // 应用头像框
  if (userEquippedEffects.frame) {
    applyGodAvatarFrame(userEquippedEffects.frame);
  } else if (userEquippedEffects.frame === null) {
    // 明确卸下头像框 - 移除特效
    applyGodAvatarFrame('');
  } else {
    const oldFrame = localStorage.getItem(`god_frame_${currentUser.id}`);
    if (oldFrame) applyGodAvatarFrame(oldFrame);
  }
}

// 兼容旧数据：将 localStorage 中的特效设置迁移到商城系统
async function migrateLegacyGodSettings() {
  if (!currentUser) return;
  
  const bg = localStorage.getItem(`god_bg_${currentUser.id}`);
  const frame = localStorage.getItem(`god_frame_${currentUser.id}`);
  const entrance = localStorage.getItem(`god_entrance_${currentUser.id}`);
  
  if (!bg && !frame && !entrance) return;
  
  try {
    // 获取当前背包
    const response = await ShopAPI.getInventory(currentUser.id);
    const inventory = response.data;
    
    // 如果背包已有物品，说明已经迁移过，跳过
    if (inventory.items && inventory.items.length > 0) return;
    
    // 构建要添加的物品列表（免费赠送已设置的特效）
    const itemsToAdd = [];
    
    if (bg) {
      const product = shopProducts.find(p => p.type === 'theme' && p.css_class === bg);
      if (product) itemsToAdd.push(product);
    }
    if (frame) {
      const product = shopProducts.find(p => p.type === 'avatar_frame' && p.css_class === frame);
      if (product) itemsToAdd.push(product);
    }
    if (entrance) {
      const product = shopProducts.find(p => p.type === 'entrance' && p.css_class === entrance);
      if (product) itemsToAdd.push(product);
    }
    
    // 这里需要后端支持批量添加免费物品
    // 暂时跳过，让用户在商城中重新购买或使用已拥有的
    console.log('检测到旧版特效设置，请在商城中购买使用');
  } catch (err) {
    console.error('迁移旧数据失败:', err);
  }
}

// ==================== 商城事件绑定 ====================
$(document).ready(function() {
  // 打开商城（从个人中心菜单）
  $(document).on('click', '#profile-center-shop', function() {
    openShopModal();
  });
  
  // 关闭商城
  $('#shop-modal-close').click(closeShopModal);
  
  // 标签切换
  $(document).on('click', '.shop-tab', function() {
    const tab = $(this).data('tab');
    switchShopTab(tab);
  });
  
  // 筛选按钮
  $(document).on('click', '.shop-filter', function() {
    $('.shop-filter').removeClass('active');
    $(this).addClass('active');
    loadShopProducts($(this).data('filter'));
  });
  
  // 关闭商品详情
  $('#shop-detail-close').click(function() {
    $('#shop-product-detail-modal').addClass('hidden');
  });
  
  // 初始化拖拽发送文件
  initDragAndDropUpload();
  
  // 消息容器滚动监听
  $('#messages-container').on('scroll', function() {
    updateScrollState('private');
  });
  $('#group-messages-container').on('scroll', function() {
    updateScrollState('hall');
  });
  $('#custom-group-messages-container').on('scroll', function() {
    updateScrollState('cg');
  });
});

// ==================== 拖拽发送文件 ====================
function initDragAndDropUpload() {
  // 私聊拖拽上传
  initChatDragDrop('#private-chat-container', '#messages-container', uploadFile);
  // 大厅拖拽上传
  initChatDragDrop('#group-chat-container', '#group-messages-container', uploadGroupFile);
  // 自建群拖拽上传
  initChatDragDrop('#custom-group-chat-container', '#custom-group-messages-container', uploadCgFile);
}

function initChatDragDrop(containerSelector, dropZoneSelector, uploadFn) {
  const $container = $(containerSelector);
  const $dropZone = $(dropZoneSelector);
  
  if (!$container.length || !$dropZone.length) {
    console.log('拖拽上传初始化失败：容器不存在', containerSelector, dropZoneSelector);
    return;
  }
  
  console.log('初始化拖拽上传:', containerSelector);
  
  let dragCounter = 0;
  
  // 拖拽进入
  $container.on('dragenter', function(e) {
    e.preventDefault();
    e.stopPropagation();
    dragCounter++;
    
    // 检查是否在正确的聊天状态
    const isValid = checkChatState(containerSelector);
    if (!isValid) return;
    
    $dropZone.addClass('drag-over');
    console.log('拖拽进入');
  });
  
  // 拖拽悬停
  $container.on('dragover', function(e) {
    e.preventDefault();
    e.stopPropagation();
    e.originalEvent.dataTransfer.dropEffect = 'copy';
  });
  
  // 拖拽离开
  $container.on('dragleave', function(e) {
    e.preventDefault();
    e.stopPropagation();
    dragCounter--;
    if (dragCounter === 0) {
      $dropZone.removeClass('drag-over');
    }
  });
  
  // 放置文件
  $container.on('drop', function(e) {
    e.preventDefault();
    e.stopPropagation();
    dragCounter = 0;
    $dropZone.removeClass('drag-over');
    
    // 检查当前是否在正确的聊天界面
    const isValid = checkChatState(containerSelector);
    if (!isValid) {
      console.log('不在正确的聊天状态，取消上传');
      return;
    }
    
    const files = e.originalEvent.dataTransfer.files;
    console.log('放置文件数量:', files.length);
    
    if (files.length > 0) {
      // 上传文件
      for (let i = 0; i < files.length; i++) {
        console.log('上传文件:', files[i].name);
        uploadFn(files[i]);
      }
      showToast(`正在上传 ${files.length} 个文件...`, 'info');
    }
  });
}

// 检查聊天状态
function checkChatState(containerSelector) {
  if (containerSelector === '#private-chat-container' && !currentFriend) return false;
  if (containerSelector === '#group-chat-container' && !isInGroupChat) return false;
  if (containerSelector === '#custom-group-chat-container' && !currentGroup) return false;
  return true;
}

// 自建群文件上传函数
function uploadCgFile(file) {
  if (!currentGroup) return;
  
  const formData = new FormData();
  formData.append('file', file);
  
  UploadApi.file(formData, {
    success: function(response) {
      if (response.success) {
        const isImage = file.type && file.type.startsWith('image/');
        const payload = {
          from: currentUser.id,
          groupId: currentGroup.id,
          content: response.fileUrl,
          type: isImage ? 'image' : 'file',
          fileName: response.fileName,
          fileSize: response.fileSize
        };
        socket.emit('send_custom_group_message', payload);
      }
    }
  });
}

// ==================== 消息滚动控制 ====================
// 检测是否在底部
function checkIsAtBottom(container) {
  const $container = $(container);
  const scrollHeight = $container[0].scrollHeight;
  const scrollTop = $container.scrollTop();
  const clientHeight = $container[0].clientHeight;
  // 允许 50px 误差
  return scrollHeight - scrollTop - clientHeight < 50;
}

// 更新滚动状态
function updateScrollState(chatType) {
  let container;
  // 将 chatType 映射到 scrollStates 的键
  let stateKey;
  switch(chatType) {
    case 'private': 
      container = '#messages-container'; 
      stateKey = 'pm';
      break;
    case 'hall': 
      container = '#group-messages-container'; 
      stateKey = 'hall';
      break;
    case 'cg': 
      container = '#custom-group-messages-container'; 
      stateKey = 'cg';
      break;
    default: return;
  }
  
  // 确保 scrollStates[stateKey] 存在
  if (!scrollStates[stateKey]) return;
  
  scrollStates[stateKey].isAtBottom = checkIsAtBottom(container);
  
  // 如果手动滚动到底部，隐藏新消息提示
  if (scrollStates[stateKey].isAtBottom && scrollStates[stateKey].hasNewMessage) {
    hideNewMessageIndicator(chatType);
  }
}

// 显示新消息提示
function showNewMessageIndicator(chatType) {
  const stateKey = chatType === 'private' ? 'pm' : chatType === 'hall' ? 'hall' : 'cg';
  if (!scrollStates[stateKey]) return;
  scrollStates[stateKey].hasNewMessage = true;
  const btnId = chatType === 'private' ? '#pm-new-msg-btn' : 
                chatType === 'hall' ? '#hall-new-msg-btn' : '#cg-new-msg-btn';
  $(btnId).removeClass('hidden');
}

// 隐藏新消息提示
function hideNewMessageIndicator(chatType) {
  const stateKey = chatType === 'private' ? 'pm' : chatType === 'hall' ? 'hall' : 'cg';
  if (!scrollStates[stateKey]) return;
  scrollStates[stateKey].hasNewMessage = false;
  const btnId = chatType === 'private' ? '#pm-new-msg-btn' : 
                chatType === 'hall' ? '#hall-new-msg-btn' : '#cg-new-msg-btn';
  $(btnId).addClass('hidden');
}

// 智能滚动到底部
function smartScrollToBottom(chatType) {
  // 映射 chatType 到 scrollStates 的键
  const stateKey = chatType === 'private' ? 'pm' : chatType === 'hall' ? 'hall' : 'cg';
  
  if (scrollStates[stateKey].isAtBottom) {
    // 用户在底部，自动滚动
    let container;
    switch(chatType) {
      case 'private': container = '#messages-container'; break;
      case 'hall': container = '#group-messages-container'; break;
      case 'cg': container = '#custom-group-messages-container'; break;
      default: return;
    }
    const $container = $(container);
    $container.scrollTop($container[0].scrollHeight);
  } else {
    // 用户不在底部，显示提示
    showNewMessageIndicator(chatType);
  }
}

// 滚动到底部并隐藏提示
function scrollToBottomAndHide(chatType) {
  hideNewMessageIndicator(chatType);
  let container;
  switch(chatType) {
    case 'private': container = '#messages-container'; break;
    case 'hall': container = '#group-messages-container'; break;
    case 'cg': container = '#custom-group-messages-container'; break;
    default: return;
  }
  const $container = $(container);
  $container.scrollTop($container[0].scrollHeight);
}

// ==================== 搜索文字高亮 ====================
function highlightSearchInBubble($bubble, keywordRaw) {
  if (!keywordRaw || !keywordRaw.trim()) return;

  if (!$bubble.data('original-html')) {
    $bubble.data('original-html', $bubble.html());
  }

  const tokens = keywordRaw.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return;

  const localRe = new RegExp('(' + tokens.map(function(t) { return escapeRegex(t); }).join('|') + ')', 'gi');

  function highlightTextNode(textNode) {
    const text = textNode.nodeValue;
    if (!text) return;
    localRe.lastIndex = 0;
    if (!localRe.test(text)) return;
    localRe.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let m;
    while ((m = localRe.exec(text)) !== null) {
      if (m.index > last) {
        frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      }
      const span = document.createElement('span');
      span.className = 'search-text-highlight';
      span.textContent = m[0];
      frag.appendChild(span);
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    textNode.parentNode.replaceChild(frag, textNode);
  }

  function walk(el) {
    const children = Array.from(el.childNodes);
    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      if (node.nodeType === 3) {
        highlightTextNode(node);
      } else if (node.nodeType === 1) {
        const tag = node.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE') continue;
        if (node.classList && node.classList.contains('search-text-highlight')) continue;
        walk(node);
      }
    }
  }

  $bubble.html($bubble.data('original-html'));
  walk($bubble[0]);
}

function clearSearchHighlightInBubble($bubble) {
  const originalHtml = $bubble.data('original-html');
  if (originalHtml) {
    $bubble.html(originalHtml);
    $bubble.removeData('original-html');
  }
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}


// ==================== 机器人正在输入动画 ====================

/**
 * 显示机器人正在输入动画
 * @param {string} containerId - 消息容器ID
 * @param {Object} botUser - 机器人用户信息
 */
function showBotTypingIndicator(containerId, botUser) {
  const $container = $('#' + containerId);
  if (!$container.length) return;
  
  // 如果已经存在，则不重复添加
  if ($container.find('.bot-typing-container').length) return;
  
  const avatar = botUser && botUser.avatar ? botUser.avatar : '/uploads/kimi-avatar.svg';
  const nickname = botUser && (botUser.nickname || botUser.username) ? (botUser.nickname || botUser.username) : '🤖 AI';
  
  const typingHtml = `
    <div class="bot-typing-container" id="bot-typing-indicator">
      <div class="message-avatar">
        <img src="${avatar}" alt="${nickname}">
      </div>
      <div class="typing-content">
        <div class="typing-sender">${escapeHtml(nickname)} <span class="bot-badge">AI</span></div>
        <div class="bot-typing-indicator thinking-dots" aria-hidden="true">
          <span class="dot"></span>
          <span class="dot"></span>
          <span class="dot"></span>
        </div>
      </div>
    </div>
  `;
  
  $container.append(typingHtml);
  
  // 滚动到底部
  $container.scrollTop($container[0].scrollHeight);
}

/**
 * 移除机器人正在输入动画
 * @param {string} containerId - 消息容器ID
 */
function removeBotTypingIndicator(containerId) {
  const $container = $('#' + containerId);
  if (!$container.length) return;
  
  $container.find('#bot-typing-indicator').remove();
}

