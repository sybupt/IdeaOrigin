/* 法律三件套：用户协议 / 隐私政策 / 关于 */
const DOC_TITLES = {
  agreement: '用户协议',
  privacy: '隐私政策',
  about: '关于 IdeaOrigin',
  cite: '引用与署名'
};

Page({
  data: { doc: 'agreement', citeLBrace: '{{', citeRBrace: '}}' },

  onLoad(options){
    const doc = options.doc;
    if(doc && DOC_TITLES[doc]){
      this.setData({ doc });
      wx.setNavigationBarTitle({ title: DOC_TITLES[doc] });
    }
  },

  switchDoc(e){
    const doc = e.currentTarget.dataset.doc;
    this.setData({ doc });
    wx.setNavigationBarTitle({ title: DOC_TITLES[doc] || '法律与说明' });
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  }
});
