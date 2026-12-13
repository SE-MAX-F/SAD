const config = require('../../config/runtime');
const { guideView } = require('../../domain/presentation');
const { queryState } = require('../../state/query');
const { guides, guideAnswer, versionStatus } = require('../../services/results');
const missingLabels = {
  boarding_point: '上车地点', reservation_status: '是否需要预约',
  reservation_channel: '预约方式', reservation_deadline_rule: '预约截止时间',
};

Page({
  data: {
    mode: config.MODE, guide: null, liveGuide: null, detailError: '',
    versionNotice: '', versionChanged: false, feedbackAvailable: false,
    answer: null, asking: false, answerError: '', stepIndex: null, showRefs: false, currentVersion: '',
  },

  onShow() {
    const context = queryState.read();
    const guide = guideView(context);
    const operation = {};
    this.operation = operation;
    this.answerOperation = null;
    this.setData({
      guide, liveGuide: null, detailError: '', versionNotice: '', versionChanged: false, showRefs: false, currentVersion: '',
      feedbackAvailable: Boolean(guide && context?.response?.result_access?.token),
      answer: null, asking: false, answerError: '', stepIndex: null,
    });
    if (guide && context?.response?.result_access?.token) this.loadPublishedDetails(context, guide, operation);
  },

  onUnload() {
    this.operation = null;
    this.answerOperation = null;
  },

  toggleRefs() {
    this.setData({ showRefs: !this.data.showRefs });
  },

  pickAskStep(event) {
    const index = Number(event.currentTarget.dataset.step);
    if (!this.data.liveGuide?.segment_options?.some(item => item.step_index === index)) return;
    this.answerOperation = null;
    this.setData({ stepIndex: index, answer: null, answerError: '', asking: false });
  },

  async ask(event) {
    const context = queryState.read();
    const result = context?.response;
    const guide = this.data.guide;
    const detail = this.data.liveGuide;
    const question = event.currentTarget.dataset.question;
    if (!guide || !detail || !result?.result_access?.token || this.data.asking ||
        !['在哪上车？', '要预约吗？'].includes(question)) return;
    const step = detail.state === 'needs_selection' ? this.data.stepIndex : detail.step_index;
    if (!Number.isInteger(step)) {
      this.setData({ answerError: '请先选择要了解的乘车段。' });
      return;
    }
    const operation = 'guide-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.answerOperation = operation;
    const current = () => this.answerOperation === operation && queryState.read() === context;
    this.setData({ asking: true, answer: null, answerError: '' });
    try {
      const answer = await guideAnswer(result, guide.itineraryId, step, operation, question);
      if (!current()) return;
      if (answer.query_id !== result.query_id || answer.request_revision !== result.request_revision ||
          answer.result_id !== result.result_id || answer.guide_operation_id !== operation ||
          answer.itinerary_id !== guide.itineraryId || answer.step_index !== step ||
          answer.plan_id !== guide.planId || answer.version_id !== guide.version ||
          typeof answer.text !== 'string') {
        throw new Error('未取得当前乘车段的有效回答。');
      }
      this.setData({ answer: {
        text: answer.text, mode: answer.answer_mode,
        missing: [...new Set((answer.missing_fields || []).map(field => missingLabels[field] || '乘车资料'))],
        sources: guide.sources.filter(item => answer.source_refs?.includes(item.evidence_id)),
      } });
    } catch (error) {
      if (current()) this.setData({ answerError: error.message + ' 可重试当前问题。' });
    } finally {
      if (current()) this.setData({ asking: false });
    }
  },

  refreshDetails() {
    this.onShow();
  },

  loadPublishedDetails(context, guide, operation) {
    const current = () => this.operation === operation && queryState.read() === context;
    guides(context.response, guide.itineraryId).then(detail => {
      if (!current() || detail.itinerary_id !== guide.itineraryId) return;
      if (detail.state === 'needs_selection' || (detail.plan_id === guide.planId && detail.version_id === guide.version)) {
        const segments = (detail.segment_options || []).map(option => {
          const step = guide.steps[option.step_index];
          return { step_index: option.step_index, line_name: option.line_name || step?.title || '乘车',
            from_name: step?.from || '站名未提供', to_name: step?.to || '站名未提供' };
        });
        this.setData({ liveGuide: { ...detail, segment_options: segments } });
      }
    }).catch(() => {
      if (current()) this.setData({ detailError: '乘车段详情暂不可用，请重试。' });
    });
    versionStatus(guide.planId, guide.version).then(status => {
      if (!current() || status.plan_id !== guide.planId || status.viewed_version_id !== guide.version) return;
      if (status.current_published_version_id !== guide.version || status.viewed_version_usable === false) {
        const changed = status.current_published_version_id && status.current_published_version_id !== guide.version;
        this.setData({ versionChanged: true, currentVersion: status.current_published_version_id || '',
          versionNotice: changed ? '班次资料已更新。这里仍显示上次查询的攻略，请重新查询最新班次。' :
            '这份攻略的资料已不可用，请重新查询。' });
      } else {
        this.setData({ versionNotice: '已核对，攻略使用的是当前公开资料。' });
      }
    }).catch(() => {
      if (current()) this.setData({ versionNotice: '暂时无法核查资料版本。' });
    });
  },

  feedback(event) {
    if (!this.data.feedbackAvailable) return;
    const index = event.currentTarget.dataset.step;
    wx.navigateTo({ url: '/pages/feedback/index' + (Number.isInteger(index) ? '?step=' + index : '') });
  },

  requery() {
    wx.navigateBack({ delta: 2, fail: () => wx.reLaunch({ url: '/pages/query/index' }) });
  },

  back() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/query/index' }),
    });
  },
});
