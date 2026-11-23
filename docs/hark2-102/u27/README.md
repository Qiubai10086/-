# U27 电脑预览

依据 [Issue #1 评论 7095672165](https://github.com/Qiubai10086/-/issues/1#issuecomment-7095672165)。界面基于 U26 源码 `33a9d0725d4e5f428d3a6eee1386345ca36e48c1`，保留后续真机证据提交。

[U27 补充 1 预览](http://127.0.0.1:3069/u27)可切暖色、黑白、浅色、深色和 360px / 1280px。[补充 1 截图与分帧](supplement-1/)记录本轮调整。本目录下的旧截图对应 [U27 气泡版](http://127.0.0.1:3069/u27?original=1)。需要重开时用 `python -B tools/frontend_preview.py --port 3069`。[U26 对照](http://127.0.0.1:3067/u25)使用原地址。预览使用虚构数据。

## 试用路径

- 空教室点时段色块或列头看气泡，再点来源或点空白收起。气泡里可切收藏。点「13 间」打开按楼层分组的列表，点行定位并闪一下列头。
- 课程表点课块后，从气泡点「详情」。360px 默认半屏，可拖顶部把手展开或向下关闭。1280px 的详情在右侧，宽 360px。点考试「下一场」和月列表考试行也打开同款面板。
- 选楼、选周和选日期从按钮旁弹出。考试周格子继续使用 U26 的展现和位置，黑白预览提高周卡外边界对比度。头像侧栏继续从左滑出。

## 360px 暖色 / 黑白

|场景|暖色|黑白|
|---|---|---|
|空教室时段块气泡|[截图](warm-room-bubble.png)|[截图](mono-room-bubble.png)|
|课块气泡|[截图](warm-course-bubble.png)|[截图](mono-course-bubble.png)|
|课程详情|[截图](warm-course-sheet.png)|[截图](mono-course-sheet.png)|
|考试详情|[截图](warm-exam-sheet.png)|[截图](mono-exam-sheet.png)|
|全部教室|[截图](warm-room-list.png)|[截图](mono-room-list.png)|
|选楼菜单|[截图](warm-building-menu.png)|[截图](mono-building-menu.png)|

|分帧图|上排打开，从左到右|下排关闭，从左到右|
|---|---|---|
|[暖色气泡](warm-room-bubble-frames.png) · [黑白气泡](mono-room-bubble-frames.png)|0 / 100 / 200ms|0 / 75 / 150ms|
|[暖色课程卡](warm-course-sheet-frames.png) · [黑白课程卡](mono-course-sheet-frames.png)|0 / 100 / 300ms|0 / 110 / 220ms|

[1280px 课程右侧面板](desktop-course-sheet.png)。

## 黑白可见性

- 「全部教室」的十二节小格条已改为分楼层的 44px 行，保留当前连续空闲提示和收藏星。组头吸顶。
- 空教室空闲和不足筛选长度的空闲块用实色，非空闲区用另一档底色。保留块内节次文字。
- 气泡、小菜单、详情面板、全部教室行和考试周卡边界用清楚的描边。选中和按下态有单独底色。黑白浅色和深色分别核对，见[对比度](contrast.json)。
- 空闲与非空闲色块的对比度为浅色 3.38:1、深色 5.82:1。按下或选中底色和边界的最低对比度为 3.14:1。

## 性能

用 Edge 的 DevTools 时间线分别录了一次空教室气泡和课程详情的打开、关闭。开始运动前有一次挂载和绘制，运动窗口里的记录如下。

|场景|Layout|Paint|RasterTask|
|---|---:|---:|---:|
|气泡打开|0|0|1|
|气泡关闭|0|0|0|
|课程详情打开|0|0|9|
|课程详情关闭|0|0|0|

打开时仍记录到图块栅格化，关闭时两条都为零。动画属性检查通过，只有位置、缩放和透明度在变化。[完整性能数据](performance.json)；原始录制保存在本机 `.local/artifacts/u27/`，可用 `node tests/browser/u27.cjs` 重跑。289 项 JS 测试通过。
