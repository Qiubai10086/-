# 1.0.2 待办清单（唯一核对表）

图例：✅ 已完成且已验证 · 🟡 已做但未验证 · ❌ 未做 · ⏸ 暂缓 · ❓ 等用户决定

规则：
- 用户或 Hark 每提一条新需求，先加到这里，再开始做。
- Codex 每次回执必须更新本表：改状态，在「证据」一列写提交号或评论号；没动的条目原样保留。
- Hark 复核时逐条核对本表，不只看回执提到的部分。
- 状态为 ✅ 的条目必须有证据（测试名、截图或真机记录）。

## 速度
| # | 需求 | 来源 | 状态 | 证据 |
|---|---|---|---|---|
| S0 | 真机测基线（3 次取中位数） | 6795671277 | ✅ | S0 记录 |
| S1 | 会话加密保存复用；失效时静默重登 | 6795671277 | ✅ | 819a8bc JVM；fbe9b6a 真机 |
| S2 | 课表与实验课并行 | 6795671277 | ✅ | 课表未快 30%，已裁定瓶颈在学校（6817472770） |
| S3 | 登录页与公钥并行 | 6795671277 | ⏸ | 移出 1.0.2 |
| S4 | 当前页优先；打开先显示缓存 ≤1.5 秒 | 6817472770 / 6817777878 | ✅ | 981cb56：0.894 / 0.769 秒 |

## 提醒
| # | 需求 | 来源 | 状态 | 证据 |
|---|---|---|---|---|
| N1a | 课表页、考试页、空教室页各有铃铛 | 用户 2026-11-11 | ✅ | device/n1.json：vivo空教室铃铛打开、开启实心/保存、关闭空心；源码9b22861 |
| N1b | 侧栏「通知与后台」总入口 | 用户 2026-11-11 | ✅ | fbe9b6a |
| N1c | 未授权时开关全显示为关，第一次点开关才申请权限 | 6797221803 | ✅ | ac5673f；native-reminders.cjs 拒绝/撤销回归；reminders-toolbar/exam-reminders-before-360.jpg |
| N1d | 默认开启的项要明确告诉用户（授权后提示一次，每项加说明） | 用户 2026-11-12 | ✅ | ac5673f；6821401736 本轮提示随合并卡更新；native-reminders-ui.test.mjs + 102-custom-reminders.cjs：授权后准确列项、每页只提示一次；custom-reminders/360图 |
| N2a | 上课提醒（默认开，提前 15 分钟，每节课） | 6797221803 | ✅ | ac5673f；allDefaultsMatch6797221803PlusExamNewInOneTable：开/15分钟/每节课；旧送达证据不变 |
| N2b | 调课与换教室 | 6795671277 | ✅ | fbe9b6a 送达 |
| N2c | 明日预告（默认关，21:00，明天没课不发） | 6795671277 | 🟡 | device/result.json：本次TOM可见送达未完整核实；后台读数超时，不判未送达 |
| N3a | **有新考试**单独开关（默认开），独立渠道，首次/换学期/换账号不提醒 | 用户 2026-11-12 / 6817330416 | ✅ | ac5673f代码证据保留；9b22861虚构NEW在vivo通知界面可见（device/visible-notifications.json），独立exam-new排程；首次/切换抑制仍有原JVM证据 |
| N3b | 考试时间地点变动（默认开） | 6817330416 | ✅ | ac5673f；已改名「考试时间地点变动」；newAndChangedExamsHaveIndependentSwitchesAndChannels |
| N3c | 考前一天 20:00（默认开） | 6795671277 | ✅ | 并入 N3f 已完成（6821401736）；前一天默认勾选，时间默认20:00、可调；ReminderPlanTest + exam-default-light-360.jpg |
| N3d | 考前提醒（默认开，60 分钟） | 6797221803 | ✅ | 并入 N3f 已完成（6821401736）；默认开/60分钟不变，schema 1迁移保留关闭和分钟数；ReminderPreferencesTest |
| N3e | 考前 7 天复习（默认关） | 6795671277 | ✅ | 改为 N3g 已完成（6821401736）；默认关/7天/20:00不变；ReminderPreferencesTest + exam-study-light-360.jpg |
| N3f | 「考前提醒」合成一张卡：前一天（时间可调，默认 20:00）＋当天提前（默认 60 分钟，可选 30/60/90/120/180），两项可单独勾选 | 用户 2026-11-12 / Hark 回复 | ✅ | 6821401736；ReminderPreferencesTest：schema 2迁移/主开关保留子项/两项取消自动关；ReminderPlanTest：新时间与180分钟；102-custom-reminders.cjs交互；custom-reminders/exam-default-light-360.jpg |
| N3g | 「复习提醒」（默认关）：提前天数 1/3/5/7/14（默认 7），时间可调（默认 20:00） | 用户 2026-11-12 / Hark 回复 | ✅ | 6821401736；everyStudyDayChoiceAndClockProducesTheChosenAlarm 覆盖5种天数与3个时刻；102-custom-reminders.cjs：折叠保留选择；custom-reminders/exam-study-light-360.jpg |
| N2d | 明日预告时间可调（默认 21:00）；空教室摘要时间可调（已有 roomTime，核对界面有入口） | 用户 2026-11-12「让用户自己调整」 | ✅ | 6821401736；tomorrowPreviewUsesItsSelectedClockAndMasterOffStopsBothExamChildren + chosenSummaryTimesAreNotQuietDelayed；浏览器确认tomorrowTime和roomTime修改入口、说明联动；custom-reminders/timetable-tomorrow-light-360.jpg |
| N4b | 用户自己选时间的提醒按所选时间发，不做夜间推迟；时间选择范围 06:00–23:30 | Hark 回复 | ✅ | 6821401736；editableClocksAndDayMinuteChoicesAreValidatedWithoutChangingOtherPreferences：06:00–23:30；selectedClocksAreNotQuietDelayedAndExamLeadMayBeBeforeSix：05:00仍照发；RoomSummaryTest：自选时刻不推迟；仅电脑/JVM，未新增真机送达验证 |
| N4 | 精确闹钟；只排 14 天；重排；夜间推迟到 07:00；分渠道 | 6795671277 | 🟡 | device/prepare.json、move.json：exact可用/实际分支true、14天过滤、MOVE重排；后台读取超时，完整送达/关闭撤销等未核完 |
| N5 | 空教室每日摘要（常用 ≤8 间，3 行，教室号完整） | 6795744053 / 6798182218 | ✅ | 981cb56 |
| N5b | 0 间时查询区也能打开 | 6818513128 | ✅ | 981cb56 |

## 界面
| # | 需求 | 来源 | 状态 | 证据 |
|---|---|---|---|---|
| U1 | 底部面板背景不透明（不透出后面内容） | 用户截图 2026-11-12 | ✅ | ac5673f / 6819961747；reminders-toolbar/browser.json：选周底板8外观、课程型底板深浅，均实测不透明 surface |
| D2 | 课表工具栏留白改版（按初稿），只改 <900px，280/320/360/390 核对 | 用户 2026-11-12 / 6817446605 | ✅ | ac5673f；280/320/360/390 截图检查及交互；900/1280三页和同路径缩放对照0像素差；360深浅图 |
| U2 | 提醒面板：说明文字放进卡片标题下方并随设置变化；开关关闭时收起其下选项；顶部「开启」做成按钮样子 | Hark 复核 8ef6b1f | ✅ | 6821401736；102-custom-reminders.cjs：说明在卡内标题下、跟随选择；关闭收起；开启为44px主按钮；custom-reminders/4张360图及browser.json |
| D1 | DESIGN.md 与 preview.html（按 D2 之后的数值写） | 6795671277 | ✅ | ac5673f；原D2/U1数值保留；6821401736本轮同步自定义提醒卡/时间规则/schema 2；DESIGN.md + preview.html；design-preview.cjs：6宽×8外观通过 |
| D3 | 15分钟真机核对步骤：N1a/N2c/N4、新提醒送达、R1；测试时间仅测试包可用 | 6823487384 / 用户本轮 | ✅ | device-check.md：每项操作/预期/15分钟预算；6823533523开工；6874152348的NEW切页/中断恢复/并行留余量已补，待真机项状态不变 |
| D4 | 提醒测试夹具（真实排程/隔离存储）、电脑隔离哈希验证、无入口包检查脚本、两个未签名包与签名命令 | 6874152348 | ✅ | d4/verification.json、browser.json、test-package.json、clean-package.json；JS258/Python56+5/JVM测试包123（夹具7）及无入口包116；虚构原数据SHA不变，手机送达另验；device-check.md有签名命令 |

## 发布
| # | 需求 | 来源 | 状态 | 证据 |
|---|---|---|---|---|
| R1 | 用户本人用原密钥签名，覆盖安装验证 | 计划 | 🟡 | device/final-install.json：原证书两包覆盖成功、最终APK哈希匹配无入口包，夹具已清；恢复账号/缓存/外观已见；收藏和最终重启免登未核完 |
| R2 | 建 1.0.2 草稿 Release（不发布） | 计划 | ❌ | |
| R3 | 是否发布 1.0.1 草稿 440498227 | 用户 | ❓ | |

## 以后再说
| # | 需求 | 状态 |
|---|---|---|
| L1 | 单节课块显示课名和完整教室号 | ⏸ 等内测反馈 |
