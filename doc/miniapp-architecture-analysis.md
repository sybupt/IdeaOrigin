# IdeaOrigin 微信小程序架构、模块与技术栈分析文档

> 本文档基于工作区 `IdeaOrigin/miniapp/` 源码及仓库根配置进行静态代码分析，覆盖小程序的整体框架、目录结构、功能模块、技术栈、第三方依赖/插件与工程优化建议。

---

## 一、项目概览

**IdeaOrigin** 是一个非商业、公益探索性质的「灵感首次记录与多维关联平台」原型。微信小程序（`miniapp/`）是其核心移动端业务入口，具备以下整体特征：

| 维度 | 当前现状 |
|------|----------|
| **开发框架** | 纯原生微信小程序（WXML / WXSS / JS / JSON），无跨端框架封装 |
| **后端模式** | Serverless / BaaS 模式（无自建后端，直连 WorkBuddy Cloud 云服务） |
| **跨端协同** | 与 `web/`、`web-sync/` 共用同一套 WorkBuddy 云端数据表与统一账号体系 |
| **代码规模** | 共 **53 个文件**：8 个页面（32 文件）、2 个自定义组件（8 文件）、5 个工具模块、1 个单元测试、7 个根配置文件 |
| **核心能力** | 灵感秒录（4 步流水线）→ 本地规则语义解析 → 查重与时序指纹存证 → 血缘分支延续 → 四维关联图谱 |

---

## 二、整体框架与分层架构

小程序采用**「轻视图 + 统一云数据访问层 + 本地规则语义引擎 + BaaS 后端」**的四层架构，完全避免了自建业务服务器的运维复杂度。

```mermaid
flowchart TD
    subgraph ViewLayer["视图与路由层 (pages/ & components/)"]
        Tabs["5 个 TabBar 主页<br/>home / square / capture / graph / mine"]
        SubPages["3 个二级页面<br/>detail / priority / legal"]
        Comps["2 个复用组件<br/>login-panel / report-dialog"]
    end

    subgraph AppLayer["全局状态与样式层 (app.js / app.wxss)"]
        GlobalState["App.globalData<br/>会话缓存 + 分支上下文透传"]
        DesignSys["全局 CSS 变量浅色设计系统"]
    end

    subgraph DomainLayer["业务逻辑与工具层 (utils/)"]
        Store["store.js<br/>认证门禁 / 账号合并 / 业务表读写"]
        Analysis["analysis.js<br/>本地词典解析 / 查重 / 模板整理 / 演示哈希"]
        DataAccess["workbuddy-data-access.js<br/>通用 Table CRUD 与错误归一化"]
        Diag["workbuddy-cloud-diagnostics.js<br/>wx.request 诊断代理与脱敏日志"]
        CloudClient["cloud.js<br/>唯一云服务客户端实例"]
    end

    subgraph BaaSLayer["外部 BaaS 云服务 (@tencent-ai/workbuddy-cloud-sdk)"]
        Auth["cloud.auth<br/>微信登录 / 手机短信 OTP / 会话管理"]
        DB["cloud.database (PostgreSQL + RLS)<br/>ideas / resonances / favorites / account_links<br/>RPC: merge_legacy_owner"]
    end

    Tabs --> Comps
    SubPages --> Comps
    Tabs --> GlobalState
    SubPages --> GlobalState
    Tabs --> Store
    SubPages --> Store
    Tabs --> Analysis
    SubPages --> Analysis
    Comps --> Store

    Store --> DataAccess
    Store --> CloudClient
    DataAccess --> CloudClient
    CloudClient --> Diag
    CloudClient --> Auth
    CloudClient --> DB
```

### 核心架构设计特点

1. **纯原生轻量框架，零 UI/图表库依赖**
   - 未引入 Taro、uni-app 等编译型跨端框架，也未引入 Vant Weapp、TDesign、WeUI 等第三方 UI 库。
   - 样式全部依托 `app.wxss` 中定义的 CSS Custom Properties（`--primary`、`--accent`、`--amber` 等）与基础原子类构建。
   - `pages/graph/` 的多维关联图谱采用**纯 WXML + CSS 绝对定位与旋转变换**渲染节点和连线，未使用 Canvas 或 ECharts。
2. **统一账号与跨端同步机制**
   - 微信小程序登录与手机号短信验证会生成各自独立的 Auth UID。
   - 系统通过 `account_links` 表建立 `wechat_uid ↔ phone_uid → canonical_uid` 的映射关系；首次绑定或合并身份时，调用云端存储过程 `cloud.database.rpc('merge_legacy_owner', { p_from_uid, p_to_uid })`，确保小程序端与网页端读取同一份灵感记录。
3. **不可变存证 + 血缘分支模型**
   - `ideas` 表通过数据库行级安全策略（RLS）仅开放 `SELECT` 与 `INSERT`，已发布内容不支持修改或删除。
   - 更正、延续或平行探索均以新增记录实现，通过 `parent_id`、`relation`（`root` / `revision` / `continuation` / `fork`）、`branch_name`、`branch_note` 构建可追溯的灵感血缘树。
4. **本地化规则语义引擎**
   - 文本结构化整理、概念/学科抽取、相似度查重、跨域汇聚判定全部在客户端 `utils/analysis.js` 同步执行，无外部大模型 API 调用延迟与费用。
5. **页面级声明式登录门禁**
   - 除公开可读的 `home`（首页）、`legal`（法律说明）及允许浏览的 `detail`（详情页）外，核心业务页在 `onShow` 中调用 `getSession()` 校验状态，通过 `authState`（`checking` / `signed-out` / `signed-in`）切换加载态、`<login-panel>` 登录面板与正式内容。

---

## 三、目录结构详解

```text
IdeaOrigin/miniapp/
├── app.js                                 # (41行) 全局应用实例：会话状态缓存、分支上下文跨页传递
├── app.json                               # (36行) 路由注册(8页)、全局窗口样式、5项纯文字TabBar、v2样式与按需注入
├── app.wxss                               # (119行) 全局设计系统（CSS变量、卡片、按钮、芯片、徽章、提示条等）
├── project.config.json                    # (23行) 微信开发者工具项目配置（WorkBuddy原生基础模板，当前appid为touristappid）
├── package.json                           # (9行) npm 依赖清单（仅含 @tencent-ai/workbuddy-cloud-sdk）
├── package-lock.json                      # (24行) npm v3 锁文件（锁定 sdk dev 版本及 npmmirror 源）
├── sitemap.json                           # (9行) 微信索引规则（允许全页面索引）
│
├── components/                            # 自定义复用组件（共 2 个）
│   ├── login-panel/                       # 登录与绑定面板（微信一键登录 + 手机OTP + 绑定态）
│   │   ├── login-panel.js                 # (99行) 三态登录流程控制与事件派发 (signedin)
│   │   ├── login-panel.json               # (4行) 组件声明
│   │   ├── login-panel.wxml               # (42行) choose / bind / phone 三种视图模板
│   │   └── login-panel.wxss               # (42行) 登录卡片与表单样式
│   └── report-dialog/                     # 侵权实名举报弹层组件
│       ├── report-dialog.js               # (40行) observers 监听组装举报邮件模板 + 剪贴板复制
│       ├── report-dialog.json             # (4行) 组件声明
│       ├── report-dialog.wxml             # (17行) 弹窗遮罩、模板展示与操作按钮
│       └── report-dialog.wxss             # (35行) 弹窗样式
│
├── pages/                                 # 页面模块（共 8 个页面：5 TabBar 页 + 3 二级页）
│   ├── home/                              # [Tab 1] 首页：产品定位、核心理念、实时平台统计、竞品对比
│   │   └── home.{js,json,wxml,wxss}       # (js: 42行 / wxml: 81行)
│   ├── square/                            # [Tab 2] 灵感广场：下拉刷新、关键词搜索、学科筛选、共鸣/收藏/举报
│   │   └── square.{js,json,wxml,wxss}     # (js: 153行 / wxml: 62行)
│   ├── capture/                           # [Tab 3] 灵感秒录：录音/文本输入、4步流水线、三段模板编辑、解析查重、存证发布、分支延续
│   │   └── capture.{js,json,wxml,wxss}    # (js: 217行 / wxml: 157行)
│   ├── graph/                             # [Tab 4] 多维关联图谱：人物/科学知识/学科/底层逻辑四维叠加画布、关联明细、洞察卡、跨域汇聚
│   │   └── graph.{js,json,wxml,wxss}      # (js: 279行 / wxml: 106行)
│   ├── mine/                              # [Tab 5] 个人中心：用户卡片、我的灵感/收藏切换、查重摘要、数据导出与注销引导、退出登录
│   │   └── mine.{js,json,wxml,wxss}       # (js: 122行 / wxml: 104行)
│   ├── detail/                            # [二级页] 灵感详情：正文、血缘上下游追溯、发起分支、存证指纹、语义解析、相似推荐、共鸣/收藏/举报
│   │   └── detail.{js,json,wxml,wxss}     # (js: 135行 / wxml: 106行)
│   ├── priority/                          # [二级页] 查重与血缘：任意灵感全库相似度对比表（横向滚动）+ 首次记录优先权时间轴
│   │   └── priority.{js,json,wxml,wxss}   # (js: 88行 / wxml: 84行)
│   └── legal/                             # [二级页] 法律与关于：用户协议 / 隐私政策 / 关于 IdeaOrigin / 引用与署名四标签页
│       └── legal.{js,json,wxml,wxss}      # (js: 26行 / wxml: 166行)
│
├── utils/                                 # 核心逻辑与基础设施层（共 5 个模块）
│   ├── cloud.js                           # (16行) WorkBuddy Cloud 唯一客户端初始化（endpoint + publishableKey + 诊断包装）
│   ├── store.js                           # (288行) 业务数据层：认证、账号关联/迁移、ideas/resonances/favorites 操作封装
│   ├── analysis.js                        # (156行) 语义分析引擎：词典打分、2-gram与概念相似度、跨域汇聚判定、口语剥离、三段模板、演示哈希
│   ├── workbuddy-data-access.js           # (160行) 通用表数据访问工厂（createTableAccess：list/create/update/remove）
│   └── workbuddy-cloud-diagnostics.js     # (83行) 诊断拦截器（createDiagnosticWx：代理 wx.request 记录失败请求与链路 ID）
│
└── tests/                                 # 单元测试目录
    └── analysis.test.js                   # (122行) 基于 Node.js 原生 assert 的口语清理与三段模板单测脚本
```

### 关键配置文件说明

- **`app.json`**：
  - 启用新版基础组件样式 `"style": "v2"` 与按需注入 `"lazyCodeLoading": "requiredComponents"`。
  - 配置 5 个纯文本 TabBar 项（首页、广场、秒录、图谱、我的），主色调 `#4f46e5`，背景 `#f6f7fb`。
  - 未配置 `plugins`（小程序插件）、`subpackages`（分包）或 `requiredPrivateInfos`（隐私声明由 WorkBuddy 平台侧 `.wbapp_*.privacy.json` 管理，见 `.gitignore` 与 `README.md`）。
- **`project.config.json`**：
  - 编译选项开启 `es6: true`、`postcss: true`、`minified: true`、`urlCheck: true`、`bundle: false`。
  - `packOptions.ignore` 排除 `.workbuddy` 目录；当前 `appid` 为占位游客号 `touristappid`，正式发布前需替换为真实 AppID。

---

## 四、核心功能模块分析

### 4.1 页面路由与业务流转

```mermaid
flowchart LR
    Home["home<br/>首页概览"] -->|switchTab| Capture["capture<br/>灵感秒录"]
    Home -->|switchTab| Square["square<br/>灵感广场"]
    Home -->|navigateTo| Legal["legal<br/>法律与关于"]

    Square -->|navigateTo ?id=| Detail["detail<br/>灵感详情"]
    Square -->|switchTab| Capture

    Capture -->|发布成功 switchTab| Mine["mine<br/>个人中心"]
    Detail -->|onBranch 写入 globalData<br/>switchTab| Capture
    Detail -->|上下游血缘 navigateTo| Detail

    Graph["graph<br/>多维关联图谱"] -->|点击节点 navigateTo| Detail
    Graph -->|navigateTo| Priority["priority<br/>查重与血缘"]
    Priority -->|navigateTo| Detail

    Mine -->|navigateTo| Detail
    Mine -->|switchTab| Capture
    Mine -->|switchTab| Graph
    Mine -->|navigateTo| Legal
```

### 4.2 页面模块职责矩阵

| 页面 | 登录门禁 | 依赖组件 | 核心业务职责与实现亮点 |
|------|----------|----------|------------------------|
| **`pages/home`** | 公开可读（静默刷新会话） | 无 | 展示产品理念、市场空白与竞品对比；实时拉取全库灵感并客户端计算「灵感数 / 探索者人数 / 跨域汇聚对数」。 |
| **`pages/square`** | 强制登录 | `login-panel`、`report-dialog` | 开启 `enablePullDownRefresh`；支持按关键词（标题+内容+概念）与动态提取的学科列表进行前端即时过滤；支持共鸣、收藏与实名举报。 |
| **`pages/capture`** | 强制登录 | `login-panel` | 核心生产页，包含三阶段交互（`step: 0 → 1 → 2`）：① 自由文本/语音录音（`wx.getRecorderManager`）与学科手选；② 自动整理为「核心直觉 / 背景与类比 / 想验证什么」可编辑三段模板；③ 4 步流水线动画点亮 + 语义解析 + 全库查重 + 存证哈希预览 + 二次确认发布。支持从详情页消费 `branchContext` 进入「分支延续」模式。 |
| **`pages/graph`** | 强制登录 | `login-panel` | 支持「人物主线 / 科学知识 / 学科基础 / 底层逻辑」四维度自由组合开关（至少保留 1 维）；纯 CSS 双环布局（内环 Top 8 概念节点，外环前 12 条灵感节点），通过 `Math.atan2` 计算连线角度、`repeating-linear-gradient` 区分实线/虚线/点线；自动区分同名不同账号（甲、乙、丙后缀）；联动展示关联明细、维度洞察卡、主维度分组及跨域汇聚列表。 |
| **`pages/mine`** | 强制登录 | `login-panel` | 聚合展示个人统计（我的灵感、覆盖科学概念数、收藏数），支持「我的灵感 / 我的收藏」双 Tab 切换；对每条个人灵感自动运行查重摘要；提供「导出我的数据」「注销/删除请求」（邮件引导 + 剪贴板复制）及退出登录。 |
| **`pages/detail`** | 开放读取，互动校验登录 | `report-dialog` | 完整展示灵感内容、血缘路径（向上最多追溯 10 层 `parentId` 形成面包屑，向下列出直接子分支）、存证时间戳与指纹、语义解析 4 大块、Top 6 相似灵感、共鸣/收藏/举报；作者本人可点击「基于此灵感创建分支」。 |
| **`pages/priority`** | 强制登录（代码逻辑） | `login-panel`（注：JSON 漏注册，见第七节） | 通过 `<picker>` 选择任意一条灵感，展示其与全库其余灵感按综合相似度排序的 7 列横向滚动对比表（`<scroll-view scroll-x>`）；下方按 `createdAt` 升序渲染全库首次记录优先权时间轴。 |
| **`pages/legal`** | 公开可读 | 无 | 内置四类合规与说明文档：`agreement`（用户协议，含通知—删除避风港机制）、`privacy`（隐私政策）、`about`（关于）、`cite`（GB/T 7714 / APA / BibTeX 引用模板）。 |

### 4.3 自定义组件模块

1. **`components/login-panel`**
   - **三态流转**：`choose`（方式选择）→ `bind`（微信登录后未绑定手机号时强制补绑）或 `phone`（纯手机号验证码登录/自动注册）。
   - **生命周期防护**：维护 `this.alive` 标记，防止异步请求返回时组件已卸载导致的无效 `setData`。
   - **对外协议**：登录与账号映射完成后更新 `getApp().setSession(...)`，并向宿主页面派发 `signedin` 事件。
2. **`components/report-dialog`**
   - 通过 `observers` 监听 `show` 与 `idea` 变化，自动拼接实名侵权举报标准邮件模板（包含收件箱、主题、灵感编号、内容指纹、权属证据与具体抄袭表达字段）。
   - 内置 `wx.setClipboardData` 一键复制，并向外抛出 `close` / `copy` 事件。

### 4.4 云服务与数据访问层（`utils/`）

1. **`utils/cloud.js`**：单例创建 `cloud = createMiniProgramWorkBuddyCloud({ endpoint, publishableKey, wx: createDiagnosticWx(wx) })`，接入地址为 `https://mp-api.app.workbuddy.host`。
2. **`utils/workbuddy-data-access.js`**：工厂函数 `createTableAccess(cloud, { table, columns, fromRow, toRow, orderBy })`：
   - 统一封装 `list / create / update / remove`，自动校验合法表名与字段、转换行对象。
   - 依赖服务端 `DEFAULT auth.uid()` 与 RLS 控制归属权，将 0 行命中的更新/删除统一归类为 `NOT_FOUND_OR_FORBIDDEN`，将异常统一封装为 `{ data: null, error }` 返回结构。
3. **`utils/workbuddy-cloud-diagnostics.js`**：包装原始 `wx` 对象，透传 `StorageSync` 与账号/随机数/跳转接口，拦截 `wx.request` 并在发生网络失败或非 2xx HTTP 状态码时打印结构化诊断日志（含耗时 `durationMs`、脱敏 URL、`appid`、错误码、`x-request-id`、`x-trace-id`）。
4. **`utils/store.js`**：核心业务仓储，操作云端 4 张核心数据表与 1 个 RPC：

| 云端对象 | 类型 | 主要字段 / 参数 | 业务用途 |
|----------|------|-----------------|----------|
| **`ideas`** | 数据表 | `id`, `owner_id`, `owner_name`, `title`, `content`, `template`, `manual_disc`, `concepts`, `disciplines`, `dependencies`, `logic`, `summary`, `hash`, `client_time`, `created_at`, `parent_id`, `relation`, `branch_name`, `branch_note`, `is_demo` | 存储灵感正文、JSON 序列化后的解析结果、存证哈希与血缘分支关系（RLS 仅允许 `SELECT` + `INSERT`） |
| **`resonances`** | 数据表 | `id`, `owner_id`, `idea_id`, `created_at` | 用户共鸣（点赞）记录，支持查询、新增与本人取消 |
| **`favorites`** | 数据表 | `id`, `owner_id`, `idea_id`, `created_at` | 用户个人收藏记录，支持查询、新增与本人取消 |
| **`account_links`** | 数据表 | `id`, `owner_id`, `wechat_uid`, `phone_uid`, `canonical_uid`, `phone_mask`, `created_at` | 微信 UID 与手机号 UID 到统一主账号 `canonical_uid` 的绑定映射表（防重复交叉绑定） |
| **`merge_legacy_owner`** | 数据库 RPC | `{ p_from_uid, p_to_uid }` | 绑定手机号后将旧身份下的既有数据归并至统一主账号 |

### 4.5 本地语义分析与测试模块（`utils/analysis.js` & `tests/analysis.test.js`）

`utils/analysis.js` 是一个零外部依赖的轻量级中文规则引擎，提供 5 项核心算法：

1. **词典抽取与学科依赖追溯（`analyzeText`）**：
   - 内置 **12 类核心科学概念词典**（能量最小化、信息熵、自组织、网络拓扑、相变、尺度律、稀疏表示、反馈回路、博弈均衡、流形与拓扑、涌现行为、信息传播）与 **8 大学科词典**（数学、物理、化学、生物、医学、计算机/AI、材料、社会科学）。
   - 子串匹配计算命中次数 `hit` 与置信度得分 `min(98, 26 + hit * 24)`；对用户手动选择的学科加权（`hit + 2`、`score + 20`）；按 `DEPENDENCY_MAP` 映射出二级学科依赖链。
2. **混合相似度计算（`similarity`）**：
   - 结合概念集合的 Jaccard 系数与文本去标点后的字符 2-gram 重叠率：
   $$\text{score} = 0.62 \times \text{Jaccard}(\text{concepts}) + 0.38 \times \frac{|B_a \cap B_b|}{\max(|B_a|, |B_b|, 1)}$$
3. **跨域汇聚与五级查重分类（`isConvergent` / `classifyDuplicate`）**：
   - 当两篇灵感的学科重叠率 `< 0.5`、共享概念数 `>= 2` 且包含至少 1 个底层机制概念（`MECH_CONCEPTS` 6 项之一）时，判定为**「底层逻辑同源（跨域汇聚）」**。
   - 其余情况按阈值细分为：表述高度重复、概念体系重复、话题相关、独立新颖。
4. **口语清理与三段模板整理（`stripFillerLead` / `buildTemplate`）**：
   - 长词优先迭代剥离 39 个常见中英文口语引导词（如“我想”、“我觉得”、“嗯”、“让我看看”等）及句首残留标点。
   - 保留原句语境按正则分拣为「核心直觉 / 背景与类比 / 想验证什么」三段结构化文稿。
   - `tests/analysis.test.js` 针对此模块编写了 **32 项自动化断言用例**（涵盖单句、连续口语叠加、三段模板与边界保真），可直接执行 `node tests/analysis.test.js` 验证。
5. **客户端演示指纹（`makeHash`）**：
   - 拼接 `title|content|createdAt|ownerName`，使用 **FNV-1a 32-bit** 算法生成十六进制摘要并附带文本长度后缀，格式化为 `sha256:<8位hex>-<4位长度hex>`（源码注释明确标注为“演示用途，非法律证据”）。

---

## 五、技术栈分析

| 技术分层 | 具体技术 / 方案 | 说明 |
|----------|----------------|------|
| **小程序基础框架** | 微信小程序原生框架（WXML / WXSS / ES6+ JS / JSON） | 启用 `style: "v2"` 与 `lazyCodeLoading: "requiredComponents"`，无跨端框架 |
| **UI 与样式体系** | 原生 WXSS + CSS Custom Properties（变量） + Flexbox + `rpx` 响应式单位 | 浅色卡片式设计系统，内置原子工具类，无第三方组件库 |
| **状态管理** | `App.globalData` + 页面级 `Page.data` + 云端会话持久化 | 轻量无状态库（无 MobX / Redux / Pinia） |
| **数据可视化** | 纯 WXML `<view>` + CSS 绝对定位 / `transform: rotate()` / `repeating-linear-gradient` | 实现多维关联双环图谱与三类线型（实线/虚线/点线） |
| **后端与数据存储 (BaaS)** | WorkBuddy Cloud（`@tencent-ai/workbuddy-cloud-sdk/miniprogram`） | 类 Supabase / PostgREST 链式查询接口，底层推测为 PostgreSQL + RLS + Auth + RPC |
| **身份认证** | 微信 `wx.login` 换取 code + 手机短信 OTP（`sendOtp`/`verifyOtp`） | 支持双身份绑定与跨端统一账号（`canonical_uid`） |
| **NLP / 算法层** | 纯本地 JavaScript 规则引擎（词典匹配 + 2-gram + Jaccard + 正则分句 + FNV-1a） | 零外部 AI API 依赖，毫秒级端侧运行 |
| **多媒体能力** | 微信原生 `wx.getRecorderManager()` | 录制最长 60 秒 MP3 本地临时音频（暂未接 ASR 转写） |
| **日志与可观测性** | 自定义 `wx.request` 诊断代理（`workbuddy-cloud-diagnostics.js`） | 自动捕获 HTTP/网络错误、耗时与服务端 `x-request-id` / `x-trace-id` |
| **测试工具** | Node.js 原生 `assert` 模块（`node >= 18`） | 零测试框架依赖（无 Jest / Vitest / Miniprogram Automator） |
| **构建与编译工具** | 微信开发者工具内置编译链（ES6 转 ES5、PostCSS、代码压缩、构建 npm） | 未引入 Webpack / Vite / Gulp 等外部构建工具 |

### 使用到的微信原生 API 清单

- **账号与鉴权**：`wx.login`、`wx.getAccountInfoSync`
- **网络与本地存储**（主要由 SDK 与诊断代理调用）：`wx.request`、`wx.getStorageSync`、`wx.setStorageSync`、`wx.removeStorageSync`
- **路由与页面控制**：`wx.switchTab`、`wx.navigateTo`、`wx.setNavigationBarTitle`、`wx.pageScrollTo`、`wx.stopPullDownRefresh`
- **交互与设备能力**：`wx.showToast`、`wx.showModal`、`wx.showLoading`、`wx.hideLoading`、`wx.setClipboardData`、`wx.getRecorderManager`、`wx.getRandomValues`（可选透传）、`wx.navigateToMiniProgram`（可选透传）

---

## 六、第三方依赖、插件与工具分析

### 6.1 已引入的第三方 npm 依赖

当前 `package.json` 与 `package-lock.json` 中**仅存在 1 个第三方依赖**，且无传递依赖（0 sub-dependencies）：

| 包名 | 锁定版本 | 协议 | 来源与运行要求 | 作用 |
|------|----------|------|----------------|------|
| **`@tencent-ai/workbuddy-cloud-sdk`** | `0.1.4-dev.71e5d1e.202611161655` | MIT | `registry.npmmirror.com`；`node >= 18` | 腾讯 AI / WorkBuddy 平台的云服务客户端 SDK，通过 `/miniprogram` 子路径导出 `createMiniProgramWorkBuddyCloud`，提供小程序端认证、数据库链式读写及 RPC 调用能力 |

> **注意**：仓库 `.gitignore` 忽略了 `node_modules/`，且未提交 `miniprogram_npm/`。本地使用微信开发者工具打开 `miniapp/` 后，需先执行 `npm install` 并通过微信开发者工具菜单「工具 → 构建 npm」生成 `miniprogram_npm/` 方可正常运行。

### 6.2 模板脚手架与配套开发工具痕迹

从配置文件与工具代码可明确识别出以下周边工具生态：

1. **WorkBuddy 应用开发平台 / 脚手架**：
   - `project.config.json` 注明项目源于 `WorkBuddy 原生微信小程序基础模板`（`workbuddy-native-basic`），并配置打包忽略 `.workbuddy` 目录。
   - `.gitignore` 中包含 `.workbuddy/` 与 `.wbapp_*.privacy.json`（用于平台托管小程序隐私声明，如 `PhoneNumber / Record / EXUserPublishContent`）。
   - `utils/workbuddy-data-access.js` 与 `utils/workbuddy-cloud-diagnostics.js` 属于 WorkBuddy 模板内置的标准数据访问与请求排障资产。
2. **npm 镜像源与包管理工具**：
   - `package-lock.json`（lockfileVersion 3）显示使用淘宝/阿里 `npmmirror.com` 镜像源拉取依赖。
3. **微信开发者工具**：
   - 承担小程序预览、真机调试、npm 构建、PostCSS 处理、ES6 转译、代码压缩及上传提审全链路。

### 6.3 明确未使用的第三方组件与插件

经全量代码核查，当前小程序**未引入**以下常见第三方插件或 SDK：
- ❌ 微信官方/第三方小程序插件（`app.json` 无 `plugins` 声明，未接入同声传译、OCR、客服等插件）
- ❌ 第三方 UI 组件库（无 Vant Weapp、TDesign、WeUI、ColorUI）
- ❌ 第三方图表/图谱可视化库（无 ECharts、F2、uCharts）
- ❌ 第三方数据统计、埋点、报错监控或广告 SDK（符合《隐私政策》中“不接入广告或行为追踪 SDK”的声明）
- ❌ 外部大模型 / 向量数据库 / 语音识别 API

### 6.4 结合业务演进可能需要的第三方插件 / 工具

基于当前源码中预留的功能边界，后续若向生产级演进，以下第三方插件或工具最为契合：

| 演进场景 | 当前缺口 | 推荐插件 / 工具方向 |
|----------|----------|---------------------|
| **语音秒录自动转写** | `pages/capture` 仅本地录制 MP3，提示用户手工转成文字 | 微信官方「**微信同声传译（`WechatSI`）**」小程序插件，或腾讯云语音识别（ASR）服务 |
| **真实密码学存证** | `utils/analysis.js` 的 `makeHash` 为 32 位 FNV-1a 演示算法 | 端侧引入轻量 `js-sha256`，或改由云端统一计算真实 SHA-256 并对接可信时间戳（TSA） |
| **大规模关联图谱** | `pages/graph` 纯 CSS 画布硬限制只渲染前 12 条灵感 | 引入 `echarts-for-weixin`、AntV F2 或原生 Canvas 2D 力导向布局引擎 |
| **智能化语义与查重** | 仅覆盖 12 概念 + 8 学科静态词典，难以覆盖长尾跨学科表达 | 通过云端接口接入 Embedding 向量检索（如 pgvector）与轻量 LLM 结构化抽取 |
| **自动化回归测试** | 仅覆盖 `analysis.js` 的口语清理单测 | 引入微信官方 `miniprogram-automator` 或 `miniprogram-simulate` 覆盖核心页面与登录组件 |

---

## 七、代码审计发现与工程优化建议

在逐文件静态分析过程中，发现以下值得优先关注的具体工程问题与优化点：

1. **【缺陷】`pages/priority/priority.json` 遗漏 `login-panel` 组件注册**
   - `pages/priority/priority.wxml` 第 3 行使用了 `<login-panel wx:elif="{{authState === 'signed-out'}}" bind:signedin="onSignedIn" />`，但 `pages/priority/priority.json` 中未配置 `"usingComponents": { "login-panel": "../../components/login-panel/login-panel" }`。未登录状态下直接进入该页时登录面板将无法渲染。
2. **【缺陷风险】`pages/detail/detail.js` 身份标识未统一使用 `canonical_uid`**
   - `pages/detail/detail.js` 第 29 行取 `const uid = session ? session.user.id : '';`，而 `app.js` / `square.js` / `mine.js` 均以 `session.appUid || session.user.id`（即 `canonical_uid`）为准。若用户是通过微信登录并绑定合并到手机号主账号的场景，详情页的 `_mine` 判断（控制「创建分支」按钮显示）以及共鸣/收藏状态查询可能出现偏差。
3. **【合规与文案一致性】`makeHash` 实际为 FNV-1a 32-bit 而非 SHA-256**
   - `utils/analysis.js` 第 152–157 行的 `makeHash` 采用 32 位 FNV-1a 哈希并拼接 `sha256:` 前缀，而多处页面（`home`、`capture`、`legal`）文案写明“生成 SHA-256 指纹”。建议尽快替换为真实 SHA-256 算法（且最好在服务端生成以防篡改），避免技术实现与协议承诺不一致。
4. **【性能扩展性】全表拉取与客户端 O(N²) 计算**
   - `home`、`square`、`graph`、`mine`、`priority` 等页面均在每次 `onShow` 时调用 `listIdeas()` 全量拉取 `ideas` 表，并在客户端循环计算两两跨域汇聚（O(N²)）或拉取全量 `resonances` / `favorites` 计数。在原型阶段体验流畅，但当数据量超过数百条时建议改为服务端分页、聚合视图或缓存策略。
5. **【功能闭环】录音素材尚未持久化或转写**
   - `pages/capture/capture.js` 录音结束后仅将 `res.tempFilePath` 保存在页面内存 `voicePath` 中，最终调用 `createIdea(payload)` 时并未上传或保存该语音文件；如需真正保留语音素材，需接入对象存储（COS / 云存储）与转写流程。
6. **【发布前配置检查】AppID 与依赖锁定版本**
   - `project.config.json` 当前为 `"appid": "touristappid"`，正式提审前需更换为正式个体工商户/企业主体 AppID。
   - `package.json` 中 `@tencent-ai/workbuddy-cloud-sdk` 声明为 `"dev"` 标签（不稳定通道），建议上线前锁定具体稳定版本号并在微信公众平台配置合法请求域名 `https://mp-api.app.workbuddy.host`。
