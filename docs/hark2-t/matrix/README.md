# T：A 定稿后的完整截图矩阵

2026-11-04，`codex/hark2`，源码 `453135dbf1345014d047a655f1d4804bac079349`。规范为 Issue #1 Hark2 评论 **6606022132**，开工引用 **6624102778**，已 fast-forward 至计划 `7c6a5e2372c7fbe9425a9fb0f4fcf4ce4c287b71`。

A 三值原样写入正式 `web/style.css` light 根变量：`rgba(230,156,118,.42)` / `rgba(220,188,146,.32)` / `rgba(226,200,168,.24)`。预览保留 `glow=a`；B 按钮、分支和候选专用 CSS 已删除，旧候选截图仅作为历史评审证据保留。两项仅浅色对比度修正原样保留，沿用已接受的108项样本（最低4.7235）；本轮不将其扩大称为穷举。

## 24张实际截图

安装的 Edge + Playwright；Browser plugin not available。纯前端虚构数据，固定第8周、2026-10-26 10:22:30。每个组合为独立浏览器上下文，等待页面切换与数字动画结束后截图。390档为390×844，1280档为1280×900，DPR1；这些是电脑模拟视口，**不是手机截图**。

| 外观 | 玻璃 | 宽度 | 课程表 | 空教室 | 考试 |
|---|---|---:|---|---|---|
| dark | clear | 390 | [课程表](dark-clear-timetable-390x844.png) | [空教室](dark-clear-classrooms-390x844.png) | [考试](dark-clear-exams-390x844.png) |
| dark | frosted | 390 | [课程表](dark-frosted-timetable-390x844.png) | [空教室](dark-frosted-classrooms-390x844.png) | [考试](dark-frosted-exams-390x844.png) |
| light | clear | 390 | [课程表](light-clear-timetable-390x844.png) | [空教室](light-clear-classrooms-390x844.png) | [考试](light-clear-exams-390x844.png) |
| light | frosted | 390 | [课程表](light-frosted-timetable-390x844.png) | [空教室](light-frosted-classrooms-390x844.png) | [考试](light-frosted-exams-390x844.png) |
| dark | clear | 1280 | [课程表](dark-clear-timetable-1280x900.png) | [空教室](dark-clear-classrooms-1280x900.png) | [考试](dark-clear-exams-1280x900.png) |
| dark | frosted | 1280 | [课程表](dark-frosted-timetable-1280x900.png) | [空教室](dark-frosted-classrooms-1280x900.png) | [考试](dark-frosted-exams-1280x900.png) |
| light | clear | 1280 | [课程表](light-clear-timetable-1280x900.png) | [空教室](light-clear-classrooms-1280x900.png) | [考试](light-clear-exams-1280x900.png) |
| light | frosted | 1280 | [课程表](light-frosted-timetable-1280x900.png) | [空教室](light-frosted-classrooms-1280x900.png) | [考试](light-frosted-exams-1280x900.png) |

## 电脑检查

| 项 | 结果 |
|---|---|
| 页面身份与内容 | 三页标题/实际选中标签/非空内容通过，无错误覆盖层 |
| 控件交互 | 三个标签逐个切换；控制页手机宽度和A按钮可用，B不存在 |
| 控制台 | 24个组合无pageerror或console error |
| 横向溢出 | 24个组合均无整页横向溢出 |
| A来自正式变量 | 禁用预览偏好脚本、仅保存light偏好后，实际三值仍为A；无候选CSS覆盖 |
| 默认自动＋系统深色 | 对比d564365：900/1280两宽×三页，六项均0像素差 |
| 相关测试 | theme及app-session共21项通过；未扩跑无关测试 |

详细截图名单、断言与像素计数见 [measurements.json](measurements.json)。主题预绘制/低动态/强制磨砂/280ms动效行为及原108对比度证据沿用[上轮记录](../README.md)，相关源码未变。

## 真机待测，T整轮未验收

用户明确回复“先做电脑检查，手机稍后再测”。本轮未连接/操作手机，也未测性能或声称过线。下次用户腾出手机后：

1. 同一vivo：深色通透、浅色通透A，各五段（翻周、详情面板、教室横滑、考试开合、标签滑块拖动），每段3次取中位数。基线d564365，使用R（本段raw呈现率÷同轮control纯动画呈现率），保留raw、极差、最差和p95连续丢帧；R下降≤3个百分点。
2. 每批报BeginFrame中位数，只比较约8.3ms批次。
3. 另录主题切换View Transition，报告最长连续丢帧。
4. 磨砂档抽测翻周和面板，各3次。深色和浅色均保留该抽测，避免漏掉颜色材质组合。
5. 不过线只报数据，等待Hark2决定，不自行扩大优化范围。

不合并main、不发布，v14不动。
