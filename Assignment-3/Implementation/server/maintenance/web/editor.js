const draftId = new URL(location.href).searchParams.get('draft') ?? 'demo';
const draftUrl = `/api/v1/admin/drafts/${encodeURIComponent(draftId)}`;
const form = document.getElementById('draft-form');
const fields = document.getElementById('draft-fields');
const departure = document.getElementById('departure-time');
const summary = document.getElementById('change-summary');
const saveButton = document.getElementById('save-draft');
const reloadButton = document.getElementById('reload-draft');
const statusMessage = document.getElementById('save-status');
let draft = null;

function setBusy(busy) {
  fields.disabled = busy || !draft;
  saveButton.disabled = busy || !draft;
  reloadButton.disabled = busy;
}

function showStatus(message, error = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle('error', error);
}

function showDraft(payload) {
  const { published, field_issues: issues } = payload;
  draft = payload.draft;
  document.getElementById('route-label').textContent = `${published.origin} → ${published.destination}`;
  document.getElementById('version-label').textContent = `版本 ${published.version_id}`;
  document.getElementById('published-departure').textContent = published.departure_time;
  document.getElementById('published-arrival').textContent = published.arrival_time;
  document.getElementById('source-title').textContent = `${published.source.title} · ${published.source.publisher}`;
  document.getElementById('source-original').textContent = published.source.original;
  document.getElementById('draft-revision').textContent = draft.updated_at
    ? `草稿修订 ${draft.draft_revision}`
    : '从当前公开版本开始编辑';
  document.getElementById('field-issue').textContent = issues.map(({ message }) => message).join(' ');
  departure.value = draft.departure_time;
  summary.value = draft.change_summary;
}

async function requestDraft(options) {
  const response = await fetch(draftUrl, options).catch(() => {
    throw new Error('无法连接草稿服务。');
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    throw new Error(payload?.message ?? '未取得草稿服务的有效响应。');
  }
  return payload;
}

async function loadDraft() {
  setBusy(true);
  showStatus('正在读取草稿…');
  try {
    showDraft(await requestDraft());
    showStatus(draft.updated_at ? '已读取保存的草稿。' : '可以开始编辑。');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    setBusy(false);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!draft || saveButton.disabled) return;

  const input = {
    base_version_id: draft.base_version_id,
    draft_revision: draft.draft_revision,
    departure_time: departure.value,
    change_summary: summary.value,
  };
  setBusy(true);
  showStatus('正在保存草稿…');
  try {
    showDraft(await requestDraft({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }));
    showStatus('草稿已保存。');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

reloadButton.addEventListener('click', loadDraft);
await loadDraft();
