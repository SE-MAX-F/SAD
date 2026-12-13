"""离线核对解析结果的程序校验；不调用模型。运行：python check_validation.py"""
import json
from pathlib import Path
import importlib.util

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("run_trial", HERE / "run_trial.py")
rt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rt)
suite = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
base = {"origin": "同济大学嘉定校区", "destination": "虹桥火车站", "departure_date": "2026-11-07",
        "identity_category": "student"}


def run(changes, known=None, uns=()):
    case = {"known_conditions": {**base, **(known or {})}}
    obj = {"changes": changes, "clear_fields": [], "ambiguities": [], "unsupported_conditions": list(uns)}
    return rt.merge_and_validate(obj, case, suite)


def rejected(changes, **kw):
    try:
        run(changes, **kw)
    except ValueError:
        return True
    return False


checks = []
def check(name, ok):
    checks.append((name, bool(ok)))
    if not ok:
        raise AssertionError(name)

zero = run({"departure_time": "09:40", "departure_mode": "earliest", "latest_arrival_time": "09:40"})
check("出发与最晚到达相等：保留零窗口，状态 ready", zero["state"] == "ready")
check("最晚到达晚于出发：通过", run({"departure_time": "09:00", "latest_arrival_time": "09:41"})["state"] == "ready")
check("最晚到达早于出发：拒绝", rejected({"departure_time": "09:40", "latest_arrival_time": "09:39"}))
check("跨日最晚到达晚于出发：通过", run({"departure_time": "23:00", "latest_arrival_date": "2026-11-08",
      "latest_arrival_time": "00:30"})["state"] == "ready")
check("跨日最晚到达早于出发日期：拒绝", rejected({"departure_time": "09:00", "latest_arrival_date": "2026-11-06",
      "latest_arrival_time": "20:00"}))
check("仅最晚到达：补问出发", run({"latest_arrival_time": "19:00"})["state"] == "needs_input")
check("最晚到达列入不支持：拒绝", rejected({}, uns=[{"code": "latest_arrival", "text": "x"}]))

# 实际服务要把新旧条件冲突交给页面处理，但不能放过格式错误。
course = {"known_conditions": {**base, "departure_date": "2026-11-06", "departure_time": "09:40",
                               "latest_arrival_date": "2026-11-06", "latest_arrival_time": "14:00"}}
change = {"changes": {"departure_date": "2026-12-14", "departure_time": "09:40"},
          "clear_fields": [], "ambiguities": [], "unsupported_conditions": []}
parsed = rt.merge_and_validate(change, course, suite, check_time_order=False)
check("新行程与旧课表冲突时保留解析内容", parsed["conditions"]["departure_date"] == "2026-12-14")
try:
    rt.merge_and_validate({**change, "changes": {"departure_time": "25:00"}}, course, suite, check_time_order=False)
except ValueError:
    check("分开处理时间先后时仍校验钟点格式", True)
else:
    raise AssertionError("非法钟点未拦截")
print(f"{len(checks)}/{len(checks)} validation checks passed")
