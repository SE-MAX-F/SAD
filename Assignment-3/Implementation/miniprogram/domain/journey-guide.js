const { validCoordinates } = require('./coordinates');
const { durationLabel } = require('./comparison');
const { duration, boardingPicture, shortPlace, tabName } = require('./journey');

function tab(plan, activeId, index) {
  const ride = plan.timeline.steps.find(step => step.isRide);
  const approach = plan.approach?.mode === 'cycle' ? '骑行＋' : plan.approach ? '步行＋' : '';
  return { id: plan.id, active: plan.id === activeId, key: 'plan-' + index,
    text: duration(plan.displaySeconds ?? Math.ceil(plan.duration_s / 60) * 60) + ' · ' + approach + tabName(ride?.lineName || plan.title) };
}

function timelineRows(plan) {
  return plan.timeline.steps.map((step, index) => {
    const leg = plan.legs[index];
    const row = { index, id: step.key };
    const timing = plan.shuttle_timing;
    if (!step.isRide) {
      const seconds = leg.duration_s ?? (leg.kind === '步行到上车点' ? timing?.access?.duration_s
        : leg.kind === '下车后步行' ? timing?.egress?.duration_s : null);
      const measure = step.isWalk ? [leg.distance_m != null ? leg.distance_m + ' 米' : '',
        durationLabel(seconds)].filter(Boolean).join(' · ') : '';
      return { ...row, wait: step.isWait, type: step.isCycle ? 'cycle' : step.isWait ? 'wait' : 'walk',
        label: measure ? '步行 ' + measure : step.label };
    }
    const stops = leg.stops || [];
    const length = durationLabel(leg.duration_s ?? (step.time ? timing?.ride_s : null));
    return {
      ...row, ride: true, line: step.lineName, color: step.color, metro: step.isMetro,
      board: step.from, exit: step.to, start: step.time, end: '', stops,
      direction: leg.direction ? '往' + leg.direction : '',
      stopLabel: [stops.length ? (stops.length + 1) + ' 站' : '', length ? '乘车约 ' + length : ''].filter(Boolean).join(' · '),
      point: step.point,
    };
  });
}

function boarding(plan, rows, startAt, date) {
  const ride = rows.find(row => row.ride);
  if (!ride) return null;
  const lead = plan.legs[0];
  const cycle = lead.kind === '骑行';
  const point = (cycle ? lead.point : ride.point) || (lead.kind === '步行到上车点' ? lead.point : null);
  const mapped = point?.coordinate_system === 'GCJ-02' &&
    validCoordinates(point.latitude, point.longitude);
  const coords = mapped ? { latitude: point.latitude, longitude: point.longitude, coordinate_system: 'GCJ-02' } : null;
  const stop = point?.name || ride.board;
  const seconds = ride.start ? plan.shuttle_timing?.access?.duration_s : ride.index > 0 ? lead.duration_s : null;
  const measure = ride.index ? [plan.approach?.text || (lead.distance_m != null ? '步行 ' + lead.distance_m + ' 米' : ''),
    Number.isFinite(seconds) ? '约 ' + durationLabel(seconds) : ''].filter(Boolean).join(' · ') : '';
  // 公交规划只给首段接驳时长。预计抵达入口的时刻不能当作列车发车时刻。
  const eta = Number.isFinite(seconds) && Number.isFinite(startAt)
    ? new Date(startAt + Math.ceil(seconds / 60) * 60000 + 8 * 3600000).toISOString() : '';
  return {
    index: ride.index, line: ride.line, color: ride.color, station: ride.metro, stop, coords,
    picture: !ride.metro && coords ? boardingPicture({ name: stop, coordinates: coords }) : '',
    start: ride.start || (eta && ((eta.slice(0, 10) === date ? '' : '次日 ') + eta.slice(11, 16))),
    timeLabel: ride.start ? '发车' : eta ? (cycle ? '预计到入口' : '预计到站') : '首段乘车',
    direction: ride.direction, mode: cycle ? 'cycle' : 'walk', via: lead.via || '',
    parkingMinutes: (plan.card.access?.parkingS || 0) / 60,
    access: measure, approachText: measure,
    address: point?.address || '',
    at: ride.start ? Date.parse(date + 'T' + ride.start + ':00+08:00') : null,
    accessMs: Number.isFinite(seconds) ? seconds * 1000 : null,
  };
}

function journeyGuide({ context, plan, plans }) {
  const { request, journey, response } = context;
  const start = plan.leave_at || journey?.departureAt || response?.conditions?.departure_at || request.conditions.departure_at;
  const date = start.slice(0, 10);
  const startAt = Date.parse(start.slice(0, 16) + ':00+08:00');
  const deadline = request.conditions.latest_arrival_at;
  const rows = timelineRows(plan);
  const tabs = plans.map((entry, index) => tab(entry, plan.id, index));
  const origin = plan.timeline.originName;
  const destination = plan.timeline.destinationName;
  const trip = {
    rows, tabs, selectedKey: tabs.find(item => item.active)?.key, first: boarding(plan, rows, startAt, date),
    startAt, date, dateLabel: date.slice(5).replace('-', '月') + '日',
    start: start.slice(11, 16), end: (date === plan.arrive_at.slice(0, 10) ? '' : '次日 ') + plan.arrivalTime,
    origin, destination, from: shortPlace(origin), to: shortPlace(destination), deadlineTight: plan.card.deadlineTight,
    limit: deadline ? (deadline.slice(0, 10) === date ? deadline.slice(11, 16) : deadline.slice(0, 16).replace('T', ' ')) : '',
  };
  const guide = {
    duration: durationLabel(plan.displaySeconds ?? plan.duration_s), fare: plan.card.fare,
    fareSubtotal: [plan.card.fareSubtotal, plan.card.fareDetails].filter(Boolean).join(' · '),
    walk: plan.walkText || '距离未知', transfers: plan.card.transfers, boardingNote: plan.boarding_note || '',
    reservationNote: plan.reservation || '', reservationBadge: plan.reservationBadge,
    sourceLabel: plan.shuttle_at ? '学校班次 · 高德接驳' : '高德地图',
  };
  return { guide, trip };
}

module.exports = { journeyGuide };
