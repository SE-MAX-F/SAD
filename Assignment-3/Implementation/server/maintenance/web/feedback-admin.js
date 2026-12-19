import { readFile } from './notices.js';
const api = '/api/v1/admin/feedback';
const feedbackId = new URL(location.href).searchParams.get('feedback');
const get = (id) => document.getElementById(id);
const reviewForm = get('review-form');
const reviewEvidence = get('review-evidence');
const reviewConclusion = get('review-conclusion');
const reviewAction = get('review-action');
const saveButton = get('save-review');
const labels = {
  pending: '待处理', reviewing: '核验中', needs_evidence: '待补充依据', needs_update: '待资料更新', resolved: '已处理',
};
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short',
});
let activeFeedback;
let versionStatus;
let busy = false;

function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}

function badgeClass(state) {
  return `badge ${state === 'resolved' ? 'green' : state === 'pending' ? 'blue' : ''}`;
}

async function request(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(12_000) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? '无法读取反馈，请重试。');
  return data;
}

function showReviewMessage(message = '', isError = false) {
  const status = get('review-message');
  status.textContent = message;
  status.dataset.error = String(isError);
}

function scopeLabel(snapshot) {
  if (snapshot.scope === 'itinerary') return '整个方案';
  if (snapshot.scope === 'segment') return '单段乘车';
  return '乘车记录';
}

async function loadQueue() {
  get('reload-queue').disabled = true;
  const message = get('queue-message');
  message.hidden = false;
  message.textContent = '正在读取反馈…';
  try {
    const { feedback } = await request(api);
    const pending = feedback.filter((item) => item.review_state === 'pending').length;
    const resolved = feedback.filter((item) => item.review_state === 'resolved').length;
    get('pending-count').textContent = pending;
    get('resolved-count').textContent = resolved;
    get('reviewing-count').textContent = feedback.length - pending - resolved;
    const rows = feedback.map((item) => {
      const row = document.createElement('tr');
      const issue = document.createElement('td');
      issue.append(element('strong', `${item.issue_label} · ${scopeLabel(item.snapshot)} · ${item.snapshot.line_name ?? item.plan_id}`),
        element('small', `${item.snapshot.service_date ?? ''} ${item.snapshot.departure_time ?? ''} · ${timeFormat.format(new Date(item.submitted_at))} 收到`));
      const state = document.createElement('td');
      if (item.photo_count) issue.append(element('small', '附 ' + item.photo_count + ' 张图片', 'photo-count'));
      state.append(element('span', labels[item.review_state], badgeClass(item.review_state)));
      const action = document.createElement('td');
      const link = element('a', item.review_state === 'resolved' ? '查看核验 →' : '核对反馈 →', 'text-link');
      link.href = `./feedback.html?feedback=${encodeURIComponent(item.feedback_id)}`;
      action.append(link);
      const version = document.createElement('td');
      const versionLabel = element('small', '原查看版本', 'queue-version-label');
      versionLabel.setAttribute('aria-hidden', 'true');
      version.append(versionLabel, item.viewed_version_id);
      row.append(issue, version, state, action);
      return row;
    });
    get('feedback-rows').replaceChildren(...rows);
    get('feedback-table').hidden = rows.length === 0;
    message.hidden = rows.length > 0;
    message.textContent = '收到的反馈会显示在这里。';
  } catch (error) {
    message.textContent = error.message;
  } finally {
    get('reload-queue').disabled = false;
  }
}

function viewPhoto(url, params, index, count) {
  const viewer = get('photo-viewer');
  const large = viewer.querySelector('img');
  const extract = get('read-evidence');
  const status = get('evidence-status');
  const text = get('evidence-text');
  const add = get('append-evidence');
  large.src = url;
  large.classList.remove('zoomed');
  large.onclick = () => large.classList.toggle('zoomed');
  get('photo-title').textContent = '反馈图片 ' + (index + 1) + ' / ' + count + '　点击图片缩放';
  get('use-photo').href = './?' + params + '&photo=' + index + '#import';
  get('photo-evidence').hidden = text.hidden = add.hidden = true;
  text.value = '';
  extract.hidden = reviewForm.hidden;
  const controller = new AbortController();
  const { signal } = controller;
  viewer.onclose = () => controller.abort();
  extract.onclick = async () => {
    extract.hidden = true;
    get('photo-evidence').hidden = false;
    status.textContent = '正在本机识别图片…';
    try {
      const picture = await fetch(url, { signal });
      if (!picture.ok) throw new Error('无法读取图片。');
      const image_base64 = await readFile(await picture.blob());
      const response = await fetch('/api/v1/admin/notices/recognize', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image_base64, text_only: true }),
      });
      const data = await response.json();
      if (signal.aborted) return;
      if (!response.ok) throw new Error(data.message);
      text.value = data.text;
      text.hidden = add.hidden = false;
      status.textContent = '请核对原图，只保留相关文字并删除个人信息。加入后仍需保存核验记录。';
    } catch (err) {
      if (!signal.aborted) {
        status.textContent = err.message || '识别失败，请重试。';
        extract.hidden = false;
      }
    }
  };
  add.onclick = () => {
    const excerpt = text.value.trim();
    const value = [reviewEvidence.value.trim(), excerpt].filter(Boolean).join('\n');
    if (!excerpt || value.length > reviewEvidence.maxLength) {
      status.textContent = '请保留需要引用的原句，核验依据合计限 1000 字。';
      return;
    }
    reviewEvidence.value = value;
    updateReviewSave();
    viewer.close();
    reviewEvidence.focus();
  };
  viewer.showModal();
}

function showDetail(feedback, version) {
  activeFeedback = feedback;
  versionStatus = version;
  const { snapshot, review_state: state } = feedback;
  const params = new URLSearchParams({ feedback: feedback.feedback_id });
  const oneTrip = snapshot.trip_id && ['P-JD-SP-SHUTTLE', 'P-JD-SP-TEACHER', 'P-JD-SP-BEIAN'].includes(snapshot.plan_id);
  if (oneTrip) params.set('trip', snapshot.trip_id);
  get('open-trip-maintenance').href = './?' + params + '#trips';
  const current = version?.current_published_version_id;
  const updated = version?.change_reasons.includes('updated') ?? false;
  get('review-content').hidden = false;
  get('review-route').textContent = scopeLabel(snapshot) + ' · ' + (snapshot.line_name ?? `${snapshot.from_name} → ${snapshot.to_name}`);
  get('original-version').textContent = feedback.viewed_version_id;
  const multiple = snapshot.segments?.length > 1;
  get('original-departure').textContent = snapshot.departure_time ?
    `${multiple ? '首段 ' : ''}${snapshot.departure_time} 发车` : '班次时间未记录';
  const route = [snapshot.from_name, snapshot.to_name].filter(Boolean).join(' → ');
  get('original-trip').textContent = [snapshot.service_date, route].filter(Boolean).join(' · ');
  if (multiple) {
    get('original-trip').replaceChildren(...snapshot.segments.map(ride => element('div',
      [ride.service_date, ride.departure_time, ride.line_name, `${ride.from_name} → ${ride.to_name}`].filter(Boolean).join(' · '))));
  }
  get('current-version').textContent = current ?? '';
  get('current-version-state').textContent = current
    ? updated ? '已发布新版' : '与原查看版本一致'
    : version ? '暂无公开版本' : '暂未取得';
  get('version-difference').textContent = updated ? '这条反馈仍关联用户当时看到的版本。' : '';
  const sources = snapshot.sources.map(({ title, publisher }) => element('li', [title, publisher].filter(Boolean).join(' · ')));
  get('review-sources').replaceChildren(...(sources.length ? sources : [element('li', '原快照未记录来源标题。')]));
  get('report-type').textContent = feedback.issue_label;
  get('report-description').textContent = feedback.description;
  const photos = get('report-photos');
  photos.hidden = !feedback.photo_count;
  photos.replaceChildren();
  for (let i = 0; i < feedback.photo_count; i++) {
    const thumb = element('button', '', 'photo-thumb');
    thumb.type = 'button';
    const image = element('img');
    image.alt = '查看反馈图片 ' + (i + 1);
    image.src = api + '/' + encodeURIComponent(feedback.feedback_id) + '/photos/' + i;
    image.onerror = () => { thumb.textContent = '图片读取失败'; thumb.disabled = true; };
    thumb.append(image);
    thumb.onclick = () => viewPhoto(image.src, params, i, feedback.photo_count);
    photos.append(thumb);
  }
  if (feedback.photo_count) {
    const hint = state === 'reviewing' ? '点开图片可提取核验依据，或将图片带入公告页。'
      : state === 'resolved' ? '点开图片查看原图。' : '点开图片可核对公告。开始核验后可提取图片文字。';
    photos.append(element('small', hint, 'feedback-muted'));
  }
  get('report-id').textContent = feedback.feedback_id;
  get('report-date').textContent = `提交于 ${timeFormat.format(new Date(feedback.submitted_at))}`;
  get('review-state').className = badgeClass(state);
  get('review-state').textContent = labels[state];
  get('review-history').hidden = !feedback.review_evidence && !feedback.review_conclusion;
  get('saved-evidence').textContent = feedback.review_evidence ?? '—';
  get('saved-conclusion').textContent = feedback.review_conclusion ?? '—';
  get('saved-reviewer').textContent = feedback.reviewed_at
    ? `${feedback.reviewer} · ${timeFormat.format(new Date(feedback.reviewed_at))}` : '—';
  get('linked-version-label').hidden = !feedback.resolution_version_id;
  get('linked-version').hidden = !feedback.resolution_version_id;
  get('linked-version').textContent = feedback.resolution_version_id ?? '';
  get('start-review').hidden = !['pending', 'needs_evidence', 'needs_update'].includes(state);
  get('start-review').textContent = state === 'pending' ? '开始核验' : '继续核验';
  const canLink = updated && ['reviewing', 'needs_update'].includes(state);
  const maintainNext = state === 'needs_update' && !canLink;
  const jump = get('open-trip-maintenance');
  jump.hidden = !maintainNext && !(oneTrip && ['pending', 'reviewing'].includes(state));
  jump.textContent = maintainNext ? '前往班次维护' : '查看对应班次';
  get('open-trip-maintenance').classList.toggle('outline', !maintainNext);
  get('start-review').classList.toggle('outline', maintainNext);
  const instructions = {
    pending: '查看反馈和班次版本后，点击「开始核验」。',
    reviewing: '填写核验依据和结论，选择处理结果，再点击「保存核验记录」。',
    needs_evidence: '补齐依据后，点击「继续核验」。',
    needs_update: canLink ? '核对新版资料，确认问题已解决后，填写依据和结论并保存。' : maintainNext ? '点击「前往班次维护」登记班次调整。公开资料更新后，回到这里重新读取。' : '更新资料后重新读取；也可继续核验，补充处理记录。',
  };
  get('review-next').textContent = instructions[state] ?? '';
  for (const option of reviewAction.options) {
    if (option.value === 'resolved_by_version') option.hidden = !canLink;
    else if (option.value) option.hidden = state !== 'reviewing';
    option.disabled = option.hidden;
  }
  reviewForm.hidden = state !== 'reviewing' && !canLink;
  reviewEvidence.value = feedback.review_evidence ?? '';
  reviewConclusion.value = feedback.review_conclusion ?? '';
  reviewAction.value = '';
  updateReviewSave();
}

function updateReviewSave() {
  saveButton.disabled = busy || reviewForm.hidden || !reviewEvidence.value.trim()
    || !reviewConclusion.value.trim() || !reviewAction.value;
}

function lockReview(locked) {
  busy = locked;
  for (const control of [get('start-review'), get('reload-review'), ...reviewForm.elements]) {
    control.disabled = locked;
  }
  updateReviewSave();
}

async function loadReview() {
  if (busy) return;
  lockReview(true);
  showReviewMessage('正在读取反馈…');
  try {
    const { feedback, version_status: version } = await request(`${api}/${encodeURIComponent(feedbackId)}`);
    showDetail(feedback, version);
    showReviewMessage();
  } catch (error) {
    showReviewMessage(error.message, true);
  } finally {
    lockReview(false);
  }
}

async function saveReview(action) {
  if (busy || !activeFeedback) return;
  const body = { action, review_revision: activeFeedback.review_revision };
  if (action !== 'start') {
    body.evidence = reviewEvidence.value.trim();
    body.conclusion = reviewConclusion.value.trim();
    if (action === 'resolved_by_version') body.resolution_version_id = versionStatus?.current_published_version_id;
  }
  lockReview(true);
  try {
    const { feedback } = await request(`${api}/${encodeURIComponent(feedbackId)}/reviews`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    showDetail(feedback, versionStatus);
    showReviewMessage(action === 'start' ? '已开始核验。' : '核验记录已保存。');
  } catch (error) {
    showReviewMessage(error.message, true);
  } finally {
    lockReview(false);
  }
}

if (feedbackId) {
  get('feedback-review').hidden = false;
  get('breadcrumb-section').textContent = '反馈核对';
  get('reload-review').addEventListener('click', loadReview);
  get('start-review').addEventListener('click', () => saveReview('start'));
  reviewForm.addEventListener('input', updateReviewSave);
  reviewForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!saveButton.disabled) saveReview(reviewAction.value);
  });
  await loadReview();
} else {
  get('feedback-dashboard').hidden = false;
  get('reload-queue').addEventListener('click', loadQueue);
  await loadQueue();
}
