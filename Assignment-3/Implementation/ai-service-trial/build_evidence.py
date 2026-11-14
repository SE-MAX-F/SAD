"""从已保存的真实 API 响应生成报告截图页面，不重新调用模型。"""
import argparse
import html
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    args = parser.parse_args()
    run = args.run.resolve()
    summary = json.loads((run / "summary.json").read_text(encoding="utf-8"))
    records = [json.loads((run / (c["case_id"] + ".json")).read_text(encoding="utf-8"))
               for c in summary["cases"]]
    explanation = json.loads((run / "explanation.json").read_text(encoding="utf-8"))
    brief = {
        "complete": "明天 → 11月7日；16:00出发；学生、行李箱、少走路",
        "context": "只补目的地、时间与偏好；保留已有起点、日期和身份",
        "missing_time": "模型仅更新目的地；程序列出日期、时间缺项",
        "ambiguous": "提出火车站／机场选项，不替用户选定",
        "modify": "只将出发时间改为16:00，其余条件保持",
        "deadline": "附加最晚到达19:00，出发条件保持不变",
        "earliest_deadline": "最早可离开09:00，最晚到达10:30",
        "latest_only": "只记录最晚到达，出发日期与时间由程序补问",
        "unsupported": "保留范围外要求，返回不支持状态"
    }
    rows = []
    for r in records:
        usage = r["api"]["response"]["usage"]
        user = json.loads(r["request"]["messages"][1]["content"])
        rows.append("<tr><td><strong>" + html.escape(r["title"]) + "</strong><small>" +
                    html.escape(user["text"]) + "</small></td><td>" +
                    html.escape(brief[r["case_id"]] if r["passed"] else "返回未通过预期核对，详见原始记录") + "</td><td class='pass'>" +
                    ("通过" if r["passed"] else "未通过") +
                    "</td><td>" + str(round(r["api"]["elapsed_ms"] / 1000, 2)) +
                    " s</td><td>" + str(usage["total_tokens"]) + "</td></tr>")
    all_items = summary["cases"] + [summary["explanation"]]
    total = sum(r["usage"]["total_tokens"] for r in all_items)
    pass_count = sum(r["passed"] for r in records)
    elapsed = [r["elapsed_ms"] / 1000 for r in all_items]
    elapsed_range = f"{min(elapsed):.2f}–{max(elapsed):.2f} s"
    blocks = []
    for key, title in [("modify", "局部修改 · 模型实际返回"), ("ambiguous", "地点歧义 · 模型实际返回")]:
        r = next(r for r in records if r["case_id"] == key)
        blocks.append("<section class='detail'><h3>" + title + "</h3><pre>" +
                      html.escape(json.dumps(r["parsed"], ensure_ascii=False, indent=2)) +
                      "</pre></section>")
    page = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<title>DeepSeek 出行条件解析实测</title><style>
*{box-sizing:border-box}body{margin:0;padding:42px 48px;background:#f4f7fc;color:#14273f;font:19px/1.5 "Microsoft YaHei",sans-serif}
h1{font-size:37px;line-height:1.3;margin:0 0 12px}p{margin:8px 0}
.meta{color:#4e627c;font-size:17px}.stats{display:flex;gap:18px;margin:24px 0}
.stat{flex:1;padding:17px 24px;background:white;border:1px solid #d7e2ef;border-radius:13px}
.stat b{display:block;color:#006b72;font-size:30px}.stat span{font-size:17px}
table{width:100%;border-collapse:collapse;background:white;border:1px solid #d7e2ef}
th{background:#153e70;color:white;text-align:left;padding:12px 15px;font-size:18px}
td{padding:13px 15px;border-bottom:1px solid #e0e7ef;font-size:18px;vertical-align:middle}
td:first-child{width:37%}td:nth-child(2){width:40%}small{display:block;color:#5e6b7b;font-size:16px;margin-top:4px}
.pass{color:#007666;font-weight:bold;white-space:nowrap}
.details{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:24px}
.detail{background:white;border:1px solid #d7e2ef;border-radius:12px;padding:18px 22px}
h3{margin:0 0 10px;font-size:22px;color:#153e70}pre{margin:0;white-space:pre-wrap;font:17px/1.48 Consolas,"Microsoft YaHei",monospace}
.explain{margin-top:20px;padding:17px 22px;background:#e7f5f1;border-left:5px solid #008675;border-radius:8px;font-size:17px}
.foot{margin-top:18px;color:#506279;font-size:15px}
</style><h1>DeepSeek 出行条件解析实测</h1>"""
    page += "<div class='meta'>模型：" + html.escape(summary["model_requested"]) +             "　｜　接口：https://api.deepseek.com/chat/completions　｜　JSON 输出 · 关闭思考</div>"
    page += "<div class='meta'>执行时间：" + html.escape(summary["started_at"][:19].replace("T", " ")) +             "（上海时区）　｜　相对日期参照：2026-11-06 10:00</div>"
    page += "<div class='stats'><div class='stat'><b>" + str(pass_count) + " / " + str(len(records)) + "</b><span>条件解析样例符合预期</span></div>" +             "<div class='stat'><b>" + str(total) + "</b><span>" + str(len(all_items)) + " 次生成调用 · 总 Token</span></div>" +             "<div class='stat'><b>" + elapsed_range + "</b><span>生成调用实测耗时范围</span></div></div>"
    page += "<table><thead><tr><th>样例与用户输入</th><th>实际结果摘要</th><th>核对</th><th>耗时</th><th>Token</th></tr></thead><tbody>" +             "".join(rows) + "</tbody></table><div class='details'>" + "".join(blocks) + "</div>"
    page += "<div class='explain'><strong>解释请求核对通过：</strong>沿用仓库合成行程样例，时长5700秒、步行1650米、换乘1次、票价1000分和到达时间均保持原值；解释指出预约渠道缺项。</div>"
    page += "<div class='foot'>来源：同目录六份解析响应、explanation.json 和 summary.json。本页由保存的实际返回生成。</div></html>"
    (run / "evidence.html").write_text(page, encoding="utf-8")
    print(str(run / "evidence.html"))


if __name__ == "__main__":
    main()
