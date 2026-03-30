/**
 * 用户体验增强功能集合
 * 包含：定时消息、粘贴发送、搜索高亮、快捷键、未读定位、拍一拍、虚拟滚动、懒加载
 */

// ==================== 5. 消息定时发送 ====================
let scheduledMessages = JSON.parse(localStorage.getItem('scheduledMessages') || '[]');

function scheduleMessage(payload, sendTime, sendFn) {
  const scheduledId = Date.now().toString();
  const task = {
    id: scheduledId,
    payload,
    sendTime,
    chatType: currentChatType,
    createdAt: Date.now()
  };
  scheduledMessages.push(task);
  localStorage.setItem('scheduledMessages', JSON.stringify(scheduledMessages));
  showToast('消息已定时：' + new Date(sendTime).toLocaleString(), 'success');
  return scheduledId;
}

// 每分钟检查定时消息
setInterval(() => {
  const now = Date.now();
  const toSend = scheduledMessages.filter(m => m.sendTime <= now && !m.sent);
  toSend.forEach(task => {
    task.sent = true;
    // 根据 chatType 发送
    if (task.chatType === 'private') {
      socket.emit('send_message', task.payload);
    } else if (task.chatType === 'hall') {
      socket.emit('send_group_message', task.payload);
    } else if (task.chatType === 'cg') {
      socket.emit('send_custom_group_message', task.payload);
    }
  });
  if (toSend.length > 0) {
    scheduledMessages = scheduledMessages.filter(m => !m.sent);
    localStorage.setItem('scheduledMessages', JSON.stringify(scheduledMessages));
  }
}, 60000);

// ==================== 6. 粘贴板发送图片 ====================
function initPasteUpload() {
  $(document).on('paste', function(e) {
    if (!currentFriend && !isInGroupChat && !currentGroup) return;
    if (typeof uploadFile !== 'function') return; // 等待app.js加载完成
    
    const items = e.originalEvent.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const blob = items[i].getAsFile();
        const file = new File([blob], 'pasted-image-' + Date.now() + '.png', { type: 'image/png' });
        
        // 根据当前聊天类型选择上传函数
        if (currentFriend && typeof uploadFile === 'function') uploadFile(file);
        else if (isInGroupChat && typeof uploadGroupFile === 'function') uploadGroupFile(file);
        else if (currentGroup && typeof uploadCgFile === 'function') uploadCgFile(file);
        
        showToast('图片已粘贴', 'success');
        e.preventDefault();
        break;
      }
    }
  });
}

// ==================== 7. 消息搜索高亮 ====================
function highlightSearchText($container, keyword) {
  if (!keyword) return;
  
  const regex = new RegExp('(' + escapeRegex(keyword) + ')', 'gi');
  $container.find('.message-bubble').each(function() {
    const $bubble = $(this);
    const html = $bubble.html();
    if (html.indexOf('search-highlight') === -1) {
      $bubble.html(html.replace(regex, '<span class="search-highlight">$1</span>'));
    }
  });
}

function clearSearchHighlight($container) {
  $container.find('.search-highlight').each(function() {
    const $span = $(this);
    $span.replaceWith($span.text());
  });
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ==================== 8. 键盘快捷键 ====================
function initKeyboardShortcuts() {
  $(document).on('keydown', function(e) {
    // ESC - 关闭所有弹窗
    if (e.key === 'Escape') {
      $('.modal').addClass('hidden');
      return;
    }
    
    // Ctrl/Cmd + K - 快速搜索好友
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      $('#search-input').focus().select();
      return;
    }
    
    // Ctrl/Cmd + Shift + F - 搜索聊天记录
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'F') {
      e.preventDefault();
      if (currentChatType === 'private') $('#menu-search-msg').click();
      else if (currentChatType === 'hall') $('#menu-hall-search').click();
      else if (currentChatType === 'cg') $('#menu-cg-search').click();
      return;
    }
    
    // Ctrl/Cmd + 数字 - 切换聊天
    if ((e.ctrlKey || e.metaKey) && e.key >= '1' && e.key <= '9') {
      e.preventDefault();
      const index = parseInt(e.key) - 1;
      const $friends = $('#friend-list .friend-item');
      if ($friends.eq(index).length) {
        $friends.eq(index).click();
      }
      return;
    }
  });
}

// ==================== 9. 未读消息滚动定位 ====================
function scrollToFirstUnread(chatType) {
  let container, unreadSelector;
  switch(chatType) {
    case 'private':
      container = '#messages-container';
      unreadSelector = '.message.received:not(.read)';
      break;
    case 'hall':
      container = '#group-messages-container';
      unreadSelector = '.message:not([data-read])';
      break;
    case 'cg':
      container = '#custom-group-messages-container';
      unreadSelector = '.message:not([data-read])';
      break;
    default: return;
  }
  
  const $firstUnread = $(container).find(unreadSelector).first();
  if ($firstUnread.length) {
    $firstUnread[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    $firstUnread.addClass('at-jumped');
    setTimeout(() => $firstUnread.removeClass('at-jumped'), 2000);
  } else {
    // 没有未读消息，滚动到底部
    const $c = $(container);
    $c.scrollTop($c[0].scrollHeight);
  }
}

// 初始化未读消息点击跳转
function initUnreadBadgeClick() {
  // 好友列表未读点击
  $(document).on('click', '.friend-item .unread-badge', function(e) {
    e.stopPropagation();
    const friendId = $(this).closest('.friend-item').data('friend-id');
    if (friendId) {
      // 先打开聊天
      $(this).closest('.friend-item').click();
      // 延迟滚动到未读
      setTimeout(() => scrollToFirstUnread('private'), 300);
    }
  });
  
  // 群列表未读点击
  $(document).on('click', '.friend-item .group-badge', function(e) {
    e.stopPropagation();
    const groupId = $(this).closest('.friend-item').data('group-id');
    if (groupId) {
      $(this).closest('.friend-item').click();
      setTimeout(() => scrollToFirstUnread('cg'), 300);
    }
  });
}

// ==================== 10. 拍一拍功能 ====================
function nudgeUser(userId, userName) {
  if (!currentFriend && !currentGroup) return;
  
  const payload = {
    from: currentUser.id,
    fromName: currentUser.nickname || currentUser.username,
    to: userId,
    type: 'nudge',
    timestamp: Date.now()
  };
  
  socket.emit('nudge', payload);
  
  // 本地显示
  showNudgeAnimation(userId, '我');
  showToast(`你拍了拍 ${userName}`, 'info');
}

function showNudgeAnimation(userId, name) {
  const $avatar = $(`.message-avatar[data-user-id="${userId}"]`).first();
  if ($avatar.length) {
    $avatar.addClass('nudge-animation');
    setTimeout(() => $avatar.removeClass('nudge-animation'), 1000);
  }
  
  // 显示提示
  const $container = $('#messages-container, #group-messages-container, #custom-group-messages-container').filter(':visible');
  if ($container.length) {
    const $tip = $(`<div class="nudge-tip">${name} 拍了拍你</div>`);
    $container.append($tip);
    setTimeout(() => $tip.fadeOut(() => $tip.remove()), 3000);
  }
}

// ==================== 11. 虚拟滚动优化 ====================
class VirtualScroller {
  constructor(container, itemHeight = 60, buffer = 5) {
    this.container = container;
    this.itemHeight = itemHeight;
    this.buffer = buffer;
    this.items = [];
    this.visibleRange = { start: 0, end: 0 };
    
    $(container).on('scroll', () => this.onScroll());
  }
  
  setItems(items) {
    this.items = items;
    this.updateVisibleRange();
  }
  
  onScroll() {
    this.updateVisibleRange();
  }
  
  updateVisibleRange() {
    const $c = $(this.container);
    const scrollTop = $c.scrollTop();
    const clientHeight = $c[0].clientHeight;
    
    const start = Math.max(0, Math.floor(scrollTop / this.itemHeight) - this.buffer);
    const end = Math.min(this.items.length, Math.ceil((scrollTop + clientHeight) / this.itemHeight) + this.buffer);
    
    if (start !== this.visibleRange.start || end !== this.visibleRange.end) {
      this.visibleRange = { start, end };
      this.render();
    }
  }
  
  render() {
    // 实际渲染逻辑由具体使用场景实现
  }
}

// ==================== 12. 图片懒加载 ====================
function initLazyLoadImages() {
  const imageObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const img = entry.target;
        img.src = img.dataset.src;
        img.classList.remove('lazy-image');
        observer.unobserve(img);
      }
    });
  }, { rootMargin: '50px' });
  
  // 监听所有懒加载图片
  $(document).on('DOMNodeInserted', function(e) {
    if ($(e.target).find('.lazy-image').length) {
      $(e.target).find('.lazy-image').each(function() {
        imageObserver.observe(this);
      });
    }
  });
}

// ==================== 初始化所有增强功能 ====================
$(document).ready(function() {
  initPasteUpload();
  initKeyboardShortcuts();
  initLazyLoadImages();
  initUnreadBadgeClick();
});
