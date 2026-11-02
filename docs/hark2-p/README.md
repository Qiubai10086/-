# Hark2 P1–P3：性能归因

按 Issue #1 评论 [6578886548](https://github.com/Qiubai10086/-/issues/1#issuecomment-6578886548)，开工引用 [6579757780](https://github.com/Qiubai10086/-/issues/1#issuecomment-6579757780)。只改预览/测量工具和本报告，未改正式 UI，不合并、不发布，v14 不动。

同一台 vivo V2359A / Android 16，前台 Chrome 149.0.7827.159，360×708 CSS px、DPR 3.5。系统显示模式为 **120Hz**，每个 case 前后均为120.00001Hz，没有改系统设置。所有版本使用相同虚构样例、固定学校时间、相同预览 boot；动效调试采样关闭。

## 统一口径

- 每段包含进入该页的动画/数字重播，然后执行指定动作。翻周：8→9→8，4次来回、8次拖动。面板：32→50→90→关闭，2轮。教室：4页，0→1→2→3→2→1→0，共6次横滑。考试：打开/关闭3次。
- 拖动均为12个 move，按50ms绝对时间目标发送，目标600ms；停留130ms后抬手，再等600ms。点击按下65ms，抬起后等600ms；切页等1000ms。实际录制时长保存在JSON，不拿不同长度的原始计数直接比较。
- 最早版本有已知课程触摸激活失败，故**所有版本**打开课程详情都统一用 CDP Runtime 的 DOM click 激活，面板拖动仍为CDP可信触摸；其余点击也用CDP触摸。此处没有修旧版UI。最初中断/复用的一轮没有相同翻周预热，已完整补录d008四段并替换整行；其余各一完整轮，没有挑高分。
- trace类别固定为 `devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,blink.user_timing,cc,benchmark,viz,gpu`。UserTiming标定每段起止；仅统计目标 renderer，排除窗口外补记事件。
- 主表是**所有期望更新帧的呈现率**：PipelineReporter 按 `(layer_tree_host_id, frame_source, frame_sequence)` 去重，`(PRESENTED_ALL + PRESENTED_PARTIAL) / (PRESENTED_ALL + PRESENTED_PARTIAL + DROPPED)`。NO_UPDATE_DESIRED 不入分母；窗口内 BACKFILL 保留，FORKED 不重复计数。不是“Chrome顺滑度评分”；部分丢帧 `affects_smoothness=false`，数量也保存在JSON。字段含义参见 [Perfetto ChromeFrameReporter](https://perfetto.dev/docs/reference/trace-packet-proto) 与 [Chromium记录实现](https://chromium.googlesource.com/chromium/src/+/6718b706ff100957d755554cec783840a8f1f05b/cc/metrics/compositor_frame_reporter.cc)。
- 最差连续丢帧按去重后时间顺序统计，呈现或NO_UPDATE中断连续段。GPU指标是Chrome GPU/Viz **CPU线程RunTask的墙钟耗时**，不是GPU硬件执行时长，也不保证项目独占；RasterTask取目标renderer。原始DroppedFrame只作附注。

## 结果

| 版本 / 开关 | 翻周 | 面板 | 教室横滑 | 考试开合 |
|---|---:|---:|---:|---:|
| d008e2a | 42.29% | 41.77% | 37.83% | 46.05% |
| c4b02a4 | 43.36% | 43.31% | 27.05% | 44.85% |
| 7e347fb | 44.16% | 43.90% | 27.79% | 43.91% |
| 7878f07 | 46.35% | 43.71% | 27.26% | 45.42% |
| 7878f07 + noglow | 46.51% | 43.94% | 28.36% | 45.11% |
| 7878f07 + noblur | 45.94% | 44.21% | 27.40% | 44.35% |
| 7878f07 + nocontain | 46.11% | 43.71% | 27.04% | 45.01% |
| 7878f07 + noodo | 45.08% | 42.59% | 25.49% | 45.40% |

**结论：没有开关让任何一段提升≥10个百分点；最大是noglow对教室横滑的+1.10个百分点，本轮不能据此认定光晕、backdrop、contain或数字滚动是主因。**

系统120Hz，而trace中浏览器接收BeginFrame的中位间隔各段约16.55–16.65ms（约60Hz）；这是两个不同层面的观测，未据此认定系统限帧或GPU瓶颈。版本对照中教室横滑从d008到c4下降10.78个百分点，此后接近；它与本轮开关实验不是同一因果结论。单轮顺序测量不是统计显著性检验，后续方向由Hark2决定。

每个格子的原始呈现/期望帧、PARTIAL、最差连续丢帧、GPU/raster最长任务、DroppedFrame附注、实际时长、前后刷新率、完整源码commit均见 [metrics.json](metrics.json)。`lowdpr` 未测。原始trace仅在 `.local/artifacts/hark2-p-attribution/` 和 `.local/artifacts/hark2-p-d008-complete/`，没有上传含浏览器元数据的原始trace。

## 工具及验证

- `tools/frontend_preview.py --compare-refs d008e2a c4b02a4 7e347fb 7878f07`：明确白名单的纯前端快照，入口 `/perf/<短提交>/app`，固定同源和同样例，不读学校接口或登录数据。
- P3仅预览：在7878f07入口加 `?perf=noglow` / `noblur` / `nocontain` / `noodo`。光晕隐藏、backdrop全关、G3 contain关闭、数字动画时长归零，互相独立。实现位于 `tools/preview-perf.mjs` 和预览CSS响应。无参数时不开启，不进 `web/` 和部署包。
- `tools/measure-preview-performance.cjs`：Node24内置WebSocket/CDP，无新增依赖；示例：`node tools/measure-preview-performance.cjs --base https://mysql-tricks-shift-containing.trycloudflare.com --out .local/artifacts/hark2-p-new --adb <adb绝对路径> --serial <设备序号>`。先由用户在手机Chrome打开该项目测试页并保持前台，ADB转发9223；不要用其他页面或后台页冒充真机数据。可选 `--cases` 只用于明确补录；默认完整八行，没有复用跳过动作的入口。导出的 `analyze()` 可只读分析本地trace。
- Browser plugin not available；预览验证用已安装Playwright/Edge。四个版本和四个开关均加载第8周、无页面错误；noglow/noblur/nocontain的实际样式验证通过。默认预览1280×900课程表/空教室/考试与7878f07逐像素均为0差异。正式UI源码未改，不需重跑业务单测。
- 真机录制已结束，手机回到默认7878f07测试页，本次ADB转发移除；没有关闭用户浏览器或更改显示设置。
