const config = require('../config/runtime');
const { requestJson } = require('./http');
const { places, identities, scheduledTime, prepareConditions } = require('../domain/conditions');
const { courseLabel } = require('../domain/timetable');
const { firstMonday, reviewDraft } = require('../domain/semester');

const source = '课次 · 正式课表转换';
const courseFields = ['date', 'start_time', 'end_time', 'campus', 'campus_code', 'room', 'course_name', 'attendance'];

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

// 原图只交给配置的 Express OCR 服务，不放入页面 data、日志或本地缓存。
function chooseScreenshot(chat) {
  return new Promise((resolve, reject) => {
    const pick = chat ? wx.chooseMessageFile : wx.chooseMedia;
    if (!pick || !wx.getFileSystemManager) return reject(new Error('当前环境无法选择图片，请换一种导入方式。'));
    pick.call(wx, {
      count: 1,
      ...(chat ? { type: 'image' } : { mediaType: ['image'], sourceType: ['album'], sizeType: ['original'] }),
      fail: e => /cancel/i.test(e?.errMsg || '') ? resolve(null) : reject(new Error('无法选择截图，请重试或换一种导入方式。')),
      success({ tempFiles }) {
        const file = tempFiles?.[0];
        const path = file?.tempFilePath || file?.path;
        if (!path || file.size > 5 * 1024 * 1024) return reject(new Error('请选择不超过 5 MB 的 PNG 或 JPEG 截图。'));
        wx.getFileSystemManager().readFile({
          filePath: path, encoding: 'base64',
          success: ({ data }) => resolve(data),
          fail: () => reject(new Error('读取截图失败，请重新选择。')),
        });
      },
    });
  });
}

async function recognizeScreenshot(image) {
  try {
    const result = await requestJson(wx, { ...config, REQUEST_TIMEOUT_MS: 65000 }, prefix + 'ocr', 'POST',
      { image_base64: image, context: { week1_monday: firstMonday } });
    return reviewDraft(result);
  } catch (error) {
    const code = error.body?.error_code;
    if (code === 'OCR_DEPENDENCIES_MISSING') throw new Error('服务端未安装课表识别组件，请先用课次文件导入。');
    if (code === 'OCR_BUSY') throw new Error('识别服务正在处理其他课表，请稍后重试。');
    throw error;
  }
}

function courseIssueIndex(issue) {
  const match = /^courses\[(\d+)\]\.(\w+)$/.exec(issue.field);
  return match ? { index: Number(match[1]), field: match[2] } : null;
}

async function importCourses(input, existingRows) {
  const reply = await requestJson(wx, config, prefix + 'imports', 'POST', { courses: input });
  if (!reply.timetable_id || !reply.timetable_access?.token || !Array.isArray(reply.courses) ||
      !Number.isFinite(Date.parse(reply.timetable_access.expires_at))) {
    throw new Error('接口未返回有效课表，请重新导入。');
  }

  // 正式接口按输入顺序返回有效课次，并用原输入下标报告拒绝的课次。
  const rejected = new Map();
  for (const issue of reply.field_issues ?? []) {
    const position = courseIssueIndex(issue);
    if (!position || position.index >= input.length || !courseFields.includes(position.field)) {
      throw new Error('无法将课表接口缺项与原课次关联，请重新导入。');
    }
    const fields = rejected.get(position.index) ?? [];
    if (!fields.includes(position.field)) fields.push(position.field);
    rejected.set(position.index, fields);
  }
  if (!reply.courses.length || reply.courses.length + rejected.size !== input.length ||
      reply.courses.some(course => !course?.course_session_id) ||
      new Set(reply.courses.map(course => course.course_session_id)).size !== reply.courses.length) {
    throw new Error('无法将课表接口结果与原课次关联，请重新导入。');
  }

  let accepted = 0;
  const courses = input.map((course, index) => {
    const missingFields = rejected.get(index) ?? [];
    const record = missingFields.length ? { ...course, course_session_id: null } : reply.courses[accepted++];
    return { ...record, entryId: existingRows?.[index]?.entryId ?? reply.timetable_id + ':' + index,
      inputIndex: index, missingFields, canSelect: missingFields.length === 0 && record.attendance !== 'online' };
  });
  return { ...reply, input, courses };
}

function checkPair(courses, previous, target) {
  const orderError = '请选择同日按时间排列且相邻的两门课。';
  if (previous.date !== target.date || previous.start_time >= target.start_time ||
      previous.end_time > target.start_time) throw new Error(orderError);

  for (const course of courses) {
    if (course === previous || course === target) continue;
    if (course.attendance === 'online') continue;
    if (!scheduledTime(course.date, '00:00')) {
      throw new Error('课表中有课次缺少有效日期，无法核对相邻关系。请补充课次后重试。');
    }
    if (course.date !== target.date) continue;
    if (!scheduledTime(course.date, course.start_time) ||
        (course.start_time < previous.start_time && !scheduledTime(course.date, course.end_time)) ||
        course.start_time === previous.start_time || course.start_time === target.start_time) {
      throw new Error('同日课次的起止时间无法确定相邻关系，请核对课次后重试。');
    }
    if (course.start_time > previous.start_time && course.start_time < target.start_time) {
      throw new Error(orderError);
    }
  }
}

async function convert(timetable, form, previous, target, link) {
  if (!target) throw new Error('请选择要前往的课程。');
  const selected = previous ? [previous, target] : [target];
  if (selected.some(course => course.attendance === 'online')) throw new Error('线上课无需到场，请选择线下课次。');
  if (selected.some(course => !course.course_session_id || !timetable.courses.includes(course))) {
    throw new Error('请选择当前课表中信息完整的课次。');
  }
  if (previous) checkPair(timetable.courses, previous, target);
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

module.exports = { importCourses, convert, parseCourseJson, readCourseFile, chooseScreenshot, recognizeScreenshot, courseIssueIndex, source };
