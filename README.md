# 教务系统空教室易视

适合移动浏览器的空教室查询工具。Python 后端通过正常学校认证查询，原生 JavaScript 前端展示完整课表。

## 备份范围

这是用于私人仓库的脱敏源码备份。包含功能源码、测试、构建文件和通用交接说明；不含个人电脑路径、设备信息、账号密码、Cookie、Token、使用记录、截图或真实查询结果。本地原始开发历史未合并到此备份历史。

个人部署地址在备份中的三处常量统一替换为 `https://classroom.example.invalid`。这是无效的示例地址，不是已上线服务；重新部署前必须填写自己的可信 HTTPS Origin。仅该配置值经过脱敏，现有线上及本地原版不受影响。

## 启动

需要 Node.js 和 Python 3.12.15。网站包位于 `web/`，依赖和运行任务由 `web/mise.toml`、`web/mise.lock` 定义。

```powershell
Set-Location web
mise install --locked
mise run install
mise exec -- python -B server.py --host 127.0.0.1 --port 3015
```

打开 `http://127.0.0.1:3015/`；结束服务使用 Ctrl+C。完整架构和测试方式见 `docs/PROJECT_HANDOFF.md`。

## 功能

- 日期、教学楼切换，12 节课表和连续空闲合并。
- 至少连续两节、四节按编号计算，可以跨午休。
- 每节获取全部分页；只有全部成功才标完整，未知和缓存不能冒充实时空闲。
- 刷新、停止、耗时和最后成功时间；登录失效明确提示。
- 可选浏览器本机账号本；不上传账号本，不跨设备同步。

当前后端版本 0.6.0。学校会话有效期、查询可用性和耗时取决于学校与网络，不能用历史测试承诺当前可用。


当前正式源码在 `main`；Hark 设计与阶段交付在 `redesign`。功能范围：空教室、个人课程表、考试。详见 `docs/VERSION_BASELINE.md`。
