# 查之 Android A3：本机后台刷新

规范：[Issue #1 评论 6717405495](https://github.com/Qiubai10086/-/issues/1#issuecomment-6717405495)，开工引用 [6717415834](https://github.com/Qiubai10086/-/issues/1#issuecomment-6717415834)。从 `c3ac566c4bf2eb85eebfce9ae9bcd9b193efd754` 继续 `codex/hark2-a`；不合并、不发布，网页版 v15 不变。

## 实现

1. `BackgroundSchoolClient.kt` 仅移植登录/查询条件、空教室分页/当天12节、考试（含未安排项）。JSON 字段沿用 JS；时间戳和实际耗时自然不同。使用 SchoolTransport 的 HTTPS 白名单、逐跳重定向和独立内存 Cookie 罐，不读取 WebView Cookie，不做课表。SchoolTransport 增加共享的四请求槽，前后台合计也不超过原上限；后台自身串行，无额外重试。
2. `BackgroundRefresh.kt` 使用 WorkManager **2.12.0** 的唯一账号 PeriodicWork，每小时一次；网络已连接、电量不低。首次任务可立即安排，后续由系统按周期调度，不保证整点或准时。运行前、每次请求前及提交前检查手机本地 `07:00 ≤ 时间 < 22:00`。教学日期仍按学校的 Asia/Shanghai。
3. 同一个 AndroidAccounts/VaultStore 复用 Keystore 账号规则：已保存、自动登录启用、未失效、`0 ≤ now-lastManualLogin < 7天`。后台不保存新密码、不推进七天时间。验证码停止自动登录并记录 CAPTCHA_REQUIRED；密码错误标失效。网络等暂时失败不密集重试，等待下一周期。前后台共用锁处理账号元数据，结果写回前检查任务代次和手动登录时间，避免退出/换条件期间的旧请求写回。
4. 计划及结果仅写在 `noBackupFilesDir/background-refresh/`，AtomicFile 写入；文件名为账号哈希。结果只含账号/学期、日期/楼号、完整空教室与考试 JSON、更新时间，不含密码、Cookie 或会话路由。启动和恢复前台通过 BackgroundRefresh 插件读取，核对账号/学期后分别比较各查询时间；只合并较新完整数据，保留较新前台缓存，不引入课表或会话。使用现有状态文字显示「后台更新于 HH:MM」，不发通知。
5. 退出在原生 API disconnect 之前取消该账号任务；SecureVault 禁用自动登录、forget、clear 同步取消并删除该账号结果/计划。其他账号不受影响；常用楼变更会更新本账号计划。仅原生入口加载这些模块，网页版仍走原 /api。

## 依赖与复现

- [WorkManager 官方版本](https://developer.android.com/jetpack/androidx/releases/work)、[周期与约束说明](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work)。新增 work-runtime 2.12.0、jsoup 1.18.3（只解析 HTML，不执行脚本），启用 desugar_jdk_libs 2.1.5 以支持现有最低 Android API24 的 java.time；JVM 测试使用 org.json 20250517。
- `scripts/prepare-kotlin-reference.mjs` 从既有 `tests/native/fixtures.mjs` 选出所有 auth/configuration/rooms/exams 样例，调用原 Python 参考实现；33项输入及预期结果仅生成到被忽略的 `.local/tmp/a3-kotlin-reference.json`。Gradle 的 BackgroundReferenceTest 对照值、错误/诊断、请求字段和登录步骤，不另造一套假样例。
- `npm run android:debug` 会生成参考样例、准备前端、同步、assembleDebug 和 testDebugUnitTest。沿用 A1 的本地 JDK/SDK、默认 debug 签名；release 不签名，工具/密钥/APK不进库。
- `tests/native-background.test.mjs` 覆盖缓存新旧、账号/学期隔离、完整性和重建；BackgroundPolicyTest 覆盖7/22点边界、七天/失效/关闭自动登录、12节输出与前后台四槽共享。

## 验证记录

电脑：Node **207/207**（含4项新缓存合并测试及原Python↔JS57项）；Python **56/56**（网站52＋旧本地版4）；安卓 JVM **48/48**（Kotlin↔Python33、后台策略/12节/四槽5、网络4、保险箱6）。debug 构建通过。构建器对现有 Kotlin 元数据输出兼容警告，未改 JDK/AGP 或全局工具。

真机：用户已在本轮说明用途后明确授权「现在可以，通过后直接测」。覆盖安装成功，自动登录成功；先前完成的 Worker 结果已在启动时合入并显示后台更新时间，取消任务后结果文件消失。

在默认「智能控制后台耗电」下，最终构建强制触发获 `Running job [FORCED]`，但任务退到后台约6–7秒后被系统取消，回到前台才重启；Android 通用 RUN_ANY_IN_BACKGROUND 为默认 allow，并不能代表 vivo 未限制。「应用信息 → 电量 → 后台耗电管理」实际还有「允许后台耗电」和「限制后台耗电」选项。用户询问耗电后，已说明尚无全天电量实测，不能给耗电百分比；按本轮完成任务约45–70秒、每天约15轮，仅估算11–18分钟后台联网，不等于耗电比例。用户明确选择「先允许，完成测试后试用一天」，因此只把查之改为「允许后台耗电」并保留，未改全局电池/其他 App 设置。补测结果见后续记录，未取得的结果不计通过。

测试使用带 namespace 的命令（此机 WorkManager 任务不在默认命名空间）：

```text
adb shell cmd jobscheduler run --force --user 0 --namespace androidx.work.systemjobscheduler io.github.qiubai10086.chazhi <本次jobId>
```

JobId由本 App 的任务记录取得，不固定为0；本轮取消再登记产生过多个编号。WorkManager 首次任务也可能已开始，强制命令不独立证明起点；以实际 Worker 结果文件、后台/前台时间和系统停止记录判断。`BackgroundRefresh.read` 附带不含账号/请求数据的 job 状态与固定 outcome 代码，帮助区分完成、跳过及错误；不记录异常原文。

### 最终真机结果

最终 APK：`0.3.0-a3` / versionCode 3，**6,458,528 字节**，默认 debug 签名，release 不签名。脱敏记录见 [hark2-a3/device-results.json](hark2-a3/device-results.json)。

- 在用户允许的「允许后台耗电」下重新登记并强制触发，App 一直留在后台直到结果文件写完；通过只列文件名确认存在后才打开 App，没有读取或导出文件内的学校数据。最终任务仍曾被取消一次，随后系统自行重新安排并完成，不能写成「完全没有中断」。没有增加应用层重试或并发。
- 完成文件含12/12节空教室、完整考试结果；回到前台后两个缓存均合入成功，显示 **「后台更新于 13:22」**（设备时区 Asia/Shanghai；文件时间 `2026-11-08T05:22:02.346Z`），手动登录时间未变。账号有效、自动登录开关保持启用，无需用户重复输密码。
- 结果完成后 WorkInfo 已回 ENQUEUED、尝试次数归零；周期重置后的 outcome 为 null，不把它当作成功证据，成功以实际结果文件及合并结果判断。未测试实际七天等待、全天电池增量或连续数小时的自然周期准时性；WorkManager 本就允许延后。
- 真机没有遇到验证码或密码错误；本轮相关错误输出由33项虚构上游对照及既有账号规则测试覆盖，不冒充真机已覆盖。
- 本 App UID 10350 保留日志共641行，检查标记可见，密码/Cookie/Authorization等字段赋值模式0命中、FATAL EXCEPTION 0，观察窗口JS异常0。仅内存检查、不保存或上传原文；没有读取真实密码做逐字匹配。按PID过滤曾返回空，未将空结果算作证据。
- 结束保持 App 安装、登录及每小时任务；只按用户授权保留「查之 → 应用信息 → 电量 → 后台耗电管理 → 允许后台耗电」。未改其他App、全局电池设置或通知权限，未新增通知；关闭本次QA桥接并移除本次端口转发，手机可正常使用。全天耗电留给用户试用一天后查看，不承诺具体百分比。

本轮实现及上述真机范围完成，待 Hark2 复核；不合并、不发布。原工作区其他16处未提交改动保留，没有混入本轮提交。
