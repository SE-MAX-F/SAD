const test = require('node:test');
const assert = require('node:assert/strict');
const { academic_calendar: calendar, periods } = require('../../timetable-mapping/tongji-2026-autumn.json');
const { reviewDraft, reviewRow, parseWeeks, expandTerm, weekView } = require('../domain/semester');
const { calendar: selectableDates } = require('../pages/query/course');

function synthetic() {
  return reviewDraft({
    calendar, periods,
    courses: [
      { course_name: '合成课甲', room: '甲楼101' },
      { course_name: '合成课乙', campus: '四平路校区', room: '乙楼202' },
      { course_name: '合成课丙', attendance: 'online' },
    ],
    course_details: [
      { weekday: 2, period_start: 3, period_end: 4, teaching_weeks: [2, 4, 6, 8, 10, 12, 14, 16] },
      { weekday: 3, period_start: 1, period_end: 3, teaching_weeks: [1, 3, 5] },
      { weekday: 7, period_start: 7, period_end: 8, teaching_weeks: [14, 15, 16] },
    ],
  });
}

test('识别结果按排课规则核对，明确校区后才展开，线上课无须教室', () => {
  const { term, rows } = synthetic();
  assert.equal(rows[0].weekText, '2-16双');
  assert.equal(rows[1].clock, '08:00–10:45');
  assert.equal(rows[1].campusIndex, 2);
  assert.equal(rows[2].error, '');
  assert.throws(() => expandTerm(rows, term), /选择校区/);
  rows[0] = reviewRow({ ...rows[0], campusIndex: 1 }, term);
  const courses = expandTerm(rows, term);
  assert.equal(courses.length, 14);
  assert.equal(courses[0].date, '2026-09-16');
  assert.equal(courses.at(-1).date, '2027-01-03');
  assert.equal(courses.at(-1).attendance, 'online');
  assert.equal(courses.at(-1).campus, null);
  assert.equal(courses.at(-1).room, null);
  assert.equal(weekView(courses, term, '2026-12-15').list[0].time, '10:00–11:35');
  assert.equal(weekView(courses, term, '2026-12-22').list.length, 0);
  assert.equal(weekView(courses, term, '2026-12-20').online, 1);
  assert.equal(selectableDates(courses).days.length, 11);
  assert.deepEqual(selectableDates([courses.at(-1)]).dayOptions, []);
});

test('可校正单双周和不连续教学周，超出授课周及节次倒序不能导入', () => {
  assert.deepEqual(parseWeeks('1-5单周，7、8,10-12双', 16), [1, 3, 5, 7, 8, 10, 12]);
  for (const input of ['0', '1-17', '4-1', '2,', '1-3周或5周']) assert.deepEqual(parseWeeks(input, 16), []);
  const { term, rows } = synthetic();
  assert.throws(() => expandTerm([{ ...rows[1], last: 0 }], term), /节次/);
  assert.throws(() => expandTerm([{ ...rows[1], first: 6 }], term), /节次/);
  assert.throws(() => expandTerm([{ ...rows[1], weekText: '17' }], term), /教学周/);
  const corrected = expandTerm([{ ...rows[1], weekText: '9-16', room: '' }], term);
  assert.equal(corrected.length, 8);
  assert.equal(corrected[0].room, null);
  assert.equal(corrected[0].date, '2026-11-11');
});

test('考试周不沿用教学安排，学期末到周五截止', () => {
  const { term, rows } = synthetic();
  const courses = expandTerm([rows[2]], term);
  const exam = weekView(courses, term, '2027-01-04');
  assert.equal(exam.exams, true);
  assert.equal(exam.count, 0);
  const last = weekView(courses, term, '2027-01-15');
  assert.equal(last.weeks.length, 18);
  assert.equal(last.days[4].disabled, false);
  assert.equal(last.days[5].disabled, true);
  assert.equal(last.days[6].disabled, true);
});
