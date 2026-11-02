# Hark2 P4 / P5：准备完成，真机待测

规范：[Issue #1 6580439365](https://github.com/Qiubai10086/-/issues/1#issuecomment-6580439365)；开工引用 [6580543698](https://github.com/Qiubai10086/-/issues/1#issuecomment-6580543698)。已同步计划 `dde10e2efc225005bb834c13b93e106614361c97`。

用户明确回复“先准备，稍后再用手机”，因此本轮只准备工具和电脑验证，**没有新真机数字，没有操作手机，也没有更改刷新率设置**。P4/P5未完成测量，不是通过回执。正式 `web/` 未改，不合并、不发布、v14不动；Q不开始。后续找到原因也只提方案，须经Hark2确认后实施。

## 已准备

- `/perf/control`：独立白底页面，仅黑色方块的translateX和原生纵向列表，没有项目样式、玻璃、光晕、API或学校数据。动画4次来回、8段，每段600ms线性平移+730ms等待；滚动与P1一样，12步/600ms目标、停130ms、抬起后600ms等待，3上3下。无参数时对照页不自行播放。
- `7878f07` 的 `?perf=jsheader`：仅预览将JS的滚动驱动特性探测置为false，同时取消表头CSS动画，让现有 `syncMobilePage` JS回退接管。没有写另一套同步算法。
- `?perf=nohighlight`：仅预览停用 `.mobile-room-pages` 上F8的pointerdown `stopRoomJump`监听，并将高亮框动画时长归零，使其在绘制前清理。保留scroll监听和其他控件。普通手动横滑原本不创建高亮框；该开关用于区分F8相关处理，**不是可直接采用的正式修复**（中断程序跳转的监听有正常用途）。
- 测量脚本沿用P1的 `analyze()`，增加control、两开关、`--sections`单段选择和 `--setting`标签。未改计帧公式或trace类别。每格保留BeginFrame中位间隔、呈现率、连续掉帧、GPU/raster任务等原始指标。

计数说明：分母是PipelineReporter去重后的期望更新帧，不是自行用“120×秒数”推算。接近50%不能单独证明浏览器被限制60Hz；P4须结合对照页、两种系统设置与BeginFrame间隔再判断。

## 电脑验证（非真机性能）

Browser plugin not available，使用已安装Playwright/Edge：

- 对照页4次动画来回约10.75秒，最终translateX归零；可信触控让原生列表scrollTop增加201px，80个条目正常，无项目CSS导入、无页面错误。
- 默认模式：CSS timeline生效，scroll和pointerdown监听均在，高亮1520ms。
- jsheader：CSS动画/timeline取消，JS inline transform=-356px对应scrollLeft=356px，表头误差0px。
- nohighlight：scroll监听仍在，F8 pointerdown监听不注册；跳转后高亮时长0，框和目标列标记清理，其他功能仍可操作。
- 默认1280×900课程表/空教室/考试与上轮预览逐像素均为0差异。JS语法检查通过；正式UI和业务未改，未重跑业务测试。

## 待手机可用后的顺序

1. 用户保持当前设置，Chrome前台打开现有测试页。先测当前设置的control两段和7878f07四段；再测同设置下的d008e2a、7878f07、jsheader、nohighlight教室单段。P5使用本批相同起点/设置的基线，上轮37.83%仅作历史参考，不把不同预热或设置的行直接相减。
2. 第一轮完成后，再请用户手动进入“设置→显示与亮度→屏幕刷新率”，选择“高/120Hz”；若有按应用设置，让Chrome选120Hz。记录实际设置标签，回到Chrome。助手不自行改系统显示偏好。
3. 重测control两段和7878f07四段，`--setting high-120`。各case前后读取系统模式；报告两种设置的BeginFrame中位间隔和呈现率。若选项不可用/已是高档，如实记录，不虚构第二档或结果。
4. P4/P5实际测完，在Issue逐条回执；P5原因有证据后先提方案，等待Hark2确认。Hark2复核P4/P5之前，Q保持暂停。

示例（先由用户明确手机可占用，再转发9223；ADB路径/序号使用当前实际设备）：

```powershell
node tools/measure-preview-performance.cjs --base https://mysql-tricks-shift-containing.trycloudflare.com --out .local/artifacts/hark2-p4-current --adb <adb绝对路径> --serial <设备序号> --cases control,7878f07 --setting current
node tools/measure-preview-performance.cjs --base https://mysql-tricks-shift-containing.trycloudflare.com --out .local/artifacts/hark2-p5-current --adb <adb绝对路径> --serial <设备序号> --cases d008e2a,7878f07,jsheader,nohighlight --sections classrooms --setting current
# 用户手动切高档并回Chrome后，才运行：
node tools/measure-preview-performance.cjs --base https://mysql-tricks-shift-containing.trycloudflare.com --out .local/artifacts/hark2-p4-high --adb <adb绝对路径> --serial <设备序号> --cases control,7878f07 --setting high-120
```
