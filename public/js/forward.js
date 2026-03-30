/** 消息转发功能（从 app.js 剥离） */
// 批量转发
function batchForwardMessages() {
  if (selectedMessages.size === 0) {
    showToast('请至少选择一条消息', 'warning');
    return;
  }
  
  const sortedMessages = getSelectedMessagesSorted();
  const msgIds = sortedMessages.map(m => m.id);
  
  // 暂存选中的消息ID
  window._batchForwardMsgIds = msgIds;
  
  // 如果只有一条消息，直接进入转发目标选择
  if (msgIds.length === 1) {
    showBatchForwardModal(msgIds, 'single');
    return;
  }
  
  // 多条消息，显示转发方式选择弹窗
  $('#forward-type-count').text(msgIds.length);
  $('#forward-type-modal').removeClass('hidden');
  
  // 绑定选择事件
  $('#forward-type-single').off('click').on('click', function() {
    $('#forward-type-modal').addClass('hidden');
    showBatchForwardModal(msgIds, 'single');
  });
  
  $('#forward-type-merged').off('click').on('click', function() {
    $('#forward-type-modal').addClass('hidden');
    showBatchForwardModal(msgIds, 'merged');
  });
}

// 显示批量转发弹窗
/** 从已渲染的 DOM 读取投票 ID（与 vote.js 中 .vote-preview-card / placeholder 一致） */
function readVoteIdFromDom($msg) {
  const $with = $msg.find('.vote-preview-card[data-vote-id], .vote-preview-card-placeholder[data-vote-id], .vote-card[data-vote-id], .vote-card-placeholder[data-vote-id]');
  if ($with.length) return ($with.first().attr('data-vote-id') || '').trim();
  const any = $msg.find('[data-vote-id]').first();
  return any.length ? (any.attr('data-vote-id') || '').trim() : '';
}

// forwardMode: 'single' 逐条转发, 'merged' 合并转发
function showBatchForwardModal(msgIds, forwardMode) {
  // 保存转发模式
  window._forwardMode = forwardMode || 'single';
  
  // 先获取最新好友在线状态，再渲染转发列表
  FriendApi.listFriends(currentUser.id, {
    success(res) {
      if (res && res.success) {
        friends = res.friends;
      }
      renderForwardList();
      $('#forward-modal').removeClass('hidden');
      $('#forward-footer').addClass('hidden');
      $('#forward-search').val('');
    },
    error() {
      renderForwardList();
      $('#forward-modal').removeClass('hidden');
      $('#forward-footer').addClass('hidden');
      $('#forward-search').val('');
    }
  });
}

// 确认批量转发 - 合并转发
function confirmBatchForward() {
  if (!window._batchForwardMsgIds || !window._forwardTarget) {
    showToast('错误：缺少转发数据', 'error');
    return;
  }
  
  const msgIds = window._batchForwardMsgIds;
  const targetType = window._forwardTarget.type;
  const targetId = window._forwardTarget.id;
  
  // 获取当前聊天区域的容器
  const $container = getChatContainer(currentMultiSelectChat);
  
  // 收集所有消息数据
  const mergedMessages = [];
  msgIds.forEach(msgId => {
    // 在当前聊天容器中查找消息元素
    const $msg = $container.find(`.message[data-message-id="${msgId}"]`);
    if ($msg.length) {
      const msgData = extractMessageData($msg);
      if (msgData) mergedMessages.push(msgData);
    }
  });
  
  if (mergedMessages.length === 0) {
    showToast('没有可转发的消息，提取数据失败', 'error');
    return;
  }
  
  // 构建合并转发消息
  const payload = {
    type: 'merged_forward',
    content: JSON.stringify(mergedMessages),
    fileName: `${mergedMessages.length}条聊天记录`,
    mergedCount: mergedMessages.length,
    from: currentUser.id,
    fromUser: {
      id: currentUser.id,
      nickname: currentUser.nickname,
      username: currentUser.username,
      avatar: currentUser.avatar
    }
  };
  
  // 发送到目标
  if (targetType === 'hall') {
    socket.emit('send_group_message', payload);
  } else if (targetType === 'group') {
    payload.groupId = targetId;
    socket.emit('send_custom_group_message', payload);
  } else if (targetType === 'friend') {
    payload.to = targetId;
    socket.emit('send_message', payload);
  }
  
  showToast(`已合并转发 ${mergedMessages.length} 条消息`, 'success');
  
  // 关闭弹窗
  $('#forward-modal').addClass('hidden');
  clearForwardModalState();

  exitMultiSelectMode();
}

// 确认逐条转发
function confirmSingleForward() {
  if (!window._batchForwardMsgIds || !window._forwardTarget) return;
  
  const msgIds = window._batchForwardMsgIds;
  const targetType = window._forwardTarget.type;
  const targetId = window._forwardTarget.id;
  
  // 按时间顺序逐条转发
  let forwardedCount = 0;
  
  msgIds.forEach((msgId, index) => {
    const $msg = $(`.message[data-message-id="${msgId}"]`);
    if (!$msg.length) return;
    
    const msgData = extractMessageData($msg);
    if (!msgData) return;
    
    // 构建转发消息载荷
    const payload = {
      from: currentUser.id,
      type: msgData.type,
      content: msgData.content,
      forwarded: true
    };
    
    // 投票消息：客户端渲染投票卡片依赖 message.voteId
    if (msgData.type === 'vote') {
      payload.voteId = msgData.voteId || msgData.content || null;
    }
    
    // 根据类型添加额外字段
    if (msgData.type === 'file' || msgData.type === 'image') {
      payload.fileName = msgData.fileName;
      payload.fileSize = msgData.fileSize;
    }
    if (msgData.duration) {
      payload.duration = msgData.duration;
    }
    
    // 根据目标类型发送
    if (targetType === 'hall') {
      socket.emit('send_group_message', payload);
      forwardedCount++;
    } else if (targetType === 'group') {
      payload.groupId = targetId;
      socket.emit('send_custom_group_message', payload);
      forwardedCount++;
    } else if (targetType === 'friend') {
      payload.to = targetId;
      socket.emit('send_message', payload);
      forwardedCount++;
    }
  });
  
  showToast(`已逐条转发 ${forwardedCount} 条消息`, 'success');
  
  // 关闭弹窗
  $('#forward-modal').addClass('hidden');
  clearForwardModalState();

  exitMultiSelectMode();
}

// 提取消息数据
function extractMessageData($msg) {
  const msgId = $msg.attr('data-message-id');
  const msgType = $msg.attr('data-msg-type') || 'text';
  const isSent = $msg.attr('data-is-sent') === 'true';
  const timestamp = parseInt($msg.attr('data-timestamp') || Date.now());
  const fromId = $msg.attr('data-from-id') || $msg.attr('data-from') || (isSent ? currentUser.id : '');

  let content = '', voteId = '', fileName = '', duration = '', fileSize = 0;
  let senderName = '';
  let senderAvatar = null;
  
  // 获取发送者信息和头像
  if (isSent) {
    senderName = currentUser.nickname || currentUser.username;
    senderAvatar = currentUser.avatar;
  } else {
    senderName = $msg.find('.message-sender').text() || 
                 (currentFriend ? getFriendDisplayName(currentFriend) : '对方');
    // 尝试从头像img元素获取头像URL
    const $avatarImg = $msg.find('.message-avatar img');
    if ($avatarImg.length) {
      senderAvatar = $avatarImg.attr('src');
    } else if (currentFriend && currentFriend.avatar) {
      senderAvatar = currentFriend.avatar;
    }
  }
  
  // 提取内容
  if (msgType === 'text') {
    content = $msg.find('.msg-text-content').text();
  } else if (msgType === 'image') {
    content = $msg.find('.message-image').attr('src') || '';
  } else if (msgType === 'video') {
    // 修复：使用正确的类名提取视频URL
    content = $msg.find('.message-video-thumbnail').attr('src') || '';
    duration = $msg.find('.message-video-duration').text() || '';
  } else if (msgType === 'file') {
    const onclickAttr = $msg.find('.message-file').attr('onclick') || '';
    const match = onclickAttr.match(/'([^']+)'/);
    content = match ? match[1] : '';
    fileName = $msg.find('.message-file-name').text();
    const sizeText = $msg.find('.message-file-size').text();
    fileSize = parseFileSize(sizeText);
  } else if (msgType === 'vote') {
    voteId = readVoteIdFromDom($msg);
    content = voteId || '';
  } else if (msgType === 'merged_forward') {
    // 合并转发消息：从消息元素的 data-raw-content 属性提取内容
    const rawContent = $msg.attr('data-raw-content') || '';
    if (rawContent) {
      // 解码 encodeURIComponent 编码的内容
      try {
        content = decodeURIComponent(rawContent);
        JSON.parse(content);
      } catch (e) {
        // 如果解码失败，尝试直接使用（兼容旧数据）
        content = rawContent;
        try {
          JSON.parse(content);
        } catch (e2) { /* 仍可能为旧格式非 JSON */ }
      }
    }
    fileName = $msg.find('.merged-forward-title').text() || '聊天记录';
    // 即使 content 为空也继续，避免返回 null
    if (!content) content = '[]';
  } else {
    // 其他类型：尝试提取文本内容
    content = $msg.find('.message-content').text();
  }
  
  if (!content && msgType !== 'file' && msgType !== 'vote') {
    return null;
  }
  if (msgType === 'vote' && !voteId) {
    return null;
  }
  
  return {
    id: msgId,
    type: msgType,
    content: content,
    voteId: voteId || null,
    fileName: fileName,
    fileSize: fileSize,
    duration: duration,
    senderName: senderName,
    isSent: isSent,
    from: fromId,
    fromUser: {
      id: fromId,
      nickname: senderName,
      username: senderName,
      avatar: senderAvatar
    },
    timestamp: timestamp,
    timeStr: formatTime(new Date(timestamp))
  };
}

// 解析文件大小文本为字节数
function parseFileSize(sizeText) {
  if (!sizeText) return 0;
  const match = sizeText.match(/([\d.]+)\s*(B|KB|MB|GB)/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  const unit = match[2].toUpperCase();
  const units = { B: 1, KB: 1024, MB: 1024*1024, GB: 1024*1024*1024 };
  return Math.round(num * (units[unit] || 1));
}

// 获取合并转发预览文本
function getMergedForwardPreview(msg) {
  try {
    const mergedData = JSON.parse(msg.content || '[]');
    if (!Array.isArray(mergedData) || mergedData.length === 0) return '';
    
    // 取前3条作为预览
    const previews = mergedData.slice(0, 3).map(item => {
      const sender = item.senderName || (item.fromUser ? (item.fromUser.nickname || item.fromUser.username) : '未知');
      let content = '';
      switch (item.type) {
        case 'text': content = item.content; break;
        case 'image': content = '[图片]'; break;
        case 'video': content = '[视频]'; break;
        case 'file': content = `[文件] ${item.fileName || ''}`; break;
        case 'vote': content = '[投票]'; break;
        case 'merged_forward': content = '[聊天记录]'; break;
        case 'system': content = '[系统消息]'; break;
        default: content = item.content || '';
      }
      // 截断长文本
      if (content.length > 25) content = content.substring(0, 25) + '...';
      return `${sender}: ${content}`;
    });
    
    return previews.join('\n');
  } catch (e) {
    return '';
  }
}

// 打开合并转发查看器（从卡片点击）
// msgId: 消息ID
// cardElement: 卡片元素（用于获取父消息元素）
function openMergedForwardViewer(msgId, cardElement) {
  const $msg = $(cardElement).closest('.message');
  const rawContent = $msg.attr('data-raw-content') || '';
  
  if (!rawContent) {
    showToast('无法获取聊天记录内容', 'error');
    return;
  }
  
  // 解码 encodeURIComponent 编码的内容
  let content;
  try {
    content = decodeURIComponent(rawContent);
  } catch (e) {
    content = rawContent;
  }
  openMergedForwardViewerWithContent(msgId, content);
}

// 打开合并转发查看器（直接传入内容）
function openMergedForwardViewerWithContent(msgId, content) {
  try {
    const mergedData = JSON.parse(content || '[]');
    if (!Array.isArray(mergedData)) return;
    
    // 构建聊天记录HTML
    let html = '<div class="merged-forward-list">';
    mergedData.forEach(item => {
      const type = item.type || 'text';
      // 判断是否是发送的消息：优先使用from字段，其次使用isSent字段
      const isSent = item.from === currentUser.id || item.isSent === true;
      let contentHtml = '';
      
      // 获取发送者信息
      const senderName = item.fromUser ? (item.fromUser.nickname || item.fromUser.username) : (item.senderName || '未知用户');
      const avatarUrl = item.fromUser && item.fromUser.avatar ? item.fromUser.avatar : null;
      const avatarHtml = avatarUrl 
        ? `<img src="${avatarUrl}" alt="avatar" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"><i class="fas fa-user-circle" style="display:none;"></i>`
        : `<i class="fas fa-user-circle"></i>`;
      
      // 根据消息类型生成内容
      switch (type) {
        case 'text':
          contentHtml = `<div class="merged-msg-bubble text-bubble"><span class="merged-msg-text">${escapeHtml(item.content || '')}</span></div>`;
          break;
        case 'image':
          contentHtml = `<div class="merged-msg-bubble"><img src="${item.content}" class="merged-msg-image" onclick="openImageViewer(this)"></div>`;
          break;
        case 'video':
          contentHtml = `<div class="merged-msg-bubble"><div class="merged-msg-video" onclick="openVideoPlayer('${item.content}')"><i class="fas fa-play-circle"></i><span>视频</span></div></div>`;
          break;
        case 'file':
          contentHtml = `<div class="merged-msg-bubble"><div class="merged-msg-file" onclick="downloadFile('${item.content}', '${item.fileName || '文件'}')"><div class="merged-msg-file-icon"><i class="fas fa-file"></i></div><div class="merged-msg-file-info"><div class="merged-msg-file-name">${escapeHtml(item.fileName || '文件')}</div><div class="merged-msg-file-size">${formatFileSize(item.fileSize || 0)}</div></div></div></div>`;
          break;
        case 'vote':
          // 投票消息：添加点击查看功能
          contentHtml = `<div class="merged-msg-bubble"><div class="merged-msg-vote" onclick="viewVoteInMerged('${item.content}')" style="cursor: pointer;"><i class="fas fa-poll"></i><span>投票消息（点击查看）</span></div></div>`;
          break;
        case 'merged_forward':
          contentHtml = `<div class="merged-msg-bubble"><div class="merged-msg-forward"><i class="fas fa-comments"></i><span>聊天记录</span></div></div>`;
          break;
        case 'system':
          contentHtml = `<div class="merged-msg-bubble"><div class="merged-msg-system"><i class="fas fa-info-circle"></i><span>${escapeHtml(item.content || '系统消息')}</span></div></div>`;
          break;
        default:
          contentHtml = `<div class="merged-msg-bubble text-bubble"><span class="merged-msg-text">${escapeHtml(item.content || '')}</span></div>`;
      }
      
      // 时间
      const time = item.timestamp ? formatTime(new Date(item.timestamp)) : (item.timeStr || '');
      
      html += `
        <div class="merged-msg-item ${isSent ? 'sent' : ''}">
          <div class="merged-msg-avatar">${avatarHtml}</div>
          <div class="merged-msg-content">
            <div class="merged-msg-sender">${escapeHtml(senderName)}</div>
            ${contentHtml}
            ${time ? `<span class="merged-msg-time">${time}</span>` : ''}
          </div>
        </div>
      `;
    });
    html += '</div>';
    
    // 显示弹窗
    showMergedForwardModal(html, mergedData.length);
  } catch (e) {
    console.error('打开合并转发失败:', e);
    showToast('无法查看聊天记录', 'error');
  }
}

// 显示合并转发弹窗
function showMergedForwardModal(contentHtml, count) {
  // 移除已存在的弹窗
  $('#merged-forward-viewer-modal').remove();
  
  const modal = `
    <div id="merged-forward-viewer-modal" class="modal">
      <div class="modal-content merged-forward-viewer-content">
        <div class="modal-header">
          <h3><i class="fas fa-comments"></i> 聊天记录 (${count}条)</h3>
          <button class="close-btn" onclick="$('#merged-forward-viewer-modal').remove()"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body merged-forward-viewer-body">
          ${contentHtml}
        </div>
      </div>
    </div>
  `;
  
  $('body').append(modal);
  
  // 点击遮罩关闭
  $('#merged-forward-viewer-modal').click(function(e) {
    if (e.target === this) $(this).remove();
  });
}

// 查看合并转发中的投票消息
function viewVoteInMerged(voteId) {
  if (!voteId) {
    showToast('无法查看投票详情', 'error');
    return;
  }
  
  // 从服务端获取投票详情
  VoteApi.get(voteId, {
    success: function(res) {
      if (res.success && res.vote) {
        showVoteResultModal(res.vote);
      } else {
        showToast('投票不存在或已被删除', 'warning');
      }
    },
    error: function() {
      showToast('无法查看投票详情', 'error');
    }
  });
}

// 显示投票结果弹窗
function showVoteResultModal(vote) {
  const options = vote.options || [];
  const voters = vote.voters || {};
  const totalVotes = Object.values(voters).length;
  
  let optionsHtml = '';
  options.forEach((opt, index) => {
    const votes = Object.values(voters).filter(v => v === index).length;
    const percentage = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
    
    optionsHtml += `
      <div class="vote-result-option">
        <div class="vote-option-text">${escapeHtml(opt.text)}</div>
        <div class="vote-option-bar">
          <div class="vote-option-progress" style="width: ${percentage}%"></div>
        </div>
        <div class="vote-option-count">${votes}票 (${percentage}%)</div>
      </div>
    `;
  });
  
  const modal = `
    <div id="vote-result-modal" class="modal">
      <div class="modal-content" style="max-width: 500px;">
        <div class="modal-header">
          <h3><i class="fas fa-poll"></i> ${escapeHtml(vote.question || '投票')}</h3>
          <button class="close-btn" onclick="$('#vote-result-modal').remove()"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body">
          <div class="vote-result-list">
            ${optionsHtml}
          </div>
          <div class="vote-result-total">
            <i class="fas fa-users"></i> 共 ${totalVotes} 人参与投票
          </div>
        </div>
      </div>
    </div>
  `;
  
  $('#vote-result-modal').remove();
  $('body').append(modal);
  
  // 点击遮罩关闭
  $('#vote-result-modal').click(function(e) {
    if (e.target === this) $(this).remove();
  });
}

// 单条消息转发执行（保留单条转发功能）
function doForwardSingleMessage(msgId, targetType, targetId) {
  const $msg = $(`.message[data-message-id="${msgId}"]`);
  if (!$msg.length) return;
  
  const msgType = $msg.attr('data-msg-type') || 'text';
  
  let content = '', fileName = '', duration = '', fileSize = 0;
  
  if (msgType === 'text') {
    content = $msg.find('.msg-text-content').text();
  } else if (msgType === 'image') {
    content = $msg.find('.message-image').attr('src') || '';
  } else if (msgType === 'video') {
    content = $msg.find('video').attr('src') || '';
    duration = $msg.find('video').attr('data-duration') || '';
  } else if (msgType === 'file') {
    const onclickAttr = $msg.find('.message-file').attr('onclick') || '';
    const match = onclickAttr.match(/'([^']+)'/);
    content = match ? match[1] : '';
    fileName = $msg.find('.message-file-name').text();
    const sizeText = $msg.find('.message-file-size').text();
    fileSize = parseFileSize(sizeText);
  }
  
  // 构建转发payload
  const payload = {
    type: msgType,
    content: content,
    fileName: fileName,
    fileSize: fileSize,
    from: currentUser.id
  };
  
  if (msgType === 'video' && duration) {
    payload.duration = parseInt(duration) || 0;
  }
  
  // 发送到目标
  if (targetType === 'hall') {
    socket.emit('send_group_message', payload);
  } else if (targetType === 'group') {
    payload.groupId = targetId;
    socket.emit('send_custom_group_message', payload);
  } else if (targetType === 'friend') {
    payload.to = targetId;
    socket.emit('send_message', payload);
  }
}

// 批量收藏
function batchFavoriteMessages() {
  if (selectedMessages.size === 0) {
    showToast('请至少选择一条消息', 'warning');
    return;
  }
  
  const sortedMessages = getSelectedMessagesSorted();
  let count = 0;
  
  sortedMessages.forEach(item => {
    favoriteMessage(item.$msg);
    count++;
  });
  
  showToast(`已收藏 ${count} 条消息`, 'success');
  exitMultiSelectMode();
}

// 批量删除
function batchDeleteMessages() {
  if (selectedMessages.size === 0) {
    showToast('请至少选择一条消息', 'warning');
    return;
  }
  
  showConfirmDialog(`确定要删除选中的 ${selectedMessages.size} 条消息吗？\n（仅对自己隐藏）`, () => {
    const sortedMessages = getSelectedMessagesSorted();
    let count = 0;
    const deferreds = [];

    sortedMessages.forEach(item => {
      if (currentMultiSelectChat === 'pm') {
        const xhr = deleteMessage(item.id, true, true);
        if (xhr && xhr.then) deferreds.push(xhr);
      } else {
        const xhr = deleteGroupMessage(
          item.id,
          currentMultiSelectChat === 'hall' ? 'hall' : 'custom',
          true,
          true
        );
        if (xhr && xhr.then) deferreds.push(xhr);
      }
      count++;
    });

    const refreshSidebarPreview = function () {
      if (currentMultiSelectChat === 'pm') {
        if (typeof loadFriends === 'function' && currentFriend) loadFriends();
      } else if (currentMultiSelectChat === 'hall') {
        if (typeof refreshHallLastMessagePreview === 'function') refreshHallLastMessagePreview();
      } else if (typeof loadMyGroups === 'function') loadMyGroups();
    };

    if (deferreds.length === 0) {
      refreshSidebarPreview();
    } else {
      $.when.apply($, deferreds).always(refreshSidebarPreview);
    }

    showToast(`已删除 ${count} 条消息`, 'success');
    exitMultiSelectMode();
  });
}

// ==================== 消息表情回应 ====================

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '😡'];

// 用 mousedown 计时模拟双击，彻底绕开 dblclick 与 click 事件的冲突
let _lastBubbleClick = 0;
let _lastBubbleTarget = null;
let _dblclickJustFired = false;

$(document).on('mousedown', '.message-bubble, .message-content-no-bubble', function(e) {
  if (e.button !== 0) return; // 只响应左键
  const now = Date.now();
  const isSameTarget = _lastBubbleTarget === this;
  if (isSameTarget && now - _lastBubbleClick < 350) {
    // 双击触发
    e.preventDefault();
    e.stopPropagation();
    _lastBubbleClick = 0;
    _lastBubbleTarget = null;
    _dblclickJustFired = true;
    setTimeout(() => { _dblclickJustFired = false; }, 100);

    const $content = $(this);
    const $msg = $content.closest('.message');

    // 已有表情条则关闭（再次双击切换）
    if ($content.find('.msg-quick-reactions').length) {
      $content.find('.msg-quick-reactions').remove();
      return;
    }
    // 关闭其他消息上可能存在的表情条
    $('.msg-quick-reactions').remove();

    const msgId = $msg.attr('data-message-id');
    const chatType = $msg.attr('data-chat-type');
    const fromId = $msg.attr('data-from-id') || ($msg.hasClass('sent') ? currentUser.id : (currentFriend ? currentFriend.id : ''));

    const $bar = $('<div class="msg-quick-reactions"></div>');
    QUICK_EMOJIS.forEach(emoji => {
      const $btn = $(`<button class="qr-btn" title="${emoji}">${emoji}</button>`);
      $btn.on('mousedown', function(e) {
        e.stopPropagation();
      });
      $btn.click(function(e) {
        e.stopPropagation();
        toggleReaction(msgId, emoji, chatType, fromId);
        $bar.remove();
      });
      $bar.append($btn);
    });

    $content.append($bar);
  } else {
    _lastBubbleClick = now;
    _lastBubbleTarget = this;
  }
});

// 点击空白处关闭表情条
$(document).on('click', function(e) {
  if (_dblclickJustFired) return;
  if (!$(e.target).closest('.msg-quick-reactions, .message-bubble, .message-content-no-bubble').length) {
    $('.msg-quick-reactions').remove();
  }
});

function toggleReaction(messageId, emoji, chatType, msgFromId) {
  let chatId = '';
  if (chatType === 'pm') {
    // 私聊：chatId 传"消息另一方"——即自己之外的那个人
    // msgFromId 是消息的发送者，若不是自己则对方就是 msgFromId，否则对方是 currentFriend
    if (msgFromId && msgFromId !== currentUser.id) {
      chatId = msgFromId;
    } else {
      chatId = currentFriend ? currentFriend.id : '';
    }
  } else if (chatType === 'cg') {
    chatId = currentGroup ? currentGroup.id : '';
  }

  ReactionApi.toggle(
    { userId: currentUser.id, messageId: messageId, emoji: emoji },
    {
      success: function(res) {
        if (res.success) {
          renderReactions(messageId, res.reactions);
          socket.emit('broadcast_reaction', {
            chatType, chatId, messageId, emoji,
            reactions: res.reactions, from: currentUser.id
          });
        }
      }
    }
  );
}

function renderReactions(messageId, reactions) {
  const $msg = $(`[data-message-id="${messageId}"]`);
  if (!$msg.length) return;
  $msg.find('.msg-reactions').remove();
  const keys = Object.keys(reactions || {});
  if (!keys.length) return;
  const $wrap = $('<div class="msg-reactions"></div>');
  keys.forEach(emoji => {
    const users = reactions[emoji] || [];
    if (!users.length) return;
    const isMine = users.includes(currentUser.id);
    const $pill = $(`<button class="reaction-pill${isMine ? ' mine' : ''}" data-emoji="${emoji}" data-message-id="${messageId}">
      ${emoji} <span>${users.length}</span>
    </button>`);
    $pill.click(function(e) {
      e.stopPropagation();
      const chatType = $msg.attr('data-chat-type');
      toggleReaction(messageId, emoji, chatType);
    });
    $wrap.append($pill);
  });
  // 插在 message-content 的末尾
  $msg.find('.message-content').append($wrap);
}

// ==================== 消息编辑 ====================

let _editingMsg = null;

function openEditMsg($msg) {
  const msgId = $msg.attr('data-message-id');
  const chatType = $msg.attr('data-chat-type');
  const chatId = chatType === 'pm' ? (currentFriend ? currentFriend.id : '') : (currentGroup ? currentGroup.id : '');
  const content = $msg.find('.msg-text-content').text();

  _editingMsg = { id: msgId, chatType, chatId };
  $('#edit-msg-input').val(content);
  $('#edit-msg-modal').removeClass('hidden');
  setTimeout(() => { const t = $('#edit-msg-input')[0]; t.focus(); t.setSelectionRange(t.value.length, t.value.length); }, 100);
}

function confirmEditMsg() {
  if (!_editingMsg) return;
  const newContent = $('#edit-msg-input').val().trim();
  if (!newContent) { showToast('内容不能为空', 'warning'); return; }

  const { id, chatType, chatId } = _editingMsg;
  MessageApi.editMessage(
    { userId: currentUser.id, messageId: id, newContent, chatType, chatId },
    {
      success: function(res) {
        if (res.success) {
          // 本地更新
          const $msg = $(`[data-message-id="${id}"]`);
          $msg.find('.msg-text-content').text(newContent);
          const $content = $msg.find('.message-bubble, .message-content-no-bubble').first();
          if (!$msg.find('.msg-edited-tag').length) $content.append('<span class="msg-edited-tag">已编辑</span>');
          // 广播给对方
          socket.emit('broadcast_edit', { chatType, chatId, messageId: id, newContent, from: currentUser.id });
          $('#edit-msg-modal').addClass('hidden');
          _editingMsg = null;
          showToast('消息已编辑', 'success');
        } else { showToast(res.message || '编辑失败', 'error'); }
      }
    }
  );
}

// ==================== 消息收藏 ====================

function favoriteMessage($msg) {
  const msgId = $msg.attr('data-message-id');
  const chatType = $msg.attr('data-chat-type');
  const msgType = $msg.attr('data-msg-type') || 'text';
  const isSent = $msg.attr('data-is-sent') === 'true';
  const timestamp = parseInt($msg.attr('data-timestamp') || '0') || Date.now();

  let content = '', fileName = '', fileSize = 0, voteId = '';
  if (msgType === 'text') content = $msg.find('.msg-text-content').text();
  else if (msgType === 'image') content = $msg.find('.message-image').attr('src') || '';
  else if (msgType === 'file') {
    content = ''; fileName = $msg.find('.message-file-name').text();
  } else if (msgType === 'vote') {
    // 投票消息：保存 voteId 以便查看详情
    voteId = $msg.find('.vote-card').attr('data-vote-id') || 
             $msg.find('.vote-card-placeholder').attr('data-vote-id') || '';
    content = $msg.find('.vote-question').text() || '[投票]';
  }

  const senderName = isSent ? (currentUser.nickname || currentUser.username)
    : ($msg.find('.message-sender').text() || (currentFriend ? getFriendDisplayName(currentFriend) : '对方'));

  const msgObj = { id: msgId, type: msgType, content, fileName, senderName, timestamp, chatType, voteId };

  FavoriteApi.add(
    { userId: currentUser.id, message: msgObj },
    {
      success: function(res) {
        if (res.success) showToast('已收藏 ⭐', 'success');
        else showToast(res.message || '收藏失败', 'error');
      }
    }
  );
}

function openFavoritesModal() {
  FavoriteApi.list(currentUser.id, {
    success: function(res) {
      const $list = $('#favorites-list');
      $list.empty();
      if (!res.favorites || !res.favorites.length) {
        $list.html('<div class="fav-empty"><i class="fas fa-star"></i><p>暂无收藏</p></div>');
      } else {
        res.favorites.forEach(fav => {
          const timeStr = formatTime(new Date(fav.savedAt || fav.timestamp));
          let preview = '';
          let clickHandler = '';
          if (fav.type === 'image') {
            preview = `<img src="${fav.content}" class="fav-preview-img" onclick="openImageViewer('${fav.content}')">`;
          } else if (fav.type === 'file') {
            preview = `<div class="fav-file"><i class="fas fa-file"></i> ${escapeHtml(fav.fileName || '文件')}</div>`;
          } else if (fav.type === 'vote' && fav.voteId) {
            // 投票类型收藏：显示投票图标和标题，点击可查看详情
            preview = `<div class="fav-vote" data-vote-id="${fav.voteId}"><i class="fas fa-poll" style="color:var(--primary)"></i> ${escapeHtml((fav.content || '[投票]').substring(0, 50))}${(fav.content || '').length > 50 ? '…' : ''}</div>`;
          } else {
            preview = `<div class="fav-text">${escapeHtml((fav.content || '').substring(0, 100))}${(fav.content || '').length > 100 ? '…' : ''}</div>`;
          }

          const $item = $(`
            <div class="fav-item" data-fav-id="${fav.id}">
              <div class="fav-meta">
                <span class="fav-sender">${escapeHtml(fav.senderName || '')}</span>
                <span class="fav-time">${timeStr}</span>
              </div>
              <div class="fav-content">${preview}</div>
              <button class="fav-del-btn" data-id="${fav.id}" title="删除收藏"><i class="fas fa-times"></i></button>
            </div>
          `);
          
          // 投票类型：点击收藏项查看投票详情
          if (fav.type === 'vote' && fav.voteId) {
            $item.find('.fav-vote').click(function(e) {
              e.stopPropagation();
              openVoteDetailModal(fav.voteId);
            });
          }
          
          $item.find('.fav-del-btn').click(function() {
            const id = $(this).data('id');
            const $btn = $(this);
            FavoriteApi.remove(currentUser.id, id, {
              success: function() {
                $btn.closest('.fav-item').remove();
                showToast('已删除收藏', 'info');
              }
            });
          });
          $list.append($item);
        });
      }
      $('#favorites-modal').removeClass('hidden');
    }
  });
}

// 打开投票详情弹窗（用于收藏夹中查看投票）
function openVoteDetailModal(voteId) {
  VoteApi.get(voteId, {
    success: function(res) {
      if (!res.success || !res.vote) {
        showToast('投票不存在或已删除', 'error');
        return;
      }
      
      // 创建临时弹窗显示投票详情
      const $modal = $(`
        <div id="vote-detail-modal" class="modal" style="z-index:9999">
          <div class="modal-content" style="width:420px;max-width:94vw">
            <div class="modal-header">
              <h3><i class="fas fa-poll" style="color:var(--primary);margin-right:8px"></i>投票详情</h3>
              <button class="close-btn" onclick="$('#vote-detail-modal').remove()"><i class="fas fa-times"></i></button>
            </div>
            <div class="modal-body" id="vote-detail-body">
              <div class="vote-card-placeholder" data-vote-id="${voteId}"><i class="fas fa-spinner fa-spin"></i> 加载中...</div>
            </div>
          </div>
        </div>
      `);
      $('body').append($modal);
      $modal.removeClass('hidden');
      
      // 加载投票卡片
      const $placeholder = $modal.find('.vote-card-placeholder');
      const $card = buildVoteCard(res.vote);
      $placeholder.replaceWith($card);
      
      // 点击遮罩关闭
      $modal.click(function(e) {
        if (e.target === this) $modal.remove();
      });
    },
    error: function() {
      showToast('加载投票失败', 'error');
    }
  });
}

// ==================== 阅后即焚（发送前设置）====================
let pendingBurnSeconds = 0; // 0 = 未开启
let pendingBurnTarget = 'text'; // 'text' | 'image'
currentChatType = 'pm'; // 'pm' 私聊, 'hall' 大厅, 'cg' 自建群

// 获取当前聊天类型对应的元素ID（仅私聊支持阅后即焚）
function getBurnElements() {
  return {
    btn: '#burn-toggle-btn',
    picker: '#burn-time-picker',
    slider: '#burn-time-slider',
    display: '#burn-time-display',
    input: '#message-input',
    fileInput: '#file-input'
  };
}

function clearPendingBurn() {
  pendingBurnSeconds = 0;
  pendingBurnTarget = 'text';
  const el = getBurnElements();
  $(el.btn).removeClass('burn-active');
  $(el.btn).attr('title', '阅后即焚');
  $(el.picker).addClass('hidden');
  $(el.input).attr('placeholder', '输入消息...');
}

function setPendingBurn(seconds, target = 'text') {
  pendingBurnSeconds = seconds;
  pendingBurnTarget = target;
  const label = formatBurnTime(seconds);
  const el = getBurnElements();
  $(el.btn).addClass('burn-active');
  $(el.btn).attr('title', `阅后即焚（${target==='image'?'图片':'文字'}）：${label}后销毁`);
  $(el.picker).addClass('hidden');
  $(el.input).attr('placeholder', `🔥 ${label}后销毁 · 输入消息...`);
}

// 按钮点击：未激活→先选择目标（文字/图片），已激活→取消
function handleBurnBtnClick(chatType, btnSelector) {
  currentChatType = chatType;
  if (pendingBurnSeconds) {
    clearPendingBurn();
    return;
  }

  // 显示目标选择弹窗
  const $picker = $('#burn-target-picker');
  const $btn = $(btnSelector);
  const off = $btn.offset();
  
  if (!off) return;
  
  // 将 picker 移动到 body 下，避免被父元素裁剪
  if ($picker.parent()[0] !== document.body) {
    $picker.appendTo('body');
  }
  
  // 先显示以获取高度
  $picker.removeClass('hidden');
  const pickerHeight = $picker.outerHeight();
  
  // 定位在按钮正上方，箭头指向按钮中心（按钮宽度约34px，箭头在24px位置）
  const btnWidth = $btn.outerWidth();
  const arrowOffset = 24; // CSS 中 left: 24px
  const leftPos = off.left + btnWidth / 2 - arrowOffset;
  
  $picker.css({
    position: 'fixed',
    left: leftPos + 'px',
    top: (off.top - pickerHeight - 8) + 'px',
    zIndex: 99999
  });
}

// 目标选择事件
$(document).on('click', '.burn-target-opt', function(ev) {
  ev.stopPropagation();
  const tgt = $(this).data('target');
  $('#burn-target-picker').addClass('hidden');

  // 打开时间选择器并记录目标
  pendingBurnTarget = tgt;
  const el = getBurnElements();
  const initVal = $(el.slider).val() || 3;
  $(el.display).text(formatBurnTime(parseInt(initVal)));

  // 先显示时间选择器以获取高度
  const $timePicker = $(el.picker);
  
  // 将时间选择器也移动到 body 下，避免被父元素裁剪
  if ($timePicker.parent()[0] !== document.body) {
    $timePicker.appendTo('body');
  }
  
  $timePicker.removeClass('hidden');

  // 定位时间选择器在按钮正上方（使用 fixed 定位）
  const $btn = $(el.btn);
  const btnOff = $btn.offset();
  const pickerHeight = $timePicker.outerHeight();
  const btnWidth = $btn.outerWidth();
  const arrowOffset = 24; // CSS 中 left: 24px
  const leftPos = btnOff.left + btnWidth / 2 - arrowOffset;

  $timePicker.css({
    position: 'fixed',
    left: leftPos + 'px',
    top: (btnOff.top - pickerHeight - 10) + 'px',
    zIndex: 99999
  });
});

// 取消选择
$(document).on('click', '.burn-target-cancel', function(ev) {
  ev.stopPropagation();
  $('#burn-target-picker').addClass('hidden');
});

// 点击空白处关闭阅后即焚选项
$(document).on('click', function(e) {
  const $picker = $('#burn-target-picker');
  const $btn = $('#burn-toggle-btn');
  if (!$picker.hasClass('hidden') && 
      !$(e.target).closest('#burn-target-picker').length &&
      !$(e.target).closest('#burn-toggle-btn').length) {
    $picker.addClass('hidden');
  }
});

// 滑块拖动实时更新显示（支持所有滑块）
$(document).on('input', '#burn-time-slider, #group-burn-time-slider, #cg-burn-time-slider', function() {
  const s = parseInt($(this).val());
  // 找到对应的 display 元素
  const displayId = '#' + this.id.replace('slider', 'display');
  $(displayId).text(formatBurnTime(s));
  // 更新轨道填充色
  const pct = ((s - 3) / (600 - 3) * 100).toFixed(1);
  this.style.background = `linear-gradient(to right, #f97316 0%, #f97316 ${pct}%, var(--header-border) ${pct}%)`;
});

// 确定按钮（支持所有时间选择器）
$(document).on('click', '#burn-time-confirm, #group-burn-time-confirm, #cg-burn-time-confirm', function(e) {
  e.stopPropagation();
  const el = getBurnElements();
  const seconds = parseInt($(el.slider).val()) || 3;
  setPendingBurn(seconds, pendingBurnTarget);
  $(el.picker).addClass('hidden');

  // 如果选择的是图片阅后即焚，自动打开文件选择器
  if (pendingBurnTarget === 'image') {
    setTimeout(function() {
      $(el.fileInput).click();
    }, 100);
  }
});

// 取消按钮（支持所有时间选择器）
$(document).on('click', '#burn-time-cancel-btn, #group-burn-time-cancel-btn, #cg-burn-time-cancel-btn', function(e) {
  e.stopPropagation();
  const el = getBurnElements();
  $(el.picker).addClass('hidden');
});

// 点其他地方关闭浮层
$(document).on('click', function(e) {
  const el = getBurnElements();
  if (!$(e.target).closest(el.picker + ', ' + el.btn).length) {
    $(el.picker).addClass('hidden');
  }
});

// 格式化阅后即焚剩余时间
function formatBurnTime(seconds) {
  if (seconds < 60) return `${seconds}秒`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}分钟`;
  return '1小时';
}

// 启动本地倒计时（服务端确认 burnStart 后调用）
function startBurnCountdown($msg, messageId, seconds) {
  if (!$msg || !$msg.length) return;
  $msg.addClass('burn-msg');
  let remaining = seconds;

  // 更新标签文字
  function updateTag() {
    const timeStr = formatBurnTime(remaining);
    // 优先检查图片上的覆盖标签
    const $overlayTag = $msg.find('.message-image-burn-overlay');
    if ($overlayTag.length) {
      $overlayTag.html(`<i class="fas fa-fire"></i> ${timeStr}后销毁`);
    } else {
      const $tag = $msg.find('.burn-tag');
      const $bubble = $msg.find('.message-bubble');
      if ($tag.length) $tag.html(`<i class="fas fa-fire"></i> ${timeStr}后销毁`);
      else if ($bubble.length) $bubble.append(`<span class="burn-tag"><i class="fas fa-fire"></i> ${timeStr}后销毁</span>`);
      else $msg.find('.message-time').before(`<span class="burn-tag"><i class="fas fa-fire"></i> ${timeStr}后销毁</span>`);
    }
  }
  updateTag();

  const ticker = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(ticker);
      // 主动通知服务端立即销毁，不等30秒轮询
      try {
        const chatType = $msg.attr('data-chat-type') || 'pm';
        if (chatType === 'pm') {
          if (socket && currentFriend) {
            socket.emit('burn_now', { messageId, peerId: currentFriend.id });
          }
        } else {
          // 群聊或自建群使用专门的事件
          if (socket) socket.emit('burn_now_group', { messageId });
        }
      } catch (e) {
        console.error('burn_now emit failed', e);
      }
      // 前端直接替换为销毁占位，不删整条消息（刷新后也是这个效果，保持一致）
      $msg.removeClass('burn-msg burn-destroying').addClass('recalled');
      $msg.find('.message-content').html(`
        <div class="message-bubble recalled-bubble">
          <i class="fas fa-fire" style="color:#f97316"></i> 该消息已销毁
        </div>
      `);
    } else {
      updateTag();
    }
  }, 1000);
}



// ==================== 消息转发功能 ====================

// 打开转发弹窗
function forwardMessage(msgId) {
  // 获取消息内容
  const $msg = $(`[data-message-id="${msgId}"]`);
  if (!$msg.length) return;

  const msgType = $msg.attr('data-msg-type') || 'text';
  const chatType = $msg.attr('data-chat-type');

  let content = '', fileName = '', fileSize = '', duration = '', voteId = '';
  if (msgType === 'text') {
    content = $msg.find('.msg-text-content').text();
  } else if (msgType === 'image') {
    content = $msg.find('.message-image').attr('src') || '';
  } else if (msgType === 'file') {
    fileName = $msg.find('.message-file-name').text();
  } else if (msgType === 'video') {
    content = $msg.find('video source').attr('src') || $msg.find('video').attr('src') || '';
    fileName = $msg.find('.message-video-info').text() || '视频';
    duration = $msg.find('video').attr('data-duration') || '';
  } else if (msgType === 'vote') {
    voteId = readVoteIdFromDom($msg);
    content = $msg.find('.vote-preview-title').text() ||
              $msg.find('.vote-question').text() || '[投票]';
  } else if (msgType === 'merged_forward') {
    // 合并转发消息：从 data-raw-content 属性获取内容
    const rawContent = $msg.attr('data-raw-content') || '';
    if (rawContent) {
      try {
        content = decodeURIComponent(rawContent);
      } catch (e) {
        content = rawContent;
      }
    }
    fileName = $msg.find('.merged-forward-title').text() || '聊天记录';
  }

  // 保存要转发的消息
  window._forwardMsg = { id: msgId, type: msgType, content, fileName, fileSize, duration, voteId, chatType };
  // 先获取最新好友在线状态，再渲染转发列表
  FriendApi.listFriends(currentUser.id, {
    success(res) {
      if (res && res.success) {
        friends = res.friends;
      }
      renderForwardList();
      $('#forward-modal').removeClass('hidden');
      $('#forward-footer').addClass('hidden');
      $('#forward-search').val('');
    },
    error() {
      renderForwardList();
      $('#forward-modal').removeClass('hidden');
      $('#forward-footer').addClass('hidden');
      $('#forward-search').val('');
    }
  });
}

// 渲染转发列表（好友 + 我的群聊 + 用户大厅）
function renderForwardList(filter) {
  filter = filter || '';
  const $list = $('#forward-list');
  $list.empty();

  const filterLower = filter.toLowerCase();

  // 1. 用户大厅（群聊）- 置顶显示
  const hallMatched = !filter || '用户大厅'.includes(filter) || '大厅'.includes(filter) || '群聊'.includes(filter);
  if (hallMatched) {
    const $hall = $(
      `<div class="forward-item" data-type="hall" data-id="hall" data-name="用户大厅">
        <div class="forward-avatar-wrap">
          <div class="forward-item-avatar hall-avatar"><i class="fas fa-users"></i></div>
        </div>
        <div class="forward-item-info">
          <div class="forward-item-name">用户大厅</div>
          <div class="forward-item-meta">全员公共聊天室</div>
        </div>
      </div>`
    );
    $hall.click(function() { selectForwardTarget('hall', 'hall', '用户大厅'); });
    $list.append($hall);
  }

  // 2. 我的群聊
  if (typeof myGroups !== 'undefined' && myGroups && myGroups.length > 0) {
    const matchedGroups = myGroups.filter(function(g) {
      return !filter || (g.name && g.name.toLowerCase().includes(filterLower));
    });
    if (matchedGroups.length > 0) {
      $list.append('<div class="forward-section">我的群聊</div>');
      matchedGroups.forEach(function(group) {
        const $item = $('<div>').addClass('forward-item').attr({ 'data-type': 'group', 'data-id': group.id, 'data-name': group.name });
        const $avatar = $('<div>').addClass('forward-item-avatar group-avatar').html('<i class="fas fa-users"></i>');
        const $avatarWrap = $('<div>').addClass('forward-avatar-wrap').append($avatar);
        const $info = $('<div>').addClass('forward-item-info');
        $info.append($('<div>').addClass('forward-item-name').text(group.name || '群聊'));
        $info.append($('<div>').addClass('forward-item-meta').text((group.members ? group.members.length : 0) + ' 人'));
        $item.append($avatarWrap).append($info);
        $item.click(function() { selectForwardTarget('group', group.id, group.name); });
        $list.append($item);
      });
    }
  }

  // 3. 好友列表
  if (typeof friends !== 'undefined' && friends && friends.length > 0) {
    const matchedFriends = friends.filter(function(f) {
      const name = (f.nickname || f.username || '').toLowerCase();
      const remark = (typeof friendRemarks !== 'undefined' && friendRemarks[f.id]) ? friendRemarks[f.id].toLowerCase() : '';
      return !filter || name.includes(filterLower) || remark.includes(filterLower);
    });
    if (matchedFriends.length > 0) {
      $list.append('<div class="forward-section">好友</div>');
      matchedFriends.forEach(function(friend) {
        const displayName = typeof getFriendDisplayName !== 'undefined' ? getFriendDisplayName(friend) : (friend.nickname || friend.username);
        const $item = $('<div>').addClass('forward-item').attr({ 'data-type': 'friend', 'data-id': friend.id, 'data-name': displayName });
        const $avatar = $('<div>').addClass('forward-item-avatar');
        if (friend.avatar) {
          const $img = $('<img>').attr('src', friend.avatar).attr('alt', displayName).on('error', function() { $(this).parent().text((displayName||'').charAt(0).toUpperCase()); });
          $avatar.append($img);
        } else {
          $avatar.text((displayName||'').charAt(0).toUpperCase());
        }
        const $avatarWrap = $('<div>').addClass('forward-avatar-wrap');
        $avatarWrap.append($avatar);
        if (friend.online) {
          $item.addClass('online');
          $avatarWrap.append($('<span>').addClass('online-dot'));
        }
        const $info = $('<div>').addClass('forward-item-info');
        $info.append($('<div>').addClass('forward-item-name').text(displayName));
        $info.append($('<div>').addClass('forward-item-meta').text(friend.online ? '在线' : '离线'));
        $item.append($avatarWrap).append($info);
        $item.click(function() { selectForwardTarget('friend', friend.id, displayName); });
        $list.append($item);
      });
    }
  }

  if ($list.children().length === 0) {
    $list.html('<div class="forward-empty"><i class="fas fa-search"></i><p>没有找到匹配的结果</p></div>');
  }
}

// 选择转发目标
function selectForwardTarget(type, id, name) {
  window._forwardTarget = { type: type, id: id, name: name };
  // 高亮选中项
  $('.forward-item').removeClass('selected');
  const $target = $(`.forward-item[data-type="${type}"][data-id="${id}"]`);
  $target.addClass('selected');

  // 回退：若传入 name 为 undefined，则尝试从 DOM 或全局数据取值
  let displayName = name;
  if (!displayName) {
    displayName = $target.find('.forward-item-name, .forward-name').first().text().trim();
  }
  if (!displayName) {
    // 最后兜底从 friends 或 myGroups 中取
    if (type === 'friend') {
      const f = (friends || []).find(x => x.id === id);
      displayName = (typeof getFriendDisplayName === 'function' ? getFriendDisplayName(f) : (f && (f.nickname || f.username))) || '好友';
    } else if (type === 'group') {
      const g = (myGroups || []).find(x => x.id === id);
      displayName = (g && g.name) || '群聊';
    } else if (type === 'hall') {
      displayName = '用户大厅';
    }
  }

  // 显示底部发送栏
  $('#forward-selected-name').text('发给: ' + (displayName || '目标'));
  $('#forward-footer').removeClass('hidden');
}

// 确认转发
function confirmForward() {
  if (!window._forwardMsg || !window._forwardTarget) return;

  const msgType = window._forwardMsg.type;
  const content = window._forwardMsg.content;
  const fileName = window._forwardMsg.fileName;
  const fileSize = window._forwardMsg.fileSize;
  const duration = window._forwardMsg.duration;
  const voteId = window._forwardMsg.voteId;

  const targetType = window._forwardTarget.type;
  const targetId = window._forwardTarget.id;

  // 构建转发消息内容
  let forwardContent = content;
  let forwardType = msgType;
  let forwardFileName = fileName;
  let forwardFileSize = fileSize;
  let forwardDuration = duration;
  let forwardVoteId = voteId;

  // 如果是投票，需要创建新的投票副本
  if (msgType === 'vote' && voteId) {
    forwardContent = '[转发投票] ' + content;
  }

  // 根据目标类型发送消息
  if (targetType === 'hall') {
    // 转发到用户大厅（群聊）
    const payload = {
      type: forwardType,
      content: forwardContent,
      fileName: forwardFileName,
      voteId: forwardVoteId,
      from: currentUser.id,
      forwarded: true
    };
    if (forwardType === 'video' && forwardDuration) {
      payload.duration = forwardDuration;
    }
    socket.emit('send_group_message', payload);
    showToast('已转发到用户大厅', 'success');
  } else if (targetType === 'group') {
    // 转发到自建群聊
    const payload = {
      groupId: targetId,
      type: forwardType,
      content: forwardContent,
      fileName: forwardFileName,
      voteId: forwardVoteId,
      from: currentUser.id,
      forwarded: true
    };
    if (forwardType === 'video' && forwardDuration) {
      payload.duration = forwardDuration;
    }
    socket.emit('send_custom_group_message', payload);
    showToast('已转发到群聊', 'success');
  } else if (targetType === 'friend') {
    // 转发给好友
    const payload = {
      to: targetId,
      type: forwardType,
      content: forwardContent,
      fileName: forwardFileName,
      voteId: forwardVoteId,
      from: currentUser.id,
      forwarded: true
    };
    if (forwardType === 'video' && forwardDuration) {
      payload.duration = forwardDuration;
    }
    socket.emit('send_message', payload);
    showToast('已转发给 ' + escapeHtml(window._forwardTarget.name), 'success');
  }

  // 关闭弹窗
  $('#forward-modal').addClass('hidden');
  clearForwardModalState();
}

/** 转发弹窗相关全局状态（单条 / 批量共用） */
function clearForwardModalState() {
  window._forwardMsg = null;
  window._forwardTarget = null;
  window._batchForwardMsgIds = null;
  window._forwardMode = null;
}

// 搜索转发目标
$(document).on('input', '#forward-search', function() {
  const filter = $(this).val().trim();
  renderForwardList(filter);
});

// 关闭转发弹窗
$(document).on('click', '#forward-modal .close-btn', function() {
  $('#forward-modal').addClass('hidden');
  clearForwardModalState();
});

// 点击遮罩关闭
$(document).on('click', '#forward-modal', function(e) {
  if (e.target === this) {
    $('#forward-modal').addClass('hidden');
    clearForwardModalState();
  }
});

// 确认转发：单条与批量共用同一委托，避免直接 .on 与委托叠加导致重复发送
$(document).on('click', '#forward-confirm-btn', function handleForwardConfirmClick() {
  if (window._batchForwardMsgIds && window._batchForwardMsgIds.length) {
    if (window._forwardMode === 'merged') {
      confirmBatchForward();
    } else {
      confirmSingleForward();
    }
  } else {
    confirmForward();
  }
});

// 暴露到全局
window.forwardMessage = forwardMessage;
window.favoriteMessage = favoriteMessage;
