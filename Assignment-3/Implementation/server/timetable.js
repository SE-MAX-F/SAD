import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isObject, runCalculation } from './query.js';

const demoRoute = new URL('../query-design/data/demo-route.json', import.meta.url);
const campusDictionary = new URL('../timetable-import/campus_dictionary.json', import.meta.url);
const campusPlaces = JSON.parse(readFileSync(demoRoute, 'utf8')).campus_default_places;
const campuses = JSON.parse(readFileSync(campusDictionary, 'utf8')).entries;
const timetables = new Map();
const lifetime = 15 * 60_000;
const clockPattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}

export function importTimetable(request, response) {
  const input = request.body?.courses;
  if (!Array.isArray(input) || !input.length || input.length > 500) {
    return response.status(400).json({ error_code: 'INVALID_REQUEST', message: '请提交 1 至 500 条规范化课次。' });
  }

  const courses = [];
  const field_issues = [];
  input.forEach((course, index) => {
    const { date, start_time, end_time, campus, campus_code, room, course_name } = isObject(course) ? course : {};
    const online = course?.attendance === 'online';
    const code = Object.keys(campuses).find(key => campuses[key] === campus || key === campus);
    const name = code ? campuses[code] : campus;
    const invalid = [];
    if (!isDate(date)) invalid.push('date');
    if (typeof start_time !== 'string' || !clockPattern.test(start_time)) invalid.push('start_time');
    if (typeof end_time !== 'string' || !clockPattern.test(end_time) || end_time < start_time) invalid.push('end_time');
    if (!online && (typeof campus !== 'string' || !campus.trim() || (campus_code != null && campus_code !== code))) invalid.push('campus');
    if (!online && (typeof room !== 'string' || !room.trim())) invalid.push('room');
    if (course_name != null && typeof course_name !== 'string') invalid.push('course_name');
    if (invalid.length) {
      field_issues.push(...invalid.map(field => ({
        field: `courses[${index}].${field}`, code: 'invalid_course_field', message: '请补充或修正课次字段。',
      })));
      return;
    }
    courses.push({
      course_session_id: randomUUID(), date, start_time, end_time,
      ...(online ? { attendance: 'online', campus: null, campus_code: null, room: null }
        : { campus: name, campus_code: code ?? null, room }),
      course_name: course_name ?? null,
    });
  });

  if (!courses.length) {
    return response.status(400).json({ error_code: 'INVALID_COURSES', courses, field_issues });
  }
  const now = Date.now();
  for (const [id, timetable] of timetables) {
    if (timetable.expiresAt <= now) timetables.delete(id);
  }
  if (timetables.size >= 128) {
    return response.status(503).json({ error_code: 'TIMETABLE_BUSY', message: '课表服务繁忙，请稍后重试。' });
  }
  const timetable_id = randomUUID();
  const token = randomUUID();
  const expiresAt = now + lifetime;
  timetables.set(timetable_id, { token, expiresAt, courses });
  setTimeout(() => timetables.delete(timetable_id), lifetime).unref();
  return response.status(201).json({
    timetable_id, timetable_access: { token, expires_at: new Date(expiresAt).toISOString() },
    imported_at: new Date(now).toISOString(), courses, field_issues,
  });
}

function requireInput(output, field, code, question) {
  output.field_issues.push({ field, code, message: question });
  output.clarification ??= { field, question, options: [] };
  output.state = 'needs_input';
  output.recovery = { action: 'edit_conditions', stage: 'input' };
}

function completeConditions(output) {
  const places = output.form_conditions;
  for (const field of ['origin', 'destination']) {
    const place = places[field];
    if (place == null) continue;
    if (isObject(place) && Number.isFinite(place.longitude) && Number.isFinite(place.latitude)) continue;
    const code = place.campus_code;
    const campus = Object.hasOwn(campusPlaces, code) ? campusPlaces[code] : null;
    if (campus) {
      places[field] = { ...place, ...campus, selection_source: 'manual' };
    } else {
      const question = field === 'origin' ? '请选择可查询的起点' : '请选择可查询的终点';
      requireInput(output, field, 'place_required', question);
    }
  }
  if (places.departure_at != null && (!Number.isFinite(Date.parse(places.departure_at))
      || Date.parse(places.departure_at) > Date.parse(places.latest_arrival_at))) {
    requireInput(output, 'departure_at', 'invalid_departure', '请填写不晚于课程开始的出发时刻。');
  }
}

export async function generateTimetableConditions(request, response) {
  const timetable = timetables.get(request.params.timetable_id);
  if (!timetable || timetable.expiresAt <= Date.now()) {
    return response.status(410).json({ error_code: 'TIMETABLE_EXPIRED', message: '请重新导入课表。' });
  }
  if (request.get('authorization') !== `Bearer ${timetable.token}`) {
    return response.status(403).json({ error_code: 'INVALID_TIMETABLE_ACCESS', message: '课表访问凭据无效。' });
  }
  const {
    query_id, request_revision, known_conditions, target_course_session_id, previous_course_session_id,
  } = request.body ?? {};
  const target = timetable.courses.find(course => course.course_session_id === target_course_session_id);
  const previous = timetable.courses.find(course => course.course_session_id === previous_course_session_id);
  if (target?.attendance === 'online' || previous?.attendance === 'online') {
    return response.status(400).json({ error_code: 'ONLINE_COURSE', message: '线上课无需到场，请选择线下课次安排出行。' });
  }
  if (typeof query_id !== 'string' || !query_id.trim() ||
      !Number.isSafeInteger(request_revision) || request_revision < 1 ||
      (known_conditions != null && !isObject(known_conditions)) ||
      !target || (previous_course_session_id != null && !previous) || target === previous) {
    return response.status(400).json({ error_code: 'INVALID_REQUEST', message: '请提交有效的查询关联和本次导入中的不同课次。' });
  }

  try {
    const output = await runCalculation('timetable', {
      normalized: true, query_id, request_revision, known_conditions,
      target_course: target, previous_course: previous ?? null,
    });
    if (output.state === 'query_ready' || output.field_issues.every(issue => issue.code === 'required')) {
      completeConditions(output);
    }
    const { form_conditions, condition_origins, departure_intent, place_precision } = output;
    const query_request = output.state === 'query_ready' ? {
      query_id, request_revision, conditions: form_conditions,
      interaction_context: { condition_origins, departure_intent, place_precision },
    } : null;
    return response.json({ ...output, query_request });
  } catch (error) {
    console.error(`课表转换失败（${error.code ?? 'invalid_output'}）`);
    return response.status(503).json({ error_code: 'TIMETABLE_SERVICE_FAILED', message: '课表转换失败，请重试或手动填写条件。' });
  }
}
