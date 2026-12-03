const { initialForm, prepareConditions } = require('../domain/conditions');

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

  function edit(patch) {
    form = { ...form, ...patch };
    revision += 1;
    current = null;
  }

  function start() {
    if (current?.status === 'loading') return { duplicate: true };
    const payload = prepareConditions(form);
    if (payload.error) return payload;
    revision += 1;
    const request = { query_id: 'Q-' + session + '-' + revision, request_revision: revision, ...payload };
    current = { request, status: 'loading', response: null, selection: null };
    return { request };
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
    current = { ...current, status: 'complete', response };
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

  return { read, readForm, edit, start, complete, fail, select, cancel };
}

module.exports = { createQueryState, queryState: createQueryState() };
