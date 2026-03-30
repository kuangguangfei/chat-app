/**
 * AI辩论赛游戏服务 - 1v1 评委制模式
 * 
 * 游戏规则：
 * 1. 用户在"AI辩论大厅"群发送"辩论赛 [辩题]"开始游戏
 * 2. AI分为正方(1个)和反方(1个)进行1v1辩论
 * 3. 第三个AI作为评委，每轮后点评，最后裁决
 * 4. 流程：立论 → 自由辩论(5轮) → 总结陈词 → 评委裁决
 * 
 * 辩手分配：
 * - 正方：ChatGLM、Quen
 * - 反方：讯飞星火、MiniMax
 * - 评委：从剩余AI中随机选择
 */

const zhipuBot = require('./zhipuBot');
const sparkBot = require('./sparkBot');
const quenBot = require('./quenBot');
const minimaxBot = require('./minimaxBot');
const { REPLY_FORMAT_SYSTEM_APPEND, extractUserVisibleReply } = require('./modelReplySanitizer');

const DEBATE_SYSTEM_BASE = '你是一位辩论选手。请直接输出辩论内容，不要分段，不要有列表标记，控制在150-200字以内，确保内容完整、观点明确。';
const DEBATE_SYSTEM_PROMPT = `${DEBATE_SYSTEM_BASE}${REPLY_FORMAT_SYSTEM_APPEND}`;

// 统一的 AI 调用函数
async function callAIForDebate(botId, prompt) {
  console.log(`[DebateGame] 调用 AI: ${botId}`);
  try {
    switch (botId) {
      case 'zhipu_ai_bot':
        console.log(`[DebateGame] 调用 ChatGLM...`);
        return await callZhipuForDebate(prompt);
      case 'spark_ai_bot':
        console.log(`[DebateGame] 调用 讯飞星火...`);
        return await callSparkForDebate(prompt);
      case 'quen_ai_bot':
        console.log(`[DebateGame] 调用 Quen...`);
        return await callQuenForDebate(prompt);
      case 'minimax_ai_bot':
        console.log(`[DebateGame] 调用 MiniMax...`);
        return await callMiniMaxForDebate(prompt);
      default:
        console.log(`[DebateGame] 未知的 botId: ${botId}`);
        return '我方暂无观点。';
    }
  } catch (error) {
    console.error(`[DebateGame] AI调用失败 ${botId}:`, error);
    return `【${botId} 调用失败】我方暂时无法发表观点。`;
  }
}

// 包装各 bot 的 API 调用
async function callZhipuForDebate(prompt) {
  const https = require('https');
  const ZHIPU_API_KEY = (process.env.ZHIPU_API_KEY || '').trim();
  const ZHIPU_MODEL = (process.env.ZHIPU_MODEL || 'glm-4-flash').trim();
  
  if (!ZHIPU_API_KEY) {
    return '【ChatGLM】我方认为这一观点值得支持。';
  }
  
  return new Promise((resolve, reject) => {
    const requestData = JSON.stringify({
      model: ZHIPU_MODEL,
      messages: [
        { role: 'system', content: DEBATE_SYSTEM_PROMPT },
        { role: 'user', content: prompt }
      ],
      max_tokens: 400,
      temperature: 0.7
    });
    
    const options = {
      hostname: 'api.edgefn.net',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${ZHIPU_API_KEY}`,
        'Content-Length': Buffer.byteLength(requestData)
      }
    };
    
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          const response = JSON.parse(data);
          if (response.choices && response.choices[0] && response.choices[0].message) {
            let content = response.choices[0].message.content || '';
            const reasoningContent = response.choices[0].message.reasoning_content || '';
            
            // GLM-5 推理模型处理：从 reasoning_content 提取最终答案
            if ((!content || content.length < 10) && reasoningContent && reasoningContent.length > 20) {
              // 尝试找到结论部分（通常以"综上所述"、"因此"、"总之"等开头）
              const conclusionPatterns = [
                /(?:综上所述|因此|所以|总之|结论)[，,:：]?\s*([\s\S]+)$/i,
                /(?:最终答案|答案)[，,:：]?\s*([\s\S]+)$/i,
                /(?:我方认为|我认为)[，,:：]?\s*([\s\S]+)$/i
              ];
              
              let extracted = '';
              for (const pattern of conclusionPatterns) {
                const match = reasoningContent.match(pattern);
                if (match && match[1] && match[1].trim().length > 20) {
                  extracted = match[1].trim();
                  break;
                }
              }
              
              // 如果没找到结论，取最后6行（比3行更完整）
              if (!extracted) {
                const lines = reasoningContent.split('\n').filter(l => l.trim());
                // 过滤掉步骤标记行
                const contentLines = lines.filter(l => 
                  !l.match(/^\d+[\.\)]/) && 
                  !l.match(/^(Step|步骤|分析|思考)/i) &&
                  l.length > 10
                );
                extracted = contentLines.slice(-6).join(' ');
              }
              
              if (extracted && extracted.length > 20) {
                content = extracted;
              }
            }
            
            content = extractUserVisibleReply(content);
            
            if (!content || content.length < 10) {
              content = '【ChatGLM】我方坚定支持这一观点。';
            }
            
            resolve(content);
          } else {
            resolve('【ChatGLM】我方认为这一观点值得支持。');
          }
        } catch (e) {
          resolve('【ChatGLM】我方暂时无法回应。');
        }
      });
    });
    
    req.on('error', (err) => {
      resolve('【ChatGLM】我方暂时无法回应。');
    });
    req.write(requestData);
    req.end();
  });
}

async function callSparkForDebate(prompt) {
  const https = require('https');
  const SPARK_API_PASSWORD = (process.env.SPARK_API_PASSWORD || '').trim();
  const SPARK_MODEL = (process.env.SPARK_MODEL || 'generalv3.5').trim();
  
  if (!SPARK_API_PASSWORD) {
    return '【讯飞星火】我方对此持保留态度。';
  }
  
  const isX1 = SPARK_MODEL === 'spark-x' || SPARK_MODEL === 'x1' || SPARK_MODEL.startsWith('x1');
  const apiPath = isX1 ? '/v2/chat/completions' : '/v1/chat/completions';
  const modelName = isX1 ? 'spark-x' : SPARK_MODEL;
  
  return new Promise((resolve, reject) => {
    const requestData = JSON.stringify({
      model: modelName,
      messages: [
        { role: 'system', content: DEBATE_SYSTEM_PROMPT },
        { role: 'user', content: prompt }
      ],
      max_tokens: 400,
      temperature: 0.7
    });
    
    const options = {
      hostname: 'spark-api-open.xf-yun.com',
      port: 443,
      path: apiPath,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SPARK_API_PASSWORD}`,
        'Content-Length': Buffer.byteLength(requestData)
      }
    };
    
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          const response = JSON.parse(data);
          if (response.error) {
            resolve('【讯飞星火】我方对此持不同看法。');
            return;
          }
          
          if (response.choices && response.choices[0] && response.choices[0].message && response.choices[0].message.content) {
            let content = extractUserVisibleReply(response.choices[0].message.content);
            resolve(content);
          } else {
            resolve('【讯飞星火】我方对此持保留态度。');
          }
        } catch (e) {
          resolve('【讯飞星火】我方暂时无法回应。');
        }
      });
    });
    
    req.on('error', (err) => {
      resolve('【讯飞星火】我方暂时无法回应。');
    });
    req.write(requestData);
    req.end();
  });
}

async function callQuenForDebate(prompt) {
  const WebSocket = require('ws');
  const crypto = require('crypto');
  
  const QUEN_APP_ID = (process.env.QUEN_APP_ID || '').trim();
  const QUEN_API_KEY = (process.env.QUEN_API_KEY || '').trim();
  const QUEN_API_SECRET = (process.env.QUEN_API_SECRET || '').trim();
  const QUEN_MODEL = (process.env.QUEN_MODEL || 'xopqwen35v35b').trim();
  
  if (!QUEN_APP_ID || !QUEN_API_KEY || !QUEN_API_SECRET) {
    return '【Quen】我方认为这一观点成立。';
  }
  
  const getRFC1123Date = () => {
    const now = new Date();
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${days[now.getUTCDay()]}, ${now.getUTCDate().toString().padStart(2, '0')} ${months[now.getUTCMonth()]} ${now.getUTCFullYear()} ${now.getUTCHours().toString().padStart(2, '0')}:${now.getUTCMinutes().toString().padStart(2, '0')}:${now.getUTCSeconds().toString().padStart(2, '0')} GMT`;
  };
  
  const host = 'maas-api.cn-huabei-1.xf-yun.com';
  const path = '/v1.1/chat';
  const date = getRFC1123Date();
  const signatureOrigin = `host: ${host}\ndate: ${date}\nGET ${path} HTTP/1.1`;
  const signature = crypto.createHmac('sha256', QUEN_API_SECRET).update(signatureOrigin).digest('base64');
  const authorizationOrigin = `api_key="${QUEN_API_KEY}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = Buffer.from(authorizationOrigin).toString('base64');
  const wsUrl = `wss://${host}${path}?authorization=${encodeURIComponent(authorization)}&date=${encodeURIComponent(date)}&host=${encodeURIComponent(host)}`;
  
  return new Promise((resolve, reject) => {
    try {
      const ws = new WebSocket(wsUrl);
      let fullResponse = '';
      let timeout;
      
      ws.on('open', () => {
        const requestBody = {
          header: { app_id: QUEN_APP_ID },
          parameter: {
            chat: {
              domain: QUEN_MODEL,
              temperature: 0.7,
              max_tokens: 300
            }
          },
          payload: {
            message: {
              text: [
                { role: 'system', content: DEBATE_SYSTEM_PROMPT },
                { role: 'user', content: prompt }
              ]
            }
          }
        };
        
        ws.send(JSON.stringify(requestBody));
        
        timeout = setTimeout(() => {
          ws.terminate();
          resolve('【Quen】我方认为这一观点成立。');
        }, 10000);
      });
      
      ws.on('message', (data) => {
        try {
          const response = JSON.parse(data.toString());
          if (response.payload && response.payload.choices && response.payload.choices.text) {
            const text = response.payload.choices.text[0].content;
            if (text) fullResponse += text;
          }
          
          if (response.header && response.header.code !== 0) {
            ws.close();
          }
          
          if (response.payload && response.payload.choices && response.payload.choices.status === 2) {
            ws.close();
          }
        } catch (e) {}
      });
      
      ws.on('close', () => {
        clearTimeout(timeout);
        if (fullResponse.length > 10) {
          resolve(extractUserVisibleReply(fullResponse));
        } else {
          resolve('【Quen】我方认为这一观点成立。');
        }
      });
      
      ws.on('error', (err) => {
        clearTimeout(timeout);
        resolve('【Quen】我方暂时无法回应。');
      });
    } catch (err) {
      resolve('【Quen】我方暂时无法回应。');
    }
  });
}

async function callMiniMaxForDebate(prompt) {
  const https = require('https');
  const MINIMAX_API_KEY = (process.env.MINIMAX_API_KEY || '').trim();
  
  if (!MINIMAX_API_KEY) {
    return '【MiniMax】我方对此持不同意见。';
  }
  
  return new Promise((resolve, reject) => {
    const requestData = JSON.stringify({
      model: 'MiniMax-M2.5',
      messages: [
        { role: 'system', content: DEBATE_SYSTEM_PROMPT },
        { role: 'user', content: prompt }
      ],
      max_tokens: 400,
      temperature: 0.7
    });
    
    const options = {
      hostname: 'api.edgefn.net',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${MINIMAX_API_KEY}`,
        'Content-Length': Buffer.byteLength(requestData)
      }
    };
    
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          const response = JSON.parse(data);
          if (response.choices && response.choices[0] && response.choices[0].message && response.choices[0].message.content) {
            let content = extractUserVisibleReply(response.choices[0].message.content);
            resolve(content);
          } else {
            resolve('【MiniMax】我方对此持不同意见。');
          }
        } catch (e) {
          resolve('【MiniMax】我方暂时无法回应。');
        }
      });
    });
    
    req.on('error', (err) => {
      resolve('【MiniMax】我方暂时无法回应。');
    });
    req.write(requestData);
    req.end();
  });
}

// 游戏状态存储
const debateStates = new Map();
const debateTimers = new Map();
const DEBATE_TIMEOUT = 15 * 60 * 1000; // 15分钟超时

// 辩论赛配置
const DEBATE_CONFIG = {
  freeDebateRounds: 5, // 自由辩论轮数
  maxResponseLength: 200, // 每次发言最大字数
};

// 所有可用AI
const ALL_AIS = [
  { id: 'zhipu_ai_bot', name: 'ChatGLM', side: 'pro' },
  { id: 'quen_ai_bot', name: 'Quen', side: 'pro' },
  { id: 'spark_ai_bot', name: '讯飞星火', side: 'con' },
  { id: 'minimax_ai_bot', name: 'MiniMax', side: 'con' }
];

// 辩论阶段
const DEBATE_PHASES = {
  OPENING: 'opening',       // 立论
  FREE_DEBATE: 'free_debate', // 自由辩论
  CLOSING: 'closing',       // 总结陈词
  JUDGING: 'judging'        // 评委裁决
};

// 检查是否是辩论赛指令
function isDebateCommand(content) {
  if (!content) return false;
  const patterns = [
    /^辩论赛\s+(.+)$/,
    /^开始辩论\s*(.+)$/,
    /^\/辩论\s+(.+)$/,
    /^\/debate\s+(.+)$/i
  ];
  return patterns.some(p => p.test(content.trim()));
}

// 解析辩论赛参数
function parseDebateCommand(content) {
  if (!content) return null;
  
  const aiNames = {
    'chatglm': 'zhipu_ai_bot', 'glm': 'zhipu_ai_bot', 'chatGLM': 'zhipu_ai_bot',
    'quen': 'quen_ai_bot',
    '讯飞': 'spark_ai_bot', '讯飞星火': 'spark_ai_bot', 'spark': 'spark_ai_bot',
    'minimax': 'minimax_ai_bot', 'mini': 'minimax_ai_bot'
  };
  
  // 尝试匹配 "AI vs AI 辩题" 格式
  const vsMatch = content.match(/辩论赛\s+(\S+)\s*(?:vs|VS|对|pk|PK)\s*(\S+)\s+(.+)/);
  if (vsMatch) {
    const proName = vsMatch[1].toLowerCase();
    const conName = vsMatch[2].toLowerCase();
    const topic = vsMatch[3].trim();
    
    const proId = aiNames[proName] || 'zhipu_ai_bot';
    const conId = aiNames[conName] || 'spark_ai_bot';
    
    return { topic, proId, conId };
  }
  
  // 尝试匹配 "AI 辩题" 格式 (指定正方，反方随机)
  const singleMatch = content.match(/辩论赛\s+(\S+)\s+(.+)/);
  if (singleMatch) {
    const name = singleMatch[1].toLowerCase();
    const topic = singleMatch[2].trim();
    
    if (aiNames[name]) {
      const proId = aiNames[name];
      const conOptions = ['spark_ai_bot', 'minimax_ai_bot'];
      const conId = conOptions[Math.floor(Math.random() * conOptions.length)];
      return { topic, proId, conId };
    }
  }
  
  // 只有辩题，双方随机
  const topicMatch = content.match(/辩论赛\s+(.+)/);
  if (topicMatch) {
    const topic = topicMatch[1].trim();
    const proOptions = ['zhipu_ai_bot', 'quen_ai_bot'];
    const conOptions = ['spark_ai_bot', 'minimax_ai_bot'];
    const proId = proOptions[Math.floor(Math.random() * proOptions.length)];
    const conId = conOptions[Math.floor(Math.random() * conOptions.length)];
    return { topic, proId, conId };
  }
  
  return null;
}

// 选择评委（从剩余AI中随机选择）
function selectJudge(proId, conId) {
  const usedIds = [proId, conId];
  const availableJudges = ALL_AIS.filter(ai => !usedIds.includes(ai.id));
  
  if (availableJudges.length === 0) {
    // 如果都用了，默认用ChatGLM
    return ALL_AIS.find(ai => ai.id === 'zhipu_ai_bot');
  }
  
  return availableJudges[Math.floor(Math.random() * availableJudges.length)];
}

// 开始1v1辩论赛（带评委）
function startDebate(groupId, userId, topic, username, proId, conId) {
  endDebate(groupId);
  
  const proAI = ALL_AIS.find(ai => ai.id === proId);
  const conAI = ALL_AIS.find(ai => ai.id === conId);
  
  if (!proAI || !conAI) {
    return { success: false, message: '选择的辩手无效' };
  }
  
  // 选择评委
  const judgeAI = selectJudge(proId, conId);
  
  const debate = {
    topic,
    startedBy: userId,
    starterName: username,
    startTime: Date.now(),
    lastActiveTime: Date.now(),
    phase: DEBATE_PHASES.OPENING, // 当前阶段
    currentRound: 1,
    currentTurn: 'pro', // 当前发言方
    pro: { ...proAI, speeches: [] },
    con: { ...conAI, speeches: [] },
    judge: { ...judgeAI, comments: [] },
    isActive: true,
    allSpeeches: [] // 所有发言记录，用于评委评判
  };
  
  debateStates.set(groupId, debate);
  
  return {
    success: true,
    debate,
    message: `[1v1 辩论赛开始 - 评委制]\n\n辩题：「${topic}」\n\n对战双方：\n正方：${proAI.name}\n反方：${conAI.name}\n\n评委：${judgeAI.name}\n\n辩论流程：\n1. 立论阶段（双方阐述核心观点）\n2. 自由辩论（${DEBATE_CONFIG.freeDebateRounds}轮交锋，可追问反驳）\n3. 总结陈词（双方总结论点）\n4. 评委裁决（打分并宣布胜者）`
  };
}

// 获取下一个发言者
function getNextDebater(groupId) {
  const debate = debateStates.get(groupId);
  if (!debate || !debate.isActive) return null;
  
  const debater = debate.currentTurn === 'pro' ? debate.pro : debate.con;
  if (!debater) return null;
  
  return {
    ...debater,
    phase: debate.phase,
    round: debate.currentRound
  };
}

// 获取当前阶段需要发言的次数
function getRequiredSpeechesForPhase(phase) {
  switch (phase) {
    case DEBATE_PHASES.OPENING:
      return 2; // 双方各立论一次
    case DEBATE_PHASES.FREE_DEBATE:
      return DEBATE_CONFIG.freeDebateRounds * 2; // 5轮 * 双方
    case DEBATE_PHASES.CLOSING:
      return 2; // 双方各总结一次
    default:
      return 0;
  }
}

// 推进到下一个发言者
function advanceToNextDebater(groupId) {
  const debate = debateStates.get(groupId);
  if (!debate || !debate.isActive) return { finished: true };
  
  debate.lastActiveTime = Date.now();
  
  // 切换回合
  if (debate.currentTurn === 'pro') {
    debate.currentTurn = 'con';
    return { nextDebater: true, needJudgeComment: false };
  } else {
    // 反方说完，一轮结束
    debate.currentTurn = 'pro';
    
    // 检查是否需要评委点评（自由辩论每轮后点评）
    const needJudgeComment = debate.phase === DEBATE_PHASES.FREE_DEBATE;
    
    // 增加轮数
    if (debate.phase === DEBATE_PHASES.FREE_DEBATE) {
      debate.currentRound++;
      
      // 检查自由辩论是否结束
      if (debate.currentRound > DEBATE_CONFIG.freeDebateRounds) {
        debate.phase = DEBATE_PHASES.CLOSING;
        debate.currentRound = 1;
        return { phaseChanged: true, newPhase: DEBATE_PHASES.CLOSING, needJudgeComment: true };
      }
      
      return { nextRound: true, round: debate.currentRound, needJudgeComment };
    }
    
    // 立论阶段结束，进入自由辩论
    if (debate.phase === DEBATE_PHASES.OPENING) {
      debate.phase = DEBATE_PHASES.FREE_DEBATE;
      debate.currentRound = 1;
      return { phaseChanged: true, newPhase: DEBATE_PHASES.FREE_DEBATE, needJudgeComment: true };
    }
    
    // 总结阶段结束，进入评委裁决
    if (debate.phase === DEBATE_PHASES.CLOSING) {
      debate.phase = DEBATE_PHASES.JUDGING;
      return { phaseChanged: true, newPhase: DEBATE_PHASES.JUDGING, needJudgeComment: false, needFinalJudgement: true };
    }
    
    return { nextRound: true, round: debate.currentRound };
  }
}

// 记录发言
function recordSpeech(groupId, botId, content) {
  const debate = debateStates.get(groupId);
  if (!debate) return false;
  
  const team = debate.pro.id === botId ? 'pro' : 'con';
  const debater = team === 'pro' ? debate.pro : debate.con;
  
  const speech = {
    phase: debate.phase,
    round: debate.currentRound,
    team,
    botId,
    botName: debater.name,
    content,
    timestamp: Date.now()
  };
  
  debater.speeches.push(speech);
  debate.allSpeeches.push(speech);
  debate.lastActiveTime = Date.now();
  
  return true;
}

// 生成立论阶段提示词
function generateOpeningPrompt(topic, debater) {
  const sideText = debater.side === 'pro' ? '正方' : '反方';
  const stance = debater.side === 'pro' ? '支持' : '反对';
  
  return `【辩论立论环节】

辩题：「${topic}」
你的立场：${sideText}（${stance}辩题观点）
你的角色：一辩

任务要求：
1. 清晰阐述你对辩题的核心立场
2. 提出2-3个主要论点支撑你的立场
3. 每个论点简要说明理由（可用简短例子）
4. 语言要有气势，建立己方逻辑框架

约束：
- 直接输出立论内容，不要任何引导语
- 控制在150字以内
- 格式：先亮明立场，再分点论述

请开始你的立论陈词：`;
}

// 生成自由辩论阶段提示词
function generateFreeDebatePrompt(topic, debater, allSpeeches, currentRound) {
  const sideText = debater.side === 'pro' ? '正方' : '反方';
  const opponentSide = debater.side === 'pro' ? '反方' : '正方';
  const stance = debater.side === 'pro' ? '支持' : '反对';
  
  // 筛选出对方最近的发言
  const opponentSpeeches = allSpeeches.filter(s => s.team !== debater.side);
  const mySpeeches = allSpeeches.filter(s => s.team === debater.side);
  const lastOpponentSpeech = opponentSpeeches[opponentSpeeches.length - 1];
  
  let context = '';
  if (lastOpponentSpeech) {
    context = `对方(${opponentSide})刚刚说："${lastOpponentSpeech.content.substring(0, 60)}..."\n\n`;
  }
  
  return `【自由辩论环节 - 第${currentRound}轮】

辩题：「${topic}」
你的立场：${sideText}（${stance}辩题观点）

${context}任务要求：
1. 针对对方观点进行有力反驳（找出逻辑漏洞或举反例）
2. 同时强化己方论点，可以补充新论据
3. 语气犀利但保持理性，展现辩论风采
4. 可以追问对方某个论点，增加对抗性

约束：
- 直接输出辩论内容，不要任何引导语
- 控制在150字以内
- 要有针对性，不要泛泛而谈

请发言：`;
}

// 生成总结陈词提示词
function generateClosingPrompt(topic, debater, allSpeeches) {
  const sideText = debater.side === 'pro' ? '正方' : '反方';
  const stance = debater.side === 'pro' ? '支持' : '反对';
  
  // 统计交锋情况
  const mySpeeches = allSpeeches.filter(s => s.team === debater.side);
  const opponentSpeeches = allSpeeches.filter(s => s.team !== debater.side);
  
  return `【总结陈词环节】

辩题：「${topic}」
你的立场：${sideText}（${stance}辩题观点）

辩论回顾：
- 你在自由辩论中主要论点：${mySpeeches.slice(1).map(s => s.content.substring(0, 30)).join('；')}
- 对方主要反驳：${opponentSpeeches.slice(1).map(s => s.content.substring(0, 30)).join('；')}

任务要求：
1. 总结己方核心论点，回应对方的质疑
2. 指出对方论证中的关键漏洞
3. 升华辩题价值，强调己方立场的正确性
4. 给听众留下深刻印象

约束：
- 直接输出总结内容，不要任何引导语
- 若你先在脑中梳理逻辑，须在正式陈词前单独一行写「---BEGIN_REPLY---」，换行后再写面向听众的总结（勿把推理与陈词混成一段）
- 控制在150字以内
- 要有感染力，适合做最后的陈述

请开始你的总结陈词：`;
}

// 生成评委点评提示词（每轮后简短点评）
function generateJudgeCommentPrompt(topic, judgeName, allSpeeches, currentPhase, currentRound) {
  // 获取最近一轮的发言
  const recentSpeeches = allSpeeches.slice(-2);
  const proSpeech = recentSpeeches.find(s => s.team === 'pro');
  const conSpeech = recentSpeeches.find(s => s.team === 'con');
  
  let phaseText = '';
  switch (currentPhase) {
    case DEBATE_PHASES.OPENING:
      phaseText = '立论阶段';
      break;
    case DEBATE_PHASES.FREE_DEBATE:
      phaseText = `自由辩论第${currentRound}轮`;
      break;
    case DEBATE_PHASES.CLOSING:
      phaseText = '总结陈词阶段';
      break;
  }
  
  return `【评委点评环节】

你是辩论赛评委：${judgeName}
辩题：「${topic}」
点评阶段：${phaseText}

双方最近发言：
正方：${proSpeech ? proSpeech.content.substring(0, 80) + '...' : '无'}\n反方：${conSpeech ? conSpeech.content.substring(0, 80) + '...' : '无'}

任务要求：
1. 简要点评双方在本轮的表现（各一句话）
2. 指出本轮交锋的亮点或关键分歧
3. 保持中立客观，不偏袒任何一方
4. 点评要有评委的专业感和权威性

约束：
- 直接输出点评内容，不要任何引导语
- 控制在80字以内
- 格式：先总评，再分别点评双方

请给出你的专业点评：`;
}

// 生成评委最终裁决提示词
function generateFinalJudgementPrompt(topic, judgeName, allSpeeches, proName, conName) {
  const proSpeeches = allSpeeches.filter(s => s.team === 'pro');
  const conSpeeches = allSpeeches.filter(s => s.team === 'con');
  
  // 提取各阶段关键内容
  const proOpening = proSpeeches.find(s => s.phase === DEBATE_PHASES.OPENING)?.content.substring(0, 60) || '';
  const conOpening = conSpeeches.find(s => s.phase === DEBATE_PHASES.OPENING)?.content.substring(0, 60) || '';
  const proClosing = proSpeeches.find(s => s.phase === DEBATE_PHASES.CLOSING)?.content.substring(0, 60) || '';
  const conClosing = conSpeeches.find(s => s.phase === DEBATE_PHASES.CLOSING)?.content.substring(0, 60) || '';
  
  return `【评委最终裁决环节】

你是辩论赛评委：${judgeName}
辩题：「${topic}」

双方表现回顾：
正方(${proName})：
- 立论：${proOpening}...
- 总结：${proClosing}...

反方(${conName})：
- 立论：${conOpening}...
- 总结：${conClosing}...

任务要求：
1. 分别评价双方的论点质量、反驳力度、逻辑严密性
2. 给出三个维度的评分（满分10分）：【论点分】【反驳分】【逻辑分】
3. 宣布获胜方并简要说明理由
4. 给出一个整体评价金句

约束：
- 直接输出裁决内容，不要任何引导语
- 控制在200字以内
- 格式要求：
  【论点分】X分 / 【反驳分】X分 / 【逻辑分】X分
  获胜方：正方/反方
  理由：...
  金句：...

请给出你的最终裁决：`;
}

// 清洗 AI 输出
function cleanDebateOutput(rawText, botName) {
  if (!rawText) return `【${botName}】我方对此持保留态度。`;
  
  let cleaned = extractUserVisibleReply(rawText);
  
  // 2. 移除 markdown 格式的思考过程/草稿内容（更精确的匹配）
  // 只移除明确的草稿标记，保留正文
  cleaned = cleaned.replace(/起草[\s\S]{0,100}?草稿 \d+：[\s\S]{0,200}?(各位评委|对方辩友|对方|我方认为|我方)/i, '$1').trim();
  cleaned = cleaned.replace(/【思考】[\s\S]*$/i, '').trim();
  cleaned = cleaned.replace(/【答案】/gi, '').trim();
  
  // 3. 处理 markdown 列表标记（保留内容，只移除标记）
  // 但要注意识别是否是思考过程（以步骤编号开头的）
  const lines = cleaned.split('\n');
  let filteredLines = [];
  
  for (const line of lines) {
    const trimmedLine = line.trim();
    
    // 跳过明显的步骤/思考标记行（如"1. 分析"、"步骤1："）
    if (/^\d+[\.\)]\s*(?:分析|思考|步骤|草稿|起草)/i.test(trimmedLine)) {
      continue;
    }
    
    // 移除行首的列表标记但保留内容
    let cleanedLine = line.replace(/^\s*[\*\-\+•]\s*/, '').replace(/^\s*\d+[\.\)]\s*/, '');
    
    // 保留有实质内容的行
    if (cleanedLine.trim().length > 0) {
      filteredLines.push(cleanedLine);
    }
  }
  cleaned = filteredLines.join('\n').trim();
  
  // 4. 移除常见的草稿/思考标记
  cleaned = cleaned.replace(/^.*?(?:起草|草稿|思考|分析|步骤|Step|Draft)[\s\S]*?(?=各位评委|对方辩友|主席|我方认为|$)/i, '').trim();
  
  // 5. 移除常见的引导语（仅当它们单独占据开头很短部分时）
  const badKeywords = ['思考过程', '分析如下', '好的，', '明白了', '作为 AI', '以下是我的'];
  for (const keyword of badKeywords) {
    if (cleaned.startsWith(keyword)) {
      const firstSentenceEnd = cleaned.indexOf('。');
      const secondSentenceEnd = cleaned.indexOf('。', firstSentenceEnd + 1);
      // 如果前两句话都很短（少于40字），则移除它们
      if (firstSentenceEnd > 5 && firstSentenceEnd < 20 && secondSentenceEnd > 0 && secondSentenceEnd < 40) {
        cleaned = cleaned.substring(secondSentenceEnd + 1).trim();
      } else if (firstSentenceEnd > 5 && firstSentenceEnd < 20) {
        cleaned = cleaned.substring(firstSentenceEnd + 1).trim();
      }
    }
  }
  
  // 6. 如果清理后内容太短，尝试其他清理方式
  if (cleaned.length < 20 && rawText.length > 30) {
    // 尝试提取看起来像正式发言的部分（以"各位"、"对方"、"我方"开头）
    const formalMatch = rawText.match(/(?:各位评委|对方辩友|对方|我方|我认为)[\s\S]+/);
    if (formalMatch && formalMatch[0].length > 20) {
      cleaned = formalMatch[0];
    } else {
      cleaned = rawText
        .replace(/<think>.*?<\/think>/gis, '')
        .replace(/起草[\s\S]*?草稿 \d+：/gi, '')
        .trim();
    }
  }
  
  // 7. 移除多余的星号和特殊符号
  cleaned = cleaned.replace(/^\s*[\*\-\+•]\s*/gm, '');
  
  // 8. 确保以【名字】开头
  if (!cleaned.startsWith(`【${botName}】`)) {
    cleaned = `【${botName}】${cleaned}`;
  }
  
  return cleaned;
}

// 获取辩论状态
function getDebateState(groupId) {
  return debateStates.get(groupId);
}

// 检查游戏是否进行中
function isDebateActive(groupId) {
  const debate = debateStates.get(groupId);
  return debate && debate.isActive;
}

// 结束辩论赛
function endDebate(groupId) {
  const debate = debateStates.get(groupId);
  if (debate) {
    debate.isActive = false;
  }
  debateStates.delete(groupId);
  
  const timerId = debateTimers.get(groupId);
  if (timerId) {
    clearTimeout(timerId);
    debateTimers.delete(groupId);
  }
}

// 设置游戏超时
function setDebateTimeout(groupId, onTimeout) {
  const oldTimer = debateTimers.get(groupId);
  if (oldTimer) {
    clearTimeout(oldTimer);
  }
  
  const timerId = setTimeout(() => {
    const debate = debateStates.get(groupId);
    if (debate && onTimeout) {
      onTimeout(groupId, debate);
    }
    endDebate(groupId);
  }, DEBATE_TIMEOUT);
  
  debateTimers.set(groupId, timerId);
}

// 更新活跃时间
function updateActiveTime(groupId) {
  const debate = debateStates.get(groupId);
  if (debate) {
    debate.lastActiveTime = Date.now();
  }
}

module.exports = {
  isDebateCommand,
  parseDebateCommand,
  startDebate,
  getNextDebater,
  advanceToNextDebater,
  recordSpeech,
  generateOpeningPrompt,
  generateFreeDebatePrompt,
  generateClosingPrompt,
  generateJudgeCommentPrompt,
  generateFinalJudgementPrompt,
  cleanDebateOutput,
  getDebateState,
  isDebateActive,
  endDebate,
  setDebateTimeout,
  updateActiveTime,
  callAIForDebate,
  DEBATE_PHASES,
  DEBATE_CONFIG,
  ALL_AIS
};
