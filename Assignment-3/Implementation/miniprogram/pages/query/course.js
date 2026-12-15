const { scheduledTime } = require('../../domain/conditions');

const leads = [0, 5, 10, 15, 20, 30].map(minutes => ({
  minutes, label: minutes ? '提前 ' + minutes + ' 分钟' : '不提前',
}));

function importClock(instant) {
  const ms = Date.parse(instant);
  return Number.isFinite(ms) ? new Date(ms + 8 * 3600000).toISOString().slice(5, 16).replace('T', ' ') : '';
}

function dayLabel(date) {
  if (!date) return '日期待补充';
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  return Number(date.slice(5, 7)) + '月' + Number(date.slice(-2)) + '日 周' + '日一二三四五六'[day];
}

// 按日期显示，始终用原始下标选课。缺日期的课次可以单独补录，仍参与整表相邻检查。
function calendar(courses, selection = 0) {
  const dates = courses.map(course => scheduledTime(course.date, '00:00') ? course.date : '');
  const distinct = [...new Set(dates.filter((_, i) => courses[i].attendance !== 'online'))].sort();
  if (distinct[0] === '') distinct.push(distinct.shift());
  const days = distinct.map(date => ({ date, label: dayLabel(date) }));
  const dayIndex = Math.max(0, distinct.indexOf(dates[selection - 1]));
  const courseOptions = courses.map((course, index) => ({
    index: index + 1, date: dates[index], name: course.course_name || '第 ' + (index + 1) + ' 门课',
    online: course.attendance === 'online',
    time: (course.start_time || '待补') + '–' + (course.end_time || '待补'),
    place: [course.campus || '校区待补', course.room].filter(Boolean).join(' · '),
    incomplete: Boolean(course.missingFields?.length),
  }));
  return {
    days, dayIndex, courseOptions, dayOptions: optionsFor(courseOptions, days[dayIndex]),
    incompleteCount: courseOptions.filter(item => item.incomplete).length,
  };
}

function optionsFor(options, day) {
  return options.filter(item => !item.online && item.date === day?.date).sort((a, b) => a.time.localeCompare(b.time));
}

function windowLabel(draft) {
  if (draft.departureIntent !== 'scheduled') return '';
  const start = scheduledTime(draft.date, draft.time);
  const end = scheduledTime(draft.arrivalDate, draft.arrivalTime);
  if (!start || !end || end < start) return '';
  const mins = (Date.parse(end) - Date.parse(start)) / 60000;
  return [mins >= 60 && Math.floor(mins / 60) + ' 小时', (mins % 60 || !mins) && mins % 60 + ' 分钟']
    .filter(Boolean).join(' ');
}

function hasRepair(missing, changes) {
  return missing.some(item => changes?.[item.number - 1]?.[item.field]?.trim());
}

const courseActions = {
  changeDay(event) {
    const dayIndex = Number(event.detail.value);
    const { days, courseOptions } = this.data;
    if (this.data.courseBusy || !days[dayIndex] || dayIndex === this.data.dayIndex) return;
    this.clearPreview();
    this.pendingOfficialCourse = false;
    this.setData({ dayIndex, dayOptions: optionsFor(courseOptions, days[dayIndex]), previousIndex: 0, targetIndex: 0 });
  },
  pickCourse(event) {
    const field = this.data.sheet;
    const index = Number(event.currentTarget.dataset.index);
    if (this.data.courseBusy || !['previousIndex', 'targetIndex'].includes(field)) return;
    const skipPrevious = index === 0 && field === 'previousIndex';
    if (!skipPrevious && !this.data.dayOptions.some(row => row.index === index)) return;
    this.setData({ sheet: '' });
    this.selectCourse(field, index);
    if (this.data.courseOptions[index - 1]?.incomplete) return this.reviewCourses([index]);
    if (this.data.targetIndex) return this.buildCoursePreview();
  },
  changeLead(event) {
    const leadIndex = Number(event.detail.value);
    if (this.data.courseBusy || !leads[leadIndex] || leadIndex === this.data.leadIndex) return;
    this.setData({ leadIndex });
    if (this.data.targetIndex) return this.buildCoursePreview();
  },
  openCourseReview() {
    this.reviewCourses(this.data.courseOptions.filter(item => item.incomplete).map(item => item.index));
  },
  reviewCourses(indices) {
    if (this.data.courseBusy || this.expireCourseIfDue() || !this.timetable) return;
    this.clearPreview();
    const missing = [...new Set(indices)].flatMap(index => {
      const row = this.timetable.courses[index - 1];
      if (!row) return [];
      const option = this.data.courseOptions[index - 1];
      return row.missingFields.map((field, position) => ({
        id: row.entryId, key: row.entryId + '-' + field, field, label: this.data.repairLabels[field],
        first: position === 0, course: option.name, number: index,
        detail: [option.date, option.time, row.campus, row.room].filter(Boolean).join(' · '),
        value: this.courseRepairs?.[index - 1]?.[field] ?? row[field] ?? '',
      }));
    });
    if (!missing.length) return;
    const labels = [...new Set(missing.map(item => item.label))].join('、');
    this.setData({ officialCourseMissing: missing, courseRepairPending: hasRepair(missing, this.courseRepairs),
      courseError: '所选课次需补充' + labels + '，补齐后再生成条件。' });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
  finishReview() {
    this.clearPreview();
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
};

module.exports = { leads, importClock, calendar, windowLabel, hasRepair, courseActions };
