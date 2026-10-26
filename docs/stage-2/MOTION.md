# 第二阶段动效核对表

本表用于逐项对照 `docs/design/implementation.md` 第 6 节。截图只证明稳定状态，不能替代运动过程验证。代码位置为本轮提交内的源文件链接；统一主缓动 `--ez` / `EASE` / `easing` 均为 `cubic-bezier(.32,.72,0,1)`。刷新沿用匀速 linear 转圈，不强制完成整圈。

| 动效 | CSS / JS 位置 | 时长 | 缓动 | 行为与边界 |
|---|---|---|---|---|
| 按钮/课程块按压 | [style.css:174](../../web/style.css#L174) | 160ms | var(--ez) | 按下 scale(.96)，松开恢复；无逐项延迟 |
| 标签胶囊滑动及文字 | [style.css:173](../../web/style.css#L173) | 320ms | var(--ez) | 由 aria-selected 决定位置，键盘切换同样生效 |
| 标签内容进入/退出 | [app.mjs:20](../../web/app.mjs#L20) | 320ms | cubic-bezier(.32,.72,0,1) | 方向相反的 ±48px 加 opacity；旧内容 inert；新数据不等待动画 |
| 翻周跟手 | [timetable.mjs:280](../../web/timetable.mjs#L280) | 实时定位 | 无自动缓动 | 暂停的 1ms WAAPI 仅存放关键帧，不自动播放；横向锁定后 1:1，边界 ×0.35 |
| 相邻翻周/未达阈值回弹 | [timetable.mjs:296](../../web/timetable.mjs#L296) | 360ms | cubic-bezier(.32,.72,0,1) | 超过 25% 或最近速度 >0.4px/ms 才翻；完成后提交周次 |
| 跨多周跳转 | [timetable.mjs:306](../../web/timetable.mjs#L306) | 140ms | cubic-bezier(.32,.72,0,1) | 直接定位目标周，再一次 opacity 淡入，不连续翻多页 |
| 教学周进度 | [timetable.mjs:136](../../web/timetable.mjs#L136) | 360ms | cubic-bezier(.32,.72,0,1) | scaleX 从当前可见比例到目标比例；语义进度同步更新 |
| 选周面板进入与遮罩 | [timetable.mjs:440](../../web/timetable.mjs#L440) | 360ms | EASE = cubic-bezier(.32,.72,0,1) | translateY + opacity；选周遮罩 rgba(0,0,0,.45) |
| 选周面板退出与遮罩 | [timetable.mjs:453](../../web/timetable.mjs#L453) | 360ms | 同 EASE | 关闭完成再发出选周意图；重置可立即取消，旧意图不得提交 |
| 课程详情进入/退出 | [timetable.mjs:440](../../web/timetable.mjs#L440)；[timetable.mjs:453](../../web/timetable.mjs#L453) | 320ms | 同 EASE | 上滑/淡入，反向退出；详情遮罩 rgba(0,0,0,.25)，无模糊 |
| 详情 32%/50% 档位切换 | [timetable.mjs:494](../../web/timetable.mjs#L494) | 320ms | 同 EASE | height/translateY 到 32dvh 或 50dvh，不超过 50dvh |
| 详情把手跟手及上界阻尼 | [timetable.mjs:517](../../web/timetable.mjs#L517)；[timetable.mjs:539](../../web/timetable.mjs#L539) | 实时定位；松手 320ms | 跟手无缓动；松手同 EASE | 暂停 1ms WAAPI 直接定位；超过 50% 的位移 ×0.35，回落时不先跳回原位 |
| 刷新/连接指示 | [style.css:156](../../web/style.css#L156)；[timetable.mjs:154](../../web/timetable.mjs#L154) | 700ms/圈，仅请求中 | linear 匀速旋转 | aria-busy=false 时立即停止，不强制转满圈；登录连接沿用相同转圈 |
| 长列表/独立安排卡整体出现 | [style.css:179](../../web/style.css#L179)；[timetable.mjs:174](../../web/timetable.mjs#L174) | 140ms | var(--ez) / 同 EASE | 整块 opacity 淡入，不逐条错峰，不延迟数据显示 |
| 背景光晕 | [style.css:16](../../web/style.css#L16) | 无 | 无 | 固定静止，无 animation/漂移；玻璃保持 blur(30px) |
| 减少动态效果 | [style.css:182](../../web/style.css#L182)；[app.mjs:15](../../web/app.mjs#L15)；[timetable.mjs:133](../../web/timetable.mjs#L133)；[timetable.mjs:361](../../web/timetable.mjs#L361)；[timetable.mjs:553](../../web/timetable.mjs#L553) | 自动动效 0ms | 不播放缓动 | CSS 去过渡/循环动画/按压缩放；JS 翻周直接提交、面板立即到位；动态切换结束自有动效 |

## 验证依据

- 浏览器实际指针横拖、详情上拉/下拉/关闭、跨周选取、首末边界、快速切标签和正文键盘滚动均已验证，详见 README。
- 延迟与失败的脱敏接口用于确认刷新转圈返回即停、旧结果和错误常驻；不操作真实账号或学校会话。
- 43 项 JavaScript 测试含手势方向、速度/停顿、取消、连点、跨账号晚到、清除旧轨道，以及运行中启用减少动态效果的状态清理。
- 自动动画使用 CSS transition/animation 或 Web Animations API，不生成 CSP 禁止的内联 style 属性；不新增后端资源路径或外部依赖。
- 手机实机流畅度未测；第三阶段的电脑专门布局未开始。
