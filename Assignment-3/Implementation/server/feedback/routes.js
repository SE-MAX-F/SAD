import { Router, json } from 'express';
import { fileURLToPath } from 'node:url';
import { isObject, nowInShanghai, runCalculation, runPythonJson } from '../query.js';
import { getResult } from '../result-access.js';

const issueLabels = { schedule: '班次', fare: '费用', reservation: '预约', boarding_point: '乘车点', other: '其他' };
const submitErrors = {
  INVALID_PHOTOS: '请上传最多 3 张 JPEG 或 PNG 静态图片，每张不超过 2 MB、2000 万像素。',
  PHOTO_UNAVAILABLE: '图片处理暂不可用。请重试，或移除图片后提交文字。',
  INVALID_FEEDBACK_CONTEXT: '反馈对应的方案或查看版本有误。',
  INVALID_FEEDBACK_FIELDS: '请选择问题类型，并填写 1 至 500 字的描述。',
};
const reviewActions = {
  start: { from: ['pending', 'needs_evidence', 'needs_update'], to: 'reviewing' },
  needs_evidence: { from: ['reviewing'], to: 'needs_evidence' },
  needs_update: { from: ['reviewing'], to: 'needs_update' },
  no_change: { from: ['reviewing'], to: 'resolved' },
  resolved_by_version: { from: ['reviewing', 'needs_update'], to: 'resolved' },
};

function boundedText(value, length) {
  return typeof value === 'string' && value.length <= length && Boolean(value.trim());
}

function reject(response, status, error_code, message) {
  return response.status(status).json({ error_code, message });
}

function jsonError(error, _request, response, next) {
  if (error.type === 'entity.parse.failed') return reject(response, 400, 'INVALID_JSON', '请求的 JSON 格式无效。');
  if (error.type === 'entity.too.large') return reject(response, 413, 'BODY_TOO_LARGE', '请求内容过长。');
  if (error.code?.startsWith?.('ERR_SQLITE')) {
    return reject(response, 503, 'FEEDBACK_STORE_UNAVAILABLE', '暂时无法读取或保存反馈，请稍后核查。');
  }
  return next(error);
}

function submissionAccess(store, request, key) {
  const token = request.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  return boundedText(key, 72) ? store.authenticate(key, token) : null;
}

function receipt(row) {
  const base = { submission_key: row.submission_key, state: row.state };
  if (row.state === 'saved') return { ...base, feedback_id: row.feedback_id };
  if (row.state === 'failed') {
    return { ...base, error_code: row.error_code, message: submitErrors[row.error_code] };
  }
  return base;
}

function snapshotFromResult(context, input) {
  const itinerary = context.result.candidate_outcomes.find(({ itinerary }) =>
    itinerary?.itinerary_id === input.itinerary_id)?.itinerary;
  if (!itinerary) return null;
  const rides = context.guides?.[itinerary.itinerary_id] ?? [];
  const whole = input.step_index === undefined;
  const selected = whole ? rides : rides.filter(ride => ride.step_index === input.step_index);
  const binding = itinerary.feedback_context;
  if (!selected.length || selected.some(ride => itinerary.steps[ride.step_index]?.type !== 'ride')
    || binding?.plan_id !== itinerary.plan_id
    || binding?.viewed_version_id !== itinerary.version_id
    || (input.plan_id !== undefined && input.plan_id !== itinerary.plan_id)
    || (input.viewed_version_id !== undefined && input.viewed_version_id !== itinerary.version_id)) return null;
  // 只取本次查询的快照。整条行程保留每一段，不替用户指定其中一个班次。
  const segments = selected.map(ride => {
    const step = itinerary.steps[ride.step_index];
    return {
      step_index: ride.step_index, line_name: ride.line_name,
      from_name: ride.from_name, to_name: ride.to_name,
      service_date: step.service_date, departure_time: step.start_at?.slice(11, 16), trip_id: step.trip_id,
    };
  });
  const first = segments[0];
  return {
    plan_id: itinerary.plan_id,
    viewed_version_id: itinerary.version_id,
    scope: whole ? 'itinerary' : 'segment', segments,
    line_name: segments.map(item => item.line_name).filter(Boolean).join(' → ') || null,
    from_name: first.from_name,
    to_name: segments.at(-1).to_name,
    service_date: first.service_date,
    departure_time: first.departure_time,
    trip_id: segments.length === 1 ? first.trip_id : null,
    sources: context.result.sources.filter((item) => itinerary.source_refs.includes(item.evidence_id))
      .map(({ title, publisher }) => ({ title, publisher })),
  };
}

export function createFeedbackRouter(store) {
  const router = Router();
  let processing = 0;
  router.use(['/feedback', '/feedback-submissions'], (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/feedback-submissions', json({ limit: '8kb' }), (request, response) => {
    const { body } = request;
    if (!isObject(body)) return reject(response, 400, 'INVALID_REQUEST', '请提供反馈提交对象。');
    const previous = body.previous_submission_key;
    if (previous !== undefined) {
      const original = submissionAccess(store, request, previous);
      if (!original) return reject(response, 403, 'INVALID_SUBMISSION_ACCESS', '提交凭据无效。');
      if (original.state !== 'failed') {
        return reject(response, 409, 'CHECK_EXISTING_SUBMISSION', '请核查原提交，取得明确结果后再操作。');
      }
      return response.status(201).json(store.register(JSON.parse(original.snapshot_json), previous));
    }
    if (!boundedText(body.result_id, 128) || !boundedText(body.itinerary_id, 160)
        || (body.step_index !== undefined && (!Number.isSafeInteger(body.step_index) || body.step_index < 0))) {
      return reject(response, 400, 'INVALID_REQUEST', '请从当前攻略重新选择反馈范围。');
    }
    const context = getResult(request, response, body.result_id);
    if (!context) return;
    const snapshot = snapshotFromResult(context, body);
    if (!snapshot) return reject(response, 400, 'INVALID_FEEDBACK_CONTEXT', '找不到对应的行程，请返回攻略重新选择。');
    return response.status(201).json(store.register(snapshot));
  });

  router.post('/feedback', json({ limit: '8200kb' }), async (request, response) => {
    const { body } = request;
    if (!isObject(body) || !boundedText(body.submission_key, 72)) {
      return reject(response, 400, 'INVALID_REQUEST', '请求缺少有效的反馈提交键。');
    }
    const access = submissionAccess(store, request, body.submission_key);
    if (!access) return reject(response, 403, 'INVALID_SUBMISSION_ACCESS', '提交凭据无效。');
    const contents = {
      plan_id: typeof body.plan_id === 'string' ? body.plan_id : null,
      viewed_version_id: typeof body.viewed_version_id === 'string' ? body.viewed_version_id : null,
      issue_type: typeof body.issue_type === 'string' ? body.issue_type : null,
      description: typeof body.description === 'string' ? body.description.trim() : null,
    };
    let errorCode = null;
    if (contents.plan_id !== access.plan_id || contents.viewed_version_id !== access.viewed_version_id) {
      errorCode = 'INVALID_FEEDBACK_CONTEXT';
    } else if (!Object.hasOwn(issueLabels, contents.issue_type) || !boundedText(contents.description, 500)) {
      errorCode = 'INVALID_FEEDBACK_FIELDS';
    }
    let photos = [];
    if (body.images !== undefined) {
      // 原始内容参与同次提交比对，但只持久化重新编码后的图像。
      contents.images = body.images;
      if (!Array.isArray(body.images) || body.images.length > 3 || body.images.some(image =>
        typeof image !== 'string' || !image.length || image.length > 2796204 || image.length % 4 !== 0)) {
        errorCode = 'INVALID_PHOTOS';
      } else if (!errorCode && access.state === 'pending' && body.images.length) {
        if (processing >= 2) return reject(response, 503, 'PHOTO_BUSY', '图片处理中，请稍后核查并重试。');
        processing++;
        try {
          const result = await runPythonJson(['-B', fileURLToPath(new URL('./photos.py', import.meta.url))],
            body.images, 12000, process.env.JIGO_OCR_PYTHON || 'python', 17 * 1024 * 1024);
          if (result.invalid || result.images?.length !== body.images.length) errorCode = 'INVALID_PHOTOS';
          else photos = result.images.map(image => Buffer.from(image, 'base64'));
        } catch {
          errorCode = 'PHOTO_UNAVAILABLE';
        } finally {
          processing--;
        }
      }
    }
    const row = store.submit(body.submission_key, contents, errorCode, photos);
    if (!row) return reject(response, 409, 'SUBMISSION_CONTENT_CHANGED', '此提交键已用于其他内容，请核查原提交。');
    if (row.state === 'failed') return response.status(row.error_code === 'INVALID_FEEDBACK_CONTEXT' ? 409 : 400).json(receipt(row));
    return response.json(receipt(row));
  });

  router.get('/feedback-submissions/:submission_key', (request, response) => {
    const row = submissionAccess(store, request, request.params.submission_key);
    if (!row) return reject(response, 403, 'INVALID_SUBMISSION_ACCESS', '未取得此提交的核查权限。');
    return response.json(receipt(row));
  });

  router.use(jsonError);
  return router;
}

function withIssueLabel(feedback) {
  return { ...feedback, issue_label: issueLabels[feedback.issue_type] };
}

async function currentVersion(feedback) {
  try {
    const { found, ...status } = await runCalculation('version', {
      plan_id: feedback.plan_id, version_id: feedback.viewed_version_id, checked_at: nowInShanghai(),
    });
    return found ? status : null;
  } catch {
    return null;
  }
}

export function createFeedbackReviewRouter({ store, authorizeMaintenance, reviewerFor }) {
  const router = Router();
  router.use(authorizeMaintenance, (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', (_request, response) => response.json({ feedback: store.list().map(withIssueLabel) }));
  router.get('/:feedbackId/photos/:position', (request, response) => {
    const { feedbackId, position } = request.params;
    const photo = /^[0-2]$/.test(position) && store.photo(feedbackId, Number(position));
    if (!photo) return reject(response, 404, 'PHOTO_NOT_FOUND', '未找到该反馈图片。');
    response.set({ 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
    return response.type('image/jpeg').send(Buffer.from(photo));
  });

  router.get('/:feedbackId', async (request, response) => {
    const feedback = store.read(request.params.feedbackId);
    if (!feedback) return reject(response, 404, 'FEEDBACK_NOT_FOUND', '未找到这条反馈。');
    return response.json({ feedback: withIssueLabel(feedback), version_status: await currentVersion(feedback) });
  });

  router.post('/:feedbackId/reviews', json({ limit: '12kb' }), async (request, response) => {
    const reviewer = reviewerFor(request);
    if (!reviewer) return reject(response, 403, 'MAINTENANCE_REQUIRED', '需要维护权限。');
    const { body } = request;
    const action = Object.hasOwn(reviewActions, body?.action) ? reviewActions[body.action] : null;
    if (!action || !Number.isSafeInteger(body?.review_revision) || body.review_revision < 0) {
      return reject(response, 400, 'INVALID_REVIEW', '请求缺少核验动作或核验修订号。');
    }
    const feedback = store.read(request.params.feedbackId);
    if (!feedback) return reject(response, 404, 'FEEDBACK_NOT_FOUND', '未找到这条反馈。');
    if (body.review_revision !== feedback.review_revision || !action.from.includes(feedback.review_state)) {
      return reject(response, 409, 'REVIEW_CHANGED', '核验记录已变化，请重新读取。');
    }
    const starting = body.action === 'start';
    if (!starting && (!boundedText(body.evidence, 1000) || !boundedText(body.conclusion, 1000))) {
      return reject(response, 400, 'INVALID_REVIEW', '请填写核验依据和结论。');
    }
    let version = null;
    if (body.action === 'resolved_by_version') {
      const status = await currentVersion(feedback);
      version = status?.current_published_version_id;
      if (!version || version !== body.resolution_version_id || version === feedback.viewed_version_id) {
        return reject(response, 409, 'PUBLIC_VERSION_CHANGED', '当前公开版本已变化，请重新核对。');
      }
    }
    const saved = store.review(feedback, {
      state: action.to,
      evidence: starting ? feedback.review_evidence : body.evidence.trim(),
      conclusion: starting ? feedback.review_conclusion : body.conclusion.trim(),
      version,
    }, reviewer);
    if (!saved) return reject(response, 409, 'REVIEW_CHANGED', '核验记录已变化，请重新读取。');
    return response.json({ feedback: withIssueLabel(saved) });
  });

  router.use(jsonError);
  return router;
}
