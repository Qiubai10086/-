# U16 网页考试提醒与日历

网页考试提醒卡改成「考试提醒」，提供「加到日历」。只有存在可导出的未结束考试时才显示，待公布起止时间的条目保留在原考试列表。安卓 App 原考试提醒文案和功能保留。

浏览器本地生成 `chazhi-exams.ics`，使用 Asia/Shanghai 的当地起止时间、稳定 UID，每场有前一天 20:00 和开考前 60 分钟两个提醒。浏览器 Edge 已实际下载并检查文件；[iCalendar 样本](chazhi-exams.ics)只有一场虚构考试。日历客户端如何合并同 UID 导入以及响铃由其设置决定。绝对闹钟按 [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.html) 写成 UTC。

## 截图

| 宽度与主题 | 前 | 后 |
|---|---|---|
| 360 浅色 | | [截图](calendar-mobile-light.jpg) |
| 360 深色 | | [截图](calendar-mobile-dark.jpg) |
| 900 浅色 | [截图](desktop-900-light-before.png) | [截图](desktop-900-light-after.png) |
| 900 深色 | [截图](desktop-900-dark-before.png) | [截图](desktop-900-dark-after.png) |
| 1280 浅色 | [截图](desktop-1280-light-before.png) | [截图](desktop-1280-light-after.png) |
| 1280 深色 | [截图](desktop-1280-dark-before.png) | [截图](desktop-1280-dark-after.png) |

和 `c66698ce9479ae2385ec808494734dd598272e23` 比，四组考试提醒卡的 x、y、宽和高一致。卡片以外、课程表和空教室均 0 像素差。没有考试时，手机隐藏该卡，桌面保留空位使其他内容位置不变。[逐像素数据](layout.json)

用户可见文案核对了网页和 App 的 HTML、JS 模块与 Android 资源。当前分支此前已经移除了用户提到的两句 Hark 文案，本轮改写网页考试提醒卡；其余用户可见文本未发现残留，代码注释和历史文档保留。

vivo Chrome 和 Via 均已实际下载并核对文件，见 [真机回执](../u15/device/README.md)。iOS Safari 未测。
