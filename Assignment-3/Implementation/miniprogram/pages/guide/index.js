const config = require('../../config/runtime');
const { guideView } = require('../../domain/presentation');
const { queryState } = require('../../state/query');

Page({
  data: { mode: config.MODE, guide: null },

  onShow() {
    this.setData({ guide: guideView(queryState.read()) });
  },

  back() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/query/index' }),
    });
  },
});
