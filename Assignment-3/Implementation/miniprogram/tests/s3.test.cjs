const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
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
  const pending = [];
  const stack = [];
  let definition;
  global.Page = (page) => { definition = page; };
  const mount = (url) => {
    const path = '..' + url;
    delete require.cache[require.resolve(path)];
    require(path);
    const page = { ...definition, data: structuredClone(definition.data),
      setData(patch) { Object.assign(this.data, patch); } };
    stack.push(page);
    page.onLoad?.();
    page.onShow?.();
    return page;
  };
  global.wx = {
    request(options) {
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
  return { stack, requests, pending, mount, home: mount('/pages/query/index') };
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

test('正式自然语言识别凭据样式后清空输入且不发送请求', async t => {
  const { home, requests } = mountPages(t);
  home.changeNaturalText(event({}, 'sk-' + 'z'.repeat(32)));
  assert.equal(home.data.naturalText, '');
  assert.match(home.data.naturalError, /包含访问凭据/);
  await home.sendNatural();
  assert.equal(requests.length, 0);
});

test('正式课表覆盖单课缺项、双课确认和当前攻略追问', {
  skip: !process.env.JIGO_S3C_TEST_URL,
}, async t => {
  const { home, stack, requests, pending } = useExpress(t, process.env.JIGO_S3C_TEST_URL);
  home.changeCourseJson(event({}, JSON.stringify([{ ...courses[1], start_time: '' }])));
  await home.importOfficialCourses(event({}));
  assert.ok(home.data.importIssues.some(issue => issue.includes('start_time')));
  await home.importOfficialCourses(event({ sample: 'complete' }));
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
  assert.equal(requests.filter(item => item.url.endsWith('/queries')).length, 0);
  home.applyCourse();
  await pending.at(-1);
  assert.deepEqual(requests.at(-1).data, approved);
  const results = stack.at(-1);
  assert.deepEqual(results.data.view.plans.map(item => item.arrival), ['11:00', '11:31', '13:15']);
  results.openGuide(event({ id: results.data.view.plans[0].id }));
  await Promise.all(pending.slice(-2));
  const guide = stack.at(-1);
  await guide.ask(event({ question: '在哪上车？' }));
  assert.equal(guide.data.answer.mode, 'template');
  assert.match(guide.data.answer.text, /F楼南侧|F 楼南侧/);
  assert.ok(guide.data.answer.sources.length);
  await guide.ask(event({ question: '要预约吗？' }));
  assert.match(guide.data.answer.text, /同济大学移动门户/);
  assert.equal(requests.filter(item => item.url.endsWith('/queries')).length, 1);
  guide.back();
  results.edit();
  home.timetable = { ...home.timetable, timetable_id: 'expired-acceptance-case' };
  await home.buildCoursePreview();
  assert.match(home.data.courseError, /重新导入/);
  assert.equal(home.data.courses.length, 0);
});

test('攻略切换乘车段后丢弃旧回答', async t => {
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
  assert.ok(item.delay && item.evidence && item.trialTrips);
  wx.showModal = options => { options.success({ confirm: false }); options.complete(); };
  results.confirmAdjustment(event({ id: item.id }));
  assert.equal(requests.length, 1);
  wx.showModal = options => { options.success({ confirm: true }); options.complete(); };
  results.confirmAdjustment(event({ id: item.id }));
  await pending[1];
  assert.equal(requests.length, 2);
  assert.equal(requests[1].data.adjustment_selection.result_id, original.result_id);
  assert.notEqual(requests[1].data.query_id, request.query_id);
  assert.ok(requests[1].data.request_revision > request.request_revision);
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
  assert.match(guide.data.versionNotice, /V-JD-SP-SHUTTLE-2/);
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
  assert.equal(requests.length, 1);

  home.changeAnswer(event({}, '09:40'));
  const second = home.sendNatural();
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
  assert.deepEqual(requests[2].data, ready);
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
  assert.deepEqual(requests[0].data.conditions, {
    ...expected.query_request_by_duration.conditions, preferences: [],
  });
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
  assert.deepEqual(stack[1].data.view.plans.map((item) => item.arrival), ['11:00', '11:31', '13:15']);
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
    assert.equal(guide.steps.length, 4);
    assert.deepEqual(guide.steps.filter((step) => step.ride).map((step) => step.tripId), expectedPlan.selected_trips);
    assert.deepEqual(guide.sources.map((source) => source.evidence_id), result.sources
      .filter((source) => actual.source_refs.includes(source.evidence_id)).map((source) => source.evidence_id));
    assert.match(guide.reservationNote, /未提供预约状态/);
    assert.match(guide.boardingNote, /站点名称、地址和坐标缺项/);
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
  assert.equal(stack[1].data.view.plans.at(-1).unranked, true);
  assert.equal(stack[1].data.view.plans.at(-1).fare, '总费用未知');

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
  assert.match(stack[1].data.view.inputSource, /courses-v1/);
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

test('S3B-03 RF-03 时间按钮与自然语言共用冲突确认，取消无查询，保留与保存后续查', async (t) => {
  const { home, stack, requests } = mountPages(t);
  queryState.edit(courseInput.generate(courses, previous, target, formWithDeparture).draft);
  home.onShow();
  home.enableNatural();
  const original = queryState.readForm();
  const revision = queryState.readRevision();
  home.changeIntent(event({ intent: 'now' }));
  assert.equal(home.data.timeChoice.conflict, 'earliest');
  home.submit();
  home.resolveTimeChoice(event({ action: 'cancel' }));
  assert.equal(requests.length, 0);
  assert.equal(queryState.readRevision(), revision);
  await send(home, 'now');
  assert.equal(requests.length, 0);
  assert.equal(home.data.timeChoice.conflict, 'earliest');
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
  assert.equal(requests[1].data.interaction_context.condition_origins.departure_at, 'user');
  assert.equal(requests[1].data.interaction_context.condition_origins.latest_arrival_at, 'course');
});

test('S3B-04 RF-04 现在出发的条件一致，按钮等待提交，完整自然语言自动提交', async (t) => {
  const { home, stack, requests } = mountPages(t);
  home.loadNormal();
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
