const assert = require('node:assert/strict');
const test = require('node:test');
const { queryState } = require('../state/query');
const { initialForm } = require('../domain/conditions');
const { query_request_by_duration: sample } = require('../../query-design/data/expected/01-timetable-cross-campus.json');

const base = process.env.JIGO_PR31_API_URL;
const admin = process.env.JIGO_PR31_ADMIN_URL;
const httpTest = { skip: !base || !admin };
const event = value => ({ detail: { value } });

async function request(path, method = 'GET', body, headers) {
  const response = await fetch(new URL(path, base), {
    method, body: JSON.stringify(body), headers: headers ?? { 'Content-Type': 'application/json' },
  });
  return { statusCode: response.status, data: await response.json() };
}

async function mountFeedback(t, intercept) {
  queryState.edit(initialForm);
  const { request: query } = queryState.start('', sample);
  const { statusCode, data: result } = await request('/api/v1/queries', 'POST', query);
  assert.equal(statusCode, 200);
  assert.ok(queryState.complete(query, result));
  const candidate = result.candidate_outcomes.find(item => item.plan_id === 'P-JD-SP-SHUTTLE');
  const itinerary = candidate.itinerary;
  const step = itinerary.steps.findIndex(item => item.type === 'ride');
  assert.ok(queryState.select(itinerary.itinerary_id));
  const calls = [];
  global.wx = {
    request(options) {
      const path = new URL(options.url).pathname;
      const call = { ...options, path };
      calls.push(call);
      const send = () => request(path, options.method, options.data, options.header);
      Promise.resolve().then(async () => {
        const reply = intercept ? await intercept(call, send) : await send();
        if (reply) options.success(reply);
        else options.fail({ errMsg: 'request:fail timeout' });
      }).catch(options.fail);
    },
  };
  let page;
  global.Page = definition => {
    page = { ...definition, data: structuredClone(definition.data), setData(patch) { Object.assign(this.data, patch); } };
  };
  const moduleId = require.resolve('../pages/feedback/index');
  delete require.cache[moduleId];
  require(moduleId);
  t.after(() => { delete global.wx; delete global.Page; queryState.edit(initialForm); });
  page.onLoad({ step: String(step) });
  assert.equal(page.data.plan, '嘉定—四平直达定班车');
  assert.match(page.data.segment, /广楼南侧.*赤峰路200号停车场/);
  assert.equal(page.data.version, candidate.version_id);
  return { page, calls, itinerary, step };
}

test('RF-PR31-01 正文两次未抵达，核到 pending 后按原键和正文重发且仅保存一条', httpTest, async t => {
  let sends = 0;
  let finish;
  const gate = new Promise(resolve => { finish = resolve; });
  const { page, calls, itinerary, step } = await mountFeedback(t, async (call, send) => {
    if (call.path !== '/api/v1/feedback') return send();
    sends += 1;
    if (sends === 1) return null;
    if (sends === 2) { await gate; return null; }
    return send();
  });
  const description = 'PR31 同次重发用例 ' + Date.now();
  page.describe(event(description));
  await page.submit();
  assert.equal(page.data.state, 'unknown');
  assert.equal(Boolean(page.data.canResend), false);
  assert.deepEqual(calls[0].data, { result_id: queryState.read().response.result_id,
    itinerary_id: itinerary.itinerary_id, step_index: step });
  const original = calls[1];
  await page.check();
  assert.equal(page.data.canResend, true, page.data.message);
  assert.match(page.data.message, /重发本次反馈/);
  page.describe(event('本次等待状态不允许改写正文'));
  page.selectType(event(2));
  const second = page.resend();
  await page.resend();
  await page.check();
  assert.equal(page.data.busy, true);
  assert.equal(calls.length, 4);
  finish();
  await second;
  assert.equal(page.data.state, 'unknown');
  assert.equal(Boolean(page.data.canResend), false);
  await page.check();
  assert.equal(page.data.canResend, true);
  await page.resend();
  assert.equal(page.data.state, 'saved');
  assert.equal(Boolean(page.data.canResend), false);
  const bodyCalls = calls.filter(call => call.path === original.path);
  assert.equal(bodyCalls.length, 3);
  for (const call of bodyCalls) {
    assert.deepEqual(call.data, original.data);
    assert.equal(call.header.Authorization, original.header.Authorization);
  }
  assert.equal(calls.filter(call => call.path === '/api/v1/feedback-submissions').length, 1);
  const response = await fetch(new URL('/api/v1/admin/feedback', admin));
  assert.equal(response.status, 200);
  const { feedback } = await response.json();
  const [record] = feedback.filter(item => item.description === description);
  assert.equal(feedback.filter(item => item.description === description).length, 1);
  assert.ok(page.data.message.endsWith(record.feedback_id));
  assert.equal(record.plan_id, itinerary.plan_id);
  assert.equal(record.viewed_version_id, itinerary.version_id);
  assert.equal(record.snapshot.trip_id, itinerary.steps[step].trip_id);
});

test('RF-PR31-01 已保存丢回执时只核查并显示原编号，核查失败和凭据拒绝不开放重发', httpTest, async t => {
  let saved;
  let checks = 0;
  const { page, calls } = await mountFeedback(t, async (call, send) => {
    if (call.method === 'GET') {
      checks += 1;
      if (checks === 1) return null;
      if (checks === 2) return request(call.path, 'GET', undefined, {});
    }
    const reply = await send();
    if (call.path !== '/api/v1/feedback') return reply;
    saved = reply.data;
    return null;
  });
  page.describe(event('PR31 实际保存后丢回执'));
  await page.submit();
  await page.check();
  assert.equal(page.data.state, 'unknown');
  assert.equal(Boolean(page.data.canResend), false);
  await page.check();
  assert.equal(page.data.state, 'unknown');
  assert.match(page.data.message, /核查权限/);
  assert.equal(Boolean(page.data.canResend), false);
  await page.check();
  assert.equal(page.data.state, 'saved');
  assert.equal(Boolean(page.data.canResend), false);
  assert.ok(page.data.message.endsWith(saved.feedback_id));
  await page.resend();
  assert.equal(calls.length, 5);
});

test('RF-PR31-01 明确失败允许关联原键的新尝试', httpTest, async t => {
  const { page, calls } = await mountFeedback(t);
  page.describe(event('测'.repeat(501)));
  await page.submit();
  assert.equal(page.data.state, 'failed');
  assert.equal(Boolean(page.data.canResend), false);
  const first = calls.at(-1);
  page.describe(event('PR31 明确失败后修正正文'));
  await page.submit();
  assert.equal(page.data.state, 'saved');
  assert.deepEqual(calls[2].data, { previous_submission_key: first.data.submission_key });
  assert.equal(calls[2].header.Authorization, first.header.Authorization);
  assert.notEqual(calls[3].data.submission_key, first.data.submission_key);
});
