import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import express from 'express';
import { feedbackDemoScenario } from '../maintenance/preview-samples.js';
import { createPublisher } from '../maintenance/publication.js';
import { handleQuery } from '../query.js';
import { createFeedbackReviewRouter, createFeedbackRouter } from './routes.js';
import { createFeedbackStore } from './store.js';

const base = '/api/v1';
const submissions = `${base}/feedback-submissions`;
const submit = `${base}/feedback`;
const reviewQueue = `${base}/admin/feedback`;
const admin = { 'X-Test-Maintainer': 'yes' };

async function startFixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'jigo-feedback-'));
  const dbPath = join(directory, 'feedback.sqlite');
  const previous = process.env.JISHICHUFA_PLAN_DATA;
  process.env.JISHICHUFA_PLAN_DATA = dbPath;
  const runPublish = createPublisher(dbPath);
  let database;
  let server;
  let url;

  async function close() {
    if (server) await new Promise((resolve) => server.close(resolve));
    server = null;
    database?.close();
    database = null;
  }

  async function restart() {
    await close();
    const app = express();
    database = new DatabaseSync(dbPath);
    const store = createFeedbackStore(database);
    app.post(`${base}/queries`, express.json(), handleQuery);
    app.use(base, createFeedbackRouter(store));
    app.use(reviewQueue, createFeedbackReviewRouter({
      store,
      authorizeMaintenance: (request, response, next) => {
        if (request.get('X-Test-Maintainer') === 'yes') next();
        else response.status(403).json({ error_code: 'forbidden' });
      },
      reviewerFor: () => '测试维护员',
    }));
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = `http://127.0.0.1:${server.address().port}`;
  }

  t.after(async () => {
    await close();
    if (previous === undefined) delete process.env.JISHICHUFA_PLAN_DATA;
    else process.env.JISHICHUFA_PLAN_DATA = previous;
    rmSync(dbPath, { force: true });
    rmdirSync(directory);
  });
  await runPublish({ action: 'init' });
  await restart();

  async function request(path, { body, token, headers = {} } = {}) {
    const response = await fetch(url + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.headers.get('content-type') === 'image/jpeg') {
      return { status: response.status, data: Buffer.from(await response.arrayBuffer()), headers: response.headers };
    }
    return { status: response.status, data: await response.json() };
  }

  const outcome = await request(`${base}/queries`, {
    body: { query_id: randomUUID(), request_revision: 1, conditions: feedbackDemoScenario.conditions },
  });
  const itinerary = outcome.data.candidate_outcomes.find(({ plan_id }) => plan_id === feedbackDemoScenario.plan_id).itinerary;
  const guideToken = outcome.data.result_access.token;
  const guideInput = {
    result_id: outcome.data.result_id, itinerary_id: itinerary.itinerary_id,
    step_index: itinerary.steps.findIndex((step) => step.type === 'ride'), ...itinerary.feedback_context,
  };

  async function register() {
    const res = await request(submissions, { token: guideToken, body: guideInput });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    return {
      token: res.data.submission_access.token,
      body: { submission_key: res.data.submission_key, ...itinerary.feedback_context,
        issue_type: 'schedule', description: '演示反馈：查看的发车时间需核对。' },
    };
  }

  return { request, register, restart, runPublish, guideInput, guideToken };
}

test('附图与原反馈一起持久化，重复请求不再写入，查看图片要求维护权限', async t => {
  const { request, register, restart } = await startFixture(t);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const entry = await register();
  entry.body.images = [png, png, png];
  const first = await request(submit, entry);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  await restart();
  assert.deepEqual((await request(submit, entry)).data, first.data);
  entry.body.images.pop();
  assert.equal((await request(submit, entry)).status, 409);
  const url = reviewQueue + '/' + first.data.feedback_id;
  const { data } = await request(url, { headers: admin });
  assert.equal(data.feedback.photo_count, 3);
  assert.equal(JSON.stringify(data).includes(png), false);
  assert.equal((await request(url + '/photos/0')).status, 403);
  assert.equal((await request(url + '/photos/3', { headers: admin })).status, 404);
  const picture = await request(url + '/photos/2', { headers: admin });
  assert.equal(picture.data.readUInt16BE(0), 0xffd8);
  assert.equal(picture.headers.get('cache-control'), 'no-store');
  const jpeg = await register();
  jpeg.body.images = [picture.data.toString('base64')];
  assert.equal((await request(submit, jpeg)).status, 200);
  for (const images of [[png, 'YWJj'], [png,png,png,png], 'bad']) {
    const bad = await register();
    bad.body.images = images;
    const response = await request(submit, bad);
    assert.equal(response.data.state, 'failed');
    assert.equal(response.data.error_code, 'INVALID_PHOTOS');
  }
  assert.equal((await request(reviewQueue, { headers: admin })).data.feedback.length, 2);
});

test('嘉定到虹桥的多段行程可反馈整个方案或单段，核查和后台详情保留相同关联', async t => {
  const { request } = await startFixture(t);
  const { places, initialForm, prepareConditions } = await import('../../miniprogram/domain/conditions.js');
  const payload = prepareConditions({ ...initialForm, originIndex: places.findIndex(place => place.place_id === 'CAMPUS-JD'),
    destinationIndex: places.findIndex(place => place.place_id === 'HUB-HQ-RAIL'), identityIndex: 1,
    departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-16', time: '09:40' });
  const { data: result } = await request(base + '/queries', {
    body: { ...payload, query_id: randomUUID(), request_revision: 1 },
  });
  const { itinerary } = result.candidate_outcomes.find(item => item.itinerary?.itinerary_id === result.ranking.ranked[0]);
  const rides = itinerary.steps.map((step, index) => step.type === 'ride' ? index : -1).filter(index => index >= 0);
  assert.equal(rides.length, 3);
  const start = fields => request(submissions, { token: result.result_access.token,
    body: { result_id: result.result_id, itinerary_id: itinerary.itinerary_id, ...fields } });
  for (const fields of [{ step_index: 0 }, { step_index: null }, { step_index: 999 }, { viewed_version_id: 'invalid' }]) {
    assert.equal((await start(fields)).status, 400);
  }
  for (const [scope, fields] of [['itinerary', {}], ['segment', { step_index: rides[1] }]]) {
    const { status, data } = await start(fields);
    assert.equal(status, 201);
    const token = data.submission_access.token;
    const body = { submission_key: data.submission_key, ...itinerary.feedback_context,
      issue_type: 'other', description: '联调样例，请核对乘车点说明。' };
    const receipt = await request(submit, { token, body });
    assert.equal(receipt.data.state, 'saved');
    assert.deepEqual((await request(submissions + '/' + data.submission_key, { token })).data, receipt.data);
    assert.deepEqual((await request(submit, { token, body })).data, receipt.data);
    const detail = await request(reviewQueue + '/' + receipt.data.feedback_id, { headers: admin });
    const { snapshot } = detail.data.feedback;
    assert.equal(snapshot.scope, scope);
    assert.equal(snapshot.viewed_version_id, itinerary.version_id);
    assert.deepEqual(snapshot.segments.map(item => item.step_index), scope === 'itinerary' ? rides : [rides[1]]);
    assert.equal(snapshot.trip_id, scope === 'itinerary' ? null : itinerary.steps[rides[1]].trip_id);
  }
  assert.equal((await request(reviewQueue, { headers: admin })).data.feedback.length, 2);
});

test('旧攻略反馈保存后可去重、重启核查，并在后台保留原版和新版关联', async (t) => {
  const { request, register, restart, runPublish } = await startFixture(t);
  const input = await register();
  const version = await runPublish({ action: 'publish', plan_id: input.body.plan_id,
    base_version_id: input.body.viewed_version_id, trip_id: 'JD-SP-DB-1630', departure_time: '16:40',
    change_summary: '在发送反馈前验证公开版已变化。' });
  assert.equal(version.state, 'published');

  const [first, duplicate] = await Promise.all([request(submit, input), request(submit, input)]);
  assert.equal(first.data.state, 'saved');
  assert.deepEqual(duplicate.data, first.data);
  assert.equal((await request(submit, { ...input, body: { ...input.body, description: '修改另一条内容' } })).status, 409);

  await restart();
  const check = await request(`${submissions}/${input.body.submission_key}`, { token: input.token });
  assert.deepEqual(check.data, first.data);
  assert.equal((await request(reviewQueue, { token: input.token })).status, 403);
  const list = await request(reviewQueue, { headers: admin });
  assert.equal(list.data.feedback.length, 1);
  const path = `${reviewQueue}/${first.data.feedback_id}`;
  const detail = await request(path, { headers: admin });
  const old = detail.data.feedback;
  assert.equal(old.viewed_version_id, 'V-JD-SP-SHUTTLE-1');
  assert.equal(old.snapshot.departure_time, '16:30');
  assert.equal(detail.data.version_status.current_published_version_id, 'V-JD-SP-SHUTTLE-2');
  assert.equal(Object.hasOwn(old, 'token_hash'), false);
  assert.equal(JSON.stringify(old.snapshot).includes('coordinates'), false);

  const review = (body) => request(`${path}/reviews`, { headers: admin, body });
  const started = await review({ action: 'start', review_revision: 0 });
  assert.equal(started.data.feedback.review_state, 'reviewing');
  assert.equal((await review({ action: 'start', review_revision: 0 })).status, 409);
  const checked = await review({ action: 'needs_update', review_revision: 1, evidence: '核对原攻略。', conclusion: '待补班次更新。' });
  assert.equal(checked.data.feedback.review_state, 'needs_update');
  const resolution = { action: 'resolved_by_version', review_revision: 2, evidence: '已核对公开新版。', conclusion: '新版确认解决。' };
  assert.equal((await review({ ...resolution, resolution_version_id: 'V-UNRELATED' })).status, 409);
  const done = await review({ ...resolution, resolution_version_id: version.version_id });
  assert.equal(done.data.feedback.review_state, 'resolved');
  assert.equal(done.data.feedback.resolution_version_id, version.version_id);
  assert.equal(done.data.feedback.viewed_version_id, old.viewed_version_id);
  assert.deepEqual((await request(`${submissions}/${input.body.submission_key}`, { token: input.token })).data, first.data);
});

test('核查凭据按提交隔离，明确未保存才可登记新尝试', async (t) => {
  const { request, register, guideInput, guideToken } = await startFixture(t);
  assert.equal((await request(submissions, { token: guideToken, body: { ...guideInput, step_index: 0 } })).status, 400);
  const first = await register();
  const second = await register();
  const firstKey = first.body.submission_key;
  const path = `${submissions}/${firstKey}`;
  assert.equal((await request(path)).status, 403);
  assert.equal((await request(path, { token: second.token })).status, 403);
  assert.equal((await request(submit, { ...first, token: second.token })).status, 403);
  assert.equal((await request(path, { token: first.token })).data.state, 'pending');
  const retry = () => request(submissions, { token: first.token, body: { previous_submission_key: firstKey } });
  assert.equal((await retry()).status, 409);
  const wrongVersion = await request(submit, { ...first, body: { ...first.body, viewed_version_id: 'V-UNRELATED' } });
  assert.equal(wrongVersion.status, 409);
  assert.equal(wrongVersion.data.state, 'failed');
  assert.equal((await request(path, { token: first.token })).data.state, 'failed');
  assert.equal((await request(reviewQueue, { headers: admin })).data.feedback.length, 0);
  const { data: fresh } = await retry();
  assert.notEqual(fresh.submission_key, firstKey);
  const saved = await request(submit, { token: fresh.submission_access.token,
    body: { ...first.body, submission_key: fresh.submission_key } });
  assert.equal(saved.data.state, 'saved');
  assert.equal((await request(reviewQueue, { headers: admin })).data.feedback.length, 1);
});
