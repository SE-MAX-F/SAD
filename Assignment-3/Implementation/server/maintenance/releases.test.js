import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTripRouter } from './trips.js';
import { createPublisher } from './publication.js';
import { createReleaseRouter } from './releases.js';
import { createPreviewSamples, previewConditions } from './preview-samples.js';
import { handleShuttleTimetable } from '../shuttle-timetable.js';
import { handleQuery } from '../query.js';
import { planSource } from '../plan-source.js';

test('先开查询服务时能发现稍后初始化的公开库，明确选择的样例优先', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'jigo-startup-'));
  const file = join(directory, 'startup.sqlite');
  const env = { ...process.env };
  t.after(() => {
    for (const name of ['JIGO_MAINTENANCE_DB', 'JISHICHUFA_PLAN_DATA']) {
      if (env[name] === undefined) delete process.env[name];
      else process.env[name] = env[name];
    }
    unlinkSync(file);
    rmdirSync(directory);
  });
  delete process.env.JISHICHUFA_PLAN_DATA;
  process.env.JIGO_MAINTENANCE_DB = file;
  new DatabaseSync(file).close();
  assert.equal(planSource(), null);
  await createPublisher(file)({ action: 'init' });
  assert.equal(planSource(), file);
  process.env.JISHICHUFA_PLAN_DATA = join(directory, 'fixture.json');
  assert.equal(planSource(), process.env.JISHICHUFA_PLAN_DATA);
});

test('同一公开版供班车时刻表和行程查询使用，草稿、冲突和发布回执隔离', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'jigo-release-'));
  const file = join(directory, 'test.sqlite');
  const database = new DatabaseSync(file);
  const env = process.env.JISHICHUFA_PLAN_DATA;
  process.env.JISHICHUFA_PLAN_DATA = file;
  let server;
  t.after(async () => {
    if (server) await new Promise(done => server.close(done));
    database.close();
    if (env === undefined) delete process.env.JISHICHUFA_PLAN_DATA;
    else process.env.JISHICHUFA_PLAN_DATA = env;
    unlinkSync(file);
    rmdirSync(directory);
  });
  const runPublish = createPublisher(file);
  await runPublish({ action: 'init' });
  const app = express();
  const options = { database, authorizeMaintenance: (_req, _res, next) => next(), runPublish,
    getCheckDate: () => '2026-12-04',
    extractionModel: createPreviewSamples(runPublish, 'sample').sampleModel };
  app.use('/trips', createTripRouter(options));
  app.use('/release', createReleaseRouter(options));
  app.get('/table', handleShuttleTimetable);
  app.post('/query', express.json(), handleQuery);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function request(path, data, status = 200) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: data ? (path.startsWith('/trips/') ? 'PUT' : 'POST') : 'GET',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    const result = await r.json();
    assert.equal(r.status, status, JSON.stringify(result).slice(0, 230));
    return result;
  }
  const id = 'JD-SP-DB-1630';
  const when = { identity: 'student', date: '2026-12-04', time: '16:26', verified: true };
  const trial = (revision, other = {}, status) => request('/release/preview', { kind: 'trip', id, revision, ...when, ...other }, status);
  const read = async () => (await request('/table')).trips.find(r => r.id === id);
  const query = async query_id => (await request('/query', { query_id, request_revision: 1, conditions: previewConditions }))
    .candidate_outcomes.find(c => c.plan_id === 'P-JD-SP-SHUTTLE');
  const board = await request('/release');
  assert.equal(board.pending.length, 0);
  assert.equal(board.current.trips.length, 31);
  const notice = await request('/release/extract', { text: board.sample });
  assert.equal(notice.fields.find(f => f.field === 'departure_time').value, '16:40');
  const { trips, rules } = await request('/trips');
  const draft = { ...trips.find(r => r.id === id), departure_start: '16:40', announcement: { fields: notice.fields, text: board.sample } };
  await request('/trips/' + id, { ...draft, announcement: { ...draft.announcement, text: '公告已改写' } }, 422);
  const saved = (await request('/trips/' + id, draft)).trip;
  assert.equal((await read()).departure_start, '16:30');
  assert.equal((await query('first')).state, 'ineligible');
  await trial(saved.revision, { verified: false }, 422);
  await trial(saved.revision, { date: '2026-11-31' }, 422);
  const first = await trial(saved.revision);
  assert.deepEqual(first.before.map(c => c.plan_id), ['P-JD-SP-TEACHER', 'P-JD-SP-CJDL-METRO', 'P-JD-SP-BEIAN']);
  assert.deepEqual(first.after.slice(1), first.before);
  assert.equal(first.after[0].plan_id, 'P-JD-SP-SHUTTLE');
  assert.equal(first.after[0].arrive_at.slice(11,16), '17:40');
  assert.equal((await read()).departure_start, '16:30');
  const changed = (await request('/trips/' + id, { ...saved, calendar_note: '工作日运行' })).trip;
  await request('/release/publish', { ticket: first.ticket }, 409);
  const { ticket } = await trial(changed.revision);
  const receipt = await request('/release/publish', { ticket });
  assert.deepEqual(await request('/release/publish', { ticket }), receipt);
  assert.equal((await read()).departure_start, '16:40');
  assert.equal((await read()).source, undefined);
  const choice = await query('second');
  assert.equal(choice.version_id, receipt.version_id);
  assert.equal(choice.itinerary.arrive_at.slice(11,16), '17:40');
  const next = await request('/release');
  assert.equal(next.history.length, 1);
  assert.equal(next.pending.length, 0);
  assert.equal(next.history[0].item.draft.announcement.text, board.sample);
  const rule = { ...rules.fixed_shuttle, student_fen: 600, fare: '学生 6 元，教职工 2 元', source_rule: '联调票价' };
  await request('/trips/rules/fixed_shuttle', rule);
  assert.equal((await query('third')).itinerary.total_fare_fen, 500);
  const preview = await trial(2, { kind: 'rule', id: rule.type });
  await request('/release/publish', { ticket: preview.ticket });
  assert.equal((await query('fourth')).itinerary.total_fare_fen, 600);
  assert.equal((await request('/table')).rules.fixed_shuttle.fare, rule.fare);
  await request('/trips/extra', { ...changed, revision: 0, weekdays: [6], exceptions: [], announcement: null }, 201);
  assert.equal((await request('/table')).trips.length, 31);
  const more = await trial(1, { id: 'extra', date: '2026-12-05' });
  await request('/release/publish', { ticket: more.ticket });
  assert.equal((await request('/table')).trips.length, 32);
  assert.equal((await request('/release')).pending.length, 0);
  await request('/trips/unsupported', { ...changed, revision: 0, destination: '未收录方向', announcement: null }, 201);
  await trial(1, { id: 'unsupported' }, 422);
  assert.equal((await request('/table')).trips.length, 32);
});
