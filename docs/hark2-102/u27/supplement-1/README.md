# U27 补充 1 电脑预览

[打开预览](http://127.0.0.1:3069/u27) · [原气泡版](http://127.0.0.1:3069/u27?original=1) · [Hark 定稿](https://github.com/Qiubai10086/-/issues/1#issuecomment-7096233191)

预览使用虚构数据。点「N 间」在按钮下方展开 12 节小格，点教室行定位到对应列。点空教室时段或列头，以及点课程表里的课块，直接打开详情。窄屏详情从底部升起，可拖动顶部把手，宽屏沿用右侧 360px 面板。

U24 的 `a81c30b` 用底部面板承载全部教室。按本轮确定的位置，把同一套每间教室 12 节小格、教学楼及连续节次筛选、点行定位放到按钮下方。

## 打开后的画面 · 360 × 844

| 主题 | 全部教室 | 空教室时段详情 | 课程详情 |
| --- | --- | --- | --- |
| 暖色 | [截图](warm-classroom-list.png) | [截图](warm-classroom-detail.png) | [截图](warm-course-detail.png) |
| 黑白 | [截图](mono-classroom-list.png) | [截图](mono-classroom-detail.png) | [截图](mono-course-detail.png) |

[黑白小格放大图](mono-classroom-squares-2x.png)同时显示空闲填色、收藏 ★ 和选中 ✓。浅色黑白格边界最低 **3.52:1**，深色最低 **5.81:1**。实测分别覆盖 156 格，含选中行。

## 打开三帧

| 主题 | 全部教室 0 / 100 / 200ms | 课程详情 0 / 150 / 300ms |
| --- | --- | --- |
| 暖色 | [三帧](warm-classroom-list-frames.png) | [三帧](warm-course-detail-frames.png) |
| 黑白 | [三帧](mono-classroom-list-frames.png) | [三帧](mono-course-detail-frames.png) |

四组分帧的面板尺寸恒定，可见动效只改位置和透明度，面板背景模糊为 `none`。底部详情打开 300ms、关闭 220ms，按钮下方的列表打开 200ms、关闭 150ms。[分帧和对比度原始读数](measurements.json)

## 设计记录

[查之设计原则](../../../design/DESIGN.md#查之设计原则) · [素材库（未采用）](../../../design/DESIGN.md#素材库未采用)
