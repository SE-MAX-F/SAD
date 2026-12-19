import assert from 'node:assert/strict';
import test from 'node:test';
import { createAmapRouting } from './amap-routing.js';
import { boardingWalk, handleBoardingWalk } from './journey-comparison.js';

const origin = { name: '合成起点', longitude: 121.2, latitude: 31.28, coordinate_system: 'GCJ-02' };
const destination = { ...origin, name: '合成上车点', longitude: 121.205 };
const input = { origin, destination };
function provider(route, calls = []) {
  return createAmapRouting({ key: 'test-only', fetcher: async url => {
    calls.push(url);
    return { ok: true, json: async () => ({ status: '1', route }) };
  } });
}

test('步行导航按高德分段还原经纬度、次序与指令，普通算路不加载几何数据', async () => {
  const calls = [];
  const maps = provider({ paths: [{ cost: { duration: '380' }, distance: '476', steps: [
    { instruction: '向东步行', step_distance: '190', polyline: '121.2,31.28;121.202,31.28' },
    { instruction: '到达上车点', step_distance: '286', polyline: '121.202,31.28;121.205,31.28' },
  ] }] }, calls);
  assert.deepEqual(await maps.walking(origin, destination), { seconds: 380, meters: 476 });
  const route = await boardingWalk(input, maps);
  assert.equal(calls[0].searchParams.get('show_fields'), 'cost');
  assert.equal(calls[1].pathname, '/v5/direction/walking');
  assert.equal(calls[1].searchParams.get('show_fields'), 'cost,polyline,navi');
  assert.equal(calls[1].searchParams.get('origin'), '121.200000,31.280000');
  assert.equal(calls[1].searchParams.get('destination'), '121.205000,31.280000');
  assert.equal(route.duration_s, 380);
  assert.equal(route.distance_m, 476);
  assert.deepEqual(route.steps.map(s => s.instruction), ['向东步行', '到达上车点']);
  assert.deepEqual(route.steps[1].points[1], { longitude: 121.205, latitude: 31.28 });
  assert.ok(!JSON.stringify(route).includes('test-only'));
});

test('骑行使用高德 bicycling 的分段指令与折线，非法模式不会变成步行', async () => {
  const calls = [];
  const maps = provider({ paths: [{ duration: '90', distance: '220', steps: [
    { instruction: '向东骑行', step_distance: 220, polyline: '121.2,31.28;121.205,31.28' },
  ] }] }, calls);
  const route = await boardingWalk({ ...input, mode: 'cycle' }, maps);
  assert.equal(route.duration_s, 90);
  assert.equal(calls[0].pathname, '/v5/direction/bicycling');
  assert.equal(calls[0].searchParams.get('show_fields'), 'cost,polyline,navi');
  assert.equal(route.steps[0].instruction, '向东骑行');
  await assert.rejects(boardingWalk({ ...input, mode: 'drive' }, maps), RangeError);
  assert.equal(calls.length, 1);
});

test('骑行预览经北门，偏航后已出校则不折返，缺任一段保留重新规划入口', async () => {
  const { cycleToChangji } = await import('./campus-access.js');
  const campus = { ...origin, place_id: 'CAMPUS-JD', latitude: 31.286012, longitude: 121.21416 };
  const access = await cycleToChangji(campus, { cycling: async () => ({ meters: 90, seconds: 25 }) });
  const ride = { mode: 'cycle', origin: campus, destination: access.point };
  const maps = { async cyclingGuide(a, b) {
    return { distance_m: 90, duration_s: 25, steps: [{ instruction: '沿路骑行到达目的地', points: [a, b] }] };
  } };
  const both = await boardingWalk(ride, maps);
  assert.equal(both.via, '嘉定校区北门');
  assert.equal(both.distance_m, 180);
  assert.equal(both.duration_s, 50);
  assert.equal(both.via_step_count, 1);
  assert.match(both.steps[0].instruction, /经嘉定校区北门/);
  assert.doesNotMatch(both.steps[0].instruction, /目的地/);
  assert.equal((await boardingWalk({ ...ride, passed_gate: true }, maps)).steps.length, 1);
  assert.equal((await boardingWalk({ ...ride, origin: { ...campus, latitude: 31.293 } }, maps)).steps.length, 1);
  await assert.rejects(boardingWalk(ride, {
    cyclingGuide: (a, b) => a === campus ? maps.cyclingGuide(a, b) : null,
  }), /完整骑行路线/);
});

test('上车点缺失、坐标系不明或越界时阻止外呼，起终点相同返回零步行', async () => {
  const maps = { walkingGuide: () => assert.fail('无须调用高德') };
  for (const point of [null, { ...origin, coordinate_system: 'WGS-84' }, { ...origin, longitude: 0 },
    { ...origin, longitude: '121' }, { ...origin, latitude: NaN }]) {
    await assert.rejects(boardingWalk({ origin: point, destination }, maps), RangeError);
    await assert.rejects(boardingWalk({ origin, destination: point }, maps), RangeError);
  }
  assert.deepEqual(await boardingWalk({ origin, destination: origin }, maps), { distance_m: 0, duration_s: 0, steps: [] });
  const response = { set(k, v) { this[k] = v; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await handleBoardingWalk({ body: {} }, response);
  assert.equal(response.code, 422);
  assert.equal(response['Cache-Control'], 'no-store');
});

test('高德缺少步骤、折线损坏或没有指令时不绘制直线替代路线', async () => {
  for (const steps of [[], [{ instruction: '步行' }], [{ polyline: '121,31;121.1,31' }],
    [{ instruction: '步行', polyline: '121,31;bad;121.1,31' }]]) {
    await assert.rejects(boardingWalk(input, provider({ paths: [{ distance: '200', duration: '150', steps }] })), /完整步行路线/);
  }
});

test('公交方案保留高德提供的入口坐标、方向、途经站和各段时间，缺入口时用上车站', async () => {
  const line = {
    name: '地铁11号线(花桥--迪士尼)', departure_stop: { name: '合成甲', location: '121.21,31.28',
      entrance: { name: '1号口', location: '121.205,31.28' } },
    arrival_stop: { name: '合成乙' }, via_stops: [{ name: '合成中间站' }], cost: { duration: '380' },
  };
  const maps = provider({ transits: [{ cost: { duration: '660' }, segments: [
    { walking: { distance: '465', cost: { duration: '280' } }, bus: { buslines: [line] } },
  ] }] });
  const [plan] = await maps.transit(origin, destination, 0);
  assert.equal(plan.legs[0].duration_s, 280);
  const ride = plan.legs[1];
  assert.deepEqual(ride.point, { ...destination, name: '合成甲站1号口' });
  assert.equal(ride.direction, '迪士尼');
  assert.equal(ride.duration_s, 380);
  assert.deepEqual(ride.stops, ['合成中间站']);
  delete line.departure_stop.entrance;
  const [bus] = await maps.transit(origin, destination, 0);
  assert.equal(bus.legs[1].point.longitude, 121.21);
  assert.equal(bus.legs[1].point.name, '合成甲');
});
