const { places, scheduledTime } = require('../../domain/conditions');
const { validCoordinates } = require('../../domain/coordinates');

const campuses = places.filter(({ place_id }) => ['CAMPUS-JD', 'CAMPUS-SP'].includes(place_id));
const nowInShanghai = () => new Date(Date.now() + 8 * 3600000).toISOString();

function locationPoint(point, name) {
  if (!validCoordinates(point?.latitude, point?.longitude)) return null;
  return {
    place_id: null, name, latitude: point.latitude, longitude: point.longitude, coordinate_system: 'GCJ-02',
  };
}

Page({
  data: {
    origin: null, destination: null, locateByDefault: true, locating: false, opening: false, error: '',
    departureMode: 'now', departDate: '', departTime: '', deadlineEnabled: false, arrivalDate: '', arrivalTime: '',
    identityOptions: ['请选择身份', '学生', '教职工'], identityIndex: 0,
    campuses,
  },

  onLoad() {
    const local = nowInShanghai();
    this.setData({ departDate: local.slice(0, 10), departTime: local.slice(11, 16), arrivalDate: local.slice(0, 10) });
    wx.getSetting?.({ success: ({ authSetting }) => {
      if (authSetting['scope.userLocation'] && this.data.locateByDefault) this.locate();
    } });
  },

  locate(continueQuery = false) {
    if (this.data.locating) return;
    const operation = {};
    this.locationOperation = operation;
    this.setData({ locateByDefault: true, locating: true, error: '' });
    const finish = (data) => {
      if (this.locationOperation !== operation || !this.data.locateByDefault) return;
      this.locationOperation = null;
      const origin = locationPoint(data, '当前位置');
      if (!origin) {
        this.setData({ origin: null, locating: false, error: '未取得当前位置。请选起点，或授权后重试定位。' });
        return;
      }
      this.setData({ origin, locating: false });
      if (continueQuery) this.submit();
    };
    wx.getLocation({ type: 'gcj02', success: finish, fail: () => finish(null) });
  },

  onUnload() {
    this.locationOperation = null;
  },

  locateManually() {
    this.locate();
  },

  pickCampus(event) {
    const { field, index } = event.currentTarget.dataset;
    const point = campuses[Number(index)];
    if (!point || !['origin', 'destination'].includes(field)) return;
    this.applyPoint(field, point);
  },

  applyPoint(field, point) {
    if (field === 'origin') this.locationOperation = null;
    this.setData({ [field]: point, error: '', ...(field === 'origin' ? { locateByDefault: false, locating: false } : {}) });
  },

  pickMap(event) {
    const { field } = event.currentTarget.dataset;
    if (!['origin', 'destination'].includes(field)) return;
    wx.chooseLocation({
      success: (point) => {
        const selected = locationPoint(point, point.name || point.address || '地图选点');
        if (selected) this.applyPoint(field, selected);
      },
      fail: (error) => {
        if (!/cancel/i.test(error?.errMsg || '')) this.setData({ error: '地图选点暂不可用，可以选择下方的校区。' });
      },
    });
  },

  setDepartureMode(event) {
    const { mode } = event.currentTarget.dataset;
    if (['now', 'scheduled'].includes(mode)) this.setData({ departureMode: mode, error: '' });
  },

  changeTime(event) {
    const { field } = event.currentTarget.dataset;
    if (['departDate', 'departTime', 'arrivalDate', 'arrivalTime'].includes(field)) {
      this.setData({ [field]: event.detail.value, error: '' });
    }
  },

  changeIdentity(event) {
    this.setData({ identityIndex: Number(event.detail.value), error: '' });
  },

  toggleDeadline(event) {
    this.setData({ deadlineEnabled: event.detail.value, error: '' });
  },

  submit() {
    const { origin, destination, departureMode, departDate, departTime, deadlineEnabled, arrivalDate, arrivalTime, identityIndex } = this.data;
    if (this.data.opening || this.data.locating) return;
    if (!destination) {
      this.setData({ error: '请先选择目的地。' });
      return;
    }
    if (!origin && this.data.locateByDefault) {
      this.locate(true);
      return;
    }
    if (!origin) {
      this.setData({ error: '请选择出发地。' });
      return;
    }
    const departure = departureMode === 'scheduled' ? scheduledTime(departDate, departTime) : undefined;
    const deadline = deadlineEnabled ? scheduledTime(arrivalDate, arrivalTime) : undefined;
    if ((departureMode === 'scheduled' && !departure) || (deadlineEnabled && !deadline)) {
      this.setData({ error: '请选择完整的出发或最晚到达时间。' });
      return;
    }
    const request = {
      origin, destination, departure_mode: departureMode,
      ...(departure ? { departure_at: departure } : {}), ...(deadline ? { latest_arrival_at: deadline } : {}),
      identity_category: [null, 'student', 'staff'][identityIndex] ?? null,
    };
    this.setData({ opening: true, error: '' });
    wx.navigateTo({
      url: '/pages/journey-results/index',
      success: ({ eventChannel }) => eventChannel.emit('journey', request),
      fail: () => this.setData({ error: '无法打开结果，请重试。' }),
      complete: () => this.setData({ opening: false }),
    });
  },
});
