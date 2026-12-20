/* 查重 · 优先权 · 灵感血缘：全库相似度检索 + 首次记录时间轴 */
const { getSession, listIdeas } = require('../../utils/store');
const analysis = require('../../utils/analysis');

function timeText(iso){
  const d = new Date(iso);
  const pad = n => (n<10?'0':'')+n;
  return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
}
function scoreCls(pct){ return pct>=40 ? 'indigo' : (pct>=20 ? 'amber' : 'green'); }
function scoreColor(pct){ return pct>=40 ? '#e11d48' : (pct>=20 ? '#d97706' : '#059669'); }

Page({
  data: {
    authState: 'checking', loading: true,
    ideas: [], pickerLabels: [], pickerIndex: 0,
    rows: [], timeline: []
  },

  async onShow(){
    const session = await getSession();
    getApp().setSession(session);
    if(!session){ this.setData({ authState:'signed-out', loading:false }); return; }
    this.setData({ authState:'signed-in' });
    await this.loadData();
  },

  onSignedIn(){ getApp().resetSession(); this.onShow(); },

  async loadData(){
    this.setData({ loading:true });
    const uid = getApp().globalData.uid;
    const res = await listIdeas(uid);
    // 查重池 = 公开库 + 本人私有库（排除通过握手解锁看到的他人私有记录）
    const ideas = (res.error ? [] : (res.data||[]))
      .filter(i => i.visibility !== 'private' || i.ownerId === uid);
    if(!ideas.length){
      this.setData({ ideas:[], rows:[], timeline:[], loading:false });
      return;
    }
    const pickerLabels = ideas.map((i,idx)=>(idx+1)+'. '+(i.title.length>22?i.title.slice(0,22)+'…':i.title));
    // 时间轴：按首次记录时间升序
    const ordered = ideas.slice().sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
    const timeline = ordered.map((i,idx)=>({
      id:i.id,
      title:i.title.length>26?i.title.slice(0,26)+'…':i.title,
      ownerName:i.ownerName||'匿名探索者',
      timeText:timeText(i.createdAt),
      seq:idx+1,
      first:idx===0
    }));
    this.setData({ ideas, pickerLabels, pickerIndex:0, timeline, loading:false }, ()=>this.renderRows(0));
  },

  onPick(e){
    const idx = Number(e.detail.value);
    this.setData({ pickerIndex: idx }, ()=>this.renderRows(idx));
  },

  renderRows(idx){
    const ideas = this.data.ideas;
    const target = ideas[idx];
    if(!target){ this.setData({ rows:[] }); return; }
    const rows = ideas.filter(i=>i.id!==target.id)
      .map(i=>{
        const sim = analysis.similarity(target, i);
        const pct = Math.round(sim.score*100);
        const type = analysis.classifyDuplicate(sim, target, i);
        return {
          id:i.id,
          title:i.title,
          judgeDesc: type.name + ' · ' + type.desc,
          ownerName:i.ownerName||'匿名探索者',
          timeText:timeText(i.createdAt),
          hashShort:(i.hash||'').slice(0,14)||'—',
          pct,
          scoreCls:scoreCls(pct),
          scoreColor:scoreColor(pct),
          judgeText: pct>=40 ? '高度相似' : (pct>=20 ? '可能相关' : '新颖'),
          judgeCls: pct>=40 ? 'amber' : (pct>=20 ? 'indigo' : 'green')
        };
      })
      .sort((a,b)=>b.pct-a.pct);
    this.setData({ rows });
  },

  openDetail(e){
    const id = Number(e.currentTarget.dataset.id);
    wx.navigateTo({ url:'/pages/detail/detail?id='+id });
  }
});
