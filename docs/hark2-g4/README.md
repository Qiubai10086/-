# Hark2 G4 回执证据

2026-11-02；代码提交 `1e1926a0454764234db5d8d384025c2c9d25abc3`（主体拆层 `2c6d3e272b307978b2cf5b655d0619560191f040`；末次仅提高课程表 viewport 层级，连同左侧节次轴一起被玻璃遮挡）。原规范 [6576539318](https://github.com/Qiubai10086/-/issues/1#issuecomment-6576539318)，拆层许可 [6577365914](https://github.com/Qiubai10086/-/issues/1#issuecomment-6577365914)，继续开工引用 [6577507701](https://github.com/Qiubai10086/-/issues/1#issuecomment-6577507701)。仅 `codex/hark2`、<900px；不合并、不发布、v14 不动。全部截图和操作只使用虚构数据。

- G4a：`web/timetable.mjs` 拆出星期文字轨道，静止玻璃在课程轨道之上；共同父级一次动画驱动继承的 `--tt-x`，两轨共用同一进度和 360ms 原曲线，移动轨道 backdrop 数量为 0；保留相邻周 idle 更新、点击和拖动规则。星期原节点移入文字轨道，邻周保持 inert，课程原 aria-label 保留并用 aria-describedby 关联对应星期。
- G4b：`web/style.css` / `web/exams.mjs` / `web/index.html` 将吸顶与模糊放在考试筛选外壳同一层；IntersectionObserver 只在边界改变吸顶状态，不逐帧读布局。不改玻璃、颜色、尺寸或动画数值。
- 59 项相关单测通过；375/390/430 模拟触控翻周、纵滚、面板拖动和切页记忆通过。Browser plugin not available，电脑验证使用已安装 Playwright/Edge。1280×900 三页与前一基准 7e347fb 均为 0 个变化像素。375/390/430 首屏可见 backdrop 元素均为课程表3 / 空教室2 / 考试2，考试吸顶后为3，未超过4。

## 两处吸顶检查

同台 vivo V2359A、Android 16、DPR 3.5。Chrome 149：360×708，最终 1e1926a；Via 7.3.4 / WebView 153：360×650，主体拆层 2c6d3e2（不含最后一行节次轴层级补充）。

| 检查 | Chrome / Via 实测 | 图 |
|---|---|---|
| 课程表滚动 500px | 表头 top≈44px / bottom≈88px，5 列 elementFromPoint 均在对应表头内；玻璃 z=3、课程轨道 z=1；视觉未见课程文字压到星期文字上 | [Chrome 真机](timetable-scroll500-vivo.png) |
| 考试滚动 700px | 筛选 top≈44px，elementFromPoint 在筛选内；外壳 blur(30px) saturate(1.6)，下方内容被模糊盖住 | [Chrome 真机](exams-sticky-vivo.png) |

390×844 电脑模拟另取两张指定中途图：

| 状态 | 星期左边缘与对应课程列左边缘最大误差 | 图 |
|---|---:|---|
| 左拖 40% | 0.012501px | [拖动中](timetable-drag40-390x844.png) |
| 360ms 吸附暂停在 180ms | 0.012501px | [吸附中](timetable-settle180-390x844.png) |

误差含 CSS 网格亚像素取整，两轨 transform 共用同一个父级动画，满足 ≤0.5px。上述两张为模拟视口；没有冒充真机动画截图。真机滚动图为原始页面截图，1260px 像素宽。

## 补 G 轮真机 Performance：未达标

测量提交为主体拆层 `2c6d3e272b307978b2cf5b655d0619560191f040`，同台 vivo 的前台 Chrome 149。末次一行 viewport 层级修正后，只重拍两张真机滚动图，四段性能未重录，不能当作最终提交的性能验收。Playwright 的 Chrome 初始化超时，改为直接连接已打开的项目 CDP target；没有重启浏览器、关闭应用或读取其他页面。四段均为可信触摸输入；Trace 包含 devtools.timeline / frame / cc / benchmark / viz / UserTiming。只对目标 renderer 主线程统计 RunTask；下面掉帧事件也均属于该 renderer。

| 录制（操作次数） | DroppedFrame 事件数 | 手势中最长主线程任务 ms | 手势结束后最长主线程任务上界 ms | 结论 |
|---|---:|---:|---:|---|
| 翻周（来回各一次） | 99 | 16.633 | 26.451 | 未达标 |
| 面板（上拖两档、关闭） | 77 | 11.617 | 36.754 | 未达标 |
| 教室横滑（来回各一次） | 263 | 9.074 | 6.115 | 未达标 |
| 考试卡（打开、关闭） | 75 | 9.012 | 32.639 | 未达标 |

目标是每段掉帧≤2、手势中任务≤16ms、结束后 commit≤24ms。触摸开始/结束用 UserTiming 标界；“结束后上界”统计直到下次触摸/录制结束的全部任务，包含吸附、提交、开合，并非独立测出的 render commit 耗时。commit 未单独分离，不能据这些上界声称 commit 已达标。Trace 的 DroppedFrame 计数也未折算成肉眼停顿次数。不与旧轮不同采样条件做改善百分比比较，不改时长/曲线凑数；本轮没有通过流畅度验收，待 Hark2 决定下一步。

Via F3/F7 已在同台手机 7e347fb 测过，其相关实现本轮未改：F3 使用 CSS scroll timeline，scrollLeft=326.285706px / 表头 x=-326.333px，误差约0.0473px、无 JS transform 回退；F7 在 pointerup 同步 vibrate(8) 返回 true，userActivation=true。本轮另在 Via 完成修后两处吸顶检查。调试结束后已把 Via“允许调试网页”恢复关闭，移除本次 ADB 转发，保留用户浏览器页面。
