const config = require('../../config/runtime');
const { places, identities, normalForm } = require('../../domain/conditions');
const { queryService } = require('../../services/query');
const { queryState } = require('../../state/query');

Page({
  data: {
    mode: config.MODE,
    placeOptions: [{ name: '请选择' }, ...places],
    identities,
    form: queryState.readForm(),
    error: '',
    healthMessage: '',
    checkingHealth: false,
    opening: false,
  },

  onShow() {
    this.setData({ form: queryState.readForm(), opening: false });
  },

  edit(patch) {
    queryState.edit(patch);
    this.setData({ form: queryState.readForm(), error: '' });
  },

  changeOption(event) {
    this.edit({ [event.currentTarget.dataset.field]: Number(event.detail.value) });
  },

  changePlace(event) {
    this.edit({ [event.currentTarget.dataset.field]: Number(event.detail.value) - 1 });
  },

  changeIntent(event) {
    this.edit({ departureIntent: event.currentTarget.dataset.intent, departureOrigin: 'user' });
  },

  changeTime(event) {
    this.edit({ [event.currentTarget.dataset.field]: event.detail.value, departureOrigin: 'user' });
  },

  changeLuggage(event) {
    this.edit({ luggage: event.detail.value });
  },

  loadNormal() {
    this.edit(normalForm());
  },

  async checkHealth() {
    if (this.data.checkingHealth) return;
    this.setData({ checkingHealth: true, healthMessage: '' });
    try {
      const data = await queryService().health();
      this.setData({ healthMessage: data.status === 'ok' ? '/health 响应正常' : '/health 返回异常状态' });
    } catch (error) {
      this.setData({ healthMessage: error.message });
    } finally {
      this.setData({ checkingHealth: false });
    }
  },

  submit() {
    if (this.data.opening) return;
    const { request, error, duplicate } = queryState.start();
    if (duplicate) return;
    if (error) {
      this.setData({ error });
      return;
    }
    this.setData({ error: '', opening: true });
    wx.navigateTo({
      url: '/pages/results/index',
      fail: () => {
        queryState.cancel(request);
        this.setData({ opening: false, error: '无法打开方案页，请重试。' });
      },
    });
  },
});
