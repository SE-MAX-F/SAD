/* Review helpers only: no API, database, AI call or external map request. */
(() => {
  'use strict';
  const selector = document.getElementById('demo-state');
  const params = new URLSearchParams(location.search);
  const keys = ['origin', 'destination', 'date', 'time', 'qualification', 'luggage', 'walking'];
  const confirmation = document.getElementById('confirm-conditions');
  let state = selector ? selector.value : 'normal';
  let maintenanceChecked = false;

  // URL parameters carry demonstration context between local HTML files only.
  document.querySelectorAll('[data-condition]').forEach(field => {
    const value = params.get(field.dataset.condition);
    if (value !== null) field.value = value;
  });
  document.querySelectorAll('[data-summary]').forEach(node => {
    node.textContent = params.get(node.dataset.summary) || '[查询条件占位]';
  });
  const raw = document.getElementById('raw-input');
  if (raw && params.has('raw')) raw.value = params.get('raw');
  document.querySelectorAll('[data-raw-returned]').forEach(node => {
    node.textContent = params.get('raw') || '[原始自然语言占位；仅示意可保留信息]';
  });
  const scheme = params.get('scheme') === 'B' ? 'B' : 'A';
  document.querySelectorAll('[data-scheme-name]').forEach(node => {
    node.textContent = '方案 ' + scheme + '【占位】';
  });
  const modes = {
    new: '新资料【占位】', review: '待核实事项【占位】',
    feedback: '用户反馈触发复核【占位】', existing: '已有方案【占位】',
    changed: '变化／到期资料【占位；不代表自动检测】'
  };
  document.querySelectorAll('[data-task-context]').forEach(node => {
    node.textContent = modes[params.get('mode')] || modes.new;
  });

  function contextLink(filename, extra = {}) {
    const next = new URLSearchParams(location.search);
    next.delete('state');
    for (const [key, value] of Object.entries(extra)) next.set(key, value);
    const query = next.toString();
    return filename + (query ? '?' + query : '');
  }
  document.querySelectorAll('a[data-nav]').forEach(link => {
    const extra = {};
    if (link.dataset.targetState) extra.state = link.dataset.targetState;
    if (link.dataset.scheme) extra.scheme = link.dataset.scheme;
    if (link.dataset.mode) extra.mode = link.dataset.mode;
    link.href = contextLink(link.getAttribute('href'), extra);
  });

  function updateConfirmation() {
    const button = document.getElementById('ai-query');
    if (button) button.disabled = !(state === 'ready' && confirmation.checked);
  }
  function setState(next) {
    if (!selector || !Array.from(selector.options).some(option => option.value === next)) return;
    state = next;
    selector.value = next;
    document.body.dataset.state = next;
    document.querySelectorAll('[data-states]').forEach(node => {
      node.hidden = !node.dataset.states.split(' ').includes(next);
    });
    if (confirmation && next !== 'ready') confirmation.checked = false;
    updateConfirmation();
    const status = document.getElementById('review-status');
    if (status) status.textContent = '审核状态：' + selector.selectedOptions[0].textContent;
    const current = new URL(location.href);
    current.searchParams.set('state', next);
    try { history.replaceState(null, '', current); } catch (_) { /* file:// may restrict history. */ }
  }
  if (selector) {
    selector.addEventListener('change', () => { maintenanceChecked = false; setState(selector.value); });
    const requested = params.get('state');
    const known = Array.from(selector.options).some(option => option.value === requested);
    setState(known ? requested : state);
  }
  if (confirmation) confirmation.addEventListener('change', updateConfirmation);

  function conditions() {
    const values = {};
    document.querySelectorAll('[data-condition]').forEach(field => {
      if (keys.includes(field.dataset.condition)) values[field.dataset.condition] = field.value;
    });
    return values;
  }
  // Both ordinary and AI-confirmed paths share this navigation stub.
  function commonQuery(source) {
    location.href = contextLink('p03-comparison.html', { ...conditions(), source, state: 'results' });
  }
  document.getElementById('query-form')?.addEventListener('submit', event => {
    event.preventDefault();
    commonQuery('form');
  });
  document.getElementById('ai-form')?.addEventListener('submit', event => {
    event.preventDefault();
    if (state === 'ready' && confirmation.checked) commonQuery('ai');
  });
  document.querySelectorAll('#ai-form [data-condition]').forEach(field => {
    field.addEventListener('input', () => { confirmation.checked = false; updateConfirmation(); });
  });
  document.getElementById('feedback-form')?.addEventListener('submit', event => {
    event.preventDefault();
    if (state === 'normal' || state === 'failed') setState('submitted');
  });
  document.getElementById('maintenance-form')?.addEventListener('input', () => {
    maintenanceChecked = false;
    const note = document.getElementById('edit-note');
    note.textContent = '已修改演示字段，请重新检查；没有保存到后端。';
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    switch (button.dataset.action) {
      case 'parse': setState('parsing'); break;
      case 'finish-parse': setState('ready'); break;
      case 'clarify': setState('clarify'); break;
      case 'answer': {
        const answer = document.getElementById('clarification-answer');
        const time = document.querySelector('[data-condition="time"]');
        if (answer.value.trim()) time.value = answer.value;
        setState('ready');
        break;
      }
      case 'edit-conditions':
        document.querySelectorAll('#ai-form [data-condition]').forEach(field => { field.readOnly = false; });
        confirmation.checked = false;
        updateConfirmation();
        document.querySelector('#ai-form [data-condition]').focus();
        break;
      case 'fallback': {
        const retained = confirmation?.checked ? conditions() : {};
        // Unconfirmed AI candidates must not silently become confirmed form values.
        for (const key of keys) if (!(key in retained)) retained[key] = '';
        location.href = contextLink('p01-query.html', {
          ...retained, raw: raw.value, state: 'fallback'
        });
        break;
      }
      case 'retry-query': setState('running'); break;
      case 'show-results': setState('results'); break;
      case 'explain': document.getElementById('explanation').hidden = false; break;
      case 'map': setState('handoff'); break;
      case 'end-map': setState('normal'); break;
      case 'check-feedback': setState('checking'); break;
      case 'finish-feedback-check':
        if (state === 'checking') setState(document.getElementById('feedback-check-result').value);
        break;
      case 'save-edit':
        document.getElementById('edit-note').textContent = '仅模拟保留当前页面编辑，没有写入正式交通数据；保存能力待 C。';
        break;
      case 'needs-review': setState('review'); break;
      case 'continue-review': setState('waiting'); break;
      case 'check-edit': {
        const checks = Array.from(document.querySelectorAll('[data-verification]'));
        maintenanceChecked = checks.every(field => field.value === 'confirmed');
        setState(maintenanceChecked ? 'editing' : 'check-failed');
        document.getElementById('edit-note').textContent = maintenanceChecked
          ? '人工勾选检查通过【模拟】；正式核实及发布标准仍待 O。'
          : '检查未通过【模拟】：请先人工核实完整性、有效性、冲突与关键字段。';
        break;
      }
      case 'publish':
        // An unknown result must be checked, never turned into a blind repeat publish.
        if (!['new', 'editing', 'check-failed'].includes(state)) break;
        if (!maintenanceChecked) {
          setState('check-failed');
          document.getElementById('edit-note').textContent = '请先完成人工核实并点击检查；AI 不补未知事实。';
        } else setState('publish-checking');
        break;
      case 'check-publish': setState('publish-checking'); break;
      case 'finish-publish-check':
        if (state === 'publish-checking') setState(document.getElementById('publish-check-result').value);
        break;
      case 'return-edit': maintenanceChecked = false; setState('editing'); break;
      case 'candidate-maintenance':
        document.getElementById('candidate-note').hidden = false;
        break;
    }
  });
})();
