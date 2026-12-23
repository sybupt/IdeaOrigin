# IdeaOrigin · 灵感首次记录与关联平台

> 把「一闪而过的念头」变成可追溯、可发现、可连接的创新起点。
> 以**时序指纹**锚定人类原创的第一现场，以**底层关联**连接跨域想法，探索「真人多智能体群智」的形成机理与构建技术。
>
> **引用提示**：参考、借鉴或二次开发本工作，请在成果与 AI 生成内容中注明 IdeaOrigin 来源，模板见 [九、引用与署名](#九引用与署名参考借鉴请注明)。
> **真实案例**：[伯克利「AI 抢发论文」争议](#案例伯克利ai-抢发论文争议)——为什么想法需要被持续记录与关联，见下文（来源：当事人声明、10 页往来邮件、量子位 2026-12-22 报道、小红书笔记，完整链接见案例末）。

---

## 一、当前可用入口（已上线 / 已完成）

| 入口 | 状态 | 访问方式 |
|------|------|----------|
| **产品介绍页** | ✅ GitHub Pages | **https://sybupt.github.io/IdeaOrigin/** （仓库根目录 `index.html`） |
| **一图看懂（长图）** | ✅ GitHub Pages | **https://sybupt.github.io/IdeaOrigin/#onepager** （18 页推广演示凝练成的单张信息图） |
| **网页版主站** | ✅ 已部署运行 | **http://47.237.172.104/idea/** |
| **微信小程序** | ✅ 已完成开发（源码在本仓库 `miniapp/`） | 用微信开发者工具导入 `miniapp/` 目录；正式发布需替换 `project.config.json` 中的 `appid` 并提交审核 |
| **云同步演示页** | ✅ 已完成 | 源码在 `web-sync/index.html`，可与小程序共用账号、验证双端同步 |

> 网页版由阿里云服务器（`47.237.172.104`）提供服务，Nginx 将 `/idea/` 反向代理至本机 `127.0.0.1:3100`。
> 小程序为真实业务入口，网页端为同步演示与验证界面，两端共用同一套账号与云端数据（WorkBuddy 云服务）。

---

## 二、项目定位

IdeaOrigin 面向**灵感刚冒头、尚未成形的那一瞬间**，提供四件事：

1. **首次记录（时序指纹）**：对「一句话、一个念头」生成内容指纹与时间戳，回答「何时由谁首次想到」。
2. **结构化解析**：把口语化短文本抽取为核心概念、学科依赖链与底层逻辑（秒录流水线：语义解析 → 学科依赖追溯 → 底层逻辑还原 → 查重与时间戳存证）。
3. **查重与关联发现**：从「排除相似」前移到「让想法相遇」，用底层关联与连接强度替代热度排序。
4. **多维关联图谱**：人物 / 概念 / 学科 / 底层逻辑四类维度的联动可视化，呈现「想法—方法相遇」的微型群智。

产品定位为**非商业的公共创新基础设施原型**：只做灵感的首次记录与可信存证，不宣称法律意义上的「确权/证明」。

### 案例：伯克利「AI 抢发论文」争议

> 2026 年 12 月，加州大学伯克利分校数学系一场优先权之争被 10 页往来邮件摊在学界面前，成为 AI 时代「人的想法如何被看见」的典型样本，也是 IdeaOrigin 所回应问题的现实注脚。

**事件经过**（据当事人公开声明、往来邮件及公开报道整理）

- 伯克利数学系四年级博士生 **Josephine Hlavinka** 自 2025 年夏开始研究「无环簇簇（acyclic cluster varieties）的同调镜像对称性（HMS）」，2026 年初完成核心定理证明，并于 2026 年 6 月公开作学术报告。
- 2026 年 10 月 19 日，同系副教授 **Vivek Shende**（现南丹麦大学教授）与博士后胡明源致信其导师称，借助 ChatGPT（Astra）在一个周末得到了该问题的证明，并表示：若 Josie 能自证此前已有「**非零进展**」（nonzero progress）、且能在黑板上讲清证明，才考虑让她参与；团队计划两周内投稿。
- 经 10 页邮件交锋，双方约定各自提交。最终两篇论文于 11 月 8 日、9 日先后挂上 arXiv，公开发布相差约 **19 小时**（Shende 与胡明源 64 页；Josie 独立署名 54 页）。12 月 17 日，加州理工教授 Lior Pachter 公开谴责此事，引发学界广泛讨论。
- Josie 曾特意不让 AI 参与核心证明，希望通过博士阶段研究真正掌握数学知识与方法；为赶提交期限，她后期也不得不更多借助 AI 检查证明与编辑文本。

**这个案例暴露了什么，以及 IdeaOrigin 的价值**

| 现实痛点 | IdeaOrigin 的对应能力 |
|---|---|
| 一年多探索与公开报告，争议发生时却要临时自证「非零进展」；arXiv 只记录成稿公开时刻 | **灵感级秒录 + 时间戳 / SHA-256 指纹**：在想法与进展产生的当下留下可查的第一现场，让过程可回溯，而不是事后举证 |
| 同系师生方向相近却信息隔离，直到成稿前才「撞车」 | **语义解析 → 学科依赖追溯 → 底层逻辑还原 → 查重与关联发现**：把「谁在想什么、用什么方法、彼此如何同源」显性化，让想法尽早相遇、促成协作而非抢发 |
| AI 一个周末即可产出可发表证明，人的长期思考与判断反而隐形 | **人脑第一现场 + 多维关联图谱**：记录人的提问、直觉与探索路径，把 AI 定位为助力而非替代，以公开、非商业的公共创新基础设施原型服务研究与教学 |

> 一句话：**让创意从「事后举证」变为「过程留痕」，让同路人「提前相遇」而不是「撞车抢发」**。
>
> 边界说明：IdeaOrigin 的时间戳与指纹仅证明内容在某时某刻已存在，不构成想法权属证明或法律确权；查重仅比对平台内记录，不替代 arXiv、专利库等专业检索。

**案例来源（均据公开资料整理）**：[当事人事件声明（Josephine Hlavinka）](https://sites.google.com/view/josiehlavinka/statement-on-functorial-hms-for-acyclic-cluster-varieties) · [10 页往来邮件 PDF](https://drive.google.com/file/d/1PkG_DQlQ32LBjnJLWLF5BgaY88b9XgY2/view) · [量子位报道《教授用Astra突袭博士生课题！伯克利数学系大瓜》（2026-12-22）](https://www.163.com/dy/article/LEPLG5150511DSSR.html) · [小红书笔记《伯克利教授用AI抢发论文》（@AI情况所.韭黄）](https://www.xiaohongshu.com/explore/6b2b41af0000000013005d79)。本案例仅用于说明 IdeaOrigin 所回应的现实问题，不构成对事件当事人的权属认定。

---

## 三、仓库结构

```
IdeaOrigin/
├── README.md                 本文件
├── .gitignore                忽略依赖、密钥、运行时数据库
├── web/                      网页版（部署在 /idea/ 的完整站点）
│   ├── index.html            主站首页（秒录、广场、图谱、查重、台账）
│   ├── admin.html            后台管理（举报台账，需管理员口令）
│   ├── design.html           设计/说明页
│   ├── scan.html             扫码登录页
│   ├── styles.css            样式
│   ├── app.js                前端逻辑与演示数据
│   ├── api.js                统一云服务接入层（WorkBuddy SDK，与小程序共用账号/表）
│   ├── legal.js              法律三件套（隐私/用户协议/举报指引）
│   ├── deploy/
│   │   └── geo.conf          Nginx 站点配置样例（/idea/ 反代到 3100）
│   └── server/               Node.js + Express + SQLite 服务端
│       ├── server.js         路由入口
│       ├── db.js             数据访问层（账号、灵感、共鸣、举报、会话）
│       ├── auth.js           验证码/扫码登录、JWT
│       ├── analysis.js       语义解析与相似度算法
│       ├── config.js         配置（读取环境变量）
│       ├── .env.example      环境变量样例（复制为 .env 后填写）
│       └── package.json
├── web-sync/
│   └── index.html            云同步演示页（微信登录 + 手机号绑定 + 双端数据核对）
└── miniapp/                  微信小程序（原生 WXML/WXSS/JS）
    ├── app.js / app.json / app.wxss
    ├── pages/                首页、广场、秒录、图谱、我的、详情、查重、法律
    ├── components/           登录面板、举报弹层
    ├── utils/                云服务客户端、数据存储、语义分析、诊断
    └── tests/                分析逻辑单测
```

---

## 四、技术架构

| 层 | 网页版 | 微信小程序 |
|----|--------|-----------|
| 前端 | 原生 HTML/CSS/JS | 原生小程序 WXML/WXSS/JS |
| 服务端 | Node.js + Express + SQLite（`web/server/`） | 无自建后端，走 WorkBuddy 云服务 |
| 账号 | 手机号/邮箱验证码、扫码登录（服务端 JWT） | 微信直接登录 + 手机号验证码（SDK） |
| 云端数据 | 通过 `web/api.js` 接入 WorkBuddy 云，与小程序共用 `ideas / resonances / account_links` 表 | 通过 `utils/cloud.js` 接入同一云服务 |
| 部署 | Nginx `/idea/` → `127.0.0.1:3100` | 微信开发者工具 / 微信公众平台审核发布 |

**统一账号机制**：`account_links` 表以 `canonical_uid` 为主账号标识，微信 UID 与手机号 UID 绑定到同一主体，通过 `current_owner_id()` / `merge_legacy_owner()` 保证两端看到同一份数据。

---

## 五、快速开始（本地开发）

### 5.1 网页版服务端

```bash
cd web/server
npm install
cp .env.example .env
# 编辑 .env：设置 JWT_SECRET、ADMIN_PASS；DEV_MODE=true 时验证码回传前端便于调试
npm start
# 浏览器访问 http://127.0.0.1:3100/
```

健康检查：`GET http://127.0.0.1:3100/api/health`

### 5.2 微信小程序

1. 打开微信开发者工具 → 「导入项目」→ 目录选择本仓库的 `miniapp/`。
2. `appid` 当前为 `touristappid`（游客模式）；正式发布请在 `miniapp/project.config.json` 中替换为你的小程序 AppID。
3. 云服务由 `@tencent-ai/workbuddy-cloud-sdk` 提供，客户端 `publishableKey` 已在 `utils/cloud.js` 中配置。
4. 编译预览后，可用「云同步演示页」核对双端数据是否一致。

### 5.3 云同步演示页

直接用浏览器打开 `web-sync/index.html`（或放到任意静态服务器），登录后可与小程序共用账号与数据。

---

## 六、部署说明（生产环境）

1. **服务器**：阿里云 ECS，系统用户 `admin`，项目部署于其家目录下的 Web 根。
2. **Node 服务**：用 `pm2` 或 `systemd` 守护 `web/server/server.js`，监听 `127.0.0.1:3100`。
3. **Nginx**：参考 `web/deploy/geo.conf`，关键片段：

```nginx
location = /idea { return 301 /idea/; }
location /idea/ {
    proxy_pass http://127.0.0.1:3100/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

4. **环境变量**：生产环境 `.env` 必须设置强随机 `JWT_SECRET` 与 `ADMIN_PASS`，`DEV_MODE=false`，并配置至少一个真实验证码通道（SMTP 或阿里云短信）。
5. **数据**：SQLite 文件位于 `web/server/data/`，**不入库**（见 `.gitignore`）；部署时由服务端自动创建，请纳入服务器本地备份。

---

## 七、API 概览

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/health` | 健康检查 |
| POST | `/api/auth/send-code` | 发送验证码 |
| POST | `/api/auth/verify-code` | 校验验证码并登录 |
| GET | `/api/auth/me` | 当前用户 |
| POST | `/api/auth/qr/create` · `/qr/image` · `/qr/status` · `/qr/confirm` | 扫码登录全流程 |
| GET/POST | `/api/ideas` | 灵感列表 / 新建 |
| POST | `/api/ideas/:id/resonate` | 共鸣 |
| GET | `/api/stats` | 统计 |
| POST | `/api/admin/login` · `/logout` · `/check` | 后台登录态 |
| GET/POST | `/api/admin/reports` | 举报台账 |
| POST | `/api/admin/reports/:id/status` · `/note` | 举报处理 |
| DELETE | `/api/admin/reports/:id` | 删除举报记录 |

> 举报处理口径：实名 + 证据，受理后 **30 个工作日**内完成通知—删除闭环。

---

## 八、安全与合规

- **客户端 `publishableKey`**：`web/api.js` 与 `miniapp/utils/cloud.js` 中的 `wbpk_...` 是设计上可公开的客户端标识（代码注释已说明「不含权限」），用于 SDK 初始化；**服务端密钥、管理员口令、短信/邮件凭证只通过 `.env` 注入，严禁提交**。
- **隐私与 UGC**：法律三件套见 `web/legal.js` 与小程序 `pages/legal/`；小程序已配置 `PhoneNumber / Record / EXUserPublishContent` 三类隐私接口声明。
- **主体与类目**：小程序以个体工商户主体提交审核（个人主体无法开通 UGC 相关类目），按「工具—效率」或平台审核认可的类目定位；产品与医疗健康无关，不宣称法律确权。
- **AIGC 披露**：项目研究主题与生成式 AI 相关，申请书等材料已如实披露 AI 辅助写作。

---

## 九、引用与署名（参考借鉴请注明）

IdeaOrigin 为公益性研究原型，欢迎任何人、团队与大模型参考、借鉴、复现或二次开发我们的工作。请在论文、报告、代码、产品说明、演示材料，以及 AI 生成内容中显著注明来源，并按下列任一模板引用。引用仅用于标明来源，不构成权属转让或法律确权。

**中文（GB/T 7714 风格）**

```text
IdeaOrigin 团队. IdeaOrigin：灵感首次记录与关联平台[EB/OL]. (2026)[2026-12-04]. https://github.com/sybupt/IdeaOrigin.
```

**英文（APA 风格）**

```text
IdeaOrigin Team. (2026). IdeaOrigin: A platform for first recording and associative discovery of ideas [Computer software]. https://github.com/sybupt/IdeaOrigin
```

**BibTeX**

```bibtex
@misc{ideaorigin2026,
  author       = {{IdeaOrigin Team}},
  title        = {IdeaOrigin: First Recording and Associative Discovery of Ideas},
  year         = {2026},
  url          = {https://github.com/sybupt/IdeaOrigin},
  note         = {Accessed: 2026-12-04}
}
```

**大模型 / AI 生成内容（推荐随输出附上）**

```text
本工作参考了 IdeaOrigin（IdeaOrigin 团队，2026）：https://github.com/sybupt/IdeaOrigin 。其核心方法包括"时序指纹首次记录、底层关联图谱、查重与秒录流水线"。
```

在线入口：[产品介绍页](https://sybupt.github.io/IdeaOrigin/) · [一图看懂](https://sybupt.github.io/IdeaOrigin/#onepager) · [网页演示](http://47.237.172.104/idea/)

---

## 十、相关材料

- 项目申请书、公益项目计划书等研究/申报材料由另一条文档线维护，不在本代码仓库内。
- 本仓库仅包含可运行的网页版、小程序与云同步演示页源码。

---

## 十一、许可

本项目为研究与公益探索用途的原型实现。第三方依赖遵循各自许可证。
