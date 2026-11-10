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

签名和真机结果将在用户完成签名并授权手机后补齐。此时不声称真机通过。
