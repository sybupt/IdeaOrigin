/* ============================================================
 * IdeaOrigin 平台接入层（WorkBuddy 云服务版）
 * 与微信小程序共用同一应用、同一张 ideas/resonances/account_links 表。
 * 未登录：保留本地演示模式；登录后：切换到云端真实数据。
 * ============================================================ */
(function(){
  const publicConfig = {
    endpoint: 'https://mp-api.app.workbuddy.host',
    oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
    publishableKey: 'wbpk_1IWSlsXQm8Zcsia5wE2mqg_dbpVpmPQZO4r4taorCDTOWaYySo0Snye'
  };
  let cloud = null;
  try {
    cloud = (window.WorkBuddyCloud && typeof WorkBuddyCloud.createWorkBuddyCloud === 'function')
      ? WorkBuddyCloud.createWorkBuddyCloud(publicConfig) : null;
  } catch(e){ cloud = null; }

  // me = { user, appUid, phoneBound, phoneMask, wechatBound, linkId }
  let me = null;
  let pendingOtp = null;
  let pendingWechatUid = '';
  let busy = false;

  const qs = s => document.querySelector(s);
  const setHTML = (id,h) => { const e = document.getElementById(id); if(e) e.innerHTML = h; };
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function tip(msg){ if(typeof window.toast==='function') window.toast(msg); else console.log('[IdeaOrigin]', msg); }
  function parseJson(text, fb){ if(!text) return fb; try { const v = JSON.parse(text); return v==null?fb:v; } catch(e){ return fb; } }
  function maskPhone(p){ p = String(p||''); return p.length===11 ? p.slice(0,3)+'****'+p.slice(7) : ''; }

  function isLoggedIn(){ return !!(me && me.user); }
  function currentUser(){ return me; }
  function getToken(){ return ''; }
  function setToken(){ /* 会话由 SDK 管理 */ }

  /* ---------- 统一账号解析 ---------- */
  async function findAccountLink(uid){
    if(!uid || !cloud) return null;
    const fields = 'id,owner_id,wechat_uid,phone_uid,canonical_uid,phone_mask';
    const queries = await Promise.all([
      cloud.database.from('account_links').select(fields).eq('wechat_uid',uid).maybeSingle(),
      cloud.database.from('account_links').select(fields).eq('phone_uid',uid).maybeSingle(),
      cloud.database.from('account_links').select(fields).eq('owner_id',uid).maybeSingle()
    ]);
    for(const q of queries){ if(q && q.data) return q.data; }
    return null;
  }
  async function resolveSession(raw){
    if(!raw || !raw.user || !cloud) return raw;
    const uid = raw.user.id;
    const link = await findAccountLink(uid);
    raw.appUid = link ? link.canonical_uid : uid;
    raw.phoneBound = !!(link && link.phone_uid);
    raw.phoneMask = link ? (link.phone_mask||'') : '';
    raw.wechatBound = !!(link && link.wechat_uid);
    raw.linkId = link ? link.id : null;
    return raw;
  }
  async function migrateLegacyOwnership(fromUid, toUid){
    if(!fromUid || !toUid || fromUid === toUid) return;
    try { await cloud.database.rpc('merge_legacy_owner', { p_from_uid: fromUid, p_to_uid: toUid }); }
    catch(e){ /* 迁移失败不影响登录 */ }
  }
  async function bindPhone(phone, phoneSession, wechatUid){
    const uid = phoneSession && phoneSession.user && phoneSession.user.id;
    if(!uid) return { data:null, error:{ message:'手机号验证未返回账号，请重试' } };
    const [p, w] = await Promise.all([
      findAccountLink(uid),
      wechatUid ? findAccountLink(wechatUid) : Promise.resolve(null)
    ]);
    if(wechatUid && p && p.wechat_uid && p.wechat_uid !== wechatUid)
      return { data:null, error:{ message:'该手机号已绑定其他微信账号' } };
    if(wechatUid && w && w.phone_uid && w.phone_uid !== uid)
      return { data:null, error:{ message:'该微信已绑定其他手机号' } };
    const base = p || w;
    const row = {
      phone_uid: uid,
      canonical_uid: base && base.canonical_uid ? base.canonical_uid : (wechatUid || uid),
      phone_mask: maskPhone(phone)
    };
    if(wechatUid) row.wechat_uid = wechatUid;
    const result = base && base.id
      ? await cloud.database.from('account_links').update(row).eq('id',base.id).select('id,canonical_uid,phone_mask')
      : await cloud.database.from('account_links').insert(row).select('id,canonical_uid,phone_mask');
    if(!result.error && wechatUid && result.data && result.data[0]){
      await migrateLegacyOwnership(wechatUid, result.data[0].canonical_uid || row.canonical_uid);
    }
    return result;
  }

  /* ---------- 云端数据 ---------- */
  async function allResonanceCounts(){
    if(!cloud) return {};
    const { data, error } = await cloud.database.from('resonances').select('idea_id');
    const map = {};
    if(!error && data) data.forEach(r => { map[r.idea_id] = (map[r.idea_id]||0)+1; });
    return map;
  }
  function cloudRowToIdea(row, counts){
    const at = row.client_time || row.created_at;
    return {
      id: String(row.id),
      authorId: row.owner_id,
      authorName: row.owner_name || '探索者',
      title: row.title || '',
      content: row.content || '',
      createdAt: at,
      receivedAt: row.created_at || at,
      manDisc: parseJson(row.manual_disc, []),
      analysis: {
        concepts: parseJson(row.concepts, []),
        disciplines: parseJson(row.disciplines, []),
        dependencies: parseJson(row.dependencies, []),
        logic: parseJson(row.logic, []),
        summary: row.summary || ''
      },
      hash: row.hash || '',
      resonance: (counts && counts[row.id]) || 0,
      demo: !!row.is_demo,
      related: [],
      parentId: row.parent_id ? String(row.parent_id) : null,
      relation: row.relation || 'root',
      branchName: row.branch_name || '',
      branchNote: row.branch_note || ''
    };
  }
  function ensureAuthor(row){
    const id = row.owner_id;
    if(!id) return;
    const exists = (typeof USERS !== 'undefined') && USERS.some(u => u.id === id);
    if(!exists && typeof USERS !== 'undefined'){
      const name = row.owner_name || '探索者';
      USERS.push({ id, name, avatar:(name||'探').slice(0,1), field:'探索者', org:'', color:'#0ea5e9' });
    }
  }
  async function loadCloudIdeas(){
    if(!cloud) return false;
    const fields = 'id,owner_id,owner_name,title,content,manual_disc,concepts,disciplines,dependencies,logic,summary,hash,client_time,created_at,parent_id,relation,branch_name,branch_note,is_demo';
    const res = await cloud.database.from('ideas').select(fields).order('created_at',{ascending:false}).limit(200);
    if(res.error) throw new Error(res.error.message || '读取云端数据失败');
    const counts = await allResonanceCounts();
    const rows = res.data || [];
    rows.forEach(ensureAuthor);
    db.ideas = rows.map(r => cloudRowToIdea(r, counts));
    if(me && me.appUid){ currentUserId = me.appUid; ensureAuthor({ owner_id: me.appUid, owner_name:(me.user && me.user.name)||'我' }); }
    return true;
  }
  async function cloudHash(text){
    if(!window.crypto || !crypto.subtle) return '';
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return 'sha256:' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
    } catch(e){ return ''; }
  }

  /* ---------- 登录 / 注册 ---------- */
  function loginHTML(bindMode){
    const tipText = bindMode
      ? '<div class="callout info" style="font-size:12px;margin-bottom:12px">微信已识别，请用手机号验证码完成绑定，即可在电脑与小程序查看同一份记录。</div>'
      : '<div class="callout info" style="font-size:12px;margin-bottom:12px">支持微信一键登录，或用手机号验证码登录。首次微信登录需完成手机号验证，用于两端同步。</div>';
    const tabs = bindMode ? '' : `<div class="auth-tabs">
      <button class="chip-btn" data-auth="wechat" onclick="Platform.switchAuth('wechat')">微信登录</button>
      <button class="chip-btn on" data-auth="phone" onclick="Platform.switchAuth('phone')">手机号验证码</button>
    </div>`;
    return tipText + tabs + '<div id="authForm"></div>';
  }
  function switchAuth(kind){
    if(!cloud){ setHTML('authForm','<div class="callout warn">云服务未就绪，请通过 WorkBuddy 应用预览打开本页。</div>'); return; }
    document.querySelectorAll('.auth-tabs .chip-btn').forEach(b => b.classList.toggle('on', b.dataset.auth===kind));
    if(kind === 'wechat'){
      setHTML('authForm', `
        <p class="muted" style="font-size:12px;line-height:1.7;margin:0 0 12px">将跳转到微信确认页，完成后返回本页。首次微信登录需继续验证手机号。</p>
        <button class="btn primary" style="width:100%" onclick="Platform.wechatLogin()">微信一键登录</button>`);
      return;
    }
    setHTML('authForm', `
      <div class="field"><label>手机号</label>
        <input class="input" id="authPhone" type="tel" maxlength="11" placeholder="11 位手机号" autocomplete="off"></div>
      <div class="field"><label>验证码</label>
        <div style="display:flex;gap:8px"><input class="input" id="authCode" placeholder="6 位验证码" maxlength="6" style="flex:1">
        <button class="btn" id="sendCodeBtn" onclick="Platform.sendCode()">获取验证码</button></div></div>
      <div id="authDevTip" class="tiny muted" style="margin:-4px 0 10px"></div>
      <button class="btn primary" style="width:100%" onclick="Platform.verify()">登录 / 注册并同步</button>`);
  }
  async function wechatLogin(){
    if(!cloud || busy) return;
    busy = true;
    try {
      const back = new URL(location.href);
      for(const k of ['code','state','provider']) back.searchParams.delete(k);
      const r = await cloud.auth.signInWithOAuth({ provider:'wechat', redirectTo: back.toString() });
      if(r.error || !r.data || !r.data.url){ tip((r.error && r.error.message) || '微信登录发起失败'); return; }
      location.assign(r.data.url);
    } catch(e){ tip('微信登录发起失败：'+(e.message||'')); }
    finally { busy = false; }
  }
  async function sendCode(){
    if(!cloud) return;
    const phone = String((document.getElementById('authPhone')||{}).value||'').trim();
    if(!/^1\d{10}$/.test(phone)){ tip('请输入正确的 11 位手机号'); return; }
    const btn = document.getElementById('sendCodeBtn');
    btn.disabled = true; btn.textContent = '发送中…';
    try {
      const sent = await cloud.auth.sendOtp({ phone });
      if(sent.error){ tip(sent.error.message || '验证码发送失败'); return; }
      pendingOtp = { phone, verificationId: sent.data.verificationId, isExistingUser: sent.data.isExistingUser };
      setHTML('authDevTip','验证码已发送至 '+maskPhone(phone)+'，5 分钟内有效。');
      tip('验证码已发送');
    } catch(e){ tip('验证码发送失败：'+(e.message||'')); }
    finally { btn.disabled = false; btn.textContent = '获取验证码'; }
  }
  async function verify(){
    if(!cloud || busy) return;
    const phone = String((document.getElementById('authPhone')||{}).value||'').trim();
    const code = String((document.getElementById('authCode')||{}).value||'').trim();
    if(!pendingOtp || !pendingOtp.verificationId){ tip('请先获取验证码'); return; }
    if(pendingOtp.phone !== phone){ tip('手机号已修改，请重新获取验证码'); return; }
    if(!code){ tip('请输入验证码'); return; }
    busy = true;
    try {
      const verified = await cloud.auth.verifyOtp({
        phone, verificationId:pendingOtp.verificationId,
        isExistingUser:!!pendingOtp.isExistingUser, token:code
      });
      if(verified.error || !verified.data || !verified.data.user){
        tip((verified.error && verified.error.message) || '验证码不正确或已过期'); return;
      }
      const wechatUid = pendingWechatUid || '';
      const bound = await bindPhone(phone, verified.data, wechatUid);
      if(bound && bound.error){ tip(bound.error.message || '账号绑定失败'); return; }
      pendingOtp = null; pendingWechatUid = '';
      me = await resolveSession(verified.data);
      await afterLogin();
    } catch(e){ tip('验证失败：'+(e.message||'')); }
    finally { busy = false; }
  }

  function syncUser(){
    if(!me) return;
    const name = (me.user && me.user.name) || '探索者';
    const id = me.appUid;
    if(typeof USERS !== 'undefined' && !USERS.some(u => u.id === id)){
      USERS.push({ id, name, avatar:name.slice(0,1), field:'探索者', org:'', color:'#4f46e5' });
    }
    currentUserId = id;
    const topName = document.getElementById('topName'); if(topName) topName.textContent = name;
    const topRole = document.getElementById('topRole'); if(topRole) topRole.textContent = me.phoneMask ? ('已验证 '+me.phoneMask) : '探索者';
    const av = document.getElementById('topAvatar'); if(av) av.textContent = name.slice(0,1);
    const btn = document.getElementById('authBtn'); if(btn) btn.style.display = 'none';
    const banner = document.getElementById('demoBanner');
    if(banner){
      banner.textContent = '✅ 已连接 IdeaOrigin 云服务 · 与小程序同步同一份记录';
      banner.style.background = '#ecfdf5'; banner.style.borderColor = '#a7f3d0'; banner.style.color = '#065f46';
    }
  }
  async function afterLogin(){
    syncUser();
    try { await loadCloudIdeas(); } catch(e){ tip('云端数据读取失败：'+(e.message||'')); }
    if(typeof renderAll === 'function') renderAll();
    closeModal();
    tip('登录成功，已接入云同步 ✦');
  }

  function openAccount(){
    if(!isLoggedIn()){
      const bindMode = !!pendingWechatUid;
      openModal(bindMode ? '完成手机号绑定 · IdeaOrigin' : '登录 / 注册 · IdeaOrigin',
        loginHTML(bindMode),
        '<button class="btn" onclick="closeModal()">继续体验演示</button>');
      switchAuth('phone');
      return;
    }
    openModal('账号 · '+esc((me.user && me.user.name)||'探索者'),`
      <div class="card card-pad" style="margin-bottom:12px">
        <div style="font-size:15px;font-weight:700">${esc((me.user && me.user.name)||'探索者')}</div>
        <div class="tiny muted" style="margin-top:5px">手机号：${esc(me.phoneMask||'未绑定')} · 微信：${me.wechatBound?'已关联':'未关联'}</div>
        <div class="tiny muted" style="margin-top:3px">统一账号：${esc(me.appUid||'')}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn primary" onclick="closeModal();switchView('profile')">👤 我的灵感空间</button>
        <button class="btn" onclick="Platform.logout()">退出登录</button>
      </div>`, '<button class="btn" onclick="closeModal()">关闭</button>');
  }
  async function logout(){
    if(cloud){ try { await cloud.auth.signOut(); } catch(e){} }
    me = null; pendingOtp = null; pendingWechatUid = '';
    location.reload();
  }

  /* ---------- 发布与共鸣 ---------- */
  async function publish(d, manDisc){
    if(!cloud || !me){ tip('请先登录'); return; }
    busy = true;
    try {
      const hash = await cloudHash((d.title||'')+'\n'+(d.content||''));
      const row = {
        owner_name: (me.user && me.user.name) || '探索者',
        title: d.title || '', content: d.content || '',
        template: '[]', manual_disc: JSON.stringify(manDisc || []),
        concepts: JSON.stringify((d.analysis && d.analysis.concepts) || []),
        disciplines: JSON.stringify((d.analysis && d.analysis.disciplines) || []),
        dependencies: JSON.stringify((d.analysis && d.analysis.dependencies) || []),
        logic: JSON.stringify((d.analysis && d.analysis.logic) || []),
        summary: (d.analysis && d.analysis.summary) || '',
        hash, client_time: d.createdAt || new Date().toISOString(), relation: 'root'
      };
      const res = await cloud.database.from('ideas').insert(row).select('id');
      if(res.error){ tip(res.error.message || '发布失败'); return; }
      const newId = res.data && res.data[0] && res.data[0].id;
      await loadCloudIdeas();
      if(typeof renderAll === 'function') renderAll();
      tip('灵感已发布，云端时间戳存证完成 ✦');
      setTimeout(() => { try { switchView('profile'); showIdeaDetail(String(newId)); } catch(e){} }, 600);
    } catch(e){ tip('发布失败：'+(e.message||'')); }
    finally { busy = false; }
  }
  async function resonate(id){
    if(!cloud || !me){ tip('请先登录'); return; }
    try {
      const uid = me.appUid;
      const { data: rows, error } = await cloud.database.from('resonances').select('id')
        .eq('idea_id', id).eq('owner_id', uid);
      if(error) throw new Error(error.message || '查询失败');
      if(rows && rows.length){ tip('你已经表达过共鸣'); return; }
      const r = await cloud.database.from('resonances').insert({ idea_id: id }).select('id');
      if(r.error) throw new Error(r.error.message || '共鸣失败');
      await loadCloudIdeas();
      if(typeof renderAll === 'function') renderAll();
      tip('已表达共鸣 ♥');
    } catch(e){ tip(e.message || '共鸣失败'); }
  }

  /* ---------- 回调与启动恢复 ---------- */
  function cleanOAuthParams(){
    const url = new URL(location.href);
    if(!url.searchParams.has('code') && !url.searchParams.has('state') && !url.searchParams.has('error')) return;
    for(const k of ['code','state','provider']) url.searchParams.delete(k);
    if(url.searchParams.has('error')){ url.searchParams.delete('error'); url.searchParams.delete('error_description'); }
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  async function restore(){
    if(!cloud) return false;
    let raw = null;
    const url = new URL(location.href);
    if(url.searchParams.has('code') || url.searchParams.has('error')){
      const provider = url.searchParams.get('provider');
      if(url.searchParams.has('error')){
        tip('登录取消或失败：' + (url.searchParams.get('error_description') || url.searchParams.get('error')));
      } else if((!provider || provider==='wechat') && typeof cloud.auth.handleWechatWebCallback === 'function'){
        try {
          const cb = await cloud.auth.handleWechatWebCallback(location.search);
          if(cb && cb.error) tip(cb.error.message || '微信登录失败');
          raw = (cb && cb.data) ? cb.data : null;
        } catch(e){ tip('微信回调处理失败：'+(e.message||'')); }
      }
      cleanOAuthParams();
    }
    if(!raw){
      try { const s = await cloud.auth.getSession(); raw = (s && s.data) ? s.data : null; }
      catch(e){ raw = null; }
    }
    if(!raw || !raw.user){ me = null; return false; }
    me = await resolveSession(raw);
    if(!me.phoneBound){
      pendingWechatUid = me.user.id;
      openAccount();
      return false;
    }
    await afterLogin();
    return true;
  }

  window.Platform = {
    isLoggedIn, restore, openAccount, switchAuth, sendCode, verify, wechatLogin,
    publish, resonate, logout, currentUser,
    api: 'workbuddy-cloud', getToken, setToken
  };

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restore);
  else restore();
})();
