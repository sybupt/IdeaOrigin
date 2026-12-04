/* IdeaOrigin 数据层：认证门禁 + ideas/resonances 读写，全部走唯一 cloud 客户端 */
const { cloud } = require('./cloud');
const { createTableAccess } = require('./workbuddy-data-access');

const IDEA_COLUMNS = ['id','owner_id','owner_name','title','content','template','manual_disc',
  'concepts','disciplines','dependencies','logic','summary','hash','client_time','created_at',
  'parent_id','relation','branch_name','branch_note','is_demo'];

function parseJson(text, fallback){
  if(!text) return fallback;
  try { return JSON.parse(text); } catch(e){ return fallback; }
}

function ideaFromRow(row){
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_name || '匿名探索者',
    title: row.title,
    content: row.content,
    template: parseJson(row.template, null),
    manualDisc: parseJson(row.manual_disc, []),
    analysis: {
      concepts: parseJson(row.concepts, []),
      disciplines: parseJson(row.disciplines, []),
      dependencies: parseJson(row.dependencies, []),
      logic: parseJson(row.logic, []),
      summary: row.summary || ''
    },
    hash: row.hash || '',
    clientTime: row.client_time || row.created_at,
    createdAt: row.created_at,
    parentId: row.parent_id ? Number(row.parent_id) : null,
    relation: row.relation || 'root',
    branchName: row.branch_name || '',
    branchNote: row.branch_note || '',
    isDemo: !!row.is_demo,
    _mine: null
  };
}

function ideaToRow(payload){
  return {
    title: payload.title,
    content: payload.content,
    template: JSON.stringify(payload.template || null),
    manual_disc: JSON.stringify(payload.manualDisc || []),
    concepts: JSON.stringify((payload.analysis && payload.analysis.concepts) || []),
    disciplines: JSON.stringify((payload.analysis && payload.analysis.disciplines) || []),
    dependencies: JSON.stringify((payload.analysis && payload.analysis.dependencies) || []),
    logic: JSON.stringify((payload.analysis && payload.analysis.logic) || []),
    summary: (payload.analysis && payload.analysis.summary) || '',
    hash: payload.hash || '',
    client_time: payload.clientTime || null,
    owner_name: payload.ownerName || null,
    parent_id: payload.parentId || null,
    relation: payload.relation || 'root',
    branch_name: payload.branchName || null,
    branch_note: payload.branchNote || null
  };
}

const ideas = createTableAccess(cloud, {
  table: 'ideas',
  columns: IDEA_COLUMNS,
  fromRow: ideaFromRow,
  toRow: ideaToRow,
  orderBy: { column: 'created_at', ascending: false }
});

const resonanceColumns = ['id','owner_id','idea_id','created_at'];
const resonances = createTableAccess(cloud, {
  table: 'resonances',
  columns: resonanceColumns,
  toRow: p => ({ idea_id: p.ideaId }),
  orderBy: { column: 'created_at', ascending: false }
});

const favoriteColumns = ['id','owner_id','idea_id','created_at'];
const favorites = createTableAccess(cloud, {
  table: 'favorites',
  columns: favoriteColumns,
  toRow: p => ({ idea_id: p.ideaId }),
  orderBy: { column: 'created_at', ascending: false }
});

const accountLinkColumns = ['id','owner_id','wechat_uid','phone_uid','canonical_uid','phone_mask','created_at'];
function maskPhone(phone){
  const s = String(phone || '');
  return s.length === 11 ? s.slice(0,3) + '****' + s.slice(7) : '';
}
function asRows(data){ return Array.isArray(data) ? data : []; }

async function findAccountLink(uid){
  if(!uid) return null;
  const fields = accountLinkColumns.join(',');
  const queries = await Promise.all([
    cloud.database.from('account_links').select(fields).eq('wechat_uid', uid).maybeSingle(),
    cloud.database.from('account_links').select(fields).eq('phone_uid', uid).maybeSingle(),
    cloud.database.from('account_links').select(fields).eq('owner_id', uid).maybeSingle()
  ]);
  for(const q of queries){ if(q && q.data) return q.data; }
  return null;
}

// 把任意登录身份映射到统一账号 ID，并附加手机号绑定状态
async function resolveSession(raw){
  if(!raw) return null;
  const uid = raw.user && raw.user.id;
  if(!uid) return raw;
  const link = await findAccountLink(uid);
  raw.appUid = link ? link.canonical_uid : uid;
  raw.phoneBound = !!(link && link.phone_uid);
  raw.phoneMask = link ? (link.phone_mask || '') : '';
  raw.wechatBound = !!(link && link.wechat_uid);
  raw.linkId = link ? link.id : null;
  return raw;
}

async function sendPhoneCode(phone){
  if(!/^1\d{10}$/.test(String(phone || ''))) return { data:null, error:{ message:'请输入正确的 11 位手机号' } };
  return cloud.auth.sendOtp({ phone: String(phone) });
}

async function verifyPhoneCode(phone, verificationId, isExistingUser, code){
  const sentPhone = String(phone || '');
  const token = String(code || '').trim();
  if(!/^1\d{10}$/.test(sentPhone)) return { data:null, error:{ message:'请输入正确的 11 位手机号' } };
  if(!verificationId) return { data:null, error:{ message:'请先获取验证码' } };
  if(!token) return { data:null, error:{ message:'请输入验证码' } };
  return cloud.auth.verifyOtp({
    phone: sentPhone,
    verificationId,
    isExistingUser: !!isExistingUser,
    token
  });
}

// 完成手机号验证并写入绑定关系：首次登录账号作为统一主账号，避免迁移既有记录
// 绑定成功后把旧身份下的数据并入统一账号（仅迁移当前用户已绑定的身份，失败不影响登录）
async function migrateLegacyOwnership(fromUid, toUid){
  if(!fromUid || !toUid || fromUid === toUid) return;
  try {
    await cloud.database.rpc('merge_legacy_owner', { p_from_uid: fromUid, p_to_uid: toUid });
  } catch(e){ /* 迁移失败不影响登录，后续可重试 */ }
}

async function bindPhoneToWechat(phone, phoneSession, wechatUid){
  const phoneUid = phoneSession && phoneSession.user && phoneSession.user.id;
  if(!phoneUid) return { data:null, error:{ message:'手机号验证未返回账号，请重试' } };
  const [existingByPhone, existingByWechat] = await Promise.all([
    findAccountLink(phoneUid),
    wechatUid ? findAccountLink(wechatUid) : Promise.resolve(null)
  ]);
  if(wechatUid && existingByPhone && existingByPhone.wechat_uid && existingByPhone.wechat_uid !== wechatUid){
    return { data:null, error:{ message:'该手机号已绑定其他微信账号' } };
  }
  if(wechatUid && existingByWechat && existingByWechat.phone_uid && existingByWechat.phone_uid !== phoneUid){
    return { data:null, error:{ message:'该微信已绑定其他手机号，请先解绑' } };
  }
  const base = existingByPhone || existingByWechat;
  const canonicalUid = base && base.canonical_uid ? base.canonical_uid : (wechatUid || phoneUid);
  const row = {
    phone_uid: phoneUid,
    canonical_uid: canonicalUid,
    phone_mask: maskPhone(phone)
  };
  if(wechatUid) row.wechat_uid = wechatUid;
  let result;
  if(base && base.id){
    result = await cloud.database.from('account_links').update(row).eq('id', base.id).select(accountLinkColumns.join(','));
  }else{
    result = await cloud.database.from('account_links').insert(row).select(accountLinkColumns.join(','));
  }
  if(result.error) return { data:null, error: result.error };
  const link = asRows(result.data)[0] || null;
  // 微信登录并入手机号主账号时，把微信旧身份下的记录迁移到统一账号
  if(wechatUid && link && link.canonical_uid && wechatUid !== link.canonical_uid){
    await migrateLegacyOwnership(wechatUid, link.canonical_uid);
  }
  return { data: link, error:null };
}

async function bindWechatToPhone(wechatUid){
  if(!wechatUid) return { data:null, error:{ message:'微信登录信息缺失' } };
  const existing = await findAccountLink(wechatUid);
  if(!existing || !existing.id) return { data:null, error:{ message:'未找到手机号绑定关系，请先验证手机号' } };
  if(existing.wechat_uid === wechatUid) return { data: existing, error:null };
  if(existing.wechat_uid && existing.wechat_uid !== wechatUid){
    return { data:null, error:{ message:'该手机号已绑定其他微信账号' } };
  }
  const result = await cloud.database.from('account_links').update({ wechat_uid: wechatUid }).eq('id', existing.id).select(accountLinkColumns.join(','));
  if(result.error) return { data:null, error: result.error };
  const link = asRows(result.data)[0] || null;
  if(link && link.canonical_uid && wechatUid !== link.canonical_uid){
    await migrateLegacyOwnership(wechatUid, link.canonical_uid);
  }
  return { data: link, error:null };
}

// 认证门禁：返回带统一账号 ID 的 session，未登录返回 null
async function getSession(){
  const { data: session, error } = await cloud.auth.getSession();
  if(error || !session) return null;
  return resolveSession(session);
}

// 微信登录：wx.login -> signInWithWechat
function signInWithWechat(){
  return new Promise((resolve)=>{
    wx.login({
      success(result){
        if(!result.code){ resolve({ data:null, error:{ message:'微信登录失败：未获取到 code' } }); return; }
        let appid='';
        try { appid = wx.getAccountInfoSync().miniProgram.appId; } catch(e){}
        cloud.auth.signInWithWechat(result.code, appid)
          .then(res=>resolve(res && res.data ? resolveSession(res.data).then(data=>({ data, error:res.error })) : resolve(res)))
          .catch(e=>resolve({ data:null, error:{ message:'微信登录失败，请重试' } }));
      },
      fail(err){ resolve({ data:null, error:{ message: (err && err.errMsg) || '微信登录失败' } }); }
    });
  });
}

async function signOut(){ return cloud.auth.signOut(); }

// 加载广场：公开读所有灵感，标记本人
async function listIdeas(myUid){
  const res = await ideas.list();
  if(res.error) return res;
  const list = (res.data||[]).map(i=>{ i._mine = myUid ? i.ownerId===myUid : false; return i; });
  return { data:list, error:null };
}

async function createIdea(payload){ return ideas.create(payload); }
// 已发布灵感不提供修改/删除：数据库 RLS 仅开放 SELECT + INSERT，更正请创建分支记录。

// 共鸣：先查本人是否已共鸣，未共鸣则插入
async function resonate(ideaId, myUid){
  const { data: rows, error } = await cloud.database.from('resonances').select('id').eq('idea_id', ideaId).eq('owner_id', myUid);
  if(error) return { data:null, error };
  if(rows && rows.length) return { data:{ already:true }, error:null };
  return resonances.create({ ideaId: ideaId });
}
async function unresonate(ideaId, myUid){
  const { data: rows, error } = await cloud.database.from('resonances').select('id').eq('idea_id', ideaId).eq('owner_id', myUid);
  if(error) return { data:null, error };
  if(!rows || !rows.length) return { data:{ already:false }, error:null };
  return resonances.remove(rows[0].id);
}
async function myResonanceIds(myUid){
  if(!myUid) return [];
  const { data, error } = await cloud.database.from('resonances').select('idea_id').eq('owner_id', myUid);
  if(error || !data) return [];
  return data.map(r=>r.idea_id);
}
async function allResonanceCounts(){
  const { data, error } = await cloud.database.from('resonances').select('idea_id');
  const map={};
  if(!error && data) data.forEach(r=>{ map[r.idea_id]=(map[r.idea_id]||0)+1; });
  return map;
}

// 收藏：先查本人是否已收藏，未收藏则插入
async function favorite(ideaId, myUid){
  const { data: rows, error } = await cloud.database.from('favorites').select('id').eq('idea_id', ideaId).eq('owner_id', myUid);
  if(error) return { data:null, error };
  if(rows && rows.length) return { data:{ already:true }, error:null };
  return favorites.create({ ideaId: ideaId });
}
async function unfavorite(ideaId, myUid){
  const { data: rows, error } = await cloud.database.from('favorites').select('id').eq('idea_id', ideaId).eq('owner_id', myUid);
  if(error) return { data:null, error };
  if(!rows || !rows.length) return { data:{ already:false }, error:null };
  return favorites.remove(rows[0].id);
}
async function myFavoriteIds(myUid){
  if(!myUid) return [];
  const { data, error } = await cloud.database.from('favorites').select('idea_id').eq('owner_id', myUid);
  if(error || !data) return [];
  return data.map(r=>r.idea_id);
}
async function allFavoriteCounts(){
  const { data, error } = await cloud.database.from('favorites').select('idea_id');
  const map={};
  if(!error && data) data.forEach(r=>{ map[r.idea_id]=(map[r.idea_id]||0)+1; });
  return map;
}

module.exports = { cloud, ideas, resonances, favorites, getSession, signInWithWechat, signOut,
  sendPhoneCode, verifyPhoneCode, bindPhoneToWechat, bindWechatToPhone, resolveSession, findAccountLink,
  listIdeas, createIdea, resonate, unresonate, myResonanceIds, allResonanceCounts,
  favorite, unfavorite, myFavoriteIds, allFavoriteCounts, parseJson };
