import { initNotices } from './notices.js';
const el = id => document.getElementById(id);
const labels = {
  direction: '乘车方向', boarding_point: '上车点', alighting_point: '下车点', effective_from: '开始日期',
  effective_until: '结束日期', operating_days: '运行日', departure_time: '发车', arrival_time: '到站',
  eligibility: '乘车资格', reservation: '预约', fare_fen: '单程票价', luggage: '行李限制',
  origin: '出发地', destination: '目的地', source: '资料来源', type: '车型', departure_kind: '发车方式',
  departure_start: '发车时间', departure_end: '时段结束', boarding_stop: '上车点', alighting_stop: '下车点',
  duration_min: '最短车程', duration_max: '最长车程', weekdays: '每周运行日', valid_from: '适用起日',
  valid_to: '适用止日', exceptions: '例外日期', stops: '经停站', holiday_policy: '节假日',
  route_note: '路线说明', calendar_note: '运行说明', trip_note: '备注', fare: '票价说明', boarding_note: '乘车说明',
  student_fen: '学生单程', staff_fen: '教职工单程', booking: '预约条件', access: '允许乘坐', source_rule: '规则来源',
};
const meanings = { daily: '每天', weekdays: '周一至周五', teacher_shuttle: '教师班车', fixed_shuttle: '定班车',
  beian_bus: '北安跨线', student: '学生', public: '不限身份', staff: '教职工', campus: '学生及教职工',
  all: '均需预约', none: '无需预约', required: '需预约', not_required: '无需预约', fixed: '定点发车',
  when_full: '坐满发车', follow_weekdays: '按每周运行日', run: '运行', stop: '停运', by_notice: '按临时公告' };
const show = (name, value) => {
  if (value == null || value === '') return '—';
  if (name.endsWith('_fen')) return value / 100 + ' 元';
  if (name === 'booking' && value === 'student') return '学生须预约';
  if (name === 'weekdays') return value.map(n => '周' + '一二三四五六日'[n - 1]).join('、');
  if (name === 'exceptions') return value.map(x => x.date + ' ' + meanings[x.action]).join('，') || '无';
  if (Array.isArray(value)) return value.join('、') || '无';
  if (typeof value === 'object' && value.allowed_identity_categories) return value.allowed_identity_categories.map(k => meanings[k]).join('、');
  if (value.status) return meanings[value.status];
  if (name.startsWith('duration_')) return value + ' 分钟';
  return Object.hasOwn(meanings, value) ? meanings[value] : String(value);
};
function node(tag, text = '', css = '') {
  const n = document.createElement(tag);
  n.textContent = text;
  if (css) n.className = css;
  return n;
}
function status(id, text, error = false) {
  const out = el(id);
  out.hidden = !text;
  out.textContent = text;
  out.classList.toggle('trip-error', error);
}
export function showEvidence(container, notice) {
  container.replaceChildren(node('p', notice.text, 'raw-notice'));
  for (const f of notice.fields) container.append(node('p', (labels[f.field] || f.field) + ' · ' + f.evidence_quote, 'hint'));
}

function initImport({ post, openTrip, selectedTrip }) {
  const text = el('notice-text');
  const title = el('notice-title');
  const pick = el('notice-trip');
  const fields = el('notice-fields');
  const extract = el('extract-notice');
  const adopt = el('notice-adopt');
  const mapping = { departure_time: 'departure_start', effective_from: 'valid_from', effective_until: 'valid_to',
    operating_days: 'weekdays', arrival_time: 'duration_min', boarding_point: 'boarding_stop', alighting_point: 'alighting_stop' };
  let suggestions = [];
  let revision = 0;
  function reset() {
    revision++;
    fields.replaceChildren();
    suggestions = [];
    adopt.disabled = true;
    status('notice-info', '提取后点击字段可定位原句。只将勾选的内容带入草稿。');
  }
  text.addEventListener('input', reset);
  pick.addEventListener('change', reset);
  extract.onclick = async () => {
    reset();
    if (!text.value.trim()) return status('notice-info', '请先粘贴一份公告。', true);
    const seq = revision;
    extract.disabled = true;
    extract.textContent = '提取中…';
    status('notice-info', '正在核对候选字段和原句…');
    try {
      const result = await post('extract', { text: text.value });
      if (seq !== revision) return;
      suggestions = result.fields;
      const trip = selectedTrip();
      for (const item of suggestions) {
        const { field, value, evidence_quote: quote } = item;
        const row = node('div', '', 'suggestion');
        const checkbox = node('input');
        checkbox.type = 'checkbox';
        checkbox.setAttribute('aria-label', '采用' + labels[field]);
        checkbox.value = field;
        checkbox.disabled = !Object.hasOwn(mapping, field);
        const stop = field === 'boarding_point' || field === 'alighting_point';
        checkbox.checked = !checkbox.disabled && (!stop || !trip);
        const action = node('button', show(field, value), 'quote-link');
        action.type = 'button';
        action.title = quote;
        action.onclick = () => {
          text.focus();
          const start = text.value.indexOf(quote);
          if (start >= 0) text.setSelectionRange(start, start + quote.length);
          status('notice-info', '原文第 ' + item.evidence_paragraph + ' 段 · ' + quote);
        };
        row.append(checkbox, node('span', labels[field]), action);
        fields.append(row);
      }
      const notes = [];
      const missing = result.missing_fields.map(k => labels[k]);
      if (missing.length) notes.push('未提取到' + missing.join('、') + '。');
      if (result.conflicts.length) notes.push('存在冲突，请在原文核对后手动录入。');
      notes.push('资格、预约和票价按车型统一核对，不自动覆盖。');
      status('notice-info', notes.join(''), !!result.conflicts.length);
      adopt.disabled = !suggestions.length || !!result.conflicts.length;
    } catch (error) {
      if (seq === revision) status('notice-info', error.message, true);
    } finally {
      extract.disabled = false;
      extract.textContent = 'AI 提取字段';
    }
  };
  function transfer(manual) {
    const trip = selectedTrip();
    const values = {};
    const included = manual ? [] : suggestions.filter(f => [...fields.querySelectorAll('input:checked')].some(input => input.value === f.field));
    if (!title.value.trim() && !manual) return status('notice-info', '请填写公告来源。', true);
    if (title.value.trim()) values.source = title.value.trim();
    for (const { field, value } of included) {
      if (field === 'arrival_time') continue;
      const key = mapping[field];
      values[key] = key === 'weekdays' ? (value === 'daily' ? [1,2,3,4,5,6,7] : [1,2,3,4,5]) : value;
    }
    const arrival = included.find(f => f.field === 'arrival_time')?.value;
    if (arrival) {
      const minutes = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
      const start = values.departure_start || trip?.departure_start;
      if (!start || minutes(arrival) <= minutes(start)) return status('notice-info', '请先核对发车和到站时间。', true);
      values.duration_min = values.duration_max = minutes(arrival) - minutes(start);
    }
    openTrip(trip, { values, announcement: text.value.trim() ? { text: text.value, fields: manual ? [] : suggestions } : null });
  }
  adopt.onclick = () => transfer(false);
  el('notice-manual').onclick = () => transfer(true);
  return reset;
}

function differences(item, published = false) {
  const table = node('div', '', 'delta');
  table.append(node('b', '调整内容'), node('b', published ? '发布前' : '当前公开版'), node('b', published ? '发布后' : '本次草稿'));
  const order = ['departure_start', 'departure_end', 'duration_min', 'duration_max', 'weekdays', 'valid_from', 'valid_to'];
  const priority = k => order.includes(k) ? order.indexOf(k) : k.startsWith('source') ? 100 : order.length;
  function cell(tag, key, value) {
    const text = show(key, value);
    if (text.length <= 85) return node(tag, text);
    const out = node(tag);
    const full = node('details');
    full.append(node('summary', text.slice(0, 16) + '…'), node('p', text));
    out.append(full);
    return out;
  }
  for (const k of [...item.fields].sort((a,b) => priority(a) - priority(b))) {
    table.append(node('span', labels[k] || k), cell('span', k, item.prior?.[k]), cell('strong', k, item.draft[k]));
  }
  return table;
}

function impactSummary({ before, after }) {
  const counts = '可选方案 ' + before.length + ' → ' + after.length + ' 条';
  const first = plans => plans.map(p => p.arrive_at).sort()[0];
  const a = first(before);
  const b = first(after);
  if (!a || !b) return counts + (b ? '　最早 ' + b.slice(11,16) + ' 到达' : '　试算条件下无可乘方案');
  const diff = (Date.parse(b) - Date.parse(a)) / 60000;
  const delta = diff ? (diff < 0 ? '提前 ' : '推迟 ') + Math.abs(diff) + ' 分钟' : '不变';
  return counts + '　最早到达时间' + delta + '（' + (diff ? a.slice(11,16) + ' → ' : '') + b.slice(11,16) + '）';
}

function comparison(outcome) {
  const table = node('div', '', 'comparison');
  table.append(node('b', '同一出发条件'), node('b', '发布前'), node('b', '发布后试算'));
  function route(plan, group) {
    const box = node('div');
    if (!plan) return node('span', '未进入可选方案', 'hint');
    const ride = plan.steps.find(s => s.type === 'ride');
    box.append(node('strong', (ride ? ride.start_at.slice(11,16) + ' 发 → ' : '') + plan.arrive_at.slice(11,16) + ' 到'));
    const cost = plan.total_fare_fen == null ? '票价待补' : plan.total_fare_fen / 100 + ' 元';
    const fastest = group.every(p => p.duration_s >= plan.duration_s);
    box.append(node('small', Math.ceil(plan.duration_s / 60) + ' 分钟 · ' + cost + (fastest ? ' · 最快' : '')));
    const details = node('details');
    details.append(node('summary', '查看行程'));
    for (const [index, step] of plan.steps.entries()) {
      const rideName = plan.rides.find(r => r.step_index === index);
      const name = ({ ride: '乘车', wait: '候车', walk: '步行' })[step.type] || '换乘';
      details.append(node('p', step.start_at.slice(11,16) + '–' + step.end_at.slice(11,16) + ' ' + name +
        (step.type === 'ride' && rideName ? ' · ' + rideName.line_name : '')));
    }
    box.append(details);
    return box;
  }
  const { before, after } = outcome;
  const ids = new Set([outcome.plan_id, ...after.map(p => p.plan_id), ...before.map(p => p.plan_id)]);
  for (const id of ids) {
    const a = before.find(p => p.plan_id === id);
    const b = after.find(p => p.plan_id === id);
    const label = node('div', (a || b)?.name || '本次调整线路');
    if (!a && b) label.append(node('small', '新增可乘方案', 'benefit'));
    if (a && !b) label.append(node('small', '不再可乘', 'trip-error'));
    if (a && b && a.arrive_at !== b.arrive_at) {
      const delta = (Date.parse(b.arrive_at) - Date.parse(a.arrive_at)) / 60000;
      label.append(node('small', (delta > 0 ? '晚到 ' : '早到 ') + Math.abs(delta) + ' 分钟'));
    }
    table.append(label, route(a, before), route(b, after));
  }
  return table;
}

export function releaseDesk({ request, openTrip, openRules, loadTrips, types, departure }) {
  const post = (action, data) => request('/api/v1/admin/release/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  let data;
  let trips;
  let selected;
  let ticket;
  let trial = 0;
  const pick = el('notice-trip');
  const pickDraft = el('pending-select');
  const verify = el('checked-source');
  const check = el('try-draft');
  const publish = el('confirm-release');
  const error = message => status('release-message', message, true);
  const reset = initImport({ post, openTrip, selectedTrip: () => trips.find(x => x.id === pick.value) });
  const clearImage = initNotices({ request, types, loadTrips, reset });
  const feedback = new URLSearchParams(location.search).get('feedback');
  let feedbackTrip = feedback && location.hash === '#import' && new URLSearchParams(location.search).get('trip');
  if (feedback) {
    el('back-feedback').hidden = false;
    el('back-feedback').href = './feedback.html?feedback=' + encodeURIComponent(feedback);
  }
  const key = item => item.kind + '/' + item.id;
  function invalidate() {
    trial++;
    ticket = null;
    check.disabled = !verify.checked;
    el('impact').hidden = true;
    status('check-info', verify.disabled ? '已保留此方向的维护草稿。公开查询暂不支持该方向，无法试算或发布。' : '');
  }
  function showItem(item) {
    selected = item;
    const ref = item?.kind === 'trip' && data.current.trips.find(t => t.type === item.type);
    verify.disabled = !!ref && (ref.origin !== item.draft.origin || ref.destination !== item.draft.destination);
    verify.checked = false;
    invalidate();
    el('nothing-pending').hidden = !!item;
    el('check-panel').hidden = !item;
    if (!item) return;
    pickDraft.value = key(item);
    el('changes').replaceChildren(differences(item));
    const proof = el('proof-text');
    const d = item.draft;
    proof.replaceChildren();
    if (d.announcement) showEvidence(proof, d.announcement);
    proof.prepend(node('p', d.source_rule || d.source, 'raw-notice'));
    if (item.kind === 'trip') {
      const info = data.current.rules[item.type];
      if (info) proof.append(node('p', [info.eligibility, info.reservation, info.fare].join(' · ')));
    }
    el('proof').open = false;
  }
  function render() {
    const [page, kind, id] = location.hash.slice(1).split('/');
    const active = ['import','pending','history'].includes(page);
    el('section-name').textContent = active ? '公告与发布' : '班次管理';
    el('board').hidden = active;
    el('releases').hidden = !active;
    for (const link of document.querySelectorAll('.side-nav a, .work-tabs a')) {
      const match = link.hash === '#' + (link.closest('.work-tabs') ? page : active ? 'import' : 'trips');
      link.classList.toggle('active', match);
      if (match) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    el('notice-panel').hidden = page !== 'import';
    el('pending-panel').hidden = page !== 'pending';
    el('history-panel').hidden = page !== 'history';
    if (data) showItem(data.pending.find(x => x.kind === kind && id === x.id) || data.pending[0]);
  }
  window.addEventListener('hashchange', () => {
    status('release-message', '');
    render();
    window.scrollTo(0, 0);
  });
  render();
  el('notice-example').onclick = () => {
    if (!data) return;
    clearImage();
    reset();
    const sample = trips.find(t => t.id === 'JD-SP-DB-1630' || t.id === 'JD-SP-DB-1640')
      ?? trips.find(t => t.type === 'fixed_shuttle' && t.departure_start === '16:30');
    pick.value = sample?.id || '';
    el('notice-title').value = '联调示例 · 嘉定至四平定班车时刻调整';
    el('notice-text').value = data.sample;
  };
  el('edit-item').onclick = () => selected.kind === 'trip' ? openTrip(selected.draft) : openRules(selected.type);
  pickDraft.onchange = () => { location.hash = 'pending/' + pickDraft.value; };
  verify.onchange = invalidate;
  el('trial-controls').addEventListener('input', invalidate);
  check.onclick = async () => {
    invalidate();
    const seq = trial;
    const { kind, id, draft } = selected;
    check.disabled = true;
    status('check-info', '正在核对当前修订并对比路线…');
    const date = el('check-date').value;
    const time = el('check-time').value;
    const identity = el('check-identity').value;
    try {
      const result = await post('preview', { kind, id, revision: draft.revision, date, time, identity, verified: verify.checked });
      if (seq !== trial) return;
      ticket = result.ticket;
      status('check-info', '');
      el('trial-label').textContent = '嘉定 → 四平 · ' + date + ' ' + time + ' · ' + meanings[identity];
      el('impact-details').replaceChildren(node('p', impactSummary(result), 'impact-summary'), comparison(result));
      el('impact').hidden = false;
      status('publish-info', '检查通过 · 仅展示试算，尚未发布');
      el('impact').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      if (seq === trial) status('check-info', err.message, true);
    } finally {
      if (seq === trial) check.disabled = false;
    }
  };
  publish.onclick = async () => {
    if (!ticket || publish.disabled) return;
    publish.disabled = true;
    status('publish-info', '正在发布…');
    try {
      const result = await post('publish', { ticket });
      ticket = null;
      history.replaceState(null, '', '#history');
      await loadTrips();
      status('release-message', result.summary + ' 已发布。刷新时刻表或重新查询即可查看新版。');
      window.scrollTo(0, 0);
    } catch (err) {
      status('publish-info', err.message + ' 可重新读取发布记录。', true);
    } finally { publish.disabled = false; }
  };
  return {
    current: () => data?.current, error,
    saved(kind, id) {
      const changed = data.pending.find(x => x.kind === kind && x.id === id);
      if (changed) {
        location.hash = 'pending/' + key(changed);
        showItem(changed);
      } else {
        location.hash = 'trips';
        status('trip-status', '内容与公开版一致，无需发布。');
      }
    },
    load(board, rows) {
      data = board;
      trips = rows;
      const { pending, history: records } = data;
      const count = pending.length;
      el('nav-count').hidden = !count;
      el('nav-count').textContent = count;
      el('pending-count').textContent = count;
      el('draft-banner').hidden = !count;
      el('draft-banner').textContent = count + ' 项变更尚未发布，乘客仍看到当前公开版。查看并试算 →';
      const next = new Date(Date.now() + 8 * 3600000);
      do next.setUTCDate(next.getUTCDate() + 1);
      while (next.getUTCDay() === 0 || next.getUTCDay() === 6);
      const day = next.toISOString().slice(0, 10);
      el('check-date').value ||= board.current.trips.some(t => t.valid_from <= day && day <= t.valid_to) ? day : data.date;
      const prev = pick.value;
      pick.replaceChildren(new Option('新增班次', ''), ...trips.slice().sort((a,b) => a.departure_start.localeCompare(b.departure_start))
        .map(t => new Option(departure(t) + ' ' + types[t.type] + ' · ' + t.boarding_stop + (t.route_note ? ' · ' + t.route_note : ''), t.id)));
      if (feedbackTrip && trips.some(t => t.id === feedbackTrip)) pick.value = feedbackTrip;
      else if (prev && trips.some(t => t.id === prev)) pick.value = prev;
      feedbackTrip = null;
      el('model-mode').textContent = data.mode === 'live' ? '使用 AI 提取，人工核对后保存' : '演示样例模式';
      pickDraft.replaceChildren(...pending.map(x => new Option(x.summary, key(x))));
      const list = el('history-list');
      list.replaceChildren();
      if (!records.length) list.append(node('p', '暂无发布记录。', 'hint'));
      for (const r of records) {
        const detail = node('details', '', 'history-row');
        const header = node('summary');
        header.append(node('strong', r.summary), node('small', r.published_at.slice(0,16).replace('T',' ') + ' · ' + r.version_id));
        detail.append(header);
        if (r.item) {
          detail.append(differences(r.item, true), node('p', r.item.draft.source || r.item.draft.source_rule, 'raw-notice'));
          if (r.item.draft.announcement) {
            const evidence = node('div');
            showEvidence(evidence, r.item.draft.announcement);
            detail.append(evidence);
          }
        }
        list.append(detail);
      }
      render();
    },
  };
}
