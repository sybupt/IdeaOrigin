/* 图谱：Canvas 2D 可缩放私人知识图谱 + 知识迷雾/骨架盲盒 + 结构洞桥梁 + 演化时间轴 */
const store = require('../../utils/store');
const { computeLayout } = require('../../utils/graph-layout');
const matcher = require('../../utils/frontier-matcher');
const reporter = require('../../utils/report-exporter');

const EMPTY_ANALYSIS = { concepts: [], disciplines: [], dependencies: [], logic: [], summary: '' };

function mapCoreNode(idea, kind){
  return {
    id: idea.id,
    kind: kind,
    title: idea.title || '',
    parentId: idea.parentId != null ? idea.parentId : null,
    inspiredById: idea.inspiredById != null ? idea.inspiredById : null,
    ownerId: idea.ownerId || '',
    ownerName: idea.ownerName || '',
    visibility: idea.visibility === 'private' ? 'private' : 'public',
    skeletonDiscoverable: !!idea.skeletonDiscoverable,
    projectTag: idea.projectTag || '',
    relation: idea.relation || 'root',
    branchName: idea.branchName || '',
    createdAt: idea.createdAt,
    hash: idea.hash || '',
    summary: (idea.analysis && idea.analysis.summary) || idea.summary || '',
    analysis: idea.analysis || EMPTY_ANALYSIS
  };
}

function frontierNodeOf(cand, anchorId){
  const kind = cand.isSkeleton ? 'skeleton' : 'frontier-public';
  return {
    id: cand.id,
    kind: kind,
    title: cand.title || '',
    ownerId: cand.ownerId || '',
    ownerName: cand.ownerName || '',
    visibility: cand.visibility === 'private' ? 'private' : 'public',
    isFrontier: true,
    isSkeleton: !!cand.isSkeleton,
    isUnlocked: !!cand.isUnlocked,
    anchorId: anchorId != null ? anchorId : null,
    summary: (cand.analysis && cand.analysis.summary) || cand.summary || '',
    analysis: cand.analysis || EMPTY_ANALYSIS
  };
}

function bridgeRawOf(b){
  const cand = b.candidate || {};
  const analysis = cand.analysis || (b.node && b.node.analysis) || EMPTY_ANALYSIS;
  return {
    id: b.node.id,
    kind: 'bridge',
    title: b.node.title || cand.title || '结构洞桥梁',
    ownerId: cand.ownerId || '',
    ownerName: cand.ownerName || '',
    visibility: cand.visibility === 'private' ? 'private' : 'public',
    isSkeleton: !!cand.isSkeleton,
    isUnlocked: !!cand.isUnlocked,
    isFrontier: true,
    reason: b.reason || '',
    pair: b.pair || [[], []],
    repA: b.repA,
    repB: b.repB,
    score: b.score || 0,
    summary: (analysis && analysis.summary) || '',
    analysis: analysis
  };
}

Page({
  data: {
    authState: 'checking', loading: true,
    mode: 'explore',
    layout: null,
    focusUid: '',
    drawerShow: false, drawerNode: null, drawerIdeas: [], handshakeStatus: '',
    timelineActive: false, timelineEvents: [], timelineCursor: 1, timelinePlaying: false, timelineSpeed: 1,
    tagOptions: ['全部记录'], activeTag: '全部记录',
    bridges: [],
    insight: { mine: 0, adopted: 0, frontier: 0, bridge: 0 },
    graphHint: '',
    findBridgeActive: false, findBridgePrompt: '', bridgeResults: [],
    exportH: 900
  },

  async onShow(){
    const gc = this.selectComponent('#graphCanvas');
    if(gc && gc.resume) gc.resume();
    const session = await store.getSession();
    getApp().setSession(session);
    if(!session){ this.setData({ authState: 'signed-out', loading: false }); return; }
    this.setData({ authState: 'signed-in' });
    await this.loadGraph();
  },

  onSignedIn(){ getApp().resetSession(); this.onShow(); },
  onHide(){
    this.stopPlayback();
    const gc = this.selectComponent('#graphCanvas');
    if(gc && gc.pause) gc.pause();
  },
  onUnload(){ this.stopPlayback(); },

  async loadGraph(){
    this.setData({ loading: true });
    const uid = getApp().globalData.uid;
    const results = await Promise.all([
      store.listMyIdeas(uid),
      store.getFrontierCandidates(200),
      store.listGraphLinks(uid),
      store.listHandshakes(uid)
    ]);
    const myRes = results[0], frontierRes = results[1], linkRes = results[2], hsRes = results[3];

    let frontierCandidates = frontierRes.error ? [] : (frontierRes.data || []);
    if(frontierRes.error){
      // RPC 尚未上线时的降级：用公开灵感充当边界候选
      const pub = await store.listPublicIdeas(uid);
      frontierCandidates = ((pub.error ? [] : pub.data) || [])
        .filter(i => i.ownerId !== uid)
        .map(i => Object.assign({}, i, { isFrontier: true, isSkeleton: false, isUnlocked: true }));
    }
    if(myRes.error){
      wx.showToast({ title: '加载灵感失败：' + (myRes.error.message || '请检查网络或云端表结构'), icon: 'none' });
    }
    const myIdeas = myRes.error ? [] : (myRes.data || []);
    const links = linkRes.error ? [] : (linkRes.data || []);
    const handshakes = hsRes.error ? [] : (hsRes.data || []);

    this._myIdeas = myIdeas;
    this._frontierCandidates = frontierCandidates;
    this._links = links;
    this._handshakes = handshakes;
    this._uid = uid;

    const candById = {};
    frontierCandidates.forEach(c => { candById[String(c.id)] = c; });
    const myIds = new Set(myIdeas.map(i => String(i.id)));

    // 已采纳的外部节点
    const adoptedIds = new Set();
    const adoptedNodes = [];
    links.forEach(l => {
      if(l.linkType !== 'frontier_adopt' && l.linkType !== 'bridge_adopt') return;
      const idStr = String(l.targetIdeaId);
      if(adoptedIds.has(idStr) || myIds.has(idStr)) return;
      const cand = candById[idStr];
      if(!cand) return;
      adoptedIds.add(idStr);
      adoptedNodes.push(mapCoreNode(cand, 'adopted'));
    });

    const coreRaw = myIdeas
      .map(i => mapCoreNode(i, i.visibility === 'private' ? 'mine-private' : 'mine-public'))
      .concat(adoptedNodes);

    const candidatePool = frontierCandidates.filter(c => !myIds.has(String(c.id)) && !adoptedIds.has(String(c.id)));

    // 结构洞桥梁（自动检测）
    const autoBridges = matcher.findAutoBridges(coreRaw, candidatePool, links, 3);
    const bridgeRaw = autoBridges.map(bridgeRawOf);
    const bridgeIds = new Set(bridgeRaw.map(b => String(b.id)));

    // 边界候选（排除桥梁候选）
    const frontierPool = candidatePool.filter(c => !bridgeIds.has(String(c.id)));
    const ranked = matcher.rankFrontierCandidates(coreRaw, frontierPool, 8);
    const frontierRaw = ranked.map(r => frontierNodeOf(r.candidate, r.anchorId));

    this._coreRaw = coreRaw;
    this._frontierRaw = frontierRaw;
    this._bridgeRaw = bridgeRaw;
    this._linksRaw = links;
    this._candidatePool = candidatePool;

    // 课题标签
    const tagSet = new Set();
    myIdeas.forEach(i => { if(i.projectTag) tagSet.add(i.projectTag); });
    const tagOptions = ['全部记录'].concat(Array.from(tagSet));
    const activeTag = tagOptions.indexOf(this.data.activeTag) >= 0 ? this.data.activeTag : '全部记录';

    const layout = computeLayout({ core: coreRaw, frontier: frontierRaw, bridges: bridgeRaw, links: links });
    this._exploreLayout = layout;
    this._timelineLayout = null;

    const events = reporter.buildTimelineEvents(myIdeas, links, {
      projectTag: activeTag === '全部记录' ? '' : activeTag
    });

    const bridgesView = bridgeRaw.map(b => ({
      id: b.id, title: b.title, reason: b.reason, isSkeleton: b.isSkeleton,
      pair: b.pair, repA: b.repA, repB: b.repB, pct: Math.round((b.score || 0) * 100)
    }));

    this.setData({
      layout: layout,
      focusUid: '',
      loading: false,
      mode: 'explore',
      timelineActive: false,
      tagOptions: tagOptions,
      activeTag: activeTag,
      timelineEvents: events,
      timelineCursor: events.length ? 1 : 0,
      timelinePlaying: false,
      bridges: bridgesView,
      insight: {
        mine: myIdeas.length,
        adopted: adoptedNodes.length,
        frontier: frontierRaw.length,
        bridge: bridgeRaw.length
      },
      drawerIdeas: myIdeas.map(i => ({ id: i.id, title: i.title })),
      drawerShow: false, drawerNode: null, handshakeStatus: '',
      graphHint: '单指拖拽平移 · 双指缩放 · 点击节点看详情 · 双击节点聚焦',
      findBridgeActive: false, findBridgePrompt: '', bridgeResults: []
    });
  },

  // ---------------- 模式切换 ----------------
  switchMode(e){
    const mode = e.currentTarget.dataset.mode;
    if(mode === this.data.mode) return;
    this.stopPlayback();
    if(mode === 'timeline'){
      const events = this.data.timelineEvents || [];
      const layout = this.buildTimelineLayout(events);
      this.setData({
        mode: 'timeline', layout: layout, timelineActive: true,
        timelineCursor: events.length ? 1 : 0, timelinePlaying: false
      });
    } else {
      this.setData({
        mode: 'explore', layout: this._exploreLayout,
        timelineActive: false, timelineCursor: 0, timelinePlaying: false
      });
    }
  },

  buildTimelineLayout(events){
    const seqByIdeaId = {};
    const includedIds = new Set();
    (events || []).forEach(e => {
      if(e.nodeId != null){
        includedIds.add(String(e.nodeId));
        if(seqByIdeaId[String(e.nodeId)] == null) seqByIdeaId[String(e.nodeId)] = e.seq;
      }
    });
    // 演化模式与导出快照仅保留当前筛选范围内的真实历史节点（隐藏未采纳的迷雾幽灵与无关课题）
    const filteredCore = (this._coreRaw || []).filter(n => includedIds.has(String(n.id)));
    const filteredLinks = (this._linksRaw || []).filter(l =>
      includedIds.has(String(l.sourceIdeaId)) && includedIds.has(String(l.targetIdeaId))
    );
    const layout = computeLayout({
      core: filteredCore, frontier: [],
      bridges: [], links: filteredLinks,
      seqByIdeaId: seqByIdeaId
    });
    this._timelineLayout = layout;
    return layout;
  },

  // ---------------- 时间轴回放 ----------------
  onScrub(e){
    this.stopPlayback();
    this.setData({ timelineCursor: e.detail.cursor, timelinePlaying: false });
  },
  onTogglePlay(){
    const total = (this.data.timelineEvents || []).length;
    if(!total) return;
    if(this.data.timelinePlaying){
      this.stopPlayback();
      this.setData({ timelinePlaying: false });
      return;
    }
    let cursor = this.data.timelineCursor || 1;
    if(cursor >= total) cursor = 1;
    this.setData({ timelineCursor: cursor, timelinePlaying: true });
    this.startPlayback();
  },
  startPlayback(){
    this.stopPlayback();
    this._timer = setInterval(() => {
      const total = (this.data.timelineEvents || []).length;
      const next = (this.data.timelineCursor || 0) + 1;
      if(next >= total){
        this.setData({ timelineCursor: total, timelinePlaying: false });
        this.stopPlayback();
        return;
      }
      this.setData({ timelineCursor: next });
    }, 650 / (this.data.timelineSpeed || 1));
  },
  stopPlayback(){
    if(this._timer){ clearInterval(this._timer); this._timer = null; }
  },
  onRestart(){
    this.stopPlayback();
    this.setData({ timelineCursor: (this.data.timelineEvents || []).length ? 1 : 0, timelinePlaying: false });
  },
  onSpeedChange(){
    const speed = this.data.timelineSpeed === 1 ? 2 : 1;
    this.setData({ timelineSpeed: speed });
    if(this.data.timelinePlaying){ this.startPlayback(); }
  },
  onTagChange(e){
    const tag = e.detail.tag;
    const events = reporter.buildTimelineEvents(this._myIdeas || [], this._links || [], {
      projectTag: tag === '全部记录' ? '' : tag
    });
    this.stopPlayback();
    const patch = { activeTag: tag, timelineEvents: events, timelineCursor: events.length ? 1 : 0, timelinePlaying: false };
    if(this.data.mode === 'timeline'){
      patch.layout = this.buildTimelineLayout(events);
      patch.timelineActive = true;
    }
    this.setData(patch);
  },

  // ---------------- 画布事件 ----------------
  onSelectNode(e){
    const node = e.detail && e.detail.node;
    if(!node) return;
    if(this.data.findBridgeActive){ this.handleBridgePick(node); return; }
    this.openDrawerFor(node);
  },
  onCanvasBackgroundTap(){
    if(this.data.findBridgeActive) return;
  },

  openDrawerFor(node){
    const uid = this._uid;
    let hsStatus = '';
    const hs = (this._handshakes || []).find(h => h.requesterUid === uid && h.targetIdeaId === node.ideaId);
    if(hs) hsStatus = hs.status;
    this.setData({ drawerShow: true, drawerNode: node, handshakeStatus: hsStatus, focusUid: node.uid || '' });
  },
  onDrawerClose(){ this.setData({ drawerShow: false, drawerNode: null, focusUid: '' }); },
  onTapAutoBridge(e){
    const idx = Number(e.currentTarget.dataset.idx);
    const raw = (this._bridgeRaw || [])[idx];
    if(!raw) return;
    const node = (this._exploreLayout && this._exploreLayout.nodes || []).find(n => n.uid === ('b:' + raw.id)) || raw;
    this.openDrawerFor(node);
  },

  onDrawerCreateBranch(e){ this.startInspiredBy(e.detail && e.detail.node); },
  onDrawerOpenDetail(e){
    const node = e.detail && e.detail.node;
    if(node && node.ideaId != null) wx.navigateTo({ url: '/pages/detail/detail?id=' + node.ideaId });
  },
  onDrawerHandshake(e){
    return this.submitHandshake(e.detail || {});
  },

  async submitHandshake(detail){
    const node = detail.node;
    if(!node) return;
    const r = await store.requestHandshake({
      targetUid: node.ownerId,
      targetIdeaId: node.ideaId,
      requesterIdeaId: detail.requesterIdeaId,
      message: detail.message || ''
    });
    if(r.error){ wx.showToast({ title: '发起失败：' + (r.error.message || '请重试'), icon: 'none' }); return; }
    wx.showToast({ title: '已发起握手，等待对方同意', icon: 'none' });
    await this.loadGraph();
  },

  // ---------------- 边界/桥梁采纳 ----------------
  findSourceIdeaId(node){
    if(node.anchorId != null){
      const anchor = (this._coreRaw || []).find(c => String(c.id) === String(node.anchorId));
      if(anchor) return anchor.id;
    }
    const mine = (this._myIdeas || [])[0];
    return mine ? mine.id : null;
  },
  onAdoptFrontier(e){ return this.adoptFrontierNode(e.detail && e.detail.node); },
  async adoptFrontierNode(node){
    if(!node) return;
    const src = this.findSourceIdeaId(node);
    if(src == null){ wx.showToast({ title: '请先记录一条自己的灵感作为起点', icon: 'none' }); return; }
    const r = await store.createGraphLink({
      sourceIdeaId: src, targetIdeaId: node.ideaId,
      linkType: 'frontier_adopt', reason: '边界节点采纳'
    });
    if(r.error){ wx.showToast({ title: '采纳失败：' + (r.error.message || '请重试'), icon: 'none' }); return; }
    wx.showToast({ title: '已点亮并接入你的图谱 ✦', icon: 'success' });
    this.setData({ drawerShow: false, drawerNode: null });
    await this.loadGraph();
  },
  onAdoptBridge(e){ return this.adoptBridgeNode(e.detail && e.detail.node); },
  async adoptBridgeNode(node){
    if(!node) return;
    const pair = node.pair || [null, null];
    const src = node.repA != null ? node.repA : (pair[0] && pair[0][0]);
    if(src == null){ wx.showToast({ title: '缺少桥梁起点，请重试', icon: 'none' }); return; }
    const r = await store.createGraphLink({
      sourceIdeaId: src, targetIdeaId: node.ideaId,
      linkType: 'bridge_adopt', bridgePair: pair, reason: node.reason || '结构洞桥梁采纳'
    });
    if(r.error){ wx.showToast({ title: '采纳失败：' + (r.error.message || '请重试'), icon: 'none' }); return; }
    wx.showToast({ title: '已采纳桥梁并接入图谱 🌉', icon: 'success' });
    this.setData({ drawerShow: false, drawerNode: null });
    await this.loadGraph();
  },
  startInspiredBy(node){
    if(!node) return;
    getApp().setInspireContext({
      id: node.ideaId,
      title: node.title || '图谱节点',
      isSkeleton: !!node.isSkeleton
    });
    wx.switchTab({ url: '/pages/capture/capture' });
  },

  // ---------------- 手动双节点找桥 ----------------
  toggleFindBridge(){
    const active = !this.data.findBridgeActive;
    this._bridgePick = [];
    this._manualResults = [];
    this.setData({
      findBridgeActive: active,
      findBridgePrompt: active ? '🌉 找桥：请点选第 1 个节点（你的图谱核心节点）' : '',
      focusUid: '',
      bridgeResults: []
    });
    if(active) wx.showToast({ title: '请依次点选两个节点', icon: 'none' });
  },
  handleBridgePick(node){
    const ideaId = node.ideaId != null ? node.ideaId : node.id;
    const isCore = (this._coreRaw || []).some(c => String(c.id) === String(ideaId));
    if(!isCore){ wx.showToast({ title: '请点选图谱核心区的节点', icon: 'none' }); return; }
    this._bridgePick = this._bridgePick || [];
    if(this._bridgePick.indexOf(ideaId) < 0) this._bridgePick.push(ideaId);
    if(this._bridgePick.length === 1){
      this.setData({ findBridgePrompt: '🌉 找桥：请再点选第 2 个节点', focusUid: node.uid || ('c:' + ideaId) });
      return;
    }
    if(this._bridgePick.length >= 2){
      this.setData({ focusUid: '' });
      this.runManualFindBridge(this._bridgePick[0], this._bridgePick[1]);
    }
  },
  runManualFindBridge(idA, idB){
    const core = this._coreRaw || [];
    const a = core.find(c => String(c.id) === String(idA));
    const b = core.find(c => String(c.id) === String(idB));
    if(!a || !b) return;
    const results = matcher.findBridgesForPair(a, b, this._candidatePool || [], 3);
    const views = results.map(r => ({
      candidateId: r.node.id,
      title: r.node.title || (r.candidate && r.candidate.title) || '',
      reason: r.reason,
      pct: Math.round((r.score || 0) * 100),
      isSkeleton: !!(r.candidate && r.candidate.isSkeleton)
    }));
    this._manualPair = [idA, idB];
    this._manualResults = results;
    this.setData({ findBridgeActive: false, findBridgePrompt: '', bridgeResults: views });
    if(!views.length) wx.showToast({ title: '未能找到合适的桥梁节点', icon: 'none' });
  },
  closeBridgeResults(){ this.setData({ bridgeResults: [] }); },
  onManualAdoptBridge(e){
    const idx = Number(e.currentTarget.dataset.idx);
    const r = (this._manualResults || [])[idx];
    if(!r) return;
    const pair = this._manualPair || [];
    this.adoptBridgeNode({
      ideaId: r.node.id, repA: pair[0],
      pair: [[pair[0]], [pair[1]]],
      reason: r.reason, title: r.node.title,
      isSkeleton: !!(r.candidate && r.candidate.isSkeleton)
    });
  },
  onManualBridgeInspired(e){
    const idx = Number(e.currentTarget.dataset.idx);
    const r = (this._manualResults || [])[idx];
    if(!r) return;
    this.startInspiredBy({
      ideaId: r.node.id, title: r.node.title,
      isSkeleton: !!(r.candidate && r.candidate.isSkeleton)
    });
  },

  // ---------------- 证据链导出 ----------------
  onExport(){
    if(!(this.data.timelineEvents || []).length){
      wx.showToast({ title: '暂无可导出的演化记录', icon: 'none' });
      return;
    }
    wx.showActionSheet({
      itemList: ['导出高清演化长图（保存相册）', '导出 Markdown 过程档案'],
      success: res => {
        if(res.tapIndex === 0) this.exportPoster();
        else if(res.tapIndex === 1) this.exportMarkdown();
      }
    });
  },
  exportPoster(){
    const allEvents = this.data.timelineEvents || [];
    const milestones = allEvents.slice(0, 30);
    const H = reporter.posterHeight(milestones.length);
    const layout = this._timelineLayout || this.buildTimelineLayout(allEvents);
    this.setData({ exportH: H }, () => {
      const query = wx.createSelectorQuery().in(this);
      query.select('#exportCanvas').fields({ node: true }).exec(async res => {
        const canvas = res && res[0] && res[0].node;
        if(!canvas){ wx.showToast({ title: '导出画布初始化失败', icon: 'none' }); return; }
        const ctx = canvas.getContext('2d');
        const W = 750, dpr = 2;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        if(ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        else ctx.scale(dpr, dpr);
        const branchCount = allEvents.filter(e => ['revision', 'continuation', 'fork'].indexOf(e.eventType) >= 0).length;
        const inspireCount = allEvents.filter(e => e.inspiredById != null || e.eventType === 'adopt_frontier' || e.eventType === 'adopt_bridge').length;
        const timeRange = allEvents.length
          ? (reporter.timeTextUTC(allEvents[0].time) + ' → ' + reporter.timeTextUTC(allEvents[allEvents.length - 1].time)) : '';
        reporter.drawPoster(ctx, {
          width: W, height: H, events: milestones, layout: layout,
          meta: {
            userName: getApp().globalData.userName || '探索者',
            projectTag: this.data.activeTag || '全部记录',
            timeRangeText: timeRange,
            nodeCount: allEvents.length, branchCount: branchCount, inspireCount: inspireCount
          }
        });
        try {
          const tempPath = await reporter.canvasToTempFile(canvas, W * dpr, H * dpr);
          wx.showModal({
            title: '演化报告已生成',
            content: '是否保存到手机相册？（点“取消”预览高清大图）',
            confirmText: '保存相册', cancelText: '预览',
            success: r => {
              if(r.confirm) reporter.saveImageToAlbum(tempPath).then(ok => { if(ok) wx.showToast({ title: '已保存到相册', icon: 'success' }); });
              else wx.previewImage({ urls: [tempPath] });
            }
          });
        } catch(err){
          wx.showToast({ title: '导出失败，请重试', icon: 'none' });
        }
      });
    });
  },
  exportMarkdown(){
    const events = this.data.timelineEvents || [];
    const tag = this.data.activeTag || '全部记录';
    const md = reporter.buildMarkdownReport({
      events: events,
      userName: getApp().globalData.userName || '探索者',
      projectTag: tag,
      exportedAt: new Date().toISOString()
    });
    const fname = 'IdeaOrigin_' + (tag === '全部记录' ? 'all' : tag) + '_' + reporter.dateOnly(new Date().toISOString());
    reporter.exportMarkdownReport({ markdown: md, fileName: fname }).then(res => {
      if(res.shared) wx.showToast({ title: '已生成 Markdown 并打开转发', icon: 'none' });
      else if(res.copied) wx.showToast({ title: 'Markdown 已复制到剪贴板', icon: 'none' });
      else wx.showToast({ title: '导出失败，请重试', icon: 'none' });
    });
  },

  onRefresh(){ wx.showToast({ title: '正在刷新…', icon: 'none' }); this.loadGraph(); },
  goPriority(){ wx.navigateTo({ url: '/pages/priority/priority' }); }
});
