const config = require('../../config/runtime');
const { requestJson } = require('../../services/http');

const sections = [
  { kind: 'public', title: '公交 / 地铁', source: '高德地图' },
  { kind: 'shuttle', title: '同济校车接驳', source: '学校班次 · 高德步行' },
];

Page({
  data: { sections, loading: true, error: '', openId: '' },

  onLoad() {
    this.getOpenerEventChannel().on('journey', (request) => {
      this.request = request;
      this.setData({ origin: request.origin.name, destination: request.destination.name });
      this.loadResults();
    });
  },

  onPullDownRefresh() {
    this.loadResults().finally(() => wx.stopPullDownRefresh());
  },

  async loadResults() {
    if (!this.request || this.loadingResults) return;
    this.loadingResults = true;
    this.setData({ loading: true, error: '', openId: '', sections });
    try {
      const result = await requestJson(wx, config, '/api/v1/journey-comparison', 'POST', this.request);
      const groups = sections.map(section => {
        const group = result.groups.find(({ kind }) => kind === section.kind);
        return {
          ...section, ...group, plans: group.plans.map(plan => ({
            ...plan, minutes: Math.ceil(plan.duration_s / 60),
            arrival: (plan.arrive_at.slice(0, 10) === result.departure_at.slice(0, 10) ? '' : plan.arrive_at.slice(5, 10) + ' ') +
              plan.arrive_at.slice(11, 16),
            legs: plan.legs.map((leg, index) => ({ ...leg, index })),
          })),
        };
      });
      this.setData({ departure: result.departure_at.replace('T', ' '), sections: groups });
    } catch (error) {
      this.setData({ error: error.message });
    } finally {
      this.loadingResults = false;
      this.setData({ loading: false });
    }
  },

  edit() { wx.navigateBack(); },

  toggle(event) {
    const { id } = event.currentTarget.dataset;
    this.setData({ openId: this.data.openId === id ? '' : id });
  },

  showPoint(event) {
    const { point } = event.currentTarget.dataset;
    wx.openLocation({
      name: point.name, latitude: point.latitude, longitude: point.longitude,
      fail: () => wx.showToast({ title: '暂时无法打开地图', icon: 'none' }),
    });
  },
});
