/* 运行态势（管理员专属）：服务端 RPC 鉴权后返回全平台统计 */
const { cloud, listIdeas } = require('../../utils/store');
const analysis = require('../../utils/analysis');

function timeText(iso){
  if(!iso) return '—';
  const d = new Date(iso);
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
}

Page({
  data: {
    loading: true,
    denied: false,
    userCount: 0,
    explorerCount: 0,
    ideaCount: 0,
    linkCount: 0,
    visitCount: 0,
    resonanceCount: 0,
    favoriteCount: 0,
    boundAccountCount: 0,
    recentIdeas: [],
    updatedText: ''
  },

  onShow(){ this.load(); },

  onPullDownRefresh(){
    this.load().finally(()=>wx.stopPullDownRefresh());
  },

  async load(){
    this.setData({ loading:true, denied:false });
    let res;
    try { res = await cloud.database.rpc('get_admin_dashboard'); }
    catch(e){ res = { error: e }; }
    if(res && res.error){
      this.setData({ loading:false, denied:true });
      return;
    }
    let d = (res && res.data) || {};
    if(Array.isArray(d)) d = d[0] || {};
    if(typeof d !== 'object' || d.user_count === undefined){
      this.setData({ loading:false, denied:true });
      return;
    }
    // 跨域关联数量：与首页同口径（两两比对底层逻辑同源）
    let linkCount = 0;
    try {
      const ideasRes = await listIdeas(getApp().globalData.uid);
      const ideas = (ideasRes && ideasRes.data) || [];
      for(let a=0;a<ideas.length;a++){
        for(let b=a+1;b<ideas.length;b++){
          if(analysis.isConvergent(ideas[a], ideas[b])) linkCount++;
        }
      }
    } catch(e){ /* 关联数计算失败不影响主指标 */ }

    const recent = (d.recent_ideas || []).map(i => ({
      title: i.title,
      ownerName: i.owner_name || '匿名探索者',
      timeText: timeText(i.created_at)
    }));
    this.setData({
      loading:false,
      userCount: Number(d.user_count) || 0,
      explorerCount: Number(d.explorer_count) || 0,
      ideaCount: Number(d.idea_count) || 0,
      linkCount: linkCount,
      visitCount: Number(d.visit_count) || 0,
      resonanceCount: Number(d.resonance_count) || 0,
      favoriteCount: Number(d.favorite_count) || 0,
      boundAccountCount: Number(d.bound_account_count) || 0,
      recentIdeas: recent,
      updatedText: timeText(d.updated_at)
    });
  },

  onRefresh(){ this.load(); }
});
