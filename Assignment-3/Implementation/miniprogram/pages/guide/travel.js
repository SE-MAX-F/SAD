const { journey, readiness } = require('../../domain/journey');
const { guideView } = require('../../domain/presentation');
const { samePlan } = require('../../domain/replan');
const { queryState } = require('../../state/query');
const { queryService } = require('../../services/query');

function compare(previous, next) {
  const old = previous.selection.candidate.itinerary;
  const plan = next.selection.candidate.itinerary;
  const before = journey(previous).first;
  const trip = journey(next);
  const after = trip.first;
  const delta = (Date.parse(plan.arrive_at) - Date.parse(old.arrive_at)) / 60000;
  const price = old.fare_complete && plan.fare_complete ? (plan.total_fare_fen - old.total_fare_fen) / 100 : null;
  const sameDay = plan.arrive_at.slice(0, 10) === old.arrive_at.slice(0, 10);
  const guide = guideView(next);
  const risk = readiness(trip, trip.startAt);
  return {
    line: (after?.station ? after.accessDetails.modeLabel + '至昌吉东路 → ' : '') +
      trip.rows.filter(r => r.ride).map(r => r.line).join(' → '),
    departure: after ? after.start + ' 发车' : trip.start + ' 出发',
    place: before?.fromId && before.fromId === after?.fromId ? '上车点不变 · ' + after.stop : after?.stop || '',
    arrival: sameDay ? guide.arrival : guide.arrivalFull,
    difference: !sameDay ? '' : !delta ? '到达时间不变' :
      '比原计划' + (delta > 0 ? '晚 ' : '早 ') + Math.ceil(Math.abs(delta)) + ' 分钟到达',
    fare: price == null ? guide.fare : !price ? '费用不变' : (price > 0 ? '多花 ' : '节省 ') + Math.abs(price) + ' 元',
    reservation: trip.reservation?.status === 'required' ?
      '需提前预约 · ' + (trip.reservation.channel || '请核对原公告') : guide.reservationNote,
    ready: risk?.title || '', tight: trip.deadlineTight,
    same: samePlan(previous, next),
  };
}

function stopClock(page) {
  if (page.timer) clearInterval(page.timer);
  page.timer = null;
}

module.exports = {
  updateClock() {
    stopClock(this);
    const refresh = () => {
      const risk = readiness(this.data.trip, Date.now());
      if (risk && JSON.stringify(risk) !== JSON.stringify(this.data.risk)) this.setData({ risk });
    };
    refresh();
    if (this.data.trip?.first && Number.isFinite(this.data.trip.first.at)) {
      this.timer = setInterval(refresh, 15000);
      this.timer?.unref?.();
    }
  },

  stopClock() {
    stopClock(this);
  },

  onHide() {
    stopClock(this);
    this.cancelTripChange();
    this.calculation = null;
    this.preview = null;
    if (this.data.calculating || this.data.change) this.setData({ calculating: false, change: null });
  },

  showSheet(event) {
    this.setData({ panel: event.currentTarget.dataset.panel || '', showRefs: false });
  },

  closeSheet() {
    this.cancelTripChange();
    this.setData({ panel: '' });
  },

  mapFailed() {
    this.setData({ hideMap: true });
  },

  switchPlan(event) {
    const { trip } = this.data;
    const id = event.currentTarget.dataset.id;
    if (!trip.tabs.some(t => t.id === id && !t.active) || !queryState.select(id)) return;
    this.refreshDetails();
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },

  toggleStops(event) {
    const { trip } = this.data;
    const index = Number(event.currentTarget.dataset.index);
    if (!trip.rows.some(row => row.index === index && row.stops?.length)) return;
    this.setData({ expanded: { ...this.data.expanded, [index]: !this.data.expanded[index] } });
  },

  cancelChange() {
    this.calculation = null;
    this.preview = null;
    this.setData({ calculating: false, change: null, changeMessage: '' });
  },

  async calculateNow(event) {
    if (this.data.calculating) return;
    const confirm = event?.currentTarget?.dataset?.action === 'confirm';
    const base = queryState.read();
    const expected = this.preview;
    if (!base?.selection || (confirm && !expected)) return;
    const operation = {};
    this.calculation = operation;
    const active = () => this.calculation === operation && base === queryState.read();
    this.setData({ calculating: true, changeMessage: '' });
    try {
      const { request, error } = queryState.prepareNow();
      if (error) throw new Error(error);
      const response = await queryService().query(request);
      if (!active()) return;
      const result = queryState.previewNow(base, request, response);
      if (result.error || !result.context) throw new Error(result.error || '未取得新的乘车方案。');
      const next = result.context;
      // 二次核查时只采纳用户看过的班次，价格、版本或车次变了就重新展示。
      if (confirm && samePlan(expected, next)) {
        if (!queryState.adoptNow(base, next)) throw new Error('查询条件已变化，请重新计算。');
        this.refreshDetails();
        wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
        wx.showToast?.({ title: '已更新行程', icon: 'success' });
        return;
      }
      this.preview = next;
      this.setData({ change: compare(base, next),
        changeMessage: confirm ? '班次或费用已有变化，请核对后再确认。' : '' });
    } catch (err) {
      if (!active()) return;
      this.preview = null;
      this.setData({ change: null, changeMessage: (err.message || '重新计算失败。') + ' 已保留原行程。' });
    } finally {
      if (active()) this.setData({ calculating: false });
    }
  },
};
