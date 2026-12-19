const { places, selectedPlace, activeLocation } = require('../../domain/conditions');
const { queryState } = require('../../state/query');

const preferences = [
  ['duration_s', '最早到达'],
  ['travel_s', '耗时最短'],
  ['walk_distance_m', '少步行'],
  ['transfer_count', '少换乘'],
  ['total_fare_fen', '费用最低'],
];
const destinations = [
  { id: 'CAMPUS-SP', name: '四平路校区', art: 'siping' },
  { id: 'HUB-HQ-RAIL', name: '虹桥火车站', art: 'hongqiao' },
];
const findPlace = id => places.findIndex(place => place.place_id === id);

// 地点互换只提供已有的返向方案，不能把课表限制套到相反方向。
function canSwap(form) {
  return !Object.keys(form.courseSources).length && !form.courseLowerBound &&
    places[form.destinationIndex]?.place_id === 'CAMPUS-JD' &&
    destinations.some(item => item.id === places[form.originIndex]?.place_id);
}

// 顶栏随微信胶囊的位置调整，避免标题压到状态栏。
function navigationMetrics() {
  const rect = wx.getMenuButtonBoundingClientRect?.();
  const top = rect?.top || (wx.getWindowInfo?.().statusBarHeight || 20) + 6;
  return { menuTop: top, menuHeight: rect?.height || 32 };
}

function formLabels(form) {
  const origin = selectedPlace(form, 'origin');
  const selected = form.preferences.length ? form.preferences : form.preferenceNotes;
  const options = preferences.map(([key, label]) => ({ key, label, order: selected.indexOf(key) + 1 }));
  const first = options.find(item => item.order === 1);
  return {
    originLabel: activeLocation(form) ? '我的位置' : origin?.name.replace(/^同济大学|^上海(?=虹桥)/, '') || '选择出发地',
    lowerBoundLabel: form.courseLowerBound?.slice(0, 16).replace('T', ' ') || '',
    canSwap: canSwap(form),
    preferenceOptions: options,
    preferenceLabel: selected.length > 1 ? '偏好 (' + selected.length + ')' : first?.label || '偏好',
  };
}

const homeActions = {
  showView(view) {
    if (this.data.parsing || this.data.opening || this.data.timeChoice || this.data.courseChoice) return;
    if (view !== 'home' && (this.data.reviewPlaceFields.length || this.data.question || this.data.voiceState !== 'idle')) this.reviseNatural();
    this.placeSearchOperation = null;
    this.setData({ homeView: view, sheet: '', typing: false, error: '' });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
  openView(event) {
    const view = event.currentTarget.dataset.view;
    if (this.data.courseBusy || this.data.opening || this.data.parsing) return;
    this.setData({ fromSchedule: false, importNote: '' });
    if (view === 'schedule' || (view === 'course' && this.data.courses.length && !this.data.days.length)) {
      return this.openSchedule();
    }
    this.showView(view);
    if (view === 'shuttle') {
      if (!this.allTrips || this.data.shuttleError) return this.loadTimetable();
      this.updateShuttleDay();
    }
  },
  async refreshShuttle() {
    if (this.data.shuttleRefreshing) return;
    this.setData({ shuttleRefreshing: true });
    try {
      await this.loadTimetable();
    } finally {
      this.setData({ shuttleRefreshing: false });
    }
  },
  openManual() {
    this.cancelNatural();
    this.showView('manual');
  },
  openSheet(event) {
    if (this.data.parsing || this.data.opening || this.data.courseBusy) return;
    this.setData({ sheet: event.currentTarget.dataset.sheet, typing: false });
  },
  closeSheet() {
    this.placeSearchOperation = null;
    if (this.data.sheet === 'lesson') this.setData({ editRow: null });
    const setting = ['identity', 'preferences'].includes(this.data.sheet);
    this.setData({ sheet: '' });
    if (setting && this.data.homeView === 'course' && this.data.targetIndex && !this.data.coursePreview &&
        !this.data.officialCourseMissing.length && !this.data.courseError && !this.data.courseBusy) {
      return this.buildCoursePreview();
    }
  },
  pickOrigin(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (!this.data.placeOptions.some(item => item.index === index)) return;
    this.skipAutoLocation = index === -1;
    if (this.data.form.originIndex !== index || this.data.form.originPoint || this.data.usingLocation) this.edit({ originIndex: index });
    this.closeSheet();
  },
  swapPlaces() {
    const form = queryState.readForm();
    if (this.data.opening || !canSwap(form)) return;
    this.edit({ originIndex: form.destinationIndex, destinationIndex: form.originIndex });
  },
  toggleDeadline() {
    this.setData({ showDeadline: !this.data.showDeadline });
  },
  setTyping(event) {
    this.setData({ typing: event.type === 'focus' });
  },
  chooseDestination(event) {
    if (this.data.parsing || this.data.opening || this.data.timeChoice || this.data.courseChoice) return;
    const { id } = event.currentTarget.dataset;
    const destinationIndex = findPlace(id);
    if (destinationIndex < 0 || !destinations.some(item => item.id === id)) return;
    const { form } = this.data;
    const changed = form.destinationIndex !== destinationIndex;
    if (changed && form.courseSources.destination) {
      const revision = queryState.readRevision();
      wx.showModal({
        title: '更换课表目的地？',
        content: '新建查询会清除本次出行条件，已导入的课表仍可使用。',
        confirmText: '新建查询',
        success: ({ confirm }) => {
          if (!confirm || revision !== queryState.readRevision()) return;
          this.newQuery();
          this.edit({ originIndex: findPlace('CAMPUS-JD'), destinationIndex });
          this.showView('manual');
        },
      });
      return;
    }
    // 只为快捷入口补入已收录的嘉定起点，填写后仍需用户确认。保留原有日期、身份和课表约束。
    const patch = {};
    if (changed) patch.destinationIndex = destinationIndex;
    if (!selectedPlace(form, 'origin') || selectedPlace(form, 'origin').place_id === 'O') patch.originIndex = findPlace('CAMPUS-JD');
    if (Object.keys(patch).length) this.edit(patch);
    this.openManual();
  },
};

module.exports = { destinations, navigationMetrics, formLabels, homeActions };
