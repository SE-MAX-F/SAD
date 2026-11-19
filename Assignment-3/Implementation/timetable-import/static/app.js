let csrf = '', result = null, pollTimer = null;
const $ = id => document.getElementById(id);
function message(text, error = false) {
  $('message').hidden = !text; $('message').textContent = text;
  $('message').className = error ? 'error' : '';
}
async function api(path, body) {
  const response = await fetch(path, {method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : {'Content-Type': 'application/json', 'X-CSRF-Token': csrf},
    body: body === undefined ? undefined : JSON.stringify(body)});
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '请求未完成。');
  return data;
}
function cell(row, text, secondary) {
  const td = document.createElement('td'); td.textContent = text;
  if (secondary) {const sub = document.createElement('div'); sub.className = 'sub'; sub.textContent = secondary; td.append(sub);}
  row.append(td);
}
function renderCourses() {
  const tbody = $('courses'); tbody.replaceChildren();
  const filter = $('filter').value.trim().toLowerCase();
  for (const course of result?.courses || []) {
    if (![course.name, course.campus, course.room].join(' ').toLowerCase().includes(filter)) continue;
    for (const item of course.sessions.length ? course.sessions : [null]) {
      const row = document.createElement('tr'); cell(row, course.name);
      cell(row, item?.kind === 'period' ? `星期${'一二三四五六日'[item.weekday - 1]} · 第 ${item.period_start}–${item.period_end} 节` : (course.schedule_text || '上课时间待补充'));
      cell(row, item?.weeks?.join('、') || '—');
      const place = item || course;
      const campusName = place.campus_name || place.campus || '';
      const campusDetails = [campusName, place.campus_code ? `编号 ${place.campus_code}` : ''].filter(Boolean).join('，');
      const campusText = place.campus_state === 'resolved'
        ? campusName
        : campusDetails ? `校区待核对（${campusDetails}）` : '校区未提供';
      cell(row, campusText, item?.room || course.room || '教室未提供');
      cell(row, item?.next_date || '—'); tbody.append(row);
    }
  }
}
function renderInspection() {
  const box = $('extraction-summary'), check = result?.extraction_check;
  box.hidden = !check; box.replaceChildren();
  if (!check) return;
  const title = document.createElement('strong');
  title.textContent = `文件包含 ${check.exported_course_count} 门课程、${check.structured_session_count} 个结构化课次；已解析 ${check.parsed_session_count} 个课次安排。`;
  box.append(title);
  const details = [
    `课程名称缺失 ${check.missing_course_names} 项；星期缺失 ${check.missing_weekday} 项；起止节次缺失 ${check.missing_period_start + check.missing_period_end} 项；教学周缺失 ${check.missing_weeks} 项。`,
    `可读教室缺失 ${check.sessions_without_readable_room} 个课次；校区缺失 ${check.courses_without_campus} 门课程；转换问题 ${result.issues.length} 项。`
  ];
  if (check.courses_without_structured_sessions) details.push(`${check.courses_without_structured_sessions} 门课程没有结构化课次，已保留时间文本。`);
  if (!check.semester_start_available) details.push('页面未提供学期起始日：保留教学周和节次，暂不换算下一次上课日期。');
  if (result.campus_audit) {
    const audit = result.campus_audit;
    details.push(`校区字典 ${audit.dictionary_entry_count} 项；${audit.verified_session_count} 个课次校区已与学校字典对应，${audit.unverified_session_count} 个课次待核对。`);
    for (const item of audit.session_values) details.push(`校区编号 ${item.code || '未提供'} → ${item.name || '未匹配'}：${item.count} 个课次`);
  }
  for (const text of details) {const p = document.createElement('p'); p.textContent = text; box.append(p);}
}
async function load() {
  try {
    const status = await api('/api/status'); csrf = status.csrf; result = status.result;
    const job = status.browser_job;
    const active = job && !['done', 'error', 'cancelled'].includes(job.state);
    $('start-auto').disabled = Boolean(active);
    clearTimeout(pollTimer);
    if (active) pollTimer = setTimeout(load, 1200);
    $('client-label').textContent = status.client_label;
    $('connect').hidden = !status.oauth_configured || status.connected;
    $('refresh').hidden = !status.connected; $('disconnect').hidden = !status.connected && !result && !active;
    $('result').hidden = !result; $('empty').hidden = !!result;
    if (result) {
      $('term').textContent = result.calendar.name;
      $('counts').textContent = `${result.course_count} 门课程 · ${result.session_count} 个课次安排`;
      const elapsedText = result.source_mode === 'school_page_browser'
        ? `导入 ${(result.request_elapsed_ms / 1000).toFixed(1)} 秒（含登录）`
        : `${result.source_mode === 'school_page_bookmarklet' ? '本地解析' : '学校接口读取'} ${result.request_elapsed_ms} ms`;
      $('import-time').textContent = `导入于 ${new Date(result.imported_at).toLocaleString('zh-CN')} · ${elapsedText}`;
      $('issues').hidden = !result.issues.length; $('issue-list').replaceChildren();
      for (const issue of result.issues) {const li = document.createElement('li'); li.textContent = `第 ${issue.course_index + 1} 条课程：${issue.message}`; $('issue-list').append(li);}
      renderCourses();
    }
    renderInspection(); message(job?.message || status.error, job?.state === 'error' || !!status.error);
  } catch (error) {message(error.message, true);}
}
async function busy(button, task) {
  button.disabled = true;
  try {await task();} catch (error) {message(error.message, true);} finally {button.disabled = false;}
}
$('bookmarklet').onclick = event => {event.preventDefault(); message('请把绿色“提取1系统课表”按钮拖到书签栏，然后在学校课表页面点击该书签。');};
$('start-auto').onclick = async () => {
  $('start-auto').disabled = true;
  try {message('正在打开学校登录窗口…'); await api('/api/browser-import/start', {}); await load();}
  catch (error) {message(error.message, true); $('start-auto').disabled = false;}
};
$('choose-file').onclick = () => $('course-file').click();
$('course-file').onchange = () => busy($('choose-file'), async () => {
  const file = $('course-file').files[0]; if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw Error('课表文件超过 2 MB，请检查是否选择了提取工具下载的文件。');
    let payload; try {payload = JSON.parse(await file.text());} catch {throw Error('文件不是有效的 JSON，请重新下载课表文件。');}
    message('正在解析课程…'); await api('/api/file-import', payload); await load();
    message('已导入。请核对下方完整性检查，并点击“保存验证摘要”。');
  } finally {$('course-file').value = '';}
});
$('connect').onclick = () => busy($('connect'), async () => {const data = await api('/api/auth/start', {}); window.location.assign(data.url);});
$('refresh').onclick = () => busy($('refresh'), async () => {message('正在读取学校课表…'); await api('/api/import', {}); await load();});
$('disconnect').onclick = () => busy($('disconnect'), async () => {await api('/api/disconnect', {}); await load();});
$('evidence').onclick = () => busy($('evidence'), async () => {await api('/api/evidence', {}); message('已保存验证摘要，只包含来源类型、字段完整性、课程数量和处理耗时。');});
$('download').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a'); link.href = url; link.download = 'my-timetable.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('filter').addEventListener('input', renderCourses);
load();
