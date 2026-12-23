# Q02 预检失败记录 · 97 条方案覆盖查询方向

2026 年 12 月 23 日，Windows 本机回环查询进程读取 100 条收录方案，其中 97 条覆盖嘉定至四平。并发实验前，按[固定算例](../../../Implementation/query-design/data/expected/01-timetable-cross-campus.json)直接向 Express 的 `POST /api/v1/queries` 发出一次查询。

## 当时的终端输出

HTTP 探针读取实际响应，打印状态码、响应字节数、业务状态和结果条数。以下为测试时留下的响应摘要。

```text
{
  status: 200,
  size: 1038,
  state: 'service_failed',
  count: 0,
  candidates: 0
}
```

同一测试实例处理这条预检后打印的 Express 日志。

```text
查询服务失败（calculation，ERR_CHILD_PROCESS_STDIO_MAXBUFFER）
```

HTTP 状态码为 200，业务状态为 `service_failed`，该次查询未返回方案。随后模拟器预检也在现场显示失败，模拟器的原始响应未单独保存。上述摘录来自当时的本机 HTTP 探针与服务终端。

## 实现依据

[查询服务](../../../Implementation/server/query.js)通过 `execFile` 调用 Python，`maxBuffer` 默认设置为 `1024 * 1024` 字节（1 MiB）。达到输出缓冲限制后，查询处理返回 `service_failed`。响应摘要中的 1,038 字节是发给客户端的失败响应大小。这次预检单列，25 条覆盖同方向的正式测量见 [Q02 补测](Q02.md)。
