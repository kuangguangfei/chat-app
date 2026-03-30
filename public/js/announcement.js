/**
 * 群公告功能 - 完善版
 */

// 当前公告信息
let currentAnnouncement = null;

// 加载群公告
function loadGroupAnnouncement(groupId) {
  GroupsApi.getAnnouncement(groupId, {
    success: function(res) {
      if (res.success) {
        currentAnnouncement = res;
        displayAnnouncement(res.announcement, res.announcementPublisher, res.announcementTime);
        updateAnnouncementBanner(res.announcement, res.announcementId, res.readBy);
        updateReadStatus(res.readBy || []);
      }
    },
    error: function() {
      // 静默失败，不打扰用户
      console.error('加载群公告失败');
    }
  });
}

// 显示公告
function displayAnnouncement(announcement, publisher, time) {
  const $display = $('#group-announcement-display');
  if (announcement && announcement.trim()) {
    const isLong = announcement.length > 50;
    let html = '<div class="announcement-content-wrapper">';
    html += '<p class="announcement-content ' + (isLong ? 'collapsed' : '') + '">' + escapeHtml(announcement) + '</p>';
    if (isLong) {
      html += '<div class="announcement-content-expand"><i class="fas fa-chevron-down"></i> 展开</div>';
    }
    if (publisher) {
      const dateStr = time ? formatRelativeTime(time) : '';
      html += '<div class="announcement-meta">';
      html += '<span>发布者：' + escapeHtml(publisher) + (dateStr ? ' · ' + dateStr : '') + '</span>';
      html += '<span class="announcement-read-count"></span>'; // 已读人数放这里
      html += '</div>';
    }
    html += '</div>';
    $display.html(html);
    
    // 绑定展开/收起事件
    $display.find('.announcement-content-expand').click(function(e) {
      e.stopPropagation();
      const $content = $(this).siblings('.announcement-content');
      const isExpanded = $content.hasClass('expanded');
      if (isExpanded) {
        $content.removeClass('expanded').addClass('collapsed');
        $(this).html('<i class="fas fa-chevron-down"></i> 展开');
      } else {
        $content.removeClass('collapsed').addClass('expanded');
        $(this).html('<i class="fas fa-chevron-up"></i> 收起');
      }
    });
  } else {
    $display.html('<p class="announcement-empty">暂无公告</p>');
  }
}

// 格式化相对时间（用于公告显示）
function formatRelativeTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now - date;
  
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
  if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
  
  return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// 更新聊天界面顶部的公告横幅
function updateAnnouncementBanner(announcement, announcementId, readBy) {
  // 移除旧横幅
  $('#chat-announcement-banner').remove();
  
  if (!announcement || !announcement.trim() || !announcementId) return;
  
  // 检查是否已读：
  // 1. 优先检查服务器返回的已读列表（当前用户是否在 readBy 中）
  // 2. 其次检查 localStorage（兼容刷新后的状态）
  let isRead = false;
  
  if (readBy && Array.isArray(readBy) && currentUser) {
    isRead = readBy.some(r => r.userId === currentUser.id);
  }
  
  if (!isRead) {
    const readAnnouncements = JSON.parse(localStorage.getItem('readAnnouncements') || '[]');
    isRead = readAnnouncements.includes(announcementId);
  }
  
  // 如果已读，不显示横幅
  if (isRead) return;
  
  const $banner = $(`
    <div id="chat-announcement-banner" class="chat-announcement-banner" data-announcement-id="${announcementId}">
      <div class="announcement-banner-content">
        <i class="fas fa-bullhorn"></i>
        <span class="announcement-banner-text">${escapeHtml(announcement.substring(0, 40))}${announcement.length > 40 ? '...' : ''}</span>
      </div>
      <div class="announcement-banner-actions">
        <button class="announcement-banner-expand" title="展开查看"><i class="fas fa-chevron-down"></i></button>
        <button class="announcement-banner-read" title="确认已读"><i class="fas fa-check"></i> 已读</button>
      </div>
    </div>
  `);
  
  // 展开查看完整公告
  $banner.find('.announcement-banner-expand, .announcement-banner-text').click(function() {
    $banner.toggleClass('expanded');
    $banner.find('.announcement-banner-expand i').toggleClass('fa-chevron-down fa-chevron-up');
    // 展开时显示完整内容
    if ($banner.hasClass('expanded')) {
      $banner.find('.announcement-banner-text').text(announcement);
    } else {
      $banner.find('.announcement-banner-text').text(announcement.substring(0, 40) + (announcement.length > 40 ? '...' : ''));
    }
  });
  
  // 确认已读 - 点击后先变灰再消失
  $banner.find('.announcement-banner-read').click(function(e) {
    e.stopPropagation();
    confirmReadAnnouncement();
    // 标记已读后先变灰，再消失
    $banner.addClass('collapsed');
    $(this).addClass('hidden');
    setTimeout(function() {
      $banner.slideUp(200, function() { $(this).remove(); });
    }, 300);
  });
  
  // 插入到聊天区域顶部
  const $chatContainer = $('#custom-group-chat-container');
  if ($chatContainer.length && !$chatContainer.hasClass('hidden')) {
    $chatContainer.find('.chat-header').after($banner);
  }
}

// 确认已读公告
function confirmReadAnnouncement() {
  if (!currentGroup || !currentAnnouncement || !currentAnnouncement.announcementId) return;
  
  GroupsApi.confirmReadAnnouncement({
    userId: currentUser.id,
    groupId: currentGroup.id
  }, {
    success: function(res) {
      if (res.success) {
        // 标记为已读
        const readAnnouncements = JSON.parse(localStorage.getItem('readAnnouncements') || '[]');
        if (!readAnnouncements.includes(currentAnnouncement.announcementId)) {
          readAnnouncements.push(currentAnnouncement.announcementId);
          // 限制只保留最近100条已读记录，防止 localStorage 无限增长
          if (readAnnouncements.length > 100) {
            readAnnouncements.splice(0, readAnnouncements.length - 100);
          }
          localStorage.setItem('readAnnouncements', JSON.stringify(readAnnouncements));
        }
        
        // 更新UI
        $('#chat-announcement-banner').addClass('collapsed');
        $('#chat-announcement-banner .announcement-banner-read').addClass('hidden');
        showToast('已确认阅读公告', 'success');
      } else {
        showToast(res.message || '确认失败', 'error');
      }
    },
    error: function() {
      showToast('网络错误，请重试', 'error');
    }
  });
}

// 显示公告详情弹窗
function showAnnouncementDetailModal() {
  if (!currentAnnouncement) return;
  
  const $modal = $(`
    <div id="announcement-detail-modal" class="modal">
      <div class="modal-content announcement-detail-content">
        <div class="modal-header">
          <h3><i class="fas fa-bullhorn" style="color: var(--primary); margin-right: 8px;"></i>群公告</h3>
          <button class="close-btn" onclick="$('#announcement-detail-modal').remove()"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body announcement-detail-body">
          <div class="announcement-detail-text">${escapeHtml(currentAnnouncement.announcement)}</div>
          ${currentAnnouncement.announcementPublisher ? `
            <div class="announcement-detail-meta">
              <span>发布者：${escapeHtml(currentAnnouncement.announcementPublisher)}</span>
              ${currentAnnouncement.announcementTime ? `<span>${new Date(currentAnnouncement.announcementTime).toLocaleString('zh-CN')}</span>` : ''}
            </div>
          ` : ''}
        </div>
        <div class="modal-footer announcement-detail-footer">
          <button class="btn-secondary" onclick="$('#announcement-detail-modal').remove()">关闭</button>
          ${!$('#chat-announcement-banner').hasClass('collapsed') ? `
            <button class="btn-primary" onclick="confirmReadAnnouncement(); $('#announcement-detail-modal').remove();">
              <i class="fas fa-check"></i> 确认已读
            </button>
          ` : ''}
        </div>
      </div>
    </div>
  `);
  
  $('body').append($modal);
  $modal.removeClass('hidden');
}

// 更新已读状态显示
function updateReadStatus(readBy) {
  if (!currentGroup) return;
  
  // 如果没有公告，不显示已读人数
  if (!currentAnnouncement || !currentAnnouncement.announcement) {
    return;
  }
  
  const totalMembers = currentGroup.members ? currentGroup.members.length : 0;
  const readCount = (readBy || []).length;
  
  // 在内容区域的 meta 行显示已读人数
  const $readCount = $('#group-announcement-display .announcement-read-count');
  if ($readCount.length) {
    $readCount.html(`<i class="fas fa-eye"></i> ${readCount}/${totalMembers} 人已读`);
    // 绑定点击事件查看已读成员
    $readCount.off('click').on('click', function(e) {
      e.stopPropagation();
      showReadMembers();
    });
  }
}

// 检查是否显示编辑按钮
function checkAnnouncementEditPermission(group) {
  if (!group || !currentUser) return;
  
  const isOwner = group.ownerId === currentUser.id;
  const isAdmin = group.admins && group.admins.includes(currentUser.id);
  
  if (isOwner || isAdmin) {
    $('#group-edit-announcement-btn').removeClass('hidden');
  } else {
    $('#group-edit-announcement-btn').addClass('hidden');
  }
  
  // 检查是否显示撤回按钮（5分钟内）
  const canRecall = currentAnnouncement && 
    currentAnnouncement.announcementTime && 
    (Date.now() - currentAnnouncement.announcementTime < 5 * 60 * 1000) &&
    (isOwner || currentAnnouncement.announcementPublisherId === currentUser.id);
  
  if (canRecall && $('#group-announcement-recall-btn').length === 0) {
    $('#group-edit-announcement-btn').after(`
      <button id="group-announcement-recall-btn" class="btn-secondary btn-sm" style="float:right; padding: 4px 10px; margin-right: 8px;">
        <i class="fas fa-undo"></i> 撤回
      </button>
    `);
  } else if (!canRecall) {
    $('#group-announcement-recall-btn').remove();
  }
}

// 进入编辑模式
function enterAnnouncementEditMode() {
  const currentText = $('#group-announcement-display .announcement-content').text() || '';
  $('#group-announcement-input').val(currentText);
  $('#group-announcement-display').addClass('hidden');
  $('#group-announcement-edit').removeClass('hidden');
  $('#group-edit-announcement-btn').addClass('hidden');
  $('#group-announcement-recall-btn').addClass('hidden');
}

// 取消编辑
function cancelAnnouncementEdit() {
  $('#group-announcement-edit').addClass('hidden');
  $('#group-announcement-display').removeClass('hidden');
  if (currentGroup) {
    checkAnnouncementEditPermission(currentGroup);
  }
}

// 保存公告
function saveGroupAnnouncement() {
  if (!currentGroup) return;
  
  const announcement = $('#group-announcement-input').val().trim();
  const atAll = $('#announcement-at-all').is(':checked');
  
  // 检查字数限制
  if (announcement.length > 500) {
    showToast('公告内容不能超过500字', 'error');
    return;
  }
  
  GroupsApi.updateAnnouncement({
    userId: currentUser.id,
    groupId: currentGroup.id,
    announcement: announcement,
    atAll: atAll
  }, {
    success: function(res) {
      if (res.success) {
        showToast('公告发布成功', 'success');
        currentGroup.announcement = announcement;
        currentAnnouncement = {
          announcement: announcement,
          announcementTime: res.announcementTime,
          announcementId: res.announcementId,
          announcementPublisher: currentUser.nickname || currentUser.username,
          readBy: [{ userId: currentUser.id, nickname: currentUser.nickname || currentUser.username }]
        };
        
        // 发布者自动标记为已读（存到 localStorage，刷新后不再显示横幅）
        if (res.announcementId) {
          const readAnnouncements = JSON.parse(localStorage.getItem('readAnnouncements') || '[]');
          if (!readAnnouncements.includes(res.announcementId)) {
            readAnnouncements.push(res.announcementId);
            if (readAnnouncements.length > 100) {
              readAnnouncements.splice(0, readAnnouncements.length - 100);
            }
            localStorage.setItem('readAnnouncements', JSON.stringify(readAnnouncements));
          }
        }
        
        displayAnnouncement(announcement, currentUser.nickname || currentUser.username, res.announcementTime);
        // 发布者不显示横幅（因为已经标记为已读）
        updateAnnouncementBanner(announcement, res.announcementId, currentAnnouncement.readBy);
        cancelAnnouncementEdit();
      } else {
        showToast(res.message || '发布失败', 'error');
      }
    },
    error: function() {
      showToast('发布失败', 'error');
    }
  });
}

// 撤回公告
function recallGroupAnnouncement() {
  if (!currentGroup) return;
  
  if (!confirm('确定要撤回这条公告吗？')) return;
  
  GroupsApi.recallAnnouncement({
    userId: currentUser.id,
    groupId: currentGroup.id
  }, {
    success: function(res) {
      if (res.success) {
        showToast('公告已撤回', 'success');
        currentAnnouncement = null;
        displayAnnouncement('');
        $('#chat-announcement-banner').remove();
        $('#group-announcement-recall-btn').remove();
      } else {
        showToast(res.message || '撤回失败', 'error');
      }
    },
    error: function() {
      showToast('撤回失败', 'error');
    }
  });
}

// 显示公告历史记录
function showAnnouncementHistory() {
  if (!currentGroup) return;
  
  // 先显示加载中
  const $modal = $(`
    <div id="announcement-history-modal" class="modal">
      <div class="modal-content announcement-history-content">
        <div class="modal-header">
          <h3><i class="fas fa-history" style="color: var(--primary); margin-right: 8px;"></i>公告历史</h3>
          <button class="close-btn" onclick="$('#announcement-history-modal').remove()"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body announcement-history-body">
          <div class="announcement-history-loading"><i class="fas fa-spinner fa-spin"></i> 加载中...</div>
        </div>
      </div>
    </div>
  `);
  
  $('body').append($modal);
  $modal.removeClass('hidden');
  
  // 获取历史记录
  GroupsApi.getAnnouncementHistory(currentGroup.id, {
    success: function(res) {
      if (res.success) {
        renderAnnouncementHistory(res.current, res.history);
      } else {
        $('.announcement-history-body').html('<div class="announcement-history-empty">加载失败</div>');
      }
    },
    error: function() {
      $('.announcement-history-body').html('<div class="announcement-history-empty">加载失败</div>');
    }
  });
}

// 渲染公告历史
function renderAnnouncementHistory(current, history) {
  let html = '<div class="announcement-history-list">';
  
  // 当前公告
  if (current && current.content) {
    const isLong = current.content.length > 60;
    html += `
      <div class="announcement-history-item current" data-expanded="false">
        <div class="announcement-history-header">
          <span class="announcement-history-badge">当前</span>
          <span class="announcement-history-time">${new Date(current.time).toLocaleString('zh-CN')}</span>
        </div>
        <div class="announcement-history-content ${isLong ? 'collapsed' : ''}">
          ${escapeHtml(current.content)}
        </div>
        ${isLong ? `<div class="announcement-history-expand"><i class="fas fa-chevron-down"></i> 展开</div>` : ''}
        <div class="announcement-history-publisher">发布者：${escapeHtml(current.publisher || '未知')}</div>
      </div>
    `;
  }
  
  // 历史公告
  if (history && history.length > 0) {
    history.forEach(function(item, index) {
      const isLong = item.content.length > 60;
      html += `
        <div class="announcement-history-item ${item.recalled ? 'recalled' : ''}" data-expanded="false" data-index="${index}">
          <div class="announcement-history-header">
            ${item.recalled ? '<span class="announcement-history-badge recalled">已撤回</span>' : ''}
            <span class="announcement-history-time">${new Date(item.time).toLocaleString('zh-CN')}</span>
          </div>
          <div class="announcement-history-content ${isLong ? 'collapsed' : ''}">
            ${escapeHtml(item.content)}
          </div>
          ${isLong ? `<div class="announcement-history-expand"><i class="fas fa-chevron-down"></i> 展开</div>` : ''}
          <div class="announcement-history-publisher">发布者：${escapeHtml(item.publisherName || '未知')}</div>
        </div>
      `;
    });
  } else if (!current || !current.content) {
    html += '<div class="announcement-history-empty">暂无公告历史</div>';
  }
  
  html += '</div>';
  $('.announcement-history-body').html(html);
  
  // 绑定展开/收起事件
  $('.announcement-history-item').on('click', '.announcement-history-expand', function(e) {
    e.stopPropagation();
    const $item = $(this).closest('.announcement-history-item');
    const $content = $item.find('.announcement-history-content');
    const $expand = $(this);
    const isExpanded = $item.attr('data-expanded') === 'true';
    
    if (isExpanded) {
      $content.addClass('collapsed');
      $expand.html('<i class="fas fa-chevron-down"></i> 展开');
      $item.attr('data-expanded', 'false');
    } else {
      $content.removeClass('collapsed');
      $expand.html('<i class="fas fa-chevron-up"></i> 收起');
      $item.attr('data-expanded', 'true');
    }
  });
}

// 显示已读成员列表
function showReadMembers() {
  if (!currentGroup || !currentAnnouncement) return;
  
  const readBy = currentAnnouncement.readBy || [];
  
  let html = '<div class="read-members-list">';
  if (readBy.length > 0) {
    readBy.forEach(function(member) {
      html += `
        <div class="read-member-item">
          <span class="read-member-name">${escapeHtml(member.nickname)}</span>
          <span class="read-member-time">${formatRelativeTime(member.readTime)}</span>
        </div>
      `;
    });
  } else {
    html += '<div class="read-members-empty">暂无人确认已读</div>';
  }
  html += '</div>';
  
  const $modal = $(`
    <div id="read-members-modal" class="modal">
      <div class="modal-content read-members-content">
        <div class="modal-header">
          <h3><i class="fas fa-eye" style="color: var(--primary); margin-right: 8px;"></i>已读成员 (${readBy.length}/${currentGroup.members ? currentGroup.members.length : 0})</h3>
          <button class="close-btn" onclick="$('#read-members-modal').remove()"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body read-members-body">
          ${html}
        </div>
      </div>
    </div>
  `);
  
  $('body').append($modal);
  $modal.removeClass('hidden');
}

// 初始化群公告功能
function initGroupAnnouncement() {
  // 编辑按钮
  $(document).on('click', '#group-edit-announcement-btn', enterAnnouncementEditMode);
  
  // 撤回按钮
  $(document).on('click', '#group-announcement-recall-btn', recallGroupAnnouncement);
  
  // 取消按钮
  $(document).on('click', '#group-announcement-cancel', cancelAnnouncementEdit);
  
  // 保存按钮
  $(document).on('click', '#group-announcement-save', saveGroupAnnouncement);
  
  // 查看历史按钮
  $(document).on('click', '#group-announcement-history-btn', showAnnouncementHistory);
  
  // 字数统计
  $(document).on('input', '#group-announcement-input', function() {
    const length = $(this).val().length;
    $('#announcement-char-count').text(length);
    if (length > 500) {
      $('#announcement-char-count').addClass('over-limit');
    } else {
      $('#announcement-char-count').removeClass('over-limit');
    }
  });
}

// 在打开群详情时加载公告
$(document).on('click', '#menu-cg-info', function() {
  if (currentGroup) {
    setTimeout(function() {
      loadGroupAnnouncement(currentGroup.id);
      checkAnnouncementEditPermission(currentGroup);
    }, 100);
  }
});

// 监听公告更新（Socket事件）
$(document).ready(function() {
  initGroupAnnouncement();
});

// escapeHtml 函数复用 utils.js 中的实现

// 切换聊天界面时更新公告横幅
$(document).on('click', '#my-groups-section .friend-list li, #group-list li', function() {
  setTimeout(function() {
    if (currentGroup && currentAnnouncement) {
      updateAnnouncementBanner(currentAnnouncement.announcement, currentAnnouncement.announcementId);
    }
  }, 200);
});
