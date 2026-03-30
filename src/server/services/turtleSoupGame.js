/**
 * 海龟汤（情境猜谜）游戏
 * - 主持人掌握汤面 + 汤底，玩家只能问封闭问题，答复：是 / 否 / 无关 / 不重要
 * - 支持题库开局或通义 AI 现场生成
 */

const quenBot = require('./quenBot');

/** 大厅等场景用的状态键 */
const TURTLE_SOUP_HALL_KEY = '__hall_turtlesoup__';

const gameStates = new Map();
const gameTimers = new Map();
const GAME_TIMEOUT_MS = 45 * 60 * 1000;
const MAX_QUESTIONS = 80;

/** 经典题库（汤面 / 汤底） */
const PRESETS = [
  {
    title: '半根火柴',
    surface:
      '一个人死在沙漠里，仰面朝天，手里紧紧攥着半根火柴，周围没有任何脚印。发生了什么？',
    bottom:
      '他和几个人一起乘坐热气球穿越沙漠，气球漏气载重过大。大家抽签，抽到最短火柴的人要跳下去减轻重量，他抽到了短火柴，跳下来摔死在沙漠里。'
  },
  {
    title: '一杯水',
    surface:
      '一个男人走进酒吧，向酒保要了一杯水。酒保看了他一眼，突然拿出一把枪对准他。男人愣了一下，说「谢谢」，然后离开了。',
    bottom:
      '男人严重打嗝停不下来，想喝水止住。酒保用枪吓他，他受惊后打嗝好了，所以说谢谢后离开。'
  },
  {
    title: '番茄汤',
    surface:
      '一位失明的男子走进餐厅点了番茄汤，喝了一口后突然大哭，接着自杀了。为什么？',
    bottom:
      '他失明前常喝母亲做的番茄汤。母亲去世后他失明，多年后在餐厅喝到的味道与母亲做的完全一致，推断出餐厅用了母亲的肉煮汤（或：味道触发他意识到母亲被害的真相），崩溃自杀。'
  },
  {
    title: '红裙子',
    surface:
      '女孩第一次穿红裙子去听音乐会，第二天就自杀了。为什么？',
    bottom:
      '女孩是色盲，从小被误导以为「草是红色、花是绿色」。音乐会上她听到别人夸她的红裙子好看，才发现自己看到的颜色和别人不一样，世界观崩塌而自杀。'
  },
  {
    title: '雨夜口哨',
    surface:
      '雨夜，男子在家听到窗外口哨声，第二天被发现死在家中。门窗完好。为什么？',
    bottom:
      '「口哨」是风雨中树枝刮擦窗户的声音。他误以为是信号去查看，在窗台失足坠落；或开窗时被人趁虚而入（任选一种与现场一致的解释）。'
  },
  {
    title: '葬礼',
    surface:
      '姐姐在母亲的葬礼上看到一个陌生男人，一见钟情。一个月后姐姐杀了妹妹。为什么？',
    bottom:
      '姐姐以为只有在葬礼上才能再见到那个男人，为了再办一次葬礼而杀了妹妹。'
  },
  {
    title: '敲门',
    surface:
      '男人和女友在山区小屋过夜。夜里女友去厕所，回来敲门，男人没开。第二天男人发现女友死在山里。为什么？',
    bottom:
      '敲门的是凶手，女友已在厕所遇害；真正的女友不会那样敲门（或敲的是「三长两短」等约定信号，男人听出不对没开，但女友已死）。常见版：第一次回来的是凶手模仿，男人识破没开门，真女友已死。'
  },
  {
    title: '日记',
    surface:
      '某人每天写日记，某天写完「明天终于可以结束了」后自杀。为什么？',
    bottom:
      '他长期被虐待或绝症，日记记录痛苦；「结束」指结束生命。或：他是死刑犯，明天行刑。（主持选合适解释）'
  },
  {
    title: '镜子',
    surface:
      '独居者每晚睡前对镜子说晚安，某天说完后死了。为什么？',
    bottom:
      '镜子其实是单向玻璃，对面有人；或镜子后藏人，当晚被袭击。悬疑向：说晚安时被对面利用暴露位置。'
  },
  {
    title: '最后一课',
    surface:
      '老师在黑板上写完一个字后，全班学生都冲出教室，再也没有回来。为什么？',
    bottom:
      '写的是「火」字（或地震演习指令）：教室起火/演习铃响，学生紧急疏散，并非普通下课。'
  },
  {
    title: '鱼',
    surface:
      '妻子给失明的丈夫做了他最爱吃的鱼，丈夫吃完后自杀了。为什么？',
    bottom:
      '丈夫从鱼的味道、骨头等发现这不是普通的鱼，意识到妻子杀了人（或用了人肉）做给他吃，崩溃自杀。'
  },
  {
    title: '电梯',
    surface:
      '男人住在二十层，每天乘电梯到一楼出门；回家却最多坐到十层再走楼梯。下雨那天他坐电梯直达二十层。为什么？',
    bottom:
      '他个子矮，按不到更高楼层按钮，雨天用雨伞按到了二十层。'
  }
];

function pickPreset(index) {
  if (typeof index === 'number' && index >= 0 && index < PRESETS.length) {
    return { ...PRESETS[index], presetIndex: index };
  }
  const i = Math.floor(Math.random() * PRESETS.length);
  return { ...PRESETS[i], presetIndex: i };
}

function getGame(groupId) {
  return gameStates.get(groupId) || null;
}

function isActive(groupId) {
  const g = gameStates.get(groupId);
  return !!(g && g.phase === 'playing');
}

function endGame(groupId) {
  const g = gameStates.get(groupId);
  if (g) g.phase = 'ended';
  gameStates.delete(groupId);
  const t = gameTimers.get(groupId);
  if (t) {
    clearTimeout(t);
    gameTimers.delete(groupId);
  }
}

function setGameTimeout(groupId, onTimeout) {
  const old = gameTimers.get(groupId);
  if (old) clearTimeout(old);
  const id = setTimeout(() => {
    const st = gameStates.get(groupId);
    if (st && onTimeout) onTimeout(groupId, st);
    endGame(groupId);
  }, GAME_TIMEOUT_MS);
  gameTimers.set(groupId, id);
}

function isHelpCommand(content) {
  const t = (content || '').trim();
  return /^海龟汤\s*帮助$/.test(t) || /^海龟汤帮助$/.test(t);
}

function isEndCommand(content) {
  const t = (content || '').trim();
  return /^海龟汤\s*结束/.test(t) || /^结束海龟汤/.test(t);
}

function isRevealCommand(content) {
  const t = (content || '').trim();
  return /^海龟汤\s*揭秘/.test(t) || /^海龟汤\s*汤底/.test(t) || /^海龟汤\s*公布/.test(t);
}

function isStartAICommand(content) {
  const t = (content || '').trim();
  return /^海龟汤\s*(AI|ai|生成|现场)/.test(t);
}

/** 海龟汤题库 或 海龟汤题库 3（0-based 或 1-based？用 1-based 对用户友好） */
function parsePresetStart(content) {
  const t = (content || '').trim();
  const m = t.match(/^海龟汤\s*题库\s*(\d+)\s*$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= PRESETS.length) {
      return { useAI: false, presetIndex: n - 1 };
    }
    return { useAI: false, invalidIndex: true };
  }
  if (/^海龟汤\s*题库\s*$/.test(t)) {
    return { useAI: false, listOnly: true };
  }
  return null;
}

function isBareStartCommand(content) {
  const t = (content || '').trim();
  if (/^海龟汤\s*帮助/.test(t)) return false;
  if (/^海龟汤\s*结束/.test(t)) return false;
  if (/^海龟汤\s*揭秘/.test(t)) return false;
  if (/^海龟汤\s*汤底/.test(t)) return false;
  if (/^海龟汤\s*问/.test(t)) return false;
  if (/^海龟汤\s*猜/.test(t)) return false;
  if (/^汤问/.test(t)) return false;
  if (parsePresetStart(t)) return false;
  return /^海龟汤\s*$/.test(t) || /^海龟汤\s*开始\s*$/.test(t) || /^开海龟汤\s*$/.test(t);
}

function parseQuestion(content) {
  const t = (content || '').trim();
  let m = t.match(/^海龟汤\s*问\s*[：:]?\s*(.+)$/);
  if (m) return m[1].trim();
  m = t.match(/^汤问\s*[：:]?\s*(.+)$/);
  if (m) return m[1].trim();
  return null;
}

function parseGuess(content) {
  const t = (content || '').trim();
  const m = t.match(/^海龟汤\s*猜\s*[：:]?\s*(.+)$/);
  return m ? m[1].trim() : null;
}

function isTurtleSoupCommand(content) {
  if (!content) return false;
  const t = content.trim();
  return (
    /^海龟汤/.test(t) ||
    /^汤问/.test(t) ||
    /^开海龟汤/.test(t) ||
    /^结束海龟汤/.test(t)
  );
}

async function generatePuzzleByAI() {
  const system = `你是海龟汤出题人。请原创一道情境猜谜（汤面离奇、谜底自洽、无血腥色情）。
必须只输出一行合法 JSON，不要 markdown，不要其它文字：
{"surface":"汤面60-150字","bottom":"谜底完整说明80-220字","title":"四字以内标题"}`;

  const raw = await quenBot.callQuenAPI('请出一道海龟汤。', [], {
    systemPrompt: system,
    timeoutMs: 90000,
    maxTokens: 1200,
    temperature: 0.85
  });

  if (typeof raw === 'string' && raw.includes('配置不完整')) {
    return { error: '通义未配置，已改用题库随机题。' };
  }

  let text = raw.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) text = jsonMatch[0];
  try {
    const o = JSON.parse(text);
    if (o.surface && o.bottom) {
      return {
        surface: String(o.surface).trim(),
        bottom: String(o.bottom).trim(),
        title: (o.title && String(o.title).trim()) || 'AI 命题'
      };
    }
  } catch (_) {}
  return { error: 'AI 出题格式异常，已改用题库。' };
}

async function answerQuestionAI(surface, bottom, question) {
  const system = `你是海龟汤主持人，掌握完整谜底（不可泄露）。
【汤面】
${surface}
【汤底】（保密）
${bottom}

规则：玩家用封闭问题提问。你只输出一个字，只能是以下之一：
是、否、无关、不重要
其中「不重要」表示问题无效、无法据此判断、或不是是非题。
禁止输出其它字、禁止解释。`;

  const raw = await quenBot.callQuenAPI(`玩家问：${question}`, [], {
    systemPrompt: system,
    timeoutMs: 60000,
    maxTokens: 32,
    temperature: 0.25
  });

  if (typeof raw === 'string' && raw.includes('配置不完整')) {
    throw new Error('通义未配置');
  }

  let a = (raw || '').trim().replace(/[\s。，,]+/g, '');
  if (a.startsWith('是')) return '是';
  if (a.startsWith('否')) return '否';
  if (a.includes('无关')) return '无关';
  if (a.includes('不重要')) return '不重要';
  if (a.includes('对')) return '是';
  if (a.includes('不') && a.length <= 3) return '否';
  return '不重要';
}

async function judgeGuessAI(surface, bottom, guess) {
  const system = `你是海龟汤主持人。
【汤面】${surface}
【汤底】${bottom}
玩家猜测：${guess}

只输出第一行一个词：对、接近、还不对
「对」= 核心因果已与汤底一致；「接近」= 关键部分对但缺细节；「还不对」= 明显不符。
第二行可选：不超过20字的提示（不要泄露汤底原句）。`;

  const raw = await quenBot.callQuenAPI('请判断猜测。', [], {
    systemPrompt: system,
    timeoutMs: 60000,
    maxTokens: 120,
    temperature: 0.35
  });

  if (typeof raw === 'string' && raw.includes('配置不完整')) {
    throw new Error('通义未配置');
  }

  const lines = (raw || '').trim().split(/\r?\n/).filter(Boolean);
  const first = (lines[0] || '').trim();
  let verdict = '还不对';
  if (first.includes('对') && !first.includes('不') && !first.includes('接近')) verdict = '对';
  else if (first.includes('接近')) verdict = '接近';
  else if (first.startsWith('对')) verdict = '对';
  const hint = lines[1] ? lines[1].trim() : '';
  return { verdict, hint };
}

function buildHelpMessage() {
  const list = PRESETS.map((p, i) => `${i + 1}. ${p.title}`).join('\n');
  return `🐢【海龟汤】玩法说明

汤面公布后，大家用「是非题」推理真相。
提问格式：海龟汤问 他是不是自杀？
或简写：汤问 和天气有关吗？

主持人（通义）只答四字之一：是 / 否 / 无关 / 不重要

其它指令：
• 海龟汤 — 随机从题库开一局
• 海龟汤 AI — 通义现场生成一题（需配置 QUEN）
• 海龟汤题库 — 查看题库编号
• 海龟汤题库 5 — 指定第 5 题开局
• 海龟汤猜 你的推理…… — 判断是否接近真相
• 海龟汤揭秘 — 公布汤底并结束
• 海龟汤结束 — 直接结束不公布
• 海龟汤帮助 — 本说明

当前题库（${PRESETS.length} 道）：
${list}`;
}

function buildPresetListMessage() {
  const lines = PRESETS.map((p, i) => `${i + 1}. ${p.title} — ${p.surface.slice(0, 36)}…`);
  return `🐢【海龟汤题库】共 ${PRESETS.length} 道，发送「海龟汤题库 n」开局（n 为编号）。\n\n${lines.join('\n')}`;
}

/**
 * @returns {{ success: boolean, message?: string, game?: object }}
 */
function startGame(groupId, userId, username, options = {}) {
  endGame(groupId);

  let surface;
  let bottom;
  let title;
  let source = 'preset';

  if (options.presetIndex != null && options.presetIndex >= 0 && options.presetIndex < PRESETS.length) {
    const p = PRESETS[options.presetIndex];
    title = p.title;
    surface = p.surface;
    bottom = p.bottom;
  } else {
    const p = pickPreset();
    title = p.title;
    surface = p.surface;
    bottom = p.bottom;
    source = 'preset';
  }

  const game = {
    groupId,
    startedBy: userId,
    starterName: username,
    startTime: Date.now(),
    phase: 'playing',
    title,
    surface,
    bottom,
    source,
    presetIndex: options.presetIndex,
    questionCount: 0,
    log: []
  };

  gameStates.set(groupId, game);

  return {
    success: true,
    game,
    message:
      `🐢【海龟汤·开局】「${title}」\n\n📜 汤面：\n${surface}\n\n——\n请用「海龟汤问 …」或「汤问 …」提问（封闭题）。\n想猜真相可发「海龟汤猜 …」；放弃可「海龟汤揭秘」或「海龟汤结束」。`
  };
}

function startGameFromAI(groupId, userId, username, payload) {
  endGame(groupId);
  const game = {
    groupId,
    startedBy: userId,
    starterName: username,
    startTime: Date.now(),
    phase: 'playing',
    title: payload.title,
    surface: payload.surface,
    bottom: payload.bottom,
    source: 'ai',
    questionCount: 0,
    log: []
  };
  gameStates.set(groupId, game);
  return {
    success: true,
    game,
    message: `🐢【海龟汤·AI 命题】「${payload.title}」\n\n📜 汤面：\n${payload.surface}\n\n——\n请用「海龟汤问 …」提问；「海龟汤猜 …」验推理；「海龟汤揭秘」公布汤底。`
  };
}

function formatReveal(game) {
  return `🐢【海龟汤·揭秘】「${game.title}」\n\n📜 汤面：\n${game.surface}\n\n🔑 汤底：\n${game.bottom}\n\n——\n本局已结束。发送「海龟汤」可再开一局。`;
}

function formatStatus(game) {
  const recent = game.log.slice(-6).map((x) => `问：${x.q}\n答：${x.a}`);
  return `🐢【本局进度】「${game.title}」\n已提问 ${game.questionCount} 次\n\n${recent.join('\n\n') || '（还没有提问）'}`;
}

module.exports = {
  PRESETS,
  TURTLE_SOUP_HALL_KEY,
  getGame,
  isActive,
  endGame,
  setGameTimeout,
  isHelpCommand,
  isEndCommand,
  isRevealCommand,
  isStartAICommand,
  isBareStartCommand,
  parsePresetStart,
  parseQuestion,
  parseGuess,
  isTurtleSoupCommand,
  generatePuzzleByAI,
  answerQuestionAI,
  judgeGuessAI,
  buildHelpMessage,
  buildPresetListMessage,
  startGame,
  startGameFromAI,
  formatReveal,
  formatStatus,
  MAX_QUESTIONS
};
