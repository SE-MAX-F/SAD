const { queryState } = require('../../state/query');
const { journeyGuide } = require('../../domain/journey-guide');
const { openPoint } = require('../guide/boarding');
const travel = require('../guide/travel');

Page({
  data: {
    isJourney: true, guide: null, trip: null, expanded: {}, panel: '', risk: null,
    hideMap: false, mapError: '', openingMap: false,
  },

  onShow() {
    const selection = queryState.readJourneySelection();
    if (!selection) {
      this.selection = null;
      this.setData({ guide: null, trip: null });
      return;
    }
    if (this.selection !== selection) {
      this.selection = selection;
      this.setData({ ...journeyGuide(selection), expanded: {}, panel: '', hideMap: false,
        mapError: '', openingMap: false, risk: null });
    }
    this.updateClock();
  },

  onHide: travel.stopClock,
  onUnload: travel.stopClock,
  updateClock: travel.updateClock,
  toggleStops: travel.toggleStops,
  mapFailed: travel.mapFailed,
  showSheet: travel.showSheet,
  closeSheet() { this.setData({ panel: '' }); },

  switchPlan(event) {
    const selection = queryState.readJourneySelection();
    if (!selection || selection !== this.selection || this.data.openingMap) return;
    const plan = selection.plans.find(item => item.id === event.currentTarget.dataset.id);
    if (!plan || plan === selection.plan) return;
    queryState.selectJourney(plan, selection.plans);
    this.onShow();
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },

  async openBoardingMap(event) {
    const selection = queryState.readJourneySelection();
    if (!selection || selection !== this.selection || this.data.openingMap) return;
    const { walk, nav, step } = event.currentTarget.dataset;
    const navigation = nav || (walk && 'walk');
    const { first, rows } = this.data.trip;
    const row = rows.find(item => item.index === step && item.ride);
    if (!row || (navigation && (!first || step !== first.index || (first.mode === 'cycle') !== (navigation === 'cycle') || this.data.risk?.missed || this.data.risk?.history))) return;
    const point = step === first.index ? { name: first.stop, address: first.address, coordinates: first.coords }
      : { name: row.point?.name, coordinates: row.point };
    this.setData({ openingMap: true, mapError: '' });
    try {
      await openPoint(point, selection.context.request.conditions.origin, navigation);
    } catch {
      if (selection === this.selection) this.setData({ mapError: '未能打开，请重试或查看文字攻略。' });
    } finally {
      if (selection === this.selection) this.setData({ openingMap: false });
    }
  },

  back() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/query/index' }) });
  },
});
