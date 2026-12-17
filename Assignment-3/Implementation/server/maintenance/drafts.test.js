import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import express from 'express';
import { handleQuery } from '../query.js';
import { handleGuideVersion } from '../result-handlers.js';
import { createDraftRouter } from './drafts.js';
import { createPreviewSamples } from './preview-samples.js';
import { createPublisher, inspectScheduleUpdate } from './publication.js';

function sampleBase(name) {
  const { source_snapshot: source, response } = JSON.parse(readFileSync(
    new URL(`./extractions/samples/${name}.json`, import.meta.url), 'utf8',
  ));
  return {
    plan_id: 'P-TEST',
    version_id: 'V-TEST-1',
    origin: '嘉定校区示例站点甲',
    destination: '四平路校区示例站点乙',
    departure_time: '17:10',
    arrival_time: '17:50',
    source: { ...source, original: source.paragraphs.join('\n\n') },
    review_fields: response.fields,
  };
}

async function mountTestRouter(t, fixture = 'normal', { database = new DatabaseSync(':memory:'), getCheckDate } = {}) {
  const published = sampleBase(fixture);
  const app = express();
  app.use('/api/v1/admin', createDraftRouter({
    database,
    authorizeMaintenance: (_request, _response, next) => next(),
    readDraftBase: (draftId) => (draftId === 'test' ? published : undefined),
    getCheckDate: getCheckDate ?? (() => '2026-11-18'),
  }));
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    database.close();
  });
  await once(server, 'listening');
  const draftUrl = `http://127.0.0.1:${server.address().port}/api/v1/admin/drafts/test`;

  async function request(method = 'GET', path = '', body) {
    const response = await fetch(draftUrl + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }
  return { request, published };
}

function identity(draft) {
  return { base_version_id: draft.base_version_id, draft_revision: draft.draft_revision };
}

function saveInput(draft) {
  return {
    ...identity(draft),
    departure_time: draft.departure_time,
    change_summary: '核对本次公告',
    review: { ...draft.review, verified: true },
  };
}

test('保存后才能检查，修改草稿后旧检查失效', async (t) => {
  const { request } = await mountTestRouter(t);
  const { data: initial } = await request();
  const notSaved = await request('POST', '/checks', identity(initial.draft));
  assert.equal(notSaved.status, 409);
  assert.equal(notSaved.data.state, 'save_required');

  const saved = await request('PUT', '', saveInput(initial.draft));
  assert.equal(saved.status, 200);
  assert.equal(saved.data.check, null);
  const checked = await request('POST', '/checks', identity(saved.data.draft));
  assert.equal(checked.status, 200);
  assert.equal(checked.data.check.state, 'passed');
  assert.equal(checked.data.check.draft_revision, 1);
  assert.deepEqual((await request()).data.check, checked.data.check);

  const input = saveInput(saved.data.draft);
  input.departure_time = '17:15';
  const edited = await request('PUT', '', input);
  assert.equal(edited.status, 200);
  assert.equal(edited.data.published.departure_time, '17:10');
  assert.equal(edited.data.draft.draft_revision, 2);
  assert.equal(edited.data.check, null);
  const stale = await request('POST', '/checks', identity(saved.data.draft));
  assert.equal(stale.status, 409);
  assert.equal((await request()).data.check, null);

  const rechecked = await request('POST', '/checks', identity(edited.data.draft));
  assert.equal(rechecked.data.check.state, 'blocked');
  assert.ok(rechecked.data.check.blocking_issues.some(({ field }) => field === 'departure_time'));
});

test('缺少乘车资格依据的公告可以保存，检查时阻止发布', async (t) => {
  const { request } = await mountTestRouter(t, 'missing-eligibility');
  const { data: initial } = await request();
  const saved = await request('PUT', '', saveInput(initial.draft));
  assert.equal(saved.status, 200);
  assert.equal(saved.data.draft.review.fields.eligibility.value, '');
  assert.equal(saved.data.draft.review.fields.reservation.value, '无需预约');
  const checked = await request('POST', '/checks', identity(saved.data.draft));
  assert.deepEqual(checked.data.check.blocking_issues, [{ field: 'eligibility', message: '缺少乘车资格依据。' }]);
  assert.equal(checked.data.check.state, 'blocked');
});

test('未知票价留空时给出提醒，缺少免费依据的零元票价会被拦截', async (t) => {
  const { request } = await mountTestRouter(t);
  const { data: initial } = await request();
  const input = saveInput(initial.draft);
  input.review.fields.fare_fen.value = '';
  const { data: { draft } } = await request('PUT', '', input);
  const { data: { check } } = await request('POST', '/checks', identity(draft));
  assert.equal(check.state, 'passed');
  assert.deepEqual(check.warnings, [{ field: 'fare_fen', message: '票价未明确，保留缺项。' }]);

  const nextInput = saveInput(draft);
  nextInput.review.fields.fare_fen.value = '0';
  const { data: { draft: edited } } = await request('PUT', '', nextInput);
  const { data: { check: rechecked } } = await request('POST', '/checks', identity(edited));
  assert.equal(rechecked.state, 'blocked');
  assert.ok(rechecked.blocking_issues.some(({ field }) => field === 'fare_fen'));
});

test('兼容已有的两字段草稿和保存请求', async (t) => {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    CREATE TABLE maintenance_drafts (
      draft_id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, base_version_id TEXT NOT NULL,
      draft_revision INTEGER NOT NULL CHECK (draft_revision > 0), departure_time TEXT NOT NULL,
      change_summary TEXT NOT NULL, updated_at TEXT NOT NULL
    ) STRICT;
    INSERT INTO maintenance_drafts VALUES ('test', 'P-TEST', 'V-TEST-1', 3, '17:15', '原有草稿', '2026-11-18T01:00:00Z');
  `);
  const { request } = await mountTestRouter(t, 'normal', { database });
  const { data: { draft, check } } = await request();
  assert.equal(draft.departure_time, '17:15');
  assert.equal(draft.draft_revision, 3);
  assert.equal(draft.change_summary, '原有草稿');
  assert.equal(draft.review.fields.departure_time.value, '17:15');
  assert.equal(draft.review.verified, false);
  assert.equal(check, null);

  const saved = await request('PUT', '', { ...identity(draft), departure_time: '', change_summary: '尚需补齐时刻' });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.draft.draft_revision, 4);
  assert.deepEqual(saved.data.field_issues, [{ field: 'departure_time', message: '发车时间待补充。' }]);
});

test('到站估算缺少公告原句时保留原提醒，时刻冲突时阻止发布', async () => {
  const published = {
    publish_enabled: true, departure_time: '16:30', arrival_time: '17:25',
    source: { paragraphs: ['预计17:35到达。'] },
  };
  const reminder = { code: 'estimated_arrival', field: 'arrival_time', message: '按原班次推算到达时间。' };
  const run = async () => ({ state: 'passed', preview: { departure_time: '16:40', arrival_time: '17:35' }, reminders: [reminder] });
  const inspect = (value, quote, paragraph = 1) => inspectScheduleUpdate(run, published, {
    departure_time: '16:40', review: { fields: {
      arrival_time: { value, evidence_quote: quote, evidence_paragraph: paragraph },
    } },
  }, { state: 'passed', warnings: [] });
  for (const check of [await inspect('17:35', ''), await inspect('17:35', '预计17:35', 2),
    await inspect('17:35', '公告写明17:35')]) {
    assert.deepEqual(check.warnings, [reminder]);
  }
  assert.match((await inspect('17:35', '预计17:35')).warnings[0].message, /公告预计 17:35 到站/);
  published.arrival_time = '17:20';
  assert.deepEqual((await inspect('17:35', '预计17:35')).warnings, [reminder]);
  published.arrival_time = '17:25';
  const mismatch = await inspect('17:36', '预计17:36到达');
  assert.equal(mismatch.state, 'blocked');
  assert.match(mismatch.blocking_issues[0].message, /17:35/);
  assert.deepEqual(mismatch.warnings, [reminder]);
});

test('试算对比已检查的草稿且不影响公开查询，发布后查询与试算一致，重复请求返回原操作', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'jigo-p07-'));
  const databasePath = join(directory, 'publish#test.sqlite');
  const database = new DatabaseSync(databasePath);
  const oldPlanData = process.env.JISHICHUFA_PLAN_DATA;
  process.env.JISHICHUFA_PLAN_DATA = databasePath;
  let server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    database.close();
    if (oldPlanData === undefined) delete process.env.JISHICHUFA_PLAN_DATA;
    else process.env.JISHICHUFA_PLAN_DATA = oldPlanData;
    rmSync(databasePath, { force: true });
    rmdirSync(directory);
  });

  const runPublish = createPublisher(databasePath);
  await runPublish({ action: 'init' });
  const { readDraftBase, sampleModel } = createPreviewSamples(runPublish, 'sample');
  const app = express();
  app.use('/api/v1/admin', createDraftRouter({
    database, authorizeMaintenance: (_req, _res, next) => next(), readDraftBase,
    getCheckDate: () => '2026-12-04', extractionModel: sampleModel,
    async runPublish(input) {
      const result = await runPublish(input);
      // 写入后模拟发布响应中断，要求从已生效的版本找回同一次操作。
      if (input.action === 'publish') throw new Error('response lost');
      return result;
    },
  }));
  app.post('/api/v1/queries', express.json(), handleQuery);
  app.get('/api/v1/plans/:plan_id/versions/:version_id/status', handleGuideVersion);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const path = '/api/v1/admin/drafts/publish-demo';
  async function request(method, endpoint, body) {
    const response = await fetch(baseUrl + endpoint, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }
  const { data: initial } = await request('GET', path);
  const query = (query_id) => request('POST', '/api/v1/queries', {
    query_id, request_revision: 1, conditions: initial.published.preview_query_conditions,
  });
  const shuttle = ({ data }) => data.candidate_outcomes.find((item) => item.plan_id === initial.published.plan_id);
  assert.equal(shuttle(await query('before')).state, 'ineligible');

  const extractionInput = {
    draft_revision: initial.draft.draft_revision,
    source_snapshot_id: initial.published.source.source_snapshot_id,
    extraction_operation_id: 'test-extract',
  };
  const { data: extracted } = await request('POST', `${path}/extractions`, extractionInput);
  assert.equal(extracted.draft_id, 'publish-demo');
  const input = saveInput(initial.draft);
  for (const item of extracted.fields.filter(({ field }) => ['departure_time', 'arrival_time'].includes(field))) {
    input.review.fields[item.field] = item;
  }
  input.departure_time = input.review.fields.departure_time.value;
  assert.equal(input.departure_time, '16:40');
  const saved = await request('PUT', path, input);
  assert.equal(saved.status, 200);
  assert.equal((await request('POST', `${path}/extractions`, extractionInput)).status, 409);
  assert.equal(shuttle(await query('after-save')).version_id, 'V-JD-SP-SHUTTLE-1');

  const impact = (body) => request('POST', `${path}/impact`, body);
  const first = identity(saved.data.draft);
  assert.equal((await impact({})).status, 400);
  assert.equal((await impact(first)).data.state, 'check_required');
  await request('POST', `${path}/checks`, first);
  const revised = await request('PUT', path, { ...input, ...first, change_summary: '定班车延后十分钟，16:40 发车。' });
  const latest = identity(revised.data.draft);
  assert.equal((await impact(first)).data.state, 'version_conflict');
  assert.equal((await impact(latest)).data.state, 'check_required');
  const publicationInput = { ...latest, operation_key: 'test-publish' };
  const publish = () => request('POST', `${path}/publications`, publicationInput);
  assert.equal((await publish()).data.state, 'check_required');
  const { data: { check } } = await request('POST', `${path}/checks`, latest);
  assert.equal(check.state, 'passed', JSON.stringify(check.blocking_issues));
  assert.match(check.warnings.find(item => item.code === 'estimated_arrival').message,
    /公告预计 17:35 到站，与按原班次 55 分钟估算的结果一致/);
  assert.ok(check.warnings.some(item => item.field === 'luggage'));
  assert.equal(check.publication_preview.version_id, 'V-JD-SP-SHUTTLE-2');
  const preview = await impact({ ...latest, departure_time: '17:10', conditions: {} });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  const { before, after, conditions } = preview.data;
  assert.deepEqual(conditions, initial.published.preview_query_conditions);
  assert.deepEqual(before.map(item => item.arrive_at.slice(11, 16)), ['18:20', '18:28', '19:01']);
  assert.deepEqual(after.slice(1), before);
  assert.equal(after[0].plan_id, initial.published.plan_id);
  assert.equal(after[0].duration_s, 74 * 60);
  assert.equal(after[0].total_fare_fen, 500);
  assert.deepEqual(after[0].steps.map(step => step.type), ['walk', 'wait', 'ride', 'walk']);
  assert.equal(after[0].steps[2].start_at.slice(11, 16), '16:40');
  assert.match(after[0].rides[0].from_name, /广楼/);
  assert.doesNotMatch(JSON.stringify(preview.data), /result_access|feedback_context|result_id/);
  assert.equal(shuttle(await query('after-impact')).state, 'ineligible');
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM maintenance_publications').get().n, 0);
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM published_plan_versions WHERE version_id = ?')
    .get(check.publication_preview.version_id).n, 0);
  const { data: { publication } } = await publish();
  assert.equal(publication.state, 'published');
  assert.equal((await impact(latest)).status, 409);
  assert.equal(publication.trip.departure_time, '16:40');
  assert.equal((await publish()).data.publication.operation_id, publication.operation_id);
  assert.equal((await request('GET', path)).data.publication.operation_id, publication.operation_id);

  const updated = await query('after-publish');
  const candidate = shuttle(updated);
  assert.equal(candidate.state, 'applicable');
  assert.equal(candidate.version_id, 'V-JD-SP-SHUTTLE-2');
  assert.equal(candidate.itinerary.arrive_at.slice(11, 16), '17:40');
  assert.equal(candidate.itinerary.arrive_at, after[0].arrive_at);
  assert.deepEqual(candidate.itinerary.steps, after[0].steps);
  assert.deepEqual(candidate.itinerary.selected_trips, ['JD-SP-DB-1640']);
  assert.equal(updated.data.ranking.ranked[0], candidate.itinerary.itinerary_id);
  const old = await request('GET', `/api/v1/plans/${candidate.plan_id}/versions/V-JD-SP-SHUTTLE-1/status`);
  assert.ok(old.data.change_reasons.includes('updated'));
  assert.equal(old.data.current_published_version_id, candidate.version_id);
});
