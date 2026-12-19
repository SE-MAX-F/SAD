const { displayTravelSeconds, planDisplay } = require('./presentation');

const schoolShuttleTypes = {
  'P-JD-SP-SHUTTLE': 'fixed_shuttle',
  'P-JD-SP-TEACHER': 'teacher_shuttle',
};

function isCampusPair(conditions) {
  const from = conditions?.origin?.place_id;
  const to = conditions?.destination?.place_id;
  return (from === 'CAMPUS-JD' && to === 'CAMPUS-SP') || (from === 'CAMPUS-SP' && to === 'CAMPUS-JD');
}

const sortOptions = [
  { key: 'duration_s', label: '最早到达' },
  { key: 'travel_s', label: '耗时最短' },
  { key: 'walk_distance_m', label: '少步行' },
  { key: 'transfer_count', label: '少换乘' },
  { key: 'total_fare_fen', label: '费用最低' },
];

// 只更新下次编辑、补身份或重查时复用的条件，本次按服务端随结果给出的顺序展示。
function sortRequest(context, key, resultId) {
  const response = context?.journey?.comparison || context?.response;
  if (context?.status !== 'complete' || !response?.ranking ||
      response.result_id !== resultId || !sortOptions.some(item => item.key === key) ||
      (context.sortKey || response.ranking.preferences_used[0]) === key) return null;
  const { conditions, interaction_context: interaction } = context.request;
  const current = conditions.preferences || [];
  const preferences = response.sort_views?.[key]?.ranking.preferences_used ||
    (current.length > 1 ? [key, ...current.filter(item => item !== key)] : [key]);
  return {
    conditions: { ...conditions, preferences },
    ...(interaction ? { interaction_context: {
      ...interaction, condition_origins: { ...interaction.condition_origins, preferences: 'user' },
    } } : {}),
  };
}

function shortTime(value, day) {
  if (!value) return '';
  const date = value.slice(0, 10);
  const prefix = date === day ? '' : Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日 ';
  return prefix + value.slice(11, 16);
}

function timeParts(seconds, roundToMinute = false) {
  if (!Number.isFinite(seconds) || seconds < 0) return [];
  const duration = roundToMinute ? Math.ceil(seconds / 60) * 60 : seconds;
  const hours = Math.floor(duration / 3600);
  const minutes = Math.floor(duration / 60) % 60;
  return [
    { value: hours, unit: '小时' },
    { value: minutes, unit: '分钟' },
    { value: duration % 60, unit: '秒' },
  ].filter(part => part.value || (duration === 0 && part.unit === '分钟'));
}

function durationLabel(seconds, roundToMinute = true) {
  return timeParts(seconds, roundToMinute).map(part => part.value + ' ' + part.unit).join(' ');
}

function lineInfo(name) {
  const metro = name.match(/^(?:上海)?地铁(\d+)号线/);
  if (metro) return { name: metro[1] + '号线', kind: 'metro', color: 'metro-' + metro[1] };
  const compact = name.replace(/[（(].*$/, '');
  const kind = compact.includes('短驳') ? '短驳车' : compact.includes('班车') ? '班车' : '公交';
  return { name: compact, kind, color: 'bus' };
}

// 费用以票价记录为单位，跨线地铁联程只计一次。未知数额不参与相加。
function fareBreakdown(itinerary, labels) {
  const components = itinerary.fare_components || [];
  if (components.length < 2) return '';
  return components.map(component => {
    const names = (component.covered_leg_ids || []).map(id => labels[id]);
    if (!names.length || !names.every(Boolean)) return '';
    const kinds = new Set(names.map(name => lineInfo(name).kind));
    const label = kinds.size === 1 ? [...kinds][0] : '';
    if (!label) return '';
    const amount = component.state !== 'known' || !Number.isFinite(component.amount_fen) ?
      '票价未知' : component.amount_fen === 0 ? '免费' : ' ' + (component.amount_fen / 100) + ' 元';
    return (label === 'metro' ? '地铁' : label) + amount;
  }).filter(Boolean).join(' · ');
}

// 比较页与攻略优先使用本次服务端算出的建议出门和在途耗时。旧快照沿用原有定班车规则。
function planTiming(candidate, display, stationAccess) {
  const { itinerary } = candidate;
  const rides = itinerary.steps.filter(step => step.type === 'ride');
  const first = rides[0];
  const schoolShuttleType = schoolShuttleTypes[candidate.plan_id] || '';
  const fixedRide = rides.find(step => display.leg_details?.[step.leg_id]?.fixed_departure === true);
  const rideOnly = !stationAccess && Boolean(fixedRide || schoolShuttleType);
  if (Number.isFinite(itinerary.travel_s)) {
    const leaveMs = itinerary.travel_s < itinerary.duration_s ? Date.parse(itinerary.leave_at) : NaN;
    return { rides, first, schoolShuttleType, fixedRide, rideOnly, travelSeconds: displayTravelSeconds(itinerary.travel_s, itinerary.leave_at, itinerary.arrive_at), leaveMs };
  }
  const firstIndex = itinerary.steps.indexOf(first);
  const preSteps = firstIndex > 0 ? itinerary.steps.slice(0, firstIndex) : [];
  const firstWait = preSteps.find(step => step.type === 'wait');
  const boardingMargin = 120;
  const extraWait = rideOnly && firstWait && firstWait.duration_s > boardingMargin
    ? firstWait.duration_s - boardingMargin : 0;
  const preWalkSeconds = preSteps.filter(step => step.type === 'walk')
    .reduce((total, step) => total + (step.duration_s || 0), 0);
  const leaveMs = extraWait && first?.start_at
    ? Date.parse(first.start_at) - (boardingMargin + preWalkSeconds) * 1000 : NaN;
  // 建议出门只显示到分钟。两处显示均从这个整分钟起算，保留服务端的原始耗时用于排序。
  const secondsAfterLeaving = Math.max(0, itinerary.duration_s - extraWait);
  const travelSeconds = Number.isFinite(leaveMs) ? Math.ceil(secondsAfterLeaving / 60) * 60 : secondsAfterLeaving;
  return { rides, first, schoolShuttleType, fixedRide, rideOnly, travelSeconds, leaveMs };
}

function cardDetails(plan, candidate, response, day) {
  const display = planDisplay(response, candidate);
  const itinerary = candidate.itinerary;
  const stationAccess = plan.access?.stationAccess;
  const cycling = itinerary.steps[0]?.type === 'cycle';
  const { rides, first, schoolShuttleType, fixedRide, rideOnly, travelSeconds, leaveMs } =
    planTiming(candidate, display, stationAccess);
  const labels = display.line_names || {};
  const lines = rides.map(step => ({ ...lineInfo(labels[step.leg_id] || ''), step: step.sequence }));
  const boardingName = display.place_names?.[first?.from] || '';
  const rideSeconds = rides.length && rides.every(step => Number.isFinite(step.duration_s) && step.duration_s >= 0)
    ? rides.reduce((total, step) => total + step.duration_s, 0) : null;
  const departure = shortTime(first?.start_at, day);
  const boardAt = fixedRide ? shortTime(fixedRide.start_at, day) : departure;
  const departureLine = fixedRide && fixedRide !== first
    ? lineInfo(labels[fixedRide.leg_id] || '').name || '接驳班次' : '';
  const leaveAtTime = Number.isFinite(leaveMs)
    ? shortTime(new Date(leaveMs + 8 * 3600000).toISOString().slice(0, 19) + '+08:00', day) : '';
  return {
    ...plan,
    fare: cycling && plan.fare !== '总费用未知' ? '票价 ' + plan.fare : plan.fare,
    approach: stationAccess ? {
      mode: plan.access.mode,
      text: plan.access.modeLabel + ' ' + Math.ceil(plan.access.durationS / 60) + ' 分钟',
    } : null,
    durationParts: timeParts(travelSeconds, true),
    rideOnly,
    rideDurationText: rideOnly && Number.isFinite(rideSeconds) ? durationLabel(rideSeconds, true) : '',
    leaveAtTime,
    schoolShuttleType,
    lines: lines.every(line => line.name) ? lines : [],
    boardingName,
    departure,
    departureText: stationAccess ? departure + ' 预计上车' :
      boardAt ? [departureLine, boardAt, rideOnly ? '发车' : '预计上车'].filter(Boolean).join(' ') : '',
    deadlineTight: Date.parse(itinerary.arrive_at) === Date.parse(response.conditions.latest_arrival_at),
    fareDetails: cycling ? bikeFareNote : fareBreakdown(itinerary, labels),
    walkText: plan.walk.replace('千米', '公里'),
  };
}

// 比较服务端排在前两位的可比较方案。金额不全、指标并列时不宣称优势。
function advantage(cards, itineraries, preferences, secondary) {
  if (cards.length < 2 || cards[0].unranked || cards[1].unranked) return '';
  const [first, next] = itineraries;
  const key = preferences.find(field => first[field] !== next[field]);
  if (!key || !Number.isFinite(next[key]) || !Number.isFinite(first[key])) return '';
  const delta = next[key] - first[key];
  if (delta <= 0) return '';
  if (key === secondary) {
    if (key === 'total_fare_fen') return '同时到达，票价更低';
    if (preferences[0] === 'travel_s') return '出门后用时相同，到达更早';
    if (preferences[0] === 'total_fare_fen') return '同价方案中最早到达';
    if (preferences[0] === 'walk_distance_m') return '步行距离相同，到达更早';
    return first.transfer_count === 0 ? '直达方案中最早到达' : '换乘次数相同，到达更早';
  }
  const alternative = cards[1];
  const line = alternative.lines[0];
  const otherLine = line && line.name !== cards[0].lines[0]?.name;
  // 不在同一上车点时，只说发车时刻会被读成同一线路的下一班，改用线路名。
  const sameStop = Boolean(cards[0].boardingName) && cards[0].boardingName === alternative.boardingName;
  const uniqueTime = alternative.departure &&
    cards.filter(card => card.departure === alternative.departure).length === 1;
  const reference = alternative.approach ? (alternative.approach.mode === 'cycle' ? '骑行' : '步行') + '去昌吉东路' :
    otherLine && !sameStop ? line.name : uniqueTime ? ' ' + alternative.departure + ' 班次' :
    otherLine ? line.name : '第 2 个方案';
  let change;
  if (key === 'duration_s' || key === 'travel_s') {
    change = key === 'duration_s' && (Date.parse(next.arrive_at) - Date.parse(first.arrive_at) === delta * 1000 || cards[0].journey) ?
      '早到' : '少用';
    change += ' ' + timeParts(delta).map(item => item.value + ' ' + item.unit).join(' ');
  } else if (key === 'transfer_count') change = '少换乘 ' + delta + ' 次';
  else if (key === 'walk_distance_m') change = '少走 ' + delta + ' 米';
  else if (key === 'total_fare_fen' && first.fare_complete && next.fare_complete) {
    change = '少花 ' + (delta / 100) + ' 元';
  }
  return change ? '比' + reference + change : '';
}

const LATER_GAP_MS = 3600 * 1000;
const firstRideStart = candidate => candidate.itinerary.steps.find(step => step.type === 'ride')?.start_at;

function comparisonHeader(conditions, view) {
  const departure = conditions.departure_at;
  const day = departure?.slice(0, 10);
  const shortName = name => name.replace(/^同济大学(?=嘉定校区|四平路校区)|^上海(?=虹桥火车站)/, '');
  return {
    originName: view.locatedAccess ? '我的位置' : shortName(conditions.origin.name),
    destinationName: shortName(conditions.destination.name),
    departureText: departure ? shortTime(departure) + (conditions.departure_mode === 'earliest' ? ' 后出发' : ' 出发') : view.intent,
    limitText: shortTime(conditions.latest_arrival_at, day),
  };
}

function comparisonView(context, view) {
  const response = context?.response;
  const conditions = response?.conditions || context?.request?.conditions;
  if (!conditions) return view;
  const header = comparisonHeader(conditions, view);
  if (view.status !== 'results') return { ...view, ...header };
  const day = conditions.departure_at?.slice(0, 10);
  const candidates = view.plans.map(plan => response.candidate_outcomes.find(item =>
    item.state === 'applicable' && item.itinerary?.itinerary_id === plan.id));
  const allPlans = view.plans.map((plan, index) => cardDetails(plan, candidates[index], response, day));
  // 收起晚班仅影响卡片展示，推荐理由和 AI 建议仍然比较完整结果。
  const firstStart = Date.parse(firstRideStart(candidates[0]));
  const later = allPlans.map((card, index) => index > 0 && !conditions.latest_arrival_at && !card.schoolShuttleType &&
    Date.parse(firstRideStart(candidates[index])) - firstStart > LATER_GAP_MS);
  const plans = allPlans.map((card, index) => later[index] ? { ...card, later: true } : card);
  const firstStop = candidates.map(item => item.itinerary.steps.find(step => step.type === 'ride')?.from);
  const commonStop = plans.length > 1 && firstStop[0] && firstStop.every(stop => stop === firstStop[0]) &&
    plans.every(card => card.boardingName === plans[0].boardingName) ? plans[0].boardingName : '';
  return {
    ...view, ...header, plans, commonStop, laterCount: later.filter(Boolean).length,
    ...rankingDetails(plans, candidates.map(({ itinerary }) => itinerary), response, context.sortKey),
  };
}

const bikeFareNote = '自有车 0 元，共享单车另计';
function missingMetric(trip, keys) {
  if (keys.includes('total_fare_fen') && (!trip.fare_complete || !Number.isFinite(trip.total_fare_fen))) {
    return (trip.fare_missing?.join('、') || '部分路段') + '票价待核对，暂不比价';
  }
  if (keys.includes('walk_distance_m') && !Number.isFinite(trip.walk_distance_m)) return '步行距离未知，暂不比较步行距离';
  if (keys.includes('transfer_count') && !Number.isFinite(trip.transfer_count)) return '换乘次数未知，暂不比较换乘次数';
  return '行程时间不完整，暂不比较用时';
}

function rankingDetails(plans, trips, response, sortKey) {
  const activeSort = sortKey || response.ranking.preferences_used[0];
  const variant = response.sort_views?.[activeSort];
  const { preferences_used: preferences, tie_breaker: secondary } = variant?.ranking || response.ranking;
  // 按完整排序判断并列。即使第二项折叠，也不能把显示顺序当成推荐依据。
  plans.forEach((plan, index) => {
    if (plan.unranked) plan.missingReason = missingMetric(trips[index], preferences);
  });
  const firstItinerary = trips[0];
  const peers = plans.filter((plan, index) => !plan.unranked && preferences.length > 0 &&
    preferences.every(key => Number.isFinite(firstItinerary[key]) &&
      firstItinerary[key] === trips[index][key]));
  const byId = new Map(plans.map((p, i) => [p.id, trips[i]]));
  const applySecondary = secondary && peers.length > 1 && peers.every(plan => {
    const trip = byId.get(plan.id);
    return Number.isFinite(trip[secondary]) && (secondary !== 'total_fare_fen' || trip.fare_complete);
  });
  const tiedPlans = applySecondary ? peers.filter(plan => byId.get(plan.id)[secondary] === firstItinerary[secondary]) : peers;
  const tied = tiedPlans.length > 1;
  const warning = preferences[0] === 'walk_distance_m' ? (variant || response).walk_time_warning : null;
  const earlier = warning && plans.find((p, i) => i > 0 && !p.unranked && p.id === warning.alternative_id);
  const walkWarning = earlier ? warning.text : '';
  const advantageText = tied || walkWarning ? '' : advantage(plans, trips,
    applySecondary ? [...preferences, secondary] : preferences, secondary);
  return {
    advantageText, activeSort: preferences[0] || '', canSort: Boolean(variant), summary: variant?.summary || '',
    walkWarning, earlierLine: earlier?.lines[0]?.name || '',
    tied, tiedCount: tiedPlans.length, hasLaterTie: tiedPlans.some(plan => plan.later),
    showPreferenceOrder: preferences.length > 1,
  };
}

module.exports = { bikeFareNote, sortOptions, sortRequest, comparisonView, comparisonHeader, rankingDetails, isCampusPair, durationLabel, timeParts, lineInfo, planTiming };
