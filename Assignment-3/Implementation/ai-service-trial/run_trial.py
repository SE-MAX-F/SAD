"""DeepSeek 官方 API 小范围设计试用；只发送仓库中的公开样例。"""
import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import socket
import sys
import time
from datetime import date, datetime, time as day_time, timedelta, timezone
from urllib import error, parse, request

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SHANGHAI = timezone(timedelta(hours=8))
FIELDS = {"origin", "destination", "departure_date", "departure_time", "departure_mode",
          "latest_arrival_date", "latest_arrival_time",
          "identity_category", "luggage", "preferences"}
PREFERENCES = {"duration_s", "travel_s", "total_fare_fen", "walk_distance_m", "transfer_count"}
REQUIRED = ("origin", "destination", "departure_date", "departure_time")


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def config():
    values = {}
    env_file = ROOT / ".env.ai.local"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            if line.strip() and not line.lstrip().startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip('"').strip("'")
    for key in ("DEEPSEEK_API_KEY", "DEEPSEEK_BASE_URL", "DEEPSEEK_MODEL"):
        if os.environ.get(key):
            values[key] = os.environ[key]
    secret = values.get("DEEPSEEK_API_KEY", "")
    base = values.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/")
    url = parse.urlsplit(base)
    if (url.scheme != "https" or not url.netloc
            or url.path not in ("", "/v1") or url.query or url.fragment):
        raise ValueError("DEEPSEEK_BASE_URL 必须是 https 地址，且路径仅支持根路径或 /v1 前缀")
    if not secret:
        raise ValueError("请先填写根目录 .env.ai.local 的 DEEPSEEK_API_KEY")
    return secret, base, values.get("DEEPSEEK_MODEL", "deepseek-flash")


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def call_api(base, path, secret, payload=None):
    started_at = datetime.now(SHANGHAI).isoformat()
    start = time.perf_counter()
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = request.Request(base + path, data=data,
                          headers={"Authorization": "Bearer " + secret,
                                   "Content-Type": "application/json",
                                   "User-Agent": "jishichufa/1.0"},
                          method="GET" if payload is None else "POST")
    result = {"started_at": started_at, "http_status": None, "error": None}
    try:
        with request.build_opener(NoRedirect()).open(req, timeout=15) as response:
            raw = response.read().decode("utf-8").replace(secret, "[REDACTED]")
            result["http_status"] = response.status
            try:
                result["response"] = json.loads(raw)
            except json.JSONDecodeError:
                result["error"] = {"kind": "invalid_http_json", "body": raw}
    except error.HTTPError as exc:
        result["http_status"] = exc.code
        result["error"] = {"kind": "http_error",
                           "body": exc.read().decode("utf-8", errors="replace").replace(secret, "[REDACTED]")}
    except (error.URLError, TimeoutError, socket.timeout, OSError) as exc:
        result["error"] = {"kind": "network_error",
                           "detail": str(exc).replace(secret, "[REDACTED]")}
    result["elapsed_ms"] = round((time.perf_counter() - start) * 1000, 1)
    # 不保存服务端内部推理内容；保留可见输出、终止原因和用量。
    response = result.get("response", {})
    if isinstance(response, dict):
        for choice in response.get("choices", []):
            message = choice.get("message", {})
            message.pop("reasoning_content", None)
    return result


def decode_content(result):
    if result["error"]:
        raise ValueError("API 调用失败")
    choices = result.get("response", {}).get("choices", [])
    if not choices:
        raise ValueError("响应缺少 choices")
    if choices[0].get("finish_reason") != "stop":
        raise ValueError("模型没有完整结束输出")
    content = choices[0].get("message", {}).get("content")
    if not isinstance(content, str) or not content.strip():
        raise ValueError("模型输出为空")
    obj = json.loads(content)
    if not isinstance(obj, dict):
        raise ValueError("模型输出不是 JSON 对象")
    return obj


def merge_and_validate(obj, case, suite, *, check_time_order=True, allow_place_queries=False):
    keys = {"changes", "clear_fields", "ambiguities", "unsupported_conditions"}
    if set(obj) != keys:
        raise ValueError("解析顶层字段不符合试验约定")
    changes = obj["changes"]
    if not isinstance(changes, dict) or not set(changes) <= FIELDS:
        raise ValueError("条件变更包含未知字段")
    for key in ("clear_fields", "ambiguities", "unsupported_conditions"):
        if not isinstance(obj[key], list):
            raise ValueError(key + " 必须为数组")
    clears = obj["clear_fields"]
    if any(not isinstance(k, str) or k not in FIELDS for k in clears):
        raise ValueError("清除字段不合法")
    if len(set(clears)) != len(clears) or set(clears) & set(changes):
        raise ValueError("字段重复清除或同时清除与修改")
    merged = copy.deepcopy(case["known_conditions"])
    for field in clears:
        merged.pop(field, None)
    merged.update(changes)
    def valid_place(value):
        if not isinstance(value, str):
            return False
        if value in suite["place_catalog"]:
            return True
        if not allow_place_queries or not 2 <= len(value) <= 40 or not value.isprintable():
            return False
        term = re.sub(r"\s+", "", value).casefold()
        text = re.sub(r"\s+", "", case.get("text", "")).casefold()
        return len(term) >= 2 and term in text

    for field in ("origin", "destination"):
        if field in merged and not valid_place(merged[field]):
            raise ValueError("地点未匹配给定候选或用户原文")
    if "departure_date" in merged:
        value = merged["departure_date"]
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise ValueError("日期格式非法")
        date.fromisoformat(value)
    if "departure_time" in merged:
        value = merged["departure_time"]
        if not isinstance(value, str) or not re.fullmatch(r"\d{2}:\d{2}", value):
            raise ValueError("时间格式非法")
        day_time.fromisoformat(value)
    if "departure_mode" in merged and merged["departure_mode"] not in ("fixed", "earliest"):
        raise ValueError("出发模式非法")
    if "latest_arrival_date" in merged:
        value = merged["latest_arrival_date"]
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise ValueError("最晚到达日期格式非法")
        date.fromisoformat(value)
    if "latest_arrival_time" in merged:
        value = merged["latest_arrival_time"]
        if not isinstance(value, str) or not re.fullmatch(r"\d{2}:\d{2}", value):
            raise ValueError("最晚到达时间格式非法")
        day_time.fromisoformat(value)
    if check_time_order and "latest_arrival_time" in merged and "departure_time" in merged:
        # 仅用于一致性校验：最晚到达未给日期时与出发日期比较，不把该日期写入条件。
        # 两者相等保留零长度窗口，与课表转换一致，交由查询判断能否出行；只拒绝早于出发的倒挂。
        d_date = merged.get("departure_date")
        a_date = merged.get("latest_arrival_date", d_date)
        if d_date and a_date and (
                datetime.fromisoformat(a_date + "T" + merged["latest_arrival_time"])
                < datetime.fromisoformat(d_date + "T" + merged["departure_time"])):
            raise ValueError("最晚到达早于出发时间")
    if "identity_category" in merged and merged["identity_category"] not in ("student", "staff"):
        raise ValueError("身份类别非法")
    if "luggage" in merged and not isinstance(merged["luggage"], str):
        raise ValueError("行李描述必须为字符串")
    prefs = merged.get("preferences", [])
    if (not isinstance(prefs, list) or any(not isinstance(v, str) or v not in PREFERENCES for v in prefs)
            or len(set(prefs)) != len(prefs)):
        raise ValueError("偏好不合法")
    for item in obj["ambiguities"]:
        if not isinstance(item, dict) or set(item) != {"field", "candidates", "question"}:
            raise ValueError("歧义项结构不合规")
        if item["field"] not in ("origin", "destination") or item["field"] in changes:
            raise ValueError("歧义字段不能同时选定")
        if (not isinstance(item["candidates"], list) or len(item["candidates"]) < 2
                or (allow_place_queries and len(item["candidates"]) > 3)
                or any(not valid_place(v) for v in item["candidates"])
                or not isinstance(item["question"], str) or not item["question"].strip()):
            raise ValueError("歧义候选或补问不合规")
    for item in obj["unsupported_conditions"]:
        if (not isinstance(item, dict) or set(item) != {"code", "text"}
                or not all(isinstance(item[k], str) and item[k].strip() for k in ("code", "text"))):
            raise ValueError("不支持要求的结构不合规")
    if any(item["code"] == "latest_arrival" for item in obj["unsupported_conditions"]):
        raise ValueError("最晚到达是支持的条件，不能列入不支持要求")
    missing = [k for k in REQUIRED if not merged.get(k)]
    state = ("unsupported_condition" if obj["unsupported_conditions"] else
             "needs_input" if missing or obj["ambiguities"] else "ready")
    return {"state": state, "conditions": merged, "missing": missing,
            "ambiguities": obj["ambiguities"], "unsupported_conditions": obj["unsupported_conditions"]}


def check_case(obj, normalized, expected):
    checks = []
    def check(name, ok):
        checks.append({"item": name, "passed": bool(ok)})
    check("处理状态", normalized["state"] == expected["state"])
    for field, value in expected.get("conditions", {}).items():
        check("条件：" + field, normalized["conditions"].get(field) == value)
    if "missing" in expected:
        check("必要缺项", set(normalized["missing"]) == set(expected["missing"]))
    for field in expected.get("absent", []):
        check("不擅自补充：" + field, field not in normalized["conditions"])
    if "luggage_contains" in expected:
        check("保留行李信息", expected["luggage_contains"] in normalized["conditions"].get("luggage", ""))
    if "changed_fields" in expected:
        check("仅变更指定字段", set(obj["changes"]) == set(expected["changed_fields"]) and not obj["clear_fields"])
    if "ambiguous_field" in expected:
        matches = [x for x in obj["ambiguities"] if x["field"] == expected["ambiguous_field"]]
        check("明确地点歧义", len(matches) == 1 and set(matches[0]["candidates"]) == set(expected["candidates"]))
    if "unsupported_code" in expected:
        check("保留不支持要求", any(x["code"] == expected["unsupported_code"] for x in obj["unsupported_conditions"]))
    return checks


def explanation_input():
    source = ROOT / "Assignment-2/Interfaces/query-examples.json"
    data = json.loads(source.read_text(encoding="utf-8"))
    response = next(c for c in data["cases"] if c["case_id"] == "normal")["response"]
    itinerary = response["candidate_outcomes"][0]["itinerary"]
    metrics = {k: itinerary[k] for k in ("duration_s", "walk_distance_m", "transfer_count",
                                        "total_fare_fen", "arrive_at")}
    return {"data_origin": "仓库已核对的合成行程算例，不是真实路线查询",
            "itinerary_id": itinerary["itinerary_id"], "facts": metrics,
            "source_refs": itinerary["source_refs"], "ranking": response["ranking"],
            "reservation_missing_fields": itinerary["reservation_missing_fields"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case", action="append", help="只执行指定解析样例；可重复指定")
    parser.add_argument("--skip-explanation", action="store_true")
    args = parser.parse_args()
    secret, base, model = config()
    suite = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
    prompt = (HERE / "parse-prompt.txt").read_text(encoding="utf-8")
    cases = suite["cases"]
    if args.case:
        unknown = set(args.case) - {c["id"] for c in cases}
        if unknown:
            raise ValueError("未知样例：" + ", ".join(sorted(unknown)))
        cases = [c for c in cases if c["id"] in args.case]
    run_dir = HERE / "runs" / datetime.now(SHANGHAI).strftime("%Y%m%d-%H%M%S-%f")
    run_dir.mkdir(parents=True)
    summary = {"provider": "DeepSeek 官方 API", "base_url": base, "model_requested": model,
               "started_at": datetime.now(SHANGHAI).isoformat(), "timeout_s": 15,
               "thinking": "disabled", "response_format": {"type": "json_object"},
               "fixture_reference_now": suite["reference_now"],
               "source_sha256": {name: hashlib.sha256((HERE / name).read_bytes()).hexdigest()
                                  for name in ("run_trial.py", "parse-prompt.txt", "cases.json")},
               "cases": [], "explanation": None}
    write_json(run_dir / "summary.json", summary)
    print("Run directory: " + str(run_dir.relative_to(ROOT)), flush=True)
    models = call_api(base, "/models", secret)
    write_json(run_dir / "models.json", models)
    if models["error"]:
        print("Model discovery failed; see models.json (redacted).", flush=True)
        return 2
    available = [x["id"] for x in models.get("response", {}).get("data", [])]
    summary["available_model_ids"] = available
    if model not in available:
        write_json(run_dir / "summary.json", summary)
        print("Configured model unavailable. Available: " + ", ".join(available), flush=True)
        return 2

    def completion(system, user):
        payload = {"model": model, "messages": [{"role": "system", "content": system},
                   {"role": "user", "content": json.dumps(user, ensure_ascii=False)}],
                   "thinking": {"type": "disabled"}, "stream": False,
                   "response_format": {"type": "json_object"}, "max_tokens": 1024}
        return payload, call_api(base, "/chat/completions", secret, payload)

    for case in cases:
        user = {k: suite[k] for k in ("reference_now", "timezone", "place_catalog")}
        user.update({"known_conditions": case["known_conditions"], "text": case["text"]})
        payload, response = completion(prompt, user)
        record = {"case_id": case["id"], "title": case["title"], "request": payload,
                  "expected": case["expected"], "api": response, "validation_error": None,
                  "checks": [], "passed": False}
        try:
            obj = decode_content(response)
            normalized = merge_and_validate(obj, case, suite)
            record.update({"parsed": obj, "normalized": normalized,
                           "checks": check_case(obj, normalized, case["expected"])})
            record["passed"] = all(c["passed"] for c in record["checks"])
        except (ValueError, TypeError, KeyError) as exc:
            record["validation_error"] = str(exc)
        write_json(run_dir / (case["id"] + ".json"), record)
        summary["cases"].append({"case_id": case["id"], "passed": record["passed"],
                                 "elapsed_ms": response["elapsed_ms"],
                                 "usage": response.get("response", {}).get("usage"),
                                 "validation_error": record["validation_error"]})
        write_json(run_dir / "summary.json", summary)
        print(case["id"] + ": " + ("PASS" if record["passed"] else "FAIL") +
              " / " + str(response["elapsed_ms"]) + " ms", flush=True)
        if response["error"]:
            print("Stopped after API failure; no automatic retry.", flush=True)
            return 2

    if not args.skip_explanation:
        data = explanation_input()
        system = ('你解释给定的结构化出行样例，不调用查询、不改变事实。只输出 JSON：'
                  '{"itinerary_id":"原标识","facts":原facts对象,"source_refs":原引用列表,'
                  '"reason_codes":["duration_summary","walking_summary","fare_summary"],'
                  '"summary":"中文简短说明"}。'
                  '只存在一个样例，不能宣称最快、最便宜或胜过其他方案。'
                  '预约渠道缺失时指出缺项，不能声称无需预约。summary 不新增时刻或交通事实。')
        payload, response = completion(system, data)
        record = {"request": payload, "api": response, "passed": False, "checks": [],
                  "validation_error": None}
        try:
            obj = decode_content(response)
            record["parsed"] = obj
            record["checks"] = [
                {"item": "行程关联", "passed": obj.get("itinerary_id") == data["itinerary_id"]},
                {"item": "指标与时刻保持原值", "passed": obj.get("facts") == data["facts"]},
                {"item": "来源保持原值", "passed": obj.get("source_refs") == data["source_refs"]},
                {"item": "中文摘要", "passed": isinstance(obj.get("summary"), str) and bool(obj["summary"].strip())},
                {"item": "没有无依据比较", "passed": not any(w in obj.get("summary", "") for w in ("最快", "最便宜", "无需预约"))},
                {"item": "理由类别", "passed": isinstance(obj.get("reason_codes"), list) and bool(obj["reason_codes"]) and
                 all(x in ("duration_summary", "walking_summary", "fare_summary", "reservation_missing")
                     for x in obj["reason_codes"])}]
            record["passed"] = all(c["passed"] for c in record["checks"])
        except (ValueError, TypeError, KeyError) as exc:
            record["validation_error"] = str(exc)
        write_json(run_dir / "explanation.json", record)
        summary["explanation"] = {"passed": record["passed"], "elapsed_ms": response["elapsed_ms"],
                                  "usage": response.get("response", {}).get("usage")}
        print("explanation: " + ("PASS" if record["passed"] else "FAIL") +
              " / " + str(response["elapsed_ms"]) + " ms", flush=True)
    summary["finished_at"] = datetime.now(SHANGHAI).isoformat()
    write_json(run_dir / "summary.json", summary)
    passed = all(c["passed"] for c in summary["cases"])
    if summary["explanation"] is not None:
        passed = passed and summary["explanation"]["passed"]
    return 0 if passed else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, OSError) as exc:
        print("Configuration error: " + str(exc), file=sys.stderr)
        sys.exit(2)
