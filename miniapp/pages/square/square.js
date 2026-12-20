/* 灵感广场：登录门禁 + 列表 + 搜索筛选 + 共鸣 + 收藏 */
const { getSession, listPublicIdeas, resonate, unresonate, myResonanceIds, allResonanceCounts,
  favorite, unfavorite, myFavoriteIds, allFavoriteCounts } = require('../../utils/store');

const PALETTE = ['#4f46e5','#0891b2','#059669','#d97706','#7c3aed','#e11d48'];

function timeText(iso){
  const d = new Date(iso);
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
}

Page({
  data: {
    authState: 'checking',
    loading: true,
    ideas: [], filtered: [], disciplines: [], activeDisc: '', keyword: '',
    resIds: [], resCounts: {}, favIds: [], favCounts: {},
    reportShow: false, reportIdea: null
  },

  async onShow(){
    const session = await getSession();
    getApp().setSession(session);
    if(!session){ this.setData({ authState: 'signed-out', loading: false }); return; }
    this.setData({ authState: 'signed-in' });
    await this.loadIdeas();
  },

  async loadIdeas(){
    this.setData({ loading: true });
    const uid = getApp().globalData.uid;
    const res = await listPublicIdeas(uid);
    if(res.error){ this.setData({ loading: false }); wx.showToast({ title:'加载失败，请重试', icon:'none' }); return; }
    const ideas = (res.data||[]).map((i,idx)=>{
      i.avatar = (i.ownerName||'匿').slice(0,1);
      i.color = PALETTE[(idx + (i.ownerName||'').length) % PALETTE.length];
      i.timeText = timeText(i.createdAt);
      i.hashShort = (i.hash||'').replace('sha256:','').slice(0,10);
      return i;
    });
    const discSet = new Set();
    ideas.forEach(i => (i.analysis.disciplines||[]).forEach(d=>discSet.add(d.name)));
    const resIds = await myResonanceIds(uid);
    const resCounts = await allResonanceCounts();
    const favIds = await myFavoriteIds(uid);
    const favCounts = await allFavoriteCounts();
    ideas.forEach(i=>{
      i.resonated = resIds.indexOf(i.id) >= 0;
      i.resCount = resCounts[i.id] || 0;
      i.favorited = favIds.indexOf(i.id) >= 0;
      i.favCount = favCounts[i.id] || 0;
    });
    this.setData({ ideas, disciplines: Array.from(discSet).sort(), resIds, resCounts, favIds, favCounts, loading: false }, ()=>this.applyFilter());
  },

  onSignedIn(){ getApp().resetSession && getApp().resetSession(); this.onShow(); },

  async onPullDownRefresh(){
    await this.loadIdeas();
    wx.stopPullDownRefresh();
  },

  onSearch(e){
    this.setData({ keyword: e.detail.value }, ()=>this.applyFilter());
  },

  filterDisc(e){
    const d = e.currentTarget.dataset.d;
    this.setData({ activeDisc: d }, ()=>this.applyFilter());
  },

  applyFilter(){
    const kw = (this.data.keyword||'').trim().toLowerCase();
    const d = this.data.activeDisc;
    const list = this.data.ideas.filter(i=>{
      const matchDisc = !d || (i.analysis.disciplines||[]).some(x=>x.name===d);
      const hay = (i.title+' '+i.content+' '+(i.analysis.concepts||[]).map(c=>c.name).join(' ')).toLowerCase();
      return matchDisc && (!kw || hay.indexOf(kw)>=0);
    });
    this.setData({ filtered: list });
  },

  async onResonate(e){
    const id = Number(e.currentTarget.dataset.id);
    const uid = getApp().globalData.uid;
    if(!uid){ wx.showToast({ title:'请先登录', icon:'none' }); return; }
    const target = this.data.ideas.find(i=>i.id===id);
    if(!target) return;
    if(target.resonated){
      const r = await unresonate(id, uid);
      if(!r.error){
        target.resonated = false;
        target.resCount = Math.max(0,(target.resCount||1)-1);
      }
    } else {
      const r = await resonate(id, uid);
      if(!r.error){
        target.resonated = true;
        target.resCount = (target.resCount||0)+1;
      } else {
        wx.showToast({ title:'操作失败', icon:'none' });
        return;
      }
    }
    this.setData({ ideas: this.data.ideas }, ()=>this.applyFilter());
  },

  async onFavorite(e){
    const id = Number(e.currentTarget.dataset.id);
    const uid = getApp().globalData.uid;
    if(!uid){ wx.showToast({ title:'请先登录', icon:'none' }); return; }
    const target = this.data.ideas.find(i=>i.id===id);
    if(!target) return;
    if(target.favorited){
      const r = await unfavorite(id, uid);
      if(!r.error){
        target.favorited = false;
        target.favCount = Math.max(0,(target.favCount||1)-1);
        wx.showToast({ title:'已取消收藏', icon:'none' });
      }
    } else {
      const r = await favorite(id, uid);
      if(!r.error){
        target.favorited = true;
        target.favCount = (target.favCount||0)+1;
        wx.showToast({ title:'已收藏，可在个人中心查看', icon:'none' });
      } else {
        wx.showToast({ title:'操作失败', icon:'none' });
        return;
      }
    }
    this.setData({ ideas: this.data.ideas }, ()=>this.applyFilter());
  },

  onReport(e){
    const id = e.currentTarget.dataset.id;
    const i = this.data.ideas.find(x=>String(x.id)===String(id)) || null;
    this.setData({ reportShow: true, reportIdea: i || { id, title:'', hash:'' } });
  },
  onReportClose(){ this.setData({ reportShow: false }); },
  onReportCopy(e){
    const text = e.detail && e.detail.text;
    if(text) wx.setClipboardData({ data: text });
  },

  openDetail(e){
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
  },

  goCapture(){ wx.switchTab({ url: '/pages/capture/capture' }); }
});
