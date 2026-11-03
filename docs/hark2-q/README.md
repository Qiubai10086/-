# Hark2 Q：玻璃质感（施工与验收记录）

依据 Issue #1 **6580365308** 与 **6595518072**；开工引用 **6595558161**。基线 `3d76fa9928ea90467db1095a95a953ce09f58197`，分支 `codex/hark2`。Q1/Q2/Q3 分开提交，T 等复核后再开。不合并、不发布，v14 不动。

## Q1

- `web/style.css`：玻璃底 `rgba(32,28,25,.58)`；阴影为 `inset 0 1px 0 rgba(255,255,255,.10), inset 0 -1px 0 rgba(0,0,0,.30), 0 8px 24px -8px rgba(0,0,0,.45)`；1px mask 镂空环用 `.22 → .06(40%) → .02` 竖向高光替代原 hairline。颜色/材质全部为主题变量，不加外发光。
- 手机 F/G 的无 backdrop 白名单和面板 `.92` 实色底保持；`.92` 仅转为变量，没有改数值。
- 为给高光环腾出 `::before`，下一节进度移至内部文案的 `::after`，考试筛选滑块改用 `::after`。原尺寸、进度和移动数值不变。
- 首个提交附带删除 `room-head-scroll`、`--room-pages`、`--room-max-scroll` 及其已无消费者的计算函数。**先只做清理**时，在 900×900 和 1280×900 三页均实测 0 像素差；Q1 材质按规范有意改变外观，不能把这项 0 差异当成 Q1 整体结果。
- 7 项相关单测通过；390×844 / 1280×900 三页浏览器切换无运行错误和整页横溢。Browser plugin not available，使用已安装 Playwright + Edge；未安装依赖。

| 页面 | 390 前 / 后 | 1280 前 / 后 |
|---|---|---|
| 课程表 | [前](q1/timetable-390-before.jpg) / [后](q1/timetable-390-after.jpg) | [前](q1/timetable-1280-before.jpg) / [后](q1/timetable-1280-after.jpg) |
| 空教室 | [前](q1/classrooms-390-before.jpg) / [后](q1/classrooms-390-after.jpg) | [前](q1/classrooms-1280-before.jpg) / [后](q1/classrooms-1280-after.jpg) |
| 考试 | [前](q1/exams-390-before.jpg) / [后](q1/exams-390-after.jpg) | [前](q1/exams-1280-before.jpg) / [后](q1/exams-1280-after.jpg) |

真机性能及 Q2/Q3 结果待本轮后续补充，不能把当前截图或电脑测试当成真机验收。
