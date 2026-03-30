function registerVoteRoutes(app, deps) {
  const {
    io,
    onlineUsers,
    readData,
    writeData,
    USERS_FILE,
    VOTES_FILE,
    GROUP_MESSAGES_FILE,
    CUSTOM_GROUPS_FILE
  } = deps;

  app.post('/api/votes/create', (req, res) => {
    const { userId, chatType, chatId, question, options, multiSelect, deadline, anonymous } = req.body;
    if (!userId || !chatType || !question || !options || options.length < 2) {
      return res.json({ success: false, message: '参数不完整' });
    }
    const users = readData(USERS_FILE);
    const creator = Object.values(users).find((u) => u.id === userId);
    if (!creator) return res.json({ success: false, message: '用户不存在' });

    const voteId = 'v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const vote = {
      id: voteId,
      chatType,
      chatId: chatId || null,
      question,
      options: options.map((text, idx) => ({ id: idx, text, voters: [] })),
      multiSelect: !!multiSelect,
      deadline: deadline || null,
      anonymous: !!anonymous,
      creatorId: userId,
      creatorName: creator.nickname || creator.username,
      creatorAvatar: creator.avatar || '',
      createdAt: Date.now(),
      ended: false
    };

    const votes = readData(VOTES_FILE);
    if (!votes.list) votes.list = [];
    votes.list.push(vote);
    writeData(VOTES_FILE, votes);

    const message = {
      id: 'msg_vote_' + voteId,
      type: 'vote',
      voteId,
      from: userId,
      fromUser: {
        id: userId,
        nickname: creator.nickname,
        username: creator.username,
        avatar: creator.avatar
      },
      content: `[投票] ${question}`,
      timestamp: Date.now()
    };

    if (chatType === 'hall') {
      const gm = readData(GROUP_MESSAGES_FILE);
      if (!gm.messages) gm.messages = [];
      gm.messages.push(message);
      if (gm.messages.length > 500) gm.messages = gm.messages.slice(-500);
      writeData(GROUP_MESSAGES_FILE, gm);
      io.emit('group_message', message);
    } else if (chatType === 'cg') {
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === chatId);
      if (!group) return res.json({ success: false, message: '群不存在' });
      if (!group.messages) group.messages = [];
      group.messages.push(message);
      writeData(CUSTOM_GROUPS_FILE, groups);
      group.members.forEach((memberId) => {
        const sid = onlineUsers.get(memberId);
        if (sid) io.to(sid).emit('custom_group_message', { ...message, groupId: chatId });
      });
    }

    res.json({ success: true, voteId, message });
  });

  app.get('/api/votes/:voteId', (req, res) => {
    const { voteId } = req.params;
    const votes = readData(VOTES_FILE);
    const vote = (votes.list || []).find((v) => v.id === voteId);
    if (!vote) return res.json({ success: false, message: '投票不存在' });
    res.json({ success: true, vote });
  });

  app.post('/api/votes/:voteId/vote', (req, res) => {
    const { voteId } = req.params;
    const { userId, optionIds } = req.body;
    if (!userId || !optionIds || !optionIds.length) return res.json({ success: false, message: '参数不完整' });

    const votes = readData(VOTES_FILE);
    const vote = (votes.list || []).find((v) => v.id === voteId);
    if (!vote) return res.json({ success: false, message: '投票不存在' });
    if (vote.ended) return res.json({ success: false, message: '投票已结束' });
    if (vote.deadline && Date.now() > vote.deadline) {
      vote.ended = true;
      writeData(VOTES_FILE, votes);
      return res.json({ success: false, message: '投票已截止' });
    }

    const hasVoted = vote.options.some((opt) => opt.voters.includes(userId));
    if (hasVoted) return res.json({ success: false, message: '您已经投过票了' });

    const ids = vote.multiSelect ? optionIds : [optionIds[0]];
    ids.forEach((optId) => {
      const opt = vote.options.find((o) => o.id === optId);
      if (opt && !opt.voters.includes(userId)) opt.voters.push(userId);
    });

    writeData(VOTES_FILE, votes);

    const updateEvent = { voteId, vote };
    if (vote.chatType === 'hall') {
      io.emit('vote_updated', updateEvent);
    } else if (vote.chatType === 'cg') {
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === vote.chatId);
      if (group) {
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) io.to(sid).emit('vote_updated', updateEvent);
        });
      }
    }

    res.json({ success: true, vote });
  });

  app.post('/api/votes/:voteId/end', (req, res) => {
    const { voteId } = req.params;
    const { userId } = req.body;
    const votes = readData(VOTES_FILE);
    const vote = (votes.list || []).find((v) => v.id === voteId);
    if (!vote) return res.json({ success: false, message: '投票不存在' });
    if (vote.creatorId !== userId) return res.json({ success: false, message: '仅创建者可结束投票' });
    vote.ended = true;
    writeData(VOTES_FILE, votes);

    const updateEvent = { voteId, vote };
    if (vote.chatType === 'hall') {
      io.emit('vote_updated', updateEvent);
    } else if (vote.chatType === 'cg') {
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === vote.chatId);
      if (group) {
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) io.to(sid).emit('vote_updated', updateEvent);
        });
      }
    }

    res.json({ success: true, vote });
  });

  // 修改投票 - 清除用户的投票记录
  app.post('/api/votes/:voteId/change', (req, res) => {
    const { voteId } = req.params;
    const { userId } = req.body;
    if (!userId) return res.json({ success: false, message: '参数不完整' });

    const votes = readData(VOTES_FILE);
    const vote = (votes.list || []).find((v) => v.id === voteId);
    if (!vote) return res.json({ success: false, message: '投票不存在' });
    if (vote.ended) return res.json({ success: false, message: '投票已结束' });
    if (vote.deadline && Date.now() > vote.deadline) {
      vote.ended = true;
      writeData(VOTES_FILE, votes);
      return res.json({ success: false, message: '投票已截止' });
    }

    // 清除该用户在所有选项中的投票
    let hasChanged = false;
    vote.options.forEach(opt => {
      const idx = opt.voters.indexOf(userId);
      if (idx > -1) {
        opt.voters.splice(idx, 1);
        hasChanged = true;
      }
    });

    if (!hasChanged) {
      return res.json({ success: false, message: '您还没有投过票' });
    }

    writeData(VOTES_FILE, votes);

    const updateEvent = { voteId, vote };
    if (vote.chatType === 'hall') {
      io.emit('vote_updated', updateEvent);
    } else if (vote.chatType === 'cg') {
      const groups = readData(CUSTOM_GROUPS_FILE);
      const group = (groups.list || []).find((g) => g.id === vote.chatId);
      if (group) {
        group.members.forEach((memberId) => {
          const sid = onlineUsers.get(memberId);
          if (sid) io.to(sid).emit('vote_updated', updateEvent);
        });
      }
    }

    res.json({ success: true, vote });
  });
}

module.exports = { registerVoteRoutes };
