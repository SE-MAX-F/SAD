const config = require('../../config/runtime');
const { guideView } = require('../../domain/presentation');
const { queryState } = require('../../state/query');
const { guides, versionStatus } = require('../../services/results');

Page({
  data: {
    mode: config.MODE, guide: null, liveGuide: null, detailError: '',
    versionNotice: '', versionChanged: false, feedbackAvailable: false,
  },

  onShow() {
    const context = queryState.read();
    const guide = guideView(context);
    const operation = {};
    this.operation = operation;
    this.setData({
      guide, liveGuide: null, detailError: '', versionNotice: '', versionChanged: false,
      feedbackAvailable: Boolean(guide && context?.response?.result_access?.token),
    });
    if (guide && context?.response?.result_access?.token) this.loadPublishedDetails(context, guide, operation);
  },

  onUnload() {
    this.operation = null;
  },

  refreshDetails() {
    this.onShow();
  },

  loadPublishedDetails(context, guide, operation) {
    const current = () => this.operation === operation && queryState.read() === context;
    guides(context.response, guide.itineraryId).then(detail => {
      if (!current() || detail.itinerary_id !== guide.itineraryId) return;
      if (detail.state === 'needs_selection' || (detail.plan_id === guide.planId && detail.version_id === guide.version)) {
        this.setData({ liveGuide: detail });
      }
    }).catch(() => {
      if (current()) this.setData({ detailError: '乘车段详情暂不可用，请重试。' });
    });
    versionStatus(guide.planId, guide.version).then(status => {
      if (!current() || status.plan_id !== guide.planId || status.viewed_version_id !== guide.version) return;
      if (status.current_published_version_id !== guide.version || status.viewed_version_usable === false) {
        this.setData({ versionChanged: true, versionNotice: '资料已变化。原攻略版本 ' + guide.version + '，当前版本 ' +
          (status.current_published_version_id || '无可用版本') + '。' });
      } else {
        this.setData({ versionNotice: '当前仍为攻略使用的资料版本。' });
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
