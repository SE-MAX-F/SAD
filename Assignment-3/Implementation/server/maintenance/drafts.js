import { Router, json } from 'express';

function departureIssues(departureTime) {
  if (departureTime.trim() === '') {
    return [{ field: 'departure_time', message: '发车时间待补充。' }];
  }
  if (!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(departureTime)) {
    return [{ field: 'departure_time', message: '请输入 24 小时制的发车时间，例如 17:15。' }];
  }
  return [];
}

export function createDraftRouter({ database, authorizeMaintenance, readDraftBase }) {
  if (typeof authorizeMaintenance !== 'function' || typeof readDraftBase !== 'function') {
    throw new TypeError('维护草稿路由需要权限中间件和公开资料读取函数。');
  }

  database.exec(`
    CREATE TABLE IF NOT EXISTS maintenance_drafts (
      draft_id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      base_version_id TEXT NOT NULL,
      draft_revision INTEGER NOT NULL CHECK (draft_revision > 0),
      departure_time TEXT NOT NULL,
      change_summary TEXT NOT NULL,
      updated_at TEXT NOT NULL
    ) STRICT
  `);

  const readDraft = database.prepare('SELECT * FROM maintenance_drafts WHERE draft_id = ?');
  const insertDraft = database.prepare(`
    INSERT INTO maintenance_drafts (
      draft_id, plan_id, base_version_id, draft_revision, departure_time, change_summary, updated_at
    )
    VALUES (?, ?, ?, 1, ?, ?, ?)
    ON CONFLICT (draft_id) DO NOTHING
    RETURNING *
  `);
  const updateDraft = database.prepare(`
    UPDATE maintenance_drafts
    SET departure_time = ?, change_summary = ?, updated_at = ?, draft_revision = draft_revision + 1
    WHERE draft_id = ? AND plan_id = ? AND base_version_id = ? AND draft_revision = ?
    RETURNING *
  `);

  const router = Router();
  const draftRoute = router.route('/drafts/:draftId');

  draftRoute.all((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  draftRoute.get(authorizeMaintenance, async (request, response) => {
    const { draftId } = request.params;
    const published = await readDraftBase(draftId);
    if (!published) {
      return response.status(404).json({ state: 'not_found', message: '未找到这条班次资料。' });
    }

    const draft = readDraft.get(draftId) ?? {
      draft_id: draftId,
      plan_id: published.plan_id,
      base_version_id: published.version_id,
      draft_revision: 0,
      departure_time: published.departure_time,
      change_summary: '',
      updated_at: null,
    };
    return response.json({ published, draft, field_issues: departureIssues(draft.departure_time) });
  });

  draftRoute.put(authorizeMaintenance, json(), async (request, response) => {
    const { draftId } = request.params;
    const input = request.body;
    if (
      typeof input?.base_version_id !== 'string'
      || !Number.isSafeInteger(input?.draft_revision)
      || input.draft_revision < 0
      || typeof input.departure_time !== 'string'
      || typeof input.change_summary !== 'string'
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

    const savedAt = new Date().toISOString();
    const draft = input.draft_revision === 0
      ? insertDraft.get(
        draftId, published.plan_id, input.base_version_id,
        input.departure_time, input.change_summary, savedAt,
      )
      : updateDraft.get(
        input.departure_time, input.change_summary, savedAt,
        draftId, published.plan_id, input.base_version_id, input.draft_revision,
      );

    if (!draft) {
      return response.status(409).json({
        state: 'version_conflict',
        message: '草稿已更新。请读取最新草稿并核对本次修改。',
      });
    }
    return response.json({ published, draft, field_issues: departureIssues(draft.departure_time) });
  });

  router.use((error, _request, response, next) => {
    if (error.type === 'entity.parse.failed') {
      return response.status(400).json({ state: 'invalid_request', message: '请求的 JSON 格式无效。' });
    }
    return next(error);
  });

  return router;
}
