/* 底部演化时间轴回放与导出控制栏 */
Component({
  properties: {
    events: { type: Array, value: [] },
    cursor: { type: Number, value: 1 },
    playing: { type: Boolean, value: false },
    speed: { type: Number, value: 1 },
    tagOptions: { type: Array, value: [] },
    activeTag: { type: String, value: '' }
  },

  data: {
    total: 0,
    frame: null,
    hashShort: '—'
  },

  observers: {
    'events, cursor': function(events, cursor){
      const list = events || [];
      const total = list.length;
      const idx = Math.max(0, Math.min(total - 1, (cursor || 1) - 1));
      const cur = total ? list[idx] : null;
      const hashShort = cur && cur.hash ? String(cur.hash).replace('sha256:', '').slice(0, 16) : '—';
      this.setData({ total: total, frame: cur || null, hashShort: hashShort });
    }
  },

  methods: {
    onScrub(e){ this.triggerEvent('scrub', { cursor: Number(e.detail.value) }); },
    onScrubEnd(e){ this.triggerEvent('scrub', { cursor: Number(e.detail.value) }); },
    onTogglePlay(){ this.triggerEvent('toggleplay'); },
    onRestart(){ this.triggerEvent('restart'); },
    onToggleSpeed(){ this.triggerEvent('speedchange'); },
    onExport(){ this.triggerEvent('export'); },
    onTag(e){
      const tag = e.currentTarget.dataset.tag;
      this.triggerEvent('tagchange', { tag: tag });
    }
  }
});
