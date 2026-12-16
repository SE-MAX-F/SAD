const config = require('../../config/runtime');
const { resultsView, diagnosesView } = require('../../domain/presentation');
const { comparisonView, sortOptions, sortRequest } = require('../../domain/comparison');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');
const { explain } = require('../../services/results');

const expiredExplanation = '查询结果已过期，请重新查询后再获取解释。';
const explanationAccessErrors = {
  RESULT_EXPIRED: expiredExplanation,
  INVALID_RESULT_ACCESS: '结果访问凭据无效，请重新查询。',
  EXPLANATION_ATTEMPTS_EXHAUSTED: '本次结果的解释次数已用完，请重新查询。',
};

function explanationItinerary(context) {
  const ranking = context?.response?.ranking;
  return context?.selection?.candidate.itinerary.itinerary_id ?? ranking?.ranked?.[0] ?? ranking?.unranked?.[0];
}

Page({
  data: { mode: config.MODE, sortOptions, explanationPlan: '', view: resultsView(null), navigationError: '', explanation: '',
    explanationAction: '', explanationLoading: false, firstAdvice: '',
    diagnoses: [], diagnosesExpanded: false, showLater: false, diagnosisSummary: '', adjustmentMessage: '' },

  onLoad() {
    this.refresh();
    const context = queryState.read();
    if (context?.status === 'loading') this.run(context.request);
    else if (context?.fromAssistant && this.explanationTarget) this.loadExplanation();
  },

  onShow() {
    this.openingGuide = false;
    const context = queryState.read();
    const changed = context?.fromAssistant && this.resultShown !== context.response;
    this.refresh();
    if (changed) {
      this.setData({ adjustmentMessage: '', navigationError: '' });
      if (this.explanationTarget && this.data.explanationAction === 'request') this.loadExplanation();
    }
  },

  onUnload() {
    queryState.cancel(this.request);
    this.request = null;
    this.explanationTarget = null;
    this.explanationOperation = null;
  },

  refresh() {
    const context = queryState.read();
    const view = comparisonView(context, resultsView(context));
    const diagnoses = diagnosesView(context, queryState.readForm());
    const deadline = diagnoses[0]?.deadline;
    const allLate = deadline && diagnoses.every(item => item.delay && item.earliest);
    const hasPlans = view.plans.length > 0;
    const changed = this.resultShown !== context?.response;
    this.resultShown = context?.response;
    this.setData({
      view, diagnoses,
      diagnosesExpanded: changed ? !hasPlans : this.data.diagnosesExpanded,
      showLater: changed ? false : this.data.showLater,
      diagnosisSummary: hasPlans && allLate
        ? `另有 ${diagnoses.length} 条路线无法在 ${deadline} 前到达`
        : '受阻方案与调整',
      explanationPlan: explanationItinerary(context) || '',
    });
    this.refreshExplanation(context);
  },

  toggleLater() {
    this.setData({ showLater: !this.data.showLater });
  },

  toggleDiagnoses() {
    this.setData({ diagnosesExpanded: !this.data.diagnosesExpanded });
  },

  refreshExplanation(context) {
    const response = context?.response;
    const itineraryId = explanationItinerary(context);
    const target = this.explanationTarget;
    if (target?.response !== response || target?.itineraryId !== itineraryId) {
      if (target?.response !== response) {
        this.explanationAccessFailure = '';
        this.setData({ firstAdvice: '' });
      }
      this.explanationTarget = response?.result_access?.token && itineraryId ? { response, itineraryId } : null;
      this.explanationOperation = null;
      const cached = response?.ranking?.ranked?.[0] === itineraryId ? this.data.firstAdvice : '';
      this.setData({ explanation: cached, explanationLoading: false,
        explanationAction: this.explanationTarget && !cached ? 'request' : '' });
    }
    if (!this.explanationTarget) return;
    const accessFailure = this.explanationAccessFailure ||
      (Date.parse(response.result_access.expires_at) <= Date.now() ? expiredExplanation : '');
    if (accessFailure) this.requireExplanationRequery(accessFailure);
  },

  requireExplanationRequery(message) {
    if (this.explanationAccessFailure === message && this.data.explanationAction === 'requery') return;
    this.explanationAccessFailure = message;
    this.explanationOperation = null;
    const readyText = this.data.explanationAction === '' && this.data.explanation;
    this.setData({ explanation: readyText ? readyText + '\n' + message : message,
      explanationAction: 'requery', explanationLoading: false });
  },

  async run(request) {
    if (!queryState.claim(request)) return;
    this.request = request;
    try {
      const response = await queryService().query(request);
      if (request.adjustment_selection && !response.adjustment_confirmation?.applied) {
        throw new Error('服务未确认采纳，请保留原结果并重新查询。');
      }
      if (queryState.complete(request, response)) {
        if (request.adjustment_selection && queryState.read()?.status === 'failed') {
          throw new Error(queryState.read().error);
        }
        this.refresh();
        if (request.adjustment_selection) this.setData({ adjustmentMessage: '已采纳建议并重新计算。' });
        // 每次成功的正式查询只发起一次。返回、翻看其他方案或失败后由用户主动重试。
        if (config.MODE === 'API' && queryState.read()?.status === 'complete' &&
            response.result_access?.token && this.explanationTarget &&
            this.data.view.status === 'results') this.loadExplanation();
      }
    } catch (error) {
      if (request.adjustment_selection && queryState.restoreAdjustment(request)) {
        this.setData({ adjustmentMessage: error.body?.issues?.[0]?.message || error.message });
        this.refresh();
      } else if (queryState.fail(request, error.message)) this.refresh();
    }
  },

  changeSort(event) {
    if (config.MODE !== 'API' || this.openingGuide) return;
    const previous = queryState.read();
    const { key, resultId } = event.currentTarget.dataset;
    const payload = sortRequest(previous, key, resultId);
    if (!payload) return;
    queryState.edit({ preferences: payload.conditions.preferences, preferenceNotes: [] });
    const { request } = queryState.start(previous.inputSource, payload);
    this.setData({ adjustmentMessage: '', navigationError: '' });
    this.refresh();
    return this.run(request);
  },

  chooseIdentity(event) {
    const { identity, resultId } = event.currentTarget.dataset;
    const { request } = queryState.startWithIdentity(identity, resultId);
    if (!request) return;
    this.setData({ adjustmentMessage: '', navigationError: '' });
    this.refresh();
    return this.run(request);
  },

  confirmAdjustment(event) {
    const context = queryState.read();
    const id = event.currentTarget.dataset.id;
    const item = this.data.diagnoses.find(candidate => candidate.id === id && candidate.canApply);
    if (!item || this.confirmingAdjustment) return;
    this.confirmingAdjustment = true;
    wx.showModal({
      title: '确认调整出发时刻',
      content: '由 ' + item.oldDeparture + ' 改为 ' + item.suggested + '。最晚到达期限继续生效。',
      confirmText: '采纳重查',
      success: ({ confirm }) => {
        if (!confirm || queryState.read() !== context) return;
        const { request } = queryState.startAdjustment(id);
        if (!request) return;
        this.setData({ adjustmentMessage: '' });
        this.refresh();
        this.run(request);
      },
      complete: () => { this.confirmingAdjustment = false; },
    });
  },

  async loadExplanation() {
    this.refreshExplanation(queryState.read());
    const target = this.explanationTarget;
    if (!target || this.explanationOperation || !['request', 'retry'].includes(this.data.explanationAction)) return;
    const { response, itineraryId } = target;
    const operation = 'explain-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.explanationOperation = operation;
    const current = () => {
      const context = queryState.read();
      return this.explanationOperation === operation && context?.response === response &&
        explanationItinerary(context) === itineraryId;
    };
    this.setData({ explanation: '正在核对这次查询的方案…', explanationLoading: true });
    try {
      const answer = await explain(response, itineraryId, operation);
      if (!current()) return;
      if (answer.query_id !== response.query_id || answer.request_revision !== response.request_revision ||
          answer.explanation_operation_id !== operation || answer.explanation?.result_id !== response.result_id ||
          answer.explanation.state !== 'ready' || typeof answer.explanation.text !== 'string') {
        throw new Error('解释未返回。');
      }
      this.setData({ explanation: answer.explanation.text, explanationAction: '',
        ...(itineraryId === response.ranking.ranked[0] ? { firstAdvice: answer.explanation.text } : {}) });
    } catch (error) {
      if (!current()) return;
      const code = error.body?.error_code;
      const accessFailure = Object.hasOwn(explanationAccessErrors, code) ? explanationAccessErrors[code] : '';
      if (accessFailure) this.requireExplanationRequery(accessFailure);
      else this.setData({ explanation: 'AI 解释暂不可用。', explanationAction: 'retry' });
    } finally {
      if (current()) {
        this.explanationOperation = null;
        this.setData({ explanationLoading: false });
        this.refreshExplanation(queryState.read());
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
    this.setData({ adjustmentMessage: '' });
    this.refresh();
    this.run(request);
  },

  edit() {
    queryState.requestEditor();
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/query/index' }),
    });
  },

  openGuide(event) {
    if (this.openingGuide || !queryState.select(event.currentTarget.dataset.id)) return;
    this.openingGuide = true;
    this.refresh();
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
