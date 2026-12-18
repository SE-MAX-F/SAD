import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultFeedbackDatabase } from './feedback/store.js';
import { amapRouting, clockLabel } from './amap-routing.js';
import { readShuttleTimetable } from './maintenance/trips.js';

const dayOffset = 8 * 3600000;
const cityCenter = { longitude: 121.47, latitude: 31.23 };
const boardingMarginSeconds = 120;
const labels = { fixed_shuttle: '同济定班车', teacher_shuttle: '同济教师班车' };
const timePattern = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\+08:00$/;

function dateValue(value) {
  if (!timePattern.test(value ?? '')) return NaN;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || clockLabel(time) !== value.slice(0, 16)) return NaN;
  return time;
}

function pointValid(point) {
  return typeof point?.name === 'string' && point.name.trim() && point.name.length <= 120 &&
    point.coordinate_system === 'GCJ-02' && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180 &&
    Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90;
}

function metersBetween(a, b) {
  const rad = Math.PI / 180;
  const lat = (b.latitude - a.latitude) * rad;
  const lon = (b.longitude - a.longitude) * rad;
  const sum = Math.sin(lat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(lon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, sum)));
}

function savedTimetable() {
  const filename = resolve(process.env.JIGO_MAINTENANCE_DB ?? defaultFeedbackDatabase);
  if (!existsSync(filename)) return readShuttleTimetable(undefined, undefined, { includeReverse: true });
  const database = new DatabaseSync(filename, { readOnly: true });
  try {
    database.exec('PRAGMA busy_timeout = 3000; BEGIN');
    return readShuttleTimetable(database, undefined, { includeReverse: true });
  } finally {
    database.close();
  }
}

export function runsOn(trip, date, weekday) {
  if ((trip.valid_from && date < trip.valid_from) || (trip.valid_to && date > trip.valid_to)) return false;
  const override = trip.exceptions.find(item => item.date === date);
  if (override) return override.action === 'run';
  // The bundled calendar defines the 2026 National Day and 2027 New Year periods.
  const isHoliday = (date >= '2026-10-01' && date <= '2026-10-07') ||
    (date >= '2027-01-01' && date <= '2027-01-03');
  if (isHoliday && trip.holiday_policy !== 'follow_weekdays') return trip.holiday_policy === 'run';
  return trip.weekdays.includes(weekday);
}

const planMetrics = {
  duration_s: plan => plan.duration_s,
  walk_distance_m: plan => plan.walk_distance_m,
  total_fare_fen: plan => plan.fare_yuan == null ? null : Math.round(plan.fare_yuan * 100),
  transfer_count: plan => Math.max(0, plan.legs.filter(leg => leg.kind === '乘车').length - 1),
};

function sortPlans(plans, preferences) {
  const metrics = [...new Set([...preferences, 'duration_s'])];
  return plans.sort((a, b) => {
    for (const metric of metrics) {
      const left = planMetrics[metric](a) ?? Infinity;
      const right = planMetrics[metric](b) ?? Infinity;
      if (left !== right) return left - right;
    }
    return 0;
  });
}

const finished = (kind, plans, message = '', state = plans.length ? 'results' : 'no_match') => ({ kind, state, plans, message });

function shuttleReservation(booking, identity, reservation) {
  if (booking === 'student' && identity === 'staff') {
    return { reservation_state: 'not_required', reservation: '教职工免预约，按规定刷一卡通乘车。' };
  }
  if (booking === 'all' || booking === 'student') return { reservation_state: 'required', reservation };
  return { reservation_state: booking === 'none' ? 'not_required' : 'unspecified', reservation };
}

async function shuttleRoutes(amap, input, departure, deadline, timetable) {
  const { origin, destination, identity_category: identity, shuttle_types = Object.keys(labels) } = input;
  const date = clockLabel(departure).slice(0, 10);
  const weekday = new Date(departure + dayOffset).getUTCDay() || 7;
  const { trips, rules } = timetable;
  const inRange = trips.filter(trip => shuttle_types.includes(trip.type) && trip.boarding_point && trip.alighting_point &&
    metersBetween(origin, trip.boarding_point) < metersBetween(origin, trip.alighting_point) &&
    metersBetween(destination, trip.alighting_point) < metersBetween(destination, trip.boarding_point));
  if (!inRange.length) return finished('shuttle', [], '起终点附近暂无已收录的校车接驳。');
  const running = inRange.filter(trip => runsOn(trip, date, weekday));
  if (!running.length) return finished('shuttle', [], '所选日期暂无已收录的校车班次。');
  if (!identity) return finished('shuttle', [], '请选择学生或教职工身份，以核对乘车资格。', 'needs_identity');
  const eligible = running.filter((trip) => {
    const access = trip.access ?? rules[trip.type]?.access ?? 'campus';
    if (access === 'public') return true;
    if (access === 'campus') return identity === 'student' || identity === 'staff';
    return access === identity;
  });
  if (!eligible.length) return finished('shuttle', [], '当前乘车身份不符合所选班次的乘车资格。');

  const connections = new Map();
  const cached = (key, load) => {
    if (!connections.has(key)) connections.set(key, Promise.resolve().then(load));
    return connections.get(key);
  };
  const path = async (a, b, at) => {
    if (a.longitude === b.longitude && a.latitude === b.latitude) return { seconds: 0, meters: 0 };
    const endpoints = [a.longitude, a.latitude, b.longitude, b.latitude].join(',');
    // 步行只与端点有关。公交地铁还要按出发时刻区分，尤其是校车下车时间不同的班次。
    const [walkResult, transitResult] = await Promise.allSettled([
      cached('walk:' + endpoints, () => amap.walking(a, b)),
      cached('transit:' + endpoints + ':' + clockLabel(at), () => amap.transit(a, b, at)),
    ]);
    const walk = walkResult.status === 'fulfilled' ? walkResult.value : null;
    const transit = transitResult.status === 'fulfilled'
      ? transitResult.value.filter(route => route.legs.some(leg => leg.kind === '乘车'))
        .reduce((best, route) => !best || route.duration_s < best.duration_s ? route : best, null)
      : null;
    if (transit && (!walk || transit.duration_s < walk.seconds)) {
      return { seconds: transit.duration_s, meters: transit.walk_distance_m, transit };
    }
    return walk;
  };
  // Route variants with the same boarding and alighting stops reuse the first
  // feasible departure of each kind instead of querying every later connection.
  const byService = new Map();
  for (const trip of eligible.filter(item => item.departure_kind === 'fixed')
    .sort((a, b) => a.departure_start.localeCompare(b.departure_start))) {
    const key = JSON.stringify([trip.type, trip.boarding_stop, trip.alighting_stop, trip.route_note, trip.stops]);
    if (!byService.has(key)) byService.set(key, []);
    byService.get(key).push(trip);
  }
  let failed = false;
  let missed = false;
  const plans = await Promise.all(Array.from(byService.values(), async (service) => {
    const a = service[0].boarding_point;
    const b = service[0].alighting_point;
    if (!service.some(trip => dateValue(date + 'T' + trip.departure_start + ':00+08:00') >= departure)) return null;
    try {
      const first = await path(origin, a, departure);
      if (!first) {
        failed = true;
        return null;
      }
      const atStop = departure + first.seconds * 1000;
      const trip = service.find(item => Number.isFinite(item.duration_max) && item.duration_max > 0 &&
        dateValue(date + 'T' + item.departure_start + ':00+08:00') >= atStop + boardingMarginSeconds * 1000);
      if (!trip) {
        missed = true;
        return null;
      }
      const start = dateValue(date + 'T' + trip.departure_start + ':00+08:00');
      const rideSeconds = trip.duration_max * 60;
      const alight = start + rideSeconds * 1000;
      const last = await path(b, destination, alight);
      if (!last) {
        failed = true;
        return null;
      }
      const arrive = alight + last.seconds * 1000;
      if (arrive > deadline) return null;
      const rule = rules[trip.type] ?? {};
      const fare = [rule.fare];
      for (const connection of [first, last]) {
        if (connection.transit) {
          const cost = connection.transit.fare_yuan;
          fare.push(cost === null ? '公交地铁接驳费用待核对' : '公交地铁接驳约 ' + cost + ' 元');
        }
      }
      const travelSeconds = first.seconds + boardingMarginSeconds + rideSeconds + last.seconds;
      const leaveAt = start - (boardingMarginSeconds + first.seconds) * 1000;
      const expectedAtStop = start - boardingMarginSeconds * 1000;
      return {
        id: trip.id, vehicle_type: trip.type, title: labels[trip.type], arrive_at: clockLabel(arrive), duration_s: Math.ceil(travelSeconds),
        leave_at: clockLabel(leaveAt), shuttle_at: trip.departure_start, board_by: clockLabel(expectedAtStop),
        shuttle_timing: {
          access: { mode: first.transit ? 'transit' : 'walk', duration_s: first.seconds },
          wait_s: boardingMarginSeconds,
          ride_s: rideSeconds,
          egress: { mode: last.transit ? 'transit' : 'walk', duration_s: last.seconds },
        },
        boarding: trip.boarding_stop, alighting: trip.alighting_stop,
        walk_distance_m: first.meters === null || last.meters === null ? null : first.meters + last.meters,
        fare_text: fare.filter(Boolean).join('；'),
        ...shuttleReservation(trip.booking ?? rule.booking, identity, rule.reservation),
        boarding_note: rule.boarding_note,
        legs: [
          ...(first.transit?.legs ?? [{ kind: '步行到上车点', to: trip.boarding_stop, distance_m: first.meters, point: a }]),
          { kind: '候车', title: '预计 ' + clockLabel(expectedAtStop).slice(11) + ' 到上车点', point: a },
          { kind: '乘车', title: labels[trip.type], from: trip.boarding_stop, to: trip.alighting_stop, time: trip.departure_start, point: a },
          ...(last.transit?.legs ?? [{ kind: '下车后步行', to: destination.name, distance_m: last.meters, point: destination }]),
        ],
      };
    } catch {
      failed = true;
      return null;
    }
  }));
  const feasible = sortPlans(plans.filter(Boolean), input.preferences ?? []);
  let message = failed ? '部分接驳路线未取得数据。' : '';
  if (!feasible.length) {
    message ||= missed ? '按到站时间赶不上已收录班次，或其余班次不符合条件。' :
      '暂无符合时刻或到达限制的班次。坐满发车的班次可在时刻表查看。';
  }
  return finished('shuttle', feasible.slice(0, 5), message, feasible.length ? 'results' : failed ? 'unavailable' : 'no_match');
}

export async function compareJourneys(input, { now = Date.now, amap, timetable = savedTimetable } = {}) {
  const { origin, destination, departure_mode, departure_at, latest_arrival_at, identity_category,
    preferences = [], shuttle_only = false, shuttle_types } = input ?? {};
  if (typeof shuttle_only !== 'boolean' || (shuttle_types !== undefined &&
      (!Array.isArray(shuttle_types) || !shuttle_types.length ||
        shuttle_types.some(type => typeof type !== 'string' || !Object.hasOwn(labels, type))))) {
    throw new RangeError('请核对查询范围。');
  }
  if (!pointValid(origin) || !pointValid(destination)) throw new RangeError('请选择有效的出发地和目的地。');
  if (metersBetween(origin, destination) < 1) throw new RangeError('请选择不同的出发地和目的地。');
  if (metersBetween(origin, cityCenter) > 100000 || metersBetween(destination, cityCenter) > 100000) {
    throw new RangeError('当前支持上海市内出行，请重新选择地点。');
  }
  if (!['now', 'scheduled'].includes(departure_mode)) throw new RangeError('请选择出发时间。');
  if (identity_category != null && !['student', 'staff'].includes(identity_category)) throw new RangeError('乘车身份不受支持。');
  if (!Array.isArray(preferences) || preferences.some(key => !Object.hasOwn(planMetrics, key))) {
    throw new RangeError('请核对出行偏好。');
  }
  const departure = departure_mode === 'now' ? now() : dateValue(departure_at);
  const deadline = latest_arrival_at ? dateValue(latest_arrival_at) : Infinity;
  if (!Number.isFinite(departure) || Number.isNaN(deadline) || deadline < departure) {
    throw new RangeError('请核对出发时间和最晚到达时间。');
  }
  const maps = amap ?? amapRouting();
  const school = Promise.resolve().then(() => shuttleRoutes(maps, input, departure, deadline, timetable()))
    .catch(() => finished('shuttle', [], '校车资料暂不可用，请稍后重试。', 'unavailable'));
  const groups = shuttle_only ? [await school] : await Promise.all([
    maps.transit(origin, destination, departure).then((routes) => {
      const plans = routes.filter(route => departure + route.duration_s * 1000 <= deadline);
      return finished('public', sortPlans(plans, preferences), plans.length ? '' : '高德暂无符合条件的公交或地铁方案。');
    }).catch(() => finished('public', [], '高德公交和地铁查询暂不可用，请检查地图配置后重试。', 'unavailable')),
    school,
  ]);
  return { departure_at: clockLabel(departure), groups };
}

export async function handleJourneyComparison(request, response) {
  response.set('Cache-Control', 'no-store');
  try {
    return response.json(await compareJourneys(request.body));
  } catch (error) {
    if (error instanceof RangeError) return response.status(422).json({ message: error.message });
    return response.status(503).json({ message: '出行查询暂不可用，请稍后重试。' });
  }
}
