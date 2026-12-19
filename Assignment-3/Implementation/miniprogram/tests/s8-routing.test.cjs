const test = require('node:test');
const assert = require('node:assert/strict');
const { createQueryState, queryState } = require('../state/query');
const { places, initialForm, normalForm, prepareConditions } = require('../domain/conditions');
const { resultsView, guideView } = require('../domain/presentation');
const { comparisonView } = require('../domain/comparison');
const { journey } = require('../domain/journey');
const { samePlan } = require('../domain/replan');
const fixture = require('../fixtures/normal');

const actual = { latitude: 31.283, longitude: 121.215 };
const form = { ...initialForm, originIndex: 2, destinationIndex: 3, identityIndex: 1 };
const fix = () => ({ ...actual, index: form.originIndex, receivedAt: Date.now(), distance: '测试距离' });
const tap = dataset => ({ currentTarget: { dataset } });

test('S8 正式查询保留目录地点及授权 GCJ-02 坐标，身份和偏好修改保持当前定位', () => {
  const state = createQueryState();
  state.edit({ ...form, locationFix: fix() });
  state.edit({ identityIndex: 2, preferences: ['duration_s'] });
  const { request } = state.start();
  assert.deepEqual(request.conditions.origin, { ...places[2], ...actual, selection_source: 'authorized_location' });
  assert.equal(request.conditions.departure_at, undefined);
  assert.equal(request.conditions.identity_category, 'staff');
  assert.equal(state.readForm().locationFix.index, 2);
});

test('S8 过期、异常、历史/未来指定时刻、课表及重选地点均使用参考点', () => {
  for (const patch of [
    { locationFix: { ...fix(), receivedAt: Date.now() - 900001 } },
    { locationFix: { ...fix(), latitude: 91 } },
    { ...form, locationFix: fix(), departureIntent: 'scheduled', date: '2026-12-21', time: '12:30' },
    { ...form, locationFix: fix(), departureIntent: 'scheduled', date: '2026-11-02', time: '12:30' },
    { locationFix: fix(), courseSources: { origin: '测试课程' } },
  ]) {
    const state = createQueryState();
    state.edit({ ...form, ...patch });
    assert.deepEqual(state.start().request.conditions.origin, places[2]);
  }
  const state = createQueryState();
  state.edit({ ...form, locationFix: fix() });
  const old = state.start().request;
  state.edit({ originIndex: 2 });
  assert.deepEqual(state.start('', old).request.conditions.origin, places[2]);
  state.reset();
  assert.equal(state.readForm().locationFix, undefined);
});

// 仅前端协议替身。模拟同一基础线路返回两个已计算好的独立行程。
function alternatives(request) {
  const response = structuredClone(fixture.response);
  response.query_id = request.query_id;
  response.request_revision = request.request_revision;
  const walk = response.candidate_outcomes[0];
  walk.itinerary.query_id = request.query_id;
  const bike = structuredClone(walk);
  bike.candidate_id = 'C-TEST-CYCLE';
  bike.itinerary.itinerary_id = 'I-TEST-CYCLE';
  Object.assign(bike.itinerary.steps[0], { type: 'cycle', to: 'S-BIKE', distance_m: 1250, duration_s: 330,
    end_at: '2026-11-02T17:55:30+08:00' });
  Object.assign(bike.itinerary.steps[1], { from: 'S-BIKE', to: 'S-BIKE', duration_s: 870,
    start_at: '2026-11-02T17:55:30+08:00' });
  bike.itinerary.steps[2].from = 'S-BIKE';
  bike.itinerary.walk_distance_m = 850;
  response.candidate_outcomes.push(bike);
  response.ranking.ranked = [bike.itinerary.itinerary_id, walk.itinerary.itinerary_id];
  response.plan_display = { [walk.plan_id]: { version_id: walk.version_id, name: '合成地铁线路',
    line_names: { L1: '上海地铁11号线', L2: '上海地铁2号线' },
    place_names: { S1: '合成步行入口', 'S-BIKE': '合成骑行入口' },
    place_details: {
      S1: { name: '合成步行入口', coordinates: { latitude: 31, longitude: 121, coordinate_system: 'GCJ-02' } },
      'S-BIKE': { name: '合成骑行入口', coordinates: { latitude: 31.01, longitude: 121.01, coordinate_system: 'GCJ-02' } },
    } } };
  return response;
}

function resultState(state = createQueryState()) {
  state.edit(normalForm());
  const { request } = state.start();
  const response = alternatives(request);
  assert.equal(state.complete(request, response), true);
  return { state, response, walk: response.candidate_outcomes[0], bike: response.candidate_outcomes[1] };
}

test('S8 合成同线步行/骑行组合保留独立唯一标识、服务端排序、单位及对应完整攻略', () => {
  const { state, response, walk, bike } = resultState();
  const context = state.read();
  const view = comparisonView(context, resultsView(context));
  assert.deepEqual(view.plans.map(p => p.id), response.ranking.ranked);
  assert.equal(view.plans[0].planId, view.plans[1].planId);
  assert.equal(view.plans[0].access.mode, 'cycle');
  assert.equal(view.plans[0].access.distanceText, '1.25 千米');
  assert.equal(view.plans[0].access.durationText, '5 分钟 30 秒');
  assert.equal(view.plans[0].access.waitingText, '14 分钟 30 秒');
  assert.equal(view.plans[0].access.basis, 'unreported');
  assert.equal(view.plans[1].access.distanceM, 800);
  assert.equal(view.plans[1].access.basis, 'reference_estimate');
  assert.equal(view.plans[1].duration, '95 分钟');
  assert.equal(state.select(walk.itinerary.itinerary_id), true);
  const before = state.read();
  assert.equal(guideView(before).itineraryId, walk.itinerary.itinerary_id);
  assert.equal(journey(before).first.accessMs, 720000);
  assert.equal(state.select(bike.itinerary.itinerary_id), true);
  const after = state.read();
  assert.equal(guideView(after).itineraryId, bike.itinerary.itinerary_id);
  assert.equal(guideView(after).steps[0].title, '骑行');
  assert.match(journey(after).first.access, /^骑行/);
  assert.equal(journey(after).first.accessMs, 330000);
  assert.match(journey(after).tabs[0].text, /骑行/);
  assert.match(journey(after).tabs[1].text, /步行/);
  assert.equal(samePlan(before, after), false);
});

test('S8 替身返回步行受阻时保留后端结论，骑行可行且费用未知时独立显示', () => {
  const { state, response, walk, bike } = resultState();
  walk.state = 'ineligible';
  walk.reasons = ['测试替身：步行接驳后赶不上班次'];
  delete walk.itinerary;
  bike.itinerary.fare_complete = false;
  bike.itinerary.total_fare_fen = null;
  bike.itinerary.steps[0].distance_m = null;
  response.ranking.ranked = [];
  response.ranking.unranked = [bike.itinerary.itinerary_id];
  const view = resultsView(state.read());
  assert.deepEqual(view.plans.map(p => p.id), [bike.itinerary.itinerary_id]);
  assert.equal(view.plans[0].fare, '总费用未知');
  assert.equal(view.plans[0].access.state, 'incomplete');
  assert.equal(view.plans[0].access.distanceText, '距离未知');
  assert.match(view.issues.join(), /赶不上/);
});

test('S8 查询响应重复行程标识时拒绝选择歧义', () => {
  const state = createQueryState();
  state.edit(normalForm());
  const { request } = state.start();
  const response = alternatives(request);
  response.candidate_outcomes[1].itinerary.itinerary_id = response.ranking.ranked[1];
  assert.equal(state.complete(request, response), true);
  assert.equal(state.read().status, 'failed');
});

test('S8 合成两种组合在比较页选中对应攻略，地图目标按步骤选择并保持返回状态', async t => {
  const { state, walk, bike } = resultState(queryState);
  const opened = [];
  let pageDefinition;
  global.Page = definition => { pageDefinition = definition; };
  global.wx = { navigateTo: options => opened.push(options.url),
    openLocation: options => { opened.push(options); options.success(); },
    request: options => options.success({ statusCode: 200, data: {
      plan_id: walk.plan_id, viewed_version_id: walk.version_id,
      current_published_version_id: walk.version_id, viewed_version_usable: true,
    } }),
  };
  const mount = file => {
    delete require.cache[require.resolve(file)];
    require(file);
    return { ...pageDefinition, data: structuredClone(pageDefinition.data), setData(update) { Object.assign(this.data, update); } };
  };
  t.after(() => { delete global.wx; delete global.Page; state.reset(); });
  const results = mount('../pages/results/index');
  results.onLoad();
  for (const [candidate, target] of [[walk, '合成步行入口'], [bike, '合成骑行入口']]) {
    results.openGuide(tap({ id: candidate.itinerary.itinerary_id }));
    assert.equal(opened.at(-1), '/pages/guide/index');
    const page = mount('../pages/guide/index');
    try {
      page.onShow();
      assert.equal(page.data.guide.itineraryId, candidate.itinerary.itinerary_id);
      page.setData({ stepIndex: 2, turns: [{ text: '合成追问' }] });
      await page.openAccessMap(tap({ step: 0 }));
      assert.equal(opened.at(-1).name, target);
      page.onHide();
      page.onShow();
      assert.equal(page.data.stepIndex, 2);
      assert.deepEqual(page.data.turns, [{ text: '合成追问' }]);
      await page.openAccessMap(tap({ step: 99 }));
      assert.match(page.data.mapError, /缺少/);
      assert.equal(page.data.guide.itineraryId, candidate.itinerary.itinerary_id);
    } finally { page.onUnload(); }
    results.onShow();
  }
});

const base = process.env.JIGO_S8_API_TEST_URL;
test('S8 真实 HTTP 接受合成授权定位并保持两方向的主线静态线路与攻略', { skip: !base }, async () => {
  const send = async payload => {
    const response = await fetch(new URL('/api/v1/queries', base), { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    assert.equal(response.status, 200);
    return response.json();
  };
  const state = createQueryState();
  state.edit({ ...form, locationFix: fix() });
  const { request } = state.start();
  assert.equal(request.include_access_routes, true);
  const located = await send(request);
  assert.deepEqual(located.conditions.origin, request.conditions.origin);
  assert.ok(['results', 'no_match'].includes(located.overall_state));
  for (const [destinationIndex, count, planId] of [[3, 4, 'P-JD-SP-CJDL-METRO'], [4, 3, 'P-JD-HQ-CJDL-METRO']]) {
    state.edit({ ...form, destinationIndex, departureIntent: 'scheduled', date: '2026-12-18', time: '09:40' });
    // 这里核对原始静态线路。动态接驳启用时，同一线路会多出独立的骑行候选。
    const { include_access_routes, ...staticRequest } = state.start().request;
    assert.equal(include_access_routes, true);
    const response = await send(staticRequest);
    assert.equal(response.overall_state, 'results');
    assert.equal(response.candidate_outcomes.length, count);
    const candidate = response.candidate_outcomes.find(item => item.plan_id === planId);
    assert.equal(candidate.state, 'applicable');
    const rideIndex = candidate.itinerary.steps.findIndex(step => step.type === 'ride');
    const detail = await fetch(new URL(`/api/v1/results/${response.result_id}/guides?itinerary_id=${candidate.itinerary.itinerary_id}&step_index=${rideIndex}`, base),
      { headers: { Authorization: 'Bearer ' + response.result_access.token } });
    assert.equal(detail.status, 200);
    const guide = await detail.json();
    assert.equal(guide.itinerary_id, candidate.itinerary.itinerary_id);
    assert.equal(guide.boarding_point.coordinates.coordinate_system, 'GCJ-02');
    assert.ok(candidate.itinerary.steps.every(step => step.type !== 'cycle'));
  }
});
