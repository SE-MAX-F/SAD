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
  follow_weekdays: '沿用每周运行日',
  run: '法定节假日运行',
  stop: '法定节假日停运',
  by_notice: '法定节假日以临时通知为准',
};

const shanghaiDay = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

function dateRange(start, end, today) {
  const crossYear = start.slice(0, 4) !== end.slice(0, 4);
  const format = date => {
    const [year, month, day] = date.split('-');
    const prefix = crossYear || year !== today.slice(0, 4) ? year + '年' : '';
    return prefix + Number(month) + '月' + Number(day) + '日';
  };
  if (start === end) return format(start);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return format(start) + '至' + (sameMonth ? Number(end.slice(8)) + '日' : format(end));
}

// 先按上海日期截取可见部分，再合并相邻且运行状态相同的日子。原始日历保持不变。
function specialArrangements(trip, today, includePast = false) {
  const dates = [...trip.exceptions].sort((a, b) => a.date.localeCompare(b.date));
  const hasPast = dates.length > 0 && dates[0].date < today;
  const showPast = hasPast && includePast;
  const ranges = [];
  for (const { date, action } of dates) {
    if (!showPast && date < today) continue;
    const last = ranges[ranges.length - 1];
    if (last && last.action === action && Date.parse(date) - Date.parse(last.end) === 86400000) {
      last.end = date;
    } else {
      ranges.push({ action, start: date, end: date });
    }
  }
  const groups = new Map();
  for (const { action, start, end } of ranges) {
    if (!groups.has(action)) groups.set(action, []);
    groups.get(action).push(dateRange(start, end, today));
  }
  const rows = Array.from(groups, ([action, spans]) => ({
    action, dates: spans.join('、'), label: action === 'run' ? '正常运行' : '停运',
  }));
  return { today, hasPast, showPast, rows };
}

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
  };
}

const initialShuttle = {
  types, typeIndex: 0, directions: ['全部方向'], directionIndex: 0,
  trips: [], rules: {}, openId: '', arrangements: null, shuttleLoading: false, shuttleError: '',
};

const shuttleActions = {
  async loadTimetable() {
    if (this.data.shuttleLoading) return;
    this.setData({ shuttleLoading: true, shuttleError: '' });
    try {
      const { trips, rules } = await requestJson(wx, config, '/api/v1/shuttle-timetable');
      this.allTrips = trips.map(displayTrip).sort((a, b) =>
        a.departure_start.localeCompare(b.departure_start) || a.direction.localeCompare(b.direction));
      const current = this.data.directions[this.data.directionIndex];
      const directions = ['全部方向', ...new Set(this.allTrips.map(({ direction }) => direction))];
      this.setData({ rules, directions, directionIndex: Math.max(0, directions.indexOf(current)) });
      this.applyFilters();
    } catch (error) {
      this.setData({ shuttleError: error.message, trips: [] });
    } finally {
      this.setData({ shuttleLoading: false });
    }
  },

  applyFilters() {
    const { typeIndex, directionIndex, directions } = this.data;
    const trips = (this.allTrips || []).filter(({ type, direction }) =>
      (!typeIndex || type === types[typeIndex].value) && (!directionIndex || direction === directions[directionIndex]));
    this.setData({ trips, openId: '', arrangements: null });
  },

  changeType(event) {
    this.setData({ typeIndex: Number(event.detail.value) });
    this.applyFilters();
  },

  changeDirection(event) {
    this.setData({ directionIndex: Number(event.detail.value) });
    this.applyFilters();
  },

  toggleTrip(event) {
    const { id } = event.currentTarget.dataset;
    this.showTripDetails(this.data.openId === id ? '' : id);
  },

  showTripDetails(id, includePast = false) {
    const trip = this.data.trips.find(item => item.id === id);
    this.setData({
      openId: trip ? id : '',
      arrangements: trip ? specialArrangements(trip, shanghaiDay(), includePast) : null,
    });
  },

  togglePastArrangements() {
    const { openId, arrangements } = this.data;
    if (arrangements?.hasPast) this.showTripDetails(openId, !arrangements.showPast);
  },

  showCalendarNote() {
    const trip = this.data.trips.find(item => item.id === this.data.openId);
    if (trip?.calendar_note) {
      wx.showModal({ title: '运行说明', content: trip.calendar_note, showCancel: false, confirmText: '知道了' });
    }
  },

  updateShuttleDay() {
    const { openId, arrangements } = this.data;
    if (arrangements && arrangements.today !== shanghaiDay()) this.showTripDetails(openId);
  },
};

module.exports = { initialShuttle, shuttleActions, specialArrangements };
