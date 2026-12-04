/* IdeaOrigin 真实平台服务 */
const express=require('express');
const path=require('path');
const crypto=require('crypto');
const QRCode=require('qrcode');
const config=require('./config');
const D=require('./db');
const A=require('./auth');
const N=require('./analysis');

const app=express();
app.disable('x-powered-by');
app.use(express.json({limit:'256kb'}));

/* ---------- 静态文件白名单（不暴露 server 目录与 .env） ---------- */
const ROOT=path.join(__dirname,'..');
const send=(file)=>(req,res)=>res.sendFile(path.join(ROOT,file));
app.get('/',send('index.html'));
app.get('/index.html',send('index.html'));
app.get('/design.html',send('design.html'));
app.get('/styles.css',send('styles.css'));
app.get('/app.js',send('app.js'));
app.get('/api.js',send('api.js'));
app.get('/scan.html',send('scan.html'));
app.get('/legal.js',send('legal.js'));
app.get('/admin.html',send('admin.html'));

/* ---------- 工具 ---------- */
const ok=(res,data)=>res.json({ok:true,...data});
const fail=(res,msg,code=400)=>res.status(code).json({ok:false,error:msg});
function authRequired(req,res,next){
  const h=req.headers.authorization||'';
  const token=h.startsWith('Bearer ')?h.slice(7):'';
  const user=D.sessionUser(token);
  if(!user)return fail(res,'登录已失效，请重新登录',401);
  req.user=user;req.token=token;next();
}
/* 后台管理员鉴权：独立口令 + 独立会话，与普通用户登录态完全隔离 */
function adminRequired(req,res,next){
  const h=req.headers.authorization||'';
  const token=h.startsWith('Bearer ')?h.slice(7):'';
  if(!D.validAdminSession(token))return fail(res,'管理员登录已失效，请重新登录',401);
  req.adminToken=token;next();
}
function safeEqual(a,b){
  const x=crypto.createHash('sha256').update(String(a)).digest();
  const y=crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x,y);
}
const rateMap=new Map();
function rateLimit(key,seconds){
  const last=rateMap.get(key)||0;
  if(Date.now()-last<seconds*1000)return false;
  rateMap.set(key,Date.now());return true;
}
function cleanIdea(row){
  const i=D.toPublicIdea(row);
  const author=D.getUserById(i.userId);
  return {...i,author:D.publicUser(author)};
}
function withRelated(list){
  return list.map(target=>{
    const related=N.findRelated(list,target,6).map(r=>({
      id:r.o.id,title:r.o.title,score:r.score,shared:r.shared,
      type:r.type.name,desc:r.type.desc,convergent:N.isConvergent(target,r.o)
    }));
    return {...target,related};
  });
}

/* ---------- 健康检查 ---------- */
app.get('/api/health',(req,res)=>ok(res,{time:D.nowISO(),version:'1.0.0'}));

/* ---------- 验证码认证 ---------- */
app.post('/api/auth/send-code',async(req,res)=>{
  const target=String(req.body.target||'').trim();
  const channel=req.body.channel==='sms'?'sms':'email';
  if(!target)return fail(res,'请填写手机号或邮箱');
  if(!rateLimit('code:'+target,60))return fail(res,'请求过于频繁，请 60 秒后再试',429);
  const code=A.genCode();
  try{
    const result=await A.sendCode(target,channel,code);
    D.saveCode(target,channel,code,config.codeTTL);
    ok(res,{sent:true,dev:result.dev,...(result.dev?{devCode:code}:{})});
  }catch(e){fail(res,e.message);}
});

app.post('/api/auth/verify-code',(req,res)=>{
  const target=String(req.body.target||'').trim();
  const code=String(req.body.code||'').trim();
  const v=D.verifyCode(target,code);
  if(!v.ok)return fail(res,v.reason);
  let user=D.getUserByTarget(target);
  if(!user){
    const isEmail=A.isEmail(target);
    user=D.createUser({
      email:isEmail?target:null, phone:isEmail?null:target,
      name:String(req.body.name||'').trim()||null,
      field:String(req.body.field||'').trim(), org:String(req.body.org||'').trim()
    });
  }else user=D.updateUser(user.id,{last_login:D.nowISO()});
  const token=D.createSession(user.id,config.sessionDays);
  ok(res,{token,user:D.publicUser(user)});
});

app.get('/api/auth/me',authRequired,(req,res)=>ok(res,{user:D.publicUser(req.user)}));
app.post('/api/auth/logout',authRequired,(req,res)=>{D.deleteSession(req.token);ok(res,{});});

/* ---------- 扫码登录（自研，无需第三方应用资质） ---------- */
app.post('/api/auth/qr/create',(req,res)=>{
  const token=D.createQRSession();
  ok(res,{token,expiresIn:300,url:`${config.baseUrl}/scan.html?t=${token}`});
});
app.get('/api/auth/qr/image',async(req,res)=>{
  const token=String(req.query.token||'');
  const s=D.getQRSession(token);
  if(!s)return fail(res,'二维码不存在',404);
  const url=`${config.baseUrl}/scan.html?t=${token}`;
  try{
    const svg=await QRCode.toString(url,{type:'svg',width:260,margin:1,color:{dark:'#1e293b',light:'#ffffff'}});
    res.type('image/svg+xml').send(svg);
  }catch(e){fail(res,'二维码生成失败');}
});
app.get('/api/auth/qr/status',(req,res)=>{
  const s=D.getQRSession(String(req.query.token||''));
  if(!s)return fail(res,'二维码不存在或已失效',404);
  if(s.expires_at<Date.now())return ok(res,{status:'expired'});
  if(s.status==='confirmed'){
    const token=D.createSession(s.user_id,config.sessionDays);
    return ok(res,{status:'confirmed',token,user:D.publicUser(D.getUserById(s.user_id))});
  }
  ok(res,{status:'pending'});
});
app.post('/api/auth/qr/confirm',authRequired,(req,res)=>{
  const s=D.confirmQRSession(String(req.body.token||''),req.user.id);
  if(!s||s.status!=='confirmed')return fail(res,'二维码已失效或已被确认',409);
  ok(res,{});
});

/* ---------- 灵感 ---------- */
app.get('/api/ideas',(req,res)=>{
  const rows=D.allIdeas().filter(r=>!r.demo);
  const list=withRelated(rows.map(cleanIdea));
  ok(res,{ideas:list,stats:D.stats()});
});
app.post('/api/ideas',authRequired,(req,res)=>{
  const title=String(req.body.title||'').trim();
  const content=String(req.body.content||'').trim();
  if(title.length<2)return fail(res,'标题至少 2 个字');
  if(content.length<8)return fail(res,'内容至少 8 个字，便于语义解析');
  if(title.length>200||content.length>5000)return fail(res,'内容过长（标题 200 / 正文 5000 字上限）');
  const manDisc=Array.isArray(req.body.manDisc)?req.body.manDisc.filter(d=>typeof d==='string').slice(0,8):[];
  const analysis=N.analyzeText(title+' '+content,manDisc);
  const createdAt=D.nowISO();
  const nonce=crypto.randomBytes(8).toString('hex');
  const hash='sha256:'+crypto.createHash('sha256')
    .update(`${req.user.id}|${title}|${content}|${createdAt}|${nonce}`).digest('hex');
  const id=D.uid('i_');
  D.saveIdea({id,userId:req.user.id,title,content,template:String(req.body.template||'').slice(0,2000),
    manDisc,analysis,hash,createdAt,clientTime:req.body.clientTime||null});
  const list=D.allIdeas().filter(r=>!r.demo).map(cleanIdea);
  const result=withRelated(list).find(i=>i.id===id);
  ok(res,{idea:result});
});
app.post('/api/ideas/:id/resonate',authRequired,(req,res)=>{
  const row=D.getIdea(req.params.id);
  if(!row)return fail(res,'灵感不存在',404);
  ok(res,{count:D.resonate(row.id,req.user.id)});
});

/* ---------- 统计 ---------- */
app.get('/api/stats',(req,res)=>ok(res,D.stats()));

/* ---------- 举报台账（后台） ---------- */
app.post('/api/admin/login',(req,res)=>{
  if(!config.adminPass)return fail(res,'管理员口令未配置，请联系运营者',503);
  const ip=req.ip||'';
  const last=rateMap.get('admin_fail:'+ip)||0;
  if(Date.now()-last<10000)return fail(res,'尝试过于频繁，请 10 秒后再试',429);
  const pass=String(req.body.pass||'');
  if(!safeEqual(pass,config.adminPass)){
    rateMap.set('admin_fail:'+ip,Date.now());
    return fail(res,'管理员口令不正确',401);
  }
  rateMap.delete('admin_fail:'+ip);
  const token=D.createAdminSession(config.adminSessionDays);
  ok(res,{token,expiresInDays:config.adminSessionDays});
});
app.post('/api/admin/logout',adminRequired,(req,res)=>{D.deleteAdminSession(req.adminToken);ok(res,{});});
app.get('/api/admin/check',adminRequired,(req,res)=>ok(res,{ok:true}));
app.get('/api/admin/reports',adminRequired,(req,res)=>{
  const status=String(req.query.status||'all');
  const list=D.allReports(status).map(r=>({...r,events:D.eventsOfReport(r.id)}));
  ok(res,{reports:list,counts:D.reportCounts(),statuses:D.REPORT_STATUS});
});
app.post('/api/admin/reports',adminRequired,(req,res)=>{
  const b=req.body||{};
  if(!String(b.reporterName||'').trim())return fail(res,'请填写举报人真实姓名');
  if(!String(b.reporterContact||'').trim())return fail(res,'请填写举报人联系方式');
  const r=D.createReport({
    ideaId:String(b.ideaId||'').trim(),ideaTitle:String(b.ideaTitle||'').trim(),
    ideaHash:String(b.ideaHash||'').trim(),reporterName:String(b.reporterName).trim(),
    reporterContact:String(b.reporterContact).trim(),reporterId:String(b.reporterId||'').trim(),
    evidence:String(b.evidence||'').trim(),targetExpression:String(b.targetExpression||'').trim(),
    claim:String(b.claim||'').trim(),status:'pending',
    receiveChannel:b.receiveChannel==='mini'?'mini':'email',note:String(b.note||'').trim()
  });
  ok(res,{report:{...r,events:D.eventsOfReport(r.id)}});
});
app.post('/api/admin/reports/:id/status',adminRequired,(req,res)=>{
  const r=D.getReport(req.params.id);
  if(!r)return fail(res,'举报记录不存在',404);
  const status=String(req.body.status||'');
  if(!Object.prototype.hasOwnProperty.call(D.REPORT_STATUS,status))return fail(res,'未知的状态值');
  const note=String(req.body.note||'').trim();
  const updated=D.updateReportStatus(r.id,status,note);
  ok(res,{report:{...updated,events:D.eventsOfReport(r.id)}});
});
app.post('/api/admin/reports/:id/note',adminRequired,(req,res)=>{
  const r=D.getReport(req.params.id);
  if(!r)return fail(res,'举报记录不存在',404);
  const note=String(req.body.note||'').trim();
  if(!note)return fail(res,'请填写备注内容');
  const updated=D.addReportNote(r.id,note);
  ok(res,{report:{...updated,events:D.eventsOfReport(r.id)}});
});
app.delete('/api/admin/reports/:id',adminRequired,(req,res)=>{
  const r=D.getReport(req.params.id);
  if(!r)return fail(res,'举报记录不存在',404);
  D.deleteReport(r.id);ok(res,{});
});

/* ---------- SPA 兜底 ---------- */
app.get('*',(req,res)=>{
  if(req.path.startsWith('/api/'))return fail(res,'接口不存在',404);
  res.sendFile(path.join(ROOT,'index.html'));
});

app.listen(config.port,config.host,()=>{
  console.log(`IdeaOrigin 已启动: http://${config.host}:${config.port}`);
  console.log(`开发模式: ${config.devMode}`);
});
