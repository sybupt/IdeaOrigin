/* 个人中心：会话恢复 + 我的灵感（可见性筛选）+ 我的收藏 + 握手收件箱 + 解析 + 查重结果 + 退出 */
const { getSession, listIdeas, signOut, myFavoriteIds, unfavorite,
  upgradeIdeaToPublic, setSkeletonDiscoverable, listHandshakes, respondHandshake, revokeHandshake } = require('../../utils/store');
const analysis = require('../../utils/analysis');

const REL_LABEL = { root:'主线记录', revision:'更正分支', continuation:'延续分支', fork:'平行分支' };
const HS_LABEL = { pending:'待处理', accepted:'已同意', rejected:'已拒绝', revoked:'已撤销' };

function timeText(iso){
  const d = new Date(iso);
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
}

Page({
  data: {
    authState:'checking', loading:true,
    userName:'探索者', userAvatar:'探',
    tab:'mine', myIdeas:[], displayIdeas:[], favoriteIdeas:[], conceptCount:0, dupCount:0, favCount:0,
    visibilityFilter:'all', myIdeasCount:0,
    handshakes: [], incomingPending: 0
  },

  async onShow(){
    const session = await getSession();
    getApp().setSession(session);
    if(!session){ this.setData({ authState:'signed-out', loading:false }); return; }
    this.setData({
      authState:'signed-in',
      userName: session.user.name || '探索者',
      userAvatar: (session.user.name||'探').slice(0,1)
    });
    await this.loadMine();
  },

  onSignedIn(){ getApp().resetSession(); this.onShow(); },

  async loadMine(){
    this.setData({ loading:true });
    const uid = getApp().globalData.uid;
    const res = await listIdeas(uid);
    if(res.error){ this.setData({ loading:false }); return; }
    const all = res.data||[];
    const mine = all.filter(i=>i.ownerId===uid);
    const conceptSet = new Set();
    let dupCount = 0;
    const list = mine.map(i=>{
      const isPrivate = i.visibility === 'private';
      i.timeText = timeText(i.createdAt);
      i.relationLabel = REL_LABEL[i.relation] || '分支';
      i.isBranch = !!i.parentId;
      i.isPrivate = isPrivate;
      i.visBadge = isPrivate ? (i.skeletonDiscoverable ? '🌫️ 私有·骨架可发现' : '🔒 私有') : '🌍 公开';
      i.visCls = isPrivate ? 'violet' : 'green';
      i.conceptsText = (i.analysis.concepts||[]).map(c=>c.name).join('、');
      i.discText = (i.analysis.disciplines||[]).map(d=>d.name).join('、');
      i.depText = (i.analysis.dependencies||[]).join('、');
      i.logicText = (i.analysis.logic||[]).join(' → ');
      (i.analysis.concepts||[]).forEach(c=>conceptSet.add(c.name));
      // 查重：与除自己外的其他灵感比对（公开库 + 本人私有库，排除握手解锁的他人私有记录）
      const others = all.filter(o=>o.id!==i.id && (o.visibility!=='private' || o.ownerId===uid));
      const related = analysis.findRelated(others, i, 20);
      if(related.length){
        const top = related[0];
        i.dup = { pct: Math.round(top.score*100), type: top.type };
        if(top.score>=0.2) dupCount++;
      } else {
        i.dup = null;
      }
      return i;
    });
    const favIds = await myFavoriteIds(uid);
    const favoriteIdeas = all.filter(i=>favIds.indexOf(i.id)>=0).map(i=>({
      id:i.id, title:i.title, content:i.content,
      ownerName:i.ownerName || '匿名探索者',
      timeText:timeText(i.createdAt),
      relationLabel:REL_LABEL[i.relation] || '分支',
      isBranch:!!i.parentId,
      conceptsText:(i.analysis.concepts||[]).map(c=>c.name).join('、'),
      discText:(i.analysis.disciplines||[]).map(d=>d.name).join('、')
    }));
    // 握手解锁请求收件箱
    const hsRes = await listHandshakes(uid);
    const handshakes = (hsRes.error ? [] : (hsRes.data||[])).map(h=>{
      const incoming = h.targetUid === uid;
      const targetTitle = (all.find(i=>i.id===h.targetIdeaId)||{}).title || ('#'+h.targetIdeaId);
      const reqTitle = h.requesterIdeaId
        ? ((all.find(i=>i.id===h.requesterIdeaId)||{}).title || ('#'+h.requesterIdeaId)) : '';
      return Object.assign({}, h, {
        incoming: incoming,
        targetTitle: targetTitle,
        reqTitle: reqTitle,
        unlockedId: h.status === 'accepted' ? (incoming ? h.requesterIdeaId : h.targetIdeaId) : null,
        statusText: HS_LABEL[h.status] || h.status,
        timeText: timeText(h.createdAt),
        canRespond: incoming && h.status === 'pending',
        canRevoke: !incoming && h.status === 'pending'
      });
    });
    const incomingPending = handshakes.filter(h=>h.incoming && h.status==='pending').length;
    const displayIdeas = this.filterIdeas(list, this.data.visibilityFilter);
    this.setData({
      myIdeas:list, myIdeasCount:list.length, displayIdeas, favoriteIdeas,
      conceptCount:conceptSet.size, dupCount, favCount:favoriteIdeas.length,
      handshakes:handshakes, incomingPending:incomingPending, loading:false
    });
  },

  filterIdeas(list, filter){
    return (list||[]).filter(i => filter === 'all' || (filter === 'private' ? i.isPrivate : !i.isPrivate));
  },
  applyVisibilityFilter(){
    this.setData({ displayIdeas: this.filterIdeas(this.data.myIdeas, this.data.visibilityFilter) });
  },
  onVisFilter(e){
    const f = e.currentTarget.dataset.f;
    this.setData({ visibilityFilter: f }, ()=>this.applyVisibilityFilter());
  },

  // private → public 单向升级（不可逆）
  onUpgradePublic(e){
    const id = Number(e.currentTarget.dataset.id);
    wx.showModal({
      title: '转为公开',
      content: '转为公开后，该灵感将进入灵感广场与全局关联，任何人可阅读正文；此操作不可逆（首次记录时间不变）。确认转为公开？',
      confirmText: '确认公开', cancelText: '再想想',
      success: async res => {
        if(!res.confirm) return;
        const r = await upgradeIdeaToPublic(id);
        if(r.error){ wx.showToast({ title:'操作失败：'+(r.error.message||'请重试'), icon:'none' }); return; }
        wx.showToast({ title:'已转为公开', icon:'success' });
        await this.loadMine();
      }
    });
  },

  // 切换「骨架可发现」开关（仅私有笔记）
  async onToggleSkeleton(e){
    const id = Number(e.currentTarget.dataset.id);
    const idea = this.data.myIdeas.find(i=>i.id===id);
    if(!idea) return;
    const next = !idea.skeletonDiscoverable;
    const r = await setSkeletonDiscoverable(id, next);
    if(r.error){ wx.showToast({ title:'操作失败：'+(r.error.message||'请重试'), icon:'none' }); return; }
    idea.skeletonDiscoverable = next;
    idea.visBadge = next ? '🌫️ 私有·骨架可发现' : '🔒 私有';
    wx.showToast({ title: next ? '已开启骨架发现' : '已关闭骨架发现', icon:'none' });
    this.setData({ myIdeas: this.data.myIdeas }, ()=>this.applyVisibilityFilter());
  },

  async onRespondHandshake(e){
    const id = Number(e.currentTarget.dataset.id);
    const status = e.currentTarget.dataset.status === 'accept' ? 'accepted' : 'rejected';
    const r = await respondHandshake(id, status);
    if(r.error){ wx.showToast({ title:'操作失败：'+(r.error.message||'请重试'), icon:'none' }); return; }
    wx.showToast({ title: status === 'accepted' ? '已同意互看' : '已拒绝', icon:'none' });
    await this.loadMine();
  },

  async onRevokeHandshake(e){
    const id = Number(e.currentTarget.dataset.id);
    const r = await revokeHandshake(id);
    if(r.error){ wx.showToast({ title:'操作失败：'+(r.error.message||'请重试'), icon:'none' }); return; }
    wx.showToast({ title:'已撤销', icon:'none' });
    await this.loadMine();
  },

  switchTab(e){
    this.setData({ tab:e.currentTarget.dataset.tab });
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  },

  async onUnfavorite(e){
    const id = Number(e.currentTarget.dataset.id);
    const uid = getApp().globalData.uid;
    if(!uid) return;
    const r = await unfavorite(id, uid);
    if(r.error){ wx.showToast({ title:'操作失败', icon:'none' }); return; }
    this.setData({ favoriteIdeas:this.data.favoriteIdeas.filter(i=>i.id!==id) });
    wx.showToast({ title:'已取消收藏', icon:'none' });
  },

  onExportData(){
    wx.showModal({
      title: '导出我的数据',
      content: '请发邮件至 1642157423@qq.com，主题写"导出数据"，并注明你的账号昵称。平台将在 30 个工作日内把你的灵感记录、解析结果与首次记录时间整理后发送到该邮箱。',
      confirmText: '复制邮箱', cancelText: '知道了',
      success: r => { if(r.confirm) wx.setClipboardData({ data:'1642157423@qq.com' }); }
    });
  },

  onAccountRequest(){
    wx.showModal({
      title: '注销 / 删除请求',
      content: '已发布灵感为保证存证完整性不可删除。如需注销账号或请求删除个人信息，请发邮件至 1642157423@qq.com 说明诉求；平台将在不破坏已发布存证的前提下，通过匿名化等最小必要方式处理，30 个工作日内回复。详见隐私政策"你的权利"。',
      confirmText: '复制邮箱', cancelText: '知道了',
      success: r => { if(r.confirm) wx.setClipboardData({ data:'1642157423@qq.com' }); }
    });
  },

  openDetail(e){ wx.navigateTo({ url:'/pages/detail/detail?id='+e.currentTarget.dataset.id }); },
  goCapture(){ wx.switchTab({ url:'/pages/capture/capture' }); },
  goGraph(){ wx.switchTab({ url:'/pages/graph/graph' }); },
  openLegal(e){ wx.navigateTo({ url:'/pages/legal/legal?doc='+e.currentTarget.dataset.doc }); },

  async onLogout(){
    const r = await wx.showModal({ title:'退出登录', content:'确定退出当前账号吗？', confirmColor:'#e11d48' });
    if(!r.confirm) return;
    await signOut();
    getApp().resetSession();
    this.setData({ authState:'signed-out', myIdeas:[], favoriteIdeas:[], favCount:0 });
    wx.showToast({ title:'已退出', icon:'none' });
  }
});
