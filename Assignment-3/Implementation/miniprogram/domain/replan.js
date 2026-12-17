// 服务端只在请求未指定最早离开时按上海时间取时。保留下限，收到结果后核对。
function nowPayload(base, form) {
  const { conditions, interaction_context: interaction } = base.request;
  const { departure_at, departure_mode, ...rest } = conditions;
  const origins = { ...interaction?.condition_origins };
  const bounds = [form.courseLowerBound, base.earliestDeparture];
  if (departure_mode === 'earliest' || origins.departure_at === 'course') bounds.push(departure_at);
  const earliestDeparture = bounds.filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  delete origins.departure_mode;
  origins.departure_at = 'user';
  return {
    earliestDeparture,
    conditions: rest,
    interaction_context: { ...interaction, departure_intent: 'now', condition_origins: origins },
  };
}

function nowError(request, response, earliestDeparture, timing = '现在出发') {
  if (!response || response.query_id !== request.query_id ||
      response.request_revision !== request.request_revision ||
      typeof response.result_id !== 'string' || !response.result_id) return '重算结果与请求不符，请重试。';
  const actual = response.conditions;
  const expected = request.conditions;
  const now = Date.parse(actual?.departure_at);
  const deadline = expected.latest_arrival_at;
  if (response.overall_state === 'service_failed') return '查询服务暂不可用，请稍后重试。';
  if (earliestDeparture && now < Date.parse(earliestDeparture)) {
    return '还没到最早可离开时间，请按原计划出发或修改条件。';
  }
  if (deadline && now > Date.parse(deadline)) return '已过最晚到达时间，请修改到达要求。';
  if (response.overall_state === 'data_insufficient') return '班次资料不足，无法判断' + timing + '的可用方案。';
  if (response.overall_state !== 'results') return timing + '没有符合条件的方案，请调整条件后再查。';
  if (!Number.isFinite(now) || expected.origin?.place_id !== actual.origin?.place_id ||
      expected.destination?.place_id !== actual.destination?.place_id ||
      (expected.identity_category ?? null) !== (actual.identity_category ?? null) ||
      JSON.stringify(expected.preferences || []) !== JSON.stringify(actual.preferences || []) ||
      (deadline ?? null) !== (actual.latest_arrival_at ?? null)) return '重算条件有误，请重试。';
  return '';
}

// 两次查询会生成不同编号，步行起始时刻、候车和总耗时也随时间变化。
function samePlan(a, b) {
  const left = a?.selection?.candidate?.itinerary;
  const right = b?.selection?.candidate?.itinerary;
  if (!Array.isArray(left?.steps) || !Array.isArray(right?.steps)) return false;
  const metrics = ['plan_id', 'version_id', 'arrive_at', 'total_fare_fen', 'known_fare_subtotal_fen',
    'fare_complete', 'transfer_count', 'walk_distance_m'];
  if (!metrics.every(key => left[key] === right[key]) ||
      JSON.stringify(left.selected_trips) !== JSON.stringify(right.selected_trips)) return false;
  const access = item => item.steps.filter(step => step.type === 'walk' || step.type === 'cycle')
    .map(({ type, from, to, distance_m }) => ({ type, from, to, distance_m }));
  if (JSON.stringify(access(left)) !== JSON.stringify(access(right))) return false;
  const rides = item => item.steps.filter(step => step.type === 'ride');
  const before = rides(left);
  const after = rides(right);
  const fields = ['leg_id', 'trip_id', 'service_date', 'from', 'to', 'start_at', 'end_at'];
  return before.length === after.length && before.every((step, index) =>
    fields.every(key => step[key] === after[index][key]));
}

module.exports = { nowPayload, nowError, samePlan };
