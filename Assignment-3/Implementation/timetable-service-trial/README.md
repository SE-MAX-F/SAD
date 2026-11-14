# 开放平台课表接口历史请求记录

本记录对应此前调研的开放平台路线。当前设计采用用户登录 1 系统后导入课表，以下实际响应仅作为历史记录保留。

## 本次请求

2026-11-14 23:13:17（上海时间），向 `https://api.tongji.edu.cn/v1/rt/onetongji/student_timetable` 发出一次 GET，不带访问令牌、学号或学期参数。

实际响应：**HTTP 401，正文为空，耗时 93 毫秒。** 这是一条未认证请求记录，不是课表数据读取结果。[原始记录](runs/20261114-231317-292297/response.json)

同目录另一份记录是此前被本机网络沙箱阻止的尝试，未取得服务器响应；两者分开保存。

## 复现方式

在仓库根目录运行：

```powershell
python Assignment-3/Implementation/timetable-service-trial/probe_public_endpoint.py
```

程序使用 Python 标准库，发送一次请求，等待上限为 15 秒，不自动重试或跟随重定向。每次新建记录目录，只保存状态、公开错误字段及响应摘要，不保存令牌、课程或个人字段。

## 接入依据

- [学生学期课表接口](https://api.tongji.edu.cn/docs/interface/teaching_management_data/educational_administration_data/teach_timetable/v1_rt_onetongji_student_timetable)：官方 GET 地址和参数。
- [学生申请指南](https://api.tongji.edu.cn/docs/intro/apply/student_apply)：学生组织通过指导教师申请。
- [授权码模式](https://api.tongji.edu.cn/docs/intro/develop/authentication_code)：正式接入的用户授权与令牌流程。

当前方案见[课表适配设计](../../../Assignment-2/课表适配设计.md)，已有合成数据转换见[课表字段转换试验](../timetable-mapping/README.md)。
