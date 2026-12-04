/* IdeaOrigin 语义分析引擎（服务端权威版本，与前端原型词典保持一致） */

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
  for(const [name,words] of Object.entries(lex)){
    let hit=0; for(const w of words) if(text.includes(w)) hit++;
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
  disciplines.slice(0,4).forEach(d=>(DEPENDENCY_MAP[d.name]||[]).forEach(x=>{if(!dependencies.includes(x))dependencies.push(x);}));
  const logic=concepts.slice(0,3).map(c=>c.name);
  const summary=concepts.length
    ? `该想法以「${concepts[0].name}」为核心机制，落在 ${disciplines.slice(0,2).map(d=>d.name).join(' / ')} 的交叉处。`
    : '尚未识别到明确底层概念，建议补充更多背景描述。';
  return {concepts,disciplines,dependencies,logic,summary};
}

function bigrams(s){
  const t=String(s).replace(/[\s，。！？、；：""''（）()【】\[\]{}·,.!?;:]/g,'').toLowerCase();
  const set=new Set(); for(let i=0;i<t.length-1;i++) set.add(t.slice(i,i+2)); return set;
}
function sharedConcepts(a,b){
  const ca=new Set((a.analysis?.concepts||[]).map(c=>c.name));
  const cb=new Set((b.analysis?.concepts||[]).map(c=>c.name));
  return [...ca].filter(x=>cb.has(x));
}
function similarity(a,b){
  const shared=sharedConcepts(a,b);
  const names=[...(a.analysis?.concepts||[]).map(c=>c.name),...(b.analysis?.concepts||[]).map(c=>c.name)];
  const union=new Set(names);
  const jac=union.size?shared.length/union.size:0;
  const ta=bigrams(a.title+a.content), tb=bigrams(b.title+b.content);
  let inter=0; ta.forEach(x=>{if(tb.has(x))inter++;});
  const textSim=inter/Math.max(ta.size,tb.size,1);
  return {score:0.62*jac+0.38*textSim,shared,jac,textSim};
}
function isConvergent(a,b){
  const da=new Set((a.analysis?.disciplines||[]).map(x=>x.name));
  const db2=new Set((b.analysis?.disciplines||[]).map(x=>x.name));
  let overlap=0; da.forEach(d=>{if(db2.has(d))overlap++;});
  const union=new Set([...da,...db2]).size||1;
  const shared=sharedConcepts(a,b);
  return overlap/union<0.5 && shared.length>=2 && shared.some(c=>MECH_CONCEPTS.includes(c));
}
function classifyDuplicate(sim,a,b){
  if(sim.textSim>=0.42&&sim.jac>=0.5) return {name:'表述高度重复',cls:'t-exact',desc:'措辞与概念体系均高度重合，建议核对首次提出时间。'};
  if(sim.jac>=0.5) return {name:'概念体系重复',cls:'t-concept',desc:'换了表述但底层概念高度一致，属于“同一想法的不同写法”。'};
  if(isConvergent(a,b)) return {name:'底层逻辑同源',cls:'t-logic',desc:'学科视角不同、机制同源，属于跨域汇聚，不构成重复。'};
  if(sim.shared.length>=1) return {name:'话题相关',cls:'t-logic',desc:'仅共享少量概念，属于相关话题而非重复。'};
  return {name:'独立新颖',cls:'t-new',desc:'未发现显著概念或表述重合。'};
}
function findRelated(ideas, target, limit){
  return ideas.filter(o=>o.id!==target.id)
    .map(o=>({o,...similarity(target,o)}))
    .filter(x=>x.shared.length||x.textSim>0.06)
    .sort((a,b)=>b.score-a.score)
    .slice(0,limit||8)
    .map(x=>({...x, type:classifyDuplicate(x,target,x.o)}));
}

module.exports={CONCEPT_LEXICON,DISCIPLINE_LEXICON,DEPENDENCY_MAP,MECH_CONCEPTS,
  analyzeText,similarity,sharedConcepts,isConvergent,classifyDuplicate,findRelated,bigrams};
