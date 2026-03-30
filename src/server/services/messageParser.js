/**
 * 智能消息解析器 - 处理 @多机器人/用户的复杂场景
 * 
 * 支持场景：
 * 1. @ChatGLM @DeepSeek 你好 → 两个机器人都收到"你好"
 * 2. @ChatGLM 计算1+1 @DeepSeek 写代码 → 分别收到不同问题
 * 3. @张三 你在吗 @ChatGLM 帮我查资料 → ChatGLM只收到"帮我查资料"
 * 4. @ChatGLM 翻译 @DeepSeek 总结 这段文字 → 分别收到"翻译 这段文字"和"总结 这段文字"
 */

// 所有机器人的配置
const BOT_CONFIGS = [
  {
    id: 'zhipu_ai_bot',
    names: ['ChatGLM', 'chatglm', 'CHATGLM', '智谱', 'GLM', 'glm', '🤖 ChatGLM'],
    priority: 1
  },
  {
    id: 'spark_ai_bot',
    names: ['讯飞星火', '星火', 'Spark', 'spark', 'SPARK', '讯飞', '科大讯飞', '🤖 讯飞星火'],
    priority: 2
  },
  {
    id: 'quen_ai_bot',
    names: ['Quen', 'quen', 'QUEN', '🤖 Quen'],
    priority: 3
  },
  {
    id: 'minimax_ai_bot',
    names: ['MiniMax', 'minimax', 'MINIMAX', '🤖 MiniMax'],
    priority: 4
  },
  {
    id: 'image_ai_bot',
    names: ['AI画图', '画图', '画画', '画', 'AI画', 'draw', '🎨 AI画图', '🎨'],
    priority: 5
  }
];

/**
 * 解析消息中的@提及
 * @param {string} content - 原始消息内容
 * @param {Array} users - 所有用户列表（用于匹配@用户）
 * @returns {Object} 解析结果 { mentions: Array, isMixed: boolean }
 */
function parseMentions(content, users = []) {
  if (!content || !content.includes('@')) {
    return { mentions: [], isMixed: false };
  }

  const mentions = [];
  
  // 构建用户名映射
  const userMap = new Map();
  users.forEach(u => {
    if (u.username) userMap.set(u.username.toLowerCase(), { id: u.id, type: 'user', name: u.username });
    if (u.nickname) userMap.set(u.nickname.toLowerCase(), { id: u.id, type: 'user', name: u.nickname });
  });

  // 使用更精确的正则：@开头，然后是名字（可能包含emoji和空格），直到下一个@或结尾
  // 关键：我们需要识别出名字在哪里结束，问题从哪里开始
  const segments = [];
  
  // 找到所有@的位置
  const atPositions = [];
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '@') {
      atPositions.push(i);
    }
  }
  
  if (atPositions.length === 0) {
    return { mentions: [], isMixed: false };
  }

  // 解析每个@段
  for (let i = 0; i < atPositions.length; i++) {
    const startPos = atPositions[i];
    const endPos = atPositions[i + 1] !== undefined ? atPositions[i + 1] : content.length;
    const segment = content.substring(startPos, endPos);
    
    // 去掉开头的@
    const afterAt = segment.substring(1);
    
    // 尝试识别名字部分
    let nameEndPos = 0;
    let matchedName = '';
    
    // 1. 先尝试匹配已知的机器人名字
    for (const bot of BOT_CONFIGS) {
      for (const name of bot.names) {
        if (afterAt.startsWith(name)) {
          if (name.length > matchedName.length) {
            matchedName = name;
            nameEndPos = name.length;
          }
        }
      }
    }
    
    // 2. 如果没有匹配到机器人，尝试匹配用户
    if (!matchedName) {
      for (const [key, user] of userMap) {
        if (afterAt.toLowerCase().startsWith(key) || afterAt.startsWith(user.name)) {
          const testName = afterAt.startsWith(user.name) ? user.name : key;
          if (testName.length > matchedName.length) {
            matchedName = testName;
            nameEndPos = testName.length;
          }
        }
      }
    }
    
    // 3. 如果还没匹配到，使用启发式：名字通常较短（最多10个字符或到第一个标点/特殊字符）
    if (!matchedName) {
      // 尝试取前1-10个非特殊字符作为名字
      const maxNameLen = Math.min(20, afterAt.length);
      for (let len = 1; len <= maxNameLen; len++) {
        const candidate = afterAt.substring(0, len).trim();
        // 如果到空格后还有内容，可能名字结束了
        if (afterAt[len] === ' ' && len > 1) {
          matchedName = candidate;
          nameEndPos = len;
          break;
        }
      }
      // 如果没找到空格，整个作为名字
      if (!matchedName && afterAt.length > 0) {
        matchedName = afterAt.trim();
        nameEndPos = afterAt.length;
      }
    }
    
    const mentionText = matchedName || afterAt.trim();
    const question = afterAt.substring(nameEndPos).trim();
    
    segments.push({
      original: '@' + afterAt,
      mentionText: mentionText,
      question: question,
      startIndex: startPos,
      endIndex: endPos
    });
  }

  // 构建返回结果
  for (const seg of segments) {
    const target = identifyTarget(seg.mentionText, userMap);
    mentions.push({
      original: seg.original,
      mentionText: seg.mentionText,
      target: target,
      question: seg.question,
      fullSegment: content.substring(seg.startIndex, seg.endIndex)
    });
  }

  // 判断是否混合了机器人和用户
  const hasBot = mentions.some(m => m.target?.type === 'bot');
  const hasUser = mentions.some(m => m.target?.type === 'user' || (m.target === null && m.mentionText.length > 0));
  
  return {
    mentions: mentions,
    isMixed: hasBot && hasUser,
    hasBot: hasBot,
    hasUser: hasUser
  };
}

/**
 * 识别@的目标对象
 */
function identifyTarget(mentionText, userMap) {
  // 1. 先检查是否是机器人
  for (const bot of BOT_CONFIGS) {
    for (const name of bot.names) {
      if (mentionText.includes(name) || name.includes(mentionText)) {
        return { id: bot.id, type: 'bot', name: name, priority: bot.priority };
      }
    }
  }

  // 2. 检查是否是已知用户
  const lowerText = mentionText.toLowerCase();
  if (userMap.has(lowerText)) {
    return userMap.get(lowerText);
  }

  // 3. 模糊匹配用户
  for (const [key, user] of userMap) {
    if (lowerText.includes(key) || key.includes(lowerText)) {
      return user;
    }
  }

  // 4. 未知对象，可能是未注册用户或拼写错误
  return { type: 'unknown', name: mentionText };
}

/**
 * 获取机器人应该回答的问题
 * @param {string} botId - 机器人ID
 * @param {string} content - 原始消息
 * @param {Array} users - 用户列表
 * @returns {string|null} 该机器人应该回答的问题，如果不应该回答则返回null
 */
function getQuestionForBot(botId, content, users = []) {
  const { mentions, hasBot } = parseMentions(content, users);
  
  if (!hasBot) return null;

  // 找到所有机器人提及
  const botMentions = mentions.filter(m => m.target?.type === 'bot');
  
  if (botMentions.length === 0) return null;

  // 找到当前机器人的提及
  const myMention = botMentions.find(m => m.target.id === botId);
  
  if (!myMention) return null;

  // 场景分析
  const myIndex = botMentions.findIndex(m => m.target.id === botId);

  // 场景1: 当前机器人有自己的问题 → 直接返回
  // @ChatGLM 计算1+1 @DeepSeek 写代码
  if (myMention.question && myMention.question.length > 0) {
    return myMention.question;
  }

  // 场景2: 当前机器人没有问题，往后找共享问题
  // @ChatGLM @讯飞星火 你们好 → ChatGLM和讯飞星火都用"你们好"
  // @ChatGLM @讯飞星火 @Quen 你们好 @AI画图 画月亮 → ChatGLM/讯飞/Quen用"你们好"，AI画图用"画月亮"
  
  // 从自己往后找，找到第一个有问题的机器人
  for (let i = myIndex + 1; i < botMentions.length; i++) {
    if (botMentions[i].question && botMentions[i].question.length > 0) {
      return botMentions[i].question;  // 共享找到的问题
    }
  }
  
  // 后面没有找到问题，返回空（不应该处理）
  return '';
}

/**
 * 检查是否应该处理这条消息（统一入口）
 * @param {string} botId - 机器人ID
 * @param {string} content - 消息内容
 * @param {Array} users - 用户列表
 * @returns {Object} { shouldHandle: boolean, question: string }
 */
function shouldHandleMessage(botId, content, users = []) {
  const question = getQuestionForBot(botId, content, users);
  
  // 只有问题非空时才应该处理
  const hasValidQuestion = question !== null && question.trim().length > 0;
  
  return {
    shouldHandle: hasValidQuestion,
    question: question || '',
    isSharedQuestion: hasValidQuestion && question !== getQuestionForBot(botId, content, users)
  };
}

module.exports = {
  parseMentions,
  getQuestionForBot,
  shouldHandleMessage,
  BOT_CONFIGS
};
