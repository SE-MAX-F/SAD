const config = require('../../config/runtime');
const { requestJson } = require('../../services/http');

const types = [
  { value: '', label: '全部车型' },
  { value: 'teacher_shuttle', label: '教师班车' },
  { value: 'fixed_shuttle', label: '定班车' },
  { value: 'beian_bus', label: '北安跨线' },
];
const typeLabels = Object.fromEntries(types.map(({ value, label }) => [value, label]));
const week = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const holidays = {
  follow_weekdays: '节假日沿用每周运行日',
  run: '法定节假日运行',
  stop: '法定节假日停运',
  by_notice: '法定节假日以临时通知为准',
};

function displayTrip(trip) {
  const weekdays = trip.weekdays.join(',');
  const runningDays = ({
    '1,2,3,4,5': '周一至周五',
    '6,7': '周六和周日',
    '1,2,3,4,5,6,7': '每天',
  })[weekdays] || trip.weekdays.map(day => week[day - 1]).join('、') || '按指定日期';
  const shortName = (name) => name.replace(/^同济大学/, '');
  return {
    ...trip,
    direction: shortName(trip.origin) + ' → ' + shortName(trip.destination),
    timeLabel: trip.departure_end ? trip.departure_start + '–' + trip.departure_end : trip.departure_start,
    typeLabel: typeLabels[trip.type],
    runningDays,
    holidayLabel: holidays[trip.holiday_policy],
    validity: trip.valid_from && trip.valid_to ? trip.valid_from + ' 至 ' + trip.valid_to
      : trip.valid_from ? trip.valid_from + ' 起' : trip.valid_to ? '截至 ' + trip.valid_to : '',
    duration: trip.duration_min == null ? '' : trip.duration_min === trip.duration_max
      ? trip.duration_min + ' 分钟' : trip.duration_min + '–' + trip.duration_max + ' 分钟',
    stopLabel: trip.stops.join('、'),
    exceptionLabels: trip.exceptions.map(({ date, action }) => date + (action === 'run' ? ' 运行' : ' 停运')),
  };
}

Page({
  data: {
    types, typeIndex: 0, directions: ['全部方向'], directionIndex: 0,
    trips: [], rules: {}, openId: '', loading: true, error: '',
  },

  onLoad() {
    this.loadTimetable();
  },

  onPullDownRefresh() {
    this.loadTimetable().finally(() => wx.stopPullDownRefresh());
  },

  async loadTimetable() {
    if (this.loadingTimetable) return;
    this.loadingTimetable = true;
    this.setData({ loading: true, error: '' });
    try {
      const { trips, rules } = await requestJson(wx, config, '/api/v1/shuttle-timetable');
      this.allTrips = trips.map(displayTrip).sort((a, b) =>
        a.departure_start.localeCompare(b.departure_start) || a.direction.localeCompare(b.direction));
      const current = this.data.directions[this.data.directionIndex];
      const directions = ['全部方向', ...new Set(this.allTrips.map(({ direction }) => direction))];
      this.setData({ rules, directions, directionIndex: Math.max(0, directions.indexOf(current)), openId: '' });
      this.applyFilters();
    } catch (error) {
      this.setData({ error: error.message, trips: [] });
    } finally {
      this.loadingTimetable = false;
      this.setData({ loading: false });
    }
  },

  applyFilters() {
    const { typeIndex, directionIndex, directions } = this.data;
    this.setData({ trips: (this.allTrips || []).filter(({ type, direction }) =>
      (!typeIndex || type === types[typeIndex].value) && (!directionIndex || direction === directions[directionIndex])) });
  },

  changeType(event) {
    this.setData({ typeIndex: Number(event.detail.value), openId: '' });
    this.applyFilters();
  },

  changeDirection(event) {
    this.setData({ directionIndex: Number(event.detail.value), openId: '' });
    this.applyFilters();
  },

  toggleTrip(event) {
    const { id } = event.currentTarget.dataset;
    this.setData({ openId: this.data.openId === id ? '' : id });
  },
});
