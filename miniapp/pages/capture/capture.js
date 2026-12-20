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

const PROJECT_TAG_OPTIONS = ['毕业设计', '课程探索', '竞赛项目', '日常闪念'];

const DISC_OPTIONS = ['数学','物理','化学','生物','医学','计算机/AI','材料','社会科学',
  '电子/自动化','机械/制造','设计/艺术','经管/金融'];

function nowUTC(){
  const d = new Date();
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+':'+pad(d.getUTCSeconds());
}

Page({
  data: {
    authState: 'checking',
    rawText: '',
    discOptions: DISC_OPTIONS,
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
    branchName: '', branchNote: '',
    // 可见性 / 课题 / 启发来源
    visibility: 'public',
    skeletonDiscoverable: true,
    projectTag: '',
    projectTagOptions: PROJECT_TAG_OPTIONS,
    inspiredBy: null
  },

  async onShow(){
    const session = await getSession();
    getApp().setSession(session);
    if(!session){ this.setData({ authState: 'signed-out' }); return; }
    this.setData({ authState: 'signed-in', proofTime: nowUTC() });
    this.applyBranchContext();
    this.applyInspireContext();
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
      // 分支继承：上游为私有则默认私有，用户仍可手动切换为公开
      visibility: ctx.visibility === 'private' ? 'private' : 'public',
      skeletonDiscoverable: true, projectTag: ctx.projectTag || '',
      step: 0, title: '', tpl: { core:'', background:'', verify:'' },
      pipeState: ['idle','idle','idle','idle'],
      analysis: { concepts:[], disciplines:[], dependencies:[], logic:[], summary:'' },
      related: [], proofHash: '', voicePath: '', voiceName: ''
    });
  },

  // 图谱边界 / 桥梁 → 受启发创作上下文（一次性消费）
  applyInspireContext(){
    const ctx = getApp().consumeInspireContext();
    if(!ctx || !ctx.id) return;
    this.setData({ inspiredBy: { id: ctx.id, title: ctx.title || '图谱节点', isSkeleton: !!ctx.isSkeleton } });
  },

  // 可见性 / 骨架发现 / 课题标签
  setVisibility(e){
    const v = e.currentTarget.dataset.v;
    this.setData({ visibility: v === 'private' ? 'private' : 'public' });
  },
  toggleSkeleton(e){
    this.setData({ skeletonDiscoverable: !!e.detail.value });
  },
  setProjectTag(e){
    const tag = e.currentTarget.dataset.tag;
    this.setData({ projectTag: this.data.projectTag === tag ? '' : tag });
  },
  clearInspiredBy(){ this.setData({ inspiredBy: null }); },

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
    // 查重池 = 公开库 + 本人私有库（排除握手解锁的他人私有记录）
    const uid = getApp().globalData.uid;
    const res = await listIdeas(uid);
    const all = (res.error ? [] : (res.data||[]))
      .filter(i => i.visibility !== 'private' || i.ownerId === uid);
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
      sharedText: (r.shared||[]).join('、'),
      minePrivate: !!(r.o.visibility === 'private' && r.o._mine)
    }));
    const proofClientTime = new Date().toISOString();
    const proofHash = analysis.makeHash({ title: draft.title, content: fullText, createdAt: proofClientTime, ownerName: getApp().globalData.userName });
    wx.hideLoading();
    this._proofClientTime = proofClientTime;
    this.setData({ analysis: ana, related, proofHash, proofTime: nowUTC(), step: 2 });
  },

  confirmPublishModal(){
    let tip = this.data.isBranch
      ? '发布后将生成一条独立存证，与原记录建立血缘关联，原记录保持不变。发布后不可修改或删除，后续更正请继续创建分支。确认发布？'
      : '发布后生成首次记录存证，内容不可修改、不可删除；如有更正可基于本条创建分支。发布前你仍可返回编辑。确认发布？';
    if(this.data.isBranch && this.data.parent && this.data.parent.visibility === 'private' && this.data.visibility === 'public'){
      tip = '上游原记录仍保持私有，仅本次分支内容对外公开。' + tip;
    }
    if(this.data.visibility === 'private'){
      tip = '本条将作为【私有记录】保存，仅你本人可见。' + tip;
    }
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
      clientTime: this._proofClientTime || new Date().toISOString(),
      ownerName: getApp().globalData.userName || null,
      parentId: this.data.isBranch ? this.data.parent.id : null,
      relation: this.data.isBranch ? this.data.relation : 'root',
      branchName: this.data.isBranch ? this.data.branchName : null,
      branchNote: this.data.isBranch ? this.data.branchNote : null,
      visibility: this.data.visibility,
      skeletonDiscoverable: this.data.visibility === 'private' ? !!this.data.skeletonDiscoverable : false,
      projectTag: this.data.projectTag || '',
      inspiredById: this.data.inspiredBy ? this.data.inspiredBy.id : null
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
      isBranch:false, parent:null, relation:'continuation', branchName:'', branchNote:'',
      visibility:'public', skeletonDiscoverable:true, projectTag:'', inspiredBy:null
    });
    setTimeout(()=>{ wx.switchTab({ url:'/pages/mine/mine' }); }, 900);
  }
});
