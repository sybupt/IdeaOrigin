/* 结构洞桥梁 / 簇发现 / SHA-256 / 时间轴导出 单元测试
 * 运行：node tests/frontier-matcher.test.js
 */
const assert = require('assert');
const crypto = require('crypto');
const analysis = require('../utils/analysis');
const matcher = require('../utils/frontier-matcher');
const { computeLayout } = require('../utils/graph-layout');
const reporter = require('../utils/report-exporter');

let pass = 0, fail = 0;
function check(name, fn){
  try { fn(); pass++; console.log('  ✅ ' + name); }
  catch(e){ fail++; console.log('  ❌ ' + name + ' → ' + e.message); }
}

function makeIdea(id, title, concepts, disciplines, extra){
  return Object.assign({
    id: id,
    title: title,
    content: title + ' 的具体描述内容，用于区分文本相似度。',
    ownerId: 'u1',
    parentId: null,
    visibility: 'public',
    analysis: {
      concepts: concepts.map(c => ({ name: c })),
      disciplines: disciplines.map(d => ({ name: d })),
      dependencies: [], logic: [], summary: ''
    }
  }, extra || {});
}

console.log('\n【一、SHA-256 标准向量】');
check('空串与 Node crypto 一致', () => {
  const want = crypto.createHash('sha256').update('', 'utf8').digest('hex');
  assert.strictEqual(analysis.sha256Hex(''), want);
});
check('ASCII "abc" 与 Node crypto 一致', () => {
  const want = crypto.createHash('sha256').update('abc', 'utf8').digest('hex');
  assert.strictEqual(analysis.sha256Hex('abc'), want);
});
check('UTF-8 中文与 Node crypto 一致', () => {
  const s = 'IdeaOrigin 灵感首次记录 · 中文测试 🚀';
  const want = crypto.createHash('sha256').update(s, 'utf8').digest('hex');
  assert.strictEqual(analysis.sha256Hex(s), want);
});
check('makeHash 输出 sha256:<64hex> 且符合规范', () => {
  const h = analysis.makeHash({ title: 't', content: 'c', createdAt: '2026-01-01T00:00:00Z', ownerName: 'n' });
  assert.ok(/^sha256:[0-9a-f]{64}$/.test(h), '格式不符：' + h);
  const expectedRaw = ['t', 'c', '2026-01-01T00:00:00Z', 'n'].join('|');
  assert.strictEqual(h, 'sha256:' + analysis.sha256Hex(expectedRaw));
});

console.log('\n【二、私人图谱簇发现（孤岛识别）】');
const A1 = makeIdea(1, '稀疏表示与能量最小化的统一', ['稀疏表示', '能量最小化'], ['计算机/AI']);
const A2 = makeIdea(2, '稀疏剪枝的能量解释', ['稀疏表示', '能量最小化'], ['计算机/AI']);
const B1 = makeIdea(3, '蚁群自组织的反馈回路', ['自组织', '反馈回路'], ['生物']);
const B2 = makeIdea(4, '蜂群涌现与反馈调节', ['自组织', '反馈回路'], ['生物']);
const islandMine = [A1, A2, B1, B2];

check('两个互不连通的学科簇 → 识别为 2 个连通分量', () => {
  const res = matcher.detectClusters(islandMine, []);
  assert.strictEqual(res.clusters.length, 2, '期望 2 簇，实际 ' + res.clusters.length);
  assert.deepStrictEqual(res.clusters.map(c => c.length).sort(), [2, 2]);
});
check('采纳一条跨簇关联边后 → 合并为 1 个连通分量', () => {
  const links = [{ sourceIdeaId: 1, targetIdeaId: 3, linkType: 'frontier_adopt', reason: 'x' }];
  const res = matcher.detectClusters(islandMine, links);
  assert.strictEqual(res.clusters.length, 1, '期望合并为 1 簇，实际 ' + res.clusters.length);
});
check('findStructuralHolePairs 在两个孤岛时返回簇对', () => {
  const { pairs } = matcher.findStructuralHolePairs(islandMine, []);
  assert.strictEqual(pairs.length, 1);
});

console.log('\n【三、桥梁评分：双侧平衡度防偏斜】');
const candSkew = makeIdea(11, '只贴合算法一侧的外部节点', ['稀疏表示', '能量最小化'], ['计算机/AI']);
const candBalanced = makeIdea(12, '同时连接算法与生物的外部节点', ['稀疏表示', '自组织'], ['计算机/AI', '生物']);

check('极端偏斜候选被硬门槛淘汰，平衡候选被推荐', () => {
  const results = matcher.findBridgesForPair(A1, B1, [candSkew, candBalanced], 5);
  assert.ok(results.length >= 1, '至少应有一个候选通过门槛');
  assert.strictEqual(results[0].node.id, 12, '应推荐平衡候选，实际 ' + results[0].node.id);
  const ids = results.map(r => r.node.id);
  assert.ok(ids.indexOf(11) < 0, '偏斜候选应被淘汰');
});
check('平衡度使用调和平均且底层机制同源加权生效', () => {
  const pA = matcher.aggregateProfile([matcher.normIdea(A1)]);
  const pB = matcher.aggregateProfile([matcher.normIdea(B1)]);
  const info = matcher.scoreCandidate(candBalanced, pA, pB);
  assert.ok(info, '应当通过门槛');
  const expectedBalance = (2 * info.sA * info.sB) / (info.sA + info.sB + 0.001);
  assert.ok(Math.abs(info.balance - expectedBalance) < 1e-9);
  assert.strictEqual(info.mechBonus, 1.0, '共享机制含 MECH_CONCEPTS 应为 1.0');
});

console.log('\n【四、自动桥梁推荐与可解释理由】');
check('findAutoBridges 自动推荐出跨簇桥梁并给出理由', () => {
  const bridges = matcher.findAutoBridges(islandMine, [candSkew, candBalanced], [], 3);
  assert.strictEqual(bridges.length, 1, '应推荐 1 个桥梁');
  assert.strictEqual(bridges[0].node.id, 12);
  assert.ok(/连接了你的/.test(bridges[0].reason), '理由文案缺失：' + bridges[0].reason);
  assert.ok(bridges[0].pair[0].length > 0 && bridges[0].pair[1].length > 0);
});
check('rankFrontierCandidates 按相关度排序并给出锚点', () => {
  const ranked = matcher.rankFrontierCandidates(islandMine, [candSkew, candBalanced], 5);
  assert.strictEqual(ranked.length, 2);
  assert.ok(ranked[0].anchorId != null);
});

console.log('\n【五、图谱布局（同心分区 + 确定性）】');
check('computeLayout 输出核心/边界/桥梁节点与边且确定性稳定', () => {
  const core = islandMine.map(i => Object.assign({ kind: 'mine-public' }, i));
  const frontier = [Object.assign({ kind: 'frontier-public', isFrontier: true, anchorId: 1 }, candSkew)];
  const bridgesRaw = [{
    id: 12, kind: 'bridge', title: candBalanced.title, reason: '桥梁理由',
    analysis: candBalanced.analysis, pair: [[1, 2], [3, 4]], repA: 1, repB: 3
  }];
  const l1 = computeLayout({ core: core, frontier: frontier, bridges: bridgesRaw, links: [] });
  const l2 = computeLayout({ core: core, frontier: frontier, bridges: bridgesRaw, links: [] });
  assert.strictEqual(l1.nodes.length, 6, '5 核心/边界 + 1 桥梁 = 6');
  assert.ok(l1.edges.length > 0);
  const pos1 = l1.nodes.map(n => [n.uid, Math.round(n.world.x * 1000), Math.round(n.world.y * 1000)]);
  const pos2 = l2.nodes.map(n => [n.uid, Math.round(n.world.x * 1000), Math.round(n.world.y * 1000)]);
  assert.deepStrictEqual(pos1, pos2, '两次布局应完全一致');
  const bridge = l1.nodes.find(n => n.uid === 'b:12');
  assert.ok(bridge && bridge.kind === 'bridge');
});
check('时间轴 seqByIdeaId 写入 firstSeenSeq 并传递到边', () => {
  const core = [Object.assign({ kind: 'mine-public' }, A1, { parentId: null })];
  const l = computeLayout({ core: core, frontier: [], bridges: [], links: [], seqByIdeaId: { '1': 3 } });
  assert.strictEqual(l.nodes[0].firstSeenSeq, 3);
});

console.log('\n【六、演化事件流与 Markdown 导出】');
check('buildTimelineEvents 按时间升序并生成序号', () => {
  const ideas = [
    makeIdea(1, '第一条', ['稀疏表示'], ['计算机/AI'], { createdAt: '2026-10-03T00:00:00Z', relation: 'root', hash: 'sha256:' + 'a'.repeat(64) }),
    makeIdea(2, '第二条', ['稀疏表示'], ['计算机/AI'], { createdAt: '2026-10-01T00:00:00Z', relation: 'root' }),
    makeIdea(3, '第三条分支', ['自组织'], ['生物'], { createdAt: '2026-10-05T00:00:00Z', relation: 'fork', parentId: 2 })
  ];
  const links = [{ linkType: 'bridge_adopt', createdAt: '2026-10-04T00:00:00Z', targetIdeaId: 9, sourceIdeaId: 2, reason: '用「反馈回路」连接' }];
  const events = reporter.buildTimelineEvents(ideas, links, {});
  assert.strictEqual(events.length, 4);
  for(let i = 1; i < events.length; i++){
    assert.ok(new Date(events[i - 1].time) <= new Date(events[i].time), '时间未升序');
    assert.strictEqual(events[i].seq, i + 1);
  }
  assert.strictEqual(events[0].nodeId, 2, '最早应是第二条');
  const adopt = events.find(e => e.eventType === 'adopt_bridge');
  assert.ok(adopt && adopt.badgeText === '桥梁采纳');
});
check('buildMarkdownReport 含 Frontmatter / Mermaid / 存证表', () => {
  const ideas = [
    makeIdea(1, '第一条', ['稀疏表示'], ['计算机/AI'], { createdAt: '2026-10-01T00:00:00Z', relation: 'root', hash: 'sha256:' + 'a'.repeat(64) }),
    makeIdea(2, '延续分支', ['自组织'], ['生物'], { createdAt: '2026-10-02T00:00:00Z', relation: 'continuation', parentId: 1 })
  ];
  const events = reporter.buildTimelineEvents(ideas, [], {});
  const md = reporter.buildMarkdownReport({ events: events, userName: '测试者', projectTag: '毕业设计', exportedAt: '2026-10-03T00:00:00Z' });
  assert.ok(md.indexOf('---') === 0, '应包含 YAML Frontmatter');
  assert.ok(md.indexOf('```mermaid') >= 0, '应包含 Mermaid 代码块');
  assert.ok(md.indexOf('flowchart TD') >= 0);
  assert.ok(md.indexOf('N1 --> N2') >= 0, '应包含血缘边');
  assert.ok(md.indexOf('| 序号 |') >= 0, '应包含存证表头');
  assert.ok(md.indexOf('/tmp') < 0);
});

check('采纳结构洞桥梁（带 bridgePair）后合并两侧孤岛并绘制双桥臂', () => {
  const adoptedBridge = makeIdea(12, '桥梁节点', ['稀疏表示', '自组织'], ['计算机/AI', '生物']);
  const mineWithBridge = islandMine.concat([adoptedBridge]);
  const links = [{
    sourceIdeaId: 1, targetIdeaId: 12,
    linkType: 'bridge_adopt', bridgePair: [[1, 2], [3, 4]], reason: 'bridge'
  }];
  const res = matcher.detectClusters(mineWithBridge, links);
  assert.strictEqual(res.clusters.length, 1, '采纳桥梁应连通两孤岛，实际簇数 ' + res.clusters.length);
  const layout = computeLayout({
    core: mineWithBridge.map(i => Object.assign({ kind: i.id === 12 ? 'adopted' : 'mine-public' }, i)),
    frontier: [], bridges: [], links: links
  });
  const bridgeEdges = layout.edges.filter(e => e.kind === 'bridge-link');
  assert.strictEqual(bridgeEdges.length, 2, '已采纳桥梁应生成 2 条桥臂边，实际 ' + bridgeEdges.length);
});
check('buildTimelineEvents 按课题筛选时过滤无关课题的采纳事件', () => {
  const ideas = [
    makeIdea(1, '毕设思路', ['稀疏表示'], ['计算机/AI'], { createdAt: '2026-10-01T00:00:00Z', projectTag: '毕业设计' }),
    makeIdea(2, '日常碎念', ['信息熵'], ['物理'], { createdAt: '2026-10-02T00:00:00Z', projectTag: '日常闪念' })
  ];
  const links = [
    { linkType: 'frontier_adopt', createdAt: '2026-10-03T00:00:00Z', sourceIdeaId: 1, targetIdeaId: 99, reason: '毕设边界' },
    { linkType: 'frontier_adopt', createdAt: '2026-10-04T00:00:00Z', sourceIdeaId: 2, targetIdeaId: 100, reason: '日常边界' }
  ];
  const events = reporter.buildTimelineEvents(ideas, links, { projectTag: '毕业设计' });
  assert.strictEqual(events.length, 2, '应仅保留毕设节点及其采纳边，实际 ' + events.length);
  assert.ok(events.every(e => e.nodeId === 1 || e.nodeId === 99));
});
check('computeLayout 为 inspiredById 生成启发边', () => {
  const src = Object.assign({ kind: 'adopted' }, makeIdea(99, '外部启发', ['自组织'], ['生物']));
  const child = Object.assign({ kind: 'mine-public', inspiredById: 99 }, makeIdea(10, '新灵感', ['自组织'], ['计算机/AI']));
  const layout = computeLayout({ core: [src, child], frontier: [], bridges: [], links: [] });
  assert.ok(layout.edges.some(e => e.kind === 'inspired' && e.a === 'c:99' && e.b === 'c:10'), '应包含 inspired 边');
});

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
if(fail > 0) process.exit(1);
