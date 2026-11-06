# 第三阶段小字对比度证据

## 结论

**验收清单第 5 条：未通过。** 在最终桌面登录截图中，空白“教务密码”输入框处于聚焦状态，占位文字使用 `rgba(237,234,229,.58)`，邻近干净背景为 RGB **(75,57,45)**，合成后对比度为 **4.235760:1**，低于 4.5:1。

这是实际截图中的聚焦状态证据，不是把三个光晕同时最大叠加的保守模型当作实际失败。未改源码、固定色值或透明度。

其它已采样画面：

- 桌面课程块教室/教师 `.65`：本次样点最小 **4.696049:1**。
- 桌面状态/周日期 `.58`：本次样点最小 **4.791454:1**。
- 手机登录失效画面的占位字 `.58`：本次样点最小 **5.530318:1**。
- 桌面未聚焦输入行占位字 `.58`：约 **4.512814:1**。数值过线但 JPEG 误差余量小，不据此声称稳健覆盖所有状态。

## 方法

1. 读取本目录的三张脱敏 JPEG 截图。图像 SHA-256、全部坐标、3×3 区域 RGB 中值和通道范围记录在 [contrast-samples.json](contrast-samples.json)。图像若被重拍，先核对散列再复用点位。
2. 在文字旁的干净背景取 3×3 区域中值，避开字形抗锯齿、边框、网格线和按钮。课程块包含底边上 5px 的干净点，以及同一色块小字附近的干净点。状态点位位于左侧 `#timetable-summary` 区域附近。样点的通道范围也保留，方便发现误采字形。
3. 前景取代码的 CSS 色，不从截图里的抗锯齿字形估计前景：主 RGB 为 `(237,234,229)`，小字 alpha 为 `.58`、`.65` 或 `.70`。先按 `F = alpha × T + (1-alpha) × B` 得到合成后的文字 RGB。
4. 每个 sRGB 通道先除以 255；若 `c <= 0.04045`，线性值为 `c/12.92`，否则为 `((c+0.055)/1.055)^2.4`。相对亮度为 `L = 0.2126R + 0.7152G + 0.0722B`；对比度为 `(L较亮+0.05)/(L较暗+0.05)`。判断使用未四舍五入的数值，表中只为阅读显示六位小数。

[W3C 的对比度说明](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)明确将占位文字计入对比度要求；普通小字至少 4.5:1，不能把 4.499:1 四舍五入为通过。

## 失败点与建议

- 图像：[login-desktop-1280x900.jpg](login-desktop-1280x900.jpg)。
- 目标：第三行教务密码输入框的空白占位文字。截图中的聚焦边框及 `.x-fr:focus-within` 背景可见。
- 干净背景中心 `(550,422)`，3×3 中值 `(75,57,45)`，三通道范围均为 0；此点位于输入框内、文字末尾右侧，未采到白色焦点边框或字形。
- `alpha=.58` 时合成文字为 `(168.96,159.66,151.72)`，计算结果 `4.235760:1`。
- 保持这个背景不变，至少约 **alpha .609234** 才到 4.5:1；**.62** 可提供一些余量。这只是交 Hark 判断的最小调整建议，**没有实施**。也可由 Hark决定聚焦背景方案，不能自行把已定版 token 换掉。

## 全部采样点

| 图像 | 点位名称 | 中心坐标 | 背景 RGB 中值 | CSS alpha | 对比度 | 本点结果 |
|---|---|---|---|---|---|---|
| `desktop-timetable-1280x900.jpg` | `course-col1-bottom196` | (528, 191) | 84, 58, 45 | 0.65 | 4.701022:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col2-bottom196` | (679, 191) | 69, 57, 45 | 0.65 | 4.979765:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-bottom196` | (981, 191) | 56, 47, 38 | 0.65 | 5.588073:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col2-bottom308` | (679, 303) | 78, 54, 44 | 0.65 | 4.945116:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col3-bottom308` | (830, 303) | 49, 54, 50 | 0.65 | 5.347859:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-bottom308` | (981, 303) | 59, 50, 43 | 0.65 | 5.408872:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col5-bottom308` | (1132, 303) | 49, 50, 44 | 0.65 | 5.540829:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col3-bottom440` | (830, 435) | 61, 50, 56 | 0.65 | 5.328297:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-bottom440` | (981, 435) | 54, 55, 50 | 0.65 | 5.247872:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col1-bottom552` | (528, 547) | 80, 59, 55 | 0.65 | 4.705934:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col2-bottom684` | (679, 679) | 57, 55, 60 | 0.65 | 5.169246:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col3-bottom684` | (830, 679) | 62, 53, 54 | 0.65 | 5.207000:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-bottom684` | (981, 679) | 56, 53, 62 | 0.65 | 5.252054:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col1-near-smalltext-y136` | (587, 136) | 77, 55, 44 | 0.65 | 4.927447:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col2-near-smalltext-y136` | (738, 136) | 60, 51, 42 | 0.65 | 5.357504:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-near-smalltext-y136` | (1041, 136) | 54, 46, 35 | 0.65 | 5.666242:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col2-near-smalltext-y249` | (738, 249) | 67, 50, 43 | 0.65 | 5.281861:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col3-near-smalltext-y249` | (890, 249) | 47, 52, 48 | 0.65 | 5.463598:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-near-smalltext-y249` | (1041, 249) | 56, 49, 41 | 0.65 | 5.499144:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col5-near-smalltext-y249` | (1191, 249) | 45, 48, 41 | 0.65 | 5.683691:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col3-near-smalltext-y395` | (890, 395) | 59, 49, 57 | 0.65 | 5.391387:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-near-smalltext-y379` | (1041, 379) | 53, 53, 53 | 0.65 | 5.331379:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col1-near-smalltext-y511` | (587, 511) | 80, 59, 58 | 0.65 | 4.696049:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col2-near-smalltext-y625` | (738, 625) | 59, 54, 58 | 0.65 | 5.192387:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col3-near-smalltext-y625` | (890, 625) | 63, 54, 57 | 0.65 | 5.141498:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `course-col4-near-smalltext-y625` | (1041, 625) | 58, 51, 58 | 0.65 | 5.323870:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `status-left-clean` | (76, 280) | 67, 40, 21 | 0.58 | 4.846308:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `status-right-clean` | (340, 290) | 65, 43, 30 | 0.58 | 4.791454:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `status-bottom-clean` | (220, 303) | 65, 42, 26 | 0.58 | 4.822792:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `week-range-clean` | (270, 190) | 64, 41, 27 | 0.58 | 4.862682:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `weekend-date-clean` | (300, 423) | 65, 43, 30 | 0.58 | 4.791454:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `header-link-clean` | (320, 65) | 85, 58, 39 | 0.70 | 5.169890:1 | 采样通过 |
| `desktop-timetable-1280x900.jpg` | `footer-clean` | (900, 843) | 55, 39, 39 | 0.58 | 5.019970:1 | 采样通过 |
| `state-auth-expired-390x844.jpg` | `account-placeholder-clean` | (155, 341) | 36, 28, 25 | 0.58 | 5.535809:1 | 采样通过 |
| `state-auth-expired-390x844.jpg` | `vpn-placeholder-clean` | (170, 415) | 36, 28, 26 | 0.58 | 5.533973:1 | 采样通过 |
| `state-auth-expired-390x844.jpg` | `school-placeholder-clean` | (170, 491) | 34, 29, 26 | 0.58 | 5.530318:1 | 采样通过 |
| `state-auth-expired-390x844.jpg` | `password-help-clean` | (250, 534) | 28, 20, 17 | 0.58 | 5.751105:1 | 采样通过 |
| `state-auth-expired-390x844.jpg` | `privacy-link-clean` | (270, 724) | 25, 23, 24 | 0.70 | 7.773637:1 | 采样通过 |
| `login-desktop-1280x900.jpg` | `account-placeholder-background` | (500, 270) | 70, 50, 39 | 0.58 | 4.512814:1 | 数值过线，贴线待核实 |
| `login-desktop-1280x900.jpg` | `vpn-placeholder-background` | (550, 346) | 70, 50, 39 | 0.58 | 4.512814:1 | 数值过线，贴线待核实 |
| `login-desktop-1280x900.jpg` | `school-placeholder-background` | (550, 422) | 75, 57, 45 | 0.58 | 4.235760:1 | 未通过 |
| `login-desktop-1280x900.jpg` | `group-help-background` | (620, 466) | 60, 41, 27 | 0.58 | 4.921803:1 | 采样通过 |

## 范围与局限

- 本证据仅覆盖列出的最终页面、状态、尺寸与点位，不能声称任意数据、任意滚动位置、任意设备的全局对比度均已通过。
- 浏览器截图为 JPEG，存在有损量化；接近 4.5 的结果应保留待核实标记。上述聚焦失败约 4.236，具有明确差距，不能因未聚焦状态约 4.513 而忽略它。
- 采样前景按 CSS alpha 合成，未把抗锯齿灰像素误当作 CSS 前景。不同浏览器、色彩管理和实际合成仍可能带来差异。
- 三光晕独立取最大 alpha 的理论模型仅用于寻找风险，不用于替代这些实际采样结论。
- 未操控手机、未读取账号/密码/学校会话、未安装依赖、未改任何源码色值。
