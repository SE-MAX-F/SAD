const get = (id) => document.getElementById(id);
const form = get('feedback-form');
let guide;
let submission;
let previousFailure;
let issueType = 'schedule';
let busy = false;

async function request(path, { token, body } = {}) {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST', headers,
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(12_000),
  });
  return { ok: response.ok, data: await response.json() };
}

function setBusy(value) {
  busy = value;
  for (const control of [...form.elements, get('check-submission'), get('retry-feedback'), get('load-guide')]) {
    control.disabled = value;
  }
}

function showMessage(message = '') {
  get('feedback-message').textContent = message;
}

function showReceipt(state, message, id) {
  get('feedback-entry').hidden = true;
  get('feedback-result').hidden = false;
  const orbit = get('feedback-orbit');
  orbit.dataset.state = state;
  orbit.firstElementChild.textContent = state === 'saved' ? '✓' : '!';
  get('feedback-result-title').textContent = {
    saved: '已收到反馈', failed: '反馈未保存', unknown: '暂时无法确认是否提交成功',
  }[state];
  get('feedback-result-copy').textContent = message;
  get('feedback-receipt').hidden = !id;
  get('feedback-receipt').textContent = id ? `反馈编号 ${id}` : '';
  get('check-submission').hidden = state !== 'unknown';
  get('retry-feedback').hidden = state !== 'failed';
  showMessage();
}

function showSubmissionOutcome(result, checked) {
  if (result.submission_key === submission.submission_key && result.state === 'saved' && result.feedback_id) {
    showReceipt('saved', checked ? '已查到原提交。' : '维护后台已收到这条反馈。', result.feedback_id);
  } else if (result.submission_key === submission.submission_key && result.state === 'failed') {
    previousFailure = submission;
    showReceipt('failed', result.message ?? '请核对反馈内容后重试。');
  } else {
    showReceipt('unknown', '请核查这次提交，查询结果确认前暂不重复提交。');
  }
}

async function loadGuide() {
  if (busy) return;
  setBusy(true);
  get('load-guide').hidden = true;
  showMessage();
  try {
    const { data: sample } = await request('./feedback-demo-scenario');
    const { ok, data: result } = await request('/api/v1/queries', {
      body: { query_id: crypto.randomUUID(), request_revision: 1, conditions: sample.conditions },
    });
    const itinerary = result.candidate_outcomes?.find(({ plan_id }) => plan_id === sample.plan_id)?.itinerary;
    if (!ok || !itinerary || !result.result_access) throw new Error('本次查询未找到可用的演示攻略。');
    const stepIndex = itinerary.steps.findIndex((step) => step.type === 'ride');
    const query = new URLSearchParams({ itinerary_id: itinerary.itinerary_id, step_index: stepIndex });
    const token = result.result_access.token;
    const { ok: ready, data } = await request(`/api/v1/results/${encodeURIComponent(result.result_id)}/guides?${query}`, { token });
    if (!ready || !['ready', 'data_insufficient'].includes(data.state)) throw new Error('暂时无法读取这段攻略。');
    guide = { token, result_id: result.result_id, itinerary_id: itinerary.itinerary_id, step_index: stepIndex,
      plan_id: data.plan_id, viewed_version_id: data.version_id };
    const trip = itinerary.steps[stepIndex];
    const departure = `${trip.service_date} ${trip.start_at.slice(11, 16)} 发车`;
    const boarding = data.boarding_point.name ? ` · ${data.boarding_point.name}` : '';
    for (const field of document.querySelectorAll('[data-viewed-version]')) field.textContent = guide.viewed_version_id;
    for (const field of document.querySelectorAll('[data-trip-description]')) field.textContent = departure + boarding;
    form.hidden = false;
  } catch (error) {
    showMessage(error.message);
    get('load-guide').hidden = false;
  } finally {
    setBusy(false);
  }
}

for (const chip of document.querySelectorAll('[data-issue]')) {
  chip.addEventListener('click', () => {
    issueType = chip.dataset.issue;
    for (const other of document.querySelectorAll('[data-issue]')) {
      other.classList.toggle('selected', other === chip);
      other.setAttribute('aria-pressed', String(other === chip));
    }
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || !guide || submission) return;
  const description = get('feedback-description').value.trim();
  if (!description) {
    showMessage('请填写问题描述。');
    return;
  }
  setBusy(true);
  showMessage('正在提交反馈…');
  try {
    const { token, ...binding } = guide;
    const registration = previousFailure
      ? { token: previousFailure.submission_access.token, body: { previous_submission_key: previousFailure.submission_key } }
      : { token, body: binding };
    const { ok, data } = await request('/api/v1/feedback-submissions', registration);
    if (!ok || !data.submission_key || !data.submission_access?.token) {
      throw new Error(data.message ?? '暂未取得提交凭据，请重试。');
    }
    submission = data;
    const result = await request('/api/v1/feedback', {
      token: submission.submission_access.token,
      body: { submission_key: submission.submission_key, plan_id: binding.plan_id,
        viewed_version_id: binding.viewed_version_id, issue_type: issueType, description },
    });
    showSubmissionOutcome(result.data, false);
  } catch (error) {
    if (submission) showReceipt('unknown', '请核查这次提交，查询结果确认前暂不重复提交。');
    else showMessage(error.message);
  } finally {
    setBusy(false);
  }
});

get('check-submission').addEventListener('click', async () => {
  if (!submission || busy) return;
  setBusy(true);
  try {
    const { data } = await request(`/api/v1/feedback-submissions/${encodeURIComponent(submission.submission_key)}`, {
      token: submission.submission_access.token,
    });
    showSubmissionOutcome(data, true);
  } catch {
    showReceipt('unknown', '暂未查到明确结果，请稍后再次核查。');
  } finally {
    setBusy(false);
  }
});

get('retry-feedback').addEventListener('click', () => {
  submission = null;
  get('feedback-entry').hidden = false;
  get('feedback-result').hidden = true;
  get('feedback-description').focus();
});
get('load-guide').addEventListener('click', loadGuide);
await loadGuide();
