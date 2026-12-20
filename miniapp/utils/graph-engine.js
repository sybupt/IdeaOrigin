/* IdeaOrigin Canvas 2D 图谱渲染内核
 *
 * 负责：相机（世界↔屏幕）变换、单指拖拽 + 惯性、双指锚点缩放、点击/双击命中测试、
 *       LOD 分级渲染、知识迷雾环带、节点视觉差异编码、时间轴裁剪与焦点脉冲、静态快照。
 * 不依赖页面；由 components/graph-canvas 实例化并转发归一化后的触点坐标。
 */
const { ZONES } = require('./graph-layout');

const MIN_SCALE = 0.45;
const MAX_SCALE = 2.5;

const NODE_STYLE = {
  'mine-public':    { fill: '#4f46e5', stroke: '#ffffff', lineWidth: 2, badge: '' },
  'mine-private':   { fill: '#6d28d9', stroke: '#ddd6fe', lineWidth: 3, badge: '私', glow: '#a5f3fc' },
  'adopted':        { fill: '#0891b2', stroke: '#ffffff', lineWidth: 2, badge: '采' },
  'frontier-public':{ fill: 'rgba(255,255,255,0.78)', stroke: '#0891b2', lineWidth: 2, dash: [4, 3], badge: '' },
  'skeleton':       { fill: 'rgba(226,232,240,0.88)', stroke: '#7c3aed', lineWidth: 2, dash: [2, 3], badge: '?' },
  'bridge':         { fill: '#d97706', stroke: '#fde68a', lineWidth: 2, badge: '桥', diamond: true }
};
const EDGE_STYLE = {
  lineage:       { color: '#7c3aed', width: 2.2, dash: [] },
  inspired:      { color: '#059669', width: 2.0, dash: [4, 3] },
  link:          { color: '#0891b2', width: 2.0, dash: [6, 4] },
  'bridge-link': { color: '#d97706', width: 2.4, dash: [5, 3] },
  frontier:      { color: '#0891b2', width: 1.6, dash: [2, 4] },
  bridge:        { color: '#d97706', width: 2.2, dash: [3, 4] }
};

function kindOf(n){
  if(n.kind) return n.kind;
  const uid = n.uid || '';
  if(uid.indexOf('b:') === 0) return 'bridge';
  if(uid.indexOf('f:') === 0) return n.isSkeleton ? 'skeleton' : 'frontier-public';
  if(n.visibility === 'private') return 'mine-private';
  return 'mine-public';
}
function isDiamond(kind){ return kind === 'bridge'; }
function truncate(str, n){
  const s = String(str || '');
  return s.length > n ? s.slice(0, n) + '…' : s;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function roundRect(ctx, x, y, w, h, r){
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function createGraphEngine(opts){
  const canvas = opts.canvas;
  const ctx = opts.ctx;
  const width = opts.width;
  const height = opts.height;
  const callbacks = opts.callbacks || {};

  const camera = { x: 0, y: 0, scale: 1 };
  let layout = { nodes: [], edges: [], zones: ZONES };
  let timeline = { active: false, cursor: 0 };
  let focusUid = null;
  let dirty = false;
  let rafId = null;
  let paused = false;
  let destroyed = false;
  let velocity = { x: 0, y: 0 };
  let momentumActive = false;
  let dragging = false;
  let pinch = null;
  let lastTouch = null;
  const tap = { downTime: 0, downX: 0, downY: 0, moved: false, lastTapTime: 0, lastTapX: 0, lastTapY: 0 };

  function worldToScreen(wx, wy){
    return {
      x: (wx - camera.x) * camera.scale + width / 2,
      y: (wy - camera.y) * camera.scale + height / 2
    };
  }
  function screenToWorld(sx, sy){
    return {
      x: (sx - width / 2) / camera.scale + camera.x,
      y: (sy - height / 2) / camera.scale + camera.y
    };
  }

  function nodeVisible(n){
    if(!timeline.active) return true;
    if(n.firstSeenSeq == null) return false;
    return n.firstSeenSeq <= timeline.cursor;
  }
  function edgeVisible(e){
    if(!timeline.active) return true;
    if(e.firstSeenSeq != null && e.firstSeenSeq > timeline.cursor) return false;
    return true;
  }

  function setLayout(nextLayout, options){
    layout = nextLayout || { nodes: [], edges: [], zones: ZONES };
    if(!layout.zones) layout.zones = ZONES;
    if(options && options.resetTimeline){
      timeline = { active: false, cursor: 0 };
    }
    if(!options || options.fit !== false){ fitCamera(); }
    requestDraw();
  }

  function setTimelineCursor(cursor, active){
    timeline.active = active !== false && cursor != null;
    timeline.cursor = cursor == null ? 0 : cursor;
    requestDraw();
  }
  function disableTimeline(){
    timeline.active = false;
    timeline.cursor = 0;
    requestDraw();
  }
  function setFocus(uid){
    focusUid = uid || null;
    requestDraw();
  }

  function fitCamera(){
    const z = (layout && layout.zones) || ZONES;
    const pad = 30;
    // 以边界环 + 迷雾为基准计算视野（含全部节点）
    let minX = -(z.R_FRONTIER + pad), maxX = (z.R_FRONTIER + pad);
    let minY = -(z.R_FRONTIER + pad), maxY = (z.R_FRONTIER + pad);
    (layout.nodes || []).forEach(n => {
      if(!n.world) return;
      minX = Math.min(minX, n.world.x - n.r);
      maxX = Math.max(maxX, n.world.x + n.r);
      minY = Math.min(minY, n.world.y - n.r);
      maxY = Math.max(maxY, n.world.y + n.r);
    });
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const scale = clamp(Math.min(width / spanX, height / spanY) * 0.94, MIN_SCALE, MAX_SCALE);
    camera.scale = scale;
    camera.x = (minX + maxX) / 2;
    camera.y = (minY + maxY) / 2;
  }

  function requestDraw(){
    if(destroyed || paused) return;
    if(rafId != null) return;
    const raf = canvas && canvas.requestAnimationFrame;
    if(!raf){ draw(); return; }
    rafId = raf.call(canvas, () => { rafId = null; draw(); });
  }
  function pause(){ paused = true; rafId = null; }
  function resume(){ paused = false; requestDraw(); }

  function drawFog(){
    const z = layout.zones || ZONES;
    const R = z.R_FRONTIER + 55;
    const g = ctx.createRadialGradient(0, 0, z.R_CORE, 0, 0, R);
    g.addColorStop(0, 'rgba(238,242,255,0)');
    g.addColorStop(0.72, 'rgba(238,242,255,0.5)');
    g.addColorStop(1, 'rgba(224,231,255,0.85)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();
    // 迷雾边界虚线环
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(99,102,241,0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, z.R_FOG_OUT, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawEdges(){
    const nodeMap = {};
    layout.nodes.forEach(n => { nodeMap[n.uid] = n; });
    layout.edges.forEach(e => {
      if(!edgeVisible(e)) return;
      const a = nodeMap[e.a], b = nodeMap[e.b];
      if(!a || !b || !a.world || !b.world) return;
      if(!nodeVisible(a) || !nodeVisible(b)) return;
      const st = EDGE_STYLE[e.kind] || EDGE_STYLE.link;
      ctx.save();
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      ctx.globalAlpha = 0.85;
      if(st.dash && st.dash.length) ctx.setLineDash(st.dash);
      ctx.beginPath();
      ctx.moveTo(a.world.x, a.world.y);
      ctx.lineTo(b.world.x, b.world.y);
      ctx.stroke();
      ctx.restore();
      // 边标签：仅桥梁/关联在较高缩放显示，避免噪音
      const showLabel = e.label && (
        (camera.scale >= 1.35) ||
        (camera.scale >= 0.70 && (e.kind === 'bridge' || e.kind === 'bridge-link'))
      );
      if(showLabel){
        const mx = (a.world.x + b.world.x) / 2;
        const my = (a.world.y + b.world.y) / 2;
        ctx.save();
        ctx.font = '600 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const text = truncate(e.label, 8);
        const tw = (ctx.measureText ? ctx.measureText(text).width : text.length * 8) + 8;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        roundRect(ctx, mx - tw / 2, my - 7, tw, 14, 5);
        ctx.fill();
        ctx.fillStyle = st.color;
        ctx.fillText(text, mx, my);
        ctx.restore();
      }
    });
  }

  function drawPulse(n, baseR){
    if(!timeline.active) return;
    if(n.firstSeenSeq == null || n.firstSeenSeq !== timeline.cursor) return;
    const t = Date.now() / 1000;
    for(let k = 0; k < 2; k++){
      const phase = (t * 0.8 + k * 0.5) % 1;
      const rr = baseR + phase * 26;
      ctx.save();
      ctx.globalAlpha = (1 - phase) * 0.6;
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(n.world.x, n.world.y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawNodes(){
    const scale = camera.scale;
    layout.nodes.forEach(n => {
      if(!nodeVisible(n) || !n.world) return;
      const kind = kindOf(n);
      const st = NODE_STYLE[kind] || NODE_STYLE['mine-public'];
      const r = n.r || 18;
      // 骨架发现的私有节点附带浅青外光晕
      if(kind === 'mine-private' && n.skeletonDiscoverable){
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = st.glow || '#a5f3fc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(n.world.x, n.world.y, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // 选中/焦点静态描边
      if(focusUid && focusUid === n.uid){
        ctx.save();
        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(n.world.x, n.world.y, r + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      drawPulse(n, r);

      ctx.save();
      if(st.dash && st.dash.length) ctx.setLineDash(st.dash);
      ctx.fillStyle = st.fill;
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = st.lineWidth;
      if(isDiamond(kind)){
        const dr = r + 1;
        ctx.beginPath();
        ctx.moveTo(n.world.x, n.world.y - dr);
        ctx.lineTo(n.world.x + dr, n.world.y);
        ctx.lineTo(n.world.x, n.world.y + dr);
        ctx.lineTo(n.world.x - dr, n.world.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(n.world.x, n.world.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // 角标（隐私锁 / 骨架问号 / 采纳 / 桥梁）
      if(st.badge){
        const bx = n.world.x + r * 0.78;
        const by = n.world.y - r * 0.78;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, by, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = st.fill === 'rgba(255,255,255,0.78)' ? '#0891b2' : '#334155';
        ctx.font = '700 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(st.badge, bx, by + 0.5);
        ctx.restore();
      }

      // 节点标签（LOD 分级）
      let label = null;
      if(scale < 0.70){
        if(focusUid === n.uid || kind === 'bridge') label = truncate(n.title || n.label, 6);
      } else if(scale < 1.35){
        label = truncate(n.title || n.label || '', 6);
      } else {
        label = truncate(n.title || n.label || '', 12);
      }
      if(label){
        ctx.save();
        ctx.font = (scale < 0.70 ? '600 8px sans-serif' : '600 9px sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = (ctx.measureText ? ctx.measureText(label).width : label.length * 9) + 8;
        const ly = n.world.y + r + 9;
        ctx.fillStyle = 'rgba(255,255,255,0.86)';
        roundRect(ctx, n.world.x - tw / 2, ly - 7, tw, 14, 5);
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.fillText(label, n.world.x, ly);
        ctx.restore();
      }
    });
  }

  function draw(){
    if(destroyed) return;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.x, -camera.y);
    drawFog();
    drawEdges();
    drawNodes();
    ctx.restore();
    // 时间轴回放时持续刷新焦点脉冲
    if(timeline.active) requestDraw();
  }

  function hitTest(sx, sy){
    const w = screenToWorld(sx, sy);
    const hitR = 12 / camera.scale;
    // 优先级：桥梁(3) > 核心(2) > 边界(1)，同优先级取最近者
    const prio = n => {
      const k = kindOf(n);
      if(k === 'bridge') return 3;
      if(k === 'frontier-public' || k === 'skeleton') return 1;
      return 2;
    };
    let best = null, bestPrio = -1, bestD = Infinity;
    for(let i = 0; i < layout.nodes.length; i++){
      const n = layout.nodes[i];
      if(!nodeVisible(n) || !n.world) continue;
      const dx = w.x - n.world.x, dy = w.y - n.world.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if(d <= (n.r || 18) + hitR){
        const p = prio(n);
        if(p > bestPrio || (p === bestPrio && d < bestD)){
          best = n; bestPrio = p; bestD = d;
        }
      }
    }
    return best;
  }

  function animateCamera(target, ms){
    const start = { x: camera.x, y: camera.y, scale: camera.scale };
    const t0 = Date.now();
    const raf = canvas && canvas.requestAnimationFrame;
    const step = () => {
      if(destroyed) return;
      const p = Math.min(1, (Date.now() - t0) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      camera.x = start.x + (target.x - start.x) * e;
      camera.y = start.y + (target.y - start.y) * e;
      camera.scale = start.scale + (target.scale - start.scale) * e;
      draw();
      if(p < 1 && raf) raf.call(canvas, step);
    };
    if(raf) raf.call(canvas, step); else { camera.x = target.x; camera.y = target.y; camera.scale = target.scale; draw(); }
  }
  function focusAndZoom(node){
    const targetScale = clamp(Math.max(camera.scale, 1.6), MIN_SCALE, MAX_SCALE);
    animateCamera({ x: node.world.x, y: node.world.y, scale: targetScale }, 240);
  }

  function cancelMomentum(){ momentumActive = false; velocity = { x: 0, y: 0 }; }
  function startMomentum(){
    if(Math.hypot(velocity.x, velocity.y) < 0.3 / camera.scale) return;
    momentumActive = true;
    const raf = canvas && canvas.requestAnimationFrame;
    const step = () => {
      if(!momentumActive || destroyed) return;
      camera.x -= velocity.x;
      camera.y -= velocity.y;
      velocity.x *= 0.88;
      velocity.y *= 0.88;
      draw();
      if(Math.hypot(velocity.x, velocity.y) > 0.05 && raf) raf.call(canvas, step);
      else momentumActive = false;
    };
    if(raf) raf.call(canvas, step);
  }

  function initPinch(points){
    const a = points[0], b = points[1];
    const dist0 = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const anchorWorld = screenToWorld(mid.x, mid.y);
    return { dist0: dist0, scale0: camera.scale, anchorWorld: anchorWorld };
  }

  function onTouchStart(points){
    if(!points || !points.length) return;
    cancelMomentum();
    if(points.length === 1){
      dragging = true;
      tap.downTime = Date.now();
      tap.downX = points[0].x; tap.downY = points[0].y;
      tap.moved = false;
      lastTouch = { x: points[0].x, y: points[0].y };
      pinch = null;
    } else {
      dragging = false;
      pinch = initPinch(points);
    }
  }

  function onTouchMove(points){
    if(!points || !points.length) return;
    if(points.length >= 2){
      if(!pinch) pinch = initPinch(points);
      const a = points[0], b = points[1];
      const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const nextScale = clamp(pinch.scale0 * (dist / pinch.dist0), MIN_SCALE, MAX_SCALE);
      camera.scale = nextScale;
      camera.x = pinch.anchorWorld.x - (mid.x - width / 2) / nextScale;
      camera.y = pinch.anchorWorld.y - (mid.y - height / 2) / nextScale;
      requestDraw();
      return;
    }
    if(points.length === 1 && dragging && lastTouch){
      const p = points[0];
      const dx = p.x - lastTouch.x;
      const dy = p.y - lastTouch.y;
      if(!tap.moved && Math.hypot(p.x - tap.downX, p.y - tap.downY) > 8) tap.moved = true;
      if(tap.moved){
        camera.x -= dx / camera.scale;
        camera.y -= dy / camera.scale;
        velocity.x = dx / camera.scale;
        velocity.y = dy / camera.scale;
      }
      lastTouch = { x: p.x, y: p.y };
      requestDraw();
    }
  }

  function onTouchEnd(remaining){
    const rest = remaining || [];
    if(rest.length === 1){
      // 双指抬起一根，剩余手指继续拖拽
      pinch = null;
      dragging = true;
      tap.moved = true;
      lastTouch = { x: rest[0].x, y: rest[0].y };
      return;
    }
    if(rest.length >= 2){
      pinch = initPinch(rest);
      return;
    }
    if(pinch){ pinch = null; dragging = false; return; }
    dragging = false;
    if(tap.moved){
      startMomentum();
      return;
    }
    // 点击 / 双击判定
    const now = Date.now();
    const dt = now - tap.downTime;
    if(dt >= 260) return;
    const x = tap.downX, y = tap.downY;
    const node = hitTest(x, y);
    const isDouble = (now - tap.lastTapTime) < 280 && Math.hypot(x - tap.lastTapX, y - tap.lastTapY) < 20;
    if(isDouble){
      tap.lastTapTime = 0;
      if(node) focusAndZoom(node);
      else { fitCamera(); requestDraw(); if(callbacks.onBackgroundDoubleTap) callbacks.onBackgroundDoubleTap(); }
      return;
    }
    tap.lastTapTime = now; tap.lastTapX = x; tap.lastTapY = y;
    if(node){ if(callbacks.onSelectNode) callbacks.onSelectNode(node); }
    else { if(callbacks.onBackgroundTap) callbacks.onBackgroundTap(); }
  }

  function destroy(){
    destroyed = true;
    momentumActive = false;
    rafId = null;
  }

  return {
    setLayout, setTimelineCursor, disableTimeline, setFocus,
    onTouchStart, onTouchMove, onTouchEnd,
    requestDraw, draw, fitCamera, hitTest, focusAndZoom, pause, resume, destroy,
    worldToScreen, screenToWorld,
    getCamera: () => ({ x: camera.x, y: camera.y, scale: camera.scale }),
    setCamera: c => { if(c){ camera.x = c.x; camera.y = c.y; camera.scale = c.scale; requestDraw(); } }
  };
}

// 静态快照：按 bounding-box 自适应居中绘制到任意 rect（供演进报告海报复用）
function renderStaticSnapshot(ctx, rect, layout, options){
  const opts = options || {};
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.fillStyle = opts.background || '#f8fafc';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  const nodes = (layout && layout.nodes) || [];
  if(!nodes.length){ ctx.restore(); return; }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  nodes.forEach(n => {
    if(!n.world) return;
    minX = Math.min(minX, n.world.x - n.r);
    maxX = Math.max(maxX, n.world.x + n.r);
    minY = Math.min(minY, n.world.y - n.r);
    maxY = Math.max(maxY, n.world.y + n.r);
  });
  const spanX = Math.max(1, maxX - minX), spanY = Math.max(1, maxY - minY);
  const pad = 24;
  const scale = Math.min((rect.w - pad * 2) / spanX, (rect.h - pad * 2) / spanY);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const tx = rect.x + rect.w / 2, ty = rect.y + rect.h / 2;

  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  const nodeMap = {};
  nodes.forEach(n => { nodeMap[n.uid] = n; });
  const edges = (layout && layout.edges) || [];
  edges.forEach(e => {
    const a = nodeMap[e.a], b = nodeMap[e.b];
    if(!a || !b || !a.world || !b.world) return;
    const st = EDGE_STYLE[e.kind] || EDGE_STYLE.link;
    ctx.save();
    ctx.strokeStyle = st.color;
    ctx.lineWidth = st.width / Math.max(scale, 0.4);
    if(st.dash && st.dash.length) ctx.setLineDash(st.dash);
    ctx.beginPath();
    ctx.moveTo(a.world.x, a.world.y);
    ctx.lineTo(b.world.x, b.world.y);
    ctx.stroke();
    ctx.restore();
  });
  nodes.forEach(n => {
    if(!n.world) return;
    const kind = kindOf(n);
    const st = NODE_STYLE[kind] || NODE_STYLE['mine-public'];
    const r = n.r || 18;
    ctx.save();
    if(st.dash && st.dash.length) ctx.setLineDash(st.dash);
    ctx.fillStyle = st.fill;
    ctx.strokeStyle = st.stroke;
    ctx.lineWidth = st.lineWidth;
    if(isDiamond(kind)){
      const dr = r + 1;
      ctx.beginPath();
      ctx.moveTo(n.world.x, n.world.y - dr);
      ctx.lineTo(n.world.x + dr, n.world.y);
      ctx.lineTo(n.world.x, n.world.y + dr);
      ctx.lineTo(n.world.x - dr, n.world.y);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(n.world.x, n.world.y, r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  });
  ctx.restore();
  ctx.restore();
}

module.exports = { createGraphEngine, renderStaticSnapshot, NODE_STYLE, EDGE_STYLE, kindOf, MIN_SCALE, MAX_SCALE };
