// 仅供开发测试。站序、线路及步行资料取自 query-design/data/demo-route.json。
// 12 月 17 日虹桥示例固定班次。骑行按自有车模拟，14 分钟骑行，另留 4 分钟停车进站。
const day = '2026-12-17';
const times = ['09:35', '09:40', '09:42'];
const at = clock => day + 'T' + clock + ':00+08:00';
const shift = (start, minutes) => new Date(Date.parse(start) + minutes * 60000 + 8 * 3600000)
  .toISOString().slice(0, 19) + '+08:00';
const elapsed = (start, end) => (Date.parse(end) - Date.parse(start)) / 1000;

const youyuan = 'STOP-JD-JIA3-B7';
const changji = 'METRO-CHANGJIDONGLU';
const placeNames = {
  [youyuan]: '友园7号楼旁（嘉三路）', [changji]: '昌吉东路站（1号口）',
  anXie: '曹安公路安谐路站', autoCity: '上海汽车城站', fengBus: '封浜公交站', feng: '封浜站',
  jing: '静安寺站', jiang: '江苏路站', hongqiao: '虹桥火车站地铁站',
};
const placeDetails = {
  [youyuan]: {
    place_id: youyuan, name: placeNames[youyuan], address: '同济大学嘉定校区嘉三路，近友园7号楼入口处',
    coordinates: { coordinate_system: 'GCJ-02', longitude: 121.217726, latitude: 31.285303 },
  },
};
const line11 = '上海赛车场 嘉定新城 马陆 陈翔公路 南翔 桃浦新村 武威路 祁连山路 李子园 上海西站 真如 枫桥路 曹杨路 隆德路'.split(' ');
const line2 = '中山公园 娄山关路 威宁路 北新泾 淞虹路 虹桥2号航站楼'.split(' ');
const lines = {
  dz: { name: '嘉定DZ1线', direction: '封浜公交站方向', end: 'fengBus', minutes: 25, stops: [] },
  shuttle: { name: '11号线短驳车', direction: '上海汽车城方向', end: 'anXie', minutes: 10,
    stops: ['仰望星空', '学校大门口'], note: '两处均为招手即停，请提前示意。' },
  m14: { name: '上海地铁14号线', direction: '桂桥路方向', end: 'jing', minutes: 29,
    stops: '乐秀路 临洮路 嘉怡路 定边路 真新新村 真光路 铜川路 真如 中宁路 曹杨路 武宁路 武定路'.split(' ') },
  m11: { name: '上海地铁11号线', direction: '迪士尼方向', end: 'jiang', minutes: 43, stops: line11 },
  m2: { name: '上海地铁2号线', direction: '蟠祥路·国家会计学院方向', end: 'hongqiao', minutes: 22, stops: line2 },
};
lines.auto11 = { ...lines.m11, minutes: 46, stops: ['昌吉东路', ...line11] };
lines.jing2 = { ...lines.m2, minutes: 26, stops: ['江苏路', ...line2] };

const lineNames = {};
const legDetails = {};
Object.keys(lines).forEach(id => {
  const { name, direction, stops } = lines[id];
  lineNames[id] = name;
  legDetails[id] = { direction, intermediate_stops: stops, route_note: lines[id].note || '',
    stop_count: name.startsWith('上海地铁') ? stops.length + 1 : null };
});
const display = { version_id: 'preview', place_names: placeNames, place_details: placeDetails,
  line_names: lineNames, leg_details: legDetails };

const metro = { plan: 'CJDL', point: changji, meters: 2636 };
const parkingMinutes = 4;
const bus = { point: youyuan, meters: 380, minutes: 5 };
const routes = [
  { ...metro, id: 'cycle', minutes: 14, parking: parkingMinutes, trains: [['m11', '10:03'], ['m2', '10:55']] },
  { ...bus, id: 'dz', plan: 'DZ1', busFare: 200, trains: [['dz', '09:50'], ['m14', '10:21'], ['jing2', '10:55']] },
  { ...metro, id: 'walk', minutes: 34, trains: [['m11', '10:15'], ['m2', '11:05']] },
  { ...bus, id: 'shuttle', plan: 'L11', busFare: 0, trains: [['shuttle', '10:10'], ['auto11', '10:24'], ['m2', '11:20']] },
];
const transfers = {
  fengBus: ['feng', 3, 220], anXie: ['autoCity', 3, 200], jing: ['jing', 5, 280], jiang: ['jiang', 7, 350],
};

function candidateFor(route, start) {
  const steps = [];
  let clock = start;
  let from = 'CAMPUS-JD';
  function append(type, to, end, fields = {}) {
    steps.push({ sequence: steps.length + 1, type, from, to, start_at: clock, end_at: end,
      duration_s: elapsed(clock, end), ...fields });
    clock = end;
    from = to;
  }
  append(route.parking ? 'cycle' : 'walk', route.point, shift(clock, route.minutes), { distance_m: route.meters });
  for (const [id, departure] of route.trains) {
    const transfer = transfers[from];
    if (transfer) append('walk', transfer[0], shift(clock, transfer[1]), { distance_m: transfer[2] });
    const reserve = transfer ? 0 : route.parking || 0;
    if (elapsed(clock, at(departure)) < reserve * 60) return null;
    append('wait', from, at(departure));
    const line = lines[id];
    append('ride', line.end, shift(clock, line.minutes), { leg_id: id });
  }
  append('walk', 'HUB-HQ-RAIL', shift(clock, 6), { distance_m: 450 });
  const planId = 'P-JD-HQ-' + route.plan + '-METRO';
  const legs = route.trains.map(([id]) => id);
  const fares = [];
  if (route.busFare !== undefined) {
    fares.push({ state: 'known', amount_fen: route.busFare, covered_leg_ids: [legs.shift()] });
  }
  fares.push({ state: 'known', amount_fen: 1000 - (route.busFare || 0), covered_leg_ids: legs });
  return {
    plan_id: planId, version_id: display.version_id, state: 'applicable',
    itinerary: {
      itinerary_id: route.id, plan_id: planId, version_id: display.version_id, steps,
      arrive_at: clock, duration_s: elapsed(start, clock), travel_s: elapsed(start, clock), transfer_count: route.trains.length - 1,
      walk_distance_m: steps.reduce((n, step) => n + (step.type === 'walk' ? step.distance_m : 0), 0),
      total_fare_fen: 1000, fare_complete: true, fare_components: fares,
    },
  };
}

// 只构造本地展示上下文，不写正式查询状态、偏好或历史记录。
function sampleContext(time, key, selection) {
  const start = at(time);
  const conditions = { origin: { place_id: 'CAMPUS-JD', name: '我的位置' },
    destination: { place_id: 'HUB-HQ-RAIL', name: '上海虹桥火车站' },
    departure_at: start, preferences: [key], identity_category: 'student' };
  const candidates = routes.map(route => candidateFor(route, start)).filter(Boolean);
  candidates.sort(({ itinerary: a }, { itinerary: b }) => a[key] - b[key] || a.duration_s - b.duration_s);
  const planDisplay = {};
  candidates.forEach(item => {
    const fromYouyuan = item.itinerary.steps[0].to === youyuan;
    planDisplay[item.plan_id] = fromYouyuan ? { ...display, reservation_state: 'not_required' } : display;
  });
  const response = {
    result_id: 'preview-' + time, overall_state: 'results', coverage_complete: true, conditions,
    candidate_outcomes: candidates, plan_display: planDisplay,
    ranking: { ranked: candidates.map(c => c.itinerary.itinerary_id), unranked: [],
      preferences_used: [key], tie_breaker: 'duration_s' },
  };
  const candidate = candidates.find(c => c.itinerary.itinerary_id === selection);
  return { status: 'complete', request: { conditions }, response,
    selection: candidate ? { resultId: response.result_id, candidate } : null };
}

module.exports = { times, sampleContext, shift, parkingMinutes };
