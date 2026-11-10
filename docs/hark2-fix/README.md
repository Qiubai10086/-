# 查之 Android 1.0.1 修复

规范：Issue #1 评论 [6731179564](https://github.com/Qiubai10086/-/issues/1#issuecomment-6731179564)；开工引用 [6766928455](https://github.com/Qiubai10086/-/issues/1#issuecomment-6766928455)。分支 `codex/hark2-fix`，基于 main `be1880598df8078a19b78b81fd89e9f640da24d8`。不合并、不公开，不部署网站。

- App 检测入口由 `web/app.mjs` 拦截，使用 `web/native/navigation.mjs` 的原生 HTML dialog，复用同一份 native API/账号会话。不导航，不重建前端；关闭后焦点以 preventScroll 恢复。
- `@capacitor/app@8.1.2` 接管 Android Back：检测面板 → 账号侧栏 → 弹层 → 添加账号回原账号 → 非首个标签回空教室 → 退出。侧栏继续消费原有 history 标记；弹层发送 cancel 使用既有关闭动画。
- 检测页的标题、说明、按钮按定稿；颜色、玻璃、光晕来自现有 token。网站只增加指向 `/` 的「‹ 返回」，其余不变。
- 学校原课表保留 HTTPS `target=_blank` 链接：Capacitor Bridge.launchIntent 已将非 App origin 的导航交系统 ACTION_VIEW，未增加浏览器依赖或内嵌学校 WebView。
- 版本 1.0.1 / 6，release 不可调试，R8 保持关闭。签名必须复用 1.0.0 密钥；脚本仅处理一次 code 6 签名，已移除旧的 code 4/5 生成步骤。

## 电脑证据

Browser plugin not available，使用已安装 Playwright + Edge 无头浏览器，只有虚构资料。入口 `/timetable`，打开侧栏、打开检测，逐层返回，恢复同一文档、同一滚动位置、无再次登录；打开课程详情并返回；非首标签先回空教室，下一次才调用退出。八种外观组合（暖调/黑白 × 深浅 × 通透/磨砂）无横溢、无页面 JS 错误。网页版检测页返回链接为 `/`。数据见 `browser-results.json`。

测试：Node 210/210（含新增返回/检测3项）；Python 52+4=56/56；Android JVM 48/48；unsigned release assemble + release lint 通过。构建仍有原有 Kotlin metadata / Gradle flatDir 警告，未因此扩大升级依赖。

签名补修：用户原文件存在，但私钥名称不是脚本默认的 `chazhi`，首次签名报 `No key with alias`。改为在用户自己的终端输入密码后，按 1.0.0 证书 SHA-256 自动选择唯一私钥条目；不匹配就停止。PowerShell 6/6 虚构元数据测试通过（非默认名称、错误证书、只有公钥、重名证书歧义、显式选择、CRLF）；测试未打开真实密钥。源码和公开文档不记录原密钥的私人位置。

重跑：

```powershell
# 先以 web/ 为静态根目录启动本机服务，端口3047；API由浏览器测试虚构替身提供。
$env:PLAYWRIGHT_MODULE='C:/Users/L/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
node tests/browser/native-navigation.cjs
node --test tests/native-navigation.test.mjs
```

## 1–7 项真机与签名

已在用户授权后，由1.0.0/code5正式包覆盖安装1.0.1/code6，不卸载。证书与1.0.0一致，原账号仍在，启动自动登录成功。检测面板侧滑回侧栏、按钮返回、侧栏侧滑回课程表、课程详情侧滑回课表、课表/考试侧滑先回空教室、主视图再侧滑退出，全部实测。检测面板开关前后原课程块坐标一致；精确scrollY=400保留另由电脑测试验证。

学校链接会打开系统默认 vivo 浏览器，侧滑返回仍是原侧栏，App进程未换，没有登录提示。第一次自动化坐标点击落到覆盖链接的固定退出栏，误触了退出（没有删除账号）；用户恢复登录后，先滚动侧栏使链接完整可点，再完成了这一项。误触不记作产品重载问题。

深浅色两张390×867小JPG已拍，无姓名、学号或账号本。原图1260×2800等比缩小，未修改App视口设置；测试后外观恢复原浅色，玻璃设置未改。统计见 `phone-results.json`。当时APK为4,363,679字节，SHA-256见JSON；**该包尚未包含后续追加第8项，不能作为最终1.0.1交付包**。

## 第8项：地点完整显示（进行中）

引用 [6767695016](https://github.com/Qiubai10086/-/issues/1#issuecomment-6767695016)，开工 [6767734424](https://github.com/Qiubai10086/-/issues/1#issuecomment-6767734424)。地点按自然断点插入wbr，号码为不可拆分的转义文本；提示条地点与时间保留，课程名让位，空间不足使用两行；考试地点和教室列头取消省略。普通课块按剩余高度把课程名限制为最多两行，优先留下地点，极矮单节块无可用整行时暂隐藏可见课名（完整名称仍在可访问标签和详情里）。

360/390 × 暖调/黑白 × 深浅 × 通透/磨砂共16组合已通过文本几何检查，包含最长学校格式样例“本部知行楼-A1203-智慧教室”、普通课/单节课、下一节、周末、考试、教室列头，见 `location-checks.json`；相关40项Node测试通过。以下边界按当前裁定分别记录：

- 360宽重叠课：已由6767994309裁定并实现，见下节，不再阻塞。
- 现有最小280宽、黑白字体：号码36.83px，卡片37.59px，扣既有留白/边框放不下。
- 900宽电脑教室10列：号码45.02px，列宽43.89px，放不下。

已在 Issue [6767996924](https://github.com/Qiubai10086/-/issues/1#issuecomment-6767996924)、[6768036933](https://github.com/Qiubai10086/-/issues/1#issuecomment-6768036933)、[6768086292](https://github.com/Qiubai10086/-/issues/1#issuecomment-6768086292)向Hark2询问兜底，未擅自缩字、拆号码或改列数。尚未重新签名、没有草稿Release；真机虚构课程图已补，仍待两个边界的规则确认后完成最终打包，不合并、不公开。


## 第8项重叠课程裁定已实现

完整读取并引用 [6767994309](https://github.com/Qiubai10086/-/issues/1#issuecomment-6767994309)，开工回执 [6768202312](https://github.com/Qiubai10086/-/issues/1#issuecomment-6768202312)。

- 仅<900px：测量各原始课块扣除边距、边框和内边距后的内容宽度，任何一块<40px时，将整组换成覆盖原组最早开始到最晚结束的满列合并块。>=40px维持原并排，电脑不启用合并。
- 合并块沿用第一门课程背景和边框，第二门色板的现有hue作左侧3px竖条；padding 5px 3px，12px/1.25，第一行600字重的“N 门课”。地点按原顺序，号码不拆，每项最多2整行；有任一项放不下就保留能容纳的前缀项，最后完整显示“+N”，其余内容留在整组详情和完整aria-label中。
- 点击进入既有32/50/90%课程面板，使用原样式和动效。全部课程的名称、时间、完整地点、教师均可见，各项可展开周次和调课/待核对详情。手机下一节显示第一门课并加“等 N 门”，地点完整；电脑版提示条及原有当前课程时间计算保持不变。
- `tests/browser/overlap-locations.cjs`：32项实测，包括360下2/3门、390下2门，深浅色和暖调/黑白，单节高度不足的“+3”、3门两节块的“+1”、整组详情与展开。正常手机容器本有560px上限；为测>=40px分支，另在**测试页**临时取消该上限，不改产品CSS。所有可见行无省略/横纵溢出，号码不拆、完整行放置、单个地点不超过2行；统计见 `overlap-checks.json`。
- 900/1280×三页均与068896b逐字节相同PNG，即0像素差；见 `overlap-desktop-checks.json`，复现脚本 `tests/browser/overlap-desktop.cjs`。
- 全量Node 213/213；Python56、JVM48、签名PS6的既有效证据沿用，没有改这些路径。
- 用户再次授权约2分钟后，在vivo Chrome打开**只含虚构数据、没有学校转发**的本地预览，实拍 `timetable-overlap-phone-390.jpg`（390宽小JPG）。手机实际CSS视口360×708，原截图按比例缩到390，不冒称手机CSS视口390；统计见 `overlap-phone.json`。拍完移除本轮ADB 3048反向转发、9246转发，保留浏览器，不安装新包。

280px黑白普通课块和900px电脑教室列头的兜底仍待原提问裁定，未擅自缩字或改列数。第8项**整项尚未完成**；因此最终重新签名、覆盖验证、草稿Release仍未执行。当前手机仍是之前通过前7项的code6包，不含本节和此前地点修改。不合并、不公开，网站v16保持不动。

用户另外观察登录等待较长；本轮未新增测速或调整登录流程，后续由Hark2另行安排。
