// 比较对象和数值全部来自同一份查询结果。模型仅选择要展示的事实。
function describe(result, id) {
  const row = result.candidate_outcomes.find(c => c.state === 'applicable' && c.itinerary?.itinerary_id === id);
  if (!row) return;
  const info = result.plan_display?.[row.plan_id];
  const trip = row.itinerary;
  const ride = trip.steps?.find(step => step.type === 'ride');
  const name = info?.line_names?.[ride?.leg_id]?.replace(/（.*$/, '');
  if (!name || !ride || info.version_id !== row.version_id || row.version_id !== trip.version_id) return;
  return { trip, ride, name, reservation: info.reservation?.status };
}

function difference(a, b, preference) {
  const pieces = [];
  if (preference === 'walk_distance_m' && Number.isInteger(a.walk_distance_m) && Number.isInteger(b.walk_distance_m)) {
    const meters = a.walk_distance_m - b.walk_distance_m;
    pieces.push(meters ? (meters < 0 ? '少走 ' : '多走 ') + Math.abs(meters) + ' 米' : '步行距离相同');
  } else if (preference === 'transfer_count' && Number.isInteger(a.transfer_count) && Number.isInteger(b.transfer_count)) {
    const count = a.transfer_count - b.transfer_count;
    pieces.push(count ? (count < 0 ? '少换乘 ' : '多换乘 ') + Math.abs(count) + ' 次' : '换乘次数相同');
  } else if (a.fare_complete && b.fare_complete && Number.isInteger(a.total_fare_fen) && Number.isInteger(b.total_fare_fen)) {
    const cost = (a.total_fare_fen - b.total_fare_fen) / 100;
    pieces.push(cost ? (cost < 0 ? '省 ' : '多花 ') + Math.abs(cost) + ' 元' :
      '全程票价相同，均为 ' + a.total_fare_fen / 100 + ' 元');
  }
  const delta = (Date.parse(a.arrive_at) - Date.parse(b.arrive_at)) / 60000;
  if (delta && Number.isInteger(delta)) pieces.push((delta < 0 ? '早到 ' : '晚到 ') + Math.abs(delta) + ' 分钟');
  return pieces.join('，');
}

export function comparisonFacts(result, id) {
  const ranked = result.ranking?.ranked;
  if (!result.coverage_complete || !ranked?.includes(id) || ranked.length < 2) return [];
  const primary = describe(result, id);
  const other = describe(result, ranked.find(key => key !== id));
  if (!primary || !other || primary.name === other.name) return [];
  const options = [];
  const day = result.conditions.departure_at?.slice(0, 10);
  const sameDay = [primary, other].every(({ ride, trip }) =>
    day && ride.start_at.slice(0, 10) === day && trip.arrive_at.slice(0, 10) === day);
  const time = at => at.slice(11, 16);
  const a = primary.ride;
  const b = other.ride;
  const preference = result.ranking.preferences_used?.[0];
  // 主动切换排序后，建议先解释这一项的差异。时间优先时再提供同站备选班次。
  if ((!preference || preference === 'duration_s') && sameDay && a.from && a.from === b.from && Date.parse(a.start_at) < Date.parse(b.start_at) &&
      other.reservation === 'not_required') {
    options.push('若错过 ' + time(a.start_at) + ' 的' + primary.name + '，可在原站改乘 ' +
      time(b.start_at) + ' 的' + other.name + '，预计 ' + time(other.trip.arrive_at) + ' 到达。');
  }
  const diff = difference(primary.trip, other.trip, preference);
  if (diff) options.push(primary.name + '与' + other.name + '相比，' + diff + '。');
  if (primary.reservation === 'required' && other.reservation === 'not_required' && sameDay) {
    options.push(primary.name + '需要预约。未预约可考虑 ' + time(b.start_at) + ' 的' + other.name + '，请留意上车点。');
  }
  return options;
}
