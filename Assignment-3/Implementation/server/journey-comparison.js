import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultFeedbackDatabase } from './feedback/store.js';
import { amapRouting, clockLabel } from './amap-routing.js';
import { cycleToChangji, cycleWaypoint } from './campus-access.js';
import { readShuttleTimetable } from './maintenance/trips.js';
import { saveJourneyComparison } from './result-access.js';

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
  duration_s: plan => plan.elapsed_s ?? plan.duration_s,
  travel_s: plan => plan.duration_s,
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

// 只读取公开票价的整数分。步行不收费，公交接驳缺价时仍保留已经核实的分段。
function shuttleFare(rule, identity, first, last) {
  const school = rule[identity + '_fen'];
  const parts = [{ label: '校车', fen: Number.isSafeInteger(school) && school >= 0 ? school : null }];
  for (const [connection, side] of [[first, '上车前'], [last, '下车后']]) {
    if (!connection.transit) continue;
    const yuan = connection.transit.fare_yuan;
    const fen = Number.isFinite(yuan) && yuan >= 0 ? Math.round(yuan * 100) : null;
    parts.push({ label: (first.transit && last.transit ? side : '') + '公交地铁接驳', fen });
  }
  const known = parts.filter(p => p.fen !== null);
  const subtotal = known.reduce((sum, p) => sum + p.fen, 0);
  return {
    fare_yuan: known.length === parts.length ? subtotal / 100 : null,
    known_fare_subtotal_fen: known.length ? subtotal : null,
    fare_missing: parts.filter(p => p.fen === null).map(p => p.label),
    fare_text: parts.map(({ label, fen }) => label + (fen === null ? '票价待核对' :
      (label === '校车' ? ' ' : '约 ') + fen / 100 + ' 元')).join(' · '),
  };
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
      // 按展示的整分钟建议出门，余下的秒数记入候车。不得早于本次查询出发时刻。
      const latestLeave = start - (boardingMarginSeconds + first.seconds) * 1000;
      const leaveAt = Math.max(departure, Math.floor(latestLeave / 60000) * 60000);
      const travelSeconds = (arrive - leaveAt) / 1000;
      const expectedAtStop = leaveAt + first.seconds * 1000;
      const boardingPoint = { coordinate_system: 'GCJ-02', ...a };
      return {
        id: trip.id, vehicle_type: trip.type, title: labels[trip.type], arrive_at: clockLabel(arrive), duration_s: Math.ceil(travelSeconds),
        elapsed_s: Math.ceil((arrive - departure) / 1000),
        leave_at: clockLabel(leaveAt), shuttle_at: trip.departure_start, board_by: clockLabel(expectedAtStop),
        shuttle_timing: {
          access: { mode: first.transit ? 'transit' : 'walk', duration_s: first.seconds },
          wait_s: (start - expectedAtStop) / 1000,
          ride_s: rideSeconds,
          egress: { mode: last.transit ? 'transit' : 'walk', duration_s: last.seconds },
        },
        boarding: trip.boarding_stop, alighting: trip.alighting_stop,
        walk_distance_m: first.meters === null || last.meters === null ? null : first.meters + last.meters,
        ...shuttleFare(rule, identity, first, last),
        ...shuttleReservation(trip.booking ?? rule.booking, identity, rule.reservation),
        boarding_note: rule.boarding_note,
        legs: [
          ...(first.transit?.legs ?? [{ kind: '步行到上车点', to: trip.boarding_stop, distance_m: first.meters, point: boardingPoint }]),
          { kind: '候车', title: '预计 ' + clockLabel(expectedAtStop).slice(11) + ' 到上车点', point: boardingPoint },
          { kind: '乘车', title: labels[trip.type], from: trip.boarding_stop, to: trip.alighting_stop, time: trip.departure_start, point: boardingPoint },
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

function boardsAtChangji(plan) {
  const ride = plan.legs?.find(leg => leg.kind === '乘车');
  return /^昌吉东路(?:站)?$/.test(ride?.from) && /^(?:地铁)?11号线/.test(ride.title);
}

async function cycleJourney(maps, origin, destination, departure, deadline, preferences) {
  // 收录方向由校园查询计算。自选终点从停车后的时刻重新查换乘，保留进站、换乘和出站步行。
  if (destination.place_id) return [];
  const access = await cycleToChangji(origin, maps);
  if (!access) return [];
  const seconds = access.seconds + access.parking_s;
  const stationTime = departure + seconds * 1000;
  if (stationTime >= deadline) return [];
  const routes = await maps.transit(access.point, destination, stationTime);
  const options = routes.filter(plan => boardsAtChangji(plan) &&
    Number.isFinite(plan.duration_s) && plan.duration_s > 0 && stationTime + plan.duration_s * 1000 <= deadline);
  const best = sortPlans(options, preferences)[0];
  if (!best) return [];
  return [{
    ...best, id: 'cycle-changji-' + best.id, title: '骑行 → ' + best.title,
    duration_s: seconds + best.duration_s, arrive_at: clockLabel(stationTime + best.duration_s * 1000),
    legs: [
      { kind: '骑行', via: access.via, to: access.point.name, point: access.point,
        distance_m: access.meters, duration_s: access.seconds },
      { kind: '停车', duration_s: access.parking_s },
      ...best.legs,
    ],
  }];
}

async function publicJourneys(maps, origin, destination, departure, deadline, preferences) {
  const [regular, cycle] = await Promise.allSettled([
    maps.transit(origin, destination, departure),
    cycleJourney(maps, origin, destination, departure, deadline, preferences),
  ]);
  const routes = regular.status === 'fulfilled' ? regular.value : [];
  const plans = routes.filter(route => departure + route.duration_s * 1000 <= deadline);
  if (cycle.status === 'fulfilled') plans.push(...cycle.value);
  if (!plans.length && regular.status === 'rejected') {
    return finished('public', [], '高德公交和地铁查询暂不可用，请检查地图配置后重试。', 'unavailable');
  }
  return finished('public', sortPlans(plans, preferences), plans.length ? '' : '高德暂无符合条件的公交或地铁方案。');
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
    publicJourneys(maps, origin, destination, departure, deadline, preferences),
    school,
  ]);
  return { departure_at: clockLabel(departure), groups };
}

// 一次合并校车和公共交通。模型只接收线路名和已计算的对比，不接收用户的起终点。
export function journeyComparison({ groups, departure_at }, input) {
  const routes = new Map();
  for (const group of groups) {
    for (const plan of group.plans) {
      const rides = plan.legs.filter(leg => leg.kind === '乘车');
      const cycle = plan.legs.some(leg => leg.kind === '骑行');
      const approach = cycle ? '骑行' : boardsAtChangji(plan) && plan.legs[0]?.kind === '步行' ? '步行' : '';
      const lines = rides.map(r => r.title?.replace(/[（(].*$/, '').replace(/^(上海)?地铁/, '')).filter(Boolean);
      const shuttle = group.kind === 'shuttle';
      const start = shuttle && plan.shuttle_at ? departure_at.slice(0, 11) + plan.shuttle_at : '';
      const ride = { type: 'ride', start_at: start };
      const name = shuttle ? [plan.shuttle_at, plan.title].filter(Boolean).join(' ') :
        (approach ? approach + '至昌吉东路转' : '') + (lines.join('转') || '公共交通');
      const trip = {
        itinerary_id: plan.id, plan_id: plan.id, arrive_at: plan.arrive_at,
        duration_s: planMetrics.duration_s(plan), travel_s: plan.duration_s, walk_distance_m: plan.walk_distance_m,
        total_fare_fen: planMetrics.total_fare_fen(plan), fare_complete: Number.isFinite(plan.fare_yuan),
        transfer_count: planMetrics.transfer_count(plan), own_bike: cycle, steps: [ride],
      };
      routes.set(plan.id, { name, trip, ride, approach, scheduled: Boolean(start),
        reservation: plan.reservation_state, standbyNote: '' });
    }
  }
  return saveJourneyComparison(routes, { departure_at, latest_arrival_at: input.latest_arrival_at,
    preferences: [...new Set(input.preferences || [])] });
}

export async function boardingWalk(input, maps = amapRouting()) {
  const { origin, destination, mode = 'walk', passed_gate = false } = input ?? {};
  if (!['walk', 'cycle'].includes(mode) || typeof passed_gate !== 'boolean') throw new RangeError('请核对导航方式。');
  if (![origin, destination].every(point => pointValid(point) && metersBetween(point, cityCenter) <= 100000)) {
    throw new RangeError('请在上海市内选择有效的出发地和上车点。');
  }
  if (metersBetween(origin, destination) < 1) return { duration_s: 0, distance_m: 0, steps: [] };
  if (mode === 'cycle') {
    const gate = !passed_gate && cycleWaypoint(origin, destination);
    const via = gate && metersBetween(origin, gate) > 15;
    const parts = await Promise.all(via ?
      [maps.cyclingGuide(origin, gate), maps.cyclingGuide(gate, destination)] :
      [maps.cyclingGuide(origin, destination)]);
    if (parts.some(p => !p?.steps?.length)) throw new RangeError('未找到完整骑行路线，请重新定位或打开微信地图。');
    if (!via) return parts[0];
    const [campus, onward] = parts;
    const steps = campus.steps.slice();
    const last = steps.at(-1);
    steps[steps.length - 1] = { ...last,
      instruction: last.instruction.replace(/到达目的地[。！]?$/, '') + '，经' + gate.name + '继续骑行' };
    return { via: gate.name, via_step_count: steps.length,
      distance_m: campus.distance_m + onward.distance_m, duration_s: campus.duration_s + onward.duration_s,
      steps: steps.concat(onward.steps) };
  }
  const route = await maps.walkingGuide(origin, destination);
  if (!route) throw new RangeError('未找到完整步行路线，请核对位置或打开微信地图。');
  return route;
}

export async function handleBoardingWalk(request, response) {
  response.set('Cache-Control', 'no-store');
  try {
    return response.json(await boardingWalk(request.body));
  } catch (error) {
    if (error instanceof RangeError) return response.status(422).json({ message: error.message });
    return response.status(503).json({ message: (request.body?.mode === 'cycle' ? '骑行' : '步行') + '路线暂时不可用，请稍后重试。' });
  }
}

export async function handleJourneyComparison(request, response) {
  response.set('Cache-Control', 'no-store');
  try {
    const journey = await compareJourneys(request.body);
    if (!request.body.shuttle_only) journey.comparison = journeyComparison(journey, request.body);
    return response.json(journey);
  } catch (error) {
    if (error instanceof RangeError) return response.status(422).json({ message: error.message });
    return response.status(503).json({ message: '出行查询暂不可用，请稍后重试。' });
  }
}
