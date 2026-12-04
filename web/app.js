/* ============================================================
 * IdeaOrigin · 原型逻辑（v2）
 * 灵感秒录 / 灵感存证（首次记录） / 个人中心 / 多层次关联图谱
 * ============================================================ */

/* ---------------- 1. 知识本体与词典 ---------------- */
const CONCEPT_LEXICON = {
  '能量最小化': ['能量','最小化','最低','势阱','基态','折叠','自由能','收敛','优化','势能','下降'],
  '信息熵': ['熵','信息论','压缩','编码','不确定性','率失真','比特','信息量'],
  '自组织': ['自组织','涌现','蚁群','蜂群','分布式','去中心','信息素','集群','局部规则'],
  '网络拓扑': ['拓扑','节点','社区','路由','链路','网络结构','拓扑结构','图论'],
  '相变': ['相变','临界','阈值','突变','渗流','转变','跃迁'],
  '尺度律': ['尺度','幂律','标度','分形','无标度','长尾','规模'],
  '稀疏表示': ['稀疏','压缩感知','字典','低秩','降维','特征选择'],
  '反馈回路': ['反馈','回路','闭环','负反馈','调节','稳态','控制'],
  '博弈均衡': ['博弈','均衡','纳什','策略','竞争','合作'],
  '流形与拓扑': ['流形','同调','曲率','不变量','地形图','几何结构'],
  '涌现行为': ['涌现','群体','宏观','微观','简单规则','集体'],
  '信息传播': ['传播','扩散','舆情','传染','级联','影响']
};
const DISCIPLINE_LEXICON = {
  '数学': ['证明','定理','拓扑','流形','方程','概率','统计','代数','几何','优化','矩阵','同调'],
  '物理': ['量子','熵','黑洞','能量','场','粒子','相对论','热力学','波','光','流体','力学'],
  '化学': ['分子','反应','催化剂','化学','化合物','化学键','合成','溶剂'],
  '生物': ['基因','细胞','蛋白','生物','进化','神经','酶','DNA','代谢','蚁群'],
  '医学': ['肿瘤','疾病','临床','药物','诊断','治疗','患者','经络','病理'],
  '计算机/AI': ['算法','网络','模型','学习','数据','向量','注意力','压缩','路由','智能体'],
  '材料': ['材料','电池','太阳能','晶体','纳米','薄膜','半导体'],
  '社会科学': ['社交','舆情','市场','社会','群体','经济','传播','行为']
};
const DEPENDENCY_MAP = {
  '数学':['拓扑学','优化理论','概率统计'], '物理':['统计力学','热力学','场论'],
  '化学':['分子动力学','反应动力学'], '生物':['分子生物学','进化论'],
  '医学':['病理生理学','药理学'], '计算机/AI':['图论','复杂性理论'],
  '材料':['固体物理','材料化学'], '社会科学':['复杂网络','行为科学']
};
const MECH_CONCEPTS = ['能量最小化','自组织','相变','反馈回路','涌现行为','博弈均衡'];
const DIM_COLORS = {person:'#4f46e5', science:'#06b6d4', disc:'#8b5cf6', logic:'#f59e0b'};

/* ---------------- 2. 用户与种子灵感（演示数据；Yi SUN 一条为真实想法） ---------------- */
const USERS = [
  {id:'u1',name:'林砚（虚拟）',avatar:'林',field:'数学',org:'演示用户',color:'#4f46e5'},
  {id:'u2',name:'Alex Chen（虚拟）',avatar:'AC',field:'计算生物学',org:'演示用户',color:'#06b6d4'},
  {id:'u3',name:'佐藤遥（虚拟）',avatar:'佐',field:'物理学',org:'演示用户',color:'#8b5cf6'},
  {id:'u4',name:'Priya Nair（虚拟）',avatar:'PN',field:'计算机 / AI',org:'演示用户',color:'#f43f5e'},
  {id:'u5',name:'王墨（虚拟）',avatar:'王',field:'医学 / 复杂系统',org:'演示用户',color:'#10b981'},
  {id:'u6',name:'Elena Rossi（虚拟）',avatar:'ER',field:'材料化学',org:'演示用户',color:'#f59e0b'},
  {id:'u7',name:'Yi SUN',avatar:'YS',field:'产品 / 复杂系统',org:'IdeaOrigin',color:'#0ea5e9'}
];
const SEED_IDEAS = [
  {authorId:'u7',title:'IdeaOrigin：让全世界的想法相遇，并记录下“我首先想到”',
   content:'灵感常常一闪而过，而不同领域的人可能正在思考同一个问题，却彼此不知道。我想做一个工具：用语音秒录抓住灵感，自动解析核心概念、追溯学科依赖、还原底层逻辑；用首次记录加时间指纹，留下“这个想法在此时被这样说出来”的证据；用查重找到平台里的相似表达，用多维图谱让跨域的想法相遇。它不判定谁拥有想法，只忠实记录首次与关联——让每一个念头都被看见、被连接。',
   disc:['计算机/AI','社会科学'],at:'2026-11-30T05:07:00Z'},
  {authorId:'u1',title:'用持续同调给蛋白质折叠路径画一张“地形图”',
   content:'蛋白质构象空间可以看作一个高维流形。我想用拓扑数据分析中的持续同调，提取折叠路径上的拓扑不变量，把中间态识别成能量地貌上的鞍点。这样也许能预测折叠的速率瓶颈，而不必逐个模拟原子。',
   disc:['数学','生物'],at:'2026-11-20T09:12:00Z'},
  {authorId:'u2',title:'肿瘤细胞的“能量地貌”：耐药性是不是一种相变？',
   content:'肿瘤细胞在代谢压力下会切换到一种低能量态。我怀疑药物耐受不是连续的适应，而是一个临界点附近的相变。如果能找到这个临界标志物，就可以在耐药发生前干预。关键是识别控制反馈回路的那个节点。',
   disc:['生物','医学'],at:'2026-11-21T14:35:00Z'},
  {authorId:'u3',title:'黑洞熵的界，能不能给图像压缩定一个极限？',
   content:'贝肯斯坦-霍金熵给出了单位面积可承载的最大信息量。我想把这个界迁移到图像压缩：如果一幅图的视觉信息熵有物理上限，那么率失真曲线的最低点也许可以直接推导出来，而不是靠实验试。这涉及信息论与几何的耦合。',
   disc:['物理','计算机/AI'],at:'2026-11-22T07:48:00Z'},
  {authorId:'u4',title:'蚁群自组织路由：没有中心调度也能收敛吗',
   content:'蚁群只靠信息素就能找到最短路径。如果把网络拥塞看成一种能量，让每个节点只根据局部梯度更新路由表，是不是能自组织出比 OSPF 更鲁棒的路径？我想在仿真里观察它是否会出现涌现的社区结构。',
   disc:['计算机/AI','生物'],at:'2026-11-23T11:20:00Z'},
  {authorId:'u5',title:'经络可能是个复杂网络：用社区发现重读古老图谱',
   content:'如果把经络穴位建模成加权网络，用图论做社区发现，是否会得到与传统“脏腑归属”不同的模块划分？这也许能解释为什么某些远端穴位有奇效——它们在拓扑上是同一个社区的节点。信息传播路径可能比解剖位置更重要。',
   disc:['医学','计算机/AI'],at:'2026-11-24T16:05:00Z'},
  {authorId:'u6',title:'光合作用的量子相干，能否指导有机太阳能电池？',
   content:'光合作用中激子传输利用了短时量子相干，几乎无损耗地找到反应中心。如果我们在有机太阳能电池里人为构造类似的相干时间窗口，能量最小化的路径会不会自然浮现？这需要化学与物理的耦合设计。',
   disc:['材料','化学','物理'],at:'2026-11-25T10:42:00Z'},
  {authorId:'u3',title:'用纳维-斯托克斯的涡旋结构解释舆情爆发',
   content:'社交网络上的情绪传播和流体中的涡旋有相似的尺度律。我想把舆情看成一种可压缩流，用网络拓扑代替空间网格，看临界点附近是否出现类似的能量级联。如果成立，就能提前预警大规模情绪爆发。',
   disc:['物理','社会科学'],at:'2026-11-26T13:18:00Z'},
  {authorId:'u1',title:'稀疏性是不是所有高效系统的共同底层逻辑？',
   content:'压缩感知说明信号可以在稀疏基下精确重建；生物神经元的放电也是稀疏的；优秀数学证明只依赖少数关键引理。我想问：稀疏表示是否是能量最小化在信息层面的统一表现？如果成立，就能跨领域迁移算法。',
   disc:['数学','计算机/AI','生物'],at:'2026-11-27T08:30:00Z'}
];

/* ---------------- 3. 数据与工具 ---------------- */
const DB_KEY='ideaorigin_db_v3';
let db=null, currentUserId='u1', searchQuery='', pendingAnalysis=null;
const activeDims=new Set(['person','science','disc','logic']);
const uid=()=>'i'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const getUser=id=>USERS.find(u=>u.id===id)||USERS[0];
function hashText(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,'0');}
const makeProof=i=>'0x'+hashText(i.title+i.content+i.createdAt)+hashText(i.authorId).slice(0,6);
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function fmtTime(iso){return new Date(iso).toLocaleString('zh-CN',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})+' UTC';}

function initDB(){
  try{const raw=localStorage.getItem(DB_KEY);if(raw)db=JSON.parse(raw);}catch(e){}
  if(!db||!Array.isArray(db.ideas)||!db.ideas.length){
    db={ideas:[],currentUserId:'u1'};
    SEED_IDEAS.forEach(s=>{
      const idea={id:uid(),authorId:s.authorId,title:s.title,content:s.content,createdAt:s.at,receivedAt:s.at,manDisc:s.disc,resonance:Math.floor(Math.random()*24)+3,demo:true};
      idea.analysis=analyzeText(idea.title+' '+idea.content,s.disc);idea.hash=makeProof(idea);db.ideas.push(idea);
    });
    saveDB();
  }
  currentUserId=db.currentUserId||'u1';
}
function saveDB(){db.currentUserId=currentUserId;try{localStorage.setItem(DB_KEY,JSON.stringify(db));}catch(e){}}

/* ---------------- 4. 语义分析 ---------------- */
function scoreByLexicon(text,lex){
  const out=[];
  for(const [name,words] of Object.entries(lex)){
    let hit=0;for(const w of words)if(text.indexOf(w)>=0)hit++;
    if(hit>0)out.push({name,hit,score:Math.min(98,26+hit*24)});
  }
  return out.sort((a,b)=>b.hit-a.hit).slice(0,6);
}
function analyzeText(text,manualDisc){
  const concepts=scoreByLexicon(text,CONCEPT_LEXICON);
  let disciplines=scoreByLexicon(text,DISCIPLINE_LEXICON);
  if(manualDisc&&manualDisc.length){
    manualDisc.forEach(d=>{
      const f=disciplines.find(x=>x.name===d);
      if(f){f.hit+=2;f.score=Math.min(98,f.score+20);}else disciplines.push({name:d,hit:2,score:72});
    });
    disciplines.sort((a,b)=>b.hit-a.hit);disciplines=disciplines.slice(0,6);
  }
  const dependencies=[];
  disciplines.slice(0,4).forEach(d=>(DEPENDENCY_MAP[d.name]||[]).forEach(x=>{if(!dependencies.includes(x))dependencies.push(x);}));
  const logic=concepts.slice(0,3).map(c=>c.name);
  const summary=concepts.length
    ?`该想法以「${concepts[0].name}」为核心机制，落在 ${disciplines.slice(0,2).map(d=>d.name).join(' / ')} 的交叉处。`
    :'尚未识别到明确底层概念，建议补充更多背景描述。';
  return{concepts,disciplines,dependencies,logic,summary};
}
function bigrams(s){
  const t=s.replace(/[\s，。！？、；：""''（）()【】\[\]{}·,.!?;:]/g,'').toLowerCase();
  const set=new Set();for(let i=0;i<t.length-1;i++)set.add(t.slice(i,i+2));return set;
}
function sharedConcepts(a,b){
  const ca=new Set((a.analysis.concepts||[]).map(c=>c.name));
  const cb=new Set((b.analysis.concepts||[]).map(c=>c.name));
  return[...ca].filter(x=>cb.has(x));
}
function similarity(a,b){
  const shared=sharedConcepts(a,b);
  const names=[...(a.analysis.concepts||[]).map(c=>c.name),...(b.analysis.concepts||[]).map(c=>c.name)];
  const union=new Set(names);
  const jac=union.size?shared.length/union.size:0;
  const ta=bigrams(a.title+a.content),tb=bigrams(b.title+b.content);
  let inter=0;ta.forEach(x=>{if(tb.has(x))inter++;});
  const textSim=inter/Math.max(ta.size,tb.size,1);
  return{score:0.62*jac+0.38*textSim,shared,jac,textSim};
}
function isConvergent(a,b){
  const da=new Set((a.analysis.disciplines||[]).map(x=>x.name));
  const db2=new Set((b.analysis.disciplines||[]).map(x=>x.name));
  let overlap=0;da.forEach(d=>{if(db2.has(d))overlap++;});
  const union=new Set([...da,...db2]).size||1;
  const shared=sharedConcepts(a,b);
  return overlap/union<0.5&&shared.length>=2&&shared.some(c=>MECH_CONCEPTS.includes(c));
}
/* 重复类型判定：“算何种重复？” */
function classifyDuplicate(sim,a,b){
  if(sim.textSim>=0.42&&sim.jac>=0.5)return{name:'表述高度重复',cls:'t-exact',desc:'措辞与概念体系均高度重合，建议核对首次提出时间。'};
  if(sim.jac>=0.5)return{name:'概念体系重复',cls:'t-concept',desc:'换了表述但底层概念高度一致，属于“同一想法的不同写法”。'};
  if(isConvergent(a,b))return{name:'底层逻辑同源',cls:'t-logic',desc:'学科视角不同、机制同源，属于跨域汇聚，不构成重复。'};
  if(sim.shared.length>=1)return{name:'话题相关',cls:'t-logic',desc:'仅共享少量概念，属于相关话题而非重复。'};
  return{name:'独立新颖',cls:'t-new',desc:'未发现显著概念或表述重合。'};
}

/* ---------------- 5. 通用 UI ---------------- */
function toast(msg){const el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove('show'),2600);}
function openModal(title,body,foot){
  document.getElementById('modalTitle').innerHTML=title;
  document.getElementById('modalBody').innerHTML=body;
  document.getElementById('modalFoot').innerHTML=foot||'<button class="btn" onclick="closeModal()">关闭</button>';
  document.getElementById('modalBack').classList.add('show');
}
function closeModal(){document.getElementById('modalBack').classList.remove('show');}
function switchView(name){
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  const t=document.getElementById('view-'+name);if(t)t.classList.add('active');
  document.querySelectorAll('.nav-item[data-view],.mobile-nav button').forEach(n=>n.classList.toggle('active',n.dataset.view===name));
  window.scrollTo({top:0,behavior:'smooth'});
  renderAll();
}
function renderAll(){
  renderTopUser();renderDashboard();renderIdeas();renderGraph();renderDupTable();renderCapChips();renderProfile();
  const c=document.getElementById('navIdeaCount');if(c)c.textContent=db.ideas.length;
  const a=document.getElementById('capAuthor');if(a)a.textContent=getUser(currentUserId).name;
}
function renderTopUser(){
  const u=getUser(currentUserId),av=document.getElementById('topAvatar');
  av.textContent=u.avatar;av.style.background=u.color;
  document.getElementById('topName').textContent=u.name;
  document.getElementById('topRole').textContent=u.field;
}
function openUserSwitcher(){
  const body=`<p class="muted" style="margin-bottom:12px">以下均为<b>演示账号</b>，非真实注册用户。切换身份，以不同学科背景用户的视角记录与浏览。</p><div class="grid g2">${USERS.map(u=>`
    <div class="card card-pad" style="cursor:pointer;${u.id===currentUserId?'border-color:var(--primary);background:var(--primary-lt)':''}" onclick="doSwitchUser('${u.id}')">
      <div style="display:flex;align-items:center;gap:10px"><div class="avatar" style="background:${u.color};width:34px;height:34px">${u.avatar}</div>
      <div><b style="font-size:13px">${u.name}</b><div class="tiny muted">${u.field} · ${u.org}</div></div>
      ${u.id===currentUserId?'<span class="badge b-blue" style="margin-left:auto">当前</span>':''}</div></div>`).join('')}</div>`;
  openModal('切换身份 · 多用户模拟',body,'<button class="btn" onclick="closeModal()">取消</button>');
}
function doSwitchUser(id){currentUserId=id;saveDB();closeModal();renderAll();toast('已切换为 '+getUser(id).name);}

/* ---------------- 6. 首页 ---------------- */
function renderDashboard(){
  const ideas=db.ideas;
  const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
  set('statTotal',ideas.length);set('statUsers',new Set(ideas.map(i=>i.authorId)).size);
  set('statConcepts',new Set(ideas.flatMap(i=>(i.analysis.concepts||[]).map(c=>c.name))).size);
  let links=0;for(let i=0;i<ideas.length;i++)for(let j=i+1;j<ideas.length;j++)if(sharedConcepts(ideas[i],ideas[j]).length)links++;
  set('statLinks',links);
  document.getElementById('dashLatest').innerHTML=[...ideas].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,3).map(ideaCardHTML).join('');
  const pairs=[];
  for(let i=0;i<ideas.length;i++)for(let j=i+1;j<ideas.length;j++){
    const s=similarity(ideas[i],ideas[j]);if(s.shared.length)pairs.push({a:ideas[i],b:ideas[j],...s});
  }
  pairs.sort((x,y)=>y.score-x.score);
  document.getElementById('dashResonance').innerHTML=pairs.slice(0,4).map(p=>`
    <div class="card card-pad" style="margin-bottom:10px;cursor:pointer" onclick="showIdeaDetail('${p.a.id}')">
      <div style="display:flex;gap:7px;margin-bottom:7px"><span class="badge ${isConvergent(p.a,p.b)?'b-blue':'b-gray'}">${isConvergent(p.a,p.b)?'跨域汇聚':'同源关联'}</span>
      <span class="tiny faint">共享 ${p.shared.length} 概念 · ${(p.score*100).toFixed(0)}%</span></div>
      <div style="font-size:12px;font-weight:700">${esc(p.a.title)}</div>
      <div style="font-size:11px;color:var(--accent);margin:5px 0">↕ ${p.shared.slice(0,3).join(' · ')}</div>
      <div style="font-size:12px">${esc(p.b.title)}</div></div>`).join('');
}

/* ---------------- 7. 广场与详情 ---------------- */
function countLinks(i){return db.ideas.filter(o=>o.id!==i.id&&sharedConcepts(i,o).length).length;}
function ideaCardHTML(i){
  const u=getUser(i.authorId);
  const disc=(i.analysis.disciplines||[]).slice(0,2).map(d=>`<span class="tag disc">${d.name}</span>`).join('');
  const conc=(i.analysis.concepts||[]).slice(0,2).map(c=>`<span class="tag conc">${c.name}</span>`).join('');
  return`<div class="card idea-card" onclick="showIdeaDetail('${i.id}')">
    <div class="idea-top"><div class="avatar" style="background:${u.color}">${u.avatar}</div><span class="who">${u.name}</span><span class="meta">${u.field} · ${fmtTime(i.createdAt).slice(0,16)}</span>${i.demo?'<span class="badge b-gray" style="margin-left:auto">演示</span>':''}</div>
    <h3>${esc(i.title)}</h3><div class="excerpt">${esc(i.content)}</div>
    <div class="tag-row">${disc}${conc}</div>
    <div class="idea-foot"><span>♥ ${i.resonance||0}</span><span>🔗 ${countLinks(i)}</span><span class="hash mono">${i.hash.slice(0,12)}</span><span class="report-link" onclick="event.stopPropagation();reportIdea('${i.id}')">举报</span></div></div>`;
}
function renderIdeas(){
  let list=[...db.ideas];
  const d=document.getElementById('filterDisc').value;if(d)list=list.filter(i=>(i.analysis.disciplines||[]).some(x=>x.name===d));
  if(searchQuery){const q=searchQuery.toLowerCase();list=list.filter(i=>(i.title+i.content+getUser(i.authorId).name+(i.analysis.concepts||[]).map(c=>c.name).join('')).toLowerCase().includes(q));}
  const s=document.getElementById('filterSort').value;
  if(s==='new')list.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  if(s==='hot')list.sort((a,b)=>(b.resonance||0)-(a.resonance||0));
  if(s==='link')list.sort((a,b)=>countLinks(b)-countLinks(a));
  document.getElementById('ideaGrid').innerHTML=list.map(ideaCardHTML).join('')||'<div class="card card-pad muted">没有匹配的灵感。</div>';
  const sel=document.getElementById('filterDisc');
  if(sel.options.length<=1)[...new Set(db.ideas.flatMap(i=>(i.analysis.disciplines||[]).map(d=>d.name)))].sort().forEach(x=>{const o=document.createElement('option');o.value=x;o.textContent=x;sel.appendChild(o);});
}
function onGlobalSearch(v){searchQuery=v.trim();if(searchQuery&&!document.getElementById('view-ideas').classList.contains('active'))switchView('ideas');else renderIdeas();}
function showIdeaDetail(id){
  const i=db.ideas.find(x=>x.id===id);if(!i)return;
  const u=getUser(i.authorId);
  const related=db.ideas.filter(o=>o.id!==i.id).map(o=>({o,...similarity(i,o)})).filter(x=>x.shared.length).sort((a,b)=>b.score-a.score).slice(0,4);
  const body=`<div style="display:flex;align-items:center;gap:9px;margin-bottom:14px"><div class="avatar" style="background:${u.color};width:32px;height:32px">${u.avatar}</div>
    <div><b>${u.name}</b><div class="tiny muted">${u.field} · ${u.org}</div></div>${i.demo?'<span class="badge b-gray">演示</span>':''}<span class="badge b-amber" style="margin-left:auto">首次提出 ${fmtTime(i.createdAt)}</span></div>
    <h2 style="font-size:17px;margin-bottom:10px">${esc(i.title)}</h2>
    <p style="font-size:13px;color:var(--muted);line-height:1.9;margin-bottom:16px">${esc(i.content)}</p>
    <div class="card card-pad" style="margin-bottom:12px"><div class="section-title"><span class="bar"></span>语义解析结果</div>
      <p style="font-size:12px">${esc(i.analysis.summary)}</p>
      <div class="tiny muted" style="margin:9px 0 5px">底层逻辑链</div><div class="logic-chain">${(i.analysis.logic||[]).map((c,k)=>`${k?'<span class="arrow">→</span>':''}<span class="node">${c}</span>`).join('')}</div>
      <div class="tiny muted" style="margin:11px 0 5px">学科依赖</div><div class="tag-row">${(i.analysis.dependencies||[]).map(x=>`<span class="tag">${x}</span>`).join('')}</div></div>
    <div class="card card-pad" style="margin-bottom:12px"><div class="section-title"><span class="bar" style="background:var(--amber)"></span>存证信息</div>
      <div class="tiny mono muted">内容指纹：${i.hash}</div><div class="tiny mono muted">客户端时间：${i.createdAt}</div>
      <div class="tiny" style="margin-top:6px;color:var(--amber)">该存证仅证明"这份内容在该时刻已存在且未被篡改"，不构成权属证明；不等同于可信时间戳（TSA）或公证。发布后内容不可修改、不可删除，更正请以分支形式追加。</div></div>
    <div class="section-title"><span class="bar" style="background:var(--accent)"></span>与之相连的灵感</div>
    <div class="tiny muted" style="margin-bottom:9px;line-height:1.8">查重仅覆盖平台内已记录灵感，结果<b>仅供参考，不构成新颖性检索结论</b>；未命中不代表首创。涉及知识产权、论文发表或优先权主张，请自行检索 arXiv、专利库等并进一步求证。</div>
    ${related.map(r=>`<div class="dup-item" style="cursor:pointer" onclick="closeModal();showIdeaDetail('${r.o.id}')"><div class="t"><span>${esc(r.o.title)}</span>
      <span class="badge ${isConvergent(i,r.o)?'b-blue':'b-gray'}">${(r.score*100).toFixed(0)}%</span></div>
      <div class="tiny muted">${classifyDuplicate(r,i,r.o).name} · 共享 ${r.shared.join(' · ')}</div></div>`).join('')||'<div class="muted tiny">暂无关联</div>'}`;
  openModal('灵感详情 · 血缘与首次记录',body,`<button class="btn" onclick="resonate('${i.id}')">♥ 共鸣 ${i.resonance||0}</button><button class="btn" onclick="reportIdea('${i.id}')">举报</button><button class="btn primary" onclick="closeModal()">关闭</button>`);
}
function reportIdea(id){
  const i=db.ideas.find(x=>x.id===id);if(!i)return;
  const subject='侵权举报 · 灵感 #'+id+'：'+i.title;
  const body='【实名举报】\n真实姓名：\n联系方式（邮箱/电话）：\n\n被举报灵感编号：#'+id+'\n内容指纹：'+(i.hash||'')+'\n\n权属证据：\n（请附你的首次记录编号/原始文稿/时间戳等，说明你享有权利）\n\n被抄袭的具体表达：\n（请逐字指出被举报内容中哪些文字或内容复制自你的原创，仅"想法相似"不予受理）\n\n诉求说明：';
  const full='收件人：1642157423@qq.com\n主题：'+subject+'\n'+body;
  openModal('侵权举报（需实名 + 证据）',`<p style="line-height:1.9;font-size:13px;color:var(--muted)">平台允许不同人有相似想法，仅"想法相似"不予受理。请按模板填写真实姓名、权属证据和被复制的具体表达，发送至 <b>1642157423@qq.com</b>；平台仅作形式审查，不判定权属，将在 30 个工作日内回复。</p>
    <div class="callout info" style="margin-top:12px"><div class="tiny mono" style="user-select:all;line-height:1.8">${esc(full).replace(/\n/g,'<br>')}</div></div>
    <p class="tiny faint" style="margin-top:10px">处理规则见「用户协议 · 通知—删除与争议处理机制」。</p>`,`<button class="btn" onclick="copyText(${JSON.stringify(full)})">复制举报模板</button><button class="btn primary" onclick="closeModal()">关闭</button>`);
}
function copyText(t){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(()=>toast('已复制举报信息'),()=>toast('复制失败，请手动选择'));}else{const a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();try{document.execCommand('copy');toast('已复制举报信息');}catch(e){toast('复制失败，请手动选择');}document.body.removeChild(a);}}
function resonate(id){if(window.Platform&&Platform.isLoggedIn()){closeModal();Platform.resonate(id);return;}const i=db.ideas.find(x=>x.id===id);if(i){i.resonance=(i.resonance||0)+1;saveDB();closeModal();renderAll();toast('已表达共鸣 ♥');}}

/* ---------------- 8. 灵感秒录 · 语音 + 模板 ---------------- */
let recognition=null,isRec=false,finalTranscript='';
function toggleVoice(){
  const btn=document.getElementById('micBtn'),status=document.getElementById('voiceStatus');
  const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Rec){status.innerHTML='<b>当前浏览器不支持语音识别</b>，请用 Chrome / Edge，或点击下方“填入演示语句”';return;}
  if(isRec){recognition.stop();return;}
  recognition=new Rec();recognition.lang='zh-CN';recognition.continuous=true;recognition.interimResults=true;
  finalTranscript='';
  recognition.onstart=()=>{isRec=true;btn.classList.add('rec');status.innerHTML='<b>正在聆听…</b> 说出你的灵感，说完再点一次麦克风结束';};
  recognition.onresult=e=>{
    let interim='';
    for(let k=e.resultIndex;k<e.results.length;k++){
      const r=e.results[k];if(r.isFinal)finalTranscript+=r[0].transcript;else interim+=r[0].transcript;
    }
    document.getElementById('capContent').value=finalTranscript+interim;
    status.innerHTML='<b>识别中…</b> '+esc((finalTranscript+interim).slice(-40));
  };
  recognition.onerror=e=>{isRec=false;btn.classList.remove('rec');status.innerHTML='<b>识别失败：</b>'+esc(e.error)+'，可手动输入';};
  recognition.onend=()=>{
    isRec=false;btn.classList.remove('rec');
    if(finalTranscript.trim()){status.innerHTML='<b>识别完成</b>，已整理为结构化文稿，请确认';buildTemplate(finalTranscript);}
    else status.textContent='未识别到内容，请重试或手动输入';
  };
  try{recognition.start();}catch(e){status.textContent='启动失败：'+e.message;}
}
function fillDemoVoice(){
  const demo='蚁群靠信息素就能找到最短路径，没有任何中心调度。如果把网络拥塞看成一种能量，让每个节点只根据局部梯度做决策，是不是能自组织出比 OSPF 更鲁棒的路径？背景是目前路由协议都需要全局拓扑信息。验证它是否会出现涌现的社区结构。';
  buildTemplate(demo);
  document.getElementById('voiceStatus').innerHTML='<b>已填入演示语句</b>，并整理为结构化文稿';
}
/* 句首口语引导词：语音转写/自由书写常带"我想…"，结构化文稿改用客观陈述开头 */
const FILLER_LEADS=[
  '我想','我觉得','我认为','我在想','我猜想','我猜测','我猜','我怀疑','我琢磨','我寻思',
  '我发现','我观察到','我看到','我注意到','我记得','我听说','我读到',
  '我来','我们来','让我','咱们','那个','然后','就是','其实','所以','怎么说呢','嗯','呃'
];
function stripFillerLead(s){
  let t=String(s||'').trim();
  let prev;
  do{
    prev=t;
    for(const p of FILLER_LEADS){
      if(t.indexOf(p)===0){ t=t.slice(p.length); break; }
    }
    t=t.replace(/^[，,、：:；;\s]+/,'').trim();
  }while(t!==prev && t);
  return t;
}
/* 语音转写 → 结构化模板文稿 */
function buildTemplate(raw){
  const sentences=raw.split(/[。！？!?.]/).map(s=>stripFillerLead(s)).filter(Boolean);
  const core=sentences[0]||raw.slice(0,40);
  const bg=sentences.slice(1).filter(s=>/因为|背景|目前|现有|观察到|发现|一直/.test(s)).join('。')||'（可补充背景与类比）';
  const verify=sentences.filter(s=>/是否|能不能|能否|验证|如果|假设|会不/.test(s)).join('。')||'（可补充想验证的假设）';
  const structured=`【核心直觉】${core}\n【背景与类比】${bg}\n【想验证什么】${verify}`;
  document.getElementById('capTitle').value=core.slice(0,42);
  document.getElementById('capContent').value=structured;
  const p=document.getElementById('tmplPreview');
  p.innerHTML=`<h4>📝 已整理为结构化文稿 · 请记录者确认</h4>
    <div class="row"><span class="k">核心直觉</span><span class="v">${esc(core)}</span></div>
    <div class="row"><span class="k">背景类比</span><span class="v">${esc(bg)}</span></div>
    <div class="row"><span class="k">想验证</span><span class="v">${esc(verify)}</span></div>
    <div style="display:flex;gap:8px;margin-top:11px">
      <button class="btn primary sm" onclick="confirmTemplate()">✅ 确认文稿，开始解析与存证</button>
      <button class="btn sm" onclick="document.getElementById('tmplPreview').classList.remove('show')">继续编辑</button>
    </div>`;
  p.classList.add('show');
}
function confirmTemplate(){
  document.getElementById('tmplPreview').classList.remove('show');
  startAnalysis();
}
function renderCapChips(){
  const el=document.getElementById('capDiscChips');
  if(!el.dataset.ready){el.innerHTML=Object.keys(DISCIPLINE_LEXICON).map(d=>`<button class="chip-btn" data-d="${d}" onclick="toggleChip(this)">${d}</button>`).join('');el.dataset.ready='1';}
}
function toggleChip(el){el.classList.toggle('on');}
const getSelectedDisc=()=>[...document.querySelectorAll('#capDiscChips .chip-btn.on')].map(b=>b.dataset.d);

function startAnalysis(){
  const title=document.getElementById('capTitle').value.trim();
  const content=document.getElementById('capContent').value.trim();
  if(!title&&!content){toast('至少写一句话再解析');return;}
  const btn=document.getElementById('capBtn');btn.disabled=true;btn.innerHTML='<span class="spinner"></span>解析中…';
  document.getElementById('analysisResult').classList.remove('show');
  [0,1,2,3].forEach((s,k)=>setTimeout(()=>{
    document.querySelectorAll('.pipe-step').forEach((el,idx)=>{el.classList.toggle('on',idx===s);if(idx<s){el.classList.remove('on');el.classList.add('done');}});
    if(s===3){
      document.querySelectorAll('.pipe-step').forEach(el=>{el.classList.remove('on');el.classList.add('done');});
      const draft={id:'draft',title:title||content.slice(0,30),content,authorId:currentUserId,createdAt:new Date().toISOString()};
      draft.analysis=analyzeText(title+' '+content,getSelectedDisc());
      const dups=db.ideas.map(i=>({i,...similarity(draft,i)})).sort((a,b)=>b.score-a.score).slice(0,4);
      pendingAnalysis={draft,dups};showAnalysisResult(draft,dups);
      btn.disabled=false;btn.innerHTML='🔬 重新解析';
    }
  },420*(k+1)));
}
function showAnalysisResult(draft,dups){
  const a=draft.analysis;
  const bar=(n,v)=>`<div class="score-row"><span class="nm">${n}</span><div class="score-bar"><i data-w="${v}"></i></div><span class="pc">${v}</span></div>`;
  const html=`<div class="res-block"><h4>🧠 一句话摘要</h4><div style="font-size:12px">${esc(a.summary)}</div></div>
    <div class="res-block"><h4>📚 涉及的科学知识与学科依赖</h4>${a.disciplines.length?a.disciplines.map(x=>bar(x.name,x.score)).join(''):'<div class="tiny muted">未识别</div>'}
      <div class="tag-row">${a.dependencies.map(x=>`<span class="tag">${x}</span>`).join('')}</div></div>
    <div class="res-block"><h4>🧬 底层逻辑还原</h4><div class="logic-chain">${a.logic.length?a.logic.map((c,k)=>`${k?'<span class="arrow">→</span>':''}<span class="node">${c}</span>`).join(''):'<span class="tiny muted">暂无</span>'}</div></div>
    <div class="res-block"><h4>🔍 查重结果与重复类型</h4>${dups.map(d=>{
      const cls=d.score>=.40?'high':d.score>=.20?'mid':'low';
      const dt=classifyDuplicate(d,draft,d.i);
      return`<div class="dup-item ${cls}"><div class="t"><span>${esc(d.i.title)}</span><span>${(d.score*100).toFixed(0)}%</span></div>
      <div class="tiny muted">${dt.name} · 共享 ${d.shared.join(' · ')||'—'}</div>
      <div class="r"><i style="width:${d.score*100}%"></i></div></div>`;}).join('')+`<div class="tiny muted" style="margin-top:8px;line-height:1.7">查重仅比对平台内记录，结果仅供参考，不构成新颖性检索结论；未命中不代表首创。</div>`}</div>
    <div class="res-block"><h4>⏱️ 即将生成的时间戳存证</h4><div class="tiny mono muted">${new Date().toISOString()} · ${getUser(currentUserId).name}</div>
      <button class="btn primary sm" style="margin-top:10px" onclick="publishIdea()">✅ 确认发布并获得时间戳</button></div>`;
  const el=document.getElementById('analysisResult');el.innerHTML=html;el.classList.add('show');
  requestAnimationFrame(()=>el.querySelectorAll('.score-bar i').forEach(x=>x.style.width=x.dataset.w+'%'));
}
function publishIdea(){
  if(!pendingAnalysis)return;
  const d=pendingAnalysis.draft;
  const manDisc=getSelectedDisc();
  document.getElementById('capTitle').value='';document.getElementById('capContent').value='';
  document.querySelectorAll('#capDiscChips .chip-btn').forEach(b=>b.classList.remove('on'));
  document.querySelectorAll('.pipe-step').forEach(el=>el.classList.remove('on','done'));
  document.getElementById('analysisResult').classList.remove('show');document.getElementById('tmplPreview').classList.remove('show');
  pendingAnalysis=null;
  if(window.Platform&&Platform.isLoggedIn()){Platform.publish(d,manDisc);return;}
  const idea={id:uid(),authorId:currentUserId,title:d.title,content:d.content,createdAt:new Date().toISOString(),receivedAt:new Date().toISOString(),manDisc,analysis:d.analysis,resonance:0};
  idea.hash=makeProof(idea);db.ideas.unshift(idea);saveDB();
  renderAll();toast('演示灵感已发布（本地时间戳，仅供演示）✦');
  setTimeout(()=>{switchView('profile');showIdeaDetail(idea.id);},600);
}

/* ---------------- 9. 多维度关联图谱 ---------------- */
function toggleDim(btn){
  const d=btn.dataset.dim;
  if(activeDims.has(d)){activeDims.delete(d);btn.classList.remove('on');}
  else{activeDims.add(d);btn.classList.add('on');}
  renderGraph();
}
function renderGraph(){
  const svg=document.getElementById('graphSvg');if(!svg)return;
  const ideas=db.ideas,cx=500,cy=280;
  const cc={};ideas.forEach(i=>(i.analysis.concepts||[]).forEach(c=>cc[c.name]=(cc[c.name]||0)+1));
  const concepts=Object.entries(cc).sort((a,b)=>b[1]-a[1]).slice(0,10).map(x=>x[0]);
  const cPos={};concepts.forEach((c,k)=>{const a=(k/concepts.length)*Math.PI*2-Math.PI/2;cPos[c]={x:cx+Math.cos(a)*130,y:cy+Math.sin(a)*130};});
  const iPos={};ideas.forEach((i,k)=>{const a=(k/ideas.length)*Math.PI*2-Math.PI/2;iPos[i.id]={x:cx+Math.cos(a)*238,y:cy+Math.sin(a)*238};});
  let edges='';
  ideas.forEach(i=>(i.analysis.concepts||[]).forEach(c=>{
    if(!cPos[c])return;
    const strong=(i.analysis.concepts||[]).some(x=>x.name===c&&x.hit>=2);
    edges+=`<line class="graph-edge ${strong?'strong':''}" stroke="${DIM_COLORS.science}" x1="${iPos[i.id].x}" y1="${iPos[i.id].y}" x2="${cPos[c].x}" y2="${cPos[c].y}"/>`;
  }));
  let dimEdges='';
  for(let a=0;a<ideas.length;a++)for(let b=a+1;b<ideas.length;b++){
    const A=ideas[a],B=ideas[b];
    const add=(dim)=>{
      if(!activeDims.has(dim))return;
      dimEdges+=`<line x1="${iPos[A.id].x}" y1="${iPos[A.id].y}" x2="${iPos[B.id].x}" y2="${iPos[B.id].y}" stroke="${DIM_COLORS[dim]}" stroke-width="${dim==='logic'?2.4:1.6}" opacity=".55" stroke-dasharray="${dim==='person'?'5 4':dim==='disc'?'3 3':'none'}"/>`;
    };
    if(A.authorId===B.authorId)add('person');
    const da=new Set((A.analysis.disciplines||[]).map(x=>x.name));
    if((B.analysis.disciplines||[]).some(x=>da.has(x.name)))add('disc');
    if(isConvergent(A,B))add('logic');
  }
  const conceptNodes=activeDims.has('science')?concepts.map(c=>{
    const p=cPos[c],n=cc[c];
    return`<g class="graph-node" onclick="showConceptDetail('${esc(c)}')"><circle cx="${p.x}" cy="${p.y}" r="${13+Math.min(n,5)*2}" fill="#06b6d4" opacity=".92" stroke="#fff" stroke-width="2"/>
      <text class="graph-label concept" x="${p.x}" y="${p.y+3}" text-anchor="middle" fill="#fff">${esc(c.length>5?c.slice(0,5):c)}</text></g>`;
  }).join(''):'';
  const nodes=ideas.map(i=>{const p=iPos[i.id],u=getUser(i.authorId);
    return`<g class="graph-node" onclick="showIdeaDetail('${i.id}')"><circle cx="${p.x}" cy="${p.y}" r="9" fill="${u.color}" stroke="#fff" stroke-width="2"/>
      <text class="graph-label" x="${p.x}" y="${p.y-14}" text-anchor="middle">${esc(i.title.length>11?i.title.slice(0,11)+'…':i.title)}</text></g>`;}).join('');
  svg.innerHTML=`<circle cx="${cx}" cy="${cy}" r="196" fill="none" stroke="#e2e8f0" stroke-dasharray="4 5"/><circle cx="${cx}" cy="${cy}" r="100" fill="none" stroke="#e2e8f0" stroke-dasharray="3 5"/>
    ${edges}${dimEdges}${conceptNodes}${nodes}`;
  let conv=0;for(let a=0;a<ideas.length;a++)for(let b=a+1;b<ideas.length;b++)if(isConvergent(ideas[a],ideas[b]))conv++;
  document.getElementById('graphInsights').innerHTML=`
    <div class="card card-pad"><div class="stat-ico c-indigo" style="position:static;margin-bottom:8px">👤</div><b style="font-size:13px">${new Set(ideas.map(i=>i.authorId)).size} 位创造者</b><div class="tiny muted" style="margin-top:5px">人物主线：同作者的灵感以虚线相连。</div></div>
    <div class="card card-pad"><div class="stat-ico c-cyan" style="position:static;margin-bottom:8px">🧬</div><b style="font-size:13px">${concepts.length} 个科学知识节点</b><div class="tiny muted" style="margin-top:5px">青色线连接灵感与它所含的科学概念。</div></div>
    <div class="card card-pad"><div class="stat-ico c-amber" style="position:static;margin-bottom:8px">🌉</div><b style="font-size:13px">${conv} 组底层逻辑汇聚</b><div class="tiny muted" style="margin-top:5px">橙色粗线：学科不同但机制同源。</div></div>`;
}
function showConceptDetail(name){
  const list=db.ideas.filter(i=>(i.analysis.concepts||[]).some(c=>c.name===name));
  openModal('科学知识溯源 · '+esc(name),`<p class="muted" style="margin-bottom:12px">「${esc(name)}」出现在 <b>${list.length}</b> 条灵感中，跨越 ${new Set(list.flatMap(i=>(i.analysis.disciplines||[]).map(d=>d.name))).size} 个学科。</p>
    ${list.map(i=>`<div class="dup-item" style="cursor:pointer" onclick="closeModal();showIdeaDetail('${i.id}')"><div class="t">${esc(i.title)}</div><div class="tiny muted">${(i.analysis.disciplines||[]).map(d=>d.name).join(' · ')} · ${getUser(i.authorId).name}</div></div>`).join('')}`);
}

/* ---------------- 10. 查重与优先权 ---------------- */
function renderDupTable(){
  const sel=document.getElementById('dupSelect');
  if(!sel.dataset.ready){sel.innerHTML=db.ideas.map(i=>`<option value="${i.id}">${esc(i.title.slice(0,32))}</option>`).join('');sel.dataset.ready='1';}
  const target=db.ideas.find(i=>i.id===sel.value)||db.ideas[0];if(!target)return;
  const rows=db.ideas.filter(i=>i.id!==target.id).map(i=>({i,...similarity(target,i)})).sort((a,b)=>b.score-a.score);
  document.getElementById('dupTableBody').innerHTML=rows.map(r=>{
    const dt=classifyDuplicate(r,target,r.i);
    const badge=r.score>=.40?'<span class="badge b-red">高度相似</span>':r.score>=.20?'<span class="badge b-amber">可能相关</span>':'<span class="badge b-green">新颖</span>';
    return`<tr><td><b>${esc(r.i.title)}</b><div class="tiny muted">${dt.name} · ${dt.desc}</div></td><td>${getUser(r.i.authorId).name}</td>
      <td><div style="display:flex;gap:6px;align-items:center"><div class="score-bar" style="width:60px"><i style="width:${r.score*100}%;background:${r.score>=.4?'var(--rose)':r.score>=.2?'var(--amber)':'var(--emerald)'}"></i></div><b>${(r.score*100).toFixed(0)}%</b></div></td>
      <td>${badge}</td><td class="tiny mono">${fmtTime(r.i.createdAt)}</td><td class="tiny mono muted">${r.i.hash.slice(0,14)}</td>
      <td><button class="btn sm" onclick="showIdeaDetail('${r.i.id}')">查看</button></td></tr>`;
  }).join('');
  const tl=[...db.ideas].sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  document.getElementById('timeline').innerHTML=tl.map((i,k)=>`<div style="display:flex;gap:12px;padding:9px 0;border-bottom:1px solid var(--line-soft)">
    <div style="width:26px;height:26px;border-radius:50%;background:${getUser(i.authorId).color};color:#fff;display:grid;place-items:center;font-size:10px;font-weight:800;flex-shrink:0">${k+1}</div>
    <div style="flex:1"><div style="font-size:12px;font-weight:650;cursor:pointer" onclick="showIdeaDetail('${i.id}')">${esc(i.title)}</div>
    <div class="tiny muted">${getUser(i.authorId).name} · ${fmtTime(i.createdAt)}</div></div>
    <span class="badge ${k===0?'b-amber':'b-gray'}">${k===0?'最早存证':'#'+(k+1)}</span></div>`).join('');
}

/* ---------------- 11. 个人中心 ---------------- */
function exportMyData(){
  openModal('导出我的数据',`<p style="line-height:1.9;font-size:13px;color:var(--muted)">请发邮件至 <b>1642157423@qq.com</b>，主题写"导出数据"，并注明你的账号昵称。平台将在 30 个工作日内核实并把你的灵感记录、语义解析结果与首次记录时间整理后发送到该邮箱。</p>
    <p class="tiny faint" style="margin-top:10px">数据权利规则见「隐私政策 · 你的权利」。</p>`,`<button class="btn" onclick="copyText('1642157423@qq.com')">复制邮箱</button><button class="btn primary" onclick="closeModal()">知道了</button>`);
}
function accountRequest(){
  openModal('注销 / 删除请求',`<p style="line-height:1.9;font-size:13px;color:var(--muted)">已发布灵感为保证存证完整性不可删除。如需注销账号或请求删除个人信息，请发邮件至 <b>1642157423@qq.com</b> 说明诉求。</p>
    <div class="callout" style="background:#fffbeb;border-color:#fde68a;color:#92400e;margin-top:12px">平台将在不破坏已发布存证的前提下，通过匿名化等最小必要方式处理个人信息，并在 30 个工作日内回复。详见「隐私政策 · 信息的存储与安全」。</div>`,`<button class="btn" onclick="copyText('1642157423@qq.com')">复制邮箱</button><button class="btn primary" onclick="closeModal()">知道了</button>`);
}
function renderProfile(){
  const u=getUser(currentUserId);
  const mine=db.ideas.filter(i=>i.authorId===currentUserId);
  const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
  set('profileName',u.name+' · 我的灵感空间');
  set('profileMeta',u.field+' · '+u.org+' ｜ 每一次闪念，都留有时间戳');
  set('profileCount',mine.length);
  set('profileConcepts',new Set(mine.flatMap(i=>(i.analysis.concepts||[]).map(c=>c.name))).size);
  let hits=0;mine.forEach(i=>db.ideas.forEach(o=>{if(o.id!==i.id&&similarity(i,o).score>=.2)hits++;}));
  set('profileDups',hits);
  document.getElementById('profileList').innerHTML=mine.length?mine.map(i=>{
    const dups=db.ideas.filter(o=>o.id!==i.id).map(o=>({o,...similarity(i,o)})).sort((a,b)=>b.score-a.score).slice(0,3);
    return`<div class="card profile-item">
      <div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:9px">
        <div style="flex:1"><h3>${esc(i.title)}</h3><div class="tiny faint">⏱️ ${fmtTime(i.createdAt)} · 指纹 ${i.hash.slice(0,16)}</div></div>
        <button class="btn sm" onclick="showIdeaDetail('${i.id}')">详情</button>
      </div>
      <p style="font-size:12px;color:var(--muted);line-height:1.8;margin-bottom:12px">${esc(i.content)}</p>
      <div class="grid g2" style="gap:12px">
        <div>
          <div class="tiny faint" style="margin-bottom:5px">涉及的科学知识</div>
          <div class="know-grid">${(i.analysis.concepts||[]).map(c=>`<span class="tag conc">${c.name}</span>`).join('')||'<span class="muted">—</span>'}</div>
          <div class="tiny faint" style="margin:10px 0 5px">背景学科基础</div>
          <div class="know-grid">${(i.analysis.disciplines||[]).map(d=>`<span class="tag disc">${d.name}</span>`).join('')||'<span class="muted">—</span>'}</div>
          <div class="tiny faint" style="margin:10px 0 5px">底层逻辑</div>
          <div class="logic-chain">${(i.analysis.logic||[]).map((c,k)=>`${k?'<span class="arrow">→</span>':''}<span class="node">${c}</span>`).join('')||'—'}</div>
          <div class="tiny faint" style="margin:10px 0 5px">数学/物理/化学/生物/医学等依赖</div>
          <div class="tag-row">${(i.analysis.dependencies||[]).map(x=>`<span class="tag">${x}</span>`).join('')||'—'}</div>
        </div>
        <div>
          <div class="tiny faint" style="margin-bottom:6px">Idea 查重结果 · 关联度与重复类型</div>
          ${dups.map(d=>{const dt=classifyDuplicate(d,i,d.o);return`<div class="dup-type ${dt.cls}">
            <div class="dt-head"><span>${esc(d.o.title.slice(0,24))}${d.o.title.length>24?'…':''}</span><span>${(d.score*100).toFixed(0)}%</span></div>
            <div class="dt-desc">${dt.name} · ${dt.desc}</div></div>`;}).join('')||'<div class="muted tiny">未发现相似灵感，属于独立新颖想法。</div>'}
        </div>
      </div>
    </div>`;
  }).join(''):'<div class="card card-pad muted">你还没有发布灵感。<button class="btn primary sm" style="margin-left:8px" onclick="switchView(\'capture\')">🎙️ 秒录第一条</button></div>';
}

/* ---------------- 12. 启动 ---------------- */
initDB();
renderAll();
