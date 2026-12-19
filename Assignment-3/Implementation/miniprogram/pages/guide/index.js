const config = require('../../config/runtime');
const { validCoordinates } = require('../../domain/coordinates');
const { guideView } = require('../../domain/presentation');
const { journey } = require('../../domain/journey');
const travel = require('./travel');
const { openPoint } = require('./boarding');
const { bikeFareNote } = require('../../domain/comparison');
const { queryState } = require('../../state/query');
const { guides, versionStatus } = require('../../services/results');
const { initialChat, guideChat, assistant } = require('./assistant');

Page({
  ...travel,
  ...assistant,
  data: {
    trip: null, expanded: {}, panel: '', risk: null, hideMap: false,
    calculating: false, change: null, changeMessage: '',
    mode: config.MODE, guide: null, liveGuide: null, detailError: '', detailExpired: false,
    versionNotice: '', versionChanged: false, feedbackAvailable: false,
    ...initialChat(), showRefs: false, currentVersion: '',
    openingMap: false, mapError: '', mapTarget: null,
  },

  onShow() {
    const context = queryState.read();
    if (context && (this.mapReturnContext === context ||
        (this.data.panel === 'ask' && this.guideContext === context))) {
      this.mapReturnContext = null;
      if (this.data.keyboardHeight) this.setData({ keyboardHeight: 0 });
      this.updateClock();
      this.checkPublishedVersion(context, this.data.guide, this.operation);
      return;
    }
    this.mapReturnContext = null;
    this.guideContext = context;
    const guide = guideView(context);
    const trip = journey(context);
    if (guide && trip?.first?.mode === 'cycle') guide.fareSubtotal = [guide.fareSubtotal, bikeFareNote].filter(Boolean).join(' · ');
    const operation = {};
    this.calculation = null;
    this.preview = null;
    this.operation = operation;
    this.threads = new Map();
    this.tripTrial = null;
    this.changingTrip = null;
    this.answerOperation = null;
    this.mapOperation = null;
    this.setData({
      trip, risk: null, expanded: {}, panel: '', hideMap: false,
      calculating: false, change: null, changeMessage: '',
      guide, liveGuide: null, detailError: '', detailExpired: false, versionNotice: '', versionChanged: false, showRefs: false, currentVersion: '',
      feedbackAvailable: Boolean(guide && context?.response?.result_access?.token),
      ...initialChat(),
      openingMap: false, mapError: '', mapTarget: null,
    });
    this.updateClock();
    if (guide && context?.response?.result_access?.token) this.loadPublishedDetails(context, guide, operation);
  },

  onUnload() {
    this.onHide();
    this.operation = null;
    this.guideContext = null;
    this.threads = null;
    this.tripTrial = null;
    this.changingTrip = null;
    this.answerOperation = null;
    this.versionOperation = null;
    this.mapOperation = null;
    this.mapReturnContext = null;
  },

  toggleRefs() {
    this.setData({ showRefs: !this.data.showRefs });
  },

  openMapPoint(point, context, navigation = false) {
    this.mapReturnContext = context;
    return openPoint(point, context.response?.conditions?.origin || context.request?.conditions?.origin, navigation);
  },

  async openAccessMap(event) {
    const context = queryState.read();
    const guide = this.data.guide;
    if (this.data.openingMap || !guide || this.guideContext !== context ||
        guide.itineraryId !== context?.selection?.candidate?.itinerary?.itinerary_id) return;
    const index = Number(event?.currentTarget?.dataset?.step);
    const access = guide.access?.steps.find(step => step.index === index);
    if (!access?.mapTarget) {
      this.setData({ mapError: '当前接驳段缺少可用的目的地点坐标，请查看文字攻略。' });
      return;
    }
    const operation = {};
    this.mapOperation = operation;
    const current = () => this.mapOperation === operation && queryState.read() === context;
    this.setData({ openingMap: true, mapError: '', mapTarget: access.mapTarget });
    try {
      await this.openMapPoint(access.mapTarget, context);
    } catch {
      if (current()) {
        this.mapReturnContext = null;
        this.setData({ mapError: '接驳地图未打开，请重试或查看文字攻略。' });
      }
    } finally {
      if (current()) this.setData({ openingMap: false });
    }
  },

  async openBoardingMap(event) {
    const context = queryState.read();
    const { guide, liveGuide, stepIndex, openingMap } = this.data;
    const result = context?.response;
    if (!guide || !liveGuide || !result?.result_access?.token || openingMap || this.data.versionChanged) return;
    const { nav, walk } = event?.currentTarget?.dataset || {};
    const navigation = nav || (walk && 'walk');
    const needsSelection = liveGuide.state === 'needs_selection';
    const direct = event?.currentTarget?.dataset?.step;
    const index = needsSelection ? (Number.isInteger(direct) ? direct : stepIndex) : liveGuide.step_index;
    if (!Number.isInteger(index)) {
      this.setData({ mapError: '请先选择要查看的乘车段。' });
      return;
    }
    const operation = {};
    this.mapOperation = operation;
    const current = () => this.mapOperation === operation && queryState.read() === context;
    this.setData({ openingMap: true, mapError: '', mapTarget: null });
    try {
      const detail = needsSelection ? await guides(result, guide.itineraryId, index) : liveGuide;
      if (!current() || this.data.versionChanged) return;
      if (detail.itinerary_id !== guide.itineraryId || detail.plan_id !== guide.planId ||
          detail.version_id !== guide.version || detail.step_index !== index) {
        this.setData({ mapError: '未取得当前乘车段的上车点，请重试或查看文字攻略。' });
        return;
      }
      const point = detail.boarding_point;
      this.setData({ mapTarget: point ?? null });
      const coords = point?.coordinates;
      if (!point?.name || coords?.coordinate_system !== 'GCJ-02' ||
          !validCoordinates(coords.latitude, coords.longitude)) {
        this.setData({ mapError: '当前乘车段缺少可用的上车点坐标，请查看文字攻略。' });
        return;
      }
      if (navigation) {
        const first = this.data.trip?.first;
        if (!first || first.index !== index || (first.mode === 'cycle') !== (navigation === 'cycle') || this.data.risk?.missed || this.data.risk?.history) return;
        if (first.coords?.latitude !== coords.latitude || first.coords?.longitude !== coords.longitude) {
          this.setData({ mapError: '上车点坐标已变化，请重新查询后导航。' });
          return;
        }
      }
      await this.openMapPoint(point, context, navigation);
    } catch {
      if (current()) {
        this.mapReturnContext = null;
        this.setData({ mapError: navigation ? '导航未打开，请重试或查看地图。' : '上车地点地图未打开，请重试或查看文字攻略。' });
      }
    } finally {
      if (current()) this.setData({ openingMap: false });
    }
  },

  refreshDetails() {
    this.mapReturnContext = null;
    this.onShow();
  },

  retryDetails() {
    const context = queryState.read();
    if (!this.data.detailError || !this.data.guide || this.data.guide.resultId !== context?.response?.result_id) return;
    this.setData({ detailError: '', detailExpired: false });
    this.loadPublishedDetails(context, this.data.guide, this.operation);
  },

  loadPublishedDetails(context, guide, operation) {
    const current = () => this.operation === operation && queryState.read() === context;
    guides(context.response, guide.itineraryId).then(detail => {
      if (!current()) return;
      if (detail.itinerary_id !== guide.itineraryId) throw new Error();
      if (detail.state === 'needs_selection' || (detail.plan_id === guide.planId && detail.version_id === guide.version)) {
        this.setData(guideChat(detail, this.data.trip, guide));
      } else throw new Error();
    }).catch(error => {
      if (!current()) return;
      const expired = error.status === 410 || error.status === 403;
      this.setData({ detailError: expired ? '这次查询已失效，请重新查询行程。' : '乘车段详情暂不可用，请重试。', detailExpired: expired });
    });
    this.checkPublishedVersion(context, guide, operation);
  },

  verifyVersion() {
    const context = queryState.read();
    if (context?.response?.result_id !== this.data.guide?.resultId) return;
    this.setData({ versionNotice: '正在核查资料版本…' });
    this.checkPublishedVersion(context, this.data.guide, this.operation);
  },

  checkPublishedVersion(context, guide, operation) {
    const check = {};
    this.versionOperation = check;
    const current = () => this.operation === operation && this.versionOperation === check && queryState.read() === context;
    versionStatus(guide.planId, guide.version).then(status => {
      if (!current()) return;
      if (status.plan_id !== guide.planId || status.viewed_version_id !== guide.version) throw new Error();
      if (status.current_published_version_id !== guide.version || status.viewed_version_usable === false) {
        const changed = status.current_published_version_id && status.current_published_version_id !== guide.version;
        this.setData({ versionChanged: true, currentVersion: status.current_published_version_id || '',
          versionNotice: changed ? '班次资料已更新。这里仍显示上次查询的攻略，请重新查询最新班次。' :
            '这份攻略的资料已不可用，请重新查询。' });
      } else {
        this.setData({ versionNotice: '已核对，攻略使用的是当前公开资料。', versionChanged: false });
      }
    }).catch(() => {
      if (current()) this.setData({ versionNotice: '暂时无法核查资料版本。' });
    });
  },

  feedback(event) {
    if (!this.data.feedbackAvailable) return;
    this.mapReturnContext = null;
    const index = event.currentTarget.dataset.step;
    wx.navigateTo({ url: '/pages/feedback/index' + (Number.isInteger(index) ? '?step=' + index : '') });
  },

  requery() {
    queryState.requestEditor();
    wx.navigateBack({ delta: 2, fail: () => wx.reLaunch({ url: '/pages/query/index' }) });
  },

  back() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/query/index' }),
    });
  },
});
