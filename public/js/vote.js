/** 群投票功能（从 app.js 剥离） */
// ==================== 群投票功能 ====================

let _voteModalCtx = { chatType: null, chatId: null }; // 当前弹窗上下文
const _voteCountdownTimers = {}; // 存储倒计时定时器
const _multiSelectPending = {}; // voteId -> Set of optionIds

// 打开投票创建弹窗
function openVoteModal(chatType, chatId) {
  _voteModalCtx = { chatType, chatId };
  // 重置表单
  $('#vote-question').val('');
  $('#vote-options-list').html(`
    <div class="vote-option-row">
      <input type="text" class="vote-option-input" placeholder="选项 1" maxlength="40">
      <button class="vote-option-remove hidden"><i class="fas fa-times"></i></button>
    </div>
    <div class="vote-option-row">
      <input type="text" class="vote-option-input" placeholder="选项 2" maxlength="40">
      <button class="vote-option-remove hidden"><i class="fas fa-times"></i></button>
    </div>
  `);
  $('input[name="vote-type"][value="single"]').prop('checked', true);
  $('#vote-deadline').val('');
  $('#vote-anonymous').prop('checked', false);
  $('#vote-create-modal').removeClass('hidden');
  setTimeout(() => $('#vote-question').focus(), 100);
  updateVoteOptionRemoveBtns();
}

// 关闭投票弹窗
function closeVoteModal() {
  $('#vote-create-modal').addClass('hidden');
}

// 更新选项删除按钮显隐
function updateVoteOptionRemoveBtns() {
  const rows = $('#vote-options-list .vote-option-row');
  rows.find('.vote-option-remove').toggleClass('hidden', rows.length <= 2);
}

// 事件绑定（在 bindEvents 内之外也能执行，绑定一次即可）
$(document).on('click', '#vote-modal-close, #vote-cancel-btn', closeVoteModal);

$(document).on('click', '#vote-create-modal.modal', function(e) {
  if (e.target === this) closeVoteModal();
});

$(document).on('click', '#vote-add-option', function() {
  const count = $('#vote-options-list .vote-option-row').length;
  if (count >= 10) { showToast('最多10个选项', 'warning'); return; }
  const $row = $(`
    <div class="vote-option-row">
      <input type="text" class="vote-option-input" placeholder="选项 ${count + 1}" maxlength="40">
      <button class="vote-option-remove"><i class="fas fa-times"></i></button>
    </div>
  `);
  $('#vote-options-list').append($row);
  $row.find('input').focus();
  updateVoteOptionRemoveBtns();
});

$(document).on('click', '.vote-option-remove', function() {
  $(this).closest('.vote-option-row').remove();
  // 重排占位符编号
  $('#vote-options-list .vote-option-row').each(function(i) {
    $(this).find('input').attr('placeholder', `选项 ${i + 1}`);
  });
  updateVoteOptionRemoveBtns();
});

$(document).on('click', '#vote-submit-btn', function() {
  const question = $('#vote-question').val().trim();
  if (!question) { showToast('请输入投票问题', 'warning'); return; }

  const options = [];
  $('#vote-options-list .vote-option-input').each(function() {
    const v = $(this).val().trim();
    if (v) options.push(v);
  });
  if (options.length < 2) { showToast('至少填写2个选项', 'warning'); return; }

  const multiSelect = $('input[name="vote-type"]:checked').val() === 'multi';
  const deadlineVal = $('#vote-deadline').val();
  const deadline = deadlineVal ? new Date(deadlineVal).getTime() : null;
  const anonymous = $('#vote-anonymous').prop('checked');

  const $btn = $(this).prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> 发布中...');

  VoteApi.create(
    {
      userId: currentUser.id,
      chatType: _voteModalCtx.chatType,
      chatId: _voteModalCtx.chatId,
      question: question,
      options: options,
      multiSelect: multiSelect,
      deadline: deadline,
      anonymous: anonymous
    },
    {
      success: function(res) {
        $btn.prop('disabled', false).html('<i class="fas fa-paper-plane"></i> 发布投票');
        if (res.success) {
          closeVoteModal();
          showToast('投票发布成功！', 'success');
        } else {
          showToast(res.message || '发布失败', 'error');
        }
      },
      error: function() {
        $btn.prop('disabled', false).html('<i class="fas fa-paper-plane"></i> 发布投票');
        showToast('网络错误，请重试', 'error');
      }
    }
  );
});

// 简单的HTML转义函数
function _escapeHtml(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// 异步加载投票预览卡片（聊天中显示）
function loadVoteCard(voteId, $placeholder) {
  VoteApi.get(voteId, {
    success: function(res) {
      if (res.success) {
        const $card = buildInlineVoteCard(res.vote);
        $placeholder.replaceWith($card);
      } else {
        $placeholder.html('<div class="vote-preview-card vote-load-err">投票加载失败</div>');
      }
    },
    error: function() {
      $placeholder.html('<div class="vote-preview-card vote-load-err">投票加载失败</div>');
    }
  });
}

// 构建聊天中的投票卡片（简洁美观的卡片式）
function buildInlineVoteCard(vote) {
  if (!vote) return $('<div class="vote-preview-card vote-load-err">投票不存在</div>');

  const totalVoters = new Set();
  vote.options.forEach(opt => opt.voters.forEach(v => totalVoters.add(v)));
  const total = totalVoters.size;

  const hasVoted = vote.options.some(opt => opt.voters.includes(currentUser.id));
  const isEnded = vote.ended || (vote.deadline && Date.now() > vote.deadline);
  const isCreator = vote.creatorId === currentUser.id;

  // 状态标签
  let statusBadge = '';
  if (isEnded) {
    statusBadge = '<span class="vote-preview-badge ended">已结束</span>';
  } else if (hasVoted) {
    statusBadge = '<span class="vote-preview-badge voted">已投票</span>';
  } else {
    statusBadge = '<span class="vote-preview-badge active">进行中</span>';
  }

  // 类型标签
  const typeBadge = vote.multiSelect ? 
    '<span class="vote-preview-type">多选</span>' : 
    '<span class="vote-preview-type">单选</span>';

  // 匿名标签
  const anonymousBadge = vote.anonymous ? 
    '<span class="vote-preview-anonymous"><i class="fas fa-user-secret"></i></span>' : '';

  const $card = $(`
    <div class="vote-preview-card" data-vote-id="${vote.id}" onclick="openVoteFullModal('${vote.id}')">
      <div class="vote-preview-content">
        <div class="vote-preview-header">
          <div class="vote-preview-icon">
            <i class="fas fa-poll"></i>
          </div>
          <div class="vote-preview-badges">
            ${typeBadge}
            ${anonymousBadge}
            ${statusBadge}
          </div>
        </div>
        <div class="vote-preview-title">${_escapeHtml(vote.question)}</div>
        <div class="vote-preview-footer">
          <span class="vote-preview-count"><i class="fas fa-users"></i> ${total} 人参与</span>
          <span class="vote-preview-arrow"><i class="fas fa-chevron-right"></i></span>
        </div>
      </div>
    </div>
  `);

  return $card;
}

// 打开投票完整操作弹窗
function openVoteFullModal(voteId) {
  VoteApi.get(voteId, {
    success: function(res) {
      if (res.success) {
        renderVoteFullModal(res.vote);
      } else {
        showToast('投票加载失败', 'error');
      }
    },
    error: function() {
      showToast('网络错误，请重试', 'error');
    }
  });
}

// 渲染完整投票操作弹窗
function renderVoteFullModal(vote) {
  // 关闭已存在的弹窗
  $('#vote-full-modal').remove();

  const totalVoters = new Set();
  vote.options.forEach(opt => opt.voters.forEach(v => totalVoters.add(v)));
  const total = totalVoters.size;

  const myVotes = vote.options.filter(opt => opt.voters.includes(currentUser.id)).map(opt => opt.id);
  const hasVoted = myVotes.length > 0;
  const isEnded = vote.ended || (vote.deadline && Date.now() > vote.deadline);
  const isCreator = vote.creatorId === currentUser.id;
  const showResults = hasVoted || isEnded;

  // 获取创建者信息
  let creatorHtml = '';
  if (vote.creatorName) {
    const avatarUrl = vote.creatorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(vote.creatorName)}&background=667eea&color=fff&size=64`;
    creatorHtml = `
      <div class="vote-full-creator" onclick="openAvatarViewer('${avatarUrl}', '${_escapeHtml(vote.creatorName)}', '${vote.creatorId}')" style="cursor: pointer;">
        <img class="vote-full-creator-avatar" src="${avatarUrl}" alt="" onerror="this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(vote.creatorName)}&background=667eea&color=fff&size=64'">
        <div class="vote-full-creator-info">
          <span class="vote-full-creator-label">发起人</span>
          <span class="vote-full-creator-name">${_escapeHtml(vote.creatorName)}</span>
        </div>
      </div>`;
  }

  // 头部信息
  const statusHtml = isEnded ? 
    '<span class="vote-full-status ended"><i class="fas fa-lock"></i> 已结束</span>' :
    '<span class="vote-full-status active"><i class="fas fa-circle"></i> 进行中</span>';

  // 截止时间
  let deadlineHtml = '';
  if (vote.deadline) {
    const deadline = new Date(vote.deadline);
    const deadlineStr = deadline.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    deadlineHtml = `<div class="vote-full-deadline"><i class="far fa-clock"></i> ${isEnded ? '截止于' : '截止'}：${deadlineStr}</div>`;
  }

  // 选项列表
  let optionsHtml = '';
  if (!showResults) {
    // 未投票状态：显示可点击选项
    vote.options.forEach((opt, idx) => {
      const isSelected = _voteModalSelections[vote.id]?.has(opt.id);
      const selectedClass = isSelected ? 'selected' : '';
      const iconClass = isSelected ? 'fa-check-circle' : (vote.multiSelect ? 'fa-circle' : 'fa-circle');
      const iconType = isSelected ? 'fas' : (vote.multiSelect ? 'far' : 'far');
      
      optionsHtml += `
        <div class="vote-full-option ${selectedClass}" data-opt-id="${opt.id}" onclick="toggleVoteModalOption('${vote.id}', ${opt.id}, ${vote.multiSelect})">
          <span class="vote-full-option-icon"><i class="${iconType} ${iconClass}"></i></span>
          <span class="vote-full-option-text">${_escapeHtml(opt.text)}</span>
        </div>`;
    });
  } else {
    // 已投票或已结束：显示结果
    // 获取用户信息
    const userMap = {};
    if (typeof allUsers !== 'undefined') {
      allUsers.forEach(u => {
        userMap[u.id] = u;
      });
    }
    
    vote.options.forEach((opt, idx) => {
      const pct = total > 0 ? Math.round(opt.voters.length / total * 100) : 0;
      const isMyChoice = myVotes.includes(opt.id);
      const myChoiceClass = isMyChoice ? 'my-choice' : '';
      const myBadge = isMyChoice ? '<span class="vote-full-my-badge">我的选择</span>' : '';
      
      // 投票人头像列表
      let votersHtml = '';
      if (!vote.anonymous && opt.voters.length > 0) {
        const maxDisplay = 8;
        const displayVoters = opt.voters.slice(0, maxDisplay);
        const moreCount = opt.voters.length - maxDisplay;
        
        votersHtml = '<div class="vote-full-voters">';
        displayVoters.forEach(voterId => {
          const user = userMap[voterId];
          const avatarUrl = user?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(voterId.slice(0,2))}&background=667eea&color=fff&size=64`;
          const userName = user?.nickname || user?.username || '用户';
          votersHtml += `
            <div class="vote-full-voter" title="${_escapeHtml(userName)}" onclick="openAvatarViewer('${avatarUrl}', '${_escapeHtml(userName)}', '${voterId}')" style="cursor: pointer;">
              <img src="${avatarUrl}" alt="" onerror="this.src='https://ui-avatars.com/api/?name=U&background=667eea&color=fff&size=64'">
            </div>`;
        });
        if (moreCount > 0) {
          votersHtml += `<div class="vote-full-voter-more">+${moreCount}</div>`;
        }
        votersHtml += '</div>';
      } else if (vote.anonymous) {
        votersHtml = '<div class="vote-full-voters anonymous"><i class="fas fa-user-secret"></i> 匿名投票，不显示投票人</div>';
      }
      
      optionsHtml += `
        <div class="vote-full-result ${myChoiceClass}">
          <div class="vote-full-result-header">
            <span class="vote-full-result-text">${_escapeHtml(opt.text)}${myBadge}</span>
            <span class="vote-full-result-num">${opt.voters.length}票 (${pct}%)</span>
          </div>
          <div class="vote-full-progress-wrap">
            <div class="vote-full-progress-bar ${isMyChoice ? 'mine' : ''}" style="width: ${pct}%"></div>
          </div>
          ${votersHtml}
        </div>`;
    });
  }

  // 底部按钮
  let footerHtml = '';
  if (!showResults) {
    // 未投票
    if (vote.multiSelect) {
      const canSubmit = (_voteModalSelections[vote.id]?.size || 0) > 0;
      const disabledAttr = canSubmit ? '' : 'disabled';
      footerHtml = `
        <div class="vote-full-footer">
          <button class="vote-full-btn secondary" onclick="closeVoteFullModal()">取消</button>
          <button class="vote-full-btn primary" id="vote-modal-submit-btn" onclick="submitVoteModal('${vote.id}')" ${disabledAttr}>提交投票</button>
        </div>`;
    }
  } else if (hasVoted && !isEnded) {
    // 已投票，可修改
    footerHtml = `
      <div class="vote-full-footer">
        <button class="vote-full-btn secondary" onclick="changeVoteModal('${vote.id}')">修改投票</button>
        ${isCreator ? `<button class="vote-full-btn danger" onclick="endVoteModal('${vote.id}')">结束投票</button>` : ''}
      </div>`;
  } else if (isCreator && !isEnded) {
    // 创建者，未投票
    footerHtml = `
      <div class="vote-full-footer">
        <button class="vote-full-btn secondary" onclick="closeVoteFullModal()">关闭</button>
        <button class="vote-full-btn danger" onclick="endVoteModal('${vote.id}')">结束投票</button>
      </div>`;
  } else {
    // 已结束
    footerHtml = `
      <div class="vote-full-footer">
        <button class="vote-full-btn primary" onclick="closeVoteFullModal()">知道了</button>
      </div>`;
  }

  const $modal = $(`
    <div id="vote-full-modal" class="modal vote-full-modal">
      <div class="modal-content vote-full-content">
        <div class="vote-full-header">
          <h3><i class="fas fa-poll"></i> 投票</h3>
          <button class="vote-full-close" onclick="closeVoteFullModal()"><i class="fas fa-times"></i></button>
        </div>
        <div class="vote-full-body">
          <div class="vote-full-info">
            <div class="vote-full-meta-row">
              ${statusHtml}
              <span class="vote-full-type">${vote.multiSelect ? '多选' : '单选'}${vote.anonymous ? ' · 匿名' : ''}</span>
            </div>
            <div class="vote-full-question">${_escapeHtml(vote.question)}</div>
            ${creatorHtml}
            ${deadlineHtml}
            <div class="vote-full-participants"><i class="fas fa-users"></i> ${total} 人参与投票</div>
          </div>
          <div class="vote-full-options" id="vote-full-options-${vote.id}">
            ${optionsHtml}
          </div>
        </div>
        ${footerHtml}
      </div>
    </div>
  `);

  // 点击背景关闭
  $modal.on('click', function(e) {
    if (e.target === this) closeVoteFullModal();
  });

  $('body').append($modal);
}

// 弹窗中的选择状态
const _voteModalSelections = {}; // voteId -> Set of optionIds

function toggleVoteModalOption(voteId, optionId, isMulti) {
  if (!_voteModalSelections[voteId]) _voteModalSelections[voteId] = new Set();
  
  if (isMulti) {
    // 多选：切换
    if (_voteModalSelections[voteId].has(optionId)) {
      _voteModalSelections[voteId].delete(optionId);
    } else {
      _voteModalSelections[voteId].add(optionId);
    }
  } else {
    // 单选：只选一个
    _voteModalSelections[voteId].clear();
    _voteModalSelections[voteId].add(optionId);
  }
  
  // 更新UI
  const selectedIds = _voteModalSelections[voteId];
  $(`#vote-full-options-${voteId} .vote-full-option`).each(function() {
    const optId = parseInt($(this).attr('data-opt-id'));
    const isSelected = selectedIds.has(optId);
    $(this).toggleClass('selected', isSelected);
    const icon = isSelected ? 'fa-check-circle' : (isMulti ? 'fa-circle' : 'fa-circle');
    const iconType = isSelected ? 'fas' : 'far';
    $(this).find('.vote-full-option-icon i').attr('class', `${iconType} ${icon}`);
  });
  
  // 更新提交按钮状态（多选时）
  if (isMulti) {
    $('#vote-modal-submit-btn').prop('disabled', selectedIds.size === 0);
  } else {
    // 单选直接提交
    submitVoteModal(voteId);
  }
}

function submitVoteModal(voteId) {
  const selected = _voteModalSelections[voteId];
  if (!selected || selected.size === 0) {
    showToast('请至少选择一个选项', 'warning');
    return;
  }
  
  VoteApi.cast(voteId, { userId: currentUser.id, optionIds: Array.from(selected) }, {
    success: function(res) {
      if (res.success) {
        delete _voteModalSelections[voteId];
        // 更新聊天中的卡片
        const $card = $(`.vote-preview-card[data-vote-id="${voteId}"]`);
        const $newCard = buildInlineVoteCard(res.vote);
        $card.replaceWith($newCard);
        // 刷新弹窗
        renderVoteFullModal(res.vote);
        showToast('投票成功！', 'success');
      } else {
        showToast(res.message || '投票失败', 'error');
      }
    },
    error: function() {
      showToast('网络错误，请重试', 'error');
    }
  });
}

function changeVoteModal(voteId) {
  showConfirmDialog('确定要修改您的投票吗？', function() {
    VoteApi.change(voteId, { userId: currentUser.id }, {
      success: function(res) {
        if (res.success) {
          delete _voteModalSelections[voteId];
          // 更新聊天中的卡片
          const $card = $(`.vote-preview-card[data-vote-id="${voteId}"]`);
          const $newCard = buildInlineVoteCard(res.vote);
          $card.replaceWith($newCard);
          // 刷新弹窗
          renderVoteFullModal(res.vote);
        } else {
          showToast(res.message || '操作失败', 'error');
        }
      },
      error: function() {
        showToast('网络错误，请重试', 'error');
      }
    });
  });
}

function endVoteModal(voteId) {
  showConfirmDialog('确定结束此次投票吗？结束后无法继续投票。', function() {
    VoteApi.end(voteId, { userId: currentUser.id }, {
      success: function(res) {
        if (res.success) {
          delete _voteModalSelections[voteId];
          // 更新聊天中的卡片
          const $card = $(`.vote-preview-card[data-vote-id="${voteId}"]`);
          const $newCard = buildInlineVoteCard(res.vote);
          $card.replaceWith($newCard);
          // 关闭弹窗
          closeVoteFullModal();
          showToast('投票已结束', 'info');
        } else {
          showToast(res.message || '操作失败', 'error');
        }
      },
      error: function() {
        showToast('网络错误，请重试', 'error');
      }
    });
  });
}

function closeVoteFullModal() {
  $('#vote-full-modal').remove();
}

// 内联投票操作
const _inlineMultiSelect = {}; // voteId -> Set of optionIds

function toggleInlineVoteOption(voteId, optionId) {
  if (!_inlineMultiSelect[voteId]) _inlineMultiSelect[voteId] = new Set();
  const selected = _inlineMultiSelect[voteId];
  
  if (selected.has(optionId)) {
    selected.delete(optionId);
  } else {
    selected.add(optionId);
  }
  
  // 更新UI
  const $option = $(`.vote-inline-card[data-vote-id="${voteId}"] .vote-inline-option[data-opt-id="${optionId}"]`);
  $option.toggleClass('selected', selected.has(optionId));
  $option.find('.vote-inline-checkbox-icon i').attr('class', selected.has(optionId) ? 'fas fa-check-circle' : 'far fa-circle');
  
  // 启用/禁用提交按钮
  $(`#vote-inline-submit-${voteId}`).prop('disabled', selected.size === 0);
}

function clearInlineVoteSelection(voteId) {
  _inlineMultiSelect[voteId] = new Set();
  const $card = $(`.vote-inline-card[data-vote-id="${voteId}"]`);
  $card.find('.vote-inline-option').removeClass('selected');
  $card.find('.vote-inline-checkbox-icon i').attr('class', 'far fa-circle');
  $(`#vote-inline-submit-${voteId}`).prop('disabled', true);
}

function submitInlineMultiVote(voteId) {
  const selected = _inlineMultiSelect[voteId];
  if (!selected || selected.size === 0) {
    showToast('请至少选择一个选项', 'warning');
    return;
  }
  submitInlineVote(voteId, Array.from(selected));
}

function submitInlineVote(voteId, optionIds) {
  VoteApi.cast(voteId, { userId: currentUser.id, optionIds: optionIds }, {
    success: function(res) {
      if (res.success) {
        // 刷新整个投票卡片
        const $card = $(`.vote-inline-card[data-vote-id="${voteId}"]`);
        const $newCard = buildInlineVoteCard(res.vote);
        $card.replaceWith($newCard);
        showToast('投票成功！', 'success');
      } else {
        showToast(res.message || '投票失败', 'error');
      }
    },
    error: function() { showToast('网络错误，请重试', 'error'); }
  });
}

function changeInlineVote(voteId) {
  showConfirmDialog('确定要修改您的投票吗？', function() {
    VoteApi.change(voteId, { userId: currentUser.id }, {
      success: function(res) {
        if (res.success) {
          const $card = $(`.vote-inline-card[data-vote-id="${voteId}"]`);
          const $newCard = buildInlineVoteCard(res.vote);
          $card.replaceWith($newCard);
        } else {
          showToast(res.message || '操作失败', 'error');
        }
      },
      error: function() { showToast('网络错误，请重试', 'error'); }
    });
  });
}

function endInlineVote(voteId) {
  showConfirmDialog('确定结束此次投票吗？结束后无法继续投票。', function() {
    VoteApi.end(voteId, { userId: currentUser.id }, {
      success: function(res) {
        if (res.success) {
          const $card = $(`.vote-inline-card[data-vote-id="${voteId}"]`);
          const $newCard = buildInlineVoteCard(res.vote);
          $card.replaceWith($newCard);
          showToast('投票已结束', 'info');
        } else {
          showToast(res.message || '操作失败', 'error');
        }
      },
      error: function() { showToast('网络错误，请重试', 'error'); }
    });
  });
}

// 构建投票卡片 DOM
function buildVoteCard(vote) {
  if (!vote) return $('<div class="vote-card vote-load-err">投票不存在</div>');

  const totalVoters = new Set();
  vote.options.forEach(opt => opt.voters.forEach(v => totalVoters.add(v)));
  const total = totalVoters.size;

  const myVotes = vote.options.filter(opt => opt.voters.includes(currentUser.id)).map(opt => opt.id);
  const hasVoted = myVotes.length > 0;
  const isEnded = vote.ended || (vote.deadline && Date.now() > vote.deadline);
  const isCreator = vote.creatorId === currentUser.id;
  const canChangeVote = hasVoted && !isEnded;

  let deadlineHtml = '';
  if (vote.deadline) {
    if (isEnded) {
      deadlineHtml = `<div class="vote-deadline ended"><i class="fas fa-clock"></i> 已截止</div>`;
    } else {
      const countdownId = `vote-countdown-${vote.id}`;
      deadlineHtml = `<div class="vote-deadline"><i class="fas fa-clock"></i> 剩余 <span class="vote-countdown" id="${countdownId}">计算中...</span></div>`;
    }
  }

  // 获取用户头像
  const userAvatars = {};
  if (typeof allUsers !== 'undefined') {
    allUsers.forEach(u => userAvatars[u.id] = u.avatar);
  }

  let optionsHtml = '';
  vote.options.forEach(opt => {
    const pct = total > 0 ? Math.round(opt.voters.length / total * 100) : 0;
    const isMyChoice = myVotes.includes(opt.id);
    const showResults = hasVoted || isEnded;

    if (!showResults && !isEnded) {
      // 投票前：显示选项按钮
      optionsHtml += `
        <div class="vote-option" data-opt-id="${opt.id}">
          <button type="button" class="vote-option-btn" onclick="castVote('${vote.id}', ${opt.id}, ${vote.multiSelect})">
            ${_escapeHtml(opt.text)}
          </button>
        </div>`;
    } else {
      // 投票后/已结束：显示进度条
      let voterAvatarsHtml = '';
      if (!vote.anonymous && opt.voters.length > 0) {
        const maxAvatars = 5;
        const showVoters = opt.voters.slice(0, maxAvatars);
        const moreCount = opt.voters.length - maxAvatars;
        
        voterAvatarsHtml = '<div class="vote-voter-avatars">';
        showVoters.forEach(voterId => {
          const avatar = userAvatars[voterId] || 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="%23ddd" width="100" height="100"/></svg>';
          voterAvatarsHtml += `<img class="vote-voter-avatar" src="${avatar}" alt="" title="用户${voterId}">`;
        });
        if (moreCount > 0) {
          voterAvatarsHtml += `<span class="vote-voter-more">+${moreCount}</span>`;
        }
        voterAvatarsHtml += '</div>';
      }

      optionsHtml += `
        <div class="vote-option-result${isMyChoice ? ' my-choice' : ''}">
          <div class="vote-option-header">
            <span class="vote-opt-text">${isMyChoice ? '<i class="fas fa-check-circle"></i> ' : ''}${_escapeHtml(opt.text)}</span>
            <span class="vote-opt-pct">${pct}%</span>
          </div>
          <div class="vote-progress-bar"><div class="vote-progress-fill" style="width:0%" data-width="${pct}%"></div></div>
          <div class="vote-opt-count">${opt.voters.length} 票 ${voterAvatarsHtml}</div>
        </div>`;
    }
  });

  let footerButtons = '';
  
  // 查看详情按钮（已投票或已结束时可查看）
  if (hasVoted || isEnded) {
    footerButtons += `<button class="vote-detail-btn" onclick="showVoteDetail('${vote.id}')"><i class="fas fa-chart-bar"></i> 查看详情</button>`;
  }
  
  // 结束投票按钮
  if (isCreator && !isEnded) {
    footerButtons += `<button class="vote-end-btn" onclick="endVote('${vote.id}')"><i class="fas fa-stop-circle"></i> 结束投票</button>`;
  }
  
  // 修改投票按钮
  if (canChangeVote) {
    footerButtons += `<button class="vote-change-btn" onclick="changeVote('${vote.id}')"><i class="fas fa-edit"></i> 修改投票</button>`;
  }

  const statusHtml = isEnded
    ? `<span class="vote-status ended"><i class="fas fa-lock"></i> 已结束</span>`
    : `<span class="vote-status active"><i class="fas fa-circle"></i> 进行中</span>`;

  const $card = $(`
    <div class="vote-card" data-vote-id="${vote.id}">
      <div class="vote-card-header">
        <i class="fas fa-poll vote-icon"></i>
        <div class="vote-meta">
          <div class="vote-question">${_escapeHtml(vote.question)}</div>
          <div class="vote-info">
            ${statusHtml}
            <span class="vote-total"><i class="fas fa-users"></i> ${total} 人参与</span>
            ${vote.multiSelect ? '<span class="vote-multi-tag">多选</span>' : ''}
            ${vote.anonymous ? '<span class="vote-anonymous-tag"><i class="fas fa-user-secret"></i> 匿名</span>' : ''}
          </div>
        </div>
      </div>
      ${deadlineHtml}
      <div class="vote-options-body">${optionsHtml}</div>
      <div class="vote-card-footer">${footerButtons}</div>
    </div>
  `);

  // 启动倒计时
  if (vote.deadline && !isEnded) {
    setTimeout(() => {
      const $countdown = $card.find(`#vote-countdown-${vote.id}`);
      if ($countdown.length) {
        startVoteCountdown(vote.id, vote.deadline, $countdown);
      }
    }, 0);
  }

  // 动画显示进度条
  setTimeout(() => {
    $card.find('.vote-progress-fill').each(function() {
      const width = $(this).data('width');
      $(this).css('width', width);
    });
  }, 100);

  return $card;
}

// 在原位刷新投票卡片
function renderVoteCardInPlace($card, vote) {
  const voteId = $card.data('vote-id');
  // 清除旧的倒计时定时器
  if (voteId && _voteCountdownTimers[voteId]) {
    clearInterval(_voteCountdownTimers[voteId]);
    delete _voteCountdownTimers[voteId];
  }
  const $newCard = buildVoteCard(vote);
  $card.replaceWith($newCard);
}

// 格式化倒计时
function formatCountdown(ms) {
  if (ms <= 0) return '已截止';
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  
  if (days > 0) return `${days}天${hours}小时`;
  if (hours > 0) return `${hours}小时${minutes}分`;
  if (minutes > 0) return `${minutes}分${seconds}秒`;
  return `${seconds}秒`;
}

// 启动倒计时
function startVoteCountdown(voteId, deadline, $element) {
  if (_voteCountdownTimers[voteId]) {
    clearInterval(_voteCountdownTimers[voteId]);
  }
  
  function update() {
    const remain = deadline - Date.now();
    if (remain <= 0) {
      clearInterval(_voteCountdownTimers[voteId]);
      $element.text('已截止');
      $element.addClass('ended');
      return;
    }
    
    const text = formatCountdown(remain);
    $element.text(text);
    
    // 少于5分钟显示紧急样式
    if (remain < 300000) {
      $element.addClass('urgent');
    }
  }
  
  update();
  _voteCountdownTimers[voteId] = setInterval(update, 1000);
}

function castVote(voteId, optionId, multiSelect) {
  if (!multiSelect) {
    // 单选直接提交
    submitVote(voteId, [optionId]);
  } else {
    // 多选：切换选中状态
    if (!_multiSelectPending[voteId]) _multiSelectPending[voteId] = new Set();
    const pending = _multiSelectPending[voteId];
    if (pending.has(optionId)) {
      pending.delete(optionId);
    } else {
      pending.add(optionId);
    }
    // 刷新按钮选中态
    const $card = $(`.vote-card[data-vote-id="${voteId}"]`);
    $card.find('.vote-option-btn').each(function() {
      const id = parseInt($(this).closest('.vote-option').attr('data-opt-id'));
      $(this).toggleClass('selected', pending.has(id));
    });
    // 显示/隐藏提交按钮
    if (!$card.find('.vote-multi-submit').length) {
      $card.find('.vote-card-footer').prepend(
        `<button class="vote-multi-submit btn-primary" onclick="submitMultiVote('${voteId}')"><i class="fas fa-check"></i> 提交选择</button>`
      );
    }
  }
}

function submitMultiVote(voteId) {
  const pending = _multiSelectPending[voteId];
  if (!pending || pending.size === 0) { showToast('请至少选择一个选项', 'warning'); return; }
  submitVote(voteId, Array.from(pending));
  delete _multiSelectPending[voteId];
}

function submitVote(voteId, optionIds) {
  VoteApi.cast(
    voteId,
    { userId: currentUser.id, optionIds: optionIds },
    {
      success: function(res) {
        if (res.success) {
          // 本地立刻更新（服务端也会广播更新）
          $(`.vote-card[data-vote-id="${voteId}"]`).each(function() {
            renderVoteCardInPlace($(this), res.vote);
          });
        } else {
          showToast(res.message || '投票失败', 'error');
        }
      },
      error: function() { showToast('网络错误，请重试', 'error'); }
    }
  );
}

function endVote(voteId) {
  showConfirmDialog('确定结束此次投票吗？结束后无法继续投票。', function() {
    VoteApi.end(
      voteId,
      { userId: currentUser.id },
      {
        success: function(res) {
          if (res.success) {
            // 清除倒计时
            if (_voteCountdownTimers[voteId]) {
              clearInterval(_voteCountdownTimers[voteId]);
              delete _voteCountdownTimers[voteId];
            }
            $(`.vote-card[data-vote-id="${voteId}"]`).each(function() {
              renderVoteCardInPlace($(this), res.vote);
            });
            showToast('投票已结束', 'info');
          } else {
            showToast(res.message || '操作失败', 'error');
          }
        },
        error: function() { showToast('网络错误，请重试', 'error'); }
      }
    );
  });
}

// 修改投票 - 取消之前的投票并重新选择
function changeVote(voteId) {
  showConfirmDialog('确定要修改您的投票吗？修改后将清除之前的选项。', function() {
    VoteApi.change(
      voteId,
      { userId: currentUser.id },
      {
        success: function(res) {
          if (res.success) {
            // 清除本地缓存的待选项
            delete _multiSelectPending[voteId];
            $(`.vote-card[data-vote-id="${voteId}"]`).each(function() {
              renderVoteCardInPlace($(this), res.vote);
            });
            showToast('请重新选择您的投票选项', 'info');
          } else {
            showToast(res.message || '操作失败', 'error');
          }
        },
        error: function() { showToast('网络错误，请重试', 'error'); }
      }
    );
  });
}

// 显示投票详情
function showVoteDetail(voteId) {
  VoteApi.get(voteId, {
    success: function(res) {
      if (res.success) {
        renderVoteDetailModal(res.vote);
      } else {
        showToast('加载详情失败', 'error');
      }
    },
    error: function() { showToast('网络错误，请重试', 'error'); }
  });
}

// 渲染投票详情弹窗
function renderVoteDetailModal(vote) {
  const totalVoters = new Set();
  vote.options.forEach(opt => opt.voters.forEach(v => totalVoters.add(v)));
  const total = totalVoters.size;
  const isEnded = vote.ended || (vote.deadline && Date.now() > vote.deadline);
  const myVotes = vote.options.filter(opt => opt.voters.includes(currentUser.id)).map(opt => opt.id);
  const hasVoted = myVotes.length > 0;
  const isCreator = vote.creatorId === currentUser.id;
  
  // 获取用户信息
  const userMap = {};
  if (typeof allUsers !== 'undefined') {
    allUsers.forEach(u => {
      userMap[u.id] = u;
    });
  }
  
  // 构建各选项详情
  let optionsDetailHtml = '';
  vote.options.forEach((opt, index) => {
    const pct = total > 0 ? Math.round(opt.voters.length / total * 100) : 0;
    const isMyChoice = myVotes.includes(opt.id);
    const showResults = hasVoted || isEnded;
    
    if (!showResults) {
      // 未投票且未结束：显示投票按钮
      optionsDetailHtml += `
        <div class="vote-detail-option vote-option-votable" data-opt-id="${opt.id}" onclick="castVoteInModal('${vote.id}', ${opt.id}, ${vote.multiSelect})">
          <div class="vote-detail-option-header">
            <div class="vote-detail-option-info">
              <span class="vote-detail-option-index">选项 ${index + 1}</span>
              <span class="vote-detail-option-text">${_escapeHtml(opt.text)}</span>
            </div>
            <div class="vote-option-check"><i class="far fa-circle"></i></div>
          </div>
        </div>`;
    } else {
      // 已投票或已结束：显示结果
      // 投票人列表
      let votersHtml = '';
      if (vote.anonymous) {
        votersHtml = '<div class="vote-detail-anonymous"><i class="fas fa-user-secret"></i> 匿名投票，不显示投票人</div>';
      } else if (opt.voters.length === 0) {
        votersHtml = '<div class="vote-detail-no-voters">暂无投票</div>';
      } else {
        votersHtml = '<div class="vote-detail-voters">';
        opt.voters.forEach(voterId => {
          const user = userMap[voterId];
          const avatar = user?.avatar || 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="%23ddd" width="100" height="100"/></svg>';
          const name = user?.nickname || user?.username || `用户${voterId.slice(0, 8)}`;
          votersHtml += `
            <div class="vote-detail-voter">
              <img src="${avatar}" alt="" class="vote-detail-voter-avatar">
              <span class="vote-detail-voter-name">${_escapeHtml(name)}</span>
            </div>`;
        });
        votersHtml += '</div>';
      }
      
      optionsDetailHtml += `
        <div class="vote-detail-option ${isMyChoice ? 'my-choice' : ''}">
          <div class="vote-detail-option-header">
            <div class="vote-detail-option-info">
              <span class="vote-detail-option-index">选项 ${index + 1}</span>
              <span class="vote-detail-option-text">${isMyChoice ? '<i class="fas fa-check-circle" style="color:var(--primary)"></i> ' : ''}${_escapeHtml(opt.text)}</span>
            </div>
            <div class="vote-detail-option-stats">
              <span class="vote-detail-option-count">${opt.voters.length} 票</span>
              <span class="vote-detail-option-pct">${pct}%</span>
            </div>
          </div>
          <div class="vote-detail-progress-bar">
            <div class="vote-detail-progress-fill" style="width: ${pct}%"></div>
          </div>
          ${votersHtml}
        </div>`;
    }
  });
  
  // 底部按钮
  let footerHtml = '';
  if (!hasVoted && !isEnded && vote.multiSelect) {
    footerHtml = `
      <div class="vote-detail-footer">
        <button class="btn-secondary" onclick="closeVoteDetailModal()">取消</button>
        <button class="btn-primary" id="vote-modal-submit" onclick="submitMultiVoteFromModal('${vote.id}')" disabled><i class="fas fa-check"></i> 提交投票</button>
      </div>`;
  } else if (hasVoted && !isEnded) {
    footerHtml = `
      <div class="vote-detail-footer">
        <button class="vote-change-btn" onclick="changeVoteFromModal('${vote.id}')"><i class="fas fa-edit"></i> 修改投票</button>
      </div>`;
  } else if (isCreator && !isEnded) {
    footerHtml = `
      <div class="vote-detail-footer">
        <button class="vote-end-btn" onclick="endVoteFromModal('${vote.id}')"><i class="fas fa-stop-circle"></i> 结束投票</button>
      </div>`;
  }
  
  // 创建弹窗
  const $modal = $(`
    <div id="vote-detail-modal" class="modal">
      <div class="modal-content vote-detail-content">
        <div class="modal-header">
          <h3><i class="fas fa-chart-pie" style="color:var(--primary);margin-right:8px"></i>${hasVoted ? '投票详情' : '参与投票'}</h3>
          <button class="close-btn" onclick="closeVoteDetailModal()"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body vote-detail-body">
          <div class="vote-detail-header">
            <div class="vote-detail-question">${_escapeHtml(vote.question)}</div>
            <div class="vote-detail-meta">
              <span class="vote-detail-status ${isEnded ? 'ended' : 'active'}">
                <i class="fas fa-${isEnded ? 'lock' : 'circle'}"></i> ${isEnded ? '已结束' : '进行中'}
              </span>
              <span class="vote-detail-total"><i class="fas fa-users"></i> ${total} 人参与</span>
              ${vote.multiSelect ? '<span class="vote-detail-tag">多选</span>' : ''}
              ${vote.anonymous ? '<span class="vote-detail-tag anonymous"><i class="fas fa-user-secret"></i> 匿名</span>' : ''}
            </div>
          </div>
          <div class="vote-detail-options" id="vote-modal-options">
            ${optionsDetailHtml}
          </div>
        </div>
        ${footerHtml}
      </div>
    </div>
  `);
  
  // 关闭弹窗事件
  $modal.on('click', function(e) {
    if (e.target === this) closeVoteDetailModal();
  });
  
  $('body').append($modal);
}

// 弹窗中的投票操作
let _modalMultiSelect = {}; // voteId -> Set of optionIds

function castVoteInModal(voteId, optionId, multiSelect) {
  if (multiSelect) {
    // 多选：切换选中状态
    if (!_modalMultiSelect[voteId]) _modalMultiSelect[voteId] = new Set();
    const selected = _modalMultiSelect[voteId];
    
    if (selected.has(optionId)) {
      selected.delete(optionId);
    } else {
      selected.add(optionId);
    }
    
    // 更新UI
    const $option = $(`#vote-detail-modal .vote-option-votable[data-opt-id="${optionId}"]`);
    $option.toggleClass('selected', selected.has(optionId));
    $option.find('.vote-option-check i').attr('class', selected.has(optionId) ? 'fas fa-check-circle' : 'far fa-circle');
    
    // 启用/禁用提交按钮
    $('#vote-modal-submit').prop('disabled', selected.size === 0);
  } else {
    // 单选：直接提交
    submitVoteAndClose(voteId, [optionId]);
  }
}

function submitMultiVoteFromModal(voteId) {
  const selected = _modalMultiSelect[voteId];
  if (!selected || selected.size === 0) {
    showToast('请至少选择一个选项', 'warning');
    return;
  }
  submitVoteAndClose(voteId, Array.from(selected));
  delete _modalMultiSelect[voteId];
}

function submitVoteAndClose(voteId, optionIds) {
  VoteApi.cast(voteId, { userId: currentUser.id, optionIds: optionIds }, {
    success: function(res) {
      if (res.success) {
        closeVoteDetailModal();
        showToast('投票成功！', 'success');
        // 刷新聊天中的投票卡片显示
        $(`.vote-message-card[data-vote-id="${voteId}"]`).addClass('voted');
      } else {
        showToast(res.message || '投票失败', 'error');
      }
    },
    error: function() {
      showToast('网络错误，请重试', 'error');
    }
  });
}

function changeVoteFromModal(voteId) {
  showConfirmDialog('确定要修改您的投票吗？', function() {
    VoteApi.change(voteId, { userId: currentUser.id }, {
      success: function(res) {
        if (res.success) {
          // 重新打开弹窗显示投票界面
          renderVoteDetailModal(res.vote);
        } else {
          showToast(res.message || '操作失败', 'error');
        }
      },
      error: function() {
        showToast('网络错误，请重试', 'error');
      }
    });
  });
}

function endVoteFromModal(voteId) {
  showConfirmDialog('确定结束此次投票吗？结束后无法继续投票。', function() {
    VoteApi.end(voteId, { userId: currentUser.id }, {
      success: function(res) {
        if (res.success) {
          closeVoteDetailModal();
          showToast('投票已结束', 'info');
        } else {
          showToast(res.message || '操作失败', 'error');
        }
      },
      error: function() {
        showToast('网络错误，请重试', 'error');
      }
    });
  });
}

// 关闭投票详情弹窗
function closeVoteDetailModal() {
  $('#vote-detail-modal').remove();
}

window.castVote = castVote;
window.submitMultiVote = submitMultiVote;
window.endVote = endVote;
window.changeVote = changeVote;
window.openVoteModal = openVoteModal;
window.showVoteDetail = showVoteDetail;
window.closeVoteDetailModal = closeVoteDetailModal;


// 从聊天卡片打开投票弹窗
function openVoteModalFromChat(voteId) {
  showVoteDetail(voteId);
}




// 暴露全局函数
window.castVote = castVote;
window.submitMultiVote = submitMultiVote;
window.endVote = endVote;
window.changeVote = changeVote;
window.openVoteModal = openVoteModal;
window.showVoteDetail = showVoteDetail;
window.closeVoteDetailModal = closeVoteDetailModal;

// 新的投票卡片相关
window.buildInlineVoteCard = buildInlineVoteCard;
window.openVoteFullModal = openVoteFullModal;
window.toggleVoteModalOption = toggleVoteModalOption;
window.submitVoteModal = submitVoteModal;
window.changeVoteModal = changeVoteModal;
window.endVoteModal = endVoteModal;
window.closeVoteFullModal = closeVoteFullModal;


window.loadVoteCard = loadVoteCard;
