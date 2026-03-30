/**
 * 测试消息解析器的多机器人场景
 */

const { parseMentions, shouldHandleMessage } = require('../src/server/services/messageParser');

const users = [];

const testCases = [
  {
    name: '场景1: 多个机器人，各自有独立任务',
    content: '@ChatGLM 计算1+1 @讯飞星火 写代码',
    expected: {
      'zhipu_ai_bot': '计算1+1',
      'spark_ai_bot': '写代码',
      'quen_ai_bot': null,
      'image_ai_bot': null
    }
  },
  {
    name: '场景2: 所有机器人共享最后一个任务',
    content: '@ChatGLM @讯飞星火 @Quen 你们好',
    expected: {
      'zhipu_ai_bot': '你们好',
      'spark_ai_bot': '你们好',
      'quen_ai_bot': '你们好',
      'image_ai_bot': null
    }
  },
  {
    name: '场景3: 用户反馈的场景（混合）',
    content: '@ChatGLM @讯飞星火 @Quen 你们好 @AI画图 画一个月亮写实',
    expected: {
      'zhipu_ai_bot': '你们好',
      'spark_ai_bot': '你们好',
      'quen_ai_bot': '你们好',
      'image_ai_bot': '画一个月亮写实'
    }
  },
  {
    name: '场景4: 前两个共享，后两个独立',
    content: '@ChatGLM @讯飞星火 总结 @Quen 解释 @AI画图 画月亮',
    expected: {
      'zhipu_ai_bot': '总结',
      'spark_ai_bot': '总结',
      'quen_ai_bot': '解释',
      'image_ai_bot': '画月亮'
    }
  },
  {
    name: '场景5: 单个机器人',
    content: '@ChatGLM 你好',
    expected: {
      'zhipu_ai_bot': '你好',
      'spark_ai_bot': null,
      'quen_ai_bot': null,
      'image_ai_bot': null
    }
  },
  {
    name: '场景6: 只有第一个有任务',
    content: '@ChatGLM 你好 @讯飞星火',
    expected: {
      'zhipu_ai_bot': '你好',
      'spark_ai_bot': null,  // 后面没有机器人有任务，所以不处理
      'quen_ai_bot': null,
      'image_ai_bot': null
    }
  }
];

console.log('=== 测试消息解析器 ===\n');

for (const testCase of testCases) {
  console.log(`\n${testCase.name}`);
  console.log(`消息: "${testCase.content}"`);
  
  const mentions = parseMentions(testCase.content, users);
  console.log('解析结果:', mentions.mentions.map(m => ({
    target: m.target?.name || m.mentionText,
    question: m.question
  })));
  
  const bots = ['zhipu_ai_bot', 'spark_ai_bot', 'quen_ai_bot', 'image_ai_bot'];
  let allPassed = true;
  for (const botId of bots) {
    const result = shouldHandleMessage(botId, testCase.content, users);
    const expected = testCase.expected[botId];
    const actualQuestion = result.shouldHandle ? result.question : null;
    const match = actualQuestion === expected;
    
    if (!match) {
      console.log(`  ❌ ${botId}: expected="${expected}", got="${actualQuestion}"`);
      allPassed = false;
    } else {
      console.log(`  ✅ ${botId}: "${actualQuestion || '(不处理)'}"`);
    }
  }
  
  if (allPassed) {
    console.log('  ✓ 全部通过');
  }
}

console.log('\n=== 测试完成 ===');
