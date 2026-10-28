# 教室易视：完整项目交接

更新时间：2026-10-28，Asia/Tokyo。面向没有此前聊天记录的 AI。

## 0. 接手先看这几条

1. 本项目已经有可用网站、真实学校接入和完整改版，**不是从零开发**。当前任务是收尾复核，不自行增加功能、换技术栈或重新设计。
2. 正式网站仍是 **v14，后端 0.6.0**。Hark 新设计在 `redesign`，尚未发布。电脑端已验收，手机适配已实现、待 Hark 复核。
3. 用户本次新决定：建立 `hark-a`、`hark-b`，两个 AI 各自在自己的分支提交，完成后通过 **Pull Request → main** 集成。它取代旧文档中“一律不合并 main”的长期协作方式；**本次仅交接、建分支，不立即合并，不部署**。
4. 最新交付规则：每轮只交 **完整 commit、预览链接、Issue 简短逐条回执**。视觉/动效由 Hark 用浏览器复核；不再要求执行 AI 自行拍截图、逐帧测量或写长报告。
5. 学校密码、Token、Cookie、账号本、学校会话、真实个人查询数据、本地备份都不能提交。当前 Windows 工作区有刻意保留的本地差异，不得 `git add .`。

本文件汇总目前有效规则；旧 README、历史阶段文档中的“尚未开发”“手机留后”“最高50%”“背景完全不动”等描述可能已经过时。先理解本文件，再读 `AGENTS.md`、`docs/PROJECT_HANDOFF.md` 与实际源码；遇到冲突核对下述最新决定，不要机械恢复旧版。

## 1. 项目身份、目标与版本

| 项目 | 当前事实 |
|---|---|
| 产品名称 | 教室易视 / Classroom EasyView |
| GitHub 仓库 | 私有仓库 **`Qiubai10086/-`**，仓库名确实只有一个连字符 |
| 仓库地址 | https://github.com/Qiubai10086/- |
| 默认/主分支 | `main` |
| 交接前工作分支 | `redesign`，本次文档也提交到此分支 |
| 后续两个工作分支 | `hark-a`、`hark-b`；均从**包含本交接文档的同一个最新提交**分出 |
| 当前 UI 实现提交 | `c54743cb41abb50954e44ff9c994cc4b47e4d55f`，手机 M1–M10 |
| 电脑验收基准 | `2bed23623c5ebd61d6efe9b22425bc5664b5c899` |
| 交接前 main | `e4442c24b53158540ba73cd0295616d3e0333264`；含已核对的 v14 功能基线 |
| 正式部署 | 秒悟 Meoo 上的个人网站 v14 / 0.6.0；本轮改版未覆盖它 |
| 核心对稿入口 | [Issue #1：教室易视重设计对稿](https://github.com/Qiubai10086/-/issues/1) |

目标用户是沧州交通学院学生。用户希望在手机上直接查看空教室、个人课程表、考试安排，减少反复登录 VPN、进入教务菜单和翻页的操作。最终交付物是沿用学校正常登录与查询的网站：手机高效可读、电脑能用、保留原有数据和账号功能，验收完成后再按用户发布决定更新原网站。旧本地工具和 Via 用户脚本只是保留的历史产物。

网站为个人用途，当前不做公开多用户平台、数据库服务或新增通知系统。文案“考前 Hark 会来喊你”是已批准的说明卡，**不是已实现的网页通知、定时任务或提醒开关**。

## 2. 技术栈与架构

- 前端：原生 HTML、CSS、JavaScript ES Modules；没有 React/Vue/Next.js、Tailwind、组件库或前端打包运行时。
- 后端：Python **3.12.15**、标准库 `ThreadingHTTPServer`；`requests>=2.31,<3`、`cryptography>=44,<49`，见 `web/requirements.txt`。
- JS 测试：Node 内置 `node:test`；当前环境 Node **24.22.0**。`package.json` 没有第三方 npm 依赖，通常不需要 `npm install`。
- 部署：Meoo 的 Mise 服务工程，生产监听 9000；`web/mise.toml` 和 `web/mise.lock` 固定 Python 与任务。
- 持久化：可选账号本在浏览器 IndexedDB；查询缓存、收藏等在浏览器本地。没有数据库和云端账号本同步。

调用链：

```text
浏览器 web/index.html + *.mjs
  → 同源 web/server.py /api/*
  → web/vendor/ 中的学校适配器
  → 学校 VPN 正常认证 → 教务正常认证 → 只读查询
```

主要接口：`GET /api/config`、`GET /api/health`、`GET /api/probe`；`POST /api/connect`、`/api/disconnect`、`/api/day`、`/api/period`、`/api/stop`、`/api/timetable`、`/api/exams`。静态页面另有 `/diagnostics`。健康接口只说明进程正常，不证明学校登录或真实查询成功。

### 数据与安全保证

- 全天空教室必须查全 **12 节与全部分页**，服务端最多四路查询；残缺结果不能标完整、未知不能补为空闲、失败不能混入本次部分数据。
- 学校返回的是空闲名单；“学校未返回空闲”不等于学校明确宣布“已占用”。不虚构从未出现的教室，不推算休息时段的真实占用。
- 课程与考试保留学校原文；网格简称不覆盖详情完整字段。缺时间显示“待公布”，不虚构倒计时。
- 请求取消、迟到响应隔离、切换账号清理、失败保留旧结果并标缓存，是现有保证，不能在改 UI 时删除。
- 学校日期、教学周、倒计时统一 **Asia/Shanghai**；对用户工作记录用 Asia/Tokyo。不要按开发机时区计算学校“今天”。
- 服务端正常登录时临时接收密码后丢弃。学校会话由浏览器隔离的随机 Cookie 密钥派生 Fernet 密钥，压缩加密保存；七天浏览器期限不等于学校保证七天有效。
- 账号本仅用户勾选且登录成功后，使用 AES-GCM、随机 IV、学号绑定认证数据与不可导出 CryptoKey 存在同一浏览器。不要宣称这能抵御能操作设备的人。

## 3. 安装、运行、构建、预览与部署

### 3.1 新环境安装与真实网站运行

先获得此私有仓库权限。下面示例适用于 Windows PowerShell；两个 AI 各选自己的分支：

```powershell
git clone https://github.com/Qiubai10086/-.git classroom-easyview
cd classroom-easyview
git switch hark-a
# 另一位 AI 使用 git switch hark-b

python -m venv .venv
& ./.venv/Scripts/python.exe -m pip install -r web/requirements.txt
& ./.venv/Scripts/python.exe -B web/server.py --host 127.0.0.1 --port 3015
```

打开 `http://127.0.0.1:3015/`。Linux/macOS 对应解释器为 `.venv/bin/python`。选择 Python 3.12.15 或使用下述锁定环境；不要假设系统 PATH 中的 Python 已有 `cryptography`。根目录 `requirements.txt` 只有旧本地版所需的 requests，**网站必须安装 web/requirements.txt**。

已有 Mise 时，可在 `web/` 运行：

```powershell
mise install --locked
mise run install
mise run dev
# 生产任务：mise run start，端口9000；这里只说明，不代表批准发布。
```

Mise dev 默认监听 `0.0.0.0:3015`；普通本机检查优先使用显式绑定 `127.0.0.1` 的启动命令。不需要启动旧 8765 服务或 3017 调试代理。真实学校查询需要用户在网站输入学号、VPN 密码、教务密码；不让用户把密码发在聊天中。

### 3.2 构建与共享源码同步

网站 HTML/CSS/ES Modules 直接提供，**没有现代前端构建步骤**。

- `npm run build` 是旧用户脚本/书签脚本构建，写 `dist/`；不是重设计网站的构建命令，纯 UI 修改无需运行。
- `python scripts/prepare-web.py` 把 `src/core.mjs` 复制到 `web/core.mjs`，把 `tools/` 中 `school_auth.py`、`school_protocol.py`、`classroom_client.py`、`timetable_client.py`、`exams_client.py` 复制到 `web/vendor/`。
- 后者会覆盖副本。先比较来源与目标，确认是有意修改共享源，再同步；不要只改 vendor，也不要用同步覆盖网站端未核对差异。单纯改 `web/app.mjs`、页面模块、HTML/CSS 不需要同步。

### 3.3 测试

```powershell
# 先按改动选择相关用例，例如：
node --test tests/app-session.test.mjs tests/mobile-panels.test.mjs

# 阶段结项再跑完整 JS：
npm test

# 网站 Python，使用刚安装了网站依赖的同一个解释器：
& ./.venv/Scripts/python.exe -B -m unittest discover -s tests/web -p 'test_*.py' -v

# 仅涉及旧本地服务或整体相关回归时：
& ./.venv/Scripts/python.exe -B -m unittest discover -s tests -p 'test_*.py' -v
```

当前手机轮已通过 **94 项 JS** 与手机尺寸浏览器交互检查。上次网站后端检查 **33 项**通过，手机轮没有改后端；不要把旧检查写成自己刚运行的结果。文档修改不需要重跑整套应用测试。

### 3.4 不连接学校的 UI 预览

在项目根目录：

```powershell
python -B tools/frontend_preview.py --ref redesign --port 3040
```

打开 `http://127.0.0.1:3040/app` 是直接应用；`http://127.0.0.1:3040/` 是对稿外壳，可选宽度和样例场景。默认已连接、第8周，来自 `tests/fixtures/` 的虚构课程/考试和生成的教室数据。它只提供明确列出的前端文件，替换账号本、禁用真实登录和学校网络访问；**不能拿它验证真实学校接入**。

默认读取 `--ref` 的已提交快照；改源码后既要提交相应分支，也要重启预览才能看到新快照。开发时可加 `--worktree` 读本地文件，但给 Hark 对稿必须说明对应已推送提交。不要把真实 Python 网站后端通过临时隧道开放出去。

已提供给 Hark 的临时地址：

`https://creations-nonprofit-gently-bean.trycloudflare.com/app?revision=c54743c`

此地址对应 c54743c 的 UI，可能随电脑断网、睡眠或窗口关闭失效，并非永久部署地址。原计划约24小时，等用户说 Hark 看完再关。原 Windows 机的运行记录在被忽略的 `.local/artifacts/hark-public-preview.json`；新克隆没有这个文件是正常的。停止前核对实际进程命令，不凭旧 PID 杀进程，不误关用户的3015或其它服务。

需要新的临时外网地址时，可对**上述纯前端样例服务**使用已有 cloudflared：

```powershell
cloudflared tunnel --url http://127.0.0.1:3040 --no-autoupdate
```

保持终端和电脑联网；验证外部能打开后才把链接交 Hark。原机曾遇到系统自动审核拒绝重开隧道，后来由用户手动打开“给Hark看新版”桌面入口完成；不要绕过自动审核，遇到拦截要说清拦住什么、需要用户点什么。

### 3.5 正式部署：仅供以后获准发布时使用

**合并 GitHub PR 不等于发布网站。此次不运行部署命令。**

1. 先完成 Hark/用户验收，确认将要发布的 main 提交与需要保留的账号/会话兼容性。
2. 核对共享源，必要时运行 `scripts/prepare-web.py` 并测试。
3. Git 中 `web/server.py` 的 `PUBLIC_ORIGIN` 是脱敏示例 `https://classroom.example.invalid`。正式运行需要用户确认的可信 HTTPS Origin；**不能删除来源校验或直接用示例值覆盖原线上配置**。
4. 新环境的 Meoo 登录与项目绑定由用户在服务中完成；本机可能已有被忽略的 `web/.env`。凭据不从 Git 恢复、不写进文档，不猜原项目或新建替代线上站点。
5. 仅从 `web/` 部署服务包，已有项目绑定时运行 `meoo deploy`；也可按 CLI 指定经用户确认的 `--project <项目ID>`。`web/mise.toml` 定义 server 模式、9000端口。不要上传整个仓库根、`.local/`、个人资料或凭据。
6. 部署成功后核对健康接口、公共前端文件版本和用户允许的真实查询；健康200不等于三页真实接入成功。

不升级 Mise 锁文件格式，不为改 UI 引入新平台、数据库或部署体系。

## 4. 已完成内容与代码位置

| 功能 | 主要文件/入口 | 目前状态 |
|---|---|---|
| 三标签、连接/断开、刷新、跨账号隔离、迟到响应保护 | `web/app.mjs`、`web/index.html` | 已有真实接入，改版保留 |
| 学校 VPN/教务认证、配置与学校请求协议 | `tools/school_auth.py`、`tools/school_protocol.py` → `web/vendor/` | 已验证；UI轮不改 |
| 全天12节/查全分页/2或4节连续筛选/完整缓存 | `tools/classroom_client.py`、`src/core.mjs`、`web/core.mjs`、`web/server.py` | 已完成；不能降低真实性保证 |
| 教室排序、收藏、连续段、时钟与缺失数据建模 | `web/classrooms-data.mjs` | 已完成；没有伪造全校教室目录 |
| 教室电脑10列分页、手机4列吸附横滑、日期与全部教室面板 | `web/classrooms.mjs` | 电脑通过，手机已实现待复核 |
| 共用12节节次轴及已确认作息 | `web/schedule-axis.mjs` | 已完成，学校时区 |
| 真实个人课程表、周末与未定安排、完整详情 | `tools/timetable_client.py`、`web/timetable.mjs` | 已接入，用户此前确认真实查询成功 |
| 按钮/鼠标/手势翻周、选周、简称与稳定课程色 | `web/timetable.mjs`：`createWeekPager`、`shortCourseName`、`coursePalette` | 已完成，手势不能退回只移动轨道不换数据的旧bug |
| 课程/教室/考试统一详情及考试FLIP | `web/timetable.mjs`：`createTimetablePanels` | 电脑右浮层；手机32/50/90% |
| 考试接入、日期/周次、筛选/月列表/下一场 | `tools/exams_client.py`、`web/exams.mjs` | 真实查询已确认；电脑通过，手机待复核 |
| 数字滚动 | `web/odometer.mjs` | 课程分钟、空闲数、考试倒计时；定宽，支持减少动态效果 |
| 可选本机账号本 | `web/account-book.mjs` | 选择/删除/清空、加密保存；不上传 |
| 登录卡、玻璃、布局、各断点和组件样式 | `web/index.html`、`web/style.css` | Hark风格；当前手机轮只改<900px |
| 连接检测 | `web/diagnostics.html`、`web/connectivity.py` | 原功能保留；未做新的独立布局设计 |

### 当前停在哪里

- 电脑端最终提交 **2bed236** 已由 Hark 评论 **6433790511**确认通过；P1–P12与三处补修已结项，不是待重做。
- 手机 M1–M10 在 **c54743c** 实现完并 push；[回执6462890018](https://github.com/Qiubai10086/-/issues/1#issuecomment-6462890018)。**尚未收到 Hark 手机通过结论**。接下来先读新评论/实际操作预览，不擅自宣布完成验收。
- 手机节高最终采用 `clamp(48px, …, 58px)`，用户于2026-10-28转Hark确认。此前44下界已被替代。
- 截图/测量曾经完成，按后来的省额度规则只保留本机 `.local/artifacts/mobile-qa-20261028/`，不上传；新 AI 不需要依赖这些文件才能继续。
- 现有 Windows 工作区的 `AGENTS.md`、README/维护文档、调试工具、`web/README.md`、`web/server.py` 等仍有旧的本地差异；这些**不是手机轮漏提交的功能**，不得顺手提交、清理或覆盖。新克隆只包含脱敏可共享版本。

### 已知问题与限制

1. **待实机确认**：手机玻璃滚动流畅度、真实触屏翻周/面板拖动、震动支持和浏览器地址栏/安全区表现。浏览器模拟检查通过不等于 Via 实机性能通过。卡顿先报告，不能自行去掉 blur。
2. **历史对比度缺口**：`docs/stage-3/CONTRAST.md` 记录桌面聚焦密码输入行占位字约4.235760:1，低于4.5:1；没有单独的最终关闭记录。电脑整体后来通过，但不要声称此特定问题已获代码修复；让 Hark 判断当前是否仍需调整，不能擅自改色。
3. **部署配置不完整是有意的**：Git 的 PUBLIC_ORIGIN 是示例，云端绑定/授权不在仓库，直接部署可能被来源校验拒绝；这不应通过放宽安全检查解决。
4. **学校和数据固有限制**：学校会话可提前过期；暂未公布考试时间、未知节次、不在空闲名单中的教室须保持区分；不保证固定查询速度或会话七天有效。
5. **临时预览有生命周期**：地址可能失效，失效不是网站实现丢失；用明确提交重启纯前端预览即可。

### 接下来按优先级做

| 优先级 | 任务 | 完成标准 |
|---|---|---|
| P0 | 读Issue #1中6462890018之后的评论，确认谁负责哪项 | 不重复修已通过事项；先引用具体评论号 |
| P1 | Hark操作手机预览并给反馈，落实真实问题 | 修复有依据，保留电脑基准、原功能与48px下界 |
| P1 | 完成实机玻璃/手势/面板复核，处理Hark明确指出的阻塞 | 没有把模拟检查冒充实机；新视觉取值由Hark定 |
| P2 | 明确历史聚焦占位字对比度问题是否关闭 | Hark结论或其批准的修复，不自主换配色 |
| P2 | 两分支各自PR到main，处理公共基础与共享文件冲突 | 相关测试通过、PR描述清楚、按对稿结论集成 |
| P3 | 用户决定是否把验收后的main发布到原网站 | 单独获得发布指令；迁移/验证后不丢账号本及会话功能 |

没有用户新要求，不做今日面板、更多倒计时、新通知、日历导出、数据库、多用户或其它扩展。

## 5. 设计标准：当前有效值

整体是**暖石墨底、低饱和分类色、深暖磨砂玻璃、米白胶囊控件**，安静、清晰、以查询效率为先。基础视觉参照 `docs/design/reference-mockup.html`；具体新规则按下面的优先顺序覆盖旧样机：

1. 用户最新明确决定（含本次分支/PR方式和48px下界）。
2. Hark 最新对应评论；`mobile-adaptation.md`、`desktop-polish.md` 与补充规定。
3. `classrooms-desktop.md`、`exams-desktop.md`、`motion-principles.md`。
4. 早期 `implementation.md`、样机基础CSS；技能的默认审美不能覆盖定稿。

不清楚的尺寸、颜色、时长、布局先问 Hark，把问题攒成一条。不要把纯技术实现选择也变成反复向用户求批准。

### 5.1 色值与字体

| Token/用途 | 值 |
|---|---|
| 背景 | `#0E0B09` |
| 三块光晕 | `rgba(232,140,70,.38)` / `rgba(190,90,70,.22)` / `rgba(90,110,140,.18)`，blur80px |
| 玻璃底 | `rgba(28,24,22,.55)` |
| 玻璃滤镜 | `blur(30px) saturate(160%)`，同时保留webkit版本 |
| 玻璃边框 | `1px solid rgba(255,255,255,.10)` |
| 玻璃阴影 | `inset 0 1px 0 rgba(255,255,255,.08), 0 10px 30px rgba(0,0,0,.35)` |
| 主/次/第三级文字 | `#EDEAE5` / `rgba(237,234,229,.70)` / `rgba(237,234,229,.58)` |
| 分隔线 | `rgba(255,255,255,.08)` |
| 主按钮/字 | `#F4F1EC` / `#14110F` |
| 危险提示 | `#E8A39A`，底 `rgba(232,163,154,.12)` |
| 已连接 | `#7A9A80` |
| 提醒基础 | `--warn-bg:rgba(211,165,94,.16)`，`--warn-fg:#E6C590` |
| 当前空闲块 | `--free-bg:rgba(211,165,94,.22)`，`--free-fg:var(--warn-fg)`；保留别名，不改warn全局值 |
| 普通表面 | `rgba(255,255,255,.04)`，较亮表面`.07` |
| 字体栈 | `"PingFang SC","Noto Sans SC","Microsoft YaHei",system-ui,sans-serif` |

课程固定八色在 `web/style.css` 的 `.tt-color-0…7`：RGB分别为 `(181,127,105)`、`(168,147,106)`、`(111,140,168)`、`(122,154,128)`、`(148,131,163)`、`(132,144,154)`、`(176,141,90)`、`(103,149,143)`；填充alpha`.20`、边框`.28`。已知课程固定映射，未知课程按名字稳定散列，不能因新增一门课使旧课变色。

字号：App名17/600；页面标题20/600；普通卡片/详情标题17/600；正文14，输入16；说明和网格最小12；课程名12/600；考试大卡课程22/600、日期数字20/600、列表课程15/600；考试大倒计时电脑60/600、手机56/600；下一节分钟22/600。数字用tabular-nums。当前精修常用行高1.25，不自行缩字号、压行高来塞字。

### 5.2 几何和组件

- 常规卡片22px圆角，输入组18px，课程块10px，胶囊999px，考试列表行14px，选周面板28px。
- 电脑≥900px：最大主框架1200px、左栏300px、栏间24px；课程/教室共用56px节次轴。顶部状态/下一节条56px+下间距12px，两页保持68px槽位，不能切页上下跳；12节在1280×900一屏显示，节高按现有CSS适配，不恢复早期固定高度。
- 电脑详情：**覆盖式**右侧360px玻璃浮层，不挤开主内容；课程/考试right16px、上下24px；教室详情保留原24px边距。22px圆角、同材质，无手机式遮罩。
- 手机<900px：左右16px、内容最大560px、安全区；顶栏52px，标签44px吸顶。五工作日等分、轴32px；课程表只有翻周手势，不能横向平移五列表格。
- 两页共享 `--mobile-period-height`：各自用实际第1节起点计算 `clamp(48px,(100dvh−起点−safeAreaBottom−20px)/8,58px)`，取较小值；不支持dvh则用visualViewport.height。只首次/旋转/窗口变化重算，滚动不重算。课程块上下各2px。小屏放不下可竖滚，不能低于48px。
- 手机课程块只显示简称最多两行+地点一行；完整名/老师/原地点在详情，周末与其它安排独立放网格下面。
- 已确认12节作息（Asia/Shanghai）：1 `08:00–08:45`、2 `08:50–09:35`、3 `10:00–10:45`、4 `10:50–11:35`、5 `13:30–14:15`、6 `14:20–15:05`、7 `15:30–16:15`、8 `16:20–17:05`、9 `18:00–18:45`、10 `18:50–19:35`、11 `20:00–20:45`、12 `20:50–21:35`。11–12节已由Hark依据学校2026-09-02通知补齐，不再是样机占位。
- 手机下一节/教室状态条44px高、左右16px、间距12px；上课进度2px。条不因无课日随意消失。
- 手机统一详情32%→50%→90%视口高，底部安全区，顶部22px圆角，抓手36×4px/命中44px，遮罩`rgba(0,0,0,.35)`，内部原生滚动。
- 教室手机每屏4列scroll-snap，列头吸顶；日期今天起7天+“日历”，更远选中日期临时加胶囊。全部教室面板每行12格，选择后回对应页。时间线仅把手可拖，视觉18px/命中44px，不遮节号，松手吸附；支持时震动8ms。
- 考试手机顺序：全宽下一场→周分布→筛选→月份列表。周格24×16px、间距3px、圆角4px；首显本周居中，左右16px渐隐。月行56px高、左右16px、行距8px；过去考试透明度0.75，过去考试周色alpha0.4。

### 5.3 动效与禁止项

唯一曲线 `cubic-bezier(.32,.72,0,1)`（`--ez`，部分处`--ease`为其别名）。

| 场景 | 当前规范 |
|---|---|
| 三标签选中玻璃滑块 | 水平移动320ms，标签本身不缩放 |
| 切页 | 旧层fixed退出160ms：opacity1→0/blur0→10；新层360ms：opacity0→1/blur12→0；最多6张子卡40ms错开；不位移、不缩放 |
| 背景光晕 | 背景层固定在视口，不随页面滚动、不自动漂移；仅橙色随三标签以480ms到-30vw/0/+30vw，其他几何/色不变 |
| 翻周 | 方向锁8px，1:1跟手，边界阻尼×.35；超过25%宽或速度.4px/ms翻周，360ms；跨多周140ms淡入 |
| 选周面板 | 360ms；周进度360ms |
| 详情打开/关闭/档位 | 320ms；换内容140ms |
| 考试卡FLIP | 320ms到详情，内容140ms；关闭反向回卡 |
| 里程表数字 | 700ms，blur2px→0；数字盒宽度/基线稳定，切筛选不无故重播 |
| 教室时间吸附/状态淡变 | 200ms / 160ms；拖动不重新排序 |
| 普通小按钮按压 | 沿用scale(.96)/160ms；标签不缩放，手机拖动把手保持原位置/44px命中 |
| reduced-motion | 当前手机新增动效0ms；不重播，不保留拖动用的1ms动态 |

禁止恢复被否定的蓝紫品牌配色、科幻极光、渐变主按钮、外发光、弹簧过冲、无目的背景漂移、课程块左侧装饰色条、切页上下抖动或整体缩放。已批准八色课程分类中的低饱和蓝/紫不属于被否定的全局蓝紫主题，不要误删。桌面P12只有指针跟随的**1px边框内高光**，不是外发光，手机及reduce关闭。

## 6. 目录、规范和工作习惯

```text
HANDOFF.md                 本次自包含交接与双分支协作入口
AGENTS.md                  工作区/安全约定，保留现有文件
web/                       当前网站部署包
  index.html,style.css     共用DOM、令牌、布局和样式
  app.mjs                  标签、学校连接、请求/账号状态
  timetable.mjs            课表、翻周、选周、各种详情面板
  classrooms*.mjs          教室数据模型/显示/收藏/时钟
  exams.mjs                考试数据处理/列表/倒计时
  schedule-axis.mjs        共用节次轴和12节起止时间
  odometer.mjs             定宽数字动效
  account-book.mjs         浏览器账号本
  server.py,vendor/        后端和共享适配器部署副本
  diagnostics.html        连接检测UI
  connectivity.py         固定学校公开入口检测
  mise.toml,mise.lock      Python环境/任务/生产服务定义
tools/                     学校适配器来源、旧服务、预览及诊断工具
src/                       共享core及旧本地/用户脚本来源
scripts/                   网站副本同步、旧脚本构建
tests/                     Node单测；tests/web为网站Python单测
tests/fixtures/            明确虚构的界面测试数据
docs/design/               Hark样机、实施/电脑/手机/动效规范
docs/stage-1…3/            历史阶段证据，不是最新手机验收结论
dist/                      保留的历史Via用户脚本/书签产物
.local/                    本机临时、日志、备份、工具与证据；不进Git/部署
```

- 沿用现有原生模块和写法：JS函数/变量camelCase，Python snake_case；DOM id和CSS类多为kebab-case；视觉类前缀`x-`，课表`tt-`。不做全仓格式化/重命名，不为小改引入框架、抽象层或依赖。
- 保留HTML转义、角色/键盘行为、焦点返回、原生滚动与取消保护。校验来自真实信任边界，不为减少行数删保护。
- 共享CSS是层叠覆盖结构；改前查后面断点覆盖，不只看文件前半段。手机规则放<900px，不能泄漏到已通过的电脑布局。
- 用户希望像同事一样推进：已授权的可逆工作直接做，不反复确认；真的缺设计数值才问Hark。说普通中文，直接说改了什么、哪里卡住、用户只需做哪一步，少用专业术语和长篇过程。
- 页面/浏览器/预览窗口后面可能还要用，不随便关闭。手机被用户使用时不抢屏、不点、不截图；不要清Via数据、登录、设置或旧脚本。
- 源码备份用明确清单，排除凭据/会话/缓存；不做`git clean`、`git gc`、历史重写、force-push或删除Git恢复记录。
- 首次接手先`git status`。本地原`master`及`private-backup`是保留历史，不合并到新工作分支、不推送本机个人证据历史。
- commit沿用短前缀：`feat:`、`fix:`、`docs:`、`chore:`，描述最终变更。示例：`fix: keep mobile room handle aligned during drag`。已有维护提交使用`Codex <codex@localhost>`；另一AI可用自己的明确维护身份，不冒用用户；不修改全局Git作者配置。
- 分支名以用户要求为准：本轮就是`hark-a`、`hark-b`，不另加`codex/`前缀，不让两个AI继续共写`redesign`。

### 对稿流程与关键决定

Hark决定审美数值，执行AI负责实现；Muse蓝紫方案曾被用户否定，Hark样机定稿取代了它。禁止凭“看起来更好”改定稿值；放不下先说明，不自己缩字/改行高/删玻璃。

主要记录：

- 电脑最终通过：[6433790511](https://github.com/Qiubai10086/-/issues/1#issuecomment-6433790511)。
- 手机规范：[6433830522](https://github.com/Qiubai10086/-/issues/1#issuecomment-6433830522)，补充汇总在`docs/design/mobile-adaptation.md`。
- 省额度新规则：[6436923142](https://github.com/Qiubai10086/-/issues/1#issuecomment-6436923142)，**覆盖所有旧截图/多时间点测量/长报告交付要求**。相关单测先跑，整套JS/网站测试只在相应阶段结项前跑一次。
- 手机轮最终回执：[6462890018](https://github.com/Qiubai10086/-/issues/1#issuecomment-6462890018)，核对UI提交c54743c。

每轮先完整读取目标评论，在Issue引用其`#issuecomment-数字`与完整基准commit；按原编号逐条一行写“已改：文件/位置”或“未改：原因”，附新完整commit与预览链接。不能笼统写“全部已改”。

用户可能在AI和Hark之间复制消息，不假设对方会自动收到通知。需要Hark对稿时，回复最后单独写 **“发给 Hark：”**，带Issue、阶段/任务、新完整commit、你的回执评论号、预览链接；需要用户本人作决定时写 **“问你：”**。如果接手AI本身就是Hark，则把同样事实直接写Issue和PR，避免让用户重复传同一条信息。

## 7. 两个 AI 的分支分工与 PR 规则

### 7.1 分支起点和工作环境

- `hark-a`与`hark-b`都从本次包含`HANDOFF.md`的最新redesign提交创建并推送。当前完整UI基线c54743c在它们的历史中；交接提交只加本文件，不改UI。
- 两位AI先`git fetch`，各选自己的分支；使用各自独立checkout/云工作环境。**同一工作目录不能同时处于两个分支**，不要在原Windows脏工作区反复切分支覆盖对方文件。本次不复制项目或创建额外工作树。
- 不重写对方分支、不改其提交、不把自己的工作直接push到main；小步骤commit并push到各自分支。

### 7.2 推荐分工：文件所有权先分开

| 分支 | 建议任务 | 优先负责文件 |
|---|---|---|
| **hark-a** | 手机视觉/动效实机复核；壳、登录、课程表、共用面板/节高/滚动；最终样式整合 | `web/style.css`、`web/index.html`、`web/app.mjs`、`web/timetable.mjs`、`web/schedule-axis.mjs`、`web/odometer.mjs`；对应`app-session`、`timetable*`、`mobile-panels`、`odometer`测试 |
| **hark-b** | 空教室/考试的数据与交互边界复核：日期、分页定位、排序/收藏、未知/缓存、筛选、考试日期与待公布状态；不自行改视觉数值 | `web/classrooms.mjs`、`web/classrooms-data.mjs`、`web/exams.mjs`；对应`classrooms*`、`exams*`测试 |

补充约束：

1. **共享CSS/HTML/面板文件由A统一改**。B发现样式或详情组件问题，在Issue/PR给选择器、复现与Hark批准的值，由A落地；不要两边同时改同一大CSS文件，也不要为避冲突先重构拆文件。
2. 后端、`tools/`学校模块、`src/core.mjs`、`web/core.mjs`/vendor、账号本安全实现本轮不主动改；若确认实际后端bug，先明确任务归属和回归范围，不能两AI各改一份副本。
3. fixtures和公共文档更新先约定一个负责者；A负责最终更新本交接/设计状态。B优先使用自己测试内合成数据，不改共同fixture影响A。
4. 此分工是收尾范围建议，不是授权两位AI自主发明新功能。先围绕Hark手机反馈工作，无反馈时只读复核并记录实际发现。

### 7.3 PR → main

各自完成一轮明确工作后：

```powershell
git push origin hark-a
# 新克隆通常叫origin；原Windows工作区叫github-private，按 git remote -v 的实际名称替换。
gh pr create --repo Qiubai10086/- --base main --head hark-a --title 'fix: …' --body-file <本轮PR说明文件>
```

B对应使用`hark-b`。PR写问题/结果、修改范围、相关验证、预览链接和Issue评论；按对稿和PR审查结果合并。不要把提交推到自己分支后称为已合并，不直接push main，不用force覆盖冲突。

**注意公共基础**：main尚未包含整个Hark重设计，两个新分支都继承redesign。因此第一份到main的PR会包含此前重设计公共基础，不能只按“本轮几行修改”审查。建议先共同确认公共基础的验收状态再按顺序合并；第一份合并后，另一位fetch最新main，在自己的干净环境合并main并处理冲突，第二份PR的差异会收敛到未合入部分。保留历史，不用reset/force删除公共基础来缩小PR。

PR集成、网站发布是两件事。用户本次允许建立这套PR协作方式，**没有要求现在发布或替换线上v14**。收到明确发布指令后才按3.5节做。

## 8. 最小接手清单

1. 阅读本文件和AGENTS；核对自己在hark-a或hark-b，检查工作区和远端。
2. 阅读Issue #1的最新评论，分清电脑“通过”和手机“待复核”。
3. 跑纯前端虚构数据预览，按自己分工复核；需要真实登录让用户在网站自行填写。
4. 规范缺值集中问Hark；修已确认的问题，相关单测后提交自己的分支。
5. 发完整commit+可用预览+逐条短回执，完成后创建目标main的PR；不擅自部署。
