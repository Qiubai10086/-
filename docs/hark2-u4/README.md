# U4：电脑检查完成，真机性能待测

2026-11-03，分支 `codex/hark2`。已完整阅读 Hark2 复核 **6598912433**，开工引用 **6599251775**，已快进拉取计划 `18221c38d3a4fe62622622bcd78c827dc108e448`。

源码提交：**f3e8ac72905254685dc379c4aba85f40024d3c22**。U2/U3 已由 Hark2 通过，U1 功能通过、性能未过。当前仅执行 U4；不扩大分布归因。**用户明确要求先做电脑检查，手机稍后再测。本轮没有操作手机，没有新的真机呈现率或 BeginFrame 数据，U4 尚未验收。** T 暂停，不合并、不发布、v14 不动。

## 逐项实现

| 项 | 文件与实现 | 电脑检查 |
|---|---|---|
| a | `web/timetable.mjs` 的 `updateProgress` 用现有常量 `easing`；正在动画时用 effect 的 eased progress 在保存的 from/to 之间插值，不在动画时用 `progressValue`。正常路径移除 fill 的 clientWidth、getBoundingClientRect、getComputedStyle 读取。 | 全开路径两种 fill 读取计数均0；关闭 a 时各1。暂停到160ms后重定向，插值期望0.5977404705、实际0.59774。 |
| b | 在学期 key 初次变化时，测全部教学周标题/日期最宽内容一次，设置固定宽度；`#week-picker.tt-week-isolated` 使用 `contain:layout paint`。auto margin 保留文字中心及邻按钮位置。旧文字绝对定位叠原位置、结束移除，标题/日期 `will-change:opacity`。 | 本机字体测宽84px；360/375/390/1280四档、全部20周宽度不变且文字无溢出；新旧标题/日期 top 与中心误差均0。 |
| c | 创建吸附动画后安排下一个 rAF 通知目标；取消/清空/新意图会撤掉过期回调。导航直接读 pager 当前目标，跨900px中断恢复已提交周，避免标题/网格分离。 | 正常/中断/取消/减少动态效果通过；两条320ms动画的采样时间轴差0ms。此为电脑浏览器证据，不是vivo验收。 |

既有320ms/120ms、曲线、字号、颜色、行高、圆角等视觉数值未调整。学校接口、后端、正式部署均未改。原 pager 自身用于既有中断处理的样式/几何读取不在本轮删除范围；不能把 a 的检查泛称为整个 pager 不读布局。

## 预览测试开关

仅 `tools/frontend_preview.py` 的虚构前端启动器会设置诊断 flag，正式网站不解析这些查询参数。

| 参数 | 全开版本上关闭的项目 |
|---|---|
| 无参数 | a、b、c 全开 |
| `?perf=u4a` | 恢复旧 progress 几何读取和 computed easing |
| `?perf=u4b` | 取消定宽/contain/will-change及新旧文字定位修正，保留旧布局 |
| `?perf=u4c` | 恢复创建轨道动画前的同步目标通知 |

`tools/measure-preview-performance.cjs` 为这些开关新增显式 `--switch-ref`，U4开关漏传该参数会直接报错，不能静默测旧版。手机录制前，须把本轮源码短ref加入预览服务的 `--compare-refs`，使用 `/perf/f3e8ac7/app?perf=u4a` 等真实快照路线。

预览保留原有虚构时间和参数：默认周一10:22:30、第8周；`lesson=next/current/done/weekend`、`exams=normal/today/tomorrow/pending/empty`。不新增模拟时钟。

## 电脑证据与限制

Browser plugin not available，使用已安装 Playwright/Edge；没有安装依赖。首屏有完整内容，无横溢、无页面脚本错误，标签/翻周/三种开关/中断续接/减少动态效果实操通过。独立源码复核通过，不等于性能通过。

- [浏览器操作及截图差数据](computer/report.json)
- [四档、20周、旧文字定位检查](computer/layout.json)
- 单测：`node --test tests/timetable-pager.test.mjs tests/timetable.test.mjs`，**42通过**。新增覆盖延后通知、过期回调、通知前取消、跨900px中断。没有扩跑无关测试。

### 静态截图并非三页零差异

比较基线8622821与本轮，截图时冻结预览中数字动画的计时输入并等待切页完成。**空教室和考试两档均0像素差。课程表不是0差异**，不能用“视觉参数未改”代替像素结果：

| 页面 | 390×844差异像素 | 1280×900差异像素 |
|---|---:|---:|
| 课程表 | 447，区域x109–172/y172–203，最大通道差1 | 1369，区域x173–350/y165–247，最大通道差106 |
| 空教室 | 0 | 0 |
| 考试 | 0 | 0 |

差异在周控件及刷新附近；几何取样中，除获准的picker定宽外，文字中心、上下位置、邻按钮、进度和摘要位置不动。**未把1280的差异笼统称为全部只有1级颜色差，也未自行去掉规定的will-change/contain来凑0。请Hark2复核截图。**

| 页面 | 390前/后 | 1280前/后 |
|---|---|---|
| 课程表 | [前](computer/timetable-390-before.png) / [后](computer/timetable-390-after.png) | [前](computer/timetable-1280-before.png) / [后](computer/timetable-1280-after.png) |
| 空教室 | [前](computer/classrooms-390-before.png) / [后](computer/classrooms-390-after.png) | [前](computer/classrooms-1280-before.png) / [后](computer/classrooms-1280-after.png) |
| 考试 | [前](computer/exams-390-before.png) / [后](computer/exams-390-after.png) | [前](computer/exams-1280-before.png) / [后](computer/exams-1280-after.png) |

## 真机测试已准备，尚未执行

等用户明确说可以用手机，再连接同台vivo的Chrome测试页，先验证U1误差≤1帧，再录以下配对。每次使用固定脚本、原计帧方法和原时长；每轮先除该轮control呈现率求R，再分别取三次R中位数，保留raw/极差/最差连续丢帧/p95。

1. 全开：control + eca1ec6 + f3e8ac7，五段各3次（翻周、详情、教室横滑、考试开合、标签拖动）。
2. 消融：control + u4a/u4b/u4c，仅翻周各3次，显式 `--switch-ref f3e8ac7`。不重复无关段，不扩大归因。
3. 每批/每段报 BeginFrame 中位数；仅约8.3ms同刷新节奏的数据可比较。若是16.6ms，报不可比，不拿旧Q/P数据拼分母。
4. 五段ΔR均须≥−3pp。全开仍未过线就报数，等Hark2决定；不自行改参数、扩大分析或进入T。

| 测试 | BeginFrame | raw / R | 状态 |
|---|---|---|---|
| U4全开五段×3 | 未测 | 未测 | 等手机 |
| 关闭a翻周×3 | 未测 | 未测 | 等手机 |
| 关闭b翻周×3 | 未测 | 未测 | 等手机 |
| 关闭c翻周×3 | 未测 | 未测 | 等手机 |
| vivo同步误差≤1帧 | 未测 | 未测 | 等手机 |

本地准备脚本为 `.local/tmp/u4-measure.cjs`、`.local/tmp/u4-phone-sync.cjs`，均未运行。只录测试页，不导出浏览器私人数据，原始trace继续只存`.local/artifacts/`。本轮没有设置ADB转发或占用手机屏幕。
