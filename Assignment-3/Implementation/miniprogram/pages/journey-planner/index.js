const { places, scheduledTime } = require('../../domain/conditions');
const { requestJson } = require('../../services/http');
const config = require('../../config/runtime');

const campuses = places.filter(({ place_id }) => ['CAMPUS-JD', 'CAMPUS-SP'].includes(place_id));
const nowInShanghai = () => new Date(Date.now() + 8 * 3600000).toISOString();

Page({
  data: {
    origin: null, destination: null, opening: false, error: '',
    searchField: '', keyword: '', matches: [], searching: false, searchMessage: '',
    departureMode: 'now', departDate: '', departTime: '', deadlineEnabled: false, arrivalDate: '', arrivalTime: '',
    identityOptions: ['请选择身份', '学生', '教职工'], identityIndex: 0,
    campuses,
  },

  onLoad() {
    const local = nowInShanghai();
    this.setData({ departDate: local.slice(0, 10), departTime: local.slice(11, 16), arrivalDate: local.slice(0, 10) });
  },

  onUnload() {
    this.placeSearch = null;
  },

  pickCampus(event) {
    const { field, index } = event.currentTarget.dataset;
    const point = campuses[Number(index)];
    if (!point || !['origin', 'destination'].includes(field)) return;
    this.applyPoint(field, point);
  },

  applyPoint(field, point) {
    this.closeSearch();
    this.setData({ [field]: point, error: '' });
  },

  openSearch(event) {
    const { field } = event.currentTarget.dataset;
    if (!['origin', 'destination'].includes(field)) return;
    this.placeSearch = null;
    this.setData({ searchField: field, keyword: '', matches: [], searching: false, searchMessage: '' });
  },

  closeSearch() {
    this.placeSearch = null;
    this.setData({ searchField: '', matches: [], searching: false, searchMessage: '' });
  },

  changeKeyword(event) {
    this.placeSearch = null;
    this.setData({ keyword: event.detail.value, matches: [], searching: false, searchMessage: '' });
  },

  async searchPlaces() {
    if (!this.data.searchField || this.data.searching) return;
    const term = this.data.keyword.trim();
    if (term.length < 2) {
      this.setData({ searchMessage: '请输入至少两个字。' });
      return;
    }
    const request = {};
    this.placeSearch = request;
    this.setData({ searching: true, matches: [], searchMessage: '' });
    try {
      const { places } = await requestJson(wx, config, '/api/v1/journey-places?q=' + encodeURIComponent(term));
      if (request !== this.placeSearch) return;
      this.setData({ matches: places, searchMessage: places.length ? '' : '未找到地点，请换个名称或补充区名。' });
    } catch (error) {
      if (request === this.placeSearch) this.setData({ searchMessage: error.message });
    } finally {
      if (request === this.placeSearch) {
        this.placeSearch = null;
        this.setData({ searching: false });
      }
    }
  },

  pickSearchResult(event) {
    const place = this.data.matches[Number(event.currentTarget.dataset.index)];
    if (!this.data.searchField || !place) return;
    const { id, address, ...point } = place;
    this.applyPoint(this.data.searchField, point);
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
    if (this.data.opening || this.data.searchField) return;
    if (!destination) {
      this.setData({ error: '请先选择目的地。' });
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
