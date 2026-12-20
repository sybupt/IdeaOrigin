# IdeaOrigin 微信小程序：可缩放私人知识图谱、可见性控制与演化探索实现方案

> 本文档面向 `IdeaOrigin/miniapp/` 的下一阶段演进，针对**在校大学生灵感记录、科研探索与毕业设计全过程追踪**场景，给出以下四个核心特性的细粒度工程实现设计：
>
> 0. **笔记可见性控制（`public` / `private` + 可选骨架盲盒发现）**
> 1. **Canvas 2D 可缩放私人知识图谱 + 「知识迷雾（Fog of War）+ 骨架盲盒」边界探索**
> 2. **「结构洞（Structural Hole）桥梁推荐」算法与交互**
> 3. **「图谱 × 演化时间轴」双模态回放与毕设过程性原创证据链导出**

---

## 一、总体架构与能力闭环

### 1.1 业务闭环设计

```text
[秒录发布 (capture)]
  ├─ 选择可见性：public(公开) / private(私有)
  ├─ 若 private：可选开启「允许以概念骨架参与图谱迷雾匹配」
  └─ 可选课题标签（如：毕业设计 / 课程探索 / 竞赛）
           │
           ▼
[可缩放私人知识图谱 (graph - Canvas 2D)]
  ├─ 中心区：我的全部节点（公开 + 私有）+ 血缘分支连线
  ├─ 迷雾边界带：外部 public 节点（可直接预览/点亮）+ 外部骨架盲盒（仅露概念，需握手解锁）
  ├─ 结构洞检测：自动发现私人图谱中未连通的孤岛簇，在空白处推送「桥梁节点」
  └─ 一键采纳 → 写入 graph_links 或带 inspired_by_id 跳转秒录衍生新分支
           │
           ▼
[演化时间轴模式 & 毕设证据链导出]
  ├─ 时间滑块回放：还原「灵感萌芽 → 边界启发 → 分支修正 → 毕设成形」全过程
  └─ 导出长图报告（Canvas 导出相册）+ Markdown 过程清单（转发微信文件助手）
```

### 1.2 系统分层升级图

```mermaid
flowchart TD
    subgraph UI["页面与组件层 (pages/ & components/)"]
        Capture["pages/capture<br/>新增：可见性选择 / 骨架发现开关 / 课题标签 / 启发来源"]
        GraphPage["pages/graph<br/>模式切换：探索模式 ↔ 演化回放模式"]
        GraphCanvas["components/graph-canvas<br/>Canvas 2D 渲染 / 缩放拖拽 / 命中测试 / 迷雾绘制"]
        NodeDrawer["components/node-drawer<br/>节点详情 / 骨架盲盒预览 / 采纳与握手操作"]
        TimelineBar["components/timeline-bar<br/>时间滑块 / 播放控制 / 阶段摘要 / 导出入口"]
        MinePage["pages/mine<br/>新增：私有筛选 / 私有转公开 / 握手消息收件箱"]
    end

    subgraph Engine["端侧图谱与算法引擎 (utils/)"]
        GraphEngine["utils/graph-engine.js<br/>Canvas 2D 视口矩阵 / LOD / 动画 / 命中检测"]
        GraphLayout["utils/graph-layout.js<br/>同心分区布局（核心区 + 迷雾环 + 桥梁位）"]
        FrontierMatcher["utils/frontier-matcher.js<br/>边界筛选 / 结构洞检测 / 桥梁评分算法"]
        ReportExporter["utils/report-exporter.js<br/>离屏长图海报绘制 + Markdown 文件导出"]
        Analysis["utils/analysis.js<br/>升级：高校学科细粒度词典 + 真实 SHA-256"]
    end

    subgraph Data["数据访问与云端 BaaS (utils/store.js & WorkBuddy Cloud)"]
        Store["utils/store.js<br/>统一账号鉴权 / 可见性读写 / 关联边 / 握手流"]
        IdeasTable["ideas 表（增量字段 + 分级 RLS）"]
        LinksTable["graph_links 表（跨用户采纳边）"]
        HandshakeTable["handshake_requests 表（骨架双向解锁）"]
        FrontierRPC["RPC: get_frontier_candidates<br/>SECURITY DEFINER 脱敏返回边界候选"]
    end

    Capture --> Store
    GraphPage --> GraphCanvas
    GraphPage --> NodeDrawer
    GraphPage --> TimelineBar
    MinePage --> Store

    GraphCanvas --> GraphEngine
    GraphPage --> GraphLayout
    GraphPage --> FrontierMatcher
    TimelineBar --> ReportExporter

    FrontierMatcher --> Analysis
    GraphPage --> Store
    NodeDrawer --> Store

    Store --> IdeasTable
    Store --> LinksTable
    Store --> HandshakeTable
    Store --> FrontierRPC
```

---

## 二、云端数据模型、RLS 权限与 RPC 设计

> **核心安全原则**：`private` 笔记的正文与标题**绝不允许**下发到非本人客户端再做前端隐藏，必须通过 PostgreSQL RLS 与 `SECURITY DEFINER` RPC 在服务端严格隔离。

### 2.1 `ideas` 表增量字段（向后兼容）

现有 `ideas` 表（见 [store.js](file:///f:/IdeaOrigin/IdeaOrigin/miniapp/utils/store.js#L5-L7)）新增以下 5 个字段，存量数据自动默认 `public`、`skeleton_discoverable = false`，保证与现有 `web/` 端零破坏兼容：

```sql
ALTER TABLE ideas
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'private')),
  ADD COLUMN IF NOT EXISTS skeleton_discoverable BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS project_tag TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS inspired_by_id BIGINT REFERENCES ideas(id),
  ADD COLUMN IF NOT EXISTS published_public_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_ideas_owner_vis ON ideas(owner_id, visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ideas_frontier ON ideas(visibility, skeleton_discoverable, created_at DESC);
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `visibility` | `'public' \| 'private'` | 笔记可见性。`public` 广场可见；`private` 仅本人（及握手通过者）可见完整正文 |
| `skeleton_discoverable` | `boolean` | 仅当 `visibility = 'private'` 时有意义。为 `true` 时，允许通过脱敏 RPC 以「概念骨架盲盒」形态出现在他人图谱迷雾边界 |
| `project_tag` | `string` | 课题/场景标签（如 `毕业设计`、`课程探索`、`竞赛项目`、`日常闪念`），用于图谱聚焦与时间轴导出 |
| `inspired_by_id` | `bigint \| null` | 触发本条灵感诞生的外部边界节点或桥梁节点 ID（构建跨用户启发证据链） |
| `published_public_at` | `timestamptz \| null` | 若笔记从 `private` 单向升级为 `public`，记录对外公开时间（原 `created_at` 首次记录时间不变） |

### 2.2 新增数据表

#### 1）`graph_links`：用户图谱持久关联边表
记录用户在私人图谱中主动“点亮/采纳”的外部节点或桥梁连接（区别于算法实时推荐的临时幽灵节点）：

```sql
CREATE TABLE IF NOT EXISTS graph_links (
  id BIGSERIAL PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT current_owner_id(),
  source_idea_id BIGINT NOT NULL REFERENCES ideas(id), -- 本人的某个起点节点
  target_idea_id BIGINT NOT NULL REFERENCES ideas(id), -- 外部节点（或另一本人节点）
  link_type TEXT NOT NULL CHECK (link_type IN ('frontier_adopt', 'bridge_adopt', 'manual')),
  bridge_pair JSONB DEFAULT NULL,                      -- 仅 bridge_adopt 时记录 [clusterA_ideaId, clusterB_ideaId]
  reason TEXT DEFAULT '',                              -- 采纳时的连接理由快照（如“共享机制：自组织”）
  note TEXT DEFAULT '',                                -- 用户补充的关联笔记（≤120字）
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, source_idea_id, target_idea_id, link_type)
);

CREATE INDEX IF NOT EXISTS idx_graph_links_owner ON graph_links(owner_id, created_at ASC);
```

#### 2）`handshake_requests`：骨架盲盒双向握手解锁表
用于 `private + skeleton_discoverable = true` 笔记的受控访问授权：

```sql
CREATE TABLE IF NOT EXISTS handshake_requests (
  id BIGSERIAL PRIMARY KEY,
  requester_uid TEXT NOT NULL DEFAULT current_owner_id(),
  target_uid TEXT NOT NULL,
  target_idea_id BIGINT NOT NULL REFERENCES ideas(id),    -- 请求解锁的目标骨架笔记
  requester_idea_id BIGINT REFERENCES ideas(id),          -- 发起方附带展示给对方交换思路的己方笔记
  message TEXT DEFAULT '',                                -- 附言（≤150字，如“我在做类似毕设，想交流方法”）
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  UNIQUE (requester_uid, target_idea_id)
);

CREATE INDEX IF NOT EXISTS idx_handshake_target ON handshake_requests(target_uid, status);
CREATE INDEX IF NOT EXISTS idx_handshake_requester ON handshake_requests(requester_uid, status);
```

### 2.3 RLS 策略矩阵与脱敏 RPC

| 表名 | `SELECT` 权限 | `INSERT` 权限 | `UPDATE` 权限 | `DELETE` 权限 |
|------|---------------|---------------|---------------|---------------|
| **`ideas`** | ① `visibility = 'public'`<br>② `owner_id = current_owner_id()`<br>③ 存在 `handshake_requests` 记录满足 `status = 'accepted'` 且 `(requester_uid = current_owner_id() AND target_idea_id = ideas.id)` 或 `(target_uid = current_owner_id() AND requester_idea_id = ideas.id)` | 登录用户可插，强制 `owner_id = current_owner_id()` | 仍禁止修改正文/哈希；**仅开放两个独立 RPC**：`upgrade_idea_to_public(p_idea_id)` 做 `private → public` 单向升级，`set_idea_skeleton_discoverable(p_idea_id, p_discoverable)` 切换骨架发现开关 | 禁止删除（保持不可篡改存证原则） |
| **`graph_links`** | `owner_id = current_owner_id()` | `owner_id = current_owner_id()` | `owner_id = current_owner_id()`（仅改 `note`） | `owner_id = current_owner_id()` |
| **`handshake_requests`** | `requester_uid = current_owner_id()` 或 `target_uid = current_owner_id()` | `requester_uid = current_owner_id()` 且 `target_uid <> requester_uid`（匿名骨架盲盒走 `SECURITY DEFINER` RPC `request_handshake(p_target_idea_id, p_requester_idea_id, p_message)` 解析真实 `target_uid`） | 目标方改 `accepted`/`rejected`，发起方或目标方改 `revoked` | 禁止硬删，走 `revoked` 状态 |

#### 脱敏边界候选 RPC：`get_frontier_candidates`
为了在不泄露私有正文的前提下完成「知识迷雾」和「结构洞桥梁」计算，新增服务端 `SECURITY DEFINER` 函数：

```sql
CREATE OR REPLACE FUNCTION get_frontier_candidates(p_limit INT DEFAULT 200)
RETURNS TABLE (
  id BIGINT,
  owner_id TEXT,
  owner_label TEXT,
  visibility TEXT,
  is_unlocked BOOLEAN,
  title TEXT,
  summary TEXT,
  concepts TEXT,
  disciplines TEXT,
  dependencies TEXT,
  logic TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql SECURITY DEFINER AS $$
  WITH me AS (SELECT current_owner_id() AS uid)
  SELECT
    i.id,
    -- 未解锁的私有骨架隐藏真实 owner_id 仅用于去重哈希或返回匿名标识
    CASE WHEN i.visibility = 'public' OR h.id IS NOT NULL THEN i.owner_id ELSE 'anon:' || md5(i.owner_id) END AS owner_id,
    CASE WHEN i.visibility = 'public' OR h.id IS NOT NULL THEN COALESCE(i.owner_name, '匿名探索者') ELSE '迷雾探索者' END AS owner_label,
    i.visibility,
    (i.visibility = 'public' OR h.id IS NOT NULL) AS is_unlocked,
    -- 核心隐私隔离：未解锁的私有笔记不返回 title 与 summary
    CASE WHEN i.visibility = 'public' OR h.id IS NOT NULL THEN i.title ELSE '🔒 概念骨架信号' END AS title,
    CASE WHEN i.visibility = 'public' OR h.id IS NOT NULL THEN i.summary ELSE '' END AS summary,
    i.concepts,
    i.disciplines,
    i.dependencies,
    i.logic,
    i.created_at
  FROM ideas i
  CROSS JOIN me
  LEFT JOIN handshake_requests h
    ON h.target_idea_id = i.id
   AND h.requester_uid = me.uid
   AND h.status = 'accepted'
  WHERE i.owner_id <> me.uid
    AND (i.visibility = 'public' OR (i.visibility = 'private' AND i.skeleton_discoverable = true))
  ORDER BY i.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 10), 500);
$$;
```

> **前置缺陷修复要求**：实施 RLS 前必须先修复 [pages/detail/detail.js](file:///f:/IdeaOrigin/IdeaOrigin/miniapp/pages/detail/detail.js#L29)，将 `const uid = session ? session.user.id : '';` 统一改为 `const uid = session ? (session.appUid || session.user.id) : '';`，确保统一账号（`canonical_uid`）下的私有笔记归属判定一致。

---

## 三、特性 0：发表笔记的公开（`public`）与私有（`private`）设置

### 3.1 秒录页（`pages/capture`）交互与数据结构改造

在 [pages/capture/capture.js](file:///f:/IdeaOrigin/IdeaOrigin/miniapp/pages/capture/capture.js) 中扩展 `data`：

```js
// pages/capture/capture.js 新增状态字段
visibility: 'public',            // 'public' | 'private'
skeletonDiscoverable: true,      // 仅 visibility === 'private' 时展示并生效，默认开启以便体验迷雾探索（可关闭）
projectTag: '',                  // '' | '毕业设计' | '课程探索' | '竞赛项目' | '日常闪念'
projectTagOptions: ['毕业设计', '课程探索', '竞赛项目', '日常闪念'],
inspiredBy: null                 // 从图谱边界/桥梁点击“受启发记录”带入的 { id, title, isSkeleton }
```

#### UI 位置与规则（`pages/capture/capture.wxml`）
1. **课题标签选择器**（位于 `step === 0` 学科选择下方）：单选 chip，支持选中或取消。
2. **启发来源横幅**（当 `inspiredBy` 非空时在顶部展示）：类似现有 `branch-card`，提示「✨ 受图谱节点《xxx》启发创作」，可一键取消；发布后写入 `inspired_by_id`。
3. **可见性设置卡片**（位于 `step >= 2` 的「首次记录存证」卡片内、确认发布按钮上方，确保用户在最终落库前明确确认）：
   - **选项 A：`🌍 公开（public）`**
     - 说明：进入灵感广场与全局关联，其他人可直接阅读正文、共鸣、收藏或接入图谱。
   - **选项 B：`🔒 私有（private）`**
     - 说明：仅自己可见，同样生成不可篡改的首次记录时间戳与指纹（适合毕设初期保密存证）。后续可随时在「我的」中单向转为公开。
     - **二级复选开关**（仅选 `private` 时展开）：`🌫️ 允许以「概念骨架」参与图谱迷雾匹配`（不暴露标题、正文与姓名，他人发现底层概念契合后可向你发起握手请求，经你同意后方可互看详情）。
4. **分支继承规则**：
   - 若从详情页基于一条 `private` 笔记创建分支，`applyBranchContext()` 自动默认 `visibility: 'private'`；若用户手动切换为 `public`，在 `confirmPublishModal()` 中追加提示：“上游原记录仍保持私有，仅本次分支内容对外公开”。

### 3.2 其他页面对可见性的联动适配

| 页面 | 适配改造点 |
|------|------------|
| **`pages/square`** | `listPublicIdeas()` 仅查询 `visibility = 'public'` 的笔记（不再把本人私有笔记混入广场，避免误以为私有内容已泄露）。 |
| **`pages/mine`** | ① 「我的灵感」列表顶部新增筛选胶囊：`全部 / 公开 / 私有`。<br>② 每张卡片显示可见性徽标：`🌍 公开`、`🔒 私有`、`🌫️ 私有·骨架可发现`。<br>③ 对 `private` 卡片提供两个快捷操作：**「转为公开」**（二次确认后调 `upgradeIdeaToPublic(id)`，单向不可逆）与**「开关骨架发现」**（调 `setSkeletonDiscoverable(id, bool)`）。<br>④ 新增入口卡片**「🤝 握手解锁请求」**（带未读红点，支持同意/拒绝他人的骨架解锁申请，或查看自己发出的申请状态）。 |
| **`pages/detail`** | 展示可见性徽标与课题标签；若为“通过握手解锁查看的他人私有笔记”，顶部显示提示条「🤝 已通过握手协议解锁查看（仅供学术交流，请勿未经授权传播）」。 |
| **`pages/capture` & `pages/priority` 查重** | 客户端查重池 = `公开库 + 本人私有库`；命中本人私有记录时，在结果条目上打标 `我的私有记录`，提醒学生这是自己过往的私有备忘而非与他人撞车。 |

---

## 四、特性 1：可缩放私人知识图谱 + 「知识迷雾 + 骨架盲盒」边界探索

### 4.1 目录与组件拆分

为避免 [pages/graph/graph.js](file:///f:/IdeaOrigin/IdeaOrigin/miniapp/pages/graph/graph.js) 单文件过度膨胀，将图谱拆分为以下清晰模块：

```text
miniapp/
├── components/
│   ├── graph-canvas/              # Canvas 2D 可缩放交互画布组件
│   │   ├── graph-canvas.{js,json,wxml,wxss}
│   ├── node-drawer/               # 底部节点详情 / 骨架盲盒 / 桥梁采纳抽屉组件
│   │   ├── node-drawer.{js,json,wxml,wxss}
│   └── timeline-bar/              # 底部演化时间轴回放与导出控制栏
│       ├── timeline-bar.{js,json,wxml,wxss}
└── utils/
    ├── graph-engine.js            # Canvas 2D 渲染内核（坐标变换、LOD、动画、命中检测）
    ├── graph-layout.js            # 私人核心区 + 迷雾环 + 结构洞桥梁位布局引擎
    ├── frontier-matcher.js        # 边界推荐 + 结构洞检测 + 桥梁评分算法
    └── report-exporter.js         # 毕设演进海报绘制 + Markdown 文件生成导出
```

### 4.2 Canvas 2D 可缩放交互引擎（`components/graph-canvas` + `utils/graph-engine.js`）

#### 1）画布初始化与高清适配
- WXML 使用 `<canvas type="2d" id="ioGraph" class="graph-stage" disable-scroll="true" bindtouchstart="onTouchStart" bindtouchmove="onTouchMove" bindtouchend="onTouchEnd" bindtouchcancel="onTouchEnd" />`。
- 注意必须设置 `disable-scroll="true"`，防止单指拖拽画布时触发页面竖向滚动冲突。
- 通过 `wx.createSelectorQuery().in(this).select('#ioGraph').fields({ node: true, size: true })` 获取 `canvas` 与 `ctx = canvas.getContext('2d')`，按 `dpr = wx.getWindowInfo().pixelRatio` 设置物理分辨率：`canvas.width = width * dpr; canvas.height = height * dpr; ctx.scale(dpr, dpr)`。

#### 2）相机与坐标变换模型
维护相机状态 `camera = { x: 0, y: 0, scale: 1 }`（世界原点 `(0, 0)` 默认映射到画布中心 `(W/2, H/2)`）：
- **世界坐标 → 屏幕坐标**：
  $$s_x = (w_x - \text{camera}.x) \cdot \text{scale} + \frac{W}{2}, \quad s_y = (w_y - \text{camera}.y) \cdot \text{scale} + \frac{H}{2}$$
- **屏幕坐标 → 世界坐标**（用于点击命中与双指锚点缩放）：
  $$w_x = \frac{s_x - W/2}{\text{scale}} + \text{camera}.x, \quad w_y = \frac{s_y - H/2}{\text{scale}} + \text{camera}.y$$

#### 3）手势状态机（细粒度处理）
- **单指点击（Tap）**：`touchstart` 到 `touchend` 位移 `< 8px` 且耗时 `< 260ms`。
  - 若距离上次点击 `< 280ms` 且位移 `< 20px` → 触发**双击**：点中节点则平滑缩放至 `scale = 1.6` 并居中；点中空白则复位全景视角。
  - 否则触发**单击命中测试**：将屏幕坐标转为世界坐标，按渲染反向层级检测（桥梁节点 > 核心节点 > 迷雾节点 > 概念节点），命中半径 `hitR = node.r + 12 / camera.scale`。
- **单指拖拽（Pan）**：`touches.length === 1` 且位移 `>= 8px`，实时更新 `camera.x -= dx / scale; camera.y -= dy / scale`；松手时若末速度 `|v| > 0.3`，启动 250ms 指数衰减惯性滑动（`v *= 0.88`）。
- **双指缩放（Pinch-to-Zoom）**：`touches.length === 2` 时记录两指间距 `dist0` 与中点对应的世界坐标 `anchorWorld`；缩放时约束 `nextScale = clamp(scale0 * (dist / dist0), 0.45, 2.5)`，并反推新的 `camera.x / camera.y` 使 `anchorWorld` 在双指中点下保持静止（避免画面“漂移”）。
- **按需渲染（Dirty Flag）**：仅在手势变化、动画补间（如节点飞入、时间轴脉冲）或数据更新时调用 `canvas.requestAnimationFrame(draw)`，静止状态不空转耗电。

#### 4）LOD（多细节层次）渲染规则
| 缩放区间 | 节点文字 | 边标签 | 迷雾细节 |
|----------|----------|--------|----------|
| `scale < 0.70`（宏观鸟瞰） | 仅显示簇标题与选中节点 | 隐藏 | 显示迷雾环带与幽灵光点 |
| `0.70 <= scale < 1.35`（标准探索） | 节点截断 6 字 + 隐私锁标 | 仅显示桥梁与选中边标签 | 显示骨架信号简标（如 `同源·自组织`） |
| `scale >= 1.35`（微观聚焦） | 节点截断 12 字 + 核心概念胶囊 | 显示全部边理由标签 | 显示完整骨架概念胶囊 + 时间徽标 |

### 4.3 同心分区布局与「知识迷雾」渲染（`utils/graph-layout.js`）

```text
           ╭─────────────────────── Zone C: 边界探索环 (R ≈ 265) ───────────────────────╮
           │        👻 迷雾公开节点         🔒 骨架盲盒节点                             │
           │     ╭──────────────── Zone B: 知识迷雾环带 (R: 185~250) ────────────────╮  │
           │     │   ╭──────────── Zone A: 私人核心区 (R: 0~175) ─────────────────╮  │  │
           │     │   │   [簇 A: 毕设算法]   <-- 🌉 桥梁节点 -->   [簇 B: 临床场景]  │  │  │
           │     │   │     ● 主线 ──▶ ● 分支                      ● 私有节点 🔒     │  │  │
           │     │   ╰────────────────────────────────────────────────────────────╯  │  │
           │     ╰───────────────────────────────────────────────────────────────────╯  │
           ╰────────────────────────────────────────────────────────────────────────────╯
```

1. **Zone A（私人核心区，`R <= 175`）**：
   - 包含用户自己的全部节点（`public` + `private`）+ 已采纳接入图谱的外部节点（来自 `graph_links`）。
   - **布局方式**：先用并查集（Union-Find）划分子簇 → 每个簇按节点数分配独立扇区角度区间 → 簇内执行 **60 轮轻量 Fruchterman-Reingold 力导向迭代**（斥力防重叠 + 血缘边/关联边引力 + 向心约束保持在各自扇区半径内），保证 5~80 个节点在手机端 `< 15ms` 完成计算且布局稳定（使用确定性伪随机种子，避免每次进来图谱乱跳）。
2. **Zone B（知识迷雾环带，`R ∈ [185, 250]`）**：
   - Canvas 使用 `ctx.createRadialGradient(0, 0, R_core, 0, 0, R_frontier + 55)` 绘制柔和的径向迷雾（中心全透明 → 边缘 `rgba(238, 242, 255, 0.85)` → 淡靛蓝点状边界虚线环），明确建立“我的认知领地 vs 外部探索边界”的空间隐喻。
3. **Zone C（边界探索环，`R ≈ 265`）**：
   - 精选 5~8 个高相关边界候选节点（排除已采纳节点），每个边界节点的初始极角 `theta` **锚定在它连接最强的那个私人节点的扇区方向**，再做一次角度最小间距松弛（相邻节点角距 `>= 24°`），最大限度避免连线交叉。
   - **视觉差异编码**：

| 节点类型 | 图形样式 | 边框/填充 | 标识 |
|----------|----------|-----------|------|
| 我的公开节点 | 实心圆 (`r=18`) | 靛蓝 `#4f46e5` 填充，白边 | 无 |
| 我的私有节点 | 实心圆 (`r=18`) | 深紫 `#6d28d9` 填充，浅紫双环 | 右上角 `🔒`（若开启骨架发现则附带浅青外光晕） |
| 已采纳的外部节点 | 实心圆 (`r=16`) | 青色 `#0891b2` 填充 | 右上角 `✦` |
| 迷雾公开幽灵节点 | 半透明圆 (`r=16, alpha=0.72`) | 白色半透填充 + 青色虚线描边 | 外部呼吸光环 |
| 迷雾骨架盲盒节点 | 磨砂圆 (`r=16, alpha=0.80`) | 浅灰蓝填充 + 紫色点线描边 | 中心 `🔒` 或 `?`，仅显示概念标签 |
| 结构洞桥梁节点 | 圆角菱形 (`r=20`) | 琥珀金 `#d97706` 渐变 + 脉冲虚线双弧 | `🌉` 标识，放置在两孤岛簇连线中点附近 |

### 4.4 「知识迷雾 + 骨架盲盒」交互时序

```mermaid
sequenceDiagram
    participant U as 用户A (探索者)
    participant GC as graph-canvas / node-drawer
    participant ST as store.js (WorkBuddy Cloud)
    participant B as 用户B (私有骨架作者)

    U->>GC: 点击迷雾边界上的节点
    alt 目标节点 visibility === 'public' 或已握手解锁
        GC->>U: 弹出抽屉：标题、摘要、共享概念/机制理由
        U->>GC: 点击「点亮并接入我的图谱」
        GC->>ST: insert graph_links (frontier_adopt)
        ST-->>GC: 写入成功
        GC->>U: 动画：节点由边界平滑飞入核心区并转为实心
    else 目标节点为未解锁的骨架盲盒 (private + skeleton_discoverable)
        GC->>U: 弹出脱敏骨架卡：学科、底层概念、机制理由、发布时间（隐藏正文与作者名）
        U->>GC: 选择己方 1 条笔记作为交换 + 填写附言，点击「发起握手解锁」
        GC->>ST: insert handshake_requests (status='pending')
        ST-->>GC: 提交成功，节点徽标变为「⏳ 等待对方握手」
        B->>ST: 在「我的-握手请求」查看对方附带笔记并点击「同意互看」
        ST->>ST: update handshake_requests status='accepted'（RLS 自动放行双向查询）
        U->>GC: 下次刷新图谱，盲盒自动解锁点亮并支持查看完整详情与采纳
    end
```

---

## 五、特性 2：「结构洞（Structural Hole）桥梁推荐」算法与交互

### 5.1 核心算法拆解（`utils/frontier-matcher.js`）

结构洞推荐的目标是：**找出用户私人图谱中“尚未打通的两个知识孤岛”，并从外部候选池（公开笔记 + 骨架盲盒）中找出能同时桥接两端的最佳外部节点**。

#### Step 1：构建私人内部图与簇发现
给定用户的私人节点集合 $V_{\text{mine}}$（包含本人节点与已采纳节点）：
1. 在 $V_{\text{mine}}$ 内建无向边：任意两节点 $a, b$ 若满足以下任一条件则相连：
   - 存在血缘父子关系（`a.parentId === b.id || b.parentId === a.id`）
   - 存在 `graph_links` 关联边
   - `analysis.sharedConcepts(a, b).length >= 2` 或 `analysis.similarity(a, b).score >= 0.25`
2. 运行并查集（Union-Find）提取连通分量 $\{C_1, C_2, \dots, C_k\}$：
   - **情况 A（$k \ge 2$，存在明确知识孤岛）**：枚举所有簇对 $(C_i, C_j)$（若 $k > 6$，取节点数或最近活跃度靠前的 Top 6 簇）。
   - **情况 B（$k = 1$ 且 $|V_{\text{mine}}| \ge 3$，单一连通图但存在弱连接远端）**：用 BFS 计算任意两点最短路径，选取图距离 $\ge 3$ 且学科重叠率 $< 0.3$ 的节点对，各自取其 1 跳邻域作为伪簇 $(C_i, C_j)$。
   - **情况 C（$|V_{\text{mine}}| < 2$）**：跳过结构洞检测，仅展示普通边界探索节点，并引导用户记录第 2 条想法。

#### Step 2：簇画像聚合
对每个簇 $C$，聚合其概念集合 $\text{Concepts}(C)$（带频次权重）与学科集合 $\text{Disc}(C)$。

#### Step 3：桥梁评分公式
对外部候选池中的每个节点 $u \notin V_{\text{mine}}$，评估其对簇对 $(C_i, C_j)$ 的桥接价值：

1. **单侧概念亲和度**（衡量 $u$ 与某一侧孤岛的语义紧密度）：
   $$S(u, C) = \frac{|\text{Concepts}(u) \cap \text{Concepts}(C)|}{\sqrt{|\text{Concepts}(u)| \cdot |\text{Concepts}(C)|} + 0.01} \times 0.7 + \frac{|\text{Disc}(u) \cap \text{Disc}(C)|}{|\text{Disc}(u) \cup \text{Disc}(C)| + 0.01} \times 0.3$$
2. **双侧平衡度（调和平均）**——防止某个节点只高度贴合 $C_i$ 却与 $C_j$ 无关：
   $$\text{BridgeBalance}(u, C_i, C_j) = \frac{2 \cdot S(u, C_i) \cdot S(u, C_j)}{S(u, C_i) + S(u, C_j) + 0.001}$$
   > 硬门槛：要求 $S(u, C_i) \ge 0.18$ 且 $S(u, C_j) \ge 0.18$，且两侧命中的共享概念集合不能完全相同（确保 $u$ 真正跨越了两类不同概念）。
3. **跨学科互补增益（`discGain`）**：
   - 若 $C_i$ 与 $C_j$ 学科差异大，且 $u$ 同时包含两边的学科标签或引入了至少 1 个新的连接学科，则 `discGain` 趋近 1。
4. **底层机制同源加权（`mechBonus`）**：
   - 若 $u$ 与 $C_i$、$C_j$ 的交集中包含 `MECH_CONCEPTS`（如能量最小化、自组织、反馈回路等底层机制），给予 `mechBonus = 1.0`，否则 `0.2`。
5. **综合桥梁分**：
   $$\text{BridgeScore}(u, C_i, C_j) = 0.55 \cdot \text{BridgeBalance} + 0.25 \cdot \text{discGain} + 0.20 \cdot \text{mechBonus}$$

最终为每个孤岛对保留最高分且不重复的 **Top 1 桥梁节点**，全图默认同屏最多渲染 **3 个结构洞桥梁**（避免视觉噪音），并附带可解释文案：
> 例如：`桥梁理由：用「反馈回路」连接了你的【计算机/AI · 稀疏剪枝】与【生物 · 蚁群路由】`

### 5.2 两种触发方式

1. **自动检测（默认开启）**：进入图谱后，在两个未连通簇的几何中点位置浮现琥珀金菱形桥梁节点，并以双侧虚线弧分别指向两侧孤岛的代表节点。
2. **手动“双节点找桥”模式**：
   - 画布右上角浮动按钮 `🌉 找桥`：点击进入选点态 → 顶部提示「请点选你图谱中的第 1 个节点」→ 再提示「请点选第 2 个节点」→ 立即运行 `findBridgesForPair(nodeA, nodeB, candidates)`，在 $A$ 与 $B$ 连线中点展示 Top 3 候选桥梁供横向切换预览。
   - **采纳动作**：点击「采纳此桥梁」→ 写入 `graph_links`（`link_type = 'bridge_adopt'`, `bridge_pair = [nodeA.id, nodeB.id]`）→ 也可直接点「✨ 以此桥梁为灵感新建毕设分支」，自动携带 `inspiredBy` 跳转 `pages/capture`。

### 5.3 面向大学生场景的词典扩充（`utils/analysis.js` 升级）

为了在保持纯端侧零费用运行的前提下显著提升高校毕设/科研匹配度，在 `utils/analysis.js` 中按模块化结构扩充词典（向后兼容旧 12 概念 + 8 学科）：
- **概念词典扩充（12 → 28 项）**：补充高校高频跨学科概念与方法论，如 `多模态融合`、`知识图谱`、`强化学习`、`因果推断`、`人机交互`、`可解释性`、`边缘计算`、`数字孪生`、`隐私计算`、`仿生设计`、`可持续发展`、`认知负荷`、`博弈激励`、`动态规划`、`仿真建模`、`实证评测`。
- **学科词典扩充（8 → 12 项）**：新增 `电子/自动化`、`机械/制造`、`设计/艺术`、`经管/金融`，覆盖理工医文设计全学科毕设。
- **预留云端向量升级口**：`frontier-matcher.js` 将候选集评分抽象为 `async scoreCandidates(mine, candidates)`，当前版本直接调用本地 `analysis.js`，后续接入 pgvector / Embedding 时无需改动 UI 与布局层。

---

## 六、特性 3：「图谱 × 演化时间轴」双模态与毕设原创证据链导出

### 6.1 演化事件流构建（Event Sourcing 视图）

在进入「演化回放模式」时，从用户的 `myIdeas`（支持按 `project_tag` 如“毕业设计”或“单条主线血缘树”过滤）与 `myGraphLinks` 合并生成按时间戳严格升序的离散事件数组 `timelineEvents`：

```js
// 单条演化事件数据结构
{
  seq: 1,                                // 1..N 递增序号
  time: '2026-10-12T08:30:00.000Z',      // 服务端首次记录时间 (createdAt)
  timeText: '2026-10-12 08:30 UTC',
  eventType: 'root',                     // 'root' | 'continuation' | 'revision' | 'fork' | 'adopt_frontier' | 'adopt_bridge'
  badgeText: '主线萌芽',                  // UI 展示标签
  nodeId: 1024,                          // 对应的图谱节点 ID
  parentId: null,                        // 血缘父节点 ID（分支事件有值）
  inspiredById: 988,                     // 外部启发节点 ID（若有）
  title: '基于稀疏能量模型的轻量路由架构',
  visibility: 'private',
  hash: 'sha256:9f86d081884c7d65...',
  detailDesc: '首次提出核心假设，归档至【毕业设计】'
}
```

### 6.2 双模态交互与时间轴回放（`components/timeline-bar`）

1. **顶部模式切换胶囊**（位于 `pages/graph` 顶部）：
   - `🕸️ 探索模式`（默认：显示维度开关 + 知识迷雾 + 结构洞桥梁）
   - `⏳ 演化回放`（隐藏未采纳的迷雾幽灵，聚焦用户真实历史节点、血缘分支与已采纳的外部启发节点）
2. **筛选条（仅演化模式显示）**：
   - 支持按课题筛选（`全部记录` / `毕业设计` / `课程探索` / 指定某条主线树），方便答辩时只展示毕设相关演进，不混入日常碎念。
3. **底部时间轴控件（`components/timeline-bar`）**：
   - **当前帧摘要卡**：显示 `#seq / N`、日期时间、事件类型徽标、节点标题与指纹前 12 位。
   - **时间滑块**：`<slider min="1" max="{{total}}" value="{{cursor}}" activeColor="#4f46e5" bindchanging="onScrub" bindchange="onScrubEnd" />`（拖动 `bindchanging` 实时触发 Canvas 帧裁剪，丝滑回放）。
   - **播放控制**：`▶ 播放 / ⏸ 暂停`（定时器 `650ms / 帧`，支持 `1x / 2x` 切换）、`⏮ 回到起点`、`📄 导出毕设证据链`。
4. **Canvas 时间裁剪渲染规则**：
   - `node.firstSeenSeq > cursor` → 不渲染。
   - `node.firstSeenSeq < cursor` → 正常渲染。
   - `node.firstSeenSeq === cursor` → **当前焦点高亮**（节点外圈渲染 2 层扩散波纹动画；新长出的血缘边或外部启发连线以粗亮色高亮绘制；若用户未手动锁定视角，相机平滑平移确保当前新节点位于可视区域内）。

### 6.3 毕设过程性原创证据链导出（`utils/report-exporter.js`）

提供**“答辩插图 + 论文归档文本”**双格式导出，全部在微信小程序端侧完成（零后端渲染成本）：

#### 1）格式 A：高清演化报告长图（`exportPosterImage`）
使用页面隐藏的离屏 `<canvas type="2d" id="exportCanvas" style="position:fixed;left:-9999px;width:750px;height:{{exportH}}px" />`：
- **画布尺寸**：宽 `750px`（`dpr=2` 导出 `1500px` 清晰度），高度按里程碑条数动态计算 `H = 680 + milestones.length * 136 + 140`（上限控制最多绘制前 30 个关键里程碑，超过则在文末标注“完整记录请导出 Markdown”以防低端机 Canvas 内存超限）。
- **四段式版面内容**：
  1. **报告页眉**（高 180px）：`IdeaOrigin · 灵感演化与首次记录报告`、课题标签（如 `毕业设计`）、探索者昵称、起止时间跨度、核心指标（总节点数 / 演进分支数 / 跨界启发次数）。
  2. **图谱演进全景快照**（高 440px）：直接复用 `graph-engine.js` 的 `renderStaticSnapshot(ctx, rect, layout)` 将当前筛选后的完整演化图谱按 bounding-box 自适应居中绘制到海报中。
  3. **时序指纹里程碑时间轴**（逐条绘制）：左侧竖向连接线 + 节点圆点 + 序号，右侧展示 UTC 首次记录时间、动作类型（主线/更正/延续/受跨界启发）、标题、可见性标记与完整内容指纹（等宽字体）。
  4. **合规声明页脚**（高 120px）：注明报告生成 UTC 时间及口径说明（“记录与指纹证明内容在该时刻已存在且未被篡改，辅助过程性原创展示，不等同于法定可信时间戳或公证”）。
- **保存流程**：
  1. `wx.canvasToTempFilePath({ canvas, fileType: 'png', quality: 1 })`
  2. 弹出预览操作菜单：「预览高清大图（`wx.previewImage`）」/「保存到手机相册（`wx.saveImageToPhotosAlbum`，自动处理 `scope.writePhotosAlbum` 授权拒绝并引导 `wx.openSetting`）」。

#### 2）格式 B：结构化 Markdown 过程档案（`exportMarkdownReport`）
生成标准 Markdown 文本，包含：
- YAML Frontmatter（作者、课题、导出时间、节点统计）
- 自动生成的 **Mermaid `flowchart TD` 血缘与启发关系图代码**（可直接粘贴到 Typora / Notion / 论文笔记）
- 完整的 **Markdown 时间轴存证表**（序号 | 首次记录时间 UTC | 类型 | 可见性 | 标题 | 概念/学科 | 内容指纹）
- **交付方式**（双通道）：
  - 一键复制全文到剪贴板（`wx.setClipboardData`）
  - 写入本地用户目录 `${wx.env.USER_DATA_PATH}/IdeaOrigin_${projectTag}_${date}.md` 后，调用 `wx.shareFileMessage` 直接发送给微信「文件传输助手」或导师微信（兼容不支持 `shareFileMessage` 的低版本基础库时自动降级为复制剪贴板）。

#### 3）哈希算法同步升级（支撑证据链可信度）
在 [utils/analysis.js](file:///f:/IdeaOrigin/IdeaOrigin/miniapp/utils/analysis.js#L152-L157) 中，将原 32 位 FNV-1a 演示哈希升级为**标准纯 JS SHA-256 实现**（约 60 行无依赖代码，输出 64 位标准十六进制 `sha256:<64-hex>`），同时对旧记录的 `sha256:xxxxxxxx-xxxx` 格式保持展示兼容，使导出报告中的指纹真正符合 SHA-256 规范。

---

## 七、代码改动清单与分阶段实施计划

### 7.1 文件变更清单

| 变更类型 | 文件路径 | 核心改动内容 |
|----------|----------|--------------|
| **修改** | `utils/analysis.js` | ① 扩充大学生高频学科与概念词典（12→28 概念，8→12 学科）<br>② `makeHash` 升级为标准纯 JS SHA-256 实现 |
| **修改** | `utils/store.js` | ① `IDEA_COLUMNS` / `ideaFromRow` / `ideaToRow` 新增 `visibility`、`skeleton_discoverable`、`project_tag`、`inspired_by_id`、`published_public_at`<br>② 新增 `listPublicIdeas`、`listMyIdeas`、`getFrontierCandidates`（调 RPC）、`upgradeIdeaToPublic`、`setSkeletonDiscoverable`<br>③ 新增 `graphLinks`（list/adopt/remove）与 `handshakes`（list/request/respond/revoke）数据访问封装 |
| **修改** | `app.js` | 新增 `setInspireContext` / `consumeInspireContext`（用于从图谱边界/桥梁节点跳转 `switchTab` 到秒录页传递启发来源） |
| **修改** | `pages/capture/*` | 新增可见性选择（`public`/`private`）、骨架盲盒发现开关、课题标签选择、启发来源展示横幅、分支继承逻辑 |
| **修改** | `pages/square/square.js` | 改为调用 `listPublicIdeas()`，仅渲染公开灵感 |
| **修改** | `pages/mine/*` | 新增公开/私有筛选、单向转公开、开关骨架发现、握手解锁请求收件箱入口 |
| **修改** | `pages/detail/detail.js` | ① 修复第 29 行 `uid` 取值统一为 `session.appUid || session.user.id`<br>② 适配私有/握手解锁状态展示与分支可见性继承 |
| **修改** | `pages/priority/priority.json` | 顺带补齐漏注册的 `"usingComponents": { "login-panel": "../../components/login-panel/login-panel" }` |
| **重构** | `pages/graph/*` | 接入 `graph-canvas`、`node-drawer`、`timeline-bar` 三大组件，支持探索模式与演化回放双模态、自动/手动结构洞找桥 |
| **新增** | `utils/graph-engine.js` | Canvas 2D 渲染、相机变换、手势惯性/锚点缩放、LOD、迷雾环带、命中测试、静态快照绘制 |
| **新增** | `utils/graph-layout.js` | 簇划分、同心分区（核心区/迷雾环/桥梁位）、60 轮确定性力导向布局 |
| **新增** | `utils/frontier-matcher.js` | 边界候选排序、结构洞自动检测、双节点手动找桥评分与理由生成 |
| **新增** | `utils/report-exporter.js` | 离屏 Canvas 演进海报绘制保存 + Markdown 过程清单生成与微信文件转发 |
| **新增** | `components/graph-canvas/*` | 可缩放图谱画布组件封装 |
| **新增** | `components/node-drawer/*` | 底部多态抽屉（己方节点 / 公开边界节点 / 骨架盲盒握手 / 结构洞桥梁采纳） |
| **新增** | `components/timeline-bar/*` | 时间轴滑块、自动播放、课题筛选与导出触发条 |
| **新增** | `tests/frontier-matcher.test.js` | 结构洞检测、桥梁平衡度评分、SHA-256 一致性的 Node 单元测试 |

### 7.2 分阶段实施路线（建议按 4 个迭代交付）

| 阶段 | 目标 | 交付与验证里程碑 |
|------|------|------------------|
| **Sprint 1：数据底座与可见性控制** | 云端 Schema/RLS/RPC 上线 + `public`/`private` 完整闭环 + 修复 `detail.js` 与 `priority.json` 存量缺陷 | 用户可发布公开/私有笔记；私有笔记在广场不可见、非本人抓包无法读取正文；支持私有单向转公开；SHA-256 升级完成 |
| **Sprint 2：Canvas 2D 图谱 + 知识迷雾与骨架盲盒** | 完成 `graph-engine`、`graph-layout`、`graph-canvas`、`node-drawer` 及双向握手流程 | 支持双指锚点缩放、单指拖拽、60fps 流畅渲染；迷雾边界展示公开节点与脱敏骨架盲盒；完成握手解锁与 `graph_links` 采纳闭环 |
| **Sprint 3：结构洞桥梁推荐** | 完成 `frontier-matcher.js`、自动孤岛检测、手动双节点找桥与词典扩充 | 私人图谱存在 2 个及以上未连通簇时自动浮现桥梁节点；支持手动选两点找桥；单元测试覆盖率达标 |
| **Sprint 4：演化时间轴 + 毕设证据链导出** | 完成 `timeline-bar`、`report-exporter.js` 及真机性能/相册权限联调 | 拖动时间轴实时回放图谱生长；成功导出高清演化报告长图到相册，并支持一键生成 Markdown 转发至微信文件传输助手 |

---

## 八、核心测试与验收清单

### 8.1 安全与隐私验收（必测）
- [ ] **RLS 越权测试**：账号 B 直接调用 `cloud.database.from('ideas').select('*').eq('id', A的私有笔记id)`，必须返回空数组（0 行）。
- [ ] **脱敏 RPC 测试**：A 的私有笔记开启 `skeleton_discoverable = true` 后，B 调用 `get_frontier_candidates()` 仅能拿到 `concepts/disciplines/logic`，`title` 必须为脱敏占位符且不包含正文任何片段。
- [ ] **握手生命周期测试**：B 发起握手 → `pending` 时 B 仍不可读正文 → A 点击 `accepted` 后 B 可读 → A 点击 `revoked` 后 B 再次不可读。
- [ ] **统一账号一致性**：微信登录并绑定手机号合并 `canonical_uid` 后，在 `pages/mine`、`pages/detail`、`pages/graph` 均能正常看到本人的私有笔记。

### 8.2 算法单测验收（`node tests/frontier-matcher.test.js`）
- [ ] **孤岛识别**：输入 2 个独立学科簇，准确返回 2 个连通分量；当采纳桥梁边后重新运行，合并为 1 个连通分量。
- [ ] **桥梁平衡度防偏斜**：若候选 $u_1$ 与簇 A 相似度 0.9、与簇 B 相似度 0.0，候选 $u_2$ 与簇 A 0.4、与簇 B 0.4，算法必须淘汰 $u_1$ 并推荐 $u_2$。
- [ ] **SHA-256 标准向量**：验证 `makeHash` 对已知测试向量（如空串 / 标准 UTF-8 中文）输出与 Node 内置 `crypto.createHash('sha256')` 100% 一致。

### 8.3 小程序真机体验验收
- [ ] **手势无冲突**：在 iOS 与 Android 真机上单指拖拽画布不触发页面滚动，双指以中点缩放画面不跳动、无白屏闪烁。
- [ ] **规模性能基线**：模拟 60 个私人节点 + 8 个边界节点 + 3 个桥梁节点，布局计算耗时 `< 30ms`，拖拽与时间轴拖动帧率保持 `>= 50fps`。
- [ ] **导出链路完整**：离屏 Canvas 导出长图文字不模糊、中文不截断溢出；拒绝相册权限后再次点击能正确弹出设置引导；Markdown 导出支持微信文件转发与剪贴板降级。
