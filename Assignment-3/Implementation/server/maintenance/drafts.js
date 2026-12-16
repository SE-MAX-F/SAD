import { createHash } from 'node:crypto';
import { Router, json } from 'express';
import { createExtractionHandler } from './extractions/extract.js';
import { createPublicationLog, inspectScheduleUpdate, scheduleUpdate } from './publication.js';
import { inspectDraft, isClockTime, parseReview, reviewFieldLabels, reviewFromPublished, sourceParagraphs, todayInShanghai } from './review.js';

function departureIssues(departureTime) {
  if (departureTime.trim() === '') {
    return [{ field: 'departure_time', message: '发车时间待补充。' }];
  }
  if (!isClockTime(departureTime)) {
    return [{ field: 'departure_time', message: '请输入 24 小时制的发车时间，例如 17:15。' }];
  }
  return [];
}

function initializeDraftTables(database) {
  database.exec('BEGIN IMMEDIATE');
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS maintenance_drafts (
        draft_id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL,
        base_version_id TEXT NOT NULL,
        draft_revision INTEGER NOT NULL CHECK (draft_revision > 0),
        departure_time TEXT NOT NULL,
        change_summary TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        review_json TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS maintenance_draft_checks (
        draft_id TEXT NOT NULL,
        draft_revision INTEGER NOT NULL,
        base_version_id TEXT NOT NULL,
        source_fingerprint TEXT NOT NULL,
        result_json TEXT NOT NULL,
        PRIMARY KEY (draft_id, draft_revision)
      ) STRICT;
    `);
    const columns = database.prepare('PRAGMA table_info(maintenance_drafts)').all();
    if (!columns.some(({ name }) => name === 'review_json')) {
      database.exec('ALTER TABLE maintenance_drafts ADD COLUMN review_json TEXT');
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function sourceFingerprint(source) {
  return createHash('sha256').update(JSON.stringify([
    source?.source_snapshot_id, source?.title, source?.publisher, sourceParagraphs(source),
  ])).digest('hex');
}

function draftWithReview(row, published, draftId) {
  const { review_json: savedReview, ...draft } = row ?? {
    draft_id: draftId,
    plan_id: published.plan_id,
    base_version_id: published.version_id,
    draft_revision: 0,
    departure_time: published.departure_time,
    change_summary: '',
    updated_at: null,
  };
  const review = savedReview ? JSON.parse(savedReview) : reviewFromPublished(published);
  const sourceChanged = review.verified && review.verified_source !== sourceFingerprint(published.source);
  if (review.fields.departure_time.value !== draft.departure_time || sourceChanged) {
    review.fields.departure_time.value = draft.departure_time;
    review.verified = false;
    review.verified_at = null;
  }
  return { ...draft, review };
}

export function createDraftRouter({
  database, authorizeMaintenance, readDraftBase, getCheckDate = todayInShanghai, extractionModel, runPublish,
}) {
  if (typeof authorizeMaintenance !== 'function' || typeof readDraftBase !== 'function') {
    throw new TypeError('维护草稿路由需要权限中间件和公开资料读取函数。');
  }

  initializeDraftTables(database);
  const publications = runPublish && createPublicationLog(database, runPublish);

  const readDraft = database.prepare('SELECT * FROM maintenance_drafts WHERE draft_id = ?');
  const insertDraft = database.prepare(`
    INSERT INTO maintenance_drafts (
      draft_id, plan_id, base_version_id, draft_revision, departure_time, change_summary, updated_at, review_json
    )
    VALUES (?, ?, ?, 1, ?, ?, ?, ?)
    ON CONFLICT (draft_id) DO NOTHING
    RETURNING *
  `);
  const updateDraft = database.prepare(`
    UPDATE maintenance_drafts
    SET departure_time = ?, change_summary = ?, updated_at = ?, review_json = ?, draft_revision = draft_revision + 1
    WHERE draft_id = ? AND plan_id = ? AND base_version_id = ? AND draft_revision = ?
    RETURNING *
  `);
  const readCheck = database.prepare(`
    SELECT result_json FROM maintenance_draft_checks
    WHERE draft_id = ? AND draft_revision = ? AND base_version_id = ? AND source_fingerprint = ?
  `);
  const saveCheck = database.prepare(`
    INSERT INTO maintenance_draft_checks (draft_id, draft_revision, base_version_id, source_fingerprint, result_json)
    SELECT draft_id, draft_revision, base_version_id, ?, ? FROM maintenance_drafts
    WHERE draft_id = ? AND plan_id = ? AND base_version_id = ? AND draft_revision = ?
    ON CONFLICT (draft_id, draft_revision) DO UPDATE SET
      base_version_id = excluded.base_version_id,
      source_fingerprint = excluded.source_fingerprint,
      result_json = excluded.result_json
    RETURNING result_json
  `);

  function draftResponse(published, draft) {
    const storedCheck = draft.plan_id === published.plan_id && draft.base_version_id === published.version_id
      ? readCheck.get(draft.draft_id, draft.draft_revision, draft.base_version_id, sourceFingerprint(published.source))
      : null;
    const check = storedCheck ? JSON.parse(storedCheck.result_json) : null;
    const checkExpired = check?.state === 'passed' && draft.review.fields.effective_until.value < getCheckDate(draft.draft_id);
    return {
      published,
      draft,
      field_issues: departureIssues(draft.departure_time),
      review_field_labels: reviewFieldLabels,
      check: checkExpired ? null : check,
    };
  }

  function publicationLock(draftId) {
    const current = publications?.latest(draftId);
    if (current?.state === 'published' || current?.state === 'outcome_unknown') return current;
    return null;
  }

  function checkedRevision(draftId, published, input) {
    const current = readDraft.get(draftId);
    if (!current || current.plan_id !== published.plan_id || current.base_version_id !== published.version_id
        || current.base_version_id !== input.base_version_id || current.draft_revision !== input.draft_revision) {
      return null;
    }
    const draft = draftWithReview(current, published, draftId);
    return draftResponse(published, draft);
  }

  const router = Router();
  router.use('/drafts', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  const draftRoute = router.route('/drafts/:draftId');

  draftRoute.get(authorizeMaintenance, async (request, response) => {
    const { draftId } = request.params;
    const publication = await publications?.lookupLatest(draftId);
    const published = await readDraftBase(draftId);
    if (!published) {
      return response.status(404).json({ state: 'not_found', message: '未找到这条班次资料。' });
    }

    const draft = draftWithReview(readDraft.get(draftId), published, draftId);
    return response.json({ ...draftResponse(published, draft), publication });
  });

  draftRoute.put(authorizeMaintenance, json(), async (request, response) => {
    const { draftId } = request.params;
    const input = request.body;
    const submittedReview = input?.review === undefined ? undefined : parseReview(input.review);
    if (
      typeof input?.base_version_id !== 'string'
      || !Number.isSafeInteger(input?.draft_revision)
      || input.draft_revision < 0
      || typeof input.departure_time !== 'string'
      || typeof input.change_summary !== 'string'
      || submittedReview === null
    ) {
      return response.status(400).json({ state: 'invalid_request', message: '草稿请求缺少有效字段。' });
    }

    const published = await readDraftBase(draftId);
    if (!published) {
      return response.status(404).json({ state: 'not_found', message: '未找到这条班次资料。' });
    }
    if (input.base_version_id !== published.version_id) {
      return response.status(409).json({
        state: 'version_conflict',
        message: '公开版本已变化。请读取最新资料并重新核对草稿。',
      });
    }
    if (publicationLock(draftId)) {
      return response.status(409).json({ state: 'publication_locked', message: '请先读取这份草稿的发布结果。' });
    }

    const savedAt = new Date().toISOString();
    const current = draftWithReview(readDraft.get(draftId), published, draftId);
    const review = submittedReview ?? current.review;
    if (!submittedReview && current.departure_time !== input.departure_time) review.verified = false;
    review.fields.departure_time.value = input.departure_time;
    review.verified_at = review.verified ? savedAt : null;
    review.verified_source = review.verified ? sourceFingerprint(published.source) : null;
    const reviewJson = JSON.stringify(review);
    const saved = input.draft_revision === 0
      ? insertDraft.get(
        draftId, published.plan_id, input.base_version_id,
        input.departure_time, input.change_summary, savedAt, reviewJson,
      )
      : updateDraft.get(
        input.departure_time, input.change_summary, savedAt, reviewJson,
        draftId, published.plan_id, input.base_version_id, input.draft_revision,
      );

    if (!saved) {
      return response.status(409).json({
        state: 'version_conflict',
        message: '草稿已更新。请读取最新草稿并核对本次修改。',
      });
    }
    return response.json(draftResponse(published, draftWithReview(saved, published, draftId)));
  });

  router.post('/drafts/:draftId/checks', authorizeMaintenance, json(), async (request, response) => {
    const { draftId } = request.params;
    const input = request.body;
    if (typeof input?.base_version_id !== 'string' || !Number.isSafeInteger(input?.draft_revision)
      || input.draft_revision < 0) {
      return response.status(400).json({ state: 'invalid_request', message: '检查请求缺少公开版本或草稿修订号。' });
    }
    const published = await readDraftBase(draftId);
    if (!published) {
      return response.status(404).json({ state: 'not_found', message: '未找到这条班次资料。' });
    }
    const current = readDraft.get(draftId);
    if (!current && input.draft_revision === 0) {
      return response.status(409).json({ state: 'save_required', message: '请先保存草稿，再检查资料。' });
    }
    if (!current || current.plan_id !== published.plan_id || current.base_version_id !== published.version_id
      || input.base_version_id !== current.base_version_id || input.draft_revision !== current.draft_revision) {
      return response.status(409).json({ state: 'version_conflict', message: '版本或草稿已变化，请重新读取并检查。' });
    }

    const draft = draftWithReview(current, published, draftId);
    if (publicationLock(draftId)) {
      return response.status(409).json({ state: 'publication_locked', message: '请先读取这份草稿的发布结果。' });
    }
    const checkedOn = getCheckDate(draftId);
    const check = {
      ...inspectDraft(draft, published.source, checkedOn),
      draft_revision: draft.draft_revision,
      base_version_id: draft.base_version_id,
      checked_at: new Date().toISOString(),
      checked_on: checkedOn,
    };
    let result;
    try {
      result = await inspectScheduleUpdate(runPublish, published, draft, check);
    } catch {
      return response.status(503).json({ state: 'store_unavailable', message: '暂时无法读取公开班次，请重试检查。' });
    }
    const savedCheck = saveCheck.get(
      sourceFingerprint(published.source), JSON.stringify(result),
      draftId, draft.plan_id, draft.base_version_id, draft.draft_revision,
    );
    if (!savedCheck) {
      return response.status(409).json({ state: 'version_conflict', message: '草稿已更新，请重新读取并检查。' });
    }
    return response.json({ check: result });
  });

  router.post('/drafts/:draft_id/extractions', authorizeMaintenance, json(), createExtractionHandler({
    model: extractionModel,
    async readExtractionSource(draftId) {
      const published = await readDraftBase(draftId);
      if (!published || publicationLock(draftId)) return null;
      const draft = readDraft.get(draftId);
      if (draft && (draft.plan_id !== published.plan_id || draft.base_version_id !== published.version_id)) return null;
      return {
        draft_revision: draft?.draft_revision ?? 0,
        source_snapshot_id: published.source?.source_snapshot_id,
        paragraphs: sourceParagraphs(published.source),
        plan_id: published.plan_id,
        direction: `${published.origin} → ${published.destination}`,
      };
    },
  }));

  router.post('/drafts/:draftId/impact', authorizeMaintenance, json(), async (request, response) => {
    const { draftId } = request.params;
    const input = request.body;
    if (typeof input?.base_version_id !== 'string' || !Number.isSafeInteger(input.draft_revision)
        || input.draft_revision < 1) {
      return response.status(400).json({ state: 'invalid_request', message: '试算请求缺少公开版本或草稿修订号。' });
    }
    const conflict = () => response.status(409).json({
      state: 'version_conflict', message: '草稿、检查结果或公开班次已变化，请重新读取并检查。',
    });
    try {
      const published = await readDraftBase(draftId);
      if (!published?.publish_enabled || !published.preview_query_conditions || !runPublish) {
        return response.status(409).json({ state: 'impact_unavailable', message: '当前公告没有可试算的班次。' });
      }
      const current = checkedRevision(draftId, published, input);
      if (!current || publicationLock(draftId)) return conflict();
      const { check, draft } = current;
      if (check?.state !== 'passed' || !check.publication_preview) {
        return response.status(409).json({ state: 'check_required', message: '请通过当前草稿的资料检查后再试算。' });
      }
      // 只使用服务端保存的草稿与同一组演示条件，试算不进入发布日志和用户查询缓存。
      const conditions = published.preview_query_conditions;
      const result = await runPublish({ action: 'impact', ...scheduleUpdate(published, draft), conditions });
      if (result.state === 'incomplete') {
        return response.status(422).json({ state: result.state, message: result.message });
      }
      if (result.state !== 'ready' || result.preview.version_id !== check.publication_preview.version_id
          || result.preview.arrival_time !== check.publication_preview.arrival_time) return conflict();
      const latest = await readDraftBase(draftId);
      const latestCheck = latest && checkedRevision(draftId, latest, input)?.check;
      if (publicationLock(draftId) || latestCheck?.state !== 'passed' || latestCheck.checked_at !== check.checked_at) {
        return conflict();
      }
      return response.json({
        draft_revision: draft.draft_revision, base_version_id: draft.base_version_id, conditions,
        before: result.before, after: result.after,
      });
    } catch {
      return response.status(503).json({ state: 'impact_unavailable', message: '暂时无法完成试算，请重试。' });
    }
  });

  router.post('/drafts/:draftId/publications', authorizeMaintenance, json(), async (request, response) => {
    const { draftId } = request.params;
    const input = request.body;
    if (typeof input?.operation_key !== 'string' || !/^[A-Za-z0-9-]{1,72}$/.test(input.operation_key)
        || typeof input.base_version_id !== 'string'
        || !Number.isSafeInteger(input.draft_revision) || input.draft_revision < 1) {
      return response.status(400).json({ state: 'invalid_request', message: '发布请求缺少有效的操作键或草稿版本。' });
    }
    const existing = publications?.find(input.operation_key);
    if (existing) {
      if (existing.draft_id !== draftId || existing.draft_revision !== input.draft_revision
        || JSON.parse(existing.request_json).base_version_id !== input.base_version_id) {
        return response.status(409).json({ state: 'operation_conflict', message: '此操作键已用于另一份草稿或修订。' });
      }
      return response.json({ publication: await publications.lookup(existing) });
    }
    const published = await readDraftBase(draftId);
    if (!published?.publish_enabled || !publications) {
      return response.status(409).json({ state: 'publication_unavailable', message: '此样例提供草稿检查和预览。' });
    }
    const locked = publicationLock(draftId);
    if (locked) return response.json({ publication: locked });

    const current = checkedRevision(draftId, published, input);
    if (!current) {
      return response.status(409).json({ state: 'version_conflict', message: '公开版本或草稿已变化，请重新读取并检查。' });
    }
    const { draft, check } = current;
    if (check?.state !== 'passed' || !check.publication_preview) {
      return response.status(409).json({ state: 'check_required', message: '请通过当前草稿的资料检查，再确认发布。' });
    }
    const operation = publications.start(input.operation_key, draft, scheduleUpdate(published, draft), check.publication_preview);
    if (!operation) {
      return response.status(409).json({ state: 'publication_conflict', message: '草稿或发布操作已变化，请重新读取。' });
    }
    return response.json({ publication: await publications.publish(operation) });
  });

  router.use((error, _request, response, next) => {
    if (error.type === 'entity.parse.failed') {
      return response.status(400).json({ state: 'invalid_request', message: '请求的 JSON 格式无效。' });
    }
    return next(error);
  });

  return router;
}
