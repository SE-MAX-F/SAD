import assert from 'node:assert/strict';
import test from 'node:test';
import { rankTrips } from './comparison-views.js';
import { journeyComparison } from './journey-comparison.js';
import { getResult } from './result-access.js';
import { explainResult, handleExplanation } from './result-handlers.js';

test('偏好并列只在同组次指标齐全时细分，未知费用不按零元比较', () => {
  const trips = [['A', 100, 800], ['B', 100, 500], ['C', 100, null], ['D', 120, 500], ['E', 120, 300]]
    .map(([id, duration_s, total_fare_fen]) => ({ plan_id: id, itinerary_id: id, duration_s, total_fare_fen,
      fare_complete: total_fare_fen !== null, transfer_count: 1 }));
  assert.deepEqual(rankTrips(trips, []).ranked, ['A', 'B', 'C', 'E', 'D']);
  const fares = rankTrips(trips, ['total_fare_fen']);
  assert.deepEqual(fares.ranked, ['E', 'B', 'D', 'A']);
  assert.equal(fares.tie_breaker, 'duration_s');
  assert.deepEqual(fares.unranked, ['C']);
  const multi = rankTrips(trips, ['transfer_count', 'duration_s']);
  assert.deepEqual(multi.ranked, ['A', 'B', 'C', 'D', 'E']);
  assert.equal(multi.tie_breaker, undefined);
});

function example() {
  const departure_at = '2026-12-21T09:00';
  const bus = { id: 'bus', duration_s: 3600, walk_distance_m: 200, fare_yuan: 3, arrive_at: '2026-12-21T10:00',
    legs: [{ kind: '乘车', title: '测试公交', from: '合成起点', to: '合成终点' }] };
  const metro = { ...bus, id: 'metro', duration_s: 1800, walk_distance_m: 500, arrive_at: '2026-12-21T09:30',
    legs: [{ kind: '乘车', title: '地铁11号线(测试方向)' }] };
  const shuttle = { ...bus, id: 'shuttle', shuttle_at: '10:15', title: '测试班车', reservation_state: 'required',
    duration_s: 1200, elapsed_s: 5400, walk_distance_m: 50, fare_yuan: null, arrive_at: '2026-12-21T10:30' };
  const comparison = journeyComparison({ departure_at, groups: [
    { kind: 'public', plans: [bus, metro] }, { kind: 'shuttle', plans: [shuttle] },
  ] }, {});
  const request = { params: { result_id: comparison.result_id }, get: () => 'Bearer ' + comparison.result_access.token };
  const response = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  return { request, response, comparison };
}

test('高德和校车只排一个首位，少步行保留一小时晚到提醒，模型每批只调用一次', async () => {
  const { request, response, comparison } = example();
  const { sort_views: views } = comparison;
  assert.deepEqual(views.duration_s.ranking.ranked, ['metro', 'bus', 'shuttle']);
  assert.deepEqual(views.travel_s.ranking.ranked, ['shuttle', 'metro', 'bus']);
  assert.match(views.travel_s.summary, /出门后少用 10 分钟.*晚到 1 小时/);
  assert.deepEqual(views.total_fare_fen.ranking.unranked, ['shuttle']);
  assert.deepEqual(views.walk_distance_m.ranking.ranked, ['shuttle', 'bus', 'metro']);
  assert.equal(views.walk_distance_m.walk_time_warning.earlier_by_s, 3600);
  const { result } = getResult(request, response, comparison.result_id, true);
  const calls = [];
  const model = async (task, data) => {
    calls.push({ task, data });
    return { output: { result_id: comparison.result_id,
      by_sort: Object.fromEntries(Object.keys(data.views).map(key => [key, 'F-1'])), text: '虚构费用' } };
  };
  const resultText = await explainResult(result, undefined, model, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].task, 'sorted_overviews');
  assert.doesNotMatch(JSON.stringify(calls[0]), /合成起点|合成终点|latitude|longitude/);
  const { by_sort } = resultText.explanation;
  assert.equal(Object.keys(by_sort).length, 5);
  assert.match(by_sort.travel_s, /出门后少用 10 分钟.*晚到 1 小时/);
  assert.deepEqual(Object.keys(by_sort), Object.keys(views));
  assert.match(by_sort.duration_s.split('\n')[0], /11号线比测试公交早到 30 分钟/);
  assert.match(by_sort.walk_distance_m, /晚到 1 小时/);
  assert.match(by_sort.total_fare_fen, /票价均为 3 元/);
  assert.doesNotMatch(JSON.stringify(by_sort), /虚构费用|undefined|09:00 发车/);
  const invalid = async (...args) => {
    const reply = await model(...args);
    reply.output.by_sort.walk_distance_m = 'F-99';
    return reply;
  };
  assert.equal((await explainResult(result, undefined, invalid, true)).status, 502);
});

test('自选路线凭据仅供整页建议，拒绝跨排序复用操作号或指定行程', async () => {
  const { request, response, comparison } = example();
  assert.equal(getResult(request, response), null);
  assert.equal(response.code, 403);
  const context = getResult(request, response, comparison.result_id, true);
  const operation = 'same-operation';
  request.body = { query_id: comparison.query_id, request_revision: comparison.request_revision,
    explanation_operation_id: operation, all_sorts: true, itinerary_id: 'bus' };
  await handleExplanation(request, response);
  assert.equal(response.code, 400);
  delete request.body.itinerary_id;
  context.operations.set(operation, { allSorts: false });
  await handleExplanation(request, response);
  assert.equal(response.code, 409);
  assert.equal(response.body.error_code, 'EXPLANATION_OPERATION_CONFLICT');
});
