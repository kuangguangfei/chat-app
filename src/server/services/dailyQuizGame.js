/**
 * 每日一题：谜语 / 脑筋急转弯 / 冷知识，答对计分（持久化）
 * 题目按「北京时间日期 + 类型」确定，同日同类型全员同一题。
 */

const CATEGORIES = {
  riddle: { key: 'riddle', label: '谜语', aliases: ['谜语'] },
  brain: { key: 'brain', label: '脑筋急转弯', aliases: ['脑筋急转弯', '脑筋'] },
  trivia: { key: 'trivia', label: '冷知识', aliases: ['冷知识', '科普'] }
};

const CAT_KEYS = ['riddle', 'brain', 'trivia'];

/** 谜语题库 */
const RIDDLES = [
  { q: '小小金坛子，装着金饺子，吃掉金饺子，吐出白珠子。（打一水果）', a: ['橘子', '桔子'] },
  { q: '身穿绿衣裳，肚里水汪汪，生的子儿多，个个黑脸膛。（打一水果）', a: ['西瓜'] },
  { q: '五个兄弟，住在一起，名字不同，高矮不齐。（打一人体部位）', a: ['手指'] },
  { q: '屋子方方，有门没窗，屋外热烘，屋里冰霜。（打一家电）', a: ['冰箱'] },
  { q: '独木造高楼，没瓦没砖头，人在水下走，水在人上流。（打一用具）', a: ['雨伞', '伞'] },
  { q: '白天草里住，晚上空中游，金光闪闪动，见尾不见头。（打一昆虫）', a: ['萤火虫'] },
  { q: '有面没有口，有脚没有手，虽有四只脚，自己不会走。（打一家具）', a: ['桌子'] },
  { q: '圆筒白浆糊，早晚挤一股，兄弟三十二，都说有好处。（打一日用品）', a: ['牙膏'] },
  { q: '上不怕水，下不怕火；家家厨房，都有一个。（打一生活用品）', a: ['锅'] },
  { q: '身体细长，兄弟成双，光爱吃菜，不爱喝汤。（打一日用品）', a: ['筷子'] },
  { q: '千条线，万条线，落在水里看不见。（打一自然现象）', a: ['雨', '下雨'] },
  { q: '有时落在山腰，有时挂在树梢，有时像面圆镜，有时像把镰刀。（打一自然物）', a: ['月亮'] },
  { q: '看看没有，摸摸倒有，似冰不化，似水不流。（打一物）', a: ['玻璃'] },
  { q: '小小诸葛亮，独坐中军帐，摆下八卦阵，专捉飞来将。（打一动物）', a: ['蜘蛛'] },
  { q: '头戴红帽子，身穿白袍子，走路摆架子，说话伸脖子。（打一动物）', a: ['鹅'] },
  { q: '一物生来强，每天织网忙。织完静静坐，专等蚊虫撞。（打一动物）', a: ['蜘蛛'] },
  { q: '耳朵长，尾巴短，只吃菜，不吃饭。（打一动物）', a: ['兔子', '兔'] },
  { q: '像马不是马，它比马儿大，身背两座山，脚踏万里沙。（打一动物）', a: ['骆驼'] },
  { q: '有头没有颈，身上冷冰冰，有翅不能飞，无脚也能行。（打一动物）', a: ['鱼'] },
  { q: '黑褂子，白前襟，站在枝头报喜讯。（打一鸟）', a: ['喜鹊'] }
];

/** 脑筋急转弯 */
const BRAINS = [
  { q: '什么东西越洗越脏？', a: ['水'] },
  { q: '什么门永远关不上？', a: ['球门', '足球门'] },
  { q: '什么蛋打不烂、煮不熟，更不能吃？', a: ['考试得的零蛋', '零蛋', '0分'] },
  { q: '太平洋的中间是什么？', a: ['平', '「平」字'] },
  { q: '一个人被关在房间里，只有一扇门，但拉不开，为什么？', a: ['门是推开的', '推'] },
  { q: '什么车最长？', a: ['堵车'] },
  { q: '什么书中毛病最多？', a: ['医书', '医学书'] },
  { q: '什么水不能喝？', a: ['薪水', '工资'] },
  { q: '什么瓜不能吃？', a: ['傻瓜'] },
  { q: '什么鼠两条腿？', a: ['米老鼠', '米奇'] },
  { q: '什么虎会吓人但不吃人？', a: ['壁虎'] },
  { q: '什么鸡没有翅膀？', a: ['田鸡', '青蛙'] },
  { q: '什么船不在水里游？', a: ['飞船', '宇宙飞船'] },
  { q: '什么花不能摘？', a: ['烟花', '火花'] },
  { q: '什么海没有水？', a: ['火海', '题海', '学海'] },
  { q: '什么帽不能戴？', a: ['螺帽', '螺丝帽'] },
  { q: '什么布剪不断？', a: ['瀑布'] },
  { q: '什么照片看不出照的是谁？', a: ['x光片', 'X光片', 'X光', 'ct片', 'CT'] },
  { q: '什么动物最没有方向感？', a: ['麋鹿', '迷路'] },
  { q: '狼来了，猜一水果。', a: ['杨桃', '羊逃'] },
  { q: '麒麟到了北极会变成什么？', a: ['冰淇淋', '冰激淋'] },
  { q: '历史上谁跑得最快？', a: ['曹操', '说曹操曹操到'] }
];

/** 冷知识 */
const TRIVIA = [
  { q: '人的大拇指指甲长得通常最慢还是最快？', a: ['最慢', '慢'] },
  { q: '蜂蜜会不会变质？（会 / 基本不会）', a: ['基本不会', '不会', '不易变质'] },
  { q: '北极熊的皮肤是什么颜色？', a: ['黑色', '黑'] },
  { q: '蜗牛可以睡多久？（大约）', a: ['三年', '2年', '两年', '很久'] },
  { q: '香蕉是草本还是木本植物？', a: ['草本'] },
  { q: '章鱼有几个心脏？', a: ['三个', '3个', '3', '三'] },
  { q: '鸵鸟遇到危险真的会把头埋进沙子里吗？', a: ['不会', '假的', '不是'] },
  { q: '月球上能直接听到声音吗？', a: ['不能', '不可以', '听不到'] },
  { q: '人的舌头哪个部位对甜味更敏感？', a: ['舌尖'] },
  { q: '闪电和雷声哪个传播更快？', a: ['闪电', '光'] },
  { q: '海水为什么是咸的？（主要原因）', a: ['盐分', '矿物质', '溶解的盐', '盐'] },
  { q: '企鹅生活在南极还是北极？', a: ['南极'] },
  { q: '骆驼的驼峰里主要储存什么？', a: ['脂肪'] },
  { q: '植物白天主要吸收什么气体进行光合作用？', a: ['二氧化碳', 'co2', 'CO2'] },
  { q: '一年中最长的白天出现在什么节气附近？', a: ['夏至'] },
  { q: '彩虹一般有多少种主要颜色（常说）？', a: ['七种', '7种', '7', '七'] },
  { q: '人体最大的器官是什么？', a: ['皮肤'] },
  { q: '铁会生锈主要是因为什么？', a: ['氧化', '与氧气反应', '空气', '水与氧气'] },
  { q: '鲸鱼是鱼吗？', a: ['不是', '哺乳动物', '否'] },
  { q: '太阳系中体积最大的行星是？', a: ['木星'] },
  { q: '水的沸点在标准大气压下约多少摄氏度？', a: ['100', '100度', '一百'] },
  { q: '地球上最大的海洋是？', a: ['太平洋'] }
];

const POOLS = {
  riddle: RIDDLES,
  brain: BRAINS,
  trivia: TRIVIA
};

function todayKey() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
}

function hashPickIndex(seedStr, len) {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) {
    h = (Math.imul(31, h) + seedStr.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % len;
}

function getQuestionForDay(categoryKey, dateKey) {
  const pool = POOLS[categoryKey];
  if (!pool || !pool.length) return null;
  const idx = hashPickIndex(`${dateKey}|${categoryKey}`, pool.length);
  return pool[idx];
}

function normalizeAnswer(s) {
  return String(s)
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase()
    .replace(/[，。！？、；：""''（）]/g, '');
}

function answersMatch(userNorm, item) {
  const list = Array.isArray(item.a) ? item.a : [item.a];
  for (const raw of list) {
    const n = normalizeAnswer(raw);
    if (!n || !userNorm) continue;
    if (userNorm === n) return true;
    if (n.length >= 2 && userNorm.includes(n)) return true;
    if (n.length === 1 && userNorm === n) return true;
    if (n.includes(userNorm) && userNorm.length >= Math.min(2, n.length)) return true;
  }
  return false;
}

function loadStore(readData, filePath) {
  const raw = readData(filePath);
  if (!raw || typeof raw !== 'object') {
    return { version: 1, users: {} };
  }
  if (!raw.users) raw.users = {};
  return raw;
}

function saveStore(writeData, filePath, store) {
  writeData(filePath, store);
}

function parseCategoryToken(text) {
  const t = text.trim();
  for (const key of CAT_KEYS) {
    const { aliases } = CATEGORIES[key];
    for (const al of aliases) {
      if (t === al || t.startsWith(al + ' ') || t.startsWith(al + '　')) return key;
    }
  }
  return null;
}

/**
 * 是否为本游戏相关消息（用于 socket 前置过滤）
 */
function isDailyQuizCommand(content) {
  if (!content || typeof content !== 'string') return false;
  const s = content.trim();
  if (s.startsWith('每日一题')) return true;
  if (s.startsWith('题答')) return true;
  return false;
}

function parseShowCommand(trimmed) {
  if (trimmed === '每日一题' || trimmed === '每日一题帮助' || trimmed === '每日一题说明') {
    return { type: 'help' };
  }
  const rest = trimmed.replace(/^每日一题\s*/, '').trim();
  if (!rest || rest === '帮助' || rest === '说明') return { type: 'help' };
  if (rest === '全部' || rest === '三道' || rest === '3道') return { type: 'all' };
  if (rest === '榜' || rest === '积分榜' || rest === '排行') return { type: 'leaderboard' };
  if (rest === '我的' || rest === '积分') return { type: 'mine' };
  const cat = parseCategoryToken(rest);
  if (cat) return { type: 'one', category: cat };
  return { type: 'unknown' };
}

function parseAnswerCommand(trimmed) {
  let body = trimmed;
  if (body.startsWith('每日一题答')) {
    body = body.replace(/^每日一题答\s*/, '').trim();
  } else if (body.startsWith('题答')) {
    body = body.replace(/^题答\s*/, '').trim();
  } else {
    return null;
  }
  if (!body) return null;
  const cat = parseCategoryToken(body);
  if (!cat) return null;
  let after = body;
  const aliases = [...CATEGORIES[cat].aliases].sort((a, b) => b.length - a.length);
  for (const al of aliases) {
    if (after.startsWith(al)) {
      after = after.slice(al.length).trim();
      break;
    }
  }
  if (!after) return null;
  return { category: cat, answer: after };
}

function displayName(users, userId) {
  const u = Object.values(users || {}).find((x) => x && x.id === userId);
  if (!u) return '匿名';
  return u.nickname || u.username || '用户';
}

function buildHelp() {
  return (
    `📅【每日一题】谜语 · 脑筋急转弯 · 冷知识\n\n` +
    `题目按北京时间每天轮换，全员同一天同一题。\n\n` +
    `• 每日一题 全部 — 查看今日三道题\n` +
    `• 每日一题 谜语｜脑筋急转弯｜冷知识 — 只看某一类\n` +
    `• 题答 谜语 你的答案 — 作答（也可用「每日一题答」）\n` +
    `• 每日一题 我的 — 我的累计分与今日进度\n` +
    `• 每日一题 榜 — 积分榜前 15 名\n\n` +
    `每类题每日首次答对 +1 分，重复答对不计分。`
  );
}

function formatQuestionBlock(categoryKey, dateKey) {
  const meta = CATEGORIES[categoryKey];
  const item = getQuestionForDay(categoryKey, dateKey);
  if (!item) return '';
  return `【${meta.label}】\n${item.q}`;
}

function handleMessage(content, userId, username, ctx) {
  const { readData, writeData, dailyQuizFile, usersFile } = ctx;
  const trimmed = content.trim();
  const dateKey = todayKey();

  if (trimmed.startsWith('题答') || trimmed.startsWith('每日一题答')) {
    const parsed = parseAnswerCommand(trimmed);
    if (!parsed) {
      return '❓ 格式：题答 谜语 你的答案（类型可选：谜语 / 脑筋急转弯 / 冷知识）';
    }
    const item = getQuestionForDay(parsed.category, dateKey);
    if (!item) return '题目加载失败，请稍后再试。';
    const userNorm = normalizeAnswer(parsed.answer);
    if (!userNorm) return '请写出有效答案。';
    const ok = answersMatch(userNorm, item);
    if (!ok) {
      return `❌ 不太对哦，再想想～（今日【${CATEGORIES[parsed.category].label}】仍有效）`;
    }
    const store = loadStore(readData, dailyQuizFile);
    if (!store.users[userId]) {
      store.users[userId] = { total: 0, byCat: {}, days: {} };
    }
    const u = store.users[userId];
    if (!u.byCat) u.byCat = {};
    if (!u.days) u.days = {};
    if (!u.days[dateKey]) u.days[dateKey] = {};
    if (u.days[dateKey][parsed.category]) {
      const reveal = Array.isArray(item.a) ? item.a[0] : item.a;
      return `✅ 答对了！参考：${reveal}\n（今日该类型你已得过 1 分，本次不重复加分）`;
    }
    u.days[dateKey][parsed.category] = true;
    u.total = (u.total || 0) + 1;
    u.byCat[parsed.category] = (u.byCat[parsed.category] || 0) + 1;
    saveStore(writeData, dailyQuizFile, store);
    const reveal = Array.isArray(item.a) ? item.a[0] : item.a;
    return (
      `🎉 答对啦！+1 分（【${CATEGORIES[parsed.category].label}】）\n` +
      `参考答案：${reveal}\n` +
      `你的累计分：${u.total}。发「每日一题 我的」可看详情。`
    );
  }

  if (!trimmed.startsWith('每日一题')) return null;

  const cmd = parseShowCommand(trimmed);
  if (cmd.type === 'unknown') {
    return '❓ 未识别的子指令。发送「每日一题」或「每日一题帮助」查看说明。';
  }

  if (cmd.type === 'help') {
    return buildHelp();
  }

  if (cmd.type === 'leaderboard') {
    const store = loadStore(readData, dailyQuizFile);
    const users = readData(usersFile);
    const rows = Object.entries(store.users || {})
      .map(([id, v]) => ({ id, total: v.total || 0 }))
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 15);
    if (!rows.length) return '📊 积分榜还是空的，快来「每日一题 全部」答题吧～';
    const lines = rows.map((r, i) => `${i + 1}. ${displayName(users, r.id)} — ${r.total} 分`);
    return `🏆【每日一题 · 积分榜】\n${lines.join('\n')}`;
  }

  if (cmd.type === 'mine') {
    const store = loadStore(readData, dailyQuizFile);
    const u = store.users[userId] || { total: 0, byCat: {}, days: {} };
    const today = u.days && u.days[dateKey] ? u.days[dateKey] : {};
    const gotR = today.riddle ? '✓' : '○';
    const gotB = today.brain ? '✓' : '○';
    const gotT = today.trivia ? '✓' : '○';
    return (
      `📌【我的每日一题】\n` +
      `累计总分：${u.total || 0}\n` +
      `分类型：谜语 ${u.byCat?.riddle || 0} · 脑筋 ${u.byCat?.brain || 0} · 冷知识 ${u.byCat?.trivia || 0}\n` +
      `今日进度（${dateKey}）：谜语${gotR} 脑筋${gotB} 冷知识${gotT}`
    );
  }

  if (cmd.type === 'all') {
    const blocks = CAT_KEYS.map((k) => formatQuestionBlock(k, dateKey)).join('\n\n—\n\n');
    return `📅 今日题目（北京时间 ${dateKey}）\n\n${blocks}\n\n——\n用「题答 类型 答案」提交，例如：题答 谜语 西瓜`;
  }

  if (cmd.type === 'one') {
    return `📅 今日【${CATEGORIES[cmd.category].label}】（${dateKey}）\n\n${formatQuestionBlock(cmd.category, dateKey)}\n\n——\n作答：题答 ${CATEGORIES[cmd.category].aliases[0]} 你的答案`;
  }

  return null;
}

module.exports = {
  isDailyQuizCommand,
  handleMessage,
  buildHelp,
  todayKey,
  CATEGORIES,
  CAT_KEYS
};
