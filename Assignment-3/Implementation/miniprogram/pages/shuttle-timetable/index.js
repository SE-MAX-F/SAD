const { initialShuttle, shuttleActions } = require('./timetable');

Page({
  data: initialShuttle,
  ...shuttleActions,

  onLoad() {
    this.loadTimetable();
  },

  onShow() {
    this.updateShuttleDay();
  },

  onPullDownRefresh() {
    this.loadTimetable().finally(() => wx.stopPullDownRefresh());
  },
});
