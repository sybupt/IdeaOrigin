/* IdeaOrigin 数据层：认证门禁 + ideas/resonances 读写，全部走唯一 cloud 客户端 */
const { cloud } = require('./cloud');
const { createTableAccess } = require('./workbuddy-data-access');

const IDEA_COLUMNS = ['id','owner_id','owner_name','title','content','template','manual_disc',
  'concepts','disciplines','dependencies','logic','summary','hash','client_time','created_at',
  'parent_id','relation','branch_name','branch_note','is_demo',
  'visibility','skeleton_discoverable','project_tag','inspired_by_id','published_public_at'];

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
    // 可见性 / 课题 / 启发来源（向后兼容：存量数据默认 public）
    visibility: row.visibility === 'private' ? 'private' : 'public',
    skeletonDiscoverable: !!row.skeleton_discoverable,
    projectTag: row.project_tag || '',
    inspiredById: row.inspired_by_id != null ? Number(row.inspired_by_id) : null,
    publishedPublicAt: row.published_public_at || null,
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
    branch_note: payload.branchNote || null,
    visibility: payload.visibility === 'private' ? 'private' : 'public',
    skeleton_discoverable: !!payload.skeletonDiscoverable,
    project_tag: payload.projectTag || '',
    inspired_by_id: payload.inspiredById || null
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

// ================= 可见性 / 边界候选 / 关联边 / 握手 =================

function frontierFromRow(row){
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_label || '迷雾探索者',
    visibility: row.visibility === 'private' ? 'private' : 'public',
    isUnlocked: !!row.is_unlocked,
    isSkeleton: row.visibility === 'private' && !row.is_unlocked,
    isFrontier: true,
    title: row.title || '🔒 概念骨架信号',
    content: row.summary || '',
    summary: row.summary || '',
    createdAt: row.created_at,
    clientTime: row.created_at,
    hash: '',
    parentId: null,
    relation: 'root',
    branchName: '',
    branchNote: '',
    projectTag: '',
    analysis: {
      concepts: parseJson(row.concepts, []),
      disciplines: parseJson(row.disciplines, []),
      dependencies: parseJson(row.dependencies, []),
      logic: parseJson(row.logic, []),
      summary: row.summary || ''
    },
    _mine: false
  };
}

// 广场：仅公开灵感（隐私隔离依赖服务端 RLS，前端再按 visibility 过滤）
async function listPublicIdeas(myUid){
  let res;
  try {
    res = await cloud.database.from('ideas').select(IDEA_COLUMNS.join(','))
      .eq('visibility', 'public')
      .order('created_at', { ascending: false });
  } catch(e){
    return { data: null, error: { message: '加载失败，请重试' } };
  }
  if(res && res.error) return { data: null, error: res.error };
  const list = asRows(res && res.data).map(ideaFromRow)
    .filter(i => i.visibility === 'public')
    .map(i => { i._mine = myUid ? i.ownerId === myUid : false; return i; });
  return { data: list, error: null };
}

// 我的灵感：本人公开 + 私有（统一账号）
async function listMyIdeas(myUid){
  if(!myUid) return { data: [], error: null };
  let res;
  try {
    res = await cloud.database.from('ideas').select(IDEA_COLUMNS.join(','))
      .eq('owner_id', myUid)
      .order('created_at', { ascending: false });
  } catch(e){
    return { data: null, error: { message: '加载失败，请重试' } };
  }
  if(res && res.error) return { data: null, error: res.error };
  const list = asRows(res && res.data).map(ideaFromRow).map(i => { i._mine = true; return i; });
  return { data: list, error: null };
}

// 脱敏边界候选（服务端 SECURITY DEFINER RPC）：未解锁的私有骨架不返回标题/摘要正文
async function getFrontierCandidates(limit){
  try {
    const res = await cloud.database.rpc('get_frontier_candidates', { p_limit: limit || 200 });
    if(res && res.error) return { data: null, error: res.error };
    const rows = Array.isArray(res && res.data) ? res.data : (res && res.data && res.data.data) || [];
    return { data: rows.map(frontierFromRow), error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '边界候选加载失败' } };
  }
}

// private → public 单向可见性升级（专用 RPC，不可逆）
async function upgradeIdeaToPublic(ideaId){
  try {
    const res = await cloud.database.rpc('upgrade_idea_to_public', { p_idea_id: ideaId });
    if(res && res.error) return { data: null, error: res.error };
    return { data: res ? res.data : null, error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '操作失败' } };
  }
}

// 切换私有笔记的「骨架可发现」开关（专用 RPC，与转公开严格分离，避免误公开私有笔记）
async function setSkeletonDiscoverable(ideaId, discoverable){
  try {
    const res = await cloud.database.rpc('set_idea_skeleton_discoverable', {
      p_idea_id: ideaId,
      p_discoverable: !!discoverable
    });
    if(res && res.error) return { data: null, error: res.error };
    return { data: res ? res.data : null, error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '操作失败' } };
  }
}

// ---------- graph_links 用户图谱持久关联边 ----------
const GRAPH_LINK_COLUMNS = ['id','owner_id','source_idea_id','target_idea_id','link_type','bridge_pair','reason','note','created_at'];
function graphLinkFromRow(row){
  let bridgePair = null;
  if(row.bridge_pair){
    bridgePair = Array.isArray(row.bridge_pair) ? row.bridge_pair : parseJson(row.bridge_pair, null);
  }
  return {
    id: row.id,
    ownerId: row.owner_id,
    sourceIdeaId: row.source_idea_id != null ? Number(row.source_idea_id) : null,
    targetIdeaId: row.target_idea_id != null ? Number(row.target_idea_id) : null,
    linkType: row.link_type || 'manual',
    bridgePair: bridgePair,
    reason: row.reason || '',
    note: row.note || '',
    createdAt: row.created_at
  };
}
async function listGraphLinks(myUid){
  if(!myUid) return { data: [], error: null };
  try {
    const res = await cloud.database.from('graph_links').select(GRAPH_LINK_COLUMNS.join(','))
      .eq('owner_id', myUid)
      .order('created_at', { ascending: true });
    if(res && res.error) return { data: null, error: res.error };
    return { data: asRows(res && res.data).map(graphLinkFromRow), error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '关联边加载失败' } };
  }
}
async function createGraphLink(payload){
  try {
    const row = {
      source_idea_id: payload.sourceIdeaId,
      target_idea_id: payload.targetIdeaId,
      link_type: payload.linkType || 'frontier_adopt',
      bridge_pair: payload.bridgePair || null,
      reason: payload.reason || '',
      note: payload.note || ''
    };
    const res = await cloud.database.from('graph_links').insert(row).select(GRAPH_LINK_COLUMNS.join(','));
    if(res && res.error) return { data: null, error: res.error };
    const rows = asRows(res && res.data);
    return { data: rows.length ? graphLinkFromRow(rows[0]) : null, error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '采纳失败' } };
  }
}
async function removeGraphLink(id){
  try {
    const res = await cloud.database.from('graph_links').delete().eq('id', id).select(GRAPH_LINK_COLUMNS.join(','));
    if(res && res.error) return { data: null, error: res.error };
    const rows = asRows(res && res.data);
    return { data: { removed: rows.length }, error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '操作失败' } };
  }
}

// ---------- handshake_requests 骨架盲盒双向握手解锁 ----------
const HANDSHAKE_COLUMNS = ['id','requester_uid','target_uid','target_idea_id','requester_idea_id','message','status','created_at','responded_at'];
function handshakeFromRow(row){
  return {
    id: row.id,
    requesterUid: row.requester_uid,
    targetUid: row.target_uid,
    targetIdeaId: row.target_idea_id != null ? Number(row.target_idea_id) : null,
    requesterIdeaId: row.requester_idea_id != null ? Number(row.requester_idea_id) : null,
    message: row.message || '',
    status: row.status || 'pending',
    createdAt: row.created_at,
    respondedAt: row.responded_at || null
  };
}
// RLS 仅放行 requester 或 target 自身可见的握手记录
async function listHandshakes(myUid){
  if(!myUid) return { data: [], error: null };
  try {
    const res = await cloud.database.from('handshake_requests').select(HANDSHAKE_COLUMNS.join(','))
      .order('created_at', { ascending: false });
    if(res && res.error) return { data: null, error: res.error };
    return { data: asRows(res && res.data).map(handshakeFromRow), error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '握手记录加载失败' } };
  }
}
async function requestHandshake(payload){
  const targetUid = payload.targetUid || '';
  // 骨架盲盒 owner_id 已被脱敏（anon:...），真实接收者由服务端按 target_idea_id 解析
  if(!targetUid || targetUid.indexOf('anon:') === 0){
    try {
      const res = await cloud.database.rpc('request_handshake', {
        p_target_idea_id: payload.targetIdeaId,
        p_requester_idea_id: payload.requesterIdeaId || null,
        p_message: payload.message || ''
      });
      if(res && res.error) return { data: null, error: res.error };
      return { data: res ? res.data : null, error: null };
    } catch(e){
      return { data: null, error: { message: (e && e.message) || '发起握手失败' } };
    }
  }
  try {
    const row = {
      target_uid: targetUid,
      target_idea_id: payload.targetIdeaId,
      requester_idea_id: payload.requesterIdeaId || null,
      message: payload.message || ''
    };
    const res = await cloud.database.from('handshake_requests').insert(row).select(HANDSHAKE_COLUMNS.join(','));
    if(res && res.error) return { data: null, error: res.error };
    const rows = asRows(res && res.data);
    return { data: rows.length ? handshakeFromRow(rows[0]) : null, error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '发起握手失败' } };
  }
}
async function respondHandshake(id, status){
  try {
    const res = await cloud.database.from('handshake_requests')
      .update({ status: status, responded_at: new Date().toISOString() })
      .eq('id', id)
      .select(HANDSHAKE_COLUMNS.join(','));
    if(res && res.error) return { data: null, error: res.error };
    const rows = asRows(res && res.data);
    if(!rows.length) return { data: null, error: { code:'NOT_FOUND_OR_FORBIDDEN', message:'操作失败或无权处理' } };
    return { data: handshakeFromRow(rows[0]), error: null };
  } catch(e){
    return { data: null, error: { message: (e && e.message) || '操作失败' } };
  }
}
// 撤销统一走 revoked 状态（禁止硬删除）
async function revokeHandshake(id){
  return respondHandshake(id, 'revoked');
}

module.exports = { cloud, ideas, resonances, favorites, getSession, signInWithWechat, signOut,
  sendPhoneCode, verifyPhoneCode, bindPhoneToWechat, bindWechatToPhone, resolveSession, findAccountLink,
  listIdeas, listPublicIdeas, listMyIdeas, getFrontierCandidates, upgradeIdeaToPublic, setSkeletonDiscoverable,
  createIdea, resonate, unresonate, myResonanceIds, allResonanceCounts,
  favorite, unfavorite, myFavoriteIds, allFavoriteCounts, parseJson,
  listGraphLinks, createGraphLink, removeGraphLink,
  listHandshakes, requestHandshake, respondHandshake, revokeHandshake };
