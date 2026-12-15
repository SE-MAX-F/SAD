const service = require('../../services/timetables');
const { campuses, weekdays, reviewRow, expandTerm, weekView } = require('../../domain/semester');
const { leads } = require('./course');
const { places, scheduledTime } = require('../../domain/conditions');
const { courseLabel } = require('../../domain/timetable');
const { queryState } = require('../../state/query');

const initialSchedule = {
  board: null, review: null, scanMessage: '', editRow: null, weekdays, campuses,
  periodLabels: [], importNote: '', fromSchedule: false,
};

function summary(rows) {
  return {
    rows, online: rows.filter(r => r.online).length,
    unresolved: rows.filter(r => r.error).length,
    unassigned: rows.filter(r => !r.online && !r.campusIndex).length,
  };
}

const scheduleActions = {
  async scanTimetable(event) {
    if (this.data.courseBusy || this.scanTask || this.data.review) return;
    const task = {};
    this.scanTask = task;
    this.setData({ sheet: '', scanMessage: '请选择课表截图…', courseBusy: true, importNote: '' });
    try {
      const image = await service.chooseScreenshot(event.currentTarget.dataset.from === 'chat');
      if (this.scanTask !== task || !image) return;
      this.setData({ scanMessage: '正在识别课表，完成后请核对课次…' });
      const { term, rows } = await service.recognizeScreenshot(image);
      if (this.scanTask !== task) return;
      this.returnFromReview = this.data.homeView;
      this.setData({ review: { term, ...summary(rows) },
        periodLabels: term.periods.map(p => '第 ' + p.period + ' 节'), editRow: null, homeView: 'review' });
      wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
    } catch (error) {
      if (this.scanTask === task) this.setData({ importNote: error.message +
        (this.timetable ? ' 已保留原课表。' : '') });
    } finally {
      if (this.scanTask === task) {
        this.scanTask = null;
        this.setData({ scanMessage: '', courseBusy: false });
      }
    }
  },

  cancelReview() {
    if (this.data.courseBusy) return;
    this.setData({ review: null, editRow: null, importNote: '', sheet: '' });
    this.showView(this.returnFromReview || 'schedule');
  },

  chooseReviewCampus(event) {
    if (!this.data.review || this.data.courseBusy) return;
    const campusIndex = Number(event.currentTarget.dataset.index);
    if (!campuses[campusIndex] || !campusIndex) return;
    const { rows, term } = this.data.review;
    const next = rows.map(row => row.online || row.explicit ? row : reviewRow({ ...row, campusIndex }, term));
    this.setData({ review: { ...summary(next), term, campusIndex }, importNote: '' });
  },

  editLesson(event) {
    if (!this.data.review || this.data.courseBusy) return;
    const row = this.data.review.rows[Number(event.currentTarget.dataset.index)];
    if (row) this.setData({ sheet: 'lesson', editRow: { ...row }, importNote: '' });
  },

  updateLesson(event) {
    const { editRow, review } = this.data;
    if (!editRow || !review) return;
    const { field } = event.currentTarget.dataset;
    const value = event.detail.value;
    const changes = {};
    if (['weekday', 'first', 'last'].includes(field)) changes[field] = Number(value) + 1;
    else if (['name', 'weekText', 'room'].includes(field)) changes[field] = value;
    else if (field === 'campusIndex') Object.assign(changes, { campusIndex: Number(value), explicit: !!Number(value) });
    else if (field === 'online') {
      changes.online = Boolean(value);
      if (!value && !editRow.campusIndex) changes.campusIndex = review.campusIndex || 0;
    } else return;
    this.setData({ editRow: reviewRow({ ...editRow, ...changes }, review.term) });
  },

  saveLesson() {
    const { editRow, review } = this.data;
    if (!review || !editRow || editRow.error) return;
    const rows = review.rows.map(row => row.index === editRow.index ? editRow : row);
    this.setData({ review: { ...review, ...summary(rows) }, editRow: null, sheet: '' });
  },

  async confirmScreenshot() {
    const { review } = this.data;
    if (!review || this.data.courseBusy || this.timetableOperation || review.unresolved) return;
    let courses;
    try {
      courses = expandTerm(review.rows, review.term);
    } catch (error) {
      this.setData({ importNote: error.message });
      return;
    }
    this.setData({ importNote: '' });
    await this.importCourseData(() => courses, '截图导入', false, review.term);
  },

  openSchedule(date) {
    if (this.data.courseBusy) return;
    this.expireCourseIfDue();
    this.showView('schedule');
    this.setData({ board: weekView(this.data.courses, this.term, date || this.data.board?.date) });
  },

  pickStudyWeek(event) {
    const { board } = this.data;
    if (!board) return;
    const { delta } = event.currentTarget.dataset;
    const week = delta ? board.weekIndex + Number(delta) : Number(event.detail.value);
    if (board.weeks[week]) this.openSchedule(board.weeks[week].date);
  },

  pickStudyDay(event) {
    const { date } = event.currentTarget.dataset;
    if (date) this.openSchedule(date);
  },

  departAfterClass(event) {
    if (this.data.courseBusy || this.expireCourseIfDue()) return;
    const row = this.data.courses[Number(event.currentTarget.dataset.index) - 1];
    if (!row || row.attendance === 'online' || row.date !== this.data.board?.date) return;
    const originIndex = places.findIndex(place => place.name === '同济大学' + row.campus);
    const lower = scheduledTime(row.date, row.end_time);
    if (!lower || originIndex < 0 || row.missingFields?.length) {
      this.setData({ importNote: '请核对下课时间和校区，当前支持从嘉定或四平路校区出发。' });
      return;
    }
    const before = queryState.readForm();
    const apply = () => {
      if (before !== queryState.readForm() || this.expireCourseIfDue() || !this.data.courses.includes(row)) return;
      const label = courseLabel(row);
      const source = before.courseSources;
      this.pendingOfficialCourse = false;
      this.edit({
        originIndex, date: row.date, time: row.end_time, departureIntent: 'scheduled', departureCleared: false,
        departureOrigin: 'course', departureMode: 'earliest', courseLowerBound: lower,
        courseSources: { origin: label, departure_at: label, departure_mode: label },
        timetableSource: service.source,
        ...(source.destination || before.destinationIndex === originIndex ? { destinationIndex: -1 } : {}),
        ...(source.latest_arrival_at ? { arrivalTime: '', arrivalDate: '' } : {}),
      });
      this.setData({ previousIndex: 0, targetIndex: 0, fromSchedule: true, showDeadline: !!this.data.form.arrivalTime });
      this.openManual();
    };
    if (!this.data.currentTrip) return apply();
    wx.showModal({ title: '按这节课的下课时间出发？',
      content: row.date + ' ' + row.end_time + ' 起从' + row.campus + '出发，替换本次起点、出发时间和已应用的课表限制。已填的其他条件可在下一页核对。',
      confirmText: '带入条件', success: ({ confirm }) => { if (confirm) apply(); } });
  },

  async queryLesson(event) {
    if (this.data.courseBusy || this.expireCourseIfDue()) return;
    const index = Number(event.currentTarget.dataset.index);
    const row = this.data.courses[index - 1];
    if (!row || row.attendance === 'online' || row.date !== this.data.board?.date) return;
    const dayIndex = this.data.days.findIndex(d => d.date === row.date);
    if (dayIndex < 0) return;
    this.showView('course');
    this.changeDay({ detail: { value: dayIndex } });
    this.selectCourse('previousIndex', 0);
    this.setData({ sheet: 'targetIndex', fromSchedule: true,
      leadIndex: this.term ? leads.findIndex(option => option.minutes === 10) : this.data.leadIndex });
    return this.pickCourse(event);
  },

  backToSchedule() {
    this.setData({ fromSchedule: false });
    this.openSchedule();
  },
};

module.exports = { initialSchedule, scheduleActions };
