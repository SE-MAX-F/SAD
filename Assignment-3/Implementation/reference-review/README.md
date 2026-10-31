# 中文参考资料评注统计

## 做法与步骤

在仓库根目录安装固定版本到临时目录，再运行统计：

```powershell
python -m pip install --target tmp/assignment2-wordcount-deps jieba==0.42.1
python Assignment-3/Implementation/reference-review/count_annotations.py
```

依赖保存在已忽略的 `tmp/` 中，不提交到仓库。统计程序读取[中文评注](../../../Assignment-2/docs/references/数据与查询_参考资料评注.md)的三个正文区块，生成[完整词项与哈希记录](../../../Assignment-2/docs/references/数据与查询_评注词数.json)。

使用精确模式、关闭新词识别、无自定义词典，仅计含汉字、英文字母或数字的分词项；空白和纯标点不计。程序同时保存汉字数用于区分不同统计口径，判断区间时只用中文分词项数量。任一正文不在 200—300 项或正文数量不为三项时以失败状态退出。

这是用户选定的中文统计方式，不把它写成课程规定的中英文换算。修改正文后重新执行并核对退出状态；文件中含分词词典、正文、源文档及程序的哈希，便于识别版本变化。
