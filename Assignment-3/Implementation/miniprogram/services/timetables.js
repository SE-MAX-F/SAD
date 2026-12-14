const config = require('../config/runtime');
const { requestJson } = require('./http');
const { places, identities, scheduledTime, prepareConditions } = require('../domain/conditions');
const { courseLabel } = require('../domain/timetable');

const source = '课次 · 正式课表转换';
const courseFields = ['date', 'start_time', 'end_time', 'campus', 'campus_code', 'room', 'course_name'];

function parseCourseJson(text) {
  let courses;
  try {
    courses = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('请输入由课次对象组成的 JSON 数组。');
  }
  if (!Array.isArray(courses) || !courses.length || courses.length > 500) {
    throw new Error('请输入 1 至 500 条规范化课次。');
  }
  return courses.map(course => Object.fromEntries(courseFields.flatMap(field => {
    const value = course?.[field];
    return typeof value === 'string' || value === null ? [[field, value]] : [];
  })));
}

function readCourseFile() {
  return new Promise((resolve, reject) => {
    if (typeof wx.chooseMessageFile !== 'function' || typeof wx.getFileSystemManager !== 'function') {
      reject(new Error('当前微信版本不支持选择文件，请粘贴规范化课次 JSON。'));
      return;
    }
    wx.chooseMessageFile({
      count: 1, type: 'file', extension: ['json'],
      success({ tempFiles }) {
        const file = tempFiles?.[0];
        if (!file?.path || !/\.json$/i.test(file.name ?? '')) {
          reject(new Error('请选择规范化课次 JSON 文件。'));
          return;
        }
        if (file.size > 100 * 1024) {
          reject(new Error('课次文件超过 100 KB，请拆分后重新导入。'));
          return;
        }
        wx.getFileSystemManager().readFile({
          filePath: file.path, encoding: 'utf8',
          success: ({ data }) => resolve(data),
          fail: () => reject(new Error('读取课次文件失败，请重新选择。')),
        });
      },
      fail(error) {
        if (/cancel/i.test(error?.errMsg ?? '')) resolve(null);
        else reject(new Error('未能打开文件选择，请重试或粘贴规范化课次 JSON。'));
      },
    });
  });
}
const prefix = '/api/v1/timetables/';

function importCourses(courses) {
  return requestJson(wx, config, prefix + 'imports', 'POST', { courses });
}

async function convert(timetable, form, previous, target, link) {
  if (!target) throw new Error('请选择要前往的课程。');
  if (previous) {
    const day = timetable.courses.filter(course => course.date === target.date)
      .sort((left, right) => left.start_time.localeCompare(right.start_time));
    if (previous.date !== target.date || day.indexOf(previous) + 1 !== day.indexOf(target) ||
        previous.end_time > target.start_time) {
      throw new Error('请选择同日按时间排列且相邻的两门课。');
    }
  }
  const departure = form.departureIntent === 'scheduled' ? scheduledTime(form.date, form.time) : null;
  const result = await requestJson(wx, config, prefix + encodeURIComponent(timetable.timetable_id) + '/conditions', 'POST', {
    ...link,
    target_course_session_id: target.course_session_id,
    previous_course_session_id: previous?.course_session_id,
    known_conditions: {
      origin: places[form.originIndex],
      ...(departure ? { departure_at: departure, departure_mode: form.departureMode } : {}),
      identity_category: identities[form.identityIndex]?.value ?? null,
      luggage: form.luggage.trim() || null,
      preferences: form.preferences.slice(),
    },
  }, timetable.timetable_access.token);
  const conditions = result.form_conditions;
  const request = result.query_request;
  if (result.query_id !== link.query_id || result.request_revision !== link.request_revision ||
      (request && (request.query_id !== link.query_id || request.request_revision !== link.request_revision))) {
    throw new Error('课表响应与当前操作不一致。');
  }
  if (!conditions?.destination || !conditions.latest_arrival_at ||
      !['query_ready', 'needs_input'].includes(result.state)) {
    throw new Error(result.clarification?.question || result.field_issues?.[0]?.message || '无法生成课程条件。');
  }
  const indexOf = place => places.findIndex(item => item.place_id === place?.place_id);
  const latest = conditions.latest_arrival_at;
  const earliest = conditions.departure_at;
  const labels = {};
  for (const [field, origin] of Object.entries(result.condition_origins)) {
    if (origin === 'course') labels[field] = courseLabel(['origin', 'departure_at', 'departure_mode'].includes(field) ? previous : target);
  }
  const draft = {
    ...form, originIndex: indexOf(conditions.origin), destinationIndex: indexOf(conditions.destination),
    departureIntent: result.departure_intent ?? 'scheduled', departureMode: conditions.departure_mode ?? 'fixed',
    departureOrigin: previous ? 'course' : form.departureOrigin,
    departureCleared: false, date: earliest?.slice(0, 10) || '', time: earliest?.slice(11, 16) || '',
    arrivalDate: latest.slice(0, 10), arrivalTime: latest.slice(11, 16),
    courseLowerBound: previous ? earliest : form.courseLowerBound,
    courseSources: { ...form.courseSources, ...labels }, timetableSource: source,
  };
  if (previous && draft.originIndex < 0) throw new Error('前课校区尚未收录，请补充可查询的出发地点。');
  if (draft.destinationIndex < 0) throw new Error('目标课校区尚未收录，请补充可查询的目的地。');
  const queryError = prepareConditions(draft).error || result.clarification?.question ||
    (result.state === 'query_ready' && request?.conditions ? '' : '请补齐表单中的查询条件。');
  if (request && !previous && form.courseSources.origin && conditions.origin?.place_id === places[form.originIndex]?.place_id) {
    const context = request.interaction_context;
    context.condition_origins = { ...context.condition_origins, origin: 'course' };
    context.place_precision = { ...context.place_precision, origin: 'campus' };
  }
  if (request && !previous && form.courseSources.departure_at && earliest === departure) {
    const context = request.interaction_context;
    context.condition_origins = { ...context.condition_origins, departure_at: 'course',
      ...(form.courseSources.departure_mode ? { departure_mode: 'course' } : {}) };
  }
  return { draft, request, queryError, source };
}

module.exports = { importCourses, convert, parseCourseJson, readCourseFile, source };
