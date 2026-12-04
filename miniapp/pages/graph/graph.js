/* 多维关联图谱：人物/科学知识/学科/底层逻辑 四维度可叠加切换 */
const { getSession, listIdeas, favorite, unfavorite, myFavoriteIds } = require('../../utils/store');
const analysis = require('../../utils/analysis');

const DIM_META = {
  person:  { name: '人物主线', color: '#4f46e5', activeStyle: 'background:#eef2ff;color:#4f46e5;border-color:#c7d2fe' },
  science: { name: '科学知识', color: '#0891b2', activeStyle: 'background:#ecfeff;color:#0891b2;border-color:#a5f3fc' },
  disc:    { name: '学科基础', color: '#7c3aed', activeStyle: 'background:#f5f3ff;color:#7c3aed;border-color:#ddd6fe' },
  logic:   { name: '底层逻辑', color: '#d97706', activeStyle: 'background:#fffbeb;color:#d97706;border-color:#fde68a' }
};

Page({
  data: {
    authState: 'checking', loading: true,
    allIdeas: [],
    dims: [], activeDims: ['person','science','disc','logic'],
    nodes: [], conceptNodes: [], edges: [], edgeLabels: [], showEdgeLabels: true,
    groups: [], groupColor: '#4f46e5', groupName: '人物主线', relations: [],
    convergences: [], showLogicSection: true, graphHint: '',
    insights: { creators:0, concepts:0, convergences:0 }, insightCards: []
  },

  async onShow(){
    const session = await getSession();
    getApp().setSession(session);
    if(!session){ this.setData({ authState:'signed-out', loading:false }); return; }
    this.setData({ authState:'signed-in' });
    const dims = Object.keys(DIM_META).map(k=>({
      key:k, name:DIM_META[k].name, color:DIM_META[k].color,
      activeStyle:DIM_META[k].activeStyle, on:this.data.activeDims.indexOf(k)>=0
    }));
    this.setData({ dims });
    await this.loadData();
  },

  onSignedIn(){ getApp().resetSession(); this.onShow(); },

  async loadData(){
    this.setData({ loading:true });
    const uid = getApp().globalData.uid;
    const res = await listIdeas(uid);
    const ideas = res.error ? [] : (res.data||[]);
    const favIds = await myFavoriteIds(uid);
    ideas.forEach(i=>{ i.favorited = favIds.indexOf(i.id)>=0; });
    this.setData({ allIdeas: ideas, loading:false }, ()=>this.render());
  },

  toggleDim(e){
    const key = e.currentTarget.dataset.key;
    let active = this.data.activeDims.slice();
    const idx = active.indexOf(key);
    if(idx>=0){ if(active.length===1){ wx.showToast({title:'至少保留一个维度',icon:'none'}); return; } active.splice(idx,1); }
    else active.push(key);
    const dims = this.data.dims.map(d=>({ ...d, on: active.indexOf(d.key)>=0 }));
    this.setData({ activeDims: active, dims }, ()=>this.render());
  },

  // 画布约 750rpx 宽、560rpx 高：x 是宽度百分比(1%≈7.5rpx)，y 是高度百分比(1%≈5.6rpx)
  edgeStyle(p1, p2, color, wide, op, pattern){
    const dx = (p2.x - p1.x)*7.5, dy = (p2.y - p1.y)*5.6;
    const len = Math.sqrt(dx*dx + dy*dy);
    const ang = Math.atan2(dy, dx)*180/Math.PI;
    let bg = color;
    if(pattern === 'dash') bg = 'repeating-linear-gradient(90deg,'+color+' 0,'+color+' 12rpx,transparent 12rpx,transparent 22rpx)';
    else if(pattern === 'dot') bg = 'repeating-linear-gradient(90deg,'+color+' 0,'+color+' 5rpx,transparent 5rpx,transparent 13rpx)';
    return {
      mx:(p1.x+p2.x)/2, my:(p1.y+p2.y)/2,
      len:Math.max(8,Math.round(len)), ang:Math.round(ang*10)/10,
      bg, op, wide
    };
  },

  render(){
    const ideas = this.data.allIdeas;
    const active = this.data.activeDims;
    const has = k => active.indexOf(k) >= 0;

    // ---- 同名不同账号需区分：按姓名统计不同 ownerId，多个账号用甲乙丙标注；同一账号（含合并后的虚拟用户）不区分 ----
    const nameGroups = {};
    ideas.forEach(i=>{
      const nm = i.ownerName || '匿名';
      const id = i.ownerId || nm;
      if(!nameGroups[nm]) nameGroups[nm] = [];
      if(nameGroups[nm].indexOf(id) < 0) nameGroups[nm].push(id);
    });
    const displayName = {};
    const marks = ['甲','乙','丙','丁','戊','己','庚','辛'];
    Object.keys(nameGroups).forEach(nm=>{
      const ids = nameGroups[nm];
      ids.forEach((id,k)=>{ displayName[id] = ids.length > 1 ? nm + '（' + (marks[k]||(k+1)) + '）' : nm; });
    });
    const nameOf = i => displayName[i.ownerId || (i.ownerName||'匿名')] || i.ownerName || '匿名';

    // ---- 概念节点：仅「科学知识」维度开启时显示，与青色连线/标注同步 ----
    const cc = {};
    ideas.forEach(i=>(i.analysis.concepts||[]).forEach(c=>{ cc[c.name]=(cc[c.name]||0)+1; }));
    const conceptNames = Object.keys(cc).sort((a,b)=>cc[b]-cc[a]).slice(0,8);
    const conceptPos = {};
    const conceptNodes = [];
    if(has('science')){
      conceptNames.forEach((name,k)=>{
        const a = (k/Math.max(conceptNames.length,1))*Math.PI*2 - Math.PI/2;
        const x = 50 + Math.cos(a)*20, y = 46 + Math.sin(a)*18;
        conceptPos[name] = { x, y };
        conceptNodes.push({
          name, label: name.length>5?name.slice(0,5):name, x, y,
          size: 40 + Math.min(cc[name],5)*6
        });
      });
    }

    // ---- 灵感节点：外环，颜色随首个启用维度 ----
    const primary = active[0];
    this.setData({ groupColor: DIM_META[primary].color, groupName: DIM_META[primary].name });
    const shown = ideas.slice(0, 12);
    const nodes = [];
    const ideaPos = {};
    shown.forEach((idea,idx)=>{
      const a = (idx/Math.max(shown.length,1))*Math.PI*2 - Math.PI/2;
      const x = 50 + Math.cos(a)*38, y = 46 + Math.sin(a)*34;
      ideaPos[idea.id] = { x, y };
      const color = has('person') ? DIM_META.person.color : DIM_META[primary].color;
      nodes.push({
        id:idea.id,
        label: idea.title.length>7?idea.title.slice(0,7)+'…':idea.title,
        color, x, y,
        // 人物主线开启时，在节点上标注提出者姓名（同名不同账号已区分）；关闭则为空，随维度同步消失
        ownerLabel: has('person') ? nameOf(idea) : '',
        ownerColor: DIM_META.person.color
      });
    });

    // ---- 连线：四种维度分别控制，未启用则完全不画；每条线注明维度/角度 ----
    const edges = [], edgeLabels = [], relations = [];
    const addEdge = (k, p1, p2, dim, label, color, wide, op, pattern, angle, aTitle, bTitle)=>{
      edges.push(Object.assign({ k }, this.edgeStyle(p1, p2, color, wide, op, pattern)));
      if(label) edgeLabels.push({ k:'L'+k, text:label, mx:(p1.x+p2.x)/2, my:(p1.y+p2.y)/2, color });
      relations.push({ k:'R'+k, dim, color, angle, aTitle, bTitle });
    };
    // 科学知识：灵感 → 它包含的概念（青色实线），标注概念名
    if(has('science')){
      shown.forEach((idea,idx)=>{
        (idea.analysis.concepts||[]).forEach(c=>{
          if(!conceptPos[c.name]) return;
          const strong = (c.hit||0) >= 2;
          addEdge('s'+idx+'-'+c.name, ideaPos[idea.id], conceptPos[c.name], '科学知识',
            c.name.slice(0,4), DIM_META.science.color, strong?3:1.6, strong?0.7:0.4, null,
            '包含概念「'+c.name+'」', idea.title, '概念·'+c.name);
        });
      });
    }
    // 人物 / 学科 / 底层逻辑：两两灵感之间，标注维度角度
    for(let a=0;a<shown.length;a++){
      for(let b=a+1;b<shown.length;b++){
        const A = shown[a], B = shown[b];
        const p1 = ideaPos[A.id], p2 = ideaPos[B.id];
        if(has('person') && A.ownerId === B.ownerId){
          addEdge('p'+a+'-'+b, p1, p2, '人物主线', '同作者', DIM_META.person.color, 2, 0.6, 'dash',
            '同一提出者：'+(A.ownerName||'匿名'), A.title, B.title);
        }
        if(has('disc')){
          const da = new Set((A.analysis.disciplines||[]).map(x=>x.name));
          const sharedDisc = (B.analysis.disciplines||[]).filter(x=>da.has(x.name)).map(x=>x.name);
          if(sharedDisc.length){
            addEdge('d'+a+'-'+b, p1, p2, '学科基础', sharedDisc[0].slice(0,4), DIM_META.disc.color, 2, 0.55, 'dot',
              '共享学科：'+sharedDisc.join('、'), A.title, B.title);
          }
        }
        if(has('logic') && analysis.isConvergent(A,B)){
          const shared = analysis.sharedConcepts(A,B);
          addEdge('l'+a+'-'+b, p1, p2, '底层逻辑', '跨域汇聚', DIM_META.logic.color, 3.6, 0.8, null,
            '不同学科、机制同源：'+shared.slice(0,3).join('、'), A.title, B.title);
        }
      }
    }
    this.setData({ nodes, conceptNodes, edges, edgeLabels, relations });

    // ---- 洞察卡：只显示已启用维度对应的卡，文字与线条/标注同步开关 ----
    let convCount = 0;
    for(let a=0;a<ideas.length;a++)for(let b=a+1;b<ideas.length;b++)if(analysis.isConvergent(ideas[a],ideas[b]))convCount++;
    const insightCards = [];
    if(has('person')) insightCards.push({ key:'person', ico:'👤', bg:'#eef2ff', color:'#4f46e5',
      num:new Set(ideas.map(i=>i.ownerId)).size, lb:'位创造者', desc:'人物主线：同作者虚线相连' });
    if(has('science')) insightCards.push({ key:'science', ico:'🧬', bg:'#ecfeff', color:'#0891b2',
      num:conceptNames.length, lb:'个科学概念', desc:'青线：灵感连向所含概念' });
    if(has('disc')){
      const discSet = new Set();
      ideas.forEach(i=>(i.analysis.disciplines||[]).forEach(x=>discSet.add(x.name)));
      insightCards.push({ key:'disc', ico:'📚', bg:'#f5f3ff', color:'#7c3aed',
        num:discSet.size, lb:'个学科基础', desc:'紫点线：共享学科相连' });
    }
    if(has('logic')) insightCards.push({ key:'logic', ico:'🌉', bg:'#fffbeb', color:'#d97706',
      num:convCount, lb:'组跨域汇聚', desc:'橙线：学科不同、机制同源' });
    this.setData({
      insights:{ creators:new Set(ideas.map(i=>i.ownerId)).size, concepts:conceptNames.length, convergences:convCount },
      insightCards,
      graphHint:'当前显示：'+active.map(k=>DIM_META[k].name).join(' · ')+'；点节点看详情'
    });

    // ---- 分组：以第一个启用维度为准；人物主线按账号 ID 分组（同名不同账号分开）----
    const map = {};
    ideas.forEach(i=>{
      let keys = [];
      if(primary==='person') keys = [{ k:i.ownerId||('name:'+(i.ownerName||'匿名')), label:nameOf(i) }];
      else if(primary==='science') keys = (i.analysis.concepts||[]).map(c=>({ k:c.name, label:c.name }));
      else if(primary==='disc') keys = (i.analysis.disciplines||[]).map(d=>({ k:d.name, label:d.name }));
      else if(primary==='logic') keys = (i.analysis.logic||[]).map(l=>({ k:String(l), label:String(l) }));
      if(!keys.length) keys = [{ k:'未分类', label:'未分类' }];
      keys.forEach(({k,label})=>{
        if(!map[k]) map[k] = { label, items:[] };
        map[k].items.push({ id:i.id, title:i.title, favorited:i.favorited });
      });
    });
    const groups = Object.keys(map).map(k=>({
      name: map[k].label, count: map[k].items.length, items: map[k].items
    })).sort((a,b)=>b.count-a.count).slice(0,8);
    this.setData({ groups });

    // ---- 跨域汇聚明细：仅「底层逻辑」维度开启时显示，与橙线/标注同步 ----
    const conv = [];
    if(has('logic')){
      for(let a=0;a<ideas.length;a++){
        for(let b=a+1;b<ideas.length;b++){
          if(analysis.isConvergent(ideas[a],ideas[b])){
            const shared = analysis.sharedConcepts(ideas[a],ideas[b]);
            conv.push({
              k: a+'-'+b,
              aTitle: ideas[a].title.length>10?ideas[a].title.slice(0,10)+'…':ideas[a].title,
              bTitle: ideas[b].title.length>10?ideas[b].title.slice(0,10)+'…':ideas[b].title,
              sharedText: shared.join('、'),
              desc: '不同学科、相同机制'
            });
          }
        }
      }
    }
    this.setData({ convergences: conv.slice(0,6), showLogicSection: has('logic') });
  },

  toggleEdgeLabels(){
    this.setData({ showEdgeLabels: !this.data.showEdgeLabels });
  },

  showConceptDetail(e){
    const name = e.currentTarget.dataset.name;
    const list = this.data.allIdeas.filter(i=>(i.analysis.concepts||[]).some(c=>c.name===name));
    wx.showModal({
      title: '科学知识 · ' + name,
      content: '「' + name + '」出现在 ' + list.length + ' 条灵感中：\n\n' + list.map((i,idx)=>(idx+1)+'. '+i.title).join('\n'),
      showCancel: false, confirmText: '知道了'
    });
  },

  async onFavorite(e){
    const id = Number(e.currentTarget.dataset.id);
    const uid = getApp().globalData.uid;
    if(!uid){ wx.showToast({ title:'请先登录', icon:'none' }); return; }
    const target = this.data.allIdeas.find(i=>i.id===id);
    if(!target) return;
    if(target.favorited){
      const r = await unfavorite(id, uid);
      if(!r.error){ target.favorited = false; wx.showToast({ title:'已取消收藏', icon:'none' }); }
    } else {
      const r = await favorite(id, uid);
      if(!r.error){ target.favorited = true; wx.showToast({ title:'已收藏', icon:'none' }); }
      else { wx.showToast({ title:'操作失败', icon:'none' }); return; }
    }
    this.setData({ allIdeas: this.data.allIdeas }, ()=>this.render());
  },

  openDetail(e){
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url:'/pages/detail/detail?id='+id });
  },

  goPriority(){
    wx.navigateTo({ url:'/pages/priority/priority' });
  }
});
