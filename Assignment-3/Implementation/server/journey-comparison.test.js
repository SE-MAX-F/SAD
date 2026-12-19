import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { compareJourneys, journeyComparison } from './journey-comparison.js';
import { createTripRouter, readShuttleTimetable } from './maintenance/trips.js';

const date = '2026-12-18';
const asPoint = (name, longitude, latitude) => ({ name, longitude, latitude, coordinate_system: 'GCJ-02' });
const jd = asPoint('嘉定校区', 121.21416, 31.286012);
const sp = asPoint('四平路校区', 121.50225, 31.282587);
const map = {
  async walking() { return { seconds: 360, meters: 440 }; },
  async transit() { return [{ id: 'transit', title: '地铁11号线', duration_s: 6000, legs: [] }]; },
};

const request = (origin, destination, time) => ({
  origin, destination, departure_mode: 'scheduled', departure_at: date + 'T' + time + ':00+08:00',
  identity_category: 'student',
});

const custom = request({ ...jd, place_id: 'CAMPUS-JD' }, asPoint('合成目的地', 121.25, 31.33), '09:40');
const noTrips = () => ({ trips: [], rules: {} });
const metro = { id: 'amap-0', title: '地铁11号线', duration_s: 1800, fare_yuan: 5, walk_distance_m: 2600,
  legs: [{ kind: '步行', distance_m: 2400 }, { kind: '乘车', from: '昌吉东路', title: '地铁11号线', to: '嘉定新城' },
    { kind: '步行', distance_m: 200 }] };

test('自选终点保留原路线，按骑行两段及停车后的时刻查地铁，保留进出站步行和票价', async () => {
  const now = Date.parse(custom.departure_at);
  const rides = [];
  const origin = { ...custom.origin, selection_source: 'authorized_location', longitude: 121.215 };
  const amap = {
    async cycling(from, to) { rides.push([from, to]); return { seconds: 300, meters: 1000 }; },
    async transit(from, to, at) {
      if (from === origin) return [metro];
      assert.equal(at, now + 840000);
      assert.equal(to, custom.destination);
      assert.match(from.name, /昌吉东路站1号/);
      return [{ ...metro, duration_s: 800, walk_distance_m: 297,
        legs: [{ kind: '步行', distance_m: 97 }, ...metro.legs.slice(1)] }];
    },
  };
  const run = async deadline => (await compareJourneys({
    ...custom, departure_mode: 'now', origin, latest_arrival_at: deadline && date + 'T' + deadline + ':00+08:00',
  }, { amap, now: () => now, timetable: noTrips })).groups[0].plans;
  const [bike, walk] = await run();
  assert.equal(rides[0][0], origin);
  assert.equal(rides[0][1], rides[1][0]);
  assert.equal(rides[0][1].name, '嘉定校区北门');
  assert.equal(walk, metro);
  assert.notEqual(bike.id, walk.id);
  assert.deepEqual(bike.legs.map(l => l.kind), ['骑行', '停车', '步行', '乘车', '步行']);
  assert.equal(bike.legs[0].distance_m, 2000);
  assert.equal(bike.legs[1].duration_s, 240);
  assert.equal(bike.duration_s, 1640);
  assert.equal(bike.arrive_at, date + 'T10:07');
  assert.equal(bike.walk_distance_m, 297);
  assert.equal(bike.fare_yuan, 5);
  assert.equal((await run('10:08')).length, 1);
  assert.equal((await run('10:07')).length, 0);
});

test('骑行分段失败、后续地铁无数据或首站不符时保留原方案，其他起点和收录方向不补查', async () => {
  for (const mode of ['missing', 'failed', 'other', 'empty', 'known', 'far', 'reverse']) {
    let count = 0;
    const amap = {
      async cycling() { count++; return mode === 'missing' ? null : { seconds: 240, meters: 900 }; },
      async transit(from) {
        if (!from.name.includes('出入口')) return [metro];
        if (mode === 'failed') throw new Error('unavailable');
        if (mode === 'empty') return [];
        return [{ ...metro, legs: [{ kind: '乘车', title: '地铁11号线', from: '上海汽车城' }] }];
      },
    };
    const input = mode === 'reverse' ? request(sp, jd, '09:40')
      : mode === 'far' ? { ...custom, origin: { ...sp, place_id: 'CAMPUS-JD', selection_source: 'authorized_location' } }
      : mode === 'known' ? { ...custom, destination: { ...sp, place_id: 'CAMPUS-SP' } } : custom;
    const { groups } = await compareJourneys(input, { amap, timetable: noTrips });
    assert.deepEqual(groups[0].plans, [metro]);
    assert.equal(count, ['known', 'far', 'reverse'].includes(mode) ? 0 : 2);
  }
});

test('嘉定与四平路往返都返回公交组和校车组，校车匹配实际站点', async () => {
  for (const [a, b, boarding] of [[jd, sp, /复楼/], [sp, jd, /赤峰路200号/]]) {
    const { groups } = await compareJourneys(request(a, b, '07:30'), {
      amap: map,
      timetable: () => readShuttleTimetable(undefined, undefined, { includeReverse: true }),
    });
    assert.deepEqual(groups.map(({ kind, state }) => [kind, state]), [['public', 'results'], ['shuttle', 'results']]);
    assert.match(groups[1].plans[0].boarding, boarding);
    const teacher = groups[1].plans.find(({ vehicle_type }) => vehicle_type === 'teacher_shuttle');
    assert.equal(teacher.reservation_state, 'required');
    assert.match(teacher.reservation, /学生请提前预约.*未预约的学生可现场排队，临发车时仍有余座方可上车/);
    assert.equal(groups[1].plans[0].legs[0].distance_m, 440);
  }
});

test('已有维护库升级教师班车旧默认规则并保留自定义字段', (t) => {
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  const options = { database, authorizeMaintenance: (_request, _response, next) => next() };
  createTripRouter(options);
  const read = database.prepare("SELECT revision, details_json FROM maintenance_trip_rules WHERE type = 'teacher_shuttle'");
  const seeded = read.get();
  const previous = {
    ...JSON.parse(seeded.details_json),
    reservation: '微信「同济大学移动门户」小程序「班车预约」；每天 6:00 开放次日班次预约，所乘班次须与预约班次一致。学生须出示预约成功凭证，持校医院转诊单可免预约乘坐一次。',
    fare: '按本校公开票价刷卡。',
  };
  database.prepare("UPDATE maintenance_trip_rules SET details_json = ? WHERE type = 'teacher_shuttle'").run(JSON.stringify(previous));
  assert.match(readShuttleTimetable(database).rules.teacher_shuttle.reservation, /临发车时仍有余座方可上车/);
  assert.equal(JSON.parse(read.get().details_json).reservation, previous.reservation);
  createTripRouter(options);
  createTripRouter(options);
  const updated = read.get();
  assert.equal(updated.revision, seeded.revision + 1);
  assert.deepEqual(JSON.parse(updated.details_json), { ...JSON.parse(seeded.details_json), fare: previous.fare });
});

test('旧版补查只读取所缺的校车车型，并沿用维护端发车时刻', async () => {
  const timetable = readShuttleTimetable();
  timetable.trips = timetable.trips.map(trip => trip.type === 'fixed_shuttle' && trip.departure_start === '12:15'
    ? { ...trip, departure_start: '09:55' } : trip);
  const transitCalls = [];
  const amap = { ...map, async transit(a, b) { transitCalls.push([a, b]); return []; } };
  const result = await compareJourneys({
    ...request(jd, sp, '09:30'), latest_arrival_at: date + 'T11:15:00+08:00',
    shuttle_only: true, shuttle_types: ['fixed_shuttle'],
  }, { amap, timetable: () => timetable });
  assert.deepEqual(result.groups.map(group => group.kind), ['shuttle']);
  assert.deepEqual(result.groups[0].plans.map(plan => [plan.vehicle_type, plan.shuttle_at]), [['fixed_shuttle', '09:55']]);
  assert.match(result.groups[0].plans[0].boarding, /广楼/);
  const plan = result.groups[0].plans[0];
  assert.equal(plan.arrive_at, date + 'T10:56');
  assert.equal(plan.duration_s, 4140);
  assert.equal(plan.leave_at, date + 'T09:47');
  assert.equal(plan.legs.find(leg => leg.kind === '候车').title, '预计 09:53 到上车点');
  assert.equal(plan.legs.find(leg => leg.kind === '乘车').point.name, plan.boarding);
  assert.equal(transitCalls.length, 2);
  assert.ok(transitCalls.every(([a, b]) => a !== jd || b !== sp));
  assert.deepEqual(plan.shuttle_timing, {
    access: { mode: 'walk', duration_s: 360 }, wait_s: 120, ride_s: 3300,
    egress: { mode: 'walk', duration_s: 360 },
  });
});

test('按照实际步行时间和乘车余量排除赶不上的班次，独立保留公交组', async () => {
  const earlier = await compareJourneys(request(jd, sp, '16:20'), { amap: map, timetable: readShuttleTimetable });
  const later = await compareJourneys(request(jd, sp, '16:26'), { amap: map, timetable: readShuttleTimetable });
  assert.ok(earlier.groups[1].plans.some(({ shuttle_at }) => shuttle_at === '16:30'));
  assert.ok(later.groups[1].plans.every(({ shuttle_at }) => shuttle_at !== '16:30'));
  assert.equal(later.groups[0].state, 'results');
});

test('公交服务失败时保留可计算的校车方案，缺少身份时仍给出公共交通', async () => {
  const time = Date.parse(date + 'T07:30:00+08:00');
  const mocked = {
    ...map,
    async transit() { throw new Error('test error'); },
  };
  const result = await compareJourneys({
    ...request(jd, sp, '07:30'), departure_mode: 'now',
  }, { now: () => time, amap: mocked, timetable: readShuttleTimetable });
  assert.equal(result.departure_at, date + 'T07:30');
  assert.equal(result.groups[0].state, 'unavailable');
  assert.equal(result.groups[1].state, 'results');
  const missing = await compareJourneys({ ...request(jd, sp, '07:30'), identity_category: null },
    { amap: map, timetable: readShuttleTimetable });
  assert.deepEqual(missing.groups.map(({ state }) => state), ['results', 'needs_identity']);
});

test('嘉定到五角场比较两段接驳并按完整耗时检查到达期限', async () => {
  const wujiaochang = asPoint('五角场地铁站', 121.514, 31.298);
  const timetable = readShuttleTimetable();
  const trip = timetable.trips.find(item => item.type === 'teacher_shuttle' && item.departure_start === '20:25');
  const { boarding_point: boarding, alighting_point: alighting } = trip;
  const seen = [];
  const connected = {
    async walking(a, b) {
      seen.push(['walk', a, b]);
      return b === wujiaochang ? { seconds: 2400, meters: 2947 } : { seconds: 240, meters: 289 };
    },
    async transit(a, b, departure) {
      seen.push(['transit', a, b, departure]);
      return [
        { duration_s: 120, walk_distance_m: 200, legs: [{ kind: '步行' }] },
        { duration_s: b === wujiaochang ? 1200 : 360, walk_distance_m: 300, fare_yuan: 3,
          legs: [{ kind: '乘车', title: '地铁10号线' }] },
      ];
    },
  };
  const input = { ...request(jd, wujiaochang, '19:52'), shuttle_only: true };
  const options = { amap: connected, timetable: () => ({ ...timetable, trips: [trip] }) };
  const { groups: [school] } = await compareJourneys(input, options);
  assert.deepEqual(seen, [
    ['walk', jd, boarding],
    ['transit', jd, boarding, Date.parse(date + 'T19:52:00+08:00')],
    ['walk', alighting, wujiaochang],
    ['transit', alighting, wujiaochang, Date.parse(date + 'T21:30:00+08:00')],
  ]);
  const [plan] = school.plans;
  assert.deepEqual(plan.shuttle_timing, {
    access: { mode: 'walk', duration_s: 240 }, wait_s: 120, ride_s: 3900,
    egress: { mode: 'transit', duration_s: 1200 },
  });
  assert.equal(plan.arrive_at, date + 'T21:50');
  assert.equal(plan.duration_s, 5460);
  assert.equal(plan.leave_at, date + 'T20:19');
  assert.equal(plan.walk_distance_m, 589);
  assert.equal(plan.legs.at(-1).title, '地铁10号线');
  assert.match(plan.fare_text, /公交地铁接驳约 3 元/);
  const late = await compareJourneys({ ...input, latest_arrival_at: date + 'T21:49:00+08:00' }, options);
  assert.equal(late.groups[0].state, 'no_match');
});

test('公开身份票价与两端公交费相加，任意一端票价未知只列已知小计', async () => {
  const timetable = readShuttleTimetable();
  const trip = timetable.trips.find(t => t.id === 'JD-SP-JS-1630-WE');
  const test = async (identity, before, after) => {
    const input = { ...request(jd, sp, '15:01'), departure_at: '2026-12-19T15:01:00+08:00',
      identity_category: identity, shuttle_only: true, preferences: ['total_fare_fen'] };
    const amap = {
      async walking(a) { return { seconds: a === jd ? 480 : 2400, meters: 900 }; },
      async transit(a) {
        if (a === jd && before === undefined) return [];
        return [{ duration_s: a === jd ? 240 : 1440, walk_distance_m: 100,
          fare_yuan: a === jd ? before : after, legs: [{ kind: '乘车', title: '接驳' }] }];
      },
    };
    const result = await compareJourneys(input, { amap, timetable: () => ({ ...timetable, trips: [trip] }) });
    const plan = result.groups[0].plans[0];
    const order = journeyComparison(result, input).ranking;
    assert.deepEqual(order.ranked, plan.fare_yuan === null ? [] : [plan.id]);
    return plan;
  };
  const student = await test('student', undefined, 5);
  assert.equal(student.fare_yuan, 10);
  assert.equal(student.leave_at, '2026-12-19T16:20');
  assert.equal(student.arrive_at, '2026-12-19T17:59');
  assert.equal(student.duration_s, 99 * 60);
  assert.equal(student.elapsed_s, 178 * 60);
  assert.equal((await test('staff', undefined, 5)).fare_yuan, 7);
  assert.equal((await test('staff', 1.5, 3.1)).fare_yuan, 6.6);
  const missing = await test('student', 0, null);
  assert.equal(missing.fare_yuan, null);
  assert.equal(missing.known_fare_subtotal_fen, 500);
  assert.deepEqual(missing.fare_missing, ['下车后公交地铁接驳']);
});

test('公交地铁按偏好排序，校车继续单独分组', async () => {
  const amap = {
    ...map,
    async transit() {
      return [
        { id: 'faster', duration_s: 4800, walk_distance_m: 500, fare_yuan: 6, legs: [] },
        { id: 'lower-fare', duration_s: 5000, walk_distance_m: 700, fare_yuan: 5, legs: [] },
        { id: 'unknown-fare', duration_s: 4600, walk_distance_m: 400, fare_yuan: null, legs: [] },
      ];
    },
  };
  const result = await compareJourneys({ ...request(jd, sp, '07:30'), preferences: ['total_fare_fen'] },
    { amap, timetable: readShuttleTimetable });
  assert.deepEqual(result.groups[0].plans.map(plan => plan.id), ['lower-fare', 'faster', 'unknown-fare']);
  assert.equal(result.groups[1].state, 'results');
});

test('乘车资格限制生效：仅限教职工时排除学生并保留教职工', async () => {
  const timetable = readShuttleTimetable(undefined, undefined, { includeReverse: true });
  timetable.rules.fixed_shuttle = { ...timetable.rules.fixed_shuttle, access: 'staff' };
  timetable.trips = timetable.trips.map(trip => trip.type === 'fixed_shuttle' ? { ...trip, access: 'staff' } : trip);
  const studentRes = await compareJourneys({
    ...request(jd, sp, '06:00'), shuttle_only: true, shuttle_types: ['fixed_shuttle'], identity_category: 'student',
  }, { amap: map, timetable: () => timetable });
  assert.equal(studentRes.groups[0].state, 'no_match');
  const staffRes = await compareJourneys({
    ...request(jd, sp, '06:00'), shuttle_only: true, shuttle_types: ['fixed_shuttle'], identity_category: 'staff',
  }, { amap: map, timetable: () => timetable });
  assert.equal(staffRes.groups[0].state, 'results');
});

test('校车补查按已发布的预约规则和本次身份返回预约状态，保留例外说明', async () => {
  const { plans } = JSON.parse(readFileSync(new URL('../query-design/data/demo-route.json', import.meta.url), 'utf8'));
  const teacher = plans.find(plan => plan.plan_id === 'P-JD-SP-TEACHER');
  const input = { ...request(jd, sp, '06:00'), shuttle_only: true, shuttle_types: ['teacher_shuttle'] };
  for (const [status, exempt, reservation, booking] of [
    ['required', ['staff'], '学生需在移动门户预约，持校医院转诊单可免预约一次。', 'student'],
    ['required', [], '师生均须在「同济大学移动门户」提前预约。', 'all'],
    ['not_required', [], '不用提前预约，刷校园卡即可乘车。', 'none'],
    [undefined, [], '请查看校方通知。', ''],
  ]) {
    const timetable = readShuttleTimetable(undefined, [{
      ...teacher, reservation_state: status, reservation_exempt_identities: exempt, shuttle_rules: { reservation },
    }]);
    assert.equal(timetable.rules.teacher_shuttle.booking, booking);
    for (const identity of ['student', 'staff']) {
      const { groups } = await compareJourneys({ ...input, identity_category: identity },
        { amap: map, timetable: () => timetable });
      const plan = groups[0].plans[0];
      const expected = exempt.includes(identity) ? 'not_required' : status ?? 'unspecified';
      assert.equal(plan.reservation_state, expected, `${booking} / ${identity}`);
      assert.equal(plan.reservation, exempt.includes(identity)
        ? '教职工免预约，按规定刷一卡通乘车。' : reservation);
    }
  }
});
