const test = require('node:test');
const assert = require('node:assert/strict');
const { readiness, journey } = require('../domain/journey');
const { resultsView } = require('../domain/presentation');
const { comparisonView } = require('../domain/comparison');
const { nearestPlace } = require('../domain/coordinates');
const { initialForm, places } = require('../domain/conditions');
const { queryState: state } = require('../state/query');

const instant = t => '2026-12-15T' + t + '+08:00';
const ms = t => Date.parse(instant(t));
const demo = process.env.JIGO_DEMO_API_TEST_URL;
const tap = dataset => ({ currentTarget: { dataset } });

test('班车余量按上海日期及上车前步行计算，零余量、错过和历史日期分别提醒', () => {
  const trip = { date: '2026-12-15', start: '09:40', startAt: ms('09:40:00'),
    first: { at: ms('09:50:00'), accessMs: 300000 } };
  const at = time => readiness(trip, ms(time));
  assert.equal(at('08:00:00').tone, 'safe');
  assert.match(at('09:40:00').title, /提前 5 分钟/);
  assert.equal(at('09:40:01').tone, 'warn');
  assert.match(at('09:42:00').title, /仅提前 3 分钟/);
  assert.match(at('09:42:00').hint, /09:47/);
  assert.equal(at('09:45:00').tone, 'tight');
  assert.equal(at('09:45:01').missed, true);
  assert.match(at('09:46:00').hint, /晚到 1 分钟/);
  assert.match(at('09:51:00').title, /已过/);
  assert.equal(readiness(trip, ms('16:00:00') + 8 * 3600000).tone, 'history');
  assert.equal(readiness({}, ms('09:42:00')), null);
});

test('地铁接驳到站时刻向上取整，赶车余量保留实际秒数', () => {
  const trip = { date: '2026-12-15', start: '09:40', startAt: ms('09:40:00'),
    first: { station: true, at: ms('10:13:00'), accessMs: (1250 + 240) * 1000, parkingMinutes: 4 } };
  const bike = readiness(trip, trip.startAt);
  assert.match(bike.hint, /10:05 到站台/);
  assert.match(bike.title, /提前 8 分钟/);
  assert.equal(readiness(trip, ms('09:48:10')).tone, 'tight');
  assert.equal(readiness(trip, ms('09:48:11')).missed, true);
  const walk = readiness({ ...trip, first: { station: true, at: ms('10:15:00'), accessMs: 1991000 } }, trip.startAt);
  assert.match(walk.hint, /10:14 到地铁口/);
  assert.match(walk.title, /仅提前 1 分钟/);
});

test('建议出门和到达的整分钟差用于主耗时，跨日正确，不用查询时刻替换建议出门', () => {
  const { displayTravelSeconds } = require('../domain/presentation');
  assert.equal(displayTravelSeconds(5720, '2026-12-20T16:24', '2026-12-20T17:59'), 5700);
  assert.equal(displayTravelSeconds(8087, instant('21:51:00'), '2026-12-16T00:05:47+08:00'), 8040);
  assert.equal(displayTravelSeconds(34, instant('15:01:00'), instant('15:01:34')), 60);
});

test('旧版方案比较直接展示可乘校车，即使班次晚于第一条路线', () => {
  const day = '2026-12-15';
  const make = (plan_id, id, time, duration_s) => ({
    plan_id, version_id: 'V', state: 'applicable', itinerary: {
      itinerary_id: id, duration_s, arrive_at: instant(time),
      steps: [{ type: 'ride', start_at: instant(time), duration_s: 3300, from: 'STOP', sequence: 0 }],
    },
  });
  const early = make('P-PUBLIC', 'early', '09:30:00', 7200);
  const later = make('P-JD-SP-SHUTTLE', 'school', '12:15:00', 13000);
  const response = {
    conditions: { departure_at: day + 'T09:00:00+08:00', origin: places[2], destination: places[3] },
    ranking: { preferences_used: ['duration_s'] }, candidate_outcomes: [early, later],
  };
  const view = comparisonView({ response }, { status: 'results', plans: [
    { id: 'early', walk: '400 米' }, { id: 'school', walk: '300 米' },
  ] });
  assert.equal(view.plans[1].schoolShuttleType, 'fixed_shuttle');
  assert.equal(view.plans[1].departure, '12:15');
  assert.deepEqual(view.plans[0].durationParts, [{ value: 2, unit: '小时' }]);
  assert.deepEqual(view.plans[1].durationParts, [{ value: 3, unit: '小时' }, { value: 37, unit: '分钟' }]);
  assert.equal(view.plans[1].rideDurationText, '55 分钟');
  assert.equal(Boolean(view.plans[1].later), false);
  assert.equal(view.laterCount, 0);
});

test('接驳预约标签只读本次乘客的预约状态，转诊特例和否定句保留在攻略说明里', async () => {
  const { compare } = require('../pages/results/journey');
  const cases = [
    ['required', '学生需在移动门户预约，持校医院转诊单可免预约一次。未预约的学生可现场排队候补。', '需提前预约'],
    ['not_required', '不用提前预约，刷校园卡即可乘车。', '免预约'],
    ['required', '', '需提前预约'],
    ['unspecified', '预约要求见通知。', ''],
    [undefined, '学生请提前预约。', ''],
  ];
  global.wx = {
    request({ success }) {
      success({
        statusCode: 200,
        data: {
          departure_at: '2026-12-18T06:00',
          groups: [
            { kind: 'public', state: 'no_match', plans: [] },
            {
              kind: 'shuttle',
              state: 'results',
              plans: cases.map(([reservation_state, reservation], index) => ({
                id: 't' + index, vehicle_type: 'teacher_shuttle', title: '同济教师班车',
                arrive_at: '2026-12-18T07:20', duration_s: 4000, shuttle_at: '06:20',
                boarding: '复楼南侧', alighting: '四平校区西南门',
                reservation_state, reservation,
                legs: [{ kind: '乘车', title: '同济教师班车', from: '复楼南侧', to: '四平校区西南门' }],
              })),
            },
          ],
        },
      });
    },
  };
  try {
    const out = await compare({ conditions: { origin: places[2], destination: places[3], identity_category: 'student' } });
    const plans = out.sections[0].plans;
    assert.deepEqual(plans.map(plan => plan.reservationBadge), cases.map(item => item[2]));
    assert.deepEqual(plans.map(plan => plan.reservation), cases.map(item => item[1]));
  } finally {
    delete global.wx;
  }
});

test('自选目的地的步行和骑行分卡，骑行攻略展示北门、停车与可导航的进站口', async t => {
  const { compare, journeyComparisonView } = require('../pages/results/journey');
  const { journeyComparison } = await import('../../server/journey-comparison.js');
  const point = { ...places[2], name: '昌吉东路站1号出入口' };
  const ride = { kind: '乘车', title: '地铁11号线', from: '昌吉东路', to: '嘉定新城' };
  const bike = { id: 'bike', arrive_at: '2026-12-18T09:40', duration_s: 2400, walk_distance_m: 566, fare_yuan: 5,
    legs: [{ kind: '骑行', duration_s: 1250, distance_m: 3161, to: point.name, point, via: '嘉定校区北门' },
      { kind: '停车', duration_s: 240 }, { kind: '步行', distance_m: 97 }, ride, { kind: '步行', distance_m: 469 }] };
  const walk = { ...bike, id: 'walk', arrive_at: '2026-12-18T09:50', walk_distance_m: 3056, duration_s: 3053,
    legs: [{ kind: '步行', distance_m: 2587 }, ride, { kind: '步行', distance_m: 469 }] };
  const data = {
    departure_at: '2026-12-18T09:00', groups: [{ kind: 'public', plans: [bike, walk] }, { kind: 'shuttle', plans: [] }],
  };
  data.comparison = journeyComparison(data, {});
  global.wx = { request: ({ success }) => success({ statusCode: 200, data }) };
  t.after(() => { delete global.wx; });
  const request = { conditions: { origin: { ...places[2], selection_source: 'authorized_location' }, destination: point } };
  const out = await compare(request);
  const [a, b] = out.sections[1].plans;
  assert.equal(a.approach.mode, 'cycle');
  const context = { request, journey: out, status: 'complete' };
  const view = journeyComparisonView(context);
  assert.equal(view.originName, '我的位置');
  assert.equal(view.activeSort, 'duration_s');
  assert.match(view.advantageText, /步行去昌吉东路.*10 分钟 53 秒/);
  assert.equal(view.plans[0].fare, '票价 5 元');
  const cheap = journeyComparisonView({ ...context, sortKey: 'total_fare_fen' });
  assert.deepEqual(cheap.plans.map(plan => plan.id), ['bike', 'walk']);
  assert.equal(cheap.plans[0].unranked, false);
  assert.equal(cheap.advantageText, '同价方案中最早到达');
  assert.equal(b.duration_s, 3053);
  assert.deepEqual(b.durationParts, [{ value: 50, unit: '分钟' }]);
  const { journeyGuide } = require('../domain/journey-guide');
  const selected = journeyGuide({ context, plan: b, plans: [a, b] });
  assert.equal(selected.guide.duration, '50 分钟');
  assert.match(selected.trip.tabs[1].text, /^50分 · 步行/);
  assert.equal(a.walkText, '566 米');
  assert.equal(a.transferText, '无需换乘');
  assert.equal(a.timeline.originName, '我的位置');
  assert.match(a.timeline.steps[0].label, /北门.*昌吉东路站.*3.2 公里/);
  assert.equal(a.timeline.steps[0].point, point);
  assert.match(a.timeline.steps[1].label, /4 分钟/);
  assert.equal(b.approach.mode, 'walk');
  assert.equal(b.cycleHint, '');
});

test('附近收录点只用同一坐标系，缺少合法坐标时不猜测地点', () => {
  assert.equal(nearestPlace({ ...places[2], latitude: 91 }, places), null);
  assert.equal(nearestPlace(places[2], [{ ...places[2], coordinate_system: 'WGS-84' }]), null);
  assert.deepEqual(nearestPlace(places[3], places.slice(2)), { name: '同济大学四平路校区', meters: 0 });
});

async function query(request) {
  const response = await fetch(new URL('/api/v1/queries', demo), { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
  assert.equal(response.status, 200);
  return response.json();
}

async function prepare(t, changes = {}) {
  const calls = [];
  global.wx = { request: options => calls.push(options) };
  state.edit({ ...initialForm, originIndex: 2, destinationIndex: 4, identityIndex: 1,
    departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-15', time: '09:40', ...changes });
  const { request } = state.start();
  const result = await query(request);
  assert.ok(state.complete(request, result));
  assert.ok(state.select(result.ranking.ranked[0]));
  let page;
  global.Page = definition => {
    page = { ...definition, loadPublishedDetails() {}, setData(patch) { Object.assign(this.data, patch); } };
  };
  delete require.cache[require.resolve('../pages/guide/index')];
  require('../pages/guide/index');
  t.after(() => { page.onUnload(); state.reset(); delete global.wx; delete global.Page; });
  page.onShow();
  return { page, calls };
}

test('虹桥路线的站序、方向、免费段、切换时重置及版本不匹配保护', { skip: !demo }, async t => {
  const { page } = await prepare(t);
  const { trip } = page.data;
  assert.equal(trip.tabs.length, 3);
  assert.equal(trip.first.stop, '友园7号楼旁（嘉三路）');
  assert.equal(trip.first.coords.coordinate_system, 'GCJ-02');
  assert.equal(trip.first.picture, '/assets/stops/youyuan7.jpg');
  page.showSheet(tap({ panel: 'picture' }));
  assert.equal(page.data.panel, 'picture');
  page.closeSheet();
  const dz1 = trip.rows.find(r => r.ride);
  assert.deepEqual(dz1.stops, []);
  assert.match(dz1.note, /直达封浜/);
  assert.equal(trip.rows.filter(row => row.label?.includes('5号口')).length, 1);
  const segments = trip.rows.filter(row => row.metro);
  assert.deepEqual(segments.map(row => row.stops.length), [12, 7]);
  assert.equal(segments[0].stops[0], '乐秀路');
  assert.equal(segments[0].direction, '往桂桥路方向');
  page.toggleStops(tap({ index: segments[0].index }));
  assert.equal(page.data.expanded[segments[0].index], true);
  page.switchPlan(tap({ id: trip.tabs.find(tab => tab.text.includes('短驳车')).id }));
  assert.deepEqual(page.data.expanded, {});
  assert.equal(page.data.trip.first.start, '10:10');
  assert.ok(page.data.trip.rows.find(row => row.ride).free);
  const bus = page.data.trip.rows.find(row => row.ride);
  assert.deepEqual(bus.stops, ['仰望星空', '学校大门口']);
  assert.match(bus.stopLabel, /2 个招手点/);
  assert.match(bus.note, /招手即停/);
  assert.equal(bus.direction, '往上海汽车城站');
  const selected = state.read().response;
  const response = await fetch(new URL('/api/v1/results/' + selected.result_id + '/guide-answers', demo), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + selected.result_access.token },
    body: JSON.stringify({ query_id: selected.query_id, request_revision: selected.request_revision,
      guide_operation_id: 'hail-stops', itinerary_id: page.data.guide.itineraryId, step_index: bus.index,
      question: '中途经过哪些站？' }),
  });
  assert.equal(response.status, 200);
  const answer = await response.json();
  assert.equal(answer.answer_mode, 'template');
  assert.match(answer.text, /仰望星空.*学校大门口.*招手即停/);
  assert.deepEqual(page.data.trip.rows.filter(row => row.metro).map(r => r.stops.length), [15, 6]);
  const context = structuredClone(state.read());
  context.response.plan_display[context.selection.candidate.plan_id].place_details[trip.first.fromId].coordinates.latitude += 0.01;
  assert.equal(journey(context).first.picture, '');
  context.response.plan_display[context.selection.candidate.plan_id].version_id = 'another';
  const stale = journey(context);
  assert.equal(stale.first.coords, null);
  assert.equal(stale.first.picture, '');
  assert.ok(stale.rows.every(row => !row.stops?.length));
});

test('同一天的四种跨校区路线分别显示各自地标、直达和停站信息', { skip: !demo }, async t => {
  const { page } = await prepare(t, { destinationIndex: 3 });
  const routes = page.data.trip.tabs;
  assert.equal(routes.length, 4);
  const rows = routes.map(({ id }) => {
    page.switchPlan(tap({ id }));
    const { first, rows } = page.data.trip;
    const bus = rows.find(r => r.ride);
    if (bus.line === '北安跨线') {
      assert.equal(bus.direction, '往四平路校区');
      assert.match(bus.exit, /国康路四平路站/);
    }
    return [first.picture, bus.stops];
  });
  assert.deepEqual(rows, [
    ['/assets/stops/fu.jpg', []],
    ['/assets/stops/south-gate.jpg', ['封浜', '真如西村', '曹杨八村', '曹杨路兰溪路']],
    ['', ['上海赛车场', '嘉定新城', '马陆', '陈翔公路', '南翔', '桃浦新村', '武威路', '祁连山路',
      '李子园', '上海西站', '真如', '枫桥路', '曹杨路', '隆德路', '江苏路']],
    ['/assets/stops/guang.jpg', []],
  ]);
});

test('赶上班次也需独立指出到校恰好压线', { skip: !demo }, async t => {
  const { page } = await prepare(t, { destinationIndex: 3, arrivalDate: '2026-12-15', arrivalTime: '11:00' });
  assert.equal(page.data.trip.end, '11:00');
  assert.ok(page.data.trip.deadlineTight);
  assert.ok(comparisonView(state.read(), resultsView(state.read())).plans[0].deadlineTight);
  assert.equal(page.data.trip.reservation.status, 'required');
});

test('模拟晚出发，预览与取消保留原行程，确认后用新查询绑定攻略，拦截重复点击', { skip: !demo }, async t => {
  const { page, calls } = await prepare(t);
  const base = state.read();
  async function recalculate(confirm) {
    const event = tap({ action: confirm ? 'confirm' : '' });
    const pending = page.calculateNow(event);
    await page.calculateNow(event);
    assert.equal(calls.length, 1);
    const { data, success } = calls.shift();
    assert.equal(data.interaction_context.departure_intent, 'now');
    assert.equal(data.conditions.departure_at, undefined);
    // 仅在测试适配器固定出发时间，用实际班次计算结果驱动页面。
    const result = await query({ ...data, interaction_context: { ...data.interaction_context, departure_intent: 'scheduled' },
      conditions: { ...data.conditions, departure_at: instant('09:46:00') } });
    success({ statusCode: 200, data: result });
    await pending;
    return result;
  }
  await recalculate(false);
  assert.equal(state.read(), base);
  assert.match(page.data.change.difference, /晚 21 分钟/);
  assert.match(page.data.change.place, /昌吉东路站（1号口）/);
  assert.match(page.data.change.ready, /提前 7 分钟/);
  assert.equal(page.data.change.fare, '费用不变');
  page.cancelChange();
  assert.equal(state.read(), base);
  await recalculate(false);
  const final = await recalculate(true);
  assert.equal(page.data.guide.resultId, final.result_id);
  assert.equal(state.read().response.result_id, final.result_id);
  assert.equal(page.data.trip.first.start, '10:27');
  assert.equal(page.data.change, null);
});

test('切换方案之后丢弃原查询的失败回调', { skip: !demo }, async t => {
  const { page, calls } = await prepare(t);
  const pending = page.calculateNow();
  page.switchPlan(tap({ id: page.data.trip.tabs.find(tab => tab.text.includes('短驳车')).id }));
  calls.shift().fail({ errMsg: 'timeout' });
  await pending;
  assert.equal(page.data.changeMessage, '');
  assert.equal(page.data.calculating, false);
  assert.equal(page.data.trip.first.start, '10:10');
});
