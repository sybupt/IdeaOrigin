/* 管理员明细下钻：用户 / 探索者 / 已绑定账号，服务端 RPC 鉴权后返回脱敏列表 */
const { cloud } = require('../../utils/store');

const CONF = {
  users: {
    title: '用户明细',
    desc: '累计登录过的身份（含微信登录、手机号登录与系统初始账号）',
    note: '同一自然人分别用微信与手机号登录时，可能各占一条用户记录；完成绑定后可在「已绑定账号」中看到对应关系。'
  },
  explorers: {
    title: '探索者明细',
    desc: '发布过灵感的不同作者，按灵感条数排序',
    note: '包含演示数据作者（标为「演示数据」）；仅登录、绑定手机号但未发布灵感，不会出现在本列表。'
  },
  links: {
    title: '已绑定账号',
    desc: '微信身份与手机号身份的绑定关联记录',
    note: '每条记录对应一个跨端身份通道；手机号仅以掩码展示，明文不对外显示。'
  }
};

function short(s){
  if(!s) return '—';
  return s.length > 28 ? s.slice(0, 28) + '…' : s;
}

function fmt(iso){
  if(!iso) return '—';
  const d = new Date(iso);
  const pad = n => (n<10?'0':'')+n;
  return pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
}

function flatten(data){
  let v = data;
  for(let i=0;i<3;i++){
    if(typeof v === 'string'){
      try { v = JSON.parse(v); } catch(e){ return []; }
    }
    if(Array.isArray(v) && v.length === 1 && (Array.isArray(v[0]) || typeof v[0] === 'string')) v = v[0];
    else break;
  }
  if(!Array.isArray(v)) return [];
  return v.filter(x => x && typeof x === 'object');
}

Page({
  data: {
    kind: 'users',
    title: '',
    desc: '',
    note: '',
    loading: true,
    denied: false,
    items: []
  },

  onLoad(options){
    const kind = CONF[options.type] ? options.type : 'users';
    const c = CONF[kind];
    wx.setNavigationBarTitle({ title: c.title });
    this.setData({ kind, title: c.title, desc: c.desc, note: c.note });
    this.load();
  },

  onPullDownRefresh(){
    this.load().finally(()=>wx.stopPullDownRefresh());
  },

  onRefresh(){ this.load(); },

  async load(){
    this.setData({ loading:true, denied:false });
    let res;
    try { res = await cloud.database.rpc('get_admin_list', { p_kind: this.data.kind }); }
    catch(e){ res = { error: e }; }
    if(res && res.error){
      this.setData({ loading:false, denied:true, items:[] });
      return;
    }
    const rows = flatten(res && res.data);
    const kind = this.data.kind;
    const items = rows.map(r => {
      if(kind === 'users'){
        const kindText = r.kind === 'system' ? '系统初始' : (r.kind === 'wechat' ? '微信登录' : '手机号登录');
        const display = r.label === 'wechat' ? '微信登录身份' : (r.label === 'administrator' ? 'administrator（系统初始）' : (r.label || '未命名身份'));
        return {
          title: display,
          badge: kindText,
          badgeClass: r.kind === 'wechat' ? 'cyan' : (r.kind === 'system' ? 'gray' : 'indigo'),
          line1: 'UID：' + short(r.uid),
          line2: '首次 ' + fmt(r.created_at) + ' · 最近 ' + fmt(r.last_login),
          line3: r.bound ? ('已绑定账号 · ' + (r.phone_mask || '')) : '未绑定手机号'
        };
      }
      if(kind === 'explorers'){
        return {
          title: r.owner_name || '匿名探索者',
          badge: r.is_demo ? '演示数据' : '真实用户',
          badgeClass: r.is_demo ? 'gray' : 'green',
          line1: (r.idea_count || 0) + ' 条灵感 · owner_id：' + short(r.owner_id),
          line2: '最近发布：' + fmt(r.latest_at),
          line3: r.phone_mask ? ('关联绑定：' + r.phone_mask) : '未匹配到绑定账号'
        };
      }
      return {
        title: r.phone_mask || '未掩码账号',
        badge: r.bound_wechat ? '微信+手机号' : '仅手机号',
        badgeClass: r.bound_wechat ? 'green' : 'amber',
        line1: '统一身份：' + short(r.canonical_uid),
        line2: '微信 UID：' + short(r.wechat_uid),
        line3: '手机 UID：' + short(r.phone_uid) + ' · 绑定于 ' + fmt(r.created_at)
      };
    });
    this.setData({ loading:false, denied:false, items });
  }
});
