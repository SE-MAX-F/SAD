const { registerFeedback, saveFeedback, checkFeedback } = require('../../services/results');
const { queryState } = require('../../state/query');

const types = Object.entries({
  schedule: '班次', fare: '费用', reservation: '预约', boarding_point: '乘车点', other: '其他',
}).map(([key, label]) => ({ key, label }));
const drafts = new Map();

Page({
  data: { types, typeIndex: 0, description: '', plan: '', version: '', busy: false, state: 'edit', message: '' },

  onLoad(options = {}) {
    const context = queryState.read();
    const candidate = context?.selection?.candidate;
    if (!candidate || !context.response.result_access?.token) return;
    const step = /^\d+$/.test(options.step ?? '') ? Number(options.step) : undefined;
    const key = JSON.stringify([context.response.result_id, candidate.itinerary.itinerary_id, step]);
    const draft = drafts.get(key) ?? { state: 'edit', typeIndex: 0, description: '', message: '', busy: false };
    drafts.set(key, draft);
    this.draft = draft;
    this.context = { result: context.response, candidate, step };
    this.setData({ plan: candidate.plan_id, version: candidate.version_id });
    this.render(draft);
  },

  onShow() {
    if (this.draft) this.render(this.draft);
  },

  onUnload() {
    this.draft = null;
  },

  render(draft) {
    if (this.draft === draft) {
      const { state, message, busy, typeIndex, description } = draft;
      this.setData({ state, message, busy, typeIndex, description });
    }
  },

  selectType(event) {
    if (!this.draft || this.draft.busy) return;
    this.draft.typeIndex = Number(event.detail.value);
    this.render(this.draft);
  },

  describe(event) {
    if (!this.draft || this.draft.busy) return;
    this.draft.description = event.detail.value;
    this.render(this.draft);
  },

  applyReceipt(draft, receipt) {
    if (receipt?.submission_key !== draft.submission.submission_key) return;
    if (receipt.state === 'saved') {
      draft.state = 'saved';
      draft.message = '反馈已保存。编号 ' + receipt.feedback_id;
    } else if (receipt.state === 'failed') {
      draft.state = 'failed';
      draft.message = receipt.message || '服务确认本次反馈未保存。';
    }
  },

  async submit() {
    const draft = this.draft;
    if (!draft || draft.busy || !['edit', 'failed'].includes(draft.state)) return;
    const description = draft.description.trim();
    if (!description || !types[draft.typeIndex]) {
      draft.message = '请选择类型并填写问题。';
      this.render(draft);
      return;
    }
    const { result, candidate, step } = this.context;
    draft.busy = true;
    this.render(draft);
    try {
      const submission = await registerFeedback(result, candidate.itinerary.itinerary_id, step,
        draft.state === 'failed' ? draft.submission : undefined);
      if (!submission.submission_key || !submission.submission_access?.token) throw new Error('未取得反馈提交凭据。');
      draft.submission = submission;
      draft.state = 'unknown';
      draft.message = '提交结果未确认，请核查同次提交。';
      const receipt = await saveFeedback(submission, {
        plan_id: candidate.plan_id, viewed_version_id: candidate.version_id,
        issue_type: types[draft.typeIndex].key, description,
      });
      this.applyReceipt(draft, receipt);
    } catch (error) {
      if (draft.state === 'unknown') this.applyReceipt(draft, error.body);
      else draft.message = error.message;
    } finally {
      draft.busy = false;
      this.render(draft);
    }
  },

  async check() {
    const draft = this.draft;
    if (!draft || draft.busy || draft.state !== 'unknown') return;
    draft.busy = true;
    this.render(draft);
    try {
      const receipt = await checkFeedback(draft.submission);
      this.applyReceipt(draft, receipt);
      if (draft.state === 'unknown') draft.message = '服务尚未确认保存，请继续核查本次提交。';
    } catch (error) {
      draft.message = '本次核查未完成。' + error.message;
    } finally {
      draft.busy = false;
      this.render(draft);
    }
  },
});
