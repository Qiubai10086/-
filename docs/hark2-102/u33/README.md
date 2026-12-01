# U33 · 考试与成绩预览

[要求](https://github.com/Qiubai10086/-/issues/1#issuecomment-7304506270) · [第一步调查回执](https://github.com/Qiubai10086/-/issues/1#issuecomment-7304777400) · [补充 1](https://github.com/Qiubai10086/-/issues/1#issuecomment-7305188561) · [补充 2](https://github.com/Qiubai10086/-/issues/1#issuecomment-7305759007) · [左栏修正](https://github.com/Qiubai10086/-/issues/1#issuecomment-7306004891)

基线为正式版 1.0.10（16）对应的 `ca3a1ea62e530a522a5f8eb8928fa2f2c3bb01d4`。预览路径 `/u33`，所有成绩、补考和通知均为示意数据。预览服务只监听本机地址，禁止向学校发请求。

## 电脑预览（1440×900）

小框、成绩卡和上学期成绩入口都在右边主栏。考完出分时，小框在标题下，成绩卡在考试分布后，展示前六门。全部成绩复用右侧 360px 详情面板。从左栏可以继续筛选考试、查看原网页提醒或刷新。

考完出分和全部成绩状态也保留同一张网页提醒卡和文案。没有可导出的未考考试时，「加到日历」按钮停用。

| 电脑状态 | 浅色 | 深色 |
| --- | --- | --- |
| 平时，按月列表后是成绩入口 | [图](desktop-regular-light.png) | [图](desktop-regular-dark.png) |
| 考完出分，先展示六门 | [图](desktop-finished-light.png) | [图](desktop-finished-dark.png) |
| 全部成绩，右侧面板 | [图](desktop-all-light.png) | [图](desktop-all-dark.png) |
| 补考发布，列表后是上学期成绩 | [图](desktop-makeup-light.png) | [图](desktop-makeup-dark.png) |
| 提醒卡，网页版原文 | [图](desktop-reminder-light.png) | [图](desktop-reminder-dark.png) |

## 手机预览（360×844）

| 手机状态 | 浅色 | 深色 |
| --- | --- | --- |
| 平时，页底成绩入口 | [图](regular-light.png) | [图](regular-dark.png) |
| 考完出分，考试筛选下方的成绩卡 | [图](finished-light.png) | [图](finished-dark.png) |
| 全部成绩，底部面板支持切学期 | [图](all-light.png) | [图](all-dark.png) |
| 补考发布，排考标记和上学期成绩入口 | [图](makeup-light.png) | [图](makeup-dark.png) |
| 提醒卡，第四条提醒和通知文案 | [图](reminder-light.png) | [图](reminder-dark.png) |

学校成绩页表头确认学年、学期、课程、学分、课程性质、成绩、成绩备注及成绩性质。教务首页可见数字和等级两种成绩。未见独立及格或出分时间表头。成绩脚本在无登录状态下返回登录跳转，未核实教务标红依据。预览用补充 1 的备用规则，数字分低于 60 或等级为「不及格」才标红。

预览同时比对两学期的排考样例。开学前后 14 天内查到、当时尚未开考的记录，与上学期不及格课程核对。双方都有课程代码时用代码，其余按课程名。示意中两个学期各有一场匹配，一场普通考试不加标签，旧正考不会重新标成补考。真实补考记录挂在哪个学期仍待核实。

补考小框显示查之发现记录的时间。成绩更新时间和补考查到时间均带完整年月日及小时分钟，底层用带时区的 ISO 8601。上学期成绩入口放在考试列表和提醒卡之间。

预览不计算 GPA。新出分通知示意仅显示「有 2 门新出分」。没有接入成绩查询、后台通知或应用安装包。

手机深浅各五种状态（补考图为长图）与 `4399037` 逐像素一致。电脑深浅各五种状态实测，等数据加载完截 1440×900。核对左栏画面、六门成绩、右侧面板的 360px 宽度、滑入方向、学期切换和关闭时焦点恢复。JS 全量 288 项通过。
