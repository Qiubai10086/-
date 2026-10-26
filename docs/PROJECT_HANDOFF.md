# 项目交接（脱敏备份）

**2026-10-26：第三阶段电脑部分已实现，等待 Hark 对稿。** Hark 评论 `6416240197` 已确认第二阶段（`49e71588cd02516f584680c040268261f270be21`）通过，用户明确授权第三阶段并说明手机未连接、先做电脑。电脑布局、360px右侧详情、查询状态和详情节次格式已实现；44项JS测试通过。十项验收为8通过、2未通过：手机实机未验；桌面聚焦输入占位字对比度约4.236，保留定稿颜色交Hark决定。截图、差异、证据见 `stage-3/README.md`、`stage-3/ACCEPTANCE.md`、`stage-3/CONTRAST.md`。仅推送redesign，不合并main、不发布，线上v14不动。

**2026-10-26：第二阶段已实现，等待 Hark 对稿及用户确认。** Hark 评论 `6415328190` 已确认第一阶段（`d550a49e729ffa5122a17346474020c474f03619`）通过，用户随后明确授权第二阶段。翻周手势、选周面板、32%/50% 课程详情及动效已完成；43 项 JS 测试和浏览器交互检查通过。截图/未测范围见 `stage-2/README.md`，逐项动效代码位置、时长和缓动见 `stage-2/MOTION.md`。仅推送 redesign，不合并 main、不发布、线上 v14 不动；未经用户确认不进入第三阶段。

**2026-10-26：Hark 第一阶段已完成，等待对稿及用户确认。** 共用外观、登录页、课程表网格与独立安排卡片已接现有真实查询。真实第 8 周 13 个工作日课程块验证通过；28 项 JS 和 33 项网站测试通过。手机 390×844 与电脑 1280×900 的脱敏截图、差异与未测范围见 `stage-1/README.md`；定稿见 `design/`。对稿 Issue 为 Qiubai10086/-#1。仅推送 redesign，没有合并到 main 或发布，线上仍为 v14。详情见 `REPOSITORY_WORKFLOW.md`。

## 当前状态与范围

沧州交通学院空教室查询工具，适配移动浏览器。后端版本 0.6.0；正式部署记录 v14，包含空教室、个人课程表和考试。此备份不提供个人在线地址、个人设备、账号、本机环境路径、诊断追踪或真实查询证据。这里只保存经检查的源码和通用开发资料；原始本机分支及开发历史保留在本地，不应直接推送或合并到本分支。

稳定备份提交以 `git log --oneline` 查看，实际文件清单为 `docs/STABLE_COMMIT_FILES.txt`。不要把原版提交号当作本分支祖先。GitHub 仓库必须保持 Private；Private 也不能替代敏感内容检查。

## 架构与目录

浏览器 → Python 网站服务 → 学校正常 VPN 认证 → 教务认证及只读查询。前端为 HTML/CSS/ES Modules，后端使用 ThreadingHTTPServer、requests 和 cryptography；无需数据库。

- `web/`：网站、学校适配器副本、账号本、静态资源、诊断及部署锁文件。
- `tools/`：正式学校适配器、旧本地服务、历史探针和验收脚本。探针是代码，不含历史查询文件；运行需另行授权。
- `src/`：共享课表核心和保留的用户脚本前端。
- `scripts/`：网站模块同步和旧用户脚本构建。
- `dist/`：源码构建的脚本和书签，不是从用户手机提取的文件。
- `tests/`：核心、账号本、本地服务与网站安全测试，使用合成数据。
- `docs/`、`design/`：通用说明。真实结果、截图及个人清理记录未包含。
- `.local/`：仅本地临时、日志和备份，不上传。

共享源是 `tools/school_auth.py`、`school_protocol.py`、`classroom_client.py` 与 `src/core.mjs`。`scripts/prepare-web.py` 会覆盖 `web/vendor/` 及 `web/core.mjs` 的对应副本，运行前先比较。

## 启动和测试

网站 Python 3.12.15；requests >=2.31,<3，cryptography >=44,<49。Node 用于构建与测试，不是网站前端运行依赖。现有 Mise 锁文件格式与版本保持原样。

项目根目录：

```powershell
node --test tests/account-book.test.mjs tests/core.test.mjs
```

网站目录：

```powershell
Set-Location web
mise install --locked
mise run install
mise exec -- python -B server.py --host 127.0.0.1 --port 3015
```

另开终端，在 `web/` 中运行：

```powershell
mise exec -- python -B -m unittest discover -s ../tests -p test_*.py -v
mise exec -- python -B -m unittest discover -s ../tests/web -p test_*.py -v
```

现有测试预计为 13、4、8 项，结果应以当前执行为准。临时文件优先放项目 `.local/tmp/`，只设置当前命令的 TEMP/TMP，不改全局环境。测试成功不代表此刻学校认证或实时查询成功。

## 已实现与限制

日期/教学楼选择、全天12节和完整分页、最多四路查询、连续两/四节筛选、合并空闲、刷新/停止/更新时间、会话恢复、明确缓存与错误状态、本机可选双密码账号本。两/四节按编号连续可跨午休；作息未确认，不能称为两小时。学校多选节次为交集，不能一次查询反推出各节状态。

未实现公开多用户、周视图、按小时、现在可用或跨学期。学校会话可提前失效，Cookie存储期限不是登录承诺。账号本保存在当前浏览器，清理站点数据会丢失；不能阻止可操作该浏览器的人自动填入密码。

## 配置、隐私和继续开发

三处个人部署 Origin 已替换为 `https://classroom.example.invalid`：`web/server.py`、`tools/preview_hosted.py`、`tools/verify_hosted.py`。该地址不提供实际服务，部署前配置自己的可信域名；本地 loopback 启动可以用于验证。原网站和本机原版没有因本次脱敏而改变。

必要的学校地址和正常请求协议仍是程序组成部分，不包含学校账号或会话；不得将本仓库变为 Public，未经授权不公开校内接入资料。不要运行探针后将产生的原始结果、HAR或日志提交。

修改功能前先保存基线并使用工作分支，小步修改、测试及本地验证后再部署。已提交的错误用普通撤销提交恢复；未提交修改先备份再按文件恢复。不要盲目覆盖环境配置。线上恢复还需验证后重新部署。

若从持有原始个人历史的本机继续同步，应先重新生成脱敏备份、检查完整可达历史，再仅推送备份分支。不要直接推送原始 master，也不使用 --all 或 --mirror。


## 2026-10-26 GitHub 整理

`main` 保存核对过的正式 v14；`redesign` 单独保存 Hark 改版。两者不合并，本轮不发布。正式版来源和脱敏差异见 `VERSION_BASELINE.md`。原始本机维护记录和查询证据保留本地，不上传。
