# 查之 Android A1

规范：Issue #1 评论 [6705957079](https://github.com/Qiubai10086/-/issues/1#issuecomment-6705957079)。从 `ee91879c1f5cd501256aa679c3c21af084c13450` 分出 `codex/hark2-a`。`codex/hark2-b` 不变；本轮不合并、不发布、不安装到手机，也不使用真实学校账号测试。

## 组成

- Capacitor **8.6.0**（npm stable，2026-11-07 查询）：包名 `io.github.qiubai10086.chazhi`，名称「查之」，min SDK 24、compile/target 36。
- 原 `web/` 界面原样打包，暖调/黑白、深浅色、通透/磨砂均包含。`scripts/prepare-android.mjs` 只取前端资源和字体许可证，esbuild 单独打包原生入口。
- `web/app.mjs` 只在原生环境动态加载 `web/native/entry.mjs`；浏览器仍使用原来的 `/api` 后端。后端、共享 Python 客户端和学校接口未改。
- `web/native/auth.mjs`、`classrooms.mjs`、`timetable.mjs`、`exams.mjs` 分别移植 Python 登录/三个查询客户端；`protocol.mjs` 提供 HTML 解析、RSA PKCS#1 v1.5 和逐跳重定向；`api.mjs` 保持前端现有接口结构、按账号切换、全天查询/停止与四请求上限。
- `android/app/src/main/java/io/github/qiubai10086/chazhi/SchoolHttpPlugin.kt`：自定义 Capacitor 插件；`SchoolTransport.kt`：OkHttp **4.12.0**、每账号独立内存 Cookie 罐。两个学校主机仅允许 HTTPS/443，不跟随重定向、不自动重试；JS 负责 301/302/303/307/308，最多十跳。插件不返回 Set-Cookie，不读写 WebView Cookie，也不使用 CapacitorHttp。
- Kotlin **2.3.0**、AGP **8.13.0**、Gradle **8.14.3**、JDK **21**。

## A1 存储边界

安卓账号本（登录凭据）在 JS 内存；原生 Cookie 仅在 OkHttp 内存。空教室等查询结果缓存、常用教学楼和外观偏好使用 WebView localStorage，重建 API 后保留；不在 localStorage 保存密码或 Cookie。退出清理对应账号 Cookie，销毁插件清空所有 Cookie。没有 SharedPreferences/数据库/磁盘 Cookie 保存；未实现账号 Keystore（留 A2）。关闭或重新加载文档后需重新登录。

独立的检测页在安卓包内改走同一个 SchoolHttp；学校外链仍使用系统浏览器，系统浏览器会话与 App Cookie 互不共享。A1 不声称真实学校登录、验证码人工处理或真机网络已验收。

## 构建

所有工具/缓存置于项目 `.local/`，不提交。没有下载 Android Studio 或模拟器，也没有改 Windows 全局设置。现有 `D:/` JDK 21 和 ADB 保留。

```powershell
npm ci
$env:CHAZHI_PYTHON = (Resolve-Path '.local/tools/mise-data/installs/python/3.12.15/python.exe').Path
npm run test:native
npm run android:debug
```

构建脚本需要 `.local/tools/android-sdk/` 含 `platforms/android-36`、`build-tools/36.0.0` 和命令行工具；其他机器先按官方 SDK 安装说明安装，或把 Android SDK 放到该路径。安装 SDK 前把 ANDROID_USER_HOME 设到项目 `.local/cache/android-user`，避免其默认用户目录缓存。JDK 必须是 21；脚本为本次命令设 JAVA_HOME、ANDROID_HOME、ANDROID_USER_HOME、GRADLE_USER_HOME 和 TEMP/TMP。有本地 Gradle 8.14.3 时直接使用，否则使用仓库 wrapper；标准 wrapper 下载地址仍为官方地址且含官方 SHA-256。

Windows 的 Java 参数文件会误读中文路径；脚本为同一工作目录临时创建一个空闲盘符别名（不复制源码），在 finally 中撤销。根目录 JDK 的 java.home 也只在本次进程修正为绝对路径；编译器状态留在 Gradle 项目缓存。首次 SDK 调用默认写入用户目录的新增工具/缓存已搬回 `.local/`，原有 ADB 和授权文件保留。构建时可使用已有的无账号代理环境变量，不修改全局代理。

按复核评论 [6706553640](https://github.com/Qiubai10086/-/issues/1#issuecomment-6706553640) 修订：输出 `android/app/build/outputs/apk/debug/app-debug.apk`，恢复 Android 默认 debug 签名。本机 `~/.android/debug.keystore` 不存在时，构建脚本创建标准 Android debug key；Java 工具缓存仍隔离，调试密钥明确使用真实用户目录且不提交 Git。release 显式不签名，发布签名留 A4；没有安装到手机。

## 验证方法

`tests/native/fixtures.mjs` 为完全虚构的上游 HTML/JSON。`tests/native/python_reference.py` 调用原 Python 实现，Node 用假 SchoolHttp 调用 JS 移植，比较完整业务输出、错误码/文案和规范化请求序列；只有查询时间戳、nd 和随机 RSA 密文不作逐字比较，RSA 另用固定非零填充向量逐字对照。涵盖成功登录、两种密码错误、验证码、会话过期、恶意表单地址、三项完整/空/分页/异常、实验课程和待安排考试。

Node 另测重定向语义/白名单、并发四请求、RAM 账号、日期条件和 `/api` 编排。Kotlin JVM 单测覆盖本地白名单、账号 Cookie 隔离/过期/路径/安全属性、禁用重定向及退出清理。均不访问学校，不用手机。

本轮不部署。`tools/prepare-release.py` 显式排除 `web/native/`，网站的原有资源白名单不变；以后网页发布仍走原流程。

## A1 首次交付实测（859460d；签名/缓存已按后续复核修订）

- Python ↔ JS 同源虚构样例 **57/57**，另有 **8** 项 Node 接口/边界测试；Node 全量 **187/187**，网站 Python 回归 **52/52**。
- Kotlin 本机 Cookie/重定向/白名单/退出测试 **4/4**；`assembleDebug` 构建成功。
- APK **4,748,980 字节**（4.75 MB，4.53 MiB），包名/名称/24–36 SDK 范围和 debug 标记已用 aapt 核对；ZIP CRC、前端资源、两套风格及原生检测页适配已核对。未签名，不含 Python、测试数据或本地状态。
- 偏离方案：无。按“不签名”输出 `app-debug-unsigned.apk`，没有安装/真实学校/真机验证。

## A1 复核小修

- 非机密缓存改回 localStorage；新增 API 重建后空教室缓存、课程缓存、常用教学楼保留，凭据账号本仍随内存重建清空的测试。
- 默认 debug 签名恢复，release 不签名；密钥只在本机用户目录，不入库。
- Python 56→52 是运行范围不同：56 = `tests/web` 的 52 项 + `tests/test_local_server.py` 旧本地版 4 项；A1 首次只跑前者，没有删测试。本次一次全量合并执行 56/56。
- 相关 Node 86/86；全量 Node 188/188（包含 57/57 Python↔JS 对照）；网站及旧本地版 Python 56/56。安卓 JVM 四项复用未变更测试并随构建检查。
- 签名后的 `app-debug.apk` 为 **4,753,144 字节**（4.75 MB）；apksigner 验证通过，签名者 `CN=Android Debug, O=Android, C=US`，v2 签名有效。
