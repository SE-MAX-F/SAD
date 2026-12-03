const config = require('../../config/runtime');
const { resultsView } = require('../../domain/presentation');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');

Page({
  data: { mode: config.MODE, view: resultsView(null), navigationError: '' },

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
    this.request = request;
    try {
      const response = await queryService().query(request);
      if (queryState.complete(request, response)) this.refresh();
    } catch (error) {
      if (queryState.fail(request, error.message)) this.refresh();
    }
  },

  retry() {
    const { request } = queryState.start();
    if (!request) return;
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
