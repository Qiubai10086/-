# U25 电脑预览

基线是 U24 定稿 `a81c30b06b9cfac8cad72b65c1b2cf81d2c7c2ce`。本轮依据 [开工确认](https://github.com/Qiubai10086/-/issues/1#issuecomment-7090098151)、[A、B](https://github.com/Qiubai10086/-/issues/1#issuecomment-7064053001) 和 [C](https://github.com/Qiubai10086/-/issues/1#issuecomment-7090059913)。

在此提交运行 `python -B tools/frontend_preview.py --port 3067`，用电脑打开 [预览](http://127.0.0.1:3067/u25)。切换 360px 和 1280px、浅色和深色。点周一第 1–2 节课块查看详情，移动模拟时间查看从 08:00 上课到 09:35 下课的进度。滑块倒数第二格取下课前 1ms，显示已铺满的课块。最后一格已下课，底色回到原样。切到空教室或考试可查看圆角。预览使用虚构数据。

## A · 课块详情

| 360px 浅色 | 逐帧图 |
| --- | --- |
| 展开 | [0ms](a-light-open-0ms.png) · [90ms](a-light-open-90ms.png) · [180ms](a-light-open-180ms.png) · [360ms](a-light-open-360ms.png) |
| 收回 | [0ms](a-light-close-0ms.png) · [120ms](a-light-close-120ms.png) · [240ms](a-light-close-240ms.png) |

[360px 深色 180ms](a-dark-open-180ms.png)。Edge 核对了课块与首尾帧的位置、大小、圆角，且展开到 144ms 时内容仍透明。核对范围还包括背景点击、Escape、来源离屏后的向下收起、下拉关闭、减少动态效果及 1280px 右侧面板。

## B · 上课进度

[浅色 0%](b-light-0.png) · [浅色 50%](b-light-50.png) · [浅色 100%](b-light-100.png) · [深色 50%](b-dark-50.png)

原课名和地点字色保留。两小节连堂按整段时间计算，短课间包含在内。Edge 核对了进度比例、下课清除、换周后无进度，以及 360px 和 1280px 下深浅色各八个色板。对比度按文字位置的截图底色、实际文字颜色和透明度计算。进度覆盖区最低为 4.54:1。1280px 深色原有未覆盖区有一项 4.44:1，本轮保留原课块底色和字色，见 [测量结果](measurements.json)。

## C · 嵌套圆角

| 360px 浅色 | 里圈圆角 | 最小内边距 | 外圈圆角 | 放大图 |
| --- | --- | --- | --- | --- |
| 选楼菜单 | 0 → 4px | 0 → 0px | 22 → 4px | [截图](c-light-building-corner.png) |
| 考试周卡片 | 0 → 4px | 12 → 12px（上下 12px，左右 16px） | 22 → 16px | [截图](c-light-exam-corner.png) |

黑白风格的两处旧外圈均为 12px，计算后同样为 4px 和 16px。通用规则和课块详情例外已写入 [DESIGN.md](../../design/DESIGN.md)。

## 验证

JS 全量 289 项通过。另用 Edge 跑 U23、U24 和 U25 交互检查。U25 证据可用 `node tests/browser/u25.cjs` 重跑，脚本需要 Playwright 和 pngjs，可用 `PLAYWRIGHT_MODULE` 和 `PNG_MODULE` 指向本机已有模块。
