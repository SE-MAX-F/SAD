const statusEl = document.getElementById('timetable-status');
const subtitleEl = document.getElementById('timetable-subtitle');
const listEl = document.getElementById('timetable-list');
const directionSelect = document.getElementById('filter-direction');
const daySelect = document.getElementById('filter-day');
const keywordInput = document.getElementById('filter-keyword');
const reloadButton = document.getElementById('reload-timetable');

let snapshot = null;

function formatIdentity(categories) {
  const map = { student: '学生', staff: '教职工', visitor: '访客', unrestricted: '不限身份' };
  if (!Array.isArray(categories) || categories.length === 0) return '不限身份';
  if (categories.includes('visitor')) return '全部人员（含访客）';
  return categories.map((item) => map[item] ?? item).join(' / ');
}

function formatReservation(plan) {
  if (plan.reservation_state === 'not_required') return '免预约，现场排队';
  if (plan.reservation_state === 'required') {
    const exempt = Array.isArray(plan.reservation_exempt_identities) && plan.reservation_exempt_identities.includes('staff')
      ? '（教职工免预约）' : '';
    return `须提前预约${exempt}`;
  }
  return '待核实';
}

function formatFare(plan) {
  const components = plan.fare_components ?? [];
  if (components.length === 0) return '待核实';
  const parts = components.map((item) => {
    const byId = item.amount_fen_by_identity;
    if (byId && (byId.student != null || byId.staff != null)) {
      const s = byId.student != null ? `学生 ${(byId.student / 100).toFixed(0)} 元` : '';
      const t = byId.staff != null ? `教职工 ${(byId.staff / 100).toFixed(0)} 元` : '';
      return [s, t].filter(Boolean).join(' / ');
    }
    if (item.amount_fen === 0) return `${item.label || '乘车'}免费`;
    if (typeof item.amount_fen === 'number') return `${(item.amount_fen / 100).toFixed(0)} 元`;
    return item.label || '待核实';
  });
  return parts.join(' + ');
}

function calendarLabel(calendarId, calendars) {
  if (!calendarId) return '每日运行';
  const cal = calendars?.[calendarId];
  if (!cal) return calendarId;
  const days = cal.weekdays ?? [];
  if (days.length === 7) return '每日';
  if (days.length === 5 && !days.includes(6) && !days.includes(7)) return '工作日（含调休上班）';
  if (days.length === 1 && days[0] === 5) return '仅周五';
  if (days.every((d) => d >= 6)) return '双休日及法定节假日';
  return `周 ${days.join('、')}`;
}

function matchesDayFilter(calendarId, calendars, filter) {
  if (filter === 'all') return true;
  if (!calendarId) return true;
  const days = calendars?.[calendarId]?.weekdays ?? [1, 2, 3, 4, 5, 6, 7];
  if (filter === 'workday') return days.some((d) => d >= 1 && d <= 5);
  if (filter === 'weekend') return days.some((d) => d === 6 || d === 7);
  return true;
}

function placeName(placeId, places) {
  return places?.[placeId]?.name ?? placeId ?? '—';
}

function renderStats(data) {
  const plans = data.plans ?? [];
  let tripCount = 0;
  for (const plan of plans) {
    for (const leg of plan.legs ?? []) {
      tripCount += (leg.trips ?? []).length;
    }
  }
  document.getElementById('stat-plans').textContent = String(plans.length);
  document.getElementById('stat-trips').textContent = String(tripCount);
  document.getElementById('stat-places').textContent = String(Object.keys(data.places ?? {}).length);
}

function populateDirections(data) {
  const current = directionSelect.value;
  const directions = new Map();
  for (const plan of data.plans ?? []) {
    const key = `${plan.coverage_origin}::${plan.coverage_destination}`;
    if (!directions.has(key)) {
      directions.set(key, `${placeName(plan.coverage_origin, data.places)} → ${placeName(plan.coverage_destination, data.places)}`);
    }
  }
  directionSelect.replaceChildren(new Option('全部方向', 'all'));
  for (const [key, label] of directions) {
    directionSelect.add(new Option(label, key));
  }
  if (directions.has(current)) directionSelect.value = current;
}

function renderPlans() {
  if (!snapshot) return;
  const dirFilter = directionSelect.value;
  const dayFilter = daySelect.value;
  const keyword = keywordInput.value.trim().toLowerCase();
  const { places, plans } = snapshot;

  const cards = [];
  for (const plan of plans) {
    const dirKey = `${plan.coverage_origin}::${plan.coverage_destination}`;
    if (dirFilter !== 'all' && dirKey !== dirFilter) continue;

    const dirLabel = `${placeName(plan.coverage_origin, places)} → ${placeName(plan.coverage_destination, places)}`;
    const rows = [];
    for (const leg of plan.legs ?? []) {
      const fromLabel = placeName(leg.from, places);
      const toLabel = placeName(leg.to, places);
      const trips = leg.trips ?? [];
      if (trips.length > 0) {
        for (const trip of trips) {
          const calId = trip.calendar_id || leg.calendar || null;
          if (!matchesDayFilter(calId, plan.calendars, dayFilter)) continue;
          const stops = trip.intermediate_stops ?? leg.intermediate_stops ?? [];
          const calText = calendarLabel(calId, plan.calendars);
          const noteText = trip.route_note || leg.route_note || (stops.length ? `经停：${stops.join('、')}` : '直达');
          const rowText = `${plan.name} ${leg.line_name} ${trip.departure_time_official} ${fromLabel} ${toLabel} ${noteText} ${calText}`.toLowerCase();
          if (keyword && !rowText.includes(keyword)) continue;
          rows.push({
            time: trip.departure_time_official,
            line: leg.line_name,
            note: noteText,
            calendar: calText,
            route: `${fromLabel} → ${toLabel}`,
          });
        }
      } else if (Array.isArray(leg.trip_windows) && leg.trip_windows.length > 0) {
        const firstWindow = leg.trip_windows[0];
        const lastWindow = leg.trip_windows[leg.trip_windows.length - 1];
        const rowText = `${plan.name} ${leg.line_name} ${fromLabel} ${toLabel} 地铁间隔`.toLowerCase();
        if (keyword && !rowText.includes(keyword)) continue;
        rows.push({
          time: `${firstWindow.start_time}–${lastWindow.end_time}`,
          line: leg.line_name,
          note: `按时段间隔发车（${leg.intermediate_stops?.length ?? 0} 个中间站）`,
          calendar: '工作日 / 周末分时运行',
          route: `${fromLabel} → ${toLabel}`,
        });
      }
    }

    if (rows.length === 0) continue;

    const card = document.createElement('section');
    card.className = 'card tt-plan-card';

    const header = document.createElement('div');
    header.className = 'tt-plan-head';
    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.textContent = plan.name;
    const meta = document.createElement('p');
    meta.className = 'tt-plan-meta';
    meta.textContent = `${dirLabel} · 版本 ${plan.version_id}`;
    titleWrap.append(title, meta);

    const badges = document.createElement('div');
    badges.className = 'tt-badges';
    for (const [text, tone] of [
      [formatIdentity(plan.allowed_identity_categories), 'blue'],
      [formatReservation(plan), 'neutral'],
      [formatFare(plan), 'teal'],
    ]) {
      const badge = document.createElement('span');
      badge.className = `badge ${tone}`;
      badge.textContent = text;
      badges.append(badge);
    }
    if (plan.plan_id === 'P-JD-SP-SHUTTLE') {
      const editLink = document.createElement('a');
      editLink.className = 'btn outline small';
      editLink.href = './?draft=publish-demo';
      editLink.textContent = '修订此线路';
      badges.append(editLink);
    }
    header.append(titleWrap, badges);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'feedback-table-wrap';
    const table = document.createElement('table');
    table.className = 'table tt-table';
    table.innerHTML = '<thead><tr><th>发车时刻</th><th>线路</th><th>路线与停靠</th><th>运行日历</th><th>乘车区间</th></tr></thead>';
    const tbody = document.createElement('tbody');
    for (const row of rows) {
      const tr = document.createElement('tr');
      for (const value of [row.time, row.line, row.note, row.calendar, row.route]) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.append(tbody);
    tableWrap.append(table);

    card.append(header, tableWrap);
    cards.push(card);
  }

  listEl.replaceChildren(...cards);
  statusEl.textContent = cards.length === 0 ? '当前筛选条件下没有匹配的班次。' : '';
}

async function loadTimetable() {
  reloadButton.disabled = true;
  statusEl.textContent = '正在读取公开版时刻表…';
  try {
    const response = await fetch('/api/v1/admin/timetable');
    const data = await response.json();
    if (!response.ok) throw new Error(data?.message ?? '读取时刻表失败。');
    snapshot = data;
    subtitleEl.textContent = `当前公开库最近更新：${data.updated_at?.slice(0, 16).replace('T', ' ') ?? '—'}（与查询服务共用同一公开库）`;
    renderStats(data);
    populateDirections(data);
    renderPlans();
  } catch (error) {
    statusEl.textContent = error.message;
  } finally {
    reloadButton.disabled = false;
  }
}

directionSelect.addEventListener('change', renderPlans);
daySelect.addEventListener('change', renderPlans);
keywordInput.addEventListener('input', renderPlans);
reloadButton.addEventListener('click', loadTimetable);

await loadTimetable();
