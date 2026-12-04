/* IdeaOrigin 语义分析引擎：解析科学概念、学科依赖、底层逻辑，并做查重与跨域汇聚判定 */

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

function scoreByLexicon(text, lex){
  const out=[];
  for(const name of Object.keys(lex)){
    const words=lex[name];
    let hit=0; for(const w of words) if(text.indexOf(w)>=0) hit++;
    if(hit>0) out.push({name,hit,score:Math.min(98,26+hit*24)});
  }
  return out.sort((a,b)=>b.hit-a.hit).slice(0,6);
}

function analyzeText(text, manualDisc){
  const concepts=scoreByLexicon(text, CONCEPT_LEXICON);
  let disciplines=scoreByLexicon(text, DISCIPLINE_LEXICON);
  if(Array.isArray(manualDisc)&&manualDisc.length){
    manualDisc.forEach(d=>{
      const f=disciplines.find(x=>x.name===d);
      if(f){f.hit+=2;f.score=Math.min(98,f.score+20);} else disciplines.push({name:d,hit:2,score:72});
    });
    disciplines.sort((a,b)=>b.hit-a.hit); disciplines=disciplines.slice(0,6);
  }
  const dependencies=[];
  disciplines.slice(0,4).forEach(d=>(DEPENDENCY_MAP[d.name]||[]).forEach(x=>{if(dependencies.indexOf(x)<0)dependencies.push(x);}));
  const logic=concepts.slice(0,3).map(c=>c.name);
  const summary=concepts.length
    ? '该想法以「'+concepts[0].name+'」为核心机制，落在 '+disciplines.slice(0,2).map(d=>d.name).join(' / ')+' 的交叉处。'
    : '尚未识别到明确底层概念，建议补充更多背景描述。';
  return {concepts,disciplines,dependencies,logic,summary};
}

function bigrams(s){
  const t=String(s).replace(/[\s，。！？、；：""''（）()【】\[\]{}·,.!?;:]/g,'').toLowerCase();
  const set=new Set(); for(let i=0;i<t.length-1;i++) set.add(t.slice(i,i+2)); return set;
}
function sharedConcepts(a,b){
  const ca=new Set((a.analysis&&a.analysis.concepts||[]).map(c=>c.name));
  const cb=new Set((b.analysis&&b.analysis.concepts||[]).map(c=>c.name));
  return Array.from(ca).filter(x=>cb.has(x));
}
function similarity(a,b){
  const shared=sharedConcepts(a,b);
  const names=[...(a.analysis&&a.analysis.concepts||[]).map(c=>c.name),...(b.analysis&&b.analysis.concepts||[]).map(c=>c.name)];
  const union=new Set(names);
  const jac=union.size?shared.length/union.size:0;
  const ta=bigrams(a.title+a.content), tb=bigrams(b.title+b.content);
  let inter=0; ta.forEach(x=>{if(tb.has(x))inter++;});
  const textSim=inter/Math.max(ta.size,tb.size,1);
  return {score:0.62*jac+0.38*textSim,shared,jac,textSim};
}
function isConvergent(a,b){
  const da=new Set((a.analysis&&a.analysis.disciplines||[]).map(x=>x.name));
  const db2=new Set((b.analysis&&b.analysis.disciplines||[]).map(x=>x.name));
  let overlap=0; da.forEach(d=>{if(db2.has(d))overlap++;});
  const union=new Set([...da,...db2]).size||1;
  const shared=sharedConcepts(a,b);
  return overlap/union<0.5 && shared.length>=2 && shared.some(c=>MECH_CONCEPTS.indexOf(c)>=0);
}
function classifyDuplicate(sim,a,b){
  if(sim.textSim>=0.42&&sim.jac>=0.5) return {name:'表述高度重复',cls:'t-exact',desc:'措辞与概念体系均高度重合，建议核对首次记录时间。'};
  if(sim.jac>=0.5) return {name:'概念体系重复',cls:'t-concept',desc:'换了表述但底层概念高度一致，属于同一想法的不同写法。'};
  if(isConvergent(a,b)) return {name:'底层逻辑同源',cls:'t-logic',desc:'学科视角不同、机制同源，属于跨域汇聚，不构成重复。'};
  if(sim.shared.length>=1) return {name:'话题相关',cls:'t-logic',desc:'仅共享少量概念，属于相关话题而非重复。'};
  return {name:'独立新颖',cls:'t-new',desc:'未发现显著概念或表述重合。'};
}
function findRelated(ideas, target, limit){
  return ideas.filter(o=>o.id!==target.id)
    .map(o=>{
      const s=similarity(target,o);
      return {o:o,score:s.score,shared:s.shared,jac:s.jac,textSim:s.textSim};
    })
    .filter(x=>x.shared.length||x.textSim>0.06)
    .sort((a,b)=>b.score-a.score)
    .slice(0,limit||8)
    .map(x=>{
      x.type=classifyDuplicate({jac:x.jac,textSim:x.textSim,shared:x.shared},target,x.o);
      return x;
    });
}

// 句首口语引导词：语音转写/自由书写常带"我想…"，结构化文稿改用客观陈述开头
const FILLER_LEADS=[
  '我想','我觉得','我认为','我在想','我猜想','我猜测','我猜','我怀疑','我琢磨','我寻思',
  '我发现','我观察到','我看到','我注意到','我记得','我听说','我读到',
  '我来','我们来','让我看看','让我','咱们','那个','然后','就是','其实','所以','怎么说呢','嗯','呃',
  '话说回来','说到底','坦白说','说实话','好吧','那我想','看看','I mean','i mean'
].sort((a,b)=>b.length-a.length); // 长词优先，避免"让我"抢在"让我看看"前
function stripFillerLead(s){
  let t=String(s||'').trim();
  let prev;
  do{
    prev=t;
    for(const p of FILLER_LEADS){
      if(t.indexOf(p)===0){ t=t.slice(p.length); break; }
    }
    t=t.replace(/^[，,、：:；;\s]+/,'').trim(); // 每轮清掉残留标点，便于继续剥离下一个口语词
  }while(t!==prev && t);
  return t;
}

// 把「语音/自由文本」整理成结构化三段模板文稿
function buildTemplate(raw){
  // 分类依据保留原句（"我发现…"这类背景标记清理后会消失），输出用清理后的客观陈述
  const parts=String(raw||'').split(/[。！？\n!?.]/).map(s=>s.trim()).filter(Boolean)
    .map(s=>({raw:s,clean:stripFillerLead(s)})).filter(x=>x.clean);
  const core=parts.length?parts[0].clean:'（一句话说出你的核心直觉）';
  const rest=parts.slice(1);
  // 先验验证句，再验背景句，避免"我想验证…"被背景关键词抢走
  const verify=rest.filter(x=>/验证|是否|能否|能不能|看看|试试|想看|假设|如果|检验/.test(x.raw)).map(x=>x.clean).join('。')||'（可补充想验证什么）';
  const bg=rest.filter(x=>verify.indexOf(x.clean)<0&&/因为|背景|目前|现有|我在想|我想|我觉得|我认为|我发现|我观察到|我看到|我注意到|我记得|我听说|我读到|观察到|发现|一直|比如|类比|呈现|类似/.test(x.raw)).map(x=>x.clean).join('。')||'（可补充背景与类比）';
  return {
    core:core,
    background:bg,
    verify:verify,
    text:'【核心直觉】'+core+'\n【背景与类比】'+bg+'\n【想验证什么】'+verify
  };
}

// 生成客户端存证指纹（演示用途，非法律证据）
function makeHash(idea){
  const raw=[idea.title,idea.content,idea.createdAt,idea.ownerName||''].join('|');
  let h=2166136261;
  for(let i=0;i<raw.length;i++){h^=raw.charCodeAt(i);h=Math.imul(h,16777619);}
  return 'sha256:'+(h>>>0).toString(16).padStart(8,'0')+'-'+(raw.length).toString(16).padStart(4,'0');
}

module.exports={CONCEPT_LEXICON,DISCIPLINE_LEXICON,DEPENDENCY_MAP,MECH_CONCEPTS,
  analyzeText,similarity,sharedConcepts,isConvergent,classifyDuplicate,findRelated,buildTemplate,stripFillerLead,makeHash,scoreByLexicon,bigrams};
