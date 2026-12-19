const config = require('../../config/runtime');
const { resultsView, diagnosesView } = require('../../domain/presentation');
const { comparisonView, sortOptions, sortRequest, isCampusPair } = require('../../domain/comparison');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');
const { explain } = require('../../services/results');
const { compare, journeyView, journeyComparisonView, journeyCard, journeyActions } = require('./journey');

const comparisonResult = context => context?.journey?.comparison || context?.response;

const expiredExplanation = '查询结果已过期，请重新查询后再获取解释。';
const explanationAccessErrors = {
  RESULT_EXPIRED: expiredExplanation,
  INVALID_RESULT_ACCESS: '结果访问凭据无效，请重新查询。',
  EXPLANATION_ATTEMPTS_EXHAUSTED: '本次结果的解释次数已用完，请重新查询。',
};

function adviceParagraphs(text, view) {
  const line = view.earlierLine || (view.advantageText && view.plans[0]?.lines[0]?.name);
  const escape = name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const values = /\d+(?::\d+|(?:\.\d+)? ?(?:小时|分钟|秒|米|元|次))/;
  const emphasis = new RegExp('(' + (line ? escape(line) + '|' : '') + values.source + ')', 'g');
  return text.split('\n').filter(Boolean).map((row, id) => ({
    id, parts: row.split(emphasis).map((part, i) => ({ id: i, text: part, strong: i % 2 === 1 })).filter(part => part.text),
  }));
}

Page({
  ...journeyActions,
  data: { journeyMode: false, journey: null, campusShuttles: null, openJourneyId: '', mode: config.MODE, sortOptions, view: resultsView(null), navigationError: '', explanation: '',
    explanationAction: '', explanationLoading: false, advice: [], adviceExpanded: false, longAdvice: false,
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
    const changed = context?.fromAssistant && this.resultShown !== comparisonResult(context);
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
    this.adviceBySort = null;
  },

  refresh() {
    const context = queryState.read();
    const journeyMode = Boolean(context?.journeyMode);
    const view = journeyMode ? journeyComparisonView(context) : comparisonView(context, resultsView(context));
    const diagnoses = journeyMode ? [] : diagnosesView(context, queryState.readForm());
    const deadline = diagnoses[0]?.deadline;
    const allLate = deadline && diagnoses.every(item => item.delay && item.earliest);
    const hasPlans = view.plans.length > 0;
    const changed = this.resultShown !== comparisonResult(context);
    this.resultShown = comparisonResult(context);
    this.setData({
      journeyMode, view, diagnoses, journey: journeyMode ? journeyView(context) : null,
      diagnosesExpanded: changed ? !hasPlans : this.data.diagnosesExpanded,
      showLater: changed ? false : this.data.showLater,
      diagnosisSummary: hasPlans && allLate
        ? `另有 ${diagnoses.length} 条路线无法在 ${deadline} 前到达`
        : '受阻方案与调整',
    });
    this.refreshExplanation(context);
  },

  toggleLater() {
    this.setData({ showLater: !this.data.showLater });
  },

  toggleAdvice() {
    this.setData({ adviceExpanded: !this.data.adviceExpanded });
  },

  toggleDiagnoses() {
    this.setData({ diagnosesExpanded: !this.data.diagnosesExpanded });
  },

  refreshExplanation(context) {
    const response = comparisonResult(context);
    // 整页建议只与本次查询绑定。查看任一攻略不会改变解释对象和在途请求。
    const target = response?.result_access?.token && this.data.view.status === 'results' ? response : null;
    if (this.explanationTarget !== target) {
      this.explanationTarget = target;
      this.explanationAccessFailure = '';
      this.explanationOperation = null;
      this.adviceBySort = null;
      this.setData({ explanation: '', explanationLoading: false, advice: [], adviceExpanded: false,
        longAdvice: false, explanationAction: target ? 'request' : '' });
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
    this.setData({ explanation: readyText ? readyText + '\n' + message : message, advice: [],
      explanationAction: 'requery', explanationLoading: false });
  },

  async run(request) {
    if (!queryState.claim(request)) return;
    this.request = request;
    if (!request.adjustment_selection) this.setData({ campusShuttles: null, openJourneyId: '' });
    try {
      const response = await queryService().query(request);
      if (request.adjustment_selection && !response.adjustment_confirmation?.applied) {
        throw new Error('服务未确认采纳，请保留原结果并重新查询。');
      }
      if (queryState.complete(request, response)) {
        if (queryState.useJourneyFallback(request)) {
          this.refresh();
          const journey = await compare(request);
          if (queryState.completeJourney(request, journey)) {
            this.refresh();
            if (config.MODE === 'API' && this.explanationTarget) this.loadExplanation();
          }
          return;
        }
        if (request.adjustment_selection && queryState.read()?.status === 'failed') {
          throw new Error(queryState.read().error);
        }
        if (request.adjustment_selection) this.setData({ campusShuttles: null, openJourneyId: '' });
        this.refresh();
        this.loadCampusShuttles(request, response);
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

  async loadCampusShuttles(request, response) {
    if (config.MODE !== 'API' || !isCampusPair(request.conditions) ||
        !['results', 'no_match', 'needs_input', 'data_insufficient'].includes(response.overall_state) ||
        (!response.conditions?.identity_category && this.data.view.chooseIdentity)) return;
    const shownTypes = this.data.view.plans.map(plan => plan.schoolShuttleType).filter(Boolean);
    const missingTypes = ['fixed_shuttle', 'teacher_shuttle'].filter(type => !shownTypes.includes(type));
    if (!missingTypes.length) return;
    const current = () => this.request === request && queryState.read()?.response === response;
    const campusRequest = response.conditions?.departure_at ? {
      ...request, conditions: { ...request.conditions, departure_at: response.conditions.departure_at },
      interaction_context: { ...request.interaction_context, departure_intent: 'scheduled' },
    } : request;
    this.setData({ campusShuttles: { loading: true, plans: [] } });
    try {
      const { sections: [school] } = await compare(campusRequest, { shuttleTypes: missingTypes });
      if (!current()) return;
      school.cards = school.plans.map(journeyCard);
      this.setData({
        campusShuttles: school.plans.length || !shownTypes.length || school.state === 'unavailable' ? school : null,
      });
    } catch (error) {
      if (current()) this.setData({ campusShuttles: { plans: [], state: 'unavailable', message: error.message } });
    }
  },

  changeSort(event) {
    if (config.MODE !== 'API' || this.openingGuide) return;
    const previous = queryState.read();
    const { key, resultId } = event.currentTarget.dataset;
    const payload = sortRequest(previous, key, resultId);
    if (!queryState.applySort(key, payload)) return;
    const context = queryState.read();
    const view = context.journeyMode ? journeyComparisonView(context) : comparisonView(context, resultsView(context));
    // 切换时只更新排序、推荐和对应建议，不重建结果或取消在途的整批解释。
    const text = this.adviceBySort?.[key];
    this.setData({
      view, navigationError: '', showLater: false,
      ...(text && !this.explanationAccessFailure ? this.advicePatch(text, view) : {}),
      ...(this.explanationAccessFailure ? { explanation: this.explanationAccessFailure } : {}),
    }, () => this.measureAdvice(view));
    this.refreshExplanation(context);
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

  advicePatch(text, view) {
    return { explanation: text, explanationAction: '', advice: adviceParagraphs(text, view),
      adviceExpanded: false, longAdvice: false };
  },

  measureAdvice(view) {
    if (!this.createSelectorQuery || !this.data.advice.length) return;
    const target = this.explanationTarget;
    this.createSelectorQuery().select('.advice-lead').boundingClientRect(rect => {
      if (target === this.explanationTarget && view.activeSort === this.data.view.activeSort && rect?.height > 97) {
        this.setData({ longAdvice: true });
      }
    }).exec();
  },

  async loadExplanation() {
    this.refreshExplanation(queryState.read());
    const target = this.explanationTarget;
    if (!target || this.explanationOperation || !['request', 'retry'].includes(this.data.explanationAction)) return;
    const response = target;
    const operation = 'explain-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.explanationOperation = operation;
    const current = () => this.explanationOperation === operation && comparisonResult(queryState.read()) === response;
    this.setData({ explanation: '正在比较本次方案…', explanationLoading: true });
    try {
      const answer = await explain(response, operation);
      if (!current()) return;
      if (answer.query_id !== response.query_id || answer.request_revision !== response.request_revision ||
          answer.explanation_operation_id !== operation || answer.explanation?.result_id !== response.result_id ||
          answer.explanation.state !== 'ready' || typeof answer.explanation.text !== 'string' || !answer.explanation.text.trim()) {
        throw new Error('解释未返回。');
      }
      const view = this.data.view;
      if (response.sort_views) {
        const batch = answer.explanation.by_sort;
        if (!sortOptions.every(({ key }) => typeof batch?.[key] === 'string' && batch[key].trim())) {
          throw new Error('各排序建议不完整。');
        }
        this.adviceBySort = batch;
      }
      const text = this.adviceBySort?.[view.activeSort] || answer.explanation.text;
      this.setData(this.advicePatch(text, view), () => this.measureAdvice(view));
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

  async onPullDownRefresh() {
    try {
      if (this.data.journeyMode) await this.retry();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  retry() {
    const previous = queryState.read();
    const previousRequest = previous?.request;
    const payload = previousRequest && {
      conditions: previousRequest.conditions, interaction_context: previousRequest.interaction_context,
    };
    const { request } = queryState.start(previous?.inputSource, payload, previous?.allowJourneyFallback);
    if (!request) return;
    this.setData({ adjustmentMessage: '' });
    this.refresh();
    return this.run(request);
  },

  edit() {
    queryState.requestEditor();
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/query/index' }),
    });
  },

  openGuide(event) {
    if (this.data.journeyMode || event.currentTarget.dataset.journey) return this.toggleJourney(event);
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
