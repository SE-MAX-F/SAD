const { identities, canChooseIdentity, preferenceLabels } = require('./conditions');
const { accessView, distanceText } = require('./access');

const states = {
  needs_input: ['请补充查询条件', '补齐下列条件后再查询。'],
  invalid_input: ['查询条件有误', '请修正下列条件。'],
  unsupported_condition: ['当前条件暂未支持', '请修改条件后再查询。'],
  out_of_scope: ['起终点超出收录范围', '请调整起点或终点。'],
  no_match: ['没有符合条件的方案', '已收录的行程都不符合本次条件。可以修改时间再查。'],
  data_insufficient: ['行程资料不足', '资料有缺项或冲突，暂时无法判断能否出行。可稍后重试。'],
  service_failed: ['查询服务失败', '本次条件已保留，请重试查询。'],
};
const stages = { data: '资料读取', calculation: '行程计算', walking: '步行计算', walk: '步行计算' };
const stepTypes = { walk: '步行', cycle: '骑行', park: '停车进站', wait: '候车', ride: '乘车' };

// 只使用这次查询、这个资料版本返回的名称。页面跳转、反馈和版本核对仍用原编号。
function planDisplay(response, item) {
  const display = response.plan_display?.[item.plan_id];
  return display && display.version_id === item.version_id ? { ...display, ...item.access_display } : {};
}

function journeyTime(value, date) {
  if (!value) return '';
  return (value.slice(0, 10) === date ? '' : value.slice(0, 10) + ' ') + value.slice(11, 16);
}

function rideLabel(line, departure) {
  return [departure, line].filter(Boolean).join(' ');
}

function displayTime(value) {
  return value ? value.slice(0, 10) + ' ' + value.slice(11, 16) + '（上海时间）' : '由服务端取时';
}

function money(fen) {
  return (fen / 100).toFixed(fen % 100 === 0 ? 0 : 2) + ' 元';
}

function minutes(seconds) {
  return Math.floor(seconds / 60) + ' 分钟' + (seconds % 60 ? ' ' + seconds % 60 + ' 秒' : '');
}

// 受阻方案的提前量和差额常超过 1 小时，按时分显示，与方案卡片一致。
function span(seconds) {
  const total = Math.round(seconds / 60);
  const hours = Math.floor(total / 60);
  return (hours ? hours + ' 小时' + (total % 60 ? ' ' : '') : '') + (total % 60 || !hours ? total % 60 + ' 分钟' : '');
}

function diagnosesView(context, form) {
  const result = context?.response;
  return (result?.candidate_outcomes ?? []).filter(item => item.diagnosis).map(item => {
    const diagnosis = item.diagnosis;
    const display = planDisplay(result, item);
    const lines = display.line_names || {};
    const day = result.conditions.departure_at?.slice(0, 10);
    const adjustment = diagnosis.trial_adjustment;
    const departure = adjustment?.suggested_departure_at;
    const original = adjustment?.original_conditions?.departure_at || result.conditions.departure_at;
    const advance = departure && original ? (Date.parse(original) - Date.parse(departure)) / 1000 : 0;
    const courseBlocked = Boolean(departure && form.courseLowerBound && departure < form.courseLowerBound);
    const locationBlocked = adjustment?.adjusted_conditions?.origin?.selection_source === 'authorized_location';
    return {
      id: item.candidate_id, planId: item.plan_id, version: item.version_id,
      name: display.name || '受阻方案',
      reasons: item.reasons || [], leg: lines[diagnosis.blocked_leg_id] || '',
      earliest: journeyTime(diagnosis.earliest_possible_arrival, day),
      deadline: journeyTime(result.conditions.latest_arrival_at, day),
      evidence: (display.earliest_rides || []).map(ride => rideLabel(ride.line_name, ride.departure)).filter(Boolean).join(' → '),
      delay: Number.isFinite(diagnosis.shortfall_s) ? span(diagnosis.shortfall_s) : '',
      advance: advance > 0 ? span(advance) : '',
      suggested: journeyTime(departure, day),
      oldDeparture: journeyTime(original, day),
      trialArrival: journeyTime(adjustment?.verification?.itinerary?.arrive_at, day),
      trialTrips: (adjustment?.verification?.itinerary?.steps || []).filter(step => step.type === 'ride')
        .map(step => rideLabel(lines[step.leg_id], journeyTime(step.start_at, day))).join(' → '),
      issues: (result.adjustment_issues || []).filter(issue => issue.candidate_id === item.candidate_id).map(issue => issue.message)
        .concat(courseBlocked ? ['建议早于课程最早可离开时间。'] : [],
          locationBlocked ? ['调整为指定时刻前，请手动选起点并重新查询。'] : []),
      canApply: Boolean(result.adjustment_options?.includes(item.candidate_id) && adjustment?.verified && !courseBlocked && !locationBlocked),
    };
  });
}

function distance(meters) {
  return meters < 1000 ? meters + ' 米' : meters / 1000 + ' 千米';
}

// 两端都只显示到分钟，主耗时按同一对时刻换算。排序、到达限制和分段指引保留原秒数。
function displayTravelSeconds(seconds, leaveAt, arriveAt) {
  if (!Number.isFinite(seconds)) return seconds;
  const minute = value => typeof value === 'string' ? Date.parse(value.slice(0, 16) + ':00+08:00') : NaN;
  const gap = (minute(arriveAt) - minute(leaveAt)) / 1000;
  return gap > 0 && Math.abs(gap - seconds) < 60 ? gap : Math.ceil(seconds / 60) * 60;
}

function metrics(itinerary) {
  const fareKnown = itinerary.fare_complete && Number.isFinite(itinerary.total_fare_fen);
  const knownSubtotal = itinerary.known_fare_subtotal_fen;
  const canShowSubtotal = Number.isFinite(knownSubtotal) && (knownSubtotal > 0 ||
    itinerary.fare_components?.some((item) => item.state === 'known'));
  return {
    arrival: itinerary.arrive_at.slice(11, 16),
    arrivalFull: displayTime(itinerary.arrive_at),
    duration: Number.isFinite(itinerary.travel_s)
      ? span(displayTravelSeconds(itinerary.travel_s, itinerary.leave_at, itinerary.arrive_at))
      : minutes(itinerary.duration_s),
    walk: Number.isFinite(itinerary.walk_distance_m) && itinerary.walk_distance_m >= 0 ? distance(itinerary.walk_distance_m) : '步行距离未知',
    transfers: itinerary.transfer_count + ' 次',
    fare: fareKnown ? money(itinerary.total_fare_fen) : '总费用未知',
    fareSubtotal: !fareKnown && canShowSubtotal ? '已知小计 ' + money(knownSubtotal) : '',
  };
}

function showConditions(context) {
  const actual = context.response?.conditions;
  const conditions = actual || context.request.conditions;
  const preferenceNotes = (context.preferenceNotes || []).map((item) => preferenceLabels[item]).join('、');
  const precision = context.request.interaction_context?.place_precision;
  const located = conditions.origin.selection_source === 'authorized_location';
  const routed = actual && context.response.candidate_outcomes?.some(c => c.itinerary?.steps?.[0]?.access_basis === 'amap');
  return {
    route: conditions.origin.name + ' → ' + conditions.destination.name,
    departure: displayTime(conditions.departure_at),
    intent: conditions.departure_mode === 'earliest' ? '最早可离开' :
      context.request.interaction_context?.departure_intent === 'now' ? '现在出发' : '指定时间',
    arrivalLimit: conditions.latest_arrival_at ? displayTime(conditions.latest_arrival_at) : '',
    inputSource: context.inputSource || '',
    originSource: conditions.origin.selection_source === 'authorized_location' ? 'authorized_location' : 'manual',
    originSourceLabel: located ? (routed ? '按当前位置规划接驳' : '当前班次按参考点估算接驳') : '收录地点参考点',
    accessNotice: context.response?.access_notice || '', locatedAccess: Boolean(located && routed),
    sourceLabel: context.inputSource?.includes('合成') ? '测试样例' :
      context.inputSource?.startsWith('课次') ? '来自已选课程' : '',
    identity: conditions.identity_category ? identities.find((item) => item.value === conditions.identity_category)?.label : '',
    luggage: conditions.luggage || '',
    preferences: (conditions.preferences || []).map((item) => preferenceLabels[item]).join(' → '),
    preferenceNotes,
    campusScope: [precision?.origin === 'campus' ? '起点' : '', precision?.destination === 'campus' ? '终点' : '']
      .filter(Boolean).join('、'),
  };
}

function resultsView(context) {
  if (!context) return { status: 'empty', title: '请先提交查询', plans: [], issues: [] };
  const base = { ...showConditions(context), plans: [], issues: [], canRetry: false };
  if (context.status === 'loading') return { ...base, status: 'loading', title: '正在查询…' };
  if (context.status === 'failed') {
    return { ...base, status: 'failed', title: '查询请求失败', detail: context.error, canRetry: true };
  }

  const response = context.response;
  const status = response.overall_state;
  const candidates = response.candidate_outcomes || [];
  const chooseIdentity = canChooseIdentity(response);
  const issues = (response.field_issues || []).map(item => item.message);
  const reasons = candidates.filter((item) => item.state !== 'applicable')
    .flatMap((item) => item.reasons || []);
  if (status !== 'results') {
    if (chooseIdentity) {
      return { ...base, status, chooseIdentity, resultId: response.result_id,
        title: '暂未查到可用的公共交通方案', detail: '选择乘车身份，再按原条件查校园班车。' };
    }
    const [title, detail] = states[status] || ['查询结果无法读取', '请重试查询。'];
    return {
      ...base, status, title, detail, issues: Array.from(new Set(issues.concat(reasons))),
      stage: status === 'service_failed' ? stages[response.recovery?.stage] || '' : '',
      canRetry: ['service_failed', 'data_insufficient'].includes(status) || !states[status],
    };
  }

  const ranking = response.sort_views?.[context.sortKey]?.ranking || response.ranking;
  const plans = ranking.ranked.concat(ranking.unranked).map((id, index) => {
    const candidate = candidates.find((item) =>
      item.state === 'applicable' && item.itinerary?.itinerary_id === id);
    const { itinerary, plan_id: planId } = candidate;
    const display = planDisplay(response, candidate);
    const firstRide = itinerary.steps.find(step => step.type === 'ride');
    return {
      id, planId, title: '方案 ' + (index + 1), name: display.name || '', ...metrics(itinerary),
      access: accessView(itinerary, display),
      reservation: { required: '需提前预约', not_required: '无需预约' }[display.reservation_state] || '',
      reservationStandby: display.reservation?.standby_note || '',
      arrivalDay: itinerary.arrive_at.slice(0, 10) === response.conditions.departure_at?.slice(0, 10) ? '' : itinerary.arrive_at.slice(0, 10),
      boarding: firstRide && display.place_names?.[firstRide.from] ?
        journeyTime(firstRide.start_at, response.conditions.departure_at?.slice(0, 10)) + ' 在' + display.place_names[firstRide.from] + '上车' : '',
      version: itinerary.version_id, unranked: ranking.unranked.includes(id),
      selected: context.selection?.candidate.itinerary.itinerary_id === id,
    };
  });
  const incomplete = !response.coverage_complete && !(chooseIdentity && response.recovery?.stage === 'eligibility');
  return {
    ...base, status, title: '可选方案', plans, issues: Array.from(new Set(reasons)),
    chooseIdentity, resultId: response.result_id,
    explanationNote: context.inputSource?.startsWith('自然语言') && response.explanation?.state === 'not_requested'
      ? '本次查询未生成 AI 解释。' : '',
    sort: ranking.preferences_used.map((key) => preferenceLabels[key] || key).join('、'),
    canRetry: incomplete,
    detail: incomplete ? '部分收录方案未能完成判断。' : '',
  };
}

function guideView(context) {
  if (!context?.selection || context.selection.resultId !== context.response?.result_id) return null;
  const response = context.response;
  const itinerary = context.selection.candidate.itinerary;
  const display = planDisplay(response, context.selection.candidate);
  const conditions = response.conditions;
  const day = conditions.departure_at?.slice(0, 10);
  const placeNames = {
    ...display.place_names,
    [conditions.origin.place_id]: conditions.origin.name,
    [conditions.destination.place_id]: conditions.destination.name,
  };
  const missing = itinerary.steps.some(step => !placeNames[step.from] || !placeNames[step.to]);
  const reservation = { required: '有预约要求，请核对乘车资格和预约方式。', not_required: '无需预约' };
  const access = accessView(itinerary, display);
  return {
    ...showConditions(context),
    ...metrics(itinerary),
    name: display.name || '本次行程',
    version: itinerary.version_id,
    planId: itinerary.plan_id,
    queryId: response.query_id,
    resultId: response.result_id,
    itineraryId: itinerary.itinerary_id,
    access,
    steps: itinerary.steps.map((step, index) => ({
      id: step.sequence,
      title: step.type === 'cycle' ? stepTypes.cycle : display.line_names?.[step.leg_id] || stepTypes[step.type] || '行程',
      type: step.type,
      access: access?.steps.find(item => item.index === index) || null,
      ride: step.type === 'ride',
      wait: step.type === 'wait',
      sameStation: step.type === 'walk' && index > 0 && index < itinerary.steps.length - 1 &&
        Boolean(step.from) && step.from === step.to,
      skipWait: step.type === 'wait' && step.duration_s === 0,
      fromId: step.from, toId: step.to,
      from: placeNames[step.from] || '站名未提供',
      to: placeNames[step.to] || '站名未提供',
      start: journeyTime(step.start_at, day),
      end: journeyTime(step.end_at, day),
      serviceDate: step.service_date,
      tripId: step.trip_id,
      legId: step.leg_id,
      measure: (Number.isFinite(step.duration_s) && step.duration_s >= 0 ? minutes(step.duration_s) : '耗时未知') +
        (step.type === 'walk' || step.type === 'cycle' ? ' · ' + distanceText(step.distance_m) :
          Number.isFinite(step.distance_m) ? ' · ' + distance(step.distance_m) : ''),
    })),
    reservationNote: reservation[display.reservation_state] ||
      (itinerary.reservation_missing_fields?.includes('reservation_channel') ? '预约渠道缺项，请核对原公告。' : '资料未说明是否需要预约。'),
    boardingNote: missing ? '部分站名未收录，请核对下方资料来源。' : '',
    sources: (response.sources || []).filter(source => (itinerary.source_refs || []).includes(source.evidence_id))
      .map(source => ({ ...source, published: source.published_at?.slice(0, 10),
        checked: source.checked_at?.slice(0, 16).replace('T', ' ') })),
  };
}

module.exports = { displayTravelSeconds, resultsView, guideView, diagnosesView, planDisplay, showConditions };
