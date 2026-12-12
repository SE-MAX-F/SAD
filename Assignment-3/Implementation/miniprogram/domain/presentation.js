const { identities, preferenceLabels } = require('./conditions');

const states = {
  needs_input: ['请补充查询条件', '补齐下列条件后再查询。'],
  invalid_input: ['查询条件有误', '请修正下列条件。'],
  unsupported_condition: ['当前条件暂未支持', '请修改条件后再查询。'],
  out_of_scope: ['起终点超出收录范围', '请调整起点或终点。'],
  no_match: ['没有符合条件的方案', '系统收录的方案中没有符合本次条件的行程。'],
  data_insufficient: ['行程资料不足', '已收录资料有缺项或冲突，暂无法判断可用行程。'],
  service_failed: ['查询服务失败', '保留了本次条件，可重试查询。'],
};
const stages = { data: '资料读取', calculation: '行程计算', walking: '步行计算', walk: '步行计算' };
const stepTypes = { walk: '步行', wait: '候车', ride: '乘车' };

function displayTime(value) {
  return value ? value.slice(0, 10) + ' ' + value.slice(11, 16) + '（上海时间）' : '由服务端取时';
}

function money(fen) {
  return (fen / 100).toFixed(fen % 100 === 0 ? 0 : 2) + ' 元';
}

function minutes(seconds) {
  return Math.floor(seconds / 60) + ' 分钟' + (seconds % 60 ? ' ' + seconds % 60 + ' 秒' : '');
}

function diagnosesView(context, form) {
  const result = context?.response;
  return (result?.candidate_outcomes ?? []).filter(item => item.diagnosis).map(item => {
    const diagnosis = item.diagnosis;
    const adjustment = diagnosis.trial_adjustment;
    const departure = adjustment?.suggested_departure_at;
    const courseBlocked = Boolean(departure && form.courseLowerBound && departure < form.courseLowerBound);
    return {
      id: item.candidate_id, planId: item.plan_id, version: item.version_id,
      reasons: item.reasons || [], leg: diagnosis.blocked_leg_id,
      earliest: diagnosis.earliest_possible_arrival ? displayTime(diagnosis.earliest_possible_arrival) : '',
      evidence: (diagnosis.earliest_arrival_trip_ids || []).join('、'),
      delay: Number.isFinite(diagnosis.shortfall_s) ? minutes(diagnosis.shortfall_s) : '',
      suggested: departure ? displayTime(departure) : '',
      oldDeparture: adjustment?.original_conditions?.departure_at ? displayTime(adjustment.original_conditions.departure_at) : '',
      trialArrival: adjustment?.verification?.itinerary?.arrive_at ? displayTime(adjustment.verification.itinerary.arrive_at) : '',
      trialTrips: (adjustment?.verification?.itinerary?.selected_trips || []).join('、'),
      issues: (result.adjustment_issues || []).filter(issue => issue.candidate_id === item.candidate_id).map(issue => issue.message)
        .concat(courseBlocked ? ['建议早于课程最早可离开时间。'] : []),
      canApply: Boolean(result.adjustment_options?.includes(item.candidate_id) && adjustment?.verified && !courseBlocked),
    };
  });
}

function distance(meters) {
  return meters < 1000 ? meters + ' 米' : meters / 1000 + ' 千米';
}

function metrics(itinerary) {
  const fareKnown = itinerary.fare_complete && Number.isFinite(itinerary.total_fare_fen);
  const knownSubtotal = itinerary.known_fare_subtotal_fen;
  const canShowSubtotal = Number.isFinite(knownSubtotal) && (knownSubtotal > 0 ||
    itinerary.fare_components?.some((item) => item.state === 'known'));
  return {
    arrival: itinerary.arrive_at.slice(11, 16),
    arrivalFull: displayTime(itinerary.arrive_at),
    duration: minutes(itinerary.duration_s),
    walk: distance(itinerary.walk_distance_m),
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
  return {
    route: conditions.origin.name + ' → ' + conditions.destination.name,
    departure: displayTime(conditions.departure_at),
    intent: conditions.departure_mode === 'earliest' ? '最早可离开' :
      context.request.interaction_context?.departure_intent === 'now' ? '现在出发' : '指定时间',
    arrivalLimit: conditions.latest_arrival_at ? displayTime(conditions.latest_arrival_at) : '',
    inputSource: context.inputSource || '',
    identity: identities.find((item) => item.value === conditions.identity_category)?.label || conditions.identity_category,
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
  const issues = (response.field_issues || []).map((item) => item.message);
  const reasons = candidates.filter((item) => item.state !== 'applicable')
    .flatMap((item) => item.reasons || []);
  if (status !== 'results') {
    const [title, detail] = states[status] || ['查询结果无法读取', '请重试查询。'];
    return {
      ...base, status, title, detail, issues: Array.from(new Set(issues.concat(reasons))),
      stage: status === 'service_failed' ? stages[response.recovery?.stage] || '' : '',
      canRetry: ['service_failed', 'data_insufficient'].includes(status) || !states[status],
    };
  }

  const ranking = response.ranking;
  const plans = ranking.ranked.concat(ranking.unranked).map((id, index) => {
    const { itinerary, plan_id: planId } = candidates.find((item) =>
      item.state === 'applicable' && item.itinerary?.itinerary_id === id);
    return {
      id, planId, title: '方案 ' + (index + 1), ...metrics(itinerary),
      version: itinerary.version_id, unranked: ranking.unranked.includes(id),
      selected: context.selection?.candidate.itinerary.itinerary_id === id,
    };
  });
  return {
    ...base, status, title: '可选方案', plans, issues: Array.from(new Set(reasons)),
    explanationNote: context.inputSource?.startsWith('自然语言') && response.explanation?.state === 'not_requested'
      ? '本次查询未生成 AI 解释。' : '',
    sort: ranking.preferences_used.map((key) => preferenceLabels[key] || key).join('、'),
    canRetry: !response.coverage_complete,
    detail: response.coverage_complete ? '' : '部分收录方案未能完成判断。',
  };
}

function guideView(context) {
  if (!context?.selection || context.selection.resultId !== context.response?.result_id) return null;
  const response = context.response;
  const itinerary = context.selection.candidate.itinerary;
  const conditions = response.conditions;
  const placeNames = {
    [conditions.origin.place_id]: conditions.origin.name,
    [conditions.destination.place_id]: conditions.destination.name,
  };
  return {
    ...showConditions(context),
    ...metrics(itinerary),
    version: itinerary.version_id,
    planId: itinerary.plan_id,
    queryId: response.query_id,
    resultId: response.result_id,
    itineraryId: itinerary.itinerary_id,
    steps: itinerary.steps.map((step) => ({
      id: step.sequence,
      title: stepTypes[step.type] || step.type,
      ride: step.type === 'ride',
      wait: step.type === 'wait',
      from: placeNames[step.from] || step.from,
      to: placeNames[step.to] || step.to,
      start: displayTime(step.start_at),
      end: displayTime(step.end_at),
      serviceDate: step.service_date,
      tripId: step.trip_id,
      legId: step.leg_id,
      measure: minutes(step.duration_s) + (Number.isFinite(step.distance_m) ? ' · ' + distance(step.distance_m) : ''),
    })),
    reservationNote: itinerary.reservation_missing_fields?.includes('reservation_channel') ?
      '查询响应未提供预约状态，预约渠道缺项。' : '查询响应未提供预约状态。',
    boardingNote: itinerary.steps.some((step) => step.type === 'ride') ?
      '查询响应提供乘车点标识，站点名称、地址和坐标缺项。' : '',
    sources: (response.sources || []).filter((source) => (itinerary.source_refs || []).includes(source.evidence_id)),
  };
}

module.exports = { resultsView, guideView, diagnosesView };
