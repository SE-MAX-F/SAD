const test = require('node:test');
const assert = require('node:assert/strict');
const { resultsView } = require('../domain/presentation');
const { comparisonView, sortRequest } = require('../domain/comparison');
const { normalForm, initialForm } = require('../domain/conditions');
const { queryState } = require('../state/query');
const fixture = require('../fixtures/normal');

function contextWithAlternatives() {
  const response = structuredClone(fixture.response);
  const initial = response.candidate_outcomes.find(item => item.itinerary);
  const other = structuredClone(initial);
  other.plan_id = other.itinerary.plan_id = 'test-plan-B';
  other.itinerary.itinerary_id = 'test-itinerary-B';
  other.itinerary.arrive_at = '2026-11-02T19:46:00+08:00';
  other.itinerary.duration_s += 21 * 60;
  other.itinerary.steps.find(step => step.type === 'ride').start_at = '2026-11-02T18:31:00+08:00';
  response.candidate_outcomes.push(other);
  response.ranking.ranked.push(other.itinerary.itinerary_id);
  const display = (item, line) => ({
    version_id: item.version_id,
    place_names: { S1: '测试车站' },
    line_names: { L1: line, L2: '上海地铁2号线' },
  });
  response.plan_display = {
    [initial.plan_id]: display(initial, '测试公交'),
    [other.plan_id]: display(other, '测试短驳车'),
  };
  return { request: structuredClone(fixture.request), response, status: 'complete' };
}

const present = context => comparisonView(context, resultsView(context));
const secondCandidate = context => context.response.candidate_outcomes.at(-1);

test('比较页按服务端顺序展示，推荐理由明确说明和哪趟车相比', () => {
  const context = contextWithAlternatives();
  const view = present(context);
  assert.equal(view.commonStop, '测试车站');
  assert.deepEqual(view.plans.map(item => item.id), context.response.ranking.ranked);
  assert.deepEqual(view.plans[0].durationParts, [{ value: 1, unit: '小时' }, { value: 35, unit: '分钟' }]);
  assert.equal(view.plans[0].departure, '18:10');
  assert.equal(view.plans[0].fareDetails, '公交 6 元 · 地铁 4 元');
  assert.equal(view.advantageText, '比 18:31 班次早到 21 分钟');
  secondCandidate(context).itinerary.arrive_at = '2026-11-02T19:47:00+08:00';
  assert.match(present(context).advantageText, /少用 21 分钟/);
  secondCandidate(context).itinerary.duration_s -= 21 * 60;
  assert.equal(present(context).advantageText, '');
  assert.equal(present(context).tied, true);
});

test('版本失配不显示旧线路，站名相同但位置不同不合并上车点', () => {
  const context = contextWithAlternatives();
  const other = secondCandidate(context);
  const metadata = context.response.plan_display[other.plan_id];
  other.itinerary.steps.find(step => step.type === 'ride').from = 'other-stop';
  metadata.place_names['other-stop'] = '测试车站';
  assert.equal(present(context).commonStop, '');
  metadata.version_id = 'prior-version';
  const view = present(context);
  assert.deepEqual(view.plans[1].lines, []);
  assert.equal(view.plans[1].fareDetails, '');
  assert.equal(view.plans[1].boardingName, '');
  assert.doesNotMatch(view.advantageText, /测试短驳车/);
});

test('缺票价保留已知小计，未排序方案不用于推荐对比', () => {
  const context = contextWithAlternatives();
  const ranking = context.response.ranking;
  ranking.preferences_used = ['total_fare_fen'];
  const other = secondCandidate(context).itinerary;
  other.total_fare_fen = 1300;
  assert.match(present(context).advantageText, /少花 3 元/);
  ranking.unranked.push(ranking.ranked.pop());
  Object.assign(other, { fare_complete: false, total_fare_fen: null, known_fare_subtotal_fen: 400 });
  Object.assign(other.fare_components[0], { state: 'unknown', amount_fen: null });
  const view = present(context);
  assert.equal(view.plans[1].unranked, true);
  assert.equal(view.plans[1].fare, '总费用未知');
  assert.equal(view.plans[1].fareSubtotal, '已知小计 4 元');
  assert.match(view.plans[1].fareDetails, /短驳车票价未知/);
  assert.equal(view.advantageText, '');
});

test('切换排序保留课表时限、多项偏好顺序与来源，拒绝过期结果、重复排序和未知字段', () => {
  const context = contextWithAlternatives();
  const id = context.response.result_id;
  context.request.conditions.latest_arrival_at = '2026-11-02T21:00:00+08:00';
  context.request.conditions.preferences = ['duration_s', 'total_fare_fen', 'walk_distance_m'];
  context.request.interaction_context = {
    departure_intent: 'scheduled', condition_origins: { latest_arrival_at: 'course' },
    place_precision: { origin: 'campus' },
  };
  const previous = structuredClone(context);
  const payload = sortRequest(context, 'walk_distance_m', id);
  assert.deepEqual(payload.conditions.preferences, ['walk_distance_m', 'duration_s', 'total_fare_fen']);
  assert.equal(payload.conditions.latest_arrival_at, context.request.conditions.latest_arrival_at);
  assert.equal(payload.interaction_context.condition_origins.latest_arrival_at, 'course');
  assert.equal(payload.interaction_context.condition_origins.preferences, 'user');
  assert.equal(payload.interaction_context.place_precision.origin, 'campus');
  assert.equal(sortRequest(context, 'duration_s', id), null);
  assert.equal(sortRequest(context, 'transfer_count', 'old-id'), null);
  assert.equal(sortRequest(context, 'other', id), null);
  assert.deepEqual(context, previous);
});

test('切换排序只请求一次，等待服务端返回后按新结果打开攻略', async t => {
  let page;
  const requests = [];
  const mount = require.resolve('../pages/results/index');
  t.after(() => {
    delete global.Page;
    delete global.wx;
    delete require.cache[mount];
    queryState.edit(initialForm);
  });
  global.wx = { request: options => requests.push(options), navigateTo() {} };
  global.Page = definition => {
    page = { ...definition, setData(patch) { Object.assign(this.data, patch); } };
  };
  delete require.cache[mount];
  require(mount);
  queryState.edit(normalForm());
  const { request } = queryState.start();
  function respondTo(data, reverse) {
    const { response } = contextWithAlternatives();
    response.query_id = data.query_id;
    response.request_revision = data.request_revision;
    response.result_id = 'result-' + data.request_revision;
    response.conditions = data.conditions;
    response.ranking.preferences_used = data.conditions.preferences;
    if (reverse) response.ranking.ranked.reverse();
    for (const item of response.candidate_outcomes) {
      if (item.itinerary) item.itinerary.query_id = data.query_id;
    }
    return response;
  }
  queryState.complete(request, respondTo(request, false));
  page.onLoad();
  const event = { currentTarget: { dataset: { resultId: page.data.view.resultId, key: 'transfer_count' } } };
  const pending = page.changeSort(event);
  page.changeSort(event);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].data.conditions.preferences, ['transfer_count']);
  assert.equal(page.data.view.status, 'loading');
  const newResponse = respondTo(requests[0].data, true);
  requests[0].success({ statusCode: 200, data: newResponse });
  await pending;
  assert.equal(page.data.view.activeSort, 'transfer_count');
  assert.deepEqual(page.data.view.plans.map(item => item.id), newResponse.ranking.ranked);
  page.openGuide({ currentTarget: { dataset: { id: page.data.view.plans[0].id } } });
  assert.equal(queryState.read().selection.resultId, newResponse.result_id);
  assert.equal(queryState.read().selection.candidate.itinerary.itinerary_id, newResponse.ranking.ranked[0]);
});

test('嘉定至虹桥的比较页使用实际接口返回的发车、联程票价和地点', {
  skip: !process.env.JIGO_DEMO_API_TEST_URL,
}, async () => {
  queryState.edit({ ...initialForm, originIndex: 2, destinationIndex: 4, identityIndex: 1,
    departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-14', time: '09:40' });
  const { request } = queryState.start();
  const result = await fetch(new URL('/api/v1/queries', process.env.JIGO_DEMO_API_TEST_URL), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
  });
  assert.equal(result.status, 200);
  const response = await result.json();
  const view = present({ request, response, status: 'complete' });
  assert.equal(view.commonStop, '友园7号楼旁（嘉三路）');
  assert.deepEqual(view.plans.map(item => item.arrival), ['11:27', '11:48']);
  assert.equal(view.plans[0].departure, '09:50');
  assert.deepEqual(view.plans[0].lines.map(line => line.name), ['嘉定DZ1线', '14号线', '2号线']);
  assert.equal(view.plans[0].fareDetails, '公交 2 元 · 地铁 8 元');
  assert.equal(view.plans[1].fareDetails, '短驳车免费 · 地铁 10 元');
  assert.match(view.advantageText, /早到 21 分钟/);
  const { comparisonFacts } = await import('../../server/comparison-facts.js');
  const { explainResult } = await import('../../server/result-handlers.js');
  const first = view.plans[0].id;
  const options = comparisonFacts(response, first);
  assert.match(options[0], /09:50.*原站.*10:10.*短驳车.*11:48/);
  assert.match(options[1], /票价相同.*早到 21 分钟/);
  for (const [key, expected] of [
    ['total_fare_fen', /全程票价相同，均为 10 元.*早到 21 分钟/],
    ['transfer_count', /换乘次数相同/],
    ['walk_distance_m', /步行距离相同|[少多]走 \d+ 米/],
  ]) {
    const sorted = { ...response, ranking: { ...response.ranking, preferences_used: [key] } };
    const facts = comparisonFacts(sorted, first);
    assert.equal(facts.length, 1);
    assert.match(facts[0], expected);
  }
  // 只允许选择当前行程的有效引用，不采用模型自行补充的正文。
  function choose(ref) {
    return async (task, data) => ({ output: { result_id: data.result_id, statements: [{
      subject_ref: first, kind: 'comparison', style: 'brief', fact_refs: [ref], text: '虚构内容',
    }] } });
  }
  const valid = await explainResult(response, first, choose('F-1'));
  assert.equal(valid.status, 200);
  assert.equal(valid.explanation.text, options[0]);
  const forged = await explainResult(response, first, choose('F-999'));
  assert.equal(forged.status, 502);
  assert.equal(forged.explanation.text, null);
  const next = response.candidate_outcomes.find(c => c.itinerary?.itinerary_id === view.plans[1].id);
  next.itinerary.steps.find(step => step.type === 'ride').from = 'different-stop';
  assert.doesNotMatch(comparisonFacts(response, first).join(''), /原站/);
  response.plan_display[next.plan_id].version_id = 'stale';
  assert.deepEqual(comparisonFacts(response, first), []);
});
