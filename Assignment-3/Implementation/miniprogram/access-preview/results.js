const { comparison, sortOptions, times, previewAllowed } = require('./view');

Page({
  data: { sortOptions },

  onLoad() {
    if (!previewAllowed(wx)) return wx.reLaunch({ url: '/pages/query/index' });
    this.setData(comparison('09:40', sortOptions[0].key));
  },

  sort(event) {
    const key = event.currentTarget.dataset.key;
    if (key === this.data.activeSort || !sortOptions.some(item => item.key === key)) return;
    this.setData(comparison(this.data.time, key));
  },

  editTime() {
    wx.showActionSheet({
      alertText: '选择模拟出发时间',
      itemList: times.map(time => '12月17日 ' + time + ' 出发'),
      success: ({ tapIndex }) => this.setData(comparison(times[tapIndex], this.data.activeSort)),
    });
  },
});
