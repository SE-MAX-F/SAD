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

test('骑行按自有车计入比价，共享单车另计，不把未知地铁票价当作免费', async () => {
  const { saveResult } = await import('../../server/result-access.js');
  const { sampleContext } = require('../access-preview/sample');
  const context = sampleContext('09:40', 'duration_s');
  context.response = saveResult(context.response);
  const ranked = present(context).plans.find(p => p.id === 'cycle');
  assert.equal(ranked.fare, '票价 10 元');
  assert.equal(ranked.fareDetails, '自有车 0 元，共享单车另计');
  assert.equal(Boolean(ranked.unranked), false);
  const cards = present({ ...context, sortKey: 'total_fare_fen' }).plans;
  assert.deepEqual(cards.filter(p => p.unranked).map(p => p.id), []);
  assert.ok(context.response.sort_views.total_fare_fen.ranking.ranked.includes('cycle'));
  const bike = context.response.candidate_outcomes.find(c => c.itinerary?.itinerary_id === 'cycle');
  Object.assign(bike.itinerary, { fare_complete: false, total_fare_fen: null, known_fare_subtotal_fen: 0 });
  context.response = saveResult(context.response);
  const missing = present({ ...context, sortKey: 'total_fare_fen' }).plans.at(-1);
  assert.equal(missing.unranked, true);
  assert.match(missing.missingReason, /票价待核对/);
  assert.equal(cards.find(p => p.id === 'walk').fare, '10 元');
});

test('比较页按服务端顺序展示，推荐理由明确说明和哪趟车相比', () => {
  const context = contextWithAlternatives();
  const view = present(context);
  assert.equal(view.commonStop, '测试车站');
  assert.deepEqual(view.plans.map(item => item.id), context.response.ranking.ranked);
  assert.deepEqual(view.plans[0].durationParts, [{ value: 1, unit: '小时' }, { value: 35, unit: '分钟' }]);
  assert.equal(view.plans[0].departure, '18:10');
  assert.equal(view.plans[0].departureText, '18:10 预计上车');
  assert.equal(view.plans[0].fareDetails, '公交 6 元 · 地铁 4 元');
  assert.equal(view.advantageText, '比 18:31 班次早到 21 分钟');
  secondCandidate(context).itinerary.arrive_at = '2026-11-02T19:47:00+08:00';
  assert.match(present(context).advantageText, /少用 21 分钟/);
  secondCandidate(context).itinerary.duration_s -= 21 * 60;
  assert.equal(present(context).advantageText, '');
  assert.equal(present(context).tied, true);
});

test('高德步行含秒时，固定班次的展示时长从建议出门的整分钟算起', () => {
  const context = contextWithAlternatives();
  const candidate = context.response.candidate_outcomes[0];
  context.response.plan_display[candidate.plan_id].leg_details = { L1: { fixed_departure: true } };
  const [walk, wait] = candidate.itinerary.steps;
  walk.duration_s = 348;
  wait.duration_s = 852;
  walk.end_at = wait.start_at = '2026-11-02T17:55:48+08:00';
  const [card] = present(context).plans;
  assert.equal(card.leaveAtTime, '18:02');
  assert.equal(card.arrival, '19:25');
  assert.deepEqual(card.durationParts, [{ value: 1, unit: '小时' }, { value: 23, unit: '分钟' }]);
  assert.equal(candidate.itinerary.duration_s, 5700);
});

test('固定班次显示发车时刻，主时长保留全程用时并附乘车时长参考', () => {
  const context = contextWithAlternatives();
  const candidate = context.response.candidate_outcomes[0];
  const details = context.response.plan_display[candidate.plan_id];
  details.leg_details = { L1: { fixed_departure: true } };
  let [card] = present(context).plans;
  assert.equal(card.rideOnly, true);
  assert.equal(card.departureText, '18:10 发车');
  assert.deepEqual(card.durationParts, [{ value: 1, unit: '小时' }, { value: 29, unit: '分钟' }]);
  assert.equal(card.leaveAtTime, '17:56');
  assert.equal(card.rideDurationText, '55 分钟');
  assert.equal(card.arrival, '19:25');

  const laterRide = candidate.itinerary.steps.find(step => step.leg_id === 'L2');
  details.leg_details = { L2: { fixed_departure: true } };
  [card] = present(context).plans;
  assert.equal(card.departureText, '2号线 ' + laterRide.start_at.slice(11, 16) + ' 发车');
  assert.equal(card.boardingName, '测试车站');
});

test('同价、同换乘或同步行按服务端的到达时间比较，保留旧响应与明确多项偏好', () => {
  const context = contextWithAlternatives();
  const { conditions, ranking } = context.response;
  conditions.latest_arrival_at = null;
  const other = secondCandidate(context).itinerary;
  other.steps.find(step => step.type === 'ride').start_at = '2026-11-02T19:11:00+08:00';
  other.arrive_at = '2026-11-02T20:26:00+08:00';
  other.duration_s += 40 * 60;
  for (const key of ['total_fare_fen', 'transfer_count', 'walk_distance_m']) {
    ranking.preferences_used = [key];
    delete ranking.tie_breaker;
    const view = present(context);
    assert.equal(view.laterCount, 1);
    assert.equal(view.plans[1].later, true);
    assert.equal(view.tied, true);
    assert.equal(view.tiedCount, 2);
    assert.equal(view.hasLaterTie, true);
    assert.equal(view.advantageText, '');
    ranking.tie_breaker = 'duration_s';
    assert.equal(present(context).tied, false);
    assert.match(present(context).advantageText, /到达更早|最早到达/);
  }
  delete ranking.tie_breaker;
  // 增加耗时作为第二偏好后，票价相同的两条路线有明确先后。
  ranking.preferences_used = ['total_fare_fen', 'duration_s'];
  assert.equal(present(context).tied, false);
  assert.match(present(context).advantageText, /早到 1 小时 1 分钟/);
  conditions.latest_arrival_at = '2026-11-02T21:00:00+08:00';
  assert.equal(present(context).laterCount, 0);
  assert.match(present(context).advantageText, /早到 1 小时 1 分钟/);
});

test('统计所有并列方案，排除未排序项，折叠的第二项也不能跳过后拿第三项作推荐对比', () => {
  const context = contextWithAlternatives();
  const { conditions, ranking, candidate_outcomes } = context.response;
  conditions.latest_arrival_at = null;
  ranking.preferences_used = ['transfer_count'];
  const second = secondCandidate(context);
  second.itinerary.duration_s = candidate_outcomes.find(row => row.itinerary).itinerary.duration_s;
  ranking.tie_breaker = 'duration_s';
  const third = structuredClone(second);
  third.plan_id = third.itinerary.plan_id = 'test-plan-C';
  third.itinerary.itinerary_id = 'test-itinerary-C';
  candidate_outcomes.push(third);
  ranking.ranked.push(third.itinerary.itinerary_id);
  second.itinerary.steps.find(step => step.type === 'ride').start_at = '2026-11-02T19:20:00+08:00';
  assert.equal(present(context).tiedCount, 3);
  assert.equal(present(context).laterCount, 1);
  third.itinerary.transfer_count += 1;
  assert.equal(present(context).tiedCount, 2);
  assert.equal(present(context).advantageText, '');
  third.itinerary.transfer_count -= 1;
  ranking.unranked.push(ranking.ranked.pop());
  assert.equal(present(context).tiedCount, 2);
  assert.equal(present(context).advantageText, '');
});

test('同耗时采用完整总价比较，票价缺项或同价保持并列', () => {
  const context = contextWithAlternatives();
  const { ranking, candidate_outcomes } = context.response;
  const a = candidate_outcomes.find(row => row.itinerary).itinerary;
  const b = secondCandidate(context).itinerary;
  b.duration_s = a.duration_s;
  ranking.tie_breaker = 'total_fare_fen';
  assert.equal(present(context).tied, true);
  b.total_fare_fen = a.total_fare_fen + 100;
  assert.match(present(context).advantageText, /同时到达，票价更低/);
  b.fare_complete = false;
  assert.equal(present(context).advantageText, '');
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

test('五种排序切换不请求网络、不清空列表，按原结果和所选行程打开攻略', async t => {
  const { saveResult } = await import('../../server/result-access.js');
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
  function respondTo(data) {
    const { response } = contextWithAlternatives();
    response.query_id = data.query_id;
    response.request_revision = data.request_revision;
    response.result_id = 'result-' + data.request_revision;
    response.conditions = data.conditions;
    response.ranking.preferences_used = ['duration_s'];
    secondCandidate({ response }).itinerary.transfer_count = 0;
    for (const item of response.candidate_outcomes) {
      if (item.itinerary) item.itinerary.query_id = data.query_id;
    }
    return saveResult(response);
  }
  const result = respondTo(request);
  queryState.complete(request, result);
  page.onLoad();
  const initial = result.ranking.ranked.slice();
  const sort = (key, resultId = result.result_id) => page.changeSort({ currentTarget: { dataset: { resultId, key } } });
  for (const key of ['travel_s', 'walk_distance_m', 'transfer_count', 'total_fare_fen', 'duration_s', 'transfer_count']) {
    sort(key);
    sort(key);
    assert.equal(page.data.view.status, 'results');
    assert.equal(page.data.view.activeSort, key);
    assert.deepEqual(page.data.view.plans.map(item => item.id), result.sort_views[key].ranking.ranked);
    assert.strictEqual(queryState.read().response, result);
    assert.deepEqual(queryState.readForm().preferences, [key]);
  }
  assert.equal(requests.length, 0);
  assert.deepEqual(result.ranking.ranked, initial);
  sort('duration_s', 'earlier-result');
  assert.equal(page.data.view.activeSort, 'transfer_count');
  assert.equal(page.data.view.plans[0].id, initial[1]);
  page.openGuide({ currentTarget: { dataset: { id: page.data.view.plans[0].id } } });
  assert.equal(queryState.read().selection.resultId, result.result_id);
  assert.equal(queryState.read().selection.candidate.itinerary.itinerary_id, initial[1]);
  page.onShow();
  assert.equal(page.data.view.activeSort, 'transfer_count');
  assert.equal(page.data.view.plans[0].selected, true);
  assert.equal(requests.length, 0);
});

test('整页建议比较三条路线，模型只能选择这次查询中的首段对比，保留预约提醒', async () => {
  const { explainResult } = await import('../../server/result-handlers.js');
  const { response } = contextWithAlternatives();
  const first = response.candidate_outcomes.find(c => c.itinerary);
  response.plan_display[first.plan_id].reservation = { status: 'required' };
  const third = structuredClone(first);
  third.plan_id = third.itinerary.plan_id = 'test-plan-C';
  third.itinerary.itinerary_id = 'test-itinerary-C';
  third.itinerary.arrive_at = '2026-11-02T20:55:00+08:00';
  third.itinerary.duration_s += 90 * 60;
  third.itinerary.walk_distance_m -= 50;
  third.itinerary.total_fare_fen += 300;
  response.plan_display[third.plan_id] = {
    version_id: third.version_id, line_names: { L1: '第三条线路' },
  };
  response.candidate_outcomes.push(third);
  response.ranking.ranked.push(third.itinerary.itinerary_id);
  response.ranking.preferences_used = ['transfer_count'];
  response.ranking.tie_breaker = 'duration_s';
  const calls = [];
  const choose = (fact_id, result_id = response.result_id) => async (task, data) => {
    calls.push({ task, data });
    return { output: { result_id, fact_id, text: '虚构票价' } };
  };
  const reply = await explainResult(response, undefined, choose('F-2'));
  assert.equal(reply.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].task, 'overview');
  assert.equal(calls[0].data.choices.length, 2);
  assert.equal(calls[0].data.tie_breaker, 'duration_s');
  const [lead, detail] = reply.explanation.text.split('\n');
  assert.match(lead, /3 条路线均换乘 1 次。测试公交比第三条线路早到 1 小时 30 分钟，省 3 元，但多走 50 米。测试公交需提前预约/);
  assert.equal(detail, '测试公交比测试短驳车早到 21 分钟。');
  assert.doesNotMatch(reply.explanation.text, /虚构票价/);
  for (const invalid of [choose('F-999'), choose('F-1', 'other-result'), choose('F-3')]) {
    const failed = await explainResult(response, undefined, invalid);
    assert.equal(failed.status, 502);
    assert.equal(failed.explanation.text, null);
    assert.deepEqual(failed.reminders, ['测试公交需提前预约。']);
  }
});

test('整页建议不使用票价小计比价，资料或版本不完整时不推断路线优势', async () => {
  const { overviewFacts } = await import('../../server/comparison-facts.js');
  const { response } = contextWithAlternatives();
  const other = response.candidate_outcomes.at(-1);
  Object.assign(other.itinerary, { fare_complete: false, total_fare_fen: null, known_fare_subtotal_fen: 100 });
  const comparison = overviewFacts(response);
  assert.match(comparison.choices[0], /早到 21 分钟/);
  assert.doesNotMatch(comparison.choices[0], /省|多花|票价/);
  assert.deepEqual(comparison.notes, ['部分路线票价未知。']);
  response.ranking.preferences_used = ['total_fare_fen'];
  response.ranking.unranked.push(response.ranking.ranked.pop());
  const partial = overviewFacts(response);
  assert.deepEqual(partial.notes, ['票价不全的方案单列在后。']);
  assert.doesNotMatch(partial.choices[0], /早到|省|多花|最低/);
  response.plan_display[other.plan_id].version_id = 'old';
  assert.match(overviewFacts(response).choices[0], /已查到 2 个方案/);
  response.plan_display[other.plan_id].version_id = other.version_id;
  response.coverage_complete = false;
  assert.match(overviewFacts(response).choices[0], /已查到 2 个方案/);
});

function walkingContext() {
  const context = contextWithAlternatives();
  const { response } = context;
  response.ranking.preferences_used = ['walk_distance_m'];
  const first = response.candidate_outcomes.find(row => row.itinerary).itinerary;
  first.walk_distance_m -= 50;
  first.arrive_at = '2026-11-02T20:46:00+08:00';
  first.duration_s += 81 * 60;
  return context;
}

test('少步行首项晚到一小时起保留次序、撤下推荐，短时间差及其他偏好不触发', async () => {
  const { saveResult } = await import('../../server/result-access.js');
  const { walkTimeWarning } = await import('../../server/comparison-facts.js');
  const context = walkingContext();
  const { response } = context;
  const first = response.candidate_outcomes.find(c => c.itinerary).itinerary;
  const before = structuredClone(response.ranking.ranked);
  const marked = saveResult(response);
  const view = present({ ...context, response: marked });
  assert.deepEqual(view.plans.map(plan => plan.id), before);
  assert.equal(view.tied, false);
  assert.equal(view.advantageText, '');
  assert.equal(view.earlierLine, '测试短驳车');
  assert.match(view.walkWarning, /少走 50 米，但晚到 1 小时/);
  assert.equal(marked.walk_time_warning.earlier_by_s, 3600);
  first.arrive_at = '2026-11-02T20:45:59+08:00';
  first.duration_s -= 1;
  assert.equal(walkTimeWarning(response), undefined);
  assert.match(present({ ...context, response: saveResult(response) }).advantageText, /少走 50 米/);
  first.arrive_at = '2026-11-03T00:02:00+08:00';
  assert.equal(walkTimeWarning(response).earlier_by_s, (4 * 60 + 16) * 60);
  for (const key of ['total_fare_fen', 'transfer_count', 'duration_s']) {
    response.ranking.preferences_used = [key];
    assert.equal(walkTimeWarning(response), undefined);
    assert.equal(present({ ...context, response: marked }).walkWarning, '');
  }
});

test('跨方案寻找最早到达的备选，保留预约和票价差异，拒绝未排序和失配的行程', async () => {
  const { saveResult } = await import('../../server/result-access.js');
  const { walkTimeWarning } = await import('../../server/comparison-facts.js');
  const { explainResult } = await import('../../server/result-handlers.js');
  const { response } = walkingContext();
  const third = structuredClone(response.candidate_outcomes.at(-1));
  third.plan_id = third.itinerary.plan_id = 'test-plan-C';
  third.itinerary.itinerary_id = 'test-itinerary-C';
  third.itinerary.arrive_at = '2026-11-02T19:30:00+08:00';
  third.itinerary.duration_s -= 16 * 60;
  third.itinerary.walk_distance_m += 150;
  third.itinerary.total_fare_fen += 200;
  response.plan_display[third.plan_id] = {
    version_id: third.version_id, line_names: { L1: '快线' }, reservation: { status: 'required' },
  };
  response.candidate_outcomes.push(third);
  response.ranking.ranked.push(third.itinerary.itinerary_id);
  const result = saveResult(response);
  assert.equal(result.walk_time_warning.alternative_id, third.itinerary.itinerary_id);
  assert.equal(result.walk_time_warning.extra_walk_m, 200);
  for (const fact_id of ['F-1', 'F-2']) {
    let payload;
    const reply = await explainResult(result, undefined, async (task, data) => {
      payload = data;
      return { output: { result_id: data.result_id, fact_id, text: '虚构建议' } };
    });
    assert.equal(payload.walk_warning, true);
    assert.equal(reply.status, 200);
    const [lead, detail] = reply.explanation.text.split('\n');
    assert.match(lead, /如已预约，建议优先乘 18:31 的快线，预计 19:30 到达/);
    assert.match(lead, /200 米/);
    assert.match(lead, /1 小时 16 分钟/);
    assert.match(lead, /多花 2 元/);
    assert.match(detail, /测试短驳车/);
    assert.equal(reply.explanation.text.match(/建议优先乘/g).length, 1);
    assert.doesNotMatch(reply.explanation.text, /虚构建议/);
  }
  response.plan_display[third.plan_id].version_id = 'outdated';
  assert.equal(walkTimeWarning(response).alternative_id, response.ranking.ranked[1]);
  response.plan_display[third.plan_id].version_id = third.version_id;
  response.ranking.unranked.push(response.ranking.ranked.pop());
  assert.equal(walkTimeWarning(response).alternative_id, response.ranking.ranked[1]);
  response.ranking.unranked.push(response.ranking.ranked.pop());
  assert.equal(walkTimeWarning(response), undefined);
});

test('09:50 嘉定至虹桥同价同耗时保留并列，同换乘优先短驳车，少步行仍按距离', {
  skip: !process.env.JIGO_DEMO_API_TEST_URL,
}, async () => {
  const { overviewFacts } = await import('../../server/comparison-facts.js');
  for (const key of ['total_fare_fen', 'transfer_count', 'walk_distance_m']) {
    queryState.edit({ ...initialForm, originIndex: 2, destinationIndex: 4, identityIndex: 1,
      preferences: [key], departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-17', time: '09:50' });
    const { request } = queryState.start();
    const result = await fetch(new URL('/api/v1/queries', process.env.JIGO_DEMO_API_TEST_URL), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
    });
    assert.equal(result.status, 200);
    const response = await result.json();
    const view = present({ request, response, status: 'complete' });
    const facts = overviewFacts(response);
    if (key === 'walk_distance_m') {
      assert.deepEqual(view.plans.map(item => item.arrival), ['17:50', '11:48', '11:48']);
      assert.equal(view.advantageText, '');
      assert.equal(view.earlierLine, '11号线短驳车');
      assert.match(view.walkWarning, /少走 50 米，但晚到 6 小时 2 分钟/);
      assert.match(facts.choices[0], /少走 50 米，但晚到 6 小时 2 分钟/);
      for (const choice of facts.choices) {
        assert.match(choice, /建议优先乘 10:10 的11号线短驳车，预计 11:48 到达/);
        assert.match(choice, /6 小时 2 分钟/);
      }
    } else {
      assert.equal(view.walkWarning, '');
      assert.equal(response.ranking.tie_breaker, 'duration_s');
      assert.deepEqual(view.plans.map(item => item.arrival), ['11:48', '11:48', '17:50']);
      assert.deepEqual(view.plans.map(item => item.planId), ['P-JD-HQ-CJDL-METRO', 'P-JD-HQ-L11-METRO', 'P-JD-HQ-DZ1-METRO']);
      assert.equal(view.laterCount, 1);
      if (key === 'total_fare_fen') {
        assert.equal(view.tied, true);
        assert.equal(view.tiedCount, 2);
        assert.equal(view.advantageText, '');
        assert.match(facts.intro, /3 条路线票价均为 10 元/);
      } else {
        assert.equal(view.tied, false);
        assert.match(view.advantageText, /比11号线短驳车少换乘 1 次/);
      }
      assert.match(facts.choices[0], /少换乘 1 次，但多走 2056 米/);
      assert.match(facts.choices[1], /早到 6 小时 2 分钟/);
    }
  }
});

test('凌晨出发保留首班车时刻。最早到达与出门后耗时分开，攻略仍保留接驳和候车', {
  skip: !process.env.JIGO_DEMO_API_TEST_URL,
}, async t => {
  const { journey } = require('../domain/journey');
  t.after(() => queryState.reset());
  queryState.edit({ ...initialForm, originIndex: 2, destinationIndex: 3, identityIndex: 1,
    departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-18', time: '01:59' });
  const { request } = queryState.start();
  const post = async payload => {
    const reply = await fetch(new URL('/api/v1/queries', process.env.JIGO_DEMO_API_TEST_URL), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    assert.equal(reply.status, 200);
    return reply.json();
  };
  const response = await post(request);
  assert.equal(Object.keys(response.sort_views).length, 5);
  const context = { request, response, status: 'complete' };
  const early = present(context).plans[0];
  assert.equal(early.departure, '05:40');
  assert.equal(early.arrival, '07:11');
  assert.equal(early.leaveAtTime, '05:04');
  const candidate = response.candidate_outcomes.find(c => c.itinerary?.itinerary_id === early.id);
  assert.equal(candidate.itinerary.duration_s, 312 * 60);
  assert.equal(candidate.itinerary.travel_s, 127 * 60);
  const trip = journey({ ...context, selection: { resultId: response.result_id, candidate } });
  assert.equal(trip.start, '05:04');
  assert.equal(trip.end, '07:11');
  assert.match(trip.rows.find(row => row.wait).label, /2分钟/);
  const short = present({ ...context, sortKey: 'travel_s' });
  assert.equal(short.plans[0].arrival, '07:20');
  assert.equal(short.plans[0].leaveAtTime, '06:13');
  assert.match(short.advantageText, /少用/);
  const next = await post({ ...request, query_id: 'Q-short',
    conditions: { ...request.conditions, preferences: ['travel_s'] } });
  assert.deepEqual(next.ranking, response.sort_views.travel_s.ranking);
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
  assert.equal(view.commonStop, '');
  assert.deepEqual(view.plans.map(item => item.arrival), ['11:27', '11:33', '11:48']);
  assert.deepEqual(view.plans.map(item => item.boardingName),
    ['友园7号楼旁（嘉三路）', '昌吉东路站（1号口）', '友园7号楼旁（嘉三路）']);
  assert.deepEqual(view.plans[1].approach, { mode: 'walk', text: '步行 34 分钟' });
  assert.equal(view.plans[0].departure, '09:50');
  assert.deepEqual(view.plans[0].lines.map(line => line.name), ['嘉定DZ1线', '14号线', '2号线']);
  assert.equal(view.plans[0].fareDetails, '公交 2 元 · 地铁 8 元');
  assert.equal(view.plans[1].planId, 'P-JD-HQ-CJDL-METRO');
  assert.equal(view.plans[1].departure, '10:15');
  assert.equal(view.plans[2].fareDetails, '短驳车免费 · 地铁 10 元');
  assert.match(view.advantageText, /早到 6 分钟/);
  const { comparisonFacts } = await import('../../server/comparison-facts.js');
  const { explainResult } = await import('../../server/result-handlers.js');
  const first = view.plans[0].id;
  assert.match(comparisonFacts(response, first)[0], /早到 6 分钟/);
  // 单独比较两条从友园发车的路线，保留同站改乘和解释引用检查。
  const sameStop = { ...response, ranking: { ...response.ranking, ranked: [first, view.plans[2].id] } };
  const options = comparisonFacts(sameStop, first);
  assert.match(options[0], /09:50.*原站.*10:10.*短驳车.*11:48/);
  assert.match(options[1], /票价相同.*早到 21 分钟/);
  for (const [key, expected] of [
    ['total_fare_fen', /全程票价相同，均为 10 元.*早到 21 分钟/],
    ['transfer_count', /换乘次数相同/],
    ['walk_distance_m', /步行距离相同|[少多]走 \d+ 米/],
  ]) {
    const sorted = { ...sameStop, ranking: { ...sameStop.ranking, preferences_used: [key] } };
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
  const valid = await explainResult(sameStop, first, choose('F-1'));
  assert.equal(valid.status, 200);
  assert.equal(valid.explanation.text, options[0]);
  const forged = await explainResult(sameStop, first, choose('F-999'));
  assert.equal(forged.status, 502);
  assert.equal(forged.explanation.text, null);
  const next = sameStop.candidate_outcomes.find(c => c.plan_id === 'P-JD-HQ-L11-METRO');
  next.itinerary.steps.find(step => step.type === 'ride').from = 'different-stop';
  assert.doesNotMatch(comparisonFacts(sameStop, first).join(''), /原站/);
  sameStop.plan_display[next.plan_id].version_id = 'stale';
  assert.deepEqual(comparisonFacts(sameStop, first), []);
});
