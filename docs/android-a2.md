# 查之 Android A2：加密账号本与七天免登

规范：[Issue #1 6706878626](https://github.com/Qiubai10086/-/issues/1#issuecomment-6706878626)；开工引用 6706903879。从 `22502c70b27e4b3574b462a5b96127a1f12254e6` 继续 `codex/hark2-a`，不合并、不发布。

**当前：代码、本机测试和 debug 构建完成；真机及互踢未测。** 2026-11-08 已说明真机用途并询问，用户答复“先不测手机”；未连接、安装或操作手机。设备仍保留此前 A1，不将本机通过算作 A2 真机验收。

## SecureVault

- `SecureVaultPlugin.kt`：只暴露 `save/load/list/forget/clear` 五个接口；插件注册在 `MainActivity.java`。
- `AndroidVaultCrypto` 使用 Android Keystore 的 AES-256-GCM，不导出密钥，`setUserAuthenticationRequired(false)`；每次加密由 Cipher 生成随机 IV，账号 UTF-8 字节作为 AAD，解密再次核对账号。
- 密文通过 `AtomicFile` 写进 `context.noBackupFilesDir/secure-vault/`；原有 `allowBackup=false` 保持。文件名用账号 SHA-256；私有文件头保留账号 AAD 索引，密码与策略字段的记录体均加密，不参与备份。
- 记录包括 `account/vpnPassword/jwPassword/savedAt/lastManualLogin`，以及加密的失效原因、自动登录开关、默认账号标记和显示姓名。学校 Cookie、会话路由仍只在内存，不写进保险箱。
- `VaultStore.kt` 将记录逻辑与加密、存储接口分开；JVM 测试用假加密和内存存储，实际插件只注入 Keystore 与私有文件实现，不降级到明文或浏览器账号本。
- Native `account-book.mjs` 分支通过 `web/native/entry.mjs` 连接 SecureVault；网页版原有 IndexedDB/WebCrypto 分支和后端不变。桥接数据、密码和密文均不打印日志。

官方 API 依据：[Android Keystore](https://developer.android.com/privacy-and-security/keystore)、[KeyGenParameterSpec](https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec)、[noBackupFilesDir](https://developer.android.com/reference/android/content/Context#getNoBackupFilesDir())。

## 七天与重登规则

- `web/native/vault.mjs` 实现账号本适配和 `createRememberedApi`。有效窗口为 `0 ≤ now-lastManualLogin < 7×24小时`；恰好七天、时间早于登录记录、已失效或已关闭自动登录均不自动提交凭据。
- 只有手动输入密码并登录成功、且选择记住时更新 `lastManualLogin`。自动重登、切换已保存账号和更新姓名不延长期限。存储层也核对期限，不能只靠前端判断。
- 启动时尝试一次默认账号；会话过期的查询最多自动登录一次、再重试查询一次。并行查询共享同一次登录；旧请求因 Cookie 客户端替换而中止时等待该次重登，不再另开一轮。
- 超期或重登失败停止自动登录，提示“请重新输入密码”，预填账号。密码错误将记录标为失效；只有成功的手动登录保存才能解除。网络失败不冒充密码错误，但也关闭后续自动重试。
- 原生 API 恢复会话时保留当前路由；退出过程中取消的重登不能重新建立会话。保留原四请求上限，不增加并发或网络重试。

## 退出、忘记与缓存

按实际网页版行为执行：**退出会询问是否同时删除账号密码；取消＝保留密码并退出，确定＝删除并退出；两种都会清掉当前账号缓存。** 保留密码退出时取消默认账号、停止下次自动登录；“忘记账号”删除对应密文，清空账号本删除全部记录。

A1 的“退出后缓存消失”是上述原有退出行为。A2 真机项目按新规范改为“不退出，直接杀进程”检查缓存，没有改写退出语义。非机密查询缓存与常用教学楼继续用 localStorage。

## 验证码

登录或查询一旦识别验证码，停止自动登录；显示“需要验证码，打开学校页面手动验证”，保留现有外部链接，通过 Capacitor 的外链处理使用系统浏览器。回到 App 后用户重新输入并点“重新登录”。没有识别、绕过或代填；系统浏览器的 Cookie 不导入 App。

## 本机验证

- 相关测试已覆盖七天边界、账号 AAD 不匹配拒绝、失效标记、只重登一次、并行重登、验证码及密码错误分支。
- 最后一次全量：Node **203/203**（含 Python↔JS 对照 57/57）；Python **56/56**（网站52＋旧本地版4）。
- 安卓 JVM **10/10**（网络4＋保险箱6），假加密测试不依赖手机 Keystore。`npm run android:debug` 构建成功。
- `app-debug.apk`：**4,864,589 字节**（4.86 MB），版本 `0.2.0-a2`、versionCode 2；原 debug 签名、v2 验证通过。release 不签名。
- 复现沿用 `docs/android-a1.md` 的完整 Python 环境及 `npm run android:debug`；新增相关 JS 测试为 `tests/native-vault.test.mjs`，JVM 测试为 `VaultStoreTest.kt`。工具、缓存不入库，密钥不入库。

## 等待用户允许的真机步骤

1. 解释屏幕占用及需要两次用户输入密码，等用户明确同意后才连接 vivo、`adb install -r` 覆盖 A1。
2. 用户在 App 输入密码并勾选记住；杀进程重开，确认自动登录。
3. 用户在电脑正式 v15 网页用同一账号重新登录；回 App 查询，记录是否被踢、是否自动重登。**当前互踢结果：未测。**
4. 不退出，直接杀进程，检查查询缓存；只抓本 App logcat，不读取、保存或打印密码。
5. 用真实结果补回执；本轮用户尚未允许这些步骤，不能把假实现测试当真机结果。
