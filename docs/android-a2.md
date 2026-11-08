# 查之 Android A2：加密账号本与七天免登

规范：[Issue #1 6706878626](https://github.com/Qiubai10086/-/issues/1#issuecomment-6706878626)；开工引用 6706903879。从 `22502c70b27e4b3574b462a5b96127a1f12254e6` 继续 `codex/hark2-a`，不合并、不发布。

**当前：代码、本机测试、debug 构建及授权范围内的 vivo 真机测试完成，待 Hark2 复核。** 测试代码提交 `f78c551d886eb83401154e0a0c379c5895e69741`。用户先要求暂不测手机，后明确允许使用，并亲自在 App 输入两套密码、在电脑正式 v15 用同一账号登录。2026-11-08 完成本节下方真机记录；未合并、未发布，正式 v15 不变。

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

## 真机记录（2026-11-08，Asia/Tokyo）

开工引用 [6717224852](https://github.com/Qiubai10086/-/issues/1#issuecomment-6717224852)。设备为 USB 连接的 vivo V2359A，使用上述提交的 `app-debug.apk`，`adb install -r` 覆盖成功。脱敏结果见 [hark2-a2/device-results.json](hark2-a2/device-results.json)。本轮仅测试与补充文档，没有改产品代码、UI、后端或部署。

1. **保存与计时通过。** 最初用户点已保存账号填入后登录，手动登录计时没有更新；经用户确认，这是预期行为。随后保留学号、清空两套密码，由用户真正手动输入并勾选记住：约 10.62 秒登录成功，观察到一次手动保存，`lastManualLogin` 向后更新，记录有效且自动登录启用。没有读取输入框值或调用保险箱 `load` 取密码。
2. **杀进程后自动登录通过。** 两次均使用 force-stop 后冷启动，没有退出登录。最终冷启动 Activity 耗时 0.418 秒（不代表学校登录耗时），自动登录成功，三项查询均成功，全天空教室 12/12 节。只检查保险箱 `list` 的时间/布尔元数据，确认自动登录未延长手动登录的七天期限；七天边界仍由本机单测覆盖，不伪造真机时间或等待七天。
3. **网页版同账号登录后 App 查询通过，本轮未观察到互踢。** 用户自行在正式 v15 网页登录后，App 重新查当天全天 12 节约 12 秒完成；该查询期间观察到 12 次学校请求，登录入口请求、认证重定向和认证失败状态均为 0，因此未触发自动重登。这个结果只说明本轮单次“网页版登录 → App 查询”未掉线，不声称所有场景均不会互踢，也不算真机验证了过期后的自动恢复。
4. **缓存持久化通过。** 最终直接杀进程前有 1 份完整全天缓存，重开仍在；自动查询随后更新成功。未退出、未清理应用数据；退出及忘记账号语义没有改动。
5. **日志检查通过（字段模式检查）。** 只读取本 App UID 的 logcat，排除无敏感信息的检查标记后共 422 行；密码、Cookie、Authorization 等字段赋值模式命中 0，FATAL EXCEPTION 为 0，观察窗口 JS 异常为 0。用检查标记确认日志通道可用；PID 过滤曾返回空结果，未将空结果当作证据。原文只在内存短暂检查，未保存、打印或上传；未读取真实密码进行逐字匹配，结论限于该检查口径。
6. **未遇到验证码或真实密码错误。** 这两分支及会话过期最多重登一次、AAD 不匹配、失效标记仍引用已有假实现/JVM 单测，不冒充真机已测。真机没有验证码绕过、外部 Cookie 导入或强制会话失效。

结束时 App 保持安装和登录状态，仅关闭本次 App QA 连接并移除本次 `tcp:9237` 端口转发；未关闭用户网页或修改全局调试设置。没有截登录页或新截图，没有保存密码、Cookie、学校会话、账号元数据原文或原始 logcat 到 Git。上述仅文档改动复用既有 Node 203、Python 56、JVM 10 项通过证据，不重复运行全量构建。
