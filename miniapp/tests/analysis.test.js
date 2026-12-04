/* 结构化模板口语清理测试：node tests/analysis.test.js
 * 覆盖语音转写/自由书写常见的口语引导词、连续口语、标点变体与多句组合。 */
const assert = require('assert');
const { buildTemplate, stripFillerLead } = require('../utils/analysis');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ✅ ' + name); }
  catch (e) { fail++; console.log('  ❌ ' + name + ' → ' + e.message); }
}

// 任何段落都不应残留的口语句首/语气词
const FILLER_RE = /我想|我觉得|我认为|我在想|我猜想|我猜测|我猜|我怀疑|我琢磨|我寻思|我发现|我观察到|我看到|我注意到|我记得|我听说|我读到|我来|我们来|让我|咱们|那个|然后|就是|其实|怎么说呢|嗯|呃|话说回来|对了|好吧|说到底|坦白说|老实说/;
function assertClean(text, label) {
  assert.ok(!FILLER_RE.test(text), label + ' 仍有口语残留：' + text);
}

console.log('\n【一、句首口语剥离（单句）】');
const singleCases = [
  ['我想验证稀疏表示是不是能量最小化在复杂网络中的统一表现', '验证稀疏表示是不是能量最小化在复杂网络中的统一表现'],
  ['我觉得蚁群和神经网络本质上是同一个机制', '蚁群和神经网络本质上是同一个机制'],
  ['我认为这个假设可以被证伪', '这个假设可以被证伪'],
  ['我在想相变是不是也遵循同样的逻辑', '相变是不是也遵循同样的逻辑'],
  ['我猜测稀疏结构是能量最小化的必然结果', '稀疏结构是能量最小化的必然结果'],
  ['我怀疑这个结论只在特定条件下成立', '这个结论只在特定条件下成立'],
  ['我发现临界点附近都出现了幂律', '临界点附近都出现了幂律'],
  ['我观察到蚁群和蜂群有相同的路由策略', '蚁群和蜂群有相同的路由策略'],
  ['嗯，验证稀疏表示是不是能量最小化的统一表现', '验证稀疏表示是不是能量最小化的统一表现'],
  ['呃，我觉得可以用信息熵来度量它', '可以用信息熵来度量它'],
  ['那个，能不能用同一个框架统一解释', '能不能用同一个框架统一解释'],
  ['然后，我想看看它在复杂网络里是否成立', '它在复杂网络里是否成立'],
  ['就是，自组织能不能解释涌现现象', '自组织能不能解释涌现现象'],
  ['其实，稀疏表示和能量最小化是同一回事', '稀疏表示和能量最小化是同一回事'],
  ['让我试试用图论来描述这个结构', '试试用图论来描述这个结构'],
  ['咱们能不能把生物蚁群和人工智能体统一起来', '能不能把生物蚁群和人工智能体统一起来'],
  ['话说回来，这个机制可能和反馈回路有关', '这个机制可能和反馈回路有关'],
  ['坦白说，我怀疑这个框架不够普适', '这个框架不够普适'],
];
singleCases.forEach(([input, expected], i) => {
  check(`单句 ${i + 1}: ${input.slice(0, 12)}…`, () => {
    assert.strictEqual(stripFillerLead(input), expected,
      `期望「${expected}」，实际「${stripFillerLead(input)}」`);
  });
});

console.log('\n【二、连续口语叠加与标点变体】');
const chainCases = [
  ['嗯，然后我想试试用信息熵去度量它', '试试用信息熵去度量它'],
  ['嗯，那个，就是，我觉得这个想法可以用自组织解释', '这个想法可以用自组织解释'],
  ['呃,让我看看,我觉得能不能用拓扑不变量描述它', '能不能用拓扑不变量描述它'],
  ['我想，我觉得，我在想，这个机制是不是普遍存在', '这个机制是不是普遍存在'],
  ['好吧，那我想验证一下它是否真的成立', '验证一下它是否真的成立'],
  ['说实话，我发现网络拥塞呈现出稀疏但高效的结构', '网络拥塞呈现出稀疏但高效的结构'],
];
chainCases.forEach(([input, expected], i) => {
  check(`叠加 ${i + 1}: ${input.slice(0, 14)}…`, () => {
    assert.strictEqual(stripFillerLead(input), expected,
      `期望「${expected}」，实际「${stripFillerLead(input)}」`);
  });
});

console.log('\n【三、三段模板：核心直觉 / 背景 / 验证】');
const templateCases = [
  {
    name: '用户原始示例（我想验证…）',
    raw: '我想验证稀疏表示是不是能量最小化在复杂网络中的统一表现。因为蚁群的自组织路由和神经网络的权重剪枝都呈现出稀疏但高效的结构。我想看看能不能用同一个能量函数框架统一解释。',
    core: '验证稀疏表示是不是能量最小化在复杂网络中的统一表现',
    bgHas: '蚁群的自组织路由',
    verifyHas: '能不能用同一个能量函数框架',
  },
  {
    name: '语音转写多语气词',
    raw: '嗯，我在想，相变是不是也遵循能量最小化？我觉得临界点附近都有幂律。我想验证这个假设能不能跨领域迁移。',
    core: '相变是不是也遵循能量最小化',
    bgHas: '临界点附近都有幂律',
    verifyHas: '验证这个假设能不能跨领域迁移',
  },
  {
    name: '纯连续口语无标点分隔',
    raw: '我觉得信息熵可以统一解释压缩与编码\n我发现两者都涉及不确定性\n好吧，验证一下这个想法',
    core: '信息熵可以统一解释压缩与编码',
    bgHas: '两者都涉及不确定性',
    verifyHas: '验证一下这个想法',
  },
  {
    name: '英文问号与逗号混用（保留非口语英文）',
    raw: '我想问稀疏表示是不是能量最小化的表现? 因为生物神经元放电也是稀疏的. 能不能用图论描述?',
    core: '问稀疏表示是不是能量最小化的表现',
    bgHas: '生物神经元放电也是稀疏的',
    verifyHas: '能不能用图论描述',
  },
];
templateCases.forEach(tc => {
  check(tc.name, () => {
    const t = buildTemplate(tc.raw);
    assert.strictEqual(t.core, tc.core, `core 期望「${tc.core}」，实际「${t.core}」`);
    assert.ok(t.background.indexOf(tc.bgHas) >= 0, `背景缺少「${tc.bgHas}」，实际「${t.background}」`);
    assert.ok(t.verify.indexOf(tc.verifyHas) >= 0, `验证缺少「${tc.verifyHas}」，实际「${t.verify}」`);
    assertClean(t.text, '模板全文');
  });
});

console.log('\n【四、边界与保真】');
check('空输入返回占位 core', () => {
  const t = buildTemplate('   ');
  assert.ok(t.core.indexOf('核心直觉') >= 0);
});
check('整句只有口语词时不残留口语', () => {
  const t = buildTemplate('嗯。然后。我想。那个。');
  assertClean(t.text, '全口语输入');
});
check('剥离口语不丢失实质内容', () => {
  const t = buildTemplate('我想验证稀疏表示是不是能量最小化。我想看看能不能统一解释。');
  assert.ok(t.core.indexOf('稀疏表示') >= 0 && t.core.indexOf('能量最小化') >= 0);
  assert.ok(t.verify.indexOf('统一解释') >= 0);
});
check('句首无口语时不误伤原文', () => {
  const s = '验证稀疏表示是不是能量最小化';
  assert.strictEqual(stripFillerLead(s), s);
});

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
if (fail > 0) process.exit(1);
