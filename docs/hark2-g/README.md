# 查之：R0改名 + G黑白风格

规范：6704933811（路线）/6704873494（规格），开工引用6704972209；分支codex/hark2-b。仅主智能体完成，未新增智能体配置、未改AGENTS.md；不合并、不发布。

- R0：用户可见名称改为「查之」；manifest两项旧颜色同步默认theme-color；原图标保留形状，旧绿色改为定稿中性灰。代码标识、仓库/分支、历史文档和旧脚本不改。
- G：风格暖调/黑白独立保存，两种风格共用深/浅/系统；黑白隐藏玻璃设置，返回暖调保留原玻璃偏好。黑白使用定稿灰阶、实色、1px边线，12/8/16px圆角，无阴影/渐变/模糊；红色仅用于危险操作。
- 字体：自托管Geist Latin变量woff2，29,400字节，100–900权重；中文保持系统字体，数字tabular-nums。[上游与OFL](https://github.com/vercel/geist-font)，[Google Fonts Latin子集](https://fonts.gstatic.com/s/geist/v5/gyByhwUxId8gMEwcGFU.woff2)，完整授权在web/fonts/OFL.txt。未添加运行依赖。
- 顺带修复检查中实际发现的全部教室迷你时间线内联样式CSP错误：数值改由原脚本设置，不改显示数值或交互。
- 验证：相关主题8项；全量JS130项、Python56项；虚构浏览器深/浅共24种页面/弹层状态。文字和控件最小对比度均5.501:1，暖色/滤镜/渐变残留0，Geist实际加载；首屏前解析风格，沿用既有主题过渡。量化摘要见checks.json，未操作手机。
- 截图仅2张390宽拼接长图：[深色](mono-dark-390-long.png)、[浅色](mono-light-390-long.png)。顺序：登录→课程表→空教室→考试→侧栏；侧栏段用390×1200视口完整展示菜单，其余为390×844和页面纵向内容，全部虚构数据。

A轮只规划：G通过且用户再次确认后，A1 Capacitor/原生HTTP/JS适配器对照→A2 Keystore与7天免登→A3 WorkManager 7–22点每小时刷新→A4签名APK与升级；包名io.github.qiubai10086.chazhi。尚无安卓代码、分支或配置。
