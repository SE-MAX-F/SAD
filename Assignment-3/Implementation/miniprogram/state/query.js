const { initialForm, prepareConditions, editForm } = require('../domain/conditions');

function hasMatchingItinerary(candidate, response) {
  const itinerary = candidate.itinerary;
  return candidate.state === 'applicable' && itinerary?.query_id === response.query_id &&
    itinerary.plan_id === candidate.plan_id && itinerary.version_id === candidate.version_id &&
    Array.isArray(itinerary.steps) && typeof itinerary.arrive_at === 'string';
}

function hasResultPlans(response) {
  const { ranking, candidate_outcomes: candidates, conditions } = response;
  if (!Array.isArray(ranking?.ranked) || !Array.isArray(ranking.unranked) ||
      !Array.isArray(ranking.preferences_used) || !Array.isArray(candidates) ||
      !conditions?.origin || !conditions.destination) return false;
  const ids = ranking.ranked.concat(ranking.unranked);
  return ids.length > 0 && ids.every((id) => candidates.some((candidate) =>
    candidate.itinerary?.itinerary_id === id && hasMatchingItinerary(candidate, response)));
}

function createQueryState() {
  let form = { ...initialForm };
  let revision = 0;
  let current = null;
  const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const read = () => current;
  const readForm = () => form;
  const readRevision = () => revision;

  function edit(patch) {
    form = editForm(form, patch);
    revision += 1;
    current = null;
  }

  function start(inputSource = '', parsedRequest) {
    if (current?.status === 'loading') return { duplicate: true };
    const payload = parsedRequest || prepareConditions(form);
    if (payload.error) return payload;
    revision += 1;
    const request = { query_id: 'Q-' + session + '-' + revision, request_revision: revision, ...payload };
    current = {
      request, inputSource, preferenceNotes: form.preferenceNotes.slice(),
      status: 'loading', response: null, selection: null, dispatched: false,
    };
    return { request };
  }

  function startAdjustment(candidateId) {
    const previous = current;
    const response = previous?.response;
    if (!response?.adjustment_options?.includes(candidateId)) return {};
    const adjustment = response.candidate_outcomes.find(item => item.candidate_id === candidateId)?.diagnosis?.trial_adjustment;
    const conditions = adjustment?.adjusted_conditions;
    const requestedAt = adjustment?.suggested_departure_at;
    if (!adjustment?.verified || !requestedAt || conditions?.departure_at !== requestedAt ||
        (form.courseLowerBound && requestedAt < form.courseLowerBound) ||
        conditions.latest_arrival_at !== response.conditions.latest_arrival_at) return {};
    revision = Math.max(revision, previous.request.request_revision);
    const { request } = start(previous.inputSource, {
      conditions,
      interaction_context: { ...previous.request.interaction_context, departure_intent: 'scheduled' },
      adjustment_selection: { result_id: response.result_id, candidate_id: candidateId },
    });
    if (request) current = { ...current, previous };
    return { request };
  }

  function restoreAdjustment(request) {
    if (current?.request !== request || !current.previous) return false;
    current = current.previous;
    return true;
  }

  function claim(request) {
    if (current?.request !== request || current.status !== 'loading' || current.dispatched) return false;
    current = { ...current, dispatched: true };
    return true;
  }

  function fail(request, error) {
    if (current?.request !== request || current.status !== 'loading') return false;
    current = { ...current, status: 'failed', error };
    return true;
  }

  function complete(request, response) {
    if (current?.request !== request || current.status !== 'loading') return false;
    if (response.query_id !== request.query_id || response.request_revision !== request.request_revision ||
        typeof response.result_id !== 'string' || !response.result_id || typeof response.overall_state !== 'string') {
      return fail(request, '返回的查询标识或结果格式有误，请重试。');
    }
    if (response.overall_state === 'results' && !hasResultPlans(response)) {
      return fail(request, '接口缺少当前查询的方案或步骤，请重试。');
    }
    if (current.previous && response.adjustment_confirmation?.applied) {
      const at = response.conditions.departure_at;
      form = editForm(form, { date: at.slice(0, 10), time: at.slice(11, 16),
        departureIntent: 'scheduled', departureCleared: false, departureOrigin: 'user' });
    }
    const { previous, ...context } = current;
    current = { ...context, status: 'complete', response };
    return true;
  }

  function select(itineraryId) {
    const response = current?.response;
    if (response?.overall_state !== 'results') return false;
    const candidate = response.candidate_outcomes.find((item) =>
      item.itinerary?.itinerary_id === itineraryId && hasMatchingItinerary(item, response));
    if (!candidate) return false;
    current = {
      ...current,
      selection: { resultId: response.result_id, candidate },
    };
    return true;
  }

  function cancel(request) {
    if (current?.request === request && current.status === 'loading') current = null;
  }

  return { read, readForm, readRevision, edit, start, startAdjustment, restoreAdjustment, claim, complete, fail, select, cancel };
}

module.exports = { createQueryState, queryState: createQueryState() };
