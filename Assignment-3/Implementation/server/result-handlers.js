import { completeModel } from './model.js';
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

export function handleGuideAnswer(request, response) {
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
  const guide = selected.body;
  if (selected.status !== 200) return response.status(selected.status).json(guide);
  const correlation = {
    result_id: context.result.result_id, query_id: body.query_id, request_revision: body.request_revision,
    guide_operation_id: body.guide_operation_id,
  };
  if (guide.state === 'needs_selection') return response.json({ ...correlation, ...guide, answer_mode: 'template' });
  const { reservation, boarding_point } = guide;
  const topics = new Set(body.guide_topics ?? []);
  if (/上车|乘车点|站点/.test(body.question)) topics.add('boarding');
  if (/预约/.test(body.question)) topics.add('reservation');
  const parts = [];
  if (topics.has('boarding')) parts.push(boarding_point.name
    ? `上车点为${boarding_point.name}${boarding_point.address ? '，地址为' + boarding_point.address : ''}。`
    : '当前资料未提供上车点。');
  if (topics.has('reservation')) {
    if (reservation.status === 'required') parts.push(
      `此方案有预约要求。${reservation.channel ? '预约渠道为' + reservation.channel + '。' : '资料未提供预约渠道。'}${reservation.deadline_rule ?? ''}`);
    else if (reservation.status === 'not_required') parts.push('此乘车段无需预约。');
    else parts.push('当前资料未说明是否需要预约。');
  }
  if (!parts.length) parts.push('可以查看当前乘车段的上车点和预约要求，请说明想了解哪一项。');
  return response.json({ ...correlation, ...guide, answer_mode: 'template', text: parts.join('') });
}

function buildFacts(result, itineraryId) {
  const facts = [];
  const add = (subject_ref, kind, text, required = false) =>
    facts.push({ fact_id: `F-${facts.length + 1}`, subject_ref, kind, text, required });
  const applicable = result.candidate_outcomes.filter(candidate => candidate.itinerary);
  for (const candidate of result.candidate_outcomes) {
    const trip = candidate.itinerary;
    if (itineraryId && trip?.itinerary_id !== itineraryId) continue;
    if (trip) {
      const day = trip.arrive_at.slice(0, 10);
      const arrival = trip.arrive_at.slice(11, 16);
      const dateLabel = day !== result.conditions?.departure_at?.slice(0, 10) ? day + ' ' : '';
      add(trip.itinerary_id, 'summary', `该方案于 ${dateLabel}${arrival} 到达，耗时 ${Math.floor(trip.duration_s / 60)} 分 ${trip.duration_s % 60} 秒，换乘 ${trip.transfer_count} 次。`);
      if (!trip.fare_complete) add(trip.itinerary_id, 'limitation', '该方案部分费用资料缺失，总费用未知。', true);
    } else {
      add(candidate.candidate_id, 'arrival_status', `该候选未形成适用行程。${candidate.reasons?.join('；') ?? ''}`);
    }
    if (result.adjustment_options?.includes(candidate.candidate_id)) add(
      candidate.candidate_id, 'adjustment',
      `可考虑于 ${candidate.diagnosis.trial_adjustment.suggested_departure_at.slice(11, 16)} 出发，采纳时系统会重新计算。`);
  }
  if (!itineraryId && result.coverage_complete && applicable.length > 1) {
    const first = applicable.find(candidate => candidate.itinerary.itinerary_id === result.ranking.ranked[0]);
    if (first && applicable.every(candidate => candidate.itinerary.duration_s >= first.itinerary.duration_s)) {
      add(first.itinerary.itinerary_id, 'comparison', '该方案在本次适用方案中耗时最短或并列最短。');
    }
  }
  if (result.can_add_identity) {
    add(result.result_id, 'limitation', '未选择乘车身份，本次只比较公共交通。', true);
  }
  if (!result.coverage_complete && result.recovery?.stage !== 'eligibility') {
    add(result.result_id, 'limitation', '部分候选资料或计算结果不完整。', true);
  }
  return facts;
}

export async function handleExplanation(request, response) {
  const context = getResult(request, response);
  if (!context) return;
  const body = request.body ?? {};
  const operation = body.explanation_operation_id;
  const result = context.result;
  if (!linked(body, result) || typeof operation !== 'string' || !operation.trim() || operation.length > 150
      || (body.itinerary_id != null && !result.candidate_outcomes.some(candidate =>
        candidate.itinerary?.itinerary_id === body.itinerary_id))) {
    return response.status(400).json({ error_code: 'INVALID_EXPLANATION_REQUEST' });
  }
  const current = context.operations.get(operation);
  if ((current && current.itinerary !== body.itinerary_id) || (!current && context.inFlight)) {
    return response.status(409).json({ error_code: 'EXPLANATION_OPERATION_CONFLICT' });
  }
  if (!current && context.operations.size >= 8) {
    return response.status(409).json({ error_code: 'EXPLANATION_ATTEMPTS_EXHAUSTED', message: '请重新查询后再解释。' });
  }
  const meta = { query_id: result.query_id, request_revision: result.request_revision, explanation_operation_id: operation };
  if (!current) {
    const facts = buildFacts(result, body.itinerary_id);
    const required = facts.filter(fact => fact.required).map(fact => fact.text);
    const promise = (async () => {
      try {
        const { output } = await completeModel('explain', { result_id: result.result_id, facts });
        if (output.result_id !== result.result_id || !Array.isArray(output.statements)) throw new Error('INVALID_PLAN');
        const selected = output.statements.flatMap(statement => {
          if (!statement || !['brief', 'plain'].includes(statement.style) || !Array.isArray(statement.fact_refs)
              || !statement.fact_refs.length) return [];
          const matches = statement.fact_refs.map(id => facts.find(fact => fact.fact_id === id
            && fact.subject_ref === statement.subject_ref && fact.kind === statement.kind));
          return matches.every(Boolean) ? matches.map(fact => fact.text) : [];
        });
        if (!selected.length) throw new Error('EMPTY_PLAN');
        return { status: 200, explanation: { state: 'ready', result_id: result.result_id,
          text: [...new Set([...selected, ...required])].join('') } };
      } catch (error) {
        return { status: error.killed ? 504 : 502,
          explanation: { state: 'failed', result_id: result.result_id, text: null }, reminders: required };
      } finally {
        context.inFlight = false;
      }
    })();
    context.inFlight = true;
    context.operations.set(operation, { itinerary: body.itinerary_id, promise });
  }
  const { status, ...payload } = await context.operations.get(operation).promise;
  return response.status(status).json({ ...meta, ...payload });
}
