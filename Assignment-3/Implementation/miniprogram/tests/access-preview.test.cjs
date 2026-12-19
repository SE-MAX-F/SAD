const test = require('node:test');
const assert = require('node:assert/strict');
const { comparison, guide, sortOptions, times, previewAllowed } = require('../access-preview/view');
const { sampleContext } = require('../access-preview/sample');
const { queryState } = require('../state/query');

test('开发预览只在模拟器或开发版、体验版开放，正式版手机不可访问', () => {
  const phone = envVersion => ({ getAccountInfoSync: () => ({ miniProgram: { envVersion } }) });
  assert.equal(previewAllowed(phone('release')), false);
  assert.equal(previewAllowed({}), false);
  assert.equal(previewAllowed(phone('develop')), true);
  assert.equal(previewAllowed(phone('trial')), true);
  assert.equal(previewAllowed({ getDeviceInfo: () => ({ platform: 'devtools' }) }), true);
});

test('V5 同一份昌吉东路线路资料下分别展示骑行与步行，时刻匹配四张卡', () => {
  const data = comparison('09:40', 'duration_s');
  assert.equal(data.departure, '12月17日 09:40 出发');
  assert.deepEqual(data.cards.map(c => [c.id, c.access, c.departure, c.arrival]), [
    ['cycle', '骑行 14 分钟', '10:03', '11:23'],
    ['dz', '嘉定DZ1线', '09:50', '11:27'],
    ['walk', '步行 34 分钟', '10:15', '11:33'],
    ['shuttle', '11号线短驳车', '10:10', '11:48'],
  ]);
  assert.match(data.advice, /比步行早到 10 分钟.*比嘉定 DZ1 线早到 4 分钟/);
  assert.deepEqual(data.cards.filter(c => c.recommended).map(c => c.id), ['cycle']);
  const { candidate_outcomes: choices } = sampleContext('09:40', 'duration_s').response;
  assert.equal(choices[0].plan_id, choices[2].plan_id);
  assert.notEqual(choices[0].itinerary.itinerary_id, choices[2].itinerary.itinerary_id);
});

test('V5 五种排序同指标按最早到达排序，步行总距离剔除骑行，建议随排序切换', () => {
  const sort = key => comparison('09:40', key).cards.map(c => c.id);
  assert.deepEqual(sort('walk_distance_m'), ['cycle', 'dz', 'shuttle', 'walk']);
  assert.deepEqual(sort('transfer_count'), ['cycle', 'walk', 'dz', 'shuttle']);
  assert.deepEqual(sort('total_fare_fen'), sort('duration_s'));
  assert.match(comparison('09:40', 'walk_distance_m').advice, /800 米.*530 米/);
  assert.equal(new Set(sortOptions.map(s => comparison('09:40', s.key).advice)).size, 5);
});

test('比较卡同时展示步行、换乘和费用，地铁联程不重复计价', () => {
  for (const { key } of sortOptions) {
    const cards = comparison('09:40', key).cards;
    const route = id => cards.find(card => card.id === id);
    assert.equal(route('dz').walkText, '1.33 公里');
    assert.equal(route('dz').transfers, '2 次');
    assert.equal(route('dz').reservation, '无需预约');
    assert.equal(route('dz').fareDetails, '公交 2 元 · 地铁 8 元');
    assert.equal(route('shuttle').fareDetails, '短驳车免费 · 地铁 10 元');
    for (const id of ['cycle', 'walk']) {
      assert.equal(route(id).fare, '地铁 10 元');
      assert.equal(route(id).fareDetails, id === 'cycle' ? '自有车 0 元，共享单车另计' : '');
      assert.equal(route(id).reservation, '');
    }
  }
});

test('V11 骑行从到站口至站台留 4 分钟，步行仅余 1 分钟亮黄，两者均无站口缩略图', () => {
  const bike = guide('09:40', 'cycle');
  assert.match(bike.hint, /09:54.*4 分钟停车进站/);
  assert.equal(bike.timing, '预计 09:58 到站台，提前 5 分钟');
  assert.equal(bike.tone, 'safe');
  const walk = guide('09:40', 'walk');
  assert.equal(walk.timing, '预计 10:14 到站台，仅提前 1 分钟');
  assert.equal(walk.reserve, 0);
  assert.equal(walk.tone, 'warn');
  for (const trip of [bike, walk]) {
    assert.equal(trip.picture, '');
    assert.equal(trip.firstStop, '昌吉东路站（1号口）');
    assert.deepEqual(trip.rides.map(r => [r.line, r.stops.length, r.showBoard]),
      [['11号线', 14, true], ['2号线', 6, false]]);
    assert.equal(trip.first.exit, '江苏路站');
    assert.equal(trip.first.onward, '站内换乘约 7 分钟');
  }
  for (const id of ['shuttle', 'dz']) assert.equal(guide('09:40', id).picture, '/assets/stops/youyuan7.jpg');
  const shuttle = guide('09:40', 'shuttle');
  assert.deepEqual(shuttle.first.stops, ['仰望星空', '学校大门口']);
  assert.match(shuttle.first.note, /招手即停/);
});

test('V5 更换出发时间排除赶不上的班次，V11 不回退到同线路另一种接驳方式', () => {
  const later = comparison('09:42', 'duration_s');
  assert.ok(!later.cards.some(c => c.id === 'walk'));
  assert.match(later.advice, /步行赶不上/);
  assert.equal(guide('09:42', 'walk'), null);
  assert.equal(guide('09:42', 'cycle').margin, 3);
  assert.equal(guide('09:35', 'walk').tone, 'safe');
  assert.equal(guide('09:41', 'cycle'), null);
  assert.equal(guide('09:40', 'unavailable'), null);
});

test('预览各时段、各排序的攻略与对应卡一致，不写入正式查询状态', () => {
  const original = queryState.read();
  for (const time of times) {
    for (const { key } of sortOptions) {
      for (const card of comparison(time, key).cards) {
        const trip = guide(time, card.id);
        assert.equal(trip.start, time);
        assert.equal(trip.end, card.arrival);
        assert.equal(trip.first.start, card.departure);
        assert.equal(trip.duration, card.parts.map(p => p.value + p.unit).join(''));
        assert.equal(trip.fare, card.fare);
        assert.equal(trip.firstStop, card.boarding);
      }
    }
    for (const { itinerary } of sampleContext(time, 'duration_s').response.candidate_outcomes) {
      assert.ok(itinerary.steps.every(step => step.duration_s >= 0));
      assert.equal(itinerary.duration_s, itinerary.steps.reduce((sum, s) => sum + s.duration_s, 0));
    }
  }
  assert.equal(queryState.read(), original);
});
