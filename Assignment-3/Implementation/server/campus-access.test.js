import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAmapRouting } from './amap-routing.js';
import { campusAccess } from './campus-access.js';
import { overviewFacts } from './comparison-facts.js';
import { runCalculation } from './query.js';
import { previewConditions } from './maintenance/preview-samples.js';
import { places } from '../miniprogram/domain/conditions.js';
import { resultsView } from '../miniprogram/domain/presentation.js';
import { comparisonView } from '../miniprogram/domain/comparison.js';
import { journey, readiness } from '../miniprogram/domain/journey.js';

const station = 'METRO-CHANGJIDONGLU';
const base = { ...previewConditions, departure_at: '2026-12-21T09:40:00+08:00' };
const maps = {
  configured: true,
  walking: async (_, to) => to.entrance_id ? { seconds: 1440, meters: 1886 } : { seconds: 600, meters: 750 },
  cycling: async (_, to) => to.entrance_id ? { seconds: 600, meters: 2010 } : { seconds: 240, meters: 790 },
};

function useDemo(t) {
  const last = process.env.JISHICHUFA_PLAN_DATA;
  process.env.JISHICHUFA_PLAN_DATA = fileURLToPath(new URL('../query-design/data/demo-route.json', import.meta.url));
  t.after(() => {
    if (last === undefined) delete process.env.JISHICHUFA_PLAN_DATA;
    else process.env.JISHICHUFA_PLAN_DATA = last;
  });
}

test('高德骑行使用路径规划 2.0 的距离及 cost.duration，缺耗时不补零', async () => {
  const routing = createAmapRouting({ key: 'test', fetcher: async url => {
    assert.equal(url.searchParams.get('show_fields'), 'cost');
    assert.equal(url.searchParams.get('origin'), '121.214160,31.286012');
    const path = { distance: '790' };
    if (url.pathname === '/v5/direction/bicycling') path.cost = { duration: '240' };
    return { ok: true, json: async () => ({ status: '1', route: { paths: [path] } }) };
  } });
  assert.deepEqual(await routing.cycling(base.origin, base.destination), { seconds: 240, meters: 790 });
  assert.equal(await routing.walking(base.origin, base.destination), null);
});

test('地铁首班车倒推出门时间，骑行保留停车与上车余量，切换排序不改到达限制', async t => {
  useDemo(t);
  const conditions = { ...base, departure_at: '2026-12-21T01:59:00+08:00',
    destination: places.find(p => p.place_id === 'CAMPUS-SP'), preferences: ['travel_s'] };
  const request = { query_id: 'first-train', request_revision: 1, conditions, _access: await campusAccess(conditions, maps) };
  const response = await runCalculation('query', request, 'early');
  const bike = response.candidate_outcomes.find(c => c.itinerary?.steps[0].type === 'cycle');
  const { steps, leave_at, arrive_at, travel_s, duration_s } = bike.itinerary;
  assert.equal(steps[0].duration_s, 14 * 60);
  assert.equal(steps[1].type, 'park');
  assert.equal(steps[1].duration_s, 4 * 60);
  assert.equal(steps.find(s => s.type === 'ride').start_at.slice(11, 16), '05:40');
  assert.equal(leave_at.slice(11, 16), '05:20');
  assert.equal(arrive_at.slice(11, 16), '07:11');
  assert.equal(duration_s, 312 * 60);
  assert.equal(travel_s, 111 * 60);
  const limited = await runCalculation('query', { ...request,
    conditions: { ...conditions, preferences: ['duration_s'], latest_arrival_at: '2026-12-21T07:10:00+08:00' },
  }, 'limit');
  assert.equal(limited.overall_state, 'no_match');
  assert.ok(!limited.candidate_outcomes.some(c => c.itinerary));
});

for (const id of ['CAMPUS-SP', 'HUB-HQ-RAIL']) {
  test(id + ' 步行和骑行共用公开版本，分别算班次、停车时间、地图入口及攻略余量', async t => {
    useDemo(t);
    const conditions = { ...base, destination: places.find(p => p.place_id === id) };
    const request = { query_id: 'query', request_revision: 1, conditions, _access: await campusAccess(conditions, maps) };
    const response = await runCalculation('query', request, 'result');
    const [walk, bike] = response.candidate_outcomes.filter(c => c.plan_id.includes('CJDL'));
    assert.notEqual(walk.candidate_id, bike.candidate_id);
    assert.notEqual(walk.itinerary.itinerary_id, bike.itinerary.itinerary_id);
    assert.equal(response.version_refs.filter(p => p.plan_id === bike.plan_id).length, 1);
    assert.equal(bike.itinerary.total_fare_fen, walk.itinerary.total_fare_fen);
    assert.equal(walk.itinerary.walk_distance_m - bike.itinerary.walk_distance_m, 2636);
    assert.deepEqual(bike.itinerary.steps.slice(0, 3).map(s => [s.type, s.duration_s]),
      [['cycle', 840], ['park', 240], ['wait', 300]]);
    assert.equal(walk.itinerary.steps[2].start_at.slice(11, 16), '10:15');
    assert.equal(bike.itinerary.steps[3].start_at.slice(11, 16), '10:03');
    const context = { status: 'complete', request, response, selection: { candidate: bike, resultId: 'result' } };
    const view = comparisonView(context, resultsView(context));
    assert.deepEqual(view.plans.filter(p => p.approach).map(p => p.approach.text), ['骑行 14 分钟', '步行 34 分钟']);
    const pair = { ...response, ranking: { ...response.ranking, ranked: [bike, walk].map(c => c.itinerary.itinerary_id) } };
    const advice = overviewFacts(pair);
    assert.match(advice.choices[0], /骑行比步行.*少走 2636 米/);
    assert.doesNotMatch(advice.details.join(''), /原站改乘/);
    const trip = journey(context);
    const walking = journey({ ...context, selection: { ...context.selection, candidate: walk } });
    assert.match(walking.credential, /北门步行至昌吉东路站/);
    assert.match(trip.credential, /北门骑行至昌吉东路站/);
    assert.equal(trip.credential.replace('骑行至', '步行至'), walking.credential);
    if (id === 'CAMPUS-SP') {
      assert.equal(trip.rows.find(row => row.line === '10号线').color, '#9b6bb3');
    }
    assert.equal(trip.first.accessMs, 1080000);
    assert.equal(trip.first.stop, '昌吉东路站（1号口）');
    assert.equal(trip.first.coords.longitude, 121.200946);
    assert.deepEqual(response._guide_snapshot[bike.itinerary.itinerary_id][0].boarding_point.coordinates, trip.first.coords);
    assert.equal(readiness(trip, trip.startAt).tone, 'safe');
    assert.equal(readiness(trip, trip.startAt + 301000).missed, true);
  });
}

test('使用本次授权位置，骑行失败仍返回步行，未配置时不生成骑行', async () => {
  const origin = { ...base.origin, selection_source: 'authorized_location', longitude: 121.215 };
  const starts = [];
  const access = await campusAccess({ ...base, origin }, { ...maps,
    walking: async (from, to) => { starts.push(from); return maps.walking(from, to); },
    cycling: async () => { throw Error('unavailable'); },
  });
  assert.ok(starts.includes(origin));
  assert.equal(access.routes[station].walk.seconds, 2040);
  assert.equal(access.routes[station].cycle, null);
  assert.match(access.notice, /骑行/);
  assert.equal((await campusAccess(base, { configured: false })).routes, undefined);
  assert.equal(await campusAccess({ ...base, destination: { place_id: null } }, maps), undefined);
});

test('同一线路两个调整建议，确认骑行后使用原接驳数据重新匹配班次', async t => {
  useDemo(t);
  const conditions = { ...base, latest_arrival_at: '2026-12-21T11:00:00+08:00' };
  const request = { query_id: 'before', request_revision: 1, conditions, _access: await campusAccess(conditions, maps) };
  const trial = { request, confirmed_at: '2026-12-20T10:00:00+08:00' };
  const result = await runCalculation('trial', { ...trial, action: 'evaluate' }, 'late');
  const bike = result.query_response.candidate_outcomes.find(c => c.access_mode === 'cycle');
  assert.ok(result.adjustment_options.includes(bike.candidate_id));
  const applied = await runCalculation('trial', { ...trial, action: 'confirm',
    suggested_departure_at: bike.diagnosis.trial_adjustment.suggested_departure_at,
    target_plan_id: bike.plan_id, target_access_mode: bike.access_mode, expected_version_id: bike.version_id,
    new_query_id: 'after', new_request_revision: 2 }, 'adjusted');
  assert.equal(applied.applied, true);
  assert.equal(applied.verification.itinerary.steps[0].type, 'cycle');
  assert.equal(applied.verification.itinerary.steps[1].duration_s, 240);
  assert.ok(applied.verification.arrival_margin_s >= 0);
});
