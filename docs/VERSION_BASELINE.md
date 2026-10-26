# 正式 v14 源码基线

整理日期：2026-10-26（Asia/Tokyo）。本提交仅保存已发布功能，没有引入 Muse 或 Hark 新视觉。

- `web/index.html`、`app.mjs`、`style.css`、`timetable.mjs`、`server.py` 取自 Muse 改版前的 v14 源码备份，已按本地清单校验 SHA-256。
- app、timetable 与正式网站公共文件逐字节一致；CSS 仅 BOM/换行差异；HTML 仅 BOM/换行和 SVG 空 path 等价序列化差异。
- 课程表、考试学校适配器及对应网站副本、考试前端、同步脚本和功能测试单独归入本功能提交。
- JavaScript 功能检查包括周次计算、完整详情、周末安排、学校字符串转义、跨账号清理、迟到响应隔离和失败保留旧结果。
- `tests/timetable.test.mjs` 使用 v14 的 8 项功能测试；Hark 网格、固定色板和简称断言留在 `redesign`。
- 发布配置中的个人 Origin 沿用现有脱敏备份规则，替换为 `https://classroom.example.invalid`。此值是示例，正式部署需另行设置，不能从本仓库直接覆盖现有线上配置。
- 既有本机 master 历史含个人查询证据，不推送、不合并。本提交继承远端 main 初始记录及独立的隐私过滤基线，保留所有原记录。

账号、密码、token、学校会话、浏览器账号本、真实查询原始数据和本地备份不在仓库中。线上 v14 不变；没有执行部署。
