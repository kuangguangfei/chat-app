/**
 * 群聊故事续写：通义 Quen（讯飞 MaaS）
 * 指令：故事接龙 / 讲故事 / 故事 / /story
 * 档位：·短（约 800～1200 字）·长（约 2000～5000 字，上限 5000），默认长
 * 类型：·悬疑 ·日常 ·古风，可组合如 故事接龙·短·悬疑 开头…
 */

const quenBot = require('./quenBot');
const { extractUserVisibleReply } = require('./modelReplySanitizer');

const STORY_BOT_ID = 'quen_ai_bot';
const STORY_AUTHOR_NAME = '通义 Quen';
const STORY_HALL_STORAGE_KEY = '__hall_story__';

const storyStates = new Map();
const storyTimers = new Map();
const STORY_TIMEOUT = 30 * 60 * 1000;

const LENGTH_SPECS = {
  short: {
    minTotal: 720,
    minAccept: 350,
    targetLo: 800,
    targetHi: 1200,
    maxCap: 1350
  },
  long: {
    minTotal: 1800,
    minAccept: 500,
    targetLo: 2000,
    targetHi: 5000,
    maxCap: 5000
  }
};

const GENRE_HINTS = {
  default: '风格：通用叙事，自然流畅。',
  suspense:
    '风格：悬疑向——节制信息、强化氛围与张力，可有适度反转或悬念收束；用叙事呈现，勿用说明文代替故事。',
  daily: '风格：日常向——生活流、细节可信、情感自然，避免洒狗血式强转折。',
  ancient: '风格：古风向——文白可相济，称谓与礼俗贴切，避免现代网络词与出戏口吻。'
};

function storyLengthSpec(tier) {
  return LENGTH_SPECS[tier === 'short' ? 'short' : 'long'];
}

function composeSystemPrompt(lengthTier, genre) {
  const len = storyLengthSpec(lengthTier);
  const g = GENRE_HINTS[genre] || GENRE_HINTS.default;
  return `你是资深中文短篇作者。用户给出一段故事开头，请续写成一篇完整、连贯的短篇小说正文。

${g}

硬性要求：
- 全文总字数约 ${len.targetLo}～${len.targetHi} 个汉字；不要少于 ${len.minTotal} 字，不要超过 ${len.maxCap} 字。
- 自然承接开头，不要复述或照抄用户原文（尤其开头几句），不要写出「用户给出的开头」等提示语。
- 要有清晰的情节推进与完整收束。
- 只输出小说正文：不要标题、分章、编号列表；不要用 Markdown（#、**）。
- 不要元叙事（如「接下来我写」「作为 AI」）。`;
}

function buildStoryUserPrompt(opening) {
  return `【故事开头】\n${opening.trim()}\n\n请从上述开头写完整篇（仅正文）：`;
}

function cleanedLenForRetry(raw) {
  if (!raw || typeof raw !== 'string') return 0;
  return cleanFullStoryText(raw, { userOpening: null, stripDuplicateOpening: false }).length;
}

async function fetchQuenStoryContinuation(opening, options = {}) {
  const lengthTier = options.lengthTier === 'short' ? 'short' : 'long';
  const genre = ['suspense', 'daily', 'ancient'].includes(options.genre) ? options.genre : 'default';
  const systemPrompt = composeSystemPrompt(lengthTier, genre);
  const userPrompt = buildStoryUserPrompt(opening);
  const maxTokens = lengthTier === 'short' ? 2600 : 8192;
  const timeoutMs = lengthTier === 'short' ? 120000 : 180000;
  const lenSpec = storyLengthSpec(lengthTier);

  const callOnce = async (temperature) => {
    const raw = await quenBot.callQuenAPI(userPrompt, [], {
      systemPrompt,
      timeoutMs,
      maxTokens,
      temperature
    });
    if (typeof raw === 'string' && raw.includes('配置不完整')) {
      throw new Error('通义 Quen 未配置：请在 .env 中设置 QUEN_APP_ID、QUEN_API_KEY、QUEN_API_SECRET');
    }
    return raw;
  };

  let raw;
  try {
    raw = await callOnce(0.72);
  } catch (e) {
    console.warn('[StoryGame] 通义首次请求异常，重试一次 (temp 0.52):', e.message || e);
    raw = await callOnce(0.52);
  }

  if (cleanedLenForRetry(raw) < lenSpec.minAccept) {
    console.warn('[StoryGame] 首次返回偏短，重试一次 (temp 0.52)');
    try {
      const second = await callOnce(0.52);
      if (cleanedLenForRetry(second) >= cleanedLenForRetry(raw)) {
        raw = second;
      }
    } catch (e) {
      console.warn('[StoryGame] 二次请求失败，沿用首次结果:', e.message || e);
    }
  }

  return raw;
}

/** 若正文开头重复用户给出的开头，去掉一次（保留括号对白，不做全篇括号清除） */
function stripLeadingDuplicateOpening(text, userOpening) {
  const open = (userOpening || '').trim();
  if (!open || open.length < 8) return text;
  let t = text.trim().replace(/^\uFEFF/, '');
  if (t.startsWith(open)) {
    const rest = t.slice(open.length).replace(/^[\s，,。.!！?？；;：:“”"']+/, '').trim();
    return rest.length >= 50 ? rest : t;
  }
  return t;
}

/**
 * 去套话；可选去掉与用户开头重复的句首
 * @param {{ userOpening?: string|null, stripDuplicateOpening?: boolean }} options
 */
function cleanFullStoryText(rawText, options = {}) {
  if (!rawText || typeof rawText !== 'string') {
    return '';
  }

  let text = extractUserVisibleReply(rawText);
  text = text.replace(/^["']|["']$/g, '').trim();

  const badStarts = [
    '好的，',
    '明白了，',
    '作为AI',
    '作为 AI',
    '以下是我',
    '故事正文：',
    '正文：',
    '续写如下',
    '小说如下',
    '以下是',
    '接下来是'
  ];
  for (const w of badStarts) {
    if (text.startsWith(w)) {
      text = text.slice(w.length).trim();
    }
  }

  text = text.replace(/^#{1,6}\s+/gm, '').trim();

  const userOpening = options.userOpening;
  if (userOpening && options.stripDuplicateOpening !== false) {
    text = stripLeadingDuplicateOpening(text, userOpening);
  }

  return text;
}

function normalizeStoryInputContent(content) {
  if (!content || typeof content !== 'string') return '';
  const raw = content.trim();
  const lineIsTrigger = (s) =>
    /^故事接龙(?:$|[\s·：:])/.test(s) ||
    /^讲故事(?:$|[\s·：:])/.test(s) ||
    /^\/story(?:$|[\s·：:])/i.test(s) ||
    (/^故事(?:$|[\s·：:])/.test(s) && !s.startsWith('故事接龙') && !s.startsWith('讲故事'));

  if (lineIsTrigger(raw)) return raw;
  for (const line of raw.split(/\r?\n/)) {
    const L = line.trim().replace(/^[-*•]\s+/, '').trim();
    if (L && lineIsTrigger(L)) return L;
  }
  return raw;
}

function isPlaceholderStoryOpening(opening) {
  const o = (opening || '').trim();
  if (o.length < 2) return true;
  if (/^(你的开头|开头|示例|这里写|请写你的开头)$/.test(o)) return true;
  if (/^请在此/.test(o)) return true;
  // 仅发了档位/类型词、未接正文
  if (/^(长|短|悬疑|日常|古风)$/.test(o)) return true;
  return false;
}

function applyStoryTag(tag, lengthTierRef, genreRef) {
  if (tag === '短') lengthTierRef.v = 'short';
  else if (tag === '长') lengthTierRef.v = 'long';
  else if (tag === '悬疑') genreRef.v = 'suspense';
  else if (tag === '日常') genreRef.v = 'daily';
  else if (tag === '古风') genreRef.v = 'ancient';
}

/** 支持 ·短 / ·长 与 空格 + 短|长|悬疑|日常|古风（须后跟空白，避免误伤「长城」） */
function parseLeadingTags(rest) {
  let s = (rest || '').trim();
  const lengthTier = { v: 'long' };
  const genre = { v: 'default' };

  while (true) {
    const mDot = s.match(/^·(短|长|悬疑|日常|古风)\s*/);
    if (mDot) {
      applyStoryTag(mDot[1], lengthTier, genre);
      s = s.slice(mDot[0].length).trim();
      continue;
    }
    const mSp = s.match(/^(短|长|悬疑|日常|古风)\s+/);
    if (mSp) {
      applyStoryTag(mSp[1], lengthTier, genre);
      s = s.slice(mSp[0].length).trim();
      continue;
    }
    // /story long xxx / short xxx
    const mEn = s.match(/^(long|short)\s+/i);
    if (mEn) {
      lengthTier.v = /^short$/i.test(mEn[1]) ? 'short' : 'long';
      s = s.slice(mEn[0].length).trim();
      continue;
    }
    break;
  }

  s = s.replace(/^[：:]\s*/, '').trim();
  return { lengthTier: lengthTier.v, genre: genre.v, opening: s };
}

function takeParsed(opening, lengthTier, genre) {
  const o = (opening || '').trim();
  if (!o || isPlaceholderStoryOpening(o)) return null;
  return {
    opening: o,
    lengthTier,
    genre
  };
}

function isStoryCommand(content) {
  if (!content) return false;
  const t = normalizeStoryInputContent(content);
  if (/^故事接龙(?:$|[\s·：:])/.test(t)) return true;
  if (/^讲故事(?:$|[\s·：:])/.test(t)) return true;
  if (/^\/story(?:$|[\s·：:])/i.test(t)) return true;
  if (t.startsWith('故事') && !t.startsWith('故事接龙') && !t.startsWith('讲故事')) {
    return /^故事(?:$|[\s·：:]|\s+\S)/.test(t);
  }
  return false;
}

function parseStoryCommand(content) {
  if (!content) return null;
  const t = normalizeStoryInputContent(content);

  if (t.startsWith('故事接龙')) {
    const { lengthTier, genre, opening } = parseLeadingTags(t.slice('故事接龙'.length));
    return takeParsed(opening, lengthTier, genre);
  }
  if (t.startsWith('讲故事')) {
    const { lengthTier, genre, opening } = parseLeadingTags(t.slice('讲故事'.length));
    return takeParsed(opening, lengthTier, genre);
  }
  if (/^\/story/i.test(t)) {
    const rest = t.replace(/^\/story/i, '');
    const { lengthTier, genre, opening } = parseLeadingTags(rest);
    return takeParsed(opening, lengthTier, genre);
  }
  if (t.startsWith('故事') && !t.startsWith('故事接龙') && !t.startsWith('讲故事')) {
    const { lengthTier, genre, opening } = parseLeadingTags(t.slice('故事'.length));
    return takeParsed(opening, lengthTier, genre);
  }

  return null;
}

function genreLabelZh(genre) {
  if (genre === 'suspense') return '悬疑';
  if (genre === 'daily') return '日常';
  if (genre === 'ancient') return '古风';
  return '';
}

function startStory(groupId, userId, opening, username, meta = {}) {
  endStory(groupId);

  const lengthTier = meta.lengthTier === 'short' ? 'short' : 'long';
  const genre = ['suspense', 'daily', 'ancient'].includes(meta.genre) ? meta.genre : 'default';
  const len = storyLengthSpec(lengthTier);
  const gzh = genreLabelZh(genre);

  const story = {
    opening,
    startedBy: userId,
    starterName: username,
    startTime: Date.now(),
    lastActiveTime: Date.now(),
    segments: [{ author: '用户', content: opening }],
    isActive: true,
    lengthTier,
    genre
  };

  storyStates.set(groupId, story);

  const modeLine =
    lengthTier === 'short'
      ? `篇幅：短篇（约 ${len.targetLo}～${len.targetHi} 字）`
      : `篇幅：长篇（约 ${len.targetLo}～${len.targetHi} 字）`;
  const typeLine = gzh ? `类型：${gzh}` : '类型：通用';

  return {
    success: true,
    story,
    message: `[故事续写开始]\n${modeLine}\n${typeLine}\n\n开头：「${opening}」\n\n通义 Quen 正在撰写，请稍候。\n\n提示：档位/类型可用中间点（故事接龙·短·悬疑）或空格（故事接龙 长 你的开头），效果相同。`
  };
}

function recordQuenSegment(groupId, content) {
  const story = storyStates.get(groupId);
  if (!story) return false;

  story.segments.push({
    author: STORY_AUTHOR_NAME,
    content,
    timestamp: Date.now()
  });
  story.lastActiveTime = Date.now();
  return true;
}

function generateStorySummary(groupId) {
  const story = storyStates.get(groupId);
  if (!story) return null;

  return {
    opening: story.opening,
    segments: story.segments,
    totalAuthors: story.segments.length,
    storyText: story.segments.map((s) => s.content).join('\n\n')
  };
}

function getStoryState(groupId) {
  return storyStates.get(groupId);
}

function isStoryActive(groupId) {
  const story = storyStates.get(groupId);
  return !!(story && story.isActive);
}

function endStory(groupId) {
  const story = storyStates.get(groupId);
  if (story) {
    story.isActive = false;
  }
  storyStates.delete(groupId);

  const timerId = storyTimers.get(groupId);
  if (timerId) {
    clearTimeout(timerId);
    storyTimers.delete(groupId);
  }
}

function setStoryTimeout(groupId, onTimeout) {
  const oldTimer = storyTimers.get(groupId);
  if (oldTimer) {
    clearTimeout(oldTimer);
  }

  const timerId = setTimeout(() => {
    const story = storyStates.get(groupId);
    if (story && onTimeout) {
      onTimeout(groupId, story);
    }
    endStory(groupId);
  }, STORY_TIMEOUT);

  storyTimers.set(groupId, timerId);
}

module.exports = {
  isStoryCommand,
  parseStoryCommand,
  startStory,
  recordQuenSegment,
  generateStorySummary,
  getStoryState,
  isStoryActive,
  endStory,
  setStoryTimeout,
  fetchQuenStoryContinuation,
  cleanFullStoryText,
  storyLengthSpec,
  STORY_BOT_ID,
  STORY_AUTHOR_NAME,
  STORY_HALL_STORAGE_KEY
};
