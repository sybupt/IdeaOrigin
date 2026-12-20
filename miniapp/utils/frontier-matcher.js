/* IdeaOrigin 边界匹配与结构洞桥梁推荐算法（纯 JS，无 wx 依赖，可在 Node 单测）
 *
 * 核心能力：
 *  1. 私人图谱簇发现（并查集 / BFS 弱连接远端）
 *  2. 结构洞孤岛对检测
 *  3. 边界候选筛选与桥梁评分（双侧平衡度 + 跨学科增益 + 底层机制同源加权）
 *  4. 手动双节点找桥
 *  5. 可解释桥梁理由文案
 *
 * 评分公式见 doc/miniapp-graph-exploration-implementation.md 第五节。
 */
const analysis = require('./analysis');

const MECH_CONCEPTS = analysis.MECH_CONCEPTS || ['能量最小化','自组织','相变','反馈回路','涌现行为','博弈均衡'];

function toNameArray(list){
  if(!Array.isArray(list)) return [];
  return list.map(x => (typeof x === 'string' ? x : (x && x.name))).filter(Boolean);
}

// 统一节点结构：兼容 store 读出的 idea 与 RPC 脱敏候选
function normIdea(idea){
  if(!idea) return null;
  return {
    id: idea.id,
    title: idea.title || '',
    content: idea.content || idea.summary || '',
    parentId: idea.parentId != null ? idea.parentId : null,
    ownerId: idea.ownerId || '',
    ownerName: idea.ownerName || '',
    visibility: idea.visibility || 'public',
    isSkeleton: !!idea.isSkeleton,
    analysis: {
      concepts: toNameArray(idea.analysis && idea.analysis.concepts).map(n => ({ name: n })),
      disciplines: toNameArray(idea.analysis && idea.analysis.disciplines).map(n => ({ name: n })),
      dependencies: (idea.analysis && idea.analysis.dependencies) || [],
      logic: (idea.analysis && idea.analysis.logic) || [],
      summary: (idea.analysis && idea.analysis.summary) || idea.summary || ''
    },
    _raw: idea
  };
}

function conceptSet(node){
  return new Set(toNameArray(node.analysis && node.analysis.concepts));
}
function disciplineSet(node){
  return new Set(toNameArray(node.analysis && node.analysis.disciplines));
}

function pairKey(a, b){
  const x = String(a), y = String(b);
  return x < y ? x + '|' + y : y + '|' + x;
}

// ---------------------------------------------------------------- 连通性 / 簇发现
function buildAdjacency(nodes, links){
  const n = nodes.length;
  const adj = nodes.map(() => []);
  const linkSet = new Set();
  (links || []).forEach(l => {
    if(l && l.sourceIdeaId != null && l.targetIdeaId != null){
      linkSet.add(pairKey(l.sourceIdeaId, l.targetIdeaId));
      // 已采纳的结构洞桥梁需同时连通另一侧簇（bridgePair[1]），真正合并两个知识孤岛
      if(l.linkType === 'bridge_adopt' && Array.isArray(l.bridgePair) && l.bridgePair.length >= 2){
        const sideB = l.bridgePair[1];
        const bIds = Array.isArray(sideB) ? sideB : (sideB != null ? [sideB] : []);
        bIds.forEach(bid => {
          if(bid != null) linkSet.add(pairKey(l.targetIdeaId, bid));
        });
      }
    }
  });
  for(let i = 0; i < n; i++){
    for(let j = i + 1; j < n; j++){
      const a = nodes[i], b = nodes[j];
      let connected = false;
      if(a.parentId != null && String(a.parentId) === String(b.id)) connected = true;
      if(b.parentId != null && String(b.parentId) === String(a.id)) connected = true;
      if(!connected && linkSet.has(pairKey(a.id, b.id))) connected = true;
      if(!connected){
        const shared = analysis.sharedConcepts(a, b);
        if(shared.length >= 2) connected = true;
      }
      if(!connected){
        try {
          if(analysis.similarity(a, b).score >= 0.25) connected = true;
        } catch(e){ /* 忽略单点异常 */ }
      }
      if(connected){
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }
  return adj;
}

function detectClusters(mine, links){
  const nodes = (mine || []).map(normIdea).filter(Boolean);
  if(!nodes.length) return { nodes: [], clusters: [], adj: [] };
  const adj = buildAdjacency(nodes, links);
  const parent = nodes.map((_, i) => i);
  const find = x => { while(parent[x] !== x){ parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if(ra !== rb) parent[ra] = rb; };
  for(let i = 0; i < adj.length; i++) for(const j of adj[i]) union(i, j);
  const groups = {};
  for(let i = 0; i < nodes.length; i++){
    const r = find(i);
    if(!groups[r]) groups[r] = [];
    groups[r].push(nodes[i]);
  }
  const clusters = Object.keys(groups).map(k => groups[k]).sort((a, b) => b.length - a.length);
  return { nodes, clusters, adj };
}

function bfsDistances(adj, start){
  const dist = new Array(adj.length).fill(-1);
  const queue = [start];
  dist[start] = 0;
  while(queue.length){
    const cur = queue.shift();
    for(const nxt of adj[cur]){
      if(dist[nxt] === -1){ dist[nxt] = dist[cur] + 1; queue.push(nxt); }
    }
  }
  return dist;
}

function disciplineOverlap(a, b){
  const da = disciplineSet(a), db = disciplineSet(b);
  let inter = 0;
  da.forEach(x => { if(db.has(x)) inter++; });
  const union = new Set([...da, ...db]).size || 1;
  return inter / union;
}

// 返回孤岛对：{ A:[node], B:[node] }
function findStructuralHolePairs(mine, links){
  const { nodes, clusters, adj } = detectClusters(mine, links);
  const pairs = [];
  if(nodes.length < 2) return { nodes, pairs };
  if(clusters.length >= 2){
    // 情况 A：存在多个连通分量（最多取前 6 个簇）
    const top = clusters.slice(0, 6);
    for(let i = 0; i < top.length; i++){
      for(let j = i + 1; j < top.length; j++){
        pairs.push({ A: top[i], B: top[j] });
      }
    }
    return { nodes, pairs };
  }
  // 情况 B：单一连通图但存在弱连接远端
  if(nodes.length >= 3){
    let found = 0;
    for(let i = 0; i < nodes.length && found < 6; i++){
      const dist = bfsDistances(adj, i);
      for(let j = i + 1; j < nodes.length && found < 6; j++){
        if(dist[j] >= 3 && disciplineOverlap(nodes[i], nodes[j]) < 0.3){
          // 各自取 1 跳邻域作为伪簇
          const hoodA = [nodes[i]].concat((adj[i] || []).map(k => nodes[k]));
          const hoodB = [nodes[j]].concat((adj[j] || []).map(k => nodes[k]));
          pairs.push({ A: dedupeNodes(hoodA), B: dedupeNodes(hoodB) });
          found++;
        }
      }
    }
  }
  return { nodes, pairs };
}

function dedupeNodes(list){
  const seen = new Set();
  const out = [];
  for(const n of list){ if(!seen.has(n.id)){ seen.add(n.id); out.push(n); } }
  return out;
}

// ---------------------------------------------------------------- 簇画像与桥梁评分
function aggregateProfile(cluster){
  const concepts = new Map();
  const disciplines = new Set();
  (cluster || []).forEach(n => {
    conceptSet(n).forEach(c => concepts.set(c, (concepts.get(c) || 0) + 1));
    disciplineSet(n).forEach(d => disciplines.add(d));
  });
  return { concepts, disciplines };
}

function sideAffinity(node, profile){
  const Cu = conceptSet(node);
  const Du = disciplineSet(node);
  const Cc = profile.concepts;
  const Dc = profile.disciplines;
  let conceptInter = 0;
  Cu.forEach(c => { if(Cc.has(c)) conceptInter++; });
  const conceptScore = conceptInter / (Math.sqrt(Cu.size * Cc.size) + 0.01);
  let discInter = 0;
  Du.forEach(d => { if(Dc.has(d)) discInter++; });
  const discUnion = new Set([...Du, ...Dc]).size || 1;
  const discScore = (discInter / discUnion);
  return conceptScore * 0.7 + discScore * 0.3;
}

function sharedConceptNames(node, profile){
  const out = [];
  conceptSet(node).forEach(c => { if(profile.concepts.has(c)) out.push(c); });
  return out;
}

// 跨学科互补增益
function discGainOf(node, profileA, profileB){
  const Da = profileA.disciplines, Db = profileB.disciplines;
  const Dn = disciplineSet(node);
  const unionAB = new Set([...Da, ...Db]);
  let interAB = 0;
  Da.forEach(d => { if(Db.has(d)) interAB++; });
  const overlapAB = interAB / (unionAB.size || 1);
  const base = 1 - overlapAB; // 两边差异越大，增益上限越高
  let inA = false, inB = false, newDisc = false;
  Dn.forEach(d => {
    if(Da.has(d)) inA = true;
    if(Db.has(d)) inB = true;
    if(!unionAB.has(d)) newDisc = true;
  });
  let gain;
  if(inA && inB) gain = base;
  else if(newDisc) gain = base * 0.6;
  else gain = base * 0.2;
  if(gain < 0) gain = 0;
  if(gain > 1) gain = 1;
  return gain;
}

function mechBonusOf(sharedA, sharedB){
  const union = new Set([...(sharedA || []), ...(sharedB || [])]);
  let hit = false;
  union.forEach(c => { if(MECH_CONCEPTS.indexOf(c) >= 0) hit = true; });
  return hit ? 1.0 : 0.2;
}

// 对单个候选 u 评估其对簇对 (A,B) 的桥梁分
function scoreCandidate(node, profileA, profileB){
  const rawNode = node._raw || node;
  const sA = sideAffinity(rawNode, profileA);
  const sB = sideAffinity(rawNode, profileB);
  // 硬门槛：双侧都需达到最低亲和度
  if(sA < 0.18 || sB < 0.18) return null;
  const sharedA = sharedConceptNames(rawNode, profileA);
  const sharedB = sharedConceptNames(rawNode, profileB);
  // 两侧命中的共享概念集合不能完全相同（确保真正跨越两类不同概念）
  const keyA = sharedA.slice().sort().join(',');
  const keyB = sharedB.slice().sort().join(',');
  if(keyA && keyA === keyB) return null;
  const balance = (2 * sA * sB) / (sA + sB + 0.001);
  const discGain = discGainOf(rawNode, profileA, profileB);
  const mechBonus = mechBonusOf(sharedA, sharedB);
  const score = 0.55 * balance + 0.25 * discGain + 0.20 * mechBonus;
  return { score, balance, discGain, mechBonus, sA, sB, sharedA, sharedB };
}

function bridgeReason(node, profileA, profileB, scoreInfo){
  const sharedAll = new Set([...(scoreInfo.sharedA || []), ...(scoreInfo.sharedB || [])]);
  const mech = Array.from(sharedAll).find(c => MECH_CONCEPTS.indexOf(c) >= 0);
  const key = mech || (scoreInfo.sharedA[0] || scoreInfo.sharedB[0]) || '跨域关联';
  const sideText = p => {
    const disc = Array.from(p.disciplines)[0] || '多学科';
    const concept = Array.from(p.concepts.keys())[0] || '综合';
    return '【' + disc + ' · ' + concept + '】';
  };
  return '用「' + key + '」连接了你的' + sideText(profileA) + '与' + sideText(profileB);
}

// 对给定簇对，从候选池中挑选 Top N 桥梁
function findBridgesForProfiles(profileA, profileB, candidates, limit){
  const out = [];
  (candidates || []).forEach(c => {
    const node = normIdea(c);
    if(!node) return;
    const info = scoreCandidate(node, profileA, profileB);
    if(!info) return;
    out.push({
      candidate: c,
      node: node,
      ...info,
      reason: bridgeReason(node, profileA, profileB, info)
    });
  });
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit || 3);
}

// 自动检测：为每个孤岛对保留最高分且不重复的 Top 1 桥梁，全图最多 maxBridges 个
function findAutoBridges(mine, candidates, links, maxBridges){
  const { nodes, pairs } = findStructuralHolePairs(mine, links);
  const mineIds = new Set(nodes.map(n => String(n.id)));
  const pool = (candidates || []).filter(c => !mineIds.has(String(c.id)));
  const usedCandidate = new Set();
  const usedClusterPair = new Set();
  const results = [];

  for(const pair of pairs){
    const profileA = aggregateProfile(pair.A);
    const profileB = aggregateProfile(pair.B);
    const ranked = findBridgesForProfiles(profileA, profileB, pool, 50)
      .filter(r => !usedCandidate.has(String(r.node.id)));
    if(!ranked.length) continue;
    const best = ranked[0];
    const aIds = pair.A.map(n => n.id);
    const bIds = pair.B.map(n => n.id);
    const pairKeyStr = aIds.slice().sort().join(',') + '::' + bIds.slice().sort().join(',');
    if(usedClusterPair.has(pairKeyStr)) continue;
    usedClusterPair.add(pairKeyStr);
    usedCandidate.add(String(best.node.id));
    results.push({
      candidate: best.candidate,
      node: best.node,
      score: best.score,
      balance: best.balance,
      discGain: best.discGain,
      mechBonus: best.mechBonus,
      sharedA: best.sharedA,
      sharedB: best.sharedB,
      reason: best.reason,
      pair: [aIds, bIds],
      // 代表节点：用于画桥臂
      repA: aIds[0],
      repB: bIds[0]
    });
    if(results.length >= (maxBridges || 3)) break;
  }
  return results;
}

// 手动双节点找桥
function findBridgesForPair(nodeA, nodeB, candidates, limit){
  const a = normIdea(nodeA), b = normIdea(nodeB);
  if(!a || !b) return [];
  const profileA = aggregateProfile([a]);
  const profileB = aggregateProfile([b]);
  const exclude = new Set([String(a.id), String(b.id)]);
  const pool = (candidates || []).filter(c => !exclude.has(String(c.id)));
  return findBridgesForProfiles(profileA, profileB, pool, limit || 3);
}

// 边界候选排序：按与私人图谱簇的整体相关度（用于迷雾环展示少量高相关节点）
function rankFrontierCandidates(mine, candidates, limit){
  const nodes = (mine || []).map(normIdea).filter(Boolean);
  const mineIds = new Set(nodes.map(n => String(n.id)));
  const profile = aggregateProfile(nodes);
  const rows = [];
  (candidates || []).forEach(c => {
    if(mineIds.has(String(c.id))) return;
    const node = normIdea(c);
    if(!node) return;
    const affinity = sideAffinity(node, profile);
    // 找到连接最强的私人节点作为锚点
    let anchor = null, bestSim = -1;
    nodes.forEach(m => {
      let sim = 0;
      try { sim = analysis.similarity(m, node).score; } catch(e){ sim = 0; }
      const shared = analysis.sharedConcepts(m, node).length;
      const val = sim + shared * 0.15;
      if(val > bestSim){ bestSim = val; anchor = m; }
    });
    rows.push({ candidate: c, node: node, affinity: affinity, anchorId: anchor ? anchor.id : null, relScore: bestSim });
  });
  rows.sort((a, b) => (b.relScore - a.relScore) || (b.affinity - a.affinity));
  return rows.slice(0, limit || 8);
}

module.exports = {
  normIdea,
  conceptSet,
  disciplineSet,
  detectClusters,
  findStructuralHolePairs,
  aggregateProfile,
  sideAffinity,
  scoreCandidate,
  discGainOf,
  mechBonusOf,
  findBridgesForProfiles,
  findAutoBridges,
  findBridgesForPair,
  rankFrontierCandidates,
  disciplineOverlap,
  bridgeReason,
  pairKey
};
