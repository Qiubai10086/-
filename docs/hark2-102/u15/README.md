# U15 App 后台提醒引导

- 第一次开启提醒后显示一次「让提醒更准时」。在头像 → 通知与后台中保留「提醒不准时？」；原后台更新提示也复用同一引导。
- 按 vivo/iQOO、OPPO/realme/OnePlus、小米/Redmi/POCO、华为/荣耀、三星和通用 Android 分流。系统读取后台耗电、通知和精确闹钟状态；自启动和任务锁定由用户确认。品牌设置入口不可用时打开应用详情，并保留手动路径。
- 测试通知走 Android AlarmManager 和通知渠道，目标为 10 秒。精确闹钟不可用时由系统尽量送达，响铃仍受原有通知和声音设置控制。
- 头像侧栏版本取实际 APK 版本。当前候选为查之 1.0.3 (9)，4,444,624 字节。无隔离测试入口，签名由用户完成。

[暖调浅色](guide-warm-light.jpg) · [暖调深色](guide-warm-dark.jpg) · [黑白](guide-mono-light.jpg) · [包检查](package.json)

## 签名

待签名文件在 `.local/artifacts/android-preflight/chazhi-1.0.3-unsigned.apk`。请在仓库根目录 PowerShell 运行，按提示输入原 1.0.0 密钥库路径和密码。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/sign-android-release.ps1 -PreparedRelease
```

如直接传路径，把以下占位替换为自己原本的密钥库文件。脚本仅签现成 APK，校验原证书，签名结果写到 `.local/artifacts/android-release/chazhi-1.0.3.apk`。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/sign-android-release.ps1 -PreparedRelease -StoreFile "D:/替换为原密钥库文件的完整路径.p12"
```

电脑端用虚构插件状态验证首次显示、再次开启不弹、设置入口、回前台读状态、手动确认和测试排程调用。Android JVM 119 项通过，包括品牌映射、顺序尝试、详情页兜底和全失败。[vivo 联验](device/README.md)记录了覆盖安装、自启动跳转、通知送达及 U14、U10、R1 补测。系统已授权后台耗电，手机为静音，确认框和响铃未复测。
