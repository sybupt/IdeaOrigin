/* 侵权举报弹层：与网页版 reportIdea 完全一致 —— 提示 + 完整模板 + 复制/关闭 */
const REPORT_EMAIL = '1642157423@qq.com';

Component({
  properties: {
    show: { type: Boolean, value: false },
    idea: { type: Object, value: null }
  },
  data: { full: '' },

  observers: {
    'show, idea': function(show, idea){
      if(!show || !idea) return;
      const id = idea.id;
      const subject = '侵权举报 · 灵感 #' + id + '：' + (idea.title || '');
      const body = '【实名举报】\n真实姓名：\n联系方式（邮箱/电话）：\n\n'
        + '被举报灵感编号：#' + id + '\n内容指纹：' + (idea.hash || '') + '\n\n'
        + '权属证据：\n（请附你的首次记录编号/原始文稿/时间戳等，说明你享有权利）\n\n'
        + '被抄袭的具体表达：\n（请逐字指出被举报内容中哪些文字或内容复制自你的原创，仅"想法相似"不予受理）\n\n'
        + '诉求说明：';
      const full = '收件人：' + REPORT_EMAIL + '\n主题：' + subject + '\n' + body;
      if(full !== this.data.full) this.setData({ full });
    }
  },

  methods: {
    onClose(){ this.triggerEvent('close'); },
    onMask(){ this.triggerEvent('close'); },
    onCopy(){
      if(wx.setClipboardData){
        wx.setClipboardData({
          data: this.data.full,
          success: () => wx.showToast({ title: '已复制举报模板', icon: 'none' })
        });
      } else {
        this.triggerEvent('copy', { text: this.data.full });
      }
    }
  }
});
