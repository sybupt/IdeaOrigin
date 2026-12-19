/* 首页：产品介绍 + 平台概览 */
const { getSession } = require('../../utils/store');
const { readVisit } = require('../../utils/visits');

Page({
  data: {
    stats: { ideas: 0, people: 0, links: 0 },
    visits: 0
  },

  onShow(){
    this.refreshSession();
    this.loadStats();
    this.loadVisits();
  },

  // 访问量只读取展示，不在首页上报（上报已在 app.js onLaunch 完成）
  async loadVisits(){
    const app = getApp();
    let v = app.globalData.visits;
    if(v){
      this.setData({ visits: v });
      return;
    }
    // 启动上报尚未完成时，等待其结果，避免显示少 1
    if(app.globalData.visitsReady) v = await app.globalData.visitsReady;
    if(!v) v = await readVisit();
    if(v != null){
      app.globalData.visits = v;
      this.setData({ visits: v });
    }
  },

  async refreshSession(){
    const session = await getSession();
    getApp().setSession(session);
  },

  async loadStats(){
    const { listIdeas } = require('../../utils/store');
    const res = await listIdeas(getApp().globalData.uid);
    if(res.error || !res.data) return;
    const ideas = res.data;
    const people = new Set(ideas.map(i=>i.ownerId)).size;
    // 跨域关联组数：用共享机制概念的两个想法对估算
    const analysis = require('../../utils/analysis');
    let links = 0;
    for(let a=0;a<ideas.length;a++){
      for(let b=a+1;b<ideas.length;b++){
        if(analysis.isConvergent(ideas[a], ideas[b])) links++;
      }
    }
    this.setData({ stats: { ideas: ideas.length, people, links } });
  },

  goCapture(){ wx.switchTab({ url: '/pages/capture/capture' }); },
  goSquare(){ wx.switchTab({ url: '/pages/square/square' }); },
  openLegal(e){
    const doc = e.currentTarget.dataset.doc;
    wx.navigateTo({ url: '/pages/legal/legal?doc=' + doc });
  }
});
