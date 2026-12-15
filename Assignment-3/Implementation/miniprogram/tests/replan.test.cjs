const test = require('node:test');
const assert = require('node:assert/strict');
const { response } = require('../fixtures/normal');
const { normalForm } = require('../domain/conditions');
const { guideView } = require('../domain/presentation');
const { journey } = require('../domain/journey');
const { samePlan } = require('../domain/replan');
const { createQueryState } = require('../state/query');

const at = time => '2026-11-02T' + time + ':00+08:00';

function answer(request, time = '17:50') {
  const result = structuredClone(response);
  result.query_id = request.query_id;
  result.result_id = 'R-' + request.query_id;
  result.request_revision = request.request_revision;
  result.conditions = { ...request.conditions, departure_at: at(time) };
  result.candidate_outcomes[0].itinerary.query_id = request.query_id;
  return result;
}

function selected(patch) {
  const state = createQueryState();
  state.edit({ ...normalForm(), ...patch });
  const { request } = state.start();
  state.complete(request, answer(request));
  assert.ok(state.select(response.ranking.ranked[0]));
  return state;
}

test('按现在重算沿用起终点、身份、行李、偏好和到达要求，先预览后采纳', () => {
  const state = selected({ arrivalDate: '2026-11-02', arrivalTime: '20:00', preferences: ['transfer_count'] });
  const base = state.read();
  const original = structuredClone(base);
  const form = state.readForm();
  const revision = state.readRevision();
  const { request } = state.prepareNow();
  const { departure_at, ...kept } = original.request.conditions;
  assert.deepEqual(request.conditions, kept);
  assert.equal(request.interaction_context.departure_intent, 'now');
  assert.equal(request.interaction_context.condition_origins.departure_at, 'user');
  const result = answer(request);
  const better = structuredClone(result.candidate_outcomes[0]);
  better.itinerary.itinerary_id = 'I-B';
  better.itinerary.plan_id = better.plan_id = 'P-B';
  result.candidate_outcomes.push(better);
  result.ranking.ranked.unshift('I-B');
  const { context } = state.previewNow(base, request, result);
  assert.equal(context.selection.candidate, better);
  assert.equal(guideView(context).resultId, result.result_id);
  assert.equal(journey(context).start, '17:50');
  assert.equal(state.read(), base);
  assert.deepEqual(base, original);
  assert.equal(state.readForm(), form);
  assert.equal(state.readRevision(), revision);
  assert.ok(state.adoptNow(base, context));
  assert.equal(state.read(), context);
  assert.equal(state.readForm().departureIntent, 'now');
  assert.equal(state.readRevision(), request.request_revision);
  assert.equal(state.adoptNow(base, context), false);
});

test('服务端时间不得早于课表和手动设置两者中较晚的下限，保留来源与校区精度', () => {
  const state = selected({ courseLowerBound: at('17:40'), departureMode: 'earliest',
    courseSources: { origin: '前一门课', latest_arrival_at: '下一门课' },
    arrivalDate: '2026-11-02', arrivalTime: '19:25' });
  const base = state.read();
  const { request } = state.prepareNow();
  assert.equal(request.conditions.departure_mode, undefined);
  assert.equal(request.conditions.departure_at, undefined);
  assert.equal(request.interaction_context.place_precision.origin, 'campus');
  assert.equal(request.interaction_context.condition_origins.latest_arrival_at, 'course');
  assert.match(state.previewNow(base, request, answer(request, '17:47')).error, /最早可离开/);
  const check = state.prepareNow().request;
  const { context } = state.previewNow(base, check, answer(check));
  assert.ok(state.adoptNow(base, context));
  assert.equal(state.readForm().courseLowerBound, at('17:40'));
  const again = state.prepareNow().request;
  assert.match(state.previewNow(context, again, answer(again, '17:49')).error, /最早可离开/);
  const course = selected({ departureOrigin: 'course', courseLowerBound: at('17:50') });
  const next = course.prepareNow().request;
  assert.equal(next.interaction_context.condition_origins.departure_at, 'user');
  assert.match(course.previewNow(course.read(), next, answer(next, '17:45')).error, /最早可离开/);
});

test('无结果、条件不符、超出期限和错误响应都保留原攻略', () => {
  const state = selected({ arrivalDate: '2026-11-02', arrivalTime: '19:25' });
  const base = state.read();
  for (const change of [
    result => { result.overall_state = 'no_match'; },
    result => { result.overall_state = 'service_failed'; },
    result => { result.conditions.identity_category = 'staff'; },
    result => { result.conditions.preferences = ['total_fare_fen']; },
    result => { result.conditions.departure_at = at('20:00'); },
    result => { delete result.conditions.latest_arrival_at; },
    result => { result.candidate_outcomes[0].itinerary.arrive_at = at('19:26'); },
    result => { result.ranking.ranked = ['I-MISSING']; },
    result => { result.candidate_outcomes.unshift(null); },
    result => { result.query_id = 'Q-expired'; },
  ]) {
    const { request } = state.prepareNow();
    const result = answer(request);
    change(result);
    assert.ok(state.previewNow(base, request, result).error);
    assert.equal(state.read(), base);
  }
});

test('未设置乘车身份重算后继续查公共交通，保留校区和最晚到达时间', () => {
  const state = selected({ identityIndex: 0, departureIntent: 'now', arrivalDate: '2026-11-02',
    arrivalTime: '20:00', courseSources: { destination: '下一门课', latest_arrival_at: '下一门课' } });
  const base = state.read();
  const { request } = state.prepareNow();
  assert.equal(request.conditions.identity_category, null);
  assert.equal(request.conditions.latest_arrival_at, at('20:00'));
  assert.equal(request.interaction_context.place_precision.destination, 'campus');
  const { context } = state.previewNow(base, request, answer(request));
  assert.ok(state.adoptNow(base, context));
  assert.equal(state.readForm().courseSources.latest_arrival_at, '下一门课');
});

test('新重算、切换方案或重填会让过期回调和旧预览失效', () => {
  assert.ok(createQueryState().prepareNow().error);
  const state = selected();
  const base = state.read();
  const first = state.prepareNow().request;
  const second = state.prepareNow().request;
  assert.notEqual(first.query_id, second.query_id);
  assert.ok(state.previewNow(base, first, answer(first)).error);
  const result = answer(second);
  result.ranking.unranked = result.ranking.ranked;
  result.ranking.ranked = [];
  const { context } = state.previewNow(base, second, result);
  assert.ok(context);
  const third = state.prepareNow().request;
  assert.equal(state.adoptNow(base, context), false);
  state.select(response.ranking.ranked[0]);
  assert.ok(state.previewNow(base, third, answer(third)).error);
  const fourth = state.prepareNow().request;
  const previous = state.read();
  const checked = state.previewNow(previous, fourth, answer(fourth)).context;
  state.reset();
  assert.equal(state.adoptNow(previous, checked), false);
  assert.equal(state.read(), null);
});

test('复查忽略自然流逝的候车时间，班次、版本、到达或费用变化需要重新确认', () => {
  const state = selected();
  const base = state.read();
  const { request } = state.prepareNow();
  const next = answer(request, '17:51');
  const itinerary = next.candidate_outcomes[0].itinerary;
  itinerary.duration_s -= 60;
  itinerary.steps[0].start_at = at('17:51');
  itinerary.steps[0].end_at = itinerary.steps[1].start_at = at('18:03');
  itinerary.steps[1].duration_s -= 60;
  const { context } = state.previewNow(base, request, next);
  assert.equal(samePlan(base, context), true);
  for (const change of [
    item => { item.version_id += '-2'; },
    item => { item.plan_id += '-2'; },
    item => { item.steps[5].trip_id += '-2'; },
    item => { item.selected_trips[0] += '-2'; },
    item => { item.steps[2].start_at = at('18:11'); },
    item => { item.arrive_at = at('19:27'); },
    item => { item.total_fare_fen += 100; },
  ]) {
    const changed = structuredClone(context);
    change(changed.selection.candidate.itinerary);
    assert.equal(samePlan(context, changed), false);
  }
});
