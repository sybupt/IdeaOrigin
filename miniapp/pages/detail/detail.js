/* 灵感详情：完整解析 + 存证 + 查重 + 血缘分支 + 共鸣 + 收藏 */
const { getSession, listIdeas, resonate, unresonate, myResonanceIds, allResonanceCounts,
  favorite, unfavorite, myFavoriteIds } = require('../../utils/store');
const analysis = require('../../utils/analysis');

const REL_LABEL = { root:'主线 · 首次记录', revision:'更正分支', continuation:'延续分支', fork:'平行分支' };
const REL_CLS = { root:'green', revision:'amber', continuation:'violet', fork:'cyan' };

function relLabel(r){ return REL_LABEL[r] || '分支'; }
function relCls(r){ return REL_CLS[r] || 'gray'; }

function timeText(iso){
  const d = new Date(iso);
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
}

Page({
  data: { loading:true, idea:null, related:[], ancestors:[], ancestorPath:'', parent:null, children:[],
    reportShow:false, reportIdea:null },

  async onLoad(options){ this.ideaId = Number(options.id); },

  async onShow(){ await this.load(); },

  async load(){
    this.setData({ loading:true });
    const session = await getSession();
    // 统一账号（canonical_uid）：与 app.js / square / mine 保持一致，避免合并账号后归属误判
    const uid = session ? (session.appUid || session.user.id) : '';
    const res = await listIdeas(uid);
    if(res.error){ this.setData({ loading:false }); return; }
    const ideas = res.data || [];
    const idea = ideas.find(i=>i.id===this.ideaId);
    if(!idea){ this.setData({ loading:false, idea:null }); return; }
    idea.avatar = (idea.ownerName||'匿').slice(0,1);
    idea.timeText = timeText(idea.createdAt);
    idea._mine = uid ? idea.ownerId===uid : false;
    idea.relationLabel = relLabel(idea.relation);
    idea.relationCls = relCls(idea.relation);
    idea.isBranch = !!idea.parentId;
    idea.isPrivate = idea.visibility === 'private';
    idea.visBadge = idea.isPrivate ? (idea.skeletonDiscoverable ? '🌫️ 私有·骨架可发现' : '🔒 私有') : '🌍 公开';
    idea.isHandshakeUnlocked = idea.isPrivate && !idea._mine;
    const resIds = await myResonanceIds(uid);
    const counts = await allResonanceCounts();
    idea.resonated = resIds.indexOf(idea.id)>=0;
    idea.resCount = counts[idea.id]||0;
    const favIds = await myFavoriteIds(uid);
    idea.favorited = favIds.indexOf(idea.id)>=0;
    const relatedRaw = analysis.findRelated(ideas, idea, 6);
    const related = relatedRaw.map(r=>({
      id:r.o.id, o:r.o, pct:Math.round(r.score*100), type:r.type
    }));

    // 血缘：向上追溯主线，向下收集直接分支
    const byId = {};
    ideas.forEach(i=>{ byId[i.id] = i; });
    const ancestors = [];
    let cur = idea.parentId, guard = 0;
    while(cur && byId[cur] && guard++ < 10){
      const p = byId[cur];
      ancestors.unshift({ id:p.id, title:p.title, relation:p.relation||'root' });
      cur = p.parentId;
    }
    const ancestorPath = ancestors.length
      ? ancestors.map(a=>a.title).join(' › ') + ' › 本条'
      : '本条为主线首次记录';
    const parent = ancestors.length ? ancestors[ancestors.length-1] : null;
    const children = ideas.filter(i=>i.parentId===idea.id).map(i=>({
      id:i.id,
      title:i.title,
      branchName:i.branchName || i.title,
      relation:i.relation || 'root',
      relationLabel: relLabel(i.relation),
      relationCls: relCls(i.relation)
    }));

    this.setData({ idea, related, ancestors, ancestorPath, parent, children, loading:false });
  },

  async onResonate(){
    const uid = getApp().globalData.uid;
    if(!uid){ wx.showToast({ title:'请先登录', icon:'none' }); return; }
    const idea = this.data.idea;
    if(idea.resonated){
      await unresonate(idea.id, uid);
      idea.resonated = false; idea.resCount = Math.max(0,(idea.resCount||1)-1);
    } else {
      const r = await resonate(idea.id, uid);
      if(r.error){ wx.showToast({ title:'操作失败', icon:'none' }); return; }
      idea.resonated = true; idea.resCount = (idea.resCount||0)+1;
    }
    this.setData({ idea });
  },

  async onFavorite(){
    const uid = getApp().globalData.uid;
    if(!uid){ wx.showToast({ title:'请先登录', icon:'none' }); return; }
    const idea = this.data.idea;
    if(idea.favorited){
      const r = await unfavorite(idea.id, uid);
      if(r.error){ wx.showToast({ title:'操作失败', icon:'none' }); return; }
      idea.favorited = false;
      wx.showToast({ title:'已取消收藏', icon:'none' });
    } else {
      const r = await favorite(idea.id, uid);
      if(r.error){ wx.showToast({ title:'操作失败', icon:'none' }); return; }
      idea.favorited = true;
      wx.showToast({ title:'已收藏，可在个人中心查看', icon:'none' });
    }
    this.setData({ idea });
  },

  // 发布后不可删除/修改，更正与后续想法走分支
  onBranch(){
    const idea = this.data.idea;
    if(!idea || !idea._mine) return;
    getApp().setBranchContext({
      id: idea.id, title: idea.title, content: idea.content,
      manualDisc: idea.manualDisc || [], ownerName: idea.ownerName,
      // 分支继承上游可见性 / 课题标签
      visibility: idea.visibility || 'public',
      projectTag: idea.projectTag || ''
    });
    wx.switchTab({ url:'/pages/capture/capture' });
  },

  onReport(){
    const idea = this.data.idea;
    if(!idea) return;
    this.setData({ reportShow:true, reportIdea:idea });
  },
  onReportClose(){ this.setData({ reportShow:false }); },
  onReportCopy(e){
    const text = e.detail && e.detail.text;
    if(text) wx.setClipboardData({ data:text });
  },

  openLinked(e){
    const id = Number(e.currentTarget.dataset.id);
    if(id) wx.navigateTo({ url:'/pages/detail/detail?id='+id });
  }
});
