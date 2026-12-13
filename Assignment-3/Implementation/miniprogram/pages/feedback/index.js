const { registerFeedback, saveFeedback, checkFeedback } = require('../../services/results');
const { queryState } = require('../../state/query');
const { guideView } = require('../../domain/presentation');

const types = Object.entries({
  schedule: '班次', fare: '费用', reservation: '预约', boarding_point: '乘车点', other: '其他',
}).map(([key, label]) => ({ key, label }));
const drafts = new Map();

Page({
  data: { types, typeIndex: 0, description: '', plan: '', version: '', busy: false, state: 'edit', message: '', canResend: false },

  onLoad(options = {}) {
    const context = queryState.read();
    const candidate = context?.selection?.candidate;
    if (!candidate || !context.response.result_access?.token) return;
    const step = /^\d+$/.test(options.step ?? '') ? Number(options.step) : undefined;
    const guide = guideView(context);
    const ride = guide?.steps[step];
    if (!guide || (step !== undefined && !ride?.ride)) return;
    const key = JSON.stringify([context.response.result_id, candidate.itinerary.itinerary_id, step]);
    const draft = drafts.get(key) ?? { state: 'edit', typeIndex: 0, description: '', message: '', busy: false };
    drafts.set(key, draft);
    this.draft = draft;
    this.context = { result: context.response, candidate, step };
    this.setData({ plan: guide.name, version: candidate.version_id, departure: guide.departure,
      segment: ride ? ride.start + ' ' + ride.title + ' · ' + ride.from + ' → ' + ride.to : guide.route });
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
      this.setData({ state, message, busy, typeIndex, description, canResend: Boolean(draft.canResend) });
    }
  },

  selectType(event) {
    if (!this.draft || this.draft.busy || !['edit', 'failed'].includes(this.draft.state)) return;
    this.draft.typeIndex = Number(event.detail.value);
    this.render(this.draft);
  },

  describe(event) {
    if (!this.draft || this.draft.busy || !['edit', 'failed'].includes(this.draft.state)) return;
    this.draft.description = event.detail.value;
    this.render(this.draft);
  },

  applyReceipt(draft, receipt) {
    if (receipt?.submission_key !== draft.submission.submission_key) return;
    if (receipt.state === 'saved' && typeof receipt.feedback_id === 'string' && receipt.feedback_id) {
      draft.state = 'saved';
      draft.message = '反馈已保存。编号 ' + receipt.feedback_id;
    } else if (receipt.state === 'failed') {
      draft.state = 'failed';
      draft.message = receipt.message || '服务确认本次反馈未保存。';
    }
  },

  async saveDraft(draft) {
    draft.state = 'unknown';
    draft.canResend = false;
    draft.message = '提交结果未确认，请核查同次提交。';
    this.render(draft);
    try {
      const receipt = await saveFeedback(draft.submission, draft.payload);
      this.applyReceipt(draft, receipt);
    } catch (error) {
      this.applyReceipt(draft, error.body);
      if (error.body?.error_code === 'INVALID_SUBMISSION_ACCESS') {
        draft.message = '提交凭据无效，无法确认本次反馈。';
      }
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
    const payload = {
      plan_id: candidate.plan_id, viewed_version_id: candidate.version_id,
      issue_type: types[draft.typeIndex].key, description,
    };
    draft.busy = true;
    this.render(draft);
    try {
      const submission = await registerFeedback(result, candidate.itinerary.itinerary_id, step,
        draft.state === 'failed' ? draft.submission : undefined);
      if (!submission.submission_key || !submission.submission_access?.token) throw new Error('未取得反馈提交凭据。');
      draft.submission = submission;
      draft.payload = payload;
      await this.saveDraft(draft);
    } catch (error) {
      draft.message = error.message;
    } finally {
      draft.busy = false;
      this.render(draft);
    }
  },

  async resend() {
    const draft = this.draft;
    if (!draft || draft.busy || draft.state !== 'unknown' || !draft.canResend) return;
    draft.busy = true;
    try {
      await this.saveDraft(draft);
    } finally {
      draft.busy = false;
      this.render(draft);
    }
  },

  async check() {
    const draft = this.draft;
    if (!draft || draft.busy || draft.state !== 'unknown') return;
    draft.busy = true;
    draft.canResend = false;
    this.render(draft);
    try {
      const receipt = await checkFeedback(draft.submission);
      this.applyReceipt(draft, receipt);
      if (draft.state === 'unknown') {
        draft.canResend = receipt.submission_key === draft.submission.submission_key && receipt.state === 'pending';
        draft.message = draft.canResend ? '本次反馈尚未保存，可重发本次反馈。' : '服务尚未确认保存，请继续核查本次提交。';
      }
    } catch (error) {
      draft.message = '本次核查未完成。' + error.message;
    } finally {
      draft.busy = false;
      this.render(draft);
    }
  },
});
