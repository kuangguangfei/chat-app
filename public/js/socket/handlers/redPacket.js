// 红包 Socket 事件处理器
const RedPacketSocket = {
  registerHandlers: (socket) => {
    // 私聊红包发送通知 (发给发送者和对方)
    socket.on('red_packet_sent', (data) => {
      console.log('收到私聊红包:', data);
      
      // 验证是当前私聊对象发的红包或者是自己发给当前对象的红包
      const chatIdWithoutPrefix = (data.chatId || '').replace(/^pm_/, '');
      const userIds = chatIdWithoutPrefix.split('_').filter(Boolean);
      const targetUserId = userIds.find(id => id !== data.senderId);
      
      console.log('私聊红包调试 - targetUserId:', targetUserId, 'currentUser.id:', currentUser.id, 'data.senderId:', data.senderId);
      
      if (!targetUserId || (data.senderId !== currentUser.id && targetUserId !== currentUser.id)) {
        console.log('红包会话与当前用户无关，忽略');
        return;
      }

      // 检查是否是当前用户应该接收的红包（接收方是当前用户，且发送方不是当前用户）
      const isForCurrentUser = targetUserId === currentUser.id;
      const isFromCurrentUser = data.senderId === currentUser.id;
      
      // 检查是否在当前私聊窗口
      // isInPrivateChatWithSender: 接收方视角 - 检查是否在与发送方的窗口
      const isInPrivateChatWithSender = currentChatType === 'private' && currentFriend && currentFriend.id === data.senderId;
      // isInPrivateChatWithReceiver: 发送方视角 - 检查是否在与接收方的窗口
      const isInPrivateChatWithReceiver = currentChatType === 'private' && currentFriend && currentFriend.id === targetUserId;
      // 是否在当前私聊窗口（发送者或接收者视角）
      const isInCurrentPrivateChat = isInPrivateChatWithSender || isInPrivateChatWithReceiver;

      // 好友列表预览：红包不在 MESSAGES_FILE，必须在会话参与时始终更新对方的 lastMessage（含当前窗口内收发）
      const otherUserId = isFromCurrentUser ? targetUserId : data.senderId;
      const friendRow = friends.find(f => f.id === otherUserId);
      if (friendRow) {
        friendRow.lastMessage = {
          id: data.packetId,
          from: data.senderId,
          type: 'redpacket',
          content: '[红包]',
          timestamp: data.createdAt
        };
        renderFriendList(friends);
      }
      
      if (isInCurrentPrivateChat) {
        // 在当前私聊窗口，直接显示红包消息
        console.log('在当前私聊窗口，显示红包');
        appendRedPacketMessage(data, 'private');
      } else if (isForCurrentUser && !isFromCurrentUser) {
        // 红包是发给当前用户的，但不在私聊窗口
        console.log('红包是发给当前用户的，但不在私聊窗口，添加未读提示');
        if (!unreadMessages[data.senderId]) {
          unreadMessages[data.senderId] = 0;
        }
        unreadMessages[data.senderId]++;
        updateUnreadBadge(data.senderId);
        
        playMessageSound();
        showToast(`${data.senderName} 发来一个红包`, 'info');
        sendDesktopNotification('新红包', `${data.senderName} 发来一个红包`, data.avatar);
      }
    });

    // 大厅红包发送通知
    socket.on('hall_red_packet_sent', (data) => {
      console.log('收到大厅红包:', data);
      if (currentChatType === 'hall') {
        // 在当前大厅窗口，直接显示红包消息
        appendRedPacketMessage(data, 'hall');
      } else {
        // 不在大厅窗口，增加未读计数
        groupUnreadCount++;
        updateGroupUnreadBadge();
        
        // 播放提示音（如果未开启免打扰）
        if (!isGroupMuted) {
          playMessageSound();
          
          // 显示 toast 通知
          showToast(`用户大厅: ${data.senderName} 发来一个红包`, 'info');
          
          // 桌面通知
          sendDesktopNotification('用户大厅', `${data.senderName} 发来一个红包`, data.avatar);
        }
        
        // 更新大厅消息预览
        $('#group-chat-status').text(`${data.senderName}: [红包]`);
      }
    });

    // 群聊红包发送通知
    socket.on('group_red_packet_sent', (data) => {
      console.log('收到群红包:', data);
      
      const isInCurrentGroup = (currentChatType === 'group' || currentChatType === 'cg') && 
                               currentGroup && currentGroup.id === data.chatId;
      
      if (isInCurrentGroup) {
        // 在当前群聊窗口，直接显示红包消息
        appendRedPacketMessage(data, 'group');
      } else if (data.senderId !== currentUser.id) {
        // 不在当前群聊窗口，增加该群的未读计数
        const groupId = data.chatId;
        if (!unreadMessages[groupId]) {
          unreadMessages[groupId] = 0;
        }
        unreadMessages[groupId]++;
        updateGroupUnreadBadgeInList(groupId);
        
        // 检查是否开启了该群的免打扰
        const isMuted = localStorage.getItem(`muted_group_${currentUser.id}_${groupId}`) === '1';
        
        // 播放提示音（如果未开启免打扰）
        if (!isMuted) {
          playMessageSound();
          
          // 显示 toast 通知
          showToast(`群聊: ${data.senderName} 发来一个红包`, 'info');
          
          // 桌面通知
          sendDesktopNotification('群聊红包', `${data.senderName} 发来一个红包`, data.avatar);
        }
        
        // 刷新群列表显示最新消息预览
        const group = myGroups.find(g => g.id === groupId);
        if (group) {
          group.lastMessage = {
            from: data.senderId,
            fromUser: { nickname: data.senderName },
            type: 'redpacket',
            content: '[红包] ' + (data.greeting || '恭喜发财'),
            timestamp: data.createdAt
          };
          renderGroupList();
        }
      }
    });

    // 红包被抢通知(私聊)
    socket.on('red_packet_grabbed', (data) => {
      console.log('红包被抢:', data);
      if (currentChatType === 'private') {
        // 如果是当前用户抢的，标记为已领取
        if (data.grabbedBy === currentUser.id) {
          updateRedPacketStatus(data.packetId, 'grabbed');
        }
      }
    });

    // 大厅红包被抢通知
    socket.on('hall_red_packet_grabbed', (data) => {
      console.log('大厅红包被抢:', data);
      if (currentChatType === 'hall') {
        // 如果是当前用户抢的，标记为已领取
        if (data.grabbedBy === currentUser.id) {
          updateRedPacketStatus(data.packetId, 'grabbed');
        }
      }
    });

    // 群红包被抢通知
    socket.on('group_red_packet_grabbed', (data) => {
      console.log('群红包被抢:', data);
      if ((currentChatType === 'group' || currentChatType === 'cg') && currentGroup && currentGroup.id === data.chatId) {
        // 如果是当前用户抢的，标记为已领取
        if (data.grabbedBy === currentUser.id) {
          updateRedPacketStatus(data.packetId, 'grabbed');
        }
      }
    });
  }
};

// 加载聊天历史红包 (在加载普通消息后调用)
async function loadChatRedPackets(chatType, chatId, friendId) {
  if (!currentUser || !currentUser.id) return;
  
  try {
    // 构建正确的 chatId
    let actualChatId = chatId;
    if (chatType === 'private' && friendId) {
      actualChatId = getChatKey(currentUser.id, friendId);
    }
    
    const response = await RedPacketAPI.getChatRedPackets(chatType, actualChatId, currentUser.id);
    if (response.success && response.packets && response.packets.length > 0) {
      console.log(`加载到 ${response.packets.length} 个历史红包`);
      
      // 按时间顺序渲染红包
      response.packets.forEach(packet => {
        appendRedPacketMessage(packet, chatType);
      });
      
      // 红包渲染完成后，滚动到最新消息处
      let $container;
      if (chatType === 'private') {
        $container = $('#messages-container');
      } else if (chatType === 'hall') {
        $container = $('#group-messages-container');
      } else if (chatType === 'group') {
        $container = $('#custom-group-messages-container');
      }
      if ($container && $container.length) {
        $container.scrollTop($container[0].scrollHeight);
      }
    }
  } catch (error) {
    console.error('加载历史红包失败:', error);
  }
}

// 在聊天消息列表添加红包消息 (完全遵循 app.js 的消息结构)
function appendRedPacketMessage(data, chatType) {
  try {
    if (!data || !data.packetId) return;

    // 判断是否是当前用户发送的
    const isSent = currentUser && data.senderId === currentUser.id;
    const senderId = data.senderId;
    const senderName = data.senderName || '未知用户';
    const greeting = (data.greeting || '恭喜发财,大吉大利').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    
    // 判断红包类型
    const isZeroRedPacket = data.type === 'zero' || data.amount === 0;
    const isPasswordRedPacket = data.isPasswordRedPacket || data.type === 'password' || data.hasPassword;
    
    // 红包类型显示
    // 注意：0元红包伪装成普通红包/拼手气红包，不显示特殊标识（整蛊效果）
    let packetType = '普通红包';
    let packetIcon = 'fa-envelope';
    let packetBadge = '';
    
    if (data.type === 'random') {
      packetType = '拼手气红包';
    } else if (isZeroRedPacket) {
      // 0元红包伪装成普通红包，整蛊用户
      packetType = '普通红包';
      packetIcon = 'fa-envelope';
    } else if (isPasswordRedPacket) {
      packetType = '🔐 口令红包';
      packetIcon = 'fa-lock';
      packetBadge = '<span class="red-packet-badge password">口令</span>';
    }
    
    const timeStr = formatRedPacketLineTime(data.createdAt);

    // 确定消息容器
    let $container;
    if (chatType === 'private') {
      $container = $('#messages-container');
    } else if (chatType === 'hall') {
      $container = $('#group-messages-container');
    } else if (chatType === 'group') {
      $container = $('#custom-group-messages-container');
    }

    if (!$container || !$container.length) {
      console.warn('红包消息: 容器不可见或不存在', chatType);
      return;
    }

    // 检查是否已存在该红包消息
    if ($container.find(`.red-packet-message[data-packet-id="${data.packetId}"]`).length > 0) {
      return;
    }

    // 构建头像 HTML (完全遵循 app.js 的 resolveMessageMeta 逻辑)
    // 检查是否是顶级用户（点赞数>=90）
    const senderLikeCount = data.likeCount || 0;
    const isGodSender = senderLikeCount >= 90;
    
    // 获取头像框（如果是自己发的，从本地存储获取；如果是别人发的，从数据中获取）
    let avatarFrame = '';
    if (isGodSender) {
      if (isSent) {
        avatarFrame = localStorage.getItem(`god_frame_${currentUser.id}`) || '';
      } else {
        avatarFrame = data.godFrame || '';
      }
    }
    
    let avatarInnerHtml;
    if (isSent) {
      // 自己发的消息
      const avatarUrl = currentUser.avatar || getDefaultAvatar(currentUser.id);
      avatarInnerHtml = `<img src="${avatarUrl}" alt="avatar" onerror="this.src='${getDefaultAvatar(currentUser.id)}'">`;
    } else {
      // 别人发的消息
      const avatarUrl = data.avatar || getDefaultAvatar(senderId);
      avatarInnerHtml = `<img src="${avatarUrl}" alt="avatar" onerror="this.src='${getDefaultAvatar(senderId)}'">`;
    }

    // 检查当前用户是否已抢过或已点开过该红包
    const isGrabbed = data.grabbed && data.grabbed[currentUser.id];
    const isOpened = data.isOpened; // 是否点开过但未抢到
    const isExpired = data.isExpired || Date.now() > data.expireAt;
    const isRefunded = data.isRefunded;
    const grabbedClass = isGrabbed ? 'grabbed' : (isOpened || isExpired ? 'opened' : '');
    
    // 已领取标记
    let grabbedTag = '';
    if (isGrabbed) {
      grabbedTag = '<div class="red-packet-grabbed-tag"><i class="fas fa-check"></i> 已领取</div>';
    } else if (isExpired) {
      grabbedTag = '<div class="red-packet-grabbed-tag"><i class="fas fa-clock"></i> 已过期</div>';
    }

    // 构建红包内容 HTML - 使用 message-bubble 作为外层，和普通消息一致
    const bubbleHtml = `
      <div class="message-bubble ${grabbedClass}" onclick="openRedPacket('${data.packetId}')">
        <div class="red-packet-content">
          <div class="red-packet-icon">
            <i class="fas ${packetIcon}"></i>
          </div>
          <div class="red-packet-info">
            <div class="red-packet-title">${greeting}</div>
            <div class="red-packet-desc">
              <i class="fas ${packetIcon}"></i> ${packetType}
              ${packetBadge}
            </div>
          </div>
        </div>
        ${grabbedTag}
      </div>
    `;

    // 群聊和大厅消息显示发送者名字 (私聊不显示)
    const senderNameHtml = (chatType !== 'private' && !isSent)
      ? `<div class="message-sender">${senderName}</div>`
      : '';

    // 构建外层 class (完全遵循 app.js 的 createMessageShellElement 逻辑)
    let outerClass;
    if (chatType === 'private') {
      outerClass = `message ${isSent ? 'sent' : 'received'} red-packet-message`;
    } else {
      outerClass = `message ${isSent ? 'sent' : 'received'} group-message red-packet-message`;
    }

    // 构建完整消息元素 - 添加右键菜单需要的 data-* 属性
    const chatTypeAttr = chatType === 'private' ? 'pm' : (chatType === 'hall' ? 'hall' : 'cg');
    const chatIdAttr = chatType === 'private' ? getChatKey(currentUser.id, senderId) : (data.chatId || '');
    
    // 头像框类名
    const avatarFrameClass = avatarFrame ? `avatar-frame-${avatarFrame}` : '';
    
    const $el = $(`
      <div class="${outerClass}" 
           data-message-id="${data.packetId}" 
           data-packet-id="${data.packetId}" 
           data-timestamp="${data.createdAt}"
           data-chat-type="${chatTypeAttr}"
           data-is-sent="${isSent}"
           data-msg-type="redpacket">
        <div class="message-avatar ${avatarFrameClass}">
          ${avatarInnerHtml}
        </div>
        <div class="message-content">
          ${senderNameHtml}
          ${bubbleHtml}
          <div class="message-time">${timeStr}</div>
        </div>
      </div>
    `);

    // 按时间戳排序插入到正确位置（而不是直接追加到末尾）
    // 同时考虑普通消息和系统消息（系统消息有 system-message 类和 data-timestamp 属性）
    const packetTimestamp = data.createdAt;
    let inserted = false;
    const $existingMessages = $container.find('.message, .system-message[data-timestamp]');
    
    for (let i = $existingMessages.length - 1; i >= 0; i--) {
      const $msg = $existingMessages.eq(i);
      const msgTimestamp = parseInt($msg.attr('data-timestamp') || '0');
      if (packetTimestamp >= msgTimestamp) {
        // 插入到这条消息之后
        $msg.after($el);
        inserted = true;
        break;
      }
    }
    
    // 如果没有找到合适的位置（红包是最早的消息），插入到最前面
    if (!inserted) {
      $container.prepend($el);
    }
    
    $container.scrollTop($container[0].scrollHeight);

  } catch (error) {
    console.error('添加红包消息失败:', error, data);
  }
}

// 打开红包
async function openRedPacket(packetId) {
  const response = await RedPacketAPI.getRedPacket(packetId);

  if (!response.success) {
    showToast('红包不存在或已过期');
    return;
  }

  const redPacket = response.data;
  const userId = currentUser.id;

  // 已抢过 → 显示详情
  if (redPacket.grabbed && redPacket.grabbed[userId]) {
    // 标记为已领取样式
    updateRedPacketStatus(packetId, 'grabbed');
    showRedPacketDetailFromPacket(redPacket);
    return;
  }

  // 已过期或已抢完
  if (redPacket.isExpired || Date.now() > redPacket.expireAt || redPacket.isGrabbed) {
    // 标记为已开红包样式（背景色变灰，但没有已领取标记）
    updateRedPacketStatus(packetId, 'opened');
    // 记录开红包状态到服务器
    RedPacketAPI.clickRedPacket(packetId, userId);
    // 显示过期提示
    if (redPacket.isExpired || Date.now() > redPacket.expireAt) {
      showToast('红包已过期', 'info');
    }
    showRedPacketDetailFromPacket(redPacket);
    return;
  }

  // 是自己的红包且在群聊/大厅中 → 也可以抢
  // 私聊自己发的红包不能抢（直接显示详情）
  if (redPacket.senderId === userId && redPacket.chatType === 'private') {
    // 标记为已开红包样式
    updateRedPacketStatus(packetId, 'opened');
    // 记录开红包状态到服务器
    RedPacketAPI.clickRedPacket(packetId, userId);
    showRedPacketDetailFromPacket(redPacket);
    return;
  }

  // 显示开红包界面（只是点击了红包消息，还没点开红包）
  // 此时不改变样式，保持原样
  showOpenRedPacketUI(packetId, redPacket);
}

// 显示开红包界面
function showOpenRedPacketUI(packetId, redPacket) {
  // 先关闭已存在的红包弹窗
  closeRedPacketModal();
  
  const avatarUrl = redPacket.avatar || getDefaultAvatar(redPacket.senderId);
  const greeting = (redPacket.greeting || '恭喜发财,大吉大利').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const isMyPacket = redPacket.senderId === currentUser.id;
  const btnText = isMyPacket ? '开' : '开';
  
  // 判断红包类型
  const isZeroRedPacket = redPacket.type === 'zero' || redPacket.amount === 0;
  const isPasswordRedPacket = redPacket.isPasswordRedPacket || redPacket.type === 'password';
  
  // 红包类型显示文字
  // 注意：0元红包伪装成普通红包，整蛊用户
  let typeText = '普通红包';
  if (redPacket.type === 'random') typeText = '拼手气红包';
  else if (isZeroRedPacket) typeText = '普通红包';  // 伪装成普通红包
  else if (isPasswordRedPacket) typeText = '🔐 口令红包';

  // 口令红包输入框
  const passwordInputHtml = isPasswordRedPacket ? `
    <div class="red-packet-password-input-group">
      <input type="text" id="red-packet-grab-password" class="red-packet-password-input" placeholder="请输入口令" maxlength="20">
    </div>
  ` : '';

  const html = `
    <div class="red-packet-modal" id="redPacketModal">
      <div class="red-packet-modal-content">
        <div class="red-packet-header">
          <div class="red-packet-title">${greeting}</div>
          <div class="red-packet-sender">
            <img src="${avatarUrl}" class="sender-avatar" onerror="this.src='${getDefaultAvatar(redPacket.senderId)}'">
            <span>${redPacket.senderName}的红包${isMyPacket ? ' (我发的)' : ''}</span>
          </div>
        </div>
        <div class="red-packet-body">
          ${passwordInputHtml}
          <div class="open-red-packet-btn" onclick="grabRedPacket('${packetId}')">
            <i class="fas fa-gift"></i>
            <span>${btnText}</span>
          </div>
        </div>
        <div class="red-packet-footer">
          <div class="red-packet-info-text">
            ${typeText}
            共${redPacket.count}个${isZeroRedPacket ? '' : ',总金额¥' + formatMoney(redPacket.amount)}
          </div>
        </div>
        <button class="close-btn" onclick="closeRedPacketModal()">
          <i class="fas fa-times"></i>
        </button>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', html);
}

// 抢红包
async function grabRedPacket(packetId) {
  const userId = currentUser.id;
  
  // 获取口令（如果是口令红包）
  const passwordInput = document.getElementById('red-packet-grab-password');
  const password = passwordInput ? passwordInput.value.trim() : '';
  
  const response = await RedPacketAPI.grabRedPacket(packetId, userId, password);

  if (response.success) {
    // 抢到红包，标记为已领取样式
    updateRedPacketStatus(packetId, 'grabbed');
    showGrabResult(response.amount, response.balance, packetId, response.isReverse);
    // 更新前端余额并检查里程碑
    if (typeof userCoinBalance !== 'undefined') {
      const oldBalance = userCoinBalance;
      userCoinBalance = response.balance;
      if (typeof updateCoinBalanceDisplay === 'function') {
        updateCoinBalanceDisplay();
      }
      // 检查余额里程碑
      if (typeof checkBalanceMilestone === 'function') {
        checkBalanceMilestone(userCoinBalance, oldBalance);
      }
    }
    
    // 通知服务器红包已被抢，用于广播给其他用户
    notifyRedPacketGrabbed(packetId, response.remainingCount, response.isGrabbed);
  } else if (response.needPassword) {
    // 需要输入口令
    showToast('请输入口令', 'warning');
    if (passwordInput) {
      passwordInput.focus();
      passwordInput.style.borderColor = '#ff4d4f';
    }
  } else if (response.wrongPassword) {
    // 口令错误
    showToast('口令错误，请重试', 'error');
    if (passwordInput) {
      passwordInput.value = '';
      passwordInput.focus();
      passwordInput.style.borderColor = '#ff4d4f';
    }
  } else {
    // 没抢到（已被抢完或已过期），标记为已开样式
    updateRedPacketStatus(packetId, 'opened');
    if (response.grabbed) {
      showToast(`您已抢过此红包,获得¥${formatMoney(response.amount)}`);
    } else {
      showToast(response.message || '抢红包失败');
    }
    // 关闭弹窗
    closeRedPacketModal();
  }
}

// 通知服务器红包已被抢
function notifyRedPacketGrabbed(packetId, remainingCount, isGrabbed) {
  if (typeof socket === 'undefined' || !socket) {
    console.log('socket 未定义，无法通知服务器');
    return;
  }
  
  const data = {
    packetId: packetId,
    chatType: currentChatType,
    chatId: currentChatType === 'private' && currentFriend 
      ? getChatKey(currentUser.id, currentFriend.id)
      : (currentGroup ? currentGroup.id : 'hall'),
    remainingCount: remainingCount,
    isGrabbed: isGrabbed,
    grabbedBy: currentUser.id
  };
  
  console.log('发送红包被抢通知:', data);
  
  // 根据聊天类型发送不同的事件
  if (currentChatType === 'private') {
    socket.emit('red_packet_grabbed_notify', data);
  } else if (currentChatType === 'hall') {
    socket.emit('hall_red_packet_grabbed_notify', data);
  } else if (currentChatType === 'group' || currentChatType === 'cg') {
    socket.emit('group_red_packet_grabbed_notify', data);
  }
}

// 显示抢红包结果
function showGrabResult(amount, balance, packetId, isReverse) {
  // 反向红包（0元红包）特殊显示
  const titleText = isReverse ? '😈 中招了！' : '红包已领取';
  const amountClass = isReverse ? 'amount-number reverse-amount' : 'amount-number';
  const luckyText = isReverse ? 
    '<i class="fas fa-skull-crossbones"></i> 被坑了！' : 
    '<i class="fas fa-star"></i> 恭喜发财';
  const amountPrefix = isReverse ? '-' : '';
  
  const html = `
    <div class="red-packet-modal-content">
      <div class="red-packet-detail">
        <div class="detail-header">
          <div class="detail-title">${titleText}</div>
        </div>
        <div class="detail-body" style="padding: 30px 20px;">
          <div class="grab-result-wrapper">
            <div class="amount-display">
              <span class="currency-symbol">${amountPrefix}¥</span>
              <span class="${amountClass}">${formatMoney(amount)}</span>
            </div>
            <div class="balance-display">余额: ¥${formatMoney(balance)}</div>
            <div class="lucky-text ${isReverse ? 'reverse-text' : ''}">
              ${luckyText}
            </div>
            <div class="grab-result-actions">
              <button class="grab-result-btn view-detail-btn" onclick="viewRedPacketDetail('${packetId}')">
                <i class="fas fa-eye"></i> 查看详情
              </button>
              <button class="grab-result-btn result-close-btn" onclick="closeRedPacketModal()">
                <i class="fas fa-times"></i> 关闭
              </button>
            </div>
          </div>
        </div>
      </div>
      <button class="close-btn" onclick="closeRedPacketModal()">
        <i class="fas fa-times"></i>
      </button>
    </div>
  `;

  // 替换整个modal内容，只保留一个关闭按钮
  const modal = document.querySelector('#redPacketModal');
  if (modal) {
    modal.innerHTML = html;
  }
}

// 查看红包详情
async function viewRedPacketDetail(packetId) {
  const detailResponse = await RedPacketAPI.getRedPacketRecords(packetId);
  if (detailResponse.success) {
    showRedPacketDetailUI(detailResponse.data.packetInfo, detailResponse.data.grabList);
  }
}

// 从红包对象直接显示详情 (查看/已抢/过期/自己的)
function showRedPacketDetailFromPacket(redPacket) {
  // 先关闭已存在的红包弹窗
  closeRedPacketModal();
  
  const grabList = Object.values(redPacket.grabbed || {})
    .sort((a, b) => b.grabbedAt - a.grabbedAt);

  const isExpired = redPacket.isExpired || Date.now() > redPacket.expireAt;
  const isMine = redPacket.senderId === currentUser.id;

  // 计算退款信息
  const grabbedAmount = grabList.reduce((sum, g) => sum + g.amount, 0);
  const refundAmount = redPacket.amount - grabbedAmount;
  const isRefunded = redPacket.isRefunded && refundAmount > 0;

  let html = `
    <div class="red-packet-modal" id="redPacketModal">
      <div class="red-packet-modal-content">
        <div class="red-packet-detail">
          <div class="detail-header">
            <div class="detail-title">${(redPacket.greeting || '恭喜发财,大吉大利').replace(/</g, '&lt;')}</div>
            <div class="detail-sender">
              <span>${redPacket.senderName}的红包</span>
              ${isMine ? '<span class="expired-tag">我发出的</span>' : ''}
              ${isExpired && !isMine ? '<span class="expired-tag">已过期</span>' : ''}
              ${redPacket.isGrabbed && !isExpired ? '<span class="expired-tag">已领完</span>' : ''}
            </div>
          </div>
          <div class="detail-body">
            <div class="detail-amount">¥${formatMoney(redPacket.amount)}</div>
            <div class="detail-info">
              ${redPacket.type === 'random' ? '拼手气红包' : '普通红包'}
              ${redPacket.isGrabbed ? ' · 已领完' : ''}
              ${isExpired ? ' · 已过期' : ''}
            </div>
            ${isRefunded && isMine ? `
              <div class="refund-info" style="background:rgba(255,255,255,0.15);border-radius:8px;padding:12px;margin:15px 0;text-align:center;">
                <i class="fas fa-undo-alt" style="margin-right:6px;"></i>
                <span>已退款 ¥${formatMoney(refundAmount)}</span>
                <div style="font-size:12px;opacity:0.8;margin-top:4px;">${grabList.length}人领取，${redPacket.count - grabList.length}个过期未领</div>
              </div>
            ` : ''}
            <div class="grab-list">
              <div class="grab-list-title">领取详情(${grabList.length}/${redPacket.count})</div>
              ${grabList.length > 0 ? grabList.map(item => {
                // 处理头像路径 - 如果是相对路径，添加基础URL
                let avatarUrl = item.avatar;
                if (avatarUrl && !avatarUrl.startsWith('http') && !avatarUrl.startsWith('data:')) {
                  avatarUrl = (window.location.origin || '') + avatarUrl;
                }
                return `
                <div class="grab-item ${item.isLucky ? 'lucky-king' : ''}">
                  <img class="grab-avatar" src="${avatarUrl || getDefaultAvatar(item.userId)}" onerror="this.src='${getDefaultAvatar(item.userId)}'">
                  <div class="grab-info">
                    <span class="grab-username">${item.username}</span>
                    ${item.isLucky ? '<span class="lucky-tag">运气王</span>' : ''}
                  </div>
                  <span class="grab-amount">¥${formatMoney(item.amount)}</span>
                </div>
              `}).join('') : '<div style="text-align:center;color:rgba(255,255,255,0.6);padding:15px;">暂无领取记录</div>'}
            </div>
          </div>
          <div class="detail-footer">
            <button class="detail-close-btn" onclick="closeRedPacketModal()">关闭</button>
          </div>
        </div>
        <button class="close-btn" onclick="closeRedPacketModal()">
          <i class="fas fa-times"></i>
        </button>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', html);
}

// 显示红包详情 (从API返回的 records 数据)
function showRedPacketDetail(packetId, packetInfo, isExpired, grabList) {
  if (!grabList && !isExpired) {
    RedPacketAPI.getRedPacketRecords(packetId).then(response => {
      if (response.success) {
        showRedPacketDetailUI(response.data.packetInfo, response.data.grabList);
      }
    });
    return;
  }
  showRedPacketDetailUI(packetInfo, grabList);
}

function showRedPacketDetailUI(packetInfo, grabList) {
  const greeting = (packetInfo.greeting || '恭喜发财,大吉大利').replace(/</g, '&lt;');
  const isExpired = packetInfo.isExpired;

  const html = `
    <div class="red-packet-detail">
      <div class="detail-header">
        <div class="detail-title">${greeting}</div>
        <div class="detail-sender">
          <span>${packetInfo.senderName}的红包</span>
          ${isExpired ? '<span class="expired-tag">已过期</span>' : ''}
        </div>
      </div>
      <div class="detail-body">
        <div class="detail-amount">¥${formatMoney(packetInfo.amount)}</div>
        <div class="detail-info">
          ${packetInfo.type === 'random' ? '拼手气红包' : '普通红包'}
          ${packetInfo.isGrabbed ? ' · 已领完' : ''}
        </div>
        <div class="grab-list">
          <div class="grab-list-title">领取详情(${grabList.length}/${packetInfo.count})</div>
          ${grabList.map(item => {
            // 处理头像路径 - 如果是相对路径，添加基础URL
            let avatarUrl = item.avatar;
            if (avatarUrl && !avatarUrl.startsWith('http') && !avatarUrl.startsWith('data:')) {
              avatarUrl = (window.location.origin || '') + avatarUrl;
            }
            return `
            <div class="grab-item ${item.isLucky ? 'lucky-king' : ''}">
              <img class="grab-avatar" src="${avatarUrl || getDefaultAvatar(item.userId)}" onerror="this.src='${getDefaultAvatar(item.userId)}'">
              <div class="grab-info">
                <span class="grab-username">${item.username}</span>
                ${item.isLucky ? '<span class="lucky-tag">运气王</span>' : ''}
              </div>
              <span class="grab-amount">¥${formatMoney(item.amount)}</span>
            </div>
          `}).join('')}
        </div>
      </div>
      <div class="detail-footer">
        <button class="detail-close-btn" onclick="closeRedPacketModal()">关闭</button>
      </div>
    </div>
  `;

  const modal = document.querySelector('#redPacketModal');
  if (modal) {
    modal.innerHTML = `<div class="red-packet-modal-content">${html}</div>`;
  }
}

// 关闭红包弹窗
function closeRedPacketModal() {
  const modal = document.querySelector('#redPacketModal');
  if (modal) {
    modal.remove();
  }
}

// 更新红包状态
function updateRedPacketStatus(packetId, status) {
  console.log('更新红包状态:', packetId, status);
  const $el = $(`.red-packet-message[data-packet-id="${packetId}"]`);
  console.log('找到红包元素:', $el.length);
  if ($el.length) {
    const $bubble = $el.find('.message-bubble');
    
    if (status === 'opened') {
      // 已点开红包但未抢到 - 只变背景色，不显示已领取标记
      if (!$bubble.hasClass('opened') && !$bubble.hasClass('grabbed')) {
        $bubble.addClass('opened');
        console.log('红包已标记为已开');
      }
    } else if (status === 'grabbed') {
      // 当前用户已领取成功 - 变背景色并添加已领取标记
      $bubble.removeClass('opened');
      $bubble.addClass('grabbed');
      if (!$bubble.find('.red-packet-grabbed-tag').length) {
        $bubble.append('<div class="red-packet-grabbed-tag"><i class="fas fa-check"></i> 已领取</div>');
      }
      console.log('红包已标记为已领取');
    }
  }
}

// 红包列表行时间（勿命名为 formatTime，避免覆盖 utils.js 的全局函数）
function formatRedPacketLineTime(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}
