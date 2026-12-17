import { releaseDesk, showEvidence } from './release.js';
const api = '/api/v1/admin/trips';
const get = (id) => document.getElementById(id);
const typeFilter = get('type-filter');
const directionFilter = get('direction-filter');
const status = get('trip-status');
const formStatus = get('trip-form-status');
const dialog = get('trip-dialog');
const form = get('trip-form');
const fields = form.elements;
const exceptionList = get('trip-exceptions');
const newButton = get('new-trip');
const reloadButton = get('reload-trips');
const saveButton = get('save-trip');
const closeButton = get('close-trip');
const feedbackLink = get('back-feedback');
const linkedTripId = new URLSearchParams(location.search).get('trip');
const returnButton = get('return-feedback');
const leaveDialog = get('leave-trip');
const rulesButton = get('open-rules');
const rulesDialog = get('rules-dialog');
const rulesForm = get('rules-form');
const rulesStatus = get('rules-status');
const ruleType = rulesForm.elements.type;
const saveRulesButton = get('save-rules');
const closeRulesButton = get('close-rules');
const ruleLabels = { eligibility: '乘车资格', reservation: '预约规则', fare: '票价及支付方式', boarding_note: '通用乘车说明' };
const types = Object.fromEntries(Array.from(typeFilter.options, ({ value, text }) => [value, text]));
const weekdayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const holidayLabels = { run: '节假日运行', stop: '节假日停运', by_notice: '节假日按通知' };
const textFields = ['origin', 'destination', 'boarding_stop', 'alighting_stop', 'calendar_note',
  'route_note', 'trip_note', 'source'];
let trips = [];
let rules = {};
let editing;
let initialFeedbackForm;
let pending = [];

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || '维护服务暂时无法处理请求，请重试。');
  return data;
}

function displayStatus(target, message, error = false) {
  target.textContent = message;
  target.classList.toggle('trip-error', error);
}

function direction(trip) {
  return `${trip.origin} → ${trip.destination}`;
}

function departure(trip) {
  return trip.departure_kind === 'when_full' ? `${trip.departure_start}–${trip.departure_end}` : trip.departure_start;
}

function calendar(trip) {
  const days = trip.weekdays.join(',');
  const labels = [
    ({ '1,2,3,4,5,6,7': '每周一至周日', '1,2,3,4,5': '周一至周五', '6,7': '周六和周日' })[days]
      ?? trip.weekdays.map((day) => weekdayNames[day - 1]).join('、'),
    holidayLabels[trip.holiday_policy],
  ].filter(Boolean);
  return labels.join(' · ') || '按指定日期';
}

function fillDirections() {
  const current = directionFilter.value;
  const directions = [...new Set(trips.map(direction))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  directionFilter.replaceChildren(new Option('全部方向', ''), ...directions.map((value) => new Option(value, value)));
  if (directions.includes(current)) directionFilter.value = current;
}

function cell(row, text, detail) {
  const td = row.insertCell();
  td.textContent = text;
  if (detail) {
    const small = document.createElement('small');
    small.textContent = detail;
    td.append(small);
  }
  return td;
}

function render(message) {
  const results = trips.filter((trip) => (!typeFilter.value || trip.type === typeFilter.value)
    && (!directionFilter.value || direction(trip) === directionFilter.value))
    .sort((a, b) => a.departure_start.localeCompare(b.departure_start) || direction(a).localeCompare(direction(b), 'zh-CN'));
  const rows = document.createDocumentFragment();
  for (const trip of results) {
    const row = rows.appendChild(document.createElement('tr'));
    cell(row, departure(trip), trip.departure_kind === 'when_full' ? '坐满发车' : '');
    cell(row, types[trip.type], direction(trip));
    cell(row, calendar(trip), trip.exceptions.length ? `${trip.exceptions.length} 个例外日期` : '');
    cell(row, `上车 · ${trip.boarding_stop}`, `下车 · ${trip.alighting_stop}`);
    const draft = pending.find(x => x.kind === 'trip' && x.id === trip.id);
    const state = row.insertCell();
    if (draft) {
      const link = document.createElement('a');
      link.textContent = '待发布';
      link.className = 'draft-tag';
      link.href = '#pending/trip/' + trip.id;
      state.append(link);
    } else {
      state.textContent = '已发布';
      state.className = 'live-tag';
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn outline';
    button.textContent = '查看与编辑';
    button.setAttribute('aria-label', `查看与编辑 ${departure(trip)} ${types[trip.type]} ${direction(trip)}，${trip.route_note || trip.id}`);
    button.addEventListener('click', () => openTrip(trip));
    row.insertCell().append(button);
  }
  get('trip-list').replaceChildren(rows);
  displayStatus(status, message ?? (results.length ? `显示 ${results.length} 条班次` : '当前筛选范围内没有班次。'));
}

const desk = releaseDesk({ request, openTrip, openRules, loadTrips, types, departure });
let firstLoad = true;
async function loadTrips() {
  reloadButton.disabled = true;
  newButton.disabled = true;
  rulesButton.disabled = true;
  try {
    ({ trips, rules } = await request(api));
    const data = await request('/api/v1/admin/release');
    pending = data.pending;
    ruleType.replaceChildren(...Object.keys(rules).map((type) => new Option(types[type], type)));
    fillDirections();
    render();
    desk.load(data, trips);
    if (firstLoad) {
      firstLoad = false;
      if (linkedTripId && location.hash === '#trips') {
        const match = trips.find(t => t.id === linkedTripId);
        if (match) openTrip(match);
        else displayStatus(status, '反馈所对应的班次不在当前列表内，请核对原路线。', true);
      }
    }
    newButton.disabled = false;
    rulesButton.disabled = false;
  } catch (error) {
    displayStatus(status, error.message, true);
    desk.error(error.message);
  } finally {
    reloadButton.disabled = false;
  }
}

function showSharedRules() {
  const list = get('trip-shared-rules');
  list.replaceChildren();
  const rule = rules[fields.type.value];
  if (!rule) {
    const prompt = document.createElement('dd');
    prompt.textContent = '选择车型后查看适用规则。';
    list.append(prompt);
    return;
  }
  for (const [key, label] of Object.entries(ruleLabels)) {
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = label;
    value.textContent = rule[key] || '待补充';
    list.append(term, value);
  }
}

function fillRulesForm() {
  const rule = rules[ruleType.value];
  for (const key of Object.keys(ruleLabels)) rulesForm.elements[key].value = rule[key];
  for (const key of ['booking', 'access', 'source_rule']) rulesForm.elements[key].value = rule[key] || '';
  for (const key of ['student', 'staff']) rulesForm.elements[key].value = rule[key + '_fen'] / 100;
  displayStatus(rulesStatus, '');
}

function openRules(type) {
  ruleType.value = type || typeFilter.value || 'teacher_shuttle';
  fillRulesForm();
  rulesDialog.showModal();
}
rulesButton.addEventListener('click', () => openRules());
ruleType.addEventListener('change', fillRulesForm);
closeRulesButton.addEventListener('click', () => rulesDialog.close());
rulesDialog.addEventListener('cancel', (event) => {
  if (saveRulesButton.disabled) event.preventDefault();
});
rulesForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (saveRulesButton.disabled) return;
  const type = ruleType.value;
  const body = { ...Object.fromEntries(new FormData(rulesForm)), revision: rules[type].revision };
  for (const key of ['student', 'staff']) body[key + '_fen'] = Math.round(Number(body[key]) * 100);
  saveRulesButton.disabled = true;
  closeRulesButton.disabled = true;
  ruleType.disabled = true;
  displayStatus(rulesStatus, '正在保存…');
  try {
    const { rule } = await request(`${api}/rules/${type}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    rules[type] = rule;
    rulesDialog.close();
    await loadTrips();
    desk.saved('rule', type);
  } catch (error) {
    displayStatus(rulesStatus, error.message, true);
  } finally {
    saveRulesButton.disabled = false;
    closeRulesButton.disabled = false;
    ruleType.disabled = false;
  }
});

function showDepartureFields() {
  const timedWindow = fields.departure_kind.value === 'when_full';
  get('departure-label').textContent = timedWindow ? '时段开始' : '发车时间';
  get('departure-end-field').hidden = !timedWindow;
  fields.departure_end.disabled = !timedWindow;
  fields.departure_end.required = timedWindow;
}

function addException(exception, focus = false) {
  const row = get('exception-template').content.firstElementChild.cloneNode(true);
  const date = row.querySelector('input');
  date.value = exception.date;
  row.querySelector('select').value = exception.action;
  row.querySelector('button').addEventListener('click', () => {
    row.remove();
    get('add-exception').focus();
  });
  exceptionList.append(row);
  if (focus) date.focus();
}

// 仅更新沿用的班次说明，保留维护者改写的说明和公告原文。
function syncDepartureNote() {
  const start = fields.departure_start.value;
  if (!editing.departure_start || !start || !editing.calendar_note) return;
  const note = fields.calendar_note;
  if (note.value === editing.calendar_note || note.value === note.dataset.inherited) {
    note.value = editing.calendar_note.replaceAll(editing.departure_start, start);
    note.dataset.inherited = note.value;
  }
}

function openTrip(trip, notice = null) {
  editing = trip ?? { id: crypto.randomUUID(), revision: 0 };
  form.reset();
  delete fields.calendar_note.dataset.inherited;
  displayStatus(formStatus, '');
  get('trip-dialog-title').textContent = trip ? '查看与编辑班次' : '新增班次';
  get('trip-version').textContent = trip
    ? `维护修订 ${trip.revision}${trip.origin_version ? ` · 导入自 ${trip.origin_version}` : ''}`
    : '';
  get('trip-version').hidden = !trip;
  exceptionList.replaceChildren();
  if (trip) {
    for (const name of [...textFields, 'type', 'departure_kind', 'departure_start', 'departure_end',
      'holiday_policy', 'valid_from', 'valid_to', 'duration_min', 'duration_max']) {
      fields[name].value = trip[name] ?? '';
    }
    fields.stops.value = trip.stops.join('\n');
    for (const checkbox of fields.weekdays) checkbox.checked = trip.weekdays.includes(Number(checkbox.value));
    for (const exception of trip.exceptions) addException(exception);
  } else {
    fields.type.value = typeFilter.value;
    prefillNewTrip();
  }
  if (notice) {
    editing = { ...editing, announcement: notice.announcement };
    for (const [key, value] of Object.entries(notice.values)) {
      if (key === 'weekdays') {
        for (const checkbox of fields.weekdays) checkbox.checked = value.includes(Number(checkbox.value));
      } else fields[key].value = value;
    }
    syncDepartureNote();
    if (notice.values.duration_max && fields.trip_note.value === '预计车程为原查询库中的演示估算。') {
      fields.trip_note.value = '预计车程按公告中的发车和到站时刻计算。';
    }
  }
  get('trip-origin').hidden = !editing.announcement;
  get('trip-origin').open = false;
  if (editing.announcement) showEvidence(get('trip-origin-text'), editing.announcement);
  showDepartureFields();
  showSharedRules();
  returnButton.hidden = feedbackLink.hidden || !trip || !!notice || (!!linkedTripId && trip.id !== linkedTripId);
  initialFeedbackForm = returnButton.hidden ? null : JSON.stringify(readForm());
  get('trip-shared-rules').closest('details').open = false;
  dialog.querySelector('.trip-form-body').scrollTop = 0;
  dialog.showModal();
}

function prefillNewTrip() {
  const template = desk.current()?.trips.find(item => item.type === fields.type.value);
  if (!template || editing.origin_version || editing.revision) return;
  for (const key of ['origin', 'destination', 'boarding_stop', 'alighting_stop', 'valid_from', 'valid_to',
    'duration_min', 'duration_max']) fields[key].value = template[key] ?? '';
}

function readForm() {
  const data = new FormData(form);
  const lines = (name) => data.get(name).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const numeric = (name) => data.get(name) ? Number(data.get(name)) : null;
  return {
    ...Object.fromEntries(data), revision: editing.revision, stops: lines('stops'), announcement: editing.announcement,
    weekdays: data.getAll('weekdays').map(Number),
    duration_min: numeric('duration_min'), duration_max: numeric('duration_max'),
    exceptions: Array.from(exceptionList.children, (row) => ({
      date: row.querySelector('input').value, action: row.querySelector('select').value,
    })),
  };
}

function leaveTrip(toFeedback) {
  if (saveButton.disabled) return;
  function leave() {
    dialog.close();
    if (toFeedback) location.assign(feedbackLink.href);
  }
  if (initialFeedbackForm === null || initialFeedbackForm === JSON.stringify(readForm())) {
    leave();
    return;
  }
  get('leave-message').textContent = toFeedback
    ? '返回原反馈将放弃本次修改。'
    : '关闭窗口将放弃本次修改。';
  const discard = get('discard-trip');
  discard.textContent = toFeedback ? '放弃修改并返回' : '放弃修改并关闭';
  discard.onclick = () => {
    leaveDialog.close();
    leave();
  };
  leaveDialog.showModal();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (saveButton.disabled) return;
  saveButton.disabled = true;
  closeButton.disabled = true;
  returnButton.disabled = true;
  displayStatus(formStatus, '正在保存…');
  try {
    const { trip } = await request(`${api}/${editing.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(readForm()),
    });
    if (typeFilter.value && typeFilter.value !== trip.type) typeFilter.value = '';
    if (directionFilter.value && directionFilter.value !== direction(trip)) directionFilter.value = '';
    dialog.close();
    await loadTrips();
    desk.saved('trip', trip.id);
  } catch (error) {
    displayStatus(formStatus, error.message, true);
  } finally {
    saveButton.disabled = false;
    closeButton.disabled = false;
    returnButton.disabled = false;
  }
});

typeFilter.addEventListener('change', () => render());
directionFilter.addEventListener('change', () => render());
fields.departure_kind.addEventListener('change', showDepartureFields);
fields.departure_start.addEventListener('change', syncDepartureNote);
fields.type.addEventListener('change', showSharedRules);
fields.type.addEventListener('change', prefillNewTrip);
get('add-exception').addEventListener('click', () => addException({ date: '', action: 'run' }, true));
returnButton.addEventListener('click', () => leaveTrip(true));
closeButton.addEventListener('click', () => leaveTrip(false));
get('keep-editing').addEventListener('click', () => leaveDialog.close());
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  leaveTrip(false);
});
newButton.addEventListener('click', () => openTrip());
reloadButton.addEventListener('click', loadTrips);
void loadTrips();
