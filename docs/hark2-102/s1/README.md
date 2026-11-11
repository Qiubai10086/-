# S1 会话复用

按6795671277实现。S0基线为db2c25c3cf5bfe2d030ebd1fa6dc7ff817fc548a（功能基线594cab8）。本段实现和电脑检查完成；尚未安装到手机，冷启动6秒、真实有效/过期会话及与S0的速度对比留待本轮候选包统一测量，不冒称目标通过。

- SchoolCookieStore用现有VaultCrypto/Android Keystore AES-GCM，AAD为school-session|账号，密文放在noBackupFilesDir/secure-vault/sessions。Cookie不经过JS。保留域、路径、Secure、HttpOnly、hostOnly、持久性和过期时间；文件被删除/篡改或AAD不匹配时丢弃损坏记录，按未保存会话处理。不迁移/解密导出用户文件。
- SchoolSessionPool按账号共享OkHttp客户端及内存Cookie罐；前台与WorkManager均使用。每账号一个登录信号量，验证/重登串行；查询仍走原4个全局名额，不加并发/重试。锁顺序避免持Cookie罐锁再进入账号保险库。关掉一个查询实例只取消它自己的请求，不清除同账号另一端仍在使用的会话。
- 自动连接先恢复Cookie，只请求一次查询条件。确认为过期后清旧Cookie，完整登录一次；验证码直接停止，网络错误不额外完整登录。手动输入密码和S0式“必须重登”测速明确禁用会话复用。七天起点不变。
- 登录成功后原生响应Cookie在合格的记住账号下加密保存；新手动账号在原保险库保存成功后保存当次Cookie。退出、忘记账号、失效标记或关闭自动登录均清除对应Cookie；销毁页面/进程不当作退出，不删除磁盘会话。
- 后台同样先验证会话、失效再重登；仍保留原7–22点、小时频率、电池/网络限制、结果生成与取消检查，不推进手动登录时间。课表后台刷新留到N4。

检查：JS98/98（8个会话分支及原相关90项）；release JVM59/59（新增8个持久化/隔离/共享/退出/并发登录测试）；release构建通过。虚构测试覆盖空/损坏密文、跨账号AAD、重建恢复、两个传输实例共享、关闭单个实例不抹另一端Cookie、过期/失效账号不保存、清除后迟到Cookie不复活、前后台登录互斥；API验证有效Cookie只发一次GET、失效只回退一次、验证码/网络错误不误重登及退出清理。

文件：SchoolSessionPool.kt、AndroidSchoolSessions.kt、SchoolTransport.kt、SchoolHttpPlugin.kt、SecureVaultPlugin.kt、BackgroundSchoolClient.kt、BackgroundRefresh.kt；web/native/api.mjs、auth.mjs、protocol.mjs、benchmark.mjs；tests/native-session.test.mjs与SchoolSessionPoolTest.kt。
