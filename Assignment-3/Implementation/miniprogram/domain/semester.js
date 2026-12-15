// 截图提供每周安排，教学周和作息由服务端按选定学期返回。日期换算只用日历日。
const firstMonday = '2026-09-14';
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const campuses = ['待选择', '嘉定校区', '四平路校区'];
const dayMs = 86400000;
const dayNumber = date => Date.parse(date + 'T00:00:00Z') / dayMs;
const plusDays = (date, offset) => new Date((dayNumber(date) + offset) * dayMs).toISOString().slice(0, 10);
const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const shortDate = date => Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日';

function parseWeeks(value, limit) {
  const result = new Set();
  for (const part of value.replace(/[\s周]/g, '').split(/[,，、]/)) {
    const range = /^(\d{1,2})(?:[-–~至](\d{1,2}))?([单双]?)$/.exec(part);
    if (!range) return [];
    const start = Number(range[1]);
    const end = Number(range[2] || start);
    if (start < 1 || start > end || end > limit) return [];
    for (let n = start; n <= end; n++) {
      if (!range[3] || n % 2 === (range[3] === '单' ? 1 : 0)) result.add(n);
    }
  }
  return [...result].sort((a, b) => a - b);
}

function weekText(weeks) {
  if (!weeks?.length) return '';
  if (weeks.length === 1) return String(weeks[0]);
  const gap = weeks[1] - weeks[0];
  if (gap > 2 || gap < 1 || weeks.some((week, i) => week !== weeks[0] + i * gap)) return weeks.join(',');
  return weeks[0] + '-' + weeks[weeks.length - 1] + (gap === 2 ? (weeks[0] % 2 ? '单' : '双') : '');
}

function reviewRow(row, term) {
  const start = term.periods.find(p => p.period === row.first);
  const end = term.periods.find(p => p.period === row.last);
  const weeks = parseWeeks(row.weekText, term.teaching_week_count);
  const clock = start && end && row.first <= row.last ? start.start_time + '–' + end.end_time : '';
  const error = !row.name.trim() ? '补充课名' : !weekdays[row.weekday - 1] ? '补充星期' :
    !clock ? '核对起止节次' : !weeks.length ? '核对教学周' :
    !row.online && !campuses[row.campusIndex] ? '核对校区' :
    !row.online && !row.campusIndex ? '选择校区' : '';
  return { ...row, weeks, clock, error, day: weekdays[row.weekday - 1] || '星期待补',
    location: row.online ? '线上 · 无需到场' : [campuses[row.campusIndex], row.room.trim() || '教室待补'].join(' · ') };
}

function reviewDraft(result) {
  const { courses, course_details: details, calendar, periods } = result;
  if (!courses?.length) throw new Error('没有识别到课程，请保留星期、节次和完整的紫色课程块。');
  if (calendar?.week1_monday !== firstMonday || !calendar.teaching_week_count || !periods?.length ||
      courses.length !== details?.length) throw new Error('未取得完整的秋季校历和课次，请检查课表识别服务。');
  const term = { ...calendar, periods };
  const rows = courses.map((course, index) => {
    const detail = details[index];
    const online = course.attendance === 'online';
    return reviewRow({
      index, name: course.course_name || '', weekday: detail.weekday || 0,
      first: detail.shared_block ? 0 : detail.period_start || 0, last: detail.shared_block ? 0 : detail.period_end || 0,
      weekText: weekText(detail.teaching_weeks), online, room: course.room || '',
      campusIndex: Math.max(0, campuses.indexOf(course.campus)), explicit: Boolean(course.campus),
    }, term);
  });
  return { term, rows };
}

function expandTerm(rows, term) {
  const dates = [];
  for (const row of rows) {
    const r = reviewRow(row, term);
    if (r.error) throw new Error((r.name || '这门课') + '需' + r.error + '。');
    const [start_time, end_time] = r.clock.split('–');
    for (const week of r.weeks) {
      const date = plusDays(term.week1_monday, (week - 1) * 7 + r.weekday - 1);
      if (date > term.end_date) throw new Error('课次超出本学期，请核对教学周。');
      dates.push({ date, start_time, end_time, course_name: r.name.trim(),
        ...(r.online ? { attendance: 'online', campus: null, room: null }
          : { campus: campuses[r.campusIndex], room: r.room.trim() || null }) });
    }
  }
  if (!dates.length || dates.length > 500) throw new Error('本次可导入 1 至 500 个课次。');
  return dates.sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time));
}

function weekView(courses, term, wanted) {
  const current = today();
  const dates = courses.map(c => c.date).filter(date => /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(dayNumber(date)) && plusDays(date, 0) === date).sort();
  if (!dates.length) return null;
  const weekday = new Date(dates[0] + 'T00:00:00Z').getUTCDay();
  const first = term?.week1_monday || plusDays(dates[0], -((weekday + 6) % 7));
  const weekOf = date => Math.floor((dayNumber(date) - dayNumber(first)) / 7);
  const mondays = term ? Array.from({ length: weekOf(term.end_date) + 1 }, (_, i) => plusDays(first, i * 7))
    : [...new Set(dates.map(d => plusDays(first, weekOf(d) * 7)))];
  const day = wanted || (term && current >= first && current <= term.end_date ? current : dates[0]);
  const weekIndex = Math.max(0, mondays.indexOf(plusDays(first, weekOf(day) * 7)));
  const days = weekdays.map((label, i) => {
    const date = plusDays(mondays[weekIndex], i);
    const list = courses.flatMap((c, index) => c.date === date ? [{
      index: index + 1, name: c.course_name || '课程', time: (c.start_time || '待补') + '–' + (c.end_time || '待补'),
      room: [c.campus || '校区待补', c.room || '教室待补'].join(' · '), online: c.attendance === 'online',
      incomplete: Boolean(c.missingFields?.length),
    }] : []).sort((a, b) => a.time.localeCompare(b.time));
    return { date, label: label.slice(-1), number: Number(date.slice(-2)), list, today: date === current,
      disabled: Boolean(term && date > term.end_date) };
  });
  const active = days.find(d => d.date === day && !d.disabled) || days[0];
  const weeks = mondays.map((date, i) => ({
    date, label: term ? '第 ' + (i + 1) + ' 周' + (i >= term.teaching_week_count ? ' · 考试周' : '') : shortDate(date) + '起',
  }));
  const online = days.reduce((n, d) => n + d.list.filter(c => c.online).length, 0);
  return { weeks, weekIndex, days, date: active.date, dateLabel: shortDate(active.date) + ' 周' + active.label,
    today: active.today, online, count: days.reduce((n, d) => n + d.list.length, 0), list: active.list,
    exams: Boolean(term && weekIndex >= term.teaching_week_count), current: term && current >= first && current <= term.end_date ? current : '' };
}

module.exports = { firstMonday, weekdays, campuses, parseWeeks, reviewDraft, reviewRow, expandTerm, weekView };
