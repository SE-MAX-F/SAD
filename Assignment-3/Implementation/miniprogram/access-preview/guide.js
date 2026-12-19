const { guide, previewAllowed } = require('./view');

function message(title, content) {
  wx.showModal({ title, content, showCancel: false, confirmText: '知道了' });
}

Page({
  data: { trip: null, unavailable: false, expanded: {} },

  onLoad(options) {
    if (!previewAllowed(wx)) return wx.reLaunch({ url: '/pages/query/index' });
    const trip = guide(options.time, options.id);
    this.setData({ trip, unavailable: !trip });
  },

  toggleStops(event) {
    const id = event.currentTarget.dataset.id;
    this.setData({ ['expanded.' + id]: !this.data.expanded[id] });
  },

  sources() {
    message('模拟行程资料', '线路、站序和步行数据取自项目的嘉定至虹桥演示资料。班次和到达时间用于界面演示，骑行按自有车模拟，未请求实时路径。');
  },

  navigate() {
    const { firstStop, first, approach } = this.data.trip;
    message('模拟导航', (first.metro ? '从嘉定校区北门前往' : '前往') + firstStop + '。' + approach +
      '。本次预览仅展示导航目标，不会唤起地图。');
  },

  feedback() {
    wx.showModal({
      title: '模拟反馈', editable: true, placeholderText: '仅预览，不提交到维护后台',
      confirmText: '完成', success: ({ confirm }) => {
        if (confirm) wx.showToast({ title: '模拟反馈，未提交', icon: 'none' });
      },
    });
  },

  ask() {
    const { first, firstStop, approach, timing, hint, rides } = this.data.trip;
    const items = ['在哪里乘车？', '来得及吗？', '中途在哪里换乘？'];
    const answers = [
      approach + '，在' + firstStop + '乘坐' + first.line + '，' + first.direction + '。',
      timing + '。' + hint + '。',
      rides.slice(1).map(ride => '在' + ride.board + '换乘' + ride.line + '，' + ride.direction + '。').join(''),
    ];
    wx.showActionSheet({ alertText: '问问 AI · 模拟回答', itemList: items,
      success: ({ tapIndex }) => message('模拟回答', answers[tapIndex]) });
  },
});
