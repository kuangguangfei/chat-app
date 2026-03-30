/**
 * 成语接龙游戏服务
 * 
 * 游戏规则：
 * 1. 用户在"AI辩论大厅"群发送"成语接龙 [成语]"开始游戏
 * 2. AI依次接龙，每个AI用前一个成语的最后一个字开头
 * 3. 成语不能重复，必须是四字成语
 * 4. 如果AI接不上，则跳过，轮到下一个
 * 5. 用户可以随时发送新的成语重新开头
 */

const zhipuBot = require('./zhipuBot');
const sparkBot = require('./sparkBot');
const quenBot = require('./quenBot');
const minimaxBot = require('./minimaxBot');

// 常见成语库（简化版，实际可以扩展）
const IDIOM_LIBRARY = [
  '一心一意', '意气风发', '发扬光大', '大显身手', '手到擒来',
  '来日方长', '长年累月', '月白风清', '清心寡欲', '欲速不达',
  '达官贵人', '人杰地灵', '灵机一动', '动人心弦', '弦外之音',
  '音容笑貌', '貌合神离', '离经叛道', '道听途说', '说一不二',
  '二龙戏珠', '珠光宝气', '气吞山河', '河清海晏', '晏然自若',
  '若无其事', '事半功倍', '倍道而进', '进退两难', '难能可贵',
  '贵人多忘', '忘恩负义', '义无反顾', '顾全大局', '局促不安',
  '安居乐业', '业精于勤', '勤能补拙', '拙嘴笨舌', '舌战群儒',
  '儒雅风流', '流芳百世', '世外桃源', '源远流长', '长年累月',
  '月明星稀', '稀奇古怪', '怪力乱神', '神机妙算', '算无遗策',
  '策马奔腾', '腾云驾雾', '雾里看花', '花好月圆', '圆满收场',
  '场面上看', '看破红尘', '尘埃落定', '定海神针', '针锋相对',
  '对答如流', '流水行云', '云开雾散', '散兵游勇', '勇往直前',
  '前车之鉴', '鉴往知来', '来龙去脉', '脉脉含情', '情真意切',
  '切中要害', '害人不浅', '浅尝辄止', '止步不前', '前赴后继',
  '继往开来', '来者不拒', '拒之门外', '外强中干', '干净利落',
  '落井下石', '石破天惊', '惊天动地', '地大物博', '博大精深',
  '深不可测', '测字算命', '命中注定', '定鼎中原', '原原本本',
  '本末倒置', '置之死地', '死而后生', '生龙活虎', '虎头蛇尾',
  '尾大不掉', '掉以轻心', '心猿意马', '马到成功', '功成名就',
  '就地取材', '材大难用', '用心良苦', '苦尽甘来', '来者可追',
  '追本溯源', '源源不断', '断章取义', '义无反顾', '顾此失彼',
  '彼竭我盈', '盈千累万', '万紫千红', '红男绿女', '女中豪杰',
  '杰出人才', '才华横溢', '溢美之词', '词不达意', '意味深长',
  '长治久安', '安步当车', '车水马龙', '龙飞凤舞', '舞文弄墨',
  '墨守成规', '规行矩步', '步步为营', '营私舞弊', '弊绝风清',
  '清风明月', '月下老人', '人浮于事', '事半功倍', '倍日并行',
  '行云流水', '水落石出', '出神入化', '化险为夷', '夷然自若',
  '弱不禁风', '风调雨顺', '顺水推舟', '舟车劳顿', '顿开茅塞',
  '塞翁失马', '马首是瞻', '瞻前顾后', '后顾之忧', '忧心如焚',
  '焚琴煮鹤', '鹤立鸡群', '群龙无首', '首当其冲', '冲锋陷阵',
  '阵脚大乱', '乱臣贼子', '子虚乌有', '有口皆碑', '碑林如海',
  '海阔天空', '空前绝后', '后来居上', '上行下效', '效犬马力',
  '力挽狂澜', '澜倒波随', '随波逐流', '流光溢彩', '彩笔生花',
  '花言巧语', '语重心长', '长此以往', '往事如烟', '烟波浩渺',
  '渺无人烟', '烟消云散', '散木不材', '材优干济', '济世安民',
  '民不聊生', '生离死别', '别出心裁', '裁长补短', '短兵相接',
  '接二连三', '三心二意', '意味深长', '深入浅出', '出人意料',
  '料事如神', '神出鬼没', '没齿难忘', '忘年之交', '交口称赞',
  '赞不绝口', '口是心非', '非同小可', '可歌可泣', '泣不成声',
  '声嘶力竭', '竭尽全力', '力排众议', '议论纷纷', '纷至沓来',
  '来踪去迹', '迹象不明', '明察秋毫', '毫发无损', '损公肥私',
  '私心杂念', '念兹在兹', '兹事体大', '大公无私', '私相授受',
  '受宠若惊', '惊涛骇浪', '浪子回头', '头头是道', '道貌岸然',
  '然荻读书', '书香门第', '第次鳞比', '比翼双飞', '飞黄腾达',
  '达官显宦', '宦海浮沉', '沉鱼落雁', '雁过拔毛', '毛骨悚然',
  '然糠照薪', '薪尽火传', '传为佳话', '话不投机', '机不可失',
  '失之交臂', '臂指如意', '意气风发', '发愤图强', '强词夺理',
  '理直气壮', '壮志凌云', '云泥之别', '别具匠心', '心直口快',
  '快马加鞭', '鞭长莫及', '及时行乐', '乐不思蜀', '蜀犬吠日',
  '日新月异', '异口同声', '声东击西', '西装革履', '履险如夷'
];

// 游戏状态存储
const gameStates = new Map(); // groupId -> gameState

// 游戏超时时间（5分钟）
const GAME_TIMEOUT = 5 * 60 * 1000;

// 游戏定时器
const gameTimers = new Map(); // groupId -> timeoutId

// AI机器人列表（按接龙顺序）
const AI_BOTS = [
  { id: 'zhipu_ai_bot', name: 'ChatGLM', bot: zhipuBot },
  { id: 'spark_ai_bot', name: '讯飞星火', bot: sparkBot },
  { id: 'quen_ai_bot', name: 'Quen', bot: quenBot },
  { id: 'minimax_ai_bot', name: 'MiniMax', bot: minimaxBot }
];

/**
 * 检查是否是成语接龙游戏指令
 */
function isIdiomGameCommand(content) {
  if (!content) return false;
  const patterns = [
    /^成语接龙[：:\s]+(.+)$/,
    /^开始成语接龙[：:\s]*(.+)$/,
    /^接龙[：:\s]+(.+)$/
  ];
  for (const pattern of patterns) {
    if (pattern.test(content.trim())) {
      return true;
    }
  }
  // 也支持直接发送四字成语开始游戏
  if (/^[\u4e00-\u9fa5]{4}$/.test(content.trim())) {
    return true;
  }
  return false;
}

/**
 * 提取成语
 */
function extractIdiom(content) {
  if (!content) return null;
  const patterns = [
    /^成语接龙[：:\s]+(.+)$/,
    /^开始成语接龙[：:\s]*(.+)$/,
    /^接龙[：:\s]+(.+)$/
  ];
  for (const pattern of patterns) {
    const match = content.trim().match(pattern);
    if (match) {
      const idiom = match[1].trim();
      if (isValidIdiom(idiom)) {
        return idiom;
      }
    }
  }
  // 直接发送的四字成语
  const directMatch = content.trim().match(/^[\u4e00-\u9fa5]{4}$/);
  if (directMatch) {
    return directMatch[0];
  }
  return null;
}

/**
 * 验证是否是有效成语（简化版：在库中或符合四字成语格式）
 */
function isValidIdiom(text) {
  if (!text) return false;
  // 必须是4个汉字
  if (!/^[\u4e00-\u9fa5]{4}$/.test(text.trim())) {
    return false;
  }
  // 在成语库中或者是常见成语格式
  return IDIOM_LIBRARY.includes(text.trim()) || true; // 暂时接受所有四字成语
}

/**
 * 获取成语的最后一个字
 */
function getLastChar(idiom) {
  if (!idiom || idiom.length !== 4) return null;
  return idiom.charAt(3);
}

/**
 * 获取成语的第一个字
 */
function getFirstChar(idiom) {
  if (!idiom || idiom.length !== 4) return null;
  return idiom.charAt(0);
}

/**
 * 查找可以接龙的成语
 */
function findNextIdiom(lastChar, usedIdioms) {
  // 在成语库中查找以 lastChar 开头的成语
  const candidates = IDIOM_LIBRARY.filter(idiom => {
    return getFirstChar(idiom) === lastChar && !usedIdioms.includes(idiom);
  });
  
  if (candidates.length > 0) {
    // 随机选择一个
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  
  // 如果成语库中没有，尝试一些常见接龙词
  const commonResponses = {
    '心': ['心想事成', '心心相印', '心旷神怡'],
    '意': ['意气风发', '意味深长', '意想不到'],
    '发': ['发扬光大', '发愤图强', '发人深省'],
    '大': ['大公无私', '大义凛然', '大智若愚'],
    '手': ['手到擒来', '手忙脚乱', '手无寸铁'],
    '来': ['来日方长', '来者不拒', '来龙去脉'],
    '长': ['长年累月', '长驱直入', '长治久安'],
    '月': ['月白风清', '月下老人', '月明星稀'],
    '清': ['清心寡欲', '清风明月', '清规戒律'],
    '欲': ['欲速不达', '欲罢不能', '欲盖弥彰'],
    '人': ['人杰地灵', '人声鼎沸', '人山人海'],
    '灵': ['灵机一动', '灵丹妙药'],
    '动': ['动人心弦', '动手动脚'],
    '音': ['音容笑貌', '音信全无'],
    '貌': ['貌合神离'],
    '离': ['离经叛道', '离群索居'],
    '道': ['道听途说', '道貌岸然'],
    '说': ['说一不二'],
    '二': ['二龙戏珠'],
    '珠': ['珠光宝气'],
    '气': ['气吞山河', '气势汹汹'],
    '河': ['河清海晏'],
    '然': ['然荻读书', '然糠照薪'],
    '若': ['若有所思', '若无其事'],
    '事': ['事半功倍', '事在人为'],
    '倍': ['倍道而进'],
    '进': ['进退两难', '进退维谷'],
    '难': ['难能可贵'],
    '贵': ['贵人多忘'],
    '忘': ['忘恩负义', '忘年之交'],
    '义': ['义无反顾', '义正词严'],
    '顾': ['顾全大局', '顾此失彼'],
    '局': ['局促不安'],
    '安': ['安居乐业', '安步当车'],
    '业': ['业精于勤'],
    '勤': ['勤能补拙'],
    '拙': ['拙嘴笨舌'],
    '舌': ['舌战群儒'],
    '儒': ['儒雅风流'],
    '流': ['流芳百世', '流水行云'],
    '世': ['世外桃源'],
    '源': ['源远流长'],
    '稀': ['稀奇古怪'],
    '怪': ['怪力乱神'],
    '神': ['神机妙算', '神出鬼没'],
    '算': ['算无遗策'],
    '策': ['策马奔腾'],
    '腾': ['腾云驾雾'],
    '雾': ['雾里看花'],
    '花': ['花好月圆', '花言巧语'],
    '圆': ['圆满收场'],
    '场': ['场面上看'],
    '看': ['看破红尘'],
    '埃': ['尘埃落定'],
    '定': ['定海神针', '定鼎中原'],
    '针': ['针锋相对'],
    '对': ['对答如流'],
    '答': ['答非所问'],
    '流': ['流水行云'],
    '云': ['云开雾散', '云泥之别'],
    '散': ['散兵游勇'],
    '勇': ['勇往直前'],
    '前': ['前车之鉴', '前赴后继'],
    '鉴': ['鉴往知来'],
    '来': ['来龙去脉'],
    '脉': ['脉脉含情'],
    '情': ['情真意切'],
    '切': ['切中要害'],
    '害': ['害人不浅'],
    '浅': ['浅尝辄止'],
    '止': ['止步不前'],
    '继': ['继往开来'],
    '拒': ['拒之门外'],
    '外': ['外强中干'],
    '干': ['干净利落'],
    '净': ['干净利落'],
    '落': ['落井下石'],
    '石': ['石破天惊'],
    '惊': ['惊天动地'],
    '地': ['地大物博'],
    '博': ['博大精深'],
    '深': ['深不可测'],
    '测': ['测字算命'],
    '命': ['命中注定'],
    '中': ['中原逐鹿'],
    '原': ['原原本本'],
    '本': ['本末倒置'],
    '置': ['置之不理', '置之死地'],
    '死': ['死而后生'],
    '生': ['生龙活虎', '生离死别'],
    '虎': ['虎头蛇尾'],
    '尾': ['尾大不掉'],
    '掉': ['掉以轻心'],
    '轻': ['轻描淡写'],
    '描': ['描龙画凤'],
    '写': ['写经换鹅'],
    '马': ['马到成功', '马首是瞻'],
    '功': ['功成名就'],
    '就': ['就地取材'],
    '材': ['材大难用', '材优干济'],
    '用': ['用心良苦'],
    '苦': ['苦尽甘来'],
    '甘': ['甘之如饴'],
    '来': ['来者可追'],
    '追': ['追本溯源'],
    '源': ['源远流长'],
    '断': ['断章取义'],
    '彼': ['彼竭我盈'],
    '盈': ['盈千累万'],
    '万': ['万紫千红'],
    '紫': ['紫气东来'],
    '红': ['红男绿女'],
    '女': ['女中豪杰'],
    '杰': ['杰出人才'],
    '才': ['才华横溢'],
    '溢': ['溢美之词'],
    '词': ['词不达意'],
    '意': ['意味深长'],
    '长': ['长治久安', '长此以往'],
    '往': ['往事如烟'],
    '烟': ['烟波浩渺', '烟消云散'],
    '渺': ['渺无人烟'],
    '散': ['散木不材'],
    '济': ['济世安民'],
    '民': ['民不聊生'],
    '别': ['别出心裁'],
    '裁': ['裁长补短'],
    '短': ['短兵相接'],
    '接': ['接二连三'],
    '三': ['三心二意'],
    '入': ['入木三分', '深入浅出'],
    '出': ['出人意料', '出神入化'],
    '料': ['料事如神'],
    '没': ['没齿难忘'],
    '交': ['交口称赞', '交头接耳'],
    '称': ['称心满意'],
    '赞': ['赞不绝口'],
    '口': ['口是心非'],
    '非': ['非同小可'],
    '可': ['可歌可泣'],
    '歌': ['歌功颂德'],
    '泣': ['泣不成声'],
    '声': ['声嘶力竭', '声东击西'],
    '嘶': ['嘶声竭力'],
    '竭': ['竭尽全力'],
    '力': ['力排众议', '力不从心'],
    '议': ['议论纷纷'],
    '纷': ['纷至沓来'],
    '沓': ['沓来踵至'],
    '迹': ['迹象不明'],
    '明': ['明察秋毫'],
    '毫': ['毫发无损'],
    '损': ['损公肥私'],
    '私': ['私心杂念', '私相授受'],
    '念': ['念兹在兹'],
    '兹': ['兹事体大'],
    '公': ['大公无私'],
    '受': ['受宠若惊'],
    '宠': ['宠辱不惊'],
    '惊': ['惊涛骇浪'],
    '涛': ['涛声依旧'],
    '浪': ['浪子回头'],
    '头': ['头头是道'],
    '岸': ['岸然道貌'],
    '道': ['道貌岸然'],
    '荻': ['荻花萧瑟'],
    '书': ['书香门第'],
    '第': ['第次鳞比'],
    '鳞': ['鳞次栉比'],
    '比': ['比翼双飞'],
    '翼': ['翼赞襄助'],
    '飞': ['飞黄腾达'],
    '达': ['达官显宦'],
    '宦': ['宦海浮沉'],
    '沉': ['沉鱼落雁'],
    '鱼': ['鱼目混珠'],
    '雁': ['雁过拔毛'],
    '拔': ['拔毛连茹'],
    '毛': ['毛骨悚然'],
    '糠': ['糠菜半年'],
    '薪': ['薪尽火传'],
    '传': ['传为佳话'],
    '佳': ['佳期如梦'],
    '话': ['话不投机'],
    '机': ['机不可失'],
    '失': ['失之交臂'],
    '臂': ['臂指如意'],
    '如': ['如臂使指'],
    '强': ['强词夺理'],
    '理': ['理直气壮'],
    '壮': ['壮志凌云'],
    '壮': ['壮志未酬'],
    '云': ['云泥之别'],
    '别': ['别具匠心'],
    '匠': ['匠心独运'],
    '心': ['心直口快'],
    '直': ['直截了当'],
    '快': ['快马加鞭'],
    '鞭': ['鞭长莫及'],
    '及': ['及时行乐'],
    '时': ['时不我待'],
    '行': ['行乐及时'],
    '乐': ['乐不思蜀'],
    '蜀': ['蜀犬吠日'],
    '日': ['日新月异'],
    '异': ['异口同声', '异想天开'],
    '声': ['声东击西'],
    '西': ['西装革履'],
    '革': ['革故鼎新'],
    '履': ['履险如夷'],
    '险': ['险象环生']
  };
  
  if (commonResponses[lastChar]) {
    const available = commonResponses[lastChar].filter(idiom => !usedIdioms.includes(idiom));
    if (available.length > 0) {
      return available[Math.floor(Math.random() * available.length)];
    }
  }
  
  return null;
}

/**
 * 设置游戏超时定时器
 */
function setGameTimeout(groupId, onTimeout) {
  // 清除旧的定时器
  clearGameTimeout(groupId);
  
  // 设置新的定时器
  const timerId = setTimeout(() => {
    const game = gameStates.get(groupId);
    if (game && onTimeout) {
      onTimeout(groupId, game);
    }
    endGame(groupId);
  }, GAME_TIMEOUT);
  
  gameTimers.set(groupId, timerId);
}

/**
 * 清除游戏超时定时器
 */
function clearGameTimeout(groupId) {
  const timerId = gameTimers.get(groupId);
  if (timerId) {
    clearTimeout(timerId);
    gameTimers.delete(groupId);
  }
}

/**
 * 获取格式化的游戏统计信息
 */
function getGameStats(game) {
  if (!game || !game.scores) return null;
  
  const sortedScores = Object.entries(game.scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5); // 前5名
  
  return sortedScores.map(([name, score], index) => {
    const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
    return `${medals[index] || '🔹'} ${name}: ${score}次`;
  }).join('\n');
}

/**
 * 开始或继续游戏
 */
function startOrContinueGame(groupId, userId, idiom, username) {
  let game = gameStates.get(groupId);
  
  if (!game) {
    // 创建新游戏
    game = {
      currentIdiom: idiom,
      usedIdioms: [idiom],
      currentBotIndex: 0, // 轮到第一个AI
      startedBy: userId,
      lastUserId: userId,
      startTime: Date.now(),
      lastActiveTime: Date.now(),
      scores: {}, // 得分统计: userId -> count
      usernames: {}, // 用户名映射: userId -> username
      consecutiveFailures: 0 // 连续失败次数（用于检测AI卡住）
    };
    gameStates.set(groupId, game);
  } else {
    // 验证接龙是否有效
    const lastChar = getLastChar(game.currentIdiom);
    const firstChar = getFirstChar(idiom);
    
    if (lastChar !== firstChar) {
      return {
        valid: false,
        message: `接龙失败！上一个成语是「${game.currentIdiom}」，应以「${lastChar}」字开头。`
      };
    }
    
    if (game.usedIdioms.includes(idiom)) {
      return {
        valid: false,
        message: `「${idiom}」已经在本轮游戏中使用过了，请换一个成语。`
      };
    }
    
    // 更新游戏状态
    game.currentIdiom = idiom;
    game.usedIdioms.push(idiom);
    game.lastUserId = userId;
    game.currentBotIndex = 0; // 重置到第一个AI
    game.lastActiveTime = Date.now();
    game.consecutiveFailures = 0; // 重置连续失败计数
    
    // 更新得分
    if (!game.scores[userId]) {
      game.scores[userId] = 0;
    }
    game.scores[userId]++;
    if (username) {
      game.usernames[userId] = username;
    }
  }
  
  return {
    valid: true,
    game: game,
    message: `游戏开始！当前成语：${idiom}，等待 AI 接龙...`,
    isNewGame: game.usedIdioms.length === 1
  };
}

/**
 * AI 接龙 - 调用 AI 生成成语
 * @param {string} groupId - 群ID
 * @param {string} botId - 机器人ID
 * @param {Function} generateIdiomFn - AI 生成成语的函数
 * @returns {Promise<Object>} 接龙结果
 */
async function botPlay(groupId, botId, generateIdiomFn) {
  const game = gameStates.get(groupId);
  if (!game) return null;
  
  const lastChar = getLastChar(game.currentIdiom);
  
  // 调用 AI 生成成语
  let nextIdiom = null;
  if (generateIdiomFn) {
    try {
      nextIdiom = await generateIdiomFn(lastChar, game.usedIdioms);
    } catch (error) {
      console.error(`[IdiomGame] AI 生成成语失败:`, error);
    }
  }
  
  // 如果 AI 生成失败，回退到本地库查找
  if (!nextIdiom) {
    nextIdiom = findNextIdiom(lastChar, game.usedIdioms);
  }
  
  if (nextIdiom) {
    game.currentIdiom = nextIdiom;
    game.usedIdioms.push(nextIdiom);
    game.lastUserId = botId;
    game.lastActiveTime = Date.now();
    game.consecutiveFailures = 0; // 重置连续失败计数
    
    return {
      success: true,
      idiom: nextIdiom,
      message: `${nextIdiom}（${lastChar} → ${getFirstChar(nextIdiom)}）`
    };
  } else {
    // AI 接不上，增加连续失败计数
    game.consecutiveFailures = (game.consecutiveFailures || 0) + 1;
    
    // 检查是否所有AI都接不上（连续失败次数 >= AI数量）
    const allBotsFailed = game.consecutiveFailures >= AI_BOTS.length;
    
    return {
      success: false,
      message: `我想不到以「${lastChar}」开头的成语了，跳过我...`,
      allBotsFailed: allBotsFailed,
      lastChar: lastChar
    };
  }
}

/**
 * 获取下一个应该接龙的 AI
 */
function getNextBot(groupId) {
  const game = gameStates.get(groupId);
  if (!game) return null;
  
  const bot = AI_BOTS[game.currentBotIndex];
  game.currentBotIndex = (game.currentBotIndex + 1) % AI_BOTS.length;
  return bot;
}

/**
 * 检查是否是AI接龙时间
 */
function isBotTurn(groupId, botId) {
  const game = gameStates.get(groupId);
  if (!game) return false;
  
  // 如果最后一个发言的是用户，轮到AI
  if (game.lastUserId !== botId && !AI_BOTS.some(b => b.id === game.lastUserId)) {
    return true;
  }
  
  return false;
}

/**
 * 获取当前游戏状态
 */
function getGameState(groupId) {
  return gameStates.get(groupId);
}

/**
 * 获取游戏状态详情（用于 /游戏状态 查询）
 */
function getGameStatus(groupId) {
  const game = gameStates.get(groupId);
  if (!game) {
    return null;
  }
  
  const lastChar = getLastChar(game.currentIdiom);
  const usedCount = game.usedIdioms.length;
  const elapsedMinutes = Math.floor((Date.now() - game.startTime) / 60000);
  const remainingMinutes = Math.max(0, Math.floor((GAME_TIMEOUT - (Date.now() - game.lastActiveTime)) / 60000));
  
  // 构建排行榜
  let ranking = '';
  if (game.scores && Object.keys(game.scores).length > 0) {
    const sortedScores = Object.entries(game.scores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    
    const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
    ranking = '\n\n📊 本局排行榜:\n' + sortedScores.map(([uid, score], index) => {
      const name = game.usernames[uid] || '未知用户';
      return `${medals[index] || '🔹'} ${name}: ${score}次`;
    }).join('\n');
  }
  
  return {
    currentIdiom: game.currentIdiom,
    lastChar: lastChar,
    usedCount: usedCount,
    elapsedMinutes: elapsedMinutes,
    remainingMinutes: remainingMinutes,
    ranking: ranking,
    message: `🎮 游戏状态\n\n当前成语: 「${game.currentIdiom}」\n应接字: 「${lastChar}」\n已接成语: ${usedCount}个\n游戏时长: ${elapsedMinutes}分钟\n超时剩余: ${remainingMinutes}分钟${ranking}`
  };
}

/**
 * 结束游戏
 */
function endGame(groupId) {
  clearGameTimeout(groupId);
  gameStates.delete(groupId);
}

/**
 * 检查是否为状态查询命令
 */
function isStatusCommand(content) {
  if (!content) return false;
  const patterns = [
    /^\/(游戏状态|状态|status)$/i,
    /^游戏状态$/,
    /^查看状态$/
  ];
  return patterns.some(pattern => pattern.test(content.trim()));
}

/**
 * 获取已用成语列表（用于显示）
 */
function getUsedIdioms(groupId) {
  const game = gameStates.get(groupId);
  return game ? game.usedIdioms : [];
}

module.exports = {
  isIdiomGameCommand,
  extractIdiom,
  isValidIdiom,
  isStatusCommand,
  startOrContinueGame,
  botPlay,
  getNextBot,
  isBotTurn,
  getGameState,
  getGameStatus,
  endGame,
  getUsedIdioms,
  getLastChar,
  getFirstChar,
  setGameTimeout,
  clearGameTimeout,
  getGameStats,
  AI_BOTS,
  GAME_TIMEOUT
};