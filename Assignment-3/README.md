# Assignment 3 — 设计优化与实现

## 报告与演示

[最终报告 PDF](Submission/第7组_济时出发_系统实现与评估报告.pdf) · [课堂汇报 PPT](Submission/第7组_济时出发_系统分析与设计期末汇报.pptx) · [演示视频 MP4](Submission/济时出发_演示视频.mp4)

按[交付清单](Submission/README.md)查阅九项交付要求对应的报告页码、架构图和实验记录。课堂反馈与处理结果见报告目录后的第 II 至 III 页。

## 运行原型

首次运行按 [Windows 运行说明](Implementation/demo/README.md)启动。没有微信开发者工具或 API 密钥时，可直接[查询固定班次](Implementation/demo/README.md#不用微信也能核对查询)，再用网页提交反馈、试算并发布。

[完整体验指南](../济时出发_完整体验指南.md) · [实现与接口](Implementation/README.md) · [独立复现记录](Reports/SE-MAX-F/独立复现记录.md) · [课堂反馈](Feedback.md)

## 课程要求

任务书列出九项交付制品及课堂展示要求。详见[中文翻译](docs/System%20Analysis%20%26%20Design%20Assignment_3_中文翻译.md)和[英文原文](docs/System%20Analysis%20%26%20Design%20Assignment_3.pdf)。

| 项目 | 时间与要求 |
| --- | --- |
| 课堂汇报与演示 | 第 15 或第 16 周，具体场次由 Canvas 公布。每组 12 分钟，含问答，全体成员到场。 |
| 幻灯片和演示视频 | 本组展示开始前上传至 Canvas。 |
| 最终提交 | 2027 年 1 月 1 日 19:00 前，将九项交付制品提交至 Canvas。 |

## 已明确的期末演示原则

依据负责人转述的教师答复，记录见 [F-001](../Assignment-1/Feedback.md#f-001小程序定位与期末演示)：

- 保留微信小程序定位，考虑目标用户的使用场景与习惯。
- 期末不要求完成小程序生产部署；应基于关键设计决策实现关键组件或功能，展示真实进展、验证结论及距离生产环境的差距。
- 微信开发约束、不同前端的效果与性能差异，以及从开发到生产的发布过程都属于设计考虑范围。
- 不能简单开发一个 Web 应用替代小程序验证；共享后台与其他环境中的组件验证需说明适用范围和未验证部分。

产品形态与需求见[作业 1 SRS](../Assignment-1/SRS/济时出发_SRS.md)。本阶段依据[作业 2 系统设计总稿](../Assignment-2/济时出发_系统设计.md)中的架构、模型、接口和关键决策开展实现，通过原型和概念验证检验并完善设计。

现有页面原型、独立接口试验与完整系统实现分别记录。报告说明各项设计问题、验证方法、实际结果和下一步生产准备工作。

## 目录

- [Implementation](Implementation/README.md)：应用代码、测试、依赖和运行配置。
- [Reports](Reports/README.md)：设计优化、测试与演示报告。
- [Submission](Submission/README.md)：正式成果与交付清单。
