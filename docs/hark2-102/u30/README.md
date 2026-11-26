# U30 后台补周和性能排查

基线 `29d2860e472e3afc16df1206195eb11846672464`。[Issue #1 的 U30 要求](https://github.com/Qiubai10086/-/issues/1#issuecomment-7128627158)

## 安卓后台补周

- 一次处理一天，每天同时查最多 3 节。一个节次的分页仍按顺序查齐，继续走原有的全局请求队列。其他后台任务继续用原来的串行查询。[BackgroundSchoolClient.kt 第 207 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/BackgroundSchoolClient.kt#L207) · [RoomWeekJobs.kt 第 102 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/RoomWeekJobs.kt#L102)
- 完整的 12 节一到齐就原子写入当天的缓存。中途停止时保留已写入的日期，下一次跳过不到 24 小时的完整日期，只补缺失或过期的日期。失败的日期保留旧值。按手机本地时间 07:30 调度，仍只补本周、排除当天，并受学校学期结束日限制。[RoomWeekJobs.kt 第 27 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/RoomWeekJobs.kt#L27) · [BackgroundRefresh.kt 第 151 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/BackgroundRefresh.kt#L151)
- 能用的学校会话先校验再复用。过期且未遇到验证码时，最多尝试一次重新登录。VPN 和教务都可能出现验证码，现有客户端会识别并停止。验证码或登录失败会结束本次补周，无立即重试、通知或清缓存，也不撤销前台查询权限。前台点日期的流程继续沿用现有会话和登录规则。[RoomWeekJobs.kt 第 127 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/RoomWeekJobs.kt#L127) · [BackgroundSchoolClient.kt 第 82 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/BackgroundSchoolClient.kt#L82) · [前台按日期查询](../../../web/app.mjs#L783)
- 未查到学校 VPN 或教务服务端的固定会话时长，现有样本也不能确定。客户端遵守学校返回的 Cookie 到期时间，同时每次使用前会检查学校是否已拒绝该会话。查之的 7 天是本地自动登录资格，有效期内也可能需要重新登录。[SchoolTransport.kt 第 16 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/SchoolTransport.kt#L16) · [VaultStore.kt 第 26 行](../../../android/app/src/main/java/io/github/qiubai10086/chazhi/VaultStore.kt#L26)
- 全冷时补 6 天，共 72 个节次，分页另计。按历史同楼 3 路并发的首日、单日和 7 天数据折算，约 **125.5–127.4 秒**，约 **2 分 6 秒**。估算不含登录、与前台争用或系统排队。[U17 历史耗时](../u17/README.md)
- Android JVM **128 项通过**。新增 3 项覆盖中止后续补、验证码和密码错误保留缓存并只尝试一次、12 节查询且并发峰值为 3。[RoomWeekPolicyTest.kt 第 45 行](../../../android/app/src/test/java/io/github/qiubai10086/chazhi/RoomWeekPolicyTest.kt#L45)

## 真实学校测速

**待用户在场。** 在北京时间第 12 节结束前，由用户在本机网页登录。冷开、热开各记录第几节、大卡首次准确时间、当天数据查完时间、请求数，再记 5 分钟内重开的请求数。U17 的历史耗时只用于估算后台补周，U29 的虚构数据只用于检查分批行为。[U29 演示数据](../u29/README.md)

## 动效排查

[卡顿诊断和移动端检查表](motion-audit.md)
