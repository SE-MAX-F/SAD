import { readFileSync } from 'node:fs';
import { Router, json } from 'express';
import { isClockTime } from './review.js';

const demoData = new URL('../../query-design/data/demo-route.json', import.meta.url);
const returnData = new URL('../../query-design/data/shuttle-return.json', import.meta.url);
const typesByPlan = {
  'P-JD-SP-SHUTTLE': 'fixed_shuttle',
  'P-JD-SP-TEACHER': 'teacher_shuttle',
  'P-JD-SP-BEIAN': 'beian_bus',
};
const types = new Set(Object.values(typesByPlan));
const holidayPolicies = new Set(['follow_weekdays', 'run', 'stop', 'by_notice']);
const requiredText = {
  origin: '出发区域', destination: '到达区域', boarding_stop: '上车点', alighting_stop: '下车点',
  source: '资料来源',
};
const ruleLabels = { eligibility: '乘车资格', reservation: '预约规则', fare: '票价及支付方式', boarding_note: '通用乘车说明' };
const previousTeacherDefaults = {
  reservation: '微信「同济大学移动门户」小程序「班车预约」；每天 6:00 开放次日班次预约，所乘班次须与预约班次一致。学生须出示预约成功凭证，持校医院转诊单可免预约乘坐一次。',
  fare: '在校学生单程 5 元（须提前预约后刷一卡通）；在职（含校聘）、退休教职工单程 2 元（刷一卡通）。',
  boarding_note: '在职（含校聘）及退休教职工刷一卡通 2 元；在校学生须在微信「同济大学移动门户」小程序提前预约并出示预约成功凭证后刷一卡通 5 元（持校医院转诊单免预约乘一次）；现场不售票、不接受现金。',
};
const optionalText = ['calendar_note', 'route_note', 'trip_note'];
const tripIdPattern = /^[A-Za-z0-9_-]{1,120}$/;
const validDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
};

function validateTrip(body) {
  const { type, departure_kind, departure_start, departure_end, weekdays, holiday_policy,
    valid_from, valid_to, exceptions, stops, duration_min, duration_max } = body;
  const trip = {};
  for (const [key, label] of Object.entries(requiredText)) {
    const value = body[key];
    if (typeof value !== 'string' || !value.trim() || value.length > 3000) {
      return { error: `请填写${label}（最多 3000 字）。` };
    }
    trip[key] = value.trim();
  }
  for (const key of optionalText) {
    const value = body[key] ?? '';
    const limit = key === 'trip_note' ? 15000 : 3000;
    if (typeof value !== 'string' || value.length > limit) return { error: '班次说明超出长度限制。' };
    trip[key] = value.trim();
  }
  if (!types.has(type)) return { error: '请选择车型。' };
  if (!['fixed', 'when_full'].includes(departure_kind) || typeof departure_start !== 'string' || !isClockTime(departure_start)
    || (departure_kind === 'when_full' && (typeof departure_end !== 'string' || !isClockTime(departure_end) || departure_end <= departure_start))) {
    return { error: '请填写有效的发车时间。坐满发车的结束时间须晚于开始时间。' };
  }
  if (!Array.isArray(weekdays) || weekdays.some((day) => !Number.isInteger(day) || day < 1 || day > 7)
    || !holidayPolicies.has(holiday_policy)) return { error: '请核对每周运行日和节假日规则。' };
  if ((![null, undefined, ''].includes(valid_from) && !validDate(valid_from))
    || (![null, undefined, ''].includes(valid_to) && !validDate(valid_to))
    || (valid_from && valid_to && valid_to < valid_from)) return { error: '请核对班次适用起止日期。' };
  if (!Array.isArray(exceptions) || exceptions.length > 366
    || exceptions.some((item) => !validDate(item?.date) || !['run', 'stop'].includes(item.action)
      || (valid_from && item.date < valid_from) || (valid_to && item.date > valid_to))
    || new Set(exceptions.map(({ date }) => date)).size !== exceptions.length) {
    return { error: '每个例外日期限填一次，须在适用期内并标为运行或停运。' };
  }
  if (!weekdays.length && holiday_policy !== 'run' && !exceptions.some(({ action }) => action === 'run')) {
    return { error: '请选择每周运行日、节假日运行或至少一个加班日期。' };
  }
  if (!Array.isArray(stops) || stops.length > 40
    || stops.some((stop) => typeof stop !== 'string' || !stop.trim() || stop.length > 120)) {
    return { error: '经停站最多 40 个，每站最多 120 字。' };
  }
  if (![duration_min, duration_max].every((value) => value === null
    || (Number.isInteger(value) && value > 0 && value <= 1440))
    || (duration_min === null) !== (duration_max === null)
    || (duration_min !== null && duration_max < duration_min)) {
    return { error: '请填写完整的预计车程范围，最长用时须大于或等于最短用时。' };
  }

  return { trip: {
    ...trip, type, departure_kind, departure_start, departure_end: departure_kind === 'when_full' ? departure_end : null,
    weekdays: [...new Set(weekdays)].sort(), holiday_policy, valid_from: valid_from || null, valid_to: valid_to || null,
    exceptions: exceptions.map(({ date, action }) => ({ date, action })).sort((a, b) => a.date.localeCompare(b.date)),
    stops: stops.map((stop) => stop.trim()), duration_min, duration_max,
  } };
}

function hasTable(database, name) {
  return Boolean(database?.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(name));
}

function rulesFromPlan(plan) {
  const reservationDetails = [plan.reservation_deadline_rule, plan.reservation_standby_note].filter(Boolean).join('');
  return {
    eligibility: plan.eligibility_state === 'restricted' ? '限符合资格的师生' : '公众可乘',
    reservation: plan.reservation_state === 'not_required' ? '无需预约' :
      [plan.reservation_channel, reservationDetails].filter(Boolean).join('；'),
    fare: plan.fare_components.map(({ note }) => note).join('\n'),
    boarding_note: plan.credential_note ?? '',
  };
}

function refreshTeacherDefaults(type, rule) {
  if (type !== 'teacher_shuttle') return rule;
  // 仅升级仍使用旧默认文案的字段，保留维护者已编辑的规则。
  const unchanged = Object.keys(previousTeacherDefaults).filter(key => rule[key] === previousTeacherDefaults[key]);
  if (!unchanged.length) return rule;
  const { plans } = JSON.parse(readFileSync(demoData, 'utf8'));
  const defaults = rulesFromPlan(plans.find(({ plan_id }) => typesByPlan[plan_id] === type));
  return { ...rule, ...Object.fromEntries(unchanged.map(key => [key, defaults[key]])) };
}

function initialTrips(database) {
  const { places, sources, plans } = JSON.parse(readFileSync(demoData, 'utf8'));
  const placeNames = new Map(places.map(({ place_id, name }) => [place_id, name]));
  const references = new Map(sources.map(({ evidence_id, title, reference }) => [evidence_id, [title, reference].filter(Boolean).join(' ')]));
  const current = hasTable(database, 'published_plan_versions')
    ? database.prepare('SELECT plan_json FROM published_plan_versions WHERE is_current = 1').all().map(({ plan_json }) => JSON.parse(plan_json))
    : plans;
  return current.filter(({ plan_id }) => typesByPlan[plan_id]).flatMap((plan) => {
    const { plan_id, version_id } = plan;
    const type = typesByPlan[plan_id];
    const rules = refreshTeacherDefaults(type, rulesFromPlan(plan));
    return plan.legs.flatMap((leg) => leg.trips.map((run) => {
      const calendar = plan.calendars?.[run.calendar_id] ?? leg.calendar;
      const duration = Math.round((run.arrival_offset_s - run.departure_offset_s) / 60);
      const source = (plan.source_refs ?? []).map((ref) => references.get(ref) ?? ref).join('\n');
      return {
        id: run.trip_id, origin_version: version_id,
        details: {
          type, origin: placeNames.get(plan.coverage_origin), destination: placeNames.get(plan.coverage_destination),
          boarding_stop: placeNames.get(leg.from), alighting_stop: placeNames.get(leg.to),
          stops: run.intermediate_stops ?? leg.intermediate_stops ?? [], route_note: run.route_note ?? leg.route_note ?? '',
          departure_kind: 'fixed', departure_start: run.departure_time_official, departure_end: null,
          valid_from: calendar.valid_from, valid_to: calendar.valid_to, weekdays: calendar.weekdays,
          holiday_policy: 'follow_weekdays', calendar_note: calendar.note ?? '',
          exceptions: Object.entries(calendar.exceptions ?? {}).map(([date, action]) => ({ date, action })).sort((a, b) => a.date.localeCompare(b.date)),
          duration_min: duration, duration_max: duration,
          ...rules,
          trip_note: '预计车程为原查询库中的演示估算。',
          source,
        },
      };
    }));
  });
}

function reverseTrips() {
  const { groups, source } = JSON.parse(readFileSync(returnData, 'utf8'));
  const { places, plans } = JSON.parse(readFileSync(demoData, 'utf8'));
  const placeNames = new Map(places.map(({ place_id, name }) => [place_id, name]));
  return groups.flatMap((group, index) => {
    const plan = plans.find(({ plan_id }) => typesByPlan[plan_id] === group.type);
    const calendar = plan.calendars[group.calendar];
    return group.times.map((time) => ({
      id: `SP-JD-${group.type}-${index}-${time.replace(':', '')}`,
      details: {
        type: group.type, origin: placeNames.get('CAMPUS-SP'), destination: placeNames.get('CAMPUS-JD'),
        boarding_stop: placeNames.get('STOP-SP-CHIFENG200'), alighting_stop: placeNames.get(group.stop),
        departure_kind: group.departure_end ? 'when_full' : 'fixed', departure_start: time,
        departure_end: group.departure_end ?? null,
        weekdays: group.weekdays ?? calendar.weekdays,
        valid_from: plan.valid_from, valid_to: plan.valid_to,
        holiday_policy: group.holiday_policy ?? 'follow_weekdays',
        exceptions: Object.entries(calendar?.exceptions ?? {}).map(([date, action]) => ({ date, action })).sort((a, b) => a.date.localeCompare(b.date)),
        calendar_note: group.calendar_note ?? (group.calendar ? '按对应日期运行，具体以校方临时通知为准。' : ''),
        stops: group.stops ?? [], route_note: group.route_note ?? '',
        duration_min: group.minutes, duration_max: group.minutes, source,
        trip_note: '预计车程沿用离线演示参考耗时。',
      },
    }));
  });
}

function missingReverseTrips(trips) {
  return reverseTrips().filter(({ id, details }) => !trips.some((trip) =>
    trip.id === id || (trip.type === details.type && trip.origin === details.origin && trip.destination === details.destination)));
}

function typeRules(details) {
  return Object.fromEntries(Object.keys(ruleLabels).map((key) => [key, details[key] ?? '']));
}

function withoutTypeRules(details, shared) {
  const { eligibility, reservation, fare, boarding_note, ...trip } = details;
  const estimate = '预计车程为原查询库中的演示估算。';
  const legacyRules = refreshTeacherDefaults(details.type, {
    eligibility, reservation, fare, boarding_note: boarding_note?.replace(estimate, '').trim(),
  });
  const extras = Object.entries(legacyRules)
    .filter(([key, value]) => value && value !== shared[key])
    .map(([key, value]) => `${ruleLabels[key]}原班次记录：${value}`);
  const oldEstimate = boarding_note?.includes(estimate) ? estimate : '';
  return { ...trip, trip_note: [trip.trip_note || oldEstimate, ...extras].filter(Boolean).join('\n') };
}

function initializeTrips(database) {
  database.exec('BEGIN IMMEDIATE');
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS maintenance_trips (
        id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL CHECK (revision > 0),
        details_json TEXT NOT NULL,
        origin_version TEXT,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS maintenance_trip_rules (
        type TEXT PRIMARY KEY,
        revision INTEGER NOT NULL CHECK (revision > 0),
        details_json TEXT NOT NULL
      ) STRICT;
    `);
    const hasTrips = database.prepare('SELECT 1 FROM maintenance_trips LIMIT 1').get();
    const hasRules = database.prepare('SELECT 1 FROM maintenance_trip_rules LIMIT 1').get();
    const initial = hasTrips && hasRules ? [] : initialTrips(database);
    const rules = new Map(initial.map(({ details }) => [details.type, typeRules(details)]));
    if (!hasRules) {
      const insertRule = database.prepare('INSERT INTO maintenance_trip_rules (type, revision, details_json) VALUES (?, 1, ?)');
      const removeLegacy = database.prepare('UPDATE maintenance_trips SET details_json = ? WHERE id = ?');
      for (const type of types) insertRule.run(type, JSON.stringify(rules.get(type) ?? typeRules({})));
      for (const { id, details_json } of database.prepare('SELECT id, details_json FROM maintenance_trips').all()) {
        const details = JSON.parse(details_json);
        removeLegacy.run(JSON.stringify(withoutTypeRules(details, rules.get(details.type) ?? {})), id);
      }
    }
    const teacherRow = database.prepare('SELECT details_json FROM maintenance_trip_rules WHERE type = ?').get('teacher_shuttle');
    if (teacherRow) {
      const saved = JSON.parse(teacherRow.details_json);
      const refreshed = refreshTeacherDefaults('teacher_shuttle', saved);
      if (refreshed !== saved) {
        database.prepare('UPDATE maintenance_trip_rules SET details_json = ?, revision = revision + 1 WHERE type = ?')
          .run(JSON.stringify(refreshed), 'teacher_shuttle');
      }
    }
    if (!hasTrips) {
      const insert = database.prepare(`
        INSERT INTO maintenance_trips (id, revision, details_json, origin_version, updated_at) VALUES (?, 1, ?, ?, ?)
      `);
      const importedAt = new Date().toISOString();
      for (const { id, origin_version, details } of initial) {
        insert.run(id, JSON.stringify(withoutTypeRules(details, rules.get(details.type))), origin_version, importedAt);
      }
    }
    const savedTrips = database.prepare('SELECT id, details_json FROM maintenance_trips').all().map(record);
    const insertReturn = database.prepare(`
      INSERT INTO maintenance_trips (id, revision, details_json, updated_at) VALUES (?, 1, ?, ?)
    `);
    for (const { id, details } of missingReverseTrips(savedTrips)) {
      insertReturn.run(id, JSON.stringify(details), new Date().toISOString());
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function record({ details_json, ...metadata }) {
  return { ...JSON.parse(details_json), ...metadata };
}

export function readShuttleTimetable(database) {
  const tripRows = hasTable(database, 'maintenance_trips')
    ? database.prepare('SELECT id, details_json FROM maintenance_trips').all().map(record)
    : null;
  const seed = tripRows?.length ? [] : initialTrips(database);
  const initial = tripRows?.length ? tripRows : seed.map(({ id, details }) => ({ id, ...details }));
  const trips = initial.concat(missingReverseTrips(initial).map(({ id, details }) => ({ id, ...details })));
  const { places } = JSON.parse(readFileSync(demoData, 'utf8'));
  const byName = new Map(places.map(({ name, longitude, latitude }) => [name, { name, longitude, latitude }]));
  const ruleRows = hasTable(database, 'maintenance_trip_rules')
    ? database.prepare('SELECT type, details_json FROM maintenance_trip_rules').all().map(record)
    : seed.map(({ details }) => details);
  return {
    trips: trips.map(({ id, type, origin, destination, boarding_stop, alighting_stop, stops,
      departure_kind, departure_start, departure_end, weekdays, holiday_policy, valid_from, valid_to,
      exceptions, calendar_note, route_note, duration_min, duration_max }) => ({
      id, type, origin, destination, boarding_stop, alighting_stop, stops,
      boarding_point: byName.get(boarding_stop) ?? null, alighting_point: byName.get(alighting_stop) ?? null,
      departure_kind, departure_start, departure_end, weekdays, holiday_policy, valid_from, valid_to,
      exceptions, calendar_note, route_note, duration_min, duration_max,
    })),
    rules: Object.fromEntries(ruleRows.map((rule) => [rule.type, refreshTeacherDefaults(rule.type, typeRules(rule))])),
  };
}

export function createTripRouter({ database, authorizeMaintenance }) {
  initializeTrips(database);
  const router = Router();
  const readAll = database.prepare('SELECT * FROM maintenance_trips');
  const readRules = database.prepare('SELECT * FROM maintenance_trip_rules');
  const updateRule = database.prepare(`
    UPDATE maintenance_trip_rules SET details_json = ?, revision = revision + 1
    WHERE type = ? AND revision = ? RETURNING *
  `);
  const parseJson = json({ limit: '96kb' });
  const create = database.prepare(`
    INSERT INTO maintenance_trips (id, revision, details_json, updated_at) VALUES (?, 1, ?, ?)
    ON CONFLICT(id) DO NOTHING RETURNING *
  `);
  const update = database.prepare(`
    UPDATE maintenance_trips SET details_json = ?, updated_at = ?, revision = revision + 1
    WHERE id = ? AND revision = ? RETURNING *
  `);
  router.use(authorizeMaintenance, (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', (_request, response) => response.json({
    trips: readAll.all().map(record),
    rules: Object.fromEntries(readRules.all().map((row) => [row.type, record(row)])),
  }));
  router.put('/rules/:type', parseJson, (request, response) => {
    const { type } = request.params;
    const revision = request.body?.revision;
    if (!types.has(type) || !Number.isSafeInteger(revision) || revision < 1) {
      return response.status(400).json({ message: '车型或规则修订号无效。' });
    }
    const rule = {};
    for (const [key, label] of Object.entries(ruleLabels)) {
      const value = request.body[key];
      if (typeof value !== 'string' || value.length > 3000 || (key !== 'boarding_note' && !value.trim())) {
        return response.status(422).json({ message: `请核对${label}（最多 3000 字）。` });
      }
      rule[key] = value.trim();
    }
    const saved = updateRule.get(JSON.stringify(rule), type, revision);
    if (!saved) return response.status(409).json({ message: '车型规则已更新。请关闭窗口，重新读取后再修改。' });
    return response.json({ rule: record(saved) });
  });
  router.put('/:id', parseJson, (request, response) => {
    const { id } = request.params;
    const revision = request.body?.revision;
    if (!tripIdPattern.test(id) || !Number.isSafeInteger(revision) || revision < 0) {
      return response.status(400).json({ message: '班次编号或修订号无效。' });
    }
    const { trip, error } = validateTrip(request.body);
    if (error) return response.status(422).json({ message: error });
    const data = JSON.stringify(trip);
    const now = new Date().toISOString();
    const saved = revision === 0 ? create.get(id, data, now) : update.get(data, now, id, revision);
    if (!saved) return response.status(409).json({ message: '该班次已保存或被其他人修改。关闭后重新读取，再核对并保存。' });
    return response.status(revision === 0 ? 201 : 200).json({ trip: record(saved) });
  });
  router.use((error, _request, response, next) => {
    if (error.status === 400 || error.status === 413) {
      return response.status(error.status).json({ message: '班次数据格式有误或内容过长。' });
    }
    return next(error);
  });
  return router;
}
