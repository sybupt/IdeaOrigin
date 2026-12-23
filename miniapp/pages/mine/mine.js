/* 个人中心：会话恢复 + 我的灵感 + 我的收藏 + 解析 + 查重结果 + 退出 */
const { getSession, listIdeas, signOut, myFavoriteIds, unfavorite, cloud } = require('../../utils/store');
const analysis = require('../../utils/analysis');

const REL_LABEL = { root:'主线记录', revision:'更正分支', continuation:'延续分支', fork:'平行分支' };

function timeText(iso){
  const d = new Date(iso);
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
}

Page({
  data: {
    authState:'checking', loading:true,
    userName:'探索者', userAvatar:'探', isAdmin:false,
    tab:'mine', myIdeas:[], favoriteIdeas:[], conceptCount:0, dupCount:0, favCount:0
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
    this.checkAdmin();
    await this.loadMine();
  },

  async checkAdmin(){
    try {
      const res = await cloud.database.rpc('is_admin');
      const v = Array.isArray(res && res.data) ? res.data[0] : (res && res.data);
      this.setData({ isAdmin: !!(res && !res.error && (v === true || v === 'true' || v === 't' || v === 1)) });
    } catch(e){ this.setData({ isAdmin:false }); }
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
      i.timeText = timeText(i.createdAt);
      i.relationLabel = REL_LABEL[i.relation] || '分支';
      i.isBranch = !!i.parentId;
      i.conceptsText = (i.analysis.concepts||[]).map(c=>c.name).join('、');
      i.discText = (i.analysis.disciplines||[]).map(d=>d.name).join('、');
      i.depText = (i.analysis.dependencies||[]).join('、');
      i.logicText = (i.analysis.logic||[]).join(' → ');
      (i.analysis.concepts||[]).forEach(c=>conceptSet.add(c.name));
      // 查重：与除自己外的其他灵感比对
      const others = all.filter(o=>o.id!==i.id);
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
    this.setData({ myIdeas:list, favoriteIdeas, conceptCount:conceptSet.size, dupCount, favCount:favoriteIdeas.length, loading:false });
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
  goDashboard(){ wx.navigateTo({ url:'/pages/dashboard/dashboard' }); },
  goCapture(){ wx.switchTab({ url:'/pages/capture/capture' }); },
  goGraph(){ wx.switchTab({ url:'/pages/graph/graph' }); },
  openLegal(e){ wx.navigateTo({ url:'/pages/legal/legal?doc='+e.currentTarget.dataset.doc }); },

  async onLogout(){
    const r = await wx.showModal({ title:'退出登录', content:'确定退出当前账号吗？', confirmColor:'#e11d48' });
    if(!r.confirm) return;
    await signOut();
    getApp().resetSession();
    this.setData({ authState:'signed-out', myIdeas:[], favoriteIdeas:[], favCount:0, isAdmin:false });
    wx.showToast({ title:'已退出', icon:'none' });
  }
});
