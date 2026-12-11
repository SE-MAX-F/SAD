const config = require('../../config/runtime');
const { resultsView } = require('../../domain/presentation');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');
const { explain } = require('../../services/results');

Page({
  data: { mode: config.MODE, view: resultsView(null), navigationError: '', explanation: '' },

  onLoad() {
    this.refresh();
    const context = queryState.read();
    if (context?.status === 'loading') this.run(context.request);
  },

  onShow() {
    this.openingGuide = false;
    this.refresh();
  },

  onUnload() {
    queryState.cancel(this.request);
    this.request = null;
  },

  refresh() {
    this.setData({ view: resultsView(queryState.read()) });
  },

  async run(request) {
    if (!queryState.claim(request)) return;
    this.request = request;
    try {
      const response = await queryService().query(request);
      if (queryState.complete(request, response)) {
        this.refresh();
        if (queryState.read()?.status === 'complete' && response.result_access?.token &&
            queryState.read().inputSource === '自然语言 · 正式解析') this.loadExplanation(response);
      }
    } catch (error) {
      if (queryState.fail(request, error.message)) this.refresh();
    }
  },

  async loadExplanation(response) {
    const itineraryId = response.ranking?.ranked?.[0] ?? response.ranking?.unranked?.[0];
    if (!itineraryId) return;
    const candidate = response.candidate_outcomes.find(item => item.itinerary?.itinerary_id === itineraryId);
    const operation = 'explain-' + response.result_id;
    this.setData({ explanation: '正在获取首条方案的解释。' });
    try {
      const answer = await explain(response, itineraryId, operation);
      if (queryState.read()?.response !== response || !this.request) return;
      if (answer.query_id !== response.query_id || answer.request_revision !== response.request_revision ||
          answer.explanation_operation_id !== operation || answer.explanation?.result_id !== response.result_id ||
          answer.explanation.state !== 'ready' || typeof answer.explanation.text !== 'string') {
        throw new Error('解释未返回。');
      }
      this.setData({ explanation: candidate.plan_id + ' · ' + candidate.version_id + '。' + answer.explanation.text });
    } catch (_) {
      if (queryState.read()?.response === response && this.request) {
        this.setData({ explanation: 'AI 解释暂不可用。' });
      }
    }
  },

  retry() {
    const previous = queryState.read();
    const previousRequest = previous?.request;
    const payload = previousRequest && {
      conditions: previousRequest.conditions, interaction_context: previousRequest.interaction_context,
    };
    const { request } = queryState.start(previous?.inputSource, payload);
    if (!request) return;
    this.setData({ explanation: '' });
    this.refresh();
    this.run(request);
  },

  edit() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/query/index' }),
    });
  },

  openGuide(event) {
    if (this.openingGuide || !queryState.select(event.currentTarget.dataset.id)) return;
    this.openingGuide = true;
    this.setData({ navigationError: '' });
    wx.navigateTo({
      url: '/pages/guide/index',
      fail: () => {
        this.openingGuide = false;
        this.setData({ navigationError: '无法打开攻略，请重试。' });
      },
    });
  },
});
