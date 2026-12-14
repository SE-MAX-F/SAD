"""只读离线核验 published_store.py 与 run_query.py 的 SQLite 公开版本读写、草稿隔离及发布切换。"""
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

from published_store import (  # noqa: E402
    PublishedStoreError,
    VersionConflictError,
    apply_departure_time_update,
    init_published_db,
    is_sqlite_path,
    load_published_snapshot,
    publish_plan_version,
    read_plan_version,
)
from run_query import DATA_PATH_ENV, load_plan_data, run_query  # noqa: E402

DEMO_ROUTE_PATH = QUERY_DESIGN_DIR / 'data' / 'demo-route.json'
PUB_EXPECTED_PATH = QUERY_DESIGN_DIR / 'data' / 'expected' / '04-publish-version-update.json'
RUN_QUERY_SCRIPT = QUERY_DESIGN_DIR / 'run_query.py'


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def expect_exc(checks, name, exc_type, fn):
    try:
        fn()
    except exc_type:
        checks.append(name)
        return
    raise AssertionError(f'{name}: expected {exc_type.__name__}, but no exception was raised')


def run_cli(payload, *, mode='query', data_path=None, env_data_path=None):
    cmd = [sys.executable, '-B', str(RUN_QUERY_SCRIPT), '--mode', mode]
    if data_path is not None:
        cmd.extend(['--data', str(data_path)])
    env = dict(os.environ)
    if env_data_path is not None:
        env[DATA_PATH_ENV] = str(env_data_path)
    else:
        env.pop(DATA_PATH_ENV, None)
    return subprocess.run(
        cmd,
        input=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
        capture_output=True,
        env=env,
        check=False,
    )


def main():
    checks = []
    demo_json = load_json(DEMO_ROUTE_PATH)
    pub_expected = load_json(PUB_EXPECTED_PATH)
    shared_conditions = pub_expected['shared_query_conditions']
    patch = pub_expected['published_change_patch']

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        db_path = tmp / 'published.sqlite'

        # 1. SQLite 初始化与与原 JSON 资料一致性
        init_published_db(db_path, DEMO_ROUTE_PATH, published_at='2026-12-07T10:00:00+08:00')
        check(checks, 'is_sqlite_path 识别 .sqlite 文件与 JSON 文件区分',
              [is_sqlite_path(db_path), is_sqlite_path(DEMO_ROUTE_PATH)],
              [True, False])

        loaded_from_db = load_plan_data(db_path)
        check(checks, '从 SQLite 载入的 plans/places/sources 与 demo-route.json 完全一致',
              [loaded_from_db['plans'], loaded_from_db['places'], loaded_from_db['sources']],
              [demo_json['plans'], demo_json['places'], demo_json['sources']])

        expect_exc(checks, 'overwrite=False 时重复初始化抛出 PublishedStoreError',
                   PublishedStoreError, lambda: init_published_db(db_path, DEMO_ROUTE_PATH))

        # 2. 同库写入 SE-MAX-F 同构 maintenance_drafts 未发布草稿，验证公开查询隔离
        draft_conn = sqlite3.connect(str(db_path))
        try:
            with draft_conn:
                draft_conn.execute("""
                    CREATE TABLE IF NOT EXISTS maintenance_drafts (
                        draft_id TEXT PRIMARY KEY,
                        plan_id TEXT NOT NULL,
                        base_version_id TEXT NOT NULL,
                        draft_revision INTEGER NOT NULL CHECK (draft_revision > 0),
                        departure_time TEXT NOT NULL,
                        change_summary TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    ) STRICT
                """)
                draft_conn.execute(
                    """
                    INSERT INTO maintenance_drafts
                        (draft_id, plan_id, base_version_id, draft_revision, departure_time, change_summary, updated_at)
                    VALUES (?, ?, ?, 1, ?, ?, ?)
                    """,
                    ('shuttle-1630', 'P-JD-SP-SHUTTLE', 'V-JD-SP-SHUTTLE-1', '16:40',
                     '未发布草稿：定班车 16:30 拟改为 16:40', '2026-12-07T10:05:00+08:00'),
                )
        finally:
            draft_conn.close()

        req_before = dict(
            query_id=pub_expected['expected_before_publish']['query_id'],
            request_revision=1,
            conditions=shared_conditions,
        )
        proc_env_before = run_cli(req_before, env_data_path=db_path)
        check(checks, '未发布草稿隔离：JISHICHUFA_PLAN_DATA 读取 SQLite 返回码 0 且 stderr 空',
              [proc_env_before.returncode, proc_env_before.stderr.decode('utf-8')], [0, ''])
        res_before = json.loads(proc_env_before.stdout.decode('utf-8'))
        c_before = {c['plan_id']: c for c in res_before['candidate_outcomes']}
        check(checks, '未发布草稿不泄漏：16:26 查询仍读取 V1(16:30) 且与 04-publish expected_before_publish 一致',
              dict(
                  query_id=res_before['query_id'],
                  overall_state=res_before['overall_state'],
                  version_refs=res_before['version_refs'],
                  ranking=res_before['ranking'],
                  shuttle_outcome=dict(
                      version_id=c_before['P-JD-SP-SHUTTLE']['version_id'],
                      state=c_before['P-JD-SP-SHUTTLE']['state'],
                  ),
                  teacher_arrive_at=c_before['P-JD-SP-TEACHER']['itinerary']['arrive_at'],
                  beian_arrive_at=c_before['P-JD-SP-BEIAN']['itinerary']['arrive_at'],
              ),
              pub_expected['expected_before_publish'])

        # 3. 构造并发布新版 V-JD-SP-SHUTTLE-2（16:30 → 16:40），验证新查询切换与历史留存
        v1_rec = read_plan_version(db_path, 'P-JD-SP-SHUTTLE')
        check(checks, 'publish 前 read_plan_version 默认返回当前公开版 V1',
              [v1_rec['version_id'], v1_rec['is_current']],
              ['V-JD-SP-SHUTTLE-1', True])

        upd = patch['updated_trip']
        v2_plan = apply_departure_time_update(
            v1_rec['plan'],
            new_version_id=patch['to_version_id'],
            from_trip_id=upd['from_trip_id'],
            new_departure_time=upd['to_departure_time'],
            new_trip_id=upd['to_trip_id'],
            new_itinerary_id=patch['to_itinerary_id'],
        )
        pub_meta = publish_plan_version(
            db_path,
            patch['target_plan_id'],
            v2_plan,
            expected_base_version_id=patch['from_version_id'],
            change_summary=patch['change_summary'],
            published_at='2026-12-07T10:15:00+08:00',
        )
        check(checks, 'publish_plan_version 返回新版元信息',
              [pub_meta['previous_version_id'], pub_meta['version_id']],
              ['V-JD-SP-SHUTTLE-1', 'V-JD-SP-SHUTTLE-2'])

        expect_exc(
            checks,
            '基于过期 V1 重复发布触发 VersionConflictError',
            VersionConflictError,
            lambda: publish_plan_version(
                db_path,
                patch['target_plan_id'],
                apply_departure_time_update(
                    v1_rec['plan'],
                    new_version_id='V-JD-SP-SHUTTLE-3',
                    from_trip_id=upd['from_trip_id'],
                    new_departure_time='16:45',
                ),
                expected_base_version_id='V-JD-SP-SHUTTLE-1',
                change_summary='过期基线测试',
            ),
        )

        req_after = dict(
            query_id=pub_expected['expected_after_publish']['query_id'],
            request_revision=2,
            conditions=shared_conditions,
        )
        proc_after = run_cli(req_after, data_path=db_path)
        check(checks, 'publish 后 --data <db> 查询返回码 0 且 stderr 空',
              [proc_after.returncode, proc_after.stderr.decode('utf-8')], [0, ''])
        res_after = json.loads(proc_after.stdout.decode('utf-8'))
        c_after = {c['plan_id']: c for c in res_after['candidate_outcomes']}
        it_after = c_after['P-JD-SP-SHUTTLE']['itinerary']
        check(checks, 'publish 后 16:26 查询立即读取 V2(16:40) 且与 04-publish expected_after_publish 一致',
              dict(
                  query_id=res_after['query_id'],
                  overall_state=res_after['overall_state'],
                  version_refs=res_after['version_refs'],
                  ranking=res_after['ranking'],
                  shuttle_outcome=dict(
                      version_id=c_after['P-JD-SP-SHUTTLE']['version_id'],
                      state=c_after['P-JD-SP-SHUTTLE']['state'],
                      selected_trips=it_after['selected_trips'],
                      step_durations_s=[st['duration_s'] for st in it_after['steps']],
                      arrive_at=it_after['arrive_at'],
                      duration_s=it_after['duration_s'],
                      walk_distance_m=it_after['walk_distance_m'],
                      total_fare_fen=it_after['total_fare_fen'],
                      viewed_version_id=it_after['feedback_context']['viewed_version_id'],
                  ),
              ),
              pub_expected['expected_after_publish'])

        v1_hist = read_plan_version(db_path, 'P-JD-SP-SHUTTLE', 'V-JD-SP-SHUTTLE-1')
        v2_cur = read_plan_version(db_path, 'P-JD-SP-SHUTTLE')
        check(checks, '历史版本 V1 保留且 is_current=False，当前版本 V2 is_current=True（支持旧攻略核对与提示）',
              [v1_hist['version_id'], v1_hist['is_current'], v1_hist['plan']['legs'][0]['trips'][2]['departure_time_official'],
               v2_cur['version_id'], v2_cur['is_current'], v2_cur['plan']['legs'][0]['trips'][2]['departure_time_official']],
              ['V-JD-SP-SHUTTLE-1', False, '16:30', 'V-JD-SP-SHUTTLE-2', True, '16:40'])

        # 4. trial 模式下基于旧版 V1 确认建议应标记 version_changed=True（结合试算重算校验）
        req_trial_1626 = dict(
            action='confirm',
            request=dict(
                query_id='Q-TRIAL-SQLITE-VER',
                request_revision=1,
                conditions=dict(shared_conditions, departure_at='2026-12-04T16:32:00+08:00'),
            ),
            suggested_departure_at='2026-12-04T16:26:00+08:00',
            confirmed_at='2026-12-04T16:20:00+08:00',
            target_plan_id='P-JD-SP-SHUTTLE',
            expected_version_id='V-JD-SP-SHUTTLE-1',
        )
        proc_trial = run_cli(req_trial_1626, mode='trial', data_path=db_path)
        check(checks, 'trial confirm 传入 --data <db> 返回码 0',
              [proc_trial.returncode, proc_trial.stderr.decode('utf-8')], [0, ''])
        res_trial = json.loads(proc_trial.stdout.decode('utf-8'))
        check(checks, 'trial confirm 基于已更新 SQLite 检测出 version_changed=True 并按 V2 重算',
              [res_trial['trial_decision'], res_trial['version_changed'],
               res_trial['expected_version_id'], res_trial['current_version_id']],
              ['applied', True, 'V-JD-SP-SHUTTLE-1', 'V-JD-SP-SHUTTLE-2'])

        # 5. 补充方向「嘉定 → 虹桥火车站」经 SQLite 读取与 JSON 结果一致
        req_hq = dict(
            query_id='Q-SQLITE-HQ',
            request_revision=1,
            conditions=dict(
                origin=dict(place_id='CAMPUS-JD', name='同济大学嘉定校区',
                            longitude=121.21416, latitude=31.286012,
                            coordinate_system='GCJ-02', selection_source='manual'),
                destination=dict(place_id='HUB-HQ-RAIL', name='上海虹桥火车站',
                                 longitude=121.320081, latitude=31.193964,
                                 coordinate_system='GCJ-02', selection_source='manual'),
                departure_mode='fixed',
                departure_at='2026-12-04T15:55:00+08:00',
                timezone='Asia/Shanghai',
                identity_category='student',
                luggage='行李箱',
                preferences=['duration_s'],
            ),
        )
        check(checks, 'SQLite 读取补充线（嘉定→虹桥）与原 JSON 查询结果完全一致',
              run_query(req_hq, load_published_snapshot(db_path), result_id='R-HQ-SYNC'),
              run_query(req_hq, demo_json, result_id='R-HQ-SYNC'))

        # 6. 错误库隔离：不存在、空表结构、损坏字节均返回退出码 3 + DATA_LOAD_FAILED
        missing_db = tmp / 'missing.sqlite'
        empty_db = tmp / 'empty.sqlite'
        sqlite3.connect(str(empty_db)).close()
        corrupt_db = tmp / 'corrupt.sqlite'
        corrupt_db.write_bytes(b'not-a-sqlite-file')

        for err_label, bad_path in [('不存在的 SQLite', missing_db), ('缺表的空 SQLite', empty_db), ('损坏的 SQLite', corrupt_db)]:
            bad_proc = run_cli(req_before, data_path=bad_path)
            err_json = json.loads(bad_proc.stderr.decode('utf-8'))
            check(checks, f'{err_label}返回退出码 3 且 stdout 空、DATA_LOAD_FAILED',
                  [bad_proc.returncode, bad_proc.stdout.decode('utf-8'), err_json['error_code']],
                  [3, '', 'DATA_LOAD_FAILED'])

    print(f'{len(checks)}/{len(checks)} published store checks passed')


if __name__ == '__main__':
    main()
