'use strict';

/**
 * 与 public/js/app.js 中 CHAT_MAGIC_RULES 保持一致（服务端据此写入 message.magicEffect）
 */
const CHAT_MAGIC_RULES = [
  { keys: ['我想你了', '好想你', '想你了', '我爱你', '爱你', 'i miss you', 'miss you', 'i love you', 'love you'], effect: 'hearts' },
  { keys: ['新年快乐', '新春快乐', 'happy new year', 'merry christmas', '圣诞快乐', '圣诞节快乐', 'christmas'], effect: 'festival' },
  { keys: ['谢谢', '感谢', 'thanks', 'thank you', 'thankyou'], effect: 'thanks' },
  { keys: ['666', '六六六', '牛逼', '太牛了', '好牛', '太nb', '真nb', '很nb'], effect: 'golden_flash' },
  { keys: ['生日快乐', 'happy birthday', '生辰快乐', 'birthday'], effect: 'confetti' },
  { keys: ['恭喜', '祝贺', 'congrats', 'congratulations'], effect: 'confettiGold' },
  { keys: ['晚安', '晚安啦', 'good night'], effect: 'stars' },
  { keys: ['早安', '早上好', 'good morning'], effect: 'dawn' },
  { keys: ['加油', '冲冲冲', '你可以的', 'fighting', '别放弃'], effect: 'cheer' },
  { keys: ['哈哈哈', '哈哈哈哈', '笑死', 'lol', 'lmao', 'hhhhh'], effect: 'laugh' }
];

function deriveChatMagicEffect(text) {
  if (!text || typeof text !== 'string') return null;
  const t = text.trim().toLowerCase();
  if (!t) return null;
  for (let i = 0; i < CHAT_MAGIC_RULES.length; i++) {
    const rule = CHAT_MAGIC_RULES[i];
    for (let j = 0; j < rule.keys.length; j++) {
      if (t.includes(rule.keys[j].toLowerCase())) return rule.effect;
    }
  }
  return null;
}

module.exports = { deriveChatMagicEffect, CHAT_MAGIC_RULES };
