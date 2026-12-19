const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');

const root = join(__dirname, '..');
const sampleRoot = join(root, '../query-design/samples/normal');
const app2Examples = join(root, '../../../Assignment-2/Interfaces/query-examples.json');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const fixture = require('../fixtures/normal');
const config = require('../config/runtime');
const { initialForm, normalForm, prepareConditions } = require('../domain/conditions');
const { resultsView, guideView } = require('../domain/presentation');
const { createQueryService } = require('../services/query');
const { createQueryState } = require('../state/query');

const base = () => {
  const store = createQueryState();
  store.edit(normalForm());
  return store;
};
const mock = () => createQueryService({ MODE: 'MOCK' }, {
  request() { assert.fail('MOCK 不应发出网络请求'); },
});
const runMock = async (store) => {
  const { request } = store.start();
  const response = await mock().query(request);
  assert.equal(store.complete(request, response), true);
  return { request, response };
};

test('S1-01 原生页面及配置完整，WXML 事件已绑定', () => {
  assert.equal(json(join(root, 'project.config.json')).compileType, 'miniprogram');
  const app = json(join(root, 'app.json'));
  const pages = app.pages.concat(app.subpackages.flatMap(pkg => pkg.pages.map(page => pkg.root + '/' + page)));
  assert.deepEqual(pages, [
    'pages/query/index', 'pages/results/index', 'pages/guide/index',
    'pages/journey-guide/index', 'pages/shuttle-timetable/index',
    'access-preview/results', 'access-preview/guide', 'pages/boarding-walk/index', 'pages/feedback/index',
  ]);
  try {
    for (const path of pages) {
      json(join(root, path + '.json'));
      assert.ok(readFileSync(join(root, path + '.wxss'), 'utf8').trim());
      let page;
      global.Page = (definition) => { page = definition; };
      const modulePath = require.resolve(join(root, path + '.js'));
      require(modulePath);
      delete require.cache[modulePath];
      let markup = readFileSync(join(root, path + '.wxml'), 'utf8');
      if (path === 'pages/results/index') markup += readFileSync(join(root, 'pages/results/journey.wxml'), 'utf8');
      for (const [, handler] of markup.matchAll(/\bbind\w+="(\w+)"/g)) {
        assert.equal(typeof page[handler], 'function', handler);
      }
    }
  } finally {
    delete global.Page;
  }
});

test('S1-02 加载团队 normal 样例', () => {
  assert.deepEqual(fixture.request, json(join(sampleRoot, 'query-request.json')));
  assert.deepEqual(fixture.response, json(join(sampleRoot, 'expected-response.json')));
});

test('S1-03 检查缺失地点、重复地点、缺失钟点和不合法日期', () => {
  assert.match(prepareConditions(initialForm).error, /请选择出发地/);
  assert.match(prepareConditions({ ...normalForm(), destinationIndex: 0 }).error, /不同/);
  assert.match(prepareConditions({ ...normalForm(), time: '' }).error, /有效/);
  assert.match(prepareConditions({ ...normalForm(), date: '2026-02-30' }).error, /有效/);
});

test('S1-04 指定时间与原样例一致，现在出发交服务端取时', () => {
  const scheduled = prepareConditions(normalForm());
  assert.deepEqual(scheduled.conditions, fixture.request.conditions);
  assert.deepEqual(scheduled.interaction_context.condition_origins, {
    origin: 'user', destination: 'user', departure_at: 'user', identity_category: 'user',
    luggage: 'user', preferences: 'user',
  });
  const now = prepareConditions({ ...initialForm, originIndex: 0, destinationIndex: 1 });
  assert.equal(now.interaction_context.departure_intent, 'now');
  assert.equal(now.interaction_context.condition_origins.departure_at, 'default');
  assert.equal('departure_at' in now.conditions, false);
  assert.equal(now.conditions.identity_category, null);
  assert.equal(now.conditions.timezone, 'Asia/Shanghai');
});

test('S1-05 MOCK 和 API 隔离，HTTP 与网络错误独立呈现', async () => {
  const { request } = base().start();
  assert.equal(config.MODE, 'API');
  const settings = { ...config, API_BASE_URL: 'http://127.0.0.1:8123/' };
  const errors = [
    [({ success }) => success({ statusCode: 400, data: { message: '格式错误' } }),
      error => error.message === '格式错误' && error.status === 400 && error.body.message === '格式错误'],
    [({ success }) => success({ statusCode: 200, data: 'html' }), /格式/],
    [({ fail }) => fail({ errMsg: 'request:fail timeout' }), /超时/],
    [({ fail }) => fail({ errMsg: 'request:fail refused' }), /无法连接/],
  ];
  for (const [respond, expected] of errors) {
    const service = createQueryService(settings, {
      request(options) {
        assert.equal(options.url, 'http://127.0.0.1:8123/api/v1/queries');
        assert.equal(options.method, 'POST');
        assert.equal(options.data, request);
        assert.equal(options.timeout, config.REQUEST_TIMEOUT_MS);
        respond(options);
      },
    });
    await assert.rejects(service.query(request), expected);
  }

  const changed = { ...request, conditions: { ...request.conditions, identity_category: null } };
  await assert.rejects(mock().query(changed), /固定 normal/);
  await assert.rejects(mock().health(), /切换至 API/);
});

test('S1-06 normal 展示 19:25、95 分钟、换乘一次及费用步行', async () => {
  const store = base();
  await runMock(store);
  const view = resultsView(store.read());
  assert.equal(view.status, 'results');
  assert.equal(view.plans.length, 1);
  assert.deepEqual(
    ['arrival', 'duration', 'transfers', 'fare', 'walk'].map((key) => view.plans[0][key]),
    ['19:25', '95 分钟', '1 次', '10 元', '1.65 千米'],
  );
});

test('S1-07 费用未知独立显示，保留已知小计及未排序分组', async () => {
  const store = base();
  const { request } = store.start();
  const response = await mock().query(request);
  const itinerary = response.candidate_outcomes[0].itinerary;
  Object.assign(itinerary, { fare_complete: false, total_fare_fen: null, known_fare_subtotal_fen: 600 });
  response.ranking = { preferences_used: ['total_fare_fen'], ranked: [], unranked: [itinerary.itinerary_id] };
  store.complete(request, response);
  const [plan] = resultsView(store.read()).plans;
  assert.equal(plan.fare, '总费用未知');
  assert.equal(plan.fareSubtotal, '已知小计 6 元');
  assert.equal(plan.unranked, true);
});

test('S1-08 无匹配、资料不足、业务失败及网络错误各有状态', async () => {
  for (const [state, retry] of [['no_match', false], ['data_insufficient', true], ['service_failed', true]]) {
    const store = base();
    const { request } = store.start();
    const sample = await mock().query(request);
    store.complete(request, {
      ...sample,
      overall_state: state,
      candidate_outcomes: [],
      recovery: { stage: 'data' },
    });
    const view = resultsView(store.read());
    assert.equal(view.status, state);
    assert.equal(view.canRetry, retry);
    assert.equal(view.stage, state === 'service_failed' ? '资料读取' : '');
    assert.deepEqual(view.plans, []);
  }
  const store = base();
  await runMock(store);
  const { request } = store.start();
  store.fail(request, '连接失败');
  assert.equal(resultsView(store.read()).status, 'failed');
  assert.deepEqual(resultsView(store.read()).plans, []);
  assert.equal(guideView(store.read()), null);
});

test('S1-09 重复点击、旧成功、旧失败和异常查询关联受保护', async () => {
  const store = base();
  const first = store.start().request;
  const oldResponse = await mock().query(first);
  assert.equal(store.start().duplicate, true);
  store.edit({ luggage: '携带背包' });
  const second = store.start().request;
  assert.notEqual(second.query_id, first.query_id);
  assert.ok(second.request_revision > first.request_revision);
  assert.equal(oldResponse.query_id, first.query_id);
  assert.equal(store.complete(first, oldResponse), false);
  assert.equal(store.fail(first, '旧错误'), false);
  assert.equal(store.read().status, 'loading');
  assert.equal(store.complete(second, oldResponse), true);
  assert.equal(store.read().status, 'failed');
  const third = store.start().request;
  store.cancel(third);
  store.cancel(undefined); // 热重载后卸载旧结果页，当前查询已经清空。
  assert.equal(store.read(), null);
  assert.equal(store.fail(third, '已离开'), false);
});

test('S1-10 选择当前方案，攻略保留同次结果、版本、时间和来源', async () => {
  const store = base();
  const { response } = await runMock(store);
  assert.equal(store.select('I-OTHER'), false);
  assert.equal(store.select('I-DEMO-A1'), true);
  const guide = guideView(store.read());
  assert.equal(guide.queryId, response.query_id);
  assert.equal(guide.resultId, response.result_id);
  assert.equal(guide.version, 'V-DEMO-A1');
  assert.equal(guide.steps.length, 7);
  assert.deepEqual(guide.steps.filter((step) => step.ride).map((step) =>
    [step.tripId, step.fromId, step.toId]), [['A1810', 'S1', 'S2'], ['B1855', 'S3', 'S4']]);
  assert.equal(guide.steps[2].from, '站名未提供');
  assert.equal(guide.steps[2].serviceDate, '2026-11-02');
  assert.equal(guide.sources[0].evidence_id, 'E-DEMO-01');
  assert.match(guide.reservationNote, /预约渠道缺项/);
  store.edit({ luggage: '携带背包' });
  assert.equal(guideView(store.read()), null);
});

test('S1-11 normal 样例对应作业 2 交换样例，合成来源可追踪', () => {
  const examples = json(app2Examples);
  const normal = examples.cases.find((item) => item.case_id === 'normal');
  assert.deepEqual(fixture.request, normal.request);
  assert.deepEqual(fixture.response, normal.response);
  const planData = json(join(sampleRoot, 'plan-data.json'));
  assert.equal(planData.sample_id, 'normal');
  assert.match(planData.notice, /合成测试数据/);
  assert.equal(fixture.response.sources[0].kind, 'synthetic');
});

test('S1-12 检查源码范围内的密钥、登录数据和项目 AppID', () => {
  const sensitivePattern = /sk-[a-z0-9_-]{20,}|(?:Authorization|Cookie|password|api[_-]?key)\s*:\s*['"][^'"]+/i;
  for (const file of readdirSync(root, { recursive: true })) {
    if (file === 'project.private.config.json' || /^(tests|tools)[/\\]/.test(file) ||
        !/\.(?:js|json|wxml)$/.test(file)) continue;
    assert.doesNotMatch(readFileSync(join(root, file), 'utf8'), sensitivePattern, file);
  }
  const { appid } = json(join(root, 'project.config.json'));
  assert.ok(appid === 'touristappid' || /^wx[\da-f]{16}$/i.test(appid), 'AppID 格式无效');
});
