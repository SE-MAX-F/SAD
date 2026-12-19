const { validCoordinates, nearestPlace } = require('./coordinates');

const valid = point => point?.coordinate_system === 'GCJ-02' && validCoordinates(point.latitude, point.longitude);
function coordinate(point, name) {
  return { name, latitude: point.latitude, longitude: point.longitude, coordinate_system: 'GCJ-02' };
}

function walkView(route, origin, destination, mode = 'walk') {
  const cycling = mode === 'cycle';
  const label = cycling ? '骑行' : '步行';
  const { steps, distance_m: meters, duration_s: seconds } = route;
  if (!Array.isArray(steps) || !Number.isFinite(meters) || meters < 0 || !Number.isFinite(seconds) || seconds < 0 ||
      (!steps.length && (meters || seconds)) || steps.some(step => !step?.instruction ||
        !Array.isArray(step.points) || step.points.length < 2 || step.points.some(p => !validCoordinates(p?.latitude, p?.longitude)))) {
    throw new Error(label + '路线不完整，请重新规划。');
  }
  const path = steps.flatMap(step => step.points);
  // 路网终点会吸附到道路边缘，不能将它与楼体或站台标注点之间的直线当成可步行路线。
  const end = path.length ? coordinate(path.at(-1), label + '路线终点') : destination;
  const gap = nearestPlace(end, [destination]).meters;
  const arrivalHint = cycling ? '请按现场标识停车后步行进站。' : destination.name === 'F楼南侧（复楼南侧）' ? '请在复楼南侧路边候车。' : '请按现场标识前往上车点。';
  const endHint = gap > 15 ? (cycling ? '绿线' : '蓝线') + '终点距红点直线约 ' + gap + ' 米。' + arrivalHint : '';
  const circle = (point, color) => ({ latitude: point.latitude, longitude: point.longitude,
    radius: 8, color: '#FFFFFF', strokeWidth: 3, fillColor: color });
  return {
    via: route.via || '',
    distance: meters >= 1000 ? (meters / 1000).toFixed(2) + ' 公里' : meters + ' 米',
    duration: Math.ceil(seconds / 60) + ' 分钟',
    endHint,
    directions: steps.map((step, id) => ({ id, instruction: endHint && id === steps.length - 1
      ? step.instruction.replace(/到达目的地$/, '到达路线终点') : step.instruction })),
    circles: [circle(origin, '#04A67B'), circle(destination, '#EE594F')],
    bounds: [origin, ...path, destination],
    lines: path.length ? [{ points: path, width: 6, color: cycling ? '#008578' : '#1554E8', borderColor: '#FFFFFF', borderWidth: 2, arrowLine: true }] : [],
  };
}

// 只在手机上比较位置和各段折线，不上传沿途轨迹。长直路上取到线段的垂距。
function progressAt(fix, destination, steps) {
  if (!validCoordinates(fix?.latitude, fix?.longitude) || fix.accuracy > 60) return { uncertain: true };
  const end = steps.at(-1)?.points.at(-1);
  if (end && !(fix.accuracy > 30) &&
      nearestPlace(coordinate(fix), [destination, coordinate(end)]).meters <= 15) return { arrived: true };
  const lngScale = 111320 * Math.cos(fix.latitude * Math.PI / 180);
  const xy = p => [(p.longitude - fix.longitude) * lngScale, (p.latitude - fix.latitude) * 111320];
  let nearest = Infinity;
  let active = 0;
  steps.forEach(({ points }, index) => {
    for (let i = 1; i < points.length; i++) {
      const [x, y] = xy(points[i - 1]);
      const [u, v] = xy(points[i]);
      const dx = u - x;
      const dy = v - y;
      const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
      const distance = Math.hypot(x + t * dx, y + t * dy);
      if (distance <= nearest) { nearest = distance; active = index; }
    }
  });
  return nearest > Math.max(40, fix.accuracy || 0) ? { offRoute: true } : { active };
}

module.exports = { valid, coordinate, walkView, progressAt };
