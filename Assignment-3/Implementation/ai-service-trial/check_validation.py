"""离线核对解析结果的程序校验；不调用模型。运行：python check_validation.py"""
import json
from pathlib import Path
import importlib.util

from service import validate_parse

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
data = {**course, "place_catalog": suite["place_catalog"]}
now = {**change, "changes": {"departure_intent": "now", "identity_category": "student"}}
expected = {**change, "changes": {"identity_category": "student"}, "departure_intent": "now"}
check("出发意图位于条件中时保留同行的身份", validate_parse(now, data) == expected)
check("顶层出发意图保持不变", validate_parse(expected, data) == expected)
for name, invalid in [
    ("出发意图冲突", {**now, "departure_intent": None}),
    ("未知出发意图", {**now, "changes": {"departure_intent": "later"}}),
    ("混入未知条件", {**now, "changes": {"departure_intent": "now", "extra": True}}),
]:
    try:
        validate_parse(invalid, data)
    except ValueError:
        check(name, True)
    else:
        raise AssertionError(name)
place_text = {**data, "allow_place_search": True, "text": "从嘉定校区去五角场地铁站"}
place_change = {**change, "changes": {"destination": "五角场地铁站"}}
check("允许从原话提取待搜索地名", validate_parse(place_change, place_text) == place_change)
for name, result, request in [
    ("旧解析仍按收录地点校验", place_change, {**place_text, "allow_place_search": False}),
    ("拒绝模型补造用户未说的地点", {**place_change, "changes": {"destination": "陆家嘴"}}, place_text),
]:
    try:
        validate_parse(result, request)
    except ValueError:
        check(name, True)
    else:
        raise AssertionError(name)
print(f"{len(checks)}/{len(checks)} validation checks passed")
