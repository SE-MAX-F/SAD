const { resultsView } = require('../domain/presentation');
const { comparisonView, sortOptions } = require('../domain/comparison');
const { journey, readiness } = require('../domain/journey');
const { previewEnvironment, MODE } = require('../config/runtime');
const { sampleContext, times, shift, parkingMinutes } = require('./sample');

function previewAllowed(client) {
  const { preview, devtools } = previewEnvironment(client);
  return preview || devtools || MODE === 'MOCK';
}

function sampleAdvice(key, candidates) {
  const trips = {};
  for (const { itinerary } of candidates) trips[itinerary.itinerary_id] = itinerary;
  const earlier = other => (other.duration_s - trips.cycle.duration_s) / 60;
  const faster = '比嘉定 DZ1 线早到 ' + earlier(trips.dz) + ' 分钟。';
  if (key === 'travel_s') return '从出门到抵达，骑行接驳比嘉定 DZ1 线少用 ' + earlier(trips.dz) + ' 分钟。';
  if (key === 'walk_distance_m') return '骑行到昌吉东路，全程步行 ' + trips.cycle.walk_distance_m +
    ' 米，比嘉定 DZ1 线少走 ' + (trips.dz.walk_distance_m - trips.cycle.walk_distance_m) + ' 米。';
  if (key === 'transfer_count') return '经昌吉东路只需换乘 1 次，比乘公交或短驳车少换乘 1 次。';
  if (key === 'total_fare_fen') return '各方案票价均为 10 元。骑行按自有车计算，共享单车另计，同价时优先展示到达更早的方案。';
  if (!trips.walk) return '步行赶不上 10:15 的地铁。骑行到昌吉东路，' + faster;
  return '骑行到昌吉东路，比步行早到 ' + earlier(trips.walk) + ' 分钟，' + faster;
}

function comparison(time, key) {
  const context = sampleContext(time, key);
  const view = comparisonView(context, resultsView(context));
  return {
    time, activeSort: key, departure: view.departureText, identity: view.identity,
    origin: view.originName, destination: view.destinationName,
    advice: sampleAdvice(key, context.response.candidate_outcomes),
    cards: view.plans.map((plan, i) => {
      const direct = plan.lines[0].kind === 'metro';
      return {
        id: plan.id, parts: plan.durationParts, arrival: plan.arrival, transfers: plan.transfers,
        recommended: i === 0 && !view.tied && !view.walkWarning,
        first: direct ? plan.access.mode : 'bus',
        access: direct ? plan.access.modeLabel + ' ' + plan.access.durationText : plan.lines[0].name,
        lines: direct ? plan.lines : plan.lines.slice(1),
        fare: direct ? '地铁 ' + plan.fare.replace(/^票价 /, '') : plan.fare, fareDetails: plan.fareDetails,
        walkText: plan.walkText, reservation: plan.reservation,
        boarding: plan.boardingName, departure: plan.departure,
      };
    }),
  };
}

function guide(time, id) {
  if (!times.includes(time)) return null;
  const context = sampleContext(time, 'duration_s', id);
  const trip = journey(context);
  if (!trip) return null;
  const { itinerary } = context.selection.candidate;
  const { access, first } = trip;
  const cycle = access.mode === 'cycle';
  const reserve = cycle ? parkingMinutes : 0;
  // 停车进站算在发车前的空档里，既不能计作候车，也不能重复加到总耗时。
  const ready = shift(access.boardingArrivalAt, reserve);
  const margin = (first.at - Date.parse(ready)) / 60000;
  const state = readiness({ ...trip, first: { ...first, accessMs: first.accessMs + reserve * 60000 } }, trip.startAt);
  const rides = trip.rows.filter(row => row.ride).map((ride, index, all) => {
    const next = itinerary.steps[ride.index + 1];
    const transfer = next.from === next.to;
    return {
      id: ride.id, line: ride.line, direction: ride.direction, color: ride.color, metro: ride.metro,
      board: ride.board, start: ride.start, exit: ride.exit, end: ride.end,
      showBoard: index === 0 || all[index - 1].toId !== ride.fromId,
      stops: ride.stops, stopLabel: ride.stopLabel, note: ride.note,
      onward: (transfer ? '站内换乘约 ' : '步行约 ') + next.duration_s / 60 + ' 分钟',
    };
  });
  const metro = rides[0].metro;
  const distances = access.distanceM < 1000 ? access.distanceM + ' 米' : (access.distanceM / 1000).toFixed(1) + ' 公里';
  return {
    origin: trip.from, destination: trip.to, date: trip.dateLabel, start: trip.start, end: trip.end,
    duration: Math.floor(itinerary.duration_s / 3600) + '小时' + itinerary.duration_s / 60 % 60 + '分钟',
    fare: (metro ? '地铁 ' : '') + itinerary.total_fare_fen / 100 + ' 元',
    first: rides[0], rides, picture: first.picture, mode: access.mode,
    approach: access.modeLabel + '约 ' + distances + ' · ' + access.durationText,
    margin, tone: state.tone, reserve, firstStop: first.stop, target: trip.destination,
    timing: '预计 ' + ready.slice(11, 16) + (metro ? ' 到站台，' : ' 到上车点，') +
      (state.tone === 'warn' ? '仅提前 ' : '提前 ') + margin + ' 分钟',
    hint: cycle ? access.boardingArrivalAt.slice(11, 16) + ' 到站口，预留 ' + reserve + ' 分钟停车进站' :
      metro ? (state.tone === 'warn' ? '步行时间含进站，请留意下一班车' : '步行时间已包含进站时间') :
        '从嘉三路友园7号楼旁乘车',
  };
}

module.exports = { comparison, guide, sortOptions, times, previewAllowed };
