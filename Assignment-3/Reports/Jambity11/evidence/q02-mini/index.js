const { requestJson } = require('../../services/http');
const { base } = require('./fixture');

Page({
  data: { slots: Array.from({ length: 10 }, (_, index) => index), status: '等待开始', running: false },

  async run() {
    if (this.data.running) return;
    this.setData({ running: true, status: '单条预检' });
    try {
      const probes = this.data.slots.map(slot => this.selectComponent('#probe-' + slot));
      const preflight = await probes[0].measure(0, 1);
      if (preflight.outcome !== 'correct') {
        this.setData({ status: '预检失败 ' + JSON.stringify(preflight) });
        return;
      }
      const records = [];
      for (let batch = 1; batch <= 10; batch++) {
        this.setData({ status: '测量第 ' + batch + ' 轮，共 10 轮' });
        await Promise.all(probes.map(probe => probe.clearResult()));
        records.push(...await Promise.all(probes.map((probe, index) => probe.measure(batch, index + 1))));
      }
      const system = wx.getSystemInfoSync();
      const client = { platform: system.platform, SDKVersion: system.SDKVersion, model: system.model,
        windowWidth: system.windowWidth, windowHeight: system.windowHeight };
      const results = await requestJson(wx, { API_BASE_URL: base, REQUEST_TIMEOUT_MS: 15000 },
        '/q02/report', 'POST', { client, preflight, records });
      this.setData({ status: '已保存 ' + results.correct + '/' + results.requests + ' 次正确，'
        + results.within_3s_correct + ' 次在 3 秒内显示，P95 ' + results.p95_ms + ' 毫秒。' });
    } catch (error) {
      this.setData({ status: '测量中止 ' + error.message });
    } finally {
      this.setData({ running: false });
    }
  },
});
