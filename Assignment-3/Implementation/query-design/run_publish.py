"""维护后台发布入口（stdin JSON → stdout JSON，错误码输出到 stderr）。

供 Node.js 维护后台以子进程调用，读写与查询入口相同的 SQLite 公开版本库：
- init：用基准资料初始化公开版本库；overwrite=true 时清空公开版本并恢复基准，不动草稿表。
- read：读取方案当前公开版或指定版本的班次、上下车点与来源。草稿页据此显示原公开内容，
  发布结果不明时按目标版本号核查是否已发布。
- check：按草稿的发车时刻生成新版并执行程序检查，不写入公开版本库。
- impact：对同一份公开资料及其内存中的调整副本执行相同查询，仅返回维护预览所需的方案。
- publish：重新执行检查，基线版本仍为当前公开版时在单事务内发布新版。
  同一请求在发布成功后重复提交，返回原发布结果，不生成第二个版本。

退出码约定：
- 0：业务结果写入 stdout JSON（含 not_found、blocked、version_conflict）。
- 2：INVALID_ARGS / EMPTY_STDIN / INVALID_JSON / INVALID_ACTION / INVALID_REQUEST（参数或请求格式错误）。
- 3：STORE_FAILED（公开版本库或基准资料读写失败，发布事务已回滚）。
- 1：INTERNAL_ERROR（未预期运行时异常）。
"""
from copy import deepcopy
import json
import os
from pathlib import Path
import re
import sqlite3
import sys

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from published_store import (  # noqa: E402
    HHMM_RE,
    PublishedStoreError,
    VersionConflictError,
    apply_departure_time_update,
    init_published_db,
    is_sqlite_path,
    load_published_snapshot,
    publish_plan_version,
    read_plan_version,
)
from run_query import (  # noqa: E402
    DATA_PATH_ENV,
    CliError,
    _configure_utf8_stdio,
    _StructuredArgumentParser,
    _validate_plan_data_structure,
    _guide_snapshot,
    run_query,
)

DEFAULT_BASE_DATA = ROOT / 'data' / 'demo-route.json'
VERSION_SUFFIX_RE = re.compile(r'^(.*-)(\d+)$')
ALLOWED_KEYS = {
    'init': {'action', 'base_data', 'overwrite'},
    'read': {'action', 'plan_id', 'version_id', 'trip_id'},
    'check': {
        'action', 'plan_id', 'base_version_id', 'trip_id', 'departure_time',
        'change_summary', 'new_version_id', 'new_trip_id',
    },
}
ALLOWED_KEYS['publish'] = ALLOWED_KEYS['check']
ALLOWED_KEYS['impact'] = ALLOWED_KEYS['check'] | {'conditions'}
ALLOWED_KEYS['preview_plan'] = {'action', 'base_version_id', 'plan', 'conditions'}


def _issue(code, field, message):
    return dict(code=code, field=field, message=message)


def _hhmm(offset_s):
    """秒偏移转 HH:MM；跨午夜到达标为 HH:MM+1。"""
    day, rem = divmod(offset_s, 86400)
    text = f'{rem // 3600:02d}:{rem % 3600 // 60:02d}'
    return text if day == 0 else f'{text}+{day}'


def _offset(hhmm):
    hh, mm = map(int, hhmm.split(':'))
    return hh * 3600 + mm * 60


def _require_str(payload, key):
    value = payload.get(key)
    if not isinstance(value, str) or not value.strip():
        raise CliError(2, 'INVALID_REQUEST', f'{key} 须为非空字符串')
    return value


def _require_text(payload, key):
    value = payload.get(key)
    if not isinstance(value, str):
        raise CliError(2, 'INVALID_REQUEST', f'{key} 须为字符串（可为空字符串，由检查给出提示）')
    return value


def _optional_str(payload, key):
    value = payload.get(key)
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip():
        raise CliError(2, 'INVALID_REQUEST', f'{key} 须为非空字符串或省略')
    return value


def _store_path(cli_db):
    raw = cli_db or os.environ.get(DATA_PATH_ENV)
    if not raw:
        raise CliError(2, 'INVALID_ARGS', f'请用 --db 或环境变量 {DATA_PATH_ENV} 指定 SQLite 公开版本库路径')
    path = Path(raw)
    if not is_sqlite_path(path):
        raise CliError(2, 'INVALID_ARGS', f'发布入口只接受 SQLite 公开版本库（.sqlite / .sqlite3 / .db）: {path}')
    return path


def _find_trip(plan, trip_id):
    for leg in plan.get('legs') or []:
        for trip in leg.get('trips') or []:
            if trip.get('trip_id') == trip_id:
                return leg, trip
    return None, None


def _place_ref(place_id, places):
    place = places.get(place_id) or {}
    return dict(place_id=place_id, name=place.get('name'))


def _trip_view(plan, leg, trip, places):
    return dict(
        plan_id=plan['plan_id'],
        version_id=plan['version_id'],
        leg_id=leg.get('leg_id'),
        line_name=leg.get('line_name'),
        trip_id=trip['trip_id'],
        calendar_id=trip.get('calendar_id'),
        departure_time=_hhmm(trip['departure_offset_s']),
        arrival_time=_hhmm(trip['arrival_offset_s']),
        arrival_time_basis=leg.get('arrival_time_basis'),
        origin=_place_ref(leg.get('from'), places),
        destination=_place_ref(leg.get('to'), places),
    )


def _snapshot_lookups(snapshot):
    places = {p['place_id']: p for p in snapshot.get('places') or [] if isinstance(p, dict) and p.get('place_id')}
    sources = {s['evidence_id']: s for s in snapshot.get('sources') or [] if isinstance(s, dict)}
    return places, sources


def _source_views(plan, sources):
    views = []
    for ref in plan.get('source_refs') or []:
        src = sources.get(ref) or {}
        views.append(dict(
            evidence_id=ref,
            title=src.get('title'),
            publisher=src.get('publisher'),
            reference=src.get('reference'),
        ))
    return views


def _load_snapshot(db_path):
    if not Path(db_path).is_file():
        raise CliError(3, 'STORE_FAILED', f'公开版本库文件不存在: {db_path}')
    return load_published_snapshot(db_path)


def _next_version_id(version_id):
    match = VERSION_SUFFIX_RE.match(version_id)
    if match is None:
        return None
    return f'{match.group(1)}{int(match.group(2)) + 1}'


def _renamed_trip_id(trip_id, old_time, new_time):
    """班次号以原发车时刻 HHMM 结尾时，随新时刻改名（JD-SP-DB-1630 → JD-SP-DB-1640）。"""
    old_tag = old_time.replace(':', '')
    if trip_id.endswith(f'-{old_tag}'):
        return trip_id[: -len(old_tag)] + new_time.replace(':', '')
    return trip_id


def init_store(db_path, payload):
    base_data = payload.get('base_data', str(DEFAULT_BASE_DATA))
    overwrite = payload.get('overwrite', False)
    if not isinstance(base_data, str) or not base_data.strip():
        raise CliError(2, 'INVALID_REQUEST', 'base_data 须为基准资料 JSON 路径或省略')
    if type(overwrite) is not bool:
        raise CliError(2, 'INVALID_REQUEST', 'overwrite 须为 true 或 false')

    if Path(db_path).is_file() and not overwrite:
        try:
            existing = load_published_snapshot(db_path)
        except PublishedStoreError:
            existing = None
        if existing is not None:
            return dict(
                action='init',
                state='already_initialized',
                plan_count=len(existing['plans']),
                message='公开版本库已有公开资料，未改动。恢复基准资料时传入 overwrite=true。',
            )

    init_published_db(db_path, base_data, overwrite=overwrite)
    snapshot = load_published_snapshot(db_path)
    return dict(
        action='init',
        state='initialized',
        plan_count=len(snapshot['plans']),
        base_data=base_data,
    )


def read_published(db_path, payload):
    plan_id = _require_str(payload, 'plan_id')
    version_id = _optional_str(payload, 'version_id')
    trip_id = _optional_str(payload, 'trip_id')

    snapshot = _load_snapshot(db_path)
    places, sources = _snapshot_lookups(snapshot)
    record = read_plan_version(db_path, plan_id, version_id)
    if record is None:
        target = f'{plan_id} / {version_id}' if version_id else plan_id
        return dict(action='read', state='not_found', plan_id=plan_id, version_id=version_id,
                    message=f'公开版本库中没有 {target}。')

    plan = record['plan']
    trips = [
        _trip_view(plan, leg, trip, places)
        for leg in plan.get('legs') or []
        for trip in leg.get('trips') or []
    ]
    if trip_id is not None:
        trips = [t for t in trips if t['trip_id'] == trip_id]
        if not trips:
            return dict(action='read', state='not_found', plan_id=plan_id, version_id=record['version_id'],
                        message=f"方案 {plan_id} 的版本 {record['version_id']} 中没有班次 {trip_id}。")

    return dict(
        action='read',
        state='ok',
        plan_id=plan_id,
        version_id=record['version_id'],
        is_current=record['is_current'],
        plan_name=plan.get('name'),
        published_at=record['published_at'],
        change_summary=record['change_summary'],
        trips=trips,
        sources=_source_views(plan, sources),
    )


def _parse_update_request(payload):
    return dict(
        plan_id=_require_str(payload, 'plan_id'),
        base_version_id=_require_str(payload, 'base_version_id'),
        trip_id=_require_str(payload, 'trip_id'),
        departure_time=_require_text(payload, 'departure_time'),
        change_summary=_require_text(payload, 'change_summary'),
        new_version_id=_optional_str(payload, 'new_version_id'),
        new_trip_id=_optional_str(payload, 'new_trip_id'),
    )


def _with_updated_plan(snapshot, new_plan):
    candidate = deepcopy(snapshot)
    candidate['plans'] = [new_plan if p['plan_id'] == new_plan['plan_id'] else p for p in candidate['plans']]
    return candidate


def _build_update(req, base_record, snapshot):
    """以基线版本为底生成新版并执行程序检查；班次不存在时返回 None。"""
    plan = base_record['plan']
    leg, trip = _find_trip(plan, req['trip_id'])
    if trip is None:
        return None

    issues = []
    reminders = []
    old_time = _hhmm(trip['departure_offset_s'])
    new_time = req['departure_time']
    time_ok = HHMM_RE.match(new_time) is not None
    if not time_ok:
        issues.append(_issue('invalid_departure_time', 'departure_time', '请输入 24 小时制的发车时间，例如 16:40。'))
    elif new_time == old_time:
        issues.append(_issue('unchanged_departure_time', 'departure_time',
                             f'发车时间与公开版相同（{old_time}），没有可发布的改动。'))
    else:
        new_offset = _offset(new_time)
        for other in leg.get('trips') or []:
            if other is not trip and other.get('departure_offset_s') == new_offset:
                issues.append(_issue(
                    'duplicate_departure_time', 'departure_time',
                    f"{leg.get('line_name') or leg.get('leg_id')} 已有 {new_time} 发车的班次 {other.get('trip_id')}。",
                ))
                break

    if not req['change_summary'].strip():
        issues.append(_issue('missing_change_summary', 'change_summary', '请填写变更摘要。'))

    new_version_id = req['new_version_id'] or _next_version_id(base_record['version_id'])
    if new_version_id is None:
        issues.append(_issue('missing_new_version_id', 'new_version_id',
                             f"原版本号 {base_record['version_id']} 不以数字结尾，请提供 new_version_id。"))

    time_accepted = time_ok and not any(item['field'] == 'departure_time' for item in issues)
    new_trip_id = req['new_trip_id'] or (
        _renamed_trip_id(req['trip_id'], old_time, new_time) if time_accepted else req['trip_id']
    )
    if new_trip_id != req['trip_id'] and _find_trip(plan, new_trip_id)[1] is not None:
        issues.append(_issue('duplicate_trip_id', 'new_trip_id', f'方案中已有班次号 {new_trip_id}。'))

    new_plan = None
    if not issues:
        try:
            new_plan = apply_departure_time_update(
                plan,
                new_version_id=new_version_id,
                from_trip_id=req['trip_id'],
                new_departure_time=new_time,
                new_trip_id=new_trip_id if new_trip_id != req['trip_id'] else None,
            )
        except PublishedStoreError as exc:
            issues.append(_issue('plan_update_failed', 'departure_time', str(exc)))

    if new_plan is not None:
        candidate = _with_updated_plan(snapshot, new_plan)
        try:
            _validate_plan_data_structure(candidate, '发布检查')
        except CliError as exc:
            issues.append(_issue('plan_invalid', None, exc.message))
            new_plan = None

    preview = dict(
        plan_id=req['plan_id'],
        base_version_id=base_record['version_id'],
        version_id=new_version_id,
        itinerary_id=new_plan['itinerary_id'] if new_plan else None,
        trip_id=req['trip_id'],
        new_trip_id=new_trip_id,
        from_departure_time=old_time,
        departure_time=new_time,
        arrival_time=None,
        change_summary=req['change_summary'],
    )
    if new_plan is not None:
        new_leg, new_trip = _find_trip(new_plan, new_trip_id)
        preview['arrival_time'] = _hhmm(new_trip['arrival_offset_s'])
        if new_leg.get('official_arrival_published') is False:
            ride_min = (new_trip['arrival_offset_s'] - new_trip['departure_offset_s']) // 60
            reminders.append(_issue(
                'estimated_arrival', 'arrival_time',
                f"官方时刻表未公布到达时刻，按原班次行车时长 {ride_min} 分钟推算为 {preview['arrival_time']}。",
            ))

    return dict(issues=issues, reminders=reminders, new_plan=new_plan, preview=preview)


def _conflict(action, req, current_version_id):
    return dict(
        action=action,
        state='version_conflict',
        plan_id=req['plan_id'],
        base_version_id=req['base_version_id'],
        current_version_id=current_version_id,
        message=f"公开版本已从 {req['base_version_id']} 变为 {current_version_id}。请重新读取公开版并核对草稿。",
    )


def _prepare(action, db_path, payload):
    req = _parse_update_request(payload)
    snapshot = _load_snapshot(db_path)
    current = read_plan_version(db_path, req['plan_id'])
    if current is None:
        return req, snapshot, None, dict(action=action, state='not_found', plan_id=req['plan_id'],
                                         message=f"公开版本库中没有方案 {req['plan_id']}。")
    if current['version_id'] != req['base_version_id']:
        return req, snapshot, current, _conflict(action, req, current['version_id'])

    built = _build_update(req, current, snapshot)
    if built is None:
        return req, snapshot, current, dict(
            action=action, state='not_found', plan_id=req['plan_id'], version_id=current['version_id'],
            message=f"方案 {req['plan_id']} 的版本 {current['version_id']} 中没有班次 {req['trip_id']}。",
        )
    if built['preview']['version_id'] and read_plan_version(db_path, req['plan_id'], built['preview']['version_id']):
        built['issues'].append(_issue('version_exists', 'new_version_id',
                                      f"版本号 {built['preview']['version_id']} 已存在。"))
        built['new_plan'] = None

    result = dict(
        action=action,
        state='blocked' if built['issues'] else 'passed',
        plan_id=req['plan_id'],
        base_version_id=req['base_version_id'],
        current_version_id=current['version_id'],
        blocking_issues=built['issues'],
        reminders=built['reminders'],
        preview=built['preview'],
    )
    return req, snapshot, current, dict(result, _new_plan=built['new_plan'])


def check_update(db_path, payload):
    _req, _snapshot, _current, result = _prepare('check', db_path, payload)
    result.pop('_new_plan', None)
    return result


def _impact_plans(snapshot, conditions):
    # 只投影维护端所需的时间、费用和乘车步骤，不生成公开结果访问凭据或反馈入口。
    result = run_query(dict(query_id='maintenance-impact', request_revision=1, conditions=conditions), snapshot)
    if not result['coverage_complete'] or result['overall_state'] not in ('results', 'no_match'):
        return None
    rides = _guide_snapshot(result, snapshot)
    names = {plan['plan_id']: plan['name'] for plan in snapshot['plans']}
    plans = {}
    for outcome in result['candidate_outcomes']:
        itinerary = outcome.get('itinerary')
        if not itinerary:
            continue
        key = itinerary['itinerary_id']
        labels = [{k: ride.get(k) for k in ('step_index', 'line_name', 'from_name', 'to_name')}
                  for ride in rides[key]]
        plans[key] = dict(
            plan_id=outcome['plan_id'], name=names[outcome['plan_id']], rides=labels,
            arrive_at=itinerary['arrive_at'], duration_s=itinerary['duration_s'],
            total_fare_fen=itinerary['total_fare_fen'], steps=itinerary['steps'],
        )
    ranking = result['ranking']
    return [plans[key] for key in ranking['ranked'] + ranking['unranked']]


def preview_plan(db_path, payload):
    """用维护端生成的完整线路试算，始终只读当前公开库。"""
    snapshot = _load_snapshot(db_path)
    updated = payload.get('plan')
    conditions = payload.get('conditions')
    if not isinstance(updated, dict) or not isinstance(conditions, dict):
        raise CliError(2, 'INVALID_REQUEST', '缺少试算线路或出行条件。')
    current = next((p for p in snapshot['plans'] if p['plan_id'] == updated.get('plan_id')), None)
    if not current or current['version_id'] != payload.get('base_version_id'):
        return dict(state='conflict', message='公开班次已更新，请重新检查。')
    candidate = _with_updated_plan(snapshot, updated)
    _validate_plan_data_structure(candidate, '发布试算')
    before = _impact_plans(snapshot, conditions)
    after = _impact_plans(candidate, conditions)
    if before is None or after is None:
        return dict(state='incomplete', message='当前试算条件不在资料覆盖范围内，请检查日期及方向。')
    return dict(state='ready', before=before, after=after)


def preview_impact(db_path, payload):
    conditions = payload.get('conditions')
    if not isinstance(conditions, dict):
        raise CliError(2, 'INVALID_REQUEST', '试算需要完整的查询条件。')
    _, snapshot, _, result = _prepare('impact', db_path, payload)
    updated = result.pop('_new_plan', None)
    if result['state'] != 'passed':
        return result
    before = _impact_plans(snapshot, conditions)
    after = _impact_plans(_with_updated_plan(snapshot, updated), conditions)
    if before is None or after is None:
        return dict(action='impact', state='incomplete', message='查询资料不完整，无法对比全部方案。')
    return dict(action='impact', state='ready', preview=result['preview'], before=before, after=after)


def _published_result(req, record, places, *, replayed):
    plan = record['plan']
    trip_id = req['new_trip_id'] or None
    trips = [
        _trip_view(plan, leg, trip, places)
        for leg in plan.get('legs') or []
        for trip in leg.get('trips') or []
    ]
    return dict(
        action='publish',
        state='published',
        replayed=replayed,
        plan_id=req['plan_id'],
        previous_version_id=req['base_version_id'],
        version_id=record['version_id'],
        itinerary_id=plan.get('itinerary_id'),
        published_at=record['published_at'],
        change_summary=record['change_summary'],
        trip=next((t for t in trips if trip_id and t['trip_id'] == trip_id), None),
        trips=trips,
    )


def _detect_replay(db_path, req, snapshot, current):
    """当前公开版正是本请求此前发布的结果时返回该记录。"""
    base_record = read_plan_version(db_path, req['plan_id'], req['base_version_id'])
    if base_record is None:
        return None
    built = _build_update(req, base_record, snapshot)
    if built is None or built['issues'] or built['new_plan'] is None:
        return None
    if built['preview']['version_id'] != current['version_id']:
        return None
    if built['new_plan'] != current['plan'] or req['change_summary'] != current['change_summary']:
        return None
    return built


def publish_update(db_path, payload):
    req, snapshot, current, result = _prepare('publish', db_path, payload)
    places, _sources = _snapshot_lookups(snapshot)

    if result['state'] == 'version_conflict':
        built = _detect_replay(db_path, req, snapshot, current)
        if built is None:
            return result
        req = dict(req, new_trip_id=built['preview']['new_trip_id'])
        return _published_result(req, current, places, replayed=True)

    new_plan = result.pop('_new_plan', None)
    if result['state'] != 'passed':
        return result

    try:
        publish_plan_version(
            db_path,
            req['plan_id'],
            new_plan,
            expected_base_version_id=req['base_version_id'],
            change_summary=req['change_summary'],
        )
    except VersionConflictError:
        latest = read_plan_version(db_path, req['plan_id'])
        return _conflict('publish', req, latest['version_id'] if latest else None)

    record = read_plan_version(db_path, req['plan_id'], new_plan['version_id'])
    req = dict(req, new_trip_id=result['preview']['new_trip_id'])
    published = _published_result(req, record, places, replayed=False)
    published['reminders'] = result['reminders']
    return published


ACTIONS = {
    'init': init_store,
    'read': read_published,
    'check': check_update,
    'impact': preview_impact,
    'preview_plan': preview_plan,
    'publish': publish_update,
}


def _parse_args(argv):
    parser = _StructuredArgumentParser(prog='run_publish.py', add_help=True)
    parser.add_argument(
        '--db',
        default=None,
        help=f'SQLite 公开版本库路径；省略时读取环境变量 {DATA_PATH_ENV}',
    )
    return parser.parse_args(argv)


def _parse_stdin(raw_text):
    if not raw_text or not raw_text.strip():
        raise CliError(2, 'EMPTY_STDIN', 'stdin 不能为空，须传入 JSON 请求')
    try:
        payload = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise CliError(2, 'INVALID_JSON', f'stdin 不是合法 JSON: {exc.msg}') from exc
    if not isinstance(payload, dict):
        raise CliError(2, 'INVALID_REQUEST', 'stdin 顶层须为 JSON 对象')
    action = payload.get('action')
    if action not in ACTIONS:
        raise CliError(2, 'INVALID_ACTION', f'不支持的 action: {action!r}，可用 {" / ".join(ACTIONS)}')
    unknown = sorted(set(payload) - ALLOWED_KEYS[action])
    if unknown:
        raise CliError(2, 'INVALID_REQUEST', f'{action} 请求包含不支持的字段: {", ".join(unknown)}')
    return payload


def main(argv=None):
    _configure_utf8_stdio()
    try:
        args = _parse_args(argv)
        payload = _parse_stdin(sys.stdin.read())
        db_path = _store_path(args.db)
        result = ACTIONS[payload['action']](db_path, payload)
        sys.stdout.write(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        return 0
    except CliError as exc:
        sys.stderr.write(json.dumps(dict(error_code=exc.error_code, message=exc.message), ensure_ascii=False) + '\n')
        return exc.exit_code
    except (PublishedStoreError, sqlite3.Error) as exc:
        sys.stderr.write(json.dumps(dict(error_code='STORE_FAILED', message=str(exc)), ensure_ascii=False) + '\n')
        return 3
    except Exception as exc:  # pragma: no cover - 兜底未知异常
        sys.stderr.write(json.dumps(dict(error_code='INTERNAL_ERROR', message=str(exc)), ensure_ascii=False) + '\n')
        return 1


if __name__ == '__main__':
    sys.exit(main())
