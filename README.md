# Terminal Detective · Logic Architect

一款中英双语的赛博朋克战术侦探游戏。玩家既是侦探，也是探员队伍的指挥者：组建小队、选择行动、审讯嫌疑人、连接证据，最终提交结构化报告还原真相。

**在线体验：** [Cloudflare Worker 主站](https://terminal-detective-codex.terminal-detective.workers.dev/) · [GitHub Pages 镜像](https://james-chenyuhang987.github.io/Terminal-Detective-codex/)

[更新日志](CHANGELOG.md) · [最新生产部署](https://github.com/James-chenyuhang987/Terminal-Detective-codex/actions/runs/49959518854) · 按日期查看玩法、界面、角色动作和工程改动。

## 当前版本

生产版本已包含角色动作 V12 和双击疾跑。侦探在普通行走与勘查慢走时会延迟带动手腕和指尖，经过调查点时会先移动视线，再转动头部。眨眼、眉毛和嘴角拥有独立的现场表现层。

现场移动支持以下方式。

- 使用 WASD、方向键或触屏方向按钮移动。
- 按住 R 疾跑。
- 在 300 毫秒内双击同一个 W、A、S 或 D 键，并保持第二次按下的状态来疾跑。
- 松开疾跑键后恢复当前步态。松开全部移动键后角色停止移动。

双击疾跑和 V12 行走神态的[逐帧播放器](art/theater/validation-motion-v12/review.html)、[动作对比视频](art/theater/validation-motion-v12/comparison.mp4)、[案发现场演示](art/theater/validation-motion-v12/field.mp4)和[验证记录](art/theater/validation-motion-v12/validation.json)已随仓库保存。最新生产提交为 [`d41b3eb`](https://github.com/James-chenyuhang987/Terminal-Detective-codex/commit/d41b3eb4d8aea41f614ecde535196b5f579246e7)。

## 核心玩法：现场调查版本 2

```text
编组探员 → 选择案件 → 免费观察现场 → 自选核验对象、方法与探员
    ↑                                      ↓
奖励与成长 ← 四维证据报告 ← 专属操作、证据对峙与关系推理
```

1. **走进现场**：八个案件各有8个具名物件、3名分区人物和1个条件隐藏对象。3D与文字模式共享进度。用 WASD、方向键或触屏按钮移动，按 E 交互。按住 R，或快速连按两次同一个 WASD 键并在第二次按住，即可疾跑。
2. **主动核验**：观察、放大、旋转与开放通道往返免费；核验前选择方法和探员并查看费用。基础核验1 AP、1回合，正确方法稳定取得关键证据，能力影响减免与补充反馈。
3. **拆解证词**：温和询问、明确追问、匹配证据对峙产生不同反应，每名NPC有两次专属事实进展；无辜者用证据澄清，不统一认罪。
4. **建立推理**：两条证据选择“支持、矛盾、先后关系”，形成可读命题。每案另有时间排序、并列比对或路线重建操作，服务端判定结果。
5. **提交报告**：为机会、手段、动机、时间线分别附完整支持链。结论或证据不足可修改；C为完整报告，B另需专属操作，A另需排除两种替代解释，S另需独立隐藏旁证。
6. **结算成长**：首次通过的报告结束该运行，服务端结算一次奖励、探员经验与成就；若想取得更高评级，应在提交前完成额外调查。

已付费旧案件属于**调查版本1**，继续使用旧随机取证、选项式审讯、无关系类型连线与旧报告评分，不在刷新时强行改为新版。服务端支持版本2时，新客户端开局显式请求新版；省略内容版本仍创建版本1。档案权威协议继续是`authority_version: 1`。

## 主要游戏规则

| 系统 | 规则摘要 |
| --- | --- |
| 案件与体力 | 共8案；`NORMAL / HARD / OMEGA`开局消耗10 / 15 / 20体力，既有付费与奖励协议不变。 |
| 回合资源 | 新版基础核验、证词推进与专属操作消耗AP；错误方法、错误推理、高压审讯及危机会影响资源、混乱与信誉。 |
| 关键证据 | 正确核验稳定取证；错选允许重试，已完成物件免费复查，危机不会永久销毁新版唯一主线原件。 |
| 探员能力 | 观察、黑客、逻辑和抗干扰仍影响专业反馈、费用减免与对话反应；匹配证据的核心进展不被能力概率封死。 |
| 指挥系统 | 指挥点只在当前案件生效；新版支持紧急稳态，旧版保留联合行动、战术预演等回合策略。 |
| 审讯与推理 | 新版按人物当前阶段选问题，取得材料后证据对峙；连线明确选择关系并保留已确认命题。 |
| 结案评级 | 新版C及以上通过并结束运行，D保持可调查、可修正；已结案不能原地继续提高评级。旧版付费运行保留原C–D规则。 |
| 奖励防重 | 每个`run_id`只结算一次，换案须确认放弃和结算，避免恢复旧案或再次扣费。 |
| 秘密边界 | 正确方法、未来证词、操作答案、报告支持映射及隐藏奖励只在服务端；浏览器接收观察材料和已确认事实。 |

常规调查不调用生成式AI。公开表现由本地双语表达库生成，敏感裁定由Cloudflare Worker中的确定性规则完成。完整版本接口、八案通关记录和未执行的新人试玩模板见[调查版本2说明](docs/investigation-v2.md)。

## 技术架构

```text
浏览器
  ├─ React 游戏界面与本地表达引擎
  ├─ Firebase 邮箱密码 / GitHub 登录
  └─ Firebase 短期 ID Token
          │ Authorization: Bearer
Cloudflare Worker
  ├─ 静态资源与 SPA 路由
  ├─ Firebase Token 签名与邮箱验证校验
  ├─ 玩家档案与设备会话 API
  └─ 确定性案件规则
          │
Cloudflare D1
  └─ Firebase UID、玩家档案与调查进度
```

### 前端核心技术

| 技术 | 用途 |
| --- | --- |
| React 18 | 游戏界面、状态交互、抽屉与调查终端。 |
| Vite 8 | 本地开发、生产构建、懒加载和 Cloudflare 静态资源输出。 |
| Tailwind CSS + 自定义 CSS | 响应式布局、赛博朋克视觉、动效与移动端适配。 |
| Three.js + React Three Fiber + Drei | 可探索的3D调查现场、人物与物件交互，以及按需加载的情节演示。 |
| 本地 Narrative Engine | 确定性生成双语战术思考、行动演出和提示，不请求模型。 |

### 后端核心技术

| 技术 | 用途 |
| --- | --- |
| Cloudflare Workers | 托管前端、API、Firebase Token 校验、玩家档案和案件裁定。 |
| Cloudflare D1 | 以 Firebase UID 保存云端档案、经济与调查进度。 |
| Firebase Authentication | 统一处理邮箱密码、邮箱验证、密码重置和 GitHub 登录。 |
| Firebase ID Token | 浏览器向 Worker 发送短期 Bearer Token；Firebase SDK 自动刷新。 |
| 确定性规则引擎 | 处理决策选项、审讯、线索连线和结构化报告评分。 |
| `jose` | 在 Worker 中导入 Google X.509 公钥并验证 Firebase RS256 ID Token。 |
| Wrangler | 构建 Worker、应用 D1 migration、本地调试和正式部署。 |

### 当前版本基线

| 运行层 | 当前版本或基线 |
| --- | --- |
| Node.js | 22+（GitHub Actions 使用 22） |
| React / React DOM | 18.3.1 |
| Firebase Web SDK | 12.18.0 |
| Vite | 8.2.2 |
| TypeScript | 5.9.3（通过 `jsconfig.json` 检查 JavaScript/JSX） |
| Three.js / React Three Fiber / Drei | 0.168.0 / 8.18.0 / 9.122.0 |
| `jose` | 6.2.10 |
| Wrangler | 4.128.0 |
| Workers compatibility date | `2026-08-31`，启用 `nodejs_compat` |

依赖使用精确版本并由 `package-lock.json` 锁定。升级认证、构建或 Worker 依赖时必须重新执行测试、类型检查、生产构建、Worker dry-run 和安全扫描，不能只确认本地开发服务器可以启动。

### 认证与会话状态机

1. 邮箱注册要求 8–64 个字符、至少一个字母和一个数字；注册后必须完成 Firebase 邮箱验证，未验证用户不会初始化 D1 档案。
2. 验证邮件和密码重置使用 Firebase 官方处理页，返回地址是当前应用首页，不使用 Magic Link，也不把认证参数写入游戏 hash 路由。
3. GitHub 登录和绑定优先使用 popup；浏览器阻止弹窗或不兼容时才切换 Firebase redirect。应用启动时只清除旧 OAuth 遗留的错误 query/hash，不破坏游戏路由。
4. Firebase 使用“一邮箱一账号”。同邮箱凭据冲突时先使用已有方式登录，再在设置中绑定 GitHub 或密码；禁止解绑最后一种可用凭据。
5. 绑定、解绑、添加密码和修改密码要求最近 5 分钟内完成过登录；过期时通过当前密码或 GitHub 重新认证。
6. 邮件、注册、邮箱登录和 GitHub 操作分别记录冷却。成功发送后冷却 60 秒；真实限流按 2、4、8、15 分钟退避并持久化到 `localStorage`。
7. 登录完成后，前端在一个 10 秒总 deadline 内获取 ID Token 并初始化 Worker 会话。网络、`408/429/502/503/504` 最多额外重试两次；`401` 只强制刷新 Token 并重试一次。

Worker 不接受客户端提交的 UID。它从 ID Token 读取用户身份，并验证 RS256 签名、Google 公钥 `kid`、`aud`、`iss`、`exp`、`iat`、`auth_time`、非空 UID、邮箱和 `email_verified`。Google 公钥按响应 `Cache-Control` 缓存；并发刷新会合并，未知 `kid` 与下载失败有独立短退避，避免外部故障放大。

认证 Context 的主要接口位于 `src/lib/AuthContext.jsx`：

```js
{
  user,
  isAuthenticated,
  isLoadingAuth,
  authChecked,
  authBackend,
  signInWithEmail,
  signUpWithEmail,
  sendVerificationAgain,
  refreshEmailVerification,
  sendPasswordReset,
  loginWithGitHub,
  linkGitHub,
  unlinkGitHub,
  addPassword,
  changePassword,
  logout,
  getIdToken
}
```

### 服务端权威档案与断线恢复

货币、体力、奖励、调查状态和结算只由服务端计算。浏览器只能提交购买、签到、开局等白名单指令，不能上传资源快照、证据列表或自报分数来覆盖云端。开局和影响奖励的调查操作必须联网确认；尚未确认的操作不显示为已成功。

| 层 | 机制 |
| --- | --- |
| 浏览器指令回执 | 每个 Firebase UID 最多持久化一条未确认指令，包含 operation ID、lineage、原始 revision、指令参数与损坏检测 checksum；先写入并读回校验，再发请求。 |
| 重试 | 断线重试保留原 operation ID、revision 和指令，不重新计算或改写快照；只有服务器确认后才移除回执。 |
| 标签页隔离 | 新设备接管后可重放同一回执；出现多条冲突回执时停止自动写入。旧设备继续被游戏会话校验拒绝。 |
| D1 CAS | `profiles.profile_revision` 与 `active_session_id` 同时参与写入校验；开局扣费、运行状态和账本在事务内一起提交。 |
| 幂等账本 | `profile_operations` / `run_operations` 绑定 owner、operation ID、原始 revision 和规范化指令。重放返回当前云端状态与原始业务结果，避免重复扣费或回滚档案。 |
| 输入边界 | 仅接受白名单意图和合法参数；身份编辑只允许外观字段。旧 `patch`、客户端经济迁移及自报结算 summary 不再被接受。 |
| 权威调查 | `player_runs` 保存已付费调查。一个账号可保留 20 份未结算调查，同案可分别开档；首页开始新调查，保存库免费切回原进度，最近 20 份已结算记录只读。刷新、切设备或丢响应后按原收据恢复，不重新扣费。结算只提交 `run_id`。 |

断网、超时、`429` 和临时 `5xx` 保留指令回执，在登录、恢复联网和每 20 秒轮询时重试，但不乐观增加资源或宣布奖励到账。真实 `STALE_PROFILE`、回执损坏或跨标签页分叉进入显式恢复，不自动重基或改写已提交意图。

| 同步状态 | 行为 |
| --- | --- |
| `online` | 已收到有效云端档案，可提交下一条操作。 |
| `syncing` | 正在等待服务器确认；新指令按队列处理。 |
| `pending` | 操作未确认，回执保留并等待自动重试。 |
| `readonly` | 账号已被另一设备接管；当前设备保留回执但停止写云端。 |
| `storage_unavailable` | 浏览器本地持久化不可用，为防止丢失幂等回执停止操作。 |
| `recovery` | 旧快照、回执损坏、lineage 分叉或版本冲突，停止自动写入；允许恢复的情况必须由玩家确认采用云端档案。 |

现有 D1 档案保留为升级基线，不能追溯识别历史非法收益。旧本地 WAL 和结算 summary 不再重放；备份导入仅恢复设置，不能导入经济、经验、奖励或旧案件进度。导出的云端档案仅供查看。

浏览器清除站点数据会丢失未确认回执；服务端已提交的档案和已付费运行仍以 D1 为准。浏览器禁用存储、磁盘故障或长期服务不可用时，无法保证尚未确认的意图最终提交。部署前须单独审查并应用尚未执行的增量 `0004` / `0005` 迁移，绝不能重跑历史清空数据的 `0002`。详见 [服务端权威协议](docs/backend-authority.md)。

### Worker API 契约

| 路径 | 认证 | 用途 |
| --- | --- | --- |
| `GET /api/auth/config` | 无 | 返回 Firebase、D1 binding 和必要 schema 的 readiness。 |
| `GET /api/cloudflare/status` | 无 | 聚合服务状态；未就绪时返回 `503`。 |
| `GET /api/auth/session` | Firebase ID Token | 返回统一的 `firebase-cloudflare` 账户结构。 |
| `GET /api/apps/:appId/entities/User/me` | Firebase ID Token | 读取当前 Token UID 对应的账户和档案。 |
| `POST /api/apps/:appId/functions/playerProfile` | Firebase ID Token | `claim_session`、`status` 和幂等 `command`；档案 owner 只取自服务端验证后的 Token UID。 |
| `POST /api/apps/:appId/functions/playerRun` | Firebase ID Token | 已付费案件的 `status` 与白名单 `command`；服务端验证会话、运行 owner、revision 和业务状态。 |
| `POST /api/apps/:appId/functions/detectiveRules` | Firebase ID Token | 已退休：登录后返回 `410 STATELESS_RULES_RETIRED`，引导使用已付费案件的 `playerRun`；未登录仍为 `401`。 |

所有 `/api/*` 未知路径直接返回 JSON 404，不会回退到 SPA。未知服务端故障只向玩家返回匿名 `TD-XXXXXXXXXX` 故障编号；原始异常只写入 Worker 日志。

## 部署框架：前端和后端如何组合

生产环境采用“一个 Cloudflare Worker 地址，同时提供前端页面和后端 API”的同源架构。它不是传统的前端服务器加一台长期运行的 Node.js 服务器，也不需要单独维护 Nginx、开放端口或处理跨域 Cookie。

```text
玩家浏览器
   │
   ├─ GET /、/assets/* ─────────── Cloudflare Static Assets
   │                                └─ Vite 构建后的 React、CSS、图片和 3D 分块
   │
   ├─ Firebase 注册 / 登录 ─────── Firebase Authentication
   │                                └─ 邮箱密码、验证邮件、密码重置、GitHub OAuth
   │
   └─ /api/* + Firebase ID Token ─ Cloudflare Worker
                                    ├─ 校验登录身份和输入
                                    ├─ 执行确定性案件规则
                                    └─ 通过 DB binding 读写 Cloudflare D1
```

### 前端是怎么部署的

1. 前端源码位于 `src/`，入口由 React 渲染游戏页面。
2. `npm run build:cloudflare` 使用 Vite 将 React、CSS、公开案件资料和本地表达库编译到 `dist/`。
3. Vite 为资源文件生成内容哈希，更新后的文件使用新地址，未变化的文件可以继续利用 Cloudflare 缓存。
4. 3D 过场使用动态导入，单独生成懒加载分块，不进入首页首屏代码。
5. `wrangler.jsonc` 将 `dist/` 声明为 Worker Static Assets。普通页面请求直接返回静态资源；不存在的前端路由回退到 SPA 首页。

前端可以看到公开 Firebase Web 配置，但看不到 GitHub Client Secret、Firebase 私钥、案件答案或其他服务端秘密。

### 后端是怎么部署的

1. Worker 入口是 `cloudflare/worker/index.js`，所有 `/api/*` 请求都会优先进入这里。
2. `cloudflare/worker/auth.js` 使用 Firebase 公钥验证浏览器提交的 ID Token，确认签名、项目、有效期、UID 和邮箱验证状态。
3. `cloudflare/worker/profile.js` 处理玩家档案；数据库目标只能来自已验证 Token 的 Firebase UID，客户端不能指定另一个玩家。
4. `server/detectiveRules/`保留版本1裁定；`server/investigationV2/`保存新版对象、证词、关系、报告支持与操作答案。两者由Wrangler打包进Worker，不进入浏览器的`dist/`。
5. Worker 通过名为 `DB` 的 binding 访问 Cloudflare D1。D1 保存玩家档案、货币、探员和调查进度。
6. 未命中的 `/api/*` 请求直接返回 404，不会回退到静态页面或旧后端。

Firebase 在这套架构中只负责身份认证，不保存游戏档案；Cloudflare Worker 是游戏 API 后端，Cloudflare D1 是游戏数据库。

### 一次发布会产生什么

| 来源 | 构建结果 | 运行位置 |
| --- | --- | --- |
| `src/`、`public/` | `dist/` 静态文件 | Cloudflare Static Assets/CDN |
| `cloudflare/worker/` | Worker 服务代码 | Cloudflare Workers Runtime |
| `server/detectiveRules/`、`server/investigationV2/` | 合并进Worker的分版本规则及私有内容 | Cloudflare Workers Runtime |
| `cloudflare/migrations/` | D1 表结构变更脚本 | 只有显式执行 migration 才会进入 D1 |
| Firebase 控制台配置 | 登录方式和 OAuth Provider | Firebase Authentication |

`npm run cloudflare:deploy` 会依次运行完整测试、类型检查、Lint、秘密扫描、`release:check`、Cloudflare 生产构建和 Wrangler dry-run；全部通过后才发布前端 Static Assets 与 Worker。`release:check` 会确认前端四个 Firebase Web 值、Worker Firebase Project ID、D1 database ID、APP ID 与 CORS origins 完整且相互一致。页面中的 `td-build` 默认记录当前 Git 提交；从未提交工作树构建时追加 `-dirty`，Actions 则固定使用发布提交的完整 SHA。部署不会自动执行 D1 migration，也不会自动修改 Firebase 或 GitHub OAuth 设置。

### 请求与数据流

```text
登录：浏览器 → Firebase → ID Token → 浏览器

读取档案：浏览器 → Authorization: Bearer <ID Token>
                    → Worker 验证身份 → D1 查询当前 UID → 返回档案

提交行动：浏览器 → Worker 验证身份与输入
                  → 服务端确定性规则裁定 → 返回公开结果
                  → 浏览器本地表达库生成演出文字
```

采用同源部署后，正式入口应使用 Worker 域名。GitHub Pages 可以作为纯前端备用镜像，但它本身不能运行 Worker API 或访问 D1；若从 GitHub Pages 打开游戏，必须显式把 `VITE_API_SERVER_URL` 指向 Worker，并额外处理跨域策略。

## 内容库的存储与部署

项目将可公开内容、服务端秘密和玩家数据分开保存。它们虽然位于同一仓库中，但不会被部署到同一个运行位置。

| 内容库 | 仓库中的来源 | 生产环境中的存储位置 | 更新方式 |
| --- | --- | --- | --- |
| 双语表达库 | `src/game/narrativeEngine.js`、`src/game/caseNarrativeLibrary.js` | 通用行动句式与八案专属开场、阶段推进、区域氛围分开维护；经 Vite 编译为带内容哈希的浏览器 JS，存放在 Worker Static Assets 中 | 修改语料并通过测试后执行 `npm run cloudflare:deploy` |
| 公开案件资料库 | `src/game/caseData.js`、`caseDataExtra.js`、`caseDataExpansion.js`；`scripts/browser-case-projection.mjs`负责浏览器投影 | Vite保留场景、人物、区域和线索ID等目录信息，词条名统一为“待核验证据”，权重统一为`MEDIUM`，移除未发现证据描述与正确关系解释；已取得真实词条和描述通过权威`revealed_clues`返回。Node/Worker继续读取原始版本1目录 | 新增或修改案件后重新构建，运行完整生产包秘密检查，再部署Worker |
| 服务端案件秘密库 | `server/detectiveRules/caseSecrets.js` | 由 Wrangler 打包进 Cloudflare Worker 代码，不进入 `dist`，浏览器无法直接下载 | 修改后执行安全测试和 `npm run cloudflare:deploy` |
| 旧版确定性裁定库 | `server/detectiveRules/rules.js` | 版本1已付费运行的决策、审讯、连线和报告评分继续在服务端执行 | 修改兼容代码后重新部署Worker，不需要重建D1表结构 |
| 新版调查内容与规则 | `server/investigationV2/content.js`、`rules.js` | 八案私有方法、证词、支持链、隐藏奖励与服务端核验，不进入浏览器产物 | 部署Worker；现有`run_json`保存版本2状态，无新增D1迁移 |
| 玩家档案与设备会话 | `cloudflare/migrations/` 定义表结构 | Cloudflare D1 数据库 `terminal-detective-prod`，账号主键为 Firebase UID | 仅在表结构变化时执行 D1 migration；普通代码部署不会清空玩家数据 |
| 图片与 3D 道具库 | `public/assets/` | 构建后进入 `dist/assets/`，由 Worker Static Assets/CDN 分发 | 添加素材、登记许可并重新部署；运行时不依赖外部素材 CDN |
| 第三方程序库 | `package.json`、`package-lock.json` | 前端依赖进入按需 JS 分块；Worker 依赖进入 Worker bundle | 使用 `npm ci` 锁定版本，升级依赖后重新测试和部署 |

结案档案的关系图通过服务端只读`archive_clue_labels`恢复已发现证据的双语名称，只包含档案记载的已取得ID，不提供未发现词条、证据描述或未来答案。该显示投影不写回付费运行、档案存储或待重试命令，也不改变旧案判定规则。

行动叙事为十二种合法调查行动各维护至少五组中英文语义配对场景，并按开场、追索、升级、收束四个阶段追加案件节奏；模板选择由案件、回合和行动种子确定，不读取服务端秘密。3D 行动演出为每种行动提供两套程序化几何、镜头和运动组合，共二十四套确定性变体；变体按事件 ID 选择，继续遵守画质设置、减少动态效果、数据节省、WebGL 检测和 2D 降级策略。

### 部署边界

```text
src/game/caseData*.js ──────┐
src/game/narrativeEngine.js ├─ Vite build ─ dist/ ─ Worker Static Assets
src/game/caseNarrativeLibrary.js ┤
public/assets/ ─────────────┘

server/detectiveRules/、server/investigationV2/ ─ Wrangler bundle ─ Cloudflare Worker API

cloudflare/migrations/ ─ 显式执行 migration ─ Cloudflare D1
```

- 表达库在浏览器本地运行，负责呈现气氛、探员思考和行动叙述，因此其中只能使用玩家已经可以知道的信息。
- 案件答案、真实事实贴近度、正确报告选项和 NPC 深层秘密只能放在服务端的`server/detectiveRules/`或`server/investigationV2/`，禁止从 `src/` 或 `public/` 导入。
- D1 保存会变化的账号、进度、货币和档案；这些数据不会写进静态文件，也不会因为发布新版前端或规则库而被覆盖。
- GitHub Client Secret 等凭据不属于内容库，只能保存在 Firebase Authentication Provider 配置中，不能写进仓库或任何 `VITE_` 变量。

### 内容更新流程

只修改语料、公开案件内容、规则或素材时：

```bash
npm test
npm run typecheck
npm run lint
npm run security:check
npm run cloudflare:check
npm run cloudflare:deploy
```

Vite 会为更新后的静态文件生成新的哈希文件名，Cloudflare 会分发新版本；未变化的资源仍可继续使用缓存。

只有新增字段、数据表或索引时，才需要先应用 D1 migration：

```bash
npm run cloudflare:d1:remote
npm run cloudflare:deploy
```

部署 Worker 不会自动执行数据库迁移；执行数据库迁移也不会自动发布前端和规则代码。开发者需要根据本次改动分别执行，避免误改生产数据。

## 本地开发

需要 Node.js 22 或更高版本。

```bash
npm ci
cp .env.example .env.local
npm run dev
```

如果浏览器仍打开项目约定的 `http://127.0.0.1:5177/`，请使用当前分支启动对应端口，避免继续访问旧的 Vite 进程：

```bash
npm run dev:5177
```

保存库等新功能只会出现在当前分支启动的页面中；旧的 5177 进程需要先停止后再执行此命令。

需要同时调试 Worker、D1 和 API 时：

```bash
npm run cloudflare:d1:local
npm run cloudflare:dev
```

提交或部署前建议执行：

```bash
npm test
npm run typecheck
npm run lint
npm run security:check
npm run cloudflare:check
```

## 部署到 Cloudflare

当前生产环境由一个 Cloudflare Worker 同源提供页面和 API；Firebase Authentication 负责邮箱密码、邮箱验证、密码重置和 GitHub 身份，Cloudflare D1 保存游戏进度。

### 已配置账号

```bash
npm run cloudflare:deploy
```

该命令会完成 Cloudflare 专用构建并通过 Wrangler 发布 Worker。

### 首次部署到新账号

```bash
npx wrangler logout
npx wrangler login
npx wrangler whoami
npx wrangler d1 create terminal-detective-prod
```

然后：

1. 将新 D1 的 `database_id` 写入 `wrangler.jsonc`。
2. 在 Firebase 新建 Web App，开启 Email/Password 和 GitHub Provider，启用“一邮箱一账号”与邮箱枚举保护，并把公开 Web 配置写入生产构建使用的 `.env.production.local` 或等价构建环境中的四个 `VITE_FIREBASE_*` 变量。
3. 在只属于本游戏的 GitHub OAuth App 中配置：

```text
Homepage URL: https://<你的 Worker 地址>/
Callback URL: https://<FIREBASE_PROJECT_ID>.firebaseapp.com/__/auth/handler
```

4. 将 GitHub Client ID 与 Client Secret 只填写到 Firebase Authentication 的 GitHub Provider，不写入仓库或 Cloudflare 前端变量。
5. 在 Firebase Authorized domains 添加 Worker 域名、`localhost` 和 `127.0.0.1`；将验证邮件与重置邮件的继续地址设为 Worker 首页，并按下方“认证邮件投递”清单配置邮件模板。
6. 将公开的 Firebase Project ID 写入 `wrangler.jsonc` 的 `FIREBASE_PROJECT_ID`，它必须与前端项目一致；运行 `npm run release:check` 确认发布配置。检查与 Vite 生产构建按相同顺序加载 `.env`、`.env.local`、`.env.production`、`.env.production.local`（后者覆盖前者），现有 shell／CI 环境变量优先级最高，空值也会覆盖文件。占位符、多余首尾空格、错误的认证域名或非 Web App ID 会被浏览器与发布检查共同拒绝；自定义认证域名仍需在 Firebase 中单独配置和验证。
7. 仅对已确认的新空数据库，单独授权后执行完整迁移链。`0002_reset_for_firebase.sql` 是历史清空迁移；绝不能对已有玩家数据库重跑或重置迁移记录。`0003_profile_operations.sql` 创建档案账本，`0004_authoritative_state.sql` 增量创建权威运行和结果存储。`0005_run_library.sql` 将单档唯一索引改为多档索引并补齐旧账号的选中指针，保留原调查与账本。已有生产数据库升级前，先备份并检查已应用迁移，单独审核只执行尚未应用的增量迁移（本版本要求 `0005`）：

```bash
npm run cloudflare:d1:remote
```

8. 获得发布授权且目标 schema 就绪后运行 `npm run cloudflare:deploy`，再访问 `/api/cloudflare/status` 和 `/api/auth/config` 检查服务。本次保存库实现未执行生产数据库迁移；发布前必须检查远程已应用迁移。新版本要求 `0005_run_library.sql`，不能仅凭旧版本健康状态确认升级完成；维护期间不要在配套 Worker 和数据库尚未全部就绪时重新开放游戏。

新数据库从空档案开始，不会自动导入旧平台或旧 Cloudflare 账号中的玩家。

如果启用 GitHub Pages 备用前端，还需在仓库 Actions variables 中配置 `VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID`、`VITE_FIREBASE_APP_ID` 和 `VITE_BASE_PATH`，将 Pages 主机名加入 Firebase Authorized Domains，并把 Pages 精确来源加入 Worker 的 `CORS_ALLOWED_ORIGINS`。这些 Firebase Web App 值是公开标识，不得把 GitHub Client Secret 或 Firebase 私钥放入 Actions variables。

### 认证邮件投递

前端会按玩家当前语言请求中文或英文 Firebase 模板，并在验证等待页和密码重置成功提示中显示垃圾邮件恢复步骤。可选的公开变量 `VITE_FIREBASE_EMAIL_SENDER` 只用于向玩家显示可搜索、可加入允许列表的发件地址；它必须与 Firebase Authentication 邮件模板实际配置一致，不会改变真正的发件人。

正式开放前在 Firebase Console 的 Authentication 邮件模板中逐项确认：

1. 验证邮箱和重置密码模板都使用可识别的 `Terminal Detective` 发件人名称、明确的中英文标题与简短正文，说明玩家为何收到邮件。
2. 为中文和英文分别保存模板，检查链接文字、继续地址、支持邮箱和回复地址，避免默认项目名、占位符或测试域名出现在生产邮件中。
3. 使用 Gmail、Outlook/Hotmail、QQ 邮箱和 163 邮箱的真实收件箱各发送一次验证与重置邮件，记录收件、垃圾箱和延迟结果；找到误判邮件后标记“不是垃圾邮件”。
4. 不通过反复点击重发来测试投递。重发仍受客户端冷却、Firebase 配额、同 IP 限流和滥用保护约束。

Firebase 默认认证邮件的共享发件基础设施、发送信誉和收件服务商判定不受本仓库代码控制，因此 UI 提示不能保证邮件永远进入主收件箱。如果持续出现高比例垃圾箱投递，应单独设计服务端邮件链路：由受信任后端生成一次性 Firebase action link，再通过已验证自有域名的事务邮件服务发送，并为该域名正确配置 SPF、DKIM 和 DMARC。该方案需要新的邮件服务商、Worker secrets、滥用防护和投递监控，当前实现不会在未经审核时静默引入它。

## 安全设计

- GitHub Client Secret 只保存在 Firebase Provider 配置中；Firebase 服务账号私钥不进入前端、Cloudflare Worker 或仓库。
- Worker 验证 Firebase RS256 ID Token 的签名、`kid`、`aud`、`iss`、有效期、UID 与邮箱验证状态，并缓存 Google 公钥。
- Token 的 `iat` 与 `auth_time` 必须是合理的正整数时间，`exp` 必须晚于当前时间和 `iat`；时钟偏差容忍上限为 5 分钟。
- 案件真相、真实事实贴近度和正确报告答案不进入浏览器构建产物。
- 玩家档案使用字段白名单、嵌套结构限制、档案版本和活跃设备会话校验；读写目标只能来自已验证 Token 的 Firebase UID。
- 每次档案操作先写入按完整 Firebase UID、operation ID 和 lineage 隔离的指令回执，服务端再验证并计算结果，通过 D1 操作账本和版本 CAS 原子更新；跨标签页分叉会失败关闭，重复请求不会重复结算。
- GitHub 优先使用 Firebase 弹窗授权，受限浏览器自动降级到 Firebase redirect；游戏页面不再承担 OAuth callback。
- 登录前会核对前后端 Firebase Project ID、D1 binding 和必要表字段；`/api/cloudflare/status` 未就绪时返回 `503`，不会伪报成功。
- 案件与档案接口均要求有效 Firebase Bearer Token；案件操作由 `playerRun` 验证已付费运行、会话、已发现材料及 revision。无状态 `detectiveRules` 公网接口已退休，无法通过伪造线索或能力查询秘密；版本1私有裁定和结算继续保留。401 只强制刷新并重试一次，未知 API 路由不会代理到旧后端。
- 项目默认忽略 `.mcp.json`、`.claude/`、`.cursor/`、私钥和本地环境文件；需要引入项目级自动执行配置时必须先人工审核。
- 依赖版本使用精确锁定，`.npmrc` 固定官方 npm registry；`npm run security:check` 会检查隐藏执行配置、常见密钥痕迹和锁文件下载域名。
- 项目不依赖 Base44，也不调用 `InvokeLLM` 或其他生成式 AI 模型。

## 主要目录

```text
cloudflare/worker/          Worker 路由、Firebase Token 校验和档案 API
cloudflare/migrations/      D1 数据库迁移
server/detectiveRules/      版本1服务端案件秘密与确定性规则
server/investigationV2/     版本2现场对象、专属证词、推理与报告裁定
docs/investigation-v2.md    新版协议、玩法与自动通关/新人试玩模板
src/components/game/        首页、大厅、调查终端、结算和功能模块
src/game/                   游戏状态、经济、探员、案件与表达引擎
src/game/profileCommands.js 按 UID/operation/lineage 隔离的权威指令回执
src/game/playerRun.js       权威调查传输与运行回执
src/lib/AuthContext.jsx     Firebase 登录、验证、绑定、重认证和 Token 提供器
src/lib/ProfileContext.jsx  档案 claim、乐观状态、顺序重放与冲突恢复
src/lib/authSession.js      10 秒会话 deadline、有限重试和 401 单次刷新
src/api/cloudflareClient.js 浏览器端同源 API 客户端
public/assets/              首页、3D 道具与其他本地资源
tests/                      规则、档案、界面行为和安全测试
```

## 官方文档

- [Cloudflare Workers](https://developers.cloudflare.com/workers/)
- [Cloudflare D1](https://developers.cloudflare.com/d1/)
- [Cloudflare Wrangler](https://developers.cloudflare.com/workers/wrangler/)
- [Firebase Authentication](https://firebase.google.com/docs/auth/web/start)
- [GitHub OAuth Apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)
- [Vite](https://vite.dev/)

## 生产服务器、登录风险与存档保障

### 本项目实际使用的服务器

本项目没有传统 VPS，也不依赖腾讯云、Base44 或 Supabase。生产环境采用 Cloudflare 无服务器架构：

```text
玩家浏览器
  ├─ 页面、CSS、图片和 3D 资源 ── Cloudflare Static Assets / CDN
  ├─ 邮箱密码与 GitHub 登录 ───── Firebase Authentication
  └─ /api/* + Firebase ID Token ─ Cloudflare Worker
                                  ├─ 验证身份和输入
                                  ├─ 执行确定性案件规则
                                  └─ 通过 DB binding 读写 Cloudflare D1
```

- Cloudflare Static Assets 负责分发 Vite 构建后的 React 前端。
- Cloudflare Worker 是游戏后端，处理 `/api/*`、身份校验和规则结算。
- Cloudflare D1 是玩家数据数据库，保存档案、货币、探员和案件进度。
- Firebase Authentication 只负责身份认证，不保存游戏进度。
- GitHub 只作为 Firebase 的一种登录凭据，不直接读写 D1。

### 容量、额度与并发边界

静态资源、Worker API、D1 查询和 Firebase 邮件分别计费或限流，不能用一个“同时在线人数”数字推导整体容量：

- `/api/*` 会执行 Worker，并进一步产生 D1 查询；静态资源是否计入请求额度取决于 Cloudflare 当前套餐规则。
- D1 需要同时关注每日读写行数、单次查询和数据库大小，不能只看 Worker 请求数。
- Firebase 邮箱验证、密码重置、活跃用户和滥用保护的额度会随方案、地区和官方政策变化。
- 同一 IP 高频注册、重复发送邮件或异常 OAuth 请求，即使未达到日额度也可能被临时限制。
- 额度耗尽或滥用保护通常表现为 Firebase 限流错误、HTTP `429` 或 Cloudflare 平台错误；`404limited` 不是标准错误名称。

因此 README 不硬编码可能过期的免费额度。容量评估和正式运营前检查必须以控制台用量及官方最新页面为准：

- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Static Assets billing and limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
- [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Firebase Authentication limits](https://firebase.google.com/docs/auth/limits)
- [Firebase pricing](https://firebase.google.com/pricing)

### 登录问题的实际边界

项目已尽量把认证故障转换为可以恢复的用户流程，但任何外部认证和网络服务都无法承诺永远不出错。

| 场景 | 当前保护 | 仍可能发生的情况 |
| --- | --- | --- |
| 邮件进入垃圾箱、繁忙或限流 | 按界面语言请求对应模板；页面显示常用发件地址、垃圾箱/广告分类检查和允许列表步骤；正常发送后冷却 60 秒，真正命中限流后按 2、4、8 分钟逐级退避，最高 15 分钟；验证等待页仍可改用 GitHub | Firebase 默认发送信誉、收件服务商规则、日额度、同 IP 频率和滥用保护不受前端控制，邮件仍可能延迟、误判或被限制 |
| OAuth 回调 404 | GitHub 优先使用 Firebase 弹窗；降级回调使用 Firebase 官方 handler；应用启动时只清除遗留认证错误 query/hash | Firebase Authorized Domains、GitHub Callback URL 或生产域名配置错误时仍会拒绝授权，但界面会提供恢复提示 |
| 原始 `error` 或空白页 | 已知 Firebase、Worker 和 D1 错误统一映射为中英文提示；未知顶层故障只展示匿名故障编号 | 未知代码缺陷、浏览器扩展拦截或第三方服务整体故障仍可能中断当前操作 |
| 登录失败 | 登录前检查前后端 Firebase 项目、D1 binding、必要 migration、主键、邮箱唯一索引和级联外键；Firebase 公钥下载包含响应体读取在内最多等待 3.5 秒，并对网络错误及有限的临时状态重试一次；会话初始化总计最多等待 10 秒，网络及 `429/502/503/504` 最多重试两次，`401` 只刷新 Token 一次 | 密码错误、邮箱未验证、授权取消、网络中断、Provider 未开启或真实生产配置缺失时仍会拒绝登录 |
| 玩家操作未确认 | 档案与调查只发送意图，先持久化幂等回执，再由服务端计算并写入 D1；断线保留回执并自动重试，不显示虚假的本地奖励 | 浏览器禁用或清除本地存储、D1 长期不可用、额度耗尽、版本冲突或另一设备接管时，未确认操作不能视为成功；界面会显示待确认、只读或需要恢复 |

`404limited` 不是 Firebase 或 Cloudflare 的标准错误名称。认证回调地址错误可能产生 404，限流通常产生 Firebase 限流错误、HTTP `429` 或 Cloudflare `1027`，排查时应分别处理。

### 当前配置状态与上线前检查

`wrangler.jsonc` 保存当前生产 Firebase Project ID；它是公开标识，不是密钥。仓库不保存 Firebase API key、GitHub Client Secret 或 Firebase 私钥，生产构建必须从受控构建环境注入四个公开的 `VITE_FIREBASE_*` 值。`npm run release:check` 会在构建和部署前拒绝占位符、缺失值、前后端项目错配、无效 D1 ID 与不安全 CORS origin，避免发布无法登录的静态资源。

正式开放前必须逐项确认：

1. 生产构建已注入真实的 `VITE_FIREBASE_API_KEY`、`VITE_FIREBASE_AUTH_DOMAIN`、`VITE_FIREBASE_PROJECT_ID` 和 `VITE_FIREBASE_APP_ID`。
2. Worker 的 `FIREBASE_PROJECT_ID` 与前端 Firebase 项目完全一致。
3. Firebase Authorized Domains 包含当前 Worker 生产域名。
4. Firebase 验证与重置模板已配置中英文版本、可识别发件人和正确继续地址；若设置 `VITE_FIREBASE_EMAIL_SENDER`，它与实际发件地址一致。
5. 已使用至少 Gmail、Outlook/Hotmail、QQ 邮箱和 163 邮箱完成验证与重置邮件的投递抽查。
6. 若启用 GitHub Pages，Actions variables 已提供四个必需的 `VITE_FIREBASE_*` 值，Pages 主机名已加入 Firebase Authorized Domains，Pages 来源已加入 Worker 的 `CORS_ALLOWED_ORIGINS`。
7. Terminal Detective 专用 GitHub OAuth App 的 callback 指向 Firebase 官方 handler，Client Secret 只保存在 Firebase 控制台。
8. Cloudflare Worker 的 `DB` binding 指向正确的生产 D1，并且目标迁移已经人工审核和应用；本权威版本 readiness 要求 `0005_run_library.sql`、必要主键、完整邮箱唯一索引、级联外键和多存档索引（旧的唯一未结算案件索引必须已移除）；本次本地验证不代表生产已应用该迁移。
9. `/api/cloudflare/status` 与 `/api/auth/config` 在生产环境返回正常状态，页面源码中的 `td-build` 与本次发布 Git SHA 一致。
10. 实际完成一次完整冒烟测试：注册 → 验证邮箱 → 登录 → 开始案件 → 产生进度 → 刷新 → 退出 → 重新登录，并确认货币、探员和案件进度均仍存在。
11. 分别测试 GitHub 登录、错误密码、未验证邮箱、密码重置、网络中断和多设备接管。

只有真实生产域名上的完整登录和存档闭环通过后，才能确认线上配置正确。代码中的错误保护可以减少白屏、无限重试和静默丢档，但不能替代 Firebase、GitHub、Worker 和 D1 的生产配置与上线验证。
