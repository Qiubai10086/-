# 电脑端三处小修：前后对照

2026-10-27。基准ac87c764f11369d0cde0e2f1cfc046a506ec3a31。已先pull --rebase、完整读Hark评论6433523153，修改前引用6433557786。第三处实测提问6433595766，用户转Hark确认继续复用现有材质，只改考试/课程详情右边距16px；上下原已各24px，不贴边，保留。

## 逐条回执

1. **P5已改**：web/timetable.mjs提供先转义再包nowrap的文本输出，课程表更新行将完整时间戳和“更新”各自包裹，学期其他安排把“地点待定”等词组整体包裹。web/app.mjs、web/exams.mjs同步处理左栏更新时间；web/style.css只在电脑左栏启用nowrap与pretty。已逐页查看三页左栏；10/26 11:22、更新、地点待定以及其他两页完整时间戳均一个rect，截图没有“更/新”“待/定”孤字。手机版保持原textContent路径和默认timetableParts输出。
2. **P11已改**：web/style.css将把手设为Hark允许的18×18px；web/classrooms.mjs按真实节次标签右边界设置left，把手贴在网格左缘。原44px把手与第3节文字相交730.8005平方像素，修改后与所有12节编号/时段相交均为0；拖到15:00、松手15:05后仍为0，拖动/吸附/回到现在逻辑不改。其它列头、排序和空闲块不改。
3. **详情位置已改**：web/style.css仅≥900px将考试与课程详情right改16px，房间详情不跟着改。继续共用现有360px宽、22px圆角、rgba(28,24,22,.55)、blur30px/saturate160%、inset0 1px白.08与0 10px 30px黑.35投影；没有新增材质数值。上下各24px保留。主区heading/下一场/月列表完整rect打开前后精确相等，保持覆盖、不重排。CSS right读数16px；原scrollbar-gutter:stable仍在，截图最外侧量到31.2000px包含约15.2px预留，没有为这次小修改滚动条布局。

## 前后截图（均实际1280×900，纯虚构数据）

| 问题 | 修改前 | 修改后 |
|---|---|---|
| 左栏换行 | [before](three-fixes-sidebar-before-1280x900.jpg) | [after](three-fixes-sidebar-after-1280x900.jpg) |
| 把手遮挡 | [before](three-fixes-handle-before-1280x900.jpg) | [after](three-fixes-handle-after-1280x900.jpg) |
| 考试详情位置 | [before](three-fixes-panel-before-1280x900.jpg) | [after](three-fixes-panel-after-1280x900.jpg) |

原始DOM/样式/相交/背景位置读数：three-fixes-measurements.json。前图使用已提交的ac87c76纯前端快照，后图使用本轮源码，账号/密码/学校接口/会话均未接入。

## 验证范围

- 84/84 JS通过，新增转义和nowrap原子测试，确认手机默认安排HTML不加入新标记。后端/接口未改，复用上一轮仍有效的33项网站测试。
- CUA内建IAB/Playwright及原生指针，1280×900；页面为教室易视且非空，无框架错误遮罩，控制台无相关error/warn。独立Browser插件未提供，没有另装浏览器依赖。
- 课程表→空教室/拖动→课程详情→考试详情逐一操作；详情宽度360、右16、上/下24；课表与考试材质computed值一致。
- 截图六张已逐个检查实际尺寸；普通左栏逐页目视并检查nowrap节点的单rect，不声称已覆盖任意学校超长错误文案或所有个人数据。
- 新尺寸/位置/nowrap仅电脑，手机未操作/未改动；P1–P12已通过的其他视觉数值、翻周和动效时长未改。

仅commit/push redesign，等待Hark复核。不合并main、不发布、线上v14不动；不会自行开始统一手机适配。
