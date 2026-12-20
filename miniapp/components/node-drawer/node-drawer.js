/* 底部多态抽屉：己方节点 / 公开边界节点 / 骨架盲盒握手 / 结构洞桥梁采纳 */
function toNames(list){
  return (list || []).map(x => (typeof x === 'string' ? x : (x && x.name))).filter(Boolean);
}

Component({
  properties: {
    show: { type: Boolean, value: false },
    node: { type: Object, value: null },
    myIdeas: { type: Array, value: [] },
    handshakeStatus: { type: String, value: '' }
  },

  data: {
    mode: 'mine',
    isSkeleton: false,
    title: '',
    badgeText: '',
    badgeCls: 'gray',
    concepts: [],
    disciplines: [],
    logic: [],
    summary: '',
    reason: '',
    reqIdeaIndex: 0,
    reqIdeaLabels: [],
    message: ''
  },

  observers: {
    'show, node': function(show, node){
      if(show) this.build(node);
    },
    'myIdeas': function(list){
      const labels = (list || []).map((i, idx) => (idx + 1) + '. ' + String(i.title || '').slice(0, 20));
      this.setData({ reqIdeaLabels: labels });
    }
  },

  methods: {
    build(node){
      if(!node){ return; }
      const uid = node.uid || '';
      const isBridge = node.kind === 'bridge' || uid.indexOf('b:') === 0;
      const isSkeleton = !!node.isSkeleton;
      const isFrontier = !!node.isFrontier;
      let mode = 'mine';
      if(isBridge) mode = 'bridge';
      else if(isSkeleton) mode = 'skeleton';
      else if(isFrontier) mode = 'frontier';

      const analysis = node.analysis || {};
      const concepts = toNames(analysis.concepts);
      const disciplines = toNames(analysis.disciplines);
      const logic = analysis.logic || [];
      const summary = analysis.summary || node.summary || '';

      let title = node.title || node.label || '节点';
      let badgeText = '我的记录', badgeCls = 'indigo';
      if(mode === 'bridge'){
        badgeText = isSkeleton ? '结构洞桥梁 · 骨架盲盒' : '结构洞桥梁 · 推荐'; badgeCls = 'amber';
        title = isSkeleton ? '🔒 桥梁概念骨架信号' : (node.title || '结构洞桥梁');
      } else if(mode === 'skeleton'){
        badgeText = '🔒 骨架盲盒'; badgeCls = 'violet';
        title = '🔒 概念骨架信号';
      } else if(mode === 'frontier'){
        badgeText = '🌫️ 边界探索节点'; badgeCls = 'cyan';
      } else if(node.kind === 'adopted'){
        badgeText = '已采纳外部节点'; badgeCls = 'cyan';
      } else if(node.visibility === 'private'){
        badgeText = node.skeletonDiscoverable ? '🔒 私有 · 骨架可发现' : '🔒 私有';
        badgeCls = 'violet';
      }

      this.setData({
        mode: mode,
        isSkeleton: isSkeleton,
        title: title,
        badgeText: badgeText,
        badgeCls: badgeCls,
        concepts: concepts,
        disciplines: disciplines,
        logic: logic,
        summary: summary,
        reason: node.reason || '',
        message: '',
        reqIdeaIndex: 0
      });
    },

    noop(){},

    onClose(){ this.triggerEvent('close'); },

    onPickIdea(e){
      const idx = Number(e.detail.value) || 0;
      this.setData({ reqIdeaIndex: idx });
    },
    onMessage(e){
      this.setData({ message: e.detail.value });
    },

    submitHandshake(){
      const node = this.data.node;
      if(!node) return;
      const list = this.data.myIdeas || [];
      const chosen = list[this.data.reqIdeaIndex];
      if(!chosen){
        wx.showToast({ title: '请先发布一条自己的灵感作为交换', icon: 'none' });
        return;
      }
      this.triggerEvent('handshake', {
        node: node,
        requesterIdeaId: chosen.id,
        message: this.data.message || ''
      });
    },

    onAdopt(){ this.triggerEvent('adopt', { node: this.data.node }); },
    onAdoptBridge(){ this.triggerEvent('adoptbridge', { node: this.data.node }); },
    onCreateBranch(){ this.triggerEvent('createbranch', { node: this.data.node }); },
    onOpenDetail(){ this.triggerEvent('opendetail', { node: this.data.node }); }
  }
});
