/* IdeaOrigin 图谱布局引擎：同心分区（核心区 / 知识迷雾环 / 边界探索环 + 结构洞桥梁位）
 *
 * 纯函数式、无 wx 依赖、确定性（固定伪随机种子），保证每次进入图谱布局稳定不抖动。
 * 输出节点使用统一 uid：c:<ideaId>（核心）/ f:<ideaId>（边界）/ b:<ideaId>（桥梁）。
 */
const matcher = require('./frontier-matcher');

const ZONES = {
  R_CORE: 118,
  R_FOG_IN: 132,
  R_FOG_OUT: 168,
  R_FRONTIER: 190,
  CORE_STEP: 60
};

// 确定性伪随机（mulberry32），避免每次布局节点乱跳
function mulberry32(seed){
  let a = seed >>> 0;
  return function(){
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const coreUid = id => 'c:' + id;
const frontierUid = id => 'f:' + id;
const bridgeUid = id => 'b:' + id;

// 簇内 60 轮轻量 Fruchterman-Reingold 力导向布局
function forceLayoutCluster(members, center, radius, seededAdj, rand){
  const n = members.length;
  const pos = members.map((m, i) => {
    if(n === 1) return { x: center.x, y: center.y };
    const ang = (i / n) * Math.PI * 2 + rand() * 0.6;
    const rr = radius * (0.35 + rand() * 0.45);
    return { x: center.x + Math.cos(ang) * rr, y: center.y + Math.sin(ang) * rr };
  });
  if(n <= 1) return pos;
  const k = Math.sqrt((2 * radius * radius) / Math.max(n, 1)) * 0.9;
  let temp = radius * 0.28;
  const iterations = 60;
  for(let iter = 0; iter < iterations; iter++){
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    // 斥力
    for(let i = 0; i < n; i++){
      for(let j = i + 1; j < n; j++){
        let dx = pos[i].x - pos[j].x;
        let dy = pos[i].y - pos[j].y;
        let d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const f = (k * k) / d;
        const ux = dx / d, uy = dy / d;
        disp[i].x += ux * f; disp[i].y += uy * f;
        disp[j].x -= ux * f; disp[j].y -= uy * f;
      }
    }
    // 引力（簇内边）
    for(let i = 0; i < n; i++){
      const neighbors = seededAdj[i] || [];
      for(const j of neighbors){
        if(j <= i) continue;
        let dx = pos[i].x - pos[j].x;
        let dy = pos[i].y - pos[j].y;
        let d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const f = (d * d) / k;
        const ux = dx / d, uy = dy / d;
        disp[i].x -= ux * f; disp[i].y -= uy * f;
        disp[j].x += ux * f; disp[j].y += uy * f;
      }
    }
    // 向心约束
    for(let i = 0; i < n; i++){
      disp[i].x += (center.x - pos[i].x) * 0.06;
      disp[i].y += (center.y - pos[i].y) * 0.06;
    }
    // 应用位移（温度冷却）
    for(let i = 0; i < n; i++){
      const d = Math.sqrt(disp[i].x * disp[i].x + disp[i].y * disp[i].y) || 0.01;
      const lim = Math.min(d, temp);
      pos[i].x += (disp[i].x / d) * lim;
      pos[i].y += (disp[i].y / d) * lim;
      // 限制在簇半径内
      const cx = pos[i].x - center.x, cy = pos[i].y - center.y;
      const cd = Math.sqrt(cx * cx + cy * cy);
      if(cd > radius){
        pos[i].x = center.x + (cx / cd) * radius;
        pos[i].y = center.y + (cy / cd) * radius;
      }
    }
    temp = Math.max(radius * 0.01, temp * 0.94);
  }
  return pos;
}

// 角度最小间距松弛（相邻至少 minGap 弧度）
function relaxAngles(desired, minGap){
  const n = desired.length;
  if(n <= 1) return desired.slice();
  const twoPi = Math.PI * 2;
  const gap = Math.min(minGap, twoPi / n);
  const items = desired.map((a, i) => ({ i, a: ((a % twoPi) + twoPi) % twoPi }))
    .sort((x, y) => x.a - y.a);
  const angles = items.map(x => x.a);
  for(let iter = 0; iter < 60; iter++){
    let moved = false;
    for(let k = 0; k < n; k++){
      const next = (k + 1) % n;
      let diff = angles[next] - angles[k];
      if(next === 0) diff += twoPi;
      if(diff < gap){
        const push = (gap - diff) / 2;
        angles[k] -= push;
        angles[next] += push;
        moved = true;
      }
    }
    if(!moved) break;
  }
  const out = new Array(n);
  items.forEach((it, idx) => { out[it.i] = angles[idx]; });
  return out;
}

/**
 * 计算图谱布局
 * @param {object} opts
 * @param {Array} opts.core     核心节点（本人公开/私有 + 已采纳外部节点）
 * @param {Array} opts.frontier 边界候选节点（含 anchorId）
 * @param {Array} opts.bridges  结构洞桥梁（含 pair:[aIds,bIds], repA, repB, reason）
 * @param {Array} opts.links    关联边（sourceIdeaId/targetIdeaId/linkType/reason）
 * @param {object} opts.seqByIdeaId  可选：时间轴序号映射 { ideaId: seq }
 */
function computeLayout(opts){
  const options = opts || {};
  const coreRaw = options.core || [];
  const frontierRaw = options.frontier || [];
  const bridgesRaw = options.bridges || [];
  const links = options.links || [];
  const seqByIdeaId = options.seqByIdeaId || {};
  const rand = mulberry32(20261116);

  // ---- 1) 核心节点分簇（复用 frontier-matcher 的连通判定）----
  const detected = matcher.detectClusters(coreRaw, links);
  const byId = {};
  coreRaw.forEach(n => { byId[String(n.id)] = n; });
  // 原始节点映射到簇；detectClusters 返回的簇只含归一化节点（带 id）
  let clusterGroups = detected.clusters.map(c => c.map(n => byId[String(n.id)]).filter(Boolean));
  // 兜底：未被分配的孤立节点
  const assigned = new Set();
  clusterGroups.forEach(g => g.forEach(n => assigned.add(String(n.id))));
  coreRaw.forEach(n => {
    if(!assigned.has(String(n.id))) clusterGroups.push([n]);
  });
  if(!clusterGroups.length && coreRaw.length) clusterGroups = [coreRaw.slice()];

  const k = clusterGroups.length || 1;
  // 簇中心在核心区圆环上的角度
  const clusterCenters = clusterGroups.map((g, i) => {
    if(k === 1) return { x: 0, y: 0, radius: ZONES.R_CORE - 6 };
    const count = g.length;
    const rc = Math.max(28, Math.min(ZONES.R_CORE * 0.46, 14 * Math.sqrt(count) + 14));
    const ringR = Math.min(ZONES.R_CORE - rc - 4, (k <= 4 ? 46 : 58));
    const ang = -Math.PI / 2 + i * (Math.PI * 2 / k);
    return { x: Math.cos(ang) * ringR, y: Math.sin(ang) * ringR, radius: rc };
  });

  const coreNodes = [];
  const clusterMeta = [];
  clusterGroups.forEach((group, ci) => {
    const center = clusterCenters[ci];
    // 簇内局部邻接（父子 / 关联边 / 共享概念）
    const localIndex = {};
    group.forEach((n, i) => { localIndex[String(n.id)] = i; });
    const linkPairs = new Set();
    links.forEach(l => {
      if(l.sourceIdeaId != null && l.targetIdeaId != null){
        linkPairs.add(matcher.pairKey(l.sourceIdeaId, l.targetIdeaId));
      }
    });
    const localAdj = group.map(() => []);
    for(let i = 0; i < group.length; i++){
      for(let j = i + 1; j < group.length; j++){
        const a = matcher.normIdea(group[i]);
        const b = matcher.normIdea(group[j]);
        let conn = false;
        if(a.parentId != null && String(a.parentId) === String(b.id)) conn = true;
        if(b.parentId != null && String(b.parentId) === String(a.id)) conn = true;
        if(!conn && linkPairs.has(matcher.pairKey(a.id, b.id))) conn = true;
        if(!conn && matcher.conceptSet(a).size && matcher.conceptSet(b).size){
          const shared = require('./analysis').sharedConcepts(a, b);
          if(shared.length >= 1) conn = true;
        }
        if(conn){ localAdj[i].push(j); localAdj[j].push(i); }
      }
    }
    const posList = forceLayoutCluster(group, center, center.radius, localAdj, rand);
    group.forEach((n, i) => {
      const uid = coreUid(n.id);
      coreNodes.push(Object.assign({}, n, {
        uid: uid,
        ideaId: n.id,
        world: { x: posList[i].x, y: posList[i].y },
        r: n.kind === 'adopted' ? 16 : 18,
        label: (n.title || '').slice(0, 12),
        clusterIndex: ci
      }));
    });
    clusterMeta.push({ index: ci, center: { x: center.x, y: center.y }, memberIds: group.map(n => String(n.id)) });
  });

  const uidByIdeaId = {};
  coreNodes.forEach(n => { uidByIdeaId[String(n.ideaId)] = n.uid; });

  // ---- 2) 边界探索环节点（锚定到连接最强的私人节点方向，做最小角距松弛）----
  const frontierList = frontierRaw.slice(0, 8);
  const desiredAngles = frontierList.map((n, i) => {
    const anchorUid = n.anchorId != null ? uidByIdeaId[String(n.anchorId)] : null;
    const anchorNode = coreNodes.find(c => c.uid === anchorUid);
    if(anchorNode && (anchorNode.world.x || anchorNode.world.y)){
      return Math.atan2(anchorNode.world.y, anchorNode.world.x);
    }
    return -Math.PI / 2 + i * (Math.PI * 2 / Math.max(frontierList.length, 1));
  });
  const relaxed = relaxAngles(desiredAngles, (Math.PI * 2) / 15); // 相邻至少 24°
  const frontierNodes = frontierList.map((n, i) => {
    const ang = relaxed[i];
    return Object.assign({}, n, {
      uid: frontierUid(n.id),
      ideaId: n.id,
      world: { x: Math.cos(ang) * ZONES.R_FRONTIER, y: Math.sin(ang) * ZONES.R_FRONTIER },
      r: 16,
      label: n.isSkeleton ? '🔒 骨架信号' : (n.title || '').slice(0, 12)
    });
  });

  // ---- 3) 结构洞桥梁节点：置于两类孤岛簇的几何中点 ----
  const bridgeNodes = [];
  bridgesRaw.forEach((b, idx) => {
    let ax = 0, ay = 0, bx = 0, by = 0, countA = 0, countB = 0;
    const pair = b.pair || [[], []];
    const idsA = pair[0] || [];
    const idsB = pair[1] || [];
    idsA.forEach(id => {
      const u = uidByIdeaId[String(id)];
      const n = coreNodes.find(c => c.uid === u);
      if(n){ ax += n.world.x; ay += n.world.y; countA++; }
    });
    idsB.forEach(id => {
      const u = uidByIdeaId[String(id)];
      const n = coreNodes.find(c => c.uid === u);
      if(n){ bx += n.world.x; by += n.world.y; countB++; }
    });
    let mx, my;
    if(countA > 0 && countB > 0){
      ax /= countA; ay /= countA; bx /= countB; by /= countB;
      mx = (ax + bx) / 2; my = (ay + by) / 2;
    } else {
      const ang = -Math.PI / 2 + idx * (Math.PI * 2 / Math.max(bridgesRaw.length, 1));
      mx = Math.cos(ang) * 42; my = Math.sin(ang) * 42;
    }
    bridgeNodes.push(Object.assign({}, b, {
      uid: bridgeUid(b.id),
      ideaId: b.id,
      world: { x: mx, y: my },
      r: 20,
      label: '桥梁',
      clusterIndex: -1
    }));
  });

  const allNodes = coreNodes.concat(frontierNodes, bridgeNodes);

  // ---- 4) 边集合 ----
  const edges = [];
  let edgeSeq = 0;
  const addEdge = (aUid, bUid, kind, extra) => {
    if(!aUid || !bUid || aUid === bUid) return;
    edges.push(Object.assign({ id: 'e' + (edgeSeq++), a: aUid, b: bUid, kind: kind }, extra || {}));
  };

  // 血缘边与跨界启发边
  coreNodes.forEach(n => {
    if(n.parentId != null){
      const pUid = uidByIdeaId[String(n.parentId)];
      if(pUid) addEdge(pUid, n.uid, 'lineage', { label: '血缘' });
    }
    if(n.inspiredById != null){
      const srcUid = uidByIdeaId[String(n.inspiredById)];
      if(srcUid) addEdge(srcUid, n.uid, 'inspired', { label: '启发' });
    }
  });
  // 关联边（graph_links）
  links.forEach(l => {
    const aUid = uidByIdeaId[String(l.sourceIdeaId)];
    const bUid = uidByIdeaId[String(l.targetIdeaId)];
    const isBridgeLink = l.linkType === 'bridge_adopt';
    if(aUid && bUid){
      addEdge(aUid, bUid, isBridgeLink ? 'bridge-link' : 'link', {
        label: isBridgeLink ? '桥梁采纳' : (l.linkType === 'frontier_adopt' ? '边界采纳' : '手动'),
        reason: l.reason || ''
      });
    }
    // 已采纳的结构洞桥梁补充绘制第二条桥臂（bridgeNode <-> clusterB 代表节点）
    if(isBridgeLink && bUid && Array.isArray(l.bridgePair) && l.bridgePair.length >= 2){
      const sideB = l.bridgePair[1];
      const repBId = Array.isArray(sideB) ? sideB[0] : sideB;
      const repBUid = repBId != null ? uidByIdeaId[String(repBId)] : null;
      if(repBUid && repBUid !== aUid){
        addEdge(bUid, repBUid, 'bridge-link', { label: '桥梁采纳', reason: l.reason || '' });
      }
    }
  });
  // 边界连线（锚点 → 边界节点）
  frontierNodes.forEach(n => {
    const anchorUid = n.anchorId != null ? uidByIdeaId[String(n.anchorId)] : null;
    if(anchorUid) addEdge(anchorUid, n.uid, 'frontier', { label: '边界' });
  });
  // 桥梁双臂
  bridgeNodes.forEach(b => {
    const repAUid = b.repA != null ? uidByIdeaId[String(b.repA)] : null;
    const repBUid = b.repB != null ? uidByIdeaId[String(b.repB)] : null;
    addEdge(b.uid, repAUid, 'bridge', { label: '桥梁', reason: b.reason || '' });
    addEdge(b.uid, repBUid, 'bridge', { label: '桥梁', reason: b.reason || '' });
  });

  // 时间轴首次出现序号（按节点 ideaId 映射）；边取两端较大值
  allNodes.forEach(n => {
    const seq = seqByIdeaId[String(n.ideaId)];
    if(seq != null) n.firstSeenSeq = seq;
  });
  const seqByUid = {};
  allNodes.forEach(n => { if(n.firstSeenSeq != null) seqByUid[n.uid] = n.firstSeenSeq; });
  edges.forEach(e => {
    const sa = seqByUid[e.a], sb = seqByUid[e.b];
    if(sa != null || sb != null) e.firstSeenSeq = Math.max(sa || 0, sb || 0);
  });

  return {
    nodes: allNodes,
    edges: edges,
    zones: ZONES,
    clusters: clusterMeta
  };
}

module.exports = { computeLayout, ZONES, mulberry32, relaxAngles, forceLayoutCluster, coreUid, frontierUid, bridgeUid };
