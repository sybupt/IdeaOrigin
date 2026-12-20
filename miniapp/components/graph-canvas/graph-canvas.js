/* 可缩放图谱画布组件：封装 Canvas 2D 引擎与触摸手势转发 */
const { createGraphEngine } = require('../../utils/graph-engine');

Component({
  properties: {
    layout: { type: Object, value: null },
    timelineActive: { type: Boolean, value: false },
    timelineCursor: { type: Number, value: 0 },
    focusUid: { type: String, value: '' }
  },

  data: { inited: false },

  observers: {
    'layout': function(layout){
      if(this.engine && layout && layout.nodes) this.applyLayout(layout);
    },
    'timelineActive, timelineCursor': function(active, cursor){
      if(!this.engine) return;
      if(active) this.engine.setTimelineCursor(cursor, true);
      else this.engine.disableTimeline();
    },
    'focusUid': function(uid){
      if(this.engine) this.engine.setFocus(uid || '');
    }
  },

  lifetimes: {
    attached(){
      this.engine = null;
      this.rect = null;
    },
    detached(){
      if(this.engine){ this.engine.destroy(); this.engine = null; }
    }
  },

  ready(){
    this.initCanvas();
  },

  methods: {
    initCanvas(){
      const query = this.createSelectorQuery();
      query.select('#ioGraph').fields({ node: true, size: true }).exec(res => {
        const info = res && res[0];
        if(!info || !info.node) return;
        const canvas = info.node;
        const ctx = canvas.getContext('2d');
        let dpr = 2;
        try {
          dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : (wx.getSystemInfoSync().pixelRatio || 2));
        } catch(e){ dpr = 2; }
        const w = info.width;
        const h = info.height;
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.scale(dpr, dpr);

        this.engine = createGraphEngine({
          canvas: canvas,
          ctx: ctx,
          width: w,
          height: h,
          callbacks: {
            onSelectNode: node => this.triggerEvent('select', { node: node }),
            onBackgroundTap: () => this.triggerEvent('backgroundtap'),
            onBackgroundDoubleTap: () => this.triggerEvent('backgroundtap')
          }
        });
        this.refreshRect();
        const layout = this.data.layout;
        if(layout && layout.nodes) this.engine.setLayout(layout);
        if(this.data.timelineActive) this.engine.setTimelineCursor(this.data.timelineCursor, true);
        if(this.data.focusUid) this.engine.setFocus(this.data.focusUid);
        this.engine.requestDraw();
        this.setData({ inited: true });
        this.triggerEvent('ready');
      });
    },

    refreshRect(){
      try {
        this.createSelectorQuery().select('#ioGraph').boundingClientRect(rect => {
          if(rect) this.rect = rect;
        }).exec();
      } catch(e){ /* 忽略 */ }
    },

    applyLayout(layout){
      this.engine.setLayout(layout);
      if(this.data.timelineActive) this.engine.setTimelineCursor(this.data.timelineCursor, true);
      else this.engine.disableTimeline();
      if(this.data.focusUid) this.engine.setFocus(this.data.focusUid);
      this.refreshRect();
    },

    getPoints(e){
      const touches = e && e.touches ? e.touches : [];
      const rect = this.rect || { left: 0, top: 0 };
      const out = [];
      for(let i = 0; i < touches.length; i++){
        const t = touches[i];
        // Canvas 2D 触点自带相对画布坐标 t.x / t.y，不受页面滚动导致 rect 过期的偏移影响
        if(t.x != null && t.y != null){
          out.push({ x: t.x, y: t.y });
        } else if(t.clientX != null && t.clientY != null){
          out.push({ x: t.clientX - rect.left, y: t.clientY - rect.top });
        }
      }
      return out;
    },

    onTouchStart(e){
      if(!this.engine) return;
      this.engine.onTouchStart(this.getPoints(e));
    },
    onTouchMove(e){
      if(!this.engine) return;
      this.engine.onTouchMove(this.getPoints(e));
    },
    onTouchEnd(e){
      if(!this.engine) return;
      this.engine.onTouchEnd(this.getPoints(e));
    },

    // 对外方法
    fit(){ if(this.engine){ this.engine.fitCamera(); this.engine.requestDraw(); } },
    redraw(){ if(this.engine) this.engine.requestDraw(); },
    pause(){ if(this.engine) this.engine.pause(); },
    resume(){ if(this.engine) this.engine.resume(); },
    getEngine(){ return this.engine; }
  }
});
