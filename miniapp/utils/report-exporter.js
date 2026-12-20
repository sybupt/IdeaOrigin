/* IdeaOrigin 毕设过程性原创证据链导出
 *
 *  - buildTimelineEvents: 由 myIdeas + myGraphLinks 生成按时间升序的演化事件流
 *  - buildMarkdownReport: 生成 YAML Frontmatter + Mermaid 血缘/启发图 + 存证表的 Markdown
 *  - drawPoster / exportPosterImage: 离屏 Canvas 演进报告长图（页眉 + 全景快照 + 里程碑 + 合规声明）
 *  - exportMarkdownReport: 写入本地用户目录并 shareFileMessage 转发，低版本降级剪贴板
 *
 * 纯函数（事件流 / Markdown）不依赖 wx，可在 Node 直接单测。
 */
const { renderStaticSnapshot } = require('./graph-engine');

const REL_BADGE = { root: '主线萌芽', revision: '更正分支', continuation: '延续推进', fork: '平行探索' };
const REL_EVENT = { root: 'root', revision: 'revision', continuation: 'continuation', fork: 'fork' };

function pad2(n){ return (n < 10 ? '0' : '') + n; }
function timeTextUTC(iso){
  const d = new Date(iso);
  if(isNaN(d.getTime())) return '';
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) +
    ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ' UTC';
}
function dateOnly(iso){
  const d = new Date(iso);
  if(isNaN(d.getTime())) return '';
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
}
function names(list){
  return (list || []).map(x => (typeof x === 'string' ? x : (x && x.name))).filter(Boolean);
}

function eventFromIdea(idea){
  const rel = idea.relation || 'root';
  return {
    time: idea.createdAt,
    timeText: timeTextUTC(idea.createdAt),
    eventType: REL_EVENT[rel] || 'root',
    badgeText: REL_BADGE[rel] || '记录',
    nodeId: idea.id,
    parentId: idea.parentId != null ? idea.parentId : null,
    inspiredById: idea.inspiredById != null ? idea.inspiredById : null,
    title: idea.title || '',
    visibility: idea.visibility === 'private' ? 'private' : 'public',
    skeletonDiscoverable: !!idea.skeletonDiscoverable,
    hash: idea.hash || '',
    concepts: names(idea.analysis && idea.analysis.concepts).join('、'),
    disciplines: names(idea.analysis && idea.analysis.disciplines).join('、'),
    detailDesc: '归档至【' + (idea.projectTag || '未分类') + '】',
    projectTag: idea.projectTag || ''
  };
}
function eventFromLink(link){
  const isBridge = link.linkType === 'bridge_adopt';
  return {
    time: link.createdAt,
    timeText: timeTextUTC(link.createdAt),
    eventType: isBridge ? 'adopt_bridge' : 'adopt_frontier',
    badgeText: isBridge ? '桥梁采纳' : '边界启发',
    nodeId: link.targetIdeaId,
    parentId: null,
    inspiredById: link.sourceIdeaId,
    title: link.reason || (isBridge ? '采纳结构洞桥梁' : '采纳边界节点'),
    visibility: 'public',
    skeletonDiscoverable: false,
    hash: '',
    concepts: '',
    disciplines: '',
    detailDesc: link.reason || '',
    projectTag: '',
    isLinkEvent: true
  };
}

// 演化事件流：时间升序，seq 从 1 递增
function buildTimelineEvents(ideas, links, options){
  const opts = options || {};
  const tagFilter = opts.projectTag || '';
  const matchedIdeas = tagFilter
    ? (ideas || []).filter(i => (i.projectTag || '') === tagFilter)
    : (ideas || []).slice();
  const matchedIdSet = new Set(matchedIdeas.map(i => String(i.id)));
  const events = matchedIdeas.map(eventFromIdea);
  (links || []).forEach(l => {
    if(!l || (l.linkType !== 'frontier_adopt' && l.linkType !== 'bridge_adopt')) return;
    // 按课题筛选时，仅保留起点属于当前课题的采纳事件
    if(tagFilter && !matchedIdSet.has(String(l.sourceIdeaId))) return;
    events.push(eventFromLink(l));
  });
  events.sort((a, b) => new Date(a.time) - new Date(b.time));
  events.forEach((e, i) => { e.seq = i + 1; });
  return events;
}

function mdEscape(text){
  return String(text == null ? '' : text).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

// 结构化 Markdown 过程档案
function buildMarkdownReport(params){
  const p = params || {};
  const events = p.events || [];
  const author = p.userName || '探索者';
  const projectTag = p.projectTag || '全部记录';
  const exportedAt = p.exportedAt || new Date().toISOString();
  const spanStart = events.length ? events[0].time : null;
  const spanEnd = events.length ? events[events.length - 1].time : null;

  const lines = [];
  lines.push('---');
  lines.push('title: "IdeaOrigin 灵感演化与首次记录过程档案"');
  lines.push('author: "' + mdEscape(author) + '"');
  lines.push('project: "' + mdEscape(projectTag) + '"');
  lines.push('exported_at: "' + exportedAt + '"');
  lines.push('node_count: ' + events.length);
  if(spanStart) lines.push('span_start: "' + spanStart + '"');
  if(spanEnd) lines.push('span_end: "' + spanEnd + '"');
  lines.push('---');
  lines.push('');
  lines.push('# IdeaOrigin 灵感演化与首次记录过程档案');
  lines.push('');
  lines.push('- **探索者**：' + author);
  lines.push('- **课题 / 标签**：' + projectTag);
  lines.push('- **导出时间（UTC）**：' + timeTextUTC(exportedAt));
  lines.push('- **记录总数**：' + events.length);
  if(spanStart) lines.push('- **时间跨度**：' + timeTextUTC(spanStart) + ' → ' + timeTextUTC(spanEnd));
  lines.push('');
  lines.push('## 一、血缘与启发关系图（Mermaid）');
  lines.push('');
  lines.push('```mermaid');
  lines.push('flowchart TD');
  const seqByNodeId = {};
  events.forEach(e => { if(e.nodeId != null && seqByNodeId[String(e.nodeId)] == null) seqByNodeId[String(e.nodeId)] = e.seq; });
  events.forEach(e => {
    const label = mdEscape((e.seq + '. ' + (e.title || '未命名')).slice(0, 26));
    lines.push('  N' + e.seq + '["' + label + '"]');
  });
  events.forEach(e => {
    if(e.parentId != null && seqByNodeId[String(e.parentId)] != null){
      lines.push('  N' + seqByNodeId[String(e.parentId)] + ' --> N' + e.seq);
    }
    if(e.inspiredById != null){
      const src = seqByNodeId[String(e.inspiredById)];
      if(src != null) lines.push('  N' + src + ' -. 跨界启发 .-> N' + e.seq);
      else lines.push('  E' + e.inspiredById + '["外部节点 #' + e.inspiredById + '"] -. 跨界启发 .-> N' + e.seq);
    }
  });
  lines.push('```');
  lines.push('');
  lines.push('## 二、时间轴存证表');
  lines.push('');
  lines.push('| 序号 | 首次记录时间（UTC） | 类型 | 可见性 | 标题 | 概念 / 学科 | 内容指纹 |');
  lines.push('| ---- | ------------------- | ---- | ------ | ---- | ---------- | -------- |');
  events.forEach(e => {
    const vis = e.visibility === 'private'
      ? (e.skeletonDiscoverable ? '🔒 私有·骨架可发现' : '🔒 私有')
      : '🌍 公开';
    const cs = [e.concepts, e.disciplines].filter(Boolean).join(' / ') || '—';
    lines.push('| ' + e.seq + ' | ' + mdEscape(e.timeText) + ' | ' + mdEscape(e.badgeText) + ' | ' + vis +
      ' | ' + mdEscape(e.title) + ' | ' + mdEscape(cs) + ' | ' + (e.hash ? '`' + mdEscape(e.hash) + '`' : '—') + ' |');
  });
  lines.push('');
  lines.push('## 三、口径说明');
  lines.push('');
  lines.push('> 本档案由 IdeaOrigin 小程序在端侧导出。通过 SHA-256 内容指纹与首次记录时间，证明相应内容在该时刻已存在且未被篡改，用于辅助过程性原创展示；不等同于法定可信时间戳、公证或权属证明。');
  lines.push('');
  lines.push('参考来源：IdeaOrigin · 灵感首次记录与关联平台（https://github.com/sybupt/IdeaOrigin）');
  lines.push('');
  return lines.join('\n');
}

// ---------------------------------------------------------------- 演进报告长图
function posterHeight(milestoneCount){
  const count = Math.min(milestoneCount || 0, 30);
  return 660 + count * 136 + 150;
}

function wrapText(ctx, text, maxWidth){
  const s = String(text || '');
  const lines = [];
  let cur = '';
  for(let i = 0; i < s.length; i++){
    const ch = s[i];
    const test = cur + ch;
    const w = ctx.measureText ? ctx.measureText(test).width : test.length * 12;
    if(w > maxWidth && cur){ lines.push(cur); cur = ch; }
    else cur = test;
  }
  if(cur) lines.push(cur);
  return lines.length ? lines : [''];
}

function drawPoster(ctx, params){
  const p = params || {};
  const width = p.width || 750;
  const height = p.height || posterHeight((p.events || []).length);
  const events = (p.events || []).slice(0, 30);
  const meta = p.meta || {};
  const layout = p.layout || null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // ---- 页眉 (180) ----
  const hg = ctx.createLinearGradient(0, 0, width, 180);
  hg.addColorStop(0, '#4f46e5');
  hg.addColorStop(1, '#7c3aed');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, width, 180);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 34px sans-serif';
  ctx.fillText('IdeaOrigin · 灵感演化与首次记录报告', 32, 62);
  ctx.font = '500 20px sans-serif';
  ctx.globalAlpha = 0.92;
  ctx.fillText('探索者：' + (meta.userName || '探索者') + '    课题：' + (meta.projectTag || '全部记录'), 32, 100);
  if(meta.timeRangeText) ctx.fillText('时间跨度：' + meta.timeRangeText, 32, 130);
  ctx.font = '600 20px sans-serif';
  const mText = '节点 ' + (meta.nodeCount != null ? meta.nodeCount : events.length) +
    '  ·  分支 ' + (meta.branchCount != null ? meta.branchCount : 0) +
    '  ·  跨界启发 ' + (meta.inspireCount != null ? meta.inspireCount : 0);
  ctx.fillText(mText, 32, 160);
  ctx.globalAlpha = 1;

  // ---- 图谱演进全景快照 (180 -> 620, 高 440) ----
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(24, 198, width - 48, 422);
  ctx.strokeStyle = '#e8ecf3';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 198, width - 48, 422);
  if(layout && layout.nodes && layout.nodes.length){
    renderStaticSnapshot(ctx, { x: 28, y: 202, w: width - 56, h: 414 }, layout, { background: '#ffffff' });
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('暂无图谱快照', width / 2, 420);
    ctx.textAlign = 'left';
  }

  // ---- 里程碑时间轴 ----
  let y = 660;
  if(events.length > 1){
    ctx.strokeStyle = '#c7d2fe';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(56, y);
    ctx.lineTo(56, y + (events.length - 1) * 136);
    ctx.stroke();
  }

  events.forEach((e, idx) => {
    const cy = y + idx * 136;
    // 节点圆点
    ctx.save();
    ctx.fillStyle = '#4f46e5';
    ctx.beginPath();
    ctx.arc(56, cy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(e.seq || (idx + 1)), 56, cy + 1);
    ctx.restore();

    // 右侧文字
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#475569';
    ctx.font = '600 18px sans-serif';
    const vis = e.visibility === 'private'
      ? (e.skeletonDiscoverable ? '🔒私有·骨架' : '🔒私有') : '🌍公开';
    ctx.fillText('#' + (e.seq || (idx + 1)) + ' · ' + e.timeText + ' · ' + e.badgeText + ' · ' + vis, 92, cy - 6);
    ctx.fillStyle = '#1e293b';
    ctx.font = '700 22px sans-serif';
    const titleLines = wrapText(ctx, e.title || '未命名', width - 92 - 32).slice(0, 2);
    titleLines.forEach((ln, i) => ctx.fillText(ln, 92, cy + 24 + i * 26));
    ctx.fillStyle = '#64748b';
    ctx.font = '400 15px sans-serif';
    const hashText = e.hash ? ('指纹：' + e.hash) : '指纹：—';
    const hashLines = wrapText(ctx, hashText, width - 92 - 32).slice(0, 1);
    hashLines.forEach(ln => ctx.fillText(ln, 92, cy + 24 + titleLines.length * 26 + 4));
  });

  // ---- 合规声明页脚 (高 150) ----
  const fy = 660 + events.length * 136;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, fy, width, 150);
  ctx.fillStyle = '#64748b';
  ctx.font = '400 16px sans-serif';
  const footLines = [
    '报告生成（UTC）：' + timeTextUTC(new Date().toISOString()),
    '口径说明：记录与指纹证明内容在该时刻已存在且未被篡改，用于辅助过程性原创展示，',
    '不等同于法定可信时间戳、公证或权属证明。完整记录请导出 Markdown 过程档案。'
  ];
  footLines.forEach((ln, i) => ctx.fillText(ln, 32, fy + 42 + i * 26));
  return height;
}

// 将离屏 canvas 导出为临时图片
function canvasToTempFile(canvasNode, width, height){
  return new Promise((resolve, reject) => {
    wx.canvasToTempFilePath({
      canvas: canvasNode,
      fileType: 'png',
      quality: 1,
      destWidth: width,
      destHeight: height,
      success: res => resolve(res.tempFilePath),
      fail: err => reject(err)
    });
  });
}

// 保存临时图片到相册（自动处理授权拒绝并引导设置）
function saveImageToAlbum(tempFilePath){
  return new Promise((resolve, reject) => {
    wx.saveImageToPhotosAlbum({
      filePath: tempFilePath,
      success: () => resolve(true),
      fail: err => {
        const msg = (err && err.errMsg) || '';
        if(/auth|deny|denied|permission/i.test(msg)){
          wx.showModal({
            title: '需要相册权限',
            content: '请在设置中开启「保存到相册」权限后重试。',
            confirmText: '去设置', cancelText: '取消',
            success: r => {
              if(r.confirm && wx.openSetting){
                wx.openSetting({ complete: () => resolve(false) });
              } else resolve(false);
            }
          });
        } else {
          reject(err);
        }
      }
    });
  });
}

// 导出 Markdown：写本地文件并 shareFileMessage 转发，低版本降级剪贴板
async function exportMarkdownReport(params){
  const p = params || {};
  const markdown = p.markdown || '';
  const fileName = (p.fileName || 'IdeaOrigin_report').replace(/[\\\/:*?"<>|\s]+/g, '_') + '.md';
  if(typeof wx === 'undefined'){
    return { shared: false, copied: false, markdown: markdown };
  }
  const canShareFile = typeof wx.shareFileMessage === 'function' &&
    wx.getFileSystemManager && wx.env && wx.env.USER_DATA_PATH;
  if(canShareFile){
    try {
      const filePath = wx.env.USER_DATA_PATH + '/' + fileName;
      const fs = wx.getFileSystemManager();
      fs.writeFileSync(filePath, markdown, 'utf8');
      await new Promise((resolve, reject) => {
        wx.shareFileMessage({ filePath: filePath, fileName: fileName, success: resolve, fail: reject });
      });
      return { shared: true, copied: false, filePath: filePath };
    } catch(e){
      // 降级剪贴板
    }
  }
  try {
    await new Promise((resolve, reject) => {
      wx.setClipboardData({ data: markdown, success: resolve, fail: reject });
    });
    return { shared: false, copied: true };
  } catch(e){
    return { shared: false, copied: false };
  }
}

module.exports = {
  buildTimelineEvents,
  buildMarkdownReport,
  posterHeight,
  drawPoster,
  canvasToTempFile,
  saveImageToAlbum,
  exportMarkdownReport,
  timeTextUTC,
  dateOnly
};
