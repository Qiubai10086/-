# 学校接入协议说明

本说明只保留程序需要的正常接入协议，不包含真实查询结果、用户账号、设备、校历锚点或会话。

- VPN入口：`https://vpn.czjtu.edu.cn/users/sign_in`。
- 教务入口：`https://jw.vpn.czjtu.edu.cn/xtgl/login_slogin.html`。
- 空教室：`/cdjy/cdjy_cxKxcdlb.html`，功能标识 `N2155`，POST 查询使用 `doType=query`。
- 正常VPN表单CSRF、教务公开RSA密钥与正常登录表单；不绕过验证码。
- `xnm/xqm` 为学年学期，`xqh_id/lh` 为校区/楼号；`zcd/jcd` 为周次/节次掩码，`xqj` 为星期。具体有效值运行时读取，不把历史采样当当前配置。
- 分页由 `queryModel.currentPage/showCount` 等参数驱动；响应 `items/currentPage/totalPage/totalResult` 必须一致，重复、截断或变化时失败。
- 多选节次表示交集；全天仍需分别查询12节。未查询或不完整不得标空闲。

适配实现见 `tools/` 三个学校模块及 `web/vendor/` 对应副本。保持私人使用，不公开校内资料；诊断仅输出脱敏结构。
