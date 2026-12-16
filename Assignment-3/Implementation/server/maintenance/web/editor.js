import { clearQueryPlans, showQueryPlans } from './query-plans.js';
import { showImpact } from './impact.js';

const draftId = new URL(location.href).searchParams.get('draft') ?? 'demo';
const draftUrl = `/api/v1/admin/drafts/${encodeURIComponent(draftId)}`;
const form = document.getElementById('draft-form');
const fields = document.getElementById('draft-fields');
const fieldList = document.getElementById('maintenance-form');
const summary = document.getElementById('change-summary');
const verified = document.getElementById('review-verified');
const sampleControl = document.getElementById('sample-control');
const sampleSelect = document.getElementById('review-sample');
const draftStage = document.getElementById('draft-stage');
const sourceOriginal = document.getElementById('source-original');
const evidenceLocation = document.getElementById('evidence-location');
const extractButton = document.getElementById('extract-fields');
const extractionStatus = document.getElementById('extraction-status');
const saveButton = document.getElementById('save-draft');
const checkButton = document.getElementById('check-draft');
const saveAndCheckButton = document.getElementById('save-and-check');
const reloadButton = document.getElementById('reload-draft');
const impactButton = document.getElementById('preview-impact');
const previewButton = document.getElementById('preview-publish');
const publishPreview = document.getElementById('publish-preview');
const publishButton = document.getElementById('confirm-publish');
const queryButton = document.getElementById('verify-version');
const statusMessage = document.getElementById('save-status');
const checkStatus = document.getElementById('check-status');
const blockingList = document.getElementById('blocking-issues');
const warningList = document.getElementById('check-warnings');
const workflowActions = [saveAndCheckButton, saveButton, checkButton, impactButton, previewButton, reloadButton, queryButton];
const reviewInputs = new Map();
const fieldOrder = [
  'boarding_point', 'alighting_point', 'direction', 'effective_from', 'effective_until',
  'operating_days', 'departure_time', 'arrival_time', 'eligibility', 'reservation', 'fare_fen', 'luggage',
];
let draft = null;
let published = null;
let checked = null;
let extraction = null;
let publication = null;
let busy = false;
let dirty = false;
let highlightedField = null;
const queryObservations = new Map();

function updateButtons() {
  const locked = publication?.state === 'published' || publication?.state === 'outcome_unknown';
  fields.disabled = busy || !draft;
  const editDisabled = fields.disabled || locked;
  summary.disabled = locked;
  verified.disabled = locked;
  for (const { value, quote, adopt, evidenceHeading } of reviewInputs.values()) {
    value.disabled = locked;
    quote.disabled = locked;
    adopt.disabled = locked;
    evidenceHeading.textContent = locked ? '查看原文依据' : '编辑原文依据';
  }
  saveButton.disabled = editDisabled;
  extractButton.disabled = editDisabled || !published?.source?.source_snapshot_id;
  checkButton.disabled = editDisabled || dirty || !draft?.draft_revision || draft.base_version_id !== published.version_id;
  saveAndCheckButton.disabled = editDisabled || (Boolean(draft) && draft.base_version_id !== published.version_id);
  previewButton.disabled = checkButton.disabled || checked?.state !== 'passed';
  publishButton.disabled = previewButton.disabled || !checked?.publication_preview;
  impactButton.hidden = locked || !published?.publish_enabled || !published.preview_query_conditions;
  impactButton.disabled = impactButton.hidden || publishButton.disabled;
  queryButton.disabled = busy || !published?.preview_query_conditions;
  reloadButton.disabled = busy;
  sampleSelect.disabled = busy || dirty || !draft;
}

function setBusy(value) {
  busy = value;
  updateButtons();
}

function showStatus(message, error = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle('error', error);
}

function showIssues(list, issues) {
  const entries = issues.map(({ message }) => {
    const item = document.createElement('li');
    item.textContent = message;
    return item;
  });
  list.replaceChildren(...entries);
  list.parentElement.hidden = entries.length === 0;
}

function showCheck() {
  showIssues(blockingList, checked?.blocking_issues ?? []);
  showIssues(warningList, checked?.warnings ?? []);
  draftStage.dataset.state = publication?.state === 'published' || publication?.state === 'outcome_unknown'
    ? publication.state : checked?.state ?? '';
  let nextAction;
  if (!draft) {
    draftStage.textContent = '等待读取草稿';
    checkStatus.textContent = '读取草稿后可开始核对。';
    nextAction = reloadButton;
  } else if (publication?.state === 'published') {
    draftStage.textContent = '已发布';
    checkStatus.textContent = published.preview_query_conditions ? '本修订已生效，可按同一条件查询新版。' : '本修订已生效。';
    nextAction = queryButton;
  } else if (publication?.state === 'outcome_unknown') {
    draftStage.textContent = '发布结果待核查';
    checkStatus.textContent = '点击「核查发布结果」查看这次发布是否生效。';
    nextAction = reloadButton;
  } else if (draft.base_version_id !== published.version_id) {
    draftStage.textContent = '草稿基于旧版';
    checkStatus.textContent = '公开班次已变更，当前草稿基于旧版，无法检查和发布。';
  } else if (dirty || !draft.draft_revision) {
    draftStage.textContent = dirty ? '有未保存修改' : '待保存草稿';
    checkStatus.textContent = '核对字段后，点击「保存并检查」。';
    nextAction = saveAndCheckButton;
  } else if (!checked) {
    draftStage.textContent = '已保存 · 待检查';
    checkStatus.textContent = '草稿已保存，点击「保存并检查」完成校验。';
    nextAction = saveAndCheckButton;
  } else if (checked.state === 'passed') {
    draftStage.textContent = '检查通过';
    const canCompare = checked.publication_preview && published.preview_query_conditions;
    checkStatus.textContent = canCompare ? '检查通过。可先预览发布影响，再确认发布。' : '检查通过，点击「查看发布确认」。';
    nextAction = canCompare ? impactButton : previewButton;
  } else {
    draftStage.textContent = '有问题需要修正';
    checkStatus.textContent = '修正下方问题后，再次点击「保存并检查」。';
    nextAction = saveAndCheckButton;
  }
  const activeStep = publication?.state === 'published' ? 3
    : checked?.state === 'passed' ? 3
    : (dirty || !draft?.draft_revision || !checked) ? 2 : 2;
  for (const [index, id] of ['step-1', 'step-2', 'step-3'].entries()) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.classList.toggle('is-done', index + 1 < activeStep || publication?.state === 'published');
    el.classList.toggle('is-active', index + 1 === activeStep && publication?.state !== 'published');
  }
  for (const button of workflowActions) {
    if (button === nextAction) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  updateButtons();
}

function announcementParagraphs() {
  return published.source?.paragraphs ?? [published.source?.original ?? ''];
}

function showSource(name = null, focus = false) {
  highlightedField = name;
  const field = reviewInputs.get(name);
  const paragraphs = announcementParagraphs();
  // 未填依据时定位公告候选的原句，采用前即可核对。
  const quote = field?.quote.value.trim() || candidateQuote(name);
  const index = quote ? paragraphs.findIndex((paragraph) => paragraph.includes(quote)) : -1;
  const original = paragraphs.join('\n\n');
  evidenceLocation.hidden = !field;
  for (const [key, { locate }] of reviewInputs) locate.setAttribute('aria-pressed', String(key === name));

  if (index === -1) {
    sourceOriginal.textContent = original || '原文待补充。';
    evidenceLocation.textContent = field ? `${field.label}的原句未在本公告找到。` : '';
    return;
  }

  const start = paragraphs.slice(0, index).reduce((length, paragraph) => length + paragraph.length + 2, 0)
    + paragraphs[index].indexOf(quote);
  const mark = document.createElement('mark');
  mark.textContent = quote;
  sourceOriginal.replaceChildren(original.slice(0, start), mark, original.slice(start + quote.length));
  evidenceLocation.textContent = `${field.label} · 原文第 ${index + 1} 段`;
  if (focus) mark.scrollIntoView({ block: 'nearest' });
}

function candidateValue(candidate) {
  if (candidate.field === 'operating_days' && candidate.value === 'daily') return '每天';
  if (candidate.field === 'operating_days' && candidate.value === 'weekdays') return '周一至周五';
  if (candidate.value && typeof candidate.value === 'object') return candidate.evidence_quote;
  return String(candidate.value ?? '');
}

function currentCandidates() {
  return extraction?.fields ?? published.review_fields ?? [];
}

function candidateQuote(name) {
  return currentCandidates().find((item) => item.field === name)?.evidence_quote?.trim() ?? '';
}

function refreshFieldCards() {
  const publicValues = {
    departure_time: published.departure_time,
    arrival_time: published.arrival_time,
    boarding_point: published.origin,
    alighting_point: published.destination,
  };
  const candidates = new Map(currentCandidates().map((item) => [item.field, item]));
  for (const [name, { value, quote, note, status, locate, adopt }] of reviewInputs) {
    const saved = draft.review.fields[name];
    const candidate = candidates.get(name);
    const hasOriginal = Object.hasOwn(publicValues, name);
    const changed = value.value !== saved.value || quote.value.trim() !== saved.evidence_quote;
    const comparison = [];
    if (hasOriginal) {
      const versionLabel = draft.base_version_id === published.version_id ? '原公开值' : '当前公开值';
      comparison.push(`${versionLabel} ${publicValues[name]}`);
    }
    if (draft.draft_revision && changed) comparison.push(`已保存 ${saved.value || '缺项'}`);
    const pendingQuote = candidate?.evidence_quote?.trim() ?? '';
    if (candidate && candidateValue(candidate) !== value.value) comparison.push(`公告候选 ${candidateValue(candidate)}`);
    if (pendingQuote && quote.value.trim() && pendingQuote !== quote.value.trim()) comparison.push(`候选原句「${pendingQuote}」`);
    const conflict = extraction?.conflicts.find((item) => item.field === name);
    const issue = extraction?.field_issues.find((item) => item.field === name);
    if (conflict) comparison.push(`候选有冲突：${conflict.candidates.map(candidateValue).join(' / ')}`);
    if (issue) comparison.push(issue.message);
    note.textContent = comparison.join(' · ');
    note.hidden = comparison.length === 0;
    let fieldState = changed ? '待保存' : '';
    if (!quote.value.trim()) fieldState = pendingQuote ? '待核对候选' : '待补依据';
    if (!value.value.trim()) fieldState = '待补充';
    status.textContent = fieldState;
    status.hidden = !status.textContent;
    locate.textContent = quote.value.trim() ? `↗ 定位原文 · ${quote.value.trim()}`
      : pendingQuote ? `↗ 候选原句 · ${pendingQuote}` : '原文依据待补充';
    locate.disabled = !quote.value.trim() && !pendingQuote;
    adopt.hidden = !candidate?.evidence_quote
      || (candidateValue(candidate) === value.value && candidate.evidence_quote === quote.value.trim());
  }
}

function markEdited(resetVerification) {
  if (resetVerification) verified.checked = false;
  dirty = true;
  checked = null;
  document.getElementById('field-issue').textContent = '';
  refreshFieldCards();
  if (highlightedField) showSource(highlightedField);
  showCheck();
}

function buildReviewFields(labels) {
  const orderedNames = new Set([...fieldOrder, ...Object.keys(labels)]);
  for (const name of orderedNames) {
    const caption = labels[name];
    if (!caption) continue;
    const card = document.createElement('div');
    card.className = 'r4-field';
    card.dataset.field = name;
    const header = document.createElement('div');
    header.className = 'r4-field-head';
    const label = document.createElement('label');
    const status = document.createElement('span');
    const note = document.createElement('p');
    note.className = 'r4-diff';
    const value = document.createElement('input');
    value.id = name.replaceAll('_', '-');
    value.type = 'text';
    label.htmlFor = value.id;
    label.textContent = caption;
    header.append(label, status);

    const locate = document.createElement('button');
    locate.type = 'button';
    locate.className = 'r4-quote';
    locate.setAttribute('aria-controls', 'source-original');
    locate.setAttribute('aria-label', `定位${caption}原句`);
    locate.addEventListener('click', () => showSource(highlightedField === name ? null : name, true));
    const adopt = document.createElement('button');
    adopt.type = 'button';
    adopt.className = 'btn small secondary adopt-candidate';
    adopt.textContent = '采用公告候选';
    adopt.setAttribute('aria-label', `采用公告候选：${caption}`);
    adopt.addEventListener('click', () => {
      const candidate = currentCandidates().find((item) => item.field === name);
      if (!candidate?.evidence_quote) return;
      value.value = candidateValue(candidate);
      quote.value = candidate.evidence_quote;
      markEdited(true);
    });
    const evidence = document.createElement('details');
    const evidenceHeading = document.createElement('summary');
    evidenceHeading.textContent = '编辑原文依据';
    const quoteLabel = document.createElement('label');
    quoteLabel.textContent = `${caption}的原句`;
    const quote = document.createElement('textarea');
    quote.id = `${value.id}-evidence`;
    quote.rows = 2;
    quoteLabel.htmlFor = quote.id;
    evidence.append(evidenceHeading, quoteLabel, quote);
    card.append(header, note, value, locate, adopt, evidence);
    if (name === 'departure_time') {
      const issue = document.createElement('p');
      issue.id = 'field-issue';
      issue.className = 'draft-issue';
      value.setAttribute('aria-describedby', issue.id);
      value.after(issue);
    }
    fieldList.append(card);
    reviewInputs.set(name, { label: caption, value, quote, note, status, locate, adopt, evidenceHeading });
  }
}

function showDraft(payload) {
  const { field_issues: issues } = payload;
  if (extraction && (payload.draft.draft_revision !== extraction.draft_revision
      || payload.published.source?.source_snapshot_id !== extraction.source_snapshot_id)) {
    extraction = null;
    extractionStatus.textContent = '';
  }
  published = payload.published;
  draft = payload.draft;
  checked = payload.check;
  publication = payload.publication ?? null;
  dirty = false;
  if (reviewInputs.size === 0) buildReviewFields(payload.review_field_labels);
  const source = published.source;
  const reference = source?.reference;
  document.getElementById('route-label').textContent = `${published.origin} → ${published.destination}`;
  document.getElementById('version-label').textContent = `版本 ${published.version_id}`;
  document.getElementById('published-departure').textContent = published.departure_time;
  document.getElementById('published-arrival').textContent = published.arrival_time;
  document.getElementById('source-title').textContent = source?.title || '待补充';
  document.getElementById('source-publisher').textContent = source?.publisher || '待补充';
  document.getElementById('source-date').textContent = source?.published_at || '原文未注明';
  document.getElementById('source-direction').textContent = `${published.origin} → ${published.destination}`;
  const sourceEntry = typeof reference === 'string' ? reference : [
    reference?.file?.split('/').pop(),
    reference?.section && `第 ${reference.section} 节`,
    reference?.heading,
  ].filter(Boolean).join(' · ');
  document.getElementById('source-entry').textContent = sourceEntry || '待补充';
  document.getElementById('draft-revision').textContent = draft.updated_at
    ? `原公开版 ${draft.base_version_id} · 草稿修订 ${draft.draft_revision}`
    : `从原公开版 ${published.version_id} 开始编辑`;
  document.getElementById('extraction-mode').textContent = published.extraction_mode === 'sample' ? '演示样例模式' : '';
  document.getElementById('field-issue').textContent = issues.map(({ message }) => message).join(' ');
  summary.value = draft.change_summary;
  verified.checked = draft.review.verified;
  for (const [name, { value, quote }] of reviewInputs) {
    value.value = draft.review.fields[name].value;
    quote.value = draft.review.fields[name].evidence_quote;
  }
  const samples = published.preview_samples ?? [];
  sampleControl.hidden = samples.length === 0;
  sampleSelect.replaceChildren(...samples.map(({ id, label }) => new Option(label, id)));
  sampleSelect.value = ['demo', 'DRAFT-normal'].includes(draftId) ? 'normal'
    : draftId === 'DRAFT-missing-eligibility' ? 'missing-eligibility' : draftId;
  refreshFieldCards();
  showSource();
  showPublication();
  showQuery();
  showCheck();
}

async function requestDraft(url, options) {
  const response = await fetch(url, options).catch(() => {
    throw new Error('无法连接草稿服务。');
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    const error = new Error(payload?.message ?? payload?.field_issues?.[0]?.message ?? '未取得草稿服务的有效响应。');
    error.code = payload?.error_code;
    error.knownFailure = Boolean(payload?.state && response.status < 500);
    throw error;
  }
  return payload;
}

function post(payload) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
}

function showPublication() {
  const section = document.getElementById('publication-summary');
  const detail = document.getElementById('publication-detail');
  const pending = publication?.state === 'outcome_unknown';
  section.hidden = !publication;
  reloadButton.textContent = pending ? '核查发布结果' : '重新读取草稿';
  detail.replaceChildren();
  if (!publication) return;
  const status = document.createElement('strong');
  const message = document.createElement('p');
  if (publication.state === 'published') {
    status.textContent = `${publication.trip.departure_time} 发车 · 新版已生效`;
    message.textContent = `公开版本 ${publication.version_id}`;
  } else {
    status.textContent = pending ? '发布结果待核查' : '未发布';
    message.textContent = publication.message ?? publication.blocking_issues?.[0]?.message ?? '请重新读取并检查草稿。';
  }
  detail.append(status, message);
}

function showQuery() {
  const conditions = published.preview_query_conditions;
  document.getElementById('version-query').hidden = !conditions;
  if (!conditions) return;
  const departure = conditions.departure_at.slice(5, 16).replace('T', ' ');
  document.getElementById('verification-conditions').textContent = `${departure} 出发 · 嘉定校区 → 四平路校区`;
  const lines = [];
  for (const { label, result, version, available } of queryObservations.values()) {
    const card = document.createElement('div');
    card.className = 'query-observation';
    card.dataset.available = String(available);
    const title = document.createElement('strong');
    title.textContent = label;
    const summary = document.createElement('p');
    summary.textContent = result;
    const reference = document.createElement('small');
    reference.textContent = version;
    card.append(title, summary, reference);
    lines.push(card);
  }
  document.getElementById('query-output').replaceChildren(...lines);
}

function collectReview() {
  const paragraphs = announcementParagraphs();
  const review = {};
  for (const [name, { value, quote }] of reviewInputs) {
    const original = quote.value.trim();
    review[name] = {
      value: value.value,
      evidence_quote: original,
      evidence_paragraph: original ? paragraphs.findIndex((paragraph) => paragraph.includes(original)) + 1 : null,
    };
  }
  return { fields: review, verified: verified.checked };
}

async function loadDraft() {
  setBusy(true);
  checked = null;
  showCheck();
  showStatus('正在读取草稿…');
  try {
    showDraft(await requestDraft(draftUrl));
    showStatus(publication ? '' : draft.updated_at ? '已读取保存的草稿。' : '可以开始编辑。');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    setBusy(false);
  }
}

extractButton.addEventListener('click', async () => {
  if (extractButton.disabled) return;
  const input = {
    draft_revision: draft.draft_revision,
    source_snapshot_id: published.source.source_snapshot_id,
    extraction_operation_id: crypto.randomUUID(),
  };
  setBusy(true);
  extractionStatus.textContent = '正在读取公告并提取候选…';
  try {
    const result = await requestDraft(`${draftUrl}/extractions`, post(input));
    if (result.draft_id !== draftId || result.extraction_operation_id !== input.extraction_operation_id
        || result.draft_revision !== draft.draft_revision || result.source_snapshot_id !== published.source.source_snapshot_id) {
      throw new Error('草稿或公告已变化，请重新提取。');
    }
    extraction = result;
    refreshFieldCards();
    const incomplete = result.missing_fields.length + result.conflicts.length;
    const label = published.extraction_mode === 'sample' ? '样例候选' : 'AI 候选';
    extractionStatus.textContent = `已取得 ${result.fields.length} 项${label}${incomplete ? `，${incomplete} 项需补充或核对` : ''}。请核对原句后采用。`;
  } catch (error) {
    extractionStatus.textContent = error.code === 'EXTRACTION_SOURCE_CHANGED'
      ? '公告或草稿已变化，请重新读取。' : error.message;
  } finally {
    setBusy(false);
  }
});

form.addEventListener('input', (event) => {
  markEdited(event.target !== verified && event.target !== summary);
});

async function saveCurrentDraft() {
  const review = collectReview();
  const input = {
    base_version_id: draft.base_version_id,
    draft_revision: draft.draft_revision,
    departure_time: review.fields.departure_time.value,
    change_summary: summary.value,
    review,
  };
  showDraft(await requestDraft(draftUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }));
}

async function runCurrentCheck() {
  const input = { base_version_id: draft.base_version_id, draft_revision: draft.draft_revision };
  const payload = await requestDraft(`${draftUrl}/checks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  checked = payload.check;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!draft || saveButton.disabled) return;
  setBusy(true);
  showStatus('正在保存草稿…');
  try {
    await saveCurrentDraft();
    showStatus('草稿已保存。');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

checkButton.addEventListener('click', async () => {
  if (checkButton.disabled) return;
  setBusy(true);
  checked = null;
  showCheck();
  showStatus('正在检查资料…');
  try {
    await runCurrentCheck();
    showStatus('已保存检查结果。');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    setBusy(false);
    showCheck();
  }
});

saveAndCheckButton.addEventListener('click', async () => {
  if (!draft || saveAndCheckButton.disabled) return;
  setBusy(true);
  checked = null;
  showCheck();
  showStatus(dirty || !draft.draft_revision ? '正在保存并检查资料…' : '正在检查资料…');
  try {
    if (dirty || !draft.draft_revision) {
      await saveCurrentDraft();
    }
    await runCurrentCheck();
    showStatus(checked?.state === 'passed' ? '保存并检查通过，可预览影响或确认发布。' : '已完成检查，请处理下方提示。', checked?.state !== 'passed');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    setBusy(false);
    showCheck();
  }
});

impactButton.addEventListener('click', async () => {
  if (impactButton.disabled) return;
  const revision = checked;
  const input = { base_version_id: draft.base_version_id, draft_revision: draft.draft_revision };
  setBusy(true);
  impactButton.textContent = '正在试算…';
  showStatus('正在按相同条件计算公开版和草稿版方案…');
  try {
    const result = await requestDraft(`${draftUrl}/impact`, post(input));
    if (dirty || checked !== revision || result.draft_revision !== draft.draft_revision
        || result.base_version_id !== draft.base_version_id) {
      throw new Error('草稿已变化，请重新保存并检查。');
    }
    showImpact(result, revision.publication_preview);
    impactButton.removeAttribute('aria-current');
    previewButton.setAttribute('aria-current', 'step');
    showStatus('');
  } catch (error) {
    if (error.knownFailure) {
      checked = null;
      showCheck();
    }
    showStatus(error.message, true);
  } finally {
    impactButton.textContent = '预览发布影响';
    setBusy(false);
  }
});

previewButton.addEventListener('click', () => {
  if (previewButton.disabled) return;
  const { fields: values } = draft.review;
  document.getElementById('confirm-old-departure').textContent = published.departure_time;
  document.getElementById('confirm-new-departure').textContent = draft.departure_time;
  const details = [
    `${values.boarding_point.value} → ${values.alighting_point.value}`,
    `适用期 ${values.effective_from.value} 至 ${values.effective_until.value}`,
    checked.publication_preview && `预计 ${checked.publication_preview.arrival_time} 到站 · 新版 ${checked.publication_preview.version_id}`,
    `草稿修订 ${draft.draft_revision}`,
    draft.change_summary,
    ...checked.warnings.map(({ message }) => message),
  ];
  document.getElementById('confirm-detail').textContent = details.filter(Boolean).join('\n');
  publishButton.hidden = !checked.publication_preview;
  publishPreview.showModal();
});

publishButton.addEventListener('click', async () => {
  if (publishButton.disabled) return;
  const input = { base_version_id: draft.base_version_id, draft_revision: draft.draft_revision, operation_key: crypto.randomUUID() };
  setBusy(true);
  publishPreview.close();
  showStatus('正在发布已检查的班次…');
  try {
    const outcome = await requestDraft(`${draftUrl}/publications`, post(input));
    publication = outcome.publication;
    if (publication.state === 'published') {
      showPublication();
      showCheck();
      showDraft(await requestDraft(draftUrl));
    } else {
      checked = null;
    }
    showStatus('');
  } catch (error) {
    if (publication?.state === 'published') {
      showStatus('已确认发布。请重新读取当前公开班次。');
    } else if (error.knownFailure) {
      checked = null;
      showStatus(error.message, true);
    } else {
      publication = { state: 'outcome_unknown' };
      checked = null;
      showStatus('暂未取得发布结果，请核查这次操作。', true);
    }
  } finally {
    setBusy(false);
    showPublication();
    showCheck();
  }
});

queryButton.addEventListener('click', async () => {
  if (queryButton.disabled) return;
  const input = { query_id: crypto.randomUUID(), request_revision: 1, conditions: published.preview_query_conditions };
  clearQueryPlans();
  setBusy(true);
  showStatus('正在按演示条件查询公开班次…');
  try {
    const result = await requestDraft('/api/v1/queries', post(input));
    const candidate = result.candidate_outcomes.find((item) => item.plan_id === published.plan_id);
    if (!candidate) throw new Error('查询没有返回定班车的资料状态。');
    const { itinerary, version_id: version } = candidate;
    const ride = itinerary?.steps.find((step) => step.type === 'ride');
    const topRank = itinerary && result.ranking.ranked[0] === itinerary.itinerary_id;
    const phase = publication?.version_id === version ? '发布后' : !publication ? '发布前' : '本次查询';
    queryObservations.set(version, {
      label: `${phase} · ${ride ? '可搭乘定班车' : '未匹配此班次'}`,
      result: ride
        ? `${ride.start_at.slice(11, 16)} 发车 · ${itinerary.arrive_at.slice(11, 16)} 到校${topRank ? ' · 耗时最短' : ''}`
        : '本次条件下，定班车未进入可选方案。',
      version,
      available: Boolean(ride),
    });
    showQuery();
    const { result_id: resultId, result_access: access } = result;
    const hasPlans = result.ranking.ranked.length + result.ranking.unranked.length > 0;
    let rideLabels;
    if (hasPlans && access) {
      try {
        const labels = await requestDraft(`/api/v1/admin/query-results/${encodeURIComponent(resultId)}/ride-labels`, {
          headers: { Authorization: `Bearer ${access.token}` },
        });
        rideLabels = labels.ride_labels;
      } catch {
        // The itinerary still has its original times and stop identifiers.
      }
    }
    showQueryPlans(result, phase, rideLabels ?? {});
    const labelsMissing = hasPlans && !rideLabels;
    showStatus(labelsMissing ? '暂未取得线路与站点名称，已保留本次行程时间。' : '', labelsMissing);
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

reloadButton.addEventListener('click', loadDraft);
sampleSelect.addEventListener('change', () => {
  if (sampleSelect.disabled) return;
  const url = new URL(location.href);
  url.searchParams.set('draft', sampleSelect.value);
  location.assign(url);
});
await loadDraft();
