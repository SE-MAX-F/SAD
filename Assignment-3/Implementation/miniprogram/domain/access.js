const { validCoordinates } = require('./coordinates');

// 接驳移动、停车进站和候车分别统计，三者只计入全程一次。
const accessModes = { walk: '步行', cycle: '骑行' };
const quantity = value => Number.isFinite(value) && value >= 0;

function distanceText(meters) {
  if (!quantity(meters)) return '距离未知';
  return meters < 1000 ? meters + ' 米' : meters / 1000 + ' 千米';
}

function durationText(seconds) {
  if (!quantity(seconds)) return '耗时未知';
  return Math.floor(seconds / 60) + ' 分钟' + (seconds % 60 ? ' ' + seconds % 60 + ' 秒' : '');
}

function accessView(itinerary, display) {
  const firstRide = itinerary.steps.findIndex(step => step.type === 'ride');
  if (firstRide < 0) return null;
  const before = itinerary.steps.slice(0, firstRide);
  const steps = before.flatMap((step, index) => {
    const mode = accessModes[step.type];
    if (!mode) return [];
    const point = display.place_details?.[step.to];
    const coordinates = point?.coordinates;
    const targetName = point?.name || display.place_names?.[step.to] || '';
    return [{ index, mode: step.type, modeLabel: mode, distanceM: quantity(step.distance_m) ? step.distance_m : null,
      durationS: quantity(step.duration_s) ? step.duration_s : null, distanceText: distanceText(step.distance_m),
      durationText: durationText(step.duration_s), targetId: step.to, targetName,
      mapTarget: targetName && coordinates?.coordinate_system === 'GCJ-02' &&
        validCoordinates(coordinates.latitude, coordinates.longitude) ? { name: targetName, address: point.address || '', coordinates } : null }];
  });
  if (!steps.length) return null;
  const total = (items, field) => items.every(item => item[field] != null && quantity(item[field])) ?
    items.reduce((sum, item) => sum + item[field], 0) : null;
  const modes = [...new Set(steps.map(step => step.mode))];
  const modeLabel = modes.map(mode => accessModes[mode]).join('＋');
  const distanceM = total(steps, 'distanceM');
  const durationS = total(steps, 'durationS');
  const waitingS = total(before.filter(step => step.type === 'wait'), 'duration_s');
  const parkingS = total(before.filter(step => step.type === 'park'), 'duration_s');
  const routed = steps.every(step => before[step.index].access_basis === 'amap');
  const basis = routed ? 'amap' : modes.every(mode => mode === 'walk') ? 'reference_estimate' : 'unreported';
  const boarding = itinerary.steps[firstRide];
  return { mode: modes.length === 1 ? modes[0] : 'mixed', modeLabel, steps, distanceM, durationS, waitingS,
    parkingS, via: before[0]?.via || '', stationAccess: boarding.from === 'METRO-CHANGJIDONGLU',
    distanceText: distanceText(distanceM), durationText: durationText(durationS), waitingText: durationText(waitingS),
    boardingId: boarding.from, boardingName: display.place_names?.[boarding.from] || '',
    boardingArrivalAt: itinerary.steps[steps[steps.length - 1].index].end_at || '', departureAt: boarding.start_at || '',
    state: distanceM === null || durationS === null || waitingS === null || parkingS === null ||
      before.some(step => !['wait', 'park'].includes(step.type) && !accessModes[step.type]) ? 'incomplete' : 'available',
    basis, basisLabel: routed ? '高德路径规划' : basis === 'reference_estimate' ? '参考点估算' : '路径来源未提供' };
}

module.exports = { accessView, accessModes, distanceText, durationText };
