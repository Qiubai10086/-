# Hark2 U1–U3：代码与电脑检查已完成，真机待补

2026-11-03，`codex/hark2`。依据 Issue #1 **6596944323**，开工引用 **6597033353**；U3 清单 **6597082600**，选中态决定 **6597090540**，补充引用 **6597124250**。已同步计划 `c1ba119`。基线 `eca1ec6a887af196d826efd2b12f1e55a863a20d`。

**尚不能申请 U 验收通过。** 用户明确要求“先做电脑检查，手机稍后再测”，本轮没有操作手机；vivo 视频、逐帧同步、按钮真机前后特写、五段各三次性能都未测。没有复用 Q 轮数据冒充 U。T 暂停，不合并、不发布，v14 不动。

## 源码提交

| 范围 | 提交 | 内容 |
|---|---|---|
| U1 | `fd5143bdcbee19e780fcddc969310c46094592cc` | 判定目标周时立即更新进度/标题；邻周吸附与进度统一 320ms；标题日期只做 120ms 透明度交叉 |
| U2 | `452de73fd9a1c046c50aa7b84077ce3aac863e29` | 删除考试 FLIP 克隆、分支、样式及预览观测，复用课程详情底板和来源选中描边 |
| U3 | `eb479ac500ecb48fe95c0fcdece2839b70bfbe32` | 小玻璃按钮三变量加厚；实心选中/主按钮只补实体阴影 |
| U3 修正 | `e030499a13774c06846176f0bc8aaed8ec8474f2` | 首七天内保留日期按钮节点，使 120ms 背景/文字过渡实际生效；远期临时胶囊规则不变 |
| U1 修正 | `9145a837d0e6e460b3c4cf6459f10d9c6ff3d27d` | 动画中继续翻周/打开选周时，按已显示的目标周处理导航；不提前改课程数据 |

前三项独立提交；后两项是电脑复核发现的同范围修正，保留提交记录，未改写历史。最终实测源码为 `9145a83`。

## U1 电脑证据

`web/timetable.mjs` 的 pager 在松手判定目标后、创建轨道吸附的同一同步任务中调用 `onTarget`，直接用目标周更新 `updateProgress`、标题和日期。正常邻周吸附两者均为 320ms、`--ez`；进度只动 scaleX。既有跨多周跳转的 140ms 内容淡入保留，没有冒充邻周吸附。

旧标题副本仅做 120ms opacity 交叉，`aria-hidden`，没有竖向变换；日期不折行，进度条上方至少 6px。尚未成立的翻周取消不会通知目标；已接受但被打断的意图回到实际提交周时也保持控件一致。

Edge、390×844：[逐 rAF 原始记录](u1-browser.json)：

- 进度条与手机轨道的 `startTime` **完全相同**，两者 duration 均为 **320ms**。
- 所有样本日期与进度条间距最小 **11.21875px**；日期 top 未移动。
- 小幅拖动取消，没有新增进度条动画。
- [导航窗口检查](navigation-computer.json)：显示第9周时打开选周，选中9；从9连点两次下一周，最终11。

以上是电脑浏览器的动画/rAF 证据，**不是 vivo 逐呈现帧验收**。

## U2 电脑证据

`web/timetable.mjs` 不再创建考试表面克隆，不留 FLIP 开关；`web/style.css` 和 `tools/preview-motion.mjs` 的相关实现也已删除。大卡/列表行直接走课程详情 `begin('course',...)`：手机 32% 起点、320ms translateY 和同步遮罩，后续 50%/90% 与拖动/速度关闭沿用课程规则。电脑继续复用课程的右侧浮层。

被点的来源按钮追加无交互的暖色 1px 描边（复用现有列表边框色），opacity 120ms 进入、200ms 退出；只为描边追加元素，不复制卡片。关闭恢复焦点；更换详情和中断时清理选中状态。

Edge 390/1280：大卡和列表行均能打开/关闭，手机尺寸能切到 32/50/90%，无克隆残留，选中描边关闭后清理，未发现页面运行错误。**真机开合与拖动视频尚未录**。

## U3 按钮清单与样式

实现前清单已发 **6597082600**。手机特写按下表逐项补齐；同一选择器的重复实例也要能在图中对应，选周格需包含全部周、选中周和本周徽标。

| 按钮 | 位置/选择器 | vivo 前后图 |
|---|---|---|
| 本周 | `button.x-now` / `#week-current` | 待补 |
| 上一周、下一周、刷新课程表 | `.x-ico` 三个按钮 | 待补 |
| 教室上一页、下一页 | `.x-ico`（电脑版控件，交电脑图） | 电脑图见下 |
| 课程/考试/教室/全部教室/日期详情关闭× | `.tt-course-close span`，32px 视觉、44px 命中区保留 | 待补 |
| 选周关闭× | `.tt-sheet-close` | 待补 |
| 选周格 | `.tt-week-chip`，全部周/本周/选中态 | 待补 |
| 全部 N 间 | `.mobile-all-rooms.x-chip` | 待补 |
| 日期七天、日历及远期临时胶囊 | `.mobile-room-dates .x-chip` | 待补 |
| 收藏教室 | `[data-room-favorite].x-chip` | 待补 |
| 回到现在 | `.room-return-now` | 待补 |
| 空教室连续空闲筛选 | `#classroom-tools .segments button`，位于全部教室面板 | 待补 |
| 考试刷新 | `#exams-refresh` | 待补 |
| 电脑版考试筛选 | `#exams-tools .segments button`（≥900px） | 电脑图见下 |
| 原有主按钮 | `button.primary` / `button.x-primary`，只补实体阴影 | 待补代表图 |

不包含正文链接/账号文字操作、静态“现在第N周”徽标、顶层标签、手机考试整合分段滑块、拖动把手及课程/考试大卡。没有把这些重画成小胶囊。

- 未选中玻璃：`--glass-btn-shadow` 与批准值逐字一致，底 `--glass-bg`、环 `--glass-edge`。环用 `::after`，保留 `.x-chip`/`.x-now` 既有 `::before` 命中扩展。
- 原来浅色实心的选中周/日期：底色/字色不变、无高光环，使用 `--solid-btn-shadow`。原有玻璃筛选选中的文字/描边仍保留，没有另造选中色。
- 主按钮使用同一实体阴影。仅增加 background-color/color 的 120ms `--ez`；既有按压 transform 160ms/.96 保留，不添加选中缩放或位移。
- 不新增 backdrop。详情关闭×保持32px视觉与44px触控目标；手机模糊白名单不变。
- 日期七天内不重建按钮，直接更新原有 aria，过渡因此能执行；远期临时日期插入/删除仍按原规则。[电脑节点/过渡检查](date-transition-computer.json)。

### 选中态对比度（电脑实测，真机未测）

从 Edge 截图按钮内部无文字区取背景像素，按 computed 文字色（含 alpha）合成后计算 WCAG 比值，不取抗锯齿文字边缘像素。[取样数据](contrast-computer.json)。

| 状态 | 实测最小对比度 |
|---|---:|
| 选中周数字 | 13.6561:1 |
| 选中周次级日期 | **6.0306:1** |
| 选中日期胶囊 | 16.6902:1 |
| 实心主按钮 | 16.6902:1 |

这些样本均≥4.5:1；没有把电脑取样称为 vivo 实测。

## 电脑前后对照

前为 `eca1ec6`；后为 U 的静态外观。后续两个节点/导航修正不改变这些默认第8周静态画面。390 为电脑模拟手机尺寸，**不是 vivo 截图**。

| 页面 | 390×844 前/后 | 1280×900 前/后 |
|---|---|---|
| 课程表 | [前](computer/timetable-390-before.jpg) / [后](computer/timetable-390-after.jpg) | [前](computer/timetable-1280-before.jpg) / [后](computer/timetable-1280-after.jpg) |
| 空教室 | [前](computer/classrooms-390-before.jpg) / [后](computer/classrooms-390-after.jpg) | [前](computer/classrooms-1280-before.jpg) / [后](computer/classrooms-1280-after.jpg) |
| 考试 | [前](computer/exams-390-before.jpg) / [后](computer/exams-390-after.jpg) | [前](computer/exams-1280-before.jpg) / [后](computer/exams-1280-after.jpg) |

三页均无整页横溢、切页可用。使用已安装 Playwright/Edge（Browser plugin not available），没有安装依赖或接学校。

## 测试与剩余工作

相关单测均通过，命令有重叠，不将数字累加：

- `node --test tests/timetable-pager.test.mjs tests/timetable.test.mjs`：39。
- `node --test tests/timetable-pager.test.mjs tests/timetable-panels.test.mjs tests/mobile-panels.test.mjs tests/app-session.test.mjs tests/exams-data.test.mjs`：53。
- `node --test tests/classrooms-view.test.mjs tests/classrooms-data.test.mjs`：16。

用户允许使用手机后，依次补：

1. 用同台 vivo、同 Chrome149 与既有刷新率设置，录 U1 翻周及 rAF/呈现证据；真机误差≤1帧、日期完整可见才算通过。
2. 录 U2 大卡/列表行打开、关闭、50%/90%、下拉关闭，核对来源描边入120/出200。
3. 按清单拍 vivo 每个按钮的前后特写（基线 `eca1ec6` vs 当前 U），复核实际触控和选中对比度。
4. 五段每段录3次，**每轮都有 control+基线+U**，各轮 R 用该轮 control 为分母，分别取3次中位数比较，R下降≤3pp。报告全部 raw/R、最差/p95连续丢帧，以及三次中位数和极差，不挑最好一轮，不跨轮混分母。原始 trace 仍仅放 `.local/artifacts/`。

当前没有 U 性能数值或真机通过结论；等待手机，不启动 T、不发布。临时预览只含虚构样例，默认已连接第8周，保留到用户通知复核完。
