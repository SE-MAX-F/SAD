import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runPythonJson } from '../query.js';
import { isClockTime, reviewFieldLabels, reviewFromPublished, sourceParagraphs } from './review.js';

const script = fileURLToPath(new URL('../../query-design/run_publish.py', import.meta.url));

export function createPublisher(databasePath) {
  return (input) => runPythonJson(['-B', script, '--db', databasePath], input);
}

export function scheduleUpdate(published, draft) {
  return {
    plan_id: published.plan_id,
    base_version_id: draft.base_version_id,
    trip_id: published.trip_id,
    departure_time: draft.departure_time,
    change_summary: draft.change_summary,
  };
}

function arrivalReminders(check, published, arrival) {
  const reminders = check.reminders ?? [];
  const quote = arrival.evidence_quote?.trim();
  const paragraph = sourceParagraphs(published.source)[arrival.evidence_paragraph - 1];
  const time = arrival.value.trim();
  if (check.state !== 'passed' || check.preview.arrival_time !== time ||
      !quote?.includes(time) || !paragraph?.includes(quote) ||
      !isClockTime(check.preview.departure_time) || !isClockTime(time) ||
      !isClockTime(published.departure_time) || !isClockTime(published.arrival_time)) return reminders;

  const minutes = clock => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  const duration = minutes(published.arrival_time) - minutes(published.departure_time);
  if (duration <= 0 || minutes(time) - minutes(check.preview.departure_time) !== duration) return reminders;
  return reminders.map(item => item.code === 'estimated_arrival' ? {
    ...item, message: `公告预计 ${time} 到站，与按原班次 ${duration} 分钟估算的结果一致。`,
  } : item);
}

export async function inspectScheduleUpdate(runPublish, published, draft, result) {
  if (result.state !== 'passed' || !published.publish_enabled || !runPublish) return result;
  const original = reviewFromPublished(published).fields;
  const otherChanges = Object.entries(draft.review.fields)
    .filter(([field, { value }]) => field !== 'departure_time' && field !== 'arrival_time'
      && value.trim() !== original[field].value.trim());
  if (otherChanges.length > 0) {
    return {
      ...result,
      state: 'blocked',
      blocking_issues: otherChanges.map(([field]) => ({
        field, message: `本次发布只调整班次时刻，请保留${reviewFieldLabels[field]}的原有内容。`,
      })),
    };
  }

  const check = await runPublish({ action: 'check', ...scheduleUpdate(published, draft) });
  const issues = check.blocking_issues ?? [];
  if (check.state === 'passed' && check.preview.arrival_time !== draft.review.fields.arrival_time.value.trim()) {
    issues.push({ field: 'arrival_time', message: `按当前行车时长计算，到达时间应为 ${check.preview.arrival_time}。` });
  }
  if (check.state !== 'passed' && issues.length === 0) {
    issues.push({ field: 'version', message: check.message ?? '公开班次已变化，请重新读取并检查。' });
  }
  return {
    ...result,
    state: issues.length ? 'blocked' : 'passed',
    blocking_issues: issues,
    warnings: [...result.warnings, ...arrivalReminders(check, published, draft.review.fields.arrival_time)],
    publication_preview: issues.length ? null : check.preview,
  };
}

export function createPublicationLog(database, runPublish) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS maintenance_publications (
      operation_key TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL,
      draft_id TEXT NOT NULL,
      draft_revision INTEGER NOT NULL,
      request_json TEXT NOT NULL,
      result_json TEXT
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS maintenance_publication_in_progress
      ON maintenance_publications (draft_id) WHERE result_json IS NULL;
  `);
  const findKey = database.prepare('SELECT * FROM maintenance_publications WHERE operation_key = ?');
  const findLatest = database.prepare(`
    SELECT * FROM maintenance_publications WHERE draft_id = ? ORDER BY rowid DESC LIMIT 1
  `);
  const insert = database.prepare(`
    INSERT INTO maintenance_publications (operation_key, operation_id, draft_id, draft_revision, request_json)
    SELECT ?, ?, draft_id, draft_revision, ? FROM maintenance_drafts
    WHERE draft_id = ? AND draft_revision = ? AND base_version_id = ?
    ON CONFLICT DO NOTHING RETURNING *
  `);
  const update = database.prepare(`
    UPDATE maintenance_publications SET result_json = ?
    WHERE operation_key = ? AND result_json IS NULL RETURNING *
  `);

  function describe(row) {
    if (!row) return null;
    const base = {
      operation_key: row.operation_key,
      draft_revision: row.draft_revision,
      base_version_id: JSON.parse(row.request_json).base_version_id,
    };
    return row.result_json
      ? { ...base, ...JSON.parse(row.result_json) }
      : { ...base, state: 'outcome_unknown', message: '发布结果待核查，请读取同一次操作。' };
  }

  function finish(row, result) {
    const final = result.state === 'published' ? { ...result, operation_id: row.operation_id } : result;
    return describe(update.get(JSON.stringify(final), row.operation_key) ?? findKey.get(row.operation_key));
  }

  async function lookup(row) {
    if (!row || row.result_json) return describe(row);
    const request = JSON.parse(row.request_json);
    try {
      const version = await runPublish({
        action: 'read', plan_id: request.plan_id, version_id: request.new_version_id, trip_id: request.new_trip_id,
      });
      if (version.state === 'ok' && version.change_summary === request.change_summary
          && version.trips[0]?.departure_time === request.departure_time) {
        return finish(row, {
          state: 'published', version_id: version.version_id,
          trip: version.trips[0], published_at: version.published_at,
        });
      }
    } catch {
      // 保留原操作，等公开版本库恢复后再核查。
    }
    return describe(findKey.get(row.operation_key));
  }

  return {
    latest: (draftId) => describe(findLatest.get(draftId)),
    lookupLatest: (draftId) => lookup(findLatest.get(draftId)),
    find: (operationKey) => findKey.get(operationKey),
    lookup,
    start(operationKey, draft, request, preview) {
      const input = { ...request, new_version_id: preview.version_id, new_trip_id: preview.new_trip_id };
      return insert.get(operationKey, randomUUID(), JSON.stringify(input), draft.draft_id, draft.draft_revision,
        draft.base_version_id);
    },
    async publish(row) {
      try {
        const result = await runPublish({ action: 'publish', ...JSON.parse(row.request_json) });
        return finish(row, result);
      } catch {
        return lookup(row);
      }
    },
  };
}
