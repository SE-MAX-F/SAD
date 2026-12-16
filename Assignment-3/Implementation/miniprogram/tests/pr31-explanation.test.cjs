const assert = require('node:assert/strict');
const test = require('node:test');
const { queryState } = require('../state/query');
const { initialForm, normalForm } = require('../domain/conditions');
const fixture = require('../fixtures/normal');

function mountResults(t, source = '', expiresAt = Date.now() + 900_000) {
  queryState.edit(normalForm());
  const { request } = queryState.start(source);
  const calls = [];
  let page;
  global.wx = { request: options => calls.push(options), navigateTo() {} };
  global.Page = definition => {
    page = { ...definition, data: structuredClone(definition.data), setData(patch) { Object.assign(this.data, patch); } };
  };
  const moduleId = require.resolve('../pages/results/index');
  delete require.cache[moduleId];
  require(moduleId);
  t.after(() => { delete global.wx; delete global.Page; queryState.edit(initialForm); });
  page.onLoad();
  const result = structuredClone(fixture.response);
  result.query_id = request.query_id;
  result.request_revision = request.request_revision;
  result.result_access = { token: 'synthetic-pr31-result', expires_at: new Date(expiresAt).toISOString() };
  for (const item of result.candidate_outcomes) {
    if (item.itinerary) item.itinerary.query_id = request.query_id;
  }
  const first = result.candidate_outcomes.find(item => item.itinerary);
  const second = structuredClone(first);
  second.plan_id = second.itinerary.plan_id = 'P-PR31-ALTERNATIVE';
  second.itinerary.itinerary_id = 'I-PR31-ALTERNATIVE';
  result.candidate_outcomes.push(second);
  result.ranking.ranked.push(second.itinerary.itinerary_id);
  calls[0].success({ statusCode: 200, data: result });
  return { page, calls, result, alternative: second.itinerary.itinerary_id };
}

function answer(call, result, text = '当前方案解释') {
  call.success({ statusCode: 200, data: { ...call.data,
    explanation: { result_id: result.result_id, state: 'ready', text } } });
}

const settle = () => new Promise(resolve => setImmediate(resolve));
const queryCount = calls => calls.filter(call => call.url.endsWith('/queries')).length;

test('RF-PR31-02 有效结果请求和重试解释，失败可再试且结果保持', async t => {
  const { page, calls, result } = mountResults(t);
  await settle();
  assert.equal(page.data.explanationAction, 'request');
  const original = queryState.read().response;
  const plans = structuredClone(page.data.view.plans);
  const first = page.loadExplanation();
  calls[1].success({ statusCode: 502, data: { explanation: { state: 'failed', result_id: result.result_id, text: null } } });
  await first;
  assert.match(page.data.explanation, /AI 解释暂不可用/);
  assert.equal(page.data.explanationAction, 'retry');

  const retry = page.loadExplanation();
  await page.loadExplanation();
  assert.equal(page.data.explanationLoading, true);
  assert.equal(calls.length, 3);
  assert.equal(queryCount(calls), 1);
  const { explanation_operation_id: oldOperation, ...binding } = calls[1].data;
  const { explanation_operation_id: newOperation, ...retryBinding } = calls[2].data;
  assert.notEqual(newOperation, oldOperation);
  assert.deepEqual(retryBinding, binding);
  assert.equal(binding.query_id, result.query_id);
  assert.equal(binding.request_revision, result.request_revision);
  assert.equal(Object.hasOwn(binding, 'itinerary_id'), false);
  assert.ok(calls[2].url.endsWith('/results/' + result.result_id + '/explanations'));
  assert.equal(calls[2].header.Authorization, 'Bearer ' + result.result_access.token);
  calls[2].fail({ errMsg: 'request:fail timeout' });
  await retry;
  assert.equal(page.data.explanationAction, 'retry');

  const final = page.loadExplanation();
  answer(calls[3], result);
  await final;
  assert.match(page.data.explanation, /当前方案解释/);
  assert.equal(page.data.explanationAction, '');
  assert.strictEqual(queryState.read().response, original);
  assert.deepEqual(page.data.view.plans, plans);
  assert.equal(queryCount(calls), 1);
  result.result_access.expires_at = new Date(Date.now() - 1).toISOString();
  page.onShow();
  assert.equal(page.data.explanationAction, 'requery');
  assert.match(page.data.explanation, /当前方案解释[\s\S]*已过期/);
});

test('RF-PR31-02 本地凭据过期跳过解释，重新查询复用原条件', async t => {
  const { page, calls } = mountResults(t, '自然语言 · 正式解析', Date.now() - 1);
  await settle();
  assert.equal(page.data.explanationAction, 'requery');
  assert.match(page.data.explanation, /已过期/);
  assert.equal(calls.length, 1);
  await page.loadExplanation();
  assert.equal(calls.length, 1);
  const before = queryState.readForm();
  page.retry();
  assert.equal(queryCount(calls), 2);
  assert.notEqual(calls[0].data.query_id, calls[1].data.query_id);
  assert.deepEqual(calls[0].data.conditions, calls[1].data.conditions);
  assert.deepEqual(calls[0].data.interaction_context, calls[1].data.interaction_context);
  assert.strictEqual(queryState.readForm(), before);
});

test('综合建议展开后查看备选再返回仍然保留，重查不继承旧建议', async t => {
  const { page, calls, result, alternative } = mountResults(t, '手动填写');
  await settle();
  answer(calls[1], result, '同价早到 6 小时 2 分钟。\n多走 50 米。');
  await settle();
  assert.equal(page.data.advice.length, 2);
  assert.equal(page.data.adviceExpanded, false);
  page.toggleAdvice();
  page.openGuide({ currentTarget: { dataset: { id: alternative } } });
  page.onShow();
  assert.match(page.data.explanation, /早到.*\n多走/);
  assert.equal(page.data.adviceExpanded, true);
  assert.equal(page.data.advice[1].parts.some(part => part.text === '50 米' && part.strong), true);
  assert.equal(calls.length, 2);
  page.retry();
  assert.equal(page.data.explanation, '');
  assert.equal(page.data.adviceExpanded, false);
});

test('RF-PR31-02 在途 HTTP 410 转为重查，换方案后仍禁止使用原凭据', async t => {
  const { page, calls, result, alternative } = mountResults(t, '自然语言 · 正式解析');
  await settle();
  calls[1].success({ statusCode: 410, data: { error_code: 'RESULT_EXPIRED' } });
  await settle();
  assert.equal(page.data.explanationAction, 'requery');
  assert.match(page.data.explanation, /已过期/);
  page.openGuide({ currentTarget: { dataset: { id: alternative } } });
  page.onShow();
  await page.loadExplanation();
  assert.equal(calls.length, 2);
  assert.equal(page.data.view.plans.length, result.ranking.ranked.length);
});

test('RF-PR31-02 查看攻略保留在途解释，切换排序后忽略旧解释成功与失败', async t => {
  const { page, calls, result, alternative } = mountResults(t, '自然语言 · 正式解析');
  await settle();
  calls[1].success({ statusCode: 504, data: { explanation: { state: 'failed' } } });
  await settle();
  const current = page.loadExplanation();
  page.openGuide({ currentTarget: { dataset: { id: alternative } } });
  page.onShow();
  assert.equal(page.data.explanationAction, 'retry');
  await page.loadExplanation();
  assert.equal(calls.length, 3);
  assert.equal(page.data.explanationLoading, true);
  page.changeSort({ currentTarget: { dataset: { key: 'total_fare_fen', resultId: result.result_id } } });
  answer(calls[2], result, '上次查询的建议');
  await current;
  assert.equal(page.data.explanation, '');
  assert.equal(page.data.explanationAction, '');
  assert.equal(page.data.explanationLoading, false);
  assert.equal(page.data.view.status, 'loading');
});

for (const [status, code, message] of [
  [403, 'INVALID_RESULT_ACCESS', /凭据无效/],
  [409, 'EXPLANATION_ATTEMPTS_EXHAUSTED', /次数已用完/],
]) {
  test('RF-PR31-02 ' + code + ' 保留方案并要求重查', async t => {
    const { page, calls } = mountResults(t, '自然语言 · 正式解析');
    await settle();
    calls[1].success({ statusCode: status, data: { error_code: code } });
    await settle();
    assert.match(page.data.explanation, message);
    assert.equal(page.data.explanationAction, 'requery');
    await page.loadExplanation();
    assert.equal(calls.length, 2);
    assert.equal(page.data.view.status, 'results');
  });
}
