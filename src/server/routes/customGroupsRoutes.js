const { v4: uuidv4 } = require('uuid');

function registerCustomGroupsRoutes(app, deps) {
  const { io, onlineUsers, readData, writeData, USERS_FILE, CUSTOM_GROUPS_FILE, getUserEquippedFrame, getUserEquippedTheme } = deps;

  app.post('/api/groups/create', (req, res) => {
    const { userId, name, memberIds } = req.body;
    if (!userId || !name || !memberIds || memberIds.length < 1) {
      return res.json({ success: false, message: '参数错误，至少需要选择1名成员' });
    }
    const users = readData(USERS_FILE);
    const creator = Object.values(users).find((u) => u.id === userId);
    if (!creator) return res.json({ success: false, message: '用户不存在' });

    const groups = readData(CUSTOM_GROUPS_FILE);
    if (!groups.list) groups.list = [];

    const members = [userId, ...memberIds.filter((id) => id !== userId)];
    const group = {
      id: uuidv4(),
      name: name.trim(),
      avatar: null,
      ownerId: userId,
      admins: [userId],
      members,
      messages: [],
      announcement: '',
      createdAt: Date.now()
    };
    groups.list.push(group);
    writeData(CUSTOM_GROUPS_FILE, groups);

    members.forEach((memberId) => {
      const sid = onlineUsers.get(memberId);
      if (sid) io.to(sid).emit('joined_group', { group: { ...group, messages: undefined } });
    });

    res.json({ success: true, group: { ...group, messages: undefined } });
  });

  app.get('/api/groups/info/:groupId', (req, res) => {
    const { groupId } = req.params;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const users = readData(USERS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    const memberDetails = group.members
      .map((id) => {
        const u = Object.values(users).find((x) => x.id === id);
        return u
          ? {
              id: u.id,
              username: u.username,
              nickname: u.nickname,
              avatar: u.avatar,
              online: u.isBot ? true : onlineUsers.has(id),
              likeCount: (u.likes || []).length,
              // 优先从商城系统获取头像框
              godFrame: getUserEquippedFrame ? getUserEquippedFrame(u.id) : ((u.godSettings && u.godSettings.frame) || ''),
              // 优先从商城系统获取主题
              godTheme: getUserEquippedTheme ? getUserEquippedTheme(u.id) : ((u.godSettings && u.godSettings.bg) || '')
            }
          : null;
      })
      .filter(Boolean);
    res.json({ success: true, group: { ...group, messages: undefined, memberDetails } });
  });

  app.get('/api/groups/:userId', (req, res) => {
    const { userId } = req.params;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    const cgClearBefore = (user && user.clearBefore && user.clearBefore.cg) || {};
    const myGroups = (groups.list || [])
      .filter((g) => g.members.includes(userId))
      .map((g) => {
        const clearBefore = cgClearBefore[g.id] || 0;
        const visibleMsgs = (g.messages || []).filter((m) => m.timestamp > clearBefore);
        const lastMessage = visibleMsgs.length > 0 ? visibleMsgs[visibleMsgs.length - 1] : null;
        return { ...g, messages: undefined, lastMessage };
      });
    res.json({ success: true, groups: myGroups });
  });

  app.post('/api/groups/invite', (req, res) => {
    const { userId, groupId, inviteIds } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.members.includes(userId)) return res.json({ success: false, message: '无权邀请' });

    const users = readData(USERS_FILE);
    const inviter = Object.values(users).find((u) => u.id === userId);
    const inviterName = inviter ? inviter.nickname || inviter.username : '成员';

    const newMembers = inviteIds.filter((id) => !group.members.includes(id));
    if (newMembers.length === 0) return res.json({ success: false, message: '所选成员已在群内' });
    group.members.push(...newMembers);

    const newNicknames = newMembers
      .map((id) => {
        const u = Object.values(users).find((x) => x.id === id);
        return u ? u.nickname || u.username : '新成员';
      })
      .join('、');
    const sysMsg = {
      id: uuidv4(),
      groupId,
      from: 'system',
      type: 'system',
      content: `${inviterName} 邀请 ${newNicknames} 加入了群聊`,
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);

    writeData(CUSTOM_GROUPS_FILE, groups);

    group.members.forEach((memberId) => {
      const sid = onlineUsers.get(memberId);
      if (sid) io.to(sid).emit('custom_group_message', sysMsg);
    });

    newMembers.forEach((memberId) => {
      const sid = onlineUsers.get(memberId);
      if (sid) io.to(sid).emit('joined_group', { group: { ...group, messages: undefined }, inviterName });
    });

    group.members.forEach((memberId) => {
      const sid = onlineUsers.get(memberId);
      if (sid) io.to(sid).emit('group_members_updated', { groupId, members: group.members });
    });

    res.json({ success: true, message: '邀请成功' });
  });

  app.post('/api/groups/leave', (req, res) => {
    const { userId, groupId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.members.includes(userId)) return res.json({ success: false, message: '不在群内' });
    if (group.ownerId === userId) {
      groups.list = groups.list.filter((g) => g.id !== groupId);
      writeData(CUSTOM_GROUPS_FILE, groups);
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) io.to(sid).emit('group_dissolved', { groupId });
      });
      return res.json({ success: true, message: '群已解散' });
    }
    group.members = group.members.filter((id) => id !== userId);
    writeData(CUSTOM_GROUPS_FILE, groups);
    group.members.forEach((memberId) => {
      const sid = onlineUsers.get(memberId);
      if (sid) io.to(sid).emit('group_members_updated', { groupId, members: group.members });
    });
    res.json({ success: true, message: '已退出群聊' });
  });

  app.post('/api/groups/rename', (req, res) => {
    const { userId, groupId, name } = req.body;
    if (!name || !name.trim()) return res.json({ success: false, message: '群名不能为空' });
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.admins.includes(userId)) return res.json({ success: false, message: '无权修改' });
    group.name = name.trim();
    writeData(CUSTOM_GROUPS_FILE, groups);
    group.members.forEach((memberId) => {
      const sid = onlineUsers.get(memberId);
      if (sid) io.to(sid).emit('group_renamed', { groupId, name: group.name });
    });
    res.json({ success: true, message: '群名已更新' });
  });

  app.post('/api/groups/set-admin', (req, res) => {
    const { userId, groupId, memberId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (group.ownerId !== userId) return res.json({ success: false, message: '只有群主可以设置管理员' });
    if (!group.members.includes(memberId)) return res.json({ success: false, message: '该用户不在群内' });
    if (!group.admins) group.admins = [group.ownerId];
    if (group.admins.includes(memberId)) return res.json({ success: false, message: '该用户已是管理员' });

    const users = readData(USERS_FILE);
    const memberUser = Object.values(users).find((u) => u.id === memberId);
    const memberName = memberUser ? memberUser.nickname || memberUser.username : '成员';

    group.admins.push(memberId);

    const sysMsg = {
      id: uuidv4(),
      groupId,
      type: 'system',
      content: `"${memberName}" 已被设为管理员`,
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);

    writeData(CUSTOM_GROUPS_FILE, groups);

    const sid = onlineUsers.get(memberId);
    if (sid) io.to(sid).emit('group_admin_added', { groupId, groupName: group.name });

    group.members.forEach((mid) => {
      const msid = onlineUsers.get(mid);
      if (msid) io.to(msid).emit('custom_group_message', sysMsg);
    });

    res.json({ success: true, message: '已设为管理员' });
  });

  app.post('/api/groups/remove-admin', (req, res) => {
    const { userId, groupId, memberId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (group.ownerId !== userId) return res.json({ success: false, message: '只有群主可以取消管理员' });
    if (!group.admins || !group.admins.includes(memberId))
      return res.json({ success: false, message: '该用户不是管理员' });

    const users = readData(USERS_FILE);
    const memberUser = Object.values(users).find((u) => u.id === memberId);
    const memberName = memberUser ? memberUser.nickname || memberUser.username : '成员';

    group.admins = group.admins.filter((id) => id !== memberId);

    const sysMsg = {
      id: uuidv4(),
      groupId,
      type: 'system',
      content: `"${memberName}" 已被取消管理员身份`,
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);

    writeData(CUSTOM_GROUPS_FILE, groups);

    const sid = onlineUsers.get(memberId);
    if (sid) io.to(sid).emit('group_admin_removed', { groupId, groupName: group.name });

    group.members.forEach((mid) => {
      const msid = onlineUsers.get(mid);
      if (msid) io.to(msid).emit('custom_group_message', sysMsg);
    });

    res.json({ success: true, message: '已取消管理员' });
  });

  app.post('/api/groups/mute', (req, res) => {
    const { userId, groupId, memberId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.admins || !group.admins.includes(userId)) return res.json({ success: false, message: '无权操作' });
    if (!group.members.includes(memberId)) return res.json({ success: false, message: '该用户不在群内' });
    if (group.admins.includes(memberId)) return res.json({ success: false, message: '不能禁言管理员' });

    const users = readData(USERS_FILE);
    const memberUser = Object.values(users).find((u) => u.id === memberId);
    const memberName = memberUser ? memberUser.nickname || memberUser.username : '成员';

    if (!group.mutedMembers) group.mutedMembers = [];
    if (group.mutedMembers.includes(memberId)) return res.json({ success: false, message: '该用户已被禁言' });
    group.mutedMembers.push(memberId);

    const sysMsg = {
      id: uuidv4(),
      groupId,
      type: 'system',
      content: `"${memberName}" 已被禁言`,
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);

    writeData(CUSTOM_GROUPS_FILE, groups);

    const sid = onlineUsers.get(memberId);
    if (sid) io.to(sid).emit('group_muted', { groupId, groupName: group.name });

    group.members.forEach((mid) => {
      const msid = onlineUsers.get(mid);
      if (msid) io.to(msid).emit('custom_group_message', sysMsg);
    });

    res.json({ success: true, message: '已禁言该成员' });
  });

  app.post('/api/groups/unmute', (req, res) => {
    const { userId, groupId, memberId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.admins || !group.admins.includes(userId)) return res.json({ success: false, message: '无权操作' });
    if (!group.mutedMembers || !group.mutedMembers.includes(memberId))
      return res.json({ success: false, message: '该用户未被禁言' });

    const users = readData(USERS_FILE);
    const memberUser = Object.values(users).find((u) => u.id === memberId);
    const memberName = memberUser ? memberUser.nickname || memberUser.username : '成员';

    group.mutedMembers = group.mutedMembers.filter((id) => id !== memberId);

    const sysMsg = {
      id: uuidv4(),
      groupId,
      type: 'system',
      content: `"${memberName}" 已被解除禁言`,
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);

    writeData(CUSTOM_GROUPS_FILE, groups);

    const sid = onlineUsers.get(memberId);
    if (sid) io.to(sid).emit('group_unmuted', { groupId, groupName: group.name });

    group.members.forEach((mid) => {
      const msid = onlineUsers.get(mid);
      if (msid) io.to(msid).emit('custom_group_message', sysMsg);
    });

    res.json({ success: true, message: '已解除禁言' });
  });

  app.post('/api/groups/remove-member', (req, res) => {
    const { userId, groupId, memberId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.admins || !group.admins.includes(userId)) return res.json({ success: false, message: '无权操作' });
    if (!group.members.includes(memberId)) return res.json({ success: false, message: '该用户不在群内' });
    if (group.admins.includes(memberId)) return res.json({ success: false, message: '不能移除管理员' });

    const users = readData(USERS_FILE);
    const memberUser = Object.values(users).find((u) => u.id === memberId);
    const memberName = memberUser ? memberUser.nickname || memberUser.username : '成员';

    group.members = group.members.filter((id) => id !== memberId);
    if (group.mutedMembers) group.mutedMembers = group.mutedMembers.filter((id) => id !== memberId);

    const sysMsg = {
      id: uuidv4(),
      groupId,
      type: 'system',
      content: `"${memberName}" 已被移出群聊`,
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);

    writeData(CUSTOM_GROUPS_FILE, groups);

    const sid = onlineUsers.get(memberId);
    if (sid) io.to(sid).emit('removed_from_group', { groupId, groupName: group.name });

    group.members.forEach((mid) => {
      const msid = onlineUsers.get(mid);
      if (msid) io.to(msid).emit('custom_group_message', sysMsg);
    });

    res.json({ success: true, message: '已移除该成员' });
  });

  app.post('/api/groups/generate-invite', (req, res) => {
    const { userId, groupId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);

    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.admins || !group.admins.includes(userId)) {
      return res.json({ success: false, message: '无权操作' });
    }

    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let inviteCode = '';
    for (let i = 0; i < 6; i++) {
      inviteCode += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    group.inviteCode = inviteCode;
    writeData(CUSTOM_GROUPS_FILE, groups);

    res.json({ success: true, inviteCode });
  });

  app.get('/api/groups/invite/:code', (req, res) => {
    const { code } = req.params;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const users = readData(USERS_FILE);

    const group = (groups.list || []).find((g) => g.inviteCode === code.toUpperCase());
    if (!group) {
      return res.json({ success: false, message: '邀请链接无效或已过期' });
    }

    const owner = Object.values(users).find((u) => u.id === group.ownerId);
    const ownerName = owner ? owner.nickname || owner.username : '未知';

    res.json({
      success: true,
      group: {
        id: group.id,
        name: group.name,
        avatar: group.avatar,
        memberCount: group.members.length,
        ownerName
      }
    });
  });

  app.post('/api/groups/join-by-invite', (req, res) => {
    const { userId, code } = req.body;

    if (!userId || !code) {
      return res.json({ success: false, message: '参数错误' });
    }

    const groups = readData(CUSTOM_GROUPS_FILE);
    const users = readData(USERS_FILE);

    const group = (groups.list || []).find((g) => g.inviteCode === code.toUpperCase());
    if (!group) {
      return res.json({ success: false, message: '邀请链接无效或已过期' });
    }

    if (group.members.includes(userId)) {
      return res.json({
        success: false,
        message: '你已经是群成员了',
        alreadyMember: true,
        groupId: group.id
      });
    }

    const user = Object.values(users).find((u) => u.id === userId);
    if (!user) {
      return res.json({ success: false, message: '用户不存在' });
    }

    const userName = user.nickname || user.username;

    group.members.push(userId);

    const sysMsg = {
      id: uuidv4(),
      type: 'system',
      content: `"${userName}" 通过邀请链接加入群聊`,
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);

    writeData(CUSTOM_GROUPS_FILE, groups);

    const sid = onlineUsers.get(userId);
    if (sid) io.to(sid).emit('joined_group', { group: { ...group, messages: undefined } });

    group.members.forEach((memberId) => {
      const msid = onlineUsers.get(memberId);
      if (msid) io.to(msid).emit('custom_group_message', { ...sysMsg, groupId: group.id });
    });

    res.json({
      success: true,
      message: '加入成功',
      group: { ...group, messages: undefined }
    });
  });

  // 更新群公告
  app.post('/api/groups/announcement', (req, res) => {
    const { userId, groupId, announcement, atAll } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const users = readData(USERS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    
    // 检查权限（群主或管理员）
    const isOwner = group.ownerId === userId;
    const isAdmin = group.admins && group.admins.includes(userId);
    if (!isOwner && !isAdmin) {
      return res.json({ success: false, message: '只有群主或管理员可以发布公告' });
    }
    
    const publisher = Object.values(users).find((u) => u.id === userId);
    const publisherName = publisher ? publisher.nickname || publisher.username : '管理员';
    
    // 保存到历史记录
    if (!group.announcementHistory) group.announcementHistory = [];
    if (group.announcement) {
      // 将当前公告移到历史
      group.announcementHistory.unshift({
        id: uuidv4(),
        content: group.announcement,
        time: group.announcementTime,
        publisher: group.announcementPublisher,
        publisherName: group.announcementPublisherName
      });
      // 只保留最近20条历史
      if (group.announcementHistory.length > 20) {
        group.announcementHistory = group.announcementHistory.slice(0, 20);
      }
    }
    
    group.announcement = announcement || '';
    group.announcementTime = announcement ? Date.now() : null;
    group.announcementPublisher = announcement ? userId : null;
    group.announcementPublisherName = announcement ? publisherName : null;
    group.announcementId = announcement ? uuidv4() : null;
    
    // 新公告的已读列表，自动包含发布者（发布者肯定已读）
    if (announcement) {
      group.announcementReadBy = [{
        userId,
        nickname: publisherName,
        readTime: Date.now()
      }];
    } else {
      group.announcementReadBy = [];
    }
    
    // 发送系统消息通知所有人
    let sysContent = announcement ? `【新公告】${publisherName} 发布了群公告` : '群公告已清除';
    if (atAll && announcement) {
      sysContent = `【@所有人】${publisherName} 发布了新公告`;
    }
    
    const sysMsg = {
      id: uuidv4(),
      groupId,
      type: 'system',
      content: sysContent,
      timestamp: Date.now(),
      isAnnouncement: !!announcement,
      announcementPreview: announcement ? announcement.substring(0, 50) : null
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);
    
    writeData(CUSTOM_GROUPS_FILE, groups);
    
    // 广播给所有成员
    group.members.forEach((memberId) => {
      const msid = onlineUsers.get(memberId);
      if (msid) {
        io.to(msid).emit('custom_group_message', sysMsg);
        io.to(msid).emit('group_announcement_updated', { 
          groupId, 
          announcement: group.announcement,
          announcementTime: group.announcementTime,
          announcementPublisher: publisherName,
          announcementId: group.announcementId,
          atAll: atAll && !!announcement,
          readBy: group.announcementReadBy || []
        });
      }
    });
    
    res.json({ 
      success: true, 
      announcement: group.announcement,
      announcementId: group.announcementId,
      announcementTime: group.announcementTime
    });
  });

  // 获取群公告
  app.get('/api/groups/announcement/:groupId', (req, res) => {
    const { groupId } = req.params;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    
    res.json({
      success: true,
      announcement: group.announcement || '',
      announcementTime: group.announcementTime || null,
      announcementPublisher: group.announcementPublisherName || null,
      announcementPublisherId: group.announcementPublisher || null,
      announcementId: group.announcementId || null,
      readBy: group.announcementReadBy || []
    });
  });

  // 确认已读公告
  app.post('/api/groups/announcement/read', (req, res) => {
    const { userId, groupId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    if (!group.members.includes(userId)) {
      return res.json({ success: false, message: '不是群成员' });
    }
    
    if (!group.announcement) {
      return res.json({ success: false, message: '暂无公告' });
    }
    
    if (!group.announcementReadBy) group.announcementReadBy = [];
    
    // 检查是否已读
    const alreadyRead = group.announcementReadBy.find(r => r.userId === userId);
    if (alreadyRead) {
      return res.json({ success: true, message: '已确认过', alreadyRead: true });
    }
    
    const users = readData(USERS_FILE);
    const user = Object.values(users).find((u) => u.id === userId);
    
    group.announcementReadBy.push({
      userId,
      nickname: user ? user.nickname || user.username : '未知用户',
      readTime: Date.now()
    });
    
    writeData(CUSTOM_GROUPS_FILE, groups);
    
    // 通知管理员有新确认
    const admins = group.admins || [group.ownerId];
    admins.forEach((adminId) => {
      const sid = onlineUsers.get(adminId);
      if (sid) {
        io.to(sid).emit('announcement_read_update', {
          groupId,
          readCount: group.announcementReadBy.length,
          totalMembers: group.members.length,
          readBy: group.announcementReadBy
        });
      }
    });
    
    res.json({ success: true, readCount: group.announcementReadBy.length });
  });

  // 获取公告历史记录
  app.get('/api/groups/announcement/history/:groupId', (req, res) => {
    const { groupId } = req.params;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    
    res.json({
      success: true,
      history: group.announcementHistory || [],
      current: group.announcement ? {
        content: group.announcement,
        time: group.announcementTime,
        publisher: group.announcementPublisherName,
        id: group.announcementId
      } : null
    });
  });

  // 撤回公告
  app.post('/api/groups/announcement/recall', (req, res) => {
    const { userId, groupId } = req.body;
    const groups = readData(CUSTOM_GROUPS_FILE);
    const group = (groups.list || []).find((g) => g.id === groupId);
    if (!group) return res.json({ success: false, message: '群不存在' });
    
    // 只有发布者或群主可以撤回
    const isOwner = group.ownerId === userId;
    const isPublisher = group.announcementPublisher === userId;
    if (!isOwner && !isPublisher) {
      return res.json({ success: false, message: '无权撤回' });
    }
    
    // 检查是否在发布5分钟内
    if (group.announcementTime && Date.now() - group.announcementTime > 5 * 60 * 1000) {
      return res.json({ success: false, message: '公告发布超过5分钟，无法撤回' });
    }
    
    // 保存到历史
    if (!group.announcementHistory) group.announcementHistory = [];
    if (group.announcement) {
      group.announcementHistory.unshift({
        id: group.announcementId,
        content: group.announcement,
        time: group.announcementTime,
        publisher: group.announcementPublisher,
        publisherName: group.announcementPublisherName,
        recalled: true,
        recallTime: Date.now()
      });
    }
    
    group.announcement = '';
    group.announcementId = null;
    group.announcementReadBy = [];
    
    const sysMsg = {
      id: uuidv4(),
      groupId,
      type: 'system',
      content: '群公告已被撤回',
      timestamp: Date.now()
    };
    if (!group.messages) group.messages = [];
    group.messages.push(sysMsg);
    
    writeData(CUSTOM_GROUPS_FILE, groups);
    
    // 广播
    group.members.forEach((memberId) => {
      const msid = onlineUsers.get(memberId);
      if (msid) {
        io.to(msid).emit('custom_group_message', sysMsg);
        io.to(msid).emit('group_announcement_updated', { 
          groupId, 
          announcement: '',
          recalled: true
        });
      }
    });
    
    res.json({ success: true, message: '公告已撤回' });
  });
}

module.exports = { registerCustomGroupsRoutes };
