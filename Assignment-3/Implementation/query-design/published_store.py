"""SQLite 公开版本资料存储与读取模块（与未发布草稿表严格隔离）。

提供两张 STRICT 表：
- published_snapshots(snapshot_key, payload_json, updated_at)：存共享元数据、地点与来源。
- published_plan_versions(plan_id, version_id, is_current, plan_json, change_summary, published_at)：
  按方案和版本存储公开版方案 JSON，并通过局部唯一索引保证每个方案至多一个当前公开版。

查询入口仅读取这两张公开表，不读取任何草稿表（如 maintenance_drafts）。
"""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import sqlite3

SHANGHAI_TZ = timezone(timedelta(hours=8))
SQLITE_EXTENSIONS = {'.sqlite', '.sqlite3', '.db'}
SQLITE_MAGIC = b'SQLite format 3\x00'
HHMM_RE = re.compile(r'^(?:[01][0-9]|2[0-3]):[0-5][0-9]$')

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS published_snapshots (
    snapshot_key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS published_plan_versions (
    plan_id TEXT NOT NULL,
    version_id TEXT NOT NULL,
    is_current INTEGER NOT NULL CHECK (is_current IN (0, 1)),
    plan_json TEXT NOT NULL,
    change_summary TEXT NOT NULL,
    published_at TEXT NOT NULL,
    PRIMARY KEY (plan_id, version_id)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_published_plan_current
ON published_plan_versions(plan_id)
WHERE is_current = 1;
"""


class PublishedStoreError(RuntimeError):
    """公开版本库缺失、损坏、结构非法或读取失败。"""


class VersionConflictError(PublishedStoreError):
    """基于过期公开版本提交发布，触发版本冲突。"""


def _now_shanghai_iso():
    return datetime.now(SHANGHAI_TZ).replace(microsecond=0).isoformat()


def is_sqlite_path(path):
    """判断路径是否为 SQLite 数据库文件（按后缀或已存在文件魔数识别）。"""
    p = Path(path)
    if p.suffix.lower() in SQLITE_EXTENSIONS:
        return True
    try:
        if p.is_file():
            with p.open('rb') as fp:
                return fp.read(len(SQLITE_MAGIC)) == SQLITE_MAGIC
    except OSError:
        return False
    return False


def _open_existing_readonly(db_path):
    p = Path(db_path)
    if not p.is_file():
        raise PublishedStoreError(f'公开版本库文件不存在: {p}')
    try:
        conn = sqlite3.connect(f'{p.resolve().as_uri()}?mode=ro', uri=True)
        conn.row_factory = sqlite3.Row
        return conn
    except sqlite3.Error as exc:
        raise PublishedStoreError(f'无法打开公开版本库 {p}: {exc}') from exc


def _resolve_base_data(base_data_or_path):
    if isinstance(base_data_or_path, (str, Path)):
        src_path = Path(base_data_or_path)
        try:
            raw = src_path.read_text(encoding='utf-8')
            data = json.loads(raw)
        except (OSError, json.JSONDecodeError) as exc:
            raise PublishedStoreError(f'无法读取基准 JSON {src_path}: {exc}') from exc
    elif isinstance(base_data_or_path, dict):
        data = deepcopy(base_data_or_path)
    else:
        raise PublishedStoreError('base_data_or_path 须为 JSON 路径或字典对象')

    if not isinstance(data, dict) or not isinstance(data.get('plans'), list) or not data['plans']:
        raise PublishedStoreError('基准资料缺少非空 plans 数组')
    return data


def init_published_db(db_path, base_data_or_path, *, published_at=None, overwrite=False):
    """用基准资料 JSON 或字典初始化 SQLite 公开版本库。"""
    data = _resolve_base_data(base_data_or_path)
    stamp = published_at or _now_shanghai_iso()
    p = Path(db_path)
    p.parent.mkdir(parents=True, exist_ok=True)

    metadata = {k: deepcopy(v) for k, v in data.items() if k != 'plans'}
    metadata['plan_order'] = [plan['plan_id'] for plan in data['plans']]

    conn = sqlite3.connect(str(p))
    try:
        conn.executescript(SCHEMA_SQL)
        with conn:
            existing = conn.execute(
                'SELECT COUNT(*) FROM published_snapshots'
            ).fetchone()[0] + conn.execute(
                'SELECT COUNT(*) FROM published_plan_versions'
            ).fetchone()[0]
            if existing > 0:
                if not overwrite:
                    raise PublishedStoreError(f'公开版本库已有数据且 overwrite=False: {p}')
                conn.execute('DELETE FROM published_plan_versions')
                conn.execute('DELETE FROM published_snapshots')

            conn.execute(
                'INSERT INTO published_snapshots (snapshot_key, payload_json, updated_at) VALUES (?, ?, ?)',
                ('default', json.dumps(metadata, ensure_ascii=False), stamp),
            )
            for plan in data['plans']:
                pid = plan.get('plan_id')
                vid = plan.get('version_id')
                if not isinstance(pid, str) or not pid.strip() or not isinstance(vid, str) or not vid.strip():
                    raise PublishedStoreError('基准方案缺少有效的 plan_id 或 version_id')
                conn.execute(
                    """
                    INSERT INTO published_plan_versions
                        (plan_id, version_id, is_current, plan_json, change_summary, published_at)
                    VALUES (?, ?, 1, ?, ?, ?)
                    """,
                    (pid, vid, json.dumps(plan, ensure_ascii=False), '初始公开版本', stamp),
                )
    except sqlite3.Error as exc:
        raise PublishedStoreError(f'初始化公开版本库失败 {p}: {exc}') from exc
    finally:
        conn.close()
    return p


def load_published_snapshot(db_path):
    """从 SQLite 公开版本库拼装当前公开版全量资料字典（与 JSON 资料完全同构）。"""
    conn = _open_existing_readonly(db_path)
    try:
        snap_row = conn.execute(
            "SELECT payload_json FROM published_snapshots WHERE snapshot_key = 'default'"
        ).fetchone()
        if snap_row is None:
            raise PublishedStoreError(f'公开版本库缺少 default 元数据快照: {db_path}')

        plan_rows = conn.execute(
            'SELECT plan_id, version_id, plan_json FROM published_plan_versions WHERE is_current = 1'
        ).fetchall()
        if not plan_rows:
            raise PublishedStoreError(f'公开版本库中没有任何 is_current=1 的公开方案: {db_path}')

        metadata = json.loads(snap_row['payload_json'])
        if not isinstance(metadata, dict):
            raise PublishedStoreError('published_snapshots.payload_json 须为 JSON 对象')

        plan_order = metadata.pop('plan_order', [])
        order_index = {pid: idx for idx, pid in enumerate(plan_order)} if isinstance(plan_order, list) else {}

        plans_by_id = {}
        for row in plan_rows:
            plan_obj = json.loads(row['plan_json'])
            if not isinstance(plan_obj, dict):
                raise PublishedStoreError(f"方案 {row['plan_id']} 的 plan_json 须为对象")
            plans_by_id[row['plan_id']] = plan_obj

        ordered_ids = sorted(
            plans_by_id,
            key=lambda pid: (0, order_index[pid]) if pid in order_index else (1, pid),
        )
        snapshot = deepcopy(metadata)
        snapshot['plans'] = [plans_by_id[pid] for pid in ordered_ids]
        return snapshot
    except (sqlite3.Error, json.JSONDecodeError) as exc:
        raise PublishedStoreError(f'读取公开版本库失败 {db_path}: {exc}') from exc
    finally:
        conn.close()


def read_plan_version(db_path, plan_id, version_id=None):
    """按 (plan_id, version_id) 读取指定版本；version_id 为空时返回当前公开版本。"""
    conn = _open_existing_readonly(db_path)
    try:
        if version_id is None:
            row = conn.execute(
                """
                SELECT plan_id, version_id, is_current, plan_json, change_summary, published_at
                FROM published_plan_versions
                WHERE plan_id = ? AND is_current = 1
                """,
                (plan_id,),
            ).fetchone()
        else:
            row = conn.execute(
                """
                SELECT plan_id, version_id, is_current, plan_json, change_summary, published_at
                FROM published_plan_versions
                WHERE plan_id = ? AND version_id = ?
                """,
                (plan_id, version_id),
            ).fetchone()
        if row is None:
            return None
        return dict(
            plan_id=row['plan_id'],
            version_id=row['version_id'],
            is_current=bool(row['is_current']),
            change_summary=row['change_summary'],
            published_at=row['published_at'],
            plan=json.loads(row['plan_json']),
        )
    except (sqlite3.Error, json.JSONDecodeError) as exc:
        raise PublishedStoreError(f'读取方案版本失败 ({plan_id}, {version_id}): {exc}') from exc
    finally:
        conn.close()


def apply_departure_time_update(
    plan,
    *,
    new_version_id,
    from_trip_id,
    new_departure_time,
    new_trip_id=None,
    new_itinerary_id=None,
):
    """基于原公开版方案构造修改发车时刻后的新版方案副本，保留原行车时长。"""
    if not isinstance(plan, dict):
        raise PublishedStoreError('plan 须为字典对象')
    if not isinstance(new_version_id, str) or not new_version_id.strip():
        raise PublishedStoreError('new_version_id 须为非空字符串')
    if not isinstance(new_departure_time, str) or not HHMM_RE.match(new_departure_time):
        raise PublishedStoreError(f'发车时刻须为 24 小时制 HH:MM: {new_departure_time!r}')

    hh, mm = map(int, new_departure_time.split(':'))
    new_dep_offset = hh * 3600 + mm * 60

    updated = deepcopy(plan)
    updated['version_id'] = new_version_id
    if not new_itinerary_id:
        version_suffix = new_version_id[2:] if new_version_id.startswith('V-') else new_version_id
        new_itinerary_id = f'I-{version_suffix}'
    updated['itinerary_id'] = new_itinerary_id

    matched = False
    for leg in updated.get('legs', []):
        for trip in leg.get('trips') or []:
            if trip.get('trip_id') == from_trip_id:
                dep_off = trip.get('departure_offset_s')
                arr_off = trip.get('arrival_offset_s')
                if type(dep_off) is not int or type(arr_off) is not int or arr_off < dep_off:
                    raise PublishedStoreError(f'原班次 {from_trip_id!r} 缺少合法起止时间偏移')
                ride_duration = arr_off - dep_off
                if new_trip_id is not None:
                    trip['trip_id'] = new_trip_id
                if 'departure_time_official' in trip:
                    trip['departure_time_official'] = new_departure_time
                trip['departure_offset_s'] = new_dep_offset
                trip['arrival_offset_s'] = new_dep_offset + ride_duration
                matched = True
                break
        if matched:
            break

    if not matched:
        raise PublishedStoreError(f'方案 {plan.get("plan_id")!r} 中未找到班次 {from_trip_id!r}')
    return updated


def publish_plan_version(
    db_path,
    plan_id,
    new_plan,
    *,
    expected_base_version_id,
    change_summary,
    published_at=None,
):
    """在单事务内校验基线版本、降级旧版 is_current 并发布新公开版本。"""
    p = Path(db_path)
    if not p.is_file():
        raise PublishedStoreError(f'公开版本库文件不存在: {p}')
    if not isinstance(new_plan, dict):
        raise PublishedStoreError('new_plan 须为字典对象')
    if new_plan.get('plan_id') != plan_id:
        raise PublishedStoreError(f'new_plan.plan_id ({new_plan.get("plan_id")!r}) 与 {plan_id!r} 不一致')
    new_version_id = new_plan.get('version_id')
    if not isinstance(new_version_id, str) or not new_version_id.strip():
        raise PublishedStoreError('new_plan 缺少有效的 version_id')
    if not isinstance(change_summary, str) or not change_summary.strip():
        raise PublishedStoreError('change_summary 须为非空字符串')

    stamp = published_at or _now_shanghai_iso()
    conn = sqlite3.connect(str(p))
    conn.row_factory = sqlite3.Row
    try:
        conn.execute('BEGIN IMMEDIATE')
        current = conn.execute(
            'SELECT version_id FROM published_plan_versions WHERE plan_id = ? AND is_current = 1',
            (plan_id,),
        ).fetchone()
        if current is None:
            raise PublishedStoreError(f'未找到方案 {plan_id!r} 的当前公开版本')
        if current['version_id'] != expected_base_version_id:
            raise VersionConflictError(
                f'公开版本已从 {expected_base_version_id!r} 变更为 {current["version_id"]!r}'
            )

        dup = conn.execute(
            'SELECT 1 FROM published_plan_versions WHERE plan_id = ? AND version_id = ?',
            (plan_id, new_version_id),
        ).fetchone()
        if dup is not None:
            raise VersionConflictError(f'版本号已存在: {plan_id} / {new_version_id}')

        conn.execute(
            'UPDATE published_plan_versions SET is_current = 0 WHERE plan_id = ? AND is_current = 1',
            (plan_id,),
        )
        conn.execute(
            """
            INSERT INTO published_plan_versions
                (plan_id, version_id, is_current, plan_json, change_summary, published_at)
            VALUES (?, ?, 1, ?, ?, ?)
            """,
            (plan_id, new_version_id, json.dumps(new_plan, ensure_ascii=False), change_summary, stamp),
        )
        conn.execute(
            "UPDATE published_snapshots SET updated_at = ? WHERE snapshot_key = 'default'",
            (stamp,),
        )
        conn.commit()
    except VersionConflictError:
        conn.rollback()
        raise
    except sqlite3.Error as exc:
        conn.rollback()
        raise PublishedStoreError(f'发布公开版本失败 ({plan_id} -> {new_version_id}): {exc}') from exc
    finally:
        conn.close()

    return dict(
        plan_id=plan_id,
        previous_version_id=expected_base_version_id,
        version_id=new_version_id,
        change_summary=change_summary,
        published_at=stamp,
    )
