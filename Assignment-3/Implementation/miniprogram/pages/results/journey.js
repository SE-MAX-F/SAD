const config = require('../../config/runtime');
const { requestJson } = require('../../services/http');
const { durationLabel, timeParts, lineInfo } = require('../../domain/comparison');
const { queryState } = require('../../state/query');

const sections = [
  { kind: 'shuttle', title: '同济校车接驳', source: '学校班次 · 高德接驳' },
  { kind: 'public', title: '公交 / 地铁', source: '高德地图' },
];

const displayTime = value => value?.slice(0, 16).replace('T', ' ');

const metroHexColors = {
  'metro-1': '#e4002b', 'metro-2': '#4d8400', 'metro-3': '#d4a800', 'metro-4': '#5f259f',
  'metro-5': '#944da8', 'metro-6': '#d71671', 'metro-7': '#e85d00', 'metro-8': '#0095d9',
  'metro-9': '#4ca3d8', 'metro-10': '#9b6bb3', 'metro-11': '#922034', 'metro-12': '#007a53',
  'metro-13': '#d965a8', 'metro-14': '#777700', 'metro-15': '#8f7a58', 'metro-16': '#1e9e7e',
  'metro-17': '#b57970', 'metro-18': '#b97a33',
};

function buildTimeline(plan, request, departureAt) {
  const originName = request?.conditions?.origin?.name || '出发地';
  const destinationName = request?.conditions?.destination?.name || '目的地';
  const startClock = plan.leave_at ? plan.leave_at.slice(11, 16) : (departureAt?.slice(11, 16) || '');
  const steps = (plan.legs || []).map((leg, idx) => {
    if (leg.kind === '乘车') {
      const info = lineInfo(leg.title || '');
      const color = info.kind === 'metro' ? (metroHexColors[info.color] || '#415676') : '#1554e8';
      return {
        key: `leg-${idx}`,
        isRide: true,
        isMetro: info.kind === 'metro',
        color,
        lineName: info.name || leg.title || '乘车',
        from: leg.from || plan.boarding || '上车点',
        to: leg.to || plan.alighting || '下车点',
        time: leg.time || '',
        point: leg.point || null,
      };
    }
    if (leg.kind === '候车') {
      return { key: `leg-${idx}`, isWait: true, label: leg.title || '候车', point: leg.point || null };
    }
    const dist = leg.distance_m != null
      ? (leg.distance_m >= 1000 ? `${(leg.distance_m / 1000).toFixed(1)} 公里` : `${leg.distance_m} 米`) : '';
    return {
      key: `leg-${idx}`,
      isWalk: true,
      label: [leg.kind || '步行', leg.to ? `→ ${leg.to}` : '', dist].filter(Boolean).join(' · '),
      point: leg.point || null,
    };
  });
  return { originName, destinationName, startClock, arrivalClock: plan.arrive_at?.slice(11, 16) || '', steps };
}

function journeyInput({ conditions, interaction_context: context }) {
  const { origin, destination, departure_at, latest_arrival_at, identity_category, preferences } = conditions;
  const now = context?.departure_intent === 'now';
  return {
    origin, destination, departure_mode: now ? 'now' : 'scheduled',
    ...(!now && departure_at ? { departure_at } : {}),
    ...(latest_arrival_at ? { latest_arrival_at } : {}),
    identity_category: identity_category ?? null, preferences: preferences ?? [],
  };
}

function shuttleTiming(plan, departure) {
  const { shuttle_timing: timing, board_by: boardBy, leave_at: leaveAt } = plan;
  const day = departure.slice(0, 10);
  const phases = timing ? [
    { label: timing.access?.mode === 'transit' ? '上车前公交／地铁' : '步行到上车点', seconds: timing.access?.duration_s },
    { label: '候车', seconds: timing.wait_s },
    { label: '乘坐校车', seconds: timing.ride_s },
    { label: timing.egress?.mode === 'transit' ? '下车后公交／地铁' : '下车后步行', seconds: timing.egress?.duration_s },
  ] : [];
  return {
    leaveAtTime: leaveAt ? (leaveAt.slice(0, 10) === day ? leaveAt.slice(11, 16) : displayTime(leaveAt)) : '',
    boardingDeadline: boardBy ? (boardBy.slice(0, 10) === day ? boardBy.slice(11, 16) : displayTime(boardBy)) : '',
    shuttleRideDuration: durationLabel(timing?.ride_s),
    phases: phases.filter(phase => Number.isFinite(phase.seconds) && phase.seconds >= 0)
      .map(phase => ({ label: phase.label, duration: durationLabel(phase.seconds, false) })),
  };
}

function sectionAdvantage(plans, shuttle) {
  if (!plans.length) return '';
  if (plans.length === 1) return shuttle ? '优先推荐校车方案' : '当前最优方案';
  const [first, next] = plans;
  const saved = Number.isFinite(next.duration_s) && Number.isFinite(first.duration_s) ? next.duration_s - first.duration_s : 0;
  if (saved >= 60) return `比下一方案少用 ${durationLabel(saved)}`;
  if (first.fare_yuan != null && next.fare_yuan != null && first.fare_yuan < next.fare_yuan) return '票价更低';
  return '综合排序最优';
}

async function compare(request, { shuttleTypes } = {}) {
  const result = await requestJson(wx, config, '/api/v1/journey-comparison', 'POST', {
    ...journeyInput(request), ...(shuttleTypes ? { shuttle_only: true, shuttle_types: shuttleTypes } : {}),
  });
  if (typeof result?.departure_at !== 'string' || !Array.isArray(result.groups)) {
    throw new Error('服务返回的方案格式有误，请重试。');
  }
  return {
    departure: displayTime(result.departure_at),
    sections: sections.filter(section => !shuttleTypes || section.kind === 'shuttle').map(section => {
      const group = result.groups.find(item => item.kind === section.kind);
      if (!Array.isArray(group?.plans)) throw new Error('服务返回的方案格式有误，请重试。');
      const shuttle = section.kind === 'shuttle';
      const advantageText = sectionAdvantage(group.plans, shuttle);
      return {
        ...section, ...group, plans: group.plans.map((plan, index) => {
          const legs = plan.legs.map((leg, stepIndex) => ({ ...leg, index: stepIndex }));
          const rideLegs = legs.filter(leg => leg.kind === '乘车' && leg.title);
          const lines = rideLegs.map(leg => ({ ...lineInfo(leg.title), step: leg.index }));
          const reservationText = plan.reservation || '';
          const reservationBadge = /提前预约|须预约/.test(reservationText) ? '需提前预约'
            : /无需预约|免预约/.test(reservationText) ? '免预约'
              : /预约/.test(reservationText) ? '需提前预约' : '';
          const walkText = plan.walk_distance_m == null ? ''
            : plan.walk_distance_m >= 1000 ? `${(plan.walk_distance_m / 1000).toFixed(1)} 公里` : `${plan.walk_distance_m} 米`;
          const transferCount = Math.max(0, lines.length - 1);
          const allMetro = lines.length > 0 && lines.every(l => l.kind === 'metro');
          const hasMetro = lines.some(l => l.kind === 'metro');
          const modeTag = !lines.length ? '公共交通'
            : allMetro ? (transferCount > 0 ? '地铁换乘' : '地铁直达')
              : hasMetro ? '公交地铁联程' : (transferCount > 0 ? '公交换乘' : '公交直达');
          const transferStops = rideLegs.length > 1
            ? [...new Set(rideLegs.slice(0, -1).map(l => l.to).filter(Boolean))] : [];
          const transferHint = transferStops.length ? `在 ${transferStops.join('、')} 换乘` : '';
          const boardingStop = rideLegs[0]?.from || '';
          const alightingStop = rideLegs.at(-1)?.to || '';
          const timing = shuttle ? shuttleTiming(plan, result.departure_at) : {};
          return {
            ...plan,
            recommended: index === 0,
            advantageText: index === 0 ? advantageText : '',
            reservationBadge,
            walkText,
            transferText: lines.length ? (transferCount === 0 ? '无需换乘' : `换乘 ${transferCount} 次`) : '',
            modeTag,
            transferHint,
            boardingStop,
            alightingStop,
            lines,
            durationParts: timeParts(plan.duration_s),
            ...timing,
            timeline: buildTimeline(plan, request, result.departure_at),
            arrivalDay: plan.arrive_at.slice(0, 10) === result.departure_at.slice(0, 10) ? '' : plan.arrive_at.slice(0, 10),
            arrivalTime: plan.arrive_at.slice(11, 16),
            legs,
          };
        }),
      };
    }),
  };
}

function journeyView(context) {
  const { conditions } = context.request;
  const { departure, sections: groups } = context.journey || {};
  return {
    origin: conditions.origin.name, destination: conditions.destination.name,
    departure: departure || displayTime(conditions.departure_at) || '',
    deadline: displayTime(conditions.latest_arrival_at) || '',
    earliest: conditions.departure_mode === 'earliest',
    luggage: conditions.luggage || '',
    identity: { student: '学生', staff: '教职工' }[conditions.identity_category] || '',
    sections: groups || sections, loading: context.status === 'loading', error: context.error || '',
  };
}

const journeyActions = {
  toggleJourney(event) {
    const { id } = event.currentTarget.dataset;
    const allPlans = [
      ...(this.data.journey?.sections || []).flatMap(section => section.plans || []),
      ...(this.data.campusShuttles?.plans || []),
    ];
    const plan = allPlans.find(item => item.id === id) || null;
    if (plan) queryState.selectJourney(plan);
    this.setData({ openJourneyId: id });
    if (plan) {
      wx.navigateTo?.({ url: '/pages/journey-guide/index' });
    }
  },

  showJourneyPoint(event) {
    const { point } = event.currentTarget.dataset;
    wx.openLocation({
      name: point.name, latitude: point.latitude, longitude: point.longitude,
      fail: () => wx.showToast({ title: '暂时无法打开地图', icon: 'none' }),
    });
  },
};

module.exports = { compare, journeyView, journeyActions };
