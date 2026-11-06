# T 离线区间忙碌时间（6661340363）

**当前状态：Hark2已在6680238462确认T整轮验收通过。** 绝对7ms门槛撤销，两项相对偏差裁为噪声，raster不纳入判定。完整依据及非阻塞后续见[ACCEPTANCE.md](ACCEPTANCE.md)。下文保留原统计和旧规则结果，不能将历史“超线/不可测”视为当前未验收。

2026-11-06。仅离线读取30f2e29698e42d5f1d6ff6ea5b37dc14cd4bc6cd那轮的正式trace：14项，基线d564365与新版485d4a5各3次，共84份。没有重录、没有手机/浏览器/学校接口调用，没有修改UI、动效或60Hz的R与暂行通过结论。

**历史结果（6661340363旧规则）：14项因raster完整顶层任务覆盖不足而不可测。各项基线/新版的整组可测覆盖率均为0%（逐次值见JSON overallCoveragePercent），其他已可测线程共37项线程检查超出当时门槛。** 这些原值保留；6680238462已撤销绝对门槛并排除raster，作出整轮通过裁定。

## 精确定义与局限

- 按renderer进程Graphics.Pipeline的STEP_RECEIVE_BEGIN_FRAME实际时间戳排序去重，形成相邻[t_i,t_i+1)。不按16.67ms另造网格，也不因frame_sequence跳号而凭空补区间或判trace丢失；跳号仅列诊断。实际区间时长p50/p95/max逐次保存在JSON，部分间隔明显长于16.67ms。
- 使用原h2-p-start/end脚本测量窗，不使用预热/数据加载及trace窗外区间。它包含手势后的600ms settle、切标签后的等待等；原记录没有每次active gesture/animation单独起止标记，**不能称为严格active-only窗口**。本报告明确保留该限制，未自行猜窗口或重录。
- 首尾被标记窗截断的候选区间计不可测；完整落在窗内的相邻区间才入统计。分母是实际候选区间数，首尾缺少边界时保留截断占位，不静默丢掉。BeginFrame序号跳跃不等同采集丢失；现有证据不能证明所有未标记的数据丢失均不存在。
- 每线程只取已记录的RunTask/ThreadControllerImpl::RunTask完整墙钟，先合并重叠/嵌套，再与区间求交；跨区间按边界裁切。wall duration包含该任务期间的抢占/等待，并非CPU运行时间。
- renderer主线程及compositor分别统计；GPU按在GPU进程实际执行Scheduler::RunTask的具体线程分别统计，本数据为CrGpuMain与CompositorGpuThread，不以两者总并集替代各自门槛。
- raster逐worker求并集，再跨worker求并集作正式判定值；逐worker忙碌之和只作参考。**84份记录的这些worker均没有完整RunTask外层**，所以正式raster p50/p95/max为null、可测覆盖率0%，并集及总和不以缺失补0。
- JSON另附raster所有已记录X片段的union/sum统计，包含RasterizerTaskImpl、任务集收尾及背景GC等，嵌套不重计。这只是**可观测下界、非保守上界**，明确不参加判定。
- 每个完整区间先算忙碌ms，nearest-rank求p50/p95/max；各指标再取3次中位并列极差。判定用未舍入数：新版p95≤7ms，且(new−base)≤max(base×10%,0.3ms)。逐次覆盖不足95%或线程/完整任务外层缺失，标不可测。
- 本口径只衡量该观测范围下的吞吐余量，**不衡量端到端延迟，也不证明真实120Hz结果**。旧6661057499同帧关键路径已作废为不可测，criticalPath保留null，没有用近似链套7ms门槛。

## 新版p95中位（ms）与覆盖

下表每个线程格只显示p95中位；基线、新版p50/p95/max及各自3次极差、逐次覆盖与门槛在[thread-summary.csv](thread-summary.csv)逐线程列齐，原始逐次脱敏统计在[metrics.json](metrics.json)。

| 项目 | 主线程 | compositor | CrGpuMain | CompositorGpuThread | raster并集 | 非raster覆盖最小%（基/新） | 超线线程数 |
|---|---:|---:|---:|---:|---|---:|---:|
| dark-clear-week | 15.8920 | 5.0560 | 6.9790 | 8.1850 | 不可测（0%） | 99.7046 / 99.7080 | 3 |
| dark-clear-sheet | 11.8310 | 5.4480 | 9.7750 | 9.8580 | 不可测（0%） | 99.5781 / 99.5816 | 3 |
| dark-clear-classrooms | 11.8680 | 5.4180 | 5.7010 | 5.8900 | 不可测（0%） | 99.5868 / 99.6016 | 1 |
| dark-clear-exams | 16.0520 | 5.8570 | 13.6280 | 9.9800 | 不可测（0%） | 99.2248 / 99.2095 | 3 |
| dark-clear-slider | 16.1170 | 6.5080 | 16.4570 | 11.4540 | 不可测（0%） | 99.7257 / 99.7257 | 3 |
| light-clear-week | 15.7000 | 4.5590 | 7.4170 | 7.8110 | 不可测（0%） | 99.7131 / 99.7085 | 3 |
| light-clear-sheet | 12.6810 | 5.3660 | 10.6650 | 9.9710 | 不可测（0%） | 99.5842 / 99.5893 | 3 |
| light-clear-classrooms | 11.9540 | 5.2670 | 5.7550 | 5.8040 | 不可测（0%） | 99.5951 / 99.6000 | 1 |
| light-clear-exams | 15.9800 | 5.6470 | 12.1040 | 10.7350 | 不可测（0%） | 99.2095 / 99.2218 | 3 |
| light-clear-slider | 16.4780 | 4.8800 | 16.0190 | 8.9200 | 不可测（0%） | 99.7187 / 99.7260 | 3 |
| dark-frosted-week | 15.7520 | 4.5650 | 6.7860 | 8.0060 | 不可测（0%） | 99.7059 / 99.7106 | 2 |
| dark-frosted-sheet | 12.5290 | 5.0780 | 10.2480 | 10.0640 | 不可测（0%） | 99.5763 / 99.5807 | 3 |
| light-frosted-week | 15.6640 | 4.5760 | 8.6930 | 7.9810 | 不可测（0%） | 99.7041 / 99.7063 | 3 |
| light-frosted-sheet | 12.1930 | 5.5560 | 10.3920 | 9.8910 | 不可测（0%） | 99.5745 / 99.5816 | 3 |

## 超线逐条

下列均为当时按未舍入数得到的旧规则结果；绝对7ms门槛现已撤销，两条相对超额已由Hark2裁为噪声。不据此修改UI或归因为某一视觉效果。基线本身也有超过7ms的情况。

| 项目 | 线程 | 基线p95 | 新p95 | 增量ms | 允许增量ms | 超出规则 |
|---|---|---:|---:|---:|---:|---|
| dark-clear-week | GPU CrGpuMain | 6.3290 | 6.9790 | +0.6500 | 0.6329 | 相对增幅 |
| dark-clear-week | GPU CompositorGpuThread | 8.0780 | 8.1850 | +0.1070 | 0.8078 | 绝对7ms |
| dark-clear-week | 主线程 | 15.7440 | 15.8920 | +0.1480 | 1.5744 | 绝对7ms |
| dark-clear-sheet | 主线程 | 12.7250 | 11.8310 | -0.8940 | 1.2725 | 绝对7ms |
| dark-clear-sheet | GPU CompositorGpuThread | 10.2190 | 9.8580 | -0.3610 | 1.0219 | 绝对7ms |
| dark-clear-sheet | GPU CrGpuMain | 10.5780 | 9.7750 | -0.8030 | 1.0578 | 绝对7ms |
| dark-clear-classrooms | 主线程 | 12.1310 | 11.8680 | -0.2630 | 1.2131 | 绝对7ms |
| dark-clear-exams | 主线程 | 15.7910 | 16.0520 | +0.2610 | 1.5791 | 绝对7ms |
| dark-clear-exams | GPU CompositorGpuThread | 10.0130 | 9.9800 | -0.0330 | 1.0013 | 绝对7ms |
| dark-clear-exams | GPU CrGpuMain | 12.6420 | 13.6280 | +0.9860 | 1.2642 | 绝对7ms |
| dark-clear-slider | 主线程 | 16.1850 | 16.1170 | -0.0680 | 1.6185 | 绝对7ms |
| dark-clear-slider | GPU CrGpuMain | 16.2360 | 16.4570 | +0.2210 | 1.6236 | 绝对7ms |
| dark-clear-slider | GPU CompositorGpuThread | 11.3240 | 11.4540 | +0.1300 | 1.1324 | 绝对7ms |
| light-clear-week | 主线程 | 15.7930 | 15.7000 | -0.0930 | 1.5793 | 绝对7ms |
| light-clear-week | GPU CompositorGpuThread | 8.0520 | 7.8110 | -0.2410 | 0.8052 | 绝对7ms |
| light-clear-week | GPU CrGpuMain | 7.7030 | 7.4170 | -0.2860 | 0.7703 | 绝对7ms |
| light-clear-sheet | 主线程 | 12.1700 | 12.6810 | +0.5110 | 1.2170 | 绝对7ms |
| light-clear-sheet | GPU CompositorGpuThread | 10.8180 | 9.9710 | -0.8470 | 1.0818 | 绝对7ms |
| light-clear-sheet | GPU CrGpuMain | 10.8060 | 10.6650 | -0.1410 | 1.0806 | 绝对7ms |
| light-clear-classrooms | 主线程 | 12.0350 | 11.9540 | -0.0810 | 1.2035 | 绝对7ms |
| light-clear-exams | 主线程 | 15.8740 | 15.9800 | +0.1060 | 1.5874 | 绝对7ms |
| light-clear-exams | GPU CompositorGpuThread | 10.7420 | 10.7350 | -0.0070 | 1.0742 | 绝对7ms |
| light-clear-exams | GPU CrGpuMain | 13.6460 | 12.1040 | -1.5420 | 1.3646 | 绝对7ms |
| light-clear-slider | 主线程 | 16.3620 | 16.4780 | +0.1160 | 1.6362 | 绝对7ms |
| light-clear-slider | GPU CrGpuMain | 16.3010 | 16.0190 | -0.2820 | 1.6301 | 绝对7ms |
| light-clear-slider | GPU CompositorGpuThread | 10.5460 | 8.9200 | -1.6260 | 1.0546 | 绝对7ms |
| dark-frosted-week | 主线程 | 15.5390 | 15.7520 | +0.2130 | 1.5539 | 绝对7ms |
| dark-frosted-week | GPU CompositorGpuThread | 7.9020 | 8.0060 | +0.1040 | 0.7902 | 绝对7ms |
| dark-frosted-sheet | 主线程 | 12.0140 | 12.5290 | +0.5150 | 1.2014 | 绝对7ms |
| dark-frosted-sheet | GPU CompositorGpuThread | 9.9820 | 10.0640 | +0.0820 | 0.9982 | 绝对7ms |
| dark-frosted-sheet | GPU CrGpuMain | 10.3020 | 10.2480 | -0.0540 | 1.0302 | 绝对7ms |
| light-frosted-week | 主线程 | 15.6870 | 15.6640 | -0.0230 | 1.5687 | 绝对7ms |
| light-frosted-week | GPU CompositorGpuThread | 8.3640 | 7.9810 | -0.3830 | 0.8364 | 绝对7ms |
| light-frosted-week | GPU CrGpuMain | 7.8470 | 8.6930 | +0.8460 | 0.7847 | 绝对7ms,相对增幅 |
| light-frosted-sheet | 主线程 | 11.4210 | 12.1930 | +0.7720 | 1.1421 | 绝对7ms |
| light-frosted-sheet | GPU CompositorGpuThread | 10.3600 | 9.8910 | -0.4690 | 1.0360 | 绝对7ms |
| light-frosted-sheet | GPU CrGpuMain | 11.0200 | 10.3920 | -0.6280 | 1.1020 | 绝对7ms |

## 栅格可观测参考（不判定）

下表是所有已记录worker X片段的区间union/sum p95中位，均不是完整线程忙碌。不得拿这些数替代上面的“不可测”。p50/max/极差及三次原值在JSON同名referenceOnly/rasterEvidence字段。

| 项目 | 基线union p95 | 新union p95 | 基线sum p95 | 新sum p95 |
|---|---:|---:|---:|---:|
| dark-clear-week | 1.1060 | 1.1420 | 1.1060 | 1.1420 |
| dark-clear-sheet | 1.4170 | 1.3010 | 1.4170 | 1.3010 |
| dark-clear-classrooms | 1.1260 | 1.1160 | 1.1260 | 1.1660 |
| dark-clear-exams | 2.3830 | 2.2700 | 2.3830 | 2.2700 |
| dark-clear-slider | 2.4110 | 2.3940 | 2.4110 | 2.3940 |
| light-clear-week | 1.1030 | 0.9770 | 1.2690 | 0.9770 |
| light-clear-sheet | 1.3000 | 1.3860 | 1.3000 | 1.3860 |
| light-clear-classrooms | 1.3960 | 1.0980 | 1.3960 | 1.0980 |
| light-clear-exams | 2.6660 | 2.5560 | 2.6660 | 2.5560 |
| light-clear-slider | 2.2410 | 1.9460 | 2.2410 | 2.0100 |
| dark-frosted-week | 0.9180 | 1.0410 | 0.9240 | 1.0410 |
| dark-frosted-sheet | 1.3300 | 1.3230 | 1.3300 | 1.3300 |
| light-frosted-week | 1.1380 | 1.0260 | 1.1380 | 1.0570 |
| light-frosted-sheet | 1.4570 | 1.3580 | 1.4570 | 1.3580 |

## 复现与边界

```powershell
node --test tests/offline-busy.test.cjs
node tools/measure-offline-busy.cjs
```

脚本只读已有正式trace，公开输出只含脱敏统计，无raw事件、时间线绝对时间、线程ID、私人URL或会话。原始trace保留.local，旧不可用口径的诊断草稿也只在.local，不作为正式证据。必要的独立复核确认了任务去重/跨边界裁切、raster未知不补0、逐GPU线程判定；并纠正了把序号跳跃误当丢失的草稿规则，最终已按实际时间戳重算。五项边界测试通过。

没有任何手机操作；用户已明确需等明天再次说方便才可操作手机，仍需遵守。120Hz真机复测仅为非阻塞后续：等Chrome/系统更新后BeginFrame自然≤9ms，再按6660765399补，不另找绕路。

Hark2已按6680238462确认T整轮验收通过；原始统计保留，验收依据见ACCEPTANCE.md。本轮不再操作手机或修改工具，等待用户决定下一步。没有合并main、没有发布，v14不动。
