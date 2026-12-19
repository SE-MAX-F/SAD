const assert = require('node:assert/strict');
const test = require('node:test');
const { openPoint } = require('../pages/guide/boarding');
const { walkView, progressAt } = require('../domain/boarding-walk');
const { compare, journeyActions } = require('../pages/results/journey');
const { queryState } = require('../state/query');
const { places } = require('../domain/conditions');

const origin = { name: '合成起点', longitude: 121.2, latitude: 31.28, coordinate_system: 'GCJ-02' };
const turn = { longitude: 121.202, latitude: 31.28 };
const destination = { ...origin, name: '合成车站', longitude: 121.202, latitude: 31.282 };
const point = { name: destination.name, coordinates: destination };
const route = { distance_m: 412, duration_s: 331, steps: [
  { instruction: '向东步行', points: [origin, turn] },
  { instruction: '向北步行', points: [turn, destination] },
] };
const event = dataset => ({ currentTarget: { dataset } });
const tick = () => new Promise(resolve => setImmediate(resolve));

function pageAt(path) {
  let page;
  global.Page = definition => {
    page = { ...definition, setData(patch) { Object.assign(this.data, patch); } };
  };
  delete require.cache[require.resolve(path)];
  try { require(path); } finally { delete global.Page; }
  return page;
}

function navigation(t, wx, start = origin, mode) {
  global.wx = wx;
  const page = pageAt('../pages/boarding-walk/index');
  t.after(() => { page.onUnload(); delete global.wx; });
  page.getOpenerEventChannel = () => ({ once: (key, ready) => {
    assert.equal(key, 'boarding');
    ready({ origin: start, point, mode });
  } });
  page.onLoad();
  return page;
}

test('步行导航只通过页面事件传入所选上车点，微信地图仍为独立入口', async t => {
  const events = [];
  global.wx = {
    navigateTo({ url, success }) {
      assert.equal(url, '/pages/boarding-walk/index');
      success({ eventChannel: { emit: (...args) => events.push(args) } });
    },
    openLocation({ name, longitude, latitude, success }) { events.push([name, longitude, latitude]); success(); },
  };
  t.after(() => { delete global.wx; });
  await openPoint(point, origin, true);
  await openPoint(point, origin, false);
  assert.deepEqual(events, [['boarding', { point, origin }], [point.name, destination.longitude, destination.latitude]]);
  await assert.rejects(openPoint({ ...point, coordinates: { ...destination, coordinate_system: 'WGS-84' } }, origin, true));
  assert.equal(events.length, 2);
});

test('收录攻略只导航到所属版本的首个乘车点，拒绝过期版本和坐标变更', async t => {
  queryState.reset();
  queryState.start('', { conditions: { origin, destination } });
  const context = queryState.read();
  context.response = { result_access: { token: 'test' } };
  const page = pageAt('../pages/guide/index');
  const visited = [];
  t.after(() => { queryState.reset(); delete global.wx; });
  global.wx = { navigateTo: ({ success }) => success({ eventChannel: { emit: (name, data) => visited.push(data) } }) };
  page.setData({
    trip: { first: { index: 2, mode: 'walk', coords: destination } },
    guide: { itineraryId: 'i', planId: 'p', version: 'v' },
    liveGuide: { state: 'ready', itinerary_id: 'i', plan_id: 'p', version_id: 'v', step_index: 2, boarding_point: point },
  });
  const tap = event({ walk: true, step: 2 });
  await page.openBoardingMap(tap);
  assert.deepEqual(visited, [{ point, origin }]);
  assert.equal(page.mapReturnContext, context);
  page.data.versionChanged = true;
  await page.openBoardingMap(tap);
  page.data.versionChanged = false;
  page.data.trip.first.coords = origin;
  await page.openBoardingMap(tap);
  assert.match(page.data.mapError, /坐标已变化/);
  assert.equal(visited.length, 1);
});

test('定位拒绝或离站很远时不自动上传坐标，明确选预览才用本次查询起点', async t => {
  const calls = [];
  const page = navigation(t, { getLocation: ({ fail }) => fail({ errMsg: 'auth deny' }), request: req => calls.push(req) });
  assert.equal(page.data.denied, true);
  wx.getLocation = ({ success }) => success({ ...origin, longitude: 121.55 });
  page.locate();
  assert.equal(page.data.far, true);
  assert.equal(calls.length, 0);
  const done = page.previewRoute();
  assert.deepEqual(calls[0].data, { origin, destination });
  calls[0].success({ statusCode: 200, data: route });
  await done;
  assert.equal(page.data.preview, true);
  assert.equal(page.data.route.duration, '6 分钟');
  assert.equal(page.data.route.lines[0].points.length, 4);
  page.toggleFollow();
  assert.equal(page.data.following, false);
});

test('当前位置算路、偏航与到站跟随只发一次请求，离开未完成的页面拒绝晚到响应', async t => {
  const calls = [];
  const updates = [];
  let stopped = 0;
  const page = navigation(t, {
    getLocation({ type, success }) { assert.equal(type, 'gcj02'); success({ ...origin, longitude: 121.201 }); },
    request(req) { calls.push(req); },
    startLocationUpdate({ type, success }) { assert.equal(type, 'gcj02'); success(); },
    onLocationChange: listener => updates.push(listener),
    offLocationChange: listener => assert.equal(listener, updates.at(-1)),
    stopLocationUpdate: () => { stopped++; },
  });
  assert.equal(calls[0].data.origin.longitude, 121.201);
  assert.match(calls[0].url, /\/api\/v1\/boarding-walk$/);
  calls[0].success({ statusCode: 200, data: route });
  await tick();
  assert.equal(page.data.preview, false);
  page.toggleFollow();
  updates[0]({ ...turn, latitude: 31.281, accuracy: 10 });
  assert.equal(page.data.active, 1);
  updates[0]({ ...turn, longitude: 121.206 });
  assert.match(page.data.notice, /偏离路线/);
  updates[0](destination);
  assert.ok(page.data.arrived);
  assert.equal(stopped, 1);
  assert.equal(calls.length, 1);
  page.locate();
  page.onHide();
  calls[1].success({ statusCode: 200, data: { ...route, distance_m: 999 } });
  await tick();
  assert.equal(page.data.route.distance, '412 米');
});

test('骑行沿模拟轨迹更新指引，偏航后手动重算不折返，低精度不报到达', async t => {
  let listener;
  const calls = [];
  const page = navigation(t, {
    getLocation({ success }) { success(origin); },
    request(req) { calls.push(req.data); req.success({ statusCode: 200, data: { ...route, via_step_count: 1 } }); },
    startLocationUpdate({ success }) { success(); }, onLocationChange(cb) { listener = cb; },
    offLocationChange() { listener = null; }, stopLocationUpdate() {},
  }, origin, 'cycle');
  await tick();
  assert.equal(page.data.modeLabel, '骑行');
  assert.equal(calls[0].mode, 'cycle');
  assert.equal(calls[0].passed_gate, false);
  page.toggleFollow();
  listener({ ...turn, latitude: 31.281, accuracy: 10 });
  assert.equal(page.data.active, 1);
  assert.match(page.data.notice, /骑行/);
  listener({ ...turn, longitude: 121.206 });
  assert.equal(page.data.offRoute, true);
  assert.equal(calls.length, 1);
  page.locate();
  await tick();
  assert.equal(calls[1].passed_gate, true);
  page.toggleFollow();
  listener({ ...destination, accuracy: 90 });
  assert.equal(page.data.arrived, false);
  listener({ ...destination, accuracy: 8 });
  assert.equal(page.data.arrived, true);
  assert.equal(listener, null);
  assert.equal(calls.length, 2);
});

test('跟随中离开页面会取消监听，定位精度不足不报到站，缺少路线不绘制直线', async t => {
  let listener;
  let stopped = false;
  const page = navigation(t, {
    getLocation({ success }) { success(origin); },
    request({ success }) { success({ statusCode: 200, data: route }); },
    startLocationUpdate({ success }) { success(); },
    onLocationChange(cb) { listener = cb; }, offLocationChange(cb) { assert.equal(cb, listener); },
    stopLocationUpdate() { stopped = true; },
  });
  await tick();
  page.toggleFollow();
  page.onHide();
  listener(destination);
  assert.equal(stopped, true);
  assert.equal(page.data.arrived, false);
  assert.deepEqual(progressAt({ ...destination, accuracy: 100 }, destination, route.steps), { uncertain: true });
  assert.throws(() => walkView({ ...route, steps: [] }, origin, destination), /不完整/);
});

test('步行路网停在楼边时，说明标注点偏差，在真实折线终点停止跟随', () => {
  const building = { ...destination, name: 'F楼南侧（复楼南侧）', latitude: 31.2825 };
  const view = walkView(route, origin, building);
  assert.match(view.endHint, /56 米。请在复楼南侧路边候车/);
  assert.equal(view.lines[0].points.at(-1), destination);
  assert.equal(view.distance, '412 米');
  assert.equal(progressAt({ ...destination, accuracy: 8 }, building, route.steps).arrived, true);
});

test('V11 自选路线按比较页顺序切换，区分步行与骑行入口、转车方向和跨日到达', async t => {
  queryState.reset();
  t.after(() => { queryState.reset(); delete global.wx; });
  const { request } = queryState.start('', { conditions: { origin: places[2], destination,
    departure_at: '2026-12-18T23:30:00+08:00' } });
  const ride = { kind: '乘车', title: '地铁11号线', from: '昌吉东路', to: '合成站', direction: '合成方向',
    stops: ['合成中间站'], duration_s: 900, point: { ...destination, name: '昌吉东路站1号口' } };
  const walk = { id: 'walk', title: '11号线', arrive_at: '2026-12-19T00:15', duration_s: 2700,
    legs: [{ kind: '步行', distance_m: 2100, duration_s: 1800 }, ride] };
  const bike = { ...walk, id: 'bike', legs: [
    { kind: '骑行', distance_m: 3150, duration_s: 1050, via: '北门', point: ride.point, to: ride.point.name },
    { kind: '停车', duration_s: 240 }, ride,
  ] };
  const data = { departure_at: '2026-12-18T23:30', groups: [
    { kind: 'public', plans: [walk, bike] }, { kind: 'shuttle', plans: [] },
  ] };
  let opened;
  global.wx = { request: ({ success }) => success({ statusCode: 200, data }), navigateTo: ({ url }) => { opened = url; } };
  const journey = await compare(request);
  const results = { data: { journeyMode: true, journey, view: { plans: [bike, walk] } }, setData() {} };
  journeyActions.toggleJourney.call(results, event({ id: bike.id }));
  assert.equal(opened, '/pages/journey-guide/index');
  const page = pageAt('../pages/journey-guide/index');
  page.onShow();
  assert.deepEqual(page.data.trip.tabs.map(tab => tab.id), ['bike', 'walk']);
  assert.equal(page.data.trip.first.mode, 'cycle');
  assert.equal(page.data.trip.first.parkingMinutes, 4);
  assert.equal(page.data.trip.first.timeLabel, '预计到入口');
  assert.equal(page.data.trip.end, '次日 00:15');
  page.switchPlan(event({ id: walk.id }));
  const { first, rows } = page.data.trip;
  assert.equal(first.mode, 'walk');
  assert.equal(first.start, '次日 00:00');
  assert.equal(first.stop, '昌吉东路站1号口');
  assert.equal(rows[1].direction, '往合成方向');
  page.toggleStops(event({ index: 1 }));
  assert.equal(page.data.expanded[1], true);
  page.onHide();
  page.onShow();
  assert.equal(page.data.expanded[1], true);
  queryState.reset();
  page.onShow();
  assert.equal(page.data.guide, null);
});
