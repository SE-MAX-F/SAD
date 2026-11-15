/* Read only the course component already loaded in the school page. No requests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TongjiCourseExtractor = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const courseKeys = ['courseCode', 'newCourseCode', 'courseName', 'campus', 'campusI18n',
    'classTime', 'classRoomI18n', 'classRoomName', 'classRoomPractice', 'roomLabel', 'roomLable'];
  const sessionKeys = ['dayOfWeek', 'timeStart', 'timeEnd', 'campus', 'campusI18n',
    'roomIdI18n', 'roomLabel', 'roomLable', 'roomCategory', 'timeTab'];
  function pick(object, keys) {
    const result = {};
    for (const key of keys) {
      const value = object[key];
      if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) result[key] = value;
    }
    return result;
  }
  function walk(roots) {
    const found = [], seen = new Set(), queue = roots.filter(Boolean);
    for (let i = 0; i < queue.length && i < 10000; i++) {
      const item = queue[i];
      if (!item || seen.has(item)) continue;
      seen.add(item); found.push(item);
      if (Array.isArray(item.$children)) queue.push(...item.$children);
    }
    return found;
  }
  function findTimetableEntry(win) {
    const menu = win.vueApp?.$store?.state?.session?.auths;
    if (!Array.isArray(menu)) throw Error('学校菜单尚未加载完成。');
    const queue = [...menu], entries = [], seen = new Set();
    for (let i = 0; i < queue.length && i < 10000; i++) {
      const item = queue[i];
      if (!item || seen.has(item)) continue;
      seen.add(item);
      if (Array.isArray(item.children)) queue.push(...item.children);
      const path = item.urlPath, label = String(item.authNameCh || item.label || item.name || '');
      if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/api/')) continue;
      const known = ['/GraduateStudentTimeTable', '/StudentSchedule', '/studentTimeTable'].includes(path);
      if ((!known && !/我的课表|本人课表|学生课表/.test(label)) || /Admin|teacher|classroom/i.test(path) || /管理|教师|教室|全校|专业/.test(label)) continue;
      const score = (path === '/GraduateStudentTimeTable' ? 100 : 0)
        + (/我的课表|本人课表/.test(label) ? 40 : 0) + (known ? 20 : 0);
      entries.push({path, score});
    }
    entries.sort((a, b) => b.score - a.score);
    if (!entries.length) throw Error('当前账号菜单未提供本人课表入口。');
    return entries[0].path;
  }
  function extract(win) {
    if (win.location.hostname !== '1.tongji.edu.cn') throw Error('请在 1.tongji.edu.cn 的“我的课表”页面点击此书签。');
    const masks = win.document.querySelectorAll?.('.el-loading-mask') || [];
    if (Array.from(masks).some(item => item.isConnected && item.getClientRects().length))
      throw Error('学校页面仍在加载，请等课表显示完成后重试。');
    const roots = [win.vueApp, win.document.getElementById('app')?.__vue__];
    // Cached tabs can coexist. Read only the visible course component.
    const components = walk(roots);
    const matches = components.filter(item => item.$options?.name === 'StuLessonTimeTableCpt'
      && item.$el?.isConnected && item.$el.getClientRects().length > 0);
    if (!matches.length) throw Error('没有找到已打开的课表。请进入“我的课表”，点击查询并等课程显示后重试。');
    if (matches.length !== 1) throw Error('发现多个可见课表，请只保留一个课表页面后重试。');
    const component = matches[0];
    const calendarId = component.queryParams?.calendarId;
    if (calendarId === undefined || calendarId === null || calendarId === '') throw Error('课表尚未加载学期，请查询后重试。');
    let parent = component.$parent;
    while (parent && parent.$options?.name !== 'studentTimeTable') parent = parent.$parent;
    if (parent?.queryForm && String(parent.queryForm.calendarId) !== String(calendarId))
      throw Error('选择的学期与已加载课表不一致，请先点击学校页面的“查询”。');
    const raw = component.tableData;
    if (!Array.isArray(raw) || !raw.length) throw Error('当前课表没有课程记录，请检查学期并查询后重试。');
    if (raw.some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw Error('课程列表格式不完整，请重新查询课表。');
    if (raw.some(item => item.calendarId !== undefined && item.calendarId !== null && String(item.calendarId) !== String(calendarId)))
      throw Error('课程记录与所选学期不一致，请重新查询。');
    const courses = raw.map(item => {
      const course = pick(item, courseKeys);
      if (Array.isArray(item.timeTableList)) course.timeTableList = item.timeTableList.map(entry => {
        if (!entry || typeof entry !== 'object') throw Error('课次记录不完整，请重新查询课表。');
        const session = pick(entry, sessionKeys);
        if (Array.isArray(entry.weeks)) session.weeks = entry.weeks.filter(value => ['number', 'string'].includes(typeof value));
        return session;
      });
      return course;
    });
    const selectors = walk([parent || component]).filter(item => item.$options?.name === 'CalendarSelect'
      && String(item.value) === String(calendarId));
    const selected = selectors[0]?.preClickTerm || {};
    const calendar = pick(selected, ['beginDay', 'endDay']);
    calendar.id = String(calendarId);
    calendar.name = String(selected.fullName || selected.name || selectors[0]?.labelValue || '所选学期');
    const entries = courses.flatMap(course => course.timeTableList || []);
    const missing = key => entries.filter(entry => entry[key] === undefined || entry[key] === null || entry[key] === '').length;
    const inspection = {
      course_count: courses.length,
      structured_session_count: entries.length,
      courses_without_structured_sessions: courses.filter(course => !course.timeTableList?.length).length,
      missing_course_names: courses.filter(course => !course.courseName).length,
      missing_weekday: missing('dayOfWeek'),
      missing_period_start: missing('timeStart'),
      missing_period_end: missing('timeEnd'),
      missing_weeks: entries.filter(entry => !entry.weeks?.length).length,
      sessions_without_readable_room: courses.reduce((count, course) => count + (course.timeTableList || []).filter(entry =>
        ![entry.roomIdI18n, entry.roomLabel, entry.roomLable, course.classRoomI18n, course.classRoomName,
          course.classRoomPractice, course.roomLabel, course.roomLable].some(Boolean)).length, 0),
      courses_without_campus: courses.filter(course => !course.campus && !course.campusI18n
        && !(course.timeTableList || []).some(entry => entry.campus || entry.campusI18n)).length,
      semester_start_available: Boolean(calendar.beginDay)
    };
    return {format: 'tongji-page-timetable/v1', extracted_at: new Date().toISOString(),
      source: {host: '1.tongji.edu.cn', method: 'loaded_page_component'}, calendar, courses, inspection};
  }
  return {extract, findTimetableEntry};
});
