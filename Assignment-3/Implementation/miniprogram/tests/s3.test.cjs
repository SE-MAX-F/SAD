const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const test = require('node:test');
const { initialForm, normalForm, prepareConditions, places } = require('../domain/conditions');
const { courseInput } = require('../services/inputs');
const { courses, campusPlaces } = require('../fixtures/courses-v1');
const { examples } = require('../fixtures/natural-v1');
const { queryState, createQueryState } = require('../state/query');
const { createNaturalFlow } = require('../state/natural');
const expected = require('../../query-design/data/expected/01-timetable-cross-campus.json');
const campusDictionary = require('../../timetable-import/campus_dictionary.json').entries;

const [previous, target] = courses.map((course) => course.course_session_id);
const formWithDeparture = {
  ...initialForm, originIndex: places.indexOf(campusPlaces['3']), destinationIndex: normalForm().destinationIndex,
  departureIntent: 'scheduled', departureOrigin: 'user',
  date: '2026-11-06', time: '12:30', identityIndex: 1, luggage: '行李箱',
  preferences: ['walk_distance_m', 'duration_s'],
};

const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });

function mountPages(t, reply) {
  queryState.edit(initialForm);
  const requests = [];
  const suggestions = [];
  const pending = [];
  const stack = [];
  let definition;
  global.Page = (page) => { definition = page; };
  const mount = (url) => {
    const path = '..' + url;
    delete require.cache[require.resolve(path)];
    require(path);
    const page = { ...definition, data: structuredClone(definition.data),
      setData(patch) {
        for (const [key, value] of Object.entries(patch)) {
          const path = key.split('.');
          const last = path.pop();
          path.reduce((parent, part) => parent[part], this.data)[last] = value;
        }
      } };
    stack.push(page);
    page.onLoad?.();
    page.onShow?.();
    return page;
  };
  global.wx = {
    request(options) {
      // 业务流程回归使用本地响应，避免自动解释消耗真实模型额度。单独断言其次数和关联。
      if (reply && options.url.endsWith('/explanations')) {
        suggestions.push(options);
        options.success({ statusCode: 200, data: { ...options.data, explanation: {
          state: 'ready', text: '合成建议', result_id: queryState.read().response.result_id,
        } } });
        return;
      }
      requests.push(options);
      if (reply) pending.push(reply(options));
    },
    navigateTo({ url }) { mount(url); },
    navigateBack() {
      stack.pop().onUnload?.();
      stack.at(-1).onShow?.();
    },
  };
  t.after(() => {
    delete global.Page;
    delete global.wx;
    queryState.edit(initialForm);
  });
  return { stack, requests, suggestions, pending, mount, home: mount('/pages/query/index') };
}

function replyWithEmptyQuery(call, overall_state) {
  call.success({ statusCode: 200, data: {
    query_id: call.data.query_id, request_revision: call.data.request_revision,
    result_id: 'R-' + call.data.query_id, overall_state, conditions: call.data.conditions,
    field_issues: [], candidate_outcomes: [], ranking: { ranked: [], unranked: [], preferences_used: [] },
    sources: [], explanation: { state: 'not_requested' },
  } });
}

async function send(home, key) {
  home.chooseExample(event({ key }));
  await home.sendNatural();
}

function useExpress(t, base) {
  return mountPages(t, async (options) => {
    try {
      const url = new URL(options.url);
      const response = await fetch(new URL(url.pathname + url.search, base), {
        method: options.method, headers: options.header, body: JSON.stringify(options.data),
      });
      options.success({ statusCode: response.status, data: await response.json() });
    } catch (error) {
      options.fail({ errMsg: error.message });
    }
  });
}

const newTrip = { origin: '同济大学嘉定校区', destination: '上海虹桥火车站',
  departure_date: '2026-12-14', departure_time: '09:40', identity_category: 'student' };

async function replyWithChanges(call, changes, extra = {}) {
  const { resolveParse } = await import('../../server/parse.js');
  const { query_id, request_revision, parse_operation_id } = call.data;
  const parsed = resolveParse(call.data, {
    intent: 'route_query', changes, clear_fields: [], ambiguities: [], unsupported_conditions: [], ...extra,
  }, '2026-12-13T10:00:00+08:00');
  call.success({ statusCode: 200, data: { query_id, request_revision, parse_operation_id, ...parsed } });
  return parsed;
}

function setupCourse(t) {
  const page = mountPages(t);
  const { draft } = courseInput.generate(courses, previous, target, { ...initialForm, identityIndex: 1 });
  page.home.edit(draft);
  page.home.changeNaturalText(event({}, '我是学生，2026年12月14日上午9点40分从同济大学嘉定校区去上海虹桥火车站。'));
  return page;
}

test('修改条件预填手动页，普通返回保留当前条件，空输入直接查询且不重发原话', async t => {
  const { home, stack, requests } = mountPages(t);
  home.edit({ ...formWithDeparture, destinationIndex: 4 });
  home.changeNaturalText(event({}, '原话不应在返回时重新提交'));
  home.submit();
  stack.at(-1).edit();
  assert.equal(home.data.homeView, 'manual');
  assert.equal(home.data.naturalText, '');
  assert.equal(home.data.form.time, '12:30');
  home.changeTime(event({ field: 'time' }, '09:50'));
  home.showView('home');
  home.onShow();
  assert.equal(home.data.homeView, 'home');
  assert.match(home.data.currentTrip.time, /09:50/);
  await home.sendNatural();
  assert.equal(requests.length, 2);
  assert.ok(requests.every(call => call.url.endsWith('/queries')));
  assert.equal(requests[1].data.conditions.departure_at, '2026-11-06T09:50:00+08:00');
  assert.equal(queryState.read().request.conditions.luggage, '行李箱');
  replyWithEmptyQuery(requests[1], 'no_match');
  await new Promise(setImmediate);
  assert.equal(requests.length, 2);
  assert.equal(stack.at(-1).data.journeyMode, false);
  assert.equal(queryState.read().response.overall_state, 'no_match');
});

test('两校区旧查询无匹配时补查校车并保留原方案页', async t => {
  const { home, requests, stack } = mountPages(t);
  home.edit({ ...formWithDeparture, destinationIndex: 3, departureIntent: 'now' });
  home.submit();
  const old = requests[0];
  const actualAt = '2026-12-18T09:30:15+08:00';
  old.success({ statusCode: 200, data: {
    query_id: old.data.query_id, request_revision: old.data.request_revision,
    result_id: 'R-school-supplement', overall_state: 'no_match',
    conditions: { ...old.data.conditions, departure_at: actualAt },
    field_issues: [], candidate_outcomes: [], ranking: { ranked: [], unranked: [], preferences_used: [] },
    sources: [], explanation: { state: 'not_requested' },
  } });
  await new Promise(setImmediate);
  assert.equal(requests.length, 2);
  const supplement = requests[1];
  assert.match(supplement.url, /journey-comparison$/);
  assert.equal(supplement.data.shuttle_only, true);
  assert.deepEqual(supplement.data.shuttle_types, ['fixed_shuttle', 'teacher_shuttle']);
  assert.equal(supplement.data.departure_at, actualAt);
  supplement.success({ statusCode: 200, data: {
    departure_at: '2026-12-18T09:30', groups: [{ kind: 'shuttle', state: 'results',
      plans: [{ id: 'school-trip', vehicle_type: 'fixed_shuttle', title: '同济定班车',
        arrive_at: '2026-12-18T10:56', duration_s: 5189, shuttle_at: '09:55', board_by: '2026-12-18T09:53',
        shuttle_timing: { access: { mode: 'walk', duration_s: 345 }, wait_s: 1155, ride_s: 3300,
          egress: { mode: 'walk', duration_s: 389 } },
        boarding: '广楼南侧', alighting: '四平校区西南门', legs: [] }],
    }],
  } });
  await new Promise(setImmediate);
  const results = stack.at(-1);
  assert.equal(results.data.journeyMode, false);
  const card = results.data.campusShuttles.plans[0];
  assert.equal(card.arrivalTime, '10:56');
  assert.equal(card.boardingDeadline, '09:53');
  assert.equal(card.duration_s, 5189);
  assert.deepEqual(card.durationParts, [{ value: 1, unit: '小时' }, { value: 26, unit: '分钟' }]);
  assert.equal(card.shuttleRideDuration, '55 分钟');
  assert.deepEqual(card.phases.map(phase => phase.duration), ['5 分钟 45 秒', '19 分钟 15 秒', '55 分钟', '6 分钟 29 秒']);
  results.toggleJourney(event({ id: 'school-trip' }));
  assert.equal(results.data.openJourneyId, 'school-trip');
});

test('手动高德选点和 AI 更新时间沿用同一新版结果，单组失败后仍能查看另一组', async t => {
  const { home, stack, requests } = mountPages(t);
  const poi = { id: 'sample-poi', place_id: null, name: '五角场', longitude: 121.514, latitude: 31.298,
    coordinate_system: 'GCJ-02', address: '上海市杨浦区' };
  home.openManual();
  home.pickOrigin(event({ index: 2 }));
  home.openPlaceSearch(event({ field: 'destination' }));
  home.changePlaceKeyword(event({}, '五角场'));
  const search = home.searchPlaces();
  assert.match(requests[0].url, /journey-places/);
  requests[0].success({ statusCode: 200, data: { places: [poi] } });
  await search;
  home.pickSearchResult(event({ index: 0 }));
  home.submit();
  assert.match(requests[1].url, /queries$/);
  assert.equal(requests[1].data.conditions.destination.name, '五角场');
  replyWithEmptyQuery(requests[1], 'out_of_scope');
  await new Promise(setImmediate);
  assert.match(requests[2].url, /journey-comparison$/);
  assert.equal(requests[2].data.departure_mode, 'now');
  assert.equal(requests[2].data.destination.name, '五角场');
  const response = {
    departure_at: '2026-12-18T07:30',
    groups: [
      { kind: 'public', state: 'results', plans: [{ id: 'bus', title: '合成地铁', duration_s: 3600,
        arrive_at: '2026-12-18T08:30', legs: [{ kind: '乘车', title: '上海地铁11号线(迪士尼方向)' }] }] },
      { kind: 'shuttle', state: 'unavailable', message: '校车资料暂不可用。', plans: [] },
    ],
  };
  requests[2].success({ statusCode: 200, data: response });
  await new Promise(setImmediate);
  const results = stack.at(-1);
  assert.deepEqual(results.data.journey.sections.map(group => [group.kind, group.state]),
    [['shuttle', 'unavailable'], ['public', 'results']]);
  const publicPlan = results.data.journey.sections[1].plans[0];
  assert.equal(publicPlan.arrivalTime, '08:30');
  assert.deepEqual(publicPlan.durationParts, [{ value: 1, unit: '小时' }]);
  assert.deepEqual(publicPlan.lines, [{ name: '11号线', kind: 'metro', color: 'metro-11', step: 0 }]);
  const retry = results.retry();
  assert.equal(requests[3].url, requests[1].url);
  assert.deepEqual(requests[3].data.conditions, requests[1].data.conditions);
  replyWithEmptyQuery(requests[3], 'out_of_scope');
  await new Promise(setImmediate);
  assert.equal(requests[4].url, requests[2].url);
  assert.deepEqual(requests[4].data, requests[2].data);
  requests[4].success({ statusCode: 200, data: response });
  await retry;
  assert.equal(requests.length, 5);
  results.edit();
  assert.equal(home.data.destinationName, '五角场');
  home.showView('home');
  home.changeNaturalText(event({}, '明天上午8点出发'));
  const pending = home.sendNatural();
  assert.equal(requests[5].data.known_conditions.destination.name, '五角场');
  await replyWithChanges(requests[5], { departure_date: '2026-12-18', departure_time: '08:00' });
  await pending;
  assert.equal(requests[6].url, requests[1].url);
  replyWithEmptyQuery(requests[6], 'out_of_scope');
  await new Promise(setImmediate);
  assert.equal(requests[7].url, requests[2].url);
  assert.equal(requests[7].data.destination.name, '五角场');
  assert.equal(requests[7].data.departure_at, '2026-12-18T08:00:00+08:00');
  assert.equal(stack.at(-1).data.journeyMode, true);
});

test('解除课表限制和新建查询均需确认，保留已导入课表，手填时刻不被清除', async t => {
  const { home, requests } = mountPages(t);
  const { draft } = courseInput.generate(courses, previous, target, { ...initialForm, identityIndex: 1 });
  home.setData({ courses, targetIndex: 2, previousIndex: 1 });
  home.edit(draft);
  assert.equal(home.data.courseActive, true);
  let modal;
  wx.showModal = options => { modal = options; };
  home.releaseCourse();
  modal.success({ confirm: false });
  assert.equal(home.data.form.time, draft.time);
  home.showView('manual');
  home.changeTime(event({ field: 'time' }, '11:20'));
  home.releaseCourse();
  modal.success({ confirm: true });
  assert.equal(home.data.homeView, 'manual');
  assert.equal(home.data.courseActive, false);
  assert.equal(home.data.courseReleased, false);
  assert.equal(home.data.form.time, '11:20');
  assert.equal(home.data.form.arrivalTime, '');
  assert.equal(home.data.form.destinationIndex, draft.destinationIndex);
  assert.equal(home.data.courses.length, courses.length);
  home.showView('home');
  home.edit(draft);
  home.releaseCourse();
  modal.success({ confirm: true });
  assert.equal(home.data.homeView, 'home');
  assert.equal(home.data.courseReleased, true);
  assert.match(home.data.currentTrip.time, /出发时间待补充/);
  assert.equal(home.data.form.time, '');
  assert.equal(home.data.form.courseLowerBound, '');
  assert.deepEqual(home.data.form.courseSources, {});
  assert.equal(home.data.form.originIndex, draft.originIndex);
  assert.equal(home.data.form.destinationIndex, draft.destinationIndex);
  assert.equal(home.data.form.identityIndex, 1);
  assert.equal(home.data.canReuse, false);
  await home.sendNatural();
  assert.match(home.data.naturalError, /请选择出发时间/);
  home.changeTime(event({ field: 'time' }, '10:10'));
  assert.equal(home.data.courseReleased, false);
  assert.equal(home.data.canReuse, true);
  assert.match(home.data.currentTrip.time, /10:10 出发/);
  assert.deepEqual(requests, []);
  home.confirmNewQuery();
  modal.success({ confirm: false });
  assert.equal(home.data.form.destinationIndex, draft.destinationIndex);
  home.confirmNewQuery();
  modal.success({ confirm: true });
  assert.equal(home.data.currentTrip, null);
  assert.equal(home.data.courses.length, courses.length);
  assert.equal(home.data.demoText, '');
});

test('解除课表限制后可以直接用一句话补充出发时间，原路线和手动到达期限不变', async t => {
  const { home, requests } = mountPages(t);
  const { draft } = courseInput.generate(courses, previous, target, { ...initialForm, identityIndex: 1 });
  home.edit(draft);
  home.changeTime(event({ field: 'arrivalTime' }, '13:45'));
  wx.showModal = options => options.success({ confirm: true });
  home.releaseCourse();
  assert.equal(home.data.form.arrivalTime, '13:45');
  assert.equal(home.data.homeView, 'home');
  assert.equal(requests.length, 0);
  home.changeNaturalText(event({}, '上午10点10分出发'));
  const pending = home.sendNatural();
  await replyWithChanges(requests[0], { departure_time: '10:10' });
  await pending;
  assert.equal(requests.length, 2);
  const { conditions } = requests[1].data;
  assert.equal(conditions.origin.place_id, places[draft.originIndex].place_id);
  assert.equal(conditions.destination.place_id, places[draft.destinationIndex].place_id);
  assert.equal(conditions.departure_at, '2026-11-06T10:10:00+08:00');
  assert.equal(conditions.latest_arrival_at, '2026-11-06T13:45:00+08:00');
  assert.equal(home.data.courseReleased, false);
});

test('出行助手区分改条件、方案试算及普通乘车问题，相对时间支持跨日', () => {
  const { changeIntent } = require('../domain/trip-change');
  const time = '2026-12-16T23:55:00+08:00';
  assert.equal(changeIntent('如果晚十分钟出发会怎么样？', time).target, '2026-12-17 00:05');
  assert.equal(changeIntent('提前半小时出发', time).target, '2026-12-16 23:25');
  assert.equal(changeIntent('改成教职工，优先少走路', time).trial, false);
  assert.equal(changeIntent('如果我改去四平路校区呢？', time).trial, true);
  for (const text of ['提前10分钟到站可以吗？', '学生票价多少？', '这趟车要提前预约吗？', '这趟车几点出发？', '我在哪换乘？']) {
    assert.equal(changeIntent(text, time), null, text);
  }
});

async function prepareAssistantEdit(t, form = {}) {
  const base = process.env.JIGO_DEMO_API_TEST_URL;
  const testPage = useExpress(t, base);
  const { home, stack, pending } = testPage;
  home.edit({ ...initialForm, originIndex: 2, destinationIndex: 4, departureOrigin: 'user',
    departureIntent: 'scheduled', identityIndex: 1, date: '2026-12-16', time: '09:40', ...form });
  home.submit();
  await Promise.all(pending);
  const results = stack.at(-1);
  results.openGuide(event({ id: results.data.view.plans[0].id }));
  await Promise.all(pending);
  const guide = stack.at(-1);
  guide.openAssistant();
  const parseCalls = [];
  const original = wx.request;
  wx.request = call => {
    if (call.url.endsWith('/ai/parse')) parseCalls.push(call);
    else original(call);
  };
  t.after(() => guide.onUnload());
  return { ...testPage, parseCalls, guide, results, original: queryState.read() };
}

const editHttp = { skip: !process.env.JIGO_DEMO_API_TEST_URL };
test('试算保留原攻略，取消不重查，确认用新查询复核时间、费用及最晚到达限制', editHttp, async t => {
  const { guide, requests, original, parseCalls, results, stack, suggestions } = await prepareAssistantEdit(t,
    { arrivalDate: '2026-12-16', arrivalTime: '14:00' });
  const queries = () => requests.filter(item => item.url.endsWith('/queries'));
  for (const action of ['keep', 'apply']) {
    const sent = guide.ask(event({ question: '晚 10 分钟出发会怎样？' }));
    const call = parseCalls.at(-1);
    assert.match(call.data.text, /2026-12-16 09:50/);
    await replyWithChanges(call, { departure_time: '09:50' });
    await sent;
    const last = guide.data.turns.at(-1);
    assert.equal(last.comparison.before.end, '11:27');
    assert.equal(last.comparison.after.end, '11:48');
    assert.match(last.comparison.detail, /10:27.*11号线/);
    assert.match(last.text, /晚 21 分钟/);
    assert.equal(queryState.read(), original);
    assert.equal(queryState.readForm().time, '09:40');
    const decide = event({ action, id: last.id });
    await Promise.all([guide.decideTrial(decide), guide.decideTrial(decide)]);
    if (action === 'keep') {
      assert.equal(queryState.read(), original);
      assert.equal(queries().length, 2);
    }
  }
  assert.equal(queries().length, 4);
  assert.equal(new Set(queries().map(item => item.data.query_id)).size, 4);
  assert.equal(queryState.readForm().time, '09:50');
  assert.equal(queryState.read().response.conditions.latest_arrival_at, '2026-12-16T14:00:00+08:00');
  assert.equal(stack.at(-1), results);
  assert.equal(suggestions.length, 2);
  assert.equal(guide.data.turns.at(-1).error, undefined);
});

test('确认时票价与试算不一致，展示变化并等用户再次确认', editHttp, async t => {
  const { guide, parseCalls, original } = await prepareAssistantEdit(t);
  const sent = guide.ask(event({ question: '晚 10 分钟出发会怎样？' }));
  await replyWithChanges(parseCalls.at(-1), { departure_time: '09:50' });
  await sent;
  const { id, candidate } = guide.tripTrial;
  // 模拟此前看到的价格比当前服务端返回的便宜 1 元。
  const previous = candidate.itinerary.total_fare_fen - 100;
  guide.tripTrial.candidate = { ...candidate, itinerary: { ...candidate.itinerary, total_fare_fen: previous } };
  const decide = event({ id, action: 'apply' });
  await guide.decideTrial(decide);
  assert.equal(queryState.read(), original);
  assert.equal(guide.data.trialId, id);
  assert.match(guide.data.turns.at(-1).text, /请重新确认/);
  assert.equal(guide.data.turns.at(-1).comparison.after.fare, '10 元');
  await guide.decideTrial(decide);
  assert.equal(queryState.readForm().time, '09:50');
});

test('助手直接改目的地、身份和偏好后只查一次，保留出发时间', editHttp, async t => {
  const { guide, parseCalls, requests, results, stack } = await prepareAssistantEdit(t);
  const sent = guide.ask(event({}, '改成教职工，去四平路校区，优先少走路'));
  await replyWithChanges(parseCalls[0], { destination: '同济大学四平路校区', identity_category: 'staff', preferences: ['walk_distance_m'] });
  await sent;
  assert.equal(stack.at(-1), results);
  assert.equal(requests.filter(call => call.url.endsWith('/queries')).length, 2);
  const { conditions } = queryState.read().response;
  assert.equal(conditions.identity_category, 'staff');
  assert.equal(conditions.destination.place_id, 'CAMPUS-SP');
  assert.deepEqual(conditions.preferences, ['walk_distance_m']);
  assert.match(conditions.departure_at, /T09:40/);
  assert.equal(guide.data.turns.at(-1).error, undefined);
});

test('课表冲突、关闭面板的迟到回包和失败响应不覆盖当前行程', editHttp, async t => {
  const { guide, parseCalls, requests, original } = await prepareAssistantEdit(t, {
    courseLowerBound: '2026-12-16T09:40:00+08:00', arrivalTime: '14:00', arrivalDate: '2026-12-16',
    courseSources: { latest_arrival_at: '下午课程' },
  });
  const first = guide.ask(event({}, '改成早上9点出发'));
  await replyWithChanges(parseCalls[0], { departure_time: '09:00' });
  await first;
  assert.equal(guide.data.turns.at(-1).course, true);
  const delayed = guide.ask(event({}, '改成10点出发'));
  guide.closeSheet();
  await replyWithChanges(parseCalls[1], { departure_time: '10:00' });
  await delayed;
  guide.openAssistant();
  const failed = guide.ask(event({}, '改成10点出发'));
  parseCalls[2].success({ statusCode: 502, data: { message: 'HTTP 502' } });
  await failed;
  assert.doesNotMatch(guide.data.turns.at(-1).error, /HTTP|502/);
  assert.equal(requests.filter(call => call.url.endsWith('/queries')).length, 1);
  assert.equal(queryState.read(), original);
});

test('底部导航第二项为班车，首页不再单独显示时刻表卡片', () => {
  const markup = readFileSync(require.resolve('../pages/query/index.wxml'), 'utf8');
  const tabs = markup.split('class="tabs">')[1].split('\n  </view>')[0];
  assert.deepEqual(Array.from(tabs.matchAll(/data-view="(\w+)"[^>]*>.*?<\/view>([^<]+)<\/button>/g),
    match => match.slice(1)), [['home', '首页'], ['shuttle', '班车'], ['schedule', '课表'], ['me', '我的']]);
  assert.doesNotMatch(markup, /shuttle-entry|url="\/pages\/shuttle-timetable\/index"/);
  assert.match(markup, /班车时刻表/);
});

test('进入班车才读取公开时刻表，切换四个栏目保留查询草稿、筛选和展开项', async t => {
  const { home, requests, stack } = mountPages(t);
  const select = view => home.openView(event({ view }));
  home.changeNaturalText(event({}, '从嘉定去虹桥'));
  home.edit({ identityIndex: 1, preferences: ['walk_distance_m'] });
  const before = queryState.readForm();
  assert.equal(requests.length, 0);
  const loading = select('shuttle');
  assert.equal(home.data.homeView, 'shuttle');
  assert.match(requests[0].url, /\/api\/v1\/shuttle-timetable$/);
  select('shuttle');
  assert.equal(requests.length, 1);
  const trip = { id: 'a', origin: '嘉定校区', destination: '四平路校区', type: 'fixed_shuttle',
    departure_start: '16:30', weekdays: [1, 2, 3, 4, 5], stops: [], exceptions: [] };
  const data = { trips: [trip, { ...trip, id: 'b', type: 'teacher_shuttle' },
    { ...trip, id: 'c', origin: trip.destination, destination: trip.origin }], rules: {} };
  requests[0].success({ statusCode: 200, data });
  await loading;
  home.changeDirection(event({}, home.data.directions.indexOf('嘉定校区 → 四平路校区')));
  home.changeType(event({}, 2));
  assert.deepEqual(home.data.trips.map(item => item.id), ['a']);
  home.toggleTrip(event({ id: 'a' }));
  for (const view of ['schedule', 'me', 'home', 'shuttle']) {
    select(view);
    assert.equal(home.data.homeView, view);
  }
  assert.equal(stack.length, 1);
  assert.equal(home.data.naturalText, '从嘉定去虹桥');
  assert.deepEqual(queryState.readForm(), before);
  assert.equal(requests.length, 1);
  assert.equal(home.data.openId, 'a');
  const refresh = home.refreshShuttle();
  requests[1].success({ statusCode: 200, data: { ...data, trips: [{ ...trip, departure_start: '16:40' }] } });
  await refresh;
  assert.equal(home.data.trips[0].timeLabel, '16:40');
  assert.equal(home.data.typeIndex, 2);
  assert.equal(home.data.shuttleRefreshing, false);
});

test('特殊安排按上海日期隐藏往期，查看往期合并同类日期并保留原始日历', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-18T01:00:00+08:00'));
  const { home, requests } = mountPages(t);
  const loading = home.openView(event({ view: 'shuttle' }));
  const exceptions = ['10-10', '10-07', '10-06', '09-20', '10-05', '10-04', '10-03', '10-02', '10-01']
    .map(d => ({ date: '2026-' + d, action: ['09-20', '10-10'].includes(d) ? 'run' : 'stop' }));
  const original = structuredClone(exceptions);
  const trip = { id: 'a', origin: '嘉定校区', destination: '四平路校区', type: 'teacher_shuttle',
    departure_start: '06:20', weekdays: [1, 2, 3, 4, 5], stops: [], exceptions, calendar_note: '9月20日按工作日运行。' };
  requests[0].success({ statusCode: 200, data: { trips: [trip, { ...trip, id: 'b', exceptions: [], calendar_note: '寒暑假另行通知。' }], rules: {} } });
  await loading;
  home.toggleTrip(event({ id: 'a' }));
  assert.equal(home.data.arrangements.hasPast, true);
  assert.deepEqual(home.data.arrangements.rows, []);
  let note;
  wx.showModal = options => { note = options.content; };
  home.showCalendarNote();
  assert.equal(note, trip.calendar_note);
  assert.equal(home.data.arrangements.showPast, false);
  home.togglePastArrangements();
  assert.deepEqual(home.data.arrangements.rows, [
    { action: 'run', dates: '9月20日、10月10日', label: '正常运行' },
    { action: 'stop', dates: '10月1日至7日', label: '停运' },
  ]);
  home.togglePastArrangements();
  assert.deepEqual(home.data.arrangements.rows, []);
  home.togglePastArrangements();
  home.toggleTrip(event({ id: 'b' }));
  assert.equal(home.data.arrangements.hasPast, false);
  assert.deepEqual(home.data.arrangements.rows, []);
  home.toggleTrip(event({ id: 'a' }));
  assert.equal(home.data.arrangements.showPast, false);
  assert.deepEqual(exceptions, original);
});

test('特殊安排保留当天，跨月、闰日、跨年可合并，间断或运行状态不同的日期不合并', () => {
  const { specialArrangements } = require('../pages/shuttle-timetable/timetable');
  const stop = date => ({ date, action: 'stop' });
  const trip = { exceptions: [
    stop('2028-02-27'), stop('2028-02-28'), stop('2028-02-29'), stop('2028-03-01'),
    { date: '2028-03-02', action: 'run' }, stop('2028-03-03'), stop('2028-03-05'),
    stop('2028-12-31'), stop('2029-01-01'), stop('2029-01-03'),
  ] };
  const current = specialArrangements(trip, '2028-02-28');
  assert.deepEqual(current.rows, [
    { action: 'stop', dates: '2月28日至3月1日、3月3日、3月5日、2028年12月31日至2029年1月1日、2029年1月3日', label: '停运' },
    { action: 'run', dates: '3月2日', label: '正常运行' },
  ]);
  assert.match(specialArrangements(trip, '2028-02-28', true).rows[0].dates, /^2月27日至3月1日/);
  assert.equal(specialArrangements(trip, '2028-02-27').hasPast, false);
});

test('上海跨日后重新进入班车或回到前台会更新已展开的特殊安排', async t => {
  let now = Date.parse('2026-12-18T15:59:59Z');
  t.mock.method(Date, 'now', () => now);
  const { home, requests } = mountPages(t);
  const loading = home.openView(event({ view: 'shuttle' }));
  const trip = { id: 'a', origin: '嘉定校区', destination: '四平路校区', type: 'teacher_shuttle',
    departure_start: '06:20', weekdays: [1], stops: [],
    exceptions: ['18', '19', '20'].map(day => ({ date: '2026-12-' + day, action: 'run' })) };
  requests[0].success({ statusCode: 200, data: { trips: [trip], rules: {} } });
  await loading;
  home.toggleTrip(event({ id: 'a' }));
  assert.equal(home.data.arrangements.rows[0].dates, '12月18日至20日');
  home.openView(event({ view: 'home' }));
  now += 1000;
  home.openView(event({ view: 'shuttle' }));
  assert.equal(home.data.arrangements.rows[0].dates, '12月19日至20日');
  home.togglePastArrangements();
  now += 86400000;
  home.onShow();
  assert.equal(home.data.arrangements.rows[0].dates, '12月20日');
  assert.equal(home.data.openId, 'a');
  assert.equal(requests.length, 1);
});

test('班车请求失败时不覆盖其他栏目，重新进入可重试', async t => {
  const { home, requests } = mountPages(t);
  const loading = home.openView(event({ view: 'shuttle' }));
  home.openView(event({ view: 'home' }));
  requests[0].fail({ errMsg: 'request:fail timeout' });
  await loading;
  assert.equal(home.data.homeView, 'home');
  assert.equal(home.data.error, '');
  assert.match(home.data.shuttleError, /超时/);
  const retry = home.openView(event({ view: 'shuttle' }));
  requests[1].success({ statusCode: 200, data: { trips: [], rules: {} } });
  await retry;
  assert.equal(home.data.shuttleError, '');
  assert.deepEqual(home.data.trips, []);
});

test('首页空输入不发送示例，切换我的和表单时保留输入草稿', async t => {
  const { home, requests } = mountPages(t);
  assert.equal(home.data.homeView, 'home');
  assert.equal(home.data.originLabel, '选择出发地');
  assert.equal(home.data.showTools, false);
  await home.sendNatural();
  assert.match(home.data.naturalError, /输入出行需求/);
  home.changeNaturalText(event({}, '从嘉定去虹桥'));
  home.openView(event({ view: 'me' }));
  assert.equal(home.data.homeView, 'me');
  home.openView(event({ view: 'home' }));
  home.openManual();
  assert.equal(home.data.homeView, 'manual');
  home.openView(event({ view: 'home' }));
  assert.equal(home.data.naturalText, '从嘉定去虹桥');
  assert.equal(requests.length, 0);
});

test('快捷目的地只预填表单，保留已选身份、时间、起点和偏好顺序', t => {
  const { home, requests, stack } = mountPages(t);
  home.openSheet(event({ sheet: 'identity' }));
  home.changeOption(event({ index: 2 }));
  home.closeSheet();
  home.openSheet(event({ sheet: 'preferences' }));
  home.togglePreference(event({ key: 'transfer_count' }));
  assert.equal(home.data.preferenceLabel, '少换乘');
  home.togglePreference(event({ key: 'walk_distance_m' }));
  home.closeSheet();
  home.chooseDestination(event({ id: 'HUB-HQ-RAIL' }));
  assert.equal(home.data.sheet, '');
  assert.equal(home.data.homeView, 'manual');
  assert.equal(home.data.originName, '同济大学嘉定校区');
  assert.equal(home.data.destinationName, '上海虹桥火车站');
  assert.equal(home.data.form.identityIndex, 2);
  assert.deepEqual(home.data.form.preferences, ['transfer_count', 'walk_distance_m']);
  home.edit({ originIndex: home.data.form.destinationIndex, departureIntent: 'scheduled', time: '10:15' });
  home.openView(event({ view: 'home' }));
  home.chooseDestination(event({ id: 'CAMPUS-SP' }));
  assert.equal(home.data.originName, '上海虹桥火车站');
  assert.equal(home.data.destinationName, '同济大学四平路校区');
  assert.equal(home.data.form.time, '10:15');
  assert.equal(stack.length, 1);
  assert.equal(requests.length, 0);
});

test('快捷入口与课表目的地冲突，取消保留原条件，确认才新建且不删除课表', t => {
  const { home, requests } = setupCourse(t);
  home.setData({ courses });
  const before = structuredClone(home.data.form);
  let respond;
  wx.showModal = ({ success }) => { respond = success; };
  const shortcut = event({ id: 'HUB-HQ-RAIL' });
  home.chooseDestination(shortcut);
  respond({ confirm: false });
  assert.deepEqual(queryState.readForm(), before);
  assert.equal(home.data.homeView, 'home');
  home.chooseDestination(shortcut);
  respond({ confirm: true });
  assert.equal(home.data.homeView, 'manual');
  assert.equal(home.data.destinationName, '上海虹桥火车站');
  assert.equal(home.data.form.arrivalTime, '');
  assert.equal(home.data.form.courseLowerBound, '');
  assert.deepEqual(home.data.courses, courses);
  assert.equal(requests.length, 0);
});

test('过期的换目的地确认不能覆盖后续修改，选择原目的地不丢课表来源', t => {
  const { home } = setupCourse(t);
  let respond;
  wx.showModal = ({ success }) => { respond = success; };
  home.chooseDestination(event({ id: 'HUB-HQ-RAIL' }));
  home.edit({ luggage: '背包' });
  respond({ confirm: true });
  assert.equal(home.data.form.luggage, '背包');
  const before = structuredClone(home.data.form);
  home.chooseDestination(event({ id: 'CAMPUS-SP' }));
  assert.equal(home.data.homeView, 'manual');
  assert.deepEqual(home.data.form, before);
});

test('课表和开发样例各自打开对应入口，重新查询恢复正式解析', t => {
  const { home, requests } = mountPages(t);
  home.openView(event({ view: 'course' }));
  assert.equal(home.data.homeView, 'course');
  home.openView(event({ view: 'me' }));
  home.toggleTools();
  home.loadNormal();
  assert.equal(home.data.homeView, 'manual');
  home.loadCourses(event({ sample: 'complete' }));
  assert.equal(home.data.homeView, 'course');
  home.enableNatural();
  assert.equal(home.data.homeView, 'home');
  assert.equal(home.data.naturalEnabled, true);
  home.newQuery();
  assert.equal(home.data.naturalEnabled, false);
  assert.equal(home.data.showTools, false);
  assert.ok(home.data.courses.length);
  assert.equal(requests.length, 0);
});

for (const action of ['cancel', 'keep', 'release']) {
  test('跨日新需求与原课表冲突，确认前不查询，选择 ' + action, async t => {
    const { home, requests } = setupCourse(t);
    const old = structuredClone(queryState.readForm());
    const sending = home.sendNatural();
    const parsed = await replyWithChanges(requests[0], newTrip);
    await sending;
    assert.equal(parsed.state, 'needs_input');
    assert.equal(parsed.query_request, null);
    assert.equal(parsed.clarification.code, 'course_conflict');
    assert.match(home.data.courseChoice.original.time, /2026-11-06.*14:00/);
    assert.match(home.data.courseChoice.proposed.route, /上海虹桥火车站/);
    assert.match(home.data.courseChoice.proposed.time, /2026-12-14 09:40/);
    assert.deepEqual(queryState.readForm(), old);
    await home.sendNatural();
    assert.equal(requests.length, 1);
    home.resolveCourseChoice(event({ action }));
    home.resolveCourseChoice(event({ action }));
    assert.equal(home.data.courseChoice, null);
    if (action !== 'release') assert.deepEqual(queryState.readForm(), old);
    if (action === 'cancel') {
      assert.equal(requests.length, 1);
      assert.match(home.data.naturalText, /虹桥/);
      return;
    }
    assert.equal(requests.length, 2);
    assert.match(requests[1].url, /\/queries$/);
    const { conditions, interaction_context: context } = requests[1].data;
    if (action === 'keep') {
      assert.equal(conditions.destination.place_id, 'CAMPUS-SP');
      assert.equal(conditions.latest_arrival_at, '2026-11-06T14:00:00+08:00');
      assert.equal(conditions.departure_mode, 'earliest');
    } else {
      assert.equal(conditions.destination.place_id, 'HUB-HQ-RAIL');
      assert.equal(conditions.departure_at, '2026-12-14T09:40:00+08:00');
      assert.equal(conditions.latest_arrival_at, undefined);
      assert.notEqual(conditions.departure_mode, 'earliest');
      assert.equal(Object.values(context.condition_origins).includes('course'), false);
      assert.equal(context.place_precision.destination, undefined);
      assert.equal(queryState.readForm().courseLowerBound, '');
      assert.deepEqual(queryState.readForm().courseSources, {});
    }
  });
}

test('解除课表后仅给新日期，补问时刻再查询，不套用旧下课钟点', async t => {
  const { home, requests } = setupCourse(t);
  home.changeNaturalText(event({}, '12月14日改去上海虹桥火车站'));
  const sending = home.sendNatural();
  await replyWithChanges(requests[0], { departure_date: newTrip.departure_date, destination: newTrip.destination });
  await sending;
  home.resolveCourseChoice(event({ action: 'release' }));
  assert.match(home.data.question, /出发时刻/);
  assert.equal(requests.length, 1);
  home.changeAnswer(event({}, '10:30出发'));
  const next = home.sendNatural();
  assert.equal(requests[1].data.query_id, requests[0].data.query_id);
  assert.equal(requests[1].data.known_conditions.latest_arrival_at, undefined);
  await replyWithChanges(requests[1], { departure_time: '10:30' });
  await next;
  assert.equal(requests[2].data.conditions.departure_at, '2026-12-14T10:30:00+08:00');
});

test('明确现在出发且清除旧时间时，确认后才改用服务端时间', async t => {
  const { home, requests } = setupCourse(t);
  home.changeNaturalText(event({}, '现在出发去虹桥火车站'));
  const sending = home.sendNatural();
  await replyWithChanges(requests[0], { destination: newTrip.destination }, {
    departure_intent: 'now', clear_fields: ['departure_date', 'departure_time'],
  });
  await sending;
  assert.equal(requests.length, 1);
  assert.equal(home.data.courseChoice.proposed.time, '现在出发');
  home.resolveCourseChoice(event({ action: 'release' }));
  assert.equal(requests[1].data.interaction_context.departure_intent, 'now');
  assert.equal(requests[1].data.conditions.departure_at, undefined);
  assert.equal(requests[1].data.conditions.latest_arrival_at, undefined);
});

test('只选下一节课时，晚于上课时间出发也要先确认', async t => {
  const { home, requests } = mountPages(t);
  home.edit(courseInput.generate(courses, null, target, formWithDeparture).draft);
  home.changeNaturalText(event({}, '改成下午三点出发'));
  const sending = home.sendNatural();
  await replyWithChanges(requests[0], { departure_time: '15:00' });
  await sending;
  assert.equal(requests.length, 1);
  assert.match(home.data.courseChoice.original.time, /14:00/);
  home.resolveCourseChoice(event({ action: 'release' }));
  assert.equal(requests[1].data.conditions.departure_at, '2026-11-06T15:00:00+08:00');
  assert.equal(requests[1].data.conditions.latest_arrival_at, undefined);
});

test('重复说明相同出发时间并修改偏好，保留课表而不重复确认', async t => {
  const { home, requests } = setupCourse(t);
  const sending = home.sendNatural();
  await replyWithChanges(requests[0], { departure_time: '09:40', preferences: ['walk_distance_m'] });
  await sending;
  assert.equal(home.data.courseChoice, null);
  assert.equal(requests[1].data.conditions.latest_arrival_at, '2026-11-06T14:00:00+08:00');
  assert.deepEqual(requests[1].data.conditions.preferences, ['walk_distance_m']);
});

test('普通查询时间倒置时只提示修改，真实服务异常时保留输入', async t => {
  const { home, requests } = mountPages(t);
  home.changeNaturalText(event({}, '九点四十出发，九点半前到达'));
  const sending = home.sendNatural();
  await replyWithChanges(requests[0], { ...newTrip, latest_arrival_time: '09:30' });
  await sending;
  assert.match(home.data.question, /最晚到达时间早于出发时间/);
  assert.equal(requests.length, 1);
  home.changeAnswer(event({}, '改成中午前到达'));
  const retry = home.sendNatural();
  requests[1].success({ statusCode: 502, data: { error_code: 'PARSE_UNAVAILABLE' } });
  await retry;
  assert.match(home.data.naturalError, /保留/);
  assert.doesNotMatch(home.data.naturalError, /HTTP/);
  assert.equal(home.data.answer, '改成中午前到达');
});

test('新建查询保留已导入课表，清除课次、旧条件与晚到的解析结果', async t => {
  const { home, requests } = setupCourse(t);
  home.loadCourses(event({ sample: 'complete' }));
  home.changeCourse(event({ field: 'previousIndex' }, 1));
  home.changeCourse(event({ field: 'targetIndex' }, 2));
  home.buildCoursePreview();
  const sending = home.sendNatural();
  home.newQuery();
  await replyWithChanges(requests[0], newTrip);
  await sending;
  assert.deepEqual(queryState.readForm(), initialForm);
  assert.equal(queryState.read(), null);
  assert.equal(home.data.courses.length, 2);
  assert.equal(home.data.previousIndex + home.data.targetIndex, 0);
  assert.equal(home.data.coursePreview, null);
  assert.equal(home.data.courseChoice, null);
  assert.equal(home.data.naturalText, '');
  assert.equal(requests.length, 1);
});

test('正式自然语言识别凭据样式后清空输入且不发送请求', async t => {
  const { home, requests } = mountPages(t);
  home.changeNaturalText(event({}, 'sk-' + 'z'.repeat(32)));
  assert.equal(home.data.naturalText, '');
  assert.match(home.data.naturalError, /包含访问凭据/);
  await home.sendNatural();
  assert.equal(requests.length, 0);
});

test('真机出发地面板同时提供授权定位和地点搜索，声明定位用途', () => {
  const manifest = require('../app.json');
  assert.ok(manifest.requiredPrivateInfos?.includes('getLocation'));
  const purpose = manifest.permission?.['scope.userLocation']?.desc;
  assert.ok(purpose?.trim() && purpose.length <= 30);
  const markup = readFileSync(require.resolve('../pages/query/index.wxml'), 'utf8');
  const origin = markup.split("sheet === 'origin'")[1].split("sheet === 'place-search'")[0];
  assert.match(origin, /bindtap="locateOrigin"/);
  assert.match(origin, /获取当前位置/);
  assert.match(origin, /bindtap="openPlaceSearch"/);
});

test('定位拒绝或失败后保留手选，旧回调和重复点击不会改写起点', t => {
  const { home, requests } = mountPages(t);
  home.loadNormal();
  home.edit({ departureIntent: 'now' });
  const calls = [];
  global.wx.getLocation = options => calls.push(options);
  home.locateOrigin();
  home.locateOrigin();
  assert.equal(calls.length, 1);
  assert.equal(home.data.locating, true);
  assert.equal(calls[0].type, 'gcj02');
  calls[0].fail({ errMsg: 'getLocation:fail auth deny' });
  assert.equal(home.data.locationStatus, 'denied');
  assert.equal(queryState.readForm().originIndex, normalForm().originIndex);

  home.locateOrigin();
  calls[1].success({ latitude: NaN, longitude: 121.21 });
  assert.equal(home.data.locationStatus, 'failed');

  const point = { latitude: 31.28, longitude: 121.21 };
  home.locateOrigin();
  home.changePlace(event({ field: 'originIndex' }, 3));
  home.locateOrigin();
  assert.equal(calls.length, 3);
  calls[2].success(point);
  assert.equal(queryState.readForm().originIndex, 2);
  assert.equal(home.data.locationStatus, '');
  assert.equal(home.data.locating, false);

  home.locateOrigin();
  calls[3].success(point);
  assert.equal(home.locationFix.index, 2);
  assert.equal(home.data.originLabel, '我的位置');
  assert.equal(home.data.usingLocation, true);
  assert.match(home.data.locationMessage, /同济大学嘉定校区.*直线约/);
  assert.doesNotMatch(home.data.locationMessage, /手动选择/);
  assert.equal(prepareConditions(queryState.readForm()).conditions.origin.place_id, places[2].place_id);
  assert.equal(requests.length, 0);
  home.newQuery();
  assert.equal(home.data.usingLocation, true);
  home.pickOrigin(event({ index: -1 }));
  assert.equal(home.locationFix, null);
  assert.equal(home.data.locationStatus, '');
  assert.equal(home.data.usingLocation, false);
});

test('手机定位自动收起面板，正式查询携带当前位置，AI 只接收收录地点，手选同一校区清除位置', async t => {
  const { home, requests } = mountPages(t);
  wx.getDeviceInfo = () => ({ platform: 'android' });
  wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'develop' } });
  home.onLoad();
  home.newQuery();
  const point = { latitude: 31.29274, longitude: 121.21416 };
  wx.getLocation = options => options.success(point);
  home.openSheet(event({ sheet: 'origin' }));
  home.locateOrigin();
  assert.equal(home.data.sheet, '');
  assert.equal(home.data.originLabel, '我的位置');
  assert.equal(home.data.originName, '同济大学嘉定校区');
  assert.match(home.data.locationMessage, /748 米/);
  assert.equal(home.data.naturalText, '');
  assert.match(home.data.demoText, /明天上午 9:40/);
  assert.equal(requests.length, 0);
  home.openSheet(event({ sheet: 'origin' }));
  home.closeSheet();
  assert.equal(home.data.usingLocation, true);
  const pending = home.sendNatural();
  const parse = requests.at(-1);
  assert.match(parse.url, /ai\/parse$/);
  assert.equal(parse.data.known_conditions.origin.place_id, 'CAMPUS-JD');
  assert.doesNotMatch(JSON.stringify([home.data, parse.data, home.locationFix]), /31\.29274/);
  parse.fail({ errMsg: 'request:fail timeout' });
  await pending;
  home.openSheet(event({ sheet: 'origin' }));
  home.pickOrigin(event({ index: 2 }));
  assert.equal(home.data.usingLocation, false);
  assert.equal(home.data.originLabel, '嘉定校区');
  assert.equal(home.locationFix, null);
  home.edit({ destinationIndex: 4 });
  home.locateOrigin();
  assert.equal(prepareConditions(queryState.readForm()).conditions.origin.latitude, point.latitude);
  home.submit();
  const sent = requests.at(-1);
  assert.match(sent.url, /queries$/);
  assert.deepEqual(sent.data.conditions.origin, { ...places[2], ...point, selection_source: 'authorized_location' });
  home.edit({ originIndex: 3 });
  assert.equal(home.data.usingLocation, false);
  assert.equal(home.data.originLabel, '四平路校区');
});

test('S8 选择目的地与身份续查保留定位，明确修改起点或指定时间清除实际位置', async t => {
  const { home, requests } = mountPages(t);
  const point = { latitude: 31.283, longitude: 121.215 };
  wx.getLocation = options => options.success(point);
  home.locateOrigin();
  home.changeNaturalText(event({}, '去上海虹桥火车站，我是学生'));
  const task = home.sendNatural();
  const parsed = requests.at(-1);
  assert.equal(parsed.data.known_conditions.origin.selection_source, 'manual');
  await replyWithChanges(parsed, { destination: '上海虹桥火车站', identity_category: 'student' });
  await task;
  assert.deepEqual(requests.at(-1).data.conditions.origin, { ...places[2], ...point, selection_source: 'authorized_location' });
  home.setData({ opening: false });
  home.edit({ departureIntent: 'scheduled', date: '2026-12-21', time: '10:00' });
  assert.equal(home.data.usingLocation, false);
  assert.equal(prepareConditions(queryState.readForm()).conditions.origin.selection_source, 'manual');
  home.edit({ departureIntent: 'now' });
  home.locateOrigin();
  home.changeNaturalText(event({}, '出发地改为同济大学嘉定校区'));
  const change = home.sendNatural();
  await replyWithChanges(requests.at(-1), { origin: '同济大学嘉定校区' });
  await change;
  assert.equal(requests.at(-1).data.conditions.origin.selection_source, 'manual');
});

test('S8 定位后的补问、重新定位失败、离页回调与课表起点按当前条件处理', async t => {
  const { home, requests } = mountPages(t);
  let locate;
  wx.getLocation = options => { locate = options; };
  home.locateOrigin();
  locate.success({ latitude: 31.283, longitude: 121.215 });
  home.changeNaturalText(event({}, '帮我查路线'));
  const first = home.sendNatural();
  await replyWithChanges(requests.at(-1), {});
  await first;
  assert.ok(home.data.question);
  assert.equal(home.data.usingLocation, true);
  const fix = queryState.readForm().locationFix;
  home.cancelNatural();
  home.edit({ destinationIndex: 4 });
  assert.equal(prepareConditions(queryState.readForm()).conditions.origin.latitude, fix.latitude);
  home.locateOrigin();
  locate.fail({ errMsg: 'getLocation:fail auth deny' });
  assert.equal(home.data.usingLocation, false);
  assert.equal(prepareConditions(queryState.readForm()).conditions.origin.selection_source, 'manual');
  home.locateOrigin();
  home.onHide();
  locate.success({ latitude: 31.283, longitude: 121.215 });
  assert.equal(home.data.usingLocation, false);
  home.locateOrigin();
  locate.success({ latitude: 31.284, longitude: 121.216 });
  assert.equal(prepareConditions(queryState.readForm()).conditions.origin.latitude, 31.284);
  const { draft } = courseInput.generate(courses, previous, target, queryState.readForm());
  home.edit(draft);
  assert.equal(home.data.usingLocation, false);
  assert.equal(prepareConditions(queryState.readForm()).conditions.origin.selection_source, 'manual');
});

test('远离收录点、与目的地相同、课表锁定起点时均不自动改写', t => {
  const { home } = mountPages(t);
  home.edit({ originIndex: 2, destinationIndex: 3 });
  wx.getLocation = options => options.success({ latitude: 31.31, longitude: 121.50 });
  home.locateOrigin();
  assert.match(home.data.locationMessage, /附近没有/);
  assert.equal(home.data.form.originIndex, 2);
  wx.getLocation = options => options.success(places[3]);
  home.locateOrigin();
  assert.match(home.data.locationMessage, /目的地相同/);
  assert.equal(home.data.form.originIndex, 2);
  home.edit({ courseSources: { origin: 'course' } });
  wx.getLocation = () => assert.fail('不应改写上一门课带入的起点');
  home.locateOrigin();
  assert.equal(home.data.locationStatus, 'blocked');
  assert.equal(home.data.form.originIndex, 2);
  assert.equal(home.data.usingLocation, false);
});
test('多乘车段地图只采用当前段的详情，并保留缺坐标时的地址', async t => {
  const { home, mount, requests } = mountPages(t);
  home.loadNormal();
  home.submit();
  const result = queryState.read();
  const guide = mount('/pages/guide/index');
  result.response = { result_id: 'R-MAP', result_access: { token: 'test-map' } };
  guide.setData({ guide: { itineraryId: 'I-MAP', planId: 'P-MAP', version: 'V-MAP' },
    liveGuide: { state: 'needs_selection', segment_options: [{ step_index: 2 }, { step_index: 4 }] },
  });
  const opened = [];
  global.wx.openLocation = options => { opened.push(options); options.success(); };

  await guide.openBoardingMap();
  assert.match(guide.data.mapError, /先选择/);
  guide.pickAskStep(event({ step: 2 }));
  const stale = guide.openBoardingMap();
  assert.match(requests.at(-1).url, /step_index=2/);
  const oldRequest = requests.at(-1);
  guide.pickAskStep(event({ step: 4 }));
  const current = guide.openBoardingMap();
  assert.match(requests.at(-1).url, /step_index=4/);
  const reply = (request, step_index, boarding_point) => request.success({ statusCode: 200, data: {
    itinerary_id: 'I-MAP', step_index, boarding_point, plan_id: 'P-MAP', version_id: 'V-MAP',
  } });
  const point = { name: '合成第二上车点', address: '合成地址',
    coordinates: { coordinate_system: 'GCJ-02', latitude: 31.28, longitude: 121.21 } };
  reply(oldRequest, 2, point);
  reply(requests.at(-1), 4, point);
  await Promise.all([stale, current]);
  assert.deepEqual(opened.map(item => item.name), [point.name]);
  assert.equal(guide.data.stepIndex, 4);
  guide.mapReturnContext = null;

  const failed = guide.openBoardingMap();
  reply(requests.at(-1), 4, { ...point, coordinates: null });
  await failed;
  assert.equal(opened.length, 1);
  assert.match(guide.data.mapError, /缺少可用/);
  assert.equal(guide.data.mapTarget.address, '合成地址');
});

test('正式课表覆盖单课缺项、双课确认和当前攻略追问', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, requests, pending } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.changeCourseJson(event({}, JSON.stringify([{ ...courses[1], start_time: '' }])));
  await home.importOfficialCourses(event({}));
  assert.ok(home.data.importIssues.some(issue => issue.includes('第 1 条 · 上课时间')));
  global.wx.chooseMessageFile = options => options.success({
    tempFiles: [{ path: 'mock-courses.json', name: 'courses.json', size: 1000 }],
  });
  global.wx.getFileSystemManager = () => ({ readFile(options) {
    assert.equal(options.encoding, 'utf8');
    options.success({ data: JSON.stringify(courses.map(course => ({ ...course, studentId: 'private' }))) });
  } });
  await home.importCourseFile();
  assert.equal(home.data.courseImportSource, '文件导入课次');
  assert.equal(requests.at(-1).data.courses[0].course_name, courses[0].course_name);
  assert.equal(Object.hasOwn(requests.at(-1).data.courses[0], 'studentId'), false);

  assert.equal(home.data.courseMode, 'official');
  assert.equal(home.data.courses.length, 2);
  assert.notEqual(home.data.courses[0].course_session_id, courses[0].course_session_id);
  assert.equal(JSON.stringify(home.data).includes('timetable_access'), false);

  home.changeCourse(event({ field: 'targetIndex' }, 2));
  queryState.edit({ ...initialForm, destinationIndex: -1, departureIntent: 'scheduled',
    date: '2026-11-06', time: '09:40', identityIndex: 1 });
  await home.buildCoursePreview();
  assert.equal(home.data.coursePreview.canQuery, false);
  assert.match(home.data.courseError, /出发地|起点/);
  assert.equal(home.courseDraft.form.arrivalTime, '14:00');
  queryState.edit({ originIndex: places.indexOf(campusPlaces['3']) });
  await home.buildCoursePreview();
  assert.equal(home.data.coursePreview.canQuery, true);
  assert.equal(home.courseDraft.request.conditions.departure_at.slice(11, 16), '09:40');
  assert.equal(home.courseDraft.request.conditions.destination.place_id, 'CAMPUS-SP');

  home.changeCourse(event({ field: 'previousIndex' }, 1));
  await home.buildCoursePreview();
  const approved = home.courseDraft.request;
  assert.equal(approved.conditions.departure_mode, 'earliest');
  assert.match(home.data.coursePreview.departure, /09:40/);
  assert.match(home.data.coursePreview.arrival, /14:00/);
  assert.equal(requests.filter(item => item.url.endsWith('/queries') || item.url.endsWith('/journey-comparison')).length, 0);
  home.applyCourse();
  await pending.at(-1);
  assert.deepEqual(requests.at(-1).data, { ...approved, include_access_routes: true });
  const results = stack.at(-1);
  assert.deepEqual(results.data.view.plans.map(item => item.arrival), ['11:00', '11:31', '11:42', '13:15']);
  results.openGuide(event({ id: results.data.view.plans[0].id }));
  await Promise.all(pending.slice(-2));
  const guide = stack.at(-1);
  await guide.ask(event({ question: '在哪上车？' }));
  assert.equal(guide.data.answer.mode, 'template');
  assert.match(guide.data.answer.text, /F楼南侧|F 楼南侧/);
  assert.ok(guide.data.answer.sources.length);
  await guide.ask(event({ question: '要预约吗？' }));
  assert.match(guide.data.answer.text, /同济大学移动门户/);
  let mapTarget;
  global.wx.openLocation = options => { mapTarget = options; options.success(); };
  const currentAnswer = guide.data.answer;
  await guide.openBoardingMap();
  assert.equal(mapTarget.name, guide.data.liveGuide.boarding_point.name);
  assert.equal(mapTarget.latitude, guide.data.liveGuide.boarding_point.coordinates.latitude);
  assert.equal(mapTarget.longitude, guide.data.liveGuide.boarding_point.coordinates.longitude);
  guide.onShow();
  assert.equal(guide.data.answer, currentAnswer);
  global.wx.openLocation = options => options.fail();
  await guide.openBoardingMap();
  assert.match(guide.data.mapError, /查看文字攻略/);
  assert.equal(guide.data.answer, currentAnswer);
  assert.equal(requests.filter(item => item.url.endsWith('/queries')).length, 1);
  guide.back();
  results.edit();
  home.timetable = { ...home.timetable, timetable_id: 'expired-acceptance-case' };
  await home.buildCoursePreview();
  assert.match(home.data.courseError, /重新导入/);
  assert.equal(home.data.courses.length, 0);
});

test('课表未填身份先显示公共交通，补身份只重查一次，保留课表和偏好', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, requests, suggestions, pending } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.edit({ preferences: ['duration_s'], luggage: '行李箱' });
  await home.importOfficialCourses(event({ sample: 'complete' }));
  home.changeCourse(event({ field: 'previousIndex' }, 1));
  home.changeCourse(event({ field: 'targetIndex' }, 2));
  await home.buildCoursePreview();
  assert.ok(home.data.coursePreview.canQuery);
  home.applyCourse();
  await pending.at(-1);
  const results = stack.at(-1);
  const before = requests.at(-1).data;
  const view = results.data.view;
  assert.equal(view.chooseIdentity, true);
  assert.equal(view.canRetry, false);
  assert.deepEqual(view.plans.map(p => p.name), ['北安跨线（社会公交大站车）', '步行至昌吉东路 → 地铁11号线 → 地铁10号线']);
  const choose = identity => results.chooseIdentity(event({ identity, resultId: view.resultId }));
  assert.equal(choose('unknown'), undefined);
  const query = choose('student');
  assert.equal(choose('staff'), undefined);
  await query;
  assert.equal(choose('staff'), undefined);
  assert.equal(requests.filter(item => item.url.endsWith('/queries')).length, 2);
  const after = requests.at(-1).data;
  assert.notEqual(before.query_id, after.query_id);
  assert.ok(after.request_revision > before.request_revision);
  assert.deepEqual(after.conditions, { ...before.conditions, identity_category: 'student' });
  assert.deepEqual(after.interaction_context, { ...before.interaction_context,
    condition_origins: { ...before.interaction_context.condition_origins, identity_category: 'user' } });
  assert.equal(results.data.view.chooseIdentity, false);
  assert.deepEqual(results.data.view.plans.map(p => p.arrival), ['11:00', '11:31', '11:42', '13:15']);
  assert.equal(suggestions.length, 2);
  assert.deepEqual(suggestions.map(item => item.data.query_id), [before.query_id, after.query_id]);
  assert.equal(Object.hasOwn(suggestions.at(-1).data, 'itinerary_id'), false);
  const teacher = results.data.view.plans[0];
  assert.deepEqual([teacher.name, teacher.fare, teacher.reservation], ['嘉定—四平教师班车', '5 元', '需提前预约']);
  results.edit();
  assert.equal(home.data.form.identityIndex, 1);
  assert.equal(home.data.form.courseLowerBound, before.conditions.departure_at);
  home.newQuery();
  assert.equal(home.data.form.identityIndex, 0);
});

test('C5 有可行路线时折叠受阻项，全部受阻时展开，比较基准为用户的截止时间', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, pending, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  const date = '2026-12-16';
  home.edit({ ...formWithDeparture, date, time: '09:40', destinationIndex: 3, luggage: '', preferences: [],
    arrivalDate: date, arrivalTime: '11:05' });
  home.submit();
  await pending.at(-1);
  const page = stack.at(-1);
  assert.deepEqual(page.data.view.plans.map(p => p.arrival), ['11:00']);
  assert.equal(page.data.diagnosesExpanded, false);
  assert.equal(page.data.diagnosisSummary, '另有 3 条路线无法在 11:05 前到达');
  page.toggleDiagnoses();
  page.onShow();
  assert.equal(page.data.diagnosesExpanded, true);
  assert.deepEqual(page.data.diagnoses.map(d => [d.deadline, d.earliest, d.delay, d.advance, d.suggested]).sort(), [
    ['11:05', '11:31', '26 分钟', '50 分钟', '08:50'],
    ['11:05', '11:42', '37 分钟', '47 分钟', '08:53'],
    ['11:05', '13:15', '2 小时 10 分钟', '3 小时 16 分钟', '06:24'],
  ]);
  assert.equal(requests.filter(r => r.url.endsWith('/api/v1/queries')).length, 1);
  assert.equal(queryState.readForm().time, '09:40');
  page.edit();
  home.edit({ arrivalTime: '10:05' });
  home.submit();
  await pending.at(-1);
  assert.equal(stack.at(-1).data.view.plans.length, 0);
  assert.equal(stack.at(-1).data.diagnoses.length, 4);
  assert.equal(stack.at(-1).data.diagnosesExpanded, true);
});

test('公共交通赶不上时，结果页补选教职工查校车，沿用最晚到达时间', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, pending } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.edit({ ...formWithDeparture, time: '09:40', identityIndex: 0, destinationIndex: 3,
    arrivalDate: '2026-11-06', arrivalTime: '11:05' });
  home.submit();
  await pending.at(-1);
  const page = stack.at(-1);
  assert.equal(page.data.view.status, 'needs_input');
  assert.ok(page.data.view.chooseIdentity);
  await page.chooseIdentity(event({ identity: 'staff', resultId: page.data.view.resultId }));
  const view = page.data.view;
  assert.match(view.arrivalLimit, /11:05/);
  assert.equal(view.identity, '教职工');
  assert.deepEqual(view.plans.map(p => [p.name, p.fare, p.reservation]), [['嘉定—四平教师班车', '2 元', '无需预约']]);
});

test('仅主动记住时保存身份，一句话明确的本次身份优先，清除后不再带入', async t => {
  const { home, requests, stack } = mountPages(t);
  const storage = new Map();
  wx.getStorageSync = key => storage.get(key);
  wx.setStorageSync = (key, value) => storage.set(key, value);
  wx.removeStorageSync = key => storage.delete(key);
  home.changeOption(event({ index: 1 }));
  assert.equal(storage.size, 0);
  home.rememberIdentity(event({}, true));
  assert.deepEqual([...storage.values()], ['student']);
  assert.equal(createQueryState().readForm().identityIndex, 1);
  home.newQuery();
  home.changeNaturalText(event({}, '我是教职工，明早9点40分从嘉定校区去虹桥火车站'));
  const sent = home.sendNatural();
  assert.equal(requests[0].data.known_conditions.identity_category, 'student');
  await replyWithChanges(requests[0], { ...newTrip, identity_category: 'staff' });
  await sent;
  assert.equal(requests[1].data.conditions.identity_category, 'staff');
  stack.at(-1).edit();
  assert.equal(home.data.form.identityIndex, 2);
  assert.equal(home.data.defaultIdentity, 1);
  home.newQuery();
  assert.equal(home.data.form.identityIndex, 1);
  home.changeOption(event({ index: 0 }));
  home.onShow();
  assert.equal(home.data.form.identityIndex, 0);
  home.changeOption(event({ index: 2 }));
  home.rememberIdentity(event({}, true));
  assert.deepEqual([...storage.values()], ['staff']);
  home.rememberIdentity(event({}, false));
  assert.equal(storage.size, 0);
  assert.equal(home.data.form.identityIndex, 2);
  home.newQuery();
  assert.equal(home.data.form.identityIndex, 0);
  wx.getStorageSync = () => 'invalid';
  wx.setStorageSync = () => { throw new Error('storage full'); };
  home.changeOption(event({ index: 1 }));
  home.rememberIdentity(event({}, true));
  assert.equal(home.data.defaultIdentity, 0);
  assert.match(home.data.identityError, /未能更新/);
  assert.equal(home.data.form.identityIndex, 1);
});

test('普通地点选择隐藏合成起终点，展开测试工具不改变已经选定的真实地点', t => {
  const { home } = mountPages(t);
  assert.equal(home.data.showTools, false);
  assert.deepEqual(home.data.placeOptions.map(p => p.name),
    ['请选择', '同济大学嘉定校区', '同济大学四平路校区', '上海虹桥火车站']);
  home.changePlace(event({ field: 'originIndex' }, 1));
  home.changePlace(event({ field: 'destinationIndex' }, 3));
  for (const expected of [true, false]) {
    home.toggleTools();
    assert.equal(home.data.showTools, expected);
    assert.equal(home.data.placeOptions[home.data.originPicker].name, '同济大学嘉定校区');
    assert.equal(home.data.placeOptions[home.data.destinationPicker].name, '上海虹桥火车站');
  }
  assert.equal(prepareConditions(home.data.form).conditions.destination.place_id, 'HUB-HQ-RAIL');
});

test('虹桥三条换乘攻略显示同版本站名和发车时间，保留全部乘车段下标', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, pending } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.edit({ ...initialForm, originIndex: 2, destinationIndex: 4, identityIndex: 1,
    departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-14', time: '09:40' });
  home.submit();
  await pending[0];
  const results = stack.at(-1);
  const { plans } = results.data.view;
  assert.deepEqual(plans.map(p => p.arrival), ['11:27', '11:33', '11:48']);
  assert.match(plans[0].name, /嘉定DZ1线.*14号线.*2号线/);
  assert.match(plans[0].boarding, /09:50.*友园7号楼旁（嘉三路）/);
  assert.match(plans[1].name, /昌吉东路.*11号线.*2号线/);
  assert.match(plans[1].boarding, /10:15.*昌吉东路/);
  assert.match(plans[2].name, /11号线短驳车/);
  for (const plan of plans) {
    results.openGuide(event({ id: plan.id }));
    await Promise.all(pending.slice(-2));
    const { guide, liveGuide } = stack.at(-1).data;
    assert.equal(guide.name, plan.name);
    assert.equal(guide.boardingNote, '');
    const viaChangji = plan.planId === 'P-JD-HQ-CJDL-METRO';
    assert.equal(guide.steps.length, viaChangji ? 7 : 10);
    assert.ok(guide.steps.some(step => step.sameStation));
    for (const step of guide.steps) {
      assert.doesNotMatch([step.from, step.to, step.title].join(' '), /STOP-|METRO-|LEG-|站名未提供/);
    }
    assert.equal(liveGuide.segment_options.length, viaChangji ? 2 : 3);
    for (const segment of liveGuide.segment_options) {
      const ride = guide.steps[segment.step_index];
      assert.ok(ride.ride);
      assert.equal(segment.from_name, ride.from);
      assert.equal(segment.line_name, ride.title);
    }
    stack.at(-1).back();
  }
  const context = queryState.read();
  const last = context.selection.candidate;
  const labels = context.response.plan_display[last.plan_id];
  labels.version_id = 'other-version';
  const { guideView } = require('../domain/presentation');
  assert.equal(guideView(context).steps[0].to, '站名未提供');
});

test('出行助手逐轮展示短驳车问答，按需展开来源，地铁和短驳车的对话相互独立', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, pending, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.edit({ ...initialForm, originIndex: 2, destinationIndex: 4, identityIndex: 1,
    departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-16', time: '09:40' });
  home.submit();
  await pending[0];
  const results = stack.at(-1);
  results.openGuide(event({ id: results.data.view.plans.find(p => p.planId === 'P-JD-HQ-L11-METRO').id }));
  await Promise.all(pending.slice(-2));
  const page = stack.at(-1);
  page.openAssistant();
  const data = page.data;
  assert.equal(data.pickingSegment, false);
  assert.equal(data.segment, null);
  page.toggleSegmentPicker();
  assert.equal(data.pickingSegment, true);
  const [bus, metro] = data.liveGuide.segment_options;
  page.pickAskStep(event({ step: bus.step_index }));
  assert.equal(data.segment.label, '11号线短驳车');
  page.typeQuestion(event({}, '这趟车中途会停靠哪几个地方？'));
  const reply = page.ask(event({}));
  assert.equal(data.turns[0].pending, true);
  assert.equal(data.questionText, '');
  await page.ask(event({ question: '要预约吗？' }));
  await reply;
  assert.equal(requests.filter(r => r.url.endsWith('/guide-answers')).length, 1);
  const answer = data.turns[0];
  assert.match(answer.text, /仰望星空.*学校大门口.*招手即停/);
  assert.ok(answer.sources.some(s => s.title.includes('招手点')));
  assert.ok(!data.prompts.includes('中间站有哪些？'));
  assert.equal(data.expandedTurn, '');
  page.toggleAnswerSources(event({ id: answer.id }));
  assert.equal(data.expandedTurn, answer.id);
  page.toggleAnswerSources(event({ id: answer.id }));
  assert.equal(data.expandedTurn, '');
  await page.ask(event({ question: '要预约吗？' }));
  assert.equal(data.turns.length, 2);
  assert.match(data.turns[1].text, /无需预约/);
  page.typeQuestion(event({}, '下一问'));
  page.toggleSegmentPicker();
  page.pickAskStep(event({ step: metro.step_index }));
  assert.equal(data.segment.label, '地铁11号线');
  assert.equal(data.turns.length, 0);
  assert.equal(data.questionText, '');
  await page.ask(event({ question: '中间站有哪些？' }));
  assert.match(data.turns[0].text, /昌吉东路/);
  assert.doesNotMatch(data.turns[0].text, /仰望星空/);
  page.pickAskStep(event({ step: bus.step_index }));
  page.closeSheet();
  page.openAssistant();
  assert.equal(data.turns.length, 2);
  assert.equal(data.questionText, '下一问');
  assert.equal(data.turns[0].text, answer.text);
  page.closeSheet();
  page.switchPlan(event({ id: results.data.view.plans[0].id }));
  await Promise.all(pending.slice(-2));
  assert.equal(data.turns.length, 0);
  assert.equal(data.questionText, '');
  assert.equal(data.stepIndex, null);
});

test('多段攻略直接提问，歧义选段后原题续答，站序、跨段和费用使用当前行程', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, pending, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.edit({ ...initialForm, originIndex: 2, destinationIndex: 4, identityIndex: 1,
    departureIntent: 'scheduled', departureOrigin: 'user', date: '2026-12-16', time: '09:40' });
  home.submit();
  await pending[0];
  const results = stack.at(-1);
  results.openGuide(event({ id: results.data.view.plans.find(p => p.planId === 'P-JD-HQ-L11-METRO').id }));
  await Promise.all(pending.slice(-2));
  const page = stack.at(-1);
  page.openAssistant();
  const { data } = page;
  assert.equal(data.pickingSegment, false);
  assert.ok(data.prompts.length);
  const ask = question => page.ask(event({ question }));
  await ask('在哪一站下车？');
  assert.equal(data.turns[0].choices.length, 3);
  const [bus] = data.turns[0].choices;
  await page.ask(event({ retry: data.turns[0].id, choice: bus.step_index }));
  assert.equal(data.turns.length, 1);
  assert.match(data.turns[0].text, /汽车城/);
  assert.equal(data.turns[0].question, '在哪一站下车？');
  assert.equal(requests.at(-1).data.step_index, bus.step_index);
  await ask('地铁在哪一站下车？');
  assert.equal(data.turns.at(-1).choices.length, 2);
  page.typeQuestion(event({}, '地铁11号线'));
  await page.ask(event({}));
  assert.equal(data.turns.length, 2);
  assert.equal(data.turns.at(-1).question, '地铁在哪一站下车？');
  assert.equal(data.answer.routeLabel, '地铁11号线');
  assert.equal(data.questionText, '');
  await ask('短驳车中途会停哪些地方？');
  assert.match(data.answer.text, /仰望星空.*学校大门口/);
  assert.equal(requests.at(-1).data.step_index, undefined);
  const prior = data.answer.operation;
  await ask('那第二个地方叫什么？');
  assert.equal(requests.at(-1).data.previous_operation_id, prior);
  assert.match(data.answer.text, /第 2 个招手点是学校大门口/);
  assert.doesNotMatch(data.answer.text, /仰望星空/);
  await ask('要预约吗？');
  assert.match(data.answer.text, /无需预约/);
  await ask('地铁11号线中间站有哪些？');
  assert.match(data.answer.text, /昌吉东路/);
  assert.doesNotMatch(data.answer.text, /仰望星空/);
  await ask('地铁2号线呢？');
  assert.equal(data.answer.routeLabel, '地铁2号线');
  assert.doesNotMatch(data.answer.text, /昌吉东路/);
  await ask('全程换乘几次，多少钱？');
  assert.match(data.answer.text, /换乘 2 次.*10 元/);
  await ask('如果我错过班车怎么办？');
  assert.equal(data.answer.edit, true);
  const count = data.turns.length;
  await ask('学号TEST12345，在哪上？');
  assert.match(data.answerError, /个人信息/);
  assert.equal(data.turns.length, count);
  assert.equal(requests.filter(r => r.url.endsWith('/queries')).length, 1);
});

async function mountQuestionGuide(t) {
  const { mount, requests } = mountPages(t);
  const normal = require('../fixtures/normal');
  queryState.edit(normalForm());
  const { request } = queryState.start();
  const response = structuredClone(normal.response);
  response.query_id = request.query_id;
  response.request_revision = request.request_revision;
  response.result_access = { token: 'synthetic-guide-test' };
  for (const item of response.candidate_outcomes) {
    if (item.itinerary) item.itinerary.query_id = request.query_id;
  }
  assert.ok(queryState.complete(request, response));
  const itineraryId = response.ranking.ranked[0];
  queryState.select(itineraryId);
  const guide = mount('/pages/guide/index');
  requests[0].success({ statusCode: 200, data: {
    state: 'needs_selection', itinerary_id: itineraryId, segment_options: [{ step_index: 2 }, { step_index: 5 }],
  } });
  await Promise.resolve();
  guide.pickAskStep(event({ step: 2 }));
  return { guide, requests, response };
}

test('攻略切换乘车段后丢弃旧回答', async t => {
  const { guide, requests, response } = await mountQuestionGuide(t);
  const awaiting = guide.ask(event({ question: '在哪上车？' }));
  const old = requests[2];
  guide.pickAskStep(event({ step: 5 }));
  old.success({ statusCode: 200, data: {
    ...old.data, result_id: response.result_id, plan_id: guide.data.guide.planId,
    version_id: guide.data.guide.version, text: '旧乘车段回答',
  } });
  await awaiting;
  assert.equal(guide.data.answer, null);
  assert.equal(guide.data.stepIndex, 5);
  assert.equal(guide.data.asking, false);
  assert.deepEqual(guide.data.turns, []);
  guide.pickAskStep(event({ step: 2 }));
  assert.equal(guide.data.turns.length, 1);
  assert.ok(guide.data.turns[0].error);
  assert.ok(!guide.data.turns[0].text);
});

test('出行助手保留失败问题，原位重试，拒收错误关联和无效结果', async t => {
  const { guide, requests, response } = await mountQuestionGuide(t);
  guide.openAssistant();
  guide.typeQuestion(event({}, '要预约吗？'));
  const first = guide.ask(event({}));
  const original = requests.at(-1);
  original.fail({ errMsg: 'timeout' });
  await first;
  const id = guide.data.turns[0].id;
  assert.ok(guide.data.turns[0].error);
  const retry = guide.ask(event({ retry: id }));
  const current = requests.at(-1);
  assert.notEqual(current.data.guide_operation_id, original.data.guide_operation_id);
  assert.equal(current.data.question, original.data.question);
  const success = { result_id: response.result_id, plan_id: guide.data.guide.planId,
    version_id: guide.data.guide.version, text: '无需预约。', answer_mode: 'model_assisted' };
  current.success({ statusCode: 200, data: { ...current.data, ...success } });
  await retry;
  assert.equal(guide.data.turns.length, 1);
  assert.equal(guide.data.turns[0].mode, 'model_assisted');
  assert.equal(guide.data.turns[0].error, undefined);
  const second = guide.ask(event({ question: '在哪下车？' }));
  const wrongStep = requests.at(-1);
  wrongStep.success({ statusCode: 200, data: { ...wrongStep.data, ...success, step_index: 5 } });
  await second;
  assert.ok(guide.data.turns[1].error);
  const again = guide.ask(event({ retry: guide.data.turns[1].id }));
  requests.at(-1).success({ statusCode: 410, data: { error_code: 'RESULT_EXPIRED' } });
  await again;
  assert.ok(guide.data.turns[1].expired);
  assert.equal(guide.data.turns.length, 2);
  assert.equal(guide.data.detailExpired, true);
  const count = requests.length;
  await guide.ask(event({ question: '要预约吗？' }));
  assert.equal(requests.length, count);
});

test('出行助手拦截空白与凭据，键盘关闭恢复窗口，返回同一攻略保留草稿', async t => {
  const { guide, requests } = await mountQuestionGuide(t);
  guide.openAssistant();
  const count = requests.length;
  guide.typeQuestion(event({}, '   '));
  assert.equal(guide.data.canSend, false);
  await guide.ask(event({}));
  guide.typeQuestion(event({}, 'Bearer ' + 'x'.repeat(24)));
  await guide.ask(event({}));
  assert.equal(guide.data.questionText, '');
  assert.equal(guide.data.turns.length, 0);
  assert.equal(requests.length, count);
  guide.typeQuestion(event({}, '在哪下车？'));
  guide.resizeChat({ detail: { height: 300 } });
  assert.equal(guide.data.keyboardHeight, 300);
  guide.resizeChat({ type: 'blur' });
  assert.equal(guide.data.keyboardHeight, 0);
  guide.onHide();
  guide.onShow();
  assert.equal(guide.data.panel, 'ask');
  assert.equal(guide.data.questionText, '在哪下车？');
});

test('正式试算取消保持原结果，采纳后以新关联执行并更新结果', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { mount, requests, pending } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  const deadline = require('../../query-design/data/expected/02-deadline-diagnosis-trial.json');
  const base = structuredClone(deadline.variants.partial_blocked_1215_to_1430.request.conditions);
  const date = new Date(Date.now() + 8 * 3600000);
  date.setUTCDate(date.getUTCDate() + 1);
  while (date.getUTCDay() !== 5) date.setUTCDate(date.getUTCDate() + 1);
  const friday = date.toISOString().slice(0, 10);
  const conditions = { ...base, departure_mode: 'fixed',
    departure_at: friday + base.departure_at.slice(10), latest_arrival_at: friday + base.latest_arrival_at.slice(10) };
  const { request } = queryState.start('', { conditions, interaction_context: { departure_intent: 'scheduled' } });
  const results = mount('/pages/results/index');
  await pending[0];
  const original = queryState.read().response;
  const item = results.data.diagnoses.find(item => item.canApply);
  assert.ok(item, JSON.stringify(results.data.diagnoses));
  assert.equal(results.data.diagnosesExpanded, !results.data.view.plans.length);
  assert.ok(item.deadline && item.advance);
  assert.ok(item.delay && item.evidence && item.trialTrips);
  assert.match(item.evidence, /\d\d:\d\d.*班车/);
  assert.match(item.trialTrips, /12:15.*班车/);
  assert.doesNotMatch([item.leg, item.evidence, item.trialTrips].join(' '), /LEG-|JD-SP-/);
  const queryRequests = () => requests.filter(r => r.url.endsWith('/api/v1/queries'));
  wx.showModal = options => { options.success({ confirm: false }); options.complete(); };
  results.confirmAdjustment(event({ id: item.id }));
  assert.equal(queryRequests().length, 1);
  wx.showModal = options => { options.success({ confirm: true }); options.complete(); };
  results.confirmAdjustment(event({ id: item.id }));
  await pending.at(-1);
  assert.equal(queryRequests().length, 2);
  assert.equal(queryRequests()[1].data.adjustment_selection.result_id, original.result_id);
  assert.notEqual(queryRequests()[1].data.query_id, request.query_id);
  assert.ok(queryRequests()[1].data.request_revision > request.request_revision);
  assert.equal(queryState.read().response.adjustment_confirmation.applied, true);
  assert.match(results.data.adjustmentMessage, /已采纳/);
});

test('隔离库发布前后验证原攻略、反馈和版本变化', {
  skip: !process.env.JIGO_PUBLISH_API_URL || !process.env.JIGO_PUBLISH_ADMIN_URL,
}, async t => {
  const api = process.env.JIGO_PUBLISH_API_URL;
  const admin = process.env.JIGO_PUBLISH_ADMIN_URL;
  const { mount, stack, pending } = useExpress(t, api);
  async function call(base, path, method = 'GET', body) {
    const reply = await fetch(base + path, {
      method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await reply.json();
    assert.ok(reply.ok, path + ' HTTP ' + reply.status + ' ' + (data.message || data.state || ''));
    return data;
  }
  const sample = require('../../query-design/data/expected/04-publish-version-update.json');
  const plan = sample.published_change_patch.target_plan_id;
  const oldVersion = 'V-JD-SP-SHUTTLE-1';
  const newVersion = 'V-JD-SP-SHUTTLE-2';
  const conditions = sample.shared_query_conditions;
  const query = (label, input = conditions) => call(api, '/api/v1/queries', 'POST', {
    query_id: 'Q-PUBLISH-' + label, request_revision: 1, conditions: input,
  });
  const candidate = result => result.candidate_outcomes.find(item => item.plan_id === plan);
  assert.equal(candidate(await query('before')).state, 'ineligible');
  queryState.start('', { conditions: { ...conditions, departure_at: conditions.departure_at.replace('T16:26:', 'T16:20:') },
    interaction_context: { departure_intent: 'scheduled' } });
  const results = mount('/pages/results/index');
  await pending[0];
  const original = queryState.read().response;
  assert.equal(candidate(original).version_id, oldVersion);
  assert.deepEqual(candidate(original).itinerary.selected_trips, ['JD-SP-DB-1630']);
  results.openGuide(event({ id: candidate(original).itinerary.itinerary_id }));
  await Promise.all(pending.slice(-2));
  const guide = stack.at(-1);
  assert.equal(guide.data.guide.resultId, original.result_id);
  assert.equal(guide.data.liveGuide.plan_id, plan);
  const feedback = mount('/pages/feedback/index');
  feedback.describe(event({}, 'A3-INTEGRATION-01 隔离库版本发布复测'));
  await feedback.submit();
  assert.equal(feedback.data.state, 'saved');
  const feedbackId = feedback.data.message.match(/F-[a-f0-9-]+$/)?.[0];
  assert.ok(feedbackId);
  const feedbackPath = '/api/v1/admin/feedback/' + feedbackId;
  const previousRecord = await call(admin, feedbackPath);
  assert.equal(previousRecord.feedback.viewed_version_id, oldVersion);

  const path = '/api/v1/admin/drafts/publish-demo';
  const initial = await call(admin, path);
  const extracted = await call(admin, path + '/extractions', 'POST', {
    draft_revision: initial.draft.draft_revision, source_snapshot_id: initial.published.source.source_snapshot_id,
    extraction_operation_id: 'a3-integration-01-extract',
  });
  const fields = { ...initial.draft.review.fields };
  for (const entry of extracted.fields.filter(item => ['arrival_time', 'departure_time'].includes(item.field))) {
    fields[entry.field] = entry;
  }
  assert.equal(fields.departure_time.value, '16:40');
  const saved = await call(admin, path, 'PUT', {
    base_version_id: initial.draft.base_version_id, draft_revision: initial.draft.draft_revision,
    departure_time: fields.departure_time.value, change_summary: '隔离演示库复测公告中 16:40 新班次',
    review: { ...initial.draft.review, verified: true, fields },
  });
  const identity = { base_version_id: saved.draft.base_version_id, draft_revision: saved.draft.draft_revision };
  const checked = await call(admin, path + '/checks', 'POST', identity);
  assert.equal(checked.check.state, 'passed');
  assert.equal(candidate(await query('draft')).version_id, oldVersion);
  const published = await call(admin, path + '/publications', 'POST', {
    ...identity, operation_key: 'a3-integration-01-publish',
  });
  assert.equal(published.publication.state, 'published');
  const after = candidate(await query('after'));
  assert.equal(after.version_id, newVersion);
  assert.deepEqual(after.itinerary.selected_trips, ['JD-SP-DB-1640']);
  assert.equal(after.itinerary.arrive_at.slice(11, 16), '17:40');
  guide.refreshDetails();
  await Promise.all(pending.slice(-2));
  assert.equal(guide.data.guide.version, oldVersion);
  assert.ok(guide.data.guide.steps.some(step => step.tripId === 'JD-SP-DB-1630'));
  assert.match(guide.data.versionNotice, /资料已更新/);
  assert.equal(guide.data.currentVersion, 'V-JD-SP-SHUTTLE-2');
  assert.equal(guide.data.versionChanged, true);
  let delta;
  wx.navigateBack = options => { delta = options.delta; };
  guide.requery();
  assert.equal(delta, 2);
  const updatedRecord = await call(admin, feedbackPath);
  assert.equal(updatedRecord.feedback.viewed_version_id, oldVersion);
  assert.equal(updatedRecord.version_status.current_published_version_id, newVersion);
  if (process.env.JIGO_PUBLISH_EVIDENCE) {
    writeFileSync(process.env.JIGO_PUBLISH_EVIDENCE, JSON.stringify({
      old: { resultId: original.result_id, plan, version: oldVersion, trip: 'JD-SP-DB-1630' },
      feedback: { id: feedbackId, viewedVersion: updatedRecord.feedback.viewed_version_id },
      published: { version: newVersion, departure: published.publication.trip.departure_time },
      queryAfter: { trip: after.itinerary.selected_trips[0], arrival: after.itinerary.arrive_at },
      oldGuideNotice: guide.data.versionNotice,
    }, null, 2) + '\n');
  }
});

test('S3C-01 正式补问续轮沿用任务标识并只提交服务生成的查询', async (t) => {
  const { home, requests } = mountPages(t);
  home.changeNaturalText(event({}, '2027年1月15日从嘉定校区去四平路校区'));
  const first = home.sendNatural();
  await home.sendNatural();
  const initial = requests[0];
  assert.match(initial.url, /\/api\/v1\/ai\/parse$/);
  assert.equal(requests.length, 1);
  const reply = (request, data) => request.success({ statusCode: 200, data: {
    query_id: request.data.query_id, request_revision: request.data.request_revision,
    parse_operation_id: request.data.parse_operation_id, ...data,
  } });
  const known = { origin: campusPlaces['3'], destination: campusPlaces['1'], departure_date: '2027-01-15',
    preferences: [], identity_category: 'student' };
  const clarification = { field: 'departure_time', question: '请补充出发时刻。', options: [] };
  reply(initial, { state: 'needs_input', form_conditions: known, departure_intent: 'scheduled', clarification });
  await first;
  assert.equal(home.data.question, clarification.question);
  assert.deepEqual(home.data.followups.map(turn => turn.input), ['2027年1月15日从嘉定校区去四平路校区']);
  assert.equal(home.data.replyTime, true);
  assert.equal(requests.length, 1);

  const second = home.chooseReply(event({}, '09:40'));
  assert.equal(await home.chooseReply(event({}, '09:41')), undefined);
  const next = requests[1];
  assert.equal(next.data.query_id, initial.data.query_id);
  assert.notEqual(next.data.parse_operation_id, initial.data.parse_operation_id);
  assert.deepEqual(next.data.pending_question, clarification);
  assert.equal(next.data.known_conditions.departure_date, '2027-01-15');
  const conditions = { ...known, departure_at: '2027-01-15T09:40:00+08:00', timezone: 'Asia/Shanghai' };
  delete conditions.departure_date;
  const ready = { query_id: next.data.query_id, request_revision: next.data.request_revision,
    conditions, interaction_context: { departure_intent: 'scheduled' } };
  reply(next, { state: 'query_ready', form_conditions: conditions, departure_intent: 'scheduled', query_request: ready });
  await second;
  assert.equal(requests.length, 3);
  assert.match(requests[2].url, /\/api\/v1\/queries$/);
  assert.deepEqual(requests[2].data, { ...ready, include_access_routes: true });
});

test('陌生地点自动搜索，改词重试，补齐时刻自动查询一次并保留身份和偏好', async t => {
  const { home, requests, stack } = mountPages(t);
  home.changeNaturalText(event({}, '我是学生，明天从嘉定校区去虹桥，尽量少走路'));
  const first = home.sendNatural();
  const parsed = await replyWithChanges(requests[0], {
    origin: '嘉定校区', destination: '虹桥', departure_date: '2026-12-14',
    identity_category: 'student', preferences: ['walk_distance_m'], luggage: '一个行李箱',
  });
  await first;
  assert.equal(requests[0].data.allow_place_search, true);
  assert.deepEqual(parsed.place_queries, { destination: ['虹桥'] });
  assert.equal(parsed.query_request, null);
  assert.equal(home.data.homeView, 'home');
  assert.equal(home.data.originName, '同济大学嘉定校区');
  assert.equal(home.data.reviewPlaces.destination.keyword, '虹桥');
  assert.equal(new URL(requests[1].url).searchParams.get('q'), '虹桥');
  requests[1].fail({ errMsg: 'request:fail timeout' });
  await new Promise(setImmediate);
  assert.match(home.data.reviewPlaces.destination.message, /重试/);

  home.submitPlaceReview();
  assert.equal(requests.length, 2);
  home.changeReviewKeyword(event({ field: 'destination' }, '虹桥机场'));
  assert.equal(requests.length, 2);
  const search = home.searchReviewPlaces(event({ field: 'destination' }));
  assert.equal(new URL(requests[2].url).searchParams.get('q'), '虹桥机场');
  const terminals = [
    { id: 't1', place_id: null, name: '虹桥机场 T1', longitude: 121.346, latitude: 31.197, coordinate_system: 'GCJ-02' },
    { id: 't2', place_id: null, name: '虹桥机场 T2', longitude: 121.326, latitude: 31.195, coordinate_system: 'GCJ-02' },
  ];
  requests[2].success({ statusCode: 200, data: { places: terminals } });
  await search;
  assert.equal(home.data.reviewPlacesPending, true);
  assert.equal(home.data.destinationName, '');
  home.chooseReviewPlace(event({ field: 'destination', index: 1 }));
  assert.equal(home.data.reviewPlacesPending, false);
  assert.equal(home.data.destinationName, '虹桥机场 T2');
  assert.equal(home.data.replyDate, '2026-12-14');
  assert.equal(requests.length, 3);

  const next = home.chooseReply(event({}, '09:40'));
  assert.equal(requests[3].data.known_conditions.destination.name, '虹桥机场 T2');
  requests[3].success({ statusCode: 502, data: { error_code: 'PARSE_UNAVAILABLE' } });
  await next;
  assert.match(home.data.naturalError, /输入已保留/);
  assert.equal(home.data.reviewPlaces.destination.selected, '虹桥机场 T2');
  const again = home.sendNatural();
  await replyWithChanges(requests[4], { departure_time: '09:40' });
  await again;
  assert.equal(requests.length, 6);
  assert.equal(stack.length, 2);
  assert.equal(home.data.form.luggage, '一个行李箱');
  home.submitPlaceReview();
  home.submitPlaceReview();
  assert.equal(requests.length, 6);
  assert.match(requests[5].url, /queries$/);
  replyWithEmptyQuery(requests[5], 'out_of_scope');
  await new Promise(setImmediate);
  assert.equal(requests.length, 7);
  assert.match(requests[6].url, /journey-comparison$/);
  assert.equal(requests[6].data.departure_at, '2026-12-14T09:40:00+08:00');
  assert.equal(requests[6].data.destination.name, '虹桥机场 T2');
  assert.equal(requests[6].data.identity_category, 'student');
  assert.deepEqual(requests[6].data.preferences, ['walk_distance_m']);
  assert.deepEqual(stack[1].data.journey.sections.map(group => group.kind), ['shuttle', 'public']);
});

test('改词后忽略旧搜索回包，唯一精确匹配直接查询', async t => {
  const { home, requests } = mountPages(t);
  home.changeNaturalText(event({}, '现在从嘉定校区去五角场地铁站'));
  const parse = home.sendNatural();
  await replyWithChanges(requests[0], { origin: '嘉定校区', destination: '五角场地铁站' }, { departure_intent: 'now' });
  await parse;
  const searchEvent = event({ field: 'destination' });
  assert.equal(new URL(requests[1].url).searchParams.get('q'), '五角场地铁站');
  home.changeReviewKeyword(event({ field: 'destination' }, '同济大学一二九礼堂'));
  const current = home.searchReviewPlaces(searchEvent);
  const place = { id: 'hall', place_id: null, name: '同济大学一二九礼堂',
    longitude: 121.502, latitude: 31.282, coordinate_system: 'GCJ-02' };
  requests[2].success({ statusCode: 200, data: { places: [place] } });
  await current;
  requests[1].success({ statusCode: 200, data: { places: [] } });
  await new Promise(setImmediate);
  assert.equal(home.data.reviewPlaces.destination.selected, place.name);
  assert.equal(home.data.reviewPlacesPending, false);
  assert.equal(requests.length, 4);
  home.chooseReviewPlace(event({ field: 'destination', index: 0 }));
  home.submitPlaceReview();
  assert.equal(requests.length, 4);
  assert.equal(requests[3].data.interaction_context.departure_intent, 'now');
  assert.equal(requests[3].data.conditions.destination.name, place.name);
});

const newCityTips = ['嘉定新城(地铁站)', '嘉定新城地铁站1号口', '嘉定新城',
  '万达广场(上海中信泰富店)', '嘉定新城地铁站2号口', '嘉定新城地铁站3号口', '嘉定新城地铁站4号口',
  '嘉定宝龙广场'].map((name, id) => ({
  name, id, place_id: null, longitude: 121.25, latitude: 31.33 + id / 1000, coordinate_system: 'GCJ-02',
}));

async function queryNewCity(home, requests, destination = '嘉定新城') {
  home.changeNaturalText(event({}, '我现在想去' + destination));
  const sent = home.sendNatural();
  await replyWithChanges(requests[0], { destination }, { departure_intent: 'now' });
  await sent;
  requests[1].success({ statusCode: 200, data: { places: newCityTips } });
  await new Promise(setImmediate);
}

test('嘉定新城先区分地铁站、同名地点和商场，语音确认后仅在已有授权时补定位', async t => {
  const { home, requests, stack } = mountPages(t);
  wx.getSetting = ({ success }) => success({ authSetting: { 'scope.userLocation': true } });
  wx.getLocation = ({ success }) => success({ latitude: 31.283, longitude: 121.215 });
  await queryNewCity(home, requests);
  const { matches, limit } = home.data.reviewPlaces.destination;
  assert.equal(matches.length, 8);
  assert.deepEqual(matches.slice(0, limit).map(p => p.name), ['嘉定新城(地铁站)', '嘉定新城', '万达广场(上海中信泰富店)']);
  assert.equal(requests.length, 2);
  home.applyVoiceText('地铁站。');
  assert.equal(stack.length, 2);
  assert.equal(requests[2].data.conditions.destination.name, '嘉定新城(地铁站)');
  assert.equal(requests[2].data.conditions.origin.selection_source, 'authorized_location');
  assert.equal(requests[2].data.conditions.origin.latitude, 31.283);
});

test('地铁站精确匹配免点选，未授权时语音补起点沿用原目的地和原话', async t => {
  const { home, requests } = mountPages(t);
  wx.getSetting = ({ success }) => success({ authSetting: {} });
  let calls = 0;
  wx.getLocation = () => { calls++; };
  await queryNewCity(home, requests, '嘉定新城地铁站');
  assert.equal(calls, 0);
  assert.equal(home.data.question, '从哪里出发？');
  assert.equal(home.data.reviewPlacesPending, false);
  const answer = home.applyVoiceText('从嘉定校区出发。');
  assert.equal(requests[2].data.pending_question.field, 'origin');
  assert.equal(requests[2].data.known_conditions.destination.name, newCityTips[0].name);
  await replyWithChanges(requests[2], { origin: '嘉定校区' });
  await answer;
  assert.equal(home.data.naturalText, '我现在想去嘉定新城地铁站');
  assert.equal(requests[3].data.conditions.destination.name, newCityTips[0].name);
  assert.equal(requests[3].data.conditions.origin.place_id, 'CAMPUS-JD');
});

test('新建查询沿用有效定位且不发送坐标给解析器，过期后清空', async t => {
  const { home, requests } = mountPages(t);
  wx.getLocation = ({ success }) => success({ latitude: 31.283, longitude: 121.215 });
  home.locateOrigin();
  const fix = queryState.readForm().locationFix;
  home.newQuery();
  assert.equal(home.data.usingLocation, true);
  await queryNewCity(home, requests, '嘉定新城地铁站');
  assert.equal(requests[0].data.known_conditions.origin.selection_source, 'manual');
  assert.notEqual(requests[0].data.known_conditions.origin.latitude, fix.latitude);
  assert.equal(requests[2].data.conditions.origin.latitude, fix.latitude);
  queryState.edit({ locationFix: { ...fix, receivedAt: Date.now() - 900000 } });
  home.newQuery();
  assert.equal(home.data.usingLocation, false);
  assert.equal(home.data.originName, '');
});

test('主动补充起点时丢弃自动定位迟到的结果，保留语音指定的地点', async t => {
  const { home, requests } = mountPages(t);
  let locate;
  wx.getSetting = ({ success }) => success({ authSetting: { 'scope.userLocation': true } });
  wx.getLocation = options => { locate = options; };
  await queryNewCity(home, requests, '嘉定新城地铁站');
  const answer = home.applyVoiceText('四平路校区');
  locate.success({ latitude: 31.283, longitude: 121.215 });
  await replyWithChanges(requests[2], { origin: '四平路校区' });
  await answer;
  assert.equal(requests.length, 4);
  assert.equal(requests[3].data.conditions.origin.place_id, 'CAMPUS-SP');
});

test('用户选择暂不定位后，语音补问仍支持点选且不主动获取位置', async t => {
  const { home, requests } = mountPages(t);
  let checked = 0;
  wx.getSetting = () => { checked++; };
  wx.getLocation = () => { checked++; };
  home.pickOrigin(event({ index: -1 }));
  await queryNewCity(home, requests);
  home.applyVoiceText('第一个。');
  assert.equal(checked, 0);
  assert.equal(home.data.canLocateReply, true);
  assert.equal(home.data.question, '从哪里出发？');
  assert.equal(requests.length, 2);
});

test('非精确的单一建议、同名异址均不自动跳转，新建查询取消之前的地点搜索', async t => {
  const { home, requests } = mountPages(t);
  const term = '嘉定商场';
  home.changeNaturalText(event({}, '从嘉定校区去' + term));
  const parsed = home.sendNatural();
  await replyWithChanges(requests[0], { origin: '嘉定校区', destination: term });
  await parsed;
  requests[1].success({ statusCode: 200, data: { places: [newCityTips[3]] } });
  await new Promise(setImmediate);
  assert.equal(home.data.reviewPlacesPending, true);
  const search = home.searchReviewPlaces();
  requests[2].success({ statusCode: 200, data: { places: newCityTips.slice(0, 2).map(p => ({ ...p, name: term })) } });
  await search;
  assert.equal(home.data.reviewPlacesPending, true);
  const pending = home.searchReviewPlaces();
  home.newQuery();
  requests[3].success({ statusCode: 200, data: { places: [{ ...newCityTips[0], name: term }] } });
  await pending;
  assert.equal(requests.length, 4);
  assert.equal(home.data.destinationName, '');
});

test('明确选择地点和钟点时合并原条件，保留课表来源与冲突选择', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async () => {
  let count = 0;
  const parse = async (field, text, known, origins) => {
    const res = await fetch(process.env.JIGO_S3C_TEST_URL + '/api/v1/ai/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query_id: 'choice-test', request_revision: ++count, parse_operation_id: 'c-' + count,
        text, known_conditions: known, condition_origins: origins, pending_question: { field } }),
    });
    assert.equal(res.status, 200);
    return res.json();
  };
  const result = await parse('origin', '同济大学嘉定校区', { departure_date: '2027-01-15' });
  assert.equal(result.clarification.field, 'destination');
  assert.ok(result.clarification.options.includes('上海虹桥火车站'));
  assert.ok(!result.clarification.options.includes('同济大学嘉定校区'));
  const next = await parse('destination', '上海虹桥火车站', result.form_conditions, result.condition_origins);
  assert.equal(next.clarification.field, 'departure_time');
  const ready = await parse('departure_time', '09:40', next.form_conditions, next.condition_origins);
  assert.equal(ready.query_request.conditions.departure_at, '2027-01-15T09:40:00+08:00');
  const conflict = await parse('departure_time', '09:30', ready.form_conditions, { departure_at: 'course' });
  assert.equal(conflict.clarification.code, 'course_conflict');
  assert.equal(conflict.query_request, null);
  assert.equal(conflict.form_conditions.departure_time, '09:40');
});

test('S6A-01 Express 已保存但客户端丢失响应时核查同次反馈', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async (t) => {
  const base = process.env.JIGO_S3C_TEST_URL;
  const replay = [];
  const { mount, requests } = mountPages(t, async (options) => {
    const url = new URL(options.url);
    const response = await fetch(new URL(url.pathname + url.search, base), {
      method: options.method, headers: options.header, body: JSON.stringify(options.data),
    });
    const data = await response.json();
    if (url.pathname === '/api/v1/feedback' && response.ok) {
      replay.push(data);
      options.fail({ errMsg: 'request:fail timeout' });
      return;
    }
    options.success({ statusCode: response.status, data });
  });
  const { query_request_by_duration: sample } = expected;
  const { request } = queryState.start('', sample);
  const response = await fetch(new URL('/api/v1/queries', base), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.ok(queryState.complete(request, result));
  assert.ok(queryState.select(result.ranking.ranked[0]));
  const feedback = mount('/pages/feedback/index');
  feedback.describe(event({}, 'S3C 隔离数据库回归样例'));
  await feedback.submit();
  assert.equal(feedback.data.state, 'unknown');
  const submissionKey = requests[1].data.submission_key;
  assert.equal(replay[0].state, 'saved');
  await feedback.submit();
  assert.equal(requests.length, 2);
  await feedback.check();
  assert.equal(feedback.data.state, 'saved');
  assert.match(requests[2].url, new RegExp(submissionKey + '$'));
  assert.equal(requests[2].header.Authorization, requests[1].header.Authorization);
  assert.ok(feedback.data.message.includes(replay[0].feedback_id));
});

function selectCourses(home, sample, previousIndex, targetIndex) {
  home.loadCourses(event({ sample }));
  home.changeCourse(event({ field: 'previousIndex' }, previousIndex));
  home.changeCourse(event({ field: 'targetIndex' }, targetIndex));
  home.buildCoursePreview();
}

test('S3-01 完整自然语言自动查询，多项有序偏好保留，重复发送及页面重复派发只请求一次', async (t) => {
  const { home, stack, requests } = mountPages(t);
  home.enableNatural();
  home.chooseExample(event({ key: 'complete' }));
  await Promise.all([home.sendNatural(), home.sendNatural()]);
  assert.equal(stack.length, 2);
  assert.equal(stack[1].data.view.status, 'loading');
  assert.equal(requests.length, 1);
  const request = requests[0].data;
  assert.deepEqual(request.conditions.preferences, ['walk_distance_m', 'transfer_count']);
  assert.equal(request.conditions.departure_at, '2026-11-02T17:50:00+08:00');
  assert.equal(request.conditions.identity_category, 'student');
  assert.equal(request.conditions.luggage, normalForm().luggage);
  assert.match(stack[1].data.view.inputSource, /natural-v1/);
  await stack[1].run(request);
  assert.equal(requests.length, 1);
});

test('S3-02 缺项只补出发时间，回答后自动续查，无顺序偏好继续保留', async (t) => {
  const { home, stack, requests } = mountPages(t);
  home.enableNatural();
  await send(home, 'partial');
  assert.equal(requests.length, 0);
  assert.equal(home.data.question, '你希望几点出发？');
  assert.equal(home.data.form.destinationIndex, normalForm().destinationIndex);
  assert.deepEqual(home.data.form.preferenceNotes, ['walk_distance_m', 'transfer_count']);
  home.changeAnswer(event({}, '无效答案'));
  await home.sendNatural();
  assert.equal(requests.length, 0);
  assert.match(home.data.naturalError, /合成补问/);
  home.changeAnswer(event({}, examples.answer));
  await home.sendNatural();
  assert.equal(requests.length, 1);
  assert.equal(home.data.question, '');
  assert.deepEqual(requests[0].data.conditions.preferences, []);
  assert.deepEqual(home.data.form.preferenceNotes, ['walk_distance_m', 'transfer_count']);
  assert.equal(stack[1].data.view.preferenceNotes, '步行距离、换乘次数');
});

test('S3-03 修改时间和目的地分别重查，保留其余有效条件，忽略上次迟到响应', async (t) => {
  const { home, stack, requests } = mountPages(t);
  home.enableNatural();
  await send(home, 'complete');
  stack[1].edit();
  await send(home, 'time');
  assert.deepEqual(requests[1].data.conditions, {
    ...requests[0].data.conditions, departure_at: '2026-11-02T18:00:00+08:00',
  });
  stack[1].edit();
  await send(home, 'destination');
  assert.deepEqual(requests[2].data.conditions, {
    ...requests[1].data.conditions, destination: campusPlaces['1'],
  });
  assert.equal(new Set(requests.map((item) => item.data.query_id)).size, 3);
  requests[1].success({ statusCode: 200, data: { ...requests[1].data, result_id: 'R-OLD', overall_state: 'no_match' } });
  requests[0].fail({ errMsg: 'request:fail timeout' });
  await new Promise(setImmediate);
  assert.equal(queryState.read().request, requests[2].data);
  assert.equal(stack[1].data.view.status, 'loading');
});

test('S3-04 解析任务、操作和修订守卫，旧成功和失败均不回填', async () => {
  const state = createQueryState();
  const operations = [];
  const flow = createNaturalFlow(state, (input) => new Promise((resolve, reject) => operations.push({ input, resolve, reject })));
  const old = flow.send('旧输入');
  flow.cancel();
  const active = flow.send('新输入');
  operations[0].resolve({ patch: { originIndex: 1 } });
  assert.deepEqual(await old, { stale: true });
  operations[1].resolve({ patch: { originIndex: 0 }, question: { field: 'destination', text: '到哪里？' } });
  assert.equal((await active).question.field, 'destination');
  const firstAnswer = flow.send('旧回答');
  flow.reviseAnswer();
  const secondAnswer = flow.send('新回答');
  assert.equal(operations[3].input.originalText, '新输入');
  assert.equal(operations[3].input.pending.field, 'destination');
  operations[2].reject(new Error('旧回答超时'));
  assert.deepEqual(await firstAnswer, { stale: true });
  state.edit({ destinationIndex: 0 });
  operations[3].resolve({ patch: { destinationIndex: 1 }, question: null });
  assert.deepEqual(await secondAnswer, { stale: true });
  assert.equal(state.readForm().destinationIndex, 0);
});

test('S3-05 单课只带入目的地和截止，双课保留偏好、身份与行李并带入课程下界', () => {
  const original = prepareConditions(formWithDeparture).conditions;
  const single = courseInput.generate(courses, null, target, formWithDeparture);
  assert.equal(single.queryError, undefined);
  assert.deepEqual(prepareConditions(single.draft).conditions, {
    ...original, destination: campusPlaces['1'], latest_arrival_at: '2026-11-06T14:00:00+08:00',
  });
  assert.match(single.draft.courseSources.destination, /3102/);
  const between = courseInput.generate(courses, previous, target, formWithDeparture);
  const { conditions, interaction_context } = prepareConditions(between.draft);
  assert.deepEqual(conditions, {
    ...original, destination: campusPlaces['1'], departure_mode: 'earliest',
    departure_at: '2026-11-06T09:40:00+08:00', latest_arrival_at: '2026-11-06T14:00:00+08:00',
  });
  assert.deepEqual(interaction_context.place_precision, { origin: 'campus', destination: 'campus' });
  assert.match(between.draft.courseSources.origin, /A101/);
  assert.ok(courseInput.generate(courses, target, previous, formWithDeparture).error);
  const middle = { ...courses[0], course_session_id: 'MIDDLE' };
  assert.match(courseInput.generate([courses[0], middle, courses[1]], previous, target, formWithDeparture).error, /相邻/);
});

test('S3-06 课次缺项手动补齐，确认前保留原条件，确认后使用统一查询', (t) => {
  const { home, requests } = mountPages(t);
  home.changeOption(event({ field: 'identityIndex' }, 1));
  selectCourses(home, 'missing', 1, 2);
  assert.equal(home.data.courseMissing[0].field, 'start_time');
  assert.equal(home.data.form.destinationIndex, -1);
  home.fillCourseField(event({ id: target, field: 'start_time' }, '14:00'));
  assert.equal(home.data.coursePreview.arrival, '2026-11-06 14:00');
  assert.equal(requests.length, 0);
  home.applyCourse();
  home.applyCourse();
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0].url).pathname, '/api/v1/queries');
  assert.deepEqual(requests[0].data.conditions, { ...expected.query_request_by_duration.conditions, preferences: [] });
});

test('S3-07 查询失败保留条件，重试使用新标识且仅请求一次', async (t) => {
  const { home, stack, requests } = mountPages(t);
  home.enableNatural();
  await send(home, 'complete');
  requests[0].fail({ errMsg: 'request:fail timeout' });
  await new Promise(setImmediate);
  const results = stack[1];
  assert.equal(results.data.view.status, 'failed');
  assert.equal(results.data.view.canRetry, true);
  results.retry();
  results.retry();
  assert.equal(requests.length, 2);
  assert.notEqual(requests[0].data.query_id, requests[1].data.query_id);
  assert.deepEqual(requests[0].data.conditions, requests[1].data.conditions);
  assert.match(results.data.view.inputSource, /natural-v1/);
});

test('S3-08 自然语言与选课输入经过真实 Express，结果与攻略保留同次关联', {
  skip: !process.env.JIGO_DEMO_API_TEST_URL || !process.env.JIGO_API_TEST_URL,
}, async (t) => {
  const evidence = [];
  let base = process.env.JIGO_API_TEST_URL;
  const mounted = mountPages(t, async (options) => {
    const url = new URL(options.url);
    const response = await fetch(new URL(url.pathname + url.search, base), {
      method: options.method, headers: options.header, body: JSON.stringify(options.data),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (url.pathname === '/api/v1/queries') {
      const { result_access, ...publicResult } = data;
      evidence.push({ base, status: response.status, request: options.data, response: publicResult });
    }
    options.success({ statusCode: response.status, data });
  });
  const { home, stack } = mounted;
  const queryTraffic = () => mounted.requests.map((request, index) => ({ request, pending: mounted.pending[index] }))
    .filter(({ request }) => new URL(request.url).pathname === '/api/v1/queries');
  home.enableNatural();
  await send(home, 'complete');
  await queryTraffic()[0].pending;
  assert.equal(queryTraffic().length, 1);
  assert.equal(stack[1].data.view.plans[0].arrival, '19:25');
  assert.match(stack[1].data.view.explanationNote, /未生成 AI 解释/);
  stack[1].edit();

  base = process.env.JIGO_DEMO_API_TEST_URL;
  queryState.edit({ ...initialForm, identityIndex: 1, preferences: ['duration_s'] });
  home.onShow();
  selectCourses(home, 'complete', 1, 2);
  home.applyCourse();
  await queryTraffic()[1].pending;
  assert.equal(queryTraffic().length, 2);
  assert.deepEqual(queryTraffic()[1].request.data.conditions, expected.query_request_by_duration.conditions);
  assert.deepEqual(stack[1].data.view.plans.map((item) => item.arrival), ['11:00', '11:31', '11:42', '13:15']);
  const result = evidence[1].response;
  assert.notDeepEqual(result.candidate_outcomes.map((item) => item.itinerary.itinerary_id), result.ranking.ranked);
  assert.deepEqual(stack[1].data.view.plans.map((item) => item.id), result.ranking.ranked);
  const expectedCandidates = expected.expected_output.candidates;
  for (const plan of stack[1].data.view.plans) {
    const expectedPlan = expectedCandidates[plan.planId];
    const actual = result.candidate_outcomes.find((candidate) => candidate.plan_id === plan.planId).itinerary;
    assert.equal(actual.duration_s, expectedPlan.duration_s);
    assert.equal(actual.total_fare_fen, expectedPlan.total_fare_fen);
    assert.equal(actual.walk_distance_m, expectedPlan.walk_distance_m);
    if (expectedPlan.total_fare_fen === null) {
      assert.equal(plan.fare, '总费用未知');
      assert.equal(plan.fareSubtotal, '');
    }
    stack[1].openGuide(event({ id: plan.id }));
    const guide = stack[2].data.guide;
    assert.equal(guide.resultId, result.result_id);
    assert.equal(guide.version, plan.version);
    assert.equal(guide.itineraryId, plan.id);
    assert.equal(guide.steps.length, plan.planId === 'P-JD-SP-CJDL-METRO' ? 7 : 4);
    assert.deepEqual(guide.steps.filter((step) => step.ride).map((step) => step.tripId), expectedPlan.selected_trips);
    assert.deepEqual(guide.sources.map((source) => source.evidence_id), result.sources
      .filter((source) => actual.source_refs.includes(source.evidence_id)).map((source) => source.evidence_id));
    assert.match(guide.reservationNote, /预约/);
    assert.equal(guide.boardingNote, '');
    assert.equal(guide.name, plan.name);
    assert.match(plan.name, /班车|北安跨线|昌吉东路.*11号线.*10号线/);
    assert.ok(guide.steps.every(step => !/^(STOP-|METRO-|站名未提供)/.test(step.from) &&
      !/^(STOP-|METRO-|站名未提供)/.test(step.to)));
    stack[2].back();
    assert.equal(queryTraffic().length, 2);
  }
  stack[1].edit();
  home.togglePreference(event({ key: 'duration_s' }));
  home.togglePreference(event({ key: 'total_fare_fen' }));
  home.submit();
  await queryTraffic()[2].pending;
  const feeResponse = evidence[2].response;
  const feeRanking = expected.expected_output.ranking_by_fare;
  assert.deepEqual(feeResponse.ranking, feeRanking);
  assert.deepEqual(stack[1].data.view.plans.map((item) => item.id), feeRanking.ranked.concat(feeRanking.unranked));
  assert.equal(stack[1].data.view.plans[0].unranked, false);
  assert.equal(stack[1].data.view.plans[0].fare, '2 元');
  assert.deepEqual(stack[1].data.view.plans.map((item) => item.fare), ['2 元', '5 元', '5 元', '10 元']);

  stack[1].edit();
  base = process.env.JIGO_API_TEST_URL;
  queryState.edit(initialForm);
  home.onShow();
  await send(home, 'partial');
  assert.equal(queryTraffic().length, 3);
  home.changeAnswer(event({}, examples.answer));
  await home.sendNatural();
  await queryTraffic()[3].pending;
  assert.equal(queryTraffic().length, 4);
  assert.deepEqual(evidence[3].request.conditions.preferences, []);
  assert.deepEqual(evidence[3].response.ranking.preferences_used, ['duration_s']);
  assert.equal(stack[1].data.view.preferenceNotes, '步行距离、换乘次数');
  assert.ok(evidence.every((entry) => entry.status === 200 && /^R-/.test(entry.response.result_id)));
  if (process.env.JIGO_S3_HTTP_EVIDENCE) {
    writeFileSync(process.env.JIGO_S3_HTTP_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
  }
});

test('S3B-01 原表缺目的地可应用单课，缺起点时只补起点', (t) => {
  const { home, stack, requests } = mountPages(t);
  queryState.edit({ ...formWithDeparture, originIndex: -1, destinationIndex: -1 });
  home.onShow();
  selectCourses(home, 'complete', 0, 2);
  assert.equal(home.data.courseError, '请选择出发地。');
  assert.equal(home.data.coursePreview.canQuery, false);
  home.applyCourse();
  assert.equal(requests.length, 0);
  assert.equal(home.data.form.destinationIndex, places.indexOf(campusPlaces['1']));
  assert.equal(home.data.form.arrivalTime, '14:00');
  assert.equal(home.data.form.time, '12:30');
  assert.equal(home.data.form.originIndex, -1);
  queryState.edit({ ...formWithDeparture, destinationIndex: -1 });
  home.onShow();
  selectCourses(home, 'complete', 0, 2);
  assert.equal(home.data.form.destinationIndex, -1);
  assert.equal(home.data.coursePreview.canQuery, true);
  home.applyCourse();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].data.conditions.departure_at, '2026-11-06T12:30:00+08:00');
  assert.equal(requests[0].data.conditions.latest_arrival_at, '2026-11-06T14:00:00+08:00');
  assert.match(stack[1].data.view.arrivalLimit, /2026-11-06 14:00/);
  assert.match(queryState.read().inputSource, /courses-v1/);
});

test('S3B-02 RF-01 校区 3 与 4 分开，跨日拒绝并保留未收录校区原值', () => {
  assert.equal(campusDictionary['3'], '嘉定校区');
  assert.equal(campusDictionary['4'], '沪西校区');
  const west = { ...courses[0], campus_code: '4', campus: campusDictionary['4'] };
  const blocked = courseInput.generate([west, courses[1]], previous, target, formWithDeparture);
  assert.equal(blocked.missing[0].field, 'campus_code');
  assert.match(blocked.missing[0].course, /沪西校区/);
  assert.equal(blocked.draft, undefined);
  const conflicting = { ...west, campus_code: '3' };
  assert.equal(courseInput.generate([conflicting, courses[1]], previous, target, formWithDeparture).missing[0].field, 'campus_code');
  const later = { ...courses[1], date: '2026-11-07' };
  assert.match(courseInput.generate([courses[0], later], previous, target, formWithDeparture).error, /同日/);
});

test('C2 正式解析的现在出发先确认，取消、沿用与采用新需求分别生效', async t => {
  const { home, requests, stack } = mountPages(t);
  home.edit({ ...formWithDeparture, destinationIndex: 3 });
  const original = queryState.readForm();
  const ask = async action => {
    home.changeNaturalText(event({}, '现在出发去虹桥火车站'));
    const sending = home.sendNatural();
    const count = requests.length;
    await replyWithChanges(requests.at(-1), { destination: newTrip.destination }, {
      departure_intent: 'now', clear_fields: ['departure_date', 'departure_time'],
    });
    await sending;
    assert.equal(requests.length, count);
    assert.deepEqual(queryState.readForm(), original);
    assert.equal(home.data.timeChoice.queryAfter, true);
    assert.match(home.data.timeChoice.proposed.route, /虹桥火车站/);
    home.resolveTimeChoice(event({ action }));
    assert.equal(requests.length, count + (action === 'cancel' ? 0 : 1));
  };
  await ask('cancel');
  assert.deepEqual(queryState.readForm(), original);
  await ask('keep');
  assert.equal(requests.at(-1).data.conditions.departure_at, '2026-11-06T12:30:00+08:00');
  assert.equal(requests.at(-1).data.conditions.destination.place_id, places[3].place_id);
  stack.at(-1).edit();
  await ask('now');
  assert.equal(requests.at(-1).data.interaction_context.departure_intent, 'now');
  assert.equal(requests.at(-1).data.conditions.departure_at, undefined);
  assert.equal(requests.at(-1).data.conditions.destination.place_id, places[4].place_id);
});

test('出发和最晚到达时间可双向跨过首尾，取消、确认和过期操作相互隔离', t => {
  const { home } = mountPages(t);
  home.edit({ ...formWithDeparture, time: '23:59', arrivalDate: '2026-11-07', arrivalTime: '00:00' });
  const open = field => home.openClock(event({ field, value: home.data.form[field] }));
  const scroll = (h, m) => home.scrollClock(event({}, [h, m]));
  const revision = queryState.readRevision();
  open('time');
  assert.deepEqual(home.data.clock.indices, [71, 179]);
  scroll(71, 180);
  assert.equal(home.data.clock.value, '23:00');
  scroll(72, 180);
  assert.equal(home.data.clock.value, '00:00');
  home.cancelClock();
  assert.equal(queryState.readRevision(), revision);
  assert.equal(home.data.form.time, '23:59');
  open('arrivalTime');
  scroll(47, 119);
  assert.equal(home.data.clock.value, '23:59');
  scroll(0, 0);
  assert.deepEqual(home.data.clock.indices, [48, 120]);
  scroll(119, 299);
  assert.deepEqual(home.data.clock.indices, [71, 179]);
  home.confirmClock();
  assert.equal(home.data.form.arrivalTime, '23:59');
  assert.equal(home.data.form.arrivalDate, '2026-11-07');
  open('time');
  scroll(71, 180);
  home.confirmClock();
  assert.equal(home.data.form.time, '23:00');
  assert.equal(home.data.form.arrivalTime, '23:59');
  open('arrivalTime');
  scroll(72, 180);
  queryState.edit({ arrivalTime: '08:00' });
  home.confirmClock();
  assert.equal(queryState.readForm().arrivalTime, '08:00');
});

test('时间滚轮支持补问和冲突编辑，在最终确认前保留原表单', t => {
  const { home, requests } = mountPages(t);
  home.edit({ ...formWithDeparture, departureMode: 'earliest' });
  home.changeIntent(event({ intent: 'now' }));
  home.resolveTimeChoice(event({ action: 'edit' }));
  home.openClock(event({ target: 'choice', field: 'time', value: '12:30' }));
  home.scrollClock(event({}, [60, 151]));
  home.confirmClock();
  assert.equal(home.data.timeChoice.time, '12:31');
  assert.equal(queryState.readForm().time, '12:30');
  home.resolveTimeChoice(event({ action: 'cancel' }));
  home.setData({ question: '请补充时间', replyGroups: [{ field: 'departure_time' }, { field: 'latest_arrival_time' }] });
  home.openClock(event({ target: 'reply', field: 'latest_arrival_time' }));
  assert.equal(home.data.clock.title, '最晚到达');
  home.scrollClock(event({}, [62, 120]));
  home.confirmClock();
  assert.equal(home.data.answer, '最晚到达14:00');
  assert.equal(requests.length, 0);
});

test('日期滚轮独立循环月日，跨年边界不改年，取消、过期和确定互不干扰', t => {
  const { home } = mountPages(t);
  home.edit({ ...formWithDeparture, date: '2026-12-31', arrivalDate: '' });
  const open = field => home.openClock(event({ field, value: home.data.form[field] }));
  function move(column, delta) {
    const indices = [...home.data.clock.indices];
    indices[column] += delta;
    home.scrollClock(event({}, indices));
    return home.data.clock.value;
  }
  open('date');
  assert.equal(home.data.clock.weekday, '周四');
  assert.equal(move(1, 1), '2026-01-31');
  assert.equal(move(1, -1), '2026-12-31');
  assert.equal(move(2, 1), '2026-12-01');
  assert.equal(move(2, -1), '2026-12-31');
  assert.equal(move(1, -1), '2026-11-30');
  assert.equal(move(2, 1), '2026-11-01');
  home.cancelClock();
  assert.equal(home.data.form.date, '2026-12-31');
  open('arrivalDate');
  assert.equal(home.data.clock.value, '2026-12-31');
  assert.equal(move(0, 2), '2028-12-31');
  assert.equal(move(1, 2), '2028-02-29');
  assert.equal(move(2, 1), '2028-02-01');
  assert.equal(move(2, -1), '2028-02-29');
  assert.equal(move(0, -1), '2027-02-28');
  home.confirmClock();
  assert.equal(home.data.form.date, '2026-12-31');
  assert.equal(home.data.form.arrivalDate, '2027-02-28');
  open('date');
  queryState.edit({ date: '2026-12-22' });
  home.confirmClock();
  assert.equal(queryState.readForm().date, '2026-12-22');
});

test('日期滚轮反复滚动后显示和选中值一致，冲突编辑与课表补填只写入目标', t => {
  const { home } = mountPages(t);
  home.edit({ ...formWithDeparture, departureMode: 'earliest' });
  home.changeIntent(event({ intent: 'now' }));
  home.resolveTimeChoice(event({ action: 'edit' }));
  home.openClock(event({ target: 'choice', field: 'date', value: '2026-11-06' }));
  for (let i = 0; i < 72; i++) {
    const [y,m,d] = home.data.clock.indices;
    home.scrollClock(event({}, [y, m + 1, d - 1]));
    const { value, years, months, days, indices } = home.data.clock;
    assert.equal(value, [years[indices[0]], months[indices[1]].label, days[indices[2]].label].join('-'));
    assert.ok(prepareConditions({ ...formWithDeparture, date: value }).conditions);
  }
  const expectedDate = home.data.clock.value;
  home.confirmClock();
  assert.equal(home.data.timeChoice.date, expectedDate);
  assert.equal(queryState.readForm().date, formWithDeparture.date);
  home.resolveTimeChoice(event({ action: 'cancel' }));
  for (const [target, handler] of [['course', 'fillCourseField'], ['official', 'changeOfficialCourseField']]) {
    let change;
    home[handler] = e => { change = e; };
    home.openClock(event({ target, id: 'lesson-7', field: 'date', value: '2028-02-29' }));
    home.confirmClock();
    assert.equal(change.currentTarget.dataset.id, 'lesson-7');
    assert.equal(change.detail.value, '2028-02-29');
    assert.equal(queryState.readForm().date, formWithDeparture.date);
  }
});

test('月末、闰日与跨日的出发和到达时间分别校验', () => {
  const trip = { ...formWithDeparture, date: '2026-12-31', time: '23:59', arrivalDate: '2027-01-01', arrivalTime: '00:00' };
  assert.equal(prepareConditions(trip).conditions.latest_arrival_at, '2027-01-01T00:00:00+08:00');
  assert.match(prepareConditions({ ...trip, date: '2026-11-31' }).error, /出发日期/);
  assert.match(prepareConditions({ ...trip, arrivalDate: '2027-02-29' }).error, /最晚到达日期/);
  assert.ok(prepareConditions({ ...trip, date: '2028-02-29', arrivalDate: '2028-03-01' }).conditions);
  assert.match(prepareConditions({ ...trip, arrivalDate: trip.date }).error, /不能晚于/);
});

test('S3B-03 RF-03 时间按钮与自然语言共用冲突确认，取消无查询，保留与保存后续查', async (t) => {
  const { home, stack, requests } = mountPages(t);
  queryState.edit(courseInput.generate(courses, previous, target, formWithDeparture).draft);
  home.onShow();
  home.enableNatural();
  const original = queryState.readForm();
  const revision = queryState.readRevision();
  home.changeIntent(event({ intent: 'now' }));
  assert.equal(home.data.timeChoice.conflict, 'earliest');
  assert.equal(home.data.timeChoice.queryAfter, false);
  home.submit();
  home.resolveTimeChoice(event({ action: 'cancel' }));
  assert.equal(requests.length, 0);
  assert.equal(queryState.readRevision(), revision);
  await send(home, 'now');
  assert.equal(requests.length, 0);
  assert.equal(home.data.timeChoice.conflict, 'earliest');
  assert.equal(home.data.timeChoice.queryAfter, true);
  home.resolveTimeChoice(event({ action: 'cancel' }));
  home.resolveTimeChoice(event({ action: 'keep' }));
  assert.equal(requests.length, 0);
  assert.deepEqual(queryState.readForm(), original);
  await send(home, 'now');
  home.resolveTimeChoice(event({ action: 'keep' }));
  assert.equal(requests[0].data.conditions.departure_mode, 'earliest');
  assert.equal(requests[0].data.conditions.departure_at, '2026-11-06T09:40:00+08:00');
  stack[1].edit();
  await send(home, 'now');
  home.resolveTimeChoice(event({ action: 'edit' }));
  home.editTimeChoice(event({ field: 'time' }, '09:35'));
  home.resolveTimeChoice(event({ action: 'save' }));
  assert.match(home.data.timeChoice.error, /不能早于课程/);
  assert.equal(requests.length, 1);
  home.editTimeChoice(event({ field: 'time' }, '09:45'));
  home.resolveTimeChoice(event({ action: 'save' }));
  assert.equal(requests.length, 2);
  assert.equal(requests[1].data.conditions.departure_at, '2026-11-06T09:45:00+08:00');
  assert.equal(requests[1].data.conditions.latest_arrival_at, '2026-11-06T14:00:00+08:00');
  assert.equal(queryState.read().request.interaction_context.condition_origins.departure_at, 'user');
  assert.equal(queryState.read().request.interaction_context.condition_origins.latest_arrival_at, 'course');
});

test('S3B-04 RF-04 现在出发的条件一致，按钮等待提交，完整自然语言自动提交', async (t) => {
  const { home, stack, requests } = mountPages(t);
  home.loadNormal();
  const original = queryState.readForm();
  home.changeIntent(event({ intent: 'now' }));
  assert.equal(home.data.timeChoice.queryAfter, false);
  home.resolveTimeChoice(event({ action: 'keep' }));
  assert.deepEqual(queryState.readForm(), original);
  assert.equal(home.data.timeChoice, null);
  assert.equal(requests.length, 0);
  home.changeIntent(event({ intent: 'now' }));
  home.resolveTimeChoice(event({ action: 'now' }));
  assert.equal(requests.length, 0);
  home.submit();
  stack[1].edit();
  home.loadNormal();
  home.enableNatural();
  await send(home, 'now');
  assert.equal(requests.length, 1);
  home.resolveTimeChoice(event({ action: 'now' }));
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].data.conditions, requests[1].data.conditions);
  assert.deepEqual(requests[0].data.interaction_context, requests[1].data.interaction_context);
  assert.equal(requests[1].data.conditions.departure_at, undefined);
  assert.equal(requests[1].data.interaction_context.departure_intent, 'now');
  stack[1].edit();
  await send(home, 'now');
  assert.equal(requests.length, 3);
});

test('S3B-05 清空阻止默认出发，未来日期保留，取消后旧补问响应不会续查', async (t) => {
  const { home, requests } = mountPages(t);
  home.loadNormal();
  home.enableNatural();
  await send(home, 'clear');
  assert.equal(home.data.form.time, '');
  assert.equal(home.data.form.departureCleared, true);
  home.submit();
  assert.match(home.data.error, /补填出发时间/);
  await send(home, 'future');
  assert.equal(home.data.form.date, '2027-01-15');
  assert.match(home.data.question, /2027-01-15.*几点/);
  home.changeAnswer(event({}, examples.answer));
  const answering = home.sendNatural();
  home.cancelNatural();
  await answering;
  assert.equal(requests.length, 0);
  assert.equal(home.data.question, '');
  assert.equal(queryState.readForm().time, '');
});

test('S3B-06 正式解析未启用时无请求，合成解析失败后手动查询可用', async (t) => {
  const { home, stack, requests } = mountPages(t);
  assert.equal(home.data.naturalEnabled, false);
  await home.sendNatural();
  assert.equal(requests.length, 0);
  home.enableNatural();
  home.changeNaturalText(event({}, '未收录的自由输入'));
  await home.sendNatural();
  assert.match(home.data.naturalError, /合成句子/);
  assert.equal(requests.length, 0);
  home.loadNormal();
  home.submit();
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0].url).pathname, '/api/v1/queries');
  assert.equal(stack[1].data.view.inputSource, '');
});

const reviewCourses = [
  { ...courses[0], course_name: '合成第一门', start_time: '08:00', end_time: '09:40' },
  { ...courses[1], course_name: '合成第二门', start_time: '10:00', end_time: '11:40', room: null },
  { ...courses[1], course_name: '合成第三门', start_time: '14:00', end_time: '15:40' },
];
const importReviewCourses = (home, rows) => {
  home.changeCourseJson(event({}, JSON.stringify(rows)));
  return home.importOfficialCourses(event({}));
};
const selectReviewCourses = (home, previousIndex, targetIndex) => {
  home.changeCourse(event({ field: 'previousIndex' }, previousIndex));
  home.changeCourse(event({ field: 'targetIndex' }, targetIndex));
  return home.buildCoursePreview();
};
const reviewHttp = { skip: !process.env.JIGO_S3C_TEST_URL };

test('截图核对可单独更改校区和线上状态，重新选择校区不会覆盖手工指定的校区', async t => {
  const { home, requests } = mountPages(t);
  const { academic_calendar: calendar, periods } = require('../../timetable-mapping/tongji-2026-autumn.json');
  wx.chooseMedia = o => o.success({ tempFiles: [{ tempFilePath: 'sample.png', size: 100 }] });
  wx.getFileSystemManager = () => ({ readFile: o => o.success({ data: 'c2FtcGxl' }) });
  home.openView(event({ view: 'schedule' }));
  const scanning = home.scanTimetable(event({ from: 'album' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].data.context.week1_monday, calendar.week1_monday);
  requests[0].success({ statusCode: 200, data: {
    calendar, periods, courses: [{ course_name: '课次甲' }, { course_name: '课次乙' }, { course_name: '课次丙' }],
    course_details: [1, 3, 7].map(weekday => ({
      weekday, period_start: 3, period_end: 4, teaching_weeks: [1, 2, 3],
    })),
  } });
  await scanning;
  assert.equal(home.data.review.unresolved, 3);
  await home.confirmScreenshot();
  assert.equal(requests.length, 1);
  home.editLesson(event({ index: 2 }));
  home.updateLesson(event({ field: 'online' }, true));
  home.saveLesson();
  home.editLesson(event({ index: 1 }));
  home.updateLesson(event({ field: 'campusIndex' }, 2));
  home.saveLesson();
  home.chooseReviewCampus(event({ index: 1 }));
  assert.deepEqual(home.data.review.rows.map(r => r.campusIndex), [1, 2, 0]);
  assert.equal(home.data.review.online, 1);
  assert.equal(home.data.review.unresolved, 0);
  home.cancelReview();
  assert.equal(home.data.homeView, 'schedule');
  assert.equal(home.data.review, null);
  assert.equal(requests.length, 1);
});

test('线上课保留在课表中，不进入出行条件，接口拒绝作为上一门课或目标课', reviewHttp, async t => {
  const base = process.env.JIGO_S3C_TEST_URL;
  const { home, requests } = useExpress(t, base);
  await home.importCourseData(() => [courses[0], { ...courses[1], attendance: 'online' }], '合成课次');
  const [local, remote] = home.data.courses;
  assert.equal(remote.campus, null);
  assert.equal(remote.room, null);
  assert.equal(remote.canSelect, false);
  assert.deepEqual(home.data.dayOptions.map(r => r.index), [1]);
  home.openSchedule(local.date);
  assert.equal(home.data.board.online, 1);
  home.departAfterClass(event({ index: 2 }));
  await home.queryLesson(event({ index: 2 }));
  assert.equal(home.data.homeView, 'schedule');
  assert.equal(requests.length, 1);
  const timetable = home.timetable;
  for (const [previous, target] of [[remote, local], [local, remote]]) {
    const response = await fetch(base + '/api/v1/timetables/' + timetable.timetable_id + '/conditions', {
      method: 'POST', headers: { 'Content-Type': 'application/json',
        Authorization: 'Bearer ' + timetable.timetable_access.token },
      body: JSON.stringify({ query_id: 'Q-ONLINE', request_revision: 1,
        target_course_session_id: target.course_session_id, previous_course_session_id: previous.course_session_id }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error_code, 'ONLINE_COURSE');
  }
});

test('从周课表生成到校期限与下课出发下限，未确认不查车，过期清除课程条件', reviewHttp, async t => {
  const { home, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  const { academic_calendar: calendar, periods } = require('../../timetable-mapping/tongji-2026-autumn.json');
  const term = { ...calendar, periods };
  await home.importCourseData(() => courses, '截图导入', false, term);
  home.pickStudyDay(event({ date: courses[1].date }));
  await home.queryLesson(event({ index: 2 }));
  assert.equal(home.data.coursePreview.deadline, '13:50');
  home.backToSchedule();
  home.departAfterClass(event({ index: 1 }));
  assert.equal(home.data.homeView, 'manual');
  assert.equal(home.data.form.time, '09:40');
  assert.equal(home.data.form.departureMode, 'earliest');
  assert.equal(home.data.form.courseLowerBound, '2026-11-06T09:40:00+08:00');
  home.edit({ destinationIndex: places.findIndex(place => place.place_id === 'HUB-HQ-RAIL') });
  const form = queryState.readForm();
  assert.match(prepareConditions({ ...form, time: '09:39' }).error, /早于/);
  assert.equal(prepareConditions(form).interaction_context.condition_origins.departure_at, 'course');
  assert.equal(requests.filter(o => o.url.endsWith('/queries') || o.url.endsWith('/journey-comparison')).length, 0);
  home.timetable.timetable_access.expires_at = new Date(0).toISOString();
  home.submit();
  assert.equal(home.data.board, null);
  assert.equal(home.data.courses.length, 0);
  assert.equal(home.data.form.courseLowerBound, '');
  assert.equal(home.data.form.destinationIndex, form.destinationIndex);
  assert.match(home.data.error, /课表已失效.*重新导入/);
  assert.equal(requests.filter(o => o.url.endsWith('/queries') || o.url.endsWith('/journey-comparison')).length, 0);
  home.backToSchedule();
  assert.equal(home.data.homeView, 'schedule');
  assert.equal(home.data.board, null);
});

test('下课出发查车后返回原日期，新建查询只清除条件，课表失效时停止沿用旧条件', reviewHttp, async t => {
  const { home, pending, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  const { academic_calendar: calendar, periods } = require('../../timetable-mapping/tongji-2026-autumn.json');
  await home.importCourseData(() => courses, '截图导入', false, { ...calendar, periods });
  home.pickStudyDay(event({ date: courses[0].date }));
  const timetable = home.timetable;
  home.departAfterClass(event({ index: 1 }));
  home.edit({ destinationIndex: places.findIndex(p => p.place_id === 'HUB-HQ-RAIL'), identityIndex: 1 });
  home.submit();
  await pending.at(-1);
  assert.equal(queryState.read()?.status, 'complete');
  wx.navigateBack();
  assert.equal(home.data.form.time, courses[0].end_time);
  assert.equal(home.data.fromSchedule, true);
  home.backToSchedule();
  home.openView(event({ view: 'home' }));
  wx.showModal = ({ success }) => success({ confirm: true });
  home.confirmNewQuery();
  assert.equal(home.data.form.courseLowerBound, '');
  assert.equal(home.data.currentTrip, null);
  home.openView(event({ view: 'schedule' }));
  assert.equal(home.timetable, timetable);
  assert.equal(home.data.board.date, courses[0].date);
  assert.equal(home.data.board.list.length, courses.length);
  home.departAfterClass(event({ index: 1 }));
  home.openView(event({ view: 'home' }));
  home.changeNaturalText(event({}, '去虹桥火车站'));
  timetable.timetable_access.expires_at = new Date(0).toISOString();
  const calls = requests.length;
  await home.sendNatural();
  assert.equal(requests.length, calls);
  assert.match(home.data.naturalError, /课表已失效/);
  assert.equal(home.data.naturalText, '去虹桥火车站');
  assert.equal(home.data.form.courseLowerBound, '');
});

test('RF-S7-01 正式导入保留缺项，补充同一课次后生成相邻窗口', reviewHttp, async t => {
  const { home, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  await importReviewCourses(home, reviewCourses);
  assert.equal(home.data.courses.length, 3);
  const middle = home.data.courses[1];
  assert.equal(middle.course_name, '合成第二门');
  assert.equal(middle.start_time, '10:00');
  assert.equal(middle.course_session_id, null);
  assert.deepEqual(middle.missingFields, ['room']);
  assert.equal(middle.canSelect, false);
  assert.deepEqual(home.data.courses.map(row => row.inputIndex), [0, 1, 2]);

  await selectReviewCourses(home, 1, 3);
  assert.match(home.data.courseError, /相邻/);
  await selectReviewCourses(home, 0, 2);
  assert.match(home.data.courseError, /教室/);
  assert.equal(home.data.officialCourseMissing[0].id, middle.entryId);
  await selectReviewCourses(home, 1, 2);
  assert.match(home.data.courseError, /教室/);
  home.applyCourse();
  assert.equal(requests.length, 1);

  queryState.edit({ ...formWithDeparture, time: '09:00' });
  await selectReviewCourses(home, 0, 3);
  assert.equal(home.data.coursePreview.canQuery, true);
  assert.equal(home.courseDraft.request.conditions.latest_arrival_at.slice(11, 16), '14:00');

  await selectReviewCourses(home, 1, 2);
  home.changeOfficialCourseField(event({ id: middle.entryId, field: 'room' }, '补录教室'));
  const oldTimetable = home.timetable;
  await home.saveCourseRepairs();
  assert.notEqual(home.timetable.timetable_id, oldTimetable.timetable_id);
  assert.equal(home.data.courses.length, 3);
  assert.equal(home.data.courses[1].entryId, middle.entryId);
  assert.equal(home.data.courses[1].room, '补录教室');
  assert.equal(home.data.courses[1].canSelect, true);
  assert.equal(home.data.targetIndex, 2);
  await home.buildCoursePreview();
  const conditions = home.courseDraft.request.conditions;
  assert.equal(conditions.departure_at.slice(11, 16), '09:40');
  assert.equal(conditions.latest_arrival_at.slice(11, 16), '10:00');
  assert.equal(requests.at(-1).data.target_course_session_id, home.data.courses[1].course_session_id);
  assert.equal(requests.filter(call => call.url.endsWith('/queries') || call.url.endsWith('/journey-comparison')).length, 0);
});

test('RF-S7-01 起止时间不明、倒序及跨日课次不得生成窗口', reviewHttp, async t => {
  const { home, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  await importReviewCourses(home, [
    reviewCourses[0], { ...reviewCourses[1], start_time: null, end_time: null },
    reviewCourses[2], { ...reviewCourses[2], date: '2026-11-07' },
  ]);
  await selectReviewCourses(home, 1, 3);
  assert.match(home.data.courseError, /时间无法确定相邻/);
  await selectReviewCourses(home, 3, 1);
  assert.match(home.data.courseError, /同日按时间/);
  await selectReviewCourses(home, 1, 4);
  assert.match(home.data.courseError, /同日按时间/);
  assert.equal(requests.length, 1);
});

test('RF-S7-02 重导失败保留有效 A，成功后原子切换 B', reviewHttp, async t => {
  const { home, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  await importReviewCourses(home, [reviewCourses[1]]);
  assert.equal(home.data.importStatus, 'failed');
  assert.match(home.data.importMessage, /没有可用的正式课表/);
  assert.equal(home.data.activeCourseImport, null);
  await home.buildCoursePreview();
  assert.equal(requests.length, 1);
  assert.deepEqual(home.data.courses, []);

  await importReviewCourses(home, [reviewCourses[0], reviewCourses[2]]);
  const original = home.timetable;
  const display = home.data.activeCourseImport;
  home.changeCourse(event({ field: 'targetIndex' }, 2));
  home.changeCourseJson(event({}, '{'));
  await home.importOfficialCourses(event({}));
  assert.match(home.data.importMessage, /仍使用上一次成功导入的课表/);
  await importReviewCourses(home, [reviewCourses[1]]);
  assert.equal(home.timetable, original);
  assert.equal(home.data.activeCourseImport, display);
  assert.ok(display.importedAt);
  assert.equal(home.data.targetIndex, 2);
  assert.deepEqual(home.data.courses.map(row => row.course_name), ['合成第一门', '合成第三门']);
  queryState.edit({ ...formWithDeparture, time: '09:00' });
  await home.buildCoursePreview();
  assert.equal(home.data.coursePreview.canQuery, true);
  assert.match(home.data.importMessage, /仍使用上一次成功导入的课表/);
  assert.match(home.data.courseError, /仍使用上一次成功导入的课表/);
  assert.match(requests.at(-1).url, new RegExp(original.timetable_id));
  assert.equal(requests.at(-1).header.Authorization, 'Bearer ' + original.timetable_access.token);
  assert.equal(requests.at(-1).data.target_course_session_id, original.courses[1].course_session_id);

  await importReviewCourses(home, [{ ...reviewCourses[1], room: '合成教室' }]);
  assert.notEqual(home.timetable.timetable_id, original.timetable_id);
  assert.notEqual(home.timetable.timetable_access.token, original.timetable_access.token);
  assert.deepEqual(home.data.courses.map(row => row.course_name), ['合成第二门']);
  assert.equal(home.data.targetIndex, 0);
  assert.equal(home.data.coursePreview, null);
  assert.equal(home.data.importMessage, '');

  home.timetable.timetable_access.expires_at = '2000-01-01T00:00:00.000Z';
  await importReviewCourses(home, [reviewCourses[1]]);
  assert.equal(home.data.activeCourseImport, null);
  assert.match(home.data.importMessage, /没有可用的正式课表/);
  assert.deepEqual(home.data.courses, []);
});

test('RF-S7-02 连续导入、过时回执与 A 的在途转换不污染 B', async t => {
  const { home, requests } = mountPages(t);
  const first = importReviewCourses(home, [reviewCourses[0]]);
  await Promise.resolve();
  const staleSuccess = requests[0];
  home.newQuery();
  const second = importReviewCourses(home, [reviewCourses[2]]);
  await home.importOfficialCourses(event({}));
  assert.equal(requests.length, 2);
  const reply = (request, id, row) => request.success({ statusCode: 201, data: {
    timetable_id: id, timetable_access: { token: 'token-' + id, expires_at: '2099-01-01T00:00:00Z' },
    imported_at: '2026-12-14T01:00:00Z', courses: [{ ...row, course_session_id: id + '-session' }], field_issues: [],
  } });
  reply(requests[1], 'A', reviewCourses[2]);
  await second;
  reply(staleSuccess, 'OLD', reviewCourses[0]);
  await first;
  assert.equal(home.timetable.timetable_id, 'A');

  const conversion = selectReviewCourses(home, 0, 1);
  const oldConversion = requests.at(-1);
  const staleImport = importReviewCourses(home, [reviewCourses[0]]);
  await Promise.resolve();
  const oldFailure = requests.at(-1);
  home.newQuery();
  const latest = importReviewCourses(home, [reviewCourses[0]]);
  await Promise.resolve();
  reply(requests.at(-1), 'B', reviewCourses[0]);
  await latest;
  oldFailure.fail({ errMsg: 'request:fail' });
  oldConversion.success({ statusCode: 410, data: { error_code: 'TIMETABLE_EXPIRED' } });
  await Promise.all([conversion, staleImport]);
  assert.equal(home.timetable.timetable_id, 'B');
  assert.equal(home.data.importStatus, 'succeeded');
  assert.equal(home.data.coursePreview, null);
  assert.equal(home.data.targetIndex, 0);
});

test('出发地面板手选校区，关闭后不改写已选起点', t => {
  const { home, requests } = mountPages(t);
  home.openSheet(event({ sheet: 'origin' }));
  home.pickOrigin(event({ index: places.indexOf(campusPlaces['3']) }));
  assert.equal(home.data.originName, '同济大学嘉定校区');
  assert.equal(home.data.sheet, '');
  home.openSheet(event({ sheet: 'origin' }));
  home.closeSheet();
  assert.equal(home.data.originName, '同济大学嘉定校区');
  assert.equal(requests.length, 0);
});

test('手动填写只在对调后有线路时允许互换，保留身份和钟点，按确认结果提交', t => {
  const { home, requests } = mountPages(t);
  home.openManual();
  const to = places.indexOf(campusPlaces['3']);
  for (const id of ['CAMPUS-SP', 'HUB-HQ-RAIL']) {
    const from = places.findIndex(place => place.place_id === id);
    home.edit({ ...formWithDeparture, originIndex: from, destinationIndex: to });
    assert.equal(home.data.canSwap, true);
    home.swapPlaces();
    assert.equal(home.data.canSwap, false);
    home.swapPlaces();
    assert.equal(home.data.form.destinationIndex, from);
    assert.equal(home.data.form.originIndex, to);
    assert.equal(home.data.form.time, '12:30');
    assert.equal(home.data.form.identityIndex, 1);
  }
  home.changeDepartureMode(event({ mode: 'earliest' }));
  home.toggleDeadline();
  home.changeTime(event({ field: 'arrivalDate' }, '2026-11-06'));
  home.submit();
  assert.match(home.data.error, /补齐/);
  assert.equal(requests.length, 0);
  home.changeTime(event({ field: 'arrivalTime' }, '15:00'));
  home.submit();
  assert.equal(requests.length, 1);
  assert.equal(queryState.read().request.conditions.departure_mode, 'earliest');
  assert.equal(requests[0].data.conditions.latest_arrival_at, '2026-11-06T15:00:00+08:00');
});

async function pickSlot(home, sheet, index) {
  home.openSheet(event({ sheet }));
  await home.pickCourse(event({ index }));
}

test('课表两门课自动预览，调整提前量不累扣，确认后只发一次带新期限的查询', reviewHttp, async t => {
  const { home, requests, pending, stack } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.changeOption(event({ index: 1 }));
  await home.importOfficialCourses(event({ sample: 'complete' }));
  await pickSlot(home, 'previousIndex', 1);
  await pickSlot(home, 'targetIndex', 2);
  assert.equal(home.data.coursePreview.deadline, '14:00');
  await home.changeLead(event({}, 1));
  assert.equal(home.data.coursePreview.deadline, '13:55');
  await home.changeLead(event({}, 2));
  assert.equal(home.data.coursePreview.window, '4 小时 10 分钟');
  assert.equal(home.data.coursePreview.deadline, '13:50');
  assert.equal(home.data.courses[1].start_time, '14:00');
  assert.equal(home.courseDraft.form.arrivalTime, '13:50');
  assert.equal(home.courseDraft.request.conditions.latest_arrival_at, '2026-11-06T13:50:00+08:00');
  assert.equal(requests.filter(item => item.url.endsWith('/queries')).length, 0);
  home.applyCourse();
  home.applyCourse();
  await pending.at(-1);
  const calls = requests.filter(item => item.url.endsWith('/queries'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].data.conditions.latest_arrival_at, '2026-11-06T13:50:00+08:00');
  assert.equal(queryState.read().request.interaction_context.condition_origins.latest_arrival_at, 'course');
  assert.match(stack.at(-1).data.view.arrivalLimit, /2026-11-06 13:50/);
  assert.equal(stack.at(-1).data.journeyMode, false);
  stack.at(-1).edit();
  home.newQuery();
  assert.equal(home.data.leadIndex, 0);
  assert.equal(home.data.courses.length, 2);
});

test('预留时间超过课间空档时保留选择并阻止查询，改成相等边界后可以继续', reviewHttp, async t => {
  const { home, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  await importReviewCourses(home, [courses[0], { ...courses[1], start_time: '09:50' }]);
  await pickSlot(home, 'previousIndex', 1);
  await pickSlot(home, 'targetIndex', 2);
  await home.changeLead(event({}, 3));
  assert.equal(home.data.coursePreview, null);
  assert.match(home.data.courseError, /上一门课/);
  home.applyCourse();
  assert.equal(requests.filter(item => item.url.endsWith('/queries') || item.url.endsWith('/journey-comparison')).length, 0);
  await home.changeLead(event({}, 2));
  assert.equal(home.data.coursePreview.window, '0 分钟');
  assert.equal(home.data.coursePreview.deadline, '09:40');
});

test('更换日期只显示对应课次，选课仍传原下标，取消文件选择保留时间预览', reviewHttp, async t => {
  const { home, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  const next = { ...courses[1], date: '2026-11-07' };
  await importReviewCourses(home, [next, courses[1], courses[0]]);
  assert.deepEqual(home.data.days.map(item => item.label), ['11月6日 周五', '11月7日 周六']);
  assert.deepEqual(home.data.dayOptions.map(item => item.index), [3, 2]);
  await pickSlot(home, 'previousIndex', 3);
  await pickSlot(home, 'targetIndex', 2);
  const converted = home.courseDraft;
  assert.equal(requests.at(-1).data.previous_course_session_id, home.data.courses[2].course_session_id);
  wx.chooseMessageFile = options => options.fail({ errMsg: 'chooseMessageFile:fail cancel' });
  wx.getFileSystemManager = () => { throw Error('取消不读取'); };
  await home.importCourseFile();
  assert.equal(home.courseDraft, converted);
  assert.equal(home.data.coursePreview.deadline, '14:00');
  home.changeDay(event({}, 1));
  assert.deepEqual(home.data.dayOptions.map(item => item.index), [1]);
  assert.equal(home.data.previousIndex + home.data.targetIndex, 0);
  assert.equal(home.data.coursePreview, null);
  await pickSlot(home, 'targetIndex', 2);
  assert.equal(home.data.targetIndex, 0);
  await pickSlot(home, 'targetIndex', 1);
  assert.equal(requests.at(-1).data.target_course_session_id, home.data.courses[0].course_session_id);
});

test('缺教室演示从列表进入补录，允许稍后再补，只保存对应行', reviewHttp, async t => {
  const { home, requests } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  await home.importOfficialCourses(event({ sample: 'repair' }));
  assert.equal(home.data.incompleteCount, 1);
  assert.match(home.data.activeCourseImport.clock, /^\d\d-\d\d \d\d:\d\d$/);
  await pickSlot(home, 'previousIndex', 1);
  await pickSlot(home, 'targetIndex', 2);
  const { id, field } = home.data.officialCourseMissing[0];
  assert.equal(field, 'room');
  assert.equal(requests.length, 1);
  home.changeOfficialCourseField(event({ id, field }, '  '));
  assert.equal(home.data.courseRepairPending, false);
  home.changeOfficialCourseField(event({ id, field }, '3102'));
  home.finishReview();
  assert.equal(home.data.officialCourseMissing.length, 0);
  home.openCourseReview();
  assert.equal(home.data.officialCourseMissing[0].value, '3102');
  await home.saveCourseRepairs();
  assert.equal(home.data.courses[0].room, 'A101');
  assert.equal(home.data.courses[1].room, '3102');
  assert.equal(home.data.incompleteCount, 0);
  assert.equal(home.data.targetIndex, 2);
  await home.buildCoursePreview();
  assert.equal(home.data.coursePreview.canQuery, true);
  assert.equal(home.data.coursePreview.leave, '09:40');
  assert.equal(requests.filter(item => item.url.endsWith('/queries') || item.url.endsWith('/journey-comparison')).length, 0);
});
