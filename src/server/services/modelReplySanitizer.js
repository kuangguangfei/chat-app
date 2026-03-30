/**
 * 模型回复清洗：部分模型会把推理/思考与正文混在同一字符串里。
 * 提示词要求模型在正文前使用固定分隔符；此处从字符串末尾方向查找「最后一次出现」的分隔标记，
 * 取该标记之后的部分作为用户可见正文（从后往前对齐：正文通常在段末）。
 */

/** 追加到各机器人 system 提示末尾，约束输出结构 */
const REPLY_FORMAT_SYSTEM_APPEND = `

【输出格式（必须遵守）】若你需要先推理或打草稿，请写在前面；用户可见的最终回答之前，必须单独占一行写分隔符「---BEGIN_REPLY---」（整串连续、勿拆成多行，该行前后不要多加单独的「---」行），然后换行再写正文。正文之后不要再写推理、草稿或「综上所述」类分析。若本题无需推理，可直接回答，不必写分隔符。`;

/** 从后往前匹配：取最后一次出现的标记之后的内容（含常见模型自发使用的标记） */
const REPLY_BODY_MARKERS = [
  '---BEGIN_REPLY---',
  '---REPLY---',
  '<<<REPLY>>>',
  '【正文】',
  '【回答】',
  '【最终回复】',
  '### 正文',
  '### 回答',
  '## 正文',
  '## 回答',
  'Final answer:',
  'Final Answer:',
  'Reply:'
];

/**
 * 模型常把「---BEGIN_REPLY---」拆成「---」换行「BEGIN_REPLY---」等，先合并再按精确标记查找。
 * @param {string} s
 * @returns {string}
 */
function normalizeSplitBeginReplyMarkers(s) {
  let t = s;
  // --- 与 BEGIN_REPLY--- 被换行拆开（含中间空行）
  t = t.replace(/---\s*(?:\r?\n\s*)+BEGIN_REPLY---/gi, '---BEGIN_REPLY---');
  // 同一行内插入空格：--- BEGIN_REPLY ---
  t = t.replace(/---\s+BEGIN_REPLY\s+---/gi, '---BEGIN_REPLY---');
  // 「---」独占一行后紧跟「---BEGIN_REPLY---」易重复，去掉仅含横线的孤立行（保留已合并的标记）
  t = t.replace(/(?:^|\r?\n)\s*---\s*(?=\r?\n\s*---BEGIN_REPLY---)/g, '\n');
  return t;
}

/**
 * @param {string|null|undefined} raw
 * @returns {string}
 */
function extractUserVisibleReply(raw) {
  if (raw == null || typeof raw !== 'string') {
    return '';
  }
  let s = raw.replace(/\uFEFF/g, '').trim();
  if (!s) return '';

  s = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  s = normalizeSplitBeginReplyMarkers(s);

  let bestIdx = -1;
  let bestLen = 0;
  for (const m of REPLY_BODY_MARKERS) {
    const idx = s.lastIndexOf(m);
    if (idx > bestIdx) {
      bestIdx = idx;
      bestLen = m.length;
    }
  }

  if (bestIdx >= 0) {
    const tail = s.slice(bestIdx + bestLen).replace(/^\s*\n+/, '').trim();
    if (tail.length > 0) {
      return tail;
    }
  }

  return s.trim();
}

module.exports = {
  REPLY_FORMAT_SYSTEM_APPEND,
  REPLY_BODY_MARKERS,
  extractUserVisibleReply
};
