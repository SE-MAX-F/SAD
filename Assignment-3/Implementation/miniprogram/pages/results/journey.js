const config = require('../../config/runtime');
const { requestJson } = require('../../services/http');
const { bikeFareNote, durationLabel, timeParts, lineInfo, comparisonHeader, rankingDetails } = require('../../domain/comparison');
const { preferenceLabels } = require('../../domain/conditions');
const { displayTravelSeconds, showConditions } = require('../../domain/presentation');
const { queryState } = require('../../state/query');

const sections = [
  { kind: 'shuttle', title: '同济校车接驳', source: '学校班次 · 高德接驳' },
  { kind: 'public', title: '公交 / 地铁', source: '高德地图' },
];

const displayTime = value => value?.slice(0, 16).replace('T', ' ');
const distanceText = meters => !Number.isFinite(meters) ? '' :
  meters >= 1000 ? (meters / 1000).toFixed(1) + ' 公里' : meters + ' 米';
const originLabel = point => point?.selection_source === 'authorized_location' ? '我的位置' : point?.name;

const metroHexColors = {
  'metro-1': '#e4002b', 'metro-2': '#4d8400', 'metro-3': '#d4a800', 'metro-4': '#5f259f',
  'metro-5': '#944da8', 'metro-6': '#d71671', 'metro-7': '#e85d00', 'metro-8': '#0095d9',
  'metro-9': '#4ca3d8', 'metro-10': '#9b6bb3', 'metro-11': '#922034', 'metro-12': '#007a53',
  'metro-13': '#d965a8', 'metro-14': '#777700', 'metro-15': '#8f7a58', 'metro-16': '#1e9e7e',
  'metro-17': '#b57970', 'metro-18': '#b97a33',
};

function buildTimeline(plan, request, departureAt) {
  const originName = originLabel(request?.conditions?.origin) || '出发地';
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
    const dist = distanceText(leg.distance_m);
    if (leg.kind === '骑行') {
      return { key: 'leg-' + idx, isCycle: true, point: leg.point,
        label: '经' + leg.via + '骑行至' + leg.to + ' · ' + dist + ' · 约 ' + durationLabel(leg.duration_s) };
    }
    if (leg.kind === '停车') {
      return { key: 'leg-' + idx, isWait: true, label: '停车预留 ' + durationLabel(leg.duration_s) };
    }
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

async function compare(request, { shuttleTypes } = {}) {
  const result = await requestJson(wx, config, '/api/v1/journey-comparison', 'POST', {
    ...journeyInput(request), ...(shuttleTypes ? { shuttle_only: true, shuttle_types: shuttleTypes } : {}),
  });
  if (typeof result?.departure_at !== 'string' || !Array.isArray(result.groups)) {
    throw new Error('服务返回的方案格式有误，请重试。');
  }
  return {
    comparison: result.comparison,
    resultId: result.comparison?.result_id || request.query_id,
    departureAt: result.departure_at,
    departure: displayTime(result.departure_at),
    sections: sections.filter(section => !shuttleTypes || section.kind === 'shuttle').map(section => {
      const group = result.groups.find(item => item.kind === section.kind);
      if (!Array.isArray(group?.plans)) throw new Error('服务返回的方案格式有误，请重试。');
      const shuttle = section.kind === 'shuttle';
      return {
        ...section, ...group, plans: group.plans.map(plan => {
          const legs = plan.legs.map((leg, stepIndex) => ({ ...leg, index: stepIndex }));
          const rideLegs = legs.filter(leg => leg.kind === '乘车' && leg.title);
          const lines = rideLegs.map(leg => ({ ...lineInfo(leg.title), step: leg.index }));
          const reservationBadge = plan.reservation_state === 'required' ? '需提前预约'
            : plan.reservation_state === 'not_required' ? '免预约' : '';
          const walkText = distanceText(plan.walk_distance_m);
          const cycle = legs.find(leg => leg.kind === '骑行');
          const parking = legs.find(leg => leg.kind === '停车');
          const walkingToStation = !shuttle && !cycle && legs[0]?.kind === '步行' &&
            /^昌吉东路(?:站)?$/.test(rideLegs[0]?.from) && lines[0]?.kind === 'metro';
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
          const displaySeconds = displayTravelSeconds(plan.duration_s, plan.leave_at || result.departure_at, plan.arrive_at);
          const timing = shuttle ? shuttleTiming(plan, result.departure_at) : {};
          return {
            ...plan,
            approach: cycle ? { mode: 'cycle', text: '骑行 ' + distanceText(cycle.distance_m) }
              : walkingToStation ? { mode: 'walk', text: '步行 ' + distanceText(legs[0].distance_m) } : null,
            cycleHint: cycle ? '骑行约 ' + durationLabel(cycle.duration_s) +
              (parking ? ' · 停车 ' + durationLabel(parking.duration_s) : '') : '',
            reservationBadge,
            walkText,
            transferText: lines.length ? (transferCount === 0 ? '无需换乘' : `换乘 ${transferCount} 次`) : '',
            modeTag,
            transferHint,
            boardingStop,
            alightingStop,
            lines,
            displaySeconds, durationParts: timeParts(displaySeconds),
            ...timing,
            timeline: buildTimeline(plan, request, result.departure_at),
            arrivalDay: plan.arrive_at.slice(0, 10) === result.departure_at.slice(0, 10) ? '' : plan.arrive_at.slice(0, 10),
            arrivalTime: plan.arrive_at.slice(11, 16),
            legs,
            card: {
              id: plan.id, journey: true, title: plan.title, arrival: plan.arrive_at.slice(11, 16),
              departureText: shuttle && plan.shuttle_at ? plan.shuttle_at + ' 发车' : '',
              departure: plan.shuttle_at || '', reservation: reservationBadge,
              boardingName: shuttle ? plan.boarding : boardingStop,
              alightingName: !shuttle && alightingStop !== boardingStop ? alightingStop : '',
              rideDurationText: timing.shuttleRideDuration || '',
              walkText: walkText || '步行距离未知', transfers: transferCount + ' 次',
              fare: Number.isFinite(plan.fare_yuan) ? (cycle ? '票价 ' : '') + plan.fare_yuan + ' 元' : '总费用未知',
              fareDetails: cycle ? bikeFareNote : plan.fare_text || '',
              fareSubtotal: plan.fare_yuan == null && Number.isFinite(plan.known_fare_subtotal_fen)
                ? '已知小计 ' + plan.known_fare_subtotal_fen / 100 + ' 元' : '',
              access: parking ? { parkingS: parking.duration_s } : null,
              deadlineTight: plan.arrive_at === request.conditions.latest_arrival_at?.slice(0, 16),
            },
          };
        }),
      };
    }),
  };
}

function journeyCard(plan) {
  const { arrivalDay, durationParts, lines, approach, leaveAtTime, transferHint } = plan;
  return { ...plan.card, arrivalDay, durationParts, lines, approach, leaveAtTime: leaveAtTime || '', transferHint };
}

function journeyComparisonView(context) {
  const { journey, request, status } = context;
  const conditions = { ...request.conditions, departure_at: journey?.departureAt || request.conditions.departure_at };
  const base = { ...showConditions(context), locatedAccess: conditions.origin.selection_source === 'authorized_location' };
  const view = { ...base, ...comparisonHeader(conditions, base), plans: [], issues: [] };
  if (status === 'loading') return { ...view, status, title: '正在查询…' };
  if (!journey) return { ...view, status: 'failed', title: '查询请求失败', detail: context.error, canRetry: true };
  const { comparison, sections, resultId } = journey;
  const all = sections.flatMap(section => section.plans);
  const chooseIdentity = sections.some(section => section.state === 'needs_identity');
  const notices = sections.filter(s => s.state !== 'needs_identity' && s.message)
    .map(s => ({ kind: s.kind, title: s.title, message: s.message, retry: ['unavailable', 'results'].includes(s.state) }));
  if (!all.length) return { ...view, resultId, chooseIdentity, notices, status: 'no_match',
    title: '暂无符合条件的方案', detail: chooseIdentity ? '选择乘车身份，再查询校园班车。' : '' };
  const ranking = comparison?.sort_views?.[context.sortKey]?.ranking || comparison?.ranking;
  const byId = new Map(all.map(plan => [plan.id, plan]));
  const ordered = ranking ? ranking.ranked.concat(ranking.unranked).map(id => byId.get(id)) : all;
  const plans = ordered.map(plan => ({ ...journeyCard(plan), unranked: Boolean(ranking?.unranked.includes(plan.id)) }));
  const trips = ordered.map(plan => ({
    duration_s: plan.elapsed_s ?? plan.duration_s, travel_s: plan.duration_s, arrive_at: plan.arrive_at,
    fare_missing: plan.fare_missing,
    walk_distance_m: plan.walk_distance_m, transfer_count: Math.max(0, plan.lines.length - 1),
    total_fare_fen: Number.isFinite(plan.fare_yuan) ? Math.round(plan.fare_yuan * 100) : null,
    fare_complete: Number.isFinite(plan.fare_yuan),
  }));
  return {
    ...view, resultId, chooseIdentity, notices, status: 'results', plans,
    sort: ranking?.preferences_used.map(key => preferenceLabels[key]).join('、') || '',
    ...(ranking ? rankingDetails(plans, trips, comparison, context.sortKey) : {}),
    mapSource: sections.filter(s => s.plans.length).map(s => s.source).join(' · '),
  };
}

function journeyView(context) {
  const { conditions } = context.request;
  const { departure, sections: groups } = context.journey || {};
  return {
    origin: originLabel(conditions.origin), destination: conditions.destination.name,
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
    if (plan) {
      const cards = this.data.journeyMode ? this.data.view.plans : this.data.campusShuttles?.cards;
      const ordered = (cards || allPlans).map(card => allPlans.find(p => p.id === card.id)).filter(Boolean);
      queryState.selectJourney(plan, ordered);
    }
    this.setData({ openJourneyId: id });
    if (plan) {
      wx.navigateTo?.({ url: '/pages/journey-guide/index',
        fail: () => this.setData({ navigationError: '无法打开攻略，请重试。' }) });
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

module.exports = { compare, journeyView, journeyComparisonView, journeyCard, journeyActions };
