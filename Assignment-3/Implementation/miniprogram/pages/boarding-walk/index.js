const config = require('../../config/runtime');
const { requestJson } = require('../../services/http');
const { nearestPlace, validCoordinates } = require('../../domain/coordinates');
const { coordinate, valid, walkView, progressAt } = require('../../domain/boarding-walk');

Page({
  data: {
    cycling: false, modeLabel: '步行', name: '', address: '', status: '请从出行攻略选择上车点。', busy: false,
    previewName: '', preview: false, following: false, notice: '', route: null,
    active: 0, arrived: false, mapFailed: false, denied: false,
  },

  onLoad() {
    this.getOpenerEventChannel?.()?.once('boarding', ({ point, origin, mode }) => {
      if (!valid(point?.coordinates) || !point.name) return;
      const cycling = mode === 'cycle';
      const modeLabel = cycling ? '骑行' : '步行';
      this.setData({ cycling, modeLabel });
      wx.setNavigationBarTitle?.({ title: modeLabel + '导航' });
      this.destination = coordinate(point.coordinates, point.name);
      this.reference = valid(origin) && origin.selection_source !== 'authorized_location'
        ? coordinate(origin, origin.name) : null;
      this.setData({ name: point.name, address: point.address || '', previewName: this.reference?.name || '' });
      this.locate();
    });
  },

  locate() {
    if (this.data.busy || !this.destination) return;
    this.stopFollowing();
    const id = this.requestId = {};
    this.setData({ busy: true, status: '正在获取当前位置…', denied: false, notice: '', far: false });
    const fail = error => {
      if (this.requestId !== id) return;
      const denied = /denied|deny|auth cancel|permission|privacy/i.test(error?.errMsg || '');
      this.setData({ busy: false, denied, status: denied ? '未获得定位权限。请在设置中允许使用位置。'
        : '没有取得当前位置，请检查手机定位后重试。' });
    };
    try {
      wx.getLocation({
        type: 'gcj02', isHighAccuracy: true, highAccuracyExpireTime: 3500,
        success: fix => {
          if (this.requestId !== id) return;
          if (!validCoordinates(fix?.latitude, fix?.longitude)) return fail();
          const origin = coordinate(fix, '我的位置');
          const distance = nearestPlace(origin, [this.destination]).meters;
          if (distance > 5000) {
            this.farOrigin = origin;
            this.setData({ busy: false, far: true, status: '当前位置距目标直线约 ' +
              (distance / 1000).toFixed(1) + ' 公里，请选择' + this.data.modeLabel + '起点。' });
            return;
          }
          this.plan(origin, false);
        }, fail,
      });
    } catch { fail(); }
  },

  previewRoute() {
    if (!this.data.busy && this.reference) return this.plan(this.reference, true);
  },

  useFarOrigin() {
    if (!this.data.busy && this.data.far && this.farOrigin) return this.plan(this.farOrigin, false);
  },

  async plan(origin, preview) {
    this.stopFollowing();
    const id = this.requestId = {};
    const destination = this.destination;
    this.farOrigin = null;
    this.setData({ busy: true, far: false, status: '正在规划' + this.data.modeLabel + '路线…', notice: '' });
    try {
      const options = this.data.cycling ? { mode: 'cycle', passed_gate: !preview && Boolean(this.passedGate) } : {};
      const route = await requestJson(wx, config, '/api/v1/boarding-walk', 'POST', { origin, destination, ...options });
      if (id !== this.requestId) return;
      const view = walkView(route, origin, destination, options.mode);
      this.viaSteps = route.via_step_count;
      this.steps = route.steps;
      this.fitMap = true;
      this.setData({ busy: false, route: view, origin, preview, status: '', active: 0, mapFailed: false,
        arrived: !this.steps.length, focusStep: 'step-0' });
    } catch (error) {
      if (id !== this.requestId) return;
      this.setData({ busy: false, status: (this.data.route ? '仍显示原路线。' : '') + error.message });
    }
  },

  toggleFollow() {
    if (this.followId) return this.stopFollowing();
    if (!this.steps?.length || this.data.busy || this.data.preview || this.data.arrived) return;
    const id = this.followId = {};
    const fail = () => {
      if (id !== this.followId) return;
      this.followId = null;
      this.setData({ following: false, notice: '当前无法连续定位，可点「重新定位」更新路线。' });
    };
    if (!wx.startLocationUpdate || !wx.onLocationChange || !wx.offLocationChange || !wx.stopLocationUpdate) return fail();
    this.overview();
    this.setData({ following: true, notice: '正在开启位置跟随…' });
    try {
      wx.startLocationUpdate({
        type: 'gcj02', fail,
        success: () => {
          if (id !== this.followId) {
            if (!this.followId) wx.stopLocationUpdate({});
            return;
          }
          const following = '正按当前位置更新' + this.data.modeLabel + '指引';
          this.setData({ notice: following });
          this.listener = fix => {
            if (id !== this.followId) return;
            const { uncertain, offRoute, arrived, active } = progressAt(fix, this.destination, this.steps);
            if (arrived) {
              this.stopFollowing();
              this.setData({ arrived: true });
              return;
            }
            if (this.viaSteps && active >= this.viaSteps) this.passedGate = true;
            const notice = uncertain ? '定位精度较低，请核对当前位置。' :
              offRoute ? '已偏离路线，请点「重新定位」重新规划。' : following;
            if (active != null && (active !== this.data.active || this.data.focusStep !== 'step-' + active)) {
              this.setData({ active, focusStep: 'step-' + active });
            }
            if (notice !== this.data.notice) this.setData({ notice, offRoute: Boolean(offRoute) });
          };
          wx.onLocationChange(this.listener);
        },
      });
    } catch { fail(); }
  },

  stopFollowing() {
    if (!this.followId) return;
    this.followId = null;
    if (this.listener) {
      wx.offLocationChange(this.listener);
      wx.stopLocationUpdate({});
      this.listener = null;
    }
    this.setData({ following: false, notice: '', offRoute: false });
  },

  chooseStep(event) {
    const index = event.currentTarget.dataset.index;
    if (!this.steps?.[index] || this.data.following || this.data.arrived) return;
    this.fitMap = false;
    this.setData({ active: index, focusStep: '' });
    if (!this.data.mapFailed) wx.createMapContext?.('walk-map', this)?.includePoints?.({
      points: this.steps[index].points, padding: [45, 45, 45, 45],
    });
  },

  onMapUpdated() {
    if (!this.fitMap) return;
    this.fitMap = false;
    this.overview();
  },

  overview() {
    if (this.data.route) wx.createMapContext?.('walk-map', this)?.includePoints?.({
      points: this.data.route.bounds, padding: [35, 35, 35, 35],
    });
  },

  onMapError() { this.setData({ mapFailed: true }); },
  settings() { wx.openSetting({ success: result => { if (result.authSetting?.['scope.userLocation']) this.locate(); } }); },

  openMap() {
    if (this.destination) wx.openLocation({ ...this.destination, address: this.data.address,
      fail: () => this.setData({ status: '微信地图未打开，请返回查看地点说明。' }) });
  },

  onHide() {
    this.stopFollowing();
    this.farOrigin = null;
    this.requestId = null;
    if (this.data.busy || this.data.far) this.setData({ busy: false, far: false, status: '请重新定位以更新路线。' });
  },

  onUnload() {
    this.onHide();
    this.steps = null;
    this.reference = null;
    this.destination = null;
  },
});
