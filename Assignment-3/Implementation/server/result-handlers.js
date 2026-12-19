import { completeModel } from './model.js';
import { answerTurn } from './guide-dialogue.js';
import { comparisonFacts, overviewFacts } from './comparison-facts.js';
import { getResult } from './result-access.js';
import { nowInShanghai, runCalculation } from './query.js';

function linked(body, result) {
  return body.query_id === result.query_id && body.request_revision === result.request_revision;
}

function rideSummary(ride) {
  return {
    line_name: ride.line_name ?? null,
    line_direction: ride.line_direction ?? null,
    direction: ride.direction ?? null,
    stop_count: ride.stop_count ?? null,
    intermediate_stops: ride.intermediate_stops ?? null,
    route_note: ride.route_note ?? null,
    first_train: ride.first_train ?? null,
    last_train: ride.last_train ?? null,
  };
}

function selectGuide(context, itineraryId, stepIndex) {
  const itinerary = context.result.candidate_outcomes.find(candidate =>
    candidate.itinerary?.itinerary_id === itineraryId)?.itinerary;
  if (!itinerary) return { status: 404, body: { error_code: 'ITINERARY_NOT_FOUND' } };
  const rides = context.guides?.[itineraryId] ?? [];
  if (stepIndex == null && rides.length > 1) {
    return { status: 200, body: { state: 'needs_selection', itinerary_id: itineraryId,
      segment_options: rides.map(ride => ({
        step_index: ride.step_index, ...rideSummary(ride),
        from_name: ride.from_name, to_name: ride.to_name,
        boarding_point: ride.boarding_point, alighting_point: ride.alighting_point,
      })) } };
  }
  const index = typeof stepIndex === 'string' && /^\d+$/.test(stepIndex) ? Number(stepIndex) : stepIndex;
  const ride = stepIndex == null ? rides[0] : rides.find(item => item.step_index === index);
  if (!ride) return { status: 400, body: { error_code: 'INVALID_RIDE_STEP',
    field_issues: [{ field: 'step_index', code: 'ride_required', message: '请选择本行程的实际乘车步骤。' }] } };
  const { boarding_point, alighting_point, reservation } = ride;
  const missing_fields = [...ride.missing_fields];
  if (!boarding_point.name) missing_fields.push('boarding_point');
  if (reservation.status === 'unspecified') missing_fields.push('reservation_status');
  if (reservation.status === 'required' && !reservation.channel && !missing_fields.includes('reservation_channel')) {
    missing_fields.push('reservation_channel');
  }
  return { status: 200, body: {
    state: boarding_point.name ? 'ready' : 'data_insufficient',
    itinerary_id: itineraryId, step_index: ride.step_index,
    plan_id: itinerary.plan_id, version_id: itinerary.version_id,
    ...rideSummary(ride),
    boarding_point, alighting_point, reservation, missing_fields, source_refs: itinerary.source_refs,
  } };
}

export function handleGuide(request, response) {
  const context = getResult(request, response);
  if (!context) return;
  const selected = selectGuide(context, request.query.itinerary_id, request.query.step_index);
  return response.status(selected.status).json(selected.body);
}

export async function handleGuideVersion(request, response) {
  const { plan_id, version_id } = request.params;
  try {
    const { found, ...status } = await runCalculation('version', { plan_id, version_id, checked_at: nowInShanghai() });
    if (!found) return response.status(404).json({ error_code: 'PUBLIC_VERSION_NOT_FOUND' });
    return response.json(status);
  } catch {
    return response.status(503).json({ error_code: 'VERSION_LOOKUP_FAILED', message: '资料状态暂未取得，请重试。' });
  }
}


export async function handleGuideAnswer(request, response) {
  const context = getResult(request, response);
  if (!context) return;
  const body = request.body ?? {};
  if (!linked(body, context.result) || ![body.question, body.guide_operation_id].every(value =>
    typeof value === 'string' && value.trim() && value.length <= 500)
      || (body.guide_topics != null && (!Array.isArray(body.guide_topics)
        || body.guide_topics.some(topic => !['boarding', 'reservation'].includes(topic))))) {
    return response.status(400).json({ error_code: 'INVALID_GUIDE_REQUEST' });
  }
  const selected = selectGuide(context, body.itinerary_id, body.step_index);
  if (selected.status !== 200) return response.status(selected.status).json(selected.body);
  if (body.previous_operation_id != null && (typeof body.previous_operation_id !== 'string'
      || body.previous_operation_id.length > 500)) {
    return response.status(400).json({ error_code: 'INVALID_GUIDE_REQUEST' });
  }
  if (/\b(?:sk-[a-z0-9_-]{20,}|bearer\s+[a-z0-9._-]{24,})\b/i.test(body.question)) {
    return response.status(400).json({ error_code: 'INVALID_GUIDE_REQUEST', message: '请删除问题中的凭据信息。' });
  }
  if (/(?:学号|身份证|手机号|电话|微信号)\s*[:：]?\s*[a-z0-9_-]{4,}|(?<!\d)1[3-9]\d{9}(?!\d)|\S+@\S+\.\S+/i.test(body.question)) {
    return response.status(400).json({ error_code: 'PERSONAL_INFORMATION', message: '请删除个人信息后再提问。' });
  }
  const answer = await answerTurn(context, body, selectGuide);
  if (!answer) return response.status(409).json({ error_code: 'GUIDE_OPERATION_CONFLICT' });
  return response.json({
    result_id: context.result.result_id, query_id: body.query_id, request_revision: body.request_revision,
    guide_operation_id: body.guide_operation_id, ...answer,
  });
}

function buildFacts(result, itineraryId, overview) {
  const facts = [];
  const add = (subject_ref, kind, text, required = false) =>
    facts.push({ fact_id: `F-${facts.length + 1}`, subject_ref, kind, text, required });
  if (overview) {
    for (const text of overview.choices) add(result.result_id, 'comparison', text);
    for (const text of overview.notes) add(result.result_id, 'limitation', text, true);
  }
  for (const candidate of overview ? [] : result.candidate_outcomes) {
    const trip = candidate.itinerary;
    if (itineraryId && trip?.itinerary_id !== itineraryId) continue;
    if (trip) {
      const day = trip.arrive_at.slice(0, 10);
      const arrival = trip.arrive_at.slice(11, 16);
      const dateLabel = day !== result.conditions?.departure_at?.slice(0, 10) ? day + ' ' : '';
      const choices = itineraryId ? comparisonFacts(result, itineraryId) : [];
      for (const text of choices) add(trip.itinerary_id, 'comparison', text);
      if (!choices.length) {
        const first = trip.steps.find(step => step.type === 'ride');
        const limit = result.conditions?.latest_arrival_at;
        const slack = (Date.parse(limit) - Date.parse(trip.arrive_at)) / 60000;
        const start = first && first.start_at.slice(0, 10) === result.conditions?.departure_at?.slice(0, 10)
          ? '请在 ' + first.start_at.slice(11, 16) + ' 发车前到达上车点，' : '';
        const margin = slack === 0 ? '刚好赶上最晚到达时间，请留意换乘时间。' :
          slack > 0 && Number.isInteger(slack) ? '距最晚到达还有 ' + slack + ' 分钟。' : '';
        add(trip.itinerary_id, 'summary', start + '预计 ' + dateLabel + arrival + ' 到达。' + margin);
      }
      if (!trip.fare_complete) add(trip.itinerary_id, 'limitation', '该方案部分费用资料缺失，总费用未知。', true);
    } else {
      add(candidate.candidate_id, 'arrival_status', `该候选未形成适用行程。${candidate.reasons?.join('；') ?? ''}`);
    }
    if (result.adjustment_options?.includes(candidate.candidate_id)) add(
      candidate.candidate_id, 'adjustment',
      `可考虑于 ${candidate.diagnosis.trial_adjustment.suggested_departure_at.slice(11, 16)} 出发，采纳时系统会重新计算。`);
  }
  if (result.can_add_identity) {
    add(result.result_id, 'limitation', '未选择乘车身份，本次只比较公共交通。', true);
  }
  if (!result.coverage_complete && result.recovery?.stage !== 'eligibility') {
    add(result.result_id, 'limitation', '部分候选资料或计算结果不完整。', true);
  }
  return facts;
}

function overviewInput(result, focusFirstPair = false) {
  const overview = overviewFacts(result, focusFirstPair);
  const facts = buildFacts(result, null, overview);
  const required = facts.filter(f => f.required).map(f => f.text);
  const choices = facts.filter(f => f.kind === 'comparison' && f.subject_ref === result.result_id)
    .map(({ fact_id, text }) => ({ fact_id, text }));
  const input = { preferences: result.ranking.preferences_used, tie_breaker: result.ranking.tie_breaker,
    context: overview.intro, choices, walk_warning: overview.walkWarning, reminders: required.concat(overview.details) };
  function format(factId) {
    const lead = choices.find(f => f.fact_id === factId);
    if (!lead) throw new Error('INVALID_COMPARISON');
    const more = overview.walkWarning || focusFirstPair ? overview.details :
      choices.filter(f => f !== lead).map(f => f.text).concat(overview.details);
    return [overview.intro + lead.text + required.join(''), ...more].join('\n');
  }
  return { input, required, format };
}

export async function explainResult(result, itineraryId, model = completeModel, allSorts = false) {
  let required = [];
  try {
    if (!itineraryId && result.overall_state === 'results') {
      const { result_id, sort_views } = result;
      if (allSorts) {
        // 一次选择五个标签的首段。按各自的事实白名单回填，绝不采用模型生成的正文或数值。
        const views = Object.entries(sort_views).map(([key, view]) =>
          [key, overviewInput({ ...result, ranking: view.ranking, walk_time_warning: view.walk_time_warning }, true)]);
        const { output } = await model('sorted_overviews', { result_id,
          views: Object.fromEntries(views.map(([key, item]) => [key, item.input])) });
        if (output.result_id !== result_id) throw new Error('INVALID_COMPARISON');
        const by_sort = Object.fromEntries(views.map(([key, item]) => [key, item.format(output.by_sort?.[key])]));
        return { status: 200, explanation: { state: 'ready', result_id, by_sort,
          text: by_sort[result.ranking.preferences_used[0]] } };
      }
      const overview = overviewInput(result);
      required = overview.required;
      const { output } = await model('overview', { result_id, ...overview.input });
      if (output.result_id !== result_id) throw new Error('INVALID_COMPARISON');
      return { status: 200, explanation: { state: 'ready', result_id, text: overview.format(output.fact_id) } };
    }
    const facts = buildFacts(result, itineraryId);
    required = facts.filter(fact => fact.required).map(fact => fact.text);
    const { output } = await model('explain', {
      result_id: result.result_id, preferences: result.ranking?.preferences_used, facts,
    });
    if (output.result_id !== result.result_id || !Array.isArray(output.statements)) throw new Error('INVALID_PLAN');
    const selected = output.statements.flatMap(statement => {
      if (!statement || !['brief', 'plain'].includes(statement.style) || !Array.isArray(statement.fact_refs)
          || !statement.fact_refs.length) return [];
      const matches = statement.fact_refs.map(id => facts.find(fact => fact.fact_id === id
        && fact.subject_ref === statement.subject_ref && fact.kind === statement.kind));
      return matches.every(Boolean) ? matches.map(fact => fact.text) : [];
    });
    if (!selected.length || (itineraryId && !facts.some(f =>
      f.subject_ref === itineraryId && !f.required && selected.includes(f.text)))) throw new Error('EMPTY_PLAN');
    return { status: 200, explanation: { state: 'ready', result_id: result.result_id,
      text: [...new Set([...selected, ...required])].join('') } };
  } catch (error) {
    return { status: error.killed ? 504 : 502,
      explanation: { state: 'failed', result_id: result.result_id, text: null }, reminders: required };
  }
}

export async function handleExplanation(request, response) {
  const context = getResult(request, response, request.params.result_id, true);
  if (!context) return;
  const body = request.body ?? {};
  const operation = body.explanation_operation_id;
  const result = context.result;
  const allSorts = body.all_sorts === true;
  if (!linked(body, result) || typeof operation !== 'string' || !operation.trim() || operation.length > 150
      || (body.all_sorts !== undefined && typeof body.all_sorts !== 'boolean')
      || (allSorts && (!result.sort_views || body.itinerary_id != null))
      || (body.itinerary_id != null && !result.candidate_outcomes?.some(candidate =>
        candidate.itinerary?.itinerary_id === body.itinerary_id))) {
    return response.status(400).json({ error_code: 'INVALID_EXPLANATION_REQUEST' });
  }
  const current = context.operations.get(operation);
  if ((current && (current.itinerary !== body.itinerary_id || current.allSorts !== allSorts)) || (!current && context.inFlight)) {
    return response.status(409).json({ error_code: 'EXPLANATION_OPERATION_CONFLICT' });
  }
  if (!current && context.operations.size >= 8) {
    return response.status(409).json({ error_code: 'EXPLANATION_ATTEMPTS_EXHAUSTED', message: '请重新查询后再解释。' });
  }
  const meta = { query_id: result.query_id, request_revision: result.request_revision, explanation_operation_id: operation };
  if (!current) {
    context.inFlight = true;
    const promise = explainResult(result, body.itinerary_id, completeModel, allSorts).finally(() => { context.inFlight = false; });
    context.operations.set(operation, { itinerary: body.itinerary_id, allSorts, promise });
  }
  const { status, ...payload } = await context.operations.get(operation).promise;
  return response.status(status).json({ ...meta, ...payload });
}
