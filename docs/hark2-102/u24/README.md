# U24 · 考试周卡片电脑预览

- [定稿 7063724820](https://github.com/Qiubai10086/-/issues/1#issuecomment-7063724820)，基线 `163fdae`，实现 `822f0ba6e48a57cfc6698a87188d78356a0fa0c1`。
- [本机交互预览](http://127.0.0.1:3066/u24) 提供 360px／1280px、浅色／深色四种组合。先点第 8 周，再点第 9 周看平移。样例课程、日期和教室均为虚构。
- 卡片定位在周分布条上方，空间不足时放到下方。收回对准当前色格。第 8 周单独选中时，沿用主题色单框。在其他周打开卡片时，保留第 8 周的本周框。点卡片内考试仍进入原详情。
- 浏览器核对了首末帧与色格对齐、列表和分布条几何不变、卡片开始平移时不遮挡周格、交叉淡化、减少动态效果、关闭与焦点恢复、详情及下方回退位置。288 项 JS 测试通过，U23 共用浮层的浏览器回归通过。

| 浅色 360px | 逐帧截图 |
|---|---|
| 打开 | [0ms](light-open-0ms.png) · [90ms](light-open-90ms.png) · [180ms](light-open-180ms.png) · [360ms](light-open-360ms.png) |
| 换周 | [0ms](light-move-0ms.png) · [120ms](light-move-120ms.png) · [240ms](light-move-240ms.png) |
| 收回 | [0ms](light-close-0ms.png) · [120ms](light-close-120ms.png) · [240ms](light-close-240ms.png) |

[深色 360px 展开](dark-open.png)

## 补充 1

[定稿 7064080729](https://github.com/Qiubai10086/-/issues/1#issuecomment-7064080729)。浮层加了两层阴影及随深浅色变化的 1px 描边。换周保留 240ms 平移和外形变化，旧内容先淡出 90ms，新内容随后淡入 150ms。正常换周每毫秒采样，共 241 个点，新旧文字同时可见次数为 0。浏览器另检查了快速连续换周和减少动态效果。

更新了 [浅色展开](light-open-360ms.png)、[换周 0ms](light-move-0ms.png)、[120ms](light-move-120ms.png)、[240ms](light-move-240ms.png) 和 [深色展开](dark-open.png)。表中其余帧保留首版记录。
