"""行程计算统一命令行入口与多模式模块（stdin JSON → stdout JSON，错误码输出到 stderr）。

支持按 mode 分流：
- query：多方案遍历入口（run_query），执行输入校验、覆盖匹配、运行日历展开、来源校验，
  逐方案调用 calculator.calculate，再调用 summarize 与 rank 组装符合查询约定第 3 节的响应。
- trial：诊断筛选与调整采纳确认入口（run_trial），按确认时刻、最早离开下界和当前资料版本
  检查建议有效性并重新完整计算。
- timetable：课表字段转换入口（run_timetable），暴露单门课与两门相邻课转换，
  输出条件合并结果、精度标注与 MappingError 对应的缺项/资料不足状态。

退出码约定：
- 0：调用成功，业务状态写入 stdout JSON，stderr 为空。
- 非 0：调用协议、资料读取或内部服务失败，stdout 为空，stderr 输出单行 JSON（error_code + message）：
  - 1：INTERNAL_ERROR（未预期运行时异常）
  - 2：INVALID_ARGS / INVALID_MODE / MODE_CONFLICT / EMPTY_STDIN / INVALID_JSON /
       INVALID_REQUEST_ENVELOPE / INVALID_REQUEST（调用参数或请求外层格式错误）
  - 3：DATA_LOAD_FAILED（资料文件读取或结构失败）
"""
import argparse
from copy import deepcopy
from datetime import date, datetime
import json
import math
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
TIMETABLE_DIR = ROOT.parent / 'timetable-mapping'
for _path in (ROOT, TIMETABLE_DIR):
    if str(_path) not in sys.path:
        sys.path.insert(0, str(_path))

from calculator import calculate, rank, summarize  # noqa: E402
from calendar_expand import CalendarDataError, expand_plan_for_query  # noqa: E402
from mapping import (  # noqa: E402
    MappingError,
    to_between_courses_condition,
    to_single_course_condition,
)
from published_store import (  # noqa: E402
    PublishedStoreError,
    is_sqlite_path,
    load_published_snapshot,
    read_plan_version,
)

DEFAULT_DATA_PATH = ROOT / 'samples' / 'normal' / 'plan-data.json'
DEFAULT_TIMETABLE_FIXTURE = TIMETABLE_DIR / 'fixtures.json'
DATA_PATH_ENV = 'JISHICHUFA_PLAN_DATA'

SUPPORTED_MODES = ('query', 'trial', 'timetable', 'version')
SUPPORTED_METRICS = ('duration_s', 'travel_s', 'total_fare_fen', 'walk_distance_m', 'transfer_count')
SUPPORTED_SELECTION_SOURCES = ('manual', 'authorized_location')
SUPPORTED_DEPARTURE_MODES = ('fixed', 'earliest')
ALLOWED_CONDITION_KEYS = {
    'origin',
    'destination',
    'departure_at',
    'departure_mode',
    'latest_arrival_at',
    'timezone',
    'identity_category',
    'luggage',
    'preferences',
}


class CliError(Exception):
    """非 0 退出对应的服务或协议级错误。"""

    def __init__(self, exit_code, error_code, message):
        super().__init__(message)
        self.exit_code = exit_code
        self.error_code = error_code
        self.message = message


class _StructuredArgumentParser(argparse.ArgumentParser):
    """将 argparse 错误转为统一 CliError，避免向 stderr 打印自由格式 usage。"""

    def error(self, message):
        raise CliError(2, 'INVALID_ARGS', message)


def _configure_utf8_stdio():
    if hasattr(sys.stdin, 'reconfigure'):
        sys.stdin.reconfigure(encoding='utf-8-sig')
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    if hasattr(sys.stderr, 'reconfigure'):
        sys.stderr.reconfigure(encoding='utf-8')


def _is_int(value):
    return type(value) is int


def _is_finite_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _is_valid_shanghai_datetime(value):
    if not isinstance(value, str) or 'T' not in value:
        return False
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return False
    offset = dt.utcoffset()
    return offset is not None and offset.total_seconds() == 28800


def _default_result_id(query_id, request_revision):
    base = query_id[2:] if query_id.startswith('Q-') and len(query_id) > 2 else query_id
    if request_revision == 1:
        return f'R-{base}'
    return f'R-{base}-r{request_revision}'


def _build_input_error_response(query_id, request_revision, result_id, overall_state, field_issues):
    return dict(
        query_id=query_id,
        request_revision=request_revision,
        result_id=result_id,
        overall_state=overall_state,
        conditions=None,
        coverage_complete=False,
        field_issues=field_issues,
        version_refs=[],
        candidate_outcomes=[],
        ranking=dict(preferences_used=[], ranked=[], unranked=[]),
        sources=[],
        explanation=dict(state='not_requested', result_id=result_id, text=None),
        recovery=dict(action='edit_conditions', stage='input'),
    )


def _validate_place(field, value, invalid_issues, needs_issues):
    if value is None:
        needs_issues.append(dict(field=field, code='required', message=f'补填{field}'))
        return
    if not isinstance(value, dict):
        invalid_issues.append(dict(field=field, code='invalid_type', message=f'{field} 须为地点对象'))
        return

    name = value.get('name')
    if not isinstance(name, str) or not name.strip():
        needs_issues.append(dict(field=field, code='required', message=f'补填{field}名称'))
        return

    lon = value.get('longitude')
    lat = value.get('latitude')
    place_id = value.get('place_id')
    if place_id is not None and (not isinstance(place_id, str) or not place_id.strip()):
        invalid_issues.append(dict(field=field, code='invalid_place_id', message=f'{field}.place_id 须为非空字符串或 null'))

    if lon is None or lat is None:
        if place_id is None:
            needs_issues.append(dict(field=field, code='incomplete_place', message=f'请选择具体的{field}地点'))
        else:
            invalid_issues.append(dict(field=field, code='invalid_coordinates', message=f'{field} 缺少合法坐标'))
        return

    if not (_is_finite_number(lon) and -180.0 <= lon <= 180.0 and _is_finite_number(lat) and -90.0 <= lat <= 90.0):
        invalid_issues.append(dict(field=field, code='invalid_coordinates', message=f'{field} 经纬度超出合法范围'))

    coord_sys = value.get('coordinate_system')
    if not isinstance(coord_sys, str) or not coord_sys.strip():
        invalid_issues.append(dict(field=field, code='invalid_coordinate_system', message=f'{field} 缺少坐标系说明'))

    selection_source = value.get('selection_source')
    if selection_source not in SUPPORTED_SELECTION_SOURCES:
        invalid_issues.append(dict(field=field, code='invalid_selection_source', message=f'{field} 地点来源非法'))


def _validate_conditions(conditions):
    unsupported_issues = []
    invalid_issues = []
    needs_issues = []

    for key in conditions:
        if key not in ALLOWED_CONDITION_KEYS:
            if key == 'booking_request':
                if conditions[key]:
                    unsupported_issues.append(
                        dict(field='booking_request', code='not_supported', message='首版不提供购票或代预约，不支持该请求')
                    )
            else:
                unsupported_issues.append(
                    dict(field=key, code='not_supported', message=f'首版不支持条件字段 {key}')
                )
    if unsupported_issues:
        return 'unsupported_condition', unsupported_issues

    _validate_place('origin', conditions.get('origin'), invalid_issues, needs_issues)
    _validate_place('destination', conditions.get('destination'), invalid_issues, needs_issues)

    tz = conditions.get('timezone')
    if tz is None or tz == '':
        needs_issues.append(dict(field='timezone', code='required', message='补填时区 Asia/Shanghai'))
    elif tz != 'Asia/Shanghai':
        invalid_issues.append(dict(field='timezone', code='invalid_timezone', message='时区须为 Asia/Shanghai'))

    latest_arrival = conditions.get('latest_arrival_at')
    if latest_arrival is not None and not _is_valid_shanghai_datetime(latest_arrival):
        invalid_issues.append(dict(field='latest_arrival_at', code='invalid_datetime', message='提供合法最晚到达日期时间'))

    departure_mode = conditions.get('departure_mode')
    if departure_mode is not None and departure_mode not in SUPPORTED_DEPARTURE_MODES:
        invalid_issues.append(dict(field='departure_mode', code='invalid_departure_mode', message='出发模式须为 fixed 或 earliest'))

    departure_at = conditions.get('departure_at')
    if departure_at is None or departure_at == '':
        msg = '补填固定出发时刻或最早可离开时间' if latest_arrival is not None else '补填出发日期时间'
        needs_issues.append(dict(field='departure_at', code='required', message=msg))
    elif not _is_valid_shanghai_datetime(departure_at):
        invalid_issues.append(dict(field='departure_at', code='invalid_datetime', message='提供合法日期时间'))

    identity = conditions.get('identity_category')
    if identity is not None and (not isinstance(identity, str) or not identity.strip()):
        invalid_issues.append(dict(field='identity_category', code='invalid_type', message='身份类别须为非空字符串或 null'))

    luggage = conditions.get('luggage')
    if luggage is not None and not isinstance(luggage, str):
        invalid_issues.append(dict(field='luggage', code='invalid_type', message='行李描述须为字符串或 null'))

    preferences = conditions.get('preferences')
    if preferences is not None:
        if not isinstance(preferences, list) or any(not isinstance(p, str) for p in preferences):
            invalid_issues.append(dict(field='preferences', code='invalid_type', message='偏好须为指标名称数组'))
        elif any(p not in SUPPORTED_METRICS for p in preferences) or len(set(preferences)) != len(preferences):
            invalid_issues.append(dict(field='preferences', code='invalid_preferences', message='偏好须为不重复的已支持指标'))

    if invalid_issues:
        return 'invalid_input', invalid_issues
    if needs_issues:
        return 'needs_input', needs_issues
    return None, []


def _place_matches(coverage_value, place, aliases=None):
    if coverage_value is None:
        return True
    allowed = {coverage_value}
    if aliases:
        allowed.update(aliases)
    candidates = {
        place.get('place_id'),
        place.get('name'),
        place.get('campus_code'),
        place.get('campus_name'),
    }
    candidates.discard(None)
    return bool(allowed & candidates)


def _match_plans(plans, origin, destination):
    matched = [
        plan for plan in plans
        if _place_matches(plan.get('coverage_origin'), origin, plan.get('coverage_origin_aliases'))
        and _place_matches(plan.get('coverage_destination'), destination, plan.get('coverage_destination_aliases'))
    ]
    if matched:
        return matched, []

    origin_covered = any(_place_matches(plan.get('coverage_origin'), origin, plan.get('coverage_origin_aliases')) for plan in plans)
    dest_covered = any(_place_matches(plan.get('coverage_destination'), destination, plan.get('coverage_destination_aliases')) for plan in plans)
    issues = []
    if not origin_covered:
        issues.append(dict(field='origin', code='outside_coverage', message='所选起点不在首版收录范围'))
    if not dest_covered or origin_covered:
        issues.append(dict(field='destination', code='outside_coverage', message='所选终点不在首版收录范围'))
    return [], issues


def _build_calc_query(request):
    cond = request['conditions']
    query = dict(
        query_id=request['query_id'],
        request_revision=request['request_revision'],
        origin=cond['origin']['name'],
        destination=cond['destination']['name'],
        departure_at=cond['departure_at'],
        timezone=cond['timezone'],
        identity_category=cond.get('identity_category'),
        luggage=cond.get('luggage'),
        preferences=list(cond.get('preferences') or []),
    )
    if 'departure_mode' in cond and cond['departure_mode'] is not None:
        query['departure_mode'] = cond['departure_mode']
    if 'latest_arrival_at' in cond and cond['latest_arrival_at'] is not None:
        query['latest_arrival_at'] = cond['latest_arrival_at']
    return query


def _project_steps(raw_steps, plan):
    projected = []
    walk_index = 0
    leg_index = 0
    for step in raw_steps:
        item = deepcopy(step)
        kind = item['type']
        if kind in ('walk', 'cycle'):
            walk = plan['walks'][walk_index]
            walk_index += 1
            item['from'] = walk.get('from')
            item['to'] = walk.get('to')
            item['leg_id'] = walk.get('leg_id')
            item['trip_id'] = None
            item['service_date'] = None
            item['walk_estimate_id'] = walk.get('walk_estimate_id')
            if walk.get('access_mode'):
                item['access_basis'] = walk['walk_basis']
                item['via'] = walk.get('via_name')
        elif kind in ('wait', 'park'):
            stop_id = plan['legs'][leg_index].get('from')
            item['from'] = stop_id
            item['to'] = stop_id
            item['leg_id'] = None
            item['trip_id'] = None
            item['service_date'] = None
            item['walk_estimate_id'] = None
        elif kind == 'ride':
            leg = plan['legs'][leg_index]
            leg_index += 1
            item['from'] = leg.get('from')
            item['to'] = leg.get('to')
            item['walk_estimate_id'] = None
        else:
            raise ValueError(f'未知步骤类型: {kind}')
        projected.append(item)
    return projected


def _derive_recovery(overall_state, coverage_complete, outcomes):
    if overall_state == 'results':
        if coverage_complete:
            return dict(action='none', stage=None)
        if any(item['state'] == 'service_failed' for item in outcomes):
            return dict(action='retry_query', stage='walking')
        return dict(action='refresh_or_edit', stage='data')
    if overall_state == 'no_match':
        if any(item.get('diagnosis') is not None for item in outcomes):
            return dict(action='edit_conditions', stage='input')
        return dict(action='edit_conditions', stage='eligibility')
    if overall_state == 'data_insufficient':
        return dict(action='refresh_or_edit', stage='data')
    if overall_state == 'service_failed':
        return dict(action='retry_query', stage='walking' if outcomes else 'data')
    return dict(action='edit_conditions', stage='input')


def _validate_plan_data_structure(data, source_label):
    if not isinstance(data, dict) or not isinstance(data.get('plans'), list):
        raise CliError(3, 'DATA_LOAD_FAILED', f'资料对象缺少 plans 数组: {source_label}')
    sources = data.get('sources', [])
    if not isinstance(sources, list):
        raise CliError(3, 'DATA_LOAD_FAILED', f'资料对象 sources 须为数组: {source_label}')

    seen_sources = set()
    for src in sources:
        if not isinstance(src, dict) or not isinstance(src.get('evidence_id'), str) or not src['evidence_id'].strip():
            raise CliError(3, 'DATA_LOAD_FAILED', f'sources 项缺少有效 evidence_id: {source_label}')
        eid = src['evidence_id']
        if eid in seen_sources:
            raise CliError(3, 'DATA_LOAD_FAILED', f'sources 存在重复 evidence_id: {eid}')
        seen_sources.add(eid)

    seen_plans = set()
    seen_candidates = set()
    seen_itineraries = set()
    for plan in data['plans']:
        if not isinstance(plan, dict) or not plan.get('plan_id') or not plan.get('version_id'):
            raise CliError(3, 'DATA_LOAD_FAILED', f'plans 项缺少 plan_id 或 version_id: {source_label}')
        pid = plan['plan_id']
        cid = plan.get('candidate_id') or f'C-{pid}'
        iid = plan.get('itinerary_id') or f"I-{plan['version_id']}"
        if pid in seen_plans:
            raise CliError(3, 'DATA_LOAD_FAILED', f'单次查询快照包含重复 plan_id: {pid}')
        if cid in seen_candidates:
            raise CliError(3, 'DATA_LOAD_FAILED', f'单次查询快照包含重复 candidate_id: {cid}')
        if iid in seen_itineraries:
            raise CliError(3, 'DATA_LOAD_FAILED', f'单次查询快照包含重复 itinerary_id: {iid}')
        seen_plans.add(pid)
        seen_candidates.add(cid)
        seen_itineraries.add(iid)
    return data


def load_plan_data(data_path):
    """读取离线 JSON 资料文件或 SQLite 公开版本库（.sqlite / .sqlite3 / .db）。"""
    path = Path(data_path)
    if is_sqlite_path(path):
        if not path.is_file():
            raise CliError(3, 'DATA_LOAD_FAILED', f'无法读取公开版本库文件 {path}: 文件不存在')
        try:
            data = load_published_snapshot(path)
        except PublishedStoreError as exc:
            raise CliError(3, 'DATA_LOAD_FAILED', str(exc)) from exc
        return _validate_plan_data_structure(data, str(path))

    try:
        raw = path.read_text(encoding='utf-8')
    except OSError as exc:
        raise CliError(3, 'DATA_LOAD_FAILED', f'无法读取资料文件 {path}: {exc}') from exc
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise CliError(3, 'DATA_LOAD_FAILED', f'资料文件不是合法 JSON ({path}): {exc.msg}') from exc
    return _validate_plan_data_structure(data, str(path))


def _access_variants(plans, access):
    """同一公开版本共用班次与票价，首段接驳分别参与班次搜索。"""
    routes = access.get('routes', {})
    for plan in plans:
        walks = plan.get('walks')
        options = routes.get(walks[0].get('to')) if walks else None
        if not options:
            yield plan
            continue
        for mode, route in options.items():
            first = walks[0].copy()
            variant = dict(plan, walks=[first, *walks[1:]], access_mode=mode)
            if mode == 'cycle':
                if not route:
                    continue
                variant['candidate_id'] = (plan.get('candidate_id') or 'C-' + plan['plan_id']) + '-cycle'
                variant['itinerary_id'] = (plan.get('itinerary_id') or 'I-' + plan['version_id']) + '-cycle'
            if route:
                parking = route.get('parking_s', 0)
                first.update(state='success', access_mode=mode, distance_m=route['meters'],
                             duration_s=route['seconds'] + parking, parking_s=parking,
                             walk_basis='amap', via_name=route.get('via'), walk_estimate_id=None)
            elif access.get('located'):
                first['state'] = 'failed'
            yield variant


def run_query(request, plan_data, *, result_id=None, with_timing=False):
    """多方案查询入口：校验输入与覆盖范围，展开运行日历，逐方案计算，汇总状态与排序。"""
    if not isinstance(request, dict):
        raise CliError(2, 'INVALID_REQUEST', 'query 请求须为 JSON 对象')
    query_id = request.get('query_id')
    request_revision = request.get('request_revision')
    conditions = request.get('conditions')
    if not isinstance(query_id, str) or not query_id.strip():
        raise CliError(2, 'INVALID_REQUEST', 'query_id 须为非空字符串')
    if not _is_int(request_revision) or request_revision < 1:
        raise CliError(2, 'INVALID_REQUEST', 'request_revision 须为正整数')
    if not isinstance(conditions, dict):
        raise CliError(2, 'INVALID_REQUEST', 'conditions 须为 JSON 对象')

    _validate_plan_data_structure(plan_data, 'in-memory')

    resolved_result_id = result_id or _default_result_id(query_id, request_revision)
    error_state, field_issues = _validate_conditions(conditions)
    if error_state is not None:
        return _build_input_error_response(query_id, request_revision, resolved_result_id, error_state, field_issues)

    matched_plans, scope_issues = _match_plans(plan_data['plans'], conditions['origin'], conditions['destination'])
    if scope_issues:
        return _build_input_error_response(query_id, request_revision, resolved_result_id, 'out_of_scope', scope_issues)

    available_source_ids = {s['evidence_id'] for s in plan_data.get('sources', [])}
    calc_query = _build_calc_query(request)
    if with_timing:
        calc_query['with_timing'] = True
    outcomes = []
    applicable_itineraries = []
    needs_identity = False

    departure_date = datetime.fromisoformat(conditions['departure_at']).date()
    access = request.get('_access') or {}
    for plan in _access_variants(matched_plans, access):
        plan_source_refs = list(plan.get('source_refs') or [])
        valid_source_refs = [ref for ref in plan_source_refs if ref in available_source_ids]

        try:
            expanded_plan = expand_plan_for_query(plan, departure_date)
        except CalendarDataError as exc:
            outcomes.append(dict(
                candidate_id=plan.get('candidate_id') or f"C-{plan['plan_id']}",
                plan_id=plan['plan_id'],
                version_id=plan['version_id'],
                state='data_insufficient',
                reasons=[f'运行日历资料异常：{exc}'],
                itinerary=None,
            ))
            continue

        outcome = calculate(calc_query, expanded_plan)
        # 未选身份时暂不比较限乘线路，保留其余线路的计算结果。
        if outcome['state'] == 'needs_input':
            needs_identity = True
            continue
        outcome['candidate_id'] = plan.get('candidate_id') or f"C-{plan['plan_id']}"
        if plan.get('access_mode'):
            outcome['access_mode'] = plan['access_mode']

        diagnosis = outcome.get('diagnosis')
        if diagnosis and diagnosis.get('trial_adjustment'):
            trial = diagnosis['trial_adjustment']
            trial['original_conditions'] = deepcopy(conditions)
            trial['adjusted_conditions'] = dict(deepcopy(conditions), departure_at=trial['suggested_departure_at'])

        if outcome['state'] == 'applicable':
            if not plan_source_refs or len(valid_source_refs) != len(plan_source_refs):
                outcome['state'] = 'data_insufficient'
                outcome['reasons'] = ['缺少有效来源依据']
                outcome['itinerary'] = None
            else:
                itinerary = outcome['itinerary']
                itinerary['steps'] = _project_steps(itinerary['steps'], plan)
                itinerary['itinerary_id'] = plan.get('itinerary_id') or f"I-{plan['version_id']}"
                itinerary['source_refs'] = plan_source_refs
                itinerary['feedback_context'] = dict(plan_id=plan['plan_id'], viewed_version_id=plan['version_id'])
                applicable_itineraries.append(itinerary)

        outcomes.append(outcome)

    if needs_identity and not applicable_itineraries:
        return _build_input_error_response(
            query_id,
            request_revision,
            resolved_result_id,
            'needs_input',
            [dict(field='identity_category', code='required', message='请选择乘车身份，再查询校园班车。')],
        )

    summary = summarize(outcomes)
    recovery = _derive_recovery(summary['overall_state'], summary['coverage_complete'], outcomes)
    if needs_identity and summary['coverage_complete']:
        recovery = dict(action='edit_conditions', stage='eligibility')
    preferences_used = list(conditions.get('preferences') or ['duration_s'])
    ranked = rank(applicable_itineraries, preferences_used)
    version_refs = [dict(plan_id=pid, version_id=vid) for pid, vid in
                    dict.fromkeys((item['plan_id'], item['version_id']) for item in outcomes)]
    included = {item['plan_id'] for item in outcomes}
    used_source_ids = {ref for plan in matched_plans if plan['plan_id'] in included
                       for ref in plan.get('source_refs') or []}
    sources = [s for s in plan_data.get('sources', []) if s['evidence_id'] in used_source_ids]

    result = dict(
        query_id=query_id,
        request_revision=request_revision,
        result_id=resolved_result_id,
        overall_state=summary['overall_state'],
        conditions=deepcopy(conditions),
        coverage_complete=summary['coverage_complete'] and not needs_identity,
        field_issues=[],
        version_refs=version_refs,
        candidate_outcomes=outcomes,
        ranking=dict(
            preferences_used=preferences_used,
            ranked=[item['itinerary_id'] for item in ranked['ranked']],
            unranked=[item['itinerary_id'] for item in ranked['unranked']],
            **({'tie_breaker': ranked['tie_breaker']} if 'tie_breaker' in ranked else {}),
        ),
        sources=sources,
        explanation=dict(state='not_requested', result_id=resolved_result_id, text=None),
        recovery=recovery,
    )
    if needs_identity:
        result['can_add_identity'] = True
    if access.get('notice'):
        result['access_notice'] = access['notice']
    return result


run_query_mode = run_query


def _resolve_earliest_bound(payload, conditions):
    explicit = payload.get('earliest_departure_at')
    if explicit is not None:
        if not _is_valid_shanghai_datetime(explicit):
            raise CliError(2, 'INVALID_REQUEST', 'earliest_departure_at 须为合法上海时区日期时间')
        return explicit
    if isinstance(conditions, dict) and conditions.get('departure_mode') == 'earliest':
        dep = conditions.get('departure_at')
        if _is_valid_shanghai_datetime(dep):
            return dep
    return None


def run_trial(payload, plan_data, *, result_id=None, with_timing=False):
    """诊断筛选与调整试算确认入口：按确认时刻、最早离开下界与资料版本校验并重算。"""
    if not isinstance(payload, dict):
        raise CliError(2, 'INVALID_REQUEST', 'trial 请求须为 JSON 对象')
    request = payload.get('request')
    if not isinstance(request, dict):
        raise CliError(2, 'INVALID_REQUEST', 'trial 请求缺少 request 对象')

    action = payload.get('action')
    if action is None:
        action = 'confirm' if payload.get('suggested_departure_at') is not None else 'evaluate'
    if action not in ('evaluate', 'confirm'):
        raise CliError(2, 'INVALID_REQUEST', f'不支持的 trial action: {action!r}')

    confirmed_at = payload.get('confirmed_at')
    if confirmed_at is not None and not _is_valid_shanghai_datetime(confirmed_at):
        raise CliError(2, 'INVALID_REQUEST', 'confirmed_at 须为合法上海时区日期时间')

    earliest_bound = _resolve_earliest_bound(payload, request.get('conditions'))
    confirmed_dt = datetime.fromisoformat(confirmed_at) if confirmed_at else None
    earliest_dt = datetime.fromisoformat(earliest_bound) if earliest_bound else None

    if action == 'evaluate':
        query_response = run_query(request, plan_data, result_id=result_id, with_timing=with_timing)
        adjustment_options = []
        adjustment_issues = []
        for outcome in query_response['candidate_outcomes']:
            diagnosis = outcome.get('diagnosis')
            if not diagnosis:
                continue
            cid = outcome['candidate_id']
            pid = outcome['plan_id']
            vid = outcome['version_id']
            status = diagnosis.get('trial_status')
            trial = diagnosis.get('trial_adjustment')
            if status != 'verified' or not trial or not trial.get('verified'):
                issue_code = 'trial_incomplete' if status == 'incomplete' else 'no_feasible_same_day_departure'
                msg = '试算因资料或服务状态未完成' if status == 'incomplete' else '当前方案当日提前出发无适用班次'
                adjustment_issues.append(dict(
                    candidate_id=cid,
                    plan_id=pid,
                    version_id=vid,
                    code=issue_code,
                    message=msg,
                    suggested_departure_at=None,
                    trial_issues=diagnosis.get('trial_issues', []),
                ))
                continue

            suggested = trial['suggested_departure_at']
            suggested_dt = datetime.fromisoformat(suggested)
            blocked = []
            if earliest_dt is not None and suggested_dt < earliest_dt:
                blocked.append(('before_earliest_departure', f'建议出发时刻 {suggested} 早于最早可离开限制 {earliest_bound}'))
            if confirmed_dt is not None and suggested_dt < confirmed_dt:
                blocked.append(('departure_in_past', f'建议出发时刻 {suggested} 已早于当前时刻 {confirmed_at}'))
            if blocked:
                for code, msg in blocked:
                    adjustment_issues.append(dict(
                        candidate_id=cid,
                        plan_id=pid,
                        version_id=vid,
                        code=code,
                        message=msg,
                        suggested_departure_at=suggested,
                    ))
            else:
                adjustment_options.append(cid)

        return dict(
            mode='trial',
            action='evaluate',
            confirmed_at=confirmed_at,
            earliest_departure_at=earliest_bound,
            query_response=query_response,
            adjustment_options=adjustment_options,
            adjustment_issues=adjustment_issues,
        )

    # action == 'confirm'
    if confirmed_at is None:
        raise CliError(2, 'INVALID_REQUEST', 'confirm 模式须提供服务端确认时刻 confirmed_at')
    suggested = payload.get('suggested_departure_at')
    if not _is_valid_shanghai_datetime(suggested):
        raise CliError(2, 'INVALID_REQUEST', 'confirm 模式须提供合法上海时区 suggested_departure_at')

    query_id = request.get('query_id')
    request_revision = request.get('request_revision')
    conditions = request.get('conditions')
    if not isinstance(query_id, str) or not query_id.strip():
        raise CliError(2, 'INVALID_REQUEST', 'request.query_id 须为非空字符串')
    if not _is_int(request_revision) or request_revision < 1:
        raise CliError(2, 'INVALID_REQUEST', 'request.request_revision 须为正整数')
    if not isinstance(conditions, dict):
        raise CliError(2, 'INVALID_REQUEST', 'request.conditions 须为 JSON 对象')

    _validate_plan_data_structure(plan_data, 'in-memory')
    target_plan_id = payload.get('target_plan_id')
    expected_version_id = payload.get('expected_version_id')
    current_version_id = None
    version_changed = False
    if target_plan_id is not None:
        plan_obj = next((p for p in plan_data['plans'] if p['plan_id'] == target_plan_id), None)
        current_version_id = plan_obj['version_id'] if plan_obj else None
        if expected_version_id is not None and current_version_id != expected_version_id:
            version_changed = True

    suggested_dt = datetime.fromisoformat(suggested)
    rejection_reasons = []
    if suggested_dt < confirmed_dt:
        rejection_reasons.append(dict(
            code='departure_in_past',
            message=f'建议出发时刻 {suggested} 已早于确认时刻 {confirmed_at}，保留原条件并提示重新查询',
        ))
    if earliest_dt is not None and suggested_dt < earliest_dt:
        rejection_reasons.append(dict(
            code='before_earliest_departure',
            message=f'建议出发时刻 {suggested} 早于最早可离开限制 {earliest_bound}，不能采纳',
        ))

    if rejection_reasons:
        return dict(
            mode='trial',
            action='confirm',
            trial_decision='rejected',
            applied=False,
            confirmed_at=confirmed_at,
            earliest_departure_at=earliest_bound,
            target_plan_id=target_plan_id,
            expected_version_id=expected_version_id,
            current_version_id=current_version_id,
            version_changed=version_changed,
            changed_fields=[],
            preserved_conditions=deepcopy(conditions),
            adjusted_conditions=None,
            rejection_reasons=rejection_reasons,
            verification=None,
            query_response=None,
            recovery=dict(action='edit_conditions', stage='trial_confirm'),
        )

    new_query_id = payload.get('new_query_id') or f'{query_id}-adj'
    new_revision = payload.get('new_request_revision')
    if new_revision is None:
        new_revision = request_revision + 1
    if not isinstance(new_query_id, str) or not new_query_id.strip():
        raise CliError(2, 'INVALID_REQUEST', 'new_query_id 须为非空字符串')
    if not _is_int(new_revision) or new_revision < 1:
        raise CliError(2, 'INVALID_REQUEST', 'new_request_revision 须为正整数')

    adjusted_conditions = dict(deepcopy(conditions), departure_at=suggested)
    adjusted_request = dict(
        query_id=new_query_id,
        request_revision=new_revision,
        conditions=adjusted_conditions,
        _access=request.get('_access'),
    )
    recalculated = run_query(adjusted_request, plan_data, result_id=result_id)

    matched_outcome = None
    for outcome in recalculated['candidate_outcomes']:
        if target_plan_id is not None and outcome['plan_id'] != target_plan_id:
            continue
        if payload.get('target_access_mode') and outcome.get('access_mode') != payload['target_access_mode']:
            continue
        if outcome['state'] == 'applicable':
            matched_outcome = outcome
            break

    if matched_outcome is None:
        reason_msg = (
            '资料版本已更新，按当前版本重新计算未得到适用行程'
            if version_changed
            else '按调整后条件重新计算未得到适用行程'
        )
        return dict(
            mode='trial',
            action='confirm',
            trial_decision='not_applicable',
            applied=False,
            confirmed_at=confirmed_at,
            earliest_departure_at=earliest_bound,
            target_plan_id=target_plan_id,
            expected_version_id=expected_version_id,
            current_version_id=current_version_id,
            version_changed=version_changed,
            changed_fields=['departure_at'],
            preserved_conditions=deepcopy(conditions),
            adjusted_conditions=adjusted_conditions,
            rejection_reasons=[dict(code='recalculation_not_applicable', message=reason_msg)],
            verification=None,
            query_response=recalculated,
            recovery=recalculated['recovery'],
        )

    itinerary = matched_outcome['itinerary']
    latest_raw = adjusted_conditions.get('latest_arrival_at')
    margin_s = None
    if latest_raw is not None:
        margin_s = int((datetime.fromisoformat(latest_raw) - datetime.fromisoformat(itinerary['arrive_at'])).total_seconds())

    verification = dict(
        state='applicable',
        plan_id=matched_outcome['plan_id'],
        version_id=matched_outcome['version_id'],
        itinerary=itinerary,
        arrival_margin_s=margin_s,
    )
    return dict(
        mode='trial',
        action='confirm',
        trial_decision='applied',
        applied=True,
        confirmed_at=confirmed_at,
        earliest_departure_at=earliest_bound,
        target_plan_id=matched_outcome['plan_id'],
        expected_version_id=expected_version_id,
        current_version_id=matched_outcome['version_id'],
        version_changed=version_changed,
        changed_fields=['departure_at'],
        preserved_conditions=deepcopy(conditions),
        adjusted_conditions=adjusted_conditions,
        rejection_reasons=[],
        verification=verification,
        query_response=recalculated,
        recovery=recalculated['recovery'],
    )


run_trial_mode = run_trial


def _load_default_timetable_reference():
    try:
        doc = json.loads(DEFAULT_TIMETABLE_FIXTURE.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError) as exc:
        raise CliError(3, 'DATA_LOAD_FAILED', f'无法读取默认课表参照文件: {exc}') from exc
    return doc['academic_calendar'], doc['campus_period_clock']


def _resolve_course_place(campus_code, campus_name, room, room_stop_map):
    if isinstance(room_stop_map, dict) and room:
        mapped = room_stop_map.get(f'{campus_code}:{room}') or room_stop_map.get(room)
        if isinstance(mapped, dict):
            place = deepcopy(mapped)
            place.setdefault('campus_code', campus_code)
            place.setdefault('campus_name', campus_name)
            place.setdefault('room', room)
            return place, 'building'
    return dict(campus_code=campus_code, campus_name=campus_name, room=room), 'campus'


def run_timetable(payload):
    """课表转换入口：暴露单门课与两门相邻课条件转换，处理 MappingError 缺项与资料不足。"""
    if not isinstance(payload, dict):
        raise CliError(2, 'INVALID_REQUEST', 'timetable 请求须为 JSON 对象')

    if payload.get('normalized') is True:
        return _run_normalized_timetable(payload)

    action = payload.get('action')
    if action is None:
        action = 'between' if payload.get('previous_course') is not None else 'single'
    if action not in ('single', 'between'):
        raise CliError(2, 'INVALID_REQUEST', f'不支持的 timetable action: {action!r}')

    after_raw = payload.get('after_date')
    if not isinstance(after_raw, str):
        raise CliError(2, 'INVALID_REQUEST', 'timetable 请求须提供 YYYY-MM-DD 格式的 after_date')
    try:
        after_date = date.fromisoformat(after_raw)
    except ValueError as exc:
        raise CliError(2, 'INVALID_REQUEST', f'after_date 不是合法日期: {after_raw!r}') from exc

    target_course = payload.get('target_course')
    previous_course = payload.get('previous_course')
    if not isinstance(target_course, dict):
        raise CliError(2, 'INVALID_REQUEST', 'timetable 请求缺少 target_course 对象')
    if action == 'between' and not isinstance(previous_course, dict):
        raise CliError(2, 'INVALID_REQUEST', 'between 模式缺少 previous_course 对象')

    known_conditions = payload.get('known_conditions')
    if known_conditions is not None and not isinstance(known_conditions, dict):
        raise CliError(2, 'INVALID_REQUEST', 'known_conditions 须为 JSON 对象或 null')
    known = deepcopy(known_conditions) if known_conditions is not None else {}

    room_stop_map = payload.get('room_stop_map')
    if room_stop_map is not None and not isinstance(room_stop_map, dict):
        raise CliError(2, 'INVALID_REQUEST', 'room_stop_map 须为对象或 null')

    if 'academic_calendar' in payload and 'campus_period_clock' in payload:
        academic_calendar = payload['academic_calendar']
        clock_table = payload['campus_period_clock']
        clock_source = 'payload'
    else:
        default_cal, default_clock = _load_default_timetable_reference()
        academic_calendar = payload.get('academic_calendar', default_cal)
        clock_table = payload.get('campus_period_clock', default_clock)
        clock_source = 'payload' if ('academic_calendar' in payload or 'campus_period_clock' in payload) else 'fixture_example'

    base_meta = dict(
        mode='timetable',
        action=action,
        query_id=payload.get('query_id'),
        request_revision=payload.get('request_revision'),
        after_date=after_raw,
        clock_source=clock_source,
    )

    if not isinstance(academic_calendar, dict) or not isinstance(academic_calendar.get('week1_monday'), str):
        msg = '缺少学期起始日历 academic_calendar.week1_monday'
        return dict(
            **base_meta,
            state='data_insufficient',
            mapping_result=None,
            form_conditions=known or None,
            condition_origins={},
            departure_intent=None,
            place_precision={},
            field_issues=[dict(field='academic_calendar', code='data_insufficient', message=msg)],
            clarification=dict(field='academic_calendar', question=msg, options=[]),
            recovery=dict(action='edit_conditions', stage='timetable'),
        )
    if not isinstance(clock_table, list):
        msg = '缺少校区节次时刻表 campus_period_clock'
        return dict(
            **base_meta,
            state='data_insufficient',
            mapping_result=None,
            form_conditions=known or None,
            condition_origins={},
            departure_intent=None,
            place_precision={},
            field_issues=[dict(field='campus_period_clock', code='data_insufficient', message=msg)],
            clarification=dict(field='campus_period_clock', question=msg, options=[]),
            recovery=dict(action='edit_conditions', stage='timetable'),
        )

    try:
        if action == 'single':
            mapped = to_single_course_condition(target_course, academic_calendar, clock_table, after_date)
        else:
            mapped = to_between_courses_condition(previous_course, target_course, academic_calendar, clock_table, after_date)
    except MappingError as exc:
        msg = str(exc)
        is_clock_missing = ('缺少节次时刻' in msg) or ('校区节次时刻表' in msg)
        state = 'data_insufficient' if is_clock_missing else 'needs_input'
        field = 'campus_period_clock' if is_clock_missing else 'courses'
        code = 'missing_period_clock' if is_clock_missing else 'mapping_error'
        return dict(
            **base_meta,
            state=state,
            mapping_result=None,
            form_conditions=known or None,
            condition_origins={},
            departure_intent=None,
            place_precision={},
            field_issues=[dict(field=field, code=code, message=msg)],
            clarification=dict(field=field, question=msg, options=[]),
            recovery=dict(action='edit_conditions', stage='timetable'),
        )

    return _compose_timetable_conditions(action, mapped, known, room_stop_map, base_meta)


def _run_normalized_timetable(payload):
    target = payload.get('target_course')
    previous = payload.get('previous_course')
    known = payload.get('known_conditions')
    if known is None:
        known = {}
    courses = [target] if previous is None else [previous, target]
    if not isinstance(known, dict) or any(
        not isinstance(course, dict) or any(
            not isinstance(course.get(key), str)
            for key in ('date', 'start_time', 'end_time', 'campus', 'room')
        ) for course in courses
    ):
        raise CliError(2, 'INVALID_REQUEST', '规范化课次须提供日期、起止时刻、校区及教室')
    for course in courses:
        start = f"{course['date']}T{course['start_time']}:00+08:00"
        end = f"{course['date']}T{course['end_time']}:00+08:00"
        if not (_is_valid_shanghai_datetime(start) and _is_valid_shanghai_datetime(end)) or end < start:
            raise CliError(2, 'INVALID_REQUEST', '规范化课次须有合法日期及起止时刻')

    action = 'single' if previous is None else 'between'
    meta = dict(query_id=payload.get('query_id'), request_revision=payload.get('request_revision'))
    mapped = dict(
        destination_campus=target.get('campus_code'),
        destination_campus_name=target['campus'],
        destination_room=target['room'],
        latest_arrival_at=f"{target['date']}T{target['start_time']}:00+08:00",
    )
    if previous is not None:
        if previous['date'] != target['date'] or previous['end_time'] > target['start_time']:
            message = '请选择同日且前课下课不晚于后课上课的两门课，或手动填写条件'
            return dict(
                **meta, state='needs_input', form_conditions=known, condition_origins={},
                place_precision={}, departure_intent='scheduled',
                clarification=dict(field='courses', question=message, options=[]),
                field_issues=[dict(field='courses', code='invalid_course_pair', message=message)],
                recovery=dict(action='edit_conditions', stage='timetable'),
            )
        mapped.update(
            origin_campus=previous.get('campus_code'),
            origin_campus_name=previous['campus'],
            origin_room=previous['room'],
            departure_mode='earliest',
            departure_at=f"{previous['date']}T{previous['end_time']}:00+08:00",
        )
    return _compose_timetable_conditions(action, mapped, known, None, meta)


def _compose_timetable_conditions(action, mapped, known, room_stop_map, base_meta):
    form_conditions = deepcopy(known)
    form_conditions.setdefault('timezone', 'Asia/Shanghai')
    condition_origins = {}
    place_precision = {}

    if action == 'single':
        dest_place, dest_prec = _resolve_course_place(
            mapped['destination_campus'],
            mapped['destination_campus_name'],
            mapped['destination_room'],
            room_stop_map,
        )
        form_conditions['destination'] = dest_place
        form_conditions['latest_arrival_at'] = mapped['latest_arrival_at']
        if known.get('origin') is not None:
            condition_origins['origin'] = 'user'
            origin_obj = known['origin']
            if isinstance(origin_obj, dict) and origin_obj.get('longitude') is not None:
                place_precision['origin'] = 'user_selected'
            else:
                place_precision['origin'] = 'campus'
        if known.get('departure_at') is not None:
            condition_origins['departure_at'] = 'user'
        condition_origins['destination'] = 'course'
        condition_origins['latest_arrival_at'] = 'course'
        place_precision['destination'] = dest_prec

        course_day = mapped['latest_arrival_at'][:10]
        field_issues = []
        clarification = None
        if form_conditions.get('origin') is None:
            field_issues.append(dict(field='origin', code='required', message='补填本次出行的起点'))
            clarification = dict(field='origin', question='补填本次出行的起点', options=[])
        elif form_conditions.get('departure_at') is None:
            msg = f'补填 {course_day} 的出发时刻或最早可离开时间'
            field_issues.append(dict(field='departure_at', code='required', message=msg))
            clarification = dict(field='departure_at', question=msg, options=[])

        state = 'needs_input' if field_issues else 'query_ready'
        recovery = dict(action='edit_conditions', stage='input') if field_issues else dict(action='none', stage=None)
    else:
        orig_place, orig_prec = _resolve_course_place(
            mapped['origin_campus'],
            mapped['origin_campus_name'],
            mapped['origin_room'],
            room_stop_map,
        )
        dest_place, dest_prec = _resolve_course_place(
            mapped['destination_campus'],
            mapped['destination_campus_name'],
            mapped['destination_room'],
            room_stop_map,
        )
        form_conditions['origin'] = orig_place
        form_conditions['destination'] = dest_place
        form_conditions['departure_mode'] = mapped['departure_mode']
        form_conditions['departure_at'] = mapped['departure_at']
        form_conditions['latest_arrival_at'] = mapped['latest_arrival_at']
        condition_origins.update(
            origin='course',
            departure_at='course',
            departure_mode='course',
            destination='course',
            latest_arrival_at='course',
        )
        place_precision['origin'] = orig_prec
        place_precision['destination'] = dest_prec
        field_issues = []
        clarification = None
        state = 'query_ready'
        recovery = dict(action='none', stage=None)

    return dict(
        **base_meta,
        state=state,
        mapping_result=mapped,
        form_conditions=form_conditions,
        condition_origins=condition_origins,
        departure_intent='scheduled',
        place_precision=place_precision,
        field_issues=field_issues,
        clarification=clarification,
        recovery=recovery,
    )


run_timetable_mode = run_timetable


def _parse_args(argv):
    parser = _StructuredArgumentParser(prog='run_query.py', add_help=True)
    parser.add_argument('--mode', choices=SUPPORTED_MODES, default=None, help='运行模式：query / trial / timetable / version')
    parser.add_argument(
        '--data',
        default=None,
        help='班次资料 JSON 或 SQLite 公开版本库路径（.sqlite/.sqlite3/.db），默认读取 samples/normal/plan-data.json',
    )
    parser.add_argument('--result-id', default=None, help='可选，覆盖本次响应的 result_id')
    parser.add_argument('--with-guide', action='store_true', help='输出同次查询的攻略内部快照')
    return parser.parse_args(argv)


def _parse_stdin_envelope(raw_text, cli_mode, cli_result_id):
    if not raw_text or not raw_text.strip():
        raise CliError(2, 'EMPTY_STDIN', 'stdin 不能为空，须传入 JSON 请求')
    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise CliError(2, 'INVALID_JSON', f'stdin 不是合法 JSON: {exc.msg}') from exc
    if not isinstance(parsed, dict):
        raise CliError(2, 'INVALID_REQUEST_ENVELOPE', 'stdin 顶层须为 JSON 对象')

    stdin_mode = parsed.get('mode')
    if stdin_mode is not None:
        if not isinstance(stdin_mode, str) or stdin_mode not in SUPPORTED_MODES:
            raise CliError(2, 'INVALID_MODE', f'不支持的 mode: {stdin_mode!r}')
        if cli_mode is not None and cli_mode != stdin_mode:
            raise CliError(2, 'MODE_CONFLICT', f'命令行 --mode={cli_mode} 与 stdin mode={stdin_mode} 不一致')

    mode = cli_mode or stdin_mode or 'query'

    if 'payload' in parsed:
        payload = parsed['payload']
        if not isinstance(payload, dict):
            raise CliError(2, 'INVALID_REQUEST_ENVELOPE', 'payload 须为 JSON 对象')
        envelope_result_id = parsed.get('result_id')
    else:
        payload = {k: v for k, v in parsed.items() if k != 'mode'}
        envelope_result_id = None

    resolved_result_id = cli_result_id if cli_result_id is not None else envelope_result_id
    if resolved_result_id is not None and (not isinstance(resolved_result_id, str) or not resolved_result_id.strip()):
        raise CliError(2, 'INVALID_REQUEST_ENVELOPE', 'result_id 须为非空字符串')

    return mode, payload, resolved_result_id


def main(argv=None):
    _configure_utf8_stdio()
    try:
        args = _parse_args(argv)
        raw_stdin = sys.stdin.read()
        mode, payload, result_id = _parse_stdin_envelope(raw_stdin, args.mode, args.result_id)

        if mode == 'query':
            data_path = args.data or os.environ.get(DATA_PATH_ENV) or DEFAULT_DATA_PATH
            plan_data = load_plan_data(data_path)
            result = run_query(payload, plan_data, result_id=result_id, with_timing=args.with_guide)
        elif mode == 'trial':
            data_path = args.data or os.environ.get(DATA_PATH_ENV) or DEFAULT_DATA_PATH
            plan_data = load_plan_data(data_path)
            result = run_trial(payload, plan_data, result_id=result_id, with_timing=args.with_guide)
        elif mode == 'timetable':
            result = run_timetable(payload)
        elif mode == 'version':
            data_path = args.data or os.environ.get(DATA_PATH_ENV) or DEFAULT_DATA_PATH
            result = _version_status(data_path, payload)
        else:
            raise CliError(2, 'INVALID_MODE', f'不支持的 mode: {mode!r}')

        if args.with_guide and mode in ('query', 'trial'):
            query_result = result if mode == 'query' else result.get('query_response')
            if query_result:
                query_result['_guide_snapshot'] = _guide_snapshot(query_result, plan_data)
                query_result['plan_display'] = _plan_display(query_result, plan_data)
        sys.stdout.write(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        return 0
    except CliError as exc:
        sys.stderr.write(json.dumps(dict(error_code=exc.error_code, message=exc.message), ensure_ascii=False) + '\n')
        return exc.exit_code
    except Exception as exc:  # pragma: no cover - 兜底未知异常
        sys.stderr.write(json.dumps(dict(error_code='INTERNAL_ERROR', message=str(exc)), ensure_ascii=False) + '\n')
        return 1


def _version_status(data_path, payload):
    plan_id, version_id = payload.get('plan_id'), payload.get('version_id')
    checked_at = payload.get('checked_at')
    if not _is_valid_shanghai_datetime(checked_at):
        raise CliError(2, 'INVALID_REQUEST', 'checked_at 须为合法上海时区日期时间')
    if is_sqlite_path(data_path):
        try:
            viewed = read_plan_version(data_path, plan_id, version_id)
            current = read_plan_version(data_path, plan_id)
        except PublishedStoreError as exc:
            raise CliError(3, 'DATA_LOAD_FAILED', '公开版本读取失败') from exc
        viewed = viewed and viewed['plan']
        current = current and current['plan']
    else:
        current = next((plan for plan in load_plan_data(data_path)['plans'] if plan['plan_id'] == plan_id), None)
        viewed = current if current and current['version_id'] == version_id else None
    if not viewed:
        return {'found': False}
    current_id = current and current['version_id']
    reasons = []
    if not current_id:
        reasons.append('withdrawn')
    elif current_id != version_id:
        reasons.append('updated')
    day = checked_at[:10]
    if day > (viewed.get('valid_to') or day):
        reasons.append('expired')
    if day < (viewed.get('valid_from') or day):
        reasons.append('not_yet_effective')
    if viewed.get('eligibility_state') in ('missing', 'conflict'):
        reasons.append('source_unverified')
    return dict(found=True, plan_id=plan_id, viewed_version_id=version_id,
                current_published_version_id=current_id, viewed_version_usable=not reasons,
                change_reasons=reasons, checked_at=checked_at)


def _reservation_for(plan, identity):
    """攻略初次展示和后续追问共用本次乘车人的预约要求。"""
    if identity in plan.get('reservation_exempt_identities', []):
        return dict(status='not_required', channel=None, deadline_rule=None)
    reservation = dict(status=plan.get('reservation_state') or 'unspecified',
                       channel=plan.get('reservation_channel'),
                       deadline_rule=plan.get('reservation_deadline_rule'))
    if standby := plan.get('reservation_standby_note'):
        reservation['standby_note'] = standby
        reservation['deadline_rule'] = (reservation['deadline_rule'] or '') + standby
    return reservation


def _place_detail(place_id, place):
    return dict(
        place_id=place_id,
        name=place.get('name'),
        address=place.get('address'),
        official_labels=list(place['official_labels']) if isinstance(place.get('official_labels'), list) else [],
        coordinates=dict(
            longitude=place.get('longitude'),
            latitude=place.get('latitude'),
            coordinate_system=place.get('coordinate_system'),
        ),
    )


def _leg_detail(leg, selected_trip=None):
    route_note = (selected_trip.get('route_note') if selected_trip else None) or leg.get('route_note')
    # 同一线路不同班次的停靠点可不同。直达班次的空列表也要覆盖线路默认值。
    intermediate = (selected_trip or {}).get('intermediate_stops', leg.get('intermediate_stops'))
    return dict(
        line_name=leg.get('line_name'),
        line_direction=leg.get('line_direction'),
        direction=leg.get('direction'),
        stop_count=leg.get('stop_count'),
        intermediate_stops=list(intermediate) if isinstance(intermediate, list) else None,
        route_note=route_note,
        first_train=leg.get('official_first_train'),
        last_train=leg.get('official_last_train'),
    )


def _boarding_places(plan_data, result):
    places = {p['place_id']: p for p in plan_data.get('places', []) if p.get('place_id')}
    # 未请求接驳的原接口继续使用车站公布坐标。接驳方案与地图使用同一进站口。
    if not result.get('access_notice') and not any(c.get('access_mode') for c in result['candidate_outcomes']):
        return places
    station = places.get('METRO-CHANGJIDONGLU', {})
    entry = next((e for e in station.get('entrances', []) if e.get('recommended_from') == 'STOP-JD-NORTH-GATE'), None)
    if entry:
        places[station['place_id']] = dict(station, name='昌吉东路站（' + entry['entrance_id'] + '号口）',
            address=entry['street'], longitude=entry['longitude'], latitude=entry['latitude'],
            coordinate_system=entry['coordinate_system'])
    return places


def _plan_display(result, plan_data):
    """展示文字与行程取自同一次公开版本读取，不返回整份班次表。"""
    places_by_id = _boarding_places(plan_data, result)
    plans = {p['plan_id']: p for p in plan_data['plans']}
    display = {}
    for item in result['candidate_outcomes']:
        plan = plans[item['plan_id']]
        steps = (item.get('itinerary') or {}).get('steps', [])
        point_ids = {step.get(key) for step in steps for key in ('from', 'to')}
        legs = plan.get('legs') or []
        trip_id_by_leg = {
            step['leg_id']: step['trip_id']
            for step in steps
            if step.get('type') == 'ride' and step.get('leg_id') and step.get('trip_id')
        }
        leg_details = {}
        for leg in legs:
            leg_id = leg.get('leg_id')
            if not leg_id:
                continue
            trip_id = trip_id_by_leg.get(leg_id)
            selected_trip = (
                next((t for t in leg.get('trips') or [] if t.get('trip_id') == trip_id), None)
                if trip_id
                else None
            )
            detail = _leg_detail(leg, selected_trip)
            # 从运行间隔展开的班次没有单独公布发车时刻。
            if selected_trip and not selected_trip.get('window_id'):
                detail['fixed_departure'] = True
            if any(value is not None for value in detail.values()):
                leg_details[leg_id] = detail
        diagnosis = item.get('diagnosis') or {}
        evidence = []
        # 诊断中的班次按乘车段排列。只使用已公布的时刻，不从编号猜测。
        for leg, trip_id in zip(legs, diagnosis.get('earliest_arrival_trip_ids', [])):
            trip = next((t for t in leg.get('trips') or [] if t.get('trip_id') == trip_id), {})
            evidence.append(dict(line_name=leg.get('line_name'), departure=trip.get('departure_time_official')))
        # 公开资料保留原名。预约条件单列，按本次身份展示。
        name = plan.get('name')
        if len(legs) == 1 and legs[0].get('line_name') and name == legs[0]['line_name'] + '（学生须预约）':
            name = legs[0]['line_name']
        reservation = (_reservation_for(plan, result['conditions'].get('identity_category'))
                       if item.get('itinerary') else None)
        current = dict(
            version_id=item['version_id'], name=name,
            place_names={key: places_by_id[key]['name'] for key in sorted(point_ids - {None})
                         if key in places_by_id and places_by_id[key].get('name')},
            place_details={key: _place_detail(key, places_by_id[key]) for key in sorted(point_ids - {None})
                           if key in places_by_id},
            line_names={leg['leg_id']: leg['line_name'] for leg in legs if leg.get('leg_id') and leg.get('line_name')},
            leg_details=leg_details,
            reservation_state=reservation['status'] if reservation else None,
            reservation=reservation,
            credential_note=plan.get('credential_note'),
            earliest_rides=evidence,
        )
        if item.get('access_mode'):
            access_display = {key: current[key] for key in ('name', 'leg_details', 'earliest_rides')}
            if item['access_mode'] == 'cycle':
                # 只更新骑行候选的首段说明，保留共享线路的原文和后续换乘指引。
                access_display['name'] = (name or '').replace('步行至', '骑行至', 1)
                if current['credential_note']:
                    access_display['credential_note'] = current['credential_note'].replace(
                        '步行至昌吉东路站', '骑行至昌吉东路站', 1)
            item['access_display'] = access_display
        if item['plan_id'] not in display or (reservation and not display[item['plan_id']]['reservation']):
            display[item['plan_id']] = current
    return display


def _guide_snapshot(result, plan_data):
    places = _boarding_places(plan_data, result)
    plans = {plan['plan_id']: plan for plan in plan_data['plans']}
    guides = {}
    for outcome in result['candidate_outcomes']:
        itinerary = outcome.get('itinerary')
        if not itinerary:
            continue
        plan = plans[outcome['plan_id']]
        reservation = _reservation_for(plan, result['conditions'].get('identity_category'))
        rides = []
        for index, step in enumerate(itinerary['steps']):
            if step['type'] != 'ride':
                continue
            stop = places.get(step['from'], {})
            alighting = places.get(step['to'], {})
            leg = next((leg for leg in plan['legs'] if leg['leg_id'] == step['leg_id']), {})
            selected_trip = next(
                (t for t in leg.get('trips') or [] if t.get('trip_id') == step.get('trip_id')),
                None,
            )
            detail = _leg_detail(leg, selected_trip)
            rides.append(dict(
                step_index=index,
                **detail,
                from_name=stop.get('name') or step['from'],
                to_name=alighting.get('name') or step['to'],
                boarding_point=dict(
                    place_id=step['from'], name=stop.get('name'), address=stop.get('address'),
                    coordinates=dict(longitude=stop.get('longitude'), latitude=stop.get('latitude'),
                                     coordinate_system=stop.get('coordinate_system')),
                ),
                alighting_point=dict(
                    place_id=step['to'], name=alighting.get('name'), address=alighting.get('address'),
                    coordinates=dict(longitude=alighting.get('longitude'), latitude=alighting.get('latitude'),
                                     coordinate_system=alighting.get('coordinate_system')),
                ),
                reservation=reservation, missing_fields=itinerary['reservation_missing_fields'],
            ))
        guides[itinerary['itinerary_id']] = rides
    return guides


if __name__ == '__main__':
    sys.exit(main())
