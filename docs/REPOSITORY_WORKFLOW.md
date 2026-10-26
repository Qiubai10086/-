# GitHub 对稿约定

- 私有仓库：`Qiubai10086/-`。Issue：[教室易视重设计对稿 #1](https://github.com/Qiubai10086/-/issues/1)。
- `main` 只保存核对过的正式 v14 功能与可共享说明；`redesign` 保存 Hark 改版。功能与界面分开提交，不将 redesign 合并到 main，不发布。
- `docs/design/` 保存 Hark 样机及实施要求；每阶段的去个人信息截图和验证说明放 `docs/stage-N/`。
- 每个阶段或一轮意见修改后 commit、push 到 redesign，在 Issue 留言写清修改、commit 和截图位置。
- 用户负责在两端聊天转发；不要假设 Hark 或 Codex 会自动收到 Issue 新留言。需要 Hark 对稿时，回复末尾单独写“发给 Hark：”，注明 Issue 编号、阶段、commit 和截图目录；需要用户本人作决定时写“问你：”。
- 对稿核对规则：Hark 每条意见需给出核对的完整 commit 号并逐条编号；Codex 每轮修改前先在 Issue 引用原评论编号（`#issuecomment-` 后的数字）、链接和完整基准 commit。修改后按原编号逐条说明“已改：文件与位置”或“未改：原因”，附新的完整 commit 号。最后“发给 Hark：”同时带上本轮回复评论编号和新 commit，不使用笼统的“全部已改”。
- 不上传密码、token、学校会话、浏览器账号本、真实个人查询数据和本地备份。不要使用 `git add .` 混入本地维护资料。
- main 从远端初始记录与独立的隐私过滤基线整理；本机原 master 保留，不合并、不推送其个人证据历史。
- 当前本机部分维护文档与线上 Origin 配置保留原始内容，可能与脱敏仓库不同；这些差异有意留在本地。公共副本中的 Origin 为示例值，不能用于覆盖现有正式部署配置。
- 第一阶段已由 Hark 评论 `6415328190` 及用户确认通过。第二阶段已获用户授权，结果见 `docs/stage-2/README.md`，动效位置、时长和缓动见 `docs/stage-2/MOTION.md`。未经用户确认，不进入第三阶段。
