# 查之 Android 1.0.1 修复交付

工作分支 `codex/hark2-fix`，基于 main `be1880598df8078a19b78b81fd89e9f640da24d8`。第1–8项通过版是 `92f551a701ac9a2a5987dca49f378c4de892b84d` / code6；现已补齐第9项，**versionName 1.0.1、versionCode 7**，代码、电脑检查、正式签名、真机覆盖验证已完成。按要求删除旧草稿440457636并重建 `v1.0.1` 草稿供复核，不合并 main、不公开发布、不部署网站，线上 v16 不变。草稿链接见 Issue #1 最新回执或[仓库 Releases](https://github.com/Qiubai10086/-/releases)。

规范及引用：

- [6731179564](https://github.com/Qiubai10086/-/issues/1#issuecomment-6731179564)：1.0.1 的1–7项；开工6766928455。
- [6767695016](https://github.com/Qiubai10086/-/issues/1#issuecomment-6767695016)：第8项地点完整显示；开工6767734424。
- [6767994309](https://github.com/Qiubai10086/-/issues/1#issuecomment-6767994309)：重叠合并裁定；开工6768202312；2204fe3 已由 Hark2 复核通过。
- [6768799200](https://github.com/Qiubai10086/-/issues/1#issuecomment-6768799200)：<340px单日列表和桌面列数兜底；开工6768892703。此条解除之前两处待裁定，不再有该项阻塞。

## 第9项（本轮追加，code7）

规范：[6769967012](https://github.com/Qiubai10086/-/issues/1#issuecomment-6769967012)，补充裁定[6770089156](https://github.com/Qiubai10086/-/issues/1#issuecomment-6770089156)；开工引用6770038003、补充引用6770135216。只改<900px普通课块，重叠合并块、提示条、单日列表和电脑端不变。

- 普通课块从原5px上留白起贴顶；课程名12px/600、行高1.25。先扣除完整地点高度、上下留白和原2px字段间距，剩余空间除以行高向下取整，作为行数上限，不再固定两行。实际文字不足时不强撑空行。
- 单节按补充裁定使用上下3px、课名及地点行高1.2、间距2px；课名最多一整行，剩余空间不足则隐藏。完整原课名仍在aria-label与详情面板里，地点不裁切、不拆号码。
- 在既有拟合时机试排全称；全称不够时只尝试已有明确简称，简称完整放得下才用；否则全称末行省略。已知词沿用`.tt-word`，未知课程用平台Intl.Segmenter分词，HTML转义后输出；不把截取前7字当成新的简称。
- `course9-checks.json`：360/390×700/844高×暖调/黑白×深浅×通透/磨砂，共32组合，每组5个普通课块，含1/2/4节、最长课程名、无简称长课程。核对整行容量、全称/简称/末行省略/单节隐藏四分支、字重字号行高、完整地点字形与号码，以及课块scrollWidth/scrollHeight均不超过clientWidth/clientHeight。地点内联字形还单独按包围盒核对，保留原overflow:visible规则，不人为改变规定行高。
- `course9-unaffected.json`：900/1280三页与92f551a的PNG逐字节相同（0像素差）；280/320单日列表和360/390合并块亦相同。
- Node215/215、签名元数据6/6、release JVM48/48及release构建通过；APK中4个关键前端文件与工作区逐字节一致，签名仍为1.0.0原证书，详见更新后的`release-package.json`。
- `course9-phone.json`：vivo V2359A最终code7覆盖code6成功，无卸载/清数据，自动登录与账号保留；普通课程详情打开和侧滑返回已验证，无需输入密码。只导出静态状态，不导出真实课程或学校会话。
- `timetable-course9-phone-390.jpg`：vivo Chrome纯虚构页面实拍，390×828小JPG。只在该虚构页临时把viewport meta设为width=390，实际CSS390×747，拍后恢复；不修改App、设备屏幕设置或真实站点。未连接学校、未填密码；所有课程均以“虚构”开头。电脑截图另在`.local/artifacts/hark2-fix/`，不冒充真机。
- 自动打开手机本地网址曾被系统审核拦截，由用户手动打开后继续；未改用其他方式绕过。手机操作已停止，专用端口映射已移除，浏览器标签未关闭。用户希望后续保留专用测试页、在一次约定的测试时段里连续完成，减少反复输入网址；密钥密码仍由本人输入，系统明确拦截的动作仍需本人操作。

## 1–8 项结果（code6已验收，code7继承）

1. App连接检测使用 `web/native/navigation.mjs` 的同文档全屏dialog，由 `web/app.mjs` 拦截入口。复用同一份native API；不导航、不重建会话，关闭后以 preventScroll 恢复焦点和原视图。
2. `@capacitor/app@8.1.2` 接管返回：检测面板 → 账号侧栏 → 弹层 → 添加账号返回 → 非首标签回空教室 → 主视图退出。系统学校链接已在真实默认vivo浏览器验证，返回保持原侧栏及同一App进程。
3. 检测面板颜色、光晕、玻璃均复用现有token；电脑8种外观组合通过，最终APK深浅色真机图已重拍，原浅色和其他设置已恢复。
4. 标题“检查学校能否连上”，说明“只检测学校登录入口能不能打开，不用账号密码，不代表登录一定成功”，按钮“重新检测”。
5. 网页版 `diagnostics.html` 只增加指向 `/` 的“‹ 返回”，其余不变。
6. 当轮versionName **1.0.1**、versionCode **6**（本轮第9项已升7，不复用6），正式证书与1.0.0一致，release不可调试、R8仍关闭。签名脚本按原证书选择唯一私钥条目，不再假定条目名称；密码由用户在自己终端输入，不入命令行或日志，密钥路径不写入本仓库。最新code7包/源码一致性、大小与校验值见 `release-package.json`。
7. 最终包真机覆盖安装成功，账号和设置保留、自动登录，无需用户再次输入密码；所有返回层级及系统浏览器返回通过。详情见 `phone-results.json`。初轮曾因自动化点击落到被固定退出栏覆盖的链接处而误触退出，账号未删除，用户恢复后重测；最终一轮先滚出完整链接后验证，未退出账号。
8. 教室号按自然断点换行、号码不可拆，提示条地点优先且必要时两行；普通/单节课、周末、其他安排、考试地点和教室列头取消地点省略。<900px重叠单块内容宽<40px时按组起止合并满列：5px/3px内边距、第二门色板3px竖条、12px/1.25，地点每项最多2整行，放不下则按顺序留完整前缀并写“+N”；整组详情逐门展开，手机提示条加“等 N 门”。<340px改为满宽单日列表，默认有课的今天，否则周一；可切一到五，有周末课加六日；点日期换天、左右滑仍换周，重叠课各占一行。窄屏周控制区复用既有电脑两行44px控件布局，避免挤出刷新按钮，未缩字。340px以上课表不变。电脑教室按15px/600实际最长列头宽+6px算最大6–10列，沿用原翻页；随窗口/风格/字体加载重算，不改排序、查询和账号逻辑。

## 证据与基准

- Node **215/215**；签名PowerShell虚构元数据 **6/6**；Android JVM **48/48**、release构建与lint通过。Python **56/56**既有证据沿用（本轮没改Python/后端）。未增加并发、重试或新学校请求。
- `location-checks.json`：360/390 × 暖调/黑白 × 深浅 × 通透/磨砂共16组合，最长学校格式“本部知行楼-A1203-智慧教室”的普通课、单节课、提示条、周末/其他安排、考试、教室列头无地点省略/裁切/拆号。
- `overlap-checks.json`：32项，360两/三门、390两门重叠、四种风格外观、单节“+3”、两节“+1”、整组详情。>=40px的并排分支在测试页临时放宽原560px容器验证，不修改产品容器上限。
- `fallback-checks.json`：40项，280/320单日列表、切日期、详情、左右翻周、完整原地点、无横溢；340恢复原网格；900/1280按最长列头测宽分页，14间教室均可到达；四种风格外观×两种玻璃。
- `final-layout-baselines.json`：340/360/390/1280 × 三页与通过版2204fe3的PNG逐字节一致，即0像素差。
- **900档基准按6768799200更新**：测试样本最长文字暖调45.015px、黑白46.605px，宽度+6px后最大可放8列，每列54.875px，原10列已减少；不是硬编码8/9列。新暖调深色通透基准图 `classrooms-900-baseline.jpg`。1280样本仍10列、每列75.391px；只对1280保留原电脑版0差要求。
- `diagnostics-light-390.jpg`、`diagnostics-dark-390.jpg`：最终安装包实机截图，1260×2800等比缩至390×867，无个人信息。
- `timetable-overlap-phone-390.jpg`：vivo Chrome本地纯虚构预览实拍，含提示条和重叠格，不连学校、不含真实课程。实际CSS360×708，按比例输出390宽；不冒称真机CSS390，见 `overlap-phone.json`。340以上画面与拍摄时版本0差，故保留有效图片。
- `timetable-day-280.jpg`、`timetable-day-320.jpg`：电脑真实布局检查的小屏样例图，不冒称真机。

浏览器工具：Browser plugin not available，使用已安装Playwright+Edge无头浏览器。所有电脑浏览器/API替身均为虚构数据。测试页只发本地请求，真实学校资料不进入仓库；原始UI树仅在内存解析，输出静态标签/状态/坐标，截图只保留检测页或虚构课表。构建仍有既有Gradle flatDir/Kotlin metadata警告，本轮未扩大依赖升级。

## 重跑相关检查

用网站完整Python环境在项目根目录启动本机服务（不输入任何真实账号）：

```powershell
& .local/tools/mise-data/installs/python/3.12.15/python.exe -B web/server.py --host 127.0.0.1 --port 3047
```

另开终端，`PLAYWRIGHT_MODULE` 指向本机已安装Playwright；浏览器测试拦截全部API为虚构样例：

```powershell
node tests/browser/native-navigation.cjs
node tests/browser/locations.cjs
node tests/browser/overlap-locations.cjs
node tests/browser/fallback-layouts.cjs
node tests/browser/overlap-desktop.cjs
node tests/browser/course9.cjs
node tests/browser/course9-unaffected.cjs
node --test tests/timetable.test.mjs tests/classrooms-view.test.mjs tests/native-navigation.test.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File tests/signing-alias.tests.ps1
```

签名由用户执行 `scripts/sign-android-release.ps1 -StoreFile <原密钥文件>`，详见 `docs/android-release.md`。正式1.0.0可直接覆盖，不卸载；debug证书不同才需要先卸载debug并清数据。密钥和密码须用户自行分别备份两份。

用户观察登录较慢，本轮没有新增测速或改登录流程，另轮再安排。
