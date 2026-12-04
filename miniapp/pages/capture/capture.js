/* 灵感秒录：语音/文字 → 模板整理 → 语义解析 → 查重 → 首次记录存证
 * 发布前可反复编辑；发布后不可修改/删除，更正与延续通过"分支"追加新记录。 */
const { getSession, listIdeas, createIdea } = require('../../utils/store');
const analysis = require('../../utils/analysis');

const DEMO_TEXT = '验证稀疏表示是不是能量最小化在复杂网络中的统一表现。因为蚁群的自组织路由和神经网络的权重剪枝都呈现出稀疏但高效的结构。看看能不能用同一个能量函数框架，把生物蚁群和人工智能体的稀疏决策统一解释。';

const RELATION_OPTIONS = [
  { value:'revision', label:'更正分支', desc:'原文有误，发布修正版' },
  { value:'continuation', label:'延续分支', desc:'基于原想法继续推进' },
  { value:'fork', label:'平行分支', desc:'换一个方向并行探索' }
];

function nowUTC(){
  const d = new Date();
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+':'+pad(d.getUTCSeconds());
}

Page({
  data: {
    authState: 'checking',
    rawText: '',
    discOptions: ['数学','物理','化学','生物','医学','计算机/AI','材料','社会科学'],
    selectedDisc: [],
    recording: false, voicePath: '', voiceName: '',
    step: 0,
    // 秒录处理流程：进来即可见，解析时逐步高亮（网页版同款）
    pipeline: [
      { num:1, title:'语义解析', desc:'抽取核心概念与关键词' },
      { num:2, title:'学科依赖追溯', desc:'数学 / 物理 / 化学 / 生物 / 医学 …' },
      { num:3, title:'底层逻辑还原', desc:'能量最小化、熵、自组织、网络拓扑…' },
      { num:4, title:'查重与时间戳存证', desc:'找相似想法，生成内容存在时间的记录' }
    ],
    pipeState: ['idle','idle','idle','idle'],
    tpl: { core:'', background:'', verify:'' },
    title: '',
    analysis: { concepts:[], disciplines:[], dependencies:[], logic:[], summary:'' },
    related: [],
    proofHash: '', proofTime: '',
    publishing: false,
    // 分支延续上下文
    isBranch: false, parent: null,
    relation: 'continuation', relationOptions: RELATION_OPTIONS,
    branchName: '', branchNote: ''
  },

  async onShow(){
    const session = await getSession();
    getApp().setSession(session);
    if(!session){ this.setData({ authState: 'signed-out' }); return; }
    this.setData({ authState: 'signed-in', proofTime: nowUTC() });
    this.applyBranchContext();
  },

  onSignedIn(){ getApp().resetSession(); this.onShow(); },

  // 从详情页跳 tabBar 页无法带 query，上下文放在全局；登录后只消费一次
  applyBranchContext(){
    const ctx = getApp().consumeBranchContext();
    if(!ctx || !ctx.id) return;
    this.setData({
      isBranch: true, parent: ctx,
      rawText: ctx.content || '', selectedDisc: ctx.manualDisc || [],
      relation: 'continuation', branchName: '', branchNote: '',
      step: 0, title: '', tpl: { core:'', background:'', verify:'' },
      pipeState: ['idle','idle','idle','idle'],
      analysis: { concepts:[], disciplines:[], dependencies:[], logic:[], summary:'' },
      related: [], proofHash: '', voicePath: '', voiceName: ''
    });
  },

  setRelation(e){ this.setData({ relation: e.currentTarget.dataset.r }); },
  onBranchName(e){ this.setData({ branchName: e.detail.value }); },
  onBranchNote(e){ this.setData({ branchNote: e.detail.value }); },
  cancelBranch(){
    this.setData({ isBranch:false, parent:null, relation:'continuation', branchName:'', branchNote:'' });
    wx.showToast({ title:'已切换为全新灵感', icon:'none' });
  },

  onInput(e){ this.setData({ rawText: e.detail.value }); },

  toggleChip(e){
    const d = e.currentTarget.dataset.d;
    const list = this.data.selectedDisc.slice();
    const idx = list.indexOf(d);
    if(idx>=0) list.splice(idx,1); else list.push(d);
    this.setData({ selectedDisc: list });
  },

  fillDemo(){ this.setData({ rawText: DEMO_TEXT, selectedDisc: ['数学','生物'] }); },

  toggleVoice(){
    if(this.data.recording){ this.stopVoice(); return; }
    const self = this;
    this.recorderManager = wx.getRecorderManager ? wx.getRecorderManager() : null;
    if(!this.recorderManager){
      wx.showToast({ title:'当前环境不支持录音，请用文字输入', icon:'none' });
      return;
    }
    this.recorderManager.onStop((res)=>{
      self.setData({ recording: false, voicePath: res.tempFilePath || '', voiceName: '录音素材' });
      wx.showToast({ title:'录音完成，请把内容转成文字填入', icon:'none' });
    });
    this.recorderManager.start({ duration: 60000, format: 'mp3' });
    this.setData({ recording: true });
  },

  stopVoice(){
    if(this.recorderManager){ this.recorderManager.stop(); }
    this.setData({ recording: false });
  },

  buildTemplate(){
    const raw = (this.data.rawText||'').trim();
    if(raw.length < 4){ wx.showToast({ title:'请至少写一句话', icon:'none' }); return; }
    const tpl = analysis.buildTemplate(raw);
    const base = tpl.core.length > 24 ? tpl.core.slice(0,24)+'…' : tpl.core;
    const title = this.data.isBranch
      ? ((this.data.branchName ? this.data.branchName+' · ' : '分支 · ')+base)
      : base;
    this.setData({ tpl, title, step: 1 });
  },

  onTplCore(e){ this.setData({ 'tpl.core': e.detail.value }); },
  onTplBg(e){ this.setData({ 'tpl.background': e.detail.value }); },
  onTplVerify(e){ this.setData({ 'tpl.verify': e.detail.value }); },

  backToEdit(){ this.setData({ step: 0 }); },
  backToTemplate(){ this.setData({ step: 1 }); },

  // 四步流程逐步点亮：当前步 on，已完成 done，全部完成统一 done（网页版同款）
  runPipeline(){
    const states = ['idle','idle','idle','idle'];
    this.setData({ pipeState: states });
    [0,1,2,3].forEach((s,k)=>{
      setTimeout(()=>{
        const next = states.slice();
        for(let i=0;i<4;i++){
          if(i < s) next[i] = 'done';
          else if(i === s) next[i] = 'on';
        }
        if(s === 3){ for(let i=0;i<4;i++) next[i] = 'done'; }
        this.setData({ pipeState: next });
      }, 300*(k+1));
    });
  },

  async startAnalysis(){
    this.runPipeline();
    wx.showLoading({ title:'解析中…' });
    const fullText = this.data.tpl.core + '。' + this.data.tpl.background + '。' + this.data.tpl.verify;
    const ana = analysis.analyzeText(fullText, this.data.selectedDisc);
    // 查重：拉取全部灵感（公开读）
    const res = await listIdeas(getApp().globalData.uid);
    const all = res.error ? [] : (res.data||[]);
    const draft = {
      id: -1,
      title: this.data.title,
      content: fullText,
      analysis: ana
    };
    const relatedRaw = analysis.findRelated(all, draft, 6);
    const related = relatedRaw.map(r=>({
      id: r.o.id,
      o: r.o,
      pct: Math.round(r.score*100),
      type: r.type,
      sharedText: (r.shared||[]).join('、')
    }));
    const proofHash = analysis.makeHash({ title: draft.title, content: fullText, createdAt: new Date().toISOString(), ownerName: getApp().globalData.userName });
    wx.hideLoading();
    this.setData({ analysis: ana, related, proofHash, proofTime: nowUTC(), step: 2 });
  },

  confirmPublishModal(){
    const tip = this.data.isBranch
      ? '发布后将生成一条独立存证，与原记录建立血缘关联，原记录保持不变。发布后不可修改或删除，后续更正请继续创建分支。确认发布？'
      : '发布后生成首次记录存证，内容不可修改、不可删除；如有更正可基于本条创建分支。发布前你仍可返回编辑。确认发布？';
    return new Promise(resolve=>{
      wx.showModal({
        title: '确认发布', content: tip, confirmText: '确认发布', cancelText: '再想想',
        success(res){ resolve(!!res.confirm); },
        fail(){ resolve(false); }
      });
    });
  },

  async publishIdea(){
    if(this.data.publishing) return;
    if(!await this.confirmPublishModal()) return;
    this.setData({ publishing: true });
    const fullText = this.data.tpl.core + '。' + this.data.tpl.background + '。' + this.data.tpl.verify;
    const payload = {
      title: this.data.title,
      content: fullText,
      template: this.data.tpl,
      manualDisc: this.data.selectedDisc,
      analysis: this.data.analysis,
      hash: this.data.proofHash,
      clientTime: new Date().toISOString(),
      ownerName: getApp().globalData.userName || null,
      parentId: this.data.isBranch ? this.data.parent.id : null,
      relation: this.data.isBranch ? this.data.relation : 'root',
      branchName: this.data.isBranch ? this.data.branchName : null,
      branchNote: this.data.isBranch ? this.data.branchNote : null
    };
    const res = await createIdea(payload);
    this.setData({ publishing: false });
    if(res.error){ wx.showToast({ title:'发布失败：'+(res.error.message||'请重试'), icon:'none' }); return; }
    wx.showToast({ title:'已发布并获得存证 ✦', icon:'success' });
    // 重置（分支上下文一次性消费）
    this.setData({
      rawText:'', selectedDisc:[], voicePath:'', voiceName:'',
      tpl:{core:'',background:'',verify:''}, step:0, related:[],
      pipeState:['idle','idle','idle','idle'],
      isBranch:false, parent:null, relation:'continuation', branchName:'', branchNote:''
    });
    setTimeout(()=>{ wx.switchTab({ url:'/pages/mine/mine' }); }, 900);
  }
});
