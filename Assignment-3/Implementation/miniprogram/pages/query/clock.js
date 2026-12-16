const { queryState } = require('../../state/query');
const { scheduledTime } = require('../../domain/conditions');

// 各列独立滚动。首尾各留两轮，接近边缘时回到中间的同一刻度。
function ticks(size, first = 0) {
  return Array.from({ length: size * 5 }, (_, id) => ({
    id, label: String(first + id % size).padStart(2, '0'),
  }));
}
const hours = ticks(24);
const minutes = ticks(60);
const months = ticks(12, 1);

function center(index, size) {
  return index < size || index >= 4 * size ? 2 * size + index % size : index;
}

function selection(hour, minute) {
  return {
    indices: [center(hour, 24), center(minute, 60)],
    value: hours[hour].label + ':' + minutes[minute].label,
  };
}

function dateSelection(year, month, day, clock) {
  const value = new Date(0);
  value.setUTCFullYear(year, month, 0);
  const count = value.getUTCDate();
  const validDay = Math.min(day, count);
  value.setUTCDate(validDay);
  // 年份保持顺序，只在接近可见范围的两端时加载相邻年份。
  const first = clock?.years[0];
  const years = first && year > first && year < first + 100 ? clock.years :
    Array.from({ length: 101 }, (_, i) => Math.max(1, Math.min(9899, year - 50)) + i);
  const sameMonthSize = clock?.days.length === count * 5;
  return {
    years,
    days: sameMonthSize ? clock.days : ticks(count, 1),
    indices: [year - years[0], center(month - 1, 12), center(validDay - 1, count)],
    value: value.toISOString().slice(0, 10),
    weekday: '周' + '日一二三四五六'[value.getUTCDay()],
  };
}

const clockActions = {
  openClock(event) {
    const { field, value, target = 'form', id } = event.currentTarget.dataset;
    if (this.data.clock || this.data.parsing || this.data.opening) return;
    const course = target === 'course' || target === 'official';
    if (course && this.data.courseBusy) return;
    const base = { field, target, id: id ?? null, revision: queryState.readRevision() };
    const now = new Date(Date.now() + 8 * 3600000).toISOString();
    if (field === 'date' || field === 'arrivalDate') {
      const fallback = field === 'arrivalDate' && scheduledTime(this.data.form.date, '00:00')
        ? this.data.form.date : now.slice(0, 10);
      const date = scheduledTime(value, '00:00') ? value : fallback;
      const title = course ? '上课日期' : field === 'arrivalDate' ? '到达日期' : '出发日期';
      this.setData({ clock: { ...base, title, months, ...dateSelection(...date.split('-').map(Number)) } });
      return;
    }
    const initial = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
      ? value : now.slice(11, 16);
    const [hour, minute] = initial.split(':').map(Number);
    const title = { arrivalTime: '最晚到达', latest_arrival_time: '最晚到达',
      start_time: '上课时间', end_time: '下课时间' }[field] || '出发时间';
    this.setData({ clock: { ...base, title, hours, minutes, ...selection(hour, minute) } });
  },

  scrollClock(event) {
    const { clock } = this.data;
    if (!clock) return;
    if (clock.years) {
      const [y, m, d] = event.detail.value;
      if (!clock.years[y] || !months[m] || !clock.days[d]) return;
      const next = dateSelection(clock.years[y], Number(months[m].label), Number(clock.days[d].label), clock);
      // 月长改变时按原日号重新定位，避免沿用旧的滚轮下标。
      next.indices[1] = center(m, 12);
      if (next.days === clock.days) next.indices[2] = center(d, clock.days.length / 5);
      const patch = { 'clock.indices': next.indices, 'clock.value': next.value, 'clock.weekday': next.weekday };
      if (next.days !== clock.days) patch['clock.days'] = next.days;
      if (next.years !== clock.years) patch['clock.years'] = next.years;
      this.setData(patch);
      return;
    }
    const [hour, minute] = event.detail.value;
    if (!hours[hour] || !minutes[minute]) return;
    const next = selection(hour, minute);
    this.setData({ 'clock.indices': next.indices, 'clock.value': next.value });
  },

  cancelClock() {
    this.setData({ clock: null });
  },

  confirmClock() {
    const { clock } = this.data;
    this.cancelClock();
    if (!clock || clock.revision !== queryState.readRevision()) return;
    const event = { currentTarget: { dataset: { field: clock.field, id: clock.id } }, detail: { value: clock.value } };
    if (clock.target === 'reply') return this.chooseReply(event);
    if (clock.target === 'choice') return this.editTimeChoice(event);
    if (clock.target === 'official') return this.changeOfficialCourseField(event);
    if (clock.target === 'course') {
      if (!this.data.courseBusy) this.fillCourseField(event);
      return;
    }
    this.changeTime(event);
  },
};

module.exports = { clockActions };
