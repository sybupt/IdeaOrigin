/* IdeaOrigin 语义分析引擎：解析科学概念、学科依赖、底层逻辑，并做查重与跨域汇聚判定 */

const CONCEPT_LEXICON = {
  // —— 原有 12 个科学/机制概念（向后兼容）——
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
  '信息传播': ['传播','扩散','舆情','传染','级联','影响'],
  // —— 新增 16 个高校/科研高频概念（当代表达与方法论）——
  '多模态融合': ['多模态','跨模态','模态融合','视觉','语音','图文对齐','文本对齐'],
  '知识图谱': ['知识图谱','实体关系','关系抽取','三元组','知识表示','本体','图谱构建'],
  '强化学习': ['强化学习','奖励函数','策略梯度','智能体','Q学习','马尔可夫','探索与利用'],
  '因果推断': ['因果','因果推断','干预效应','反事实','混杂因素','因果图','do算子'],
  '人机交互': ['人机交互','交互设计','界面','用户体验','可用性','交互反馈','HCI'],
  '可解释性': ['可解释','可解释性','解释性','显著性','归因','黑箱','透明度'],
  '边缘计算': ['边缘计算','端侧','低时延','分布式部署','边缘节点','端边云','近端推理'],
  '数字孪生': ['数字孪生','孪生','虚实映射','虚实','物理实体','镜像模型'],
  '隐私计算': ['隐私计算','联邦学习','安全多方','同态加密','差分隐私','隐私保护','加密计算'],
  '仿生设计': ['仿生','仿生设计','生物启发','自然启发','拟态','形态仿生'],
  '可持续发展': ['可持续','绿色','低碳','环保','碳中和','循环利用','能源消耗'],
  '认知负荷': ['认知负荷','认知科学','注意力分配','学习负荷','人因','工作记忆','认知能力'],
  '博弈激励': ['激励机制','机制设计','拍卖','定价','激励相容','补贴','激励策略'],
  '动态规划': ['动态规划','最短路径','贝尔曼','状态转移','最优子结构','递推方程'],
  '仿真建模': ['仿真','建模','数值模拟','蒙特卡洛','离散事件','有限元','仿真试验'],
  '实证评测': ['实证','实证研究','评测','消融实验','基线','基准测试','对照实验','数据集']
};
const DISCIPLINE_LEXICON = {
  // —— 原有 8 大学科（向后兼容）——
  '数学': ['证明','定理','拓扑','流形','方程','概率','统计','代数','几何','优化','矩阵','同调'],
  '物理': ['量子','熵','黑洞','能量','场','粒子','相对论','热力学','波','光','流体','力学'],
  '化学': ['分子','反应','催化剂','化学','化合物','化学键','合成','溶剂'],
  '生物': ['基因','细胞','蛋白','生物','进化','神经','酶','DNA','代谢','蚁群'],
  '医学': ['肿瘤','疾病','临床','药物','诊断','治疗','患者','经络','病理'],
  '计算机/AI': ['算法','网络','模型','学习','数据','向量','注意力','压缩','路由','智能体'],
  '材料': ['材料','电池','太阳能','晶体','纳米','薄膜','半导体'],
  '社会科学': ['社交','舆情','市场','社会','群体','经济','传播','行为'],
  // —— 新增 4 大学科（覆盖文理医工设计经管）——
  '电子/自动化': ['电路','电子','传感器','自动化','嵌入式','单片机','信号处理','电机','电力','滤波'],
  '机械/制造': ['机械','制造','加工','机构','机床','装配','齿轮','铸造','增材','3D打印'],
  '设计/艺术': ['艺术','美学','视觉','构图','创意','色彩','排版','插画','形态','造型'],
  '经管/金融': ['金融','管理','商业','成本','投资','供应链','运营','营销','财务','商业模型']
};
const DEPENDENCY_MAP = {
  '数学':['拓扑学','优化理论','概率统计'], '物理':['统计力学','热力学','场论'],
  '化学':['分子动力学','反应动力学'], '生物':['分子生物学','进化论'],
  '医学':['病理生理学','药理学'], '计算机/AI':['图论','复杂性理论'],
  '材料':['固体物理','材料化学'], '社会科学':['复杂网络','行为科学'],
  '电子/自动化':['信号与系统','控制理论','电路分析'], '机械/制造':['理论力学','材料力学','制造工艺'],
  '设计/艺术':['设计理论','人机工程学','视觉传达'], '经管/金融':['计量经济','运筹学','组织行为学']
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

// ---- 标准纯 JS SHA-256（无外部依赖，输出 64 位小写十六进制）----
const SHA256_K = [
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
];
function rotr(x, n){ return ((x >>> n) | (x << (32 - n))) >>> 0; }
function utf8Bytes(str){
  const out = [];
  for(let i = 0; i < str.length; i++){
    let c = str.charCodeAt(i);
    if(c < 0x80){ out.push(c); }
    else if(c < 0x800){ out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
    else if(c >= 0xd800 && c <= 0xdbff && i + 1 < str.length){
      const c2 = str.charCodeAt(i + 1);
      if(c2 >= 0xdc00 && c2 <= 0xdfff){
        c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        i++;
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}
function sha256Hex(input){
  const msg = utf8Bytes(String(input == null ? '' : input));
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while(msg.length % 64 !== 56) msg.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  msg.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
  msg.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);
  const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const w = new Array(64);
  for(let off = 0; off < msg.length; off += 64){
    for(let i = 0; i < 16; i++){
      w[i] = (((msg[off + i*4] << 24) | (msg[off + i*4 + 1] << 16) | (msg[off + i*4 + 2] << 8) | msg[off + i*4 + 3]) >>> 0);
    }
    for(let i = 16; i < 64; i++){
      const s0 = (rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >>> 3)) >>> 0;
      const s1 = (rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >>> 10)) >>> 0;
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for(let i = 0; i < 64; i++){
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ ((~e) & g)) >>> 0;
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map(x => ('00000000' + (x >>> 0).toString(16)).slice(-8)).join('');
}

// 生成客户端存证指纹：标准 SHA-256，输出 sha256:<64位hex>（非法律证据）
function makeHash(idea){
  const raw=[idea.title,idea.content,idea.createdAt,idea.ownerName||''].join('|');
  return 'sha256:'+sha256Hex(raw);
}

// 判断指纹是否为旧版 FNV-1a 演示格式（sha256:xxxxxxxx-xxxx），仅用于展示兼容
function isLegacyHash(hash){
  return /^sha256:[0-9a-f]{8}-[0-9a-f]{4}$/.test(String(hash || ''));
}

module.exports={CONCEPT_LEXICON,DISCIPLINE_LEXICON,DEPENDENCY_MAP,MECH_CONCEPTS,
  analyzeText,similarity,sharedConcepts,isConvergent,classifyDuplicate,findRelated,buildTemplate,stripFillerLead,makeHash,isLegacyHash,sha256Hex,scoreByLexicon,bigrams};
