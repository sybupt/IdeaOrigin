/* 法律三件套：用户协议 / 隐私政策 / 关于 */
Page({
  data: { doc: 'agreement' },

  onLoad(options){
    const doc = options.doc;
    if(doc && ['agreement','privacy','about'].indexOf(doc)>=0){
      this.setData({ doc });
      wx.setNavigationBarTitle({ title: doc==='agreement' ? '用户协议' : (doc==='privacy' ? '隐私政策' : '关于 IdeaOrigin') });
    }
  },

  switchDoc(e){
    const doc = e.currentTarget.dataset.doc;
    this.setData({ doc });
    wx.setNavigationBarTitle({ title: doc==='agreement' ? '用户协议' : (doc==='privacy' ? '隐私政策' : '关于 IdeaOrigin') });
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  }
});
