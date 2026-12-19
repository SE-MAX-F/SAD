const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
const test = require('node:test');

const { MODE, API_BASE_URL, REQUEST_TIMEOUT_MS } = require('../config/runtime');
const { request, response: expected } = require('../fixtures/normal');
const { normalForm, initialForm } = require('../domain/conditions');
const { createQueryState } = require('../state/query');
const baseUrl = process.env.JIGO_API_TEST_URL;

test('真实 Express HTTP 与小程序页面模块联调', { skip: !baseUrl }, async () => {
  assert.equal(MODE, 'API');
  const evidence = { baseUrl, requests: {} };
  const send = async (name, path, options) => {
    const response = await fetch(new URL(path, baseUrl), { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...options });
    const data = await response.json();
    evidence.requests[name] = { status: response.status, body: data };
    return data;
  };
  const post = (name, input) => send(name, '/api/v1/queries', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: typeof input === 'string' ? input : JSON.stringify(input),
  });

  assert.deepEqual(await send('health', '/health'), { status: 'ok' });
  assert.equal(evidence.requests.health.status, 200);
  const normal = await post('normal', request);
  assert.equal(evidence.requests.normal.status, 200);
  assert.equal(normal.query_id, request.query_id);
  assert.equal(normal.request_revision, request.request_revision);
  assert.match(normal.result_id, /^R-/);
  assert.deepEqual(normal.conditions, expected.conditions);
  assert.deepEqual(normal.version_refs, expected.version_refs);
  assert.deepEqual(normal.ranking, expected.ranking);
  assert.deepEqual(normal.sources, expected.sources);
  const itinerary = normal.candidate_outcomes[0].itinerary;
  assert.deepEqual(itinerary, { ...expected.candidate_outcomes[0].itinerary,
    travel_s: 89 * 60, leave_at: '2026-11-02T17:56:00+08:00' });
  assert.equal(normal.overall_state, 'results');

  assert.equal((await post('invalidEnvelope', {})).error_code, 'INVALID_REQUEST');
  assert.equal(evidence.requests.invalidEnvelope.status, 400);
  assert.equal((await post('invalidJson', '{')).error_code, 'INVALID_REQUEST_BODY');
  assert.equal(evidence.requests.invalidJson.status, 400);
  const missing = { ...request, conditions: { ...request.conditions, departure_at: null } };
  assert.equal((await post('needsInput', missing)).overall_state, 'needs_input');
  assert.equal(evidence.requests.needsInput.status, 200);
  const noMatch = { ...request, conditions: { ...request.conditions, departure_at: '2026-11-02T22:00:00+08:00' } };
  assert.equal((await post('noMatch', noMatch)).overall_state, 'no_match');
  assert.equal(evidence.requests.noMatch.status, 200);

  const nowStore = createQueryState();
  nowStore.edit({ ...initialForm, originIndex: 0, destinationIndex: 1, identityIndex: 1 });
  const beforeNow = Date.now();
  const nowResult = await post('now', nowStore.start().request);
  const actualMs = Date.parse(nowResult.conditions.departure_at);
  assert.match(nowResult.conditions.departure_at, /\+08:00$/);
  assert.ok(actualMs >= beforeNow - 1000 && actualMs <= Date.now());

  const state = require('../state/query').queryState;
  state.edit(initialForm);
  const stack = [];
  let pageDefinition;
  let pageQuery;
  const mount = (url) => {
    const path = '..' + url;
    delete require.cache[require.resolve(path)];
    require(path);
    const page = {
      ...pageDefinition,
      data: structuredClone(pageDefinition.data),
      setData(newData) { Object.assign(this.data, newData); },
    };
    stack.push(page);
    page.onLoad?.();
    page.onShow?.();
    return page;
  };
  global.Page = (definition) => { pageDefinition = definition; };
  global.wx = {
    request(options) {
      const url = new URL(options.url);
      const path = url.pathname + url.search;
      const name = url.pathname === '/health' ? 'pageHealth'
        : url.pathname === '/api/v1/queries' ? 'pageQuery' : null;
      const requestOptions = { method: options.method, headers: options.header };
      if (options.data) requestOptions.body = JSON.stringify(options.data);
      if (!name) {
        fetch(new URL(path, baseUrl), requestOptions).then(async (res) => {
          options.success({ statusCode: res.status, data: await res.json() });
        }).catch((error) => options.fail({ errMsg: error.message }));
        return;
      }
      const pending = send(name, path, requestOptions)
        .then((body) => options.success({ statusCode: evidence.requests[name].status, data: body }));
      if (name === 'pageQuery') pageQuery = pending;
    },
    navigateTo({ url }) { mount(url); },
    navigateBack() {
      stack.pop().onUnload?.();
      stack.at(-1).onShow?.();
    },
  };

  try {
    const home = mount('/pages/query/index');
    home.submit();
    assert.match(home.data.error, /请选择/);
    assert.equal(stack.length, 1);
    await home.checkHealth();
    assert.equal(home.data.healthMessage, '/health 响应正常');
    home.loadNormal();
    home.submit();
    home.submit();
    const results = stack.at(-1);
    assert.equal(stack.length, 2);
    assert.equal(results.data.view.status, 'loading');
    await pageQuery;
    const response = evidence.requests.pageQuery.body;
    assert.equal(results.data.view.status, 'results');
    assert.equal(evidence.requests.pageQuery.status, 200);
    assert.notEqual(response.result_id, normal.result_id);
    assert.equal(results.data.view.plans[0].arrival, '19:25');
    // 17:50 到 19:25 为 95 分钟，按步行 12 分钟、上车余量 2 分钟，18:10 发车可 17:56 出门。
    const trip = response.candidate_outcomes.find(c => c.itinerary?.itinerary_id === 'I-DEMO-A1').itinerary;
    assert.equal(trip.duration_s, 95 * 60);
    assert.equal(trip.travel_s, 89 * 60);
    assert.equal(trip.leave_at.slice(11, 16), '17:56');
    assert.equal(results.data.view.plans[0].duration, '1 小时 29 分钟');
    assert.equal(results.data.view.plans[0].transfers, '1 次');
    const originalQuery = pageQuery;
    results.openGuide({ currentTarget: { dataset: { id: 'I-DEMO-A1' } } });
    const guide = stack.at(-1);
    assert.equal(stack.length, 3);
    assert.equal(guide.data.guide.resultId, response.result_id);
    assert.equal(guide.data.guide.version, 'V-DEMO-A1');
    assert.equal(guide.data.guide.duration, results.data.view.plans[0].duration);
    assert.equal(guide.data.guide.steps.length, 7);
    guide.back();
    assert.equal(stack.at(-1), results);
    assert.equal(results.data.view.plans[0].selected, true);
    assert.equal(pageQuery, originalQuery);
    results.edit();
    assert.equal(stack.at(-1), home);
    assert.deepEqual(home.data.form, normalForm());
  } finally {
    delete global.Page;
    delete global.wx;
  }

  if (process.env.JIGO_HTTP_EVIDENCE) {
    writeFileSync(process.env.JIGO_HTTP_EVIDENCE,
      JSON.stringify(evidence, (key, value) => key === 'result_access' ? undefined : value, 2) + '\n');
  }
});
