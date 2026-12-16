const statusEl = document.getElementById('timetable-status');
const subtitleEl = document.getElementById('timetable-subtitle');
const listEl = document.getElementById('timetable-list');
const lineSelect = document.getElementById('filter-line');
const directionSelect = document.getElementById('filter-direction');
const daySelect = document.getElementById('filter-day');
const keywordInput = document.getElementById('filter-keyword');
const reloadButton = document.getElementById('reload-timetable');
const addButton = document.getElementById('add-trip-btn');

const modal = document.getElementById('trip-modal');
const modalTitle = document.getElementById('trip-modal-title');
const tripForm = document.getElementById('trip-form');
const closeModalBtn = document.getElementById('close-trip-modal');
const formErrorEl = document.getElementById('trip-form-error');
const saveTripBtn = document.getElementById('save-trip-btn');

const fields = {
  line_name: document.getElementById('f-line'),
  direction: document.getElementById('f-direction'),
  departure_time: document.getElementById('f-time'),
  boarding_point: document.getElementById('f-boarding'),
  alighting_point: document.getElementById('f-alighting'),
  calendar: document.getElementById('f-calendar'),
  route_type: document.getElementById('f-route-type'),
  stops: document.getElementById('f-stops'),
  fare_note: document.getElementById('f-fare'),
  reservation_note: document.getElementById('f-reservation'),
  duration_note: document.getElementById('f-duration'),
};

let allTrips = [];
let editingId = null;

function populateFilterOptions(trips) {
  const prevLine = lineSelect.value;
  const prevDir = directionSelect.value;
  const lines = Array.from(new Set(trips.map((t) => t.line_name)));
  const dirs = Array.from(new Set(trips.map((t) => t.direction)));

  lineSelect.replaceChildren(new Option('全部线路', 'all'));
  for (const line of lines) lineSelect.add(new Option(line, line));
  if (lines.includes(prevLine)) lineSelect.value = prevLine;

  directionSelect.replaceChildren(new Option('全部方向', 'all'));
  for (const dir of dirs) directionSelect.add(new Option(dir, dir));
  if (dirs.includes(prevDir)) directionSelect.value = prevDir;
}

function renderStats(trips) {
  document.getElementById('stat-trips').textContent = String(trips.length);
  document.getElementById('stat-lines').textContent = String(new Set(trips.map((t) => t.line_name)).size);
  document.getElementById('stat-directions').textContent = String(new Set(trips.map((t) => t.direction)).size);
}

function matchesDay(calendar, filter) {
  if (filter === 'all') return true;
  if (filter === '每日') return calendar.includes('每日');
  if (filter === '工作日') return calendar.includes('工作日') || calendar.includes('每日');
  if (filter === '双休日') return calendar.includes('双休日') || calendar.includes('每日');
  if (filter === '法定节假日') return calendar.includes('法定节假日') || calendar.includes('每日');
  if (filter === '周六') return calendar.includes('周六') || calendar.includes('双休日') || calendar.includes('每日');
  return true;
}

function openTripModal(trip = null) {
  editingId = trip ? trip.id : null;
  modalTitle.textContent = trip ? '编辑班次' : '添加班次';
  formErrorEl.textContent = '';
  for (const [key, input] of Object.entries(fields)) {
    input.value = trip ? (trip[key] ?? '') : '';
  }
  modal.showModal();
}

function renderTrips() {
  const lineFilter = lineSelect.value;
  const dirFilter = directionSelect.value;
  const dayFilter = daySelect.value;
  const keyword = keywordInput.value.trim().toLowerCase();

  const filtered = allTrips.filter((trip) => {
    if (lineFilter !== 'all' && trip.line_name !== lineFilter) return false;
    if (dirFilter !== 'all' && trip.direction !== dirFilter) return false;
    if (!matchesDay(trip.calendar, dayFilter)) return false;
    if (keyword) {
      const text = `${trip.line_name} ${trip.direction} ${trip.departure_time} ${trip.boarding_point} ${trip.alighting_point} ${trip.stops} ${trip.route_type} ${trip.calendar}`.toLowerCase();
      if (!text.includes(keyword)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    listEl.replaceChildren();
    statusEl.textContent = '当前筛选条件下没有匹配的班次。';
    return;
  }
  statusEl.textContent = `当前显示 ${filtered.length} 条班次记录`;

  const groups = new Map();
  for (const trip of filtered) {
    const key = `${trip.line_name} · ${trip.direction}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(trip);
  }

  const cards = [];
  for (const [groupTitle, trips] of groups) {
    const card = document.createElement('section');
    card.className = 'card tt-plan-card';

    const header = document.createElement('div');
    header.className = 'tt-plan-head';
    const titleWrap = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = groupTitle;
    const meta = document.createElement('p');
    meta.className = 'tt-plan-meta';
    const sample = trips[0];
    meta.textContent = `${sample.fare_note || '—'} · ${sample.reservation_note || '—'}`;
    titleWrap.append(h2, meta);

    const countBadge = document.createElement('span');
    countBadge.className = 'badge blue';
    countBadge.textContent = `共 ${trips.length} 班`;
    header.append(titleWrap, countBadge);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'feedback-table-wrap';
    const table = document.createElement('table');
    table.className = 'table tt-table';
    table.innerHTML = '<thead><tr><th>发车时刻</th><th>上车点 → 下车点</th><th>路线类型与停靠</th><th>运行日历</th><th>操作</th></tr></thead>';
    const tbody = document.createElement('tbody');

    for (const trip of trips) {
      const tr = document.createElement('tr');
      const tdTime = document.createElement('td');
      tdTime.textContent = trip.departure_time;

      const tdPoints = document.createElement('td');
      tdPoints.textContent = `${trip.boarding_point} → ${trip.alighting_point}`;

      const tdNote = document.createElement('td');
      tdNote.textContent = [trip.route_type, trip.stops, trip.duration_note].filter(Boolean).join(' · ') || '—';

      const tdCal = document.createElement('td');
      tdCal.textContent = trip.calendar;

      const tdActions = document.createElement('td');
      tdActions.className = 'tt-row-actions';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'text-link';
      editBtn.textContent = '编辑';
      editBtn.addEventListener('click', () => openTripModal(trip));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'text-link tt-delete-link';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => deleteTrip(trip));

      tdActions.append(editBtn, delBtn);
      tr.append(tdTime, tdPoints, tdNote, tdCal, tdActions);
      tbody.append(tr);
    }
    table.append(tbody);
    tableWrap.append(table);
    card.append(header, tableWrap);
    cards.push(card);
  }
  listEl.replaceChildren(...cards);
}

async function deleteTrip(trip) {
  if (!window.confirm(`确定删除「${trip.line_name} ${trip.direction} ${trip.departure_time}」吗？`)) return;
  try {
    const response = await fetch(`/api/v1/admin/timetable/trips/${encodeURIComponent(trip.id)}`, { method: 'DELETE' });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.message ?? '删除失败。');
    await loadTimetable();
  } catch (error) {
    statusEl.textContent = error.message;
  }
}

async function loadTimetable() {
  reloadButton.disabled = true;
  statusEl.textContent = '正在读取时刻表…';
  try {
    const response = await fetch('/api/v1/admin/timetable');
    const data = await response.json();
    if (!response.ok) throw new Error(data?.message ?? '读取时刻表失败。');
    allTrips = data.trips ?? [];
    subtitleEl.textContent = data.schedule_title ?? '当前班车时刻表';
    renderStats(allTrips);
    populateFilterOptions(allTrips);
    renderTrips();
  } catch (error) {
    statusEl.textContent = error.message;
  } finally {
    reloadButton.disabled = false;
  }
}

tripForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  saveTripBtn.disabled = true;
  formErrorEl.textContent = '';
  const payload = Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value.trim()]));
  const url = editingId ? `/api/v1/admin/timetable/trips/${encodeURIComponent(editingId)}` : '/api/v1/admin/timetable/trips';
  const method = editingId ? 'PUT' : 'POST';
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.message ?? '保存班次失败。');
    modal.close();
    await loadTimetable();
  } catch (error) {
    formErrorEl.textContent = error.message;
  } finally {
    saveTripBtn.disabled = false;
  }
});

addButton.addEventListener('click', () => openTripModal(null));
closeModalBtn.addEventListener('click', () => modal.close());
lineSelect.addEventListener('change', renderTrips);
directionSelect.addEventListener('change', renderTrips);
daySelect.addEventListener('change', renderTrips);
keywordInput.addEventListener('input', renderTrips);
reloadButton.addEventListener('click', loadTimetable);

await loadTimetable();
