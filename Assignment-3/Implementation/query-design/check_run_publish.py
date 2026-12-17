"""只读离线核验 run_publish.py：初始化、读取、发布检查、发布、重复提交、过期基线与命令行退出码。

全部写入发生在临时目录，不改动仓库文件。发布前后用 run_query 读取同一 SQLite，
核对结果与 data/expected/04-publish-version-update.json 一致。
"""
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

QUERY_DESIGN_DIR = Path(__file__).resolve().parent
if str(QUERY_DESIGN_DIR) not in sys.path:
    sys.path.insert(0, str(QUERY_DESIGN_DIR))

from run_publish import check_update, init_store, preview_impact, publish_update, read_published  # noqa: E402
from run_query import DATA_PATH_ENV, load_plan_data, run_query  # noqa: E402

PUB_EXPECTED_PATH = QUERY_DESIGN_DIR / 'data' / 'expected' / '04-publish-version-update.json'
RUN_PUBLISH_SCRIPT = QUERY_DESIGN_DIR / 'run_publish.py'


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def run_cli(payload, *, db_arg=None, env_db=None, raw_stdin=None):
    cmd = [sys.executable, '-B', str(RUN_PUBLISH_SCRIPT)]
    if db_arg is not None:
        cmd.extend(['--db', str(db_arg)])
    env = dict(os.environ)
    env.pop(DATA_PATH_ENV, None)
    if env_db is not None:
        env[DATA_PATH_ENV] = str(env_db)
    stdin = raw_stdin if raw_stdin is not None else json.dumps(payload, ensure_ascii=False)
    proc = subprocess.run(cmd, input=stdin.encode('utf-8'), capture_output=True, env=env, check=False)
    stderr = proc.stderr.decode('utf-8')
    error_code = json.loads(stderr)['error_code'] if stderr.strip() else None
    stdout = json.loads(proc.stdout.decode('utf-8')) if proc.stdout.strip() else None
    return proc.returncode, error_code, stdout


def codes(items):
    return [item['code'] for item in items]


def query_snapshot(db_path, query_id, revision, conditions):
    result = run_query(
        dict(query_id=query_id, request_revision=revision, conditions=conditions),
        load_plan_data(db_path),
    )
    by_plan = {c['plan_id']: c for c in result['candidate_outcomes']}
    return result, by_plan


def main():
    checks = []
    expected = json.loads(PUB_EXPECTED_PATH.read_text(encoding='utf-8'))
    patch = expected['published_change_patch']
    trip_patch = patch['updated_trip']
    conditions = expected['shared_query_conditions']

    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / 'published.sqlite'

        # 1. 初始化与重复初始化
        first = init_store(db_path, dict(action='init'))
        check(checks, 'init 用 demo-route.json 初始化 7 条公开方案',
              [first['state'], first['plan_count']], ['initialized', 7])
        again = init_store(db_path, dict(action='init'))
        check(checks, '已有公开资料时 init 不改动并返回 already_initialized',
              again['state'], 'already_initialized')

        # 维护后台草稿表与公开表同库，验证 overwrite 只重置公开表
        conn = sqlite3.connect(str(db_path))
        with conn:
            conn.execute('CREATE TABLE maintenance_drafts (draft_id TEXT PRIMARY KEY, departure_time TEXT NOT NULL) STRICT')
            conn.execute("INSERT INTO maintenance_drafts VALUES ('demo', '16:40')")
        conn.close()
        reset = init_store(db_path, dict(action='init', overwrite=True))
        conn = sqlite3.connect(str(db_path))
        draft_rows = conn.execute('SELECT COUNT(*) FROM maintenance_drafts').fetchone()[0]
        conn.close()
        check(checks, 'overwrite=true 恢复基准公开资料且保留维护草稿表',
              [reset['state'], reset['plan_count'], draft_rows], ['initialized', 7, 1])

        # 2. 读取公开版
        read_v1 = read_published(db_path, dict(action='read', plan_id='P-JD-SP-SHUTTLE', trip_id='JD-SP-DB-1630'))
        trip_v1 = read_v1['trips'][0]
        check(checks, 'read 返回定班车 16:30 班次的版本、时刻与上下车点名称',
              [read_v1['state'], read_v1['version_id'], read_v1['is_current'], trip_v1['departure_time'],
               trip_v1['arrival_time'], trip_v1['origin']['name'], trip_v1['destination']['name']],
              ['ok', 'V-JD-SP-SHUTTLE-1', True, '16:30', '17:25', '广楼南侧（G楼南侧）',
               '四平校区西南门（赤峰路200号停车场）'])
        check(checks, 'read 返回方案引用的官方来源',
              [s['evidence_id'] for s in read_v1['sources']],
              ['E-TJ-STUDENT-BUS-202605', 'E-TJ-TEACHER-BUS-202609', 'E-TJ-HOLIDAY-202610-STUDENT'])
        all_plans = [
            read_published(db_path, dict(action='read', plan_id=pid))
            for pid in ('P-JD-SP-SHUTTLE', 'P-JD-SP-TEACHER', 'P-JD-SP-BEIAN', 'P-JD-HQ-L11-METRO', 'P-JD-HQ-DZ1-METRO',
                        'P-JD-SP-CJDL-METRO', 'P-JD-HQ-CJDL-METRO')
        ]
        check(checks, 'read 可读取全部 7 条方案（地铁频率窗口段不列为班次）',
              [p['state'] for p in all_plans], ['ok'] * 7)
        check(checks, 'read 未知方案与未知班次返回 not_found',
              [read_published(db_path, dict(action='read', plan_id='P-NONE'))['state'],
               read_published(db_path, dict(action='read', plan_id='P-JD-SP-SHUTTLE', trip_id='JD-SP-DB-9999'))['state']],
              ['not_found', 'not_found'])

        # 3. 程序检查：阻止发布的问题
        base_req = dict(
            action='check',
            plan_id=patch['target_plan_id'],
            base_version_id=patch['from_version_id'],
            trip_id=trip_patch['from_trip_id'],
            departure_time=trip_patch['to_departure_time'],
            change_summary=patch['change_summary'],
        )
        blocked_cases = [
            ('发车时间为空', dict(departure_time=''), ['invalid_departure_time']),
            ('发车时间格式错误', dict(departure_time='16:4'), ['invalid_departure_time']),
            ('发车时间未改动', dict(departure_time='16:30'), ['unchanged_departure_time']),
            ('与同线 12:15 班次重复', dict(departure_time='12:15'), ['duplicate_departure_time']),
            ('变更摘要为空', dict(change_summary='  '), ['missing_change_summary']),
            ('指定的新班次号与已有班次重复', dict(new_trip_id='JD-SP-DB-1215'), ['duplicate_trip_id']),
            ('指定已存在的版本号', dict(new_version_id='V-JD-SP-SHUTTLE-1'), ['version_exists']),
        ]
        for label, override, expected_codes in blocked_cases:
            result = check_update(db_path, dict(base_req, **override))
            check(checks, f'check 阻止发布：{label}',
                  [result['state'], codes(result['blocking_issues'])], ['blocked', expected_codes])
        check(checks, 'check 未知班次返回 not_found',
              check_update(db_path, dict(base_req, trip_id='JD-SP-DB-9999'))['state'], 'not_found')

        # 4. 程序检查通过：新版编号与 04 样例一致，且不写入
        passed = check_update(db_path, base_req)
        preview = passed['preview']
        check(checks, 'check 16:30 → 16:40 通过，新版本号、班次号与行程编号与 04 样例一致',
              [passed['state'], passed['blocking_issues'], preview['version_id'], preview['new_trip_id'],
               preview['itinerary_id'], preview['from_departure_time'], preview['arrival_time']],
              ['passed', [], patch['to_version_id'], trip_patch['to_trip_id'], patch['to_itinerary_id'],
               '16:30', '17:35'])
        check(checks, 'check 提示到达时刻按原行车时长推算',
              codes(passed['reminders']), ['estimated_arrival'])
        check(checks, 'check 不写入公开版本库',
              read_published(db_path, dict(action='read', plan_id='P-JD-SP-SHUTTLE'))['version_id'],
              'V-JD-SP-SHUTTLE-1')

        impact = dict(base_req, action='impact', conditions=conditions)
        def shuttle_times(payload):
            result = preview_impact(db_path, payload)
            return [[item['arrive_at'][11:16] for item in result[side] if item['plan_id'] == payload['plan_id']]
                    for side in ('before', 'after')]

        earlier = dict(conditions, departure_at=conditions['departure_at'].replace('T16:26:', 'T16:20:'))
        check(checks, '16:26 出发，试算新增可选定班车', shuttle_times(impact), [[], ['17:40']])
        check(checks, '16:20 出发，两版均可选，试算显示到校时刻变化',
              shuttle_times(dict(impact, conditions=earlier)), [['17:30'], ['17:40']])
        check(checks, '发车提前至 16:25，试算后原来能乘坐的定班车不再可选',
              shuttle_times(dict(impact, conditions=earlier, departure_time='16:25')), [['17:30'], []])
        check(checks, '草稿未通过检查时不能试算',
              preview_impact(db_path, dict(impact, departure_time='12:15'))['state'], 'blocked')
        check(checks, '试算不改变公开版本', read_published(db_path, dict(action='read',
              plan_id=base_req['plan_id']))['version_id'], base_req['base_version_id'])

        before, before_by_plan = query_snapshot(db_path, 'Q-DEMO-SP-04-V1', 1, conditions)
        check(checks, '发布前 16:26 查询与 04 样例 expected_before_publish 一致',
              [before['version_refs'], before['ranking'], before_by_plan['P-JD-SP-SHUTTLE']['state']],
              [expected['expected_before_publish']['version_refs'],
               expected['expected_before_publish']['ranking'], 'ineligible'])

        # 5. 发布与发布后查询
        published = publish_update(db_path, dict(base_req, action='publish'))
        check(checks, '发布后拒绝按旧公开版本试算', preview_impact(db_path, impact)['state'], 'version_conflict')
        check(checks, 'publish 返回新版本与改后班次',
              [published['state'], published['replayed'], published['previous_version_id'],
               published['version_id'], published['trip']['trip_id'], published['trip']['departure_time'],
               published['trip']['arrival_time'], published['change_summary']],
              ['published', False, 'V-JD-SP-SHUTTLE-1', 'V-JD-SP-SHUTTLE-2', 'JD-SP-DB-1640', '16:40', '17:35',
               patch['change_summary']])

        after, after_by_plan = query_snapshot(db_path, 'Q-DEMO-SP-04-V2', 2, conditions)
        shuttle = after_by_plan['P-JD-SP-SHUTTLE']
        exp_after = expected['expected_after_publish']
        check(checks, '发布后 16:26 查询与 04 样例 expected_after_publish 一致',
              [after['version_refs'], after['ranking'], shuttle['state'],
               shuttle['itinerary']['selected_trips'], shuttle['itinerary']['arrive_at'],
               shuttle['itinerary']['duration_s']],
              [exp_after['version_refs'], exp_after['ranking'], 'applicable',
               exp_after['shuttle_outcome']['selected_trips'], exp_after['shuttle_outcome']['arrive_at'],
               exp_after['shuttle_outcome']['duration_s']])

        guide_proc = subprocess.run(
            [sys.executable, '-B', str(QUERY_DESIGN_DIR / 'run_query.py'),
             '--mode', 'query', '--with-guide', '--data', str(db_path)],
            input=json.dumps(dict(query_id='Q-DEMO-SP-04-V2-GUIDE', request_revision=2, conditions=conditions),
                             ensure_ascii=False).encode('utf-8'),
            capture_output=True,
            check=False,
        )
        check(checks, '发布后 CLI --with-guide 退出码 0 且 stderr 空',
              [guide_proc.returncode, guide_proc.stderr.decode('utf-8')], [0, ''])
        guide_out = json.loads(guide_proc.stdout.decode('utf-8'))
        check(checks, '发布后 plan_display 定班车版本同步切为 V-JD-SP-SHUTTLE-2',
              guide_out['plan_display']['P-JD-SP-SHUTTLE']['version_id'], 'V-JD-SP-SHUTTLE-2')

        # 6. 重复提交、过期基线与历史版本核查
        replay = publish_update(db_path, dict(base_req, action='publish'))
        conn = sqlite3.connect(str(db_path))
        version_count = conn.execute(
            "SELECT COUNT(*) FROM published_plan_versions WHERE plan_id = 'P-JD-SP-SHUTTLE'"
        ).fetchone()[0]
        conn.close()
        check(checks, '发布成功后重复提交同一请求返回原结果，不生成第二个新版',
              [replay['state'], replay['replayed'], replay['version_id'], replay['published_at'], version_count],
              ['published', True, 'V-JD-SP-SHUTTLE-2', published['published_at'], 2])

        stale = publish_update(db_path, dict(base_req, action='publish', departure_time='16:45'))
        check(checks, '以过期基线 V1 发布其他改动返回 version_conflict 并给出当前版本',
              [stale['state'], stale['current_version_id']], ['version_conflict', 'V-JD-SP-SHUTTLE-2'])
        check(checks, '以过期基线 V1 检查返回 version_conflict',
              check_update(db_path, base_req)['state'], 'version_conflict')

        hist = read_published(db_path, dict(action='read', plan_id='P-JD-SP-SHUTTLE', version_id='V-JD-SP-SHUTTLE-1'))
        target = read_published(db_path, dict(action='read', plan_id='P-JD-SP-SHUTTLE', version_id='V-JD-SP-SHUTTLE-2'))
        check(checks, '按版本号读取：原版 V1 保留 16:30，目标版 V2 可用于核查发布结果',
              [hist['is_current'], hist['trips'][2]['departure_time'], target['is_current'],
               target['trips'][2]['trip_id']],
              [False, '16:30', True, 'JD-SP-DB-1640'])

        next_req = dict(base_req, action='publish', base_version_id='V-JD-SP-SHUTTLE-2',
                        trip_id='JD-SP-DB-1640', departure_time='16:50', change_summary='演示连续修订')
        chained = publish_update(db_path, next_req)
        check(checks, '基于当前版 V2 再次发布生成 V3，班次号随时刻改名',
              [chained['state'], chained['version_id'], chained['trip']['trip_id']],
              ['published', 'V-JD-SP-SHUTTLE-3', 'JD-SP-DB-1650'])

        reset_code, reset_err, reset_out = run_cli(dict(action='init', overwrite=True), db_arg=db_path)
        reset_query, reset_by_plan = query_snapshot(db_path, 'Q-DEMO-SP-04-RESET', 3, conditions)
        check(checks, '演练前执行 init(overwrite=true) 恢复 V1，16:26 查询定班车重新判为 ineligible',
              [reset_code, reset_err, reset_out['state'],
               reset_by_plan['P-JD-SP-SHUTTLE']['version_id'], reset_by_plan['P-JD-SP-SHUTTLE']['state']],
              [0, None, 'initialized', 'V-JD-SP-SHUTTLE-1', 'ineligible'])

        # 7. 命令行协议与退出码
        cli_db = Path(tmpdir) / 'cli.sqlite'
        check(checks, 'CLI 通过环境变量定位公开版本库并初始化（退出码 0）',
              run_cli(dict(action='init'), env_db=cli_db)[:2], (0, None))
        code, err, out = run_cli(dict(base_req, action='publish'), db_arg=cli_db)
        check(checks, 'CLI --db 发布返回码 0、stderr 为空且 stdout 为发布结果',
              [code, err, out['state'], out['version_id']], [0, None, 'published', 'V-JD-SP-SHUTTLE-2'])
        code, err, out = run_cli(dict(base_req, base_version_id='V-JD-SP-SHUTTLE-2', trip_id='JD-SP-DB-1640',
                                      departure_time='16:4'), db_arg=cli_db)
        check(checks, 'CLI 检查不通过属于业务结果（退出码 0，state=blocked）',
              [code, err, out['state'], codes(out['blocking_issues'])],
              [0, None, 'blocked', ['invalid_departure_time']])

        json_path = QUERY_DESIGN_DIR / 'data' / 'demo-route.json'
        protocol_cases = [
            ('未指定公开版本库', dict(action='read', plan_id='P-JD-SP-SHUTTLE'), dict(), (2, 'INVALID_ARGS')),
            ('指向 JSON 资料文件', dict(action='read', plan_id='P-JD-SP-SHUTTLE'), dict(db_arg=json_path),
             (2, 'INVALID_ARGS')),
            ('不支持的 action', dict(action='withdraw'), dict(db_arg=cli_db), (2, 'INVALID_ACTION')),
            ('缺少 plan_id', dict(action='read'), dict(db_arg=cli_db), (2, 'INVALID_REQUEST')),
            ('包含不支持的字段', dict(action='read', plan_id='P-JD-SP-SHUTTLE', departure='16:40'),
             dict(db_arg=cli_db), (2, 'INVALID_REQUEST')),
            ('departure_time 不是字符串', dict(base_req, departure_time=1640), dict(db_arg=cli_db),
             (2, 'INVALID_REQUEST')),
            ('公开版本库文件不存在', dict(action='read', plan_id='P-JD-SP-SHUTTLE'),
             dict(db_arg=Path(tmpdir) / 'missing.sqlite'), (3, 'STORE_FAILED')),
        ]
        for label, payload, kwargs, expected_pair in protocol_cases:
            code, err, out = run_cli(payload, **kwargs)
            check(checks, f'CLI {label}：退出码与错误码', [(code, err), out], [expected_pair, None])

        broken_db = Path(tmpdir) / 'broken.sqlite'
        broken_db.write_bytes(b'not a sqlite database')
        check(checks, 'CLI 公开版本库损坏：退出码 3 与 STORE_FAILED',
              run_cli(dict(action='read', plan_id='P-JD-SP-SHUTTLE'), db_arg=broken_db)[:2], (3, 'STORE_FAILED'))
        check(checks, 'CLI stdin 为空：退出码 2 与 EMPTY_STDIN',
              run_cli(None, db_arg=cli_db, raw_stdin='')[:2], (2, 'EMPTY_STDIN'))

    print(f'{len(checks)}/{len(checks)} run_publish checks passed')


if __name__ == '__main__':
    main()
