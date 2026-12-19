const get = id => document.getElementById(id);
const make = (tag, text, css = '') => {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = css;
  return item;
};
export const readFile = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('无法读取图片，请重新选择。'));
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.readAsDataURL(file);
});

export function initNotices({ request, types, loadTrips, reset }) {
  const picker = get('notice-file');
  const image = get('notice-image');
  const text = get('notice-text');
  const source = get('notice-title');
  const status = get('photo-status');
  const mark = get('source-mark');
  const type = get('notice-type');
  const direction = get('notice-direction');
  const period = get('notice-period');
  const all = get('sheet-all');
  const verify = get('sheet-verified');
  const save = get('save-sheet');
  const chosen = new Set();
  const post = (action, body) => request('/api/v1/admin/notices/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  let file, result, visible, savedText;
  let revision = 0;
  let saving = false;
  for (const [value, label] of Object.entries(types)) if (value) type.add(new Option(label, value));

  function sheetMode(active) {
    get('notice-panel').classList.toggle('with-sheet', active);
    get('single-notice').hidden = get('single-fields').hidden = active;
    get('table-check').hidden = !active;
  }

  function clear() {
    if (saving) return;
    revision++;
    file = result = null;
    if (image.hasAttribute('src')) URL.revokeObjectURL(image.src);
    image.removeAttribute('src');
    get('notice-viewer').querySelector('img').removeAttribute('src');
    if (savedText && text.value === savedText) text.value = '';
    savedText = '';
    chosen.clear();
    verify.checked = false;
    mark.hidden = get('notice-photo').hidden = get('use-raw').hidden = true;
    get('notice-upload').hidden = false;
    get('raw-result').hidden = true;
    get('raw-result').open = false;
    get('raw-result').querySelector('p').textContent = '';
    get('sheet-rows').replaceChildren();
    get('row-detail').replaceChildren();
    sheetMode(false);
    reset();
  }

  function useText() {
    if (text.value.trim() && text.value !== savedText && !window.confirm('用识别结果替换当前公告内容？')) return;
    text.value = savedText = result.text;
    get('use-raw').hidden = true;
    reset();
  }

  async function recognize(next) {
    if (saving || !next) return;
    if (!['image/jpeg', 'image/png'].includes(next.type) || next.size > 5 * 1024 * 1024 || !next.size) {
      get('release-message').hidden = false;
      get('release-message').textContent = '请选择 5 MB 以内的 PNG 或 JPEG 图片。';
      return;
    }
    if (chosen.size && !window.confirm('重新识别会清空当前勾选，是否继续？')) return;
    if ((file && next !== file) || source.value.startsWith('联调示例 · ')) source.value = '';
    clear();
    const seq = revision;
    file = next;
    get('release-message').hidden = true;
    image.src = URL.createObjectURL(file);
    get('notice-photo').hidden = false;
    get('notice-upload').hidden = true;
    get('retry-ocr').disabled = true;
    status.classList.remove('trip-error');
    status.textContent = '正在本机识别文字和表格…';
    try {
      const image_base64 = await readFile(next);
      if (revision !== seq) return;
      const data = await post('recognize', { image_base64 });
      if (revision !== seq) return;
      result = data;
      const raw = get('raw-result');
      raw.hidden = false;
      raw.querySelector('p').textContent = data.text;
      if (!data.table) {
        status.textContent = '已识别文字。请检查方向与时间，单条公告可继续提取字段。';
        if (!text.value.trim()) useText();
        else get('use-raw').hidden = false;
        return;
      }
      const { rows, skipped } = data.table;
      status.textContent = '识别到 ' + rows.length + ' 个时刻，点击时刻可定位原图。'
        + (skipped.length ? '另有 ' + skipped.length + ' 处无法辨认，请核对原图中的“' + skipped.slice(0,3).join('、') + '”。' : '');
      type.value = period.value = '';
      direction.value = 'out';
      sheetMode(true);
      render();
    } catch (error) {
      if (revision === seq) {
        status.classList.add('trip-error');
        status.textContent = error.message || '识别失败，请重试。';
      }
    } finally {
      if (revision === seq) get('retry-ocr').disabled = false;
    }
  }

  get('notice-upload').onclick = get('replace-photo').onclick = () => picker.click();
  get('retry-ocr').onclick = () => recognize(file);
  picker.onchange = () => { recognize(picker.files[0]); picker.value = ''; };
  document.addEventListener('paste', event => {
    if (get('notice-panel').hidden || get('releases').hidden || document.querySelector('dialog[open]')) return;
    const picture = Array.from(event.clipboardData?.files || []).find(f => f.type.startsWith('image/'));
    if (picture) { event.preventDefault(); recognize(picture); }
  });
  get('photo-box').onclick = () => {
    const viewer = get('notice-viewer');
    viewer.querySelector('img').src = image.src;
    viewer.showModal();
  };
  get('clear-photo').onclick = clear;
  get('use-raw').onclick = useText;

  function locate(index) {
    const row = result.table.rows[index];
    const option = result.choices[index];
    const [x1,y1,x2,y2] = row.box;
    mark.hidden = false;
    Object.assign(mark.style, { left: x1*100+'%', top: y1*100+'%', width: (x2-x1)*100+'%', height: (y2-y1)*100+'%' });
    for (const entry of get('sheet-rows').children) entry.classList.toggle('on', entry.dataset.key === String(index));
    const group = result.table.groups.find(g => g.type === row.type);
    const info = get('row-detail');
    const timeRange = row.end ? row.start + '–' + row.end + ' 坐满发车' : '';
    const facts = [timeRange, row.route, ...(row.duration ? [row.duration.join('–') + ' 分钟'] : [])];
    const points = row.reverse ? [...group.points].reverse() : group.points;
    const note = make('details', '');
    note.append(make('summary', '查看站点与原图备注'), make('p', group.text),
      make('p', row.type === 'beian_bus' ? '' : result.table.shared));
    info.replaceChildren(make('strong', row.quote), make('p', points.join(' → ')), make('p', facts.filter(Boolean).join(' · ')));
    if (group.rules.length) info.append(make('p', group.rules.join(' · ')));
    info.append(note);
    if (option.data) {
      const d = option.data;
      const reference = [d.boarding_stop, d.alighting_stop].join(' → ');
      const message = '草稿沿用 ' + reference + '，' + d.valid_from + ' 至 ' + d.valid_to
        + '，周' + d.weekdays.map(n => '一二三四五六日'[n-1]).join('、') + '，含 ' + d.exceptions.length + ' 个特殊日期。';
      note.append(make('p', message));
    }
    if (option.blocked) info.append(make('p', option.blocked + '。请在班次管理中核对或手动录入。', 'trip-error'));
  }

  function refresh() {
    const eligible = new Set();
    for (const i of visible) if (!result.choices[i].blocked) eligible.add(result.choices[i].id || i);
    all.disabled = !eligible.size || saving;
    const selected = new Set([...chosen].map(i => result.choices[i].id || i));
    all.checked = !!eligible.size && [...eligible].every(key => selected.has(key));
    all.indeterminate = !all.checked && [...eligible].some(key => selected.has(key));
    for (const box of get('sheet-rows').querySelectorAll('input')) {
      const i = Number(box.value);
      box.checked = !result.choices[i].blocked && selected.has(result.choices[i].id || i);
      box.disabled = saving || !!result.choices[i].blocked;
    }
    const back = [...chosen].filter(i => result.table.rows[i].reverse).length;
    const hidden = [...selected].filter(key => !eligible.has(key)).length;
    get('chosen-count').textContent = '已选 ' + chosen.size + ' 条' + (back ? '，含返程 ' + back + ' 条' : '')
      + (hidden ? '（筛选外 ' + hidden + ' 条）' : '');
    get('reset-selection').hidden = !chosen.size;
    get('reset-selection').disabled = saving;
    save.disabled = saving || !verify.checked || !chosen.size || !source.value.trim();
    get('sheet-error').hidden = true;
  }

  function choose(index, checked) {
    const option = result.choices[index];
    if (option.blocked) return;
    if (option.id) for (const i of chosen) if (result.choices[i].id === option.id) chosen.delete(i);
    if (checked) chosen.add(index);
  }

  function render() {
    if (!result?.table) return;
    const container = get('sheet-rows');
    container.replaceChildren();
    visible = [];
    result.table.rows.forEach((row, i) => {
      if ((type.value && type.value !== row.type) || (direction.value === 'back') !== row.reverse) return;
      if (period.value && (!row.weekdays.length || (period.value === 'work') !== (row.weekdays[0] === 1))) return;
      visible.push(i);
      const entry = make('div', '', 'sheet-entry');
      entry.dataset.key = i;
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = i;
      box.setAttribute('aria-label', row.quote);
      box.onchange = () => {
        choose(i, box.checked);
        verify.checked = false;
        locate(i);
        refresh();
      };
      const button = make('button', row.end ? row.start + '–' + row.end : row.time, 'time-link ' + row.color);
      button.onclick = () => locate(i);
      const line = make('span', types[row.type]);
      const choice = result.choices[i];
      const daily = choice.data?.weekdays.length === 7 && row.weekdays.length > 0;
      line.append(make('small', row.period + (row.route ? ' · ' + row.route : '') + (daily ? ' · 关联每日班次' : '')));
      const tag = make('span', choice.blocked ? '需核对' : choice.id ? '更新' : '新增',
        choice.blocked ? 'trip-error' : choice.id ? 'hint' : 'new-entry');
      entry.append(box,button,line,tag);
      entry.onclick = e => { if (e.target !== box && e.target !== button) locate(i); };
      container.append(entry);
    });
    get('sheet-help').textContent = direction.value === 'back'
      ? '返程仅保存维护草稿，当前公开线路不支持返程发布。'
      : '更新会带入图中车程，保留已有站点和日历。同一班次跨列只保存一次，票价和预约规则需单独核对。';
    get('row-count').textContent = '显示 ' + visible.length + ' / ' + result.table.rows.length;
    if (visible.length) locate(visible[0]);
    else {
      mark.hidden = true;
      get('row-detail').textContent = '本组没有对应时刻，请切换筛选条件。';
    }
    container.scrollTop = 0;
    refresh();
  }
  type.onchange = direction.onchange = period.onchange = render;
  get('reset-selection').onclick = () => {
    chosen.clear();
    verify.checked = false;
    refresh();
  };
  all.onchange = () => {
    for (const i of visible) choose(i, all.checked);
    verify.checked = false;
    refresh();
  };
  source.addEventListener('input', () => {
    if (result?.table) { verify.checked = false; refresh(); }
  });
  verify.onchange = refresh;
  save.onclick = async () => {
    if (save.disabled) return;
    saving = true;
    save.textContent = '保存中…';
    const controls = [source, type, direction, period, verify, get('notice-example'), get('retry-ocr'), get('clear-photo'), get('replace-photo')];
    controls.forEach(c => c.disabled = true);
    refresh();
    try {
      const { ids } = await post('drafts', { token: result.token, selection: [...chosen], verified: true, source: source.value });
      saving = false;
      clear();
      source.value = '';
      history.replaceState(null, '', '#pending/trip/' + ids[0]);
      await loadTrips();
      const message = get('release-message');
      message.classList.remove('trip-error');
      message.textContent = '已保存 ' + ids.length + ' 条草稿。请逐条核对、试算后再发布。';
      message.hidden = false;
      window.scrollTo(0, 0);
    } catch (error) {
      saving = false;
      refresh();
      get('sheet-error').textContent = error.message;
      get('sheet-error').hidden = false;
    } finally {
      controls.forEach(c => c.disabled = false);
      save.textContent = '保存所选草稿';
    }
  };
  const params = new URLSearchParams(location.search);
  const feedback = params.get('feedback');
  const photo = params.get('photo');
  if (location.hash === '#import' && /^F-[\da-f-]+$/i.test(feedback) && /^[012]$/.test(photo)) {
    const seq = revision;
    const link = '/api/v1/admin/feedback/' + encodeURIComponent(feedback) + '/photos/' + photo;
    fetch(link).then(response => {
      if (!response.ok) throw new Error();
      return response.blob();
    }).then(blob => {
      if (seq === revision) recognize(blob);
    }).catch(() => {
      if (seq !== revision) return;
      get('release-message').hidden = false;
      get('release-message').textContent = '未能读取反馈图片，请返回原反馈重新选择。';
    });
  }
  return clear;
}
