/* Synthetic Vue trees: exercise active-tab selection, privacy and missing fields. */
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {extract, findTimetableEntry} = require('./static/extractor.js');
function fixture() {
  const course = {courseName: '合成课程', campus: '1', campusI18n: '四平路校区',
    classTime: '星期五 3-4节 [2-16双]', studentCode: 'PRIVATE-ID', teacherName: 'PRIVATE-NAME',
    timeTableList: [{dayOfWeek: 5, timeStart: 3, timeEnd: 4, weeks: [2,4,6,8,10,12,14,16],
      roomIdI18n: '合成教室', teacherName: 'PRIVATE-NAME'}]};
  const parent = {$options: {name: 'studentTimeTable'}, queryForm: {calendarId: 'term-1'}, $children: []};
  const component = {$options: {name: 'StuLessonTimeTableCpt'}, $parent: parent,
    $el: {isConnected: true, getClientRects: () => [{}]}, queryParams: {calendarId: 'term-1'}, tableData: [course], $children: []};
  const selector = {$options: {name: 'CalendarSelect'}, value: 'term-1', preClickTerm: {id: 'term-1', fullName: '合成学期'}};
  parent.$children = [component, selector];
  const win = {location: {hostname: '1.tongji.edu.cn'}, document: {getElementById: () => null},
    vueApp: {$children: [parent], token: 'PRIVATE-TOKEN'}};
  return {win, parent, component, course};
}
test('extracts complete course fields without serializing account state', () => {
  const {win} = fixture(); const result = extract(win);
  assert.equal(result.calendar.name, '合成学期');
  assert.equal(result.inspection.course_count, 1);
  assert.equal(result.inspection.structured_session_count, 1);
  assert.equal(result.inspection.missing_weeks, 0);
  assert.equal(result.inspection.sessions_without_readable_room, 0);
  assert.equal(result.inspection.semester_start_available, false);
  assert(!JSON.stringify(result).includes('PRIVATE-'));
});
test('ignores cached hidden timetable instead of merging different semesters', () => {
  const {win, parent, component} = fixture();
  parent.$children.push({...component, $el: {isConnected: true, getClientRects: () => []}, tableData: []});
  assert.equal(extract(win).courses.length, 1);
});
test('rejects a changed semester until the loaded table matches it', () => {
  const {win, parent} = fixture(); parent.queryForm.calendarId = 'term-2';
  assert.throws(() => extract(win), /学期/);
});
test('retains courses without sessions and reports missing fields', () => {
  const {win, component, course} = fixture();
  delete course.timeTableList[0].weeks; delete course.timeTableList[0].roomIdI18n;
  component.tableData.push({courseName: '合成未排课课程'});
  const result = extract(win);
  assert.equal(result.courses.length, 2);
  assert.equal(result.inspection.missing_weeks, 1);
  assert.equal(result.inspection.courses_without_structured_sessions, 1);
  assert.equal(result.inspection.sessions_without_readable_room, 1);
});
test('uses the permitted graduate-page entry instead of an unlisted source-code route', () => {
  const {win} = fixture();
  win.vueApp.$store = {state: {session: {auths: [
    {urlPath: '/GraduateStudentTimeTable', authNameCh: '我的课表'},
    {urlPath: '/studentTimeTableAdmin', authNameCh: '学生课表管理'}
  ]}}};
  assert.equal(findTimetableEntry(win), '/GraduateStudentTimeTable');
  win.vueApp.$store.state.session.auths = [];
  assert.throws(() => findTimetableEntry(win), /未提供/);
});
