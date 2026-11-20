# 查之 Android：签名与草稿发布

## 当前修复版 1.0.1（versionCode 7）

规范：[Issue #1 评论6731179564](https://github.com/Qiubai10086/-/issues/1#issuecomment-6731179564)及[第9项6769967012](https://github.com/Qiubai10086/-/issues/1#issuecomment-6769967012)。从 `be1880598df8078a19b78b81fd89e9f640da24d8` 建 `codex/hark2-fix`，不合并、不公开、不改线上网站。code6已安装过，第9项使用code7，不复用旧码。

在自己的 PowerShell 运行下文同一个 `scripts/sign-android-release.ps1`。必须选择 **1.0.0 原有的仓库外密钥**，脚本不再生成新密钥；自己输入密码，本次只签一个 code 7 包。脚本按原版证书指纹自动选择唯一的私钥条目，不再假定名称为 `chazhi`；如提供 `-KeyAlias`，该条目也必须匹配原证书。密码通过当前进程环境传给 keytool，不放命令行、不写日志。产物 `.local/artifacts/android-release/chazhi-1.0.1.apk`。签名证书 SHA-256 应与原版一致：`90505d2be97ea46b50839b2be2c79accfc335a73c70cc9e6837b8dc855b045b4`。

安装在现有正式版上使用 `adb install -r`，**无需卸载，不清空账号、缓存和设置**。完成真机测试后仅创建 `v1.0.1` 私有草稿，附 APK 与 SHA-256 校验文件；未经复核不要公开。具体证据见 `docs/hark2-fix/`。

以下为 1.0.0 初次签名的历史记录；其中生成密钥、两包覆盖测试和版本号只属于当时的 A4，当前按本节执行。

## 1.0.0 历史记录

规范：[Issue #1 评论6717732076](https://github.com/Qiubai10086/-/issues/1#issuecomment-6717732076)，开工引用6721531119。工作分支 `codex/hark2-a`，从 `6770041fd0920e988b005efb9de7e8fef36e9bb5` 继续；只创建草稿，不合并 main、不公开发布，也不改正式网站 v15。

## 密钥由用户自己生成、保管

**release keystore 或其密码一旦丢失，就无法再用相同身份对已安装正式版覆盖升级。用户必须自行备份两份，保存在不同位置；Codex 不保管、不复制密钥，也不读取、记录密码。** 本项目不使用 Google Play App Signing 托管密钥。官方依据：[Android 应用签名](https://developer.android.com/studio/publish/app-signing)。

在用户自己的 PowerShell 终端运行（脚本使用带BOM的UTF-8，兼容Windows自带PowerShell）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 'D:\Users\L\Documents\ChatGPT\教务系统空教室查询易视化\scripts\sign-android-release.ps1'
```

脚本让用户选择仓库之外的路径；默认建议“文档/查之签名/chazhi-release.p12”，可直接换成自己选择的完整路径。不存在时由用户终端里的 `keytool` 生成 PKCS12、RSA3072、有效期10000天、alias `chazhi`、证书主体 `CN=Chazhi`，不要求填写真实姓名。密码由 keytool 自己在终端询问，Codex 不参与；已有密钥只使用、不覆盖。

之后用户用隐藏输入再输一次密码完成两次签名。脚本仅为当前子进程设置 `CHAZHI_STORE_FILE / CHAZHI_STORE_PASSWORD / CHAZHI_KEY_ALIAS / CHAZHI_KEY_PASSWORD`，不写密码文件，不把密码放命令行；结束在 finally 中恢复环境并清理 SecureString/BSTR。不向 Codex 发送密码或终端全文。

本机 gh 尚未登录；两个包完成且签名密码环境已清理后，脚本检查 gh，必要时由用户在自己终端执行网页授权 `gh auth login --web`。这一步是连接GitHub创建草稿，不是学校登录；不要转发授权码或密码。Codex 不读取连接器的令牌替代CLI登录。

Gradle 也兼容用户自己维护的 `android/keystore.properties`，属性为 `storeFile / storePassword / keyAlias / keyPassword`（路径使用 `/`），环境变量优先；该文件及所有 `.jks/.keystore/.p12` 均忽略。**本轮默认不创建这个明文密码文件。** 真实密钥必须在仓库之外，Gradle与脚本都会检查；签名值不全时正式构建停止，不把未签名包冒充正式产物。

## 版本与构建

- 正式 `versionName=1.0.0`，`versionCode=4`（A3为3）；release `debuggable=false`，`minifyEnabled=false`，本轮不开R8，因而不引入新混淆/keep规则或调整技术栈。
- 保留debug构建命令；正式构建为 `scripts/build-android.ps1 -Variant Release -VersionCode 4`，需用户的临时签名环境。准备步骤仍先生成 Kotlin↔Python 虚构参考 `.local/tmp/a3-kotlin-reference.json`，再同步前端、assembleRelease、testReleaseUnitTest；不能在CI省略生成步骤。本轮不新增CI。
- 无密钥的预检查用 `-Variant Release -VersionCode 4 -UnsignedRelease`，明确跳过签名配置读取，产物仅为 `.local/artifacts/android-preflight/chazhi-1.0.0-unsigned.apk`，不安装、不上传。
- 用户终端签名脚本依次生成正式code4，以及同一密钥签名的code5覆盖测试包；产品代码相同，只改versionCode。正式产物：`.local/artifacts/android-release/chazhi-1.0.0.apk`；测试包：`.local/tmp/android-upgrade/chazhi-1.0.0-code5-test.apk`。后一次构建覆盖Gradle输出，不覆盖已单独保存的正式code4产物。
- code5测试通过后删除明确的临时APK文件，手机保留升级后的安装与数据；不降回code4、不再次卸载。**4和5均已预留，后续发布versionCode至少6，不能复用或回退。** 源码默认4对应本次草稿的正式产物，不代表未来可复用4。

使用 SDK build-tools36.0.0 的 `apksigner verify --verbose --print-certs` 验证两个包，确认签名一致且不是Android Debug证书，并用aapt确认包名、版本及release无debuggable标记。正式APK再计算SHA-256；证书指纹是公钥证书摘要，与APK文件校验值不是同一项。官方依据：[apksigner](https://developer.android.com/tools/apksigner)。

## 安装、升级测试与草稿

真机卸载前必须再说明并取得用户同意：**release与debug签名不同，首次必须先卸载debug版；会清空App里的加密账号本、缓存与设置，需要用户重新输入学号和两套密码。** 不导出或迁移手机私有数据。用户同意后，安装正式code4，用户手动登录勾选记住，验证空教室/课表/考试；再 `adb install -r` 同签名code5，确认缓存与自动登录保留。正式版不启用WebView调试；验证用正常界面，不为测试打开release调试。

仅把正式code4 APK及其 `SHA256SUMS.txt` 放到草稿；不上传code5测试包、密钥、密码、原始日志或用户数据。Release说明须包括首次卸载debug、重新登录、常规同签名覆盖升级方法、APK校验值和证书SHA-256指纹。使用明确提交作为target，避免默认指到main：

```text
gh release create v1.0.0 <chazhi-1.0.0.apk> <SHA256SUMS.txt> --repo Qiubai10086/- --draft --target <完整提交> --title "查之 Android 1.0.0" --notes-file <已检查的说明文件>
```

创建后确认 `isDraft=true`、两个正确附件；不点发布，不把草稿改公开。需要仓库权限才能查看草稿。草稿的临时链接和最终提交号以 Issue #1 本轮回执为准，不能把预检查当作签名/真机已通过。

## A4 本机预检查（2026-11-08）

未读取任何release密钥或密码，使用明确的UnsignedRelease路径完成 `assembleRelease`、release lint及 `testReleaseUnitTest`；aapt核对包名正确、versionName1.0.0、versionCode4、SDK24–36，无application-debuggable标记。Node207/207、Python56/56、release JVM48/48（含Kotlin↔Python33）均通过。用户交互脚本语法检查通过，使用UTF-8 BOM兼容Windows自带PowerShell；Git忽略规则已核对。

之后用户在自己终端完成了两个包的签名；脚本最后一次GitHub授权未完成，不影响两个已签名包。没有重新生成密钥或再次索取签名密码；单独完成gh网页授权，确认Qiubai10086可访问仓库。不为此读取连接器令牌，也未启用全局Git凭据助手。

## 最终签名与真机结果

正式 APK `chazhi-1.0.0.apk`，**4,358,395 字节**，versionName1.0.0/code4。证书主体 `CN=Chazhi`，RSA3072，apksigner验证通过，v2签名有效；code5覆盖测试包验证为同一证书。

证书 SHA-256：

```text
90505d2be97ea46b50839b2be2c79accfc335a73c70cc9e6837b8dc855b045b4
```

正式 APK 文件 SHA-256（与证书指纹不同）：

```text
85ab25fd09c7c82df98feccfb5b150046fb3b97e0293fc14f7738ce2565795fc
```

用户在明确知悉账号本/缓存/设置会清空后，授权卸载debug并测试，另自行在正式App输入账号和两套密码、勾选记住。测试只通过正式界面和ADB元数据，没有为release打开WebView调试，没有截图或导出私有存储。脱敏记录见 [hark2-a4/device-results.json](hark2-a4/device-results.json)。

- 卸载A3 debug(code3)及安装正式code4均成功，系统包标记无DEBUGGABLE；登录后三项查询可用：空教室33间、课程表已更新、考试已读取1项。
- 同签名code5 `adb install -r` 成功，未再次卸载、未再次输入密码，自动登录恢复；三页仍有数据并查询成功。首个3.255秒的UI快照尚未出现WebView，14.223秒快照已有33间结果与导航。没有抓到「先显示本机缓存」文字，不把本轮描述为已量化1秒缓存门槛；A4只验证升级后数据可用和免登保留，未导出缓存文件逐字比较。
- code5及正式code4均无debuggable，尝试run-as被系统以package not debuggable拒绝，没有打开调试绕过。仅检查本App新UID10351的417行日志，密码/Cookie等字段模式0命中、FATAL0；不保存或打印日志原文，不读取真实密码逐字匹配。
- 覆盖验证后，删除 `.local/tmp/android-upgrade/chazhi-1.0.0-code5-test.apk` 和Gradle输出中的code5 APK两个明确文件，删除前已确认两者版本和绝对路径都在项目内；保留单独保存的正式code4 APK。手机保留同代码、同签名的code5安装及数据，下次versionCode必须≥6，不回退。
- debug卸载使原后台耗电设置重置。依用户A3已明确给予的「允许查之后台耗电、试用一天」授权，只为正式版恢复「应用信息 → 电量 → 后台耗电管理 → 允许后台耗电」，未改其他App或全局电池设置；不重复测A3性能/全天电量。结束回到已登录的查之。

本轮签名、构建与上述真机步骤完成；GitHub只建草稿，实际URL及附件核对在Issue回执，不合并main、不公开发布。
