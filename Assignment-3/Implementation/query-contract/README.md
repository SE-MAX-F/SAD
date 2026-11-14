# 查询交换样例核对

## 运行步骤

本目录配合[查询输入与结果约定](../../../Assignment-2/Interfaces/查询输入与结果约定.md)，检查设计样例的关联与状态，不启动网络服务。

在仓库根目录使用 Python 标准库执行：

```powershell
python Assignment-3/Implementation/query-contract/build_examples.py
python Assignment-3/Implementation/query-contract/check_contract.py
```

先运行 `query-design/check_examples.py` 更新计算记录。第一步从该计算记录构建 15 组交换样例并写入 `Assignment-2/Interfaces/query-examples.json`；第二步校验样例、3 组上下文及 12 组注入错配，输出本目录的 `contract-checks.json`。修改样例设计时同步生成文件与说明，不只手改生成后的 JSON。

## 结果与范围

已执行 30 项检查，全部通过。记录保存运行时间、逐项结果及样例、生成程序、校验程序和输入计算记录的 SHA-256。源文件变化后需重新执行，失败退出不能沿用旧通过记录。

检查的是本地样例之间的关系和关键语义，不是覆盖任意输入的生产校验器或完整 JSON Schema；未实现 HTTP 路由、真实资料读取、定位授权、页面状态机、模型或地图调用。异常样例通过 `data_setup` 明确构造条件，不能记为实际服务故障注入结果。
