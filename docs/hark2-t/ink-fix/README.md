# T：浅色功能色与选中态裁定

2026-11-04，规范 **6624329210**，开工引用 **6624369067**，计划 **8e5ea166108f691825a36afc665a62951fafcece**。源码提交 **ab0afb493aab2aeae1c50e46f95dd07ec5f8b931**。

## 修改范围

只改web/style.css：light根块按指定墨色rgba(28,25,23,alpha)覆盖以下11项；selected-bg映射solid，selected-fg/selected-secondary均映射on-solid。周格数字/日期和课程详情标签消费者已使用这两个文字变量，不需要新增选择器。删除未使用glass-line定义，三项装饰高光glass-highlight/tile-shadow/edge-light-hot不动。

| 变量 | alpha |
|---|---:|
| --hair | .08 |
| --control-line | .10 |
| --surface-soft | .05 |
| --surface-subtle | .025 |
| --surface-hover | .04 |
| --surface-strong | .10 |
| --progress-track | .10 |
| --spinner-track | .18 |
| --handle | .20 |
| --room-target-ring | .55 |
| --course-secondary | .62 |

## 浅色通透前后图

Edge/已安装Playwright（Browser plugin不可用），虚构数据，第8周，390×844与1280×900，DPR1；不是vivo真机截图。原版853f1fa与本版使用相同状态、尺寸和数据。

| 状态 | 宽度 | 前 | 后 |
|---|---:|---|---|
| timetable | 390 | [前](timetable-390-before.png) | [后](timetable-390-after.png) |
| details | 390 | [前](details-390-before.png) | [后](details-390-after.png) |
| weeks | 390 | [前](weeks-390-before.png) | [后](weeks-390-after.png) |
| target | 390 | [前](target-390-before.png) | [后](target-390-after.png) |
| empty | 390 | [前](empty-390-before.png) | [后](empty-390-after.png) |
| busy | 390 | [前](busy-390-before.png) | [后](busy-390-after.png) |
| timetable | 1280 | [前](timetable-1280-before.png) | [后](timetable-1280-after.png) |
| weeks | 1280 | [前](weeks-1280-before.png) | [后](weeks-1280-after.png) |

详情打开后用真实把手展开到90%，显示当前标签；周选择器真实打开。目标框由“全部教室”真实跳转产生，将其动画暂停在300ms取稳定帧。空课表真实切到第20周，再滚到虚线空状态。忙碌截图是在虚构预览中将真实status元素设为aria-busy及连接中提示并暂停转圈一帧，未连接学校。截图不是性能录制。

## 选中文字实测

使用真实元素的计算文字色，在同一元素/祖先透明度下用8px实色探针取实际合成前景和背景，读取PNG像素计算WCAG对比度；不取抗锯齿字边。范围是使用selected-bg的已选周格数字、日期及详情当前标签，不把结果泛化成全部界面文字。

| 选中文字 | 宽度 | 前景RGB | 实际背景RGB | 比值 |
|---|---:|---|---|---:|
| Selected week number | 390 | [246, 243, 238] | [69, 60, 48] | 9.7697:1 |
| Selected week date | 390 | [246, 243, 238] | [28, 25, 23] | 15.8006:1 |
| Current course tag | 390 | [246, 243, 238] | [28, 25, 23] | 15.8006:1 |
| Selected week number | 1280 | [246, 243, 238] | [28, 25, 23] | 15.8006:1 |
| Selected week date | 1280 | [246, 243, 238] | [28, 25, 23] | 15.8006:1 |

规定样本最低 **9.7697:1**，5项均≥4.5。逐项原始像素/计算色/透明度见[states.json](states.json)。

## 深色与待办

[dark-pixels.json](dark-pixels.json)：390/1280×通透/磨砂×三页共12项，对853f1fa全部0像素差。只改CSS颜色，以实际渲染和计算样式验证，未扩跑不相关JS测试。

手机仍待用户腾出；本轮未操作手机。按6606022132：基线d564365、仅BeginFrame约8.3ms批次，深浅通透各五段×3、磨砂翻周和面板×3、另VT最长连续丢帧；范围不变，超预算只报数。T整轮未验收。不合并、不发布，v14不动。
