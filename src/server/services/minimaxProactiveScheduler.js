'use strict';

const minimaxBot = require('./minimaxBot');

const CHINA_TZ = 'Asia/Shanghai';
const TICK_MS = parseInt(process.env.MINIMAX_PROACTIVE_TICK_MS || '600000', 10); // 默认 10 分钟
const BATCH_MAX = parseInt(process.env.MINIMAX_PROACTIVE_BATCH_MAX || '6', 10);
const BETWEEN_USER_DELAY_MS = parseInt(process.env.MINIMAX_PROACTIVE_DELAY_MS || '2000', 10);

function getChinaYmdAndHour() {
  const d = new Date();
  const sv = d.toLocaleString('sv-SE', { timeZone: CHINA_TZ });
  const [datePart, timePart] = sv.split(' ');
  const hour = parseInt((timePart || '0').split(':')[0], 10) || 0;
  return { ymd: datePart, hour };
}

function hourInWindow(hour, startHour, endHour) {
  const sh = Number(startHour);
  const eh = Number(endHour);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return false;
  if (sh < eh) return hour >= sh && hour < eh;
  if (sh > eh) return hour >= sh || hour < eh;
  return false;
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * @param {import('socket.io').Server} io
 * @param {*} deps readData, writeData, USERS_FILE, FRIENDS_FILE, MESSAGES_FILE, OFFLINE_MESSAGES_FILE, onlineUsers
 */
function startMinimaxProactiveScheduler(io, deps) {
  let ticking = false;

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const { ymd, hour } = getChinaYmdAndHour();
      const users = deps.readData(deps.USERS_FILE);
      const candidates = [];

      for (const u of Object.values(users)) {
        if (!u || u.isBot || !u.id) continue;
        const pref = u.minimaxProactive;
        if (!pref || !pref.enabled) continue;
        const startHour = pref.startHour != null ? pref.startHour : 20;
        const endHour = pref.endHour != null ? pref.endHour : 22;
        if (!hourInWindow(hour, startHour, endHour)) continue;
        if (u.minimaxProactiveSentYmd === ymd) continue;
        if (!deps.onlineUsers.has(u.id)) continue;
        if (!minimaxBot.isBotFriend(u.id, deps)) continue;
        candidates.push(u.id);
      }

      if (candidates.length === 0) return;

      shuffleInPlace(candidates);
      const picked = candidates.slice(0, Math.min(BATCH_MAX, candidates.length));
      console.log(`[MiniMaxProactive] tick ${ymd} ${hour}:h 候选 ${candidates.length}，本批 ${picked.length}`);

      for (const userId of picked) {
        const fresh = deps.readData(deps.USERS_FILE);
        const user = Object.values(fresh).find((x) => x.id === userId);
        if (!user || user.minimaxProactiveSentYmd === ymd) continue;
        if (!user.minimaxProactive || !user.minimaxProactive.enabled) continue;
        if (!deps.onlineUsers.has(userId)) continue;

        const line = await minimaxBot.generateProactiveInspirationLine();
        const body = `💡「灵感速递」你订阅的 MiniMax 推送（每天最多 1 条）\n\n${line}`;
        await minimaxBot.sendPrivateBotReply(userId, body, { ...deps, io }, {});

        const again = deps.readData(deps.USERS_FILE);
        const u2 = Object.values(again).find((x) => x.id === userId);
        if (u2) {
          u2.minimaxProactiveSentYmd = ymd;
          deps.writeData(deps.USERS_FILE, again);
        }

        await new Promise((r) => setTimeout(r, BETWEEN_USER_DELAY_MS));
      }
    } catch (e) {
      console.error('[MiniMaxProactive] tick error:', e);
    } finally {
      ticking = false;
    }
  }

  setInterval(tick, TICK_MS);
  setTimeout(tick, 15000);
  console.log(
    `[MiniMaxProactive] 已启动：每 ${TICK_MS / 60000} 分钟检查，每批最多 ${BATCH_MAX} 人，北京时间窗口，需已加 MiniMax 好友`
  );
}

module.exports = { startMinimaxProactiveScheduler, getChinaYmdAndHour, hourInWindow };
