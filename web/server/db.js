/* SQLite 持久化层：用户、验证码、会话、灵感、版本存证、共鸣、扫码会话 */
const Database=require('better-sqlite3');
const path=require('path');
const fs=require('fs');

const DATA_DIR=process.env.DATA_DIR||path.join(__dirname,'data');
fs.mkdirSync(DATA_DIR,{recursive:true});
const db=new Database(path.join(DATA_DIR,'ideaorigin.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  name TEXT NOT NULL,
  avatar TEXT DEFAULT '',
  field TEXT DEFAULT '',
  org TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS codes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL,
  channel TEXT NOT NULL,
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_codes_target ON codes(target,created_at);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ideas(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  template TEXT DEFAULT '',
  man_disc TEXT DEFAULT '[]',
  analysis TEXT NOT NULL,
  hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  client_time TEXT,
  resonance INTEGER DEFAULT 0,
  demo INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ideas_user ON ideas(user_id);
CREATE INDEX IF NOT EXISTS idx_ideas_time ON ideas(created_at);
CREATE TABLE IF NOT EXISTS idea_versions(
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  idea_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  hash TEXT NOT NULL,
  snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS resonances(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idea_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(idea_id,user_id)
);
CREATE TABLE IF NOT EXISTS qr_sessions(
  token TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  user_id TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  confirmed_at TEXT
);
/* 举报台账：状态严格对应协议「通知—删除与争议处理机制」 */
CREATE TABLE IF NOT EXISTS reports(
  id TEXT PRIMARY KEY,
  idea_id TEXT NOT NULL DEFAULT '',
  idea_title TEXT NOT NULL DEFAULT '',
  idea_hash TEXT NOT NULL DEFAULT '',
  reporter_name TEXT NOT NULL DEFAULT '',
  reporter_contact TEXT NOT NULL DEFAULT '',
  reporter_id TEXT DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  target_expression TEXT NOT NULL DEFAULT '',
  claim TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  receive_channel TEXT NOT NULL DEFAULT 'email',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at);
/* 时间线：每一步动作留痕，含通知/反通知/解除的关键日期 */
CREATE TABLE IF NOT EXISTS report_events(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL REFERENCES reports(id),
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  operator TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_report ON report_events(report_id);
/* 后台管理员会话：独立于普通用户 session，避免邮箱登录态越权访问实名举报材料 */
CREATE TABLE IF NOT EXISTS admin_sessions(
  token TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
`);

const nowISO=()=>new Date().toISOString();
const uid=(p='')=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,8);

function getUserById(id){return db.prepare('SELECT * FROM users WHERE id=?').get(id);}
function getUserByTarget(target){return db.prepare('SELECT * FROM users WHERE email=? OR phone=?').get(target,target);}
function createUser({email,phone,name,field,org}){
  const id=uid('u_');
  db.prepare(`INSERT INTO users(id,email,phone,name,avatar,field,org,created_at,last_login)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(id,email||null,phone||null,name||email||phone||'创造者',
    (name||'创').slice(0,1),field||'',org||'',nowISO(),nowISO());
  return getUserById(id);
}
function updateUser(id,patch){
  const allowed=['name','avatar','field','org','last_login'];
  const keys=Object.keys(patch).filter(k=>allowed.includes(k));
  if(!keys.length)return getUserById(id);
  db.prepare(`UPDATE users SET ${keys.map(k=>k+'=?').join(',')} WHERE id=?`).run(...keys.map(k=>patch[k]),id);
  return getUserById(id);
}
function publicUser(u){
  if(!u)return null;
  return {id:u.id,name:u.name,avatar:u.avatar,field:u.field,org:u.org,email:u.email,phone:u.phone,createdAt:u.created_at};
}

function saveCode(target,channel,code,ttlMin){
  db.prepare('UPDATE codes SET used=1 WHERE target=? AND used=0').run(target);
  db.prepare('INSERT INTO codes(target,channel,code,expires_at,created_at) VALUES(?,?,?,?,?)')
    .run(target,channel,code,Date.now()+ttlMin*60*1000,nowISO());
}
function verifyCode(target,code){
  const row=db.prepare('SELECT * FROM codes WHERE target=? AND used=0 ORDER BY id DESC LIMIT 1').get(target);
  if(!row)return {ok:false,reason:'未找到验证码，请重新获取'};
  if(row.expires_at<Date.now())return {ok:false,reason:'验证码已过期'};
  if(row.code!==String(code).trim())return {ok:false,reason:'验证码不正确'};
  db.prepare('UPDATE codes SET used=1 WHERE id=?').run(row.id);
  return {ok:true};
}

function createSession(userId,ttlDays){
  const token=uid('t_')+uid();
  db.prepare('INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)')
    .run(token,userId,Date.now(),Date.now()+ttlDays*24*3600*1000);
  return token;
}
function sessionUser(token){
  if(!token)return null;
  const row=db.prepare('SELECT * FROM sessions WHERE token=? AND expires_at>?').get(token,Date.now());
  return row?getUserById(row.user_id):null;
}
function deleteSession(token){db.prepare('DELETE FROM sessions WHERE token=?').run(token);}

function saveIdea({id,userId,title,content,template,manDisc,analysis,hash,clientTime,demo,createdAt}){
  const created=createdAt||nowISO();
  db.prepare(`INSERT INTO ideas(id,user_id,title,content,template,man_disc,analysis,hash,created_at,client_time,demo)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(id,userId,title,content,template||'',JSON.stringify(manDisc||[]),
    JSON.stringify(analysis),hash,created,clientTime||null,demo?1:0);
  db.prepare(`INSERT INTO idea_versions(idea_id,version,title,content,hash,snapshot,created_at)
    VALUES(?,?,?,?,?,?,?)`).run(id,1,title,content,hash,JSON.stringify(analysis),created);
  return getIdea(id);
}
function getIdea(id){return db.prepare('SELECT * FROM ideas WHERE id=?').get(id);}
function allIdeas(){return db.prepare('SELECT * FROM ideas ORDER BY created_at DESC').all();}
function ideasOfUser(userId){return db.prepare('SELECT * FROM ideas WHERE user_id=? ORDER BY created_at DESC').all(userId);}
function toPublicIdea(row){
  return {id:row.id,userId:row.user_id,title:row.title,content:row.content,template:row.template,
    manDisc:JSON.parse(row.man_disc||'[]'),analysis:JSON.parse(row.analysis||'{}'),hash:row.hash,
    createdAt:row.created_at,clientTime:row.client_time,resonance:row.resonance,demo:!!row.demo};
}
function resonate(ideaId,userId){
  db.prepare('INSERT OR IGNORE INTO resonances(idea_id,user_id,created_at) VALUES(?,?,?)').run(ideaId,userId,nowISO());
  db.prepare('UPDATE ideas SET resonance=(SELECT COUNT(*) FROM resonances WHERE idea_id=?) WHERE id=?').run(ideaId,ideaId);
  return getIdea(ideaId).resonance;
}
function stats(){
  const total=db.prepare('SELECT COUNT(*) n FROM ideas WHERE demo=0').get().n;
  const users=db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const ideas=allIdeas().map(toPublicIdea);
  const concepts=new Set(); ideas.forEach(i=>(i.analysis.concepts||[]).forEach(c=>concepts.add(c.name)));
  return {total,users,concepts:concepts.size,demoCount:db.prepare('SELECT COUNT(*) n FROM ideas WHERE demo=1').get().n};
}

function createQRSession(){
  const token=uid('q_');
  db.prepare('INSERT INTO qr_sessions(token,status,created_at,expires_at) VALUES(?,?,?,?)')
    .run(token,'pending',Date.now(),Date.now()+5*60*1000);
  return token;
}
function getQRSession(token){return db.prepare('SELECT * FROM qr_sessions WHERE token=?').get(token);}
function confirmQRSession(token,userId){
  db.prepare(`UPDATE qr_sessions SET status='confirmed',user_id=?,confirmed_at=? WHERE token=? AND status='pending' AND expires_at>?`)
    .run(userId,nowISO(),token,Date.now());
  return getQRSession(token);
}

/* ---------- 举报台账 ---------- */
const REPORT_STATUS={
  pending:'待核实', disputing:'争议中·已隐藏', countered:'反通知中',
  resolved:'已处理·删除/屏蔽', restored:'已解除·恢复展示',
  rejected_similar:'已驳回·仅想法相似', rejected_malicious:'已驳回·恶意举报',
  withdrawn:'举报人撤回'
};
const REPORT_TERMINAL=new Set(['resolved','restored','rejected_similar','rejected_malicious','withdrawn']);
function createReport(d){
  const id=uid('r_');const at=nowISO();
  db.prepare(`INSERT INTO reports(id,idea_id,idea_title,idea_hash,reporter_name,reporter_contact,reporter_id,
    evidence,target_expression,claim,status,receive_channel,note,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id,d.ideaId||'',d.ideaTitle||'',d.ideaHash||'',d.reporterName||'',d.reporterContact||'',d.reporterId||'',
    d.evidence||'',d.targetExpression||'',d.claim||'',d.status||'pending',d.receiveChannel||'email',
    d.note||'',at,at);
  addEvent(id,'收到举报','来源：'+(d.receiveChannel==='mini'?'小程序邮件':'网页邮件'));
  return getReport(id);
}
function getReport(id){return db.prepare('SELECT * FROM reports WHERE id=?').get(id);}
function allReports(status){
  return status&&status!=='all'
    ? db.prepare('SELECT * FROM reports WHERE status=? ORDER BY created_at DESC').all(status)
    : db.prepare('SELECT * FROM reports ORDER BY created_at DESC').all();
}
function reportCounts(){
  const out={all:db.prepare('SELECT COUNT(*) n FROM reports').get().n};
  for(const k of Object.keys(REPORT_STATUS))out[k]=0;
  db.prepare('SELECT status,COUNT(*) n FROM reports GROUP BY status').all().forEach(r=>{out[r.status]=r.n;});
  return out;
}
function addEvent(reportId,action,detail,operator){
  db.prepare('INSERT INTO report_events(report_id,action,detail,operator,created_at) VALUES(?,?,?,?,?)')
    .run(reportId,action,detail||'',operator||'admin',nowISO());
}
function eventsOfReport(reportId){
  return db.prepare('SELECT * FROM report_events WHERE report_id=? ORDER BY id ASC').all(reportId);
}
function updateReportStatus(id,status,note,operator){
  const at=nowISO();
  const done=REPORT_TERMINAL.has(status)?at:null;
  db.prepare('UPDATE reports SET status=?,updated_at=?,resolved_at=COALESCE(?,resolved_at),note=? WHERE id=?')
    .run(status,at,done,note||'',id);
  addEvent(id,'状态变更 → '+(REPORT_STATUS[status]||status),note||'',operator);
  return getReport(id);
}
function addReportNote(id,note,operator){
  db.prepare('UPDATE reports SET note=?,updated_at=? WHERE id=?').run(note||'',nowISO(),id);
  addEvent(id,'补充说明',note||'',operator);
  return getReport(id);
}
function deleteReport(id){
  db.prepare('DELETE FROM report_events WHERE report_id=?').run(id);
  return db.prepare('DELETE FROM reports WHERE id=?').run(id);
}
/* ---------- 管理员会话 ---------- */
function createAdminSession(ttlDays){
  const token=uid('a_')+uid();
  db.prepare('INSERT INTO admin_sessions(token,created_at,expires_at) VALUES(?,?,?)')
    .run(token,Date.now(),Date.now()+ttlDays*24*3600*1000);
  return token;
}
function validAdminSession(token){
  if(!token)return false;
  return !!db.prepare('SELECT token FROM admin_sessions WHERE token=? AND expires_at>?').get(token,Date.now());
}
function deleteAdminSession(token){db.prepare('DELETE FROM admin_sessions WHERE token=?').run(token);}

module.exports={db,nowISO,uid,getUserById,getUserByTarget,createUser,updateUser,publicUser,
  saveCode,verifyCode,createSession,sessionUser,deleteSession,
  saveIdea,getIdea,allIdeas,ideasOfUser,toPublicIdea,resonate,stats,
  createQRSession,getQRSession,confirmQRSession,
  REPORT_STATUS,REPORT_TERMINAL,createReport,getReport,allReports,reportCounts,
  addEvent,eventsOfReport,updateReportStatus,addReportNote,deleteReport,
  createAdminSession,validAdminSession,deleteAdminSession};
