> 最新裁定6680238462：Hark2接受本次停测，并已根据60Hz配对数据＋离线相对比较确认T整轮通过。本轮不再追120Hz；它仅为自然恢复后的非阻塞后续。本文保留停测事实，当前状态见[验收记录](../hark2-t-offline-busy/ACCEPTANCE.md)。

# T 120Hz USB补测：启动条件未满足，正式五项未录

按Issue #1评论6660765399（开工引用6660810899）执行。UI仍固定485d4a5，基线计划d564365；没有修改产品页面。用户已授权临时使用手机并持续插线。

## 冷启动control×2

用户在Chrome点击Relaunch完成冷启动后录制；两次control均完整，但BeginFrame中位都大于9ms。因此未启动正式五项、未计算R、未混入既有60Hz暂行数据。系统显示120Hz不等于浏览器收到120Hz BeginFrame。

| control | 系统renderHz | BeginFrame中位ms | raw% | worst | p95 | 电池温度 前→后℃ | 供电/充电 前后 | thermal status 前后 |
|---|---:|---:|---:|---:|---:|---|---|---|
| 1 | 120.00001 | 16.647 | 49.8377 | 1 | 1 | 33.1→33.3 | USB=true / status=2（充电） | 0 / 0 |
| 2 | 120.00001 | 16.645 | 50.0813 | 1 | 1 | 33.3→33.3 | USB=true / status=2（充电） | 0 / 0 |

未达到启动门槛；原计划的深浅通透翻周/面板各×3、深色教室横滑×3均未开始。R、正式项目极差标为未测；不会把两个control当作三次应用性能证据。温度采样33.1–33.3℃，未触发>38℃停测线；录制前后Android thermal status均0，未见系统温控警告，不能据此证明所有瞬时事件均不存在。

## Flag检查与恢复

在实际chrome://flags找到`throttle-main-thread-to-60hz`，说明为“Throttle main thread updates to 60fps, even when VSync rate is higher.”。原值Default，按授权临时改Disabled。用户重启后，测试结束再次读取仍是Disabled，已确认设置实际保留；它未让两次control达到≤9ms。没有调整其他flag、系统性能配置或UI。

测试结束将该flag恢复Default，用户再次Relaunch，已读取并确认Default。高刷新率设置在UTC 2026-11-05T14:47:00.8762619+00:00验证为高；flag恢复及重启后复核UTC 2026-11-05T14:47:54.476Z。未让临时flag留给用户。

自动审批拒绝了通过ADB重启并打开Chrome测试页的组合命令，仅返回blocked by policy，因此两次Chrome重启由用户手动点击Relaunch完成；未改用其他方式绕过此拒绝。

## 条件记录及收尾

测量工具新增可选`--usb-conditions true`：每个录制窗口开始前、原始trace传回后记录电池温度、供电/充电状态及Android thermal status；这些读取不放进测量窗口，不改变手势次数、时长、帧分析公式或R口径。条件不符时保留证据并停止。相关2项既有帧统计单测和语法检查通过。

本轮移除9224临时调试转发和3040反向连接后，用户已确认拔线。没有启用无线ADB，没有访问Via或导出私人浏览数据；raw trace仅保留.local。原USB调试系统设置保持原状，本轮连接已结束。

完整脱敏记录见[metrics.json](metrics.json)，包含两份control、前后条件、flag状态和恢复时间。既有60Hz暂行通过不变；T整轮仍未验收，等待Hark2决定下一步。不自行扩展归因，不合并main、不发布，v14不动。
