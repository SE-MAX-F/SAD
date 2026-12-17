const { queryState } = require('../../state/query');

Page({
  data: {
    plan: null,
  },

  onShow() {
    this.setData({ plan: queryState.readJourneyPlan() });
  },

  showPoint(event) {
    const { point } = event.currentTarget.dataset;
    if (!point) return;
    wx.openLocation({
      name: point.name,
      latitude: point.latitude,
      longitude: point.longitude,
      fail: () => wx.showToast({ title: '暂时无法打开地图', icon: 'none' }),
    });
  },
});
